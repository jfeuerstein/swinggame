// WebAudio wrapper: one-shot SFX, music with crossfades, a synthesised wind bed
// that follows the hero's speed and a city bed (traffic rumble, the odd distant
// horn) that follows the listener's height above the street.  Everything is
// created lazily after the first user gesture (required on iOS).
//
// Music is decoded on demand and only the tracks in use stay decoded (a minute of
// decoded stereo is ~20 MB, so keeping every track resident would cost ~80 MB on
// a phone).  Decoded buffers rather than streamed media elements keep the loops
// gapless and avoid per-element autoplay rules on iOS.
const SFX = [
  'attach',
  'release',
  'twang',
  'dash',
  'dive',
  'zip',
  'land',
  'slam',
  'jump',
  'impact',
  'explode',
  'bigboom',
  'hurt',
  'coin',
  'signal',
  'perfect',
  'ring',
  'tierUp',
  'call',
  'start',
  'success',
  'fail',
  'mod',
  'click',
  'back',
  'tab',
  'deny',
  'upgrade',
  'zap',
  'splash',
  'landmark',
  'levelup',
  'beep',
  'equip',
];
// the open city rotates through tracks with quiet stretches between them; nights lean calmer
const ROAM = { day: ['action1', 'action2'], night: ['menu', 'action1'] };
/**
 * Each district's shift music: which track, at what speed (a few per cent either way, so a district has its own
 * tempo and key), how it is coloured (the brightest it gets, and how much low end is shaved off: the photocopied
 * Downtown is thin and gritty, FiDi's engraving a little dark), and the voice of the tempo layer's stab.
 */
export const DISTRICT_MUSIC = {
  midtown: { track: 'action1', rate: 1, top: 18000, low: 30, wave: 'sawtooth', root: 392 },
  chelsea: { track: 'action2', rate: 1, top: 16000, low: 60, wave: 'square', root: 440 },
  downtown: { track: 'action2', rate: 1.06, top: 6500, low: 220, wave: 'square', root: 330 },
  fidi: { track: 'action1', rate: 0.94, top: 9000, low: 40, wave: 'triangle', root: 349 },
  uptown: { track: 'action1', rate: 0.97, top: 12000, low: 30, wave: 'sine', root: 523 },
  harlem: { track: 'action2', rate: 0.96, top: 14000, low: 30, wave: 'sawtooth', root: 294 },
};
/**
 * How the music builds with the multiplier (the run's tier, 1..5) in a shift: at ×1 it is held back behind a
 * low-pass, the treble opens at ×2 and ×3, and at ×4 and ×5 the track itself pushes on a little.  The tempo layer
 * (the hits on the hero's own rhythm) also comes in from ×2, so a hot streak sounds like one.
 */
const FLOW_TOP = [0, 1500, 3800, 1, 1, 1],
  FLOW_RATE = [0, 1, 1, 1, 1.02, 1.04];

export class AudioEngine {
  constructor(save) {
    this.save = save;
    this.ctx = null;
    this.buffers = {};
    this.musicBuffers = {};
    this.loading = {};
    this.current = null;
    this.currentName = null;
    this.wantMusic = null;
    this.wantOpts = {};
    this.token = 0;
    this.sceneName = null;
    this.roam = null;
    this.colour = null; // the district's DISTRICT_MUSIC while a shift is on
    this.flowTier = 0; // the multiplier the music is building with (0: not building)
    this.hornT = 8;
    this.lastPlay = {};
    const unlock = () => {
      this.init();
      this.resume();
    };
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, unlock, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend().catch(() => {});
      else this.resume();
    });
    // mix with whatever else is playing and respect the silent switch (iOS 17+)
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    } catch (e) {
      /* not supported */
    }
  }

  /** True while the context is actually producing sound (not suspended or interrupted). */
  get live() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Resume after a suspend or an iOS interruption (a call, Siri): any state that is not running. */
  resume() {
    if (this.ctx && this.ctx.state !== 'running' && !document.hidden) this.ctx.resume().catch(() => {});
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.connect(c.destination);
    this.sfxGain = c.createGain();
    this.sfxGain.connect(this.master);
    this.musicGain = c.createGain();
    this.musicGain.connect(this.master);
    // the music's colour: a high-pass and a low-pass the tracks run through, set by the district and the multiplier
    this.musicLow = c.createBiquadFilter();
    this.musicLow.type = 'highpass';
    this.musicLow.frequency.value = 20;
    this.musicTop = c.createBiquadFilter();
    this.musicTop.type = 'lowpass';
    this.musicTop.frequency.value = 20000;
    this.musicTop.Q.value = 0.5;
    this.musicLow.connect(this.musicTop);
    this.musicTop.connect(this.musicGain);
    this.applyVolumes();
    for (const n of SFX)
      this._load('assets/audio/sfx/' + n + '.mp3').then((b) => {
        if (b) this.buffers[n] = b;
      });
    // wind: filtered noise whose loudness and brightness follow speed
    const len = c.sampleRate * 2,
      nb = c.createBuffer(1, len, c.sampleRate),
      d = nb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.04 * w) / 1.04;
      d[i] = last * 6;
    }
    const src = c.createBufferSource();
    src.buffer = nb;
    src.loop = true;
    this.windFilter = c.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 0.6;
    this.windGain = c.createGain();
    this.windGain.gain.value = 0;
    src.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.sfxGain);
    src.start();
    // line strain: a low hum that rises with the load on the tether
    this.strainOsc = c.createOscillator();
    this.strainOsc.type = 'sawtooth';
    this.strainOsc.frequency.value = 55;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 210;
    lp.Q.value = 2.5;
    this.strainGain = c.createGain();
    this.strainGain.gain.value = 0;
    this.strainOsc.connect(lp);
    lp.connect(this.strainGain);
    this.strainGain.connect(this.sfxGain);
    this.strainOsc.start();
    this._cityBed();
    // white noise for the synthesised hits below (cloth, wings, steam, rain, the tempo's hats)
    const wn = c.createBuffer(1, c.sampleRate, c.sampleRate),
      wd = wn.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.noise = wn;
    // rain: a hiss whose level follows the shower
    const rs = c.createBufferSource();
    rs.buffer = wn;
    rs.loop = true;
    const rf = c.createBiquadFilter();
    rf.type = 'highpass';
    rf.frequency.value = 2400;
    this.rainGain = c.createGain();
    this.rainGain.gain.value = 0;
    rs.connect(rf);
    rf.connect(this.rainGain);
    this.rainGain.connect(this.sfxGain);
    rs.start();
    // a Halcyon drone's propellers: two detuned saws through a band, chopped by the blades, panned to where it is
    const hum = c.createGain();
    hum.gain.value = 0;
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1100;
    band.Q.value = 0.9;
    const chop = c.createGain();
    chop.gain.value = 0.6;
    const lfo = c.createOscillator(),
      lfoAmt = c.createGain();
    lfo.frequency.value = 31;
    lfoAmt.gain.value = 0.4;
    lfo.connect(lfoAmt);
    lfoAmt.connect(chop.gain);
    this.humOsc = [];
    for (const f of [196, 199.5]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(band);
      o.start();
      this.humOsc.push(o);
    }
    band.connect(chop);
    chop.connect(hum);
    this.humPan = c.createStereoPanner ? c.createStereoPanner() : null;
    if (this.humPan) {
      hum.connect(this.humPan);
      this.humPan.connect(this.sfxGain);
    } else hum.connect(this.sfxGain);
    lfo.start();
    this.humGain = hum;
    // the tempo layer: what back-to-back perfect releases add over the music, a bus that swells with the level
    this.tempoBus = c.createGain();
    this.tempoBus.gain.value = 0;
    this.tempoBus.connect(this.musicGain);
    if (this.wantMusic) this.music(this.wantMusic, this.wantOpts);
  }

  /** A burst of filtered noise: cloth slapping, wings, a hiss. */
  _noise(vol, f, q, dur, type = 'bandpass', out = null, at = 0) {
    const c = this.ctx;
    if (!c || !this.noise || c.state !== 'running') return;
    const t = c.currentTime + at,
      src = c.createBufferSource(),
      fl = c.createBiquadFilter(),
      g = c.createGain();
    src.buffer = this.noise;
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(fl);
    fl.connect(g);
    g.connect(out || this.sfxGain);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }
  /** A short pitched hit (sine or triangle with a fast drop): the tempo's kick and bass. */
  _tone(vol, f0, f1, dur, type = 'sine', out = null) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime,
      o = c.createOscillator(),
      g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(out || this.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** A cab you have landed on leans on its horn. */
  honk(level = 0.09) {
    if (this.live && this.hornBus) this._horn(level);
  }
  /** Washing slapping past on a line. */
  slap(k = 1) {
    if (this.live) this._noise(0.16 * k, 900 + Math.random() * 500, 0.9, 0.07);
  }
  /** A flock going up: a ripple of wing claps. */
  flap(n = 6) {
    if (!this.live) return;
    for (let i = 0; i < n; i++)
      this._noise(0.1 + Math.random() * 0.06, 1500 + Math.random() * 900, 1.4, 0.05, 'bandpass', null, i * (0.035 + Math.random() * 0.03));
  }
  /** Steam under you. */
  steam() {
    if (this.live) this._noise(0.12, 3200, 0.5, 0.5, 'highpass');
  }
  /** 0..1: how hard it is raining. */
  rain(k) {
    if (this.live && this.rainGain) this.rainGain.gain.setTargetAtTime(k * 0.13, this.ctx.currentTime, 0.8);
  }
  /** The nearest Halcyon drone: how loud (0..1), where (-1 left .. 1 right), and how hard it is flying (0..1). */
  drone(level, pan = 0, push = 0.5) {
    if (!this.live || !this.humGain) return;
    const t = this.ctx.currentTime;
    this.humGain.gain.setTargetAtTime(level * 0.09, t, 0.12);
    if (this.humPan) this.humPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.08);
    const f = 180 + push * 60;
    this.humOsc[0].frequency.setTargetAtTime(f, t, 0.3);
    this.humOsc[1].frequency.setTargetAtTime(f * 1.018, t, 0.3);
  }
  /** The tempo (0..4): the layer over the music grows with it, and with the multiplier in a shift (flow()). */
  tempo(level) {
    this.heroTempo = level;
    this._tempoLevel();
  }
  _tempoLevel() {
    const level = Math.max(this.heroTempo || 0, this.flowTier > 1 ? Math.min(4, this.flowTier - 1) : 0);
    if (level === this.tempoLevel) return;
    this.tempoLevel = level;
    if (this.live && this.tempoBus) this.tempoBus.gain.setTargetAtTime(level ? 0.5 + level * 0.25 : 0, this.ctx.currentTime, 0.2);
  }

  /** The multiplier (1..5) the shift's music builds with; 0 lets it play as recorded. */
  flow(tier) {
    if (tier === this.flowTier) return;
    this.flowTier = tier;
    this._colour();
    this._tempoLevel();
  }
  /** The last minute of a shift: the music picks its feet up. */
  hurry(on) {
    if (!!this.hurried === on) return;
    this.hurried = on;
    this._colour();
  }
  /** Set the music's filters and speed for the district and the multiplier. */
  _colour(now = false) {
    if (!this.ctx || !this.musicTop) return;
    const c = this.ctx,
      d = this.colour,
      k = this.flowTier,
      ease = now ? 0.01 : 0.6;
    const top = d ? (k && FLOW_TOP[k] > 1 ? Math.min(d.top, FLOW_TOP[k]) : d.top) : 20000;
    this.musicTop.frequency.setTargetAtTime(top, c.currentTime, ease);
    this.musicLow.frequency.setTargetAtTime(d ? d.low : 20, c.currentTime, ease);
    const cur = this.current;
    if (cur && cur.src.playbackRate)
      cur.src.playbackRate.setTargetAtTime((d && cur.name === d.track ? d.rate : 1) * (FLOW_RATE[k] || 1) * (this.hurried ? 1.07 : 1), c.currentTime, 1.2);
  }
  /**
   * The tempo's hits, played on the hero's own rhythm rather than the track's: a hat on every release from the first
   * beat, a kick on every catch from the second, a bass note at the bottom of the arc from the third, a stab on every
   * perfect release at the top.
   */
  beat(kind) {
    const L = this.tempoLevel || 0,
      out = this.tempoBus;
    if (!this.live || !L || !out) return;
    if (kind === 'release') this._noise(0.35, 8000, 0.8, 0.06, 'highpass', out);
    if (kind === 'catch' && L >= 2) this._tone(0.7, 140, 45, 0.22, 'sine', out);
    if (kind === 'bottom' && L >= 3) this._tone(0.35, 98 * (1 + (L > 3 ? 0.5 : 0)), 96, 0.3, 'triangle', out);
    if (kind === 'perfect' && L >= 4) {
      // a major triad on the district's root, in the district's voice
      const v = this.colour || { root: 392, wave: 'sawtooth' };
      for (const f of [v.root, v.root * 1.26, v.root * 1.498]) this._tone(v.wave === 'sine' ? 0.2 : 0.12, f, f * 0.99, 0.32, v.wave, out);
      this._noise(0.3, 1800, 0.7, 0.14, 'bandpass', out);
    }
  }

  /** The city underneath you: a deep traffic rumble plus a thin distant hiss, and a bus for the odd horn. */
  _cityBed() {
    const c = this.ctx,
      len = c.sampleRate * 4,
      nb = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = nb.getChannelData(ch);
      let b = 0;
      for (let i = 0; i < len; i++) {
        b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = b * 3.5;
      }
      // blend the loop seam so the bed never clicks
      for (let i = 0; i < 2048; i++) {
        const k = i / 2048;
        d[i] = d[i] * k + d[len - 2048 + i] * (1 - k);
      }
    }
    const src = c.createBufferSource();
    src.buffer = nb;
    src.loop = true;
    src.loopEnd = (len - 2048) / c.sampleRate;
    const rumble = c.createBiquadFilter();
    rumble.type = 'lowpass';
    rumble.frequency.value = 240;
    rumble.Q.value = 0.4;
    const hiss = c.createBiquadFilter();
    hiss.type = 'bandpass';
    hiss.frequency.value = 1100;
    hiss.Q.value = 0.5;
    const hissGain = c.createGain();
    hissGain.gain.value = 0.18;
    this.cityGain = c.createGain();
    this.cityGain.gain.value = 0;
    src.connect(rumble);
    rumble.connect(this.cityGain);
    src.connect(hiss);
    hiss.connect(hissGain);
    hissGain.connect(this.cityGain);
    this.cityGain.connect(this.sfxGain);
    src.start();
    // horns bounce off the avenues: a short filtered echo
    this.hornBus = c.createGain();
    this.hornBus.gain.value = 1;
    const dl = c.createDelay(1),
      fb = c.createGain(),
      dlp = c.createBiquadFilter();
    dl.delayTime.value = 0.21;
    fb.gain.value = 0.28;
    dlp.type = 'lowpass';
    dlp.frequency.value = 1500;
    this.hornBus.connect(this.sfxGain);
    this.hornBus.connect(dl);
    dl.connect(dlp);
    dlp.connect(fb);
    fb.connect(dl);
    dlp.connect(this.sfxGain);
  }

  _horn(level) {
    const c = this.ctx,
      t = c.currentTime + 0.02,
      f = 330 + Math.random() * 140,
      honks = Math.random() < 0.35 ? 2 : 1;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900 + Math.random() * 700;
    const g = c.createGain();
    g.gain.value = 0;
    let out = g;
    if (c.createStereoPanner) {
      const pan = c.createStereoPanner();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      g.connect(pan);
      out = pan;
    }
    out.connect(this.hornBus);
    const oscs = [f, f * 1.26].map((fr) => {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = fr;
      o.connect(lp);
      return o;
    });
    lp.connect(g);
    let at = t;
    for (let i = 0; i < honks; i++) {
      const dur = i === 0 && honks === 1 ? 0.35 + Math.random() * 0.4 : 0.16;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(level, at + 0.025);
      g.gain.setValueAtTime(level, at + dur);
      g.gain.linearRampToValueAtTime(0, at + dur + 0.05);
      at += dur + 0.12;
    }
    for (const o of oscs) {
      o.start(t);
      o.stop(at + 0.1);
    }
    oscs[0].onended = () => {
      lp.disconnect();
      g.disconnect();
      if (out !== g) out.disconnect();
    };
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.save.data.settings;
    this.sfxGain.gain.value = s.sfx;
    this.musicGain.gain.value = s.music * 0.55;
  }

  async _load(url) {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      return await new Promise((ok) => this.ctx.decodeAudioData(buf, ok, () => ok(null)));
    } catch (e) {
      return null;
    }
  }

  play(name, vol = 1, rate = 1) {
    const c = this.ctx,
      b = this.buffers[name];
    if (!c || !b || c.state !== 'running') return;
    const now = c.currentTime;
    if (this.lastPlay[name] && now - this.lastPlay[name] < 0.035) return; // avoid stacking identical hits
    this.lastPlay[name] = now;
    const src = c.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(g);
    g.connect(this.sfxGain);
    src.start();
  }

  // ------------------------------------------------------------------ music

  /** What the music is doing: 'menu', 'shift' (opts.track), 'roam' (a rotation with quiet stretches) or null. */
  setScene(name, opts = {}) {
    this.sceneName = name;
    this.roam = null;
    this.preload = null;
    // a shift plays its district's track in its colour and builds with the multiplier; everything else as recorded
    this.colour = (name === 'shift' && DISTRICT_MUSIC[opts.district]) || null;
    this.flowTier = 0;
    this._tempoLevel();
    this._colour();
    if (name === 'menu') this.music('menu');
    else if (name === 'shift') this.music(opts.track || (this.colour && this.colour.track) || 'action1');
    else if (name === 'roam') {
      // straight into a track as you arrive (crossfading out of the hub's), then the city gets its quiet stretches
      const idx = Math.floor(Math.random() * 2),
        first = ROAM.day[idx];
      this.roam = { gap: 0, idx: idx + 1, last: first, loops: 2, job: false };
      this.music(first, { fadeIn: 2 });
    } else this.music(null);
  }

  /** Crossfade to a looping track by name (menu | action1 | action2 | boss), or fade to silence with null. */
  music(name, opts = {}) {
    this.wantMusic = name;
    this.wantOpts = opts;
    if (!this.ctx) return;
    if (name === this.currentName) return;
    const token = ++this.token; // a newer request always wins, however the loads finish
    this.currentName = name;
    this._fadeOut(opts.fadeOut ?? 1.6);
    if (!name) {
      this._evict();
      return;
    }
    this._buffer(name).then((b) => {
      if (!b || token !== this.token || !this.ctx) return;
      const c = this.ctx,
        src = c.createBufferSource();
      src.buffer = b;
      src.loop = true;
      const g = c.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(1, c.currentTime, (opts.fadeIn ?? 1.6) / 4);
      src.connect(g);
      g.connect(this.musicLow || this.musicGain);
      src.start();
      this.current = { src, gain: g, name, started: c.currentTime, dur: b.duration };
      this._colour(true);
      this._evict();
    });
  }

  _fadeOut(secs) {
    const old = this.current;
    if (!old) return;
    this.current = null;
    const c = this.ctx,
      now = c.currentTime;
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setValueAtTime(old.gain.gain.value, now);
    old.gain.gain.setTargetAtTime(0, now, secs / 4);
    setTimeout(
      () => {
        try {
          old.src.stop();
        } catch (e) {
          /* already stopped */
        }
        old.src.disconnect();
        old.gain.disconnect();
      },
      secs * 1000 + 600,
    );
  }

  _buffer(name) {
    if (this.musicBuffers[name]) return Promise.resolve(this.musicBuffers[name]);
    if (!this.loading[name]) {
      this.loading[name] = this._load('assets/audio/music/' + name + '.mp3').then((b) => {
        delete this.loading[name];
        if (b && (name === this.currentName || name === this.preload)) this.musicBuffers[name] = b;
        return b;
      });
    }
    return this.loading[name];
  }

  /** Let go of decoded tracks nobody is about to play (a fading-out source keeps its own buffer alive until it stops). */
  _evict() {
    for (const k of Object.keys(this.musicBuffers)) if (k !== this.currentName && k !== this.preload) delete this.musicBuffers[k];
  }

  /**
   * Per-frame.  `info`: { alt: listener height above the street (m), night: 0..1, job: a street job is running,
   * active: the city is on screen }.  Drives the city bed, the horns and the open-city music rotation.
   */
  tick(dt, info) {
    if (!this.live) return;
    const t = this.ctx.currentTime;
    const near = 1 - Math.min(1, Math.max(0, info.alt / 170));
    const bed = info.active ? (0.05 + 0.22 * near * near) * (1 - 0.45 * info.night) : 0;
    this.cityGain.gain.setTargetAtTime(bed, t, 0.4);
    if (info.active && info.alt < 90) {
      this.hornT -= dt * (1 - 0.6 * info.night);
      if (this.hornT <= 0) {
        this.hornT = 7 + Math.random() * 22;
        this._horn((0.02 + 0.05 * near) * (0.6 + Math.random() * 0.4));
      }
    }
    const r = this.roam;
    if (!r) return;
    if (info.job !== r.job) {
      // a street job swells into action music; finishing one lets the city settle again
      r.job = info.job;
      if (r.job) {
        r.last = r.last === 'action2' ? 'action1' : 'action2';
        this.music(r.last, { fadeIn: 1.2 });
      } else {
        this.music(null, { fadeOut: 3 });
        r.gap = 8;
      }
      return;
    }
    if (r.job) return;
    if (this.currentName) {
      // a roam track plays through a couple of times, then fades out across its last bars
      const cur = this.current;
      if (cur && cur.name === this.currentName && t - cur.started > cur.dur * r.loops - 3.5) {
        this.music(null, { fadeOut: 3.5 });
        r.gap = 25 + Math.random() * 35;
      }
      return;
    }
    r.gap -= dt;
    const list = info.night > 0.5 ? ROAM.night : ROAM.day;
    let name = list[r.idx % list.length];
    if (name === r.last) name = list[(r.idx + 1) % list.length];
    if (r.gap < 8 && this.preload !== name) {
      this.preload = name;
      this._buffer(name);
    } // decode ahead of time so the start is on cue
    if (r.gap <= 0) {
      r.idx++;
      r.last = name;
      r.loops = 2;
      this.preload = null;
      this.music(name, { fadeIn: 2.5 });
    }
  }

  /** Per-frame: load on the tether in g (0 when not swinging) drives the strain hum. */
  strain(g) {
    if (!this.live) return; // automation queued on a suspended context would pile up and play out at once on resume
    const t = this.ctx.currentTime;
    this.strainGain.gain.setTargetAtTime(Math.min(0.2, Math.max(0, (g - 1.15) * 0.075)), t, 0.06);
    this.strainOsc.frequency.setTargetAtTime(46 + g * 15, t, 0.08);
  }

  /** Per-frame: speed in m/s drives the wind bed. */
  wind(speed, airborne) {
    if (!this.live) return;
    const t = this.ctx.currentTime;
    const k = Math.min(1, Math.max(0, (speed - 6) / 50));
    this.windGain.gain.setTargetAtTime(k * (airborne ? 0.5 : 0.2), t, 0.15);
    this.windFilter.frequency.setTargetAtTime(280 + k * 1300, t, 0.2);
  }
}
