import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const sprites = new SpriteBank('../assets/').load({
  backdrop: 'covers/curling.jpg',
  iceTile: 'kenney/ice/iceWater.png',
  stone: 'sprites/fluent/curling_stone.png',
  spark: 'kenney/particles/spark_01.png',
  frost: 'kenney/particles/circle_02.png',
});

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const hudScore = document.getElementById('hud-score');
const hudEnd = document.getElementById('hud-end');
const scoreRedEl = document.getElementById('score-red');
const scoreYellowEl = document.getElementById('score-yellow');
const stonesRedEl = document.getElementById('stones-red');
const stonesYellowEl = document.getElementById('stones-yellow');
const btnSpinCCW = document.getElementById('btn-spin-ccw');
const btnSpinCW = document.getElementById('btn-spin-cw');
const curlBanner = document.getElementById('curl-banner');

const startOverlay = document.getElementById('start-overlay');
const btnStart = document.getElementById('btn-start');
const endOverlay = document.getElementById('end-overlay');
const endKicker = document.getElementById('end-kicker');
const endTitle = document.getElementById('end-title');
const endDesc = document.getElementById('end-desc');
const escRed = document.getElementById('esc-red');
const escYellow = document.getElementById('esc-yellow');
const btnNextEnd = document.getElementById('btn-next-end');

// Logical curling sheet coordinates (meters):
// X: -2.35 .. +2.35 (width = 4.7m)
// Y: 0 (hack/launch) -> 34 (far backline)
// Tee / Button center at (0, 29.0); House radii: 1.83m (12ft), 1.22m (8ft), 0.61m (4ft), 0.15m (button)
// Far hog line at Y = 22.0; Back line at Y = 31.8
const SHEET_HALF_W = 2.35;
const SHEET_LEN = 33.2;
const HACK_Y = 2.2;
const NEAR_HOG_Y = 7.2;
const FAR_HOG_Y = 22.0;
const TEE_Y = 28.6;
const BACK_Y = 31.5;
const HOUSE_R12 = 1.83;
const HOUSE_R8 = 1.22;
const HOUSE_R4 = 0.61;
const STONE_R = 0.15;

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
  end: 1,
  maxEnds: 4,
  scoreRed: 0,
  scoreYellow: 0,
  hammer: 'red', // who throws last in current end
  turn: 'red',
  redThrown: 0,
  yellowThrown: 0,
  stonesPerEnd: 4,
  phase: 'aim', // 'aim' | 'charging' | 'sliding' | 'ai_think' | 'end_wait' | 'match_over'
  aiTimer: 0,
  settleTimer: 0,

  stones: [],
  activeStone: null,

  // Player controls
  aimAngle: 0, // radians, -0.15..+0.15
  curlDir: -1, // -1 CCW (curls left), +1 CW (curls right)
  power: 0.65,
  powerDir: 1,
  sweepEnergy: 0, // 0..1
  broomPhase: 0,
  sweepSoundAccum: 0,

  // IMU state
  imuActive: false,
  imuPrimaryDown: false,
  imuPeakPush: 0,
  imuRoll: 0,
  imuPrevShakeSign: 0,
  imuLastShakeAt: 0,

  keys: { left: false, right: false },
  lastMouseX: null,
  lastMouseDir: 0,

  particles: [],
  trails: [],
  t: 0,
};

const shell = new VoiceStickGameShell({
  title: '体感冰壶大师',
  subtitle: 'ICE CURLING',
  roles: ['racket'],
  accent: '#60a5fa',
  controlsHint: 'VoiceStick: Roll瞄准 · 按住语音键前推松开出手(扭腕加旋) · 左右高频狂摇擦冰 | 键鼠: A/D瞄准 · Q/E旋球 · 空格蓄力/狂按擦冰',
  onSample: (sample, role, tracker) => {
    state.imuActive = true;
    state.imuRoll = tracker.roll;
    if (!state.active || !endOverlay.hidden) return;

    if (state.turn === 'red' && (state.phase === 'aim' || state.phase === 'charging')) {
      const targetAim = Math.max(-0.145, Math.min(0.145, tracker.roll * 0.16));
      state.aimAngle += (targetAim - state.aimAngle) * 0.2;

      if (state.phase === 'charging' && state.imuPrimaryDown) {
        const pushImpulse = Math.max(-tracker.linAccel[2] * 1.15, tracker.linMag * 0.85, tracker.gyroMag / 260);
        if (pushImpulse > state.imuPeakPush) state.imuPeakPush = pushImpulse;
        state.power = Math.max(0.28, Math.min(1.0, 0.25 + state.imuPeakPush * 0.45));
      }
    }

    // High-frequency left-right wrist shaking = SWEEP ICE!
    if (state.phase === 'sliding' && state.activeStone && state.activeStone.team === 'red') {
      const lateralRate = Math.abs(tracker.gyro[1]) > Math.abs(tracker.gyro[2]) ? tracker.gyro[1] : tracker.gyro[2];
      const latAccel = tracker.linAccel[0];
      const shakeVal = Math.abs(lateralRate) > 85 ? lateralRate : (Math.abs(latAccel) > 0.35 ? latAccel * 260 : 0);
      if (Math.abs(shakeVal) > 80) {
        const sign = shakeVal > 0 ? 1 : -1;
        const now = performance.now();
        if (sign !== state.imuPrevShakeSign && now - state.imuLastShakeAt < 340) {
          boostSweep(0.42);
        } else {
          boostSweep(0.12);
        }
        state.imuPrevShakeSign = sign;
        state.imuLastShakeAt = now;
      }
    }
  },
  onButton: ({ button, action }) => {
    if (!state.active || !endOverlay.hidden) return;
    if (button === 'primary') {
      if (action === 'down') {
        state.imuPrimaryDown = true;
        if (state.turn === 'red' && state.phase === 'aim') {
          state.phase = 'charging';
          state.imuPeakPush = 0;
          state.power = 0.42;
          showBanner('前推手柄并松开语音键出手！（扭转手腕决定左/右旋）');
          shell.sfx.tone({ freq: 340, duration: 0.08, gain: 0.08 });
        } else if (state.phase === 'sliding' && state.activeStone?.team === 'red') {
          boostSweep(0.32);
        }
      } else if (action === 'up') {
        state.imuPrimaryDown = false;
        if (state.turn === 'red' && state.phase === 'charging') {
          if (Math.abs(state.imuRoll) > 0.18) {
            setCurlDir(state.imuRoll > 0 ? 1 : -1);
          }
          launchStone('red', state.aimAngle, state.power, state.curlDir);
        }
      }
    } else if (button === 'secondary' && action === 'down') {
      setCurlDir(-state.curlDir);
    }
  },
});

function showBanner(text, cls = '') {
  curlBanner.textContent = text;
  curlBanner.className = 'curl-banner' + (cls ? ' ' + cls : '');
  curlBanner.hidden = false;
}

function setCurlDir(dir) {
  state.curlDir = dir >= 0 ? 1 : -1;
  btnSpinCCW.classList.toggle('active', state.curlDir < 0);
  btnSpinCW.classList.toggle('active', state.curlDir > 0);
  shell.sfx.tone({ freq: state.curlDir > 0 ? 520 : 440, duration: 0.07, gain: 0.07 });
}

function boostSweep(amount) {
  state.sweepEnergy = Math.min(1, state.sweepEnergy + amount);
}

function renderStonePips() {
  stonesRedEl.innerHTML = '';
  stonesYellowEl.innerHTML = '';
  for (let i = 0; i < state.stonesPerEnd; i++) {
    const r = document.createElement('span');
    r.className = 'stone-pip red' + (i < state.redThrown ? ' used' : '');
    stonesRedEl.appendChild(r);
    const y = document.createElement('span');
    y.className = 'stone-pip yellow' + (i < state.yellowThrown ? ' used' : '');
    stonesYellowEl.appendChild(y);
  }
}

function updateHud() {
  hudEnd.textContent = String(state.end);
  scoreRedEl.textContent = String(state.scoreRed);
  scoreYellowEl.textContent = String(state.scoreYellow);
  renderStonePips();
}

function launchStone(team, angle, power, curlDir) {
  // Physics tuned so power ~0.62 reaches button (26.4m) smoothly with moderate sweeping,
  // power ~0.55 reaches button with heavy sweeping, power ~0.85+ is fast takeout speed!
  const speed = 4.65 + power * 4.45; // m/s
  const stone = {
    id: Math.random().toString(36).slice(2),
    team,
    x: 0,
    y: HACK_Y,
    vx: Math.sin(angle) * speed,
    vy: Math.cos(angle) * speed,
    spin: curlDir * (1.8 + power * 1.1),
    rot: 0,
    alive: true,
    crossedHog: false,
  };
  state.stones.push(stone);
  state.activeStone = stone;
  if (team === 'red') state.redThrown++;
  else state.yellowThrown++;
  state.phase = 'sliding';
  state.sweepEnergy = 0;
  state.settleTimer = 0;
  state.trails = [];
  updateHud();
  shell.sfx.whoosh(0.75 + power * 0.55);

  if (team === 'red') {
    showBanner('🧹 滑行中！高频左右狂摇手柄 / 连按空格擦冰加速！', 'sweep');
  } else {
    showBanner('🤖 黄队 AI 投壶滑行中…');
  }
}

function chooseAIShot() {
  // Analyze current house stones
  const inHouse = state.stones
    .filter((s) => s.alive && Math.hypot(s.x, s.y - TEE_Y) <= HOUSE_R12 + STONE_R)
    .sort((a, b) => Math.hypot(a.x, a.y - TEE_Y) - Math.hypot(b.x, b.y - TEE_Y));

  let targetX = (Math.random() - 0.5) * 0.45;
  let targetY = TEE_Y + (Math.random() - 0.5) * 0.55;
  let power = 0.61 + (Math.random() - 0.5) * 0.08;
  let curlDir = Math.random() < 0.5 ? -1 : 1;

  // If red stone sits very close to button, 55% chance to attempt takeout!
  if (inHouse.length > 0 && inHouse[0].team === 'red' && Math.hypot(inHouse[0].x, inHouse[0].y - TEE_Y) < 0.95 && Math.random() < 0.58) {
    targetX = inHouse[0].x;
    targetY = inHouse[0].y;
    power = 0.88 + Math.random() * 0.1;
    curlDir = targetX >= 0 ? -1 : 1;
  } else {
    // Draw to button compensating slightly for curl
    curlDir = targetX >= 0 ? 1 : -1;
    const dist = targetY - HACK_Y;
    // Calibration: v^2 / (2 * mu) ~= dist -> base friction ~1.02
    const desiredV = Math.sqrt(2 * 1.03 * dist);
    power = Math.max(0.35, Math.min(0.95, (desiredV - 4.65) / 4.45 + (Math.random() - 0.5) * 0.04));
  }

  const curlComp = -curlDir * (power > 0.8 ? 0.16 : 0.44);
  const dx = targetX + curlComp;
  const dy = targetY - HACK_Y;
  const angle = Math.max(-0.135, Math.min(0.135, Math.atan2(dx, dy) + (Math.random() - 0.5) * 0.012));

  launchStone('yellow', angle, power, curlDir);
}

function advanceTurn() {
  if (state.redThrown >= state.stonesPerEnd && state.yellowThrown >= state.stonesPerEnd) {
    scoreEnd();
    return;
  }
  state.turn = state.turn === 'red' ? 'yellow' : 'red';
  state.activeStone = null;
  if (state.turn === 'red') {
    state.phase = 'aim';
    state.power = 0.58;
    state.powerDir = 1;
    showBanner('🎯 轮到你（红队）！瞄准后按住语音键/空格投壶');
  } else {
    state.phase = 'ai_think';
    state.aiTimer = 0.95;
    showBanner('🤖 轮到黄队 AI 战术思考中…');
  }
}

function computeLiveHouseScoring() {
  const inHouse = state.stones
    .filter((s) => s.alive && Math.hypot(s.x, s.y - TEE_Y) <= HOUSE_R12 + STONE_R)
    .map((s) => ({ stone: s, dist: Math.hypot(s.x, s.y - TEE_Y) }))
    .sort((a, b) => a.dist - b.dist);

  if (inHouse.length === 0) return { team: null, points: 0, scoringIds: new Set(), closestDist: null };
  const winTeam = inHouse[0].stone.team;
  let pts = 0;
  const scoringIds = new Set();
  for (const item of inHouse) {
    if (item.stone.team === winTeam) {
      pts++;
      scoringIds.add(item.stone.id);
    } else {
      break;
    }
  }
  return { team: winTeam, points: pts, scoringIds, closestDist: inHouse[0].dist };
}

function scoreEnd() {
  state.phase = 'end_wait';
  const res = computeLiveHouseScoring();
  if (res.team === 'red') state.scoreRed += res.points;
  else if (res.team === 'yellow') state.scoreYellow += res.points;
  updateHud();

  const isFinal = state.end >= state.maxEnds;
  if (res.team === 'red') {
    state.hammer = 'yellow';
    shell.sfx.fanfare();
    endDesc.textContent = `红队最接近圆心，本局斩获 +${res.points} 分！`;
  } else if (res.team === 'yellow') {
    state.hammer = 'red';
    shell.sfx.fail();
    endDesc.textContent = `黄队占领圆心，本局得 +${res.points} 分。下局你拥有后手优势！`;
  } else {
    endDesc.textContent = '本局大本营内无冰壶，双方均得 0 分！';
  }

  escRed.textContent = String(state.scoreRed);
  escYellow.textContent = String(state.scoreYellow);

  if (isFinal) {
    state.phase = 'match_over';
    endKicker.textContent = '4-END MATCH COMPLETE';
    if (state.scoreRed > state.scoreYellow) {
      endTitle.textContent = '🏆 恭喜！红队赢得冰壶大师赛！';
      shell.sfx.fanfare();
    } else if (state.scoreRed < state.scoreYellow) {
      endTitle.textContent = '❄️ 黄队险胜，再来一局雪耻！';
    } else {
      endTitle.textContent = '🤝 势均力敌！双方战成平局！';
    }
    btnNextEnd.textContent = '再来一场 4 局对决 🥌';
  } else {
    endKicker.textContent = `END ${state.end} / ${state.maxEnds}`;
    endTitle.textContent = `第 ${state.end} 局结算`;
    btnNextEnd.textContent = `进入第 ${state.end + 1} 局 🥌`;
  }
  endOverlay.hidden = false;
}

function startEnd(endNum) {
  state.end = endNum;
  state.stones = [];
  state.activeStone = null;
  state.redThrown = 0;
  state.yellowThrown = 0;
  state.trails = [];
  // Non-hammer throws first so hammer throws last!
  state.turn = state.hammer === 'red' ? 'yellow' : 'red';
  updateHud();
  endOverlay.hidden = true;

  if (state.turn === 'red') {
    state.phase = 'aim';
    showBanner(`第 ${state.end} 局开始！你先手投第一壶`);
  } else {
    state.phase = 'ai_think';
    state.aiTimer = 0.85;
    showBanner(`第 ${state.end} 局开始！你拥有后手优势，AI 先投`);
  }
}

function startMatch() {
  shell.sfx.ensure();
  state.active = true;
  state.scoreRed = 0;
  state.scoreYellow = 0;
  state.hammer = 'red';
  hudScore.hidden = false;
  startOverlay.hidden = true;
  startEnd(1);
}

btnStart.addEventListener('click', startMatch);
btnNextEnd.addEventListener('click', () => {
  if (state.phase === 'match_over') startMatch();
  else startEnd(state.end + 1);
});
btnSpinCCW.addEventListener('click', () => setCurlDir(-1));
btnSpinCW.addEventListener('click', () => setCurlDir(1));

// Keyboard & mouse fallback
window.addEventListener('keydown', (e) => {
  if (!state.active || !endOverlay.hidden) return;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = true;
  if (e.code === 'KeyQ') setCurlDir(-1);
  if (e.code === 'KeyE') setCurlDir(1);
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) {
      if (state.turn === 'red' && state.phase === 'aim') {
        state.phase = 'charging';
        state.power = 0.25;
        state.powerDir = 1;
        showBanner('松开空格出手！（约 62% 精准落入圆心）');
      } else if (state.phase === 'sliding' && state.activeStone?.team === 'red') {
        boostSweep(0.36);
      }
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = false;
  if (e.code === 'Space') {
    if (state.active && state.turn === 'red' && state.phase === 'charging' && !state.imuPrimaryDown) {
      launchStone('red', state.aimAngle, state.power, state.curlDir);
    }
  }
});

canvas.addEventListener('pointerdown', () => {
  if (!state.active || !endOverlay.hidden) return;
  shell.sfx.ensure();
  if (state.turn === 'red' && state.phase === 'aim') {
    state.phase = 'charging';
    state.power = 0.25;
    state.powerDir = 1;
    showBanner('松开鼠标出手！');
  } else if (state.phase === 'sliding' && state.activeStone?.team === 'red') {
    boostSweep(0.36);
  }
});

window.addEventListener('pointerup', () => {
  if (state.active && state.turn === 'red' && state.phase === 'charging' && !state.imuPrimaryDown) {
    launchStone('red', state.aimAngle, state.power, state.curlDir);
  }
});

window.addEventListener('pointermove', (e) => {
  if (!state.active || !endOverlay.hidden) return;
  if (state.turn === 'red' && state.phase === 'aim' && !state.imuActive) {
    const norm = (e.clientX - W * 0.5) / (W * 0.35);
    state.aimAngle = Math.max(-0.145, Math.min(0.145, norm * 0.145));
  }
  // Rapid mouse left-right wiggle sweeps the ice!
  if (state.phase === 'sliding' && state.activeStone?.team === 'red') {
    if (state.lastMouseX !== null) {
      const dx = e.clientX - state.lastMouseX;
      if (Math.abs(dx) > 10) {
        const dir = dx > 0 ? 1 : -1;
        if (dir !== state.lastMouseDir) {
          boostSweep(0.32);
          state.lastMouseDir = dir;
        } else {
          boostSweep(0.06);
        }
      }
    }
    state.lastMouseX = e.clientX;
  }
});

function spawnIceSparks(wx, wy, count = 4, color = '#bae6fd') {
  const isCollision = color === '#fde047';
  for (let i = 0; i < count; i++) {
    state.particles.push({
      wx: wx + (Math.random() - 0.5) * 0.26,
      wy: wy + 0.16 + Math.random() * 0.15,
      vx: (Math.random() - 0.5) * 1.4,
      vy: (Math.random() - 0.5) * 0.9,
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
      r: 1.5 + Math.random() * 2.5,
      color,
      kind: isCollision ? 'spark' : (i % 2 === 0 ? 'spark' : 'frost'),
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 7,
    });
  }
}

function updatePhysics(dt) {
  let anyMoving = false;

  for (const s of state.stones) {
    if (!s.alive) continue;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed > 0.025) {
      anyMoving = true;

      // Sweeping lowers friction & straightens curl on active red stone!
      const isSwept = s === state.activeStone && s.team === 'red' && state.sweepEnergy > 0.05;
      const sweepFactor = isSwept ? state.sweepEnergy : 0;
      const friction = 1.03 * (1 - sweepFactor * 0.42);

      // Authentic curling hook: curves stronger as stone slows down
      const curlAccel = s.spin * (0.046 + 0.055 / (speed + 0.55)) * (1 - sweepFactor * 0.45);
      const nx = s.vx / speed;
      const ny = s.vy / speed;
      // Right normal of velocity vector = (ny, -nx)
      s.vx += ny * curlAccel * dt;
      s.vy += -nx * curlAccel * dt;

      // Friction deceleration
      const newSpeed = Math.max(0, speed - friction * dt);
      const ratio = speed > 0 ? newSpeed / speed : 0;
      s.vx *= ratio;
      s.vy *= ratio;

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.spin * dt * 1.3;

      if (s.y >= FAR_HOG_Y) s.crossedHog = true;

      if (s === state.activeStone) {
        state.trails.push({ x: s.x, y: s.y, alpha: 0.7 });
        if (state.trails.length > 90) state.trails.shift();
        if (isSwept) {
          state.broomPhase += dt * (16 + sweepFactor * 22);
          spawnIceSparks(s.x, s.y, 2, '#e0f2fe');
          state.sweepSoundAccum += dt * (4 + sweepFactor * 8);
          if (state.sweepSoundAccum >= 1) {
            state.sweepSoundAccum = 0;
            shell.sfx.noise({ duration: 0.07, filterFreq: 2400 + sweepFactor * 1200, q: 2.2, gain: 0.08 });
          }
        }
      }

      // Out of bounds: sidelines or backline
      if (Math.abs(s.x) > SHEET_HALF_W - STONE_R * 0.4 || s.y > BACK_Y + STONE_R) {
        s.alive = false;
        s.vx = 0;
        s.vy = 0;
        shell.sfx.tone({ freq: 180, endFreq: 90, duration: 0.14, gain: 0.09 });
      }
    } else {
      s.vx = 0;
      s.vy = 0;
    }
  }

  // Elastic stone-to-stone collisions
  for (let i = 0; i < state.stones.length; i++) {
    const a = state.stones[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < state.stones.length; j++) {
      const b = state.stones[j];
      if (!b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = STONE_R * 2;
      if (dist > 0.0001 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        // Separate overlap
        const overlap = (minDist - dist) * 0.505;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        // Relative velocity along normal
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal < 0) {
          const restitution = 0.92;
          const jImp = -(1 + restitution) * velAlongNormal * 0.5;
          a.vx -= jImp * nx;
          a.vy -= jImp * ny;
          b.vx += jImp * nx;
          b.vy += jImp * ny;

          const impactPower = Math.min(1, Math.abs(velAlongNormal) / 5);
          shell.sfx.hit(0.45 + impactPower * 0.55);
          shell.sfx.tone({ freq: 880 + impactPower * 420, endFreq: 520, duration: 0.09, type: 'triangle', gain: 0.14 });
          spawnIceSparks((a.x + b.x) / 2, (a.y + b.y) / 2, 10, '#fde047');
        }
      }
    }
  }

  if (!anyMoving) {
    // Hog-line rule check for the just-thrown stone
    if (state.activeStone && state.activeStone.alive && !state.activeStone.crossedHog) {
      state.activeStone.alive = false;
      showBanner('⚠️ 未过前掷线（Hog Line）！该冰壶出局');
      shell.sfx.fail();
    }
    state.settleTimer += dt;
    if (state.settleTimer >= 0.55) {
      advanceTurn();
    }
  }
}

function update(dt) {
  state.t += dt;
  state.sweepEnergy = Math.max(0, state.sweepEnergy - dt * 0.95);

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.wx += p.vx * dt;
    p.wy += p.vy * dt;
    if (p.spin) p.rot = (p.rot || 0) + p.spin * dt;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
  for (const tr of state.trails) tr.alpha = Math.max(0, tr.alpha - dt * 0.35);

  if (!state.active || !endOverlay.hidden) return;

  if (state.turn === 'red' && state.phase === 'aim') {
    const dir = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
    if (dir !== 0) {
      state.aimAngle = Math.max(-0.145, Math.min(0.145, state.aimAngle + dir * dt * 0.24));
    }
  } else if (state.turn === 'red' && state.phase === 'charging') {
    if (!state.imuPrimaryDown) {
      state.power += state.powerDir * dt * 0.9;
      if (state.power >= 1) { state.power = 1; state.powerDir = -1; }
      else if (state.power <= 0.22) { state.power = 0.22; state.powerDir = 1; }
    }
  } else if (state.phase === 'ai_think') {
    state.aiTimer -= dt;
    if (state.aiTimer <= 0) {
      chooseAIShot();
    }
  } else if (state.phase === 'sliding') {
    updatePhysics(dt);
  }
}

function drawStoneGraphic(x, y, rPx, team, rot, isScoring = false) {
  ctx.save();
  ctx.translate(x, y);

  // Drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
  ctx.beginPath();
  ctx.arc(2, 3, rPx * 1.04, 0, Math.PI * 2);
  ctx.fill();

  // Scoring highlight aura
  if (isScoring) {
    ctx.strokeStyle = team === 'red' ? '#f87171' : '#fde047';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, rPx + 4.8, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (sprites.get('stone')) {
    // Crisp high-contrast team collar ring so Red vs Yellow stones are 100% unmistakable
    const teamFill = team === 'red' ? '#dc2626' : '#eab308';
    const teamRim = team === 'red' ? '#fecaca' : '#fef08a';
    ctx.fillStyle = teamFill;
    ctx.strokeStyle = teamRim;
    ctx.lineWidth = Math.max(1.4, rPx * 0.16);
    ctx.beginPath();
    ctx.arc(0, 0, rPx * 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Real 3D granite curling stone sprite (golden hue-shifted for Yellow team)
    ctx.save();
    if (team === 'yellow') {
      ctx.filter = 'hue-rotate(60deg) saturate(1.45) brightness(1.08)';
    }
    sprites.draw(ctx, 'stone', 0, -rPx * 0.1, rPx * 1.98, rPx * 1.98);
    ctx.restore();

    // Crisp rotating spin marker dot along rim so curl rotation is visibly alive
    const px = Math.cos(rot) * rPx * 0.86;
    const py = Math.sin(rot) * rPx * 0.86;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = team === 'red' ? '#991b1b' : '#854d0e';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.5, rPx * 0.17), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    return;
  }

  // Procedural fallback only while curling_stone PNG loads
  const g = ctx.createRadialGradient(-rPx * 0.25, -rPx * 0.25, rPx * 0.1, 0, 0, rPx);
  g.addColorStop(0, '#94a3b8');
  g.addColorStop(0.75, '#475569');
  g.addColorStop(1, '#1e293b');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rPx, 0, Math.PI * 2);
  ctx.fill();

  // Colored striking cap
  ctx.fillStyle = team === 'red' ? '#ef4444' : '#facc15';
  ctx.beginPath();
  ctx.arc(0, 0, rPx * 0.66, 0, Math.PI * 2);
  ctx.fill();

  // Rotating handle bar
  ctx.rotate(rot);
  ctx.strokeStyle = team === 'red' ? '#991b1b' : '#a16207';
  ctx.lineWidth = Math.max(2, rPx * 0.24);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-rPx * 0.38, 0);
  ctx.lineTo(rPx * 0.38, 0);
  ctx.stroke();

  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(rPx * 0.32, 0, Math.max(1.2, rPx * 0.12), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawHouseRings(cx, cy, scale) {
  // 12-ft blue
  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.arc(cx, cy, HOUSE_R12 * scale, 0, Math.PI * 2);
  ctx.fill();
  // 8-ft white
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(cx, cy, HOUSE_R8 * scale, 0, Math.PI * 2);
  ctx.fill();
  // 4-ft red
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(cx, cy, HOUSE_R4 * scale, 0, Math.PI * 2);
  ctx.fill();
  // Button white
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, 0.17 * scale, 0, Math.PI * 2);
  ctx.fill();
}

function render() {
  ctx.save();
  ctx.scale(dpr, dpr);

  // Arena surround backdrop (covers/curling.jpg with procedural fallback while loading)
  if (!sprites.drawBackdrop(ctx, 'backdrop', W, H, { tint: 'rgba(8, 16, 30, 0.78)' })) {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#07111e');
    bg.addColorStop(1, '#0d1b2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }

  // Main Sheet Layout (full-length sheet in center)
  const topPad = 76;
  const botPad = 58;
  const availH = Math.max(300, H - topPad - botPad);
  const scale = Math.min(availH / SHEET_LEN, (W * 0.26) / (SHEET_HALF_W * 2));
  const sheetW = SHEET_HALF_W * 2 * scale;
  const sheetH = SHEET_LEN * scale;
  const sheetLeft = W * 0.5 - sheetW * 0.5;
  const sheetTop = topPad + (availH - sheetH) * 0.5;

  const toScreen = (wx, wy) => ({
    x: sheetLeft + (wx + SHEET_HALF_W) * scale,
    y: sheetTop + (SHEET_LEN - wy) * scale,
  });

  // Ice sheet outer board frame
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.roundRect(sheetLeft - 10, sheetTop - 10, sheetW + 20, sheetH + 20, 14);
  ctx.fill();

  // Ice surface gradient
  const iceGrad = ctx.createLinearGradient(sheetLeft, sheetTop, sheetLeft + sheetW, sheetTop + sheetH);
  iceGrad.addColorStop(0, '#e8f4fc');
  iceGrad.addColorStop(0.5, '#f2f9fe');
  iceGrad.addColorStop(1, '#dbeefe');
  ctx.fillStyle = iceGrad;
  ctx.beginPath();
  ctx.roundRect(sheetLeft, sheetTop, sheetW, sheetH, 8);
  ctx.fill();

  // Clip to ice sheet for crystalline sheen, markings & stones
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(sheetLeft, sheetTop, sheetW, sheetH, 8);
  ctx.clip();

  // Subtle tiled crystalline ice sheet sheen (kenney/ice/iceWater.png)
  sprites.fillTiled(ctx, 'iceTile', sheetLeft, sheetTop, sheetW, sheetH, 76, 0.16);

  // House rings at top
  const teePt = toScreen(0, TEE_Y);
  drawHouseRings(teePt.x, teePt.y, scale);

  // Center line, tee line, hog lines, back line
  ctx.strokeStyle = 'rgba(30, 64, 175, 0.28)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(teePt.x, sheetTop);
  ctx.lineTo(teePt.x, sheetTop + sheetH);
  ctx.stroke();

  const drawHLine = (wy, color, lw, label) => {
    const p = toScreen(0, wy);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(sheetLeft, p.y);
    ctx.lineTo(sheetLeft + sheetW, p.y);
    ctx.stroke();
    if (label) {
      ctx.fillStyle = color;
      ctx.font = '700 10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(label, sheetLeft + 6, p.y - 4);
    }
  };
  drawHLine(BACK_Y, 'rgba(30, 41, 59, 0.45)', 1.5, 'BACK');
  drawHLine(TEE_Y, 'rgba(30, 41, 59, 0.35)', 1.2, '');
  drawHLine(FAR_HOG_Y, 'rgba(220, 38, 38, 0.65)', 3, 'HOG LINE');
  drawHLine(NEAR_HOG_Y, 'rgba(220, 38, 38, 0.45)', 2.5, '');

  // Active stone trail
  if (state.trails.length > 1) {
    for (let i = 1; i < state.trails.length; i++) {
      const a = toScreen(state.trails[i - 1].x, state.trails[i - 1].y);
      const b = toScreen(state.trails[i].x, state.trails[i].y);
      ctx.strokeStyle = `rgba(56, 189, 248, ${(state.trails[i].alpha * 0.45).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  // Aim trajectory guide (curved preview!)
  if (state.active && state.turn === 'red' && (state.phase === 'aim' || state.phase === 'charging')) {
    const pStart = toScreen(0, HACK_Y);
    const previewDist = 9 + state.power * 20;
    const endX = Math.sin(state.aimAngle) * previewDist + state.curlDir * 0.42;
    const endY = Math.min(BACK_Y, HACK_Y + Math.cos(state.aimAngle) * previewDist);
    const ctrlX = Math.sin(state.aimAngle) * previewDist * 0.55;
    const ctrlY = HACK_Y + Math.cos(state.aimAngle) * previewDist * 0.55;
    const pCtrl = toScreen(ctrlX, ctrlY);
    const pEnd = toScreen(endX, endY);

    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(pStart.x, pStart.y);
    ctx.quadraticCurveTo(pCtrl.x, pCtrl.y, pEnd.x, pEnd.y);
    ctx.stroke();
    ctx.restore();

    // Stone resting in hack ready to launch
    drawStoneGraphic(pStart.x, pStart.y, Math.max(5.5, STONE_R * scale), 'red', state.t * state.curlDir * 1.6);
  }

  const liveScore = computeLiveHouseScoring();

  // Render stones on main sheet
  for (const s of state.stones) {
    if (!s.alive) continue;
    const pt = toScreen(s.x, s.y);
    drawStoneGraphic(pt.x, pt.y, Math.max(5.5, STONE_R * scale), s.team, s.rot, liveScore.scoringIds.has(s.id));
  }

  // Animated sweeping broom ahead of sliding red stone!
  if (state.phase === 'sliding' && state.activeStone && state.activeStone.alive && state.activeStone.team === 'red' && state.sweepEnergy > 0.08) {
    const sp = toScreen(state.activeStone.x, state.activeStone.y + 0.55);
    const sway = Math.sin(state.broomPhase) * 14;
    ctx.save();
    ctx.translate(sp.x + sway, sp.y);
    // Gleaming frost polish halo under sweeping pad
    const fSz = 36 + state.sweepEnergy * 24;
    sprites.draw(ctx, 'frost', 0, 0, fSz, fSz * 0.65, { alpha: 0.65 * state.sweepEnergy, additive: true });
    sprites.draw(ctx, 'spark', 0, 0, fSz * 0.72, fSz * 0.72, { rot: state.broomPhase * 0.4, alpha: 0.7 * state.sweepEnergy, additive: true });
    // Broom pad
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.roundRect(-13, -4, 26, 8, 4);
    ctx.fill();
    // Broom handle
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(24 + sway * 0.3, -24);
    ctx.stroke();
    ctx.restore();
  }

  // Ice sweeping frost & collision sparks (spark_01.png & circle_02.png with procedural fallback)
  for (const p of state.particles) {
    const pt = toScreen(p.wx, p.wy);
    const alpha = Math.max(0, p.life / p.maxLife);
    const key = p.kind === 'frost' ? 'frost' : 'spark';
    const sz = p.r * (p.kind === 'frost' ? 8.2 : 7.5);
    const drawn = sprites.draw(ctx, key, pt.x, pt.y, sz, sz, {
      rot: p.rot || 0,
      alpha: p.kind === 'frost' ? alpha * 0.85 : alpha,
      additive: true,
    });
    if (drawn && p.color === '#fde047') {
      // Subtle golden core for stone-to-stone collisions
      ctx.save();
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha * 0.75;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, p.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (!drawn) {
      ctx.save();
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore(); // end sheet clip

  // === ZOOMED HOUSE CLOSE-UP PANEL (Right Side) ===
  if (W >= 820) {
    const boxSize = Math.min(285, W * 0.28, H * 0.44);
    const bx = W - boxSize - 20;
    const by = 74;
    const zScale = (boxSize * 0.44) / HOUSE_R12;
    const zcx = bx + boxSize / 2;
    const zcy = by + boxSize / 2 + 10;

    ctx.save();
    ctx.fillStyle = 'rgba(13, 24, 40, 0.9)';
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxSize, boxSize + 36, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#93c5fd';
    ctx.font = '800 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('🔍 大本营特写 (HOUSE ZOOM)', bx + 14, by + 22);

    // Clip inner ice circle/rect
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(bx + 10, by + 32, boxSize - 20, boxSize - 10, 12);
    ctx.clip();
    ctx.fillStyle = '#eaf5fd';
    ctx.fillRect(bx + 10, by + 32, boxSize - 20, boxSize - 10);
    sprites.fillTiled(ctx, 'iceTile', bx + 10, by + 32, boxSize - 20, boxSize - 10, 62, 0.15);

    drawHouseRings(zcx, zcy, zScale);

    // Crosshair lines
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(zcx - boxSize, zcy);
    ctx.lineTo(zcx + boxSize, zcy);
    ctx.moveTo(zcx, zcy - boxSize);
    ctx.lineTo(zcx, zcy + boxSize);
    ctx.stroke();

    for (const s of state.stones) {
      if (!s.alive) continue;
      const sx = zcx + s.x * zScale;
      const sy = zcy - (s.y - TEE_Y) * zScale;
      if (sy > by + 16 && sy < by + boxSize + 36) {
        drawStoneGraphic(sx, sy, STONE_R * zScale, s.team, s.rot, liveScore.scoringIds.has(s.id));
      }
    }
    ctx.restore();

    // Live projected score badge inside zoom card
    ctx.font = '700 12px sans-serif';
    ctx.textAlign = 'center';
    if (liveScore.team) {
      ctx.fillStyle = liveScore.team === 'red' ? '#f87171' : '#fde047';
      ctx.fillText(
        `当前领先：${liveScore.team === 'red' ? '红队' : '黄队'} +${liveScore.points} 分 (距心 ${(liveScore.closestDist * 100).toFixed(0)}cm)`,
        zcx,
        by + boxSize + 28
      );
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('大本营暂空 · 进圈即计分', zcx, by + boxSize + 28);
    }
    ctx.restore();
  }

  // === POWER GAUGE & SWEEP METER ===
  if (state.active && state.turn === 'red' && (state.phase === 'aim' || state.phase === 'charging')) {
    const gw = 260;
    const gx = sheetLeft + sheetW * 0.5 - gw / 2;
    const gy = H - 100;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 32, 0.88)';
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(gx - 12, gy - 28, gw + 24, 58, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e0f2fe';
    ctx.font = '700 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      state.phase === 'charging'
        ? `推壶力度：${Math.round(state.power * 100)}%（绿色区精准入营 · 红色区强力撞击）`
        : `瞄准偏角 ${Math.round(state.aimAngle * 57.3)}° · ${state.curlDir < 0 ? '↺左旋' : '↻右旋'} · 按住语音键/空格蓄力`,
      gx + gw / 2,
      gy - 10
    );

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(gx, gy, gw, 16, 8);
    ctx.fill();

    // Sweet draw zone marker (54%..68%)
    ctx.fillStyle = 'rgba(52, 245, 168, 0.35)';
    ctx.fillRect(gx + gw * 0.54, gy, gw * 0.14, 16);

    const pGrad = ctx.createLinearGradient(gx, 0, gx + gw, 0);
    pGrad.addColorStop(0, '#38bdf8');
    pGrad.addColorStop(0.62, '#34f5a8');
    pGrad.addColorStop(1, '#f87171');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.roundRect(gx, gy, gw * state.power, 16, 8);
    ctx.fill();
    ctx.restore();
  } else if (state.phase === 'sliding' && state.activeStone?.team === 'red') {
    const gw = 260;
    const gx = sheetLeft + sheetW * 0.5 - gw / 2;
    const gy = H - 100;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 32, 0.88)';
    ctx.strokeStyle = state.sweepEnergy > 0.3 ? '#38bdf8' : 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(gx - 12, gy - 28, gw + 24, 58, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#bae6fd';
    ctx.font = '800 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`🧹 擦冰减阻强度 ${Math.round(state.sweepEnergy * 100)}% (最高减阻 42%)`, gx + gw / 2, gy - 10);

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(gx, gy, gw, 16, 8);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.roundRect(gx, gy, gw * state.sweepEnergy, 16, 8);
    ctx.fill();
    ctx.restore();
  }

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
