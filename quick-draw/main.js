// 西部牛仔拔枪对决 (Quick Draw Duel — 1P Arcade & 2P Dual-StickS3 PK)
// Supports real 1 or 2 VoiceStick StickS3 6-axis IMUs + full keyboard fallback.

import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const ART = new SpriteBank('../assets/').load({
  backdrop: 'covers/quick-draw.jpg',
  desertParallax: 'kenney/backgrounds/backgroundColorDesert.png',
  clouds: 'kenney/backgrounds/cloudLayer2.png',
  muzzle: 'kenney/particles/muzzle_03.png',
  smoke: 'kenney/particles/smoke_03.png',
  spark: 'kenney/particles/spark_05.png',
  cowboyHat: 'sprites/fluent/cowboy_hat.png',
  bullet: 'kenney/shooting/icon_bullet_gold_long.png',
  crosshair: 'kenney/shooting/crosshair_outline_large.png',
});

const LB_KEY = 'vs_quickdraw_lb_v1';

const OUTLAWS = [
  {
    name: '铁锈鲍勃',
    alias: 'Rusty Bob',
    bounty: 200,
    reactionMs: 580,
    jitterMs: 55,
    accuracy: 0.84,
    hatColor: '#5c3a21',
    coatColor: '#7c4a2d',
    scarfColor: '#d97706',
    quote: '“小子，你的靴子比你的枪还慢！”',
  },
  {
    name: '响尾蛇杰克',
    alias: 'Rattler Jack',
    bounty: 500,
    reactionMs: 470,
    jitterMs: 45,
    accuracy: 0.90,
    hatColor: '#3f3f46',
    coatColor: '#4d5d42',
    scarfColor: '#84cc16',
    quote: '“听见沙漠响尾蛇的警告了吗？”',
  },
  {
    name: '绯红罗斯',
    alias: 'Scarlet Rose',
    bounty: 1000,
    reactionMs: 370,
    jitterMs: 36,
    accuracy: 0.94,
    hatColor: '#4c1d24',
    coatColor: '#881337',
    scarfColor: '#fb7185',
    quote: '“黄昏的红玫瑰，只开在一瞬间。”',
  },
  {
    name: '独眼霍克',
    alias: 'One-Eye Hawk',
    bounty: 2000,
    reactionMs: 290,
    jitterMs: 28,
    accuracy: 0.96,
    hatColor: '#27272a',
    coatColor: '#334155',
    scarfColor: '#38bdf8',
    quote: '“一只眼睛，足以锁死你的眉心。”',
  },
  {
    name: '午夜死神',
    alias: 'El Diablo',
    bounty: 5000,
    reactionMs: 220,
    jitterMs: 22,
    accuracy: 0.98,
    hatColor: '#0f0f12',
    coatColor: '#1e1b2e',
    scarfColor: '#ef4444',
    quote: '“影子落地之前，胜负已定。”',
  },
];

// DOM references
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const hudEl = document.getElementById('qd-hud');
const quickActionsEl = document.getElementById('qd-quick-actions');
const btnNextRound = document.getElementById('btn-next-round');
const btnBackMenu = document.getElementById('btn-back-menu');
const startOverlay = document.getElementById('start-overlay');
const endOverlay = document.getElementById('end-overlay');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const btnEndMenu = document.getElementById('btn-end-menu');
const modeChips = [...document.querySelectorAll('#mode-select .vs-chip')];

const p1NameEl = document.getElementById('p1-name');
const p2NameEl = document.getElementById('p2-name');
const p1InputEl = document.getElementById('p1-input');
const p2InputEl = document.getElementById('p2-input');
const p1PipsEl = document.getElementById('p1-pips');
const p2PipsEl = document.getElementById('p2-pips');
const p1PoseEl = document.getElementById('p1-pose');
const p2PoseEl = document.getElementById('p2-pose');
const p1MsEl = document.getElementById('p1-ms');
const p2MsEl = document.getElementById('p2-ms');
const hudModeTag = document.getElementById('hud-mode-tag');
const hudRoundTitle = document.getElementById('hud-round-title');
const hudBestMs = document.getElementById('hud-best-ms');
const hudStreak = document.getElementById('hud-streak');

const startLbList = document.getElementById('start-lb-list');
const endLbList = document.getElementById('end-lb-list');
const endKicker = document.getElementById('end-kicker');
const endTitle = document.getElementById('end-title');
const endSubtitle = document.getElementById('end-subtitle');
const endStats = document.getElementById('end-stats');

// Canvas HiDPI sizing
let W = window.innerWidth;
let H = window.innerHeight;
let DPR = Math.min(window.devicePixelRatio || 1, 2);

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// Leaderboard helpers
function loadLeaderboard() {
  try {
    const raw = JSON.parse(localStorage.getItem(LB_KEY) || '[]');
    if (Array.isArray(raw)) return raw.slice(0, 5);
  } catch {}
  return [];
}

function saveLeaderboardEntry(entry) {
  const list = loadLeaderboard();
  list.push(entry);
  list.sort((a, b) => a.ms - b.ms);
  const trimmed = list.slice(0, 5);
  try {
    localStorage.setItem(LB_KEY, JSON.stringify(trimmed));
  } catch {}
  renderLeaderboards();
  return trimmed;
}

function renderLeaderboards() {
  const list = loadLeaderboard();
  const html = list.length
    ? list
        .map(
          (e, i) => `
          <div class="qd-lb-row">
            <span>#${i + 1} ${e.label} · 稳枪 ${e.steadiness}%</span>
            <span class="ms">${e.ms} ms</span>
          </div>`
        )
        .join('')
    : '<div class="qd-lb-empty">暂无最快拔枪纪录 — 成为小镇第一快枪手！</div>';
  startLbList.innerHTML = html;
  endLbList.innerHTML = html;
  hudBestMs.textContent = list.length ? `${list[0].ms} ms` : '-- ms';
}

// Fighter factory
function makeFighter(id) {
  return {
    id,
    imuActive: false,
    lastImuMs: 0,
    holstered: false,
    levelAim: false,
    barrelAngle: 1.25, // radians: +1.3 = pointing down, 0 = level, -0.5 = recoil up
    targetAngle: 1.25,
    steadiness: 100, // 0..100
    recentGyro: 0,
    fired: false,
    missed: false,
    fouled: false,
    reactionMs: null,
    shotSteadiness: null,
    keyHolsterDown: false,
    keyReleasedAt: 0,
    recoil: 0,
    hitKnock: 0,
    hatFly: 0,
    hatVelY: 0,
    hatRot: 0,
    muzzleFlash: 0,
    wins: 0,
    swayPhase: Math.random() * Math.PI * 2,
    peakGyroPostFire: 0,
  };
}

// Game State
const state = {
  mode: 'arcade', // 'arcade' | 'duel2p'
  phase: 'menu', // 'menu' | 'intro' | 'holster' | 'suspense' | 'fire' | 'resolve' | 'gameover'
  outlawIndex: 0,
  roundNum: 1,
  p1: makeFighter('player1'),
  p2: makeFighter('player2'),
  holsterHoldSec: 0,
  suspenseTimer: 0,
  suspenseTotal: 2.5,
  nextBeatIn: 0.65,
  beatPulse: 0,
  fireSignalMs: 0,
  aiTargetMs: 500,
  aiWillMiss: false,
  aiFired: false,
  phaseTimer: 0,
  screenFlash: 0,
  shake: 0,
  slowMo: 0,
  letterbox: 0, // 0..1 cinematic bars
  bannerText: '',
  bannerSub: '',
  bannerColor: '#fbbf24',
  bannerPop: 0,
  roundWinner: null, // 'p1' | 'p2' | 'draw'
  bestReactionRun: null,
  reactionHistory: [],
  streak: 0,
  totalBounty: 0,
  canAdvance: false,
  // Ambient Western visuals
  tumbleweeds: [],
  dustMotes: [],
  smokePuffs: [],
  sparks: [],
  tracers: [],
  time: 0,
};

// Seed ambient dust & tumbleweeds
for (let i = 0; i < 42; i++) {
  state.dustMotes.push({
    x: Math.random() * 1600,
    y: Math.random() * 900,
    r: 1 + Math.random() * 2.4,
    vx: 14 + Math.random() * 34,
    vy: -4 + Math.random() * 10,
    a: 0.14 + Math.random() * 0.3,
  });
}

function spawnTumbleweed() {
  state.tumbleweeds.push({
    x: -70,
    y: H * (0.70 + Math.random() * 0.14),
    r: 18 + Math.random() * 16,
    vx: 62 + Math.random() * 58,
    rot: Math.random() * Math.PI * 2,
    bouncePhase: Math.random() * Math.PI * 2,
  });
}
spawnTumbleweed();

// VoiceStick Shell integration
const shell = new VoiceStickGameShell({
  title: '西部牛仔拔枪对决',
  subtitle: 'QUICK DRAW DUEL',
  roles: ['player1', 'player2'],
  accent: '#d97706',
  controlsHint: '体感：枪口朝下待命 → FIRE! 抬平按语音键 | 键盘：P1 按住 S → 松开 Space · P2 按住 ↓ → 松开 Enter · R 校准',
  onSample(sample, role, tracker) {
    if (shell.calibOpen) return;
    const f = role === 'player2' ? state.p2 : state.p1;
    if (state.mode === 'arcade' && role === 'player2') return;
    f.imuActive = true;
    f.lastImuMs = performance.now();
    handleImuSample(f, tracker);
  },
  onButton({ role, button, action }) {
    if (shell.calibOpen) return;
    if (action !== 'down') return;
    const f = role === 'player2' ? state.p2 : state.p1;

    if (button === 'primary') {
      if (state.phase === 'resolve' && state.canAdvance) {
        advanceAfterRound();
        return;
      }
      if (state.phase === 'menu' || state.phase === 'gameover') {
        startMatch();
        return;
      }
      if (state.mode === 'arcade' && role === 'player2') return;
      handleTriggerPull(f, 'imu');
    } else if (button === 'secondary') {
      shell.recenter();
    }
  },
  onStatusChange() {
    updateInputBadges();
  },
});

// Custom Western procedural sound helpers on top of shell.sfx
function sfxHeartbeat(intensity = 0) {
  const gain = 0.18 + intensity * 0.16;
  shell.sfx.tone({ freq: 68, endFreq: 38, duration: 0.11, type: 'sine', gain });
  shell.sfx.tone({ freq: 82, endFreq: 42, duration: 0.09, type: 'sine', gain: gain * 0.72, delay: 0.13 });
}

function sfxGunshot(panHeavy = 1) {
  shell.sfx.noise({ duration: 0.24, filterFreq: 1350, q: 0.7, gain: 0.36 * panHeavy });
  shell.sfx.noise({ duration: 0.10, filterFreq: 3100, q: 1.2, gain: 0.26 * panHeavy });
  shell.sfx.tone({ freq: 190, endFreq: 34, duration: 0.22, type: 'sawtooth', gain: 0.28 * panHeavy });
  // Canyon echo tail
  shell.sfx.noise({ duration: 0.28, filterFreq: 680, q: 1.1, gain: 0.11, delay: 0.18 });
}

function sfxRicochet() {
  shell.sfx.tone({ freq: 1850, endFreq: 520, duration: 0.26, type: 'triangle', gain: 0.15 });
  shell.sfx.clang();
}

function sfxFireSignal() {
  // Dramatic Western bell + brass sting
  shell.sfx.tone({ freq: 880, endFreq: 874, duration: 0.42, type: 'triangle', gain: 0.22 });
  shell.sfx.tone({ freq: 1318.5, endFreq: 1310, duration: 0.36, type: 'sine', gain: 0.16 });
  shell.sfx.tone({ freq: 220, endFreq: 110, duration: 0.25, type: 'sawtooth', gain: 0.16 });
}

function sfxHolsterClick() {
  shell.sfx.tone({ freq: 420, endFreq: 210, duration: 0.05, type: 'triangle', gain: 0.14 });
}

function sfxWesternIntro() {
  // Iconic minor desert whistle motif
  const notes = [
    { f: 587.33, d: 0.16, t: 0.0 },
    { f: 698.46, d: 0.14, t: 0.17 },
    { f: 587.33, d: 0.28, t: 0.32 },
  ];
  for (const n of notes) {
    shell.sfx.tone({ freq: n.f, duration: n.d, type: 'sine', gain: 0.12, delay: n.t });
  }
}

// IMU pose evaluation
function isTrackerHolstered(t) {
  return t.upright < -0.45 || t.pitch > 0.55;
}

function isTrackerLevel(t) {
  return Math.abs(t.pitch) < 0.45 && t.upright > 0.4;
}

function computeImuSteadiness(t) {
  // Steady wrist (< 65 dps) + near horizontal pitch -> near 100%
  const gyroPenalty = Math.max(0, (t.gyroMag - 55) * 0.18);
  const pitchPenalty = Math.max(0, (Math.abs(t.pitch) - 0.12) * 58);
  const rollPenalty = Math.max(0, (Math.abs(t.roll) - 0.28) * 35);
  return Math.round(Math.max(10, Math.min(100, 100 - gyroPenalty - pitchPenalty - rollPenalty)));
}

function handleImuSample(f, t) {
  const wasHolstered = f.holstered;
  const holstered = isTrackerHolstered(t);
  const level = isTrackerLevel(t);

  f.holstered = holstered;
  f.levelAim = level;
  f.recentGyro = f.recentGyro * 0.72 + t.gyroMag * 0.28;
  f.steadiness = computeImuSteadiness(t);

  // Map physical pitch/upright to drawn arm barrel angle
  if (holstered) {
    f.targetAngle = 1.25;
  } else {
    f.targetAngle = Math.max(-0.4, Math.min(1.25, t.pitch * 1.1));
  }

  if (state.phase === 'holster' && holstered && !wasHolstered) {
    sfxHolsterClick();
  }

  // Early draw foul check during suspense!
  if (state.phase === 'suspense' && !holstered) {
    // Give slight forgiveness for accidental micro-tilt, foul on clear raise
    if (t.upright > 0.22 && t.pitch < 0.35) {
      triggerFoul(f, '提前拔枪！');
    }
  }

  // Trigger flick auto-fire option during FIRE phase once snapped to level!
  if (state.phase === 'fire' && !f.fired && !f.fouled) {
    if (t.gyroMag > f.peakGyroPostFire) {
      f.peakGyroPostFire = t.gyroMag;
    }
    if (level) {
      const elapsed = performance.now() - state.fireSignalMs;
      if (elapsed > 85 && (t.linMag > 1.55 || (f.peakGyroPostFire > 340 && t.gyroMag < 160))) {
        handleTriggerPull(f, 'imu-flick');
      }
    }
  }
}

// Keyboard controls
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (shell.calibOpen) return;
  if (e.repeat) return;
  keys.add(e.code);
  shell.sfx.ensure();

  if (e.code === 'KeyS') {
    state.p1.keyHolsterDown = true;
    if (!state.p1.imuActive) {
      state.p1.holstered = true;
      state.p1.levelAim = false;
      state.p1.targetAngle = 1.25;
      if (state.phase === 'holster') sfxHolsterClick();
    }
  }
  if (e.code === 'ArrowDown' && state.mode === 'duel2p') {
    e.preventDefault();
    state.p2.keyHolsterDown = true;
    if (!state.p2.imuActive) {
      state.p2.holstered = true;
      state.p2.levelAim = false;
      state.p2.targetAngle = 1.25;
      if (state.phase === 'holster') sfxHolsterClick();
    }
  }

  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'resolve' && state.canAdvance) {
      advanceAfterRound();
      return;
    }
    if (state.phase === 'suspense' || state.phase === 'fire') {
      handleTriggerPull(state.p1, 'key');
    }
  }

  if (e.code === 'Enter') {
    if (state.phase === 'resolve' && state.canAdvance) {
      advanceAfterRound();
      return;
    }
    if (state.mode === 'duel2p' && (state.phase === 'suspense' || state.phase === 'fire')) {
      handleTriggerPull(state.p2, 'key');
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'KeyS') {
    state.p1.keyHolsterDown = false;
    state.p1.keyReleasedAt = performance.now();
    if (!state.p1.imuActive) {
      state.p1.holstered = false;
      state.p1.levelAim = true;
      state.p1.targetAngle = 0;
      if (state.phase === 'suspense') {
        triggerFoul(state.p1, '提前松开收枪键！');
      }
    }
  }
  if (e.code === 'ArrowDown' && state.mode === 'duel2p') {
    state.p2.keyHolsterDown = false;
    state.p2.keyReleasedAt = performance.now();
    if (!state.p2.imuActive) {
      state.p2.holstered = false;
      state.p2.levelAim = true;
      state.p2.targetAngle = 0;
      if (state.phase === 'suspense') {
        triggerFoul(state.p2, '提前松开收枪键！');
      }
    }
  }
});

// UI Buttons
modeChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    modeChips.forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    state.mode = chip.dataset.mode;
    shell.sfx.tone({ freq: 520, duration: 0.06, gain: 0.1 });
  });
});

btnStart.addEventListener('click', () => {
  shell.sfx.ensure();
  startMatch();
});
btnReplay.addEventListener('click', () => {
  shell.sfx.ensure();
  startMatch();
});
btnEndMenu.addEventListener('click', () => returnToMenu());
btnBackMenu.addEventListener('click', () => returnToMenu());
btnNextRound.addEventListener('click', () => advanceAfterRound());

function returnToMenu() {
  state.phase = 'menu';
  hudEl.hidden = true;
  quickActionsEl.hidden = true;
  endOverlay.hidden = true;
  startOverlay.hidden = false;
  renderLeaderboards();
}

function startMatch() {
  state.p1 = makeFighter('player1');
  state.p2 = makeFighter('player2');
  // Preserve active IMU status if devices are streaming
  const now = performance.now();
  if (shell.roleToDevice.player1) {
    state.p1.imuActive = true;
    state.p1.lastImuMs = now;
  }
  if (shell.roleToDevice.player2 && state.mode === 'duel2p') {
    state.p2.imuActive = true;
    state.p2.lastImuMs = now;
  }

  state.outlawIndex = 0;
  state.roundNum = 1;
  state.bestReactionRun = null;
  state.reactionHistory = [];
  state.streak = 0;
  state.totalBounty = 0;

  startOverlay.hidden = true;
  endOverlay.hidden = true;
  hudEl.hidden = false;
  quickActionsEl.hidden = false;

  updateInputBadges();
  startRound();
}

function updateInputBadges() {
  const p1Imu = Boolean(shell.roleToDevice.player1) || state.p1.imuActive;
  const p2Imu = state.mode === 'duel2p' && (Boolean(shell.roleToDevice.player2) || state.p2.imuActive);

  p1InputEl.textContent = p1Imu ? 'VoiceStick #1' : '键盘 S + Space';
  p1InputEl.className = 'qd-input-badge' + (p1Imu ? ' imu' : '');

  if (state.mode === 'arcade') {
    p2InputEl.textContent = `AI · ~${OUTLAWS[state.outlawIndex].reactionMs}ms`;
    p2InputEl.className = 'qd-input-badge';
  } else {
    p2InputEl.textContent = p2Imu ? 'VoiceStick #2' : '键盘 ↓ + Enter';
    p2InputEl.className = 'qd-input-badge' + (p2Imu ? ' imu' : '');
  }
}

function renderPips() {
  const maxPips = state.mode === 'arcade' ? OUTLAWS.length : 3;
  p1PipsEl.innerHTML = Array.from({ length: maxPips }, (_, i) =>
    `<span class="qd-pip ${i < state.p1.wins ? 'won' : ''}"></span>`
  ).join('');

  if (state.mode === 'arcade') {
    // Show outlaw skulls / level indicator
    p2PipsEl.innerHTML = Array.from({ length: 1 }, (_, i) =>
      `<span class="qd-pip ${state.roundWinner === 'p2' ? 'won' : ''}"></span>`
    ).join('');
  } else {
    p2PipsEl.innerHTML = Array.from({ length: maxPips }, (_, i) =>
      `<span class="qd-pip ${i < state.p2.wins ? 'won' : ''}"></span>`
    ).join('');
  }
}

function resetFighterForRound(f) {
  f.fired = false;
  f.missed = false;
  f.fouled = false;
  f.reactionMs = null;
  f.shotSteadiness = null;
  f.recoil = 0;
  f.hitKnock = 0;
  f.hatFly = 0;
  f.hatVelY = 0;
  f.hatRot = 0;
  f.muzzleFlash = 0;
  f.peakGyroPostFire = 0;
  if (!f.imuActive) {
    f.holstered = f.keyHolsterDown;
    f.levelAim = !f.keyHolsterDown;
    f.targetAngle = f.holstered ? 1.25 : 0.45;
  }
}

function startRound() {
  resetFighterForRound(state.p1);
  resetFighterForRound(state.p2);
  state.holsterHoldSec = 0;
  state.phase = 'intro';
  state.phaseTimer = 1.25;
  state.canAdvance = false;
  state.roundWinner = null;
  state.aiFired = false;
  state.smokePuffs = [];
  state.tracers = [];
  btnNextRound.hidden = true;

  if (state.mode === 'arcade') {
    const outlaw = OUTLAWS[state.outlawIndex];
    p1NameEl.textContent = 'P1 警长';
    p2NameEl.textContent = outlaw.name;
    hudModeTag.textContent = `1P 荒野闯关 · 第 ${state.outlawIndex + 1} / ${OUTLAWS.length} 关`;
    hudRoundTitle.textContent = `${outlaw.name} (${outlaw.alias}) · 悬赏 $${outlaw.bounty}`;
    state.bannerText = `第 ${state.outlawIndex + 1} 关 · ${outlaw.name}`;
    state.bannerSub = outlaw.quote;
    state.bannerColor = '#fbbf24';
  } else {
    p1NameEl.textContent = 'P1 左枪手';
    p2NameEl.textContent = 'P2 右枪手';
    hudModeTag.textContent = `2P 双机同屏 PK · 第 ${state.roundNum} 回合`;
    hudRoundTitle.textContent = `五局三胜 · ${state.p1.wins} : ${state.p2.wins}`;
    state.bannerText = `ROUND ${state.roundNum}`;
    state.bannerSub = '双方收枪待命，抢先 3 胜夺冠！';
    state.bannerColor = '#38bdf8';
  }

  state.bannerPop = 1;
  hudStreak.textContent = state.mode === 'arcade' ? `总悬赏 $${state.totalBounty}` : `连胜 ${state.streak}`;
  p1MsEl.textContent = '-- ms';
  p2MsEl.textContent = '-- ms';
  updateInputBadges();
  renderPips();
  sfxWesternIntro();
}

function enterHolsterPhase() {
  state.phase = 'holster';
  state.holsterHoldSec = 0;
  state.bannerText = 'HOLSTER · 收枪待命';
  state.bannerSub = state.mode === 'arcade'
    ? (state.p1.imuActive ? '将 VoiceStick 枪口朝下稳住 0.5 秒' : '按住 S 键收枪待命（或将 VoiceStick 朝下）')
    : '双方收枪朝下（P1 按住 S · P2 按住 ↓）';
  state.bannerColor = '#fde68a';
  state.bannerPop = 0.8;
}

function enterSuspensePhase() {
  state.phase = 'suspense';
  state.suspenseTotal = 1.8 + Math.random() * 2.7; // 1.8–4.5s randomized suspense
  state.suspenseTimer = state.suspenseTotal;
  state.nextBeatIn = 0.2;
  state.bannerText = 'READY...';
  state.bannerSub = '屏息以待，切勿抢跑！';
  state.bannerColor = '#fb923c';
  state.bannerPop = 0.9;
}

function enterFirePhase() {
  state.phase = 'fire';
  state.fireSignalMs = performance.now();
  state.screenFlash = 0.85;
  state.shake = 12;
  state.bannerText = 'FIRE! 拔枪！';
  state.bannerSub = state.p1.imuActive ? '迅速抬平并按语音键！' : '松开收枪键并立即按 Space / Enter！';
  state.bannerColor = '#fef08a';
  state.bannerPop = 1.25;
  sfxFireSignal();

  if (state.mode === 'arcade') {
    const outlaw = OUTLAWS[state.outlawIndex];
    const jitter = (Math.random() * 2 - 1) * outlaw.jitterMs;
    state.aiTargetMs = Math.max(175, Math.round(outlaw.reactionMs + jitter));
    state.aiWillMiss = Math.random() > outlaw.accuracy;
    state.aiFired = false;
  }
}

function triggerFoul(f, reason) {
  if (state.phase !== 'suspense') return;
  f.fouled = true;
  f.targetAngle = -0.15;
  const winner = f === state.p1 ? 'p2' : 'p1';
  state.roundWinner = winner;
  state.phase = 'resolve';
  state.phaseTimer = 0;
  state.canAdvance = false;
  state.shake = 16;
  state.screenFlash = 0.45;
  shell.sfx.fail();

  const who = f === state.p1 ? p1NameEl.textContent : p2NameEl.textContent;
  state.bannerText = 'FOUL! 抢跑犯规';
  state.bannerSub = `${who}${reason}本回合判负`;
  state.bannerColor = '#f87171';
  state.bannerPop = 1.15;

  if (state.mode === 'duel2p') {
    if (winner === 'p1') state.p1.wins++;
    else state.p2.wins++;
  } else {
    state.streak = 0;
  }
  renderPips();
  setTimeout(() => showAdvanceOption(), 900);
}

function spawnShotEffects(shooter, target, hit) {
  const isLeft = shooter === state.p1;
  const sx = isLeft ? W * 0.25 + 62 : W * 0.75 - 62;
  const sy = H * 0.62 - 36;
  const tx = isLeft ? W * 0.75 : W * 0.25;
  const ty = hit ? H * 0.61 - 24 : H * 0.74 + (Math.random() * 24 - 12);

  shooter.recoil = 1;
  shooter.muzzleFlash = 1;

  // Bullet tracer
  state.tracers.push({
    x1: sx,
    y1: sy,
    x2: tx,
    y2: ty,
    life: 1,
    hit,
  });

  // Recoil smoke puffs
  for (let i = 0; i < 12; i++) {
    const dir = isLeft ? 1 : -1;
    state.smokePuffs.push({
      x: sx + dir * (4 + Math.random() * 14),
      y: sy + (Math.random() - 0.5) * 14,
      vx: dir * (28 + Math.random() * 68),
      vy: -18 - Math.random() * 32,
      r: 7 + Math.random() * 14,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 2.2,
      life: 1,
    });
  }

  // Impact sparks
  for (let i = 0; i < (hit ? 20 : 12); i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 80 + Math.random() * 220;
    state.sparks.push({
      x: tx,
      y: ty,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 40,
      color: hit ? '#fef08a' : '#d6b89c',
      life: 1,
    });
  }

  if (hit) {
    target.hitKnock = 1;
    target.hatVelY = -320;
    sfxGunshot(1);
    shell.sfx.hit(0.95);
  } else {
    sfxGunshot(0.75);
    sfxRicochet();
  }
}

function handleTriggerPull(f, source) {
  if (state.phase === 'suspense') {
    triggerFoul(f, '提前扣动扳机！');
    return;
  }
  if (state.phase !== 'fire' || f.fired || f.fouled) return;

  const now = performance.now();
  const reactionMs = Math.max(45, Math.round(now - state.fireSignalMs));
  f.fired = true;
  f.reactionMs = reactionMs;
  f.targetAngle = 0;

  let steadiness = 92;
  let missed = false;

  if (source === 'imu' || source === 'imu-flick') {
    const tracker = shell.trackers[f.id];
    steadiness = computeImuSteadiness(tracker);
    // Firing while still pointing down or super shaky hand misses!
    if (!isTrackerLevel(tracker) || steadiness < 32) {
      missed = true;
    }
  } else {
    // Keyboard steadiness: clean release-to-fire rhythm + animated aim focus bar
    const focus = 0.5 + 0.5 * Math.cos(f.swayPhase);
    steadiness = Math.round(74 + focus * 26);
    if (f.keyHolsterDown) {
      // Hurried draw before holster key fully released: slight steadiness penalty, still snaps up cleanly
      f.holstered = false;
      f.levelAim = true;
      steadiness = Math.max(52, steadiness - 24);
    }
  }

  f.shotSteadiness = steadiness;
  f.missed = missed;

  const opponent = f === state.p1 ? state.p2 : state.p1;
  if (f === state.p1) {
    p1MsEl.textContent = missed ? `${reactionMs}ms 脱靶` : `${reactionMs} ms`;
  } else {
    p2MsEl.textContent = missed ? `${reactionMs}ms 脱靶` : `${reactionMs} ms`;
  }

  spawnShotEffects(f, opponent, !missed);
  state.shake = missed ? 10 : 20;
  state.screenFlash = missed ? 0.25 : 0.65;

  if (!missed) {
    // Direct lethal hit — round decided!
    state.slowMo = 0.55;
    resolveRound(f === state.p1 ? 'p1' : 'p2', f, reactionMs, steadiness);
  } else {
    // Missed! Opponent still has a shot unless they also missed.
    if (opponent.fired && opponent.missed) {
      resolveRound('draw', null, reactionMs, steadiness);
    } else {
      state.bannerText = 'MISS! 枪口抖动脱靶！';
      state.bannerSub = `${f === state.p1 ? p1NameEl.textContent : p2NameEl.textContent} 稳枪仅 ${steadiness}% · 对手仍有机会！`;
      state.bannerColor = '#f97316';
      state.bannerPop = 0.95;
    }
  }
}

function fireAiShot() {
  if (state.phase !== 'fire' || state.aiFired) return;
  state.aiFired = true;
  const f = state.p2;
  f.fired = true;
  f.reactionMs = state.aiTargetMs;
  f.targetAngle = 0;
  f.missed = state.aiWillMiss;
  f.shotSteadiness = state.aiWillMiss ? 28 : Math.round(86 + Math.random() * 13);

  p2MsEl.textContent = f.missed ? `${f.reactionMs}ms 脱靶` : `${f.reactionMs} ms`;
  spawnShotEffects(f, state.p1, !f.missed);
  state.shake = f.missed ? 9 : 18;
  state.screenFlash = f.missed ? 0.2 : 0.55;

  if (!f.missed) {
    state.slowMo = 0.5;
    resolveRound('p2', f, f.reactionMs, f.shotSteadiness);
  } else if (state.p1.fired && state.p1.missed) {
    resolveRound('draw', null, f.reactionMs, f.shotSteadiness);
  } else {
    state.bannerText = `${OUTLAWS[state.outlawIndex].name} 射偏了！`;
    state.bannerSub = '绝佳反击机会 — 稳住开火！';
    state.bannerColor = '#34f5a8';
    state.bannerPop = 0.9;
  }
}

function resolveRound(winner, winnerFighter, ms, steadiness) {
  state.phase = 'resolve';
  state.roundWinner = winner;
  state.phaseTimer = 0;
  state.canAdvance = false;

  if (winner === 'draw') {
    state.bannerText = '双方双双脱靶！';
    state.bannerSub = '重新收枪再战一回合';
    state.bannerColor = '#94a3b8';
    shell.sfx.whoosh(0.8);
  } else if (winner === 'p1') {
    state.p1.wins++;
    state.streak++;
    if (ms) {
      state.reactionHistory.push(ms);
      if (state.bestReactionRun === null || ms < state.bestReactionRun) {
        state.bestReactionRun = ms;
      }
      saveLeaderboardEntry({
        label: state.mode === 'arcade' ? `胜 ${OUTLAWS[state.outlawIndex].name}` : '2P 左枪手胜',
        ms,
        steadiness,
      });
    }
    if (state.mode === 'arcade') {
      const outlaw = OUTLAWS[state.outlawIndex];
      state.totalBounty += outlaw.bounty;
      state.bannerText = `击倒 ${outlaw.name}！`;
      state.bannerSub = `反应 ${ms} ms · 稳枪 ${steadiness}% · 悬赏 +$${outlaw.bounty}`;
    } else {
      state.bannerText = 'P1 左枪手获胜！';
      state.bannerSub = `闪电反应 ${ms} ms · 稳枪精度 ${steadiness}%`;
    }
    state.bannerColor = '#34f5a8';
    shell.sfx.fanfare();
  } else {
    state.streak = 0;
    if (state.mode === 'duel2p') {
      state.p2.wins++;
      if (ms) {
        saveLeaderboardEntry({ label: '2P 右枪手胜', ms, steadiness });
      }
      state.bannerText = 'P2 右枪手获胜！';
      state.bannerSub = `闪电反应 ${ms} ms · 稳枪精度 ${steadiness}%`;
      state.bannerColor = '#38bdf8';
      shell.sfx.fanfare();
    } else {
      const outlaw = OUTLAWS[state.outlawIndex];
      state.bannerText = `惨遭 ${outlaw.name} 击倒！`;
      state.bannerSub = `对手反应仅 ${ms} ms — 按继续重新挑战此关`;
      state.bannerColor = '#f87171';
      shell.sfx.fail();
    }
  }

  state.bannerPop = 1.2;
  hudStreak.textContent = state.mode === 'arcade' ? `总悬赏 $${state.totalBounty}` : `连胜 ${state.streak}`;
  renderPips();
  setTimeout(() => showAdvanceOption(), 1050);
}

function showAdvanceOption() {
  if (state.phase !== 'resolve') return;
  state.canAdvance = true;

  // Check if entire match concluded
  if (state.mode === 'arcade' && state.roundWinner === 'p1' && state.outlawIndex >= OUTLAWS.length - 1) {
    finishMatch(true);
    return;
  }
  if (state.mode === 'duel2p' && (state.p1.wins >= 3 || state.p2.wins >= 3)) {
    finishMatch(state.p1.wins >= 3);
    return;
  }

  btnNextRound.hidden = false;
  if (state.mode === 'arcade') {
    btnNextRound.textContent = state.roundWinner === 'p1'
      ? `挑战下一位通缉犯 (${OUTLAWS[state.outlawIndex + 1].name}) →`
      : '重新挑战本关 →';
  } else {
    btnNextRound.textContent = `进入第 ${state.roundNum + 1} 回合 →`;
  }
}

function advanceAfterRound() {
  if (!state.canAdvance) return;
  if (state.mode === 'arcade') {
    if (state.roundWinner === 'p1') {
      state.outlawIndex++;
    }
  } else {
    if (state.roundWinner !== 'draw') {
      state.roundNum++;
    }
  }
  startRound();
}

function finishMatch(p1Champion) {
  state.phase = 'gameover';
  btnNextRound.hidden = true;
  endOverlay.hidden = false;
  renderLeaderboards();

  const avgMs = state.reactionHistory.length
    ? Math.round(state.reactionHistory.reduce((a, b) => a + b, 0) / state.reactionHistory.length)
    : '--';

  if (state.mode === 'arcade') {
    endKicker.textContent = 'WILD WEST CHAMPION · 荒野制霸';
    endTitle.textContent = '🏆 黄金大警长诞生！';
    endSubtitle.textContent = `你一口气击败了全部 5 位西部通缉悍匪，横扫 $${state.totalBounty} 巨额悬赏！`;
    endStats.innerHTML = `
      <div class="qd-stat-tile"><div class="qd-stat-label">最快拔枪</div><div class="qd-stat-val">${state.bestReactionRun ?? '--'} ms</div></div>
      <div class="qd-stat-tile"><div class="qd-stat-label">平均反应</div><div class="qd-stat-val">${avgMs} ms</div></div>
      <div class="qd-stat-tile"><div class="qd-stat-label">总悬赏金</div><div class="qd-stat-val">$${state.totalBounty}</div></div>
    `;
  } else {
    endKicker.textContent = '2P SHOWDOWN COMPLETE';
    endTitle.textContent = p1Champion ? '🥇 P1 左枪手赢得对决！' : '🥇 P2 右枪手赢得对决！';
    endSubtitle.textContent = `五局三胜最终比分 ${state.p1.wins} : ${state.p2.wins} — 西部最快的枪已经分晓！`;
    endStats.innerHTML = `
      <div class="qd-stat-tile"><div class="qd-stat-label">最终比分</div><div class="qd-stat-val">${state.p1.wins} : ${state.p2.wins}</div></div>
      <div class="qd-stat-tile"><div class="qd-stat-label">总回合数</div><div class="qd-stat-val">${state.roundNum}</div></div>
      <div class="qd-stat-tile"><div class="qd-stat-label">全场最快</div><div class="qd-stat-val">${loadLeaderboard()[0]?.ms ?? '--'} ms</div></div>
    `;
  }
  shell.sfx.fanfare();
}

// Simulation & animation step
function update(rawDt) {
  const dt = Math.min(0.05, rawDt) * (state.slowMo > 0 ? 0.28 : 1);
  if (state.slowMo > 0) state.slowMo = Math.max(0, state.slowMo - rawDt);
  state.time += dt;

  // Decay visual juice
  state.screenFlash = Math.max(0, state.screenFlash - rawDt * 2.4);
  state.shake = Math.max(0, state.shake - rawDt * 42);
  state.beatPulse = Math.max(0, state.beatPulse - rawDt * 3.0);
  state.bannerPop = Math.max(0, state.bannerPop - rawDt * 3.5);

  const wantLetterbox = state.phase === 'suspense' || state.phase === 'fire' ? 1 : 0;
  state.letterbox += (wantLetterbox - state.letterbox) * Math.min(1, rawDt * 5);

  // Fighters animation
  for (const f of [state.p1, state.p2]) {
    f.barrelAngle += (f.targetAngle - f.barrelAngle) * Math.min(1, dt * 18);
    f.recoil = Math.max(0, f.recoil - dt * 5.2);
    f.muzzleFlash = Math.max(0, f.muzzleFlash - dt * 14);
    f.swayPhase += dt * 4.2;
    if (f.hitKnock > 0) {
      f.hitKnock = Math.min(1.6, f.hitKnock + dt * 2.1);
      f.hatFly += f.hatVelY * dt;
      f.hatVelY += 760 * dt;
      f.hatRot += dt * 7.5;
    }
    // Expire imuActive if stream stopped > 4s
    if (f.imuActive && performance.now() - f.lastImuMs > 4000 && !shell.roleToDevice[f.id]) {
      f.imuActive = false;
      updateInputBadges();
    }
  }

  // Update pose telemetry badges
  const updatePosePill = (f, el, isAi) => {
    if (isAi) {
      el.textContent = state.phase === 'suspense' ? '屏息瞄准…' : state.phase === 'fire' ? '正在拔枪!' : f.fired ? '已开火' : '已收枪';
      el.className = 'qd-state-pill' + (state.phase === 'suspense' ? ' ready' : '');
      return;
    }
    if (f.fouled) {
      el.textContent = '抢跑犯规!';
      el.className = 'qd-state-pill foul';
    } else if (f.fired) {
      el.textContent = f.missed ? `脱靶 (${f.shotSteadiness}%)` : `命中 · 稳枪 ${f.shotSteadiness}%`;
      el.className = 'qd-state-pill fired';
    } else if (f.holstered) {
      el.textContent = '✓ 已收枪朝下';
      el.className = 'qd-state-pill ready';
    } else {
      el.textContent = f.imuActive ? '请枪口朝下收枪' : (f === state.p1 ? '请按住 S 收枪' : '请按住 ↓ 收枪');
      el.className = 'qd-state-pill';
    }
  };
  updatePosePill(state.p1, p1PoseEl, false);
  updatePosePill(state.p2, p2PoseEl, state.mode === 'arcade');

  // Phase logic
  if (state.phase === 'intro') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) enterHolsterPhase();
  } else if (state.phase === 'holster') {
    const p1Ready = state.p1.holstered;
    const p2Ready = state.mode === 'arcade' ? true : state.p2.holstered;
    if (p1Ready && p2Ready) {
      state.holsterHoldSec += dt;
      if (state.holsterHoldSec >= 0.45) {
        enterSuspensePhase();
      }
    } else {
      state.holsterHoldSec = Math.max(0, state.holsterHoldSec - dt * 2);
    }
  } else if (state.phase === 'suspense') {
    state.suspenseTimer -= dt;
    state.nextBeatIn -= dt;
    const progress = 1 - Math.max(0, state.suspenseTimer / state.suspenseTotal);
    if (state.nextBeatIn <= 0) {
      sfxHeartbeat(progress);
      state.beatPulse = 0.7 + progress * 0.3;
      state.nextBeatIn = Math.max(0.32, 0.72 - progress * 0.35);
    }
    if (state.suspenseTimer <= 0) {
      enterFirePhase();
    }
  } else if (state.phase === 'fire') {
    const elapsed = performance.now() - state.fireSignalMs;
    if (state.mode === 'arcade' && !state.aiFired && elapsed >= state.aiTargetMs) {
      fireAiShot();
    }
    // Safety timeout if nobody hits for 4.5s
    if (elapsed > 4500) {
      resolveRound('draw', null, null, 0);
    }
  }

  // Ambient dust motes
  for (const d of state.dustMotes) {
    d.x += d.vx * dt;
    d.y += (d.vy + Math.sin(state.time * 1.4 + d.x * 0.01) * 8) * dt;
    if (d.x > W + 20) d.x = -20;
    if (d.y < 0) d.y = H;
    if (d.y > H) d.y = 0;
  }

  // Tumbleweeds
  if (Math.random() < dt * 0.24 && state.tumbleweeds.length < 3) {
    spawnTumbleweed();
  }
  for (let i = state.tumbleweeds.length - 1; i >= 0; i--) {
    const tw = state.tumbleweeds[i];
    tw.x += tw.vx * dt;
    tw.rot += (tw.vx / tw.r) * dt;
    tw.bouncePhase += dt * 4.5;
    if (tw.x > W + 90) state.tumbleweeds.splice(i, 1);
  }

  // Smoke puffs
  for (let i = state.smokePuffs.length - 1; i >= 0; i--) {
    const s = state.smokePuffs[i];
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vx *= Math.pow(0.25, dt);
    s.r += dt * 22;
    s.rot = (s.rot || 0) + (s.vrot || 0) * dt;
    s.life -= dt * 0.85;
    if (s.life <= 0) state.smokePuffs.splice(i, 1);
  }

  // Sparks
  for (let i = state.sparks.length - 1; i >= 0; i--) {
    const sp = state.sparks[i];
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vy += 460 * dt;
    sp.life -= dt * 2.2;
    if (sp.life <= 0) state.sparks.splice(i, 1);
  }

  // Bullet tracers
  for (let i = state.tracers.length - 1; i >= 0; i--) {
    state.tracers[i].life -= dt * 4.8;
    if (state.tracers[i].life <= 0) state.tracers.splice(i, 1);
  }
}

// Rendering
function drawBackground() {
  const horizonY = H * 0.60;

  // Scenic frontier Western desert sunset backdrop + subtle desert/cloud parallax layers
  if (ART.drawBackdrop(ctx, 'backdrop', W, H, { tint: 'rgba(18, 10, 6, 0.45)' })) {
    ART.drawParallax(ctx, 'desertParallax', state.time * 5, horizonY - H * 0.25, W, H * 0.36, { alpha: 0.16 });
    ART.drawParallax(ctx, 'clouds', state.time * 14, H * 0.03, W, H * 0.28, { alpha: 0.22 });

    // Subtle ground grounding vignette so fighters & gauges pop crisply against main street
    const groundShade = ctx.createLinearGradient(0, horizonY, 0, H);
    groundShade.addColorStop(0, 'rgba(24, 11, 6, 0)');
    groundShade.addColorStop(0.65, 'rgba(24, 11, 6, 0.26)');
    groundShade.addColorStop(1, 'rgba(14, 6, 4, 0.56)');
    ctx.fillStyle = groundShade;
    ctx.fillRect(0, horizonY, W, H - horizonY);
  } else {
    // Procedural fallback ONLY while backdrop image loads
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#1e1024');
    sky.addColorStop(0.32, '#5c1f2e');
    sky.addColorStop(0.68, '#b8421f');
    sky.addColorStop(1, '#f59e0b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizonY + 10);

    // Blazing Desert Sun
    const sunX = W * 0.5;
    const sunY = horizonY - H * 0.05;
    const sunR = Math.min(W, H) * 0.14;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, sunR * 0.2, sunX, sunY, sunR * 2.8);
    sunGlow.addColorStop(0, 'rgba(255, 247, 194, 0.96)');
    sunGlow.addColorStop(0.35, 'rgba(251, 191, 36, 0.55)');
    sunGlow.addColorStop(0.7, 'rgba(234, 88, 12, 0.18)');
    sunGlow.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 0.72, 0, Math.PI * 2);
    ctx.fill();

    // Distant Mesas / Buttes silhouette
    ctx.fillStyle = '#4c1d1e';
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(W * 0.08, horizonY - 62);
    ctx.lineTo(W * 0.18, horizonY - 62);
    ctx.lineTo(W * 0.23, horizonY - 26);
    ctx.lineTo(W * 0.34, horizonY - 22);
    ctx.lineTo(W * 0.40, horizonY - 46);
    ctx.lineTo(W * 0.45, horizonY - 46);
    ctx.lineTo(W * 0.49, horizonY - 14);
    ctx.lineTo(W * 0.60, horizonY - 18);
    ctx.lineTo(W * 0.66, horizonY - 72);
    ctx.lineTo(W * 0.78, horizonY - 72);
    ctx.lineTo(W * 0.84, horizonY - 30);
    ctx.lineTo(W, horizonY - 38);
    ctx.lineTo(W, horizonY);
    ctx.closePath();
    ctx.fill();

    // Western town wooden building silhouettes (Left: Saloon, Right: Bank & Sheriff)
    ctx.fillStyle = '#291312';
    const salW = Math.min(200, W * 0.16);
    ctx.fillRect(0, horizonY - 125, salW, 130);
    ctx.fillRect(salW * 0.12, horizonY - 155, salW * 0.76, 32);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.42)';
    ctx.fillRect(salW * 0.18, horizonY - 96, salW * 0.22, 28);
    ctx.fillRect(salW * 0.56, horizonY - 96, salW * 0.22, 28);

    ctx.fillStyle = '#291312';
    const bankW = Math.min(210, W * 0.17);
    ctx.fillRect(W - bankW, horizonY - 115, bankW, 120);
    ctx.fillRect(W - bankW * 0.85, horizonY - 142, bankW * 0.66, 28);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.fillRect(W - bankW * 0.72, horizonY - 88, bankW * 0.22, 26);
    ctx.fillRect(W - bankW * 0.36, horizonY - 88, bankW * 0.22, 26);

    drawCactus(W * 0.33, horizonY + 2, 0.75);
    drawCactus(W * 0.67, horizonY + 4, 0.85);

    const ground = ctx.createLinearGradient(0, horizonY, 0, H);
    ground.addColorStop(0, '#853c1b');
    ground.addColorStop(0.28, '#6b2f16');
    ground.addColorStop(0.75, '#431d10');
    ground.addColorStop(1, '#261009');
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizonY, W, H - horizonY);

    ctx.strokeStyle = 'rgba(251, 191, 36, 0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W * 0.46, horizonY);
    ctx.lineTo(W * 0.12, H);
    ctx.moveTo(W * 0.54, horizonY);
    ctx.lineTo(W * 0.88, H);
    ctx.stroke();
  }

  // Tumbleweeds
  for (const tw of state.tumbleweeds) {
    const bounce = Math.abs(Math.sin(tw.bouncePhase)) * 12;
    ctx.save();
    ctx.translate(tw.x, tw.y - bounce);
    ctx.rotate(tw.rot);
    ctx.strokeStyle = 'rgba(66, 36, 18, 0.82)';
    ctx.lineWidth = 1.8;
    for (let k = 0; k < 7; k++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, tw.r, tw.r * (0.45 + (k % 3) * 0.2), k * 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawCactus(x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#331515';
  ctx.beginPath();
  ctx.roundRect(-6, -54, 12, 56, 6);
  ctx.roundRect(-22, -38, 16, 8, 4);
  ctx.roundRect(-22, -52, 8, 20, 4);
  ctx.roundRect(6, -30, 16, 8, 4);
  ctx.roundRect(14, -46, 8, 22, 4);
  ctx.fill();
  ctx.restore();
}

function drawGunslinger(f, x, y, facing, colors) {
  ctx.save();
  ctx.translate(x, y);

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0, 96, 48, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Knockback tilt if hit
  const knockTilt = f.hitKnock > 0 ? -facing * Math.min(1.15, f.hitKnock * 0.9) : 0;
  const breathe = Math.sin(state.time * 2.6 + (facing > 0 ? 0 : 1.5)) * 2.2;
  ctx.translate(-facing * f.hitKnock * 34, f.hitKnock * 24 + breathe);
  ctx.rotate(knockTilt);

  // Legs / Boots
  ctx.fillStyle = '#1e1613';
  ctx.beginPath();
  ctx.roundRect(-22, 34, 15, 58, 5);
  ctx.roundRect(7, 34, 15, 58, 5);
  ctx.fill();
  // Boots
  ctx.fillStyle = '#3b2013';
  ctx.beginPath();
  ctx.roundRect(-25, 82, 22, 13, 4);
  ctx.roundRect(5, 82, 22, 13, 4);
  ctx.fill();

  // Duster Coat / Torso with wind flutter
  const flutter = Math.sin(state.time * 4.5 + x) * 5;
  ctx.fillStyle = colors.coatColor;
  ctx.beginPath();
  ctx.moveTo(-26, -24);
  ctx.lineTo(26, -24);
  ctx.lineTo(32 - facing * flutter, 54);
  ctx.lineTo(-32 - facing * flutter, 54);
  ctx.closePath();
  ctx.fill();

  // Belt & Holster
  ctx.fillStyle = '#29150b';
  ctx.fillRect(-26, 22, 52, 9);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-6, 21, 12, 11);

  // Scarf / Bandana
  ctx.fillStyle = colors.scarfColor;
  ctx.beginPath();
  ctx.moveTo(-18, -24);
  ctx.lineTo(18, -24);
  ctx.lineTo(6 * facing, -3);
  ctx.closePath();
  ctx.fill();

  // Head
  ctx.fillStyle = '#eab68c';
  ctx.beginPath();
  ctx.arc(0, -42, 16, 0, Math.PI * 2);
  ctx.fill();

  // Eyes / intense stare
  ctx.fillStyle = '#1c120d';
  ctx.fillRect(facing > 0 ? 4 : -10, -45, 6, 3);

  // Cowboy Hat (real Fluent 3D cowboy hat flies off on KO!)
  ctx.save();
  ctx.translate(-facing * f.hitKnock * 20, -54 + f.hatFly);
  ctx.rotate(f.hatRot * -facing);
  if (!(f.hitKnock > 0.02 && ART.draw(ctx, 'cowboyHat', 0, -10, 62, 62, { flipX: facing < 0 }))) {
    ctx.fillStyle = colors.hatColor;
    // Brim
    ctx.beginPath();
    ctx.ellipse(0, 0, 32, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // Crown
    ctx.beginPath();
    ctx.roundRect(-16, -20, 32, 21, [9, 9, 2, 2]);
    ctx.fill();
    // Hat band
    ctx.fillStyle = colors.scarfColor;
    ctx.fillRect(-16, -5, 32, 4);
  }
  ctx.restore();

  // Gun Arm & Revolver
  ctx.save();
  ctx.translate(facing * 12, -12);
  const drawAngle = f.barrelAngle - f.recoil * 0.42;
  ctx.rotate(facing > 0 ? drawAngle : Math.PI - drawAngle);

  // Sleeve
  ctx.fillStyle = colors.coatColor;
  ctx.beginPath();
  ctx.roundRect(0, -7, 34, 14, 6);
  ctx.fill();
  // Hand
  ctx.fillStyle = '#eab68c';
  ctx.beginPath();
  ctx.arc(36, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  // Revolver grip & barrel
  ctx.fillStyle = '#523018';
  ctx.fillRect(34, 2, 7, 13);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(36, -6, 26, 7);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(36, -3, 12, 6);

  // Real additive Kenney Muzzle Flash + Electric Spark!
  if (f.muzzleFlash > 0.05) {
    const mf = f.muzzleFlash;
    const flashSize = 96 * (0.55 + mf * 0.65);
    const drewFlash = ART.draw(ctx, 'muzzle', 62 + flashSize * 0.28, -3, flashSize, flashSize, {
      rot: Math.PI / 2,
      alpha: Math.min(1, mf * 1.15),
      additive: true,
    });
    if (drewFlash) {
      ART.draw(ctx, 'spark', 64 + flashSize * 0.2, -3, flashSize * 0.72, flashSize * 0.72, {
        rot: Math.PI / 2 + state.time * 10,
        alpha: mf * 0.85,
        additive: true,
      });
    } else {
      ctx.save();
      ctx.translate(64, -3);
      const grd = ctx.createRadialGradient(0, 0, 2, 0, 0, 42 * mf);
      grd.addColorStop(0, '#ffffff');
      grd.addColorStop(0.4, 'rgba(254, 240, 138, 0.95)');
      grd.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? 44 * mf : 15 * mf;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
  ctx.restore();
}

function drawFighterGauge(f, x, y, label) {
  if (state.phase === 'menu' || state.phase === 'gameover') return;
  ctx.save();
  ctx.translate(x, y);

  // Compact barrel inclination & steadiness dial under fighter
  ctx.fillStyle = 'rgba(18, 11, 8, 0.76)';
  ctx.strokeStyle = f.holstered ? 'rgba(52, 245, 168, 0.65)' : 'rgba(251, 191, 36, 0.38)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(-90, -22, 180, 44, 12);
  ctx.fill();
  ctx.stroke();

  // Golden chambered bullet icon on left edge of gauge
  ART.drawFit(ctx, 'bullet', -76, 0, 13, {
    alpha: f.fired ? 0.25 : 0.96,
  });

  // Posture bar
  ctx.fillStyle = '#e7d5c5';
  ctx.font = '700 11px -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, -62, -5);

  const steady = f.imuActive
    ? f.steadiness
    : Math.round(74 + (0.5 + 0.5 * Math.cos(f.swayPhase)) * 26);
  ctx.textAlign = 'right';
  ctx.fillStyle = steady >= 65 ? '#6ee7b7' : steady >= 35 ? '#fde047' : '#f87171';
  ctx.fillText(`稳枪 ${steady}%`, 76, -5);

  // Gauge track
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.roundRect(-62, 4, 138, 8, 4);
  ctx.fill();

  const barW = Math.max(8, (138 * steady) / 100);
  ctx.fillStyle = steady >= 65 ? '#34f5a8' : steady >= 35 ? '#fbbf24' : '#ef4444';
  ctx.beginPath();
  ctx.roundRect(-62, 4, barW, 8, 4);
  ctx.fill();

  // Holster hold progress ring during holster phase
  if (state.phase === 'holster' && state.holsterHoldSec > 0) {
    const pct = Math.min(1, state.holsterHoldSec / 0.45);
    ctx.fillStyle = 'rgba(52, 245, 168, 0.9)';
    ctx.fillRect(-62, 15, 138 * pct, 3);
  }

  ctx.restore();
}

function drawParticlesAndTracers() {
  // Active showdown target lock crosshair during FIRE phase
  if (state.phase === 'fire') {
    const fighterY = H * 0.66 - 24;
    const pulse = 1 + Math.sin(state.time * 16) * 0.1;
    if (!state.p1.fired && !state.p1.fouled) {
      ART.draw(ctx, 'crosshair', W * 0.75, fighterY, 54 * pulse, 54 * pulse, {
        rot: state.time * 1.8,
        alpha: state.p1.levelAim ? 0.92 : 0.42,
      });
    }
    if (state.mode === 'duel2p' && !state.p2.fired && !state.p2.fouled) {
      ART.draw(ctx, 'crosshair', W * 0.25, fighterY, 54 * pulse, 54 * pulse, {
        rot: -state.time * 1.8,
        alpha: state.p2.levelAim ? 0.92 : 0.42,
      });
    }
  }

  // Tracers + flying golden bullet sprite
  for (const tr of state.tracers) {
    ctx.save();
    ctx.strokeStyle = tr.hit
      ? `rgba(254, 240, 138, ${tr.life})`
      : `rgba(251, 146, 60, ${tr.life * 0.7})`;
    ctx.lineWidth = 4 * tr.life;
    ctx.beginPath();
    ctx.moveTo(tr.x1, tr.y1);
    ctx.lineTo(tr.x2, tr.y2);
    ctx.stroke();
    ctx.restore();

    const prog = Math.min(1, (1 - tr.life) * 2.2);
    const bx = tr.x1 + (tr.x2 - tr.x1) * prog;
    const by = tr.y1 + (tr.y2 - tr.y1) * prog;
    const ang = Math.atan2(tr.y2 - tr.y1, tr.x2 - tr.x1);
    ART.drawFit(ctx, 'bullet', bx, by, 14, {
      rot: ang + Math.PI / 2,
      alpha: Math.min(1, tr.life * 1.4),
    });
  }

  // Real Kenney gunsmoke plumes
  for (const s of state.smokePuffs) {
    const sz = s.r * 3.8;
    const alpha = Math.max(0, s.life * 0.56);
    if (!ART.draw(ctx, 'smoke', s.x, s.y, sz, sz, { rot: s.rot || 0, alpha })) {
      ctx.fillStyle = `rgba(226, 215, 200, ${Math.max(0, s.life * 0.42)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Real additive Kenney impact sparks
  for (const sp of state.sparks) {
    const sz = 14 + sp.life * 26;
    const ang = Math.atan2(sp.vy, sp.vx) + Math.PI / 2;
    if (!ART.draw(ctx, 'spark', sp.x, sp.y, sz, sz, { rot: ang, alpha: Math.max(0, sp.life), additive: true })) {
      ctx.fillStyle = sp.color;
      ctx.globalAlpha = Math.max(0, sp.life);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Ambient dust
  ctx.fillStyle = '#fde68a';
  for (const d of state.dustMotes) {
    ctx.globalAlpha = d.a;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawCinematicOverlays() {
  // Heartbeat tension vignette
  if (state.beatPulse > 0.01) {
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, Math.max(W, H) * 0.68);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, `rgba(185, 28, 28, ${state.beatPulse * 0.36})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }

  // Letterbox bars
  if (state.letterbox > 0.01) {
    const barH = 38 * state.letterbox;
    ctx.fillStyle = 'rgba(10, 6, 5, 0.92)';
    ctx.fillRect(0, H - barH, W, barH);
  }

  // Dramatic Center Banner
  if (state.phase !== 'menu' && state.phase !== 'gameover' && state.bannerText) {
    const scale = 1 + state.bannerPop * 0.24;
    ctx.save();
    ctx.translate(W * 0.5, H * 0.35);
    ctx.scale(scale, scale);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Glow backdrop + crossed golden bullets / crosshair flare for FIRE!
    if (state.phase === 'fire') {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.18)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 210, 62, 0, 0, Math.PI * 2);
      ctx.fill();
      ART.draw(ctx, 'crosshair', 0, 0, 124, 124, { rot: state.time * 2.2, alpha: 0.25, additive: true });
      ART.drawFit(ctx, 'bullet', -215, 0, 22, { rot: Math.PI / 2, alpha: 0.92 });
      ART.drawFit(ctx, 'bullet', 215, 0, 22, { rot: -Math.PI / 2, alpha: 0.92 });
    }

    ctx.font = state.phase === 'fire'
      ? '900 66px -apple-system, BlinkMacSystemFont, sans-serif'
      : '900 42px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(20, 10, 6, 0.88)';
    ctx.strokeText(state.bannerText, 0, 0);
    ctx.fillStyle = state.bannerColor;
    ctx.fillText(state.bannerText, 0, 0);

    if (state.bannerSub) {
      ctx.font = '700 16px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeText(state.bannerSub, 0, 48);
      ctx.fillStyle = '#fff7ed';
      ctx.fillText(state.bannerSub, 0, 48);
    }

    ctx.restore();
  }

  // Screen flash on FIRE! / shot
  if (state.screenFlash > 0.01) {
    ctx.fillStyle = `rgba(255, 248, 220, ${state.screenFlash * 0.65})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function render() {
  ctx.save();
  if (state.shake > 0.2) {
    const sx = (Math.random() - 0.5) * state.shake;
    const sy = (Math.random() - 0.5) * state.shake;
    ctx.translate(sx, sy);
  }

  drawBackground();

  const p1Colors = { hatColor: '#3b2414', coatColor: '#1e3a5f', scarfColor: '#f59e0b' };
  const p2Colors = state.mode === 'arcade'
    ? OUTLAWS[state.outlawIndex]
    : { hatColor: '#27272a', coatColor: '#7f1d1d', scarfColor: '#38bdf8' };

  const fighterY = H * 0.66;
  drawGunslinger(state.p1, W * 0.25, fighterY, 1, p1Colors);
  drawGunslinger(state.p2, W * 0.75, fighterY, -1, p2Colors);

  drawFighterGauge(state.p1, W * 0.25, fighterY + 132, 'P1 状态');
  if (state.mode === 'duel2p') {
    drawFighterGauge(state.p2, W * 0.75, fighterY + 132, 'P2 状态');
  }

  drawParticlesAndTracers();
  ctx.restore();

  drawCinematicOverlays();
}

// Main RAF loop
let lastT = performance.now();
function loop(now) {
  const dt = (now - lastT) / 1000;
  lastT = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

renderLeaderboards();
requestAnimationFrame(loop);
