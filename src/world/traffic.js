// Ambient traffic on the real street grid: the fleet modelled for the game (tools/blender/vehicles_kit.py), one
// instanced mesh per vehicle type, following street centrelines and keeping to one-way directions.
// Every face of a vehicle carries a role in its material name (role_<n>), and the shader colours each role here:
//   0 tyre   1 glass   2 lamp, plate, sign   3 trim   4 paint (each car's own)   5 ground shadow (added here)
//   6 tail light   7 livery (each type's stripe)   8 bright metal   9 white panel
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';
import { outlineMaterial, INK } from '../core/toon.js';
import { INK_GLSL } from './sky.js';
import { Parked, CAB } from './parked.js';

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
const PLAIN = 54; // past this many metres a moving car is drawn as the plain one (src/world/parked.js)
const PER_TYPE = 34; // moving, and parked close by
// body inks: cabs are always yellow (a cab's, not the courier's), police cars and buses pale, everything else from a small muted set
const BODY = {
  taxi: [CAB],
  police: [INK.paper],
  bus: [INK.paper],
  van: [INK.paper, '#9aa3b5'],
  delivery: [INK.paper, '#8f4c48', '#3a4470'],
  truck: [INK.paper, '#9aa3b5', INK.brick],
};
// each type's livery ink: the police band, the bus stripe, the trade band on a van or a box
const LIVERY = { police: '#2e5fa3', bus: INK.teal, delivery: INK.gold, truck: INK.brick };
const CAR_INKS = [INK.brick, '#4f7f80', '#d9d6cf', '#3a4470', '#8d95a6', '#9aa3b5', '#2f3a5e'];

const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(1, 1, 1),
  UP = new THREE.Vector3(0, 1, 0);

/** Is a car at (x, z) between the camera and the courier, or on top of the camera? */
const across = (x, z, cam, px, pz) => {
  const ex = px - cam.x,
    ez = pz - cam.z,
    t = Math.min(0.9, Math.max(0, ((x - cam.x) * ex + (z - cam.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - cam.x - ex * t, z - cam.z - ez * t) < 2.7;
};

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
    // the streets the buses really run along and the stops they pull in at (tools/build_street.py)
    this.street = world.street || null;
    this._stops = null;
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
          if (r == 5.0) { gl_FragColor = vec4(air(mix(uStreet, uDeep, .55), hazeAmount(vDepth) * .94), 1.0);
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
          gl_FragColor = vec4(air(c, hazeAmount(vDepth) * (lit ? .5 : .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const outline = outlineMaterial(INK.ink);
    outline.uniforms.uScale.value = 0.45;
    outline.uniforms.uColor = this.world.env.uniforms.uDeep; // the hour's own line, not the courier's ink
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
      // a flat shadow under the car, drawn in the same pass (role 5); the outline uses the car alone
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
    this.parked = new Parked(
      this.streets,
      material,
      TYPES.map(([n]) => n),
      (seg) => (this.street ? this._stopsOn(seg) : null),
      this.group,
    );
  }

  /** The bus stops on each street segment, as distances along it and the side of the street they stand on. */
  _stopsOn(seg) {
    if (!this._stops) {
      this._stops = new Map();
      const D = this.street,
        id = D ? D.kinds.indexOf('bussign') : -1;
      for (let i = 0; id >= 0 && i < D.n; i++) {
        if (D.kind[i] !== id) continue;
        const n = this.streets.nearest(D.x[i], D.z[i], 30);
        if (!n || !D.bus.has(n.seg.id)) continue;
        // how far along the segment, and which side of it
        const p = n.seg.pts;
        let along = 0;
        for (let j = 0; j + 3 < p.length; j += 2) {
          const L = Math.hypot(p[j + 2] - p[j], p[j + 3] - p[j + 1]);
          const t = ((n.x - p[j]) * (p[j + 2] - p[j]) + (n.z - p[j + 1]) * (p[j + 3] - p[j + 1])) / (L * L || 1);
          if (t >= -1e-3 && t <= 1 + 1e-3 && Math.abs(p[j] + (p[j + 2] - p[j]) * t - n.x) + Math.abs(p[j + 1] + (p[j + 3] - p[j + 1]) * t - n.z) < 0.01) {
            along += L * Math.max(0, Math.min(1, t));
            break;
          }
          along += L;
        }
        const side = (D.x[i] - n.x) * -n.dz + (D.z[i] - n.z) * n.dx > 0 ? 1 : -1;
        let l = this._stops.get(n.seg.id);
        if (!l) this._stops.set(n.seg.id, (l = []));
        l.push({ s: along, side });
      }
    }
    return this._stops.get(seg.id) || null;
  }

  _spawn(px, pz, minD) {
    const a = this.rnd() * Math.PI * 2,
      d = minD + this.rnd() * (300 - minD);
    const cx = px + Math.cos(a) * d,
      cz = pz + Math.sin(a) * d;
    let seg = this.streets.randomNear(cx, cz, 90, this.rnd, 40);
    if (!seg) return;
    let r = this.rnd() * this.wTotal,
      type = 0;
    while (type < this.weights.length - 1 && (r -= this.weights[type]) > 0) type++;
    const bus = TYPES[type][0] === 'bus';
    if (bus && this.street) {
      // buses run only on the streets that have a bus route
      for (let k = 0; k < 8 && !this.street.bus.has(seg.id); k++) seg = this.streets.randomNear(cx, cz, 160, this.rnd, 40) || seg;
      if (!this.street.bus.has(seg.id)) type = 0;
    } else if (TYPES[type][2] && seg.w < 14) type = 0; // box trucks keep to the avenues and wide streets
    if (this.cars.filter((c) => c.type === type).length >= 22) return;
    const fwd = seg.dir === 1 ? true : seg.dir === 2 ? false : this.rnd() < 0.5;
    const set = BODY[TYPES[type][0]] || CAR_INKS;
    const col = new THREE.Color(set[Math.floor(this.rnd() * set.length)]);
    const speed = 7 + this.rnd() * 6;
    this.cars.push({
      seg,
      fwd,
      s: this.rnd() * seg.len,
      speed,
      v: speed,
      type,
      lane: this.rnd(),
      x: 0,
      z: 0,
      yaw: 0,
      y: 0,
      col,
      bus: TYPES[type][0] === 'bus',
      pull: 0,
      dwell: 0,
    });
  }

  /** A bus: it slows for the next stop on its side of the street, pulls in to the kerb, waits, and goes on. */
  _busStep(c, dt) {
    const stops = this.street ? this._stopsOn(c.seg) : null;
    if (c.dwell > 0) {
      c.dwell -= dt;
      c.pull = Math.min(1, c.pull + dt / 1.2);
      if (c.dwell <= 0) c.done = c.target;
      c.v = 0;
      return;
    }
    let next = null;
    if (stops)
      for (const st of stops) {
        if (st === c.done) continue;
        const along = c.fwd ? st.s : c.seg.len - st.s,
          right = c.fwd ? st.side > 0 : st.side < 0;
        if (!right && c.seg.dir === 3) continue; // on a two-way street, only the stops on its own side
        if (along > c.s - 0.5 && (!next || along < next.along)) next = { st, along, side: right ? 1 : -1 };
      }
    let want = c.speed;
    if (next) {
      const gap = next.along - c.s;
      want = Math.min(want, Math.max(1.2, gap * 0.45));
      c.pullSide = next.side;
      c.pull = Math.max(c.pull, Math.min(1, 1 - gap / 30));
      if (gap < 0.8) {
        c.dwell = 6 + this.rnd() * 6;
        c.target = next.st;
      }
    } else c.pull = Math.max(0, c.pull - dt / 2);
    c.v += Math.max(-4 * dt, Math.min(2 * dt, want - c.v));
    c.s += c.v * dt;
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
    const busNet = c.bus && this.street ? this.street.bus : null;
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
      // a bus keeps to its route: the streets with bus stops
      opts.push({ o, fwd, w: (dot > 0.8 ? 4 : 1) * (busNet ? (busNet.has(o.seg.id) ? 8 : 0.1) : 1) });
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
    c.done = null;
    return true;
  }

  /** Writes a car (placed in _p and _q) into a slot of its type's mesh. */
  _put(c, idx) {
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

  /** `on`: the courier is down in the street, so cars wait behind them; `cam`: the camera, which no car is drawn across. */
  update(dt, px, pz, on = false, cam = null) {
    if (!this.meshes.length) return;
    const low = on && cam && cam.y < 5;
    if (!this.enabled) {
      for (const m of this.meshes) {
        m.count = 0;
        m.visible = false;
      }
      for (const m of this.outlines) {
        m.count = 0;
        m.visible = false;
      }
      this.parked.hide();
      this._shown = false;
      return;
    }
    if (dt === 0 && this._shown) return; // nothing moves while paused: keep last frame's buffers
    this._shown = true;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.25;
      this.cars = this.cars.filter((c) => Math.hypot(c.x - px, c.z - pz) < 430 || c.x === 0);
      // busier blocks, busier streets
      if (this.street) {
        let a = 0;
        for (let k = 0; k < 8; k++) a += this.street.activityAt(px + Math.cos(k * 0.785) * 150, pz + Math.sin(k * 0.785) * 150);
        const t = Math.min(1, Math.max(0, (a / 8 - 0.1) / 0.45));
        this.max = Math.round(28 + 34 * t * t * (3 - 2 * t));
      }
      for (let i = 0; i < 4 && this.cars.length < this.max; i++) this._spawn(px, pz, this.cars.length < this.max * 0.5 ? 40 : 170);
    }
    const counts = this.meshes.map(() => 0);
    this.parked.begin();
    for (let k = this.cars.length - 1; k >= 0; k--) {
      const c = this.cars[k];
      // a driver with somebody standing in the lane ahead stops short of them
      let go = 1;
      if (on && c.dx !== undefined) {
        const rx = px - c.x,
          rz = pz - c.z,
          ahead = rx * c.dx + rz * c.dz;
        if (ahead > 0 && ahead < 18 && Math.abs(rx * c.dz - rz * c.dx) < 2) go = Math.min(1, Math.max(0, (ahead - 11) / 7));
      }
      if (c.bus) this._busStep(c, dt * go);
      else c.s += c.speed * dt * go;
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
      let off =
        c.seg.dir === 3
          ? Math.min(half * 0.5, 3.2, Math.max(1.2, half - 3.3))
          : (c.lane - 0.5) * Math.max(0, half * 2 - 7 - (c.seg.bike ? 1.7 : 0)) + (c.seg.bike ? 0.85 : 0); // clear of a bicycle lane on the left
      // a bus pulling in at a stop eases over to the kerb
      if (c.pull > 0) off += (c.pullSide * Math.max(0, half - 1.7) - off) * c.pull * c.pull * (3 - 2 * c.pull);
      const x = ax + (bx - ax) * t - dz * off,
        z = az + (bz - az) * t + dx * off;
      c.x = x;
      c.z = z;
      c.dx = dx;
      c.dz = dz;
      if (low && across(x, z, cam, px, pz)) continue;
      const yaw = Math.atan2(dx, dz);
      _q.setFromAxisAngle(UP, yaw);
      _p.set(x, 0.02, z);
      if (Math.hypot(x - px, z - pz) > PLAIN && this.parked.plain(c, _q, _p)) continue;
      if (counts[c.type] < PER_TYPE) this._put(c, counts[c.type]++);
    }
    // the parked cars close by take the slots after them
    this.parked.finish();
    this.parked.update(px, pz);
    for (const c of this.parked.near) {
      if (counts[c.type] >= PER_TYPE || (low && across(c.x, c.z, cam, px, pz))) continue;
      _q.setFromAxisAngle(UP, c.yaw);
      _p.set(c.x, 0.02, c.z);
      this._put(c, counts[c.type]++);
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
