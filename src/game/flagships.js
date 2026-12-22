// Halcyon's six flagships: one family of flying machine, six bodies, each made of what it runs in its district.  All of
// them have the same slate hull, the same one eye, ducted rotors and a rail round the belly that its notices hang from
// (src/game/boards.js); past that no two share an outline, so you know which it is as a shape against the sky:
//   Marquee        a theatre marquee under its arch                 (Midtown)
//   Skylark        a glider, all wing                               (Chelsea)
//   Gridlock       a gantry with three signal heads                 (Downtown)
//   Ledger         a bank: a vault door between columns, a tower    (Financial District)
//   Canopy         a striped parasol with a cabin slung under it    (Uptown)
//   Halcyon Prime  an orb inside a crown                            (Harlem)
// Built here in code, in the game's own technique: flat facets, each one value of its colour by the way it faces.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { INK, toonMaterial, addOutline, keepColour } from '../core/toon.js';
import { HERO_LAYER } from '../world/shadows.js';

const HULL = '#4b5673',
  DARK = '#303a54',
  CREAM = '#efe6d6',
  CORAL = INK.coral;
const _w = new THREE.Color('#fff3e2'),
  _d = new THREE.Color('#1c2140'),
  _c = new THREE.Color();

/** A part in one colour, every facet keeping one value of it: light on top, shade down the sides, dark below. */
function part(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const N = g.attributes.normal,
    P = g.attributes.position,
    col = new Float32Array(P.count * 3),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    q = new THREE.Vector3();
  for (let i = 0; i < P.count; i += 3) {
    q.fromBufferAttribute(P, i);
    a.fromBufferAttribute(P, i + 1).sub(q);
    b.fromBufferAttribute(P, i + 2).sub(q);
    a.cross(b).normalize();
    _c.set(hex);
    if (a.y > 0.55) _c.lerp(_w, 0.26);
    else if (a.y < -0.4) _c.lerp(_d, 0.5);
    else if (a.z < 0.35) _c.lerp(_d, a.x > 0 ? 0.34 : 0.2);
    for (let k = 0; k < 3; k++) {
      N.setXYZ(i + k, a.x, a.y, a.z);
      col.set([_c.r, _c.g, _c.b], (i + k) * 3);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const box = (w, h, d, x, y, z, hex) => part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const tube = (r0, r1, h, x, y, z, hex, n = 10) => part(new THREE.CylinderGeometry(r1, r0, h, n).translate(x, y, z), hex);
/** A flat outline (x across, y up) pushed back from z by `d`. */
const slab = (pts, d, z, hex) =>
  part(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: d, bevelEnabled: false }).translate(0, 0, z - d), hex);
/** The same outline laid flat: x across, y forward, `h` thick, its top at y. */
const plan = (pts, h, y, hex) =>
  part(
    new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: h, bevelEnabled: false })
      .rotateX(-Math.PI / 2)
      .translate(0, y - h, 0),
    hex,
  );
const ring = (r, t, y, hex, n = 28) => part(new THREE.TorusGeometry(r, t, 5, n).rotateX(Math.PI / 2).translate(0, y, 0), hex);
const duct = (x, y, z, r) => [
  part(new THREE.TorusGeometry(r, 0.26, 5, 16).rotateX(Math.PI / 2).translate(x, y, z), HULL),
  tube(0.34, 0.34, 0.5, x, y, z, DARK, 8),
];
/** The belly rail and the arms that carry it: `y` its height, `up` how far the arms reach to the hull. */
const rail = (r, y, up) => [
  ring(r, 0.15, y, HULL),
  ...[0.7, 2.45, 3.85, 5.6].map((a) => {
    const g = new THREE.CylinderGeometry(0.13, 0.13, Math.hypot(up, r * 0.45), 5).rotateX(-Math.atan2(r * 0.45, up)).translate(0, up / 2, r * 0.775);
    return part(g.rotateY(a).translate(0, y, 0), DARK);
  }),
];

/** What they show whoever is behind them: Halcyon's diamond on a plate, and a pair of tail lamps `w` apart (none: 0). */
const stern = (y, z, r, w = 0) => [
  part(new THREE.CylinderGeometry(r, r, 0.16, 4).rotateX(Math.PI / 2).translate(0, y, z), CORAL),
  ...(w ? [-1, 1].map((s) => box(r * 0.9, r * 0.34, 0.16, (s * w) / 2, y, z, CORAL)) : []),
];
const sternPlate = (y, z, r) => [
  part(new THREE.CylinderGeometry(r * 1.34, r * 1.34, 0.1, 4).rotateX(Math.PI / 2).translate(0, y, z), CREAM),
  part(new THREE.CylinderGeometry(r * 0.42, r * 0.42, 0.2, 4).rotateX(Math.PI / 2).translate(0, y, z - 0.1), DARK),
];

/** Each body: its dark parts, its coral parts, where the eye sits and how big, its rotors, and the rail the boards hang on. */
const CRAFT = {
  midtown: () => ({
    hull: [
      plan(
        [
          [-6.2, -2.8],
          [6.2, -2.8],
          [4.2, 3],
          [-4.2, 3],
        ],
        2.3,
        1.4,
        HULL,
      ),
      slab(
        [
          [-3.5, -0.62],
          [3.5, -0.62],
          [3.5, 0.62],
          [-3.5, 0.62],
        ],
        0.16,
        3.16,
        CREAM,
      ).translate(0, 0.2, 0),
      box(5.4, 0.22, 0.1, 0, 0.48, 3.2, DARK),
      box(4.2, 0.22, 0.1, -0.6, 0, 3.2, DARK),
      box(3, 3.4, 1.2, 0, 3, -0.6, DARK),
      ...sternPlate(0.3, -2.86, 0.95),
      ...Array.from({ length: 11 }, (_, i) => part(new THREE.OctahedronGeometry(0.24).translate(-4 + i * 0.8, 1.72, 3.05), CREAM)),
    ],
    livery: [
      plan(
        [
          [-6.5, -3],
          [6.5, -3],
          [4.4, 3.3],
          [-4.4, 3.3],
        ],
        0.36,
        1.72,
        CORAL,
      ),
      plan(
        [
          [-6.5, -3],
          [6.5, -3],
          [4.4, 3.3],
          [-4.4, 3.3],
        ],
        0.36,
        -0.9,
        CORAL,
      ),
      ...stern(0.3, -2.9, 0.95, 8.4),
      part(new THREE.TorusGeometry(3.7, 0.5, 4, 14, Math.PI).translate(0, 1.7, -0.3), CORAL),
      ...[-0.9, -0.45, 0, 0.45, 0.9].map((a) => part(new THREE.BoxGeometry(0.42, 2.3, 0.3).translate(0, 5.5, 0).rotateZ(a).translate(0, 1.7, -0.3), CORAL)),
    ],
    eye: [0, 3.3, 0.5, 1.75],
    ducts: [
      [-7.9, 0.4, -0.4, 1.7],
      [7.9, 0.4, -0.4, 1.7],
    ],
    rail: [5.2, -1.9, 1],
    top: 9.4,
  }),
  chelsea: () => {
    const wing = (s, inner, outer, hex, h = 0.36) => {
      const P = (k) => [s * (1.2 + k * 9.4), 1.6 - k * 4.6, 2.6 - k * 0.6]; // root to tip: out, swept back, and how deep it is
      const a = P(inner),
        b = P(outer),
        pts = [
          [a[0], a[1]],
          [b[0], b[1]],
          [b[0], b[1] - b[2]],
          [a[0], a[1] - a[2] - 0.6],
        ];
      const g = plan(s > 0 ? pts : pts.reverse(), h, 0, hex);
      return g.applyMatrix4(new THREE.Matrix4().makeRotationZ(s * 0.2)).translate(0, 1.2, 0);
    };
    return {
      hull: [
        part(new THREE.CylinderGeometry(0.35, 1.85, 8.4, 8).rotateX(-Math.PI / 2).translate(0, 0.9, -1.6), HULL),
        part(new THREE.CylinderGeometry(1.85, 1.5, 1.1, 8).rotateX(-Math.PI / 2).translate(0, 0.9, 3.1), DARK),
        wing(1, 0, 0.62, HULL),
        wing(-1, 0, 0.62, HULL),
      ],
      livery: [
        wing(1, 0.62, 1, CORAL, 0.44),
        wing(-1, 0.62, 1, CORAL, 0.44),
        ...[1, -1].map((s) =>
          slab(
            [
              [0, 0],
              [0.5, 0],
              [2.5, 4.4],
              [1.5, 4.4],
            ].map(([x, y]) => [x * s, y]),
            0.35,
            -4.2,
            CORAL,
          ).translate(0, 1.1, 0),
        ),
      ],
      eye: [0, 0.9, 3.62, 1.55],
      ducts: [
        [-4.5, 2.1, -0.4, 1.35],
        [4.5, 2.1, -0.4, 1.35],
      ],
      rail: [4.7, -2.1, 1.9],
      top: 5.4,
    };
  },
  downtown: () => ({
    hull: [
      box(13.6, 1, 1.4, 0, 4.4, 0, HULL),
      ...[-4.9, 0, 4.9].map((x) => box(0.5, 1.4, 0.5, x, 3.4, 0, DARK)),
      ...[-4.9, 4.9].flatMap((x) => [
        box(2.5, 5.4, 1.7, x, 0.2, 0, HULL),
        tube(0.72, 0.72, 0.2, x, 0, 0, CREAM)
          .rotateX(Math.PI / 2)
          .translate(0, 0.2, 0.95),
        tube(0.72, 0.72, 0.2, x, 0, 0, DARK)
          .rotateX(Math.PI / 2)
          .translate(0, -1.5, 0.95),
      ]),
      box(4.3, 5.2, 2.3, 0, 0.4, 0, HULL),
      box(3, 0.24, 1.4, 0, 3.1, 1.6, DARK),
      ...sternPlate(0.6, -1.2, 1.15),
    ],
    livery: [
      ...stern(0.6, -1.25, 1.15),
      // (its signal heads have a back each: three louvres)
      ...[-4.9, 4.9].flatMap((x) => [1.9, 0.2, -1.5].map((y) => box(1.7, 0.42, 0.14, x, y, -0.92, CORAL))),
      ...[-6, -3.6, -1.2, 1.2, 3.6, 6].map((x) => box(1.2, 1.06, 1.46, x, 4.4, 0, CORAL)),
      ...[-4.9, 4.9].flatMap((x) => [
        tube(0.74, 0.74, 0.24, x, 0, 0, CORAL)
          .rotateX(Math.PI / 2)
          .translate(0, 1.9, 0.98),
        box(1.9, 0.2, 1.1, x, 2.82, 1.2, CORAL),
      ]),
      box(4.6, 0.5, 2.6, 0, 3.1, 0, CORAL),
      box(4.6, 0.5, 2.6, 0, -2.3, 0, CORAL),
    ],
    eye: [0, 0.4, 1.3, 1.65],
    ducts: [
      [-3, 6.2, 0, 1.6],
      [3, 6.2, 0, 1.6],
    ],
    rail: [4.6, -3.2, 0.8],
    top: 6.6,
  }),
  fidi: () => ({
    hull: [
      box(10.4, 0.9, 6.4, 0, -1.9, 0, HULL),
      box(8.6, 3.6, 3.6, 0, 0.3, -0.7, DARK),
      ...[-4.4, -2.75, 2.75, 4.4].map((x) => tube(0.5, 0.42, 3.4, x, 0.2, 2.2, CREAM, 8)),
      box(10.4, 0.8, 6.4, 0, 2.3, 0, HULL),
      box(6.8, 1.7, 4.4, 0, 3.55, -0.3, HULL),
      box(4.6, 1.7, 3.2, 0, 5.25, -0.3, HULL),
      box(2.6, 1.6, 2, 0, 6.9, -0.3, HULL),
      ...[-3.5, 3.5].map((x) => box(0.8, 3.4, 0.5, x, 0.2, -2.6, CREAM)),
      ...sternPlate(0.3, -2.56, 1.15),
    ],
    livery: [
      ...stern(0.3, -2.6, 1.15, 4.4),
      box(10.8, 0.34, 6.8, 0, 2.86, 0, CORAL),
      box(7.1, 0.3, 4.7, 0, 4.5, -0.3, CORAL),
      box(4.9, 0.3, 3.5, 0, 6.2, -0.3, CORAL),
      part(new THREE.ConeGeometry(1.5, 3.4, 4).rotateY(Math.PI / 4).translate(0, 9.3, -0.3), CORAL),
      box(10.8, 0.34, 6.8, 0, -2.4, 0, CORAL),
    ],
    eye: [0, 0.3, 1.9, 1.8],
    ducts: [
      [-6.9, -1.9, 0, 1.5],
      [6.9, -1.9, 0, 1.5],
    ],
    rail: [5, -3.3, 0.7],
    top: 11,
  }),
  uptown: () => {
    const N = 12,
      R = 8.2,
      gore = (i, hex) => {
        const p = (k, r, y) => new THREE.Vector3(Math.sin((k / N) * Math.PI * 2) * r, y, Math.cos((k / N) * Math.PI * 2) * r),
          top = new THREE.Vector3(0, 7.4, 0),
          a = p(i - 0.5, R, 4.2),
          b = p(i + 0.5, R, 4.2),
          m = p(i, R * 1.01, 3.1), // the scallop hanging off the edge
          c = new THREE.Vector3(0, 6.7, 0),
          g = new THREE.BufferGeometry().setFromPoints([top, a, b, a, m, b, c, b, a, a, b, m]);
        return part(g, hex);
      };
    return {
      hull: [
        ...Array.from({ length: N }, (_, i) => (i % 2 ? gore(i, CREAM) : null)).filter(Boolean),
        tube(0.28, 0.28, 6.4, 0, 3.2, 0, DARK, 6),
        part(new THREE.CylinderGeometry(1.7, 2.7, 1.5, 10).translate(0, 1.4, 0), DARK),
        part(new THREE.CylinderGeometry(2.7, 2.2, 2.6, 10).translate(0, -0.65, 0), HULL),
      ],
      livery: [
        ...Array.from({ length: N }, (_, i) => (i % 2 ? null : gore(i, CORAL))).filter(Boolean),
        part(new THREE.CylinderGeometry(2.85, 2.85, 0.4, 10).translate(0, 0.65, 0), CORAL),
        part(new THREE.OctahedronGeometry(0.55).translate(0, 7.9, 0), CORAL),
      ],
      eye: [0, -0.7, 2.6, 1.45],
      ducts: [
        [-4.4, -0.4, 0, 1.35],
        [4.4, -0.4, 0, 1.35],
      ],
      rail: [4.6, -2.6, 0.8],
      top: 8.4,
    };
  },
  harlem: () => ({
    hull: [
      part(new THREE.IcosahedronGeometry(3.6, 1).translate(0, 1.5, 0), HULL),
      ring(6.4, 0.42, -0.6, HULL, 21),
      ...[0.52, 2.62, 3.66, 5.76].map((a) => part(new THREE.BoxGeometry(0.5, 0.4, 3.2).translate(0, 0, 4.8).rotateY(a).translate(0, -0.6, 0), DARK)),
    ],
    livery: [
      ...Array.from({ length: 9 }, (_, i) => {
        const a = ((i + 0.5) / 9) * Math.PI * 2,
          front = Math.cos(a) > 0.5; // the points in front stand lower, so the eye looks out over them
        return part(
          new THREE.ConeGeometry(1.15, front ? 2.2 : i % 2 ? 7.4 : 5.6, 4)
            .translate(0, (front ? 2.2 : i % 2 ? 7.4 : 5.6) / 2, 6.4)
            .rotateY(a)
            .translate(0, -0.4, 0),
          CORAL,
        );
      }),
      ring(6.4, 0.55, 0.05, CORAL, 21),
      part(new THREE.ConeGeometry(1, 2.6, 4).rotateX(Math.PI).translate(0, -4.4, 0), CORAL),
    ],
    eye: [0, 2.7, 3.3, 2],
    ducts: [
      [-8.3, -0.6, 0, 1.6],
      [8.3, -0.6, 0, 1.6],
    ],
    rail: [5.4, -2.6, 1.7],
    top: 7.2,
  }),
};

const cache = {};
function shapes(id) {
  return (cache[id] ||= (() => {
    const d = CRAFT[id](),
      [ex, ey, ez, er] = d.eye;
    const lens = (r, h, z, hex) => {
      const g = new THREE.CylinderGeometry(r, r, h, 26)
          .rotateX(Math.PI / 2)
          .translate(ex, ey, ez + z)
          .toNonIndexed(),
        c = new THREE.Color(hex),
        col = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
      g.deleteAttribute('uv');
      return g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    };
    const arms = d.ducts.map(([x, y, z, r]) => {
      const w = Math.abs(x) - r;
      return w > 0.2 && id !== 'downtown'
        ? box(Math.min(w, 3), 0.42, 0.6, Math.sign(x) * (Math.abs(x) - r - Math.min(w, 3) / 2 + 0.1), y, z, DARK)
        : box(0.4, 1.6, 0.4, x, y - 0.8, z, DARK);
    });
    return {
      ...d,
      hull: mergeGeometries([
        ...d.hull,
        ...arms,
        ...rail(...d.rail),
        ...d.ducts.flatMap((q) => duct(...q)),
        part(new THREE.CylinderGeometry(er * 1.24, er * 1.24, 0.6, 20).rotateX(Math.PI / 2).translate(ex, ey, ez), DARK),
      ]),
      livery: mergeGeometries(d.livery),
      eye: mergeGeometries([lens(er, 0.5, 0.14, CORAL), lens(er * 0.62, 0.5, 0.24, '#ffe9dc'), lens(er * 0.3, 0.5, 0.33, INK.ink)]),
    };
  })());
}
const _blade = new THREE.BoxGeometry(1.8, 0.08, 0.26);
const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _up = new THREE.Vector3(0, 1, 0);

/** A flagship ready to fly: { holder, inst, top, rail, turn(t) }.  The front is +z. */
export function flagship(id) {
  const d = shapes(CRAFT[id] ? id : 'midtown'),
    holder = new THREE.Group(),
    inst = new THREE.Group(),
    toon = () => toonMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const hull = new THREE.Group(),
    livery = new THREE.Group();
  hull.add(new THREE.Mesh(d.hull, toon()));
  livery.add(new THREE.Mesh(d.livery, toon()));
  // (the ring round a Halcyon machine is coral: here the coral parts carry a dark one, so the two never run together)
  addOutline(hull, INK.ink, 1.5).uniforms.uPush.value = 1.2;
  addOutline(livery, INK.ink, 1.5).uniforms.uPush.value = 1.2;
  const eye = new THREE.Mesh(d.eye, keepColour(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
  const blades = new THREE.InstancedMesh(_blade, keepColour(new THREE.MeshBasicMaterial({ color: '#aeb8cc', fog: false })), d.ducts.length * 2);
  inst.add(hull, livery, eye, blades);
  inst.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    if (!o.userData.outline) o.layers.enable(HERO_LAYER); // it throws a real shadow near the courier
  });
  holder.add(inst);
  const turn = (t) => {
    d.ducts.forEach(([x, y, z, r], i) => {
      for (const k of [0, 1]) {
        _q.setFromAxisAngle(_up, t * 17 * (i % 2 ? -1 : 1) + k * Math.PI * 0.5);
        blades.setMatrixAt(i * 2 + k, _m.compose(_p.set(x, y + 0.02, z), _q, _s.set(r * 0.98, 1, 1)));
      }
    });
    blades.instanceMatrix.needsUpdate = true;
  };
  turn(0);
  return { holder, inst, top: d.top, rail: d.rail, turn, actions: {}, mixer: null };
}
