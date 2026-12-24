// Reaching things: zipping to a ledge.
// Mixed into Player (src/player/player.js): `this` is the hero.
//
// A zip reads in three beats.  The line flies out to the ledge (you can see it go, and you carry on as you were, the
// fall eased: a breath of hang).  It bites and hauls you in: your own momentum is bent round onto the line and the
// speed builds in a fraction of a second, never in one frame.  It eases off as you reach the edge, aimed just outside
// and above the lip so the path never cuts through the building, and pops you up and over onto the roof with your
// speed carried into it.  Holding, it does not ease off: at the ledge it springs you up and on, the way you were flying
// when you threw it and as fast (a point launch).
import { angDiff, clamp } from '../core/util.js';
import { G, R, _hit, _res } from './physics.js';

export const ZIP = {
  line: 300, // how fast the line flies out (m/s)
  acc: 150, // how hard it hauls once it bites (m/s²)
  brake: 100, // how hard it eases off toward the edge (m/s²)
  out: 17, // the speed you come up to the edge at (m/s)
  spot: 7, // and down onto a roof spot at
  lift: 1.8, // how far above the lip, and
  off: 0.9, // how far out from the wall, the haul aims (clear of the parapet)
};
/**
 * A door that is near and out of sight.  Behind something: the line goes to the corner it can be seen from, or over the
 * roof in the way.  On a roof far above: it goes straight up the face, as much of it at a time as a line will reach.
 * The next press (or the same one, held) goes on from there.
 */
const WAY = {
  every: 0.24, // how often it looks (seconds),
  yaw: [0.3, 0.6, 0.95, 1.3, 1.65], // how far round to either side,
  step: [9, 16, 24, 33, 42], // and how far along (m)
  up: 42, // the most it goes up to get over a roof in the way (m), and
  over: 7, // what that has to save against going round,
  off: [0.9, 2.2, 3.6], // how far out from the face it goes up (m), the nearest that is clear of what juts out of it
  turn: 7, // how much shorter another way has to be before it is offered instead of the last
  max: 2, // how many corners in a row
  near: 45, // how near the foot of a tower (m) its roof can be gone for from,
  high: 20, // when it is this far up, and
  reach: 0.7, // how much of a line's length one throw goes up
  open: 55, // on a wall with the door still a long way off: how much clear air toward it there has to be round the corner (m)
  wall: 1.35, // how much further the line to a door goes for somebody holding on to a wall: they can take aim
};
/**
 * Which ledge a tap goes to: the nearest to where they are looking, by where the ledge itself is in the frame.  (It went by
 * the way the ray went that found it, and the ledge can be forty metres up the wall from there.)
 */
const AIM = {
  yaw: [0, -0.1, 0.1, -0.22, 0.22], // the fan it looks along: how far to either side (radians),
  pitch: [0.2, 0.42, 0.02, -0.12, -0.25, 0.7, -0.45], // and how far up or down
  level: 0.1, // they look a little over level (radians),
  follow: 0.4, // and this much of the way up or down that they are flying
  side: 0.36, // further off than this to a side,
  over: 0.95, // or up, or
  under: 0.62, // below where they look, it is out of the frame
  wall: 26, // ...but the top of a wall right in front of them, this near (m), will do when there is nothing else: it is that or into it
  dist: 34, // the best sort of distance (m): nearer it is no help, further it is a long way to be committed to
  spot: 0.45, // a spot on an open roof is worth this much less than a ledge
  keep: 0.5, // another has to be better by this much before the mark goes to it from the one it is on
  stands: 0.45, // and what was marked this lately is what a tap goes to (seconds: a tap takes a moment, and is meant for what was seen)
};
/** A point launch: up and on off the ledge, the way they were flying. */
const LAUNCH = {
  end: 27, // the least the line brings them to the ledge at (m/s: easing off to be sprung away again was a stop and a kick)
  near: 3, // it is only to be had at the ledge: this near it (m)
  fly: 0.6, // the way it goes: so much of the way they were flying when they threw the line,
  face: 0.4, // so much of the way they face,
  into: 0.3, // and at least this much of it on over the roof and not along the edge
  more: 2, // how much faster it is than they came (m/s),
  least: 24, // no slower than this,
  most: 40, // and no faster
  up: 15, // and up (m/s)
  bend: 22, // how quickly the haul is bent into it (1/s), and
  secs: 0.14, // for how long: all in one frame it was a jolt
  tire: 0.75, // one after another, with no swing or landing between them, each has this much of the last in it: a launch is for
  // getting out of a swing and into the next, and sprung from ledge to ledge it was a faster way about than swinging was
  slow: 20, // (down to this, m/s), and
  haul: 30, // the line for it hauls no faster than this, or than they were going (m/s)
  rest: 0.5, // a thumb left down takes no line before this (seconds): the top of the launch is theirs
  // Timed: a thumb put down as they get to the ledge, and not one that has been down all along (src/player/move_chain.js)
  early: 0.2, // from this long before they are there (seconds; the line goes gold for it),
  late: 0.18, // to this long after
  best: 8, // it is this much faster than they came (m/s),
  bestLeast: 30, // no slower than this, and
  bestMost: 44, // no faster,
  bestUp: 17.5, // it goes higher, and
  bestTire: 0.85, // one after another they tire less
};
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Turns velocity `v` a share `k` of the way round toward the unit direction (ux,uy,uz), and gives it speed `spd`. */
function turnToward(v, ux, uy, uz, k, spd) {
  const m = Math.hypot(v.x, v.y, v.z);
  if (m < 0.5) return v.set(ux * spd, uy * spd, uz * spd);
  const vx = v.x / m,
    vy = v.y / m,
    vz = v.z / m,
    ang = Math.acos(clamp(vx * ux + vy * uy + vz * uz, -1, 1));
  if (ang < 1e-4) return v.set(vx * spd, vy * spd, vz * spd);
  // about the axis from where you are going to where the line pulls (straight back: about a level axis)
  let ax = vy * uz - vz * uy,
    ay = vz * ux - vx * uz,
    az = vx * uy - vy * ux,
    al = Math.hypot(ax, ay, az);
  if (al < 1e-5) {
    ax = -vz;
    ay = 0;
    az = vx;
    al = Math.hypot(ax, az);
    if (al < 1e-5) (ax = 1), (az = 0), (al = 1);
  }
  ax /= al;
  ay /= al;
  az /= al;
  const a = ang * k,
    c = Math.cos(a),
    s = Math.sin(a),
    dot = ax * vx + ay * vy + az * vz;
  return v.set(
    (vx * c + (ay * vz - az * vy) * s + ax * dot * (1 - c)) * spd,
    (vy * c + (az * vx - ax * vz) * s + ay * dot * (1 - c)) * spd,
    (vz * c + (ax * vy - ay * vx) * s + az * dot * (1 - c)) * spd,
  );
}

export class ReachMoves {
  /** What a tap goes to: the ledge that was marked, if it still can be had, or else the best there is. */
  _tapPerch() {
    const o = this.offer;
    return o && this.clock - o.at < AIM.stands && this._reaches(o) ? o : this.findPerch();
  }
  /** Is it clear all the way to where the haul to a ledge ends, just off its lip? */
  _reaches(o) {
    const p = this.pos,
      dx = o.ax - p.x,
      dy = o.ay - p.y - 0.5,
      dz = o.az - p.z,
      d = Math.hypot(dx, dy, dz);
    return d > 6 && !(this.city.raycast(p.x, p.y + 0.5, p.z, dx / d, dy / d, dz / d, d, _hit, false) && _hit.t < d - 0.4);
  }
  /** A ledge or rooftop to zip to, where the player is looking, with a clear haul to it. */
  findPerch() {
    const p = this.pos,
      city = this.city,
      range = this.stats.zipRange;
    const fx = this.fx,
      fz = this.fz,
      rx = -fz,
      rz = fx;
    const look = clamp(AIM.level + Math.atan2(this.vel.y, Math.max(Math.hypot(this.vel.x, this.vel.z), 12)) * AIM.follow, -0.3, 0.4);
    // how far from what they are looking for a ledge at (x, y, z) is: the less the better, Infinity out of the frame
    const off = (x, y, z, spot) => {
      const dx = x - p.x,
        dz = z - p.z,
        d = Math.hypot(dx, y - p.y, dz),
        up = Math.atan2(y - p.y, Math.hypot(dx, dz)) - look,
        aside = Math.abs(Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz)),
        over = up + look > AIM.over;
      if (aside > AIM.side || up < -AIM.under || (over && (spot || d > AIM.wall))) return Infinity;
      return aside * 2.2 + Math.abs(up) * 1.6 + Math.abs(d - AIM.dist) / 60 + (spot ? AIM.spot : 0) + (over ? 3 : 0);
    };
    let best = null,
      bs = Infinity;
    // the one that is marked stands until another is a good deal better, so the mark does not hop about as they fall
    const was = this.offer;
    this.offer = null;
    if (was && this.clock - was.at < AIM.stands) {
      const at = was.lip || was,
        s = off(at.x, at.y, at.z, !was.lip) - AIM.keep;
      if (s < bs && Math.hypot(was.x - p.x, was.y - p.y, was.z - p.z) < range * 1.1 && this._reaches(was)) (bs = s), (best = was);
    }
    for (const yawOff of AIM.yaw)
      for (const pitch of AIM.pitch) {
        const cp = Math.cos(pitch),
          c = Math.cos(yawOff),
          s = Math.sin(yawOff);
        const dx = (fx * c + rx * s) * cp,
          dz = (fz * c + rz * s) * cp,
          dy = Math.sin(pitch);
        if (!city.raycast(p.x, p.y + 0.5, p.z, dx, dy, dz, range, _hit, false) || !_hit.prism) continue;
        const pr = _hit.prism;
        let x, y, z, lip;
        if (_hit.ny > 0.5) {
          x = _hit.x;
          y = _hit.y + R;
          z = _hit.z;
          lip = null;
        } else {
          if (pr.y1 - _hit.y > 46) continue;
          x = _hit.x - _hit.nx * 1.1;
          z = _hit.z - _hit.nz * 1.1;
          y = pr.y1 + R;
          if (city.heightAt(x, z) > pr.y1 + 0.5) continue;
          lip = { x: _hit.x, y: pr.y1, z: _hit.z, nx: _hit.nx, nz: _hit.nz };
        }
        const d = Math.hypot(x - p.x, y - p.y, z - p.z);
        if (d < 7 || d > range * 1.1) continue;
        const score = lip ? off(lip.x, lip.y, lip.z, false) : off(x, y, z, true);
        if (score >= bs) continue;
        // the haul goes to a point just off the lip: it must be clear all the way (or the ledge is not offered)
        const to = lip
          ? { x, y, z, lip, ax: lip.x + lip.nx * ZIP.off, ay: lip.y + ZIP.lift + R, az: lip.z + lip.nz * ZIP.off }
          : { x, y, z, lip, ax: x, ay: y + 0.15, az: z };
        if (!this._reaches(to)) continue;
        bs = score;
        best = to;
      }
    if (best) best.at = this.clock;
    return (this.offer = best);
  }

  /**
   * Whether a line would reach the door being raced for (`doorFor`, set by the race): near, and nothing in the way.  When
   * something is, `doorAt` is the way round it instead ({x, y, z, of: the door, over}).
   */
  _doorTick(dt) {
    const D = this.doorFor,
      m = this.mode;
    if (m === 'ground' || m === 'swing' || !D) this.ways = 0;
    if (!D || (m !== 'air' && m !== 'swing' && m !== 'wall')) return (this.doorAt = null);
    const was = this.doorAt;
    if ((this.doorT -= dt) > 0 && (!was || (was.of || was) === D)) return;
    this.doorT = 0.08;
    const p = this.pos,
      d = Math.hypot(D.x - p.x, D.y + 2.2 - p.y, D.z - p.z),
      far = this.stats.doorLine * (m === 'wall' ? WAY.wall : 1);
    if (D.y - p.y > WAY.high && Math.hypot(D.x - p.x, D.z - p.z) < WAY.near && !(d < far && this._sees(p.x, p.y + 0.4, p.z, D.x, D.y + 2.2, D.z)))
      return (this.doorAt = this._upTo(D));
    if (d > far && m === 'wall' && this.wallKind === 'up') {
      // a long way off yet, and nothing in front of them but a wall: a line takes them round the end of it, or over
      if (was && was.of === D && (this.wayT -= 0.08) > 0) return;
      this.wayT = WAY.every;
      return (this.doorAt = this._offWall(D, was && was.of === D ? was : null));
    }
    if (d > far || d < 6) return (this.doorAt = null);
    if (this._sees(p.x, p.y + 0.4, p.z, D.x, D.y + 2.2, D.z)) {
      this.ways = 0;
      return (this.doorAt = D);
    }
    if (was && was.of === D && (this.wayT -= 0.08) > 0) return;
    this.wayT = WAY.every;
    this.doorAt = this.ways < WAY.max ? this._wayTo(D, was && was.of === D ? was : null) : null;
  }
  _sees(ax, ay, az, bx, by, bz, short = 2.5) {
    const dx = bx - ax,
      dy = by - ay,
      dz = bz - az,
      d = Math.hypot(dx, dy, dz) || 1;
    return !(this.city.raycast(ax, ay, az, dx / d, dy / d, dz / d, d, _hit, false) && _hit.t < d - short);
  }
  /** Up the face of the tower the door is on top of: to its roof, or as far toward it as the line goes. */
  _upTo(D) {
    const p = this.pos,
      off = this.mode === 'wall' ? 1 : 0,
      ox = p.x + this.wallN.x * off,
      oy = p.y + 0.5,
      oz = p.z + this.wallN.z * off,
      l = Math.hypot(D.x - ox, D.z - oz) || 1;
    if (!this.city.raycast(ox, oy, oz, (D.x - ox) / l, 0, (D.z - oz) / l, WAY.near, _hit, false) || !_hit.prism) return null;
    const x = _hit.x + _hit.nx * 1.1,
      z = _hit.z + _hit.nz * 1.1,
      top = _hit.prism.y1 + 2.4,
      y = Math.min(top, oy + this.stats.tether * WAY.reach);
    return this._sees(ox, oy, oz, x, y, z, 1.5) ? { x, y, z, of: D, over: y === top, up: true } : null;
  }
  /** Off a wall and on toward a door that is out of reach: the nearest place a line gets to with open air that way. */
  _offWall(D, was) {
    const p = this.pos,
      city = this.city,
      ox = p.x + this.wallN.x,
      oy = p.y + 0.5,
      oz = p.z + this.wallN.z,
      to = Math.atan2(D.x - ox, D.z - oz),
      need = Math.min(WAY.open, Math.hypot(D.x - ox, D.z - oz) - 4),
      free = (x, y, z) => !city.raycast(x, y, z, Math.sin(to), 0, Math.cos(to), need, _hit, false);
    if (free(ox, oy, oz)) return null; // (it is open from here: a kick off the wall is all it takes)
    let best = null,
      bs = 1e9;
    const y = oy + 4;
    for (const a of WAY.yaw)
      for (const side of [1, -1]) {
        const ux = Math.sin(to + a * side),
          uz = Math.cos(to + a * side),
          open = city.raycast(ox, oy, oz, ux, 0, uz, 45, _hit, false) ? _hit.t : 45;
        for (const s of WAY.step) {
          if (s > open - 3) break;
          const l = s * (1.6 - Math.cos(a)); // (a way that goes on toward the door is worth more than one across it)
          if (l >= bs) break;
          const x = ox + ux * s,
            z = oz + uz * s;
          if (!free(x, y, z)) continue;
          bs = l;
          best = { x, y, z, of: D, over: false };
          break;
        }
      }
    if (!best) best = this._lip(D, ox, oy, oz);
    if (was && best && !was.over && Math.hypot(was.x - best.x, was.z - best.z) < WAY.turn && was.y > oy - 2 && this._sees(ox, oy, oz, was.x, was.y, was.z, 1.5))
      return was;
    return best;
  }
  /** The lip of the roof right above a climber, when nothing juts out on the way up to it. */
  _lip(D, ox, oy, oz) {
    if (!this.city.raycast(ox, oy, oz, -this.wallN.x, 0, -this.wallN.z, 4, _hit, false) || !_hit.prism) return null;
    const y = _hit.prism.y1 + 2.4;
    return y - oy > 6 && y - oy < this.stats.tether * WAY.reach && this._sees(ox, oy, oz, ox, y, oz, 1.5) ? { x: ox, y, z: oz, of: D, over: true } : null;
  }
  /** The nearest place a line reaches that the door can be seen from: round the side of what is in the way, or over it. */
  _wayTo(D, was) {
    const p = this.pos,
      city = this.city,
      off = this.mode === 'wall' ? 1 : 0, // (on a wall: from just clear of it)
      ox = p.x + this.wallN.x * off,
      oy = p.y + 0.5,
      oz = p.z + this.wallN.z * off,
      to = Math.atan2(D.x - ox, D.z - oz),
      long = (x, y, z) => Math.hypot(x - ox, y - oy, z - oz) + Math.hypot(D.x - x, D.y - y, D.z - z);
    let best = null,
      bs = 1e9;
    const y = Math.max(oy, D.y + 5);
    for (const a of WAY.yaw)
      for (const side of [1, -1]) {
        const ux = Math.sin(to + a * side),
          uz = Math.cos(to + a * side),
          open = city.raycast(ox, oy, oz, ux, 0, uz, 45, _hit, false) ? _hit.t : 45;
        for (const s of WAY.step) {
          if (s > open - 3) break;
          const x = ox + ux * s,
            z = oz + uz * s,
            l = long(x, y, z);
          if (l >= bs) break; // (and further along is longer still)
          if (!this._sees(x, y, z, D.x, D.y + 2.2, D.z)) continue;
          bs = l;
          best = { x, y, z, of: D, over: false };
          break;
        }
      }
    // over the roof in the way, if it is not far up and not too deep to look down the other side of
    if (city.raycast(ox, oy, oz, Math.sin(to), 0, Math.cos(to), 40, _hit, false) && _hit.prism && _hit.prism.y1 - oy < WAY.up) {
      const { nx, nz, x: hx, z: hz } = _hit,
        up = _hit.prism.y1 + 2.4,
        // up the face, and out from it as far as clears whatever juts out of it higher up (a cornice, a storey wider than this one)
        out = WAY.off.find((k) => this._shaft(hx + nx * (k - 0.5), hz + nz * (k - 0.5), oy, up)),
        x = hx + nx * out,
        z = hz + nz * out,
        l = long(x, up, z) + WAY.over;
      if (out && !(this.badWay && Math.hypot(x - this.badWay.x, up - this.badWay.y, z - this.badWay.z) < 6) && l < bs && this._sees(ox, oy, oz, x, up, z, 1.5))
        for (const k of [10, 20, 30])
          if (this._sees(x + Math.sin(to) * k, up + WAY.over, z + Math.cos(to) * k, D.x, D.y + 2.2, D.z)) {
            bs = l;
            best = { x, y: up, z, of: D, over: true };
            break;
          }
    }
    // the way already offered stands until another is a good deal shorter, so the mark does not hop about
    if (was && (!best || long(was.x, was.y, was.z) < bs + WAY.turn) && this._sees(ox, oy, oz, was.x, was.y, was.z, 1.5)) return was;
    return best;
  }
  /** The line goes to the door itself, and hauls the hero in to it (or to the corner or the roof it is behind). */
  _doorLine() {
    const D = this.doorAt,
      way = D.of ? D : null,
      up = way ? 0 : 1.6 + R;
    this._startZip({ x: D.x, y: D.y + (way ? 0 : R), z: D.z, lip: null, ax: D.x, ay: D.y + up, az: D.z, door: true }, false);
    const z = this.zipS;
    z.door = true;
    z.way = way;
    z.top = Math.max(z.top, Math.min(64, this.vel.length() + 8)); // (never slower for having thrown it)
    z.end = way && way.up && !way.over ? 42 : 20; // (part of the way up a tower, the next throw takes it from there)
    this.doorAt = null;
    this.emit('doorLine', !!way);
  }
  /** Hauled to the corner (or over the lip of the roof): thrown on round it at the door, which is in sight from here. */
  _rounded(way, hold) {
    if (way.up && !way.over && hold && this.doorFor === way.of) {
      this.doorAt = this._upTo(way.of);
      if (this.doorAt) return this._doorLine();
    }
    const D = way.of,
      p = this.pos,
      dx = D.x - p.x,
      dz = D.z - p.z,
      l = Math.hypot(dx, dz) || 1,
      out = clamp(this.vel.length(), 18, 26);
    if (way.up && !way.over) this.vel.set((dx / l) * 2, 24, (dz / l) * 2);
    else this.vel.set((dx / l) * out, way.over ? 11 : 4, (dz / l) * out);
    this.heading += angDiff(this.heading, Math.atan2(-dx, -dz));
    this.mode = 'air';
    this.airTime = this.modeTime = this.zipShot = 0;
    this.jumpsLeft = this.stats.doubleJump;
    this.swingLock = 0.12;
    this.doorT = 0;
    if (!way.up) this.ways++;
    this.emit('launch', true);
  }
  /** Handed over on the line: it springs the hero off, up and on, along the front of the building if that is what is ahead. */
  doorDone() {
    if (this.mode !== 'zip' || !this.zipS.door) return;
    const p = this.pos,
      v = this.vel,
      hs = Math.hypot(v.x, v.z) || 1;
    let fx = v.x / hs,
      fz = v.z / hs;
    if (this.city.raycast(p.x, p.y + 1, p.z, fx, 0.35, fz, 32, _hit, false)) {
      const n = fx * _hit.nx + fz * _hit.nz;
      let tx = fx - n * _hit.nx,
        tz = fz - n * _hit.nz,
        tl = Math.hypot(tx, tz);
      if (tl < 0.05) (tx = -_hit.nz), (tz = _hit.nx), (tl = 1);
      fx = tx / tl;
      fz = tz / tl;
      this.heading += angDiff(this.heading, Math.atan2(-fx, -fz));
    }
    const out = clamp(hs, 22, 34);
    this.mode = 'air';
    this.airTime = this.modeTime = this.zipShot = 0;
    this.jumpsLeft = this.stats.doubleJump;
    v.set(fx * out, 14, fz * out);
    this.swingLock = 0.3;
    this.emit('launch', true);
  }

  /** Is it open air all the way up from `y0` to `y1` at (x, z)?  (Something that juts out of a wall overhead has only an underside, which a ray up does not see.) */
  _shaft(x, z, y0, y1) {
    for (let y = y0; y < y1; y += 0.8) if (this.city.solidAt(x, y, z)) return false;
    return true;
  }
  _startZip(perch, launch) {
    if (this.mode === 'swing') this._release(false, true);
    const p = this.pos;
    this.zipTarget.set(perch.x, perch.y, perch.z);
    const lip = perch.lip;
    const d = Math.hypot(perch.ax - p.x, perch.ay - p.y, perch.az - p.z);
    // how much roof there is past the landing spot, the way you will be going, before it drops away or a taller part
    // rises: the haul eases off to a speed that stops on it (a narrow roof gets a gentle arrival, a wide one more speed)
    let ux = lip ? -lip.nx : perch.x - p.x,
      uz = lip ? -lip.nz : perch.z - p.z;
    const ul = Math.hypot(ux, uz) || 1,
      roof = perch.y - R;
    ux /= ul;
    uz /= ul;
    let room = 10;
    for (let k = 1; k <= 10; k++)
      if (Math.abs(this.city.heightAt(perch.x + ux * k, perch.z + uz * k) - roof) > 1.5) {
        room = k;
        break;
      }
    const fits = clamp((room - 1.5) / 0.55, 3, 12);
    this.zipS = {
      ax: perch.ax,
      ay: perch.ay,
      az: perch.az,
      lip,
      bit: false,
      t: 0,
      shot: clamp(d / ZIP.line, 0.06, 0.15), // the line's flight
      s: 0, // the speed the line is hauling at
      top: this.sprung && !perch.door ? Math.max(LAUNCH.haul, this.vel.length()) : clamp(26 + d * 0.6, 30, 64), // a long zip gets up to more speed than a short one
      over: false,
      end: Math.min(lip ? ZIP.out : ZIP.spot, fits), // the speed it eases off to before the roof
      onto: Math.min(ZIP.out * 0.6, fits), // and over onto it at
      stuck: 0,
      inx: this.vel.x, // the way they were flying when they threw it (LAUNCH)
      inz: this.vel.z,
      off: -1, // how long they have been springing off for (seconds; not yet)
      lx: 0, // and the velocity they are off at
      ly: 0,
      lz: 0,
      // jumping off it (src/player/move_chain.js)
      now: false, // whether this is the moment for it: the line is gold
      pressed: false, // whether the thumb has been put down on the way,
      go: false, // whether they are to be sprung off whether it stays down or not,
      timed: false, // and whether it was put down at the right moment
      turned: 0, // how far round they have turned on the way (radians)
      thereT: -1, // how long ago they got to the ledge (seconds; not yet)
    };
    this.offer = null;
    this.zipShot = 0;
    this.mode = 'zip';
    this.modeTime = 0;
    this.diving = false;
    this.zipLaunch = launch;
    this._bank('line');
    this.emit('zip', !!perch.door);
  }

  _zip(h, hold) {
    const p = this.pos,
      v = this.vel,
      z = this.zipS,
      t = this.zipTarget,
      lip = z.lip;
    z.t += h;
    // holding, it is a launch they are after, and they go on facing the way they were flying; or else
    // face where you are going over (the landing spot), once it is not straight above or below
    const spring = (hold || this.zipLaunch || z.go) && !z.door,
      hx = t.x - p.x,
      hz = t.z - p.z;
    if (hx * hx + hz * hz > 2 && !spring) this.heading += angDiff(this.heading, Math.atan2(-hx, -hz)) * Math.min(1, 8 * h);
    if (!z.bit) {
      // the line is in flight: carry on as you were, the fall eased
      this.zipShot = Math.min(1, z.t / z.shot);
      const k = Math.exp(-1.5 * h);
      v.x *= k;
      v.z *= k;
      v.y = (v.y - G * 0.45 * h) * (v.y < 0 ? Math.exp(-3 * h) : 1);
      this._zipMove(h);
      if (this.mode === 'zip' && z.t >= z.shot) {
        z.bit = true;
        z.t = 0;
        this.zipShot = 1;
        this.emit('zipBite');
      }
      return;
    }
    if (z.off >= 0) return this._springing(h);
    // up off the lip, the line takes you over it onto the roof: a curve, not a corner (or, holding, you spring off).
    // (At the ledge, that is, and not anywhere that is higher than it: a ledge below was sprung off from fifty metres away)
    const near = Math.hypot(z.ax - p.x, z.az - p.z),
      there = near < LAUNCH.near && (lip ? p.y > z.ay - 0.3 || Math.hypot(near, z.ay - p.y) < 2.2 : Math.abs(z.ay - p.y) < LAUNCH.near);
    if (z.thereT >= 0) z.thereT += h;
    else if (there) z.thereT = 0;
    // the moment to jump off it: from just before they get there, at the speed they are coming in at, to just after
    const lack = Math.max(0, Math.hypot(near, z.ay - p.y) - LAUNCH.near) / Math.max(8, v.length());
    z.now = !z.door && z.off < 0 && (z.thereT >= 0 ? z.thereT < LAUNCH.late : lack < LAUNCH.early);
    if (spring && (there || (z.go && z.over))) return this._spring();
    if (there && lip) z.over = true;
    const ax = z.over ? t.x : z.ax,
      ay = z.over ? t.y + 0.9 : z.ay + (spring && !lip ? 1.6 : 0), // (off an open roof it is sprung from just over it)
      az = z.over ? t.z : z.az,
      dx = ax - p.x,
      dy = ay - p.y,
      dz = az - p.z,
      d = Math.hypot(dx, dy, dz) || 1e-3;
    // the haul: your own momentum turned onto the line (speed kept, direction bent round), then up to speed quickly
    // but never in one frame, and eased off toward the edge so you come over it at ZIP.out
    const ramp = smooth(z.t / 0.12);
    const want = z.over ? z.onto : Math.min(z.top, Math.sqrt((spring ? Math.max(z.end, LAUNCH.end) : z.end) ** 2 + 2 * ZIP.brake * Math.max(0, d - 1)));
    const spd = v.length();
    z.s = Math.max(0, spd + clamp(want - spd, -ZIP.brake * 1.5 * h, ZIP.acc * ramp * h));
    // (and round harder the nearer it is: at one rate all the way they were still swinging wide at the ledge, and into the wall under it)
    turnToward(v, dx / d, dy / d, dz / d, 1 - Math.exp(-(z.over ? 8 : 7 * clamp(14 / d, 1, 3)) * (0.25 + 0.75 * ramp) * h), z.s);
    const wx = p.x,
      wy = p.y,
      wz = p.z;
    this._zipMove(h);
    if (this.mode !== 'zip') return;
    // (by how far they have got, and not by how hard the line is pulling: up against the underside of something it pulls as hard as ever)
    const along = ((p.x - wx) * dx + (p.y - wy) * dy + (p.z - wz) * dz) / d / h;
    z.stuck = along < 3 && z.t > 0.25 ? z.stuck + h : 0;
    // there: in over the lip (or at a roof spot), and the fall takes it from here with the speed you have
    const inside = lip && (p.x - lip.x) * lip.nx + (p.z - lip.z) * lip.nz < -0.7 && p.y > lip.y + R;
    if (inside || d < Math.max(0.9, z.s * h * 1.5) || this.modeTime > 2.8) return z.way ? this._rounded(z.way, hold) : spring ? this._spring() : this._zipOut();
    if (z.stuck > 0.2) {
      // something got in the way after all: let go, and not that way again
      if (z.way) this.badWay = z.way;
      this.mode = 'air';
      this.airTime = 0;
      this.zipShot = 0;
      this.emit('bonk');
    }
  }

  /** One step of a zip: move, and never through a wall (slide along it); touching down on a roof ends it. */
  _zipMove(h) {
    const p = this.pos,
      v = this.vel;
    p.x += v.x * h;
    p.y += v.y * h;
    p.z += v.z * h;
    this.city.collide(p, R, v.y, _res);
    if (_res.wall) {
      // run into the wall on the way and the haul turns it into speed up the face (no dead stop)
      const vn = v.x * _res.nx + v.z * _res.nz;
      if (vn < 0) {
        v.x -= vn * _res.nx;
        v.z -= vn * _res.nz;
        if (this.zipS.ay > p.y + 1) v.y = Math.max(v.y, 0) - vn * 0.75;
      }
    }
    // touching down: the end of it near the spot (or slow), or else a roof on the way, slid along as the line hauls
    if (_res.ground && v.y <= 0.5 && this.zipS.bit && v.length() > 12 && this.zipTarget.distanceTo(p) > 3) v.y = Math.max(v.y, 0);
    else if (_res.ground && v.y <= 0.5) {
      this.mode = 'ground';
      this.groundTime = 0;
      this.onRoof = _res.roof;
      this.zipShot = 0;
      v.y = 0;
      this.jumpsLeft = this.stats.doubleJump;
      this.emit('land', 0, _res.roof, 0);
    }
  }

  /** At the ledge, holding: sprung up and on the way they were flying (and are facing), over the roof and not back off it. */
  _spring() {
    const z = this.zipS,
      lip = z.lip,
      came = Math.hypot(z.inx, z.inz),
      fly = came > 8 ? LAUNCH.fly / came : 0, // (hanging in the air they were going nowhere: it is where they face)
      c = Math.cos(z.turned), // (and turned on the way up, the way they were flying turns with them)
      s = Math.sin(z.turned);
    let x = (z.inx * c + z.inz * s) * fly + this.fx * LAUNCH.face,
      y = (z.inz * c - z.inx * s) * fly + this.fz * LAUNCH.face,
      l = Math.hypot(x, y) || 1;
    x /= l;
    y /= l;
    const on = lip ? -(x * lip.nx + y * lip.nz) : 1;
    if (on < LAUNCH.into) {
      x -= lip.nx * (LAUNCH.into - on);
      y -= lip.nz * (LAUNCH.into - on);
      l = Math.hypot(x, y) || 1;
      x /= l;
      y /= l;
    }
    const n = this.sprung++,
      t = z.timed,
      out = n
        ? Math.max(LAUNCH.slow, Math.min(came, LAUNCH.most) * (t ? LAUNCH.bestTire : LAUNCH.tire))
        : t
          ? clamp(came + LAUNCH.best, LAUNCH.bestLeast, LAUNCH.bestMost)
          : clamp(came + LAUNCH.more, LAUNCH.least, LAUNCH.most);
    z.lx = x * out;
    z.ly = t ? LAUNCH.bestUp : LAUNCH.up;
    z.lz = y * out;
    z.off = 0;
    z.now = false;
  }
  /** Springing off: the haul bent up and on into the launch, and then they are away. */
  _springing(h) {
    const z = this.zipS,
      v = this.vel,
      k = 1 - Math.exp(-LAUNCH.bend * h);
    v.x += (z.lx - v.x) * k;
    v.y += (z.ly - v.y) * k;
    v.z += (z.lz - v.z) * k;
    this._zipMove(h);
    if (this.mode !== 'zip' || (z.off += h) < LAUNCH.secs) return;
    this._offLine(LAUNCH.rest);
    this.heading += angDiff(this.heading, Math.atan2(-v.x, -v.z)) * 0.5;
    this.floatT = z.timed ? 0.6 : 0.4; // a beat of hang time at the top of it, as off a line
    // it is a beat like any other: timed, it counts as a release that was
    if (z.timed) {
      this._beat(true, false);
      this._link('launch');
    } else this._keepBeat();
    this.emit('launch', false, z.timed);
  }
  /** Off a zip's line and into the air; no other line for `rest` seconds. */
  _offLine(rest) {
    this.mode = 'air';
    this.airTime = 0;
    this.modeTime = 0;
    this.zipShot = 0;
    this.jumpsLeft = this.stats.doubleJump;
    this.swingLock = rest;
  }

  /** Over the top: a hop onto the roof with the speed carried into it. */
  _zipOut() {
    const z = this.zipS,
      v = this.vel,
      lip = z.lip;
    this._offLine(0.3);
    // the line lets go: you carry the haul's own speed over onto the roof (no jolt), lifted a touch, and never so
    // fast that you sail off the far side of a narrow one
    v.y = Math.max(v.y, 1);
    const p = this.pos,
      hs = Math.hypot(v.x, v.z),
      roof = lip ? lip.y : this.zipTarget.y - R;
    if (hs > 3)
      for (let k = 2; k <= 10; k += 2) {
        if (k > hs * 0.55 + 1.5) break;
        if (Math.abs(this.city.heightAt(p.x + (v.x / hs) * k, p.z + (v.z / hs) * k) - roof) > 1.5) {
          const keep = Math.max(3, (k - 1.5) / 0.55) / hs;
          v.x *= keep;
          v.z *= keep;
          break;
        }
      }
    this.emit('vault');
  }
}
