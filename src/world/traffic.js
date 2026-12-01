// Ambient traffic on the real street grid: instanced Kenney Car Kit models
// (CC0) that follow street centrelines and respect one-way directions.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';
import { outlineMaterial, INK } from '../core/toon.js';
import { INK_GLSL } from './sky.js';

const TYPES = [['taxi', 4.7, 5], ['sedan', 4.6, 2], ['suv', 4.8, 2], ['van', 5.2, 1], ['police', 4.8, 0.5], ['truck', 6.2, 0.7], ['delivery', 6.0, 0.8]];
const PER_TYPE = 22;
// body inks: cabs are always the gold spot ink, police cars paper, everything else from a small poster set
const BODY = { taxi: [INK.gold], police: [INK.paper], van: [INK.paper, '#9aa3b5'], delivery: [INK.paper, INK.orange], truck: ['#9aa3b5', INK.paper] };
const CAR_INKS = [INK.red, INK.teal, INK.paper, '#3a4470', INK.orange, '#9aa3b5', '#2f3a5e'];

/** Sorts each vertex of a Kenney car into a role by the swatch its UV lands on: 0 tyre, 1 glass, 2 white, 3 trim, 4 paint. */
function carRoles(geo, img) {
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, img.width, img.height).data, uv = geo.attributes.uv, n = uv.count, role = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = Math.min(img.width - 1, Math.max(0, Math.floor(uv.getX(i) * img.width))), y = Math.min(img.height - 1, Math.max(0, Math.floor(uv.getY(i) * img.height)));
    const o = (y * img.width + x) * 4, r = px[o], g = px[o + 1], b = px[o + 2];
    const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255, sat = Math.max(r, g, b) - Math.min(r, g, b);
    role[i] = lum < 0.2 ? 0 : b > r + 25 && b > g + 10 ? 1 : lum > 0.88 && sat < 30 ? 2 : sat < 25 ? 3 : 4;
  }
  geo.setAttribute('aRole', new THREE.BufferAttribute(role, 1));
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);

export class Traffic {
  constructor(scene, world) {
    this.scene = scene; this.streets = world.streets; this.world = world;
    this.cars = []; this.meshes = []; this.rnd = mulberry32(4242);
    this.max = 62; this.t = 0; this.enabled = true;
    this.group = new THREE.Group(); this.group.name = 'traffic';
    scene.add(this.group);
  }

  async load() {
    const loader = new GLTFLoader();
    const all = await Promise.all(TYPES.map(([n]) => loader.loadAsync('assets/models/car-' + n + '.glb').catch(() => null)));
    this.weights = [];
    this.outlines = [];
    const material = new THREE.ShaderMaterial({
      uniforms: { ...this.world.env.uniforms, uInk: { value: new THREE.Color(INK.ink) }, uPaper: { value: new THREE.Color(INK.paper) } },
      vertexShader: `attribute float aRole; varying vec3 vN; varying float vDepth; varying float vRole; varying vec3 vBody;
        void main(){ vec4 wp = instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(instanceMatrix) * normal); vRole = aRole;
          #ifdef USE_INSTANCING_COLOR
          vBody = instanceColor;
          #else
          vBody = vec3(.9, .3, .2);
          #endif
          vec4 mv = viewMatrix * modelMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `precision highp float; uniform vec3 uInk, uPaper; varying vec3 vN; varying float vDepth; varying float vRole; varying vec3 vBody;
        ${INK_GLSL}
        void main(){
          vec3 n = normalize(vN); float l = dot(n, uSunDir);
          float shade = l > .4 ? 1.0 : l > -.1 ? .84 : .66;
          vec3 body = mix(vBody, uShade, uNight * .45);
          if (vRole > 4.5) { gl_FragColor = vec4(printGrain(mix(mix(uStreet, uDeep, .55), uHaze, hazeAmount(vDepth) * .94)), 1.0);
            #include <colorspace_fragment>
            return; }
          vec3 c = vRole < .5 ? uInk : vRole < 1.5 ? mix(mix(uZen, uDeep, .45), uLow, step(.6, n.y) * .25) : vRole < 2.5 ? uPaper : vRole < 3.5 ? mix(uInk, body, .25) : body;
          c *= vRole < .5 ? 1.0 : shade;
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const outline = outlineMaterial(INK.ink);
    outline.uniforms.uScale.value = 0.8;
    all.forEach((gltf, i) => {
      if (!gltf) return;
      const geos = [];
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        geos.push(g.index ? g.toNonIndexed() : g);
        if (!this.atlas && o.material.map) this.atlas = o.material.map.image;
      });
      const geo = mergeGeometries(geos);
      if (this.atlas) carRoles(geo, this.atlas);
      geo.computeBoundingBox();
      const b = geo.boundingBox, len = Math.max(b.max.z - b.min.z, b.max.x - b.min.x), s = TYPES[i][1] / len;
      // normalise: length along +z, wheels on y = 0
      if (b.max.x - b.min.x > b.max.z - b.min.z) geo.rotateY(Math.PI / 2);
      geo.scale(s, s, s);
      geo.computeBoundingBox();
      geo.translate(0, -geo.boundingBox.min.y, 0);
      // a printed shadow under the car, drawn in the same pass (role 5); the outline uses the car alone
      geo.computeBoundingBox();
      const bb = geo.boundingBox, sw = (bb.max.x - bb.min.x) * 0.56, sl = (bb.max.z - bb.min.z) * 0.54, sz0 = (bb.max.z + bb.min.z) / 2;
      const shadowQ = new THREE.BufferGeometry();
      shadowQ.setAttribute('position', new THREE.Float32BufferAttribute([-sw, 0.03, sz0 - sl, sw, 0.03, sz0 - sl, sw, 0.03, sz0 + sl, -sw, 0.03, sz0 - sl, sw, 0.03, sz0 + sl, -sw, 0.03, sz0 + sl], 3));
      shadowQ.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(18).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
      shadowQ.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
      shadowQ.setAttribute('aRole', new THREE.Float32BufferAttribute(new Array(6).fill(5), 1));
      const carGeo = geo;
      const full = mergeGeometries([shadowQ, geo]);
      const mesh = new THREE.InstancedMesh(full, material, PER_TYPE);
      mesh.count = 0; mesh.frustumCulled = false;
      mesh.setColorAt(0, new THREE.Color());
      this.group.add(mesh);
      const ol = new THREE.InstancedMesh(carGeo, outline, PER_TYPE);
      ol.instanceMatrix = mesh.instanceMatrix; ol.count = 0; ol.frustumCulled = false;
      this.group.add(ol);
      this.outlines.push(ol);
      this.meshes.push(mesh);
      this.weights.push(TYPES[i][2]);
    });
    this.wTotal = this.weights.reduce((a, b) => a + b, 0);
  }

  _spawn(px, pz, minD) {
    // two candidate streets, and the wider one gets the car: traffic gathers on the avenues, where you can see it
    let seg = null;
    for (let k = 0; k < 2; k++) {
      const a = this.rnd() * Math.PI * 2, d = minD + this.rnd() * (270 - minD);
      const sg = this.streets.randomNear(px + Math.cos(a) * d, pz + Math.sin(a) * d, 90, this.rnd, 40);
      if (sg && (!seg || sg.w > seg.w)) seg = sg;
    }
    if (!seg) return;
    let r = this.rnd() * this.wTotal, type = 0;
    while (type < this.weights.length - 1 && (r -= this.weights[type]) > 0) type++;
    if (this.cars.filter((c) => c.type === type).length >= PER_TYPE) return;
    const fwd = seg.dir === 1 ? true : seg.dir === 2 ? false : this.rnd() < 0.5;
    const set = BODY[TYPES[type][0]] || CAR_INKS;
    const col = new THREE.Color(set[Math.floor(this.rnd() * set.length)]);
    this.cars.push({ seg, fwd, s: this.rnd() * seg.len, speed: 7 + this.rnd() * 6, type, lane: this.rnd(), x: 0, z: 0, yaw: 0, y: 0, col });
  }

  /**
   * The bridge nearest the hero carries traffic too: a dozen cars each way along its deck.  They join and leave
   * far from the hero (a car is a speck there), never at the foot of the ramp in front of them.
   */
  _deck(px, pz) {
    const br = this.world.bridges; if (!br) return;
    let best = null, bd = 1000;
    for (const b of br.list) {
      if (b.len === undefined) { b.len = Math.hypot(b.x1 - b.x0, b.z1 - b.z0); b.ux = (b.x1 - b.x0) / b.len; b.uz = (b.z1 - b.z0) / b.len; }
      const t = Math.max(0, Math.min(b.len, (px - b.x0) * b.ux + (pz - b.z0) * b.uz)), d = Math.hypot(b.x0 + b.ux * t - px, b.z0 + b.uz * t - pz);
      if (d < bd) { bd = d; best = b; }
    }
    let n = 0;
    this.cars = this.cars.filter((c) => { if (!c.deck) return true; if (c.deck !== best) return false; n++; return true; });
    if (!best || n >= 14) return;
    for (let k = 0; k < 3; k++) {
      const s = 8 + this.rnd() * (best.len - 16), x = best.x0 + best.ux * s, z = best.z0 + best.uz * s;
      if (Math.hypot(x - px, z - pz) < 230) continue;
      let r = this.rnd() * this.wTotal, type = 0;
      while (type < this.weights.length - 1 && (r -= this.weights[type]) > 0) type++;
      if (this.cars.filter((c) => c.type === type).length >= PER_TYPE) continue;
      const set = BODY[TYPES[type][0]] || CAR_INKS;
      this.cars.push({ deck: best, dirn: this.rnd() < 0.5 ? 1 : -1, s, speed: 10 + this.rnd() * 6, type, lane: this.rnd(), x, z, yaw: 0, y: 0, col: new THREE.Color(set[Math.floor(this.rnd() * set.length)]) });
      break;
    }
  }

  _advance(c) {
    // at the end of a segment pick a legal continuation
    const p = c.seg.pts, n = p.length;
    const ex = c.fwd ? p[n - 2] : p[0], ez = c.fwd ? p[n - 1] : p[1];
    const hx = c.fwd ? p[n - 2] - p[n - 4] : p[0] - p[2], hz = c.fwd ? p[n - 1] - p[n - 3] : p[1] - p[3];
    const hl = Math.hypot(hx, hz) || 1;
    const opts = [];
    for (const o of this.streets.nodeAt(ex, ez)) {
      if (o.seg === c.seg || o.seg.type !== 1 || !o.seg.atGrade || o.seg.dir === 0) continue;
      const fwd = o.end === 0;
      if ((o.seg.dir === 1 && !fwd) || (o.seg.dir === 2 && fwd)) continue;
      const q = o.seg.pts, m = q.length;
      const ox = fwd ? q[2] - q[0] : q[m - 4] - q[m - 2], oz = fwd ? q[3] - q[1] : q[m - 3] - q[m - 1];
      const dot = (ox * hx + oz * hz) / ((Math.hypot(ox, oz) || 1) * hl);
      if (dot < -0.3) continue;
      opts.push({ o, fwd, w: dot > 0.8 ? 4 : 1 });
    }
    if (!opts.length) {
      // nowhere legal to go: on a two-way street the car turns round; on a one-way it is gone
      if (c.seg.dir === 3) { c.fwd = !c.fwd; c.s = 0; return true; }
      return false;
    }
    let tot = 0; for (const k of opts) tot += k.w;
    let r = this.rnd() * tot, i = 0;
    while (i < opts.length - 1 && (r -= opts[i].w) > 0) i++;
    c.seg = opts[i].o.seg; c.fwd = opts[i].fwd; c.s = 0;
    return true;
  }

  update(dt, px, pz) {
    if (!this.meshes.length) return;
    if (!this.enabled) { for (const m of this.meshes) { m.count = 0; m.visible = false; } for (const m of this.outlines) { m.count = 0; m.visible = false; } this._shown = false; return; }
    if (dt === 0 && this._shown) return;      // nothing moves while paused: keep last frame's buffers
    this._shown = true;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.25;
      this.cars = this.cars.filter((c) => Math.hypot(c.x - px, c.z - pz) < 430 || c.x === 0);
      for (let i = 0; i < 8 && this.cars.length < this.max; i++) this._spawn(px, pz, this.cars.length < this.max * 0.5 ? 40 : 170);
      this._deck(px, pz);
    }
    const counts = this.meshes.map(() => 0);
    for (let k = this.cars.length - 1; k >= 0; k--) {
      const c = this.cars[k];
      if (c.deck) {
        // on a bridge: straight along the deck at whatever height the roadway is, keeping right
        const b = c.deck;
        c.s += c.speed * dt * c.dirn;
        if (c.s < 6 || c.s > b.len - 6) { this.cars.splice(k, 1); continue; }
        const off = -c.dirn * (2.4 + c.lane * (b.w / 2 - 6.5));
        c.x = b.x0 + b.ux * c.s - b.uz * off; c.z = b.z0 + b.uz * c.s + b.ux * off;
        c.y = this.world.city.heightAt(c.x, c.z); c.yaw = Math.atan2(b.ux * c.dirn, b.uz * c.dirn);
        c.near = Math.hypot(c.x - px, c.z - pz) < 95;
        continue;
      }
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
      c.x = x; c.z = z; c.yaw = Math.atan2(dx, dz);
      c.near = Math.hypot(x - px, z - pz) < 95;
    }
    // near cars take the first slots of each type, so the ink outline (a second copy of the car) is drawn only for them
    const near = this.meshes.map(() => 0);
    for (let pass = 0; pass < 2; pass++) for (const c of this.cars) {
      if (c.near !== (pass === 0)) continue;
      const x = c.x, z = c.z, yaw = c.yaw;
      const idx = counts[c.type]++;
      if (idx >= PER_TYPE) { counts[c.type]--; continue; }
      if (pass === 0) near[c.type]++;
      _q.setFromAxisAngle(UP, yaw); _p.set(x, (c.y || 0) + 0.02, z);
      const mesh = this.meshes[c.type];
      mesh.setMatrixAt(idx, _m.compose(_p, _q, _s));
      // colours only need uploading when a different car takes the slot
      const who = (mesh.userData.who ||= []);
      if (who[idx] !== c) { who[idx] = c; mesh.setColorAt(idx, c.col); mesh.userData.colorDirty = true; }
    }
    this.meshes.forEach((m, i) => {
      const n = counts[i], ol = this.outlines[i];
      m.count = n; ol.count = near[i]; m.visible = n > 0; ol.visible = near[i] > 0;
      if (!n) return;
      // upload only the slots in use, not the whole capacity
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor && m.userData.colorDirty) { m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, n * 3); m.instanceColor.needsUpdate = true; m.userData.colorDirty = false; }
    });
  }
}
