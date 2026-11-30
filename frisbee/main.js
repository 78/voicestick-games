import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const sprites = new SpriteBank('../assets/').load({
  bgGrass: 'kenney/backgrounds/backgroundColorGrass.png',
  clouds: 'kenney/backgrounds/cloudLayer1.png',
  hills: 'kenney/backgrounds/hills.png',
  frisbee: 'sprites/fluent/frisbee.png',
  dog: 'sprites/fluent/dog.png',
  star: 'kenney/particles/star_01.png',
  spark: 'kenney/particles/spark_04.png',
});

const BEST_KEY = 'voicestick_frisbee_best_v1';
const TOTAL_THROWS = 10;

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const frisbeeHud = document.getElementById('frisbee-hud');
const frisbeeBank = document.getElementById('frisbee-bank');
const hudScore = document.getElementById('hud-score');
const hudThrow = document.getElementById('hud-throw');
const hudRings = document.getElementById('hud-rings');
const hudWind = document.getElementById('hud-wind');
const bankValEl = document.getElementById('bank-val');
const calloutEl = document.getElementById('frisbee-callout');

const startOverlay = document.getElementById('start-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayDesc = document.getElementById('overlay-desc');
const summaryEl = document.getElementById('frisbee-summary');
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
  throwNum: 1,
  score: 0,
  ringsCleared: 0,
  dogCatches: 0,
  phase: 'aim', // 'aim' | 'charging' | 'flying' | 'resolve'
  resolveTimer: 0,

  // Course for current throw
  wind: 0, // m/s lateral (-5..+5)
  rings: [],
  dogZone: { x: 0, z: 48, r: 4.8 },
  dog: { x: 0, y: 0, z: 48, jumpY: 0, caught: false, wag: 0, facing: 1 },

  // Player throw controls
  bank: 0, // -1 (left hyzer) .. +1 (right anhyzer)
  aimYaw: 0, // -0.28 .. +0.28 rad
  power: 0.72,
  powerDir: 1,

  // Flying disc 3D physics (origin: x=0, y=1.4m, z=0 -> forward +Z up to 65m)
  disc: null,
  trail: [],
  throwRingsHit: 0,

  // IMU state
  imuActive: false,
  imuPrimaryDown: false,
  imuPeakWhip: 0,
  imuRoll: 0,
  imuPitch: 0,

  keys: { left: false, right: false, up: false, down: false },
  particles: [],
  ringFlashes: [],
  cloudScroll: 0,
  clouds: Array.from({ length: 6 }, (_, i) => ({
    x: (i / 6) * 1.2 - 0.1,
    y: 0.09 + (i % 3) * 0.075,
    scale: 0.75 + (i % 3) * 0.35,
  })),
  calloutTimer: 0,
  t: 0,
};

const shell = new VoiceStickGameShell({
  title: '海滨极限飞盘',
  subtitle: 'SKY FRISBEE',
  roles: ['racket'],
  accent: '#2dd4bf',
  controlsHint: 'VoiceStick: Roll调节倾角弧线 · 按住语音键反手横甩松手掷出 | 键鼠: 鼠标/A·D调弧线 · 空格/左键蓄力松手掷出',
  onSample: (sample, role, tracker) => {
    state.imuActive = true;
    state.imuRoll = tracker.roll;
    state.imuPitch = tracker.pitch;
    if (!state.active || !startOverlay.hidden) return;

    if (state.phase === 'aim' || state.phase === 'charging') {
      const targetBank = Math.max(-1, Math.min(1, tracker.roll * 1.35));
      state.bank += (targetBank - state.bank) * 0.22;
      state.aimYaw = Math.max(-0.24, Math.min(0.24, tracker.yaw * 0.35 - state.bank * 0.12));

      if (state.phase === 'charging' && state.imuPrimaryDown) {
        // Backhand horizontal whip speed (gyro Y yaw sweep + total gyroMag + linear accel)
        const whip = Math.max(Math.abs(tracker.gyro[1]) * 1.15, tracker.gyroMag * 0.85, tracker.linMag * 190);
        if (whip > state.imuPeakWhip) state.imuPeakWhip = whip;
        state.power = Math.max(0.35, Math.min(1.0, 0.32 + (state.imuPeakWhip / 360) * 0.68));
      }
    }
  },
  onButton: ({ button, action }) => {
    if (!state.active || !startOverlay.hidden) return;
    if (button === 'secondary' && action === 'down') {
      state.bank = 0;
      state.aimYaw = 0;
      shell.recenter();
      return;
    }
    if (button === 'primary') {
      if (action === 'down') {
        state.imuPrimaryDown = true;
        if (state.phase === 'aim') {
          state.phase = 'charging';
          state.imuPeakWhip = 0;
          state.power = 0.45;
          shell.sfx.tone({ freq: 360, duration: 0.07, gain: 0.07 });
        }
      } else if (action === 'up') {
        state.imuPrimaryDown = false;
        if (state.phase === 'charging') {
          const p = state.imuPeakWhip > 55 ? Math.max(0.42, Math.min(1.0, 0.38 + (state.imuPeakWhip / 350) * 0.62)) : state.power;
          launchDisc(p, state.bank, state.aimYaw);
        }
      }
    }
  },
});

function showCallout(text, gold = false, dur = 1.6) {
  calloutEl.textContent = text;
  calloutEl.className = 'frisbee-callout' + (gold ? ' gold' : '');
  calloutEl.hidden = false;
  state.calloutTimer = dur;
}

function setupCourseForThrow(num) {
  // Progressive coastal wind & floating ring challenge!
  const windMax = Math.min(4.8, 1.2 + num * 0.38);
  state.wind = (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * (windMax - 0.8));
  if (num === 1) state.wind = 1.4; // friendly gentle breeze on throw 1

  const curveBias = (num % 2 === 0 ? 1 : -1) * (2.5 + Math.min(4.5, num * 0.45));
  const moveSpeed = num >= 4 ? 0.55 + num * 0.08 : 0;

  state.rings = [
    {
      baseX: curveBias * 0.35,
      x: curveBias * 0.35,
      y: 3.1 + (num % 3) * 0.45,
      z: 18,
      r: 2.35,
      pts: 150,
      amp: num >= 5 ? 2.4 : 0,
      phase: 0.4,
      speed: moveSpeed,
      hit: false,
      color: '#2dd4bf',
    },
    {
      baseX: curveBias * 0.95,
      x: curveBias * 0.95,
      y: 3.5 + ((num + 1) % 3) * 0.4,
      z: 32,
      r: 2.25,
      pts: 250,
      amp: num >= 4 ? 3.2 : 0,
      phase: 1.9,
      speed: moveSpeed * 1.15,
      hit: false,
      color: '#38bdf8',
    },
    {
      baseX: curveBias * 1.15,
      x: curveBias * 1.15,
      y: 2.7,
      z: 44,
      r: 2.2,
      pts: 350,
      amp: num >= 7 ? 3.5 : 0,
      phase: 3.2,
      speed: moveSpeed * 1.25,
      hit: false,
      color: '#facc15',
    },
  ];

  const dogX = curveBias * 0.9 + (Math.random() - 0.5) * 3.5;
  const dogZ = 48 + (num % 3) * 3;
  state.dogZone = { x: dogX, z: dogZ, r: 5.2 };
  state.dog = { x: dogX, y: 0, z: dogZ, jumpY: 0, caught: false, wag: 0, facing: dogX >= 0 ? -1 : 1 };

  state.disc = null;
  state.trail = [];
  state.throwRingsHit = 0;
  state.phase = 'aim';
  updateHud();
}

function updateHud() {
  hudScore.textContent = String(state.score);
  hudThrow.textContent = `${state.throwNum} / ${TOTAL_THROWS}`;
  hudRings.textContent = String(state.ringsCleared);
  const wArrow = state.wind >= 0 ? '→ 右侧风' : '← 左侧风';
  hudWind.textContent = `🌬 海风：${wArrow} ${Math.abs(state.wind).toFixed(1)} m/s`;

  const deg = Math.round(state.bank * 38);
  const tag = Math.abs(deg) < 5 ? '平飞 Straight' : deg < 0 ? '左弧 Hyzer ↶' : '右弧 Anhyzer ↷';
  bankValEl.textContent = `${tag} ${deg > 0 ? '+' : ''}${deg}°`;
}

// Shared aerodynamic step so trajectory preview matches real disc flight!
function stepDiscAero(d, wind, dt) {
  const speed = Math.hypot(d.vx, d.vz);
  // Aerodynamic hyzer/anhyzer curve acceleration driven by disc bank angle & airspeed
  const curveAccel = d.bank * (4.8 + speed * 0.24);
  // Crosswind drift pushes disc laterally
  const windAccel = wind * 0.82;
  // Aerodynamic lift slows gravity dramatically while disc spins fast!
  const lift = Math.min(7.8, speed * 0.34 * d.spin);
  const netGravity = 9.2 - lift;

  d.vx += (curveAccel + windAccel) * dt;
  d.vy -= netGravity * dt;
  // Mild air drag
  const drag = 1 - 0.14 * dt;
  d.vx *= drag;
  d.vz *= drag;
  d.spin = Math.max(0.25, d.spin - dt * 0.16);

  d.x += d.vx * dt;
  d.y += d.vy * dt;
  d.z += d.vz * dt;
}

function createDiscState(power, bank, aimYaw) {
  const speed = 17.5 + power * 13.5; // 17.5 .. 31 m/s
  // Launch slight counter-angle naturally if banked hard so sweeping curve looks gorgeous!
  const yaw = aimYaw - bank * 0.26;
  return {
    x: 0,
    y: 1.55,
    z: 1.2,
    vx: Math.sin(yaw) * speed,
    vy: 2.3 + power * 2.1,
    vz: Math.cos(yaw) * speed,
    bank,
    spin: 1.0,
    rot: 0,
    age: 0,
  };
}

function launchDisc(power, bank, aimYaw) {
  state.disc = createDiscState(power, bank, aimYaw);
  state.trail = [];
  state.throwRingsHit = 0;
  state.phase = 'flying';
  shell.sfx.whoosh(1.0 + power * 0.55);
}

function spawnParticles(wx, wy, wz, color, count = 18) {
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: wx,
      y: wy,
      z: wz,
      vx: (Math.random() - 0.5) * 6,
      vy: (Math.random() - 0.3) * 5,
      vz: (Math.random() - 0.5) * 4,
      life: 0.45 + Math.random() * 0.4,
      maxLife: 0.85,
      r: 3 + Math.random() * 4,
      color,
      kind: i % 2 === 0 ? 'star' : 'spark',
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 7,
    });
  }
}

function finishThrow(caughtByDog) {
  state.phase = 'resolve';
  state.resolveTimer = 1.45;
  if (caughtByDog) {
    state.dog.caught = true;
    state.dogCatches++;
    const bonus = state.throwRingsHit >= 2 ? 500 : 320;
    state.score += bonus;
    spawnParticles(state.dog.x, state.dog.jumpY + 1.2, state.dog.z, '#fde047', 28);
    shell.sfx.fanfare();
    showCallout(`🐕 萌犬飞身接盘！+${bonus}${state.throwRingsHit >= 2 ? ' 完美穿环连击！' : ''}`, true, 1.5);
  } else if (state.throwRingsHit === 0) {
    shell.sfx.splash();
    showCallout('🌊 飞盘落海/沙滩！看准风向调倾角再来！', false, 1.3);
  } else {
    showCallout(`✨ 穿越 ${state.throwRingsHit} 道光环！准备下一轮`, false, 1.2);
  }
  updateHud();
}

function finishSession() {
  state.active = false;
  shell.sfx.fanfare();

  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY) || 0); } catch {}
  const isNew = state.score > best;
  if (isNew) {
    best = state.score;
    try { localStorage.setItem(BEST_KEY, String(best)); } catch {}
  }

  overlayTitle.textContent = `🥏 10 轮挑战完成 · ${state.score} 分！`;
  overlayDesc.textContent = isNew ? '🏆 恭喜刷新海滨飞盘最高纪录！气动大师！' : '善用 Roll 倾角切风画弧，一盘连穿 3 环 + 萌犬接盘可冲超高分！';
  summaryEl.innerHTML = `总穿环：<strong>${state.ringsCleared}</strong> 个 · 萌犬飞身接盘：<strong>${state.dogCatches}</strong> 次<br/>历史最高分：<strong>${best} 分</strong>`;
  summaryEl.hidden = false;
  btnStart.textContent = '再玩 10 轮 🥏';
  startOverlay.hidden = false;
}

function startGame() {
  shell.sfx.ensure();
  state.active = true;
  state.throwNum = 1;
  state.score = 0;
  state.ringsCleared = 0;
  state.dogCatches = 0;
  state.bank = 0;
  state.aimYaw = 0;
  state.power = 0.72;

  frisbeeHud.hidden = false;
  frisbeeBank.hidden = false;
  startOverlay.hidden = true;
  summaryEl.hidden = true;
  setupCourseForThrow(1);
  showCallout('🥏 第 1 轮：观察海风，甩出弧线穿环！', false, 1.8);
}

btnStart.addEventListener('click', startGame);

// Mouse & Keyboard fallback
canvas.addEventListener('pointermove', (e) => {
  if (!state.active || state.imuActive) return;
  if (state.phase === 'aim' || state.phase === 'charging') {
    const norm = (e.clientX - W * 0.5) / (W * 0.36);
    state.bank = Math.max(-1, Math.min(1, norm));
    state.aimYaw = Math.max(-0.22, Math.min(0.22, -state.bank * 0.1));
    updateHud();
  }
});

canvas.addEventListener('pointerdown', () => {
  if (!state.active || state.phase !== 'aim') return;
  shell.sfx.ensure();
  state.phase = 'charging';
  state.power = 0.32;
  state.powerDir = 1;
});

window.addEventListener('pointerup', () => {
  if (state.active && state.phase === 'charging' && !state.imuPrimaryDown) {
    launchDisc(state.power, state.bank, state.aimYaw);
  }
});

window.addEventListener('keydown', (e) => {
  if (!state.active) return;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = true;
  if (e.code === 'Space' && !e.repeat && state.phase === 'aim') {
    e.preventDefault();
    state.phase = 'charging';
    state.power = 0.32;
    state.powerDir = 1;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = false;
  if (e.code === 'Space' && state.active && state.phase === 'charging' && !state.imuPrimaryDown) {
    launchDisc(state.power, state.bank, state.aimYaw);
  }
});

// Perspective projection (camera at x=0, y=2.5, z=-3 looking down +Z)
function project(wx, wy, wz) {
  const dz = wz + 3.4;
  if (dz <= 0.3) return null;
  const fov = Math.min(W, H) * 0.88;
  const s = fov / dz;
  return {
    x: W * 0.5 + wx * s,
    y: H * 0.50 - (wy - 2.65) * s,
    s,
    dz,
  };
}

function update(dt) {
  state.t += dt;

  // Drift clouds with wind (both parallax cloud layer & procedural fallback)
  state.cloudScroll -= (state.wind * 16 + 10) * dt;
  for (const c of state.clouds) {
    c.x += (state.wind * 0.008 + 0.005) * dt;
    if (c.x > 1.25) c.x = -0.25;
    if (c.x < -0.25) c.x = 1.25;
  }

  if (state.calloutTimer > 0) {
    state.calloutTimer -= dt;
    if (state.calloutTimer <= 0) calloutEl.hidden = true;
  }

  // Particles
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vy -= 7.5 * dt;
    if (p.spin) p.rot = (p.rot || 0) + p.spin * dt;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  // Ring pass sparkle flashes
  for (let i = state.ringFlashes.length - 1; i >= 0; i--) {
    state.ringFlashes[i].life -= dt;
    if (state.ringFlashes[i].life <= 0) state.ringFlashes.splice(i, 1);
  }

  // Animate floating rings
  for (const rg of state.rings) {
    if (rg.amp > 0) {
      rg.x = rg.baseX + Math.sin(state.t * rg.speed + rg.phase) * rg.amp;
    }
  }

  if (!state.active) return;

  // Keyboard bank adjustment
  const dir = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
  if (dir !== 0 && (state.phase === 'aim' || state.phase === 'charging')) {
    state.bank = Math.max(-1, Math.min(1, state.bank + dir * dt * 1.45));
    state.aimYaw = Math.max(-0.22, Math.min(0.22, -state.bank * 0.1));
    updateHud();
  }

  if (state.imuActive && (state.phase === 'aim' || state.phase === 'charging')) {
    updateHud();
  }

  if (state.phase === 'charging' && !state.imuPrimaryDown) {
    state.power += state.powerDir * dt * 1.05;
    if (state.power >= 1) { state.power = 1; state.powerDir = -1; }
    else if (state.power <= 0.30) { state.power = 0.30; state.powerDir = 1; }
  }

  // Beach dog eagerly tracks incoming disc inside its catch zone!
  state.dog.wag += dt * 14;
  if (state.disc && state.phase === 'flying') {
    const d = state.disc;
    const prevZ = d.z;
    stepDiscAero(d, state.wind, dt);
    d.rot += dt * 24;
    d.age += dt;

    state.trail.push({ x: d.x, y: d.y, z: d.z });
    if (state.trail.length > 52) state.trail.shift();

    // Dog runs toward disc X clamped within catch zone!
    const desiredDogX = Math.max(
      state.dogZone.x - state.dogZone.r * 0.82,
      Math.min(state.dogZone.x + state.dogZone.r * 0.82, d.x)
    );
    const dogDx = desiredDogX - state.dog.x;
    if (Math.abs(dogDx) > 0.08) state.dog.facing = dogDx > 0 ? 1 : -1;
    state.dog.x += dogDx * Math.min(1, dt * 6);

    // Check passing through each target ring!
    for (const rg of state.rings) {
      if (rg.hit) continue;
      if (prevZ <= rg.z && d.z >= rg.z) {
        const dist = Math.hypot(d.x - rg.x, d.y - rg.y);
        if (dist <= rg.r + 0.55) {
          rg.hit = true;
          state.throwRingsHit++;
          state.ringsCleared++;
          const comboMult = state.throwRingsHit;
          const pts = rg.pts * comboMult;
          state.score += pts;
          updateHud();
          spawnParticles(rg.x, rg.y, rg.z, rg.color, 24);
          state.ringFlashes.push({ x: rg.x, y: rg.y, z: rg.z, r: rg.r, life: 0.65, maxLife: 0.65 });
          shell.sfx.chime(state.throwRingsHit * 3 + 2);
          showCallout(`✨ 穿环 x${comboMult}！+${pts}`, comboMult >= 2, 1.15);
        }
      }
    }

    // Check mid-air beach dog catch!
    const distToZone = Math.hypot(d.x - state.dogZone.x, d.z - state.dogZone.z);
    if (distToZone <= state.dogZone.r && d.y <= 2.35 && d.y >= 0.15 && d.z > state.dogZone.z - state.dogZone.r) {
      state.dog.x = d.x;
      state.dog.z = d.z;
      state.dog.jumpY = Math.max(0.5, d.y - 0.5);
      finishThrow(true);
      return;
    }

    // Ground/ocean landing or out of bounds
    if (d.y <= 0.1 || d.z > 68 || d.age > 4.5) {
      d.y = 0.1;
      finishThrow(false);
    }
  } else if (state.phase === 'resolve') {
    state.dog.jumpY = Math.max(0, state.dog.jumpY - dt * 2.2);
    state.resolveTimer -= dt;
    if (state.resolveTimer <= 0) {
      if (state.throwNum >= TOTAL_THROWS) {
        finishSession();
      } else {
        state.throwNum++;
        setupCourseForThrow(state.throwNum);
      }
    }
  }
}

function drawCoastalScenery() {
  const horizonY = H * 0.50;

  // Bright coastal sky base
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 12);
  sky.addColorStop(0, '#0284c7');
  sky.addColorStop(0.52, '#38bdf8');
  sky.addColorStop(0.86, '#bae6fd');
  sky.addColorStop(1, '#fef9c3');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizonY + 14);

  // Scenic sunlit grass/sky parallax backdrop (Kenney backgroundColorGrass.png)
  const hasBgGrass = sprites.drawParallax(
    ctx,
    'bgGrass',
    state.bank * 36,
    horizonY - H * 0.68,
    W,
    H * 1.18,
    { alpha: 0.96 }
  );

  // Warm coastal sun glow
  const sx = W * 0.82;
  const sy = H * 0.17;
  const sunGlow = ctx.createRadialGradient(sx, sy, 10, sx, sy, 125);
  sunGlow.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
  sunGlow.addColorStop(0.4, 'rgba(253, 224, 71, 0.36)');
  sunGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sx, sy, 125, 0, Math.PI * 2);
  ctx.fill();

  // Drifting wind-driven parallax cloud layer (procedural cloud fallback while loading)
  const hasClouds = sprites.drawParallax(
    ctx,
    'clouds',
    state.cloudScroll,
    horizonY - H * 0.35,
    W,
    H * 0.28,
    { alpha: 0.78 }
  );
  if (!hasClouds) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    for (const c of state.clouds) {
      const cx = c.x * W;
      const cy = c.y * H;
      const r = 24 * c.scale;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.9, cy - r * 0.25, r * 0.85, 0, Math.PI * 2);
      ctx.arc(cx + r * 1.7, cy + r * 0.05, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Rolling distant coastal hills parallax layer (Kenney hills.png)
  sprites.drawParallax(
    ctx,
    'hills',
    state.bank * 18 + state.t * 2.5,
    horizonY - H * 0.17,
    W,
    H * 0.20,
    { alpha: 0.76 }
  );

  // Sparkling turquoise coastal ocean flanking the sunlit park & beach peninsula
  const sea = ctx.createLinearGradient(0, horizonY, 0, H * 0.74);
  if (hasBgGrass) {
    sea.addColorStop(0, 'rgba(2, 132, 199, 0.45)');
    sea.addColorStop(0.55, 'rgba(13, 148, 136, 0.42)');
    sea.addColorStop(1, 'rgba(45, 212, 191, 0.22)');
  } else {
    sea.addColorStop(0, '#0284c7');
    sea.addColorStop(0.5, '#0d9488');
    sea.addColorStop(1, '#2dd4bf');
  }
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizonY, W, H * 0.26);

  // Sandy coastal peninsula / beach stretching toward horizon!
  const beachFarL = project(-18, 0, 62);
  const beachFarR = project(18, 0, 62);
  const beachNearL = project(-20, 0, 0.5);
  const beachNearR = project(20, 0, 0.5);
  if (beachFarL && beachFarR && beachNearL && beachNearR) {
    const sand = ctx.createLinearGradient(0, horizonY, 0, H);
    sand.addColorStop(0, '#fde68a');
    sand.addColorStop(0.45, '#fcd34d');
    sand.addColorStop(1, '#d97706');
    ctx.fillStyle = sand;
    ctx.beginPath();
    ctx.moveTo(beachFarL.x, beachFarL.y);
    ctx.lineTo(beachFarR.x, beachFarR.y);
    ctx.lineTo(beachNearR.x, H);
    ctx.lineTo(beachNearL.x, H);
    ctx.closePath();
    ctx.fill();

    // Surf foam lines along left & right shore edges
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(beachFarL.x, beachFarL.y);
    ctx.lineTo(beachNearL.x, H);
    ctx.moveTo(beachFarR.x, beachFarR.y);
    ctx.lineTo(beachNearR.x, H);
    ctx.stroke();
  }

  // Waving Wind-Sock on left beach pole!
  const poleBase = project(-7.6, 0, 12);
  const poleTop = project(-7.6, 4.6, 12);
  if (poleBase && poleTop) {
    ctx.save();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(poleBase.x, poleBase.y);
    ctx.lineTo(poleTop.x, poleTop.y);
    ctx.stroke();

    const dir = state.wind >= 0 ? 1 : -1;
    const strength = Math.min(1, Math.abs(state.wind) / 4.5);
    const sockLen = 28 + strength * 42;
    const flutter = Math.sin(state.t * (7 + strength * 8)) * (4 + strength * 6);

    for (let seg = 0; seg < 4; seg++) {
      const f0 = seg / 4;
      const f1 = (seg + 1) / 4;
      const x0 = poleTop.x + dir * sockLen * f0;
      const y0 = poleTop.y + (1 - strength) * 16 * f0 + flutter * f0;
      const x1 = poleTop.x + dir * sockLen * f1;
      const y1 = poleTop.y + (1 - strength) * 16 * f1 + flutter * f1;
      const h0 = 9 * (1 - f0 * 0.45);
      const h1 = 9 * (1 - f1 * 0.45);
      ctx.fillStyle = seg % 2 === 0 ? '#f97316' : '#ffffff';
      ctx.beginPath();
      ctx.moveTo(x0, y0 - h0);
      ctx.lineTo(x1, y1 - h1);
      ctx.lineTo(x1, y1 + h1);
      ctx.lineTo(x0, y0 + h0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawDogAndCatchZone() {
  const zc = project(state.dogZone.x, 0.04, state.dogZone.z);
  if (zc) {
    const rx = state.dogZone.r * zc.s;
    const ry = rx * 0.25;
    ctx.save();
    ctx.fillStyle = state.dog.caught ? 'rgba(250, 204, 21, 0.36)' : 'rgba(20, 184, 166, 0.28)';
    ctx.strokeStyle = state.dog.caught ? '#fde047' : '#2dd4bf';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(zc.x, zc.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '800 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🐕 萌犬接盘加分区', zc.x, zc.y + ry + 14);
    ctx.restore();
  }

  // Real leaping beach dog sprite in the catch zone (procedural fallback while loading)
  const dogGround = project(state.dog.x, 0.05, state.dog.z);
  const dp = project(state.dog.x, state.dog.jumpY + 0.55, state.dog.z);
  if (dp) {
    if (dogGround) {
      const shScale = Math.max(0.45, 1 - state.dog.jumpY * 0.25);
      ctx.save();
      ctx.fillStyle = `rgba(15, 23, 42, ${(0.28 * shScale).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(dogGround.x, dogGround.y, Math.max(12, dp.s * 1.15 * shScale), Math.max(4, dp.s * 0.34 * shScale), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const dogSize = Math.max(44, dp.s * 3.35);
    const hop = Math.abs(Math.sin(state.dog.wag * 0.55)) * (state.phase === 'flying' ? 5.5 : 2.2);
    const leapRot = state.dog.jumpY > 0.05
      ? (state.dog.facing > 0 ? -0.22 : 0.22) * Math.min(1, state.dog.jumpY)
      : Math.sin(state.dog.wag * 0.6) * 0.05;

    if (sprites.draw(ctx, 'dog', dp.x, dp.y - dogSize * 0.16 - hop, dogSize, dogSize, {
      flipX: state.dog.facing > 0,
      rot: leapRot,
    })) {
      if (state.dog.caught) {
        sprites.draw(ctx, 'star', dp.x + (state.dog.facing > 0 ? dogSize * 0.3 : -dogSize * 0.3), dp.y - dogSize * 0.55, dogSize * 0.85, dogSize * 0.85, {
          rot: state.t * 3,
          alpha: 0.9,
          additive: true,
        });
      }
    } else {
      const sc = Math.max(0.45, dp.s * 0.055);
      ctx.save();
      ctx.translate(dp.x, dp.y);
      ctx.scale(sc, sc);
      // Tail wag
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-12, -2);
      ctx.lineTo(-22, -12 + Math.sin(state.dog.wag) * 7);
      ctx.stroke();
      // Body
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      // Head
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(13, -9, 9, 0, Math.PI * 2);
      ctx.fill();
      // Floppy ear
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.ellipse(9, -7, 3.5, 6, 0.2, 0, Math.PI * 2);
      ctx.fill();
      // Eye & nose
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(16, -11, 1.8, 0, Math.PI * 2);
      ctx.arc(21, -8, 2.2, 0, Math.PI * 2);
      ctx.fill();
      // Legs
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-9, 7); ctx.lineTo(-10, 17);
      ctx.moveTo(8, 7); ctx.lineTo(10, 17);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawRings() {
  // Draw far-to-near
  const ordered = [...state.rings].sort((a, b) => b.z - a.z);
  for (const rg of ordered) {
    const p = project(rg.x, rg.y, rg.z);
    if (!p) continue;
    const rad = rg.r * p.s;
    ctx.save();
    ctx.globalAlpha = rg.hit ? 0.28 : 0.95;
    ctx.strokeStyle = rg.hit ? '#34f5a8' : rg.color;
    ctx.lineWidth = Math.max(3, rad * 0.14);
    ctx.shadowColor = rg.color;
    ctx.shadowBlur = rg.hit ? 4 : 18;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rad, rad * 0.92, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Inner bright core ring
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.2, rad * 0.045);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rad, rad * 0.92, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (!rg.hit) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 ${Math.max(10, Math.round(rad * 0.34))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`+${rg.pts}`, p.x, p.y - rad - 6);
    }
    ctx.restore();
  }
}

function drawDiscGraphic(x, y, rad, bank, rot) {
  ctx.save();
  ctx.translate(x, y);
  const bankRot = bank * 0.62 + Math.sin(rot * 0.55) * 0.06;

  // Real 3D flying disc sprite scaled in perspective & rotated with bank roll!
  const w = rad * 2.4;
  const h = rad * 1.95;
  if (sprites.draw(ctx, 'frisbee', 0, 0, w, h, { rot: bankRot })) {
    // Subtle spinning wind glint across disc rim
    const gx = Math.cos(rot) * rad * 0.45;
    const gy = Math.sin(rot) * rad * 0.14;
    sprites.draw(ctx, 'spark', gx, gy, rad * 1.05, rad * 1.05, { rot: -rot * 0.4, alpha: 0.42, additive: true });
    ctx.restore();
    return;
  }

  ctx.rotate(bank * 0.55);

  // Procedural fallback only while frisbee PNG loads
  const g = ctx.createLinearGradient(-rad, 0, rad, 0);
  g.addColorStop(0, '#0d9488');
  g.addColorStop(0.5, '#5eead4');
  g.addColorStop(1, '#f43f5e');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, rad, rad * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, rad * 0.09);
  ctx.beginPath();
  ctx.ellipse(0, 0, rad * 0.72, rad * 0.21, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Spinning graphic stripe
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(Math.cos(rot) * rad * 0.55, Math.sin(rot) * rad * 0.14, Math.max(1.8, rad * 0.11), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawAimPreviewAndPower() {
  if (!state.active || (state.phase !== 'aim' && state.phase !== 'charging')) return;

  // Simulate curved preview trajectory so player sees exact bank + wind curve!
  const sim = createDiscState(state.power, state.bank, state.aimYaw);
  ctx.save();
  for (let i = 0; i < 24; i++) {
    stepDiscAero(sim, state.wind, 0.065);
    if (sim.y < 0.1) break;
    const p = project(sim.x, sim.y, sim.z);
    if (!p) continue;
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.82 - i * 0.03).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(2, 5.5 - i * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Held disc in foreground visibly tilting with wrist roll!
  drawDiscGraphic(W * 0.5, H - 122, 46, state.bank, state.t * 3);

  // Power bar
  const mw = 270;
  const mx = (W - mw) / 2;
  const my = H - 82;
  ctx.save();
  ctx.fillStyle = 'rgba(10, 20, 32, 0.84)';
  ctx.strokeStyle = state.phase === 'charging' ? '#2dd4bf' : 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(mx - 12, my - 26, mw + 24, 52, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ccfbf1';
  ctx.font = '700 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    state.phase === 'charging'
      ? `掷盘力度 ${Math.round(state.power * 100)}% — 松开甩出弧线飞盘！`
      : '调整倾角对齐光环 · 按住语音键横甩 / 空格蓄力掷出',
    W / 2,
    my - 8
  );

  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.roundRect(mx, my, mw, 14, 7);
  ctx.fill();

  const pg = ctx.createLinearGradient(mx, 0, mx + mw, 0);
  pg.addColorStop(0, '#38bdf8');
  pg.addColorStop(0.7, '#2dd4bf');
  pg.addColorStop(1, '#facc15');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.roundRect(mx, my, mw * state.power, 14, 7);
  ctx.fill();
  ctx.restore();
}

function render() {
  ctx.save();
  ctx.scale(dpr, dpr);

  drawCoastalScenery();
  drawDogAndCatchZone();
  drawRings();

  // Disc ribbon trail
  if (state.trail.length > 1) {
    ctx.save();
    for (let i = 1; i < state.trail.length; i++) {
      const a = project(state.trail[i - 1].x, state.trail[i - 1].y, state.trail[i - 1].z);
      const b = project(state.trail[i].x, state.trail[i].y, state.trail[i].z);
      if (!a || !b) continue;
      const frac = i / state.trail.length;
      ctx.strokeStyle = `rgba(94, 234, 212, ${(frac * 0.78).toFixed(2)})`;
      ctx.lineWidth = Math.max(1.5, frac * 7);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Flying disc & ground shadow
  if (state.disc) {
    const sh = project(state.disc.x, 0.05, state.disc.z);
    if (sh) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(sh.x, sh.y, Math.max(4, 0.55 * sh.s), Math.max(1.5, 0.16 * sh.s), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const dp = project(state.disc.x, state.disc.y, state.disc.z);
    if (dp) {
      drawDiscGraphic(dp.x, dp.y, Math.max(6, 0.62 * dp.s), state.disc.bank, state.disc.rot);
    }
  }

  // Ring pass burst flashes (star_01 & spark_04 additive glow)
  for (const rf of state.ringFlashes) {
    const p = project(rf.x, rf.y, rf.z);
    if (!p) continue;
    const f = Math.max(0, rf.life / rf.maxLife);
    const sz = rf.r * p.s * (2.4 + (1 - f) * 2.2);
    sprites.draw(ctx, 'spark', p.x, p.y, sz, sz, { rot: (1 - f) * 2.4, alpha: f * 0.9, additive: true });
    sprites.draw(ctx, 'star', p.x, p.y, sz * 0.85, sz * 0.85, { rot: -(1 - f) * 1.8, alpha: f, additive: true });
  }

  // Particles (star_01 & spark_04 sprites with procedural fallback)
  for (const pt of state.particles) {
    const p = project(pt.x, pt.y, pt.z);
    if (!p) continue;
    const alpha = Math.max(0, pt.life / pt.maxLife);
    const key = pt.kind === 'star' ? 'star' : 'spark';
    const sz = pt.r * 5.8;
    if (!sprites.draw(ctx, key, p.x, p.y, sz, sz, { rot: pt.rot || 0, alpha, additive: true })) {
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

  drawAimPreviewAndPower();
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
