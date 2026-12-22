// Street furniture where the city's own inventories put it (tools/build_street.py, assets/data/street.bin):
// the lamp posts along every street, the signals on the corners of the junctions that really have them, the
// hydrants, subway stairs, bus stops and shelters, newsstands, Wi-Fi kiosks, litter baskets, parking pay stations,
// benches, bike racks, bike-share docks in the parking lane, café tables in front of the restaurants that have a
// licence for them, dining sheds, the sidewalk sheds over the buildings that have a permit in effect, and the
// post boxes.
//
// The fixtures are modelled to size in Blender (tools/blender/street_kit.py, tools/blender/furniture_kit.py), each
// in a detailed version for the ones nearest the camera and a light one out to a few hundred metres; the two hand
// over through a dither, and the light ones dissolve the same way at the edge of their reach.  Every
// kind and both levels draw through two BatchedMeshes (one draw call each), and the ink outline is baked into the
// geometry as a hull with its winding turned inside out, pushed out along the normal in the vertex shader, so the
// outline costs no draw call of its own.  The signals run their own red-amber-green cycle.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { INK_GLSL } from './sky.js';
import { CASTER_LAYER } from './shadows.js';
import { INK, outlineUniforms } from '../core/toon.js';
import { tkey } from './streetdata.js';

// per kind: the kit it is modelled in, how far the light ones are drawn (lo) and how many at most, the radius and
// count of the detailed ones (hi), and which levels carry an ink outline [lo, hi]
const CFG = {
  lamp: { kit: 'street', lo: 300, cap: 360, hi: 70, hiCap: 28, outline: [false, true] },
  signal: { kit: 'street', lo: 380, cap: 140, hi: 90, hiCap: 14, outline: [true, true] },
  hydrant: { kit: 'street', lo: 150, cap: 60, hi: 45, hiCap: 10, outline: [false, true] },
  subway: { kit: 'street', lo: 900, cap: 40, hi: 110, hiCap: 6, outline: [true, true] },
  bussign: { kit: 'furniture', lo: 220, cap: 40, hi: 60, hiCap: 8, outline: [false, true] },
  shelter: { kit: 'furniture', lo: 450, cap: 40, hi: 110, hiCap: 6, outline: [true, true] },
  newsstand: { kit: 'furniture', lo: 350, cap: 20, hi: 90, hiCap: 4, outline: [true, true] },
  kiosk: { kit: 'furniture', lo: 220, cap: 40, hi: 60, hiCap: 8, outline: [false, true] },
  basket: { kit: 'furniture', lo: 140, cap: 60, hi: 45, hiCap: 10, outline: [false, true] },
  meter: { kit: 'furniture', lo: 140, cap: 50, hi: 45, hiCap: 8, outline: [false, true] },
  bench: { kit: 'furniture', lo: 160, cap: 30, hi: 50, hiCap: 6, outline: [false, true] },
  rack: { kit: 'furniture', lo: 140, cap: 80, hi: 45, hiCap: 16, outline: [false, true] },
  dock: { kit: 'furniture', lo: 300, cap: 120, hi: 80, hiCap: 20, outline: [false, true] },
  cafe: { kit: 'furniture', lo: 180, cap: 120, hi: 60, hiCap: 30, outline: [false, true] },
  diningshed: { kit: 'furniture', lo: 300, cap: 40, hi: 90, hiCap: 8, outline: [true, true] },
  shed: { kit: 'furniture', lo: 380, cap: 220, hi: 110, hiCap: 40, outline: [true, true] },
  postbox: { kit: 'furniture', lo: 140, cap: 20, hi: 45, hiCap: 4, outline: [false, true] },
};
const POOL = 3.6; // the light a street lamp lays on the road after dark: how far the bright part of it goes
const FADE = 10; // the hand-over band, detailed to light
const EDGE = 40; // ... and the light ones' dissolve at the edge of their reach

/** A kit GLB as one geometry per fixture and level: position, normal and a tone per vertex. */
export async function loadKits(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  const out = {};
  for (const root of gltf.scene.children) {
    const parts = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
      const flat = g.index ? g.toNonIndexed() : g;
      const t = +((o.material.name || '').match(/tone_(\d+)/) || [0, 0])[1];
      flat.setAttribute('aTone', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count).fill(t), 1));
      parts.push(flat);
    });
    if (parts.length) out[root.name] = parts;
  }
  return out;
}

/**
 * One kit piece ready for the batch: its own triangles (aHull 0) and, if it is outlined, the inked hull (aHull 1):
 * the same surface with one averaged normal per corner, so it does not split open at the hard edges, and its
 * triangles wound the other way round, so the front-face culling keeps only its far side.
 */
export function batchGeometry(parts, outline) {
  const lists = [];
  for (const g of parts) lists.push({ pos: g.attributes.position.array, nor: g.attributes.normal.array, tone: g.attributes.aTone.array, hull: 0 });
  if (outline) {
    let n = 0;
    for (const g of parts) n += g.attributes.position.count;
    const all = new Float32Array(n * 3);
    let o = 0;
    for (const g of parts) {
      all.set(g.attributes.position.array, o);
      o += g.attributes.position.array.length;
    }
    const src = new THREE.BufferGeometry();
    src.setAttribute('position', new THREE.BufferAttribute(all, 3));
    const w = mergeVertices(src, 1e-3);
    w.computeVertexNormals();
    const flat = w.toNonIndexed(),
      pa = flat.attributes.position.array,
      na = flat.attributes.normal.array;
    // reverse the winding: swap the second and third corner of every triangle
    for (let t = 0; t < pa.length; t += 9)
      for (let k = 0; k < 3; k++) {
        let s = pa[t + 3 + k];
        pa[t + 3 + k] = pa[t + 6 + k];
        pa[t + 6 + k] = s;
        s = na[t + 3 + k];
        na[t + 3 + k] = na[t + 6 + k];
        na[t + 6 + k] = s;
      }
    lists.push({ pos: pa, nor: na, tone: new Float32Array(pa.length / 3), hull: 1 });
  }
  let n = 0;
  for (const l of lists) n += l.pos.length / 3;
  const pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    tone = new Float32Array(n),
    hull = new Float32Array(n);
  let o = 0;
  for (const l of lists) {
    pos.set(l.pos, o * 3);
    nor.set(l.nor, o * 3);
    tone.set(l.tone, o);
    hull.fill(l.hull, o, o + l.pos.length / 3);
    o += l.pos.length / 3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aTone', new THREE.BufferAttribute(tone, 1));
  geo.setAttribute('aHull', new THREE.BufferAttribute(hull, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

export class Fixtures {
  /** opts.multiDraw: false where the browser has no WEBGL_multi_draw (each piece is then a draw call of its own) */
  constructor(scene, world, opts = {}) {
    this.group = new THREE.Group();
    this.group.name = 'props';
    scene.add(this.group);
    this.data = world.street;
    this.env = world.env;
    this.scale = opts.multiDraw === false ? 0.3 : 1;
    this.counts = this.data ? { ...this.data.counts } : {};
    this.meshes = [];
    this._last = { x: 1e9, z: 1e9, n: 0 };
  }

  async load() {
    if (!this.data) return;
    const kits = {};
    for (const name of new Set(Object.values(CFG).map((c) => c.kit))) kits[name] = await loadKits(`assets/models/${name}.glb`).catch(() => null);
    // the geometry of every kind at both levels, and where it sits in the batch
    this.kinds = [];
    const geos = [[], []];
    for (const [kind, cfg] of Object.entries(CFG)) {
      const kit = kits[cfg.kit],
        id = this.data.kinds.indexOf(kind);
      if (!kit || id < 0) continue;
      const k = {
        kind,
        id,
        cfg,
        reach: { hi: cfg.hi, lo: cfg.lo },
        geo: [-1, -1],
        cap: Math.round(cfg.cap * this.scale),
        hiCap: Math.round(cfg.hiCap * this.scale),
      };
      ['lo', 'hi'].forEach((lod, li) => {
        const parts = kit[kind + '_' + lod];
        if (!parts) return;
        k.geo[li] = geos[li].length;
        geos[li].push(batchGeometry(parts, cfg.outline[li]));
      });
      if (k.geo[0] >= 0 || k.geo[1] >= 0) this.kinds.push(k);
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.env.uniforms,
        uLod: { value: 0 },
        uW: outlineUniforms.uW,
        uAspect: outlineUniforms.uAspect,
        uGold: { value: new THREE.Color(INK.gold) },
        uAmber: { value: new THREE.Color(INK.orange) },
        uMint: { value: new THREE.Color(INK.mint) },
        uPaper: { value: new THREE.Color(INK.paper) },
        uRed: { value: new THREE.Color('#c8453c') },
      },
      vertexShader: /* glsl */ `#include <batching_pars_vertex>
        attribute float aTone; attribute float aHull; uniform float uW, uAspect;
        varying vec3 vN; varying vec3 vW; varying float vDepth; varying float vTone; varying float vSeed; varying float vHand; varying float vOut; varying float vHull;
        void main(){
          #include <batching_vertex>
          mat4 M = modelMatrix * batchingMatrix;
          vec4 wp = M * vec4(position, 1.0);
          vec3 root = (M * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          #ifdef USE_BATCHING_COLOR
            vec3 reach = getBatchingColor(getIndirectIndex(gl_DrawID));
          #else
            vec3 reach = vec3(60.0, 300.0, 0.0);
          #endif
          vN = normalize(mat3(M) * normal); vW = wp.xyz; vTone = aTone; vHull = aHull;
          vSeed = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
          float d = length(cameraPosition.xz - root.xz);
          vHand = smoothstep(reach.x - ${FADE.toFixed(1)}, reach.x, d);
          vOut = smoothstep(reach.y - ${EDGE.toFixed(1)}, reach.y, d);
          vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
          if (aHull > .5) {
            // the ink line: the hull pushed out across the screen, a constant few pixels wide whatever the distance
            vec2 n = normalize((mat3(viewMatrix) * vN).xy + vec2(1e-5));
            float w = uW * .4 * clamp(14.0 / max(gl_Position.w, 0.1), 0.45, 1.6);
            gl_Position.xy += n * vec2(w / uAspect, w) * gl_Position.w;
          }
        }`,
      fragmentShader: /* glsl */ `precision highp float; uniform vec3 uGold, uAmber, uMint, uPaper, uRed; uniform float uLod;
        varying vec3 vN; varying vec3 vW; varying float vDepth; varying float vTone; varying float vSeed; varying float vHand; varying float vOut; varying float vHull;
        ${INK_GLSL}
        void main(){
          // detailed near, light beyond: across the hand-over band each pixel shows exactly one of them
          if (uLod > .5) { if (vHand > 0.0 && fade(vHand) > .5) discard; }
          else if ((vHand < 1.0 && fade(vHand) < .5) || (vOut > 0.0 && fade(1.0 - vOut) < .5)) discard;
          // the camera flies through lamp heads and signal arms: close up they dissolve instead of filling the screen
          float near = 1.0 - smoothstep(2.5, 6.0, vDepth);
          if (vDepth < 2.5 || (near > 0.0 && fade(1.0 - near) < .5)) discard;
          if (vHull > .5) {
            if (vDepth < 4.5) discard;
            gl_FragColor = vec4(air(lineInk(), hazeAmount(vDepth) * .94), 1.0);
            #include <colorspace_fragment>
            return;
          }
          vec3 n = normalize(vN);
          float l = dot(n, uSunDir), sun = l > .05 ? sunLight(vW, n) : 0.0, sh = mix(.74, 1.0, sun);
          float glow = smoothstep(.3, .8, uNight);
          vec3 iron = mix(uDeep, uShade, .14);
          float t = vTone;
          vec3 c = t < .5 ? mix(iron, uPaper, sun * .16)
            : t < 1.5 ? uGold * sh
            : t < 2.5 ? mix(uMint * sh, uPaper, uNight * .6)
            : t < 3.5 ? uPaper * sh
            : t < 4.5 ? mix(uPaper * sh, uAccent, glow)
            : t < 5.5 ? uRed * sh
            : t < 6.5 ? mix(uDeep, uMint, .32) * sh
            : t < 9.5 ? vec3(0.0)
            : t < 10.5 ? mix(uDeep, uMint, .5) * sh
            : t < 11.5 ? mix(uDeep, uPaper, .38) * sh                                   // steel
            : t < 12.5 ? mix(mix(uMint, uPaper, .6) * sh, mix(uDeep, uAccent, .25), uNight * .8)  // glass
            : t < 13.5 ? mix(uPaper * sh, uPaper + uAccent * .35, glow)                  // a lit poster panel
            : t < 14.5 ? mix(uDeep, uMint, .42) * sh                                     // basket green
            : t < 15.5 ? mix(uDeep, uMint, .3) * sh                                      // painted plywood
            : t < 16.5 ? vec3(.56, .39, .25) * sh                                        // wood
            : t < 17.5 ? mix(uPaper, vSeed < .5 ? uRed : uMint, .35) * sh                // canvas
            : t < 18.5 ? mix(uDeep, uMint, .62) * sh                                     // bike frames
            : t < 21.5 ? vec3(.12, .2, .45) * sh                                         // a post box
            : t < 22.5 ? mix(uPaper, uDeep, .22) * sh                                    // barriers and planters
            : t < 23.5 ? mix(uPaper, uMint, .12) * sh                                    // sign plates
            : mix(mix(uPaper, uGold, .5) * sh, uGold + .45, glow);                        // string lights
          if (t > 6.5 && t < 9.5) {
            // each signal runs its own cycle: a long green, a short amber, a long red
            float ph = fract(uTime / 46.0 + vSeed), lit = ph < .46 ? 9.0 : ph < .54 ? 8.0 : 7.0;
            vec3 lens = t < 7.5 ? uRed : t < 8.5 ? uAmber : uMint;
            c = abs(t - lit) < .5 ? mix(lens, vec3(1.0), .3) : mix(uDeep, lens, .28);
          }
          gl_FragColor = vec4(air(c, hazeAmount(vDepth) * .94), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.batches = [0, 1].map((li) => {
      const list = geos[li];
      let verts = 0;
      for (const g of list) verts += g.attributes.position.count;
      const maxN = this.kinds.reduce((s, k) => s + (li ? k.hiCap : k.cap), 0) + 1;
      const m = mat.clone();
      m.uniforms = { ...mat.uniforms, uLod: { value: li } };
      const bm = new THREE.BatchedMesh(maxN, Math.max(1, verts), Math.max(1, verts), m);
      bm.name = li ? 'fixtures_hi' : 'fixtures_lo';
      bm.ids = list.map((g) => bm.addGeometry(g));
      bm.used = 0; // instances added so far (they are reused, never deleted)
      bm.matrixAutoUpdate = false;
      bm.frustumCulled = false;
      bm.perObjectFrustumCulled = true;
      bm.sortObjects = false;
      if (li) bm.layers.enable(CASTER_LAYER); // the near ones throw real shadows across the pavement
      // the per-piece colour carries its reach (hand-over radius, edge): set one now so the shader has it from the start
      if (bm.ids.length) {
        bm.addInstance(bm.ids[0]);
        bm.setColorAt(0, new THREE.Color(0, 0, 0));
        bm.setVisibleAt(0, false);
        bm.used = 1;
      }
      this.group.add(bm);
      return bm;
    });
    this.meshes = this.batches;
    this._makePools();
    this._m4 = new THREE.Matrix4();
    this._pool = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._one = new THREE.Vector3(1, 1, 1);
    this._up = new THREE.Vector3(0, 1, 0);
    this._c = new THREE.Color();
    this._sel = new Int32Array(8192);
    this._dist = new Float32Array(8192);
  }

  /** After dark each street lamp lays a pool of light on the road under it: two flat steps, like everything else. */
  _makePools() {
    const g = new THREE.CircleGeometry(POOL * 1.75, 28).rotateX(-Math.PI / 2);
    this.poolMat = new THREE.ShaderMaterial({
      uniforms: this.env.uniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -8,
      polygonOffsetUnits: -8,
      vertexShader: `varying vec2 vP; varying float vDepth;
        void main(){ vP = position.xz; vec4 mv = viewMatrix * instanceMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `precision highp float; varying vec2 vP; varying float vDepth;
        ${INK_GLSL}
        void main(){
          float r = length(vP), aa = fwidth(r) + .02;
          float a = .13 * (1.0 - smoothstep(${(POOL * 1.7).toFixed(2)} - aa, ${(POOL * 1.7).toFixed(2)}, r)) + .2 * (1.0 - smoothstep(${POOL.toFixed(2)} - aa, ${POOL.toFixed(2)} + aa, r));
          gl_FragColor = vec4(uAccent * vec3(1.0, .72, .42), a * smoothstep(.6, 1.0, uNight) * (1.0 - hazeAmount(vDepth)) * (1.0 - smoothstep(220.0, 300.0, vDepth)));
          #include <colorspace_fragment>
        }`,
    });
    this.pools = new THREE.InstancedMesh(g, this.poolMat, CFG.lamp.cap);
    this.pools.name = 'lamplight';
    this.pools.count = 0;
    this.pools.renderOrder = 4;
    this.pools.frustumCulled = false;
    this.pools.matrixAutoUpdate = false;
    this.group.add(this.pools);
  }

  /** Re-pick the fixtures in reach when the camera has moved a few metres. */
  update(cam) {
    if (!this.batches || !this.kinds.length) return;
    this.pools.visible = this.pools.count > 0 && this.env.uniforms.uNight.value > 0.6;
    const L = this._last;
    if (Math.hypot(cam.x - L.x, cam.z - L.z) < 4 && ++L.n < 30) return;
    L.x = cam.x;
    L.z = cam.z;
    L.n = 0;
    const slot = [0, 0];
    for (const k of this.kinds) this._pick(k, cam, slot);
    this.batches.forEach((bm, li) => {
      for (let i = slot[li]; i < bm.used; i++) bm.setVisibleAt(i, false);
      bm.visible = slot[li] > 0;
    });
    this.shown = slot;
  }

  _pick(k, cam, slot) {
    const D = this.data,
      T = D.tile,
      sel = this._sel,
      dist = this._dist;
    let n = 0;
    const r = k.cfg.lo,
      x0 = Math.floor((cam.x - r) / T),
      x1 = Math.floor((cam.x + r) / T),
      z0 = Math.floor((cam.z - r) / T),
      z1 = Math.floor((cam.z + r) / T);
    for (let ix = x0; ix <= x1; ix++)
      for (let iz = z0; iz <= z1; iz++) {
        const runs = D.byTile.get(tkey(ix, iz)),
          run = runs && runs.get(k.id);
        if (!run) continue;
        for (let i = run[0]; i < run[0] + run[1] && n < sel.length; i++) {
          const d = Math.hypot(D.x[i] - cam.x, D.z[i] - cam.z);
          if (d < r) {
            sel[n] = i;
            dist[n++] = d;
          }
        }
      }
    const order = Array.from({ length: n }, (_, j) => j).sort((a, b) => dist[a] - dist[b]);
    // too many for a cap: keep the nearest and pull that reach in to match
    const loR = n > k.cap ? dist[order[k.cap]] : r;
    const hiR = Math.min(k.cfg.hi, n > k.hiCap ? dist[order[k.hiCap]] : k.cfg.hi, loR);
    const { _m4: m4, _q: q, _p: p, _one: one, _up: up, _c: c } = this;
    c.setRGB(hiR, loR, 0);
    let nHi = 0;
    for (let j = 0; j < Math.min(n, k.cap); j++) {
      const i = sel[order[j]],
        d = dist[order[j]];
      q.setFromAxisAngle(up, D.yaw[i]);
      m4.compose(p.set(D.x[i], 0, D.z[i]), q, one);
      if (k.kind === 'lamp' && j < this.pools.instanceMatrix.count) {
        // under the head, which the arm holds out over the road
        this._pool.makeTranslation(0, 0.05, 3.4).premultiply(m4);
        this.pools.setMatrixAt(j, this._pool);
        this.pools.count = j + 1;
        this.pools.instanceMatrix.needsUpdate = true;
      }
      if (d < hiR && k.geo[1] >= 0 && nHi < k.hiCap) {
        this._put(1, k.geo[1], m4, c, slot);
        nHi++;
      }
      if (d > hiR - FADE && k.geo[0] >= 0) this._put(0, k.geo[0], m4, c, slot);
    }
  }

  _put(li, gi, m4, c, slot) {
    const bm = this.batches[li],
      id = bm.ids[gi],
      i = slot[li]++;
    if (i >= bm.maxInstanceCount) return;
    if (i >= bm.used) {
      bm.addInstance(id);
      bm.used++;
    } else bm.setGeometryIdAt(i, id);
    bm.setMatrixAt(i, m4);
    bm.setColorAt(i, c);
    bm.setVisibleAt(i, true);
  }
}
