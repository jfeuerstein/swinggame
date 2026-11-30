// Turns building prisms into merged meshes.  Tall buildings (the skyline) are
// built once in big chunks and are always visible; everything else streams in
// around the player one 256 m tile at a time.
//
// The look is a screen print: every face is one of three flat inks (sunlit,
// glancing, shadow), and each building takes a single haze step from its
// distance, so the skyline reads as stacked paper layers.
import * as THREE from 'three';
import { TALL } from './citydata.js';
import { INK_GLSL } from './sky.js';
import { makeLineMaterial, buildLineGeometry } from './inklines.js';

const VERT = /* glsl */ `
attribute vec4 aInfo; attribute vec2 aCenter;
uniform float uFogDensity;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec4 vInfo; varying float vHaze;
void main(){
  vUv = uv; vN = normal; vInfo = aInfo;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  // one haze value for the whole building, measured from its footprint centre
  float fd = distance(cameraPosition.xz, aCenter) * uFogDensity;
  vHaze = 1.0 - exp(-fd * fd);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec4 vInfo; varying float vHaze;
${INK_GLSL}
void main(){
  // per-building constants are rounded so interpolation jitter cannot leak into the hashes
  float style = floor(vInfo.x + .5);
  float seed = (floor(vInfo.y + .5) + floor(vInfo.z + .5) * 256.0) / 65535.0;
  float s2 = fract(seed * 37.73), s3 = fract(seed * 91.17);
  vec3 N = normalize(vN);
  float haze = layered(vHaze);
  float detail = 1.0 - smoothstep(.12, .55, vHaze);      // far layers print as plain silhouettes
  vec3 col;
  if (N.y > 0.5) {
    // roofs: the lightest ink, so every block has a crisp top edge
    col = mix(mix(uLit, uLow, .4), uHalf, .1 + .14 * s2);
    if (style > 5.5) col = style < 6.5 ? mix(uHalf, uDeep, .45) : mix(uHalf, uLow, .3);
    if (style > 3.5 && style < 4.5) col = mix(uLow, uAccent, .35);
    if (style < 3.5) {
      // a roof is a material, not a blank: tar seams in a per-building direction and gravel up close
      float ang = s2 * 1.5708;
      vec2 r = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * vUv;
      float per = 5.0 + s3 * 4.0;
      float fw = fwidth(r.x / per);
      float near = 1.0 - smoothstep(.04, .3, fw);
      float seam = 1.0 - smoothstep(.0, fw * 1.5 + .004, abs(fract(r.x / per) - .5) - .484);
      float cross_ = 1.0 - smoothstep(.0, fw * 1.5 + .004, abs(fract(r.y / (per * 1.7)) - .5) - .49);
      col = mix(col, mix(col, uShade, .4), max(seam, cross_ * step(.5, fract(floor(r.x / per) * .5))) * near * .75);
      // gravel: a loose stipple of the next ink down, in world space so it never swims
      vec2 gg = vUv / .55; vec2 gid = floor(gg);
      float gd = length(fract(gg) - .5 - (vec2(hash(gid), hash(gid + 5.0)) - .5) * .5);
      float gnear = 1.0 - smoothstep(.02, .09, fwidth(gg.x));
      col = mix(col, mix(col, uShade, .35), (1.0 - smoothstep(.07, .1, gd)) * step(.5, hash(gid + seed)) * gnear * .6);
      if (s3 > .72) col = mix(col, uHalf, .22);               // some roofs are freshly tarred
          }
  } else {
    // three-step light: which ink this face prints in
    float ndl = dot(N, uSunDir);
    float band = ndl > .42 ? 2.0 : ndl > -.05 ? 1.0 : 0.0;
    vec3 tone = band > 1.5 ? uLit : band > .5 ? uHalf : uShade;
    vec3 under = band > 1.5 ? uHalf : band > .5 ? uShade : uDeep;   // the next ink down, for windows
    // families of buildings lean toward different inks so neighbours separate
    if (style < .5) tone = mix(tone, under, .10 + .22 * s2);                       // pre-war masonry
    else if (style < 1.5) tone = mix(tone, uLow, .18 * s2);                        // mid-century
    else if (style < 2.5) { tone = mix(tone, uZen, .30 + .2 * s2); under = mix(under, uZen, .35); }   // glass
    else if (style < 3.5) tone = mix(tone, uLow, .10 + .15 * s3);                  // modern low-rise
    else if (style < 4.5) tone = mix(tone, uAccent, .45);                          // spires and crowns
    else if (style < 5.5) tone = mix(tone, uLow, .30);                             // deco landmarks
    else tone = style < 6.5 ? mix(uHalf, uDeep, .35 + .2 * step(.5, fract(vUv.x * 2.2))) : mix(tone, under, .35);
    tone *= .95 + .1 * s3;
    col = tone;

    if (style < 3.5 || (style > 4.5 && style < 5.5)) {
      vec2 cs; vec2 w0; vec2 w1;
      if (style < .5 || style > 4.5) { cs = vec2(2.6 + seed * 1.2, 3.6); w0 = vec2(.30, .10); w1 = vec2(.70, .92); }      // tall slots: reads as deco piers
      else if (style < 1.5) { cs = vec2(3.2 + seed * 1.4, 3.3); w0 = vec2(.16, .30); w1 = vec2(.84, .78); }
      else if (style < 2.5) { cs = vec2(1.7 + s3 * 1.3, 3.9); w0 = vec2(.07, .16); w1 = vec2(.93, .86); }                   // ribbon glazing
      else { cs = vec2(3.2, 3.3); w0 = vec2(.2, .26); w1 = vec2(.8, .8); }
      vec2 g = vUv / cs; vec2 id = floor(g); vec2 f = fract(g);
      vec2 fw = fwidth(g);
      float lod = smoothstep(.10, .5, max(fw.x, fw.y));
      vec2 aa = fw * .75 + .001;
      float win = smoothstep(w0.x - aa.x, w0.x + aa.x, f.x) * smoothstep(w1.x + aa.x, w1.x - aa.x, f.x)
                * smoothstep(w0.y - aa.y, w0.y + aa.y, f.y) * smoothstep(w1.y + aa.y, w1.y - aa.y, f.y);
      float cover = max(0.0, (w1.x - w0.x) * (w1.y - w0.y));
      win = mix(win, cover, lod);
      float hsh = hash(id + seed * 71.0);
      // lit windows are the one accent ink of the print.  They come in runs along a floor, and
      // some buildings are mostly awake while others are mostly dark, so a tower reads as lives, not confetti
      float litP = uNight * mix(.13, .22, step(1.5, style) * step(style, 2.5));
      float awake = .3 + 1.4 * s3;
      float runW = 2.0 + floor(s2 * 4.0);
      float run = hash(vec2(floor(id.x / runW), id.y) + seed * 13.0);
      float lit = mix(step(1.0 - litP * awake * 1.35, run) * step(.2, hsh), litP * awake, lod);
      col = mix(tone, mix(under, tone, .25), win * detail * .9);
      vec3 lamp = mix(uAccent, uDisc, step(.9, hsh) * .7);          // a few rooms burn whiter
      col = mix(col, lamp, win * lit * mix(1.0, .55, haze));
      // street level: a band of shopfronts, glowing after dark
      float shop = (1.0 - smoothstep(4.3, 4.5, vUv.y)) * step(vW.y, 6.0) * detail;
      if (shop > 0.0) {
        vec2 sg = vec2(vUv.x / 4.6, vUv.y / 4.4); vec2 sf = fract(sg);
        float sh = hash(floor(sg) + seed * 13.0);
        float sw = step(.1, sf.x) * step(sf.x, .9) * step(.12, sf.y) * step(sf.y, .64);
        sw = mix(sw, .5, lod);
        // by day the glass takes the next ink down with a slanted sky reflection; after dark it is dark or lit
        vec3 glassDay = mix(mix(under, uZen, .3), uLow, step(.5, fract((sf.x + sf.y * .7) * 1.6 + sh)) * .2);
        vec3 glassC = mix(glassDay, mix(uDeep, uAccent, step(.45, sh) * .9), smoothstep(.3, .8, uNight));
        // awnings in the print's inks, half of them striped; a sign band above
        vec3 awA = sh < .3 ? uAccent : sh < .55 ? uHalf : sh < .8 ? uShade : uLit;
        vec3 awn = mix(awA, uLow, step(.5, fract(sf.x * 7.0)) * step(.5, fract(sh * 7.3)) * .85);
        vec3 pier = mix(tone, under, .3);
        vec3 sc = sf.y > .84 ? mix(uDeep, tone, .35) : sf.y > .66 ? awn : sf.y < .12 ? mix(pier, uDeep, .4) : mix(pier, glassC, sw);
        col = mix(col, sc, shop);
      }
    }
    // a flat band of shadow at the foot of the canyon grounds every block
    col = mix(col, uDeep, (1.0 - smoothstep(0.0, 9.0, vW.y)) * .22 * detail);
  }
  col = mix(col, uHaze, haze * .94);
  gl_FragColor = vec4(printGrain(col), 1.0);
  #include <colorspace_fragment>
}`;

export function makeBuildingMaterial(env) {
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: env.uniforms });
}

const _v2pool = [];
function v2(i) { return _v2pool[i] || (_v2pool[i] = new THREE.Vector2()); }

/** Build one merged geometry for a list of prisms. */
export function buildPrismGeometry(prisms) {
  let nv = 0, ni = 0;
  for (const p of prisms) { nv += p.n * 4 + p.n; ni += p.n * 6 + (p.n - 2) * 3; }
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const nrm = new Int8Array(nv * 3), info = new Uint8Array(nv * 4), ctr = new Float32Array(nv * 2);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, ii = 0;
  let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9, maxy = 0;
  for (const p of prisms) {
    const { pts, n, y0, y1, style, seed } = p;
    const s0 = seed & 255, s1 = seed >> 8, v0 = v;
    const ccx = p.cx !== undefined ? p.cx : (p.minx + p.maxx) / 2, ccz = p.cz !== undefined ? p.cz : (p.minz + p.maxz) / 2;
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
    for (let k = v0; k < v; k++) { ctr[k * 2] = ccx; ctr[k * 2 + 1] = ccz; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3, true));
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4, false));
  g.setAttribute('aCenter', new THREE.BufferAttribute(ctr, 2));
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
 * Decorative rooftop furniture for a tile: stair bulkheads, the wooden water tanks
 * that define the New York roofscape, air-handling units, skylights and masts.
 * Deterministic per building, and only placed where the roof is really flat.
 */
export function roofClutter(prisms, city) {
  const out = [];
  for (const p of prisms) {
    if (p.style > 3 || p.y1 < 10 || p.y1 > 170 || p.y0 > 0) continue;
    const w = p.maxx - p.minx, d = p.maxz - p.minz;
    if (w < 8 || d < 8) continue;
    const y = p.y1, s = p.seed;
    let r = s * 9301 + 49297;
    const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    const flat = (x, z, e) => city.heightAt(x - e, z - e) === y && city.heightAt(x + e, z + e) === y && city.heightAt(x + e, z - e) === y && city.heightAt(x - e, z + e) === y;
    const spot = (e) => { for (let k = 0; k < 6; k++) { const x = p.minx + w * (0.15 + 0.7 * rnd()), z = p.minz + d * (0.15 + 0.7 * rnd()); if (flat(x, z, e)) return { x, z }; } return null; };
    // stair bulkhead
    const bh = spot(2.6);
    if (bh) out.push(_rect(bh.x, bh.z, 1.9, 2.3, y, y + 2.9, 7, s));
    // cedar water tank on a steel stand: pre-war and mid-century roofs
    if (p.style <= 1 && y > 17 && y < 90 && s % 5 < 3) {
      const t = spot(2.0);
      if (t) {
        out.push(_rect(t.x, t.z, 1.25, 1.25, y, y + 3.0, 4, s));
        out.push(_oct(t.x, t.z, 1.75, y + 3.0, y + 6.4, 6, s));
        out.push(_oct(t.x, t.z, 1.15, y + 6.4, y + 7.0, 6, s));
      }
    }
    // air-handling units, more of them on bigger roofs
    const units = Math.min(4, Math.floor((w * d) / 260));
    for (let k = 0; k < units; k++) { const u = spot(1.4); if (u) out.push(_rect(u.x, u.z, 0.9 + rnd() * 0.6, 0.7 + rnd() * 0.4, y, y + 1.0 + rnd() * 0.5, 7, s + k)); }
    // skylights on older roofs
    if (p.style <= 1 && rnd() < 0.5) { const k = spot(1.6); if (k) out.push(_rect(k.x, k.z, 1.3, 0.8, y, y + 0.45, 2, s)); }
    // a mast on taller buildings
    if (y > 55 && rnd() < 0.45) { const m = spot(0.4); if (m) out.push(_rect(m.x, m.z, 0.12, 0.12, y, y + 5 + rnd() * 6, 4, s)); }
  }
  return out;
}

export class CityRenderer {
  constructor(city, scene, env) {
    this.city = city; this.scene = scene;
    this.material = makeBuildingMaterial(env);
    this.lineMaterial = makeLineMaterial(env);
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
    for (const list of buckets.values()) this.group.add(this._mesh(list));
  }

  /** Building mesh for a list of prisms, with its ink linework as a child. */
  _mesh(list) {
    const geo = buildPrismGeometry(list);
    const m = new THREE.Mesh(geo, this.material);
    m.matrixAutoUpdate = false;
    const lg = buildLineGeometry(list);
    lg.boundingSphere = geo.boundingSphere;
    const lines = new THREE.Mesh(lg, this.lineMaterial);
    lines.matrixAutoUpdate = false;
    m.add(lines);
    m.userData.lines = lines;
    return m;
  }

  /** Call every frame with the focus position; builds `budget` tiles (up to four times that when they come cheap). */
  update(x, z, budget = 1) {
    // linework has thinned to nothing in the far haze layers, so far chunks skip its draw call
    for (const m of this.group.children) {
      const l = m.userData && m.userData.lines;
      if (l) { const b = m.geometry.boundingSphere; l.visible = Math.hypot(b.center.x - x, b.center.z - z) - b.radius < 2300; }
    }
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
          this.group.remove(mesh); mesh.geometry.dispose(); for (const c of mesh.children || []) c.geometry.dispose(); this.live.delete(key);
        }
      }
    }
    // at least `budget` tiles, then more while the frame still has a couple of milliseconds to spare
    let built = 0;
    const t0 = performance.now();
    while (this.queue.length && (built < budget || (built < budget * 4 && performance.now() - t0 < 2.5))) {
      const { key } = this.queue.shift();
      if (this.live.has(key)) continue;
      const tile = this.city.tiles.get(key);
      const low = tile.prisms.filter((p) => p.y1 <= TALL);
      if (!low.length) { this.live.set(key, Object.assign(new THREE.Object3D(), { userData: tile, geometry: { dispose() {} } })); continue; }
      const mesh = this._mesh(low.concat(roofClutter(low, this.city)));
      mesh.userData = tile;
      this.group.add(mesh);
      this.live.set(key, mesh);
      built++;
    }
    return this.queue.length;
  }

  /** Synchronously build everything around a point (used behind loading screens). */
  warm(x, z, radius = this.radius) {
    const full = this.radius;
    this.radius = radius; this._lastTx = 1e9;
    let guard = 0;
    while (this.update(x, z, 8) > 0 && guard++ < 200);
    this.radius = full; this._lastTx = 1e9;          // the next frame queues the rest of the full radius to stream in
  }
}
