// The low city, far off.  The streets round the camera are built in full a tile at a time (src/world/cityrender.js)
// and the towers are always there, but between the two New York is 43,000 walk-ups, and without them the middle
// distance is a map with no buildings on it.  Here each is one plain box: its real footprint squared off, its real
// height, its wall colour in two values and the haze of its distance.  One instanced draw call per kilometre square.
//
// A box folds away once its tile is standing in full (a little texture says which are), so there is never a bare lot:
// not from a tower's top, and not in the second after a race drops you somewhere new.
import * as THREE from 'three';
import { TALL } from './citydata.js';
import { INK_GLSL } from './sky.js';
import { lookFor } from './buildinglook.js';
import { GRADE_GLSL } from './cityrender.js';

const CH = 1024; // metres to a chunk
const REACH = 3000; // out to here; past it the haze has them
const GRID = 128; // the live-tile texture, tiles to a side

/** The smallest box round a footprint that lines up with its longest wall: [cx, cz, half length, half depth, cos, sin]. */
function squared(p) {
  const { pts, n } = p;
  let c = 1,
    s = 0,
    best = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const dx = pts[i * 2] - pts[j * 2],
      dz = pts[i * 2 + 1] - pts[j * 2 + 1],
      L = Math.hypot(dx, dz);
    if (L > best) {
      best = L;
      c = dx / L;
      s = dz / L;
    }
  }
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  for (let i = 0; i < n; i++) {
    const u = pts[i * 2] * c + pts[i * 2 + 1] * s,
      v = -pts[i * 2] * s + pts[i * 2 + 1] * c;
    if (u < u0) u0 = u;
    if (u > u1) u1 = u;
    if (v < v0) v0 = v;
    if (v > v1) v1 = v;
  }
  const u = (u0 + u1) / 2,
    v = (v0 + v1) / 2;
  return [u * c - v * s, u * s + v * c, (u1 - u0) / 2, (v1 - v0) / 2, c, s];
}

/** A unit box standing on the ground, without the face nobody sees. */
function unitBox() {
  const g = new THREE.BoxGeometry(2, 1, 2).translate(0, 0.5, 0),
    ix = [];
  const n = g.attributes.normal;
  for (let i = 0; i < g.index.count; i += 3) if (n.getY(g.index.getX(i)) > -0.5) ix.push(g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2));
  g.setIndex(ix);
  g.deleteAttribute('uv');
  return g;
}

export class FarCity {
  constructor(city, group, env, zone) {
    this.city = city;
    this.zone = zone;
    this.group = new THREE.Group();
    this.group.name = 'farcity';
    group.add(this.group);
    this.box = unitBox();
    this.tiles = new Uint8Array(GRID * GRID);
    this.tex = new THREE.DataTexture(this.tiles, GRID, GRID, THREE.RedFormat);
    this.tex.needsUpdate = true;
    let x0 = 1e9,
      z0 = 1e9;
    this.chunks = new Map();
    for (const t of city.tiles.values()) {
      x0 = Math.min(x0, t.tx);
      z0 = Math.min(z0, t.tz);
      const k = Math.floor((t.tx * city.tileSize) / CH) + ',' + Math.floor((t.tz * city.tileSize) / CH);
      let c = this.chunks.get(k);
      if (!c) this.chunks.set(k, (c = { x: 0, z: 0, tiles: [], mesh: null }));
      c.tiles.push(t);
    }
    this.x0 = x0;
    this.z0 = z0;
    for (const c of this.chunks.values()) {
      for (const t of c.tiles) {
        c.x += ((t.tx + 0.5) * city.tileSize) / c.tiles.length;
        c.z += ((t.tz + 0.5) * city.tileSize) / c.tiles.length;
      }
    }
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...env.uniforms, uTiles: { value: this.tex } },
      vertexShader: /* glsl */ `attribute vec4 aBox; attribute vec3 aTurn; attribute vec3 aCol; attribute vec2 aTile;
        uniform sampler2D uTiles; uniform float uFogDensity;
        varying vec3 vCol; varying vec3 vN; varying float vHaze; varying float vY; varying vec2 vP;
        void main(){
          if (texture2D(uTiles, (aTile + .5) / ${GRID}.0).r > .5) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          vec2 q = position.xz * aBox.zw;
          vec3 w = vec3(aBox.x + q.x * aTurn.x - q.y * aTurn.y, position.y * aTurn.z, aBox.y + q.x * aTurn.y + q.y * aTurn.x);
          vN = vec3(normal.x * aTurn.x - normal.z * aTurn.y, normal.y, normal.x * aTurn.y + normal.z * aTurn.x);
          float fd = distance(cameraPosition.xz, aBox.xy) * uFogDensity;
          vHaze = 1.0 - exp(-fd * fd); vCol = pow(aCol, vec3(2.2)); vY = w.y;
          vP = vec2(abs(normal.x) > .5 ? q.y : q.x, w.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */ `precision highp float;
        varying vec3 vCol; varying vec3 vN; varying float vHaze; varying float vY; varying vec2 vP;
        ${INK_GLSL}
        ${GRADE_GLSL}
        void main(){
          vec3 N = normalize(vN); float l = dot(N, uSunDir);
          float band = N.y > .5 ? 2.0 : l > .42 ? 2.0 : l > -.05 ? 1.0 : 0.0;
          vec3 c = N.y > .5 ? mix(mix(uWalk, uHalf, .35), uLit, .3) : grade(vCol, band);
          // rows of windows, as a flat tint that is gone a little further out
          if (N.y < .5) {
            vec2 g = vec2(vP.x / 2.6, vP.y / 3.4), f = fract(g), aa = fwidth(g);
            float lod = smoothstep(.12, .4, max(aa.x, aa.y));
            float win = mix(step(.28, f.x) * step(f.x, .72) * step(.24, f.y) * step(f.y, .8), .24, lod);
            float on = uNight * mix(step(.8, hash(floor(g))), .2, lod);
            c = mix(c, mix(c, uDeep, .45), win * .7 * (1.0 - smoothstep(.55, .95, vHaze)));
            float cy = vP.y / 13.6, ca = fwidth(cy);
            c = mix(c, mix(c, uShade, .5), smoothstep(.6 - ca, .6 + ca, fract(cy)) * (1.0 - smoothstep(.3, .8, ca)) * lod * .3);
            c = mix(c, mix(uAccent, uLow, .3), win * on * .8);
          }
          float mist = smoothstep(.04, .5, vHaze) * exp(-max(vY, 0.0) / 46.0) * .55;
          gl_FragColor = vec4(air(c, mix(layered(vHaze), 1.0, mist) * .96), 1.0);
          #include <colorspace_fragment>
        }`,
    });
  }

  _build(c) {
    const B = [],
      T = [],
      C = [],
      K = [],
      S = [];
    let top = 0;
    for (const t of c.tiles)
      for (const p of t.prisms) {
        if (p.y1 > TALL || p.y1 - p.y0 < 4 || p.y0 > 3 || (p.maxx - p.minx) * (p.maxz - p.minz) < 60) continue;
        const [x, z, hx, hz, cs, sn] = squared(p);
        B.push(x, z, hx, hz);
        T.push(cs, sn, p.y1);
        C.push(...lookFor(p, this.zone).wallRGB);
        K.push(t.tx - this.x0, t.tz - this.z0);
        S.push(p.y1 * hx * hz);
        top = Math.max(top, p.y1);
      }
    const n = T.length / 3,
      by = Array.from({ length: n }, (_, i) => i).sort((a, b) => S[b] - S[a]), // the biggest first: far off, only they are drawn
      put = (a, k, Type) => Type.from({ length: n * k }, (_, i) => a[by[Math.floor(i / k)] * k + (i % k)]);
    c.mesh = new THREE.Object3D();
    if (!n) return;
    const g = new THREE.InstancedBufferGeometry();
    g.index = this.box.index;
    g.setAttribute('position', this.box.attributes.position);
    g.setAttribute('normal', this.box.attributes.normal);
    g.setAttribute('aBox', new THREE.InstancedBufferAttribute(put(B, 4, Float32Array), 4));
    g.setAttribute('aTurn', new THREE.InstancedBufferAttribute(put(T, 3, Float32Array), 3));
    g.setAttribute('aCol', new THREE.InstancedBufferAttribute(put(C, 3, Uint8Array), 3, true));
    g.setAttribute('aTile', new THREE.InstancedBufferAttribute(put(K, 2, Uint8Array), 2));
    g.instanceCount = c.n = n;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(c.x, top / 2, c.z), CH * 0.75 + 60);
    c.mesh = new THREE.Mesh(g, this.mat);
    c.mesh.matrixAutoUpdate = false;
    this.group.add(c.mesh);
  }

  /** `live` is the full tiles standing (src/world/cityrender.js); builds up to `budget` chunks. */
  update(x, z, live, budget = 1) {
    let dirty = false;
    for (const c of this.chunks.values()) {
      const d = Math.hypot(c.x - x, c.z - z),
        on = d < REACH;
      if (on && !c.mesh && (d < 1300 || budget-- > 0)) this._build(c); // the ones round the camera at once, the rest in turn
      if (!c.mesh) continue;
      let gone = 0;
      if (on)
        for (const t of c.tiles) {
          const i = (t.tz - this.z0) * GRID + t.tx - this.x0,
            v = live.has(t.tx + ',' + t.tz) ? 255 : 0;
          if (v) gone++;
          if (this.tiles[i] !== v) {
            this.tiles[i] = v;
            dirty = true;
          }
        }
      c.mesh.visible = on && gone < c.tiles.length;
      if (c.n) c.mesh.geometry.instanceCount = Math.ceil(c.n * (d < 1100 ? 1 : d < 1900 ? 0.6 : 0.35));
    }
    if (dirty) this.tex.needsUpdate = true;
  }
}
