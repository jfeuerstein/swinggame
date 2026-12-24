// One move handed on to the next.
// Mixed into Player (src/player/player.js): `this` is the hero.
//
// Some moves have hold of the hero for a moment: the line of a zip, the whip round a corner, the give of an awning.  What
// was asked for in the middle of one used to be thrown away, and you had to wait for it to end, see that it had, and ask
// again.  Now it is kept, and done the moment the move lets go; and where it is an answer to the move itself (jump, on the
// way up to a ledge) that is what it does.
import { clamp } from '../core/util.js';
import { _hit } from './physics.js';

export const CHAIN = {
  keep: 0.45, // how long something asked for is kept (seconds): longer, and it comes as a surprise
  stroke: 0.3, // a tap or a flick is over within this (seconds) of the thumb coming down: later, it is another
  press: 0.04, // after letting go of a line a thumb left down waits a beat for the next one, but a fresh press is asking for it: this long
};
/**
 * A pull on a line.  A tap goes to a ledge; with none about, the line goes to the buildings ahead and is pulled on: a tug
 * forward that holds them up, to get from the end of one move to the start of another.  It is not a way of getting about:
 * it brings them up to a speed that swinging beats, and there are two in it before they have to catch hold of something.
 */
const TUG = {
  max: 2, // how many, with nothing caught between them
  yaw: [0.3, 0.55, 0.85], // where it looks for something to pull on: how far to either side (radians),
  pitch: [0.12, 0.4], // and up
  near: 10, // the nearest that is any good, and
  far: 80, // the furthest (m)
  to: 29, // brings them up to this (m/s), or
  more: 4, // this much faster than they were,
  most: 34, // but no faster than this (somebody faster already only keeps what they have)
  up: [7, 2.5], // what the first does for their height, and the second (m/s)
  bend: 17, // how quickly it takes hold (1/s), and
  secs: 0.2, // for how long
};

export class ChainMoves {
  /** Something asked for in the middle of a move that cannot do it: kept, for when the move lets go. */
  _ask(ev, keep = CHAIN.keep) {
    this.asked = { ev, till: this.clock + keep };
  }
  /** Out of whatever it was: what was asked for in the middle of it is done now. */
  _answer(inp) {
    const a = this.asked;
    if (!a || (this.mode !== 'air' && this.mode !== 'ground')) return;
    this.asked = null;
    if (this.clock <= a.till) this._act(a.ev, inp);
  }
  /** The rhythm of the last releases carries on through this move (it used to fade through anything that was not a swing). */
  _keepBeat() {
    this.tempoT = 0;
  }

  // ------------------------------------------------------------------ a pull on a line
  /** Nothing to zip to: a tug on the buildings ahead.  False with none to pull on (over open water, or up above it all). */
  _tug() {
    if (this.tugs >= TUG.max) return false;
    const p = this.pos,
      fx = this.fx,
      fz = this.fz;
    let best = 0,
      at = null;
    for (const side of [this.lastSide, -this.lastSide])
      for (const yaw of TUG.yaw)
        for (const pitch of TUG.pitch) {
          const c = Math.cos(yaw),
            s = Math.sin(yaw) * side,
            cp = Math.cos(pitch);
          if (!this.city.raycast(p.x, p.y + 0.6, p.z, (fx * c - fz * s) * cp, Math.sin(pitch), (fz * c + fx * s) * cp, TUG.far, _hit, false)) continue;
          // the further on ahead of them the better
          const on = (_hit.x - p.x) * fx + (_hit.z - p.z) * fz;
          if (_hit.t < TUG.near || on <= best) continue;
          best = on;
          at = { x: _hit.x, y: _hit.y, z: _hit.z };
        }
    if (!at) return false;
    const v = this.vel,
      hs = Math.hypot(v.x, v.z),
      sp = Math.max(hs, Math.min(TUG.most, Math.max(TUG.to, hs + TUG.more)));
    this.tug = { ...at, t: 0, vx: fx * sp, vz: fz * sp, vy: Math.max(TUG.up[this.tugs], Math.min(v.y, 12)) };
    this.tugs++;
    this.diving = this.gliding = false;
    this.lineBlocked = false;
    this.lastSide = -this.lastSide; // (the next line goes to the other side, as after a swing)
    this.emit('tug', this.tug);
    return true;
  }
  /** The pull itself, over a few frames: all in one it was a jolt. */
  _tugging(h) {
    const g = this.tug,
      v = this.vel,
      k = 1 - Math.exp(-TUG.bend * h);
    v.x += (g.vx - v.x) * k;
    v.y += (g.vy - v.y) * k;
    v.z += (g.vz - v.z) * k;
    if ((g.t += h) >= TUG.secs) this.tug = null;
  }

  // ------------------------------------------------------------------ timing a launch
  /**
   * A thumb put down while a line hauls them up to a ledge.  Once the line has gone gold it is a jump off the ledge as they
   * get to it, timed, and worth more; before that it is only that they mean to be sprung off it.  The first press is the
   * one that counts: tapping away all the way up is not timing.
   */
  _zipPress() {
    const z = this.zipS;
    if (z.door || z.pressed) return;
    z.pressed = true;
    if (z.now) z.timed = z.go = true;
  }
  /** The thumb has just been put down: what it turns out to be (a tap, a flick, a hold) is known in a moment. */
  _thumbDown() {
    this.spent = -1;
    if (this.mode !== 'zip' || this.zipS.door) return;
    this._zipPress();
    this.spent = this.clock + CHAIN.stroke;
  }
  /** Something asked for on the way up to a ledge. */
  _zipAsk(ev, inp) {
    const z = this.zipS;
    if (ev === 'dive') {
      // let go of it, and down
      if (z.door) return;
      this._offLine(0.2);
      return this._act(ev, inp);
    }
    if (z.door) return ev === 'tap' ? undefined : this._ask(ev);
    // a tap or a flick up: off the ledge.  A swipe: off it, and into the trick
    this._zipPress();
    z.go = true;
    if (ev === 'trickL' || ev === 'trickR') this._ask(ev, 3);
  }
  /** Turned by the thumb on the way: the launch goes round with them. */
  _zipTurn(a) {
    const z = this.zipS;
    z.turned = clamp(z.turned + a, -1.2, 1.2);
  }
}
