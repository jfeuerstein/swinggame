// The cars at the kerb.  Every street wide enough has its parking lane filled about half full, the same cars in the same
// places every time.  Close by they are the fleet's own models, drawn along with the moving traffic
// (src/world/traffic.js); beyond that one simple car, a body, a cabin and four wheels, stands in for all of them in a
// single draw call.
import * as THREE from 'three';
import { INK } from '../core/toon.js';

const REACH = 230, // how far out cars are parked
  MODEL = 34, // and how far the fleet's own models go
  CAP = 420,
  MOVING = 120,
  SLOT = 6.4; // metres of kerb to a car
// what is left at a kerb, by the fleet's names; the paints are quiet, so nothing parked competes with the courier
const KINDS = ['sedan', 'sedan', 'suv', 'suv', 'taxi', 'van'];
const TALL = { van: 1.36, suv: 1.16 };
const PAINTS = ['#d9d6cf', '#8d95a6', '#3a4470', '#2f3a5e', '#6f7f8c', INK.brick, '#4f7f80', '#b9b4a6'].map((c) => new THREE.Color(c));
export const CAB = '#ecd676'; // a paler, greener yellow than the courier's
const _cab = new THREE.Color(CAB);

const hash = (a, b) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** One plain car, front along +z, wheels on y = 0, with the fleet's roles on its faces (src/world/traffic.js). */
function plainCar() {
  const pos = [],
    nor = [],
    role = [];
  const tri = (a, b, c, r) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    for (const v of [a, b, c]) pos.push(v.x, v.y, v.z), nor.push(n.x, n.y, n.z), role.push(r);
  };
  const quad = (a, b, c, d, r) => (tri(a, b, c, r), tri(a, c, d, r));
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // a side view (z, y), clockwise from the back foot, carried across the car; w narrows it at each point
  const loft = (side, w, faces, flank) => {
    const n = side.length;
    for (let i = 0; i < n - 1; i++) {
      const [z0, y0] = side[i],
        [z1, y1] = side[i + 1];
      quad(V(w[i], y0, z0), V(-w[i], y0, z0), V(-w[i + 1], y1, z1), V(w[i + 1], y1, z1), faces[i]);
    }
    for (const s of [1, -1])
      for (let i = 1; i < n - 1; i++) {
        const p = [0, i, i + 1].map((k) => V(w[k] * s, side[k][1], side[k][0]));
        s > 0 ? tri(p[0], p[1], p[2], flank) : tri(p[0], p[2], p[1], flank);
      }
  };
  loft(
    [
      [-2.2, 0.32],
      [-2.28, 0.74],
      [-2.12, 0.98],
      [1.0, 0.95],
      [2.12, 0.8],
      [2.24, 0.34],
    ],
    [0.86, 0.9, 0.88, 0.88, 0.84, 0.84],
    [4, 6, 4, 4, 2],
    4,
  );
  loft(
    [
      [-1.72, 0.97],
      [-1.12, 1.46],
      [0.22, 1.46],
      [0.98, 0.95],
    ],
    [0.8, 0.66, 0.66, 0.8],
    [1, 4, 1],
    1,
  );
  for (const x of [0.88, -0.88])
    for (const z of [-1.4, 1.36]) {
      const c = V(x * 1.02, 0.33, z),
        rim = Array.from({ length: 8 }, (_, i) => V(x * 1.02, 0.33 + Math.sin((i / 8) * Math.PI * 2) * 0.33, z + Math.cos((i / 8) * Math.PI * 2) * 0.33));
      for (let i = 0; i < 8; i++) x > 0 ? tri(c, rim[(i + 1) % 8], rim[i], 0) : tri(c, rim[i], rim[(i + 1) % 8], 0);
    }
  quad(V(-1.02, 0.03, -2.42), V(-1.02, 0.03, 2.42), V(1.02, 0.03, 2.42), V(1.02, 0.03, -2.42), 5);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aRole', new THREE.Float32BufferAttribute(role, 1));
  return g;
}

export class Parked {
  /** `material` is the fleet's shader; `names` the fleet's types in order; `stopsOn(seg)` its bus stops, kept clear. */
  constructor(streets, material, names, stopsOn, group) {
    this.streets = streets;
    this.stopsOn = stopsOn;
    this.types = KINDS.map((k) => names.indexOf(k));
    this.near = []; // cars close enough to be drawn as models
    this.at = { x: 1e9, z: 1e9 };
    this.mesh = new THREE.InstancedMesh(plainCar(), material, CAP);
    this.mesh.name = 'parked';
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    group.add(this.mesh);
    // the same plain car also stands in for the moving ones a way off
    this.far = new THREE.InstancedMesh(this.mesh.geometry, material, MOVING);
    this.far.name = 'traffic_far';
    this.far.setColorAt(0, new THREE.Color());
    this.far.count = 0;
    this.far.frustumCulled = false;
    group.add(this.far);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  /** The cars along one block, worked out once and kept with it. */
  _on(seg) {
    if (seg._parked) return seg._parked;
    const out = (seg._parked = []);
    if (seg.type !== 1 || !seg.atGrade || seg.dir === 0 || seg.w < 8) return out;
    const p = seg.pts,
      hw = seg.w / 2,
      set = seg._set || [0, 0],
      stops = this.stopsOn(seg) || [];
    const end = seg.len - set[1] - 8;
    for (const side of [1, -1])
      for (let s = set[0] + 8 + hash(seg.id, side) * 3, i = 0; s < end; s += SLOT, i++) {
        // in runs, as streets fill: a stretch is mostly taken or mostly free
        if (hash(seg.id * 3 + side, i) > 0.36 + 0.44 * hash(seg.id + side * 7, Math.floor(i / 4))) continue;
        if (stops.some((q) => q.side === -side && Math.abs(q.s - s) < 16)) continue;
        let rem = s,
          k = 0,
          L = 1;
        for (; k + 3 < p.length; k += 2) {
          L = Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]) || 1e-3;
          if (rem <= L || k + 5 >= p.length) break;
          rem -= L;
        }
        const dx = (p[k + 2] - p[k]) / L,
          dz = (p[k + 3] - p[k + 1]) / L,
          off = side * (hw - 1.14),
          h = hash(seg.id * 1.7 + side * 3, i + 40),
          kind = Math.floor(h * KINDS.length),
          // with the traffic: on a two-way street each side faces its own way
          fwd = seg.dir === 1 ? 1 : seg.dir === 2 ? -1 : -side;
        out.push({
          x: p[k] + dx * rem - dz * -off,
          z: p[k + 1] + dz * rem + dx * -off,
          yaw: Math.atan2(dx * fwd, dz * fwd),
          type: this.types[kind],
          tall: TALL[KINDS[kind]] || 1,
          col: KINDS[kind] === 'taxi' ? _cab : PAINTS[Math.floor(hash(seg.id, i + side * 90) * PAINTS.length)],
          parked: true,
        });
      }
    return out;
  }

  /** Draws a moving car (`q`, `at`) as the plain one; false if its kind has a shape of its own (a bus, a truck). */
  plain(c, q, at) {
    const k = this.types.indexOf(c.type);
    if (k < 0 || this.nFar >= MOVING) return false;
    this.far.setMatrixAt(this.nFar, this._m.compose(at, q, this._s.set(1, TALL[KINDS[k]] || 1, 1)));
    this.far.setColorAt(this.nFar++, c.col);
    return true;
  }

  begin() {
    this.nFar = 0;
  }

  finish() {
    const m = this.far;
    m.count = this.nFar;
    m.visible = m.count > 0;
    m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
  }

  hide() {
    this.mesh.visible = this.far.visible = false;
    this.at.x = 1e9;
  }

  /** Lays out the cars round the hero again once they have moved a few metres. */
  update(px, pz) {
    if (Math.hypot(px - this.at.x, pz - this.at.z) < 9) return;
    this.at.x = px;
    this.at.z = pz;
    this.near.length = 0;
    const m = this.mesh;
    let n = 0;
    for (const seg of this.streets.segsNear(px, pz, REACH))
      for (const c of this._on(seg)) {
        const d = Math.hypot(c.x - px, c.z - pz);
        if (d < MODEL && c.type >= 0) this.near.push(c);
        else if (d < REACH && n < CAP) {
          this._q.setFromAxisAngle(this._up, c.yaw);
          m.setMatrixAt(n, this._m.compose(this._p.set(c.x, 0.02, c.z), this._q, this._s.set(1, c.tall, 1)));
          m.setColorAt(n++, c.col);
        }
      }
    m.count = n;
    m.visible = n > 0;
    m.instanceMatrix.clearUpdateRanges();
    m.instanceMatrix.addUpdateRange(0, n * 16);
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.clearUpdateRanges();
    m.instanceColor.addUpdateRange(0, n * 3);
    m.instanceColor.needsUpdate = true;
  }

  /** On foot the courier goes round a parked car, not through it. */
  nudge(p) {
    if (p.mode !== 'ground' || p.pos.y > 1.4) return;
    for (const c of this.near) {
      const dx = p.pos.x - c.x,
        dz = p.pos.z - c.z;
      if (Math.abs(dx) + Math.abs(dz) > 6) continue;
      const s = Math.sin(c.yaw),
        k = Math.cos(c.yaw),
        along = dx * s + dz * k,
        across = dx * k - dz * s;
      if (Math.abs(along) > 2.6 || Math.abs(across) > 1.35) continue;
      const push = (across < 0 ? -1 : 1) * (1.35 - Math.abs(across)) * 0.35;
      p.pos.x += k * push;
      p.pos.z -= s * push;
    }
  }
}
