// On walls: entering a wall, climbing and running along it, topping out and jumping off.
// Mixed into Player (src/player/player.js): `this` is the hero.
import { R, _res } from './physics.js';

export class WallMoves {
  _wallJump() {
    this.lineBlocked = false;
    const n = this.wallN,
      sp = Math.max(12, this.speed * 0.8);
    // leap away from the wall, turning to face outward
    this.heading = Math.atan2(-n.x, -n.z);
    if (this.wallKind === 'up' && Math.abs(this.steer) > 0.35) {
      // steering while climbing kicks off to that side and turns a quarter, not all the way round
      const d = this.steer > 0 ? 1 : -1,
        tx = n.z * d,
        tz = -n.x * d;
      this.vel.set(n.x * 7 + tx * sp * 0.85, 11.5, n.z * 7 + tz * sp * 0.85);
      this.heading = Math.atan2(-(tx + n.x * 0.35), -(tz + n.z * 0.35));
    } else if (this.wallKind === 'side') {
      const tx = -n.z * this.wallDir,
        tz = n.x * this.wallDir;
      this.vel.set(n.x * 8 + tx * sp, 11, n.z * 8 + tz * sp);
      this.heading = Math.atan2(-(tx + n.x * 0.5), -(tz + n.z * 0.5));
    } else this.vel.set(n.x * sp, 12, n.z * sp);
    this.mode = 'air';
    this.airTime = 0;
    this.wallCooldown = 0.35;
    this.swingLock = 0.12;
    this.emit('jump', 'wall');
  }

  _enterWall(nx, nz, prism, vn) {
    const v = this.vel;
    if (this.mode === 'swing') this._release(false, true);
    const tx = -nz,
      tz = nx;
    const vt = v.x * tx + v.z * tz;
    this.wallN.x = nx;
    this.wallN.z = nz;
    this.wallPrism = prism;
    this.wallKind = Math.abs(vt) > Math.abs(vn) * 1.1 && Math.abs(vt) > 10 ? 'side' : 'up';
    this.wallDir = vt >= 0 ? 1 : -1;
    v.x -= vn * nx;
    v.z -= vn * nz;
    this.mode = 'wall';
    this.modeTime = 0;
    this.diving = false;
    this.wallFromGround = false;
    this._bank('wall');
    this.jumpsLeft = this.stats.doubleJump;
    if (this.wallKind === 'up') {
      this.heading = Math.atan2(nx, nz);
      v.x = 0;
      v.z = 0;
      v.y = Math.max(v.y, Math.min(this.stats.climbSpeed, this.speed * 0.7));
    } else this.heading = Math.atan2(-tx * this.wallDir, -tz * this.wallDir);
    this.emit('wallrun', this.wallKind);
  }

  _wall(h, hold, inp) {
    const v = this.vel,
      p = this.pos,
      n = this.wallN,
      st = this.stats,
      pr = this.wallPrism;
    const tx = -n.z,
      tz = n.x;
    if (this.wallKind === 'up') {
      if (hold) {
        const k = 1 - Math.exp(-6 * h);
        v.y += (st.climbSpeed - v.y) * k;
        const lat = -inp.steer * 7; // steer right moves to the climber's right
        v.x += (tx * lat - v.x) * k;
        v.z += (tz * lat - v.z) * k;
      } else {
        const k = 1 - Math.exp(-4 * h);
        v.y += (-5 - v.y) * k;
        v.x *= 1 - k;
        v.z *= 1 - k;
        if (this.modeTime > 1.4 && v.y < -3) {
          this.mode = 'air';
          this.airTime = 0;
          this.wallCooldown = 0.5;
          v.x = n.x * 3;
          v.z = n.z * 3;
          return;
        }
      }
    } else {
      if (!hold || this.modeTime > 2.2) {
        this.mode = 'air';
        this.airTime = 0;
        this.wallCooldown = 0.45;
        v.x += n.x * 4;
        v.z += n.z * 4;
        return;
      }
      const sp = Math.max(13, Math.min(this.speed, 30));
      v.x = tx * this.wallDir * sp;
      v.z = tz * this.wallDir * sp;
      v.y += ((this.modeTime < 1.2 ? 3.5 : -4) - v.y) * (1 - Math.exp(-4 * h));
    }
    p.x += v.x * h - n.x * 0.06;
    p.y += v.y * h;
    p.z += v.z * h - n.z * 0.06;
    const top = pr.y1;
    this.city.collide(p, R, 0, _res);
    if (_res.ground && v.y <= 0) {
      this.mode = 'ground';
      this.groundTime = 0;
      this.onRoof = _res.roof;
      v.y = 0;
      this.emit('land', 0, _res.roof, 0);
      return;
    }
    // vault over the parapet.  The collider stops reporting the wall a little before the top edge, so a climb
    // that loses the wall within reach of the top is a vault too (not a fall off the "corner").
    if (p.y - R > top - 0.5 || (!_res.wall && this.wallKind === 'up' && p.y - R > top - 1.6)) {
      this.mode = 'air';
      this.airTime = 0;
      this.wallCooldown = 0.3;
      this.swingLock = 0.25;
      const keep = this.wallKind === 'side' ? Math.hypot(v.x, v.z) : 0;
      v.x = -n.x * 6 + (this.wallKind === 'side' ? tx * this.wallDir * keep : 0);
      v.z = -n.z * 6 + (this.wallKind === 'side' ? tz * this.wallDir * keep : 0);
      v.y = Math.max(7.5, v.y * 0.6);
      p.y = top + R + 0.3;
      this._exitSurface(hold); // a climb that tops out lands you on the roof; a fast run along the wall keeps its line
      this.blockedHinted = true; // and topping out still holding is the climb, not a missed line: no hint
      this.wallFromGround = false;
      this.emit('vault');
      return;
    }
    if (!_res.wall) {
      // ran past the corner of the building
      this.mode = 'air';
      this.airTime = 0;
      this.wallCooldown = 0.25;
      this.swingLock = 0.1;
      if (this.wallKind === 'up') {
        v.x += n.x * 2;
        v.z += n.z * 2;
      }
      this._exitSurface(hold);
      this.wallFromGround = false;
      this.emit('ledge');
    } else if (_res.wallPrism !== pr && _res.wallPrism) {
      this.wallPrism = _res.wallPrism;
      n.x = _res.nx;
      n.z = _res.nz;
    }
  }
}
