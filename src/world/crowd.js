// Street life: pedestrians on the pavements and hot-dog carts on the corners.
// Pedestrians are modelled figures (tools/blender/people_kit.py) in four builds: a t-shirt and jeans, a long coat
// and beanie, a dress with a shoulder bag, a hoodie with a backpack and cap.  Each build has a detailed version,
// outlined in ink, for the people within about seventy metres and a light one for the rest, one instanced mesh
// apiece; the walk cycle (legs and arms swinging about the hips and shoulders) runs in the vertex shader and each
// person's shirt, trousers, skin and hair come from small palettes, so a hundred and thirty people cost twelve
// draw calls.  People never pop: they arrive out of view or far away, and dissolve in and out through the print's
// halftone screen.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { INK_GLSL } from './sky.js';
import { MEDIA, MEDIA_GLSL } from './media.js';
import { mulberry32 } from '../core/util.js';
import { outlineMaterial, outlineUniforms, INK } from '../core/toon.js';

const PER = 64; // instances per build
const SHIRTS = ['#e8452c', '#f5b83d', '#39c9bd', '#f6ead0', '#7fdca4', '#3a4470', '#f08a3c', '#9aa3b5', '#c94f7c', '#6c8a3a', '#2e6f9e', '#e6d3a3'];
const PANTS = ['#2b3150', '#1f2a3c', '#5a4636', '#3d5a80', '#7b6a58', '#2a2a2e', '#8a8f99', '#b55a3c'];
const SKINS = ['#f2d3b5', '#e0b08a', '#c68b5e', '#a36a43', '#7a4a2c', '#5a3520'];
const HAIR = ['#1b1612', '#3b2618', '#6b4226', '#b07a3c', '#d9c08a', '#9a9a9a'];
// each district's locals dress the part where its medium has a wardrobe (src/world/media.js): its colours join the
// palettes, and three in four people there pick from them
const addTo = (list, hex) => {
  const i = list.indexOf(hex);
  return i >= 0 ? i : list.push(hex) - 1;
};
const BASE_S = SHIRTS.length,
  BASE_P = PANTS.length; // everyone else dresses from the city's own palette
export const WARDROBE = MEDIA.map((m) =>
  m.wardrobe ? { s: m.wardrobe.shirts.map((h) => addTo(SHIRTS, h)), p: m.wardrobe.pants.map((h) => addTo(PANTS, h)) } : null,
);

// box() is still used by the hot-dog cart below
function box(w, h, d, x, y, z, part, pivotY, tone) {
  return tag(new THREE.BoxGeometry(w, h, d).translate(x, y, z), part, pivotY, tone);
}
function tag(g, part, pivotY, tone) {
  const n = g.attributes.position.count,
    a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = part;
    a[i * 3 + 1] = pivotY;
    a[i * 3 + 2] = tone;
  }
  g.setAttribute('aPart', new THREE.BufferAttribute(a, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}
function merge(list) {
  let n = 0,
    ni = 0;
  for (const g of list) {
    n += g.attributes.position.count;
    ni += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    part = new Float32Array(n * 3),
    idx = new Uint16Array(ni);
  let o = 0,
    k = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    part.set(g.attributes.aPart.array, o * 3);
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[k++] = g.index.array[i] + o;
    else for (let i = 0; i < g.attributes.position.count; i++) idx[k++] = i + o;
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('aPart', new THREE.BufferAttribute(part, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
// tones: 0 trousers, 1 shirt, 2 skin, 3 ground shadow, 4 hair, 5 shoes, 6 bag, 7 trim (a darker shirt)
const PIVOT = [0, 0.88, 0.88, 1.42, 1.42]; // parts: 0 body, 1/2 legs (about the hips), 3/4 arms (about the shoulders)
const HI_R = 70; // the detailed, outlined figures within this distance of the camera

/** The kit's figures as merged geometries with aPart = (part, pivot height, tone), in build-then-level order. */
async function loadFigures(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  const out = [];
  for (let b = 0; b < 4; b++)
    for (const lod of ['hi', 'lo']) {
      const node = gltf.scene.getObjectByName('ped_' + b + '_' + lod),
        parts = [];
      if (!node) return null;
      node.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
        const m = (o.material.name || '').match(/ped_(\d+)_(\d+)/) || [0, 0, 1];
        parts.push(tag(g, +m[1], PIVOT[+m[1]] || 0, +m[2]));
      });
      out.push(merge(parts));
    }
  return out;
}
/** The ink outline wants one averaged normal per corner, or the hull splits open along every hard edge. */
function hull(geo) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.attributes.position.clone());
  g.setAttribute('aPart', geo.attributes.aPart.clone());
  g.setIndex(geo.index.clone());
  const w = mergeVertices(g, 1e-4);
  w.computeVertexNormals();
  return w;
}

export class Crowd {
  constructor(scene, world) {
    this.world = world;
    this.streets = world.streets;
    this.rnd = mulberry32(90210);
    this.people = [];
    this.max = 130;
    // where the city's inventories say people gather (tools/build_street.py): the activity grid sets how many people
    // are about and where they turn up, and the bus stops, shelters, subway stairs, newsstands and café tables are
    // where some of them stand and wait
    this.street = world.street || null;
    if (this.street) {
      const K = this.street.kinds;
      this.spots = new Map(
        [
          ['bussign', 4],
          ['shelter', 3],
          ['subway', 2],
          ['newsstand', 2],
          ['cafe', 2],
          ['kiosk', 1],
        ]
          .filter(([k]) => K.includes(k))
          .map(([k, n]) => [K.indexOf(k), { kind: k, n }]),
      );
      this.spotIds = new Set(this.spots.keys());
      this._near = [];
    }
    this.t = 0;
    this.enabled = false;
    this.camera = null;
    const vert = (
      outline,
    ) => /* glsl */ `attribute vec3 aPart; attribute vec4 aWalk; attribute vec3 aShirt; attribute vec3 aPants; attribute vec3 aSkin; attribute vec3 aHair;      // aWalk: phase, stride, hop, fade
        uniform float uW, uAspect;
        varying vec3 vN; varying float vDepth; varying float vTone; varying vec3 vCol; varying float vFade;
        uniform float uTime, uPrint;
        ${MEDIA_GLSL}
        void main(){
          vec3 p = position; float part = aPart.x;
          // comic timing: with the print look on, the walk is held twelve poses a second; the locals take their
          // district's rate (the Engraved Note and the Photocopy are drawn on threes, eight a second)
          float rate = uMedia > .5 ? mediaRate((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz) : 12.0;
          float T = uPrint > .5 ? floor(uTime * rate) / rate : uTime;
          // swing the limbs about their pivots; left and right are half a cycle apart
          float sw = sin(T * aWalk.y + aWalk.x + (part == 2.0 || part == 3.0 ? 3.14159 : 0.0)) * (part > 0.5 ? .55 : 0.0) * step(.05, aWalk.y);
          // a stride below zero: stopped to look up at the hero going over, the phone held up in the right hand
          float gaze = step(aWalk.y, -.5);
          if (gaze > .5 && part == 4.0) sw = -2.05;
          float dy = p.y - aPart.y; float c = cos(sw), s = sin(sw);
          if (part > 0.5) { p.y = aPart.y + dy * c - p.z * s; p.z = dy * s + p.z * c; }
          p.z -= max(0.0, p.y - 1.0) * .2 * gaze;                                          // leaning back to look up
          // a standing person breathes and shifts their weight
          float idle = (1.0 - step(.05, aWalk.y)) * sin(T * 1.3 + aWalk.x) * .012;
          p.x += idle * p.y;
          p.y += abs(sin(T * aWalk.y + aWalk.x)) * .035 * step(.05, aWalk.y) + aWalk.z;
          if (aPart.z > 2.5 && aPart.z < 3.5) p.y = position.y;
          vec3 shirt = aShirt, pants = aPants, skin = aSkin, hair = aHair;
          float t = aPart.z;
          vCol = t < .5 ? pants : t < 1.5 ? shirt : t < 2.5 ? skin : t < 3.5 ? vec3(0.0) : t < 4.5 ? hair : t < 5.5 ? pants * .45 : t < 6.5 ? mix(shirt, pants, .6) * .8 : shirt * .68;
          vec3 n = normal;
          vec4 wp = instanceMatrix * vec4(p, 1.0); n = mat3(instanceMatrix) * n;
          vN = normalize(n); vTone = aPart.z; vFade = aWalk.w;
          vec4 mv = viewMatrix * modelMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
          if (vDepth > 150.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }        // specks this far off are not worth drawing
          ${
            outline
              ? `if ((aPart.z > 2.5 && aPart.z < 3.5) || vDepth > 70.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          vec2 sn = normalize((viewMatrix * modelMatrix * vec4(n, 0.0)).xy + vec2(1e-5));
          gl_Position.xy += sn * vec2(uW / uAspect, uW) * clamp(14.0 / max(gl_Position.w, .1), .45, 1.4) * .75 * gl_Position.w;`
              : ''
          } }`;
    // palettes in linear floats, written per person into the instance colour attributes
    const pal = (list) =>
      list.map((h) => {
        const c = new THREE.Color(h);
        return [c.r, c.g, c.b];
      });
    this.pal = [pal(SHIRTS), pal(PANTS), pal(SKINS), pal(HAIR)];
    const uni = { ...world.env.uniforms, ...outlineUniforms };
    const mat = new THREE.ShaderMaterial({
      uniforms: uni,
      vertexShader: vert(false),
      fragmentShader: /* glsl */ `precision highp float; varying vec3 vN; varying float vDepth; varying float vTone; varying vec3 vCol; varying float vFade;
        ${INK_GLSL}
        void main(){
          if (vFade < .99 && halftone(vFade) < .5) discard;           // arriving or leaving: dissolve through the halftone screen
          float l = dot(normalize(vN), uSunDir), band = l > .35 ? 2.0 : l > -.1 ? 1.0 : 0.0;
          vec3 inkc = band > 1.5 ? uLit : band > .5 ? uHalf : uShade;
          vec3 c = mix(vCol * (band > 1.5 ? 1.0 : band > .5 ? .8 : .6), inkc, .22 + .3 * uNight);
          if (vTone > 2.5 && vTone < 3.5) c = mix(uWalk, uDeep, .4);
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const olMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { ...uni, uInk: { value: new THREE.Color(INK.ink) } },
      vertexShader: vert(true),
      fragmentShader: /* glsl */ `precision highp float; uniform vec3 uInk; varying float vFade; varying float vDepth;
        ${INK_GLSL}
        void main(){ if (vFade < .99 && halftone(vFade) < .5) discard; gl_FragColor = vec4(uInk, 1.0);
        #include <colorspace_fragment>
      }`,
    });
    this.mat = mat;
    this.olMat = olMat;
    this.scene = scene;
    this.groups = [];
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._up = new THREE.Vector3(0, 1, 0);
    this._fwd = new THREE.Vector3();
  }

  /** Fetch the figures: a detailed and a light mesh for each build, the detailed ones with their ink outline. */
  async load() {
    const geos = await loadFigures('assets/models/people.glb').catch(() => null);
    if (!geos) return;
    this.groups = geos.map((geo, i) => {
      const hi = i % 2 === 0,
        line = hi ? hull(geo) : null;
      const walk = new Float32Array(PER * 4),
        cols = [0, 1, 2, 3].map(() => new Float32Array(PER * 3));
      const inst = { aWalk: new THREE.InstancedBufferAttribute(walk, 4) };
      ['aShirt', 'aPants', 'aSkin', 'aHair'].forEach((n, k) => (inst[n] = new THREE.InstancedBufferAttribute(cols[k], 3)));
      for (const [n, a] of Object.entries(inst)) {
        geo.setAttribute(n, a);
        if (line) line.setAttribute(n, a);
      }
      const mesh = new THREE.InstancedMesh(geo, this.mat, PER);
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      let outline = null;
      if (line) {
        outline = new THREE.InstancedMesh(line, this.olMat, PER);
        outline.instanceMatrix = mesh.instanceMatrix;
        outline.count = 0;
        outline.frustumCulled = false;
        this.scene.add(outline);
      }
      return { mesh, outline, walk, cols, geo };
    });
    this.mesh = this.groups[0].mesh; // kept for older callers that reset .count
  }

  /** True when a point is on some street's asphalt (a divided avenue's other carriageway, say). */
  _onRoad(x, z) {
    const n = this.streets.nearest(x, z, 30);
    return !!n && n.d < n.seg.w / 2 + 0.4;
  }
  /** Pick the pavement side of a segment that really is pavement along it (start, middle and end), or null. */
  _side(seg, off, pref) {
    const p = seg.pts,
      m = p.length,
      hw = seg.w / 2 + off;
    const at = (t, side) => {
      const i = Math.min(m / 2 - 2, Math.floor(t * (m / 2 - 1))) * 2;
      const ax = p[i],
        az = p[i + 1],
        bx = p[i + 2],
        bz = p[i + 3],
        L = Math.hypot(bx - ax, bz - az) || 1;
      const k = t * (m / 2 - 1) - i / 2;
      const x = ax + (bx - ax) * k - ((bz - az) / L) * hw * side,
        z = az + (bz - az) * k + ((bx - ax) / L) * hw * side;
      return !this._onRoad(x, z);
    };
    for (const side of [pref, -pref]) if (at(0.2, side) && at(0.5, side) && at(0.8, side)) return side;
    return null;
  }

  _look(c, x, z) {
    const r = this.rnd,
      media = this.world.media,
      wd = media && this.world.env.uniforms.uMedia.value > 0.5 && !media.isHeld(x, z) ? WARDROBE[media.mediumAt(x, z)] : null; // held ground dresses plain
    c.build = c.build !== undefined ? c.build : Math.floor(r() * 4);
    c.pal = [Math.floor(r() * BASE_S), Math.floor(r() * BASE_P), Math.floor(r() * SKINS.length), Math.floor(r() * HAIR.length)];
    if (wd && r() < 0.75) {
      c.pal[0] = wd.s[Math.floor(r() * wd.s.length)];
      c.pal[1] = wd.p[Math.floor(r() * wd.p.length)];
    }
  }

  /** A pavement spot out of the camera's view, or far enough that a dissolving figure reads as distance. */
  _spawn(px, pz, minD, maxD = 165) {
    let x = 0,
      z = 0,
      ok = false;
    const cam = this.camera,
      act = this.street;
    if (cam) cam.getWorldDirection(this._fwd);
    for (let k = 0; k < 8 && !ok; k++) {
      const a = this.rnd() * Math.PI * 2,
        d = minD + this.rnd() * (maxD - minD);
      x = px + Math.cos(a) * d;
      z = pz + Math.sin(a) * d;
      // people turn up where the blocks are busy: shops, stations, stops (a quiet block still gets the odd walker)
      if (act && k < 7 && this.rnd() > 0.12 + 0.88 * act.activityAt(x, z)) continue;
      if (!cam || d > 120) {
        ok = true;
        break;
      }
      const vx = x - cam.position.x,
        vz = z - cam.position.z,
        L = Math.hypot(vx, vz) || 1;
      ok = (vx * this._fwd.x + vz * this._fwd.z) / L < 0.25; // behind or beside the camera
    }
    if (act && this.rnd() < 0.3 && this._wait(x, z)) return;
    const seg = this.streets.randomNear(x, z, 60, this.rnd, 30);
    if (!seg) return;
    const standing = this.rnd() < 0.14,
      off = 1.4 + this.rnd() * 2.2;
    const side = this._side(seg, off, this.rnd() < 0.5 ? 1 : -1);
    if (side === null) return; // no pavement here that is not someone else's carriageway
    const c = {
      seg,
      fwd: this.rnd() < 0.5,
      s: this.rnd() * seg.len,
      side,
      speed: standing ? 0 : 1.15 + this.rnd() * 0.7,
      off,
      phase: this.rnd() * 6.28,
      x: 0,
      z: 0,
      yaw: 0,
      hop: 0,
      look: 0,
      scale: 0.9 + this.rnd() * 0.18,
      fade: 0,
      leaving: false,
      standing,
    };
    if (this.rnd() < 0.08) c.scale *= 0.68; // a few children
    this._look(c, x, z);
    this.people.push(c);
  }

  /** Someone waiting at a bus stop, by a subway stair, at a newsstand or a café table near (x, z).  True if placed. */
  _wait(x, z) {
    const D = this.street,
      near = D.near(x, z, 45, this.spotIds, this._near);
    if (!near.length) return false;
    const i = near[Math.floor(this.rnd() * near.length)],
      spot = this.spots.get(D.kind[i]);
    let n = 0;
    for (const c of this.people) if (c.spot === i && !c.leaving) n++;
    if (n >= spot.n) return false;
    // the fixture faces the road; people wait on its pavement side, spread along it, and face the road (the bus,
    // the traffic) or the thing they came for
    const fx = Math.sin(D.yaw[i]),
      fz = Math.cos(D.yaw[i]),
      ax = fz,
      az = -fx;
    const r = this.rnd() - 0.5;
    const P = {
      bussign: [-0.9, r * 3.0, 0],
      shelter: [-0.2, r * 3.2, 0],
      subway: [0.2, 3.4 + r * 1.5, 0],
      newsstand: [-1.6, r * 2.2, Math.PI],
      cafe: [0.3, r * 1.6, Math.PI * 0.5 * Math.sign(r)],
      kiosk: [-0.7, r * 1.2, Math.PI * 0.5],
    }[spot.kind];
    const cx = D.x[i] + fx * P[0] + ax * P[1],
      cz = D.z[i] + fz * P[0] + az * P[1];
    if (this._onRoad(cx, cz)) return false;
    const c = {
      anchored: true,
      spot: i,
      x: cx,
      z: cz,
      yaw: D.yaw[i] + P[2] + (this.rnd() - 0.5) * 0.7,
      speed: 0,
      phase: this.rnd() * 6.28,
      hop: 0,
      look: 0,
      scale: 0.9 + this.rnd() * 0.18,
      fade: 0,
      leaving: false,
      standing: true,
    };
    this._look(c, cx, cz);
    this.people.push(c);
    return true;
  }

  /** Someone to stand still and wait for the hero (street requests).  Returns a handle with x/z. */
  place(x, z, yaw = 0) {
    const p = { fixed: true, x, z, yaw, speed: 0, phase: 0, hop: 0, look: 0, scale: 1.05, wave: true, fade: 0, build: 0 };
    this._look(p, x, z);
    this.people.push(p);
    return p;
  }
  remove(p) {
    const i = this.people.indexOf(p);
    if (i >= 0) this.people.splice(i, 1);
  }

  update(dt, px, py, pz, heroSpeed) {
    if (!this.enabled) {
      for (const g of this.groups) {
        g.mesh.count = 0;
        if (g.outline) g.outline.count = 0;
      }
      return;
    }
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.3;
      // far away people dissolve out rather than vanishing; they are dropped once they have gone
      for (const c of this.people) if (!c.fixed && c.x !== 0 && Math.hypot(c.x - px, c.z - pz) > 190) c.leaving = true;
      this.people = this.people.filter((c) => !(c.leaving && c.fade <= 0));
      // how many people are about follows how busy the blocks around are: a crowd in Midtown, a few walkers uptown
      if (this.street) {
        let a = this.street.activityAt(px, pz);
        for (let k = 0; k < 8; k++) a += this.street.activityAt(px + Math.cos(k * 0.785) * 90, pz + Math.sin(k * 0.785) * 90);
        const t = Math.min(1, Math.max(0, (a / 9 - 0.12) / 0.46));
        this.max = Math.round(30 + 170 * t * t * (3 - 2 * t));
      }
      // arriving somewhere new (start of play, fast travel) fills the pavements at once; after that people drift in out of sight
      const live = this.people.filter((c) => !c.leaving).length;
      const thin = live < this.max * 0.5;
      for (let i = 0; i < (thin ? 48 : 5) && this.people.length < this.max + 20; i++) this._spawn(px, pz, thin ? 14 : 60);
    }
    const fill = this.groups.map(() => 0);
    const cam = this.camera ? this.camera.position : null;
    // a liberation wave in progress (src/world/media.js liberate): its centre and how far the colour has got
    const md = this.world && this.world.media,
      wv = md && md.wave && !md.wave.reduced ? md.wave : null,
      wr = wv ? md.waveRadius() : 0;
    for (let pass = 0; pass < 2; pass++)
      for (let k = this.people.length - 1; k >= 0; k--) {
        const c = this.people[k];
        if (pass === 0) {
          c.fade = Math.max(0, Math.min(1, c.fade + (c.leaving ? -dt : dt) / 0.7));
          if (!c.fixed && !c.anchored) {
            if (c.look <= 0 && !(c.gaze > 0)) c.s += c.speed * dt; // stopped while looking
            if (c.s >= c.seg.len) {
              // carry on along a connected street, or turn back
              const p = c.seg.pts,
                m = p.length,
                ex = c.fwd ? p[m - 2] : p[0],
                ez = c.fwd ? p[m - 1] : p[1];
              const opts = this.streets.nodeAt(ex, ez).filter((o) => o.seg !== c.seg && o.seg.type === 1 && o.seg.atGrade);
              let o = opts.length ? opts[Math.floor(this.rnd() * opts.length)] : null,
                side = o ? this._side(o.seg, c.off, c.side) : null;
              if (o && side === null) {
                o = null;
              }
              if (o) {
                c.seg = o.seg;
                c.fwd = o.end === 0;
                c.s = 0;
                c.side = side;
              } else {
                c.fwd = !c.fwd;
                c.s = 0;
              }
            }
            const p = c.seg.pts,
              cnt = p.length / 2;
            let rem = c.fwd ? c.s : c.seg.len - c.s,
              ax = p[0],
              az = p[1],
              bx = p[2],
              bz = p[3],
              L = 1;
            for (let i = 0; i < cnt - 1; i++) {
              ax = p[i * 2];
              az = p[i * 2 + 1];
              bx = p[i * 2 + 2];
              bz = p[i * 2 + 3];
              L = Math.hypot(bx - ax, bz - az) || 1e-3;
              if (rem <= L || i === cnt - 2) break;
              rem -= L;
            }
            const t = Math.min(1, Math.max(0, rem / L));
            let dx = (bx - ax) / L,
              dz = (bz - az) / L;
            const off = (c.seg.w / 2 + c.off) * c.side;
            c.x = ax + (bx - ax) * t - dz * off;
            c.z = az + (bz - az) * t + dx * off;
            if (!c.fwd) {
              dx = -dx;
              dz = -dz;
            }
            // people standing about face the street, not the way the pavement runs
            c.yaw = c.standing ? Math.atan2(-dz * c.side, dx * c.side) + Math.sin(c.phase) * 0.6 : Math.atan2(dx, dz);
          }
          // people notice a hero dropping in next to them: a little jump, then they turn to look
          const d = Math.hypot(c.x - px, c.z - pz);
          if (d < 7 && py < 4 && c.look <= 0 && (heroSpeed > 6 || c.fixed)) {
            c.look = 2.2;
            c.hop = 0.35;
          }
          if (c.look > 0) {
            c.look -= dt;
            c.yaw = Math.atan2(px - c.x, pz - c.z);
          }
          // a hero swinging by overhead: people stop, look up and get their phones out
          if (c.gaze > 0) {
            c.gaze -= dt;
            c.yaw = Math.atan2(px - c.x, pz - c.z);
          } else if (!c.fixed && d < 26 && py > 5 && py < 50 && heroSpeed > 12 && this.rnd() < dt * 2.5) c.gaze = 2.2 + this.rnd() * 2.5;
          // the colour wave of a freed district rolling down the block: people jump and cheer as it reaches them
          if (wv && !c.cheered && Math.abs(Math.hypot(c.x - wv.x, c.z - wv.z) - wr) < 14) {
            c.cheered = true;
            c.cheer = 3 + this.rnd() * 2;
          }
          if (c.cheer > 0) {
            c.cheer -= dt;
            if (c.hop <= 0 && this.rnd() < dt * 3.5) c.hop = 0.35;
          }
          if (c.hop > 0) c.hop -= dt;
        }
        if (pass === 0 || !this.groups.length) continue;
        // the detailed figure near the camera, the light one beyond (a few metres' grace either way, so nobody flickers)
        const d = cam ? Math.hypot(c.x - cam.x, c.z - cam.z) : 0;
        c._hi = d < HI_R + (c._hi ? 4 : -4);
        const gi = c.build * 2 + (c._hi ? 0 : 1),
          g = this.groups[gi],
          n = fill[gi];
        if (n >= PER) continue;
        fill[gi]++;
        const hopY = c.hop > 0 ? Math.sin((c.hop / 0.35) * Math.PI) * 0.45 : 0;
        this._q.setFromAxisAngle(this._up, c.yaw);
        this._p.set(c.x, 0.02, c.z);
        this._s.setScalar(c.scale);
        g.mesh.setMatrixAt(n, this._m.compose(this._p, this._q, this._s));
        const walking = c.gaze > 0 ? -1 : c.fixed || c.look > 0 || c.standing ? 0.0 : c.speed * 4.6;
        const W = g.walk;
        W[n * 4] = c.phase;
        W[n * 4 + 1] = walking;
        W[n * 4 + 2] = hopY;
        W[n * 4 + 3] = c.fade;
        for (let k = 0; k < 4; k++) {
          const col = this.pal[k][c.pal[k]],
            arr = g.cols[k];
          arr[n * 3] = col[0];
          arr[n * 3 + 1] = col[1];
          arr[n * 3 + 2] = col[2];
        }
      }
    this.groups.forEach((g, i) => {
      const n = fill[i];
      g.mesh.count = n;
      g.mesh.visible = n > 0;
      if (g.outline) {
        g.outline.count = n;
        g.outline.visible = n > 0;
      }
      if (!n) return;
      g.mesh.instanceMatrix.needsUpdate = true;
      g.geo.attributes.aWalk.needsUpdate = true;
      for (const nm of ['aShirt', 'aPants', 'aSkin', 'aHair']) g.geo.attributes[nm].needsUpdate = true;
    });
  }
}

/** Hot-dog carts: one merged prop, instanced at fixed street corners across the island. */
export function buildCarts(scene, world, spots) {
  const parts = [
    box(1.7, 0.9, 0.95, 0, 0.85, 0, 0, 0, 1),
    box(1.9, 0.08, 1.15, 0, 1.34, 0, 0, 0, 0),
    box(0.07, 1.5, 0.07, 0.6, 2.1, 0, 0, 0, 0),
    box(2.3, 0.1, 2.3, 0.6, 2.9, 0, 0, 0, 2),
    box(1.5, 0.16, 1.5, 0.6, 3.02, 0, 0, 0, 1),
    box(0.5, 0.5, 0.1, -0.6, 0.3, 0.5, 0, 0, 0),
    box(0.5, 0.5, 0.1, -0.6, 0.3, -0.5, 0, 0, 0),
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
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    s = new THREE.Vector3(1, 1, 1),
    up = new THREE.Vector3(0, 1, 0),
    v = new THREE.Vector3();
  spots.forEach((c, i) => {
    q.setFromAxisAngle(up, c.yaw);
    mesh.setMatrixAt(i, m.compose(v.set(c.x, 0.02, c.z), q, s));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
  const ol = new THREE.InstancedMesh(geo, outlineMaterial(INK.ink), spots.length);
  ol.instanceMatrix = mesh.instanceMatrix;
  ol.boundingSphere = mesh.boundingSphere;
  scene.add(ol);
  return mesh;
}
