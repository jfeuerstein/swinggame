// Everything at street level: the island itself (real shoreline), rivers,
// parks, road surfaces with lane markings, park trees and the far shores.
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';
import { mulberry32, pointInPoly } from '../core/util.js';
import { buildPrismGeometry } from './cityrender.js';
import { lineUniforms, makeLineMaterial, buildOutlineGeometry } from './inklines.js';

const COMMON_V = /* glsl */ `
varying vec3 vW; varying float vDepth; varying vec2 vUv; varying vec3 vCol;
void main(){ vUv = uv;
  #ifdef USE_COLOR
  vCol = color;
  #else
  vCol = vec3(1.0);
  #endif
  vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`;
const HEAD_F = /* glsl */ `precision highp float;
varying vec3 vW; varying float vDepth; varying vec2 vUv; varying vec3 vCol;
${INK_GLSL}
// ground inks fade smoothly into the haze layer (buildings step, the ground does not)
vec4 ink(vec3 c){ return vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0); }`;

function mat(env, frag, opts = {}) {
  return new THREE.ShaderMaterial({ uniforms: env.uniforms, vertexShader: COMMON_V, fragmentShader: HEAD_F + frag, ...opts });
}

const TREE_CELL = 64, NEAR_MAX = 420;

/** Merges non-indexed parts that all carry position, normal and aPart. */
function mergeParts(parts) {
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), part = new Float32Array(n);
  let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); part.set(g.attributes.aPart.array, o); o += g.attributes.position.count; }
  return { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 3), aPart: new THREE.BufferAttribute(part, 1) };
}

function triangulate(flat) {
  const n = flat.length / 2, contour = [];
  for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(flat[i * 2], flat[i * 2 + 1]));
  return THREE.ShapeUtils.triangulateShape(contour, []);
}

function polyMesh(polys, y, material, skirt = 0) {
  const pos = [], idx = [];
  for (const flat of polys) {
    const base = pos.length / 3, n = flat.length / 2;
    for (let i = 0; i < n; i++) pos.push(flat[i * 2], y, flat[i * 2 + 1]);
    for (const f of triangulate(flat)) idx.push(base + f[0], base + f[2], base + f[1]);
    if (skirt) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, b = pos.length / 3;
        pos.push(flat[i * 2], y, flat[i * 2 + 1], flat[j * 2], y, flat[j * 2 + 1], flat[j * 2], y - skirt, flat[j * 2 + 1], flat[i * 2], y - skirt, flat[i * 2 + 1]);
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

export class Ground {
  constructor(world, streets, scene, env, city) {
    this.world = world;
    this.group = new THREE.Group(); this.group.name = 'ground';
    scene.add(this.group);
    this.landPolys = world.land.filter((l) => l.m).map((l) => {
      const p = Float32Array.from(l.p);
      let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
      for (let i = 0; i < p.length; i += 2) { minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]); minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]); }
      return { p, n: p.length / 2, minx, maxx, minz, maxz };
    });
    this.parks = world.parks.map((k) => {
      const p = Float32Array.from(k.p);
      let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
      for (let i = 0; i < p.length; i += 2) { minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]); minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]); }
      return { name: k.n, area: k.a, p, n: p.length / 2, minx, maxx, minz, maxz };
    });

    // --- water
    const water = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), mat(env, /* glsl */ `
      void main(){
        // flat ink with rows of short wave dashes, the way a poster draws a river
        float lod = smoothstep(1800.0, 120.0, vDepth);
        float row = vW.z / 7.0 + sin(vW.x * .02 + uTime * .25) * .22;
        float fw = fwidth(row);
        float line = 1.0 - smoothstep(.04, .04 + fw * 1.5 + .02, abs(fract(row) - .5));
        float gap = step(.5, noise(vec2(vW.x * .045 + uTime * .12 + floor(row) * 3.7, floor(row) * 1.9)));
        // a second, finer set of dashes between the rows up close
        float row2 = row + .5, line2 = 1.0 - smoothstep(.03, .03 + fw * 1.5 + .02, abs(fract(row2) - .5));
        float gap2 = step(.62, noise(vec2(vW.x * .09 - uTime * .2 + floor(row2) * 5.1, floor(row2) * 2.3))) * smoothstep(400.0, 80.0, vDepth);
        vec3 c = mix(uWater, uWaterLine, max(line * gap, line2 * gap2 * .7) * lod * .85);
        // a broken column of light under the sun or moon
        vec2 sd = normalize(uSunDir.xz + vec2(1e-4)); vec2 tc = normalize(vW.xz - cameraPosition.xz);
        float glit = smoothstep(.965, .995, dot(sd, tc)) * step(.35, noise(vW.xz * vec2(.03, .5)));
        c = mix(c, uDisc, glit * .55 * step(.5, fract(vW.z / 3.5)));
        gl_FragColor = ink(c);
        #include <colorspace_fragment>
      }`));
    water.position.y = -1.6; water.renderOrder = -10; water.matrixAutoUpdate = false; water.updateMatrix();
    this.group.add(water);

    // --- far shores (other boroughs + NJ): flat, hazy
    const far = polyMesh(world.land.filter((l) => !l.m).map((l) => l.p), -0.4, mat(env, /* glsl */ `
      void main(){ gl_FragColor = ink(mix(uShade, uWalk, .45));
        #include <colorspace_fragment>
      }`), 2.5);
    this.group.add(far);

    // --- Manhattan land: sidewalk concrete
    const land = polyMesh(world.land.filter((l) => l.m).map((l) => l.p), 0, mat(env, /* glsl */ `
      void main(){
        // between the sidewalks: lots, yards and plazas in a darker ink than the pavement, so streets read as streets.
        // The world is laid out on the street grid, so plots are grid-aligned cells.
        float lod = smoothstep(90.0, 16.0, vDepth);
        vec3 c = mix(uWalk, uStreet, .3);
        vec2 cell = floor(vW.xz / vec2(26.0, 34.0)), cf = fract(vW.xz / vec2(26.0, 34.0));
        float h = hash(cell + 17.0), inset = step(.07, cf.x) * step(cf.x, .93) * step(.06, cf.y) * step(cf.y, .94);
        // parking: asphalt with painted bays
        float park = step(h, .3) * inset;
        float bay = step(.88, fract(vW.x / 2.6)) * step(.08, fract(vW.z / 12.0)) * step(fract(vW.z / 12.0), .42);
        c = mix(c, mix(mix(uStreet, uWalk, .2), uLow, bay * lod * .55), park);
        // courtyards: lawn behind a hedge line
        float yard = step(.3, h) * step(h, .42) * inset;
        float hedge = yard * (1.0 - step(.11, cf.x) * step(cf.x, .89) * step(.1, cf.y) * step(cf.y, .9));
        c = mix(c, mix(uPark, uWalk, .25), yard);
        c = mix(c, mix(uPark, uDeep, .35), hedge);
        // concrete on the rest, in big scored slabs
        vec2 f = abs(fract(vW.xz / 3.2) - .5);
        float line = smoothstep(.47, .5, max(f.x, f.y)) * lod * (1.0 - park) * (1.0 - yard);
        c = mix(c, uDeep, line * .18);
        if (vW.y < -0.05) c = uDeep;                      // sea wall
        gl_FragColor = ink(c);
        #include <colorspace_fragment>
      }`), 3.2);
    this.group.add(land);

    // --- parks
    const park = polyMesh(this.parks.map((p) => p.p), 0, mat(env, /* glsl */ `
      void main(){
        // lawns: broad mown stripes in two park inks, soft patches, and a light stipple up close
        float lawn = step(.5, noise(vW.xz * .016));
        float fw = fwidth(vW.x / 7.0);
        float stripe = mix(smoothstep(.48 - fw, .52 + fw, abs(fract(vW.x / 7.0) - .5) * 2.0), .5, smoothstep(.15, .6, fw));
        vec2 g = vW.xz / 2.4; vec2 id = floor(g);
        float dot_ = (1.0 - smoothstep(.12, .17, length(fract(g) - .5 - (vec2(hash(id), hash(id + 7.0)) - .5) * .5))) * smoothstep(90.0, 20.0, vDepth) * step(.55, hash(id + 3.0));
        vec3 c = mix(uPark, uParkLit, .18 + stripe * .22 + lawn * .3);
        c = mix(c, uParkLit, dot_ * .7);
        gl_FragColor = ink(c);
        #include <colorspace_fragment>
      }`, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }));
    park.renderOrder = 1;
    this.group.add(park);

    // --- ink outlines: the island's shoreline and every park edge
    const lm = makeLineMaterial(env);
    const shore = new THREE.Mesh(buildOutlineGeometry(world.land.filter((l) => l.m).map((l) => l.p), 0.04), lm);
    const parkEdge = new THREE.Mesh(buildOutlineGeometry(this.parks.map((p) => p.p), 0.06), lm);
    for (const m of [shore, parkEdge]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 3; this.group.add(m); }

    // --- roads
    this._buildRoads(streets, env);
    // --- trees
    this._buildTrees(env, city);
    // --- far-shore skyline (procedural, purely decorative)
    this._buildFarSkyline(world, env);
  }

  /** Only Manhattan island itself (not Roosevelt, Randall's or Governors Island, which have no bridges in the game). */
  isMainland(x, z) {
    if (!this.main) {
      let best = null, ba = -1;
      for (const l of this.landPolys) { let a = 0; for (let i = 0, j = l.n - 1; i < l.n; j = i++) a += (l.p[j * 2] + l.p[i * 2]) * (l.p[j * 2 + 1] - l.p[i * 2 + 1]); a = Math.abs(a) / 2; if (a > ba) { ba = a; best = l; } }
      this.main = best;
    }
    const l = this.main;
    return x >= l.minx && x <= l.maxx && z >= l.minz && z <= l.maxz && pointInPoly(x, z, l.p, l.n);
  }

  isLand(x, z) {
    for (const l of this.landPolys) {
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
    // so no street's markings ever print across another, and the crossings sit just outside it.
    const nodes = new Map(), nk = (x, z) => Math.round(x / 2) + ',' + Math.round(z / 2);
    const ends = (sg) => {
      const p = sg.pts, m = p.length;
      const dir = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az) || 1; return [(bx - ax) / L, (bz - az) / L]; };
      return [{ x: p[0], z: p[1], d: dir(p[0], p[1], p[2], p[3]) }, { x: p[m - 2], z: p[m - 1], d: dir(p[m - 2], p[m - 1], p[m - 4], p[m - 3]) }];
    };
    for (const sg of segs) {
      sg._ends = ends(sg);
      sg._ends.forEach((e, k) => { const key = nk(e.x, e.z); let n = nodes.get(key); if (!n) nodes.set(key, (n = [])); n.push({ sg, k, e }); });
    }
    for (const sg of segs) {
      sg._set = [0, 0]; sg._join = [false, false];
      sg._ends.forEach((e, k) => {
        const here = nodes.get(nk(e.x, e.z)) || [];
        let set = 0, join = false;
        for (const o of here) {
          if (o.sg === sg) continue;
          join = true;
          const c = e.d[0] * o.e.d[0] + e.d[1] * o.e.d[1];
          if (c < -0.9) continue;                                   // the same street carrying straight on
          const sn = Math.max(0.34, Math.sqrt(Math.max(0, 1 - c * c)));
          set = Math.max(set, (o.sg.w / 2) / sn + (sg.w / 2) * Math.abs(c) / sn);
        }
        sg._set[k] = Math.min(set, 30); sg._join[k] = join;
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
      uniforms: env.uniforms, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 aRoad; attribute vec3 aJ;           // aRoad: halfWidth, length, kind; aJ: setback at the start, at the end, one-way sense
        varying vec3 vW; varying float vDepth; varying vec2 vUv; varying vec3 vCol; varying vec3 vJ;
        void main(){ vUv = uv; vCol = aRoad; vJ = aJ;
          vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: HEAD_F + /* glsl */ `
      varying vec3 vJ;
      void main(){
        // vUv.x: metres from centreline (+ is the left of travel), vUv.y: metres along
        float hw = vCol.x, len = vCol.y, kind = vCol.z;
        float lod = smoothstep(240.0, 50.0, vDepth);
        vec3 c = uStreet;
        float a0 = vUv.y - vJ.x, a1 = (len - vUv.y) - vJ.y;          // metres outside the junction at either end
        float out0 = step(0.0, a0) * step(0.0, a1);                     // 0 inside a junction box: plain asphalt there
        float ax = abs(vUv.x);
        // kerb line in the deepest ink, which stops where the crossing street begins
        c = mix(c, uDeep, smoothstep(hw - .55, hw - .25, ax) * .8 * out0);
        float mid = out0 * smoothstep(5.0, 8.0, min(a0, a1));
        if (kind > 2.5 && kind < 3.5) c = mix(c, uAccent, smoothstep(.13, .07, abs(ax - .2)) * mid * lod);        // two-way: double centre line
        float lanes = max(1.0, floor((hw * 2.0 - 4.4) / 3.2 + .5));
        if (lanes > 1.5) {
          float lw = (hw * 2.0 - 4.4) / lanes;
          float lx = (vUv.x + hw - 2.2) / lw;
          float inner = step(.5, lx) * step(lx, lanes - .5);
          float ln = smoothstep(.08, .04, abs(fract(lx + .5) - .5) * lw);
          float dash = step(.5, fract(vUv.y / 9.0));
          if (kind > 2.5 && abs(lx - lanes * .5) < .3) ln = 0.0;
          c = mix(c, uLow, ln * dash * inner * mid * lod * .8);
        }
        // the asphalt is not one clean sheet: patched trenches a tone darker, and a manhole every so often
        vec2 pc = vec2(floor((vUv.x + hw) / 2.6), floor(vUv.y / 8.5)), pf = fract(vec2((vUv.x + hw) / 2.6, vUv.y / 8.5));
        float ph = hash(pc + len);
        float patch_ = step(.84, ph) * step(.08, pf.x) * step(pf.x, .92) * step(.04, pf.y) * step(pf.y, .3 + .6 * fract(ph * 9.0));
        c = mix(c, mix(uStreet, uDeep, .4), patch_ * lod * out0 * .8);
        vec2 mc = vec2((fract(vUv.y / 23.0) - .5) * 23.0, vUv.x - (hash(vec2(floor(vUv.y / 23.0), len)) - .5) * hw);
        float mh = length(mc), hole = step(.5, hash(vec2(floor(vUv.y / 23.0) + 3.0, len)));
        c = mix(c, mix(uStreet, uLow, .22), (1.0 - smoothstep(.5, .56, mh)) * hole * lod * out0);
        c = mix(c, mix(uStreet, uDeep, .5), (1.0 - smoothstep(.04, .07, abs(mh - .36))) * hole * lod * out0);
        // crossings just outside each junction, and a stop line across the lanes that arrive there
        float z0 = step(.6, a0) * step(a0, 3.8) * step(.5, vJ.x), z1 = step(.6, a1) * step(a1, 3.8) * step(.5, vJ.y);
        float zeb = max(z0, z1) * step(.5, fract(vUv.x / 1.2)) * step(ax, hw - .6) * step(kind, 3.5) * step(.5, kind);
        c = mix(c, uLow, zeb * lod * .85);
        float arrive = vJ.z > .5 ? step(4.3, a1) * step(a1, 4.8) * step(.5, vJ.y) : vJ.z < -.5 ? step(4.3, a0) * step(a0, 4.8) * step(.5, vJ.x) : 0.0;
        c = mix(c, uLow, arrive * step(ax, hw - .6) * lod * .85);
        // highways: a shoulder line each side, no crossings
        if (kind > 3.5) c = mix(c, uLow, smoothstep(.12, .05, abs(ax - (hw - 1.4))) * out0 * lod * .7);
        // after dark the street lamps print discs of accent ink on the asphalt
        float lamp = step(length(vec2((fract(vUv.y / 32.0) - .5) * 32.0, ax - (hw - 1.6))), 2.3);
        c = mix(c, uAccent, lamp * uNight * .3 * lod * out0);
        gl_FragColor = ink(c);
        #include <colorspace_fragment>
      }`,
    });
    // sidewalks: a strip of flagstones each side of every street, drawn under the asphalt
    const walkMat = new THREE.ShaderMaterial({
      uniforms: env.uniforms, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false,
      vertexShader: /* glsl */ `varying vec3 vW; varying float vDepth; varying vec2 vUv; varying vec3 vCol;
        void main(){ vUv = uv; vCol = vec3(1.0); vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: HEAD_F + /* glsl */ `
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
      const wpos = [], wuv = [], widx = [];
      for (const s of list) {
        if (s.type === 2) continue;                           // no pavement along the highways
        const hw = s.w / 2, p = s.pts, sw = s.w > 20 ? 5.5 : 4.3;
        let along = 0;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
          const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
          if (L < 0.01) continue;
          const nx = -dz / L, nz = dx / L;
          for (const side of [1, -1]) {
            const ox = nx * side, oz = nz * side, mx = (ax + bx) / 2 + ox * (hw + sw), mz = (az + bz) / 2 + oz * (hw + sw);
            if (!this.isLand(mx, mz)) continue;               // never out over the water
            const b = wpos.length / 3;
            const i0 = hw - 0.05, i1 = hw + sw;
            wpos.push(ax + ox * i0, 0, az + oz * i0, ax + ox * i1, 0, az + oz * i1, bx + ox * i1, 0, bz + oz * i1, bx + ox * i0, 0, bz + oz * i0);
            wuv.push(0, along, sw, along, sw, along + L, 0, along + L);
            if (side > 0) widx.push(b, b + 2, b + 1, b, b + 3, b + 2); else widx.push(b, b + 1, b + 2, b, b + 2, b + 3);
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
        m.renderOrder = 1; m.matrixAutoUpdate = false;
        this.group.add(m);
      }
    }
    for (const list of buckets.values()) {
      const pos = [], uv = [], road = [], jn = [], idx = [];
      for (const s of list) {
        const hw = s.w / 2, p = s.pts, last = p.length - 4;
        const kind = s.type === 2 ? 4 : s.dir === 3 ? 3 : s.dir === 0 ? 0 : 1;
        // dir 1: traffic runs with the digitised direction (arrives at the end), 2: against it
        const sense = s.dir === 1 ? 1 : s.dir === 2 ? -1 : 0;
        let along = 0;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
          const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
          if (L < 0.01) continue;
          const nx = -dz / L, nz = dx / L;
          // into a junction the asphalt runs on to its centre; a continuing street overlaps a hair; a dead end stops
          const e0 = i === 0 ? (s._join[0] ? (s._set[0] > 0 ? Math.min(hw, 9) : 0.3) : 0) : 0.3;
          const e1 = i === last ? (s._join[1] ? (s._set[1] > 0 ? Math.min(hw, 9) : 0.3) : 0) : 0.3;
          const sx = ax - (dx / L) * e0, sz = az - (dz / L) * e0, ex = bx + (dx / L) * e1, ez = bz + (dz / L) * e1;
          const b = pos.length / 3;
          pos.push(sx + nx * hw, 0, sz + nz * hw, sx - nx * hw, 0, sz - nz * hw, ex - nx * hw, 0, ez - nz * hw, ex + nx * hw, 0, ez + nz * hw);
          uv.push(hw, along - e0, -hw, along - e0, -hw, along + L + e1, hw, along + L + e1);
          for (let k = 0; k < 4; k++) { road.push(hw, s.len, kind); jn.push(s._set[0], s._set[1], sense); }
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
      m.renderOrder = 2; m.matrixAutoUpdate = false;
      this.group.add(m);
    }
  }

  _buildTrees(env, city) {
    // Far trees are poster cards: a scalloped paper disc for the crown that always faces the camera, two-step lit
    // from a fake sphere normal with an ink rim, on an upright ink trunk.  Four triangles a tree.  Within
    // `treeSwap` metres they hand over to modelled trees (_buildNearTrees), which have real volume to move around.
    this.treeSwap = { value: 90 };
    this.treeGrid = new Map();
    const corner = [], part = [];
    for (const pt of [0, 1]) corner.push(-1, -1, 1, -1, 1, 1, -1, 1), part.push(pt, pt, pt, pt);
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3));
    base.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
    base.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
    base.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    this.treeBase = base;
    this.treeMaterial = new THREE.ShaderMaterial({
      uniforms: { ...env.uniforms, ...lineUniforms, uFar: { value: 2600 }, uSwap: this.treeSwap },
      vertexShader: /* glsl */ `
        attribute vec2 aCorner; attribute float aPart; attribute vec4 aTree;     // x, z, size, seed
        uniform vec3 uSunDir; uniform float uFar, uSwap;
        varying vec2 vC; varying float vPart; varying float vDepth; varying float vSeed; varying vec3 vSunV; varying vec2 vNdc; varying float vRoot;
        void main(){
          float sz = aTree.z; vec3 root = vec3(aTree.x, 0.0, aTree.y);
          vec4 mv;
          if (aPart > .5) {
            mv = viewMatrix * vec4(root + vec3(0.0, 5.0 * sz, 0.0), 1.0);
            mv.xy += aCorner * 3.0 * sz * 1.1;
          } else {
            vec3 toCam = cameraPosition - root;
            vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-4, 0.0, 0.0));
            mv = viewMatrix * vec4(root + right * aCorner.x * .3 * sz + vec3(0.0, (aCorner.y * .5 + .5) * 3.8 * sz, 0.0), 1.0);
          }
          vC = aCorner * 1.1; vPart = aPart; vSeed = aTree.w; vDepth = -mv.z;
          vSunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          gl_Position = projectionMatrix * mv;
          vNdc = gl_Position.xy / gl_Position.w;
          // up close the modelled trees take over (see _buildNearTrees); cards nearer than the hand-over are not drawn at all
          vRoot = distance(cameraPosition.xz, root.xz);
          if (vDepth > uFar || vRoot < uSwap - 10.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `precision highp float;
        varying vec2 vC; varying float vPart; varying float vDepth; varying float vSeed; varying vec3 vSunV; varying vec2 vNdc; varying float vRoot;
        uniform vec2 uRes; uniform float uSwap;
        ${INK_GLSL}
        void main(){
          // the hand-over to the modelled trees: the card prints through the halftone screen, the model through its gaps
          if (halftone(smoothstep(uSwap - 8.0, uSwap + 8.0, vRoot)) < .5) discard;
          vec3 c;
          if (vPart > .5) {
            float a = atan(vC.y, vC.x), r = length(vC);
            float edge = .9 + .055 * cos(a * 7.0 + vSeed * 6.28) + .03 * cos(a * 3.0 + vSeed * 17.0);
            if (r > edge) discard;
            float q = r / edge;
            vec3 n = vec3(vC / edge, sqrt(max(0.0, 1.0 - q * q)));
            float l = dot(normalize(n), vSunV);
            c = l > .05 ? uParkLit : uPark;
            c = mix(c, mix(uPark, uDeep, .25), step(.72, fract(vSeed * 7.13)) * .55);
            float rimW = max(.075, fwidth(r) * 1.6);
            c = mix(c, uDeep, step(edge - rimW, r));
          } else c = uDeep;
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });

    const rnd = mulberry32(1811);
    const list = [];
    for (const k of this.parks) {
      const want = Math.min(5200, Math.floor(k.area / 620));
      let placed = 0, tries = 0;
      while (placed < want && tries++ < want * 6) {
        const x = k.minx + rnd() * (k.maxx - k.minx), z = k.minz + rnd() * (k.maxz - k.minz);
        if (!pointInPoly(x, z, k.p, k.n)) continue;
        if (city.heightAt(x, z) > 0) continue;
        list.push(x, z, 0.75 + rnd() * 0.8, rnd());
        placed++;
      }
    }
    this.treeCount = list.length / 4;
    this.treeBuckets = this._plant(list, 640, 2600);
    this._index(list, true);
    this._buildNearTrees(env);
  }

  /** Files trees into a coarse grid so the ones around the camera can be found each time it moves. */
  _index(list, park) {
    for (let i = 0; i < list.length; i += 4) {
      const key = Math.floor(list[i] / TREE_CELL) + ',' + Math.floor(list[i + 1] / TREE_CELL);
      let c = this.treeGrid.get(key); if (!c) this.treeGrid.set(key, (c = []));
      c.push(list[i], list[i + 1], list[i + 2], list[i + 3] + (park ? 2 : 0));       // seed 0..1, +2 for a tree standing on a lawn
    }
  }

  /**
   * The trees around the camera are modelled: a tapered trunk under a crown of overlapping lobes, in three
   * habits (round, upright, spreading).  Each lobe is lit in the print's three park inks from its own sphere
   * normal and rimmed in ink where it turns away from the eye, so a crown reads as cut paper with real depth.
   * One instanced draw per habit; the instance lists are refilled as the camera moves.
   */
  _buildNearTrees(env) {
    const lobe = (cx, cy, cz, rx, ry, rz, seed, detail = 1) => {
      // the main lobe is rounder than the ones clustered on it
      const g = detail ? new THREE.IcosahedronGeometry(1, 1) : new THREE.SphereGeometry(1, 7, 5).toNonIndexed(), pos = g.attributes.position, nor = g.attributes.normal;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        // a lumpy outline, the same for every copy of a vertex so the surface stays closed
        const k = 1 + 0.17 * Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 + seed * 2.3) + 0.09 * Math.sin(z * 5.3 + seed * 1.7);
        pos.setXYZ(i, cx + x * rx * k, cy + y * ry * k, cz + z * rz * k);
        const nx = x / rx, ny = y / ry, nz = z / rz, L = Math.hypot(nx, ny, nz) || 1;
        nor.setXYZ(i, nx / L, ny / L, nz / L);
      }
      return part(g, 1);
    };
    const part = (g, id) => { g.deleteAttribute('uv'); g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(id), 1)); return g.index ? g.toNonIndexed() : g; };
    const trunk = (h, r0 = 0.22, r1 = 0.12) => part(new THREE.CylinderGeometry(r1, r0, h, 6, 1, true).translate(0, h / 2, 0), 0);
    const limb = (h, r, y, yaw, lean) => part(new THREE.CylinderGeometry(r * 0.6, r, h, 5, 1, true).translate(0, h / 2, 0).rotateZ(lean).rotateY(yaw).translate(0, y, 0), 0);
    const shade = () => part(new THREE.CircleGeometry(2.7, 12).rotateX(-Math.PI / 2).translate(0, 0.05, 0), 2);
    const habits = [
      // round: a plane or a maple
      [trunk(4.6), limb(1.8, 0.14, 3.0, 0.4, 0.7), limb(1.6, 0.13, 3.2, 3.3, 0.75), shade(),
        lobe(0, 5.2, 0, 2.6, 2.3, 2.6, 1), lobe(1.7, 4.6, 0.5, 1.7, 1.45, 1.7, 2, 0), lobe(-1.5, 4.9, 1.0, 1.8, 1.5, 1.8, 3, 0), lobe(-0.3, 4.5, -1.7, 1.7, 1.4, 1.7, 4, 0), lobe(0.3, 6.7, -0.2, 1.6, 1.3, 1.6, 5, 0)],
      // upright: a pear or a ginkgo
      [trunk(4.2, 0.19, 0.1), shade(),
        lobe(0, 4.4, 0, 2.0, 1.9, 2.0, 6), lobe(0.35, 6.0, 0.25, 1.75, 1.7, 1.75, 7, 0), lobe(-0.15, 7.5, -0.1, 1.25, 1.5, 1.25, 8, 0), lobe(-0.9, 5.0, -0.7, 1.3, 1.2, 1.3, 9, 0)],
      // spreading: a honey locust or an elm
      [trunk(4.4, 0.23, 0.13), limb(2.6, 0.15, 3.1, 1.2, 0.95), limb(2.6, 0.15, 3.1, 4.3, 0.95), shade(),
        lobe(0, 5.5, 0, 3.0, 1.75, 2.7, 10), lobe(2.2, 5.0, 0.6, 1.9, 1.25, 1.8, 11, 0), lobe(-2.2, 5.1, -0.5, 2.0, 1.3, 1.9, 12, 0), lobe(0.2, 6.5, 0.4, 1.9, 1.1, 1.8, 13, 0), lobe(-0.4, 4.9, 2.0, 1.6, 1.1, 1.5, 14, 0)],
    ];
    const material = new THREE.ShaderMaterial({
      uniforms: { ...env.uniforms, ...lineUniforms, uSwap: this.treeSwap },
      vertexShader: /* glsl */ `
        attribute float aPart; attribute vec4 aTree;     // x, z, size, seed (+2 on a lawn)
        uniform float uTime; uniform vec3 uSunDir;
        varying vec3 vN; varying vec3 vV; varying float vPart; varying float vDepth; varying float vRoot; varying float vSeed; varying float vLawn; varying vec2 vNdc;
        void main(){
          float lawn = step(1.5, aTree.w), seed = aTree.w - lawn * 2.0, sz = aTree.z;
          float a = seed * 6.2832, c = cos(a), s = sin(a);
          vec3 p = position, n = normal;
          // no two alike: each tree is turned, and stretched or squashed a little
          float tall = .88 + .3 * fract(seed * 13.7);
          p.y *= tall;
          if (aPart > .5 && aPart < 1.5) {
            // the crown stirs in the wind, more toward the top
            float w = max(0.0, p.y - 3.0);
            p.x += sin(uTime * 1.1 + seed * 40.0 + p.y * .6) * .035 * w; p.z += cos(uTime * .9 + seed * 23.0 + p.x * .5) * .03 * w;
          }
          p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c) * sz; n = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
          vec3 root = vec3(aTree.x, 0.0, aTree.y);
          // the shadow is a flat disc thrown away from the sun
          if (aPart > 1.5) p.xz -= normalize(uSunDir.xz + vec2(1e-4)) * 1.3 * sz;
          vec4 wp = vec4(root + p, 1.0);
          vec4 mv = viewMatrix * wp;
          vN = n; vV = cameraPosition - wp.xyz; vPart = aPart; vDepth = -mv.z; vSeed = seed; vLawn = lawn;
          vRoot = distance(cameraPosition.xz, root.xz);
          gl_Position = projectionMatrix * mv;
          vNdc = gl_Position.xy / gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `precision highp float;
        varying vec3 vN; varying vec3 vV; varying float vPart; varying float vDepth; varying float vRoot; varying float vSeed; varying float vLawn; varying vec2 vNdc;
        uniform vec2 uRes; uniform float uSwap;
        ${INK_GLSL}
        void main(){
          // beyond the hand-over the card prints instead (through the dots this leaves open)
          if (halftone(smoothstep(uSwap - 8.0, uSwap + 8.0, vRoot)) > .5) discard;
          vec3 n = normalize(vN), c;
          if (vPart > 1.5) {
            c = mix(vLawn > .5 ? uPark : uWalk, uDeep, vLawn > .5 ? .3 : .34);
          } else if (vPart > .5) {
            float l = dot(n, uSunDir);
            // three park inks: sunlit, turned away, and the underside of the crown
            c = l > .22 ? uParkLit : l > -.4 ? uPark : mix(uPark, uDeep, .38);
            c = mix(c, mix(uPark, uDeep, .25), step(.72, fract(vSeed * 7.13)) * .5);
            // ink where a lobe turns away from the eye: every lobe gets its own outline
            float rim = 1.0 - abs(dot(n, normalize(vV)));
            c = mix(c, uDeep, step(mix(.66, .86, smoothstep(8.0, 80.0, vDepth)), rim));
          } else c = mix(uDeep, uShade, step(.3, dot(n, uSunDir)) * .3);
          // close to the camera a tree dissolves through a halftone instead of filling the screen
          float near = 1.0 - smoothstep(2.5, 6.0, vDepth);
          if (near > 0.0 && halftone(1.0 - near) < .5) discard;
          // trees between the camera and the hero open up into a halftone so the hero is never lost
          vec2 dv = (vNdc - uHero.xy) * vec2(uRes.x / uRes.y, 1.0);
          float clear = (1.0 - smoothstep(uHero.w * .7, uHero.w, length(dv))) * step(vDepth, uHero.z - 1.0) * step(vPart, 1.5);
          if (clear > 0.0 && halftone(1.0 - clear) < .5) discard;
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.nearTrees = habits.map((parts) => {
      const base = mergeParts(parts), g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', base.position); g.setAttribute('normal', base.normal); g.setAttribute('aPart', base.aPart);
      const data = new Float32Array(NEAR_MAX * 4), attr = new THREE.InstancedBufferAttribute(data, 4);
      attr.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aTree', attr); g.instanceCount = 0;
      const m = new THREE.Mesh(g, material);
      m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false;
      this.group.add(m);
      return { mesh: m, data, attr };
    });
    this._treeAt = { x: 1e9, z: 1e9 };
  }

  /** Refill the modelled trees with whatever stands within reach of the camera (only when it has moved a few metres). */
  _nearTrees(cam) {
    const at = this._treeAt, R = this.treeSwap.value + 22;
    if (Math.hypot(cam.x - at.x, cam.z - at.z) < 9) return;
    at.x = cam.x; at.z = cam.z;
    const n = this.nearTrees.map(() => 0);
    const c0x = Math.floor((cam.x - R) / TREE_CELL), c1x = Math.floor((cam.x + R) / TREE_CELL), c0z = Math.floor((cam.z - R) / TREE_CELL), c1z = Math.floor((cam.z + R) / TREE_CELL);
    for (let a = c0x; a <= c1x; a++) for (let b = c0z; b <= c1z; b++) {
      const c = this.treeGrid.get(a + ',' + b);
      if (!c) continue;
      for (let i = 0; i < c.length; i += 4) {
        if (Math.hypot(c[i] - cam.x, c[i + 1] - cam.z) > R) continue;
        const seed = c[i + 3] % 2, h = Math.min(2, Math.floor(((seed * 5.71) % 1) * 3)), k = n[h];
        if (k >= NEAR_MAX) continue;
        this.nearTrees[h].data.set([c[i], c[i + 1], c[i + 2], c[i + 3]], k * 4); n[h]++;
      }
    }
    this.nearTrees.forEach((t, i) => { t.mesh.geometry.instanceCount = n[i]; t.mesh.visible = n[i] > 0; t.attr.needsUpdate = true; });
    this.nearTreeCount = n.reduce((a, b) => a + b, 0);
  }

  /** Street trees along the narrower streets (and a few avenues), on the kerb side of the pavement. */
  plantStreetTrees(streets, city) {
    const rnd = mulberry32(5150), list = [];
    for (const sg of streets.segs) {
      if (sg.type !== 1 || !sg.atGrade || sg.len < 30) continue;
      const side = sg.w < 14 ? 0.55 : 0.2;
      const p = sg.pts;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, L = Math.hypot(dx, dz);
        if (L < 20) continue;
        const nx = -dz / L, nz = dx / L, off = sg.w / 2 + 1.3;
        for (let t = 10; t < L - 10; t += 11 + rnd() * 5) {
          for (const sd of [1, -1]) {
            if (rnd() > side) continue;
            const x = ax + (dx / L) * t + nx * off * sd, z = az + (dz / L) * t + nz * off * sd;
            if (city.heightAt(x, z) > 0 || city.heightAt(x + nx * 1.5 * sd, z + nz * 1.5 * sd) > 0 || this.parkAt(x, z) || !this.isLand(x, z)) continue;
            list.push(x, z, 0.55 + rnd() * 0.3, rnd());
          }
        }
      }
    }
    this.streetTreeCount = list.length / 4;
    this.streetTreeBuckets = this._plant(list, 768, 650);
    this._index(list, false);
  }

  /** Groups trees into buckets of size `ch`; buckets further than `far` are hidden each frame. */
  _plant(list, ch, far) {
    const buckets = new Map();
    for (let i = 0; i < list.length; i += 4) {
      const key = Math.floor(list[i] / ch) + ',' + Math.floor(list[i + 1] / ch);
      let b = buckets.get(key); if (!b) buckets.set(key, (b = [])); b.push(list[i], list[i + 1], list[i + 2], list[i + 3]);
    }
    const out = [];
    for (const b of buckets.values()) {
      const g = new THREE.InstancedBufferGeometry();
      g.index = this.treeBase.index;
      for (const k of ['position', 'aCorner', 'aPart']) g.setAttribute(k, this.treeBase.attributes[k]);
      g.setAttribute('aTree', new THREE.InstancedBufferAttribute(Float32Array.from(b), 4));
      g.instanceCount = b.length / 4;
      let cx = 0, cz = 0; for (let i = 0; i < b.length; i += 4) { cx += b[i]; cz += b[i + 1]; }
      cx /= b.length / 4; cz /= b.length / 4;
      let r = 0; for (let i = 0; i < b.length; i += 4) r = Math.max(r, Math.hypot(b[i] - cx, b[i + 1] - cz));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 5, cz), r + 12);
      const m = new THREE.Mesh(g, this.treeMaterial);
      m.matrixAutoUpdate = false;
      m.userData = { cx, cz, r, far };
      this.group.add(m);
      out.push(m);
    }
    return out;
  }

  /** Hide tree buckets that are entirely beyond their draw distance. */
  update(cam) {
    for (const list of [this.treeBuckets, this.streetTreeBuckets]) {
      if (!list) continue;
      for (const m of list) { const u = m.userData; m.visible = Math.hypot(u.cx - cam.x, u.cz - cam.z) - u.r < u.far; }
    }
    this._nearTrees(cam);
  }

  _buildFarSkyline(world, env) {
    // Decorative only: boxes across the rivers so the horizon is not empty.
    // Density is boosted around the real high-rise clusters (Downtown Brooklyn,
    // Long Island City, Jersey City, Williamsburg waterfront, Hoboken).
    const rnd = mulberry32(77);
    const o = world.origin, rot = (o.rotDeg * Math.PI) / 180, cr = Math.cos(rot), sr = Math.sin(rot);
    const at = (lat, lon, r, h) => { const e = (lon - o.lon) * o.mLon, n = (lat - o.lat) * o.mLat; return { x: e * cr - n * sr, z: -(e * sr + n * cr), r, h }; };
    const clusters = [
      at(40.6925, -73.9860, 850, 170),   // Downtown Brooklyn
      at(40.7475, -73.9420, 700, 190),   // Long Island City
      at(40.7180, -74.0370, 800, 210),   // Jersey City waterfront
      at(40.7190, -73.9630, 550, 110),   // Williamsburg waterfront
      at(40.7400, -74.0290, 500, 60),    // Hoboken
      at(40.8540, -73.9680, 500, 100),   // Fort Lee
    ];
    const polys = world.land.filter((l) => !l.m).map((l) => ({ p: Float32Array.from(l.p), n: l.p.length / 2 }));
    const inFar = (x, z) => polys.some((k) => pointInPoly(x, z, k.p, k.n));
    const prisms = [];
    const add = (x, z, w, d, h, style) => {
      prisms.push({ pts: Float32Array.from([x - w, z - d, x + w, z - d, x + w, z + d, x - w, z + d]), n: 4, y0: 0, y1: h, style, seed: (rnd() * 65535) | 0,
        minx: x - w, maxx: x + w, minz: z - d, maxz: z + d });
    };
    for (const c of clusters) {
      for (let i = 0; i < 70; i++) {
        const a = rnd() * 6.283, r = Math.sqrt(rnd()) * c.r;
        const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
        if (!inFar(x, z)) continue;
        const f = 1 - r / c.r;
        add(x, z, 12 + rnd() * 16, 12 + rnd() * 16, 25 + rnd() * c.h * (0.3 + f), rnd() < 0.6 ? 2 : 1);
      }
    }
    for (let i = 0; i < 2600; i++) {
      const x = -6500 + rnd() * 14000, z = -16500 + rnd() * 25500;
      if (!inFar(x, z)) continue;
      add(x, z, 10 + rnd() * 26, 10 + rnd() * 26, 8 + rnd() * rnd() * 46, rnd() < 0.5 ? 0 : 1);
    }
    const CH = 4000, buckets = new Map();
    for (const p of prisms) {
      const k = Math.floor(p.minx / CH) + ',' + Math.floor(p.minz / CH);
      let b = buckets.get(k); if (!b) buckets.set(k, (b = [])); b.push(p);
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
