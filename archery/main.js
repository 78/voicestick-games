// 体感竞技射箭 (Target Archery — Dual / Single StickS3 + Mouse/Keyboard)
// Scenic sunlit stadium/forest range, 3D-perspective flying arrows, wind-sock physics,
// 10-ring Olympic target (static + moving across 3 rounds x 3 arrows = 90 max), bullseye zoom impact!

import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const ART = new SpriteBank('../assets/').load({
  bgForest: 'kenney/backgrounds/backgroundColorForest.png',
  coverBlend: 'covers/archery.jpg',
  clouds: 'kenney/backgrounds/cloudLayer1.png',
  leavesEdge: 'kenney/foliage/foliagePack_leaves_002.png',
  leavesCorner: 'kenney/foliage/foliagePack_leaves_006.png',
  treePine: 'kenney/stall/tree_pine.png',
  target: 'kenney/shooting/target_colored_outline.png',
  crosshair: 'kenney/shooting/crosshair_outline_large.png',
  spark: 'kenney/particles/spark_04.png',
  bowIcon: 'sprites/fluent/bow_arrow.png',
});

const LB_KEY = 'vs_archery_lb_v1';

const ROUNDS = [
  {
    idx: 0,
    distM: 30,
    label: '第 1 / 3 轮 · 30m 林间静靶',
    targetRadius: 116,
    moveAmp: 0,
    moveSpeed: 0,
    windMin: 0.5,
    windMax: 2.1,
    windInfluence: 14,
  },
  {
    idx: 1,
    distM: 50,
    label: '第 2 / 3 轮 · 50m 强风赛场',
    targetRadius: 102,
    moveAmp: 62,
    moveSpeed: 0.65,
    windMin: 2.0,
    windMax: 4.8,
    windInfluence: 18,
  },
  {
    idx: 2,
    distM: 70,
    label: '第 3 / 3 轮 · 70m 决赛移动靶',
    targetRadius: 90,
    moveAmp: 118,
    moveSpeed: 1.02,
    windMin: 2.6,
    windMax: 6.4,
    windInfluence: 22,
  },
];

// Authentic World Archery / Olympic 10-ring colors (ring 1 outermost -> ring 10 innermost)
const RING_COLORS = [
  '#f8fafc', // 1 - white
  '#f1f5f9', // 2 - white
  '#1e293b', // 3 - black
  '#0f172a', // 4 - black
  '#0284c7', // 5 - blue
  '#38bdf8', // 6 - blue
  '#dc2626', // 7 - red
  '#ef4444', // 8 - red
  '#eab308', // 9 - gold
  '#facc15', // 10 - gold
];

// DOM
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const hudEl = document.getElementById('ar-hud');
const startOverlay = document.getElementById('start-overlay');
const endOverlay = document.getElementById('end-overlay');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const btnEndMenu = document.getElementById('btn-end-menu');
const btnHudMenu = document.getElementById('btn-hud-menu');
const ctrlChips = [...document.querySelectorAll('#ctrl-select .vs-chip')];

const hudScoreEl = document.getElementById('hud-score');
const hudXCountEl = document.getElementById('hud-xcount');
const hudCtrlModeEl = document.getElementById('hud-ctrl-mode');
const hudRoundTitleEl = document.getElementById('hud-round-title');
const hudScorecardEl = document.getElementById('hud-scorecard');
const hudWindArrowEl = document.getElementById('hud-wind-arrow');
const hudWindSpeedEl = document.getElementById('hud-wind-speed');
const hudWindDirEl = document.getElementById('hud-wind-dir');

const startLbList = document.getElementById('start-lb-list');
const endLbList = document.getElementById('end-lb-list');
const endKicker = document.getElementById('end-kicker');
const endTitle = document.getElementById('end-title');
const endSubtitle = document.getElementById('end-subtitle');
const endStats = document.getElementById('end-stats');
const endBreakdown = document.getElementById('end-breakdown');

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

// Leaderboard helpers
function loadLeaderboard() {
  try {
    const raw = JSON.parse(localStorage.getItem(LB_KEY) || '[]');
    if (Array.isArray(raw)) return raw.slice(0, 5);
  } catch {}
  return [];
}

function saveLeaderboard(entry) {
  const list = loadLeaderboard();
  list.push(entry);
  list.sort((a, b) => b.score - a.score || b.xCount - a.xCount);
  const top = list.slice(0, 5);
  try {
    localStorage.setItem(LB_KEY, JSON.stringify(top));
  } catch {}
  renderLeaderboard();
  return top[0] === entry;
}

function renderLeaderboard() {
  const list = loadLeaderboard();
  const html = list.length
    ? list
        .map(
          (e, i) => `
          <div class="ar-lb-row">
            <span>#${i + 1} ${e.medal} · ${e.xCount}X · ${e.mode}</span>
            <span class="sc">${e.score} / 90</span>
          </div>`
        )
        .join('')
    : '<div class="ar-lb-empty">暂无比赛成绩 — 射出你的首场满分！</div>';
  startLbList.innerHTML = html;
  endLbList.innerHTML = html;
}

// Game State
const state = {
  ctrlPref: 'auto', // 'auto' | 'dual' | 'single'
  phase: 'menu', // 'menu' | 'aim' | 'flying' | 'impact' | 'roundTransition' | 'finished'
  roundIdx: 0,
  arrowInRound: 0, // 0, 1, 2
  scores: [], // array of { round, pts, isX }
  totalScore: 0,
  xCount: 0,
  // Aiming sight in normalized screen offsets relative to range center (px)
  aimX: 0,
  aimY: 0,
  targetAimX: 0,
  targetAimY: 0,
  swayX: 0,
  swayY: 0,
  // Bow drawing
  drawing: false,
  drawTension: 0, // 0..1
  holdFullSec: 0,
  fatigue: 0,
  // Wind vector (m/s)
  windSpeed: 1.4,
  windAngle: 0, // radians: 0 = blowing right, Math.PI = blowing left
  windX: 1.4,
  windY: 0,
  // Target motion
  targetPhase: 0,
  targetOffsetX: 0,
  stuckArrows: [], // { relX, relY, wobble, pts, isX }
  // Active flying arrow
  arrow: null,
  // Dramatic impact zoom cam
  impactTimer: 0,
  impactZoom: 0,
  lastImpact: null, // { relX, relY, pts, isX, hitTarget }
  roundBannerTimer: 0,
  // Ambient pollen / leaves & clouds & bursts
  clouds: Array.from({ length: 6 }, (_, i) => ({
    x: i * 300 + Math.random() * 140,
    y: 75 + Math.random() * 110,
    s: 0.7 + Math.random() * 0.7,
    spd: 8 + Math.random() * 10,
  })),
  pollen: Array.from({ length: 36 }, () => ({
    x: Math.random() * 1600,
    y: Math.random() * 900,
    r: 1.3 + Math.random() * 2,
    a: 0.25 + Math.random() * 0.45,
  })),
  bursts: [],
  time: 0,
  // Input state
  imu: {
    leftActive: false,
    rightActive: false,
    leftTracker: null,
    rightTracker: null,
    rightPrimaryDown: false,
    singlePrimaryDown: false,
    pullBonus: 0,
  },
  keys: new Set(),
  mouseActive: false,
  mouseDown: false,
  spaceDown: false,
};

function getEffectiveCtrlMode() {
  if (state.ctrlPref !== 'auto') return state.ctrlPref;
  const bound = Object.keys(shell.roleToDevice).length;
  if (bound >= 2 || (state.imu.leftActive && state.imu.rightActive)) return 'dual';
  if (bound === 1 || state.imu.leftActive || state.imu.rightActive) return 'single';
  return 'mouse';
}

function updateCtrlBadge() {
  const eff = getEffectiveCtrlMode();
  if (eff === 'dual') hudCtrlModeEl.textContent = '👐 双持弓箭';
  else if (eff === 'single') hudCtrlModeEl.textContent = '☝️ 单持瞄射';
  else hudCtrlModeEl.textContent = '🖱️ 键鼠模式';
}

// VoiceStick Shell
const shell = new VoiceStickGameShell({
  title: '体感竞技射箭',
  subtitle: 'TARGET ARCHERY',
  roles: ['leftHand', 'rightHand'],
  accent: '#84cc16',
  controlsHint: '双持：左手稳瞄 + 右手按语音键后拉放箭 | 单持：倾角瞄准 + 按住语音键拉弓松开 | 鼠标/WASD瞄准 + 左键/Space放箭 · R回正',
  onSample(sample, role, tracker) {
    if (shell.calibOpen) return;
    if (role === 'leftHand') {
      state.imu.leftActive = true;
      state.imu.leftTracker = tracker;
    } else if (role === 'rightHand') {
      state.imu.rightActive = true;
      state.imu.rightTracker = tracker;
    }
    state.mouseActive = false;
    updateCtrlBadge();

    const eff = getEffectiveCtrlMode();
    // Aiming tracker: leftHand in dual mode, or whichever device in single mode
    const isAimDevice = eff === 'dual' ? role === 'leftHand' : true;
    if (isAimDevice && state.phase === 'aim') {
      const yawTerm = Math.max(-0.65, Math.min(0.65, tracker.yaw * 0.72));
      const nx = Math.max(-1, Math.min(1, tracker.roll * 1.15 + yawTerm * 0.65));
      const ny = Math.max(-1, Math.min(1, -tracker.pitch * 1.25));
      const spanX = Math.min(340, W * 0.34);
      const spanY = Math.min(230, H * 0.30);
      state.targetAimX = nx * spanX;
      state.targetAimY = ny * spanY;
    }

    // Dual mode right-hand backward pull boosts bowstring draw tension!
    if (eff === 'dual' && role === 'rightHand' && state.drawing && state.imu.rightPrimaryDown) {
      const pullAccel = Math.max(0, -tracker.linAccel[2] * 0.65 + Math.max(0, -tracker.pitch) * 0.75 + tracker.gyroMag * 0.0025);
      state.imu.pullBonus = Math.min(1.6, pullAccel);
    }
  },
  onButton({ role, button, action }) {
    if (shell.calibOpen) return;
    const eff = getEffectiveCtrlMode();

    if (button === 'primary') {
      if (action === 'down' && (state.phase === 'menu' || state.phase === 'finished')) {
        startMatch();
        return;
      }
      if (eff === 'dual') {
        if (role === 'rightHand') {
          if (action === 'down') {
            state.imu.rightPrimaryDown = true;
            beginDraw();
          } else if (action === 'up') {
            state.imu.rightPrimaryDown = false;
            releaseArrow();
          }
        }
      } else {
        if (action === 'down') {
          state.imu.singlePrimaryDown = true;
          beginDraw();
        } else if (action === 'up') {
          state.imu.singlePrimaryDown = false;
          releaseArrow();
        }
      }
    } else if (button === 'secondary' && action === 'down') {
      cancelDraw();
    }
  },
  onRecenter() {
    state.targetAimX = 0;
    state.targetAimY = 0;
    state.aimX = 0;
    state.aimY = 0;
  },
  onStatusChange() {
    updateCtrlBadge();
  },
});

// Procedural Archery SFX
function sfxBowDraw() {
  shell.sfx.tone({ freq: 140, endFreq: 215, duration: 0.22, type: 'triangle', gain: 0.08 });
}

function sfxBowRelease(tension) {
  // Crisp string twang + arrow whoosh
  shell.sfx.tone({ freq: 210 + tension * 110, endFreq: 92, duration: 0.19, type: 'triangle', gain: 0.22 });
  shell.sfx.whoosh(0.95 + tension * 0.55);
}

function sfxTargetThud(pts, isX) {
  shell.sfx.tone({ freq: 145, endFreq: 52, duration: 0.13, type: 'sine', gain: 0.30 });
  shell.sfx.noise({ duration: 0.07, filterFreq: 750, q: 1.4, gain: 0.20 });
  if (isX) {
    shell.sfx.fanfare();
  } else if (pts >= 9) {
    shell.sfx.chime(7);
    shell.sfx.chime(11);
  } else if (pts >= 6) {
    shell.sfx.chime(4);
  } else if (pts === 0) {
    shell.sfx.fail();
  }
}

// Mouse & Keyboard input
canvas.addEventListener('pointermove', (e) => {
  if (state.phase !== 'aim' && state.phase !== 'roundTransition') return;
  const rect = canvas.getBoundingClientRect();
  const cx = rect.width * 0.5;
  const cy = rect.height * 0.48;
  state.mouseActive = true;
  state.targetAimX = Math.max(-rect.width * 0.42, Math.min(rect.width * 0.42, e.clientX - rect.left - cx));
  state.targetAimY = Math.max(-rect.height * 0.38, Math.min(rect.height * 0.38, e.clientY - rect.top - cy));
});

canvas.addEventListener('pointerdown', (e) => {
  if (shell.calibOpen || state.phase !== 'aim') return;
  shell.sfx.ensure();
  if (e.button === 2) {
    cancelDraw();
    return;
  }
  if (e.button === 0) {
    state.mouseDown = true;
    beginDraw();
  }
});

window.addEventListener('pointerup', (e) => {
  if (e.button === 0 && state.mouseDown) {
    state.mouseDown = false;
    releaseArrow();
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (shell.calibOpen) return;
  state.keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  if (e.code === 'Space' && !e.repeat) {
    shell.sfx.ensure();
    if (state.phase === 'aim') {
      state.spaceDown = true;
      beginDraw();
    }
  } else if (e.code === 'Escape') {
    cancelDraw();
  }
});

window.addEventListener('keyup', (e) => {
  state.keys.delete(e.code);
  if (e.code === 'Space' && state.spaceDown) {
    state.spaceDown = false;
    releaseArrow();
  }
});

// UI controls
ctrlChips.forEach((c) => {
  c.addEventListener('click', () => {
    ctrlChips.forEach((x) => x.classList.remove('active'));
    c.classList.add('active');
    state.ctrlPref = c.dataset.ctrl;
    updateCtrlBadge();
    shell.sfx.tone({ freq: 540, duration: 0.06, gain: 0.09 });
  });
});

btnStart.addEventListener('click', () => {
  shell.sfx.ensure();
  startMatch();
});
btnReplay.addEventListener('click', () => {
  shell.sfx.ensure();
  startMatch();
});
btnEndMenu.addEventListener('click', () => openMenu());
btnHudMenu.addEventListener('click', () => openMenu());

function openMenu() {
  state.phase = 'menu';
  hudEl.hidden = true;
  endOverlay.hidden = true;
  startOverlay.hidden = false;
  renderLeaderboard();
}

function rollWindForArrow() {
  const rd = ROUNDS[state.roundIdx];
  state.windSpeed = +(rd.windMin + Math.random() * (rd.windMax - rd.windMin)).toFixed(1);
  // Predominantly crosswind (left or right) with slight vertical draft
  const side = Math.random() < 0.5 ? 0 : Math.PI;
  state.windAngle = side + (Math.random() - 0.5) * 0.72;
  state.windX = Math.cos(state.windAngle) * state.windSpeed;
  state.windY = Math.sin(state.windAngle) * state.windSpeed;
  updateWindHud();
}

function updateWindHud() {
  hudWindSpeedEl.textContent = `${state.windSpeed.toFixed(1)} m/s`;
  const deg = (state.windAngle * 180) / Math.PI;
  hudWindArrowEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;

  const horiz = state.windX > 0.35 ? '向右' : state.windX < -0.35 ? '向左' : '';
  const vert = state.windY > 0.35 ? '下压' : state.windY < -0.35 ? '上扬' : '';
  const str = state.windSpeed < 1.8 ? '微风' : state.windSpeed < 3.8 ? '中风' : '强风';
  hudWindDirEl.textContent = `${str} ${horiz}${vert}`.trim();
}

function renderScorecard() {
  const curSlotIdx = state.roundIdx * 3 + state.arrowInRound;
  let html = '';
  for (let i = 0; i < 9; i++) {
    if (i === 3 || i === 6) html += '<div class="ar-slot-sep"></div>';
    const rec = state.scores[i];
    if (rec) {
      const cls = rec.pts >= 9 ? 'gold' : rec.pts >= 7 ? 'red' : rec.pts >= 5 ? 'blue' : 'hit';
      const txt = rec.isX ? 'X' : rec.pts === 0 ? 'M' : String(rec.pts);
      html += `<div class="ar-slot ${cls}">${txt}</div>`;
    } else if (i === curSlotIdx && state.phase !== 'finished') {
      html += `<div class="ar-slot active">●</div>`;
    } else {
      html += `<div class="ar-slot">-</div>`;
    }
  }
  hudScorecardEl.innerHTML = html;
  hudScoreEl.textContent = String(state.totalScore);
  hudXCountEl.textContent = String(state.xCount);
  hudRoundTitleEl.textContent = ROUNDS[state.roundIdx].label;
}

function startMatch() {
  state.roundIdx = 0;
  state.arrowInRound = 0;
  state.scores = [];
  state.totalScore = 0;
  state.xCount = 0;
  state.stuckArrows = [];
  state.bursts = [];
  state.aimX = 0;
  state.aimY = 0;
  state.targetAimX = 0;
  state.targetAimY = 0;
  state.drawing = false;
  state.drawTension = 0;
  state.holdFullSec = 0;
  state.fatigue = 0;
  state.arrow = null;
  state.impactZoom = 0;
  state.lastImpact = null;
  state.targetPhase = 0;

  startOverlay.hidden = true;
  endOverlay.hidden = true;
  hudEl.hidden = false;
  updateCtrlBadge();
  beginRound(0);
}

function beginRound(idx) {
  state.roundIdx = idx;
  state.arrowInRound = 0;
  state.stuckArrows = [];
  state.targetPhase = 0;
  state.phase = 'roundTransition';
  state.roundBannerTimer = 1.15;
  rollWindForArrow();
  renderScorecard();
  shell.sfx.chime(idx * 2);
}

function beginDraw() {
  if (state.phase !== 'aim' || state.drawing) return;
  state.drawing = true;
  state.drawTension = 0.08;
  state.holdFullSec = 0;
  state.fatigue = 0;
  state.imu.pullBonus = 0;
  sfxBowDraw();
}

function cancelDraw() {
  if (!state.drawing) return;
  state.drawing = false;
  state.drawTension = 0;
  state.holdFullSec = 0;
  state.fatigue = 0;
  shell.sfx.tone({ freq: 180, endFreq: 110, duration: 0.1, gain: 0.08 });
}

function getTargetCenter(tPhase) {
  const rd = ROUNDS[state.roundIdx];
  const baseX = W * 0.5;
  const baseY = H * 0.48;
  const offX = rd.moveAmp > 0 ? Math.sin(tPhase) * rd.moveAmp : 0;
  return { x: baseX + offX, y: baseY, offX };
}

function releaseArrow() {
  if (state.phase !== 'aim' || !state.drawing) return;
  const tension = state.drawTension;
  state.drawing = false;
  state.drawTension = 0;
  state.holdFullSec = 0;

  if (tension < 0.22) {
    // Too weak accidental tap -> cancel safely
    cancelDraw();
    return;
  }

  const rd = ROUNDS[state.roundIdx];
  const flightDur = 0.44 + (rd.distM / 70) * 0.34 + (1 - tension) * 0.18;

  // Launch sight point (including live breathing sway!)
  const sightWorldX = W * 0.5 + state.aimX + state.swayX;
  const sightWorldY = H * 0.48 + state.aimY + state.swayY;

  // Ballistic physics: wind drift + gravity drop when under-drawn
  const windDriftX = state.windX * rd.windInfluence;
  const windDriftY = state.windY * rd.windInfluence * 0.65;
  // Sweet spot (0.85..1.0) is sight-zeroed; lower draw drops significantly!
  const underDraw = Math.max(0, 0.88 - tension);
  const gravityDrop = underDraw * underDraw * 320 + (1 - tension) * 28;
  // Fatigue adds tiny scatter if held too long
  const scatter = state.fatigue * 22;
  const scatterX = (Math.random() - 0.5) * scatter;
  const scatterY = (Math.random() - 0.5) * scatter;

  const endX = sightWorldX + windDriftX + scatterX;
  const endY = sightWorldY + windDriftY + gravityDrop + scatterY;

  // Starting point in foreground right-center bow hand
  const startX = W * 0.5 + state.aimX * 0.35 + 42;
  const startY = H * 0.82;

  state.arrow = {
    startX,
    startY,
    endX,
    endY,
    arcPeak: 55 + (rd.distM / 70) * 50,
    t: 0,
    dur: flightDur,
    tension,
    trail: [],
  };
  state.phase = 'flying';
  sfxBowRelease(tension);
}

function resolveArrowImpact() {
  const rd = ROUNDS[state.roundIdx];
  const tc = getTargetCenter(state.targetPhase);
  const relX = state.arrow.endX - tc.x;
  const relY = state.arrow.endY - tc.y;
  const dist = Math.hypot(relX, relY);

  let pts = 0;
  let isX = false;
  const hitTarget = dist <= rd.targetRadius;

  if (hitTarget) {
    const ringW = rd.targetRadius / 10;
    pts = Math.max(1, Math.min(10, 10 - Math.floor(dist / ringW)));
    if (dist <= ringW * 0.46) {
      pts = 10;
      isX = true;
    }
    state.stuckArrows.push({ relX, relY, wobble: 1.0, pts, isX });
  }

  state.scores.push({ round: state.roundIdx, pts, isX });
  state.totalScore += pts;
  if (isX) state.xCount++;

  state.lastImpact = {
    relX,
    relY,
    worldX: state.arrow.endX,
    worldY: state.arrow.endY,
    pts,
    isX,
    hitTarget,
  };
  state.arrow = null;
  state.phase = 'impact';
  state.impactTimer = isX || pts >= 9 ? 1.45 : 1.15;

  // Golden bullseye sparkles!
  if (pts >= 8) {
    const count = isX ? 34 : pts === 10 ? 24 : 14;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 170;
      state.bursts.push({
        x: state.lastImpact.worldX,
        y: state.lastImpact.worldY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color: isX ? '#fef08a' : pts >= 9 ? '#facc15' : '#f87171',
        life: 1,
      });
    }
  }

  sfxTargetThud(pts, isX);
  renderScorecard();
}

function advanceAfterImpact() {
  state.lastImpact = null;
  state.arrowInRound++;
  if (state.arrowInRound >= 3) {
    if (state.roundIdx >= ROUNDS.length - 1) {
      finishMatch();
      return;
    }
    beginRound(state.roundIdx + 1);
  } else {
    state.phase = 'aim';
    // Slight wind gust variation between arrows
    rollWindForArrow();
    renderScorecard();
  }
}

function finishMatch() {
  state.phase = 'finished';
  let medal = '🎯 精准新秀';
  let medalIcon = '🎯';
  if (state.totalScore >= 78) {
    medal = '🥇 奥运十环神射手';
    medalIcon = '🥇';
  } else if (state.totalScore >= 62) {
    medal = '🥈 森林银牌弓手';
    medalIcon = '🥈';
  } else if (state.totalScore >= 45) {
    medal = '🥉 靶场铜牌射手';
    medalIcon = '🥉';
  }

  const eff = getEffectiveCtrlMode();
  const modeLabel = eff === 'dual' ? '双持' : eff === 'single' ? '单持' : '键鼠';
  const isRecord = saveLeaderboard({
    score: state.totalScore,
    xCount: state.xCount,
    medal: medalIcon,
    mode: modeLabel,
  });

  endKicker.textContent = isRecord ? '✨ NEW HIGH SCORE · 刷新纪录!' : '3 ROUNDS · 9 ARROWS COMPLETE';
  endTitle.textContent = medal;
  endSubtitle.textContent = `9 箭总计 ${state.totalScore} / 90 环，其中命中 ${state.xCount} 记黄金 X 靶心！`;

  const avg = (state.totalScore / 9).toFixed(1);
  endStats.innerHTML = `
    <div class="ar-stat-tile"><div class="ar-stat-label">最终总分</div><div class="ar-stat-val">${state.totalScore} / 90</div></div>
    <div class="ar-stat-tile"><div class="ar-stat-label">X 靶心数</div><div class="ar-stat-val">${state.xCount} X</div></div>
    <div class="ar-stat-tile"><div class="ar-stat-label">箭均环数</div><div class="ar-stat-val">${avg} 环</div></div>
  `;

  endBreakdown.innerHTML = ROUNDS.map((rd, rIdx) => {
    const rArrows = state.scores.slice(rIdx * 3, rIdx * 3 + 3);
    const sum = rArrows.reduce((a, b) => a + b.pts, 0);
    const detail = rArrows.map((a) => (a.isX ? 'X' : a.pts)).join(' · ');
    return `<div class="ar-rb-item"><strong>${rd.distM}m</strong>: ${sum}分<br /><small>${detail}</small></div>`;
  }).join('');

  endOverlay.hidden = false;
  shell.sfx.fanfare();
}

// Update loop
function update(rawDt) {
  const dt = Math.min(0.05, rawDt);
  state.time += dt;

  // Ambient clouds & wind-driven pollen
  for (const cl of state.clouds) {
    cl.x += (cl.spd + state.windX * 4.5) * dt;
    if (cl.x > W + 180) cl.x = -180;
    if (cl.x < -180) cl.x = W + 180;
  }
  for (const p of state.pollen) {
    p.x += (state.windX * 32 + 12) * dt;
    p.y += (state.windY * 16 + Math.sin(state.time * 2 + p.x * 0.02) * 14) * dt;
    if (p.x > W + 10) p.x = -10;
    if (p.x < -10) p.x = W + 10;
    if (p.y > H + 10) p.y = -10;
    if (p.y < -10) p.y = H + 10;
  }

  // Bursts
  for (let i = state.bursts.length - 1; i >= 0; i--) {
    const b = state.bursts[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vy += 220 * dt;
    b.life -= dt * 1.4;
    if (b.life <= 0) state.bursts.splice(i, 1);
  }

  // Target oscillation
  const rd = ROUNDS[state.roundIdx];
  if (state.phase === 'aim' || state.phase === 'flying' || state.phase === 'roundTransition') {
    state.targetPhase += rd.moveSpeed * dt;
  }
  state.targetOffsetX = rd.moveAmp > 0 ? Math.sin(state.targetPhase) * rd.moveAmp : 0;

  // Stuck arrows vibration decay
  for (const sa of state.stuckArrows) {
    sa.wobble = Math.max(0, sa.wobble - dt * 1.7);
  }

  // Round intro banner
  if (state.phase === 'roundTransition') {
    state.roundBannerTimer -= dt;
    if (state.roundBannerTimer <= 0) {
      state.phase = 'aim';
    }
  }

  // Keyboard aiming (WASD / Arrow keys)
  if (state.phase === 'aim') {
    const kSpd = state.drawing ? 185 : 275;
    let kx = 0;
    let ky = 0;
    if (state.keys.has('KeyA') || state.keys.has('ArrowLeft')) kx -= 1;
    if (state.keys.has('KeyD') || state.keys.has('ArrowRight')) kx += 1;
    if (state.keys.has('KeyW') || state.keys.has('ArrowUp')) ky -= 1;
    if (state.keys.has('KeyS') || state.keys.has('ArrowDown')) ky += 1;
    if (kx !== 0 || ky !== 0) {
      state.targetAimX = Math.max(-W * 0.36, Math.min(W * 0.36, state.targetAimX + kx * kSpd * dt));
      state.targetAimY = Math.max(-H * 0.32, Math.min(H * 0.32, state.targetAimY + ky * kSpd * dt));
    }

    // Smooth sight tracking
    state.aimX += (state.targetAimX - state.aimX) * Math.min(1, dt * 13);
    state.aimY += (state.targetAimY - state.aimY) * Math.min(1, dt * 13);

    // Draw progression & subtle breathing sway
    if (state.drawing) {
      const rate = 0.88 + state.imu.pullBonus * 0.55;
      state.drawTension = Math.min(1, state.drawTension + rate * dt);
      state.imu.pullBonus *= Math.pow(0.2, dt);
      if (state.drawTension >= 0.96) {
        state.holdFullSec += dt;
        if (state.holdFullSec > 2.4) {
          state.fatigue = Math.min(1, (state.holdFullSec - 2.4) / 2.2);
        }
      }
      // Subtle organic breathing sway + fatigue tremor
      const swayAmp = (state.drawTension >= 0.85 ? 4.5 : 8.5) + state.fatigue * 18;
      const swayFreq = 1.9 + state.fatigue * 6.5;
      state.swayX = Math.sin(state.time * swayFreq) * swayAmp;
      state.swayY = Math.cos(state.time * swayFreq * 1.37) * swayAmp * 0.82;
    } else {
      state.swayX *= Math.pow(0.05, dt);
      state.swayY *= Math.pow(0.05, dt);
    }
  }

  // Flying arrow 3D trajectory
  if (state.phase === 'flying' && state.arrow) {
    state.arrow.t += dt;
    const u = Math.min(1, state.arrow.t / state.arrow.dur);
    const px = state.arrow.startX + (state.arrow.endX - state.arrow.startX) * u;
    const py = state.arrow.startY + (state.arrow.endY - state.arrow.startY) * u - Math.sin(u * Math.PI) * state.arrow.arcPeak;
    state.arrow.trail.push({ x: px, y: py, u });
    if (state.arrow.trail.length > 22) state.arrow.trail.shift();
    if (u >= 1) {
      resolveArrowImpact();
    }
  }

  // Impact zoom cam decay
  if (state.phase === 'impact') {
    state.impactTimer -= dt;
    const targetZoom = state.impactTimer > 0.25 ? 1 : 0;
    state.impactZoom += (targetZoom - state.impactZoom) * Math.min(1, dt * 11);
    if (state.impactTimer <= 0) {
      advanceAfterImpact();
    }
  } else {
    state.impactZoom += (0 - state.impactZoom) * Math.min(1, dt * 9);
  }
}

// Rendering
function drawRangeScenery() {
  const horizonY = H * 0.56;

  // Scenic sunlit Olympic forest archery range backdrop + atmospheric cover blend + drifting clouds
  if (ART.drawBackdrop(ctx, 'bgForest', W, H)) {
    ART.drawBackdrop(ctx, 'coverBlend', W, H, { alpha: 0.45, tint: 'rgba(10, 26, 16, 0.16)' });
    ART.drawParallax(ctx, 'clouds', state.time * (14 + state.windX * 4.2), 14, W, H * 0.28, { alpha: 0.65 });

    // Grounded Olympic grass range turf tint & mowed perspective lanes
    const turfBlend = ctx.createLinearGradient(0, horizonY, 0, H);
    turfBlend.addColorStop(0, 'rgba(21, 128, 61, 0.46)');
    turfBlend.addColorStop(0.5, 'rgba(22, 163, 74, 0.58)');
    turfBlend.addColorStop(1, 'rgba(20, 83, 45, 0.78)');
    ctx.fillStyle = turfBlend;
    ctx.fillRect(0, horizonY, W, H - horizonY);
  } else {
    // Procedural fallback ONLY while backdrop images load
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#0284c7');
    sky.addColorStop(0.55, '#38bdf8');
    sky.addColorStop(1, '#bae6fd');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizonY + 4);

    // Warm sun glow top-left
    const sunG = ctx.createRadialGradient(W * 0.16, H * 0.15, 10, W * 0.16, H * 0.15, 220);
    sunG.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
    sunG.addColorStop(0.35, 'rgba(253, 224, 71, 0.35)');
    sunG.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = sunG;
    ctx.beginPath();
    ctx.arc(W * 0.16, H * 0.15, 220, 0, Math.PI * 2);
    ctx.fill();

    // Clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    for (const cl of state.clouds) {
      ctx.save();
      ctx.translate(cl.x, cl.y);
      ctx.scale(cl.s, cl.s);
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.arc(28, -8, 34, 0, Math.PI * 2);
      ctx.arc(62, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Distant Pine Mountains
    ctx.fillStyle = '#1e5245';
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(W * 0.14, horizonY - 108);
    ctx.lineTo(W * 0.30, horizonY - 42);
    ctx.lineTo(W * 0.50, horizonY - 122);
    ctx.lineTo(W * 0.72, horizonY - 48);
    ctx.lineTo(W * 0.88, horizonY - 112);
    ctx.lineTo(W, horizonY - 40);
    ctx.lineTo(W, horizonY);
    ctx.closePath();
    ctx.fill();

    // Midground forest tree-line & stadium awning
    ctx.fillStyle = '#14532d';
    for (let x = -20; x <= W + 40; x += 38) {
      const h = 38 + Math.sin(x * 0.05) * 18 + Math.cos(x * 0.13) * 10;
      ctx.beginPath();
      ctx.moveTo(x - 24, horizonY + 2);
      ctx.lineTo(x, horizonY - h);
      ctx.lineTo(x + 24, horizonY + 2);
      ctx.closePath();
      ctx.fill();
    }

    // Sunlit Archery Grass Turf
    const turf = ctx.createLinearGradient(0, horizonY, 0, H);
    turf.addColorStop(0, '#15803d');
    turf.addColorStop(0.45, '#16a34a');
    turf.addColorStop(1, '#14532d');
    ctx.fillStyle = turf;
    ctx.fillRect(0, horizonY, W, H - horizonY);
  }

  // Stadium Pennant Flags along horizon reacting to wind!
  const flagDir = state.windX >= 0 ? 1 : -1;
  const flagLen = 14 + Math.min(24, Math.abs(state.windX) * 4.2);
  const flagColors = ['#facc15', '#38bdf8', '#f43f5e', '#a3e635'];
  for (let i = 0; i < 6; i++) {
    const fx = W * (0.12 + i * 0.152);
    if (Math.abs(fx - W * 0.5) < 160) continue;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(fx, horizonY);
    ctx.lineTo(fx, horizonY - 46);
    ctx.stroke();

    const wave = Math.sin(state.time * (5 + state.windSpeed * 2.2) + i) * 5;
    ctx.fillStyle = flagColors[i % flagColors.length];
    ctx.beginPath();
    ctx.moveTo(fx, horizonY - 46);
    ctx.lineTo(fx + flagDir * flagLen, horizonY - 41 + wave);
    ctx.lineTo(fx, horizonY - 34);
    ctx.closePath();
    ctx.fill();
  }

  // Mowed grass alternating stripes & perspective range lanes
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  for (let i = 0; i < 6; i++) {
    const y0 = horizonY + i * ((H - horizonY) / 6);
    if (i % 2 === 0) ctx.fillRect(0, y0, W, (H - horizonY) / 6);
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W * 0.42, horizonY);
  ctx.lineTo(W * 0.14, H);
  ctx.moveTo(W * 0.58, horizonY);
  ctx.lineTo(W * 0.86, H);
  ctx.stroke();

  // Distance Marker Sign
  const rd = ROUNDS[state.roundIdx];
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.beginPath();
  ctx.roundRect(W * 0.5 - 40, horizonY + 12, 80, 24, 6);
  ctx.fill();
  ctx.fillStyle = '#fef08a';
  ctx.font = '800 13px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${rd.distM}m 赛距`, W * 0.5, horizonY + 29);

  // Foreground side forest trees & swaying Kenney foliage canopy framing left/right edges
  const windSway = Math.sin(state.time * (1.8 + state.windSpeed * 0.45)) * (3 + state.windSpeed * 1.1);
  ART.drawFit(ctx, 'treePine', W * 0.055 + windSway * 0.3, horizonY - 12, 132, { alpha: 0.92 });
  ART.drawFit(ctx, 'treePine', W * 0.945 + windSway * 0.3, horizonY - 10, 138, { flipX: true, alpha: 0.92 });

  const leafW = 74;
  for (let i = 0; i < 6; i++) {
    const ly = 72 + i * 74;
    const sway = windSway * (0.45 + (i % 3) * 0.22);
    ART.draw(ctx, 'leavesEdge', 26 + sway, ly, leafW, leafW, { rot: Math.PI / 2, alpha: 0.86 });
    ART.draw(ctx, 'leavesEdge', W - 26 + sway, ly, leafW, leafW, { rot: -Math.PI / 2, alpha: 0.86 });
  }
  ART.draw(ctx, 'leavesCorner', 42 + windSway * 0.5, 42, 118, 118, { rot: Math.PI, alpha: 0.88 });
  ART.draw(ctx, 'leavesCorner', W - 42 + windSway * 0.5, 42, 118, 118, { rot: -Math.PI / 2, alpha: 0.88 });

  // Waving Wind-Sock on right range pole
  drawWindSock(W * 0.84, horizonY + 18);
}

function drawWindSock(poleX, baseY) {
  ctx.save();
  // Pole
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(poleX, baseY + 12);
  ctx.lineTo(poleX, baseY - 125);
  ctx.stroke();

  // Sock segments physically drooping or whipping based on wind speed & direction
  const dir = state.windX >= 0 ? 1 : -1;
  const speedRatio = Math.min(1, state.windSpeed / 6.2);
  const segCount = 5;
  const segLen = 13;
  let sx = poleX;
  let sy = baseY - 122;

  for (let i = 0; i < segCount; i++) {
    const droop = (1 - speedRatio) * (0.45 + i * 0.16);
    const flutter = Math.sin(state.time * (5 + state.windSpeed * 2.4) - i * 0.9) * (0.08 + speedRatio * 0.12);
    const ang = (dir > 0 ? 0 : Math.PI) + dir * (droop + flutter);
    const nx = sx + Math.cos(ang) * segLen;
    const ny = sy + Math.sin(ang) * segLen;
    const w0 = 11 - i * 1.4;
    const w1 = 11 - (i + 1) * 1.4;
    const perpX = -Math.sin(ang);
    const perpY = Math.cos(ang);

    ctx.fillStyle = i % 2 === 0 ? '#ef4444' : '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(sx + perpX * w0, sy + perpY * w0);
    ctx.lineTo(nx + perpX * w1, ny + perpY * w1);
    ctx.lineTo(nx - perpX * w1, ny - perpY * w1);
    ctx.lineTo(sx - perpX * w0, sy - perpY * w0);
    ctx.closePath();
    ctx.fill();

    sx = nx;
    sy = ny;
  }

  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.beginPath();
  ctx.roundRect(poleX - 36, baseY + 14, 72, 20, 6);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.font = '800 11px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${state.windSpeed.toFixed(1)} m/s`, poleX, baseY + 28);
  ctx.restore();
}

function drawOlympicTarget(cx, cy, R, drawStand = true) {
  ctx.save();
  ctx.translate(cx, cy);

  if (drawStand) {
    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, R + 42, R * 0.85, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wooden Tripod Stand
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-R * 0.52, R + 40);
    ctx.lineTo(-R * 0.14, -R * 0.92);
    ctx.moveTo(R * 0.52, R + 40);
    ctx.lineTo(R * 0.14, -R * 0.92);
    ctx.moveTo(0, R + 32);
    ctx.lineTo(0, -R * 0.98);
    ctx.stroke();

    // Straw Boss Backing
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  // Real Kenney painted Olympic Target face (procedural 10-ring fallback ONLY while loading)
  if (ART.draw(ctx, 'target', 0, 0, R * 2.04, R * 2.04)) {
    // Crisp subtle 10-ring scoring guide lines aligned to exact scoring radii
    for (let ring = 1; ring <= 10; ring++) {
      const r = R * ((11 - ring) / 10);
      ctx.strokeStyle = ring === 3 || ring === 4 ? 'rgba(255,255,255,0.20)' : 'rgba(15,23,42,0.18)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    for (let ring = 1; ring <= 10; ring++) {
      const r = R * ((11 - ring) / 10);
      ctx.fillStyle = RING_COLORS[ring - 1];
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ring === 3 || ring === 4 ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.32)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Inner X-Ring Bullseye Circle + Crosshair
  const xR = (R / 10) * 0.46;
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.72)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, xR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-3, 0);
  ctx.lineTo(3, 0);
  ctx.moveTo(0, -3);
  ctx.lineTo(0, 3);
  ctx.stroke();

  // Bullseye impact glow (real additive Kenney spark_04 texture on 9 / 10 / X hits!)
  if (state.phase === 'impact' && state.lastImpact && state.lastImpact.pts >= 9) {
    const imp = state.lastImpact;
    const pulse = 1 + Math.sin(state.time * 16) * 0.14;
    const glowSize = (imp.isX ? R * 1.15 : R * 0.82) * pulse;
    const glowAlpha = Math.min(0.95, Math.max(0.25, state.impactTimer * 0.75));
    ART.draw(ctx, 'spark', imp.relX, imp.relY, glowSize, glowSize, {
      rot: state.time * 2.4,
      alpha: glowAlpha,
      additive: true,
    });
  }

  // Stuck arrows embedded in target face!
  for (const sa of state.stuckArrows) {
    const vib = Math.sin(state.time * 42) * sa.wobble * 6;
    ctx.save();
    ctx.translate(sa.relX, sa.relY);
    // Pin shadow
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(14 + vib, 10);
    ctx.stroke();

    // Shaft stub sticking out toward viewer
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10 + vib, -10);
    ctx.stroke();

    // Impact puncture dot
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();

    // Bright lime/orange fletching tail
    ctx.fillStyle = sa.isX ? '#facc15' : '#84cc16';
    ctx.beginPath();
    ctx.arc(11 + vib, -11, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawFlyingArrow() {
  if (!state.arrow) return;
  const a = state.arrow;
  const u = Math.min(1, a.t / a.dur);
  const px = a.startX + (a.endX - a.startX) * u;
  const py = a.startY + (a.endY - a.startY) * u - Math.sin(u * Math.PI) * a.arcPeak;

  // Aerodynamic golden/white wake trail
  if (a.trail.length > 2) {
    for (let i = 1; i < a.trail.length; i++) {
      const p0 = a.trail[i - 1];
      const p1 = a.trail[i];
      ctx.strokeStyle = `rgba(254, 249, 195, ${(i / a.trail.length) * 0.65})`;
      ctx.lineWidth = Math.max(1, (1 - p1.u * 0.65) * 4.5);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
  }

  // 3D perspective foreshortened arrow body
  const prev = a.trail.length > 2 ? a.trail[a.trail.length - 3] : { x: a.startX, y: a.startY };
  const ang = Math.atan2(py - prev.y, px - prev.x);
  const scale = 1.15 - u * 0.85; // shrinks realistically into distance
  const len = 84 * scale;

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(ang);

  // Carbon shaft
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = Math.max(2, 4.5 * scale);
  ctx.beginPath();
  ctx.moveTo(-len, 0);
  ctx.lineTo(0, 0);
  ctx.stroke();

  // Steel broadhead tip
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(8 * scale, 0);
  ctx.lineTo(-4 * scale, -4.5 * scale);
  ctx.lineTo(-4 * scale, 4.5 * scale);
  ctx.closePath();
  ctx.fill();

  // Spinning Neon Fletching Feathers
  ctx.fillStyle = '#a3e635';
  const fOff = Math.sin(state.time * 38) * 3 * scale;
  ctx.beginPath();
  ctx.moveTo(-len, 0);
  ctx.lineTo(-len - 12 * scale, -10 * scale + fOff);
  ctx.lineTo(-len + 10 * scale, -2 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(-len, 0);
  ctx.lineTo(-len - 12 * scale, 10 * scale + fOff);
  ctx.lineTo(-len + 10 * scale, 2 * scale);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawFirstPersonBowAndSight() {
  if (state.phase !== 'aim') return;

  const sx = W * 0.5 + state.aimX + state.swayX;
  const sy = H * 0.48 + state.aimY + state.swayY;
  const t = state.drawTension;
  const inSweet = t >= 0.85 && state.fatigue < 0.45;

  // First-person Recurve Bow silhouette anchored right-bottom of aim sight
  const bowX = sx + 88 - t * 24;
  const bowY = sy + 95;
  const flex = t * 26;

  ctx.save();
  // Bowstring pulled back
  const stringPullX = bowX + 26 + t * 55;
  const stringPullY = bowY + 34 + t * 22;
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.82)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bowX + 18 + flex * 0.4, bowY - 195);
  ctx.lineTo(stringPullX, stringPullY);
  ctx.lineTo(bowX + 18 + flex * 0.4, bowY + 195);
  ctx.stroke();

  // Recurve Bow Limbs & Riser
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(bowX + 18 + flex * 0.4, bowY - 195);
  ctx.quadraticCurveTo(bowX - 28, bowY - 85, bowX - 10, bowY);
  ctx.quadraticCurveTo(bowX - 28, bowY + 85, bowX + 18 + flex * 0.4, bowY + 195);
  ctx.stroke();

  // Accent metallic riser highlight
  ctx.strokeStyle = '#84cc16';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(bowX - 13, bowY - 52);
  ctx.lineTo(bowX - 10, bowY + 52);
  ctx.stroke();

  // Knocked Arrow pointing toward sight!
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(stringPullX, stringPullY);
  ctx.lineTo(sx + 18, sy + 14);
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(sx + 18, sy + 14, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Painted Bow & Arrow draw emblem anchored smoothly near lower bow riser
  ART.drawFit(ctx, 'bowIcon', bowX + 46, bowY + 46, 54 + t * 10, {
    rot: -0.25 - t * 0.18,
    alpha: 0.92,
  });
  ctx.restore();

  // Olympic Optical Sight Crosshair (real Kenney crosshair sprite) + Circular Full-Draw Sweet-Spot Gauge
  ctx.save();
  ctx.translate(sx, sy);

  const ringR = 28 - t * 6;
  const drewReticle = ART.draw(ctx, 'crosshair', 0, 0, ringR * 2.38, ringR * 2.38, {
    alpha: inSweet ? 1 : 0.88,
  });

  if (!drewReticle) {
    ctx.strokeStyle = inSweet ? '#facc15' : state.fatigue > 0.45 ? '#f87171' : 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // Fine inner pin
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-ringR + 4, 0);
    ctx.lineTo(-5, 0);
    ctx.moveTo(5, 0);
    ctx.lineTo(ringR - 4, 0);
    ctx.moveTo(0, -ringR + 4);
    ctx.lineTo(0, -5);
    ctx.moveTo(0, 5);
    ctx.lineTo(0, ringR - 4);
    ctx.stroke();
  }

  // Draw power progress arc
  if (state.drawing) {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, ringR + 9, -Math.PI / 2, Math.PI * 1.5);
    ctx.stroke();

    // Sweet-spot zone marker (85%..100%)
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, ringR + 9, -Math.PI / 2 + Math.PI * 2 * 0.85, Math.PI * 1.5);
    ctx.stroke();

    // Current tension arc
    ctx.strokeStyle = inSweet ? '#facc15' : state.fatigue > 0.45 ? '#ef4444' : '#a3e635';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, ringR + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t);
    ctx.stroke();
  }

  // Glowing fiber-optic center dot
  ctx.fillStyle = inSweet ? '#facc15' : '#ef4444';
  ctx.beginPath();
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Prompt label below sight
  if (state.drawing) {
    ctx.font = '800 12px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = inSweet ? '#fef08a' : state.fatigue > 0.45 ? '#fca5a5' : '#ecfccb';
    const msg = state.fatigue > 0.45 ? '手臂酸痛！快放箭!' : inSweet ? '✨ 满弓甜蜜区 · 松开离弦!' : `拉弓蓄力 ${Math.round(t * 100)}%`;
    ctx.fillText(msg, 0, ringR + 28);
  }

  ctx.restore();
}

function drawImpactZoomCam() {
  if (state.impactZoom < 0.03 || !state.lastImpact) return;
  const imp = state.lastImpact;
  const rd = ROUNDS[state.roundIdx];
  const z = state.impactZoom;

  // Dramatic Circular Bullseye Zoom-In Magnifier centered cleanly in upper-middle screen
  const camR = Math.min(138, Math.min(W, H) * 0.21) * z;
  const camX = W * 0.5;
  const camY = H * 0.46;

  ctx.save();
  // Darken surrounding slightly for cinematic drama
  ctx.fillStyle = `rgba(6, 14, 10, ${z * 0.42})`;
  ctx.fillRect(0, 0, W, H);

  ctx.beginPath();
  ctx.arc(camX, camY, camR, 0, Math.PI * 2);
  ctx.save();
  ctx.clip();

  // Fill backdrop inside spyglass
  ctx.fillStyle = '#15803d';
  ctx.fillRect(camX - camR, camY - camR, camR * 2, camR * 2);

  // Render zoomed 2.35x target centered smoothly between bullseye and impact point
  const scale = 2.35;
  const focusX = Math.max(-rd.targetRadius * 0.9, Math.min(rd.targetRadius * 0.9, imp.relX * 0.45));
  const focusY = Math.max(-rd.targetRadius * 0.9, Math.min(rd.targetRadius * 0.9, imp.relY * 0.45));
  ctx.translate(camX - focusX * scale, camY - focusY * scale);
  ctx.scale(scale, scale);
  drawOlympicTarget(0, 0, rd.targetRadius, false);
  if (!imp.hitTarget) {
    // Show miss marker in turf so archer sees wind/drop offset
    ctx.strokeStyle = '#f87171';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(imp.relX - 6, imp.relY - 6);
    ctx.lineTo(imp.relX + 6, imp.relY + 6);
    ctx.moveTo(imp.relX + 6, imp.relY - 6);
    ctx.lineTo(imp.relX - 6, imp.relY + 6);
    ctx.stroke();
  }
  ctx.restore();

  // Golden lens rim
  ctx.strokeStyle = imp.isX ? '#facc15' : imp.pts >= 9 ? '#a3e635' : '#e2e8f0';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(camX, camY, camR, 0, Math.PI * 2);
  ctx.stroke();

  // Impact score banner beneath zoom lens
  ctx.textAlign = 'center';
  ctx.font = '900 38px -apple-system, sans-serif';
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(6, 14, 10, 0.9)';
  const label = imp.isX
    ? '🎯 10 环 · X 靶心！'
    : imp.pts > 0
      ? `🎯 命中 ${imp.pts} 环！`
      : '💨 脱靶 MISS!';
  const col = imp.isX ? '#fef08a' : imp.pts >= 9 ? '#a3e635' : imp.pts >= 5 ? '#38bdf8' : '#f87171';
  ctx.strokeText(label, camX, camY + camR + 44);
  ctx.fillStyle = col;
  ctx.fillText(label, camX, camY + camR + 44);

  ctx.restore();
}

function drawParticlesAndBanners() {
  // Wind-drifting sunlit pollen
  ctx.fillStyle = '#fef9c3';
  for (const p of state.pollen) {
    ctx.globalAlpha = p.a;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Impact burst sparkles (real additive Kenney spark_04 bullseye impact glow!)
  for (const b of state.bursts) {
    const sz = 16 + b.life * 32;
    if (!ART.draw(ctx, 'spark', b.x, b.y, sz, sz, { rot: b.x * 0.04 + state.time * 4.2, alpha: Math.max(0, b.life * 0.92), additive: true })) {
      ctx.fillStyle = b.color;
      ctx.globalAlpha = Math.max(0, b.life);
      ctx.beginPath();
      ctx.arc(b.x, b.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Round intro banner
  if (state.phase === 'roundTransition') {
    const rd = ROUNDS[state.roundIdx];
    ctx.save();
    ctx.translate(W * 0.5, H * 0.34);
    ctx.textAlign = 'center';
    ctx.font = '900 44px -apple-system, sans-serif';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(10, 20, 14, 0.88)';
    ctx.strokeText(rd.label, 0, 0);
    ctx.fillStyle = '#d9f99d';
    ctx.fillText(rd.label, 0, 0);

    ctx.font = '700 16px -apple-system, sans-serif';
    ctx.lineWidth = 4;
    const sub = rd.moveAmp > 0
      ? `注意风速 ${state.windSpeed.toFixed(1)} m/s 与横向移动标靶！`
      : `风速 ${state.windSpeed.toFixed(1)} m/s · 稳住准星冲击十环！`;
    ctx.strokeText(sub, 0, 42);
    ctx.fillStyle = '#fef08a';
    ctx.fillText(sub, 0, 42);
    ctx.restore();
  }
}

function render() {
  drawRangeScenery();

  const rd = ROUNDS[state.roundIdx];
  const tc = getTargetCenter(state.targetPhase);
  drawOlympicTarget(tc.x, tc.y, rd.targetRadius, true);

  drawFlyingArrow();
  drawFirstPersonBowAndSight();
  drawParticlesAndBanners();
  drawImpactZoomCam();
}

let lastT = performance.now();
function loop(now) {
  const dt = (now - lastT) / 1000;
  lastT = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

renderLeaderboard();
requestAnimationFrame(loop);
