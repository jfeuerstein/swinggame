// The city's own surfaces (src/world/surfaces.js) and the moves that use them: riding a washing line, bouncing off an
// awning, standing on a crown, whipping round a building corner onto the cross street, kicking off a wall, rolling
// out of a landing and skimming the roofs of the traffic.
// Mixed into Player (src/player/player.js): `this` is the hero.
import { clamp } from '../core/util.js';
import { railY } from '../world/surfaces.js';
import { G, R, TRICKS } from './physics.js';

const BOUNCE_NAMES = ['BOUNCE', 'DOUBLE BOUNCE', 'TRIPLE BOUNCE', 'AWNING RUN'];
// roof height of each kind of traffic (src/world/traffic.js TYPES): taxi, sedan, suv, van, police, truck, delivery, bus
export const CAR_TOP = [1.5, 1.45, 1.8, 2.2, 1.5, 3.3, 2.7, 3.2];

export class SurfaceMoves {
  // ------------------------------------------------------------------ in the air
  /** After a step in the air: a line, an awning or a tower top under the feet. fy0: the feet before the step. */
  _surfAir(fy0) {
    const S = this.surfaces;
    if (!S || !S.on || this.frozen) return false;
    const p = this.pos,
      v = this.vel,
      fy = p.y - R;
    if (v.y <= 1.5 && this.railCd <= 0) {
      // a washing line: the feet come down onto it (or brush it at a run along it)
      const hit = S.railNear(p.x, fy, p.z, 0.9, 0.55, 0.75);
      if (hit && fy0 >= hit.y - 0.2) {
        this._startRail(hit);
        return true;
      }
    }
    if (v.y < -2.5) {
      const pd = S.padAt(p.x, p.z, 0.1);
      if (pd && fy0 >= pd.top - 0.08 && fy <= pd.top + 0.12) {
        this._bounce(pd);
        return true;
      }
      const t = S.perchUnder(p.x, p.z);
      if (t && fy0 >= t.top - 0.15 && fy <= t.top + 0.15) {
        this._perchLand(t);
        return true;
      }
    }
    return false;
  }

  // ------------------------------------------------------------------ washing lines
  _startRail(hit) {
    const rl = hit.rail,
      v = this.vel,
      along = v.x * rl.dx + v.z * rl.dz,
      hs = Math.hypot(v.x, v.z);
    // ride whichever way you were going along it (straight across it: the way you face)
    const dir = Math.abs(along) > 2 ? Math.sign(along) : this.fx * rl.dx + this.fz * rl.dz >= 0 ? 1 : -1;
    this.rail = { rl, s: hit.s, dir, sp: clamp(Math.abs(along) * 0.9 + hs * 0.2 + Math.max(0, -v.y) * 0.25, 10, 34), slap: 0.6, t: 0 };
    this.mode = 'rail';
    this.modeTime = 0;
    this.diving = this.gliding = this.tucking = false;
    this.jumpsLeft = this.stats.doubleJump;
    this._link('rail');
    this.emit('rail', rl);
  }

  _rail(h) {
    const r = this.rail,
      rl = r.rl,
      v = this.vel,
      p = this.pos;
    // the line sags: downhill speeds you up, the climb out of the dip slows you a little
    const s1 = clamp(r.s + 0.3 * r.dir, 0, rl.len),
      slope = (railY(rl, s1) - railY(rl, r.s)) / Math.max(0.05, Math.abs(s1 - r.s));
    r.sp = clamp(r.sp - G * slope * 0.9 * h - (0.5 + 0.0035 * r.sp * r.sp) * h * (1 - (this.wet || 0) * 0.5), 7, 40);
    r.s += r.dir * r.sp * h;
    r.t += h;
    // the washing slaps past as you go
    if ((r.slap -= r.sp * h) <= 0) {
      r.slap = 1.1 + Math.random() * 0.5;
      this.emit('slap', r.sp);
    }
    if (r.s <= 0 || r.s >= rl.len) return this._railOff('end');
    const y = railY(rl, r.s);
    p.set(rl.ax + rl.dx * r.s, y + R + 0.06, rl.az + rl.dz * r.s);
    v.set(rl.dx * r.dir * r.sp, slope * r.sp, rl.dz * r.dir * r.sp);
    const want = Math.atan2(-rl.dx * r.dir, -rl.dz * r.dir);
    this.heading += (((want - this.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, 12 * h);
    this.turnRate = 0;
  }

  /** Off the line: at its end you pop off with a kick; a tap hops off, a flick up jumps, a flick down drops. */
  _railOff(how) {
    const r = this.rail;
    if (!r) return;
    const rl = r.rl,
      v = this.vel,
      end = how === 'end';
    const fwd = r.sp + (end ? 5 : how === 'boost' ? 3 : 1.5);
    v.set(rl.dx * r.dir * fwd, end ? 9.5 : how === 'hop' ? 9 : how === 'boost' ? 13.5 : -2, rl.dz * r.dir * fwd);
    this.rail = null;
    this.mode = 'air';
    this.airTime = 0;
    this.modeTime = 0;
    this.floatT = end ? 0.45 : 0.3;
    this.swingLock = 0.16;
    this.railCd = 0.4;
    this.lineBlocked = false;
    this.emit('railOff', how, r.t);
  }

  /** A swipe on the line: a spin on it (the line carries on under you). */
  _railTrick(dir) {
    if (this.moves.length >= 2) return;
    const def = TRICKS.railspin;
    this.moves.push({
      id: (this.moveId = (this.moveId || 0) + 1),
      kind: 'railspin',
      dir,
      t: 0,
      dur: def.dur,
      axis: def.axis,
      turns: def.turns,
      pose: def.pose,
      hit: def.hit,
    });
    this._link('railspin', def.name, true);
    this.emit('trick', def.name, 'railspin', dir);
  }

  // ------------------------------------------------------------------ awnings and canopies
  _bounce(pd) {
    const v = this.vel,
      p = this.pos,
      t = this.clock || 0;
    this.bounceN = t - (this.bounceT || -9) < 2.6 ? (this.bounceN || 0) + 1 : 1;
    this.bounceT = t;
    // a press as you land (or just before) sinks you into the canvas and throws you higher
    const deep = this.padPress > 0;
    this.padPress = 0;
    this.padHit = { pd, vin: -v.y, deep, t: 0 };
    p.y = pd.top + R;
    this.mode = 'pad';
    this.modeTime = 0;
    this.diving = this.gliding = this.tucking = false;
    this.jumpsLeft = this.stats.doubleJump;
    if (this.surfaces) this.surfaces.pad = { x: p.x, y: pd.top, z: p.z, t: 0 };
  }

  /** The canvas gives under you for a moment; a press in that moment makes it a deep one. */
  _pad(h) {
    const ph = this.padHit,
      p = this.pos,
      v = this.vel;
    ph.t += h;
    if (!ph.deep && this.holdNow) ph.deep = true;
    const give = ph.deep ? 0.2 : 0.11;
    p.x += v.x * h * 0.6;
    p.z += v.z * h * 0.6;
    p.y = ph.pd.top + R - Math.sin(Math.min(1, ph.t / give) * Math.PI * 0.5) * (ph.deep ? 0.55 : 0.3);
    if (ph.t >= give) this._padLaunch();
  }

  /** An awning under the feet that you will be on within a fifth of a second. */
  _padSoon() {
    const S = this.surfaces,
      v = this.vel;
    if (!S || !S.on || v.y > -2.5) return false;
    const p = this.pos,
      pd = S.padAt(p.x + v.x * 0.12, p.z + v.z * 0.12, 0.2),
      gap = p.y - R - (pd ? pd.top : 0);
    return !!pd && gap > -0.1 && gap / -v.y < 0.22;
  }

  _padLaunch() {
    const ph = this.padHit,
      v = this.vel;
    const up = clamp(Math.max(9.5, ph.vin * 0.8) * (ph.deep ? 1.25 : 1) + (ph.deep ? 2.5 : 0), 9.5, 25) * (this.stats.bounce || 1);
    const hs = Math.hypot(v.x, v.z);
    // forward speed is kept (a touch more), and a slow arrival is sent on along the heading
    if (hs < 6) {
      v.x = this.fx * 6;
      v.z = this.fz * 6;
    } else {
      v.x *= 1.05;
      v.z *= 1.05;
    }
    v.y = up;
    this.mode = 'air';
    this.airTime = 0;
    this.modeTime = 0;
    this.floatT = 0.3;
    this.swingLock = 0.2;
    this.lineBlocked = !!this.holdNow; // the press went into the bounce: lift and press again for a line
    const n = this.bounceN || 1;
    this._link('bounce', BOUNCE_NAMES[Math.min(n, BOUNCE_NAMES.length) - 1]);
    this.emit('bounce', ph.pd, ph.deep, n, up);
    this.padHit = null;
  }

  // ------------------------------------------------------------------ the tops of the towers
  _perchLand(t) {
    this.land(t.top + R, true);
    this.vel.x *= 0.25;
    this.vel.z *= 0.25;
    this.platform = { x: t.x, z: t.z, dx: 0, dz: 0, top: t.top, r: t.r + 0.35, perch: t };
    this.emit('perch', t);
  }

  // ------------------------------------------------------------------ corner whip
  /**
   * Holding a line hard over to one side as you pass a building's corner at an intersection: the line catches the
   * corner, wraps round it and slings you onto the cross street at full speed.
   */
  _tryWhip(inp) {
    if (this.whipCd > 0 || !inp.hold || Math.abs(inp.steer) < 0.62 || this.speed < 17 || this.diving) return false;
    if (this.mode !== 'swing' && this.mode !== 'air') return false;
    const p = this.pos,
      side = inp.steer > 0 ? 1 : -1,
      fx = this.fx,
      fz = this.fz,
      rx = -fz * side,
      rz = fx * side;
    let best = null,
      bl = 1e9;
    this.city.forNear(p.x, p.z, 24, (pr) => {
      if (pr.clutter || pr.y1 < p.y + 3 || pr.y0 > p.y - 1) return;
      const n = pr.n,
        pts = pr.pts;
      for (let i = 0; i < n; i++) {
        const cx = pts[i * 2],
          cz = pts[i * 2 + 1],
          dx = cx - p.x,
          dz = cz - p.z,
          lat = dx * rx + dz * rz,
          along = dx * fx + dz * fz;
        if (lat < 3.5 || lat > 20 || along < -2 || along > 8 || lat >= bl) continue;
        // a corner whose one face runs back along the way you came and whose other runs off down the cross street
        const a = (i + n - 1) % n,
          b = (i + 1) % n;
        let back = false,
          cross = false;
        for (const j of [a, b]) {
          const ex = pts[j * 2] - cx,
            ez = pts[j * 2 + 1] - cz,
            el = Math.hypot(ex, ez) || 1;
          if ((-ex * fx - ez * fz) / el > 0.8) back = true;
          if ((ex * rx + ez * rz) / el > 0.8) cross = true;
        }
        if (!back || !cross) continue;
        // and open air round it: the cross street, clear of anything as high as you
        if (this.city.heightAt(cx + fx * 5 + rx * 4, cz + fz * 5 + rz * 4) > p.y - 3) continue;
        if (this.city.heightAt(cx + fx * 4 - rx * 2, cz + fz * 4 - rz * 2) > p.y - 3) continue;
        bl = lat;
        best = { cx, cz };
      }
    });
    if (!best) return false;
    if (this.mode === 'swing') this._release(false, true);
    const dx = p.x - best.cx,
      dz = p.z - best.cz,
      r = Math.hypot(dx, dz);
    // turning toward the corner: the circle round it, the sense that starts along the way you are going
    const ux = dx / r,
      uz = dz / r,
      sense = -uz * fx + ux * fz > 0 ? 1 : -1;
    this.whip = { cx: best.cx, cz: best.cz, r: clamp(r, 4, 20), ux, uz, sense, ang: 0, sp: Math.max(this.speed, 24) + 3, y: p.y, side };
    this.anchor.set(best.cx, p.y + 7, best.cz);
    this.pivot.copy(this.anchor);
    this.mode = 'whip';
    this.modeTime = 0;
    this.diving = this.gliding = this.tucking = false;
    this.emit('whipStart', best, side);
    return true;
  }

  _whip(h) {
    const w = this.whip,
      p = this.pos,
      v = this.vel;
    w.ang += (w.sp * h) / w.r;
    const a = w.ang * w.sense,
      c = Math.cos(a),
      s = Math.sin(a);
    // the radius vector, turned; the hero travels along the circle's tangent
    const ux = w.ux * c - w.uz * s,
      uz = w.ux * s + w.uz * c,
      tx = -uz * w.sense,
      tz = ux * w.sense;
    const nx = w.cx + ux * w.r,
      nz = w.cz + uz * w.r,
      ny = w.y - Math.sin(Math.min(w.ang, Math.PI / 2) * 2) * 1.5;
    if (this.city.solidAt(nx, ny, nz)) return this._whipOut(false);
    p.set(nx, ny, nz);
    v.set(tx * w.sp, 0, tz * w.sp);
    this.heading = Math.atan2(-tx, -tz);
    this.turnRate = 0;
    this.anchor.set(w.cx, w.y + 7, w.cz);
    if (w.ang >= Math.PI / 2) this._whipOut(true);
  }

  _whipOut(clean) {
    const w = this.whip,
      v = this.vel;
    this.whip = null;
    this.mode = 'air';
    this.airTime = 0;
    this.modeTime = 0;
    this.whipCd = 1.4;
    if (clean) {
      const hs = Math.hypot(v.x, v.z) || 1,
        sp = w.sp + 6;
      v.set((v.x / hs) * sp, 3.5, (v.z / hs) * sp);
      this.floatT = 0.35;
      this.swingLock = 0.12;
      this._link('whip');
      this.emit('whip', w.side);
    } else this.swingLock = 0.1;
  }

  // ------------------------------------------------------------------ walls
  /** A swipe on a wall: kick off it that way (never into it). */
  _wallKick(dir) {
    const n = this.wallN,
      v = this.vel;
    let kx = -this.fz * dir,
      kz = this.fx * dir;
    const out = kx * n.x + kz * n.z;
    if (out < 0) {
      kx -= n.x * out;
      kz -= n.z * out;
    }
    const kl = Math.hypot(kx, kz);
    if (kl < 0.3) {
      kx = n.x;
      kz = n.z;
    } else {
      kx /= kl;
      kz /= kl;
    }
    const keep = this.wallKind === 'side' ? Math.hypot(v.x, v.z) * 0.55 : 0,
      hx = keep ? v.x / Math.hypot(v.x, v.z) : 0,
      hz = keep ? v.z / Math.hypot(v.x, v.z) : 0;
    v.set(kx * 17 + n.x * 6 + hx * keep, 9.5, kz * 17 + n.z * 6 + hz * keep);
    this.heading = Math.atan2(-v.x, -v.z);
    this.mode = 'air';
    this.airTime = 0;
    this.modeTime = 0;
    this.wallCooldown = 0.35;
    this.swingLock = 0.12;
    this.clinging = false;
    this.lineBlocked = false;
    this._link('kick');
    this.emit('wallKick', dir);
  }

  // ------------------------------------------------------------------ skims
  /** Swinging low over a bus, a cab or an awning: tag it for a little boost. */
  _skim() {
    if (this.skimCd > 0) return;
    const p = this.pos,
      v = this.vel,
      fy = p.y - R;
    if (fy > 5 || v.y > 6) return;
    let what = null,
      k = 0;
    for (const c of this.cars || []) {
      if (Math.abs(c.x - p.x) > 2.1 || Math.abs(c.z - p.z) > 2.1) continue;
      const top = CAR_TOP[c.type] || 1.5;
      if (fy > top - 0.35 && fy < top + 1.4) {
        what = c;
        k = c.bus || top > 3 ? 4.5 : 3.5;
        break;
      }
    }
    if (!what && this.surfaces && this.surfaces.on && v.y > -3) {
      const pd = this.surfaces.padAt(p.x, p.z, 0.25);
      if (pd && fy > pd.top - 0.3 && fy < pd.top + 1.2) {
        what = pd;
        k = 2.5;
        this.surfaces.pad = { x: p.x, y: pd.top, z: p.z, t: 0.3 };
      }
    }
    if (!what) return;
    const hs = Math.hypot(v.x, v.z) || 1,
      add = Math.min(k, Math.max(0, 42 - hs));
    v.x += (v.x / hs) * add;
    v.z += (v.z / hs) * add;
    v.y = Math.max(v.y, 2);
    this.skimCd = 0.7;
    this._link('skim');
    this.emit('skim', what);
  }

  // ------------------------------------------------------------------ landings
  /** A tap just before touching down (or the instant after) rolls out of the landing with all the speed. */
  _queueRoll() {
    if (this.mode === 'ground') {
      if (this.groundTime > 0.12 || Math.hypot(this.vel.x, this.vel.z) < 8 || this.rollT > 0) return false;
      this._roll(false);
      return true;
    }
    if (this.mode !== 'air' || this.vel.y > -3) return false;
    const p = this.pos,
      v = this.vel,
      below = this.city.heightAt(p.x + v.x * 0.15, p.z + v.z * 0.15),
      gap = p.y - R - below;
    if (gap < 0 || gap / Math.max(1, -v.y) > 0.3) return false;
    this.rollQ = 0.4;
    return true;
  }

  _roll(atTouch) {
    this.rollT = 0.55;
    this.rollQ = 0;
    this.sliding = false;
    if (atTouch) this._link('roll');
    this.emit('roll', Math.hypot(this.vel.x, this.vel.z));
  }

  // ------------------------------------------------------------------ the beat
  /** A release: a perfect one adds a beat to the tempo, anything else loses it. */
  _beat(perfect, auto) {
    const before = this.tempo;
    if (perfect) this.tempo = Math.min(4, this.tempo + 1);
    else if (!auto) this.tempo = 0;
    else this.tempo = Math.max(0, this.tempo - 1);
    this.tempoT = 0;
    if (this.tempo !== before) this.emit('tempo', this.tempo, before);
  }
}
