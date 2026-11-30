// 3D 实景体感机枪靶场 (VoiceStick Route A · Pure 6-Axis Full-Auto Light Gun)
// - Photorealistic Three.js PBR 3D Tactical Range (Poly Haven CC0 3D guns/props/HDRIs + Three.js animated birds & enemies)
// - HOLD Primary Button / Mouse / Space = FULL-AUTO MACHINE GUN with INFINITE AMMO (∞)!
// - First-shot 60ms trigger lookback stabilization + zero-freeze smooth sweep during sustained full-auto fire
// - Secondary button = Instant Crosshair Recenter (double-click / 0.65s hold = Quick Menu)
// - 3 Modes: 3D Tactical Range 60s, Golden-Hour 3D Bird Hunt (5 Waves), Neon Tactical Crisis (Headshot Defense)

import { VoiceStickGameShell } from '../shared/game-shell.js';
import { TacticalRange3D } from './scene3d.js';

const WEAPONS = {
  lmg: {
    name: '7.62 重型机枪',
    interval: 0.095, // ~630 RPM
    damage: 1,
    headMult: 1.5,
    bloomKick: 11,
    pitchBase: 195,
  },
  smg: {
    name: '全自动冲锋手枪',
    interval: 0.072, // ~830 RPM
    damage: 1,
    headMult: 1.35,
    bloomKick: 7,
    pitchBase: 265,
  },
};

const SENS_KEY = 'voicestick_lightgun_sens_v1';

// DOM Elements
const glCanvas = document.getElementById('game-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hctx = hudCanvas.getContext('2d');
const loadingPill = document.getElementById('lg-loading');
const loadingText = document.getElementById('lg-loading-text');
const hudLeft = document.getElementById('hud-left');
const hudRight = document.getElementById('hud-right');
const hudScore = document.getElementById('hud-score');
const hudCombo = document.getElementById('hud-combo');
const hudProgressLabel = document.getElementById('hud-progress-label');
const hudProgress = document.getElementById('hud-progress');
const hudAcc = document.getElementById('hud-acc');
const hudWeaponName = document.getElementById('hud-weapon-name');
const autoDot = document.getElementById('lg-auto-dot');
const heatFill = document.getElementById('lg-heat-fill');
const rocketPill = document.getElementById('hud-rocket-pill');
const startOverlay = document.getElementById('start-overlay');
const endOverlay = document.getElementById('end-overlay');
const endRank = document.getElementById('end-rank');
const endTitle = document.getElementById('end-title');
const endSummary = document.getElementById('end-summary');
const endStats = document.getElementById('end-stats');
const sensSlider = document.getElementById('lg-sens');
const sensVal = document.getElementById('lg-sens-val');

// 1-Euro Adaptive Filter for steady hover + zero-lag full-auto sweep
class OneEuro {
  constructor(minCutoff = 2.6, beta = 0.068) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.xPrev = null;
    this.dxPrev = 0;
  }
  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
  }
  _a(fc, dt) {
    const tau = 1 / (2 * Math.PI * fc);
    return 1 / (1 + tau / Math.max(0.001, dt));
  }
  filter(x, dt) {
    if (this.xPrev === null) {
      this.xPrev = x;
      return x;
    }
    const dx = (x - this.xPrev) / Math.max(0.002, dt);
    const edx = this.dxPrev + this._a(1.5, dt) * (dx - this.dxPrev);
    const fc = this.minCutoff + this.beta * Math.abs(edx);
    const out = this.xPrev + this._a(fc, dt) * (x - this.xPrev);
    this.xPrev = out;
    this.dxPrev = edx;
    return out;
  }
}

let W = window.innerWidth;
let H = window.innerHeight;

function resizeHud() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  hudCanvas.width = Math.round(W * dpr);
  hudCanvas.height = Math.round(H * dpr);
  hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resizeHud();

// Initialize 3D Photorealistic PBR Range Engine
const range3d = new TacticalRange3D(glCanvas, {
  onProgress: (ratio, label) => {
    if (loadingText) {
      loadingText.textContent = `加载 3D 实景素材 ${Math.round(ratio * 100)}% · ${label}`;
    }
  },
});

range3d.loadAllAssets().then(() => {
  if (loadingPill) loadingPill.hidden = true;
});

window.addEventListener('resize', () => {
  resizeHud();
  range3d.resize(W, H);
});

const state = {
  mode: 'arcade', // 'arcade' | 'ducks' | 'crisis'
  weapon: 'lmg',  // 'lmg' | 'smg'
  phase: 'menu',  // 'menu' | 'playing' | 'over'

  score: 0,
  combo: 0,
  maxCombo: 0,
  shotsFired: 0,
  shotsHit: 0,
  headshots: 0,
  civilianHits: 0,
  timeLeft: 60,
  wave: 1,
  ducksLeftInWave: 0,
  ducksEscaped: 0,
  lives: 5,

  // Full-auto hold-to-fire state (infinite ammo!) + Side-button HE Rocket Launcher!
  triggerImu: false,
  triggerMouse: false,
  triggerKey: false,
  fireCooldown: 0,
  rocketCooldown: 0,
  burstCount: 0,

  // 6-Axis aiming
  aimX: W * 0.5,
  aimY: H * 0.48,
  imuActive: false,
  pxPerDeg: (() => {
    try { return Number(localStorage.getItem(SENS_KEY)) || 36; } catch { return 36; }
  })(),
  filterX: new OneEuro(2.6, 0.068),
  filterY: new OneEuro(2.6, 0.068),
  aimHistory: [],
  clickFreezeUntil: 0,

  // HUD feedback VFX
  reticleBloom: 0,
  hitMarkerTimer: 0,
  hitMarkerCrit: false,
  damageFlash: 0,
  spawnTimer: 0,
  popups: [],
};

if (sensSlider) {
  sensSlider.value = String(state.pxPerDeg);
  if (sensVal) sensVal.textContent = String(state.pxPerDeg);
  sensSlider.addEventListener('input', () => {
    state.pxPerDeg = Number(sensSlider.value);
    if (sensVal) sensVal.textContent = sensSlider.value;
    try { localStorage.setItem(SENS_KEY, sensSlider.value); } catch {}
  });
}

function isTriggerHeld() {
  return state.triggerImu || state.triggerMouse || state.triggerKey;
}

function releaseAllTriggers() {
  state.triggerImu = false;
  state.triggerMouse = false;
  state.triggerKey = false;
  state.burstCount = 0;
  if (autoDot) autoDot.classList.remove('firing');
}

function setWeapon(type, announce = true) {
  state.weapon = type === 'smg' ? 'smg' : 'lmg';
  range3d.setWeapon(state.weapon);
  const w = WEAPONS[state.weapon];
  if (hudWeaponName) hudWeaponName.textContent = w.name;
  document.querySelectorAll('#weapon-pills .vs-chip').forEach((b) => {
    b.classList.toggle('active', b.dataset.weapon === state.weapon);
  });
  if (announce && state.phase === 'playing') {
    shell.sfx.tone({ freq: 520, endFreq: 780, duration: 0.09, type: 'triangle', gain: 0.14 });
    spawnPopup(W * 0.5, H * 0.36, `⇄ 已切换: ${w.name} (∞ 连发)`, '#38e8ff', 21);
  }
}

function spawnPopup(x, y, text, color = '#fde047', size = 20) {
  state.popups.push({ x, y, text, color, size, life: 0.85, maxLife: 0.85, vy: -58 });
}

function updateHUD() {
  hudScore.textContent = String(state.score);
  const mult = 1 + Math.min(4, Math.floor(state.combo / 4));
  hudCombo.textContent = state.combo >= 2 ? `x${mult} (${state.combo})` : 'x1';
  if (state.mode === 'arcade') {
    hudProgressLabel.textContent = '剩余时间';
    hudProgress.textContent = `${Math.ceil(state.timeLeft)}s`;
  } else if (state.mode === 'ducks') {
    hudProgressLabel.textContent = `第 ${state.wave}/5 波`;
    const alive = range3d.targets.filter((t) => !t.dead && t.kind === 'duck').length;
    hudProgress.textContent = `剩 ${alive + state.ducksLeftInWave} 鸟`;
  } else {
    hudProgressLabel.textContent = '护盾生命';
    hudProgress.textContent = '♥'.repeat(Math.max(0, state.lives));
  }
  const acc = state.shotsFired ? Math.round((state.shotsHit / state.shotsFired) * 100) : 100;
  hudAcc.textContent = `${acc}%`;
  if (heatFill) {
    heatFill.style.width = `${Math.round(range3d.firingHeat * 100)}%`;
  }
  if (autoDot) {
    autoDot.classList.toggle('firing', state.phase === 'playing' && isTriggerHeld());
  }
  if (rocketPill) {
    const ready = state.rocketCooldown <= 0;
    rocketPill.classList.toggle('ready', ready);
    rocketPill.textContent = ready
      ? '🚀 高爆火箭弹 READY（短按侧键 / 右键）'
      : `🚀 火箭装填中… ${state.rocketCooldown.toFixed(1)}s`;
  }
}

function recenterAim(silent = false) {
  state.aimX = W * 0.5;
  state.aimY = H * 0.48;
  state.filterX.reset();
  state.filterY.reset();
  state.aimHistory = [];
  if (!silent) {
    shell.sfx.tone({ freq: 640, endFreq: 880, duration: 0.08, type: 'triangle', gain: 0.12 });
    spawnPopup(W * 0.5, H * 0.42, '◎ 准星回中', '#38e8ff', 19);
  }
}

function getStabilizedShotPoint(nowMs, isFirstShot) {
  if (!isFirstShot || !state.imuActive || state.aimHistory.length < 3) {
    return { x: state.aimX, y: state.aimY };
  }
  let best = { x: state.aimX, y: state.aimY, speed: Infinity };
  for (let i = state.aimHistory.length - 1; i >= 0; i--) {
    const h = state.aimHistory[i];
    const age = nowMs - h.t;
    if (age >= 22 && age <= 70 && h.speed < best.speed) best = h;
  }
  if (best.speed < 45 && Math.hypot(best.x - state.aimX, best.y - state.aimY) < 90) {
    return { x: best.x, y: best.y };
  }
  return { x: state.aimX, y: state.aimY };
}

function playGunshotSFX(weaponKey) {
  const isLmg = weaponKey === 'lmg';
  const pitchJitter = 0.94 + Math.random() * 0.12;
  // 1) Supersonic muzzle blast crack
  shell.sfx.noise({
    duration: isLmg ? 0.085 : 0.06,
    filterFreq: (isLmg ? 1650 : 2250) * pitchJitter,
    q: 0.75,
    gain: isLmg ? 0.28 : 0.21,
  });
  // 2) Punchy low-end chamber thump
  shell.sfx.tone({
    freq: (isLmg ? 165 : 230) * pitchJitter,
    endFreq: isLmg ? 38 : 54,
    duration: isLmg ? 0.105 : 0.075,
    type: 'sawtooth',
    gain: isLmg ? 0.22 : 0.16,
  });
  // 3) Subtle brass casing mechanical ping
  if (Math.random() < 0.5) {
    shell.sfx.tone({
      freq: 3200 + Math.random() * 600,
      endFreq: 2700,
      duration: 0.03,
      type: 'sine',
      gain: 0.03,
      delay: 0.035,
    });
  }
}

function playGlassShatterSFX() {
  shell.sfx.noise({ duration: 0.16, filterFreq: 4800, q: 1.8, gain: 0.24 });
  shell.sfx.tone({ freq: 2450, endFreq: 1620, duration: 0.08, type: 'triangle', gain: 0.11 });
  shell.sfx.tone({ freq: 3400, endFreq: 2200, duration: 0.07, type: 'sine', gain: 0.09, delay: 0.03 });
}

function playSteelPingSFX(isBullseye) {
  shell.sfx.tone({ freq: isBullseye ? 1480 : 1120, endFreq: isBullseye ? 1320 : 980, duration: 0.22, type: 'triangle', gain: 0.18 });
  shell.sfx.tone({ freq: isBullseye ? 2220 : 1680, endFreq: isBullseye ? 1980 : 1480, duration: 0.16, type: 'sine', gain: 0.11 });
}

function playRocketLaunchSFX() {
  // Deep RPG tube WHOOSH + screaming rocket motor igniter
  shell.sfx.noise({ duration: 0.32, filterFreq: 950, q: 0.65, gain: 0.32 });
  shell.sfx.tone({ freq: 140, endFreq: 520, duration: 0.26, type: 'sawtooth', gain: 0.18 });
  shell.sfx.tone({ freq: 88, endFreq: 42, duration: 0.18, type: 'triangle', gain: 0.26 });
}

function playRocketExplosionSFX() {
  // Massive cinema-grade shockwave KABOOM + rumbling debris tail!
  shell.sfx.boom();
  shell.sfx.tone({ freq: 92, endFreq: 22, duration: 0.58, type: 'sawtooth', gain: 0.34 });
  shell.sfx.noise({ duration: 0.52, filterFreq: 420, q: 0.5, gain: 0.35 });
  shell.sfx.noise({ duration: 0.34, filterFreq: 1850, q: 0.9, gain: 0.18, delay: 0.04 });
}

function launchRocket() {
  if (state.phase !== 'playing' || state.rocketCooldown > 0) return;
  shell.sfx.ensure();
  state.rocketCooldown = 1.15;
  state.shotsFired++;
  state.reticleBloom = 26;
  playRocketLaunchSFX();

  const pt = getStabilizedShotPoint(performance.now(), true);
  range3d.fireRocket(pt.x, pt.y, W, H, (blastPos, hitTargets) => {
    playRocketExplosionSFX();
    const screenPt = range3d.projectToScreen(blastPos, W, H);
    if (hitTargets.length > 0) {
      state.shotsHit++;
      state.hitMarkerTimer = 0.24;
      state.hitMarkerCrit = true;
      let totalPts = 0;
      for (const t of hitTargets) {
        if (t.dead || t.knockingDown) continue;
        range3d.markTargetKilled(t);
        state.combo++;
        if (state.combo > state.maxCombo) state.maxCombo = state.combo;
        const mult = 1 + Math.min(4, Math.floor(state.combo / 4));
        totalPts += Math.round(t.points * mult * 1.25);
        if (t.kind === 'bottle') playGlassShatterSFX();
      }
      state.score += totalPts;
      if (hitTargets.length >= 2) shell.sfx.fanfare();
      const label = hitTargets.length >= 2
        ? `🚀 BOOM! ${hitTargets.length}连爆破 +${totalPts}`
        : `🚀 火箭命中! +${totalPts}`;
      spawnPopup(screenPt.x, screenPt.y - 26, label, '#fde047', hitTargets.length >= 2 ? 27 : 23);
    } else {
      spawnPopup(screenPt.x, screenPt.y - 18, '💥 KABOOM!', '#fb923c', 20);
    }
    updateHUD();
  });
  updateHUD();
}

function fireRound() {
  if (state.phase !== 'playing') return;
  shell.sfx.ensure();

  const wCfg = WEAPONS[state.weapon];
  const now = performance.now();
  const isFirst = state.burstCount === 0;
  const pt = getStabilizedShotPoint(now, isFirst);
  if (isFirst) {
    state.aimX = pt.x;
    state.aimY = pt.y;
    state.clickFreezeUntil = now + 35; // Only brief stabilization on tap; NEVER freeze during sustained spray!
  }

  state.shotsFired++;
  state.burstCount++;
  state.fireCooldown = wCfg.interval;
  state.reticleBloom = Math.min(26, state.reticleBloom + wCfg.bloomKick);

  playGunshotSFX(state.weapon);

  // Subtle realistic sustained-fire spread jitter on screen reticle (tiny so it still feels laser-crisp!)
  const spraySpread = Math.min(8, Math.max(0, state.burstCount - 1) * 1.1);
  const shotX = pt.x + (Math.random() - 0.5) * spraySpread;
  const shotY = pt.y + (Math.random() - 0.5) * spraySpread;

  const { hitTarget, isHeadshot, isBullseye, hitPoint } = range3d.fireRound(shotX, shotY, W, H, !isFirst);

  if (hitTarget) {
    const screenPt = hitPoint ? range3d.projectToScreen(hitPoint, W, H) : { x: shotX, y: shotY };
    if (hitTarget.kind === 'civilian') {
      range3d.markTargetKilled(hitTarget);
      state.civilianHits++;
      state.combo = 0;
      state.score = Math.max(0, state.score - 250);
      state.damageFlash = 0.65;
      shell.sfx.fail();
      spawnPopup(screenPt.x, screenPt.y - 24, '误伤人质 -250!', '#f87171', 23);
    } else {
      state.shotsHit++;
      state.combo++;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      const mult = 1 + Math.min(4, Math.floor(state.combo / 4));

      const crit = isHeadshot || isBullseye;
      state.hitMarkerTimer = 0.16;
      state.hitMarkerCrit = crit;

      let dmg = wCfg.damage;
      if (isHeadshot) dmg = hitTarget.hp; // Headshot = instant kill!
      hitTarget.hp -= dmg;

      if (hitTarget.hp <= 0) {
        range3d.markTargetKilled(hitTarget);
        let pts = hitTarget.points * mult;
        if (crit) {
          pts = Math.round(pts * wCfg.headMult);
          state.headshots++;
        }
        state.score += pts;

        if (hitTarget.kind === 'bottle') {
          playGlassShatterSFX();
        } else if (hitTarget.kind === 'bullseye') {
          playSteelPingSFX(isBullseye);
        } else {
          shell.sfx.chime(Math.min(11, state.combo));
          if (crit) shell.sfx.clang();
        }

        const tag = isHeadshot
          ? `HEADSHOT! +${pts}`
          : isBullseye
            ? `BULLSEYE! +${pts}`
            : hitTarget.kind === 'bottle'
              ? `SHATTER! +${pts}`
              : `+${pts}`;
        spawnPopup(
          screenPt.x,
          screenPt.y - 22,
          tag,
          crit ? '#fde047' : '#34f5a8',
          crit ? 24 : 19
        );
      } else {
        // Armored enemy body hit!
        playSteelPingSFX(false);
        spawnPopup(screenPt.x, screenPt.y - 16, 'ARMOR HIT!', '#38e8ff', 16);
      }
    }
  } else {
    // Only reset combo if player misses multiple consecutive tap shots; be forgiving during full-auto spray!
    if (isFirst) state.combo = 0;
  }

  updateHUD();
}

// ==================== GAME FLOW & TARGET SPAWNING ====================

function spawnModeTarget() {
  if (state.mode === 'arcade') {
    const r = Math.random();
    if (r < 0.13) range3d.spawnHostage();
    else if (r < 0.36) range3d.spawnGlassBottle();
    else if (r < 0.62) range3d.spawnClayPigeon();
    else range3d.spawnSteelBullseye();
  } else if (state.mode === 'ducks') {
    range3d.spawnFlyingBird(state.wave);
  } else if (state.mode === 'crisis') {
    range3d.spawnCrisisEnemy(state.score);
  }
}

function startGame() {
  shell.sfx.ensure();
  releaseAllTriggers();
  state.phase = 'playing';
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.shotsFired = 0;
  state.shotsHit = 0;
  state.headshots = 0;
  state.civilianHits = 0;
  state.timeLeft = 60;
  state.wave = 1;
  state.ducksLeftInWave = 7;
  state.ducksEscaped = 0;
  state.lives = 5;
  state.fireCooldown = 0;
  state.rocketCooldown = 0;
  state.spawnTimer = 0.2;
  state.popups = [];
  state.reticleBloom = 0;
  state.hitMarkerTimer = 0;
  state.damageFlash = 0;

  range3d.setWeapon(state.weapon);
  range3d.buildArena(state.mode);

  // Immediately populate initial 3D range targets so action begins on frame 1!
  if (state.mode === 'arcade') {
    range3d.spawnSteelBullseye();
    range3d.spawnGlassBottle();
    range3d.spawnGlassBottle();
  } else if (state.mode === 'crisis') {
    range3d.spawnCrisisEnemy(0);
    range3d.spawnCrisisEnemy(0);
  }

  startOverlay.hidden = true;
  endOverlay.hidden = true;
  hudLeft.hidden = false;
  hudRight.hidden = false;
  setWeapon(state.weapon, false);
  recenterAim(true);
  shell.sfx.fanfare();
  updateHUD();
}

function finishGame() {
  releaseAllTriggers();
  state.phase = 'over';
  hudLeft.hidden = true;
  hudRight.hidden = true;
  endOverlay.hidden = false;

  const acc = state.shotsFired ? Math.round((state.shotsHit / state.shotsFired) * 100) : 0;
  const rank =
    state.score >= 9000
      ? 'S · 传说重火力王牌'
      : state.score >= 5200
        ? 'A · 战区神枪手'
        : state.score >= 2500
          ? 'B · 战术突击手'
          : 'C · 新锐射手';
  endRank.textContent = rank;
  endTitle.textContent =
    state.mode === 'ducks'
      ? '5 波荒野狩猎完成！'
      : state.mode === 'crisis'
        ? '战术防线结算！'
        : '60 秒实景机枪靶场结束！';
  endSummary.textContent = `总得分 ${state.score} 分 · 命中率 ${acc}% · 最高连击 ${state.maxCombo}`;
  endStats.innerHTML = `
    <div class="lg-end-stat"><span>命中 / 扫射弹数</span><strong>${state.shotsHit} / ${state.shotsFired}</strong></div>
    <div class="lg-end-stat"><span>爆头 / 红心</span><strong>${state.headshots}</strong></div>
    <div class="lg-end-stat"><span>最高连击</span><strong>${state.maxCombo}x</strong></div>
  `;
  shell.sfx.fanfare();
}

// ==================== VOICESTICK SHELL & 6-AXIS AIMING ====================

const shell = new VoiceStickGameShell({
  title: '3D 体感机枪靶场',
  subtitle: '3D FULL-AUTO RANGE',
  roles: ['racket'],
  accent: '#fb923c',
  controlsHint: '按住正面语音键：机枪无限连发 · 短按侧键：发射3D高爆火箭弹 · Q/1/2 换枪 · 双击侧键：快捷菜单(含回中)',
  onSample: (sample, role, tracker) => {
    if (state.phase !== 'playing') return;
    state.imuActive = true;
    const now = performance.now();
    const dt = tracker.lastDt || 0.01;
    const [gx, gy, gz] = tracker.gyro;
    const [gex, gey, gez] = tracker.gEst || [0, 1, 0];

    if (now < state.clickFreezeUntil) return;

    // Zero-lag World-Gravity Yaw + upright wand-tilt assist + World-Horizontal Pitch
    const yawWorld = gx * gex + gy * gey + gz * gez;
    const uprightFactor = Math.max(0, Math.min(1, gey));
    const rawHoriz = yawWorld + 0.56 * uprightFactor * gz;

    let rx = 1 - gex * gex, ry = -gex * gey, rz = -gex * gez;
    let rLen = Math.hypot(rx, ry, rz);
    if (rLen < 0.25) {
      rx = -gey; ry = gex; rz = 0;
      rLen = Math.hypot(rx, ry, rz) || 1;
    }
    const rawVert = (gx * rx + gy * ry + gz * rz) / rLen;

    const fh = state.filterX.filter(rawHoriz, dt);
    const fv = state.filterY.filter(rawVert, dt);
    const dz = 1.1;
    const wx = Math.abs(fh) < dz ? 0 : (Math.abs(fh) - dz) * Math.sign(fh);
    const wy = Math.abs(fv) < dz ? 0 : (Math.abs(fv) - dz) * Math.sign(fv);

    const angSpeed = Math.hypot(wx, wy);
    const precision = angSpeed < 20 ? 0.72 + 0.28 * (angSpeed / 20) : 1.0;
    const boost = 1 + 0.45 * Math.min(1.2, Math.max(0, (angSpeed - 40) / 140));
    const vw = Math.max(0.85, W / 1280);
    const vh = Math.max(0.85, H / 800);

    state.aimX = Math.max(20, Math.min(W - 20, state.aimX - wx * dt * state.pxPerDeg * vw * precision * boost));
    state.aimY = Math.max(60, Math.min(H - 24, state.aimY - wy * dt * (state.pxPerDeg * 0.76) * vh * precision * boost));

    state.aimHistory.push({ t: now, x: state.aimX, y: state.aimY, speed: angSpeed });
    while (state.aimHistory.length > 2 && now - state.aimHistory[0].t > 110) state.aimHistory.shift();
  },
  onButton: ({ button, action }) => {
    if (button === 'primary') {
      if (action === 'up') {
        state.triggerImu = false;
        if (!isTriggerHeld()) state.burstCount = 0;
        return true;
      }
      if (state.phase === 'playing' && action === 'down') {
        state.triggerImu = true;
        if (state.fireCooldown <= 0) fireRound();
        return true;
      }
      return false;
    }
    if (button === 'secondary' && action === 'down') {
      if (state.phase === 'playing') {
        launchRocket();
        return true;
      }
    }
    return false;
  },
  onRecenter: () => recenterAim(false),
});

// UI Wiring
document.querySelectorAll('#mode-pills .vs-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.mode = btn.dataset.mode;
    document.querySelectorAll('#mode-pills .vs-chip').forEach((b) => b.classList.toggle('active', b === btn));
    range3d.buildArena(state.mode);
  });
});

document.querySelectorAll('#weapon-pills .vs-chip').forEach((btn) => {
  btn.addEventListener('click', () => setWeapon(btn.dataset.weapon, false));
});

document.getElementById('btn-start').addEventListener('click', startGame);
document.getElementById('btn-replay').addEventListener('click', startGame);
document.getElementById('btn-switch-mode').addEventListener('click', () => {
  releaseAllTriggers();
  endOverlay.hidden = true;
  startOverlay.hidden = false;
  state.phase = 'menu';
});
document.getElementById('btn-lg-recenter').addEventListener('click', () => recenterAim(false));
document.getElementById('btn-lg-weapon').addEventListener('click', () => {
  setWeapon(state.weapon === 'lmg' ? 'smg' : 'lmg', true);
});

// Mouse & Keyboard Full-Auto Controls
glCanvas.addEventListener('pointermove', (e) => {
  if (state.phase !== 'playing') return;
  state.imuActive = false;
  state.aimX = e.clientX;
  state.aimY = e.clientY;
});
glCanvas.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'playing') return;
  if (e.button === 2) {
    state.imuActive = false;
    state.aimX = e.clientX;
    state.aimY = e.clientY;
    launchRocket();
    return;
  }
  state.imuActive = false;
  state.aimX = e.clientX;
  state.aimY = e.clientY;
  state.triggerMouse = true;
  if (state.fireCooldown <= 0) fireRound();
});
window.addEventListener('pointerup', () => {
  state.triggerMouse = false;
  if (!isTriggerHeld()) state.burstCount = 0;
});
glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (state.phase !== 'playing') return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (!state.triggerKey) {
      state.triggerKey = true;
      if (state.fireCooldown <= 0) fireRound();
    }
  } else if (e.code === 'KeyE') {
    launchRocket();
  } else if (e.code === 'KeyR') {
    recenterAim(false);
  } else if (e.code === 'KeyQ') {
    setWeapon(state.weapon === 'lmg' ? 'smg' : 'lmg', true);
  } else if (e.code === 'Digit1') {
    setWeapon('lmg', true);
  } else if (e.code === 'Digit2') {
    setWeapon('smg', true);
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    state.triggerKey = false;
    if (!isTriggerHeld()) state.burstCount = 0;
  }
});
window.addEventListener('blur', releaseAllTriggers);

// ==================== 2D HOLOGRAPHIC RETICLE & OVERLAY ====================

function renderHudOverlay() {
  hctx.clearRect(0, 0, W, H);

  // Floating hit / score popups
  for (const pop of state.popups) {
    hctx.save();
    hctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
    hctx.font = `900 ${pop.size}px -apple-system, BlinkMacSystemFont, sans-serif`;
    hctx.textAlign = 'center';
    hctx.fillStyle = pop.color;
    hctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
    hctx.shadowBlur = 10;
    hctx.fillText(pop.text, pop.x, pop.y);
    hctx.restore();
  }

  // Damage red peripheral flash
  if (state.damageFlash > 0.02) {
    const grad = hctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.25, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
    grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
    grad.addColorStop(1, `rgba(220, 38, 38, ${state.damageFlash * 0.65})`);
    hctx.fillStyle = grad;
    hctx.fillRect(0, 0, W, H);
  }

  if (state.phase !== 'playing') return;

  // Holographic EOTech Tactical Reticle
  const x = state.aimX;
  const y = state.aimY;
  const firing = isTriggerHeld();
  const r = 20 + state.reticleBloom * 0.7;
  const mainCol = firing ? '#fb923c' : '#38e8ff';

  hctx.save();
  hctx.translate(x, y);

  // Outer segmented holographic ring
  hctx.strokeStyle = mainCol;
  hctx.lineWidth = 2.2;
  hctx.shadowColor = mainCol;
  hctx.shadowBlur = 10;
  for (let i = 0; i < 4; i++) {
    const a0 = i * (Math.PI / 2) + 0.28;
    const a1 = (i + 1) * (Math.PI / 2) - 0.28;
    hctx.beginPath();
    hctx.arc(0, 0, r, a0, a1);
    hctx.stroke();
  }

  // Precision crosshair tick marks
  const tickIn = r - 4;
  const tickOut = r + 9;
  hctx.beginPath();
  hctx.moveTo(-tickOut, 0); hctx.lineTo(-tickIn, 0);
  hctx.moveTo(tickIn, 0); hctx.lineTo(tickOut, 0);
  hctx.moveTo(0, -tickOut); hctx.lineTo(0, -tickIn);
  hctx.moveTo(0, tickIn); hctx.lineTo(0, tickOut);
  hctx.stroke();

  // Glowing tactical center red-dot
  hctx.fillStyle = '#ff2a44';
  hctx.shadowColor = '#ff2a44';
  hctx.shadowBlur = 12;
  hctx.beginPath();
  hctx.arc(0, 0, firing ? 3.5 : 2.8, 0, Math.PI * 2);
  hctx.fill();

  // Crisp FPS Hit-Marker X (gold double-X for Headshot/Bullseye!)
  if (state.hitMarkerTimer > 0) {
    const alpha = Math.min(1, state.hitMarkerTimer / 0.14);
    const spread = state.hitMarkerCrit ? 17 : 12;
    const inner = 6;
    hctx.globalAlpha = alpha;
    hctx.strokeStyle = state.hitMarkerCrit ? '#fde047' : '#ffffff';
    hctx.lineWidth = state.hitMarkerCrit ? 3.2 : 2.4;
    hctx.shadowColor = state.hitMarkerCrit ? '#f59e0b' : '#ffffff';
    hctx.shadowBlur = 10;
    hctx.beginPath();
    hctx.moveTo(-spread, -spread); hctx.lineTo(-inner, -inner);
    hctx.moveTo(spread, -spread); hctx.lineTo(inner, -inner);
    hctx.moveTo(-spread, spread); hctx.lineTo(-inner, inner);
    hctx.moveTo(spread, spread); hctx.lineTo(inner, inner);
    hctx.stroke();
  }

  hctx.restore();
}

// ==================== MAIN 60/120 FPS LOOP ====================

let lastT = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;

  // Pause auto-fire if Quick Menu or Calibration modal is open!
  if (shell.quickMenuOpen || shell.calibOpen) {
    releaseAllTriggers();
  }

  state.reticleBloom = Math.max(0, state.reticleBloom - dt * 55);
  state.hitMarkerTimer = Math.max(0, state.hitMarkerTimer - dt);
  state.damageFlash = Math.max(0, state.damageFlash - dt * 2.2);

  if (state.phase === 'playing') {
    // Full-Auto Cyclic Fire Loop (Infinite Ammo!) + Rocket Cooldown
    if (state.fireCooldown > 0) state.fireCooldown = Math.max(0, state.fireCooldown - dt);
    if (state.rocketCooldown > 0) state.rocketCooldown = Math.max(0, state.rocketCooldown - dt);
    if (isTriggerHeld() && state.fireCooldown <= 0) {
      fireRound();
    }

    if (state.mode === 'arcade') {
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        finishGame();
      } else {
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0 && range3d.targets.length < 8) {
          spawnModeTarget();
          state.spawnTimer = Math.max(0.36, 0.85 - (60 - state.timeLeft) * 0.007);
        }
      }
    } else if (state.mode === 'ducks') {
      state.spawnTimer -= dt;
      const aliveDucks = range3d.targets.filter((t) => !t.dead && t.kind === 'duck').length;
      if (state.ducksLeftInWave > 0 && aliveDucks < 3 && state.spawnTimer <= 0) {
        spawnModeTarget();
        state.ducksLeftInWave--;
        state.spawnTimer = 0.72;
      } else if (state.ducksLeftInWave === 0 && aliveDucks === 0) {
        if (state.wave >= 5) {
          finishGame();
        } else {
          state.wave++;
          state.ducksLeftInWave = 6 + state.wave * 2;
          spawnPopup(W * 0.5, H * 0.34, `WAVE ${state.wave} · 鸟群加速来袭!`, '#fde047', 28);
          shell.sfx.fanfare();
        }
      }
    } else if (state.mode === 'crisis') {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0 && range3d.targets.length < 5) {
        spawnModeTarget();
        state.spawnTimer = Math.max(0.6, 1.35 - state.score / 9500);
      }
    }

    updateHUD();
  }

  for (const pop of state.popups) {
    pop.y += pop.vy * dt;
    pop.life -= dt;
  }
  state.popups = state.popups.filter((p) => p.life > 0);

  range3d.update(dt, {
    aimX: state.aimX,
    aimY: state.aimY,
    W,
    H,
    playing: state.phase === 'playing',
    onDuckEscaped: () => {
      state.ducksEscaped++;
    },
    onBotAttack: (bot) => {
      if (state.phase !== 'playing') return;
      state.lives--;
      state.combo = 0;
      state.damageFlash = 0.85;
      range3d.camShake = 0.04;
      shell.sfx.boom();
      const sp = range3d.projectToScreen(bot.root.position.clone().setY(1.6), W, H);
      spawnPopup(sp.x, sp.y - 20, '遭到射击! -1 ♥', '#f87171', 23);
      if (state.lives <= 0) finishGame();
      updateHUD();
    },
  });

  renderHudOverlay();
}
requestAnimationFrame(loop);
