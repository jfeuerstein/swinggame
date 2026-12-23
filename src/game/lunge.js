// A drone that is being beaten does something about it.  Once a race, with the courier ahead and the door not yet in
// sight, it comes up beside them, winds up where it can be seen and heard, and cuts across in front.  Any flick of the
// thumb gets out of its way (a boost, a dive, a trick: whatever the moment calls for, on a line or off one), and it goes
// wide and loses time; the later the flick the wider it goes.  Nobody there to flick, and it is through, and has gained some.
//
// It stands in for a hidden rubber band: a drone well behind used to find a few per cent more, a little at a time,
// where nobody could see it or answer it.
import { clamp } from '../core/util.js';

export const LUNGE = {
  wind: 1.25, // seconds it winds up for, beside the courier, before it goes
  late: 0.45, // and how near the end of that a flick has to be to be a perfect one
  dodge: 1, // seconds it loses to a flick,
  perfect: 2.5, // to one at the last moment,
  hit: 2, // and what it gains with none
  lead: [1.2, 9], // it is behind by this much (seconds): not when it is winning, nor when it is beaten
  from: 0.7, // how much of its way it still has to go: somewhere between these,
  to: 0.3,
  near: 45, // metres from the courier
  rest: 6, // seconds between the two an ace has in it
  sharp: { wind: 0.65, late: 0.3, hit: 3 }, // the same three where the district has sharp elbows (campaign.js TERMS)
  new: 2, // the first few a courier ever meets are met in slow motion
};

export class Lunge {
  constructor(run) {
    this.run = run;
    this.on = null; // the one coming at them now: { r: its racer, e: its body, t: seconds in }
    run._hooks.push(run.player.on('flick', (ev) => this._flick(ev)));
  }

  /** `r`: the racer they are up against (null: none), `e`: its body, `most`: how many it has in it for one race, `sharp`: with less warning, and worse. */
  update(dt, r, e, most = 1, sharp = false) {
    this.is = sharp ? LUNGE.sharp : LUNGE;
    if (this.on && (this.on.r !== r || !r.free || !r.racing || r.held > 0)) this._off(); // (out of sight, knocked down or about to be, or the race is over)
    if (this.on) {
      const L = this.on;
      L.t += dt;
      r.cut = L.t / this.is.wind;
      e.flare = clamp(r.cut, 0.15, 1);
      if (L.t >= this.is.wind) this._through();
    } else if (r && this._ready(r, most)) this._start(r, e);
    const p = this.run.player;
    p.lungeAt = this.on ? r.pos : null; // the move sign (src/player/cues.js)
    p.lungeNear = this.on ? clamp(this.on.t / (this.is.wind - this.is.late), 0, 1) : 0; // how near it is to the moment for a perfect one,
    p.lungeLate = !!this.on && this.is.wind - this.on.t <= this.is.late; // and whether that is now
  }

  _ready(r, most) {
    const p = this.run.player,
      g = this.run.game,
      n = r.lunges || 0,
      left = r.left / r.time;
    if (n >= most || !r.free || !r.racing || r.held > 0 || p.doorAt || this.run.hush > 0 || g.slowT > 0) return false;
    if (p.mode !== 'air' && p.mode !== 'swing' && p.mode !== 'wall') return false;
    if (r.margin < LUNGE.lead[0] || r.margin > LUNGE.lead[1] || r.t < (r.lungeT || 0)) return false;
    // where on the way it does it is its own, and never the same twice running; a second one comes later on
    r.lungeAt ??= LUNGE.to + 0.12 + (LUNGE.from - LUNGE.to - 0.12) * ((r.time * 7.31) % 1);
    if (left > (n ? 0.45 : r.lungeAt) || left < (n ? 0.2 : LUNGE.to)) return false;
    const q = r.pos;
    return Math.hypot(q.x - p.pos.x, q.y - p.pos.y, q.z - p.pos.z) < LUNGE.near;
  }

  _start(r, e) {
    const g = this.run.game,
      seen = this.run.save.data.cues?.dodge || 0;
    this.on = { r, e, t: 0 };
    r.lunges = (r.lunges || 0) + 1;
    this.run.stat.lunges = (this.run.stat.lunges || 0) + 1;
    g.audio.play('beep', 0.7, 1.5);
    g.haptic(25);
    if (seen < LUNGE.new) g.slowmo(0.45, this.is.wind * 0.8);
  }

  /** Over, one way or the other: `at` seconds until it could come again. */
  _off(way = 0) {
    const { r, e } = this.on;
    e.flare = 0;
    r.cut = 0;
    r.dart(way);
    r.lungeT = r.t + LUNGE.rest;
    this.on = null;
    this.run.player.lungeAt = null;
  }

  _flick(ev) {
    if (!this.on) return;
    const run = this.run,
      g = run.game,
      { r, t } = this.on;
    // a boost with the drone picked out goes straight at it: that is a knock, and worth more (src/game/knock.js)
    if (ev === 'boost' && run.knocker.lock?.pos === r.pos) return this._off();
    const late = this.is.wind - t <= this.is.late,
      by = (late ? LUNGE.perfect : LUNGE.dodge) * (run.mods.matador ? 2 : 1);
    this._off(-1);
    r.left += by;
    run.addFlow(late ? 12 : 6);
    run.stat.dodges = (run.stat.dodges || 0) + 1;
    if (run.mods.matador) run.player.dash = Math.min(run.player.stats.dashCharges, run.player.dash + 1);
    run.say((late ? 'Perfect dodge +' : 'Dodged +') + by + ' s', 1);
    g.audio.play(late ? 'perfect' : 'dash', 0.8, late ? 0.8 : 1.3);
    g.cam.kick = late ? 7 : 4;
    g.haptic(late ? 30 : 15);
    run.player.emit('dodge', late);
  }

  _through() {
    const run = this.run,
      g = run.game,
      { r } = this.on;
    this._off(1);
    r.left = Math.max(1.5, r.left - this.is.hit);
    run.addFlow(-8);
    run.say('Cut you up −' + this.is.hit + ' s', -1);
    g.audio.play('deny', 0.7, 0.9);
    g.cam.addShake(0.35);
    g.haptic(40);
  }
}
