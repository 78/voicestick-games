import * as THREE from 'three';
import { CoastalStadiumScene, COURT } from './stadium.js';
import { MatchPlayer } from './player.js';
import { PersonalStrokeClassifier, STROKE_META } from './classifier.js';
import { TennisSFX } from './sfx.js';
import { MotionBridgeClient, RacketPoseTracker } from '../imu.js';
import { detectBrowserSupport } from '../../../shared/motion-sdk.js';
import { WalkWaveClassifier, SyntheticWalkWaveIMU } from '../../../shared/walk-wave-classifier.js';

const params = new URLSearchParams(window.location.search);
const WS_URL = params.get('ws') || 'ws://127.0.0.1:47892';
const DEV_MODE = params.get('dev') === '1';

const $ = (id) => document.getElementById(id);
const viewport = $('viewport');
const scoreboardPill = $('scoreboard-pill');
const gamesYouEl = $('games-you');
const gamesAiEl = $('games-ai');
const ptsYouEl = $('pts-you');
const ptsAiEl = $('pts-ai');
const rallyCountEl = $('rally-count');
const hudDiffLabel = $('hud-diff-label');
const calloutBanner = $('callout-banner');
const calloutMain = $('callout-main');
const calloutSub = $('callout-sub');
const actionPrompt = $('action-prompt');
const promptText = $('prompt-text');
const shotBadge = $('shot-badge');
const shotSpeed = $('shot-speed');
const timingTag = $('timing-tag');
const sensorDot = $('sensor-dot');
const sensorStatus = $('sensor-status');
const modelTag = $('model-tag');
const kbHint = $('kb-hint');
const btnMute = $('btn-mute');
const btnRecenter = $('btn-recenter');
const btnMenu = $('btn-menu');
const btnSaveLog = $('btn-save-log');
const logCountEl = $('log-count');
const stageGripEl = $('stage-grip');
const gripStatusEl = $('grip-status');
const btnGripConfirm = $('btn-grip-confirm');
const stageDiffEl = $('stage-difficulty');
const diffCardsEl = $('diff-cards');
const btnDiffStart = $('btn-diff-start');
const stagePauseEl = $('stage-pause');
const pauseStatusEl = $('pause-status');
const pauseMenuListEl = $('pause-menu-list');
const wsAlertBanner = $('ws-alert-banner');
const wsAlertText = $('ws-alert-text');
const wsAlertRetry = $('ws-alert-retry');
// Footwork PRO + 100Hz Oscilloscope & Sim Testbench DOM
const btnFootworkMode = $('btn-footwork-mode');
const footworkModeCardsEl = $('footwork-mode-cards');
const fwHudRow = $('fw-hud-row');
const fwHudStateEl = $('fw-hud-state');
const fwHudBarFill = $('fw-hud-bar-fill');
const fwHudSplitBadge = $('fw-hud-split-badge');
const btnScopeToggle = $('btn-scope-toggle');
const footworkDrawerEl = $('footwork-drawer');
const btnDrawerClose = $('btn-drawer-close');
const fwSourcePill = $('fw-source-pill');
const fwScopeCanvas = $('fw-scope-canvas');
const fwPillState = $('fw-pill-state');
const fwPillSpm = $('fw-pill-spm');
const fwPillGvar = $('fw-pill-gvar');
const fwPillLock = $('fw-pill-lock');
const fwPillJerk = $('fw-pill-jerk');
const fwPillSpeed = $('fw-pill-speed');
const fwSimButtonsEl = $('fw-sim-buttons');
const fwTiltRollInput = $('fw-tilt-roll');
const fwTiltRollVal = $('fw-tilt-roll-val');
const fwTiltPitchInput = $('fw-tilt-pitch');
const fwTiltPitchVal = $('fw-tilt-pitch-val');
const btnFwTiltReset = $('btn-fw-tilt-reset');
if (btnSaveLog && DEV_MODE) btnSaveLog.hidden = false;

// ==================== MATCH DIAGNOSTIC LOGGER ====================
// Records every swing attempt, sub-threshold gyro peak, ball trajectory, bounce,
// player position, and hit/miss delta to games/tennis-studio/datasets/match-log-*.jsonl
const matchLog = {
  filename: `match-log-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`,
  startedAt: performance.now(),
  rows: [],
  saving: false,
  write(event, fields = {}) {
    this.rows.push({
      t: Number(((performance.now() - this.startedAt) / 1000).toFixed(3)),
      event,
      phase: game.phase,
      rally: game.rally,
      lastHitter: game.lastHitter,
      bounces: game.bouncesOnSide,
      ...fields,
    });
    if (logCountEl) logCountEl.textContent = String(this.rows.length);
  },
  serialize() {
    return this.rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
  },
  async flush(silent = true) {
    if (!this.rows.length || this.saving) return;
    this.saving = true;
    try {
      const resp = await fetch(`/api/datasets?name=${encodeURIComponent(this.filename)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-ndjson' },
        body: this.serialize(),
      });
      if (!silent && resp.ok) {
        showCallout('日志已保存', `${this.filename} (${this.rows.length} 条)`, 1200);
      }
    } catch {
      // ignore if offline
    } finally {
      this.saving = false;
    }
  },
};

window.addEventListener('beforeunload', () => {
  if (matchLog.rows.length > 0 && navigator.sendBeacon) {
    navigator.sendBeacon(`/api/datasets?name=${encodeURIComponent(matchLog.filename)}`, matchLog.serialize());
  }
});

// Difficulty presets: clear 3-tier ladder from fun rallies -> club match -> Grand Slam Boss!
const DIFFICULTY = {
  casual: {
    aiSpeed: 4.4, aiReach: 1.24, aiReact: 0.24, aiErrorRate: 0.04,
    aiFlightMin: 1.55, aiFlightMax: 1.82, aiServeScale: 0.80, aiSpread: 2.75,
    aiLobChance: 0.34, aiShortChance: 0.30, aiShortFlight: 1.52, aiPace: 0.54, label: '简单',
  },
  pro: {
    aiSpeed: 6.5, aiReach: 1.56, aiReact: 0.11, aiErrorRate: 0.015,
    aiFlightMin: 1.02, aiFlightMax: 1.22, aiServeScale: 0.72, aiSpread: 3.35,
    aiLobChance: 0.22, aiShortChance: 0.20, aiShortFlight: 1.24, aiPace: 0.78, label: '中等',
  },
  ace: {
    aiSpeed: 8.9, aiReach: 1.94, aiReact: 0.02, aiErrorRate: 0.0,
    aiFlightMin: 0.76, aiFlightMax: 0.94, aiServeScale: 0.76, aiSpread: 3.55,
    aiLobChance: 0.12, aiShortChance: 0.14, aiShortFlight: 1.06, aiPace: 0.96, label: '困难',
  },
};

const POINT_LABELS = ['0', '15', '30', '40', 'AD'];
const GRAVITY = -13.8; // Crisp readable arc & hang-time after bounce

function spinGravity(spin) {
  return spin === 'topspin' ? GRAVITY * 1.24 : spin === 'slice' ? GRAVITY * 0.80 : GRAVITY;
}

// Subsystems
const stadium = new CoastalStadiumScene(viewport);
const sfx = new TennisSFX();
const classifier = new PersonalStrokeClassifier();
const poseTracker = new RacketPoseTracker();
const walkClassifier = new WalkWaveClassifier();

const player = new MatchPlayer({
  scene: stadium.scene,
  isOpponent: false,
  spawnDust: (x, z) => stadium.spawnSneakerDust(x, z),
});
const opponent = new MatchPlayer({
  scene: stadium.scene,
  isOpponent: true,
  spawnDust: (x, z) => stadium.spawnSneakerDust(x, z),
});

// Match & ball physics state
const game = {
  difficulty: 'pro',
  footworkMode: params.get('mode') === 'auto' ? 'auto' : 'footwork', // 'footwork' (PRO) | 'auto' (classic)
  simActive: false,
  simMode: 'off',
  // Score
  gamesYou: 0,
  gamesAi: 0,
  ptsYou: 0,
  ptsAi: 0,
  server: 'you', // 'you' | 'ai'
  rally: 0,

  // Phase: 'serve_ready' | 'serve_toss' | 'rally' | 'point_over'
  phase: 'serve_ready',
  phaseTimer: 0,
  hitstopTimer: 0,

  // Ball state
  ballPos: new THREE.Vector3(0, 1.1, 10.6),
  ballVel: new THREE.Vector3(0, 0, 0),
  ballSpin: 'flat', // 'flat' | 'topspin' | 'slice' | 'smash'
  lastHitter: 'you', // 'you' | 'ai'
  bouncesOnSide: 0,
  predictedBounce: new THREE.Vector3(0, 0, 8),
  predictedIntercept: new THREE.Vector3(0, 1.0, 10.4),
  incomingType: 'normal', // 'normal' | 'short_net' | 'high_lob'
  aiReactTimer: 0,
  serveTossAt: 0,
  aiPlannedHit: false,
  aiSwingTriggered: false,

  // Sensor state
  boundDeviceId: null,
  boundDeviceName: null,
  streamingLive: false,
  sampleCounter: 0,
  hzTimer: performance.now(),
  hz: 0,
  lastButtonMs: 0,
  // Per-ball approach telemetry for miss root-cause analysis
  approachMaxGyro: 0,
  approachMinDist: 99,
  lastSwingLogMs: 0,
};

// Load user's real personal IMU stroke model!
classifier.load('./assets/realtime_model.json').then((ok) => {
  modelTag.textContent = ok ? '个人模型 ✓' : '物理引擎';
  matchLog.write('session_start', {
    modelLoaded: ok,
    swingThresholdDps: classifier.model?.swingThresholdDps ?? 440,
  });
});

classifier.onDiagnostic = (diag) => {
  matchLog.write(diag.event, {
    ...diag,
    ballPos: [Number(game.ballPos.x.toFixed(2)), Number(game.ballPos.y.toFixed(2)), Number(game.ballPos.z.toFixed(2))],
    playerPos: [Number(player.x.toFixed(2)), Number(player.z.toFixed(2))],
    dz: Number((game.ballPos.z - player.z).toFixed(2)),
    dx: Number((game.ballPos.x - player.x).toFixed(2)),
  });
};

// ==================== FOOTWORK PRO RUNTIME STATE ====================

const footwork = {
  latest: null,
  lastSampleMs: 0,
  walkIntensity: 0,
  holdoverUntil: 0,
  holdoverIntensity: 0,
  splitBoostUntil: 0,
  lastSplitTriggerMs: -1e9,
  roll: 0,
  pitch: 0,
  currentMaxSpeed: 2.6,
  guardBlockedSwings: 0,
  lastHudUpdateMs: 0,
  lastSimDeviceMs: 0,
  pendingSwingFlash: false,
  scopeBuf: [], // sliding 100Hz oscilloscope buffer (260 samples = 2.6s)
  scopeMax: 260,
  drawerOpen: false,
};

const keysHeld = new Set();

function shortWalkStateZh(wf) {
  if (!wf) return '静立';
  if (wf.state === 'walk_and_swing') return '边跑边挥';
  if (wf.state === 'swing') return '挥拍';
  if (wf.state === 'waving') return '挥手';
  if (wf.state === 'running') return '快跑';
  if (wf.state === 'walking') return wf.harmonicLock2to1 ? '2:1摆臂走动' : '走动';
  return '静立';
}

function updateKbHintText() {
  if (!kbHint) return;
  if (game.footworkMode === 'footwork') {
    kbHint.textContent = '步法 PRO 键盘：WASD/方向键 跑位 · Shift 分腿垫步 · 空格 发球/正手 · F 反手 · Q 上旋 · E 切削 · R 扣杀 · Esc 菜单';
  } else {
    kbHint.textContent = '无设备键盘试玩：空格 发球/正手 · F 反手 · Q 上旋 · E 切削 · D 直线 · R 扣杀 · Esc 菜单';
  }
}

function setFootworkMode(nextMode, announce = false) {
  const mode = nextMode === 'auto' ? 'auto' : 'footwork';
  game.footworkMode = mode;
  const isPro = mode === 'footwork';
  if (btnFootworkMode) {
    btnFootworkMode.textContent = isPro ? '🏃 步法: PRO' : '🏃 步法: 自动';
    btnFootworkMode.classList.toggle('active', isPro);
  }
  if (footworkModeCardsEl) {
    footworkModeCardsEl.querySelectorAll('.fw-mode-card').forEach((card) => {
      card.classList.toggle('focused', card.dataset.fw === mode);
    });
  }
  if (!isPro) {
    player.maxSpeed = 7.6;
    footwork.currentMaxSpeed = 7.6;
  }
  updateKbHintText();
  matchLog.write('footwork_mode_changed', { footworkMode: mode });
  if (announce) {
    showCallout(
      isPro ? '体感步法 PRO 已开启' : '自动跑位（经典）',
      isPro ? '踏步加速 · 倾角选边上网 · 分腿垫步 1.4x' : 'AI 自动跑位，专注挥拍击球',
      1150,
      isPro
    );
  }
}

function triggerFootworkSplitStep(source = 'imu') {
  const now = performance.now();
  if (now - footwork.lastSplitTriggerMs < 780) return;
  footwork.lastSplitTriggerMs = now;

  player.triggerSplitStep(true);
  stadium.spawnSplitStepRing(player.x, player.z);
  sfx.splitStep();

  if (game.footworkMode === 'footwork' && menuMode === null) {
    footwork.splitBoostUntil = now + 1200;
    const bonusDetail = game.lastHitter === 'ai' || game.phase === 'rally'
      ? '1.4x 爆发加速 · 甜区扩大 1.2s'
      : '启动就绪 · 1.4x 爆发 1.2s';
    showCallout('SPLIT-STEP! 黄金启动', bonusDetail, 1100, true);
    matchLog.write('split_step_boost', { source, phase: game.phase, lastHitter: game.lastHitter });
  }
}

// ==================== CALLOUTS & SCOREBOARD ====================

let calloutTimeout = null;
function showCallout(main, sub = '', durationMs = 1500, golden = false) {
  calloutMain.textContent = main;
  calloutSub.textContent = sub;
  calloutSub.hidden = !sub;
  calloutBanner.classList.toggle('golden', Boolean(golden));
  calloutBanner.hidden = false;
  clearTimeout(calloutTimeout);
  calloutTimeout = setTimeout(() => {
    calloutBanner.hidden = true;
    calloutBanner.classList.remove('golden');
  }, durationMs);
}

function updateScoreboard() {
  gamesYouEl.textContent = String(game.gamesYou);
  gamesAiEl.textContent = String(game.gamesAi);
  rallyCountEl.textContent = String(game.rally);
  if (game.ptsYou >= 3 && game.ptsAi >= 3) {
    if (game.ptsYou === game.ptsAi) {
      ptsYouEl.textContent = '40';
      ptsAiEl.textContent = '40';
    } else if (game.ptsYou > game.ptsAi) {
      ptsYouEl.textContent = 'AD';
      ptsAiEl.textContent = '40';
    } else {
      ptsYouEl.textContent = '40';
      ptsAiEl.textContent = 'AD';
    }
  } else {
    ptsYouEl.textContent = POINT_LABELS[Math.min(3, game.ptsYou)];
    ptsAiEl.textContent = POINT_LABELS[Math.min(3, game.ptsAi)];
  }
}

function awardPoint(winner, headline, detail = '') {
  if (game.phase === 'point_over') return;
  game.phase = 'point_over';
  game.phaseTimer = 0;
  stadium.setLandingMarker(0, 0, false);

  if (winner === 'you') {
    game.ptsYou++;
    sfx.pointWon(headline === 'WINNER!' || headline === 'ACE!');
    stadium.triggerCrowdCheer(1.8);
  } else {
    game.ptsAi++;
    player.triggerMiss();
    sfx.pointLost();
  }

  // Check game win (4+ points and 2-point lead)
  let gameWonMsg = null;
  if (game.ptsYou >= 4 && game.ptsYou - game.ptsAi >= 2) {
    game.gamesYou++;
    game.ptsYou = 0;
    game.ptsAi = 0;
    game.server = game.server === 'you' ? 'ai' : 'you';
    gameWonMsg = 'GAME YOU!';
  } else if (game.ptsAi >= 4 && game.ptsAi - game.ptsYou >= 2) {
    game.gamesAi++;
    game.ptsYou = 0;
    game.ptsAi = 0;
    game.server = game.server === 'you' ? 'ai' : 'you';
    gameWonMsg = 'GAME AI';
  }

  updateScoreboard();
  showCallout(gameWonMsg || headline, gameWonMsg ? `${headline} · 换发球` : detail, 1900);
  matchLog.write('point_over', {
    winner,
    headline,
    detail,
    ballPos: [Number(game.ballPos.x.toFixed(2)), Number(game.ballPos.y.toFixed(2)), Number(game.ballPos.z.toFixed(2))],
    playerPos: [Number(player.x.toFixed(2)), Number(player.z.toFixed(2))],
    approachMaxGyro: Math.round(game.approachMaxGyro),
    approachMinDist: Number(game.approachMinDist.toFixed(2)),
    msSinceLastSwing: game.lastSwingLogMs ? Math.round(performance.now() - game.lastSwingLogMs) : null,
  });
  matchLog.flush(true);
}

// ==================== BALLISTICS & PREDICTION ====================

function launchBall({ start, targetX, targetZ, flightTime, spin = 'flat', color = '#38e8ff', ensureNetClear = false }) {
  const gEff = spinGravity(spin);
  let T = Math.max(0.42, flightTime);
  if (ensureNetClear && ((start.z > 0.2 && targetZ < -0.2) || (start.z < -0.2 && targetZ > 0.2))) {
    const u = start.z / (start.z - targetZ);
    const linearY = start.y + (0.115 - start.y) * u;
    const minNetY = COURT.netHCenter + (spin === 'smash' ? 0.14 : 0.20);
    if (u > 0.05 && u < 0.95 && linearY < minNetY) {
      const neededArch = minNetY - linearY;
      const tMin = Math.sqrt((2 * neededArch) / (Math.abs(gEff) * u * (1 - u)));
      if (T < tMin) T = tMin;
    }
  }
  const vx = (targetX - start.x) / T;
  const vz = (targetZ - start.z) / T;
  const vy = (0.115 - start.y - 0.5 * gEff * T * T) / T;

  game.ballPos.copy(start);
  game.ballVel.set(vx, vy, vz);
  game.ballSpin = spin;
  game.bouncesOnSide = 0;

  stadium.clearTrail();
  stadium.setTrailColor(color);
  stadium.pushTrailPoint(start);
  computeBallPredictions();
}

function computeBallPredictions() {
  // Fast forward-simulate trajectory to find exact first bounce & post-bounce waist-height strike apex!
  const p = game.ballPos.clone();
  const v = game.ballVel.clone();
  const gEff = spinGravity(game.ballSpin);
  let bounced = false;
  let bouncePos = new THREE.Vector3(p.x, 0, p.z);
  let intercept = new THREE.Vector3(p.x, 1.0, game.lastHitter === 'ai' ? 11.2 : -11.2);
  let foundIntercept = false;
  let postBounceTime = 0;

  const dt = 0.016;
  for (let step = 0; step < 260; step++) {
    v.y += gEff * dt;
    p.addScaledVector(v, dt);
    if (!bounced && p.y <= 0.115) {
      bounced = true;
      p.y = 0.115;
      bouncePos.set(p.x, 0, p.z);
      const cor = game.ballSpin === 'topspin' ? 0.80 : game.ballSpin === 'slice' ? 0.56 : 0.72;
      const horizDamp = game.ballSpin === 'topspin' ? 0.88 : game.ballSpin === 'slice' ? 0.70 : 0.78;
      v.y = Math.abs(v.y) * cor;
      v.z *= horizDamp;
      v.x *= horizDamp;
    } else if (bounced) {
      postBounceTime += dt;
      // Ideal hitting pocket: ~0.28s after bounce or near apex of post-bounce rise!
      if (!foundIntercept && (v.y <= 0.4 || postBounceTime >= 0.30)) {
        intercept.set(p.x, p.y, p.z);
        foundIntercept = true;
        break;
      }
    }
  }
  if (!foundIntercept) intercept.set(bouncePos.x, 1.0, Math.max(-12.2, Math.min(12.2, bouncePos.z + (game.lastHitter === 'ai' ? 2.1 : -2.1))));
  game.predictedBounce.copy(bouncePos);
  game.predictedIntercept.copy(intercept);
}

// ==================== SERVE & RALLY FLOW ====================

function setupNextPoint() {
  game.rally = 0;
  game.bouncesOnSide = 0;
  game.incomingType = 'normal';
  game.aiReactTimer = 0;
  game.aiPlannedHit = false;
  game.aiSwingTriggered = false;
  stadium.clearTrail();
  stadium.setLandingMarker(0, 0, false);

  const sideSign = ((game.ptsYou + game.ptsAi) % 2 === 0) ? 1 : -1;
  if (game.server === 'you') {
    game.phase = 'serve_ready';
    game.phaseTimer = 0;
    player.setPosition(sideSign * 1.15, 11.4);
    opponent.setPosition(-sideSign * 1.5, -11.2);
    player.setPrep('ready');
    opponent.setPrep('ready');
    game.ballPos.set(player.x - 0.18, 1.12, player.z - 0.35);
    game.ballVel.set(0, 0, 0);
    const targetBoxZh = sideSign > 0 ? '对方左区' : '对方右区';
    const myBoxZh = sideSign > 0 ? '右区' : '左区';
    stadium.setLandingMarker(-sideSign * 2.0, -4.9, true, false, 'net');
    promptText.textContent = game.streamingLive
      ? `你的发球局（${myBoxZh} → 对角发向${targetBoxZh}）· 按语音键抛球 → 举拍向前发球`
      : `你的发球局（${myBoxZh} → 对角发向${targetBoxZh}）· 按空格抛球再发球`;
    actionPrompt.classList.remove('strike-now');
  } else {
    game.phase = 'serve_ready';
    game.phaseTimer = 0;
    player.setPosition(-sideSign * 1.2, 11.0);
    opponent.setPosition(sideSign * 1.15, -11.4);
    player.setPrep('ready');
    opponent.startServeToss();
    game.ballPos.set(opponent.x + 0.18, 1.25, opponent.z + 0.35);
    game.ballVel.set(0, 0, 0);
    promptText.textContent = '对手发球 · 准备接发！';
    actionPrompt.classList.remove('strike-now');
  }
}

function triggerPlayerServeToss() {
  if (game.phase !== 'serve_ready' || game.server !== 'you') return;
  sfx.ensure();
  sfx.serveToss();
  poseTracker.recenterYaw();
  game.phase = 'serve_toss';
  game.phaseTimer = 0;
  game.serveTossAt = performance.now();
  player.startServeToss();
  game.ballPos.set(player.x - 0.12, 1.45, player.z - 0.32);
  // Peaks cleanly around y ≈ 2.95 m (perfect overhead strike reach) with comfortable hang time!
  game.ballVel.set(0, 5.45, -0.22);
  promptText.textContent = '球已抛起！举拍到位后向前扣杀发球！';
  actionPrompt.classList.add('strike-now');
}

function executePlayerStroke(stroke) {
  sfx.ensure();
  const nowStroke = performance.now();
  game.lastSwingLogMs = nowStroke;
  footwork.pendingSwingFlash = true;
  // Walk Holdover: swinging while running preserves footwork momentum for 0.55s without stalling!
  if (game.footworkMode === 'footwork' && (footwork.walkIntensity > 0.16 || footwork.latest?.isWalking)) {
    footwork.holdoverUntil = nowStroke + 550;
    footwork.holdoverIntensity = Math.max(footwork.walkIntensity, 0.55);
  }
  const splitBoostActive = game.footworkMode === 'footwork' && nowStroke < footwork.splitBoostUntil;
  const dzNow = game.ballPos.z - player.z;
  const dxNow = game.ballPos.x - player.x;
  const baseLog = {
    stroke: stroke.label,
    side: stroke.side,
    speedKmh: stroke.speedKmh,
    peakGyro: stroke.peakGyro,
    confidence: stroke.confidence,
    latencyMs: stroke.timestamp ? Math.round(performance.now() - stroke.timestamp) : 0,
    ballPos: [Number(game.ballPos.x.toFixed(2)), Number(game.ballPos.y.toFixed(2)), Number(game.ballPos.z.toFixed(2))],
    ballVel: [Number(game.ballVel.x.toFixed(2)), Number(game.ballVel.y.toFixed(2)), Number(game.ballVel.z.toFixed(2))],
    playerPos: [Number(player.x.toFixed(2)), Number(player.z.toFixed(2))],
    playerTarget: [Number(player.targetX.toFixed(2)), Number(player.targetZ.toFixed(2))],
    dz: Number(dzNow.toFixed(2)),
    dx: Number(dxNow.toFixed(2)),
  };

  // Case 1: Serve toss in air -> Launch Serve!
  if (game.phase === 'serve_toss' && game.server === 'you') {
    const tossElapsedMs = performance.now() - game.serveTossAt;
    // CRITICAL SERVE FIX: Raising/cocking the racket behind your head produces -Gx ('backhand') at ~550..920 deg/s.
    // Ignore arm-lift trophy pose (< 1050 deg/s) so it NEVER fires early or blocks your real forward serve,
    // while still allowing an intentional powerful (>= 1050 deg/s) backhand serve!
    const isIntentionalBHServe = stroke.side === 'backhand' && tossElapsedMs >= 450 && (stroke.peakGyro >= 1050 || (game.ballPos.y <= 1.80 && stroke.peakGyro >= 850));
    if (tossElapsedMs < 200 || (stroke.side === 'backhand' && !isIntentionalBHServe)) {
      matchLog.write('serve_arm_lift_ignored', { ...baseLog, tossElapsedMs: Math.round(tossElapsedMs) });
      classifier.state = 'idle';
      return;
    }

    matchLog.write('player_serve_hit', { ...baseLog, tossElapsedMs: Math.round(tossElapsedMs), isUnderhandBH: isIntentionalBHServe });
    const sideSign = player.x >= 0 ? -1 : 1; // Diagonal service box!
    const apexSweet = !isIntentionalBHServe && game.ballPos.y >= 2.25;
    const servePower = Math.min(1.0, stroke.power + (apexSweet ? 0.15 : 0));
    // Serve direction controlled smoothly by toss timing (just like rally timing!):
    //   Early/rising toss (ballVel.y > 0.3) -> wide outer corner (外角)
    //   Falling toss      (ballVel.y < -0.6) -> crisp center T-line (内角 T 点)
    const tossFrac = Math.max(0, Math.min(1, (game.ballVel.y + 2.4) / 4.2)); // 0=falling(T), 1=rising(Wide)
    const targetX = sideSign * (0.65 + tossFrac * 3.05);
    const serveAimZh = tossFrac >= 0.62 ? '外角' : tossFrac <= 0.36 ? '内角 T 点' : '中路';
    const targetZ = -(3.8 + servePower * 2.35);
    const flightT = (isIntentionalBHServe ? 0.92 : 0.78) - servePower * 0.24;
    const speedKmh = Math.round((isIntentionalBHServe ? 98 : 118) + servePower * 58);

    player.triggerSwing(isIntentionalBHServe ? 'BH_CROSS' : 'SERVE', apexSweet ? '#ffaa2b' : '#ffca4b');
    sfx.racketHit({ power: 0.9 + servePower * 0.3, spin: 'flat', isSmash: !isIntentionalBHServe });
    stadium.spawnImpactBurst(game.ballPos, apexSweet ? 0xff9f2e : 0xffca4b, apexSweet ? 0.2 : 0.14);
    game.hitstopTimer = apexSweet ? 0.045 : 0.03;

    game.lastHitter = 'you';
    game.phase = 'rally';
    game.rally = 1;
    game.incomingType = 'normal';
    game.aiReactTimer = DIFFICULTY[game.difficulty].aiReact;
    game.aiPlannedHit = false;
    game.aiSwingTriggered = false;
    launchBall({ start: game.ballPos.clone(), targetX, targetZ, flightTime: flightT, spin: 'flat', color: apexSweet ? '#ff9f2e' : '#ffca4b', ensureNetClear: true });
    opponent.triggerSplitStep();

    updateTelemetryHUD({ ...stroke, badge: apexSweet ? 'POWER · SERVE!' : 'FIRST · SERVE', speedKmh }, `${serveAimZh}${apexSweet ? ' · ACE!' : ''}`);
    promptText.textContent = apexSweet ? `重炮一发 · ${serveAimZh} · ${speedKmh} km/h！` : `发球 · ${serveAimZh} · ${speedKmh} km/h`;
    actionPrompt.classList.remove('strike-now');
    return;
  }

  // Case 2: Active Rally — check if ball is incoming in strike zone!
  if (game.phase !== 'rally' || game.lastHitter !== 'ai') {
    matchLog.write('swing_ignored_phase', baseLog);
    return;
  }

  // Retroactive latency compensation (capped tightly so a ball already behind you can NEVER be pulled back!)
  const latSec = Math.min(0.08, (baseLog.latencyMs || 0) / 1000);
  const ballZAtPeak = game.ballPos.z - game.ballVel.z * latSec;
  const ballXAtPeak = game.ballPos.x - game.ballVel.x * latSec;
  const sweetDz = game.incomingType === 'high_lob' ? -0.85 : game.incomingType === 'short_net' ? -1.35 : -1.85;
  const dzCur = game.ballPos.z - player.z;
  const dzPeak = ballZAtPeak - player.z;
  const dz = Math.abs(dzPeak - sweetDz) < Math.abs(dzCur - sweetDz) ? dzPeak : dzCur;
  const dx = Math.min(Math.abs(game.ballPos.x - player.x), Math.abs(ballXAtPeak - player.x));

  // TAKEBACK / ARM-LIFT GUARD (both sides + overhead lob):
  // Ignore moderate preparatory coil/lift while ball is still approaching in front,
  // without locking cooldown so the real forward stroke fires cleanly!
  const ballOnForehandSide = game.predictedIntercept.x >= player.x - 0.35;
  const ballOnBackhandSide = game.predictedIntercept.x < player.x - 0.65;
  const lobArmLift = game.incomingType === 'high_lob' && game.ballPos.y > 1.75 && stroke.side === 'backhand' && stroke.peakGyro < 980;
  const forehandTakeback = stroke.side === 'backhand' && stroke.peakGyro < 880 && ballOnForehandSide && dz < -0.55;
  const backhandTakeback = stroke.side === 'forehand' && stroke.peakGyro < 820 && ballOnBackhandSide && dz < -0.55;
  if (lobArmLift || forehandTakeback || backhandTakeback) {
    matchLog.write('backswing_guard_ignored', { ...baseLog, dz: Number(dz.toFixed(2)), dx: Number(dx.toFixed(2)), lobArmLift, forehandTakeback, backhandTakeback });
    classifier.state = 'idle';
    return;
  }

  // Realistic hitting pocket (widened cleanly during Split-Step 1.2s golden window!):
  // - Front limit: -3.1m (-3.3m on net volley) so lifting/coiling while ball is still far away never hits early
  // - Behind-player limit: +0.75m (and hard-reject if ball is already > 1.05m behind you!)
  const minFrontDz = ((game.incomingType === 'short_net' || player.z < 8.4) ? -3.3 : -3.1) - (splitBoostActive ? 0.35 : 0);
  const maxBehindDz = 0.75 + (splitBoostActive ? 0.25 : 0);
  const maxCurBehindDz = 1.05 + (splitBoostActive ? 0.25 : 0);
  const maxReachDx = 2.9 + (splitBoostActive ? 0.65 : 0);
  const inZone = (dzCur <= maxCurBehindDz && dz >= minFrontDz && dz <= maxBehindDz && dx <= maxReachDx && game.bouncesOnSide <= 1);
  if (!inZone) {
    const missReason = game.bouncesOnSide > 1
      ? 'already_bounced_twice'
      : dz < minFrontDz
        ? 'too_early_dz'
        : (dz > maxBehindDz || dzCur > 1.05)
          ? 'too_late_dz'
          : 'too_far_dx';
    matchLog.write('swing_missed_zone', { ...baseLog, dz: Number(dz.toFixed(2)), dx: Number(dx.toFixed(2)), missReason });
    // If swing was early while ball is still far away (likely arm-lift / takeback), do NOT lock out cooldown!
    if (missReason === 'too_early_dz' && dz < minFrontDz - 0.3) {
      classifier.state = 'idle';
      return;
    }
    player.triggerSwing(stroke.label, stroke.color);
    sfx.racketHit({ power: 0.3, spin: 'flat' });
    updateTelemetryHUD(stroke, missReason === 'too_early_dz' ? 'TOO EARLY' : missReason === 'too_late_dz' ? 'TOO LATE' : 'OUT OF REACH');
    return;
  }

  // Context-aware stroke refinement:
  // 1) True OVERHEAD SMASH on high balls (y >= 1.85 m) or golden high-lob opportunity!
  // 2) True NET VOLLEY when player charged into the forecourt (player.z < 8.4) or takes ball out of the air!
  const rawLabel = stroke.label;
  let effectiveSpin = stroke.spin;
  let effectiveStyle = stroke.style;
  let effectiveLabel = stroke.label;
  let effectiveColor = stroke.color;

  const isOverheadOpportunity = (game.incomingType === 'high_lob' && game.ballPos.y >= 1.55) || game.ballPos.y >= 2.05;
  const isNetVolleyOpportunity = (player.z < 8.4 || game.incomingType === 'short_net') && game.bouncesOnSide === 0;

  if (isOverheadOpportunity && stroke.side === 'forehand') {
    effectiveSpin = 'smash';
    effectiveStyle = 'smash';
    effectiveLabel = 'SMASH';
    effectiveColor = '#ff5722';
  } else if (effectiveSpin === 'smash' && !isOverheadOpportunity) {
    effectiveSpin = 'topspin';
    effectiveStyle = 'flat';
    effectiveLabel = 'FH_CROSS';
    effectiveColor = '#ff9f43';
  } else if (isNetVolleyOpportunity) {
    effectiveStyle = 'volley';
    effectiveSpin = 'flat';
    effectiveLabel = stroke.side === 'forehand' ? 'VOLLEY' : 'BH_CROSS';
    effectiveColor = '#34f5a8';
  } else if (effectiveStyle === 'volley' && game.bouncesOnSide >= 1 && player.z > 8.8) {
    effectiveStyle = 'flat';
    effectiveSpin = 'flat';
    effectiveLabel = 'FH_CROSS';
  }

  // CALIBRATED SWITCH SPORTS + NATURAL SWEEP DIRECTION LAW (centered at user's real dz = -2.05 m!):
  //   - Forehand (sweeps Right -> Left, sideDir = -1):
  //       EARLY  (dz < -2.70) -> sharp LEFT cross-court!
  //       PERFECT (-2.70..-1.40) -> clean LEFT!
  //       LATE   (dz > -1.40) -> clean RIGHT down-the-line!
  //   - Backhand (sweeps Left -> Right, sideDir = +1):
  //       EARLY  (dz < -2.70) -> sharp RIGHT cross-court!
  //       PERFECT (-2.70..-1.40) -> clean RIGHT!
  //       LATE   (dz > -1.40) -> clean LEFT down-the-line!
  const timingErr = dz - sweetDz; // negative = early, positive = late
  const absTiming = Math.abs(timingErr);
  const perfectWindow = splitBoostActive ? 0.90 : 0.65;
  let timingLabel = 'PERFECT!';
  let timingBonus = 1.12;
  if (absTiming <= perfectWindow) {
    timingLabel = splitBoostActive ? 'GOLDEN PERFECT!' : 'PERFECT!';
    timingBonus = splitBoostActive ? 1.18 : 1.14;
  } else if (timingErr < -perfectWindow) {
    timingLabel = 'EARLY';
    timingBonus = 1.02;
  } else {
    timingLabel = 'LATE';
    timingBonus = 0.96;
  }

  const sideDir = stroke.side === 'forehand' ? -1 : 1; // FH sweeps Left (-1), BH sweeps Right (+1)
  let rawAim = sideDir * 0.32 + sideDir * (-timingErr * 0.62);

  // FITNESS-FIRST RALLY CONSISTENCY:
  // Keep normal and gentle swings reliably inside the singles lines so rallies stay energetic and rewarding!
  // Only extreme reckless full-power off-timing bombs (> 2250 deg/s) risk sailing slightly long.
  const aimCap = 0.90;
  const aim = Math.max(-aimCap, Math.min(aimCap, rawAim));

  const aimDir = aim < -0.20 ? 'LEFT' : aim > 0.20 ? 'RIGHT' : 'CENTER';
  const dirArrow = aimDir === 'LEFT' ? '⬅ 左区' : aimDir === 'RIGHT' ? '➡ 右区' : '⬆ 中路';
  const dirBadge = aimDir === 'LEFT' ? '◀ LEFT' : aimDir === 'RIGHT' ? 'RIGHT ▶' : '▲ CENTER';
  const sideZh = effectiveSpin === 'smash'
    ? '★ 高压扣杀'
    : effectiveStyle === 'volley'
      ? '⚡ 网前截击'
      : stroke.side === 'forehand'
        ? (effectiveSpin === 'topspin' ? '正手上旋' : '正手')
        : (effectiveSpin === 'slice' ? '反手切削' : '反手');
  const displayBadge = effectiveSpin === 'smash'
    ? `SMASH · ${dirBadge}`
    : effectiveStyle === 'volley'
      ? `VOLLEY · ${dirBadge}`
      : `${stroke.side === 'forehand' ? 'FOREHAND' : 'BACKHAND'} · ${dirBadge}`;

  const targetX = aim * (COURT.singlesHalfW - 0.42);
  let targetZ = -(7.4 + stroke.power * 2.8);
  let flightT = 1.06 - stroke.power * 0.36;

  if (effectiveSpin === 'topspin') {
    targetZ = -(7.8 + stroke.power * 2.5); // Topspin dips cleanly inside baseline!
    flightT = 1.04 - stroke.power * 0.30;
  } else if (effectiveSpin === 'slice') {
    targetZ = -(6.6 + stroke.power * 2.6);
    flightT = 1.18 - stroke.power * 0.26;
  } else if (effectiveSpin === 'smash') {
    targetZ = -(5.4 + stroke.power * 3.2);
    flightT = 0.46 - stroke.power * 0.10; // Thunderous overhead smash!
  } else if (effectiveStyle === 'volley') {
    targetZ = -(4.4 + stroke.power * 2.8); // Crisp short angled net volley!
    flightT = 0.56 - stroke.power * 0.16;
  } else if (stroke.peakGyro > 2250 && absTiming > 1.35) {
    // Only extreme wild off-timing bombs risk sailing past the baseline.
    targetZ = -(11.7 + (stroke.peakGyro - 2250) * 0.002);
  }

  flightT = Math.max(0.38, flightT / timingBonus);
  const realSpeedKmh = Math.round((stroke.speedKmh + (effectiveSpin === 'smash' ? 28 : 0)) * timingBonus);

  // Trigger fluid protagonist IK swing + audio + impact burst + subtle hitstop!
  player.triggerSwing(effectiveLabel, effectiveColor);
  sfx.racketHit({ power: stroke.power * timingBonus, spin: effectiveSpin, isSmash: effectiveSpin === 'smash' });
  stadium.spawnImpactBurst(game.ballPos, effectiveColor, effectiveSpin === 'smash' ? 0.28 : 0.12);
  if (timingLabel === 'PERFECT!' || effectiveSpin === 'smash' || effectiveStyle === 'volley') {
    game.hitstopTimer = effectiveSpin === 'smash' ? 0.065 : 0.032;
  }

  game.lastHitter = 'you';
  game.rally++;
  game.incomingType = 'normal';
  game.aiReactTimer = DIFFICULTY[game.difficulty].aiReact;
  game.aiPlannedHit = false;
  game.aiSwingTriggered = false;
  updateScoreboard();

  launchBall({
    start: game.ballPos.clone(),
    targetX,
    targetZ,
    flightTime: flightT,
    spin: effectiveSpin,
    color: effectiveColor,
    ensureNetClear: true,
  });
  opponent.triggerSplitStep();

  updateTelemetryHUD({ ...stroke, badge: displayBadge, color: effectiveColor, speedKmh: realSpeedKmh }, `${timingLabel} · ${dirArrow}`);
  matchLog.write('player_hit_ok', {
    ...baseLog,
    rawStroke: rawLabel,
    stroke: effectiveLabel,
    aim: Number(aim.toFixed(2)),
    aimDir,
    timingLabel,
    timingErr: Number(timingErr.toFixed(2)),
    targetCourt: [Number(targetX.toFixed(2)), Number(targetZ.toFixed(2))],
    flightT: Number(flightT.toFixed(2)),
  });
  promptText.textContent = `${sideZh} ${dirArrow} · ${realSpeedKmh} km/h`;
  actionPrompt.classList.remove('strike-now');
}

function updateTelemetryHUD(stroke, timing = '') {
  shotBadge.textContent = stroke.badge;
  shotBadge.style.color = stroke.color;
  shotBadge.style.background = `${stroke.color}28`;
  shotSpeed.textContent = String(stroke.speedKmh);
  timingTag.textContent = timing;
}

function executeAIShot(isServe = false, aiStretched = false) {
  const cfg = DIFFICULTY[game.difficulty];
  const sideSign = opponent.x >= 0 ? -1 : 1;

  // Varied tactical AI shot selection: deep rallies + short net balls + defensive high lobs!
  let targetX, targetZ, flightT, spin, color, style;
  let shotType = 'normal';
  const baseFlight = cfg.aiFlightMin + Math.random() * (cfg.aiFlightMax - cfg.aiFlightMin);
  if (isServe) {
    targetX = sideSign * (game.difficulty === 'ace' ? (0.65 + Math.random() * 3.15) : (1.0 + Math.random() * 2.1));
    targetZ = 4.6 + Math.random() * 1.65;
    flightT = Math.max(0.62, baseFlight * cfg.aiServeScale);
    spin = 'flat';
    color = game.difficulty === 'ace' ? '#ff6b4a' : '#a3e635';
    style = 'SERVE';
  } else {
    const roll = Math.random();
    const triggerLob = (aiStretched && game.rally >= 2 && roll < cfg.aiLobChance) || (game.difficulty === 'casual' && game.rally >= 3 && roll < 0.12);
    const triggerShort = !triggerLob && ((aiStretched && roll < cfg.aiLobChance + cfg.aiShortChance) || (game.rally >= 2 && roll < cfg.aiShortChance));

    if (triggerLob) {
      // Defensive HIGH LOB -> stays crisp inside frame (~5.2–6.0m apex, ~1.68s hang time) for a snappy SMASH!
      shotType = 'high_lob';
      targetX = (Math.random() * 2 - 1) * 1.85;
      targetZ = 4.8 + Math.random() * 2.4;
      flightT = 1.62 + Math.random() * 0.18;
      spin = 'flat';
      color = '#ffaa2b';
      style = 'BH_SLICE';
    } else if (triggerShort) {
      // Short drop / approach ball -> pulls player forward to the net for a crisp VOLLEY!
      shotType = 'short_net';
      targetX = (Math.random() * 2 - 1) * (game.difficulty === 'ace' ? 3.1 : 2.35);
      targetZ = 2.7 + Math.random() * 1.7;
      flightT = cfg.aiShortFlight + Math.random() * 0.18;
      spin = 'slice';
      color = '#38e8ff';
      style = 'BH_SLICE';
    } else {
      // Aggressive open-court targeting (Ace paints lines & counter-punches wide!)
      const spread = cfg.aiSpread;
      const aimOpen = player.x > 0.65
        ? -(spread * 0.55 + Math.random() * spread * 0.45)
        : player.x < -0.65
          ? (spread * 0.55 + Math.random() * spread * 0.45)
          : (Math.random() < 0.5 ? -1 : 1) * (spread * 0.45 + Math.random() * spread * 0.55);
      targetX = Math.max(-COURT.singlesHalfW + 0.42, Math.min(COURT.singlesHalfW - 0.42, aimOpen));
      targetZ = game.difficulty === 'ace' ? (7.8 + Math.random() * 2.6) : (6.4 + Math.random() * 2.7);
      spin = roll < 0.62 ? 'topspin' : roll < 0.78 ? 'slice' : 'flat';
      flightT = baseFlight + (spin === 'slice' ? 0.12 : 0);
      color = game.difficulty === 'ace' ? '#ff6b4a' : '#a3e635';
      style = game.ballPos.x < opponent.x ? 'FH_CROSS' : 'BH_CROSS'; // Opponent faces +Z so right hand is -X!
    }
  }

  // Occasional unforced error on lower difficulty
  if (!isServe && shotType === 'normal' && Math.random() < cfg.aiErrorRate && game.rally >= 3) {
    targetZ = COURT.halfL + 1.4; // AI hits long -> OUT!
  }

  opponent.triggerSwing(style, color);
  sfx.racketHit({ power: shotType === 'high_lob' ? 0.45 : cfg.aiPace, spin, isSmash: isServe });
  stadium.spawnImpactBurst(game.ballPos, shotType === 'high_lob' ? 0xffaa2b : 0xa3e635, 0.09);

  game.lastHitter = 'ai';
  game.phase = 'rally';
  game.incomingType = shotType;
  game.approachMaxGyro = 0;
  game.approachMinDist = 99;
  if (isServe) game.rally = 1;
  else game.rally++;
  updateScoreboard();

  launchBall({ start: game.ballPos.clone(), targetX, targetZ, flightTime: flightT, spin, color, ensureNetClear: true });
  matchLog.write('ai_shot', {
    isServe,
    shotType,
    aiStretched,
    spin,
    targetCourt: [Number(targetX.toFixed(2)), Number(targetZ.toFixed(2))],
    flightT: Number(flightT.toFixed(2)),
    predictedBounce: [Number(game.predictedBounce.x.toFixed(2)), Number(game.predictedBounce.z.toFixed(2))],
    predictedIntercept: [Number(game.predictedIntercept.x.toFixed(2)), Number(game.predictedIntercept.z.toFixed(2))],
  });
  player.triggerSplitStep();
}

// ==================== PHYSICS & AI LOOP ====================

function stepMatch(dt) {
  if (game.hitstopTimer > 0) {
    game.hitstopTimer = Math.max(0, game.hitstopTimer - dt);
    return;
  }

  game.phaseTimer += dt;
  const cfg = DIFFICULTY[game.difficulty];
  opponent.maxSpeed = cfg.aiSpeed;

  if (game.phase === 'point_over') {
    if (game.phaseTimer >= 2.15) setupNextPoint();
    return;
  }

  if (game.phase === 'serve_ready') {
    if (game.server === 'ai') {
      game.ballPos.set(opponent.x + 0.18, 1.35 + Math.sin(game.phaseTimer * 3) * 0.08, opponent.z + 0.35);
      if (game.phaseTimer >= 1.25) {
        game.ballPos.set(opponent.x, 2.25, opponent.z + 0.4);
        executeAIShot(true);
      }
    } else {
      game.ballPos.set(player.x - 0.18, 1.12, player.z - 0.35);
    }
    return;
  }

  if (game.phase === 'serve_toss') {
    game.ballVel.y += GRAVITY * 0.72 * dt;
    game.ballPos.addScaledVector(game.ballVel, dt);
    if (game.ballPos.y <= 1.0 && game.ballVel.y < 0) {
      // Catch dropped toss cleanly and let user toss again
      game.phase = 'serve_ready';
      player.setPrep('ready');
      promptText.textContent = '球已接住 · 按语音键重新抛球发球';
      actionPrompt.classList.remove('strike-now');
    }
    return;
  }

  // Active rally ball simulation
  const prevZ = game.ballPos.z;
  const gEff = spinGravity(game.ballSpin);
  game.ballVel.y += gEff * dt;
  game.ballPos.addScaledVector(game.ballVel, dt);
  stadium.pushTrailPoint(game.ballPos);

  // Net collision check
  if ((prevZ > 0 && game.ballPos.z <= 0) || (prevZ < 0 && game.ballPos.z >= 0)) {
    if (game.ballPos.y < COURT.netHCenter - 0.02) {
      sfx.netCord();
      game.ballVel.z *= -0.25;
      game.ballVel.y = 0.8;
      awardPoint(game.lastHitter === 'you' ? 'ai' : 'you', 'NET!', '下网失误');
      return;
    }
  }

  // Ground bounce check
  if (game.ballPos.y <= 0.115 && game.ballVel.y < 0) {
    game.ballPos.y = 0.115;
    const onAiSide = game.ballPos.z < 0;
    const onPlayerSide = game.ballPos.z > 0;
    const expectedReceiverSide = (game.lastHitter === 'you' && onAiSide) || (game.lastHitter === 'ai' && onPlayerSide);

    sfx.courtBounce(Math.min(1, Math.abs(game.ballVel.y) / 9));

    if (game.bouncesOnSide === 0) {
      // First bounce — check IN / OUT!
      const inSinglesX = Math.abs(game.ballPos.x) <= COURT.singlesHalfW + 0.14;
      const inLength = Math.abs(game.ballPos.z) <= COURT.halfL + 0.16;
      if (!expectedReceiverSide || !inSinglesX || !inLength) {
        awardPoint(game.lastHitter === 'you' ? 'ai' : 'you', 'OUT!', '出界');
        return;
      }
      game.bouncesOnSide = 1;
      const cor = game.ballSpin === 'topspin' ? 0.80 : game.ballSpin === 'slice' ? 0.56 : 0.72;
      const horizDamp = game.ballSpin === 'topspin' ? 0.88 : game.ballSpin === 'slice' ? 0.70 : 0.78;
      game.ballVel.y = Math.abs(game.ballVel.y) * cor;
      game.ballVel.z *= horizDamp;
      game.ballVel.x *= horizDamp;
    } else {
      // Second bounce! Receiver failed to return -> Hitter wins a clean WINNER / ACE!
      const winner = game.lastHitter;
      const label = winner === 'you' ? (game.rally === 1 ? 'ACE!' : 'WINNER!') : 'MISS';
      const detail = winner === 'you' ? '对手没追上 · 漂亮制胜分！' : '未挥拍漏球';
      awardPoint(winner, label, detail);
      return;
    }
  }

  // Player & Opponent athletic court positioning!
  const nowStep = performance.now();
  const isFootworkPro = game.footworkMode === 'footwork';
  const splitBoostActive = isFootworkPro && nowStep < footwork.splitBoostUntil;

  // Decay walk intensity cleanly when no live/sim IMU stream is feeding samples
  if (nowStep - footwork.lastSampleMs > 380) {
    footwork.walkIntensity = Math.max(0, footwork.walkIntensity - dt * 2.4);
  }
  const effWalk = Math.max(
    footwork.walkIntensity,
    nowStep < footwork.holdoverUntil ? footwork.holdoverIntensity : 0
  );

  // Keyboard manual footwork vector in Footwork PRO mode (WASD / Arrow keys)
  let kbMoveX = 0;
  let kbMoveZ = 0;
  if (isFootworkPro) {
    if (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft')) kbMoveX -= 1;
    if (keysHeld.has('KeyD') || keysHeld.has('ArrowRight')) kbMoveX += 1;
    if (keysHeld.has('KeyW') || keysHeld.has('ArrowUp')) kbMoveZ -= 1;
    if (keysHeld.has('KeyS') || keysHeld.has('ArrowDown')) kbMoveZ += 1;
  }
  const kbMoving = kbMoveX !== 0 || kbMoveZ !== 0;

  if (isFootworkPro) {
    // Footwork PRO speed: low auto-drift (~2.6 m/s), stepping/running dynamically boosts up to 9.6 m/s!
    // Split-step bonus multiplies burst speed by 1.4x for 1.2s!
    const baseSpeed = kbMoving ? 8.6 : (2.6 + effWalk * 7.0);
    player.maxSpeed = baseSpeed * (splitBoostActive ? 1.4 : 1.0);
    footwork.currentMaxSpeed = player.maxSpeed;
  } else {
    player.maxSpeed = 7.6;
    footwork.currentMaxSpeed = 7.6;
  }

  // Helper: apply wrist yaw-free roll/pitch steering cleanly on top of natural ball tracking
  const applyFootworkSteering = (baseTx, baseTz, recovering = false) => {
    if (!isFootworkPro) return [baseTx, baseTz];
    if (kbMoving) {
      const len = Math.hypot(kbMoveX, kbMoveZ) || 1;
      const nx = kbMoveX / len;
      const nz = kbMoveZ / len;
      return [
        Math.max(-5.4, Math.min(5.4, player.x + nx * 2.4)),
        Math.max(4.4, Math.min(12.2, player.z + nz * 2.4)),
      ];
    }
    const rawRoll = footwork.roll;
    const rollDz = Math.abs(rawRoll) < 0.10 ? 0 : Math.sign(rawRoll) * Math.min(1, (Math.abs(rawRoll) - 0.10) / 0.70);
    const rollBias = rollDz * 3.8; // ±3.8m yaw-free lateral tilt steering

    let tx = baseTx;
    if (Math.abs(rollDz) > 0.01) {
      if (recovering) {
        tx = Math.max(-5.2, Math.min(5.2, rollDz * 4.4));
      } else {
        // Empower lateral steer cleanly while still helping track incoming shots!
        const steerBlend = Math.min(0.45, Math.abs(rollDz) * 0.45);
        tx = Math.max(-5.4, Math.min(5.4, baseTx * (1 - steerBlend) + rollBias));
      }
    }

    let tz = baseTz;
    const pitch = footwork.pitch;
    if (pitch > 0.25 && (effWalk > 0.14 || game.simActive)) {
      // Forward pitch (> 0.25) + stepping charges the net (up to z ~ 5.2 for volley!)
      const netU = Math.max(0, Math.min(1, (pitch - 0.25) / 0.35));
      tz = baseTz + (5.2 - baseTz) * netU;
    } else if (pitch < -0.22) {
      // Leaning back retreats smoothly to deep baseline (z ~ 11.8)
      const backU = Math.max(0, Math.min(1, (-pitch - 0.22) / 0.35));
      tz = baseTz + (11.8 - baseTz) * backU;
    }
    return [tx, Math.max(4.4, Math.min(12.2, tz))];
  };

  if (game.lastHitter === 'ai') {
    // Ball coming to YOU: protagonist sprints to baseline, charges net on short balls, or sets under high lobs!
    let tx, tz;
    if (game.incomingType === 'high_lob') {
      tx = Math.max(-4.6, Math.min(4.6, game.predictedBounce.x - 0.25));
      tz = Math.max(4.4, Math.min(9.5, game.predictedBounce.z + 0.55));
    } else if (game.incomingType === 'short_net') {
      const offset = game.predictedBounce.x >= player.x ? -0.35 : 0.35;
      tx = Math.max(-4.8, Math.min(4.8, game.predictedBounce.x + offset));
      tz = Math.max(3.6, Math.min(7.5, game.predictedBounce.z + 0.85));
    } else {
      const offset = game.predictedIntercept.x >= player.x ? -0.38 : 0.38;
      tx = Math.max(-5.2, Math.min(5.2, game.predictedIntercept.x + offset));
      tz = Math.max(7.8, Math.min(12.2, game.predictedIntercept.z + 0.45));
    }
    const [finalTx, finalTz] = applyFootworkSteering(tx, tz, false);
    player.setTarget(finalTx, finalTz);
    // Opponent recovers smoothly toward far center baseline (slower if stretched)
    opponent.setTarget(opponent.x * 0.42, -10.8);

    // Live preparation stance from StickS3 (if player coils early) OR natural ball-side anticipation
    const inStrikeWindow = game.ballPos.z >= player.z - 3.1 && game.ballPos.z <= player.z + 0.75;
    if (classifier.prepSide !== 'ready') {
      player.setPrep(classifier.prepSide);
    } else if (game.ballPos.z > 1.8) {
      player.setPrep(game.incomingType === 'high_lob' ? 'forehand' : game.predictedIntercept.x >= player.x ? 'forehand' : 'backhand');
    }

    const markerMode = game.incomingType === 'high_lob' ? 'smash' : game.incomingType === 'short_net' ? 'net' : 'normal';
    stadium.setLandingMarker(game.predictedBounce.x, game.predictedBounce.z, game.bouncesOnSide === 0 || inStrikeWindow, inStrikeWindow, markerMode);
    if (game.incomingType === 'high_lob') {
      promptText.textContent = inStrikeWindow ? '★ 机会高球！立刻高压扣杀！' : '★ 对手挑高球！准备头顶扣杀！';
      actionPrompt.classList.toggle('strike-now', inStrikeWindow);
    } else if (game.incomingType === 'short_net') {
      promptText.textContent = inStrikeWindow ? '⚡ 网前机会球！挥拍截击！' : '⚡ 对手放短球！冲上网前准备截击！';
      actionPrompt.classList.toggle('strike-now', inStrikeWindow);
    } else if (inStrikeWindow) {
      promptText.textContent = splitBoostActive ? '⚡ SPLIT-STEP 甜区扩大 · 现在挥拍！' : '现在挥拍！';
      actionPrompt.classList.add('strike-now');
    } else {
      promptText.textContent = isFootworkPro
        ? (effWalk > 0.25 ? '🏃 踏步冲刺到位中 · 准备挥拍！' : '对手来球 · 踏步加速 / 倾角跑位 / 垫步爆发')
        : '对手来球 · 做好引拍准备';
      actionPrompt.classList.remove('strike-now');
    }
  } else {
    // Ball flying toward AI Opponent: protagonist recovers smoothly toward center baseline
    const [recTx, recTz] = applyFootworkSteering(player.x * 0.25, 10.7, true);
    player.setTarget(recTx, recTz);
    player.setPrep('ready');
    stadium.setLandingMarker(game.predictedBounce.x, game.predictedBounce.z, game.bouncesOnSide === 0, false, 'normal');

    // Human-like AI reaction delay before sprinting toward your shot!
    if (game.aiReactTimer > 0) {
      game.aiReactTimer = Math.max(0, game.aiReactTimer - dt);
    } else {
      const aiTargetX = Math.max(-5.8, Math.min(5.8, game.predictedIntercept.x));
      const aiDeepCap = game.difficulty === 'ace' ? -14.2 : game.difficulty === 'pro' ? -13.2 : -12.0;
      const aiTargetZ = Math.max(aiDeepCap, Math.min(-5.6, game.predictedIntercept.z - 0.25));
      opponent.setTarget(aiTargetX, aiTargetZ);
    }
    if (game.ballPos.z < -2.0) {
      opponent.setPrep(game.predictedIntercept.x < opponent.x ? 'forehand' : 'backhand');
    }

    // Check if AI physically reached the ball in time to return it!
    // Pro/Ace AI can defend deep behind the baseline and even take rising balls cleanly!
    const aiDistX = Math.abs(game.ballPos.x - opponent.x);
    const aiDistZ = Math.abs(game.ballPos.z - opponent.z);
    const aiZReach = game.difficulty === 'ace' ? 2.4 : game.difficulty === 'pro' ? 2.0 : 1.65;
    const canHalfVolley = game.difficulty === 'ace' && game.bouncesOnSide === 0 && game.ballPos.z <= opponent.z + 1.0 && game.ballPos.z >= opponent.z - 0.9 && game.ballPos.y <= 1.75;
    if ((game.bouncesOnSide === 1 || canHalfVolley) && game.ballPos.z <= opponent.z + 1.4 && game.ballPos.z >= opponent.z - aiZReach && aiDistX <= cfg.aiReach && aiDistZ <= aiZReach) {
      const aiStretched = aiDistX >= cfg.aiReach * 0.62 || Math.hypot(opponent.vx, opponent.vz) > cfg.aiSpeed * 0.78;
      executeAIShot(false, aiStretched);
    }
  }

  // Out of arena safety cap
  if (Math.abs(game.ballPos.z) > 19 || Math.abs(game.ballPos.x) > 15) {
    const winner = game.bouncesOnSide >= 1 ? game.lastHitter : (game.lastHitter === 'you' ? 'ai' : 'you');
    awardPoint(winner, winner === 'you' ? 'WINNER!' : 'OUT!', '');
  }
}

// ==================== LIVING-ROOM 2-STEP WIZARD & PAUSE MENU ====================

const DIFF_ORDER = ['casual', 'pro', 'ace'];
const PAUSE_ITEMS = [
  { id: 'resume', label: '▶ 继续比赛' },
  { id: 'grip', label: '🎯 重新调握姿 / 换难度' },
  { id: 'restart', label: '↺ 重新开局' },
  { id: 'lobby', label: '← 返回游戏大厅' },
];

let menuMode = 'grip'; // 'grip' | 'difficulty' | 'pause' | null
let pauseFocusIndex = 0;
let lastKnownDevices = [];
let lastBridgeStatus = 'connecting';
let lastBridgeLabel = '正在连接本机 VoiceStick…';

function setDifficulty(nextDiff, announce = false) {
  if (!DIFFICULTY[nextDiff]) return;
  game.difficulty = nextDiff;
  if (hudDiffLabel) hudDiffLabel.textContent = DIFFICULTY[nextDiff].label;
  if (diffCardsEl) {
    diffCardsEl.querySelectorAll('.diff-card').forEach((card) => {
      card.classList.toggle('focused', card.dataset.diff === nextDiff);
    });
  }
  matchLog.write('difficulty_changed', { difficulty: game.difficulty });
  if (announce) showCallout(`难度：${DIFFICULTY[game.difficulty].label}`, '', 900);
}

function resetMatchScores() {
  game.gamesYou = 0;
  game.gamesAi = 0;
  game.ptsYou = 0;
  game.ptsAi = 0;
  game.server = 'you';
  game.rally = 0;
  updateScoreboard();
  setupNextPoint();
}

function exitToLobby() {
  try {
    bridge.releaseDevices();
  } catch {
    // ignore
  }
  window.location.href = '../';
}

function updateMenuStatusBanner() {
  const browser = detectBrowserSupport();
  let cls = 'wizard-status';
  let text = lastBridgeLabel || '未连接设备 · 也可直接按空格键试玩';

  if (!browser.supported) {
    cls = 'wizard-status warn';
    text = `当前浏览器（${browser.name}）拦截本机连接，建议用 Chrome 或 Edge 打开`;
  } else if (lastBridgeStatus === 'auth_required') {
    cls = 'wizard-status warn';
    text = '请在电脑弹出的 VoiceStick 授权窗口中点击「允许」…';
  } else if (lastBridgeStatus === 'auth_denied') {
    cls = 'wizard-status warn';
    text = '已拒绝授权，请刷新重新授权或用键盘试玩';
  } else if (game.streamingLive && game.boundDeviceName) {
    cls = 'wizard-status live';
    text = menuMode === 'grip'
      ? `● ${game.boundDeviceName} 已连接 · 转动手腕核对球拍朝向，确认后按语音键`
      : `● ${game.boundDeviceName} 已就绪 · 左右挥手切换，按语音键确认`;
  } else if (lastKnownDevices.length > 0) {
    cls = 'wizard-status warn';
    text = `检测到 ${lastKnownDevices.length} 台 6 轴设备 · 轻挥一次绑定球拍`;
  }

  if (gripStatusEl) {
    gripStatusEl.className = cls;
    gripStatusEl.textContent = text;
  }
  if (pauseStatusEl) {
    pauseStatusEl.className = cls;
    pauseStatusEl.textContent = text;
  }
}

function renderPauseMenu() {
  if (!pauseMenuListEl) return;
  pauseFocusIndex = ((pauseFocusIndex % PAUSE_ITEMS.length) + PAUSE_ITEMS.length) % PAUSE_ITEMS.length;
  pauseMenuListEl.innerHTML = '';
  PAUSE_ITEMS.forEach((item, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pause-menu-item${idx === pauseFocusIndex ? ' focused' : ''}`;
    btn.textContent = item.label;
    btn.addEventListener('mouseenter', () => {
      pauseFocusIndex = idx;
      pauseMenuListEl.querySelectorAll('.pause-menu-item').forEach((el, i) => {
        el.classList.toggle('focused', i === idx);
      });
    });
    btn.addEventListener('click', () => {
      pauseFocusIndex = idx;
      activatePauseItem(item.id);
    });
    pauseMenuListEl.appendChild(btn);
  });
}

function renderRemoteMenu() {
  if (stageGripEl) stageGripEl.hidden = menuMode !== 'grip';
  if (stageDiffEl) stageDiffEl.hidden = menuMode !== 'difficulty';
  if (stagePauseEl) stagePauseEl.hidden = menuMode !== 'pause';

  const inPreMatchWizard = menuMode === 'grip' || menuMode === 'difficulty';
  if (scoreboardPill) scoreboardPill.hidden = inPreMatchWizard;
  if (actionPrompt) actionPrompt.hidden = menuMode !== null;

  if (menuMode === 'grip') {
    player.setPosition(0, 11.4);
    player.setPrep('ready');
  } else if (menuMode === 'difficulty') {
    setDifficulty(game.difficulty, false);
  } else if (menuMode === 'pause') {
    renderPauseMenu();
  }
  updateMenuStatusBanner();
}

function openMenu(mode) {
  menuMode = mode;
  if (mode === 'pause') pauseFocusIndex = 0;
  poseTracker.recenterYaw();
  waveNav.reset();
  renderRemoteMenu();
}

function closeMenu() {
  if (!game.boundDeviceId && lastKnownDevices.length === 1) {
    bridge.assignDevice(lastKnownDevices[0].id, 'racket');
  }
  menuMode = null;
  poseTracker.recenterYaw();
  waveNav.reset();
  renderRemoteMenu();
}

function confirmGripAndProceed() {
  sfx.ensure();
  poseTracker.recenter();
  walkClassifier.calibrateGrip?.();
  if (!game.boundDeviceId && lastKnownDevices.length === 1) {
    bridge.assignDevice(lastKnownDevices[0].id, 'racket');
  }
  openMenu('difficulty');
}

function startMatchWithDifficulty() {
  sfx.ensure();
  poseTracker.recenterYaw();
  resetMatchScores();
  closeMenu();
}

function activatePauseItem(id) {
  sfx.ensure();
  switch (id) {
    case 'resume':
      closeMenu();
      break;
    case 'grip':
      openMenu('grip');
      break;
    case 'restart':
      resetMatchScores();
      closeMenu();
      break;
    case 'lobby':
      exitToLobby();
      break;
  }
}

// 100% Bounce-Free Gravity Tilt-Pulse Menu Navigator (NO gyro velocity!):
// With thumb on the front voice button (screen facing you):
//   - Tilt wrist RIGHT (~25°, rollX >= +0.42) -> steps RIGHT (+1) ONCE
//   - Return wrist upright (|rollX| < 0.22)   -> re-arms cleanly (NEVER crosses -0.42, ZERO bounce-back!)
//   - Tilt wrist LEFT  (~25°, rollX <= -0.42) -> steps LEFT  (-1) ONCE
//   - Return wrist upright (|rollX| < 0.22)   -> re-arms cleanly!
const waveNav = {
  armed: true,
  neutralSinceMs: 0,
  lastStepMs: 0,
  lastButtonMs: 0,
  reset() {
    this.armed = true;
    this.neutralSinceMs = 0;
    this.lastStepMs = performance.now();
  },
  pushSample(sample) {
    if (menuMode !== 'difficulty' && menuMode !== 'pause') return;
    const now = performance.now();
    // Direct body-frame gravity roll (100% Yaw-free, 100% drift-free):
    // In racket frame (a[1], -a[0], a[2]): upright = (0, +1, 0);
    // Tilt top RIGHT -> a_racket.x < 0, so rollRight = -a_racket.x / |a| > 0!
    // Tilt top LEFT  -> a_racket.x > 0, so rollRight = -a_racket.x / |a| < 0!
    const ax = sample.accel[1];
    const ay = -sample.accel[0];
    const az = sample.accel[2];
    const mag = Math.hypot(ax, ay, az);
    // Ignore strong linear shakes; read clean gravity tilt only
    if (mag < 0.7 || mag > 1.45) return;
    const rollRight = -ax / mag;

    if (!this.armed) {
      if (Math.abs(rollRight) < 0.22) {
        if (!this.neutralSinceMs) this.neutralSinceMs = now;
        if (now - this.neutralSinceMs >= 100 && now - this.lastStepMs >= 320) {
          this.armed = true;
        }
      } else {
        this.neutralSinceMs = 0;
      }
      return;
    }

    if (now - this.lastStepMs < 320) return;

    let delta = 0;
    if (rollRight <= -0.42) {
      delta = -1; // tilted LEFT -> move left
    } else if (rollRight >= 0.42) {
      delta = 1; // tilted RIGHT -> move right
    }
    if (!delta) return;

    this.armed = false;
    this.neutralSinceMs = 0;
    this.lastStepMs = now;
    stepMenuByDelta(delta);
  },
  pushButton(button) {
    const now = performance.now();
    if (now - this.lastButtonMs < 260) return;
    this.lastButtonMs = now;

    if (menuMode === 'grip') {
      if (button === 'primary') confirmGripAndProceed();
      else if (button === 'secondary') exitToLobby();
    } else if (menuMode === 'difficulty') {
      if (button === 'primary') startMatchWithDifficulty();
      else if (button === 'secondary') openMenu('grip');
    } else if (menuMode === 'pause') {
      if (button === 'primary') {
        const item = PAUSE_ITEMS[pauseFocusIndex];
        if (item) activatePauseItem(item.id);
      } else if (button === 'secondary') {
        closeMenu();
      }
    }
  },
};

function stepMenuByDelta(delta) {
  if (menuMode === 'difficulty') {
    const curIdx = DIFF_ORDER.indexOf(game.difficulty);
    const nextIdx = Math.max(0, Math.min(DIFF_ORDER.length - 1, curIdx + delta));
    if (nextIdx !== curIdx) {
      setDifficulty(DIFF_ORDER[nextIdx], false);
    }
  } else if (menuMode === 'pause') {
    pauseFocusIndex = (pauseFocusIndex + delta + PAUSE_ITEMS.length) % PAUSE_ITEMS.length;
    renderPauseMenu();
  }
}

// ==================== WEBSOCKET STICK S3 BRIDGE ====================

let hadConnectedOnce = false;
let disconnectBannerActive = false;

function updateWsAlertBanner(status, label) {
  if (!wsAlertBanner || !wsAlertText) return;
  if (status === 'connected') {
    wsAlertBanner.hidden = true;
    disconnectBannerActive = false;
    return;
  }
  if (status === 'auth_required') {
    wsAlertBanner.hidden = false;
    wsAlertBanner.className = 'ws-alert-banner warn';
    wsAlertText.textContent = '请在电脑弹出的 VoiceStick 授权窗口中点击「允许」';
    if (wsAlertRetry) wsAlertRetry.hidden = true;
    return;
  }
  if (status === 'auth_denied' || status === 'superseded' || status === 'disconnected') {
    disconnectBannerActive = true;
    wsAlertBanner.hidden = false;
    wsAlertBanner.className = 'ws-alert-banner';
    wsAlertText.textContent =
      status === 'auth_denied'
        ? '已拒绝此网站访问本机 VoiceStick'
        : status === 'superseded'
          ? '体感连接已被另一个浏览器标签页接管'
          : hadConnectedOnce
            ? '与本机 VoiceStick 连接已断开，正在自动重连…'
            : '未检测到本机 VoiceStick App，正在重连…（可用键盘试玩）';
    if (wsAlertRetry) wsAlertRetry.hidden = false;
    return;
  }
  if (disconnectBannerActive && (status === 'connecting' || status === 'handshaking')) {
    wsAlertBanner.hidden = false;
    wsAlertBanner.className = 'ws-alert-banner warn';
    wsAlertText.textContent =
      status === 'handshaking' ? '正在重新验证授权…' : '正在尝试重连本机 VoiceStick…';
    if (wsAlertRetry) wsAlertRetry.hidden = false;
  }
}

const bridge = new MotionBridgeClient({
  wsUrl: WS_URL,
  onStatus(status, label) {
    lastBridgeStatus = status;
    lastBridgeLabel = label;

    if (status === 'connected') {
      const wasDisconnected = hadConnectedOnce && disconnectBannerActive;
      hadConnectedOnce = true;
      sensorDot.className = 'sensor-dot live';
      if (!game.streamingLive) sensorStatus.textContent = label;
      updateWsAlertBanner(status, label);
      if (wasDisconnected && menuMode === null) {
        showCallout('已重新连接', '轻挥球拍即可恢复体感', 1500);
      }
      updateMenuStatusBanner();
      return;
    }

    if (status === 'disconnected' || status === 'auth_denied' || status === 'superseded') {
      const wasLive = game.streamingLive;
      game.streamingLive = false;
      game.boundDeviceId = null;
      game.boundDeviceName = null;
      game.hz = 0;
      lastKnownDevices = [];

      sensorDot.className = 'sensor-dot err';
      sensorStatus.textContent = label;
      kbHint.hidden = false;
      updateWsAlertBanner(status, label);

      if (wasLive && menuMode === null) {
        showCallout(
          status === 'superseded' ? '连接被接管' : '连接已断开',
          status === 'superseded' ? '另一个标签页正在使用 VoiceStick' : '与本机 VoiceStick 断开，正在重连…',
          2400
        );
        promptText.textContent = '与本机 VoiceStick 连接已断开，重连中…（也可按空格键继续）';
      }
      if (wasLive) {
        renderRemoteMenu();
      } else {
        updateMenuStatusBanner();
      }
      return;
    }

    sensorDot.className = 'sensor-dot';
    if (!game.streamingLive) sensorStatus.textContent = label;
    kbHint.hidden = game.streamingLive;
    updateWsAlertBanner(status, label);
    updateMenuStatusBanner();
  },
  onRoster(roster) {
    lastKnownDevices = Array.isArray(roster.devices) ? roster.devices : [];
    const racketId = roster.assignments?.racket || null;
    const streamingSet = new Set(roster.streaming || []);
    const live = Boolean(racketId && streamingSet.has(racketId));
    const dev = lastKnownDevices.find((d) => d.id === racketId);

    // Auto-bind first available 6-axis device immediately on entry so buttons & Grip Check work without needing a swing first!
    if (!racketId && lastKnownDevices.length >= 1) {
      bridge.assignDevice(lastKnownDevices[0].id, 'racket');
    }

    const wasLive = game.streamingLive;
    game.boundDeviceId = racketId;
    game.boundDeviceName = dev ? dev.name : null;
    game.streamingLive = live;
    kbHint.hidden = live;
    sensorDot.className = `sensor-dot ${live ? 'live' : ''}`;

    if (live && dev) {
      sensorStatus.textContent = `${dev.name} · ${game.hz || 95} Hz`;
      if (game.phase === 'serve_ready' && game.server === 'you') {
        promptText.textContent = '已绑定球拍 · 按语音键抛球，再挥拍发球！';
      }
    } else if (lastKnownDevices.length) {
      sensorStatus.textContent = '轻挥 StickS3 绑定球拍';
      promptText.textContent = '拿稳 StickS3 轻挥一次绑定为球拍';
    } else {
      sensorStatus.textContent = '键盘试玩模式';
    }
    if (wasLive !== live) {
      renderRemoteMenu();
    } else {
      updateMenuStatusBanner();
    }
  },
  onSample(sample) {
    // If synthetic testbench is running, ignore bridge samples to keep timelines cleanly isolated
    if (game.simActive) return;

    game.sampleCounter++;
    const now = performance.now();
    if (now - game.hzTimer >= 1000) {
      game.hz = Math.round((game.sampleCounter * 1000) / (now - game.hzTimer));
      game.sampleCounter = 0;
      game.hzTimer = now;
      if (game.streamingLive && game.boundDeviceName) {
        sensorStatus.textContent = `${game.boundDeviceName} · ${game.hz} Hz`;
      }
    }

    handleImuSample(sample, false);
  },
  onButton({ deviceId, button, action }) {
    if (action !== 'down') return;
    if (game.boundDeviceId && deviceId.toUpperCase() !== game.boundDeviceId.toUpperCase()) return;

    if (menuMode !== null) {
      waveNav.pushButton(button);
      return;
    }

    const now = performance.now();
    if (now - game.lastButtonMs < 280) return;
    game.lastButtonMs = now;

    if (button === 'secondary') {
      openMenu('pause');
      return;
    }
    if (button !== 'primary') return;

    if (game.phase === 'serve_ready' && game.server === 'you') {
      triggerPlayerServeToss();
    } else if (game.phase === 'point_over') {
      setupNextPoint();
    }
  },
  onIdentify(deviceId) {
    if (!game.boundDeviceId) {
      bridge.assignDevice(deviceId, 'racket');
    }
  },
});

// ==================== UNIFIED 100Hz IMU PIPELINE (WALK vs WAVE DECOUPLING) ====================

function handleImuSample(sample, isSim = false) {
  const now = performance.now();
  const wf = walkClassifier.push(sample);
  poseTracker.update(sample);

  let swingFiredThisSample = false;
  if (wf) {
    footwork.latest = wf;
    footwork.lastSampleMs = now;
    footwork.walkIntensity = wf.walkIntensity;
    footwork.roll = wf.roll;
    footwork.pitch = wf.pitch;

    // Split-step bonus detection in Footwork PRO mode (ignore continuous sprint-jog vertical bounces!)
    if (
      wf.splitStepEvent &&
      wf.state !== 'running' &&
      !(isSim && game.simMode === 'jog') &&
      game.footworkMode === 'footwork' &&
      menuMode === null
    ) {
      triggerFootworkSplitStep(isSim ? 'sim' : 'imu');
    }
  }

  // Zero false swings while walking / jogging / natural 2:1 arm-swing walking / sustained hand-waving:
  // Guard BEFORE calling classifier.push(sample) so heel strikes and 2:1 arm swings NEVER fire a racket swing!
  const walkGuardActive = Boolean(wf) && (
    (wf.harmonicLock2to1 && wf.gMag < 480) ||
    ((wf.isWalking || wf.stepEvent || wf.splitStepEvent || wf.isolatedHeelJerk >= 7.5) && wf.gMag < 440) ||
    (wf.isWaving && wf.gMag < 680)
  );

  // Allow test-swings right on Step 1 Grip Check so user can feel forehand/backhand swing immediately!
  if (menuMode === 'grip') {
    if (!walkGuardActive) {
      const testStroke = classifier.push(sample);
      if (testStroke) {
        swingFiredThisSample = true;
        player.triggerSwing(testStroke.label, testStroke.color);
        sfx.ensure();
        sfx.racketHit({ power: 0.45, spin: testStroke.spin });
      }
    } else if (classifier.state === 'tracking_peak') {
      classifier.state = 'idle';
      classifier.peakMag = 0;
    }
    pushScopeSample(wf, swingFiredThisSample);
    return;
  }

  if (menuMode !== null) {
    if (!isSim) waveNav.pushSample(sample);
    pushScopeSample(wf, false);
    return;
  }

  const gMag = Math.hypot(sample.gyro[0], sample.gyro[1], sample.gyro[2]);
  if (game.phase === 'rally' && game.lastHitter === 'ai') {
    if (gMag > game.approachMaxGyro) game.approachMaxGyro = gMag;
    const d = Math.hypot(game.ballPos.x - player.x, game.ballPos.z - player.z);
    if (d < game.approachMinDist) game.approachMinDist = d;
  }

  if (walkGuardActive) {
    if (classifier.state === 'tracking_peak') {
      classifier.state = 'idle';
      classifier.peakMag = 0;
    }
    if (gMag >= 240) footwork.guardBlockedSwings++;
  } else {
    const stroke = classifier.push(sample);
    if (stroke) {
      swingFiredThisSample = true;
      executePlayerStroke(stroke);
    }
  }

  pushScopeSample(wf, swingFiredThisSample);
}

function pushScopeSample(wf, swingFired = false) {
  if (!wf) return;
  const flash = swingFired || footwork.pendingSwingFlash;
  footwork.pendingSwingFlash = false;
  footwork.scopeBuf.push({
    aVert: wf.aVert,
    gMag: wf.gMag,
    step: Boolean(wf.stepEvent),
    split: Boolean(wf.splitStepEvent),
    swing: flash,
  });
  if (footwork.scopeBuf.length > footwork.scopeMax) {
    footwork.scopeBuf.shift();
  }
}

// ==================== BUILT-IN 100Hz SYNTHETIC IMU TESTBENCH ====================

const simImu = new SyntheticWalkWaveIMU((sample) => {
  // Enforce strictly increasing deviceMs so no 100Hz sample is dropped on timer jitter
  const devMs = Math.max(footwork.lastSimDeviceMs + 10, sample.deviceMs);
  footwork.lastSimDeviceMs = devMs;
  handleImuSample({ ...sample, deviceMs: devMs }, true);
});

function setSimButtonHighlight(mode) {
  if (!fwSimButtonsEl) return;
  fwSimButtonsEl.querySelectorAll('.fw-sim-btn').forEach((btn) => {
    const m = btn.dataset.sim;
    const isOneShot = m === 'split_step' || m === 'forehand';
    btn.classList.toggle('active', !isOneShot && m === mode);
  });
}

function startSimIfNeeded(defaultMode = 'idle') {
  if (!game.simActive) {
    game.simActive = true;
    footwork.lastSimDeviceMs = 0;
    walkClassifier.prevDeviceMs = null;
    poseTracker.prevTimeMs = null;
    classifier.reset();
    simImu.setMode(defaultMode);
    simImu.setTilt(
      parseFloat(fwTiltRollInput?.value || '0') || 0,
      parseFloat(fwTiltPitchInput?.value || '0') || 0
    );
    simImu.start();
  }
}

function stopSimMode() {
  simImu.stop();
  game.simActive = false;
  game.simMode = 'off';
  walkClassifier.prevDeviceMs = null;
  poseTracker.prevTimeMs = null;
  footwork.walkIntensity = 0;
  footwork.roll = 0;
  footwork.pitch = 0;
  setSimButtonHighlight('off');
}

function setDrawerOpen(open) {
  footwork.drawerOpen = Boolean(open);
  if (footworkDrawerEl) footworkDrawerEl.hidden = !footwork.drawerOpen;
  if (btnScopeToggle) btnScopeToggle.classList.toggle('open', footwork.drawerOpen);
}

function updateFootworkHUD(now) {
  const isPro = game.footworkMode === 'footwork';
  const splitActive = isPro && now < footwork.splitBoostUntil;
  const wf = footwork.latest;
  const liveFresh = now - footwork.lastSampleMs < 600;
  const spd = footwork.currentMaxSpeed;

  // Compact telemetry card footwork strip
  if (fwHudRow) {
    fwHudRow.hidden = false;
    if (fwHudStateEl) {
      fwHudStateEl.textContent = isPro
        ? `${shortWalkStateZh(liveFresh ? wf : null)} · ${spd.toFixed(1)} m/s`
        : '经典自动跑位 · 7.6 m/s';
    }
    if (fwHudBarFill) {
      const pct = isPro
        ? Math.max(12, Math.min(100, ((spd - 2.0) / 8.5) * 100))
        : 76;
      fwHudBarFill.style.width = `${pct.toFixed(0)}%`;
      fwHudBarFill.classList.toggle('boost', splitActive);
    }
    if (fwHudSplitBadge) {
      fwHudSplitBadge.hidden = !splitActive;
    }
  }

  // Throttle drawer pill DOM updates (~15 Hz)
  if (!footwork.drawerOpen || now - footwork.lastHudUpdateMs < 65) return;
  footwork.lastHudUpdateMs = now;

  if (fwSourcePill) {
    if (game.simActive) {
      fwSourcePill.textContent = '仿真 100Hz';
      fwSourcePill.className = 'fw-source-pill sim';
    } else if (game.streamingLive) {
      fwSourcePill.textContent = `真机 ${game.hz || 100}Hz`;
      fwSourcePill.className = 'fw-source-pill live';
    } else {
      fwSourcePill.textContent = '待机 / 键盘';
      fwSourcePill.className = 'fw-source-pill';
    }
  }

  const stText = liveFresh ? shortWalkStateZh(wf) : '静立';
  if (fwPillState) {
    fwPillState.textContent = stText;
    fwPillState.className = 'fw-pill state' + (
      !liveFresh || !wf ? '' :
      wf.state === 'swing' || wf.state === 'walk_and_swing' ? ' swing' :
      wf.state === 'waving' ? ' waving' :
      wf.isWalking ? ' walking' : ''
    );
  }
  if (fwPillSpm) fwPillSpm.textContent = `${liveFresh && wf ? wf.walkCadenceSpm : 0} SPM`;
  if (fwPillGvar) fwPillGvar.textContent = `GVAR ${liveFresh && wf ? wf.gvar : 0}`;
  if (fwPillLock) {
    const locked = Boolean(liveFresh && wf && wf.harmonicLock2to1);
    fwPillLock.textContent = locked ? '2:1 锁相: ON' : '2:1 锁相: OFF';
    fwPillLock.classList.toggle('on', locked);
  }
  if (fwPillJerk) fwPillJerk.textContent = `Jerk ${liveFresh && wf ? wf.heelJerkPeak.toFixed(1) : '0.0'}`;
  if (fwPillSpeed) fwPillSpeed.textContent = `${spd.toFixed(1)} m/s${splitActive ? ' ⚡' : ''}`;
}

function renderFootworkOscilloscope() {
  if (!footwork.drawerOpen || !fwScopeCanvas) return;
  const rect = fwScopeCanvas.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (fwScopeCanvas.width !== w || fwScopeCanvas.height !== h) {
    fwScopeCanvas.width = w;
    fwScopeCanvas.height = h;
  }
  const ctx = fwScopeCanvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  const W = rect.width;
  const H = rect.height;
  const midY = H * 0.56;

  ctx.fillStyle = '#040d18';
  ctx.fillRect(0, 0, W, H);

  // Grid lines
  ctx.strokeStyle = 'rgba(148, 197, 255, 0.11)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, midY); ctx.lineTo(W, midY);
  ctx.moveTo(0, midY - H * 0.30); ctx.lineTo(W, midY - H * 0.30);
  ctx.moveTo(0, midY + H * 0.30); ctx.lineTo(W, midY + H * 0.30);
  for (let gx = W * 0.25; gx < W; gx += W * 0.25) {
    ctx.moveTo(gx, 0); ctx.lineTo(gx, H);
  }
  ctx.stroke();

  const buf = footwork.scopeBuf;
  const n = buf.length;
  if (n >= 2) {
    const stepX = W / Math.max(1, footwork.scopeMax - 1);
    const xOffset = W - (n - 1) * stepX;

    // 1. Event vertical markers (amber ticks = steps/split-steps, red flash = swings)
    for (let i = 0; i < n; i++) {
      const s = buf[i];
      const x = xOffset + i * stepX;
      if (s.swing) {
        ctx.fillStyle = 'rgba(255, 82, 82, 0.34)';
        ctx.fillRect(x - 3, 0, 6, H);
        ctx.strokeStyle = '#ff5a5f';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x, H);
        ctx.stroke();
      }
      if (s.split) {
        ctx.fillStyle = 'rgba(255, 213, 79, 0.28)';
        ctx.fillRect(x - 2.5, 0, 5, H);
        ctx.strokeStyle = '#ffd54f';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x, H);
        ctx.stroke();
      } else if (s.step) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x, H - 22); ctx.lineTo(x, H);
        ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(x, H - 22, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Green trace: World aVert (g) mapped [-1.2g .. +1.2g] around midY
    ctx.strokeStyle = '#34f5a8';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = xOffset + i * stepX;
      const y = Math.max(4, Math.min(H - 4, midY - (buf[i].aVert / 1.15) * (H * 0.40)));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 3. Cyan trace: |gyro| / 400 plotted upward from baseline
    ctx.strokeStyle = '#38e8ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = xOffset + i * stepX;
      const gNorm = Math.min(2.6, buf[i].gMag / 400);
      const y = Math.max(4, Math.min(H - 4, (H - 8) - gNorm * (H * 0.34)));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(169, 196, 220, 0.55)';
    ctx.font = '600 11px -apple-system, sans-serif';
    ctx.fillText('连接 StickS3 或点击下方仿真按钮查看 100Hz 实时波形…', 10, H * 0.54);
  }

  ctx.restore();
}

// ==================== CONTROLS & KEYBOARD FALLBACK ====================

btnFootworkMode?.addEventListener('click', () => {
  sfx.ensure();
  setFootworkMode(game.footworkMode === 'footwork' ? 'auto' : 'footwork', true);
});

footworkModeCardsEl?.addEventListener('click', (e) => {
  const card = e.target.closest('.fw-mode-card');
  if (!card) return;
  sfx.ensure();
  setFootworkMode(card.dataset.fw, false);
});

btnScopeToggle?.addEventListener('click', () => {
  sfx.ensure();
  setDrawerOpen(!footwork.drawerOpen);
});

btnDrawerClose?.addEventListener('click', () => {
  setDrawerOpen(false);
});

fwSimButtonsEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('.fw-sim-btn');
  if (!btn) return;
  sfx.ensure();
  const mode = btn.dataset.sim;
  if (mode === 'off') {
    stopSimMode();
    return;
  }
  if (mode === 'split_step') {
    startSimIfNeeded('idle');
    simImu.triggerOneShot('split_step');
    return;
  }
  if (mode === 'forehand') {
    startSimIfNeeded('idle');
    // If on player's own serve_ready, auto-toss and hit cleanly!
    if (menuMode === null && game.phase === 'serve_ready' && game.server === 'you') {
      triggerPlayerServeToss();
      setTimeout(() => {
        if (game.simActive) simImu.triggerOneShot('forehand');
      }, 480);
    } else {
      simImu.triggerOneShot('forehand');
    }
    return;
  }
  startSimIfNeeded(mode);
  game.simMode = mode;
  simImu.setMode(mode);
  setSimButtonHighlight(mode);
});

function syncSimTiltFromSliders() {
  const roll = parseFloat(fwTiltRollInput?.value || '0') || 0;
  const pitch = parseFloat(fwTiltPitchInput?.value || '0') || 0;
  if (fwTiltRollVal) fwTiltRollVal.textContent = roll.toFixed(2);
  if (fwTiltPitchVal) fwTiltPitchVal.textContent = pitch.toFixed(2);
  simImu.setTilt(roll, pitch);
  if (!game.simActive && !game.streamingLive) {
    footwork.roll = roll;
    footwork.pitch = pitch;
  }
}

fwTiltRollInput?.addEventListener('input', syncSimTiltFromSliders);
fwTiltPitchInput?.addEventListener('input', syncSimTiltFromSliders);
btnFwTiltReset?.addEventListener('click', () => {
  if (fwTiltRollInput) fwTiltRollInput.value = '0';
  if (fwTiltPitchInput) fwTiltPitchInput.value = '0';
  syncSimTiltFromSliders();
});

btnGripConfirm?.addEventListener('click', () => {
  confirmGripAndProceed();
});

diffCardsEl?.addEventListener('click', (e) => {
  const card = e.target.closest('.diff-card');
  if (!card) return;
  setDifficulty(card.dataset.diff, false);
});

btnDiffStart?.addEventListener('click', () => {
  startMatchWithDifficulty();
});

btnMute.addEventListener('click', () => {
  sfx.muted = !sfx.muted;
  btnMute.textContent = sfx.muted ? '🔇' : '🔊';
});

btnRecenter.addEventListener('click', () => {
  poseTracker.recenter();
  walkClassifier.calibrateGrip?.();
  showCallout('已回正 & 校准握姿', '', 800);
});

btnMenu?.addEventListener('click', () => {
  if (menuMode === null) openMenu('pause');
  else if (menuMode === 'pause') closeMenu();
  else if (menuMode === 'difficulty') openMenu('grip');
  else exitToLobby();
});

btnSaveLog?.addEventListener('click', () => {
  matchLog.flush(false);
});

wsAlertRetry?.addEventListener('click', () => {
  bridge.connect();
});

function synthStroke(label) {
  const m = STROKE_META[label] || STROKE_META.FH_CROSS;
  const power = label === 'SMASH' ? 0.96 : 0.72 + Math.random() * 0.16;
  return {
    label,
    side: m.side,
    style: m.style,
    spin: m.spin,
    baseAim: m.aim,
    badge: m.label,
    zh: m.zh,
    color: m.color,
    power,
    speedKmh: Math.round(86 + power * 58),
    confidence: 1.0,
  };
}

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

window.addEventListener('keyup', (e) => {
  keysHeld.delete(e.code);
});

window.addEventListener('blur', () => {
  keysHeld.clear();
});

window.addEventListener('keydown', (e) => {
  if (menuMode === null && game.footworkMode === 'footwork' && MOVE_KEYS.has(e.code)) {
    e.preventDefault();
    keysHeld.add(e.code);
    return;
  }
  if (e.repeat) return;
  sfx.ensure();
  if (menuMode !== null) {
    keysHeld.clear();
    if (e.code === 'ArrowRight' || e.code === 'ArrowDown') {
      e.preventDefault();
      stepMenuByDelta(1);
    } else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') {
      e.preventDefault();
      stepMenuByDelta(-1);
    } else if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      waveNav.pushButton('primary');
    } else if (e.code === 'Escape') {
      e.preventDefault();
      waveNav.pushButton('secondary');
    }
    return;
  }
  if (e.code === 'Escape') {
    e.preventDefault();
    keysHeld.clear();
    openMenu('pause');
    return;
  }
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && game.footworkMode === 'footwork') {
    e.preventDefault();
    triggerFootworkSplitStep('keyboard');
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (game.phase === 'serve_ready' && game.server === 'you') triggerPlayerServeToss();
    else if (game.phase === 'serve_toss') executePlayerStroke(synthStroke('SMASH'));
    else executePlayerStroke(synthStroke('FH_CROSS'));
  } else if (e.key === 'f' || e.key === 'F') {
    executePlayerStroke(synthStroke('BH_CROSS'));
  } else if (e.key === 'q' || e.key === 'Q') {
    executePlayerStroke(synthStroke('FH_TOPSPIN'));
  } else if (e.key === 'e' || e.key === 'E') {
    executePlayerStroke(synthStroke('BH_SLICE'));
  } else if ((e.key === 'd' || e.key === 'D') && game.footworkMode === 'auto') {
    executePlayerStroke(synthStroke('FH_DTL'));
  } else if (e.key === 'r' || e.key === 'R') {
    if (game.streamingLive) {
      poseTracker.recenter();
      walkClassifier.calibrateGrip?.();
      showCallout('已回正 & 校准握姿', '', 800);
    } else {
      executePlayerStroke(synthStroke('SMASH'));
    }
  }
});

// ==================== MAIN 60/120 FPS LOOP ====================

let lastMs = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastMs) / 1000);
  lastMs = now;

  if (menuMode === null) {
    stepMatch(dt);
  }

  // Update both full-body IK athletes:
  // - Arm & torso position use 100% Yaw-free gravity Tilt + vertical lift (NEVER flips left/right!)
  // - Racket uses clamped orientation (exact gravity tilt + bounded yaw) so it never wraps 180° behind back!
  const inGripCheck = menuMode === 'grip';
  const liveVisualActive = game.streamingLive || game.simActive;
  const effWalkVisual = game.footworkMode === 'footwork'
    ? Math.max(footwork.walkIntensity, now < footwork.holdoverUntil ? footwork.holdoverIntensity : 0)
    : 0;
  player.update(
    dt,
    liveVisualActive ? poseTracker.getClampedOrientation(1.25) : null,
    inGripCheck ? 0.95 : 0.65,
    liveVisualActive ? poseTracker.liftOffset : 0,
    liveVisualActive ? poseTracker.tiltOrientation : null,
    effWalkVisual
  );
  opponent.update(dt, null);

  // Sync ball & shadow meshes
  stadium.ball.position.copy(game.ballPos);
  stadium.ballShadow.position.set(game.ballPos.x, 0.012, game.ballPos.z);
  const shadowScale = Math.max(0.45, 1.0 - game.ballPos.y * 0.12);
  stadium.ballShadow.scale.set(shadowScale, shadowScale, 1);

  if (inGripCheck) {
    stadium.updateGripCameraGoal(player.x, player.z);
  } else {
    stadium.updateCameraGoal(player.x, player.z, game.ballPos, game.phase === 'rally');
  }
  stadium.render(dt);

  updateFootworkHUD(now);
  renderFootworkOscilloscope();
}

// Boot Match Wizard (Step 1: Close-Up Grip Check -> Step 2: Difficulty & Footwork -> Live Match!)
setDifficulty('pro', false);
setFootworkMode(game.footworkMode, false);
updateScoreboard();
setupNextPoint();
renderRemoteMenu();
bridge.connect();
requestAnimationFrame(animate);
