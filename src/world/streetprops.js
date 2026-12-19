// Street furniture placed from the real street map: lamp posts where the road shader
// prints its night-time light pools, signals at real intersections, a hydrant on a
// corner of every junction and subway entrances (rails and green globes) at every real
// station.  (The parks, plazas and piers are furnished by furniture.js.)
// Instanced per 768 m bucket; buckets beyond their draw distance are hidden.
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';
import { INK, outlineMaterial } from '../core/toon.js';

// tones: 0 ink, 1 signal gold, 2 globe mint, 3 paper, 4 lamp glass, 5 hydrant red, 6 railing green
function box(w, h, d, x, y, z, tone) {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
  g.deleteAttribute('uv');
  g.setAttribute('aTone', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(tone), 1));
  return g;
}
function kit(parts) {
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
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('aTone', new THREE.BufferAttribute(tone, 1));
  return out;
}

const KITS = {
  // the cobra-head lamp: +z reaches out over the road
  lamp: () =>
    kit([box(0.3, 0.7, 0.3, 0, 0.35, 0, 0), box(0.14, 7.4, 0.14, 0, 3.7, 0, 0), box(0.1, 0.1, 2.2, 0, 7.35, 1.05, 0), box(0.36, 0.2, 0.75, 0, 7.25, 2.1, 4)]),
  signal: () =>
    kit([box(0.2, 6, 0.2, 0, 3, 0, 0), box(0.12, 0.12, 4.6, 0, 5.85, 2.3, 0), box(0.36, 1.05, 0.32, 0, 5.3, 4.4, 1), box(0.3, 0.85, 0.26, 0, 3.1, 0.24, 1)]),
  hydrant: () => kit([box(0.34, 0.55, 0.34, 0, 0.28, 0, 5), box(0.22, 0.14, 0.22, 0, 0.62, 0, 5), box(0.56, 0.11, 0.13, 0, 0.36, 0, 5)]),
  subway: () =>
    kit([
      box(1.75, 0.02, 3.0, 0, 0.012, 0, 0),
      box(0.1, 1.0, 3.2, -0.92, 0.5, 0, 6),
      box(0.1, 1.0, 3.2, 0.92, 0.5, 0, 6),
      box(1.94, 0.1, 0.1, 0, 1.0, -1.6, 6),
      box(0.08, 2.4, 0.08, -0.95, 1.2, 1.6, 0),
      box(0.08, 2.4, 0.08, 0.95, 1.2, 1.6, 0),
      box(0.34, 0.34, 0.34, -0.95, 2.55, 1.6, 2),
      box(0.34, 0.34, 0.34, 0.95, 2.55, 1.6, 2),
    ]),
};
const FAR = { lamp: 420, signal: 520, hydrant: 160, subway: 900 };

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

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...world.env.uniforms,
        uFar: { value: 500 },
        uInk: { value: new THREE.Color(INK.ink) },
        uGold: { value: new THREE.Color(INK.gold) },
        uMint: { value: new THREE.Color(INK.mint) },
        uPaper: { value: new THREE.Color(INK.paper) },
        uRed: { value: new THREE.Color(INK.red) },
      },
      vertexShader: /* glsl */ `attribute float aTone; uniform float uFar; varying vec3 vN; varying float vDepth; varying float vTone;
        void main(){ vec4 wp = instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(instanceMatrix) * normal); vTone = aTone;
          vec4 mv = viewMatrix * modelMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
          if (vDepth > uFar) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }`,
      fragmentShader: /* glsl */ `precision highp float; uniform vec3 uInk, uGold, uMint, uPaper, uRed; varying vec3 vN; varying float vDepth; varying float vTone;
        ${INK_GLSL}
        void main(){
          // the camera flies through lamp heads and signal arms: close up they dissolve instead of filling the screen
          float near = 1.0 - smoothstep(2.5, 6.0, vDepth);
          if (vDepth < 2.5 || (near > 0.0 && halftone(1.0 - near) < .5)) discard;
          float l = dot(normalize(vN), uSunDir), sh = l > .3 ? 1.0 : l > -.1 ? .82 : .66;
          vec3 c = vTone < .5 ? mix(uDeep, uInk, .5) : vTone < 1.5 ? uGold * sh : vTone < 2.5 ? mix(uMint * sh, uPaper, uNight * .6) : vTone < 3.5 ? uPaper * sh
            : vTone < 4.5 ? mix(uPaper * sh, uAccent, smoothstep(.3, .8, uNight)) : vTone < 5.5 ? uRed * sh : mix(uDeep, uMint, .32) * sh;
          gl_FragColor = vec4(printGrain(mix(c, uHaze, hazeAmount(vDepth) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.outline = outlineMaterial(INK.ink, 4.5);
    this.outline.uniforms.uScale.value = 0.7;

    this.buckets = [];
    const m4 = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0),
      one = new THREE.Vector3(1, 1, 1),
      v = new THREE.Vector3();
    for (const [kind, list] of Object.entries(spots)) {
      const geo = KITS[kind](),
        CH = kind === 'subway' ? 1e9 : 768,
        map = new Map();
      for (let i = 0; i < list.length; i += 3) {
        const key = Math.floor(list[i] / CH) + ',' + Math.floor(list[i + 1] / CH);
        let b = map.get(key);
        if (!b) map.set(key, (b = []));
        b.push(list[i], list[i + 1], list[i + 2]);
      }
      for (const b of map.values()) {
        const n = b.length / 3,
          mesh = new THREE.InstancedMesh(geo, this.material, n);
        let cx = 0,
          cz = 0;
        for (let i = 0; i < n; i++) {
          cx += b[i * 3];
          cz += b[i * 3 + 1];
          q.setFromAxisAngle(up, b[i * 3 + 2]);
          mesh.setMatrixAt(i, m4.compose(v.set(b[i * 3], 0, b[i * 3 + 1]), q, one));
        }
        cx /= n;
        cz /= n;
        let r = 0;
        for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(b[i * 3] - cx, b[i * 3 + 1] - cz));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.matrixAutoUpdate = false;
        mesh.userData = { cx, cz, r, far: FAR[kind] };
        this.group.add(mesh);
        this.buckets.push(mesh);
        if (kind === 'subway' || kind === 'signal') {
          const ol = new THREE.InstancedMesh(geo, this.outline, n);
          ol.instanceMatrix = mesh.instanceMatrix;
          ol.boundingSphere = mesh.boundingSphere;
          ol.matrixAutoUpdate = false;
          ol.userData = mesh.userData;
          this.group.add(ol);
          this.buckets.push(ol);
        }
      }
    }
  }

  update(cam) {
    for (const m of this.buckets) {
      const u = m.userData;
      m.visible = Math.hypot(u.cx - cam.x, u.cz - cam.z) - u.r < u.far;
    }
  }
}
