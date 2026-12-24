// On walls: entering a wall, climbing and running along it, topping out and jumping off.
// Mixed into Player (src/player/player.js): `this` is the hero.
import { clamp } from '../core/util.js';
import { R, SHIMMY, _hit, _res } from './physics.js';

/** What a wall does with the pace they came at it with.  It used to take nearly all of it: they stopped, and climbed. */
const RUN = {
  up: 0.8, // run into head on, this much of it goes up the face,
  most: 30, // up to this (m/s), and
  ease: 1.1, // eases to a climb this quickly (1/s)
  over: 0.7, // and this much of it is still there to go over the top with,
  hold: 0.5, // for this long (seconds), and then
  fade: 0.9, // less of it by this rate (1/s)
  door: 60, // (racing for a door this near, m, they go over at a walk: it is as likely as not on this roof)
  along: 36, // a run along a wall keeps up to this (m/s)
  out: 6, // a leap off the end of one: out from the wall (m/s), and
  leap: 8, // up, when the thumb lets go of it (or steers away),
  tired: 5.5, // or when the wall has been run for as long as it can be
  brush: 0.2, // on it for less than this (seconds) it was only brushed: pushed off, with next to no height in it
  away: 0.5, // steered away from the wall this hard,
  awayT: 0.08, // for this long (seconds), they leap off it
};

export class WallMoves {
  /** Off a run along a wall: a leap out and on, all the pace of the run in it, and ready for a line. */
  _wallLeap(up) {
    const n = this.wallN,
      v = this.vel,
      hs = Math.hypot(v.x, v.z),
      brushed = this.modeTime < RUN.brush;
    v.x += n.x * RUN.out;
    v.z += n.z * RUN.out;
    const k = hs / (Math.hypot(v.x, v.z) || 1);
    v.x *= k;
    v.z *= k;
    v.y = Math.max(v.y, brushed ? 2 : up);
    // (they go on facing along it: turned to face out, the camera swings into the wall behind them, and jumps in close)
    this.mode = 'air';
    this.airTime = 0;
    this.modeTime = 0;
    this.wallCooldown = 0.45;
    this.swingLock = 0.12;
    this.lineBlocked = false;
    this.nearCd = 0.9; // (they were on it, and not skimming past it: src/player/player.js _feel)
    if (brushed) return;
    this.floatT = 0.3;
    this._keepBeat();
    this.emit('wallLeap');
  }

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
    this.wallCame = Math.hypot(v.x, v.z); // how fast they came at it
    this.wallOff = 0; // how long they have been steering away from it (seconds)
    this.wallCarry = 0; // the speed a wall was met at, where only the edge of its roof was in the way: most of it goes over with you
    this.wallKind = Math.abs(vt) > Math.abs(vn) * 1.1 && Math.abs(vt) > 10 ? 'side' : 'up';
    this.wallDir = vt >= 0 ? 1 : -1;
    v.x -= vn * nx;
    v.z -= vn * nz;
    this.mode = 'wall';
    this.modeTime = 0;
    this.climb = null;
    this.climbChk = 0;
    this.diving = false;
    this.wallFromGround = false;
    this._bank('wall');
    this.jumpsLeft = this.stats.doubleJump;
    if (this.wallKind === 'up') {
      this.heading = Math.atan2(nx, nz);
      v.x = 0;
      v.z = 0;
      v.y = Math.max(v.y, Math.min(Math.max(this.stats.climbSpeed, RUN.most), this.speed * RUN.up));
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
      tz = n.x,
      wet = (this.wet || 0) * (this.stats.grip ? 0.2 : 1); // Gecko Soles grip a wet wall
    // a scaffold or a fire escape up this wall is a ladder: much faster, zig-zagging up the flights
    const S = this.surfaces;
    if (S && S.on && this.wallKind === 'up' && (this.climbChk -= h) <= 0) {
      this.climbChk = 0.12;
      const c = S.climbAt(p.x, p.y, p.z, n.x, n.z);
      if (c && c !== this.climb) {
        this._link('climb', c.kind === 'escape' ? 'ESCAPE RUN' : 'SCAFFOLD RUN');
        this.emit('climb', c);
      }
      this.climb = c;
    }
    this.clinging = false;
    if (this.wallKind === 'up') {
      if (hold && inp.lift < -0.45) {
        // dragging down while holding: cling where you are (a wet wall lets you slip)
        this.clinging = true;
        const k = 1 - Math.exp(-14 * h);
        v.y += (-2.2 * wet - v.y) * k;
        v.x *= 1 - k;
        v.z *= 1 - k;
        this.modeTime = Math.min(this.modeTime, 0.5);
      } else if (hold) {
        const k = 1 - Math.exp(-6 * h),
          c = this.climb,
          up = st.climbSpeed * (c ? 1.75 : 1) * (1 - 0.25 * wet);
        // (run at, it is run up: the pace they came with eases to a climb)
        v.y += (up - v.y) * (v.y > up ? 1 - Math.exp(-RUN.ease * (1 + wet) * h) : k);
        let lat = -inp.steer * 7; // steer right moves to the climber's right
        if (c) {
          // up the flights: a zig-zag across the ladder, and never off its side
          const u = (p.x - c.x) * c.tx + (p.z - c.z) * c.tz;
          lat = lat * 0.4 + Math.sin(this.modeTime * 7.5) * Math.min(4, c.half * 2.2) - u * 2;
        }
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
      // let go of, steered away from, or run for as long as it can be: a leap off it, and on
      this.wallOff = inp.steer * (this.fx * n.z - this.fz * n.x) > RUN.away ? this.wallOff + h : 0;
      if (!hold || this.wallOff > RUN.awayT) return this._wallLeap(RUN.leap);
      if (this.modeTime > 2.2 - 0.9 * wet) return this._wallLeap(RUN.tired);
      const sp = clamp(this.wallCame, 13, RUN.along);
      v.x = tx * this.wallDir * sp;
      v.z = tz * this.wallDir * sp;
      v.y += ((this.modeTime < 1.2 ? 3.5 : -4) - v.y) * (1 - Math.exp(-4 * h));
    }
    const wasX = p.x,
      wasZ = p.z;
    p.x += v.x * h - n.x * 0.06;
    p.y += v.y * h;
    p.z += v.z * h - n.z * 0.06;
    const top = pr.y1;
    this.city.collide(p, R, 0, _res);
    // up against the underside of a storey that sticks out a good way over this one: out along it, hand over hand, to its edge
    // (the way out of it is all the collider knows, and to be put there at once is to jump sideways by as much as half a street)
    if (this.wallKind === 'up' && _res.wall && v.y > 0 && (_res.wallPrism.y0 > p.y - v.y * h || this.city.solidAt(wasX, p.y + R + 0.2, wasZ))) {
      const dx = p.x - wasX,
        dz = p.z - wasZ,
        out = Math.hypot(dx, dz);
      if (out > SHIMMY.least) {
        const k = (SHIMMY.speed * h) / out;
        p.x = wasX + dx * k;
        p.z = wasZ + dz * k;
        p.y -= v.y * h;
        this.wallPrism = _res.wallPrism; // (it is this one that is being climbed now)
        n.x = _res.nx;
        n.z = _res.nz;
        return;
      }
    }
    // run along one wall into another that stands across the way (an inside corner, the wing of a building): on up that one,
    // with the pace of the run (they used to run on the spot in the corner till they tired of it)
    if (this.wallKind === 'side' && _res.wall) {
      const sp = Math.hypot(v.x, v.z) || 1,
        dx = v.x / sp,
        dz = v.z / sp;
      if ((p.x - wasX) * dx + (p.z - wasZ) * dz < sp * h * 0.5 && this.city.raycast(p.x, p.y, p.z, dx, 0, dz, R + 1, _hit, false) && _hit.prism)
        return this._enterWall(_hit.nx, _hit.nz, _hit.prism, v.x * _hit.nx + v.z * _hit.nz);
    }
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
      // (a tower with a setback has its next wall a step behind this one's top: that is caught at once and the climb goes on.
      // Not to be let catch it for a moment was to be thrown back off a narrow ledge and down to where the climb began)
      this.wallCooldown = this.wallKind === 'up' ? 0 : 0.3;
      this.swingLock = 0.25;
      const keep = this.wallKind === 'side' ? Math.hypot(v.x, v.z) : 0,
        D = this.doorFor,
        came = D && Math.hypot(D.x - p.x, D.z - p.z) < RUN.door ? 0 : this.wallCame * RUN.over * Math.exp(-RUN.fade * Math.max(0, this.modeTime - RUN.hold)),
        over = this.wallKind === 'side' ? 6 : Math.max(6, this.wallCarry * 0.75, came);
      v.x = -n.x * over + (this.wallKind === 'side' ? tx * this.wallDir * keep : 0);
      v.z = -n.z * over + (this.wallKind === 'side' ? tz * this.wallDir * keep : 0);
      v.y = this.wallCarry ? 5 : clamp(v.y * 0.6, 7.5, 10);
      p.y = top + R + 0.3;
      this._exitSurface(hold); // a climb that tops out lands you on the roof; a fast run along the wall keeps its line
      this.blockedHinted = true; // and topping out still holding is the climb, not a missed line: no hint
      this.wallFromGround = false;
      if (this.climb) {
        // off the top of a ladder you vault out high and long
        v.x = -n.x * 9;
        v.z = -n.z * 9;
        v.y = 14.5;
        this.floatT = 0.5;
        this._link('vault');
        this.climb = null;
      }
      this.emit('vault');
      return;
    }
    // (climbing onto a storey that sticks out over the one below: there is no wall to touch until the body is up past its foot,
    // which takes a frame or two of the climb and is no reason to fall off)
    if (!_res.wall && this.wallKind === 'up' && pr.y0 > 1 && p.y <= pr.y0 && p.y + R > pr.y0 - 0.2) return;
    if (!_res.wall) {
      // ran past the corner of the building
      this.mode = 'air';
      this.airTime = 0;
      this.wallCooldown = 0.25;
      this.swingLock = 0.1;
      if (this.wallKind === 'up') {
        v.x += n.x * 2;
        v.z += n.z * 2;
      } else v.y = Math.max(v.y, 4); // (off the end of a wall at a run: a step out into the air, and not a fall)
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
