// Swinging: finding an anchor on a real building, catching the line, riding the arc and letting go.
// Mixed into Player (src/player/player.js): `this` is the hero.
import { clamp } from '../core/util.js';
import { G, CATCH_CAP, SWEET_HI, SWEET_MID, ROPE_K, ROPE_C, _hit, D2R, FAN } from './physics.js';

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
    if (best === -1e9) return false;
    // The rope is drawn to that real point, but the pendulum itself pivots in
    // the plane of travel.  A pure pendulum on a side anchor would drag the
    // hero into the very building they attached to.
    const ox = bx - p.x,
      oz = bz - p.z;
    // (over low-rise blocks the pivot floats a little above the roofline so short buildings stay swingable)
    const H = clamp(by - p.y, 10, 62);
    const Fd = clamp(ox * fx + oz * fz, 0.38 * H, 0.95 * H);
    const lat = clamp((ox * rx + oz * rz) * 0.08, -0.1 * H, 0.1 * H);
    const px = p.x + fx * Fd + rx * lat,
      pz = p.z + fz * Fd + rz * lat,
      py = p.y + H;
    let L = Math.hypot(Fd, lat, H);
    // keep the bottom of the arc clear of whatever is underneath
    // (anything taller than the hero is a wall to run up, not a floor to clear)
    let clear = 0;
    for (const k of [0, 0.5, 1, 1.6]) {
      const hh = city.heightAt(p.x + fx * Fd * k, p.z + fz * Fd * k);
      if (hh > clear && hh < p.y + 1.5) clear = hh;
    }
    const maxL = py - (clear + 4.6); // (leaves room for the line to stretch at the bottom)
    if (maxL < 8) return false;
    this.anchor.set(bx, by, bz);
    this.pivot.set(px, py, pz);
    this.ropeLen = L;
    this.ropeTarget = Math.min(L, maxL);
    this.lastSide = bside;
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
    this.emit('attach', wasDive ? this.diveTime : 0);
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
      const k = st.releaseBoost + st.perfectBoost * q;
      const hs = Math.hypot(v.x, v.z) || 1;
      v.x += (v.x / hs) * k;
      v.z += (v.z / hs) * k;
      v.y += perfect ? 4.5 : up > 0 ? 2.2 : 0.6;
    }
    this.swingLock = silent ? 0.2 : 0.3;
    this.floatT = silent ? 0 : perfect ? 0.6 : 0.4; // a beat of hang time at the top of the launch
    this.sweet = false;
    this.load = 0;
    if (perfect && !this.trickRelease) this._link('flip'); // (let go into a trick: the trick is the flourish)
    this.emit(silent ? 'detach' : 'release', perfect, auto);
  }

  _swing(h, inp) {
    const v = this.vel,
      p = this.pos,
      a = this.pivot,
      st = this.stats,
      prevVy = v.y;
    // A pendulum that gains energy the way a playground swing does: it falls
    // heavy into the arc and rises light out of it.
    v.y -= G * (v.y < 0 ? 1.22 : 0.84) * h;
    // reel the line in to its working length
    if (this.ropeLen > this.ropeTarget) this.ropeLen = Math.max(this.ropeTarget, this.ropeLen - 30 * h);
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
    this._alignVelToHeading(h, 2.2);
    if (sp > st.swingSpeed + 6) {
      const k = 1 - Math.min(1.6, 0.05 * (sp - st.swingSpeed - 6)) * h;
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
      const pull = Math.max(0, ROPE_K * ext + ROPE_C * vr);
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
    // let go automatically near the top of the arc
    dy = (p.y - a.y) / (Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) || 1);
    if (this.swingTime > 0.25 && v.y > 0 && (dy > -0.42 || p.y > a.y - 2.5)) this._release(true);
    else if (this.swingTime > 0.6 && v.y > 0 && v.length() < 7) this._release(true);
    else if (this.swingTime > 4) this._release(true);
  }
}
