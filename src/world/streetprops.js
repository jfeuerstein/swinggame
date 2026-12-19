// Street furniture placed from the real street map: lamp posts where the road shader
// prints its night-time light pools, signals at real intersections, a hydrant on a
// corner of every junction and subway entrances (rails and green globes) at every real
// station.  (The parks, plazas and piers are furnished by furniture.js.)
//
// The fixtures are modelled to size in tools/blender/street_kit.py: the octagonal lamp post with its davit arm and
// cobra head, the signal pole with a mast arm, three-lens heads and street-name blades, the turned hydrant, the stair
// opening with railings and globe lamps.  Each comes in a detailed version for the few dozen nearest the camera and
// a light one out to a few hundred metres; the two hand over through the print's halftone, like the trees, and the
// light ones dissolve the same way at the edge of their reach.  The signals run their own red-amber-green cycle.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { INK_GLSL } from './sky.js';
import { CASTER_LAYER } from './shadows.js';
import { INK, outlineMaterial } from '../core/toon.js';

// how far each kind is drawn (lo), how many at most, and the radius and count of the detailed ones (hi)
const CFG = {
  lamp: { lo: 300, cap: 360, hi: 70, hiCap: 28, outline: [true, false] },
  signal: { lo: 380, cap: 140, hi: 90, hiCap: 14, outline: [true, true] },
  hydrant: { lo: 150, cap: 60, hi: 45, hiCap: 10, outline: [true, false] },
  subway: { lo: 900, cap: 40, hi: 110, hiCap: 6, outline: [true, true] },
};
const KINDS = Object.keys(CFG);
const CELL = 64;
const FADE = 10; // the halftone hand-over band, detailed to light
const EDGE = 40; // ... and the light ones' dissolve at the edge of their reach

/** The kit GLB as one geometry per fixture and level: position, normal and a tone per vertex. */
async function loadKits(url) {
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
    if (!parts.length) continue;
    let n = 0;
    for (const g of parts) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3),
      nor = new Float32Array(n * 3),
      tone = new Float32Array(n);
    let o = 0;
    for (const g of parts) {
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      tone.set(g.attributes.aTone.array, o);
      o += g.attributes.position.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('aTone', new THREE.BufferAttribute(tone, 1));
    out[root.name] = geo;
  }
  return out;
}

/** The ink outline wants one averaged normal per corner, or the hull splits open at every hard edge. */
function hull(geo) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.attributes.position.clone());
  const w = mergeVertices(g, 1e-3);
  w.computeVertexNormals();
  return w;
}

export class StreetProps {
  constructor(scene, world, stations) {
    this.group = new THREE.Group();
    this.group.name = 'props';
    scene.add(this.group);
    const city = world.city,
      streets = world.streets;
    const free = (x, z) => city.heightAt(x, z) === 0 && world.isLand(x, z) && !world.ground.parkAt(x, z);
    const spots = { lamp: [], signal: [], hydrant: [], subway: [] };
    const put = (kind, x, z, fx, fz) => spots[kind].push(x, z, Math.atan2(fx, fz));

    // lamps: every 32 m along each street, alternating sides, lined up with the road shader's light pools
    for (const sg of streets.segs) {
      if (sg.type !== 1 || !sg.atGrade || sg.len < 24) continue;
      const hw = sg.w / 2,
        p = sg.pts,
        e = Math.min(hw, 9);
      let along = -e,
        k = 0;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i],
          az = p[i + 1],
          dx = p[i + 2] - ax,
          dz = p[i + 3] - az,
          L = Math.hypot(dx, dz);
        if (L < 0.01) continue;
        const nx = -dz / L,
          nz = dx / L;
        for (let d = 16 + Math.ceil((along - 16) / 32) * 32; d < along + L; d += 32, k++) {
          const t = d - along,
            s = (k + (sg.id & 1)) % 2 ? 1 : -1;
          if (t < 6 || t > L - 6) continue;
          const x = ax + (dx / L) * t + nx * s * (hw + 0.5),
            z = az + (dz / L) * t + nz * s * (hw + 0.5);
          if (free(x, z)) put('lamp', x, z, -nx * s, -nz * s);
        }
        along += L;
      }
    }
    // signals and hydrants at junctions of three or more real streets
    for (const ends of streets.nodes.values()) {
      const real = ends.filter((o) => o.seg.type === 1 && o.seg.atGrade);
      if (real.length < 3) continue;
      const a = real[0],
        b = real[1],
        pa = a.seg.pts,
        pb = b.seg.pts;
      const ox = a.end === 0 ? pa[0] : pa[pa.length - 2],
        oz = a.end === 0 ? pa[1] : pa[pa.length - 1];
      const ax = a.end === 0 ? pa[2] - pa[0] : pa[pa.length - 4] - pa[pa.length - 2],
        az = a.end === 0 ? pa[3] - pa[1] : pa[pa.length - 3] - pa[pa.length - 1];
      const L = Math.hypot(ax, az) || 1,
        dx = ax / L,
        dz = az / L,
        nx = -dz,
        nz = dx;
      const along = b.seg.w / 2 + 1.4,
        side = a.seg.w / 2 + 1.0;
      const sx = ox + dx * along + nx * side,
        sz = oz + dz * along + nz * side;
      if (free(sx, sz)) put('signal', sx, sz, -nx, -nz);
      const hx = ox + dx * (along + 2.5) - nx * (side - 0.3),
        hz = oz + dz * (along + 2.5) - nz * (side - 0.3);
      if (free(hx, hz)) put('hydrant', hx, hz, nx, nz); // one on a corner of every junction
      void pb;
    }
    // subway entrances: two per station complex, on the pavement of the nearest street, stairs running along it
    for (const st of stations || []) {
      const n = streets.nearest(st.x, st.z, 120);
      if (!n) continue;
      const L = Math.hypot(n.dx, n.dz) || 1,
        dx = n.dx / L,
        dz = n.dz / L,
        nx = -dz,
        nz = dx,
        off = n.seg.w / 2 + 2.3;
      for (const sd of [1, -1]) {
        const x = n.x + nx * off * sd + dx * 6 * sd,
          z = n.z + nz * off * sd + dz * 6 * sd;
        if (free(x, z) && free(x + dx * 1.8, z + dz * 1.8)) put('subway', x, z, dx * sd, dz * sd);
      }
    }
    this.counts = Object.fromEntries(Object.entries(spots).map(([k, v]) => [k, v.length / 3]));
    this.spots = Object.fromEntries(Object.entries(spots).map(([k, v]) => [k, Float32Array.from(v)]));
    // a grid of 64 m cells per kind, so a query touches only the cells in reach
    this.cells = {};
    for (const kind of KINDS) {
      const list = this.spots[kind],
        cells = new Map();
      for (let i = 0; i < list.length / 3; i++) {
        const k = this._key(Math.floor(list[i * 3] / CELL), Math.floor(list[i * 3 + 1] / CELL));
        let c = cells.get(k);
        if (!c) cells.set(k, (c = []));
        c.push(i);
      }
      this.cells[kind] = new Map([...cells].map(([k, v]) => [k, Int32Array.from(v)]));
    }
    this.env = world.env;
    this.sets = [];
    this._last = { x: 1e9, z: 1e9, n: 0 };
  }

  _key(ix, iz) {
    return (ix + 4096) * 8192 + (iz + 4096);
  }

  async load() {
    const kits = await loadKits('assets/models/street.glb').catch(() => null);
    if (!kits) return;
    const base = new THREE.ShaderMaterial({
      uniforms: {
        ...this.env.uniforms,
        uHiR: { value: 0 },
        uLoR: { value: 0 },
        uLod: { value: 0 },
        uInk: { value: new THREE.Color(INK.ink) },
        uGold: { value: new THREE.Color(INK.gold) },
        uAmber: { value: new THREE.Color(INK.orange) },
        uMint: { value: new THREE.Color(INK.mint) },
        uPaper: { value: new THREE.Color(INK.paper) },
        uRed: { value: new THREE.Color(INK.red) },
      },
      vertexShader: /* glsl */ `attribute float aTone; uniform float uHiR, uLoR;
        varying vec3 vN; varying vec3 vW; varying float vDepth; varying float vTone; varying float vSeed; varying float vHand; varying float vOut;
        void main(){
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); vW = wp.xyz; vTone = aTone;
          vSeed = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
          float d = length(cameraPosition.xz - root.xz);
          vHand = smoothstep(uHiR - ${FADE.toFixed(1)}, uHiR, d);
          vOut = smoothstep(uLoR - ${EDGE.toFixed(1)}, uLoR, d);
          vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `precision highp float; uniform vec3 uInk, uGold, uAmber, uMint, uPaper, uRed; uniform float uLod;
        varying vec3 vN; varying vec3 vW; varying float vDepth; varying float vTone; varying float vSeed; varying float vHand; varying float vOut;
        ${INK_GLSL}
        void main(){
          // detailed near, light beyond: across the hand-over band each pixel shows exactly one of them
          if (uLod > .5) { if (vHand > 0.0 && halftone(vHand) > .5) discard; }
          else if ((vHand < 1.0 && halftone(vHand) < .5) || (vOut > 0.0 && halftone(1.0 - vOut) < .5)) discard;
          // the camera flies through lamp heads and signal arms: close up they dissolve instead of filling the screen
          float near = 1.0 - smoothstep(2.5, 6.0, vDepth);
          if (vDepth < 2.5 || (near > 0.0 && halftone(1.0 - near) < .5)) discard;
          vec3 n = normalize(vN);
          float l = dot(n, uSunDir), sun = l > .05 ? sunLight(vW, n) : 0.0, sh = mix(.74, 1.0, sun);
          vec3 iron = mix(uDeep, uInk, .5);
          vec3 c = vTone < .5 ? mix(iron, uPaper, sun * .16)
            : vTone < 1.5 ? uGold * sh
            : vTone < 2.5 ? mix(uMint * sh, uPaper, uNight * .6)
            : vTone < 3.5 ? uPaper * sh
            : vTone < 4.5 ? mix(uPaper * sh, uAccent, smoothstep(.3, .8, uNight))
            : vTone < 5.5 ? uRed * sh
            : vTone < 6.5 ? mix(uDeep, uMint, .32) * sh
            : vTone < 9.5 ? vec3(0.0)
            : mix(uDeep, uMint, .5) * sh;
          if (vTone > 6.5 && vTone < 9.5) {
            // each signal runs its own cycle: a long green, a short amber, a long red
            float ph = fract(uTime / 46.0 + vSeed), lit = ph < .46 ? 9.0 : ph < .54 ? 8.0 : 7.0;
            vec3 lens = vTone < 7.5 ? uRed : vTone < 8.5 ? uAmber : uMint;
            c = abs(vTone - lit) < .5 ? mix(lens, vec3(1.0), .3) : mix(uDeep, lens, .28);
          }
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const outline = outlineMaterial(INK.ink, 4.5);
    outline.uniforms.uScale.value = 0.7;
    for (const kind of KINDS) {
      const cfg = CFG[kind],
        reach = { uHiR: { value: cfg.hi }, uLoR: { value: cfg.lo } };
      const set = { kind, cfg, reach, meshes: [], outlines: [] };
      ['lo', 'hi'].forEach((lod, li) => {
        const geo = kits[kind + '_' + lod];
        if (!geo) return;
        const mat = base.clone();
        mat.uniforms = { ...base.uniforms, ...reach, uLod: { value: li } };
        const cap = li ? cfg.hiCap : cfg.cap;
        const mesh = new THREE.InstancedMesh(geo, mat, cap);
        mesh.name = 'street_' + kind + '_' + lod;
        mesh.count = 0;
        mesh.visible = false;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        if (li) mesh.layers.enable(CASTER_LAYER); // the near ones throw real shadows across the pavement
        this.group.add(mesh);
        set.meshes[li] = mesh;
        if (cfg.outline[1 - li]) {
          const ol = new THREE.InstancedMesh(hull(geo), outline, cap);
          ol.instanceMatrix = mesh.instanceMatrix;
          ol.count = 0;
          ol.visible = false;
          ol.frustumCulled = false;
          ol.matrixAutoUpdate = false;
          this.group.add(ol);
          set.outlines[li] = ol;
        }
      });
      this.sets.push(set);
    }
    this._sel = new Int32Array(4096);
    this._dist = new Float32Array(4096);
  }

  /** Re-pick the fixtures in reach when the camera has moved a few metres. */
  update(cam) {
    if (!this.sets.length) return;
    const L = this._last;
    if (Math.hypot(cam.x - L.x, cam.z - L.z) < 4 && ++L.n < 30) return;
    L.x = cam.x;
    L.z = cam.z;
    L.n = 0;
    for (const set of this.sets) this._pick(set, cam);
  }

  _pick(set, cam) {
    const { cfg, kind } = set,
      list = this.spots[kind],
      cells = this.cells[kind],
      sel = this._sel,
      dist = this._dist;
    let n = 0;
    const r = cfg.lo,
      x0 = Math.floor((cam.x - r) / CELL),
      x1 = Math.floor((cam.x + r) / CELL),
      z0 = Math.floor((cam.z - r) / CELL),
      z1 = Math.floor((cam.z + r) / CELL);
    for (let ix = x0; ix <= x1; ix++)
      for (let iz = z0; iz <= z1; iz++) {
        const c = cells.get(this._key(ix, iz));
        if (!c) continue;
        for (let k = 0; k < c.length && n < sel.length; k++) {
          const i = c[k],
            d = Math.hypot(list[i * 3] - cam.x, list[i * 3 + 1] - cam.z);
          if (d < r) {
            sel[n] = i;
            dist[n++] = d;
          }
        }
      }
    const order = Array.from({ length: n }, (_, k) => k).sort((a, b) => dist[a] - dist[b]);
    // too many for a cap: keep the nearest and pull that reach in to match
    set.reach.uLoR.value = n > cfg.cap ? dist[order[cfg.cap]] : r;
    set.reach.uHiR.value = Math.min(cfg.hi, n > cfg.hiCap ? dist[order[cfg.hiCap]] : cfg.hi);
    const hiR = set.reach.uHiR.value,
      m4 = (this._m4 ||= new THREE.Matrix4()),
      q = (this._q ||= new THREE.Quaternion()),
      p = (this._p ||= new THREE.Vector3()),
      one = (this._one ||= new THREE.Vector3(1, 1, 1)),
      up = (this._up ||= new THREE.Vector3(0, 1, 0));
    const counts = [0, 0];
    for (let k = 0; k < Math.min(n, cfg.cap); k++) {
      const i = sel[order[k]],
        d = dist[order[k]];
      q.setFromAxisAngle(up, list[i * 3 + 2]);
      m4.compose(p.set(list[i * 3], 0, list[i * 3 + 1]), q, one);
      if (d < hiR && set.meshes[1] && counts[1] < cfg.hiCap) set.meshes[1].setMatrixAt(counts[1]++, m4);
      if (d > hiR - FADE && set.meshes[0] && counts[0] < cfg.cap) set.meshes[0].setMatrixAt(counts[0]++, m4);
    }
    set.meshes.forEach((m, li) => {
      if (!m) return;
      m.count = counts[li];
      m.visible = m.count > 0;
      const ol = set.outlines[li];
      if (ol) {
        ol.count = m.count;
        ol.visible = m.visible;
      }
      if (!m.count) return;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      m.instanceMatrix.needsUpdate = true;
    });
  }
}
