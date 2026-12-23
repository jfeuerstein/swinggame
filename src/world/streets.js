// Real street centrelines: names for the HUD ("5th Ave & W 34th St"), a node
// graph for traffic, and spatial lookups.
const CELL = 96;
const key = (cx, cz) => (cx + 1024) * 4096 + (cz + 1024);

/** A street's name as a courier would say it: the survey's gates and ramps go by the street they open on, and the two
 *  longest avenues are cut to fit a sign. */
const said = (n) =>
  n
    .replace(/^.*\b(?:Entrance|Exit|En|Et)\b(?: (?:Nb|Sb|Eb|Wb|Rp))* (?=.*\b(?:St|Street|Ave|Avenue|Av|Blvd|Dr)$)/, '')
    .replace(/^Ave of the Americas/, '6th Ave') // (what everybody but the street sign calls it, and it leaves room for the cross street)
    .replace(/^Frederick Douglass/, 'F Douglass')
    .replace(/^Adam Clayton Powell Jr/, 'A C Powell');

export class Streets {
  constructor(json) {
    const u = json.unit;
    this.names = json.names;
    this.segs = [];
    this.grid = new Map();
    this.nodes = new Map();
    for (const raw of json.segs) {
      const n = (raw.length - 4) / 2;
      const pts = new Float32Array(n * 2);
      let len = 0;
      for (let i = 0; i < n * 2; i++) pts[i] = raw[4 + i] * u;
      for (let i = 0; i + 3 < pts.length; i += 2) len += Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
      const m = (n >> 1) * 2;
      const seg = {
        id: this.segs.length,
        name: this.names[raw[0]],
        w: raw[1],
        dir: raw[2],
        type: raw[3],
        pts,
        n,
        len,
        mx: (pts[0] + pts[pts.length - 2]) / 2,
        mz: (pts[1] + pts[pts.length - 1]) / 2,
        cx: pts[m],
        cz: pts[m + 1],
      };
      this.segs.push(seg);
      // spatial index by sampling along the line
      const seen = new Set();
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const L = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
        const steps = Math.max(1, Math.ceil(L / (CELL * 0.5)));
        for (let s = 0; s <= steps; s++) {
          const x = pts[i] + ((pts[i + 2] - pts[i]) * s) / steps,
            z = pts[i + 1] + ((pts[i + 3] - pts[i + 1]) * s) / steps;
          const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
          if (seen.has(k)) continue;
          seen.add(k);
          let c = this.grid.get(k);
          if (!c) this.grid.set(k, (c = []));
          c.push(seg);
        }
      }
      if (seg.type === 1 || seg.type === 2) {
        this._node(pts[0], pts[1]).push({ seg, end: 0 });
        this._node(pts[pts.length - 2], pts[pts.length - 1]).push({ seg, end: 1 });
      }
    }
  }

  /** Every segment that comes within about `r` metres of a point, once each. */
  segsNear(x, z, r) {
    const out = new Set();
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const s of this.grid.get(key(i, j)) || []) out.add(s);
    return out;
  }

  /**
   * Which segments are really at street level.  The centreline data also has bridges, pedestrian
   * overpasses, ramps, tunnel approaches and elevated highway decks; drawn flat on the ground they
   * loop across blocks and out over the water.  Sets seg.atGrade on every segment.
   */
  classifyGrade(isLand) {
    const BRIDGE = /Bridge|\bBr\b|Opas|Overpass|Viaduct|Tunnel|\bEn\b|\bEt\b|\bRp\b|Exit|Entrance|Ramp/i;
    for (const s of this.segs) {
      const p = s.pts,
        onLand = () => {
          for (let i = 0; i < p.length; i += 2) if (!isLand(p[i], p[i + 1])) return false;
          return true;
        };
      if (s.type === 1) s.atGrade = !BRIDGE.test(s.name || '') || onLand();
      else if (s.type === 3)
        s.atGrade = !BRIDGE.test(s.name || '') && onLand(); // park drives where they cross a transverse
      else if (s.type === 2)
        s.atGrade = onLand() && !this._overStreet(s); // highways, unless the deck runs over a street
      else s.atGrade = false; // ramps and exits
    }
  }
  /** A highway segment that runs along on top of an ordinary street for most of its length (an elevated deck). */
  _overStreet(s) {
    const p = s.pts;
    let n = 0,
      over = 0;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const mx = (p[i] + p[i + 2]) / 2,
        mz = (p[i + 1] + p[i + 3]) / 2,
        dx = p[i + 2] - p[i],
        dz = p[i + 3] - p[i + 1],
        L = Math.hypot(dx, dz) || 1;
      n++;
      const cell = this.grid.get(key(Math.floor(mx / CELL), Math.floor(mz / CELL)));
      if (!cell) continue;
      for (const o of cell) {
        if (o === s || o.type !== 1) continue;
        const q = o.pts;
        for (let k = 0; k + 3 < q.length; k += 2) {
          const ex = q[k + 2] - q[k],
            ez = q[k + 3] - q[k + 1],
            E = Math.hypot(ex, ez) || 1;
          if (Math.abs((ex * dx + ez * dz) / (E * L)) < 0.85) continue;
          let t = ((mx - q[k]) * ex + (mz - q[k + 1]) * ez) / (E * E);
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          if (Math.hypot(mx - q[k] - ex * t, mz - q[k + 1] - ez * t) < (s.w + o.w) * 0.4) {
            over++;
            k = q.length;
          }
        }
        if (over >= n) break;
      }
    }
    return over > n * 0.5;
  }

  _nk(x, z) {
    return Math.round(x / 2) + ',' + Math.round(z / 2);
  }
  _node(x, z) {
    const k = this._nk(x, z);
    let n = this.nodes.get(k);
    if (!n) this.nodes.set(k, (n = []));
    return n;
  }
  nodeAt(x, z) {
    return this.nodes.get(this._nk(x, z)) || [];
  }

  /** Nearest street segment within maxD (metres). Returns {seg,d,x,z} or null. */
  nearest(x, z, maxD = 80, skipName = null) {
    let best = null,
      bd = maxD * maxD;
    const r = Math.ceil(maxD / CELL);
    const cx = Math.floor(x / CELL),
      cz = Math.floor(z / CELL);
    for (let a = -r; a <= r; a++)
      for (let b = -r; b <= r; b++) {
        const cell = this.grid.get(key(cx + a, cz + b));
        if (!cell) continue;
        for (const s of cell) {
          if (skipName && s.name === skipName) continue;
          if (s.atGrade === false) continue; // no "Brooklyn Bridge En Rp" under your feet
          const p = s.pts;
          for (let i = 0; i + 3 < p.length; i += 2) {
            const ex = p[i + 2] - p[i],
              ez = p[i + 3] - p[i + 1];
            let t = ((x - p[i]) * ex + (z - p[i + 1]) * ez) / (ex * ex + ez * ez || 1);
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const qx = p[i] + ex * t,
              qz = p[i + 1] + ez * t;
            const d = (x - qx) * (x - qx) + (z - qz) * (z - qz);
            if (d < bd) {
              bd = d;
              best = { seg: s, d: 0, x: qx, z: qz, dx: ex, dz: ez };
            }
          }
        }
      }
    if (best) best.d = Math.sqrt(bd);
    return best;
  }

  /** Human readable location, e.g. "5th Ave & W 34th St". */
  describe(x, z) {
    const a = this.nearest(x, z, 110);
    if (!a || !a.seg.name) return '';
    const b = this.nearest(x, z, 75, a.seg.name);
    if (b && b.seg.name && b.d < 70) {
      const isAve = (n) => /Ave|Broadway|Bowery|Blvd|Pkwy|Dr$|Park W|Park Row/.test(n);
      const [p, q] = isAve(b.seg.name) && !isAve(a.seg.name) ? [b, a] : [a, b],
        n = said(p.seg.name),
        m = said(q.seg.name);
      return n === m ? n : n + ' & ' + m;
    }
    return said(a.seg.name);
  }

  /** Random drivable segment near a point (for traffic / mission spawns). */
  randomNear(x, z, r, rnd, minLen = 30) {
    const out = [];
    const cr = Math.ceil(r / CELL),
      cx = Math.floor(x / CELL),
      cz = Math.floor(z / CELL);
    for (let a = -cr; a <= cr; a++)
      for (let b = -cr; b <= cr; b++) {
        const cell = this.grid.get(key(cx + a, cz + b));
        if (cell) for (const s of cell) if (s.type === 1 && s.atGrade !== false && s.dir !== 0 && s.len >= minLen) out.push(s);
      }
    return out.length ? out[Math.floor(rnd() * out.length)] : null;
  }
}
