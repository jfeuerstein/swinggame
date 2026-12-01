// Parked cars.  New York's kerbs are lined with them, and a street without any looks unfinished.  They are simple
// printed cars (a side profile extruded across, four wheels, glass drawn by the shader) so that a couple of hundred
// cost less than a dozen of the modelled ones in traffic.  Which kerb spaces are taken is decided per street from its
// own id, so the same cars are always parked in the same places; only those around the camera are drawn, and the
// nearest are solid: you can land on a roof and run along a row of them.
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';
import { INK, outlineUniforms } from '../core/toon.js';
import { mulberry32 } from '../core/util.js';

const MAX = 230, REACH = 135, SOLID = 55, CELL = 96;
const PAINT = ['#e9e4d6', '#1f2430', '#8d949e', '#b9bec6', '#7a1f1c', '#27476e', '#3f5d4a', '#c9b48a', '#2b2b30', '#a8442d', '#dfe3e6', '#4a4f5a'];

function carGeometry() {
  // side profile, nose toward +z: bumper, bonnet, windscreen, roof, rear screen, boot
  const pts = [[-2.15, 0.36], [-2.2, 0.72], [-1.9, 0.86], [-1.25, 0.9], [-0.8, 1.4], [0.55, 1.4], [1.15, 0.92], [2.0, 0.84], [2.2, 0.7], [2.15, 0.36]];
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const body = new THREE.ExtrudeGeometry(shape, { depth: 1.74, bevelEnabled: false }).translate(0, 0, -0.87).rotateY(-Math.PI / 2).toNonIndexed();
  const part = (g, id) => { const gg = g.index ? g.toNonIndexed() : g; gg.deleteAttribute('uv'); gg.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(gg.attributes.position.count).fill(id), 1)); return gg; };
  // a wheel is a dark disc on the car's flank: parked nose to tail, nobody sees the tread
  const wheel = (x, z) => new THREE.CircleGeometry(0.35, 8).rotateY(x > 0 ? Math.PI / 2 : -Math.PI / 2).translate(x * 1.11, 0.35, z);
  const parts = [part(body, 0), ...[[-0.8, 1.35], [0.8, 1.35], [-0.8, -1.4], [0.8, -1.4]].map(([x, z]) => part(wheel(x, z), 1)),
    part(new THREE.PlaneGeometry(2.3, 4.9).rotateX(-Math.PI / 2).translate(0, 0.03, 0), 2)];
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), ap = new Float32Array(n);
  let o = 0; for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); ap.set(g.attributes.aPart.array, o); o += g.attributes.position.count; }
  return { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 3), aPart: new THREE.BufferAttribute(ap, 1) };
}

export class Parked {
  /** `clear` is a list of { x, z } nobody parks on top of (job markers stand in the street). */
  constructor(scene, world, clear = []) {
    this.world = world; this.streets = world.streets; this.city = world.city; this.clear = clear;
    this.pal = PAINT.map((h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; });
    const vert = (outline) => /* glsl */ `
      attribute float aPart; attribute vec4 aCar; attribute vec3 aCol;      // x, z, yaw, seed
      uniform float uW, uAspect;
      varying vec3 vN; varying vec3 vP; varying vec3 vCol; varying float vPart; varying float vDepth;
      void main(){
        float seed = aCar.w, c = cos(aCar.z), s = sin(aCar.z);
        vec3 p = position, n = normal;
        // no two quite alike: a little longer or shorter, and some stand taller (wagons, small trucks)
        float tall = seed > .7 ? 1.22 : seed > .45 ? 1.08 : 1.0;
        vP = p;
        if (aPart < .5) { p.y = .36 + (p.y - .36) * tall; p.z *= .94 + .14 * fract(seed * 7.3); }
        vec3 wp = vec3(aCar.x + p.x * c + p.z * s, p.y, aCar.y - p.x * s + p.z * c);
        vN = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c); vCol = aCol; vPart = aPart;
        vec4 mv = viewMatrix * vec4(wp, 1.0); vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
        ${outline ? `if (aPart > 1.5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
        vec2 sn = normalize((viewMatrix * vec4(vN, 0.0)).xy + vec2(1e-5));
        gl_Position.xy += sn * vec2(uW / uAspect, uW) * clamp(14.0 / max(gl_Position.w, .1), .45, 1.4) * .8 * gl_Position.w;` : ''}
      }`;
    const uniforms = { ...world.env.uniforms, ...outlineUniforms, uInk: { value: new THREE.Color(INK.ink) } };
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: vert(false), fragmentShader: /* glsl */ `precision highp float;
      varying vec3 vN; varying vec3 vP; varying vec3 vCol; varying float vPart; varying float vDepth;
      ${INK_GLSL}
      void main(){
        vec3 n = normalize(vN);
        float l = dot(n, uSunDir), band = n.y > .6 ? 2.0 : l > .35 ? 2.0 : l > -.1 ? 1.0 : 0.0;
        vec3 inkc = band > 1.5 ? uLit : band > .5 ? uHalf : uShade, c;
        if (vPart > 1.5) c = mix(uStreet, uDeep, .55);                                    // the shadow it stands on
        else if (vPart > .5) c = mix(uDeep, uShade, .2);                                 // tyres
        else {
          c = mix(vCol * (band > 1.5 ? 1.0 : band > .5 ? .8 : .62), inkc, .16 + .3 * uNight);
          // glass: the side windows between the pillars, and both screens
          float cabin = step(.98, vP.y) * step(vP.y, 1.33);
          float side = step(.9, abs(normalize(vN).x * 0.0 + sign(vP.x) * step(.86, abs(vP.x)))) * cabin * step(-.72, vP.z) * step(vP.z, .98) * step(.05, abs(vP.z - .12));
          float screen = step(.2, abs(n.y)) * step(n.y, .95) * step(.93, vP.y) * step(vP.y, 1.37) * step(abs(vP.x), .74);
          c = mix(c, mix(uDeep, uZen, .28), max(side, screen));
          // lamps
          float lamp = step(2.05, abs(vP.z)) * step(.6, vP.y) * step(vP.y, .8) * step(.45, abs(vP.x));
          c = mix(c, vP.z > 0.0 ? uLow : vec3(.62, .09, .07), lamp);
          c = mix(c, uDeep, step(vP.y, .46) * .5);                                       // sills and bumpers a step darker
        }
        gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
        #include <colorspace_fragment>
      }` });
    const olMat = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms, vertexShader: vert(true), fragmentShader: /* glsl */ `precision highp float; uniform vec3 uInk;
      void main(){ gl_FragColor = vec4(uInk, 1.0);
        #include <colorspace_fragment>
      }` });
    const base = carGeometry();
    this.car = new Float32Array(MAX * 4); this.col = new Float32Array(MAX * 3);
    const carAttr = new THREE.InstancedBufferAttribute(this.car, 4), colAttr = new THREE.InstancedBufferAttribute(this.col, 3);
    carAttr.setUsage(THREE.DynamicDrawUsage); colAttr.setUsage(THREE.DynamicDrawUsage);
    const geo = () => { const g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'aPart']) g.setAttribute(k, base[k]); g.setAttribute('aCar', carAttr); g.setAttribute('aCol', colAttr); g.instanceCount = 0; return g; };
    this.mesh = new THREE.Mesh(geo(), material); this.outline = new THREE.Mesh(geo(), olMat);
    for (const m of [this.mesh, this.outline]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; scene.add(m); }
    this.attrs = [carAttr, colAttr];
    this.at = { x: 1e9, z: 1e9 }; this.solids = []; this.count = 0; this.enabled = true;
  }

  /** The kerb spaces taken along one street (cached on it): x, z, yaw, seed for each car. */
  _spots(sg) {
    if (sg._parked) return sg._parked;
    const out = [];
    if (sg.type === 1 && sg.atGrade && sg.w >= 9 && sg.len >= 44 && sg.dir !== 0) {
      const rnd = mulberry32(7919 + sg.id * 31), p = sg.pts, hw = sg.w / 2, set = sg._set || [8, 8];
      let along = 0;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, L = Math.hypot(dx, dz);
        if (L < 12) { along += L; continue; }
        const ux = dx / L, uz = dz / L;
        for (const side of [1, -1]) {
          // every space is rolled for, so a kerb reads as a row with gaps, not a scatter
          const full = 0.45 + rnd() * 0.4;
          for (let t = 3; t < L - 3; t += 5.9) {
            const s = along + t, r = rnd(), seed = rnd();
            if (r > full || s < set[0] + 9 || s > sg.len - set[1] - 9) continue;
            const off = (hw - 1.3) * side, x = ax + ux * t - uz * off, z = az + uz * t + ux * off;
            if (this.city.heightAt(x, z) > 0 || !this.world.isLand(x, z)) continue;
            if (this.clear.some((q) => Math.abs(q.x - x) < 9 && Math.abs(q.z - z) < 9)) continue;
            // parked the way the traffic on that side runs
            const fwd = sg.dir === 1 ? true : sg.dir === 2 ? false : side < 0;
            out.push(x, z, Math.atan2(fwd ? ux : -ux, fwd ? uz : -uz), seed);
          }
        }
        along += L;
      }
    }
    return (sg._parked = out);
  }

  /** Refill with the cars around the camera (when it has moved a few metres); the nearest become solid. */
  update(cam, hero) {
    if (!this.enabled) { if (this.count) { this.count = 0; this.mesh.visible = this.outline.visible = false; this._solid([]); } this.at.x = 1e9; return; }
    if (Math.hypot(cam.x - this.at.x, cam.z - this.at.z) < 9) return;
    this.at.x = cam.x; this.at.z = cam.z;
    const list = [], seen = new Set(), cr = Math.ceil(REACH / CELL), cx = Math.floor(cam.x / CELL), cz = Math.floor(cam.z / CELL);
    for (let a = -cr; a <= cr; a++) for (let b = -cr; b <= cr; b++) {
      const cell = this.streets.grid.get((cx + a + 1024) * 4096 + (cz + b + 1024));
      if (!cell) continue;
      for (const sg of cell) {
        if (seen.has(sg.id)) continue;
        seen.add(sg.id);
        const sp = this._spots(sg);
        for (let i = 0; i < sp.length; i += 4) { const d = Math.hypot(sp[i] - cam.x, sp[i + 1] - cam.z); if (d < REACH) list.push({ d, x: sp[i], z: sp[i + 1], yaw: sp[i + 2], seed: sp[i + 3] }); }
      }
    }
    // nearest first: the ink outline is drawn only for those, and only those are solid
    list.sort((p, q) => p.d - q.d);
    const n = Math.min(MAX, list.length);
    let near = 0;
    for (let i = 0; i < n; i++) {
      const c = list[i], col = this.pal[Math.floor(c.seed * 977) % this.pal.length];
      this.car.set([c.x, c.z, c.yaw, c.seed], i * 4); this.col.set(col, i * 3);
      if (c.d < 60) near++;
    }
    for (const a of this.attrs) a.needsUpdate = true;
    this.mesh.geometry.instanceCount = n; this.outline.geometry.instanceCount = near;
    this.mesh.visible = n > 0; this.outline.visible = near > 0; this.count = n;
    const h = hero || cam;
    this._solid(list.slice(0, n).filter((c) => Math.hypot(c.x - h.x, c.z - h.z) < SOLID));
  }

  /** Swap the solid set: each parked car is a low box, stepped onto rather than run into. */
  _solid(cars) {
    for (const p of this.solids) this.city.removeSolid(p);
    this.solids = cars.map((c) => {
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw), hx = 0.88, hz = 2.1, pts = new Float32Array(8);
      let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
      [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].forEach(([lx, lz], i) => { const x = c.x + lx * k + lz * s, z = c.z - lx * s + lz * k; pts[i * 2] = x; pts[i * 2 + 1] = z; minx = Math.min(minx, x); maxx = Math.max(maxx, x); minz = Math.min(minz, z); maxz = Math.max(maxz, z); });
      let area = 0; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; area += pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1]; }
      if (area < 0) { const q = Float32Array.from([pts[6], pts[7], pts[4], pts[5], pts[2], pts[3], pts[0], pts[1]]); pts.set(q); }
      const pr = { pts, n: 4, y0: 0, y1: 1.3, style: 4, seed: 0, minx, maxx, minz, maxz, cx: c.x, cz: c.z, stamp: 0, id: -1, clutter: true, parked: true };
      this.city.addSolid(pr);
      return pr;
    });
  }
}
