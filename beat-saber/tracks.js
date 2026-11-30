// Neon Saber — 3 Original Pumping WebAudio Synthwave Tracks & Synced Directional Cube + Wall Charts
// All audio scheduling is strictly locked to AudioContext.currentTime.

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/**
 * Generates deterministic directional saber cubes & obstacle dodge walls aligned to beats.
 * Cube fields: { id, time, beat, lane (0..3), row (0..1), color ('red'|'blue'), dir ('up'|'down'|'left'|'right'|'any') }
 * Wall fields: { id, startTime, endTime, side ('left'|'right'|'center') }
 */
function buildTrackChart(bpm, totalBars, patternFn, wallSpecs, leadInBeats = 4) {
  const secPerBeat = 60 / bpm;
  const cubes = [];
  const walls = [];
  let cid = 1;
  let wid = 1;

  for (let bar = 0; bar < totalBars; bar++) {
    const b0 = leadInBeats + bar * 4;
    const barCubes = patternFn(bar);
    for (const c of barCubes) {
      const beat = b0 + c.off;
      cubes.push({
        id: cid++,
        beat,
        time: beat * secPerBeat,
        lane: c.lane, // 0, 1 (left) | 2, 3 (right)
        row: c.row ?? 0, // 0 = lower/center, 1 = upper
        color: c.color, // 'red' | 'blue'
        dir: c.dir, // 'up' | 'down' | 'left' | 'right' | 'any'
        sliced: false,
        missed: false,
      });
    }
  }

  for (const w of wallSpecs) {
    const sb = leadInBeats + w.bar * 4 + (w.off || 0);
    const eb = sb + (w.durBeats || 2.5);
    walls.push({
      id: wid++,
      startTime: sb * secPerBeat,
      endTime: eb * secPerBeat,
      side: w.side, // 'left' | 'right'
      hit: false,
      dodged: false,
    });
  }

  cubes.sort((a, b) => a.time - b.time);
  const totalBeats = leadInBeats + totalBars * 4 + 3;
  return {
    cubes,
    walls,
    leadInBeats,
    totalBeats,
    durationSec: totalBeats * secPerBeat,
  };
}

// ============================================================
// Track 1: Neon Highway (118 BPM · Outrun A Minor Synthwave)
// ============================================================
function createNeonHighway() {
  const bpm = 118;
  const secPerBeat = 60 / bpm;
  const leadIn = 4;
  const totalBars = 20;

  const chart = buildTrackChart(
    bpm,
    totalBars,
    (bar) => {
      const out = [];
      // Smooth readable flow: natural down->up alternation & rhythmic left/right swings
      if (bar < 4) {
        out.push({ off: 0, lane: 2, row: 0, color: 'blue', dir: 'down' });
        out.push({ off: 2, lane: 1, row: 0, color: 'red', dir: 'down' });
        if (bar % 2 === 1) out.push({ off: 3, lane: 2, row: 1, color: 'blue', dir: 'up' });
      } else if (bar < 12) {
        const flip = bar % 2 === 0;
        out.push({ off: 0, lane: flip ? 2 : 1, row: 0, color: flip ? 'blue' : 'red', dir: 'down' });
        out.push({ off: 1, lane: flip ? 3 : 0, row: 1, color: flip ? 'blue' : 'red', dir: 'up' });
        out.push({ off: 2, lane: flip ? 1 : 2, row: 0, color: flip ? 'red' : 'blue', dir: flip ? 'left' : 'right' });
        out.push({ off: 3, lane: flip ? 2 : 1, row: 0, color: flip ? 'blue' : 'red', dir: 'any' });
      } else {
        // Chorus high-energy flow
        out.push({ off: 0, lane: 1, row: 0, color: 'red', dir: 'down' });
        out.push({ off: 0, lane: 2, row: 0, color: 'blue', dir: 'down' });
        out.push({ off: 1.5, lane: 2, row: 1, color: 'blue', dir: 'up' });
        out.push({ off: 2, lane: 1, row: 1, color: 'red', dir: 'up' });
        out.push({ off: 3, lane: bar % 2 === 0 ? 3 : 0, row: 0, color: bar % 2 === 0 ? 'blue' : 'red', dir: bar % 2 === 0 ? 'right' : 'left' });
      }
      return out;
    },
    [
      { bar: 5, off: 0.5, durBeats: 2.5, side: 'left' },
      { bar: 9, off: 0.5, durBeats: 2.5, side: 'right' },
      { bar: 14, off: 0.5, durBeats: 2.5, side: 'left' },
      { bar: 17, off: 0.5, durBeats: 2.5, side: 'right' },
    ],
    leadIn
  );

  // Audio synthesis events: Am - F - C - G Outrun synthwave
  const audioEvents = [];
  const chords = [
    { root: 45, pad: [57, 60, 64] }, // Am
    { root: 41, pad: [53, 57, 60] }, // F
    { root: 48, pad: [60, 64, 67] }, // C
    { root: 43, pad: [55, 59, 62] }, // G
  ];
  const leads = [
    [[0, 69, 1], [1, 72, 1], [2, 76, 1.5], [3.5, 74, 0.5]],
    [[0, 72, 1.5], [1.5, 69, 0.5], [2, 65, 2]],
    [[0, 67, 1], [1, 72, 1], [2, 76, 1], [3, 79, 1]],
    [[0, 76, 1.5], [1.5, 74, 0.5], [2, 71, 2]],
  ];

  for (let i = 0; i < leadIn; i++) {
    audioEvents.push({ time: i * secPerBeat, voice: 'hat', freq: i === 0 ? 9800 : 7400, dur: 0.04, gain: 0.12 });
  }

  for (let b = 0; b < totalBars; b++) {
    const b0 = leadIn + b * 4;
    const ch = chords[b % 4];
    const chorus = b >= 12;

    // Lush neon pad chord
    for (const m of ch.pad) {
      audioEvents.push({ time: b0 * secPerBeat, voice: 'pad', freq: midiToFreq(m), dur: secPerBeat * 3.8, gain: 0.065 });
    }
    // Driving 8th-note outrun octave bass + punchy drums
    for (let s = 0; s < 8; s++) {
      const t = (b0 + s * 0.5) * secPerBeat;
      if (s % 2 === 0) audioEvents.push({ time: t, voice: 'kick', freq: 132, dur: 0.16, gain: 0.28 });
      if (s === 2 || s === 6) audioEvents.push({ time: t, voice: 'snare', freq: 1850, dur: 0.14, gain: 0.17 });
      if (s % 2 === 1) audioEvents.push({ time: t, voice: 'hat', freq: 9200, dur: 0.035, gain: 0.06 });
      audioEvents.push({
        time: t,
        voice: 'bass',
        freq: midiToFreq(ch.root - 12 + (s % 2 === 1 ? 12 : 0)),
        dur: secPerBeat * 0.44,
        gain: 0.18,
      });
    }
    // Soaring Outrun lead
    if (b >= 4) {
      for (const [off, m, dur] of leads[b % 4]) {
        audioEvents.push({
          time: (b0 + off) * secPerBeat,
          voice: 'lead',
          freq: midiToFreq(m + (chorus ? 12 : 0)),
          dur: dur * secPerBeat * 0.9,
          gain: chorus ? 0.13 : 0.10,
        });
      }
    }
  }
  audioEvents.sort((a, b) => a.time - b.time);

  return {
    id: 'neon-highway',
    title: '霓虹高速 · Neon Highway',
    subtitle: '118 BPM 经典 Outrun 合成器浪潮，丝滑入门挥砍与侧倾',
    bpm,
    stars: 2,
    accent: '#38bdf8',
    ...chart,
    audioEvents,
  };
}

// ============================================================
// Track 2: Cyber Pulse (132 BPM · Pumping Electro Synthwave)
// ============================================================
function createCyberPulse() {
  const bpm = 132;
  const secPerBeat = 60 / bpm;
  const leadIn = 4;
  const totalBars = 24;

  const chart = buildTrackChart(
    bpm,
    totalBars,
    (bar) => {
      const out = [];
      if (bar < 4) {
        out.push({ off: 0, lane: 1, row: 0, color: 'red', dir: 'down' });
        out.push({ off: 1, lane: 2, row: 0, color: 'blue', dir: 'down' });
        out.push({ off: 2, lane: 1, row: 1, color: 'red', dir: 'up' });
        out.push({ off: 3, lane: 2, row: 1, color: 'blue', dir: 'up' });
      } else if (bar < 14) {
        const m = bar % 4;
        if (m === 0) {
          out.push({ off: 0, lane: 2, row: 0, color: 'blue', dir: 'right' });
          out.push({ off: 1, lane: 1, row: 0, color: 'red', dir: 'left' });
          out.push({ off: 2, lane: 2, row: 0, color: 'blue', dir: 'down' });
          out.push({ off: 3, lane: 2, row: 1, color: 'blue', dir: 'up' });
        } else if (m === 1) {
          out.push({ off: 0, lane: 1, row: 0, color: 'red', dir: 'down' });
          out.push({ off: 1, lane: 1, row: 1, color: 'red', dir: 'up' });
          out.push({ off: 2, lane: 3, row: 0, color: 'blue', dir: 'right' });
          out.push({ off: 3, lane: 0, row: 0, color: 'red', dir: 'left' });
        } else if (m === 2) {
          out.push({ off: 0, lane: 1, row: 0, color: 'red', dir: 'any' });
          out.push({ off: 1, lane: 2, row: 0, color: 'blue', dir: 'any' });
          out.push({ off: 2, lane: 2, row: 1, color: 'blue', dir: 'up' });
          out.push({ off: 2.5, lane: 1, row: 0, color: 'red', dir: 'down' });
          out.push({ off: 3.5, lane: 2, row: 0, color: 'blue', dir: 'down' });
        } else {
          out.push({ off: 0, lane: 1, row: 0, color: 'red', dir: 'down' });
          out.push({ off: 0, lane: 2, row: 0, color: 'blue', dir: 'down' });
          out.push({ off: 2, lane: 0, row: 1, color: 'red', dir: 'left' });
          out.push({ off: 2, lane: 3, row: 1, color: 'blue', dir: 'right' });
        }
      } else {
        // High-energy electro drop
        const flip = bar % 2 === 0;
        out.push({ off: 0, lane: 1, row: 0, color: 'red', dir: 'down' });
        out.push({ off: 0.5, lane: 2, row: 0, color: 'blue', dir: 'down' });
        out.push({ off: 1.5, lane: 1, row: 1, color: 'red', dir: 'up' });
        out.push({ off: 2, lane: 2, row: 1, color: 'blue', dir: 'up' });
        out.push({ off: 3, lane: flip ? 0 : 3, row: 0, color: flip ? 'red' : 'blue', dir: flip ? 'left' : 'right' });
      }
      return out;
    },
    [
      { bar: 6, off: 0, durBeats: 2.5, side: 'right' },
      { bar: 10, off: 0, durBeats: 2.5, side: 'left' },
      { bar: 15, off: 1, durBeats: 2.2, side: 'left' },
      { bar: 19, off: 1, durBeats: 2.2, side: 'right' },
      { bar: 22, off: 0.5, durBeats: 2.0, side: 'left' },
    ],
    leadIn
  );

  // Fm - Db - Ab - Eb electro synthwave
  const audioEvents = [];
  const chords = [
    { root: 41, pad: [53, 56, 60] },
    { root: 37, pad: [49, 53, 56] },
    { root: 44, pad: [56, 60, 63] },
    { root: 39, pad: [51, 55, 58] },
  ];
  const riffs = [
    [[0, 77, 0.5], [0.5, 75, 0.5], [1, 72, 1], [2, 75, 0.5], [2.5, 77, 0.5], [3, 80, 1]],
    [[0, 77, 1], [1, 73, 0.5], [1.5, 75, 0.5], [2, 72, 2]],
    [[0, 80, 0.5], [0.5, 79, 0.5], [1, 77, 1], [2, 75, 1], [3, 72, 1]],
    [[0, 75, 1], [1, 77, 0.5], [1.5, 75, 0.5], [2, 70, 2]],
  ];

  for (let i = 0; i < leadIn; i++) {
    audioEvents.push({ time: i * secPerBeat, voice: 'hat', freq: 10200, dur: 0.04, gain: 0.13 });
  }

  for (let b = 0; b < totalBars; b++) {
    const b0 = leadIn + b * 4;
    const ch = chords[b % 4];
    const drop = b >= 14;

    for (const m of ch.pad) {
      audioEvents.push({ time: b0 * secPerBeat, voice: 'pad', freq: midiToFreq(m), dur: secPerBeat * 3.7, gain: 0.06 });
    }
    for (let s = 0; s < 8; s++) {
      const t = (b0 + s * 0.5) * secPerBeat;
      if (s % 2 === 0) audioEvents.push({ time: t, voice: 'kick', freq: 142, dur: 0.14, gain: 0.30 });
      if (s === 2 || s === 6) audioEvents.push({ time: t, voice: 'snare', freq: 2100, dur: 0.13, gain: 0.19 });
      audioEvents.push({ time: t, voice: 'hat', freq: s % 2 ? 10500 : 8200, dur: 0.028, gain: 0.055 });
      audioEvents.push({
        time: t,
        voice: 'bass',
        freq: midiToFreq(ch.root + (s % 4 === 3 ? 12 : 0)),
        dur: secPerBeat * 0.42,
        gain: 0.21,
      });
      if (drop) {
        audioEvents.push({
          time: t,
          voice: 'arp',
          freq: midiToFreq(ch.pad[s % 3] + 12),
          dur: secPerBeat * 0.32,
          gain: 0.075,
        });
      }
    }
    for (const [off, m, dur] of riffs[b % 4]) {
      audioEvents.push({
        time: (b0 + off) * secPerBeat,
        voice: 'lead',
        freq: midiToFreq(m),
        dur: dur * secPerBeat * 0.85,
        gain: drop ? 0.14 : 0.11,
      });
    }
  }
  audioEvents.sort((a, b) => a.time - b.time);

  return {
    id: 'cyber-pulse',
    title: '电光脉冲 · Cyber Pulse',
    subtitle: '132 BPM 赛博电脉冲，左右连贯交叉挥砍与光墙穿梭',
    bpm,
    stars: 3,
    accent: '#c084fc',
    ...chart,
    audioEvents,
  };
}

// ============================================================
// Track 3: Overdrive Core (146 BPM · Dark-Synth Boss Track)
// ============================================================
function createOverdriveCore() {
  const bpm = 146;
  const secPerBeat = 60 / bpm;
  const leadIn = 4;
  const totalBars = 26;

  const chart = buildTrackChart(
    bpm,
    totalBars,
    (bar) => {
      const out = [];
      const m = bar % 4;
      if (bar < 4) {
        out.push({ off: 0, lane: 1, row: 0, color: 'red', dir: 'down' });
        out.push({ off: 1, lane: 2, row: 0, color: 'blue', dir: 'down' });
        out.push({ off: 2, lane: 1, row: 1, color: 'red', dir: 'up' });
        out.push({ off: 3, lane: 2, row: 1, color: 'blue', dir: 'up' });
      } else if (m === 0) {
        out.push({ off: 0, lane: 1, row: 0, color: 'red', dir: 'down' });
        out.push({ off: 0.5, lane: 2, row: 0, color: 'blue', dir: 'down' });
        out.push({ off: 1.5, lane: 1, row: 1, color: 'red', dir: 'up' });
        out.push({ off: 2, lane: 2, row: 1, color: 'blue', dir: 'up' });
        out.push({ off: 3, lane: 0, row: 0, color: 'red', dir: 'left' });
        out.push({ off: 3, lane: 3, row: 0, color: 'blue', dir: 'right' });
      } else if (m === 1) {
        out.push({ off: 0, lane: 2, row: 0, color: 'blue', dir: 'left' });
        out.push({ off: 0.5, lane: 1, row: 0, color: 'red', dir: 'right' });
        out.push({ off: 1.5, lane: 2, row: 0, color: 'blue', dir: 'down' });
        out.push({ off: 2, lane: 2, row: 1, color: 'blue', dir: 'up' });
        out.push({ off: 3, lane: 1, row: 0, color: 'red', dir: 'down' });
        out.push({ off: 3.5, lane: 1, row: 1, color: 'red', dir: 'up' });
      } else if (m === 2) {
        out.push({ off: 0, lane: 1, row: 0, color: 'red', dir: 'any' });
        out.push({ off: 0, lane: 2, row: 0, color: 'blue', dir: 'any' });
        out.push({ off: 1, lane: 3, row: 1, color: 'blue', dir: 'right' });
        out.push({ off: 2, lane: 0, row: 1, color: 'red', dir: 'left' });
        out.push({ off: 3, lane: 1, row: 0, color: 'red', dir: 'down' });
        out.push({ off: 3.5, lane: 2, row: 0, color: 'blue', dir: 'down' });
      } else {
        out.push({ off: 0, lane: 1, row: 1, color: 'red', dir: 'up' });
        out.push({ off: 0, lane: 2, row: 1, color: 'blue', dir: 'up' });
        out.push({ off: 1, lane: 1, row: 0, color: 'red', dir: 'down' });
        out.push({ off: 1, lane: 2, row: 0, color: 'blue', dir: 'down' });
        out.push({ off: 2.5, lane: 2, row: 0, color: 'blue', dir: 'right' });
        out.push({ off: 3.25, lane: 1, row: 0, color: 'red', dir: 'left' });
      }
      return out;
    },
    [
      { bar: 5, off: 0.5, durBeats: 2.2, side: 'left' },
      { bar: 9, off: 0.5, durBeats: 2.2, side: 'right' },
      { bar: 13, off: 0.5, durBeats: 2.4, side: 'left' },
      { bar: 17, off: 0.5, durBeats: 2.4, side: 'right' },
      { bar: 21, off: 0.5, durBeats: 2.0, side: 'left' },
      { bar: 23, off: 0.5, durBeats: 2.0, side: 'right' },
    ],
    leadIn
  );

  // Dark-synth D minor / Phrygian boss progression: Dm - Bb - C - A
  const audioEvents = [];
  const roots = [38, 34, 36, 33];
  const chords = [[62, 65, 69], [58, 62, 65], [60, 64, 67], [57, 61, 64]];
  const leadRiffs = [
    [[0, 74, 0.5], [0.5, 77, 0.5], [1, 81, 0.5], [1.5, 77, 0.5], [2, 74, 0.5], [2.5, 76, 0.5], [3, 77, 1]],
    [[0, 70, 0.5], [0.5, 74, 0.5], [1, 77, 0.5], [1.5, 74, 0.5], [2, 79, 1], [3, 77, 1]],
    [[0, 76, 0.5], [0.5, 79, 0.5], [1, 84, 0.5], [1.5, 81, 0.5], [2, 79, 1], [3, 76, 1]],
    [[0, 73, 0.5], [0.5, 76, 0.5], [1, 81, 1], [2, 79, 0.5], [2.5, 76, 0.5], [3, 73, 1]],
  ];

  for (let i = 0; i < leadIn; i++) {
    audioEvents.push({ time: i * secPerBeat, voice: 'hat', freq: 11200, dur: 0.035, gain: 0.14 });
  }

  for (let b = 0; b < totalBars; b++) {
    const b0 = leadIn + b * 4;
    const root = roots[b % 4];
    const ch = chords[b % 4];
    const overdrive = b >= 12;

    for (let s = 0; s < 8; s++) {
      const t = (b0 + s * 0.5) * secPerBeat;
      if (s === 0 || s === 2 || s === 4 || s === 6 || (overdrive && s === 7)) {
        audioEvents.push({ time: t, voice: 'kick', freq: 152, dur: 0.12, gain: 0.30 });
      }
      if (s === 2 || s === 6) {
        audioEvents.push({ time: t, voice: 'snare', freq: 2400, dur: 0.11, gain: 0.20 });
      }
      audioEvents.push({ time: t, voice: 'hat', freq: 11500, dur: 0.025, gain: 0.055 });
      audioEvents.push({
        time: t,
        voice: 'bass',
        freq: midiToFreq(root + (s % 2 === 1 ? 12 : 0)),
        dur: secPerBeat * 0.42,
        gain: 0.22,
      });
      audioEvents.push({
        time: t,
        voice: 'arp',
        freq: midiToFreq(ch[s % 3] + (overdrive ? 12 : 0)),
        dur: secPerBeat * 0.3,
        gain: 0.075,
      });
    }
    for (const [off, m, dur] of leadRiffs[b % 4]) {
      audioEvents.push({
        time: (b0 + off) * secPerBeat,
        voice: 'lead',
        freq: midiToFreq(m),
        dur: dur * secPerBeat * 0.85,
        gain: overdrive ? 0.15 : 0.11,
      });
    }
  }
  audioEvents.sort((a, b) => a.time - b.time);

  return {
    id: 'overdrive-core',
    title: '超载核心 · Overdrive Core',
    subtitle: '146 BPM 暗黑赛博终极关，双剑齐斩与高密光墙冲刺！',
    bpm,
    stars: 5,
    accent: '#fb2c65',
    ...chart,
    audioEvents,
  };
}

export const SABER_TRACKS = [
  createNeonHighway(),
  createCyberPulse(),
  createOverdriveCore(),
];

/**
 * Sample-accurate Synthwave Music + Lightsaber Plasma SFX WebAudio Engine.
 */
export class SaberAudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.noiseBuf = null;
    this.muted = false;
    this.playing = false;
    this.track = null;
    this.startTime = 0;
    this.nextIdx = 0;
    this.kickPulse = 0;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 6;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.86;
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.72;
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 1.0;

      this.musicBus.connect(comp);
      this.sfxBus.connect(comp);
      comp.connect(this.master);
      this.master.connect(this.ctx.destination);

      const len = Math.floor(this.ctx.sampleRate * 0.5);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.86, this.ctx.currentTime, 0.015);
    }
  }

  start(track) {
    const ctx = this.ensure();
    this.track = track;
    this.nextIdx = 0;
    this.startTime = ctx.currentTime + 0.14;
    this.playing = true;
    this.pump();
  }

  stop() {
    this.playing = false;
    this.track = null;
  }

  getSongTime() {
    if (!this.ctx || !this.playing) return 0;
    return this.ctx.currentTime - this.startTime;
  }

  pump() {
    if (!this.playing || !this.track || !this.ctx) return;
    const horizon = this.ctx.currentTime + 0.14;
    const evs = this.track.audioEvents;
    while (this.nextIdx < evs.length) {
      const ev = evs[this.nextIdx];
      const when = this.startTime + ev.time;
      if (when > horizon) break;
      if (when >= this.ctx.currentTime - 0.05) {
        this._trigger(ev, Math.max(this.ctx.currentTime, when));
        if (ev.voice === 'kick') this.kickPulse = 1.0;
      }
      this.nextIdx++;
    }
  }

  _trigger(ev, t0) {
    const ctx = this.ctx;
    const dur = ev.dur || 0.15;
    const gainVal = ev.gain || 0.14;

    if (ev.voice === 'kick') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(ev.freq || 140, t0);
      osc.frequency.exponentialRampToValueAtTime(38, t0 + dur);
      g.gain.setValueAtTime(gainVal, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(this.musicBus);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
      return;
    }

    if (ev.voice === 'snare' || ev.voice === 'hat') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const flt = ctx.createBiquadFilter();
      flt.type = ev.voice === 'hat' ? 'highpass' : 'bandpass';
      flt.frequency.setValueAtTime(ev.freq || 2000, t0);
      flt.Q.value = ev.voice === 'snare' ? 1.1 : 1.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gainVal, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.musicBus);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
      return;
    }

    const osc = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();

    if (ev.voice === 'bass') {
      osc.type = 'sawtooth';
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(1150, t0);
      flt.frequency.exponentialRampToValueAtTime(240, t0 + dur);
      flt.Q.value = 2.2;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainVal, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    } else if (ev.voice === 'pad') {
      osc.type = 'sawtooth';
      flt.type = 'lowpass';
      flt.frequency.value = 1100;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainVal, t0 + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    } else if (ev.voice === 'arp') {
      osc.type = 'square';
      flt.type = 'lowpass';
      flt.frequency.value = 2800;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainVal, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    } else {
      // 'lead'
      osc.type = 'sawtooth';
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(3600, t0);
      flt.Q.value = 2.0;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainVal, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    }

    osc.frequency.setValueAtTime(ev.freq, t0);
    osc.connect(flt);
    flt.connect(g);
    g.connect(this.musicBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  // Electrifying Plasma Saber Whoosh
  playSwing(isRight = true) {
    const ctx = this.ensure();
    const t0 = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    const base = isRight ? 185 : 155;
    o.frequency.setValueAtTime(base, t0);
    o.frequency.exponentialRampToValueAtTime(base * 2.1, t0 + 0.055);
    o.frequency.exponentialRampToValueAtTime(base * 0.7, t0 + 0.14);
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 820;
    flt.Q.value = 2.0;
    g.gain.setValueAtTime(0.14, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);
    o.connect(flt);
    flt.connect(g);
    g.connect(this.sfxBus);
    o.start(t0);
    o.stop(t0 + 0.17);
  }

  // Juicy Saber Cube Slice Shatter!
  playSlice(combo = 1) {
    const ctx = this.ensure();
    const t0 = ctx.currentTime;
    const pitchBoost = 1 + Math.min(0.6, combo * 0.03);

    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(2200 * pitchBoost, t0);
    flt.frequency.exponentialRampToValueAtTime(900, t0 + 0.11);
    flt.Q.value = 1.8;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.32, t0);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
    n.connect(flt);
    flt.connect(ng);
    ng.connect(this.sfxBus);
    n.start(t0);
    n.stop(t0 + 0.13);

    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(520 * pitchBoost, t0);
    o.frequency.exponentialRampToValueAtTime(1240 * pitchBoost, t0 + 0.085);
    og.gain.setValueAtTime(0.22, t0);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
    o.connect(og);
    og.connect(this.sfxBus);
    o.start(t0);
    o.stop(t0 + 0.12);
  }

  // Bad cut / Wall static shock
  playBadCut() {
    const ctx = this.ensure();
    const t0 = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(160, t0);
    o.frequency.exponentialRampToValueAtTime(62, t0 + 0.18);
    g.gain.setValueAtTime(0.24, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
    o.connect(g);
    g.connect(this.sfxBus);
    o.start(t0);
    o.stop(t0 + 0.22);
  }
}
