// The ground between the buildings, as planned: every park lawn, wood, path, court, ball field,
// pool, plaza, car park, pier, median and yard from the real survey (tools/build_ground.py), each
// drawn in its own flat pattern with a line round it.
import * as THREE from 'three';
import { GROUND_HEAD } from './ground.js';
import { KINDS, K } from './groundplan.js';

// ink edge width per kind, metres (0: none)
const EDGE = KINDS.map((k) =>
  ['water', 'pool'].includes(k)
    ? 0.55
    : ['path', 'steps'].includes(k)
      ? 0.16
      : ['yard', 'courtyard', 'rail'].includes(k)
        ? 0
        : ['island', 'median', 'paint'].includes(k)
          ? 0.3
          : 0.28,
);

const VERT = /* glsl */ `
attribute vec4 aK; attribute vec4 aB; attribute float aEw;
varying vec3 vW; varying float vDepth; varying vec2 vUv; varying vec3 vCol; varying vec4 vK; varying vec4 vB; varying float vEw;
void main(){ vUv = vec2(0.0); vCol = vec3(1.0); vK = aK; vB = aB; vEw = aEw;
  vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`;

const FRAG = /* glsl */ `
varying vec4 vK; varying vec4 vB; varying float vEw;
// an anti-aliased line: 1 within w of d == 0
float ln(float d, float w){ float f = fwidth(d) * .75 + 1e-4; return 1.0 - smoothstep(w - f, w + f, abs(d)); }
// lines through a rectangle's outline (half sizes h), w wide
float rectLine(vec2 q, vec2 h, float w){ vec2 d = abs(q) - h; float o = max(d.x, d.y); return ln(o, w) * step(o, w * 2.0); }
float boxIn(vec2 q, vec2 h){ return step(abs(q.x), h.x) * step(abs(q.y), h.y); }
void main(){
  float kind = floor(vK.x + .5), sub = floor(vK.y + .5), sub2 = floor(vK.z + .5), edge = vK.w;
  vec2 q = vB.xy; vec2 hb = vB.zw;
  // patterns are drawn only up close; further out every use is one flat colour
  float lod = smoothstep(420.0, 90.0, vDepth), lodN = smoothstep(160.0, 30.0, vDepth);
  vec3 lawn = mix(uPark, uParkLit, .34), white = mix(uLow, uLit, .25), paint = mix(white, uWalk, .1);
  vec3 c = lawn; vec3 ec = mix(uPark, uDeep, .45);
  if (kind < .5) {                                     // yard: back gardens behind the low-rise rows (sub 1: a verge)
    c = sub > .5 ? mix(uPark, uParkLit, .28) : mix(uPark, uWalk, .3);
    float bed = step(.62, noise(vW.xz * .09)); c = mix(c, mix(uPark, uDeep, .18), bed * .45 * lod);
    if (sub < .5) {                                    // each house has its own strip of it: grass, slabs, bare earth or a bed
      vec2 g = vW.xz; float lot = floor(g.x / 6.4), u = fract(g.x / 6.4) * 6.4, h = hash(vec2(lot, floor(g.y / 61.0)) + 2.0);
      vec3 slab = mix(uWalk, uLow, .2);
      vec3 plot = h < .3 ? mix(uPark, uParkLit, .34) : h < .55 ? slab : h < .75 ? mix(uHalf, uPark, .5) : mix(uPark, uWalk, .42);
      c = mix(c, plot, lod * .8);
      vec2 f = abs(fract(g / 1.6) - .5); c = mix(c, uShade, smoothstep(.45, .5, max(f.x, f.y)) * step(.3, h) * step(h, .55) * .2 * lodN);
      c = mix(c, mix(uPark, uDeep, .42), step(.9, hash(floor(vW.xz / .8))) * step(length(fract(vW.xz / .8) - .5), .27) * (1.0 - step(.3, h) * step(h, .55)) * lodN * .5);
      c = mix(c, mix(uHalf, uDeep, .45), (1.0 - smoothstep(.07, .07 + fwidth(g.x) * 1.5, min(u, 6.4 - u))) * lod * .75);   // the fence between
    }
  } else if (kind < 1.5) {                             // courtyard: light paving between taller buildings
    c = mix(uWalk, uLow, .22);
    vec2 f = abs(fract(vW.xz / 3.0) - .5); c = mix(c, uShade, smoothstep(.46, .5, max(f.x, f.y)) * .12 * lodN);
  } else if (kind < 2.5) {                             // lawn: mown stripes along the lawn's length (a meadow is left long)
    float s = step(.5, fract(q.y / 5.0));
    c = sub > .5 ? mix(uPark, uParkLit, .22) : mix(lawn, mix(uPark, uParkLit, .48), s * .55 * lod);
    // bare where people cut across it, and longer in clumps
    c = mix(c, mix(uHalf, uPark, .5), step(.76, noise(vW.xz * .1 + 5.0)) * .5 * lod);
    c = mix(c, mix(uPark, uDeep, .3), step(.95, hash(floor(vW.xz / .8))) * step(length(fract(vW.xz / .8) - .5), .26) * lodN * .5);
    ec = mix(uPark, uDeep, .32);
  } else if (kind < 3.5) {                             // wood: the shaded woodland floor, a drift of leaf litter
    c = mix(uPark, uDeep, .2);
    float d = step(.7, noise(vW.xz * .35)); c = mix(c, mix(uPark, uParkLit, .2), d * .5 * lodN);
    ec = mix(uPark, uDeep, .5);
  } else if (kind < 4.5) {                             // garden: planted beds in rows of colour
    c = mix(uPark, uParkLit, .18);
    // clumps of darker foliage with small flowers in them, set a little off the grid so the bed is not a pattern
    c = mix(c, mix(uPark, uDeep, .16), step(.55, noise(vW.xz * .7)) * .5 * lodN);
    vec2 g = vec2(q.x / .55, q.y / .7); vec2 id = floor(g);
    float h = hash(id + sub * 7.0), j = hash(id + 3.1) - .5;
    float fl = 1.0 - smoothstep(.1, .17, length(fract(g) - .5 - vec2(j, -j) * .4));
    vec3 fc = h < .33 ? uAccent : h < .66 ? uHalf : uLit;
    c = mix(c, fc, fl * step(.5, h) * lodN * .7);
  } else if (kind < 5.5) {                             // rock: bare schist with its cracks
    c = mix(uWalk, uShade, .3);
    float n = noise(vW.xz * .25 + 3.0); c = mix(c, mix(uShade, uDeep, .3), ln(n - .5, .025) * lod * .5);
    ec = mix(uShade, uDeep, .5);
  } else if (kind < 6.5) {                             // cemetery: unmown grass
    c = mix(uPark, uParkLit, .42);
  } else if (kind < 7.5) {                             // rec: a schoolyard, light asphalt with a painted border
    c = mix(uStreet, uWalk, .55);
    c = mix(c, paint, rectLine(q, hb - 1.2, .06) * lod * .7);
  } else if (kind < 8.5) {                             // vacant: a dirt lot
    c = mix(uWalk, uHalf, .28);
    float st = step(.8, hash(floor(vW.xz / .6))); c = mix(c, mix(uHalf, uDeep, .3), st * .3 * lodN);
  } else if (kind < 9.5) {                             // parking: asphalt in double rows of bays
    c = mix(uStreet, uWalk, .3);
    float r = mod(q.y + hb.y, 17.0), stall = step(r, 5.4) + step(11.6, r);
    float bay = ln(mod(q.x, 2.7) - 1.35, .05) * stall + ln(r - 5.5, .05) + ln(r - 11.5, .05);
    c = mix(c, paint, min(bay, 1.0) * lod * .8 * step(abs(q.x), hb.x - 1.0) * step(abs(q.y), hb.y - 1.0));
    ec = mix(uStreet, uDeep, .4);
  } else if (kind < 10.5) {                            // plaza: big pale pavers set square to the plaza
    c = mix(uWalk, uLow, .32);
    vec2 f = abs(fract(q / 1.8) - .5); c = mix(c, mix(uWalk, uShade, .5), smoothstep(.46, .5, max(f.x, f.y)) * .22 * lodN);
    ec = mix(uWalk, uShade, .6);
  } else if (kind < 11.5) {                            // dog run: wood chips
    c = mix(uWalk, uHalf, .4);
    float st = step(.7, hash(floor(vW.xz / .4))); c = mix(c, mix(uHalf, uDeep, .35), st * .35 * lodN);
  } else if (kind < 12.5) {                            // playground: soft safety surface with painted rings
    c = mix(uHalf, uWalk, .45);
    vec2 g = q / 7.0; vec2 id = floor(g); float h = hash(id);
    float ring = 1.0 - smoothstep(.27, .3, length(fract(g) - .5));
    c = mix(c, mix(uShade, uWalk, .35), ring * step(.45, h) * lod * .8);
  } else if (kind < 13.5) {                            // ball field: from home plate (q = 0) out to centre field along +x
    vec2 d = vec2(q.x + q.y, q.x - q.y) * .7071;         // along the first and third base lines
    float fair = step(0.0, d.x) * step(0.0, d.y);
    c = sub > .5 ? mix(uStreet, uWalk, .45) : lawn;
    float infield = step(length(q - vec2(18.4, 0.0)), 29.0) * fair + step(length(q), 4.0);
    vec3 clay = mix(uHalf, uWalk, .5);
    c = mix(c, clay, infield);
    float grass = step(1.3, d.x) * step(d.x, 26.1) * step(1.3, d.y) * step(d.y, 26.1);
    c = mix(c, sub > .5 ? mix(uStreet, uWalk, .45) : lawn, grass * (1.0 - step(length(q - vec2(18.4, 0.0)), 2.7)));
    float foul = (ln(d.y, .06) * step(0.0, d.x) + ln(d.x, .06) * step(0.0, d.y)) * step(length(q), 95.0);
    c = mix(c, paint, foul * lod);
    if (sub < .5) c = mix(c, mix(uPark, uParkLit, .5), step(29.0, length(q - vec2(18.4, 0.0))) * step(.5, fract(length(q) / 8.0)) * fair * .4 * lod);
  } else if (kind < 14.5) {                            // field: striped turf with its lines
    float s = step(.5, fract(q.x / 6.0));
    c = mix(lawn, mix(uPark, uParkLit, .55), s * .5 * lod);
    vec2 h = max(hb - 2.0, vec2(1.0));
    float l = rectLine(q, h, .07) + ln(q.x, .07) * step(abs(q.y), h.y) + ln(length(q) - min(9.15, h.y * .5), .07);
    float pen = min(16.5, h.x * .3), pw = min(20.15, h.y * .7);
    l += rectLine(vec2(abs(q.x) - (h.x - pen * .5), q.y), vec2(pen * .5, pw), .07) * step(h.x - pen - .1, abs(q.x));
    c = mix(c, paint, min(l, 1.0) * lod);
  } else if (kind < 15.5) {                            // track: terracotta lanes round the box
    c = mix(uHalf, uShade, .22);
    float L = max(hb.x - hb.y, 0.0), dd = length(vec2(max(abs(q.x) - L, 0.0), q.y));
    float lane = hb.y - dd;
    float l = ln(fract(lane / 1.22 + .5) - .5, .05) * step(.3, lane) * step(lane, 1.22 * 8.0 + .3);
    c = mix(c, paint, l * lod * .85);
  } else if (kind < 16.5) {                            // basketball, volleyball and all-purpose courts, laid out in a grid
    float nu = max(1.0, floor(sub2 / 16.0)), nv = max(1.0, mod(sub2, 16.0));
    vec2 cell = hb * 2.0 / vec2(nu, nv);
    vec2 p = mod(q + hb, cell) - cell * .5;
    c = mix(uPark, uShade, .5);
    vec2 h = cell * .5 - 1.0;
    float l = rectLine(p, h, .06);
    if (sub < 1.5 || sub > 4.5) {                      // basketball: centre line and circle, keys, three-point arcs
      float half_ = sub > 1.5 && sub < 2.5 ? 1.0 : 0.0;
      l += ln(p.x, .06) * step(abs(p.y), h.y) * (1.0 - half_) + ln(length(p) - 1.8, .06) * (1.0 - half_);
      vec2 e = vec2(h.x - abs(p.x), p.y);              // from the nearer baseline
      if (half_ > .5) e = vec2(p.x + h.x, p.y);
      float key = step(e.x, 5.8) * step(abs(e.y), 2.45);
      c = mix(c, mix(uHalf, uShade, .35), key);
      l += ln(length(vec2(e.x - 1.6, e.y)) - 6.75, .06) * step(1.6, e.x) + ln(abs(e.y) - 6.6, .06) * step(e.x, 1.6);
      l += ln(length(vec2(e.x - 5.8, e.y)) - 1.8, .06) * step(5.8, e.x);
    } else if (sub < 3.5) {                            // volleyball
      l += ln(p.x, .06) * step(abs(p.y), h.y) + ln(abs(p.x) - 3.0, .05) * step(abs(p.y), h.y);
    }
    c = mix(c, paint, min(l, 1.0) * lod);
    ec = mix(uShade, uDeep, .5);
  } else if (kind < 17.5) {                            // handball: the court in front of the wall at -x
    float nu = max(1.0, floor(sub2 / 16.0)), nv = max(1.0, mod(sub2, 16.0));
    vec2 cell = hb * 2.0 / vec2(nu, nv);
    vec2 p = mod(q + hb, cell) - cell * .5;
    c = mix(uWalk, uShade, .25);
    float x = p.x + cell.x * .5;                       // metres from the wall
    float l = rectLine(p, cell * .5 - .4, .06) + ln(x - 4.9, .06) + ln(x - 7.6, .05) * step(.5, fract(p.y / .8));
    c = mix(c, paint, min(l, 1.0) * lod);
  } else if (kind < 18.5) {                            // tennis: green courts on a red surround
    float nu = max(1.0, floor(sub2 / 16.0)), nv = max(1.0, mod(sub2, 16.0));
    vec2 cell = hb * 2.0 / vec2(nu, nv);
    vec2 p = mod(q + hb, cell) - cell * .5;
    c = mix(uHalf, uShade, .4);
    vec2 h = vec2(11.885, 5.485);
    c = mix(c, mix(uPark, uShade, .45), boxIn(p, h + .3));
    float l = rectLine(p, h, .05) + rectLine(p, vec2(h.x, 4.115), .05) * step(abs(p.x), h.x)
            + ln(abs(p.x) - 6.4, .05) * step(abs(p.y), 4.115) + ln(p.y, .05) * step(abs(p.x), 6.4) + ln(p.x, .03) * step(abs(p.y), h.y + .9);
    c = mix(c, paint, min(l, 1.0) * lod);
    ec = mix(uShade, uDeep, .5);
  } else if (kind < 19.5) {                            // rink: ice inside the boards
    c = mix(uLow, uMid, .28);
    float l = ln(q.x, .15) * .8 + ln(abs(q.x) - hb.x * .3, .15) * .7 + ln(length(q) - 4.5, .05);
    c = mix(c, mix(uShade, uAccent, .25), min(l, 1.0) * lod * .7);
    ec = mix(uShade, uDeep, .3);
  } else if (kind < 20.5) {                            // pool: bright water in lanes on a white deck
    c = mix(uWater, uMid, .4);
    float lane = ln(fract(q.y / 2.5 + .5) - .5, .05) * step(abs(q.x), hb.x - 2.0);
    c = mix(c, mix(uWater, uDeep, .45), lane * lod);
    ec = mix(uLow, uWalk, .3);
  } else if (kind < 21.5) {                            // wetland: reeds in the shallows
    c = mix(uPark, uWater, .42);
    float r = ln(fract(vW.x / .7 + floor(vW.z / 1.4) * .37) - .5, .06) * step(.4, fract(vW.z / 1.4));
    c = mix(c, mix(uPark, uDeep, .3), r * lodN * .6);
  } else if (kind < 22.5) {                            // beach
    c = mix(uWalk, uDisc, .45);
  } else if (kind < 23.5) {                            // lakes, ponds and fountains: still water with a few soft ripples
    c = mix(uWater, uMid, .12);
    float row = vW.z / 9.0 + sin(vW.x * .03 + uTime * .2) * .25;
    float dash = ln(fract(row) - .5, .035) * step(.62, noise(vec2(vW.x * .05 + uTime * .1, floor(row) * 2.3)));
    c = mix(c, uWaterLine, dash * lod * .45);
    ec = mix(uWater, uDeep, .35);
  } else if (kind < 25.5) {                            // piers and boardwalks: deck planks across the pier
    c = sub > .5 ? mix(uWalk, uShade, .35) : mix(uWalk, uHalf, .3);
    float pl = hash(vec2(floor(q.x / .45), sub)) * .1;
    c *= 1.0 - pl * lodN;
    c = mix(c, mix(uHalf, uDeep, .4), ln(fract(q.x / 3.6) - .5, .02) * lodN * .4);
    ec = mix(uHalf, uDeep, .55);
  } else if (kind < 26.5) {                            // traffic island: raised concrete with a granite kerb
    c = mix(uWalk, uLow, .25); ec = mix(uLow, uWalk, .2);
  } else if (kind < 27.5) {                            // planted median
    c = mix(uPark, uParkLit, .4); ec = mix(uLow, uWalk, .2);
  } else if (kind < 28.5) {                            // painted median: chevrons on the asphalt
    c = uStreet;
    // thin hatches a few metres apart, as a gore area is actually painted, and only near the camera
    c = mix(c, paint, ln((fract((vW.x + vW.z) / 5.5) - .5) * 5.5, .16) * smoothstep(260.0, 60.0, vDepth) * .5);
    ec = paint;
  } else if (kind < 29.5) {                            // railway: ballast and sleepers
    c = mix(uStreet, uWalk, .42);
    c = mix(c, mix(uHalf, uDeep, .5), step(.62, fract(q.x / .65)) * step(abs(q.y), 1.4) * lodN * .7);
  } else if (kind < 30.5) {                            // paths: pale park paving, a hair darker towards the edges
    c = mix(uWalk, uLow, .38); ec = mix(uWalk, uShade, .55);
  } else {                                             // steps: treads
    c = mix(uWalk, uLow, .3);
    c = mix(c, mix(uWalk, uShade, .6), step(.7, fract(q.x / .36)) * lodN * .7);
    ec = mix(uWalk, uShade, .6);
  }
  // the ink edge, thinning out with distance
  float ew = vEw;
  float fe = fwidth(edge) * .8;
  c = mix(c, ec, (1.0 - smoothstep(ew - fe, ew + fe, edge)) * smoothstep(380.0, 70.0, vDepth));
  gl_FragColor = ink(c);
  #include <colorspace_fragment>
}`;

// draw order: later kinds are drawn over earlier ones
const ORDER = KINDS.map((_, i) => i);
const CH = 1024,
  NEAR = 300;

export class LandUse {
  /** isWater(x, z): open water off the island (where a pier gets its sides). */
  constructor(plan, env, scene, isWater) {
    this.group = new THREE.Group();
    this.group.name = 'landuse';
    scene.add(this.group);
    this.material = new THREE.ShaderMaterial({
      uniforms: env.uniforms,
      vertexShader: VERT,
      fragmentShader: GROUND_HEAD + FRAG,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
      depthWrite: false,
    });
    this.chunks = new Map();
    for (const t of plan.tiles) {
      if (!t.shapes.length) continue;
      const key = Math.floor(t.x0 / CH) + ',' + Math.floor(t.z0 / CH);
      let c = this.chunks.get(key);
      if (!c) {
        const cx = Math.floor(t.x0 / CH) * CH,
          cz = Math.floor(t.z0 / CH) * CH;
        this.chunks.set(key, (c = { x0: cx, z0: cz, tiles: [], mesh: null }));
      }
      c.tiles.push(t);
    }
    this.isWater = isWater;
    this.built = 0;
  }

  /** Builds the chunks the camera can see (a few per frame) and hides the far ones.  Chunks further
   *  than NEAR draw their fills only: the ink edges and pier sides are too fine to see from there. */
  update(cam, budgetMs = 6) {
    const t0 = performance.now();
    for (const c of this.chunks.values()) {
      const dx = Math.max(c.x0 - cam.x, 0, cam.x - (c.x0 + CH)),
        dz = Math.max(c.z0 - cam.z, 0, cam.z - (c.z0 + CH)),
        d = Math.hypot(dx, dz);
      if (d < 1900 && !c.mesh && performance.now() - t0 < budgetMs) this._build(c);
      if (c.mesh) {
        c.mesh.visible = d < 2100;
        c.mesh.geometry.index = d < NEAR ? c.near : c.far;
      }
    }
  }

  /** Builds every chunk now (for tests and the loading screen). */
  buildAll() {
    for (const c of this.chunks.values()) if (!c.mesh) this._build(c);
  }

  _build(c) {
    const pos = [],
      ak = [],
      ab = [],
      ae = [],
      byKind = ORDER.map(() => ({ fill: [], edge: [] }));
    const xMin = (x, z, b) => {
      const dx = x - b[0],
        dz = z - b[1],
        ca = Math.cos(b[2]),
        sa = Math.sin(b[2]);
      return [dx * ca + dz * sa, -dx * sa + dz * ca];
    };
    const vert = (x, z, s, edge, y = 0) => {
      const uv = xMin(x, z, s.box);
      pos.push(x, y, z);
      ak.push(s.kind, s.sub, s.sub2, edge);
      ab.push(uv[0], uv[1], s.box[3], s.box[4]);
      ae.push(EDGE[s.kind]);
      return pos.length / 3 - 1;
    };
    for (const t of c.tiles) {
      const tx0 = t.x0,
        tz0 = t.z0,
        tx1 = t.x0 + 512,
        tz1 = t.z0 + 512;
      const onCut = (ax, az, bx, bz) =>
        (Math.abs(ax - tx0) < 0.04 && Math.abs(bx - tx0) < 0.04) ||
        (Math.abs(ax - tx1) < 0.04 && Math.abs(bx - tx1) < 0.04) ||
        (Math.abs(az - tz0) < 0.04 && Math.abs(bz - tz0) < 0.04) ||
        (Math.abs(az - tz1) < 0.04 && Math.abs(bz - tz1) < 0.04);
      for (const s of t.shapes) {
        const out = byKind[s.kind];
        // fill: earcut over the outline and its holes
        const contour = [],
          holes = [];
        const toV = (r) => {
          const a = [];
          for (let i = 0; i < r.length; i += 2) a.push(new THREE.Vector2(r[i], r[i + 1]));
          return a;
        };
        contour.push(...toV(s.rings[0]));
        for (let h = 1; h < s.rings.length; h++) holes.push(toV(s.rings[h]));
        let tris;
        try {
          tris = THREE.ShapeUtils.triangulateShape(contour, holes);
        } catch {
          continue;
        }
        const all = contour.concat(...holes);
        const base = all.map((v) => vert(v.x, v.y, s, 99));
        for (const f of tris) out.fill.push(base[f[0]], base[f[2]], base[f[1]]);
        // edge: a strip just inside every real edge (not along the tile cuts)
        const w = EDGE[s.kind];
        const pier = s.kind === K.pier || s.kind === K.boardwalk;
        if (!w && !pier) continue;
        for (let r = 0; r < s.rings.length; r++) {
          const ring = s.rings[r],
            n = ring.length / 2;
          let area = 0;
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            area += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1];
          }
          const inward = area > 0 ? 1 : -1; // +1: the inside is to the left of each edge
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n,
              ax = ring[i * 2],
              az = ring[i * 2 + 1],
              bx = ring[j * 2],
              bz = ring[j * 2 + 1];
            if (onCut(ax, az, bx, bz)) continue;
            const L = Math.hypot(bx - ax, bz - az);
            if (L < 0.05) continue;
            const nx = (-(bz - az) / L) * inward,
              nz = ((bx - ax) / L) * inward,
              d = Math.max(w * 2.2, 0.4);
            if (w) {
              const a0 = vert(ax, az, s, 0),
                b0 = vert(bx, bz, s, 0),
                b1 = vert(bx + nx * d, bz + nz * d, s, d),
                a1 = vert(ax + nx * d, az + nz * d, s, d);
              out.edge.push(a0, b1, b0, a0, a1, b1);
            }
            // a pier out over the water gets its side down to the river
            if (pier && r === 0 && this.isWater(ax + (bx - ax) * 0.5 - nx * 1.5, az + (bz - az) * 0.5 - nz * 1.5)) {
              const a0 = vert(ax, az, s, 0, 0),
                b0 = vert(bx, bz, s, 0, 0),
                b1 = vert(bx, bz, s, 0, -1.7),
                a1 = vert(ax, az, s, 0, -1.7);
              out.edge.push(a0, b0, b1, a0, b1, a1);
            }
          }
        }
      }
    }
    const idx = [],
      fill = [];
    for (const k of byKind) {
      for (const i of k.fill) idx.push(i), fill.push(i);
      for (const i of k.edge) idx.push(i);
    }
    const big = pos.length / 3 > 65535,
      ix = (a) => (big ? new THREE.Uint32BufferAttribute(a, 1) : new THREE.Uint16BufferAttribute(a, 1));
    c.near = ix(idx);
    c.far = ix(fill);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aK', new THREE.Float32BufferAttribute(ak, 4));
    g.setAttribute('aB', new THREE.Float32BufferAttribute(ab, 4));
    g.setAttribute('aEw', new THREE.Float32BufferAttribute(ae, 1));
    g.setIndex(c.far);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.material);
    m.renderOrder = 2.5;
    m.matrixAutoUpdate = false;
    this.group.add(m);
    c.mesh = m;
    this.built++;
  }
}
