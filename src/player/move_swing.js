// Swinging: finding an anchor on a real building, catching the line, riding the arc and letting go.
// Mixed into Player (src/player/player.js): `this` is the hero.
import { clamp } from '../core/util.js';
import { G, CATCH_CAP, SNATCH, SWEET_LO, SWEET_HI, SWEET_MID, ROPE_K, ROPE_C, REEL, FLOOR, OVERHEAD, _hit, D2R, FAN } from './physics.js';

export class SwingMoves {
  // ------------------------------------------------------------------ tether
  /** Picks a real attachment point on a building ahead/above. Returns true on success. */
  findAnchor(steer) {
    const p = this.pos,
      city = this.city,
      st = this.stats;
    const fx = this.fx,
      fz = this.fz,
      rx = -fz,
      rz = fx;
    const side0 = steer > 0.2 ? 1 : steer < -0.2 ? -1 : -this.lastSide;
    let best = -1e9,
      bx = 0,
      by = 0,
      bz = 0,
      bside = side0;
    const oy = p.y + 0.6;
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? side0 : -side0;
      for (let i = 0; i < FAN.length; i++) {
        const az = FAN[i][0] * D2R * side,
          el = FAN[i][1] * D2R;
        const ce = Math.cos(el),
          dx = (fx * Math.cos(az) + rx * Math.sin(az)) * ce,
          dz = (fz * Math.cos(az) + rz * Math.sin(az)) * ce,
          dy = Math.sin(el);
        if (!city.raycast(p.x, oy, p.z, dx, dy, dz, st.tether, _hit, false)) continue;
        const gain = _hit.y - p.y;
        if (gain < 3.5 || _hit.t < 9) continue;
        let score = (Math.min(gain, 48) / 48) * 2 - Math.abs(_hit.t - 52) / 52 - (FAN[i][0] / 90) * 1.3 + (s === 0 ? 0.55 : 0);
        if (_hit.ny > 0.5) score -= 0.4;
        if (score > best) {
          best = score;
          bx = _hit.x;
          by = _hit.y;
          bz = _hit.z;
          bside = side;
        }
      }
    }
    // the city's free-standing anchors: a crane's jib, the tip of a spire or a mast (a real pivot, out in the open)
    const sp = this._specialAnchor(fx, fz, best);
    if (sp && this._takeSpecial(sp)) return true;
    this.ride = null;
    if (best === -1e9) return false;
    // The rope is drawn to that real point, but the pendulum itself pivots in
    // the plane of travel.  A pure pendulum on a side anchor would drag the
    // hero into the very building they attached to.
    const ox = bx - p.x,
      oz = bz - p.z;
    // (over low-rise blocks the pivot floats a little above the roofline so short buildings stay swingable)
    const H = clamp(by - p.y, 10, 62);
    let Fd = clamp(ox * fx + oz * fz, 0.38 * H, 0.95 * H);
    const lat = clamp((ox * rx + oz * rz) * 0.08, -0.1 * H, 0.1 * H),
      py = p.y + H;
    // keep the bottom of the arc clear of whatever is underneath
    // (anything taller than the hero is a wall to run up, not a floor to clear)
    let clear = 0;
    for (const k of [0, 0.5, 1, 1.6]) {
      const hh = city.heightAt(p.x + fx * Fd * k, p.z + fz * Fd * k);
      if (hh > clear && hh < p.y + 1.5) clear = hh;
    }
    const maxL = py - (clear + FLOOR); // (leaves room for the line to stretch at the bottom)
    if (maxL < 8) return false;
    // Low down there is not the room under them for so deep an arc.  The pivot comes nearer overhead, for a shallower one that
    // clears the floor as it is, and the line has next to never to be taken in as it takes their weight (REEL)
    const room = Math.max(0, p.y - clear - FLOOR);
    Fd = Math.max(OVERHEAD * H, Math.min(Fd, Math.sqrt(room * (2 * H + room))));
    const L = Math.hypot(Fd, lat, H);
    this.anchor.set(bx, by, bz);
    this.pivot.set(p.x + fx * Fd + rx * lat, py, p.z + fz * Fd + rz * lat);
    this.ropeLen = L;
    this.ropeTarget = Math.min(L, maxL);
    // letting the line out (drag down) may take the dip lower, down to cab-roof height
    this.maxRope = Math.max(this.ropeTarget, py - (clear + 2.7));
    this.lastSide = bside;
    return true;
  }

  /** The best of the jibs, spires and masts in reach, if it beats `best` (a building anchor's score). */
  _specialAnchor(fx, fz, best) {
    const S = this.surfaces;
    if (!S || !S.on) return null;
    const p = this.pos,
      T = this.stats.tether,
      q = { x: 0, y: 0, z: 0 };
    let top = null,
      ts = best;
    const consider = (x, y, z, bonus, ride) => {
      const dx = x - p.x,
        dy = y - p.y,
        dz = z - p.z,
        d = Math.hypot(dx, dy, dz);
      if (d > T * 1.05 || d < 10 || dy < 7 || dy > 75) return;
      const ahead = (dx * fx + dz * fz) / Math.max(1, Math.hypot(dx, dz));
      if (ahead < 0.45) return; // well ahead: a jib or a spire is a choice you steer at, not one that grabs you sideways
      const score = (Math.min(dy, 48) / 48) * 2 - Math.abs(d - 50) / 52 + ahead * 0.6 + bonus;
      if (score <= ts) return;
      // nothing solid between
      if (this.city.raycast(p.x, p.y + 0.6, p.z, dx / d, dy / d, dz / d, d - 1.5, _hit, false)) return;
      ts = score;
      top = { x, y, z, ride };
    };
    for (const c of S.cranes) {
      if (Math.abs(c.x - p.x) > T + 50 || Math.abs(c.z - p.z) > T + 50) continue;
      for (let r = 6; r <= 44; r += 6) {
        S.jibPoint(c, r, q);
        consider(q.x, q.y, q.z, 1.4, { kind: 'jib', crane: c, r, w: 0 });
      }
    }
    for (const t of S.tops)
      if (t.pivot && Math.abs(t.x - p.x) < T && Math.abs(t.z - p.z) < T) consider(t.x, t.top - 0.5, t.z, 1.5, { kind: 'spire', top: t, turn: 0 });
    return top;
  }

  _takeSpecial(sp) {
    const p = this.pos,
      L = Math.hypot(sp.x - p.x, sp.y - p.y, sp.z - p.z);
    // the bottom of the arc clear of what is under it
    let clear = 0;
    for (const k of [0, 0.5, 1]) {
      const hh = this.city.heightAt(p.x + (sp.x - p.x) * k, p.z + (sp.z - p.z) * k);
      if (hh > clear && hh < p.y + 1.5) clear = hh;
    }
    const maxL = sp.y - (clear + FLOOR);
    if (maxL < 8) return false;
    this.anchor.set(sp.x, sp.y, sp.z);
    this.pivot.set(sp.x, sp.y, sp.z);
    this.ropeLen = L;
    this.ropeTarget = Math.min(L, maxL);
    this.maxRope = Math.max(this.ropeTarget, sp.y - (clear + 2.7));
    this.ride = sp.ride;
    if (sp.ride.kind === 'spire') sp.ride.len0 = this.ropeTarget;
    return true;
  }

  _attach(steer) {
    if (!this.findAnchor(steer)) {
      if (this.noAnchorT <= 0) {
        if (!this.noAnchorPressed) {
          this.noAnchorPressed = true;
          this.emit('noanchor');
        }
        this.noAnchorT = this.stats.glide > 0 ? 0.2 : 0.8; // gliding keeps looking for a line several times a second
      }
      return false;
    }
    this.mode = 'swing';
    this.swingTime = 0;
    this.modeTime = 0;
    this.gliding = false;
    this.taut = false;
    this.arcSide = -1;
    this.tucking = false;
    const wasDive = this.diving;
    this.diving = false;
    this.catchDive = wasDive && this.diveTime > 0.3; // the catch that follows keeps more of a dive's speed (stats.diveKeep)
    this._bank('line');
    this.reeling = this.reelV = 0;
    if (this.ride && this.ride.kind === 'jib' && this.surfaces) this.surfaces.ride = this.ride;
    if (this.ride) this.ride.a0 = Math.atan2(this.pos.x - this.pivot.x, this.pos.z - this.pivot.z);
    this.emit('attach', wasDive ? this.diveTime : 0, this.ride ? this.ride.kind : null);
    return true;
  }

  _release(auto, silent = false) {
    if (this.mode !== 'swing') return;
    this.mode = 'air';
    this.airTime = 0;
    this.modeTime = 0;
    this.catchDive = false;
    const v = this.vel,
      sp = v.length();
    const up = sp > 1 ? v.y / sp : 0;
    const st = this.stats;
    let perfect = false;
    if (!silent) {
      perfect = !auto && this._inSweet(up, sp);
      // the closer to the middle of the window, the bigger the kick
      const q = perfect ? 0.6 + 0.4 * Math.max(0, 1 - Math.abs(up - SWEET_MID) / (SWEET_HI - SWEET_MID)) : 0;
      // let go down in the flat of the arc, with the line at its heaviest, and it snatches: the kick is in the climb, and
      // it grows with every perfect release in a row (the tempo)
      const rise = clamp((up - 0.05) / (SWEET_LO - st.sweet - 0.05), 0, 1),
        k = perfect ? st.releaseBoost + st.perfectBoost * q * (1 + 0.12 * this.tempo) : st.releaseBoost * rise - Math.min(SNATCH, sp * 0.2) * (1 - rise);
      const hs = Math.hypot(v.x, v.z) || 1;
      v.x += (v.x / hs) * k;
      v.z += (v.z / hs) * k;
      v.y += perfect ? 4.5 : up > 0 ? 2.2 * rise : 0;
    }
    this.swingLock = silent ? 0.2 : 0.3;
    this.floatT = silent ? 0 : perfect ? 0.6 : 0.4; // a beat of hang time at the top of the launch
    this.sweet = false;
    this.load = 0;
    // off a jib you keep the speed it was carrying you round at; off a spire, the whip is the move
    const ride = this.ride;
    this.ride = null;
    if (this.surfaces && this.surfaces.ride === ride) this.surfaces.ride = null;
    if (ride && !silent) {
      if (ride.kind === 'jib') {
        this._link('jib');
        const carry = Math.abs(ride.w * ride.r);
        if (carry > 5) {
          const hs = Math.hypot(v.x, v.z) || 1,
            add = Math.min(8, carry * 0.4);
          v.x += (v.x / hs) * add;
          v.z += (v.z / hs) * add;
          this._link('sling');
        }
      } else if (ride.kind === 'spire' && Math.abs(ride.turn) > Math.PI * 0.9) this._link('spire', Math.abs(ride.turn) > Math.PI * 1.9 ? 'FULL WHIP' : null);
    }
    if (perfect && !this.trickRelease) this._link('flip'); // (let go into a trick: the trick is the flourish)
    if (!silent) this._beat(perfect, auto);
    this.emit(silent ? 'detach' : 'release', perfect, auto, ride ? ride.kind : null);
  }

  _swing(h, inp) {
    const v = this.vel,
      p = this.pos,
      a = this.pivot,
      st = this.stats,
      prevVy = v.y;
    // A pendulum that gains energy the way a playground swing does: it falls
    // heavy into the arc and rises light out of it.
    v.y -= G * this.carry.g * (v.y < 0 ? 1.22 : 0.84) * h;
    v.x += this.ext.x * this.carry.wind * h;
    v.y += this.ext.y * h * 0.5;
    v.z += this.ext.z * this.carry.wind * h;
    // drag up on a held line to reel in (a tighter, faster swing), down to let it out (a deeper dip)
    const ride = this.ride;
    if (this.taut && this.swingTime > 0.15 && Math.abs(inp.lift) > 0.42 && (!ride || ride.kind !== 'spire')) {
      const k = (Math.abs(inp.lift) - 0.42) / 0.58,
        rate = (7 + 11 * k) * (st.reel || 1) * h;
      const dir = inp.lift > 0 ? 1 : -1;
      if (dir > 0) this.ropeTarget = Math.max(9, this.ropeTarget - rate);
      else this.ropeTarget = Math.min(this.maxRope || this.ropeTarget, this.ropeTarget + rate);
      if (this.reeling !== dir) this.emit('reel', dir);
      this.reeling = dir;
    } else this.reeling = 0;
    // a spire: the line winds round it as you go, shorter and faster
    if (ride && ride.kind === 'spire' && this.taut) this.ropeTarget = Math.max(ride.len0 * 0.5, this.ropeTarget - 4.5 * h);
    // reel the line in to its working length, no faster than it can slow again before it gets there (or pay it out)
    if (this.ropeLen > this.ropeTarget) {
      this.reelV = Math.min(this.reelV + REEL.start * h, REEL.most, Math.sqrt(2 * REEL.stop * (this.ropeLen - this.ropeTarget)) + 0.4);
      this.ropeLen = Math.max(this.ropeTarget, this.ropeLen - this.reelV * h);
    } else this.reelV = 0;
    if (this.ropeLen < this.ropeTarget) this.ropeLen = Math.min(this.ropeTarget, this.ropeLen + 14 * h);
    if (ride && ride.kind === 'jib') this._rideJib(h);
    let dx = p.x - a.x,
      dy = p.y - a.y,
      dz = p.z - a.z;
    let d = Math.hypot(dx, dy, dz) || 1;
    dx /= d;
    dy /= d;
    dz /= d;
    // lean into it: a modest push along the heading, on the swing sphere
    const sp = v.length();
    if (sp < st.swingSpeed && this.taut) {
      let tx = this.fx,
        ty = 0,
        tz = this.fz;
      const dot = tx * dx + tz * dz;
      tx -= dx * dot;
      ty -= dy * dot;
      tz -= dz * dot;
      const tl = Math.hypot(tx, ty, tz) || 1;
      const acc = st.swingAccel * (dy < 0 ? 1 : 0.4);
      v.x += (tx / tl) * acc * h;
      v.y += (ty / tl) * acc * h;
      v.z += (tz / tl) * acc * h;
    }
    if (ride && ride.kind === 'spire') {
      // round a spire the body follows the line round (no steering against the orbit), and the whip builds
      const hs = Math.hypot(v.x, v.z);
      if (hs > 2) this.heading += (((Math.atan2(-v.x, -v.z) - this.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, 8 * h);
      const rx = p.x - a.x,
        rz = p.z - a.z,
        rl = Math.hypot(rx, rz);
      if (rl > 1 && this.taut) {
        const tx = -rz / rl,
          tz = rx / rl,
          vt = v.x * tx + v.z * tz,
          sgn = vt >= 0 ? 1 : -1;
        if (Math.abs(vt) < 38) {
          v.x += tx * sgn * 7 * h;
          v.z += tz * sgn * 7 * h;
        }
        const ang = Math.atan2(rx, rz),
          d0 = ((ang - ride.a0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        ride.turn += d0;
        ride.a0 = ang;
      }
    } else this._alignVelToHeading(h, 2.2);
    const free = this._free(st.swingSpeed + 6);
    if (sp > free) {
      const k = 1 - Math.min(1.6, 0.05 * (sp - free)) * h;
      v.x *= k;
      v.y *= k;
      v.z *= k;
    }

    // --- the line itself: an elastic tether, not a rigid rod
    const ext = d - this.ropeLen;
    let load = 0;
    if (ext > 0) {
      let vr = v.x * dx + v.y * dy + v.z * dz;
      if (!this.taut) {
        // The catch.  Most of the speed is redirected along the arc instead of
        // being thrown away (this is what makes a dive pay off); the rest goes
        // into the line, which is what you feel as it takes your weight.
        this.taut = true;
        this.reelV = 0; // (it has their weight on it now, and starts again from there)
        const s0 = v.length();
        let tx = v.x - vr * dx,
          ty = v.y - vr * dy,
          tz = v.z - vr * dz;
        let tl = Math.hypot(tx, ty, tz);
        if (tl < s0 * 0.25 || tx * this.fx + tz * this.fz < 0) {
          const dot = this.fx * dx + this.fz * dz;
          tx = this.fx - dx * dot;
          ty = -dy * dot;
          tz = this.fz - dz * dot;
          tl = Math.hypot(tx, ty, tz) || 1;
        }
        const dive = this.catchDive;
        this.catchDive = false;
        const keep = Math.min(
          Math.max(Math.min(s0, tl), s0 * (dive ? this.stats.diveKeep : 0.86)),
          Math.max(dive ? this.stats.catchCap : CATCH_CAP, Math.min(s0, tl)),
        );
        const give = clamp(vr * 0.3, 0, 7);
        v.x = (tx / tl) * keep + dx * give;
        v.y = (ty / tl) * keep + dy * give;
        v.z = (tz / tl) * keep + dz * give;
        vr = give;
        this.emit('taut', Math.max(0, s0 - 10) / 40, this.ropeLen);
      }
      const pull = Math.max(0, ROPE_K * ext + ROPE_C * (vr + this.reelV)); // (it is against the line that they are slowed, and it may be coming in)
      v.x -= dx * pull * h;
      v.y -= dy * pull * h;
      v.z -= dz * pull * h;
      load = pull / G;
      // it only stretches so far
      const maxExt = 0.9 + this.ropeLen * 0.035;
      if (ext > maxExt) {
        const k = (this.ropeLen + maxExt) / d;
        p.x = a.x + dx * d * k;
        p.y = a.y + dy * d * k;
        p.z = a.z + dz * d * k;
        const vo = v.x * dx + v.y * dy + v.z * dz;
        if (vo > 0) {
          v.x -= vo * dx;
          v.y -= vo * dy;
          v.z -= vo * dz;
        }
      }
    }
    this.load = load;
    p.x += v.x * h;
    p.y += v.y * h;
    p.z += v.z * h;
    // passing under the pivot is the bottom of the arc: the heaviest moment of the swing
    const side = (p.x - a.x) * this.fx + (p.z - a.z) * this.fz >= 0 ? 1 : -1;
    if (side > 0 && this.arcSide < 0 && this.taut) this.emit('bottom', load, v.length());
    this.arcSide = side;
    this._contacts(h, prevVy);
    if (this.mode !== 'swing') return;
    this._skim();
    // let go automatically near the top of the arc (round a spire, only once over the top of it)
    dy = (p.y - a.y) / (Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) || 1);
    if (ride && ride.kind === 'spire') {
      if (p.y > a.y - 1 || this.swingTime > 6) this._release(true);
      return;
    }
    if (this.swingTime > 0.25 && v.y > 0 && (dy > -0.42 || p.y > a.y - 2.5)) this._release(true);
    else if (this.swingTime > 0.6 && v.y > 0 && v.length() < 7) this._release(true);
    else if (this.swingTime > 4) this._release(true);
  }

  /** On a jib: your swing pushes it round its mast, and the point you hang from goes with it. */
  _rideJib(h) {
    const r = this.ride,
      c = r.crane,
      S = this.surfaces,
      v = this.vel,
      a = S.jibAngleNow(c);
    // the way the point on the jib moves as the jib turns the positive way
    const tx = -Math.sin(a),
      tz = -Math.cos(a);
    const target = clamp((v.x * tx + v.z * tz) / Math.max(8, r.r), -0.6, 0.6);
    r.w += (target - r.w) * (1 - Math.exp(-1.3 * h));
    c.extra += r.w * h;
    S.jibPoint(c, r.r, this.pivot);
    this.anchor.copy(this.pivot);
  }
}
