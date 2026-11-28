import { VoiceStickMotionClient, DEFAULT_WS_URL, detectBrowserSupport } from './motion-sdk.js';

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

let catalog = null;
let devices = [];
let bridge = null;
let lastGamesRenderKey = '';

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
    deviceDesc.textContent = '仅支持带 6 轴陀螺仪的 VoiceStick（如 StickS3）。在大厅界面设备默认仍保持语音输入功能，进入具体游戏后才接管体感。';
    const chip = document.createElement('span');
    chip.className = 'device-chip empty';
    chip.textContent = '未连接';
    deviceChips.appendChild(chip);
    return;
  }

  if (devices.length === 0) {
    deviceTitle.textContent = '尚未检测到 6 轴体感设备';
    deviceDesc.textContent = '请确认 StickS3（或其他 6 轴 VoiceStick）已开机并蓝牙连接到 VoiceStick 桌面端。无设备时也可先用键盘试玩网球。';
    const chip = document.createElement('span');
    chip.className = 'device-chip empty';
    chip.textContent = '0 台 6 轴设备';
    deviceChips.appendChild(chip);
    return;
  }

  deviceTitle.textContent = `已检测到 ${devices.length} 台 6 轴设备就绪`;
  deviceDesc.textContent = '当前设备仍处于语音输入模式，点击下方游戏后才会按需申请 1 台或 2 台设备接管。';
  for (const dev of devices) {
    const chip = document.createElement('span');
    chip.className = 'device-chip';
    chip.textContent = `● ${dev.name}`;
    deviceChips.appendChild(chip);
  }
}

function renderGames() {
  if (!catalog) return;
  const renderKey = `${devices.length}:${catalog.games.length}`;
  if (renderKey === lastGamesRenderKey) return;
  lastGamesRenderKey = renderKey;
  gamesGrid.innerHTML = '';
  for (const g of catalog.games) {
    const card = document.createElement('article');
    card.className = `game-card ${g.playable ? 'playable' : 'coming-soon'}`;
    card.style.setProperty('--card-accent', g.accent || '#66c0f4');

    const enoughDevices = devices.length >= g.devicesRequired;
    const reqText = g.devicesRequired === 2
      ? (enoughDevices ? '● 2 台设备就绪（左/右手）' : '需要 2 台 6 轴设备')
      : (enoughDevices ? '● 1 台设备就绪' : '需 1 台 6 轴设备');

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
        '<strong>未检测到本机 VoiceStick 桌面端：</strong>请先启动电脑上的 VoiceStick App（0.5.0+），或直接进入网球使用键盘试玩。';
      authRetryBtn.hidden = false;
    } else {
      authBanner.hidden = true;
    }
  } else if (state === 'connected') {
    authBanner.hidden = true;
  }
  // Keep any visible disconnect/auth banner steady during silent reconnect ticks
  // ('connecting' / 'handshaking') so the page never jumps up and down.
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

  // Passive mode in Lobby: observe 6-axis device availability without seizing voice input!
  bridge = new VoiceStickMotionClient({
    wsUrl,
    passive: true,
    onStatus(state, label) {
      if (state === 'disconnected' || state === 'auth_denied' || state === 'superseded') {
        devices = [];
      }
      setStatus(state, label);
      renderDevices();
      renderGames();
    },
    onRoster(roster) {
      devices = Array.isArray(roster.devices) ? roster.devices : [];
      renderDevices();
      renderGames();
    },
  });
  bridge.connect();
}

boot();
