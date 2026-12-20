// Where a thing can stand on a roof.  A roof is a prism's footprint at its height, and whatever is put on it (the plant
// and water tanks of roofClutter in cityrender.js, the dishes, aerials and decks and the tops of the towers in
// archparts.js, the surveyed cooling towers in furniture.js) stands wholly inside that outline, back from its walls (a
// parapet's inner face is 0.3 m in), clear of any taller part of the building or a neighbour rising over it, and clear
// of what already stands there.  Parts are boxes turned about y as three.js turns them: local x runs along
// (cos yaw, -sin yaw), local z along (sin yaw, cos yaw).
import { pointInPoly } from '../core/util.js';
import { PROPS } from './groundplan.js';

/** The corners (x, z pairs, in order round it) of a box at (x, z) turned to `yaw`, with local extents x0..x1, z0..z1. */
export function boxCorners(out, x, z, yaw, x0, x1, z0, z1) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  out[0] = x + x0 * c + z0 * s;
  out[1] = z - x0 * s + z0 * c;
  out[2] = x + x1 * c + z0 * s;
  out[3] = z - x1 * s + z0 * c;
  out[4] = x + x1 * c + z1 * s;
  out[5] = z - x1 * s + z1 * c;
  out[6] = x + x0 * c + z1 * s;
  out[7] = z - x0 * s + z1 * c;
  return out;
}

/** Whether any edge of outline A crosses (or touches) any edge of outline B. */
function edgesCross(A, nA, B, nB) {
  for (let i = 0, j = nA - 1; i < nA; j = i++) {
    const ax = A[j * 2],
      az = A[j * 2 + 1],
      bx = A[i * 2],
      bz = A[i * 2 + 1],
      ex = bx - ax,
      ez = bz - az;
    for (let k = 0, l = nB - 1; k < nB; l = k++) {
      const cx = B[l * 2],
        cz = B[l * 2 + 1],
        dx = B[k * 2],
        dz = B[k * 2 + 1];
      const d1 = ex * (cz - az) - ez * (cx - ax),
        d2 = ex * (dz - az) - ez * (dx - ax);
      if ((d1 > 0 && d2 > 0) || (d1 < 0 && d2 < 0)) continue;
      const fx = dx - cx,
        fz = dz - cz,
        d3 = fx * (az - cz) - fz * (ax - cx),
        d4 = fx * (bz - cz) - fz * (bx - cx);
      if ((d3 > 0 && d4 > 0) || (d3 < 0 && d4 < 0)) continue;
      return true;
    }
  }
  return false;
}

/** Whether two outlines overlap (touching counts). */
export function outlinesMeet(A, nA, B, nB) {
  return edgesCross(A, nA, B, nB) || pointInPoly(A[0], A[1], B, nB) || pointInPoly(B[0], B[1], A, nA);
}

const _box = new Float64Array(8),
  _gap = new Float64Array(8);
// the sample points of a roof, in its own frame, for the biggest part that fits it (fractions across and along)
const GRID = [];
for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) GRID.push((i + 0.5) / 7, (j + 0.5) / 7);

export class RoofSpace {
  /** The roof of prism `p`; `city` (CityData) says what stands over it. */
  constructor(p, city, src = null) {
    this.p = p;
    this.y = p.y1;
    if (src) {
      // a copy that shares the roof and starts from what stands on the original
      Object.assign(this, { ux: src.ux, uz: src.uz, yaw: src.yaw, u0: src.u0, u1: src.u1, v0: src.v0, v1: src.v1, over: src.over });
      this.taken = src.taken.slice();
      return;
    }
    // its frame: u along its longest wall, v across it (the way everything on a roof lines up)
    let best = -1,
      ux = 1,
      uz = 0;
    for (let a = 0; a < p.n; a++) {
      const b = (a + 1) % p.n,
        ex = p.pts[b * 2] - p.pts[a * 2],
        ez = p.pts[b * 2 + 1] - p.pts[a * 2 + 1],
        l = ex * ex + ez * ez;
      if (l > best) {
        best = l;
        const L = Math.sqrt(l) || 1;
        ux = ex / L;
        uz = ez / L;
      }
    }
    this.ux = ux;
    this.uz = uz;
    /** a part turned to this yaw runs its local x along the longest wall */
    this.yaw = Math.atan2(-uz, ux);
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    for (let i = 0; i < p.n; i++) {
      const x = p.pts[i * 2],
        z = p.pts[i * 2 + 1],
        u = x * ux + z * uz,
        v = z * ux - x * uz;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    Object.assign(this, { u0, u1, v0, v1 });
    // the taller buildings (or taller parts of this one) standing over any of it
    this.over = [];
    this.taken = [];
    if (!city) return;
    const cx = (p.minx + p.maxx) / 2,
      cz = (p.minz + p.maxz) / 2;
    city.forNear(cx, cz, Math.max(p.maxx - p.minx, p.maxz - p.minz) / 2 + 1, (q) => {
      if (q === p || q.clutter || q.y1 <= p.y1 + 0.05 || q.y0 > p.y1 + 6) return;
      if (q.maxx < p.minx || q.minx > p.maxx || q.maxz < p.minz || q.minz > p.maxz) return;
      if (outlinesMeet(p.pts, p.n, q.pts, q.n)) this.over.push(q);
    });
  }

  /** A copy to put more on, leaving this one as it is. */
  fork() {
    return new RoofSpace(this.p, null, this);
  }

  /** The point `u` along the longest wall and `v` across it. */
  at(u, v) {
    return { x: u * this.ux - v * this.uz, z: u * this.uz + v * this.ux };
  }

  /**
   * Whether a part fits at (x, z): its box (local extents x0..x1, z0..z1, turned to `yaw`) `m` metres clear of the
   * roof's edges and of anything taller standing over it, and `gap` metres clear of what is already on the roof.
   */
  fits(x, z, yaw, x0, x1, z0, z1, m = 0.5, gap = 0.3) {
    const p = this.p,
      B = boxCorners(_box, x, z, yaw, x0 - m, x1 + m, z0 - m, z1 + m),
      bx0 = Math.min(B[0], B[2], B[4], B[6]),
      bx1 = Math.max(B[0], B[2], B[4], B[6]),
      bz0 = Math.min(B[1], B[3], B[5], B[7]),
      bz1 = Math.max(B[1], B[3], B[5], B[7]);
    if (bx0 < p.minx || bx1 > p.maxx || bz0 < p.minz || bz1 > p.maxz) return false;
    if (this.taken.length) {
      const G = boxCorners(_gap, x, z, yaw, x0 - gap, x1 + gap, z0 - gap, z1 + gap),
        gx0 = Math.min(G[0], G[2], G[4], G[6]),
        gx1 = Math.max(G[0], G[2], G[4], G[6]),
        gz0 = Math.min(G[1], G[3], G[5], G[7]),
        gz1 = Math.max(G[1], G[3], G[5], G[7]);
      for (const t of this.taken) if (gx0 <= t[9] && gx1 >= t[8] && gz0 <= t[11] && gz1 >= t[10] && outlinesMeet(G, 4, t, 4)) return false;
    }
    for (let i = 0; i < 8; i += 2) if (!pointInPoly(B[i], B[i + 1], p.pts, p.n)) return false;
    if (edgesCross(B, 4, p.pts, p.n)) return false;
    for (const q of this.over) if (bx0 <= q.maxx && bx1 >= q.minx && bz0 <= q.maxz && bz1 >= q.minz && outlinesMeet(B, 4, q.pts, q.n)) return false;
    return true;
  }

  /** Marks a part's box as standing on the roof (its corners, then its bounds: x0 x1 z0 z1). */
  take(x, z, yaw, x0, x1, z0, z1) {
    const t = boxCorners([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], x, z, yaw, x0, x1, z0, z1);
    t[8] = Math.min(t[0], t[2], t[4], t[6]);
    t[9] = Math.max(t[0], t[2], t[4], t[6]);
    t[10] = Math.min(t[1], t[3], t[5], t[7]);
    t[11] = Math.max(t[1], t[3], t[5], t[7]);
    this.taken.push(t);
  }

  /** The part's reach along and across the roof's frame, turned to `yaw`: [u0, u1, v0, v1] about its centre. */
  reach(yaw, x0, x1, z0, z1) {
    const B = boxCorners(_box, 0, 0, yaw, x0, x1, z0, z1);
    let a0 = 1e9,
      a1 = -1e9,
      b0 = 1e9,
      b1 = -1e9;
    for (let i = 0; i < 8; i += 2) {
      const u = B[i] * this.ux + B[i + 1] * this.uz,
        v = B[i + 1] * this.ux - B[i] * this.uz;
      a0 = Math.min(a0, u);
      a1 = Math.max(a1, u);
      b0 = Math.min(b0, v);
      b1 = Math.max(b1, v);
    }
    return [a0, a1, b0, b1];
  }

  /** A free spot for a part, tried at up to `tries` random places across the roof (`rnd` in 0..1); taken if found. */
  spot(rnd, yaw, x0, x1, z0, z1, m = 0.5, tries = 8) {
    const [a0, a1, b0, b1] = this.reach(yaw, x0, x1, z0, z1),
      lu = this.u0 + m - a0,
      hu = this.u1 - m - a1,
      lv = this.v0 + m - b0,
      hv = this.v1 - m - b1;
    for (let k = 0; k < tries; k++) {
      // (the draws are made even where the roof is too small, so the sequence that follows does not depend on it)
      const fu = rnd(),
        fv = rnd();
      if (hu < lu || hv < lv) continue;
      const u = lu + (hu - lu) * fu,
        v = lv + (hv - lv) * fv,
        x = u * this.ux - v * this.uz,
        z = u * this.uz + v * this.ux;
      if (this.fits(x, z, yaw, x0, x1, z0, z1, m)) {
        this.take(x, z, yaw, x0, x1, z0, z1);
        return { x, z };
      }
    }
    return null;
  }

  /**
   * A part set against wall `a` of the roof (local x along it, local +z pointing in from it), `inset` metres in from
   * it and `m` clear of the roof's other edges, at a random place along it: {x, z, yaw}, taken, or null.
   */
  against(rnd, a, x0, x1, z0, z1, inset, m = 0.5, tries = 3) {
    const p = this.p,
      b = (a + 1) % p.n,
      ax = p.pts[a * 2],
      az = p.pts[a * 2 + 1],
      ex = p.pts[b * 2] - ax,
      ez = p.pts[b * 2 + 1] - az,
      len = Math.hypot(ex, ez) || 1,
      dx = ex / len,
      dz = ez / len,
      yaw = Math.atan2(-dz, dx),
      // clear of the walls at either end
      t0 = m - x0,
      t1 = len - m - x1;
    for (let k = 0; k < tries; k++) {
      const f = rnd();
      if (t1 < t0) continue;
      const t = t0 + (t1 - t0) * f,
        // in from the wall (its inward side is to the left of its run: the outlines wind with their outside to the right)
        o = inset - z0,
        x = ax + dx * t - dz * o,
        z = az + dz * t + dx * o;
      // (the roof behind it, back to the wall, and m round the rest of it)
      if (this.fits(x, z, yaw, x0 - m, x1 + m, Math.min(z0, z0 - inset + 0.02), z1 + m, 0)) {
        this.take(x, z, yaw, x0, x1, z0, z1);
        return { x, z, yaw };
      }
    }
    return null;
  }

  /**
   * The biggest a part (local extents at scale 1, turned to `yaw`) can be, up to `smax`, standing on the roof: {x, z, s},
   * the middle of the roof preferred, or null where it does not fit at `smin`.
   */
  largest(yaw, x0, x1, z0, z1, smin, smax, m = 0.5) {
    const ok = (x, z, s) => this.fits(x, z, yaw, x0 * s, x1 * s, z0 * s, z1 * s, m),
      cu = (this.u0 + this.u1) / 2,
      cv = (this.v0 + this.v1) / 2,
      mid = this.at(cu, cv);
    if (ok(mid.x, mid.z, smax)) return { x: mid.x, z: mid.z, s: smax };
    let best = null;
    const tryAt = (u, v) => {
      const c = this.at(u, v);
      if (!ok(c.x, c.z, smin)) return;
      let lo = smin,
        hi = smax;
      for (let it = 0; it < 7; it++) {
        const s = (lo + hi) / 2;
        if (ok(c.x, c.z, s)) lo = s;
        else hi = s;
      }
      // a little off the middle is worth a bigger part, not much
      const score = lo - 0.04 * Math.hypot(u - cu, v - cv);
      if (!best || score > best.score) best = { x: c.x, z: c.z, s: lo, score };
    };
    tryAt(cu, cv);
    for (let i = 0; i < GRID.length; i += 2) tryAt(this.u0 + (this.u1 - this.u0) * GRID[i], this.v0 + (this.v1 - this.v0) * GRID[i + 1]);
    return best && { x: best.x, z: best.z, s: best.s };
  }
}

// the cooling tower kit is a 1 m tower (props_kit.py): its box, per metre of the surveyed length and width
const COOL = 0.51;
// a few metres round where the survey has it, nearest first: where a cooling tower that does not fit is looked for
const NUDGE = [];
for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) NUDGE.push(i * 0.5, j * 0.5);
const nOrder = Array.from({ length: NUDGE.length / 2 }, (_, k) => k).sort(
  (a, b) => Math.hypot(NUDGE[a * 2], NUDGE[a * 2 + 1]) - Math.hypot(NUDGE[b * 2], NUDGE[b * 2 + 1]),
);
const NUDGES = Float32Array.from(nOrder.flatMap((k) => [NUDGE[k * 2], NUDGE[k * 2 + 1]]));

/** The roof under most of a box (centre, yaw, length L along local x, width W): the prism, or null on open ground. */
function roofUnder(city, x, z, yaw, L, W) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    votes = new Map();
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++) {
      const lx = (i / 4) * L,
        lz = (j / 4) * W,
        px = x + lx * c + lz * s,
        pz = z - lx * s + lz * c;
      let top = null;
      city.forNear(px, pz, 0.01, (q) => {
        if (!q.clutter && (!top || q.y1 > top.y1) && pointInPoly(px, pz, q.pts, q.n)) top = q;
      });
      if (top) votes.set(top, (votes.get(top) || 0) + 1);
    }
  let q = null,
    nq = 0;
  for (const [k, v] of votes)
    if (v > nq || (v === nq && k.y1 > q.y1)) {
      q = k;
      nq = v;
    }
  return q;
}

/**
 * A surveyed cooling tower set on roof R: turned square to it, moved (at most 3 m) and if it must trimmed until it
 * stands inside it, clear of what is already there (a bank of cells may touch): {x, z, y, yaw, L, W, pid}, taken, or null.
 */
function fitCooling(R, x, z, yaw, L, W) {
  const q = R.p;
  // square to the nearest wall of its roof, as everything in the grid is (a near-square tower's surveyed outline has
  // no heading of its own; a long one's is never far off)
  let bd = 1e9;
  for (let a = 0; a < q.n; a++) {
    const b = (a + 1) % q.n,
      ex = q.pts[b * 2] - q.pts[a * 2],
      ez = q.pts[b * 2 + 1] - q.pts[a * 2 + 1];
    if (ex * ex + ez * ez < 4) continue;
    const q4 = Math.PI / 2;
    let d = (yaw - Math.atan2(-ez, ex)) % q4;
    if (d > q4 / 2) d -= q4;
    if (d < -q4 / 2) d += q4;
    if (Math.abs(d) < Math.abs(bd)) bd = d;
  }
  const yw = bd < 1 ? yaw - bd : yaw;
  for (const k of [1, 0.8, 0.65]) {
    const hx = COOL * L * k,
      hz = COOL * W * k;
    for (let i = 0; i < NUDGES.length; i += 2) {
      const du = NUDGES[i],
        dv = NUDGES[i + 1],
        px = x + du * R.ux - dv * R.uz,
        pz = z + du * R.uz + dv * R.ux;
      if (R.fits(px, pz, yw, -hx, hx, -hz, hz, 0.45, -0.05)) {
        R.take(px, pz, yw, -hx, hx, -hz, hz);
        return { x: px, z: pz, y: q.y1, yaw: yw, L: L * k, W: W * k, pid: q.id };
      }
    }
  }
  return null;
}

/**
 * One surveyed cooling tower (centre, yaw, length L along its local x and width W) set on the roof under most of it, on
 * its own (RoofPlant sets each roof's towers together, so they keep clear of each other): {x, z, y, yaw, L, W, pid},
 * or null where no roof can take it (the survey's outline falls on open ground).
 */
export function placeCooling(city, x, z, yaw, L, W) {
  const q = roofUnder(city, x, z, yaw, L, W);
  return q ? fitCooling(new RoofSpace(q, city), x, z, yaw, L, W) : null;
}

/**
 * The surveyed cooling towers of the ground plan (tools/build_ground.py), set on their roofs (a roof's towers together,
 * in the survey's order, the first time any of them is asked for) and indexed by where they stand, so a roof can find
 * the ones on it.
 */
export class RoofPlant {
  constructor(city, plan) {
    this.city = city;
    this.cells = new Map();
    this.byList = new WeakMap();
    const kind = PROPS.indexOf('cooling');
    for (const t of plan.tiles || [])
      for (let i = 0; i < t.props.length; i += 6) {
        if (t.props[i] !== kind) continue;
        const a = t.props,
          e = { x: a[i + 1], z: a[i + 2], yaw: a[i + 3], L: a[i + 4] / 4, W: a[i + 5] / 4, own: undefined, fit: undefined },
          k = Math.floor(e.x / 64) + ',' + Math.floor(e.z / 64);
        let l = this.cells.get(k);
        if (!l) this.cells.set(k, (l = []));
        l.push(e);
        let m = this.byList.get(a);
        if (!m) this.byList.set(a, (m = new Map()));
        m.set(i, e);
      }
  }

  /** The surveyed towers whose middles are within a few metres of prism p's box, in a fixed order. */
  _near(p) {
    const out = [];
    for (let cx = Math.floor((p.minx - 6) / 64); cx <= Math.floor((p.maxx + 6) / 64); cx++)
      for (let cz = Math.floor((p.minz - 6) / 64); cz <= Math.floor((p.maxz + 6) / 64); cz++) {
        const l = this.cells.get(cx + ',' + cz);
        if (l) for (const e of l) if (e.x > p.minx - 6 && e.x < p.maxx + 6 && e.z > p.minz - 6 && e.z < p.maxz + 6) out.push(e);
      }
    return out;
  }

  _fit(e) {
    if (e.fit !== undefined) return e.fit;
    if (e.own === undefined) e.own = roofUnder(this.city, e.x, e.z, e.yaw, e.L, e.W);
    const q = e.own;
    if (!q) return (e.fit = null);
    // every tower on that roof, each clear of the ones set before it
    const R = new RoofSpace(q, this.city);
    for (const f of this._near(q)) {
      if (f.own === undefined) f.own = roofUnder(this.city, f.x, f.z, f.yaw, f.L, f.W);
      if (f.own === q) f.fit = fitCooling(R, f.x, f.z, f.yaw, f.L, f.W);
    }
    return e.fit;
  }

  /** The tower the plan's props array `a` holds at index `i`, set on its roof (null where none can take it). */
  at(a, i) {
    const m = this.byList.get(a),
      e = m && m.get(i);
    return e ? this._fit(e) : null;
  }

  /** The towers standing on prism p, as placed. */
  on(p) {
    const out = [];
    for (const e of this._near(p)) {
      const f = this._fit(e);
      if (f && f.pid === p.id) out.push(f);
    }
    return out;
  }

  /** Takes the towers on prism p off its roof where outline B (4 corners) stands: a tower's crown has the room. */
  clear(p, B) {
    const T = new Float64Array(8);
    for (const e of this._near(p)) {
      const f = this._fit(e);
      if (f && f.pid === p.id && outlinesMeet(B, 4, boxCorners(T, f.x, f.z, f.yaw, -COOL * f.L, COOL * f.L, -COOL * f.W, COOL * f.W), 4)) e.fit = null;
    }
  }

  /** Marks the towers on prism p as standing on its roof space R. */
  takeOn(p, R) {
    for (const f of this.on(p)) R.take(f.x, f.z, f.yaw, -COOL * f.L, COOL * f.L, -COOL * f.W, COOL * f.W);
  }
}
