// A district boss's disguise, in the district's medium, built in layers that match its shields: one layer for every
// shield drone up.  Each drone you break takes a layer away; when the shields come back, the layers go back on.
//   GRIDLOCK   Downtown   street notices pasted up, two to a layer; a torn sheet peels off and tumbles
//   LEDGER     FiDi       share certificates with a serial and a vermilion seal; a sheet flutters away
//   MARQUEE    Midtown    rings of chasing bulbs; a ring bursts outward and goes dark
//   SKYLARK    Chelsea    colour separations: one plate a layer (cyan, magenta, yellow, key, silver, magenta again),
//                         halftone discs pulled round the body, each off register and drifting; a plate slides off
//   CANOPY     Uptown     open umbrellas painted in watercolour, two to a layer; a lost one drops, runs and fades
//   HALCYON PRIME  Harlem  no disguise at all: the one glossy, machine-made thing in a hand-printed world, kept out of
//                          the print, until at half strength its gloss cracks and the print takes it too
// Paper (and the umbrellas' cloth) is part of the city's print, so the print pass prints it in the medium with
// everything else; the bulbs are light and the plates are already ink, so they stay in the comic layer as drawn.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, hashStr, TAU } from '../core/util.js';
import { keepComic } from '../core/toon.js';
import { rosette, washBlot } from '../ui/letters.js';

/** What each medium's boss wears, by medium id.  A medium without an entry has no disguise. */
export const DISGUISES = {
  photocopy: {
    kind: 'sheets',
    size: [4.4, 5.5],
    per: 2,
    fall: 9,
    tex: (i, seed) => noticeTexture(NOTICES[i % NOTICES.length], ['#F4F1EA', '#F5E10A', '#F4F1EA', '#C8B48A'][i % 4], seed),
  },
  engraved: { kind: 'sheets', size: [6, 4.2], per: 2, fall: 4, tex: (i, seed) => certificateTexture(i, seed) },
  neon: { kind: 'bulbs' },
  silkscreen: { kind: 'plates', size: 5.2, per: 3, fall: 1.5 },
  picture: { kind: 'wash', per: 2, fall: 7 },
  relief: { kind: 'gloss', crack: 0.5 },
};
const NOTICES = [
  ['DETOUR', '→'],
  ['NO', 'STANDING'],
  ['TOW', 'ZONE'],
  ['LANE', 'CLOSED'],
  ['ROAD', 'WORK'],
  ['NO THRU', 'TRAFFIC'],
  ['WARDEN', 'ON DUTY'],
];

/** A sheet with torn (or, for certificates, deckled) edges: the cut-out is the texture's alpha. */
function sheetPath(g, W, H, rnd, depth) {
  g.beginPath();
  const n = 18,
    j = () => depth * (0.3 + rnd() * 0.7);
  for (let i = 0; i <= n; i++) g.lineTo((W * i) / n, j());
  for (let i = 0; i <= n; i++) g.lineTo(W - j(), (H * i) / n);
  for (let i = n; i >= 0; i--) g.lineTo((W * i) / n, H - j());
  for (let i = n; i >= 0; i--) g.lineTo(j(), (H * i) / n);
  g.closePath();
}

function noticeTexture(lines, paper, seed) {
  const W = 256,
    H = 320,
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d'),
    rnd = mulberry32(seed);
  sheetPath(g, W, H, rnd, 16);
  g.fillStyle = paper;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = '#111';
  g.fillRect(0, 0, W, 14);
  g.fillRect(0, H - 14, W, 14); // the copier's black edges
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    let s = 92;
    g.font = `${s}px Letter, Impact, sans-serif`;
    while (g.measureText(lines[i]).width > W - 40 && s > 30) {
      s -= 4;
      g.font = `${s}px Letter, Impact, sans-serif`;
    }
    g.fillStyle = '#111';
    g.fillText(lines[i], W / 2, 112 + i * 98);
  }
  g.fillStyle = 'rgba(17,17,17,0.55)';
  for (let i = 0; i < 220; i++) {
    g.beginPath();
    g.arc(rnd() * W, rnd() * H, 0.6 + rnd() * 1.5, 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 3; i++) {
    g.fillStyle = 'rgba(17,17,17,0.12)';
    g.fillRect(rnd() * W, 0, 1 + rnd() * 3, H);
  }
  // tape at two corners
  g.fillStyle = 'rgba(200,180,138,0.95)';
  for (const [x, y, r] of [
    [30, 26, -0.7],
    [W - 30, H - 26, -0.7],
  ]) {
    g.save();
    g.translate(x, y);
    g.rotate(r);
    g.fillRect(-34, -11, 68, 22);
    g.restore();
  }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** LEDGER's share certificates: cream bond, a guilloche frame, a vermilion seal and the carrier's serial. */
function certificateTexture(i, seed) {
  const W = 352,
    H = 248,
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d'),
    rnd = mulberry32(seed),
    GREEN = '#1F4D3A';
  sheetPath(g, W, H, rnd, 5);
  g.fillStyle = '#F2EAD3';
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(31,77,58,0.16)';
  g.lineWidth = 1;
  for (let y = 0; y < H; y += 3) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  g.strokeStyle = GREEN;
  g.lineWidth = 2.5;
  g.strokeRect(14, 14, W - 28, H - 28);
  g.lineWidth = 1;
  g.strokeRect(22, 22, W - 44, H - 44);
  for (const [x, y] of [
    [30, 30],
    [W - 30, 30],
    [30, H - 30],
    [W - 30, H - 30],
  ])
    rosette(g, x, y, 22, GREEN, 2, 0.8);
  g.textAlign = 'center';
  g.fillStyle = GREEN;
  g.font = 'bold 30px Banknote, Cinzel, serif';
  g.fillText('CERTIFICATE', W / 2, 74);
  g.font = 'bold 15px Banknote, Cinzel, serif';
  g.fillText('HALCYON AUDIT CARRIER', W / 2, 100);
  g.fillText('ONE SHARE · FULLY PAID', W / 2, 120);
  rosette(g, W / 2 - 80, 170, 34, GREEN, 3, 0.9);
  g.fillStyle = '#B5372C';
  g.beginPath();
  for (let k = 0; k < 30; k++) {
    const a = (k / 30) * TAU,
      r = k % 2 ? 26 : 31;
    g.lineTo(W / 2 + 70 + Math.cos(a) * r, 170 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  g.strokeStyle = '#F2EAD3';
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(W / 2 + 70, 170, 18, 0, TAU);
  g.stroke();
  g.fillStyle = '#B5372C';
  g.font = 'bold 14px Banknote, Cinzel, serif';
  g.fillText('No. H-' + String(1000 + i * 137 + (seed % 97)), W / 2, 214);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** One tile of MARQUEE's bulb strip: a lit bulb and a dark one on a gold band; it repeats round each ring. */
function bulbTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#8a6a1c';
  g.fillRect(0, 0, 64, 32);
  g.fillStyle = '#D4AF37';
  g.fillRect(0, 4, 64, 24);
  const bulb = (x, lit) => {
    g.fillStyle = lit ? '#FFB547' : '#5a4220';
    g.beginPath();
    g.arc(x, 16, 10, 0, TAU);
    g.fill();
    if (lit) {
      g.fillStyle = '#FFF3D0';
      g.beginPath();
      g.arc(x - 2, 14, 4.5, 0, TAU);
      g.fill();
    }
  };
  bulb(16, true);
  bulb(48, false);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** One of SKYLARK's colour separations: a halftone disc whose dots swell towards the middle, screened at the plate's
 *  own angle (so plates laid over one another make rosettes), with the printer's register marks at the corners.  The
 *  gaps between the dots are cut out, so the plates under it show through. */
const SEPS = [
  ['#00A7E1', 15],
  ['#E6007E', 75],
  ['#FFE600', 0],
  ['#1A1A1A', 45],
  ['#BFC3C7', 30],
  ['#E6007E', 60],
];
function plateTexture(i) {
  const W = 256,
    c = document.createElement('canvas');
  c.width = c.height = W;
  const g = c.getContext('2d'),
    [ink, deg] = SEPS[i % SEPS.length],
    a = (deg * Math.PI) / 180,
    P = 11;
  g.fillStyle = ink;
  g.strokeStyle = ink;
  const ca = Math.cos(a),
    sa = Math.sin(a),
    C = W / 2,
    R = W * 0.43;
  for (let u = -W; u <= W; u += P)
    for (let v = -W; v <= W; v += P) {
      const x = C + u * ca - v * sa,
        y = C + u * sa + v * ca,
        d = Math.hypot(x - C, y - C) / R;
      if (d > 1) continue;
      const r = P * 0.5 * (0.45 + 0.6 * (1 - d * d));
      g.beginPath();
      g.arc(x, y, Math.min(r, P * 0.62), 0, TAU);
      g.fill();
    }
  g.lineWidth = 3;
  g.beginPath();
  g.arc(C, C, R + 6, 0, TAU);
  g.stroke(); // the screen's edge
  for (const [x, y] of [
    [18, 18],
    [W - 18, 18],
    [18, W - 18],
    [W - 18, W - 18],
  ]) {
    // register marks
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(x, y, 8, 0, TAU);
    g.moveTo(x - 15, y);
    g.lineTo(x + 15, y);
    g.moveTo(x, y - 15);
    g.lineTo(x, y + 15);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** CANOPY's umbrellas: an eight-ribbed dome whose cloth lifts between the ribs, on a thin shaft. */
function umbrellaGeometry() {
  const dome = new THREE.SphereGeometry(2.5, 32, 6, 0, TAU, 0, Math.PI * 0.44),
    p = dome.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k),
      y = p.getY(k),
      z = p.getZ(k),
      f = 1 - y / 2.5,
      phi = Math.atan2(x, z);
    p.setY(k, y * 0.6 + (1 - Math.abs(Math.cos(phi * 4))) * 0.38 * f * f); // flatter, scalloped rim
  }
  dome.translate(0, -0.6, 0);
  const shaft = new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5, 1, true);
  shaft.translate(0, -1.3, 0);
  const uv = shaft.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.5, 0.995); // the shaft takes the cloth's top: sepia
  const g = mergeGeometries([dome.toNonIndexed(), shaft.toNonIndexed()]);
  dome.dispose();
  shaft.dispose();
  g.computeBoundingSphere();
  return g;
}
/** The cloth: eight panels washed in two colours, pooling darker towards the rim, with sepia ribs and hem.  The
 *  top row is sepia too, for the shaft. */
const CLOTHS = [
  ['#E98A6D', '#F7F1E3'],
  ['#8DB6D9', '#F7F1E3'],
  ['#7FA36B', '#E9D9A6'],
  ['#B9B2D6', '#F7F1E3'],
  ['#C9A43C', '#8DB6D9'],
];
function clothTexture(i, seed) {
  const W = 256,
    H = 128,
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d'),
    rnd = mulberry32(seed),
    [a, b] = CLOTHS[i % CLOTHS.length],
    SEPIA = '#5B4636',
    pw = W / 8;
  g.fillStyle = '#F7F1E3';
  g.fillRect(0, 0, W, H);
  for (let k = 0; k < 8; k++) {
    const col = k % 2 ? b : a,
      x = k * pw + pw / 2;
    washBlot(g, x, H * 0.55, pw * 0.62, H * 0.6, col, rnd, 2.2);
    const pool = g.createLinearGradient(0, H * 0.45, 0, H); // pigment pools at the hem
    pool.addColorStop(0, 'rgba(0,0,0,0)');
    pool.addColorStop(1, col);
    g.globalAlpha = 0.55;
    g.fillStyle = pool;
    g.fillRect(k * pw, H * 0.45, pw, H * 0.55);
    g.globalAlpha = 1;
  }
  g.strokeStyle = SEPIA;
  g.lineCap = 'round';
  for (let k = 0; k <= 8; k++) {
    g.lineWidth = 1.6 + rnd();
    g.beginPath();
    g.moveTo(k * pw + (rnd() - 0.5) * 2, 6);
    g.lineTo(k * pw + (rnd() - 0.5) * 3, H);
    g.stroke();
  }
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, H - 3);
  for (let x = 0; x <= W; x += 16) g.lineTo(x, H - 3 + (rnd() - 0.5) * 2.5);
  g.stroke();
  g.fillStyle = SEPIA;
  g.fillRect(0, 0, W, 5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const _v = new THREE.Vector3();

export class Disguise {
  /** `boss` is the entity from Entities.spawnBoss; the layers hang off its holder.  `still` holds the bulbs' chase. */
  constructor(boss, mediumId, still = false) {
    const spec = DISGUISES[mediumId],
      rnd = mulberry32(hashStr('disguise' + mediumId));
    this.boss = boss;
    this.spec = spec;
    this.still = still;
    this.layers = [];
    this.flying = [];
    this.t = 0;
    // as many layers as the boss can ever raise shields (two more come with its later stages).  They start off and
    // go on as the shields come up, so the disguise is put on in front of you.
    const L = (boss.spec?.shields || 4) + 2;
    if (spec.kind === 'bulbs') {
      this.tex = bulbTexture();
      this.tex.repeat.x = 22;
      for (let i = 0; i < L; i++) {
        const mat = keepComic(new THREE.MeshBasicMaterial({ map: this.tex, fog: false }));
        const m = new THREE.Mesh(new THREE.TorusGeometry(5.2 + i * 0.32, 0.34, 6, 56), mat);
        m.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.6, rnd() * TAU);
        m.position.y = (i - L / 2) * 0.45;
        this._home(m, boss);
        this.layers.push({ meshes: [m], on: false, k: 1 });
      }
    } else if (spec.kind === 'plates') {
      // every plate is pulled at the same three places round the body, a little further out than the one before and
      // each off register by its own amount, so with all of them up each place is a full colour print
      this.geo = new THREE.PlaneGeometry(spec.size, spec.size);
      for (let i = 0; i < L; i++) {
        const meshes = [],
          map = plateTexture(i);
        for (let j = 0; j < spec.per; j++) {
          const mat = keepComic(new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, fog: false }));
          const m = new THREE.Mesh(this.geo, mat),
            a = (j / spec.per) * TAU + 0.4,
            r = 4.6 + i * 0.07;
          m.position.set(
            Math.sin(a) * r + Math.cos(a) * (rnd() - 0.5) * 0.7,
            (j - 1) * 1.4 + (rnd() - 0.5) * 0.7,
            Math.cos(a) * r - Math.sin(a) * (rnd() - 0.5) * 0.7,
          );
          m.rotation.set(0, a, (rnd() - 0.5) * 0.12);
          m.userData.drift = rnd() * TAU;
          this._home(m, boss);
          meshes.push(m);
        }
        this.layers.push({ meshes, on: false, k: 1 });
      }
    } else if (spec.kind === 'gloss') {
      // nothing to put on: the layers only count the shields, and the body's own materials are the disguise
      for (let i = 0; i < L; i++) this.layers.push({ meshes: [], on: false, k: 1 });
      this.gloss = [];
      this.cracked = false;
      boss.inst?.traverse((o) => {
        if (o.isMesh) this.gloss.push({ o, mat: o.material, outline: !!o.userData.outline });
      });
    } else if (spec.kind === 'wash') {
      // a ring of umbrellas round the rig, each tipped outward at its own angle
      this.geo = umbrellaGeometry();
      const n = L * spec.per;
      for (let i = 0; i < L; i++) {
        const meshes = [];
        for (let j = 0; j < spec.per; j++) {
          const q = i * spec.per + j,
            a = (q / n) * TAU + rnd() * 0.25;
          const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ map: clothTexture(q, hashStr(mediumId + q)), side: THREE.DoubleSide, fog: false }));
          m.position.set(Math.sin(a) * 4.4, (rnd() - 0.3) * 3.4, Math.cos(a) * 4.4);
          m.rotation.set(0.55 + rnd() * 0.5, a, (rnd() - 0.5) * 0.3, 'YXZ');
          this._home(m, boss);
          meshes.push(m);
        }
        this.layers.push({ meshes, on: false, k: 1 });
      }
    } else {
      this.geo = new THREE.PlaneGeometry(spec.size[0], spec.size[1]);
      const n = L * spec.per;
      for (let i = 0; i < L; i++) {
        const meshes = [];
        for (let j = 0; j < spec.per; j++) {
          const q = i * spec.per + j;
          const m = new THREE.Mesh(
            this.geo,
            new THREE.MeshBasicMaterial({ map: spec.tex(q, hashStr(mediumId + q)), alphaTest: 0.5, side: THREE.DoubleSide, fog: false }),
          );
          // pasted round the body, each at its own angle and tilt, overlapping like a wall of bills
          const a = (q / n) * TAU + rnd() * 0.3,
            y = (rnd() - 0.5) * 4;
          m.position.set(Math.sin(a) * 4.8, y, Math.cos(a) * 4.8);
          m.rotation.set((rnd() - 0.5) * 0.3, a, (rnd() - 0.5) * 0.5);
          this._home(m, boss);
          meshes.push(m);
        }
        this.layers.push({ meshes, on: false, k: 1 });
      }
    }
  }

  _home(m, boss) {
    m.userData.home = { p: m.position.clone(), r: m.rotation.clone() };
    m.visible = false;
    m.frustumCulled = false;
    boss.holder.add(m);
  }

  /** How many layers are on. */
  get up() {
    return this.layers.filter((l) => l.on).length;
  }

  update(dt) {
    const b = this.boss,
      up = b.dead ? 0 : b.vulnerable > 0 ? 0 : b.shields.filter((s) => !s.dead).length;
    this.t += dt;
    for (let i = 0; i < this.layers.length; i++) {
      const l = this.layers[i],
        want = i < up;
      if (l.on && !want) this._off(l);
      else if (!l.on && want) {
        l.on = true;
        l.k = 0;
        for (const m of l.meshes) {
          this._drop(m);
          m.visible = true;
          m.position.copy(m.userData.home.p);
          m.rotation.copy(m.userData.home.r);
          if (this.spec.kind === 'wash' && m.material.transparent) {
            m.material.transparent = false;
            m.material.depthWrite = true;
            m.material.opacity = 1;
            m.material.map.offset.y = 0;
            m.material.needsUpdate = true;
          }
        }
      }
      // slapped (or snapped) on: a quick overshoot and settle
      if (l.on && l.k < 1) {
        l.k = Math.min(1, l.k + dt * 5);
        const e = l.k < 0.7 ? (l.k / 0.7) * 1.15 : 1.15 - ((l.k - 0.7) / 0.3) * 0.15;
        for (const m of l.meshes) m.scale.setScalar(e);
      }
    }
    if (this.spec.kind === 'gloss' && !this.cracked && (b.dead || b.hp <= b.maxHp * this.spec.crack)) this.crack();
    if (this.spec.kind === 'bulbs') {
      // the chase: lit and dark bulbs swap five times a second, so each bulb blinks two and a half times a second
      if (!this.still) this.tex.offset.x = (Math.floor(this.t * 5) % 2) * 0.5;
      for (let i = 0; i < this.layers.length; i++) if (this.layers[i].on) this.layers[i].meshes[0].rotation.z += dt * (i % 2 ? 0.25 : -0.2);
    } else if (this.spec.kind === 'plates' && !this.still) {
      // off register and wandering: each plate slides a little about its place, never by more than a dot or two
      for (const l of this.layers)
        if (l.on)
          for (const m of l.meshes) {
            const h = m.userData.home.p,
              d = m.userData.drift,
              s = Math.sin(this.t * 0.9 + d) * 0.22,
              u = Math.cos(this.t * 0.7 + d * 1.3) * 0.16;
            m.position.set(h.x + Math.cos(m.rotation.y) * s, h.y + u, h.z - Math.sin(m.rotation.y) * s);
          }
    }
    for (const f of [...this.flying]) {
      f.t += dt;
      if (this.spec.kind === 'bulbs') {
        f.mesh.scale.setScalar(1 + f.t * 2.2); // the ring bursts outward and goes dark
        if (f.t > 0.35) {
          f.mesh.visible = false;
          this._drop(f.mesh);
        }
        continue;
      }
      f.v.y -= this.spec.fall * dt;
      f.mesh.position.addScaledVector(f.v, dt); // certificates float down slower than wet bills
      f.mesh.rotation.x += f.spin.x * dt;
      f.mesh.rotation.z += f.spin.z * dt;
      if (this.spec.kind === 'wash') {
        // a lost umbrella drops, its colour runs down the cloth and the whole thing fades into the paper
        const mt = f.mesh.material;
        mt.map.offset.y = -f.t * 0.3;
        mt.opacity = Math.max(0, 1 - f.t / 1.4);
      } else f.mesh.scale.setScalar(Math.max(0.01, 1 - f.t / 1.4));
      if (f.t > 1.4) {
        f.mesh.visible = false;
        this._drop(f.mesh);
      }
    }
  }

  /** HALCYON PRIME's gloss gives: its body takes plain copies of its materials, which the print pass prints in the
   *  district's medium like everything else, and the comic's vermilion ring round it goes (the relief print draws no
   *  outlines). */
  crack() {
    this.cracked = true;
    for (const q of this.gloss) {
      if (q.outline) {
        q.o.visible = false;
        continue;
      }
      const m = q.mat.clone();
      m.onBeforeCompile = THREE.Material.prototype.onBeforeCompile;
      m.customProgramCacheKey = THREE.Material.prototype.customProgramCacheKey;
      q.print = m;
      q.o.material = m;
    }
  }

  _drop(mesh) {
    const i = this.flying.findIndex((f) => f.mesh === mesh);
    if (i >= 0) this.flying.splice(i, 1);
  }

  _off(l) {
    l.on = false;
    for (const m of l.meshes) {
      // off the body and away, out from where it was
      _v.copy(m.userData.home.p).normalize();
      if (this.spec.kind === 'wash') {
        m.material.transparent = true;
        m.material.depthWrite = false;
        m.material.needsUpdate = true;
      }
      if (this.spec.kind === 'plates') _v.set(Math.cos(m.rotation.y), 0, -Math.sin(m.rotation.y)); // a plate slides off sideways
      this.flying.push({ mesh: m, t: 0, v: new THREE.Vector3(_v.x * 14, 7, _v.z * 14), spin: { x: (Math.random() - 0.5) * 9, z: (Math.random() - 0.5) * 12 } });
    }
  }

  dispose() {
    for (const q of this.gloss || []) {
      q.o.material = q.mat;
      if (q.outline) q.o.visible = true;
      q.print?.dispose();
    }
    this.gloss = [];
    for (const l of this.layers)
      for (const m of l.meshes) {
        this.boss.holder.remove(m);
        if (this.spec.kind === 'bulbs') m.geometry.dispose();
        else m.material.map.dispose(); // (plates share one map a layer: a second dispose is harmless)
        m.material.dispose();
      }
    this.geo?.dispose();
    this.tex?.dispose();
    this.layers = [];
    this.flying = [];
  }
}
