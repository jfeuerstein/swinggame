// Halcyon's colours: while a district is held its towers wear the network's coral, boards on the roofs and long banners
// down the walls, the one colour left in it, so a held district looks occupied and not just grey.  When the district is
// freed the colour wave tears them down as it passes: each sheet peels from the bottom up, flaps and drops away.
//
// Placed once at load and drawn as one instanced mesh for the frames and one for every sheet (their pictures share an
// atlas), so all of it is two draw calls whatever is held.  world.media drives it: setHeld (src/game/game.js syncHeld) shows the
// held districts' sheets, and update() watches the liberation wave (src/world/media.js liberate).
import * as THREE from 'three';
import { mulberry32, hashStr } from '../core/util.js';
import { INK, keepColour } from '../core/toon.js';

const PER = 9, // boards per district
  HANG = 110; // and banners
const W = 15,
  H = 5.2, // a board's sheet, metres
  BW = 6,
  BH = 23; // a banner's
const SLOGANS = [
  ['HALCYON', 'DELIVERED BEFORE YOU ASKED'],
  ['HALCYON', 'THE SKY IS HANDLED'],
  ['HALCYON', 'WHY SWING?'],
  ['HALCYON', 'ONE CITY · ONE COURIER'],
];
const PEEL_T = 1.4;

/** Every sheet's picture on one canvas: coral, the network's mark (a diamond in a diamond, as on its markers) and its words
 *  in the game's own lettering.  The boards are stacked down the left, the banner stands at the right. */
const AW = 640,
  AH = 704,
  rect = (x, y, w, h) => [(x + 1) / AW, 1 - (y + h - 1) / AH, (w - 2) / AW, (h - 2) / AH],
  RECTS = [...SLOGANS.map((_, i) => rect(0, i * 176, 512, 176)), rect(512, 0, 128, 486)];
function sheetAtlas() {
  const c = document.createElement('canvas');
  c.width = AW;
  c.height = AH;
  const g = c.getContext('2d'),
    t = new THREE.CanvasTexture(c);
  const mark = (x, y, r) => {
    const gem = (k) => (g.beginPath(), g.moveTo(x, y - k), g.lineTo(x + k, y), g.lineTo(x, y + k), g.lineTo(x - k, y), g.closePath());
    g.lineWidth = r * 0.22;
    gem(r);
    g.stroke();
    gem(r * 0.42);
    g.fill();
  };
  const paint = () => {
    g.fillStyle = INK.coral;
    g.fillRect(0, 0, AW, AH);
    g.fillStyle = g.strokeStyle = INK.ink;
    g.textBaseline = 'middle';
    SLOGANS.forEach(([name, line], i) => {
      const y = i * 176;
      mark(74, y + 88, 40);
      g.font = '800 66px Archivo, Arial, sans-serif';
      g.fillText(name, 136, y + 72);
      let s = 25;
      do g.font = `700 ${s}px Archivo, Arial, sans-serif`;
      while (g.measureText(line).width > 356 && --s > 12);
      g.fillText(line, 138, y + 126);
    });
    mark(576, 70, 38);
    g.save();
    g.translate(576, 288);
    g.rotate(-Math.PI / 2);
    g.textAlign = 'center';
    g.font = '800 62px Archivo, Arial, sans-serif';
    g.fillText('HALCYON', 0, 4);
    g.restore();
    t.needsUpdate = true;
  };
  paint();
  document.fonts?.load('800 40px Archivo').then(paint, () => {});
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
        if (!flat || mine.some((b) => Math.hypot(b.x - x, b.z - z) < 130)) continue;
        mine.push({
          id: a.id,
          x,
          z,
          y: h,
          yaw: this._square(x, z) + Math.floor(rnd() * 4) * (Math.PI / 2),
          s: Math.floor(rnd() * SLOGANS.length),
          peel: -1,
          shown: false,
        });
      }
      this.boards.push(...mine);
      // the banners go where you fly: down the walls of the streets, on both sides
      const hung = [],
        ways = world.streets.segs.filter((q) => q.type === 1 && q.len > 45 && q.w > 8 && media.districtAt(q.mx, q.mz) === a.id);
      for (let i = 0; i < 900 && hung.length < HANG && ways.length; i++) {
        const b = this._wall(a.id, ways[Math.floor(rnd() * ways.length)], rnd);
        if (b && !hung.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 48)) hung.push(b);
      }
      this.boards.push(...hung);
    }
    // the frames (two posts) and the sheets, instanced
    const nb = this.boards.filter((b) => b.s < SLOGANS.length).length;
    const frameGeo = new THREE.BoxGeometry(0.5, H + 2.4, 0.5);
    frameGeo.translate(0, (H + 2.4) / 2, 0);
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x3a4256 });
    this.frames = new THREE.InstancedMesh(frameGeo, frameMat, nb * 2);
    this.frames.frustumCulled = false;
    // hinged at the top edge
    const sheet = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0),
      mat = new THREE.MeshBasicMaterial({ map: sheetAtlas(), side: THREE.DoubleSide });
    this.rects = new THREE.InstancedBufferAttribute(new Float32Array(this.boards.length * 4), 4);
    sheet.setAttribute('aRect', this.rects);
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aRect;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = aRect.xy + uv * aRect.zw;');
    };
    mat.customProgramCacheKey = () => 'halcyon-sheet';
    this.sheets = new THREE.InstancedMesh(sheet, keepColour(mat), this.boards.length);
    this.sheets.name = 'halcyon';
    this.sheets.frustumCulled = false;
    this.sheets.count = 0;
    scene.add(this.sheets);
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

  /** The heading of the street nearest a point, which its buildings stand square to. */
  _square(x, z) {
    const q = this.world.streets.nearest(x, z, 120);
    return q ? Math.atan2(q.dx, q.dz) : 0;
  }

  /** A flat stretch of wall along a street, for a banner to hang down; null if there is none where it looked. */
  _wall(id, seg, rnd) {
    const city = this.world.city,
      i = Math.floor(rnd() * (seg.n - 1)) * 2,
      t = 0.15 + rnd() * 0.7,
      side = rnd() < 0.5 ? 1 : -1,
      want = 34 + rnd() * 46,
      L = Math.hypot(seg.pts[i + 2] - seg.pts[i], seg.pts[i + 3] - seg.pts[i + 1]) || 1,
      dx = (seg.pts[i + 2] - seg.pts[i]) / L,
      dz = (seg.pts[i + 3] - seg.pts[i + 1]) / L,
      x = seg.pts[i] + dx * L * t,
      z = seg.pts[i + 1] + dz * L * t,
      hit = {};
    if (!city.raycast(x, 12, z, dz * side, 0, -dx * side, 40, hit, false) || hit.t < 4 || !hit.prism) return null;
    const top = Math.min(want, hit.prism.y1 - 2),
      k = top < 30 ? 0.62 : 1; // a smaller one on the low blocks
    if (top - BH * k < 4.5) return null;
    // the same wall behind all of it: nothing set back, nothing in front
    const d = hit.nx * hit.x + hit.nz * hit.z,
      q = {};
    for (const [u, y] of [
      [-BW * 0.6 * k, top],
      [BW * 0.6 * k, top],
      [-BW * 0.6 * k, top - BH * k],
      [BW * 0.6 * k, top - BH * k],
    ]) {
      const ox = hit.x + hit.nx * 5 - hit.nz * u,
        oz = hit.z + hit.nz * 5 + hit.nx * u;
      if (!city.raycast(ox, y, oz, -hit.nx, 0, -hit.nz, 8, q, false) || Math.abs(q.nx * q.x + q.nz * q.z - d) > 0.3 || q.nx * hit.nx + q.nz * hit.nz < 0.99)
        return null;
    }
    const at = { x: hit.x + hit.nx * 0.7, z: hit.z + hit.nz * 0.7 };
    if (this.world.media.districtAt(at.x, at.z) !== id) return null;
    return { id, ...at, y: top, yaw: Math.atan2(hit.nx, hit.nz), s: SLOGANS.length, k, peel: -1, shown: false };
  }

  /** Show the boards of the districts Halcyon holds (no animation). */
  setHeld(ids) {
    this.held = new Set(ids);
    for (const b of this.boards) {
      // (none on ground a delivery has won back, nor before Halcyon has come: src/world/media.js isHeld)
      b.shown = this.world.media.isHeld(b.x, b.z);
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
        const held = media.isHeld(b.x, b.z);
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
    let nf = 0,
      ns = 0;
    for (const b of this.boards) {
      if (!b.shown) continue;
      const cos = Math.cos(b.yaw),
        sin = Math.sin(b.yaw),
        hung = b.s === SLOGANS.length;
      // the frame: two posts at the sheet's ends
      q.setFromAxisAngle(_up, b.yaw);
      s.set(1, 1, 1);
      for (const k of hung ? [] : [-1, 1]) {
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
      s.set((1 - fall * 0.3) * (hung ? BW : W), Math.max(0.05, 1 - roll * 0.75) * (hung ? BH : H), 1).multiplyScalar(b.k || 1);
      p.set(b.x + sin * fall * 6, b.y + (hung ? 0 : H + 2.2) - fall * fall * 14, b.z + cos * fall * 6);
      this.rects.array.set(RECTS[b.s], ns * 4);
      this.sheets.setMatrixAt(ns++, m.compose(p, q, s));
    }
    this.frames.count = nf;
    this.frames.instanceMatrix.needsUpdate = true;
    this.sheets.count = ns;
    this.sheets.instanceMatrix.needsUpdate = this.rects.needsUpdate = true;
  }
}
const _up = new THREE.Vector3(0, 1, 0);
