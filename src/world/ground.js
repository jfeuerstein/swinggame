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
        // pavement: one flat ink with scored flagstones up close
        vec2 f = abs(fract(vW.xz / 1.6) - .5);
        float line = smoothstep(.465, .5, max(f.x, f.y)) * smoothstep(70.0, 14.0, vDepth);
        vec3 c = mix(uWalk, uShade, line * .45);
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
    const CH = 1536;
    const buckets = new Map();
    for (const s of streets.segs) {
      const k = Math.floor(s.mx / CH) + ',' + Math.floor(s.mz / CH);
      let b = buckets.get(k);
      if (!b) buckets.set(k, (b = []));
      b.push(s);
    }
    const material = mat(env, /* glsl */ `
      void main(){
        // vUv.x: metres from centreline, vUv.y: metres along; vCol: (halfWidth, length, kind)
        float hw = vCol.x * 40.0, len = vCol.y * 1000.0, kind = vCol.z * 4.0;
        float lod = smoothstep(240.0, 50.0, vDepth);
        vec3 c = uStreet;
        float fromEnd = min(vUv.y, len - vUv.y);
        float mid = smoothstep(7.0, 10.0, fromEnd);
        float ax = abs(vUv.x);
        // kerb line in the deepest ink
        c = mix(c, uDeep, smoothstep(hw - .55, hw - .25, ax) * .8);
        if (kind > 2.5) c = mix(c, uAccent, smoothstep(.13, .07, abs(ax - .2)) * mid * lod);        // two-way: double centre line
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
        // zebra crossings near intersections
        float zeb = step(3.0, fromEnd) * step(fromEnd, 6.2) * step(.5, fract(vUv.x / 1.2)) * step(ax, hw - .6);
        c = mix(c, uLow, zeb * lod * .8 * step(14.0, len) * step(kind, 3.5) * step(.5, kind));
        // after dark the street lamps print discs of accent ink on the asphalt
        float lamp = step(length(vec2((fract(vUv.y / 32.0) - .5) * 32.0, ax - (hw - 1.6))), 2.3);
        c = mix(c, uAccent, lamp * uNight * .3 * lod);
        gl_FragColor = ink(c);
        #include <colorspace_fragment>
      }`, { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false });
    for (const list of buckets.values()) {
      const pos = [], uv = [], col = [], idx = [];
      for (const s of list) {
        const hw = s.w / 2, p = s.pts;
        let along = 0;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
          const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
          if (L < 0.01) continue;
          const nx = -dz / L, nz = dx / L;
          // extend each piece slightly so intersections are filled
          const e = i === 0 || i + 4 >= p.length ? Math.min(hw, 9) : 0.3;
          const sx = ax - (dx / L) * (i === 0 ? e : 0.3), sz = az - (dz / L) * (i === 0 ? e : 0.3);
          const ex = bx + (dx / L) * (i + 4 >= p.length ? e : 0.3), ez = bz + (dz / L) * (i + 4 >= p.length ? e : 0.3);
          const b = pos.length / 3;
          pos.push(sx + nx * hw, 0, sz + nz * hw, sx - nx * hw, 0, sz - nz * hw, ex - nx * hw, 0, ez - nz * hw, ex + nx * hw, 0, ez + nz * hw);
          uv.push(hw, along, -hw, along, -hw, along + L, hw, along + L);
          const kind = s.type === 2 ? 4 : s.dir === 3 ? 3 : s.dir === 0 ? 0 : 1;
          for (let k = 0; k < 4; k++) col.push(hw / 40, s.len / 1000, kind / 4);
          idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
          along += L;
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, material);
      m.renderOrder = 2; m.matrixAutoUpdate = false;
      this.group.add(m);
    }
  }

  _buildTrees(env, city) {
    // Poster trees: a scalloped paper disc for the crown that always faces the camera, two-step lit
    // from a fake sphere normal with an ink rim, on an upright ink trunk.  Four triangles a tree.
    const corner = [], part = [];
    for (const pt of [0, 1]) corner.push(-1, -1, 1, -1, 1, 1, -1, 1), part.push(pt, pt, pt, pt);
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3));
    base.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
    base.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
    base.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    this.treeBase = base;
    this.treeMaterial = new THREE.ShaderMaterial({
      uniforms: { ...env.uniforms, ...lineUniforms, uFar: { value: 2600 } },
      vertexShader: /* glsl */ `
        attribute vec2 aCorner; attribute float aPart; attribute vec4 aTree;     // x, z, size, seed
        uniform vec3 uSunDir; uniform float uFar;
        varying vec2 vC; varying float vPart; varying float vDepth; varying float vSeed; varying vec3 vSunV; varying vec2 vNdc;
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
          // a card right on top of the camera would fill the screen: those are not drawn at all
          float cd = -(viewMatrix * vec4(root + vec3(0.0, 4.0 * sz, 0.0), 1.0)).z;
          if (vDepth > uFar || cd < 2.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `precision highp float;
        varying vec2 vC; varying float vPart; varying float vDepth; varying float vSeed; varying vec3 vSunV; varying vec2 vNdc;
        uniform vec2 uRes;
        ${INK_GLSL}
        void main(){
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
          // close to the camera a tree dissolves through a halftone instead of filling the screen
          float near = 1.0 - smoothstep(4.0, 9.0, vDepth);
          if (near > 0.0 && halftone(1.0 - near) < .5) discard;
          // trees between the camera and the hero open up into a halftone so the hero is never lost
          vec2 dv = (vNdc - uHero.xy) * vec2(uRes.x / uRes.y, 1.0);
          float clear = (1.0 - smoothstep(uHero.w * .7, uHero.w, length(dv))) * step(vDepth, uHero.z - 1.0);
          if (clear > 0.0 && halftone(1.0 - clear) < .5) discard;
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
  }

  /** Street trees along the narrower streets (and a few avenues), on the kerb side of the pavement. */
  plantStreetTrees(streets, city) {
    const rnd = mulberry32(5150), list = [];
    for (const sg of streets.segs) {
      if (sg.type !== 1 || sg.len < 30) continue;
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
