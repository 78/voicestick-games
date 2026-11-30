// Taiko Beats (体感太鼓达人) — Main Game Loop, StickS3 Sharp-Stop Strike Detector & Festival Renderer

import { VoiceStickGameShell } from '../shared/game-shell.js';
import { SpriteBank } from '../shared/sprite-loader.js';
import { TAIKO_SONGS, TaikoAudioEngine } from './songs.js';

const ART = new SpriteBank('../assets/').load({
  bg: 'covers/taiko.jpg',
  drum: 'sprites/fluent/drum.png',
  spark: 'kenney/particles/spark_04.png',
  star: 'kenney/particles/star_01.png',
  flare: 'kenney/particles/flare_01.png',
});

/**
 * Crisp downward strike + sharp stop detector for StickS3 6-axis IMU.
 * - Detects gyroMag spike > 300 dps followed by rapid deceleration / zero-crossing / impact stop.
 * - Classifies DON (center upright strike, |roll| < 0.35) vs KA (angled rim strike, |roll| >= 0.35 or lateral gyro).
 */
class TaikoStrikeDetector {
  constructor(onStrike) {
    this.onStrike = onStrike;
    this.armed = false;
    this.peakGyro = 0;
    this.peakTimeMs = 0;
    this.armedAtMs = 0;
    this.peakRoll = 0;
    this.peakGx = 0;
    this.peakGy = 0;
    this.peakDomAxis = 0;
    this.peakDomSign = 1;
    this.prevGyroMag = 0;
    this.lastFireMs = 0;
    this.recentPeakDisplay = 0;
    this.cooldownMs = 78; // Allows fast 16th-note drumrolls while blocking rebound double-hits
  }

  push(tracker, nowMs) {
    const [gx, gy, gz] = tracker.gyro;
    const gMag = tracker.gyroMag;
    this.recentPeakDisplay = Math.max(this.recentPeakDisplay * 0.92, gMag);

    if (nowMs - this.lastFireMs < this.cooldownMs) {
      this.prevGyroMag = gMag;
      return;
    }

    // Arm when crisp swing velocity exceeds 300 deg/s
    if (!this.armed) {
      if (gMag >= 300) {
        this.armed = true;
        this.armedAtMs = nowMs;
        this.peakGyro = gMag;
        this.peakTimeMs = nowMs;
        this.peakRoll = tracker.roll;
        this.peakGx = gx;
        this.peakGy = gy;
        const abs = [Math.abs(gx), Math.abs(gy), Math.abs(gz)];
        this.peakDomAxis = abs[0] >= abs[1] && abs[0] >= abs[2] ? 0 : abs[1] >= abs[2] ? 1 : 2;
        this.peakDomSign = Math.sign(tracker.gyro[this.peakDomAxis]) || 1;
      }
      this.prevGyroMag = gMag;
      return;
    }

    // Track rising peak
    if (gMag > this.peakGyro) {
      this.peakGyro = gMag;
      this.peakTimeMs = nowMs;
      this.peakRoll = tracker.roll;
      this.peakGx = gx;
      this.peakGy = gy;
      const abs = [Math.abs(gx), Math.abs(gy), Math.abs(gz)];
      this.peakDomAxis = abs[0] >= abs[1] && abs[0] >= abs[2] ? 0 : abs[1] >= abs[2] ? 1 : 2;
      this.peakDomSign = Math.sign(tracker.gyro[this.peakDomAxis]) || 1;
      this.prevGyroMag = gMag;
      return;
    }

    // Sharp stop detection:
    // 1) Rapid deceleration (> 40% drop or > 135 dps drop from peak)
    // 2) Dominant angular velocity crosses zero / reverses
    // 3) Strong linear deceleration jolt after peak
    // 4) Max 34ms post-peak safety cap so timing stays razor sharp
    const elapsedSincePeak = nowMs - this.peakTimeMs;
    const domVal = tracker.gyro[this.peakDomAxis];
    const zeroCrossed = domVal * this.peakDomSign <= 25;
    const sharpDrop = gMag < this.peakGyro * 0.60 || (this.peakGyro - gMag) > 135;
    const impactJolt = tracker.linMag > 1.35 && elapsedSincePeak >= 8;

    if (sharpDrop || zeroCrossed || impactJolt || elapsedSincePeak >= 34) {
      this.armed = false;
      this.lastFireMs = nowMs;
      // Distinguish Don (upright center |roll| < 0.35) vs Ka (angled rim |roll| >= 0.35 or lateral flick)
      const lateralWhip = Math.abs(this.peakGy) > Math.abs(this.peakGx) * 1.25 && Math.abs(this.peakGy) > 260;
      const isKa = Math.abs(this.peakRoll) >= 0.35 || lateralWhip;
      this.onStrike(isKa ? 'ka' : 'don', this.peakGyro);
    }

    this.prevGyroMag = gMag;
  }
}

// Timing judgment windows (seconds)
const WIN_PERFECT = 0.052;
const WIN_GOOD = 0.112;
const WIN_MISS = 0.160;
const SCROLL_TIME = 1.95; // seconds from right edge to hit circle

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const playHud = document.getElementById('playHud');
const startOverlay = document.getElementById('startOverlay');
const resultOverlay = document.getElementById('resultOverlay');
const songListEl = document.getElementById('songList');

const hudSongName = document.getElementById('hudSongName');
const hudBpm = document.getElementById('hudBpm');
const hudScore = document.getElementById('hudScore');
const hudCombo = document.getElementById('hudCombo');
const hudSoulLabel = document.getElementById('hudSoulLabel');
const hudSoulPct = document.getElementById('hudSoulPct');
const hudSoulFill = document.getElementById('hudSoulFill');
const imuZoneTag = document.getElementById('imuZoneTag');
const tiltNeedle = document.getElementById('tiltNeedle');
const imuPeakDps = document.getElementById('imuPeakDps');
const btnOffset = document.getElementById('btnOffset');

const audio = new TaikoAudioEngine();

const state = {
  mode: 'menu', // 'menu' | 'playing' | 'result'
  selectedSongIdx: 0,
  song: null,
  notes: [],
  score: 0,
  combo: 0,
  maxCombo: 0,
  perfect: 0,
  good: 0,
  miss: 0,
  rollHits: 0,
  soul: 0, // 0..100
  fever: false,
  offsetMs: 0,
  width: window.innerWidth,
  height: window.innerHeight,
  // Visual fx state
  drumDonFlash: 0,
  drumKaFlash: 0,
  drumScale: 1,
  leftBachiAnim: 0,
  rightBachiAnim: 0,
  nextBachiSide: 0,
  screenShake: 0,
  judgeText: '',
  judgeSub: '',
  judgeColor: '#fde047',
  judgeAlpha: 0,
  judgeScale: 1,
  comboBanner: '',
  comboBannerAlpha: 0,
  activeRollHits: 0,
  activeRollAlpha: 0,
  particles: [],
  hitBursts: [],
  flyingNotes: [],
  petals: Array.from({ length: 24 }, () => ({
    x: Math.random(),
    y: Math.random(),
    vx: -0.025 - Math.random() * 0.03,
    vy: 0.02 + Math.random() * 0.04,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 2.4,
    size: 5 + Math.random() * 6,
  })),
  liveRoll: 0,
};

// Render song selection cards
function renderSongList() {
  songListEl.innerHTML = '';
  TAIKO_SONGS.forEach((song, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'song-card' + (idx === state.selectedSongIdx ? ' active' : '');
    const stars = '★'.repeat(song.stars) + '☆'.repeat(5 - song.stars);
    btn.innerHTML = `
      <div>
        <div class="song-card-title">
          <span style="color:${song.themeColor}">●</span> ${song.title}
        </div>
        <div class="song-card-sub">${song.subtitle}</div>
      </div>
      <div class="song-card-right">
        <div class="song-stars">${stars}</div>
        <div class="song-bpm">${song.bpm} BPM · ${Math.round(song.durationSec)}s</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      state.selectedSongIdx = idx;
      shell.sfx.chime(idx * 2 + 2);
      renderSongList();
    });
    songListEl.appendChild(btn);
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
// VoiceStick GameShell & 6-Axis IMU Integration
// ============================================================
const strikeDetector = new TaikoStrikeDetector((hitType) => {
  if (shell.calibOpen) return;
  if (state.mode === 'playing') {
    handleStrike(hitType);
  }
});

const shell = new VoiceStickGameShell({
  title: '体感太鼓达人',
  subtitle: 'TAIKO BEATS',
  roles: ['racket'],
  accent: '#f43f5e',
  controlsHint: 'StickS3：下挥急停 正面=咚(红) / 斜角=咔(蓝) · 语音键=咚 侧键=咔 ｜ 键盘：F/J=咚 · D/K=咔',
  onSample: (_sample, _role, tracker) => {
    state.liveRoll = tracker.roll;
    strikeDetector.push(tracker, performance.now());
  },
  onButton: ({ button, action }) => {
    if (action !== 'down' || shell.calibOpen) return;
    if (state.mode === 'playing') {
      if (button === 'primary') handleStrike('don');
      else if (button === 'secondary') handleStrike('ka');
    }
  },
});

// Sync topbar mute state with TaikoAudioEngine
function syncMute() {
  audio.setMuted(shell.sfx.muted);
}

// ============================================================
// Gameplay Start / Strike Judgment / Finish
// ============================================================
function startSong(idx = state.selectedSongIdx) {
  state.selectedSongIdx = idx;
  const template = TAIKO_SONGS[idx];
  state.song = template;
  state.notes = template.notes.map((n) => ({ ...n, judged: false, hit: false, hits: 0, done: false }));
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.perfect = 0;
  state.good = 0;
  state.miss = 0;
  state.rollHits = 0;
  state.soul = 18;
  state.fever = false;
  state.particles = [];
  state.hitBursts = [];
  state.flyingNotes = [];
  state.judgeAlpha = 0;
  state.comboBannerAlpha = 0;
  state.activeRollAlpha = 0;
  state.mode = 'playing';

  hudSongName.textContent = template.title;
  hudBpm.textContent = `${template.bpm} BPM`;
  updateHudDom();

  startOverlay.hidden = true;
  resultOverlay.hidden = true;
  playHud.hidden = false;

  syncMute();
  audio.start(template);
}

function getLayout() {
  const w = state.width;
  const h = state.height;
  const laneY = Math.round(h * 0.50);
  const laneH = Math.max(96, Math.min(132, Math.round(h * 0.17)));
  const hitX = Math.round(Math.max(150, Math.min(240, w * 0.20)));
  const laneRight = w - 24;
  const pxPerSec = (laneRight - hitX) / SCROLL_TIME;
  const drumX = Math.round(w * 0.5);
  const drumY = Math.round(h * 0.81);
  const drumR = Math.max(76, Math.min(118, Math.round(Math.min(w, h) * 0.145)));
  return { w, h, laneY, laneH, hitX, laneRight, pxPerSec, drumX, drumY, drumR };
}

function spawnHitBurst(x, y, color, count = 18, speed = 260, burstKind = null) {
  if (burstKind) {
    state.hitBursts.push({
      x,
      y,
      kind: burstKind, // 'perfect' | 'good' | 'roll'
      life: burstKind === 'perfect' ? 0.34 : 0.25,
      maxLife: burstKind === 'perfect' ? 0.34 : 0.25,
      rot: Math.random() * Math.PI * 2,
      scale: burstKind === 'perfect' ? 1.25 : burstKind === 'roll' ? 0.95 : 0.85,
    });
  }
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const sp = speed * (0.45 + Math.random() * 0.85);
    state.particles.push({
      x,
      y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp - 40,
      size: 3 + Math.random() * 5,
      color,
      life: 0.42 + Math.random() * 0.28,
      maxLife: 0.65,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 10,
      tex: i % 3 === 0 ? 'star' : i % 3 === 1 ? 'spark' : 'flare',
    });
  }
}

function spawnFlyingNote(startX, startY, color, label) {
  state.flyingNotes.push({
    t: 0,
    dur: 0.48,
    x0: startX,
    y0: startY,
    cx: startX + 120,
    cy: startY - 190,
    x1: 230,
    y1: 112,
    color,
    label,
  });
}

function triggerJudge(text, sub, color) {
  state.judgeText = text;
  state.judgeSub = sub;
  state.judgeColor = color;
  state.judgeAlpha = 1;
  state.judgeScale = 1.45;
}

function addSoul(delta) {
  const wasFever = state.fever;
  state.soul = Math.max(0, Math.min(100, state.soul + delta));
  state.fever = state.soul >= 80;
  if (!wasFever && state.fever) {
    audio.playFeverChime();
    state.comboBanner = '🔥 魂 FEVER TIME! 🔥';
    state.comboBannerAlpha = 1.4;
  }
}

function handleStrike(type) {
  if (state.mode !== 'playing') return;
  syncMute();

  // Drum animation & tactile sound immediately
  const isDon = type === 'don';
  if (isDon) state.drumDonFlash = 1.0;
  else state.drumKaFlash = 1.0;
  state.drumScale = 1.09;
  if (state.nextBachiSide === 0) state.leftBachiAnim = 1.0;
  else state.rightBachiAnim = 1.0;
  state.nextBachiSide ^= 1;

  const songTime = audio.getSongTime() + state.offsetMs / 1000;
  const layout = getLayout();

  // 1. Check active golden drumroll first!
  const activeRoll = state.notes.find(
    (n) => n.type === 'roll' && songTime >= n.time - 0.08 && songTime <= n.endTime + 0.08
  );
  if (activeRoll) {
    if (isDon) audio.playDon(false);
    else audio.playKa(false);
    activeRoll.hits++;
    state.rollHits++;
    state.score += state.fever ? 180 : 120;
    addSoul(0.9);
    state.activeRollHits = activeRoll.hits;
    state.activeRollAlpha = 1.1;
    state.screenShake = Math.max(state.screenShake, 3);
    spawnHitBurst(layout.hitX, layout.laneY, '#fde047', 10, 230, 'roll');
    updateHudDom();
    return;
  }

  // 2. Find closest unjudged note within timing window
  let best = null;
  let bestAbs = Infinity;
  for (const n of state.notes) {
    if (n.judged || n.type === 'roll') continue;
    const dt = songTime - n.time;
    const adt = Math.abs(dt);
    if (adt <= WIN_MISS && adt < bestAbs) {
      best = n;
      bestAbs = adt;
    }
  }

  if (!best) {
    // Free drum hit outside note window (still plays satisfying drum SFX!)
    if (isDon) audio.playDon(false);
    else audio.playKa(false);
    return;
  }

  const noteWantsDon = best.type === 'don' || best.type === 'big_don';
  const isBig = best.type === 'big_don' || best.type === 'big_ka';
  if (isDon) audio.playDon(isBig);
  else audio.playKa(isBig);

  // Wrong color strike counts as miss if well within window
  if (noteWantsDon !== isDon) {
    best.judged = true;
    best.hit = false;
    state.miss++;
    state.combo = 0;
    addSoul(-3.5);
    state.screenShake = 6;
    triggerJudge('不可', noteWantsDon ? '应敲红咚!' : '应敲蓝咔!', '#f87171');
    updateHudDom();
    return;
  }

  best.judged = true;
  best.hit = true;
  const delta = songTime - best.time;
  const timingHint = Math.abs(delta) < 0.022 ? '' : delta < 0 ? '偏早 FAST' : '偏晚 SLOW';

  const bigMult = isBig ? 1.5 : 1.0;
  const feverMult = state.fever ? 1.25 : 1.0;

  if (bestAbs <= WIN_PERFECT) {
    state.perfect++;
    state.combo++;
    const comboMult = 1 + Math.min(1.5, Math.floor(state.combo / 10) * 0.15);
    state.score += Math.round(300 * bigMult * comboMult * feverMult);
    addSoul(isBig ? 4.2 : 2.8);
    state.screenShake = isBig ? 8 : 4;
    triggerJudge('良 PERFECT', timingHint, '#fde047');
    spawnHitBurst(layout.hitX, layout.laneY, isDon ? '#fb7185' : '#38bdf8', isBig ? 28 : 18, isBig ? 340 : 250, 'perfect');
    spawnHitBurst(layout.hitX, layout.laneY, '#fde047', 10, 190);
    spawnFlyingNote(layout.hitX, layout.laneY, isDon ? '#f43f5e' : '#38bdf8', isDon ? '咚' : '咔');
  } else if (bestAbs <= WIN_GOOD) {
    state.good++;
    state.combo++;
    const comboMult = 1 + Math.min(1.5, Math.floor(state.combo / 10) * 0.15);
    state.score += Math.round(150 * bigMult * comboMult * feverMult);
    addSoul(isBig ? 2.2 : 1.4);
    triggerJudge('可 GOOD', timingHint, '#38bdf8');
    spawnHitBurst(layout.hitX, layout.laneY, '#e0f2fe', 12, 190, 'good');
    spawnFlyingNote(layout.hitX, layout.laneY, isDon ? '#f43f5e' : '#38bdf8', isDon ? '咚' : '咔');
  } else {
    state.miss++;
    state.combo = 0;
    addSoul(-4.0);
    state.screenShake = 5;
    triggerJudge('不可 MISS', timingHint, '#f87171');
  }

  if (state.combo > state.maxCombo) state.maxCombo = state.combo;
  if (state.combo > 0 && (state.combo === 10 || state.combo === 30 || state.combo === 50 || state.combo % 50 === 0)) {
    state.comboBanner = `✨ ${state.combo} COMBO! ✨`;
    state.comboBannerAlpha = 1.25;
  }

  updateHudDom();
}

function updateHudDom() {
  hudScore.textContent = String(state.score).padStart(6, '0');
  hudCombo.textContent = String(state.combo);
  hudSoulPct.textContent = `${Math.round(state.soul)}%`;
  hudSoulFill.style.width = `${state.soul.toFixed(1)}%`;
  hudSoulFill.classList.toggle('fever', state.fever);
  hudSoulLabel.textContent = state.fever ? '🔥 魂 FEVER! (1.25x)' : '魂 · SOUL GAUGE';
}

function finishSong() {
  audio.stop();
  state.mode = 'result';
  playHud.hidden = true;
  resultOverlay.hidden = false;

  const totalJudged = Math.max(1, state.perfect + state.good + state.miss);
  const acc = ((state.perfect + state.good * 0.55) / totalJudged) * 100;
  const fullCombo = state.miss === 0 && totalJudged > 0;
  const cleared = state.soul >= 75;

  let rank = 'D';
  if (acc >= 94 && cleared) rank = 'S';
  else if (acc >= 85 && cleared) rank = 'A';
  else if (acc >= 72) rank = 'B';
  else if (acc >= 55) rank = 'C';

  document.getElementById('resSongTitle').textContent = state.song.title;
  document.getElementById('resRank').textContent = rank;
  document.getElementById('resScore').textContent = state.score.toLocaleString();
  document.getElementById('resAcc').textContent = `精准度 ${acc.toFixed(1)}% · 最大连击 ${state.maxCombo}`;
  document.getElementById('resPerfect').textContent = state.perfect;
  document.getElementById('resGood').textContent = state.good;
  document.getElementById('resMiss').textContent = state.miss;
  document.getElementById('resRoll').textContent = state.rollHits;

  const badge = document.getElementById('resClearBadge');
  if (fullCombo) {
    badge.textContent = '👑 FULL COMBO 全连冠绝祭典!';
    badge.style.color = '#fde047';
    badge.style.borderColor = '#fde047';
    shell.sfx.fanfare();
  } else if (cleared) {
    badge.textContent = '🎆 祭典演出圆满通关 CLEAR!';
    badge.style.color = '#34f5a8';
    badge.style.borderColor = '#34f5a8';
    shell.sfx.fanfare();
  } else {
    badge.textContent = '🏮 继续磨炼鼓技 · TRY AGAIN';
    badge.style.color = '#fbbf24';
    badge.style.borderColor = '#fbbf24';
    shell.sfx.chime(0);
  }
}

// ============================================================
// Keyboard & Click/Touch Fallback
// ============================================================
window.addEventListener('keydown', (e) => {
  if (e.repeat || shell.calibOpen) return;
  if (state.mode === 'playing') {
    if (e.code === 'KeyF' || e.code === 'KeyJ') {
      e.preventDefault();
      handleStrike('don');
    } else if (e.code === 'KeyD' || e.code === 'KeyK') {
      e.preventDefault();
      handleStrike('ka');
    } else if (e.code === 'Escape') {
      backToMenu();
    }
  } else if (state.mode === 'menu' && (e.code === 'Space' || e.code === 'Enter')) {
    e.preventDefault();
    startSong(state.selectedSongIdx);
  }
});

// Direct click/tap on the bottom Taiko drum hits center (Don) or rim (Ka)!
canvas.addEventListener('pointerdown', (e) => {
  if (state.mode !== 'playing' || shell.calibOpen) return;
  const layout = getLayout();
  const dx = e.clientX - layout.drumX;
  const dy = e.clientY - layout.drumY;
  const dist = Math.hypot(dx, dy);
  if (dist <= layout.drumR * 0.72) {
    handleStrike('don');
  } else if (dist <= layout.drumR * 1.45) {
    handleStrike('ka');
  }
});

function backToMenu() {
  audio.stop();
  state.mode = 'menu';
  playHud.hidden = true;
  resultOverlay.hidden = true;
  startOverlay.hidden = false;
}

document.getElementById('btnStart').addEventListener('click', () => startSong(state.selectedSongIdx));
document.getElementById('btnPlayAgain').addEventListener('click', () => startSong(state.selectedSongIdx));
document.getElementById('btnBackSongs').addEventListener('click', backToMenu);
document.getElementById('btnRetry').addEventListener('click', () => startSong(state.selectedSongIdx));
document.getElementById('btnMenu').addEventListener('click', backToMenu);

const offsets = [0, -25, -50, 25, 50];
let offsetIdx = 0;
btnOffset.addEventListener('click', () => {
  offsetIdx = (offsetIdx + 1) % offsets.length;
  state.offsetMs = offsets[offsetIdx];
  const sign = state.offsetMs > 0 ? '+' : '';
  btnOffset.textContent = `⏱ 延迟 ${sign}${state.offsetMs}ms`;
});

// ============================================================
// Festival Stage Canvas Rendering (60fps HiDPI)
// ============================================================
function drawLantern(x, y, sway, scale = 1, glowColor = '#f43f5e') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(sway);
  ctx.scale(scale, scale);

  // Warm lantern aura
  const grd = ctx.createRadialGradient(0, 26, 4, 0, 26, 52);
  grd.addColorStop(0, 'rgba(255, 220, 140, 0.55)');
  grd.addColorStop(0.5, 'rgba(244, 63, 94, 0.22)');
  grd.addColorStop(1, 'rgba(244, 63, 94, 0)');
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(0, 26, 52, 0, Math.PI * 2);
  ctx.fill();

  // Body
  ctx.fillStyle = glowColor;
  ctx.beginPath();
  ctx.ellipse(0, 26, 17, 23, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 240, 200, 0.45)';
  ctx.lineWidth = 1.2;
  for (let r = -12; r <= 12; r += 8) {
    ctx.beginPath();
    ctx.ellipse(0, 26 + r * 0.4, 16, 4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Caps
  ctx.fillStyle = '#1e1b2e';
  ctx.fillRect(-9, 2, 18, 5);
  ctx.fillRect(-8, 46, 16, 5);
  // Kanji dot highlight
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 14px serif';
  ctx.textAlign = 'center';
  ctx.fillText('祭', 0, 31);

  ctx.restore();
}

function drawMatsuriDancer(cx, baseY, beatPhase, fever, combo) {
  ctx.save();
  const bounce = Math.abs(Math.sin(beatPhase * Math.PI)) * (fever ? 24 : 14);
  const sway = Math.sin(beatPhase * Math.PI) * (fever ? 0.22 : 0.12);
  ctx.translate(cx, baseY - bounce);
  ctx.rotate(sway);

  // Fever radiant halo behind dancer
  if (fever || combo >= 20) {
    const auraR = fever ? 88 : 62;
    const g = ctx.createRadialGradient(0, -40, 8, 0, -40, auraR);
    g.addColorStop(0, fever ? 'rgba(253, 224, 71, 0.65)' : 'rgba(244, 63, 94, 0.35)');
    g.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -40, auraR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stylized Matsuri festival dancer silhouette with happi coat & uchiwa fan
  ctx.fillStyle = fever ? '#fef08a' : '#1b0f22';
  ctx.strokeStyle = fever ? '#f43f5e' : '#fb7185';
  ctx.lineWidth = 2.5;

  // Legs
  const stepA = Math.sin(beatPhase * Math.PI * 2) * 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, -16);
  ctx.lineTo(-16 + stepA, 4);
  ctx.moveTo(10, -16);
  ctx.lineTo(16 - stepA, 4);
  ctx.stroke();

  // Happi coat torso
  ctx.beginPath();
  ctx.moveTo(-18, -14);
  ctx.lineTo(-13, -52);
  ctx.lineTo(13, -52);
  ctx.lineTo(18, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Head + Hachimaki headband
  ctx.beginPath();
  ctx.arc(0, -66, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#f43f5e';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-13, -70);
  ctx.lineTo(13, -70);
  ctx.stroke();
  // Headband fluttering tails
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(12, -70);
  ctx.quadraticCurveTo(24, -74 + Math.sin(beatPhase * 8) * 6, 30, -64 + Math.cos(beatPhase * 8) * 5);
  ctx.stroke();

  // Raised dancing arms waving fans / bachi
  const armWave = Math.sin(beatPhase * Math.PI * 2) * 14;
  ctx.strokeStyle = fever ? '#fef08a' : '#fda4af';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-13, -48);
  ctx.lineTo(-34, -64 + armWave);
  ctx.moveTo(13, -48);
  ctx.lineTo(34, -64 - armWave);
  ctx.stroke();

  // Left glowing Uchiwa fan
  ctx.save();
  ctx.translate(-38, -72 + armWave);
  ctx.rotate(-0.4 + Math.sin(beatPhase * Math.PI * 2) * 0.35);
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Right glowing Bachi / Fan
  ctx.save();
  ctx.translate(38, -72 - armWave);
  ctx.rotate(0.4 - Math.sin(beatPhase * Math.PI * 2) * 0.35);
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawNoteCircle(x, y, radius, isDon, isBig, combo) {
  ctx.save();
  const baseColor = isDon ? '#f43f5e' : '#0ea5e9';
  const hiColor = isDon ? '#fda4af' : '#7dd3fc';

  // Glow
  ctx.shadowColor = baseColor;
  ctx.shadowBlur = isBig ? 22 : 12;

  // Outer cream rim
  ctx.fillStyle = '#fff7ed';
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;

  // Dark outline
  ctx.strokeStyle = '#1f1020';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Inner vivid face
  const grad = ctx.createRadialGradient(x - radius * 0.25, y - radius * 0.25, 2, x, y, radius * 0.85);
  grad.addColorStop(0, hiColor);
  grad.addColorStop(0.55, baseColor);
  grad.addColorStop(1, isDon ? '#be123c' : '#0369a1');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.83, 0, Math.PI * 2);
  ctx.fill();

  // Cute Taiko face expressions!
  ctx.fillStyle = '#1c0d16';
  const eyeY = y - radius * 0.1;
  const eyeOff = radius * 0.28;
  if (combo >= 25) {
    // Happy ^ ^ eyes
    ctx.strokeStyle = '#1c0d16';
    ctx.lineWidth = Math.max(2, radius * 0.08);
    ctx.beginPath();
    ctx.arc(x - eyeOff, eyeY + 2, radius * 0.13, Math.PI, 0);
    ctx.moveTo(x + eyeOff - radius * 0.13, eyeY + 2);
    ctx.arc(x + eyeOff, eyeY + 2, radius * 0.13, Math.PI, 0);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(x - eyeOff, eyeY, radius * 0.11, 0, Math.PI * 2);
    ctx.arc(x + eyeOff, eyeY, radius * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }
  // Mouth
  ctx.beginPath();
  ctx.arc(x, y + radius * 0.18, radius * 0.16, 0, Math.PI);
  ctx.fill();

  // Label below note
  ctx.font = `900 ${isBig ? 14 : 12}px -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7ed';
  ctx.fillText(isDon ? (isBig ? '大咚' : '咚') : (isBig ? '大咔' : '咔'), x, y + radius + 16);

  ctx.restore();
}

function drawInteractiveTaikoDrum(cx, cy, r) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(state.drumScale, state.drumScale);

  // Outer wooden rim (Ka zone)
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = state.drumKaFlash > 0.05
    ? `rgba(56, 189, 248, ${0.4 + state.drumKaFlash * 0.6})`
    : '#5b2c1e';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = state.drumKaFlash > 0.05 ? '#7dd3fc' : '#f59e0b';
  ctx.stroke();

  // Rim studs
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * 2 * i) / 12;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * (r * 0.88), Math.sin(a) * (r * 0.88), 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drum skin center (Don zone)
  const innerR = r * 0.74;
  const skinGrad = ctx.createRadialGradient(-innerR * 0.2, -innerR * 0.2, 4, 0, 0, innerR);
  if (state.drumDonFlash > 0.05) {
    skinGrad.addColorStop(0, '#fff1f2');
    skinGrad.addColorStop(0.5, `rgba(244, 63, 94, ${0.55 + state.drumDonFlash * 0.45})`);
    skinGrad.addColorStop(1, '#e11d48');
  } else {
    skinGrad.addColorStop(0, '#fffbeb');
    skinGrad.addColorStop(0.8, '#f5deb3');
    skinGrad.addColorStop(1, '#d9b98b');
  }
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.fillStyle = skinGrad;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#92400e';
  ctx.stroke();

  // Real Taiko drum crest accent + center key labels
  const drewCrest = ART.draw(ctx, 'drum', 0, -r * 0.34, r * 0.42, r * 0.42, { alpha: 0.92 });
  ctx.fillStyle = state.drumDonFlash > 0.05 ? '#fff' : 'rgba(180, 40, 60, 0.85)';
  ctx.font = `900 ${Math.round(r * 0.25)}px -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('咚 DON', 0, drewCrest ? r * 0.06 : -4);
  ctx.font = `700 ${Math.round(r * 0.13)}px -apple-system, sans-serif`;
  ctx.fillStyle = state.drumDonFlash > 0.05 ? '#ffe4e6' : 'rgba(120, 53, 15, 0.8)';
  ctx.fillText('F / J · 正面敲', 0, r * 0.31);

  // Ka labels on left/right rim
  ctx.fillStyle = '#bae6fd';
  ctx.font = '800 12px -apple-system, sans-serif';
  ctx.fillText('咔 D', -r * 0.86, 0);
  ctx.fillText('K 咔', r * 0.86, 0);

  // Animated Bachi Drumsticks striking the drum!
  const drawBachi = (side, anim) => {
    ctx.save();
    ctx.translate(side * r * 1.12, r * 0.35);
    const angle = side * (-0.45 + anim * 0.58);
    ctx.rotate(angle);
    ctx.fillStyle = '#fde68a';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-7, -r * 0.95, 14, r * 1.1, 6);
    ctx.fill();
    ctx.stroke();
    // Red grip wrap
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(-7, -r * 0.18, 14, r * 0.28);
    ctx.restore();
  };
  drawBachi(-1, state.leftBachiAnim);
  drawBachi(1, state.rightBachiAnim);

  ctx.restore();
}

let lastFrameTime = performance.now();

function loop(nowMs) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (nowMs - lastFrameTime) / 1000);
  lastFrameTime = nowMs;

  syncMute();

  // Pump audio lookahead scheduler
  let songTime = 0;
  let beatPhase = nowMs / 500;
  if (state.mode === 'playing' && state.song) {
    audio.pump();
    songTime = audio.getSongTime() + state.offsetMs / 1000;
    const secPerBeat = 60 / state.song.bpm;
    beatPhase = Math.max(0, songTime / secPerBeat);

    // Check missed notes past window
    for (const n of state.notes) {
      if (n.judged || n.type === 'roll') continue;
      if (songTime - n.time > WIN_MISS) {
        n.judged = true;
        n.hit = false;
        state.miss++;
        state.combo = 0;
        addSoul(-4.2);
        triggerJudge('不可 MISS', '', '#f87171');
        updateHudDom();
      }
    }

    // End song cleanly
    if (songTime > state.song.durationSec + 0.6) {
      finishSong();
    }
  }

  // Update IMU tilt gauge DOM
  if (state.mode === 'playing') {
    const clampedRoll = Math.max(-1, Math.min(1, state.liveRoll));
    tiltNeedle.style.left = `${(50 + clampedRoll * 46).toFixed(1)}%`;
    const inKa = Math.abs(clampedRoll) >= 0.35;
    imuZoneTag.textContent = inKa ? '咔 边缘' : '咚 中心';
    imuZoneTag.className = inKa ? 'zone-ka' : 'zone-don';
    imuPeakDps.textContent = String(Math.round(strikeDetector.recentPeakDisplay));
  }

  // Decay animations
  state.drumDonFlash = Math.max(0, state.drumDonFlash - dt * 5.2);
  state.drumKaFlash = Math.max(0, state.drumKaFlash - dt * 5.2);
  state.drumScale += (1 - state.drumScale) * Math.min(1, dt * 16);
  state.leftBachiAnim = Math.max(0, state.leftBachiAnim - dt * 7.5);
  state.rightBachiAnim = Math.max(0, state.rightBachiAnim - dt * 7.5);
  state.screenShake = Math.max(0, state.screenShake - dt * 28);
  state.judgeAlpha = Math.max(0, state.judgeAlpha - dt * 1.9);
  state.judgeScale += (1 - state.judgeScale) * Math.min(1, dt * 15);
  state.comboBannerAlpha = Math.max(0, state.comboBannerAlpha - dt * 0.9);
  state.activeRollAlpha = Math.max(0, state.activeRollAlpha - dt * 1.5);

  const layout = getLayout();
  const { w, h, laneY, laneH, hitX, laneRight, pxPerSec, drumX, drumY, drumR } = layout;

  ctx.save();
  if (state.screenShake > 0.2) {
    ctx.translate(
      (Math.random() - 0.5) * state.screenShake,
      (Math.random() - 0.5) * state.screenShake
    );
  }

  // 1. Matsuri Night Festival Backdrop (procedural fallback while loading)
  if (!ART.drawBackdrop(ctx, 'bg', w, h, { tint: 'rgba(12, 8, 18, 0.58)' })) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    if (state.fever) {
      bg.addColorStop(0, '#3b0a24');
      bg.addColorStop(0.45, '#59112e');
      bg.addColorStop(1, '#1a0918');
    } else {
      bg.addColorStop(0, '#130b24');
      bg.addColorStop(0.5, '#2a1026');
      bg.addColorStop(1, '#120816');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  } else if (state.fever) {
    ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
    ctx.fillRect(0, 0, w, h);
  }

  // Rotating festival sunburst rays behind stage (intense in Fever!)
  ctx.save();
  ctx.translate(w * 0.5, laneY - laneH * 0.7);
  ctx.rotate(nowMs * (state.fever ? 0.00055 : 0.00018));
  const rayCount = 16;
  for (let i = 0; i < rayCount; i++) {
    ctx.rotate((Math.PI * 2) / rayCount);
    ctx.fillStyle = state.fever ? 'rgba(251, 191, 36, 0.11)' : 'rgba(244, 63, 94, 0.05)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-42, -Math.max(w, h));
    ctx.lineTo(42, -Math.max(w, h));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Falling sakura petals / embers
  for (const p of state.petals) {
    p.x += p.vx * dt * (state.fever ? 2.0 : 1.0);
    p.y += p.vy * dt * (state.fever ? 1.8 : 1.0);
    p.rot += p.vrot * dt;
    if (p.x < -0.05) p.x = 1.05;
    if (p.y > 1.05) { p.y = -0.05; p.x = Math.random(); }
    ctx.save();
    ctx.translate(p.x * w, p.y * h);
    ctx.rotate(p.rot);
    ctx.fillStyle = state.fever ? 'rgba(253, 224, 71, 0.55)' : 'rgba(251, 113, 133, 0.38)';
    ctx.beginPath();
    ctx.ellipse(0, 0, p.size, p.size * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Hanging lantern rope & swaying lanterns across top
  const ropeY = 66;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, ropeY);
  ctx.quadraticCurveTo(w * 0.5, ropeY + 30, w, ropeY);
  ctx.stroke();

  const lanternCount = Math.max(5, Math.floor(w / 180));
  for (let i = 0; i < lanternCount; i++) {
    const t = (i + 0.5) / lanternCount;
    const lx = t * w;
    const ly = ropeY + Math.sin(t * Math.PI) * 18;
    const sway = Math.sin(beatPhase * Math.PI + i * 0.9) * 0.14;
    const col = i % 2 === 0 ? '#e11d48' : '#ea580c';
    drawLantern(lx, ly, sway, 0.85, col);
  }

  // Matsuri wooden platform & Animated Dancer Silhouette above note lane
  const stageY = laneY - laneH * 0.62;
  drawMatsuriDancer(w * 0.5, stageY - 8, beatPhase, state.fever, state.combo);

  // 2. Taiko Note Conveyor Highway
  const trackTop = laneY - laneH * 0.5;
  ctx.fillStyle = 'rgba(18, 12, 24, 0.88)';
  ctx.fillRect(0, trackTop, w, laneH);

  // Lacquer red & gold trim borders
  ctx.fillStyle = state.fever ? '#fbbf24' : '#e11d48';
  ctx.fillRect(0, trackTop - 5, w, 5);
  ctx.fillRect(0, trackTop + laneH, w, 5);
  ctx.fillStyle = 'rgba(255, 247, 237, 0.3)';
  ctx.fillRect(0, trackTop + 2, w, 2);
  ctx.fillRect(0, trackTop + laneH - 4, w, 2);

  // Left lane mini Taiko drum indicator (real 3D drum icon with procedural fallback)
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fillRect(0, trackTop, hitX - 48, laneH);
  const miniX = Math.max(54, hitX - 96);
  const miniPulse = 1 + Math.max(state.drumDonFlash, state.drumKaFlash) * 0.16;
  if (state.drumDonFlash > 0.05 || state.drumKaFlash > 0.05) {
    ART.draw(ctx, 'flare', miniX, laneY, laneH * 1.05 * miniPulse, laneH * 1.05 * miniPulse, {
      alpha: Math.max(state.drumDonFlash, state.drumKaFlash) * 0.72,
      additive: true,
    });
  }
  if (!ART.draw(ctx, 'drum', miniX, laneY, laneH * 0.76 * miniPulse, laneH * 0.76 * miniPulse)) {
    ctx.beginPath();
    ctx.arc(miniX, laneY, laneH * 0.38, 0, Math.PI * 2);
    ctx.fillStyle = state.drumKaFlash > 0.05 ? '#38bdf8' : '#7c2d12';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(miniX, laneY, laneH * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = state.drumDonFlash > 0.05 ? '#f43f5e' : '#fef3c7';
    ctx.fill();
  }
  ctx.restore();

  // Scrolling beat & measure grid lines
  if (state.mode === 'playing' && state.song) {
    const secPerBeat = 60 / state.song.bpm;
    const minBeat = Math.floor((songTime - 0.3) / secPerBeat);
    const maxBeat = Math.ceil((songTime + SCROLL_TIME + 0.3) / secPerBeat);
    for (let b = minBeat; b <= maxBeat; b++) {
      if (b < 0) continue;
      const x = hitX + (b * secPerBeat - songTime) * pxPerSec;
      if (x < hitX - 40 || x > laneRight + 40) continue;
      const isBar = b % 4 === 0;
      ctx.strokeStyle = isBar ? 'rgba(253, 224, 71, 0.36)' : 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = isBar ? 2.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x, trackTop + 4);
      ctx.lineTo(x, trackTop + laneH - 4);
      ctx.stroke();
    }
  }

  // Target Judgment Circle (pulses subtly to the beat)
  const beatPulse = 1 + Math.pow(Math.max(0, Math.cos(beatPhase * Math.PI * 2)), 6) * 0.09;
  const targetR = laneH * 0.33;
  ctx.save();
  ctx.beginPath();
  ctx.arc(hitX, laneY, targetR * beatPulse, 0, Math.PI * 2);
  ctx.fillStyle = state.drumDonFlash > 0.08
    ? `rgba(244, 63, 94, ${0.25 + state.drumDonFlash * 0.45})`
    : state.drumKaFlash > 0.08
      ? `rgba(56, 189, 248, ${0.25 + state.drumKaFlash * 0.45})`
      : 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = state.fever ? '#fde047' : 'rgba(255, 247, 237, 0.82)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(hitX, laneY, targetR * 0.72, 0, Math.PI * 2);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.stroke();
  ctx.restore();

  // 3. Draw Incoming Notes (right-to-left so earlier notes render on top!)
  if (state.mode === 'playing') {
    for (let i = state.notes.length - 1; i >= 0; i--) {
      const n = state.notes[i];
      if (n.type === 'roll') {
        const xStart = hitX + (n.time - songTime) * pxPerSec;
        const xEnd = hitX + (n.endTime - songTime) * pxPerSec;
        if (xEnd < hitX - 60 || xStart > w + 60) continue;

        const r = laneH * 0.28;
        ctx.save();
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 18;
        const rollGrad = ctx.createLinearGradient(0, laneY - r, 0, laneY + r);
        rollGrad.addColorStop(0, '#fef08a');
        rollGrad.addColorStop(0.5, '#f59e0b');
        rollGrad.addColorStop(1, '#b45309');
        ctx.fillStyle = rollGrad;
        ctx.strokeStyle = '#fffbeb';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(xStart - r, laneY - r, Math.max(r * 2, xEnd - xStart + r * 2), r * 2, r);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Head face & text
        ctx.fillStyle = '#451a03';
        ctx.font = '900 14px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('⚡ 连打 DRUMROLL! ⚡', (xStart + xEnd) * 0.5, laneY);
        ctx.restore();
        continue;
      }

      if (n.judged) continue;
      const x = hitX + (n.time - songTime) * pxPerSec;
      if (x < hitX - 80 || x > w + 60) continue;

      const isDon = n.type === 'don' || n.type === 'big_don';
      const isBig = n.type === 'big_don' || n.type === 'big_ka';
      const r = isBig ? laneH * 0.36 : laneH * 0.27;
      drawNoteCircle(x, laneY, r, isDon, isBig, state.combo);
    }
  }

  // 4. Flying Hit Notes arcing into Soul Gauge
  for (let i = state.flyingNotes.length - 1; i >= 0; i--) {
    const f = state.flyingNotes[i];
    f.t += dt / f.dur;
    if (f.t >= 1) {
      state.flyingNotes.splice(i, 1);
      continue;
    }
    const u = 1 - f.t;
    const x = u * u * f.x0 + 2 * u * f.t * f.cx + f.t * f.t * f.x1;
    const y = u * u * f.y0 + 2 * u * f.t * f.cy + f.t * f.t * f.y1;
    ctx.save();
    ctx.globalAlpha = 1 - f.t * 0.4;
    ctx.fillStyle = f.color;
    ctx.shadowColor = f.color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(x, y, 16 * (1 - f.t * 0.35), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 5. Festive Additive Hit Bursts & Particle Textures
  for (let i = state.hitBursts.length - 1; i >= 0; i--) {
    const bu = state.hitBursts[i];
    bu.life -= dt;
    if (bu.life <= 0) {
      state.hitBursts.splice(i, 1);
      continue;
    }
    const a = Math.max(0, bu.life / bu.maxLife);
    const expand = 1 + (1 - a) * 0.85;
    const baseSz = laneH * 1.45 * bu.scale * expand;
    ART.draw(ctx, 'flare', bu.x, bu.y, baseSz, baseSz, { alpha: a * 0.85, additive: true });
    ART.draw(ctx, 'spark', bu.x, bu.y, baseSz * 1.1, baseSz * 1.1, {
      rot: bu.rot + (1 - a) * 1.4,
      alpha: a * 0.92,
      additive: true,
    });
    if (bu.kind === 'perfect' || bu.kind === 'roll') {
      ART.draw(ctx, 'star', bu.x, bu.y, baseSz * 0.95, baseSz * 0.95, {
        rot: -bu.rot - (1 - a) * 2.2,
        alpha: a * 0.95,
        additive: true,
      });
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 420 * dt;
    p.rot = (p.rot || 0) + (p.vrot || 0) * dt;
    const a = Math.max(0, p.life / p.maxLife);
    const sz = p.size * 7.2;
    if (!ART.draw(ctx, p.tex || 'spark', p.x, p.y, sz, sz, { rot: p.rot, alpha: a, additive: true })) {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 6. Floating Judgment & Drumroll Popups
  if (state.judgeAlpha > 0.02) {
    ctx.save();
    ctx.translate(hitX, laneY - laneH * 0.68 - (1 - state.judgeAlpha) * 18);
    ctx.scale(state.judgeScale, state.judgeScale);
    ctx.globalAlpha = Math.min(1, state.judgeAlpha);
    ctx.font = '900 28px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#1c0a14';
    ctx.lineWidth = 5;
    ctx.strokeText(state.judgeText, 0, 0);
    ctx.fillStyle = state.judgeColor;
    ctx.fillText(state.judgeText, 0, 0);
    if (state.judgeSub) {
      ctx.font = '700 13px -apple-system, sans-serif';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(state.judgeSub, 0, 20);
    }
    ctx.restore();
  }

  if (state.activeRollAlpha > 0.02) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.activeRollAlpha);
    ctx.font = '900 32px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 5;
    const txt = `连打 ×${state.activeRollHits}!`;
    ctx.strokeText(txt, hitX + 120, laneY - laneH * 0.72);
    ctx.fillText(txt, hitX + 120, laneY - laneH * 0.72);
    ctx.restore();
  }

  if (state.comboBannerAlpha > 0.02) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.comboBannerAlpha);
    ctx.font = '900 34px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fef08a';
    ctx.shadowColor = '#f43f5e';
    ctx.shadowBlur = 18;
    ctx.fillText(state.comboBanner, w * 0.5, laneY - laneH * 1.15);
    ctx.restore();
  }

  // 7. Interactive Bottom Taiko Drum + Bachi
  drawInteractiveTaikoDrum(drumX, drumY, drumR);

  // Song progress bar subtly beneath track
  if (state.mode === 'playing' && state.song) {
    const pct = Math.max(0, Math.min(1, songTime / state.song.durationSec));
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, trackTop + laneH + 7, w, 4);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(0, trackTop + laneH + 7, w * pct, 4);
  }

  ctx.restore();
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
renderSongList();
requestAnimationFrame(loop);
