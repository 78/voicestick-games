import * as THREE from 'three';
import { CoastalStadiumScene, COURT } from './stadium.js';
import { MatchPlayer } from './player.js';
import { PersonalStrokeClassifier, STROKE_META } from './classifier.js';
import { TennisSFX } from './sfx.js';
import { MotionBridgeClient, RacketPoseTracker } from '../imu.js';
import { detectBrowserSupport } from '../../../shared/motion-sdk.js';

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
    bridge.triggerHaptic(apexSweet
      ? { intensity: 0.95, durationMs: 12, freqHz: 170, brake: 1 }
      : { intensity: 0.82, durationMs: 12, freqHz: 170, brake: 1 });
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
  const minFrontDz = (game.incomingType === 'short_net' || player.z < 8.4) ? -3.3 : -3.1;
  const maxBehindDz = 0.75;
  const maxCurBehindDz = 1.05;
  const maxReachDx = 2.9;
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
  let timingLabel = 'PERFECT!';
  let timingBonus = 1.12;
  if (absTiming <= 0.65) {
    timingLabel = 'PERFECT!';
    timingBonus = 1.14;
  } else if (timingErr < -0.65) {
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

  // Trigger fluid protagonist IK swing + audio + tactile impact + burst + subtle hitstop!
  player.triggerSwing(effectiveLabel, effectiveColor);
  sfx.racketHit({ power: stroke.power * timingBonus, spin: effectiveSpin, isSmash: effectiveSpin === 'smash' });
  if (effectiveSpin === 'smash') {
    bridge.triggerHaptic({ intensity: 1.0, durationMs: 16, freqHz: 170, brake: 1 });
  } else if (effectiveStyle === 'volley') {
    bridge.triggerHaptic({ intensity: 0.72, durationMs: 9, freqHz: 170, brake: 1 });
  } else {
    const perfectHit = timingLabel === 'PERFECT!';
    const hitIntensity = Math.min(1.0, 0.65 + stroke.power * 0.25 + (perfectHit ? 0.08 : 0));
    const hitDurationMs = Math.round(5 + stroke.power * 5 + (perfectHit ? 2 : 0));
    bridge.triggerHaptic({
      intensity: Number(hitIntensity.toFixed(2)),
      durationMs: hitDurationMs,
      freqHz: 170,
      brake: 1,
    });
  }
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

  // Player & Opponent athletic court positioning (auto-positioning; dual-device footwork reserved for future)
  player.maxSpeed = 7.6;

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
    player.setTarget(tx, tz);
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
    } else if (inStrikeWindow) {
      promptText.textContent = '现在挥拍！';
      actionPrompt.classList.add('strike-now');
    } else {
      promptText.textContent = '对手来球 · 做好引拍准备';
      actionPrompt.classList.remove('strike-now');
    }
  } else {
    // Ball flying toward AI Opponent: protagonist recovers smoothly toward center baseline
    player.setTarget(player.x * 0.25, 10.7);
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
  { id: 'resume', label: '继续比赛' },
  { id: 'grip', label: '重新调握姿 / 换难度' },
  { id: 'restart', label: '重新开局' },
  { id: 'lobby', label: '返回游戏大厅' },
];

let airMouseTracker = null;
let airMouse = null;
import('../../../shared/game-shell.js')
  .then(({ AirMouseController, SixAxisTracker }) => {
    airMouseTracker = new SixAxisTracker();
    airMouse = new AirMouseController({
      clickSelector: 'button, a, .diff-card, .swing-sens-btn, .pause-menu-item, .pill-btn, .wizard-primary-btn, .wizard-secondary-btn, .ws-alert-btn',
    });
    if (menuMode !== null && game.streamingLive) {
      airMouse.setEnabled(true);
      airMouse.focusPrimaryOrCenter();
    }
  })
  .catch(() => {
    // Optional shared Air-Mouse module not installed yet; waveNav handles Stick menu navigation.
  });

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
  if (game.streamingLive && airMouse) {
    airMouse.setEnabled(true);
    airMouse.focusPrimaryOrCenter();
  }
}

function closeMenu() {
  if (!game.boundDeviceId && lastKnownDevices.length === 1) {
    bridge.assignDevice(lastKnownDevices[0].id, 'racket');
  }
  menuMode = null;
  airMouse?.setEnabled(false);
  poseTracker.recenterYaw();
  waveNav.reset();
  renderRemoteMenu();
}

function confirmGripAndProceed() {
  sfx.ensure();
  poseTracker.recenter();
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
      if (button === 'primary' && airMouse?.enabled && airMouse.hoveredEl) {
        if (airMouse.pushButton({ button, action })) return;
      }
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

// ==================== UNIFIED 100Hz IMU PIPELINE ====================

function handleImuSample(sample) {
  const now = performance.now();
  poseTracker.update(sample);

  if (airMouseTracker && airMouse) {
    airMouseTracker.update(sample);
    if (menuMode !== null) {
      if (!airMouse.enabled) {
        airMouse.setEnabled(true);
        airMouse.focusPrimaryOrCenter();
      }
      airMouse.pushTracker(airMouseTracker, now);
    } else if (airMouse.enabled) {
      airMouse.setEnabled(false);
    }
  }

  // Allow test-swings right on Step 1 Grip Check so user can feel forehand/backhand swing immediately!
  if (menuMode === 'grip') {
    const testStroke = classifier.push(sample);
    if (testStroke) {
      player.triggerSwing(testStroke.label, testStroke.color);
      sfx.ensure();
      sfx.racketHit({ power: 0.45, spin: testStroke.spin });
    }
    return;
  }

  if (menuMode !== null) {
    waveNav.pushSample(sample);
    return;
  }

  const gMag = Math.hypot(sample.gyro[0], sample.gyro[1], sample.gyro[2]);
  if (game.phase === 'rally' && game.lastHitter === 'ai') {
    if (gMag > game.approachMaxGyro) game.approachMaxGyro = gMag;
    const d = Math.hypot(game.ballPos.x - player.x, game.ballPos.z - player.z);
    if (d < game.approachMinDist) game.approachMinDist = d;
  }

  const stroke = classifier.push(sample);
  if (stroke) {
    executePlayerStroke(stroke);
  }
}

// ==================== CONTROLS & KEYBOARD FALLBACK ====================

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

function syncSwingThresholdUI(dps) {
  const val = classifier.setTriggerThreshold(dps);
  document.querySelectorAll('[data-sens-val]').forEach((el) => {
    el.textContent = `${val} °/s`;
  });
  document.querySelectorAll('[data-sens-slider]').forEach((slider) => {
    slider.value = String(val);
  });
  document.querySelectorAll('.swing-sens-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.thresh) === val);
  });
}

document.querySelectorAll('.swing-sens-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    sfx.ensure();
    syncSwingThresholdUI(Number(btn.dataset.thresh));
  });
});

document.querySelectorAll('[data-sens-slider]').forEach((slider) => {
  slider.addEventListener('input', () => {
    syncSwingThresholdUI(Number(slider.value));
  });
});

syncSwingThresholdUI(classifier.getTriggerThreshold());

const ICON_VOL_ON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';
const ICON_VOL_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>';

btnMute.addEventListener('click', () => {
  sfx.muted = !sfx.muted;
  btnMute.innerHTML = sfx.muted ? ICON_VOL_OFF : ICON_VOL_ON;
});

btnRecenter.addEventListener('click', () => {
  poseTracker.recenter();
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

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  sfx.ensure();
  if (menuMode !== null) {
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
    openMenu('pause');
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
  } else if (e.key === 'd' || e.key === 'D') {
    executePlayerStroke(synthStroke('FH_DTL'));
  } else if (e.key === 'r' || e.key === 'R') {
    if (game.streamingLive) {
      poseTracker.recenter();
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

  const inGripCheck = menuMode === 'grip';
  const liveVisualActive = game.streamingLive;
  player.update(
    dt,
    liveVisualActive ? poseTracker.getClampedOrientation(1.25) : null,
    inGripCheck ? 0.95 : 0.65,
    liveVisualActive ? poseTracker.liftOffset : 0,
    liveVisualActive ? poseTracker.tiltOrientation : null,
    0
  );
  opponent.update(dt, null);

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
}

// Boot Match Wizard (Step 1: Close-Up Grip Check -> Step 2: Difficulty -> Live Match!)
setDifficulty('pro', false);
updateScoreboard();
setupNextPoint();
renderRemoteMenu();
bridge.connect();
requestAnimationFrame(animate);
