// Parses city.bin (real NYC building footprints extruded to roof height) and
// answers the physics queries the game needs: raycasts, sphere collision and
// roof-height lookups.  Buildings are "prisms": a 2D polygon with y0..y1.
import { pointInPoly } from '../core/util.js';

const CELL = 48;
export const TALL = 60; // prisms taller than this live in the always-loaded skyline mesh
const KOFF = 2048,
  KMUL = 8192;
const ck = (cx, cz) => (cx + KOFF) * KMUL + (cz + KOFF);

export class CityData {
  constructor(buffer) {
    const dv = new DataView(buffer);
    const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
    if (magic !== 'NYC1' && magic !== 'NYC2') throw new Error('bad city.bin');
    const v2 = magic === 'NYC2'; // v2 carries what each building is and its storefronts (tools/lots.py)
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
      const tx = dv.getInt16(o, true),
        tz = dv.getInt16(o + 2, true);
      let p = base + dv.getUint32(o + 4, true);
      const cnt = dv.getUint32(o + 8, true);
      const ox = tx * this.tileSize,
        oz = tz * this.tileSize;
      const list = [];
      for (let k = 0; k < cnt; k++) {
        const n = dv.getUint8(p),
          sb = dv.getUint8(p + 1),
          style = sb & 63,
          // a landmark's hidden stand-in for a modelled piece is felt but not drawn; its tapered walls are drawn but
          // felt through those stand-ins (tools/build_city.py LANDMARKS)
          solid = sb & 64,
          loft = sb & 128;
        const y0 = dv.getUint16(p + 2, true) / 10,
          y1 = dv.getUint16(p + 4, true) / 10;
        const seed = dv.getUint16(p + 6, true);
        p += 8;
        let cls = 0,
          floorH = 0,
          year = 0,
          feat = 0;
        if (v2) {
          cls = dv.getUint8(p);
          floorH = dv.getUint8(p + 1) * 0.025;
          year = dv.getUint8(p + 2);
          feat = dv.getUint8(p + 3);
          p += 4;
        }
        const pts = new Float32Array(n * 2);
        let minx = 1e9,
          maxx = -1e9,
          minz = 1e9,
          maxz = -1e9,
          cx = 0,
          cz = 0;
        for (let j = 0; j < n; j++) {
          const x = ox + dv.getInt16(p, true) * q,
            z = oz + dv.getInt16(p + 2, true) * q;
          p += 4;
          pts[j * 2] = x;
          pts[j * 2 + 1] = z;
          if (x < minx) minx = x;
          if (x > maxx) maxx = x;
          if (z < minz) minz = z;
          if (z > maxz) maxz = z;
          cx += x;
          cz += z;
        }
        // a lofted prism's top corners (x, y, z), one over each of its bottom ones
        let top = null;
        if (loft) {
          top = new Float32Array(n * 3);
          for (let j = 0; j < n; j++, p += 6) {
            top[j * 3] = ox + dv.getInt16(p, true) * q;
            top[j * 3 + 1] = dv.getUint16(p + 4, true) / 10;
            top[j * 3 + 2] = oz + dv.getInt16(p + 2, true) * q;
          }
        }
        // storefront spans along the street faces: edge, category, sign word, variant, u0 and u1 (m along the edge)
        let spans = null;
        if (v2) {
          const ns = dv.getUint8(p++);
          if (ns || feat || cls) spans = new Float32Array(ns * 6);
          for (let j = 0; j < ns; j++, p += 8) {
            spans[j * 6] = dv.getUint8(p);
            spans[j * 6 + 1] = dv.getUint8(p + 1);
            spans[j * 6 + 2] = dv.getUint8(p + 2);
            spans[j * 6 + 3] = dv.getUint8(p + 3);
            spans[j * 6 + 4] = dv.getUint16(p + 4, true) / 10;
            spans[j * 6 + 5] = dv.getUint16(p + 6, true) / 10;
          }
        }
        const pr = {
          pts,
          n,
          y0,
          y1,
          style,
          seed,
          cls,
          floorH,
          year: year ? 1800 + year : 0,
          feat,
          spans,
          minx,
          maxx,
          minz,
          maxz,
          cx: cx / n,
          cz: cz / n,
          stamp: 0,
          id: solid ? -1 : this.prisms.length,
        };
        if (top) pr.top = top;
        if (!solid) {
          list.push(pr);
          this.prisms.push(pr);
        }
        if (loft) continue;
        const c0x = Math.floor(minx / CELL),
          c1x = Math.floor(maxx / CELL);
        const c0z = Math.floor(minz / CELL),
          c1z = Math.floor(maxz / CELL);
        for (let a = c0x; a <= c1x; a++)
          for (let b = c0z; b <= c1z; b++) {
            const key = ck(a, b);
            let cell = this.grid.get(key);
            if (!cell) this.grid.set(key, (cell = []));
            cell.push(pr);
          }
      }
      this.tiles.set(tx + ',' + tz, { tx, tz, prisms: list });
      const b = this.bounds;
      if (ox < b.minx) b.minx = ox;
      if (ox + this.tileSize > b.maxx) b.maxx = ox + this.tileSize;
      if (oz < b.minz) b.minz = oz;
      if (oz + this.tileSize > b.maxz) b.maxz = oz + this.tileSize;
    }
  }

  getTile(tx, tz) {
    return this.tiles.get(tx + ',' + tz);
  }

  /** Highest roof under (x,z); 0 when the point is on open ground. */
  heightAt(x, z) {
    const cell = this.grid.get(ck(Math.floor(x / CELL), Math.floor(z / CELL)));
    let h = 0;
    if (cell)
      for (let i = 0; i < cell.length; i++) {
        const p = cell[i];
        if (p.y1 > h && x >= p.minx && x <= p.maxx && z >= p.minz && z <= p.maxz && pointInPoly(x, z, p.pts, p.n)) h = p.y1;
      }
    return h;
  }

  /** Tallest roof within a radius (cheap, uses prism bounding boxes). */
  maxHeightNear(x, z, r) {
    let h = 0;
    const c0x = Math.floor((x - r) / CELL),
      c1x = Math.floor((x + r) / CELL);
    const c0z = Math.floor((z - r) / CELL),
      c1z = Math.floor((z + r) / CELL);
    for (let a = c0x; a <= c1x; a++)
      for (let b = c0z; b <= c1z; b++) {
        const cell = this.grid.get(ck(a, b));
        if (cell)
          for (let i = 0; i < cell.length; i++) {
            const p = cell[i];
            if (p.y1 > h && p.minx < x + r && p.maxx > x - r && p.minz < z + r && p.maxz > z - r) h = p.y1;
          }
      }
    return h;
  }

  /** True when the point is inside any building volume. */
  solidAt(x, y, z) {
    const cell = this.grid.get(ck(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (cell)
      for (let i = 0; i < cell.length; i++) {
        const p = cell[i];
        if (y < p.y1 && y > p.y0 && x >= p.minx && x <= p.maxx && z >= p.minz && z <= p.maxz && pointInPoly(x, z, p.pts, p.n)) return true;
      }
    return false;
  }

  /**
   * Ray vs city.  d must be normalised.  Fills `out` {t,nx,ny,nz,prism,x,y,z}
   * and returns true on a hit closer than maxT.  The ground plane y=0 counts.
   */
  raycast(ox, oy, oz, dx, dy, dz, maxT, out, hitGround = true) {
    const stamp = ++this._stamp;
    let best = maxT,
      bnx = 0,
      bny = 0,
      bnz = 0,
      bp = null,
      found = false;
    if (hitGround && dy < -1e-6) {
      const t = -oy / dy;
      if (t > 0 && t < best) {
        best = t;
        bnx = 0;
        bny = 1;
        bnz = 0;
        found = true;
        bp = null;
      }
    }
    let cx = Math.floor(ox / CELL),
      cz = Math.floor(oz / CELL);
    const sx = dx > 0 ? 1 : -1,
      sz = dz > 0 ? 1 : -1;
    const adx = Math.abs(dx),
      adz = Math.abs(dz);
    let tMaxX = adx > 1e-7 ? ((cx + (dx > 0 ? 1 : 0)) * CELL - ox) / dx : Infinity;
    let tMaxZ = adz > 1e-7 ? ((cz + (dz > 0 ? 1 : 0)) * CELL - oz) / dz : Infinity;
    const tDX = adx > 1e-7 ? CELL / adx : Infinity,
      tDZ = adz > 1e-7 ? CELL / adz : Infinity;
    let tEnter = 0;
    for (let iter = 0; iter < 96; iter++) {
      if (tEnter > best) break;
      const cell = this.grid.get(ck(cx, cz));
      if (cell)
        for (let i = 0; i < cell.length; i++) {
          const p = cell[i];
          if (p.stamp === stamp) continue;
          p.stamp = stamp;
          // vertical reject
          const yEnd = oy + dy * best;
          if ((oy < p.y0 && yEnd < p.y0) || (oy > p.y1 && yEnd > p.y1)) continue;
          const pts = p.pts,
            n = p.n;
          for (let a = 0, b = n - 1; a < n; b = a++) {
            const ax = pts[b * 2],
              az = pts[b * 2 + 1];
            const ex = pts[a * 2] - ax,
              ez = pts[a * 2 + 1] - az;
            const den = dx * ez - dz * ex;
            if (den > -1e-9) continue; // only faces pointing at the ray origin
            const wx = ax - ox,
              wz = az - oz;
            const t = (wx * ez - wz * ex) / den;
            if (t <= 1e-4 || t >= best) continue;
            const s = (wx * dz - wz * dx) / den;
            if (s < 0 || s > 1) continue;
            const y = oy + t * dy;
            if (y < p.y0 || y > p.y1) continue;
            best = t;
            found = true;
            bp = p;
            const il = 1 / Math.hypot(ex, ez);
            bnx = ez * il;
            bny = 0;
            bnz = -ex * il;
          }
          if (dy < -1e-6 && oy > p.y1) {
            const t = (p.y1 - oy) / dy;
            if (t < best) {
              const hx = ox + dx * t,
                hz = oz + dz * t;
              if (hx >= p.minx && hx <= p.maxx && hz >= p.minz && hz <= p.maxz && pointInPoly(hx, hz, pts, n)) {
                best = t;
                found = true;
                bp = p;
                bnx = 0;
                bny = 1;
                bnz = 0;
              }
            }
          }
        }
      if (tMaxX < tMaxZ) {
        tEnter = tMaxX;
        tMaxX += tDX;
        cx += sx;
      } else {
        tEnter = tMaxZ;
        tMaxZ += tDZ;
        cz += sz;
      }
      if (tEnter === Infinity) break;
    }
    if (found && out) {
      out.t = best;
      out.nx = bnx;
      out.ny = bny;
      out.nz = bnz;
      out.prism = bp;
      out.x = ox + dx * best;
      out.y = oy + dy * best;
      out.z = oz + dz * best;
    }
    return found;
  }

  /**
   * Pushes a sphere out of the city.  `pos` is mutated.  `res` reports contacts:
   * ground (standing on y=0 or a roof), wall (+ outward normal nx,nz), prism.
   */
  collide(pos, r, vy, res) {
    this._push(pos, r, vy, res);
    // out of one wall and into the next (a tight inside corner): out of that one too
    for (let i = 0; res.wall && i < 2 && this.solidAt(pos.x, pos.y, pos.z); i++) {
      const { ground, roof, ceil } = res;
      this._push(pos, r, vy, res);
      res.ground ||= ground;
      res.roof ||= roof;
      res.ceil ||= ceil;
    }
    return res;
  }
  _push(pos, r, vy, res) {
    res.ground = false;
    res.wall = false;
    res.roof = false;
    res.ceil = false;
    res.prism = null;
    res.wallPrism = null;
    res.nx = 0;
    res.nz = 0;
    const stamp = ++this._stamp;
    const x0 = pos.x,
      z0 = pos.z;
    const c0x = Math.floor((x0 - r - 1) / CELL),
      c1x = Math.floor((x0 + r + 1) / CELL);
    const c0z = Math.floor((z0 - r - 1) / CELL),
      c1z = Math.floor((z0 + r + 1) / CELL);
    for (let ca = c0x; ca <= c1x; ca++)
      for (let cb = c0z; cb <= c1z; cb++) {
        const cell = this.grid.get(ck(ca, cb));
        if (!cell) continue;
        for (let i = 0; i < cell.length; i++) {
          const p = cell[i];
          if (p.stamp === stamp) continue;
          p.stamp = stamp;
          const x = pos.x,
            z = pos.z;
          if (x + r < p.minx || x - r > p.maxx || z + r < p.minz || z - r > p.maxz) continue;
          if (pos.y - r >= p.y1 || pos.y + r <= p.y0) continue;
          const pts = p.pts,
            n = p.n;
          let inside = false,
            bd = 1e18,
            bx = 0,
            bz = 0,
            bex = 0,
            bez = 0;
          for (let a = 0, b = n - 1; a < n; b = a++) {
            const ax = pts[b * 2],
              az = pts[b * 2 + 1],
              cx = pts[a * 2],
              cz = pts[a * 2 + 1];
            if (az > z !== cz > z && x < ((cx - ax) * (z - az)) / (cz - az) + ax) inside = !inside;
            const ex = cx - ax,
              ez = cz - az;
            let t = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1);
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = ax + ex * t,
              qz = az + ez * t;
            const d = (x - qx) * (x - qx) + (z - qz) * (z - qz);
            if (d < bd) {
              bd = d;
              bx = qx;
              bz = qz;
              bex = ex;
              bez = ez;
            }
          }
          if (inside) {
            const penTop = p.y1 - (pos.y - r);
            if (vy <= 0.5 && penTop < Math.max(1.3, -vy * 0.06 + 0.8)) {
              pos.y = p.y1 + r;
              res.ground = true;
              res.roof = true;
              res.prism = p;
            } else if (p.y0 > 0.5 && vy > 0 && pos.y + r - p.y0 < 1.2) {
              pos.y = p.y0 - r;
              res.ceil = true;
            } else {
              const il = 1 / (Math.hypot(bex, bez) || 1);
              const nx = bez * il,
                nz = -bex * il;
              pos.x = bx + nx * (r + 0.01);
              pos.z = bz + nz * (r + 0.01);
              res.wall = true;
              res.nx = nx;
              res.nz = nz;
              res.wallPrism = p;
            }
          } else if (bd < r * r && pos.y < p.y1 + r * 0.35 && pos.y > p.y0) {
            const d = Math.sqrt(bd) || 1e-4;
            const nx = (x - bx) / d,
              nz = (z - bz) / d;
            pos.x = bx + nx * (r + 0.01);
            pos.z = bz + nz * (r + 0.01);
            res.wall = true;
            res.nx = nx;
            res.nz = nz;
            res.wallPrism = p;
          }
        }
      }
    if (pos.y - r < 0) {
      pos.y = r;
      res.ground = true;
    }
    return res;
  }

  /** Visit every prism whose bbox touches the circle. */
  forNear(x, z, r, fn) {
    const stamp = ++this._stamp;
    const c0x = Math.floor((x - r) / CELL),
      c1x = Math.floor((x + r) / CELL);
    const c0z = Math.floor((z - r) / CELL),
      c1z = Math.floor((z + r) / CELL);
    for (let a = c0x; a <= c1x; a++)
      for (let b = c0z; b <= c1z; b++) {
        const cell = this.grid.get(ck(a, b));
        if (cell)
          for (let i = 0; i < cell.length; i++) {
            const p = cell[i];
            if (p.stamp === stamp) continue;
            p.stamp = stamp;
            if (p.minx < x + r && p.maxx > x - r && p.minz < z + r && p.maxz > z - r) fn(p);
          }
      }
  }
}
