// Reaching things: zipping to a ledge.
// Mixed into Player (src/player/player.js): `this` is the hero.
import { angDiff } from '../core/util.js';
import { ZIP_SPEED, R, _hit } from './physics.js';

export class ReachMoves {
  /** A ledge or rooftop to zip to, roughly where the player is looking. */
  findPerch() {
    const p = this.pos,
      city = this.city,
      range = this.stats.zipRange;
    const fx = this.fx,
      fz = this.fz,
      rx = -fz,
      rz = fx;
    let best = null,
      bs = 1e9;
    for (const yawOff of [0, -0.22, 0.22])
      for (const pitch of [0.2, 0.42, 0.02, -0.25, 0.7, -0.6]) {
        const cp = Math.cos(pitch),
          c = Math.cos(yawOff),
          s = Math.sin(yawOff);
        const dx = (fx * c + rx * s) * cp,
          dz = (fz * c + rz * s) * cp,
          dy = Math.sin(pitch);
        if (!city.raycast(p.x, p.y + 0.5, p.z, dx, dy, dz, range, _hit, false) || !_hit.prism) continue;
        const pr = _hit.prism;
        let x, y, z;
        if (_hit.ny > 0.5) {
          x = _hit.x;
          y = _hit.y + R;
          z = _hit.z;
        } else {
          if (pr.y1 - _hit.y > 46) continue;
          x = _hit.x - _hit.nx * 1.1;
          z = _hit.z - _hit.nz * 1.1;
          y = pr.y1 + R;
          if (city.heightAt(x, z) > pr.y1 + 0.5) continue;
        }
        const d = Math.hypot(x - p.x, y - p.y, z - p.z);
        if (d < 7 || d > range * 1.1) continue;
        const score = d * 0.02 + Math.abs(yawOff) * 2 + Math.abs(pitch - 0.2);
        if (score < bs) {
          bs = score;
          best = { x, y, z };
        }
      }
    return best;
  }

  _startZip(perch, launch) {
    if (this.mode === 'swing') this._release(false, true);
    this.zipTarget.set(perch.x, perch.y, perch.z);
    this.mode = 'zip';
    this.modeTime = 0;
    this.diving = false;
    this.zipLaunch = launch;
    this._bank('line');
    this.emit('zip');
  }

  _zip(h, hold) {
    const p = this.pos,
      t = this.zipTarget,
      v = this.vel;
    const dx = t.x - p.x,
      dy = t.y - p.y,
      dz = t.z - p.z,
      d = Math.hypot(dx, dy, dz);
    const sp = ZIP_SPEED;
    // never fly through a building on the way (the last few metres may clip the parapet it is landing behind)
    if (d > 3.5 && this.city.raycast(p.x, p.y, p.z, dx / d, dy / d, dz / d, sp * h + R, _hit, true) && d - _hit.t > 3.5) {
      this.mode = 'air';
      this.airTime = 0;
      v.set(_hit.nx * 4, 3, _hit.nz * 4);
      this.emit('bonk');
      return;
    }
    if (d < sp * h + 0.3 || this.modeTime > 2.5) {
      p.copy(t);
      if (hold || this.zipLaunch) {
        // point launch: spring off the ledge
        this.mode = 'air';
        this.airTime = 0;
        this.swingLock = 0.35;
        v.set(this.fx * 24, 15, this.fz * 24);
        this.emit('launch');
      } else {
        this.mode = 'ground';
        this.groundTime = 0;
        this.onRoof = true;
        v.set(0, 0, 0);
        this.emit('land', 0, true, 0);
      }
      this.jumpsLeft = this.stats.doubleJump;
      return;
    }
    v.set((dx / d) * sp, (dy / d) * sp, (dz / d) * sp);
    this.heading += angDiff(this.heading, Math.atan2(-dx, -dz)) * Math.min(1, 10 * h);
    p.x += v.x * h;
    p.y += v.y * h;
    p.z += v.z * h;
  }
}
