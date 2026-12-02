// The great bridges: Brooklyn, Manhattan, Williamsburg, Queensboro and the George Washington.
//
// Each one is built from its real numbers (main span, tower height, deck clearance) along its real
// alignment, as two things that are kept in step:
//   - what you see: towers extruded from a face profile (pointed stone arches, steel portals), decks,
//     cables, suspenders and stays, drawn in the print's inks with the same linework as the buildings
//   - what you can touch: plain prisms added to the city's collision grid, so lines attach to the
//     towers and decks, you can run up a tower, stand on its top, or walk the roadway out over the river
//
// The far ends stop at their anchorages: the other boroughs are scenery.
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';
import { makeLineMaterial, lineGeometry } from './inklines.js';

// `at` is the middle of the river crossing (lat, lon); `dir` is the deck's heading in world space, away from
// Manhattan (fitted from the bridge's own centreline in the street data); lengths are metres.
const SPECS = [
  { id: 'brooklyn', name: 'Brooklyn Bridge', at: [40.7057, -73.9964], dir: [0.9606, 0.2778], shift: -60, type: 'stone',
    main: 486, side: 284, towerH: 84, deckY: 40, thick: 3, w: 26, approach: 535, cables: [-12.6, -3.2, 3.2, 12.6], stays: true,
    tower: [0.72, 0.64, 0.52], steel: [0.47, 0.44, 0.42] },
  { id: 'manhattan', name: 'Manhattan Bridge', at: [40.7070, -73.9905], dir: [0.7924, 0.6101], shift: -12, type: 'steel',
    main: 448, side: 221, towerH: 102, deckY: 41, thick: 6, w: 36, approach: 679, cables: [-19, 19], leg: 5, depth: 9,
    tower: [0.33, 0.47, 0.60], steel: [0.33, 0.47, 0.60] },
  { id: 'williamsburg', name: 'Williamsburg Bridge', at: [40.7135, -73.9725], dir: [0.9944, -0.1055], shift: 40, type: 'lattice',
    main: 488, side: 182, towerH: 102, deckY: 41, thick: 7, w: 36, approach: 787, cables: [-19.5, 19.5], leg: 7, depth: 12,
    tower: [0.56, 0.55, 0.56], steel: [0.56, 0.55, 0.56] },
  { id: 'queensboro', name: 'Queensboro Bridge', at: [40.7570, -73.9547], dir: [0.9999, 0.0132], shift: 0, type: 'cantilever',
    piers: [-375, -60, 125, 400], start: -518, end: 540, towerH: 107, deckY: 40, thick: 9, w: 30, approach: 315, leg: 4.5, depth: 10,
    tower: [0.60, 0.50, 0.38], steel: [0.60, 0.50, 0.38] },
  { id: 'gw', name: 'George Washington Bridge', at: [40.8517, -73.9527], dir: [-0.9676, 0.2524], shift: 57, type: 'lattice',
    main: 1067, side: 186, towerH: 184, deckY: 65, thick: 9, w: 36, approach: 480, cables: [-19.5, 19.5], leg: 11, depth: 15, arch: 0.6,
    tower: [0.62, 0.65, 0.68], steel: [0.62, 0.65, 0.68] },
];
export const STONE = [0.70, 0.64, 0.55];
export const K = { stone: 0, steel: 1, lattice: 2, road: 3, truss: 4, girder: 5, cable: 6 };
const WATER = -2;

const VERT = /* glsl */ `
attribute vec3 aCol; attribute float aKind; attribute float aAux; attribute vec2 aCenter;
uniform float uFogDensity;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec3 vCol; varying float vKind; varying float vAux; varying float vHaze;
void main(){
  vUv = uv; vN = normal; vCol = pow(aCol, vec3(2.2)); vKind = aKind; vAux = aAux;
  vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;
  // one haze step per piece (a tower, a stretch of deck), like the buildings
  float fd = distance(cameraPosition.xz, aCenter) * uFogDensity;
  vHaze = 1.0 - exp(-fd * fd);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */ `precision highp float;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec3 vCol; varying float vKind; varying float vAux; varying float vHaze;
${INK_GLSL}
vec3 grade(vec3 alb, float band){
  vec3 inkc = band > 1.5 ? uLit : band > .5 ? uHalf : uShade;
  float lv = band > 1.5 ? 1.0 : band > .5 ? .8 : .58;
  float sat = max(alb.r, max(alb.g, alb.b)) - min(alb.r, min(alb.g, alb.b));
  float k = (band > 1.5 ? .40 : band > .5 ? .50 : .60) + .3 * uNight + .16 * (1.0 - smoothstep(.05, .3, sat));
  return mix(alb * lv, inkc, clamp(k, 0.0, .9));
}
float lineAt(float v, float halfW, float fw){ return 1.0 - smoothstep(halfW, halfW + fw + .001, abs(fract(v) - .5)); }
void main(){
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  float kind = floor(vKind + .5);
  float ndl = dot(N, uSunDir);
  float band = N.y > .5 ? 2.0 : N.y < -.5 ? 0.0 : ndl > .42 ? 2.0 : ndl > -.05 ? 1.0 : 0.0;
  float haze = layered(vHaze);
  float detail = 1.0 - smoothstep(.12, .5, vHaze);
  vec3 col = grade(vCol, band);
  vec2 fw = fwidth(vUv);
  if (kind < .5) {
    // dressed stone: courses with staggered joints
    float cy = vUv.y / 1.6, row = floor(cy);
    float joint = max(lineAt(cy + .5, .03, fw.y / 1.6), lineAt(vUv.x / 3.4 + .5 * mod(row, 2.0) + .5, .014, fw.x / 3.4));
    col = mix(col, mix(col, uDeep, .32), joint * detail * (1.0 - smoothstep(.15, .5, fw.y)));
  } else if (kind < 1.5) {
    // painted steel plate: a seam every few metres
    col = mix(col, mix(col, uDeep, .28), lineAt(vUv.y / 4.0 + .5, .012, fw.y / 4.0) * detail * (1.0 - smoothstep(.1, .4, fw.y)));
  } else if (kind < 2.5) {
    // latticed steel: X bracing in every panel, the recess behind it a step darker
    vec2 g = vUv / 7.0, f = fract(g); vec2 gf = fw / 7.0;
    float w = .055, e = max(gf.x, gf.y) * 1.2 + .005;
    float member = max(1.0 - smoothstep(w, w + e, min(abs(f.x - f.y), abs(f.x + f.y - 1.0)) * .7071),
                       1.0 - smoothstep(w * .9, w * .9 + e, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y))));
    float lod = smoothstep(.12, .45, max(gf.x, gf.y));
    col = mix(mix(col, uDeep, .5), col, mix(member, .55, lod));
  } else if (kind < 3.5) {
    // roadway: asphalt, lane dashes, a double centre line, a walkway down each side
    float hw = vAux, ax = abs(vUv.x), lod = smoothstep(260.0, 60.0, distance(cameraPosition, vW)) * detail;
    col = uStreet;
    float lanes = max(2.0, floor((hw * 2.0 - 7.0) / 3.4 + .5)), lw = (hw * 2.0 - 7.0) / lanes;
    float lx = (vUv.x + hw - 3.5) / lw;
    float ln = (1.0 - smoothstep(.07, .12, abs(fract(lx + .5) - .5) * lw)) * step(.5, lx) * step(lx, lanes - .5) * step(.5, fract(vUv.y / 9.0));
    if (abs(lx - lanes * .5) < .3) ln = 0.0;
    col = mix(col, uLow, ln * lod * .8);
    col = mix(col, uAccent, (1.0 - smoothstep(.05, .09, abs(ax - .2))) * lod);
    float walk = step(hw - 3.2, ax);
    vec2 slab = abs(fract(vec2(vUv.x, vUv.y) / 1.6) - .5);
    col = mix(col, mix(uWalk, uShade, smoothstep(.46, .5, max(slab.x, slab.y)) * .35 * lod), walk);
    col = mix(col, uDeep, (1.0 - smoothstep(.1, .22, abs(ax - (hw - 3.2)))) * .7);
    // lamps along the rail after dark
    float lamp = step(length(vec2((fract(vUv.y / 28.0) - .5) * 28.0, ax - (hw - 1.4))), 2.2);
    col = mix(col, uAccent, lamp * uNight * .35 * lod);
  } else if (kind < 4.5) {
    // open truss: chords, posts and diagonals; nothing between them
    float h = max(vAux, 1.0), y = vUv.y * h, bay = 9.0;
    float t = fract(vUv.x / bay), id = floor(vUv.x / bay);
    float tt = mod(id, 2.0) < .5 ? t : 1.0 - t;
    float m = .55;
    float dd = abs(vUv.y - tt) * h / sqrt(1.0 + (h / bay) * (h / bay));
    float cover = max(max(step(h - 1.5, y), step(y, 1.5)), max(step(min(t, 1.0 - t) * bay, m), step(dd, m)));
    float lod = smoothstep(.12, .5, fwidth(vUv.x / bay));
    if (lod < .5 ? cover < .5 : halftone(.42) < .5) discard;
  } else if (kind < 5.5) {
    // plate girders and rails: stiffeners every few metres
    col = mix(col, mix(col, uDeep, .3), lineAt(vUv.x / 2.5, .03, fw.x / 2.5) * detail * (1.0 - smoothstep(.1, .4, fw.x)));
  } else {
    // main cables: after dark a necklace of lamps runs along each one
    col = mix(col, uAccent, step(abs(fract(vUv.x / 16.0) - .5) * 16.0, 1.6) * smoothstep(.3, .8, uNight));
  }
  col = mix(col, uHaze, haze * .94);
  gl_FragColor = vec4(printGrain(col), 1.0);
  #include <colorspace_fragment>
}`;

/** Collects one bridge's triangles, ink lines and collision boxes in the bridge's own frame (s along, u across, y up). */
export class Mesher {
  constructor(cx, cz, dx, dz) {
    this.cx = cx; this.cz = cz; this.dx = dx; this.dz = dz; this.nx = -dz; this.nz = dx;
    this.pos = []; this.nor = []; this.uv = []; this.col = []; this.kind = []; this.aux = []; this.ctr = []; this.idx = [];
    this.lines = []; this.solids = [];
    this.k = 0; this.c = [1, 1, 1]; this.a = 0; this.mx = cx; this.mz = cz;
  }
  P(s, u, y) { return [this.cx + this.dx * s + this.nx * u, y, this.cz + this.dz * s + this.nz * u]; }
  /** What the next faces are made of, and which point their haze layer is measured from. */
  style(kind, col, aux = 0) { this.k = kind; this.c = col; this.a = aux; return this; }
  around(s, u = 0) { const p = this.P(s, u, 0); this.mx = p[0]; this.mz = p[2]; return this; }
  _v(p, n, u, v) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(u, v);
    this.col.push(this.c[0], this.c[1], this.c[2]); this.kind.push(this.k); this.aux.push(this.a); this.ctr.push(this.mx, this.mz);
    return this.pos.length / 3 - 1;
  }
  /** Normal given in the bridge frame (s, u, y). */
  _n(ls, lu, ly) { return [this.dx * ls + this.nx * lu, ly, this.dz * ls + this.nz * lu]; }
  _tri(i0, i1, i2, n) {
    const P = this.pos, ax = P[i1 * 3] - P[i0 * 3], ay = P[i1 * 3 + 1] - P[i0 * 3 + 1], az = P[i1 * 3 + 2] - P[i0 * 3 + 2];
    const bx = P[i2 * 3] - P[i0 * 3], by = P[i2 * 3 + 1] - P[i0 * 3 + 1], bz = P[i2 * 3 + 2] - P[i0 * 3 + 2];
    const f = (ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2];
    if (f >= 0) this.idx.push(i0, i1, i2); else this.idx.push(i0, i2, i1);
  }
  /** A quad from four frame points [s, u, y] with per-corner uvs; wound to face along the normal. */
  quad(pts, nl, uvs) {
    const n = this._n(nl[0], nl[1], nl[2]);
    const i = pts.map((p, k) => this._v(this.P(p[0], p[1], p[2]), n, uvs[k][0], uvs[k][1]));
    this._tri(i[0], i[1], i[2], n); this._tri(i[0], i[2], i[3], n);
  }
  line(a, b) { const p = this.P(a[0], a[1], a[2]), q = this.P(b[0], b[1], b[2]); this.lines.push(p[0], p[1], p[2], q[0], q[1], q[2], this.mx, this.mz); }
  /** A box you can stand on, swing from and run up. */
  solid(s0, s1, u0, u1, y0, y1) {
    if (y1 - y0 < 0.2 || Math.abs(s1 - s0) < 0.2 || Math.abs(u1 - u0) < 0.2) return;
    let c = [this.P(s0, u0, 0), this.P(s1, u0, 0), this.P(s1, u1, 0), this.P(s0, u1, 0)];
    let area = 0; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; area += c[i][0] * c[j][2] - c[j][0] * c[i][2]; }
    if (area < 0) c.reverse();
    const pts = new Float32Array(8); let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9, cx = 0, cz = 0;
    c.forEach((p, i) => { pts[i * 2] = p[0]; pts[i * 2 + 1] = p[2]; minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); minz = Math.min(minz, p[2]); maxz = Math.max(maxz, p[2]); cx += p[0] / 4; cz += p[2] / 4; });
    this.solids.push({ pts, n: 4, y0: Math.max(0, y0), y1, style: 4, seed: 0, minx, maxx, minz, maxz, cx, cz, stamp: 0, id: -1, bridge: true });
  }

  /** A ramp: like solid(), but its top runs from yA at sA to yB at sB, `thick` deep. */
  ramp(sA, sB, yA, yB, hw, thick) {
    this.solid(sA, sB, -hw, hw, Math.min(yA, yB) - thick, Math.max(yA, yB));
    const p = this.solids[this.solids.length - 1], k = (yB - yA) / (sB - sA);
    Object.assign(p, { slope: true, thick, tx: k * this.dx, tz: k * this.dz, ta: yA - k * (sA + this.cx * this.dx + this.cz * this.dz) });
  }

  /**
   * Extrudes a face profile (outline and holes in [u, y]) from s0 to s1: both faces, every side, and ink
   * along the outline and at every real corner.
   */
  extrude(profile, s0, s1, faceKind = this.k, sideKind = this.k) {
    const fix = (ring, ccw) => { let a = 0; for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length; a += ring[i][0] * ring[j][1] - ring[j][0] * ring[i][1]; } return (a > 0) === ccw ? ring : [...ring].reverse(); };
    const outer = fix(profile.outer, true), holes = (profile.holes || []).map((h) => fix(h, true));
    const v2 = (r) => r.map((p) => new THREE.Vector2(p[0], p[1]));
    const faces = THREE.ShapeUtils.triangulateShape(v2(outer), holes.map(v2));
    const all = outer.concat(...holes), keep = this.k;
    this.k = faceKind;
    for (const [s, sign] of [[s0, -1], [s1, 1]]) {
      const n = this._n(sign, 0, 0), base = all.map((p) => this._v(this.P(s, p[0], p[1]), n, p[0], p[1]));
      for (const f of faces) this._tri(base[f[0]], base[f[1]], base[f[2]], n);
    }
    this.k = sideKind;
    const rings = [[outer, 1], ...holes.map((h) => [h, -1])];
    for (const [ring, out] of rings) {
      const m = ring.length;
      for (let i = 0; i < m; i++) {
        const a = ring[i], b = ring[(i + 1) % m], eu = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(eu, ey) || 1;
        const steep = Math.abs(ey) > Math.abs(eu);
        const t = (p) => (steep ? p[1] : p[0]);
        this.quad([[s0, a[0], a[1]], [s1, a[0], a[1]], [s1, b[0], b[1]], [s0, b[0], b[1]]], [0, (ey / L) * out, (-eu / L) * out], [[s0, t(a)], [s1, t(a)], [s1, t(b)], [s0, t(b)]]);
        this.line([s0, a[0], a[1]], [s0, b[0], b[1]]); this.line([s1, a[0], a[1]], [s1, b[0], b[1]]);
        const p = ring[(i + m - 1) % m], pu = a[0] - p[0], py = a[1] - p[1];
        if ((pu * eu + py * ey) / ((Math.hypot(pu, py) || 1) * L) < 0.8) this.line([s0, a[0], a[1]], [s1, a[0], a[1]]);
      }
    }
    this.k = keep;
  }
  box(s0, s1, u0, u1, y0, y1, solid = true) {
    this.extrude({ outer: [[u0, y0], [u1, y0], [u1, y1], [u0, y1]] }, s0, s1);
    if (solid) this.solid(s0, s1, u0, u1, y0, y1);
  }

  /** A stretch of deck between two stations, level or sloping: roadway on top, girders down the sides, a rail each side. */
  slab(sA, sB, yA, yB, hw, thick, steel) {
    this.around((sA + sB) / 2);
    this.style(K.road, steel, hw);
    this.quad([[sA, -hw, yA], [sA, hw, yA], [sB, hw, yB], [sB, -hw, yB]], [0, 0, 1], [[-hw, sA], [hw, sA], [hw, sB], [-hw, sB]]);
    this.style(K.girder, steel);
    this.quad([[sA, -hw, yA - thick], [sA, hw, yA - thick], [sB, hw, yB - thick], [sB, -hw, yB - thick]], [0, 0, -1], [[-hw, sA], [hw, sA], [hw, sB], [-hw, sB]]);
    for (const u of [-hw, hw]) {
      const out = Math.sign(u);
      this.quad([[sA, u, yA - thick], [sB, u, yB - thick], [sB, u, yB], [sA, u, yA]], [0, out, 0], [[sA, yA - thick], [sB, yB - thick], [sB, yB], [sA, yA]]);
      this.quad([[sA, u, yA], [sB, u, yB], [sB, u, yB + 1.1], [sA, u, yA + 1.1]], [0, out, 0], [[sA, 0], [sB, 0], [sB, 1.1], [sA, 1.1]]);
      this.line([sA, u, yA + 1.1], [sB, u, yB + 1.1]); this.line([sA, u, yA], [sB, u, yB]); this.line([sA, u, yA - thick], [sB, u, yB - thick]);
    }
  }
  /**
   * A tapering block: a rectangle (n = 4, half-sizes a along s and b along u) or an n-sided ellipse at y0 that
   * narrows or widens to another at y1.  Pyramids, spires, drums, domes (stacked) and cones are all this.
   */
  taper(s, u, y0, y1, a0, b0, a1, b1, n = 4, kind = this.k) {
    const keep = this.k; this.k = kind;
    const ring = (a, b) => { const r = []; for (let i = 0; i < n; i++) { if (n === 4) r.push([[1, 1], [-1, 1], [-1, -1], [1, -1]][i].map((q, j) => q * (j ? b : a))); else { const t = (i / n) * Math.PI * 2; r.push([Math.cos(t) * a, Math.sin(t) * b]); } } return r; };
    const lo = ring(a0, b0), hi = ring(a1, b1), h = y1 - y0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, mx = (lo[i][0] + lo[j][0] + hi[i][0] + hi[j][0]) / 4, mu = (lo[i][1] + lo[j][1] + hi[i][1] + hi[j][1]) / 4;
      // the face normal: outward in plan, tipped up by the taper
      const ex = lo[j][0] - lo[i][0], eu = lo[j][1] - lo[i][1], eL = Math.hypot(ex, eu) || 1;
      let nx = eu / eL, nu = -ex / eL; if (nx * mx + nu * mu < 0) { nx = -nx; nu = -nu; }
      const run = Math.hypot((lo[i][0] + lo[j][0]) / 2 - (hi[i][0] + hi[j][0]) / 2, (lo[i][1] + lo[j][1]) / 2 - (hi[i][1] + hi[j][1]) / 2) * Math.sign((a0 + b0) - (a1 + b1));
      const k = 1 / Math.hypot(h, run);
      const w0 = Math.hypot(ex, eu), around = i * w0;
      this.quad([[s + lo[i][0], u + lo[i][1], y0], [s + lo[j][0], u + lo[j][1], y0], [s + hi[j][0], u + hi[j][1], y1], [s + hi[i][0], u + hi[i][1], y1]], [nx * h * k, nu * h * k, run * k],
        [[around, y0], [around + w0, y0], [around + w0, y1], [around, y1]]);
      if (n <= 8) this.line([s + lo[i][0], u + lo[i][1], y0], [s + hi[i][0], u + hi[i][1], y1]);
      this.line([s + lo[i][0], u + lo[i][1], y0], [s + lo[j][0], u + lo[j][1], y0]);
      if (a1 + b1 > 0.2) this.line([s + hi[i][0], u + hi[i][1], y1], [s + hi[j][0], u + hi[j][1], y1]);
    }
    if (a1 + b1 > 0.2) {
      // a flat top
      const nrm = this._n(0, 0, 1), c = this._v(this.P(s, u, y1), nrm, 0, 0), v = hi.map((q) => this._v(this.P(s + q[0], u + q[1], y1), nrm, q[0], q[1]));
      for (let i = 0; i < n; i++) this._tri(c, v[i], v[(i + 1) % n], nrm);
    }
    this.k = keep;
  }
  /** Collision for a taper or a drum: an upright n-sided prism of the given half-sizes. */
  solidRound(s, u, y0, y1, a, b, n = 8) {
    const c = []; for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2 + (n === 4 ? Math.PI / 4 : 0), k = n === 4 ? Math.SQRT2 : 1; c.push(this.P(s + Math.cos(t) * a * k, u + Math.sin(t) * b * k, 0)); }
    let area = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += c[i][0] * c[j][2] - c[j][0] * c[i][2]; }
    if (area < 0) c.reverse();
    const pts = new Float32Array(n * 2); let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9, cx = 0, cz = 0;
    c.forEach((p, i) => { pts[i * 2] = p[0]; pts[i * 2 + 1] = p[2]; minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); minz = Math.min(minz, p[2]); maxz = Math.max(maxz, p[2]); cx += p[0] / n; cz += p[2] / n; });
    this.solids.push({ pts, n, y0: Math.max(0, y0), y1, style: 4, seed: 0, minx, maxx, minz, maxz, cx, cz, stamp: 0, id: -1, bridge: true, soft: true });      // soft: a rough stand-in (for a pyramid, a dome), not a ledge to zip to
  }

  /** A cable or chord along a list of frame points, square in section. */
  tube(pts, r) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      this.around((a[0] + b[0]) / 2, a[1]);
      const q = (da, db, n) => this.quad([[a[0], a[1] + da[0], a[2] + da[1]], [b[0], b[1] + da[0], b[2] + da[1]], [b[0], b[1] + db[0], b[2] + db[1]], [a[0], a[1] + db[0], a[2] + db[1]]], n, [[a[0], 0], [b[0], 0], [b[0], 1], [a[0], 1]]);
      q([-r, r], [r, r], [0, 0, 1]); q([-r, -r], [r, -r], [0, 0, -1]); q([r, -r], [r, r], [0, 1, 0]); q([-r, -r], [-r, r], [0, -1, 0]);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1));
    g.setAttribute('aAux', new THREE.Float32BufferAttribute(this.aux, 1));
    g.setAttribute('aCenter', new THREE.Float32BufferAttribute(this.ctr, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** A pointed (Gothic) arch opening: a rectangle from y0 to the springing, closed by two arcs that meet at the apex. */
function pointedArch(cu, a, y0, spring, rise) {
  const c = (rise * rise - a * a) / (2 * a), R = a + c, th = Math.acos(c / R), pts = [[cu - a, y0], [cu + a, y0]];
  for (let i = 0; i <= 6; i++) { const t = (i / 6) * th; pts.push([cu - c + R * Math.cos(t), spring + R * Math.sin(t)]); }
  for (let i = 5; i >= 0; i--) { const t = (i / 6) * th; pts.push([cu + c - R * Math.cos(t), spring + R * Math.sin(t)]); }
  return pts;
}
/** A round-headed portal between two legs. */
export function roundArch(b, y0, spring, rise) {
  const pts = [[-b, y0], [b, y0]];
  for (let i = 0; i <= 10; i++) { const t = (i / 10) * Math.PI; pts.push([b * Math.cos(t), spring + rise * Math.sin(t)]); }
  return pts;
}

/** Brooklyn's granite towers: a battered pier with two pointed arches over the roadways and a corniced top. */
function stoneTower(m, s, H, deckY) {
  const W = 20, d = 8, cu = 8.3, a = 4.7, spring = deckY + 23, rise = 11.5;
  m.around(s).style(K.stone, STONE);
  m.extrude({
    outer: [[-W, WATER], [W, WATER], [W - 1, deckY], [W - 2.2, H - 7], [W - 0.9, H - 7], [W - 0.9, H], [-W + 0.9, H], [-W + 0.9, H - 7], [-W + 2.2, H - 7], [-W + 1, deckY]],
    holes: [pointedArch(-cu, a, deckY - 1, spring, rise), pointedArch(cu, a, deckY - 1, spring, rise)],
  }, s - d, s + d);
  m.solid(s - d, s + d, -W, W, WATER, deckY);
  for (const [u0, u1] of [[-W + 1.6, -cu - a], [-cu + a, cu - a], [cu + a, W - 1.6]]) m.solid(s - d, s + d, u0, u1, deckY, H);
  m.solid(s - d, s + d, -W + 1.6, W - 1.6, spring + rise * 0.55, H);
}

/** Steel towers: two legs joined by a strut under the deck and an arched portal over it. `lattice` braces every face. */
function steelTower(m, s, sp, yBase = WATER) {
  const H = sp.towerH, deckY = sp.deckY, legW = sp.leg, d = sp.depth / 2, W = sp.w / 2 + 1 + legW, Wt = W * 0.9;
  const half = (y) => W + (Wt - W) * Math.max(0, (y - 5) / (H - 5)), inner = (y) => half(y) - legW;
  const kind = sp.type === 'steel' ? K.steel : K.lattice;
  const portalTop = sp.arch ? deckY + (H - deckY) * sp.arch : H - Math.max(12, H * 0.14), rise = Math.min(inner(portalTop), 13);
  const holes = [roundArch(inner(deckY), deckY - 1.5, portalTop - rise, rise)];
  const lowTop = deckY - sp.thick - 4;
  if (lowTop - yBase > 22) holes.push([[-inner(yBase + 12), yBase + 12], [inner(yBase + 12), yBase + 12], [inner(lowTop), lowTop], [-inner(lowTop), lowTop]]);
  m.around(s).style(kind, sp.tower);
  m.extrude({ outer: [[-W - 2, yBase], [W + 2, yBase], [W + 2, yBase + 7], [W, yBase + 7], [Wt, H - 3], [Wt + 1, H - 3], [Wt + 1, H], [-Wt - 1, H], [-Wt - 1, H - 3], [-Wt, H - 3], [-W, yBase + 7], [-W - 2, yBase + 7]], holes }, s - d, s + d);
  m.solid(s - d, s + d, -W, -W + legW + 0.5, yBase, H); m.solid(s - d, s + d, W - legW - 0.5, W, yBase, H);
  m.solid(s - d, s + d, -W + legW, W - legW, yBase, yBase + 12);
  m.solid(s - d, s + d, -W + legW, W - legW, lowTop, deckY - 1.5);
  m.solid(s - d, s + d, -Wt, Wt, portalTop - rise * 0.35, H);
}

/** The approach viaduct on the Manhattan side: the deck slopes down to the street on pairs of piers. */
function approach(m, sp, from, len, city, hw) {
  const th = Math.min(sp.thick, 3);
  // where a building stands in the way of a ramp of this length (or where it reaches the street)
  const reach = (L) => {
    for (let s = from - 24; s > from - L; s -= 6) {
      const y = sp.deckY * (1 - (from - s) / L);
      for (const u of [-hw + 1, 0, hw - 1]) { const p = m.P(s, u, 0), h = city.heightAt(p[0], p[2]); if (h > 0 && h > y - th - 1) return s + 6; }
    }
    return from - L;
  };
  // the real ramp if the way is clear; else a steeper one that still gets down to the street; else it stops short at a wall
  let end = reach(len);
  for (let L = len * 0.9; end > from - len + 1 && L > sp.deckY / 0.14; L *= 0.9) { const e = reach(L); if (e <= from - L + 1) { len = L; end = e; break; } }
  const yAt = (s) => sp.deckY * Math.max(0, 1 - (from - s) / len);
  const stoneCol = sp.type === 'stone' ? STONE : sp.steel, pierKind = sp.type === 'stone' ? K.stone : K.steel;
  for (let s = from; s > end + 0.5; s -= 30) {
    const s1 = Math.max(end, s - 30);
    m.slab(s1, s, yAt(s1), yAt(s), hw, th, sp.steel);
    m.ramp(s1, s, yAt(s1), yAt(s), hw, th);
    const yp = yAt(s1) - th;
    if (yp > 4 && s1 > end + 1) for (const u of [-hw + 2.5, hw - 2.5]) { m.around(s1).style(pierKind, stoneCol); m.box(s1 - 1.5, s1 + 1.5, u - 1.6, u + 1.6, 0, yp); }
  }
  const yEnd = yAt(end);
  if (yEnd > 1.5) {
    m.around(end).style(K.stone, STONE); m.box(end - 0.2, end + 7, -hw - 0.8, hw + 0.8, 0, yEnd - 0.25);
    // stopped short by a building: a narrow ramp turns off the side and runs down to the street, if either side is clear
    const L2 = Math.max(18, yEnd / 0.16), w2 = 3.6;
    for (const side of [1, -1]) {
      let clear = true;
      for (let t = 2; t <= L2 + 4 && clear; t += 4) for (const ds of [0.5, 3.5, 6.5]) { const p = m.P(end + ds, side * (hw + t), 0); if (city.heightAt(p[0], p[2]) > 0) clear = false; }
      if (!clear) continue;
      // a second frame: along the side ramp (s) and across it (u)
      const o = m.P(end + 3.5, side * hw, 0), keep = [m.cx, m.cz, m.dx, m.dz, m.nx, m.nz];
      m.cx = o[0]; m.cz = o[2]; m.dx = keep[4] * side; m.dz = keep[5] * side; m.nx = -m.dz; m.nz = m.dx;
      m.slab(0, L2, yEnd, 0, w2, Math.min(th, 1.2), sp.steel); m.ramp(0, L2, yEnd, 0, w2, Math.min(th, 1.2));
      [m.cx, m.cz, m.dx, m.dz, m.nx, m.nz] = keep;
      break;
    }
  }
  return end;
}

function suspension(m, sp, city) {
  const hw = sp.w / 2, T = sp.main / 2, S1 = T + sp.side, H = sp.towerH, Y = sp.deckY, top = H - (sp.type === 'stone' ? 2.5 : 1);
  for (const s of [-T, T]) { if (sp.type === 'stone') stoneTower(m, s, H, Y); else steelTower(m, s, sp); }
  // the deck, anchorage to anchorage
  for (let s = -S1; s < S1 - 0.5; s += 54) m.slab(s, Math.min(S1, s + 54), Y, Y, hw, sp.thick, sp.steel);
  m.solid(-S1, S1, -hw, hw, Y - Math.min(sp.thick, 3), Y);
  // anchorages: the masonry blocks the cables run down into
  for (const sg of [-1, 1]) {
    const a = sg * S1;
    m.around(a).style(K.stone, STONE);
    // (set a little under the roadway, and mostly out toward the river, so the ramp meets the deck without a step)
    m.box(sg < 0 ? a - 8 : a - 10, sg < 0 ? a + 34 : a + 36, -hw - 4, hw + 4, sg < 0 ? 0 : WATER, Y - 1);
  }
  m.slab(S1, S1 + 36, Y, Y, hw, sp.thick, sp.steel); m.solid(S1, S1 + 36, -hw, hw, Y - 3, Y);
  const end = approach(m, sp, -S1, sp.approach, city, hw);
  // main cables: a parabola between the towers, a shallow one down each side span
  const sagY = Y + (sp.type === 'stone' ? 3 : 5), r = sp.type === 'stone' ? 0.45 : 0.6;
  const cableY = (s) => {
    const a = Math.abs(s);
    if (a <= T) return sagY + (top - sagY) * (s / T) * (s / T);
    const t = (a - T) / sp.side; return top + (Y + 2 - top) * t - sp.side * 0.1 * t * (1 - t);
  };
  m.style(K.cable, sp.steel);
  for (const u of sp.cables) {
    const pts = [];
    for (let i = 0; i <= 64; i++) { const s = -S1 + (2 * S1 * i) / 64; pts.push([s, u, cableY(s)]); }
    // exact at the towers
    pts.push([-T, u, top], [T, u, top]); pts.sort((a, b) => a[0] - b[0]);
    m.tube(pts, r);
    // suspenders
    for (let s = -S1 + 9; s < S1; s += 9) { if (Math.abs(Math.abs(s) - T) < 9) continue; m.around(s); const y = cableY(s); if (y - Y > 2) m.line([s, u, y], [s, u, Y + 1.1]); }
    // Brooklyn's diagonal stays fan out from each tower top
    if (sp.stays && Math.abs(u) > 6) for (const t of [-T, T]) for (const sg of [-1, 1]) for (let k = 1; k <= 6; k++) { m.around(t + sg * k * 8); m.line([t, u, top - 6], [t + sg * k * 20, u, Y + 1.1]); }
  }
  return { start: end, end: S1 + 36, towers: [-T, T] };
}

function cantilever(m, sp, city) {
  const hw = sp.w / 2, H = sp.towerH, Y = sp.deckY, yb = Y - sp.thick;
  for (let s = sp.start; s < sp.end - 0.5; s += 54) m.slab(s, Math.min(sp.end, s + 54), Y, Y, hw, sp.thick, sp.steel);
  m.solid(sp.start, sp.end, -hw, hw, Y - 3, Y);
  for (const s of sp.piers) {
    // a stone pier to the lower deck, the steel tower from there up
    m.around(s).style(K.stone, STONE); m.box(s - 7, s + 7, -hw - 5, hw + 5, WATER, yb - 0.2);
    steelTower(m, s, { ...sp, type: 'lattice' }, yb - 0.2);
    // finials
    for (const u of [-hw - 1 - sp.leg / 2, hw + 1 + sp.leg / 2]) { m.around(s).style(K.steel, sp.tower); m.box(s - 0.5, s + 0.5, u * 0.9 - 0.5, u * 0.9 + 0.5, H, H + 9, false); }
  }
  // the top chord: up to each tower, down across each span
  const nodes = [[sp.start, Y + 10]];
  sp.piers.forEach((p, i) => { nodes.push([p, H - 2]); const nx = sp.piers[i + 1]; if (nx !== undefined) nodes.push([(p + nx) / 2, Y + (i === 1 ? 34 : 15)]); });
  nodes.push([sp.end, Y + 10]);
  const chord = (s) => {
    for (let i = 0; i + 1 < nodes.length; i++) {
      const [s0, y0] = nodes[i], [s1, y1] = nodes[i + 1];
      if (s < s0 || s > s1) continue;
      const t = (s - s0) / (s1 - s0), up = y1 > y0, k = up ? t : 1 - t, lo = Math.min(y0, y1), hi = Math.max(y0, y1);
      return lo + (hi - lo) * Math.pow(k, 1.7);
    }
    return Y + 10;
  };
  for (const u of [-hw, hw]) {
    for (let s = sp.start; s < sp.end - 0.5; s += 9) {
      const s1 = Math.min(sp.end, s + 9), h0 = chord(s) - yb, h1 = chord(s1) - yb;
      m.around((s + s1) / 2).style(K.truss, sp.steel, 0);
      // per-corner panel height rides in aAux so the shader can keep member widths even
      const n = m._n(0, Math.sign(u), 0), i = [[s, yb, 0, h0], [s1, yb, 0, h1], [s1, yb + h1, 1, h1], [s, yb + h0, 1, h0]].map(([ss, y, v, hh]) => { m.a = hh; return m._v(m.P(ss, u, y), n, ss, v); });
      m.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]);
      m.line([s, u, yb + h0], [s1, u, yb + h1]);
    }
  }
  m.slab(sp.end, sp.end + 30, Y, Y, hw, sp.thick, sp.steel); m.solid(sp.end, sp.end + 30, -hw, hw, Y - 3, Y);
  m.around(sp.end + 20).style(K.stone, STONE); m.box(sp.end + 8, sp.end + 30, -hw - 3, hw + 3, WATER, yb - 0.2);
  const end = approach(m, sp, sp.start, sp.approach, city, hw);
  return { start: end, end: sp.end + 30, towers: sp.piers };
}

/** The material bridges and monuments are drawn in (stone, steel, lattice, roadway, truss, girder, cable). */
export function structureMaterial(env) {
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: env.uniforms, side: THREE.DoubleSide });
}

export class Bridges {
  constructor(world, scene) {
    const env = world.env, city = world.city;
    this.group = new THREE.Group(); this.group.name = 'bridges';
    scene.add(this.group);
    this.material = structureMaterial(env);
    this.lineMaterial = makeLineMaterial(env);
    this.list = []; this.towers = []; this._solids = [];
    for (const sp of SPECS) {
      const c = world.project(sp.at[0], sp.at[1]), L = Math.hypot(sp.dir[0], sp.dir[1]), dx = sp.dir[0] / L, dz = sp.dir[1] / L;
      const m = new Mesher(c.x + dx * sp.shift, c.z + dz * sp.shift, dx, dz);
      const r = sp.type === 'cantilever' ? cantilever(m, sp, city) : suspension(m, sp, city);
      const geo = m.geometry(), mesh = new THREE.Mesh(geo, this.material);
      mesh.matrixAutoUpdate = false;
      const lg = lineGeometry(m.lines); lg.boundingSphere = geo.boundingSphere;
      const lines = new THREE.Mesh(lg, this.lineMaterial); lines.matrixAutoUpdate = false;
      mesh.add(lines);
      this.group.add(mesh);
      const a = m.P(r.start, 0, 0), b = m.P(r.end, 0, 0);
      const towers = r.towers.map((s, i) => {
        const p = m.P(s, 0, sp.towerH);
        const which = r.towers.length === 2 ? (i === 0 ? 'Manhattan tower' : sp.id === 'gw' ? 'New Jersey tower' : 'Brooklyn tower') : ['Manhattan tower', 'Island tower, west', 'Island tower, east', 'Queens tower'][i];
        return { id: 't_' + sp.id + '_' + i, x: p[0], y: p[1], z: p[2], name: sp.name, which, bridge: sp.id };
      });
      this.towers.push(...towers);
      this.list.push({ id: sp.id, name: sp.name, x0: a[0], z0: a[2], x1: b[0], z1: b[2], w: sp.w, towers, mesh, lines });
      this._solids.push(...m.solids);
    }
  }

  /** Makes the bridges solid.  Called once the open city has been laid out, so nothing there moves because of them. */
  attach(city) {
    if (this.attached) return;
    this.attached = true;
    for (const p of this._solids) city.addSolid(p);
    // the hero is kept within 900 m of the city's bounds: widen them so every deck and tower lies well inside that
    const b = city.bounds, pad = 900 - 150;
    for (const p of this._solids) { b.minx = Math.min(b.minx, p.minx + pad); b.maxx = Math.max(b.maxx, p.maxx - pad); b.minz = Math.min(b.minz, p.minz + pad); b.maxz = Math.max(b.maxz, p.maxz - pad); }
  }

  /** The linework thins to nothing with distance, so far bridges skip that draw. */
  update(cam) {
    for (const b of this.list) { const s = b.mesh.geometry.boundingSphere; b.lines.visible = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) - s.radius < 2600; }
  }
}
