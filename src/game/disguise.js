// A district boss's disguise, in the district's medium, built in layers that match its shields: one layer for every
// shield drone up.  Each drone you break takes a layer away; when the shields come back, the layers go back on.
//   GRIDLOCK   Downtown   street notices pasted up, two to a layer; a torn sheet peels off and tumbles
//   LEDGER     FiDi       share certificates with a serial and a vermilion seal; a sheet flutters away
//   MARQUEE    Midtown    rings of chasing bulbs; a ring bursts outward and goes dark
// Paper is part of the city's print, so the print pass prints it in the medium with everything else; the bulbs are
// light, so they stay in the comic layer and glow as drawn.
import * as THREE from 'three';
import { mulberry32, hashStr, TAU } from '../core/util.js';
import { keepComic } from '../core/toon.js';
import { rosette } from '../ui/letters.js';

/** What each medium's boss wears, by medium id.  A medium without an entry has no disguise. */
export const DISGUISES = {
  photocopy: {
    kind: 'sheets', size: [4.4, 5.5], per: 2, fall: 9,
    tex: (i, seed) => noticeTexture(NOTICES[i % NOTICES.length], ['#F4F1EA', '#F5E10A', '#F4F1EA', '#C8B48A'][i % 4], seed),
  },
  engraved: { kind: 'sheets', size: [6, 4.2], per: 2, fall: 4, tex: (i, seed) => certificateTexture(i, seed) },
  neon: { kind: 'bulbs' },
};
const NOTICES = [['DETOUR', '→'], ['NO', 'STANDING'], ['TOW', 'ZONE'], ['LANE', 'CLOSED'], ['ROAD', 'WORK'], ['NO THRU', 'TRAFFIC'], ['WARDEN', 'ON DUTY']];

/** A sheet with torn (or, for certificates, deckled) edges: the cut-out is the texture's alpha. */
function sheetPath(g, W, H, rnd, depth) {
  g.beginPath();
  const n = 18, j = () => depth * (0.3 + rnd() * 0.7);
  for (let i = 0; i <= n; i++) g.lineTo((W * i) / n, j());
  for (let i = 0; i <= n; i++) g.lineTo(W - j(), (H * i) / n);
  for (let i = n; i >= 0; i--) g.lineTo((W * i) / n, H - j());
  for (let i = n; i >= 0; i--) g.lineTo(j(), (H * i) / n);
  g.closePath();
}

function noticeTexture(lines, paper, seed) {
  const W = 256, H = 320, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), rnd = mulberry32(seed);
  sheetPath(g, W, H, rnd, 16); g.fillStyle = paper; g.fill();
  g.save(); g.clip();
  g.fillStyle = '#111'; g.fillRect(0, 0, W, 14); g.fillRect(0, H - 14, W, 14);          // the copier's black edges
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    let s = 92; g.font = `${s}px Letter, Impact, sans-serif`;
    while (g.measureText(lines[i]).width > W - 40 && s > 30) { s -= 4; g.font = `${s}px Letter, Impact, sans-serif`; }
    g.fillStyle = '#111'; g.fillText(lines[i], W / 2, 112 + i * 98);
  }
  g.fillStyle = 'rgba(17,17,17,0.55)';
  for (let i = 0; i < 220; i++) { g.beginPath(); g.arc(rnd() * W, rnd() * H, 0.6 + rnd() * 1.5, 0, TAU); g.fill(); }
  for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(17,17,17,0.12)'; g.fillRect(rnd() * W, 0, 1 + rnd() * 3, H); }
  // tape at two corners
  g.fillStyle = 'rgba(200,180,138,0.95)';
  for (const [x, y, r] of [[30, 26, -0.7], [W - 30, H - 26, -0.7]]) { g.save(); g.translate(x, y); g.rotate(r); g.fillRect(-34, -11, 68, 22); g.restore(); }
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** LEDGER's share certificates: cream bond, a guilloche frame, a vermilion seal and the carrier's serial. */
function certificateTexture(i, seed) {
  const W = 352, H = 248, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), rnd = mulberry32(seed), GREEN = '#1F4D3A';
  sheetPath(g, W, H, rnd, 5); g.fillStyle = '#F2EAD3'; g.fill();
  g.save(); g.clip();
  g.strokeStyle = 'rgba(31,77,58,0.16)'; g.lineWidth = 1;
  for (let y = 0; y < H; y += 3) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.strokeStyle = GREEN; g.lineWidth = 2.5; g.strokeRect(14, 14, W - 28, H - 28); g.lineWidth = 1; g.strokeRect(22, 22, W - 44, H - 44);
  for (const [x, y] of [[30, 30], [W - 30, 30], [30, H - 30], [W - 30, H - 30]]) rosette(g, x, y, 22, GREEN, 2, 0.8);
  g.textAlign = 'center'; g.fillStyle = GREEN;
  g.font = 'bold 30px Banknote, Cinzel, serif'; g.fillText('CERTIFICATE', W / 2, 74);
  g.font = 'bold 15px Banknote, Cinzel, serif'; g.fillText('HALCYON AUDIT CARRIER', W / 2, 100); g.fillText('ONE SHARE · FULLY PAID', W / 2, 120);
  rosette(g, W / 2 - 80, 170, 34, GREEN, 3, 0.9);
  g.fillStyle = '#B5372C'; g.beginPath();
  for (let k = 0; k < 30; k++) { const a = (k / 30) * TAU, r = k % 2 ? 26 : 31; g.lineTo(W / 2 + 70 + Math.cos(a) * r, 170 + Math.sin(a) * r); }
  g.closePath(); g.fill();
  g.strokeStyle = '#F2EAD3'; g.lineWidth = 1.5; g.beginPath(); g.arc(W / 2 + 70, 170, 18, 0, TAU); g.stroke();
  g.fillStyle = '#B5372C'; g.font = 'bold 14px Banknote, Cinzel, serif'; g.fillText('No. H-' + String(1000 + i * 137 + (seed % 97)), W / 2, 214);
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** One tile of MARQUEE's bulb strip: a lit bulb and a dark one on a gold band; it repeats round each ring. */
function bulbTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#8a6a1c'; g.fillRect(0, 0, 64, 32); g.fillStyle = '#D4AF37'; g.fillRect(0, 4, 64, 24);
  const bulb = (x, lit) => {
    g.fillStyle = lit ? '#FFB547' : '#5a4220'; g.beginPath(); g.arc(x, 16, 10, 0, TAU); g.fill();
    if (lit) { g.fillStyle = '#FFF3D0'; g.beginPath(); g.arc(x - 2, 14, 4.5, 0, TAU); g.fill(); }
  };
  bulb(16, true); bulb(48, false);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  return t;
}

const _v = new THREE.Vector3();

export class Disguise {
  /** `boss` is the entity from Entities.spawnBoss; the layers hang off its holder.  `still` holds the bulbs' chase. */
  constructor(boss, mediumId, still = false) {
    const spec = DISGUISES[mediumId], rnd = mulberry32(hashStr('disguise' + mediumId));
    this.boss = boss; this.spec = spec; this.still = still; this.layers = []; this.flying = []; this.t = 0;
    // as many layers as the boss can ever raise shields (two more come with its later stages).  They start off and
    // go on as the shields come up, so the disguise is put on in front of you.
    const L = (boss.spec?.shields || 4) + 2;
    if (spec.kind === 'bulbs') {
      this.tex = bulbTexture(); this.tex.repeat.x = 22;
      for (let i = 0; i < L; i++) {
        const mat = keepComic(new THREE.MeshBasicMaterial({ map: this.tex, fog: false }));
        const m = new THREE.Mesh(new THREE.TorusGeometry(5.2 + i * 0.32, 0.34, 6, 56), mat);
        m.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.6, rnd() * TAU);
        m.position.y = (i - L / 2) * 0.45;
        this._home(m, boss);
        this.layers.push({ meshes: [m], on: false, k: 1 });
      }
    } else {
      this.geo = new THREE.PlaneGeometry(spec.size[0], spec.size[1]);
      const n = L * spec.per;
      for (let i = 0; i < L; i++) {
        const meshes = [];
        for (let j = 0; j < spec.per; j++) {
          const q = i * spec.per + j;
          const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ map: spec.tex(q, hashStr(mediumId + q)), alphaTest: 0.5, side: THREE.DoubleSide, fog: false }));
          // pasted round the body, each at its own angle and tilt, overlapping like a wall of bills
          const a = (q / n) * TAU + rnd() * 0.3, y = (rnd() - 0.5) * 4;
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
    m.visible = false; m.frustumCulled = false;
    boss.holder.add(m);
  }

  /** How many layers are on. */
  get up() { return this.layers.filter((l) => l.on).length; }

  update(dt) {
    const b = this.boss, up = b.dead ? 0 : b.vulnerable > 0 ? 0 : b.shields.filter((s) => !s.dead).length;
    this.t += dt;
    for (let i = 0; i < this.layers.length; i++) {
      const l = this.layers[i], want = i < up;
      if (l.on && !want) this._off(l);
      else if (!l.on && want) {
        l.on = true; l.k = 0;
        for (const m of l.meshes) { this._drop(m); m.visible = true; m.position.copy(m.userData.home.p); m.rotation.copy(m.userData.home.r); }
      }
      // slapped (or snapped) on: a quick overshoot and settle
      if (l.on && l.k < 1) { l.k = Math.min(1, l.k + dt * 5); const e = l.k < 0.7 ? l.k / 0.7 * 1.15 : 1.15 - (l.k - 0.7) / 0.3 * 0.15; for (const m of l.meshes) m.scale.setScalar(e); }
    }
    if (this.spec.kind === 'bulbs') {
      // the chase: lit and dark bulbs swap five times a second, so each bulb blinks two and a half times a second
      if (!this.still) this.tex.offset.x = (Math.floor(this.t * 5) % 2) * 0.5;
      for (let i = 0; i < this.layers.length; i++) if (this.layers[i].on) this.layers[i].meshes[0].rotation.z += dt * (i % 2 ? 0.25 : -0.2);
    }
    for (const f of [...this.flying]) {
      f.t += dt;
      if (this.spec.kind === 'bulbs') {
        f.mesh.scale.setScalar(1 + f.t * 2.2);                      // the ring bursts outward and goes dark
        if (f.t > 0.35) { f.mesh.visible = false; this._drop(f.mesh); }
        continue;
      }
      f.v.y -= this.spec.fall * dt; f.mesh.position.addScaledVector(f.v, dt);          // certificates float down slower than wet bills
      f.mesh.rotation.x += f.spin.x * dt; f.mesh.rotation.z += f.spin.z * dt;
      f.mesh.scale.setScalar(Math.max(0.01, 1 - f.t / 1.4));
      if (f.t > 1.4) { f.mesh.visible = false; this._drop(f.mesh); }
    }
  }

  _drop(mesh) { const i = this.flying.findIndex((f) => f.mesh === mesh); if (i >= 0) this.flying.splice(i, 1); }

  _off(l) {
    l.on = false;
    for (const m of l.meshes) {
      // off the body and away, out from where it was
      _v.copy(m.userData.home.p).normalize();
      this.flying.push({ mesh: m, t: 0, v: new THREE.Vector3(_v.x * 14, 7, _v.z * 14), spin: { x: (Math.random() - 0.5) * 9, z: (Math.random() - 0.5) * 12 } });
    }
  }

  dispose() {
    for (const l of this.layers) for (const m of l.meshes) {
      this.boss.holder.remove(m);
      if (this.spec.kind === 'bulbs') m.geometry.dispose(); else m.material.map.dispose();
      m.material.dispose();
    }
    this.geo?.dispose(); this.tex?.dispose(); this.layers = []; this.flying = [];
  }
}
