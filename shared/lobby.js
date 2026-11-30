import { VoiceStickMotionClient, DEFAULT_WS_URL, detectBrowserSupport } from './motion-sdk.js';
import { AirMouseController } from './air-mouse.js';
import { SixAxisTracker, TriadCalibrationWizard, SoundFX } from './game-shell.js';

const $ = (id) => document.getElementById(id);

const statusDot = $('status-dot');
const statusText = $('status-text');
const browserBanner = $('browser-banner');
const authBanner = $('auth-banner');
const authBannerText = $('auth-banner-text');
const authRetryBtn = $('auth-retry-btn');
const deviceTitle = $('device-title');
const deviceDesc = $('device-desc');
const deviceChips = $('device-chips');
const gamesGrid = $('games-grid');
const categoryBar = $('category-bar');
const btnAirMouse = $('btn-air-mouse');
const airMouseDot = $('air-mouse-dot');
const airMouseText = $('air-mouse-text');
const btnLobbyCalib = $('btn-lobby-calib');
const btnAirTune = $('btn-air-tune');
const tuneDrawer = $('tune-drawer');
const btnTuneClose = $('btn-tune-close');
const btnResetGrip = $('btn-reset-grip');
const tuneX = $('tune-x');
const tuneY = $('tune-y');
const tuneXVal = $('tune-x-val');
const tuneYVal = $('tune-y-val');
const tuneInvX = $('tune-inv-x');
const tuneInvY = $('tune-inv-y');
const tuneLive = $('tune-live');

let catalog = null;
let devices = [];
let bridge = null;
let lastGamesRenderKey = '';
let activeCategory = 'all';
let airMouseActive = false;
let lobbySampleCount = 0;
let lobbyHz = 0;
let lobbyHzAt = performance.now();

const sfx = new SoundFX();
const tracker = new SixAxisTracker();
const airMouse = new AirMouseController({
  autoScroll: true,
  onClick: () => { sfx.chime(6); return true; },
  onSecondary: () => { sfx.tone({ freq: 520, duration: 0.08, gain: 0.1 }); airMouse.center(); return false; },
});
const calibWizard = new TriadCalibrationWizard({
  sfx,
  onComplete: (matrix) => {
    tracker.setGripMatrix(matrix, true);
    airMouse.center();
    showLobbyToast('🎯 任意握姿 3D 校准已保存（大厅空中鼠标 + 全部 19 款游戏已同步）');
  },
});

let toastEl = null;
let toastTimer = null;
function showLobbyToast(text) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'vs-toast';
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { if (toastEl) toastEl.hidden = true; }, 2200);
}

function setAirMouseMode(enable, { persist = true } = {}) {
  airMouseActive = Boolean(enable);
  airMouse.setEnabled(airMouseActive);
  if (airMouseDot) airMouseDot.className = 'dot ' + (airMouseActive ? 'live' : '');
  if (airMouseText) airMouseText.textContent = airMouseActive ? '🖱 客厅体感鼠标：开（语音键点击 / 侧键回中）' : '🖱 客厅体感鼠标：关';
  if (btnAirMouse) btnAirMouse.classList.toggle('active', airMouseActive);
  if (persist) {
    try { localStorage.setItem('voicestick_lobby_airmouse', airMouseActive ? '1' : '0'); } catch {}
  }
  if (bridge?.authorized) {
    if (airMouseActive) {
      if (devices.length > 0) {
        bridge.assignRoles(['racket'], { racket: devices[0].id });
      } else {
        bridge.requestRoles(['racket'], { swingToJoin: false });
      }
    } else {
      bridge.release();
    }
  }
  renderDevices();
}

if (btnAirMouse) {
  btnAirMouse.addEventListener('click', () => {
    sfx.ensure();
    setAirMouseMode(!airMouseActive);
    showLobbyToast(
      airMouseActive
        ? '🖱 已开启客厅体感鼠标：手腕指向选游戏，语音键点击，侧键回中'
        : '🎙 已关闭体感鼠标，VoiceStick 已交还系统语音输入'
    );
  });
}

if (btnLobbyCalib) {
  btnLobbyCalib.addEventListener('click', () => {
    sfx.ensure();
    if (!airMouseActive) setAirMouseMode(true, { persist: false });
    calibWizard.show();
  });
}

function syncTuneUI() {
  if (tuneX) tuneX.value = String(Math.round(airMouse.pxPerDegX));
  if (tuneY) tuneY.value = String(Math.round(airMouse.pxPerDegY));
  if (tuneXVal) tuneXVal.textContent = String(Math.round(airMouse.pxPerDegX));
  if (tuneYVal) tuneYVal.textContent = String(Math.round(airMouse.pxPerDegY));
  if (tuneInvX) tuneInvX.checked = airMouse.invertX;
  if (tuneInvY) tuneInvY.checked = airMouse.invertY;
}
syncTuneUI();

if (btnAirTune && tuneDrawer) {
  btnAirTune.addEventListener('click', () => {
    tuneDrawer.hidden = !tuneDrawer.hidden;
    syncTuneUI();
  });
}
if (btnTuneClose && tuneDrawer) {
  btnTuneClose.addEventListener('click', () => { tuneDrawer.hidden = true; });
}
if (tuneDrawer) {
  tuneDrawer.querySelectorAll('.tune-chip[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      airMouse.applyPreset(btn.dataset.preset);
      tuneDrawer.querySelectorAll('.tune-chip[data-preset]').forEach((b) => b.classList.toggle('active', b === btn));
      syncTuneUI();
      showLobbyToast(`⚙ 已切换为「${btn.textContent}」手感`);
    });
  });
}
if (tuneX) {
  tuneX.addEventListener('input', () => {
    airMouse.setConfig({ pxPerDegX: Number(tuneX.value) });
    if (tuneXVal) tuneXVal.textContent = tuneX.value;
  });
}
if (tuneY) {
  tuneY.addEventListener('input', () => {
    airMouse.setConfig({ pxPerDegY: Number(tuneY.value) });
    if (tuneYVal) tuneYVal.textContent = tuneY.value;
  });
}
if (tuneInvX) {
  tuneInvX.addEventListener('change', () => airMouse.setConfig({ invertX: tuneInvX.checked }));
}
if (tuneInvY) {
  tuneInvY.addEventListener('change', () => airMouse.setConfig({ invertY: tuneInvY.checked }));
}
if (btnResetGrip) {
  btnResetGrip.addEventListener('click', () => {
    tracker.clearCalibration();
    airMouse.center();
    showLobbyToast('↺ 已重置握姿矩阵为默认（遥控器前指 / 竖握均自适应）');
  });
}

if (categoryBar) {
  categoryBar.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.cat-pill');
    if (!btn) return;
    activeCategory = btn.dataset.cat || 'all';
    categoryBar.querySelectorAll('.cat-pill').forEach((el) => {
      el.classList.toggle('active', el === btn);
    });
    renderGames();
  });
}

function renderBrowserWarning() {
  const browser = detectBrowserSupport();
  if (!browser.supported) {
    browserBanner.hidden = false;
    browserBanner.innerHTML =
      `<div><strong>当前浏览器（${browser.name}）不支持直连本机 VoiceStick</strong><br/>` +
      `Safari 会拦截 HTTPS 网页访问本机 WebSocket（<code>ws://127.0.0.1:47892</code>）。请使用 <strong>Google Chrome</strong> 或 <strong>Microsoft Edge</strong> 打开此页面。</div>`;
  } else {
    browserBanner.hidden = true;
    browserBanner.innerHTML = '';
  }
}

function renderDevices() {
  deviceChips.innerHTML = '';
  if (!bridge?.authorized) {
    deviceTitle.textContent = '等待连接本机 VoiceStick App';
    deviceDesc.textContent = '支持 6 轴 VoiceStick（如 StickS3）。无设备时全部 19 款游戏均支持键盘/鼠标直接试玩。';
    const chip = document.createElement('span');
    chip.className = 'device-chip empty';
    chip.textContent = '未连接';
    deviceChips.appendChild(chip);
    return;
  }

  if (devices.length === 0) {
    deviceTitle.textContent = '尚未检测到 6 轴体感设备';
    deviceDesc.textContent = '请确认 StickS3 已开机并蓝牙连上桌面端。无设备时全部游戏均可直接用键盘/鼠标试玩。';
    const chip = document.createElement('span');
    chip.className = 'device-chip empty';
    chip.textContent = '0 台 6 轴设备';
    deviceChips.appendChild(chip);
    return;
  }

  deviceTitle.textContent = `已检测到 ${devices.length} 台 6 轴设备就绪`;
  deviceDesc.textContent = airMouseActive
    ? '🖱 客厅体感鼠标已激活：手腕控制光标，边缘自动滚屏，语音键点击，侧键回中；点右上角可随时交还语音输入。'
    : '当前设备默认保持系统语音输入；点击右上角「🖱 客厅体感鼠标」即可用陀螺仪隔空遥控选游戏，或直接点击进入游戏。';
  for (const dev of devices) {
    const chip = document.createElement('span');
    chip.className = 'device-chip';
    chip.textContent = `● ${dev.name}`;
    deviceChips.appendChild(chip);
  }
}

function renderGames() {
  if (!catalog) return;
  const renderKey = `${devices.length}:${catalog.games.length}:${activeCategory}`;
  if (renderKey === lastGamesRenderKey) return;
  lastGamesRenderKey = renderKey;
  gamesGrid.innerHTML = '';
  const list = activeCategory === 'all'
    ? catalog.games
    : catalog.games.filter((g) => g.category === activeCategory);
  for (const g of list) {
    const card = document.createElement('article');
    card.className = `game-card ${g.playable ? 'playable' : 'coming-soon'}`;
    card.style.setProperty('--card-accent', g.accent || '#66c0f4');

    const enoughDevices = devices.length >= g.devicesRequired;
    const reqText = g.devicesRequired === 2
      ? (enoughDevices ? '● 2 台设备就绪（左/右手）' : '需要 2 台 6 轴设备')
      : (enoughDevices ? '● 1 台设备就绪' : '1 台设备 / 键鼠可玩');

    const posterTag = g.playable ? 'a' : 'div';
    const posterHref = g.playable ? ` href="${g.url}"` : '';
    const coverImg = g.cover
      ? `<img class="game-poster" src="${g.cover}" alt="${g.title}" loading="lazy" decoding="async" />`
      : '';

    card.innerHTML = `
      <${posterTag} class="game-poster-wrap"${posterHref}>
        ${coverImg}
        <div class="poster-vignette"></div>
        <div class="poster-badges">
          <span class="state-badge ${g.playable ? 'live' : 'soon'}">${g.playable ? '可游玩' : '敬请期待'}</span>
          <span class="req-badge ${enoughDevices ? 'ready' : ''}">${reqText}</span>
        </div>
        <div class="poster-caption">
          <h3 class="game-title">${g.title}</h3>
          <div class="game-sub">${g.subtitle || ''}</div>
        </div>
      </${posterTag}>
      <div class="game-body">
        <p class="game-desc">${g.description || ''}</p>
        <div class="game-footer">
          <div class="game-tags">
            ${(g.tags || []).map((t) => `<span class="tag">${t}</span>`).join('')}
          </div>
          ${
            g.playable
              ? `<a class="play-btn" href="${g.url}">开始游戏 →</a>`
              : `<span class="play-btn disabled">开发中</span>`
          }
        </div>
      </div>
    `;
    gamesGrid.appendChild(card);
  }
}

function setStatus(state, label) {
  statusText.textContent = label;
  statusDot.className = 'dot ' + (
    state === 'connected' ? 'live' :
    state === 'auth_required' || state === 'connecting' || state === 'handshaking' ? 'warn' :
    state === 'auth_denied' ? 'err' : ''
  );

  if (state === 'auth_required') {
    authBanner.hidden = false;
    authBanner.className = 'banner info';
    authBannerText.innerHTML =
      '<strong>需要本机授权：</strong>请在电脑弹出的 <strong>VoiceStick</strong> 授权窗口中点击「允许」，本网站即可读取 6 轴体感与按键（不会访问麦克风）。';
    authRetryBtn.hidden = true;
  } else if (state === 'auth_denied') {
    authBanner.hidden = false;
    authBanner.className = 'banner err';
    authBannerText.innerHTML =
      '<strong>已拒绝授权：</strong>你拒绝了此网站访问 VoiceStick。如需重新授权，可点击右侧按钮再次发起请求。';
    authRetryBtn.hidden = false;
  } else if (state === 'superseded') {
    authBanner.hidden = false;
    authBanner.className = 'banner warn';
    authBannerText.innerHTML =
      '<strong>已在另一个标签页接管：</strong>本机 VoiceStick 体感连接当前由其他页面使用，点击右侧按钮可切回本页。';
    authRetryBtn.hidden = false;
  } else if (state === 'disconnected') {
    const browser = detectBrowserSupport();
    if (browser.supported) {
      authBanner.hidden = false;
      authBanner.className = 'banner warn';
      authBannerText.innerHTML =
        '<strong>未检测到本机 VoiceStick 桌面端：</strong>请启动电脑上的 VoiceStick App（0.5.0+），或直接点击下方任意游戏用键盘/鼠标畅玩。';
      authRetryBtn.hidden = false;
    } else {
      authBanner.hidden = true;
    }
  } else if (state === 'connected') {
    authBanner.hidden = true;
  }
}

authRetryBtn.addEventListener('click', () => {
  bridge?.connect();
});

async function boot() {
  renderBrowserWarning();
  try {
    const res = await fetch('./games.json', { cache: 'no-store' });
    catalog = await res.json();
  } catch {
    catalog = { wsUrl: DEFAULT_WS_URL, games: [] };
  }
  renderDevices();
  renderGames();

  const params = new URLSearchParams(window.location.search);
  const wsUrl = params.get('ws') || catalog.wsUrl || DEFAULT_WS_URL;
  const savedRemote = (() => {
    try { return localStorage.getItem('voicestick_lobby_airmouse') === '1'; } catch { return false; }
  })();
  const wantRemoteOnBoot = params.get('remote') === '1' || savedRemote;

  bridge = new VoiceStickMotionClient({
    wsUrl,
    passive: true,
    roles: [],
    swingToJoin: false,
    onStatus(state, label) {
      if (state === 'disconnected' || state === 'auth_denied' || state === 'superseded') {
        devices = [];
      }
      setStatus(state, label);
      renderDevices();
      renderGames();
    },
    onWelcome() {
      if (wantRemoteOnBoot) {
        setAirMouseMode(true, { persist: false });
      }
    },
    onRoster(roster) {
      devices = Array.isArray(roster.devices) ? roster.devices : [];
      if (airMouseActive && devices.length > 0 && !roster.assignments?.racket) {
        bridge.assignRoles(['racket'], { racket: devices[0].id });
      }
      renderDevices();
      renderGames();
    },
    onSample(sample) {
      tracker.update(sample);
      const now = performance.now();
      lobbySampleCount++;
      if (now - lobbyHzAt >= 500) {
        lobbyHz = Math.round((lobbySampleCount * 1000) / (now - lobbyHzAt));
        lobbySampleCount = 0;
        lobbyHzAt = now;
        if (tuneLive && tuneDrawer && !tuneDrawer.hidden) {
          tuneLive.textContent = `实时: 左右 ${Math.round(airMouse.telemetry.rawHoriz)}°/s · 上下 ${Math.round(airMouse.telemetry.rawVert)}°/s · dt ${airMouse.telemetry.dtMs}ms · ${lobbyHz}Hz`;
        }
      }
      if (calibWizard.open) {
        calibWizard.pushTracker(tracker, now);
        return;
      }
      if (airMouseActive) {
        airMouse.pushTracker(tracker, now);
      }
    },
    onButton(msg) {
      sfx.ensure();
      if (calibWizard.open && msg.action === 'down') {
        if (msg.button === 'primary') { calibWizard.advanceStep(tracker); return; }
        if (msg.button === 'secondary') { calibWizard.hide(); return; }
      }
      if (airMouseActive) {
        airMouse.pushButton(msg);
      }
    },
  });
  bridge.connect();
}

boot();
