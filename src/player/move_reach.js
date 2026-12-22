// Reaching things: zipping to a ledge.
// Mixed into Player (src/player/player.js): `this` is the hero.
//
// A zip reads in three beats.  The line flies out to the ledge (you can see it go, and you carry on as you were, the
// fall eased: a breath of hang).  It bites and hauls you in: your own momentum is bent round onto the line and the
// speed builds in a fraction of a second, never in one frame.  It eases off as you reach the edge, aimed just outside
// and above the lip so the path never cuts through the building, and pops you up and over onto the roof with your
// speed carried into it; holding as you come over springs you off the ledge instead.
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
/** How far off the door being raced for a line can be thrown at it (m): the race ends on a throw, not on a landing. */
const DOOR_LINE = 58;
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
  /** A ledge or rooftop to zip to, roughly where the player is looking, with a clear haul to it. */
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
        const score = d * 0.02 + Math.abs(yawOff) * 2 + Math.abs(pitch - 0.2);
        if (score >= bs) continue;
        // the haul goes to a point just off the lip: it must be clear all the way (or the ledge is not offered)
        const ax = lip ? lip.x + lip.nx * ZIP.off : x,
          ay = lip ? lip.y + ZIP.lift + R : y + 0.15,
          az = lip ? lip.z + lip.nz * ZIP.off : z,
          ad = Math.hypot(ax - p.x, ay - p.y - 0.5, az - p.z);
        if (city.raycast(p.x, p.y + 0.5, p.z, (ax - p.x) / ad, (ay - p.y - 0.5) / ad, (az - p.z) / ad, ad, _hit, false) && _hit.t < ad - 0.4) continue;
        bs = score;
        best = { x, y, z, lip, ax, ay, az };
      }
    return best;
  }

  /** Whether a line would reach the door being raced for (`doorFor`, set by the race): near, and nothing in the way. */
  _doorTick(dt) {
    const D = this.doorFor,
      m = this.mode;
    if (!D || (m !== 'air' && m !== 'swing' && m !== 'wall')) return (this.doorAt = null);
    if ((this.doorT -= dt) > 0 && (!this.doorAt || this.doorAt === D)) return;
    this.doorT = 0.08;
    const p = this.pos,
      dx = D.x - p.x,
      dy = D.y + 2.2 - p.y,
      dz = D.z - p.z,
      d = Math.hypot(dx, dy, dz);
    this.doorAt = d < DOOR_LINE && d > 6 && !(this.city.raycast(p.x, p.y + 0.4, p.z, dx / d, dy / d, dz / d, d, _hit, false) && _hit.t < d - 2.5) ? D : null;
  }
  /** The line goes to the door itself, and hauls the hero in to it. */
  _doorLine() {
    const D = this.doorAt;
    this._startZip({ x: D.x, y: D.y + R, z: D.z, lip: null, ax: D.x, ay: D.y + R + 1.6, az: D.z, door: true }, false);
    const z = this.zipS;
    z.door = true;
    z.top = Math.max(z.top, Math.min(64, this.vel.length() + 8)); // (never slower for having thrown it)
    z.end = 20;
    this.doorAt = null;
    this.emit('doorLine');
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
      top: clamp(26 + d * 0.6, 30, 64), // a long zip gets up to more speed than a short one
      over: false,
      end: Math.min(lip ? ZIP.out : ZIP.spot, fits), // the speed it eases off to before the roof
      onto: Math.min(ZIP.out * 0.6, fits), // and over onto it at
      stuck: 0,
    };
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
    // face where you are going over (the landing spot), once it is not straight above or below
    const hx = t.x - p.x,
      hz = t.z - p.z;
    if (hx * hx + hz * hz > 2) this.heading += angDiff(this.heading, Math.atan2(-hx, -hz)) * Math.min(1, 8 * h);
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
    // up off the lip, the line takes you over it onto the roof: a curve, not a corner (or, holding, you spring off)
    if (lip && !z.over && (p.y > z.ay - 0.3 || Math.hypot(z.ax - p.x, z.ay - p.y, z.az - p.z) < 2.2)) {
      if (hold || this.zipLaunch) return this._zipOut(true);
      z.over = true;
    }
    const ax = z.over ? t.x : z.ax,
      ay = z.over ? t.y + 0.9 : z.ay,
      az = z.over ? t.z : z.az,
      dx = ax - p.x,
      dy = ay - p.y,
      dz = az - p.z,
      d = Math.hypot(dx, dy, dz) || 1e-3;
    // the haul: your own momentum turned onto the line (speed kept, direction bent round), then up to speed quickly
    // but never in one frame, and eased off toward the edge so you come over it at ZIP.out
    const ramp = smooth(z.t / 0.12);
    const want = z.over ? z.onto : Math.min(z.top, Math.sqrt(z.end * z.end + 2 * ZIP.brake * Math.max(0, d - 1)));
    const spd = v.length();
    z.s = Math.max(0, spd + clamp(want - spd, -ZIP.brake * 1.5 * h, ZIP.acc * ramp * h));
    turnToward(v, dx / d, dy / d, dz / d, 1 - Math.exp(-(z.over ? 8 : 7) * (0.25 + 0.75 * ramp) * h), z.s);
    this._zipMove(h);
    if (this.mode !== 'zip') return;
    const along = (v.x * dx + v.y * dy + v.z * dz) / d;
    z.stuck = along < 3 && z.t > 0.25 ? z.stuck + h : 0;
    // there: in over the lip (or at a roof spot), and the fall takes it from here with the speed you have
    const inside = lip && (p.x - lip.x) * lip.nx + (p.z - lip.z) * lip.nz < -0.7 && p.y > lip.y + R;
    if (inside || d < Math.max(0.9, z.s * h * 1.5) || this.modeTime > 2.8) return this._zipOut(!lip && (hold || this.zipLaunch));
    if (z.stuck > 0.2) {
      // something got in the way after all: let go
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

  /** Over the top: a hop onto the roof with the speed carried into it, or (holding) a spring off the ledge. */
  _zipOut(launch) {
    const z = this.zipS,
      v = this.vel,
      lip = z.lip;
    let fx = lip ? -lip.nx : v.x,
      fz = lip ? -lip.nz : v.z;
    const fl = Math.hypot(fx, fz);
    if (fl < 1e-3) {
      fx = this.fx;
      fz = this.fz;
    } else {
      fx /= fl;
      fz /= fl;
    }
    this.mode = 'air';
    this.airTime = 0;
    this.modeTime = 0;
    this.zipShot = 0;
    this.jumpsLeft = this.stats.doubleJump;
    if (launch) {
      // a point launch: sprung up and on off the ledge
      v.set(fx * 22, 14.5, fz * 22);
      this.swingLock = 0.35;
      this.emit('launch');
    } else {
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
      this.swingLock = 0.3;
      this.emit('vault');
    }
  }
}
