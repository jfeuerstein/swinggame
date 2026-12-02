// Street life: pedestrians on the pavements and hot-dog carts on the corners.
// Pedestrians are rounded low-poly figures in four builds (casual, long coat, skirt or dress, backpacker),
// one instanced mesh per build; their walk cycle (legs and arms) runs in the vertex shader and each
// person's shirt, trousers, skin and hair come from small palettes, so a hundred and thirty people cost
// eight draw calls.  People never pop: they arrive out of view or far away, and dissolve in and out
// through the print's halftone screen.
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';
import { mulberry32 } from '../core/util.js';
import { outlineMaterial, outlineUniforms, INK } from '../core/toon.js';

const PER = 64;                    // instances per build
const SHIRTS = ['#e8452c', '#f5b83d', '#39c9bd', '#f6ead0', '#7fdca4', '#3a4470', '#f08a3c', '#9aa3b5', '#c94f7c', '#6c8a3a', '#2e6f9e', '#e6d3a3'];
const PANTS = ['#2b3150', '#1f2a3c', '#5a4636', '#3d5a80', '#7b6a58', '#2a2a2e', '#8a8f99', '#b55a3c'];
const SKINS = ['#f2d3b5', '#e0b08a', '#c68b5e', '#a36a43', '#7a4a2c', '#5a3520'];
const HAIR = ['#1b1612', '#3b2618', '#6b4226', '#b07a3c', '#d9c08a', '#9a9a9a'];

// box() is still used by the hot-dog cart below
function box(w, h, d, x, y, z, part, pivotY, tone) {
  return tag(new THREE.BoxGeometry(w, h, d).translate(x, y, z), part, pivotY, tone);
}
function tag(g, part, pivotY, tone) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = part; a[i * 3 + 1] = pivotY; a[i * 3 + 2] = tone; }
  g.setAttribute('aPart', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}
function merge(list) {
  let n = 0, ni = 0; for (const g of list) { n += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), part = new Float32Array(n * 3), idx = new Uint16Array(ni);
  let o = 0, k = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); part.set(g.attributes.aPart.array, o * 3);
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[k++] = g.index.array[i] + o;
    else for (let i = 0; i < g.attributes.position.count; i++) idx[k++] = i + o;
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('aPart', new THREE.BufferAttribute(part, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
// tones: 0 trousers, 1 shirt, 2 skin, 3 ground shadow, 4 hair, 5 shoes, 6 bag
// LO is set while the far-away versions of the builds are made: the same figures in a third of the triangles
let LO = false;
const cap = (r, len, x, y, z, part, pivot, tone, sx = 1, sz = 1) => tag(new THREE.CapsuleGeometry(r, len, LO ? 1 : 2, LO ? 5 : 8).scale(sx, 1, sz).translate(x, y, z), part, pivot, tone);
const cyl = (rt, rb, h, x, y, z, part, pivot, tone, sz = 1) => tag(new THREE.CylinderGeometry(rt, rb, h, LO ? 5 : 8, 1, LO).scale(1, 1, sz).translate(x, y, z), part, pivot, tone);
const ball = (r, x, y, z, tone, sy = 1, part = 0, pivot = 0, seg = 8, rings = 6) => tag(new THREE.SphereGeometry(r, LO ? 5 : seg, LO ? 3 : rings).scale(1, sy, 1).translate(x, y, z), part, pivot, tone);
const shadow = () => tag(new THREE.CircleGeometry(0.36, 9).rotateX(-Math.PI / 2).translate(0.04, 0.012, 0.05), 0, 0, 3);

/** The four builds, about 1.75 m tall.  aPart = (limb id, pivot height, tone): 0 body, 1/2 legs, 3/4 arms. */
function builds(lo = false) {
  LO = lo;
  // legs a little long, shoulders narrow, head a little large: figures drawn for a poster, not mannequins
  const legs = (r = 0.07, tone = 0) => [cap(r, 0.72, -0.085, 0.5, 0, 1, 0.92, tone), cap(r, 0.72, 0.085, 0.5, 0, 2, 0.92, tone),
    box(0.1, 0.085, 0.25, -0.085, 0.045, 0.045, 1, 0.92, 5), box(0.1, 0.085, 0.25, 0.085, 0.045, 0.045, 2, 0.92, 5)];
  const arms = (tone = 1) => [cap(0.048, 0.5, -0.215, 1.14, 0, 3, 1.42, tone), cap(0.048, 0.5, 0.215, 1.14, 0, 4, 1.42, tone),
    ball(0.052, -0.215, 0.83, 0, 2, 1, 3, 1.42, 6, 4), ball(0.052, 0.215, 0.83, 0, 2, 1, 4, 1.42, 6, 4)];
  const head = () => [cyl(0.045, 0.05, 0.12, 0, 1.5, 0, 0, 0, 2), ball(0.125, 0, 1.655, 0.005, 2, 1.1, 0, 0, 10, 8)];
  // the torso tapers from the shoulders to the waist and is half as deep as it is wide, shoulders rounded off to match
  const torso = (tone = 1) => [cyl(0.175, 0.135, 0.56, 0, 1.17, 0, 0, 0, tone, 0.6),
    tag(new THREE.SphereGeometry(0.175, LO ? 5 : 8, LO ? 3 : 5).scale(1, 0.42, 0.6).translate(0, 1.45, 0), 0, 0, tone), cyl(0.135, 0.13, 0.14, 0, 0.9, 0, 0, 0, 0, 0.68)];
  const hairShort = () => [ball(0.133, 0, 1.695, -0.014, 4, 0.9)];
  return [
    // casual: t-shirt and jeans
    merge([...legs(), ...arms(), ...torso(), ...head(), ...hairShort(), shadow()]),
    // long coat: a coat flaring to the knee over the trousers, a beanie
    merge([...legs(0.066), ...arms(1), ...torso(1), cyl(0.165, 0.23, 0.52, 0, 0.68, 0, 0, 0, 1, 0.66), ...head(), ball(0.138, 0, 1.7, -0.005, 4, 0.85), shadow()]),
    // skirt or dress: slimmer, longer hair in a bun
    merge([...legs(0.056, 2), ...arms(1), ...torso(1), cyl(0.135, 0.27, 0.44, 0, 0.71, 0, 0, 0, 0, 0.72),
      ...head(), ball(0.134, 0, 1.685, -0.02, 4, 1.0), ball(0.07, 0, 1.72, -0.14, 4), shadow()]),
    // backpacker: hoodie, backpack, cap
    merge([...legs(), ...arms(), ...torso(), tag(new THREE.BoxGeometry(0.27, 0.36, 0.15).translate(0, 1.19, -0.17), 0, 0, 6), ...head(),
      ball(0.132, 0, 1.7, -0.005, 0, 0.7), tag(new THREE.BoxGeometry(0.18, 0.02, 0.14).translate(0, 1.71, 0.14), 0, 0, 0), shadow()]),
  ];
}

export class Crowd {
  constructor(scene, world) {
    this.world = world; this.streets = world.streets; this.rnd = mulberry32(90210);
    this.people = []; this.max = 165; this.t = 0; this.enabled = false; this.camera = null;
    const vert = (outline) => /* glsl */ `attribute vec3 aPart; attribute vec4 aWalk; attribute vec3 aShirt; attribute vec3 aPants; attribute vec3 aSkin; attribute vec3 aHair;      // aWalk: phase, stride, hop, fade
        uniform float uW, uAspect;
        varying vec3 vN; varying float vDepth; varying float vTone; varying vec3 vCol; varying float vFade; varying float vSide;
        uniform float uTime; uniform vec3 uSunDir;
        void main(){
          vec3 p = position; float part = aPart.x;
          // Light and shade split the whole figure down one plane (through its axis, square to the sun), measured on the
          // rest pose: a swinging arm keeps its tone, and a shirt is one colour on the lit side and one on the other.
          vec2 sunL = (transpose(mat3(instanceMatrix)) * uSunDir).xz;
          vSide = dot(normalize(sunL + vec2(1e-4)), position.xz);
          // swing the limbs about their pivots; left and right are half a cycle apart
          float sw = sin(uTime * aWalk.y + aWalk.x + (part == 2.0 || part == 3.0 ? 3.14159 : 0.0)) * (part > 0.5 ? .55 : 0.0) * step(.05, aWalk.y);
          float dy = p.y - aPart.y; float c = cos(sw), s = sin(sw);
          if (part > 0.5) { p.y = aPart.y + dy * c - p.z * s; p.z = dy * s + p.z * c; }
          // a standing person breathes and shifts their weight
          float idle = (1.0 - step(.05, aWalk.y)) * sin(uTime * 1.3 + aWalk.x) * .012;
          p.x += idle * p.y;
          p.y += abs(sin(uTime * aWalk.y + aWalk.x)) * .035 * step(.05, aWalk.y) + aWalk.z;
          if (aPart.z > 2.5 && aPart.z < 3.5) p.y = position.y;
          vec3 shirt = aShirt, pants = aPants, skin = aSkin, hair = aHair;
          float t = aPart.z;
          vCol = t < .5 ? pants : t < 1.5 ? shirt : t < 2.5 ? skin : t < 3.5 ? vec3(0.0) : t < 4.5 ? hair : t < 5.5 ? pants * .45 : mix(shirt, pants, .6) * .8;
          vec3 n = normal;
          vec4 wp = instanceMatrix * vec4(p, 1.0); n = mat3(instanceMatrix) * n;
          vN = normalize(n); vTone = aPart.z; vFade = aWalk.w;
          vec4 mv = viewMatrix * modelMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
          if (vDepth > 150.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }        // specks this far off are not worth drawing
          ${outline ? `if (aPart.z > 2.5 && aPart.z < 3.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          vec2 sn = normalize((viewMatrix * modelMatrix * vec4(n, 0.0)).xy + vec2(1e-5));
          gl_Position.xy += sn * vec2(uW / uAspect, uW) * clamp(14.0 / max(gl_Position.w, .1), .45, 1.4) * .75 * gl_Position.w;` : ''} }`;
    // palettes in linear floats, written per person into the instance colour attributes
    const pal = (list) => list.map((h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; });
    this.pal = [pal(SHIRTS), pal(PANTS), pal(SKINS), pal(HAIR)];
    const uni = { ...world.env.uniforms, ...outlineUniforms };
    const mat = new THREE.ShaderMaterial({
      uniforms: uni, vertexShader: vert(false),
      fragmentShader: /* glsl */ `precision highp float; varying vec3 vN; varying float vDepth; varying float vTone; varying vec3 vCol; varying float vFade; varying float vSide;
        ${INK_GLSL}
        void main(){
          if (vFade < .99 && halftone(vFade) < .5) discard;           // arriving or leaving: dissolve through the halftone screen
          float lit = step(-.015, vSide);
          vec3 c = mix(vCol * mix(.7, 1.0, lit), lit > .5 ? uLit : uShade, .1 + .34 * uNight);
          if (vTone > 2.5 && vTone < 3.5) c = mix(uWalk, uDeep, .4);
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const olMat = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { ...uni, uInk: { value: new THREE.Color(INK.ink) } }, vertexShader: vert(true),
      fragmentShader: /* glsl */ `precision highp float; uniform vec3 uInk; varying float vFade; varying float vDepth;
        ${INK_GLSL}
        void main(){ if (vFade < .99 && halftone(vFade) < .5) discard; gl_FragColor = vec4(uInk, 1.0);
        #include <colorspace_fragment>
      }` });
    // Each build is drawn twice over: people near the camera in full, with an ink outline; everyone further off as a
    // lighter copy of the same figure without one (at that size the outline is a pixel and the facets are not seen).
    const group = (geo, outlined) => {
      const walk = new Float32Array(PER * 4), cols = [0, 1, 2, 3].map(() => new Float32Array(PER * 3));
      geo.setAttribute('aWalk', new THREE.InstancedBufferAttribute(walk, 4));
      ['aShirt', 'aPants', 'aSkin', 'aHair'].forEach((n, i) => geo.setAttribute(n, new THREE.InstancedBufferAttribute(cols[i], 3)));
      const mesh = new THREE.InstancedMesh(geo, mat, PER);
      mesh.count = 0; mesh.frustumCulled = false;
      scene.add(mesh);
      let outline = null;
      if (outlined) {
        outline = new THREE.InstancedMesh(geo, olMat, PER);
        outline.instanceMatrix = mesh.instanceMatrix; outline.count = 0; outline.frustumCulled = false;
        scene.add(outline);
      }
      return { mesh, outline, walk, cols, geo };
    };
    this.groups = builds().map((geo) => group(geo, true));
    this.farGroups = builds(true).map((geo) => group(geo, false));
    LO = false;
    this.mesh = this.groups[0].mesh;           // kept for older callers that reset .count
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1); this._up = new THREE.Vector3(0, 1, 0);
    this._fwd = new THREE.Vector3();
  }

  /** True when a point is on some street's asphalt (a divided avenue's other carriageway, say). */
  _onRoad(x, z) { const n = this.streets.nearest(x, z, 30); return !!n && n.d < n.seg.w / 2 + 0.4; }
  /** Pick the pavement side of a segment that really is pavement along it (start, middle and end), or null. */
  _side(seg, off, pref) {
    const p = seg.pts, m = p.length, hw = seg.w / 2 + off;
    const at = (t, side) => {
      const i = Math.min(m / 2 - 2, Math.floor(t * (m / 2 - 1))) * 2;
      const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], L = Math.hypot(bx - ax, bz - az) || 1;
      const k = t * (m / 2 - 1) - i / 2;
      const x = ax + (bx - ax) * k - ((bz - az) / L) * hw * side, z = az + (bz - az) * k + ((bx - ax) / L) * hw * side;
      return !this._onRoad(x, z);
    };
    for (const side of [pref, -pref]) if (at(0.2, side) && at(0.5, side) && at(0.8, side)) return side;
    return null;
  }

  _look(c) {
    const r = this.rnd;
    c.build = c.build !== undefined ? c.build : Math.floor(r() * 4);
    c.pal = [Math.floor(r() * SHIRTS.length), Math.floor(r() * PANTS.length), Math.floor(r() * SKINS.length), Math.floor(r() * HAIR.length)];
  }

  /** A pavement spot out of the camera's view, or far enough that a dissolving figure reads as distance. */
  _spawn(px, pz, minD, maxD = 165) {
    let x = 0, z = 0, ok = false;
    const cam = this.camera;
    if (cam) cam.getWorldDirection(this._fwd);
    for (let k = 0; k < 6 && !ok; k++) {
      const a = this.rnd() * Math.PI * 2, d = minD + this.rnd() * (maxD - minD);
      x = px + Math.cos(a) * d; z = pz + Math.sin(a) * d;
      if (!cam || d > 120) { ok = true; break; }
      const vx = x - cam.position.x, vz = z - cam.position.z, L = Math.hypot(vx, vz) || 1;
      ok = (vx * this._fwd.x + vz * this._fwd.z) / L < 0.25;          // behind or beside the camera
    }
    const seg = this.streets.randomNear(x, z, 60, this.rnd, 30);
    if (!seg) return;
    const standing = this.rnd() < 0.14, off = 1.4 + this.rnd() * 2.2;
    const side = this._side(seg, off, this.rnd() < 0.5 ? 1 : -1);
    if (side === null) return;                     // no pavement here that is not someone else's carriageway
    const c = { seg, fwd: this.rnd() < 0.5, s: this.rnd() * seg.len, side, speed: standing ? 0 : 1.15 + this.rnd() * 0.7, off,
      phase: this.rnd() * 6.28, x: 0, z: 0, yaw: 0, hop: 0, look: 0, scale: 0.9 + this.rnd() * 0.18, fade: 0, leaving: false, standing };
    if (this.rnd() < 0.08) c.scale *= 0.68;           // a few children
    this._look(c);
    this.people.push(c);
  }

  /** Someone to stand still and wait for the hero (street requests).  Returns a handle with x/z. */
  place(x, z, yaw = 0) {
    const p = { fixed: true, x, z, yaw, speed: 0, phase: 0, hop: 0, look: 0, scale: 1.05, wave: true, fade: 0, build: 0 };
    this._look(p);
    this.people.push(p);
    return p;
  }
  remove(p) { const i = this.people.indexOf(p); if (i >= 0) this.people.splice(i, 1); }

  update(dt, px, py, pz, heroSpeed) {
    if (!this.enabled) { for (const g of this.groups) { g.mesh.count = 0; g.outline.count = 0; } for (const g of this.farGroups) g.mesh.count = 0; return; }
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.3;
      // far away people dissolve out rather than vanishing; they are dropped once they have gone
      for (const c of this.people) if (!c.fixed && c.x !== 0 && Math.hypot(c.x - px, c.z - pz) > 190) c.leaving = true;
      this.people = this.people.filter((c) => !(c.leaving && c.fade <= 0));
      // arriving somewhere new (start of play, fast travel) fills the pavements at once; after that people drift in out of sight
      const live = this.people.filter((c) => !c.leaving).length;
      const thin = live < this.max * 0.5;
      for (let i = 0; i < (thin ? 48 : 5) && this.people.length < this.max + 20; i++) this._spawn(px, pz, thin ? 14 : 60);
    }
    const fill = this.groups.map(() => 0), fillFar = this.groups.map(() => 0);
    const cam = this.camera ? this.camera.position : null;
    for (let k = this.people.length - 1; k >= 0; k--) {
      const c = this.people[k];
      {

      c.fade = Math.max(0, Math.min(1, c.fade + (c.leaving ? -dt : dt) / 0.7));
      if (!c.fixed) {
        c.s += c.speed * dt;
        if (c.s >= c.seg.len) {
          // carry on along a connected street, or turn back
          const p = c.seg.pts, m = p.length, ex = c.fwd ? p[m - 2] : p[0], ez = c.fwd ? p[m - 1] : p[1];
          const opts = this.streets.nodeAt(ex, ez).filter((o) => o.seg !== c.seg && o.seg.type === 1 && o.seg.atGrade);
          let o = opts.length ? opts[Math.floor(this.rnd() * opts.length)] : null, side = o ? this._side(o.seg, c.off, c.side) : null;
          if (o && side === null) { o = null; }
          if (o) { c.seg = o.seg; c.fwd = o.end === 0; c.s = 0; c.side = side; } else { c.fwd = !c.fwd; c.s = 0; }
        }
        const p = c.seg.pts, cnt = p.length / 2;
        let rem = c.fwd ? c.s : c.seg.len - c.s, ax = p[0], az = p[1], bx = p[2], bz = p[3], L = 1;
        for (let i = 0; i < cnt - 1; i++) { ax = p[i * 2]; az = p[i * 2 + 1]; bx = p[i * 2 + 2]; bz = p[i * 2 + 3]; L = Math.hypot(bx - ax, bz - az) || 1e-3; if (rem <= L || i === cnt - 2) break; rem -= L; }
        const t = Math.min(1, Math.max(0, rem / L));
        let dx = (bx - ax) / L, dz = (bz - az) / L;
        const off = (c.seg.w / 2 + c.off) * c.side;
        c.x = ax + (bx - ax) * t - dz * off; c.z = az + (bz - az) * t + dx * off;
        if (!c.fwd) { dx = -dx; dz = -dz; }
        // people standing about face the street, not the way the pavement runs
        c.yaw = c.standing ? Math.atan2(-dz * c.side, dx * c.side) + Math.sin(c.phase) * 0.6 : Math.atan2(dx, dz);
      }
      // people notice a hero dropping in next to them: a little jump, then they turn to look
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d < 7 && py < 4 && c.look <= 0 && (heroSpeed > 6 || c.fixed)) { c.look = 2.2; c.hop = 0.35; }
      if (c.look > 0) { c.look -= dt; c.yaw = Math.atan2(px - c.x, pz - c.z); }
      if (c.hop > 0) c.hop -= dt;
            }
      // the full figure up close (with a little slack so nobody flickers between the two at the boundary)
      const dc = cam ? Math.hypot(c.x - cam.x, c.z - cam.z) : 0;
      c._near = dc < (c._near ? 58 : 50);
      const set = c._near ? this.groups : this.farGroups, count = c._near ? fill : fillFar;
      const g = set[c.build], n = count[c.build];
      if (n >= PER) continue;
      count[c.build]++;
      const hopY = c.hop > 0 ? Math.sin((c.hop / 0.35) * Math.PI) * 0.45 : 0;
      this._q.setFromAxisAngle(this._up, c.yaw); this._p.set(c.x, 0.02, c.z); this._s.setScalar(c.scale);
      g.mesh.setMatrixAt(n, this._m.compose(this._p, this._q, this._s));
      const walking = c.fixed || c.look > 0 || c.standing ? 0.0 : c.speed * 4.6;
      const W = g.walk;
      W[n * 4] = c.phase; W[n * 4 + 1] = walking; W[n * 4 + 2] = hopY; W[n * 4 + 3] = c.fade;
      for (let k = 0; k < 4; k++) { const col = this.pal[k][c.pal[k]], arr = g.cols[k]; arr[n * 3] = col[0]; arr[n * 3 + 1] = col[1]; arr[n * 3 + 2] = col[2]; }
    }
    const flush = (g, n) => {
      g.mesh.count = n; g.mesh.visible = n > 0;
      if (g.outline) { g.outline.count = n; g.outline.visible = n > 0; }
      if (!n) return;
      g.mesh.instanceMatrix.needsUpdate = true;
      g.geo.attributes.aWalk.needsUpdate = true;
      for (const nm of ['aShirt', 'aPants', 'aSkin', 'aHair']) g.geo.attributes[nm].needsUpdate = true;
    };
    this.groups.forEach((g, i) => flush(g, fill[i]));
    this.farGroups.forEach((g, i) => flush(g, fillFar[i]));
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
