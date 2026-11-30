// Ambient traffic on the real street grid: instanced Kenney Car Kit models
// (CC0) that follow street centrelines and respect one-way directions.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';
import { toonMaterial } from '../core/toon.js';

const TYPES = [['taxi', 4.7, 5], ['sedan', 4.6, 2], ['suv', 4.8, 2], ['van', 5.2, 1], ['police', 4.8, 0.5], ['truck', 6.2, 0.7], ['delivery', 6.0, 0.8]];
const PER_TYPE = 22;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);

export class Traffic {
  constructor(scene, world) {
    this.scene = scene; this.streets = world.streets; this.world = world;
    this.cars = []; this.meshes = []; this.rnd = mulberry32(4242);
    this.max = 46; this.t = 0; this.enabled = true;
    this.group = new THREE.Group(); this.group.name = 'traffic';
    scene.add(this.group);
  }

  async load() {
    const loader = new GLTFLoader();
    const all = await Promise.all(TYPES.map(([n]) => loader.loadAsync('assets/models/car-' + n + '.glb').catch(() => null)));
    let material = null;
    this.weights = [];
    all.forEach((gltf, i) => {
      if (!gltf) return;
      const geos = [];
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        geos.push(g.index ? g.toNonIndexed() : g);
        if (!material) { material = toonMaterial({ map: o.material.map }); }
      });
      const geo = mergeGeometries(geos);
      geo.computeBoundingBox();
      const b = geo.boundingBox, len = Math.max(b.max.z - b.min.z, b.max.x - b.min.x), s = TYPES[i][1] / len;
      // normalise: length along +z, wheels on y = 0
      if (b.max.x - b.min.x > b.max.z - b.min.z) geo.rotateY(Math.PI / 2);
      geo.scale(s, s, s);
      geo.computeBoundingBox();
      geo.translate(0, -geo.boundingBox.min.y, 0);
      const mesh = new THREE.InstancedMesh(geo, material, PER_TYPE);
      mesh.count = 0; mesh.frustumCulled = false;
      this.group.add(mesh);
      this.meshes.push(mesh);
      this.weights.push(TYPES[i][2]);
    });
    this.wTotal = this.weights.reduce((a, b) => a + b, 0);
  }

  _spawn(px, pz, minD) {
    const a = this.rnd() * Math.PI * 2, d = minD + this.rnd() * (300 - minD);
    const seg = this.streets.randomNear(px + Math.cos(a) * d, pz + Math.sin(a) * d, 90, this.rnd, 40);
    if (!seg) return;
    let r = this.rnd() * this.wTotal, type = 0;
    while (type < this.weights.length - 1 && (r -= this.weights[type]) > 0) type++;
    if (this.cars.filter((c) => c.type === type).length >= PER_TYPE) return;
    const fwd = seg.dir === 1 ? true : seg.dir === 2 ? false : this.rnd() < 0.5;
    this.cars.push({ seg, fwd, s: this.rnd() * seg.len, speed: 7 + this.rnd() * 6, type, lane: this.rnd(), x: 0, z: 0, yaw: 0, y: 0 });
  }

  _advance(c) {
    // at the end of a segment pick a legal continuation
    const p = c.seg.pts, n = p.length;
    const ex = c.fwd ? p[n - 2] : p[0], ez = c.fwd ? p[n - 1] : p[1];
    const hx = c.fwd ? p[n - 2] - p[n - 4] : p[0] - p[2], hz = c.fwd ? p[n - 1] - p[n - 3] : p[1] - p[3];
    const hl = Math.hypot(hx, hz) || 1;
    const opts = [];
    for (const o of this.streets.nodeAt(ex, ez)) {
      if (o.seg === c.seg || o.seg.type !== 1 || o.seg.dir === 0) continue;
      const fwd = o.end === 0;
      if ((o.seg.dir === 1 && !fwd) || (o.seg.dir === 2 && fwd)) continue;
      const q = o.seg.pts, m = q.length;
      const ox = fwd ? q[2] - q[0] : q[m - 4] - q[m - 2], oz = fwd ? q[3] - q[1] : q[m - 3] - q[m - 1];
      const dot = (ox * hx + oz * hz) / ((Math.hypot(ox, oz) || 1) * hl);
      if (dot < -0.3) continue;
      opts.push({ o, fwd, w: dot > 0.8 ? 4 : 1 });
    }
    if (!opts.length) return false;
    let tot = 0; for (const k of opts) tot += k.w;
    let r = this.rnd() * tot, i = 0;
    while (i < opts.length - 1 && (r -= opts[i].w) > 0) i++;
    c.seg = opts[i].o.seg; c.fwd = opts[i].fwd; c.s = 0;
    return true;
  }

  update(dt, px, pz) {
    if (!this.meshes.length) return;
    if (!this.enabled) { for (const m of this.meshes) m.count = 0; return; }
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.25;
      this.cars = this.cars.filter((c) => Math.hypot(c.x - px, c.z - pz) < 430 || c.x === 0);
      for (let i = 0; i < 4 && this.cars.length < this.max; i++) this._spawn(px, pz, this.cars.length < this.max * 0.5 ? 40 : 170);
    }
    const counts = this.meshes.map(() => 0);
    for (let k = this.cars.length - 1; k >= 0; k--) {
      const c = this.cars[k];
      c.s += c.speed * dt;
      if (c.s >= c.seg.len && !this._advance(c)) { this.cars.splice(k, 1); continue; }
      // position along the polyline
      const p = c.seg.pts, n = p.length / 2;
      let rem = c.fwd ? c.s : c.seg.len - c.s, i = 0, ax = p[0], az = p[1], bx = p[2], bz = p[3], L = 1;
      for (i = 0; i < n - 1; i++) {
        ax = p[i * 2]; az = p[i * 2 + 1]; bx = p[i * 2 + 2]; bz = p[i * 2 + 3];
        L = Math.hypot(bx - ax, bz - az) || 1e-3;
        if (rem <= L || i === n - 2) break;
        rem -= L;
      }
      const t = Math.min(1, Math.max(0, rem / L));
      let dx = (bx - ax) / L, dz = (bz - az) / L;
      if (!c.fwd) { dx = -dx; dz = -dz; }
      // keep right; spread across lanes on wide one-way avenues
      const half = c.seg.w / 2;
      const off = c.seg.dir === 3 ? Math.min(half * 0.5, 3.2) : (c.lane - 0.5) * Math.max(0, half * 2 - 7);
      const x = ax + (bx - ax) * t - dz * off, z = az + (bz - az) * t + dx * off;
      c.x = x; c.z = z;
      const yaw = Math.atan2(dx, dz);
      const idx = counts[c.type]++;
      if (idx >= PER_TYPE) { counts[c.type]--; continue; }
      _q.setFromAxisAngle(UP, yaw); _p.set(x, 0.02, z);
      this.meshes[c.type].setMatrixAt(idx, _m.compose(_p, _q, _s));
    }
    this.meshes.forEach((m, i) => { m.count = counts[i]; m.instanceMatrix.needsUpdate = true; });
  }
}
