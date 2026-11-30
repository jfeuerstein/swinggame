// Turns building prisms into merged meshes.  Tall buildings (the skyline) are
// built once in big chunks and are always visible; everything else streams in
// around the player one 256 m tile at a time.
import * as THREE from 'three';
import { TALL } from './citydata.js';

const VERT = /* glsl */ `
attribute vec4 aInfo;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec4 vInfo; varying float vDepth;
void main(){
  vUv = uv; vN = normal; vInfo = aInfo;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSunDir, uSunCol, uSkyCol, uGndCol, uFogCol, uFogCol2;
uniform float uFogDensity, uNight, uTime;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec4 vInfo; varying float vDepth;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  // per-building constants are rounded so interpolation jitter cannot leak into the hashes
  float style = floor(vInfo.x + .5);
  float seed = (floor(vInfo.y + .5) + floor(vInfo.z + .5) * 256.0) / 65535.0;
  float s2 = fract(seed * 37.73), s3 = fract(seed * 91.17);
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  vec3 col; float emis = 0.0; vec3 emisCol = vec3(1.0, .78, .45);
  float spec = 0.0; float lodE = 0.0;
  if (N.y > 0.5) {
    // roofs: tar / gravel / pale membrane
    col = mix(vec3(.20,.20,.22), vec3(.42,.40,.38), s2);
    if (s3 > .8) col = vec3(.62,.63,.64);
    if (style > 5.5) col = style < 6.5 ? vec3(.30,.22,.16) : vec3(.34,.33,.33);
    if (style > 3.5 && style < 4.5) col = vec3(.55,.57,.6);
    float n = hash(floor(vW.xz * .5));
    col *= .92 + .16 * n;
  } else {
    vec3 wall; vec3 glass = vec3(.07,.10,.14);
    vec2 cs; vec2 w0; vec2 w1; float glassy = 0.0;
    if (style < 0.5) {            // pre-war masonry
      wall = s2 < .30 ? mix(vec3(.47,.24,.18), vec3(.58,.33,.24), s3)
           : s2 < .55 ? mix(vec3(.62,.54,.42), vec3(.74,.67,.55), s3)
           : s2 < .78 ? mix(vec3(.38,.30,.26), vec3(.50,.42,.36), s3)
           : mix(vec3(.72,.70,.66), vec3(.82,.79,.72), s3);
      cs = vec2(2.5 + seed * 1.3, 3.5); w0 = vec2(.26,.22); w1 = vec2(.74,.80);
    } else if (style < 1.5) {     // mid-century
      wall = s2 < .4 ? mix(vec3(.66,.63,.58), vec3(.78,.76,.72), s3)
           : s2 < .7 ? mix(vec3(.55,.36,.28), vec3(.66,.48,.38), s3)
           : mix(vec3(.42,.44,.47), vec3(.56,.58,.60), s3);
      cs = vec2(3.0 + seed * 1.6, 3.3); w0 = vec2(.14,.28); w1 = vec2(.86,.78);
    } else if (style < 2.5) {     // modern glass curtain wall
      wall = s2 < .5 ? vec3(.16,.19,.23) : mix(vec3(.55,.58,.62), vec3(.25,.3,.34), s3);
      glass = s2 < .33 ? vec3(.10,.22,.32) : s2 < .66 ? vec3(.08,.20,.24) : vec3(.12,.16,.24);
      cs = vec2(1.5 + s3 * 1.5, 3.9); w0 = vec2(.06,.10); w1 = vec2(.94,.93); glassy = 1.0;
    } else if (style < 3.5) {     // modern low-rise
      wall = s2 < .5 ? mix(vec3(.70,.69,.66), vec3(.80,.78,.74), s3) : mix(vec3(.50,.32,.26), vec3(.36,.38,.42), s3);
      cs = vec2(3.2, 3.3); w0 = vec2(.16,.24); w1 = vec2(.84,.82);
    } else if (style > 5.5) {     // rooftop clutter: 6 = wooden water tank, 7 = stair / lift bulkhead
      wall = style < 6.5 ? mix(vec3(.36,.25,.17), vec3(.46,.33,.22), s3) * (.86 + .14 * step(.5, fract(vUv.x * 2.2))) : mix(vec3(.44,.42,.40), vec3(.58,.50,.44), s3);
      cs = vec2(50.0, 50.0); w0 = vec2(2.0); w1 = vec2(2.0);
    } else if (style < 4.5) {     // spires / crowns
      wall = vec3(.62,.66,.70); cs = vec2(50.0, 50.0); w0 = vec2(2.0); w1 = vec2(2.0);
      spec = .6;
    } else {                      // art-deco limestone landmarks
      wall = vec3(.74,.71,.64);
      cs = vec2(2.6, 3.7); w0 = vec2(.30,.14); w1 = vec2(.70,.90);
    }
    vec2 g = vUv / cs; vec2 id = floor(g); vec2 f = fract(g);
    vec2 fw = fwidth(g);
    float lod = smoothstep(.10, .55, max(fw.x, fw.y)); lodE = lod;
    vec2 aa = fw * .75 + .001;
    float win = smoothstep(w0.x - aa.x, w0.x + aa.x, f.x) * smoothstep(w1.x + aa.x, w1.x - aa.x, f.x)
              * smoothstep(w0.y - aa.y, w0.y + aa.y, f.y) * smoothstep(w1.y + aa.y, w1.y - aa.y, f.y);
    float avgW = max(0.0, (w1.x - w0.x) * (w1.y - w0.y));
    win = mix(win, avgW, lod);
    // street level: storefront band
    float shop = (1.0 - smoothstep(4.2, 4.6, vUv.y)) * step(style, 3.5) * step(vW.y, 6.0);
    float h = hash(id + seed * 71.0);
    float litP = mix(.0, mix(.22, .34, glassy), uNight);
    float lit = mix(step(1.0 - litP, h), litP, lod);
    // glass: fake sky reflection, brighter toward the top and at grazing angles
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 refl = mix(uFogCol2, uSkyCol * 1.25, clamp(.35 + V.y * -.6 + vUv.y * .0012, 0.0, 1.0));
    vec3 gcol = mix(glass, refl, .28 + fres * .55 + glassy * .12);
    gcol *= .85 + .3 * mix(h, .5, lod);
    // sun glint on glass facing the sun
    vec3 R = reflect(-V, N);
    float gl = pow(max(dot(R, uSunDir), 0.0), 24.0);
    spec += win * gl * (.5 + glassy);
    col = mix(wall, gcol, win);
    // floor / mullion lines for curtain walls
    if (glassy > .5) col = mix(col, wall, (1.0 - lod) * (1.0 - smoothstep(.0, .06, f.y)) * .8);
    vec3 warm = mix(vec3(1.0,.74,.42), vec3(.80,.90,1.0), step(.82, fract(h * 7.3)));
    emis = win * lit * (.55 + .6 * fract(h * 3.1));
    emisCol = warm;
    if (shop > 0.0) {
      vec2 sg = vec2(vUv.x / 4.5, vUv.y / 4.4); vec2 sf = fract(sg);
      float sw = step(.08, sf.x) * step(sf.x, .92) * step(.12, sf.y) * step(sf.y, .78);
      sw = mix(sw, .55, lod);
      float sh = hash(floor(sg) + seed * 13.0);
      vec3 shopCol = mix(vec3(.10,.12,.14), vec3(.95,.80,.55) * (.35 + .65 * sh), .25 + .75 * uNight);
      vec3 awn = mix(wall * .55, vec3(.50,.14,.12), step(.6, sh) * .7);
      col = mix(col, mix(awn, shopCol, sw), shop);
      emis = mix(emis, sw * (.25 + .75 * sh) * uNight, shop);
    }
  }
  // lighting: warm key + sky/ground hemisphere + canyon occlusion near street level
  float ndl = max(dot(N, uSunDir), 0.0);
  float hemi = N.y * .5 + .5;
  float occ = mix(.50, 1.0, smoothstep(0.0, 42.0, vW.y));
  vec3 amb = mix(uGndCol, uSkyCol, hemi) * occ;
  vec3 lit = col * (amb + uSunCol * ndl * mix(.72, 1.0, occ));
  lit += uSunCol * spec * .9;
  lit += emisCol * emis * mix(1.3, .8, lodE);
  // distance + height fog
  float fd = vDepth * uFogDensity;
  float fog = 1.0 - exp(-fd * fd);
  fog *= mix(1.0, .55, smoothstep(60.0, 420.0, vW.y));
  vec3 fc = mix(uFogCol, uFogCol2, smoothstep(0.0, 300.0, vW.y));
  // lit windows punch through the haze a little so the night skyline sparkles
  lit = mix(lit, fc, clamp(fog, 0.0, 1.0) * (1.0 - .35 * emis * uNight));
  gl_FragColor = vec4(lit, 1.0);
  #include <colorspace_fragment>
}`;

export function makeBuildingMaterial(env) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms: env.uniforms,
  });
}

const _v2pool = [];
function v2(i) { return _v2pool[i] || (_v2pool[i] = new THREE.Vector2()); }

/** Build one merged geometry for a list of prisms. */
export function buildPrismGeometry(prisms) {
  let nv = 0, ni = 0;
  for (const p of prisms) { nv += p.n * 4 + p.n; ni += p.n * 6 + (p.n - 2) * 3; }
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const nrm = new Int8Array(nv * 3), info = new Uint8Array(nv * 4);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, ii = 0;
  let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9, maxy = 0;
  for (const p of prisms) {
    const { pts, n, y0, y1, style, seed } = p;
    const s0 = seed & 255, s1 = seed >> 8;
    if (p.minx < minx) minx = p.minx; if (p.maxx > maxx) maxx = p.maxx;
    if (p.minz < minz) minz = p.minz; if (p.maxz > maxz) maxz = p.maxz;
    if (y1 > maxy) maxy = y1;
    let u = (seed % 7) * 0.61;
    for (let a = 0; a < n; a++) {
      const b = (a + 1) % n;
      const ax = pts[a * 2], az = pts[a * 2 + 1], bx = pts[b * 2], bz = pts[b * 2 + 1];
      const ex = bx - ax, ez = bz - az, len = Math.hypot(ex, ez) || 1;
      const nx = Math.round((ez / len) * 127), nz = Math.round((-ex / len) * 127);
      // snap window columns so they never straddle a corner
      const u0 = u, u1 = u + len;
      const o = v * 3, t = v * 2, f = v * 4, m = v * 3;
      pos[o] = ax; pos[o + 1] = y0; pos[o + 2] = az;
      pos[o + 3] = bx; pos[o + 4] = y0; pos[o + 5] = bz;
      pos[o + 6] = bx; pos[o + 7] = y1; pos[o + 8] = bz;
      pos[o + 9] = ax; pos[o + 10] = y1; pos[o + 11] = az;
      uv[t] = u0; uv[t + 1] = y0; uv[t + 2] = u1; uv[t + 3] = y0; uv[t + 4] = u1; uv[t + 5] = y1; uv[t + 6] = u0; uv[t + 7] = y1;
      for (let k = 0; k < 4; k++) {
        nrm[m + k * 3] = nx; nrm[m + k * 3 + 1] = 0; nrm[m + k * 3 + 2] = nz;
        info[f + k * 4] = style; info[f + k * 4 + 1] = s0; info[f + k * 4 + 2] = s1; info[f + k * 4 + 3] = 0;
      }
      idx[ii++] = v; idx[ii++] = v + 2; idx[ii++] = v + 1;
      idx[ii++] = v; idx[ii++] = v + 3; idx[ii++] = v + 2;
      v += 4;
      u = Math.ceil(u1 / 3) * 3;
    }
    // roof
    const contour = [];
    for (let a = 0; a < n; a++) contour.push(v2(a).set(pts[a * 2], pts[a * 2 + 1]));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    const rv = v;
    for (let a = 0; a < n; a++) {
      const o = v * 3, t = v * 2, f = v * 4;
      pos[o] = pts[a * 2]; pos[o + 1] = y1; pos[o + 2] = pts[a * 2 + 1];
      uv[t] = pts[a * 2]; uv[t + 1] = pts[a * 2 + 1];
      nrm[o] = 0; nrm[o + 1] = 127; nrm[o + 2] = 0;
      info[f] = style; info[f + 1] = s0; info[f + 2] = s1; info[f + 3] = 1;
      v++;
    }
    for (const fc of faces) { idx[ii++] = rv + fc[0]; idx[ii++] = rv + fc[2]; idx[ii++] = rv + fc[1]; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3, true));
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4, false));
  g.setIndex(new THREE.BufferAttribute(ii === ni ? idx : idx.subarray(0, ii), 1));
  const cx = (minx + maxx) / 2, cz = (minz + maxz) / 2;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, maxy / 2, cz), Math.hypot(maxx - minx, maxy, maxz - minz) / 2 + 1);
  return g;
}

const _rect = (x, z, w, d, y0, y1, style, seed) => ({ pts: Float32Array.from([x - w, z - d, x + w, z - d, x + w, z + d, x - w, z + d]), n: 4, y0, y1, style, seed, minx: x - w, maxx: x + w, minz: z - d, maxz: z + d });
function _oct(x, z, r, y0, y1, style, seed) {
  const pts = new Float32Array(16);
  for (let i = 0; i < 8; i++) { pts[i * 2] = x + Math.cos(i * 0.7854 + 0.39) * r; pts[i * 2 + 1] = z + Math.sin(i * 0.7854 + 0.39) * r; }
  return { pts, n: 8, y0, y1, style, seed, minx: x - r, maxx: x + r, minz: z - r, maxz: z + r };
}
/**
 * Decorative rooftop furniture for a tile: stair bulkheads and the wooden
 * water tanks that define the New York roofscape.  Deterministic per building.
 */
export function roofClutter(prisms, city) {
  const out = [];
  for (const p of prisms) {
    if (p.style > 1 || p.y1 < 12 || p.y1 > 75 || p.y0 > 0) continue;
    const w = p.maxx - p.minx, d = p.maxz - p.minz;
    if (w < 9 || d < 9) continue;
    const s = p.seed, a = (s % 97) / 97, b = ((s >> 4) % 89) / 89;
    const x = p.cx + (a - 0.5) * w * 0.3, z = p.cz + (b - 0.5) * d * 0.3;
    if (city.heightAt(x - 2.4, z - 2.4) !== p.y1 || city.heightAt(x + 2.4, z + 2.4) !== p.y1 || city.heightAt(x + 2.4, z - 2.4) !== p.y1 || city.heightAt(x - 2.4, z + 2.4) !== p.y1) continue;
    out.push(_rect(x, z, 1.9, 2.3, p.y1, p.y1 + 2.9, 7, s));
    if (p.style === 0 && p.y1 > 17 && s % 5 < 3) {
      const tx = x + (s % 2 ? 4.6 : -4.6), tz = z + (((s >> 3) % 3) - 1) * 1.5;
      if (city.heightAt(tx - 1.8, tz - 1.8) === p.y1 && city.heightAt(tx + 1.8, tz + 1.8) === p.y1) {
        out.push(_rect(tx, tz, 1.25, 1.25, p.y1, p.y1 + 3.0, 4, s));          // steel stand
        out.push(_oct(tx, tz, 1.75, p.y1 + 3.0, p.y1 + 6.4, 6, s));         // cedar tank
        out.push(_oct(tx, tz, 1.15, p.y1 + 6.4, p.y1 + 7.0, 6, s));         // conical cap
      }
    }
  }
  return out;
}

export class CityRenderer {
  constructor(city, scene, env) {
    this.city = city; this.scene = scene;
    this.material = makeBuildingMaterial(env);
    this.group = new THREE.Group(); this.group.name = 'city';
    scene.add(this.group);
    this.live = new Map();      // key -> mesh
    this.queue = [];
    this.radius = 1300;
    this._lastTx = 1e9; this._lastTz = 1e9;
    this._buildSkyline();
  }

  _buildSkyline() {
    const CH = 1024;
    const buckets = new Map();
    for (const p of this.city.prisms) {
      if (p.y1 <= TALL) continue;
      const k = Math.floor(p.cx / CH) + ',' + Math.floor(p.cz / CH);
      let b = buckets.get(k);
      if (!b) buckets.set(k, (b = []));
      b.push(p);
    }
    for (const list of buckets.values()) {
      const m = new THREE.Mesh(buildPrismGeometry(list), this.material);
      m.matrixAutoUpdate = false;
      this.group.add(m);
    }
  }

  /** Call every frame with the focus position; builds at most `budget` tiles. */
  update(x, z, budget = 1) {
    const ts = this.city.tileSize;
    const tx = Math.floor(x / ts), tz = Math.floor(z / ts);
    if (tx !== this._lastTx || tz !== this._lastTz) {
      this._lastTx = tx; this._lastTz = tz;
      const R = Math.ceil(this.radius / ts);
      const want = [];
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
        const d = Math.hypot(a, b) * ts;
        if (d > this.radius) continue;
        const key = (tx + a) + ',' + (tz + b);
        if (!this.live.has(key) && this.city.tiles.has(key)) want.push({ key, d });
      }
      want.sort((p, q) => p.d - q.d);
      this.queue = want;
      // drop far tiles
      const drop = this.radius + ts * 2;
      for (const [key, mesh] of this.live) {
        const t = mesh.userData;
        if (Math.hypot((t.tx + .5) * ts - x, (t.tz + .5) * ts - z) > drop) {
          this.group.remove(mesh); mesh.geometry.dispose(); this.live.delete(key);
        }
      }
    }
    let built = 0;
    while (this.queue.length && built < budget) {
      const { key } = this.queue.shift();
      if (this.live.has(key)) continue;
      const tile = this.city.tiles.get(key);
      const low = tile.prisms.filter((p) => p.y1 <= TALL);
      if (!low.length) { this.live.set(key, Object.assign(new THREE.Object3D(), { userData: tile, geometry: { dispose() {} } })); continue; }
      const mesh = new THREE.Mesh(buildPrismGeometry(low.concat(roofClutter(low, this.city))), this.material);
      mesh.matrixAutoUpdate = false;
      mesh.userData = tile;
      this.group.add(mesh);
      this.live.set(key, mesh);
      built++;
    }
    return this.queue.length;
  }

  /** Synchronously build everything around a point (used behind loading screens). */
  warm(x, z) {
    this._lastTx = 1e9;
    let guard = 0;
    while (this.update(x, z, 8) > 0 && guard++ < 200);
  }
}
