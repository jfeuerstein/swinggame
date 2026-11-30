// WebAudio wrapper: one-shot SFX, looping music with crossfades and a
// synthesised wind bed that follows the hero's speed.  Everything is created
// lazily after the first user gesture (required on iOS).
const SFX = ['attach', 'release', 'twang', 'dash', 'dive', 'zip', 'land', 'slam', 'jump', 'strike', 'impact', 'explode', 'bigboom', 'shot', 'hurt', 'coin', 'signal',
  'perfect', 'heal', 'ring', 'tierUp', 'call', 'start', 'success', 'fail', 'mod', 'click', 'back', 'tab', 'deny', 'upgrade', 'zap', 'splash', 'landmark', 'levelup', 'beep', 'equip'];
const MUSIC = { menu: 'menu', action1: 'action1', action2: 'action2', boss: 'boss' };

export class AudioEngine {
  constructor(save) {
    this.save = save;
    this.ctx = null; this.buffers = {}; this.musicBuffers = {}; this.loading = {};
    this.current = null; this.currentName = null; this.wantMusic = null;
    this.lastPlay = {};
    const unlock = () => { this.init(); if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); };
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, unlock, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else this.ctx.resume().catch(() => {});
    });
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.connect(c.destination);
    this.sfxGain = c.createGain(); this.sfxGain.connect(this.master);
    this.musicGain = c.createGain(); this.musicGain.connect(this.master);
    this.applyVolumes();
    for (const n of SFX) this._load('assets/audio/sfx/' + n + '.mp3').then((b) => { if (b) this.buffers[n] = b; });
    // wind: filtered noise whose loudness and brightness follow speed
    const len = c.sampleRate * 2, nb = c.createBuffer(1, len, c.sampleRate), d = nb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = last * 6; }
    const src = c.createBufferSource(); src.buffer = nb; src.loop = true;
    this.windFilter = c.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 400; this.windFilter.Q.value = 0.6;
    this.windGain = c.createGain(); this.windGain.gain.value = 0;
    src.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.sfxGain);
    src.start();
    // line strain: a low hum that rises with the load on the tether
    this.strainOsc = c.createOscillator(); this.strainOsc.type = 'sawtooth'; this.strainOsc.frequency.value = 55;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 210; lp.Q.value = 2.5;
    this.strainGain = c.createGain(); this.strainGain.gain.value = 0;
    this.strainOsc.connect(lp); lp.connect(this.strainGain); this.strainGain.connect(this.sfxGain);
    this.strainOsc.start();
    if (this.wantMusic) this.music(this.wantMusic);
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.save.data.settings;
    this.sfxGain.gain.value = s.sfx; this.musicGain.gain.value = s.music * 0.55;
  }

  async _load(url) {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      return await new Promise((ok) => this.ctx.decodeAudioData(buf, ok, () => ok(null)));
    } catch (e) { return null; }
  }

  play(name, vol = 1, rate = 1) {
    const c = this.ctx, b = this.buffers[name];
    if (!c || !b || c.state !== 'running') return;
    const now = c.currentTime;
    if (this.lastPlay[name] && now - this.lastPlay[name] < 0.035) return;    // avoid stacking identical hits
    this.lastPlay[name] = now;
    const src = c.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(g); g.connect(this.sfxGain); src.start();
  }

  /** Crossfade to a music loop by name (menu | action1 | action2 | boss | null). */
  async music(name) {
    this.wantMusic = name;
    if (!this.ctx) return;
    if (name === this.currentName) return;
    this.currentName = name;
    const c = this.ctx, old = this.current;
    if (old) { old.gain.gain.setTargetAtTime(0, c.currentTime, 0.5); setTimeout(() => { try { old.src.stop(); } catch (e) { /* already stopped */ } }, 2500); this.current = null; }
    if (!name) return;
    if (!this.musicBuffers[name]) {
      if (!this.loading[name]) this.loading[name] = this._load('assets/audio/music/' + MUSIC[name] + '.mp3');
      this.musicBuffers[name] = await this.loading[name];
    }
    const b = this.musicBuffers[name];
    if (!b || this.currentName !== name) return;
    const src = c.createBufferSource(); src.buffer = b; src.loop = true;
    const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(1, c.currentTime, 0.8);
    src.connect(g); g.connect(this.musicGain); src.start();
    this.current = { src, gain: g };
  }

  /** Per-frame: load on the tether in g (0 when not swinging) drives the strain hum. */
  strain(g) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.strainGain.gain.setTargetAtTime(Math.min(0.2, Math.max(0, (g - 1.15) * 0.075)), t, 0.06);
    this.strainOsc.frequency.setTargetAtTime(46 + g * 15, t, 0.08);
  }

  /** Per-frame: speed in m/s drives the wind bed. */
  wind(speed, airborne) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const k = Math.min(1, Math.max(0, (speed - 6) / 50));
    this.windGain.gain.setTargetAtTime(k * (airborne ? 0.5 : 0.2), t, 0.15);
    this.windFilter.frequency.setTargetAtTime(280 + k * 1300, t, 0.2);
  }
}
