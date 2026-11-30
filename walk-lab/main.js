import { VoiceStickGameShell } from '../shared/game-shell.js';
import { WalkWaveClassifier, SyntheticWalkWaveIMU } from '../shared/walk-wave-classifier.js';

const $ = (id) => document.getElementById(id);

const sourceBadge = $('source-badge');
const verdictStateEl = $('verdict-state');
const verdictEnEl = $('verdict-en');
const verdictConfEl = $('verdict-conf');
const btnResetStats = $('btn-reset-stats');
const simBtnRow = $('sim-btn-row');
const simRollInput = $('sim-roll');
const simRollVal = $('sim-roll-val');
const simPitchInput = $('sim-pitch');
const simPitchVal = $('sim-pitch-val');

const scopeAccelCanvas = $('scope-accel');
const scopeGyroCanvas = $('scope-gyro');
const avatarCanvas = $('avatar-canvas');
const harmonicPill = $('harmonic-pill');
const hpBadge = $('hp-badge');
const hpFreqs = $('hp-freqs');
const avatarPosePill = $('avatar-pose-pill');
const hzReadout = $('hz-readout');

const featGvar = $('feat-gvar');
const gvarFill = $('gvar-fill');
const featAutocorr = $('feat-autocorr');
const barAutocorr = $('bar-autocorr');
const featRatio = $('feat-ratio');
const featRatioSub = $('feat-ratio-sub');
const featJerk = $('feat-jerk');
const featSpm = $('feat-spm');
const featIntensity = $('feat-intensity');
const cntSteps = $('cnt-steps');
const cntSwings = $('cnt-swings');
const cntFalse = $('cnt-false');

const btnRunBenchmark = $('btn-run-benchmark');
const benchProgressWrap = $('bench-progress-wrap');
const benchProgressFill = $('bench-progress-fill');
const benchAccEl = $('bench-acc');
const benchFpEl = $('bench-fp');
const benchTimeEl = $('bench-time');
const benchmarkTbody = $('benchmark-tbody');

// ==================== CORE CLASSIFIER & TELEMETRY STATE ====================

const classifier = new WalkWaveClassifier();
const SCOPE_CAPACITY = 300; // 3.0 seconds @ 100 Hz

const lab = {
  source: 'sim', // 'sim' | 'live'
  simMode: 'walk_arm_swing',
  simRunning: true,
  hasRealHardware: false,
  lastSimDeviceMs: 0,
  lastSampleMs: 0,
  sampleCountSec: 0,
  hzAt: performance.now(),
  hz: 100,
  latest: null,
  falseTriggerCount: 0,
  ring: [], // { aVert, aVertStep, gMag, gRms, jerk, step, split, swing, lock }
  // Avatar animation state
  stridePhase: 0,
  wavePhase: 0,
  swingAnim: 0,
  swingDir: 1, // +1 forehand, -1 backhand
  splitHopAnim: 0,
  dustParticles: [],
  slashArc: [],
  lastDomUpdateMs: 0,
};

function resetLabSession(keepSim = true) {
  classifier.reset();
  lab.ring = [];
  lab.falseTriggerCount = 0;
  lab.latest = null;
  lab.lastSimDeviceMs = 0;
  if (!keepSim && lab.simRunning) {
    simImu.stop();
    lab.simRunning = false;
  }
  updateDashboardDOM(performance.now(), true);
}

// ==================== VOICE STICK GAME SHELL (REAL HARDWARE + 3-DOF CALIBRATION) ====================

const shell = new VoiceStickGameShell({
  title: '走动 vs 挥手 100Hz 分类实验室',
  subtitle: 'WALK / WAVE DSP LAB',
  roles: ['racket'],
  accent: '#34f5a8',
  controlsHint: 'R / 🎯 校准任意握姿 · 支持真实 100Hz StickS3 与内置仿真信号实时对比 · 点击底部一键基准跑分',
  onSample(sample) {
    // Auto-switch from synthetic demo to real StickS3 seamlessly on first live packet!
    if (!lab.hasRealHardware) {
      lab.hasRealHardware = true;
      if (lab.source === 'sim') {
        switchToLiveMode();
      }
    }
    if (lab.source !== 'live') return;
    ingestSample(sample, false);
  },
  onButton({ button, action }) {
    if (action !== 'down') return;
    if (button === 'primary') {
      classifier.calibrateGrip?.();
    } else if (button === 'secondary') {
      resetLabSession(true);
    }
  },
  onCalibrated() {
    classifier.calibrateGrip?.();
  },
  onRecenter() {
    classifier.calibrateGrip?.();
  },
});

// ==================== BUILT-IN 100Hz SYNTHETIC IMU ====================

const simImu = new SyntheticWalkWaveIMU((sample) => {
  if (lab.source !== 'sim') return;
  const devMs = Math.max(lab.lastSimDeviceMs + 10, sample.deviceMs);
  lab.lastSimDeviceMs = devMs;
  ingestSample({ ...sample, deviceMs: devMs }, true);
});

function switchToLiveMode() {
  simImu.stop();
  lab.simRunning = false;
  lab.source = 'live';
  lab.simMode = 'live';
  classifier.prevDeviceMs = null;
  classifier.reset();
  lab.ring = [];
  lab.falseTriggerCount = 0;
  highlightSimButton('live');
  updateSourceBadge();
}

function startSimMode(mode) {
  if (lab.source !== 'sim') {
    lab.source = 'sim';
    classifier.prevDeviceMs = null;
    classifier.reset();
    lab.ring = [];
    lab.falseTriggerCount = 0;
  }
  lab.simMode = mode;
  simImu.setMode(mode);
  simImu.setTilt(parseFloat(simRollInput.value) || 0, parseFloat(simPitchInput.value) || 0);
  if (!lab.simRunning) {
    lab.lastSimDeviceMs = 0;
    simImu.start();
    lab.simRunning = true;
  }
  highlightSimButton(mode);
  updateSourceBadge();
}

function highlightSimButton(mode) {
  simBtnRow.querySelectorAll('.sim-btn').forEach((btn) => {
    const m = btn.dataset.sim;
    const isOneShot = m === 'split_step' || m === 'forehand' || m === 'backhand';
    btn.classList.toggle('active', !isOneShot && m === mode);
  });
}

function updateSourceBadge() {
  if (lab.source === 'live') {
    sourceBadge.textContent = lab.hasRealHardware ? `● 真实 StickS3 · ${lab.hz}Hz` : '○ 等待真实 StickS3 连接…';
    sourceBadge.className = `source-badge${lab.hasRealHardware ? ' live' : ''}`;
  } else {
    sourceBadge.textContent = `● 仿真 100Hz (${lab.simMode})`;
    sourceBadge.className = 'source-badge';
  }
}

// ==================== SAMPLE INGESTION & FALSE-TRIGGER MONITOR ====================

function ingestSample(sample, isSim) {
  const now = performance.now();
  lab.lastSampleMs = now;
  lab.sampleCountSec++;
  if (now - lab.hzAt >= 1000) {
    lab.hz = Math.round((lab.sampleCountSec * 1000) / (now - lab.hzAt));
    lab.sampleCountSec = 0;
    lab.hzAt = now;
    if (hzReadout) hzReadout.textContent = `${lab.hz} Hz`;
    updateSourceBadge();
  }

  const wf = classifier.push(sample);
  if (!wf) return;
  lab.latest = wf;

  // Track false triggers cleanly in synthetic ground-truth modes:
  // - Any swingEvent during pure idle / walk_hold / walk_arm_swing / jog = false swing!
  // - Any stepEvent during pure idle / wave = false step!
  if (isSim && !simImu.oneShot) {
    const pureWalkOrIdle =
      lab.simMode === 'idle' ||
      lab.simMode === 'walk_hold' ||
      lab.simMode === 'walk_arm_swing' ||
      lab.simMode === 'jog';
    if (pureWalkOrIdle && wf.swingEvent) {
      lab.falseTriggerCount++;
    }
    if ((lab.simMode === 'idle' || lab.simMode === 'wave') && wf.stepEvent) {
      lab.falseTriggerCount++;
    }
  }

  // Trigger avatar & audio micro-feedback on events
  if (wf.swingEvent) {
    lab.swingAnim = 1.0;
    lab.swingDir = wf.swingEvent.direction === 'backhand' ? -1 : 1;
    lab.slashArc = [];
    shell.sfx.whoosh(lab.swingDir > 0 ? 1.15 : 0.92);
  }
  if (wf.splitStepEvent) {
    lab.splitHopAnim = 1.0;
    spawnAvatarDust(8, '#ffd54f');
    shell.sfx.chime(6);
  } else if (wf.stepEvent && wf.isWalking) {
    spawnAvatarDust(3, '#a7f3d0');
  }

  lab.ring.push({
    aVert: wf.aVert,
    aVertStep: wf.aVertStep,
    gMag: wf.gMag,
    gRms: wf.gRms,
    jerk: wf.isolatedHeelJerk,
    step: Boolean(wf.stepEvent),
    split: Boolean(wf.splitStepEvent),
    swing: Boolean(wf.swingEvent),
    lock: Boolean(wf.harmonicLock2to1),
  });
  if (lab.ring.length > SCOPE_CAPACITY) {
    lab.ring.shift();
  }
}

function spawnAvatarDust(count = 4, color = '#a7f3d0') {
  for (let i = 0; i < count; i++) {
    lab.dustParticles.push({
      x: (Math.random() - 0.5) * 34,
      y: 0,
      vx: (Math.random() - 0.5) * 70,
      vy: -25 - Math.random() * 45,
      r: 2.5 + Math.random() * 3.5,
      life: 0.45 + Math.random() * 0.25,
      age: 0,
      color,
    });
  }
}

// ==================== FEATURE DASHBOARD DOM UPDATE ====================

function updateDashboardDOM(now, force = false) {
  if (!force && now - lab.lastDomUpdateMs < 55) return;
  lab.lastDomUpdateMs = now;

  const wf = lab.latest;
  const fresh = wf && (now - lab.lastSampleMs < 750);

  if (!fresh) {
    verdictStateEl.textContent = lab.source === 'live' ? '等待真机数据…' : '静立待命';
    verdictStateEl.className = 'verdict-state';
    verdictEnEl.textContent = 'IDLE';
    verdictConfEl.textContent = '--';
    return;
  }

  verdictStateEl.textContent = wf.stateZh;
  verdictStateEl.className = 'verdict-state ' + (
    wf.state === 'swing' || wf.state === 'walk_and_swing' ? 'swing' :
    wf.state === 'waving' ? 'waving' :
    wf.state === 'running' ? 'running' :
    wf.isWalking ? 'walking' : ''
  );
  verdictEnEl.textContent = wf.state.toUpperCase();
  verdictConfEl.textContent = `${Math.round(wf.confidence * 100)}%`;

  // Harmonic lock header badge
  harmonicPill.classList.toggle('locked', wf.harmonicLock2to1);
  hpBadge.textContent = wf.harmonicLock2to1 ? '2:1 LOCK: ACTIVE ✓' : '2:1 LOCK: OFF';
  hpFreqs.textContent = `f_step ${wf.fStepHz.toFixed(2)}Hz / f_gyro ${wf.fGyroHz.toFixed(2)}Hz`;

  // Avatar pose readout
  avatarPosePill.textContent = `Roll ${wf.roll >= 0 ? '+' : ''}${wf.roll.toFixed(2)} · Pitch ${wf.pitch >= 0 ? '+' : ''}${wf.pitch.toFixed(2)}`;

  // GVAR gauge (0..2400 scale, threshold @ 820 = 34.2%)
  featGvar.textContent = String(wf.gvar);
  const isWaveGvar = wf.gvar >= 820 && !wf.harmonicLock2to1;
  featGvar.classList.toggle('wave', isWaveGvar);
  gvarFill.classList.toggle('wave', isWaveGvar);
  gvarFill.style.width = `${Math.min(100, (wf.gvar / 2400) * 100).toFixed(1)}%`;

  // Feature cards
  featAutocorr.textContent = wf.stepAutocorr.toFixed(2);
  barAutocorr.style.width = `${Math.min(100, wf.stepAutocorr * 100).toFixed(0)}%`;

  const ratio = wf.fGyroHz > 0.35 ? wf.fStepHz / wf.fGyroHz : 0;
  featRatio.textContent = ratio > 0 ? `${ratio.toFixed(2)} : 1` : '--';
  featRatio.className = `m-val${wf.harmonicLock2to1 ? ' lock' : ''}`;
  featRatioSub.textContent = wf.harmonicLock2to1
    ? `✓ 步态/摆臂 2:1 锁相 (${wf.fStepHz.toFixed(2)} / ${wf.fGyroHz.toFixed(2)}Hz)`
    : `f_step ${wf.fStepHz.toFixed(2)}Hz · f_gyro ${wf.fGyroHz.toFixed(2)}Hz`;

  featJerk.textContent = `${wf.heelJerkPeak.toFixed(1)} g/s`;
  featJerk.className = `m-val${wf.heelJerkPeak >= 8 ? ' hot' : ''}`;

  featSpm.textContent = `${wf.walkCadenceSpm} SPM`;
  featIntensity.textContent = `步态强度 ${Math.round(wf.walkIntensity * 100)}%`;

  cntSteps.textContent = String(wf.totalSteps);
  cntSwings.textContent = String(wf.totalSwings);
  cntFalse.textContent = String(lab.falseTriggerCount);
}

// ==================== DUAL 60FPS HIDPI OSCILLOSCOPES ====================

function fitHiDPI(canvas) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, W: rect.width, H: rect.height };
}

function renderAccelScope() {
  const env = fitHiDPI(scopeAccelCanvas);
  if (!env) return;
  const { ctx, W, H } = env;
  const padL = 44;
  const plotW = W - padL - 10;
  const midY = H * 0.5;
  const gScale = (H * 0.41) / 1.2; // ±1.2 g range

  ctx.fillStyle = '#050d17';
  ctx.fillRect(0, 0, W, H);

  // Horizontal grid + Y labels
  ctx.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const gVal of [1.0, 0.5, 0, -0.5, -1.0]) {
    const y = midY - gVal * gScale;
    ctx.strokeStyle = gVal === 0 ? 'rgba(255, 255, 255, 0.2)' : 'rgba(148, 197, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y); ctx.lineTo(W - 8, y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(165, 196, 224, 0.72)';
    ctx.fillText(`${gVal > 0 ? '+' : ''}${gVal.toFixed(1)}g`, padL - 6, y);
  }

  // Step peak threshold dashed line (+0.13 g)
  const thY = midY - 0.13 * gScale;
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.beginPath();
  ctx.moveTo(padL, thY); ctx.lineTo(W - 8, thY);
  ctx.stroke();
  ctx.restore();

  // Vertical 0.5s grid
  ctx.strokeStyle = 'rgba(148, 197, 255, 0.08)';
  for (let i = 0; i <= 6; i++) {
    const x = padL + (plotW * i) / 6;
    ctx.beginPath();
    ctx.moveTo(x, 8); ctx.lineTo(x, H - 18);
    ctx.stroke();
    ctx.fillStyle = 'rgba(148, 178, 204, 0.55)';
    ctx.textAlign = 'center';
    ctx.fillText(`${(-3 + i * 0.5).toFixed(1)}s`, x, H - 9);
  }

  const buf = lab.ring;
  const n = buf.length;
  if (n < 2) return;
  const stepX = plotW / (SCOPE_CAPACITY - 1);
  const startX = padL + plotW - (n - 1) * stepX;

  // Event markers (steps, split-steps, heel-strike jerks)
  for (let i = 0; i < n; i++) {
    const s = buf[i];
    const x = startX + i * stepX;
    if (s.split) {
      ctx.fillStyle = 'rgba(255, 213, 79, 0.22)';
      ctx.fillRect(x - 4, 6, 8, H - 24);
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 6); ctx.lineTo(x, H - 18);
      ctx.stroke();
      ctx.fillStyle = '#ffe88a';
      ctx.textAlign = 'center';
      ctx.fillText('SPLIT', x, 14);
    } else if (s.step) {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, 12); ctx.lineTo(x, H - 18);
      ctx.stroke();
      const yPeak = Math.max(10, Math.min(H - 22, midY - s.aVertStep * gScale));
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(x, yPeak, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (s.jerk >= 9.0) {
      const yJ = Math.max(12, Math.min(H - 24, midY - s.aVert * gScale));
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.moveTo(x, yJ - 6);
      ctx.lineTo(x - 3.5, yJ);
      ctx.lineTo(x + 3.5, yJ);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Raw World aVert trace (emerald)
  ctx.strokeStyle = 'rgba(52, 245, 168, 0.58)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = startX + i * stepX;
    const y = Math.max(8, Math.min(H - 20, midY - buf[i].aVert * gScale));
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // 1.2–3.5 Hz Step Bandpass trace (bright cyan glow)
  ctx.strokeStyle = '#38e8ff';
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = startX + i * stepX;
    const y = Math.max(8, Math.min(H - 20, midY - buf[i].aVertStep * gScale));
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function renderGyroScope() {
  const env = fitHiDPI(scopeGyroCanvas);
  if (!env) return;
  const { ctx, W, H } = env;
  const padL = 48;
  const plotW = W - padL - 10;
  const topY = 12;
  const botY = H - 20;
  const plotH = botY - topY;
  const maxDps = 1000;

  ctx.fillStyle = '#050d17';
  ctx.fillRect(0, 0, W, H);

  // Horizontal grid + Y labels
  ctx.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const v of [1000, 750, 500, 250, 0]) {
    const y = botY - (v / maxDps) * plotH;
    ctx.strokeStyle = v === 0 ? 'rgba(255, 255, 255, 0.2)' : 'rgba(148, 197, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y); ctx.lineTo(W - 8, y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(165, 196, 224, 0.72)';
    ctx.fillText(`${v}`, padL - 6, y);
  }

  // Swing threshold line (380 dps) + Wave RMS threshold line (165 dps)
  const swingY = botY - (380 / maxDps) * plotH;
  const waveY = botY - (165 / maxDps) * plotH;
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = 'rgba(255, 90, 95, 0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(padL, swingY); ctx.lineTo(W - 8, swingY);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.55)';
  ctx.beginPath();
  ctx.moveTo(padL, waveY); ctx.lineTo(W - 8, waveY);
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ff8a8e';
  ctx.fillText('SWING THRESH 380°/s', padL + 6, swingY - 8);
  ctx.fillStyle = '#d8b4fe';
  ctx.fillText('WAVE RMS 165°/s', padL + 6, waveY - 8);

  const buf = lab.ring;
  const n = buf.length;
  if (n < 2) return;
  const stepX = plotW / (SCOPE_CAPACITY - 1);
  const startX = padL + plotW - (n - 1) * stepX;

  // Shade 2:1 Harmonic Lock spans in subtle emerald band + Swing flashes in red
  for (let i = 0; i < n; i++) {
    const s = buf[i];
    const x = startX + i * stepX;
    if (s.lock) {
      ctx.fillStyle = 'rgba(52, 245, 168, 0.08)';
      ctx.fillRect(x, topY, stepX + 0.6, plotH);
    }
    if (s.swing) {
      ctx.fillStyle = 'rgba(255, 82, 82, 0.30)';
      ctx.fillRect(x - 4, topY, 8, plotH);
      ctx.strokeStyle = '#ff5a5f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, topY); ctx.lineTo(x, botY);
      ctx.stroke();
      ctx.fillStyle = '#fecaca';
      ctx.textAlign = 'center';
      ctx.fillText('SWING!', x, topY + 10);
    }
  }

  // Gyro RMS envelope (purple)
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.8)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = startX + i * stepX;
    const y = botY - Math.min(1, buf[i].gRms / maxDps) * plotH;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Instantaneous |ω| trace (electric cyan)
  ctx.strokeStyle = '#38e8ff';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = startX + i * stepX;
    const y = botY - Math.min(1, buf[i].gMag / maxDps) * plotH;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

// ==================== LIVE INTERACTIVE ANIMATED RUNNER / STICK-FIGURE AVATAR ====================

function renderAvatar(dt, now) {
  const env = fitHiDPI(avatarCanvas);
  if (!env) return;
  const { ctx, W, H } = env;
  const wf = lab.latest;
  const fresh = wf && (now - lab.lastSampleMs < 750);

  const state = fresh ? wf.state : 'idle';
  const isWalking = fresh && wf.isWalking;
  const isRunning = state === 'running' || (state === 'walk_and_swing' && wf.walkCadenceSpm >= 140);
  const isWaving = state === 'waving';
  const lock2to1 = fresh && wf.harmonicLock2to1;
  const spm = fresh ? wf.walkCadenceSpm : 0;
  const intensity = fresh ? wf.walkIntensity : 0;
  const roll = fresh ? wf.roll : 0;
  const pitch = fresh ? wf.pitch : 0;

  // Advance physical gait / wave / swing timers
  if (isWalking) {
    const freqHz = Math.max(1.4, (spm || 115) / 60);
    // Stride phase completes 1 full L+R cycle per 2 steps => angular rate = PI * freqHz
    lab.stridePhase += dt * Math.PI * freqHz;
  } else {
    // Relax legs gracefully toward standing
    lab.stridePhase += dt * 0.4;
  }
  if (isWaving) {
    lab.wavePhase += dt * 19.5;
  }
  if (lab.swingAnim > 0) {
    lab.swingAnim = Math.max(0, lab.swingAnim - dt * 2.5);
  }
  if (lab.splitHopAnim > 0) {
    lab.splitHopAnim = Math.max(0, lab.splitHopAnim - dt * 2.6);
  }

  ctx.clearRect(0, 0, W, H);

  const groundY = H * 0.83;
  const cx = W * 0.5 + roll * 34;

  // Perspective glowing lab floor grid
  ctx.strokeStyle = 'rgba(56, 232, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(14, groundY); ctx.lineTo(W - 14, groundY);
  ctx.stroke();

  // Scrolling ground speed ticks when walking/running!
  const scrollOffset = isWalking ? (lab.stridePhase * 28) % 44 : 0;
  ctx.strokeStyle = isRunning ? 'rgba(251, 191, 36, 0.35)' : 'rgba(52, 245, 168, 0.22)';
  for (let gx = -44; gx < W + 44; gx += 44) {
    const x0 = gx - scrollOffset;
    ctx.beginPath();
    ctx.moveTo(x0, groundY + 4);
    ctx.lineTo(x0 - 16, groundY + 26);
    ctx.stroke();
  }

  // Split-step golden shockwave ring on floor
  if (lab.splitHopAnim > 0) {
    const u = 1 - lab.splitHopAnim;
    const rx = 24 + u * 86;
    const ry = 8 + u * 22;
    ctx.strokeStyle = `rgba(255, 213, 79, ${(1 - u) * 0.92})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, groundY + 2, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Update & draw dust particles
  for (let i = lab.dustParticles.length - 1; i >= 0; i--) {
    const p = lab.dustParticles[i];
    p.age += dt;
    if (p.age >= p.life) {
      lab.dustParticles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 110 * dt;
    const alpha = 1 - p.age / p.life;
    ctx.fillStyle = p.color;
    ctx.globalAlpha = alpha * 0.72;
    ctx.beginPath();
    ctx.arc(cx + p.x, groundY + p.y, p.r * (0.7 + (1 - alpha) * 0.8), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Compute articulated skeleton joints
  const hopLift = lab.splitHopAnim > 0 ? Math.sin(lab.splitHopAnim * Math.PI) * 30 : 0;
  const walkBounce = isWalking ? Math.abs(Math.sin(lab.stridePhase)) * (isRunning ? 13 : 7) : Math.sin(now * 0.004) * 2;
  const hipY = groundY - 68 - hopLift - walkBounce;
  const leanX = roll * 18 + (isRunning ? 12 : isWalking ? 6 : 0) + pitch * 12;

  const hip = { x: cx, y: hipY };
  const shoulder = { x: cx + leanX, y: hipY - 52 };
  const head = { x: shoulder.x + leanX * 0.18, y: shoulder.y - 20 };

  // Ground shadow
  const shadowW = Math.max(16, 36 - hopLift * 0.45);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(cx, groundY + 2, shadowW, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs kinematics (smooth gait cycle vs split-step wide stance vs idle)
  const strideAmp = isWalking ? (isRunning ? 0.82 : 0.56) * Math.max(0.6, intensity) : 0;
  const legAngleL = isWalking ? Math.sin(lab.stridePhase) * strideAmp : (lab.splitHopAnim > 0 ? -0.45 : -0.14);
  const legAngleR = isWalking ? Math.sin(lab.stridePhase + Math.PI) * strideAmp : (lab.splitHopAnim > 0 ? 0.45 : 0.14);

  const drawLeg = (angle, isBack) => {
    const thighLen = 35;
    const shinLen = 35;
    const kneeBend = isWalking ? Math.max(0.12, -Math.cos(angle) * 0.45 + 0.35) : (lab.splitHopAnim > 0 ? 0.55 : 0.10);
    const knee = {
      x: hip.x + Math.sin(angle) * thighLen,
      y: hip.y + Math.cos(angle) * thighLen,
    };
    const footAngle = angle - kneeBend * (isWalking ? 0.85 : 0.25);
    const foot = {
      x: knee.x + Math.sin(footAngle) * shinLen,
      y: Math.min(groundY, knee.y + Math.cos(footAngle) * shinLen),
    };
    ctx.strokeStyle = isBack ? '#4c86a8' : '#7dd3fc';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(hip.x, hip.y);
    ctx.lineTo(knee.x, knee.y);
    ctx.lineTo(foot.x, foot.y);
    ctx.stroke();

    // Sneaker accent
    ctx.fillStyle = isBack ? '#38bdf8' : '#34f5a8';
    ctx.beginPath();
    ctx.ellipse(foot.x + 5, foot.y - 1, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  };

  drawLeg(legAngleL, true);
  drawLeg(legAngleR, false);

  // Back (left) arm
  const leftArmAngle = isWalking
    ? Math.sin(lab.stridePhase + Math.PI) * (lock2to1 ? 0.65 : isRunning ? 0.62 : 0.22)
    : -0.28;
  const lElbow = { x: shoulder.x + Math.sin(leftArmAngle) * 24 - 6, y: shoulder.y + Math.cos(leftArmAngle) * 24 };
  const lHand = { x: lElbow.x + Math.sin(leftArmAngle + 0.5) * 22, y: lElbow.y + Math.cos(leftArmAngle + 0.5) * 22 };
  ctx.strokeStyle = '#5a94b8';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(shoulder.x, shoulder.y);
  ctx.lineTo(lElbow.x, lElbow.y);
  ctx.lineTo(lHand.x, lHand.y);
  ctx.stroke();

  // Torso
  const torsoCol = state === 'swing' || state === 'walk_and_swing'
    ? '#ff6b6b'
    : isWaving
      ? '#c084fc'
      : isRunning
        ? '#fbbf24'
        : isWalking
          ? '#34f5a8'
          : '#38e8ff';
  ctx.strokeStyle = torsoCol;
  ctx.lineWidth = 8.5;
  ctx.beginPath();
  ctx.moveTo(hip.x, hip.y);
  ctx.lineTo(shoulder.x, shoulder.y);
  ctx.stroke();

  // Head + sporty visor
  ctx.fillStyle = '#e8f6ff';
  ctx.beginPath();
  ctx.arc(head.x, head.y, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = torsoCol;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(head.x - 10, head.y - 3);
  ctx.lineTo(head.x + 12, head.y - 4);
  ctx.stroke();

  // Right arm (holding VoiceStick S3 / Tennis Racket!)
  let rElbow, rHand, stickAngle;
  if (lab.swingAnim > 0) {
    // Explosive forehand/backhand swing sweep!
    const u = 1 - lab.swingAnim; // 0 -> 1
    const sweep = lab.swingDir > 0
      ? (-1.4 + u * 2.9)
      : (1.5 - u * 3.0);
    rElbow = { x: shoulder.x + Math.cos(sweep * 0.7) * 24 + 8, y: shoulder.y + Math.sin(sweep * 0.7) * 22 };
    rHand = { x: rElbow.x + Math.cos(sweep) * 28, y: rElbow.y + Math.sin(sweep) * 26 };
    stickAngle = sweep;
    lab.slashArc.push({ x: rHand.x + Math.cos(stickAngle) * 32, y: rHand.y + Math.sin(stickAngle) * 32 });
    if (lab.slashArc.length > 14) lab.slashArc.shift();
  } else if (isWaving) {
    // High raised arm waving hand rapidly!
    const w = Math.sin(lab.wavePhase);
    rElbow = { x: shoulder.x + 22, y: shoulder.y - 16 };
    rHand = { x: rElbow.x + w * 24, y: rElbow.y - 26 + Math.abs(w) * 6 };
    stickAngle = -Math.PI / 2 + w * 0.75;
    // Waving motion arc lines
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(rElbow.x, rElbow.y, 34, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
  } else if (lock2to1 && isWalking) {
    // Natural 2:1 arm-swing walking (strictly 1/2 step frequency = synced with stridePhase!)
    const armSwing = Math.sin(lab.stridePhase) * 0.72;
    rElbow = { x: shoulder.x + Math.sin(armSwing) * 26 + 6, y: shoulder.y + Math.cos(armSwing) * 26 };
    rHand = { x: rElbow.x + Math.sin(armSwing + 0.35) * 24, y: rElbow.y + Math.cos(armSwing + 0.35) * 24 };
    stickAngle = Math.PI / 2 - armSwing * 0.85;
    // Subtle 2:1 lock phase indicator arc around arm
    ctx.strokeStyle = 'rgba(52, 245, 168, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(shoulder.x + 8, shoulder.y + 8, 42, 0.4, 2.7);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (isWalking) {
    // Steady-hold walking / jogging: hand held steady in front!
    rElbow = { x: shoulder.x + 18, y: shoulder.y + 18 };
    rHand = { x: rElbow.x + 22, y: rElbow.y - 6 - pitch * 14 };
    stickAngle = -Math.PI / 2 + roll * 0.9;
  } else {
    // Idle ready posture tilted smoothly by live Roll & Pitch
    rElbow = { x: shoulder.x + 18, y: shoulder.y + 16 };
    rHand = { x: rElbow.x + 18 + roll * 10, y: rElbow.y - 4 - pitch * 16 };
    stickAngle = -Math.PI / 2 + roll * 0.95;
  }

  ctx.strokeStyle = '#d8f3ff';
  ctx.lineWidth = 5.8;
  ctx.beginPath();
  ctx.moveTo(shoulder.x, shoulder.y);
  ctx.lineTo(rElbow.x, rElbow.y);
  ctx.lineTo(rHand.x, rHand.y);
  ctx.stroke();

  // Glowing VoiceStick S3 / Racket in right hand
  const tipX = rHand.x + Math.cos(stickAngle) * 28;
  const tipY = rHand.y + Math.sin(stickAngle) * 28;
  ctx.strokeStyle = lab.swingAnim > 0 ? '#ff6b4a' : '#38e8ff';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(rHand.x, rHand.y);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // Racket head glow ellipse during swing or ready
  ctx.strokeStyle = lab.swingAnim > 0 ? '#ffd54f' : 'rgba(52, 245, 168, 0.9)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(tipX, tipY, 12, 7, stickAngle, 0, Math.PI * 2);
  ctx.stroke();

  // Neon swing slash trail
  if (lab.swingAnim > 0 && lab.slashArc.length >= 2) {
    ctx.strokeStyle = `rgba(255, 107, 74, ${lab.swingAnim * 0.85})`;
    ctx.lineWidth = 6 * lab.swingAnim;
    ctx.beginPath();
    lab.slashArc.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
  }

  // Speed lines when running / sprinting!
  if (isRunning) {
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const ly = 44 + i * 38;
      const lx = ((now * 0.25 + i * 73) % (W * 0.45));
      ctx.beginPath();
      ctx.moveTo(W * 0.32 - lx * 0.5, ly);
      ctx.lineTo(W * 0.32 - lx * 0.5 - 26, ly);
      ctx.stroke();
    }
  }
}

// ==================== ONE-CLICK AUTOMATED 6-CLASS BENCHMARK SUITE ====================

const BENCH_CLASSES = [
  { id: 'idle', label: 'idle', zh: '静立' },
  { id: 'walk_hold', label: 'walk_hold', zh: '端持走动' },
  { id: 'walk_arm_swing', label: 'walk_arm_swing', zh: '2:1 摆臂走' },
  { id: 'jog', label: 'jog', zh: '快跑' },
  { id: 'wave', label: 'wave', zh: '原地挥手' },
  { id: 'forehand_swing', label: 'forehand_swing', zh: '正手挥拍' },
];

function generateSyntheticTrial(classId, trialIdx) {
  // Deterministic PRNG per (class, trial) with realistic variation in cadence, amplitude & BMI270 noise
  let seed = 1337 + trialIdx * 97 + classId.length * 31;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  const jitter = (span) => (rand() - 0.5) * span;

  const N = 260; // 2.60 seconds @ 100 Hz
  const samples = new Array(N);

  const fWalkHold = 1.85 + jitter(0.28);
  const fWalkArm = 1.82 + jitter(0.24);
  const fJog = 2.55 + jitter(0.30);
  const fWave = 3.0 + jitter(0.65);
  const swingStartT = 1.15 + jitter(0.25);

  for (let i = 0; i < N; i++) {
    const t = i * 0.01;
    let rx = 0, ry = 1.0, rz = 0;
    let gx = jitter(2.6), gy = jitter(2.6), gz = jitter(2.6);

    const addWalk = (fStep, ampG, armSwingDps) => {
      const phase = 2 * Math.PI * fStep * t;
      const stepWave = ampG * Math.sin(phase);
      const stepFrac = (t * fStep) % 1;
      const heelSpike = stepFrac < 0.08 ? ampG * 0.72 * Math.sin((stepFrac / 0.08) * Math.PI) : 0;
      ry += stepWave + heelSpike;
      rx += ampG * 0.18 * Math.sin(phase * 0.5);
      if (armSwingDps > 0) {
        const armPhase = Math.PI * fStep * t;
        gx += armSwingDps * Math.cos(armPhase);
        gz += armSwingDps * 0.25 * Math.sin(armPhase);
      } else {
        gx += 26 * Math.sin(phase);
        gy += 18 * Math.cos(phase);
      }
    };

    if (classId === 'walk_hold') {
      addWalk(fWalkHold, 0.25 + jitter(0.05), 0);
    } else if (classId === 'walk_arm_swing') {
      addWalk(fWalkArm, 0.27 + jitter(0.04), 170 + jitter(24));
    } else if (classId === 'jog') {
      addWalk(fJog, 0.45 + jitter(0.06), 110 + jitter(20));
    } else if (classId === 'wave') {
      const wPhase = 2 * Math.PI * fWave * t;
      gz += (500 + jitter(70)) * Math.cos(wPhase);
      gx += (230 + jitter(40)) * Math.sin(wPhase);
      gy += 145 * Math.cos(wPhase * 1.1);
      rx += 0.44 * Math.sin(wPhase);
      ry += 0.08 * Math.cos(2 * wPhase);
    } else if (classId === 'forehand_swing') {
      if (t >= swingStartT && t <= swingStartT + 0.34) {
        const u = (t - swingStartT) / 0.34;
        const env = Math.sin(u * Math.PI);
        gx += (750 + jitter(120)) * env;
        gz += 350 * Math.sin(u * Math.PI * 1.3);
        gy += 185 * env;
        rx += 1.08 * env;
        rz += 0.82 * env;
      }
    }

    rx += jitter(0.028);
    ry += jitter(0.028);
    rz += jitter(0.028);
    samples[i] = {
      deviceMs: i * 10,
      hostMs: 1000 + i * 10,
      accel: [-ry, rx, rz],
      gyro: [-gy, gx, gz],
    };
  }
  return samples;
}

function classifyTrialClip(samples) {
  const clf = new WalkWaveClassifier();
  let walkFrames = 0;
  let runFrames = 0;
  let waveFrames = 0;
  let lockFrames = 0;
  let swingEvents = 0;
  let maxPeakSwingGyro = 0;
  let maxAvRms = 0;
  let maxSpm = 0;
  let maxJerk = 0;
  let steadyFrames = 0;

  for (let i = 0; i < samples.length; i++) {
    const r = clf.push(samples[i]);
    if (!r) continue;
    if (r.swingEvent) {
      swingEvents++;
      if (r.swingEvent.peakGyro > maxPeakSwingGyro) maxPeakSwingGyro = r.swingEvent.peakGyro;
    }
    if (i >= 110) {
      steadyFrames++;
      if (r.isWalking) walkFrames++;
      if (r.state === 'running') runFrames++;
      if (r.state === 'waving') waveFrames++;
      if (r.harmonicLock2to1) lockFrames++;
      if (r.avRms > maxAvRms) maxAvRms = r.avRms;
      if (r.walkCadenceSpm > maxSpm) maxSpm = r.walkCadenceSpm;
      if (r.heelJerkPeak > maxJerk) maxJerk = r.heelJerkPeak;
    }
  }

  const walkRatio = walkFrames / Math.max(1, steadyFrames);
  const waveRatio = waveFrames / Math.max(1, steadyFrames);
  const lockRatio = lockFrames / Math.max(1, steadyFrames);

  let predicted = 'idle';
  if (walkRatio >= 0.55) {
    if (runFrames >= 8 || maxAvRms >= 0.25 || maxJerk >= 22 || maxSpm >= 142) {
      predicted = 'jog';
    } else if (lockRatio >= 0.28) {
      predicted = 'walk_arm_swing';
    } else {
      predicted = 'walk_hold';
    }
  } else if (waveRatio >= 0.60) {
    predicted = 'wave';
  } else if (swingEvents >= 1 && maxPeakSwingGyro >= 480) {
    predicted = 'forehand_swing';
  } else if (waveRatio >= 0.30) {
    predicted = 'wave';
  } else {
    predicted = 'idle';
  }

  return { predicted, swingEvents };
}

let benchmarkRunning = false;
async function runAutomatedBenchmark() {
  if (benchmarkRunning) return;
  benchmarkRunning = true;
  btnRunBenchmark.disabled = true;
  btnRunBenchmark.textContent = '⏳ 正在执行 30 组 100Hz 序列…';
  benchProgressWrap.hidden = false;
  benchProgressFill.style.width = '0%';

  const trialsPerClass = 5;
  const totalTrials = BENCH_CLASSES.length * trialsPerClass;
  const matrix = {};
  for (const c of BENCH_CLASSES) {
    matrix[c.id] = {};
    for (const p of BENCH_CLASSES) matrix[c.id][p.id] = 0;
  }

  let done = 0;
  let correct = 0;
  let walkFalseSwings = 0;
  let walkTrialsTotal = 0;
  const t0 = performance.now();

  for (const trueCls of BENCH_CLASSES) {
    for (let k = 0; k < trialsPerClass; k++) {
      const seq = generateSyntheticTrial(trueCls.id, k);
      const { predicted, swingEvents } = classifyTrialClip(seq);
      matrix[trueCls.id][predicted]++;
      if (predicted === trueCls.id) correct++;
      if (trueCls.id === 'walk_hold' || trueCls.id === 'walk_arm_swing' || trueCls.id === 'jog') {
        walkTrialsTotal++;
        if (swingEvents > 0) walkFalseSwings++;
      }
      done++;
      benchProgressFill.style.width = `${Math.round((done / totalTrials) * 100)}%`;
      // Yield briefly every 3 trials so progress bar animates smoothly
      if (done % 3 === 0) {
        await new Promise((res) => setTimeout(res, 12));
      }
    }
  }

  const elapsedMs = performance.now() - t0;
  const accPct = ((correct / totalTrials) * 100).toFixed(1);
  const fpPct = ((walkFalseSwings / Math.max(1, walkTrialsTotal)) * 100).toFixed(1);
  const msPerSample = (elapsedMs / (totalTrials * 260)).toFixed(3);

  benchAccEl.textContent = `${accPct}% (${correct}/${totalTrials})`;
  benchFpEl.textContent = `${fpPct}% (${walkFalseSwings}/${walkTrialsTotal})`;
  benchTimeEl.textContent = `${elapsedMs.toFixed(0)}ms (${msPerSample}ms/帧)`;

  // Render 6x6 Confusion Matrix
  benchmarkTbody.innerHTML = '';
  for (const rowCls of BENCH_CLASSES) {
    const tr = document.createElement('tr');
    const rowLabelTd = document.createElement('td');
    rowLabelTd.textContent = `${rowCls.label} (${rowCls.zh})`;
    tr.appendChild(rowLabelTd);

    let rowHits = 0;
    for (const colCls of BENCH_CLASSES) {
      const count = matrix[rowCls.id][colCls.id];
      const td = document.createElement('td');
      td.textContent = String(count);
      if (rowCls.id === colCls.id) {
        rowHits = count;
        td.className = count > 0 ? 'diag-hit' : 'off-err';
      } else {
        td.className = count > 0 ? 'off-err' : 'zero-cell';
      }
      tr.appendChild(td);
    }

    const recallTd = document.createElement('td');
    recallTd.className = 'recall-cell';
    recallTd.textContent = `${Math.round((rowHits / trialsPerClass) * 100)}%`;
    tr.appendChild(recallTd);
    benchmarkTbody.appendChild(tr);
  }

  shell.sfx.fanfare();
  btnRunBenchmark.disabled = false;
  btnRunBenchmark.textContent = '▶ 重新运行 6 类基准跑分';
  benchmarkRunning = false;
}

// ==================== UI EVENT WIRING ====================

btnResetStats.addEventListener('click', () => {
  shell.sfx.ensure();
  resetLabSession(true);
});

simBtnRow.addEventListener('click', (e) => {
  const btn = e.target.closest('.sim-btn');
  if (!btn) return;
  shell.sfx.ensure();
  const mode = btn.dataset.sim;
  if (mode === 'live') {
    switchToLiveMode();
    return;
  }
  if (mode === 'split_step' || mode === 'forehand' || mode === 'backhand') {
    if (lab.source !== 'sim') startSimMode('idle');
    simImu.triggerOneShot(mode);
    return;
  }
  startSimMode(mode);
});

function syncSimTilt() {
  const roll = parseFloat(simRollInput.value) || 0;
  const pitch = parseFloat(simPitchInput.value) || 0;
  simRollVal.textContent = roll.toFixed(2);
  simPitchVal.textContent = pitch.toFixed(2);
  simImu.setTilt(roll, pitch);
}

simRollInput.addEventListener('input', syncSimTilt);
simPitchInput.addEventListener('input', syncSimTilt);

btnRunBenchmark.addEventListener('click', () => {
  shell.sfx.ensure();
  runAutomatedBenchmark();
});

// ==================== 60FPS RENDER LOOP ====================

let lastRafMs = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastRafMs) / 1000);
  lastRafMs = now;

  updateDashboardDOM(now);
  renderAccelScope();
  renderGyroScope();
  renderAvatar(dt, now);
}

// Boot live with 2:1 natural arm-swing walk demo (auto-switches when real StickS3 connects!)
startSimMode('walk_arm_swing');
requestAnimationFrame(loop);
