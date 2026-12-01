// Street life: pedestrians on the pavements and hot-dog carts on the corners.
// Pedestrians are one instanced mesh; their walk cycle (legs and arms) is done
// in the vertex shader, so a hundred of them cost one draw call.
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';
import { mulberry32 } from '../core/util.js';
import { outlineMaterial, outlineUniforms, INK } from '../core/toon.js';

const MAX = 150;
const SHIRTS = ['#e8452c', '#f5b83d', '#39c9bd', '#f6ead0', '#7fdca4', '#3a4470', '#f08a3c', '#9aa3b5'];

function box(w, h, d, x, y, z, part, pivotY, tone) {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = part; a[i * 3 + 1] = pivotY; a[i * 3 + 2] = tone; }
  g.setAttribute('aPart', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}
function merge(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), part = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); part.set(g.attributes.aPart.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('aPart', new THREE.BufferAttribute(part, 3));
  return out;
}

export class Crowd {
  constructor(scene, world) {
    this.world = world; this.streets = world.streets; this.rnd = mulberry32(90210);
    this.people = []; this.max = 110; this.t = 0; this.enabled = false;
    // a blocky figure, 1.75 m tall.  aPart = (limb id, pivot height, tone): 0 body, 1/2 legs, 3/4 arms
    const geo = merge([
      box(0.42, 0.62, 0.24, 0, 1.19, 0, 0, 0, 1), box(0.26, 0.27, 0.26, 0, 1.63, 0, 0, 0, 2),
      box(0.17, 0.86, 0.2, -0.11, 0.45, 0, 1, 0.88, 0), box(0.17, 0.86, 0.2, 0.11, 0.45, 0, 2, 0.88, 0),
      box(0.12, 0.6, 0.14, -0.28, 1.18, 0, 3, 1.46, 1), box(0.12, 0.6, 0.14, 0.28, 1.18, 0, 4, 1.46, 1),
      box(0.62, 0.01, 0.44, 0.05, 0.012, 0.08, 0, 0, 3),               // a printed shadow at the feet
    ]);
    const walkVert = (outline) => `attribute vec3 aPart; attribute vec4 aWalk;      // aWalk: phase, stride speed, hop, unused
        uniform float uW, uAspect;
        varying vec3 vN; varying float vDepth; varying float vTone; varying vec3 vShirt;
        uniform float uTime;
        void main(){
          vec3 p = position; float part = aPart.x;
          // swing the limbs about their pivots; left and right are half a cycle apart
          float sw = sin(uTime * aWalk.y + aWalk.x + (part == 2.0 || part == 3.0 ? 3.14159 : 0.0)) * (part > 0.5 ? .62 : 0.0) * step(.05, aWalk.y);
          float dy = p.y - aPart.y; float c = cos(sw), s = sin(sw);
          if (part > 0.5) { p.y = aPart.y + dy * c - p.z * s; p.z = dy * s + p.z * c; }
          p.y += abs(sin(uTime * aWalk.y + aWalk.x)) * .04 + aWalk.z;
          if (aPart.z > 2.5) p.y = position.y;
          vec3 n = normal;
          #ifdef USE_INSTANCING
          vec4 wp = instanceMatrix * vec4(p, 1.0); n = mat3(instanceMatrix) * n;
          #else
          vec4 wp = vec4(p, 1.0);
          #endif
          #ifdef USE_INSTANCING_COLOR
          vShirt = instanceColor;
          #else
          vShirt = vec3(.9, .3, .2);
          #endif
          vN = normalize(n); vTone = aPart.z;
          vec4 mv = viewMatrix * modelMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
          ${outline ? `if (aPart.z > 2.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          vec2 sn = normalize((viewMatrix * modelMatrix * vec4(n, 0.0)).xy + vec2(1e-5));
          gl_Position.xy += sn * vec2(uW / uAspect, uW) * clamp(14.0 / max(gl_Position.w, .1), .45, 1.4) * .8 * gl_Position.w;` : ''} }`;
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...world.env.uniforms, ...outlineUniforms },
      vertexShader: walkVert(false),
      fragmentShader: `precision highp float; varying vec3 vN; varying float vDepth; varying float vTone; varying vec3 vShirt;
        ${INK_GLSL}
        void main(){
          float lit = step(.1, dot(normalize(vN), uSunDir));
          vec3 c = vTone < .5 ? uDeep : vTone < 1.5 ? vShirt : mix(uLit, uLow, .5);       // trousers, shirt, head
          c *= mix(.72, 1.0, lit);
          if (vTone > 2.5) c = mix(uWalk, uDeep, .4);
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.walk = new Float32Array(MAX * 4);
    geo.setAttribute('aWalk', new THREE.InstancedBufferAttribute(this.walk, 4));
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.count = 0; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    // ink outline: the same walk cycle, pushed out in screen space and drawn back-facing
    const olMat = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { ...world.env.uniforms, ...outlineUniforms, uInk: { value: new THREE.Color(INK.ink) } }, vertexShader: walkVert(true),
      fragmentShader: `precision highp float; uniform vec3 uInk; varying vec3 vN; varying float vDepth; varying float vTone; varying vec3 vShirt; void main(){ gl_FragColor = vec4(uInk, 1.0);
        #include <colorspace_fragment>
      }` });
    this.outline = new THREE.InstancedMesh(geo, olMat, MAX);
    this.outline.instanceMatrix = this.mesh.instanceMatrix; this.outline.count = 0; this.outline.frustumCulled = false;
    scene.add(this.outline);
    const col = new THREE.Color();
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, col.set(SHIRTS[i % SHIRTS.length]));
    this.mesh.instanceColor.needsUpdate = true;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1); this._up = new THREE.Vector3(0, 1, 0);
  }

  _spawn(px, pz, minD) {
    const a = this.rnd() * Math.PI * 2, d = minD + this.rnd() * (150 - minD);
    const seg = this.streets.randomNear(px + Math.cos(a) * d, pz + Math.sin(a) * d, 60, this.rnd, 30);
    if (!seg) return;
    this.people.push({ seg, fwd: this.rnd() < 0.5, s: this.rnd() * seg.len, side: this.rnd() < 0.5 ? 1 : -1, speed: 1.2 + this.rnd() * 0.7, off: 1.6 + this.rnd() * 1.6,
      phase: this.rnd() * 6.28, x: 0, z: 0, yaw: 0, hop: 0, look: 0, slot: -1, scale: 0.92 + this.rnd() * 0.16 });
  }

  /** Someone to stand still and wait for the hero (street requests).  Returns a handle with x/z. */
  place(x, z, yaw = 0) {
    const p = { fixed: true, x, z, yaw, speed: 0, phase: 0, hop: 0, look: 0, scale: 1.05, wave: true };
    this.people.push(p);
    return p;
  }
  remove(p) { const i = this.people.indexOf(p); if (i >= 0) this.people.splice(i, 1); }

  update(dt, px, py, pz, heroSpeed) {
    if (!this.enabled) { this.mesh.count = 0; this.outline.count = 0; return; }
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.3;
      this.people = this.people.filter((c) => c.fixed || c.x === 0 || Math.hypot(c.x - px, c.z - pz) < 190);
      // arriving somewhere new (start of play, fast travel) fills the pavements at once; after that people drift in at the edges
      const thin = this.people.length < this.max * 0.5;
      for (let i = 0; i < (thin ? 48 : 6) && this.people.length < this.max; i++) this._spawn(px, pz, thin ? 12 : 70);
    }
    let n = 0;
    const W = this.walk;
    for (let k = this.people.length - 1; k >= 0 && n < MAX; k--) {
      const c = this.people[k];
      if (!c.fixed) {
        c.s += c.speed * dt;
        if (c.s >= c.seg.len) {
          // carry on along a connected street, or turn back
          const p = c.seg.pts, m = p.length, ex = c.fwd ? p[m - 2] : p[0], ez = c.fwd ? p[m - 1] : p[1];
          const opts = this.streets.nodeAt(ex, ez).filter((o) => o.seg !== c.seg && o.seg.type === 1 && o.seg.atGrade);
          if (opts.length) { const o = opts[Math.floor(this.rnd() * opts.length)]; c.seg = o.seg; c.fwd = o.end === 0; c.s = 0; } else { c.fwd = !c.fwd; c.s = 0; }
        }
        const p = c.seg.pts, cnt = p.length / 2;
        let rem = c.fwd ? c.s : c.seg.len - c.s, ax = p[0], az = p[1], bx = p[2], bz = p[3], L = 1;
        for (let i = 0; i < cnt - 1; i++) { ax = p[i * 2]; az = p[i * 2 + 1]; bx = p[i * 2 + 2]; bz = p[i * 2 + 3]; L = Math.hypot(bx - ax, bz - az) || 1e-3; if (rem <= L || i === cnt - 2) break; rem -= L; }
        const t = Math.min(1, Math.max(0, rem / L));
        let dx = (bx - ax) / L, dz = (bz - az) / L;
        const off = (c.seg.w / 2 + c.off) * c.side;
        c.x = ax + (bx - ax) * t - dz * off; c.z = az + (bz - az) * t + dx * off;
        if (!c.fwd) { dx = -dx; dz = -dz; }
        c.yaw = Math.atan2(dx, dz);
      }
      // people notice a hero dropping in next to them: a little jump, then they turn to look
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d < 7 && py < 4 && c.look <= 0 && (heroSpeed > 6 || c.fixed)) { c.look = 2.2; c.hop = 0.35; }
      if (c.look > 0) { c.look -= dt; c.yaw = Math.atan2(px - c.x, pz - c.z); }
      if (c.hop > 0) c.hop -= dt;
      const hopY = c.hop > 0 ? Math.sin((c.hop / 0.35) * Math.PI) * 0.45 : 0;
      this._q.setFromAxisAngle(this._up, c.yaw); this._p.set(c.x, 0.02, c.z); this._s.setScalar(c.scale);
      this.mesh.setMatrixAt(n, this._m.compose(this._p, this._q, this._s));
      const walking = c.fixed || c.look > 0 ? (c.wave ? 0.0 : 0.0) : c.speed * 4.6;
      W[n * 4] = c.phase; W[n * 4 + 1] = walking; W[n * 4 + 2] = hopY; W[n * 4 + 3] = 0;
      n++;
    }
    this.mesh.count = n; this.outline.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.geometry.attributes.aWalk.needsUpdate = true;
  }
}

/** Hot-dog carts: one merged prop, instanced at fixed street corners across the island. */
export function buildCarts(scene, world, spots) {
  const parts = [
    box(1.7, 0.9, 0.95, 0, 0.85, 0, 0, 0, 1), box(1.9, 0.08, 1.15, 0, 1.34, 0, 0, 0, 0),
    box(0.07, 1.5, 0.07, 0.6, 2.1, 0, 0, 0, 0), box(2.3, 0.1, 2.3, 0.6, 2.9, 0, 0, 0, 2), box(1.5, 0.16, 1.5, 0.6, 3.02, 0, 0, 0, 1),
    box(0.5, 0.5, 0.1, -0.6, 0.3, 0.5, 0, 0, 0), box(0.5, 0.5, 0.1, -0.6, 0.3, -0.5, 0, 0, 0),
  ];
  const geo = merge(parts);
  const mat = new THREE.ShaderMaterial({
    // the same spot inks as everything else (THREE.Color converts the sRGB swatches to the linear values the shader works in)
    uniforms: { ...world.env.uniforms, uRed: { value: new THREE.Color(INK.red) }, uGold: { value: new THREE.Color(INK.gold) } },
    vertexShader: `attribute vec3 aPart; varying vec3 vN; varying float vDepth; varying float vTone;
      void main(){ vec4 wp = instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(instanceMatrix) * normal); vTone = aPart.z;
        vec4 mv = viewMatrix * modelMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `precision highp float; uniform vec3 uRed, uGold; varying vec3 vN; varying float vDepth; varying float vTone;
      ${INK_GLSL}
      void main(){ float lit = step(.1, dot(normalize(vN), uSunDir));
        vec3 c = vTone < .5 ? uDeep : vTone < 1.5 ? uRed : uGold;      // frame, vermilion body, gold umbrella
        c *= mix(.74, 1.0, lit);
        gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
  spots.forEach((c, i) => { q.setFromAxisAngle(up, c.yaw); mesh.setMatrixAt(i, m.compose(v.set(c.x, 0.02, c.z), q, s)); });
  mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
  scene.add(mesh);
  const ol = new THREE.InstancedMesh(geo, outlineMaterial(INK.ink), spots.length);
  ol.instanceMatrix = mesh.instanceMatrix; ol.boundingSphere = mesh.boundingSphere;
  scene.add(ol);
  return mesh;
}
