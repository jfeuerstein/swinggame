// Halcyon's billboards: while a district is held, a handful of its tall roofs carry the network's ads (grey, flat,
// pleased with themselves).  When the district is freed the colour wave tears them down as it passes: each sheet
// peels off its frame from the bottom up, flaps and drops away, and the empty frame is left on the roof.
//
// Six boards a district, four slogans; drawn as one instanced frame mesh and one instanced sheet mesh per slogan, so
// all of it is five draw calls whatever is held.  world.media drives it: setHeld (src/game/game.js syncHeld) shows the
// held districts' boards, and update() watches the liberation wave (src/world/media.js liberate).
import * as THREE from 'three';
import { mulberry32, hashStr } from '../core/util.js';

const PER = 6; // boards per district
const W = 15,
  H = 5.2; // the sheet, metres
const SLOGANS = [
  ['HALCYON', 'DELIVERED BEFORE YOU ASKED'],
  ['HALCYON', 'THE SKY IS HANDLED'],
  ['HALCYON', 'WHY SWING?'],
  ['HALCYON', 'ONE CITY · ONE COURIER'],
];
const GRID = -0.5; // the Manhattan grid's heading: boards square up to the avenues
const PEEL_T = 1.4;

function sheetTexture([a, b]) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 176;
  const g = c.getContext('2d');
  g.fillStyle = '#d9dde6';
  g.fillRect(0, 0, 512, 176);
  g.fillStyle = '#5b6478';
  g.fillRect(0, 0, 512, 10);
  g.fillRect(0, 166, 512, 10);
  // the mark: a ringed dot, then the name and the line
  g.strokeStyle = '#2a3042';
  g.lineWidth = 9;
  g.beginPath();
  g.arc(70, 88, 38, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#2a3042';
  g.beginPath();
  g.arc(70, 88, 13, 0, Math.PI * 2);
  g.fill();
  g.textBaseline = 'middle';
  g.font = '700 64px Impact, "Arial Narrow", sans-serif';
  g.fillText(a, 128, 70);
  g.font = '700 26px "Arial Narrow", Arial, sans-serif';
  g.fillStyle = '#4a5268';
  g.fillText(b, 130, 126);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class HalcyonBoards {
  /** areas: [{ id, x, z, r }] — each district's centre and radius (the campaign's chapters). */
  constructor(scene, world, areas) {
    this.world = world;
    this.boards = [];
    const city = world.city,
      media = world.media;
    for (const a of areas) {
      const rnd = mulberry32(hashStr('halcyon-boards-' + a.id));
      const mine = [];
      for (let i = 0; i < 400 && mine.length < PER; i++) {
        const ang = rnd() * Math.PI * 2,
          d = Math.sqrt(rnd()) * a.r * 0.9,
          x = a.x + Math.cos(ang) * d,
          z = a.z + Math.sin(ang) * d;
        if (media.districtAt(x, z) !== a.id || !world.isMainland(x, z)) continue;
        const h = city.heightAt(x, z);
        if (h < 35 || h > 190) continue;
        // a flat enough roof under the whole frame
        let flat = true;
        for (const [ox, oz] of [
          [8, 0],
          [-8, 0],
          [0, 4],
          [0, -4],
        ])
          if (Math.abs(city.heightAt(x + ox, z + oz) - h) > 1.2) flat = false;
        if (!flat || mine.some((b) => Math.hypot(b.x - x, b.z - z) < 160)) continue;
        mine.push({ id: a.id, x, z, y: h, yaw: GRID + Math.floor(rnd() * 4) * (Math.PI / 2), s: Math.floor(rnd() * SLOGANS.length), peel: -1, shown: false });
      }
      this.boards.push(...mine);
    }
    // the frames (two posts and a top rail) and the sheets, instanced
    const frameGeo = new THREE.BoxGeometry(0.5, H + 2.4, 0.5);
    frameGeo.translate(0, (H + 2.4) / 2, 0);
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x4a5163 });
    this.frames = new THREE.InstancedMesh(frameGeo, frameMat, this.boards.length * 2);
    this.frames.frustumCulled = false;
    const sheetGeo = new THREE.PlaneGeometry(W, H, 1, 4);
    sheetGeo.translate(0, -H / 2, 0); // hinged at its top edge: it peels from the bottom up
    this.sheets = SLOGANS.map((sl) => {
      const m = new THREE.InstancedMesh(sheetGeo, new THREE.MeshLambertMaterial({ map: sheetTexture(sl), side: THREE.DoubleSide }), this.boards.length);
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
      return m;
    });
    this.frames.count = 0;
    scene.add(this.frames);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this.held = new Set();
    this.dirty = true;
  }

  /** Show the boards of the districts Halcyon holds (no animation). */
  setHeld(ids) {
    this.held = new Set(ids);
    for (const b of this.boards) {
      // (none on ground a delivery has printed back, nor before Halcyon has come: src/world/media.js isHeld)
      b.shown = this.held.has(b.id) && this.world.media.isHeld(b.x, b.z);
      b.peel = -1;
    }
    this.dirty = true;
  }

  update(dt) {
    const media = this.world.media,
      w = media.wave;
    // a wave of colour tears down the boards it reaches (a whole district's, or a delivery's blot); Halcyon's own wave,
    // the other way about, puts them up behind it
    if (w || this.waved) {
      const up = w && w.kind === 'drain';
      for (const b of this.boards) {
        if (w && b.id !== w.id) continue;
        const held = this.held.has(b.id) && media.isHeld(b.x, b.z);
        if (b.shown && b.peel < 0 && !held && !up) {
          b.peel = 0;
          this.dirty = true;
        } else if (!b.shown && held && up) {
          b.shown = true;
          b.peel = -1;
          this.dirty = true;
        }
      }
    }
    this.waved = !!w; // one more look once it has settled
    let moving = false;
    for (const b of this.boards)
      if (b.peel >= 0 && b.peel < PEEL_T) {
        b.peel += dt;
        moving = true;
      }
    if (moving) this.dirty = true;
    if (this.dirty) this._write();
    this.dirty = moving;
  }

  _write() {
    const m = this._m,
      q = this._q,
      e = this._e,
      p = this._p,
      s = this._s;
    let nf = 0;
    const ns = this.sheets.map(() => 0);
    for (const b of this.boards) {
      if (!b.shown) continue;
      const cos = Math.cos(b.yaw),
        sin = Math.sin(b.yaw);
      // the frame: two posts at the sheet's ends
      q.setFromAxisAngle(_up, b.yaw);
      s.set(1, 1, 1);
      for (const k of [-1, 1]) {
        p.set(b.x + cos * k * (W / 2 - 0.3), b.y, b.z - sin * k * (W / 2 - 0.3));
        this.frames.setMatrixAt(nf++, m.compose(p, q, s));
      }
      // the sheet: up on the frame, or peeling (rolling up from the bottom, tipping forward), then falling away
      const k = b.peel < 0 ? 0 : Math.min(1, b.peel / PEEL_T);
      if (k >= 1) continue;
      const roll = Math.min(1, k * 1.8),
        fall = Math.max(0, k - 0.45) / 0.55;
      e.set(-roll * 1.25 - fall * 1.2, b.yaw, Math.sin(k * 19) * 0.12 * roll, 'YXZ');
      q.setFromEuler(e);
      s.set(1 - fall * 0.3, Math.max(0.05, 1 - roll * 0.75), 1);
      p.set(b.x + sin * fall * 6, b.y + H + 2.2 - fall * fall * 14, b.z + cos * fall * 6);
      this.sheets[b.s].setMatrixAt(ns[b.s]++, m.compose(p, q, s));
    }
    this.frames.count = nf;
    this.frames.instanceMatrix.needsUpdate = true;
    this.sheets.forEach((sh, i) => {
      sh.count = ns[i];
      sh.instanceMatrix.needsUpdate = true;
    });
  }
}
const _up = new THREE.Vector3(0, 1, 0);
