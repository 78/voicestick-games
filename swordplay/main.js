import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const ART = new SpriteBank('../assets/').load({
  bg: 'covers/swordplay.jpg',
  cloud1: 'kenney/backgrounds/cloudLayer1.png',
  cloud2: 'kenney/backgrounds/cloudLayer2.png',
  spark5: 'kenney/particles/spark_05.png',
  spark6: 'kenney/particles/spark_06.png',
  flare: 'kenney/particles/flare_01.png',
  smoke: 'kenney/particles/smoke_01.png',
});

// ---------------------------------------------------------------------------
// Blade Stances & Perpendicular Parry Rule (Switch Sports Swordplay Style)
// - 'vertical'   (|) blocks 'horizontal' (—)
// - 'horizontal' (—) blocks 'vertical'   (|)
// - 'diagL'      (\) blocks 'diagR'      (/)
// - 'diagR'      (/) blocks 'diagL'      (\)
// ---------------------------------------------------------------------------
const STANCES = {
  vertical:   { id: 'vertical',   label: '| 竖剑',   angle: -Math.PI / 2, blocks: 'horizontal' },
  horizontal: { id: 'horizontal', label: '— 横剑',   angle: 0,            blocks: 'vertical' },
  diagL:      { id: 'diagL',      label: '\\ 左斜',  angle: -Math.PI * 0.75, blocks: 'diagR' },
  diagR:      { id: 'diagR',      label: '/ 右斜',   angle: -Math.PI * 0.25, blocks: 'diagL' },
};
const STANCE_LIST = ['vertical', 'horizontal', 'diagL', 'diagR'];

const AI_RANKS = {
  novice:      { label: '初段门生', reactTime: 0.48, blockAcc: 0.45, attackInterval: [1.1, 1.8], counterChance: 0.35 },
  master:      { label: '剑道师范', reactTime: 0.30, blockAcc: 0.72, attackInterval: [0.75, 1.35], counterChance: 0.68 },
  grandmaster: { label: '无双剑圣', reactTime: 0.19, blockAcc: 0.88, attackInterval: [0.55, 1.0], counterChance: 0.90 },
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function angleToStance(ang) {
  // Normalize angle to [-PI/2, PI/2) since a sword line has 180-deg symmetry
  let a = ((ang % Math.PI) + Math.PI) % Math.PI; // [0, PI)
  if (a < Math.PI * 0.125 || a >= Math.PI * 0.875) return 'horizontal';
  if (a < Math.PI * 0.375) return 'diagL';
  if (a < Math.PI * 0.625) return 'vertical';
  return 'diagR';
}

function trackerToBladeAngle(tracker) {
  // Continuous yaw-free roll/pitch blade orientation!
  // Upright neutral (roll≈0, pitch≈0) => vertical (-PI/2)
  // Tilting wrist right/left rotates blade smoothly toward diagonal & horizontal!
  const roll = clamp(tracker.roll, -1, 1);
  const pitch = clamp(tracker.pitch, -1, 1);
  if (Math.abs(roll) < 0.14 && Math.abs(pitch) < 0.25) return -Math.PI / 2;
  return -Math.PI / 2 + roll * (Math.PI * 0.55) + pitch * 0.22;
}

// ---------------------------------------------------------------------------
// DOM & HiDPI Canvas
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const hudDuel = document.getElementById('hud-duel');
const p1NameEl = document.getElementById('p1-name');
const p2NameEl = document.getElementById('p2-name');
const p1RoundsEl = document.getElementById('p1-rounds');
const p2RoundsEl = document.getElementById('p2-rounds');
const p1HeartsEl = document.getElementById('p1-hearts');
const p2HeartsEl = document.getElementById('p2-hearts');
const p1StanceEl = document.getElementById('p1-stance');
const p2StanceEl = document.getElementById('p2-stance');
const hudRoundEl = document.getElementById('hud-round');
const hudTimerEl = document.getElementById('hud-timer');

const overlayStart = document.getElementById('overlay-start');
const overlayEnd = document.getElementById('overlay-end');
const rankSelector = document.getElementById('rank-selector');
const btnStart = document.getElementById('btn-start');
const btnReplay = document.getElementById('btn-replay');
const endBadge = document.getElementById('end-badge');
const endTitle = document.getElementById('end-title');
const endScore = document.getElementById('end-score');
const endParries = document.getElementById('end-parries');
const endCounters = document.getElementById('end-counters');

let W = window.innerWidth;
let H = window.innerHeight;
let DPR = Math.min(window.devicePixelRatio || 1, 2);

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(W * DPR);
  canvas.height = Math.floor(H * DPR);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------------------
// Fighter Factory & Game State
// ---------------------------------------------------------------------------
function makeFighter(id, startX, facing, primaryColor, glowColor) {
  return {
    id,
    x: startX,     // normalized platform position [-1.0 .. +1.0], ring-out beyond ±1.04!
    vx: 0,
    yOff: 0,       // drops when rung out!
    vy: 0,
    facing,        // +1 right (P1), -1 left (P2)
    color: primaryColor,
    glow: glowColor,
    hp: 5,
    maxHp: 5,
    bladeAngle: -Math.PI / 2,
    targetAngle: -Math.PI / 2,
    stance: 'vertical',
    guarding: false,
    staggerTimer: 0,
    flashTimer: 0,
    attackTimer: 0,       // windup -> strike -> recover
    attackPhase: 'idle',  // 'idle' | 'windup' | 'active' | 'recover'
    attackStance: 'vertical',
    attackHitResolved: false,
    attackCooldown: 0,
    ringOut: false,
    imuPeakMag: 0,
    imuPeakGyro: [0, 0, 0],
    imuPeakEnd: 0,
    imuSlashLock: 0,
    imuConnected: false,
  };
}

const state = {
  phase: 'menu', // 'menu' | 'round_intro' | 'fight' | 'round_over' | 'ended'
  mode: 'ai',    // 'ai' | 'pvp'
  aiRank: 'master',
  round: 1,
  p1Wins: 0,
  p2Wins: 0,
  roundTimer: 60,
  pauseTimer: 0,
  totalParries: 0,
  totalCounters: 0,

  p1: makeFighter('p1', -0.26, 1, '#38bdf8', '#0ea5e9'),
  p2: makeFighter('p2', 0.26, -1, '#fb7185', '#e11d48'),

  // AI brain timers
  aiThinkTimer: 0.7,
  aiGuardTimer: 0,
  aiTargetStance: 'vertical',

  // FX
  slashes: [],
  sparks: [],
  shockwaves: [],
  popups: [],
  hitStop: 0,
  shake: 0,
  flashAlpha: 0,
  flashColor: '#ffffff',
  keysDown: new Set(),
};

// ---------------------------------------------------------------------------
// VoiceStick GameShell Integration (1P & 2P Dual-StickS3!)
// ---------------------------------------------------------------------------
const shell = new VoiceStickGameShell({
  title: '体感剑道对决',
  subtitle: 'SWORDPLAY DUEL',
  roles: ['player1', 'player2'],
  accent: '#f97316',
  controlsHint: 'StickS3 旋转剑身 · 按住语音键格挡 · 高速挥剑斩击 | P1: 鼠标或 I/K/J/L + Space 格挡 · P2: 方向键 + Enter 格挡',
  onSample: (_sample, role, tracker) => {
    if (shell.calibOpen) return;
    const fighter = role === 'player2' && state.mode === 'pvp' ? state.p2 : role === 'player1' ? state.p1 : null;
    if (!fighter) return;
    fighter.imuConnected = true;

    // Continuous yaw-free blade orientation
    const rawAng = trackerToBladeAngle(tracker);
    fighter.targetAngle = fighter.facing === 1 ? rawAng : Math.PI - rawAng;
    fighter.stance = angleToStance(rawAng);

    if (state.phase !== 'fight') return;
    if (fighter.staggerTimer > 0 || fighter.ringOut) return;

    // High-speed gyro slash along sweep plane (unless holding active guard)
    const now = performance.now();
    if (!fighter.guarding && tracker.gyroMag > 340 && now > fighter.imuSlashLock) {
      if (tracker.gyroMag > fighter.imuPeakMag) {
        fighter.imuPeakMag = tracker.gyroMag;
        fighter.imuPeakGyro = [...tracker.gyro];
      }
      if (fighter.imuPeakEnd === 0) fighter.imuPeakEnd = now + 46;
    }

    if (fighter.imuPeakEnd > 0 && (now >= fighter.imuPeakEnd || tracker.gyroMag < fighter.imuPeakMag * 0.7)) {
      const [gx, gy] = fighter.imuPeakGyro;
      const sweepAngle = Math.atan2(gx, gy); // horizontal sweep (gy) -> 0; vertical chop (gx) -> ±PI/2
      const slashStance = angleToStance(sweepAngle);
      fighter.imuPeakEnd = 0;
      fighter.imuPeakMag = 0;
      fighter.imuSlashLock = now + 290;
      initiateSlash(fighter, slashStance);
    }
  },
  onButton: ({ role, button, action }) => {
    if (button === 'primary') {
      if (action === 'down' && (state.phase === 'menu' || state.phase === 'ended')) {
        startMatch();
        return;
      }
      const fighter = role === 'player2' && state.mode === 'pvp' ? state.p2 : state.p1;
      fighter.guarding = action === 'down';
      if (action === 'down' && state.phase === 'fight') {
        shell.sfx.tone({ freq: 420, endFreq: 560, duration: 0.06, type: 'triangle', gain: 0.1 });
      }
    } else if (button === 'secondary' && action === 'down' && state.phase === 'fight') {
      // Quick spacing backstep
      const fighter = role === 'player2' && state.mode === 'pvp' ? state.p2 : state.p1;
      if (fighter.staggerTimer <= 0 && !fighter.ringOut) {
        fighter.vx -= fighter.facing * 0.85;
        shell.sfx.whoosh(1.2);
      }
    }
  },
  onStatusChange: ({ rolesBound }) => {
    if (rolesBound >= 2 && state.phase === 'menu') {
      setMode('pvp');
    }
  },
});

// ---------------------------------------------------------------------------
// UI Wiring
// ---------------------------------------------------------------------------
function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('#mode-selector .vs-chip, #end-mode-selector .vs-chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.mode === mode);
  });
  rankSelector.style.display = mode === 'ai' ? 'flex' : 'none';
}

function setRank(rank) {
  if (!AI_RANKS[rank]) return;
  state.aiRank = rank;
  document.querySelectorAll('#rank-selector .vs-chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.rank === rank);
  });
}

document.querySelectorAll('#mode-selector .vs-chip, #end-mode-selector .vs-chip').forEach((c) => {
  c.addEventListener('click', () => {
    shell.sfx.tone({ freq: 560, duration: 0.06, gain: 0.1 });
    setMode(c.dataset.mode);
  });
});

document.querySelectorAll('#rank-selector .vs-chip').forEach((c) => {
  c.addEventListener('click', () => {
    shell.sfx.tone({ freq: 620, duration: 0.06, gain: 0.1 });
    setRank(c.dataset.rank);
  });
});

btnStart.addEventListener('click', () => startMatch());
btnReplay.addEventListener('click', () => startMatch());

function startMatch() {
  shell.sfx.ensure();
  shell.sfx.clang();
  state.round = 1;
  state.p1Wins = 0;
  state.p2Wins = 0;
  state.totalParries = 0;
  state.totalCounters = 0;

  overlayStart.hidden = true;
  overlayEnd.hidden = true;
  hudDuel.hidden = false;

  p1NameEl.textContent = 'P1 苍蓝剑客';
  p2NameEl.textContent = state.mode === 'ai' ? `AI ${AI_RANKS[state.aiRank].label}` : 'P2 绯红剑客';

  beginRound();
}

function beginRound() {
  const p1Imu = state.p1.imuConnected;
  const p2Imu = state.p2.imuConnected;
  state.p1 = makeFighter('p1', -0.26, 1, '#38bdf8', '#0ea5e9');
  state.p2 = makeFighter('p2', 0.26, -1, '#fb7185', '#e11d48');
  state.p1.imuConnected = p1Imu;
  state.p2.imuConnected = p2Imu;

  state.roundTimer = 60;
  state.phase = 'round_intro';
  state.pauseTimer = 1.05;
  state.slashes = [];
  state.sparks = [];
  state.shockwaves = [];
  state.aiThinkTimer = 0.65;
  state.aiGuardTimer = 0;

  addPopup(`⚔️ ROUND ${state.round} · 拔剑！`, W * 0.5, H * 0.34, '#fde047', 34);
  shell.sfx.whoosh(1.1);
  updateHud();
}

function updateHud() {
  p1RoundsEl.textContent = `${state.p1Wins >= 1 ? '●' : '○'}${state.p1Wins >= 2 ? '●' : '○'}`;
  p2RoundsEl.textContent = `${state.p2Wins >= 1 ? '●' : '○'}${state.p2Wins >= 2 ? '●' : '○'}`;
  p1HeartsEl.textContent = '♥'.repeat(Math.max(0, state.p1.hp)) + '♡'.repeat(Math.max(0, 5 - state.p1.hp));
  p2HeartsEl.textContent = '♥'.repeat(Math.max(0, state.p2.hp)) + '♡'.repeat(Math.max(0, 5 - state.p2.hp));

  p1StanceEl.textContent = state.p1.staggerTimer > 0
    ? '⚠️ 硬直破绽!'
    : `${state.p1.guarding ? '🛡️ 格挡 ' : '姿态: '}${STANCES[state.p1.stance].label}`;
  p2StanceEl.textContent = state.p2.staggerTimer > 0
    ? '⚠️ 硬直破绽!'
    : `${state.p2.guarding ? '🛡️ 格挡 ' : '姿态: '}${STANCES[state.p2.stance].label}`;

  hudRoundEl.textContent = `ROUND ${state.round}`;
  hudTimerEl.textContent = String(Math.ceil(state.roundTimer));
}

// ---------------------------------------------------------------------------
// Combat Resolution: Slash, Perpendicular Parry, Stagger & Ring-Out!
// ---------------------------------------------------------------------------
function initiateSlash(fighter, stanceId) {
  if (state.phase !== 'fight') return;
  if (fighter.staggerTimer > 0 || fighter.ringOut) return;
  if (fighter.attackCooldown > 0 || fighter.attackPhase !== 'idle') return;

  fighter.stance = stanceId;
  fighter.attackStance = stanceId;
  fighter.targetAngle = fighter.facing === 1 ? STANCES[stanceId].angle : Math.PI - STANCES[stanceId].angle;
  fighter.attackPhase = 'windup';
  fighter.attackTimer = 0.11; // crisp readable telegraph so opponent can react & parry!
  fighter.attackHitResolved = false;
  fighter.attackCooldown = 0.34;
  shell.sfx.whoosh(1.0 + Math.random() * 0.25);
}

function resolveAttackHit(attacker, defender) {
  attacker.attackHitResolved = true;

  // Lunge attacker slightly forward
  attacker.vx += attacker.facing * 0.38;

  const clashX = ((attacker.x + defender.x) * 0.5) * (W * 0.36) + W * 0.5;
  const clashY = H * 0.52;

  // Emit glowing slash arc at clash point
  const st = STANCES[attacker.attackStance];
  const ang = attacker.facing === 1 ? st.angle : Math.PI - st.angle;
  state.slashes.push({
    x: clashX,
    y: clashY,
    angle: ang,
    color: attacker.color,
    life: 0.24,
    maxLife: 0.24,
  });

  // Check distance (must be within blade reach)
  if (Math.abs(attacker.x - defender.x) > 0.78) {
    return;
  }

  // Check Defender Active Guard + Perpendicular Stance Match!
  const defStance = STANCES[defender.stance];
  const isParried = defender.guarding && defender.staggerTimer <= 0 && defStance.blocks === attacker.attackStance;

  if (isParried) {
    // PERFECT PARRY! Metallic clang + massive sparks + attacker STAGGERED!
    state.totalParries++;
    attacker.staggerTimer = 1.15;
    attacker.attackPhase = 'idle';
    attacker.vx -= attacker.facing * 1.15;
    defender.vx -= defender.facing * 0.22;

    state.hitStop = 0.08;
    state.shake = 18;
    state.flashAlpha = 0.45;
    state.flashColor = '#fde047';

    shell.sfx.clang();
    spawnSparks(clashX, clashY, '#fde047', 28);
    state.shockwaves.push({ x: clashX, y: clashY, r: 12, maxR: 150, color: '#fde047', life: 0.34, maxLife: 0.34, rot: Math.random() * Math.PI * 2, isParry: true });
    addPopup('⚡ 完美弹反 PARRY! 破绽出现!', clashX, clashY - 82, '#fde047', 26);
    updateHud();
    return;
  }

  // Hit lands! Check if Counter-Hit against staggered target or Guard Break
  const isCounter = defender.staggerTimer > 0;
  const isGuardBreak = defender.guarding && !isParried;
  const dmg = isCounter ? 2 : 1;
  const push = isCounter ? 2.15 : isGuardBreak ? 1.35 : 1.55;

  defender.hp = Math.max(0, defender.hp - dmg);
  defender.staggerTimer = 0;
  defender.flashTimer = 0.28;
  defender.vx += attacker.facing * push;

  state.hitStop = isCounter ? 0.095 : 0.055;
  state.shake = isCounter ? 24 : 14;
  state.flashAlpha = isCounter ? 0.5 : 0.28;
  state.flashColor = attacker.color;

  if (isCounter) {
    state.totalCounters++;
    shell.sfx.slash(6);
    shell.sfx.hit(1.0);
    spawnSparks(clashX, clashY, '#fde047', 34);
    addPopup('💥 破绽重击 COUNTER! -2', clashX, clashY - 86, '#fde047', 30);
  } else if (isGuardBreak) {
    shell.sfx.slash(3);
    shell.sfx.hit(0.8);
    spawnSparks(clashX, clashY, attacker.color, 22);
    addPopup('破防斩击 GUARD BREAK! -1', clashX, clashY - 76, '#fb923c', 24);
  } else {
    shell.sfx.slash(2);
    shell.sfx.hit(0.75);
    spawnSparks(clashX, clashY, attacker.color, 18);
    addPopup('⚔️ 命中 -1', clashX, clashY - 72, '#ffffff', 22);
  }

  state.shockwaves.push({ x: clashX, y: clashY, r: 10, maxR: isCounter ? 155 : 115, color: attacker.color, life: 0.28, maxLife: 0.28, rot: Math.random() * Math.PI * 2, isParry: isCounter });
  updateHud();

  if (defender.hp <= 0) {
    winRound(attacker.id, 'KO! 血量归零');
  }
}

function winRound(winnerId, reason) {
  if (state.phase !== 'fight') return;
  state.phase = 'round_over';
  state.pauseTimer = 1.9;

  if (winnerId === 'p1') state.p1Wins++;
  else state.p2Wins++;

  const winnerName = winnerId === 'p1' ? 'P1 苍蓝剑客' : (state.mode === 'ai' ? 'AI 剑豪' : 'P2 绯红剑客');
  addPopup(`🏆 ${winnerName} 胜出 · ${reason}`, W * 0.5, H * 0.30, '#fde047', 30);
  shell.sfx.fanfare();
  updateHud();
}

function finishMatch() {
  state.phase = 'ended';
  hudDuel.hidden = true;
  overlayEnd.hidden = false;

  const p1Won = state.p1Wins > state.p2Wins;
  endBadge.textContent = p1Won ? '🏆 P1 CHAMPION' : (state.mode === 'ai' ? 'AI VICTORY' : '🏆 P2 CHAMPION');
  endTitle.textContent = p1Won
    ? '苍蓝剑客 登顶决胜！'
    : state.mode === 'ai'
    ? '剑道修行仍需精进！'
    : '绯红剑客 制霸擂台！';
  endScore.textContent = `${state.p1Wins} : ${state.p2Wins}`;
  endParries.textContent = `${state.totalParries} 次`;
  endCounters.textContent = `${state.totalCounters} 次`;
}

function spawnSparks(x, y, color, count = 20) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 140 + Math.random() * 520;
    state.sparks.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 60,
      r: 2 + Math.random() * 4,
      color: i % 3 === 0 ? '#ffffff' : color,
      life: 0.28 + Math.random() * 0.32,
      maxLife: 0.6,
      rot: a,
      vrot: (Math.random() - 0.5) * 14,
      tex: i % 2 === 0 ? 'spark5' : 'spark6',
    });
  }
}

function addPopup(text, x, y, color = '#fff', size = 24) {
  state.popups.push({ text, x, y, color, size, life: 1.15, maxLife: 1.15 });
}

// ---------------------------------------------------------------------------
// AI Duelist Brain (reads player stance, guards perpendicular, punishes stagger)
// ---------------------------------------------------------------------------
function updateAi(dt) {
  if (state.mode !== 'ai' || state.phase !== 'fight') return;
  const cfg = AI_RANKS[state.aiRank];
  const ai = state.p2;
  const p1 = state.p1;

  if (ai.staggerTimer > 0 || ai.ringOut) {
    ai.guarding = false;
    return;
  }

  // React to player windup with perpendicular guard!
  if (p1.attackPhase === 'windup' && state.aiGuardTimer <= 0) {
    if (Math.random() < cfg.blockAcc) {
      const counterGuard = STANCES[p1.attackStance].blocks;
      ai.stance = counterGuard;
      ai.targetAngle = Math.PI - STANCES[counterGuard].angle;
      ai.guarding = true;
      state.aiGuardTimer = 0.36;
    }
  }

  if (state.aiGuardTimer > 0) {
    state.aiGuardTimer -= dt;
    if (state.aiGuardTimer <= 0) ai.guarding = false;
  }

  // Punish staggered player immediately!
  if (p1.staggerTimer > 0.12 && ai.attackCooldown <= 0 && Math.random() < cfg.counterChance) {
    ai.guarding = false;
    initiateSlash(ai, STANCE_LIST[Math.floor(Math.random() * 4)]);
    return;
  }

  state.aiThinkTimer -= dt;
  if (state.aiThinkTimer <= 0) {
    const [minI, maxI] = cfg.attackInterval;
    state.aiThinkTimer = minI + Math.random() * (maxI - minI);

    // Choose a slash stance that breaks player's current guard!
    let chosen;
    if (p1.guarding && Math.random() < cfg.blockAcc) {
      const nonBlocked = STANCE_LIST.filter((s) => STANCES[p1.stance].blocks !== s);
      chosen = nonBlocked[Math.floor(Math.random() * nonBlocked.length)];
    } else {
      chosen = STANCE_LIST[Math.floor(Math.random() * 4)];
    }
    ai.guarding = false;
    ai.stance = chosen;
    ai.targetAngle = Math.PI - STANCES[chosen].angle;
    initiateSlash(ai, chosen);
  }
}

// ---------------------------------------------------------------------------
// Mouse & Keyboard Fallback Controls (P1 + P2)
// ---------------------------------------------------------------------------
canvas.addEventListener('pointermove', (e) => {
  if (state.p1.imuConnected || state.phase !== 'fight') return;
  const p1ScreenX = W * 0.5 + state.p1.x * (W * 0.36);
  const p1ScreenY = H * 0.54;
  const ang = Math.atan2(e.clientY - p1ScreenY, e.clientX - p1ScreenX);
  state.p1.targetAngle = ang;
  state.p1.stance = angleToStance(ang);
});

canvas.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'fight') return;
  shell.sfx.ensure();
  if (e.button === 2) {
    state.p1.guarding = true;
  } else if (e.button === 0 && !state.p1.guarding) {
    initiateSlash(state.p1, state.p1.stance);
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('pointerup', (e) => {
  if (e.button === 2) state.p1.guarding = false;
});

const P1_STANCE_KEYS = { KeyI: 'vertical', KeyK: 'horizontal', KeyJ: 'diagL', KeyL: 'diagR' };
const P2_STANCE_KEYS = { ArrowUp: 'vertical', ArrowDown: 'horizontal', ArrowLeft: 'diagL', ArrowRight: 'diagR' };

window.addEventListener('keydown', (e) => {
  state.keysDown.add(e.code);
  if (e.repeat) return;

  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'menu' || state.phase === 'ended') {
      startMatch();
    } else if (state.phase === 'fight') {
      shell.sfx.ensure();
      state.p1.guarding = true;
    }
    return;
  }

  if (e.code === 'Enter') {
    e.preventDefault();
    if (state.phase === 'menu' || state.phase === 'ended') {
      startMatch();
    } else if (state.phase === 'fight' && state.mode === 'pvp') {
      shell.sfx.ensure();
      state.p2.guarding = true;
    }
    return;
  }

  if (state.phase !== 'fight') return;

  if (P1_STANCE_KEYS[e.code]) {
    shell.sfx.ensure();
    const st = P1_STANCE_KEYS[e.code];
    state.p1.stance = st;
    state.p1.targetAngle = STANCES[st].angle;
    if (!state.p1.guarding) initiateSlash(state.p1, st);
  }

  if (state.mode === 'pvp' && P2_STANCE_KEYS[e.code]) {
    e.preventDefault();
    shell.sfx.ensure();
    const st = P2_STANCE_KEYS[e.code];
    state.p2.stance = st;
    state.p2.targetAngle = Math.PI - STANCES[st].angle;
    if (!state.p2.guarding) initiateSlash(state.p2, st);
  }
});

window.addEventListener('keyup', (e) => {
  state.keysDown.delete(e.code);
  if (e.code === 'Space') state.p1.guarding = false;
  if (e.code === 'Enter' && state.mode === 'pvp') state.p2.guarding = false;
});

// ---------------------------------------------------------------------------
// Main Physics & Animation Loop
// ---------------------------------------------------------------------------
let lastT = performance.now();

function stepFighter(f, other, dt) {
  f.bladeAngle = lerp(f.bladeAngle, f.targetAngle, Math.min(1, dt * 20));
  f.staggerTimer = Math.max(0, f.staggerTimer - dt);
  f.flashTimer = Math.max(0, f.flashTimer - dt);
  f.attackCooldown = Math.max(0, f.attackCooldown - dt);

  // Attack phase state machine
  if (f.attackPhase !== 'idle') {
    f.attackTimer -= dt;
    if (f.attackPhase === 'windup' && f.attackTimer <= 0) {
      f.attackPhase = 'active';
      f.attackTimer = 0.10;
      if (!f.attackHitResolved) resolveAttackHit(f, other);
    } else if (f.attackPhase === 'active' && f.attackTimer <= 0) {
      f.attackPhase = 'recover';
      f.attackTimer = 0.14;
    } else if (f.attackPhase === 'recover' && f.attackTimer <= 0) {
      f.attackPhase = 'idle';
    }
  }

  // Horizontal movement, gentle footwork advance toward duel distance & ring-out check
  if (!f.ringOut) {
    const dist = Math.abs(other.x - f.x);
    if (state.phase === 'fight' && f.staggerTimer <= 0 && dist > 0.44) {
      f.vx += f.facing * 0.48 * dt;
    }
    f.x += f.vx * dt;
    f.vx *= Math.pow(0.06, dt); // snappy ring friction

    // Prevent fighters overlapping through each other
    if (f.facing === 1 && f.x > other.x - 0.30) {
      const mid = (f.x + other.x) * 0.5;
      f.x = mid - 0.15;
      other.x = mid + 0.15;
    }

    // Ring-out beyond platform edge!
    if (f.x < -1.03 || f.x > 1.03) {
      f.ringOut = true;
      f.vy = -2.2;
      shell.sfx.splash();
      winRound(other.id, 'RING OUT! 击落云端擂台!');
    }
  } else {
    f.x += f.vx * dt;
    f.vy += 9.5 * dt;
    f.yOff += f.vy * dt * 120;
  }
}

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = Math.min(0.04, (now - lastT) / 1000);
  lastT = now;

  if (state.hitStop > 0) {
    state.hitStop = Math.max(0, state.hitStop - rawDt);
    render(now * 0.001);
    return;
  }

  const dt = rawDt;

  if (state.phase === 'round_intro') {
    state.pauseTimer -= dt;
    if (state.pauseTimer <= 0) {
      state.phase = 'fight';
      addPopup('FIGHT!', W * 0.5, H * 0.36, '#34f5a8', 36);
    }
  } else if (state.phase === 'fight') {
    state.roundTimer = Math.max(0, state.roundTimer - dt);
    updateAi(dt);
    stepFighter(state.p1, state.p2, dt);
    stepFighter(state.p2, state.p1, dt);

    if (state.roundTimer <= 0) {
      // Tiebreaker: higher HP, else closer to center
      const p1Better = state.p1.hp !== state.p2.hp
        ? state.p1.hp > state.p2.hp
        : Math.abs(state.p1.x) <= Math.abs(state.p2.x);
      winRound(p1Better ? 'p1' : 'p2', '时间到判定');
    }
    updateHud();
  } else if (state.phase === 'round_over') {
    stepFighter(state.p1, state.p2, dt);
    stepFighter(state.p2, state.p1, dt);
    state.pauseTimer -= dt;
    if (state.pauseTimer <= 0) {
      if (state.p1Wins >= 2 || state.p2Wins >= 2) {
        finishMatch();
      } else {
        state.round++;
        beginRound();
      }
    }
  }

  // FX updates
  for (const s of state.slashes) s.life -= dt;
  state.slashes = state.slashes.filter((s) => s.life > 0);

  for (const p of state.sparks) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 620 * dt;
    p.rot = (p.rot || 0) + (p.vrot || 0) * dt;
    p.life -= dt;
  }
  state.sparks = state.sparks.filter((p) => p.life > 0);

  for (const sw of state.shockwaves) {
    sw.life -= dt;
    sw.r = sw.maxR * (1 - sw.life / sw.maxLife);
  }
  state.shockwaves = state.shockwaves.filter((sw) => sw.life > 0);

  for (const pop of state.popups) {
    pop.y -= 36 * dt;
    pop.life -= dt;
  }
  state.popups = state.popups.filter((pop) => pop.life > 0);

  state.shake = Math.max(0, state.shake - dt * 48);
  state.flashAlpha = Math.max(0, state.flashAlpha - dt * 2.4);

  render(now * 0.001);
}

// ---------------------------------------------------------------------------
// Stylized Cloud-Dojo Duel Arena Renderer
// ---------------------------------------------------------------------------
function drawSkyArena(tSec) {
  if (!ART.drawBackdrop(ctx, 'bg', W, H, { tint: 'rgba(12, 10, 20, 0.54)' })) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#13162b');
    sky.addColorStop(0.45, '#2b1b3d');
    sky.addColorStop(0.75, '#6b2737');
    sky.addColorStop(1, '#1e1021');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Giant glowing sunset sun behind dojo
    const sunR = Math.min(W, H) * 0.22;
    const sunG = ctx.createRadialGradient(W * 0.5, H * 0.56, 15, W * 0.5, H * 0.56, sunR * 1.4);
    sunG.addColorStop(0, 'rgba(253, 186, 116, 0.55)');
    sunG.addColorStop(0.55, 'rgba(249, 115, 22, 0.22)');
    sunG.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = sunG;
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.56, sunR * 1.4, 0, Math.PI * 2);
    ctx.fill();

    // Distant silhouette Torii gate
    ctx.save();
    ctx.fillStyle = 'rgba(15, 10, 24, 0.52)';
    const tx = W * 0.5;
    const ty = H * 0.62;
    ctx.fillRect(tx - 62, ty - 125, 12, 130);
    ctx.fillRect(tx + 50, ty - 125, 12, 130);
    ctx.fillRect(tx - 92, ty - 135, 184, 15);
    ctx.fillRect(tx - 76, ty - 104, 152, 10);
    ctx.restore();
  }

  // Drifting cloud parallax layers beneath the cloud-dojo ring
  const drewCloudBack = ART.drawParallax(ctx, 'cloud2', tSec * 14, H * 0.56, W, H * 0.36, { alpha: 0.38 });
  const drewCloudFront = ART.drawParallax(ctx, 'cloud1', tSec * 28, H * 0.68, W, H * 0.36, { alpha: 0.52 });
  if (!drewCloudBack && !drewCloudFront) {
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 290 + tSec * (12 + i * 3)) % (W + 300)) - 150;
      const cy = H * 0.76 + (i % 3) * 32;
      ctx.fillStyle = 'rgba(255, 214, 170, 0.08)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 135, 26, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Floating circular stone duel ring ([-1..+1] mapped to platformHalfW)
  const platHalfW = W * 0.38;
  const platY = H * 0.67;

  // Underside pedestal shadow
  ctx.fillStyle = 'rgba(10, 8, 18, 0.72)';
  ctx.beginPath();
  ctx.ellipse(W * 0.5, platY + 34, platHalfW * 0.96, 48, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stone rim thickness
  const rimGrad = ctx.createLinearGradient(W * 0.5 - platHalfW, 0, W * 0.5 + platHalfW, 0);
  rimGrad.addColorStop(0, '#334155');
  rimGrad.addColorStop(0.5, '#64748b');
  rimGrad.addColorStop(1, '#334155');
  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.ellipse(W * 0.5, platY + 14, platHalfW, 44, 0, 0, Math.PI * 2);
  ctx.fill();

  // Top duel surface with glowing danger edges
  const deckGrad = ctx.createLinearGradient(0, platY - 40, 0, platY + 40);
  deckGrad.addColorStop(0, '#3f3454');
  deckGrad.addColorStop(1, '#1e1b2e');
  ctx.fillStyle = deckGrad;
  ctx.strokeStyle = '#fb923c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(W * 0.5, platY, platHalfW, 42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Center dojo emblem & danger warning rings
  ctx.strokeStyle = 'rgba(251, 146, 60, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(W * 0.5, platY, platHalfW * 0.78, 30, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawFighter(f, tSec) {
  const platHalfW = W * 0.36;
  const sx = W * 0.5 + f.x * platHalfW;
  const sy = H * 0.65 + f.yOff;
  const bob = f.ringOut ? 0 : Math.sin(tSec * 5.2 + (f.facing > 0 ? 0 : 2)) * 3.5;

  ctx.save();
  ctx.translate(sx, sy);

  // Ground shadow when on ring
  if (!f.ringOut) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 34, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Slight dramatic lean during attack or stagger
  let bodyLean = 0;
  if (f.attackPhase === 'windup') bodyLean = -f.facing * 0.16;
  else if (f.attackPhase === 'active') bodyLean = f.facing * 0.22;
  else if (f.staggerTimer > 0) bodyLean = -f.facing * 0.25 + Math.sin(tSec * 28) * 0.08;
  ctx.rotate(bodyLean);

  const hitFlash = f.flashTimer > 0 && Math.floor(tSec * 30) % 2 === 0;
  const armorFill = hitFlash ? '#ffffff' : '#1e293b';
  const trimColor = hitFlash ? '#ffffff' : f.color;

  // Stylized Switch-Sports samurai armor silhouette
  // Legs / Hakama stance
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = trimColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-18, -10 + bob);
  ctx.lineTo(-26, 12);
  ctx.lineTo(-6, 12);
  ctx.lineTo(0, -4 + bob);
  ctx.lineTo(6, 12);
  ctx.lineTo(26, 12);
  ctx.lineTo(18, -10 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Torso chest plate
  ctx.fillStyle = armorFill;
  ctx.beginPath();
  ctx.roundRect(-24, -76 + bob, 48, 66, 14);
  ctx.fill();
  ctx.stroke();

  // Glowing chest core stripe
  ctx.fillStyle = trimColor;
  ctx.fillRect(-14, -56 + bob, 28, 7);

  // Helmet / Kendo Men visor
  ctx.fillStyle = armorFill;
  ctx.beginPath();
  ctx.arc(0, -104 + bob, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glowing visor eye slit facing opponent
  ctx.fillStyle = trimColor;
  ctx.shadowColor = f.glow;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.roundRect(f.facing > 0 ? 2 : -22, -110 + bob, 20, 8, 4);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Stagger dizzy stars above helmet
  if (f.staggerTimer > 0) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const a = tSec * 7 + (i * Math.PI * 2) / 3;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 28, -142 + Math.sin(a) * 8 + bob, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Energy Blade pivot at sword hand
  const handX = f.facing * 26;
  const handY = -58 + bob;
  ctx.save();
  ctx.translate(handX, handY);

  // Active Guard energy shield ring around blade!
  if (f.guarding && f.staggerTimer <= 0) {
    ctx.save();
    ctx.strokeStyle = '#fde047';
    ctx.fillStyle = 'rgba(253, 224, 71, 0.14)';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(f.facing * 12, 0, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Rotate sword according to live stance / attack whip!
  let visualBladeAngle = f.bladeAngle;
  if (f.attackPhase === 'windup') visualBladeAngle -= f.facing * 0.65;
  else if (f.attackPhase === 'active') visualBladeAngle += f.facing * 0.85;
  ctx.rotate(visualBladeAngle);

  // Hilt & Tsuba guard
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-16, -4, 18, 8);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, -11, 5, 22);

  // Glowing Energy Blade!
  const bladeLen = f.attackPhase === 'active' ? 128 : 106;
  ctx.shadowColor = f.guarding ? '#fde047' : f.glow;
  ctx.shadowBlur = f.attackPhase === 'active' ? 30 : 18;
  ctx.strokeStyle = f.guarding ? '#fde047' : f.color;
  ctx.lineWidth = f.attackPhase === 'active' ? 12 : 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(bladeLen, 0);
  ctx.stroke();

  // White hot inner plasma core
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(bladeLen - 4, 0);
  ctx.stroke();

  ctx.restore(); // end blade
  ctx.restore(); // end fighter
}

function render(tSec) {
  ctx.save();
  if (state.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }

  drawSkyArena(tSec);

  // Fighters
  drawFighter(state.p1, tSec);
  drawFighter(state.p2, tSec);

  // Shockwaves & Clash Smoke Plumes
  for (const sw of state.shockwaves) {
    const a = clamp(sw.life / sw.maxLife, 0, 1);
    ART.draw(ctx, 'smoke', sw.x, sw.y, sw.r * 2.5, sw.r * 2.5, {
      rot: (sw.rot || 0) + (1 - a) * 0.8,
      alpha: a * 0.44,
    });
    ART.draw(ctx, 'flare', sw.x, sw.y, sw.r * (sw.isParry ? 2.4 : 1.85), sw.r * (sw.isParry ? 2.4 : 1.85), {
      alpha: a * (sw.isParry ? 0.85 : 0.62),
      additive: true,
    });
    ctx.save();
    ctx.strokeStyle = sw.color;
    ctx.globalAlpha = a * 0.85;
    ctx.lineWidth = 4 * a + 1;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Energy Slash Arcs + Additive Slash Flares
  for (const s of state.slashes) {
    const t = clamp(s.life / s.maxLife, 0, 1);
    ART.draw(ctx, 'flare', s.x, s.y, 180 * (1.15 - t * 0.25), 180 * (1.15 - t * 0.25), {
      rot: s.angle,
      alpha: t * 0.75,
      additive: true,
    });
    ART.draw(ctx, 'spark5', s.x, s.y, 260, 110 * t + 36, {
      rot: s.angle,
      alpha: t * 0.88,
      additive: true,
    });
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.shadowColor = s.color;
    ctx.shadowBlur = 24;
    ctx.strokeStyle = s.color;
    ctx.globalAlpha = t;
    ctx.lineWidth = 18 * t;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-110, 0);
    ctx.lineTo(110, 0);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5 * t;
    ctx.stroke();
    ctx.restore();
  }

  // Real Additive Metallic Blade-Clash Sparks (procedural fallback while loading)
  for (const p of state.sparks) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    const sz = p.r * 9.5;
    if (!ART.draw(ctx, p.tex || 'spark5', p.x, p.y, sz, sz, { rot: p.rot || 0, alpha: a, additive: true })) {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Popups
  for (const pop of state.popups) {
    ctx.save();
    ctx.globalAlpha = clamp(pop.life / pop.maxLife, 0, 1);
    ctx.font = `900 ${pop.size}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.lineWidth = 5;
    ctx.strokeText(pop.text, pop.x, pop.y);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }

  // Clash screen flash
  if (state.flashAlpha > 0.01) {
    ctx.fillStyle = state.flashColor;
    ctx.globalAlpha = state.flashAlpha * 0.35;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.restore();
}

requestAnimationFrame(tick);
