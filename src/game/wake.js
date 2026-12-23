// The way back into a race.  A drone out in front of the courier leaves a wake behind it, and a courier on a line or in
// the air behind it is drawn on by it, harder the further behind they are, until the drone is near enough to be hit
// (src/game/knock.js).  Its trail reaches back to them for as long as it has hold of them.  Come down in the street or
// stop to climb and it lets go.
//
// It stands in for a hidden rubber band: a drone well in front used to dawdle, where nobody could see it, and nothing
// the courier did about being behind made any difference to it.
import { clamp } from '../core/util.js';

export const WAKE = {
  from: 0.8, // seconds behind at which it takes hold,
  full: 4, // and at which it pulls its hardest
  pull: 15, // m/s² at that
  top: 46, // m/s: as fast as it draws anybody
  far: 110, // metres behind the drone it reaches,
  near: 7, // and from how far
  cone: 0.45, // how nearly they have to be going the drone's way (the cosine)
  build: 7, // Flow a second, with Drafting
};

export class Wake {
  constructor(run) {
    this.run = run;
    this.k = 0; // how much hold it has of them, 0 to 1
    this.t = 0; // seconds it has had it
  }

  /** `r`: the racer they are up against (null: none), `e`: its body. */
  update(dt, r, e) {
    const p = this.run.player,
      fly = p.mode === 'air' || p.mode === 'swing' || p.mode === 'whip';
    let hold = 0,
      dx = 0,
      dz = 0;
    if (r && e && r.racing && !(r.down > 0) && !this.run.knocker.home && fly && !p.diving && !p.doorAt) {
      const behind = -r.margin;
      dx = r.pos.x - p.pos.x;
      dz = r.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz) || 1,
        v = Math.hypot(p.vel.x, p.vel.z) || 1;
      dx /= d;
      dz /= d;
      if (behind > WAKE.from && d < WAKE.far && d > WAKE.near && r.free && (p.vel.x * dx + p.vel.z * dz) / v > WAKE.cone)
        hold = clamp(behind / WAKE.full, 0.35, 1);
    }
    this.k += (hold - this.k) * Math.min(1, dt * (hold > this.k ? 4 : 7));
    if (this.k < 0.01) this.k = 0;
    this.t = hold ? this.t + dt : 0;
    if (this.e && this.e !== e) this.e.wake = 0;
    this.e = e;
    if (e) e.wake = this.k; // (its trail: src/game/entities.js)
    if (!hold) return;
    const along = p.vel.x * dx + p.vel.z * dz,
      more = this.run.mods.drafting ? 1.5 : 1,
      a = WAKE.pull * this.k * more * clamp((WAKE.top - along) / 8, 0, 1);
    p.vel.x += dx * a * dt;
    p.vel.z += dz * a * dt;
    if (this.run.mods.drafting) this.run.addFlow(WAKE.build * dt);
  }
}
