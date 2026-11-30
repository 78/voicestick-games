import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';
import { MICROGAMES } from './games.js';

const sprites = new SpriteBank('../assets/').load({
  stageBg: 'covers/microgames.jpg',
  pancakes: 'sprites/fluent/pancakes.png',
  carrot: 'sprites/fluent/carrot.png',
  knife: 'sprites/fluent/kitchen_knife.png',
  bottle: 'sprites/fluent/popping_bottle.png',
  fire: 'sprites/fluent/fire.png',
  cupStraw: 'sprites/fluent/cup_straw.png',
  beverageBox: 'sprites/fluent/beverage_box.png',
  spark: 'kenney/particles/spark_04.png',
  star: 'kenney/particles/star_01.png',
  smoke: 'kenney/particles/smoke_02.png',
});

const GAME_BADGE_SPRITE = {
  pancake: 'pancakes',
  chop: 'carrot',
  twist: 'bottle',
  pour: 'cupStraw',
  shake: 'fire',
};

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// DOM Refs
const startOverlay = document.getElementById('start-overlay');
const gameoverOverlay = document.getElementById('gameover-overlay');
const hudLeft = document.getElementById('hud-left');
const hudRight = document.getElementById('hud-right');
const hudHearts = document.getElementById('hud-hearts');
const hudWins = document.getElementById('hud-wins');
const hudSpeed = document.getElementById('hud-speed');
const hudBest = document.getElementById('hud-best');
const hudModeTag = document.getElementById('hud-mode-tag');
const btnStartParty = document.getElementById('btn-start-party');
const btnBackMenu = document.getElementById('btn-back-menu');
const btnReplayParty = document.getElementById('btn-replay-party');
const btnGoMenu = document.getElementById('btn-go-menu');
const goKicker = document.getElementById('go-kicker');
const goTitle = document.getElementById('go-title');
const goScore = document.getElementById('go-score');
const goSummary = document.getElementById('go-summary');

// Persistent best party streak
let bestWins = 0;
try { bestWins = Number(localStorage.getItem('vs_microgames_best') || 0); } catch {}
hudBest.textContent = String(bestWins);

// Party & Practice State
let appState = 'menu'; // 'menu' | 'banner' | 'speedup' | 'playing' | 'outcome' | 'gameover'
let practiceIndex = null; // null = Party Carousel, 0..4 = Single Game Practice
let lives = 4;
let wins = 0;
let speedMult = 1.0;
let lastGameIdx = -1;
let currentGame = MICROGAMES[0];
let gameState = currentGame.init();
let phaseTimer = 0;
let stageDuration = 6.0;
let lastOutcome = null; // 'win' | 'lose'
let totalTime = 0;
let lastTickSec = 99;

// Unified Live Input State (StickS3 + Keyboard + Mouse)
let imuActive = false;
let imuRoll = 0;
let imuPitch = 0;
let imuGyro = [0, 0, 0];
let imuGyroMag = 0;
let imuLinAccel = [0, 0, 0];
let imuLinMag = 0;
let imuPrimaryHeld = false;

const keys = new Set();
let actionJustPressed = false;
let kbTwistPulse = 0;
let kbLastTwistKey = '';
let kbShakePulse = 0;
let mouseDown = false;
let lastMousePos = null;
let lastMouseAngle = null;
let mouseSpinAccum = 0;
let mouseShakeAccum = 0;

// Connect unified VoiceStick Game Shell
const shell = new VoiceStickGameShell({
  title: '体感派对大作战',
  subtitle: 'MOTION PARTY MICROGAMES',
  roles: ['racket'],
  accent: '#a855f7',
  controlsHint: 'StickS3 全六轴花式动作 | 键鼠：Space / WASD / 方向键 / 点击滑动全兼容 · R 校准握姿',
  onSample: (_sample, _role, tracker) => {
    imuActive = true;
    imuRoll = tracker.roll;
    imuPitch = tracker.pitch;
    imuGyro = tracker.gyro;
    imuGyroMag = tracker.gyroMag;
    imuLinAccel = tracker.linAccel;
    imuLinMag = tracker.linMag;
  },
  onButton: ({ button, action }) => {
    if (button === 'primary') {
      imuPrimaryHeld = action === 'down';
      if (action === 'down') actionJustPressed = true;
    } else if (button === 'secondary' && action === 'down') {
      shell.recenter();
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

// Keyboard & Mouse Fallbacks for all 5 microgames
window.addEventListener('keydown', (e) => {
  if (!e.repeat) {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'KeyW' || e.code === 'KeyS') {
      if (appState === 'playing') e.preventDefault();
      actionJustPressed = true;
      kbShakePulse = Math.min(4.2, kbShakePulse + 1.45);
    }
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
      kbTwistPulse = Math.min(620, kbTwistPulse + (kbLastTwistKey !== 'L' ? 320 : 120));
      kbLastTwistKey = 'L';
      kbShakePulse = Math.min(4.2, kbShakePulse + 1.1);
    }
    if (e.code === 'KeyD' || e.code === 'ArrowRight') {
      kbTwistPulse = Math.min(620, kbTwistPulse + (kbLastTwistKey !== 'R' ? 320 : 120));
      kbLastTwistKey = 'R';
      kbShakePulse = Math.min(4.2, kbShakePulse + 1.1);
    }
  }
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

canvas.addEventListener('pointerdown', () => {
  if (appState !== 'playing') return;
  shell.sfx.ensure();
  mouseDown = true;
  actionJustPressed = true;
  kbShakePulse = Math.min(4.2, kbShakePulse + 1.45);
});
window.addEventListener('pointerup', () => {
  mouseDown = false;
  lastMousePos = null;
  lastMouseAngle = null;
});
window.addEventListener('pointermove', (e) => {
  if (appState !== 'playing') return;
  const cx = viewW * 0.5;
  const cy = viewH * 0.55;
  const ang = Math.atan2(e.clientY - cy, e.clientX - cx);
  if (lastMouseAngle !== null) {
    let da = ang - lastMouseAngle;
    if (da > Math.PI) da -= Math.PI * 2;
    if (da < -Math.PI) da += Math.PI * 2;
    mouseSpinAccum = Math.min(680, mouseSpinAccum + Math.abs(da) * 320);
  }
  lastMouseAngle = ang;

  if (lastMousePos !== null) {
    const dist = Math.hypot(e.clientX - lastMousePos.x, e.clientY - lastMousePos.y);
    mouseShakeAccum = Math.min(4.8, mouseShakeAccum + dist * 0.032);
  }
  lastMousePos = { x: e.clientX, y: e.clientY };
});

// UI Buttons
btnStartParty.addEventListener('click', () => {
  shell.sfx.ensure();
  startSession(null);
});
btnReplayParty.addEventListener('click', () => startSession(null));
btnBackMenu.addEventListener('click', () => openMenu());
btnGoMenu.addEventListener('click', () => openMenu());

document.querySelectorAll('.practice-card').forEach((card) => {
  card.addEventListener('click', () => {
    shell.sfx.ensure();
    startSession(Number(card.dataset.game) || 0);
  });
});

function openMenu() {
  appState = 'menu';
  hudLeft.hidden = true;
  hudRight.hidden = true;
  gameoverOverlay.hidden = true;
  startOverlay.hidden = false;
}

function startSession(practiceIdx) {
  practiceIndex = practiceIdx;
  lives = 4;
  wins = 0;
  speedMult = 1.0;
  lastGameIdx = -1;

  startOverlay.hidden = true;
  gameoverOverlay.hidden = true;
  hudLeft.hidden = false;
  hudRight.hidden = false;
  hudModeTag.textContent = practiceIndex === null
    ? '🎉 派对连战'
    : `🎯 单关特训 · ${MICROGAMES[practiceIndex].title}`;

  updatePartyHud();
  queueNextMicrogame(false);
}

function updatePartyHud() {
  hudHearts.textContent = practiceIndex === null
    ? '❤️'.repeat(Math.max(0, lives)) + '🖤'.repeat(Math.max(0, 4 - lives))
    : '♾️ 练习模式';
  hudWins.textContent = String(wins);
  hudSpeed.textContent = `${speedMult.toFixed(2)}x`;
  hudBest.textContent = String(bestWins);
}

function pickNextGame() {
  if (practiceIndex !== null) return MICROGAMES[practiceIndex];
  // Avoid playing the exact same microgame twice in a row
  let idx = Math.floor(Math.random() * MICROGAMES.length);
  if (idx === lastGameIdx) idx = (idx + 1 + Math.floor(Math.random() * (MICROGAMES.length - 1))) % MICROGAMES.length;
  lastGameIdx = idx;
  return MICROGAMES[idx];
}

function queueNextMicrogame(triggerSpeedUp) {
  if (triggerSpeedUp) {
    appState = 'speedup';
    phaseTimer = 1.45;
    shell.sfx.fanfare();
    return;
  }
  currentGame = pickNextGame();
  gameState = currentGame.init();
  stageDuration = Math.max(3.6, currentGame.duration / speedMult);
  appState = 'banner';
  phaseTimer = Math.max(0.95, 1.35 / Math.sqrt(speedMult));
  lastOutcome = null;
  lastTickSec = 99;
  kbTwistPulse = 0;
  kbShakePulse = 0;
  mouseSpinAccum = 0;
  mouseShakeAccum = 0;
  actionJustPressed = false;
  shell.sfx.tone({ freq: 520 * speedMult, endFreq: 780 * speedMult, duration: 0.16, type: 'triangle', gain: 0.18 });
}

function finishMicrogame(outcome) {
  lastOutcome = outcome;
  appState = 'outcome';
  phaseTimer = 1.15;

  if (outcome === 'win') {
    wins++;
    if (practiceIndex === null && wins > bestWins) {
      bestWins = wins;
      try { localStorage.setItem('vs_microgames_best', String(bestWins)); } catch {}
    }
    shell.sfx.chime(6);
  } else {
    if (practiceIndex === null) {
      lives--;
    }
    shell.sfx.fail();
  }
  updatePartyHud();
}

function showPartyGameOver() {
  appState = 'gameover';
  shell.sfx.fail();
  goKicker.textContent = wins >= 15 ? 'ULTIMATE PARTY LEGEND!' : wins >= 8 ? 'SUPER MOTION STAR!' : 'PARTY OVER!';
  goTitle.textContent = wins >= 10 ? '体感派对天王！' : '派对挑战结束！';
  goScore.textContent = `${wins} 关`;
  goSummary.textContent = `本次连续攻克 ${wins} 个高能微游戏 · 最高节奏 ${speedMult.toFixed(2)}x · 历史纪录 ${bestWins} 关`;
  gameoverOverlay.hidden = false;
}

function buildInputSnapshot(dt) {
  // Decay keyboard/mouse pulse accumulators smoothly
  kbTwistPulse = Math.max(0, kbTwistPulse - dt * 520);
  kbShakePulse = Math.max(0, kbShakePulse - dt * 3.8);
  mouseSpinAccum = Math.max(0, mouseSpinAccum - dt * 520);
  mouseShakeAccum = Math.max(0, mouseShakeAccum - dt * 4.2);

  let roll = imuActive ? imuRoll : 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) roll = -0.85;
  if (keys.has('ArrowRight') || keys.has('KeyD')) roll = 0.85;

  let pitch = imuActive ? imuPitch : 0;
  if (keys.has('ArrowUp') || keys.has('KeyW')) pitch = 0.8;
  if (keys.has('ArrowDown') || keys.has('KeyS')) pitch = -0.8;

  // 1) Upward flick for Pancake Flip
  const upFlick = imuActive && (imuGyroMag > 165 || imuLinAccel[1] > 0.62 || imuLinMag > 0.78);
  // 2) Downward chop burst for Speed Chop
  const downChop = imuActive && (imuGyroMag > 155 || imuLinMag > 0.65);
  // 3) Axial rotation spin accumulation for Cap Twist
  const imuSpin = imuActive
    ? (Math.abs(imuGyro[1]) + Math.abs(imuGyro[2]) * 0.85 + Math.abs(imuGyro[0]) * 0.45)
    : 0;
  const twistPower = Math.max(imuSpin, kbTwistPulse, mouseSpinAccum);
  // 4) Hold pour action for Precision Pour
  const holdAction = imuPrimaryHeld || keys.has('Space') || keys.has('KeyD') || keys.has('ArrowRight') || mouseDown;
  // 5) High-frequency shake energy for Soda Shake
  const imuShake = imuActive ? (imuLinMag * 2.4 + imuGyroMag / 135) : 0;
  const shakeEnergy = Math.max(imuShake > 1.1 ? imuShake : 0, kbShakePulse, mouseShakeAccum);

  const snap = {
    imuActive,
    roll,
    pitch,
    upFlick,
    downChop,
    twistPower,
    holdAction,
    shakeEnergy,
    actionJustPressed,
  };
  actionJustPressed = false;
  return snap;
}

function step(dt) {
  totalTime += dt;

  if (appState === 'menu' || appState === 'gameover') return;

  if (appState === 'speedup') {
    phaseTimer -= dt;
    if (phaseTimer <= 0) {
      queueNextMicrogame(false);
    }
    return;
  }

  if (appState === 'banner') {
    phaseTimer -= dt;
    if (phaseTimer <= 0) {
      appState = 'playing';
      phaseTimer = stageDuration;
      lastTickSec = Math.ceil(stageDuration);
    }
    return;
  }

  if (appState === 'playing') {
    phaseTimer -= dt;
    const secCeil = Math.ceil(phaseTimer);
    if (secCeil < lastTickSec && secCeil <= 3 && secCeil >= 1) {
      lastTickSec = secCeil;
      shell.sfx.tone({ freq: 720 + (3 - secCeil) * 140, duration: 0.06, type: 'square', gain: 0.08 });
    }

    const input = buildInputSnapshot(dt);
    const res = currentGame.update(gameState, dt, input, shell.sfx);
    if (res === 'win' || res === 'lose') {
      finishMicrogame(res);
      return;
    }

    if (phaseTimer <= 0) {
      const timeoutOutcome = currentGame.onTimeout ? currentGame.onTimeout(gameState) : 'lose';
      finishMicrogame(timeoutOutcome);
    }
    return;
  }

  if (appState === 'outcome') {
    // Keep animating particles/celebration smoothly during brief outcome card!
    const idleSnap = {
      imuActive: false, roll: 0, pitch: 0, upFlick: false, downChop: false,
      twistPower: 0, holdAction: false, shakeEnergy: 0, actionJustPressed: false,
    };
    currentGame.update(gameState, dt * 0.6, idleSnap, shell.sfx);

    phaseTimer -= dt;
    if (phaseTimer <= 0) {
      if (practiceIndex === null && lives <= 0) {
        showPartyGameOver();
        return;
      }
      // Every 5 victories in Party Mode -> SPEED UP!!
      if (practiceIndex === null && lastOutcome === 'win' && wins > 0 && wins % 5 === 0) {
        speedMult = Math.min(1.75, +(speedMult + 0.15).toFixed(2));
        updatePartyHud();
        queueNextMicrogame(true);
      } else {
        queueNextMicrogame(false);
      }
    }
  }
}

function drawComicBackdrop(topCol, botCol) {
  const drewStage = sprites.drawBackdrop(ctx, 'stageBg', viewW, viewH, { tint: 'rgba(10, 12, 24, 0.72)' });

  ctx.save();
  if (drewStage) ctx.globalAlpha = 0.34;
  const g = ctx.createLinearGradient(0, 0, 0, viewH);
  g.addColorStop(0, topCol);
  g.addColorStop(1, botCol);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.restore();

  // Subtle rotating comic sunburst rays
  ctx.save();
  ctx.translate(viewW * 0.5, viewH * 0.5);
  ctx.rotate(totalTime * 0.18);
  const r = Math.hypot(viewW, viewH);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  for (let i = 0; i < 16; i += 2) {
    const a1 = (i / 16) * Math.PI * 2;
    const a2 = ((i + 1) / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, a1, a2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawBombFuseBar() {
  const frac = Math.max(0, Math.min(1, phaseTimer / stageDuration));
  const barW = Math.min(620, viewW - 80);
  const x0 = (viewW - barW) * 0.5;
  const y0 = viewH - 64;

  ctx.save();
  // Rope track
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.beginPath();
  ctx.roundRect(x0 - 6, y0 - 8, barW + 12, 16, 8);
  ctx.fill();

  // Burning fuse bar
  const col = frac < 0.28 ? '#f87171' : frac < 0.55 ? '#facc15' : '#34f5a8';
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.roundRect(x0, y0 - 4, barW * frac, 8, 4);
  ctx.fill();

  // Bomb on left end
  ctx.font = '24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('💣', x0 - 18, y0);

  // Crackling spark on burning tip!
  const sparkX = x0 + barW * frac;
  const sparkR = 8 + Math.sin(totalTime * 38) * 3;
  sprites.draw(ctx, 'smoke', sparkX, y0 - 10, 30, 30, { rot: totalTime * 2, alpha: 0.35 });
  const drewTip = sprites.draw(ctx, 'spark', sparkX, y0, sparkR * 5.2, sparkR * 5.2, { rot: totalTime * 11, alpha: 0.92, additive: true });
  sprites.draw(ctx, 'star', sparkX, y0, sparkR * 3.6, sparkR * 3.6, { rot: -totalTime * 8, alpha: 0.85, additive: true });
  if (!drewTip) {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(sparkX, y0, sparkR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(sparkX, y0, sparkR * 0.45, 0, Math.PI * 2);
  ctx.fill();

  // Crisp bottom instruction pill
  ctx.font = '700 13px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  const hintTxt = imuActive ? currentGame.imuHint : currentGame.kbHint;
  ctx.fillText(hintTxt, viewW * 0.5, y0 - 22);
  ctx.restore();
}

function drawComicBanner() {
  drawComicBackdrop('#2e1065', '#0f172a');

  const cx = viewW * 0.5;
  const cy = viewH * 0.5;
  const pop = 1 + Math.sin(Math.min(1, phaseTimer * 4) * Math.PI) * 0.08;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pop, pop);

  // Diagonal Comic Action Ribbon
  ctx.rotate(-0.06);
  ctx.fillStyle = currentGame.accent;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(-290, -118, 580, 236, 26);
  ctx.fill();
  ctx.stroke();

  // Badge (Real FluentUI 3D sprite with emoji fallback while loading) + Huge Command Verb
  const badgeKey = GAME_BADGE_SPRITE[currentGame.id];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  sprites.draw(ctx, 'star', 0, -64, 130, 130, { rot: totalTime * 2.2, alpha: 0.55, additive: true });
  if (!badgeKey || !sprites.draw(ctx, badgeKey, 0, -64, 86, 86)) {
    ctx.fillStyle = '#090d16';
    ctx.font = '64px sans-serif';
    ctx.fillText(currentGame.badge, 0, -64);
  }

  ctx.font = '900 44px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 8;
  ctx.strokeText(currentGame.verb, 0, 8);
  ctx.fillText(currentGame.verb, 0, 8);

  // Crisp 1-second dual control prompt right inside comic card!
  ctx.fillStyle = 'rgba(9, 13, 22, 0.85)';
  ctx.beginPath();
  ctx.roundRect(-260, 48, 520, 54, 14);
  ctx.fill();

  ctx.font = '700 13px sans-serif';
  ctx.fillStyle = '#fde047';
  ctx.fillText(currentGame.imuHint, 0, 66);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(currentGame.kbHint, 0, 86);

  ctx.restore();
}

function drawSpeedUpBanner() {
  drawComicBackdrop('#701a75', '#0f172a');
  const cx = viewW * 0.5;
  const cy = viewH * 0.5;
  const pulse = 1 + Math.sin(totalTime * 24) * 0.06;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pulse, pulse);
  ctx.rotate(-0.05);

  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(-270, -86, 540, 172, 24);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 54px sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.fillText('⚡ SPEED UP!!', 0, -14);

  ctx.font = '900 24px sans-serif';
  ctx.fillStyle = '#dc2626';
  ctx.fillText(`节奏飙升至 ${speedMult.toFixed(2)}x 速度！`, 0, 42);
  ctx.restore();
}

function drawOutcomeStamp() {
  const cx = viewW * 0.5;
  const cy = viewH * 0.45;
  const win = lastOutcome === 'win';

  ctx.save();
  ctx.translate(cx, cy);

  // Celebratory additive star/spark burst on CLEAR, smoke puffs on MISS
  if (win) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + totalTime * 1.6;
      const dist = 165 + Math.sin(totalTime * 10 + i) * 28;
      const key = i % 2 === 0 ? 'star' : 'spark';
      sprites.draw(ctx, key, Math.cos(a) * dist, Math.sin(a) * dist * 0.56, 78, 78, { rot: a + totalTime * 3, alpha: 0.88, additive: true });
    }
  } else {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + totalTime * 0.8;
      sprites.draw(ctx, 'smoke', Math.cos(a) * 160, Math.sin(a) * 84, 110, 110, { rot: a, alpha: 0.35 });
    }
  }

  ctx.rotate(win ? -0.07 : 0.07);

  ctx.fillStyle = win ? 'rgba(16, 185, 129, 0.94)' : 'rgba(239, 68, 68, 0.94)';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(-210, -64, 420, 128, 22);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 46px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(win ? '✨ CLEAR! 过关!' : '💥 MISS! 失误!', 0, -8);

  ctx.font = '800 16px sans-serif';
  ctx.fillStyle = '#fef9c3';
  ctx.fillText(
    win ? `连胜 ${wins} 关！下一关马上开始…` : (practiceIndex === null ? `剩余红心 ${Math.max(0, lives)} ❤️` : '再试一次！'),
    0, 36
  );
  ctx.restore();
}

function render() {
  if (appState === 'menu' || appState === 'gameover') {
    drawComicBackdrop('#2e1065', '#0b111a');
    return;
  }

  if (appState === 'speedup') {
    drawSpeedUpBanner();
    return;
  }

  if (appState === 'banner') {
    drawComicBanner();
    return;
  }

  // Playing or Outcome: draw active microgame full-screen canvas!
  drawComicBackdrop(currentGame.bgTop, currentGame.bgBot);
  currentGame.draw(gameState, ctx, viewW, viewH, sprites);

  if (appState === 'playing') {
    drawBombFuseBar();
  } else if (appState === 'outcome') {
    drawOutcomeStamp();
  }
}

// Main RAF loop
let lastNow = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  step(dt);
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
