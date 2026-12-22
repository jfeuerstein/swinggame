// What a flagship wears to its races: notices.  Every Halcyon flagship is the same dark, coral-lined machine, hung about
// with the boards of whatever it runs in that district, one for every stop of the race, under a crown of its own.  Take a
// stop and one is knocked off it and falls away; the boards are how you read, at any distance, how much it has left.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, hashStr, TAU } from '../core/util.js';
import { INK, toonMaterial, addOutline, keepColour } from '../core/toon.js';

/** What each flagship's boards say, by district (src/game/chapters.js names the flagships). */
export const NOTICES = {
  downtown: ['DETOUR', 'NO STANDING', 'TOW ZONE', 'LANE CLOSED', 'ROAD WORK', 'NO THRU TRAFFIC'],
  fidi: ['FEE DUE', 'LATE CHARGE', 'NO REFUNDS', 'SIGN HERE', 'FINAL NOTICE', 'SURCHARGE'],
  midtown: ['SOLD OUT', 'NO RE-ENTRY', 'STANDING ONLY', 'CURTAIN DOWN', 'NO LATE SEATS', 'STAGE CLOSED'],
  chelsea: ['NO ENTRY', 'BY APPOINTMENT', 'DO NOT TOUCH', 'PRIVATE VIEW', 'MEMBERS ONLY', 'NO FLASH'],
  uptown: ['KEEP OFF', 'PARK CLOSED', 'NO PICNICS', 'NO KITES', 'NO SHADE', 'STAY ON PATH'],
  harlem: ['HALCYON', 'AIRSPACE', 'AUTHORISED ONLY', 'NO COURIERS', 'WE DELIVER', 'HALCYON PRIME'],
};
const W = 4.4,
  H = 2.1,
  PER = 1,
  CORAL = INK.coral; // Halcyon's, and nobody else's

/** One board: pale, with a coral band down one side and the words in the interface's own lettering. */
function board(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 120;
  const g = c.getContext('2d');
  const draw = () => {
    g.fillStyle = INK.ink;
    g.fillRect(0, 0, 256, 120);
    g.fillStyle = '#e9edf2';
    g.fillRect(5, 5, 246, 110);
    g.fillStyle = CORAL;
    g.fillRect(5, 5, 26, 110);
    g.fillStyle = INK.ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const words = text.split(' '),
      cut = words.length > 1 ? Math.ceil(words.length / 2) : 1,
      lines = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')].filter(Boolean);
    let s = lines.length > 1 ? 44 : 54;
    const font = () => (g.font = `800 ${s}px Archivo, Arial, sans-serif`);
    font();
    while (Math.max(...lines.map((l) => g.measureText(l).width)) > 200 && s > 16) {
      s -= 2;
      font();
    }
    lines.forEach((l, i) => g.fillText(l, 141, 62 + (i - (lines.length - 1) / 2) * s * 1.02));
  };
  draw();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  document.fonts?.load('800 44px Archivo').then(
    () => {
      draw();
      t.needsUpdate = true;
    },
    () => {},
  );
  return t;
}

const _cone = (r, h, x, y, z, n = 4) => new THREE.ConeGeometry(r, h, n).rotateY(Math.PI / 4).translate(x, y + h / 2, z);
const _box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
/** What stands on each flagship's back (front is +z, the deck at y 0): the one shape that tells it from the others. */
const CROWNS = {
  // Marquee: the arch over a theatre door
  midtown: () => [new THREE.TorusGeometry(3.4, 0.55, 4, 14, Math.PI), new THREE.TorusGeometry(2, 0.3, 4, 12, Math.PI)],
  // Skylark: a pair of swept wings
  chelsea: () =>
    [1, -1].map((s) => {
      const w = new THREE.ExtrudeGeometry(
        new THREE.Shape([new THREE.Vector2(0, 1.6), new THREE.Vector2(7.4, -3.4), new THREE.Vector2(6.2, -3.6), new THREE.Vector2(0, -1.8)]),
        { depth: 0.35, bevelEnabled: false },
      );
      w.rotateX(-Math.PI / 2).rotateZ(0.5);
      return s > 0 ? w : w.rotateY(0).applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
    }),
  // Gridlock: a rack of signal heads
  downtown: () => [-2.7, 0, 2.7].flatMap((x) => [_box(0.35, 1.1, 0.35, x, 0, 0), _box(1.5, 3.6 - Math.abs(x) * 0.25, 1.1, x, 1, 0)]),
  // Ledger: a bank tower's setbacks
  fidi: () => [_box(4.6, 1.5, 4, 0, 0, 0), _box(3.1, 1.6, 2.7, 0, 1.5, 0), _box(1.7, 1.7, 1.5, 0, 3.1, 0), _cone(0.7, 2, 0, 4.8, 0)],
  // Canopy: a parasol over the whole machine
  uptown: () => [_box(0.5, 2.2, 0.5, 0, 0, 0), new THREE.ConeGeometry(6.6, 2.1, 10, 1).translate(0, 3.1, 0)],
  // Halcyon Prime: a crown
  harlem: () => Array.from({ length: 7 }, (_, i) => ((a) => _cone(0.8, i % 2 ? 3 : 4.6, Math.cos(a) * 3, 0, Math.sin(a) * 1.8))(Math.PI * (i / 6))),
};

/** Puts a flagship's crown on its back. */
function crown(boss, district) {
  const parts = CROWNS[district]().map((g) => {
    const f = g.index ? g.toNonIndexed() : g;
    f.deleteAttribute('uv');
    return f;
  });
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  // each facet keeps one value of the coral by the way it faces: lit on top, full in front, in shade down the sides
  const N = g.attributes.normal,
    val = new Float32Array(N.count * 3),
    ink = new THREE.Color();
  for (let i = 0; i < N.count; i++) {
    const y = N.getY(i),
      z = N.getZ(i),
      x = N.getX(i);
    ink.set(y > 0.6 ? '#ffd9cc' : y < -0.35 ? '#cfa3a4' : z > 0.6 && Math.abs(x) < 0.6 ? '#ffffff' : x < 0 ? '#ece0e2' : '#cdbfc6');
    val.set([ink.r, ink.g, ink.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(val, 3));
  const top = new THREE.Group();
  top.add(new THREE.Mesh(g, toonMaterial({ color: CORAL, side: THREE.DoubleSide, vertexColors: true })));
  addOutline(top, INK.ink, 1.5).uniforms.uPush.value = 1.5;
  top.position.y = boss.top - 1.15;
  // and one eye, slung under the deck, on whoever it is racing
  const eye = new THREE.Group(),
    disc = (r, z, mat) => eye.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.5, 28).rotateX(Math.PI / 2).translate(0, 0, z), mat));
  disc(1.75, 0, toonMaterial({ color: '#2b3244' }));
  addOutline(eye, INK.ink, 1.5);
  disc(1.4, 0.14, keepColour(new THREE.MeshBasicMaterial({ color: CORAL, fog: false })));
  disc(0.85, 0.24, keepColour(new THREE.MeshBasicMaterial({ color: '#ffe9dc', fog: false })));
  disc(0.42, 0.32, keepColour(new THREE.MeshBasicMaterial({ color: INK.ink, fog: false })));
  eye.position.set(0, boss.top - 3.6, 3.3);
  boss.holder.add(top, eye);
}

export class Boards {
  /** `boss` is the entity from Entities.spawnBoss; the boards hang off its holder. */
  constructor(boss, district) {
    const says = NOTICES[district],
      rnd = mulberry32(hashStr('boards-' + district));
    this.boss = boss;
    crown(boss, district);
    this.flying = [];
    // the words on the front, and a dark back with a brace across it (each reads one point of the board's picture)
    const plain = (w, h, z, u, v) => {
      const g = new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(0, 0, z);
      for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setXY(i, u, v);
      return g;
    };
    this.geo = mergeGeometries([new THREE.PlaneGeometry(W, H), plain(W, H, 0, 0.008, 0.5), plain(0.34, H * 0.94, -0.06, 0.07, 0.5)]);
    this.mats = says.map((t) => new THREE.MeshBasicMaterial({ map: board(t), fog: false }));
    // as many layers as there are stops to take.  They start off and go on as the count comes up, so the flagship is
    // dressed in front of you
    const L = (boss.spec?.shields || 4) + 2,
      n = L * PER;
    this.layers = Array.from({ length: L }, (_, i) => {
      const meshes = [];
      for (let j = 0; j < PER; j++) {
        const q = i * PER + j,
          a = ((i + j * L) / n) * TAU + rnd() * 0.15,
          m = new THREE.Mesh(this.geo, this.mats[q % this.mats.length]);
        m.position.set(Math.sin(a) * 5, ((q % 3) - 1) * 1.7 - 0.4, Math.cos(a) * 5);
        m.rotation.set(0, a, (rnd() - 0.5) * 0.16);
        m.userData.home = { p: m.position.clone(), r: m.rotation.clone() };
        m.visible = false;
        m.frustumCulled = false;
        boss.holder.add(m);
        meshes.push(m);
      }
      return { meshes, on: false, k: 1 };
    });
  }

  /** How many layers are on. */
  get up() {
    return this.layers.filter((l) => l.on).length;
  }

  update(dt) {
    const b = this.boss,
      up = b.dead || b.vulnerable > 0 ? 0 : b.shields.filter((s) => !s.dead).length;
    this.layers.forEach((l, i) => {
      if (l.on && i >= up) this._off(l);
      else if (!l.on && i < up) {
        l.on = true;
        l.k = 0;
        for (const m of l.meshes) {
          this._drop(m);
          m.visible = true;
          m.position.copy(m.userData.home.p);
          m.rotation.copy(m.userData.home.r);
        }
      }
      // bolted on: a quick overshoot and settle
      if (l.on && l.k < 1) {
        l.k = Math.min(1, l.k + dt * 5);
        const e = l.k < 0.7 ? (l.k / 0.7) * 1.15 : 1.15 - ((l.k - 0.7) / 0.3) * 0.15;
        for (const m of l.meshes) m.scale.setScalar(e);
      }
    });
    for (const f of [...this.flying]) {
      f.t += dt;
      f.v.y -= 16 * dt;
      f.mesh.position.addScaledVector(f.v, dt);
      f.mesh.rotation.x += f.spin * dt;
      f.mesh.scale.setScalar(Math.max(0.01, 1 - f.t / 1.4));
      if (f.t > 1.4) {
        f.mesh.visible = false;
        this._drop(f.mesh);
      }
    }
  }

  _drop(mesh) {
    this.flying = this.flying.filter((f) => f.mesh !== mesh);
  }
  _off(l) {
    l.on = false;
    for (const mesh of l.meshes) {
      const h = mesh.userData.home.p,
        d = Math.hypot(h.x, h.z) || 1;
      this.flying.push({ mesh, t: 0, v: new THREE.Vector3((h.x / d) * 14, 7, (h.z / d) * 14), spin: (Math.random() - 0.5) * 14 });
    }
  }

  dispose() {
    for (const l of this.layers) for (const m of l.meshes) this.boss.holder.remove(m);
    this.geo.dispose();
    for (const m of this.mats) {
      m.map.dispose();
      m.dispose();
    }
  }
}
