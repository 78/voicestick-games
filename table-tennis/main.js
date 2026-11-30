import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const ART = new SpriteBank('../assets/').load({
  bg: 'covers/table-tennis.jpg',
  ball: 'kenney/sports_equip/ball_generic1.png',
  spark: 'kenney/particles/spark_02.png',
  flare: 'kenney/particles/flare_01.png',
});

// ---------------------------------------------------------------------------
// Constants & Table Geometry (meters, right-handed 3D space)
// Table surface at y = 0, net at z = 0, player at z = +1.37, AI at z = -1.37
// ---------------------------------------------------------------------------
const TABLE_HALF_W = 0.7625;
const TABLE_HALF_L = 1.37;
const NET_H = 0.1525;
const GRAVITY = 9.81;
const BALL_R = 0.024; // slightly larger visually for crisp readability

const DIFFICULTIES = {
  easy: {
    label: '入门新秀',
    aiSpeed: 2.35,
    aiReactZ: -0.15,
    aiError: 0.14,
    aiSpeedMul: 0.86,
    aiSpinChance: 0.25,
    aiMissChance: 0.12,
  },
  normal: {
    label: '俱乐部主力',
    aiSpeed: 3.45,
    aiReactZ: 0.35,
    aiError: 0.075,
    aiSpeedMul: 1.0,
    aiSpinChance: 0.55,
    aiMissChance: 0.04,
  },
  pro: {
    label: '国家队大师',
    aiSpeed: 4.85,
    aiReactZ: 0.85,
    aiError: 0.032,
    aiSpeedMul: 1.15,
    aiSpinChance: 0.82,
    aiMissChance: 0.01,
  },
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// ---------------------------------------------------------------------------
// DOM & HiDPI Canvas
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const hudScore = document.getElementById('hud-score');
const hudBlade = document.getElementById('hud-blade');
const serveBanner = document.getElementById('serve-banner');
const ptsPlayerEl = document.getElementById('pts-player');
const ptsAiEl = document.getElementById('pts-ai');
const servePlayerDot = document.getElementById('serve-player');
const serveAiDot = document.getElementById('serve-ai');
const hudRally = document.getElementById('hud-rally');
const hudDiffTag = document.getElementById('hud-diff-tag');
const hudSpinMode = document.getElementById('hud-spin-mode');
const bladeThumb = document.getElementById('blade-thumb');

const overlayStart = document.getElementById('overlay-start');
const overlayEnd = document.getElementById('overlay-end');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const endBadge = document.getElementById('end-badge');
const endTitle = document.getElementById('end-title');
const endFinalScore = document.getElementById('end-final-score');
const endMaxRally = document.getElementById('end-max-rally');
const endSpinShots = document.getElementById('end-spin-shots');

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
// Perspective Camera Projection
// ---------------------------------------------------------------------------
function project(x, y, z) {
  const camY = 1.44;
  const camZ = 3.05;
  const pitchDown = 0.41; // radians looking slightly downward toward table center

  const rx = x;
  const ry = y - camY;
  const rz = camZ - z; // forward depth (+ into screen)

  const cosP = Math.cos(pitchDown);
  const sinP = Math.sin(pitchDown);
  const cy = ry * cosP + rz * sinP;
  const cz = -ry * sinP + rz * cosP;

  const depth = Math.max(0.22, cz);
  const focal = Math.min(W, H) * 1.18;
  const scale = focal / depth;
  return {
    sx: W * 0.5 + rx * scale,
    sy: H * 0.52 - cy * scale,
    scale,
    depth,
  };
}

// ---------------------------------------------------------------------------
// Game State
// ---------------------------------------------------------------------------
const state = {
  phase: 'menu', // 'menu' | 'serve_player' | 'serve_ai' | 'rally' | 'point_pause' | 'ended'
  diffKey: 'normal',
  playerScore: 0,
  aiScore: 0,
  server: 'player', // 'player' | 'ai'
  rallyCount: 0,
  maxRally: 0,
  spinShots: 0,
  pauseTimer: 0,
  aiServeTimer: 0,

  // Player paddle (world coordinates near z = +1.48)
  paddle: {
    x: 0,
    y: 0.24,
    z: 1.48,
    targetX: 0,
    pitch: 0, // -1 (chop) .. +1 (topspin)
    roll: 0,  // -1..+1 (sidespin / blade cant)
    swingAnim: 0, // 0..1 forward whip animation
    swingDir: 1,  // +1 forehand, -1 backhand
    hitCooldown: 0,
  },

  // AI paddle (far side z = -1.46)
  ai: {
    x: 0,
    y: 0.24,
    z: -1.46,
    swingAnim: 0,
    targetX: 0,
    aimOffset: 0,
  },

  // 3D Ball state
  ball: {
    active: false,
    x: 0,
    y: 0.35,
    z: 1.22,
    vx: 0,
    vy: 0,
    vz: 0,
    spinTop: 0,  // + topspin, - backspin
    spinSide: 0, // + curves right, - curves left
    lastHitter: null, // 'player' | 'ai'
    bouncedPlayer: false,
    bouncedAi: false,
    trail: [],
    color: '#ffffff',
  },

  // Visual juice
  ripples: [],   // { x, z, life, maxLife, color }
  particles: [], // { x, y, z, vx, vy, vz, life, maxLife, color, size, rot, vrot, tex }
  bursts: [],    // { x, y, z, life, maxLife, scale, rot }
  popups: [],    // { text, x, y, color, size, life, maxLife }
  shake: 0,

  // Input
  imuActive: false,
  imuSwingCooldown: 0,
  mouseNormX: 0,
  mouseNormY: 0,
  spinOverride: null, // 'topspin' | 'chop' | null
  keysDown: new Set(),
};

// ---------------------------------------------------------------------------
// VoiceStick GameShell Integration
// ---------------------------------------------------------------------------
const shell = new VoiceStickGameShell({
  title: '体感乒乓球',
  subtitle: 'TABLE TENNIS PRO',
  roles: ['racket'],
  accent: '#38bdf8',
  controlsHint: 'StickS3 手腕 Roll 移拍 · Pitch 控上旋/削球 · 快甩击球 | 鼠标移拍 · 点击/Space 击球 · Q 弧圈 · E 削球',
  onSample: (_sample, _role, tracker) => {
    if (shell.calibOpen) return;
    state.imuActive = true;
    // Yaw-free wrist roll moves paddle smoothly across the table
    state.paddle.targetX = clamp(tracker.roll * 1.18, -1.04, 1.04);
    state.paddle.roll = clamp(tracker.roll, -1, 1);
    // Pitch controls blade angle: forward (+pitch) = topspin loop, back (-pitch) = backspin chop
    state.paddle.pitch = lerp(state.paddle.pitch, clamp(tracker.pitch * 1.25, -1, 1), 0.25);

    if (state.phase === 'menu' || state.phase === 'ended') return;

    const now = performance.now();
    if (tracker.gyroMag > 260 && now > state.imuSwingCooldown) {
      state.imuSwingCooldown = now + 210;
      const power = clamp((tracker.gyroMag - 220) / 520, 0.35, 1.25);
      // Use gyro twist + blade tilt to enrich spin
      const extraSpin = clamp(tracker.gyro[0] / 600, -0.4, 0.4);
      attemptPlayerStrike(power, extraSpin);
    }
  },
  onButton: ({ button, action }) => {
    if (action !== 'down') return;
    if (button === 'primary') {
      if (state.phase === 'menu' || state.phase === 'ended') {
        startMatch();
      } else if (state.phase === 'serve_player') {
        attemptPlayerStrike(0.72, 0);
      } else if (state.phase === 'rally') {
        attemptPlayerStrike(0.85, 0);
      }
    } else if (button === 'secondary') {
      state.paddle.targetX = 0;
      state.paddle.pitch = -0.35;
      if (state.phase === 'rally') {
        attemptPlayerStrike(0.68, -0.45); // Side button quick defensive backspin chop!
      } else {
        shell.recenter();
      }
    }
  },
  onRecenter: () => {
    state.paddle.targetX = 0;
    state.paddle.pitch = 0;
  },
});

// ---------------------------------------------------------------------------
// UI Wiring
// ---------------------------------------------------------------------------
function setDiff(diffKey) {
  if (!DIFFICULTIES[diffKey]) return;
  state.diffKey = diffKey;
  document.querySelectorAll('#diff-selector .vs-chip, #end-diff-selector .vs-chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.diff === diffKey);
  });
}

document.querySelectorAll('#diff-selector .vs-chip, #end-diff-selector .vs-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    shell.sfx.tone({ freq: 580, duration: 0.06, gain: 0.1 });
    setDiff(chip.dataset.diff);
  });
});

btnStart.addEventListener('click', () => startMatch());
btnReplay.addEventListener('click', () => startMatch());

function startMatch() {
  shell.sfx.ensure();
  shell.sfx.chime(2);

  state.playerScore = 0;
  state.aiScore = 0;
  state.server = 'player';
  state.rallyCount = 0;
  state.maxRally = 0;
  state.spinShots = 0;
  state.ripples = [];
  state.particles = [];
  state.bursts = [];
  state.popups = [];
  state.shake = 0;

  overlayStart.hidden = true;
  overlayEnd.hidden = true;
  hudScore.hidden = false;
  hudBlade.hidden = false;
  hudDiffTag.textContent = DIFFICULTIES[state.diffKey].label;

  prepareServe();
  updateHud();
}

function prepareServe() {
  const totalPts = state.playerScore + state.aiScore;
  if (state.playerScore >= 10 && state.aiScore >= 10) {
    state.server = totalPts % 2 === 0 ? 'player' : 'ai';
  } else {
    state.server = Math.floor(totalPts / 2) % 2 === 0 ? 'player' : 'ai';
  }

  state.rallyCount = 0;
  state.ball.trail = [];
  state.ball.bouncedPlayer = false;
  state.ball.bouncedAi = false;
  state.ball.spinTop = 0;
  state.ball.spinSide = 0;
  state.ball.color = '#ffffff';

  if (state.server === 'player') {
    state.phase = 'serve_player';
    state.ball.active = false;
    state.ball.x = clamp(state.paddle.x, -0.5, 0.5);
    state.ball.y = 0.28;
    state.ball.z = 1.25;
    serveBanner.hidden = false;
  } else {
    state.phase = 'serve_ai';
    state.ball.active = false;
    state.ball.x = (Math.random() - 0.5) * 0.7;
    state.ball.y = 0.30;
    state.ball.z = -1.25;
    state.aiServeTimer = 0.85;
    serveBanner.hidden = true;
  }
  updateHud();
}

function updateHud() {
  ptsPlayerEl.textContent = String(state.playerScore);
  ptsAiEl.textContent = String(state.aiScore);
  servePlayerDot.hidden = state.server !== 'player';
  serveAiDot.hidden = state.server !== 'ai';

  const isDeuce = state.playerScore >= 10 && state.aiScore >= 10;
  hudRally.textContent = isDeuce ? `DEUCE · ${state.rallyCount}拍` : `RALLY ${state.rallyCount}`;

  // Update blade pitch / spin readout
  const pitch = getEffectivePitch();
  const pct = clamp(50 + pitch * 46, 6, 94);
  bladeThumb.style.left = `${pct.toFixed(1)}%`;

  hudSpinMode.classList.remove('topspin', 'chop');
  if (pitch > 0.24) {
    hudSpinMode.textContent = '🔥 上旋弧圈 TOPSPIN';
    hudSpinMode.classList.add('topspin');
  } else if (pitch < -0.24) {
    hudSpinMode.textContent = '❄️ 下旋削球 CHOP';
    hudSpinMode.classList.add('chop');
  } else {
    hudSpinMode.textContent = '⚡ 平击快攻 FLAT';
  }
}

function getEffectivePitch() {
  if (state.spinOverride === 'topspin') return 0.78;
  if (state.spinOverride === 'chop') return -0.78;
  return state.paddle.pitch;
}

// ---------------------------------------------------------------------------
// Ping-Pong Acoustics & Ballistics Solver
// ---------------------------------------------------------------------------
function playPingPongBounce(isPaddle = false, power = 0.8) {
  if (isPaddle) {
    shell.sfx.tone({ freq: 520 + power * 180, endFreq: 210, duration: 0.055, type: 'triangle', gain: 0.24 });
    shell.sfx.noise({ duration: 0.035, filterFreq: 2200, q: 1.8, gain: 0.14 });
  } else {
    // Crisp hollow ping-pong ball on wood tabletop
    shell.sfx.tone({ freq: 1180 + Math.random() * 90, endFreq: 760, duration: 0.045, type: 'sine', gain: 0.2 });
    shell.sfx.tone({ freq: 1860, endFreq: 1320, duration: 0.025, type: 'triangle', gain: 0.09 });
  }
}

function spawnTableRipple(x, z, color = '#38bdf8') {
  state.ripples.push({ x, z, life: 0.42, maxLife: 0.42, color });
}

function spawnHitSparks(x, y, z, color, count = 12, burstScale = 1.0) {
  state.bursts.push({
    x,
    y,
    z,
    life: 0.24,
    maxLife: 0.24,
    scale: burstScale,
    rot: Math.random() * Math.PI * 2,
  });
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 0.6 + Math.random() * 1.9;
    state.particles.push({
      x,
      y,
      z,
      vx: Math.cos(a) * spd,
      vy: 0.6 + Math.random() * 1.6,
      vz: Math.sin(a) * spd,
      life: 0.28 + Math.random() * 0.22,
      maxLife: 0.5,
      color,
      size: 2.5 + Math.random() * 3,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 12,
      tex: i % 3 === 0 ? 'flare' : 'spark',
    });
  }
}

function addPopup(text, x, y, color = '#fff', size = 24) {
  state.popups.push({ text, x, y, color, size, life: 0.95, maxLife: 0.95 });
}

/**
 * Solves exact initial velocity (vx, vy, vz) so the ball clears the net cleanly
 * and lands near (targetX, targetZ) even under active Magnus spin acceleration!
 */
function launchBallToTarget({ targetX, targetZ, flightTime, spinTop, spinSide, color }) {
  const b = state.ball;
  const gEff = GRAVITY + spinTop * 3.8; // topspin pulls ball down faster; backspin lifts!
  const axSide = spinSide * 2.1;

  // x(t) = x0 + vx*t + 0.5*axSide*t^2  =>  vx = (targetX - x0 - 0.5*axSide*T^2) / T
  b.vx = (targetX - b.x - 0.5 * axSide * flightTime * flightTime) / flightTime;
  b.vz = (targetZ - b.z) / flightTime;
  // y(t) = y0 + vy*t - 0.5*gEff*t^2 = 0 at t = flightTime
  b.vy = (0.5 * gEff * flightTime * flightTime - b.y) / flightTime;

  // Ensure guaranteed net clearance at z = 0
  const tNet = (0 - b.z) / b.vz;
  if (tNet > 0 && tNet < flightTime) {
    const yAtNet = b.y + b.vy * tNet - 0.5 * gEff * tNet * tNet;
    const minNetClear = NET_H + 0.085;
    if (yAtNet < minNetClear) {
      b.vy += (minNetClear - yAtNet) / tNet;
    }
  }

  b.spinTop = spinTop;
  b.spinSide = spinSide;
  b.color = color;
  b.active = true;
  b.trail = [];
}

// ---------------------------------------------------------------------------
// Player & AI Strikes
// ---------------------------------------------------------------------------
function attemptPlayerStrike(power = 0.8, extraSpin = 0) {
  const p = state.paddle;
  p.swingAnim = 1.0;
  p.swingDir = p.x >= 0 ? 1 : -1;

  // Serving
  if (state.phase === 'serve_player') {
    state.phase = 'rally';
    serveBanner.hidden = true;
    const pitch = getEffectivePitch();
    const spinTop = clamp(pitch * 1.15 + extraSpin, -1.2, 1.3);
    const spinSide = clamp(p.roll * 0.9, -1, 1);

    state.ball.x = clamp(p.x, -0.58, 0.58);
    state.ball.y = 0.26;
    state.ball.z = 1.24;
    state.ball.lastHitter = 'player';
    state.ball.bouncedPlayer = false;
    state.ball.bouncedAi = false;

    const targetX = clamp(-p.x * 0.45 + p.roll * 0.52 + (Math.random() - 0.5) * 0.22, -0.64, 0.64);
    const targetZ = clamp(-0.78 - power * 0.34, -1.24, -0.52);
    const flightTime = clamp(0.64 - power * 0.14, 0.44, 0.68);
    const color = spinTop > 0.25 ? '#fb923c' : spinTop < -0.25 ? '#c084fc' : '#7dd3fc';

    launchBallToTarget({ targetX, targetZ, flightTime, spinTop, spinSide, color });
    playPingPongBounce(true, power);
    spawnHitSparks(state.ball.x, state.ball.y, state.ball.z, color, 10);
    state.rallyCount = 1;
    state.ai.aimOffset = (Math.random() - 0.5) * DIFFICULTIES[state.diffKey].aiError * 2;
    updateHud();
    return;
  }

  if (state.phase !== 'rally' || !state.ball.active) return;
  if (p.hitCooldown > 0) return;

  const b = state.ball;
  // Check ball is moving toward player and inside strike window
  const canHit = b.vz > 0 && b.z >= 0.45 && b.z <= 2.15 && Math.abs(b.x - p.x) <= 0.62;
  if (!canHit) {
    shell.sfx.whoosh(1.1);
    return;
  }

  p.hitCooldown = 0.22;
  const pitch = getEffectivePitch();
  const timingQuality = 1 - clamp(Math.abs(b.z - 1.35) / 0.78, 0, 1);
  const lateralError = (b.x - p.x) / 0.62;

  let spinTop = clamp(pitch * 1.4 + extraSpin, -1.4, 1.55);
  let spinSide = clamp(p.roll * 1.15 + lateralError * 0.45, -1.2, 1.2);
  let shotLabel = '';
  let shotColor = '#7dd3fc';
  let flightTime = clamp(0.60 - power * 0.17 - timingQuality * 0.06, 0.34, 0.64);
  let targetZ = clamp(-0.74 - power * 0.44, -1.30, -0.52);

  if (power > 1.02 && b.y > 0.24 && Math.abs(pitch) < 0.45) {
    shotLabel = '⚡ 爆冲扣杀 SMASH!';
    shotColor = '#fde047';
    flightTime = clamp(flightTime * 0.84, 0.30, 0.46);
    targetZ = -1.14;
    state.shake = Math.max(state.shake, 10);
    state.spinShots++;
  } else if (spinTop > 0.35) {
    shotLabel = '🔥 上旋弧圈 LOOP!';
    shotColor = '#fb923c';
    flightTime = clamp(flightTime * 0.92, 0.34, 0.56);
    state.spinShots++;
  } else if (spinTop < -0.35) {
    shotLabel = '❄️ 下旋削球 CHOP!';
    shotColor = '#c084fc';
    flightTime = clamp(flightTime * 1.14, 0.48, 0.72);
    targetZ = clamp(-0.62 - power * 0.26, -1.08, -0.46);
    state.spinShots++;
  }

  // Aim diagonally based on paddle roll & ball-paddle offset
  const aimX = clamp(p.roll * 0.68 - lateralError * 0.42 + (Math.random() - 0.5) * 0.08, -0.70, 0.70);

  b.lastHitter = 'player';
  b.bouncedPlayer = false;
  b.bouncedAi = false;
  launchBallToTarget({ targetX: aimX, targetZ, flightTime, spinTop, spinSide, color: shotColor });

  playPingPongBounce(true, power);
  const burstScale = shotLabel ? (shotColor === '#fde047' ? 1.65 : 1.35) : 1.0;
  spawnHitSparks(b.x, b.y, b.z, shotColor, shotLabel ? 18 : 11, burstScale);
  state.shake = Math.max(state.shake, 4 + power * 4);

  state.rallyCount++;
  if (state.rallyCount > state.maxRally) state.maxRally = state.rallyCount;
  state.ai.aimOffset = (Math.random() - 0.5) * DIFFICULTIES[state.diffKey].aiError * 2;

  if (shotLabel) {
    const sp = project(b.x, b.y + 0.18, b.z);
    addPopup(shotLabel, clamp(sp.sx, 140, W - 140), clamp(sp.sy - 20, 120, H - 150), shotColor, 22);
  }
  updateHud();
}

function executeAiStrike(isServe = false) {
  const cfg = DIFFICULTIES[state.diffKey];
  const b = state.ball;
  state.ai.swingAnim = 1.0;

  // Occasional unforced error on lower difficulties against heavy spin!
  const spinDifficulty = (Math.abs(b.spinTop) + Math.abs(b.spinSide)) * 0.04;
  if (!isServe && Math.random() < cfg.aiMissChance + spinDifficulty * (state.diffKey === 'easy' ? 1.4 : 0.45)) {
    // AI hits long or into net slightly
    b.lastHitter = 'ai';
    b.bouncedAi = false;
    b.bouncedPlayer = false;
    launchBallToTarget({
      targetX: (Math.random() > 0.5 ? 1 : -1) * (TABLE_HALF_W + 0.28),
      targetZ: 1.58,
      flightTime: 0.56,
      spinTop: 0,
      spinSide: 0,
      color: '#fda4af',
    });
    playPingPongBounce(true, 0.55);
    return;
  }

  let spinTop = 0;
  let spinSide = 0;
  let color = '#fda4af';
  if (!isServe && Math.random() < cfg.aiSpinChance) {
    if (Math.random() < 0.62) {
      spinTop = 0.6 + Math.random() * 0.65;
      color = '#fb7185';
    } else {
      spinTop = -(0.5 + Math.random() * 0.55);
      color = '#c084fc';
    }
    spinSide = (Math.random() - 0.5) * 0.9;
  }

  // Choose varied placement on player's side
  const targetX = clamp((Math.random() - 0.5) * 1.28, -0.66, 0.66);
  const targetZ = clamp(0.68 + Math.random() * 0.52, 0.58, 1.24);
  const baseFlight = isServe ? 0.66 : 0.58 / cfg.aiSpeedMul;
  const flightTime = clamp(baseFlight + (Math.random() - 0.5) * 0.08, 0.39, 0.72);

  b.lastHitter = 'ai';
  b.bouncedAi = false;
  b.bouncedPlayer = false;
  launchBallToTarget({ targetX, targetZ, flightTime, spinTop, spinSide, color });
  playPingPongBounce(true, 0.8);
  spawnHitSparks(b.x, b.y, b.z, '#fb7185', 10);
  state.rallyCount++;
  if (state.rallyCount > state.maxRally) state.maxRally = state.rallyCount;
  updateHud();
}

function awardPoint(winner, reasonText) {
  if (state.phase !== 'rally') return;
  state.ball.active = false;
  state.phase = 'point_pause';
  state.pauseTimer = 1.15;

  if (winner === 'player') {
    state.playerScore++;
    shell.sfx.chime(Math.min(10, state.playerScore));
    addPopup(`+1 得分！${reasonText}`, W * 0.5, H * 0.34, '#34f5a8', 28);
  } else {
    state.aiScore++;
    shell.sfx.fail();
    addPopup(`对手得分 · ${reasonText}`, W * 0.5, H * 0.34, '#fb7185', 26);
  }
  updateHud();

  // Check match end (11 pts, win by 2)
  const lead = Math.abs(state.playerScore - state.aiScore);
  if ((state.playerScore >= 11 || state.aiScore >= 11) && lead >= 2) {
    state.pauseTimer = 1.35;
  }
}

function finishMatch() {
  state.phase = 'ended';
  const won = state.playerScore > state.aiScore;
  endBadge.textContent = won ? '🏆 VICTORY' : 'DEFEAT';
  endBadge.style.color = won ? '#34f5a8' : '#fb7185';
  endTitle.textContent = won ? '恭喜赢得比赛！' : '惜败，再来一局！';
  endFinalScore.textContent = `${state.playerScore} : ${state.aiScore}`;
  endMaxRally.textContent = `${state.maxRally} 拍`;
  endSpinShots.textContent = `${state.spinShots} 次`;

  hudScore.hidden = true;
  hudBlade.hidden = true;
  serveBanner.hidden = true;
  overlayEnd.hidden = false;

  if (won) shell.sfx.fanfare();
  else shell.sfx.fail();
}

// ---------------------------------------------------------------------------
// Mouse & Keyboard Fallback Controls
// ---------------------------------------------------------------------------
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  state.mouseNormX = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
  state.mouseNormY = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);

  if (!state.imuActive) {
    state.paddle.targetX = state.mouseNormX * 1.05;
    state.paddle.roll = clamp(state.mouseNormX * 0.9, -1, 1);
    // Upper mouse Y = forward blade tilt (Topspin), lower mouse Y = open blade (Backspin Chop)
    if (!state.spinOverride) {
      state.paddle.pitch = clamp(-state.mouseNormY * 0.95, -1, 1);
    }
  }
});

canvas.addEventListener('pointerdown', () => {
  if (state.phase === 'serve_player' || state.phase === 'rally') {
    shell.sfx.ensure();
    attemptPlayerStrike(0.88, 0);
  }
});

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  state.keysDown.add(e.code);

  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'menu' || state.phase === 'ended') {
      startMatch();
    } else {
      shell.sfx.ensure();
      attemptPlayerStrike(0.92, 0);
    }
  } else if (e.code === 'KeyQ') {
    state.spinOverride = 'topspin';
  } else if (e.code === 'KeyE') {
    state.spinOverride = 'chop';
  }
});

window.addEventListener('keyup', (e) => {
  state.keysDown.delete(e.code);
  if ((e.code === 'KeyQ' && state.spinOverride === 'topspin') || (e.code === 'KeyE' && state.spinOverride === 'chop')) {
    state.spinOverride = null;
  }
});

// ---------------------------------------------------------------------------
// Physics Step
// ---------------------------------------------------------------------------
let lastT = performance.now();

function step(now) {
  requestAnimationFrame(step);
  const dt = Math.min(0.04, (now - lastT) / 1000);
  lastT = now;

  // Keyboard paddle movement
  if (!state.imuActive) {
    const moveSpeed = 2.45;
    if (state.keysDown.has('KeyA') || state.keysDown.has('ArrowLeft')) {
      state.paddle.targetX = clamp(state.paddle.targetX - moveSpeed * dt, -1.04, 1.04);
      state.paddle.roll = clamp(state.paddle.targetX * 0.85, -1, 1);
    }
    if (state.keysDown.has('KeyD') || state.keysDown.has('ArrowRight')) {
      state.paddle.targetX = clamp(state.paddle.targetX + moveSpeed * dt, -1.04, 1.04);
      state.paddle.roll = clamp(state.paddle.targetX * 0.85, -1, 1);
    }
  }

  // Smooth paddle follow & animations
  state.paddle.x = lerp(state.paddle.x, state.paddle.targetX, Math.min(1, dt * 18));
  state.paddle.swingAnim = Math.max(0, state.paddle.swingAnim - dt * 5.2);
  state.paddle.hitCooldown = Math.max(0, state.paddle.hitCooldown - dt);
  state.ai.swingAnim = Math.max(0, state.ai.swingAnim - dt * 4.8);

  if (state.phase === 'serve_player') {
    state.ball.x = clamp(state.paddle.x, -0.55, 0.55);
    state.ball.y = 0.28 + Math.sin(now * 0.006) * 0.025;
    state.ball.z = 1.24;
  } else if (state.phase === 'serve_ai') {
    state.ai.x = lerp(state.ai.x, state.ball.x, Math.min(1, dt * 8));
    state.aiServeTimer -= dt;
    if (state.aiServeTimer <= 0) {
      state.phase = 'rally';
      executeAiStrike(true);
    }
  } else if (state.phase === 'point_pause') {
    state.pauseTimer -= dt;
    if (state.pauseTimer <= 0) {
      const lead = Math.abs(state.playerScore - state.aiScore);
      if ((state.playerScore >= 11 || state.aiScore >= 11) && lead >= 2) {
        finishMatch();
      } else {
        prepareServe();
      }
    }
  } else if (state.phase === 'rally' && state.ball.active) {
    stepBallPhysics(dt);
  }

  // Visual updates
  for (const r of state.ripples) r.life -= dt;
  state.ripples = state.ripples.filter((r) => r.life > 0);

  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vy -= 6.5 * dt;
    p.rot = (p.rot || 0) + (p.vrot || 0) * dt;
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);

  for (const bu of state.bursts) bu.life -= dt;
  state.bursts = state.bursts.filter((bu) => bu.life > 0);

  for (const pop of state.popups) {
    pop.y -= 42 * dt;
    pop.life -= dt;
  }
  state.popups = state.popups.filter((pop) => pop.life > 0);

  state.shake = Math.max(0, state.shake - dt * 36);
  if (state.phase !== 'menu' && state.phase !== 'ended') {
    updateHud();
  }

  render();
}

function stepBallPhysics(dt) {
  const b = state.ball;
  const cfg = DIFFICULTIES[state.diffKey];

  // Sub-step for crisp table & net collision
  const subSteps = 3;
  const sdt = dt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    if (!b.active) break;

    const prevZ = b.z;
    const prevY = b.y;

    // Magnus curve forces
    const ay = -(GRAVITY + b.spinTop * 3.8);
    const ax = b.spinSide * 2.1;

    b.vx += ax * sdt;
    b.vy += ay * sdt;
    b.x += b.vx * sdt;
    b.y += b.vy * sdt;
    b.z += b.vz * sdt;

    // Net collision at z = 0
    if ((prevZ > 0 && b.z <= 0) || (prevZ < 0 && b.z >= 0)) {
      if (b.y < NET_H + BALL_R * 0.7 && Math.abs(b.x) <= TABLE_HALF_W + 0.14) {
        if (b.y > NET_H - 0.025) {
          // Grazing net cord — slows slightly & drops over!
          b.vy = Math.max(b.vy, 1.35);
          b.vz *= 0.74;
          shell.sfx.tone({ freq: 420, duration: 0.05, gain: 0.14 });
        } else {
          shell.sfx.hit(0.45);
          awardPoint(b.lastHitter === 'player' ? 'ai' : 'player', '触网失误');
          return;
        }
      }
    }

    // Table surface bounce at y = BALL_R
    if (prevY >= BALL_R && b.y < BALL_R && b.vy < 0) {
      const onTableX = Math.abs(b.x) <= TABLE_HALF_W + 0.02;
      const onTableZ = Math.abs(b.z) <= TABLE_HALF_L + 0.02;

      if (onTableX && onTableZ) {
        b.y = BALL_R;
        // Spin affects bounce kick! Topspin kicks fast & lower; backspin slows & pops up slightly
        const restitution = clamp(0.84 - b.spinTop * 0.04, 0.74, 0.90);
        b.vy = -b.vy * restitution;
        b.vz *= clamp(1 + b.spinTop * 0.08, 0.84, 1.15);
        b.vx += b.spinSide * 0.35;
        b.spinTop *= 0.55;
        b.spinSide *= 0.6;

        playPingPongBounce(false, 0.8);
        spawnTableRipple(b.x, b.z, b.z > 0 ? '#38bdf8' : '#fb7185');

        if (b.z > 0) {
          if (b.bouncedPlayer) {
            awardPoint('ai', '二次弹跳');
            return;
          }
          b.bouncedPlayer = true;
        } else {
          if (b.bouncedAi) {
            awardPoint('player', '对手未接起');
            return;
          }
          b.bouncedAi = true;
        }
      } else {
        // Missed the table completely!
        if (b.lastHitter === 'player') {
          if (b.bouncedAi) awardPoint('player', '制胜好球！');
          else awardPoint('ai', '出界');
        } else {
          if (b.bouncedPlayer) awardPoint('ai', '未能接球');
          else awardPoint('player', '对手出界');
        }
        return;
      }
    }

    // Out of arena bounds
    if (b.z > 2.35) {
      awardPoint(b.bouncedPlayer ? 'ai' : 'player', b.bouncedPlayer ? '漏球失分' : '对手打飞');
      return;
    }
    if (b.z < -2.35) {
      awardPoint(b.bouncedAi ? 'player' : 'ai', b.bouncedAi ? '制胜得分！' : '出界');
      return;
    }
  }

  // Record smooth 3D ball trail
  b.trail.push({ x: b.x, y: b.y, z: b.z });
  if (b.trail.length > 22) b.trail.shift();

  // AI tracking & return strike
  if (b.vz < 0 && b.z < cfg.aiReactZ) {
    state.ai.targetX = clamp(b.x + state.ai.aimOffset, -0.96, 0.96);
  } else {
    state.ai.targetX = lerp(state.ai.targetX, 0, dt * 1.5);
  }
  const aiDiff = state.ai.targetX - state.ai.x;
  const maxStep = cfg.aiSpeed * dt;
  state.ai.x += clamp(aiDiff, -maxStep, maxStep);

  // AI swings when ball has bounced on AI side and reaches AI paddle plane
  if (b.vz < 0 && b.bouncedAi && b.z <= -1.26 && b.z >= -1.82) {
    if (Math.abs(b.x - state.ai.x) <= 0.34) {
      executeAiStrike(false);
    }
  }
}

// ---------------------------------------------------------------------------
// 3D Canvas Rendering
// ---------------------------------------------------------------------------
function drawQuad(pts, fillStyle, strokeStyle = null, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(pts[0].sx, pts[0].sy);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
  ctx.closePath();
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawArena() {
  if (!ART.drawBackdrop(ctx, 'bg', W, H, { tint: 'rgba(8, 14, 28, 0.62)' })) {
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.22, 30, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
    bg.addColorStop(0, '#172840');
    bg.addColorStop(0.55, '#0c1626');
    bg.addColorStop(1, '#060a12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }

  // Arena spotlight beams
  ctx.save();
  for (const fx of [0.28, 0.5, 0.72]) {
    const g = ctx.createRadialGradient(W * fx, 54, 10, W * fx, H * 0.42, H * 0.48);
    g.addColorStop(0, 'rgba(56, 189, 248, 0.11)');
    g.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Subtle floor grid lines beneath table
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1;
  for (let gx = -2.4; gx <= 2.41; gx += 0.6) {
    const p1 = project(gx, -0.76, -2.5);
    const p2 = project(gx, -0.76, 2.2);
    ctx.beginPath();
    ctx.moveTo(p1.sx, p1.sy);
    ctx.lineTo(p2.sx, p2.sy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTable() {
  const fl = project(-TABLE_HALF_W, 0, -TABLE_HALF_L);
  const fr = project(TABLE_HALF_W, 0, -TABLE_HALF_L);
  const nr = project(TABLE_HALF_W, 0, TABLE_HALF_L);
  const nl = project(-TABLE_HALF_W, 0, TABLE_HALF_L);

  // Table legs & floor shadow
  const sl = project(-TABLE_HALF_W * 0.92, -0.76, -TABLE_HALF_L * 0.9);
  const sr = project(TABLE_HALF_W * 0.92, -0.76, -TABLE_HALF_L * 0.9);
  const snr = project(TABLE_HALF_W * 0.92, -0.76, TABLE_HALF_L * 0.9);
  const snl = project(-TABLE_HALF_W * 0.92, -0.76, TABLE_HALF_L * 0.9);
  drawQuad([sl, sr, snr, snl], 'rgba(2, 6, 14, 0.58)');

  // Legs
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 7;
  for (const [lx, lz] of [
    [-TABLE_HALF_W * 0.82, -TABLE_HALF_L * 0.8],
    [TABLE_HALF_W * 0.82, -TABLE_HALF_L * 0.8],
    [-TABLE_HALF_W * 0.82, TABLE_HALF_L * 0.8],
    [TABLE_HALF_W * 0.82, TABLE_HALF_L * 0.8],
  ]) {
    const top = project(lx, -0.05, lz);
    const bot = project(lx, -0.76, lz);
    ctx.beginPath();
    ctx.moveTo(top.sx, top.sy);
    ctx.lineTo(bot.sx, bot.sy);
    ctx.stroke();
  }

  // Front edge thickness (table apron)
  const nlb = project(-TABLE_HALF_W, -0.065, TABLE_HALF_L);
  const nrb = project(TABLE_HALF_W, -0.065, TABLE_HALF_L);
  drawQuad([nl, nr, nrb, nlb], '#0f2744', 'rgba(255,255,255,0.12)', 1);

  // Main championship blue tabletop
  const topGrad = ctx.createLinearGradient(0, fl.sy, 0, nl.sy);
  topGrad.addColorStop(0, '#0c4a6e');
  topGrad.addColorStop(0.5, '#0369a1');
  topGrad.addColorStop(1, '#0284c7');
  drawQuad([fl, fr, nr, nl], topGrad, '#e0f2fe', 2.4);

  // Center white service line
  const cFar = project(0, 0.002, -TABLE_HALF_L);
  const cNear = project(0, 0.002, TABLE_HALF_L);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cFar.sx, cFar.sy);
  ctx.lineTo(cNear.sx, cNear.sy);
  ctx.stroke();

  // Table bounce ripples
  for (const r of state.ripples) {
    const t = 1 - r.life / r.maxLife;
    const c = project(r.x, 0.004, r.z);
    const radX = (0.04 + t * 0.16) * c.scale;
    const radY = radX * 0.42;
    ctx.save();
    ctx.strokeStyle = r.color;
    ctx.globalAlpha = (1 - t) * 0.85;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(c.sx, c.sy, radX, radY, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawNet() {
  const nl0 = project(-TABLE_HALF_W - 0.11, 0, 0);
  const nr0 = project(TABLE_HALF_W + 0.11, 0, 0);
  const nr1 = project(TABLE_HALF_W + 0.11, NET_H, 0);
  const nl1 = project(-TABLE_HALF_W - 0.11, NET_H, 0);

  drawQuad([nl0, nr0, nr1, nl1], 'rgba(15, 23, 42, 0.44)', 'rgba(226, 232, 240, 0.45)', 1.2);

  // Subtle vertical mesh lines
  ctx.save();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.2)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 20; i++) {
    const f = i / 20;
    const bx = lerp(nl0.sx, nr0.sx, f);
    const by = lerp(nl0.sy, nr0.sy, f);
    const tx = lerp(nl1.sx, nr1.sx, f);
    const ty = lerp(nl1.sy, nr1.sy, f);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  }
  // Crisp white top net tape
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(nl1.sx, nl1.sy);
  ctx.lineTo(nr1.sx, nr1.sy);
  ctx.stroke();

  // Metallic side posts
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(nl0.sx, nl0.sy);
  ctx.lineTo(nl1.sx, nl1.sy);
  ctx.moveTo(nr0.sx, nr0.sy);
  ctx.lineTo(nr1.sx, nr1.sy);
  ctx.stroke();
  ctx.restore();
}

function drawAiPaddle() {
  const a = state.ai;
  const zOff = a.swingAnim * 0.22;
  const pos = project(a.x, a.y + 0.04, a.z + zOff);
  const r = 0.105 * pos.scale;

  ctx.save();
  ctx.translate(pos.sx, pos.sy);
  ctx.rotate(a.x * 0.35 + a.swingAnim * 0.3);

  // Wooden handle
  ctx.fillStyle = '#b45309';
  ctx.fillRect(-r * 0.18, r * 0.72, r * 0.36, r * 0.75);

  // Crimson ITTF rubber blade
  ctx.fillStyle = '#e11d48';
  ctx.strokeStyle = '#fda4af';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.92, r * 1.02, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPlayerPaddle() {
  const p = state.paddle;
  const pitch = getEffectivePitch();
  const zForward = p.swingAnim * 0.32;
  const yLift = p.swingAnim * 0.09;
  const pos = project(p.x, p.y + yLift, p.z - zForward);
  const r = 0.115 * pos.scale;

  ctx.save();
  ctx.translate(pos.sx, pos.sy);

  // Visual cant from wrist roll + swing follow-through
  const tiltRot = p.roll * 0.55 - p.swingAnim * p.swingDir * 0.42;
  ctx.rotate(tiltRot);

  // Blade pitch foreshortens ellipse vertically to show forward topspin / open chop face!
  const pitchSquash = 1 - Math.abs(pitch) * 0.28;

  // Translucent wooden handle
  ctx.fillStyle = 'rgba(217, 119, 6, 0.78)';
  ctx.beginPath();
  ctx.roundRect(-r * 0.18, r * 0.68 * pitchSquash, r * 0.36, r * 0.76, 5);
  ctx.fill();

  // Translucent glowing blade so player always sees ball behind paddle
  const bladeColor =
    pitch > 0.24
      ? 'rgba(251, 146, 60, 0.42)'
      : pitch < -0.24
      ? 'rgba(192, 132, 252, 0.42)'
      : 'rgba(56, 189, 248, 0.40)';
  const rimColor =
    pitch > 0.24 ? '#fb923c' : pitch < -0.24 ? '#c084fc' : '#7dd3fc';

  ctx.shadowColor = rimColor;
  ctx.shadowBlur = p.swingAnim > 0.1 ? 26 : 14;
  ctx.fillStyle = bladeColor;
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.94, r * 1.02 * pitchSquash, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner directional spin chevron on paddle face
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  if (pitch > 0.24) {
    ctx.moveTo(-r * 0.32, r * 0.14);
    ctx.lineTo(0, -r * 0.24);
    ctx.lineTo(r * 0.32, r * 0.14);
  } else if (pitch < -0.24) {
    ctx.moveTo(-r * 0.32, -r * 0.14);
    ctx.lineTo(0, r * 0.24);
    ctx.lineTo(r * 0.32, -r * 0.14);
  } else {
    ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawBallAndTrail() {
  const b = state.ball;
  if (!b.active && state.phase !== 'serve_player' && state.phase !== 'serve_ai') return;

  // Shadow directly below ball on table (y=0)
  const onTableShadow = Math.abs(b.x) <= TABLE_HALF_W + 0.18 && Math.abs(b.z) <= TABLE_HALF_L + 0.2;
  if (onTableShadow) {
    const sh = project(b.x, 0.002, b.z);
    const shScale = clamp(1 - b.y * 0.75, 0.32, 1.0);
    const sr = BALL_R * sh.scale * (1.25 * shScale);
    ctx.save();
    ctx.fillStyle = `rgba(2, 6, 18, ${0.46 * shScale})`;
    ctx.beginPath();
    ctx.ellipse(sh.sx, sh.sy, sr, sr * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Glowing spin trail
  if (b.trail.length >= 2) {
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < b.trail.length; i++) {
      const p0 = project(b.trail[i - 1].x, b.trail[i - 1].y, b.trail[i - 1].z);
      const p1 = project(b.trail[i].x, b.trail[i].y, b.trail[i].z);
      const frac = i / b.trail.length;
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = frac * 0.62;
      ctx.lineWidth = Math.max(1.5, BALL_R * p1.scale * 1.45 * frac);
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Main 3D ping-pong ball sphere (real glossy ball sprite with procedural fallback while loading)
  const bp = project(b.x, b.y, b.z);
  const rad = Math.max(4, BALL_R * bp.scale);
  if (Math.abs(b.spinTop) > 0.32 || b.color === '#fde047') {
    ART.draw(ctx, 'flare', bp.sx, bp.sy, rad * 4.4, rad * 4.4, {
      alpha: b.color === '#fde047' ? 0.55 : 0.38,
      additive: true,
    });
  }
  const ballSpinRot = (b.z * 9 + b.x * 6) * (b.spinTop >= 0 ? 1 : -1);
  if (!ART.draw(ctx, 'ball', bp.sx, bp.sy, rad * 2.15, rad * 2.15, { rot: ballSpinRot })) {
    ctx.save();
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 14;
    const g = ctx.createRadialGradient(bp.sx - rad * 0.3, bp.sy - rad * 0.3, rad * 0.1, bp.sx, bp.sy, rad);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.65, '#f8fafc');
    g.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bp.sx, bp.sy, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function render() {
  ctx.save();
  if (state.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }

  drawArena();
  drawTable();
  drawAiPaddle();

  // Proper depth ordering across net
  const ballBehindNet = state.ball.z < 0;
  if (ballBehindNet) {
    drawBallAndTrail();
    drawNet();
  } else {
    drawNet();
    drawBallAndTrail();
  }

  drawPlayerPaddle();

  // Additive Topspin / Smash Impact Bursts
  for (const bu of state.bursts) {
    const bp = project(bu.x, bu.y, bu.z);
    const a = clamp(bu.life / bu.maxLife, 0, 1);
    const expand = 1 + (1 - a) * 0.85;
    const baseSz = Math.max(36, 0.18 * bp.scale) * bu.scale * expand;
    ART.draw(ctx, 'flare', bp.sx, bp.sy, baseSz, baseSz, { alpha: a * 0.85, additive: true });
    ART.draw(ctx, 'spark', bp.sx, bp.sy, baseSz * 1.15, baseSz * 1.15, {
      rot: bu.rot + (1 - a) * 1.2,
      alpha: a * 0.9,
      additive: true,
    });
  }

  // 3D Spark Particles (real additive spark & flare sprites with procedural fallback)
  for (const p of state.particles) {
    const pp = project(p.x, p.y, p.z);
    const a = clamp(p.life / p.maxLife, 0, 1);
    const sz = p.size * 6.5;
    if (!ART.draw(ctx, p.tex || 'spark', pp.sx, pp.sy, sz, sz, { rot: p.rot || 0, alpha: a, additive: true })) {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(pp.sx, pp.sy, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Callout popups
  for (const pop of state.popups) {
    ctx.save();
    ctx.globalAlpha = clamp(pop.life / pop.maxLife, 0, 1);
    ctx.font = `900 ${pop.size}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.lineWidth = 4;
    ctx.strokeText(pop.text, pop.x, pop.y);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }

  ctx.restore();
}

requestAnimationFrame(step);
