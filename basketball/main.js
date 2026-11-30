import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const sprites = new SpriteBank('../assets/').load({
  backdrop: 'covers/basketball.jpg',
  ballStd: 'kenney/sports_equip/ball_basket1.png',
  ballMoney: 'kenney/sports_equip/ball_basket2.png',
  fire: 'sprites/fluent/fire.png',
  spark: 'kenney/particles/spark_04.png',
  flare: 'kenney/particles/flare_01.png',
});

const BEST_KEY = 'voicestick_basketball_best_v1';

// 5 iconic perimeter shooting spots (world X in meters, distance Z in meters from hoop)
const SPOTS = [
  { name: '左底角 Left Corner', x: -2.4, z: 5.5 },
  { name: '左翼 45° Left Wing', x: -1.45, z: 6.1 },
  { name: '弧顶中路 Top of Key', x: 0.0, z: 6.4 },
  { name: '右翼 45° Right Wing', x: 1.45, z: 6.1 },
  { name: '右底角 Right Corner', x: 2.4, z: 5.5 },
];

// Hoop world geometry:
// Origin (0, 0, 0) = directly below hoop center on floor
// Hoop ring at y = 3.05m, z = 0, radius = 0.27m (generous arcade fun!)
// Backboard plane at z = -0.34m, x in [-0.95, 0.95], y in [2.85, 4.05]
const RIM_Y = 3.05;
const RIM_R = 0.285;
const BALL_R = 0.125;
const BOARD_Z = -0.36;
const GRAVITY = 9.81;

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const hoopHud = document.getElementById('hoop-hud');
const hoopRack = document.getElementById('hoop-rack');
const hudScore = document.getElementById('hud-score');
const hudTime = document.getElementById('hud-time');
const hudStreak = document.getElementById('hud-streak');
const hudSpot = document.getElementById('hud-spot');
const rackBallsEl = document.getElementById('rack-balls');
const fireBadge = document.getElementById('fire-badge');
const hoopCallout = document.getElementById('hoop-callout');

const startOverlay = document.getElementById('start-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayDesc = document.getElementById('overlay-desc');
const hoopSummary = document.getElementById('hoop-summary');
const btnStart = document.getElementById('btn-start');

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
  active: false,
  timeLeft: 60.0,
  score: 0,
  made: 0,
  attempts: 0,
  streak: 0,
  bestStreak: 0,
  spotIdx: 0,
  ballInRack: 0, // 0..4 (4 = money ball!)

  // Camera smoothly pans to face hoop from current spot
  camX: 0,
  camZ: 7.4,

  // Player aim & charge
  aimOffset: 0, // -1.2..+1.2 horizontal meters at hoop plane
  cradling: false,
  power: 0.25, // 0..1 (sweet spot ~0.68..0.80)
  powerDir: 1,

  // Active balls in flight (supports quick arcade rapid-fire!)
  balls: [],
  netSwish: 0,
  swishFlash: 0,
  swishIsMoney: false,
  rimShake: 0,
  particles: [],
  calloutTimer: 0,

  // IMU state
  imuActive: false,
  imuPrimaryDown: false,
  imuPeakUpGyro: 0,
  imuPitch: 0,
  imuRoll: 0,

  keys: { left: false, right: false },
  t: 0,
};

const shell = new VoiceStickGameShell({
  title: '体感定点投篮',
  subtitle: 'ARCADE HOOPS',
  roles: ['racket'],
  accent: '#fb923c',
  controlsHint: 'VoiceStick: Roll微调左右 · 按住语音键持球向上压腕并在最高点松手投篮 | 键鼠: 鼠标/A·D瞄准 · 空格/左键绿区松开投篮',
  onSample: (sample, role, tracker) => {
    state.imuActive = true;
    state.imuRoll = tracker.roll;
    state.imuPitch = tracker.pitch;
    if (!state.active || !startOverlay.hidden) return;

    const targetAim = Math.max(-0.9, Math.min(0.9, tracker.roll * 1.15));
    state.aimOffset += (targetAim - state.aimOffset) * 0.22;

    if (state.imuPrimaryDown && state.cradling) {
      // Measure upward/forward wrist flick impulse
      const upFlick = Math.max(
        tracker.gyroMag * 0.85,
        Math.abs(tracker.gyro[0]) * 1.15,
        tracker.linAccel[1] * 260,
        tracker.linMag * 180
      );
      if (upFlick > state.imuPeakUpGyro) state.imuPeakUpGyro = upFlick;
      // Map wrist pitch + upward flick cleanly into 0..1 shot arc gauge
      const pitchBoost = Math.max(0, (-tracker.pitch + 0.35) * 0.45);
      const flickPower = Math.min(1.0, (state.imuPeakUpGyro / 330) * 0.82 + pitchBoost * 0.35);
      state.power = Math.max(state.power, Math.min(1, flickPower));
    }
  },
  onButton: ({ button, action }) => {
    if (!state.active || !startOverlay.hidden) return;
    if (button === 'secondary' && action === 'down') {
      state.aimOffset = 0;
      shell.recenter();
      return;
    }
    if (button === 'primary') {
      if (action === 'down') {
        state.imuPrimaryDown = true;
        if (!state.cradling) {
          state.cradling = true;
          state.imuPeakUpGyro = 0;
          state.power = 0.22;
          shell.sfx.tone({ freq: 280, duration: 0.07, gain: 0.07 });
        }
      } else if (action === 'up') {
        state.imuPrimaryDown = false;
        if (state.cradling) {
          state.cradling = false;
          // Forgiving IMU arc mapping centered around sweet spot (0.74)
          const rawP = state.imuPeakUpGyro > 60
            ? Math.max(0.45, Math.min(1.0, 0.44 + (state.imuPeakUpGyro / 360) * 0.46 - state.imuPitch * 0.12))
            : Math.max(0.42, state.power);
          shootBall(rawP, state.aimOffset);
        }
      }
    }
  },
});

function showCallout(text, isSwish = false, dur = 1.35) {
  hoopCallout.textContent = text;
  hoopCallout.className = 'hoop-callout' + (isSwish ? ' swish' : '');
  hoopCallout.hidden = false;
  state.calloutTimer = dur;
}

function updateRackUI() {
  rackBallsEl.innerHTML = '';
  for (let i = 0; i < 5; i++) {
    const pip = document.createElement('div');
    pip.className = 'rack-pip' + (i === 4 ? ' money' : '') + (i < state.ballInRack ? ' used' : '');
    rackBallsEl.appendChild(pip);
  }
  hudSpot.textContent = `${state.spotIdx + 1} / ${SPOTS.length}`;
  fireBadge.hidden = state.streak < 3;
}

function updateHud() {
  hudScore.textContent = String(state.score);
  hudStreak.textContent = String(state.streak);
  hudTime.textContent = state.timeLeft.toFixed(1);
  hudTime.parentElement.classList.toggle('urgent', state.timeLeft <= 10);
  updateRackUI();
}

function spawnParticles(wx, wy, wz, color, count = 14, kind = 'spark') {
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: wx,
      y: wy,
      z: wz,
      vx: (Math.random() - 0.5) * 2.8,
      vy: 0.6 + Math.random() * 2.6,
      vz: (Math.random() - 0.5) * 2.4,
      life: 0.4 + Math.random() * 0.4,
      maxLife: 0.8,
      r: 3 + Math.random() * 4,
      color,
      kind: i % 5 === 0 && kind === 'spark' ? 'flare' : kind,
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 8,
    });
  }
}

function shootBall(power, aimOffset) {
  const spot = SPOTS[state.spotIdx];
  const isMoney = state.ballInRack === 4;
  const isFire = state.streak >= 3;

  // Solve ballistic trajectory from shooter hand (spot.x, 1.85, spot.z) to hoop (aimOffset, RIM_Y, 0)
  // Perfect sweet spot power = 0.74 hits dead-center hoop with high rainbow arc (T = 1.08s)!
  const powerDelta = power - 0.74; // -0.5..+0.26
  const flightTime = 1.06 + powerDelta * 0.14;
  const distScale = 1 + powerDelta * 0.42;

  const startX = spot.x;
  const startY = 1.82;
  const startZ = spot.z;

  const targetX = aimOffset * 0.78;
  const targetZ = 0 - powerDelta * 1.45; // short power falls short (+z), high power goes deep toward backboard (-z)
  const targetY = RIM_Y + 0.08 + powerDelta * 0.85;

  const vx = (targetX - startX) / flightTime;
  const vz = ((targetZ - startZ) * distScale) / flightTime;
  const vy = (targetY - startY + 0.5 * GRAVITY * flightTime * flightTime) / flightTime;

  state.balls.push({
    x: startX,
    y: startY,
    z: startZ,
    vx,
    vy,
    vz,
    prevY: startY,
    spin: 0,
    isMoney,
    isFire,
    touchedRim: false,
    touchedBoard: false,
    scored: false,
    resolved: false,
    age: 0,
  });

  state.attempts++;
  state.ballInRack++;
  if (state.ballInRack >= 5) {
    state.ballInRack = 0;
    state.spotIdx = (state.spotIdx + 1) % SPOTS.length;
  }
  updateHud();
  shell.sfx.whoosh(0.95 + power * 0.35);
}

function handleScore(ball) {
  ball.scored = true;
  ball.resolved = true;
  state.made++;
  state.streak++;
  if (state.streak > state.bestStreak) state.bestStreak = state.streak;

  const swish = !ball.touchedRim && !ball.touchedBoard;
  const bank = ball.touchedBoard && !ball.touchedRim;
  const basePts = ball.isMoney ? 4 : 2;
  const fireMult = state.streak >= 3 ? 2 : 1;
  const swishBonus = swish ? 1 : 0;
  const totalPts = basePts * fireMult + swishBonus;

  state.score += totalPts;
  state.netSwish = 1.0;
  state.swishFlash = swish ? 1.0 : 0.65;
  state.swishIsMoney = ball.isMoney;
  updateHud();

  spawnParticles(0, RIM_Y - 0.15, 0, ball.isMoney ? '#fde047' : (state.streak >= 3 ? '#fb923c' : '#34f5a8'), swish ? 26 : 16, 'spark');
  if (state.streak >= 3) {
    spawnParticles(0, RIM_Y - 0.05, 0, '#fb923c', 8, 'fire');
  }

  if (swish) {
    shell.sfx.noise({ duration: 0.22, filterFreq: 2600, q: 1.5, gain: 0.22 });
    shell.sfx.chime(Math.min(11, state.streak + 2));
    showCallout(
      `${ball.isMoney ? '🌈 花球' : '✨'} SWISH 空心入网！+${totalPts}${state.streak >= 3 ? ' 🔥' : ''}`,
      true,
      1.3
    );
  } else if (bank) {
    shell.sfx.chime(4);
    showCallout(`🎯 打板入筐 BANK SHOT! +${totalPts}`, true, 1.25);
  } else {
    shell.sfx.chime(2);
    showCallout(`🏀 命中！+${totalPts}`, false, 1.0);
  }
}

function handleMiss(ball) {
  if (ball.resolved) return;
  ball.resolved = true;
  if (state.streak >= 3) {
    showCallout('💨 连击中断！继续调整弧线！', false, 1.0);
  }
  state.streak = 0;
  updateHud();
}

function endGame() {
  state.active = false;
  state.cradling = false;
  shell.sfx.fanfare();

  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY) || 0); } catch {}
  const isNew = state.score > best;
  if (isNew) {
    best = state.score;
    try { localStorage.setItem(BEST_KEY, String(best)); } catch {}
  }

  const pct = state.attempts > 0 ? Math.round((state.made / state.attempts) * 100) : 0;
  overlayTitle.textContent = `⏱️ 时间到！总分 ${state.score} 分`;
  overlayDesc.textContent = isNew ? '🏆 刷新街机投篮最高纪录！手感火热！' : '保持绿色完美弧线与连击火焰，再来冲击更高分！';
  hoopSummary.innerHTML = `命中：<strong>${state.made} / ${state.attempts}</strong> (${pct}%) · 最高连中：<strong>${state.bestStreak}</strong><br/>历史最高分：<strong>${best} 分</strong>`;
  hoopSummary.hidden = false;
  btnStart.textContent = '再来一局 60s 🏀';
  startOverlay.hidden = false;
}

function startGame() {
  shell.sfx.ensure();
  state.active = true;
  state.timeLeft = 60.0;
  state.score = 0;
  state.made = 0;
  state.attempts = 0;
  state.streak = 0;
  state.bestStreak = 0;
  state.spotIdx = 0;
  state.ballInRack = 0;
  state.balls = [];
  state.swishFlash = 0;
  state.cradling = false;
  state.aimOffset = 0;
  state.power = 0.25;
  state.camX = SPOTS[0].x * 0.72;

  hoopHud.hidden = false;
  hoopRack.hidden = false;
  startOverlay.hidden = true;
  hoopSummary.hidden = true;
  updateHud();
  showCallout('🏀 60 秒定点投篮开始！', false, 1.4);
}

btnStart.addEventListener('click', startGame);

// Keyboard & Mouse fallback
canvas.addEventListener('pointermove', (e) => {
  if (!state.active || state.imuActive) return;
  const norm = (e.clientX - W * 0.5) / (W * 0.35);
  state.aimOffset = Math.max(-0.9, Math.min(0.9, norm * 0.9));
});

canvas.addEventListener('pointerdown', () => {
  if (!state.active) return;
  shell.sfx.ensure();
  state.cradling = true;
  state.power = 0.25;
  state.powerDir = 1;
});

window.addEventListener('pointerup', () => {
  if (state.active && state.cradling && !state.imuPrimaryDown) {
    state.cradling = false;
    shootBall(state.power, state.aimOffset);
  }
});

window.addEventListener('keydown', (e) => {
  if (!state.active) return;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = true;
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault();
    state.cradling = true;
    state.power = 0.25;
    state.powerDir = 1;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = false;
  if (e.code === 'Space' && state.active && state.cradling && !state.imuPrimaryDown) {
    state.cradling = false;
    shootBall(state.power, state.aimOffset);
  }
});

// Perspective 3D -> 2D projection
function project(wx, wy, wz) {
  const fov = Math.min(W, H) * 0.92;
  const camY = 2.15;
  const dz = state.camZ - wz;
  if (dz <= 0.2) return null;
  const s = fov / dz;
  return {
    x: W * 0.5 + (wx - state.camX) * s,
    y: H * 0.56 - (wy - camY) * s,
    s,
    dz,
  };
}

function update(dt) {
  state.t += dt;
  state.netSwish = Math.max(0, state.netSwish - dt * 2.2);
  state.swishFlash = Math.max(0, state.swishFlash - dt * 1.85);
  state.rimShake = Math.max(0, state.rimShake - dt * 4.5);

  if (state.calloutTimer > 0) {
    state.calloutTimer -= dt;
    if (state.calloutTimer <= 0) hoopCallout.hidden = true;
  }

  // Smooth camera slide toward current shooting spot
  const spot = SPOTS[state.spotIdx];
  state.camX += (spot.x * 0.65 - state.camX) * Math.min(1, dt * 5.5);
  state.camZ += ((spot.z + 1.6) - state.camZ) * Math.min(1, dt * 5.5);

  // Particles
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vy -= (p.kind === 'fire' ? -1.5 : 6.5) * dt;
    if (p.spin) p.rot = (p.rot || 0) + p.spin * dt;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  if (!state.active) return;

  // Countdown
  state.timeLeft = Math.max(0, state.timeLeft - dt);
  hudTime.textContent = state.timeLeft.toFixed(1);
  hudTime.parentElement.classList.toggle('urgent', state.timeLeft <= 10);
  if (state.timeLeft <= 0 && state.balls.every((b) => b.resolved)) {
    endGame();
    return;
  }

  // Keyboard aim
  const dir = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
  if (dir !== 0) {
    state.aimOffset = Math.max(-0.9, Math.min(0.9, state.aimOffset + dir * dt * 1.4));
  }

  // Mouse/Keyboard power bar
  if (state.cradling && !state.imuPrimaryDown) {
    state.power += state.powerDir * dt * 1.25;
    if (state.power >= 1) { state.power = 1; state.powerDir = -1; }
    else if (state.power <= 0.2) { state.power = 0.2; state.powerDir = 1; }
  }

  // Step 3D ball physics
  for (let i = state.balls.length - 1; i >= 0; i--) {
    const b = state.balls[i];
    b.age += dt;
    b.prevY = b.y;
    b.vy -= GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.spin += dt * 10;

    // Flame trail if On Fire!
    if (b.isFire && !b.resolved && Math.random() < dt * 28) {
      state.particles.push({
        x: b.x + (Math.random() - 0.5) * 0.08,
        y: b.y + (Math.random() - 0.5) * 0.08,
        z: b.z,
        vx: (Math.random() - 0.5) * 0.4,
        vy: 0.4 + Math.random() * 0.7,
        vz: 0,
        life: 0.28,
        maxLife: 0.28,
        r: 4 + Math.random() * 3,
        color: Math.random() < 0.5 ? '#f97316' : '#fde047',
        kind: 'fire',
        rot: (Math.random() - 0.5) * 0.6,
        spin: (Math.random() - 0.5) * 2,
      });
    }

    // Backboard collision
    if (b.z - BALL_R < BOARD_Z && b.vz < 0 && Math.abs(b.x) < 0.96 && b.y > 2.82 && b.y < 4.1) {
      b.z = BOARD_Z + BALL_R;
      b.vz = -b.vz * 0.58;
      b.vx *= 0.85;
      b.vy *= 0.85;
      b.touchedBoard = true;
      shell.sfx.hit(0.65);
    }

    // Rim torus collision check
    const radialDist = Math.hypot(b.x, b.z);
    if (Math.abs(b.y - RIM_Y) < BALL_R + 0.04 && Math.abs(radialDist - RIM_R) < BALL_R + 0.025 && !b.scored) {
      const rx = radialDist > 0.001 ? (b.x / radialDist) * RIM_R : RIM_R;
      const rz = radialDist > 0.001 ? (b.z / radialDist) * RIM_R : 0;
      const dx = b.x - rx;
      const dy = b.y - RIM_Y;
      const dz = b.z - rz;
      const d = Math.hypot(dx, dy, dz) || 0.001;
      const minD = BALL_R + 0.02;
      if (d < minD) {
        const nx = dx / d;
        const ny = dy / d;
        const nz = dz / d;
        b.x = rx + nx * minD;
        b.y = RIM_Y + ny * minD;
        b.z = rz + nz * minD;
        const vn = b.vx * nx + b.vy * ny + b.vz * nz;
        if (vn < 0) {
          b.vx -= 1.52 * vn * nx;
          b.vy -= 1.52 * vn * ny;
          b.vz -= 1.52 * vn * nz;
          b.touchedRim = true;
          state.rimShake = 0.8;
          shell.sfx.clang();
        }
      }
    }

    // Score check: crossing downward through hoop cylinder!
    if (!b.scored && b.prevY >= RIM_Y && b.y < RIM_Y && b.vy < 0) {
      if (Math.hypot(b.x, b.z) < RIM_R - BALL_R * 0.15) {
        handleScore(b);
        b.vx *= 0.25;
        b.vz *= 0.25;
      }
    }

    // Floor bounce
    if (b.y < BALL_R) {
      b.y = BALL_R;
      b.vy = -b.vy * 0.55;
      b.vx *= 0.8;
      b.vz *= 0.8;
      if (!b.resolved) handleMiss(b);
      if (Math.abs(b.vy) > 0.8) shell.sfx.hit(0.35);
    }

    if (b.age > 3.6 || b.z < -4.5) {
      if (!b.resolved) handleMiss(b);
      state.balls.splice(i, 1);
    }
  }
}

function drawCourtBackground() {
  // Atmospheric sunset streetball court backdrop (procedural fallback while loading)
  const hasBackdrop = sprites.drawBackdrop(ctx, 'backdrop', W, H, { tint: 'rgba(8, 12, 24, 0.56)' });
  if (!hasBackdrop) {
    // Sunset streetball arena sky
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.65);
    sky.addColorStop(0, '#0f172a');
    sky.addColorStop(0.5, '#3b1d4a');
    sky.addColorStop(0.85, '#9a3412');
    sky.addColorStop(1, '#fb923c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Distant stadium floodlights
    for (const lx of [W * 0.18, W * 0.82]) {
      const g = ctx.createRadialGradient(lx, H * 0.16, 4, lx, H * 0.16, 150);
      g.addColorStop(0, 'rgba(254, 249, 195, 0.72)');
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, H * 0.16, 150, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Hardwood / streetball court floor plane (blends smoothly with sunset backdrop)
  const horizon = project(0, 0, -2.5)?.y ?? H * 0.64;
  const floor = ctx.createLinearGradient(0, horizon, 0, H);
  if (hasBackdrop) {
    floor.addColorStop(0, 'rgba(67, 20, 7, 0.36)');
    floor.addColorStop(0.4, 'rgba(124, 45, 18, 0.56)');
    floor.addColorStop(1, 'rgba(28, 12, 6, 0.82)');
  } else {
    floor.addColorStop(0, '#431407');
    floor.addColorStop(0.35, '#7c2d12');
    floor.addColorStop(1, '#291008');
  }
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizon, W, H - horizon);

  // Painted key & 3-point arc lines on floor
  ctx.strokeStyle = 'rgba(255, 237, 213, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i <= 32; i++) {
    const a = -Math.PI * 0.45 + (i / 32) * Math.PI * 0.9;
    const p = project(Math.sin(a) * 5.6, 0, Math.cos(a) * 5.6);
    if (!p) continue;
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();

  // Shooting spot floor markers
  SPOTS.forEach((sp, idx) => {
    const p = project(sp.x, 0.02, sp.z);
    if (!p) return;
    ctx.fillStyle = idx === state.spotIdx ? 'rgba(251, 146, 60, 0.75)' : 'rgba(255, 255, 255, 0.18)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 0.32 * p.s, 0.12 * p.s, 0, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawHoopAndBackboard(pass) {
  // Pole & Backboard in 'back' pass; Front rim + net strands in 'front' pass
  const shakeX = Math.sin(state.t * 60) * state.rimShake * 0.03;

  if (pass === 'back') {
    // Support stanchion post
    const pTop = project(0, 3.25, BOARD_Z - 0.35);
    const pBot = project(0, 0, BOARD_Z - 0.55);
    if (pTop && pBot) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = Math.max(8, 0.18 * pTop.s);
      ctx.beginPath();
      ctx.moveTo(pBot.x, pBot.y);
      ctx.lineTo(pTop.x, pTop.y);
      ctx.stroke();
    }

    // Glass backboard
    const tl = project(-0.92, 4.02, BOARD_Z);
    const br = project(0.92, 2.86, BOARD_Z);
    if (tl && br) {
      const bw = br.x - tl.x;
      const bh = br.y - tl.y;
      ctx.save();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.18)';
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(tl.x, tl.y, bw, bh, 6);
      ctx.fill();
      ctx.stroke();

      // Inner red shooter's square
      const stl = project(-0.28, 3.48, BOARD_Z);
      const sbr = project(0.28, 3.04, BOARD_Z);
      if (stl && sbr) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 3;
        ctx.strokeRect(stl.x, stl.y, sbr.x - stl.x, sbr.y - stl.y);
      }
      ctx.restore();
    }

    // Back half of orange rim
    const rC = project(shakeX, RIM_Y, 0);
    if (rC) {
      ctx.strokeStyle = '#c2410c';
      ctx.lineWidth = Math.max(4, 0.03 * rC.s);
      ctx.beginPath();
      ctx.ellipse(rC.x, rC.y, RIM_R * rC.s, RIM_R * rC.s * 0.32, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // Dynamic swishing mesh net + front half of rim!
    const rC = project(shakeX, RIM_Y, 0);
    if (rC) {
      const rx = RIM_R * rC.s;
      const ry = RIM_R * rC.s * 0.32;
      const netH = 0.46 * rC.s;
      const swishKick = Math.sin(state.netSwish * Math.PI * 3) * state.netSwish * 16;

      ctx.save();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.84)';
      ctx.lineWidth = 1.6;
      const strands = 9;
      for (let i = 0; i <= strands; i++) {
        const f = i / strands;
        const ang = f * Math.PI;
        const tx = rC.x + Math.cos(ang) * rx;
        const ty = rC.y + Math.sin(ang) * ry;
        const bx = rC.x + Math.cos(ang) * rx * 0.56 + swishKick * (0.4 + Math.sin(ang) * 0.6);
        const by = rC.y + netH - Math.abs(swishKick) * 0.25;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.quadraticCurveTo((tx + bx) / 2 + swishKick * 0.5, (ty + by) / 2, bx, by);
        ctx.stroke();
      }
      // Cross-diamond weave lines
      for (let row = 1; row <= 3; row++) {
        const rf = row / 4;
        const wNow = rx * (1 - rf * 0.44);
        const yNow = rC.y + netH * rf;
        ctx.beginPath();
        ctx.moveTo(rC.x - wNow + swishKick * rf, yNow);
        ctx.lineTo(rC.x + wNow + swishKick * rf, yNow);
        ctx.stroke();
      }

      // Front half of steel rim
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = Math.max(5, 0.036 * rC.s);
      ctx.beginPath();
      ctx.ellipse(rC.x, rC.y, rx, ry, 0, 0, Math.PI);
      ctx.stroke();

      // On-Fire hoop flames when streak >= 3
      if (state.streak >= 3) {
        const fSz = Math.max(22, rx * 0.95);
        const flicker = Math.sin(state.t * 16) * 0.12;
        sprites.draw(ctx, 'fire', rC.x - rx * 0.85, rC.y - fSz * 0.35, fSz, fSz * 1.12, { rot: -0.15 + flicker, alpha: 0.88 });
        sprites.draw(ctx, 'fire', rC.x + rx * 0.85, rC.y - fSz * 0.35, fSz, fSz * 1.12, { rot: 0.15 - flicker, flipX: true, alpha: 0.88 });
        sprites.draw(ctx, 'flare', rC.x, rC.y, rx * 3.2, rx * 2.1, { alpha: 0.28 + Math.sin(state.t * 10) * 0.08, additive: true });
      }

      // Swish / score burst flare + rotating sparks at the rim!
      if (state.swishFlash > 0.02) {
        const sf = state.swishFlash;
        const flareSize = rx * (2.6 + (1 - sf) * 2.8);
        sprites.draw(ctx, 'flare', rC.x, rC.y + netH * 0.25, flareSize, flareSize, { alpha: sf * 0.9, additive: true });
        sprites.draw(ctx, 'spark', rC.x, rC.y + netH * 0.2, flareSize * 0.85, flareSize * 0.85, {
          rot: (1 - sf) * 2.6,
          alpha: sf * 0.85,
          additive: true,
        });
      }
      ctx.restore();
    }
  }
}

function drawBasketballGraphic(px, py, rad, spin, isMoney, isFire) {
  ctx.save();
  ctx.translate(px, py);

  if (isFire) {
    const fg = ctx.createRadialGradient(0, 0, rad * 0.4, 0, 0, rad * 1.9);
    fg.addColorStop(0, 'rgba(253, 224, 71, 0.72)');
    fg.addColorStop(0.5, 'rgba(249, 115, 22, 0.4)');
    fg.addColorStop(1, 'transparent');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(0, 0, rad * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Real Fluent 3D flame behind burning ball + luminous flare
    sprites.draw(ctx, 'fire', 0, -rad * 0.58, rad * 2.25, rad * 2.55, {
      rot: Math.sin(state.t * 18 + px * 0.05) * 0.14,
      alpha: 0.9,
    });
    sprites.draw(ctx, 'flare', 0, 0, rad * 3.4, rad * 3.4, { alpha: 0.45, additive: true });
  }

  // Soft drop glow for 2x Money Ball so it stands out unmistakably!
  if (isMoney) {
    sprites.draw(ctx, 'flare', 0, 0, rad * 3.2, rad * 3.2, { alpha: 0.55, additive: true });
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.92)';
    ctx.lineWidth = Math.max(2, rad * 0.12);
    ctx.beginPath();
    ctx.arc(0, 0, rad * 1.08, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Real rotating Kenney basketball sprites (standard vs 2x Money Ball!)
  const ballKey = isMoney ? 'ballMoney' : 'ballStd';
  const drawn = sprites.draw(ctx, ballKey, 0, 0, rad * 2.12, rad * 2.12, { rot: spin });

  if (drawn) {
    if (isMoney) {
      // Shimmering star glint on 2x Money Ball
      sprites.draw(ctx, 'spark', -rad * 0.34, -rad * 0.34, rad * 1.35, rad * 1.35, {
        rot: -spin * 0.65,
        alpha: 0.82,
        additive: true,
      });
    }
  } else {
    // Procedural fallback only while basketball PNG loads
    ctx.rotate(spin);
    if (isMoney) {
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-rad, -rad, rad * 2, rad * 0.68);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-rad, -rad * 0.32, rad * 2, rad * 0.64);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(-rad, rad * 0.32, rad * 2, rad * 0.68);
    } else {
      const g = ctx.createRadialGradient(-rad * 0.3, -rad * 0.3, rad * 0.1, 0, 0, rad);
      g.addColorStop(0, '#fdba74');
      g.addColorStop(0.45, '#f97316');
      g.addColorStop(1, '#9a3412');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Basketball seam ribs
    ctx.strokeStyle = 'rgba(20, 12, 8, 0.72)';
    ctx.lineWidth = Math.max(1.2, rad * 0.08);
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-rad, 0);
    ctx.lineTo(rad, 0);
    ctx.moveTo(0, -rad);
    ctx.lineTo(0, rad);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAimArcAndMeter() {
  if (!state.active) return;
  const spot = SPOTS[state.spotIdx];

  // Aim preview arc dots toward hoop!
  const aimP = project(state.aimOffset * 0.78, RIM_Y, 0);
  if (aimP) {
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(aimP.x, aimP.y, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Draw preview ball held in bottom foreground!
  const heldP = project(spot.x, 1.48 + (state.cradling ? state.power * 0.35 : 0), spot.z);
  if (heldP) {
    drawBasketballGraphic(
      heldP.x,
      Math.min(H - 85, heldP.y),
      Math.max(24, BALL_R * heldP.s * 0.9),
      state.t * 0.6,
      state.ballInRack === 4,
      state.streak >= 3
    );
  }

  // Shot arc power meter
  const mw = 280;
  const mx = (W - mw) / 2;
  const my = H - 88;
  ctx.save();
  ctx.fillStyle = 'rgba(11, 17, 26, 0.86)';
  ctx.strokeStyle = state.cradling ? '#fb923c' : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(mx - 12, my - 28, mw + 24, 56, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffedd5';
  ctx.font = '700 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    state.cradling
      ? '绿色区域 = 空心完美弧线！松开出手！'
      : `${spot.name} · 按住语音键向上压腕 / 按住空格投篮`,
    W / 2,
    my - 10
  );

  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.roundRect(mx, my, mw, 16, 8);
  ctx.fill();

  // Sweet-spot green window (0.68..0.80)
  ctx.fillStyle = 'rgba(52, 245, 168, 0.42)';
  ctx.fillRect(mx + mw * 0.68, my, mw * 0.12, 16);

  if (state.cradling) {
    const inSweet = state.power >= 0.68 && state.power <= 0.80;
    ctx.fillStyle = inSweet ? '#34f5a8' : '#fb923c';
    ctx.beginPath();
    ctx.roundRect(mx, my, mw * state.power, 16, 8);
    ctx.fill();
  }
  ctx.restore();
}

function render() {
  ctx.save();
  ctx.scale(dpr, dpr);

  drawCourtBackground();
  drawHoopAndBackboard('back');

  // Sort flying balls far-to-near and split behind/in-front of front rim
  const sorted = [...state.balls].sort((a, b) => a.z - b.z);
  for (const b of sorted) {
    if (b.z > 0.05) continue;
    const p = project(b.x, b.y, b.z);
    if (p) drawBasketballGraphic(p.x, p.y, Math.max(5, BALL_R * p.s), b.spin, b.isMoney, b.isFire);
  }

  drawHoopAndBackboard('front');

  for (const b of sorted) {
    if (b.z <= 0.05) continue;
    const p = project(b.x, b.y, b.z);
    if (p) drawBasketballGraphic(p.x, p.y, Math.max(5, BALL_R * p.s), b.spin, b.isMoney, b.isFire);
  }

  // Particles (real fire, spark_04, flare_01 sprites with procedural fallback)
  for (const pt of state.particles) {
    const p = project(pt.x, pt.y, pt.z);
    if (!p) continue;
    const alpha = Math.max(0, pt.life / pt.maxLife);
    let drawn = false;
    if (pt.kind === 'fire') {
      const sz = pt.r * 3.4;
      drawn = sprites.draw(ctx, 'fire', p.x, p.y, sz, sz * 1.15, { rot: pt.rot || 0, alpha });
    } else if (pt.kind === 'flare') {
      const sz = pt.r * 6.5;
      drawn = sprites.draw(ctx, 'flare', p.x, p.y, sz, sz, { rot: pt.rot || 0, alpha, additive: true });
    } else {
      const sz = pt.r * 5.2;
      drawn = sprites.draw(ctx, 'spark', p.x, p.y, sz, sz, { rot: pt.rot || 0, alpha, additive: true });
    }
    if (!drawn) {
      ctx.save();
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;

  drawAimArcAndMeter();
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
requestAnimationFrame(loop);
