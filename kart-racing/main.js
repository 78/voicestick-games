import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const sprites = new SpriteBank('../assets/').load({
  mountains: 'kenney/backgrounds/mountains.png',
  clouds: 'kenney/backgrounds/cloudLayer1.png',
  hills: 'kenney/backgrounds/hills.png',
  carRed: 'kenney/racing/car_red_1.png',
  carBlue: 'kenney/racing/car_blue_1.png',
  carGreen: 'kenney/racing/car_green_1.png',
  carYellow: 'kenney/racing/car_yellow_1.png',
  carBlack: 'kenney/racing/car_black_1.png',
  tiresRed: 'kenney/racing/tires_red.png',
  barrierRed: 'kenney/racing/barrier_red_race.png',
  tentRed: 'kenney/racing/tent_red.png',
  tentBlue: 'kenney/racing/tent_blue.png',
  cone: 'kenney/racing/cone_straight.png',
  oil: 'kenney/racing/oil.png',
  arrowYellow: 'kenney/racing/arrow_yellow.png',
  spark: 'kenney/particles/spark_05.png',
  smoke: 'kenney/particles/smoke_02.png',
  flare: 'kenney/particles/flare_01.png',
});

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// HUD & Overlay refs
const startOverlay = document.getElementById('start-overlay');
const resultOverlay = document.getElementById('result-overlay');
const hudLeft = document.getElementById('hud-left');
const hudItemBox = document.getElementById('hud-item-box');
const hudWheelBox = document.getElementById('hud-wheel-box');
const hudPos = document.getElementById('hud-pos');
const hudPosSuf = document.getElementById('hud-pos-suf');
const hudLap = document.getElementById('hud-lap');
const hudTime = document.getElementById('hud-time');
const hudSpeed = document.getElementById('hud-speed');
const hudItemIcon = document.getElementById('hud-item-icon');
const hudItemName = document.getElementById('hud-item-name');
const wheelSvg = document.getElementById('wheel-svg');
const hudDriftLabel = document.getElementById('hud-drift-label');
const hudDriftFill = document.getElementById('hud-drift-fill');
const resKicker = document.getElementById('res-kicker');
const resTitle = document.getElementById('res-title');
const resSub = document.getElementById('res-sub');
const standingsList = document.getElementById('standings-list');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const btnMenu = document.getElementById('btn-menu');

// Pseudo-3D Road Constants
const SEG_LEN = 200;
const ROAD_W = 2200;
const DRAW_DIST = 145;
const CAM_HEIGHT = 1050;
const CAM_DEPTH = 0.84;
const TOTAL_LAPS = 3;

// Track & Minimap Data
let segments = [];
let trackLength = 0;
let miniMapPts = [];

// Difficulty CC preset
let selectedCC = 150;
const CC_SPEED = { 100: 11200, 150: 13200, 200: 15000 };

// Input state
let imuActive = false;
let imuRoll = 0;
let imuDrift = false;
let imuTrickSpike = false;
const keys = new Set();

// Race State
let mode = 'menu'; // 'menu' | 'countdown' | 'racing' | 'finished'
let countdown = 3.2;
let lastCountBeep = 4;
let raceTime = 0;
let totalTime = 0;
let skyOffset = 0;
let shakeAmt = 0;

// Player Kart State
const player = {
  z: 0,
  x: 0, // -1..+1 road normalized
  y: 0, // vertical jump height above road
  vy: 0,
  speed: 0,
  steer: 0,
  lap: 1,
  totalDist: 0,
  drifting: false,
  driftDir: 0,
  driftCharge: 0, // 0..3.0
  boostTime: 0,
  boostPower: 0,
  shieldTime: 0,
  item: null, // null | 'mushroom' | 'shield'
  itemRollTime: 0,
  trickDone: false,
  trickSpin: 0,
  hitCooldown: 0,
  finishTime: null,
};

let aiKarts = [];
let particles = [];
let callouts = [];

// Shell Connection
const shell = new VoiceStickGameShell({
  title: '体感方向盘赛车',
  subtitle: 'MOTION KART',
  roles: ['racket'],
  accent: '#ec4899',
  controlsHint: 'StickS3 Roll 转向 · 长按语音键漂移 · 侧键道具 · 腾空上甩特技 | 键盘 A/D · Space 漂移 · E 道具 · W 特技',
  onSample: (_sample, _role, tracker) => {
    imuActive = true;
    imuRoll = tracker.roll;
    // Detect upward flick while airborne for TRICK BOOST
    if (player.y > 40 && !player.trickDone) {
      if (tracker.gyroMag > 165 || tracker.linMag > 0.72) {
        imuTrickSpike = true;
      }
    }
  },
  onButton: ({ button, action }) => {
    if (button === 'primary') {
      imuDrift = action === 'down';
    } else if (button === 'secondary' && action === 'down') {
      if (mode === 'racing') useItem();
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
  if (e.code === 'Space' && mode === 'racing') e.preventDefault();
  if (e.code === 'KeyE' && mode === 'racing') useItem();
  if ((e.code === 'KeyW' || e.code === 'ArrowUp') && mode === 'racing' && player.y > 35 && !player.trickDone) {
    triggerAirTrick();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

// CC Selector Chips
document.querySelectorAll('#cc-chips .vs-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#cc-chips .vs-chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    selectedCC = Number(chip.dataset.cc) || 150;
    shell.sfx.tone({ freq: 440 + selectedCC, duration: 0.08, gain: 0.1 });
  });
});

btnStart.addEventListener('click', () => {
  shell.sfx.ensure();
  startRace();
});
btnReplay.addEventListener('click', () => startRace());
btnMenu.addEventListener('click', () => {
  mode = 'menu';
  hudLeft.hidden = true;
  hudItemBox.hidden = true;
  hudWheelBox.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
});

// Build Coastal Highway Track
function buildTrack() {
  segments = [];

  function easeIn(a, b, p) { return a + (b - a) * Math.pow(p, 2); }
  function easeInOut(a, b, p) { return a + (b - a) * (-Math.cos(p * Math.PI) / 2 + 0.5); }

  function lastY() {
    return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
  }

  function addSegment(curve, y) {
    const n = segments.length;
    const isLight = Math.floor(n / 3) % 2 === 0;
    segments.push({
      index: n,
      p1: { world: { x: 0, y: lastY(), z: n * SEG_LEN }, camera: {}, screen: {} },
      p2: { world: { x: 0, y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
      curve,
      color: isLight
        ? { road: '#3a4254', grass: '#15803d', sand: '#eab308', rumble: '#ef4444', lane: '#f8fafc' }
        : { road: '#323a4b', grass: '#166534', sand: '#d97706', rumble: '#f8fafc', lane: null },
      props: [],
      boostPad: null,
      oilSlick: null,
      ramp: false,
      itemBoxes: [],
    });
  }

  function addRoad(enter, hold, leave, curve, yDelta) {
    const startY = lastY();
    const endY = startY + yDelta * SEG_LEN;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) {
      addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    }
    for (let n = 0; n < hold; n++) {
      addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    }
    for (let n = 0; n < leave; n++) {
      addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
    }
  }

  // Handcrafted Coastal Circuit (~740 segments) that closes elevation cleanly to 0
  addRoad(20, 45, 20, 0, 0);        // Start straight
  addRoad(20, 45, 20, 2.8, 18);     // Sweeping right coastal climb
  addRoad(15, 35, 15, -2.2, -10);   // Left S-bend descent
  addRoad(15, 45, 15, 0, 14);       // Jump ramp hillcrest straight
  addRoad(20, 50, 20, 3.6, -22);    // Hairpin right ocean overlook
  addRoad(15, 35, 15, -3.2, 12);    // Left canyon switchback
  addRoad(15, 40, 15, 1.8, -12);    // Flowing right chicane
  addRoad(18, 42, 18, -2.5, 16);    // Sweeping left climb
  addRoad(18, 40, 18, 0, -16);      // High-speed home downhill straight

  // Ensure smooth loop closure at elevation 0
  const closingY = lastY();
  for (let i = 0; i < 20; i++) {
    const t = (i + 1) / 20;
    addSegment(0, closingY * (1 - t));
  }

  trackLength = segments.length * SEG_LEN;

  // Decorate roadside racing props & trackside hazards: barriers, tire walls, paddock tents, cones, chevron signs & oil patches
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (i % 6 === 0) {
      seg.props.push({ type: 'cone', offset: -1.24, scale: 0.55 });
    }
    if (i % 8 === 3) {
      seg.props.push({ type: 'cone', offset: 1.24, scale: 0.55 });
    }
    if (i % 10 === 0) {
      seg.props.push({ type: 'tires', offset: -1.48, scale: 0.85 });
    }
    if (i % 12 === 4) {
      seg.props.push({ type: 'barrier', offset: 1.46, scale: 1.05 });
    }
    if (i % 24 === 8) {
      seg.props.push({ type: 'tentRed', offset: -1.92, scale: 1.35 });
    }
    if (i % 24 === 20) {
      seg.props.push({ type: 'tentBlue', offset: 1.92, scale: 1.35 });
    }
    if (Math.abs(seg.curve) > 1.4 && i % 9 === 0) {
      const outside = seg.curve > 0 ? -1.36 : 1.36;
      seg.props.push({ type: 'sign', offset: outside, scale: 0.95, dir: seg.curve > 0 ? 1 : -1 });
      seg.props.push({ type: 'barrier', offset: outside * 1.15, scale: 1.0 });
    }
    if (i % 68 === 32) {
      const side = (i % 136 === 32) ? -0.68 : 0.68;
      seg.oilSlick = { x: side, w: 0.34 };
    }
  }

  // Place Boost Pads (x offset on road)
  const boostIndices = [55, 175, 290, 410, 525, 650];
  boostIndices.forEach((idx, k) => {
    const sIdx = idx % segments.length;
    const laneX = k % 2 === 0 ? -0.35 : 0.35;
    for (let j = 0; j < 4; j++) {
      segments[(sIdx + j) % segments.length].boostPad = { x: laneX, w: 0.34 };
    }
  });

  // Place Jump Ramps (launch player airborne for TRICK BOOST!)
  const rampIndices = [135, 345, 580];
  rampIndices.forEach((idx) => {
    const sIdx = idx % segments.length;
    for (let j = 0; j < 4; j++) {
      segments[(sIdx + j) % segments.length].ramp = true;
    }
  });

  // Place Mystery Item Box rows across road
  const itemRows = [95, 240, 465, 620];
  itemRows.forEach((idx) => {
    const sIdx = idx % segments.length;
    segments[sIdx].itemBoxes = [
      { x: -0.55, active: true, respawn: 0 },
      { x: 0, active: true, respawn: 0 },
      { x: 0.55, active: true, respawn: 0 },
    ];
  });

  // Precompute 2D closed mini-map spline from segment curves
  miniMapPts = [];
  let mx = 0;
  let my = 0;
  let heading = -Math.PI / 2;
  const rawPts = [];
  for (let i = 0; i < segments.length; i += 4) {
    heading += segments[i].curve * 0.0155;
    mx += Math.cos(heading) * 6;
    my += Math.sin(heading) * 6;
    rawPts.push({ x: mx, y: my, idx: i });
  }
  // Smooth closure correction so mini-map forms a clean closed circuit
  const endPt = rawPts[rawPts.length - 1];
  const closed = rawPts.map((pt, i) => {
    const t = i / (rawPts.length - 1);
    return { x: pt.x - endPt.x * t, y: pt.y - endPt.y * t, idx: pt.idx };
  });
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of closed) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  miniMapPts = closed.map((p) => ({
    x: (p.x - (minX + maxX) * 0.5) / span,
    y: (p.y - (minY + maxY) * 0.5) / span,
    idx: p.idx,
  }));
}

buildTrack();

function createAiKarts() {
  const roster = [
    { name: 'NEO-BLUE', body: '#3b82f6', helmet: '#f8fafc', sprite: 'carBlue', lane: -0.45, pace: 0.99 },
    { name: 'SOLAR-GOLD', body: '#f59e0b', helmet: '#1e293b', sprite: 'carYellow', lane: 0.45, pace: 0.96 },
    { name: 'NEON-LIME', body: '#22c55e', helmet: '#ffffff', sprite: 'carGreen', lane: -0.25, pace: 0.93 },
    { name: 'SHADOW-BLK', body: '#475569', helmet: '#fde047', sprite: 'carBlack', lane: 0.25, pace: 0.90 },
    { name: 'CRIMSON-X', body: '#ef4444', helmet: '#fef08a', sprite: 'carRed', lane: 0.0, pace: 0.87 },
  ];
  return roster.map((r, idx) => ({
    ...r,
    z: (idx + 1) * 420,
    totalDist: (idx + 1) * 420,
    x: r.lane,
    targetX: r.lane,
    speed: 0,
    wobblePhase: Math.random() * Math.PI * 2,
    finishTime: null,
  }));
}

function startRace() {
  mode = 'countdown';
  countdown = 3.2;
  lastCountBeep = 4;
  raceTime = 0;
  particles = [];
  callouts = [];

  // Reset item boxes
  for (const seg of segments) {
    for (const box of seg.itemBoxes) {
      box.active = true;
      box.respawn = 0;
    }
  }

  Object.assign(player, {
    z: 0,
    x: 0,
    y: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    lap: 1,
    totalDist: 0,
    drifting: false,
    driftDir: 0,
    driftCharge: 0,
    boostTime: 0,
    boostPower: 0,
    shieldTime: 0,
    item: null,
    itemRollTime: 0,
    trickDone: false,
    trickSpin: 0,
    hitCooldown: 0,
    finishTime: null,
  });

  aiKarts = createAiKarts();

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  hudLeft.hidden = false;
  hudItemBox.hidden = false;
  hudWheelBox.hidden = false;
  updateItemHud();
}

function addCallout(text, color = '#fde047', scale = 1) {
  callouts.push({ text, color, scale, life: 1.25, maxLife: 1.25 });
}

function updateItemHud() {
  if (player.itemRollTime > 0) {
    const flip = Math.floor(totalTime * 16) % 2 === 0;
    hudItemIcon.textContent = flip ? '🍄' : '🛡️';
    hudItemName.textContent = '抽取道具中…';
  } else if (player.item === 'mushroom') {
    hudItemIcon.textContent = '🍄';
    hudItemName.textContent = '冲刺蘑菇 · 按侧键/E 发射';
  } else if (player.item === 'shield') {
    hudItemIcon.textContent = '🛡️';
    hudItemName.textContent = '星光护盾 · 按侧键/E 激活';
  } else {
    hudItemIcon.textContent = '—';
    hudItemName.textContent = '穿过前方 ？道具箱拾取';
  }
}

function useItem() {
  if (!player.item || player.itemRollTime > 0) return;
  if (player.item === 'mushroom') {
    player.boostTime = Math.max(player.boostTime, 1.9);
    player.boostPower = Math.max(player.boostPower, 4600);
    shell.sfx.whoosh(1.45);
    shell.sfx.chime(7);
    shakeAmt = 7;
    addCallout('🍄 TURBO MUSHROOM!', '#fb7185', 1.15);
  } else if (player.item === 'shield') {
    player.shieldTime = 5.5;
    player.boostTime = Math.max(player.boostTime, 1.1);
    player.boostPower = Math.max(player.boostPower, 2200);
    shell.sfx.chime(9);
    shell.sfx.tone({ freq: 520, endFreq: 1040, duration: 0.25, type: 'triangle', gain: 0.16 });
    addCallout('🛡️ STAR SHIELD ON!', '#38bdf8', 1.15);
  }
  player.item = null;
  updateItemHud();
}

function triggerAirTrick() {
  if (player.trickDone || player.y <= 35) return;
  player.trickDone = true;
  player.trickSpin = Math.PI * 2;
  player.vy += 260;
  shell.sfx.chime(10);
  shell.sfx.whoosh(1.5);
  addCallout('⚡ TRICK BOOST! 空中特技!', '#fde047', 1.25);
}

function findSegment(z) {
  const idx = Math.floor(z / SEG_LEN) % segments.length;
  return segments[idx < 0 ? idx + segments.length : idx];
}

function formatRaceTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function getRankings() {
  const all = [
    { name: 'YOU (玩家)', isPlayer: true, dist: player.totalDist, finishTime: player.finishTime, color: '#ec4899' },
    ...aiKarts.map((ai) => ({ name: ai.name, isPlayer: false, dist: ai.totalDist, finishTime: ai.finishTime, color: ai.body })),
  ];
  all.sort((a, b) => {
    if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
    if (a.finishTime !== null) return -1;
    if (b.finishTime !== null) return 1;
    return b.dist - a.dist;
  });
  return all;
}

function finishRace() {
  mode = 'finished';
  player.finishTime = raceTime;
  shell.sfx.fanfare();

  const ranks = getRankings();
  const pRank = ranks.findIndex((r) => r.isPlayer) + 1;
  const titles = ['🏆 海岸冠军！', '🥈 亚军冲线！', '🥉 季军领奖台！', '第 4 名完赛', '第 5 名完赛', '第 6 名完赛'];
  resKicker.textContent = `${selectedCC}cc GRAND PRIX · ${formatRaceTime(raceTime)}`;
  resTitle.textContent = titles[Math.min(5, pRank - 1)];
  resSub.textContent = pRank === 1
    ? '漂移氮气与空中特技完美衔接，称霸落日海岸公路！'
    : '多利用弯道漂移三级火花、加速带与跳台特技反超夺冠！';

  standingsList.innerHTML = ranks.map((r, i) => `
    <div class="standing-row${r.isPlayer ? ' player' : ''}">
      <span>#${i + 1} · <span style="color:${r.color}">●</span> ${r.name}</span>
      <strong>${r.finishTime !== null ? formatRaceTime(r.finishTime) : `+${Math.max(0.2, ((player.totalDist - r.dist) / 10000)).toFixed(1)}s`}</strong>
    </div>
  `).join('');

  resultOverlay.hidden = false;
}

function stepSimulation(dt) {
  totalTime += dt;
  shakeAmt = Math.max(0, shakeAmt - dt * 18);

  // Update callouts & particles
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

  // Menu ambient cruise preview
  if (mode === 'menu') {
    const segM = findSegment(player.z);
    skyOffset += segM.curve * dt * 110;
    player.z = (player.z + 5200 * dt) % trackLength;
    player.x = Math.sin(totalTime * 0.7) * 0.35;
    return;
  }

  // Countdown 3..2..1..GO!
  if (mode === 'countdown') {
    countdown -= dt;
    const ceilC = Math.ceil(countdown);
    if (ceilC < lastCountBeep && ceilC >= 1) {
      lastCountBeep = ceilC;
      shell.sfx.tone({ freq: 520, duration: 0.14, type: 'triangle', gain: 0.18 });
    }
    if (countdown <= 0) {
      mode = 'racing';
      shell.sfx.tone({ freq: 920, endFreq: 1180, duration: 0.28, type: 'sawtooth', gain: 0.18 });
      addCallout('GO!! 极速发车!', '#34f5a8', 1.35);
    }
    return;
  }

  const maxSpeed = CC_SPEED[selectedCC] || 13200;

  // Steering input (Keyboard overrides smoothly, else StickS3 Roll)
  let rawSteer = 0;
  let kbSteer = false;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) { rawSteer -= 1; kbSteer = true; }
  if (keys.has('ArrowRight') || keys.has('KeyD')) { rawSteer += 1; kbSteer = true; }

  if (!kbSteer && imuActive) {
    const dz = 0.05;
    const r = Math.abs(imuRoll) < dz ? 0 : (imuRoll - Math.sign(imuRoll) * dz) / (1 - dz);
    rawSteer = Math.max(-1, Math.min(1, r * 1.55));
  }

  player.steer += (rawSteer - player.steer) * (1 - Math.exp(-12 * dt));

  if (mode === 'finished') {
    // Victory cruise auto-pilot
    player.speed += (maxSpeed * 0.62 - player.speed) * dt * 2;
    player.z = (player.z + player.speed * dt) % trackLength;
    player.x *= Math.exp(-3 * dt);
    return;
  }

  raceTime += dt;
  player.boostTime = Math.max(0, player.boostTime - dt);
  player.shieldTime = Math.max(0, player.shieldTime - dt);
  player.hitCooldown = Math.max(0, player.hitCooldown - dt);

  if (player.itemRollTime > 0) {
    player.itemRollTime -= dt;
    if (player.itemRollTime <= 0) {
      player.item = Math.random() < 0.58 ? 'mushroom' : 'shield';
      shell.sfx.chime(6);
    }
    updateItemHud();
  }

  // Respawn eaten item boxes
  for (const seg of segments) {
    for (const box of seg.itemBoxes) {
      if (!box.active) {
        box.respawn -= dt;
        if (box.respawn <= 0) box.active = true;
      }
    }
  }

  // Braking & acceleration (Mario Kart arcade auto-throttle!)
  const braking = keys.has('KeyS') || keys.has('ArrowDown');
  const offRoad = Math.abs(player.x) > 1.04 && player.y <= 5 && player.shieldTime <= 0 && player.boostTime <= 0;
  const targetMax = (player.boostTime > 0 ? maxSpeed + player.boostPower : maxSpeed) * (offRoad ? 0.56 : 1);

  if (braking) {
    player.speed = Math.max(0, player.speed - 9500 * dt);
  } else if (player.speed < targetMax) {
    const accel = player.boostTime > 0 ? 14000 : 5400;
    player.speed = Math.min(targetMax, player.speed + accel * dt);
  } else {
    player.speed += (targetMax - player.speed) * Math.min(1, dt * 3.8);
  }

  // Drift Hold Logic (Space or StickS3 primary)
  const driftHeld = imuDrift || keys.has('Space');
  if (driftHeld && player.y <= 5 && player.speed > maxSpeed * 0.45) {
    if (!player.drifting && Math.abs(player.steer) > 0.16) {
      player.drifting = true;
      player.driftDir = Math.sign(player.steer);
      player.driftCharge = 0;
      shell.sfx.tone({ freq: 240, endFreq: 380, duration: 0.08, type: 'triangle', gain: 0.1 });
    }
    if (player.drifting) {
      const chargeRate = 0.72 + Math.abs(player.steer) * 0.78;
      const prevLv = Math.floor(player.driftCharge);
      player.driftCharge = Math.min(3.0, player.driftCharge + chargeRate * dt);
      const newLv = Math.floor(player.driftCharge);
      if (newLv > prevLv && newLv >= 1) {
        shell.sfx.chime(newLv * 2 + 2);
      }
    }
  } else if (player.drifting) {
    // Release drift -> fire Mini-Turbo!
    const lv = Math.floor(player.driftCharge);
    if (lv >= 1) {
      player.boostTime = Math.max(player.boostTime, 0.55 + lv * 0.45);
      player.boostPower = Math.max(player.boostPower, 1800 + lv * 1050);
      shell.sfx.whoosh(1.1 + lv * 0.22);
      shakeAmt = 3 + lv * 2;
      const labels = ['', 'MINI-TURBO!', 'SUPER-TURBO!!', 'ULTRA-TURBO!!!'];
      const colors = ['', '#38bdf8', '#facc15', '#f472b6'];
      addCallout(labels[lv], colors[lv], 0.95 + lv * 0.15);
    }
    player.drifting = false;
    player.driftDir = 0;
    player.driftCharge = 0;
  }

  // Advance player along road
  const seg = findSegment(player.z);
  const speedRatio = player.speed / maxSpeed;
  skyOffset += seg.curve * speedRatio * dt * 260 + player.steer * speedRatio * dt * 35;
  const prevZ = player.z;
  const dz = player.speed * dt;
  player.z = (player.z + dz) % trackLength;
  player.totalDist += dz;

  // Emit drift sparks, tire smoke & nitro flame particles!
  const kartBaseY = viewH * 0.85 - player.y * 0.34;
  const kartBaseX = viewW * 0.5;
  const kartW = Math.min(viewW * 0.16, 148);
  if (player.drifting && player.driftCharge > 0.15 && player.y <= 5) {
    const sparkColor = player.driftCharge >= 3 ? '#f472b6' : player.driftCharge >= 2 ? '#facc15' : '#38bdf8';
    for (const side of [-1, 1]) {
      if (Math.random() < 0.75) {
        particles.push({
          sprite: 'spark',
          x: kartBaseX + side * kartW * 0.32 + (Math.random() - 0.5) * 14,
          y: kartBaseY - 4 + (Math.random() - 0.5) * 8,
          vx: (-player.driftDir * 140) + (Math.random() - 0.5) * 120,
          vy: 60 + Math.random() * 90,
          size: 28 + Math.random() * 24,
          grow: 24,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 10,
          life: 0.22 + Math.random() * 0.16,
          maxLife: 0.38,
          color: sparkColor,
          additive: true,
        });
      }
      if (Math.random() < 0.45) {
        particles.push({
          sprite: 'smoke',
          x: kartBaseX + side * kartW * 0.3,
          y: kartBaseY + 2,
          vx: -player.driftDir * 70 + (Math.random() - 0.5) * 50,
          vy: 45 + Math.random() * 55,
          size: 32 + Math.random() * 20,
          grow: 75,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 4,
          life: 0.36 + Math.random() * 0.22,
          maxLife: 0.58,
          color: '#e2e8f0',
          additive: false,
        });
      }
    }
  }
  if (player.boostTime > 0) {
    for (const side of [-1, 1]) {
      if (Math.random() < 0.85) {
        particles.push({
          sprite: 'flare',
          x: kartBaseX + side * kartW * 0.14 + (Math.random() - 0.5) * 8,
          y: kartBaseY + 10,
          vx: (Math.random() - 0.5) * 40,
          vy: 150 + Math.random() * 140,
          size: 40 + Math.random() * 28,
          grow: 40,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 8,
          life: 0.16 + Math.random() * 0.12,
          maxLife: 0.28,
          color: '#38bdf8',
          additive: true,
        });
      }
    }
  } else if (offRoad && player.speed > 2600 && Math.random() < 0.5) {
    particles.push({
      sprite: 'smoke',
      x: kartBaseX + (Math.random() - 0.5) * kartW * 0.6,
      y: kartBaseY + 4,
      vx: (Math.random() - 0.5) * 60,
      vy: 60 + Math.random() * 50,
      size: 28 + Math.random() * 18,
      grow: 60,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 3,
      life: 0.34,
      maxLife: 0.34,
      color: '#d97706',
      additive: false,
    });
  }
  if (particles.length > 90) particles.splice(0, particles.length - 90);

  // Lap detection
  if (player.z < prevZ) {
    player.lap++;
    if (player.lap > TOTAL_LAPS) {
      finishRace();
      return;
    } else {
      shell.sfx.chime(player.lap * 3);
      addCallout(player.lap === TOTAL_LAPS ? '🔥 FINAL LAP!' : `LAP ${player.lap} / ${TOTAL_LAPS}`, '#fde047', 1.25);
    }
  }

  // Lateral steering + centrifugal curve force
  const driftSteerBonus = player.drifting ? player.driftDir * 0.58 : 0;
  const steerForce = (player.steer * 1.95 + driftSteerBonus) * Math.min(1.15, speedRatio + 0.25);
  const centrifugal = seg.curve * 0.34 * speedRatio * speedRatio;
  player.x += (steerForce - centrifugal) * dt;
  player.x = Math.max(-1.68, Math.min(1.68, player.x));

  // Airborne jump physics & Trick check
  if (player.y > 0 || player.vy > 0) {
    player.vy -= 2650 * dt;
    player.y += player.vy * dt;
    if (player.trickSpin > 0) {
      player.trickSpin = Math.max(0, player.trickSpin - dt * 11.5);
    }
    if (imuTrickSpike && !player.trickDone && player.y > 35) {
      imuTrickSpike = false;
      triggerAirTrick();
    }
    if (player.y <= 0) {
      player.y = 0;
      player.vy = 0;
      if (player.trickDone) {
        player.boostTime = Math.max(player.boostTime, 1.55);
        player.boostPower = Math.max(player.boostPower, 4200);
        shell.sfx.whoosh(1.45);
        shakeAmt = 6;
        addCallout('🚀 LANDING BOOST!', '#34f5a8', 1.15);
      } else {
        shell.sfx.hit(0.45);
      }
      player.trickDone = false;
      player.trickSpin = 0;
    }
  } else {
    imuTrickSpike = false;
    // Check Jump Ramp launch
    if (seg.ramp && Math.abs(player.x) < 0.92 && player.speed > 5500) {
      player.vy = 1120;
      player.y = 12;
      player.trickDone = false;
      shell.sfx.tone({ freq: 280, endFreq: 720, duration: 0.22, type: 'triangle', gain: 0.18 });
      addCallout('飞跃跳台！上甩 / 按 W 特技！', '#38bdf8', 0.95);
    }
    // Check Boost Pad
    if (seg.boostPad && Math.abs(player.x - seg.boostPad.x) < seg.boostPad.w * 0.72) {
      if (player.boostTime < 0.6) {
        shell.sfx.whoosh(1.3);
        shell.sfx.chime(5);
        addCallout('⚡ BOOST PAD!', '#38bdf8', 1.0);
      }
      player.boostTime = Math.max(player.boostTime, 1.05);
      player.boostPower = Math.max(player.boostPower, 3400);
      shakeAmt = Math.max(shakeAmt, 4);
    }
  }

  // Check Mystery Item Box pickup
  if (seg.itemBoxes.length > 0 && player.y < 140) {
    for (const box of seg.itemBoxes) {
      if (box.active && Math.abs(player.x - box.x) < 0.28) {
        box.active = false;
        box.respawn = 6.0;
        shell.sfx.clang();
        if (!player.item && player.itemRollTime <= 0) {
          player.itemRollTime = 0.75;
          updateItemHud();
        } else {
          player.boostTime = Math.max(player.boostTime, 0.55);
          player.boostPower = Math.max(player.boostPower, 1800);
        }
      }
    }
  }

  // Update 5 AI Karts + Kart-to-Kart Collision
  const totalTrackGoal = trackLength * TOTAL_LAPS;
  for (const ai of aiKarts) {
    // Gentle rubber-banding so races stay exciting & fair
    const gap = player.totalDist - ai.totalDist;
    const rubber = Math.max(-0.11, Math.min(0.11, gap / 28000));
    const aiTarget = maxSpeed * (ai.pace + rubber);
    ai.speed += (aiTarget - ai.speed) * Math.min(1, dt * 2.5);

    const step = ai.speed * dt;
    ai.z = (ai.z + step) % trackLength;
    ai.totalDist += step;

    if (ai.finishTime === null && ai.totalDist >= totalTrackGoal) {
      ai.finishTime = raceTime;
    }

    // Smooth weave across racing line
    ai.x += (ai.targetX + Math.sin(totalTime * 0.9 + ai.wobblePhase) * 0.25 - ai.x) * dt * 2.2;
    ai.x = Math.max(-0.82, Math.min(0.82, ai.x));

    // Player collision with AI kart
    let relZ = ai.z - player.z;
    if (relZ < -trackLength / 2) relZ += trackLength;
    if (relZ > trackLength / 2) relZ -= trackLength;

    if (Math.abs(relZ) < 150 && Math.abs(ai.x - player.x) < 0.27 && player.y < 90 && player.hitCooldown <= 0) {
      player.hitCooldown = 0.45;
      if (player.shieldTime > 0 || player.boostTime > 0) {
        // Knock AI aside!
        ai.speed *= 0.65;
        ai.x += Math.sign(ai.x - player.x || 1) * 0.35;
        shell.sfx.clang();
        shakeAmt = 5;
        addCallout('💥 BUMP!', '#38bdf8', 0.95);
      } else {
        player.speed *= 0.78;
        player.x += Math.sign(player.x - ai.x || 1) * 0.22;
        shell.sfx.hit(0.7);
        shakeAmt = 6;
      }
    }
  }

  // Update HUD
  const ranks = getRankings();
  const pos = ranks.findIndex((r) => r.isPlayer) + 1;
  const sufs = ['ST', 'ND', 'RD', 'TH', 'TH', 'TH'];
  hudPos.textContent = String(pos);
  hudPosSuf.textContent = sufs[pos - 1] || 'TH';
  hudLap.textContent = `${Math.min(TOTAL_LAPS, player.lap)} / ${TOTAL_LAPS}`;
  hudTime.textContent = formatRaceTime(raceTime);
  hudSpeed.textContent = `${Math.round((player.speed / maxSpeed) * 185)} km/h`;

  wheelSvg.style.transform = `rotate(${(player.steer * 72).toFixed(1)}deg)`;
  hudDriftFill.style.width = `${Math.min(100, (player.driftCharge / 3) * 100).toFixed(0)}%`;
  if (player.drifting) {
    const lv = Math.floor(player.driftCharge);
    hudDriftLabel.textContent = lv >= 3 ? '🔥 ULTRA 涡轮就绪！松键喷射' : lv === 2 ? '⚡ SUPER 火花蓄力中…' : lv === 1 ? '💙 MINI 涡轮蓄力中…' : '漂移切弯中…';
  } else if (player.boostTime > 0) {
    hudDriftLabel.textContent = '🚀 氮气加速喷射中！';
  } else {
    hudDriftLabel.textContent = '按住 语音键 / Space 漂移蓄力';
  }
}

// Pseudo-3D Projection Helper
function project(p, camX, camY, camZ, width, height) {
  p.camera.x = (p.world.x || 0) - camX;
  p.camera.y = (p.world.y || 0) - camY;
  p.camera.z = (p.world.z || 0) - camZ;
  const denom = Math.max(1, p.camera.z);
  p.screen.scale = CAM_DEPTH / denom;
  p.screen.x = width * 0.5 + p.screen.scale * p.camera.x * width * 0.5;
  p.screen.y = height * 0.5 - p.screen.scale * p.camera.y * height * 0.5;
  p.screen.w = p.screen.scale * ROAD_W * width * 0.5;
}

function drawPoly(x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function renderScene() {
  const shx = shakeAmt > 0.2 ? (Math.random() - 0.5) * shakeAmt * 2 : 0;
  const shy = shakeAmt > 0.2 ? (Math.random() - 0.5) * shakeAmt * 2 : 0;

  ctx.save();
  ctx.translate(shx, shy);

  const horizon = viewH * 0.46;

  // Vibrant Sunset Coastal Sky
  const sky = ctx.createLinearGradient(0, 0, 0, horizon + 20);
  sky.addColorStop(0, '#0f172a');
  sky.addColorStop(0.35, '#1d4ed8');
  sky.addColorStop(0.7, '#ec4899');
  sky.addColorStop(1, '#fbbf24');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, viewW, horizon + 20);

  // Glowing Coastal Sun
  const sunX = viewW * 0.5 - player.steer * 45;
  const sunY = horizon - 38;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 140);
  sunGlow.addColorStop(0, 'rgba(254, 240, 138, 0.98)');
  sunGlow.addColorStop(0.4, 'rgba(251, 146, 60, 0.5)');
  sunGlow.addColorStop(1, 'rgba(236, 72, 153, 0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 140, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 44, 0, Math.PI * 2);
  ctx.fill();

  // Parallax Clouds, Mountains & Coastal Hills
  const baseSeg = findSegment(player.z);
  const bgOffset = (player.z * 0.002 + player.steer * 0.4) % (Math.PI * 2);

  // Turquoise ocean band on horizon
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, horizon - 2, viewW, viewH - horizon + 2);

  // Real Kenney scenic parallax layers (clouds -> distant mountains -> hills)
  sprites.drawParallax(ctx, 'clouds', skyOffset * 0.22 + totalTime * 16, horizon - viewH * 0.38, viewW, viewH * 0.28, { alpha: 0.65 });
  const drewMountains = sprites.drawParallax(ctx, 'mountains', skyOffset * 0.52, horizon - viewH * 0.23, viewW, viewH * 0.25, { alpha: 0.78 });
  const drewHills = sprites.drawParallax(ctx, 'hills', skyOffset * 0.88, horizon - viewH * 0.13, viewW, viewH * 0.15, { alpha: 0.84 });

  if (!drewMountains && !drewHills) {
    // Procedural silhouette fallback while parallax images load
    ctx.fillStyle = '#312e81';
    ctx.beginPath();
    ctx.moveTo(0, horizon + 4);
    for (let x = 0; x <= viewW; x += 28) {
      const h = 18 + Math.sin(x * 0.008 + bgOffset * 3) * 18 + Math.cos(x * 0.017 - bgOffset * 2) * 12;
      ctx.lineTo(x, horizon - Math.max(2, h));
    }
    ctx.lineTo(viewW, horizon + 4);
    ctx.closePath();
    ctx.fill();
  }

  // Project Road Segments
  const basePercent = (player.z % SEG_LEN) / SEG_LEN;
  const playerYGround = baseSeg.p1.world.y + (baseSeg.p2.world.y - baseSeg.p1.world.y) * basePercent;
  const camY = playerYGround + CAM_HEIGHT + player.y * 0.65;
  const camX = player.x * ROAD_W;

  let xAccum = 0;
  let dxAccum = -(baseSeg.curve * basePercent);
  let maxY = viewH;

  const visibleSegs = [];
  for (let n = 0; n < DRAW_DIST; n++) {
    const segIdx = (baseSeg.index + n) % segments.length;
    const seg = segments[segIdx];
    const looped = segIdx < baseSeg.index;
    const camZ = player.z - (looped ? trackLength : 0);

    project(seg.p1, camX - xAccum, camY, camZ, viewW, viewH);
    project(seg.p2, camX - xAccum - dxAccum, camY, camZ, viewW, viewH);

    xAccum += dxAccum;
    dxAccum += seg.curve;

    seg.clip = maxY;
    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) {
      continue;
    }

    const x1 = seg.p1.screen.x, y1 = seg.p1.screen.y, w1 = seg.p1.screen.w;
    const x2 = seg.p2.screen.x, y2 = seg.p2.screen.y, w2 = seg.p2.screen.w;

    // Left Side: Sparkling Ocean + Golden Beach Sand; Right Side: Lush Coastal Grass
    const oceanColor = (Math.floor(segIdx / 3) % 2 === 0) ? '#0369a1' : '#0284c7';
    ctx.fillStyle = oceanColor;
    ctx.fillRect(0, y2, x2 - w2 * 1.4, y1 - y2 + 1);
    drawPoly(x1 - w1 * 2.3, y1, x1 - w1 * 1.15, y1, x2 - w2 * 1.15, y2, x2 - w2 * 2.3, y2, seg.color.sand);

    ctx.fillStyle = seg.color.grass;
    ctx.fillRect(x2 + w2 * 1.15, y2, viewW - (x2 + w2 * 1.15), y1 - y2 + 1);

    // Rumble Kerbs
    const r1 = w1 * 1.16;
    const r2 = w2 * 1.16;
    drawPoly(x1 - r1, y1, x1 + r1, y1, x2 + r2, y2, x2 - r2, y2, seg.color.rumble);

    // Asphalt Road
    const roadColor = (segIdx < 4) ? (segIdx % 2 === 0 ? '#f8fafc' : '#111827') : seg.color.road;
    drawPoly(x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, roadColor);

    // Center Dashed Lanes (3 lanes)
    if (seg.color.lane && segIdx >= 4) {
      const lw1 = w1 * 0.032;
      const lw2 = w2 * 0.032;
      for (const laneOff of [-0.34, 0.34]) {
        drawPoly(
          x1 + w1 * laneOff - lw1, y1,
          x1 + w1 * laneOff + lw1, y1,
          x2 + w2 * laneOff + lw2, y2,
          x2 + w2 * laneOff - lw2, y2,
          seg.color.lane
        );
      }
    }

    // Boost Pad Strip + Kenney Yellow Chevron Arrow
    if (seg.boostPad) {
      const bx1 = x1 + w1 * seg.boostPad.x;
      const bx2 = x2 + w2 * seg.boostPad.x;
      const bw1 = w1 * seg.boostPad.w * 0.5;
      const bw2 = w2 * seg.boostPad.w * 0.5;
      const pulse = Math.sin(totalTime * 16 - segIdx) > 0 ? '#38bdf8' : '#fde047';
      drawPoly(bx1 - bw1, y1, bx1 + bw1, y1, bx2 + bw2, y2, bx2 - bw2, y2, pulse);
      const midX = (bx1 + bx2) * 0.5;
      const midY = (y1 + y2) * 0.5;
      const aw = Math.max(6, (bw1 + bw2) * 0.9);
      const ah = Math.max(3, (y1 - y2) * 0.95);
      sprites.draw(ctx, 'arrowYellow', midX, midY, aw, ah, { alpha: 0.92 });
    }

    // Trackside Oil Slick Hazard Patch
    if (seg.oilSlick) {
      const ox = (x1 + x2) * 0.5 + ((w1 + w2) * 0.5) * seg.oilSlick.x;
      const oy = (y1 + y2) * 0.5;
      const ow = Math.max(8, ((w1 + w2) * 0.5) * seg.oilSlick.w);
      const oh = Math.max(4, ow * 0.34);
      sprites.draw(ctx, 'oil', ox, oy, ow, oh, { alpha: 0.88 });
    }

    // Jump Ramp Surface
    if (seg.ramp) {
      const rampCol = segIdx % 2 === 0 ? '#f97316' : '#fef08a';
      drawPoly(x1 - w1 * 0.85, y1, x1 + w1 * 0.85, y1, x2 + w2 * 0.85, y2 - w2 * 0.06, x2 - w2 * 0.85, y2 - w2 * 0.06, rampCol);
    }

    maxY = y2;
    visibleSegs.push(seg);
  }

  // Painter's Algorithm (Far to Near) for Roadside Props, Start Gantry, Item Boxes, and AI Karts
  for (let i = visibleSegs.length - 1; i >= 0; i--) {
    const seg = visibleSegs[i];
    const s = seg.p1.screen.scale;
    const sx = seg.p1.screen.x;
    const sy = seg.p1.screen.y;
    const sw = seg.p1.screen.w;

    // Start / Finish Gantry Arch
    if (seg.index === 2) {
      drawStartGantry(sx, sy, sw, seg.clip);
    }

    // Roadside Props
    for (const pr of seg.props) {
      const px = sx + sw * pr.offset;
      drawProp(pr, px, sy, s * ROAD_W * 0.55 * pr.scale, seg.clip);
    }

    // Mystery Item Boxes
    for (const box of seg.itemBoxes) {
      if (!box.active) continue;
      const bx = sx + sw * box.x;
      const bSize = Math.max(4, sw * 0.14);
      drawItemBox(bx, sy - bSize * 0.9 + Math.sin(totalTime * 6 + box.x * 4) * bSize * 0.15, bSize, seg.clip);
    }

    // AI Karts on this segment
    for (const ai of aiKarts) {
      const aiSegIdx = Math.floor(ai.z / SEG_LEN) % segments.length;
      if (aiSegIdx === seg.index) {
        const kx = sx + sw * ai.x;
        const kw = Math.max(10, sw * 0.24);
        drawKartSprite(kx, sy, kw, ai.body, ai.helmet, 0, false, 0, false, seg.clip, ai.sprite);
      }
    }
  }

  // Player Kart (Foreground Center-Bottom)
  const kartBaseY = viewH * 0.85 - player.y * 0.34;
  const kartBaseX = viewW * 0.5;
  const kartW = Math.min(viewW * 0.16, 148);
  const bounce = player.y <= 1 ? Math.sin(totalTime * 38) * Math.min(2.5, player.speed / 4500) : 0;

  // Player ground shadow stays on road when airborne!
  ctx.fillStyle = `rgba(0, 0, 0, ${Math.max(0.18, 0.45 - player.y / 800)})`;
  ctx.beginPath();
  ctx.ellipse(kartBaseX, viewH * 0.865, kartW * 0.52, kartW * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(kartBaseX, kartBaseY + bounce);
  if (player.trickSpin > 0.01) {
    ctx.rotate(player.trickSpin);
  }
  const leanAngle = player.steer * 0.18 + (player.drifting ? player.driftDir * 0.24 : 0);
  drawKartSprite(0, 0, kartW, '#ec4899', '#fef08a', leanAngle, player.boostTime > 0, player.drifting ? player.driftCharge : 0, player.shieldTime > 0, viewH + 200, 'carRed');
  ctx.restore();

  // Render Drift Sparks, Tire Smoke & Nitro Flame Particles
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife);
    if (!sprites.draw(ctx, p.sprite, p.x, p.y, p.size, p.size, { rot: p.rot || 0, alpha: a * (p.additive ? 0.9 : 0.48), additive: !!p.additive })) {
      ctx.save();
      ctx.globalAlpha = a * 0.7;
      ctx.fillStyle = p.color || '#fde047';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Radial Anime Speed Lines during Nitro / Drift Boost / Trick Boost!
  if (player.boostTime > 0) {
    drawSpeedLines();
  }

  // Countdown Banner
  if (mode === 'countdown') {
    const num = Math.max(1, Math.ceil(countdown));
    ctx.save();
    ctx.font = '900 108px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(String(num), viewW * 0.5 + 4, viewH * 0.38 + 4);
    ctx.fillStyle = num === 1 ? '#34f5a8' : '#fde047';
    ctx.fillText(String(num), viewW * 0.5, viewH * 0.38);
    ctx.restore();
  }

  // Dynamic Floating Callouts
  callouts.forEach((c, idx) => {
    const a = Math.min(1, c.life / 0.35);
    const y = viewH * 0.29 - idx * 36 - (1 - c.life / c.maxLife) * 28;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `900 ${Math.round(28 * c.scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 6;
    ctx.strokeText(c.text, viewW * 0.5, y);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, viewW * 0.5, y);
    ctx.restore();
  });

  // Live Circuit Mini-Map (Top-Right below shell topbar)
  if (mode !== 'menu') {
    drawMiniMap();
  }

  ctx.restore();
}

function drawStartGantry(sx, sy, sw, clipY) {
  if (sy > clipY + 40) return;
  const h = sw * 0.72;
  const poleW = Math.max(4, sw * 0.08);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, viewW, clipY);
  ctx.clip();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(sx - sw * 1.1, sy - h, poleW, h);
  ctx.fillRect(sx + sw * 1.1 - poleW, sy - h, poleW, h);

  // Checkered Banner
  const bh = Math.max(8, sw * 0.18);
  ctx.fillStyle = '#ec4899';
  ctx.fillRect(sx - sw * 1.12, sy - h, sw * 2.24, bh);
  ctx.fillStyle = '#fff';
  ctx.font = `900 ${Math.max(8, Math.round(bh * 0.65))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SUNSET COASTAL GP', sx, sy - h + bh * 0.5);
  ctx.restore();
}

function drawProp(pr, x, y, size, clipY) {
  if (size < 5 || y - size * 2.2 > clipY) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, viewW, clipY);
  ctx.clip();

  if (pr.type === 'tires') {
    const w = size * 0.72;
    if (!sprites.drawFit(ctx, 'tiresRed', x, y - w * 0.45, w)) {
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(x, y - w * 0.45, w * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Stacked second tire for 3D depth
      sprites.drawFit(ctx, 'tiresRed', x, y - w * 0.88, w * 0.92);
    }
  } else if (pr.type === 'barrier') {
    const w = size * 1.45;
    if (!sprites.drawFit(ctx, 'barrierRed', x, y - w * 0.16, w)) {
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x - w * 0.5, y - size * 0.4, w, size * 0.4);
    }
  } else if (pr.type === 'tentRed' || pr.type === 'tentBlue') {
    const w = size * 1.45;
    if (!sprites.drawFit(ctx, pr.type, x, y - w * 0.48, w)) {
      ctx.fillStyle = pr.type === 'tentRed' ? '#ef4444' : '#3b82f6';
      ctx.fillRect(x - w * 0.45, y - w * 0.85, w * 0.9, w * 0.85);
    }
  } else if (pr.type === 'cone') {
    const w = size * 0.55;
    if (!sprites.drawFit(ctx, 'cone', x, y - w * 0.46, w)) {
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(x - w * 0.4, y);
      ctx.lineTo(x, y - w);
      ctx.lineTo(x + w * 0.4, y);
      ctx.closePath();
      ctx.fill();
    }
  } else if (pr.type === 'sign') {
    const h = size * 1.05;
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x - size * 0.05, y - h, size * 0.1, h);
    const rot = pr.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    if (!sprites.drawFit(ctx, 'arrowYellow', x, y - h - size * 0.12, size * 0.72, { rot })) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x - size * 0.35, y - h - size * 0.3, size * 0.7, size * 0.46);
      ctx.fillStyle = '#111827';
      ctx.font = `900 ${Math.max(8, Math.round(size * 0.34))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pr.dir > 0 ? '▶' : '◀', x, y - h - size * 0.07);
    }
  }
  ctx.restore();
}

function drawItemBox(x, y, size, clipY) {
  if (y + size * 0.5 > clipY) return;
  ctx.save();
  ctx.translate(x, y);
  sprites.draw(ctx, 'flare', 0, 0, size * 2.4, size * 2.4, { rot: totalTime * 2, alpha: 0.48, additive: true });
  ctx.rotate(Math.sin(totalTime * 4 + x * 0.01) * 0.22);

  const hue = (totalTime * 150) % 360;
  ctx.fillStyle = `hsla(${hue}, 90%, 62%, 0.88)`;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, size * 0.08);
  ctx.fillRect(-size * 0.5, -size * 0.5, size, size);
  ctx.strokeRect(-size * 0.5, -size * 0.5, size, size);

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.max(8, Math.round(size * 0.72))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 1);
  ctx.restore();
}

function drawKartSprite(x, y, w, bodyColor, helmetColor, lean, boosting, driftCharge, shielded, clipY, spriteKey = 'carRed') {
  if (y - w * 1.4 > clipY) return;
  const h = w * 0.62;
  ctx.save();
  if (clipY < viewH + 100) {
    ctx.beginPath();
    ctx.rect(0, 0, viewW, clipY);
    ctx.clip();
  }
  ctx.translate(x, y);
  ctx.rotate(lean);

  const carW = w * 0.72;
  const carH = w * 1.16;
  const carCenterY = -carH * 0.46;

  // Nitro Exhaust Flame Flares (behind car rear bumper!)
  if (boosting) {
    const fl = w * (0.55 + Math.random() * 0.35);
    const drewFlareL = sprites.draw(ctx, 'flare', -carW * 0.24, 6 + fl * 0.2, fl, fl * 1.35, { alpha: 0.92, additive: true });
    const drewFlareR = sprites.draw(ctx, 'flare', carW * 0.24, 6 + fl * 0.2, fl, fl * 1.35, { alpha: 0.92, additive: true });
    if (!drewFlareL || !drewFlareR) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(-w * 0.22, -h * 0.1);
      ctx.lineTo(-w * 0.17, fl);
      ctx.lineTo(-w * 0.12, -h * 0.1);
      ctx.moveTo(w * 0.12, -h * 0.1);
      ctx.lineTo(w * 0.17, fl);
      ctx.lineTo(w * 0.22, -h * 0.1);
      ctx.fill();
    }
  }

  // Real Kenney Racing Car PNG (upright facing forward up the road!)
  if (!sprites.draw(ctx, spriteKey, 0, carCenterY, carW, carH)) {
    // Procedural fallback while car sprite loads
    ctx.fillStyle = '#0f172a';
    const tw = w * 0.22;
    const th = h * 0.46;
    ctx.fillRect(-w * 0.54, -th, tw, th);
    ctx.fillRect(w * 0.54 - tw, -th, tw, th);

    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.roundRect(-w * 0.42, -h * 0.68, w * 0.84, h * 0.55, w * 0.12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = Math.max(1.5, w * 0.02);
    ctx.stroke();

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-w * 0.44, -h * 0.84, w * 0.88, h * 0.15);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-w * 0.36, -h * 0.8, w * 0.72, h * 0.05);

    ctx.fillStyle = helmetColor;
    ctx.beginPath();
    ctx.arc(0, -h * 0.92, w * 0.19, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-w * 0.13, -h * 0.97, w * 0.26, h * 0.09);

    ctx.fillStyle = '#64748b';
    ctx.fillRect(-w * 0.22, -h * 0.24, w * 0.1, h * 0.16);
    ctx.fillRect(w * 0.12, -h * 0.24, w * 0.1, h * 0.16);
  }

  // Drift Tire Sparks (Kenney spark_05 additive bursts + tier glow)
  if (driftCharge > 0.2) {
    const sparkColor = driftCharge >= 3 ? '#f472b6' : driftCharge >= 2 ? '#facc15' : driftCharge >= 1 ? '#38bdf8' : '#e2e8f0';
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const sx = side * carW * (0.5 + Math.random() * 0.22);
      const sy = -carH * 0.08 + (Math.random() - 0.5) * carH * 0.16;
      const spSz = w * (0.36 + Math.random() * 0.25);
      if (!sprites.draw(ctx, 'spark', sx, sy, spSz, spSz, { rot: Math.random() * Math.PI, alpha: 0.88, additive: true })) {
        ctx.fillStyle = sparkColor;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(2, w * 0.045), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = sparkColor;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(3, w * 0.065), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Orbiting Star Shield Bubble + Lens Flare Glints
  if (shielded) {
    ctx.strokeStyle = `hsla(${(totalTime * 220) % 360}, 95%, 68%, 0.9)`;
    ctx.lineWidth = Math.max(2.5, w * 0.04);
    ctx.beginPath();
    ctx.arc(0, carCenterY, w * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    const ox = Math.cos(totalTime * 6) * w * 0.72;
    const oy = carCenterY + Math.sin(totalTime * 6) * w * 0.72;
    sprites.draw(ctx, 'flare', ox, oy, w * 0.65, w * 0.65, { alpha: 0.9, additive: true });
  }

  ctx.restore();
}

function drawSpeedLines() {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 2;
  const cx = viewW * 0.5;
  const cy = viewH * 0.5;
  const rOut = Math.hypot(cx, cy);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + totalTime * 2.4;
    const rIn = rOut * (0.58 + (i % 3) * 0.08);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
    ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMiniMap() {
  const size = 128;
  const pad = 16;
  const mx = viewW - size - pad;
  const my = 66;

  ctx.save();
  // Glass backing card
  ctx.fillStyle = 'rgba(11, 17, 26, 0.78)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(mx, my, size, size, 14);
  ctx.fill();
  ctx.stroke();

  const cx = mx + size * 0.5;
  const cy = my + size * 0.5;
  const sc = size * 0.74;

  // Circuit loop line
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  miniMapPts.forEach((p, idx) => {
    const px = cx + p.x * sc;
    const py = cy + p.y * sc;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();

  const getMapPos = (zVal) => {
    const frac = ((zVal % trackLength) + trackLength) % trackLength / trackLength;
    const i = Math.floor(frac * miniMapPts.length) % miniMapPts.length;
    const p = miniMapPts[i];
    return { x: cx + p.x * sc, y: cy + p.y * sc };
  };

  // Start line tick
  const sp = miniMapPts[0];
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(cx + sp.x * sc - 4, cy + sp.y * sc - 4, 8, 8);

  // AI dots
  for (const ai of aiKarts) {
    const p = getMapPos(ai.z);
    ctx.fillStyle = ai.body;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Player glowing dot
  const pp = getMapPos(player.z);
  ctx.fillStyle = '#ec4899';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(pp.x, pp.y, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

// Main RAF Loop
let lastNow = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  stepSimulation(dt);
  renderScene();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
