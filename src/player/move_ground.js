// On foot: running, power slides, stepping down and mantling low walls.
// Mixed into Player (src/player/player.js): `this` is the hero.
import { clamp } from '../core/util.js';
import { STEP_DOWN, LIP, R, WALK, JOG, MANTLE, _res, _hit } from './physics.js';

/** Off the edge of a roof at a run: a leap, and not a fall.  (It went over like anything pushed off a table.) */
const LEAP = {
  from: 11, // at least this fast (m/s),
  drop: 6, // with at least this far down in front of them (m: down onto the next roof they only step),
  up: 7.5, // up (m/s), and
  on: 2, // on, by this much more than they were running
  rest: 0.28, // and a thumb left down takes no line before this (seconds): it is a leap first, and then a swing
};

export class GroundMoves {
  /** Flick down on the ground: drop into a fast, low slide (jump out of it for a long jump). */
  _powerSlide() {
    const v = this.vel,
      hs = Math.hypot(v.x, v.z);
    if (this.platform) return;
    const sp = Math.max(hs, Math.min(18, Math.max(hs + 5, 9)));
    const dx = hs > 1 ? v.x / hs : this.fx,
      dz = hs > 1 ? v.z / hs : this.fz;
    v.x = dx * sp;
    v.z = dz * sp;
    this.slideT = this.stats.slideTime * (1 + 0.6 * (this.wet || 0)); // a wet street slides further
    this.sliding = true;
    this.emit('slide', 'power');
  }

  /** Ground pace picks up from the speed you arrive with, so landing mid-run keeps you running. */
  _seedPace() {
    const hs = Math.hypot(this.vel.x, this.vel.z),
      st = this.stats;
    this.paceT = 0.3 + 0.75 * clamp((hs - 3.6) / Math.max(1, st.runSpeed - 3.6), 0, 1);
  }

  _ground(h, hold, inp) {
    const v = this.vel,
      p = this.pos,
      st = this.stats;
    this.groundTime += h;
    // Pace builds with the hold: the first instant is a careful step, then a jog that opens into a sprint
    // within half a second.  Pulling the thumb down holds it at a walk.
    this.paceT = hold ? this.paceT + h : Math.max(0, this.paceT - h * 3);
    const ramp = clamp((this.paceT - 0.15) / 0.42, 0, 1);
    let pace = this.paceT < 0.15 ? WALK : JOG + (st.runSpeed - JOG) * (1 - (1 - ramp) * (1 - ramp));
    if (inp.lift < -0.4) pace = Math.min(pace, WALK);
    // a hard sideways drag at the start of a press turns on the spot instead of walking a circle
    if (hold && this.paceT < 0.6) pace *= 1 - clamp((Math.abs(inp.steer) - 0.6) / 0.3, 0, 1);
    // a hard turn at a sprint gives up a little speed for a tighter carve
    pace *= 1 - 0.2 * clamp((Math.abs(inp.steer) - 0.85) / 0.15, 0, 1) * clamp((pace - 9) / 4, 0, 1);
    const hs = Math.hypot(v.x, v.z);
    if (this.slideT > 0) this.slideT -= h;
    // pressing again during a coasting slide gets you up and running at whatever speed is left
    if (this.sliding && this.slideT <= 0 && hold) this.sliding = false;
    if (this.sliding) {
      // low to the ground: little friction while the flick lasts, then a scrubbing stop; steering only bends it
      const nhs = Math.max(0, hs - (this.slideT > 0 ? 4.5 : 14 + 0.3 * hs) * (1 - 0.45 * (this.wet || 0)) * h);
      if (hs > 0.1) {
        const k = 1 - Math.exp(-2.5 * h);
        v.x += (this.fx * hs - v.x) * k;
        v.z += (this.fz * hs - v.z) * k;
      }
      const cur = Math.hypot(v.x, v.z) || 1;
      v.x *= nhs / cur;
      v.z *= nhs / cur;
      if (nhs < 2.5 && this.slideT <= 0) {
        this.sliding = false;
        if (!hold) {
          v.x = 0;
          v.z = 0;
        }
      } // the slide ends in a stop, not a shuffle
    } else if (hold && hs <= pace + 0.5) {
      // speeding up or cruising: follow the heading closely
      const k = 1 - Math.exp(-11 * h);
      v.x += (this.fx * pace - v.x) * k;
      v.z += (this.fz * pace - v.z) * k;
    } else {
      // arriving faster than the pace (a landing) runs the speed out; letting go plants the feet
      const target = hold ? pace : 0,
        nhs = Math.max(target, hs - (hold ? 6 : hs > 7 ? 24 : 34) * h);
      if (hold && hs > 0.1) {
        const dot = (v.x * this.fx + v.z * this.fz) / hs;
        if (dot < 0.98) {
          const k = 1 - Math.exp(-6 * h);
          v.x += (this.fx * hs - v.x) * k;
          v.z += (this.fz * hs - v.z) * k;
        }
      }
      const cur = Math.hypot(v.x, v.z) || 1;
      v.x *= nhs / cur;
      v.z *= nhs / cur;
    }
    // rolling out of a landing loses nothing for a moment
    if (this.rollT > 0) {
      const now = Math.hypot(v.x, v.z);
      if (now > 0.1 && now < hs) {
        v.x *= hs / now;
        v.z *= hs / now;
      }
    }
    v.y = 0;
    if (this.platform) {
      // standing on something that moves (a cab roof): ride it, step off the edge to leave
      const pf = this.platform;
      p.x += v.x * h;
      p.z += v.z * h;
      p.y = pf.top + R;
      if (Math.hypot(p.x - pf.x, p.z - pf.z) > pf.r) {
        this.platform = null;
        this.mode = 'air';
        this.airTime = 0;
        v.y = 1;
        this._exitSurface(hold);
      }
      return;
    }
    const y0 = p.y;
    p.x += v.x * h;
    p.z += v.z * h;
    p.y -= 0.25;
    const px = p.x,
      pz = p.z;
    this.city.collide(p, R, -1, _res);
    if (_res.wall) {
      // (in a slot between two buildings no wider than the body, the wall touched may be the one alongside or behind: somebody
      // who has been pushing for half a second means the one in front)
      if (
        hold &&
        this.pushT > 0.5 &&
        this.fx * _res.nx + this.fz * _res.nz >= -0.3 &&
        this.city.raycast(p.x, y0 + 0.5, p.z, this.fx, 0, this.fz, 1.5, _hit, false) &&
        _hit.prism
      ) {
        _res.wallPrism = _hit.prism;
        _res.nx = _hit.nx;
        _res.nz = _hit.nz;
      }
      const pr = _res.wallPrism,
        vn = v.x * _res.nx + v.z * _res.nz;
      const rise = pr ? pr.y1 - (y0 - R) : 0;
      // (a step is gone up by walking at it.  One being walked away from, down onto a lower roof, is still touched for a moment:
      // to be put back on top of it then was to run on the spot for as long as the thumb was down)
      if (pr && rise < LIP && rise > 0 && vn < 0 && !this.city.solidAt(px - _res.nx * R, pr.y1 + 1, pz - _res.nz * R)) {
        // (a lip no higher than a kerb, with no wall behind it, is walked over: the body is not stopped at its edge)
        p.set(px, y0, pz);
        _res.ground = true;
      } else if (pr && rise < 1.35 && pr.y1 > y0 - R && vn < 0) {
        p.y = pr.y1 + R;
        p.x -= _res.nx * 0.2;
        p.z -= _res.nz * 0.2;
        _res.ground = true;
        if (rise > 0.35) this.emit('stepup', rise); // the avatar eases the body up and hops it over
      } else if (hold && pr && rise < MANTLE && hs > 5 && this.fx * _res.nx + this.fz * _res.nz < -0.5 && this._mantle(pr, rise, _res.nx, _res.nz)) return;
      else if (
        hold &&
        pr &&
        pr.y1 - (y0 - R) >= 1.35 &&
        this.wallCooldown <= 0 &&
        (vn < -5 || (this.pushT += h) > 0.22) &&
        this.fx * _res.nx + this.fz * _res.nz < -0.3
      ) {
        // sprinting (or leaning) into a wall turns into a wall-run
        p.y = y0;
        this.speed = Math.hypot(v.x, v.z);
        this.pushT = 0;
        this._enterWall(_res.nx, _res.nz, pr, Math.min(vn, -6));
        this.wallKind = 'up';
        this.heading = Math.atan2(_res.nx, _res.nz);
        this.wallFromGround = true;
        this.vel.set(0, st.climbSpeed * 0.8, 0);
        return;
      } else if (vn < 0) {
        v.x -= vn * _res.nx;
        v.z -= vn * _res.nz;
      }
      this.pushGrace = 0.12;
    } else if ((this.pushGrace -= h) <= 0) this.pushT = 0; // pressing into a wall touches it only every few substeps: keep the push going between touches
    if (!_res.ground) {
      // a small drop (a lower roof tier, a step) is walked down, not fallen off
      const below = this.city.heightAt(p.x, p.z),
        drop = y0 - R - below;
      if (drop > 0 && drop < STEP_DOWN && this.city.heightAt(p.x + v.x * 0.05, p.z + v.z * 0.05) === below) {
        p.y = below + R;
        this.onRoof = below > 0.5;
        return;
      }
      // ran off an edge
      p.y = y0;
      this.mode = 'air';
      this.airTime = 0;
      this.modeTime = 0;
      const run = Math.hypot(v.x, v.z),
        leap = hold && !this.sliding && run > LEAP.from && drop > LEAP.drop && inp.lift > -0.4;
      v.y = leap ? LEAP.up : 1.5;
      if (leap) {
        v.x *= 1 + LEAP.on / run;
        v.z *= 1 + LEAP.on / run;
        this.floatT = 0.3;
      }
      this.swingLock = leap ? LEAP.rest : 0.1;
      // Stepping off an edge is not a request to swing.  Only a committed run
      // off a roof carries the hold into a line; otherwise press again.
      this._exitSurface(hold);
      this.emit('ledge', leap);
    } else this.onRoof = _res.roof;
  }

  /** Running at a wall about chest height: hop straight up onto it and keep going, instead of climbing it. */
  _mantle(pr, rise, nx, nz) {
    const p = this.pos,
      v = this.vel,
      d = R + 0.6;
    const x = p.x - nx * d,
      z = p.z - nz * d;
    if (Math.abs(this.city.heightAt(x, z) - pr.y1) > 0.3 || this.city.solidAt(x, pr.y1 + 1.4, z)) return false;
    p.set(x, pr.y1 + R, z);
    const k = 0.85;
    v.x *= k;
    v.z *= k;
    v.y = 0;
    // keep only the part of the run that is not straight into the wall we just topped
    this.onRoof = true;
    this.sliding = false;
    this.pushT = 0;
    this.emit('mantle', rise);
    return true;
  }
}
