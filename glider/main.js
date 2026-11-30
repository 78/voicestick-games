import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const sprites = new SpriteBank('../assets/').load({
  skyBg: 'kenney/plane/background.png',
  mountains: 'kenney/backgrounds/mountains.png',
  clouds1: 'kenney/backgrounds/cloudLayer1.png',
  clouds2: 'kenney/backgrounds/cloudLayer2.png',
  plane1: 'kenney/plane/planeBlue1.png',
  plane2: 'kenney/plane/planeBlue2.png',
  plane3: 'kenney/plane/planeBlue3.png',
  star: 'kenney/particles/star_01.png',
  smoke: 'kenney/particles/smoke_02.png',
  flare: 'kenney/particles/flare_01.png',
});

const PLANE_FRAMES = ['plane1', 'plane2', 'plane3'];

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// DOM Refs
const startOverlay = document.getElementById('start-overlay');
const resultOverlay = document.getElementById('result-overlay');
const hudLeft = document.getElementById('hud-left');
const hudRight = document.getElementById('hud-right');
const hudScore = document.getElementById('hud-score');
const hudHoops = document.getElementById('hud-hoops');
const hudCombo = document.getElementById('hud-combo');
const hudTime = document.getElementById('hud-time');
const hudLives = document.getElementById('hud-lives');
const hudSpd = document.getElementById('hud-spd');
const hudAlt = document.getElementById('hud-alt');
const hudBoostBar = document.getElementById('hud-boost-bar');
const hudRollBar = document.getElementById('hud-roll-bar');
const btnStart = document.getElementById('btn-start');
const btnPitchMode = document.getElementById('btn-pitch-mode');
const btnReplay = document.getElementById('btn-replay');
const btnMenu = document.getElementById('btn-menu');
const resKicker = document.getElementById('res-kicker');
const resTitle = document.getElementById('res-title');
const resRank = document.getElementById('res-rank');
const resSub = document.getElementById('res-sub');
const resGrid = document.getElementById('res-grid');

// Game Config
let gameMode = 'timed'; // 'timed' | 'endless'
let flightStickPitch = true; // true: pitch forward dives down (+speed), pull back climbs (+altitude)

// Input state
let imuActive = false;
let imuRoll = 0;
let imuPitch = 0;
let imuBoostHeld = false;
const keys = new Set();
let mouseDragging = false;
let mouseRoll = 0;
let mousePitch = 0;

// World & Player State
let state = 'menu'; // 'menu' | 'playing' | 'gameover'
let totalTime = 0;
let timeLeft = 90;
let score = 0;
let hoopsCleared = 0;
let thermalsHit = 0;
let barrelRollsDone = 0;
let combo = 1;
let maxSpeedReached = 0;
let lives = 3;
let shakeAmt = 0;
let damageFlash = 0;
let thermalGlow = 0;

const plane = {
  x: 0,           // lateral canyon offset (-140..+140)
  y: 55,          // altitude above cloud sea (12..145)
  z: 0,           // forward distance
  vx: 0,
  vy: 0,
  speed: 135,     // world units / sec (90..260)
  roll: 0,        // bank angle radians (-0.85..+0.85)
  pitch: 0,       // pitch angle radians (-0.6..+0.6)
  boostEnergy: 1, // 0..1
  boosting: false,
  barrelTimer: 0, // >0 while rolling 360 deg
  barrelDir: 1,
  barrelCooldown: 0,
  invulnTimer: 0,
};

let worldObjects = []; // hoops, thermals, rock arches, canyon pillars
let windStreaks = [];
let particles = [];
let callouts = [];
let nextSpawnZ = 220;

// Connect VoiceStick Shell
const shell = new VoiceStickGameShell({
  title: '峡谷滑翔翼',
  subtitle: 'SKY GLIDER',
  roles: ['racket'],
  accent: '#38bdf8',
  controlsHint: 'StickS3 Pitch 俯仰 · Roll 滚转 · 语音键喷射 · 侧键/快翻桶滚 | 键盘 WASD · Space 喷射 · Shift/E 桶滚',
  onSample: (_sample, _role, tracker) => {
    imuActive = true;
    imuRoll = tracker.roll;
    imuPitch = tracker.pitch;
    // Rapid axial roll flick triggers Barrel Roll!
    if (state === 'playing' && plane.barrelCooldown <= 0 && plane.barrelTimer <= 0) {
      const gz = tracker.gyro[2] || 0;
      const gx = tracker.gyro[0] || 0;
      if (Math.abs(gz) > 250 || (Math.abs(gx) > 280 && Math.abs(tracker.roll) > 0.35)) {
        triggerBarrelRoll(Math.sign(gz || tracker.roll || 1));
      }
    }
  },
  onButton: ({ button, action }) => {
    if (button === 'primary') {
      imuBoostHeld = action === 'down';
    } else if (button === 'secondary' && action === 'down') {
      if (state === 'playing') triggerBarrelRoll(plane.roll >= 0 ? 1 : -1);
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

// Keyboard & Mouse fallback
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space' && state === 'playing') e.preventDefault();
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') && state === 'playing') {
    const dir = (keys.has('KeyA') || keys.has('ArrowLeft')) ? -1 : 1;
    triggerBarrelRoll(dir);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

canvas.addEventListener('pointerdown', (e) => {
  if (state !== 'playing') return;
  mouseDragging = true;
  updateMouseStick(e);
});
window.addEventListener('pointermove', (e) => {
  if (!mouseDragging || state !== 'playing') return;
  updateMouseStick(e);
});
window.addEventListener('pointerup', () => {
  mouseDragging = false;
  mouseRoll = 0;
  mousePitch = 0;
});

function updateMouseStick(e) {
  mouseRoll = Math.max(-1, Math.min(1, ((e.clientX / viewW) - 0.5) * 2.4));
  mousePitch = Math.max(-1, Math.min(1, ((e.clientY / viewH) - 0.5) * 2.4));
}

// UI Bindings
document.querySelectorAll('#mode-chips .vs-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#mode-chips .vs-chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    gameMode = chip.dataset.mode;
    shell.sfx.tone({ freq: gameMode === 'timed' ? 540 : 660, duration: 0.08, gain: 0.1 });
  });
});

btnPitchMode.addEventListener('click', () => {
  flightStickPitch = !flightStickPitch;
  btnPitchMode.textContent = flightStickPitch ? '俯仰: 前倾俯冲 (飞行杆)' : '俯仰: 前倾爬升 (反向)';
  btnPitchMode.classList.toggle('active', !flightStickPitch);
  shell.sfx.tone({ freq: flightStickPitch ? 520 : 440, duration: 0.08, gain: 0.1 });
});

btnStart.addEventListener('click', () => {
  shell.sfx.ensure();
  startFlight();
});
btnReplay.addEventListener('click', () => startFlight());
btnMenu.addEventListener('click', () => {
  state = 'menu';
  hudLeft.hidden = true;
  hudRight.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
});

// Canyon center meander curve so canyon feels alive & sinuous!
function canyonCenterX(z) {
  return Math.sin(z * 0.0018) * 95 + Math.cos(z * 0.00085) * 65;
}

function initWindStreaks() {
  windStreaks = [];
  for (let i = 0; i < 42; i++) {
    windStreaks.push({
      x: (Math.random() - 0.5) * 320,
      y: 8 + Math.random() * 145,
      z: Math.random() * 520,
      len: 14 + Math.random() * 24,
    });
  }
}

function spawnSegmentAt(z) {
  const cx = canyonCenterX(z);
  const roll = Math.random();

  // Golden Target Hoop
  const hoopX = cx + (Math.random() - 0.5) * 145;
  const hoopY = 34 + Math.random() * 78;
  worldObjects.push({
    type: 'hoop',
    x: hoopX,
    y: hoopY,
    z,
    r: 23,
    hit: false,
    gold: Math.random() < 0.25,
    phase: Math.random() * Math.PI * 2,
  });

  // Shimmering Cyan Rising Thermal Updraft Pillar
  if (roll < 0.44) {
    const tx = cx + (Math.random() - 0.5) * 150;
    worldObjects.push({
      type: 'thermal',
      x: tx,
      y: 0,
      z: z + 55,
      r: 28,
      used: false,
      phase: Math.random() * Math.PI * 2,
    });
  }

  // Floating Rock Arch (fly safely under/through the center opening OR barrel-roll past rocks!)
  if (roll > 0.32) {
    const archX = cx + (Math.random() - 0.5) * 90;
    const archY = 48 + Math.random() * 48;
    worldObjects.push({
      type: 'arch',
      x: archX,
      y: archY,
      z: z + 110,
      spanW: 48,
      spanH: 38,
      passed: false,
      collided: false,
    });
  }

  // Scenic Canyon Spire / Floating Mesa
  const side = Math.random() < 0.5 ? -1 : 1;
  worldObjects.push({
    type: 'spire',
    x: cx + side * (160 + Math.random() * 65),
    y: 0,
    z: z + 35,
    w: 36 + Math.random() * 34,
    h: 110 + Math.random() * 95,
  });
}

function startFlight() {
  state = 'playing';
  timeLeft = 90;
  score = 0;
  hoopsCleared = 0;
  thermalsHit = 0;
  barrelRollsDone = 0;
  combo = 1;
  maxSpeedReached = 140;
  lives = 3;
  shakeAmt = 0;
  damageFlash = 0;
  thermalGlow = 0;

  Object.assign(plane, {
    x: canyonCenterX(0),
    y: 68,
    z: 0,
    vx: 0,
    vy: 0,
    speed: 145,
    roll: 0,
    pitch: 0,
    boostEnergy: 1,
    boosting: false,
    barrelTimer: 0,
    barrelDir: 1,
    barrelCooldown: 0,
    invulnTimer: 0,
  });

  worldObjects = [];
  particles = [];
  callouts = [];
  initWindStreaks();

  nextSpawnZ = 220;
  while (nextSpawnZ < 1900) {
    spawnSegmentAt(nextSpawnZ);
    nextSpawnZ += 205;
  }

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  hudLeft.hidden = false;
  hudRight.hidden = false;
  shell.sfx.whoosh(1.25);
  addCallout('SKY GLIDER · 展开双翼！', '#38bdf8', 1.15);
}

function addCallout(text, color = '#fde047', scale = 1) {
  callouts.push({ text, color, scale, life: 1.25, maxLife: 1.25 });
}

function spawnFxBurst(sprite, x, y, count = 12, speed = 220, { size = 42, additive = true, color = '#fde047', vyBias = 0 } = {}) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = (0.35 + Math.random() * 0.75) * speed;
    const maxLife = 0.35 + Math.random() * 0.38;
    particles.push({
      sprite,
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd + vyBias,
      size: size * (0.65 + Math.random() * 0.65),
      grow: additive ? 22 : 68,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 6,
      life: maxLife,
      maxLife,
      additive,
      color,
    });
  }
  if (particles.length > 100) particles.splice(0, particles.length - 100);
}

function triggerBarrelRoll(dir = 1) {
  if (plane.barrelCooldown > 0 || plane.barrelTimer > 0) return;
  plane.barrelTimer = 0.62;
  plane.barrelDir = dir >= 0 ? 1 : -1;
  plane.barrelCooldown = 1.65;
  plane.invulnTimer = 0.78;
  plane.speed = Math.min(270, plane.speed + 22);
  barrelRollsDone++;
  shell.sfx.whoosh(1.65);
  shell.sfx.chime(6);
  addCallout('🌀 BARREL ROLL! 无敌闪避', '#fde047', 1.1);
}

function endFlight(reason) {
  state = 'gameover';
  const isVictory = reason === 'time';
  if (isVictory) shell.sfx.fanfare();
  else shell.sfx.fail();

  const rank = score >= 9000 ? 'RANK S+' : score >= 6200 ? 'RANK S' : score >= 4000 ? 'RANK A' : score >= 2000 ? 'RANK B' : 'RANK C';
  resKicker.textContent = isVictory ? '90s CANYON GRAND TOUR COMPLETE' : 'GLIDER HULL DEPLETED';
  resTitle.textContent = isVictory ? '云海凯旋着陆！' : '滑翔航程结束';
  resRank.textContent = rank;
  resSub.textContent = `总得分 ${score.toLocaleString()} 分 · 穿越 ${hoopsCleared} 个金色光环 · 最高空速 ${Math.round(maxSpeedReached)} kt`;

  resGrid.innerHTML = `
    <div class="res-cell"><span>总分</span><strong>${score.toLocaleString()}</strong></div>
    <div class="res-cell"><span>金色光环</span><strong>${hoopsCleared}</strong></div>
    <div class="res-cell"><span>热气流</span><strong>${thermalsHit}</strong></div>
    <div class="res-cell"><span>桶滚特技</span><strong>${barrelRollsDone}</strong></div>
  `;
  resultOverlay.hidden = false;
}

function stepFlight(dt) {
  totalTime += dt;
  shakeAmt = Math.max(0, shakeAmt - dt * 16);
  damageFlash = Math.max(0, damageFlash - dt * 2.6);
  thermalGlow = Math.max(0, thermalGlow - dt * 2.2);

  for (let i = callouts.length - 1; i >= 0; i--) {
    callouts[i].life -= dt;
    if (callouts[i].life <= 0) callouts.splice(i, 1);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.size += (p.grow || 0) * dt;
    p.rot += (p.vrot || 0) * dt;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }

  // Menu scenic autopilot cruise
  if (state !== 'playing') {
    plane.z += 110 * dt;
    plane.x += (canyonCenterX(plane.z + 90) - plane.x) * dt * 1.4;
    plane.y = 66 + Math.sin(totalTime * 0.8) * 14;
    plane.roll = Math.sin(totalTime * 0.6) * 0.24;
    plane.pitch = Math.cos(totalTime * 0.8) * 0.12;
    while (nextSpawnZ < plane.z + 1850) {
      spawnSegmentAt(nextSpawnZ);
      nextSpawnZ += 205;
    }
    worldObjects = worldObjects.filter((o) => o.z > plane.z - 80);
    return;
  }

  // Countdown timer in Timed Mode
  if (gameMode === 'timed') {
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      endFlight('time');
      return;
    }
  }

  // Read Roll & Pitch Controls (Keyboard / Mouse / StickS3)
  let inRoll = 0;
  let inPitch = 0;
  let kbUsed = false;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) { inRoll -= 1; kbUsed = true; }
  if (keys.has('ArrowRight') || keys.has('KeyD')) { inRoll += 1; kbUsed = true; }
  if (keys.has('ArrowUp') || keys.has('KeyW')) { inPitch += 1; kbUsed = true; }
  if (keys.has('ArrowDown') || keys.has('KeyS')) { inPitch -= 1; kbUsed = true; }

  if (!kbUsed && mouseDragging) {
    inRoll = mouseRoll;
    inPitch = -mousePitch;
  } else if (!kbUsed && imuActive) {
    const dz = 0.045;
    const r = Math.abs(imuRoll) < dz ? 0 : (imuRoll - Math.sign(imuRoll) * dz) / (1 - dz);
    const p = Math.abs(imuPitch) < dz ? 0 : (imuPitch - Math.sign(imuPitch) * dz) / (1 - dz);
    inRoll = Math.max(-1, Math.min(1, r * 1.5));
    inPitch = Math.max(-1, Math.min(1, p * 1.5));
  }

  // Flight-stick mapping: positive pitch input = push nose forward -> dive (negative climb pitch)
  const targetPitch = (flightStickPitch ? -inPitch : inPitch) * 0.62;
  const targetRoll = inRoll * 0.82;

  const smooth = 1 - Math.exp(-8.5 * dt);
  plane.roll += (targetRoll - plane.roll) * smooth;
  plane.pitch += (targetPitch - plane.pitch) * smooth;

  // Barrel Roll & Invulnerability timers
  plane.barrelCooldown = Math.max(0, plane.barrelCooldown - dt);
  plane.invulnTimer = Math.max(0, plane.invulnTimer - dt);
  if (plane.barrelTimer > 0) {
    plane.barrelTimer = Math.max(0, plane.barrelTimer - dt);
  }

  // Jet-Boost energy & thrust
  const boostWant = imuBoostHeld || keys.has('Space');
  if (boostWant && plane.boostEnergy > 0.05) {
    if (!plane.boosting) shell.sfx.whoosh(1.4);
    plane.boosting = true;
    plane.boostEnergy = Math.max(0, plane.boostEnergy - dt * 0.42);
    if (Math.random() < 0.65) {
      const py = viewH * 0.81 - plane.pitch * 26;
      spawnFxBurst('smoke', viewW * 0.5 - 38, py + 8, 1, 70, { size: 32, additive: false, color: '#e0f2fe', vyBias: 95 });
    }
  } else {
    plane.boosting = false;
    plane.boostEnergy = Math.min(1, plane.boostEnergy + dt * 0.16);
  }

  // Authentic Glider Energy Physics:
  // Diving (pitch < 0) converts altitude into thrilling speed!
  // Climbing (pitch > 0) converts airspeed into altitude!
  const diveAccel = -Math.sin(plane.pitch) * 145;
  const boostAccel = plane.boosting ? 135 : 0;
  const cruiseDrag = (plane.speed - 140) * 0.68;
  plane.speed += (diveAccel + boostAccel - cruiseDrag) * dt;
  plane.speed = Math.max(88, Math.min(265, plane.speed));
  if (plane.speed > maxSpeedReached) maxSpeedReached = plane.speed;

  // Forward & Vertical & Banked Lateral Velocity
  plane.z += plane.speed * dt;
  const liftBias = (plane.speed - 115) * 0.08; // stall sink if too slow, crisp lift if fast
  plane.y += (Math.sin(plane.pitch) * plane.speed * 0.72 + liftBias) * dt;
  plane.x += Math.sin(plane.roll) * plane.speed * 0.92 * dt;

  // Canyon wall corridor clamp (gentle wind-shear pushback from cliffs)
  const cx = canyonCenterX(plane.z);
  const relX = plane.x - cx;
  const MAX_W = 148;
  if (Math.abs(relX) > MAX_W) {
    plane.x = cx + Math.sign(relX) * MAX_W;
    plane.roll *= 0.8;
  }

  // Cloud-sea floor & high sky ceiling
  if (plane.y < 14) {
    plane.y = 14;
    plane.pitch = Math.max(0.12, plane.pitch);
    plane.speed = Math.max(105, plane.speed * 0.95);
  } else if (plane.y > 142) {
    plane.y = 142;
    plane.pitch = Math.min(0, plane.pitch);
  }

  // Spawn ahead & prune behind
  while (nextSpawnZ < plane.z + 1850) {
    spawnSegmentAt(nextSpawnZ);
    nextSpawnZ += 205;
  }
  worldObjects = worldObjects.filter((o) => o.z > plane.z - 60);

  // Check collisions with Hoops, Thermals & Floating Rock Arches
  for (const obj of worldObjects) {
    const dz = obj.z - plane.z;
    if (Math.abs(dz) > 22) continue;

    if (obj.type === 'hoop' && !obj.hit) {
      const d = Math.hypot(plane.x - obj.x, plane.y - obj.y);
      const catchR = obj.r + (plane.barrelTimer > 0 ? 15 : 8);
      if (d < catchR) {
        obj.hit = true;
        hoopsCleared++;
        combo = Math.min(10, combo + 1);
        const bullseye = d < obj.r * 0.48;
        const rollBonus = plane.barrelTimer > 0 ? 250 : 0;
        const pts = (obj.gold ? 500 : 250) * combo + (bullseye ? 150 : 0) + rollBonus;
        score += pts;
        plane.boostEnergy = Math.min(1, plane.boostEnergy + 0.25);
        plane.speed = Math.min(265, plane.speed + 18);
        shell.sfx.chime(Math.min(11, combo + 1));
        spawnFxBurst('star', viewW * 0.5, viewH * 0.48, 14, 340, { size: 54, additive: true, color: '#fde047' });
        spawnFxBurst('flare', viewW * 0.5, viewH * 0.48, 6, 200, { size: 84, additive: true, color: '#38bdf8' });
        if (rollBonus > 0) {
          addCallout(`🌀 桶滚穿环! +${pts}`, '#f472b6', 1.2);
        } else if (bullseye) {
          addCallout(`🎯 完美正中! +${pts} (x${combo})`, '#fde047', 1.15);
        } else {
          addCallout(`✨ 穿环成功 +${pts} (x${combo})`, '#34f5a8', 1.0);
        }
      }
    } else if (obj.type === 'thermal' && !obj.used) {
      const dx = Math.abs(plane.x - obj.x);
      if (dx < obj.r + 12) {
        obj.used = true;
        thermalsHit++;
        plane.y = Math.min(138, plane.y + 34);
        plane.speed = Math.min(265, plane.speed + 28);
        plane.boostEnergy = Math.min(1, plane.boostEnergy + 0.4);
        score += 300;
        thermalGlow = 1;
        shell.sfx.whoosh(1.55);
        shell.sfx.tone({ freq: 440, endFreq: 880, duration: 0.32, type: 'sine', gain: 0.16 });
        spawnFxBurst('smoke', viewW * 0.5, viewH * 0.72, 12, 220, { size: 68, additive: false, color: '#bae6fd', vyBias: -240 });
        spawnFxBurst('star', viewW * 0.5, viewH * 0.62, 10, 260, { size: 46, additive: true, color: '#67e8f9', vyBias: -180 });
        addCallout('💨 热气流急速攀升! +300', '#38bdf8', 1.15);
      }
    } else if (obj.type === 'arch' && !obj.passed && !obj.collided) {
      const dx = Math.abs(plane.x - obj.x);
      const dy = Math.abs(plane.y - obj.y);
      // Safe hole inside the arch!
      const insideOpening = dx < obj.spanW * 0.56 && dy < obj.spanH * 0.62;
      const hitRockRing = !insideOpening && dx < obj.spanW * 1.05 && dy < obj.spanH * 1.05;
      if (insideOpening) {
        obj.passed = true;
        const pts = 350 + (plane.barrelTimer > 0 ? 250 : 0);
        score += pts;
        shell.sfx.chime(8);
        addCallout(plane.barrelTimer > 0 ? `🪨 桶滚穿拱门! +${pts}` : `🪨 勇穿巨岩拱门! +${pts}`, '#fbbf24', 1.1);
      } else if (hitRockRing) {
        obj.collided = true;
        if (plane.invulnTimer > 0) {
          score += 250;
          shell.sfx.clang();
          addCallout('🛡️ 桶滚无敌弹开岩石! +250', '#34f5a8', 1.1);
        } else {
          lives--;
          combo = 1;
          plane.speed = Math.max(95, plane.speed * 0.72);
          plane.invulnTimer = 1.1;
          shakeAmt = 10;
          damageFlash = 0.7;
          shell.sfx.boom();
          addCallout('💥 擦撞浮空岩! 护盾 -1', '#f87171', 1.15);
          if (lives <= 0) {
            endFlight('crash');
            return;
          }
        }
      }
    }
  }

  // Distance score tick
  score += Math.round(plane.speed * dt * 0.25);

  // Update 3D Wind Streaks
  for (const w of windStreaks) {
    w.z -= plane.speed * dt * 1.45;
    if (w.z <= 8) {
      w.z = 480 + Math.random() * 140;
      w.x = plane.x + (Math.random() - 0.5) * 290;
      w.y = plane.y + (Math.random() - 0.5) * 110;
    }
  }

  // Update HUD
  hudScore.textContent = score.toLocaleString();
  hudHoops.textContent = String(hoopsCleared);
  hudCombo.textContent = `x${combo}`;
  hudTime.textContent = gameMode === 'timed' ? `${Math.ceil(timeLeft)}s` : '∞';
  hudLives.textContent = '❤️'.repeat(Math.max(0, lives)) + '🖤'.repeat(Math.max(0, 3 - lives));
  hudSpd.textContent = `${Math.round(plane.speed)} kt`;
  hudAlt.textContent = `${Math.round(plane.y * 4.5)} m`;
  hudBoostBar.style.width = `${(plane.boostEnergy * 100).toFixed(0)}%`;
  const rollReady = 1 - Math.min(1, plane.barrelCooldown / 1.65);
  hudRollBar.style.width = `${(rollReady * 100).toFixed(0)}%`;
}

// 3D Camera Projection with Full Bank Roll & Pitch!
function project3D(wx, wy, wz) {
  const dz = wz - plane.z;
  if (dz <= 6) return null;

  const dx = wx - plane.x;
  const dy = wy - plane.y;

  // Apply aircraft pitch rotation (vertical) & bank roll rotation
  const cosR = Math.cos(-plane.roll * 0.72);
  const sinR = Math.sin(-plane.roll * 0.72);
  const rx = dx * cosR - dy * sinR;
  const ry = dx * sinR + dy * cosR;

  const fov = Math.min(viewW, viewH) * 0.92;
  const scale = fov / dz;
  const pitchShift = plane.pitch * viewH * 0.44;
  return {
    sx: viewW * 0.5 + rx * scale,
    sy: viewH * 0.48 - ry * scale + pitchShift,
    scale,
    dz,
  };
}

function renderScene() {
  const shx = shakeAmt > 0.2 ? (Math.random() - 0.5) * shakeAmt * 2 : 0;
  const shy = shakeAmt > 0.2 ? (Math.random() - 0.5) * shakeAmt * 2 : 0;

  ctx.save();
  ctx.translate(shx, shy);

  // Banked Sky & Golden Cloud-Sea Backdrop
  const pitchOffset = plane.pitch * viewH * 0.44;
  const bankAngle = -plane.roll * 0.72;

  ctx.save();
  ctx.translate(viewW * 0.5, viewH * 0.48 + pitchOffset);
  ctx.rotate(bankAngle);

  const diag = Math.hypot(viewW, viewH) * 1.4;
  // Upper Sky Dome
  const skyGrad = ctx.createLinearGradient(0, -diag * 0.6, 0, 20);
  skyGrad.addColorStop(0, '#0c2340');
  skyGrad.addColorStop(0.45, '#0284c7');
  skyGrad.addColorStop(0.82, '#7dd3fc');
  skyGrad.addColorStop(1, '#fef08a');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-diag, -diag, diag * 2, diag + 20);

  // Radiant Sun on Horizon + Kenney Lens Flare
  const sunG = ctx.createRadialGradient(0, -50, 8, 0, -50, 190);
  sunG.addColorStop(0, 'rgba(255, 253, 230, 0.98)');
  sunG.addColorStop(0.35, 'rgba(253, 224, 71, 0.45)');
  sunG.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = sunG;
  ctx.beginPath();
  ctx.arc(0, -50, 190, 0, Math.PI * 2);
  ctx.fill();
  sprites.draw(ctx, 'flare', 0, -50, 320, 320, { rot: totalTime * 0.2, alpha: 0.65, additive: true });

  // Lower Cloud-Sea Deck
  const cloudGrad = ctx.createLinearGradient(0, 0, 0, diag * 0.65);
  cloudGrad.addColorStop(0, '#fde68a');
  cloudGrad.addColorStop(0.18, '#f8fafc');
  cloudGrad.addColorStop(0.55, '#bae6fd');
  cloudGrad.addColorStop(1, '#0c4a6e');
  ctx.fillStyle = cloudGrad;
  ctx.fillRect(-diag, 0, diag * 2, diag);

  // Real Kenney Tappy Plane + Scenic Parallax Sky / Mountains / Dual Cloud Layers!
  ctx.save();
  ctx.translate(-diag, 0);
  const bgSpan = diag * 2;
  sprites.drawParallax(ctx, 'skyBg', plane.x * 0.42 + plane.z * 0.04, -320, bgSpan, 340, { alpha: 0.48 });
  sprites.drawParallax(ctx, 'clouds2', plane.x * 0.62 + totalTime * 18, -260, bgSpan, 180, { alpha: 0.56 });
  sprites.drawParallax(ctx, 'mountains', plane.x * 0.85 + plane.z * 0.06, -185, bgSpan, 200, { alpha: 0.82 });
  const drewClouds1 = sprites.drawParallax(ctx, 'clouds1', plane.x * 1.45 + totalTime * 32, -62, bgSpan, 175, { alpha: 0.86 });
  ctx.restore();

  if (!drewClouds1) {
    // Procedural cloud puffs fallback while images load
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    for (let i = -8; i <= 8; i++) {
      const cxp = i * 140 - ((plane.x * 1.2) % 140);
      ctx.beginPath();
      ctx.ellipse(cxp, 16 + Math.sin(i * 1.7) * 10, 110, 26, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Render 3D Canyon Walls (back-to-front strips)
  const canyonStep = 95;
  const startSlice = Math.floor(plane.z / canyonStep) * canyonStep + canyonStep;
  for (let z = startSlice + canyonStep * 18; z >= startSlice; z -= canyonStep) {
    const zNext = z + canyonStep;
    const cx1 = canyonCenterX(z);
    const cx2 = canyonCenterX(zNext);
    const fog = Math.min(1, (z - plane.z) / 1850);

    for (const side of [-1, 1]) {
      const wallX1 = cx1 + side * 195;
      const wallX2 = cx2 + side * 195;
      const h1 = 155 + Math.sin(z * 0.009 + side) * 38;
      const h2 = 155 + Math.sin(zNext * 0.009 + side) * 38;

      const b1 = project3D(wallX1, -12, z);
      const t1 = project3D(wallX1 + side * 26, h1, z);
      const b2 = project3D(wallX2, -12, zNext);
      const t2 = project3D(wallX2 + side * 26, h2, zNext);
      if (!b1 || !t1 || !b2 || !t2) continue;

      const r = Math.round(186 * (1 - fog) + 180 * fog);
      const g = Math.round(88 * (1 - fog) + 210 * fog);
      const b = Math.round(62 * (1 - fog) + 238 * fog);
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.beginPath();
      ctx.moveTo(b1.sx, b1.sy);
      ctx.lineTo(t1.sx, t1.sy);
      ctx.lineTo(t2.sx, t2.sy);
      ctx.lineTo(b2.sx, b2.sy);
      ctx.closePath();
      ctx.fill();

      // Sunlit rim highlight along cliff top
      ctx.strokeStyle = `rgba(254, 215, 170, ${(1 - fog) * 0.45})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(t1.sx, t1.sy);
      ctx.lineTo(t2.sx, t2.sy);
      ctx.stroke();
    }
  }

  // Sort 3D World Objects Far -> Near (Painter's Order)
  const sorted = [...worldObjects].sort((a, b) => b.z - a.z);
  for (const obj of sorted) {
    if (obj.z <= plane.z + 8 || obj.z > plane.z + 1850) continue;
    const fog = Math.max(0, Math.min(1, (obj.z - plane.z) / 1850));

    if (obj.type === 'spire') {
      drawSpire(obj, fog);
    } else if (obj.type === 'thermal') {
      drawThermal(obj, fog);
    } else if (obj.type === 'arch') {
      drawRockArch(obj, fog);
    } else if (obj.type === 'hoop' && !obj.hit) {
      drawHoop(obj, fog);
    }
  }

  // 3D Wind Speed Streaks
  const streakAlpha = Math.min(0.75, (plane.speed - 110) / 170 + (plane.boosting ? 0.35 : 0));
  if (streakAlpha > 0.05) {
    ctx.strokeStyle = plane.boosting ? `rgba(56, 189, 248, ${streakAlpha})` : `rgba(255, 255, 255, ${streakAlpha * 0.6})`;
    ctx.lineWidth = plane.boosting ? 2.4 : 1.5;
    for (const w of windStreaks) {
      const p1 = project3D(w.x, w.y, plane.z + w.z);
      const p2 = project3D(w.x, w.y, plane.z + w.z + w.len * (plane.boosting ? 2.1 : 1));
      if (!p1 || !p2) continue;
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.stroke();
    }
  }

  // Banked Cockpit Artificial Horizon & Flight Path HUD
  if (state === 'playing') {
    drawCockpitHUD();
  }

  // Foreground Glider Aircraft (3-frame animated sprite, performs full 360° Barrel Roll!)
  drawGliderModel();

  // Screen-space Sparkle, Thermal Puff & Exhaust Particles
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife);
    if (!sprites.draw(ctx, p.sprite, p.x, p.y, p.size, p.size, { rot: p.rot || 0, alpha: a * (p.additive ? 0.9 : 0.45), additive: !!p.additive })) {
      ctx.save();
      ctx.globalAlpha = a * 0.7;
      ctx.fillStyle = p.color || '#fde047';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Thermal Glow / Damage Flash
  if (thermalGlow > 0.01) {
    ctx.fillStyle = `rgba(56, 189, 248, ${thermalGlow * 0.22})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }
  if (damageFlash > 0.01) {
    ctx.fillStyle = `rgba(248, 113, 113, ${damageFlash * 0.35})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  // Callouts
  callouts.forEach((c, idx) => {
    const a = Math.min(1, c.life / 0.35);
    const y = viewH * 0.24 - idx * 34 - (1 - c.life / c.maxLife) * 24;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `900 ${Math.round(25 * c.scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(7, 17, 32, 0.8)';
    ctx.lineWidth = 5;
    ctx.strokeText(c.text, viewW * 0.5, y);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, viewW * 0.5, y);
    ctx.restore();
  });

  ctx.restore();
}

function drawSpire(obj, fog) {
  const base = project3D(obj.x, -10, obj.z);
  const top = project3D(obj.x, obj.h, obj.z);
  if (!base || !top) return;
  const w = obj.w * base.scale;
  ctx.save();
  ctx.globalAlpha = 1 - fog * 0.7;
  ctx.fillStyle = '#9a3412';
  ctx.beginPath();
  ctx.moveTo(base.sx - w * 0.5, base.sy);
  ctx.lineTo(top.sx - w * 0.25, top.sy);
  ctx.lineTo(top.sx + w * 0.25, top.sy);
  ctx.lineTo(base.sx + w * 0.5, base.sy);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawThermal(obj, fog) {
  const bot = project3D(obj.x, 0, obj.z);
  const top = project3D(obj.x, 155, obj.z);
  if (!bot || !top) return;
  const r = obj.r * bot.scale;

  ctx.save();
  ctx.globalAlpha = (1 - fog * 0.75) * (obj.used ? 0.35 : 0.85);
  // Translucent vertical cyan updraft column
  const colG = ctx.createLinearGradient(bot.sx - r, 0, bot.sx + r, 0);
  colG.addColorStop(0, 'rgba(56, 189, 248, 0)');
  colG.addColorStop(0.5, 'rgba(56, 189, 248, 0.36)');
  colG.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = colG;
  ctx.fillRect(bot.sx - r, top.sy, r * 2, bot.sy - top.sy);

  // Rising spiral wind rings + billowing Kenney smoke thermal puffs!
  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  for (let i = 0; i < 6; i++) {
    const frac = ((totalTime * 0.9 + i / 6 + obj.phase) % 1);
    const ry = 10 + frac * 140;
    const p = project3D(obj.x, ry, obj.z);
    if (!p) continue;
    const rr = obj.r * p.scale * (0.85 + Math.sin(frac * Math.PI) * 0.25);
    const puffAlpha = Math.sin(frac * Math.PI) * (1 - fog * 0.75) * 0.52;
    sprites.draw(ctx, 'smoke', p.sx, p.sy, rr * 2.1, rr * 1.4, { rot: totalTime * 1.2 + i, alpha: puffAlpha });
    if (i % 2 === 0) {
      sprites.draw(ctx, 'flare', p.sx, p.sy, rr * 1.35, rr * 1.35, { rot: totalTime * 2 + i, alpha: puffAlpha * 0.75, additive: true });
    }
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy, rr, rr * 0.28, -plane.roll * 0.72, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRockArch(obj, fog) {
  const c = project3D(obj.x, obj.y, obj.z);
  if (!c) return;
  const sw = obj.spanW * c.scale;
  const sh = obj.spanH * c.scale;
  if (sw < 6) return;

  ctx.save();
  ctx.translate(c.sx, c.sy);
  ctx.rotate(-plane.roll * 0.72);
  ctx.globalAlpha = 1 - fog * 0.68;

  // Floating Sandstone Ring/Arch with clear glowing flight opening in center
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = Math.max(4, sw * 0.36);
  ctx.beginPath();
  ctx.ellipse(0, 0, sw * 0.85, sh * 0.85, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ea580c';
  ctx.lineWidth = Math.max(2, sw * 0.16);
  ctx.beginPath();
  ctx.ellipse(0, 0, sw * 0.85, sh * 0.85, 0, -Math.PI * 0.9, -Math.PI * 0.1);
  ctx.stroke();

  // Subtle green guide chevrons inside safe opening
  ctx.strokeStyle = 'rgba(52, 245, 168, 0.55)';
  ctx.lineWidth = Math.max(1.2, sw * 0.04);
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.ellipse(0, 0, sw * 0.55, sh * 0.55, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawHoop(obj, fog) {
  const c = project3D(obj.x, obj.y, obj.z);
  if (!c) return;
  const r = obj.r * c.scale;
  if (r < 4) return;

  ctx.save();
  ctx.translate(c.sx, c.sy);
  ctx.rotate(-plane.roll * 0.72);
  ctx.globalAlpha = 1 - fog * 0.6;

  // Soft outer halo + additive Kenney flare glow
  const halo = ctx.createRadialGradient(0, 0, r * 0.65, 0, 0, r * 1.45);
  halo.addColorStop(0, obj.gold ? 'rgba(250, 204, 21, 0.65)' : 'rgba(56, 189, 248, 0.5)');
  halo.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
  ctx.fill();

  sprites.draw(ctx, 'flare', 0, 0, r * (obj.gold ? 2.6 : 2.0), r * (obj.gold ? 2.6 : 2.0), { rot: totalTime * 0.8 + obj.phase, alpha: obj.gold ? 0.58 : 0.36, additive: true });

  // Main Golden Ring
  ctx.strokeStyle = obj.gold ? '#fde047' : '#fbbf24';
  ctx.lineWidth = Math.max(2.5, r * 0.16);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  // Spinning inner segmented arc
  ctx.rotate(totalTime * 2.8 + obj.phase);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, r * 0.06);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, 0, Math.PI * 0.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, Math.PI, Math.PI * 1.7);
  ctx.stroke();

  // Orbiting Kenney star sparkles around hoop circumference!
  if (r > 10) {
    const starCount = obj.gold ? 5 : 3;
    const starSz = Math.max(14, r * 0.62);
    for (let i = 0; i < starCount; i++) {
      const a = (i / starCount) * Math.PI * 2;
      const sx = Math.cos(a) * r;
      const sy = Math.sin(a) * r;
      const twinkle = 0.55 + 0.45 * Math.sin(totalTime * 9 + i * 1.7 + obj.phase);
      sprites.draw(ctx, 'star', sx, sy, starSz * twinkle, starSz * twinkle, { rot: -totalTime * 2.2, alpha: 0.9 * twinkle, additive: true });
    }
  }

  ctx.restore();
}

function drawCockpitHUD() {
  const cx = viewW * 0.5;
  const cy = viewH * 0.48;
  ctx.save();

  // Banked Horizon Pitch Ladder
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll * 0.72);
  const pOff = plane.pitch * 120;
  ctx.strokeStyle = 'rgba(52, 245, 168, 0.48)';
  ctx.lineWidth = 1.6;
  for (let i = -2; i <= 2; i++) {
    const y = pOff + i * 36;
    const w = i === 0 ? 74 : 42;
    ctx.beginPath();
    ctx.moveTo(-w, y); ctx.lineTo(-18, y);
    ctx.moveTo(18, y); ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();

  // Center Flight-Path Crosshair
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.moveTo(cx - 20, cy); ctx.lineTo(cx - 9, cy);
  ctx.moveTo(cx + 9, cy); ctx.lineTo(cx + 20, cy);
  ctx.moveTo(cx, cy - 9); ctx.lineTo(cx, cy - 17);
  ctx.stroke();

  // Top Bank Arc Indicator
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 130, -Math.PI * 0.72, -Math.PI * 0.28);
  ctx.stroke();

  const bAng = -Math.PI * 0.5 + plane.roll * 0.7;
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(cx + Math.cos(bAng) * 130, cy + Math.sin(bAng) * 130, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawGliderModel() {
  const cx = viewW * 0.5;
  const cy = viewH * 0.81;
  const span = Math.min(viewW * 0.32, 260);

  let visualRoll = plane.roll * 0.58;
  if (plane.barrelTimer > 0) {
    const p = 1 - plane.barrelTimer / 0.62;
    visualRoll += p * Math.PI * 2 * plane.barrelDir;
  }

  ctx.save();
  ctx.translate(cx, cy - plane.pitch * 26);
  ctx.rotate(visualRoll);

  // Invulnerability / Barrel Roll Shield Aura + Star Sparkles
  if (plane.invulnTimer > 0) {
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, span * 0.52, span * 0.32, 0, 0, Math.PI * 2);
    ctx.stroke();
    const ox = Math.cos(totalTime * 9) * span * 0.48;
    const oy = Math.sin(totalTime * 9) * span * 0.28;
    sprites.draw(ctx, 'star', ox, oy, 56, 56, { rot: totalTime * 5, alpha: 0.9, additive: true });
  }

  // Animated 3-frame Kenney Tappy Plane sprite banking with player roll!
  const animFps = plane.boosting ? 28 : 16;
  const frameKey = PLANE_FRAMES[Math.floor(totalTime * animFps) % PLANE_FRAMES.length];
  const planeW = Math.min(viewW * 0.22, 174);

  if (sprites.get(frameKey)) {
    // Jet-Boost Afterburner Flare & Smoke behind tail
    if (plane.boosting) {
      const fl = 68 + Math.random() * 44;
      sprites.draw(ctx, 'flare', -planeW * 0.44, 6, fl * 1.45, fl * 1.15, { rot: totalTime * 4, alpha: 0.95, additive: true });
      sprites.draw(ctx, 'star', -planeW * 0.5, 6, fl * 0.85, fl * 0.85, { rot: -totalTime * 6, alpha: 0.85, additive: true });
    }

    // Subtle wingtip contrail ribbons behind aircraft
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-planeW * 0.42, -planeW * 0.16);
    ctx.lineTo(-planeW * 0.76, -planeW * 0.04);
    ctx.moveTo(-planeW * 0.42, planeW * 0.24);
    ctx.lineTo(-planeW * 0.76, planeW * 0.36);
    ctx.stroke();

    // Soft drop shadow beneath aircraft
    ctx.save();
    ctx.fillStyle = 'rgba(12, 35, 64, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, planeW * 0.46, planeW * 0.38, planeW * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Draw the animated 3-frame plane sprite tilted subtly by pitch as well
    const pitchTilt = -plane.pitch * 0.32;
    sprites.drawFit(ctx, frameKey, 0, 0, planeW, { rot: pitchTilt });
    ctx.restore();
    return;
  }

  // Procedural Swept Wing fallback while plane sprites load
  const wingG = ctx.createLinearGradient(-span * 0.5, 0, span * 0.5, 0);
  wingG.addColorStop(0, '#0284c7');
  wingG.addColorStop(0.25, '#e0f2fe');
  wingG.addColorStop(0.5, '#ffffff');
  wingG.addColorStop(0.75, '#e0f2fe');
  wingG.addColorStop(1, '#0284c7');

  ctx.fillStyle = wingG;
  ctx.beginPath();
  ctx.moveTo(0, -28);
  ctx.lineTo(span * 0.55, 10);
  ctx.lineTo(span * 0.48, 22);
  ctx.lineTo(14, 12);
  ctx.lineTo(0, 26);
  ctx.lineTo(-14, 12);
  ctx.lineTo(-span * 0.48, 22);
  ctx.lineTo(-span * 0.55, 10);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(-12, 10); ctx.lineTo(-22, -6); ctx.lineTo(-8, 4); ctx.closePath();
  ctx.moveTo(12, 10); ctx.lineTo(22, -6); ctx.lineTo(8, 4); ctx.closePath();
  ctx.fill();

  if (plane.boosting) {
    const fl = 28 + Math.random() * 24;
    const flameG = ctx.createRadialGradient(0, 24, 2, 0, 24 + fl * 0.4, fl);
    flameG.addColorStop(0, '#ffffff');
    flameG.addColorStop(0.4, '#38bdf8');
    flameG.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = flameG;
    ctx.beginPath();
    ctx.moveTo(-10, 22);
    ctx.lineTo(0, 22 + fl);
    ctx.lineTo(10, 22);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-span * 0.52, 16);
  ctx.lineTo(-span * 0.58, 52);
  ctx.moveTo(span * 0.52, 16);
  ctx.lineTo(span * 0.58, 52);
  ctx.stroke();

  ctx.restore();
}

// Main Loop
let lastNow = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  stepFlight(dt);
  renderScene();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
