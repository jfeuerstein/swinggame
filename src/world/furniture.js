// The planned furniture: benches, lamps and bins along the park paths, hoops, nets and handball walls
// on the courts, climbing frames and swings in the playgrounds, tables and planters in the plazas,
// lamps and railings along the piers and esplanades, fences round the courts and the vacant lots,
// cooling towers on the roofs (each set wholly on its own roof by roofspace.js).  Placed by
// tools/build_ground.py, modelled in Blender (tools/blender/props_kit.py -> assets/models/props.glb).
// Merged into one static mesh per 256 m chunk near the camera; far chunks are freed.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { INK_GLSL } from './sky.js';
import { PROPS, RUNS } from './groundplan.js';
import { placeCooling } from './roofspace.js';

const CH = 256,
  NEAR = 200,
  SMALL = 75,
  FREE = 640;
// the small things (benches, bins, tables, headstones...) are drawn only in the chunks close by
const SMALLK = new Set(['bench', 'bin', 'table', 'planter', 'bollard', 'mooring', 'drinker', 'stone', 'shrub', 'spray', 'swings', 'boulder']);
const P = Object.fromEntries(PROPS.map((k, i) => [k, i]));
const R = Object.fromEntries(RUNS.map((k, i) => [k, i]));

/** Reads the kit GLB into plain arrays per kit: positions, normals, tones, triangles. */
async function loadKits(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const kits = {};
  gltf.scene.updateMatrixWorld(true);
  for (const root of gltf.scene.children) {
    if (!root.name.startsWith('kit_')) continue;
    const pos = [],
      nor = [],
      tone = [],
      idx = [];
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(),
      m = new THREE.Matrix4(),
      nm = new THREE.Matrix3(),
      v = new THREE.Vector3();
    root.traverse((o) => {
      if (!o.isMesh) return;
      m.multiplyMatrices(inv, o.matrixWorld);
      nm.getNormalMatrix(m);
      const g = o.geometry,
        t = +((o.material.name || '').match(/tone_(\d+)/) || [0, 0])[1],
        base = pos.length / 3,
        P_ = g.attributes.position,
        N = g.attributes.normal;
      for (let i = 0; i < P_.count; i++) {
        v.fromBufferAttribute(P_, i).applyMatrix4(m);
        pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        nor.push(v.x, v.y, v.z);
        tone.push(t);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
      else for (let i = 0; i < P_.count; i++) idx.push(base + i);
    });
    kits[root.name.slice(4)] = { pos: Float32Array.from(pos), nor: Float32Array.from(nor), tone: Float32Array.from(tone), idx: Uint32Array.from(idx) };
  }
  return kits;
}

const VERT = /* glsl */ `attribute float aTone; attribute vec2 aUV;
varying vec3 vN; varying float vDepth; varying float vTone; varying vec2 vUV2; varying vec3 vW;
void main(){ vN = normal; vTone = aTone; vUV2 = aUV;
  vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`;

const FRAG = /* glsl */ `precision highp float;
varying vec3 vN; varying float vDepth; varying float vTone; varying vec2 vUV2; varying vec3 vW;
${INK_GLSL}
void main(){
  // the camera swings through lamp heads and fences: close up they dissolve instead of filling the screen
  float near = 1.0 - smoothstep(2.0, 5.0, vDepth);
  if (vDepth < 1.6 || (near > 0.0 && halftone(1.0 - near) < .5)) discard;
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float l = dot(n, uSunDir), sh = l > .3 ? 1.0 : l > -.1 ? .84 : .68;
  float t = floor(vTone + .5);
  vec3 iron = mix(uDeep, vec3(.09, .11, .2), .4), green = mix(uDeep, uPark, .42);
  vec3 c;
  if (t < .5) c = iron * (.85 + .15 * sh);
  else if (t < 3.5) c = mix(uLow, uLit, .3) * sh;
  else if (t < 4.5) c = mix(mix(uLow, uLit, .3) * sh, uAccent, smoothstep(.3, .8, uNight));
  else if (t < 6.5) c = green * (.8 + .2 * sh);
  else if (t < 7.5) c = mix(uHalf, uWalk, .45) * sh;
  else if (t < 8.5) c = mix(uWalk, uShade, .3) * sh;
  else if (t < 9.5) c = mix(uPark, uParkLit, l > .3 ? .7 : l > -.1 ? .35 : .1);
  else if (t < 10.5) c = mix(uAccent, uHalf, .3) * sh;
  else if (t < 11.5) c = mix(uShade, uMid, .35) * sh;
  else if (t < 12.5) {                                  // chain-link: a diamond lattice of wire
    vec2 p = vec2(vUV2.x + vUV2.y, vUV2.x - vUV2.y) / .14;
    vec2 f = abs(fract(p) - .5);
    float wire = step(.36, max(f.x, f.y));
    float far = smoothstep(14.0, 40.0, vDepth);
    if (mix(wire, halftone(.72), far) < .5 && far < .99) discard;
    if (far >= .99 && halftone(.72) < .5) discard;
    c = mix(uShade, uDeep, .35);
  }
  else if (t < 13.5) c = mix(uWater, uMid, .3);
  else if (t < 14.5) c = mix(uDeep, uShade, .3);
  else if (t < 15.5) c = mix(uWalk, uLow, .35) * sh;
  else if (t < 16.5) {                                  // pickets: upright bars
    float bar = step(.62, fract(vUV2.x / .13));
    float far = smoothstep(20.0, 60.0, vDepth);
    if (mix(bar, halftone(.6), far) < .5 && vUV2.y > .12 && vUV2.y < .98) discard;
    c = green * (.8 + .2 * sh);
  } else {                                              // hoarding: green plywood sheets
    c = mix(uPark, uDeep, .38) * sh;
    c = mix(c, uDeep, step(.97, fract(vUV2.x / 1.22)) * .5);
  }
  gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
  #include <colorspace_fragment>
}`;

// a run of fence or railing, built from boxes and a panel: [height, post spacing, panel tone]
const RUN = { chainlink: [3.0, 3.0, 12], lowfence: [1.1, 2.4, 16], railing: [1.1, 2.5, 16], hoarding: [2.4, 2.44, 17], rail: [0, 0, 0], hedge: [0.9, 0, 9] };

export class Furniture {
  static async load(scene, env, plan, city) {
    const kits = await loadKits('assets/models/props.glb').catch(() => null);
    return new Furniture(scene, env, plan, city, kits);
  }

  constructor(scene, env, plan, city, kits) {
    this.group = new THREE.Group();
    this.group.name = 'furniture';
    scene.add(this.group);
    this.city = city;
    this.kits = kits;
    this.material = new THREE.ShaderMaterial({ uniforms: env.uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
    this.chunks = new Map();
    this.counts = {};
    const chunk = (x, z) => {
      const k = Math.floor(x / CH) + ',' + Math.floor(z / CH);
      let c = this.chunks.get(k);
      if (!c) this.chunks.set(k, (c = { x: (Math.floor(x / CH) + 0.5) * CH, z: (Math.floor(z / CH) + 0.5) * CH, props: [], runs: [], mesh: null }));
      return c;
    };
    for (const t of plan.tiles) {
      for (let i = 0; i < t.props.length; i += 6) {
        chunk(t.props[i + 1], t.props[i + 2]).props.push(i, t.props);
        const name = PROPS[t.props[i]];
        this.counts[name] = (this.counts[name] || 0) + 1;
      }
      for (let i = 0; i < t.runs.length; i += 5) chunk((t.runs[i + 1] + t.runs[i + 3]) / 2, (t.runs[i + 2] + t.runs[i + 4]) / 2).runs.push(i, t.runs);
    }
    this.live = 0;
  }

  update(cam, budgetMs = 4) {
    if (!this.kits) return;
    const t0 = performance.now();
    for (const c of this.chunks.values()) {
      const d = Math.hypot(c.x - cam.x, c.z - cam.z) - CH * 0.71;
      if (d < NEAR && !c.mesh && !c.empty && performance.now() - t0 < budgetMs) this._build(c);
      if (c.mesh) {
        c.mesh.visible = d < NEAR;
        c.mesh.geometry.setDrawRange(0, d < SMALL ? Infinity : c.bigCount);
        if (d > FREE) {
          this.group.remove(c.mesh);
          c.mesh.geometry.dispose();
          c.mesh = null;
          this.live--;
        }
      }
    }
  }

  _build(c) {
    const pos = [],
      nor = [],
      tone = [],
      uv = [],
      idx = [];
    const add = (kit, x, y, z, yaw, sx = 1, sy = 1, sz = 1) => {
      const k = this.kits[kit];
      if (!k) return;
      const cy = Math.cos(yaw),
        sn = Math.sin(yaw),
        base = pos.length / 3;
      for (let i = 0; i < k.pos.length; i += 3) {
        const lx = k.pos[i] * sx,
          ly = k.pos[i + 1] * sy,
          lz = k.pos[i + 2] * sz;
        pos.push(x + lx * cy + lz * sn, y + ly, z - lx * sn + lz * cy);
        let nx = k.nor[i] / sx,
          ny = k.nor[i + 1] / sy,
          nz = k.nor[i + 2] / sz;
        const L = Math.hypot(nx, ny, nz) || 1;
        nx /= L;
        ny /= L;
        nz /= L;
        nor.push(nx * cy + nz * sn, ny, -nx * sn + nz * cy);
        uv.push(0, 0);
      }
      for (let i = 0; i < k.tone.length; i++) tone.push(k.tone[i]);
      for (let i = 0; i < k.idx.length; i++) idx.push(base + k.idx[i]);
    };
    // an upright quad from a to b, y0..y1, with (along, height) for the pattern
    const quad = (ax, az, bx, bz, y0, y1, t, along0) => {
      const b = pos.length / 3,
        L = Math.hypot(bx - ax, bz - az),
        nx = -(bz - az) / L,
        nz = (bx - ax) / L;
      pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
      for (let i = 0; i < 4; i++) nor.push(nx, 0, nz), tone.push(t);
      uv.push(along0, y0, along0 + L, y0, along0 + L, y1, along0, y1);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    // a box along a to b: w wide, from y0 to y1
    const bar = (ax, az, bx, bz, w, y0, y1, t) => {
      const L = Math.hypot(bx - ax, bz - az) || 1,
        nx = (-(bz - az) / L) * w * 0.5,
        nz = ((bx - ax) / L) * w * 0.5;
      quad(ax + nx, az + nz, bx + nx, bz + nz, y0, y1, t, 0);
      quad(bx - nx, bz - nz, ax - nx, az - nz, y0, y1, t, 0);
      const b = pos.length / 3;
      pos.push(ax + nx, y1, az + nz, bx + nx, y1, bz + nz, bx - nx, y1, bz - nz, ax - nx, y1, az - nz);
      for (let i = 0; i < 4; i++) nor.push(0, 1, 0), tone.push(t), uv.push(0, 0);
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    };
    const post = (x, z, w, h, t) => bar(x - w / 2, z, x + w / 2, z, w, 0, h, t);

    // fences and railings first, then the big kits, then the small ones: far chunks draw up to bigCount
    for (let j = 0; j < c.runs.length; j += 2) {
      const i = c.runs[j],
        a = c.runs[j + 1];
      const kind = RUNS[a[i]],
        ax = a[i + 1],
        az = a[i + 2],
        bx = a[i + 3],
        bz = a[i + 4];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.3) continue;
      const [h, sp, pt] = RUN[kind];
      if (kind === 'rail') {
        // two running rails on the ballast
        const nx = (-(bz - az) / L) * 0.72,
          nz = ((bx - ax) / L) * 0.72;
        for (const s of [1, -1]) bar(ax + nx * s, az + nz * s, bx + nx * s, bz + nz * s, 0.08, 0, 0.16, 0);
        continue;
      }
      // posts at the start of each span (the next run carries the end post), a panel and a top rail
      const n = Math.max(1, Math.round(L / sp));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        post(ax + (bx - ax) * t, az + (bz - az) * t, kind === 'chainlink' ? 0.06 : 0.07, h + 0.05, kind === 'chainlink' ? 0 : 6);
      }
      quad(ax, az, bx, bz, kind === 'hoarding' ? 0 : 0.05, h, pt, 0);
      if (kind !== 'hoarding') bar(ax, az, bx, bz, 0.05, h - 0.05, h + 0.02, kind === 'chainlink' ? 0 : 6);
      if (kind === 'railing') bar(ax, az, bx, bz, 0.09, h, h + 0.06, 6);
    }
    const order = [];
    for (let j = 0; j < c.props.length; j += 2) order.push(j);
    const small = (j) => (SMALLK.has(PROPS[c.props[j + 1][c.props[j]]]) ? 1 : 0);
    order.sort((u, v) => small(u) - small(v));
    let bigCount = -1;
    for (const j of order) {
      const i = c.props[j],
        a = c.props[j + 1];
      if (bigCount < 0 && small(j)) bigCount = idx.length;
      const kind = PROPS[a[i]],
        x = a[i + 1],
        z = a[i + 2],
        yaw = a[i + 3],
        p1 = a[i + 4],
        p2 = a[i + 5];
      if (kind === 'net') add(p1 ? 'vnet' : 'net', x, 0, z, yaw);
      else if (kind === 'stone') add(['stone', 'cross', 'obelisk'][p1 % 3], x, 0, z, yaw);
      else if (kind === 'fountain') add('fountain', x, 0, z, yaw, p1, Math.min(2, 1 + Math.max(0, p1 - 2) * 0.12), p1);
      else if (kind === 'boulder') {
        const s = 0.6 + p1 * 0.35;
        add('boulder', x, 0, z, yaw, s, s, s);
      } else if (kind === 'climber') {
        const s = 1 + p1 * 0.15;
        add('climber', x, 0, z, yaw, s, s, s);
      } else if (kind === 'shrub') {
        const s = 0.8 + (p1 % 3) * 0.2;
        add('shrub', x, 0, z, yaw, s, s, s);
      } else if (kind === 'cooling') {
        // on the roof under most of it, square to that roof and wholly inside it (roofspace.js); left out where the
        // survey's outline falls on open ground
        const f = this.city.roofPlant ? this.city.roofPlant.at(a, i) : placeCooling(this.city, x, z, yaw, p1 / 4, p2 / 4);
        if (f) add('cooling', f.x, f.y, f.z, f.yaw, f.L, Math.min(4.5, 1.8 + Math.min(f.L, f.W) * 0.45), f.W);
      } else add(kind, x, 0, z, yaw);
    }
    c.bigCount = bigCount < 0 ? idx.length : bigCount;
    if (!idx.length) {
      c.empty = true;
      return;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aTone', new THREE.Float32BufferAttribute(tone, 1));
    g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.material);
    m.matrixAutoUpdate = false;
    this.group.add(m);
    c.mesh = m;
    this.live++;
  }
}
