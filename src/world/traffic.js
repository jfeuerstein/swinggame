// Ambient traffic on the real street grid: the fleet modelled for the game (tools/blender/vehicles_kit.py), one
// instanced mesh per vehicle type, following street centrelines and keeping to one-way directions.
// Every face of a vehicle carries a role in its material name (role_<n>), and the print inks each role here:
//   0 tyre   1 glass   2 lamp, plate, sign   3 trim   4 paint (each car's own)   5 printed shadow (added here)
//   6 tail light   7 livery (each type's stripe)   8 bright metal   9 white panel
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';
import { outlineMaterial, INK } from '../core/toon.js';
import { INK_GLSL } from './sky.js';

// name, spawn weight, wide streets only
const TYPES = [
  ['taxi', 5],
  ['sedan', 2],
  ['suv', 2],
  ['van', 1],
  ['police', 0.5],
  ['truck', 0.7, true],
  ['delivery', 0.8],
  ['bus', 0.5, true],
];
const PER_TYPE = 22;
// body inks: cabs are always the gold spot ink, police cars and buses paper, everything else from a small poster set
const BODY = {
  taxi: [INK.gold],
  police: [INK.paper],
  bus: [INK.paper],
  van: [INK.paper, '#9aa3b5'],
  delivery: [INK.paper, '#c94f3a', '#3a4470'],
  truck: [INK.paper, '#9aa3b5', INK.red],
};
// each type's livery ink: the police band, the bus stripe, the trade band on a van or a box
const LIVERY = { police: '#2e5fa3', bus: INK.teal, delivery: INK.gold, truck: INK.red };
const CAR_INKS = [INK.red, INK.teal, INK.paper, '#3a4470', INK.orange, '#9aa3b5', '#2f3a5e'];

const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(1, 1, 1),
  UP = new THREE.Vector3(0, 1, 0);

export class Traffic {
  constructor(scene, world) {
    this.scene = scene;
    this.streets = world.streets;
    this.world = world;
    this.cars = [];
    this.meshes = [];
    this.rnd = mulberry32(4242);
    this.max = 46;
    this.t = 0;
    this.enabled = true;
    this.group = new THREE.Group();
    this.group.name = 'traffic';
    scene.add(this.group);
  }

  async load() {
    const gltf = await new GLTFLoader().loadAsync('assets/models/vehicles.glb').catch(() => null);
    this.weights = [];
    this.outlines = [];
    if (!gltf) return;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        ...this.world.env.uniforms,
        uInk: { value: new THREE.Color(INK.ink) },
        uPaper: { value: new THREE.Color(INK.paper) },
        uLivery: { value: new THREE.Color(INK.teal) },
      },
      vertexShader: `attribute float aRole; varying vec3 vN; varying float vDepth; varying float vRole; varying vec3 vBody;
        void main(){ vec4 wp = instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(instanceMatrix) * normal); vRole = aRole;
          #ifdef USE_INSTANCING_COLOR
          vBody = instanceColor;
          #else
          vBody = vec3(.9, .3, .2);
          #endif
          vec4 mv = viewMatrix * modelMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `precision highp float; uniform vec3 uInk, uPaper, uLivery; varying vec3 vN; varying float vDepth; varying float vRole; varying vec3 vBody;
        ${INK_GLSL}
        void main(){
          vec3 n = normalize(vN); float l = dot(n, uSunDir);
          float shade = l > .4 ? 1.0 : l > -.1 ? .84 : .66;
          float night = uNight;
          vec3 body = mix(vBody, uShade, night * .45);
          float r = floor(vRole + .5);
          if (r == 5.0) { gl_FragColor = vec4(printGrain(mix(mix(uStreet, uDeep, .55), uHaze, hazeAmount(vDepth) * .94)), 1.0);
            #include <colorspace_fragment>
            return; }
          // glass takes the sky on the bonnet-facing panes and the street on the upright ones
          vec3 glass = mix(mix(uZen, uDeep, .45), uLow, step(.6, n.y) * .25);
          vec3 c = r == 0.0 ? uInk
            : r == 1.0 ? glass
            : r == 2.0 ? uPaper
            : r == 3.0 ? mix(uInk, body, .22)
            : r == 6.0 ? mix(vec3(.85, .2, .16), vec3(1., .3, .22), night)
            : r == 7.0 ? mix(uLivery, uShade, night * .4)
            : r == 8.0 ? mix(mix(uPaper, uInk, .3), uZen, .2)
            : r == 9.0 ? mix(uPaper, uShade, night * .45)
            : body;
          // lamps and tail lights are lit at night and take no shade
          bool lit = (r == 2.0 || r == 6.0) && night > .5;
          c *= (r == 0.0 || lit) ? 1.0 : shade;
          if (r == 2.0) c = mix(c, vec3(1., .94, .72), night);
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * (lit ? .5 : .94))), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const outline = outlineMaterial(INK.ink);
    outline.uniforms.uScale.value = 0.8;
    gltf.scene.updateMatrixWorld(true);
    TYPES.forEach(([name], i) => {
      const node = gltf.scene.getObjectByName('veh_' + name);
      if (!node) return;
      const geos = [];
      node.traverse((o) => {
        if (!o.isMesh) return;
        // the models are to scale, front along +z and wheels on y = 0, placed at their own origin
        const g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().copy(node.matrixWorld).invert().multiply(o.matrixWorld));
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
        const flat = g.index ? g.toNonIndexed() : g;
        const role = parseInt((o.material.name || '').split('_')[1], 10);
        flat.setAttribute('aRole', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count).fill(isNaN(role) ? 4 : role), 1));
        geos.push(flat);
      });
      const geo = mergeGeometries(geos);
      // a printed shadow under the car, drawn in the same pass (role 5); the outline uses the car alone
      geo.computeBoundingBox();
      const bb = geo.boundingBox,
        sw = (bb.max.x - bb.min.x) * 0.56,
        sl = (bb.max.z - bb.min.z) * 0.54,
        sz0 = (bb.max.z + bb.min.z) / 2;
      const shadowQ = new THREE.BufferGeometry();
      shadowQ.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [-sw, 0.03, sz0 - sl, sw, 0.03, sz0 - sl, sw, 0.03, sz0 + sl, -sw, 0.03, sz0 - sl, sw, 0.03, sz0 + sl, -sw, 0.03, sz0 + sl],
          3,
        ),
      );
      shadowQ.setAttribute(
        'normal',
        new THREE.Float32BufferAttribute(
          new Array(18).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)),
          3,
        ),
      );
      shadowQ.setAttribute('aRole', new THREE.Float32BufferAttribute(new Array(6).fill(5), 1));
      // the outline hull grows along welded, averaged normals, so it stays closed round the hard creases
      const hull = new THREE.BufferGeometry();
      hull.setAttribute('position', geo.attributes.position.clone());
      const carGeo = mergeVertices(hull, 1e-3);
      carGeo.computeVertexNormals();
      const full = mergeGeometries([shadowQ, geo]);
      const mat = material.clone();
      mat.uniforms = { ...material.uniforms, uLivery: { value: new THREE.Color(LIVERY[name] || INK.teal) } };
      const mesh = new THREE.InstancedMesh(full, mat, PER_TYPE);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.setColorAt(0, new THREE.Color());
      this.group.add(mesh);
      const ol = new THREE.InstancedMesh(carGeo, outline, PER_TYPE);
      ol.instanceMatrix = mesh.instanceMatrix;
      ol.count = 0;
      ol.frustumCulled = false;
      this.group.add(ol);
      this.outlines.push(ol);
      this.meshes.push(mesh);
      mesh.userData.wide = !!TYPES[i][2];
      this.weights.push(TYPES[i][1]);
    });
    this.wTotal = this.weights.reduce((a, b) => a + b, 0);
  }

  _spawn(px, pz, minD) {
    const a = this.rnd() * Math.PI * 2,
      d = minD + this.rnd() * (300 - minD);
    const seg = this.streets.randomNear(px + Math.cos(a) * d, pz + Math.sin(a) * d, 90, this.rnd, 40);
    if (!seg) return;
    let r = this.rnd() * this.wTotal,
      type = 0;
    while (type < this.weights.length - 1 && (r -= this.weights[type]) > 0) type++;
    if (this.cars.filter((c) => c.type === type).length >= PER_TYPE) return;
    if (TYPES[type][2] && seg.w < 14) type = 0; // buses and box trucks keep to the avenues and wide streets
    const fwd = seg.dir === 1 ? true : seg.dir === 2 ? false : this.rnd() < 0.5;
    const set = BODY[TYPES[type][0]] || CAR_INKS;
    const col = new THREE.Color(set[Math.floor(this.rnd() * set.length)]);
    this.cars.push({ seg, fwd, s: this.rnd() * seg.len, speed: 7 + this.rnd() * 6, type, lane: this.rnd(), x: 0, z: 0, yaw: 0, y: 0, col });
  }

  _advance(c) {
    // at the end of a segment pick a legal continuation
    const p = c.seg.pts,
      n = p.length;
    const ex = c.fwd ? p[n - 2] : p[0],
      ez = c.fwd ? p[n - 1] : p[1];
    const hx = c.fwd ? p[n - 2] - p[n - 4] : p[0] - p[2],
      hz = c.fwd ? p[n - 1] - p[n - 3] : p[1] - p[3];
    const hl = Math.hypot(hx, hz) || 1;
    const opts = [];
    for (const o of this.streets.nodeAt(ex, ez)) {
      if (o.seg === c.seg || o.seg.type !== 1 || !o.seg.atGrade || o.seg.dir === 0) continue;
      const fwd = o.end === 0;
      if ((o.seg.dir === 1 && !fwd) || (o.seg.dir === 2 && fwd)) continue;
      const q = o.seg.pts,
        m = q.length;
      const ox = fwd ? q[2] - q[0] : q[m - 4] - q[m - 2],
        oz = fwd ? q[3] - q[1] : q[m - 3] - q[m - 1];
      const dot = (ox * hx + oz * hz) / ((Math.hypot(ox, oz) || 1) * hl);
      if (dot < -0.3) continue;
      opts.push({ o, fwd, w: dot > 0.8 ? 4 : 1 });
    }
    if (!opts.length) return false;
    let tot = 0;
    for (const k of opts) tot += k.w;
    let r = this.rnd() * tot,
      i = 0;
    while (i < opts.length - 1 && (r -= opts[i].w) > 0) i++;
    c.seg = opts[i].o.seg;
    c.fwd = opts[i].fwd;
    c.s = 0;
    return true;
  }

  update(dt, px, pz) {
    if (!this.meshes.length) return;
    if (!this.enabled) {
      for (const m of this.meshes) {
        m.count = 0;
        m.visible = false;
      }
      for (const m of this.outlines) {
        m.count = 0;
        m.visible = false;
      }
      this._shown = false;
      return;
    }
    if (dt === 0 && this._shown) return; // nothing moves while paused: keep last frame's buffers
    this._shown = true;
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
      if (c.s >= c.seg.len && !this._advance(c)) {
        this.cars.splice(k, 1);
        continue;
      }
      // position along the polyline
      const p = c.seg.pts,
        n = p.length / 2;
      let rem = c.fwd ? c.s : c.seg.len - c.s,
        i = 0,
        ax = p[0],
        az = p[1],
        bx = p[2],
        bz = p[3],
        L = 1;
      for (i = 0; i < n - 1; i++) {
        ax = p[i * 2];
        az = p[i * 2 + 1];
        bx = p[i * 2 + 2];
        bz = p[i * 2 + 3];
        L = Math.hypot(bx - ax, bz - az) || 1e-3;
        if (rem <= L || i === n - 2) break;
        rem -= L;
      }
      const t = Math.min(1, Math.max(0, rem / L));
      let dx = (bx - ax) / L,
        dz = (bz - az) / L;
      if (!c.fwd) {
        dx = -dx;
        dz = -dz;
      }
      // keep right; spread across lanes on wide one-way avenues
      const half = c.seg.w / 2;
      const off = c.seg.dir === 3 ? Math.min(half * 0.5, 3.2) : (c.lane - 0.5) * Math.max(0, half * 2 - 7);
      const x = ax + (bx - ax) * t - dz * off,
        z = az + (bz - az) * t + dx * off;
      c.x = x;
      c.z = z;
      const yaw = Math.atan2(dx, dz);
      const idx = counts[c.type]++;
      if (idx >= PER_TYPE) {
        counts[c.type]--;
        continue;
      }
      _q.setFromAxisAngle(UP, yaw);
      _p.set(x, 0.02, z);
      const mesh = this.meshes[c.type];
      mesh.setMatrixAt(idx, _m.compose(_p, _q, _s));
      // colours only need uploading when a different car takes the slot
      const who = (mesh.userData.who ||= []);
      if (who[idx] !== c) {
        who[idx] = c;
        mesh.setColorAt(idx, c.col);
        mesh.userData.colorDirty = true;
      }
    }
    this.meshes.forEach((m, i) => {
      const n = counts[i],
        ol = this.outlines[i];
      m.count = n;
      ol.count = n;
      m.visible = ol.visible = n > 0;
      if (!n) return;
      // upload only the slots in use, not the whole capacity
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, n * 16);
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor && m.userData.colorDirty) {
        m.instanceColor.clearUpdateRanges();
        m.instanceColor.addUpdateRange(0, n * 3);
        m.instanceColor.needsUpdate = true;
        m.userData.colorDirty = false;
      }
    });
  }
}
