import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';
import { BOARD_W, BOARD_H, BALL_R, LEVELS } from './levels.js';

const sprites = new SpriteBank('../assets/').load({
  floorBrown: 'kenney/rolling/background_brown.png',
  floorBlue: 'kenney/rolling/background_blue.png',
  floorGreen: 'kenney/rolling/background_green.png',
  blockLarge: 'kenney/rolling/block_large.png',
  blockSquare: 'kenney/rolling/block_square.png',
  blockCorner: 'kenney/rolling/block_corner.png',
  blockNarrow: 'kenney/rolling/block_narrow.png',
  ballBlue: 'kenney/rolling/ball_blue_large.png',
  ballRed: 'kenney/rolling/ball_red_large.png',
  hole: 'kenney/rolling/hole_large.png',
  holeEnd: 'kenney/rolling/hole_large_end.png',
  holeStart: 'kenney/rolling/hole_start.png',
  star: 'kenney/rolling/star.png',
  spark: 'kenney/particles/spark_04.png',
});

const LEVEL_FLOOR_KEYS = ['floorBrown', 'floorGreen', 'floorBlue'];

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// DOM Elements
const startOverlay = document.getElementById('start-overlay');
const resultOverlay = document.getElementById('result-overlay');
const hudLeft = document.getElementById('hud-left');
const hudRight = document.getElementById('hud-right');
const hudLevel = document.getElementById('hud-level');
const hudLevelName = document.getElementById('hud-level-name');
const hudTime = document.getElementById('hud-time');
const hudStars = document.getElementById('hud-stars');
const hudFalls = document.getElementById('hud-falls');
const tiltDot = document.getElementById('tilt-dot');
const hopFill = document.getElementById('hop-fill');
const brakeStateEl = document.getElementById('brake-state');
const levelChipsEl = document.getElementById('level-chips');
const btnStart = document.getElementById('btn-start');
const btnInvertY = document.getElementById('btn-invert-y');
const btnLevelMenu = document.getElementById('btn-level-menu');
const btnNext = document.getElementById('btn-next');
const btnReplay = document.getElementById('btn-replay');
const btnSelectAgain = document.getElementById('btn-select-again');
const resultKicker = document.getElementById('result-kicker');
const resultTitle = document.getElementById('result-title');
const resultStarsEl = document.getElementById('result-stars');
const resultSummary = document.getElementById('result-summary');
const resultStats = document.getElementById('result-stats');

// Persistent progress per level
const bestStars = new Array(LEVELS.length).fill(0);
const bestTimes = new Array(LEVELS.length).fill(null);

// Input & Shell state
let selectedLevelIdx = 0;
let invertPitch = false;
let imuActive = false;
let imuRoll = 0;
let imuPitch = 0;
let imuBrake = false;
const keys = new Set();

// Game state
let mode = 'menu'; // 'menu' | 'playing' | 'falling' | 'cleared'
let level = LEVELS[0];
let levelTime = 0;
let totalTime = 0;
let falls = 0;
let shakeTime = 0;
let shakeAmp = 0;
let flashAlpha = 0;
let flashColor = '#facc15';

// Marble physics
const ball = {
  x: 92,
  y: 92,
  vx: 0,
  vy: 0,
  z: 0,
  vz: 0,
  spinX: 0,
  spinY: 0,
  hopCooldown: 0,
  fallProgress: 0,
  fallHole: null,
  goalPull: 0,
};

// Smooth tilt vector (-1..1)
const tilt = { x: 0, y: 0 };

// Runtime entities
let runtimeStars = [];
let bumperPulse = [];
let particles = [];
let floatTexts = [];
let trail = [];

// Audio throttle
let lastWallSfx = 0;
let lastBoostSfx = 0;

// Connect unified VoiceStick shell
const shell = new VoiceStickGameShell({
  title: '重力迷宫滚球',
  subtitle: 'TILT LABYRINTH',
  roles: ['racket'],
  accent: '#eab308',
  controlsHint: 'StickS3 倾斜控球 · 语音键小跳 · 侧键急刹 | 键盘 WASD/方向键 · Space 小跳 · Shift 急刹 · R 校准',
  onSample: (_sample, _role, tracker) => {
    imuActive = true;
    imuRoll = tracker.roll;
    imuPitch = tracker.pitch;
  },
  onButton: ({ button, action }) => {
    if (button === 'primary' && action === 'down') {
      if (mode === 'playing') triggerHop();
    } else if (button === 'secondary') {
      imuBrake = action === 'down';
    }
  },
});

// Canvas HiDPI sizing
let viewW = window.innerWidth;
let viewH = window.innerHeight;
let dpr = Math.min(window.devicePixelRatio || 1, 2);

function resize() {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// Keyboard listeners
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space' && mode === 'playing') {
    e.preventDefault();
    triggerHop();
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

// Build level selector chips
function renderLevelChips() {
  levelChipsEl.innerHTML = '';
  LEVELS.forEach((lv, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `vs-chip${idx === selectedLevelIdx ? ' active' : ''}`;
    const starBadge = bestStars[idx] > 0 ? ` ${'★'.repeat(bestStars[idx])}` : '';
    btn.textContent = `${lv.id}. ${lv.name}${starBadge}`;
    btn.addEventListener('click', () => {
      selectedLevelIdx = idx;
      shell.sfx.tone({ freq: 520 + idx * 45, duration: 0.08, gain: 0.1 });
      renderLevelChips();
    });
    levelChipsEl.appendChild(btn);
  });
}
renderLevelChips();

btnInvertY.addEventListener('click', () => {
  invertPitch = !invertPitch;
  btnInvertY.textContent = `俯仰方向: ${invertPitch ? '反转' : '标准'}`;
  btnInvertY.classList.toggle('active', invertPitch);
  shell.sfx.tone({ freq: invertPitch ? 420 : 620, duration: 0.08, gain: 0.1 });
});

btnStart.addEventListener('click', () => {
  shell.sfx.ensure();
  startLevel(selectedLevelIdx);
});

btnLevelMenu.addEventListener('click', () => {
  openMenu();
});

btnNext.addEventListener('click', () => {
  if (selectedLevelIdx < LEVELS.length - 1) {
    startLevel(selectedLevelIdx + 1);
  } else {
    startLevel(0);
  }
});

btnReplay.addEventListener('click', () => {
  startLevel(selectedLevelIdx);
});

btnSelectAgain.addEventListener('click', () => {
  openMenu();
});

function openMenu() {
  mode = 'menu';
  hudLeft.hidden = true;
  hudRight.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
  renderLevelChips();
}

function startLevel(idx) {
  selectedLevelIdx = idx;
  level = LEVELS[idx];
  mode = 'playing';
  levelTime = 0;
  falls = 0;
  particles = [];
  floatTexts = [];
  trail = [];
  runtimeStars = level.stars.map((s) => ({ ...s, collected: false, anim: 0 }));
  bumperPulse = level.bumpers.map(() => 0);

  resetBallToStart();

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  hudLeft.hidden = false;
  hudRight.hidden = false;
  hudLevel.textContent = `LV ${level.id}/${LEVELS.length}`;
  hudLevelName.textContent = level.name;
  updateHud();
  shell.sfx.chime(2);
}

function resetBallToStart() {
  ball.x = level.start.x;
  ball.y = level.start.y;
  ball.vx = 0;
  ball.vy = 0;
  ball.z = 26; // soft drop-in
  ball.vz = 0;
  ball.hopCooldown = 0;
  ball.fallProgress = 0;
  ball.fallHole = null;
  ball.goalPull = 0;
  trail = [];
}

function triggerHop() {
  if (ball.z > 1 || ball.hopCooldown > 0) return;
  ball.vz = 340;
  ball.z = 1;
  ball.hopCooldown = 0.68;
  shell.sfx.tone({ freq: 290, endFreq: 640, duration: 0.14, type: 'triangle', gain: 0.18 });
  spawnParticles(ball.x, ball.y, '#fde047', 12, 130, true);
  addFloatText(ball.x, ball.y - 22, 'HOP!', '#fde047');
}

function spawnParticles(x, y, color, count = 14, speed = 160, spark = false) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = (0.35 + Math.random() * 0.75) * speed;
    const maxLife = 0.35 + Math.random() * 0.38;
    particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      r: 2 + Math.random() * 3.2,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 8,
      life: maxLife,
      maxLife,
      color,
      spark,
    });
  }
}

function addFloatText(x, y, text, color = '#fff') {
  floatTexts.push({ x, y, text, color, life: 0.85, maxLife: 0.85 });
}

function triggerShake(amp, duration = 0.22) {
  shakeAmp = Math.max(shakeAmp, amp);
  shakeTime = Math.max(shakeTime, duration);
}

function getDynamicWalls(time) {
  const list = level.walls.map(([x, y, w, h]) => ({ x, y, w, h, moving: false }));
  for (const g of level.gates) {
    const offset = Math.sin(time * g.speed + g.phase) * g.amp;
    list.push({
      x: g.x + (g.axis === 'x' ? offset : 0),
      y: g.y + (g.axis === 'y' ? offset : 0),
      w: g.w,
      h: g.h,
      moving: true,
    });
  }
  return list;
}

function isLaserActive(laser, time) {
  const cyc = ((time + laser.phase) % laser.period) / laser.period;
  const on = cyc < laser.duty;
  const warning = !on && cyc > 1 - 0.18;
  return { on, warning, cyc };
}

function distPointToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function updateHud() {
  hudTime.textContent = `${levelTime.toFixed(1)}s`;
  const collected = runtimeStars.filter((s) => s.collected).length;
  hudStars.textContent = '★'.repeat(collected) + '☆'.repeat(3 - collected);
  hudFalls.textContent = String(falls);

  const dx = tilt.x * 20;
  const dy = tilt.y * 20;
  tiltDot.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;

  const hopReady = Math.max(0, Math.min(1, 1 - ball.hopCooldown / 0.68));
  hopFill.style.width = `${(hopReady * 100).toFixed(0)}%`;

  const braking = imuBrake || keys.has('ShiftLeft') || keys.has('ShiftRight');
  brakeStateEl.textContent = braking ? '● 磁力急刹生效中!' : '急刹待命 (侧键/Shift)';
  brakeStateEl.classList.toggle('braking', braking);
}

function completeLevel() {
  mode = 'cleared';
  shell.sfx.fanfare();
  spawnParticles(level.goal.x, level.goal.y, '#34f5a8', 42, 260, true);
  spawnParticles(level.goal.x, level.goal.y, '#facc15', 28, 200, true);

  const collected = runtimeStars.filter((s) => s.collected).length;
  const earnedStars = Math.max(1, collected);
  if (earnedStars > bestStars[selectedLevelIdx]) bestStars[selectedLevelIdx] = earnedStars;
  if (bestTimes[selectedLevelIdx] === null || levelTime < bestTimes[selectedLevelIdx]) {
    bestTimes[selectedLevelIdx] = levelTime;
  }

  const allDone = selectedLevelIdx === LEVELS.length - 1;
  const totalStarsEarned = bestStars.reduce((a, b) => a + b, 0);

  resultKicker.textContent = allDone ? 'ALL 6 LABYRINTHS CONQUERED!' : `STAGE ${level.id} CLEAR!`;
  resultTitle.textContent = allDone ? '终极迷宫大师！' : `${level.name} 通关`;
  resultStarsEl.textContent = '★'.repeat(collected) + '☆'.repeat(3 - collected);
  resultSummary.textContent = levelTime <= level.parTime && falls === 0
    ? `完美行云流水！刷新标准时间 (${level.parTime}s) 且零失误！`
    : `本关标准时间 ${level.parTime}s，可收集全部 3 颗星冲击完美记录。`;

  resultStats.innerHTML = `
    <div class="stat-pill"><span>通关用时</span><strong>${levelTime.toFixed(2)}s</strong></div>
    <div class="stat-pill"><span>掉落次数</span><strong>${falls}</strong></div>
    <div class="stat-pill"><span>累计星数</span><strong>${totalStarsEarned} / ${LEVELS.length * 3}</strong></div>
  `;
  btnNext.textContent = allDone ? '从第 1 关再战 ↺' : `进入第 ${level.id + 1} 关 →`;
  resultOverlay.hidden = false;
}

function stepPhysics(dt) {
  totalTime += dt;
  if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
  if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 2.5);

  // Update particles & float text even during transitions
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.pow(0.08, dt);
    p.vy *= Math.pow(0.08, dt);
    if (p.vrot) p.rot += p.vrot * dt;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = floatTexts.length - 1; i >= 0; i--) {
    const f = floatTexts[i];
    f.y -= 36 * dt;
    f.life -= dt;
    if (f.life <= 0) floatTexts.splice(i, 1);
  }
  for (let i = 0; i < bumperPulse.length; i++) {
    bumperPulse[i] = Math.max(0, bumperPulse[i] - dt * 4.5);
  }

  // Read tilt input (Keyboard overrides smoothly when pressed, otherwise real StickS3 IMU)
  let targetX = 0;
  let targetY = 0;
  let kbActive = false;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) { targetX -= 1; kbActive = true; }
  if (keys.has('ArrowRight') || keys.has('KeyD')) { targetX += 1; kbActive = true; }
  if (keys.has('ArrowUp') || keys.has('KeyW')) { targetY -= 1; kbActive = true; }
  if (keys.has('ArrowDown') || keys.has('KeyS')) { targetY += 1; kbActive = true; }

  if (kbActive) {
    const m = Math.hypot(targetX, targetY) || 1;
    targetX = (targetX / m) * 0.85;
    targetY = (targetY / m) * 0.85;
  } else if (imuActive) {
    // Apply subtle deadzone for rock-steady balance at center
    const dz = 0.045;
    const rx = Math.abs(imuRoll) < dz ? 0 : (imuRoll - Math.sign(imuRoll) * dz) / (1 - dz);
    const ryRaw = invertPitch ? imuPitch : -imuPitch;
    const ry = Math.abs(ryRaw) < dz ? 0 : (ryRaw - Math.sign(ryRaw) * dz) / (1 - dz);
    targetX = Math.max(-1, Math.min(1, rx * 1.45));
    targetY = Math.max(-1, Math.min(1, ry * 1.45));
  }

  const smooth = 1 - Math.exp(-15 * dt);
  tilt.x += (targetX - tilt.x) * smooth;
  tilt.y += (targetY - tilt.y) * smooth;

  if (mode === 'falling') {
    ball.fallProgress += dt * 2.5;
    if (ball.fallHole) {
      ball.x += (ball.fallHole.x - ball.x) * Math.min(1, dt * 12);
      ball.y += (ball.fallHole.y - ball.y) * Math.min(1, dt * 12);
    }
    if (ball.fallProgress >= 1) {
      mode = 'playing';
      resetBallToStart();
      shell.sfx.tone({ freq: 340, endFreq: 480, duration: 0.14, gain: 0.12 });
    }
    updateHud();
    return;
  }

  if (mode !== 'playing') return;

  levelTime += dt;
  ball.hopCooldown = Math.max(0, ball.hopCooldown - dt);

  const braking = imuBrake || keys.has('ShiftLeft') || keys.has('ShiftRight');

  // Gravity acceleration from board tilt
  const GRAVITY = 1280;
  ball.vx += tilt.x * GRAVITY * dt;
  ball.vy += tilt.y * GRAVITY * dt;

  // Rolling friction or magnetic brake
  const drag = braking && ball.z <= 1 ? Math.exp(-9.5 * dt) : Math.exp(-1.55 * dt);
  ball.vx *= drag;
  ball.vy *= drag;

  // Speed clamp
  const spd = Math.hypot(ball.vx, ball.vy);
  const MAX_SPD = 760;
  if (spd > MAX_SPD) {
    ball.vx = (ball.vx / spd) * MAX_SPD;
    ball.vy = (ball.vy / spd) * MAX_SPD;
  }

  // Vertical hop physics
  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= 1220 * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      if (ball.vz < -90) {
        shell.sfx.hit(Math.min(0.6, Math.abs(ball.vz) / 520));
        spawnParticles(ball.x, ball.y, '#cbd5e1', 6, 80);
      }
      ball.vz = 0;
    }
  }

  // Sub-step integration for bulletproof collision against thin walls
  const SUBS = 3;
  const sdt = dt / SUBS;
  const walls = getDynamicWalls(levelTime);

  for (let s = 0; s < SUBS; s++) {
    ball.x += ball.vx * sdt;
    ball.y += ball.vy * sdt;

    // Board outer frame boundaries
    const pad = 16;
    if (ball.x - BALL_R < pad) {
      ball.x = pad + BALL_R;
      if (Math.abs(ball.vx) > 95) playWallHit(Math.abs(ball.vx));
      ball.vx = Math.abs(ball.vx) * 0.48;
    } else if (ball.x + BALL_R > BOARD_W - pad) {
      ball.x = BOARD_W - pad - BALL_R;
      if (Math.abs(ball.vx) > 95) playWallHit(Math.abs(ball.vx));
      ball.vx = -Math.abs(ball.vx) * 0.48;
    }
    if (ball.y - BALL_R < pad) {
      ball.y = pad + BALL_R;
      if (Math.abs(ball.vy) > 95) playWallHit(Math.abs(ball.vy));
      ball.vy = Math.abs(ball.vy) * 0.48;
    } else if (ball.y + BALL_R > BOARD_H - pad) {
      ball.y = BOARD_H - pad - BALL_R;
      if (Math.abs(ball.vy) > 95) playWallHit(Math.abs(ball.vy));
      ball.vy = -Math.abs(ball.vy) * 0.48;
    }

    // Wall & sliding gate collisions (walls are tall, so always collide even while hopping)
    for (const w of walls) {
      const cx = Math.max(w.x, Math.min(ball.x, w.x + w.w));
      const cy = Math.max(w.y, Math.min(ball.y, w.y + w.h));
      const dx = ball.x - cx;
      const dy = ball.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < BALL_R * BALL_R) {
        const d = Math.sqrt(d2) || 0.001;
        const nx = dx / d;
        const ny = dy / d;
        ball.x += nx * (BALL_R - d);
        ball.y += ny * (BALL_R - d);
        const vn = ball.vx * nx + ball.vy * ny;
        if (vn < 0) {
          if (Math.abs(vn) > 110) playWallHit(Math.abs(vn));
          const rest = w.moving ? 0.65 : 0.46;
          ball.vx -= (1 + rest) * vn * nx;
          ball.vy -= (1 + rest) * vn * ny;
        }
      }
    }

    // Bouncy bumpers
    level.bumpers.forEach((b, idx) => {
      const dx = ball.x - b.x;
      const dy = ball.y - b.y;
      const d = Math.hypot(dx, dy) || 0.001;
      const minD = BALL_R + b.r;
      if (d < minD) {
        const nx = dx / d;
        const ny = dy / d;
        ball.x = b.x + nx * minD;
        ball.y = b.y + ny * minD;
        ball.vx = nx * b.power;
        ball.vy = ny * b.power;
        bumperPulse[idx] = 1;
        shell.sfx.clang();
        triggerShake(5, 0.14);
        spawnParticles(b.x + nx * b.r, b.y + ny * b.r, '#f59e0b', 16, 220, true);
      }
    });
  }

  // Rolling spin for metallic sheen illusion
  ball.spinX += ball.vx * dt * 0.04;
  ball.spinY += ball.vy * dt * 0.04;

  // Trail breadcrumbs
  if (Math.hypot(ball.vx, ball.vy) > 45) {
    trail.push({ x: ball.x, y: ball.y, z: ball.z, life: 0.28 });
    if (trail.length > 26) trail.shift();
  }
  for (let i = trail.length - 1; i >= 0; i--) {
    trail[i].life -= dt;
    if (trail[i].life <= 0) trail.splice(i, 1);
  }

  // Speed boost strips (when touching floor)
  if (ball.z < 10) {
    for (const st of level.boosts) {
      if (ball.x >= st.x && ball.x <= st.x + st.w && ball.y >= st.y && ball.y <= st.y + st.h) {
        ball.vx += st.dx * st.force * dt * 3.4;
        ball.vy += st.dy * st.force * dt * 3.4;
        if (totalTime - lastBoostSfx > 0.24) {
          lastBoostSfx = totalTime;
          shell.sfx.whoosh(1.35);
          spawnParticles(ball.x, ball.y, '#38bdf8', 8, 160);
        }
      }
    }
  }

  // Collectable stars
  for (const st of runtimeStars) {
    if (st.collected) continue;
    const d = Math.hypot(ball.x - st.x, ball.y - st.y);
    if (d < BALL_R + 22) {
      st.collected = true;
      const count = runtimeStars.filter((s) => s.collected).length;
      shell.sfx.chime(count * 2 + 2);
      spawnParticles(st.x, st.y, '#facc15', 22, 210, true);
      addFloatText(st.x, st.y - 12, '★ STAR!', '#facc15');
    }
  }

  // Pitfalls (cleared safely if airborne z > 10!)
  if (ball.z < 10) {
    for (const h of level.holes) {
      const dx = h.x - ball.x;
      const dy = h.y - ball.y;
      const d = Math.hypot(dx, dy);
      // Realistic chamfered rim gravity pull when near edge
      if (d < h.r + 12 && d > 1) {
        const pull = ((h.r + 12 - d) / (h.r + 12)) * 680;
        ball.vx += (dx / d) * pull * dt;
        ball.vy += (dy / d) * pull * dt;
      }
      if (d < h.r - 3) {
        falls++;
        mode = 'falling';
        ball.fallProgress = 0;
        ball.fallHole = h;
        shell.sfx.fail();
        triggerShake(7, 0.22);
        flashColor = '#f87171';
        flashAlpha = 0.25;
        addFloatText(h.x, h.y - 18, '掉入陷阱!', '#f87171');
        updateHud();
        return;
      }
    }
  }

  // Moving lasers (cleared safely if airborne z > 14!)
  if (ball.z < 14) {
    for (const ls of level.lasers) {
      const { on } = isLaserActive(ls, levelTime);
      if (!on) continue;
      const d = distPointToSegment(ball.x, ball.y, ls.x1, ls.y1, ls.x2, ls.y2);
      if (d < BALL_R + 4) {
        falls++;
        shell.sfx.boom();
        triggerShake(9, 0.26);
        flashColor = '#fb7185';
        flashAlpha = 0.35;
        spawnParticles(ball.x, ball.y, '#fb7185', 26, 240);
        addFloatText(ball.x, ball.y - 18, '激光击中!', '#fb7185');
        resetBallToStart();
        updateHud();
        return;
      }
    }
  }

  // Glowing Goal Vortex
  const gdx = level.goal.x - ball.x;
  const gdy = level.goal.y - ball.y;
  const gd = Math.hypot(gdx, gdy);
  if (gd < level.goal.r + 22 && gd > 1) {
    ball.vx += (gdx / gd) * 420 * dt;
    ball.vy += (gdy / gd) * 420 * dt;
  }
  if (gd < level.goal.r - 4 && ball.z < 20) {
    completeLevel();
  }

  updateHud();
}

function playWallHit(impact) {
  if (totalTime - lastWallSfx < 0.08) return;
  lastWallSfx = totalTime;
  const power = Math.min(1, impact / 460);
  shell.sfx.hit(power * 0.55);
}

// Rendering
function drawBoard() {
  const isNeon = level.theme === 'neon';

  // Background ambient gradient
  const bg = ctx.createRadialGradient(viewW * 0.5, viewH * 0.5, 40, viewW * 0.5, viewH * 0.5, Math.max(viewW, viewH) * 0.72);
  if (isNeon) {
    bg.addColorStop(0, '#121c33');
    bg.addColorStop(1, '#050811');
  } else {
    bg.addColorStop(0, '#2a1d14');
    bg.addColorStop(1, '#0e0906');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, viewW, viewH);

  // Compute responsive fit transform leaving room for topbar + bottom hint
  const topPad = 70;
  const botPad = 52;
  const sidePad = 24;
  const availW = Math.max(240, viewW - sidePad * 2);
  const availH = Math.max(200, viewH - topPad - botPad);
  const scale = Math.min(availW / BOARD_W, availH / BOARD_H);
  const ox = (viewW - BOARD_W * scale) * 0.5;
  const oy = topPad + (availH - BOARD_H * scale) * 0.5;

  const shx = shakeTime > 0 ? (Math.random() - 0.5) * shakeAmp * 2 : 0;
  const shy = shakeTime > 0 ? (Math.random() - 0.5) * shakeAmp * 2 : 0;

  ctx.save();
  ctx.translate(ox + shx, oy + shy);
  ctx.scale(scale, scale);

  // Subtle 3D cast board drop shadow that shifts opposite to tilt
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetX = -tilt.x * 18;
  ctx.shadowOffsetY = 18 - tilt.y * 18;
  ctx.fillStyle = isNeon ? '#0f172a' : '#3d2412';
  roundRect(ctx, -10, -10, BOARD_W + 20, BOARD_H + 20, 22);
  ctx.fill();
  ctx.restore();

  // Outer Frame Bezel
  const frameGrad = ctx.createLinearGradient(0, 0, BOARD_W, BOARD_H);
  if (isNeon) {
    frameGrad.addColorStop(0, '#1e293b');
    frameGrad.addColorStop(0.5, '#0f172a');
    frameGrad.addColorStop(1, '#1e3a5f');
  } else {
    frameGrad.addColorStop(0, '#7c4a24');
    frameGrad.addColorStop(0.5, '#5b3418');
    frameGrad.addColorStop(1, '#3e210e');
  }
  ctx.fillStyle = frameGrad;
  roundRect(ctx, -10, -10, BOARD_W + 20, BOARD_H + 20, 20);
  ctx.fill();
  ctx.strokeStyle = isNeon ? 'rgba(56, 189, 248, 0.55)' : 'rgba(253, 224, 71, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Inner Floor Surface with real Kenney Rolling Ball tiled textures varying per level!
  ctx.save();
  roundRect(ctx, 14, 14, BOARD_W - 28, BOARD_H - 28, 10);
  ctx.clip();

  const floorKey = LEVEL_FLOOR_KEYS[(level.id - 1) % LEVEL_FLOOR_KEYS.length];
  const lx = BOARD_W * (0.5 - tilt.x * 0.32);
  const ly = BOARD_H * (0.5 - tilt.y * 0.32);

  if (sprites.fillTiled(ctx, floorKey, 14, 14, BOARD_W - 28, BOARD_H - 28, 96, 1)) {
    // Dynamic directional lighting glaze responding to live board tilt
    const shadeGrad = ctx.createRadialGradient(lx, ly, 40, BOARD_W * 0.5, BOARD_H * 0.5, 720);
    if (isNeon) {
      shadeGrad.addColorStop(0, 'rgba(15, 32, 66, 0.42)');
      shadeGrad.addColorStop(0.55, 'rgba(10, 20, 44, 0.56)');
      shadeGrad.addColorStop(1, 'rgba(5, 10, 24, 0.72)');
    } else {
      shadeGrad.addColorStop(0, 'rgba(255, 248, 225, 0.16)');
      shadeGrad.addColorStop(0.58, 'rgba(40, 22, 8, 0.08)');
      shadeGrad.addColorStop(1, 'rgba(20, 10, 4, 0.32)');
    }
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(14, 14, BOARD_W - 28, BOARD_H - 28);

    if (isNeon) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 1;
      for (let x = 20; x < BOARD_W; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 14); ctx.lineTo(x, BOARD_H - 14); ctx.stroke();
      }
      for (let y = 20; y < BOARD_H; y += 40) {
        ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(BOARD_W - 14, y); ctx.stroke();
      }
    }
  } else {
    // Procedural fallback while floor tile loads
    const floorGrad = ctx.createRadialGradient(lx, ly, 40, BOARD_W * 0.5, BOARD_H * 0.5, 720);
    if (isNeon) {
      floorGrad.addColorStop(0, '#172542');
      floorGrad.addColorStop(0.6, '#0d1527');
      floorGrad.addColorStop(1, '#080e1c');
    } else {
      floorGrad.addColorStop(0, '#e3be8a');
      floorGrad.addColorStop(0.55, '#c99c62');
      floorGrad.addColorStop(1, '#a97942');
    }
    ctx.fillStyle = floorGrad;
    ctx.fillRect(14, 14, BOARD_W - 28, BOARD_H - 28);

    if (isNeon) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
      ctx.lineWidth = 1;
      for (let x = 20; x < BOARD_W; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 14); ctx.lineTo(x, BOARD_H - 14); ctx.stroke();
      }
      for (let y = 20; y < BOARD_H; y += 40) {
        ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(BOARD_W - 14, y); ctx.stroke();
      }
    } else {
      ctx.strokeStyle = 'rgba(92, 52, 20, 0.11)';
      ctx.lineWidth = 2;
      for (let y = 24; y < BOARD_H - 14; y += 16) {
        ctx.beginPath();
        ctx.moveTo(14, y);
        for (let x = 14; x <= BOARD_W - 14; x += 80) {
          ctx.lineTo(x, y + Math.sin(x * 0.012 + y * 0.05) * 2.5);
        }
        ctx.stroke();
      }
    }
  }

  // Board corner brackets using real Kenney corner blocks
  const cSz = 26;
  const cPad = 14 + cSz * 0.5;
  sprites.draw(ctx, 'blockCorner', cPad, cPad, cSz, cSz, { rot: Math.PI * 0.5, alpha: 0.92 });
  sprites.draw(ctx, 'blockCorner', BOARD_W - cPad, cPad, cSz, cSz, { rot: Math.PI, alpha: 0.92 });
  sprites.draw(ctx, 'blockCorner', BOARD_W - cPad, BOARD_H - cPad, cSz, cSz, { rot: -Math.PI * 0.5, alpha: 0.92 });
  sprites.draw(ctx, 'blockCorner', cPad, BOARD_H - cPad, cSz, cSz, { rot: 0, alpha: 0.92 });

  // Start pad marker
  ctx.save();
  if (!sprites.draw(ctx, 'holeStart', level.start.x, level.start.y, 58, 58, { alpha: 0.92 })) {
    ctx.strokeStyle = isNeon ? 'rgba(56, 189, 248, 0.45)' : 'rgba(90, 48, 16, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(level.start.x, level.start.y, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.fillStyle = isNeon ? 'rgba(56, 189, 248, 0.85)' : 'rgba(45, 22, 6, 0.8)';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START', level.start.x, level.start.y + 42);
  ctx.restore();

  // Speed Boost Strips
  for (const st of level.boosts) {
    drawBoostStrip(st);
  }

  // Pitfalls (chamfered holes)
  for (const h of level.holes) {
    drawHole(h, isNeon);
  }

  // Goal Vortex
  drawGoalVortex(level.goal);

  // Walls & Moving Gates with 3D extruded bevel & drop shadow
  const walls = getDynamicWalls(levelTime);
  for (const w of walls) {
    drawWall(w, isNeon);
  }

  // Lasers
  for (const ls of level.lasers) {
    drawLaser(ls);
  }

  // Bumpers
  level.bumpers.forEach((b, idx) => {
    drawBumper(b, bumperPulse[idx] || 0, isNeon);
  });

  // Stars
  for (const st of runtimeStars) {
    if (!st.collected) drawStar(st.x, st.y);
  }

  // Marble Trail
  for (const t of trail) {
    const a = Math.max(0, t.life / 0.28) * 0.32;
    ctx.fillStyle = isNeon ? `rgba(56, 189, 248, ${a})` : `rgba(255, 250, 220, ${a})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y - t.z * 0.5, BALL_R * 0.5 * (t.life / 0.28), 0, Math.PI * 2);
    ctx.fill();
  }

  // Metallic Steel Marble
  drawMarble();

  // Particles (additive Kenney spark bursts for stars/hops/bumpers/goal!)
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife);
    if (p.spark && sprites.draw(ctx, 'spark', p.x, p.y, p.r * 7.5, p.r * 7.5, { rot: p.rot || 0, alpha: a * 0.9, additive: true })) {
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Floating Texts
  for (const f of floatTexts) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
    ctx.font = '800 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillText(f.text, f.x + 1.5, f.y + 1.5);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
  }

  // Hit flash
  if (flashAlpha > 0) {
    ctx.fillStyle = flashColor;
    ctx.globalAlpha = flashAlpha;
    ctx.fillRect(14, 14, BOARD_W - 28, BOARD_H - 28);
    ctx.globalAlpha = 1;
  }

  ctx.restore(); // end inner floor clip
  ctx.restore(); // end board scale transform
}

function drawBoostStrip(st) {
  ctx.save();
  ctx.fillStyle = 'rgba(14, 165, 233, 0.22)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
  ctx.lineWidth = 2;
  roundRect(ctx, st.x, st.y, st.w, st.h, 8);
  ctx.fill();
  ctx.stroke();

  const cx = st.x + st.w * 0.5;
  const cy = st.y + st.h * 0.5;
  const ang = Math.atan2(st.dy, st.dx);
  const len = Math.abs(st.dx) > 0.5 ? st.w : st.h;
  ctx.translate(cx, cy);
  ctx.rotate(ang);

  const phase = (totalTime * 90) % 28;
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let x = -len * 0.42 + phase - 14; x < len * 0.42; x += 28) {
    const alpha = 1 - Math.abs(x) / (len * 0.5);
    ctx.globalAlpha = Math.max(0.15, alpha);
    ctx.beginPath();
    ctx.moveTo(x - 8, -10);
    ctx.lineTo(x + 6, 0);
    ctx.lineTo(x - 8, 10);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHole(h, isNeon) {
  ctx.save();
  const sz = h.r * 2.55;
  if (sprites.draw(ctx, 'hole', h.x, h.y, sz, sz)) {
    if (isNeon) {
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r + 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Procedural fallback while sprite loads
  const rim = ctx.createRadialGradient(h.x - 4, h.y - 4, h.r * 0.65, h.x, h.y, h.r + 6);
  if (isNeon) {
    rim.addColorStop(0, '#020617');
    rim.addColorStop(0.75, '#0f172a');
    rim.addColorStop(1, 'rgba(248, 113, 113, 0.65)');
  } else {
    rim.addColorStop(0, '#120804');
    rim.addColorStop(0.78, '#4a2912');
    rim.addColorStop(1, '#e8c796');
  }
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(h.x, h.y, h.r + 5, 0, Math.PI * 2);
  ctx.fill();

  const pit = ctx.createRadialGradient(h.x + 4, h.y + 4, 2, h.x, h.y, h.r);
  pit.addColorStop(0, '#000000');
  pit.addColorStop(0.7, '#06070a');
  pit.addColorStop(1, '#1e1b18');
  ctx.fillStyle = pit;
  ctx.beginPath();
  ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGoalVortex(g) {
  ctx.save();
  ctx.translate(g.x, g.y);

  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, g.r * 1.75);
  glow.addColorStop(0, 'rgba(52, 245, 168, 0.85)');
  glow.addColorStop(0.5, 'rgba(16, 185, 129, 0.4)');
  glow.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, g.r * 1.75, 0, Math.PI * 2);
  ctx.fill();

  const drewGoal = sprites.draw(ctx, 'holeEnd', 0, 0, g.r * 2.5, g.r * 2.5);
  if (drewGoal) {
    // Rotating emerald beacon ring + additive spark shimmer
    ctx.save();
    ctx.rotate(totalTime * 2.4);
    ctx.strokeStyle = 'rgba(52, 245, 168, 0.85)';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, g.r + 3, 0, Math.PI * 1.35);
    ctx.stroke();
    ctx.restore();
    sprites.draw(ctx, 'spark', 0, 0, g.r * 1.9, g.r * 1.9, { rot: -totalTime * 1.8, alpha: 0.45, additive: true });
  } else {
    // Procedural fallback while sprite loads
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate(totalTime * (2.6 + i * 1.2) * (i % 2 === 0 ? 1 : -1));
      ctx.strokeStyle = i === 0 ? '#a7f3d0' : i === 1 ? '#34f5a8' : '#38bdf8';
      ctx.lineWidth = 3 - i * 0.5;
      ctx.beginPath();
      ctx.arc(0, 0, g.r - i * 7, 0, Math.PI * 1.45);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = '#042f2e';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#ecfdf5';
  ctx.font = '800 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GOAL', 0, g.r + 16);
  ctx.restore();
}

function drawWall(w, isNeon) {
  ctx.save();
  // Directional cast shadow responding to tilt
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  roundRect(ctx, w.x + 5 - tilt.x * 5, w.y + 7 - tilt.y * 5, w.w, w.h, 6);
  ctx.fill();

  const isHoriz = w.w > w.h;
  const thick = Math.min(w.w, w.h);
  const len = Math.max(w.w, w.h);
  const blockKey = w.moving ? 'blockLarge' : (len <= thick * 1.6 ? 'blockSquare' : 'blockNarrow');
  const blockImg = sprites.get(blockKey);

  if (blockImg) {
    ctx.save();
    roundRect(ctx, w.x, w.y, w.w, w.h, 5);
    ctx.clip();

    const chunkLen = blockKey === 'blockSquare' ? thick : blockKey === 'blockLarge' ? thick * 2 : thick * 4;
    const steps = Math.max(1, Math.ceil(len / chunkLen));
    const segLen = len / steps;

    for (let i = 0; i < steps; i++) {
      if (isHoriz) {
        const cx = w.x + (i + 0.5) * segLen;
        const cy = w.y + w.h * 0.5;
        sprites.draw(ctx, blockKey, cx, cy, thick + 1, segLen + 1, { rot: Math.PI * 0.5 });
      } else {
        const cx = w.x + w.w * 0.5;
        const cy = w.y + (i + 0.5) * segLen;
        sprites.draw(ctx, blockKey, cx, cy, thick + 1, segLen + 1);
      }
    }

    // Subtle square end-cap accents on long static walls & moving gate tint
    if (w.moving) {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.34)';
      ctx.fillRect(w.x, w.y, w.w, w.h);
    } else if (isNeon) {
      ctx.fillStyle = 'rgba(14, 165, 233, 0.24)';
      ctx.fillRect(w.x, w.y, w.w, w.h);
    }
    ctx.restore();

    // Clean highlight border
    roundRect(ctx, w.x, w.y, w.w, w.h, 5);
    ctx.strokeStyle = w.moving
      ? '#fef08a'
      : isNeon
        ? 'rgba(56, 189, 248, 0.72)'
        : 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = w.moving ? 2.2 : 1.5;
    ctx.stroke();

    // Square cap blocks on moving gate tips so all Kenney block variants shine
    if (w.moving && sprites.get('blockSquare')) {
      const cap = thick * 0.92;
      if (isHoriz) {
        sprites.draw(ctx, 'blockSquare', w.x + cap * 0.5, w.y + w.h * 0.5, cap, cap);
        sprites.draw(ctx, 'blockSquare', w.x + w.w - cap * 0.5, w.y + w.h * 0.5, cap, cap);
      } else {
        sprites.draw(ctx, 'blockSquare', w.x + w.w * 0.5, w.y + cap * 0.5, cap, cap);
        sprites.draw(ctx, 'blockSquare', w.x + w.w * 0.5, w.y + w.h - cap * 0.5, cap, cap);
      }
    }

    ctx.restore();
    return;
  }

  // Procedural fallback while block sprites load
  const grad = ctx.createLinearGradient(w.x, w.y, w.x + w.w, w.y + w.h);
  if (w.moving) {
    grad.addColorStop(0, '#fbbf24');
    grad.addColorStop(1, '#b45309');
  } else if (isNeon) {
    grad.addColorStop(0, '#1e3a5f');
    grad.addColorStop(1, '#0f2038');
  } else {
    grad.addColorStop(0, '#854d27');
    grad.addColorStop(0.5, '#633719');
    grad.addColorStop(1, '#46240e');
  }
  ctx.fillStyle = grad;
  roundRect(ctx, w.x, w.y, w.w, w.h, 6);
  ctx.fill();

  ctx.strokeStyle = w.moving
    ? '#fef08a'
    : isNeon
      ? 'rgba(56, 189, 248, 0.85)'
      : 'rgba(255, 226, 173, 0.42)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawLaser(ls) {
  const { on, warning } = isLaserActive(ls, levelTime);
  ctx.save();

  // Emitter caps
  for (const [ex, ey] of [[ls.x1, ls.y1], [ls.x2, ls.y2]]) {
    if (!sprites.draw(ctx, 'blockSquare', ex, ey, 18, 18)) {
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(ex, ey, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = on ? '#fb7185' : warning ? '#fbbf24' : '#64748b';
    ctx.beginPath();
    ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (on) {
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(ls.x1, ls.y1);
    ctx.lineTo(ls.x2, ls.y2);
    ctx.stroke();

    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(ls.x1, ls.y1);
    ctx.lineTo(ls.x2, ls.y2);
    ctx.stroke();

    ctx.strokeStyle = '#fff1f2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ls.x1, ls.y1);
    ctx.lineTo(ls.x2, ls.y2);
    ctx.stroke();
  } else if (warning) {
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(ls.x1, ls.y1);
    ctx.lineTo(ls.x2, ls.y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawBumper(b, pulse, isNeon) {
  const r = b.r + pulse * 6;
  ctx.save();
  // Pulse shock ring
  if (pulse > 0.01) {
    ctx.strokeStyle = `rgba(250, 204, 21, ${pulse * 0.8})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + (1 - pulse) * 26, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.arc(b.x + 4, b.y + 6, r, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createRadialGradient(b.x - r * 0.3, b.y - r * 0.3, 3, b.x, b.y, r);
  if (isNeon) {
    grad.addColorStop(0, '#fde047');
    grad.addColorStop(0.55, '#f97316');
    grad.addColorStop(1, '#9a3412');
  } else {
    grad.addColorStop(0, '#fef08a');
    grad.addColorStop(0.55, '#d97706');
    grad.addColorStop(1, '#78350f');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fffbeb';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(b.x - r * 0.28, b.y - r * 0.28, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStar(x, y) {
  const bob = Math.sin(totalTime * 4.2 + x * 0.02) * 3.5;
  const rot = Math.sin(totalTime * 2.5 + y * 0.02) * 0.22;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(rot);

  // Additive sparkle aura + golden halo
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
  g.addColorStop(0, 'rgba(250, 204, 21, 0.72)');
  g.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();

  sprites.draw(ctx, 'spark', 0, 0, 44, 44, { rot: totalTime * 1.4, alpha: 0.42, additive: true });

  if (!sprites.draw(ctx, 'star', 0, 0, 38, 38)) {
    // Procedural 5-point star fallback while loading
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? 15 : 6.8;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.strokeStyle = '#fef9c3';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.restore();
}

function drawMarble() {
  const fallScale = mode === 'falling' ? Math.max(0.05, 1 - ball.fallProgress * 0.92) : 1;
  const hopScale = 1 + ball.z * 0.0085;
  const r = BALL_R * fallScale * hopScale;

  // Ground drop shadow (separates when airborne!)
  if (mode !== 'falling') {
    ctx.save();
    const shScale = Math.max(0.45, 1 - ball.z * 0.008);
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.42 * shScale).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(
      ball.x + 5 + ball.z * 0.28 - tilt.x * 4,
      ball.y + 7 + ball.z * 0.32 - tilt.y * 4,
      BALL_R * shScale * 1.05,
      BALL_R * shScale * 0.88,
      0, 0, Math.PI * 2
    );
    ctx.fill();
    ctx.restore();
  }

  const drawX = ball.x;
  const drawY = ball.y - ball.z * 0.55;

  ctx.save();
  ctx.translate(drawX, drawY);

  // Magnetic brake halo
  const braking = imuBrake || keys.has('ShiftLeft') || keys.has('ShiftRight');
  if (braking && mode === 'playing') {
    ctx.strokeStyle = 'rgba(52, 245, 168, 0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r + 6 + Math.sin(totalTime * 18) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Real Kenney Rolling Ball sprite (switches to ball_red_large while hopping!)
  const isHopping = ball.z > 2;
  const ballKey = isHopping ? 'ballRed' : 'ballBlue';
  const rollAngle = ball.spinX * 0.45 + ball.spinY * 0.45;
  if (sprites.draw(ctx, ballKey, 0, 0, r * 2.08, r * 2.08, { rot: rollAngle })) {
    if (isHopping) {
      sprites.draw(ctx, 'spark', 0, 0, r * 3.1, r * 3.1, { rot: totalTime * 5, alpha: 0.35, additive: true });
    }
    // Crisp overhead metallic specular glint
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.3, -r * 0.32, r * 0.22, r * 0.13, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Procedural metallic chrome sphere fallback while loading
  const grad = ctx.createRadialGradient(-r * 0.34, -r * 0.34, r * 0.1, 0, 0, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.28, '#e2e8f0');
  grad.addColorStop(0.65, '#64748b');
  grad.addColorStop(0.92, '#1e293b');
  grad.addColorStop(1, '#475569');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  const rx = Math.sin(ball.spinX) * r * 0.55;
  const ry = Math.sin(ball.spinY) * r * 0.55;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.beginPath();
  ctx.arc(rx, ry, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.32, -r * 0.34, r * 0.24, r * 0.15, -0.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

// Main RAF loop
let lastNow = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  stepPhysics(dt);
  drawBoard();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
