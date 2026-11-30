import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';
import { CLUBS, COURSES } from './courses.js';

const sprites = new SpriteBank('../assets/').load({
  turf: 'kenney/stall/bg_green.png',
  water: 'kenney/stall/water1.png',
  leaf1: 'kenney/foliage/foliagePack_leaves_001.png',
  leaf3: 'kenney/foliage/foliagePack_leaves_003.png',
  leaf5: 'kenney/foliage/foliagePack_leaves_005.png',
  leaf7: 'kenney/foliage/foliagePack_leaves_007.png',
  ball: 'kenney/sports_equip/ball_golf.png',
  flag: 'sprites/fluent/golf_flag.png',
  spark: 'kenney/particles/spark_04.png',
});

// ---------------------------------------------------------------------------
// World Space Constants (1200 x 720 logical course viewport)
// ---------------------------------------------------------------------------
const WORLD_W = 1200;
const WORLD_H = 720;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function pointInEllipse(px, py, e) {
  const dx = px - e.x;
  const dy = py - e.y;
  const c = Math.cos(-(e.rot || 0));
  const s = Math.sin(-(e.rot || 0));
  const rx = dx * c - dy * s;
  const ry = dx * s + dy * c;
  return (rx * rx) / (e.rx * e.rx) + (ry * ry) / (e.ry * e.ry) <= 1;
}

// ---------------------------------------------------------------------------
// DOM & HiDPI Canvas
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const windCanvas = document.getElementById('wind-compass');
const windCtx = windCanvas.getContext('2d');
const elevCanvas = document.getElementById('elev-mini');
const elevCtx = elevCanvas.getContext('2d');

const hudHole = document.getElementById('hud-hole');
const hudEnv = document.getElementById('hud-env');
const hudControls = document.getElementById('hud-controls');
const hudHoleNum = document.getElementById('hud-hole-num');
const hudHoleName = document.getElementById('hud-hole-name');
const hudPar = document.getElementById('hud-par');
const hudStroke = document.getElementById('hud-stroke');
const hudDist = document.getElementById('hud-dist');
const hudTotal = document.getElementById('hud-total');
const hudWind = document.getElementById('hud-wind');
const hudLie = document.getElementById('hud-lie');
const hudElev = document.getElementById('hud-elev');

const powerFill = document.getElementById('power-fill');
const powerVal = document.getElementById('power-val');
const curveDot = document.getElementById('curve-dot');
const curveVal = document.getElementById('curve-val');

const overlayStart = document.getElementById('overlay-start');
const overlayEnd = document.getElementById('overlay-end');
const overlayScorecard = document.getElementById('overlay-scorecard');
const scorecardTable = document.getElementById('scorecard-table');
const endScorecardTable = document.getElementById('end-scorecard-table');
const endBadge = document.getElementById('end-badge');
const endTitle = document.getElementById('end-title');
const endSub = document.getElementById('end-sub');

const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const btnScorecard = document.getElementById('btn-scorecard');
const btnCloseScorecard = document.getElementById('btn-close-scorecard');
const clubButtons = Array.from(document.querySelectorAll('#club-bar .gf-club'));

let W = window.innerWidth;
let H = window.innerHeight;
let DPR = Math.min(window.devicePixelRatio || 1, 2);

// Viewport transform mapping 1200x720 world cleanly inside canvas
const view = { scale: 1, offX: 0, offY: 0 };

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(W * DPR);
  canvas.height = Math.floor(H * DPR);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  const availW = W - 24;
  const availH = H - 150;
  view.scale = Math.min(availW / WORLD_W, availH / WORLD_H);
  view.offX = (W - WORLD_W * view.scale) * 0.5;
  view.offY = 58 + (availH - WORLD_H * view.scale) * 0.5;
}
window.addEventListener('resize', resize);
resize();

function screenToWorld(sx, sy) {
  return {
    x: (sx - view.offX) / view.scale,
    y: (sy - view.offY) / view.scale,
  };
}

// ---------------------------------------------------------------------------
// Game State
// ---------------------------------------------------------------------------
const state = {
  phase: 'menu', // 'menu' | 'aim' | 'charging' | 'flight' | 'hole_done' | 'ended'
  holeIndex: 0,
  scores: Array(COURSES.length).fill(null),
  strokes: 0,
  clubIndex: 0,
  aimAngle: 0,
  wind: { speed: 3.0, angle: 0 },
  yardsPerUnit: 0.25,

  // Ball physics
  ball: {
    x: 200,
    y: 400,
    z: 0, // height above ground in world units
    vx: 0,
    vy: 0,
    vz: 0,
    curveAccel: 0, // Draw (-) / Fade (+) lateral curve during flight
    lastSafeX: 200,
    lastSafeY: 400,
    lie: 'tee', // 'tee' | 'fairway' | 'green' | 'rough' | 'bunker' | 'water'
    trail: [],
    bounces: 0,
    inCup: false,
    spin: 0,
  },

  // Shot Power & Curve state
  power: 0, // 0..1
  powerDir: 1,
  curve: 0, // -1 (Draw left) .. +1 (Fade right)
  spaceCharging: false,
  mouseCharging: false,

  // IMU Swing State Machine
  imuActive: false,
  imuSecondaryHeld: false,
  imuSwingPhase: 'idle', // 'idle' | 'backswing' | 'downswing'
  imuBackswingAt: 0,
  imuPeakGyro: 0,
  imuPeakRoll: 0,
  imuPeakEndAt: 0,
  imuCooldownUntil: 0,

  // Visual polish
  particles: [],
  ripples: [],
  popups: [],
  holePauseTimer: 0,
  shake: 0,
  keysDown: new Set(),
};

function currentHole() {
  return COURSES[state.holeIndex];
}

function currentClub() {
  return CLUBS[state.clubIndex];
}

// ---------------------------------------------------------------------------
// Surface Detection
// ---------------------------------------------------------------------------
function getSurfaceAt(x, y, hole = currentHole()) {
  if (pointInEllipse(x, y, hole.green)) return 'green';
  for (const wz of hole.waterZones) {
    if (pointInEllipse(x, y, wz)) return 'water';
  }
  for (const b of hole.bunkers) {
    if (pointInEllipse(x, y, b)) return 'bunker';
  }
  for (const fw of hole.fairways) {
    if (pointInEllipse(x, y, fw)) return 'fairway';
  }
  for (const isl of hole.islands) {
    if (pointInEllipse(x, y, isl)) return 'rough';
  }
  return 'water';
}

function distToCupYards() {
  const hole = currentHole();
  const d = Math.hypot(hole.cup.x - state.ball.x, hole.cup.y - state.ball.y);
  return Math.max(1, Math.round(d * state.yardsPerUnit));
}

function autoSuggestClub() {
  const lie = state.ball.lie;
  const distY = distToCupYards();
  if (lie === 'green' || distY <= 26) {
    selectClub(3); // Putter
  } else if (lie === 'bunker' || distY <= 88) {
    selectClub(2); // Wedge
  } else if (distY <= 172) {
    selectClub(1); // 7-Iron
  } else {
    selectClub(0); // Driver
  }
}

function selectClub(idx) {
  state.clubIndex = ((idx % CLUBS.length) + CLUBS.length) % CLUBS.length;
  clubButtons.forEach((btn, i) => btn.classList.toggle('active', i === state.clubIndex));
}

// ---------------------------------------------------------------------------
// VoiceStick GameShell Integration
// ---------------------------------------------------------------------------
const shell = new VoiceStickGameShell({
  title: '海滨体感高尔夫',
  subtitle: 'COASTAL GOLF 9-HOLE',
  roles: ['racket'],
  accent: '#4ade80',
  controlsHint: 'StickS3 语音键换杆 · 倾角/侧键瞄准 · 后拉前挥击球 | 键盘 A/D 瞄准 · C 换杆 · Q/E 曲球 · 按住松开 Space 挥杆',
  onSample: (_sample, _role, tracker) => {
    if (shell.calibOpen) return;
    state.imuActive = true;
    if (state.phase !== 'aim') return;

    const now = performance.now();
    const club = currentClub();
    const gMag = tracker.gyroMag;
    const [gx, gy] = tracker.gyro;

    // Aim with wrist roll (faster when holding secondary button; subtle deadzone otherwise)
    if (state.imuSwingPhase === 'idle' && gMag < 95) {
      const dead = state.imuSecondaryHeld ? 0.08 : 0.22;
      if (Math.abs(tracker.roll) > dead) {
        const rate = state.imuSecondaryHeld ? 0.022 : 0.0085;
        state.aimAngle += (tracker.roll - Math.sign(tracker.roll) * dead) * rate;
      }
      // Show live anticipated wrist curve on curve meter
      if (!club.isPutter) {
        state.curve = clamp(tracker.roll * 0.9, -1, 1);
      } else {
        state.curve = 0;
      }
    }

    if (now < state.imuCooldownUntil) return;

    // Putter: low-speed smooth pendulum swing vs Full Clubs: backswing + explosive forward swing
    const backThresh = club.isPutter ? 55 : 130;
    const forwardThresh = club.isPutter ? 95 : 265;
    const swingAxis = gx + gy * 0.55;

    if (state.imuSwingPhase === 'idle') {
      if (gMag > backThresh && (swingAxis < -backThresh * 0.55 || gMag > backThresh * 1.15)) {
        state.imuSwingPhase = 'backswing';
        state.imuBackswingAt = now;
        state.power = 0.14;
      }
    } else if (state.imuSwingPhase === 'backswing') {
      // Show live backswing loading
      state.power = clamp(state.power + (gMag / (club.isPutter ? 420 : 900)) * 0.06, 0.15, 0.85);
      if (now - state.imuBackswingAt > 1800) {
        state.imuSwingPhase = 'idle';
        state.power = 0;
      } else if (now - state.imuBackswingAt > 110 && gMag > forwardThresh) {
        state.imuSwingPhase = 'downswing';
        state.imuPeakGyro = gMag;
        state.imuPeakRoll = tracker.roll;
        state.imuPeakEndAt = now + 58;
      }
    } else if (state.imuSwingPhase === 'downswing') {
      if (gMag > state.imuPeakGyro) {
        state.imuPeakGyro = gMag;
        state.imuPeakRoll = tracker.roll;
      }
      if (now >= state.imuPeakEndAt || gMag < state.imuPeakGyro * 0.65) {
        const pwr = club.isPutter
          ? clamp((state.imuPeakGyro - 70) / 310, 0.12, 1.0)
          : clamp((state.imuPeakGyro - 200) / 680, 0.22, 1.0);
        const impactCurve = club.isPutter ? 0 : clamp(state.imuPeakRoll * 1.15, -1, 1);
        state.imuSwingPhase = 'idle';
        state.imuCooldownUntil = now + 700;
        state.power = pwr;
        state.curve = impactCurve;
        launchGolfShot(pwr, impactCurve);
      }
    }
  },
  onButton: ({ button, action }) => {
    if (button === 'primary' && action === 'down') {
      if (state.phase === 'menu' || state.phase === 'ended') {
        startTournament();
      } else if (state.phase === 'aim') {
        selectClub(state.clubIndex + 1);
        shell.sfx.tone({ freq: 520 + state.clubIndex * 90, duration: 0.06, gain: 0.1 });
        updateHud();
      }
    } else if (button === 'secondary') {
      state.imuSecondaryHeld = action === 'down';
    }
  },
  onRecenter: () => {
    const hole = currentHole();
    state.aimAngle = Math.atan2(hole.cup.y - state.ball.y, hole.cup.x - state.ball.x);
  },
});

// ---------------------------------------------------------------------------
// Hole Setup & Tournament Lifecycle
// ---------------------------------------------------------------------------
function startTournament() {
  shell.sfx.ensure();
  shell.sfx.chime(2);
  state.scores = Array(COURSES.length).fill(null);
  state.holeIndex = 0;

  overlayStart.hidden = true;
  overlayEnd.hidden = true;
  overlayScorecard.hidden = true;
  hudHole.hidden = false;
  hudEnv.hidden = false;
  hudControls.hidden = false;

  loadHole(0);
}

function loadHole(idx) {
  state.holeIndex = idx;
  const hole = currentHole();
  const teeToCup = Math.hypot(hole.cup.x - hole.tee.x, hole.cup.y - hole.tee.y);
  state.yardsPerUnit = hole.yards / Math.max(100, teeToCup);

  // Add slight lively breeze variation
  state.wind = {
    speed: Number((hole.windBase.speed * (0.85 + Math.random() * 0.3)).toFixed(1)),
    angle: hole.windBase.angle + (Math.random() - 0.5) * 0.35,
  };

  state.strokes = 0;
  state.phase = 'aim';
  state.power = 0;
  state.powerDir = 1;
  state.curve = 0;
  state.imuSwingPhase = 'idle';
  state.particles = [];
  state.ripples = [];

  state.ball = {
    x: hole.tee.x,
    y: hole.tee.y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    curveAccel: 0,
    lastSafeX: hole.tee.x,
    lastSafeY: hole.tee.y,
    lie: 'tee',
    trail: [],
    bounces: 0,
    inCup: false,
    spin: 0,
  };

  state.aimAngle = Math.atan2(hole.cup.y - hole.tee.y, hole.cup.x - hole.tee.x);
  autoSuggestClub();
  addPopup(`第 ${hole.num} 洞 · ${hole.name} (Par ${hole.par})`, W * 0.5, H * 0.28, '#86efac', 26);
  updateHud();
  drawMiniEnvWidgets();
}

function completeHole() {
  const hole = currentHole();
  state.scores[state.holeIndex] = state.strokes;
  state.phase = 'hole_done';
  state.holePauseTimer = 2.0;

  const diff = state.strokes - hole.par;
  let callout = '⛳ 标准杆 PAR';
  let color = '#86efac';
  if (state.strokes === 1) {
    callout = '✨ 一杆进洞 HOLE IN ONE!!';
    color = '#fde047';
    shell.sfx.fanfare();
    spawnSpray(hole.cup.x, hole.cup.y, '#fde047', 28, true);
  } else if (diff <= -2) {
    callout = '🦅 老鹰球 EAGLE!';
    color = '#fde047';
    shell.sfx.fanfare();
    spawnSpray(hole.cup.x, hole.cup.y, '#fde047', 24, true);
  } else if (diff === -1) {
    callout = '🐦 小鸟球 BIRDIE! -1';
    color = '#4ade80';
    shell.sfx.chime(7);
    spawnSpray(hole.cup.x, hole.cup.y, '#86efac', 20, true);
  } else if (diff === 0) {
    callout = '⛳ 保帕 PAR';
    color = '#7dd3fc';
    shell.sfx.chime(4);
    spawnSpray(hole.cup.x, hole.cup.y, '#7dd3fc', 12, true);
  } else if (diff === 1) {
    callout = '柏忌 BOGEY +1';
    color = '#fbbf24';
    shell.sfx.tone({ freq: 380, duration: 0.18, gain: 0.14 });
  } else {
    callout = `+${diff} 进洞`;
    color = '#fb7185';
    shell.sfx.tone({ freq: 300, duration: 0.18, gain: 0.14 });
  }

  addPopup(callout, W * 0.5, H * 0.34, color, 34);
  updateHud();
}

function finishTournament() {
  state.phase = 'ended';
  hudHole.hidden = true;
  hudEnv.hidden = true;
  hudControls.hidden = true;
  overlayScorecard.hidden = true;
  overlayEnd.hidden = false;

  const totalPar = COURSES.reduce((s, h) => s + h.par, 0);
  const totalScore = state.scores.reduce((s, v) => s + (v || 0), 0);
  const rel = totalScore - totalPar;
  const relStr = rel === 0 ? 'E (平标准杆)' : rel > 0 ? `+${rel}` : `${rel}`;

  let badge = '⛳ 海岸球手';
  if (rel <= -4) badge = '👑 海滨巡回赛大师';
  else if (rel <= 0) badge = '🏆 单差点高手';
  else if (rel <= 6) badge = '🌴 精英业余球手';

  endBadge.textContent = badge;
  endTitle.textContent = `9 洞完赛 · ${relStr}`;
  endSub.textContent = `总杆数 ${totalScore} 杆（标准杆 ${totalPar} 杆）`;
  renderScorecardHtml(endScorecardTable);
  shell.sfx.fanfare();
}

function renderScorecardHtml(container) {
  const totalPar = COURSES.reduce((s, h) => s + h.par, 0);
  const playedTotal = state.scores.reduce((s, v) => s + (v || 0), 0);
  let html = '<table class="gf-score-table"><thead><tr><th>球洞</th>';
  for (const h of COURSES) html += `<th>${h.num}</th>`;
  html += '<th>合计</th></tr></thead><tbody>';

  html += '<tr><td>标准杆</td>';
  for (const h of COURSES) html += `<td>${h.par}</td>`;
  html += `<td><strong>${totalPar}</strong></td></tr>`;

  html += '<tr><td>杆数</td>';
  COURSES.forEach((h, i) => {
    const s = state.scores[i];
    if (s == null) {
      html += '<td>-</td>';
    } else {
      const d = s - h.par;
      const cls = d <= -2 ? 'gf-score-eagle' : d === -1 ? 'gf-score-birdie' : d >= 1 ? 'gf-score-bogey' : '';
      html += `<td class="${cls}">${s}</td>`;
    }
  });
  html += `<td><strong>${playedTotal || '-'}</strong></td></tr></tbody></table>`;
  container.innerHTML = html;
}

// ---------------------------------------------------------------------------
// Shot Launch & Ball Physics
// ---------------------------------------------------------------------------
function launchGolfShot(power, curve) {
  if (state.phase !== 'aim' && state.phase !== 'charging') return;
  const club = currentClub();
  const b = state.ball;

  state.strokes++;
  state.phase = 'flight';
  b.lastSafeX = b.x;
  b.lastSafeY = b.y;
  b.trail = [{ x: b.x, y: b.y, z: 0 }];
  b.bounces = 0;

  // Lie penalties (rough reduces power 15%, sand bunker reduces 32% except wedge!)
  let lieMul = 1.0;
  if (b.lie === 'rough' && !club.isPutter) lieMul = 0.85;
  if (b.lie === 'bunker') {
    lieMul = club.id === 'wedge' ? 0.88 : 0.64;
    spawnSpray(b.x, b.y, '#fde68a', 18);
  } else {
    spawnSpray(b.x, b.y, '#86efac', 10);
  }

  const targetYards = club.maxYards * clamp(power, 0.08, 1.0) * lieMul;
  const targetUnits = targetYards / state.yardsPerUnit;

  if (club.isPutter) {
    // Ground roll velocity solved for friction drag
    const speed = Math.sqrt(Math.max(20, targetUnits * 2 * 135));
    b.vx = Math.cos(state.aimAngle) * speed;
    b.vy = Math.sin(state.aimAngle) * speed;
    b.vz = 0;
    b.z = 0;
    b.curveAccel = 0;
    shell.sfx.tone({ freq: 290, endFreq: 160, duration: 0.06, type: 'triangle', gain: 0.2 });
  } else {
    // 3D parabolic flight + carry/roll split
    const carryUnits = targetUnits * (0.68 + club.loft * 0.24);
    const flightTime = clamp(1.15 + (carryUnits / 420) * 1.55 + club.loft * 0.45, 0.85, 3.1);
    const gravityZ = 340;
    const hSpeed = carryUnits / flightTime;

    b.vx = Math.cos(state.aimAngle) * hSpeed;
    b.vy = Math.sin(state.aimAngle) * hSpeed;
    b.vz = 0.5 * gravityZ * flightTime;
    b.z = 1;
    // Lateral Draw / Fade curve acceleration (perpendicular to aim direction)
    b.curveAccel = curve * club.curveMul * 78 * clamp(power, 0.3, 1);

    shell.sfx.hit(clamp(power, 0.4, 1.0));
    if (club.id === 'driver' && power > 0.75) {
      shell.sfx.tone({ freq: 920, endFreq: 420, duration: 0.09, type: 'triangle', gain: 0.16 });
      state.shake = Math.max(state.shake, 7);
    }

    if (Math.abs(curve) > 0.25) {
      const label = curve < 0 ? '↙ 左曲 DRAW' : '↘ 右曲 FADE';
      addPopup(label, W * 0.5, H * 0.24, curve < 0 ? '#38bdf8' : '#fb923c', 22);
    }
  }

  updateHud();
}

function spawnSpray(wx, wy, color, count = 14, isSpark = false) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = isSpark ? (35 + Math.random() * 145) : (28 + Math.random() * 115);
    const maxLife = isSpark ? (0.65 + Math.random() * 0.45) : 0.7;
    state.particles.push({
      x: wx,
      y: wy,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      r: isSpark ? (7 + Math.random() * 11) : (2 + Math.random() * 3.5),
      color,
      life: isSpark ? maxLife : (0.38 + Math.random() * 0.32),
      maxLife,
      isSpark,
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 6,
    });
  }
}

function addPopup(text, x, y, color = '#fff', size = 24) {
  state.popups.push({ text, x, y, color, size, life: 1.4, maxLife: 1.4 });
}

function handleWaterHazard() {
  const b = state.ball;
  shell.sfx.splash();
  spawnSpray(b.x, b.y, '#7dd3fc', 24);
  state.ripples.push({ x: b.x, y: b.y, r: 4, maxR: 46, life: 0.7, maxLife: 0.7, color: '#bae6fd' });
  state.strokes++; // +1 water penalty
  addPopup('🌊 落水罚杆 +1 · 回到原位', W * 0.5, H * 0.32, '#38bdf8', 26);

  b.x = b.lastSafeX;
  b.y = b.lastSafeY;
  b.z = 0;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.lie = getSurfaceAt(b.x, b.y);
  state.phase = 'aim';
  state.power = 0;
  state.aimAngle = Math.atan2(currentHole().cup.y - b.y, currentHole().cup.x - b.x);
  autoSuggestClub();
  updateHud();
}

// ---------------------------------------------------------------------------
// UI & Keyboard / Mouse Controls
// ---------------------------------------------------------------------------
btnStart.addEventListener('click', () => startTournament());
btnReplay.addEventListener('click', () => startTournament());
btnScorecard.addEventListener('click', () => {
  renderScorecardHtml(scorecardTable);
  overlayScorecard.hidden = false;
});
btnCloseScorecard.addEventListener('click', () => {
  overlayScorecard.hidden = true;
});

clubButtons.forEach((btn, i) => {
  btn.addEventListener('click', () => {
    if (state.phase !== 'aim') return;
    selectClub(i);
    shell.sfx.tone({ freq: 520 + i * 90, duration: 0.06, gain: 0.1 });
    updateHud();
  });
});

canvas.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'aim') return;
  shell.sfx.ensure();
  // Clicking directly on the course points the aim line toward cursor,
  // holding down charges the swing power smoothly!
  const wp = screenToWorld(e.clientX, e.clientY);
  const d = Math.hypot(wp.x - state.ball.x, wp.y - state.ball.y);
  if (d > 14) {
    state.aimAngle = Math.atan2(wp.y - state.ball.y, wp.x - state.ball.x);
  }
  state.mouseCharging = true;
  state.phase = 'charging';
  state.power = 0.05;
  state.powerDir = 1;
});

window.addEventListener('pointerup', () => {
  if (state.mouseCharging && state.phase === 'charging') {
    state.mouseCharging = false;
    launchGolfShot(state.power, currentClub().isPutter ? 0 : state.curve);
  }
});

window.addEventListener('keydown', (e) => {
  state.keysDown.add(e.code);
  if (e.repeat) return;

  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'menu' || state.phase === 'ended') {
      startTournament();
    } else if (state.phase === 'aim') {
      shell.sfx.ensure();
      state.spaceCharging = true;
      state.phase = 'charging';
      state.power = 0.05;
      state.powerDir = 1;
    }
  } else if (e.code === 'KeyC' && state.phase === 'aim') {
    selectClub(state.clubIndex + 1);
    shell.sfx.tone({ freq: 520 + state.clubIndex * 90, duration: 0.06, gain: 0.1 });
    updateHud();
  } else if (e.code === 'Tab' && state.phase !== 'menu' && state.phase !== 'ended') {
    e.preventDefault();
    if (overlayScorecard.hidden) {
      renderScorecardHtml(scorecardTable);
      overlayScorecard.hidden = false;
    } else {
      overlayScorecard.hidden = true;
    }
  }
});

window.addEventListener('keyup', (e) => {
  state.keysDown.delete(e.code);
  if (e.code === 'Space' && state.spaceCharging && state.phase === 'charging') {
    state.spaceCharging = false;
    launchGolfShot(state.power, currentClub().isPutter ? 0 : state.curve);
  }
});

// ---------------------------------------------------------------------------
// HUD & Mini Wind/Elevation Widgets
// ---------------------------------------------------------------------------
function updateHud() {
  const hole = currentHole();
  hudHoleNum.textContent = `HOLE ${hole.num}/9`;
  hudHoleName.textContent = hole.name;
  hudPar.textContent = String(hole.par);
  hudStroke.textContent = String(state.strokes + (state.phase === 'aim' || state.phase === 'charging' ? 1 : 0));
  hudDist.textContent = `${distToCupYards()} yd`;

  // Cumulative relative-to-par score
  let doneStrokes = 0;
  let donePar = 0;
  state.scores.forEach((s, i) => {
    if (s != null) {
      doneStrokes += s;
      donePar += COURSES[i].par;
    }
  });
  const rel = doneStrokes - donePar;
  hudTotal.textContent = rel === 0 ? 'E' : rel > 0 ? `+${rel}` : `${rel}`;

  hudWind.textContent = `${state.wind.speed.toFixed(1)} m/s`;
  const lieMap = {
    tee: '开球台 TEE',
    fairway: '球道 FAIRWAY',
    green: '果岭 GREEN',
    rough: '长草 ROUGH',
    bunker: '沙坑 BUNKER',
    water: '水域 WATER',
  };
  hudLie.textContent = lieMap[state.ball.lie] || '球道';

  const elevDiff = hole.elevation[hole.elevation.length - 1] - hole.elevation[0];
  hudElev.textContent = `${elevDiff >= 0 ? '+' : ''}${elevDiff}m`;

  powerFill.style.width = `${Math.round(clamp(state.power, 0, 1) * 100)}%`;
  powerVal.textContent = `${Math.round(clamp(state.power, 0, 1) * 100)}%`;

  const cPct = clamp(50 + state.curve * 46, 6, 94);
  curveDot.style.left = `${cPct.toFixed(1)}%`;
  if (Math.abs(state.curve) < 0.14) curveVal.textContent = '直球';
  else if (state.curve < 0) curveVal.textContent = `左曲 ${Math.round(-state.curve * 100)}%`;
  else curveVal.textContent = `右曲 ${Math.round(state.curve * 100)}%`;
}

function drawMiniEnvWidgets() {
  // Wind Compass
  windCtx.clearRect(0, 0, 52, 52);
  windCtx.save();
  windCtx.translate(26, 26);
  windCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  windCtx.lineWidth = 1.5;
  windCtx.beginPath();
  windCtx.arc(0, 0, 21, 0, Math.PI * 2);
  windCtx.stroke();

  windCtx.rotate(state.wind.angle);
  windCtx.strokeStyle = '#38bdf8';
  windCtx.fillStyle = '#38bdf8';
  windCtx.lineWidth = 2.5;
  windCtx.beginPath();
  windCtx.moveTo(-13, 0);
  windCtx.lineTo(11, 0);
  windCtx.stroke();
  windCtx.beginPath();
  windCtx.moveTo(15, 0);
  windCtx.lineTo(6, -5);
  windCtx.lineTo(6, 5);
  windCtx.closePath();
  windCtx.fill();
  windCtx.restore();

  // Mini Elevation Profile
  const hole = currentHole();
  elevCtx.clearRect(0, 0, 128, 34);
  const pts = hole.elevation;
  const maxE = Math.max(10, ...pts);
  elevCtx.beginPath();
  elevCtx.moveTo(4, 30);
  pts.forEach((e, i) => {
    const x = 4 + (i / (pts.length - 1)) * 120;
    const y = 28 - (e / maxE) * 22;
    elevCtx.lineTo(x, y);
  });
  elevCtx.lineTo(124, 30);
  elevCtx.closePath();
  elevCtx.fillStyle = 'rgba(74, 222, 128, 0.3)';
  elevCtx.fill();
  elevCtx.strokeStyle = '#4ade80';
  elevCtx.lineWidth = 2;
  elevCtx.stroke();
}

// ---------------------------------------------------------------------------
// Main Update & Physics Loop
// ---------------------------------------------------------------------------
let lastTime = performance.now();

function step(now) {
  requestAnimationFrame(step);
  const dt = Math.min(0.04, (now - lastTime) / 1000);
  lastTime = now;

  if (state.phase === 'aim') {
    const aimRate = 1.45;
    if (state.keysDown.has('KeyA') || state.keysDown.has('ArrowLeft')) state.aimAngle -= aimRate * dt;
    if (state.keysDown.has('KeyD') || state.keysDown.has('ArrowRight')) state.aimAngle += aimRate * dt;

    if (!currentClub().isPutter) {
      if (state.keysDown.has('KeyQ')) state.curve = clamp(state.curve - 1.5 * dt, -1, 1);
      if (state.keysDown.has('KeyE')) state.curve = clamp(state.curve + 1.5 * dt, -1, 1);
    } else {
      state.curve = 0;
    }
    updateHud();
  } else if (state.phase === 'charging') {
    const rate = currentClub().isPutter ? 0.85 : 1.15;
    state.power += state.powerDir * rate * dt;
    if (state.power >= 1) {
      state.power = 1;
      state.powerDir = -1;
    } else if (state.power <= 0.06) {
      state.power = 0.06;
      state.powerDir = 1;
    }
    updateHud();
  } else if (state.phase === 'flight') {
    stepBallFlight(dt);
  } else if (state.phase === 'hole_done') {
    state.holePauseTimer -= dt;
    if (state.holePauseTimer <= 0) {
      if (state.holeIndex + 1 < COURSES.length) {
        loadHole(state.holeIndex + 1);
      } else {
        finishTournament();
      }
    }
  }

  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.94;
    p.vy *= 0.94;
    if (p.spin) p.rot = (p.rot || 0) + p.spin * dt;
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);

  for (const r of state.ripples) {
    r.life -= dt;
    r.r = r.maxR * (1 - r.life / r.maxLife);
  }
  state.ripples = state.ripples.filter((r) => r.life > 0);

  for (const pop of state.popups) {
    pop.y -= 28 * dt;
    pop.life -= dt;
  }
  state.popups = state.popups.filter((pop) => pop.life > 0);

  state.shake = Math.max(0, state.shake - dt * 32);
  render(now * 0.001);
}

function stepBallFlight(dt) {
  const hole = currentHole();
  const club = currentClub();
  const b = state.ball;

  const prevZ = b.z;
  const gravityZ = 340;

  if (b.z > 0 || b.vz > 0) {
    // Airborne: apply wind & Draw/Fade curve!
    const windAx = Math.cos(state.wind.angle) * state.wind.speed * 5.2 * club.windMul;
    const windAy = Math.sin(state.wind.angle) * state.wind.speed * 5.2 * club.windMul;

    const speedH = Math.hypot(b.vx, b.vy) || 1;
    const perpX = -b.vy / speedH;
    const perpY = b.vx / speedH;

    b.vx += (windAx + perpX * b.curveAccel) * dt;
    b.vy += (windAy + perpY * b.curveAccel) * dt;
    b.vz -= gravityZ * dt;

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.spin += Math.hypot(b.vx, b.vy) * dt * 0.045;

    // Low-altitude tree deflection
    if (b.z < 58) {
      for (const tree of hole.trees) {
        const dx = b.x - tree.x;
        const dy = b.y - tree.y;
        const d = Math.hypot(dx, dy);
        if (d < tree.r + 5) {
          const nx = dx / (d || 1);
          const ny = dy / (d || 1);
          b.x = tree.x + nx * (tree.r + 6);
          b.y = tree.y + ny * (tree.r + 6);
          b.vx = nx * speedH * 0.35;
          b.vy = ny * speedH * 0.35;
          b.vz *= 0.4;
          spawnSpray(b.x, b.y, '#22c55e', 14);
          shell.sfx.hit(0.45);
          break;
        }
      }
    }

    // Touchdown bounce
    if (prevZ >= 0 && b.z <= 0) {
      b.z = 0;
      const surface = getSurfaceAt(b.x, b.y, hole);
      if (surface === 'water') {
        handleWaterHazard();
        return;
      }

      b.bounces++;
      if (surface === 'bunker') {
        // Sand absorbs bounce heavily
        b.vz = 0;
        b.vx *= 0.22;
        b.vy *= 0.22;
        spawnSpray(b.x, b.y, '#fde68a', 18);
        shell.sfx.noise({ duration: 0.14, filterFreq: 900, gain: 0.18 });
      } else {
        const bounceRest = surface === 'green' ? 0.34 : surface === 'rough' ? 0.26 : 0.42;
        const fwdKeep = surface === 'green' ? (club.id === 'wedge' ? 0.42 : 0.62) : surface === 'rough' ? 0.48 : 0.72;
        if (Math.abs(b.vz) > 48 && b.bounces < 3) {
          b.vz = -b.vz * bounceRest;
          b.vx *= fwdKeep;
          b.vy *= fwdKeep;
          b.curveAccel *= 0.35;
          shell.sfx.tone({ freq: 240, endFreq: 120, duration: 0.05, gain: 0.12 });
          state.ripples.push({ x: b.x, y: b.y, r: 2, maxR: 16, life: 0.3, maxLife: 0.3, color: '#bbf7d0' });
        } else {
          b.vz = 0;
          b.vx *= fwdKeep;
          b.vy *= fwdKeep;
        }
      }
    }
  } else {
    // Ground roll physics
    const surface = getSurfaceAt(b.x, b.y, hole);
    if (surface === 'water') {
      handleWaterHazard();
      return;
    }

    // Green slope gently bends rolling putts & approaches!
    if (surface === 'green') {
      b.vx += hole.green.slopeX * 360 * dt;
      b.vy += hole.green.slopeY * 360 * dt;
    }

    const dragPerSec =
      surface === 'bunker' ? 5.6 :
      surface === 'rough' ? 3.2 :
      surface === 'green' ? 1.25 : 1.75;

    const spd = Math.hypot(b.vx, b.vy);
    const decel = Math.max(0, spd - (48 + spd * dragPerSec) * dt);
    if (spd > 0.01) {
      b.vx = (b.vx / spd) * decel;
      b.vy = (b.vy / spd) * decel;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.spin += decel * dt * 0.09;

    // Tree trunk collision while rolling
    for (const tree of hole.trees) {
      const dx = b.x - tree.x;
      const dy = b.y - tree.y;
      const d = Math.hypot(dx, dy);
      if (d < tree.r * 0.52) {
        const nx = dx / (d || 1);
        const ny = dy / (d || 1);
        b.x = tree.x + nx * (tree.r * 0.55);
        b.y = tree.y + ny * (tree.r * 0.55);
        b.vx = nx * spd * 0.5;
        b.vy = ny * spd * 0.5;
        shell.sfx.hit(0.35);
      }
    }

    // Cup drop-in check!
    const distCup = Math.hypot(hole.cup.x - b.x, hole.cup.y - b.y);
    if (distCup < 12 && spd < 195) {
      b.x = hole.cup.x;
      b.y = hole.cup.y;
      b.vx = 0;
      b.vy = 0;
      b.inCup = true;
      shell.sfx.tone({ freq: 640, endFreq: 980, duration: 0.14, gain: 0.22 });
      spawnSpray(hole.cup.x, hole.cup.y, '#fde047', 22, true);
      completeHole();
      return;
    }

    // Ball came to rest
    if (decel < 4.5) {
      b.vx = 0;
      b.vy = 0;
      b.lie = getSurfaceAt(b.x, b.y, hole);
      if (b.lie === 'water') {
        handleWaterHazard();
        return;
      }
      state.phase = 'aim';
      state.power = 0;
      state.aimAngle = Math.atan2(hole.cup.y - b.y, hole.cup.x - b.x);
      autoSuggestClub();
      updateHud();
    }
  }

  // Record flight trail
  b.trail.push({ x: b.x, y: b.y, z: b.z });
  if (b.trail.length > 75) b.trail.shift();

  // Out of map boundary -> water hazard
  if (b.x < -80 || b.x > WORLD_W + 80 || b.y < -80 || b.y > WORLD_H + 80) {
    handleWaterHazard();
  }
}

// ---------------------------------------------------------------------------
// Top-Down Coastal Golf Rendering
// ---------------------------------------------------------------------------
function drawEllipseShape(e, fillStyle, strokeStyle = null, lw = 0) {
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.rotate(e.rot || 0);
  ctx.beginPath();
  ctx.ellipse(0, 0, e.rx, e.ry, 0, 0, Math.PI * 2);
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle && lw > 0) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  ctx.restore();
}

function render(tSec) {
  ctx.save();
  if (state.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }

  // Full-viewport sparkling coastal ocean backdrop
  const seaGrad = ctx.createLinearGradient(0, 0, W, H);
  seaGrad.addColorStop(0, '#073654');
  seaGrad.addColorStop(0.5, '#0b527a');
  seaGrad.addColorStop(1, '#083c5c');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle animated coastal water shimmer texture
  const waterImg = sprites.get('water');
  if (waterImg) {
    ctx.save();
    ctx.globalAlpha = 0.1;
    const sw = waterImg.naturalWidth;
    const sh = waterImg.naturalHeight - 66;
    const tw = 150;
    const th = tw * (sh / sw);
    const driftX = (tSec * 12) % tw;
    for (let py = -th; py < H + th; py += th) {
      for (let px = -tw; px < W + tw; px += tw) {
        ctx.drawImage(waterImg, 0, 54, sw, sh, px + driftX, py, tw + 1, th + 1);
      }
    }
    ctx.restore();
  }

  // Subtle animated ocean wave arcs across full screen
  ctx.save();
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.13)';
  ctx.lineWidth = 2;
  for (let row = 0; row < 12; row++) {
    const wy = (row + 0.5) * (H / 12);
    const shift = Math.sin(tSec * 1.1 + row * 0.9) * 26;
    ctx.beginPath();
    for (let x = -40; x <= W + 40; x += 90) {
      ctx.moveTo(x + shift, wy);
      ctx.quadraticCurveTo(x + 25 + shift, wy - 7, x + 50 + shift, wy);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Enter logical 1200x720 course world
  ctx.save();
  ctx.translate(view.offX, view.offY);
  ctx.scale(view.scale, view.scale);

  const hole = currentHole();

  // 1. Coastal surf foam ring & sandy beach border around islands
  for (const isl of hole.islands) {
    const foamPulse = Math.sin(tSec * 2.2) * 3.5;
    drawEllipseShape(
      { ...isl, rx: isl.rx + 22 + foamPulse, ry: isl.ry + 22 + foamPulse },
      'rgba(186, 230, 253, 0.22)'
    );
  }
  for (const isl of hole.islands) {
    drawEllipseShape({ ...isl, rx: isl.rx + 10, ry: isl.ry + 10 }, '#e9d5a1');
  }

  // 2. Deep emerald rough turf with subtle tiled Kenney turf texture
  ctx.save();
  ctx.beginPath();
  for (const isl of hole.islands) {
    ctx.save();
    ctx.translate(isl.x, isl.y);
    ctx.rotate(isl.rot || 0);
    ctx.ellipse(0, 0, isl.rx, isl.ry, 0, 0, Math.PI * 2);
    ctx.restore();
  }
  ctx.fillStyle = '#15803d';
  ctx.fill();
  ctx.clip();
  sprites.fillTiled(ctx, 'turf', 0, 0, WORLD_W, WORLD_H, 128, 0.3);
  ctx.restore();

  // 3. Fairway with real mowed turf texture (procedural stripe fallback while loading)
  ctx.save();
  ctx.beginPath();
  for (const fw of hole.fairways) {
    ctx.save();
    ctx.translate(fw.x, fw.y);
    ctx.rotate(fw.rot || 0);
    ctx.ellipse(0, 0, fw.rx, fw.ry, 0, 0, Math.PI * 2);
    ctx.restore();
  }
  ctx.fillStyle = '#22c55e';
  ctx.fill();
  ctx.clip();
  if (!sprites.fillTiled(ctx, 'turf', 0, 0, WORLD_W, WORLD_H, 84, 0.44)) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
    for (let sx = 0; sx < WORLD_W; sx += 36) {
      ctx.fillRect(sx, 0, 18, WORLD_H);
    }
  }
  ctx.restore();

  // 4. Inner water lagoons (hazards) textured with Kenney water1.png
  for (const wz of hole.waterZones) {
    ctx.save();
    ctx.translate(wz.x, wz.y);
    ctx.rotate(wz.rot || 0);
    ctx.beginPath();
    ctx.ellipse(0, 0, wz.rx, wz.ry, 0, 0, Math.PI * 2);
    const wzGrad = ctx.createRadialGradient(-wz.rx * 0.2, -wz.ry * 0.2, 8, 0, 0, Math.max(wz.rx, wz.ry));
    wzGrad.addColorStop(0, '#0ea5e9');
    wzGrad.addColorStop(1, '#0369a1');
    ctx.fillStyle = wzGrad;
    ctx.fill();

    if (waterImg) {
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = 0.45;
      const sw = waterImg.naturalWidth;
      const sh = waterImg.naturalHeight - 66;
      const tw = 68;
      const th = tw * (sh / sw);
      const shiftX = Math.sin(tSec * 1.4) * 14;
      for (let py = -wz.ry - th; py < wz.ry + th; py += th) {
        for (let px = -wz.rx - tw; px < wz.rx + tw; px += tw) {
          ctx.drawImage(waterImg, 0, 54, sw, sh, px + shiftX, py, tw + 1, th + 1);
        }
      }
      ctx.restore();
    }

    ctx.strokeStyle = 'rgba(186, 230, 253, 0.65)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // 5. Sand Bunkers
  for (const b of hole.bunkers) {
    drawEllipseShape(b, '#fde68a', '#d97706', 2);
    drawEllipseShape({ ...b, x: b.x + 2, y: b.y + 3, rx: b.rx * 0.84, ry: b.ry * 0.8 }, '#fef3c7');
  }

  // 6. Sloped Green with fine manicured turf & animated slope chevrons
  ctx.save();
  ctx.translate(hole.green.x, hole.green.y);
  ctx.rotate(hole.green.rot || 0);
  ctx.beginPath();
  ctx.ellipse(0, 0, hole.green.rx, hole.green.ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#4ade80';
  ctx.fill();
  ctx.save();
  ctx.clip();
  sprites.fillTiled(ctx, 'turf', -hole.green.rx, -hole.green.ry, hole.green.rx * 2, hole.green.ry * 2, 56, 0.22);
  ctx.restore();
  ctx.strokeStyle = '#bbf7d0';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(hole.green.x, hole.green.y);
  const slopeAng = Math.atan2(hole.green.slopeY, hole.green.slopeX);
  const slopeMag = Math.hypot(hole.green.slopeX, hole.green.slopeY);
  if (slopeMag > 0.005) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 1.8;
    const flowShift = ((tSec * 14) % 18) - 9;
    for (const [ox, oy] of [[-26, -18], [22, -16], [-20, 20], [24, 18]]) {
      ctx.save();
      ctx.translate(ox + Math.cos(slopeAng) * flowShift * 0.35, oy + Math.sin(slopeAng) * flowShift * 0.35);
      ctx.rotate(slopeAng);
      ctx.beginPath();
      ctx.moveTo(-4, -4);
      ctx.lineTo(3, 0);
      ctx.lineTo(-4, 4);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();

  // 7. Tee Box markers
  ctx.save();
  ctx.translate(hole.tee.x, hole.tee.y);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(-16, -24, 32, 48);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, -17, 4, 0, Math.PI * 2);
  ctx.arc(0, 17, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 8. Cup & Real Fluent 3D Golf Flag Marker (procedural flag fallback while loading)
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(hole.cup.x, hole.cup.y, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const wave = Math.sin(tSec * 6.5) * 3.5;
  const flagDir = Math.cos(state.wind.angle) >= 0 ? 1 : -1;

  if (sprites.get('flag')) {
    const bob = Math.sin(tSec * 3.2) * 2.5;
    // Pin stick rising cleanly out of the cup
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(hole.cup.x, hole.cup.y);
    ctx.lineTo(hole.cup.x, hole.cup.y - 26 + bob * 0.5);
    ctx.stroke();

    // Subtle wind ribbon on pin stem
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hole.cup.x, hole.cup.y - 16);
    ctx.quadraticCurveTo(hole.cup.x + flagDir * 10, hole.cup.y - 15 + wave * 0.5, hole.cup.x + flagDir * 17, hole.cup.y - 12 + wave * 0.6);
    ctx.stroke();

    // Floating circular beacon badge showcasing real 3D golf_flag.png marker
    const badgeY = hole.cup.y - 44 + bob;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hole.cup.x, badgeY, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    sprites.draw(ctx, 'flag', hole.cup.x, badgeY - 1, 34, 34, { flipX: flagDir < 0 });
  } else {
    // Procedural fallback flagstick + waving crimson pennant
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(hole.cup.x, hole.cup.y);
    ctx.lineTo(hole.cup.x, hole.cup.y - 46);
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(hole.cup.x, hole.cup.y - 46);
    ctx.quadraticCurveTo(hole.cup.x + flagDir * 14, hole.cup.y - 43 + wave, hole.cup.x + flagDir * 28, hole.cup.y - 38 + wave * 0.6);
    ctx.lineTo(hole.cup.x, hole.cup.y - 30);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 9. Aim Trajectory Preview (showing club max reach + curve preview!)
  const b = state.ball;
  if (state.phase === 'aim' || state.phase === 'charging') {
    const club = currentClub();
    const previewUnits = Math.min(club.maxYards / state.yardsPerUnit, 560) * (state.phase === 'charging' ? Math.max(0.18, state.power) : 0.78);
    ctx.save();
    ctx.strokeStyle = state.phase === 'charging' ? 'rgba(253, 224, 71, 0.88)' : 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    const steps = 16;
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const dist = previewUnits * f;
      const curveShift = club.isPutter ? 0 : state.curve * club.curveMul * 68 * f * f;
      const px = b.x + Math.cos(state.aimAngle) * dist - Math.sin(state.aimAngle) * curveShift;
      const py = b.y + Math.sin(state.aimAngle) * dist + Math.cos(state.aimAngle) * curveShift;
      ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Landing target ring
    const endCurve = club.isPutter ? 0 : state.curve * club.curveMul * 68;
    const ex = b.x + Math.cos(state.aimAngle) * previewUnits - Math.sin(state.aimAngle) * endCurve;
    const ey = b.y + Math.sin(state.aimAngle) * previewUnits + Math.cos(state.aimAngle) * endCurve;
    ctx.setLineDash([]);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, ey, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 10. Ripples & Ball Flight Trail
  for (const r of state.ripples) {
    ctx.save();
    ctx.strokeStyle = r.color;
    ctx.globalAlpha = clamp(r.life / r.maxLife, 0, 1);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (b.trail.length >= 2) {
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < b.trail.length; i++) {
      const p0 = b.trail[i - 1];
      const p1 = b.trail[i];
      const a = i / b.trail.length;
      ctx.strokeStyle = `rgba(255, 255, 255, ${a * 0.72})`;
      ctx.lineWidth = 1.5 + a * 3;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y - p0.z * 0.45);
      ctx.lineTo(p1.x, p1.y - p1.z * 0.45);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 11. Golf Ball Sprite + Ground Shadow (lifts & scales with height z!)
  if (!b.inCup) {
    const shadowScale = clamp(1 - b.z / 260, 0.45, 1.0);
    ctx.fillStyle = `rgba(0, 0, 0, ${0.38 * shadowScale})`;
    ctx.beginPath();
    ctx.ellipse(b.x + 2, b.y + 3, 5.5 * shadowScale, 4.2 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    const ballR = 5.4 + clamp(b.z * 0.032, 0, 6.2);
    const drawY = b.y - b.z * 0.45;
    ctx.save();
    ctx.shadowColor = 'rgba(255,255,255,0.75)';
    ctx.shadowBlur = b.z > 4 ? 10 : 4;
    if (!sprites.draw(ctx, 'ball', b.x, drawY, ballR * 2.25, ballR * 2.25, { rot: b.spin || 0 })) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, drawY, ballR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 12. Real Painted Trees (assembled from Kenney foliagePack_leaves_001/003/005/007 sprites)
  const l1 = sprites.get('leaf1');
  const l3 = sprites.get('leaf3');
  const l5 = sprites.get('leaf5');
  const l7 = sprites.get('leaf7');
  hole.trees.forEach((tree, idx) => {
    ctx.save();
    // Soft ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.arc(tree.x + 6, tree.y + 7, tree.r * 1.04, 0, Math.PI * 2);
    ctx.fill();

    if (l1 && l3) {
      const r = tree.r * 1.12;
      const sway = Math.sin(tSec * 1.6 + idx * 1.9) * 0.045;
      ctx.translate(tree.x, tree.y);
      ctx.rotate(sway + (idx % 4) * 0.45);

      // Deep shaded under-canopy rim
      ctx.fillStyle = '#14532d';
      ctx.beginPath();
      ctx.arc(1.5, 2, r * 0.88, 0, Math.PI * 2);
      ctx.fill();

      // Seamless 4-quadrant scalloped painted foliage canopy
      ctx.drawImage(l1, -r, -r, r, r); // top-left
      ctx.drawImage(l3, 0, -r, r, r);  // top-right
      ctx.save();
      ctx.rotate(Math.PI);
      ctx.drawImage(l3, 0, -r, r, r);  // bottom-left
      ctx.drawImage(l1, -r, -r, r, r); // bottom-right
      ctx.restore();

      // Inner sunlit dappled crown layer using leaf5 / leaf7
      const crownImg = idx % 2 === 0 ? l5 : l7;
      if (crownImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(-r * 0.12, -r * 0.12, r * 0.62, 0, Math.PI * 2);
        ctx.clip();
        ctx.globalAlpha = 0.52;
        ctx.drawImage(crownImg, -r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
        ctx.restore();
      }

      // Soft sunlit crown specular accent
      const sunGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 1, -r * 0.1, -r * 0.1, r * 0.75);
      sunGrad.addColorStop(0, 'rgba(217, 249, 157, 0.34)');
      sunGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Procedural fallback while foliage PNGs load
      ctx.fillStyle = '#14532d';
      ctx.beginPath();
      ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#166534';
      ctx.beginPath();
      ctx.arc(tree.x - 3, tree.y - 3, tree.r * 0.74, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(tree.x - 6, tree.y - 6, tree.r * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  // Particles in world space (Kenney spark_04.png on birdie / hole-in celebrations!)
  for (const p of state.particles) {
    const alpha = clamp(p.life / p.maxLife, 0, 1);
    if (p.isSpark && sprites.get('spark')) {
      const sz = p.r * (2.6 + (1 - alpha) * 1.8);
      sprites.draw(ctx, 'spark', p.x, p.y, sz, sz, { rot: p.rot || 0, alpha, additive: true });
      // Subtle colored core so birdie/eagle hues shine through
      ctx.save();
      ctx.globalAlpha = alpha * 0.7;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore(); // end world transform

  // Screen-space popups
  for (const pop of state.popups) {
    ctx.save();
    ctx.globalAlpha = clamp(pop.life / pop.maxLife, 0, 1);
    ctx.font = `900 ${pop.size}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.lineWidth = 5;
    ctx.strokeText(pop.text, pop.x, pop.y);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }

  ctx.restore();
}

requestAnimationFrame(step);
