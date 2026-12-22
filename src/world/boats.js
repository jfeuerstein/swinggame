// A few boats working the rivers: the orange Staten Island ferry out of the Battery,
// tour boats and tugs on the Hudson and the East River.  Flat colours, a thin outline,
// a little bob and a paper wake.  Purely decorative.
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';
import { INK, outlineMaterial } from '../core/toon.js';

function part(w, h, d, x, y, z, col) {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
  g.deleteAttribute('uv');
  const c = new THREE.Color(col),
    n = g.attributes.position.count,
    a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = c.r;
    a[i * 3 + 1] = c.g;
    a[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function join(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry(),
    pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o);
    nor.set(g.attributes.normal.array, o);
    col.set(g.attributes.color.array, o);
    o += g.attributes.position.count * 3;
  }
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
const MODELS = {
  ferry: () =>
    join([
      part(9, 2.6, 46, 0, 1.0, 0, INK.orange),
      part(8.2, 2.4, 34, 0, 3.5, 0, INK.paper),
      part(7, 2, 20, 0, 5.7, 0, INK.orange),
      part(1.2, 3, 1.2, 0, 8, 2, INK.ink),
    ]),
  tour: () => join([part(5, 1.6, 22, 0, 0.6, 0, INK.paper), part(4.4, 2, 14, 0, 2.4, -1, '#3a4470'), part(4.6, 0.3, 15, 0, 3.55, -1, INK.paper)]),
  tug: () => join([part(4.5, 1.8, 12, 0, 0.7, 0, INK.brick), part(3.2, 2.4, 4.5, 0, 2.8, -1.2, INK.paper), part(0.9, 2.2, 0.9, 0, 4.6, -1.6, INK.ink)]),
};
// routes in lat/lon, ping-ponged.  Points are mid-channel, measured from the real shorelines in the city data
// (tools/test/world.js checks that every route stays on the water).
const HUDSON = [
  [40.705, -74.0306],
  [40.715, -74.0255],
  [40.725, -74.0213],
  [40.735, -74.0192],
  [40.745, -74.01725],
  [40.755, -74.0141],
  [40.765, -74.0084],
  [40.775, -74.00105],
  [40.785, -73.99445],
  [40.795, -73.9877],
];
const EAST = [
  [40.7125, -73.9724],
  [40.72, -73.9691],
  [40.7275, -73.9664],
  [40.75, -73.9637],
  [40.7575, -73.95725],
];
export const ROUTES = [
  [
    'ferry',
    [
      [40.6975, -74.0175],
      [40.689, -74.024],
      [40.672, -74.042],
      [40.645, -74.07],
    ],
    7,
  ],
  [
    'ferry',
    [
      [40.645, -74.07],
      [40.672, -74.042],
      [40.689, -74.024],
      [40.6975, -74.0175],
    ],
    7,
  ],
  ['tour', HUDSON, 6],
  ['tug', HUDSON.slice(2, 9).reverse(), 4],
  ['tour', EAST, 5],
  ['tug', EAST.slice().reverse(), 4],
];

export class Boats {
  constructor(scene, world) {
    this.group = new THREE.Group();
    this.group.name = 'boats';
    scene.add(this.group);
    const mat = new THREE.ShaderMaterial({
      uniforms: world.env.uniforms,
      vertexColors: true,
      vertexShader: `varying vec3 vN; varying vec3 vC; varying float vDepth; void main(){ vN = normalize(mat3(modelMatrix) * normal); vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vC; varying float vDepth;
        ${INK_GLSL}
        void main(){ float l = dot(normalize(vN), uSunDir); vec3 c = vC * (l > .3 ? 1.0 : l > -.1 ? .82 : .64); c = mix(c, uShade, uNight * .4);
          gl_FragColor = vec4(air(c, hazeAmount(vDepth) * .94), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const ol = outlineMaterial(INK.ink);
    ol.uniforms.uColor = world.env.uniforms.uDeep; // the hour's own dark, and thin: only the courier wears a heavy line
    ol.uniforms.uScale.value = 0.5;
    const wakeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    const wakeMat = new THREE.MeshBasicMaterial({ color: INK.paper, transparent: true, opacity: 0.35, depthWrite: false });
    this.boats = ROUTES.map(([kind, pts, speed], i) => {
      const geo = MODELS[kind]();
      const g = new THREE.Group();
      const hull = new THREE.Mesh(geo, mat),
        line = new THREE.Mesh(geo, ol);
      const len = kind === 'ferry' ? 46 : kind === 'tour' ? 22 : 12,
        wid = kind === 'ferry' ? 9 : 5;
      const wake = new THREE.Mesh(wakeGeo, wakeMat);
      wake.scale.set(wid * 1.05, 1, len * 0.8);
      wake.position.set(0, -0.35, len * 0.5);
      g.add(hull, line, wake);
      this.group.add(g);
      const path = pts.map(([la, lo]) => world.project(la, lo));
      let total = 0;
      const seg = [];
      for (let k = 0; k + 1 < path.length; k++) {
        const L = Math.hypot(path[k + 1].x - path[k].x, path[k + 1].z - path[k].z);
        seg.push(L);
        total += L;
      }
      return { g, path, seg, total, speed, s: (i * 997) % total, dir: 1, phase: i * 1.7 };
    });
  }

  update(dt, t) {
    for (const b of this.boats) {
      b.s += b.speed * dt * b.dir;
      if (b.s > b.total) {
        b.s = b.total;
        b.dir = -1;
      } else if (b.s < 0) {
        b.s = 0;
        b.dir = 1;
      }
      let r = b.s,
        k = 0;
      while (k < b.seg.length - 1 && r > b.seg[k]) {
        r -= b.seg[k];
        k++;
      }
      const A = b.path[k],
        B = b.path[k + 1],
        f = Math.min(1, r / b.seg[k]);
      const dx = (B.x - A.x) * b.dir,
        dz = (B.z - A.z) * b.dir;
      b.g.position.set(A.x + (B.x - A.x) * f, -1.2 + Math.sin(t * 1.3 + b.phase) * 0.15, A.z + (B.z - A.z) * f);
      b.g.rotation.set(Math.sin(t * 0.9 + b.phase) * 0.02, Math.atan2(-dx, -dz), 0);
    }
  }
}
