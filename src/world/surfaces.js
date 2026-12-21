// The things in the city a hero can use besides walls and roofs:
//   rails    the washing lines strung across the tenement yards: land on one and ride its sag to the end
//   pads     shop awnings and lobby canopies: springs that keep your forward speed
//   climbs   pipe scaffolds and fire escapes: fast climbs with a vault off the top
//   cranes   the tower cranes' jibs: anchors that slew round with you on the line
//   tops     the tops of the towers: spires and masts to whip round, crowns and pyramids to stand on
// Everything is read from the same layout the drawn kit parts come from (src/world/archparts.js), so every surface is
// exactly where its model is.  Tiles are laid out as the hero comes near them, one a frame.
import { layoutPrism, layoutScaffold, layoutGlobal, jibAngle, ARCH_G as G, ARCH_GROUPS, LANDMARK_PIECES } from './archparts.js';

const REC = 10;
// the landmark pieces' needles (tools/blender/lm_tops.py): the Empire State's mast, the Chrysler's needle and the rest
const LANDMARK_PIVOTS = {
  esb_mast: ['mast', 53, 123],
  chrysler_crown: ['spire', 40, 81],
  wtc_spire: ['spire', 8, 124],
  woolworth_crown: ['spire', 33, 41],
  metlife_top: ['spire', 32, 53],
  nylife_pyramid: ['spire', 36, 44],
  wall40_top: ['spire', 26, 37],
};
// kit sizes (metres, as modelled in tools/blender/arch_kit.py)
const LAUN_HALF = 2.0,
  AWN_HALF = 2.02,
  AWN_D = 1.27,
  CAN_HALF = 0.95,
  CAN_H = 3.71,
  CAN_D = 4.0,
  SCAF_HALF = 1.52,
  ESC_HALF = 2.3,
  CROWN_H = 21,
  SPIRE_H = 30,
  MAST_H = 45.4,
  PYR_H = 10.8,
  JIB_Y = 1.6, // the jib's chord above the top of the mast
  JIB_R0 = -12,
  JIB_R1 = 45;
const NEAR = 70; // the surfaces gathered around the hero, refreshed every few metres

export class Surfaces {
  constructor(world) {
    this.world = world;
    this.city = world.city;
    this.zone = world.zone;
    this.streets = world.streets;
    this.street = world.street;
    this.on = false;
    this.cranes = [];
    this.tops = [];
    this.near = { rails: [], pads: [], climbs: [] };
    this._at = { x: 1e9, z: 1e9 };
    this.time = 0;
    this.ride = null; // the crane being ridden: { crane, w }
    this.pad = null; // the last bounce, for the canvas's give
    this.arch = null;
  }

  /** Call once the kit parts have loaded.  Surfaces exist only where their models are drawn. */
  init(arch) {
    this.arch = arch;
    this.on = !!(arch && arch.on && arch.batches);
    if (!this.on) return;
    let glob = arch._global;
    if (!glob) {
      const out = Array.from({ length: ARCH_GROUPS }, () => []);
      layoutGlobal(this.city, this.zone, this.world.named || [], this.world.plan || { tiles: [] }, out, (this.world.meta && this.world.meta.marks) || []);
      glob = out.map((a) => Float32Array.from(a));
    }
    const cr = glob[G.crane];
    for (let i = 0; i < cr.length; i += REC) {
      if (cr[i] !== 1) continue;
      this.cranes.push({
        x: cr[i + 1],
        y: cr[i + 2] + JIB_Y,
        z: cr[i + 3],
        yaw: cr[i + 4],
        seed: cr[i + 8],
        extra: 0,
        id: 'c' + Math.round(cr[i + 1]) + ',' + Math.round(cr[i + 3]),
      });
    }
    const tw = glob[G.tower];
    for (let i = 0; i < tw.length; i += REC) {
      const v = tw[i],
        x = tw[i + 1],
        y = tw[i + 2],
        z = tw[i + 3],
        s = tw[i + 5],
        sy = tw[i + 6];
      // 1 crown, 2 spire, 3 mast, 4 pyramid (0, the plant on a modern tower, is a roof like any other)
      if (v === 1) this.tops.push({ kind: 'crown', x, z, base: y, top: y + CROWN_H * sy, r: 1.9 * s, id: 'k' + Math.round(x) + ',' + Math.round(z) });
      else if (v === 4) this.tops.push({ kind: 'pyramid', x, z, base: y, top: y + PYR_H * sy, r: 1.5 * s, id: 'k' + Math.round(x) + ',' + Math.round(z) });
      else if (v === 2) this.tops.push({ kind: 'spire', x, z, base: y, top: y + SPIRE_H * sy, r: 0, pivot: true });
      else if (v === 3) this.tops.push({ kind: 'mast', x, z, base: y, top: y + MAST_H * sy, r: 0, pivot: true });
    }
    // the landmarks' needles and masts to whip round, from their pieces (kind, from and to, above the piece's foot)
    const lm = glob[G.landmark];
    for (let i = 0; i < lm.length; i += REC) {
      const t = LANDMARK_PIVOTS[LANDMARK_PIECES[lm[i]]];
      if (t) this.tops.push({ kind: t[0], x: lm[i + 1], z: lm[i + 3], base: lm[i + 2] + t[1], top: lm[i + 2] + t[2], r: 0, pivot: true });
    }
    // a crown that carries a spire is stood on below it; the spire is the pivot
    for (const t of this.tops)
      if (t.kind === 'crown' && this.tops.some((q) => q.pivot && Math.hypot(q.x - t.x, q.z - t.z) < 1 && q.base >= t.top - 1)) t.spired = true;
  }

  /** A city tile's surfaces, laid out once. */
  _tile(t, tx, tz) {
    if (t._surf) return t._surf;
    const out = Array.from({ length: ARCH_GROUPS }, () => []);
    for (const p of t.prisms) layoutPrism(p, this.city, this.zone, out, this.streets);
    if (this.street) layoutScaffold(t, tx, tz, this.city.tileSize, this.street, this.city, out);
    return (t._surf = derive(out));
  }

  /** Per frame: gather what is in reach of the hero, and keep the drawn parts in step with what they are doing. */
  update(dt, hero) {
    if (!this.on) return;
    this.time = this.world.env ? this.world.env.uniforms.uTime.value : this.time + dt;
    const p = hero.pos,
      a = this._at,
      ts = this.city.tileSize;
    const moved = Math.hypot(p.x - a.x, p.z - a.z) > 8;
    if (moved || this._pending) {
      // laying a tile out takes a few milliseconds: one a frame, the rest on the frames after
      let budget = 1;
      this._pending = false;
      const n = this.near;
      n.rails.length = n.pads.length = n.climbs.length = 0;
      for (let tx = Math.floor((p.x - NEAR) / ts); tx <= Math.floor((p.x + NEAR) / ts); tx++)
        for (let tz = Math.floor((p.z - NEAR) / ts); tz <= Math.floor((p.z + NEAR) / ts); tz++) {
          const ct = this.city.getTile(tx, tz);
          if (!ct) continue;
          if (!ct._surf && budget-- <= 0) {
            this._pending = true;
            continue;
          }
          const t = this._tile(ct, tx, tz);
          for (const k of ['rails', 'pads', 'climbs'])
            for (const s of t[k]) if (Math.abs(s.cx - p.x) < NEAR + s.reach && Math.abs(s.cz - p.z) < NEAR + s.reach) n[k].push(s);
        }
      a.x = p.x;
      a.z = p.z;
    }
    // the ridden jib keeps the way it was pushed; left alone, the operator slews it back
    for (const c of this.cranes) {
      if (this.ride && this.ride.crane === c) continue;
      if (c.extra) c.extra = Math.abs(c.extra) < 0.002 ? 0 : c.extra * Math.exp(-0.08 * dt);
    }
    const arch = this.arch,
      ride = this.ride ? this.ride.crane : this.cranes.reduce((b, c) => (c.extra && (!b || Math.abs(c.extra) > Math.abs(b.extra)) ? c : b), null);
    if (arch && arch.uJib) {
      if (ride) arch.uJib.value.set(ride.x, ride.z, ride.extra, 0);
      else arch.uJib.value.set(1e9, 1e9, 0, 0);
      arch.uWake.value.set(p.x, p.y, p.z, hero.speed || 0);
      if (this.pad) {
        this.pad.t += dt;
        arch.uPad.value.set(this.pad.x, this.pad.y, this.pad.z, Math.min(1, this.pad.t / 0.9));
        if (this.pad.t > 0.9) this.pad = null;
      }
    }
  }

  /** Every rail, pad and climb within r of a point, laying out whatever tiles that takes now (for a course's route). */
  around(x, z, r) {
    const out = { rails: [], pads: [], climbs: [] },
      ts = this.city.tileSize;
    if (!this.on) return out;
    for (let tx = Math.floor((x - r) / ts); tx <= Math.floor((x + r) / ts); tx++)
      for (let tz = Math.floor((z - r) / ts); tz <= Math.floor((z + r) / ts); tz++) {
        const ct = this.city.getTile(tx, tz);
        if (!ct) continue;
        const t = this._tile(ct, tx, tz);
        for (const k of ['rails', 'pads', 'climbs']) for (const s of t[k]) if (Math.hypot(s.cx - x, s.cz - z) < r + s.reach) out[k].push(s);
      }
    return out;
  }

  /** The point on a crane's jib r metres out from the mast, now. */
  jibPoint(c, r, out) {
    const a = jibAngle(c.yaw, c.seed, this.time, c.extra);
    out.x = c.x + Math.cos(a) * r;
    out.y = c.y;
    out.z = c.z - Math.sin(a) * r;
    return out;
  }
  /** The jib's direction (unit, horizontal) and the way a point on it moves as the jib turns. */
  jibAngleNow(c) {
    return jibAngle(c.yaw, c.seed, this.time, c.extra);
  }

  /** The washing line under or near a point: { rail, s, x, y, z, d } with s along the rail, or null. */
  railNear(x, y, z, r = 0.9, above = 1.4, below = 0.5) {
    let best = null,
      bd = r;
    for (const rl of this.near.rails) {
      const dx = x - rl.ax,
        dz = z - rl.az;
      let s = dx * rl.dx + dz * rl.dz;
      if (s < -0.3 || s > rl.len + 0.3) continue;
      s = Math.max(0, Math.min(rl.len, s));
      const qx = rl.ax + rl.dx * s,
        qz = rl.az + rl.dz * s,
        d = Math.hypot(x - qx, z - qz);
      if (d >= bd) continue;
      const qy = railY(rl, s);
      if (y > qy + above || y < qy - below) continue;
      bd = d;
      best = { rail: rl, s, x: qx, y: qy, z: qz, d };
    }
    return best;
  }

  /** The awning or canopy whose top a point is over (within `slack` metres of it), or null. */
  padAt(x, z, slack = 0) {
    for (const pd of this.near.pads) {
      const dx = x - pd.x,
        dz = z - pd.z,
        u = dx * pd.tx + dz * pd.tz,
        o = dx * pd.nx + dz * pd.nz;
      if (Math.abs(u) <= pd.half + slack && o >= pd.d0 - slack && o <= pd.d1 + slack) return pd;
    }
    return null;
  }

  /** The scaffold or fire escape up the wall a point is against (wall normal nx, nz), or null. */
  climbAt(x, y, z, nx, nz) {
    for (const c of this.near.climbs) {
      if (c.nx * nx + c.nz * nz < 0.8) continue;
      const dx = x - c.x,
        dz = z - c.z,
        u = dx * c.tx + dz * c.tz,
        o = dx * c.nx + dz * c.nz;
      if (Math.abs(u) <= c.half + 0.7 && o > -0.5 && o < 3 && y > c.y0 - 2.5 && y < c.y1 + 1) return c;
    }
    return null;
  }

  /** A tower top to stand on under a falling point: crown or pyramid within its radius, or a crane's cab. */
  perchUnder(x, z) {
    for (const t of this.tops) if (t.r && Math.abs(t.x - x) < t.r && Math.abs(t.z - z) < t.r && Math.hypot(t.x - x, t.z - z) < t.r) return t;
    for (const c of this.cranes)
      if (Math.abs(c.x - x) < 2.2 && Math.abs(c.z - z) < 2.2) return (c._perch ||= { kind: 'crane', x: c.x, z: c.z, top: c.y + 6.8, r: 2.2, id: c.id });
    return null;
  }
}

/** The line's height s metres along a rail: it sags between its posts (each span of the line between its ties). */
export function railY(rl, s) {
  const k = Math.max(0, Math.min(1, s / rl.len)),
    span = rl.spans,
    f = k * span - Math.floor(Math.min(k * span, span - 1e-6)),
    sag = 4 * f * (1 - f) * rl.sag;
  return rl.ay + (rl.by - rl.ay) * k - sag;
}

/** Surfaces from a tile's kit-part layout. */
function derive(out) {
  const rails = [],
    pads = [],
    climbs = [];
  // ---- washing lines: each drawn span is a 4 m piece; spans end to end on one line become one rail
  const segs = [];
  const L = out[G.laundry];
  for (let i = 0; i < L.length; i += REC) {
    const x = L[i + 1],
      y = L[i + 2],
      z = L[i + 3],
      yaw = L[i + 4],
      hl = LAUN_HALF * L[i + 5],
      dx = Math.cos(yaw),
      dz = -Math.sin(yaw);
    segs.push({ ax: x - dx * hl, az: z - dz * hl, bx: x + dx * hl, bz: z + dz * hl, y, used: false });
  }
  for (const s of segs) {
    if (s.used) continue;
    s.used = true;
    let ax = s.ax,
      az = s.az,
      bx = s.bx,
      bz = s.bz,
      n = 1;
    const y = s.y;
    // grow both ways while a span continues the line
    for (let grown = true; grown; ) {
      grown = false;
      for (const q of segs) {
        if (q.used || Math.abs(q.y - y) > 0.2) continue;
        for (const [px, pz, ox, oz] of [
          [q.ax, q.az, q.bx, q.bz],
          [q.bx, q.bz, q.ax, q.az],
        ]) {
          if (Math.hypot(px - bx, pz - bz) < 0.35) {
            bx = ox;
            bz = oz;
          } else if (Math.hypot(px - ax, pz - az) < 0.35) {
            ax = ox;
            az = oz;
          } else continue;
          q.used = grown = true;
          n++;
          break;
        }
      }
    }
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 3) continue;
    rails.push({
      kind: 'rail',
      ax,
      az,
      ay: y + 0.02,
      bx,
      bz,
      by: y + 0.02,
      dx: (bx - ax) / len,
      dz: (bz - az) / len,
      len,
      spans: n,
      sag: 0.18,
      cx: (ax + bx) / 2,
      cz: (az + bz) / 2,
      reach: len / 2,
      id: 'w' + Math.round((ax + bx) / 2) + ',' + Math.round((az + bz) / 2),
    });
  }
  // ---- awnings (0) and lobby canopies (1)
  const A = out[G.awning];
  for (let i = 0; i < A.length; i += REC) {
    const v = A[i],
      x = A[i + 1],
      y = A[i + 2],
      z = A[i + 3],
      yaw = A[i + 4],
      nx = Math.sin(yaw),
      nz = Math.cos(yaw);
    const awn = v === 0,
      half = (awn ? AWN_HALF * A[i + 5] : CAN_HALF) + 0.25,
      d1 = (awn ? AWN_D : CAN_D * A[i + 7]) + 0.35,
      top = awn ? y - 0.3 * A[i + 6] : y + CAN_H;
    pads.push({
      kind: awn ? 'awning' : 'canopy',
      x,
      z,
      nx,
      nz,
      tx: nz,
      tz: -nx,
      half,
      d0: -0.2,
      d1,
      top,
      cx: x + (nx * d1) / 2,
      cz: z + (nz * d1) / 2,
      reach: half + d1,
    });
  }
  // ---- pipe scaffolds (a lift per record, stacked) and fire escapes (a landing per storey)
  const cols = new Map();
  const col = (kind, x, z, yaw, half) => {
    const k = kind + Math.round(x * 2) + ',' + Math.round(z * 2);
    let c = cols.get(k);
    if (!c) {
      const nx = Math.sin(yaw),
        nz = Math.cos(yaw);
      cols.set(
        k,
        (c = { kind, x, z, nx, nz, tx: nz, tz: -nx, half, y0: 1e9, y1: -1e9, cx: x, cz: z, reach: half, id: kind[0] + Math.round(x) + ',' + Math.round(z) }),
      );
    }
    return c;
  };
  const S = out[G.scaffold];
  for (let i = 0; i < S.length; i += REC) {
    const c = col('scaffold', S[i + 1], S[i + 3], S[i + 4], SCAF_HALF);
    c.y0 = Math.min(c.y0, S[i + 2]);
    c.y1 = Math.max(c.y1, S[i + 2] + 2.0);
  }
  const E = out[G.escape];
  for (let i = 0; i < E.length; i += REC) {
    const v = E[i],
      c = col('escape', E[i + 1], E[i + 3], E[i + 4], ESC_HALF * E[i + 5]);
    c.y0 = Math.min(c.y0, E[i + 2] - (v === 3 ? 0 : 3.2 * E[i + 6]));
    c.y1 = Math.max(c.y1, E[i + 2] + (v === 3 ? 4.15 * E[i + 6] : 1));
  }
  for (const c of cols.values()) if (c.y1 - c.y0 > 5) climbs.push(c);
  return { rails, pads, climbs };
}
