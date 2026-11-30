// 激流体感皮划艇 (Rapid Kayaking — Dual / Single StickS3 + Keyboard)
// Authentic kayak yaw-thrust physics, whitewater canyon rapids, slalom gates, boulders, whirlpools.

import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const ART = new SpriteBank('../assets/').load({
  waterDeep: 'kenney/ice/iceWaterDeep.png',
  watercraft: 'kenney/watercraft/watercraftPack_001_0.png',
  rock0: 'kenney/racing/rock1.png',
  rock1: 'kenney/racing/rock2.png',
  rock2: 'kenney/racing/rock3.png',
  foliage0: 'kenney/foliage/foliagePack_leaves_001.png',
  foliage1: 'kenney/foliage/foliagePack_leaves_003.png',
  foliage2: 'kenney/foliage/foliagePack_leaves_005.png',
  foliage3: 'kenney/foliage/foliagePack_leaves_007.png',
  splash: 'kenney/particles/smoke_01.png',
  ripple: 'kenney/particles/circle_02.png',
});

const LB_KEY = 'vs_kayak_lb_v1';
const PX_PER_M = 8; // 1 meter = 8 world px

const COURSES = {
  valley: {
    id: 'valley',
    name: '翠谷溪流',
    en: 'EMERALD VALLEY',
    lengthM: 1200,
    seed: 101,
    baseHalfW: 235,
    currentBase: 160,
    curveAmp: 175,
    curveFreq: 0.00058,
    gateCount: 10,
    redRatio: 0.25,
    rockCount: 28,
    whirlCount: 4,
    chuteCount: 5,
    goldTime: 36.0,
    silverTime: 46.0,
    waterTop: '#0d5c63',
    waterMid: '#0e7490',
    bankColor: '#1f4d3a',
    rockColor: '#4b5563',
  },
  gorge: {
    id: 'gorge',
    name: '白水峡谷',
    en: 'WHITEWATER GORGE',
    lengthM: 1600,
    seed: 207,
    baseHalfW: 205,
    currentBase: 205,
    curveAmp: 230,
    curveFreq: 0.00074,
    gateCount: 14,
    redRatio: 0.30,
    rockCount: 46,
    whirlCount: 7,
    chuteCount: 7,
    goldTime: 44.0,
    silverTime: 56.0,
    waterTop: '#0c4a6e',
    waterMid: '#0284c7',
    bankColor: '#374151',
    rockColor: '#52525b',
  },
  devil: {
    id: 'devil',
    name: '狂澜魔鬼滩',
    en: "DEVIL'S RAPIDS",
    lengthM: 2000,
    seed: 313,
    baseHalfW: 185,
    currentBase: 245,
    curveAmp: 265,
    curveFreq: 0.00086,
    gateCount: 18,
    redRatio: 0.36,
    rockCount: 68,
    whirlCount: 10,
    chuteCount: 9,
    goldTime: 52.0,
    silverTime: 66.0,
    waterTop: '#164e63',
    waterMid: '#0369a1',
    bankColor: '#3f2e26',
    rockColor: '#44403c',
  },
};

const COURSE_ORDER = ['valley', 'gorge', 'devil'];

// Deterministic PRNG for consistent fair courses
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// DOM
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const hudEl = document.getElementById('ky-hud');
const startOverlay = document.getElementById('start-overlay');
const endOverlay = document.getElementById('end-overlay');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const btnNextCourse = document.getElementById('btn-next-course');
const btnEndMenu = document.getElementById('btn-end-menu');
const btnHudMenu = document.getElementById('btn-hud-menu');

const courseChips = [...document.querySelectorAll('#course-select .vs-chip')];
const ctrlChips = [...document.querySelectorAll('#ctrl-select .vs-chip')];

const hudTimeEl = document.getElementById('hud-time');
const hudBonusEl = document.getElementById('hud-bonus');
const hudPenaltyEl = document.getElementById('hud-penalty');
const hudCourseEl = document.getElementById('hud-course');
const hudProgressEl = document.getElementById('hud-progress');
const hudSpeedEl = document.getElementById('hud-speed');
const hudGatesEl = document.getElementById('hud-gates');
const hudComboEl = document.getElementById('hud-combo');
const hudCtrlModeEl = document.getElementById('hud-ctrl-mode');
const barLeftEl = document.getElementById('bar-left');
const barRightEl = document.getElementById('bar-right');

const startLbTitle = document.getElementById('start-lb-title');
const startLbList = document.getElementById('start-lb-list');
const endLbTitle = document.getElementById('end-lb-title');
const endLbList = document.getElementById('end-lb-list');
const endKicker = document.getElementById('end-kicker');
const endTitle = document.getElementById('end-title');
const endSubtitle = document.getElementById('end-subtitle');
const endStats = document.getElementById('end-stats');

// HiDPI Canvas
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

// Leaderboard storage per course
function loadAllLeaderboards() {
  try {
    const raw = JSON.parse(localStorage.getItem(LB_KEY) || '{}');
    if (raw && typeof raw === 'object') return raw;
  } catch {}
  return {};
}

function saveRunScore(courseId, entry) {
  const all = loadAllLeaderboards();
  const list = Array.isArray(all[courseId]) ? all[courseId] : [];
  list.push(entry);
  list.sort((a, b) => a.netTime - b.netTime);
  all[courseId] = list.slice(0, 5);
  try {
    localStorage.setItem(LB_KEY, JSON.stringify(all));
  } catch {}
  renderLeaderboards(courseId);
  return all[courseId][0] === entry;
}

function renderLeaderboards(courseId) {
  const c = COURSES[courseId];
  const all = loadAllLeaderboards();
  const list = Array.isArray(all[courseId]) ? all[courseId] : [];
  const title = `🏆 ${c.name} · 计时赛排行榜`;
  startLbTitle.textContent = title;
  endLbTitle.textContent = title;

  const html = list.length
    ? list
        .map(
          (e, i) => `
          <div class="ky-lb-row">
            <span>#${i + 1} ${e.medal} · 过门 ${e.gates}/${e.totalGates} · ${e.mode}</span>
            <span class="tm">${e.netTime.toFixed(2)}s</span>
          </div>`
        )
        .join('')
    : '<div class="ky-lb-empty">暂无完赛纪录 — 划桨刷新首条成绩！</div>';
  startLbList.innerHTML = html;
  endLbList.innerHTML = html;
}

// River geometry functions
function riverCenterX(course, distPx) {
  const f = course.curveFreq;
  return (
    Math.sin(distPx * f) * course.curveAmp +
    Math.sin(distPx * f * 2.17 + 1.3) * (course.curveAmp * 0.42) +
    Math.cos(distPx * f * 0.53) * (course.curveAmp * 0.25)
  );
}

function riverSlope(course, distPx) {
  const eps = 12;
  return (riverCenterX(course, distPx + eps) - riverCenterX(course, distPx - eps)) / (2 * eps);
}

function riverHalfW(course, distPx) {
  return course.baseHalfW + Math.sin(distPx * 0.0014 + course.seed) * 32;
}

// Build course entities (gates, rocks, whirlpools, boost chutes, bank trees)
function generateCourseWorld(course) {
  const rand = mulberry32(course.seed);
  const lengthPx = course.lengthM * PX_PER_M;
  const gates = [];
  const rocks = [];
  const whirlpools = [];
  const chutes = [];
  const trees = [];

  // Slalom Gates evenly spaced from 480px to lengthPx - 420px
  const span = lengthPx - 950;
  for (let i = 0; i < course.gateCount; i++) {
    const d = 520 + (span * (i + 0.5)) / course.gateCount;
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    const isRed = i > 0 && rand() < course.redRatio;
    const gateW = isRed ? 92 : 118;
    const offsetRange = hw - gateW * 0.5 - 32;
    const off = (rand() * 2 - 1) * offsetRange * (isRed ? 0.92 : 0.65);
    gates.push({
      id: i,
      d,
      x: cx + off,
      halfW: gateW * 0.5,
      isRed,
      status: 'pending', // 'pending' | 'cleared' | 'missed'
      flash: 0,
    });
  }

  // Helper to ensure obstacle doesn't block a gate opening
  const nearGate = (x, d, pad) =>
    gates.some((g) => Math.abs(g.d - d) < 130 && Math.abs(g.x - x) < g.halfW + pad);

  // Boost chutes
  for (let i = 0; i < course.chuteCount; i++) {
    const d = 700 + rand() * (lengthPx - 1200);
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    const x = cx + (rand() * 2 - 1) * (hw * 0.55);
    chutes.push({ d, x, w: 68, h: 170 });
  }

  // Whirlpools
  for (let i = 0; i < course.whirlCount; i++) {
    const d = 800 + rand() * (lengthPx - 1300);
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    const x = cx + (rand() * 2 - 1) * (hw * 0.58);
    if (!nearGate(x, d, 70)) {
      whirlpools.push({
        d,
        x,
        r: 48 + rand() * 18,
        dir: rand() < 0.5 ? 1 : -1,
        phase: rand() * Math.PI * 2,
      });
    }
  }

  // Foaming Rocks / Boulders
  for (let i = 0; i < course.rockCount; i++) {
    const d = 380 + rand() * (lengthPx - 680);
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    const r = 18 + rand() * 22;
    const x = cx + (rand() * 2 - 1) * (hw - r - 18);
    if (nearGate(x, d, r + 30)) continue;
    if (rocks.some((o) => Math.hypot(o.x - x, o.d - d) < o.r + r + 52)) continue;
    rocks.push({
      d,
      x,
      r,
      rot: rand() * Math.PI * 2,
      sides: 6 + Math.floor(rand() * 3),
      shape: Array.from({ length: 8 }, () => 0.78 + rand() * 0.32),
    });
  }

  // Canyon Bank Pine Trees
  for (let d = -200; d < lengthPx + 600; d += 58) {
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        trees.push({
          d: d + (rand() - 0.5) * 35,
          x: cx + side * (hw + 44 + k * 58 + rand() * 42),
          r: 16 + rand() * 14,
          shade: rand(),
        });
      }
    }
  }

  return { lengthPx, gates, rocks, whirlpools, chutes, trees };
}

// Game State
const state = {
  courseId: 'valley',
  ctrlPref: 'auto', // 'auto' | 'dual' | 'single'
  phase: 'menu', // 'menu' | 'countdown' | 'racing' | 'finished'
  countdown: 3,
  world: null,
  // Boat kinematics
  boat: {
    x: 0,
    d: 0,
    vx: 0,
    vd: 0,
    heading: 0, // 0 = straight downstream, + = right, - = left
    omega: 0,
    leftAnim: 0, // 0..1 paddle dip animation
    rightAnim: 0,
    doubleAnim: 0,
    leftMeter: 0,
    rightMeter: 0,
    hitFlash: 0,
    surgeTimer: 0,
  },
  camX: 0,
  camD: 0,
  rawTime: 0,
  bonusTime: 0,
  penaltyTime: 0,
  gatesCleared: 0,
  greenCleared: 0,
  redCleared: 0,
  combo: 0,
  maxCombo: 0,
  strokeCount: 0,
  rockHits: 0,
  // Particles & UI feedback
  wake: [],
  splashes: [],
  ripples: [],
  floaters: [],
  confetti: [],
  shake: 0,
  time: 0,
  // IMU paddle stroke detectors
  imu: {
    leftArmed: true,
    rightArmed: true,
    singleArmed: true,
    lastLeftMs: 0,
    lastRightMs: 0,
    lastDoubleMs: 0,
    lastSingleMs: 0,
    lastSingleSide: 'right',
    primaryDown: false,
    singleRoll: 0,
    leftActive: false,
    rightActive: false,
  },
  // Keyboard hold repeat timers
  keyState: {
    leftDown: false,
    rightDown: false,
    doubleDown: false,
    leftCd: 0,
    rightCd: 0,
    doubleCd: 0,
  },
};

function getEffectiveCtrlMode() {
  if (state.ctrlPref !== 'auto') return state.ctrlPref;
  const bound = Object.keys(shell.roleToDevice).length;
  if (bound >= 2 || (state.imu.leftActive && state.imu.rightActive)) return 'dual';
  if (bound === 1 || state.imu.leftActive || state.imu.rightActive) return 'single';
  return 'keyboard';
}

function updateCtrlBadge() {
  const eff = getEffectiveCtrlMode();
  if (eff === 'dual') hudCtrlModeEl.textContent = '👐 双持 StickS3';
  else if (eff === 'single') hudCtrlModeEl.textContent = '☝️ 单持 StickS3';
  else hudCtrlModeEl.textContent = '⌨️ 键盘 A / D / W';
}

// VoiceStick Shell
const shell = new VoiceStickGameShell({
  title: '激流体感皮划艇',
  subtitle: 'RAPID KAYAKING',
  roles: ['leftHand', 'rightHand'],
  accent: '#14b8a6',
  controlsHint: '左桨→船头右转 · 右桨→船头左转 · 双桨→直线冲刺 | 键盘：A/← 左桨 · D/→ 右桨 · W/Space 双桨 · R 校准',
  onSample(sample, role, tracker) {
    if (shell.calibOpen) return;
    if (role === 'leftHand') state.imu.leftActive = true;
    if (role === 'rightHand') state.imu.rightActive = true;
    updateCtrlBadge();
    if (state.phase !== 'racing') return;
    handleImuPaddle(role, tracker);
  },
  onButton({ button, action }) {
    if (shell.calibOpen) return;
    if (button === 'primary') {
      state.imu.primaryDown = action === 'down';
      if (action === 'down' && (state.phase === 'menu' || state.phase === 'finished')) {
        startRace();
      }
    } else if (button === 'secondary' && action === 'down') {
      // Side button: stabilize bow & recenter orientation
      if (state.boat) state.boat.angVel *= 0.25;
      shell.recenter();
    }
  },
  onStatusChange() {
    updateCtrlBadge();
  },
});

function handleImuPaddle(role, t) {
  const now = performance.now();
  const eff = getEffectiveCtrlMode();
  const rowSignal = t.gyroMag + Math.max(0, -t.linAccel[2]) * 110;

  if (eff === 'dual') {
    if (role === 'leftHand') {
      if (rowSignal < 88) state.imu.leftArmed = true;
      if (state.imu.leftArmed && rowSignal > 145 && now - state.imu.lastLeftMs > 220) {
        state.imu.leftArmed = false;
        state.imu.lastLeftMs = now;
        const power = Math.max(0.7, Math.min(1.38, rowSignal / 220));
        if (now - state.imu.lastRightMs < 185 && now - state.imu.lastDoubleMs > 300) {
          state.imu.lastDoubleMs = now;
          applyPaddleStroke('double', Math.min(1.4, power * 1.15));
        } else {
          applyPaddleStroke('left', power);
        }
      }
    } else if (role === 'rightHand') {
      if (rowSignal < 88) state.imu.rightArmed = true;
      if (state.imu.rightArmed && rowSignal > 145 && now - state.imu.lastRightMs > 220) {
        state.imu.rightArmed = false;
        state.imu.lastRightMs = now;
        const power = Math.max(0.7, Math.min(1.38, rowSignal / 220));
        if (now - state.imu.lastLeftMs < 185 && now - state.imu.lastDoubleMs > 300) {
          state.imu.lastDoubleMs = now;
          applyPaddleStroke('double', Math.min(1.4, power * 1.15));
        } else {
          applyPaddleStroke('right', power);
        }
      }
    }
  } else {
    // Single StickS3: left/right side determined by roll < 0 vs roll > 0 + backward rowing stroke!
    state.imu.singleRoll = t.roll;
    if (rowSignal < 90) state.imu.singleArmed = true;
    if (state.imu.singleArmed && rowSignal > 148 && now - state.imu.lastSingleMs > 230) {
      state.imu.singleArmed = false;
      state.imu.lastSingleMs = now;
      const power = Math.max(0.72, Math.min(1.35, rowSignal / 225));
      if (state.imu.primaryDown) {
        applyPaddleStroke('double', power * 1.1);
      } else if (t.roll < -0.14) {
        state.imu.lastSingleSide = 'left';
        applyPaddleStroke('left', power);
      } else if (t.roll > 0.14) {
        state.imu.lastSingleSide = 'right';
        applyPaddleStroke('right', power);
      } else {
        // Near level: smoothly alternate left & right strokes so natural rowing propels straight!
        const nextSide = state.imu.lastSingleSide === 'left' ? 'right' : 'left';
        state.imu.lastSingleSide = nextSide;
        applyPaddleStroke(nextSide, power);
      }
    }
  }
}

// Authentic Kayak Stroke Physics
function applyPaddleStroke(side, power = 1.0) {
  if (state.phase !== 'racing') return;
  const b = state.boat;
  state.strokeCount++;

  const thrustBase = 128 * power;
  const yawTorque = 1.65 * power;

  if (side === 'left') {
    // Left stroke: thrusts forward + yaws bow RIGHT (+omega)
    b.vx += Math.sin(b.heading) * thrustBase;
    b.vd += Math.cos(b.heading) * thrustBase;
    b.omega += yawTorque;
    b.leftAnim = 1;
    b.leftMeter = Math.min(1, 0.55 + power * 0.45);
    spawnOarSplash(-1, power);
    sfxPaddle(0.92);
  } else if (side === 'right') {
    // Right stroke: thrusts forward + yaws bow LEFT (-omega)
    b.vx += Math.sin(b.heading) * thrustBase;
    b.vd += Math.cos(b.heading) * thrustBase;
    b.omega -= yawTorque;
    b.rightAnim = 1;
    b.rightMeter = Math.min(1, 0.55 + power * 0.45);
    spawnOarSplash(1, power);
    sfxPaddle(1.08);
  } else if (side === 'double') {
    // Simultaneous double stroke: surges straight ahead!
    const surgeThrust = thrustBase * 1.62;
    b.vx += Math.sin(b.heading) * surgeThrust;
    b.vd += Math.cos(b.heading) * surgeThrust;
    b.omega *= 0.25;
    b.leftAnim = 1;
    b.rightAnim = 1;
    b.doubleAnim = 1;
    b.leftMeter = 1;
    b.rightMeter = 1;
    b.surgeTimer = 0.35;
    spawnOarSplash(-1, power * 1.15);
    spawnOarSplash(1, power * 1.15);
    sfxDoubleSurge();
    addFloater(b.x, b.d + 36, '⚡ 双桨冲刺!', '#5eead4');
  }
}

function sfxPaddle(pitch = 1) {
  shell.sfx.noise({ duration: 0.14, filterFreq: 950 * pitch, q: 1.1, gain: 0.16 });
  shell.sfx.tone({ freq: 190 * pitch, endFreq: 90 * pitch, duration: 0.11, type: 'sine', gain: 0.09 });
}

function sfxDoubleSurge() {
  shell.sfx.splash();
  shell.sfx.tone({ freq: 330, endFreq: 660, duration: 0.16, type: 'triangle', gain: 0.13 });
}

function spawnOarSplash(sideSign, power) {
  const b = state.boat;
  const cos = Math.cos(b.heading);
  const sin = Math.sin(b.heading);
  const ox = b.x + cos * (sideSign * 30);
  const od = b.d - sin * (sideSign * 30);

  state.ripples.push({ x: ox, d: od, r: 8, maxR: 36 + power * 16, life: 1 });
  for (let i = 0; i < 8; i++) {
    const spread = (Math.random() - 0.5) * 1.4;
    const ang = b.heading + Math.PI + spread;
    const spd = 45 + Math.random() * 95 * power;
    state.splashes.push({
      x: ox + (Math.random() - 0.5) * 10,
      d: od + (Math.random() - 0.5) * 10,
      vx: Math.sin(ang) * spd,
      vd: Math.cos(ang) * spd,
      r: 2.2 + Math.random() * 3.2,
      life: 1,
    });
  }
}

function addFloater(x, d, text, color) {
  state.floaters.push({ x, d, text, color, life: 1.25 });
}

// Keyboard listeners
window.addEventListener('keydown', (e) => {
  if (shell.calibOpen) return;
  shell.sfx.ensure();

  if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
    e.preventDefault();
    if (!e.repeat) {
      state.keyState.leftDown = true;
      if (state.phase === 'racing') {
        applyPaddleStroke('left', 1.0);
        state.keyState.leftCd = 0.28;
      }
    }
  } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
    e.preventDefault();
    if (!e.repeat) {
      state.keyState.rightDown = true;
      if (state.phase === 'racing') {
        applyPaddleStroke('right', 1.0);
        state.keyState.rightCd = 0.28;
      }
    }
  } else if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) {
      state.keyState.doubleDown = true;
      if (state.phase === 'racing' && state.keyState.doubleCd <= 0) {
        applyPaddleStroke('double', 1.05);
        state.keyState.doubleCd = 0.36;
      }
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keyState.leftDown = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keyState.rightDown = false;
  if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'Space') state.keyState.doubleDown = false;
});

// UI controls
courseChips.forEach((c) => {
  c.addEventListener('click', () => {
    courseChips.forEach((x) => x.classList.remove('active'));
    c.classList.add('active');
    state.courseId = c.dataset.course;
    renderLeaderboards(state.courseId);
    shell.sfx.tone({ freq: 520, duration: 0.06, gain: 0.09 });
  });
});

ctrlChips.forEach((c) => {
  c.addEventListener('click', () => {
    ctrlChips.forEach((x) => x.classList.remove('active'));
    c.classList.add('active');
    state.ctrlPref = c.dataset.ctrl;
    updateCtrlBadge();
    shell.sfx.tone({ freq: 580, duration: 0.06, gain: 0.09 });
  });
});

btnStart.addEventListener('click', () => {
  shell.sfx.ensure();
  startRace();
});
btnReplay.addEventListener('click', () => {
  shell.sfx.ensure();
  startRace();
});
btnNextCourse.addEventListener('click', () => {
  const idx = COURSE_ORDER.indexOf(state.courseId);
  state.courseId = COURSE_ORDER[(idx + 1) % COURSE_ORDER.length];
  courseChips.forEach((c) => c.classList.toggle('active', c.dataset.course === state.courseId));
  renderLeaderboards(state.courseId);
  startRace();
});
btnEndMenu.addEventListener('click', () => openMenu());
btnHudMenu.addEventListener('click', () => openMenu());

function openMenu() {
  state.phase = 'menu';
  hudEl.hidden = true;
  endOverlay.hidden = true;
  startOverlay.hidden = false;
  renderLeaderboards(state.courseId);
}

function startRace() {
  const course = COURSES[state.courseId];
  state.world = generateCourseWorld(course);

  const startX = riverCenterX(course, 0);
  state.boat = {
    x: startX,
    d: 0,
    vx: 0,
    vd: 0,
    heading: 0,
    omega: 0,
    leftAnim: 0,
    rightAnim: 0,
    doubleAnim: 0,
    leftMeter: 0,
    rightMeter: 0,
    hitFlash: 0,
    surgeTimer: 0,
  };
  state.camX = startX;
  state.camD = 0;

  state.phase = 'countdown';
  state.countdown = 3.0;
  prevCountdownInt = 3;
  state.rawTime = 0;
  state.bonusTime = 0;
  state.penaltyTime = 0;
  state.gatesCleared = 0;
  state.greenCleared = 0;
  state.redCleared = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.strokeCount = 0;
  state.rockHits = 0;
  state.wake = [];
  state.splashes = [];
  state.ripples = [];
  state.floaters = [];
  state.confetti = [];
  state.shake = 0;

  hudCourseEl.textContent = `${course.name} · ${course.en}`;
  startOverlay.hidden = true;
  endOverlay.hidden = true;
  hudEl.hidden = false;
  updateCtrlBadge();
  shell.sfx.tone({ freq: 440, duration: 0.12, gain: 0.14 });
}

function finishRace() {
  const course = COURSES[state.courseId];
  state.phase = 'finished';

  const netTime = Math.max(5, state.rawTime - state.bonusTime + state.penaltyTime);
  let medal = '🥉 铜牌完赛';
  let medalIcon = '🥉';
  if (netTime <= course.goldTime) {
    medal = '🥇 金牌激流王者';
    medalIcon = '🥇';
  } else if (netTime <= course.silverTime) {
    medal = '🥈 银牌激流高手';
    medalIcon = '🥈';
  }

  const eff = getEffectiveCtrlMode();
  const modeLabel = eff === 'dual' ? '双持' : eff === 'single' ? '单持' : '键盘';
  const isNewRecord = saveRunScore(course.id, {
    netTime,
    gates: state.gatesCleared,
    totalGates: state.world.gates.length,
    medal: medalIcon,
    mode: modeLabel,
  });

  // Celebration confetti
  for (let i = 0; i < 65; i++) {
    state.confetti.push({
      x: W * (0.2 + Math.random() * 0.6),
      y: H * 0.28 + (Math.random() - 0.5) * 60,
      vx: (Math.random() - 0.5) * 340,
      vy: -120 - Math.random() * 240,
      color: ['#2dd4bf', '#fbbf24', '#38bdf8', '#fb7185', '#34f5a8'][i % 5],
      size: 5 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      life: 2.8,
    });
  }

  shell.sfx.fanfare();

  endKicker.textContent = isNewRecord ? '✨ NEW COURSE RECORD · 新纪录诞生!' : `${course.en} COMPLETE`;
  endTitle.textContent = medal;
  endSubtitle.textContent = `${course.name} (${course.lengthM}m) 完赛！原始用时 ${state.rawTime.toFixed(2)}s，回旋门奖励 -${state.bonusTime.toFixed(1)}s，漏门罚时 +${state.penaltyTime.toFixed(1)}s。`;

  endStats.innerHTML = `
    <div class="ky-stat-tile"><div class="ky-stat-label">最终净成绩</div><div class="ky-stat-val">${netTime.toFixed(2)}s</div></div>
    <div class="ky-stat-tile"><div class="ky-stat-label">穿越回旋门</div><div class="ky-stat-val">${state.gatesCleared}/${state.world.gates.length}</div></div>
    <div class="ky-stat-tile"><div class="ky-stat-label">最高连击</div><div class="ky-stat-val">x${state.maxCombo}</div></div>
    <div class="ky-stat-tile"><div class="ky-stat-label">总划桨次数</div><div class="ky-stat-val">${state.strokeCount}</div></div>
  `;

  endOverlay.hidden = false;
}

// Physics Update
let prevCountdownInt = 3;
function update(rawDt) {
  const dt = Math.min(0.05, rawDt);
  state.time += dt;
  state.shake = Math.max(0, state.shake - dt * 36);

  // Confetti
  for (let i = state.confetti.length - 1; i >= 0; i--) {
    const c = state.confetti[i];
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 420 * dt;
    c.rot += dt * 7;
    c.life -= dt;
    if (c.life <= 0) state.confetti.splice(i, 1);
  }

  if (!state.world) {
    // Idle water animation in menu
    state.camD += 90 * dt;
    state.camX = riverCenterX(COURSES[state.courseId], state.camD);
    return;
  }

  const course = COURSES[state.courseId];
  const b = state.boat;

  if (state.phase === 'countdown') {
    state.countdown -= dt;
    const curInt = Math.ceil(state.countdown);
    if (curInt !== prevCountdownInt && curInt > 0) {
      prevCountdownInt = curInt;
      shell.sfx.tone({ freq: 440 + (3 - curInt) * 110, duration: 0.12, gain: 0.15 });
    }
    if (state.countdown <= 0) {
      state.phase = 'racing';
      shell.sfx.tone({ freq: 880, duration: 0.25, type: 'triangle', gain: 0.2 });
      addFloater(b.x, b.d + 50, 'GO! 划桨冲刺!', '#34f5a8');
    }
  }

  // Keyboard held repeat
  if (state.phase === 'racing') {
    state.keyState.leftCd = Math.max(0, state.keyState.leftCd - dt);
    state.keyState.rightCd = Math.max(0, state.keyState.rightCd - dt);
    state.keyState.doubleCd = Math.max(0, state.keyState.doubleCd - dt);

    if (state.keyState.doubleDown && state.keyState.doubleCd <= 0) {
      applyPaddleStroke('double', 1.0);
      state.keyState.doubleCd = 0.36;
    } else {
      if (state.keyState.leftDown && state.keyState.leftCd <= 0) {
        applyPaddleStroke('left', 0.95);
        state.keyState.leftCd = 0.27;
      }
      if (state.keyState.rightDown && state.keyState.rightCd <= 0) {
        applyPaddleStroke('right', 0.95);
        state.keyState.rightCd = 0.27;
      }
    }
  }

  if (state.phase === 'racing') {
    state.rawTime += dt;

    // Gentle single-stick roll rudder trim
    if (getEffectiveCtrlMode() === 'single') {
      b.omega += state.imu.singleRoll * 0.55 * dt;
    }

    // River current pushes boat along local river tangent
    const slope = riverSlope(course, b.d);
    const tangentLen = Math.hypot(slope, 1);
    const tx = slope / tangentLen;
    const td = 1 / tangentLen;
    const curSpeed = course.currentBase;

    b.vx += (tx * curSpeed - b.vx) * dt * 0.85;
    b.vd += (td * curSpeed - b.vd) * dt * 0.65;

    // Boost Chutes
    for (const ch of state.world.chutes) {
      if (Math.abs(b.x - ch.x) < ch.w * 0.58 && Math.abs(b.d - ch.d) < ch.h * 0.5) {
        b.vd += 340 * dt;
        b.surgeTimer = Math.max(b.surgeTimer, 0.15);
      }
    }

    // Whirlpools (pull & spin!)
    for (const wp of state.world.whirlpools) {
      const dx = wp.x - b.x;
      const dd = wp.d - b.d;
      const dist = Math.hypot(dx, dd);
      if (dist < wp.r * 1.45 && dist > 1) {
        const strength = (1 - dist / (wp.r * 1.45)) * 220;
        // Swirl tangential + inward pull
        b.vx += ((dx / dist) * 0.65 - (dd / dist) * wp.dir * 0.75) * strength * dt;
        b.vd += ((dd / dist) * 0.65 + (dx / dist) * wp.dir * 0.75) * strength * dt;
        b.omega += wp.dir * strength * 0.012 * dt;
      }
    }

    // Keel hydrodynamics: align velocity slightly toward bow heading & dampen lateral slip
    const fx = Math.sin(b.heading);
    const fd = Math.cos(b.heading);
    const fwdVel = b.vx * fx + b.vd * fd;
    const latVel = b.vx * fd - b.vd * fx;

    const dampedFwd = Math.max(-40, Math.min(540, fwdVel * Math.pow(0.62, dt)));
    const dampedLat = latVel * Math.pow(0.14, dt);

    b.vx = fx * dampedFwd + fd * dampedLat;
    b.vd = fd * dampedFwd - fx * dampedLat;

    // Update heading & clamp extreme spin so river stays playable & thrilling
    b.heading += b.omega * dt;
    b.omega *= Math.pow(0.06, dt);
    // Natural river flow gently weathervanes extreme angles back downstream
    const riverAng = Math.atan2(slope, 1);
    const diff = riverAng - b.heading;
    b.heading += diff * dt * 0.42;
    b.heading = Math.max(-1.15, Math.min(1.15, b.heading));

    // Integrate position
    b.x += b.vx * dt;
    b.d += Math.max(25, b.vd) * dt;

    // Canyon Bank Collisions
    const rcx = riverCenterX(course, b.d);
    const rhw = riverHalfW(course, b.d);
    const margin = 24;
    if (b.x < rcx - rhw + margin) {
      b.x = rcx - rhw + margin;
      b.vx = Math.abs(b.vx) * 0.45 + 65;
      b.vd *= 0.82;
      b.heading = Math.max(0.1, b.heading);
      b.hitFlash = 0.6;
      state.shake = Math.max(state.shake, 7);
      shell.sfx.hit(0.45);
    } else if (b.x > rcx + rhw - margin) {
      b.x = rcx + rhw - margin;
      b.vx = -Math.abs(b.vx) * 0.45 - 65;
      b.vd *= 0.82;
      b.heading = Math.min(-0.1, b.heading);
      b.hitFlash = 0.6;
      state.shake = Math.max(state.shake, 7);
      shell.sfx.hit(0.45);
    }

    // Rock Collisions
    const boatR = 19;
    for (const rk of state.world.rocks) {
      const dx = b.x - rk.x;
      const dd = b.d - rk.d;
      const minD = rk.r + boatR;
      if (Math.abs(dd) < minD && Math.abs(dx) < minD) {
        const dist = Math.hypot(dx, dd) || 1;
        if (dist < minD) {
          const nx = dx / dist;
          const nd = dd / dist;
          b.x = rk.x + nx * minD;
          b.d = rk.d + nd * minD;
          b.vx = nx * 165;
          b.vd = Math.max(45, b.vd * 0.55 + nd * 90);
          b.omega += (nx > 0 ? 1 : -1) * 1.4;
          b.hitFlash = 1;
          state.rockHits++;
          state.combo = 0;
          state.shake = 14;
          shell.sfx.hit(0.85);
          shell.sfx.splash();
          addFloater(b.x, b.d + 25, '💥 撞礁减速!', '#fb7185');
        }
      }
    }

    // Slalom Gate Detection
    for (const g of state.world.gates) {
      if (g.status !== 'pending') {
        g.flash = Math.max(0, g.flash - dt * 2.2);
        continue;
      }
      if (b.d >= g.d) {
        if (Math.abs(b.x - g.x) <= g.halfW + 10) {
          g.status = 'cleared';
          g.flash = 1;
          state.gatesCleared++;
          state.combo++;
          state.maxCombo = Math.max(state.maxCombo, state.combo);
          if (g.isRed) {
            state.redCleared++;
            state.bonusTime += 4.0;
            shell.sfx.chime(state.combo + 4);
            addFloater(g.x, g.d + 30, '🔥 红门挑战 -4.0s!', '#fbbf24');
          } else {
            state.greenCleared++;
            state.bonusTime += 2.0;
            shell.sfx.chime(state.combo);
            addFloater(g.x, g.d + 30, '✓ 绿门通过 -2.0s', '#34f5a8');
          }
          // Speed kick on clean gate pass
          b.vd += 65;
        } else {
          g.status = 'missed';
          g.flash = 1;
          if (!g.isRed) {
            state.penaltyTime += 2.0;
            state.combo = 0;
            shell.sfx.fail();
            addFloater(g.x, g.d + 30, '✕ 漏过绿门 +2.0s', '#f87171');
          } else {
            addFloater(g.x, g.d + 30, '跳过红门', '#94a3b8');
          }
        }
      }
    }

    // Finish line check!
    if (b.d >= state.world.lengthPx) {
      finishRace();
    }

    // Wake ribbon
    const sternX = b.x - Math.sin(b.heading) * 28;
    const sternD = b.d - Math.cos(b.heading) * 28;
    state.wake.push({ x: sternX, d: sternD, life: 1, w: 12 + Math.min(18, b.vd * 0.04) });
    if (state.wake.length > 70) state.wake.shift();
  }

  // Smooth camera tracking
  const lookAheadD = b.d + 70;
  const targetCamX = b.x * 0.65 + riverCenterX(course, lookAheadD) * 0.35;
  state.camX += (targetCamX - state.camX) * Math.min(1, dt * 6.5);
  state.camD += (b.d - state.camD) * Math.min(1, dt * 12);

  // Decay boat animations & meters
  b.leftAnim = Math.max(0, b.leftAnim - dt * 3.8);
  b.rightAnim = Math.max(0, b.rightAnim - dt * 3.8);
  b.doubleAnim = Math.max(0, b.doubleAnim - dt * 2.8);
  b.leftMeter = Math.max(0, b.leftMeter - dt * 2.4);
  b.rightMeter = Math.max(0, b.rightMeter - dt * 2.4);
  b.hitFlash = Math.max(0, b.hitFlash - dt * 3.0);
  b.surgeTimer = Math.max(0, b.surgeTimer - dt);

  // Particles update
  for (let i = state.wake.length - 1; i >= 0; i--) {
    state.wake[i].life -= dt * 1.1;
    if (state.wake[i].life <= 0) state.wake.splice(i, 1);
  }
  for (let i = state.splashes.length - 1; i >= 0; i--) {
    const s = state.splashes[i];
    s.x += s.vx * dt;
    s.d += s.vd * dt;
    s.life -= dt * 2.2;
    if (s.life <= 0) state.splashes.splice(i, 1);
  }
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    const r = state.ripples[i];
    r.r += (r.maxR - r.r) * dt * 4.5;
    r.life -= dt * 1.4;
    if (r.life <= 0) state.ripples.splice(i, 1);
  }
  for (let i = state.floaters.length - 1; i >= 0; i--) {
    const f = state.floaters[i];
    f.d += 45 * dt;
    f.life -= dt;
    if (f.life <= 0) state.floaters.splice(i, 1);
  }

  // Update DOM HUD
  if (state.phase === 'racing' || state.phase === 'countdown') {
    const net = Math.max(0, state.rawTime - state.bonusTime + state.penaltyTime);
    hudTimeEl.textContent = `${net.toFixed(2)}s`;
    hudBonusEl.textContent = `奖励 -${state.bonusTime.toFixed(1)}s`;
    hudPenaltyEl.textContent = `罚时 +${state.penaltyTime.toFixed(1)}s`;
    const pct = Math.min(100, Math.max(0, (b.d / state.world.lengthPx) * 100));
    hudProgressEl.style.width = `${pct.toFixed(1)}%`;
    const kmh = Math.round(Math.hypot(b.vx, b.vd) * 0.11);
    hudSpeedEl.textContent = `${kmh}`;
    hudGatesEl.textContent = `${state.gatesCleared}/${state.world.gates.length}`;
    hudComboEl.textContent = `x${state.combo}`;
    barLeftEl.style.width = `${Math.round(b.leftMeter * 100)}%`;
    barRightEl.style.width = `${Math.round(b.rightMeter * 100)}%`;
  }
}

// World -> Screen helpers
function toScreenX(wx) {
  return W * 0.5 + (wx - state.camX);
}
function toScreenY(wd) {
  return H * 0.72 - (wd - state.camD);
}

// Rendering
function drawRiverAndCanyon(course) {
  // Base canyon rock bed
  ctx.fillStyle = course.bankColor;
  ctx.fillRect(0, 0, W, H);

  const step = 28;
  const startD = Math.floor((state.camD - H * 0.4) / step) * step;
  const endD = state.camD + H * 0.92;

  const leftPts = [];
  const rightPts = [];
  for (let d = startD; d <= endD; d += step) {
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    leftPts.push([toScreenX(cx - hw), toScreenY(d)]);
    rightPts.push([toScreenX(cx + hw), toScreenY(d)]);
  }

  // Outer canyon rocky ledge
  ctx.beginPath();
  for (let i = 0; i < leftPts.length; i++) {
    const [x, y] = leftPts[i];
    if (i === 0) ctx.moveTo(x - 24, y);
    else ctx.lineTo(x - 24, y);
  }
  for (let i = rightPts.length - 1; i >= 0; i--) {
    const [x, y] = rightPts[i];
    ctx.lineTo(x + 24, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#334155';
  ctx.fill();

  // Main Water Channel polygon
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < leftPts.length; i++) {
    const [x, y] = leftPts[i];
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = rightPts.length - 1; i >= 0; i--) {
    const [x, y] = rightPts[i];
    ctx.lineTo(x, y);
  }
  ctx.closePath();

  const waterGrad = ctx.createLinearGradient(0, 0, 0, H);
  waterGrad.addColorStop(0, course.waterMid);
  waterGrad.addColorStop(0.5, course.waterTop);
  waterGrad.addColorStop(1, '#083344');
  ctx.fillStyle = waterGrad;
  ctx.fill();

  // Clip sparkling current trails & rapids inside river!
  ctx.clip();

  // Real Kenney tiled deep water texture scrolling smoothly with river current!
  const waterTileSize = 84;
  const waterOffX = ((-state.camX) % waterTileSize + waterTileSize) % waterTileSize;
  const waterOffY = ((state.camD + state.time * course.currentBase * 0.55) % waterTileSize + waterTileSize) % waterTileSize;
  ART.fillTiled(
    ctx,
    'waterDeep',
    waterOffX - waterTileSize,
    waterOffY - waterTileSize,
    W + waterTileSize * 2,
    H + waterTileSize * 2,
    waterTileSize,
    0.34
  );

  // Animated scrolling current trails
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.20)';
  ctx.lineWidth = 2;
  const flowShift = (state.time * course.currentBase * 0.85) % 90;
  for (let d = startD - 90; d <= endD + 90; d += 90) {
    const wd = d + flowShift;
    const cx = riverCenterX(course, wd);
    const hw = riverHalfW(course, wd);
    const slope = riverSlope(course, wd);
    for (let lane = -0.7; lane <= 0.71; lane += 0.35) {
      const sx = toScreenX(cx + lane * hw + Math.sin(wd * 0.02 + lane * 4) * 14);
      const sy = toScreenY(wd);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - slope * 28, sy + 36);
      ctx.stroke();
    }
  }

  // Sparkling sunlight glints
  ctx.fillStyle = 'rgba(224, 242, 254, 0.36)';
  for (let d = startD; d <= endD; d += 72) {
    const cx = riverCenterX(course, d);
    const hw = riverHalfW(course, d);
    const gx = cx + Math.sin(d * 0.31 + state.time * 2.2) * hw * 0.72;
    const sx = toScreenX(gx);
    const sy = toScreenY(d);
    const pulse = 1.5 + Math.sin(state.time * 6 + d) * 1.4;
    if (pulse > 1.2) {
      ctx.beginPath();
      ctx.arc(sx, sy, pulse, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Boost chutes inside river
  if (state.world) {
    for (const ch of state.world.chutes) {
      const sy = toScreenY(ch.d);
      if (sy < -200 || sy > H + 200) continue;
      const sx = toScreenX(ch.x);
      ctx.save();
      ctx.translate(sx, sy);
      const g = ctx.createLinearGradient(0, ch.h / 2, 0, -ch.h / 2);
      g.addColorStop(0, 'rgba(45, 212, 191, 0.05)');
      g.addColorStop(0.5, 'rgba(56, 189, 248, 0.32)');
      g.addColorStop(1, 'rgba(52, 245, 168, 0.05)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(-ch.w / 2, -ch.h / 2, ch.w, ch.h, 24);
      ctx.fill();

      // Animated chevrons pointing downstream (up on screen)
      ctx.strokeStyle = 'rgba(204, 251, 241, 0.78)';
      ctx.lineWidth = 3;
      const anim = (state.time * 95) % 36;
      for (let k = -2; k <= 2; k++) {
        const cy = k * 36 - anim + 18;
        if (Math.abs(cy) > ch.h * 0.44) continue;
        ctx.beginPath();
        ctx.moveTo(-16, cy + 10);
        ctx.lineTo(0, cy - 6);
        ctx.lineTo(16, cy + 10);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  ctx.restore(); // end river clip

  // Foaming shoreline edges
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  leftPts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
  ctx.beginPath();
  rightPts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function drawWorldEntities(course) {
  if (!state.world) return;

  // Finish Line Banner
  const finY = toScreenY(state.world.lengthPx);
  if (finY > -120 && finY < H + 120) {
    const fcx = riverCenterX(course, state.world.lengthPx);
    const fhw = riverHalfW(course, state.world.lengthPx);
    const x1 = toScreenX(fcx - fhw);
    const x2 = toScreenX(fcx + fhw);
    const sq = 18;
    const cols = Math.ceil((x2 - x1) / sq);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < 2; r++) {
        ctx.fillStyle = (c + r) % 2 === 0 ? '#ffffff' : '#0f172a';
        ctx.fillRect(x1 + c * sq, finY - sq + r * sq, Math.min(sq, x2 - (x1 + c * sq)), sq);
      }
    }
    ctx.fillStyle = '#fef08a';
    ctx.font = '900 18px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🏁 SPRINT FINISH · 冲刺终点 🏁', (x1 + x2) / 2, finY - 26);
  }

  // Whirlpools
  for (const wp of state.world.whirlpools) {
    const sy = toScreenY(wp.d);
    if (sy < -100 || sy > H + 100) continue;
    const sx = toScreenX(wp.x);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(state.time * 2.8 * wp.dir + wp.phase);
    const rg = ctx.createRadialGradient(0, 0, 4, 0, 0, wp.r);
    rg.addColorStop(0, 'rgba(6, 24, 38, 0.85)');
    rg.addColorStop(0.55, 'rgba(14, 116, 144, 0.45)');
    rg.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, wp.r, 0, Math.PI * 2);
    ctx.fill();

    // Spiral arms
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
    ctx.lineWidth = 2.2;
    for (let arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      const baseA = (arm * Math.PI * 2) / 3;
      for (let t = 0.15; t <= 1; t += 0.08) {
        const a = baseA + t * 3.1 * wp.dir;
        const rad = t * wp.r * 0.92;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (t === 0.15) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Foaming Rocks (real Kenney painted river boulders + whitewater foam crests)
  for (let rkIdx = 0; rkIdx < state.world.rocks.length; rkIdx++) {
    const rk = state.world.rocks[rkIdx];
    const sy = toScreenY(rk.d);
    if (sy < -90 || sy > H + 90) continue;
    const sx = toScreenX(rk.x);
    ctx.save();
    ctx.translate(sx, sy);

    // Upstream whitewater foam crest (downstream is UP on screen, so upstream water hits bottom edge!)
    const foamPulse = 1 + Math.sin(state.time * 7 + rk.d) * 0.12;
    if (!ART.draw(ctx, 'splash', 0, rk.r * 0.45, rk.r * 2.8 * foamPulse, rk.r * 1.75 * foamPulse, { alpha: 0.55 })) {
      ctx.fillStyle = 'rgba(224, 242, 254, 0.58)';
      ctx.beginPath();
      ctx.ellipse(0, rk.r * 0.45, rk.r * 1.2 * foamPulse, rk.r * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Real painted Kenney boulder sprite (procedural polygon fallback ONLY while loading)
    const rockKey = `rock${rkIdx % 3}`;
    if (!ART.drawFit(ctx, rockKey, 0, 0, rk.r * 2.28, { rot: rk.rot })) {
      ctx.rotate(rk.rot);
      ctx.fillStyle = course.rockColor;
      ctx.beginPath();
      for (let i = 0; i < rk.sides; i++) {
        const a = (i * Math.PI * 2) / rk.sides;
        const rad = rk.r * rk.shape[i % rk.shape.length];
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Top highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.beginPath();
      ctx.arc(-rk.r * 0.22, -rk.r * 0.22, rk.r * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Wake ribbon & oar ripples (real Kenney whitewater foam & water ripple textures)
  for (const r of state.ripples) {
    const rx = toScreenX(r.x);
    const ry = toScreenY(r.d);
    if (!ART.draw(ctx, 'ripple', rx, ry, r.r * 2.45, r.r * 2.45, { alpha: Math.max(0, r.life * 0.65), additive: true })) {
      ctx.strokeStyle = `rgba(224, 242, 254, ${Math.max(0, r.life * 0.55)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if (state.wake.length > 2) {
    const hasSplashTex = Boolean(ART.get('splash'));
    for (let i = 1; i < state.wake.length; i++) {
      const w0 = state.wake[i - 1];
      const w1 = state.wake[i];
      if (hasSplashTex) {
        if (i % 2 === 0 || i === state.wake.length - 1) {
          const foamSz = Math.max(12, w1.w * w1.life * 3.0);
          ART.draw(ctx, 'splash', toScreenX(w1.x), toScreenY(w1.d), foamSz, foamSz, {
            rot: i * 0.9,
            alpha: Math.max(0, w1.life * 0.42),
          });
        }
      } else {
        ctx.strokeStyle = `rgba(224, 242, 254, ${Math.max(0, w1.life * 0.38)})`;
        ctx.lineWidth = w1.w * w1.life;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(toScreenX(w0.x), toScreenY(w0.d));
        ctx.lineTo(toScreenX(w1.x), toScreenY(w1.d));
        ctx.stroke();
      }
    }
  }

  // Slalom Gates (overhead cables + hanging poles)
  for (const g of state.world.gates) {
    const sy = toScreenY(g.d);
    if (sy < -80 || sy > H + 80) continue;
    const rcx = riverCenterX(course, g.d);
    const rhw = riverHalfW(course, g.d);
    const bankL = toScreenX(rcx - rhw - 12);
    const bankR = toScreenX(rcx + rhw + 12);
    const gxL = toScreenX(g.x - g.halfW);
    const gxR = toScreenX(g.x + g.halfW);

    // Overhead wire
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bankL, sy);
    ctx.lineTo(bankR, sy);
    ctx.stroke();

    // Glowing pass corridor
    const baseCol = g.isRed ? '251, 113, 133' : '52, 245, 168';
    const alpha = g.status === 'cleared' ? 0.35 : g.status === 'missed' ? 0.08 : 0.22;
    ctx.fillStyle = `rgba(${baseCol}, ${alpha})`;
    ctx.fillRect(gxL, sy - 10, gxR - gxL, 20);

    // Twin hanging poles
    for (const px of [gxL, gxR]) {
      ctx.fillStyle = g.isRed ? '#f43f5e' : '#10b981';
      ctx.beginPath();
      ctx.arc(px, sy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, sy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gate tag
    ctx.fillStyle = g.isRed ? '#fecdd3' : '#a7f3d0';
    ctx.font = '800 11px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(g.isRed ? '红门 -4s' : '绿门 -2s', (gxL + gxR) / 2, sy - 14);
  }

  // Bank Pine Trees (assembled seamlessly from real Kenney foliagePack_leaves sprites!)
  const f0 = ART.get('foliage0');
  const f1 = ART.get('foliage1');
  const f2 = ART.get('foliage2');
  const f3 = ART.get('foliage3');
  for (let tIdx = 0; tIdx < state.world.trees.length; tIdx++) {
    const t = state.world.trees[tIdx];
    const sy = toScreenY(t.d);
    if (sy < -60 || sy > H + 60) continue;
    const sx = toScreenX(t.x);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.arc(sx + 5, sy + 6, t.r * 1.05, 0, Math.PI * 2);
    ctx.fill();

    if (f0 && f1) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(t.shade * Math.PI * 2);
      const q = t.r * 1.2;
      // 4 seamlessly joined Kenney scalloped foliage quadrants form a complete top-down canopy
      ctx.drawImage(f0, -q, -q, q + 0.6, q + 0.6);
      ctx.drawImage(f1, 0, -q, q + 0.6, q + 0.6);
      ctx.save();
      ctx.rotate(Math.PI);
      ctx.drawImage(f0, -q, -q, q + 0.6, q + 0.6);
      ctx.drawImage(f1, 0, -q, q + 0.6, q + 0.6);
      ctx.restore();

      // Inner layered canopy detail using foliagePack_leaves_005 & 007 clipped cleanly to crown
      const accentLeaf = tIdx % 2 === 0 ? f2 : f3;
      if (accentLeaf) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, t.r * 0.72, 0, Math.PI * 2);
        ctx.clip();
        ctx.globalAlpha = 0.52;
        ctx.rotate(0.8 + t.shade * 2.1);
        const iq = t.r * 0.85;
        ctx.drawImage(accentLeaf, -iq, -iq, iq * 2, iq * 2);
        ctx.restore();
      }
      if (t.shade > 0.5) {
        ctx.fillStyle = 'rgba(6, 42, 24, 0.24)';
        ctx.beginPath();
        ctx.arc(0, 0, t.r * 0.96, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      ctx.fillStyle = t.shade > 0.5 ? '#14532d' : '#166534';
      ctx.beginPath();
      ctx.arc(sx, sy, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(sx - t.r * 0.25, sy - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // Whitewater oar splash spray particles (real Kenney smoke_01 particle texture)
  for (const s of state.splashes) {
    const px = toScreenX(s.x);
    const py = toScreenY(s.d);
    const sz = s.r * 6.8;
    if (!ART.draw(ctx, 'splash', px, py, sz, sz, { rot: s.x * 0.08 + s.d * 0.08, alpha: Math.max(0, s.life * 0.86), additive: true })) {
      ctx.fillStyle = '#e0f2fe';
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.beginPath();
      ctx.arc(px, py, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawKayak() {
  if (!state.world) return;
  const b = state.boat;
  const sx = toScreenX(b.x);
  const sy = toScreenY(b.d);

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(b.heading);

  // Surge aura
  if (b.surgeTimer > 0) {
    if (!ART.draw(ctx, 'ripple', 0, 0, 74, 118, { alpha: Math.min(1, b.surgeTimer * 2.1), additive: true })) {
      ctx.strokeStyle = `rgba(94, 234, 212, ${b.surgeTimer * 2})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 46, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Bow foam spray
  if (!ART.draw(ctx, 'splash', 0, -34, 48, 42, { rot: state.time * 3.5, alpha: 0.72, additive: true })) {
    ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.quadraticCurveTo(-14, -22, -16, -8);
    ctx.quadraticCurveTo(-6, -24, 0, -34);
    ctx.quadraticCurveTo(6, -24, 16, -8);
    ctx.quadraticCurveTo(14, -22, 0, -40);
    ctx.fill();
  }

  // Kayak shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(5, 8, 19, 38, 0, 0, Math.PI * 2);
  ctx.fill();

  // Real painted Kenney watercraft sprite aligned cleanly to bow heading (-Y)
  const drewBoat = ART.draw(ctx, 'watercraft', 0, 0, 172, 172, { rot: 1.064 });
  if (!drewBoat) {
    // Procedural fallback ONLY while sprite loads
    ctx.fillStyle = b.hitFlash > 0.2 ? '#fca5a5' : '#f97316';
    ctx.beginPath();
    ctx.moveTo(0, -38);
    ctx.quadraticCurveTo(16, -14, 14, 10);
    ctx.quadraticCurveTo(11, 28, 0, 36);
    ctx.quadraticCurveTo(-11, 28, -14, 10);
    ctx.quadraticCurveTo(-16, -14, 0, -38);
    ctx.closePath();
    ctx.fill();

    // Deck racing stripe
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(4, -10);
    ctx.lineTo(-4, -10);
    ctx.closePath();
    ctx.fill();

    // Cockpit opening
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, 2, 9, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (b.hitFlash > 0.15) {
    // Impact flash highlight over watercraft on rock/bank collision
    ctx.fillStyle = `rgba(252, 165, 165, ${Math.min(0.65, b.hitFlash * 0.6)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 38, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Animated Double-Bladed Paddle (gives crisp left/right/double stroke feedback!)
  const leftSweep = Math.sin(b.leftAnim * Math.PI) * 18;
  const rightSweep = Math.sin(b.rightAnim * Math.PI) * 18;
  const paddleTilt = (rightSweep - leftSweep) * 0.025;

  ctx.save();
  ctx.translate(0, -2 + (leftSweep + rightSweep) * 0.35);
  ctx.rotate(paddleTilt);
  // Shaft
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-46, 0);
  ctx.lineTo(46, 0);
  ctx.stroke();
  // Left Blade
  ctx.fillStyle = b.leftAnim > 0.1 ? '#34f5a8' : '#38bdf8';
  ctx.beginPath();
  ctx.ellipse(-48, 0, 10, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Right Blade
  ctx.fillStyle = b.rightAnim > 0.1 ? '#34f5a8' : '#38bdf8';
  ctx.beginPath();
  ctx.ellipse(48, 0, 10, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (!drewBoat) {
    // Paddler Lifejacket & Helmet (procedural fallback only)
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.ellipse(0, 3, 10, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 1, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#14b8a6';
    ctx.fillRect(-5, -4, 10, 3);
  }

  ctx.restore();
}

function drawFloatersAndOverlays() {
  // Floating world texts
  for (const f of state.floaters) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, f.life);
    ctx.font = '800 16px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(4, 18, 26, 0.85)';
    const sx = toScreenX(f.x);
    const sy = toScreenY(f.d);
    ctx.strokeText(f.text, sx, sy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, sx, sy);
    ctx.restore();
  }

  // Countdown overlay
  if (state.phase === 'countdown') {
    const num = Math.max(1, Math.ceil(state.countdown));
    const frac = state.countdown - Math.floor(state.countdown);
    const scale = 1 + frac * 0.45;
    ctx.save();
    ctx.translate(W * 0.5, H * 0.42);
    ctx.scale(scale, scale);
    ctx.font = '900 96px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(4, 21, 28, 0.85)';
    ctx.strokeText(String(num), 0, 0);
    ctx.fillStyle = '#5eead4';
    ctx.fillText(String(num), 0, 0);
    ctx.restore();
  }

  // Finish Confetti
  for (const c of state.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.globalAlpha = Math.min(1, c.life);
    ctx.fillRect(-c.size / 2, -c.size / 3, c.size, c.size * 0.66);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function render() {
  const course = COURSES[state.courseId];
  ctx.save();
  if (state.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  drawRiverAndCanyon(course);
  drawWorldEntities(course);
  drawKayak();
  ctx.restore();
  drawFloatersAndOverlays();
}

let lastT = performance.now();
function loop(now) {
  const dt = (now - lastT) / 1000;
  lastT = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

renderLeaderboards(state.courseId);
requestAnimationFrame(loop);
