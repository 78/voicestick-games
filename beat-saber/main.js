// Neon Saber (霓虹光剑音游) — 3D Synthwave Perspective Tunnel, Auto Single/Dual StickS3,
// Fast Gyro atan2 Swipe Detector, Lean Wall Dodge & Split-Cube Half Physics.

import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';
import { SABER_TRACKS, SaberAudioEngine } from './tracks.js';

const ART = new SpriteBank('../assets/').load({
  bg: 'covers/beat-saber.jpg',
  spark: 'kenney/particles/spark_05.png',
  flare: 'kenney/particles/flare_01.png',
  ring: 'kenney/particles/circle_02.png',
});

/**
 * Fast 6-axis gyro sweep angle detector (atan2 -> up / down / left / right) per hand.
 * Uses calibrated handheld frame:
 *   vx = -gy - gz * 0.45  (+ right, - left)
 *   vy = -gx              (+ down,  - up)
 */
class SaberSwipeDetector {
  constructor(hand, onSwipe) {
    this.hand = hand; // 'rightHand' | 'leftHand'
    this.onSwipe = onSwipe;
    this.armed = false;
    this.peakSp = 0;
    this.peakVx = 0;
    this.peakVy = 0;
    this.armedMs = 0;
    this.lastFireMs = 0;
    this.cooldownMs = 135;
  }

  push(tracker, nowMs) {
    const [gx, gy, gz] = tracker.gyro;
    const vx = -gy - gz * 0.45;
    const vy = -gx;
    const sp = Math.hypot(vx, vy);

    if (nowMs - this.lastFireMs < this.cooldownMs) return;

    if (!this.armed) {
      if (sp > 245) {
        this.armed = true;
        this.armedMs = nowMs;
        this.peakSp = sp;
        this.peakVx = vx;
        this.peakVy = vy;
      }
      return;
    }

    if (sp > this.peakSp) {
      this.peakSp = sp;
      this.peakVx = vx;
      this.peakVy = vy;
    }

    // Fire right after peak velocity (within 24ms) so angle is locked cleanly at peak slash
    if (sp < this.peakSp * 0.78 || nowMs - this.armedMs >= 26) {
      this.armed = false;
      this.lastFireMs = nowMs;
      const angle = Math.atan2(this.peakVy, this.peakVx); // screen coords (+x right, +y down)
      const dir = angleToDirection(angle);
      this.onSwipe(this.hand, dir, angle, this.peakSp);
    }
  }
}

function angleToDirection(rad) {
  const deg = (rad * 180) / Math.PI;
  if (deg >= -45 && deg <= 45) return 'right';
  if (deg > 45 && deg < 135) return 'down';
  if (deg >= 135 || deg <= -135) return 'left';
  return 'up';
}

function directionToAngle(dir) {
  if (dir === 'right') return 0;
  if (dir === 'down') return Math.PI / 2;
  if (dir === 'left') return Math.PI;
  return -Math.PI / 2;
}

// 3D Tunnel Perspective Constants
const APPROACH_SEC = 1.65;
const SPAWN_Z = 34;
const STRIKE_Z = 2.4;
const SPEED_Z = (SPAWN_Z - STRIKE_Z) / APPROACH_SEC;
const HIT_WINDOW_SEC = 0.21;

const LANE_X = [-1.65, -0.58, 0.58, 1.65];
const ROW_Y = [0.22, -0.82]; // 0 = lower/chest, 1 = upper/shoulder (canvas y up is negative)

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const playHud = document.getElementById('playHud');
const startOverlay = document.getElementById('startOverlay');
const resultOverlay = document.getElementById('resultOverlay');
const trackListEl = document.getElementById('trackList');
const modeSwitchEl = document.getElementById('modeSwitch');

const hudTrackName = document.getElementById('hudTrackName');
const hudModePill = document.getElementById('hudModePill');
const hudScore = document.getElementById('hudScore');
const hudCombo = document.getElementById('hudCombo');
const hudMult = document.getElementById('hudMult');
const hudEnergyPct = document.getElementById('hudEnergyPct');
const hudEnergyFill = document.getElementById('hudEnergyFill');
const hudLeanDot = document.getElementById('hudLeanDot');
const btnHudModeToggle = document.getElementById('btnHudModeToggle');

const audio = new SaberAudioEngine();

const state = {
  mode: 'menu', // 'menu' | 'playing' | 'result'
  saberMode: 'single', // 'single' | 'dual'
  manualModeOverride: false,
  selectedTrackIdx: 0,
  track: null,
  cubes: [],
  walls: [],
  score: 0,
  combo: 0,
  maxCombo: 0,
  cuts: 0,
  misses: 0,
  dodges: 0,
  energy: 80,
  width: window.innerWidth,
  height: window.innerHeight,
  // Player head lean (-1.3 .. +1.3) for dodging neon obstacle walls
  leanX: 0,
  imuLeanTarget: 0,
  hasImuStream: false,
  keyLeanLeft: false,
  keyLeanRight: false,
  wallDamageFlash: 0,
  screenShake: 0,
  // Sabers visual state
  sabers: {
    left: { x: -0.6, y: 0.4, angle: -0.4, slashTimer: 0, slashAngle: 0, trail: [] },
    right: { x: 0.6, y: 0.4, angle: 0.4, slashTimer: 0, slashAngle: 0, trail: [] },
  },
  // Split-cube physics halves, slash beams, sparks & floating callouts
  halves: [],
  slashBeams: [],
  particles: [],
  callouts: [],
  // Mouse swipe tracking
  mouseDown: false,
  mouseLastX: 0,
  mouseLastY: 0,
  mouseLastSlashMs: 0,
};

function setSaberMode(mode, isManual = false) {
  state.saberMode = mode;
  if (isManual) state.manualModeOverride = true;
  modeSwitchEl.querySelectorAll('.vs-chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.saber === mode);
  });
  const label = mode === 'dual' ? '双剑双持 (红左/蓝右)' : '单剑自适应';
  hudModePill.textContent = label;
  btnHudModeToggle.textContent = mode === 'dual' ? '⚔️ 切回单剑' : '⚔️ 切换双剑';
}

function renderTrackList() {
  trackListEl.innerHTML = '';
  SABER_TRACKS.forEach((tr, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'track-card' + (idx === state.selectedTrackIdx ? ' active' : '');
    const stars = '★'.repeat(tr.stars) + '☆'.repeat(5 - tr.stars);
    btn.innerHTML = `
      <div>
        <div class="track-title"><span style="color:${tr.accent}">◆</span> ${tr.title}</div>
        <div class="track-sub">${tr.subtitle}</div>
      </div>
      <div class="track-right">
        <div class="track-stars">${stars}</div>
        <div class="track-bpm">${tr.bpm} BPM · ${Math.round(tr.durationSec)}s</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      state.selectedTrackIdx = idx;
      shell.sfx.chime(idx * 2 + 4);
      renderTrackList();
    });
    trackListEl.appendChild(btn);
  });
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  canvas.width = Math.floor(state.width * dpr);
  canvas.height = Math.floor(state.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// ============================================================
// VoiceStick GameShell (Auto 1-Device Single / 2-Device Dual!)
// ============================================================
const rightDetector = new SaberSwipeDetector('rightHand', (hand, dir, angle) => {
  if (shell.calibOpen || state.mode !== 'playing') return;
  performSlash(hand, dir, angle);
});

const leftDetector = new SaberSwipeDetector('leftHand', (hand, dir, angle) => {
  if (shell.calibOpen || state.mode !== 'playing') return;
  performSlash(hand, dir, angle);
});

const shell = new VoiceStickGameShell({
  title: '霓虹光剑音游',
  subtitle: 'NEON SABER',
  roles: ['rightHand', 'leftHand'],
  accent: '#c084fc',
  controlsHint: 'StickS3：按箭头方向挥剑，侧倾 Roll 躲光墙（双台自动双持）｜ 键盘：WASD(左红) & 方向键(右蓝) / 鼠标滑砍 · Q/E 闪避',
  onStatusChange: ({ deviceCount, rolesBound }) => {
    if (!state.manualModeOverride) {
      if (rolesBound >= 2 || deviceCount >= 2) {
        setSaberMode('dual', false);
      } else {
        setSaberMode('single', false);
      }
    }
  },
  onSample: (_sample, role, tracker) => {
    if (shell.calibOpen) return;
    state.hasImuStream = true;
    const now = performance.now();

    // Update live saber visual pose from IMU
    const side = role === 'leftHand' ? 'left' : 'right';
    const sb = state.sabers[side];
    sb.x = (side === 'left' ? -0.7 : 0.7) + tracker.roll * 0.65 - tracker.yaw * 0.45;
    sb.y = 0.25 + tracker.pitch * 0.55;
    sb.angle = tracker.roll * 1.1;

    // Lean dodge combines connected trackers' roll
    const rTracker = shell.trackers.rightHand;
    const lTracker = shell.trackers.leftHand;
    const rollVal = (shell.roleToDevice.leftHand && shell.roleToDevice.rightHand)
      ? (rTracker.roll + lTracker.roll) * 0.5
      : tracker.roll;
    state.imuLeanTarget = Math.max(-1.35, Math.min(1.35, rollVal * 1.9));

    if (state.mode === 'playing') {
      if (role === 'leftHand') leftDetector.push(tracker, now);
      else rightDetector.push(tracker, now);
    }
  },
  onButton: ({ role, button, action }) => {
    if (action !== 'down' || shell.calibOpen || state.mode !== 'playing') return;
    // Quick button emergency slash (any-direction slice helper)
    if (button === 'primary') {
      performSlash(role === 'leftHand' ? 'leftHand' : 'rightHand', 'any', Math.PI / 2);
    } else if (button === 'secondary') {
      state.imuLeanTarget = 0;
      shell.recenter();
    }
  },
});

function syncMute() {
  audio.setMuted(shell.sfx.muted);
}

// ============================================================
// 3D Perspective Projection Helpers
// ============================================================
function project(wx, wy, wz) {
  const cx = state.width * 0.5;
  const cy = state.height * 0.47;
  const fov = Math.min(state.width, state.height) * 0.78;
  const safeZ = Math.max(0.45, wz);
  const scale = fov / safeZ;
  const rx = wx - state.leanX * 0.75; // camera head lean shifts world horizontally
  return {
    x: cx + rx * scale,
    y: cy + wy * scale,
    scale,
  };
}

// ============================================================
// Gameplay Start / Slash Matching / Split-Cube Physics / End
// ============================================================
function startTrack(idx = state.selectedTrackIdx) {
  state.selectedTrackIdx = idx;
  const template = SABER_TRACKS[idx];
  state.track = template;
  state.cubes = template.cubes.map((c) => ({ ...c, sliced: false, missed: false }));
  state.walls = template.walls.map((w) => ({ ...w, hit: false, dodged: false }));
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.cuts = 0;
  state.misses = 0;
  state.dodges = 0;
  state.energy = 80;
  state.halves = [];
  state.slashBeams = [];
  state.particles = [];
  state.callouts = [];
  state.wallDamageFlash = 0;
  state.mode = 'playing';

  hudTrackName.textContent = template.title;
  setSaberMode(state.saberMode, state.manualModeOverride);
  updateHudDom();

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  playHud.hidden = false;

  syncMute();
  audio.start(template);
}

function addCallout(text, x, y, color) {
  state.callouts.push({ text, x, y, color, life: 0.75, maxLife: 0.75 });
}

function spawnSplitCubeHalves(cube, slashAngle) {
  const p = project(LANE_X[cube.lane], ROW_Y[cube.row], STRIKE_Z);
  const sizePx = 0.78 * p.scale;
  const color = cube.color === 'red' ? '#fb2c65' : '#38bdf8';
  const nx = -Math.sin(slashAngle);
  const ny = Math.cos(slashAngle);

  // Spawn two physical separated cube halves along the exact slash plane!
  [-1, 1].forEach((side) => {
    state.halves.push({
      x: p.x + nx * side * 8,
      y: p.y + ny * side * 8,
      vx: nx * side * (170 + Math.random() * 90) + Math.cos(slashAngle) * 70,
      vy: ny * side * (150 + Math.random() * 70) - 90,
      rot: slashAngle,
      vrot: side * (3.2 + Math.random() * 2.8),
      size: sizePx,
      halfSide: side,
      color,
      life: 0.85,
      maxLife: 0.85,
    });
  });

  // Bright plasma slash beam + explosive additive slice burst
  state.slashBeams.push({
    x: p.x,
    y: p.y,
    angle: slashAngle,
    len: sizePx * 2.5,
    size: sizePx,
    color,
    life: 0.26,
    maxLife: 0.26,
  });

  // Electric neon sparks (additive particle textures)
  for (let i = 0; i < 20; i++) {
    const a = slashAngle + (Math.random() - 0.5) * 1.4 + (i % 2 === 0 ? 0 : Math.PI);
    const sp = 140 + Math.random() * 340;
    state.particles.push({
      x: p.x,
      y: p.y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      size: 2.5 + Math.random() * 4,
      color: i % 3 === 0 ? '#ffffff' : color,
      life: 0.35 + Math.random() * 0.3,
      maxLife: 0.65,
      rot: a,
      vrot: (Math.random() - 0.5) * 12,
      tex: i % 4 === 0 ? 'flare' : i % 7 === 0 ? 'ring' : 'spark',
    });
  }
}

function performSlash(hand, dir, slashAngle) {
  if (state.mode !== 'playing') return;
  syncMute();

  const isRight = hand === 'rightHand';
  const saberSide = state.saberMode === 'single' ? 'right' : (isRight ? 'right' : 'left');
  const sb = state.sabers[saberSide];
  sb.slashTimer = 0.24;
  sb.slashAngle = slashAngle;
  audio.playSwing(isRight);

  const songTime = audio.getSongTime();

  // Gather all unsliced cubes inside the timing strike window
  const candidates = [];
  for (const c of state.cubes) {
    if (c.sliced || c.missed) continue;
    const dt = songTime - c.time;
    if (Math.abs(dt) <= HIT_WINDOW_SEC) {
      candidates.push({ cube: c, adt: Math.abs(dt) });
    }
  }
  candidates.sort((a, b) => a.adt - b.adt);

  let hitAny = false;
  for (const cand of candidates) {
    const c = cand.cube;
    // In Dual-Saber mode, match hand color (leftHand = red, rightHand = blue).
    // In Single-Saber Adaptive mode, ANY cube color can be sliced!
    if (state.saberMode === 'dual') {
      const wantColor = isRight ? 'blue' : 'red';
      if (c.color !== wantColor) continue;
    }

    const dirMatch = c.dir === 'any' || dir === 'any' || c.dir === dir;
    const p = project(LANE_X[c.lane], ROW_Y[c.row], STRIKE_Z);
    c.sliced = true;
    hitAny = true;

    if (dirMatch) {
      state.cuts++;
      state.combo++;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      const mult = Math.min(8, 1 + Math.floor(state.combo / 8));
      const perfect = cand.adt < 0.085;
      const pts = (perfect ? 115 : 85) * mult;
      state.score += pts;
      state.energy = Math.min(100, state.energy + 3.2);
      state.screenShake = Math.max(state.screenShake, perfect ? 6 : 3.5);
      audio.playSlice(state.combo);
      spawnSplitCubeHalves(c, slashAngle);
      addCallout(perfect ? `${pts} PERFECT!` : `${pts} GOOD`, p.x, p.y - 26, c.color === 'red' ? '#fda4af' : '#7dd3fc');
    } else {
      state.misses++;
      state.combo = 0;
      state.energy = Math.max(5, state.energy - 8);
      state.screenShake = 8;
      audio.playBadCut();
      addCallout('× 错向 WRONG DIR', p.x, p.y - 24, '#f87171');
    }

    // In Single-Saber mode, allow slicing simultaneous double cubes at the exact same beat!
    if (state.saberMode === 'dual') break;
  }

  if (hitAny) updateHudDom();
}

function updateHudDom() {
  const mult = Math.min(8, 1 + Math.floor(state.combo / 8));
  hudScore.textContent = String(state.score).padStart(6, '0');
  hudCombo.textContent = String(state.combo);
  hudMult.textContent = String(mult);
  hudEnergyPct.textContent = `${Math.round(state.energy)}%`;
  hudEnergyFill.style.width = `${state.energy.toFixed(1)}%`;
}

function finishTrack() {
  audio.stop();
  state.mode = 'result';
  playHud.hidden = true;
  resultOverlay.hidden = false;

  const total = Math.max(1, state.cuts + state.misses);
  const acc = (state.cuts / total) * 100;
  let rank = 'D';
  if (acc >= 93) rank = 'S';
  else if (acc >= 83) rank = 'A';
  else if (acc >= 70) rank = 'B';
  else if (acc >= 55) rank = 'C';

  document.getElementById('resTrackTitle').textContent = state.track.title;
  document.getElementById('resRank').textContent = rank;
  document.getElementById('resScore').textContent = state.score.toLocaleString();
  document.getElementById('resSub').textContent = `劈裂率 ${acc.toFixed(1)}% · 最大连斩 ${state.maxCombo}`;
  document.getElementById('resCuts').textContent = state.cuts;
  document.getElementById('resMiss').textContent = state.misses;
  document.getElementById('resDodges').textContent = state.dodges;
  document.getElementById('resMode').textContent = state.saberMode === 'dual' ? '双剑双持' : '单剑自适应';

  const badge = document.getElementById('resBadge');
  badge.textContent = state.misses === 0 ? '👑 FULL COMBO 霓虹剑圣!' : acc >= 70 ? '⚡ STAGE CLEARED 完美通关!' : '⚔️ 再次挑战更高精准度!';
  shell.sfx.fanfare();
}

function backToMenu() {
  audio.stop();
  state.mode = 'menu';
  playHud.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
}

// ============================================================
// Keyboard (WASD Left / Arrows Right / Q-E Lean) & Mouse Sweep
// ============================================================
window.addEventListener('keydown', (e) => {
  if (shell.calibOpen) return;
  if (e.code === 'KeyQ') state.keyLeanLeft = true;
  if (e.code === 'KeyE') state.keyLeanRight = true;

  if (e.repeat) return;
  if (state.mode === 'playing') {
    // WASD = Left Saber (Red in Dual, Any in Single)
    if (e.code === 'KeyW') { e.preventDefault(); performSlash('leftHand', 'up', -Math.PI / 2); }
    else if (e.code === 'KeyS') { e.preventDefault(); performSlash('leftHand', 'down', Math.PI / 2); }
    else if (e.code === 'KeyA') { e.preventDefault(); performSlash('leftHand', 'left', Math.PI); }
    else if (e.code === 'KeyD') { e.preventDefault(); performSlash('leftHand', 'right', 0); }
    // Arrow Keys = Right Saber (Blue in Dual, Any in Single)
    else if (e.code === 'ArrowUp') { e.preventDefault(); performSlash('rightHand', 'up', -Math.PI / 2); }
    else if (e.code === 'ArrowDown') { e.preventDefault(); performSlash('rightHand', 'down', Math.PI / 2); }
    else if (e.code === 'ArrowLeft') { e.preventDefault(); performSlash('rightHand', 'left', Math.PI); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); performSlash('rightHand', 'right', 0); }
    else if (e.code === 'Escape') backToMenu();
  } else if (state.mode === 'menu' && (e.code === 'Space' || e.code === 'Enter')) {
    e.preventDefault();
    startTrack(state.selectedTrackIdx);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyQ') state.keyLeanLeft = false;
  if (e.code === 'KeyE') state.keyLeanRight = false;
});

// Mouse sweep across cubes for intuitive no-hardware play!
canvas.addEventListener('pointerdown', (e) => {
  state.mouseDown = true;
  state.mouseLastX = e.clientX;
  state.mouseLastY = e.clientY;
});
window.addEventListener('pointerup', () => { state.mouseDown = false; });

canvas.addEventListener('pointermove', (e) => {
  if (state.mode !== 'playing' || shell.calibOpen) return;
  const dx = e.clientX - state.mouseLastX;
  const dy = e.clientY - state.mouseLastY;
  const dist = Math.hypot(dx, dy);
  const now = performance.now();

  // Move visual saber with cursor
  const normX = (e.clientX / state.width - 0.5) * 2;
  const normY = (e.clientY / state.height - 0.5) * 2;
  const handSide = (state.saberMode === 'dual' && normX < 0) ? 'left' : 'right';
  state.sabers[handSide].x = normX * 1.1;
  state.sabers[handSide].y = normY * 0.7;

  if (dist > 34 && now - state.mouseLastSlashMs > 125) {
    const angle = Math.atan2(dy, dx);
    const dir = angleToDirection(angle);
    const hand = (state.saberMode === 'dual' && e.clientX < state.width * 0.5) ? 'leftHand' : 'rightHand';
    state.mouseLastSlashMs = now;
    state.mouseLastX = e.clientX;
    state.mouseLastY = e.clientY;
    performSlash(hand, dir, angle);
  }
});

modeSwitchEl.querySelectorAll('.vs-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    setSaberMode(btn.dataset.saber, true);
    shell.sfx.chime(6);
  });
});

btnHudModeToggle.addEventListener('click', () => {
  setSaberMode(state.saberMode === 'dual' ? 'single' : 'dual', true);
  shell.sfx.chime(7);
});

document.getElementById('btnStart').addEventListener('click', () => startTrack(state.selectedTrackIdx));
document.getElementById('btnReplay').addEventListener('click', () => startTrack(state.selectedTrackIdx));
document.getElementById('btnBackMenu').addEventListener('click', backToMenu);
document.getElementById('btnRetry').addEventListener('click', () => startTrack(state.selectedTrackIdx));
document.getElementById('btnMenu').addEventListener('click', backToMenu);

// ============================================================
// 3D Synthwave Neon Tunnel, Cubes, Walls & Sabers Renderer
// ============================================================
function drawNeonCube(cube, z) {
  const wx = LANE_X[cube.lane];
  const wy = ROW_Y[cube.row];
  const pFront = project(wx, wy, z);
  const pBack = project(wx, wy, z + 0.9);
  const halfF = 0.42 * pFront.scale;
  const halfB = 0.42 * pBack.scale;

  const isRed = cube.color === 'red';
  const mainCol = isRed ? '#fb2c65' : '#38bdf8';
  const darkCol = isRed ? '#4c0519' : '#082f49';
  const glowCol = isRed ? 'rgba(251, 44, 101, 0.8)' : 'rgba(56, 189, 248, 0.8)';

  ctx.save();
  // Draw 3D extruded side depth faces
  ctx.fillStyle = darkCol;
  ctx.strokeStyle = mainCol;
  ctx.lineWidth = Math.max(1.2, pFront.scale * 0.025);

  const fx0 = pFront.x - halfF, fx1 = pFront.x + halfF;
  const fy0 = pFront.y - halfF, fy1 = pFront.y + halfF;
  const bx0 = pBack.x - halfB, bx1 = pBack.x + halfB;
  const by0 = pBack.y - halfB, by1 = pBack.y + halfB;

  // Top face if below horizon, bottom face if above
  if (by0 < fy0) {
    ctx.beginPath();
    ctx.moveTo(fx0, fy0); ctx.lineTo(fx1, fy0); ctx.lineTo(bx1, by0); ctx.lineTo(bx0, by0);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  if (bx0 > fx0) {
    ctx.beginPath();
    ctx.moveTo(fx1, fy0); ctx.lineTo(fx1, fy1); ctx.lineTo(bx1, by1); ctx.lineTo(bx1, by0);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (bx1 < fx1) {
    ctx.beginPath();
    ctx.moveTo(fx0, fy0); ctx.lineTo(fx0, fy1); ctx.lineTo(bx0, by1); ctx.lineTo(bx0, by0);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }

  // Glowing Front Beveled Face
  const proximity = Math.max(0, Math.min(1, 1 - (z - STRIKE_Z) / 14));
  ctx.shadowColor = glowCol;
  ctx.shadowBlur = 10 + proximity * 22;

  const grad = ctx.createLinearGradient(fx0, fy0, fx1, fy1);
  grad.addColorStop(0, isRed ? '#ff4d7d' : '#7dd3fc');
  grad.addColorStop(0.5, mainCol);
  grad.addColorStop(1, isRed ? '#9f1239' : '#0369a1');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(fx0, fy0, halfF * 2, halfF * 2, Math.max(4, halfF * 0.22));
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, halfF * 0.09);
  ctx.stroke();

  // Inner dark contrast plate
  const pad = halfF * 0.16;
  ctx.fillStyle = 'rgba(10, 6, 22, 0.35)';
  ctx.beginPath();
  ctx.roundRect(fx0 + pad, fy0 + pad, (halfF - pad) * 2, (halfF - pad) * 2, Math.max(2, halfF * 0.14));
  ctx.fill();

  // Crisp Glowing White Directional Arrow (or Any-Dot)
  ctx.translate(pFront.x, pFront.y);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 12;

  if (cube.dir === 'any') {
    ctx.beginPath();
    ctx.arc(0, 0, halfF * 0.34, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const rot = directionToAngle(cube.dir); // 0=right, pi/2=down, pi=left, -pi/2=up
    ctx.rotate(rot);
    const a = halfF * 0.56;
    ctx.beginPath();
    ctx.moveTo(a, 0);
    ctx.lineTo(-a * 0.42, -a * 0.72);
    ctx.lineTo(-a * 0.12, 0);
    ctx.lineTo(-a * 0.42, a * 0.72);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawNeonWall(wall, zFront, zBack) {
  const xMin = wall.side === 'left' ? -2.45 : 0.12;
  const xMax = wall.side === 'left' ? -0.12 : 2.45;
  const yTop = -1.65;
  const yBot = 1.1;

  const zF = Math.max(0.75, zFront);
  const zB = Math.max(zF + 0.4, zBack);

  const fTL = project(xMin, yTop, zF);
  const fTR = project(xMax, yTop, zF);
  const fBL = project(xMin, yBot, zF);
  const fBR = project(xMax, yBot, zF);
  const bTL = project(xMin, yTop, zB);
  const bTR = project(xMax, yTop, zB);
  const bBL = project(xMin, yBot, zB);
  const bBR = project(xMax, yBot, zB);

  ctx.save();
  // Translucent holographic neon crimson-violet energy field
  ctx.fillStyle = 'rgba(236, 72, 153, 0.16)';
  ctx.strokeStyle = 'rgba(244, 114, 182, 0.85)';
  ctx.lineWidth = 2;

  // Inner side wall facing center corridor
  ctx.beginPath();
  if (wall.side === 'left') {
    ctx.moveTo(fTR.x, fTR.y); ctx.lineTo(fBR.x, fBR.y); ctx.lineTo(bBR.x, bBR.y); ctx.lineTo(bTR.x, bTR.y);
  } else {
    ctx.moveTo(fTL.x, fTL.y); ctx.lineTo(fBL.x, fBL.y); ctx.lineTo(bBL.x, bBL.y); ctx.lineTo(bTL.x, bTL.y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front plane with warning glow
  ctx.fillStyle = 'rgba(251, 44, 101, 0.25)';
  ctx.beginPath();
  ctx.moveTo(fTL.x, fTL.y);
  ctx.lineTo(fTR.x, fTR.y);
  ctx.lineTo(fBR.x, fBR.y);
  ctx.lineTo(fBL.x, fBL.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dodge arrow prompt on approaching wall
  if (zFront > 2 && zFront < 18) {
    ctx.fillStyle = '#fde047';
    ctx.font = `900 ${Math.max(12, Math.round(fTR.scale * 0.24))}px -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(wall.side === 'left' ? '闪避 →' : '← 闪避', (fTL.x + fTR.x) * 0.5, (fTL.y + fBL.y) * 0.5);
  }
  ctx.restore();
}

function drawPlasmaSaber(side, sb) {
  const isRight = side === 'right';
  const w = state.width;
  const h = state.height;
  const baseX = state.saberMode === 'single'
    ? w * 0.5 + sb.x * 95
    : w * (isRight ? 0.72 : 0.28) + sb.x * 85;
  const baseY = h + 28;

  const slashKick = sb.slashTimer > 0 ? Math.sin((sb.slashTimer / 0.24) * Math.PI) : 0;
  const bladeLen = Math.min(w, h) * 0.42;
  const tipAngle = sb.slashTimer > 0
    ? sb.slashAngle - Math.PI * 0.5 + (slashKick - 0.5) * 1.15
    : (isRight ? -0.35 : 0.35) + sb.angle * 0.45;

  const tipX = baseX + Math.sin(tipAngle) * bladeLen + sb.x * 110;
  const tipY = baseY - Math.cos(tipAngle) * bladeLen + sb.y * 65 - 110;

  sb.trail.push({ bx: baseX, by: baseY - 35, tx: tipX, ty: tipY });
  if (sb.trail.length > 10) sb.trail.shift();

  const glowColor = state.saberMode === 'single'
    ? '#c084fc'
    : (isRight ? '#38bdf8' : '#fb2c65');

  ctx.save();
  // Luminous plasma ribbon trail
  if (sb.trail.length >= 2) {
    for (let i = 1; i < sb.trail.length; i++) {
      const p0 = sb.trail[i - 1];
      const p1 = sb.trail[i];
      const a = (i / sb.trail.length) * (0.28 + slashKick * 0.45);
      ctx.fillStyle = state.saberMode === 'single'
        ? `rgba(192, 132, 252, ${a})`
        : isRight ? `rgba(56, 189, 248, ${a})` : `rgba(251, 44, 101, ${a})`;
      ctx.beginPath();
      ctx.moveTo(p0.bx, p0.by);
      ctx.lineTo(p0.tx, p0.ty);
      ctx.lineTo(p1.tx, p1.ty);
      ctx.lineTo(p1.bx, p1.by);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Outer neon aura blade
  ctx.lineCap = 'round';
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 24 + slashKick * 18;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 14 + slashKick * 6;
  ctx.beginPath();
  ctx.moveTo(baseX, baseY - 40);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // White-hot plasma core
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(baseX, baseY - 40);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // Metallic cyber hilt
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.moveTo(baseX, baseY);
  ctx.lineTo(baseX + (tipX - baseX) * 0.14, baseY - 40);
  ctx.stroke();
  ctx.restore();
}

let lastMs = performance.now();

function loop(nowMs) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (nowMs - lastMs) / 1000);
  lastMs = nowMs;

  syncMute();
  audio.kickPulse = Math.max(0, audio.kickPulse - dt * 4.5);

  // Smooth player lean (IMU roll or Q/E keyboard)
  let targetLean = state.hasImuStream ? state.imuLeanTarget : 0;
  if (state.keyLeanLeft) targetLean = -1.25;
  else if (state.keyLeanRight) targetLean = 1.25;
  state.leanX += (targetLean - state.leanX) * Math.min(1, dt * 11);
  hudLeanDot.style.left = `${(50 + (state.leanX / 1.35) * 44).toFixed(1)}%`;

  // Saber timers
  state.sabers.left.slashTimer = Math.max(0, state.sabers.left.slashTimer - dt);
  state.sabers.right.slashTimer = Math.max(0, state.sabers.right.slashTimer - dt);
  state.wallDamageFlash = Math.max(0, state.wallDamageFlash - dt * 3.2);
  state.screenShake = Math.max(0, state.screenShake - dt * 26);

  let songTime = 0;
  if (state.mode === 'playing' && state.track) {
    audio.pump();
    songTime = audio.getSongTime();

    // Check missed cubes passing behind strike plane
    for (const c of state.cubes) {
      if (c.sliced || c.missed) continue;
      if (songTime - c.time > HIT_WINDOW_SEC) {
        c.missed = true;
        state.misses++;
        state.combo = 0;
        state.energy = Math.max(5, state.energy - 7);
        const p = project(LANE_X[c.lane], ROW_Y[c.row], STRIKE_Z);
        addCallout('MISS', p.x, p.y, '#f87171');
        updateHudDom();
      }
    }

    // Check Neon Wall collision vs clean dodge!
    for (const wObj of state.walls) {
      if (songTime >= wObj.startTime && songTime <= wObj.endTime) {
        const inWall = (wObj.side === 'left' && state.leanX < 0.22) || (wObj.side === 'right' && state.leanX > -0.22);
        if (inWall && !wObj.hit) {
          wObj.hit = true;
          state.combo = 0;
          state.energy = Math.max(5, state.energy - 12);
          state.wallDamageFlash = 1.0;
          state.screenShake = 11;
          audio.playBadCut();
          addCallout('⚡ 撞墙 WALL HIT!', state.width * 0.5, state.height * 0.35, '#fb7185');
          updateHudDom();
        }
      } else if (songTime > wObj.endTime && !wObj.hit && !wObj.dodged) {
        wObj.dodged = true;
        state.dodges++;
        state.score += 150;
        addCallout('✨ +150 DODGE!', state.width * 0.5, state.height * 0.32, '#34f5a8');
        updateHudDom();
      }
    }

    if (songTime > state.track.durationSec + 0.8) {
      finishTrack();
    }
  }

  const w = state.width;
  const h = state.height;
  const horizonY = h * 0.47;

  ctx.save();
  if (state.screenShake > 0.2) {
    ctx.translate((Math.random() - 0.5) * state.screenShake, (Math.random() - 0.5) * state.screenShake);
  }

  // 1. Synthwave Sky Gradient + Subtle Tunnel Atmosphere Backdrop (blended under 3D neon tunnel)
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#090318');
  sky.addColorStop(0.45, '#1e0b3a');
  sky.addColorStop(0.5, '#3b0764');
  sky.addColorStop(1, '#070514');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ART.drawBackdrop(ctx, 'bg', w, h, { alpha: 0.35 });

  // Retro Synthwave Horizon Sun pulsing to kick!
  const sunR = Math.min(w, h) * (0.14 + audio.kickPulse * 0.018);
  const sunX = w * 0.5 - state.leanX * 26;
  const sunY = horizonY - sunR * 0.15;
  ctx.save();
  const sunGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
  sunGrad.addColorStop(0, '#fde047');
  sunGrad.addColorStop(0.5, '#fb2c65');
  sunGrad.addColorStop(1, '#9333ea');
  ctx.fillStyle = sunGrad;
  ctx.shadowColor = '#fb2c65';
  ctx.shadowBlur = 35;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  // Horizontal synthwave sun scanline cutouts
  ctx.fillStyle = '#250842';
  for (let i = 1; i <= 5; i++) {
    const sy = sunY + i * (sunR * 0.17);
    ctx.fillRect(sunX - sunR, sy, sunR * 2, 2 + i * 1.3);
  }
  ctx.restore();

  // Audio-reactive Side Neon Equalizer Pillars
  ctx.save();
  for (let i = 0; i < 8; i++) {
    const z = 5 + i * 3.8;
    const pulse = 0.4 + audio.kickPulse * 0.65 + Math.sin(nowMs * 0.006 + i) * 0.25;
    [-3.6, 3.6].forEach((sideX) => {
      const pBot = project(sideX, 1.15, z);
      const pTop = project(sideX, 1.15 - (1.8 + pulse * 1.4), z);
      ctx.strokeStyle = sideX < 0 ? 'rgba(251, 44, 101, 0.45)' : 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = Math.max(2, pBot.scale * 0.12);
      ctx.beginPath();
      ctx.moveTo(pBot.x, pBot.y);
      ctx.lineTo(pTop.x, pTop.y);
      ctx.stroke();
    });
  }
  ctx.restore();

  // 2. 3D Perspective Neon Grid Floor & Hexagonal Tunnel Ribs
  ctx.save();
  const scrollZ = (nowMs * 0.014) % 3.0;
  // Longitudinal lane guide lines
  [-2.4, -1.15, 0, 1.15, 2.4].forEach((lx) => {
    const pNear = project(lx, 1.15, 1.4);
    const pFar = project(lx, 1.15, SPAWN_Z);
    ctx.strokeStyle = lx === 0 ? 'rgba(192, 132, 252, 0.42)' : 'rgba(56, 189, 248, 0.24)';
    ctx.lineWidth = lx === 0 ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(pNear.x, pNear.y);
    ctx.lineTo(pFar.x, pFar.y);
    ctx.stroke();
  });

  // Rushing tunnel octagonal frames & horizontal floor lines
  for (let i = 0; i < 12; i++) {
    const z = SPAWN_Z - ((i * 3.0 + scrollZ) % (SPAWN_Z - 1.5));
    const alpha = Math.max(0.06, Math.min(0.45, (1 - z / SPAWN_Z) * 0.55));
    const fl = project(-2.4, 1.15, z);
    const fr = project(2.4, 1.15, z);
    ctx.strokeStyle = `rgba(192, 132, 252, ${alpha})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(fl.x, fl.y);
    ctx.lineTo(fr.x, fr.y);
    ctx.stroke();

    // Overhead neon arch rib
    const al = project(-3.1, -1.8, z);
    const ar = project(3.1, -1.8, z);
    const ml = project(-3.5, 0.1, z);
    const mr = project(3.5, 0.1, z);
    ctx.strokeStyle = `rgba(56, 189, 248, ${alpha * 0.55 + audio.kickPulse * 0.12})`;
    ctx.beginPath();
    ctx.moveTo(fl.x, fl.y);
    ctx.lineTo(ml.x, ml.y);
    ctx.lineTo(al.x, al.y);
    ctx.lineTo(ar.x, ar.y);
    ctx.lineTo(mr.x, mr.y);
    ctx.lineTo(fr.x, fr.y);
    ctx.stroke();
  }

  // Strike Zone Target Frame at STRIKE_Z
  const sTL = project(-2.25, -1.35, STRIKE_Z);
  const sTR = project(2.25, -1.35, STRIKE_Z);
  const sBL = project(-2.25, 0.85, STRIKE_Z);
  const sBR = project(2.25, 0.85, STRIKE_Z);
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.16 + audio.kickPulse * 0.18})`;
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(sTL.x, sTL.y); ctx.lineTo(sTR.x, sTR.y);
  ctx.lineTo(sBR.x, sBR.y); ctx.lineTo(sBL.x, sBL.y);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 3. Draw Approaching Cubes & Walls sorted Back-to-Front (painter's algorithm!)
  if (state.mode === 'playing') {
    const renderList = [];
    for (const c of state.cubes) {
      if (c.sliced || c.missed) continue;
      const z = STRIKE_Z + (c.time - songTime) * SPEED_Z;
      if (z > SPAWN_Z || z < 0.8) continue;
      renderList.push({ kind: 'cube', z, item: c });
    }
    for (const wl of state.walls) {
      const zFront = STRIKE_Z + (wl.startTime - songTime) * SPEED_Z;
      const zBack = STRIKE_Z + (wl.endTime - songTime) * SPEED_Z;
      if (zFront > SPAWN_Z || zBack < 0.8) continue;
      renderList.push({ kind: 'wall', z: (zFront + zBack) * 0.5, zFront, zBack, item: wl });
    }
    renderList.sort((a, b) => b.z - a.z);

    for (const r of renderList) {
      if (r.kind === 'cube') drawNeonCube(r.item, r.z);
      else drawNeonWall(r.item, r.zFront, r.zBack);
    }
  }

  // 4. Split-Cube Halves Physics
  for (let i = state.halves.length - 1; i >= 0; i--) {
    const hf = state.halves[i];
    hf.life -= dt;
    if (hf.life <= 0) { state.halves.splice(i, 1); continue; }
    hf.x += hf.vx * dt;
    hf.y += hf.vy * dt;
    hf.vy += 580 * dt;
    hf.rot += hf.vrot * dt;

    ctx.save();
    ctx.translate(hf.x, hf.y);
    ctx.rotate(hf.rot);
    ctx.globalAlpha = Math.max(0, hf.life / hf.maxLife);
    ctx.fillStyle = hf.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = hf.color;
    ctx.shadowBlur = 16;
    const s = hf.size;
    // Draw clean sliced half polygon
    ctx.beginPath();
    if (hf.halfSide < 0) {
      ctx.rect(-s * 0.5, -s * 0.5, s, s * 0.46);
    } else {
      ctx.rect(-s * 0.5, s * 0.04, s, s * 0.46);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 5. Explosive Additive Cube-Slice Textures, Plasma Slash Beams & Sparks
  for (let i = state.slashBeams.length - 1; i >= 0; i--) {
    const b = state.slashBeams[i];
    b.life -= dt;
    if (b.life <= 0) { state.slashBeams.splice(i, 1); continue; }
    const t = b.life / b.maxLife;
    const baseSz = b.size || b.len * 0.4;
    const ringSz = baseSz * (0.9 + (1 - t) * 2.1);
    const flareSz = baseSz * (1.7 + (1 - t) * 0.9);
    ART.draw(ctx, 'ring', b.x, b.y, ringSz, ringSz, { alpha: t * 0.8, additive: true });
    ART.draw(ctx, 'flare', b.x, b.y, flareSz, flareSz, { rot: b.angle, alpha: t * 0.92, additive: true });
    ART.draw(ctx, 'spark', b.x, b.y, b.len * 1.15, baseSz * 0.95, { rot: b.angle, alpha: t * 0.88, additive: true });

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    ctx.globalAlpha = t;
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 24;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6 * t;
    ctx.beginPath();
    ctx.moveTo(-b.len * 0.5, 0);
    ctx.lineTo(b.len * 0.5, 0);
    ctx.stroke();
    ctx.restore();
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) { state.particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 320 * dt;
    p.rot = (p.rot || 0) + (p.vrot || 0) * dt;
    const a = Math.max(0, p.life / p.maxLife);
    const sz = p.size * 8.2;
    if (!ART.draw(ctx, p.tex || 'spark', p.x, p.y, sz, sz, { rot: p.rot, alpha: a, additive: true })) {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 6. Dual / Single Plasma Sabers Foreground
  if (state.saberMode === 'dual') {
    drawPlasmaSaber('left', state.sabers.left);
    drawPlasmaSaber('right', state.sabers.right);
  } else {
    drawPlasmaSaber('right', state.sabers.right);
  }

  // 7. Floating Score / Dodge Callouts
  for (let i = state.callouts.length - 1; i >= 0; i--) {
    const cl = state.callouts[i];
    cl.life -= dt;
    if (cl.life <= 0) { state.callouts.splice(i, 1); continue; }
    cl.y -= 44 * dt;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (cl.life / cl.maxLife) * 1.4);
    ctx.font = '900 22px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = cl.color;
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 8;
    ctx.fillText(cl.text, cl.x, cl.y);
    ctx.restore();
  }

  // Wall collision crimson static vignette
  if (state.wallDamageFlash > 0.02) {
    ctx.fillStyle = `rgba(244, 63, 94, ${state.wallDamageFlash * 0.38})`;
    ctx.fillRect(0, 0, w, h);
  }

  // Song progress bar at bottom edge
  if (state.mode === 'playing' && state.track) {
    const pct = Math.max(0, Math.min(1, songTime / state.track.durationSec));
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(0, h - 5, w, 5);
    ctx.fillStyle = '#c084fc';
    ctx.fillRect(0, h - 5, w * pct, 5);
  }

  ctx.restore();
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
renderTrackList();
setSaberMode('single', false);
requestAnimationFrame(loop);
