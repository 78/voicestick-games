// Taiko Beats — 3 Original Multi-Track WebAudio Synth Songs & Deterministic Synced Note Charts
// All audio scheduling uses exact AudioContext.currentTime timestamps (zero setInterval drift).

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Helper to expand compact bar patterns into exact beat-indexed events.
 * Pattern tokens:
 *  'd' = Don, 'k' = Ka, 'D' = Big Don, 'K' = Big Ka, '.' = rest
 *  Subdivision = steps per beat (default 2 = eighth notes)
 */
function buildChartFromBars(bpm, barSpecs, leadInBeats = 4) {
  const secPerBeat = 60 / bpm;
  const notes = [];
  let beatCursor = leadInBeats;
  let idSeq = 1;

  for (const spec of barSpecs) {
    if (spec.roll) {
      const startBeat = beatCursor + (spec.offset || 0);
      const durBeats = spec.roll;
      notes.push({
        id: idSeq++,
        type: 'roll',
        time: startBeat * secPerBeat,
        endTime: (startBeat + durBeats) * secPerBeat,
        beat: startBeat,
        durBeats,
        hits: 0,
        done: false,
      });
      beatCursor += spec.advance ?? 4;
      continue;
    }
    const pat = spec.pat.replace(/\s+/g, '');
    const sub = spec.sub || 2; // steps per beat (2 = 8th notes)
    const stepBeats = 1 / sub;
    for (let i = 0; i < pat.length; i++) {
      const ch = pat[i];
      if (ch === '.' || ch === '-') continue;
      const beat = beatCursor + i * stepBeats;
      const type =
        ch === 'd' ? 'don' :
        ch === 'k' ? 'ka' :
        ch === 'D' ? 'big_don' :
        ch === 'K' ? 'big_ka' : null;
      if (type) {
        notes.push({
          id: idSeq++,
          type,
          time: beat * secPerBeat,
          beat,
          judged: false,
          hit: false,
          judgeResult: null,
        });
      }
    }
    beatCursor += spec.beats ?? 4;
  }

  const totalBeats = beatCursor + 3;
  return {
    notes,
    leadInBeats,
    totalBeats,
    durationSec: totalBeats * secPerBeat,
  };
}

// ============================================================
// Song 1: Festival Matsuri (112 BPM · D Yo Pentatonic Shamisen)
// ============================================================
function createMatsuriSong() {
  const bpm = 112;
  const secPerBeat = 60 / bpm;
  const leadIn = 4;

  // 20 bars of joyful Japanese festival patterns
  const chart = buildChartFromBars(bpm, [
    // Intro shamisen call (bars 1-4)
    { pat: 'd.d.k...' },
    { pat: 'd.d.k.d.' },
    { pat: 'd.k.d.k.' },
    { pat: 'D...k.k.' },
    // Verse A (bars 5-8)
    { pat: 'd.d.k.d.' },
    { pat: 'k.k.d...' },
    { pat: 'd.k.d.d.' },
    { pat: 'D...K...' },
    // Golden Drumroll bridge (bar 9)
    { roll: 3.0, offset: 0.0, advance: 4 },
    // Chorus Matsuri (bars 10-13)
    { pat: 'd.ddk.d.' },
    { pat: 'k.kkd.k.' },
    { pat: 'd.k.ddk.' },
    { pat: 'D.k.D...' },
    // Verse B lively bounce (bars 14-17)
    { pat: 'd.d.k.kk' },
    { pat: 'd.ddk...' },
    { pat: 'k.d.k.d.' },
    { pat: 'd.ddK.D.' },
    // Grand Finale drumroll + finish (bars 18-20)
    { pat: 'ddkkddkk' },
    { roll: 3.0, offset: 0.0, advance: 4 },
    { pat: 'D.k.D...' },
  ], leadIn);

  // Melody & accompaniment in beats (D Yo pentatonic: D=62, E=64, G=67, A=69, B=71, D5=74, E5=76, G5=79, A5=81)
  const audioEvents = [];
  const bars = 20;
  const melPhrases = [
    // 4-bar phrase A (festive shamisen motif)
    [[0,74,0.5],[0.5,74,0.5],[1,76,0.5],[1.5,74,0.5],[2,71,1],[3,69,1]],
    [[0,67,0.5],[0.5,69,0.5],[1,71,0.5],[1.5,74,0.5],[2,76,1.5],[3.5,74,0.5]],
    [[0,79,0.5],[0.5,76,0.5],[1,74,0.5],[1.5,71,0.5],[2,74,0.5],[2.5,76,0.5],[3,74,1]],
    [[0,74,1.5],[1.5,71,0.5],[2,69,1],[3,62,1]],
  ];
  const chorusPhrases = [
    [[0,81,0.5],[0.5,79,0.5],[1,76,0.5],[1.5,79,0.5],[2,81,1],[3,76,1]],
    [[0,79,0.5],[0.5,76,0.5],[1,74,0.5],[1.5,76,0.5],[2,74,1],[3,71,1]],
    [[0,74,0.5],[0.5,76,0.5],[1,79,0.5],[1.5,81,0.5],[2,79,0.5],[2.5,76,0.5],[3,74,1]],
    [[0,76,1],[1,74,0.5],[1.5,71,0.5],[2,74,2]],
  ];
  const bassRoots = [50, 45, 43, 50]; // D3, A2, G2, D3

  // 4-beat wooden hyoshigi count-in
  for (let i = 0; i < leadIn; i++) {
    audioEvents.push({ time: i * secPerBeat, voice: 'clack', freq: i === 0 ? 1500 : 1200, dur: 0.06, gain: 0.16 });
  }

  for (let b = 0; b < bars; b++) {
    const barStart = leadIn + b * 4;
    const isChorus = b >= 9 && b < 17;
    const root = bassRoots[b % 4];

    // Backing festival percussion & bass
    for (let step = 0; step < 8; step++) {
      const t = (barStart + step * 0.5) * secPerBeat;
      if (step === 0 || step === 4) {
        audioEvents.push({ time: t, voice: 'kick', freq: 115, dur: 0.18, gain: 0.22 });
        audioEvents.push({ time: t, voice: 'bass', freq: midiToFreq(root), dur: secPerBeat * 0.75, gain: 0.19 });
      }
      if (step === 2 || step === 6) {
        audioEvents.push({ time: t, voice: 'clack', freq: 1420, dur: 0.05, gain: 0.11 });
        audioEvents.push({ time: t, voice: 'bass', freq: midiToFreq(root + 7), dur: secPerBeat * 0.42, gain: 0.13 });
      }
      if (step % 2 === 1) {
        audioEvents.push({ time: t, voice: 'hat', freq: 7200, dur: 0.035, gain: 0.055 });
      }
    }

    // Shamisen & Flute melody
    const phrase = (isChorus ? chorusPhrases : melPhrases)[b % 4];
    for (const [off, midi, durB] of phrase) {
      const t = (barStart + off) * secPerBeat;
      audioEvents.push({ time: t, voice: 'shamisen', freq: midiToFreq(midi), dur: durB * secPerBeat * 0.92, gain: 0.17 });
      if (isChorus || b >= 17) {
        audioEvents.push({ time: t, voice: 'flute', freq: midiToFreq(midi + 12), dur: durB * secPerBeat * 0.85, gain: 0.09 });
      }
    }
  }
  audioEvents.sort((a, b) => a.time - b.time);

  return {
    id: 'matsuri',
    title: '祭典花火 · Festival Matsuri',
    subtitle: '和风三味线与祭典笛声，经典咚咔入门节奏',
    bpm,
    stars: 2,
    themeColor: '#f43f5e',
    accentColor: '#fbbf24',
    leadInBeats: leadIn,
    ...chart,
    audioEvents,
  };
}

// ============================================================
// Song 2: Neon Arcade (132 BPM · Bright J-Pop Chiptune Synth)
// ============================================================
function createNeonArcadeSong() {
  const bpm = 132;
  const secPerBeat = 60 / bpm;
  const leadIn = 4;

  const chart = buildChartFromBars(bpm, [
    // Intro arpeggio (bars 1-4)
    { pat: 'd.k.d.k.' },
    { pat: 'd.ddk...' },
    { pat: 'k.d.k.d.' },
    { pat: 'D..kD...' },
    // Groove A (bars 5-8)
    { pat: 'd.dkd.k.' },
    { pat: 'k.kdk.d.' },
    { pat: 'ddk.ddk.' },
    { pat: 'D.k.K.d.' },
    // Pre-chorus build (bars 9-12)
    { pat: 'd.k.ddk.' },
    { pat: 'k.d.kkd.' },
    { pat: 'ddk.kkd.' },
    { roll: 3.0, offset: 0.0, advance: 4 },
    // Chorus Neon Spark (bars 13-16)
    { pat: 'D.dkd.kk' },
    { pat: 'd.kdK.d.' },
    { pat: 'ddk.ddkk' },
    { pat: 'D.K.D...' },
    // Bridge bouncy syncopation (bars 17-20)
    { pat: 'd.k.d.kk' },
    { pat: 'k.d.k.dd' },
    { pat: 'dkdkddk.' },
    { pat: 'D.ddK.kk' },
    // Final Chorus (bars 21-24)
    { pat: 'ddk.ddk.' },
    { pat: 'kkd.kkd.' },
    { roll: 3.25, offset: 0.0, advance: 4 },
    { pat: 'D.K.D...' },
  ], leadIn);

  const audioEvents = [];
  const bars = 24;
  // Classic J-pop progression: Fmaj7 - G6 - Em7 - Am7
  const chords = [
    [53, 60, 64, 69],
    [55, 62, 67, 71],
    [52, 59, 64, 67],
    [57, 60, 64, 69],
  ];
  const leads = [
    [[0,72,0.5],[0.5,76,0.5],[1,79,0.5],[1.5,81,0.5],[2,79,1],[3,76,1]],
    [[0,74,0.5],[0.5,79,0.5],[1,83,0.5],[1.5,81,0.5],[2,79,1],[3,74,1]],
    [[0,76,0.5],[0.5,79,0.5],[1,83,0.5],[1.5,84,0.5],[2,83,1],[3,79,1]],
    [[0,81,0.5],[0.5,79,0.5],[1,76,0.5],[1.5,72,0.5],[2,76,1.5],[3.5,79,0.5]],
  ];

  for (let i = 0; i < leadIn; i++) {
    audioEvents.push({ time: i * secPerBeat, voice: 'clack', freq: i === 0 ? 1650 : 1280, dur: 0.05, gain: 0.16 });
  }

  for (let b = 0; b < bars; b++) {
    const barStart = leadIn + b * 4;
    const ch = chords[b % 4];
    const energetic = b >= 12;

    // Driving 4-on-the-floor arcade drums & octave synth bass
    for (let s = 0; s < 8; s++) {
      const t = (barStart + s * 0.5) * secPerBeat;
      if (s % 2 === 0) {
        audioEvents.push({ time: t, voice: 'kick', freq: 128, dur: 0.14, gain: 0.23 });
      }
      if (s === 2 || s === 6) {
        audioEvents.push({ time: t, voice: 'snare', freq: 1900, dur: 0.09, gain: 0.14 });
      }
      if (s % 2 === 1) {
        audioEvents.push({ time: t, voice: 'hat', freq: 8800, dur: 0.03, gain: 0.065 });
      }
      const bassMidi = ch[0] - 12 + (s % 2 === 1 ? 12 : 0);
      audioEvents.push({ time: t, voice: 'synthBass', freq: midiToFreq(bassMidi), dur: secPerBeat * 0.42, gain: 0.16 });
      // Sparkly 8th arpeggio
      const arpNote = ch[(s % 3) + 1] + (energetic ? 12 : 0);
      audioEvents.push({ time: t, voice: 'arp', freq: midiToFreq(arpNote), dur: secPerBeat * 0.35, gain: 0.075 });
    }

    // Bright arcade lead
    const mel = leads[b % 4];
    for (const [off, midi, durB] of mel) {
      const shift = b >= 16 && b < 20 ? 2 : 0;
      audioEvents.push({
        time: (barStart + off) * secPerBeat,
        voice: 'lead',
        freq: midiToFreq(midi + shift),
        dur: durB * secPerBeat * 0.86,
        gain: energetic ? 0.15 : 0.12,
      });
    }
  }
  audioEvents.sort((a, b) => a.time - b.time);

  return {
    id: 'neon-arcade',
    title: '霓虹街机 · Neon Arcade',
    subtitle: '活力电音芯片风，流畅切分与连续咚咔组合',
    bpm,
    stars: 3,
    themeColor: '#38bdf8',
    accentColor: '#f472b6',
    leadInBeats: leadIn,
    ...chart,
    audioEvents,
  };
}

// ============================================================
// Song 3: Cyber Taiko Boss (152 BPM · E Hirajoshi Cyber-Boss)
// ============================================================
function createCyberBossSong() {
  const bpm = 152;
  const secPerBeat = 60 / bpm;
  const leadIn = 4;

  const chart = buildChartFromBars(bpm, [
    // Ominous fast intro (bars 1-4)
    { pat: 'D.d.k.d.' },
    { pat: 'ddk.ddk.' },
    { pat: 'k.kkd.dd' },
    { pat: 'D.k.K.d.' },
    // Rush A (bars 5-8)
    { pat: 'ddk.dkdd' },
    { pat: 'kkd.kdkk' },
    { pat: 'ddkkddkk' },
    { pat: 'D.kkD.d.' },
    // Cyber Shamisen Solo (bars 9-12)
    { pat: 'dkdkddk.' },
    { pat: 'kdkdkkd.' },
    { pat: 'ddk.kkd.' },
    { roll: 3.5, offset: 0.0, advance: 4 },
    // Boss Drop (bars 13-16)
    { pat: 'D.dkddk.' },
    { pat: 'K.kdkkd.' },
    { pat: 'ddkdkdkk' },
    { pat: 'D.K.D.K.' },
    // Relentless Stream (bars 17-20)
    { pat: 'ddk.ddk.' },
    { pat: 'ddkkddkk' },
    { pat: 'dkdkdkdk' },
    { pat: 'D.ddK.kk' },
    // Overdrive Bridge (bars 21-24)
    { pat: 'ddk.kkd.' },
    { pat: 'dkk.kdd.' },
    { pat: 'ddkkdkdk' },
    { roll: 3.5, offset: 0.0, advance: 4 },
    // Final Boss Climax (bars 25-28)
    { pat: 'ddkdkdkk' },
    { pat: 'kkdkdkdd' },
    { pat: 'D.ddK.kk' },
    { pat: 'D.K.D...' },
  ], leadIn);

  const audioEvents = [];
  const bars = 28;
  // E Hirajoshi / Phrygian boss scale: E=64, F=65, A=69, B=71, C=72, E5=76, F5=77, A5=81, B5=83
  const bassSeq = [40, 40, 41, 43]; // E2, E2, F2, G2
  const bossRiffs = [
    [[0,76,0.5],[0.5,77,0.5],[1,76,0.5],[1.5,72,0.5],[2,71,0.5],[2.5,72,0.5],[3,76,1]],
    [[0,81,0.5],[0.5,77,0.5],[1,76,0.5],[1.5,72,0.5],[2,71,0.5],[2.5,69,0.5],[3,71,1]],
    [[0,76,0.5],[0.5,81,0.5],[1,83,0.5],[1.5,81,0.5],[2,77,0.5],[2.5,76,0.5],[3,72,1]],
    [[0,71,0.5],[0.5,72,0.5],[1,76,0.5],[1.5,77,0.5],[2,76,1],[3,64,1]],
  ];

  for (let i = 0; i < leadIn; i++) {
    audioEvents.push({ time: i * secPerBeat, voice: 'clack', freq: i === 0 ? 1850 : 1400, dur: 0.045, gain: 0.17 });
  }

  for (let b = 0; b < bars; b++) {
    const barStart = leadIn + b * 4;
    const root = bassSeq[b % 4];
    const drop = b >= 12;

    for (let s = 0; s < 8; s++) {
      const t = (barStart + s * 0.5) * secPerBeat;
      if (s === 0 || s === 3 || s === 4 || (drop && s === 6)) {
        audioEvents.push({ time: t, voice: 'kick', freq: 145, dur: 0.13, gain: 0.25 });
      }
      if (s === 2 || s === 6) {
        audioEvents.push({ time: t, voice: 'snare', freq: 2300, dur: 0.085, gain: 0.16 });
      }
      audioEvents.push({ time: t, voice: 'hat', freq: s % 2 === 0 ? 9200 : 11200, dur: 0.025, gain: 0.055 });
      audioEvents.push({
        time: t,
        voice: 'synthBass',
        freq: midiToFreq(root + (s % 4 === 3 ? 12 : 0)),
        dur: secPerBeat * 0.44,
        gain: 0.19,
      });
    }

    const riff = bossRiffs[b % 4];
    for (const [off, midi, durB] of riff) {
      const t = (barStart + off) * secPerBeat;
      audioEvents.push({ time: t, voice: 'shamisen', freq: midiToFreq(midi), dur: durB * secPerBeat * 0.88, gain: 0.16 });
      if (drop) {
        audioEvents.push({ time: t, voice: 'bossLead', freq: midiToFreq(midi + (b >= 24 ? 12 : 0)), dur: durB * secPerBeat * 0.85, gain: 0.12 });
      }
    }
  }
  audioEvents.sort((a, b) => a.time - b.time);

  return {
    id: 'cyber-boss',
    title: '赛博太鼓王 · Cyber Taiko Boss',
    subtitle: '152 BPM 疾走和风电音魔王曲，高密度高速连打挑战！',
    bpm,
    stars: 5,
    themeColor: '#a855f7',
    accentColor: '#f43f5e',
    leadInBeats: leadIn,
    ...chart,
    audioEvents,
  };
}

export const TAIKO_SONGS = [
  createMatsuriSong(),
  createNeonArcadeSong(),
  createCyberBossSong(),
];

/**
 * Sample-accurate WebAudio Synth & Drum Engine using AudioContext.currentTime.
 */
export class TaikoAudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.noiseBuf = null;
    this.muted = false;
    this.playing = false;
    this.song = null;
    this.startTime = 0;
    this.nextEventIdx = 0;
    this.lookaheadSec = 0.14;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.12;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.72;

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 1.0;

      this.musicBus.connect(comp);
      this.sfxBus.connect(comp);
      comp.connect(this.master);
      this.master.connect(this.ctx.destination);

      // Shared white noise buffer for snare/hi-hat/drum mallet click
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.015);
    }
  }

  start(song) {
    const ctx = this.ensure();
    this.song = song;
    this.nextEventIdx = 0;
    // Small 0.12s prep margin ensures Beat 0 schedules cleanly without cutoff
    this.startTime = ctx.currentTime + 0.12;
    this.playing = true;
    this.pump();
  }

  stop() {
    this.playing = false;
    this.song = null;
  }

  getSongTime() {
    if (!this.ctx || !this.playing) return 0;
    return this.ctx.currentTime - this.startTime;
  }

  pump() {
    if (!this.playing || !this.song || !this.ctx) return;
    const horizon = this.ctx.currentTime + this.lookaheadSec;
    const events = this.song.audioEvents;
    while (this.nextEventIdx < events.length) {
      const ev = events[this.nextEventIdx];
      const when = this.startTime + ev.time;
      if (when > horizon) break;
      if (when >= this.ctx.currentTime - 0.05) {
        this._triggerVoice(ev, Math.max(this.ctx.currentTime, when));
      }
      this.nextEventIdx++;
    }
  }

  _triggerVoice(ev, t0) {
    const ctx = this.ctx;
    const dur = ev.dur || 0.15;
    const gainVal = ev.gain || 0.14;

    if (ev.voice === 'kick') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(ev.freq || 125, t0);
      osc.frequency.exponentialRampToValueAtTime(42, t0 + dur);
      g.gain.setValueAtTime(gainVal, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(this.musicBus);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
      return;
    }

    if (ev.voice === 'snare' || ev.voice === 'hat' || ev.voice === 'clack') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const flt = ctx.createBiquadFilter();
      flt.type = ev.voice === 'hat' ? 'highpass' : 'bandpass';
      flt.frequency.setValueAtTime(ev.freq || 2000, t0);
      flt.Q.setValueAtTime(ev.voice === 'clack' ? 4.5 : 1.4, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gainVal, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.musicBus);
      src.start(t0);
      src.stop(t0 + dur + 0.02);

      if (ev.voice === 'clack') {
        const o = ctx.createOscillator();
        const og = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(ev.freq || 1400, t0);
        og.gain.setValueAtTime(gainVal * 0.7, t0);
        og.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(og);
        og.connect(this.musicBus);
        o.start(t0);
        o.stop(t0 + dur + 0.02);
      }
      return;
    }

    // Melodic & harmonic voices
    const osc = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();

    if (ev.voice === 'shamisen') {
      osc.type = 'sawtooth';
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(ev.freq * 2.2, t0);
      flt.frequency.exponentialRampToValueAtTime(ev.freq * 1.1, t0 + dur);
      flt.Q.value = 1.6;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainVal, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    } else if (ev.voice === 'flute') {
      osc.type = 'sine';
      flt.type = 'lowpass';
      flt.frequency.value = 4200;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainVal, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    } else if (ev.voice === 'bass' || ev.voice === 'synthBass') {
      osc.type = ev.voice === 'synthBass' ? 'sawtooth' : 'triangle';
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(ev.voice === 'synthBass' ? 920 : 520, t0);
      flt.frequency.exponentialRampToValueAtTime(220, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainVal, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    } else if (ev.voice === 'arp') {
      osc.type = 'square';
      flt.type = 'lowpass';
      flt.frequency.value = 2400;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainVal, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    } else if (ev.voice === 'bossLead') {
      osc.type = 'sawtooth';
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(3400, t0);
      flt.Q.value = 2.5;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainVal, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    } else {
      // 'lead'
      osc.type = 'square';
      flt.type = 'lowpass';
      flt.frequency.value = 3200;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainVal, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    }

    osc.frequency.setValueAtTime(ev.freq, t0);
    osc.connect(flt);
    flt.connect(g);
    g.connect(this.musicBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  // Authentic Taiko DON (deep taut hide drum center hit)
  playDon(isBig = false) {
    const ctx = this.ensure();
    const t0 = ctx.currentTime;
    const scale = isBig ? 1.25 : 1.0;

    // Membrane thump
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isBig ? 165 : 185, t0);
    osc.frequency.exponentialRampToValueAtTime(isBig ? 54 : 66, t0 + 0.16);
    g.gain.setValueAtTime(0.45 * scale, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + 0.24);

    // Warm sub body resonance
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isBig ? 96 : 112, t0);
    sub.frequency.exponentialRampToValueAtTime(48, t0 + 0.24);
    sg.gain.setValueAtTime(0.32 * scale, t0);
    sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
    sub.connect(sg);
    sg.connect(this.sfxBus);
    sub.start(t0);
    sub.stop(t0 + 0.28);

    // Bachi impact transient
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 620;
    flt.Q.value = 1.2;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24 * scale, t0);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.045);
    n.connect(flt);
    flt.connect(ng);
    ng.connect(this.sfxBus);
    n.start(t0);
    n.stop(t0 + 0.06);
  }

  // Authentic Taiko KA (crisp wooden rim strike)
  playKa(isBig = false) {
    const ctx = this.ensure();
    const t0 = ctx.currentTime;
    const scale = isBig ? 1.22 : 1.0;

    // Dual woody rim overtones
    [980, 1780].forEach((f, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = idx === 0 ? 'triangle' : 'square';
      o.frequency.setValueAtTime(f, t0);
      o.frequency.exponentialRampToValueAtTime(f * 0.84, t0 + 0.085);
      g.gain.setValueAtTime((idx === 0 ? 0.26 : 0.12) * scale, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
      o.connect(g);
      g.connect(this.sfxBus);
      o.start(t0);
      o.stop(t0 + 0.11);
    });

    // Sharp stick click
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 2600;
    flt.Q.value = 2.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.28 * scale, t0);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
    n.connect(flt);
    flt.connect(ng);
    ng.connect(this.sfxBus);
    n.start(t0);
    n.stop(t0 + 0.055);
  }

  playFeverChime() {
    const ctx = this.ensure();
    const t0 = ctx.currentTime;
    [587.33, 783.99, 1046.5, 1174.66].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t0 + i * 0.055);
      g.gain.setValueAtTime(0.16, t0 + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.055 + 0.25);
      o.connect(g);
      g.connect(this.sfxBus);
      o.start(t0 + i * 0.055);
      o.stop(t0 + i * 0.055 + 0.28);
    });
  }
}
