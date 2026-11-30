import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const DEX_KEY = 'voicestick_fishing_dex_v1';

// Open-source CC0 (Kenney Fish Pack Double-Res + Stall + Backgrounds) & MIT (FluentUI 3D) sprites
const FISH_SPRITES = new SpriteBank('../assets/').load({
  crucian: 'sprites/fluent/fish_blue.png',
  seabass: 'sprites/fluent/fish_tropical.png',
  koi: 'sprites/fluent/fish_blowfish.png',
  tuna: 'sprites/fluent/fish_shark.png',
  dragon: 'sprites/fluent/fish_whale.png',
  kenney_crucian: 'sprites/kenney/fish/fish_grey_long_a_outline.png',
  kenney_seabass: 'sprites/kenney/fish/fish_green_outline.png',
  kenney_koi: 'sprites/kenney/fish/fish_orange_outline.png',
  kenney_tuna: 'sprites/kenney/fish/fish_blue_outline.png',
  kenney_dragon: 'sprites/kenney/fish/fish_red_outline.png',
  backdrop: 'covers/fishing.jpg',
  clouds: 'kenney/backgrounds/cloudLayer1.png',
  water1: 'kenney/stall/water1.png',
  water2: 'kenney/stall/water2.png',
  seabed: 'kenney/fish_env/background_terrain_top.png',
  seaweedA: 'kenney/fish_env/background_seaweed_a.png',
  seaweedC: 'kenney/fish_env/background_seaweed_c.png',
  seaweedE: 'kenney/fish_env/background_seaweed_e.png',
  rockA: 'kenney/fish_env/background_rock_a.png',
  rockB: 'kenney/fish_env/background_rock_b.png',
  bubble: 'kenney/fish_env/bubble_b.png',
});

const SPECIES = [
  {
    id: 'crucian',
    name: '鲫鱼',
    en: 'Crucian Carp',
    rarity: 'COMMON',
    rarityLabel: '普通',
    color: '#94a3b8',
    bodyColor: '#cbd5e1',
    bellyColor: '#f8fafc',
    finColor: '#64748b',
    minKg: 0.45,
    maxKg: 1.85,
    basePoints: 120,
    minDist: 0.15,
    strength: 0.52,
    stamina: 58,
    agility: 0.75,
    hookWindow: 1.45,
    flavor: '近岸浅水区常见的灵巧小鱼，咬钩试探轻快，最适合练手抛投。',
  },
  {
    id: 'seabass',
    name: '海鲈',
    en: 'Coastal Sea Bass',
    rarity: 'UNCOMMON',
    rarityLabel: '优良',
    color: '#38bdf8',
    bodyColor: '#38bdf8',
    bellyColor: '#e0f2fe',
    finColor: '#0284c7',
    minKg: 1.6,
    maxKg: 4.9,
    basePoints: 260,
    minDist: 0.30,
    strength: 0.78,
    stamina: 82,
    agility: 1.05,
    hookWindow: 1.32,
    flavor: '暮色海岸线的敏捷猎手，上钩后会频繁左右变向冲刺！',
  },
  {
    id: 'koi',
    name: '锦鲤',
    en: 'Golden Koi',
    rarity: 'RARE',
    rarityLabel: '稀有',
    color: '#fb923c',
    bodyColor: '#f97316',
    bellyColor: '#fff7ed',
    finColor: '#ef4444',
    minKg: 2.5,
    maxKg: 6.8,
    basePoints: 480,
    minDist: 0.45,
    strength: 0.96,
    stamina: 102,
    agility: 1.25,
    hookWindow: 1.22,
    flavor: '传说带来好运的红白金斑锦鲤，水下姿态优雅但爆发力惊人。',
  },
  {
    id: 'tuna',
    name: '蓝鳍金枪鱼',
    en: 'Bluefin Tuna',
    rarity: 'EPIC',
    rarityLabel: '史诗',
    color: '#818cf8',
    bodyColor: '#3b82f6',
    bellyColor: '#dbeafe',
    finColor: '#facc15',
    minKg: 18.0,
    maxKg: 68.5,
    basePoints: 950,
    minDist: 0.64,
    strength: 1.24,
    stamina: 138,
    agility: 1.45,
    hookWindow: 1.12,
    flavor: '深水远投区才能遇见的海洋导弹，拉线张力飙升时切记反向压竿！',
  },
  {
    id: 'dragon',
    name: '传说龙王鱼',
    en: 'Mythic Dragon King',
    rarity: 'MYTHIC',
    rarityLabel: '传说',
    color: '#facc15',
    bodyColor: '#f59e0b',
    bellyColor: '#fef08a',
    finColor: '#ec4899',
    minKg: 88.0,
    maxKg: 225.0,
    basePoints: 2200,
    minDist: 0.78,
    strength: 1.48,
    stamina: 175,
    agility: 1.7,
    hookWindow: 1.05,
    flavor: '霞光深海的传奇霸主，金鳞耀水，唯有大师级摇轮与压竿方能驯服！',
  },
];

function loadDex() {
  try {
    const raw = localStorage.getItem(DEX_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveDex(dex) {
  try {
    localStorage.setItem(DEX_KEY, JSON.stringify(dex));
  } catch {}
}

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const hudLeft = document.getElementById('hud-left');
const hudRight = document.getElementById('hud-right');
const hudScore = document.getElementById('hud-score');
const hudCount = document.getElementById('hud-count');
const hudTimerWrap = document.getElementById('hud-timer-wrap');
const hudTimer = document.getElementById('hud-timer');
const hudPhase = document.getElementById('hud-phase');
const actionBanner = document.getElementById('action-banner');
const dexProgressEl = document.getElementById('dex-progress');

const startOverlay = document.getElementById('start-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayDesc = document.getElementById('overlay-desc');
const resultSummary = document.getElementById('result-summary');
const btnStart = document.getElementById('btn-start');
const modeGroup = document.getElementById('mode-group');

const dexOverlay = document.getElementById('dex-overlay');
const dexGrid = document.getElementById('dex-grid');
const btnDex = document.getElementById('btn-dex');
const btnCloseDex = document.getElementById('btn-close-dex');
const btnModeMenu = document.getElementById('btn-mode-menu');

const catchOverlay = document.getElementById('catch-overlay');
const catchPreview = document.getElementById('catch-preview');
const catchRarity = document.getElementById('catch-rarity');
const catchName = document.getElementById('catch-name');
const catchWeight = document.getElementById('catch-weight');
const catchPoints = document.getElementById('catch-points');
const catchRecord = document.getElementById('catch-record');
const catchFlavor = document.getElementById('catch-flavor');
const btnContinueFish = document.getElementById('btn-continue-fish');

let W = window.innerWidth;
let H = window.innerHeight;
let dpr = Math.min(window.devicePixelRatio || 1, 2);

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
}
window.addEventListener('resize', resize);
resize();

const state = {
  mode: 'free', // 'free' | 'tournament'
  active: false,
  phase: 'idle', // 'idle' | 'charging' | 'casting' | 'waiting' | 'bite' | 'fighting' | 'caught'
  score: 0,
  catches: 0,
  timeLeft: 180,
  dex: loadDex(),

  // Cast & bobber
  castPower: 0,
  castDir: 1,
  castTargetNorm: 0.5, // 0.15..0.95
  castProgress: 0,
  bobberNorm: 0.5, // 0 = near pier, 1 = far deep water
  bobberX: 0,
  bobberY: 0,
  bobberDip: 0,

  // Waiting / Bite
  waitTimer: 0,
  nibbleTimer: 0,
  biteTimer: 0,
  biteDuration: 1.3,
  shadowAngle: 0,
  shadowDist: 90,
  shadowVisible: false,

  // Fighting
  fish: null,
  fishWeight: 1,
  lineDist: 32,
  maxLineDist: 35,
  tension: 42, // 0..100
  dangerTime: 0,
  slackTime: 0,
  fishPullDir: 0, // -1 left, 0 center, +1 right
  fishPullTimer: 0,
  fishSurging: false,
  fishSurgeTimer: 0,
  fishLateral: 0, // -1..+1 screen offset
  reelSpoolAngle: 0,
  reelRate: 0,
  rodLean: 0, // -1..+1
  rodFlex: 0,
  reelClickAccum: 0,
  perfectHook: false,

  // IMU & Keyboard input
  imuActive: false,
  imuPrimaryDown: false,
  imuPeakSwing: 0,
  imuRoll: 0,
  imuPitch: 0,
  imuPrevPitch: 0,
  imuGyroMag: 0,
  imuCircleEnergy: 0,

  keys: { left: false, right: false, space: false },
  spaceTapBoost: 0,
  mouseDown: false,
  mouseLastAngle: null,
  mouseSpinBoost: 0,

  // Visual effects
  ripples: [],
  particles: [],
  stars: Array.from({ length: 48 }, () => ({
    x: Math.random(),
    y: Math.random() * 0.36,
    r: 0.8 + Math.random() * 1.6,
    tw: Math.random() * Math.PI * 2,
  })),
  bannerText: '',
  bannerKind: '',
  bannerTimer: 0,
  shake: 0,
  t: 0,
};

const shell = new VoiceStickGameShell({
  title: '体感垂钓大师',
  subtitle: 'MASTER FISHING',
  roles: ['racket'],
  accent: '#06b6d4',
  controlsHint: 'VoiceStick: 按住语音键甩杆抛钩 · 上扬提竿 · 画圈收线+Roll压竿 | 键鼠: 空格抛竿/提竿/收线 · A/D压竿',
  onSample: (sample, role, tracker) => {
    state.imuActive = true;
    const prevPitch = state.imuPitch;
    state.imuRoll = tracker.roll;
    state.imuPitch = tracker.pitch;
    state.imuGyroMag = tracker.gyroMag;
    const dpitch = tracker.pitch - prevPitch;

    if (!state.active || !dexOverlay.hidden || !catchOverlay.hidden) return;

    // Stage 1: Track forward cast velocity while primary button held
    if (state.phase === 'charging' && state.imuPrimaryDown) {
      const swingSpeed = Math.max(tracker.gyroMag, tracker.linMag * 210);
      if (swingSpeed > state.imuPeakSwing) state.imuPeakSwing = swingSpeed;
      state.castPower = Math.min(1, Math.max(state.castPower, (state.imuPeakSwing - 45) / 360));
    }

    // Stage 3: Bite -> Snap wrist UP to hook!
    if (state.phase === 'bite') {
      const upwardSnap =
        tracker.gyro[0] > 115 ||
        tracker.gyroMag > 195 ||
        tracker.linAccel[1] > 0.52 ||
        dpitch < -0.14;
      if (upwardSnap) {
        triggerHook();
      }
    }

    // Stage 4: Circular wrist reeling!
    if (state.phase === 'fighting') {
      const rotMag = Math.hypot(tracker.gyro[0], tracker.gyro[1], tracker.gyro[2]);
      if (rotMag > 55) {
        const add = Math.min(1.6, (rotMag - 45) / 220);
        state.imuCircleEnergy = Math.min(1.4, state.imuCircleEnergy + add * 0.14);
      }
    }
  },
  onButton: ({ button, action }) => {
    if (!state.active || !dexOverlay.hidden || !catchOverlay.hidden) return;
    if (button === 'primary') {
      if (action === 'down') {
        state.imuPrimaryDown = true;
        if (state.phase === 'idle') {
          state.phase = 'charging';
          state.castPower = 0.25;
          state.imuPeakSwing = 0;
          setPhaseLabel('蓄力甩杆中… 向前挥动并松开语音键！');
          shell.sfx.tone({ freq: 320, duration: 0.08, gain: 0.08 });
        } else if (state.phase === 'bite') {
          triggerHook();
        }
      } else if (action === 'up') {
        state.imuPrimaryDown = false;
        if (state.phase === 'charging') {
          const power = Math.max(0.28, Math.min(1, state.imuPeakSwing > 65 ? (state.imuPeakSwing - 35) / 340 : state.castPower));
          launchCast(power);
        }
      }
    } else if (button === 'secondary' && action === 'down') {
      if (state.phase === 'waiting') {
        resetToIdle('收回鱼线，准备重新抛竿');
      }
    }
  },
});

function showBanner(text, kind = '', duration = 2.0) {
  state.bannerText = text;
  state.bannerKind = kind;
  state.bannerTimer = duration;
  actionBanner.textContent = text;
  actionBanner.className = 'fish-banner' + (kind ? ' ' + kind : '');
  actionBanner.hidden = false;
}

function setPhaseLabel(text) {
  hudPhase.textContent = text;
}

function updateDexProgress() {
  const unlocked = SPECIES.filter((s) => state.dex[s.id]?.count > 0).length;
  dexProgressEl.textContent = `${unlocked}/${SPECIES.length}`;
}

function renderDexModal() {
  dexGrid.innerHTML = '';
  for (const sp of SPECIES) {
    const rec = state.dex[sp.id];
    const unlocked = rec && rec.count > 0;
    const item = document.createElement('div');
    item.className = 'dex-item' + (unlocked ? '' : ' locked');
    item.innerHTML = `
      <div class="dex-head">
        <span class="dex-name">${unlocked ? sp.name : '???'}</span>
        <span class="dex-tag" style="background:${sp.color}26;color:${sp.color};border:1px solid ${sp.color}66">${sp.rarityLabel}</span>
      </div>
      <div class="dex-meta">
        ${unlocked
          ? `钓获：<strong>${rec.count}</strong> 条<br/>最重纪录：<strong>${rec.bestKg.toFixed(2)} kg</strong><br/>基础分：${sp.basePoints}`
          : `出没深度：${Math.round(sp.minDist * 100)}%+ 远投区<br/>尚未解锁该鱼种`}
      </div>
    `;
    dexGrid.appendChild(item);
  }
}

function drawFishArt(targetCtx, sp, cx, cy, scale, phase = 0, flip = false) {
  targetCtx.save();
  targetCtx.translate(cx, cy);
  if (flip) targetCtx.scale(-1, 1);
  targetCtx.scale(scale, scale);

  const wag = Math.sin(phase) * 8;

  // Glow for epic/mythic
  if (sp.rarity === 'MYTHIC' || sp.rarity === 'EPIC') {
    const g = targetCtx.createRadialGradient(0, 0, 8, 0, 0, 74);
    g.addColorStop(0, sp.color + '66');
    g.addColorStop(1, 'transparent');
    targetCtx.fillStyle = g;
    targetCtx.beginPath();
    targetCtx.arc(0, 0, 74, 0, Math.PI * 2);
    targetCtx.fill();
  }

  // Prefer open-source high-res sprite (Kenney CC0 Fish Pack or FluentUI 3D MIT) with animated swim wag!
  const spriteImg = FISH_SPRITES.get('kenney_' + sp.id) || FISH_SPRITES.get(sp.id);
  if (spriteImg) {
    targetCtx.rotate(Math.sin(phase) * 0.08);
    // Subtle swim squash/stretch synced to phase
    const sx = 1 + Math.sin(phase * 2) * 0.04;
    const sy = 1 - Math.sin(phase * 2) * 0.03;
    targetCtx.scale(sx, sy);
    const sz = sp.rarity === 'MYTHIC' ? 132 : sp.rarity === 'EPIC' ? 122 : 108;
    // Flip FluentUI fish (which face left) to face right when flip=false
    const isFluent = !FISH_SPRITES.get('kenney_' + sp.id);
    if (isFluent) targetCtx.scale(-1, 1);
    targetCtx.drawImage(spriteImg, -sz / 2, -sz / 2, sz, sz);
    targetCtx.restore();
    return;
  }

  // Tail fin
  targetCtx.fillStyle = sp.finColor;
  targetCtx.beginPath();
  targetCtx.moveTo(-36, 0);
  targetCtx.quadraticCurveTo(-56, -24 + wag, -68, -28 + wag);
  targetCtx.quadraticCurveTo(-55, wag * 0.5, -68, 28 + wag);
  targetCtx.quadraticCurveTo(-56, 24 + wag, -36, 0);
  targetCtx.fill();

  // Dorsal & ventral fins
  targetCtx.beginPath();
  targetCtx.moveTo(-12, -16);
  targetCtx.quadraticCurveTo(2, -36, 20, -16);
  targetCtx.fill();

  targetCtx.beginPath();
  targetCtx.moveTo(-14, 15);
  targetCtx.quadraticCurveTo(-2, 30, 12, 16);
  targetCtx.fill();

  // Main body gradient
  const bg = targetCtx.createLinearGradient(0, -24, 0, 24);
  bg.addColorStop(0, sp.bodyColor);
  bg.addColorStop(0.62, sp.bodyColor);
  bg.addColorStop(1, sp.bellyColor);
  targetCtx.fillStyle = bg;
  targetCtx.beginPath();
  targetCtx.ellipse(0, 0, 44, 21, 0, 0, Math.PI * 2);
  targetCtx.fill();

  // Koi spots or Dragon stripes
  if (sp.id === 'koi') {
    targetCtx.fillStyle = '#fff7ed';
    targetCtx.beginPath();
    targetCtx.ellipse(-10, -4, 15, 9, 0.2, 0, Math.PI * 2);
    targetCtx.ellipse(16, 4, 10, 7, -0.3, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.fillStyle = '#dc2626';
    targetCtx.beginPath();
    targetCtx.arc(24, -6, 7, 0, Math.PI * 2);
    targetCtx.fill();
  } else if (sp.id === 'dragon') {
    targetCtx.strokeStyle = '#fef08a';
    targetCtx.lineWidth = 2.4;
    for (let x = -22; x <= 18; x += 10) {
      targetCtx.beginPath();
      targetCtx.arc(x, 0, 13, -0.9, 0.9);
      targetCtx.stroke();
    }
    // Dragon whiskers
    targetCtx.strokeStyle = '#fde047';
    targetCtx.lineWidth = 2;
    targetCtx.beginPath();
    targetCtx.moveTo(40, 5);
    targetCtx.bezierCurveTo(54, 12, 58, 22, 66, 18);
    targetCtx.stroke();
  } else if (sp.id === 'tuna') {
    targetCtx.strokeStyle = '#93c5fd';
    targetCtx.lineWidth = 2;
    for (let x = -24; x <= 12; x += 9) {
      targetCtx.beginPath();
      targetCtx.moveTo(x, -12);
      targetCtx.lineTo(x - 4, 10);
      targetCtx.stroke();
    }
  }

  // Pectoral fin
  targetCtx.fillStyle = sp.finColor + 'cc';
  targetCtx.beginPath();
  targetCtx.moveTo(10, 5);
  targetCtx.quadraticCurveTo(0, 22, -12, 14);
  targetCtx.quadraticCurveTo(0, 8, 10, 5);
  targetCtx.fill();

  // Eye
  targetCtx.fillStyle = '#ffffff';
  targetCtx.beginPath();
  targetCtx.arc(28, -5, 5, 0, Math.PI * 2);
  targetCtx.fill();
  targetCtx.fillStyle = '#0f172a';
  targetCtx.beginPath();
  targetCtx.arc(29.5, -5, 2.6, 0, Math.PI * 2);
  targetCtx.fill();
  targetCtx.fillStyle = '#fff';
  targetCtx.beginPath();
  targetCtx.arc(30.5, -6.2, 1, 0, Math.PI * 2);
  targetCtx.fill();

  targetCtx.restore();
}

function addRipple(x, y, maxR = 48, color = 'rgba(165, 243, 252, 0.65)', speed = 1) {
  state.ripples.push({ x, y, r: 4, maxR, alpha: 0.9, color, speed });
}

function addSplash(x, y, count = 16, color = '#bae6fd', power = 1) {
  for (let i = 0; i < count; i++) {
    const a = -Math.PI * (0.15 + Math.random() * 0.7);
    const spd = (70 + Math.random() * 170) * power;
    state.particles.push({
      x: x + (Math.random() - 0.5) * 14,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      life: 0.45 + Math.random() * 0.45,
      maxLife: 0.9,
      r: 2 + Math.random() * 3.5,
      color,
    });
  }
}

function bobberScreenPos(norm, lat = 0) {
  const horizonY = H * 0.42;
  const nearY = H * 0.80;
  const y = nearY - (nearY - horizonY - 26) * Math.pow(norm, 0.85);
  const spread = (1 - norm * 0.45) * Math.min(W * 0.34, 340);
  const x = W * 0.5 + lat * spread;
  return { x, y };
}

function pickFishForDistance(distNorm) {
  const candidates = SPECIES.filter((s) => distNorm >= s.minDist - 0.05);
  const weights = candidates.map((s) => {
    const deepBonus = distNorm > 0.75 ? 1.8 : 1;
    if (s.rarity === 'MYTHIC') return 6 * deepBonus;
    if (s.rarity === 'EPIC') return 14 * deepBonus;
    if (s.rarity === 'RARE') return 24;
    if (s.rarity === 'UNCOMMON') return 36;
    return 44;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[0];
}

function resetToIdle(msg = '') {
  state.phase = 'idle';
  state.castPower = 0;
  state.imuPeakSwing = 0;
  state.fish = null;
  state.shadowVisible = false;
  state.tension = 40;
  state.rodFlex = 0;
  state.fishLateral = 0;
  setPhaseLabel('准备抛竿 · 按住语音键或空格甩杆');
  if (msg) showBanner(msg, '', 1.8);
}

function launchCast(power) {
  const clamped = Math.max(0.22, Math.min(1, power));
  state.phase = 'casting';
  state.castTargetNorm = 0.22 + clamped * 0.72;
  state.castProgress = 0;
  state.fishLateral = (Math.random() - 0.5) * 0.22;
  state.rodFlex = -0.7;
  shell.sfx.whoosh(0.85 + clamped * 0.5);
  const distM = Math.round(10 + clamped * 38);
  setPhaseLabel(`抛竿 ${distM}m…`);
  showBanner(clamped > 0.8 ? `🔥 超级远投 ${distM}m！(深水稀有区)` : `🎣 抛投 ${distM}m`, '', 1.5);
}

function enterWaiting() {
  state.phase = 'waiting';
  state.bobberNorm = state.castTargetNorm;
  const pos = bobberScreenPos(state.bobberNorm, state.fishLateral);
  state.bobberX = pos.x;
  state.bobberY = pos.y;
  addSplash(pos.x, pos.y, 18, '#e0f2fe', 0.8);
  addRipple(pos.x, pos.y, 65, 'rgba(186, 230, 253, 0.8)', 1.2);
  shell.sfx.splash();

  state.fish = pickFishForDistance(state.bobberNorm);
  state.waitTimer = 1.9 + Math.random() * 2.6;
  state.nibbleTimer = 0.7 + Math.random() * 0.8;
  state.shadowVisible = true;
  state.shadowDist = 115;
  state.shadowAngle = Math.random() * Math.PI * 2;
  setPhaseLabel('静候鱼讯… 留意浮漂下沉！');
}

function enterBite() {
  state.phase = 'bite';
  state.biteDuration = state.fish.hookWindow;
  state.biteTimer = state.biteDuration;
  state.bobberDip = 18;
  state.shake = 0.25;
  const pos = bobberScreenPos(state.bobberNorm, state.fishLateral);
  addSplash(pos.x, pos.y, 26, '#fef08a', 1.15);
  addRipple(pos.x, pos.y, 95, 'rgba(251, 191, 36, 0.9)', 1.8);
  shell.sfx.splash();
  shell.sfx.chime(9);
  shell.sfx.chime(12);
  setPhaseLabel('⚡ 咬钩了！立刻上扬提竿！');
  showBanner('⚡ BITE! 咬钩！立刻向上提竿 / 按空格！', 'alert', state.biteDuration + 0.15);
}

function triggerHook() {
  if (state.phase !== 'bite') return;
  const reactSec = state.biteDuration - state.biteTimer;
  state.perfectHook = reactSec < 0.45;
  state.phase = 'fighting';
  state.maxLineDist = 18 + state.bobberNorm * 28;
  state.lineDist = state.perfectHook ? state.maxLineDist * 0.86 : state.maxLineDist;
  state.tension = 46;
  state.dangerTime = 0;
  state.slackTime = 0;
  state.fishPullDir = Math.random() < 0.5 ? -1 : 1;
  state.fishPullTimer = 1.6 + Math.random() * 1.4;
  state.fishSurging = false;
  state.fishSurgeTimer = 2.0 + Math.random() * 1.5;
  state.imuCircleEnergy = 0;
  state.rodFlex = 0.9;
  state.shake = 0.32;

  const pos = bobberScreenPos(state.bobberNorm, state.fishLateral);
  addSplash(pos.x, pos.y, 30, '#67e8f9', 1.3);
  shell.sfx.hit(0.9);
  shell.sfx.chime(state.perfectHook ? 7 : 4);

  setPhaseLabel('遛鱼中！画圈收线 + 反向压竿控张力');
  showBanner(
    state.perfectHook
      ? `✨ 完美提竿！(${Math.round(reactSec * 1000)}ms) 快摇轮收线！`
      : `🎣 刺鱼成功！画圈收线并反向压竿！`,
    '',
    2.0
  );
}

function finishCatch() {
  state.phase = 'caught';
  const sp = state.fish;
  const randFactor = Math.pow(Math.random(), 1.35);
  const kg = sp.minKg + (sp.maxKg - sp.minKg) * (0.15 + randFactor * 0.85);
  const weightBonus = Math.round((kg / sp.maxKg) * sp.basePoints * 0.65);
  const perfectBonus = state.perfectHook ? Math.round(sp.basePoints * 0.2) : 0;
  const pts = sp.basePoints + weightBonus + perfectBonus;

  state.score += pts;
  state.catches++;
  hudScore.textContent = String(state.score);
  hudCount.textContent = String(state.catches);

  const prev = state.dex[sp.id] || { count: 0, bestKg: 0 };
  const isNewRecord = kg > prev.bestKg;
  state.dex[sp.id] = {
    count: prev.count + 1,
    bestKg: Math.max(prev.bestKg, kg),
  };
  saveDex(state.dex);
  updateDexProgress();

  const pos = bobberScreenPos(0.15, state.fishLateral);
  addSplash(pos.x, pos.y, 38, '#fde047', 1.5);
  shell.sfx.fanfare();

  // Populate catch card
  catchRarity.textContent = `${sp.rarity} · ${sp.rarityLabel}`;
  catchRarity.style.background = sp.color + '28';
  catchRarity.style.color = sp.color;
  catchRarity.style.border = `1px solid ${sp.color}88`;
  catchName.textContent = `${sp.name} (${sp.en})`;
  catchWeight.textContent = `${kg.toFixed(2)} kg`;
  catchPoints.textContent = `+${pts}`;
  catchRecord.hidden = !isNewRecord;
  catchFlavor.textContent = sp.flavor;

  const pctx = catchPreview.getContext('2d');
  pctx.clearRect(0, 0, catchPreview.width, catchPreview.height);
  drawFishArt(pctx, sp, catchPreview.width / 2, catchPreview.height / 2, 1.55, 0.3, false);

  catchOverlay.hidden = false;
}

function endTournament() {
  state.active = false;
  catchOverlay.hidden = true;
  dexOverlay.hidden = true;
  overlayTitle.textContent = '🏆 3分钟钓王赛结束！';
  overlayDesc.textContent = '渔获已计入海岸图鉴，再来一局冲击更高总分与传说龙王鱼吧！';
  resultSummary.hidden = false;
  const unlocked = SPECIES.filter((s) => state.dex[s.id]?.count > 0).length;
  resultSummary.innerHTML = `总积分：<strong>${state.score}</strong> 分 · 钓获 <strong>${state.catches}</strong> 条 · 图鉴解锁 <strong>${unlocked}/${SPECIES.length}</strong>`;
  btnStart.textContent = '再钓一局 🎣';
  startOverlay.hidden = false;
  shell.sfx.fanfare();
}

function startGame() {
  shell.sfx.ensure();
  state.active = true;
  state.score = 0;
  state.catches = 0;
  state.timeLeft = 180;
  hudScore.textContent = '0';
  hudCount.textContent = '0';
  hudTimerWrap.hidden = state.mode !== 'tournament';
  hudLeft.hidden = false;
  hudRight.hidden = false;
  startOverlay.hidden = true;
  catchOverlay.hidden = true;
  dexOverlay.hidden = true;
  resultSummary.hidden = true;
  updateDexProgress();
  resetToIdle('按住语音键前甩（或按住空格松开）开始抛竿！');
}

// UI event listeners
modeGroup.addEventListener('click', (e) => {
  const chip = e.target.closest('.vs-chip');
  if (!chip) return;
  for (const c of modeGroup.querySelectorAll('.vs-chip')) c.classList.remove('active');
  chip.classList.add('active');
  state.mode = chip.dataset.mode;
});

btnStart.addEventListener('click', startGame);
btnContinueFish.addEventListener('click', () => {
  catchOverlay.hidden = true;
  resetToIdle();
});

btnDex.addEventListener('click', () => {
  renderDexModal();
  dexOverlay.hidden = false;
});
btnCloseDex.addEventListener('click', () => {
  dexOverlay.hidden = true;
});
btnModeMenu.addEventListener('click', () => {
  state.active = false;
  overlayTitle.textContent = '🎣 体感垂钓大师';
  resultSummary.hidden = true;
  btnStart.textContent = '开始垂钓 🎣';
  startOverlay.hidden = false;
});

// Keyboard & Mouse fallback
window.addEventListener('keydown', (e) => {
  if (!state.active || !dexOverlay.hidden || !catchOverlay.hidden) {
    if (e.code === 'Space' && !catchOverlay.hidden) {
      e.preventDefault();
      catchOverlay.hidden = true;
      resetToIdle();
    }
    return;
  }
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = true;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') {
    if (state.phase === 'bite') triggerHook();
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) {
      if (state.phase === 'idle') {
        state.phase = 'charging';
        state.castPower = 0.15;
        state.castDir = 1;
        setPhaseLabel('蓄力中… 松开空格抛竿！');
      } else if (state.phase === 'bite') {
        triggerHook();
      } else if (state.phase === 'fighting') {
        state.spaceTapBoost = Math.min(1.4, state.spaceTapBoost + 0.55);
      }
    }
    state.keys.space = true;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = false;
  if (e.code === 'Space') {
    state.keys.space = false;
    if (state.active && state.phase === 'charging' && !state.imuPrimaryDown) {
      launchCast(state.castPower);
    }
  }
});

canvas.addEventListener('pointerdown', (e) => {
  if (!state.active || !dexOverlay.hidden || !catchOverlay.hidden) return;
  shell.sfx.ensure();
  state.mouseDown = true;
  if (state.phase === 'idle') {
    state.phase = 'charging';
    state.castPower = 0.15;
    state.castDir = 1;
    setPhaseLabel('蓄力中… 松开鼠标抛竿！');
  } else if (state.phase === 'bite') {
    triggerHook();
  } else if (state.phase === 'fighting') {
    state.spaceTapBoost = Math.min(1.4, state.spaceTapBoost + 0.5);
  }
  state.mouseLastAngle = Math.atan2(e.clientY - H * 0.65, e.clientX - W * 0.5);
});

window.addEventListener('pointerup', () => {
  if (state.mouseDown && state.active && state.phase === 'charging' && !state.imuPrimaryDown) {
    launchCast(state.castPower);
  }
  state.mouseDown = false;
  state.mouseLastAngle = null;
});

window.addEventListener('pointermove', (e) => {
  if (!state.active || state.phase !== 'fighting') return;
  const ang = Math.atan2(e.clientY - H * 0.65, e.clientX - W * 0.5);
  if (state.mouseLastAngle !== null) {
    let da = ang - state.mouseLastAngle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    if (Math.abs(da) > 0.04 && Math.abs(da) < 1.2) {
      state.mouseSpinBoost = Math.min(1.4, state.mouseSpinBoost + Math.abs(da) * 1.4);
    }
  }
  state.mouseLastAngle = ang;
});

function update(dt) {
  state.t += dt;
  state.shake = Math.max(0, state.shake - dt * 1.6);

  if (state.bannerTimer > 0) {
    state.bannerTimer -= dt;
    if (state.bannerTimer <= 0 && state.phase !== 'bite') {
      actionBanner.hidden = true;
    }
  }

  // Update ripples & particles
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    const rp = state.ripples[i];
    rp.r += dt * 42 * rp.speed;
    rp.alpha = Math.max(0, 1 - rp.r / rp.maxR);
    if (rp.r >= rp.maxR) state.ripples.splice(i, 1);
  }
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 380 * dt;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  if (!state.active || !dexOverlay.hidden || !catchOverlay.hidden) return;

  // Tournament countdown
  if (state.mode === 'tournament') {
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    const m = Math.floor(state.timeLeft / 60);
    const s = Math.floor(state.timeLeft % 60);
    hudTimer.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    if (state.timeLeft <= 0 && state.phase !== 'fighting') {
      endTournament();
      return;
    }
  }

  // Rod lean control (IMU roll or keyboard A/D)
  const keyLean = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
  const targetLean = keyLean !== 0 ? keyLean : Math.max(-1, Math.min(1, state.imuRoll * 1.45));
  state.rodLean += (targetLean - state.rodLean) * Math.min(1, dt * 10);

  if (state.phase === 'charging') {
    if (!state.imuPrimaryDown) {
      state.castPower += state.castDir * dt * 1.15;
      if (state.castPower >= 1) {
        state.castPower = 1;
        state.castDir = -1;
      } else if (state.castPower <= 0.12) {
        state.castPower = 0.12;
        state.castDir = 1;
      }
    }
    state.rodFlex = -0.35 - state.castPower * 0.5;
  } else if (state.phase === 'casting') {
    state.castProgress += dt * 1.65;
    state.rodFlex += (0.25 - state.rodFlex) * dt * 8;
    if (state.castProgress >= 1) {
      enterWaiting();
    }
  } else if (state.phase === 'waiting') {
    state.rodFlex += (0.05 - state.rodFlex) * dt * 6;
    state.bobberDip *= Math.pow(0.05, dt);
    state.waitTimer -= dt;
    state.nibbleTimer -= dt;
    state.shadowAngle += dt * 1.2;
    state.shadowDist = Math.max(18, state.shadowDist - dt * 28);

    if (state.nibbleTimer <= 0 && state.waitTimer > 0.35) {
      state.nibbleTimer = 0.75 + Math.random() * 0.9;
      state.bobberDip = 6;
      const pos = bobberScreenPos(state.bobberNorm, state.fishLateral);
      addRipple(pos.x, pos.y, 34, 'rgba(165, 243, 252, 0.7)', 1.1);
      shell.sfx.tone({ freq: 240, endFreq: 160, duration: 0.08, gain: 0.07 });
    }
    if (state.waitTimer <= 0) {
      enterBite();
    }
  } else if (state.phase === 'bite') {
    state.biteTimer -= dt;
    state.bobberDip = 14 + Math.sin(state.t * 36) * 5;
    if (Math.random() < dt * 9) {
      const pos = bobberScreenPos(state.bobberNorm, state.fishLateral);
      addSplash(pos.x, pos.y, 3, '#e0f2fe', 0.65);
    }
    if (state.biteTimer <= 0) {
      shell.sfx.fail();
      resetToIdle('💨 鱼跑掉了！下次咬钩更快向上提竿！');
    }
  } else if (state.phase === 'fighting') {
    const sp = state.fish;
    // Decay input boosts
    state.imuCircleEnergy = Math.max(0, state.imuCircleEnergy - dt * 1.45);
    state.spaceTapBoost = Math.max(0, state.spaceTapBoost - dt * 1.9);
    state.mouseSpinBoost = Math.max(0, state.mouseSpinBoost - dt * 2.0);
    const keyHoldReel = state.keys.space || state.mouseDown ? 0.68 : 0;
    const targetReel = Math.min(1.4, Math.max(state.imuCircleEnergy, state.spaceTapBoost, state.mouseSpinBoost, keyHoldReel));
    state.reelRate += (targetReel - state.reelRate) * Math.min(1, dt * 12);
    state.reelSpoolAngle += state.reelRate * dt * 14;

    // Reel click audio
    state.reelClickAccum += state.reelRate * dt * 10;
    if (state.reelClickAccum >= 1) {
      state.reelClickAccum = 0;
      shell.sfx.tone({ freq: 620 + state.tension * 4.5, duration: 0.025, type: 'triangle', gain: 0.045 });
    }

    // Fish AI pull direction & surge bursts
    state.fishPullTimer -= dt;
    if (state.fishPullTimer <= 0) {
      const dirs = [-1, 1, -1, 1, 0];
      state.fishPullDir = dirs[Math.floor(Math.random() * dirs.length)];
      state.fishPullTimer = (1.2 + Math.random() * 1.6) / sp.agility;
    }

    state.fishSurgeTimer -= dt;
    if (state.fishSurgeTimer <= 0) {
      state.fishSurging = !state.fishSurging;
      state.fishSurgeTimer = state.fishSurging
        ? 0.9 + Math.random() * 0.85
        : 1.5 + Math.random() * 1.7;
      if (state.fishSurging) {
        const pos = bobberScreenPos(state.bobberNorm, state.fishLateral);
        addSplash(pos.x, pos.y, 16, '#fef08a', 0.95);
        shell.sfx.splash();
        showBanner('⚠️ 大鱼发力狂奔！反向压竿，稍缓收线！', 'warn', 1.4);
      }
    }

    // Lateral fish swim
    state.fishLateral += (state.fishPullDir * 0.65 - state.fishLateral) * dt * 1.5;
    state.fishLateral = Math.max(-0.85, Math.min(0.85, state.fishLateral));

    // Counter-lean effectiveness: opposite sign of fishPullDir is GOOD!
    const counterAlign = state.fishPullDir === 0
      ? 1 - Math.abs(state.rodLean) * 0.4
      : Math.max(-1, Math.min(1, -state.fishPullDir * state.rodLean));

    // Tension physics
    const surgeFactor = state.fishSurging ? 1.75 : 1.0;
    const fishPullTension = (18 + 20 * sp.strength) * surgeFactor;
    const reelTension = state.reelRate * (state.fishSurging ? 38 : 20);
    const counterRelief = counterAlign > 0.25 ? counterAlign * 24 : counterAlign * 14;
    const baseDecay = 22;

    state.tension += (fishPullTension + reelTension - counterRelief - baseDecay) * dt;
    state.tension = Math.max(0, Math.min(100, state.tension));

    // Distance progress
    const sweetSpotBonus = state.tension >= 28 && state.tension <= 78 ? 1.25 : 0.85;
    const counterBonus = counterAlign > 0.3 ? 1.28 : 0.92;
    const pullIn = state.reelRate * (7.2 / Math.pow(sp.strength, 0.55)) * sweetSpotBonus * counterBonus;
    const fishRun = state.fishSurging ? 4.4 * sp.strength * (counterAlign > 0.35 ? 0.55 : 1.15) : 0.9 * sp.strength;
    state.lineDist = Math.max(0, Math.min(state.maxLineDist + 8, state.lineDist - (pullIn - fishRun) * dt));
    state.bobberNorm = Math.max(0.08, Math.min(0.95, (state.lineDist / state.maxLineDist) * state.castTargetNorm));

    // Rod flex & visual water commotion
    state.rodFlex = 0.4 + (state.tension / 100) * 0.95;
    if (Math.random() < dt * (state.fishSurging ? 12 : 4)) {
      const pos = bobberScreenPos(state.bobberNorm, state.fishLateral);
      addRipple(pos.x, pos.y, 44, 'rgba(186, 230, 253, 0.6)', 1.3);
      if (state.fishSurging) addSplash(pos.x, pos.y, 4, '#e0f2fe', 0.7);
    }

    // Check snap / escape / catch
    if (state.tension >= 96) {
      state.dangerTime += dt;
      state.shake = Math.max(state.shake, 0.16);
      if (state.dangerTime >= 0.85) {
        shell.sfx.boom();
        resetToIdle('💥 张力爆表断线了！发力时记得反向压竿并松缓摇轮！');
        return;
      }
    } else {
      state.dangerTime = Math.max(0, state.dangerTime - dt * 1.4);
    }

    if (state.tension <= 6) {
      state.slackTime += dt;
      if (state.slackTime >= 2.2) {
        shell.sfx.fail();
        resetToIdle('💨 鱼线太松，鱼挣脱了！保持摇轮张力在绿色区！');
        return;
      }
    } else {
      state.slackTime = Math.max(0, state.slackTime - dt * 2.0);
    }

    if (state.lineDist <= 0.4) {
      finishCatch();
    }
  }
}

function drawBackground() {
  const horizonY = H * 0.42;

  // Scenic painted sunset alpine-lake backdrop + animated parallax clouds
  if (FISH_SPRITES.drawBackdrop(ctx, 'backdrop', W, H, { alpha: 0.92, tint: 'rgba(6, 16, 34, 0.24)' })) {
    FISH_SPRITES.drawParallax(ctx, 'clouds', state.t * 10, 42, W, 130, { alpha: 0.42 });
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#071024');
    sky.addColorStop(0.76, '#6d2859');
    sky.addColorStop(1, '#f6bd60');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizonY + 2);
  }

  // Deep interactive water overlay for clear bobber/fish visibility
  const water = ctx.createLinearGradient(0, horizonY, 0, H);
  water.addColorStop(0, 'rgba(14, 46, 78, 0.46)');
  water.addColorStop(0.55, 'rgba(8, 28, 52, 0.72)');
  water.addColorStop(1, 'rgba(4, 15, 30, 0.88)');
  ctx.fillStyle = water;
  ctx.fillRect(0, horizonY, W, H - horizonY);

  // Real Kenney CC0 animated water surface ripples & seabed kelp/rocks
  FISH_SPRITES.drawParallax(ctx, 'water2', -state.t * 18, horizonY - 8, W, 42, { alpha: 0.28 });
  FISH_SPRITES.drawParallax(ctx, 'water1', state.t * 24, horizonY + 12, W, 44, { alpha: 0.22 });
  FISH_SPRITES.drawParallax(ctx, 'seabed', 0, H - 58, W, 62, { alpha: 0.45 });
  const sway = Math.sin(state.t * 1.9) * 0.08;
  FISH_SPRITES.draw(ctx, 'seaweedA', W * 0.09, H - 68, 72, 118, { rot: sway, alpha: 0.62 });
  FISH_SPRITES.draw(ctx, 'seaweedC', W * 0.16, H - 56, 62, 98, { rot: -sway, alpha: 0.55 });
  FISH_SPRITES.draw(ctx, 'rockA', W * 0.12, H - 24, 92, 54, { alpha: 0.7 });
  FISH_SPRITES.draw(ctx, 'seaweedE', W * 0.88, H - 66, 72, 114, { rot: -sway, alpha: 0.62 });
  FISH_SPRITES.draw(ctx, 'rockB', W * 0.85, H - 24, 98, 56, { alpha: 0.7 });
  for (let i = 0; i < 6; i++) {
    const bx = ((i * 197 + 80) % W);
    const by = H - (((state.t * (26 + i * 5) + i * 73) % (H - horizonY - 40)) + 20);
    FISH_SPRITES.draw(ctx, 'bubble', bx, by, 14 + (i % 3) * 4, 14 + (i % 3) * 4, { alpha: 0.35 });
  }

  // Animated water wave glints
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.14)';
  ctx.lineWidth = 1.4;
  for (let row = 0; row < 10; row++) {
    const y = horizonY + 26 + row * ((H - horizonY - 70) / 10);
    ctx.beginPath();
    for (let x = 0; x <= W; x += 28) {
      const wy = y + Math.sin(x * 0.015 + state.t * 1.4 + row) * (2 + row * 0.3);
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }

  // Depth zone lines (subtle hint that further casts = deep water)
  const deepY = bobberScreenPos(0.75, 0).y;
  ctx.save();
  ctx.setLineDash([6, 8]);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.beginPath();
  ctx.moveTo(W * 0.15, deepY);
  ctx.lineTo(W * 0.85, deepY);
  ctx.stroke();
  ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
  ctx.font = '600 11px sans-serif';
  ctx.fillText('深水稀有鱼区', W * 0.15, deepY - 6);
  ctx.restore();

  // Foreground wooden pier edge
  const pierY = H - 56;
  const pierGrad = ctx.createLinearGradient(0, pierY, 0, H);
  pierGrad.addColorStop(0, '#4a2e1b');
  pierGrad.addColorStop(1, '#26160c');
  ctx.fillStyle = pierGrad;
  ctx.fillRect(0, pierY, W, 56);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  for (let x = 0; x < W; x += 74) {
    ctx.beginPath();
    ctx.moveTo(x, pierY);
    ctx.lineTo(x - 12, H);
    ctx.stroke();
  }
}

function drawBobberAndFish(rodTip) {
  let bx = rodTip.x;
  let by = rodTip.y;

  if (state.phase === 'casting') {
    const target = bobberScreenPos(state.castTargetNorm, state.fishLateral);
    const p = state.castProgress;
    bx = rodTip.x + (target.x - rodTip.x) * p;
    by = rodTip.y + (target.y - rodTip.y) * p - Math.sin(p * Math.PI) * 145;
  } else if (state.phase === 'waiting' || state.phase === 'bite' || state.phase === 'fighting') {
    const pos = bobberScreenPos(state.bobberNorm, state.fishLateral);
    bx = pos.x;
    by = pos.y + Math.sin(state.t * 3.8) * 2.5 + state.bobberDip;
    state.bobberX = bx;
    state.bobberY = by;
  }

  // Fish shadow while waiting or fighting
  if ((state.phase === 'waiting' || state.phase === 'bite') && state.shadowVisible && state.fish) {
    const sx = bx + Math.cos(state.shadowAngle) * state.shadowDist;
    const sy = by + Math.sin(state.shadowAngle) * state.shadowDist * 0.42;
    ctx.save();
    ctx.translate(sx, sy);
    const dir = Math.atan2(by - sy, bx - sx);
    ctx.rotate(dir);
    ctx.fillStyle = 'rgba(2, 12, 24, 0.56)';
    const sz = state.fish.rarity === 'MYTHIC' ? 1.55 : state.fish.rarity === 'EPIC' ? 1.3 : 0.9;
    ctx.beginPath();
    ctx.ellipse(0, 0, 26 * sz, 9 * sz, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-24 * sz, 0);
    ctx.lineTo(-36 * sz, -9 * sz);
    ctx.lineTo(-36 * sz, 9 * sz);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  if (state.phase === 'fighting' && state.fish) {
    // Visible silhouette / flashing dorsal right under bobber!
    const fScale = Math.max(0.45, 0.95 - state.bobberNorm * 0.45);
    ctx.save();
    ctx.globalAlpha = 0.72;
    drawFishArt(ctx, state.fish, bx, by + 10, fScale, state.t * 16, state.fishPullDir < 0);
    ctx.restore();
  }

  // Fishing line
  if (state.phase !== 'idle' && state.phase !== 'charging') {
    ctx.save();
    const taut = state.phase === 'fighting' ? Math.min(1, state.tension / 70) : 0.1;
    const sag = (1 - taut) * 34;
    const midX = (rodTip.x + bx) * 0.5;
    const midY = (rodTip.y + by) * 0.5 + sag;
    ctx.strokeStyle = state.tension > 82 ? '#f87171' : 'rgba(224, 242, 254, 0.72)';
    ctx.lineWidth = state.tension > 82 ? 2.2 : 1.4;
    ctx.beginPath();
    ctx.moveTo(rodTip.x, rodTip.y);
    ctx.quadraticCurveTo(midX, midY, bx, by);
    ctx.stroke();
    ctx.restore();

    // Bobber
    if (state.phase !== 'fighting') {
      const scale = Math.max(0.55, 1.05 - state.bobberNorm * 0.42);
      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(scale, scale);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, -4, 8, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -4, 8, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-1.5, -18, 3, 9);
      ctx.restore();
    }

    // Bite reaction countdown ring
    if (state.phase === 'bite') {
      const frac = Math.max(0, state.biteTimer / state.biteDuration);
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(bx, by, 22 + frac * 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawRod() {
  const baseX = W * 0.5 + state.rodLean * 70;
  const baseY = H - 10;
  const leanOffset = state.rodLean * 165;
  const flexPull = state.phase === 'fighting' ? state.fishLateral * 85 : 0;
  const tipX = baseX + leanOffset + flexPull;
  const tipY = H * 0.54 + state.rodFlex * 95;
  const ctrlX = baseX + leanOffset * 0.42;
  const ctrlY = H * 0.66 - Math.max(0, -state.rodFlex) * 65;

  // Rod shadow
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(baseX + 6, baseY + 4);
  ctx.quadraticCurveTo(ctrlX + 6, ctrlY + 4, tipX + 4, tipY + 6);
  ctx.stroke();

  // Carbon rod shaft
  const grad = ctx.createLinearGradient(baseX, baseY, tipX, tipY);
  grad.addColorStop(0, '#78350f');
  grad.addColorStop(0.22, '#1e293b');
  grad.addColorStop(0.75, '#06b6d4');
  grad.addColorStop(1, '#e0f2fe');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(baseX, baseY);
  ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
  ctx.stroke();

  // Spinning reel visual near grip
  const reelX = baseX + (ctrlX - baseX) * 0.24 + 14;
  const reelY = baseY + (ctrlY - baseY) * 0.24;
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(reelX, reelY, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(reelX, reelY, 11, 0, Math.PI * 2);
  ctx.stroke();
  // Crank arm rotating as player reels
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(reelX, reelY);
  ctx.lineTo(reelX + Math.cos(state.reelSpoolAngle) * 16, reelY + Math.sin(state.reelSpoolAngle) * 16);
  ctx.stroke();
  ctx.restore();

  return { x: tipX, y: tipY };
}

function drawGameplayMeters() {
  // Cast power meter
  if (state.phase === 'charging') {
    const mw = 280;
    const mh = 18;
    const mx = (W - mw) / 2;
    const my = H - 108;
    ctx.save();
    ctx.fillStyle = 'rgba(11, 17, 26, 0.85)';
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(mx - 10, my - 30, mw + 20, 62, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e0f2fe';
    ctx.font = '700 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`抛竿蓄力 ${Math.round(state.castPower * 100)}% — 远投深水出稀有大鱼！`, W / 2, my - 10);

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 9);
    ctx.fill();

    const g = ctx.createLinearGradient(mx, 0, mx + mw, 0);
    g.addColorStop(0, '#38bdf8');
    g.addColorStop(0.65, '#34f5a8');
    g.addColorStop(1, '#facc15');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(mx, my, mw * state.castPower, mh, 9);
    ctx.fill();
    ctx.restore();
  }

  // Fighting HUD: Tension bar, line distance, fish pull counter indicator, reel RPM dial
  if (state.phase === 'fighting') {
    const panelW = Math.min(440, W - 36);
    const px = (W - panelW) / 2;
    const py = H - 134;

    ctx.save();
    ctx.fillStyle = 'rgba(8, 17, 30, 0.86)';
    ctx.strokeStyle = state.tension > 84 ? '#f87171' : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(px, py, panelW, 80, 14);
    ctx.fill();
    ctx.stroke();

    // Header row
    ctx.font = '700 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText(`剩余线距：${state.lineDist.toFixed(1)} m`, px + 16, py + 23);

    // Direction counter hint
    ctx.textAlign = 'right';
    const dirTxt =
      state.fishPullDir < 0 ? '鱼向左逃！→ 向右压竿 (D / 右倾)' :
      state.fishPullDir > 0 ? '← 向左压竿 (A / 左倾)！鱼向右逃' :
      '鱼潜底中！稳定居中摇轮收线';
    ctx.fillStyle = state.fishSurging ? '#fde047' : '#67e8f9';
    ctx.fillText(dirTxt, px + panelW - 16, py + 23);

    // Tension bar with green sweet spot
    const bx = px + 16;
    const by = py + 36;
    const bw = panelW - 32;
    const bh = 16;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 8);
    ctx.fill();

    // Sweet spot zone (28%..78%)
    ctx.fillStyle = 'rgba(52, 245, 168, 0.28)';
    ctx.fillRect(bx + bw * 0.28, by, bw * 0.50, bh);
    // Danger zone (>85%)
    ctx.fillStyle = 'rgba(248, 113, 113, 0.35)';
    ctx.fillRect(bx + bw * 0.85, by, bw * 0.15, bh);

    // Current tension fill
    const tFrac = state.tension / 100;
    ctx.fillStyle = state.tension > 85 ? '#ef4444' : state.tension >= 28 ? '#34f5a8' : '#38bdf8';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw * tFrac, bh, 8);
    ctx.fill();

    // Bottom tiny status
    ctx.font = '600 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`张力 ${Math.round(state.tension)}% (保持绿色最佳区)`, bx, py + 68);
    ctx.textAlign = 'right';
    ctx.fillStyle = state.reelRate > 0.2 ? '#34f5a8' : '#fbbf24';
    ctx.fillText(state.reelRate > 0.2 ? '● 正在摇轮收线！' : '○ 手腕画圈 / 空格收线', bx + bw, py + 68);

    ctx.restore();
  }
}

function render() {
  ctx.save();
  ctx.scale(dpr, dpr);
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake * 14, (Math.random() - 0.5) * state.shake * 14);
  }

  drawBackground();

  // Water ripples
  for (const rp of state.ripples) {
    ctx.save();
    ctx.strokeStyle = rp.color;
    ctx.globalAlpha = rp.alpha;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const rodTip = drawRod();
  drawBobberAndFish(rodTip);

  // Splash particles
  for (const p of state.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (state.active) drawGameplayMeters();
  ctx.restore();
}

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}
updateDexProgress();
requestAnimationFrame(loop);
