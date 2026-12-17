// A district boss's disguise, in the district's medium.  Downtown's GRIDLOCK hides under notices pasted up layer on
// layer: one sheet for every shield drone up.  Each drone you break tears a sheet away (it peels off and tumbles); when
// the shields come back, the sheets are pasted back on.  The sheets are paper in the city's print, not the comic's,
// so the print pass prints them in the medium with everything else.
import * as THREE from 'three';
import { mulberry32, hashStr, TAU } from '../core/util.js';

/** What each medium's boss pastes up, by medium id.  A medium without an entry has no disguise. */
export const DISGUISES = {
  photocopy: {
    notices: [['DETOUR', '→'], ['NO', 'STANDING'], ['TOW', 'ZONE'], ['LANE', 'CLOSED'], ['ROAD', 'WORK'], ['NO THRU', 'TRAFFIC'], ['WARDEN', 'ON DUTY']],
    papers: ['#F4F1EA', '#F5E10A', '#F4F1EA', '#C8B48A'],
  },
};

function noticeTexture(lines, paper, seed) {
  const W = 256, H = 320, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), rnd = mulberry32(seed);
  // the sheet, with torn edges (the cut-out is the texture's alpha)
  g.beginPath();
  const n = 18, j = () => 4 + rnd() * 12;
  for (let i = 0; i <= n; i++) g.lineTo((W * i) / n, j());
  for (let i = 0; i <= n; i++) g.lineTo(W - j(), (H * i) / n);
  for (let i = n; i >= 0; i--) g.lineTo((W * i) / n, H - j());
  for (let i = n; i >= 0; i--) g.lineTo(j(), (H * i) / n);
  g.closePath(); g.fillStyle = paper; g.fill();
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

const _v = new THREE.Vector3();

export class Disguise {
  /** `boss` is the entity from Entities.spawnBoss; the sheets hang off its holder. */
  constructor(boss, mediumId) {
    const spec = DISGUISES[mediumId], rnd = mulberry32(hashStr('disguise' + mediumId));
    this.boss = boss; this.sheets = []; this.flying = [];
    this.geo = new THREE.PlaneGeometry(4.4, 5.5);
    const n = 7;
    for (let i = 0; i < n; i++) {
      const tex = noticeTexture(spec.notices[i % spec.notices.length], spec.papers[i % spec.papers.length], hashStr(mediumId + i));
      const mat = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, fog: false });
      const m = new THREE.Mesh(this.geo, mat);
      // pasted round the body, each at its own angle and tilt, overlapping like a wall of bills
      const a = (i / n) * TAU + rnd() * 0.3, y = (rnd() - 0.5) * 4;
      m.position.set(Math.sin(a) * 4.8, y, Math.cos(a) * 4.8);
      m.rotation.set((rnd() - 0.5) * 0.3, a, (rnd() - 0.5) * 0.5);
      m.userData.home = { p: m.position.clone(), r: m.rotation.clone() };
      m.frustumCulled = false;
      boss.holder.add(m);
      this.sheets.push({ mesh: m, on: true, k: 1 });
    }
  }

  update(dt) {
    const b = this.boss, up = b.dead ? 0 : b.vulnerable > 0 ? 0 : b.shields.filter((s) => !s.dead).length;
    // as many sheets pasted as there are drones up; the rest torn away
    for (let i = 0; i < this.sheets.length; i++) {
      const s = this.sheets[i], want = i < up;
      if (s.on && !want) this._tear(s);
      else if (!s.on && want) { s.on = true; s.k = 0; s.mesh.visible = true; s.mesh.position.copy(s.mesh.userData.home.p); s.mesh.rotation.copy(s.mesh.userData.home.r); }
      if (s.on && s.k < 1) { s.k = Math.min(1, s.k + dt * 5); const e = s.k < 0.7 ? s.k / 0.7 * 1.15 : 1.15 - (s.k - 0.7) / 0.3 * 0.15; s.mesh.scale.setScalar(e); }      // slapped back on
    }
    for (const f of [...this.flying]) {
      f.t += dt;
      f.v.y -= 9 * dt; f.mesh.position.addScaledVector(f.v, dt);
      f.mesh.rotation.x += f.spin.x * dt; f.mesh.rotation.z += f.spin.z * dt;
      f.mesh.scale.setScalar(Math.max(0.01, 1 - f.t / 1.4));
      if (f.t > 1.4) { f.mesh.visible = false; this.flying.splice(this.flying.indexOf(f), 1); }
    }
  }

  _tear(s) {
    s.on = false;
    // peels off the body and tumbles away, out from where it was pasted
    _v.copy(s.mesh.userData.home.p).normalize();
    this.flying.push({ mesh: s.mesh, t: 0, v: new THREE.Vector3(_v.x * 14, 7, _v.z * 14), spin: { x: (Math.random() - 0.5) * 9, z: (Math.random() - 0.5) * 12 } });
  }

  dispose() {
    for (const s of this.sheets) { this.boss.holder.remove(s.mesh); s.mesh.material.map.dispose(); s.mesh.material.dispose(); }
    this.geo.dispose(); this.sheets = []; this.flying = [];
  }
}
