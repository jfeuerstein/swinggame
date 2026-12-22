// The playtest kit (docs/PLAYTEST.md).  A log of this session, kept in memory only: how each shift and showdown
// went, the frame rate every few seconds, errors, and the moments the tester flagged.  "Copy playtest notes" in More
// turns it, plus the device, the settings and the progress, into a block of plain text to paste into a message.
// Nothing leaves the phone unless the tester sends it.
//
// ?playtest adds a small flag button to the HUD: tap it the moment something is confusing, annoying or broken, and
// the notes say when and where (district, what the hero was doing, the shift's clock), to talk through afterwards.
import { BUILD } from '../version.js';
import { h } from './hud.js';

const MAX_FPS = 400, // samples, one every 3 s: twenty minutes
  MAX_ERR = 12,
  MAX_FLAGS = 40;

export class Playtest {
  constructor(game) {
    this.game = game;
    this.t0 = performance.now();
    this.runs = [];
    this.errors = [];
    this.flags = [];
    this.fps = [];
    this._t = this.t0;
    this._n = 0;
    this._worst = 0;
    this._last = this.t0;
    this.button = null;
  }

  /** The ?playtest flag button on the HUD (pointer events on it never reach the game). */
  showFlag(hudEl) {
    if (this.button) return;
    this.button = h('button', { id: 'ptflag', 'data-ui': true, 'aria-label': 'Flag this moment for the playtest notes' }, '⚑');
    this.button.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      this.flag();
      this.button.classList.remove('hit');
      void this.button.offsetWidth;
      this.button.classList.add('hit');
    });
    hudEl.append(this.button);
  }

  /** Once a display frame: the frame rate, sampled every three seconds while a run is on screen. */
  frame() {
    const now = performance.now();
    this._n++;
    this._worst = Math.max(this._worst, now - this._last);
    this._last = now;
    if (now - this._t < 3000) return;
    if (this.game.state === 'play' && !document.hidden) {
      this.fps.push({ fps: (this._n * 1000) / (now - this._t), worst: this._worst, scale: this.game.fps ? this.game.fps.scale : 1 });
      if (this.fps.length > MAX_FPS) this.fps.shift();
    }
    this._t = now;
    this._n = 0;
    this._worst = 0;
  }

  /** A run just ended (game.onRunEnd). */
  run(r) {
    const res = r.result || {},
      D = res.dispatch;
    this.runs.push({
      at: this._clock(),
      kind: r.roam ? 'open city' : r.showdown ? 'showdown' : r.daily ? 'daily shift' : 'shift',
      district: r.chapter ? r.chapter.name : '?',
      won: !!res.victory,
      why: res.reason || '',
      secs: Math.round(r.stat ? r.stat.time : 0),
      strikes: r.strikes || 0,
      d: D ? { delivered: D.delivered, late: D.late, broken: D.broken, streak: D.streak, last: D.last, pay: D.pay, photo: D.photo || 0 } : null,
      sd: res.showdown ? res.showdown.mine + '–' + res.showdown.theirs : '',
      freed: !!res.freed,
    });
  }

  /** An error (src/main.js reportError); one that repeats is counted, not listed again. */
  error(msg) {
    const m = String(msg).slice(0, 200),
      seen = this.errors.find((e) => e.m === m);
    if (seen) seen.n++;
    else if (this.errors.length < MAX_ERR) this.errors.push({ at: this._clock(), m, n: 1 });
  }

  /** The tester's flag: when, where and what the hero was doing. */
  flag() {
    if (this.flags.length >= MAX_FLAGS) return;
    const g = this.game,
      p = g.player,
      r = g.run,
      D = r && r.dispatch;
    const where = g.world && g.world.streets && p ? g.world.streets.describe(p.pos.x, p.pos.z) : '';
    const bits = [
      this._clock(),
      r ? (r.roam ? 'open city' : r.showdown ? 'showdown' : 'shift') + ' · ' + (r.chapter ? r.chapter.name : '') : g.state,
      D ? 'clock ' + Math.max(0, Math.round(D.clock)) + ' s, ' + D.bag.length + ' in the bag' : '',
      p ? p.mode + ' ' + Math.round(p.speed * 2.237) + ' mph, ' + Math.round(p.pos.y) + ' m up' : '',
      where || '',
    ].filter(Boolean);
    this.flags.push(bits.join(' · '));
    g.audio.play('tab', 0.5, 1.4);
    g.hud.toast('Flagged', 'Talk it through afterwards');
  }

  _clock() {
    const s = Math.round((performance.now() - this.t0) / 1000);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  /** The notes, as plain text. */
  notes() {
    const g = this.game,
      d = g.save.data,
      s = d.settings,
      c = g.renderer ? g.renderer.domElement : null;
    const freed = Object.entries(d.chapters || {})
      .filter(([, v]) => v && v.freed)
      .map(([k]) => k);
    const fpsList = this.fps.map((f) => f.fps).sort((a, b) => a - b),
      pct = (k) => (fpsList.length ? fpsList[Math.min(fpsList.length - 1, Math.floor(fpsList.length * k))].toFixed(0) : '–');
    const lines = [
      'SKYHOOK PLAYTEST NOTES',
      'Build ' + BUILD + ' · ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' · session ' + this._clock(),
      '',
      'DEVICE',
      navigator.userAgent,
      'Screen ' +
        screen.width +
        '×' +
        screen.height +
        ' · dpr ' +
        (devicePixelRatio || 1) +
        (c ? ' · canvas ' + c.width + '×' + c.height : '') +
        ' · touch ' +
        (navigator.maxTouchPoints || 0),
      'Installed: ' + (matchMedia('(display-mode: standalone)').matches ? 'yes' : 'no, in the browser'),
      '',
      'SETTINGS',
      [
        'quality ' + s.quality,
        'fps cap ' + (s.fpsCap || 'none'),
        'nav ' + s.nav,
        'motion ' + s.motion,
        'steer ' + s.sensitivity,
        s.lefty ? 'left thumb' : 'right thumb',
        'anim ' + s.anim,
        'sfx ' + Math.round(s.sfx * 100) + '% music ' + Math.round(s.music * 100) + '%',
      ].join(' · '),
      '',
      'PROGRESS',
      'Level ' +
        d.level +
        ' · ' +
        (d.stats ? d.stats.shifts : 0) +
        ' shifts ever · freed: ' +
        (freed.join(', ') || 'none') +
        ' · training ' +
        (s.tutorialDone ? 'done' : 'step ' + (s.tutorialStep || 0)),
      '',
      'FRAME RATE (in play, every 3 s)',
      fpsList.length ? 'median ' + pct(0.5) + ' · worst tenth ' + pct(0.1) + ' · lowest ' + pct(0) + ' · ' + fpsList.length + ' samples' : 'no samples yet',
      '',
      'THIS SESSION',
      ...(this.runs.length
        ? this.runs.map(
            (r) =>
              r.at +
              '  ' +
              r.kind +
              ', ' +
              r.district +
              ': ' +
              (r.won ? (r.freed ? 'won, freed it' : 'finished') : 'ended' + (r.why ? ' (' + r.why + ')' : '')) +
              ' · ' +
              r.secs +
              ' s' +
              (r.d
                ? ' · delivered ' + r.d.delivered + ', late ' + r.d.late + ', broken ' + r.d.broken + ', best streak ' + r.d.streak + ', pay ' + r.d.pay
                : '') +
              (r.sd ? ' · stops ' + r.sd : '') +
              (r.strikes ? ' · strikes ' + r.strikes : ''),
          )
        : ['no runs finished yet']),
      '',
      'FLAGGED MOMENTS',
      ...(this.flags.length ? this.flags : ['none (open the game with ?playtest for the flag button)']),
      '',
      'ERRORS',
      ...(this.errors.length ? this.errors.map((e) => e.at + '  ' + e.m + (e.n > 1 ? ' (×' + e.n + ')' : '')) : ['none']),
      '',
      'TESTER (fill in)',
      'What was the job, in your own words?',
      'When did you first feel in control of the swing?',
      'What did the drone on the card mean to you?',
      'One moment you liked, one you did not:',
      'Would you play another shift? Why?',
    ];
    return lines.join('\n');
  }
}
