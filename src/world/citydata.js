// Parses city.bin (real NYC building footprints extruded to roof height) and
// answers the physics queries the game needs: raycasts, sphere collision and
// roof-height lookups.  Buildings are "prisms": a 2D polygon with y0..y1.
import { pointInPoly } from '../core/util.js';

const CELL = 48;
export const TALL = 60;       // prisms taller than this live in the always-loaded skyline mesh
const KOFF = 2048, KMUL = 8192;
const ck = (cx, cz) => (cx + KOFF) * KMUL + (cz + KOFF);

export class CityData {
  constructor(buffer) {
    const dv = new DataView(buffer);
    const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
    if (magic !== 'NYC1') throw new Error('bad city.bin');
    this.tileSize = dv.getFloat32(4, true);
    const q = dv.getFloat32(8, true);
    const nTiles = dv.getUint32(12, true);
    const base = 16 + nTiles * 12;
    this.tiles = new Map();
    this.prisms = [];
    this.grid = new Map();
    this._stamp = 1;
    this.bounds = { minx: 1e9, maxx: -1e9, minz: 1e9, maxz: -1e9 };
    for (let i = 0; i < nTiles; i++) {
      const o = 16 + i * 12;
      const tx = dv.getInt16(o, true), tz = dv.getInt16(o + 2, true);
      let p = base + dv.getUint32(o + 4, true);
      const cnt = dv.getUint32(o + 8, true);
      const ox = tx * this.tileSize, oz = tz * this.tileSize;
      const list = [];
      for (let k = 0; k < cnt; k++) {
        const n = dv.getUint8(p), style = dv.getUint8(p + 1);
        const y0 = dv.getUint16(p + 2, true) / 10, y1 = dv.getUint16(p + 4, true) / 10;
        const seed = dv.getUint16(p + 6, true);
        p += 8;
        const pts = new Float32Array(n * 2);
        let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9, cx = 0, cz = 0;
        for (let j = 0; j < n; j++) {
          const x = ox + dv.getInt16(p, true) * q, z = oz + dv.getInt16(p + 2, true) * q;
          p += 4;
          pts[j * 2] = x; pts[j * 2 + 1] = z;
          if (x < minx) minx = x; if (x > maxx) maxx = x;
          if (z < minz) minz = z; if (z > maxz) maxz = z;
          cx += x; cz += z;
        }
        const pr = { pts, n, y0, y1, style, seed, minx, maxx, minz, maxz, cx: cx / n, cz: cz / n, stamp: 0, id: this.prisms.length };
        list.push(pr);
        this.prisms.push(pr);
        const c0x = Math.floor(minx / CELL), c1x = Math.floor(maxx / CELL);
        const c0z = Math.floor(minz / CELL), c1z = Math.floor(maxz / CELL);
        for (let a = c0x; a <= c1x; a++) for (let b = c0z; b <= c1z; b++) {
          const key = ck(a, b);
          let cell = this.grid.get(key);
          if (!cell) this.grid.set(key, (cell = []));
          cell.push(pr);
        }
      }
      this.tiles.set(tx + ',' + tz, { tx, tz, prisms: list });
      const b = this.bounds;
      if (ox < b.minx) b.minx = ox; if (ox + this.tileSize > b.maxx) b.maxx = ox + this.tileSize;
      if (oz < b.minz) b.minz = oz; if (oz + this.tileSize > b.maxz) b.maxz = oz + this.tileSize;
    }
  }

  /** Adds a collision-only prism (a bridge tower, a deck): it is solid, but belongs to no tile and is drawn by its owner. */
  addSolid(pr) {
    const c0x = Math.floor(pr.minx / CELL), c1x = Math.floor(pr.maxx / CELL), c0z = Math.floor(pr.minz / CELL), c1z = Math.floor(pr.maxz / CELL);
    for (let a = c0x; a <= c1x; a++) for (let b = c0z; b <= c1z; b++) {
      const key = ck(a, b);
      let cell = this.grid.get(key);
      if (!cell) this.grid.set(key, (cell = []));
      cell.push(pr);
    }
  }

  /** Takes a prism added with addSolid out again. */
  removeSolid(pr) {
    const c0x = Math.floor(pr.minx / CELL), c1x = Math.floor(pr.maxx / CELL), c0z = Math.floor(pr.minz / CELL), c1z = Math.floor(pr.maxz / CELL);
    for (let a = c0x; a <= c1x; a++) for (let b = c0z; b <= c1z; b++) {
      const cell = this.grid.get(ck(a, b)), i = cell ? cell.indexOf(pr) : -1;
      if (i >= 0) cell.splice(i, 1);
    }
  }

  getTile(tx, tz) { return this.tiles.get(tx + ',' + tz); }

  /**
   * The top of a prism at a point.  Buildings are flat; a ramp (`slope`) has a tilted top, y = ta + tx*x + tz*z,
   * and is `thick` deep under it, with y1 and y0 its highest and lowest points.
   */
  topAt(p, x, z) { return p.slope ? p.ta + p.tx * x + p.tz * z : p.y1; }

  /** Highest roof under (x,z); 0 when the point is on open ground. */
  heightAt(x, z) {
    const cell = this.grid.get(ck(Math.floor(x / CELL), Math.floor(z / CELL)));
    let h = 0;
    if (cell) for (let i = 0; i < cell.length; i++) {
      const p = cell[i];
      if (p.y1 > h && x >= p.minx && x <= p.maxx && z >= p.minz && z <= p.maxz && pointInPoly(x, z, p.pts, p.n)) { const t = p.slope ? p.ta + p.tx * x + p.tz * z : p.y1; if (t > h) h = t; }
    }
    return h;
  }

  /** Tallest roof within a radius (cheap, uses prism bounding boxes). */
  maxHeightNear(x, z, r) {
    let h = 0;
    const c0x = Math.floor((x - r) / CELL), c1x = Math.floor((x + r) / CELL);
    const c0z = Math.floor((z - r) / CELL), c1z = Math.floor((z + r) / CELL);
    for (let a = c0x; a <= c1x; a++) for (let b = c0z; b <= c1z; b++) {
      const cell = this.grid.get(ck(a, b));
      if (cell) for (let i = 0; i < cell.length; i++) {
        const p = cell[i];
        if (p.y1 > h && p.minx < x + r && p.maxx > x - r && p.minz < z + r && p.maxz > z - r) h = p.y1;
      }
    }
    return h;
  }

  /** True when the point is inside any building volume. */
  solidAt(x, y, z) {
    const cell = this.grid.get(ck(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (cell) for (let i = 0; i < cell.length; i++) {
      const p = cell[i];
      if (y < p.y1 && y > p.y0 && x >= p.minx && x <= p.maxx && z >= p.minz && z <= p.maxz && pointInPoly(x, z, p.pts, p.n)) {
        if (!p.slope) return true;
        const t = p.ta + p.tx * x + p.tz * z;
        if (y < t && y > t - p.thick) return true;
      }
    }
    return false;
  }

  /**
   * Ray vs city.  d must be normalised.  Fills `out` {t,nx,ny,nz,prism,x,y,z}
   * and returns true on a hit closer than maxT.  The ground plane y=0 counts.
   */
  raycast(ox, oy, oz, dx, dy, dz, maxT, out, hitGround = true, skipClutter = false) {
    const stamp = ++this._stamp;
    let best = maxT, bnx = 0, bny = 0, bnz = 0, bp = null, found = false;
    if (hitGround && dy < -1e-6) {
      const t = -oy / dy;
      if (t > 0 && t < best) { best = t; bnx = 0; bny = 1; bnz = 0; found = true; bp = null; }
    }
    let cx = Math.floor(ox / CELL), cz = Math.floor(oz / CELL);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const adx = Math.abs(dx), adz = Math.abs(dz);
    let tMaxX = adx > 1e-7 ? ((cx + (dx > 0 ? 1 : 0)) * CELL - ox) / dx : Infinity;
    let tMaxZ = adz > 1e-7 ? ((cz + (dz > 0 ? 1 : 0)) * CELL - oz) / dz : Infinity;
    const tDX = adx > 1e-7 ? CELL / adx : Infinity, tDZ = adz > 1e-7 ? CELL / adz : Infinity;
    let tEnter = 0;
    for (let iter = 0; iter < 96; iter++) {
      if (tEnter > best) break;
      const cell = this.grid.get(ck(cx, cz));
      if (cell) for (let i = 0; i < cell.length; i++) {
        const p = cell[i];
        if (p.stamp === stamp) continue;
        p.stamp = stamp;
        if (skipClutter && p.clutter) continue;        // rooftop furniture and parked cars are looked past
        // vertical reject
        const yEnd = oy + dy * best;
        if ((oy < p.y0 && yEnd < p.y0) || (oy > p.y1 && yEnd > p.y1)) continue;
        const pts = p.pts, n = p.n;
        for (let a = 0, b = n - 1; a < n; b = a++) {
          const ax = pts[b * 2], az = pts[b * 2 + 1];
          const ex = pts[a * 2] - ax, ez = pts[a * 2 + 1] - az;
          const den = dx * ez - dz * ex;
          if (den > -1e-9) continue;               // only faces pointing at the ray origin
          const wx = ax - ox, wz = az - oz;
          const t = (wx * ez - wz * ex) / den;
          if (t <= 1e-4 || t >= best) continue;
          const s = (wx * dz - wz * dx) / den;
          if (s < 0 || s > 1) continue;
          const y = oy + t * dy;
          if (y < p.y0 || y > p.y1) continue;
          if (p.slope) { const tp = p.ta + p.tx * (ox + dx * t) + p.tz * (oz + dz * t); if (y > tp || y < tp - p.thick) continue; }
          best = t; found = true; bp = p;
          const il = 1 / Math.hypot(ex, ez);
          bnx = ez * il; bny = 0; bnz = -ex * il;
        }
        if (p.slope) {
          // a tilted top: where the ray meets its plane, coming from above
          const den = dy - p.tx * dx - p.tz * dz;
          if (den < -1e-6) {
            const t = (p.ta + p.tx * ox + p.tz * oz - oy) / den;
            if (t > 1e-4 && t < best) {
              const hx = ox + dx * t, hz = oz + dz * t;
              if (hx >= p.minx && hx <= p.maxx && hz >= p.minz && hz <= p.maxz && pointInPoly(hx, hz, pts, n)) {
                const il = 1 / Math.hypot(p.tx, 1, p.tz);
                best = t; found = true; bp = p; bnx = -p.tx * il; bny = il; bnz = -p.tz * il;
              }
            }
          }
        } else if (dy < -1e-6 && oy > p.y1) {
          const t = (p.y1 - oy) / dy;
          if (t < best) {
            const hx = ox + dx * t, hz = oz + dz * t;
            if (hx >= p.minx && hx <= p.maxx && hz >= p.minz && hz <= p.maxz && pointInPoly(hx, hz, pts, n)) {
              best = t; found = true; bp = p; bnx = 0; bny = 1; bnz = 0;
            }
          }
        }
      }
      if (tMaxX < tMaxZ) { tEnter = tMaxX; tMaxX += tDX; cx += sx; } else { tEnter = tMaxZ; tMaxZ += tDZ; cz += sz; }
      if (tEnter === Infinity) break;
    }
    if (found && out) {
      out.t = best; out.nx = bnx; out.ny = bny; out.nz = bnz; out.prism = bp;
      out.x = ox + dx * best; out.y = oy + dy * best; out.z = oz + dz * best;
    }
    return found;
  }

  /**
   * Pushes a sphere out of the city.  `pos` is mutated.  `res` reports contacts:
   * ground (standing on y=0 or a roof), wall (+ outward normal nx,nz), prism.
   */
  collide(pos, r, vy, res) {
    res.ground = false; res.wall = false; res.roof = false; res.ceil = false; res.prism = null; res.wallPrism = null; res.nx = 0; res.nz = 0;
    const stamp = ++this._stamp;
    const x0 = pos.x, z0 = pos.z;
    const c0x = Math.floor((x0 - r - 1) / CELL), c1x = Math.floor((x0 + r + 1) / CELL);
    const c0z = Math.floor((z0 - r - 1) / CELL), c1z = Math.floor((z0 + r + 1) / CELL);
    for (let ca = c0x; ca <= c1x; ca++) for (let cb = c0z; cb <= c1z; cb++) {
      const cell = this.grid.get(ck(ca, cb));
      if (!cell) continue;
      for (let i = 0; i < cell.length; i++) {
        const p = cell[i];
        if (p.stamp === stamp) continue;
        p.stamp = stamp;
        const x = pos.x, z = pos.z;
        if (x + r < p.minx || x - r > p.maxx || z + r < p.minz || z - r > p.maxz) continue;
        if (pos.y - r >= p.y1 || pos.y + r <= p.y0) continue;
        const pts = p.pts, n = p.n;
        let inside = false, bd = 1e18, bx = 0, bz = 0, bex = 0, bez = 0;
        for (let a = 0, b = n - 1; a < n; b = a++) {
          const ax = pts[b * 2], az = pts[b * 2 + 1], cx = pts[a * 2], cz = pts[a * 2 + 1];
          if ((az > z) !== (cz > z) && x < ((cx - ax) * (z - az)) / (cz - az) + ax) inside = !inside;
          const ex = cx - ax, ez = cz - az;
          let t = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1);
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const qx = ax + ex * t, qz = az + ez * t;
          const d = (x - qx) * (x - qx) + (z - qz) * (z - qz);
          if (d < bd) { bd = d; bx = qx; bz = qz; bex = ex; bez = ez; }
        }
        // a ramp's top and underside are measured where the sphere is (or at the edge nearest it)
        let top = p.y1, bot = p.y0;
        if (p.slope) {
          top = inside ? p.ta + p.tx * x + p.tz * z : p.ta + p.tx * bx + p.tz * bz; bot = Math.max(0, top - p.thick);
          if (pos.y - r >= top || pos.y + r <= bot) continue;
        }
        if (inside) {
          const penTop = top - (pos.y - r);
          if (vy <= 0.5 && penTop < Math.max(1.3, -vy * 0.06 + 0.8)) {
            pos.y = top + r; res.ground = true; res.roof = true; res.prism = p;
          } else if (bot > 0.5 && vy > 0 && pos.y + r - bot < 1.2) {
            pos.y = bot - r; res.ceil = true;
          } else {
            const il = 1 / (Math.hypot(bex, bez) || 1);
            const nx = bez * il, nz = -bex * il;
            pos.x = bx + nx * (r + 0.01); pos.z = bz + nz * (r + 0.01);
            res.wall = true; res.nx = nx; res.nz = nz; res.wallPrism = p;
          }
        } else if (bd < r * r && pos.y < top + r * 0.35 && pos.y > bot && top - (pos.y - r) > 0.56) {      // a lip lower than a step is walked over, not bumped into
          const d = Math.sqrt(bd) || 1e-4;
          const nx = (x - bx) / d, nz = (z - bz) / d;
          pos.x = bx + nx * (r + 0.01); pos.z = bz + nz * (r + 0.01);
          res.wall = true; res.nx = nx; res.nz = nz; res.wallPrism = p;
        }
      }
    }
    if (pos.y - r < 0) { pos.y = r; res.ground = true; }
    return res;
  }

  /** Visit every prism whose bbox touches the circle. */
  forNear(x, z, r, fn) {
    const stamp = ++this._stamp;
    const c0x = Math.floor((x - r) / CELL), c1x = Math.floor((x + r) / CELL);
    const c0z = Math.floor((z - r) / CELL), c1z = Math.floor((z + r) / CELL);
    for (let a = c0x; a <= c1x; a++) for (let b = c0z; b <= c1z; b++) {
      const cell = this.grid.get(ck(a, b));
      if (cell) for (let i = 0; i < cell.length; i++) {
        const p = cell[i];
        if (p.stamp === stamp) continue;
        p.stamp = stamp;
        if (p.minx < x + r && p.maxx > x - r && p.minz < z + r && p.maxz > z - r) fn(p);
      }
    }
  }
}
