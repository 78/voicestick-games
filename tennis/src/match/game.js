import * as THREE from 'three';
import { CoastalStadiumScene, COURT } from './stadium.js';
import { MatchPlayer } from './player.js';
import { PersonalStrokeClassifier, STROKE_META } from './classifier.js';
import { TennisSFX } from './sfx.js';
import { MotionBridgeClient, RacketPoseTracker } from '../imu.js';
import { detectBrowserSupport } from '../../../shared/motion-sdk.js';
import { SecondaryButtonController } from '../../../shared/home-hold.js';

const params = new URLSearchParams(window.location.search);
const WS_URL = params.get('ws') || 'ws://127.0.0.1:47892';
const DEV_MODE = params.get('dev') === '1';

const $ = (id) => document.getElementById(id);
const viewport = $('viewport');
const splitDivider = $('split-divider');
const teamLabelYou = $('team-label-you');
const teamLabelAi = $('team-label-ai');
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
const actionPromptP2 = $('action-prompt-p2');
const promptTextP2 = $('prompt-text-p2');
const shotBadge = $('shot-badge');
const shotSpeed = $('shot-speed');
const timingTag = $('timing-tag');
const sensorDot = $('sensor-dot');
const sensorStatus = $('sensor-status');
const telemetryCardP2 = $('telemetry-card-p2');
const shotBadgeP2 = $('shot-badge-p2');
const shotSpeedP2 = $('shot-speed-p2');
const timingTagP2 = $('timing-tag-p2');
const sensorDotP2 = $('sensor-dot-p2');
const sensorStatusP2 = $('sensor-status-p2');
const modelTag = $('model-tag');
const kbHint = $('kb-hint');
// Optional sidebar utility buttons (section removed from the setup page — always null-safe)
const btnMute = $('btn-mute');
const muteIconEl = $('mute-icon');
const muteLabelEl = $('mute-label');
const btnRecenter = $('btn-recenter');
const btnMenu = $('btn-menu');
const btnSaveLog = $('btn-save-log');
const sidebarDevRow = $('sidebar-dev-row');
const logCountEl = $('log-count');
const sidebarOverlay = $('sidebar-overlay');
const sidebarScrim = $('sidebar-scrim');
const gameSidebar = $('game-sidebar');
const stageGripEl = $('stage-grip');
// Kicker / grip-guide / primary CTA were removed from the mode step (plain-text hints instead)
const gripKickerEl = $('grip-kicker');
const gripTitleEl = $('grip-title');
const gripGuide1pEl = $('grip-guide-1p');
const p2BindPanelEl = $('p2-bind-panel');
const p1BindDotEl = $('p1-bind-dot');
const p1BindTextEl = $('p1-bind-text');
const p2BindDotEl = $('p2-bind-dot');
const p2BindTextEl = $('p2-bind-text');
const modeToggleGroup = $('mode-toggle-group');
const gripConfirmLabelEl = $('grip-confirm-label');
const gripStatusEl = $('grip-status');
const sidebarStatusTextEl = $('sidebar-status-text');
const btnGripConfirm = $('btn-grip-confirm');
const btnGripLobby = $('btn-grip-lobby');
const stageDiffEl = $('stage-difficulty');
const diffCardsEl = $('diff-cards');
const btnDiffStart = $('btn-diff-start');
const btnDiffBack = $('btn-diff-back');
const stagePauseEl = $('stage-pause');
const pauseMenuListEl = $('pause-menu-list');
const wsAlertBanner = $('ws-alert-banner');
const wsAlertText = $('ws-alert-text');
const wsAlertRetry = $('ws-alert-retry');
if (btnSaveLog && DEV_MODE) btnSaveLog.hidden = false;
if (sidebarDevRow) sidebarDevRow.classList.toggle('single', !DEV_MODE);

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
      incomingType: game.incomingType,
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
  pro: {
    aiSpeed: 7.1, aiReach: 1.60, aiReact: 0.10, aiErrorRate: 0.025, aiStretchError: 0.12,
    aiFlightMin: 0.92, aiFlightMax: 1.10, aiServeScale: 0.70, aiSpread: 3.45,
    aiLobChance: 0.16, aiShortChance: 0.16, aiShortFlight: 1.12, aiSmashChance: 0.60, aiPace: 0.88, label: '公开赛',
  },
  ace: {
    aiSpeed: 8.1, aiReach: 1.82, aiReact: 0.06, aiErrorRate: 0.025, aiStretchError: 0.12,
    aiFlightMin: 0.72, aiFlightMax: 0.88, aiServeScale: 0.74, aiSpread: 3.62,
    aiLobChance: 0.09, aiShortChance: 0.09, aiShortFlight: 1.00, aiSmashChance: 0.85, aiPace: 0.98, label: '大师赛',
  },
};

const FIXED_SWING_THRESH_DPS = 500;
const WHIFF_LOCKOUT_MS = 380; // Follow-through recovery after a premature whiff in the hitting direction
const SPAM_WINDOW_MS = 1150;  // Rolling window to detect continuous back-and-forth waggling
const SPAM_MAX_SWINGS = 3;    // >= 3 non-takeback swings in 1.15s triggers anti-waggle lockout
const SPAM_MAX_RAW = 4;       // >= 4 total strokes (even alternating takeback+swing) in 1.15s triggers lockout
const SPAM_LOCKOUT_MS = 720;  // Must pause briefly and time the ball after waggling
const SPAM_EXTEND_MS = 720;   // Keeping shaking during lockout extends it smoothly without HUD flicker
const SWING_BUFFER_MS = 140;  // Pre-swing input buffer for slightly-early intentional swings

const POINT_LABELS = ['0', '15', '30', '40', 'AD'];
// Short-format rules: first to 4 points wins a game (no advantage; at 3:3 the next point decides),
// first to GAMES_TO_WIN games wins the match.
const GAMES_TO_WIN = 3;
// Swings at/near the minimum power (barely above the trigger threshold) are too soft to clear the net.
const WEAK_STROKE_POWER = 0.30;
const GRAVITY = -13.8; // Crisp readable arc & hang-time after bounce

function spinGravity(spin) {
  return spin === 'topspin' ? GRAVITY * 1.24 : spin === 'slice' ? GRAVITY * 0.80 : GRAVITY;
}

function bounceParams(spin) {
  if (spin === 'smash') return { cor: 0.90, horizDamp: 0.95 };
  if (spin === 'topspin') return { cor: 0.80, horizDamp: 0.88 };
  if (spin === 'slice') return { cor: 0.56, horizDamp: 0.70 };
  return { cor: 0.72, horizDamp: 0.78 };
}

// Subsystems (independent classifier & pose tracker for 1P and 2P so 2 Sticks never interfere!)
const stadium = new CoastalStadiumScene(viewport);
const sfx = new TennisSFX();
const classifier = new PersonalStrokeClassifier();
const poseTracker = new RacketPoseTracker();
const classifierP2 = new PersonalStrokeClassifier();
const poseTrackerP2 = new RacketPoseTracker();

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
  mode: params.get('mode') === '2p' ? '2p' : '1p', // '1p' | '2p' (Left/Right Split-Screen)
  difficulty: 'pro',
  // Score
  gamesYou: 0,
  gamesAi: 0,
  ptsYou: 0,
  ptsAi: 0,
  server: 'you', // 'you' (1P) | 'ai' (AI in 1P / 2P in 2P)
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

  // Player 1 Sensor state
  boundDeviceId: null,
  boundDeviceName: null,
  streamingLive: false,
  sampleCounter: 0,
  hzTimer: performance.now(),
  hz: 0,
  lastButtonMs: 0,

  // Player 2 Sensor state (2P Split-Screen)
  p2DeviceId: null,
  p2DeviceName: null,
  p2StreamingLive: false,
  p2SampleCounter: 0,
  p2HzTimer: performance.now(),
  p2Hz: 0,
  lastButtonMsP2: 0,

  // Per-ball approach telemetry for miss root-cause analysis
  approachMaxGyro: 0,
  approachMinDist: 99,
  lastSwingLogMs: 0,

  // Pre-Swing Input Buffer (prevents slightly-early intentional swings from whiffing)
  pendingSwing: null,   // { stroke, expiresAt }
  pendingSwingP2: null, // { stroke, expiresAt }

  // Per-player anti-waggle, whiff recovery & perfect streak state (symmetric for 1P and 2P)
  swingGuard: {
    you: { recentTimes: [], rawTimes: [], whiffLockUntil: 0, spamLockUntil: 0, perfectStreak: 0 },
    ai:  { recentTimes: [], rawTimes: [], whiffLockUntil: 0, spamLockUntil: 0, perfectStreak: 0 },
  },
};

// Load user's real personal IMU stroke model into BOTH P1 and P2 classifiers!
Promise.all([
  classifier.load('./assets/realtime_model.json'),
  classifierP2.load('./assets/realtime_model.json'),
]).then(([ok]) => {
  matchLog.write('session_start', {
    modelLoaded: ok,
    swingThresholdDps: classifier.model?.swingThresholdDps ?? 440,
  });
});

classifier.onDiagnostic = (diag) => {
  matchLog.write(diag.event, {
    playerSide: 'you',
    ...diag,
    ballPos: [Number(game.ballPos.x.toFixed(2)), Number(game.ballPos.y.toFixed(2)), Number(game.ballPos.z.toFixed(2))],
    playerPos: [Number(player.x.toFixed(2)), Number(player.z.toFixed(2))],
    dz: Number((game.ballPos.z - player.z).toFixed(2)),
    dx: Number((game.ballPos.x - player.x).toFixed(2)),
  });
};

classifierP2.onDiagnostic = (diag) => {
  matchLog.write(diag.event, {
    playerSide: 'ai',
    ...diag,
    ballPos: [Number(game.ballPos.x.toFixed(2)), Number(game.ballPos.y.toFixed(2)), Number(game.ballPos.z.toFixed(2))],
    playerPos: [Number(opponent.x.toFixed(2)), Number(opponent.z.toFixed(2))],
    dz: Number(((game.ballPos.z - opponent.z) * -1).toFixed(2)),
    dx: Number((game.ballPos.x - opponent.x).toFixed(2)),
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
  if (rallyCountEl) rallyCountEl.textContent = String(game.rally);
  document.getElementById('serve-you')?.classList.toggle('on', game.server === 'you');
  document.getElementById('serve-ai')?.classList.toggle('on', game.server !== 'you');
  ptsYouEl.textContent = POINT_LABELS[Math.min(3, game.ptsYou)];
  ptsAiEl.textContent = POINT_LABELS[Math.min(3, game.ptsAi)];
}

function awardPoint(winner, headline, detail = '') {
  if (game.phase === 'point_over') return;
  game.phase = 'point_over';
  game.phaseTimer = 0;
  stadium.setLandingMarker(0, 0, false);

  const is2P = game.mode === '2p';
  const winnerTag = winner === 'you' ? (is2P ? '1P' : 'YOU') : (is2P ? '2P' : 'AI');

  if (winner === 'you') {
    game.ptsYou++;
    opponent.triggerMiss();
    sfx.pointWon(headline === 'WINNER!' || headline === 'ACE!');
    stadium.triggerCrowdCheer(1.8);
  } else {
    game.ptsAi++;
    player.triggerMiss();
    if (is2P) {
      sfx.pointWon(headline === 'WINNER!' || headline === 'ACE!');
      stadium.triggerCrowdCheer(1.8);
    } else {
      sfx.pointLost();
    }
  }

  // Check game win (4+ points and 2-point lead)
  let gameWonMsg = null;
  if (game.ptsYou >= 4) {
    game.gamesYou++;
    game.ptsYou = 0;
    game.ptsAi = 0;
    game.server = game.server === 'you' ? 'ai' : 'you';
    gameWonMsg = is2P ? 'GAME 1P!' : 'GAME YOU!';
  } else if (game.ptsAi >= 4) {
    game.gamesAi++;
    game.ptsYou = 0;
    game.ptsAi = 0;
    game.server = game.server === 'you' ? 'ai' : 'you';
    gameWonMsg = is2P ? 'GAME 2P!' : 'GAME AI';
  }

  updateScoreboard();
  const matchWinner = game.gamesYou >= GAMES_TO_WIN ? 'you' : (game.gamesAi >= GAMES_TO_WIN ? 'ai' : null);
  if (matchWinner) {
    game.matchOver = true;
    const tag = matchWinner === 'you' ? (is2P ? '1P' : 'YOU') : (is2P ? '2P' : 'AI');
    showCallout(`${tag} 赢得比赛！`, `${game.gamesYou} : ${game.gamesAi} · 即将返回对战准备`, 3600, true);
    setTimeout(() => {
      if (game.matchOver && menuMode === null) openMenu('grip');
    }, 3800);
  } else {
    const displayHead = gameWonMsg || (is2P ? `${winnerTag} ${headline}` : headline);
    showCallout(displayHead, gameWonMsg ? `${headline} · 换发球` : detail, 1900, is2P && (headline === 'WINNER!' || headline === 'ACE!'));
  }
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
  game.weakNetShot = false;
  const gEff = spinGravity(spin);
  let T = Math.max(spin === 'smash' ? 0.19 : 0.34, flightTime);
  if (ensureNetClear && ((start.z > 0.2 && targetZ < -0.2) || (start.z < -0.2 && targetZ > 0.2))) {
    const u = start.z / (start.z - targetZ);
    const linearY = start.y + (0.115 - start.y) * u;
    const minNetY = COURT.netHCenter + (spin === 'smash' ? 0.08 : 0.20);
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
      const { cor, horizDamp } = bounceParams(game.ballSpin);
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
  if (game.matchOver) return;
  game.rally = 0;
  game.bouncesOnSide = 0;
  game.incomingType = 'normal';
  game.aiReactTimer = 0;
  game.aiPlannedHit = false;
  game.aiSwingTriggered = false;
  game.pendingSwing = null;
  game.pendingSwingP2 = null;
  for (const s of ['you', 'ai']) {
    game.swingGuard[s].recentTimes = [];
    game.swingGuard[s].rawTimes = [];
    game.swingGuard[s].whiffLockUntil = 0;
    game.swingGuard[s].spamLockUntil = 0;
    game.swingGuard[s].perfectStreak = 0;
  }
  stadium.clearTrail();
  stadium.setLandingMarker(0, 0, false);

  const is2P = game.mode === '2p';
  // Key-point stadium atmosphere callout (Deciding Point / Game Point / Break Point / Match Point)
  if (game.ptsYou === 3 || game.ptsAi === 3) {
    if (game.ptsYou === 3 && game.ptsAi === 3) {
      showCallout('DECIDING POINT!', '40 : 40 · 一球定局！', 1550, true);
      sfx.crowdCheer(0.55);
    } else if (game.ptsYou === 3) {
      const isMP = game.gamesYou >= GAMES_TO_WIN - 1;
      const isBP = game.server !== 'you';
      const head = isMP ? (is2P ? '1P MATCH POINT!' : 'MATCH POINT!') : (isBP ? 'BREAK POINT!' : (is2P ? '1P GAME POINT!' : 'GAME POINT!'));
      const sub = isMP ? '赛点 · 赢下这一分锁定胜利！' : isBP ? '破发点 · 抓住机会！' : '局点 · 再赢一分拿下本局！';
      showCallout(head, sub, 1500, isMP);
      sfx.crowdCheer(isMP ? 0.65 : 0.42);
    } else {
      const isMP = game.gamesAi >= GAMES_TO_WIN - 1;
      const head = isMP ? (is2P ? '2P MATCH POINT!' : 'MATCH POINT') : (is2P ? '2P GAME POINT!' : 'GAME POINT');
      const sub = isMP ? (is2P ? '2P 赛点！' : '对手赛点 · 顶住压力！') : (is2P ? '2P 局点！' : '对手局点 · 稳住防守！');
      showCallout(head, sub, 1500, is2P && isMP);
      if (isMP) sfx.crowdCheer(0.45);
    }
  }
  const sideSign = ((game.ptsYou + game.ptsAi) % 2 === 0) ? 1 : -1;
  if (game.server === 'you') {
    game.phase = 'serve_ready';
    game.phaseTimer = 0;
    player.setPosition(sideSign * 1.15, 12.15);
    opponent.setPosition(-sideSign * 1.5, -11.8);
    player.setPrep('ready');
    opponent.setPrep('ready');
    game.ballPos.set(player.x - 0.18, 1.12, player.z - 0.35);
    game.ballVel.set(0, 0, 0);
    const targetBoxZh = sideSign > 0 ? '对方左区' : '对方右区';
    const myBoxZh = sideSign > 0 ? '右区' : '左区';
    stadium.setLandingMarker(-sideSign * 2.0, -4.9, true, false, 'net');
    promptText.textContent = game.streamingLive
      ? `${is2P ? '1P 发球局' : '你的发球局'}（${myBoxZh} → ${targetBoxZh}）· 按语音键抛球 → 挥拍发球`
      : `${is2P ? '1P 发球局' : '你的发球局'}（${myBoxZh} → ${targetBoxZh}）· 按空格抛球再发球`;
    actionPrompt.classList.remove('strike-now');
    if (is2P && promptTextP2) {
      promptTextP2.textContent = '1P 发球 · 2P 准备接发！';
      actionPromptP2?.classList.remove('strike-now');
    }
  } else {
    game.phase = 'serve_ready';
    game.phaseTimer = 0;
    // Opponent/P2 faces +Z, so their right (Deuce) court is -X and receiver P1's right (Deuce) court is +X.
    player.setPosition(sideSign * 1.5, 11.8);
    opponent.setPosition(-sideSign * 1.15, -12.15);
    player.setPrep('ready');
    if (is2P) {
      opponent.setPrep('ready');
      game.ballPos.set(opponent.x + 0.18, 1.12, opponent.z + 0.35);
      game.ballVel.set(0, 0, 0);
      stadium.setLandingMarker(sideSign * 2.0, 4.9, true, false, 'net');
      promptText.textContent = '2P 发球 · 1P 准备接发！';
      actionPrompt.classList.remove('strike-now');
      if (promptTextP2) {
        promptTextP2.textContent = game.p2StreamingLive
          ? '2P 发球局 · 按语音键抛球 → 举拍向前发球'
          : '2P 发球局 · 按 Enter 抛球再发球';
        actionPromptP2?.classList.remove('strike-now');
      }
    } else {
      opponent.startServeToss();
      game.ballPos.set(opponent.x + 0.18, 1.25, opponent.z + 0.35);
      game.ballVel.set(0, 0, 0);
      promptText.textContent = '对手发球 · 准备接发！';
      actionPrompt.classList.remove('strike-now');
    }
  }
}

function triggerServeTossFor(side = 'you') {
  if (game.phase !== 'serve_ready' || game.server !== side) return;
  const isP2 = side === 'ai';
  if (isP2 && game.mode !== '2p') return;
  const hitter = isP2 ? opponent : player;
  const zSign = isP2 ? -1 : 1;

  sfx.ensure();
  sfx.serveToss();
  (isP2 ? poseTrackerP2 : poseTracker).recenterYaw();
  game.phase = 'serve_toss';
  game.phaseTimer = 0;
  game.serveTossAt = performance.now();
  game.swingGuard[side].whiffLockUntil = 0;
  hitter.startServeToss();
  game.ballPos.set(hitter.x - zSign * 0.12, 1.45, hitter.z - zSign * 0.32);
  game.ballVel.set(0, 5.45, -zSign * 0.22);

  if (isP2) {
    if (promptTextP2) promptTextP2.textContent = '2P 球已抛起！举拍向前扣杀发球！';
    actionPromptP2?.classList.add('strike-now');
    promptText.textContent = '2P 正在发球 · 准备接发！';
  } else {
    promptText.textContent = `${game.mode === '2p' ? '1P ' : ''}球已抛起！举拍到位后向前扣杀发球！`;
    actionPrompt.classList.add('strike-now');
  }
}

function triggerPlayerServeToss() {
  triggerServeTossFor('you');
}

function executeHumanStroke(side, stroke) {
  const isP2 = side === 'ai';
  if (isP2 && game.mode !== '2p') return;

  const hitter = isP2 ? opponent : player;
  const receiver = isP2 ? player : opponent;
  const hitterClassifier = isP2 ? classifierP2 : classifier;
  const hitterPrompt = isP2 ? promptTextP2 : promptText;
  const hitterPromptEl = isP2 ? actionPromptP2 : actionPrompt;
  const zSign = isP2 ? -1 : 1; // P1 at +Z faces -Z (+1); P2 at -Z faces +Z (-1)
  const pTag = game.mode === '2p' ? (isP2 ? '2P ' : '1P ') : '';
  const hapticRole = game.mode === '2p' ? (isP2 ? 'rightHand' : 'leftHand') : 'racket';

  sfx.ensure();
  const nowStroke = performance.now();
  const guard = game.swingGuard[side];
  game.lastSwingLogMs = nowStroke;
  const dzNow = (game.ballPos.z - hitter.z) * zSign;
  const dxNow = (game.ballPos.x - hitter.x) * zSign;
  const baseLog = {
    playerSide: side,
    stroke: stroke.label,
    side: stroke.side,
    speedKmh: stroke.speedKmh,
    peakGyro: stroke.peakGyro,
    confidence: stroke.confidence,
    latencyMs: stroke.timestamp ? Math.round(performance.now() - stroke.timestamp) : 0,
    ballPos: [Number(game.ballPos.x.toFixed(2)), Number(game.ballPos.y.toFixed(2)), Number(game.ballPos.z.toFixed(2))],
    ballVel: [Number(game.ballVel.x.toFixed(2)), Number(game.ballVel.y.toFixed(2)), Number(game.ballVel.z.toFixed(2))],
    playerPos: [Number(hitter.x.toFixed(2)), Number(hitter.z.toFixed(2))],
    playerTarget: [Number(hitter.targetX.toFixed(2)), Number(hitter.targetZ.toFixed(2))],
    dz: Number(dzNow.toFixed(2)),
    dx: Number(dxNow.toFixed(2)),
  };

  // Anti-waggle check: track raw & non-takeback swing rate during active rally & own serve toss.
  // Genuine takeback + real swing is only 2 raw events (1 non-takeback), while continuous waggling
  // hits >= 4 raw events (or >= 3 non-takeback swings) in 1.15s and locks out until the player pauses.
  const trackSpam = !stroke._fromBuffer && (game.phase === 'rally' || (game.phase === 'serve_toss' && game.server === side));
  if (trackSpam) {
    guard.rawTimes = guard.rawTimes.filter((t) => nowStroke - t <= SPAM_WINDOW_MS);
    guard.recentTimes = guard.recentTimes.filter((t) => nowStroke - t <= SPAM_WINDOW_MS);
    guard.rawTimes.push(nowStroke);

    if (nowStroke < guard.spamLockUntil) {
      guard.spamLockUntil = Math.max(guard.spamLockUntil, nowStroke + SPAM_EXTEND_MS);
      if (isP2) game.pendingSwingP2 = null;
      else game.pendingSwing = null;
      matchLog.write('swing_blocked_waggle', { ...baseLog, rawCount: guard.rawTimes.length, recentCount: guard.recentTimes.length, lockMs: Math.round(guard.spamLockUntil - nowStroke) });
      updateTelemetryHUDFor(side, stroke, '请停顿再挥拍');
      return;
    }

    if (guard.rawTimes.length >= SPAM_MAX_RAW) {
      guard.spamLockUntil = nowStroke + SPAM_LOCKOUT_MS;
      if (isP2) game.pendingSwingP2 = null;
      else game.pendingSwing = null;
      sfx.whiffWhoosh();
      matchLog.write('swing_blocked_waggle', { ...baseLog, rawCount: guard.rawTimes.length, recentCount: guard.recentTimes.length, lockMs: SPAM_LOCKOUT_MS });
      updateTelemetryHUDFor(side, stroke, '连续甩拍无效');
      return;
    }
  }

  // Case 1: Serve toss in air -> Launch Serve!
  if (game.phase === 'serve_toss' && game.server === side) {
    const tossElapsedMs = performance.now() - game.serveTossAt;
    const isKeyboardServe = stroke.peakGyro == null;
    const peakGyroServe = stroke.peakGyro ?? 1200;
    // Ignore arm-raising into the serve trophy pose while the toss is still rising toward apex (~550ms):
    // - Real IMU: ignore < 360ms (ball still rising right after toss) and moderate lifts (< 920 dps,
    //   or backhand-direction arm-pull < 1050 dps) up to 600ms.
    // - Keep classifier in cooldown with reversalBreakCount = 0 so the arm-lift tail doesn't re-fire
    //   while the real forward serve swing immediately breaks cooldown (~40ms).
    const isWeakEarlyLift = isKeyboardServe
      ? tossElapsedMs < 170
      : (tossElapsedMs < 360 ||
          (tossElapsedMs < 600 && (peakGyroServe < 920 || (stroke.side === 'backhand' && peakGyroServe < 1050))));
    if (isWeakEarlyLift) {
      if (trackSpam && guard.rawTimes.length > 0) guard.rawTimes.pop();
      matchLog.write('serve_arm_lift_ignored', { ...baseLog, tossElapsedMs: Math.round(tossElapsedMs) });
      hitterClassifier.reversalBreakCount = 0;
      return;
    }
    const isIntentionalBHServe = stroke.side === 'backhand' && game.ballPos.y <= 1.85;

    matchLog.write('player_serve_hit', { ...baseLog, tossElapsedMs: Math.round(tossElapsedMs), isUnderhandBH: isIntentionalBHServe });
    const diagSign = hitter.x >= 0 ? -1 : 1; // Diagonal service box!
    const apexSweet = !isIntentionalBHServe && game.ballPos.y >= 2.25;
    const servePower = Math.min(1.0, stroke.power + (apexSweet ? 0.15 : 0));
    const tossFrac = Math.max(0, Math.min(1, (game.ballVel.y + 2.4) / 4.2));
    const targetX = diagSign * (0.65 + tossFrac * 3.05);
    const serveAimZh = tossFrac >= 0.62 ? '外角' : tossFrac <= 0.36 ? '内角 T 点' : '中路';
    const targetZ = -zSign * (3.8 + servePower * 2.35);
    const flightT = (isIntentionalBHServe ? 0.92 : 0.78) - servePower * 0.24;
    const speedKmh = Math.round((isIntentionalBHServe ? 98 : 118) + servePower * 58);

    hitter.triggerSwing(isIntentionalBHServe ? 'BH_CROSS' : 'SERVE', apexSweet ? '#ffaa2b' : (isP2 ? '#a3e635' : '#ffca4b'));
    sfx.racketHit({ power: 0.9 + servePower * 0.3, spin: 'flat', isSmash: !isIntentionalBHServe });
    bridge.triggerHaptic(apexSweet
      ? { intensity: 0.95, durationMs: 12, freqHz: 170, brake: 1, role: hapticRole }
      : { intensity: 0.82, durationMs: 12, freqHz: 170, brake: 1, role: hapticRole });
    stadium.spawnImpactBurst(game.ballPos, apexSweet ? 0xff9f2e : (isP2 ? 0xa3e635 : 0xffca4b), apexSweet ? 0.2 : 0.14);
    game.hitstopTimer = apexSweet ? 0.045 : 0.03;

    game.lastHitter = side;
    game.phase = 'rally';
    game.rally = 1;
    game.incomingType = 'normal';
    game.aiReactTimer = DIFFICULTY[game.difficulty].aiReact;
    game.aiPlannedHit = false;
    game.aiSwingTriggered = false;
    guard.recentTimes = [nowStroke];
    guard.rawTimes = [nowStroke];
    guard.whiffLockUntil = 0;
    launchBall({
      start: game.ballPos.clone(),
      targetX,
      targetZ,
      flightTime: flightT,
      spin: 'flat',
      color: apexSweet ? '#ff9f2e' : (isP2 ? '#a3e635' : '#ffca4b'),
      ensureNetClear: true,
    });
    receiver.triggerSplitStep();

    updateTelemetryHUDFor(side, { ...stroke, badge: apexSweet ? 'POWER · SERVE!' : 'FIRST · SERVE', speedKmh }, `${serveAimZh}${apexSweet ? ' · ACE!' : ''}`);
    if (hitterPrompt) hitterPrompt.textContent = apexSweet ? `${pTag}重炮一发 · ${serveAimZh} · ${speedKmh} km/h！` : `${pTag}发球 · ${serveAimZh} · ${speedKmh} km/h`;
    hitterPromptEl?.classList.remove('strike-now');
    return;
  }

  // Case 2: Active Rally — check if ball is incoming toward this player!
  if (game.phase !== 'rally' || game.lastHitter === side) {
    if (trackSpam) {
      guard.recentTimes.push(nowStroke);
      if (guard.recentTimes.length >= SPAM_MAX_SWINGS) {
        guard.spamLockUntil = nowStroke + SPAM_LOCKOUT_MS;
      }
    }
    matchLog.write('swing_ignored_phase', baseLog);
    return;
  }

  // Compensate causal post-peak confirm (~60ms) + BLE/WS transport (~25ms)
  const latSec = Math.min(0.115, ((baseLog.latencyMs || 0) + 25) / 1000);
  const ballZAtPeak = game.ballPos.z - game.ballVel.z * latSec;
  const ballXAtPeak = game.ballPos.x - game.ballVel.x * latSec;
  const hitIncomingType = game.incomingType;
  const atNet = Math.abs(hitter.z) < 8.4 || hitIncomingType === 'short_net';
  const sweetDz = hitIncomingType === 'high_lob' ? -2.35 : atNet ? -2.35 : -2.0;
  const dzCur = (game.ballPos.z - hitter.z) * zSign;
  const dzPeak = (ballZAtPeak - hitter.z) * zSign;
  const dz = Math.abs(dzPeak - sweetDz) < Math.abs(dzCur - sweetDz) ? dzPeak : dzCur;
  const dx = Math.min(Math.abs(game.ballPos.x - hitter.x), Math.abs(ballXAtPeak - hitter.x));
  const minFrontDz = hitIncomingType === 'high_lob'
    ? -4.3
    : hitIncomingType === 'ai_smash'
      ? -3.0
      : atNet
        ? -4.1
        : -3.7;

  // Biomechanical takeback / arm-raise guard:
  // Bringing the racket across to the LEFT to prepare a backhand produces positive Gx (same sign as forehand),
  // and pulling back to the RIGHT to prepare a forehand produces negative Gx (same sign as backhand).
  // Cap takeback gyro at < 1100 deg/s so full-power inside-out/run-around swings (~1500+ deg/s) are NEVER swallowed.
  const refBallX = hitIncomingType === 'short_net' ? game.predictedBounce.x : game.predictedIntercept.x;
  const relInterceptX = (refBallX - hitter.x) * zSign;
  const relTargetX = (refBallX - hitter.targetX) * zSign;
  const ballOnBackhandSide = hitIncomingType !== 'high_lob' && (relInterceptX <= -0.15 || (Math.abs(relTargetX) <= 0.65 && relTargetX <= -0.15));
  const ballOnForehandSide = hitIncomingType === 'high_lob' || (!ballOnBackhandSide && (relInterceptX >= 0.15 || (Math.abs(relTargetX) <= 0.65 && relTargetX >= 0.15)));
  const peakGyroVal = stroke.peakGyro ?? 900;
  const lobArmLift = hitIncomingType === 'high_lob' && game.ballPos.y > 2.0 && stroke.side === 'backhand' && peakGyroVal < 950 && dz < -0.8;
  const forehandTakeback = stroke.side === 'backhand' && ballOnForehandSide && peakGyroVal < 1100 && (dz < minFrontDz || (dz < -0.6 && peakGyroVal < 1050));
  const backhandTakeback = stroke.side === 'forehand' && ballOnBackhandSide && peakGyroVal < 1100 && (dz < minFrontDz || (dz < -0.6 && peakGyroVal < 1050));
  const gentlePrepLift = peakGyroVal < 720 && dz < minFrontDz - 0.4 && game.bouncesOnSide === 0;
  if (!stroke._fromBuffer && (lobArmLift || forehandTakeback || backhandTakeback || gentlePrepLift)) {
    matchLog.write('backswing_guard_ignored', { ...baseLog, dz: Number(dz.toFixed(2)), dx: Number(dx.toFixed(2)), relInterceptX: Number(relInterceptX.toFixed(2)), lobArmLift, forehandTakeback, backhandTakeback, gentlePrepLift });
    if (backhandTakeback) hitter.setPrep('backhand');
    else if (forehandTakeback || lobArmLift) hitter.setPrep('forehand');
    hitterClassifier.reversalBreakCount = 0;
    return;
  }

  if (trackSpam) {
    guard.recentTimes.push(nowStroke);
    if (guard.recentTimes.length >= SPAM_MAX_SWINGS) {
      guard.spamLockUntil = nowStroke + SPAM_LOCKOUT_MS;
      if (isP2) game.pendingSwingP2 = null;
      else game.pendingSwing = null;
      sfx.whiffWhoosh();
      matchLog.write('swing_blocked_waggle', { ...baseLog, rawCount: guard.rawTimes.length, recentCount: guard.recentTimes.length, lockMs: SPAM_LOCKOUT_MS });
      updateTelemetryHUDFor(side, stroke, '连续甩拍无效');
      return;
    }
  }

  // Whiff follow-through recovery: swinging prematurely in the hitting direction locks out hitting briefly
  if (!stroke._fromBuffer && nowStroke < guard.whiffLockUntil) {
    matchLog.write('swing_blocked_whiff_recovery', { ...baseLog, remainingMs: Math.round(guard.whiffLockUntil - nowStroke) });
    updateTelemetryHUDFor(side, stroke, '收拍硬直中');
    return;
  }

  // Latency-compensated physical reach window:
  // Allow dzCur to account for ball travel during BLE+DTW latency (~75ms) so on-time swings (dzPeak <= 0.55)
  // are never stolen as false `ball_behind` misses!
  const maxBehindDz = hitIncomingType === 'ai_smash' ? 0.42 : 0.55;
  const maxCurBehindDz = hitIncomingType === 'ai_smash'
    ? Math.min(1.55, 0.55 + Math.abs(game.ballVel.z) * latSec + 0.12)
    : Math.min(1.90, 0.70 + Math.abs(game.ballVel.z) * latSec + 0.15);
  const maxReachDx = hitIncomingType === 'ai_smash' ? 2.55 : 3.25;
  const inZone = (dzCur <= maxCurBehindDz && dz >= minFrontDz && dz <= maxBehindDz && dx <= maxReachDx && game.bouncesOnSide <= 1);
  if (!inZone) {
    const missReason = game.bouncesOnSide > 1
      ? 'already_bounced_twice'
      : dz < minFrontDz
        ? 'too_early_dz'
        : (dz > maxBehindDz || dzCur > maxCurBehindDz)
          ? 'ball_behind'
          : 'too_far_dx';

    // Short Pre-Swing Input Buffer: if the player swung just slightly early, buffer for 140ms
    // so clean timing connects as EARLY instead of dropping; if still early, whiff & enter recovery lockout.
    const existingPending = isP2 ? game.pendingSwingP2 : game.pendingSwing;
    if (missReason === 'too_early_dz' && dz >= minFrontDz - 1.8 && game.bouncesOnSide <= 1 && !stroke._fromBuffer && !existingPending) {
      const bufObj = { stroke: { ...stroke, _fromBuffer: true }, expiresAt: nowStroke + SWING_BUFFER_MS };
      if (isP2) game.pendingSwingP2 = bufObj;
      else game.pendingSwing = bufObj;
      matchLog.write('swing_buffered_early', { ...baseLog, dz: Number(dz.toFixed(2)), dx: Number(dx.toFixed(2)) });
      return;
    }

    matchLog.write('swing_missed_zone', { ...baseLog, dz: Number(dz.toFixed(2)), dzCur: Number(dzCur.toFixed(2)), dx: Number(dx.toFixed(2)), missReason });
    // If the ball hasn't even crossed the net onto this player's side yet, ignore visually without
    // resetting classifier cooldown (and keep the swing counted in recentTimes against waggling).
    if (missReason === 'too_early_dz' && game.ballPos.z * zSign <= 0.4) {
      return;
    }
    guard.whiffLockUntil = nowStroke + WHIFF_LOCKOUT_MS;
    guard.perfectStreak = 0;
    hitter.triggerSwing(stroke.label, stroke.color);
    sfx.whiffWhoosh();
    updateTelemetryHUDFor(side, stroke, missReason === 'too_early_dz' ? 'TOO EARLY' : (missReason === 'ball_behind' || missReason === 'too_late_dz') ? 'TOO LATE' : 'OUT OF REACH');
    return;
  }

  // Clear any buffered swing now that we connected cleanly
  if (isP2) game.pendingSwingP2 = null;
  else game.pendingSwing = null;

  const rawLabel = stroke.label;
  let effectiveSpin = stroke.spin;
  let effectiveStyle = stroke.style;
  let effectiveLabel = stroke.label;
  let effectiveColor = isP2 && stroke.color === '#38e8ff' ? '#a3e635' : stroke.color;

  // Reserve true overhead SMASH for genuine high balls (high_lob or above-head ball y >= 1.90);
  // waist/chest-height short_net balls trigger crisp offensive VOLLEY instead of an unreturnable smash beam!
  const isOverheadOpportunity =
    (hitIncomingType === 'high_lob' && game.ballPos.y >= 1.40) ||
    game.ballPos.y >= 1.90;
  const isBackhandOverhead = hitIncomingType === 'high_lob' && game.ballPos.y >= 1.35 && stroke.side === 'backhand' && stroke.power >= 0.60;
  const isNetVolleyOpportunity = (atNet && game.bouncesOnSide === 0) || isBackhandOverhead;

  if (isOverheadOpportunity && stroke.side === 'forehand') {
    effectiveSpin = 'smash';
    effectiveStyle = 'smash';
    effectiveLabel = 'SMASH';
    effectiveColor = '#ff5722';
  } else if (isNetVolleyOpportunity) {
    effectiveStyle = 'volley';
    effectiveSpin = 'flat';
    effectiveLabel = stroke.side === 'forehand' ? 'VOLLEY' : 'BH_CROSS';
    effectiveColor = '#34f5a8';
  } else if (effectiveSpin === 'smash') {
    effectiveSpin = 'topspin';
    effectiveStyle = 'flat';
    effectiveLabel = 'FH_CROSS';
    effectiveColor = '#ff9f43';
  } else if (effectiveStyle === 'volley' && game.bouncesOnSide >= 1 && Math.abs(hitter.z) > 8.8) {
    effectiveStyle = 'flat';
    effectiveSpin = 'flat';
    effectiveLabel = 'FH_CROSS';
  }

  const timingErr = dz - sweetDz;
  const absTiming = Math.abs(timingErr);
  const isNetOrSmash = atNet || hitIncomingType === 'high_lob' || effectiveSpin === 'smash' || effectiveStyle === 'volley';
  const severelyMistimed = !isNetOrSmash && absTiming > 1.45;
  let timingLabel = 'PERFECT!';
  let timingBonus = 1.12;
  if (absTiming <= (isNetOrSmash ? 0.98 : 0.68)) {
    timingLabel = 'PERFECT!';
    timingBonus = 1.14;
    guard.perfectStreak++;
  } else {
    guard.perfectStreak = 0;
    if (severelyMistimed) {
      timingLabel = timingErr < 0 ? '偏早 · 球质弱' : '偏晚 · 球质弱';
      timingBonus = 0.78;
    } else if (timingErr < 0) {
      timingLabel = 'EARLY';
      timingBonus = isNetOrSmash ? 1.02 : 0.99;
    } else {
      timingLabel = 'LATE';
      timingBonus = isNetOrSmash ? 0.98 : 0.94;
    }
  }

  // PERFECT! streak escalation (2+ in a row builds fiery pace & breaks long stalemates!)
  const comboLevel = guard.perfectStreak >= 2 ? Math.min(3, guard.perfectStreak - 1) : 0;
  if (comboLevel > 0) {
    timingBonus += comboLevel * 0.04;
    if (effectiveSpin !== 'smash') {
      effectiveColor = comboLevel >= 2 ? '#ff3d5a' : '#ff9f2e';
    }
  }
  const hudTimingText = comboLevel > 0 ? `PERFECT! 🔥x${guard.perfectStreak}` : timingLabel;

  // Local behind-the-back aim (-1 = hitter's LEFT, +1 = hitter's RIGHT) -> converted symmetrically to world X via zSign!
  // Predictable physical steering: forehand (right->left) naturally attacks LEFT, backhand (left->right) attacks RIGHT.
  // Normal/PERFECT swings never flip unexpectedly to the opposite side; only deliberately waiting LATE (timingErr > +0.9)
  // pushes the ball toward the opposite sideline.
  const localSideDir = stroke.side === 'forehand' ? -1 : 1;
  const baseSidePull = effectiveSpin === 'smash' ? 0.56 : effectiveStyle === 'volley' ? 0.46 : 0.44;
  const timingAimScale = effectiveSpin === 'smash' ? 0.40 : 0.54;
  const clampedTimingAim = Math.max(-1.45, Math.min(1.0, -timingErr));
  const rawLocalAim = severelyMistimed
    ? localSideDir * 0.24
    : localSideDir * baseSidePull + localSideDir * (clampedTimingAim * timingAimScale);
  const aimCap = severelyMistimed ? 0.42 : 0.92;
  const localAim = Math.max(-aimCap, Math.min(aimCap, rawLocalAim));
  const worldAim = zSign * localAim;

  const aimDir = localAim < -0.20 ? 'LEFT' : localAim > 0.20 ? 'RIGHT' : 'CENTER';
  const dirArrow = aimDir === 'LEFT' ? '← 左区' : aimDir === 'RIGHT' ? '→ 右区' : '↑ 中路';
  const dirBadge = aimDir === 'LEFT' ? '◀ LEFT' : aimDir === 'RIGHT' ? 'RIGHT ▶' : '▲ CENTER';
  const sideZh = effectiveSpin === 'smash'
    ? '高压扣杀'
    : effectiveStyle === 'volley'
      ? '网前截击'
      : stroke.side === 'forehand'
        ? (effectiveSpin === 'topspin' ? '正手上旋' : '正手')
        : (effectiveSpin === 'slice' ? '反手切削' : '反手');
  const displayBadge = effectiveSpin === 'smash'
    ? `SMASH · ${dirBadge}`
    : effectiveStyle === 'volley'
      ? `VOLLEY · ${dirBadge}`
      : `${stroke.side === 'forehand' ? 'FOREHAND' : 'BACKHAND'} · ${dirBadge}`;

  const targetX = worldAim * (COURT.singlesHalfW - 0.42);
  let targetDepth = 7.4 + stroke.power * 2.8 + comboLevel * 0.25;
  let flightT = 1.06 - stroke.power * 0.36;

  if (effectiveSpin === 'topspin') {
    targetDepth = 7.8 + stroke.power * 2.5 + comboLevel * 0.25;
    flightT = 1.04 - stroke.power * 0.30;
  } else if (effectiveSpin === 'slice') {
    targetDepth = 6.6 + stroke.power * 2.6;
    flightT = 1.18 - stroke.power * 0.26;
  } else if (effectiveSpin === 'smash') {
    targetDepth = 5.8 + stroke.power * 3.0;
    const smashDist = Math.abs(-zSign * targetDepth - game.ballPos.z);
    const smashSpeed = 35 + stroke.power * 8 + comboLevel * 1.5; // 35..46 m/s (matched with AI smash band!)
    flightT = Math.max(0.32, Math.min(0.48, smashDist / smashSpeed));
  } else if (effectiveStyle === 'volley') {
    targetDepth = 4.6 + stroke.power * 3.0;
    const volleyDist = Math.abs(-zSign * targetDepth - game.ballPos.z);
    const volleySpeed = 27 + stroke.power * 7 + comboLevel * 1.0; // crisp offensive volley, not an instant-win beam
    flightT = Math.max(0.38, Math.min(0.56, volleyDist / volleySpeed));
  }

  if (severelyMistimed && effectiveSpin !== 'smash') {
    // Fitness-first design: never punish enthusiastic hard swings with forced OUT faults!
    // Off-timing simply pops up shallower & softer, giving AI a fierce SMASH opportunity instead.
    targetDepth = Math.min(targetDepth, 6.0);
    flightT *= 1.15;
  }
  if (hitIncomingType === 'ai_smash' && timingLabel !== 'PERFECT!') {
    // Barely digging an AI smash off-timing pops up defensively instead of a free rocket counter
    targetDepth = Math.min(targetDepth, 6.4);
    flightT *= 1.16;
  }

  // Every genuine swing above the 500 deg/s trigger clears the net cleanly;
  // lighter swings simply produce a softer, shallower return instead of auto-faulting into the net.
  const weakStroke = false;
  const targetZ = -zSign * targetDepth;
  // Slightly soften pace on stretched lunge returns (dx > 2.2) and keep 2P groundstrokes rhythmic
  const stretchSlowdown = dx > 2.2 ? 1.12 : 1.0;
  const minGroundFlight = effectiveSpin === 'smash'
    ? 0.32
    : effectiveStyle === 'volley'
      ? 0.38
      : game.mode === '2p'
        ? 0.74
        : (comboLevel >= 1 ? Math.max(0.50, 0.56 - comboLevel * 0.025) : 0.58);
  flightT = weakStroke ? 0.44 : Math.max(minGroundFlight, (flightT / timingBonus) * stretchSlowdown);
  const realSpeedKmh = Math.round((stroke.speedKmh + (effectiveSpin === 'smash' ? 38 : 0)) * timingBonus);

  // Trigger fluid protagonist IK swing + audio + tactile impact + burst + subtle hitstop!
  hitter.triggerSwing(effectiveLabel, effectiveColor);
  sfx.racketHit({ power: stroke.power * timingBonus, spin: effectiveSpin, isSmash: effectiveSpin === 'smash' || comboLevel >= 2 });
  if (effectiveSpin === 'smash') {
    bridge.triggerHaptic({ intensity: 1.0, durationMs: 16, freqHz: 170, brake: 1, role: hapticRole });
  } else if (effectiveStyle === 'volley') {
    bridge.triggerHaptic({ intensity: 0.72, durationMs: 9, freqHz: 170, brake: 1, role: hapticRole });
  } else {
    const perfectHit = timingLabel === 'PERFECT!';
    const hitIntensity = Math.min(1.0, 0.65 + stroke.power * 0.25 + (perfectHit ? 0.08 : 0) + comboLevel * 0.04);
    const hitDurationMs = Math.round(5 + stroke.power * 5 + (perfectHit ? 2 : 0) + comboLevel * 2);
    bridge.triggerHaptic({
      intensity: Number(hitIntensity.toFixed(2)),
      durationMs: hitDurationMs,
      freqHz: 170,
      brake: 1,
      role: hapticRole,
    });
  }
  stadium.spawnImpactBurst(game.ballPos, effectiveColor, effectiveSpin === 'smash' ? 0.28 : comboLevel >= 1 ? 0.21 : 0.12);
  if (timingLabel === 'PERFECT!' || effectiveSpin === 'smash' || effectiveStyle === 'volley') {
    game.hitstopTimer = effectiveSpin === 'smash' ? 0.065 : comboLevel >= 2 ? 0.045 : 0.032;
  }

  game.lastHitter = side;
  game.rally++;
  game.incomingType = 'normal';
  game.aiReactTimer = DIFFICULTY[game.difficulty].aiReact;
  game.aiPlannedHit = false;
  game.aiSwingTriggered = false;
  guard.recentTimes = [nowStroke];
  guard.rawTimes = [nowStroke];
  guard.whiffLockUntil = 0;
  updateScoreboard();

  launchBall({
    start: game.ballPos.clone(),
    targetX,
    targetZ,
    flightTime: flightT,
    spin: effectiveSpin,
    color: effectiveColor,
    ensureNetClear: !weakStroke,
  });
  game.weakNetShot = weakStroke;
  if (weakStroke) matchLog.write('weak_stroke_net', { ...baseLog, power: Number(stroke.power.toFixed(2)) });

  // If 1P hits a shallow, slower/floating ball into AI's mid/front court, AI can rush in to SMASH it!
  if (game.mode !== '2p' && side === 'you' && game.rally >= 2) {
    const shallowCap = game.difficulty === 'ace' ? -8.6 : -8.0;
    const shallowBall = game.predictedBounce.z > shallowCap && game.predictedBounce.z < -1.2;
    const floatingShot = severelyMistimed || flightT >= (game.difficulty === 'ace' ? 0.72 : 0.76) || effectiveSpin === 'slice' || stroke.power < 0.55;
    if (shallowBall && floatingShot && effectiveSpin !== 'smash' && Math.random() < DIFFICULTY[game.difficulty].aiSmashChance) {
      game.aiPlannedHit = true;
    }
  }
  receiver.triggerSplitStep();

  updateTelemetryHUDFor(side, { ...stroke, badge: displayBadge, color: effectiveColor, speedKmh: realSpeedKmh }, `${hudTimingText} · ${dirArrow}`);
  matchLog.write('player_hit_ok', {
    ...baseLog,
    incomingType: hitIncomingType,
    rawStroke: rawLabel,
    stroke: effectiveLabel,
    aim: Number(localAim.toFixed(2)),
    aimDir,
    combo: guard.perfectStreak,
    timingLabel,
    timingErr: Number(timingErr.toFixed(2)),
    targetCourt: [Number(targetX.toFixed(2)), Number(targetZ.toFixed(2))],
    flightT: Number(flightT.toFixed(2)),
  });
  const comboTag = comboLevel > 0 ? ` 🔥x${guard.perfectStreak}` : '';
  if (hitterPrompt) hitterPrompt.textContent = `${pTag}${sideZh} ${dirArrow} · ${realSpeedKmh} km/h${comboTag}`;
  hitterPromptEl?.classList.remove('strike-now');
}

function executePlayerStroke(stroke) {
  executeHumanStroke('you', stroke);
}

function updateTelemetryHUDFor(side, stroke, timing = '') {
  const bEl = side === 'ai' ? shotBadgeP2 : shotBadge;
  const sEl = side === 'ai' ? shotSpeedP2 : shotSpeed;
  const tEl = side === 'ai' ? timingTagP2 : timingTag;
  if (!bEl || !sEl || !tEl) return;
  bEl.textContent = stroke.badge;
  bEl.style.color = stroke.color;
  sEl.textContent = String(stroke.speedKmh);
  tEl.textContent = timing;
}

function updateTelemetryHUD(stroke, timing = '') {
  updateTelemetryHUDFor('you', stroke, timing);
}

function executeAIShot(isServe = false, aiStretched = false, isSmash = false) {
  const cfg = DIFFICULTY[game.difficulty];
  const sideSign = opponent.x >= 0 ? -1 : 1;

  // Varied tactical AI shot selection: deep rallies + short net balls + defensive high lobs + punishing SMASH!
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
  } else if (isSmash) {
    // AI punishes shallow/floating balls with a fierce, blistering overhead SMASH!
    shotType = 'ai_smash';
    const spread = cfg.aiSpread;
    const aimOpen = player.x > 0.35
      ? -(spread * 0.72 + Math.random() * spread * 0.28)
      : player.x < -0.35
        ? (spread * 0.72 + Math.random() * spread * 0.28)
        : (Math.random() < 0.5 ? -1 : 1) * (spread * 0.68 + Math.random() * spread * 0.30);
    targetX = Math.max(-COURT.singlesHalfW + 0.30, Math.min(COURT.singlesHalfW - 0.30, aimOpen));
    targetZ = 4.4 + Math.random() * 2.5;
    const aiSmashDist = Math.abs(targetZ - game.ballPos.z);
    const aiSmashSpeed = game.difficulty === 'ace' ? (53 + Math.random() * 5.0) : (45 + Math.random() * 4.0);
    flightT = Math.max(game.difficulty === 'ace' ? 0.20 : 0.24, Math.min(0.36, aiSmashDist / aiSmashSpeed));
    spin = 'smash';
    color = '#ff381e';
    style = 'SMASH';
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
  let aiNetError = false;
  if (!isServe && !isSmash && shotType === 'normal' && Math.random() < cfg.aiErrorRate && game.rally >= 3) {
    targetZ = COURT.halfL + 1.4; // AI hits long -> OUT!
  } else if (!isServe && !isSmash && aiStretched && game.rally >= 2 && Math.random() < cfg.aiStretchError) {
    // Stretched at the edge of reach: shot quality drops -> into the net or sprayed long/wide.
    if (Math.random() < 0.5) {
      aiNetError = true;
      flightT = Math.min(flightT, 0.62);
      targetZ = 1.2 + Math.random() * 1.6;
    } else {
      targetZ = COURT.halfL + 1.0 + Math.random() * 0.8;
      targetX = Math.max(-COURT.singlesHalfW - 1.1, Math.min(COURT.singlesHalfW + 1.1, targetX + (Math.random() < 0.5 ? -1 : 1) * 1.2));
    }
  }

  opponent.triggerSwing(style, color);
  sfx.racketHit({ power: isSmash ? 1.15 : shotType === 'high_lob' ? 0.45 : cfg.aiPace, spin, isSmash: isServe || isSmash });
  stadium.spawnImpactBurst(game.ballPos, isSmash ? 0xff4d2e : shotType === 'high_lob' ? 0xffaa2b : 0xa3e635, isSmash ? 0.24 : 0.09);
  if (isSmash) {
    game.hitstopTimer = 0.04;
  }

  game.lastHitter = 'ai';
  game.phase = 'rally';
  game.incomingType = shotType;
  game.aiPlannedHit = false;
  game.aiSwingTriggered = false;
  game.approachMaxGyro = 0;
  game.approachMinDist = 99;
  if (isServe) game.rally = 1;
  else game.rally++;
  updateScoreboard();

  launchBall({ start: game.ballPos.clone(), targetX, targetZ, flightTime: flightT, spin, color, ensureNetClear: !aiNetError });
  matchLog.write('ai_shot', {
    aiNetError,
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

  const is2P = game.mode === '2p';
  game.phaseTimer += dt;
  const cfg = DIFFICULTY[game.difficulty];
  opponent.maxSpeed = is2P ? 9.0 : cfg.aiSpeed;

  if (game.phase === 'point_over') {
    if (game.phaseTimer >= 2.15) setupNextPoint();
    return;
  }

  if (game.phase === 'serve_ready') {
    if (game.server === 'ai') {
      if (is2P) {
        game.ballPos.set(opponent.x + 0.18, 1.12, opponent.z + 0.35);
      } else {
        game.ballPos.set(opponent.x + 0.18, 1.35 + Math.sin(game.phaseTimer * 3) * 0.08, opponent.z + 0.35);
        if (game.phaseTimer >= 1.25) {
          game.ballPos.set(opponent.x, 2.25, opponent.z + 0.4);
          executeAIShot(true);
        }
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
      game.phase = 'serve_ready';
      if (game.server === 'ai' && is2P) {
        opponent.setPrep('ready');
        if (promptTextP2) promptTextP2.textContent = '2P 球已接住 · 按语音键 / Enter 重新抛球';
        actionPromptP2?.classList.remove('strike-now');
      } else {
        player.setPrep('ready');
        promptText.textContent = '球已接住 · 按语音键重新抛球发球';
        actionPrompt.classList.remove('strike-now');
      }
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
      awardPoint(game.lastHitter === 'you' ? 'ai' : 'you', 'NET!', game.weakNetShot ? '力度太轻 · 被球网拦住' : '下网失误');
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
      const { cor, horizDamp } = bounceParams(game.ballSpin);
      game.ballVel.y = Math.abs(game.ballVel.y) * cor;
      game.ballVel.z *= horizDamp;
      game.ballVel.x *= horizDamp;
    } else {
      // Second bounce! Receiver failed to return -> Hitter wins a clean WINNER / ACE!
      const winner = game.lastHitter;
      const label = (is2P || winner === 'you') ? (game.rally === 1 ? 'ACE!' : 'WINNER!') : 'MISS';
      const detail = is2P
        ? (winner === 'you' ? '1P 制胜分 · 2P 未能追上' : '2P 制胜分 · 1P 未能追上')
        : (winner === 'you' ? '对手没追上 · 漂亮制胜分！' : '未挥拍漏球');
      awardPoint(winner, label, detail);
      return;
    }
  }

  // Player 1 & Player 2 / AI athletic court positioning
  // Caught slightly off-balance when defending a blistering AI smash so corner smashes actually threaten you!
  player.maxSpeed = (game.lastHitter === 'ai' && game.incomingType === 'ai_smash') ? 7.2 : 9.0;

  if (game.lastHitter === 'ai') {
    // Ball coming to 1P (+Z side)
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
    opponent.setTarget(opponent.x * (is2P ? 0.25 : 0.42), -10.8);
    if (is2P) opponent.setPrep('ready');

    const nowStep = performance.now();
    const minWindowDz1 = game.incomingType === 'high_lob'
      ? -4.3
      : game.incomingType === 'ai_smash'
        ? -3.0
        : (game.incomingType === 'short_net' || Math.abs(player.z) < 8.4)
          ? -4.1
          : -3.7;
    const dz1 = game.ballPos.z - player.z;
    const inStrikeWindow = dz1 >= minWindowDz1 && dz1 <= 0.65;
    const p1SpamLocked = nowStep < game.swingGuard.you.spamLockUntil;
    const p1WhiffLocked = nowStep < game.swingGuard.you.whiffLockUntil;

    // Consume 1P buffered early swing the instant the ball enters the strike zone!
    if (game.pendingSwing) {
      if (p1SpamLocked) {
        game.pendingSwing = null;
      } else if (inStrikeWindow && Math.abs(game.ballPos.x - player.x) <= (game.incomingType === 'ai_smash' ? 2.55 : 3.25) && game.bouncesOnSide <= 1) {
        const s = game.pendingSwing.stroke;
        game.pendingSwing = null;
        executeHumanStroke('you', s);
        return;
      } else if (nowStep > game.pendingSwing.expiresAt) {
        const s = game.pendingSwing.stroke;
        game.pendingSwing = null;
        game.swingGuard.you.whiffLockUntil = nowStep + WHIFF_LOCKOUT_MS;
        matchLog.write('swing_buffer_expired', { playerSide: 'you', stroke: s.label, side: s.side, peakGyro: s.peakGyro, dz: Number(dz1.toFixed(2)), dx: Number((game.ballPos.x - player.x).toFixed(2)) });
        player.triggerSwing(s.label, s.color);
        sfx.whiffWhoosh();
        updateTelemetryHUDFor('you', s, 'TOO EARLY');
      }
    }

    if (classifier.prepSide !== 'ready') {
      player.setPrep(classifier.prepSide);
    } else if (game.ballPos.z > 1.8) {
      player.setPrep(game.incomingType === 'high_lob' ? 'forehand' : game.predictedIntercept.x >= player.x ? 'forehand' : 'backhand');
    }

    const markerMode = (game.incomingType === 'high_lob' || game.incomingType === 'ai_smash') ? 'smash' : game.incomingType === 'short_net' ? 'net' : 'normal';
    const readyToStrike1 = inStrikeWindow && !p1SpamLocked && !p1WhiffLocked;
    stadium.setLandingMarker(game.predictedBounce.x, game.predictedBounce.z, game.bouncesOnSide === 0 || readyToStrike1, readyToStrike1, markerMode);
    if (p1SpamLocked) {
      promptText.textContent = '连续甩拍无效 · 停顿后看准时机挥拍！';
      actionPrompt.classList.remove('strike-now');
    } else if (game.incomingType === 'ai_smash') {
      promptText.textContent = readyToStrike1 ? '对手重扣！立刻挥拍救球！' : '对手高压扣杀！准备防守！';
      actionPrompt.classList.toggle('strike-now', readyToStrike1);
    } else if (game.incomingType === 'high_lob') {
      promptText.textContent = readyToStrike1 ? '机会高球！立刻高压扣杀！' : '对手挑高球！准备头顶扣杀！';
      actionPrompt.classList.toggle('strike-now', readyToStrike1);
    } else if (game.incomingType === 'short_net') {
      promptText.textContent = readyToStrike1 ? '网前机会球！挥拍截击！' : '对手放短球！冲上网前准备截击！';
      actionPrompt.classList.toggle('strike-now', readyToStrike1);
    } else if (readyToStrike1) {
      promptText.textContent = is2P ? '1P 现在挥拍！' : '现在挥拍！';
      actionPrompt.classList.add('strike-now');
    } else {
      promptText.textContent = is2P ? '2P 来球 · 1P 准备引拍' : '对手来球 · 做好引拍准备';
      actionPrompt.classList.remove('strike-now');
    }
    if (is2P && promptTextP2) {
      promptTextP2.textContent = '回球飞向 1P · 归位准备防守';
      actionPromptP2?.classList.remove('strike-now');
    }
  } else if (is2P) {
    // 2P Split-Screen: Ball coming to 2P (-Z side) -> symmetric auto-positioning & strike window for 2P!
    player.setTarget(player.x * 0.25, 10.7);
    player.setPrep('ready');

    const offset2 = game.predictedIntercept.x <= opponent.x ? 0.38 : -0.38;
    const tx2 = Math.max(-5.2, Math.min(5.2, game.predictedIntercept.x + offset2));
    const tz2 = Math.min(-7.8, Math.max(-12.2, game.predictedIntercept.z - 0.45));
    opponent.setTarget(tx2, tz2);

    const nowStep2 = performance.now();
    const minWindowDz2 = Math.abs(opponent.z) < 8.4 ? -4.1 : -3.7;
    const dz2 = (game.ballPos.z - opponent.z) * -1;
    const inStrikeWindow2 = dz2 >= minWindowDz2 && dz2 <= 0.65;
    const p2SpamLocked = nowStep2 < game.swingGuard.ai.spamLockUntil;
    const p2WhiffLocked = nowStep2 < game.swingGuard.ai.whiffLockUntil;

    // Consume 2P buffered early swing the instant the ball enters the strike zone!
    if (game.pendingSwingP2) {
      if (p2SpamLocked) {
        game.pendingSwingP2 = null;
      } else if (inStrikeWindow2 && Math.abs(game.ballPos.x - opponent.x) <= 3.25 && game.bouncesOnSide <= 1) {
        const s = game.pendingSwingP2.stroke;
        game.pendingSwingP2 = null;
        executeHumanStroke('ai', s);
        return;
      } else if (nowStep2 > game.pendingSwingP2.expiresAt) {
        const s = game.pendingSwingP2.stroke;
        game.pendingSwingP2 = null;
        game.swingGuard.ai.whiffLockUntil = nowStep2 + WHIFF_LOCKOUT_MS;
        opponent.triggerSwing(s.label, s.color);
        sfx.whiffWhoosh();
        updateTelemetryHUDFor('ai', s, 'TOO EARLY');
      }
    }

    if (classifierP2.prepSide !== 'ready') {
      opponent.setPrep(classifierP2.prepSide);
    } else if (game.ballPos.z < -1.8) {
      opponent.setPrep(game.predictedIntercept.x <= opponent.x ? 'forehand' : 'backhand');
    }

    const readyToStrike2 = inStrikeWindow2 && !p2SpamLocked && !p2WhiffLocked;
    stadium.setLandingMarker(game.predictedBounce.x, game.predictedBounce.z, game.bouncesOnSide === 0 || readyToStrike2, readyToStrike2, 'normal');
    promptText.textContent = '回球飞向 2P · 归位准备防守';
    actionPrompt.classList.remove('strike-now');
    if (promptTextP2) {
      promptTextP2.textContent = p2SpamLocked
        ? '2P 连续甩拍无效 · 停顿后再挥拍！'
        : readyToStrike2
          ? '2P 现在挥拍！'
          : '1P 来球 · 2P 准备引拍';
      actionPromptP2?.classList.toggle('strike-now', readyToStrike2);
    }
  } else {
    // 1P vs AI: Ball flying toward AI Opponent
    player.setTarget(player.x * 0.25, 10.7);
    player.setPrep('ready');
    stadium.setLandingMarker(game.predictedBounce.x, game.predictedBounce.z, game.bouncesOnSide === 0, false, 'normal');

    // Human-like AI reaction delay before sprinting toward your shot!
    if (game.aiReactTimer > 0) {
      game.aiReactTimer = Math.max(0, game.aiReactTimer - dt);
    } else if (game.aiPlannedHit) {
      // AI spotted a shallow floating ball -> position right at the post-bounce apex (or mid-court overhead) to SMASH!
      const smashTargetX = Math.max(-5.2, Math.min(5.2, game.predictedIntercept.x));
      const smashTargetZ = Math.max(-9.6, Math.min(-4.2, game.predictedIntercept.z - 0.15));
      opponent.setTarget(smashTargetX, smashTargetZ);
    } else {
      const aiTargetX = Math.max(-5.8, Math.min(5.8, game.predictedIntercept.x));
      const aiDeepCap = game.difficulty === 'ace' ? -14.2 : game.difficulty === 'pro' ? -13.2 : -12.0;
      const aiTargetZ = Math.max(aiDeepCap, Math.min(-5.6, game.predictedIntercept.z - 0.25));
      opponent.setTarget(aiTargetX, aiTargetZ);
    }
    if (game.aiPlannedHit && game.ballPos.z < -0.3 && !game.aiSwingTriggered) {
      opponent.startServeToss(); // Overhead wind-up telegraph so the player sees the smash coming!
      game.aiSwingTriggered = true;
    } else if (!game.aiPlannedHit && game.ballPos.z < -2.0) {
      opponent.setPrep(game.predictedIntercept.x < opponent.x ? 'forehand' : 'backhand');
    }

    // Check if AI physically reached the ball in time to return it!
    // Pro/Ace AI can defend deep behind the baseline, half-volley, and SMASH shallow floating balls!
    const aiDistX = Math.abs(game.ballPos.x - opponent.x);
    const aiDistZ = Math.abs(game.ballPos.z - opponent.z);
    const aiZReach = game.difficulty === 'ace' ? 2.4 : game.difficulty === 'pro' ? 2.0 : 1.65;
    const canAirSmash = game.aiPlannedHit && game.bouncesOnSide === 0 && game.ballPos.z <= opponent.z + 1.8 && game.ballPos.z >= opponent.z - 0.8 && game.ballPos.y >= 1.10 && game.ballPos.y <= 3.3 && aiDistX <= cfg.aiReach * 1.05 && aiDistZ <= 2.4;
    const canHalfVolley = game.difficulty === 'ace' && game.bouncesOnSide === 0 && game.ballPos.z <= opponent.z + 1.0 && game.ballPos.z >= opponent.z - 0.9 && game.ballPos.y <= 1.75;
    const aiBehindLimit = game.difficulty === 'ace' ? 0.55 : game.difficulty === 'pro' ? 0.45 : 0.35; // ball behind the AI body
    if (canAirSmash) {
      executeAIShot(false, false, true);
    } else if ((game.bouncesOnSide === 1 || canHalfVolley) && game.ballPos.z <= opponent.z + 1.4 && game.ballPos.z >= opponent.z - aiBehindLimit && aiDistX <= cfg.aiReach && aiDistZ <= aiZReach) {
      const aiStretched = aiDistX >= cfg.aiReach * 0.62 || Math.hypot(opponent.vx, opponent.vz) > cfg.aiSpeed * 0.78;
      // When planning a bounce-smash, let the shallow ball rise to hitting height instead of tapping it right off the court!
      const waitingForSmashRise = game.aiPlannedHit && !aiStretched && game.bouncesOnSide === 1 && game.ballPos.y < 0.85 && game.ballVel.y > 0.6 && game.ballPos.z > opponent.z - 0.35;
      if (!waitingForSmashRise) {
        const bounceSmash = game.aiPlannedHit && !aiStretched && game.bouncesOnSide === 1 && (game.ballPos.y >= 0.85 || game.ballVel.y <= 0.6);
        executeAIShot(false, aiStretched, bounceSmash);
      }
    }
  }

  // Out of arena safety cap
  if (Math.abs(game.ballPos.z) > 19 || Math.abs(game.ballPos.x) > 15) {
    const bouncedIn = game.bouncesOnSide >= 1;
    const winner = bouncedIn ? game.lastHitter : (game.lastHitter === 'you' ? 'ai' : 'you');
    const headline = bouncedIn ? (winner === 'you' || is2P ? 'WINNER!' : 'MISS') : 'OUT!';
    const detail = bouncedIn ? (winner === 'you' ? '制胜分！' : '对手制胜分') : '出界';
    awardPoint(winner, headline, detail);
  }
}

// ==================== UNIFIED LEFT SIDEBAR MENU & 3-INPUT NAVIGATION ====================

const DIFF_ORDER = ['pro', 'ace'];
const PAUSE_ITEMS = [
  { id: 'resume', label: '继续比赛', sub: '回到当前回合', primary: true },
  { id: 'restart', label: '重新开局', sub: '比分清零重来' },
  { id: 'difficulty', label: '切换难度', sub: '公开赛 / 大师赛' },
  { id: 'lobby', label: '返回大厅', sub: '退出本场网球' },
];

let airMouseTracker = null;
let airMouse = null;
import('../../../shared/game-shell.js')
  .then(({ AirMouseController, SixAxisTracker }) => {
    airMouseTracker = new SixAxisTracker();
    airMouse = new AirMouseController({
      clickSelector: 'button, a, .mode-toggle-btn, .diff-row, .swing-sens-btn, .sidebar-primary-btn, .sidebar-list-btn, .score-menu-btn, .ws-alert-btn',
    });
    if (menuMode !== null && menuMode !== 'grip' && game.streamingLive) {
      airMouse.setEnabled(true);
      airMouse.focusPrimaryOrCenter();
    }
  })
  .catch(() => {
    // Optional shared Air-Mouse module not installed yet; waveNav + sidebarNav handle Stick/TV navigation.
  });

let menuMode = 'grip'; // 'grip' | 'difficulty' | 'pause' | null
let lastKnownDevices = [];
let lastBridgeStatus = 'connecting';
let lastRosterInfo = { busy: false, assignments: {}, streaming: [], unavailable: [] };
let lastRosterSig = '';
let connectWaitSince = 0;
let lastBridgeLabel = '正在连接本机 VoiceStick…';
let suspendedByBackground = false;
let blurSuspendTimer = null;
let activeSecondaryDeviceId = null;
let claimArmedRole = null;
let handoverDeviceId = null;
let handoverDeviceName = null;
try {
  const rawHandover = sessionStorage.getItem('voicestick_handover_device');
  sessionStorage.removeItem('voicestick_handover_device');
  if (rawHandover) {
    const parsed = JSON.parse(rawHandover);
    if (parsed?.id && Date.now() - (parsed.ts || 0) < 8000) {
      handoverDeviceId = parsed.id;
      handoverDeviceName = parsed.name || null;
    }
  }
} catch {
  // ignore
}

const secondaryHold = new SecondaryButtonController({
  holdMs: 800,
  showDelayMs: 150,
  icon: 'home',
  label: '继续按住返回游戏大厅',
  subLabel: '松开取消',
  doneLabel: '正在返回游戏大厅…',
  onShortPress: (meta) => {
    activeSecondaryDeviceId = null;
    if (menuMode !== null) {
      waveNav.pushButton('secondary');
      return;
    }
    const now = performance.now();
    if (meta?.isP2Btn) {
      if (now - game.lastButtonMsP2 < 240) return;
      game.lastButtonMsP2 = now;
    } else {
      if (now - game.lastButtonMs < 240) return;
      game.lastButtonMs = now;
    }
    openMenu('pause');
  },
  onHoldComplete: (meta) => {
    activeSecondaryDeviceId = null;
    const hapticRole = game.mode === '2p'
      ? (meta?.isP2Btn ? 'rightHand' : 'leftHand')
      : 'racket';
    try {
      bridge.triggerHaptic({ intensity: 0.82, durationMs: 28, freqHz: 185, brake: 2, role: hapticRole });
    } catch {
      // ignore
    }
    exitToLobby();
  },
});

function suspendGameForBackground() {
  clearTimeout(blurSuspendTimer);
  blurSuspendTimer = null;
  secondaryHold.cancel();
  activeSecondaryDeviceId = null;
  claimArmedRole = null;
  if (menuMode === null) {
    openMenu('pause');
  }
  if (suspendedByBackground) return;
  suspendedByBackground = true;
  airMouse?.setEnabled(false);
  try {
    bridge.releaseDevices();
  } catch {
    // ignore
  }
}

function resumeGameFromBackground() {
  clearTimeout(blurSuspendTimer);
  blurSuspendTimer = null;
  if (document.hidden || !suspendedByBackground) return;
  suspendedByBackground = false;
  syncClaimOrAssignments();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    suspendGameForBackground();
  } else if (document.hasFocus()) {
    resumeGameFromBackground();
  }
});

window.addEventListener('blur', () => {
  clearTimeout(blurSuspendTimer);
  blurSuspendTimer = setTimeout(() => {
    if (!document.hasFocus() || document.hidden) {
      suspendGameForBackground();
    }
  }, 250);
});

window.addEventListener('focus', () => {
  resumeGameFromBackground();
});

window.addEventListener('pagehide', () => {
  secondaryHold.cancel();
  activeSecondaryDeviceId = null;
  try {
    bridge.releaseDevices();
  } catch {
    // ignore
  }
});

function sameId(a, b) {
  return Boolean(a && b && String(a).toUpperCase() === String(b).toUpperCase());
}

function getPauseItems() {
  if (game.mode === '2p') {
    return [
      { id: 'resume', label: '继续双人对战', sub: '回到当前回合', primary: true },
      { id: 'restart', label: '重新开局', sub: '比分清零重来' },
      { id: 'grip', label: '切换模式', sub: '1P 单人 / 2P 分屏' },
      { id: 'lobby', label: '返回大厅', sub: '退出本场网球' },
    ];
  }
  return PAUSE_ITEMS;
}

// Unified 3-input focus manager (TV Remote D-Pad + VoiceStick/Handle + Mouse/Air-Mouse)
const sidebarNav = {
  current: null,
  lastCol: 0,

  isVisible(el) {
    if (!el || el.hidden || el.disabled) return false;
    let node = el;
    while (node && node !== document.body) {
      if (node.hidden) return false;
      node = node.parentElement;
    }
    return el.offsetParent !== null || getComputedStyle(el).display !== 'none';
  },

  getRows() {
    if (!gameSidebar || menuMode === null) return [];
    const items = Array.from(gameSidebar.querySelectorAll('[data-nav-item]')).filter((el) => this.isVisible(el));
    const rows = [];
    const groupMap = new Map();
    for (const el of items) {
      const grp = el.getAttribute('data-nav-group');
      if (grp) {
        if (!groupMap.has(grp)) {
          const row = [el];
          groupMap.set(grp, row);
          rows.push(row);
        } else {
          groupMap.get(grp).push(el);
        }
      } else {
        rows.push([el]);
      }
    }
    return rows;
  },

  clearFocus() {
    if (!gameSidebar) return;
    gameSidebar.querySelectorAll('.tv-focused').forEach((el) => el.classList.remove('tv-focused'));
    this.current = null;
  },

  focusElement(el, scroll = true) {
    if (!el || !this.isVisible(el)) return false;
    if (this.current === el && el.classList.contains('tv-focused')) return true;
    if (gameSidebar) {
      gameSidebar.querySelectorAll('.tv-focused').forEach((node) => {
        if (node !== el) node.classList.remove('tv-focused');
      });
    }
    el.classList.add('tv-focused');
    this.current = el;
    if (scroll && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'nearest' });
      } catch {
        el.scrollIntoView();
      }
    }
    return true;
  },

  findCoords(rows) {
    if (!this.current) return null;
    for (let r = 0; r < rows.length; r++) {
      const c = rows[r].indexOf(this.current);
      if (c >= 0) return { r, c };
    }
    return null;
  },

  focusDefault() {
    if (menuMode === null) {
      this.clearFocus();
      return;
    }
    let target = null;
    if (menuMode === 'grip') {
      // Mode step has no CTA buttons: keyboard/voice/tilt acts on the whole step,
      // so focus simply mirrors the currently active 1P / 2P card.
      target = modeToggleGroup?.querySelector('.mode-toggle-btn.active') || null;
    } else if (menuMode === 'difficulty') {
      target = diffCardsEl?.querySelector('.diff-row.selected') || btnDiffStart;
    } else if (menuMode === 'pause') {
      target = pauseMenuListEl?.querySelector('[data-nav-item]') || null;
    }
    if (target && this.isVisible(target)) {
      this.focusElement(target, false);
      return;
    }
    const rows = this.getRows();
    if (rows.length > 0 && rows[0].length > 0) {
      this.focusElement(rows[0][0], false);
    }
  },

  moveVertical(delta) {
    const rows = this.getRows();
    if (!rows.length) return;
    const pos = this.findCoords(rows);
    if (!pos) {
      this.focusDefault();
      return;
    }
    const nextR = (pos.r + delta + rows.length) % rows.length;
    const nextRow = rows[nextR];
    const col = Math.min(nextRow.length - 1, pos.c > 0 ? pos.c : this.lastCol);
    this.lastCol = col;
    this.focusElement(nextRow[col], true);
  },

  moveHorizontal(delta) {
    const rows = this.getRows();
    if (!rows.length) return;
    const pos = this.findCoords(rows);
    if (!pos) {
      this.focusDefault();
      return;
    }
    const el = this.current;
    // Adjust range slider directly with Left/Right keys
    if (el && el.tagName === 'INPUT' && el.type === 'range') {
      const curVal = Number(el.value) || 380;
      syncSwingThresholdUI(Math.max(220, Math.min(600, curVal + delta * 20)));
      return;
    }
    const row = rows[pos.r];
    if (row.length > 1) {
      const nextC = (pos.c + delta + row.length) % row.length;
      this.lastCol = nextC;
      this.focusElement(row[nextC], true);
      return;
    }
    // In difficulty view, Left/Right on a difficulty row or Start button cycles difficulty conveniently
    if (menuMode === 'difficulty' && (el?.classList.contains('diff-row') || el === btnDiffStart)) {
      const curIdx = DIFF_ORDER.indexOf(game.difficulty);
      const nextIdx = Math.max(0, Math.min(DIFF_ORDER.length - 1, curIdx + delta));
      if (nextIdx !== curIdx) {
        setDifficulty(DIFF_ORDER[nextIdx], false);
        const nextRowEl = diffCardsEl?.querySelector(`.diff-row[data-diff="${DIFF_ORDER[nextIdx]}"]`);
        if (el?.classList.contains('diff-row') && nextRowEl) {
          this.focusElement(nextRowEl, true);
        }
      }
    }
  },

  activateFocused() {
    if (menuMode === null) return false;
    if (!this.current || !this.isVisible(this.current)) {
      this.focusDefault();
    }
    const el = this.current;
    if (!el) return false;
    if (el.tagName === 'INPUT' && el.type === 'range') {
      // Pressing OK on sensitivity slider advances focus to primary CTA
      if (menuMode === 'difficulty' && btnDiffStart) this.focusElement(btnDiffStart, true);
      else this.moveVertical(1);
      return true;
    }
    el.click();
    return true;
  },
};

gameSidebar?.addEventListener('mouseover', (e) => {
  const item = e.target.closest('[data-nav-item]');
  if (item && sidebarNav.isVisible(item)) {
    sidebarNav.focusElement(item, false);
  }
});

sidebarScrim?.addEventListener('click', () => {
  if (menuMode === 'pause') {
    sfx.ensure();
    closeMenu();
  }
});

function pushModeAssignments() {
  if (suspendedByBackground || document.hidden) return;
  if (!bridge.authorized && !bridge._roleSwitchInFlight) return;
  if (game.mode === '2p') {
    if (game.boundDeviceId && game.p2DeviceId && !sameId(game.p2DeviceId, game.boundDeviceId)) {
      // VoiceStickApp MotionRole enum only supports 'racket' | 'leftHand' | 'rightHand'
      // and requires every requested role to be assigned. Map 1P -> leftHand, 2P -> rightHand.
      bridge.assignDevices({
        leftHand: game.boundDeviceId,
        rightHand: game.p2DeviceId,
      });
    } else if (game.boundDeviceId) {
      bridge.assignDevices({ racket: game.boundDeviceId });
    }
  } else if (game.boundDeviceId) {
    bridge.assignDevices({ racket: game.boundDeviceId });
  }
}

function syncClaimOrAssignments() {
  if (suspendedByBackground || document.hidden) return;
  if (!bridge.authorized && !bridge._roleSwitchInFlight) return;
  if (game.boundDeviceId) {
    if (game.mode === '2p') {
      if (game.p2DeviceId && !sameId(game.p2DeviceId, game.boundDeviceId)) {
        claimArmedRole = null;
        pushModeAssignments();
      } else {
        pushModeAssignments();
        if (claimArmedRole !== 'rightHand') {
          claimArmedRole = 'rightHand';
          bridge.armClaim('rightHand', { keepExisting: true });
        }
      }
    } else {
      claimArmedRole = null;
      pushModeAssignments();
    }
    return;
  }
  if (lastKnownDevices.length > 0 && claimArmedRole !== 'racket') {
    claimArmedRole = 'racket';
    bridge.armClaim('racket', { keepExisting: false });
  }
}

function update2PBindUI() {
  const is2P = game.mode === '2p';
  if (p1BindDotEl) p1BindDotEl.className = `sensor-dot ${game.streamingLive ? 'live' : ''}`;
  if (p1BindTextEl) {
    p1BindTextEl.textContent = game.streamingLive && game.boundDeviceName
      ? `${game.boundDeviceName} · 已连接 (${game.hz || 95} Hz)`
      : (game.boundDeviceName
          ? `${game.boundDeviceName} · 连接中…`
          : (lastKnownDevices.length > 0
              ? '按一下 1P 手柄主按键绑定'
              : ((lastBridgeStatus === 'connecting' || lastBridgeStatus === 'handshaking') ? '手柄连接中…' : '未连接')));
  }
  if (p2BindDotEl) p2BindDotEl.className = `sensor-dot ${game.p2StreamingLive ? 'live' : ''}`;
  if (p2BindTextEl) {
    p2BindTextEl.textContent = game.p2StreamingLive && game.p2DeviceName
      ? `${game.p2DeviceName} · 已连接 (${game.p2Hz || 95} Hz)`
      : (game.p2DeviceName
          ? `${game.p2DeviceName} · 连接中…`
          : (game.boundDeviceId ? '请 2P 按一下手柄主按键绑定' : '等待绑定 2P 手柄'));
  }
  if (sensorDotP2) sensorDotP2.className = `sensor-dot ${game.p2StreamingLive ? 'live' : ''}`;
  if (sensorStatusP2) {
    sensorStatusP2.textContent = game.p2StreamingLive && game.p2DeviceName
      ? `${game.p2DeviceName} · ${game.p2Hz || 95} Hz`
      : '等待 2P 设备';
  }
}

function updateSidebarHeader() {
  const is2P = game.mode === '2p';
  if (menuMode === 'grip') {
    if (gripKickerEl) gripKickerEl.textContent = is2P ? '2P SPLIT-SCREEN · 双人分屏' : 'STEP 1 / 2 · 对战准备';
    if (gripTitleEl) gripTitleEl.textContent = is2P ? '双人分屏对战' : '选择对战模式';
  } else if (menuMode === 'difficulty') {
    if (gripKickerEl) gripKickerEl.textContent = 'STEP 2 / 2 · 选择赛制';
    if (gripTitleEl) gripTitleEl.textContent = '选择赛事难度';
  } else if (menuMode === 'pause') {
    if (gripKickerEl) gripKickerEl.textContent = is2P ? '2P MATCH PAUSED' : 'MATCH PAUSED';
    if (gripTitleEl) gripTitleEl.textContent = game.matchOver ? '比赛结束' : '比赛已暂停';
  }
}

function setMatchMode(nextMode, resetScores = true) {
  const m = nextMode === '2p' ? '2p' : '1p';
  const changed = game.mode !== m;
  game.mode = m;
  const is2P = m === '2p';

  document.body.classList.toggle('mode-2p', is2P);
  stadium.setSplitScreen(is2P);
  if (splitDivider) splitDivider.hidden = !is2P;
  if (teamLabelYou) teamLabelYou.textContent = is2P ? '1P' : 'YOU';
  if (teamLabelAi) teamLabelAi.textContent = is2P ? '2P' : 'AI';
  if (hudDiffLabel) {
    hudDiffLabel.textContent = is2P ? '双人分屏' : DIFFICULTY[game.difficulty].label;
    hudDiffLabel.dataset.diff = is2P ? '2p' : game.difficulty;
  }
  if (gripGuide1pEl) gripGuide1pEl.hidden = is2P;
  if (p2BindPanelEl) p2BindPanelEl.hidden = false;
  document.getElementById('p2-bind-row')?.toggleAttribute('hidden', !is2P);
  const bindLabel = document.getElementById('bind-panel-label');
  if (bindLabel) bindLabel.textContent = is2P ? '分屏手柄状态' : '手柄状态';
  const p1Tag = document.getElementById('p1-row-tag');
  if (p1Tag) p1Tag.textContent = is2P ? '1P · 左屏' : '1P';
  if (gripConfirmLabelEl) gripConfirmLabelEl.textContent = is2P ? '开始双人分屏对战' : '下一步 · 选择难度';
  if (telemetryCardP2) telemetryCardP2.hidden = !is2P;
  if (actionPromptP2) actionPromptP2.hidden = !is2P || menuMode !== null;

  if (modeToggleGroup) {
    modeToggleGroup.querySelectorAll('.mode-toggle-btn').forEach((btn) => {
      const isActive = btn.dataset.mode === m;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    // Keep TV/Stick focus pinned to the active card while on the mode step
    if (menuMode === 'grip') {
      const activeCard = modeToggleGroup.querySelector('.mode-toggle-btn.active');
      if (activeCard) sidebarNav.focusElement(activeCard, false);
    }
  }
  if (kbHint) {
    kbHint.textContent = is2P
      ? '键盘试玩：1P 空格/F/Q/E · 2P Enter/J/U/O'
      : '键盘试玩：空格 发球/正手 · F 反手 · Q 上旋 · E 切削 · Esc 菜单';
    kbHint.hidden = is2P ? (game.streamingLive && game.p2StreamingLive) : game.streamingLive;
  }

  // 2P mode uses press-primary-to-claim for any unbound player so the right stick maps to 1P/2P.
  syncClaimOrAssignments();
  update2PBindUI();
  updateSidebarHeader();

  if (menuMode === 'grip') {
    player.setPosition(0, 11.4);
    opponent.setPosition(0, -11.4);
    player.setPrep('ready');
    opponent.setPrep('ready');
  } else if (changed && resetScores) {
    resetMatchScores();
  }
  updateMenuStatusBanner();
}

function setDifficulty(nextDiff, announce = false) {
  if (!DIFFICULTY[nextDiff]) return;
  game.difficulty = nextDiff;
  if (hudDiffLabel && game.mode !== '2p') {
    hudDiffLabel.textContent = DIFFICULTY[nextDiff].label;
    hudDiffLabel.dataset.diff = nextDiff;
  }
  if (diffCardsEl) {
    diffCardsEl.querySelectorAll('.diff-row').forEach((card) => {
      card.classList.toggle('selected', card.dataset.diff === nextDiff);
    });
  }
  matchLog.write('difficulty_changed', { difficulty: game.difficulty });
  if (announce) showCallout(`难度：${DIFFICULTY[game.difficulty].label}`, '', 900);
}

function resetMatchScores() {
  game.matchOver = false;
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
  secondaryHold.cancel();
  activeSecondaryDeviceId = null;
  claimArmedRole = null;
  try {
    sessionStorage.removeItem('voicestick_handover_device');
  } catch {
    // ignore
  }
  try {
    bridge.releaseDevices();
  } catch {
    // ignore
  }
  window.location.href = '../?remote=1';
}

function updateMenuStatusBanner() {
  const browser = detectBrowserSupport();
  let cls = 'sidebar-status-line';
  let text = lastBridgeLabel || (game.mode === '2p' ? '未连接手柄' : '未连接手柄');

  if (!browser.supported) {
    cls = 'sidebar-status-line warn';
    text = `当前浏览器（${browser.name}）限制连接，建议 Chrome / Edge`;
  } else if (lastBridgeStatus === 'auth_required') {
    cls = 'sidebar-status-line warn';
    text = '请在弹出的 VoiceStick 授权窗口中点击「允许」…';
  } else if (lastBridgeStatus === 'auth_denied') {
    cls = 'sidebar-status-line warn';
    text = '已拒绝授权，请刷新页面后重试';
  } else if (game.mode === '2p') {
    if (game.streamingLive && game.p2StreamingLive) {
      cls = 'sidebar-status-line live';
      text = `双人就绪 · 1P ${game.boundDeviceName} / 2P ${game.p2DeviceName}`;
    } else if (game.streamingLive || game.boundDeviceId) {
      cls = 'sidebar-status-line warn';
      text = '1P 已就绪 · 请 2P 按一下手柄主按键绑定';
    } else if (lastKnownDevices.length > 0) {
      cls = 'sidebar-status-line warn';
      text = `已发现 ${lastKnownDevices.length} 台设备 · 按一下手柄主按键绑定 1P`;
    }
  } else if (game.streamingLive && game.boundDeviceName) {
    cls = 'sidebar-status-line live';
    text = `${game.boundDeviceName} 已连接 (${game.hz || 95} Hz)`;
  } else if (game.boundDeviceId) {
    cls = 'sidebar-status-line warn';
    text = `${game.boundDeviceName || 'VoiceStick'} 正在接收体感数据…`;
  } else if (lastKnownDevices.length > 0) {
    cls = 'sidebar-status-line warn';
    text = `已发现 ${lastKnownDevices.length} 台设备 · 按一下手柄主按键绑定球拍`;
  }

  if (gripStatusEl) gripStatusEl.className = cls;
  if (sidebarStatusTextEl) sidebarStatusTextEl.textContent = text;
  refreshConnectToast();
}

// Visible connection / press-to-claim hint pill at top-center.
function refreshConnectToast() {
  const toast = document.getElementById('connect-toast');
  if (!toast) return;
  const waitingStatus = lastBridgeStatus === 'connecting' || lastBridgeStatus === 'handshaking' || lastBridgeStatus === 'auth_required';
  const waitingClaim1P = lastBridgeStatus === 'connected' && lastKnownDevices.length > 0 && !game.boundDeviceId;
  const waitingClaim2P = lastBridgeStatus === 'connected' && game.mode === '2p' && game.boundDeviceId && !game.p2DeviceId;
  const waitingStream1P = lastBridgeStatus === 'connected' && Boolean(game.boundDeviceId) && !game.streamingLive;
  const waitingStream2P = lastBridgeStatus === 'connected' && game.mode === '2p' && Boolean(game.p2DeviceId) && !game.p2StreamingLive;
  const show = waitingStatus || waitingClaim1P || waitingClaim2P || waitingStream1P || waitingStream2P;
  toast.hidden = !show;
  toast.classList.toggle('is-prompt', Boolean((waitingClaim1P || waitingClaim2P) && !waitingStatus && !waitingStream1P && !waitingStream2P));
  if (!show) {
    connectWaitSince = 0;
    return;
  }
  if (!connectWaitSince) connectWaitSince = performance.now();
  const text = document.getElementById('connect-toast-text');
  if (!text) return;
  let msg = '手柄连接中…';
  if (lastBridgeStatus === 'auth_required') {
    msg = '请在弹出的 VoiceStick 窗口中点击「允许」…';
  } else if (waitingClaim1P) {
    msg = lastKnownDevices.length > 1
      ? `已发现 ${lastKnownDevices.length} 台手柄 · 按一下你想用的手柄主按键绑定球拍`
      : '按一下手柄主按键，绑定球拍开始游戏';
  } else if (waitingStream1P || waitingStream2P) {
    if (lastRosterInfo.busy) msg = 'VoiceStick 正在语音输入中，松开语音键或稍等片刻…';
    else msg = '正在接收手柄体感数据…';
  } else if (waitingClaim2P) {
    msg = '1P 已就绪 · 请 2P 按一下手柄主按键绑定';
  }
  text.textContent = msg;
}

// Self-heal: only retry an already-bound device whose stream has not arrived yet.
setInterval(() => {
  if (suspendedByBackground || document.hidden) return;
  if (lastBridgeStatus !== 'connected' || !bridge.authorized || lastKnownDevices.length === 0) return;
  const stuck1P = Boolean(game.boundDeviceId) && !game.streamingLive;
  const stuck2P = game.mode === '2p' && Boolean(game.p2DeviceId) && !game.p2StreamingLive;
  if ((!stuck1P && !stuck2P) || lastRosterInfo.busy) {
    refreshConnectToast();
    return;
  }
  matchLog.write('stream_retry_assign', { waitedS: Number(((performance.now() - (connectWaitSince || performance.now())) / 1000).toFixed(1)) });
  pushModeAssignments();
  refreshConnectToast();
}, 2000);

function renderPauseMenu() {
  if (!pauseMenuListEl) return;
  const items = getPauseItems();
  pauseMenuListEl.innerHTML = '';
  const primaryItem = items.find((i) => i.primary);
  const secondaryItems = items.filter((i) => !i.primary);

  if (primaryItem) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-nav-item', '');
    btn.className = 'sidebar-primary-btn vs-primary-btn pause-hero-btn';
    btn.innerHTML = `<span class="pause-btn-title">${primaryItem.label}</span><span class="pause-btn-sub">${primaryItem.sub || ''}</span>`;
    btn.addEventListener('click', () => activatePauseItem(primaryItem.id));
    pauseMenuListEl.appendChild(btn);
  }

  if (secondaryItems.length) {
    const row = document.createElement('div');
    row.className = 'pause-secondary-grid';
    secondaryItems.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-nav-item', '');
      btn.className = `sidebar-list-btn pause-card-btn${item.id === 'lobby' ? ' is-exit' : ''}`;
      btn.innerHTML = `<span class="pause-btn-title">${item.label}</span><span class="pause-btn-sub">${item.sub || ''}</span>`;
      btn.addEventListener('click', () => activatePauseItem(item.id));
      row.appendChild(btn);
    });
    pauseMenuListEl.appendChild(row);
  }
}

function renderRemoteMenu(preserveFocus = false) {
  const isOpen = menuMode !== null;
  document.body.classList.toggle('menu-open', isOpen);
  document.body.classList.toggle('pause-open', menuMode === 'pause');

  if (sidebarOverlay) sidebarOverlay.hidden = !isOpen;
  if (stageGripEl) stageGripEl.hidden = menuMode !== 'grip';
  if (stageDiffEl) stageDiffEl.hidden = menuMode !== 'difficulty';
  if (stagePauseEl) stagePauseEl.hidden = menuMode !== 'pause';

  const inPreMatchWizard = menuMode === 'grip' || menuMode === 'difficulty';
  if (scoreboardPill) scoreboardPill.hidden = inPreMatchWizard;
  if (actionPrompt) actionPrompt.hidden = isOpen;
  if (actionPromptP2) actionPromptP2.hidden = game.mode !== '2p' || isOpen;

  if (menuMode === 'grip') {
    player.setPosition(0, 11.4);
    player.setPrep('ready');
    if (game.mode === '2p') {
      opponent.setPosition(0, -11.4);
      opponent.setPrep('ready');
    }
  } else if (menuMode === 'difficulty') {
    setDifficulty(game.difficulty, false);
  } else if (menuMode === 'pause') {
    renderPauseMenu();
  }
  updateSidebarHeader();
  update2PBindUI();
  updateMenuStatusBanner();
  if (isOpen) {
    if (!(preserveFocus && sidebarNav.current && sidebarNav.isVisible(sidebarNav.current))) {
      sidebarNav.focusDefault();
    }
  } else {
    sidebarNav.clearFocus();
  }
}

function openMenu(mode) {
  menuMode = mode;
  poseTracker.recenterYaw();
  poseTrackerP2.recenterYaw();
  waveNav.reset();
  renderRemoteMenu();
  // The mode step is gesture-driven (tilt to switch, voice to confirm) — no pointer needed.
  if (game.streamingLive && airMouse) {
    airMouse.setEnabled(true);
    airMouse.focusPrimaryOrCenter();
  }
}

function closeMenu() {
  pushModeAssignments();
  menuMode = null;
  airMouse?.setEnabled(false);
  poseTracker.recenterYaw();
  poseTrackerP2.recenterYaw();
  waveNav.reset();
  renderRemoteMenu();
}

function confirmGripAndProceed() {
  sfx.ensure();
  if (game.mode === '2p' && !(game.streamingLive && game.p2StreamingLive)) {
    const missing = !game.streamingLive && !game.p2StreamingLive ? '1P 和 2P 手柄' : (!game.streamingLive ? '1P 手柄' : '2P 手柄');
    showCallout('手柄未就绪', `请先连接${missing}（两支手柄都有数据才能开始）`, 1800);
    return;
  }
  poseTracker.recenter();
  poseTrackerP2.recenter();
  pushModeAssignments();
  if (game.mode === '2p') {
    resetMatchScores();
    closeMenu();
    return;
  }
  openMenu('difficulty');
}

function startMatchWithDifficulty() {
  sfx.ensure();
  poseTracker.recenterYaw();
  poseTrackerP2.recenterYaw();
  resetMatchScores();
  closeMenu();
}

function activatePauseItem(id) {
  sfx.ensure();
  switch (id) {
    case 'resume':
      if (game.matchOver) resetMatchScores();
      closeMenu();
      break;
    case 'difficulty':
      openMenu('difficulty');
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
    if (menuMode !== 'grip' && menuMode !== 'difficulty' && menuMode !== 'pause') return;
    // While the virtual mouse is hovering a card/button, the pointer wins: tilt must not flip the
    // selection underneath the cursor (otherwise clicking 1P/2P fights with tilt switching).
    if ((menuMode === 'grip' || menuMode === 'difficulty') && airMouse?.enabled && airMouse.hoveredEl) return;
    const now = performance.now();
    const isHandheld = sample.coordinateFrame === 'right_up_front';
    const ax = isHandheld ? sample.accel[0] : sample.accel[1];
    const ay = isHandheld ? sample.accel[1] : -sample.accel[0];
    const az = sample.accel[2];
    const mag = Math.hypot(ax, ay, az);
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
      delta = -1;
    } else if (rollRight >= 0.42) {
      delta = 1;
    }
    if (!delta) return;

    this.armed = false;
    this.neutralSinceMs = 0;
    this.lastStepMs = now;
    stepMenuByDelta(delta);
  },
  pushButton(button) {
    const now = performance.now();
    if (now - this.lastButtonMs < 240) return;
    this.lastButtonMs = now;

    if (button === 'primary') {
      // Mode step: no CTA button exists — voice/OK button confirms the highlighted
      // 1P / 2P card and advances to the next step (difficulty or split-screen).
      if (menuMode === 'grip') {
        confirmGripAndProceed();
        return;
      }
      if (menuMode === 'difficulty') {
        startMatchWithDifficulty();
        return;
      }
      if (sidebarNav.activateFocused()) return;
      if (menuMode === 'pause') closeMenu();
      return;
    }
    if (button === 'secondary') {
      if (menuMode === 'grip') exitToLobby();
      else if (menuMode === 'difficulty') openMenu('grip');
      else if (menuMode === 'pause') closeMenu();
    }
  },
};

// After a gesture changes the selection, drop stale focus / virtual-cursor hover so only the
// selected card stays highlighted (no leftover highlights on other cards).
function clearMenuHoverResidue() {
  sidebarNav.clearFocus();
  airMouse?._clearHover?.();
  const sel = menuMode === 'difficulty'
    ? diffCardsEl?.querySelector('.diff-row.selected')
    : (menuMode === 'grip' ? modeToggleGroup?.querySelector('.mode-toggle-btn.active') : null);
  if (sel) sidebarNav.focusElement(sel, false);
}

function stepMenuByDelta(delta) {
  if (menuMode === 'grip') {
    cycleMatchMode(delta);
    clearMenuHoverResidue();
  } else if (menuMode === 'difficulty') {
    const curIdx = DIFF_ORDER.indexOf(game.difficulty);
    const nextIdx = Math.max(0, Math.min(DIFF_ORDER.length - 1, curIdx + delta));
    if (nextIdx !== curIdx) {
      setDifficulty(DIFF_ORDER[nextIdx], false);
      clearMenuHoverResidue();
    }
  } else if (menuMode === 'pause') {
    sidebarNav.moveVertical(delta);
  }
}

const MODE_ORDER = ['1p', '2p'];

// Tilt / gesture driven 1P <-> 2P switching on the mode step
function cycleMatchMode(delta) {
  const curIdx = Math.max(0, MODE_ORDER.indexOf(game.mode));
  const nextIdx = Math.max(0, Math.min(MODE_ORDER.length - 1, curIdx + delta));
  if (nextIdx === curIdx) return;
  applyMatchModeSelection(MODE_ORDER[nextIdx]);
}

function applyMatchModeSelection(nextMode) {
  const target = nextMode === '2p' ? '2p' : '1p';
  if (target === game.mode) return;
  sfx.ensure();
  setMatchMode(target, true);
  showCallout(
    target === '2p' ? '双人分屏 1P / 2P' : '单人 vs AI',
    target === '2p' ? '连第 2 支手柄即可同屏对战' : '与 AI 对手对战',
    900
  );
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
            : '未检测到本机 VoiceStick App，正在重连…';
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

function resolveAirClickTarget() {
  if (!airMouse) return null;
  if (airMouse.hoveredEl) return airMouse.hoveredEl;
  try {
    const pt = typeof airMouse._getStabilizedClickPoint === 'function'
      ? airMouse._getStabilizedClickPoint(performance.now())
      : { x: airMouse.x, y: airMouse.y };
    return airMouse._findDirectClickableAt(pt.x, pt.y);
  } catch {
    return null;
  }
}

const bridge = new MotionBridgeClient({
  wsUrl: WS_URL,
  autoRequestOnWelcome: false,
  onStatus(status, label) {
    lastBridgeStatus = status;
    lastBridgeLabel = label;
    matchLog.write('bridge_status', { status, label });
    refreshConnectToast();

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
      secondaryHold.cancel();
      activeSecondaryDeviceId = null;
      claimArmedRole = null;
      const wasLive = game.streamingLive || game.p2StreamingLive;
      game.streamingLive = false;
      game.boundDeviceId = null;
      game.boundDeviceName = null;
      game.hz = 0;
      game.p2StreamingLive = false;
      game.p2DeviceId = null;
      game.p2DeviceName = null;
      game.p2Hz = 0;
      lastKnownDevices = [];

      sensorDot.className = 'sensor-dot err';
      sensorStatus.textContent = label;
      kbHint.hidden = false;
      update2PBindUI();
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
        renderRemoteMenu(true);
      } else {
        updateMenuStatusBanner();
      }
      return;
    }

    sensorDot.className = 'sensor-dot';
    if (!game.streamingLive) sensorStatus.textContent = label;
    kbHint.hidden = game.mode === '2p' ? (game.streamingLive && game.p2StreamingLive) : game.streamingLive;
    update2PBindUI();
    updateWsAlertBanner(status, label);
    updateMenuStatusBanner();
  },
  onRoster(roster) {
    lastRosterInfo = {
      busy: Boolean(roster.busy),
      assignments: roster.assignments || {},
      streaming: Array.isArray(roster.streaming) ? roster.streaming : [],
      unavailable: Array.isArray(roster.unavailable) ? roster.unavailable : [],
    };
    const rosterSig = JSON.stringify([lastRosterInfo.busy, lastRosterInfo.assignments, lastRosterInfo.streaming, lastRosterInfo.unavailable, (roster.devices || []).length]);
    if (rosterSig !== lastRosterSig) {
      lastRosterSig = rosterSig;
      matchLog.write('roster_state', { ...lastRosterInfo, devices: (roster.devices || []).length });
    }
    // App marked our device "unavailable" (no frame for ~2.4 s): re-assigning clears the mark and restarts the stream.
    if (!suspendedByBackground && !document.hidden && lastRosterInfo.unavailable.length > 0 && !lastRosterInfo.busy) {
      clearTimeout(window.__vsUnavailableRetry);
      window.__vsUnavailableRetry = setTimeout(() => {
        if (suspendedByBackground || document.hidden) return;
        matchLog.write('stream_retry_unavailable', {});
        pushModeAssignments();
      }, 250);
    }
    lastKnownDevices = Array.isArray(roster.devices) ? roster.devices : [];
    const streamingSet = new Set((roster.streaming || []).map((id) => String(id).toUpperCase()));

    const srvRacket = roster.assignments?.racket || null;
    const srvLeft = roster.assignments?.leftHand || null;
    const srvRight = roster.assignments?.rightHand || null;

    // Keep bridge.lockedRoles synced with server's actual active role keys if any
    const srvKeys = Object.keys(roster.assignments || {});
    if (srvKeys.length > 0 && !bridge._roleSwitchInFlight) {
      if (srvKeys.includes('leftHand') || srvKeys.includes('rightHand')) {
        bridge.lockedRoles = ['leftHand', 'rightHand'];
      } else if (srvKeys.includes('racket')) {
        bridge.lockedRoles = ['racket'];
      }
    }

    let p1Id = game.boundDeviceId || (game.mode === '2p' ? (srvLeft || srvRacket) : (srvRacket || srvLeft)) || null;
    if (!p1Id && handoverDeviceId && lastKnownDevices.some((d) => sameId(d.id, handoverDeviceId))) {
      p1Id = handoverDeviceId;
      handoverDeviceId = null;
    }
    if (p1Id && !lastKnownDevices.some((d) => sameId(d.id, p1Id))) p1Id = null;

    let p2Id = game.mode === '2p' ? (game.p2DeviceId || srvRight || null) : null;
    if (p2Id && (!lastKnownDevices.some((d) => sameId(d.id, p2Id)) || sameId(p2Id, p1Id))) p2Id = null;

    const dev1 = lastKnownDevices.find((d) => sameId(d.id, p1Id));
    const dev2 = lastKnownDevices.find((d) => sameId(d.id, p2Id));
    const live1 = Boolean(p1Id && streamingSet.has(String(p1Id).toUpperCase()));
    const live2 = Boolean(game.mode === '2p' && p2Id && streamingSet.has(String(p2Id).toUpperCase()));

    const wasLive = game.streamingLive || game.p2StreamingLive;
    game.boundDeviceId = p1Id;
    game.boundDeviceName = dev1 ? dev1.name : (p1Id ? handoverDeviceName : null);
    game.streamingLive = live1;
    game.p2DeviceId = p2Id;
    game.p2DeviceName = dev2 ? dev2.name : null;
    game.p2StreamingLive = live2;

    if (game.mode === '2p') {
      if (p1Id && p2Id) {
        claimArmedRole = null;
        if (!sameId(srvLeft, p1Id) || !sameId(srvRight, p2Id)) {
          pushModeAssignments();
        }
      } else if (p1Id) {
        if (!sameId(srvRacket, p1Id) && !sameId(srvLeft, p1Id)) {
          pushModeAssignments();
        }
        if (!suspendedByBackground && !document.hidden && claimArmedRole !== 'rightHand') {
          claimArmedRole = 'rightHand';
          bridge.armClaim('rightHand', { keepExisting: true });
        }
      } else if (!suspendedByBackground && !document.hidden && lastKnownDevices.length > 0 && claimArmedRole !== 'racket') {
        claimArmedRole = 'racket';
        bridge.armClaim('racket', { keepExisting: false });
      }
    } else if (p1Id) {
      claimArmedRole = null;
      if (!sameId(srvRacket, p1Id)) {
        pushModeAssignments();
      }
    } else if (!suspendedByBackground && !document.hidden && lastKnownDevices.length > 0 && claimArmedRole !== 'racket') {
      claimArmedRole = 'racket';
      bridge.armClaim('racket', { keepExisting: false });
    }

    kbHint.hidden = game.mode === '2p' ? (live1 && live2) : live1;
    sensorDot.className = `sensor-dot ${live1 ? 'live' : ''}`;

    if (live1 && dev1) {
      sensorStatus.textContent = `${dev1.name} · ${game.hz || 95} Hz`;
      if (game.phase === 'serve_ready' && game.server === 'you') {
        promptText.textContent = `${game.mode === '2p' ? '1P ' : ''}已绑定球拍 · 按语音键抛球，再挥拍发球！`;
      }
    } else if (p1Id) {
      sensorStatus.textContent = '正在接收体感数据…';
      promptText.textContent = '正在连接 StickS3 体感数据…';
    } else if (lastKnownDevices.length) {
      sensorStatus.textContent = '按一下主按键绑定球拍';
      promptText.textContent = '按一下手柄主按键绑定球拍';
    } else {
      sensorStatus.textContent = '未连接手柄';
    }

    update2PBindUI();
    if (wasLive !== (live1 || live2)) {
      renderRemoteMenu(true);
    } else {
      updateMenuStatusBanner();
    }
  },
  onSample(sample) {
    const devId = String(sample.deviceId || '').toUpperCase();
    const isP2Sample = game.mode === '2p' && game.p2DeviceId && devId === String(game.p2DeviceId).toUpperCase();
    const isP1Sample = !game.boundDeviceId || devId === String(game.boundDeviceId).toUpperCase();

    const now = performance.now();
    if (isP2Sample) {
      if (!game.p2StreamingLive) {
        game.p2StreamingLive = true;
        update2PBindUI();
        updateMenuStatusBanner();
      }
      game.p2SampleCounter++;
      if (now - game.p2HzTimer >= 1000) {
        game.p2Hz = Math.round((game.p2SampleCounter * 1000) / (now - game.p2HzTimer));
        game.p2SampleCounter = 0;
        game.p2HzTimer = now;
        update2PBindUI();
      }
      handleP2ImuSample(sample);
      return;
    }

    if (!isP1Sample) return;
    if (!game.streamingLive && game.boundDeviceId) {
      game.streamingLive = true;
      matchLog.write('first_sample', { deviceId: devId });
      sensorDot.className = 'sensor-dot live';
      update2PBindUI();
      updateMenuStatusBanner();
    }
    game.sampleCounter++;
    if (now - game.hzTimer >= 1000) {
      game.hz = Math.round((game.sampleCounter * 1000) / (now - game.hzTimer));
      game.sampleCounter = 0;
      game.hzTimer = now;
      if (game.streamingLive && game.boundDeviceName) {
        sensorStatus.textContent = `${game.boundDeviceName} · ${game.hz} Hz`;
      }
      update2PBindUI();
    }

    handleImuSample(sample);
  },
  onButton({ deviceId, button, action }) {
    const isP2Btn = game.mode === '2p' && sameId(deviceId, game.p2DeviceId);
    const isP1Btn = !game.boundDeviceId || sameId(deviceId, game.boundDeviceId);
    if (!isP1Btn && !isP2Btn) return;

    if (button === 'secondary') {
      if (action === 'down') {
        if (activeSecondaryDeviceId && !sameId(activeSecondaryDeviceId, deviceId)) return;
        activeSecondaryDeviceId = deviceId;
        secondaryHold.handleButton('down', { deviceId, isP1Btn, isP2Btn });
      } else if (action === 'up') {
        if (activeSecondaryDeviceId && !sameId(activeSecondaryDeviceId, deviceId)) return;
        activeSecondaryDeviceId = null;
        secondaryHold.handleButton('up', { deviceId, isP1Btn, isP2Btn });
      }
      return;
    }

    if (action !== 'down') return;

    if (menuMode !== null) {
      if (button === 'primary' && isP1Btn && airMouse?.enabled) {
        // The cursor often drifts off the card in the instant the stick key is pressed, so resolve the
        // click target from the stabilized (pre-press) point instead of only the live hover.
        const target = resolveAirClickTarget();
        if (target && sidebarNav.isVisible(target)) {
          // Prep step: voice key on an already-selected 1P/2P card (or difficulty card) confirms instead of re-clicking it.
          const alreadyActiveMode =
            (menuMode === 'grip' && target.classList?.contains('mode-toggle-btn') && target.classList.contains('active')) ||
            (menuMode === 'difficulty' && target.classList?.contains('diff-row') && target.classList.contains('selected'));
          if (!alreadyActiveMode && airMouse.pushButton({ button, action })) return;
        }
      }
      waveNav.pushButton(button);
      return;
    }

    const now = performance.now();
    if (isP2Btn) {
      if (now - game.lastButtonMsP2 < 280) return;
      game.lastButtonMsP2 = now;
    } else {
      if (now - game.lastButtonMs < 280) return;
      game.lastButtonMs = now;
    }

    if (button !== 'primary') return;

    if (isP2Btn) {
      if (game.phase === 'serve_ready' && game.server === 'ai') {
        triggerServeTossFor('ai');
      } else if (game.phase === 'point_over') {
        setupNextPoint();
      }
    } else if (game.phase === 'serve_ready' && game.server === 'you') {
      triggerServeTossFor('you');
    } else if (game.phase === 'point_over') {
      setupNextPoint();
    }
  },
  onClaimed(msg) {
    claimArmedRole = null;
    const devName = msg.deviceName || lastKnownDevices.find((d) => sameId(d.id, msg.deviceId))?.name || 'VoiceStick';
    if (msg.role === 'rightHand' && game.boundDeviceId && !sameId(msg.deviceId, game.boundDeviceId)) {
      game.p2DeviceId = msg.deviceId;
      game.p2DeviceName = devName;
      bridge.lockedRoles = ['leftHand', 'rightHand'];
      showCallout('2P 已绑定', devName, 1100);
    } else {
      game.boundDeviceId = msg.deviceId;
      game.boundDeviceName = devName;
      bridge.lockedRoles = game.mode === '2p' && game.p2DeviceId ? ['leftHand', 'rightHand'] : ['racket'];
      showCallout(game.mode === '2p' ? '1P 已绑定' : '球拍已绑定', devName, 1100);
    }
    update2PBindUI();
    updateMenuStatusBanner();
    refreshConnectToast();
  },
  onIdentify() {
    // Explicit press-primary-to-claim (onClaimed) handles binding; ignore passive side-button identify.
  },
});

// ==================== UNIFIED 100Hz IMU PIPELINE (1P & 2P INDEPENDENT!) ====================

function handleImuSample(sample) {
  const now = performance.now();
  poseTracker.update(sample);

  if (airMouseTracker && airMouse) {
    airMouseTracker.update(sample);
    const pointerMode = menuMode !== null;
    if (pointerMode) {
      if (!airMouse.enabled) {
        airMouse.setEnabled(true);
        airMouse.focusPrimaryOrCenter();
      }
      airMouse.pushTracker(airMouseTracker, now);
      if (airMouse.hoveredEl && gameSidebar?.contains(airMouse.hoveredEl) && airMouse.hoveredEl.hasAttribute('data-nav-item')) {
        sidebarNav.focusElement(airMouse.hoveredEl, false);
      }
    } else if (airMouse.enabled) {
      airMouse.setEnabled(false);
    }
  }

  // Mode step: swings preview the racket, tilt left/right switches 1P <-> 2P!
  if (menuMode === 'grip') {
    waveNav.pushSample(sample);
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
    executeHumanStroke('you', stroke);
  }
}

function handleP2ImuSample(sample) {
  poseTrackerP2.update(sample);

  // Allow 2P test-swings right on the mode step so both sticks feel alive!
  if (menuMode === 'grip') {
    const testStroke = classifierP2.push(sample);
    if (testStroke) {
      opponent.triggerSwing(testStroke.label, '#a3e635');
      sfx.ensure();
      sfx.racketHit({ power: 0.45, spin: testStroke.spin });
    }
    return;
  }

  if (menuMode !== null) return;

  const stroke = classifierP2.push(sample);
  if (stroke) {
    executeHumanStroke('ai', stroke);
  }
}

// ==================== CONTROLS & KEYBOARD FALLBACK ====================

modeToggleGroup?.addEventListener('click', (e) => {
  const btn = e.target.closest('.mode-toggle-btn[data-mode]');
  if (!btn) return;
  sfx.ensure();
  const nextMode = btn.dataset.mode;
  const wasSameMode = game.mode === nextMode;
  setMatchMode(nextMode, true);
  sidebarNav.focusElement(btn, false);
  // Single-click Switch flow: 1P proceeds immediately to difficulty; 2P starts once both sticks are ready
  if (nextMode === '1p') {
    confirmGripAndProceed();
  } else if (wasSameMode || (game.streamingLive && game.p2StreamingLive)) {
    confirmGripAndProceed();
  }
});

btnGripConfirm?.addEventListener('click', () => {
  confirmGripAndProceed();
});

btnGripLobby?.addEventListener('click', () => {
  sfx.ensure();
  exitToLobby();
});

diffCardsEl?.addEventListener('click', (e) => {
  const card = e.target.closest('.diff-row');
  if (!card) return;
  sfx.ensure();
  setDifficulty(card.dataset.diff, false);
  sidebarNav.focusElement(card, false);
  startMatchWithDifficulty();
});

btnDiffStart?.addEventListener('click', () => {
  startMatchWithDifficulty();
});

btnDiffBack?.addEventListener('click', () => {
  sfx.ensure();
  openMenu('grip');
});

classifier.setTriggerThreshold(FIXED_SWING_THRESH_DPS);
classifierP2.setTriggerThreshold(FIXED_SWING_THRESH_DPS);

const ICON_VOL_ON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';
const ICON_VOL_OFF = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>';

btnMute?.addEventListener('click', () => {
  sfx.muted = !sfx.muted;
  if (muteIconEl) muteIconEl.innerHTML = sfx.muted ? ICON_VOL_OFF : ICON_VOL_ON;
  if (muteLabelEl) muteLabelEl.textContent = sfx.muted ? '音效：静音' : '音效：开启';
  btnMute.classList.toggle('is-muted', sfx.muted);
});

btnRecenter?.addEventListener('click', () => {
  poseTracker.recenter();
  poseTrackerP2.recenter();
  showCallout('已回正 & 校准握姿', game.mode === '2p' ? '1P & 2P 球拍均已回正' : '', 800);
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

function isBackKey(e) {
  return (
    e.code === 'Escape' ||
    e.code === 'Backspace' ||
    e.key === 'Escape' ||
    e.key === 'Backspace' ||
    e.key === 'GoBack' ||
    e.key === 'BrowserBack' ||
    e.keyCode === 27 ||
    e.keyCode === 8 ||
    e.keyCode === 4
  );
}

function isOkKey(e) {
  return (
    e.code === 'Enter' ||
    e.code === 'NumpadEnter' ||
    e.code === 'Space' ||
    e.key === 'Enter' ||
    e.key === ' ' ||
    e.keyCode === 13 ||
    e.keyCode === 23 ||
    e.keyCode === 32
  );
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  sfx.ensure();
  const kc = e.keyCode || e.which || 0;
  if (menuMode !== null) {
    // Mode step: arrows / tilt switch 1P <-> 2P, OK/Space confirms & advances, Back exits.
    if (menuMode === 'grip') {
      if (isBackKey(e)) {
        e.preventDefault();
        waveNav.pushButton('secondary');
        return;
      }
      if (isOkKey(e)) {
        e.preventDefault();
        confirmGripAndProceed();
        return;
      }
      if (
        e.code === 'ArrowRight' || e.key === 'ArrowRight' || kc === 39 ||
        e.code === 'ArrowDown' || e.key === 'ArrowDown' || kc === 40
      ) {
        e.preventDefault();
        cycleMatchMode(1);
      } else if (
        e.code === 'ArrowLeft' || e.key === 'ArrowLeft' || kc === 37 ||
        e.code === 'ArrowUp' || e.key === 'ArrowUp' || kc === 38
      ) {
        e.preventDefault();
        cycleMatchMode(-1);
      }
      return;
    }
    if (e.code === 'ArrowDown' || e.key === 'ArrowDown' || kc === 40) {
      e.preventDefault();
      sidebarNav.moveVertical(1);
    } else if (e.code === 'ArrowUp' || e.key === 'ArrowUp' || kc === 38) {
      e.preventDefault();
      sidebarNav.moveVertical(-1);
    } else if (e.code === 'ArrowRight' || e.key === 'ArrowRight' || kc === 39) {
      e.preventDefault();
      sidebarNav.moveHorizontal(1);
    } else if (e.code === 'ArrowLeft' || e.key === 'ArrowLeft' || kc === 37) {
      e.preventDefault();
      sidebarNav.moveHorizontal(-1);
    } else if (isOkKey(e)) {
      e.preventDefault();
      if (menuMode === 'difficulty') startMatchWithDifficulty();
      else sidebarNav.activateFocused();
    } else if (isBackKey(e)) {
      e.preventDefault();
      waveNav.pushButton('secondary');
    }
    return;
  }
  if (isBackKey(e)) {
    e.preventDefault();
    openMenu('pause');
    return;
  }
  // Player 1 Keyboard Controls (Left Screen)
  if (e.code === 'Space') {
    e.preventDefault();
    if (game.phase === 'serve_ready' && game.server === 'you') triggerServeTossFor('you');
    else if (game.phase === 'serve_toss' && game.server === 'you') executeHumanStroke('you', synthStroke('SMASH'));
    else executeHumanStroke('you', synthStroke('FH_CROSS'));
  } else if (e.key === 'f' || e.key === 'F') {
    executeHumanStroke('you', synthStroke('BH_CROSS'));
  } else if (e.key === 'q' || e.key === 'Q') {
    executeHumanStroke('you', synthStroke('FH_TOPSPIN'));
  } else if (e.key === 'e' || e.key === 'E') {
    executeHumanStroke('you', synthStroke('BH_SLICE'));
  } else if (e.key === 'd' || e.key === 'D') {
    executeHumanStroke('you', synthStroke('FH_DTL'));
  } else if (e.key === 'r' || e.key === 'R') {
    if (game.streamingLive || game.p2StreamingLive) {
      poseTracker.recenter();
      poseTrackerP2.recenter();
      showCallout('已回正 & 校准握姿', '', 800);
    } else {
      executeHumanStroke('you', synthStroke('SMASH'));
    }
  } else if (game.mode === '2p') {
    // Player 2 Keyboard Controls (Right Screen in 2P Split-Screen!)
    if (e.code === 'Enter') {
      e.preventDefault();
      if (game.phase === 'serve_ready' && game.server === 'ai') triggerServeTossFor('ai');
      else if (game.phase === 'serve_toss' && game.server === 'ai') executeHumanStroke('ai', synthStroke('SMASH'));
      else executeHumanStroke('ai', synthStroke('FH_CROSS'));
    } else if (e.key === 'j' || e.key === 'J') {
      executeHumanStroke('ai', synthStroke('BH_CROSS'));
    } else if (e.key === 'u' || e.key === 'U') {
      executeHumanStroke('ai', synthStroke('FH_TOPSPIN'));
    } else if (e.key === 'o' || e.key === 'O') {
      executeHumanStroke('ai', synthStroke('BH_SLICE'));
    } else if (e.key === 'k' || e.key === 'K') {
      executeHumanStroke('ai', synthStroke('SMASH'));
    }
  }
});

// ==================== MAIN 60/120 FPS LOOP ====================

let lastMs = performance.now();
let perfAccAvatar = 0;
let perfAccRender = 0;
let perfAccCount = 0;
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastMs) / 1000);
  lastMs = now;

  if (menuMode === null) {
    stepMatch(dt);
  }

  const t0 = performance.now();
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

  const liveP2Visual = game.mode === '2p' && game.p2StreamingLive;
  opponent.update(
    dt,
    liveP2Visual ? poseTrackerP2.getClampedOrientation(1.25) : null,
    inGripCheck ? 0.95 : 0.65,
    liveP2Visual ? poseTrackerP2.liftOffset : 0,
    liveP2Visual ? poseTrackerP2.tiltOrientation : null,
    0
  );
  const t1 = performance.now();

  stadium.ball.position.copy(game.ballPos);
  stadium.ballShadow.position.set(game.ballPos.x, 0.012, game.ballPos.z);
  const shadowScale = Math.max(0.45, 1.0 - game.ballPos.y * 0.12);
  stadium.ballShadow.scale.set(shadowScale, shadowScale, 1);

  if (inGripCheck) {
    stadium.updateGripCameraGoal(player.x, player.z);
    if (game.mode === '2p') stadium.updateGripCameraGoal2(opponent.x, opponent.z);
  } else {
    stadium.updateCameraGoal(player.x, player.z, game.ballPos, game.phase === 'rally');
    if (game.mode === '2p') stadium.updateCameraGoal2(opponent.x, opponent.z, game.ballPos, game.phase === 'rally');
  }
  stadium.render(dt);
  const t2 = performance.now();
  perfAccAvatar += (t1 - t0);
  perfAccRender += (t2 - t1);
  perfAccCount++;
  if (perfAccCount >= 30 && typeof window !== 'undefined' && window.__VS_TV_PERF__) {
    const info = stadium.renderer.info.render;
    window.__VS_TV_PERF__.extra =
      'avatar=' + (perfAccAvatar / perfAccCount).toFixed(2) + 'ms ' +
      'render=' + (perfAccRender / perfAccCount).toFixed(2) + 'ms ' +
      'calls=' + info.calls + ' tris=' + info.triangles +
      ' win=' + window.innerWidth + 'x' + window.innerHeight;
    perfAccAvatar = 0;
    perfAccRender = 0;
    perfAccCount = 0;
  }
}

// Boot Match Wizard (Step 1: Mode & Grip Check -> Step 2: Difficulty (1P) or Instant 2P Split-Screen Match!)
setDifficulty('pro', false);
setMatchMode(game.mode, false);
updateScoreboard();
setupNextPoint();
renderRemoteMenu();
bridge.connect();
requestAnimationFrame(animate);
