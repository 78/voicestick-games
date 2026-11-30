import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

// Open-source MIT Microsoft FluentUI 3D fruit & bomb sprites + Kenney CC0 Splat & Wood/Dojo textures
const FRUIT_SPRITES = new SpriteBank('../assets/').load({
  watermelon: 'sprites/fluent/watermelon.png',
  orange: 'sprites/fluent/tangerine.png',
  kiwi: 'sprites/fluent/kiwi.png',
  dragonfruit: 'sprites/fluent/strawberry.png',
  lemon: 'sprites/fluent/lemon.png',
  peach: 'sprites/fluent/peach.png',
  golden: 'sprites/fluent/pineapple.png',
  bomb: 'sprites/fluent/bomb.png',
  dojoBg: 'covers/fruit-slash.jpg',
  woodBg: 'kenney/stall/bg_wood.png',
  splat0: 'kenney/splat/splat00.png',
  splat1: 'kenney/splat/splat01.png',
  splat2: 'kenney/splat/splat02.png',
  splat3: 'kenney/splat/splat03.png',
  spark: 'kenney/particles/spark_05.png',
});

// ---------------------------------------------------------------------------
// Fruit definitions & procedural drawing
// ---------------------------------------------------------------------------
const FRUIT_TYPES = [
  {
    id: 'watermelon',
    name: '西瓜',
    radius: 44,
    points: 2,
    rind: '#15803d',
    rindStripe: '#052e16',
    innerRind: '#bbf7d0',
    flesh: '#f43f5e',
    juice: '#fb7185',
    seeds: '#1c1917',
    weight: 1.0,
  },
  {
    id: 'orange',
    name: '香橙',
    radius: 34,
    points: 2,
    rind: '#f97316',
    rindStripe: '#ea580c',
    innerRind: '#ffedd5',
    flesh: '#fb923c',
    juice: '#fdba74',
    seeds: '#fef3c7',
    weight: 1.15,
  },
  {
    id: 'kiwi',
    name: '猕猴桃',
    radius: 31,
    points: 2,
    rind: '#854d0e',
    rindStripe: '#713f12',
    innerRind: '#d9f99d',
    flesh: '#84cc16',
    juice: '#a3e635',
    seeds: '#111827',
    weight: 1.1,
  },
  {
    id: 'dragonfruit',
    name: '火龙果',
    radius: 37,
    points: 3,
    rind: '#db2777',
    rindStripe: '#9d174d',
    innerRind: '#fbcfe8',
    flesh: '#f8fafc',
    juice: '#f472b6',
    seeds: '#1e293b',
    weight: 0.9,
  },
  {
    id: 'lemon',
    name: '青柠',
    radius: 30,
    points: 2,
    rind: '#eab308',
    rindStripe: '#ca8a04',
    innerRind: '#fef9c3',
    flesh: '#fde047',
    juice: '#fef08a',
    seeds: '#fefce8',
    weight: 1.1,
  },
  {
    id: 'peach',
    name: '白桃',
    radius: 35,
    points: 3,
    rind: '#fb7185',
    rindStripe: '#fda4af',
    innerRind: '#ffe4e6',
    flesh: '#fecdd3',
    juice: '#fda4af',
    seeds: '#be123c',
    weight: 0.95,
  },
];

const GOLDEN_PEACH = {
  id: 'golden',
  name: '黄金桃',
  radius: 38,
  points: 10,
  rind: '#f59e0b',
  rindStripe: '#fde047',
  innerRind: '#fef9c3',
  flesh: '#fcd34d',
  juice: '#fde047',
  seeds: '#b45309',
  golden: true,
};

const STORAGE_PREFIX = 'vs_fruit_slash_best_';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function distPointToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// ---------------------------------------------------------------------------
// DOM references & Canvas setup
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const hudLeft = document.getElementById('hud-left');
const hudRight = document.getElementById('hud-right');
const hudIaido = document.getElementById('hud-iaido');
const hudScore = document.getElementById('hud-score');
const hudBest = document.getElementById('hud-best');
const hudMaxCombo = document.getElementById('hud-max-combo');
const hudModeLabel = document.getElementById('hud-mode-label');
const hudTimer = document.getElementById('hud-timer');
const btnEndZen = document.getElementById('btn-end-zen');
const iaidoFill = document.getElementById('iaido-fill');
const iaidoStatus = document.getElementById('iaido-status');

const overlayStart = document.getElementById('overlay-start');
const overlayEnd = document.getElementById('overlay-end');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const endRank = document.getElementById('end-rank');
const endTitle = document.getElementById('end-title');
const endScore = document.getElementById('end-score');
const endSliced = document.getElementById('end-sliced');
const endCombo = document.getElementById('end-combo');
const endIaido = document.getElementById('end-iaido');
const endRecord = document.getElementById('end-record');

let W = window.innerWidth;
let H = window.innerHeight;
let DPR = Math.min(window.devicePixelRatio || 1, 2);

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(W * DPR);
  canvas.height = Math.floor(H * DPR);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------------------
// Ambient Sakura Petals for Japanese Dojo atmosphere
// ---------------------------------------------------------------------------
const petals = Array.from({ length: 24 }, () => ({
  x: Math.random() * W,
  y: Math.random() * H,
  vx: -12 - Math.random() * 24,
  vy: 14 + Math.random() * 22,
  size: 5 + Math.random() * 6,
  angle: Math.random() * Math.PI * 2,
  spin: (Math.random() - 0.5) * 2.2,
  alpha: 0.16 + Math.random() * 0.28,
}));

// ---------------------------------------------------------------------------
// Game State
// ---------------------------------------------------------------------------
const state = {
  phase: 'menu', // 'menu' | 'playing' | 'ended'
  mode: 'arcade', // 'arcade' | 'zen'
  score: 0,
  best: 0,
  slicedCount: 0,
  maxCombo: 0,
  iaidoUses: 0,
  timeLeft: 60,
  elapsed: 0,
  spawnTimer: 0.6,

  // Entities
  fruits: [],
  halves: [],
  particles: [],
  stains: [],
  slashes: [],
  popups: [],
  shockwaves: [],

  // Combo tracker (multi-fruit within 150ms slash window)
  comboCount: 0,
  comboTimer: 0,
  comboX: 0,
  comboY: 0,

  // Iaido (Bullet-Time Slow-Mo)
  iaidoEnergy: 55, // 0..100
  iaidoCharging: false,
  iaidoHoldTime: 0,
  iaidoFlash: 0,
  hitStop: 0,
  shake: 0,
  bombFlash: 0,

  // Pointer & IMU blade cursor
  pointerDown: false,
  pointerX: W * 0.5,
  pointerY: H * 0.5,
  trail: [], // [{x, y, life, iaido}]
  imuActive: false,
  imuCursorX: W * 0.5,
  imuCursorY: H * 0.5,
  imuAngle: -Math.PI / 4,

  // IMU Peak Slash Detector
  imuSlashCooldown: 0,
  imuPeakMag: 0,
  imuPeakGyro: [0, 0, 0],
  imuPeakTimer: 0,
  primaryHeld: false,
  spaceHeld: false,

  // Keyboard 8-way slash state
  keysDown: new Set(),
  keySlashCooldown: 0,
};

function getBestScore(mode) {
  try {
    return Number(localStorage.getItem(STORAGE_PREFIX + mode) || 0) || 0;
  } catch {
    return 0;
  }
}

function saveBestScore(mode, val) {
  try {
    localStorage.setItem(STORAGE_PREFIX + mode, String(val));
  } catch {}
}

// ---------------------------------------------------------------------------
// VoiceStick GameShell Integration
// ---------------------------------------------------------------------------
const shell = new VoiceStickGameShell({
  title: '居合切水果',
  subtitle: 'SAMURAI FRUIT SLASH',
  roles: ['racket'],
  accent: '#fb7185',
  controlsHint: 'StickS3 高速挥砍切果 · 按住语音键居合蓄力 | 鼠标划切 · WASD/方向键 8向斩 · Space 居合',
  onSample: (_sample, _role, tracker) => {
    if (shell.calibOpen) return;
    state.imuActive = true;
    const targetX = clamp(W * (0.5 + tracker.roll * 0.44), 60, W - 60);
    const targetY = clamp(H * (0.54 + tracker.pitch * 0.36), 90, H - 90);
    state.imuCursorX += (targetX - state.imuCursorX) * 0.28;
    state.imuCursorY += (targetY - state.imuCursorY) * 0.28;
    state.imuAngle = Math.atan2(tracker.pitch, tracker.roll || 0.001);

    if (state.phase !== 'playing') return;

    const now = performance.now();
    const gMag = tracker.gyroMag;
    if (gMag > 360 && now > state.imuSlashCooldown) {
      if (gMag > state.imuPeakMag) {
        state.imuPeakMag = gMag;
        state.imuPeakGyro = [...tracker.gyro];
      }
      if (state.imuPeakTimer === 0) {
        state.imuPeakTimer = now + 38; // short peak-capture window for accurate direction
      }
    }

    if (state.imuPeakTimer > 0 && (now >= state.imuPeakTimer || gMag < state.imuPeakMag * 0.72)) {
      const [gx, gy] = state.imuPeakGyro;
      const angle = Math.atan2(gy, gx);
      const power = clamp((state.imuPeakMag - 320) / 500, 0.35, 1.3);
      state.imuPeakTimer = 0;
      state.imuPeakMag = 0;
      state.imuSlashCooldown = now + 135;

      if (state.iaidoCharging && state.iaidoHoldTime > 0.08) {
        releaseIaidoSlash(angle);
      } else {
        triggerDirectionalKatanaSlash(angle, power, state.imuCursorX, state.imuCursorY);
      }
    }
  },
  onButton: ({ button, action }) => {
    if (button === 'primary') {
      if (action === 'down') {
        state.primaryHeld = true;
        if (state.phase === 'menu' || state.phase === 'ended') {
          startGame();
        } else {
          beginIaidoCharge();
        }
      } else if (action === 'up') {
        state.primaryHeld = false;
        if (state.phase === 'playing' && state.iaidoCharging) {
          releaseIaidoSlash(state.imuAngle);
        }
      }
    } else if (button === 'secondary' && action === 'down') {
      if (state.phase === 'menu') {
        setMode(state.mode === 'arcade' ? 'zen' : 'arcade');
      } else if (state.phase === 'playing' && state.mode === 'zen') {
        endGame('禅意修行完毕');
      }
    }
  },
  onRecenter: () => {
    state.imuCursorX = W * 0.5;
    state.imuCursorY = H * 0.54;
  },
});

// ---------------------------------------------------------------------------
// Mode selection & UI wiring
// ---------------------------------------------------------------------------
function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('#mode-selector .vs-chip, #end-mode-selector .vs-chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.mode === mode);
  });
}

document.querySelectorAll('#mode-selector .vs-chip, #end-mode-selector .vs-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    shell.sfx.tone({ freq: 560, duration: 0.06, gain: 0.1 });
    setMode(chip.dataset.mode);
  });
});

btnStart.addEventListener('click', () => startGame());
btnReplay.addEventListener('click', () => startGame());
btnEndZen.addEventListener('click', () => {
  if (state.phase === 'playing') endGame('禅意修行完毕');
});

function startGame() {
  shell.sfx.ensure();
  shell.sfx.whoosh(1.25);

  state.phase = 'playing';
  state.score = 0;
  state.best = getBestScore(state.mode);
  state.slicedCount = 0;
  state.maxCombo = 0;
  state.iaidoUses = 0;
  state.timeLeft = 60;
  state.elapsed = 0;
  state.spawnTimer = 0.45;

  state.fruits = [];
  state.halves = [];
  state.particles = [];
  state.stains = [];
  state.slashes = [];
  state.popups = [];
  state.shockwaves = [];
  state.trail = [];

  state.comboCount = 0;
  state.comboTimer = 0;
  state.iaidoEnergy = 55;
  state.iaidoCharging = false;
  state.iaidoHoldTime = 0;
  state.iaidoFlash = 0;
  state.hitStop = 0;
  state.shake = 0;
  state.bombFlash = 0;

  overlayStart.hidden = true;
  overlayEnd.hidden = true;
  hudLeft.hidden = false;
  hudRight.hidden = false;
  hudIaido.hidden = false;
  hudModeLabel.textContent = state.mode === 'arcade' ? '街机 60s' : '禅意无限';
  btnEndZen.hidden = state.mode !== 'zen';

  updateHud();
}

function endGame(reasonTitle = '时间到！') {
  state.phase = 'ended';
  state.iaidoCharging = false;

  const prevBest = getBestScore(state.mode);
  const isNewRecord = state.score > prevBest && state.score > 0;
  if (isNewRecord) {
    saveBestScore(state.mode, state.score);
    state.best = state.score;
  }

  let rank = '见习刀童';
  if (state.score >= 220) rank = '⚡ 剑圣 · 天下一闪';
  else if (state.score >= 145) rank = '🔥 居合达人';
  else if (state.score >= 85) rank = '⚔️ 侍刀剑豪';
  else if (state.score >= 40) rank = '🎋 新锐浪人';

  endRank.textContent = rank;
  endTitle.textContent = reasonTitle;
  endScore.textContent = String(state.score);
  endSliced.textContent = String(state.slicedCount);
  endCombo.textContent = `${state.maxCombo}x`;
  endIaido.textContent = `${state.iaidoUses} 次`;
  endRecord.hidden = !isNewRecord;

  hudLeft.hidden = true;
  hudRight.hidden = true;
  hudIaido.hidden = true;
  overlayEnd.hidden = false;

  if (state.score >= 40) shell.sfx.fanfare();
  else shell.sfx.chime(2);
}

function updateHud() {
  hudScore.textContent = String(state.score);
  hudBest.textContent = String(Math.max(state.best, state.score));
  hudMaxCombo.textContent = `${state.maxCombo}x`;

  if (state.mode === 'arcade') {
    hudTimer.textContent = state.timeLeft.toFixed(1);
    hudTimer.classList.toggle('urgent', state.timeLeft <= 10);
  } else {
    const mins = Math.floor(state.elapsed / 60);
    const secs = Math.floor(state.elapsed % 60).toString().padStart(2, '0');
    hudTimer.textContent = `${mins}:${secs}`;
    hudTimer.classList.remove('urgent');
  }

  iaidoFill.style.width = `${clamp(state.iaidoEnergy, 0, 100).toFixed(1)}%`;
  if (state.iaidoCharging) {
    iaidoStatus.textContent = '🔥 居合蓄力中 — 松手或快挥斩出！';
    iaidoStatus.classList.add('ready');
  } else if (state.iaidoEnergy >= 35) {
    iaidoStatus.textContent = '⚡ 就绪 · 按住语音键 / Space';
    iaidoStatus.classList.add('ready');
  } else {
    iaidoStatus.textContent = `剑气 ${Math.floor(state.iaidoEnergy)}%`;
    iaidoStatus.classList.remove('ready');
  }
}

// ---------------------------------------------------------------------------
// Iaido Bullet-Time & Katana Slashing
// ---------------------------------------------------------------------------
function beginIaidoCharge() {
  if (state.phase !== 'playing') return;
  if (state.iaidoEnergy < 22) {
    shell.sfx.tone({ freq: 180, duration: 0.08, type: 'sawtooth', gain: 0.08 });
    return;
  }
  if (!state.iaidoCharging) {
    state.iaidoCharging = true;
    state.iaidoHoldTime = 0;
    shell.sfx.tone({ freq: 240, endFreq: 520, duration: 0.25, type: 'sine', gain: 0.14 });
  }
}

function releaseIaidoSlash(angle = -0.35) {
  if (!state.iaidoCharging) return;
  state.iaidoCharging = false;

  const usable = state.iaidoEnergy >= 20;
  if (!usable) return;

  const chargeBonus = clamp(state.iaidoHoldTime / 0.65, 0.35, 1.15);
  state.iaidoEnergy = Math.max(0, state.iaidoEnergy - 48);
  state.iaidoUses++;
  state.iaidoFlash = 1.0;
  state.hitStop = 0.085;
  state.shake = Math.max(state.shake, 22);

  // Full-screen crimson Iaido arc
  const diag = Math.hypot(W, H) * 0.62;
  const cx = W * 0.5;
  const cy = H * 0.5;
  const x1 = cx - Math.cos(angle) * diag;
  const y1 = cy - Math.sin(angle) * diag;
  const x2 = cx + Math.cos(angle) * diag;
  const y2 = cy + Math.sin(angle) * diag;

  state.slashes.push({
    x1,
    y1,
    x2,
    y2,
    life: 0.55,
    maxLife: 0.55,
    width: 28,
    crimson: true,
  });

  // Secondary cross-flash arcs for anime samurai feel
  const perp = angle + (Math.random() > 0.5 ? 0.14 : -0.14);
  state.slashes.push({
    x1: cx - Math.cos(perp) * diag * 0.85,
    y1: cy - Math.sin(perp) * diag * 0.85,
    x2: cx + Math.cos(perp) * diag * 0.85,
    y2: cy + Math.sin(perp) * diag * 0.85,
    life: 0.38,
    maxLife: 0.38,
    width: 11,
    crimson: true,
  });

  // Iaido cleanly bisects ALL non-bomb fruits on screen!
  const targets = state.fruits.filter((f) => !f.isBomb && !f.sliced);
  if (targets.length > 0) {
    let gained = 0;
    for (const f of targets) {
      sliceFruit(f, angle, true);
      gained += f.def.points;
    }
    const iaidoBonus = Math.round(targets.length * 3 * chargeBonus);
    state.score += iaidoBonus;
    if (targets.length > state.maxCombo) state.maxCombo = targets.length;
    addPopup(
      W * 0.5,
      H * 0.36,
      `⚡ 居合·一闪！${targets.length}连斩 +${gained + iaidoBonus}`,
      '#fde047',
      34
    );
    shell.sfx.clang();
    shell.sfx.slash(targets.length + 3);
    shell.sfx.chime(Math.min(11, targets.length + 2));
  } else {
    addPopup(W * 0.5, H * 0.42, '⚡ 居合空斩', '#fda4af', 24);
    shell.sfx.whoosh(1.4);
  }
}

function triggerDirectionalKatanaSlash(angle, power = 1, originX = W * 0.5, originY = H * 0.5) {
  // Gently assist center toward nearby fruit cluster when using StickS3 / keyboard
  let cx = originX;
  let cy = originY;
  const activeFruits = state.fruits.filter((f) => !f.isBomb && !f.sliced);
  if (activeFruits.length > 0) {
    let bestF = activeFruits[0];
    let bestD = Infinity;
    for (const f of activeFruits) {
      const d = Math.hypot(f.x - originX, f.y - originY);
      if (d < bestD) {
        bestD = d;
        bestF = f;
      }
    }
    cx = originX * 0.35 + bestF.x * 0.65;
    cy = originY * 0.35 + bestF.y * 0.65;
  }

  const halfLen = Math.min(W, H) * (0.42 + power * 0.2);
  const x1 = cx - Math.cos(angle) * halfLen;
  const y1 = cy - Math.sin(angle) * halfLen;
  const x2 = cx + Math.cos(angle) * halfLen;
  const y2 = cy + Math.sin(angle) * halfLen;

  state.slashes.push({
    x1,
    y1,
    x2,
    y2,
    life: 0.28,
    maxLife: 0.28,
    width: 14 + power * 6,
    crimson: false,
  });

  // Add trail points for visual sparkle
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    state.trail.push({
      x: x1 + (x2 - x1) * t,
      y: y1 + (y2 - y1) * t,
      life: 0.16,
      maxLife: 0.16,
    });
  }

  shell.sfx.whoosh(0.95 + power * 0.3);
  testSegmentAgainstEntities(x1, y1, x2, y2, angle, 24);
}

function testSegmentAgainstEntities(x1, y1, x2, y2, cutAngle, extraPad = 10) {
  for (const entity of state.fruits) {
    if (entity.sliced) continue;
    const hitDist = distPointToSegment(entity.x, entity.y, x1, y1, x2, y2);
    if (hitDist <= entity.radius + extraPad) {
      if (entity.isBomb) {
        triggerBombExplosion(entity);
      } else {
        sliceFruit(entity, cutAngle, false);
      }
    }
  }
}

function sliceFruit(f, cutAngle, fromIaido) {
  f.sliced = true;
  state.slicedCount++;
  state.score += f.def.points;

  // Build Iaido energy
  if (!fromIaido) {
    state.iaidoEnergy = clamp(state.iaidoEnergy + (f.def.golden ? 40 : 7.5), 0, 100);
  }

  // Track rapid combo window (for mouse/IMU swipes)
  if (!fromIaido) {
    state.comboCount++;
    state.comboTimer = 0.15;
    state.comboX = f.x;
    state.comboY = f.y;
  }

  // Spawn two physics halves split cleanly along cutAngle
  const nx = -Math.sin(cutAngle);
  const ny = Math.cos(cutAngle);
  const splitSpeed = 140 + Math.random() * 80;
  for (const side of [-1, 1]) {
    state.halves.push({
      x: f.x + nx * side * 6,
      y: f.y + ny * side * 6,
      vx: f.vx + nx * side * splitSpeed + Math.cos(cutAngle) * 35,
      vy: f.vy + ny * side * splitSpeed - 65,
      rot: f.rot,
      vrot: f.vrot + side * (3.2 + Math.random() * 2.6),
      cutRelAngle: cutAngle - f.rot,
      side,
      def: f.def,
      radius: f.radius,
      alpha: 1,
    });
  }

  // Wall juice splatter stain
  state.stains.push({
    x: f.x,
    y: f.y,
    color: f.def.juice,
    radius: f.radius * (0.95 + Math.random() * 0.55),
    alpha: 0.42,
    blobs: Array.from({ length: 6 }, () => ({
      ang: Math.random() * Math.PI * 2,
      dist: f.radius * (0.4 + Math.random() * 0.85),
      r: 5 + Math.random() * 11,
    })),
  });
  if (state.stains.length > 26) state.stains.shift();

  // Directional juice droplets + sparkle
  const count = f.def.golden ? 26 : 16;
  for (let i = 0; i < count; i++) {
    const spread = cutAngle + (Math.random() - 0.5) * 2.2;
    const spd = 140 + Math.random() * 440;
    state.particles.push({
      x: f.x,
      y: f.y,
      vx: Math.cos(spread) * spd,
      vy: Math.sin(spread) * spd - 60,
      r: 3 + Math.random() * 5.5,
      color: i % 4 === 0 ? f.def.flesh : f.def.juice,
      life: 0.48 + Math.random() * 0.35,
      maxLife: 0.8,
      gravity: 680,
    });
  }

  // Cut flash ring
  state.shockwaves.push({
    x: f.x,
    y: f.y,
    r: f.radius * 0.4,
    maxR: f.radius * 2.3,
    color: fromIaido ? '#fde047' : f.def.juice,
    life: 0.24,
    maxLife: 0.24,
  });

  if (!fromIaido) {
    shell.sfx.slash(state.comboCount);
    if (f.def.golden) {
      shell.sfx.chime(7);
      addPopup(f.x, f.y - 20, `✨ 黄金桃 +${f.def.points}`, '#fde047', 26);
      state.shake = Math.max(state.shake, 9);
    } else {
      addPopup(f.x, f.y - 16, `+${f.def.points}`, '#ffffff', 20);
      state.shake = Math.max(state.shake, 4.5);
    }
  }
}

function triggerBombExplosion(bomb) {
  bomb.sliced = true;
  state.score = Math.max(0, state.score - 15);
  state.comboCount = 0;
  state.comboTimer = 0;
  state.bombFlash = 0.85;
  state.shake = 28;
  state.hitStop = 0.09;

  shell.sfx.boom();
  addPopup(bomb.x, bomb.y - 12, '💥 炸弹 -15', '#fb7185', 32);

  state.shockwaves.push({
    x: bomb.x,
    y: bomb.y,
    r: 18,
    maxR: 260,
    color: '#ef4444',
    life: 0.45,
    maxLife: 0.45,
  });

  for (let i = 0; i < 38; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 120 + Math.random() * 580;
    state.particles.push({
      x: bomb.x,
      y: bomb.y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      r: 4 + Math.random() * 8,
      color: i % 3 === 0 ? '#fef08a' : i % 2 === 0 ? '#f97316' : '#ef4444',
      life: 0.55 + Math.random() * 0.45,
      maxLife: 1.0,
      gravity: 420,
    });
  }
}

function flushCombo() {
  if (state.comboCount >= 3) {
    const bonus = state.comboCount * 2;
    state.score += bonus;
    state.iaidoEnergy = clamp(state.iaidoEnergy + state.comboCount * 4.5, 0, 100);
    if (state.comboCount > state.maxCombo) state.maxCombo = state.comboCount;
    addPopup(
      clamp(state.comboX, 140, W - 140),
      clamp(state.comboY - 38, 120, H - 140),
      `🔥 ${state.comboCount}x COMBO! +${bonus}`,
      '#fde047',
      30
    );
    shell.sfx.chime(Math.min(11, state.comboCount));
    state.shake = Math.max(state.shake, 8 + state.comboCount * 1.4);
  } else if (state.comboCount > state.maxCombo) {
    state.maxCombo = state.comboCount;
  }
  state.comboCount = 0;
  state.comboTimer = 0;
}

function addPopup(x, y, text, color = '#fff', size = 22) {
  state.popups.push({
    x,
    y,
    vy: -68,
    text,
    color,
    size,
    life: 0.95,
    maxLife: 0.95,
  });
}

// ---------------------------------------------------------------------------
// Wave Spawner
// ---------------------------------------------------------------------------
function spawnWave() {
  const progress = state.mode === 'arcade' ? 1 - state.timeLeft / 60 : Math.min(1, state.elapsed / 90);
  const count = Math.floor(2 + Math.random() * (2.5 + progress * 2.8));
  const bombChance = state.mode === 'arcade' ? 0.14 + progress * 0.1 : 0;

  let bombsInWave = 0;
  for (let i = 0; i < count; i++) {
    const isBomb = bombsInWave < 1 && Math.random() < bombChance;
    if (isBomb) bombsInWave++;

    const isGolden = !isBomb && Math.random() < 0.065;
    const def = isGolden
      ? GOLDEN_PEACH
      : FRUIT_TYPES[Math.floor(Math.random() * FRUIT_TYPES.length)];

    const margin = Math.min(140, W * 0.16);
    const x = margin + Math.random() * (W - margin * 2);
    const y = H + 55 + i * 24;

    // Aim cleanly toward upper middle of viewport
    const apexY = H * (0.14 + Math.random() * 0.28);
    const gravity = 820;
    const vy = -Math.sqrt(2 * gravity * (y - apexY));
    const targetX = W * (0.2 + Math.random() * 0.6);
    const flightTime = (Math.abs(vy) / gravity) * 1.35;
    const vx = clamp((targetX - x) / Math.max(0.7, flightTime), -260, 260);

    state.fruits.push({
      x,
      y,
      vx,
      vy,
      gravity,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 4.4,
      radius: isBomb ? 35 : def.radius,
      def,
      isBomb,
      sliced: false,
      fusePhase: Math.random() * 6,
    });
  }

  shell.sfx.whoosh(0.65);
  state.spawnTimer = clamp(1.75 - progress * 0.55 + Math.random() * 0.45, 0.85, 2.1);
}

// ---------------------------------------------------------------------------
// Mouse, Touch & Keyboard Controls
// ---------------------------------------------------------------------------
function getCanvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

canvas.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'playing') return;
  shell.sfx.ensure();
  state.pointerDown = true;
  const p = getCanvasPos(e);
  state.pointerX = p.x;
  state.pointerY = p.y;
  state.trail.push({ x: p.x, y: p.y, life: 0.18, maxLife: 0.18 });
});

canvas.addEventListener('pointermove', (e) => {
  const p = getCanvasPos(e);
  const prevX = state.pointerX;
  const prevY = state.pointerY;
  state.pointerX = p.x;
  state.pointerY = p.y;

  if (!state.pointerDown || state.phase !== 'playing') return;
  const dist = Math.hypot(p.x - prevX, p.y - prevY);
  if (dist < 4) return;

  state.trail.push({ x: p.x, y: p.y, life: 0.18, maxLife: 0.18 });
  if (state.trail.length > 26) state.trail.shift();

  const cutAngle = Math.atan2(p.y - prevY, p.x - prevX);
  testSegmentAgainstEntities(prevX, prevY, p.x, p.y, cutAngle, 8);
});

window.addEventListener('pointerup', () => {
  state.pointerDown = false;
});

const DIR_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
  KeyQ: [-1, -1], KeyE: [1, -1],
  KeyZ: [-1, 1], KeyC: [1, 1],
};

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'playing') {
      shell.sfx.ensure();
      state.spaceHeld = true;
      beginIaidoCharge();
    } else {
      startGame();
    }
    return;
  }
  if (e.code === 'Enter' && state.phase !== 'playing') {
    startGame();
    return;
  }

  if (DIR_KEYS[e.code]) {
    e.preventDefault();
    state.keysDown.add(e.code);
    if (state.phase === 'playing') {
      shell.sfx.ensure();
      let dx = 0;
      let dy = 0;
      for (const k of state.keysDown) {
        if (DIR_KEYS[k]) {
          dx += DIR_KEYS[k][0];
          dy += DIR_KEYS[k][1];
        }
      }
      if (dx === 0 && dy === 0) {
        [dx, dy] = DIR_KEYS[e.code];
      }
      const angle = Math.atan2(dy, dx);
      if (state.iaidoCharging) {
        releaseIaidoSlash(angle);
      } else if (performance.now() > state.keySlashCooldown) {
        state.keySlashCooldown = performance.now() + 95;
        triggerDirectionalKatanaSlash(angle, 0.95, W * 0.5, H * 0.5);
      }
    }
  }
});

window.addEventListener('keyup', (e) => {
  state.keysDown.delete(e.code);
  if (e.code === 'Space') {
    state.spaceHeld = false;
    if (state.phase === 'playing' && state.iaidoCharging) {
      releaseIaidoSlash(-0.32);
    }
  }
});

// ---------------------------------------------------------------------------
// Drawing Helpers
// ---------------------------------------------------------------------------
function drawDojoBackground() {
  // Real painted sunlit Japanese dojo stage backdrop + subtle wooden plank framing
  if (!FRUIT_SPRITES.drawBackdrop(ctx, 'dojoBg', W, H, { alpha: 0.9, tint: 'rgba(14, 10, 18, 0.56)' })) {
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.35, 40, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    bg.addColorStop(0, '#2a1820');
    bg.addColorStop(1, '#0b0910');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }
  FRUIT_SPRITES.fillTiled(ctx, 'woodBg', 0, H - 36, W, 36, 96, 0.55);

  // Floating sakura petals
  ctx.save();
  for (const p of petals) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = `rgba(253, 164, 175, ${p.alpha})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.size, p.size * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawFruitBody(def, r) {
  // Golden aura
  if (def.golden) {
    ctx.save();
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = 24;
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Render high-res open-source MIT 3D fruit sprite (works seamlessly with ctx.clip() half-slicing!)
  const spImg = FRUIT_SPRITES.get(def.id);
  if (spImg) {
    const sz = r * 2.22;
    ctx.drawImage(spImg, -sz / 2, -sz / 2, sz, sz);
    return;
  }

  // Outer rind
  ctx.fillStyle = def.rind;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Inner pale ring
  ctx.fillStyle = def.innerRind;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.87, 0, Math.PI * 2);
  ctx.fill();

  // Juicy flesh
  ctx.fillStyle = def.flesh;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
  ctx.fill();

  // Fruit-specific interior details
  if (def.id === 'orange' || def.id === 'lemon') {
    ctx.strokeStyle = def.innerRind;
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
      ctx.stroke();
    }
    ctx.fillStyle = def.innerRind;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else if (def.id === 'kiwi') {
    ctx.fillStyle = '#ecfccb';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = def.seeds;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.44, Math.sin(a) * r * 0.44, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (def.id === 'watermelon' || def.id === 'dragonfruit') {
    ctx.fillStyle = def.seeds;
    const count = def.id === 'dragonfruit' ? 14 : 8;
    for (let i = 0; i < count; i++) {
      const a = (i * Math.PI * 2) / count + 0.2;
      const d = def.id === 'dragonfruit' ? (i % 2 === 0 ? 0.48 : 0.26) : 0.48;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * r * d, Math.sin(a) * r * d, 2.5, 1.5, a, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Peach / Golden peach pit + sheen
    ctx.fillStyle = def.seeds;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.2, r * 0.26, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Gloss specular highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.3, -r * 0.32, r * 0.28, r * 0.15, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawBomb(f) {
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(f.rot);

  // Pulsing warning halo
  const pulse = 0.5 + 0.5 * Math.sin(f.fusePhase * 12);
  ctx.strokeStyle = `rgba(239, 68, 68, ${0.28 + pulse * 0.45})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, f.radius + 7 + pulse * 4, 0, Math.PI * 2);
  ctx.stroke();

  const bombImg = FRUIT_SPRITES.get('bomb');
  if (bombImg) {
    const sz = f.radius * 2.35;
    ctx.drawImage(bombImg, -sz / 2, -sz / 2, sz, sz);
    ctx.restore();
    return;
  }

  // Iron sphere
  const g = ctx.createRadialGradient(-10, -10, 4, 0, 0, f.radius);
  g.addColorStop(0, '#52525b');
  g.addColorStop(0.55, '#18181b');
  g.addColorStop(1, '#09090b');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, f.radius, 0, Math.PI * 2);
  ctx.fill();

  // Crimson danger X mark
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-11, -11);
  ctx.lineTo(11, 11);
  ctx.moveTo(11, -11);
  ctx.lineTo(-11, 11);
  ctx.stroke();

  // Fuse & live spark
  ctx.strokeStyle = '#a16207';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -f.radius + 2);
  ctx.quadraticCurveTo(12, -f.radius - 14, 22, -f.radius - 10);
  ctx.stroke();

  ctx.fillStyle = pulse > 0.5 ? '#fef08a' : '#f97316';
  ctx.shadowColor = '#f97316';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(22, -f.radius - 10, 5 + pulse * 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Main Update & Render Loop
// ---------------------------------------------------------------------------
let lastTime = performance.now();

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  // Ambient petals always float
  for (const p of petals) {
    p.x += p.vx * rawDt;
    p.y += p.vy * rawDt;
    p.angle += p.spin * rawDt;
    if (p.x < -20) p.x = W + 20;
    if (p.y > H + 20) {
      p.y = -20;
      p.x = Math.random() * W;
    }
  }

  if (state.phase === 'playing') {
    if (state.hitStop > 0) {
      state.hitStop = Math.max(0, state.hitStop - rawDt);
    } else {
      // Bullet-time dilation during Iaido charge
      const timeScale = state.iaidoCharging ? 0.2 : 1.0;
      const dt = rawDt * timeScale;

      if (state.iaidoCharging) {
        state.iaidoHoldTime += rawDt;
        state.iaidoEnergy = Math.max(0, state.iaidoEnergy - rawDt * 18);
        if (state.iaidoEnergy <= 1 || state.iaidoHoldTime >= 2.2) {
          releaseIaidoSlash(state.imuActive ? state.imuAngle : -0.35);
        }
      } else {
        state.iaidoEnergy = clamp(state.iaidoEnergy + rawDt * 4.5, 0, 100);
      }

      // Clock
      state.elapsed += rawDt;
      if (state.mode === 'arcade') {
        state.timeLeft = Math.max(0, state.timeLeft - rawDt);
        if (state.timeLeft <= 0) {
          flushCombo();
          endGame('60 秒时间到！');
          return;
        }
      }

      // Combo timer
      if (state.comboTimer > 0) {
        state.comboTimer -= rawDt;
        if (state.comboTimer <= 0) flushCombo();
      }

      // Wave spawning
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) spawnWave();

      // Update fruits
      for (const f of state.fruits) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy += f.gravity * dt;
        f.rot += f.vrot * dt;
        f.fusePhase += rawDt;
      }
      state.fruits = state.fruits.filter((f) => !f.sliced && f.y < H + 140);

      // Update sliced halves
      for (const h of state.halves) {
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        h.vy += 860 * dt;
        h.rot += h.vrot * dt;
        h.alpha -= rawDt * 0.45;
      }
      state.halves = state.halves.filter((h) => h.alpha > 0 && h.y < H + 150);

      // Update particles
      for (const p of state.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.life -= rawDt;
      }
      state.particles = state.particles.filter((p) => p.life > 0);

      // Update stains
      for (const s of state.stains) {
        s.alpha -= rawDt * 0.085;
      }
      state.stains = state.stains.filter((s) => s.alpha > 0.01);

      // Update slashes, trails, shockwaves, popups
      for (const s of state.slashes) s.life -= rawDt;
      state.slashes = state.slashes.filter((s) => s.life > 0);

      for (const t of state.trail) t.life -= rawDt;
      state.trail = state.trail.filter((t) => t.life > 0);

      for (const sw of state.shockwaves) {
        sw.life -= rawDt;
        const p = 1 - sw.life / sw.maxLife;
        sw.r = sw.maxR * p;
      }
      state.shockwaves = state.shockwaves.filter((sw) => sw.life > 0);

      for (const pop of state.popups) {
        pop.y += pop.vy * rawDt;
        pop.vy *= 0.94;
        pop.life -= rawDt;
      }
      state.popups = state.popups.filter((pop) => pop.life > 0);
    }

    state.shake = Math.max(0, state.shake - rawDt * 58);
    state.iaidoFlash = Math.max(0, state.iaidoFlash - rawDt * 2.2);
    state.bombFlash = Math.max(0, state.bombFlash - rawDt * 1.9);
    updateHud();
  }

  render();
}

function render() {
  ctx.save();
  if (state.shake > 0.2) {
    const sx = (Math.random() - 0.5) * state.shake;
    const sy = (Math.random() - 0.5) * state.shake;
    ctx.translate(sx, sy);
  }

  drawDojoBackground();

  // Real Kenney CC0 Splat Pack organic juice splatters on dojo wall
  for (let idx = 0; idx < state.stains.length; idx++) {
    const s = state.stains[idx];
    const spKey = 'splat' + (idx % 4);
    if (FRUIT_SPRITES.draw(ctx, spKey, s.x, s.y, s.radius * 2.5, s.radius * 2.5, { rot: idx * 1.1, alpha: s.alpha * 0.62 })) {
      continue;
    }
    ctx.save();
    ctx.globalAlpha = s.alpha;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius * 0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Iaido Bullet-Time dark crimson aura
  if (state.iaidoCharging) {
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.16, W * 0.5, H * 0.5, Math.max(W, H) * 0.68);
    vig.addColorStop(0, 'rgba(20, 4, 14, 0.18)');
    vig.addColorStop(1, 'rgba(136, 19, 55, 0.68)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }

  // Physics Fruit Halves
  for (const h of state.halves) {
    ctx.save();
    ctx.globalAlpha = clamp(h.alpha, 0, 1);
    ctx.translate(h.x, h.y);
    ctx.rotate(h.rot);
    ctx.beginPath();
    if (h.side > 0) {
      ctx.arc(0, 0, h.radius + 4, h.cutRelAngle, h.cutRelAngle + Math.PI);
    } else {
      ctx.arc(0, 0, h.radius + 4, h.cutRelAngle + Math.PI, h.cutRelAngle + Math.PI * 2);
    }
    ctx.closePath();
    ctx.clip();
    drawFruitBody(h.def, h.radius);
    ctx.restore();
  }

  // Active Fruits & Bombs
  for (const f of state.fruits) {
    if (f.isBomb) {
      drawBomb(f);
    } else {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      drawFruitBody(f.def, f.radius);
      ctx.restore();

      // Iaido lock-on crosshairs on every fruit
      if (state.iaidoCharging) {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, f.radius + 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-f.radius - 16, 0);
        ctx.lineTo(f.radius + 16, 0);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Shockwaves
  for (const sw of state.shockwaves) {
    const a = sw.life / sw.maxLife;
    ctx.save();
    ctx.strokeStyle = sw.color;
    ctx.globalAlpha = a * 0.75;
    ctx.lineWidth = 3 + a * 5;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Juice & Bomb Particles
  for (const p of state.particles) {
    ctx.save();
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Katana Directional Slash Arcs
  for (const s of state.slashes) {
    const t = s.life / s.maxLife;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.shadowColor = s.crimson ? '#f43f5e' : '#38bdf8';
    ctx.shadowBlur = s.crimson ? 32 : 18;
    ctx.strokeStyle = s.crimson
      ? `rgba(251, 113, 133, ${t})`
      : `rgba(186, 230, 253, ${t * 0.9})`;
    ctx.lineWidth = s.width * t;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();

    // Hot white core
    ctx.strokeStyle = `rgba(255, 255, 255, ${t})`;
    ctx.lineWidth = Math.max(2, s.width * 0.36 * t);
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
    ctx.restore();
  }

  // Live Pointer Ribbon Trail
  if (state.trail.length >= 2) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < state.trail.length; i++) {
      const a = state.trail[i - 1];
      const b = state.trail[i];
      const t = b.life / b.maxLife;
      ctx.strokeStyle = `rgba(255, 255, 255, ${t * 0.92})`;
      ctx.shadowColor = state.iaidoCharging ? '#f43f5e' : '#fda4af';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2 + t * 10;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Subtle StickS3 Katana Poise Reticle when IMU is connected
  if (state.imuActive && state.phase === 'playing') {
    ctx.save();
    ctx.translate(state.imuCursorX, state.imuCursorY);
    ctx.strokeStyle = state.iaidoCharging ? '#fde047' : 'rgba(251, 113, 133, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, state.iaidoCharging ? 28 : 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(state.imuAngle);
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(22, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Floating Combo & Score Popups
  for (const pop of state.popups) {
    const a = clamp(pop.life / pop.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `900 ${pop.size}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.lineWidth = 5;
    ctx.strokeText(pop.text, pop.x, pop.y);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }

  // Screen Flashes (Iaido crimson-white & Bomb red)
  if (state.iaidoFlash > 0.01) {
    ctx.fillStyle = `rgba(255, 228, 235, ${state.iaidoFlash * 0.42})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (state.bombFlash > 0.01) {
    ctx.fillStyle = `rgba(239, 68, 68, ${state.bombFlash * 0.45})`;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.restore();
}

requestAnimationFrame(tick);
