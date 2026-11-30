import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';

const sprites = new SpriteBank('../assets/').load({
  backdrop: 'covers/darts.jpg',
  crosshair: 'kenney/shooting/crosshair_red_large.png',
  spark: 'kenney/particles/spark_05.png',
  flare: 'kenney/particles/flare_01.png',
  impact: 'kenney/shooting/shot_yellow_large.png',
});

const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const BEST_KEY = 'voicestick_darts_best_v1';

// Radial ring boundaries normalized to Double-Outer radius = 1.0
const R_INNER_BULL = 0.046;
const R_OUTER_BULL = 0.108;
const R_TRIPLE_IN = 0.565;
const R_TRIPLE_OUT = 0.648;
const R_DOUBLE_IN = 0.915;
const R_DOUBLE_OUT = 1.000;

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const hudPanel = document.getElementById('hud-panel');
const hudRight = document.getElementById('hud-right');
const hudMode = document.getElementById('hud-mode');
const hudScore = document.getElementById('hud-score');
const hudRound = document.getElementById('hud-round');
const hudThrown = document.getElementById('hud-thrown');
const hudAvg = document.getElementById('hud-avg');
const checkoutHint = document.getElementById('checkout-hint');
const dartCallout = document.getElementById('dart-callout');
const slotEls = [
  document.getElementById('slot-0'),
  document.getElementById('slot-1'),
  document.getElementById('slot-2'),
];

const startOverlay = document.getElementById('start-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayDesc = document.getElementById('overlay-desc');
const resultBox = document.getElementById('result-box');
const modeGroup = document.getElementById('mode-group');
const btnStart = document.getElementById('btn-start');
const btnSwitchMode = document.getElementById('btn-switch-mode');
const btnRestart = document.getElementById('btn-restart');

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

function getBoardGeometry() {
  const cx = W * 0.52;
  const cy = H * 0.51;
  const r = Math.min(W * 0.34, (H - 135) * 0.41, 290);
  return { cx, cy, r };
}

function evaluateDartHit(nx, ny) {
  const dist = Math.hypot(nx, ny);
  if (dist > R_DOUBLE_OUT) {
    return { points: 0, mult: 0, sector: 0, label: 'MISS', isGold: false };
  }
  if (dist <= R_INNER_BULL) {
    return { points: 50, mult: 2, sector: 25, label: 'BULL 50', isGold: true };
  }
  if (dist <= R_OUTER_BULL) {
    return { points: 25, mult: 1, sector: 25, label: '25', isGold: true };
  }
  // Angle clockwise from 12 o'clock (-PI/2)
  let ang = Math.atan2(ny, nx) + Math.PI / 2;
  if (ang < 0) ang += Math.PI * 2;
  const idx = Math.floor(((ang + Math.PI / 20) % (Math.PI * 2)) / (Math.PI / 10));
  const sector = SECTORS[idx % 20];

  if (dist >= R_TRIPLE_IN && dist <= R_TRIPLE_OUT) {
    return { points: sector * 3, mult: 3, sector, label: `T${sector}`, isGold: sector === 20 || sector >= 17 };
  }
  if (dist >= R_DOUBLE_IN && dist <= R_DOUBLE_OUT) {
    return { points: sector * 2, mult: 2, sector, label: `D${sector}`, isGold: sector === 20 };
  }
  return { points: sector, mult: 1, sector, label: `${sector}`, isGold: false };
}

const state = {
  mode: '501', // '501' | 'high9'
  active: false,
  score: 501,
  visitStartScore: 501,
  totalPointsScored: 0,
  totalDarts: 0,
  round: 1,
  dartInVisit: 0, // 0..2
  visitResults: [],
  visitClearTimer: 0,

  // Aiming (normalized board coords -1.2..+1.2)
  aimX: 0,
  aimY: -0.60, // default near T20
  reticleX: 0,
  reticleY: -0.60,
  gripping: false,
  timingPos: 0, // -1..+1 oscillating bar for mouse/keyboard
  timingDir: 1,

  // Active flying dart & stuck darts
  flyingDart: null,
  stuckDarts: [],
  impacts: [],
  particles: [],
  calloutTimer: 0,

  // IMU state
  imuActive: false,
  imuPrimaryDown: false,
  imuPeakFlick: 0,
  imuRoll: 0,
  imuPitch: 0,

  keys: { up: false, down: false, left: false, right: false },
  t: 0,
};

const shell = new VoiceStickGameShell({
  title: '体感飞镖 501',
  subtitle: 'PRO DARTS',
  roles: ['racket'],
  accent: '#ef4444',
  controlsHint: 'VoiceStick: Roll/Pitch 瞄准 · 按住语音键捏镖 · 向前轻挥松开掷出 | 键鼠: 鼠标/WASD瞄准 · 按住左键/空格对准绿区松开',
  onSample: (sample, role, tracker) => {
    state.imuActive = true;
    state.imuRoll = tracker.roll;
    state.imuPitch = tracker.pitch;
    if (!state.active || !startOverlay.hidden) return;

    // Smooth yaw-free aim via roll & pitch (with gentle sensitivity for T20 precision!)
    const tx = Math.max(-1.18, Math.min(1.18, tracker.roll * 1.38));
    const ty = Math.max(-1.18, Math.min(1.18, tracker.pitch * 1.38));
    const smooth = state.gripping ? 0.14 : 0.22;
    state.aimX += (tx - state.aimX) * smooth;
    state.aimY += (ty - state.aimY) * smooth;

    if (state.imuPrimaryDown && state.gripping) {
      // Track peak forward wrist flick speed
      const forwardFlick = Math.max(-tracker.gyro[0], tracker.gyroMag * 0.85, tracker.linMag * 170);
      if (forwardFlick > state.imuPeakFlick) state.imuPeakFlick = forwardFlick;
    }
  },
  onButton: ({ button, action }) => {
    if (!state.active || !startOverlay.hidden) return;
    if (button === 'secondary' && action === 'down') {
      state.aimX = 0;
      state.aimY = 0;
      shell.recenter();
      return;
    }
    if (button === 'primary') {
      if (action === 'down') {
        state.imuPrimaryDown = true;
        if (!state.flyingDart && state.visitClearTimer <= 0) {
          state.gripping = true;
          state.imuPeakFlick = 0;
          shell.sfx.tone({ freq: 380, duration: 0.06, gain: 0.07 });
        }
      } else if (action === 'up') {
        state.imuPrimaryDown = false;
        if (state.gripping && !state.flyingDart) {
          state.gripping = false;
          // Optimal IMU flick is ~120..360 deg/s; too gentle drops slightly lower, super fast scatters slightly
          let dropY = 0;
          let scatter = 0.025;
          if (state.imuPeakFlick < 85) {
            dropY = 0.08 * (1 - state.imuPeakFlick / 85);
            scatter = 0.035;
          } else if (state.imuPeakFlick > 440) {
            scatter = 0.075;
          } else {
            scatter = 0.018;
          }
          launchDart(state.reticleX, state.reticleY + dropY, scatter);
        }
      }
    }
  },
});

function showCallout(text, isGold = false, dur = 1.6) {
  dartCallout.textContent = text;
  dartCallout.className = 'dart-callout' + (isGold ? ' gold' : '');
  dartCallout.hidden = false;
  state.calloutTimer = dur;
}

function getCheckoutSuggestion(rem) {
  if (rem > 170 || rem <= 0) return '';
  if (rem === 50) return '收官建议：直接命中内红心 (BULL 50)！';
  if (rem <= 20) return `收官建议：命中单倍 ${rem} 区即可完赛！`;
  if (rem <= 40 && rem % 2 === 0) return `收官建议：双倍 D${rem / 2} 或直接凑满 ${rem} 分！`;
  if (rem <= 60 && rem % 3 === 0) return `收官建议：三倍 T${rem / 3} 一镖绝杀！`;
  const t = Math.min(20, Math.floor((rem - 20) / 3));
  if (t >= 10) return `冲刺提示：瞄准 T${t} 迅速拉近收官区！`;
  return `剩余 ${rem} 分 · 精准凑满即可结束！`;
}

function updateHud() {
  hudMode.textContent = state.mode === '501' ? '501 COUNTDOWN' : '9-DART HIGH SCORE';
  hudScore.textContent = String(state.score);
  hudRound.textContent = state.mode === 'high9' ? `${Math.min(3, state.round)} / 3` : String(state.round);
  hudThrown.textContent = state.mode === 'high9' ? `${state.totalDarts} / 9` : String(state.totalDarts);
  const avg = state.totalDarts > 0 ? (state.totalPointsScored / state.totalDarts) * 3 : 0;
  hudAvg.textContent = avg.toFixed(1);

  for (let i = 0; i < 3; i++) {
    const res = state.visitResults[i];
    const el = slotEls[i];
    if (!res) {
      el.textContent = '-';
      el.className = 'slot';
    } else {
      el.textContent = res.label;
      el.className = 'slot ' + (res.isGold ? 'gold' : 'hit');
    }
  }

  if (state.mode === '501') {
    const tip = getCheckoutSuggestion(state.score);
    checkoutHint.textContent = tip;
    checkoutHint.hidden = !tip;
  } else {
    checkoutHint.hidden = true;
  }
}

function launchDart(targetNx, targetNy, scatter) {
  const ang = Math.random() * Math.PI * 2;
  const mag = Math.random() * scatter;
  const finalNx = targetNx + Math.cos(ang) * mag;
  const finalNy = targetNy + Math.sin(ang) * mag;

  state.flyingDart = {
    startNx: finalNx * 0.25,
    startNy: 1.85,
    targetNx: finalNx,
    targetNy: finalNy,
    progress: 0,
    dur: 0.24,
  };
  shell.sfx.whoosh(1.25);
}

function spawnImpactSparks(nx, ny, color, count = 14) {
  const { cx, cy, r } = getBoardGeometry();
  const x = cx + nx * r;
  const y = cy + ny * r;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 45 + Math.random() * 140;
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
      r: 2 + Math.random() * 2.5,
      color,
      kind: count >= 18 && i % 5 === 0 ? 'flare' : 'spark',
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 9,
    });
  }
}

function onDartLanded(nx, ny) {
  const hit = evaluateDartHit(nx, ny);
  state.stuckDarts.push({
    nx,
    ny,
    wobble: 1.0,
    color: ['#ef4444', '#38bdf8', '#facc15'][state.dartInVisit % 3],
  });
  state.impacts.push({
    nx,
    ny,
    life: hit.points === 50 ? 0.95 : (hit.mult >= 2 || hit.points >= 25 ? 0.65 : 0.42),
    maxLife: hit.points === 50 ? 0.95 : (hit.mult >= 2 || hit.points >= 25 ? 0.65 : 0.42),
    isBull: hit.points === 50,
    isHigh: hit.mult >= 2 || hit.points >= 25,
    rot: Math.random() * Math.PI * 2,
  });
  state.totalDarts++;
  state.visitResults.push(hit);
  state.dartInVisit++;

  if (hit.points === 0) {
    shell.sfx.fail();
    showCallout('MISS · 脱靶！', false, 1.1);
  } else if (hit.points === 50) {
    shell.sfx.fanfare();
    spawnImpactSparks(nx, ny, '#facc15', 26);
    showCallout('🎯 BULLSEYE! 正中内红心 +50！', true, 1.8);
  } else if (hit.mult === 3) {
    shell.sfx.chime(8);
    shell.sfx.hit(0.8);
    spawnImpactSparks(nx, ny, '#34f5a8', 18);
    showCallout(`🔥 TRIPLE ${hit.sector}! +${hit.points}`, true, 1.4);
  } else if (hit.mult === 2) {
    shell.sfx.chime(5);
    shell.sfx.hit(0.7);
    spawnImpactSparks(nx, ny, '#60a5fa', 12);
    showCallout(`✨ DOUBLE ${hit.sector}! +${hit.points}`, false, 1.2);
  } else {
    shell.sfx.hit(0.6);
    spawnImpactSparks(nx, ny, '#e2e8f0', 8);
    showCallout(`+${hit.points} (${hit.label})`, false, 0.9);
  }

  let finished = false;
  let busted = false;

  if (state.mode === '501') {
    const next = state.score - hit.points;
    if (next < 0) {
      busted = true;
      state.score = state.visitStartScore;
      shell.sfx.fail();
      showCallout('💥 BUST! 爆分！本轮积分还原', false, 1.8);
    } else {
      state.score = next;
      state.totalPointsScored += hit.points;
      if (state.score === 0) {
        finished = true;
      }
    }
  } else {
    state.score += hit.points;
    state.totalPointsScored += hit.points;
    if (state.totalDarts >= 9) {
      finished = true;
    }
  }

  // Check 180 / Ton+ visit bonus callout!
  if (!busted && state.dartInVisit === 3) {
    const visitSum = state.visitResults.reduce((a, b) => a + b.points, 0);
    if (visitSum === 180) {
      shell.sfx.fanfare();
      showCallout('👑 ONE HUNDRED AND EIGHTY!! (180)', true, 2.3);
    } else if (visitSum >= 100 && !finished) {
      showCallout(`⚡ TON+ 本轮狂砍 ${visitSum} 分！`, true, 1.6);
    }
  }

  updateHud();

  if (finished) {
    finishMatch();
    return;
  }

  if (busted || state.dartInVisit >= 3) {
    state.visitClearTimer = 1.15;
  }
}

function finishMatch() {
  state.active = false;
  shell.sfx.fanfare();

  let best = {};
  try { best = JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch {}

  if (state.mode === '501') {
    const prevBest = best.darts501 || Infinity;
    const isRecord = state.totalDarts < prevBest;
    if (isRecord) {
      best.darts501 = state.totalDarts;
      try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch {}
    }
    const avg = ((501 / state.totalDarts) * 3).toFixed(1);
    overlayTitle.textContent = '🏆 501 结镖成功！';
    overlayDesc.textContent = isRecord ? '刷新个人最少镖数结镖纪录！' : '精彩精准的投掷，再来一局冲击更少镖数！';
    resultBox.innerHTML = `总用镖：<strong>${state.totalDarts} 镖</strong> · 3镖均分：<strong>${avg}</strong><br/>最佳纪录：<strong>${best.darts501} 镖</strong>`;
  } else {
    const prevBest = best.high9 || 0;
    const isRecord = state.score > prevBest;
    if (isRecord) {
      best.high9 = state.score;
      try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch {}
    }
    const avg = ((state.score / 9) * 3).toFixed(1);
    overlayTitle.textContent = `🔥 9 镖总分：${state.score} 分！`;
    overlayDesc.textContent = isRecord ? '🏆 恭喜打破 9 镖高分纪录！' : '瞄准三倍 20 区（T20）可冲击 540 满分！';
    resultBox.innerHTML = `9 镖总分：<strong>${state.score}</strong> · 3镖均分：<strong>${avg}</strong><br/>最高纪录：<strong>${best.high9} 分</strong>`;
  }

  resultBox.hidden = false;
  btnStart.textContent = '再来一局 🎯';
  startOverlay.hidden = false;
}

function startGame() {
  shell.sfx.ensure();
  state.active = true;
  state.score = state.mode === '501' ? 501 : 0;
  state.visitStartScore = state.score;
  state.totalPointsScored = 0;
  state.totalDarts = 0;
  state.round = 1;
  state.dartInVisit = 0;
  state.visitResults = [];
  state.stuckDarts = [];
  state.impacts = [];
  state.flyingDart = null;
  state.visitClearTimer = 0;
  state.gripping = false;
  state.aimX = 0;
  state.aimY = -0.60;

  hudPanel.hidden = false;
  hudRight.hidden = false;
  startOverlay.hidden = true;
  resultBox.hidden = true;
  updateHud();
  showCallout(state.mode === '501' ? '🎯 501 开赛！瞄准 T20 疯狂下分！' : '🔥 9 镖高分赛！冲击最高分！', false, 1.8);
}

modeGroup.addEventListener('click', (e) => {
  const chip = e.target.closest('.vs-chip');
  if (!chip) return;
  for (const c of modeGroup.querySelectorAll('.vs-chip')) c.classList.remove('active');
  chip.classList.add('active');
  state.mode = chip.dataset.mode;
});

btnStart.addEventListener('click', startGame);
btnRestart.addEventListener('click', startGame);
btnSwitchMode.addEventListener('click', () => {
  state.active = false;
  overlayTitle.textContent = '🎯 体感飞镖 501';
  resultBox.hidden = true;
  btnStart.textContent = '开始掷镖 🎯';
  startOverlay.hidden = false;
});

// Mouse / Keyboard fallback
canvas.addEventListener('pointermove', (e) => {
  if (!state.active || state.imuActive) return;
  const { cx, cy, r } = getBoardGeometry();
  state.aimX = Math.max(-1.18, Math.min(1.18, (e.clientX - cx) / r));
  state.aimY = Math.max(-1.18, Math.min(1.18, (e.clientY - cy) / r));
});

canvas.addEventListener('pointerdown', () => {
  if (!state.active || state.flyingDart || state.visitClearTimer > 0) return;
  shell.sfx.ensure();
  state.gripping = true;
  state.timingPos = -1;
  state.timingDir = 1;
});

window.addEventListener('pointerup', () => {
  if (state.active && state.gripping && !state.imuPrimaryDown && !state.flyingDart) {
    state.gripping = false;
    const err = Math.abs(state.timingPos);
    const scatter = 0.015 + err * 0.14;
    const dropY = (state.timingPos) * 0.05;
    launchDart(state.reticleX, state.reticleY + dropY, scatter);
  }
});

window.addEventListener('keydown', (e) => {
  if (!state.active) return;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') state.keys.up = true;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') state.keys.down = true;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = true;
  if (e.code === 'Space' && !e.repeat && !state.flyingDart && state.visitClearTimer <= 0) {
    e.preventDefault();
    state.gripping = true;
    state.timingPos = -1;
    state.timingDir = 1;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') state.keys.up = false;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') state.keys.down = false;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') state.keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') state.keys.right = false;
  if (e.code === 'Space' && state.active && state.gripping && !state.imuPrimaryDown && !state.flyingDart) {
    state.gripping = false;
    const err = Math.abs(state.timingPos);
    launchDart(state.reticleX, state.reticleY, 0.015 + err * 0.14);
  }
});

function update(dt) {
  state.t += dt;

  if (state.calloutTimer > 0) {
    state.calloutTimer -= dt;
    if (state.calloutTimer <= 0) dartCallout.hidden = true;
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 240 * dt;
    if (p.spin) p.rot = (p.rot || 0) + p.spin * dt;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  for (let i = state.impacts.length - 1; i >= 0; i--) {
    state.impacts[i].life -= dt;
    if (state.impacts[i].life <= 0) state.impacts.splice(i, 1);
  }

  for (const d of state.stuckDarts) {
    d.wobble = Math.max(0, d.wobble - dt * 3.5);
  }

  if (!state.active) return;

  // Keyboard smooth reticle motion
  const kx = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
  const ky = (state.keys.down ? 1 : 0) - (state.keys.up ? 1 : 0);
  if (kx || ky) {
    state.aimX = Math.max(-1.18, Math.min(1.18, state.aimX + kx * dt * 1.1));
    state.aimY = Math.max(-1.18, Math.min(1.18, state.aimY + ky * dt * 1.1));
  }

  // Natural subtle hand breathing sway (tighter while gripping!)
  const swayAmp = state.gripping ? 0.022 : 0.044;
  state.reticleX = state.aimX + Math.sin(state.t * 2.3) * swayAmp + Math.cos(state.t * 4.1) * swayAmp * 0.35;
  state.reticleY = state.aimY + Math.cos(state.t * 1.9) * swayAmp + Math.sin(state.t * 3.7) * swayAmp * 0.35;

  // Timing bar oscillation when holding mouse/space
  if (state.gripping && !state.imuPrimaryDown) {
    state.timingPos += state.timingDir * dt * 2.55;
    if (state.timingPos >= 1) { state.timingPos = 1; state.timingDir = -1; }
    else if (state.timingPos <= -1) { state.timingPos = -1; state.timingDir = 1; }
  }

  // Flying dart 3D arc
  if (state.flyingDart) {
    state.flyingDart.progress += dt / state.flyingDart.dur;
    if (state.flyingDart.progress >= 1) {
      const { targetNx, targetNy } = state.flyingDart;
      state.flyingDart = null;
      onDartLanded(targetNx, targetNy);
    }
  }

  // Clear visit darts smoothly before next round
  if (state.visitClearTimer > 0) {
    state.visitClearTimer -= dt;
    if (state.visitClearTimer <= 0) {
      state.stuckDarts = [];
      state.visitResults = [];
      state.dartInVisit = 0;
      state.round++;
      state.visitStartScore = state.score;
      updateHud();
      shell.sfx.tone({ freq: 520, duration: 0.08, gain: 0.08 });
    }
  }
}

function drawDartboard(cx, cy, r) {
  // Localized warm championship pub spotlight glow behind dartboard
  const spot = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, r * 1.65);
  spot.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
  spot.addColorStop(0.65, 'rgba(180, 83, 9, 0.10)');
  spot.addColorStop(1, 'transparent');
  ctx.fillStyle = spot;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.65, 0, Math.PI * 2);
  ctx.fill();

  // Outer matte black surround & number ring
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 36;
  ctx.fillStyle = '#0f1217';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Metallic outer wire rim
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.21, 0, Math.PI * 2);
  ctx.stroke();

  // Draw 20 sectors
  const slice = Math.PI / 10;
  for (let i = 0; i < 20; i++) {
    const a0 = -Math.PI / 2 - slice / 2 + i * slice;
    const a1 = a0 + slice;
    const even = i % 2 === 0;
    const singleCol = even ? '#14171c' : '#f3e5c8';
    const ringCol = even ? '#dc2626' : '#16a34a';

    // Outer double
    ctx.fillStyle = ringCol;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r * R_DOUBLE_OUT, a0, a1);
    ctx.closePath();
    ctx.fill();

    // Outer single
    ctx.fillStyle = singleCol;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r * R_DOUBLE_IN, a0, a1);
    ctx.closePath();
    ctx.fill();

    // Triple ring
    ctx.fillStyle = ringCol;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r * R_TRIPLE_OUT, a0, a1);
    ctx.closePath();
    ctx.fill();

    // Inner single
    ctx.fillStyle = singleCol;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r * R_TRIPLE_IN, a0, a1);
    ctx.closePath();
    ctx.fill();

    // Sector numbers on surround
    const midA = (a0 + a1) / 2;
    const numR = r * 1.115;
    ctx.fillStyle = '#f8fafc';
    ctx.font = `800 ${Math.max(12, Math.round(r * 0.088))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(SECTORS[i]), cx + Math.cos(midA) * numR, cy + Math.sin(midA) * numR);
  }

  // Outer Bull (25) & Inner Bull (50)
  ctx.fillStyle = '#16a34a';
  ctx.beginPath();
  ctx.arc(cx, cy, r * R_OUTER_BULL, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(cx, cy, r * R_INNER_BULL, 0, Math.PI * 2);
  ctx.fill();

  // Metallic spider wires
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.lineWidth = 1.3;
  for (const rad of [R_INNER_BULL, R_OUTER_BULL, R_TRIPLE_IN, R_TRIPLE_OUT, R_DOUBLE_IN, R_DOUBLE_OUT]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * rad, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 - slice / 2 + i * slice;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * R_OUTER_BULL, cy + Math.sin(a) * r * R_OUTER_BULL);
    ctx.lineTo(cx + Math.cos(a) * r * R_DOUBLE_OUT, cy + Math.sin(a) * r * R_DOUBLE_OUT);
    ctx.stroke();
  }
}

function drawStuckDart(cx, cy, r, d) {
  const x = cx + d.nx * r;
  const y = cy + d.ny * r;
  const wob = Math.sin(state.t * 48) * d.wobble * 6;
  const tailX = x + 16 + wob;
  const tailY = y - 22 - wob * 0.5;

  ctx.save();
  // Shadow on board
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 22, y + 14);
  ctx.stroke();

  // Needle entry dot
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.fill();

  // Barrel & shaft
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(tailX, tailY);
  ctx.stroke();

  // Flights (colored X-vanes)
  ctx.fillStyle = d.color;
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.lineTo(tailX + 12, tailY - 4);
  ctx.lineTo(tailX + 16, tailY - 14);
  ctx.lineTo(tailX + 4, tailY - 12);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(tailX, tailY, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFlyingDart(cx, cy, r, fd) {
  const p = fd.progress;
  const ease = 1 - Math.pow(1 - p, 2);
  const nx = fd.startNx + (fd.targetNx - fd.startNx) * ease;
  const ny = fd.startNy + (fd.targetNy - fd.startNy) * ease - Math.sin(p * Math.PI) * 0.35;
  const x = cx + nx * r;
  const y = cy + ny * r;
  const scale = 2.6 - p * 1.75;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  // Flight feathers in foreground shrinking toward tip
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(14, 14);
  ctx.lineTo(0, 6);
  ctx.lineTo(-14, 14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function render() {
  ctx.save();
  ctx.scale(dpr, dpr);

  // Atmospheric championship pub arena backdrop (procedural fallback while loading)
  if (!sprites.drawBackdrop(ctx, 'backdrop', W, H, { tint: 'rgba(10, 12, 20, 0.72)' })) {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#180d0a');
    bg.addColorStop(1, '#090b10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }

  const { cx, cy, r } = getBoardGeometry();
  drawDartboard(cx, cy, r);

  // Impact & Bullseye burst textures (shot_yellow_large, spark_05, flare_01)
  for (const imp of state.impacts) {
    const ix = cx + imp.nx * r;
    const iy = cy + imp.ny * r;
    const f = Math.max(0, imp.life / imp.maxLife);
    const expand = 1 - f;
    // Crisp yellow shot impact stamp
    const shotSize = (imp.isBull ? 38 : imp.isHigh ? 30 : 22) * (0.7 + expand * 0.55);
    sprites.draw(ctx, 'impact', ix, iy, shotSize, shotSize, { rot: imp.rot, alpha: Math.min(1, f * 1.35) });
    // Radiant spark & bullseye flare burst
    if (imp.isHigh || imp.isBull) {
      const sparkSize = (imp.isBull ? 135 : 82) * (0.45 + expand * 0.9);
      sprites.draw(ctx, 'spark', ix, iy, sparkSize, sparkSize, { rot: imp.rot + expand * 1.8, alpha: f, additive: true });
      const flareSize = (imp.isBull ? 175 : 98) * (0.5 + expand * 0.85);
      sprites.draw(ctx, 'flare', ix, iy, flareSize, flareSize, { alpha: f * (imp.isBull ? 0.95 : 0.72), additive: true });
    }
  }

  // Stuck darts
  for (const d of state.stuckDarts) drawStuckDart(cx, cy, r, d);

  // Flying dart
  if (state.flyingDart) drawFlyingDart(cx, cy, r, state.flyingDart);

  // Floating aim reticle (Kenney shooting crosshair_red_large sprite with procedural fallback)
  if (state.active && !state.flyingDart && state.visitClearTimer <= 0) {
    const rx = cx + state.reticleX * r;
    const ry = cy + state.reticleY * r;
    const hitPreview = evaluateDartHit(state.reticleX, state.reticleY);
    const ringR = state.gripping ? 15 : 22;

    ctx.save();
    const chSize = state.gripping ? 38 : 50;
    const drewCrosshair = sprites.draw(ctx, 'crosshair', rx, ry, chSize, chSize, {
      rot: state.gripping ? Math.sin(state.t * 10) * 0.05 : 0,
      alpha: 0.95,
    });
    if (drewCrosshair) {
      if (state.gripping) {
        // Crisp emerald lock-on ring around crosshair while gripping
        ctx.strokeStyle = '#34f5a8';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(rx, ry, 21, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = state.gripping ? '#34f5a8' : '#f87171';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(rx, ry, ringR, 0, Math.PI * 2);
      ctx.stroke();

      // Crosshairs
      ctx.beginPath();
      ctx.moveTo(rx - ringR - 6, ry);
      ctx.lineTo(rx - 5, ry);
      ctx.moveTo(rx + 5, ry);
      ctx.lineTo(rx + ringR + 6, ry);
      ctx.moveTo(rx, ry - ringR - 6);
      ctx.lineTo(rx, ry - 5);
      ctx.moveTo(rx, ry + 5);
      ctx.lineTo(rx, ry + ringR + 6);
      ctx.stroke();
    }

    // Live zone label next to reticle
    ctx.fillStyle = 'rgba(11, 17, 26, 0.85)';
    ctx.beginPath();
    ctx.roundRect(rx + 18, ry - 26, 56, 22, 6);
    ctx.fill();
    ctx.fillStyle = hitPreview.isGold ? '#fde047' : '#e2e8f0';
    ctx.font = '800 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hitPreview.label, rx + 46, ry - 15);
    ctx.restore();

    // Mouse/Keyboard timing bar when gripping
    if (state.gripping) {
      const bw = 240;
      const bx = cx - bw / 2;
      const by = H - 96;
      ctx.save();
      ctx.fillStyle = 'rgba(11, 17, 26, 0.88)';
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx - 12, by - 26, bw + 24, 54, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(
        state.imuPrimaryDown
          ? '已捏稳飞镖！向前轻挥手腕并在高点松开语音键！'
          : '对准中间绿色区松开投掷！',
        cx,
        by - 8
      );

      if (!state.imuPrimaryDown) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 14, 7);
        ctx.fill();
        ctx.fillStyle = 'rgba(52, 245, 168, 0.45)';
        ctx.fillRect(cx - 26, by, 52, 14);
        const mx = cx + state.timingPos * (bw * 0.46);
        ctx.fillStyle = Math.abs(state.timingPos) < 0.24 ? '#34f5a8' : '#f87171';
        ctx.beginPath();
        ctx.arc(mx, by + 7, 8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const flickNorm = Math.min(1, state.imuPeakFlick / 300);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 14, 7);
        ctx.fill();
        ctx.fillStyle = '#34f5a8';
        ctx.beginPath();
        ctx.roundRect(bx, by, bw * flickNorm, 14, 7);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Particles (real Kenney spark_05 / flare_01 textures with procedural fallback)
  for (const p of state.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    const key = p.kind === 'flare' ? 'flare' : 'spark';
    const sz = p.r * (p.kind === 'flare' ? 8.5 : 7.0);
    if (!sprites.draw(ctx, key, p.x, p.y, sz, sz, { rot: p.rot || 0, alpha, additive: true })) {
      ctx.save();
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;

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
