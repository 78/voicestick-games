// Maestro Conductor (交响乐指挥家) — Real-Time Conducting Beat Pivot Detector,
// Dynamic BPM & Expression Orchestration, and Golden Concert Hall Renderer.

import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';
import {
  SYMPHONY_PIECES,
  SymphonyEngine,
  expressionToDynamic,
  bpmToItalianTempo,
} from './scores.js';

const ART = new SpriteBank('../assets/').load({
  bg: 'covers/conductor.jpg',
  violin: 'sprites/fluent/violin.png',
  trumpet: 'sprites/fluent/trumpet.png',
  drum: 'sprites/fluent/drum.png',
  star: 'kenney/particles/star_01.png',
  flare: 'kenney/particles/flare_01.png',
});

const MIN_BPM = 65;
const MAX_BPM = 165;

/**
 * Real StickS3 6-axis IMU conducting beat-pivot (ictus) & expression detector.
 * Detects velocity reversals / beat inflection points during natural 3/4 & 4/4 conducting strokes,
 * while measuring stroke angular amplitude (gyroMag) for pp -> ff orchestral expression.
 */
class ConductingIMUDetector {
  constructor(onBeatPivot) {
    this.onBeatPivot = onBeatPivot;
    this.smoothVx = 0;
    this.smoothVy = 0;
    this.strokeActive = false;
    this.peakSpeed = 0;
    this.peakVx = 0;
    this.peakVy = 0;
    this.peakGyroMag = 0;
    this.peakTimeMs = 0;
    this.lastBeatMs = 0;
    this.rmsGyro = 180;
    this.cooldownMs = 265; // Cleanly supports 65..165 BPM (363..923ms per beat)
  }

  push(tracker, nowMs) {
    const [gx, gy, gz] = tracker.gyro;
    // Project 3D wrist rotation onto 2D conducting canvas plane
    const rawVx = -gy + gz * 0.45;
    const rawVy = gx;
    this.smoothVx = this.smoothVx * 0.58 + rawVx * 0.42;
    this.smoothVy = this.smoothVy * 0.58 + rawVy * 0.42;

    const speed = Math.hypot(this.smoothVx, this.smoothVy);
    this.rmsGyro = this.rmsGyro * 0.94 + tracker.gyroMag * 0.06;

    if (nowMs - this.lastBeatMs < this.cooldownMs) return;

    if (!this.strokeActive) {
      if (speed > 115) {
        this.strokeActive = true;
        this.peakSpeed = speed;
        this.peakVx = this.smoothVx;
        this.peakVy = this.smoothVy;
        this.peakGyroMag = tracker.gyroMag;
        this.peakTimeMs = nowMs;
      }
      return;
    }

    if (speed > this.peakSpeed) {
      this.peakSpeed = speed;
      this.peakVx = this.smoothVx;
      this.peakVy = this.smoothVy;
      this.peakGyroMag = Math.max(this.peakGyroMag, tracker.gyroMag);
      this.peakTimeMs = nowMs;
      return;
    }

    // Conducting ictus (pivot): velocity reverses direction or sharply decelerates at beat bottom/turn
    const dot = (this.smoothVx * this.peakVx + this.smoothVy * this.peakVy) / (this.peakSpeed * Math.max(1, speed));
    const reversed = dot < 0.22;
    const sharpDecel = speed < this.peakSpeed * 0.48;
    const timedOut = nowMs - this.peakTimeMs > 120;

    if (reversed || sharpDecel || timedOut) {
      this.strokeActive = false;
      this.lastBeatMs = nowMs;
      // Map peak gyro amplitude (95..460 dps) -> expression (0.16 .. 1.0)
      const expr = Math.max(0.16, Math.min(1.0, (this.peakGyroMag - 85) / 365));
      this.onBeatPivot(nowMs, expr, 'imu');
    }
  }
}

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const playHud = document.getElementById('playHud');
const startOverlay = document.getElementById('startOverlay');
const resultOverlay = document.getElementById('resultOverlay');
const pieceListEl = document.getElementById('pieceList');

const hudPieceTitle = document.getElementById('hudPieceTitle');
const hudPhraseLabel = document.getElementById('hudPhraseLabel');
const hudTimeSig = document.getElementById('hudTimeSig');
const hudBpm = document.getElementById('hudBpm');
const hudTempoWord = document.getElementById('hudTempoWord');
const hudTargetBpm = document.getElementById('hudTargetBpm');
const hudRank = document.getElementById('hudRank');
const hudScore = document.getElementById('hudScore');
const hudSyncPct = document.getElementById('hudSyncPct');
const hudSyncFill = document.getElementById('hudSyncFill');
const hudTargetDyn = document.getElementById('hudTargetDyn');
const hudDynFill = document.getElementById('hudDynFill');
const hudDynTargetMark = document.getElementById('hudDynTargetMark');
const hudCurDyn = document.getElementById('hudCurDyn');
const hudMeasure = document.getElementById('hudMeasure');
const dynScaleEls = Array.from(document.querySelectorAll('.cond-dyn-scale span'));

const engine = new SymphonyEngine();

const state = {
  mode: 'menu', // 'menu' | 'playing' | 'result'
  selectedIdx: 0,
  piece: null,
  width: window.innerWidth,
  height: window.innerHeight,
  // Conducting live telemetry
  targetBpm: 116,
  targetExpr: 0.58,
  beatTimestamps: [],
  lastConductMs: 0,
  totalConductedBeats: 0,
  bpmSum: 0,
  bpmSamples: 0,
  syncSum: 0,
  syncSamples: 0,
  exprSum: 0,
  exprSamples: 0,
  streak: 0,
  maxStreak: 0,
  score: 0,
  // Baton visual coordinates (normalized -1..+1 around conducting zone)
  batonX: 0,
  batonY: 0,
  hasMouseControl: false,
  shiftHeld: false,
  trail: [],
  sparks: [],
  beatFlash: 0,
  beatBurstText: '',
  beatBurstAlpha: 0,
  // Mouse arc pivot detector
  mousePrevX: 0,
  mousePrevY: 0,
  mousePrevMs: 0,
  mouseVx: 0,
  mouseVy: 0,
  mousePeakSp: 0,
  mousePeakVx: 0,
  mousePeakVy: 0,
  mouseArcDist: 0,
  mouseActive: false,
  lastMousePivotMs: 0,
};

function renderPieceList() {
  pieceListEl.innerHTML = '';
  SYMPHONY_PIECES.forEach((p, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'piece-card' + (idx === state.selectedIdx ? ' active' : '');
    const sigStr = p.timeSig === 3 ? '3/4 三角轨' : '4/4 十字轨';
    btn.innerHTML = `
      <div>
        <div class="piece-title">🎼 ${p.title}</div>
        <div class="piece-sub">${p.subtitle}</div>
      </div>
      <div class="piece-meta">
        <div class="piece-sig">${sigStr}</div>
        <div class="piece-bpm">参考 ${p.targetBpm} BPM · ${p.totalBeats} 拍</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      state.selectedIdx = idx;
      shell.sfx.chime(idx * 3 + 1);
      renderPieceList();
    });
    pieceListEl.appendChild(btn);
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
// VoiceStick GameShell & IMU Integration
// ============================================================
const imuDetector = new ConductingIMUDetector((nowMs, expr) => {
  if (shell.calibOpen || state.mode !== 'playing') return;
  registerConductBeat(nowMs, expr, 'imu');
});

const shell = new VoiceStickGameShell({
  title: '交响乐指挥家',
  subtitle: 'MAESTRO CONDUCTOR',
  roles: ['racket'],
  accent: '#f59e0b',
  controlsHint: 'StickS3：按 3/4 或 4/4 光轨挥拍定速，幅度控强弱 ｜ 鼠标画弧 / 空格 Space 打拍 · Shift 强音 ff',
  onSample: (_sample, _role, tracker) => {
    if (shell.calibOpen) return;
    state.hasMouseControl = false;
    // Map StickS3 orientation smoothly onto conducting space
    const tx = Math.max(-1, Math.min(1, -tracker.yaw * 1.15 + tracker.roll * 0.85));
    const ty = Math.max(-1, Math.min(1, tracker.pitch * 1.35));
    state.batonX = state.batonX * 0.65 + tx * 0.35;
    state.batonY = state.batonY * 0.65 + ty * 0.35;

    if (state.mode === 'playing') {
      imuDetector.push(tracker, performance.now());
      // Continuously blend live gyro gesture energy into expression
      const liveExpr = Math.max(0.16, Math.min(1.0, (imuDetector.rmsGyro - 55) / 310));
      state.targetExpr = state.targetExpr * 0.92 + liveExpr * 0.08;
    }
  },
  onButton: ({ button, action }) => {
    if (action !== 'down' || shell.calibOpen) return;
    if (state.mode === 'playing' && button === 'primary') {
      registerConductBeat(performance.now(), state.targetExpr, 'button');
    } else if (button === 'secondary') {
      shell.recenter();
      if (state.mode === 'playing') {
        // Side button triggers dramatic fortissimo crescendo cue!
        state.targetExpr = Math.min(1.0, state.targetExpr + 0.3);
      }
    }
  },
});

function syncMute() {
  engine.setMuted(shell.sfx.muted);
}

// ============================================================
// Conducting Beat & Expression Evaluation
// ============================================================
function getCurrentPhrase(beatPos) {
  if (!state.piece) return null;
  for (const ph of state.piece.phrases) {
    if (beatPos >= ph.startBeat && beatPos < ph.endBeat) return ph;
  }
  return state.piece.phrases[state.piece.phrases.length - 1];
}

function getPatternLayout() {
  const w = state.width;
  const h = state.height;
  const cx = w * 0.5;
  const cy = h * 0.66;
  const rx = Math.min(200, w * 0.22);
  const ry = Math.min(125, h * 0.17);
  return { cx, cy, rx, ry };
}

/**
 * Exact classical conducting pattern nodes (normalized -1..+1):
 * - 3/4 Triangle: 1 (Bottom), 2 (Right), 3 (Top)
 * - 4/4 Cross:    1 (Bottom), 2 (Left),  3 (Right), 4 (Top)
 */
function getPatternNodes(timeSig) {
  if (timeSig === 3) {
    return [
      { beatNum: 1, x: 0.0,  y:  0.88, label: '1 落拍' },
      { beatNum: 2, x: 0.88, y:  0.18, label: '2 外展' },
      { beatNum: 3, x: 0.0,  y: -0.88, label: '3 上扬' },
    ];
  }
  return [
    { beatNum: 1, x:  0.0,  y:  0.88, label: '1 落拍' },
    { beatNum: 2, x: -0.85, y:  0.12, label: '2 向左' },
    { beatNum: 3, x:  0.90, y:  0.05, label: '3 向右' },
    { beatNum: 4, x:  0.0,  y: -0.88, label: '4 上扬' },
  ];
}

/**
 * Continuous smooth conducting guide orb coordinate along 3/4 or 4/4 curve.
 */
function samplePatternCurve(timeSig, beatFloat) {
  const nodes = getPatternNodes(timeSig);
  const n = nodes.length;
  const wrapped = ((beatFloat % n) + n) % n;
  const idx = Math.floor(wrapped);
  const frac = wrapped - idx;
  // Smooth ease-in-out bounce (accelerating into each beat ictus!)
  const p0 = nodes[(idx + n - 1) % n];
  const p1 = nodes[idx];
  // Curved control point gives graceful conducting rebound arcs
  const mx = (p0.x + p1.x) * 0.5;
  const my = (p0.y + p1.y) * 0.5 - 0.28;
  const u = 1 - frac;
  return {
    x: u * u * p0.x + 2 * u * frac * mx + frac * frac * p1.x,
    y: u * u * p0.y + 2 * u * frac * my + frac * frac * p1.y,
    activeIdx: idx,
  };
}

function registerConductBeat(nowMs, exprOverride = null, source = 'key') {
  if (state.mode !== 'playing' || !state.piece) return;

  state.lastConductMs = nowMs;
  state.totalConductedBeats++;
  state.beatTimestamps.push(nowMs);
  if (state.beatTimestamps.length > 5) state.beatTimestamps.shift();

  // Compute live conducted BPM from rolling recent beat intervals (65..165 BPM!)
  if (state.beatTimestamps.length >= 2) {
    const intervals = [];
    for (let i = 1; i < state.beatTimestamps.length; i++) {
      const dt = (state.beatTimestamps[i] - state.beatTimestamps[i - 1]) / 1000;
      if (dt >= 0.26 && dt <= 1.45) intervals.push(dt);
    }
    if (intervals.length > 0) {
      // Weight most recent beats higher for snappy real-time rubato responsiveness
      let wSum = 0;
      let valSum = 0;
      intervals.forEach((iv, i) => {
        const w = i + 1;
        wSum += w;
        valSum += iv * w;
      });
      const avgDt = valSum / wSum;
      state.targetBpm = Math.max(MIN_BPM, Math.min(MAX_BPM, 60 / avgDt));
    }
  }

  if (exprOverride !== null) {
    state.targetExpr = Math.max(0.15, Math.min(1.0, state.targetExpr * 0.45 + exprOverride * 0.55));
  }

  // Evaluate Beat Phase Synchronization with orchestra beat grid
  const beatFrac = ((engine.beatPos % 1) + 1) % 1;
  const phaseDist = Math.min(beatFrac, 1 - beatFrac); // 0 = dead on beat, 0.5 = offbeat
  const syncScore = Math.max(0, 1 - phaseDist * 2.1);

  // Evaluate Expression match with current score marking
  const phrase = getCurrentPhrase(Math.max(0, engine.beatPos));
  const exprDiff = phrase ? Math.abs(engine.expression - phrase.targetLevel) : 0;
  const exprMatch = Math.max(0, 1 - exprDiff * 1.45);

  state.syncSum += syncScore;
  state.syncSamples++;
  state.exprSum += exprMatch;
  state.exprSamples++;
  state.bpmSum += engine.currentBpm;
  state.bpmSamples++;

  if (syncScore >= 0.48) {
    state.streak++;
    if (state.streak > state.maxStreak) state.maxStreak = state.streak;
    const pts = Math.round(550 * syncScore + 450 * exprMatch + Math.min(300, state.streak * 10));
    state.score += pts;
    state.beatBurstText = syncScore > 0.78 ? '✨ BRILLIANT! ✨' : '♪ IN SYNC';
  } else {
    state.streak = Math.max(0, Math.floor(state.streak * 0.5));
    state.score += Math.round(200 * exprMatch);
    state.beatBurstText = 'RUBATO ~';
  }
  state.beatFlash = 1.0;
  state.beatBurstAlpha = 1.0;

  // Golden stardust burst at baton tip
  const lay = getPatternLayout();
  const bx = lay.cx + state.batonX * lay.rx;
  const by = lay.cy + state.batonY * lay.ry;
  const count = Math.round(10 + engine.expression * 18);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 55 + Math.random() * (130 + engine.expression * 150);
    state.sparks.push({
      x: bx,
      y: by,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 25,
      size: 2 + Math.random() * 4,
      life: 0.45 + Math.random() * 0.35,
      maxLife: 0.8,
      color: engine.expression > 0.78 ? '#fef08a' : '#f59e0b',
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 8,
      tex: i % 3 === 0 ? 'flare' : 'star',
    });
  }
}

function getLiveRank() {
  const avgSync = state.syncSamples ? state.syncSum / state.syncSamples : 0.82;
  const avgExpr = state.exprSamples ? state.exprSum / state.exprSamples : 0.78;
  const combined = avgSync * 0.58 + avgExpr * 0.42;
  if (combined >= 0.84) return 'S';
  if (combined >= 0.70) return 'A';
  if (combined >= 0.54) return 'B';
  return 'C';
}

function startPiece(idx = state.selectedIdx) {
  state.selectedIdx = idx;
  const piece = SYMPHONY_PIECES[idx];
  state.piece = piece;
  state.targetBpm = piece.targetBpm;
  state.targetExpr = piece.phrases[0]?.targetLevel ?? 0.55;
  state.beatTimestamps = [];
  state.lastConductMs = performance.now();
  state.totalConductedBeats = 0;
  state.bpmSum = 0;
  state.bpmSamples = 0;
  state.syncSum = 0;
  state.syncSamples = 0;
  state.exprSum = 0;
  state.exprSamples = 0;
  state.streak = 0;
  state.maxStreak = 0;
  state.score = 0;
  state.trail = [];
  state.sparks = [];
  state.mode = 'playing';

  hudPieceTitle.textContent = piece.title;
  hudTimeSig.textContent = piece.timeSig === 3 ? '3/4' : '4/4';
  hudTargetBpm.textContent = `参考 ${piece.targetBpm} BPM`;

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  playHud.hidden = false;

  syncMute();
  engine.start(piece);
}

function finishPiece() {
  engine.stop();
  state.mode = 'result';
  playHud.hidden = true;
  resultOverlay.hidden = false;

  const avgSync = Math.round((state.syncSamples ? state.syncSum / state.syncSamples : 0.7) * 100);
  const avgExpr = Math.round((state.exprSamples ? state.exprSum / state.exprSamples : 0.7) * 100);
  const avgBpm = Math.round(state.bpmSamples ? state.bpmSum / state.bpmSamples : state.piece.targetBpm);
  const rank = getLiveRank();

  document.getElementById('resPieceName').textContent = state.piece.title;
  document.getElementById('resRank').textContent = rank;
  document.getElementById('resScore').textContent = state.score.toLocaleString();
  document.getElementById('resSub').textContent = `平均指挥速度 ${avgBpm} BPM · 共引导 ${state.totalConductedBeats} 拍`;
  document.getElementById('resSync').textContent = `${avgSync}%`;
  document.getElementById('resExpr').textContent = `${avgExpr}%`;
  document.getElementById('resStreak').textContent = String(state.maxStreak);

  const verdict = document.getElementById('resVerdict');
  if (rank === 'S') verdict.textContent = '🌟 金色大厅起立鼓掌 · LEGENDARY MAESTRO!';
  else if (rank === 'A') verdict.textContent = '🎻 精彩绝伦的交响演绎 · BRAVO!';
  else if (rank === 'B') verdict.textContent = '🎼 乐团默契配合 · WELL CONDUCTED';
  else verdict.textContent = '🎵 继续练习指挥节拍 · ENCORE!';

  shell.sfx.fanfare();
}

function backToMenu() {
  engine.stop();
  state.mode = 'menu';
  playHud.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
}

// ============================================================
// Keyboard & Mouse Arc Conducting Fallback
// ============================================================
window.addEventListener('keydown', (e) => {
  if (shell.calibOpen) return;
  if (e.key === 'Shift') state.shiftHeld = true;

  if (state.mode === 'playing') {
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      // Gently animate baton along pattern on Space tap when not moving mouse
      if (!state.hasMouseControl && state.piece) {
        const nodes = getPatternNodes(state.piece.timeSig);
        const node = nodes[state.totalConductedBeats % nodes.length];
        state.batonX = node.x;
        state.batonY = node.y;
      }
      const keyExpr = state.shiftHeld ? 0.94 : Math.max(0.32, state.targetExpr);
      registerConductBeat(performance.now(), keyExpr, 'space');
    } else if (e.code === 'ArrowUp') {
      state.targetExpr = Math.min(1.0, state.targetExpr + 0.08);
    } else if (e.code === 'ArrowDown') {
      state.targetExpr = Math.max(0.16, state.targetExpr - 0.08);
    } else if (e.code === 'Escape') {
      backToMenu();
    }
  } else if (state.mode === 'menu' && e.code === 'Enter') {
    startPiece(state.selectedIdx);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') state.shiftHeld = false;
});

canvas.addEventListener('pointermove', (e) => {
  if (state.mode !== 'playing' || shell.calibOpen) return;
  const now = performance.now();
  const lay = getPatternLayout();
  state.hasMouseControl = true;
  state.batonX = Math.max(-1.25, Math.min(1.25, (e.clientX - lay.cx) / lay.rx));
  state.batonY = Math.max(-1.25, Math.min(1.25, (e.clientY - lay.cy) / lay.ry));

  if (state.mousePrevMs > 0) {
    const dt = Math.max(0.004, (now - state.mousePrevMs) / 1000);
    const dx = e.clientX - state.mousePrevX;
    const dy = e.clientY - state.mousePrevY;
    const vx = dx / dt;
    const vy = dy / dt;
    state.mouseVx = state.mouseVx * 0.55 + vx * 0.45;
    state.mouseVy = state.mouseVy * 0.55 + vy * 0.45;
    const sp = Math.hypot(state.mouseVx, state.mouseVy);

    if (now - state.lastMousePivotMs > 270) {
      if (!state.mouseActive && sp > 380) {
        state.mouseActive = true;
        state.mousePeakSp = sp;
        state.mousePeakVx = state.mouseVx;
        state.mousePeakVy = state.mouseVy;
        state.mouseArcDist = Math.hypot(dx, dy);
      } else if (state.mouseActive) {
        state.mouseArcDist += Math.hypot(dx, dy);
        if (sp > state.mousePeakSp) {
          state.mousePeakSp = sp;
          state.mousePeakVx = state.mouseVx;
          state.mousePeakVy = state.mouseVy;
        } else {
          const dot = (state.mouseVx * state.mousePeakVx + state.mouseVy * state.mousePeakVy) /
            (state.mousePeakSp * Math.max(1, sp));
          if ((dot < 0.25 || sp < state.mousePeakSp * 0.42) && state.mouseArcDist > 52) {
            state.mouseActive = false;
            state.lastMousePivotMs = now;
            // Wider mouse arc -> fortissimo expression!
            const arcExpr = Math.max(0.18, Math.min(1.0, (state.mouseArcDist - 40) / 260));
            registerConductBeat(now, state.shiftHeld ? Math.max(arcExpr, 0.92) : arcExpr, 'mouse');
          }
        }
      }
    }
  }
  state.mousePrevX = e.clientX;
  state.mousePrevY = e.clientY;
  state.mousePrevMs = now;
});

canvas.addEventListener('pointerdown', () => {
  if (state.mode === 'playing' && !shell.calibOpen) {
    registerConductBeat(performance.now(), state.shiftHeld ? 0.94 : state.targetExpr, 'click');
  }
});

document.getElementById('btnStart').addEventListener('click', () => startPiece(state.selectedIdx));
document.getElementById('btnReplay').addEventListener('click', () => startPiece(state.selectedIdx));
document.getElementById('btnBackMenu').addEventListener('click', backToMenu);
document.getElementById('btnRestart').addEventListener('click', () => startPiece(state.selectedIdx));
document.getElementById('btnMenu').addEventListener('click', backToMenu);

// ============================================================
// Golden Concert Hall & Animated Orchestra Renderer
// ============================================================
function drawOrchestraSection(x, y, rx, ry, title, icon, energy, color, beatPhase, style) {
  ctx.save();
  ctx.translate(x, y);

  // Floor spotlight glow proportional to live voice energy
  const glowR = Math.max(rx, ry) * (1.25 + energy * 0.55);
  const g = ctx.createRadialGradient(0, 0, 6, 0, 0, glowR);
  g.addColorStop(0, color.replace('1)', `${0.16 + energy * 0.55})`));
  g.addColorStop(1, color.replace('1)', '0)'));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, glowR, glowR * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();

  // Semicircular tiered wooden riser pod
  ctx.fillStyle = `rgba(42, 22, 16, ${0.68 + energy * 0.25})`;
  ctx.strokeStyle = color.replace('1)', `${0.35 + energy * 0.65})`);
  ctx.lineWidth = 1.5 + energy * 2.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Additive concert stage illumination bloom as section plays
  if (energy > 0.08) {
    ART.draw(ctx, 'flare', 0, -6, glowR * 1.45, glowR * 1.05, {
      alpha: 0.12 + energy * 0.52,
      additive: true,
    });
  }

  // Real 3D Instrument Sprites illuminating each orchestra section (with procedural fallback while loading)
  const spriteKey = style === 'strings'
    ? 'violin'
    : style === 'timpani'
      ? 'drum'
      : 'trumpet';
  const spriteReady = Boolean(ART.get(spriteKey));

  if (spriteReady) {
    const count = style === 'timpani' ? 2 : 3;
    const baseSize = style === 'timpani' ? 40 : style === 'woodwinds' ? 32 : 38;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : (i / (count - 1) - 0.5) * 1.18;
      const mx = t * rx * 0.92;
      const my = Math.abs(t) * ry * 0.22 - 8;
      const pulse = Math.sin(beatPhase * Math.PI * 2 + i * 0.75) * energy;
      const isCenter = count === 3 && i === 1;
      const lift = style === 'timpani' ? -Math.abs(pulse) * 6 : -Math.abs(pulse) * 7;
      const sz = baseSize * (isCenter ? 1.14 : 0.92) * (1 + energy * 0.16);
      const rot = style === 'strings'
        ? pulse * 0.24
        : style === 'brass'
          ? (t >= 0 ? -0.15 : 0.15) - energy * 0.18
          : style === 'woodwinds'
            ? pulse * 0.16 + (t < 0 ? -0.22 : 0.22)
            : pulse * 0.1;
      const alpha = 0.62 + energy * 0.38;

      if (energy > 0.24) {
        ART.draw(ctx, style === 'woodwinds' ? 'star' : 'flare', mx, my + lift - 10, sz * 1.25, sz * 1.25, {
          rot: beatPhase * 1.6 + i,
          alpha: energy * 0.58,
          additive: true,
        });
      }
      ART.draw(ctx, spriteKey, mx, my + lift, sz, sz, {
        rot,
        flipX: (style === 'brass' || style === 'woodwinds') && t < 0,
        alpha,
      });

      if (style === 'timpani' && energy > 0.15) {
        ctx.strokeStyle = `rgba(248, 113, 113, ${energy * 0.85})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(mx, my + 8, 16 + (1 - energy) * 24, 9 + (1 - energy) * 13, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else {
    // Procedural fallback while sprites load
    const musicians = style === 'timpani' ? 2 : style === 'brass' ? 4 : 5;
    for (let i = 0; i < musicians; i++) {
      const t = musicians === 1 ? 0 : (i / (musicians - 1) - 0.5) * 1.45;
      const mx = t * rx * 0.9;
      const my = Math.abs(t) * ry * 0.25 - 6;
      const pulse = Math.sin(beatPhase * Math.PI * 2 + i * 0.6) * energy;

      ctx.fillStyle = `rgba(255, 240, 210, ${0.42 + energy * 0.55})`;
      ctx.beginPath();
      ctx.arc(mx, my - 10, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(mx - 5, my - 4, 10, 12, 4);
      ctx.fill();

      if (style === 'strings') {
        ctx.strokeStyle = `rgba(253, 224, 71, ${0.45 + energy * 0.55})`;
        ctx.lineWidth = 2;
        const bow = pulse * 10;
        ctx.beginPath();
        ctx.moveTo(mx - 8 + bow, my - 4);
        ctx.lineTo(mx + 10 + bow, my - 12);
        ctx.stroke();
      } else if (style === 'brass') {
        if (energy > 0.22) {
          ctx.strokeStyle = `rgba(251, 191, 36, ${energy * 0.8})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(mx + 6, my - 14, 5 + energy * 10, -0.7, 0.7);
          ctx.stroke();
        }
      } else if (style === 'woodwinds') {
        if (energy > 0.2) {
          ctx.fillStyle = `rgba(110, 231, 183, ${energy * 0.85})`;
          ctx.beginPath();
          ctx.arc(mx, my - 22 - Math.abs(pulse) * 8, 2.5 + energy * 2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (style === 'timpani') {
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.ellipse(mx, my + 8, 15, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  // Section badge
  ctx.font = '800 12px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = energy > 0.25 ? '#fffbeb' : '#d6b888';
  ctx.fillText(`${icon} ${title}`, 0, ry + 16);

  ctx.restore();
}

function drawConductingPatternGuide(beatPos, timeSig) {
  const lay = getPatternLayout();
  const nodes = getPatternNodes(timeSig);
  const { cx, cy, rx, ry } = lay;

  ctx.save();
  // Translucent dotted calligraphy path connecting pattern beats
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.28)';
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  for (let s = 0; s <= 120; s++) {
    const pt = samplePatternCurve(timeSig, (s / 120) * timeSig);
    const px = cx + pt.x * rx;
    const py = cy + pt.y * ry;
    if (s === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Beat target nodes (1, 2, 3, [4])
  const currentBeatIdx = ((Math.floor(Math.max(0, beatPos)) % timeSig) + timeSig) % timeSig;
  nodes.forEach((node, idx) => {
    const nx = cx + node.x * rx;
    const ny = cy + node.y * ry;
    const isActive = idx === currentBeatIdx;
    const r = isActive ? 20 + state.beatFlash * 7 : 15;

    if (isActive) {
      const glowSz = 96 + state.beatFlash * 62 + (node.beatNum === 1 ? 26 : 0);
      const drewFlare = ART.draw(ctx, 'flare', nx, ny, glowSz, glowSz, {
        alpha: 0.45 + state.beatFlash * 0.5,
        additive: true,
      });
      ART.draw(ctx, 'star', nx, ny, glowSz * 0.62, glowSz * 0.62, {
        rot: beatPos * 1.5,
        alpha: 0.42 + state.beatFlash * 0.55,
        additive: true,
      });
      if (!drewFlare) {
        const g = ctx.createRadialGradient(nx, ny, 2, nx, ny, 44);
        g.addColorStop(0, 'rgba(253, 224, 71, 0.65)');
        g.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(nx, ny, 44, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = isActive ? '#fbbf24' : 'rgba(34, 18, 16, 0.85)';
    ctx.strokeStyle = isActive ? '#fffbeb' : 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = isActive ? 3 : 2;
    ctx.beginPath();
    ctx.arc(nx, ny, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isActive ? '#240e06' : '#fde68a';
    ctx.font = '900 15px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(node.beatNum), nx, ny);

    ctx.fillStyle = 'rgba(254, 243, 199, 0.72)';
    ctx.font = '700 11px -apple-system, sans-serif';
    ctx.fillText(node.label, nx, ny + r + 13);
  });

  // Moving Golden Guide Orb synchronized with orchestra beat
  if (state.mode === 'playing') {
    const gPt = samplePatternCurve(timeSig, Math.max(0, beatPos));
    const gx = cx + gPt.x * rx;
    const gy = cy + gPt.y * ry;
    ART.draw(ctx, 'flare', gx, gy, 52, 52, { alpha: 0.72, additive: true });
    if (!ART.draw(ctx, 'star', gx, gy, 32, 32, { rot: beatPos * 3.2, alpha: 0.92, additive: true })) {
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(gx, gy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  ctx.restore();
}

let lastMs = performance.now();

function loop(nowMs) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (nowMs - lastMs) / 1000);
  lastMs = nowMs;

  syncMute();

  // Keyboard Shift swells expression toward ff; gentle relaxation toward score baseline if idle
  if (state.mode === 'playing' && state.piece) {
    if (state.shiftHeld) {
      state.targetExpr = Math.min(1.0, state.targetExpr + dt * 1.1);
    } else if (!state.hasMouseControl && nowMs - state.lastConductMs > 1200) {
      state.targetExpr += (0.48 - state.targetExpr) * dt * 0.6;
    }

    // Gentle tempo relaxation if user pauses conducting for > 2.4s
    const idleSec = (nowMs - state.lastConductMs) / 1000;
    const effectiveBpm = idleSec > 2.4
      ? Math.max(MIN_BPM, state.targetBpm * Math.max(0.75, 1 - (idleSec - 2.4) * 0.08))
      : state.targetBpm;

    engine.step(effectiveBpm, state.targetExpr, dt);

    // Update HUD smoothly
    const curBeat = Math.max(0, engine.beatPos);
    const phrase = getCurrentPhrase(curBeat);
    const dynObj = expressionToDynamic(engine.expression);
    const measureNum = Math.floor(curBeat / state.piece.timeSig) + 1;
    const beatInBar = Math.floor(curBeat % state.piece.timeSig) + 1;
    const avgSync = Math.round((state.syncSamples ? state.syncSum / state.syncSamples : 0.85) * 100);

    hudBpm.textContent = String(Math.round(engine.currentBpm));
    hudTempoWord.textContent = bpmToItalianTempo(engine.currentBpm);
    hudScore.textContent = `${state.score.toLocaleString()} pts`;
    hudRank.textContent = getLiveRank();
    hudSyncPct.textContent = `${avgSync}%`;
    hudSyncFill.style.width = `${avgSync}%`;

    hudCurDyn.textContent = dynObj.key;
    hudDynFill.style.width = `${Math.round(engine.expression * 100)}%`;
    hudMeasure.textContent = `第 ${measureNum} 小节 · 拍 ${beatInBar}/${state.piece.timeSig}`;
    if (phrase) {
      hudPhraseLabel.textContent = phrase.label;
      hudTargetDyn.textContent = phrase.targetDyn;
      hudDynTargetMark.style.left = `${Math.round(phrase.targetLevel * 100)}%`;
    }
    dynScaleEls.forEach((el) => el.classList.toggle('active', el.dataset.dyn === dynObj.key));

    // Finish when entire score completes
    if (engine.beatPos >= state.piece.totalBeats + 1.2) {
      finishPiece();
    }
  }

  state.beatFlash = Math.max(0, state.beatFlash - dt * 3.8);
  state.beatBurstAlpha = Math.max(0, state.beatBurstAlpha - dt * 1.6);

  const w = state.width;
  const h = state.height;
  const expr = state.mode === 'playing' ? engine.expression : 0.55;
  const beatPhase = state.mode === 'playing' ? Math.max(0, engine.beatPos) : nowMs / 550;

  // 1. Gilded Symphony Concert Hall Stage Backdrop (procedural fallback while loading)
  if (!ART.drawBackdrop(ctx, 'bg', w, h, { tint: 'rgba(14, 10, 8, 0.56)' })) {
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.22, 40, w * 0.5, h * 0.55, Math.max(w, h) * 0.8);
    bg.addColorStop(0, `rgba(92, 48, 22, ${0.75 + expr * 0.25})`);
    bg.addColorStop(0.5, '#221016');
    bg.addColorStop(1, '#0d070b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Golden organ pipes / concert hall arches fallback
    ctx.save();
    ctx.strokeStyle = `rgba(245, 158, 11, ${0.12 + expr * 0.16})`;
    ctx.lineWidth = 2;
    const pipeCount = 19;
    for (let i = 0; i < pipeCount; i++) {
      const t = (i / (pipeCount - 1)) - 0.5;
      const px = w * 0.5 + t * Math.min(680, w * 0.65);
      const ph = 110 + (1 - Math.abs(t) * 1.4) * 95;
      ctx.beginPath();
      ctx.moveTo(px, 60);
      ctx.lineTo(px, 60 + ph);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Dynamic Overhead Stage Spotlights swelling with orchestral expression!
  ctx.save();
  const beamAlpha = 0.05 + expr * 0.14;
  [-0.28, 0, 0.28].forEach((off) => {
    const grad = ctx.createLinearGradient(w * (0.5 + off), 54, w * (0.5 + off * 1.3), h * 0.72);
    grad.addColorStop(0, `rgba(253, 224, 71, ${beamAlpha})`);
    grad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(w * (0.5 + off) - 24, 54);
    ctx.lineTo(w * (0.5 + off) + 24, 54);
    ctx.lineTo(w * (0.5 + off * 1.45) + 170, h * 0.75);
    ctx.lineTo(w * (0.5 + off * 1.45) - 170, h * 0.75);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();

  // Wooden curved stage floor
  ctx.save();
  const stageGrad = ctx.createRadialGradient(w * 0.5, h * 0.52, 40, w * 0.5, h * 0.55, w * 0.62);
  stageGrad.addColorStop(0, 'rgba(84, 44, 24, 0.58)');
  stageGrad.addColorStop(1, 'rgba(24, 12, 12, 0.92)');
  ctx.fillStyle = stageGrad;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.50, w * 0.48, h * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // 2. Animated Orchestra Sections (Strings, Woodwinds, Brass, Timpani)
  const en = engine.sectionEnergy;
  drawOrchestraSection(w * 0.26, h * 0.46, Math.min(115, w * 0.13), 42, '弦乐组 STRINGS', '🎻', en.strings, 'rgba(251, 191, 36, 1)', beatPhase, 'strings');
  drawOrchestraSection(w * 0.50, h * 0.36, Math.min(100, w * 0.11), 36, '木管组 WOODWINDS', '🪈', en.woodwinds, 'rgba(52, 245, 168, 1)', beatPhase, 'woodwinds');
  drawOrchestraSection(w * 0.74, h * 0.45, Math.min(115, w * 0.13), 42, '铜管组 BRASS', '🎺', en.brass, 'rgba(251, 146, 60, 1)', beatPhase, 'brass');
  drawOrchestraSection(w * 0.50, h * 0.22, Math.min(92, w * 0.10), 30, '定音鼓 TIMPANI', '🥁', en.timpani, 'rgba(248, 113, 113, 1)', beatPhase, 'timpani');

  // 3. Floating Beat-Pattern Guide (3/4 Triangle or 4/4 Cross)
  const activeTimeSig = state.piece ? state.piece.timeSig : SYMPHONY_PIECES[state.selectedIdx].timeSig;
  drawConductingPatternGuide(beatPhase, activeTimeSig);

  // 4. Glowing Golden Baton Ribbon Trail
  const lay = getPatternLayout();
  const bx = lay.cx + state.batonX * lay.rx;
  const by = lay.cy + state.batonY * lay.ry;
  state.trail.push({ x: bx, y: by, expr, age: 0 });
  if (state.trail.length > 34) state.trail.shift();

  for (const pt of state.trail) pt.age += dt;
  if (state.trail.length >= 2) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < state.trail.length; i++) {
      const p0 = state.trail[i - 1];
      const p1 = state.trail[i];
      const t = i / state.trail.length;
      const width = (2 + p1.expr * 10) * t;
      ctx.strokeStyle = `rgba(253, 224, 71, ${t * (0.28 + p1.expr * 0.68)})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      // White-hot inner ribbon core
      ctx.strokeStyle = `rgba(255, 255, 240, ${t * 0.7})`;
      ctx.lineWidth = Math.max(1, width * 0.35);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Baton stick & glowing additive stardust tip
  ctx.save();
  const handleX = lay.cx + state.batonX * lay.rx * 0.45;
  const handleY = h + 18;
  ctx.strokeStyle = 'rgba(255, 248, 225, 0.85)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(handleX, handleY);
  ctx.lineTo(bx, by);
  ctx.stroke();

  const tipGlowSz = 56 + expr * 46 + state.beatFlash * 42;
  const drewTipFlare = ART.draw(ctx, 'flare', bx, by, tipGlowSz, tipGlowSz, {
    alpha: 0.72 + state.beatFlash * 0.28,
    additive: true,
  });
  ART.draw(ctx, 'star', bx, by, tipGlowSz * 0.55, tipGlowSz * 0.55, {
    rot: nowMs * 0.0025,
    alpha: 0.85,
    additive: true,
  });
  if (!drewTipFlare) {
    ctx.shadowColor = '#fbbf24';
    ctx.shadowBlur = 18 + expr * 18;
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(bx, by, 5.5 + expr * 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 5. Golden Stardust Sparks (additive star & flare textures with procedural fallback)
  for (let i = state.sparks.length - 1; i >= 0; i--) {
    const s = state.sparks[i];
    s.life -= dt;
    if (s.life <= 0) { state.sparks.splice(i, 1); continue; }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vy += 120 * dt;
    s.rot = (s.rot || 0) + (s.vrot || 0) * dt;
    const a = Math.max(0, s.life / s.maxLife);
    const sz = s.size * 7.8;
    if (!ART.draw(ctx, s.tex || 'star', s.x, s.y, sz, sz, { rot: s.rot, alpha: a, additive: true })) {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Floating Beat Sync Callout & Idle Hint
  if (state.beatBurstAlpha > 0.02) {
    ctx.save();
    ctx.globalAlpha = state.beatBurstAlpha;
    ctx.font = '800 20px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fef08a';
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 14;
    ctx.fillText(state.beatBurstText, lay.cx, lay.cy - lay.ry - 26 - (1 - state.beatBurstAlpha) * 14);
    ctx.restore();
  }

  if (state.mode === 'playing' && (nowMs - state.lastConductMs) > 2200) {
    ctx.save();
    ctx.font = '700 15px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(253, 230, 138, 0.86)';
    ctx.fillText('✨ 挥动指挥棒（或画弧移动鼠标 / 按空格）引导乐团速度！', w * 0.5, h - 54);
    ctx.restore();
  }

  // Subtle score progress bar at bottom edge
  if (state.mode === 'playing' && state.piece) {
    const pct = Math.max(0, Math.min(1, engine.beatPos / state.piece.totalBeats));
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, h - 5, w, 5);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, h - 5, w * pct, 5);
  }
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
renderPieceList();
requestAnimationFrame(loop);
