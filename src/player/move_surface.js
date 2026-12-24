// The city's own surfaces (src/world/surfaces.js) and the moves that use them: riding a washing line, bouncing off an
// awning, standing on a crown, whipping round a building corner onto the cross street, kicking off a wall, rolling
// out of a landing and skimming the roofs of the traffic.
// Mixed into Player (src/player/player.js): `this` is the hero.
import { angDiff, clamp } from '../core/util.js';
import { railY } from '../world/surfaces.js';
import { G, R, TRICKS } from './physics.js';

// a corner whip wants this much speed, and a steer this hard toward the corner to arm it
export const WHIP_MIN = 15,
  WHIP_ARM = 0.45,
  WHIP_CUE = 28; // the corner is marked, and the line goes onto it, from this far out
// how far ahead of touching down a tap (a roll) or a press (into an awning) counts: long enough to see the cue and act
const PRESS_AHEAD = 0.42;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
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
    this._keepBeat();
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

  /** An awning under the feet that you will be on in the next moment (a press now sinks you into it). */
  _padSoon() {
    const S = this.surfaces,
      v = this.vel;
    if (!S || !S.on || v.y > -2.5) return false;
    const p = this.pos,
      pd = S.padAt(p.x + v.x * 0.15, p.z + v.z * 0.15, 0.2),
      gap = p.y - R - (pd ? pd.top : 0);
    return !!pd && gap > -0.1 && gap / -v.y < PRESS_AHEAD;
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
    this._keepBeat();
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
   * The next building corner you could whip round, on either side: one face runs back along the way you are going and
   * the other off down the cross street, the building stands above you, and the turn round it is open air.  Measured
   * along the way you are travelling (not the way you face), so steering toward a corner does not lose it.
   * Returns { cx, cz, side, along, lat, ex, ez, phi } or null.  It only looks; nothing changes.
   */
  whipScan(reach = 34) {
    const p = this.pos,
      v = this.vel,
      hs = Math.hypot(v.x, v.z);
    if (hs < WHIP_MIN || this.diving || (this.mode !== 'swing' && this.mode !== 'air')) return null;
    const dx = v.x / hs,
      dz = v.z / hs,
      city = this.city;
    let best = null;
    city.forNear(p.x + dx * reach * 0.45, p.z + dz * reach * 0.45, reach * 0.8, (pr) => {
      if (pr.clutter || pr.y1 < p.y + 3 || pr.y0 > p.y - 1) return;
      const n = pr.n,
        pts = pr.pts;
      for (let i = 0; i < n; i++) {
        const cx = pts[i * 2],
          cz = pts[i * 2 + 1],
          ox = cx - p.x,
          oz = cz - p.z;
        if (ox * dx + oz * dz < -1 || ox * dx + oz * dz > reach) continue;
        // the face that runs back the way you came gives the street (s: along it, toward the corner)
        const nb = [(i + n - 1) % n, (i + 1) % n];
        let sx = 0,
          sz = 0,
          other = -1;
        for (let k = 0; k < 2; k++) {
          const j = nb[k],
            qx = pts[j * 2] - cx,
            qz = pts[j * 2 + 1] - cz,
            ql = Math.hypot(qx, qz) || 1;
          if ((-qx * dx - qz * dz) / ql > 0.75) {
            sx = -qx / ql;
            sz = -qz / ql;
            other = nb[1 - k];
          }
        }
        if (other < 0) continue;
        // measured in the street: how far along to the corner, how far out from the face
        const along = ox * sx + oz * sz,
          lat = -ox * sz + oz * sx,
          side = lat > 0 ? 1 : -1,
          la = Math.abs(lat);
        if (along < -1 || along > reach || la < 3.5 || la > 22 || (best && along >= best.along)) continue;
        const rx = -sz * side,
          rz = sx * side;
        // heading in toward the face: the line straightens you along the street, and there has to be room to
        if (la - (hs * Math.max(0, dx * rx + dz * rz)) / 8 < 2.5) continue;
        // the other face runs off down the cross street (square, or at Broadway's slant)
        const qx = pts[other * 2] - cx,
          qz = pts[other * 2 + 1] - cz,
          ql = Math.hypot(qx, qz) || 1,
          ex = qx / ql,
          ez = qz / ql,
          phi = Math.atan2(ex * rx + ez * rz, ex * sx + ez * sz);
        if (phi < 0.85 || phi > 2.3) continue;
        // and the run in along the street, the way round it and on down the cross street, clear of anything as high as you
        let clear = true;
        for (const k of [0.3, 0.6, 0.9]) if (city.heightAt(p.x + sx * along * k, p.z + sz * along * k) > p.y - 2.5) clear = false;
        // (the turn runs a little wide as it eases off, so its far half and the run out are checked a few metres out too)
        for (const [k, out, on] of [
          [0.34, 0, 0],
          [0.67, 0, 0],
          [0.67, 3, 0],
          [1, 0, 0],
          [1, 0, 5],
          [1, 0, 10],
          [1, 3, 0],
          [1, 3, 5],
          [1, 3, 10],
        ]) {
          const th = phi * k,
            rr = la + out,
            px = cx + rr * (-rx * Math.cos(th) + sx * Math.sin(th)) + ex * on,
            pz = cz + rr * (-rz * Math.cos(th) + sz * Math.sin(th)) + ez * on;
          if (city.heightAt(px, pz) > p.y - 2.5) {
            clear = false;
            break;
          }
        }
        if (clear) best = { cx, cz, side, along, lat: la, ex, ez, phi, sx, sz };
      }
    });
    return best;
  }

  /**
   * Each frame in the air or on a line: look out for the next corner (the cue marks it), and when you hold and steer
   * toward it the line goes onto it.  Returns true when the whip has fired.
   */
  _whipTick(dt, inp, hold) {
    if ((this.whipLook -= dt) <= 0) {
      this.whipLook = 0.08;
      const s = this.whipCd > 0 ? null : this.whipScan(),
        was = this.whipSeen;
      if (s && was && s.cx === was.cx && s.cz === was.cz) s.seenT = was.seenT;
      this.whipSeen = s;
    }
    const c = this.whipSeen;
    if (!c) return false;
    const p = this.pos;
    c.along = (c.cx - p.x) * c.sx + (c.cz - p.z) * c.sz;
    c.seenT = (c.seenT || 0) + dt;
    if (c.along < 0 || this.diving) {
      this.whipSeen = null;
      return false;
    }
    // (only once its mark has had a moment on screen: no whip comes without its cue)
    return hold && inp.steer * c.side >= WHIP_ARM && c.along <= WHIP_CUE && c.seenT >= 0.06 && !this.lineBlocked ? this._whipFire(c) : false;
  }

  _whipFire(c) {
    if (this.mode === 'swing') this._release(false, true);
    const p = this.pos,
      v = this.vel,
      hs = Math.hypot(v.x, v.z) || 1;
    this.whip = {
      cx: c.cx,
      cz: c.cz,
      sx: c.sx,
      sz: c.sz,
      side: c.side,
      phi: c.phi,
      sp: Math.max(hs, 24) + 3,
      y: p.y,
      t: 0,
      taut: false,
      r: 0,
      turn: 0,
      dx: v.x / hs,
      dz: v.z / hs,
    };
    this.whipSeen = null;
    this.anchor.set(c.cx, p.y + 5, c.cz);
    this.pivot.copy(this.anchor);
    this.mode = 'whip';
    this.modeTime = 0;
    this.diving = this.gliding = this.tucking = false;
    this.emit('whipStart', c, c.side);
    return true;
  }

  /**
   * The whip: the line is on the corner and carries you on, level, until you draw level with it, where it goes taut
   * and swings you round onto the cross street.  The curve comes on as the line bites (a tenth of a second) and eases
   * off over the last of the turn, like a road's transition curve, so the pull never arrives or leaves all at once;
   * the pace builds and the line lifts you as it lets go.  Nothing about the way you are moving jumps.
   */
  _whip(h, hold, steer) {
    const w = this.whip,
      p = this.pos,
      v = this.vel;
    w.t += h;
    let hs = Math.hypot(v.x, v.z) || 1,
      ux = v.x / hs,
      uz = v.z / hs;
    const late = w.taut && w.turn > w.phi - 0.55;
    // (on the way in the line hauls you to the corner; through the turn the pace holds, and builds into the sling)
    hs += ((late ? w.sp + 6 : w.taut ? w.sp : w.sp + 5) - hs) * (1 - Math.exp(-(late ? 7 : 4) * h));
    v.y += ((late ? 3.5 : -1) - v.y) * (1 - Math.exp(-6 * h));
    const ox = w.cx - p.x,
      oz = w.cz - p.z;
    if (!w.taut && ox * ux + oz * uz <= 0) {
      // level with the corner: the line goes taut at the length it has
      w.taut = true;
      w.tt = 0;
      w.r = clamp(Math.hypot(ox, oz), 3.5, 20);
      w.sgn = ux * oz - uz * ox > 0 ? 1 : -1;
    }
    if (w.taut) {
      w.tt += h;
      const a = (hs / w.r) * smooth(w.tt / 0.12) * (0.3 + 0.7 * smooth((w.phi - w.turn) / 0.4)) * h * w.sgn,
        c = Math.cos(a),
        sn = Math.sin(a),
        nx = ux * c - uz * sn;
      uz = ux * sn + uz * c;
      ux = nx;
      w.turn += Math.abs(a);
    } else {
      // on the way in, the line straightens you along the street
      const k = 1 - Math.exp(-8 * h);
      ux += (w.sx - ux) * k;
      uz += (w.sz - uz) * k;
      const ul = Math.hypot(ux, uz) || 1;
      ux /= ul;
      uz /= ul;
    }
    const x = p.x + ux * hs * h,
      y = p.y + v.y * h,
      z = p.z + uz * hs * h;
    if (this.city.solidAt(x, y, z)) return this._whipOut(false);
    p.set(x, y, z);
    v.x = ux * hs;
    v.z = uz * hs;
    // the body turns with the way it is going (the camera leans with it)
    const dh = angDiff(this.heading, Math.atan2(-ux, -uz)) * (1 - Math.exp(-(w.taut ? 30 : 12) * h));
    this.heading += dh;
    this.turnRate = dh / h;
    this.anchor.set(w.cx, w.y + 5, w.cz);
    if (w.taut && w.turn >= w.phi - 0.02) return this._whipOut(true);
    // let go and you fly off where you are pointing (round far enough, it still counts); steer hard away before the
    // line bites and it lets go of the corner
    if (!hold || (!w.taut && steer * w.side < -0.6)) return this._whipOut(w.taut && w.turn > w.phi * 0.6);
    if (w.taut ? w.tt > 1.2 : w.t > 1.4) this._whipOut(false);
  }

  _whipOut(clean) {
    const w = this.whip;
    this.whip = null;
    this.mode = 'air';
    this.airTime = 0;
    this.modeTime = 0;
    this.whipCd = 1.2;
    this.turnRate *= 0.5;
    if (clean) {
      // a breath of free flight on the sling before the next line can catch
      this.floatT = 0.35;
      this.swingLock = 0.3;
      this._link('whip');
      this._keepBeat();
      this.emit('whip', w.side);
    } else {
      this.swingLock = 0.1;
      this.emit('whipOff');
    }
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
    if (!this.rollSoon()) return false;
    this.rollQ = PRESS_AHEAD + 0.1;
    return true;
  }

  /** Coming down onto something solid in the next moment: a tap now rolls out of the landing. */
  rollSoon() {
    if (this.mode !== 'air' || this.vel.y > -3) return false;
    const p = this.pos,
      v = this.vel,
      below = this.city.heightAt(p.x + v.x * 0.15, p.z + v.z * 0.15),
      gap = p.y - R - below;
    return gap >= 0 && gap / Math.max(1, -v.y) <= PRESS_AHEAD;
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
