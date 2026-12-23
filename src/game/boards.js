// What a flagship wears to its races: notices.  Round the rail under its belly (src/game/flagships.js) hang the boards of
// whatever it runs in that district, one for every stop of the race, each on two rods.  Take a stop and one is knocked off
// it and falls away; the boards are how you read, at any distance, how much it has left.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, hashStr, TAU } from '../core/util.js';
import { INK, keepColour } from '../core/toon.js';

/** What each flagship's boards say, by district (src/game/chapters.js names the flagships). */
export const NOTICES = {
  downtown: ['DETOUR', 'NO STANDING', 'TOW ZONE', 'LANE CLOSED', 'ROAD WORK', 'NO THRU TRAFFIC'],
  fidi: ['FEE DUE', 'LATE CHARGE', 'NO REFUNDS', 'SIGN HERE', 'FINAL NOTICE', 'SURCHARGE'],
  midtown: ['SOLD OUT', 'NO RE-ENTRY', 'STANDING ONLY', 'CURTAIN DOWN', 'NO LATE SEATS', 'STAGE CLOSED'],
  chelsea: ['NO ENTRY', 'BY APPOINTMENT', 'DO NOT TOUCH', 'PRIVATE VIEW', 'MEMBERS ONLY', 'NO FLASH'],
  uptown: ['KEEP OFF', 'PARK CLOSED', 'NO PICNICS', 'NO KITES', 'NO SHADE', 'STAY ON PATH', 'NO NAPPING'],
  harlem: ['HALCYON', 'AIRSPACE', 'AUTHORISED ONLY', 'NO COURIERS', 'WE DELIVER', 'HALCYON PRIME', 'STAY GROUNDED'],
};
const W = 4.4,
  H = 2.1,
  PER = 1,
  ROD = 0.8, // from the rail down to a board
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

export class Boards {
  /** `boss` is the entity from Entities.spawnBoss; the boards hang off its holder. */
  constructor(boss, district) {
    const says = NOTICES[district],
      rnd = mulberry32(hashStr('boards-' + district));
    this.boss = boss;
    this.flying = [];
    // the words on the front; behind, a grey panel in a frame with a brace across it; and the two rods it hangs by
    // (every plain piece reads one pale point of the board's picture and is tinted from there)
    const face = (w, h, z, tint, back = true, x = 0, y = 0) => {
      const g = new THREE.PlaneGeometry(w, h),
        c = new THREE.Color(tint),
        n = g.attributes.uv.count;
      if (back) g.rotateY(Math.PI);
      if (tint !== '#ffffff') for (let i = 0; i < n; i++) g.attributes.uv.setXY(i, 0.9, 0.08);
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat()), 3));
      return g.translate(x, y, z);
    };
    const rod = (x, back) => face(0.14, ROD, back ? -0.02 : 0, '#3a4560', back, x, H / 2 + ROD / 2);
    this.geo = mergeGeometries([
      face(W, H, 0, '#ffffff', false),
      face(W, H, -0.01, '#4a5570'),
      face(W - 0.36, H - 0.36, -0.03, '#939db1'),
      face(W - 0.36, 0.26, -0.05, '#5d6884'),
      ...[-1.5, 1.5].flatMap((x) => [rod(x, false), rod(x, true)]),
    ]);
    this.mats = says.map((t) => keepColour(new THREE.MeshBasicMaterial({ map: board(t), vertexColors: true, fog: false })));
    // as many layers as there are stops to take.  They start off and go on as the count comes up, so the flagship is
    // dressed in front of you
    const L = (boss.spec?.shields || 4) + 2,
      n = L * PER,
      [R, y] = boss.rail,
      k = Math.min(1, (2 * R * Math.sin(Math.PI / n)) / (W + 0.4)); // as large as fits round the rail
    this.layers = Array.from({ length: L }, (_, i) => {
      const meshes = [];
      for (let j = 0; j < PER; j++) {
        const q = i * PER + j,
          a = ((i + j * L) / n) * TAU,
          m = new THREE.Mesh(this.geo, this.mats[q % this.mats.length]);
        m.position.set(Math.sin(a) * R, y - (ROD + H / 2) * k, Math.cos(a) * R);
        m.rotation.set(0, a, (rnd() - 0.5) * 0.05);
        m.userData.home = { p: m.position.clone(), r: m.rotation.clone(), k };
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
        for (const m of l.meshes) m.scale.setScalar(e * m.userData.home.k);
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
