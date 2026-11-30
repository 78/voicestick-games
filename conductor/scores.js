// Maestro Conductor — 3 Classical-Inspired Multi-Voice Beat-Indexed Scores & Live Variable-BPM Symphony Engine
// Because every orchestral event is indexed in beats (not fixed seconds), live conducting BPM
// smoothly stretches or compresses the entire orchestra in real time on AudioContext.currentTime!

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

export const DYNAMIC_LEVELS = [
  { key: 'pp', level: 0.18, label: 'pp 极弱' },
  { key: 'p',  level: 0.34, label: 'p 柔弱' },
  { key: 'mp', level: 0.50, label: 'mp 中弱' },
  { key: 'mf', level: 0.66, label: 'mf 中强' },
  { key: 'f',  level: 0.83, label: 'f 宏亮' },
  { key: 'ff', level: 0.96, label: 'ff 辉煌全奏' },
];

export function expressionToDynamic(expr) {
  let best = DYNAMIC_LEVELS[0];
  let bestD = Infinity;
  for (const d of DYNAMIC_LEVELS) {
    const dist = Math.abs(expr - d.level);
    if (dist < bestD) { bestD = dist; best = d; }
  }
  return best;
}

export function bpmToItalianTempo(bpm) {
  if (bpm < 76) return 'Adagio';
  if (bpm < 94) return 'Andante';
  if (bpm < 114) return 'Moderato';
  if (bpm < 134) return 'Allegro';
  if (bpm < 152) return 'Vivace';
  return 'Presto';
}

// ============================================================
// Piece 1: Vienna Waltz (3/4 · D Major · Strauss-inspired)
// ============================================================
function createViennaWaltz() {
  const events = [];
  const phrases = [
    { startBeat: 0,  endBeat: 24, label: '优雅起舞 · Grazioso',    targetDyn: 'p',  targetLevel: 0.34 },
    { startBeat: 24, endBeat: 48, label: '弦乐华尔兹 · Cantabile', targetDyn: 'mf', targetLevel: 0.65 },
    { startBeat: 48, endBeat: 72, label: '木管回旋 · Scherzando',  targetDyn: 'mp', targetLevel: 0.48 },
    { startBeat: 72, endBeat: 96, label: '金色大厅终章 · Grandioso', targetDyn: 'ff', targetLevel: 0.94 },
  ];

  // D major chords per 4 bars: D - A7 - A7 - D | G - D - A7 - D
  const prog = [
    { bass: 50, chord: [62, 66, 69] }, // D
    { bass: 50, chord: [62, 66, 69] }, // D
    { bass: 45, chord: [61, 64, 69] }, // A
    { bass: 45, chord: [61, 64, 67] }, // A7
    { bass: 43, chord: [59, 62, 67] }, // G
    { bass: 50, chord: [62, 66, 69] }, // D
    { bass: 45, chord: [61, 64, 69] }, // A
    { bass: 50, chord: [62, 66, 69] }, // D
  ];

  // Soaring Strauss-style 8-bar melody (in 3/4 beats)
  const melA = [
    [0, 62, 1], [1, 66, 1], [2, 69, 1],
    [3, 74, 2], [5, 74, 1],
    [6, 73, 1], [7, 76, 1], [8, 73, 1],
    [9, 69, 2], [11, 69, 1],
    [12, 71, 1], [13, 74, 1], [14, 79, 1],
    [15, 78, 2], [17, 74, 1],
    [18, 76, 1], [19, 73, 1], [20, 69, 1],
    [21, 74, 2.8],
  ];

  const melB = [
    [0, 78, 1.5], [1.5, 79, 0.5], [2, 81, 1],
    [3, 78, 2], [5, 74, 1],
    [6, 76, 1.5], [7.5, 78, 0.5], [8, 76, 1],
    [9, 73, 2], [11, 69, 1],
    [12, 71, 1], [13, 74, 1], [14, 79, 1],
    [15, 81, 1.5], [16.5, 79, 0.5], [17, 78, 1],
    [18, 76, 1], [19, 74, 1], [20, 73, 1],
    [21, 74, 2.8],
  ];

  const totalBars = 32; // 96 beats
  for (let bar = 0; bar < totalBars; bar++) {
    const b0 = bar * 3;
    const ch = prog[bar % 8];
    const grand = bar >= 24;
    const mid = bar >= 8 && bar < 16;

    // Classic Waltz "Oom - Pah - Pah" accompaniment
    events.push({ beat: b0, durBeats: 0.9, voice: 'strings', midi: ch.bass, vel: 0.65 });
    if (grand || bar % 4 === 0) {
      events.push({ beat: b0, durBeats: 0.9, voice: 'timpani', midi: ch.bass - 12, vel: grand ? 0.85 : 0.45 });
    }
    for (const note of ch.chord) {
      events.push({ beat: b0 + 1, durBeats: 0.55, voice: 'strings', midi: note, vel: 0.34 });
      events.push({ beat: b0 + 2, durBeats: 0.55, voice: 'strings', midi: note, vel: 0.30 });
    }

    // Warm French horn sustain on phrasing bars
    if (mid || grand) {
      events.push({ beat: b0, durBeats: 2.6, voice: 'brass', midi: ch.chord[0] - 12, vel: grand ? 0.55 : 0.35 });
      if (grand) {
        events.push({ beat: b0, durBeats: 2.6, voice: 'brass', midi: ch.chord[2] - 12, vel: 0.48 });
      }
    }
  }

  // Layer melodies across the 4 x 8-bar sections
  for (let sec = 0; sec < 4; sec++) {
    const off = sec * 24;
    const mel = sec === 2 ? melB : melA;
    for (const [b, midi, dur] of mel) {
      if (sec === 0) {
        events.push({ beat: off + b, durBeats: dur, voice: 'strings', midi, vel: 0.68 });
      } else if (sec === 1) {
        events.push({ beat: off + b, durBeats: dur, voice: 'strings', midi, vel: 0.78 });
        events.push({ beat: off + b, durBeats: dur, voice: 'woodwinds', midi: midi + 12, vel: 0.45 });
      } else if (sec === 2) {
        events.push({ beat: off + b, durBeats: dur, voice: 'woodwinds', midi, vel: 0.72 });
        events.push({ beat: off + b, durBeats: dur, voice: 'strings', midi: midi - 12, vel: 0.42 });
      } else {
        // Grand Finale Tutti!
        events.push({ beat: off + b, durBeats: dur, voice: 'strings', midi: midi + 12, vel: 0.84 });
        events.push({ beat: off + b, durBeats: dur, voice: 'brass', midi, vel: 0.72 });
        events.push({ beat: off + b, durBeats: dur, voice: 'woodwinds', midi: midi + 12, vel: 0.52 });
      }
    }
  }
  events.sort((a, b) => a.beat - b.beat);

  return {
    id: 'vienna-waltz',
    title: '维也纳圆舞曲 · Vienna Waltz',
    subtitle: '3/4 三角指挥轨 · 优雅流淌的弦乐华尔兹与辉煌终章',
    timeSig: 3,
    targetBpm: 116,
    totalBeats: 96,
    phrases,
    events,
  };
}

// ============================================================
// Piece 2: Royal March (4/4 · C Major · Ceremonial Brass)
// ============================================================
function createRoyalMarch() {
  const events = [];
  const phrases = [
    { startBeat: 0,  endBeat: 32, label: '皇家仪仗 · Maestoso',     targetDyn: 'f',  targetLevel: 0.80 },
    { startBeat: 32, endBeat: 64, label: '木管抒情中段 · Cantabile', targetDyn: 'mp', targetLevel: 0.48 },
    { startBeat: 64, endBeat: 96, label: '凯旋加冕全奏 · Trionfale', targetDyn: 'ff', targetLevel: 0.95 },
  ];

  // C - G - Am - F - C - F - G - C
  const chords = [
    { bass: 48, triad: [60, 64, 67] },
    { bass: 43, triad: [59, 62, 67] },
    { bass: 45, triad: [60, 64, 69] },
    { bass: 41, triad: [60, 65, 69] },
    { bass: 48, triad: [60, 64, 67] },
    { bass: 41, triad: [60, 65, 69] },
    { bass: 43, triad: [59, 62, 67] },
    { bass: 48, triad: [60, 64, 67] },
  ];

  const marchMel = [
    [0, 67, 1], [1, 72, 1.5], [2.5, 74, 0.5], [3, 76, 1],
    [4, 74, 1.5], [5.5, 72, 0.5], [6, 71, 2],
    [8, 69, 1], [9, 72, 1.5], [10.5, 71, 0.5], [11, 69, 1],
    [12, 67, 1.5], [13.5, 65, 0.5], [14, 64, 2],
    [16, 67, 1], [17, 72, 1], [18, 76, 1], [19, 79, 1],
    [20, 77, 1.5], [21.5, 76, 0.5], [22, 74, 2],
    [24, 74, 1], [25, 76, 1], [26, 74, 1], [27, 71, 1],
    [28, 72, 3.6],
  ];

  const trioMel = [
    [0, 76, 2], [2, 74, 1], [3, 72, 1],
    [4, 71, 2], [6, 67, 2],
    [8, 69, 1.5], [9.5, 71, 0.5], [10, 72, 1], [11, 76, 1],
    [12, 74, 3], [15, 72, 1],
    [16, 76, 2], [18, 79, 1], [19, 76, 1],
    [20, 77, 2], [22, 74, 2],
    [24, 72, 1], [25, 74, 1], [26, 76, 1], [27, 74, 1],
    [28, 72, 3.6],
  ];

  const totalBars = 24; // 96 beats
  for (let bar = 0; bar < totalBars; bar++) {
    const b0 = bar * 4;
    const ch = chords[bar % 8];
    const isTrio = bar >= 8 && bar < 16;
    const isFinale = bar >= 16;

    // March pulse
    for (let beat = 0; beat < 4; beat++) {
      const strong = beat === 0 || beat === 2;
      if (strong) {
        events.push({ beat: b0 + beat, durBeats: 0.9, voice: 'strings', midi: ch.bass, vel: isTrio ? 0.45 : 0.72 });
        if (!isTrio || beat === 0) {
          events.push({ beat: b0 + beat, durBeats: 0.85, voice: 'timpani', midi: ch.bass - 12, vel: isFinale ? 0.88 : isTrio ? 0.35 : 0.70 });
        }
      } else {
        for (const n of ch.triad) {
          events.push({ beat: b0 + beat, durBeats: 0.65, voice: 'strings', midi: n, vel: isTrio ? 0.28 : 0.40 });
        }
      }
    }

    if (!isTrio) {
      events.push({ beat: b0, durBeats: 3.5, voice: 'brass', midi: ch.triad[0] - 12, vel: isFinale ? 0.62 : 0.48 });
      events.push({ beat: b0, durBeats: 3.5, voice: 'brass', midi: ch.triad[2] - 12, vel: isFinale ? 0.56 : 0.42 });
    }
  }

  for (let sec = 0; sec < 3; sec++) {
    const off = sec * 32;
    const mel = sec === 1 ? trioMel : marchMel;
    for (const [b, midi, dur] of mel) {
      if (sec === 0) {
        events.push({ beat: off + b, durBeats: dur, voice: 'brass', midi, vel: 0.74 });
        events.push({ beat: off + b, durBeats: dur, voice: 'strings', midi, vel: 0.62 });
      } else if (sec === 1) {
        events.push({ beat: off + b, durBeats: dur, voice: 'woodwinds', midi, vel: 0.75 });
        events.push({ beat: off + b, durBeats: dur, voice: 'strings', midi: midi - 12, vel: 0.40 });
      } else {
        events.push({ beat: off + b, durBeats: dur, voice: 'brass', midi, vel: 0.86 });
        events.push({ beat: off + b, durBeats: dur, voice: 'strings', midi: midi + 12, vel: 0.78 });
        events.push({ beat: off + b, durBeats: dur, voice: 'woodwinds', midi: midi + 12, vel: 0.56 });
      }
    }
  }
  events.sort((a, b) => a.beat - b.beat);

  return {
    id: 'royal-march',
    title: '皇家进行曲 · Royal March',
    subtitle: '4/4 十字指挥轨 · 庄严铜管号角、定音鼓与抒情木管',
    timeSig: 4,
    targetBpm: 108,
    totalBeats: 96,
    phrases,
    events,
  };
}

// ============================================================
// Piece 3: Storm Finale (4/4 Allegro · D Minor -> D Major)
// ============================================================
function createStormFinale() {
  const events = [];
  const phrases = [
    { startBeat: 0,  endBeat: 32, label: '暴风前奏 · Allegro Furioso', targetDyn: 'f',  targetLevel: 0.82 },
    { startBeat: 32, endBeat: 56, label: '风暴眼静谧 · Subito pp',     targetDyn: 'pp', targetLevel: 0.22 },
    { startBeat: 56, endBeat: 64, label: '雷霆渐强 · Molto Cresc.',    targetDyn: 'mf', targetLevel: 0.64 },
    { startBeat: 64, endBeat: 96, label: '破晓凯旋终曲 · Finale ff',   targetDyn: 'ff', targetLevel: 0.96 },
  ];

  // Dramatic D minor -> Bb -> Gm -> A7 (bars 0..15), then triumphant D Major (bars 16..23)
  const minorProg = [
    { bass: 50, notes: [62, 65, 69] }, // Dm
    { bass: 46, notes: [62, 65, 70] }, // Bb
    { bass: 43, notes: [62, 67, 70] }, // Gm
    { bass: 45, notes: [61, 64, 69] }, // A
  ];
  const majorProg = [
    { bass: 50, notes: [62, 66, 69] }, // D
    { bass: 43, notes: [62, 67, 71] }, // G
    { bass: 45, notes: [61, 64, 69] }, // A
    { bass: 50, notes: [62, 66, 69] }, // D
  ];

  const stormMel = [
    [0, 74, 0.5], [0.5, 76, 0.5], [1, 77, 1], [2, 81, 1], [3, 77, 1],
    [4, 79, 0.5], [4.5, 77, 0.5], [5, 76, 1], [6, 74, 2],
    [8, 70, 0.5], [8.5, 72, 0.5], [9, 74, 1], [10, 79, 1], [11, 77, 1],
    [12, 76, 1.5], [13.5, 74, 0.5], [14, 73, 2],
  ];

  const codaMel = [
    [0, 74, 1], [1, 78, 1], [2, 81, 1.5], [3.5, 79, 0.5],
    [4, 78, 1], [5, 74, 1], [6, 79, 2],
    [8, 76, 1], [9, 79, 1], [10, 81, 1], [11, 83, 1],
    [12, 86, 3.6],
  ];

  const totalBars = 24;
  for (let bar = 0; bar < totalBars; bar++) {
    const b0 = bar * 4;
    const isEye = bar >= 8 && bar < 14;
    const isCresc = bar >= 14 && bar < 16;
    const isCoda = bar >= 16;
    const ch = (isCoda ? majorProg : minorProg)[bar % 4];

    // Driving 8th-note trembling strings ostinato (hushed in the Storm Eye!)
    const step = isEye ? 1 : 0.5;
    for (let s = 0; s < 4; s += step) {
      const idx = Math.floor(s * 2) % 3;
      events.push({
        beat: b0 + s,
        durBeats: step * 0.9,
        voice: 'strings',
        midi: ch.notes[idx] - (isEye ? 0 : 12),
        vel: isEye ? 0.30 : isCoda ? 0.55 : 0.48,
      });
    }

    // Bass & Thunderous Timpani
    if (!isEye) {
      events.push({ beat: b0, durBeats: 1.8, voice: 'strings', midi: ch.bass, vel: 0.72 });
      events.push({ beat: b0, durBeats: 0.85, voice: 'timpani', midi: ch.bass - 12, vel: isCoda ? 0.92 : 0.75 });
      if (isCresc || isCoda) {
        events.push({ beat: b0 + 1, durBeats: 0.5, voice: 'timpani', midi: ch.bass - 12, vel: 0.58 });
        events.push({ beat: b0 + 2, durBeats: 0.7, voice: 'timpani', midi: ch.bass - 12, vel: 0.82 });
        events.push({ beat: b0 + 3, durBeats: 0.5, voice: 'timpani', midi: ch.bass - 12, vel: 0.65 });
      }
      events.push({ beat: b0, durBeats: 3.2, voice: 'brass', midi: ch.notes[0] - 12, vel: isCoda ? 0.68 : 0.52 });
    }
  }

  // Section 1: Storm Mel (bars 0..7)
  for (let rep = 0; rep < 2; rep++) {
    const off = rep * 16;
    for (const [b, midi, dur] of stormMel) {
      events.push({ beat: off + b, durBeats: dur, voice: 'strings', midi, vel: 0.78 });
      events.push({ beat: off + b, durBeats: dur, voice: 'woodwinds', midi: midi + (rep === 1 ? 12 : 0), vel: 0.55 });
      if (rep === 1) events.push({ beat: off + b, durBeats: dur, voice: 'brass', midi: midi - 12, vel: 0.64 });
    }
  }
  // Section 2: Storm Eye delicate woodwind solo (bars 8..13)
  for (const [b, midi, dur] of stormMel) {
    events.push({ beat: 32 + b, durBeats: dur, voice: 'woodwinds', midi, vel: 0.52 });
  }
  // Crescendo rising scale into Coda (bars 14..15)
  const rise = [62, 64, 65, 67, 69, 71, 73, 74];
  rise.forEach((m, i) => {
    events.push({ beat: 56 + i, durBeats: 0.9, voice: 'strings', midi: m, vel: 0.45 + i * 0.06 });
    events.push({ beat: 56 + i, durBeats: 0.9, voice: 'brass', midi: m - 12, vel: 0.4 + i * 0.06 });
  });
  // Section 3: Triumphant Major Coda (bars 16..23)
  for (let rep = 0; rep < 2; rep++) {
    const off = 64 + rep * 16;
    for (const [b, midi, dur] of codaMel) {
      events.push({ beat: off + b, durBeats: dur, voice: 'brass', midi: midi - 12, vel: 0.85 });
      events.push({ beat: off + b, durBeats: dur, voice: 'strings', midi, vel: 0.86 });
      events.push({ beat: off + b, durBeats: dur, voice: 'woodwinds', midi, vel: 0.62 });
    }
  }
  events.sort((a, b) => a.beat - b.beat);

  return {
    id: 'storm-finale',
    title: '暴风终曲 · Storm Finale',
    subtitle: '4/4 快板戏剧冲突 · 疾弦狂风、极弱静谧与破晓全奏！',
    timeSig: 4,
    targetBpm: 136,
    totalBeats: 96,
    phrases,
    events,
  };
}

export const SYMPHONY_PIECES = [
  createViennaWaltz(),
  createRoyalMarch(),
  createStormFinale(),
];

/**
 * Real-time Variable-BPM, Live-Expression Multi-Voice WebAudio Symphony Engine.
 */
export class SymphonyEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.exprGain = null;
    this.exprFilter = null;
    this.muted = false;
    this.playing = false;
    this.piece = null;
    this.beatPos = 0;
    this.currentBpm = 112;
    this.expression = 0.62; // 0.15 (pp) .. 1.0 (ff)
    this.nextEventIdx = 0;
    this.lastAudioTime = 0;
    this.sectionEnergy = { strings: 0, woodwinds: 0, brass: 0, timpani: 0 };
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();

      // Master dynamics compressor prevents orchestral tutti clipping
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 14;
      comp.ratio.value = 5;

      // Concert-hall warm expressive tone filter (opens with Dynamics pp -> ff!)
      this.exprFilter = this.ctx.createBiquadFilter();
      this.exprFilter.type = 'lowpass';
      this.exprFilter.frequency.value = 2800;
      this.exprFilter.Q.value = 0.6;

      this.exprGain = this.ctx.createGain();
      this.exprGain.gain.value = 0.65;

      // Subtle Golden Hall stereo-ish ambience (dual short delay reverb tail)
      const dry = this.ctx.createGain();
      dry.gain.value = 0.82;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.24;
      const d1 = this.ctx.createDelay(0.5);
      d1.delayTime.value = 0.082;
      const d2 = this.ctx.createDelay(0.5);
      d2.delayTime.value = 0.145;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.28;
      const damp = this.ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 2100;

      this.exprFilter.connect(this.exprGain);
      this.exprGain.connect(dry);
      this.exprGain.connect(d1);
      d1.connect(damp);
      damp.connect(d2);
      d2.connect(fb);
      fb.connect(d1);
      d1.connect(wet);
      d2.connect(wet);

      dry.connect(comp);
      wet.connect(comp);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.88;
      comp.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.88, this.ctx.currentTime, 0.02);
    }
  }

  start(piece) {
    const ctx = this.ensure();
    this.piece = piece;
    this.beatPos = -0.35; // brief prep breath before downbeat 1
    this.currentBpm = piece.targetBpm;
    this.expression = 0.58;
    this.nextEventIdx = 0;
    this.lastAudioTime = ctx.currentTime;
    this.sectionEnergy = { strings: 0, woodwinds: 0, brass: 0, timpani: 0 };
    this.playing = true;
  }

  stop() {
    this.playing = false;
    this.piece = null;
  }

  /**
   * Advances musical beat clock strictly on AudioContext.currentTime with live BPM & expression.
   */
  step(targetBpm, targetExpression, dtVisual) {
    if (!this.playing || !this.piece || !this.ctx) return;

    const now = this.ctx.currentTime;
    const dtAudio = Math.max(0, Math.min(0.1, now - this.lastAudioTime));
    this.lastAudioTime = now;

    // Smooth responsive orchestra inertia (follows Maestro's rubato naturally)
    this.currentBpm += (targetBpm - this.currentBpm) * Math.min(1, dtAudio * 5.2);
    this.expression += (targetExpression - this.expression) * Math.min(1, dtAudio * 6.5);

    // Expressive volume & timbral brightness (pp = warm & hushed; ff = radiant & brassy!)
    const gainTarget = 0.16 + Math.pow(this.expression, 1.25) * 0.95;
    const cutoffTarget = 650 + Math.pow(this.expression, 1.6) * 7600;
    this.exprGain.gain.setTargetAtTime(gainTarget, now, 0.055);
    this.exprFilter.frequency.setTargetAtTime(cutoffTarget, now, 0.055);

    // Advance beat position using exact AudioContext delta
    const beatsPerSec = this.currentBpm / 60;
    this.beatPos += dtAudio * beatsPerSec;

    // Decay visual section energy
    for (const k of Object.keys(this.sectionEnergy)) {
      this.sectionEnergy[k] = Math.max(0, this.sectionEnergy[k] - dtVisual * 2.4);
    }

    // Tight 0.095s lookahead scheduler for instant BPM flexibility without glitches
    const lookaheadSec = 0.095;
    const beatHorizon = this.beatPos + lookaheadSec * beatsPerSec;
    const events = this.piece.events;
    const secPerBeat = 60 / this.currentBpm;

    while (this.nextEventIdx < events.length) {
      const ev = events[this.nextEventIdx];
      if (ev.beat > beatHorizon) break;
      const offsetSec = (ev.beat - this.beatPos) * secPerBeat;
      const when = Math.max(now, now + offsetSec);
      const durSec = Math.max(0.08, ev.durBeats * secPerBeat * 0.94);
      this._scheduleInstrument(ev, when, durSec);
      this.sectionEnergy[ev.voice] = Math.min(1, Math.max(this.sectionEnergy[ev.voice], ev.vel * (0.55 + this.expression * 0.6)));
      this.nextEventIdx++;
    }
  }

  _scheduleInstrument(ev, t0, dur) {
    const ctx = this.ctx;
    const freq = midiToFreq(ev.midi);
    const vel = ev.vel || 0.5;

    if (ev.voice === 'timpani') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 1.18, t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(38, freq), t0 + 0.09);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vel * 0.44, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(0.65, dur + 0.25));
      osc.connect(g);
      g.connect(this.exprFilter);
      osc.start(t0);
      osc.stop(t0 + Math.min(0.7, dur + 0.3));
      return;
    }

    if (ev.voice === 'strings') {
      // Lush detuned string section pair
      [-4.5, 4.5].forEach((cents) => {
        const osc = ctx.createOscillator();
        const flt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t0);
        osc.detune.setValueAtTime(cents, t0);
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(Math.min(4200, freq * 4.2), t0);
        const atk = Math.min(0.09, dur * 0.32);
        const rel = Math.min(0.18, dur * 0.35);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(vel * 0.11, t0 + atk);
        g.gain.setValueAtTime(vel * 0.095, t0 + Math.max(atk, dur - rel));
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.08);
        osc.connect(flt);
        flt.connect(g);
        g.connect(this.exprFilter);
        osc.start(t0);
        osc.stop(t0 + dur + 0.1);
      });
      return;
    }

    if (ev.voice === 'woodwinds') {
      const osc = ctx.createOscillator();
      const vib = ctx.createOscillator();
      const vibG = ctx.createGain();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      vib.frequency.setValueAtTime(5.4, t0);
      vibG.gain.setValueAtTime(freq * 0.007, t0);
      vib.connect(vibG);
      vibG.connect(osc.frequency);

      const atk = Math.min(0.055, dur * 0.25);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vel * 0.18, t0 + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.05);
      osc.connect(g);
      g.connect(this.exprFilter);
      osc.start(t0);
      vib.start(t0);
      osc.stop(t0 + dur + 0.07);
      vib.stop(t0 + dur + 0.07);
      return;
    }

    // Brass (French horn / Trumpet radiant swell)
    const osc = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t0);
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(freq * 1.6, t0);
    flt.frequency.linearRampToValueAtTime(Math.min(5400, freq * 5.2), t0 + Math.min(0.14, dur * 0.45));
    flt.Q.value = 1.6;
    const atk = Math.min(0.075, dur * 0.25);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vel * 0.17, t0 + atk);
    g.gain.setValueAtTime(vel * 0.14, t0 + Math.max(atk, dur * 0.72));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.08);
    osc.connect(flt);
    flt.connect(g);
    g.connect(this.exprFilter);
    osc.start(t0);
    osc.stop(t0 + dur + 0.1);
  }
}
