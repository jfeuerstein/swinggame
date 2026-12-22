// Everything at street level: the island itself (real shoreline), rivers,
// parks, road surfaces with lane markings, park trees and the far shores.
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';
import { mulberry32, pointInPoly } from '../core/util.js';
import { buildPrismGeometry } from './cityrender.js';
import { lineUniforms, makeLineMaterial, buildOutlineGeometry } from './inklines.js';
import { KINDS } from './groundplan.js';

const COMMON_V = /* glsl */ `
varying vec3 vW; varying float vDepth; varying vec2 vUv; varying vec3 vCol;
void main(){ vUv = uv;
  #ifdef USE_COLOR
  vCol = color;
  #else
  vCol = vec3(1.0);
  #endif
  vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`;
export const GROUND_HEAD = /* glsl */ `precision highp float;
varying vec3 vW; varying float vDepth; varying vec2 vUv; varying vec3 vCol;
${INK_GLSL}
// ground inks fade smoothly into the haze layer (buildings step, the ground does not)
// a building's shadow on the ground: the shade ink, flat
vec3 shadowed(vec3 c){
  float sl = sunLight(vW, vec3(0.0, 1.0, 0.0));
  vec3 sun = mix(c, uLit, .13 * (1.0 - uNight));                     // the sun's own colour on open ground
  if (sl > .99) return sun;
  vec3 sh = mix(c * .66, uShade * .8, .34);
  return mix(sun, sh, (1.0 - sl) * (1.0 - smoothstep(380.0, 520.0, vDepth)));
}
vec4 ink(vec3 c){ return vec4(air(shadowed(c), hazeAmount(vDepth) * .94), 1.0); }`;

function mat(env, frag, opts = {}) {
  return new THREE.ShaderMaterial({ uniforms: env.uniforms, vertexShader: COMMON_V, fragmentShader: GROUND_HEAD + frag, ...opts });
}

function triangulate(flat) {
  const n = flat.length / 2,
    contour = [];
  for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(flat[i * 2], flat[i * 2 + 1]));
  return THREE.ShapeUtils.triangulateShape(contour, []);
}

function polyMesh(polys, y, material, skirt = 0) {
  const pos = [],
    idx = [];
  for (const flat of polys) {
    const base = pos.length / 3,
      n = flat.length / 2;
    for (let i = 0; i < n; i++) pos.push(flat[i * 2], y, flat[i * 2 + 1]);
    for (const f of triangulate(flat)) idx.push(base + f[0], base + f[2], base + f[1]);
    if (skirt) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n,
          b = pos.length / 3;
        pos.push(
          flat[i * 2],
          y,
          flat[i * 2 + 1],
          flat[j * 2],
          y,
          flat[j * 2 + 1],
          flat[j * 2],
          y - skirt,
          flat[j * 2 + 1],
          flat[i * 2],
          y - skirt,
          flat[i * 2 + 1],
        );
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, material);
  m.matrixAutoUpdate = false;
  return m;
}

const BIKE = 1.7; // the width of a bicycle lane
/** Two in five of the wider one-way streets have one, on the left, as the city lays them out. */
const hasBikeLane = (s) => s.type === 1 && (s.dir === 1 || s.dir === 2) && s.w > 10.5 && Math.abs(Math.sin(s.len * 12.9898) * 43758.5453) % 1 < 0.45;

export class Ground {
  /** plan: the parsed ground.bin (landuse.js), for the piers and the trees. */
  constructor(world, streets, scene, env, city, plan) {
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'ground';
    scene.add(this.group);
    this.landPolys = world.land
      .filter((l) => l.m)
      .map((l) => {
        const p = Float32Array.from(l.p);
        let minx = 1e9,
          maxx = -1e9,
          minz = 1e9,
          maxz = -1e9;
        for (let i = 0; i < p.length; i += 2) {
          minx = Math.min(minx, p[i]);
          maxx = Math.max(maxx, p[i]);
          minz = Math.min(minz, p[i + 1]);
          maxz = Math.max(maxz, p[i + 1]);
        }
        return { p, n: p.length / 2, minx, maxx, minz, maxz };
      });
    // the piers and boardwalks out over the water count as land: you can land on them and walk them
    this.piers = [];
    for (const t of plan ? plan.tiles : [])
      for (const sh of t.shapes) {
        if (sh.kind !== KINDS.indexOf('pier') && sh.kind !== KINDS.indexOf('boardwalk')) continue;
        const p = sh.rings[0];
        let minx = 1e9,
          maxx = -1e9,
          minz = 1e9,
          maxz = -1e9;
        for (let i = 0; i < p.length; i += 2) {
          minx = Math.min(minx, p[i]);
          maxx = Math.max(maxx, p[i]);
          minz = Math.min(minz, p[i + 1]);
          maxz = Math.max(maxz, p[i + 1]);
        }
        this.piers.push({ p, n: p.length / 2, minx, maxx, minz, maxz });
      }
    this.parks = world.parks.map((k) => {
      const p = Float32Array.from(k.p);
      let minx = 1e9,
        maxx = -1e9,
        minz = 1e9,
        maxz = -1e9;
      for (let i = 0; i < p.length; i += 2) {
        minx = Math.min(minx, p[i]);
        maxx = Math.max(maxx, p[i]);
        minz = Math.min(minz, p[i + 1]);
        maxz = Math.max(maxz, p[i + 1]);
      }
      return { name: k.n, area: k.a, p, n: p.length / 2, minx, maxx, minz, maxz };
    });

    // --- water
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2),
      mat(
        env,
        /* glsl */ `
      void main(){
        // flat colour with a few rows of short wave dashes.  Sparse and soft:
        // the dashes fade before they are small enough to merge into stripes, so the river reads as a calm
        // field of colour from the air and only shows its texture near the swing line.
        float lod = smoothstep(900.0, 90.0, vDepth);
        float row = vW.z / 11.0 + sin(vW.x * .017 + uTime * .22) * .2;
        float fw = fwidth(row);
        float line = 1.0 - smoothstep(.035, .035 + fw * 1.5 + .015, abs(fract(row) - .5));
        float gap = step(.66, noise(vec2(vW.x * .035 + uTime * .1 + floor(row) * 3.7, floor(row) * 1.9)));
        float calm = smoothstep(.16, .05, fw);
        // a second, finer set of dashes between the rows only up close
        float row2 = row + .5, line2 = 1.0 - smoothstep(.03, .03 + fw * 1.5 + .015, abs(fract(row2) - .5));
        float gap2 = step(.7, noise(vec2(vW.x * .08 - uTime * .18 + floor(row2) * 5.1, floor(row2) * 2.3))) * smoothstep(220.0, 60.0, vDepth);
        // broad, slow swells of a lighter tone keep the open water from looking like a flat fill
        float swell = noise(vW.xz * vec2(.0022, .006) + vec2(uTime * .01, 0.0));
        vec3 c = mix(uWater, mix(uWater, uWaterLine, .35), smoothstep(.45, .8, swell) * .35);
        c = mix(c, uWaterLine, max(line * gap, line2 * gap2 * .6) * lod * calm * .55);
        // a broken column of light under the sun or moon
        vec2 sd = normalize(uSunDir.xz + vec2(1e-4)); vec2 tc = normalize(vW.xz - cameraPosition.xz);
        float glit = smoothstep(.965, .995, dot(sd, tc)) * step(.35, noise(vW.xz * vec2(.03, .5)));
        c = mix(c, uDisc, glit * .55 * step(.5, fract(vW.z / 3.5)));
        gl_FragColor = ink(c);
        #include <colorspace_fragment>
      }`,
        // set back in depth further than the island is (below), or seen low along a street the water would come up
        // through the pavements
        { polygonOffset: true, polygonOffsetFactor: 6, polygonOffsetUnits: 6 },
      ),
    );
    water.position.y = -1.6;
    water.renderOrder = -10;
    water.matrixAutoUpdate = false;
    water.updateMatrix();
    this.group.add(water);

    // --- far shores (other boroughs + NJ): flat, hazy
    const far = polyMesh(
      world.land.filter((l) => !l.m).map((l) => l.p),
      -0.4,
      mat(
        env,
        /* glsl */ `
      void main(){
        // the shores across the rivers are scenery, not play space: a hazy, lighter ground with a faint
        // street grid and soft patches of green, so they read as more city rather than a grey void.
        vec3 c = mix(uWalk, uShade, .3);
        float green = smoothstep(.55, .75, noise(vW.xz * .0035) * .7 + noise(vW.xz * .011) * .3);
        c = mix(c, mix(uPark, uParkLit, .25), green * .75);
        float lod = smoothstep(1400.0, 200.0, vDepth);
        vec2 g = (.5 - abs(fract(vW.xz / vec2(240.0, 80.0)) - .5)) * vec2(240.0, 80.0);
        float st = 1.0 - smoothstep(3.0, 4.0 + fwidth(vW.x) * 1.5, min(g.x, g.y));
        c = mix(c, mix(uShade, uWalk, .4), st * lod * .5 * (1.0 - green));
        gl_FragColor = ink(c);
        #include <colorspace_fragment>
      }`,
      ),
      2.5,
    );
    this.group.add(far);

    // --- Manhattan land: sidewalk concrete
    const land = polyMesh(
      world.land.filter((l) => l.m).map((l) => l.p),
      0,
      mat(
        env,
        /* glsl */ `
      void main(){
        // the island under everything: plain concrete.  Every yard, lot, plaza and lawn on it is drawn
        // from the survey by landuse.js; this only shows in the slivers between them.
        float lod = smoothstep(90.0, 16.0, vDepth);
        vec3 c = mix(uWalk, uStreet, .22);
        vec2 f = abs(fract(vW.xz / 3.2) - .5);
        c = mix(c, uDeep, smoothstep(.47, .5, max(f.x, f.y)) * lod * .1);
        if (vW.y < -0.05) c = mix(uDeep, uShade, .25);    // sea wall
        gl_FragColor = ink(c);
        #include <colorspace_fragment>
      }`,
        // the island is the lowest layer: pushed a little back in depth so the streets, paths and lots drawn on
        // it always win, even where its long thin triangles run close past the camera
        { polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 },
      ),
      3.2,
    );
    this.group.add(land);

    // --- parks
    const park = polyMesh(
      this.parks.map((p) => p.p),
      0,
      mat(
        env,
        /* glsl */ `
      void main(){
        // park ground that the survey leaves unnamed: plain grass in one calm ink (the lawns, woods,
        // paths and fields on top of it are drawn by landuse.js)
        vec3 c = mix(uPark, uParkLit, .3);
        gl_FragColor = ink(c);
        #include <colorspace_fragment>
      }`,
        { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false },
      ),
    );
    park.renderOrder = 1;
    this.group.add(park);

    // --- ink outlines: the island's shoreline and every park edge
    const lm = makeLineMaterial(env);
    const shore = new THREE.Mesh(
      buildOutlineGeometry(
        world.land.filter((l) => l.m).map((l) => l.p),
        0.04,
      ),
      lm,
    );
    const parkEdge = new THREE.Mesh(
      // only a park's outer edge: a seam where two park polygons meet is not drawn
      buildOutlineGeometry(
        this.parks.map((p) => p.p),
        0.06,
        1,
        (ax, az, bx, bz) => {
          const l = Math.hypot(bx - ax, bz - az) || 1,
            nx = (-(bz - az) / l) * 1.5,
            nz = ((bx - ax) / l) * 1.5,
            mx = (ax + bx) / 2,
            mz = (az + bz) / 2;
          return !(this.parkAt(mx + nx, mz + nz) && this.parkAt(mx - nx, mz - nz));
        },
      ),
      lm,
    );
    for (const m of [shore, parkEdge]) {
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.renderOrder = 3;
      this.group.add(m);
    }

    // --- roads
    this._buildRoads(streets, env);
    // --- trees: the census street trees and the planned park trees
    this._buildTrees(env, plan);
    // --- far-shore skyline (procedural, purely decorative)
    this._buildFarSkyline(world, env);
  }

  /** Only Manhattan island itself (not Roosevelt, Randall's or Governors Island, which have no bridges in the game). */
  isMainland(x, z) {
    if (!this.main) {
      let best = null,
        ba = -1;
      for (const l of this.landPolys) {
        let a = 0;
        for (let i = 0, j = l.n - 1; i < l.n; j = i++) a += (l.p[j * 2] + l.p[i * 2]) * (l.p[j * 2 + 1] - l.p[i * 2 + 1]);
        a = Math.abs(a) / 2;
        if (a > ba) {
          ba = a;
          best = l;
        }
      }
      this.main = best;
    }
    const l = this.main;
    return x >= l.minx && x <= l.maxx && z >= l.minz && z <= l.maxz && pointInPoly(x, z, l.p, l.n);
  }

  isLand(x, z) {
    return this.isIsland(x, z) || this.onPier(x, z);
  }

  /** The islands themselves, without the piers. */
  isIsland(x, z) {
    for (const l of this.landPolys) {
      if (x < l.minx || x > l.maxx || z < l.minz || z > l.maxz) continue;
      if (pointInPoly(x, z, l.p, l.n)) return true;
    }
    return false;
  }

  onPier(x, z) {
    for (const l of this.piers) {
      if (x < l.minx || x > l.maxx || z < l.minz || z > l.maxz) continue;
      if (pointInPoly(x, z, l.p, l.n)) return true;
    }
    return false;
  }

  parkAt(x, z) {
    for (const k of this.parks) {
      if (x < k.minx || x > k.maxx || z < k.minz || z > k.maxz) continue;
      if (pointInPoly(x, z, k.p, k.n)) return k;
    }
    return null;
  }

  _buildRoads(streets, env) {
    // only what is really at street level (no bridges, ramps or elevated decks lying on the ground)
    streets.classifyGrade((x, z) => this.isLand(x, z));
    const segs = streets.segs.filter((s) => s.atGrade);
    // junctions: every end that meets another street at an angle gets a setback, the distance from the
    // node at which the crossing street's asphalt ends.  Kerbs, lane lines and centre lines stop there,
    // so no street's markings ever run across another, and the crossings sit just outside it.
    const nodes = new Map(),
      nk = (x, z) => Math.round(x / 2) + ',' + Math.round(z / 2);
    const ends = (sg) => {
      const p = sg.pts,
        m = p.length;
      const dir = (ax, az, bx, bz) => {
        const L = Math.hypot(bx - ax, bz - az) || 1;
        return [(bx - ax) / L, (bz - az) / L];
      };
      return [
        { x: p[0], z: p[1], d: dir(p[0], p[1], p[2], p[3]) },
        { x: p[m - 2], z: p[m - 1], d: dir(p[m - 2], p[m - 1], p[m - 4], p[m - 3]) },
      ];
    };
    for (const sg of segs) {
      sg._ends = ends(sg);
      sg._ends.forEach((e, k) => {
        const key = nk(e.x, e.z);
        let n = nodes.get(key);
        if (!n) nodes.set(key, (n = []));
        n.push({ sg, k, e });
      });
    }
    for (const sg of segs) {
      sg._set = [0, 0];
      sg._join = [false, false];
      sg._ends.forEach((e, k) => {
        const here = nodes.get(nk(e.x, e.z)) || [];
        let set = 0,
          join = false;
        for (const o of here) {
          if (o.sg === sg) continue;
          join = true;
          const c = e.d[0] * o.e.d[0] + e.d[1] * o.e.d[1];
          if (c < -0.9) continue; // the same street carrying straight on
          const sn = Math.max(0.34, Math.sqrt(Math.max(0, 1 - c * c)));
          set = Math.max(set, o.sg.w / 2 / sn + ((sg.w / 2) * Math.abs(c)) / sn);
        }
        sg._set[k] = Math.min(set, 30);
        sg._join[k] = join;
      });
    }
    const CH = 1536;
    const buckets = new Map();
    for (const s of segs) {
      const k = Math.floor(s.mx / CH) + ',' + Math.floor(s.mz / CH);
      let b = buckets.get(k);
      if (!b) buckets.set(k, (b = []));
      b.push(s);
    }
    const material = new THREE.ShaderMaterial({
      uniforms: env.uniforms,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 aRoad; attribute vec3 aJ;           // aRoad: halfWidth, length, kind; aJ: setback at the start, at the end, one-way sense
        varying vec3 vW; varying float vDepth; varying vec2 vUv; varying vec3 vCol; varying vec3 vJ;
        void main(){ vUv = uv; vCol = aRoad; vJ = aJ;
          vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader:
        GROUND_HEAD +
        /* glsl */ `
      varying vec3 vJ;
      void main(){
        // vUv.x: metres from centreline (+ is the left of travel), vUv.y: metres along
        float hw = vCol.x, len = vCol.y, kind = vCol.z;
        float lod = smoothstep(240.0, 50.0, vDepth);
        vec3 c = uStreet;
        float a0 = vUv.y - vJ.x, a1 = (len - vUv.y) - vJ.y;          // metres outside the junction at either end
        float out0 = step(0.0, a0) * step(0.0, a1);                     // 0 inside a junction box: plain asphalt there
        float ax = abs(vUv.x);
        // the parking lane along each kerb is a step darker than the road between them, with its line; under all of it
        // the patches and manholes every street in the city has
        if (kind > .5 && kind < 3.5 && hw > 3.6) {
          float park = smoothstep(hw - 2.25, hw - 2.2, ax) * out0;
          c = mix(c, c * .9, park);
          c = mix(c, uLow, (1.0 - smoothstep(.05, .05 + fwidth(ax), abs(ax - hw + 2.2))) * out0 * smoothstep(4.5, 5.0, min(a0, a1)) * lod * .3);
        }
        vec2 pc = vec2(vUv.x / 3.1, vUv.y / 11.0), pid = floor(pc), pf = fract(pc);
        float ph = hash(pid + floor(len));
        // a patch where the road was opened up, with the saw cut round it
        vec2 pq = vec2(min(pf.x - .08, .92 - pf.x) * 3.1, min(pf.y - .1, .35 + .55 * fract(ph * 17.0) - pf.y) * 11.0);
        float cut = min(pq.x, pq.y), dug = step(.68, ph) * lod, ca = fwidth(vUv.x) + .01;
        c *= 1.0 - (step(.87, ph) * .26 - .1) * dug * smoothstep(-ca, ca, cut);
        c *= 1.0 - .24 * dug * (1.0 - smoothstep(.04, .04 + ca, abs(cut))) * smoothstep(60.0, 20.0, vDepth);
        if (kind > .5 && kind < 3.5) {
          // the gutter: a darker run of old asphalt and grit against the kerb
          c *= 1.0 - .13 * smoothstep(hw - 1.05, hw - .95, ax + .12 * sin(vUv.y * .7) * sin(vUv.y * .23)) * out0 * lod;
          // tar run into the cracks: long wandering lines, a stretch at a time
          float tx = vUv.x - hw * (hash(vec2(floor(vUv.y / 26.0), floor(len))) * 1.1 - .55) - (noise(vec2(vUv.y * .16, len)) - .5) * 1.6;
          float tar = (1.0 - smoothstep(.035, .035 + fwidth(vUv.x) * 1.5, abs(tx))) * step(.35, hash(vec2(floor(vUv.y / 26.0) + 9.0, len)));
          c *= 1.0 - .3 * tar * out0 * smoothstep(70.0, 25.0, vDepth);
        }
        if (kind > 1.1 && kind < 1.4) {
          // a green lane for bicycles beside the parked cars, its line, and a pair of chevrons now and then
          float bx = vUv.x * vJ.z - (hw - 2.2 - ${BIKE.toFixed(1)}), in1 = step(0.0, bx) * step(bx, ${BIKE.toFixed(1)}) * out0;
          c = mix(c, mix(uStreet, uPark, .62), in1 * smoothstep(420.0, 160.0, vDepth));
          float by = fract(vUv.y * vJ.z / 21.0) * 21.0, cx = abs(bx - ${(BIKE / 2).toFixed(2)});
          float chev = step(cx, .5) * max(step(abs(by - 1.0 + cx * .8), .11), step(abs(by - 1.7 + cx * .8), .11));
          float edge = 1.0 - smoothstep(.06, .06 + fwidth(vUv.x), abs(bx));
          c = mix(c, uLow, max(chev * in1 * .8, edge * out0 * .75) * lod);
        }
        // manholes: an iron lid with its rim and a star of ribs, one in each block of asphalt or so, off the centre line
        vec2 mh = vec2(vUv.x - hw * (.62 * hash(vec2(floor(vUv.y / 17.0), len + 3.0)) - .31), (fract(vUv.y / 17.0) - .5) * 17.0);
        float hole = length(mh), ha = fwidth(vUv.x) * 1.5 + .004, near = smoothstep(120.0, 40.0, vDepth) * out0;
        c *= 1.0 - .34 * (1.0 - smoothstep(.46, .46 + ha, hole)) * near;
        c = mix(c, mix(uStreet, uLow, .25), (smoothstep(.36 - ha, .36, hole) - smoothstep(.4, .4 + ha, hole)) * near * .7);
        c = mix(c, mix(uStreet, uLow, .25), step(hole, .3) * step(.5, fract(atan(mh.y, mh.x) * 1.2732)) * near * smoothstep(30.0, 14.0, vDepth) * .3);
        // kerb line in the deepest ink, which stops where the crossing street begins
        c = mix(c, uDeep, smoothstep(hw - .55, hw - .25, ax) * .8 * out0);
        float mid = out0 * smoothstep(5.0, 8.0, min(a0, a1));
        if (kind > 2.5 && kind < 3.5) c = mix(c, uAccent, smoothstep(.13, .07, abs(ax - .2)) * mid * lod);        // two-way: double centre line
        float bike = step(1.1, kind) * step(kind, 1.4) * ${BIKE.toFixed(1)}, road = hw * 2.0 - 4.4 - bike;   // what is left for the lanes
        float lanes = max(1.0, floor(road / 3.2 + .5)), left0 = vUv.x + hw - 2.2 - bike * step(vJ.z, -.5);
        if (lanes > 1.5) {
          float lw = road / lanes;
          float lx = left0 / lw;
          float inner = step(.5, lx) * step(lx, lanes - .5);
          float ln = smoothstep(.08, .04, abs(fract(lx + .5) - .5) * lw);
          float dash = step(.5, fract(vUv.y / 9.0));
          if (kind > 2.5 && abs(lx - lanes * .5) < .3) ln = 0.0;
          c = mix(c, uLow, ln * dash * inner * mid * lod * .8);
        }
        // crossings just outside each junction, and a stop line across the lanes that arrive there
        float z0 = step(.6, a0) * step(a0, 3.8) * step(.5, vJ.x), z1 = step(.6, a1) * step(a1, 3.8) * step(.5, vJ.y);
        float zeb = max(z0, z1) * step(.5, fract(vUv.x / 1.2)) * step(ax, hw - .6) * step(kind, 3.5) * step(.5, kind);
        c = mix(c, uLow, zeb * lod * .85);
        float arrive = vJ.z > .5 ? step(4.3, a1) * step(a1, 4.8) * step(.5, vJ.y) : vJ.z < -.5 ? step(4.3, a0) * step(a0, 4.8) * step(.5, vJ.x) : 0.0;
        c = mix(c, uLow, arrive * step(ax, hw - .6) * lod * .85);
        // an arrow in each lane as it comes up to the junction, on the wide one-way streets
        if (lanes > 1.5 && abs(vJ.z) > .5 && kind < 2.5) {
          float lw = road / lanes, ay = (vJ.z > 0.0 ? a1 : a0) - 11.0, lx = left0 / lw;
          float dx = abs(fract(lx) - .5) * lw, in1 = step(0.0, lx) * step(lx, lanes);
          float head = step(0.0, ay) * step(ay, 1.5) * step(dx, ay * .36), shaft = step(1.5, ay) * step(ay, 4.2) * step(dx, .1);
          c = mix(c, uLow, max(head, shaft) * in1 * lod * step(.5, vJ.z > 0.0 ? vJ.y : vJ.x) * .7);
        }
        // highways: a shoulder line each side, no crossings
        if (kind > 3.5) c = mix(c, uLow, smoothstep(.12, .05, abs(ax - (hw - 1.4))) * out0 * lod * .7);
        gl_FragColor = ink(c);
        #include <colorspace_fragment>
      }`,
    });
    // sidewalks: a strip of flagstones each side of every street, drawn under the asphalt
    const walkMat = new THREE.ShaderMaterial({
      uniforms: env.uniforms,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
      vertexShader: /* glsl */ `varying vec3 vW; varying float vDepth; varying vec2 vUv; varying vec3 vCol;
        void main(){ vUv = uv; vCol = vec3(1.0); vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader:
        GROUND_HEAD +
        /* glsl */ `
      void main(){
        // vUv.x: metres out from the kerb, vUv.y: metres along
        float lod = smoothstep(80.0, 12.0, vDepth);
        vec3 c = uWalk;
        vec2 f = abs(fract(vec2(vUv.x / 1.5, vUv.y / 1.5)) - .5);
        float fwv = fwidth(vUv.y / 1.5) * 1.5 + .01;
        float line = smoothstep(.5 - fwv, .5, max(f.x, f.y)) * lod;
        c = mix(c, uShade, line * .35);
        // the granite kerb, a lighter edge at the road
        c = mix(c, mix(uLow, uWalk, .4), step(vUv.x, .32));
        // tree pits and the odd grating along the outer edge
        float pit = step(abs(fract(vUv.y / 9.0) - .5) * 9.0, .7) * step(.9, vUv.x) * step(vUv.x, 2.1);
        c = mix(c, mix(uDeep, uPark, .3), pit * lod * .55);
        gl_FragColor = ink(c);
        #include <colorspace_fragment>
      }`,
    });
    for (const list of buckets.values()) {
      const wpos = [],
        wuv = [],
        widx = [];
      for (const s of list) {
        if (s.type === 2) continue; // no pavement along the highways
        const hw = s.w / 2,
          p = s.pts,
          sw = s.w > 20 ? 5.5 : 4.3;
        let along = 0;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const ax = p[i],
            az = p[i + 1],
            bx = p[i + 2],
            bz = p[i + 3];
          const dx = bx - ax,
            dz = bz - az,
            L = Math.hypot(dx, dz);
          if (L < 0.01) continue;
          const nx = -dz / L,
            nz = dx / L;
          for (const side of [1, -1]) {
            const ox = nx * side,
              oz = nz * side,
              mx = (ax + bx) / 2 + ox * (hw + sw),
              mz = (az + bz) / 2 + oz * (hw + sw);
            if (!this.isLand(mx, mz)) continue; // never out over the water
            const b = wpos.length / 3;
            const i0 = hw - 0.05,
              i1 = hw + sw;
            wpos.push(ax + ox * i0, 0, az + oz * i0, ax + ox * i1, 0, az + oz * i1, bx + ox * i1, 0, bz + oz * i1, bx + ox * i0, 0, bz + oz * i0);
            wuv.push(0, along, sw, along, sw, along + L, 0, along + L);
            if (side > 0) widx.push(b, b + 1, b + 2, b, b + 2, b + 3);
            else widx.push(b, b + 2, b + 1, b, b + 3, b + 2);
          }
          along += L;
        }
      }
      if (widx.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2));
        g.setIndex(widx);
        const m = new THREE.Mesh(g, walkMat);
        m.renderOrder = 1;
        m.matrixAutoUpdate = false;
        this.group.add(m);
      }
    }
    for (const list of buckets.values()) {
      const pos = [],
        uv = [],
        road = [],
        jn = [],
        idx = [];
      for (const s of list) {
        const hw = s.w / 2,
          p = s.pts,
          last = p.length - 4;
        s.bike = hasBikeLane(s);
        const kind = s.type === 2 ? 4 : s.dir === 3 ? 3 : s.dir === 0 ? 0 : s.bike ? 1.25 : 1;
        // dir 1: traffic runs with the digitised direction (arrives at the end), 2: against it
        const sense = s.dir === 1 ? 1 : s.dir === 2 ? -1 : 0;
        let along = 0;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const ax = p[i],
            az = p[i + 1],
            bx = p[i + 2],
            bz = p[i + 3];
          const dx = bx - ax,
            dz = bz - az,
            L = Math.hypot(dx, dz);
          if (L < 0.01) continue;
          const nx = -dz / L,
            nz = dx / L;
          // into a junction the asphalt runs on to its centre; a continuing street overlaps a hair; a dead end stops
          const e0 = i === 0 ? (s._join[0] ? (s._set[0] > 0 ? Math.min(hw, 9) : 0.3) : 0) : 0.3;
          const e1 = i === last ? (s._join[1] ? (s._set[1] > 0 ? Math.min(hw, 9) : 0.3) : 0) : 0.3;
          const sx = ax - (dx / L) * e0,
            sz = az - (dz / L) * e0,
            ex = bx + (dx / L) * e1,
            ez = bz + (dz / L) * e1;
          const b = pos.length / 3;
          pos.push(sx + nx * hw, 0, sz + nz * hw, sx - nx * hw, 0, sz - nz * hw, ex - nx * hw, 0, ez - nz * hw, ex + nx * hw, 0, ez + nz * hw);
          uv.push(hw, along - e0, -hw, along - e0, -hw, along + L + e1, hw, along + L + e1);
          for (let k = 0; k < 4; k++) {
            road.push(hw, s.len, kind);
            jn.push(s._set[0], s._set[1], sense);
          }
          idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
          along += L;
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('aRoad', new THREE.Float32BufferAttribute(road, 3));
      g.setAttribute('aJ', new THREE.Float32BufferAttribute(jn, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, material);
      m.renderOrder = 2;
      m.matrixAutoUpdate = false;
      this.group.add(m);
    }
  }

  _buildTrees(env, plan) {
    this.treeNear = { value: 0 }; // the near radius inside which trees are modelled (0: none are)
    // Far trees: a flat crown that always faces the camera, two-step lit from a fake sphere normal
    // with an ink rim, on an upright ink trunk.  Four crown shapes by species: round (planes, oaks,
    // lindens), oval (pears, ginkgos), airy (honeylocusts, pagoda trees) and conifer.  Far away a tree
    // is its crown alone (two triangles).
    const corner = [],
      part = [];
    for (const pt of [0, 1]) corner.push(-1, -1, 1, -1, 1, 1, -1, 1), part.push(pt, pt, pt, pt);
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3));
    base.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
    base.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
    base.setIndex([4, 5, 6, 4, 6, 7, 0, 1, 2, 0, 2, 3]); // the crown first: the far version draws only it
    this.treeBase = base;
    this.treeMaterial = new THREE.ShaderMaterial({
      uniforms: { ...env.uniforms, ...lineUniforms, uFar: { value: 2600 }, uNearR: this.treeNear },
      vertexShader: /* glsl */ `
        attribute vec2 aCorner; attribute float aPart; attribute vec4 aTree; attribute float aShape;   // x, z, crown radius, height
        uniform vec3 uSunDir; uniform float uFar, uNearR;
        varying vec2 vC; varying float vPart; varying float vDepth; varying float vSeed; varying float vShape; varying vec3 vSunV; varying vec2 vNdc;
        varying float vNearF;
        void main(){
          float r = aTree.z, h = aTree.w; vec3 root = vec3(aTree.x, 0.0, aTree.y);
          vec2 sc = aShape < .5 ? vec2(1.0) : aShape < 1.5 ? vec2(.74, 1.24) : aShape < 2.5 ? vec2(1.08, .96) : vec2(.72, 1.45);
          float cy = h - r * sc.y;
          vec4 mv;
          if (aPart > .5) {
            mv = viewMatrix * vec4(root + vec3(0.0, cy, 0.0), 1.0);
            mv.xy += aCorner * r * sc * 1.08;
          } else {
            vec3 toCam = cameraPosition - root;
            vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-4, 0.0, 0.0));
            mv = viewMatrix * vec4(root + right * aCorner.x * (.1 + r * .05) + vec3(0.0, (aCorner.y * .5 + .5) * cy, 0.0), 1.0);
          }
          vC = aCorner * 1.08; vPart = aPart; vShape = aShape; vDepth = -mv.z;
          // inside the near radius the tree is modelled (src/world/trees.js); the card hands over through a dither
          vNearF = uNearR > 0.0 ? smoothstep(uNearR - 14.0, uNearR, length(cameraPosition.xz - aTree.xy)) : 1.0;
          vSeed = fract(sin(dot(aTree.xy, vec2(12.9898, 78.233))) * 43758.5453);
          vSunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          gl_Position = projectionMatrix * mv;
          vNdc = gl_Position.xy / gl_Position.w;
          // a card right on top of the camera would fill the screen: those are not drawn at all
          float cd = -(viewMatrix * vec4(root + vec3(0.0, cy, 0.0), 1.0)).z;
          if (vDepth > uFar || cd < 2.5 || vNearF <= 0.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `precision highp float;
        varying vec2 vC; varying float vPart; varying float vDepth; varying float vSeed; varying float vShape; varying vec3 vSunV; varying vec2 vNdc;
        varying float vNearF;
        uniform vec2 uRes;
        ${INK_GLSL}
        void main(){
          if (vNearF < 1.0 && fade(vNearF) < .5) discard;
          vec3 c;
          if (vPart > .5) {
            float a = atan(vC.y, vC.x), r = length(vC);
            float edge, q;
            vec3 n;
            if (vShape > 2.5) {
              // conifer: three stacked tiers
              float y = vC.y * .5 + .5;                       // 0 at the bottom of the crown, 1 at the tip
              float tier = fract(y * 3.0), w = (1.0 - y) * .95 * (1.0 - tier * .35) + .04;
              if (abs(vC.x) > w || y < 0.0 || y > 1.0) discard;
              q = abs(vC.x) / w;
              edge = 1.0;
              n = normalize(vec3(vC.x / max(w, .05), .35, sqrt(max(0.0, 1.0 - q * q))));
              r = q * .9;
            } else {
              float lobes = vShape > 1.5 ? 9.0 : 7.0;
              edge = .9 + .055 * cos(a * lobes + vSeed * 6.28) + .03 * cos(a * 3.0 + vSeed * 17.0);
              if (r > edge) discard;
              // the airy species let the sky through in a few gaps
              if (vShape > 1.5 && vShape < 2.5) {
                vec2 g = vC * 2.6 + vSeed * 9.0; vec2 f = fract(g) - .5;
                if (length(f) < .17 && hash(floor(g)) > .55 && r < edge - .2) discard;
              }
              q = r / edge;
              n = vec3(vC / edge, sqrt(max(0.0, 1.0 - q * q)));
            }
            float l = dot(normalize(n), vSunV);
            vec3 lit = vShape > 1.5 && vShape < 2.5 ? mix(uParkLit, uLit, .18) : uParkLit;
            vec3 dark = vShape > 2.5 ? mix(uPark, uDeep, .28) : uPark;
            c = l > .05 ? lit : dark;
            c = mix(c, mix(uPark, uDeep, .25), step(.78, fract(vSeed * 7.13)) * .45);
            float rimW = max(.075, fwidth(r) * 1.6);
            c = mix(c, mix(uPark, uDeep, .4), step(edge - rimW * .6, r) * (vShape > 2.5 ? step(.9, q) : 1.0) * .6);
          } else c = uDeep;
          // close to the camera a tree dissolves through a dither instead of filling the screen
          float near = 1.0 - smoothstep(4.5, 5.5, vDepth);
          if (near > 0.0 && fade(1.0 - near) < .5) discard;
          // trees between the camera and the hero open up into a dither so the hero is never lost
          vec2 dv = (vNdc - uHero.xy) * vec2(uRes.x / uRes.y, 1.0);
          float clear = (1.0 - smoothstep(uHero.w * .93, uHero.w, length(dv))) * step(vDepth, uHero.z - 1.0);
          if (clear > 0.0 && fade(1.0 - clear) < .5) discard;
          gl_FragColor = vec4(air(c, hazeAmount(vDepth) * .94), 1.0);
          #include <colorspace_fragment>
        }`,
    });

    // the trees come from the plan: the census street trees where they stand, the park trees as planted
    const list = [];
    for (const t of plan ? plan.tiles : [])
      for (let i = 0; i < t.trees.length; i += 5) list.push(t.trees[i], t.trees[i + 1], t.trees[i + 3], t.trees[i + 4], t.trees[i + 2]);
    this.treeCount = list.length / 5;
    this.treeList = Float32Array.from(list); // src/world/trees.js models the ones near the camera
    this.treeBuckets = this._plant(list, 768);
  }

  /** Groups trees into buckets of size `ch`.  Dense (park) buckets show from further away. */
  _plant(list, ch) {
    const buckets = new Map();
    for (let i = 0; i < list.length; i += 5) {
      const key = Math.floor(list[i] / ch) + ',' + Math.floor(list[i + 1] / ch);
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      for (let k = 0; k < 5; k++) b.push(list[i + k]);
    }
    const out = [];
    const crownOnly = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
    for (const b of buckets.values()) {
      const n = b.length / 5,
        tree = new Float32Array(n * 4),
        shape = new Float32Array(n);
      let cx = 0,
        cz = 0;
      for (let i = 0; i < n; i++) {
        tree.set([b[i * 5], b[i * 5 + 1], b[i * 5 + 2], b[i * 5 + 3]], i * 4);
        shape[i] = b[i * 5 + 4];
        cx += b[i * 5];
        cz += b[i * 5 + 1];
      }
      cx /= n;
      cz /= n;
      let r = 0;
      for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(b[i * 5] - cx, b[i * 5 + 1] - cz));
      const aTree = new THREE.InstancedBufferAttribute(tree, 4),
        aShape = new THREE.InstancedBufferAttribute(shape, 1);
      const make = (index) => {
        const g = new THREE.InstancedBufferGeometry();
        g.index = index;
        for (const k of ['position', 'aCorner', 'aPart']) g.setAttribute(k, this.treeBase.attributes[k]);
        g.setAttribute('aTree', aTree);
        g.setAttribute('aShape', aShape);
        g.instanceCount = n;
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 6, cz), r + 14);
        return g;
      };
      const full = make(this.treeBase.index),
        far = make(crownOnly);
      const m = new THREE.Mesh(full, this.treeMaterial);
      m.matrixAutoUpdate = false;
      // a park's trees are seen across the island; a block's street trees only from nearby
      m.userData = { cx, cz, r, far: n > 700 ? 2600 : 1400, full, crown: far };
      this.group.add(m);
      out.push(m);
    }
    return out;
  }

  /** Hide tree buckets beyond their draw distance; far ones draw their crowns only. */
  update(cam) {
    for (const m of this.treeBuckets || []) {
      const u = m.userData,
        d = Math.hypot(u.cx - cam.x, u.cz - cam.z) - u.r;
      m.visible = d < u.far;
      m.geometry = d < 200 ? u.full : u.crown;
    }
  }

  _buildFarSkyline(world, env) {
    // Decorative only: boxes across the rivers so the horizon is not empty.
    // Density is boosted around the real high-rise clusters (Downtown Brooklyn,
    // Long Island City, Jersey City, Williamsburg waterfront, Hoboken).
    const rnd = mulberry32(77);
    const o = world.origin,
      rot = (o.rotDeg * Math.PI) / 180,
      cr = Math.cos(rot),
      sr = Math.sin(rot);
    const at = (lat, lon, r, h) => {
      const e = (lon - o.lon) * o.mLon,
        n = (lat - o.lat) * o.mLat;
      return { x: e * cr - n * sr, z: -(e * sr + n * cr), r, h };
    };
    const clusters = [
      at(40.6925, -73.986, 850, 170), // Downtown Brooklyn
      at(40.7475, -73.942, 700, 190), // Long Island City
      at(40.718, -74.037, 800, 210), // Jersey City waterfront
      at(40.719, -73.963, 550, 110), // Williamsburg waterfront
      at(40.74, -74.029, 500, 60), // Hoboken
      at(40.854, -73.968, 500, 100), // Fort Lee
    ];
    const polys = world.land.filter((l) => !l.m).map((l) => ({ p: Float32Array.from(l.p), n: l.p.length / 2 }));
    const inFar = (x, z) => polys.some((k) => pointInPoly(x, z, k.p, k.n));
    const prisms = [];
    const add = (x, z, w, d, h, style) => {
      prisms.push({
        pts: Float32Array.from([x - w, z - d, x + w, z - d, x + w, z + d, x - w, z + d]),
        n: 4,
        y0: 0,
        y1: h,
        style,
        seed: (rnd() * 65535) | 0,
        minx: x - w,
        maxx: x + w,
        minz: z - d,
        maxz: z + d,
      });
    };
    for (const c of clusters) {
      for (let i = 0; i < 70; i++) {
        const a = rnd() * 6.283,
          r = Math.sqrt(rnd()) * c.r;
        const x = c.x + Math.cos(a) * r,
          z = c.z + Math.sin(a) * r;
        if (!inFar(x, z)) continue;
        const f = 1 - r / c.r;
        add(x, z, 12 + rnd() * 16, 12 + rnd() * 16, 25 + rnd() * c.h * (0.3 + f), rnd() < 0.6 ? 2 : 1);
      }
    }
    for (let i = 0; i < 2600; i++) {
      const x = -6500 + rnd() * 14000,
        z = -16500 + rnd() * 25500;
      if (!inFar(x, z)) continue;
      add(x, z, 10 + rnd() * 26, 10 + rnd() * 26, 8 + rnd() * rnd() * 46, rnd() < 0.5 ? 0 : 1);
    }
    const CH = 4000,
      buckets = new Map();
    for (const p of prisms) {
      const k = Math.floor(p.minx / CH) + ',' + Math.floor(p.minz / CH);
      let b = buckets.get(k);
      if (!b) buckets.set(k, (b = []));
      b.push(p);
    }
    this.farMaterial = null;
    this._farBuckets = [...buckets.values()];
  }

  /** Far skyline shares the building material, so it is attached after the city renderer exists. */
  attachFarSkyline(material) {
    for (const list of this._farBuckets) {
      const m = new THREE.Mesh(buildPrismGeometry(list), material);
      m.matrixAutoUpdate = false;
      this.group.add(m);
    }
    this._farBuckets = null;
  }
}
