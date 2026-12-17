// District rivals: a racer drawn in the district's own medium who swings the same course you do, and a race against
// them as an open-world job (type 'rival').  Beat a rival and you win the district's tool, which unlocks its plate
// (src/game/plates.js: the hero printed in that medium).  Downtown's is PASTE, a paper cut-out who swings on a line of
// packing tape.  The rival is part of the city, not the comic layer, so the print pass prints them in the medium too.
import * as THREE from 'three';
import { MEDIA } from '../world/media.js';
import { CALLS, Call, streetPath, samplePath } from './calls.js';
import { mulberry32, hashStr, clamp, TAU } from '../core/util.js';

/** Who each medium's rival is and how they look.  A medium without an entry has no race yet. */
export const RIVALS = {
  photocopy: { hood: 'MN0202', tape: '#C8B48A', blurb: 'pastes up the Village overnight, and does not like company on the roofs', draw: drawPaste },
};

// -------------------------------------------------------------------------------------------- the figure
/** PASTE: a black silhouette cut from a photocopy, with a white scissor edge, a fluoro tag and tape at the joints. */
function drawPaste(g, W, H, rnd) {
  const limbs = [
    [[150, 112], [196, 60], [214, 18]],          // the arm up, holding the tape
    [[104, 116], [78, 170], [62, 206]],          // the arm back
    [[112, 222], [100, 290], [84, 366]],         // the leg down
    [[146, 222], [190, 270], [176, 338]],        // the leg tucked
  ];
  const body = () => {
    g.beginPath(); g.moveTo(98, 106); g.lineTo(160, 104); g.lineTo(158, 226); g.lineTo(102, 228); g.closePath();
  };
  const head = () => { g.beginPath(); g.arc(130, 72, 30, 0, TAU); };
  const shape = (col, grow) => {
    g.fillStyle = col; g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const l of limbs) { g.lineWidth = 26 + grow; g.beginPath(); g.moveTo(...l[0]); g.lineTo(...l[1]); g.lineTo(...l[2]); g.stroke(); }
    body(); g.lineWidth = grow || 1; g.fill(); if (grow) g.stroke();
    head(); g.fill(); if (grow) g.stroke();
    // the beanie, folded up at the brim
    g.beginPath(); g.ellipse(130, 50, 31 + grow / 2, 22 + grow / 2, 0, Math.PI, TAU); g.fill();
  };
  // the scissor edge: a white margin, a little ragged
  g.save(); g.translate(1.5, 1); shape('#F4F1EA', 18); g.restore();
  shape('#111111', 0);
  // white marker lines: the beanie fold, goggles, the hood's edge and a zip
  g.strokeStyle = '#F4F1EA'; g.lineCap = 'round';
  g.lineWidth = 4; g.beginPath(); g.moveTo(100, 54); g.lineTo(160, 54); g.stroke();
  g.lineWidth = 7; g.beginPath(); g.moveTo(108, 76); g.lineTo(152, 76); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.moveTo(104, 112); g.quadraticCurveTo(130, 128, 156, 110); g.stroke();
  g.beginPath(); g.moveTo(130, 124); g.lineTo(129, 224); g.stroke();
  // the tag, sprayed across the chest in fluoro pink
  g.save(); g.translate(130, 176); g.rotate(-0.22);
  g.font = '34px Marker, cursive'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#FF3EA5'; g.fillText('PASTE', 0, 0); g.restore();
  // packing tape at the hand and the knees, where the cut-out was taped together
  const tape = (x, y, r) => { g.save(); g.translate(x, y); g.rotate(r); g.fillStyle = 'rgba(200,180,138,0.92)'; g.fillRect(-22, -8, 44, 16); g.fillStyle = 'rgba(255,246,220,0.35)'; g.fillRect(-22, -6, 44, 3); g.restore(); };
  tape(208, 30, 0.9); tape(100, 290, -0.3); tape(190, 270, 0.5); tape(80, 172, 1.1);
  // toner speckle
  g.fillStyle = 'rgba(17,17,17,0.6)';
  for (let i = 0; i < 160; i++) { g.beginPath(); g.arc(rnd() * W, rnd() * H, 0.6 + rnd() * 1.3, 0, TAU); g.fill(); }
}

const _d = new THREE.Vector3(), _r = new THREE.Vector3(), _x = new THREE.Vector3(), _z = new THREE.Vector3(), _s = new THREE.Vector3();

/** The rival's figure and their swing line.  update() places them; `anchor` (or null) is where the line is caught. */
export class RivalFigure {
  constructor(scene, mediumId) {
    const spec = RIVALS[mediumId];
    const c = document.createElement('canvas'); c.width = 256; c.height = 384;
    const draw = () => { const g = c.getContext('2d'); g.clearRect(0, 0, 256, 384); spec.draw(g, 256, 384, mulberry32(hashStr(mediumId))); };
    draw();
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace;
    document.fonts?.load('34px Marker').then(() => { draw(); this.tex.needsUpdate = true; }, () => {});
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, alphaTest: 0.5, side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 2.62).translate(0, 1.31, 0), this.mat);
    this.mesh.frustumCulled = false;
    this.lineMat = new THREE.MeshBasicMaterial({ color: spec.tape, side: THREE.DoubleSide, fog: false });
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 1).translate(0, 0.5, 0), this.lineMat);
    this.line.frustumCulled = false; this.line.visible = false;
    this.group = new THREE.Group(); this.group.add(this.mesh, this.line);
    scene.add(this.group);
    this.scene = scene; this.flip = 1;
  }

  /** Stand or swing at `pos` (the feet), facing the camera; `dirX/dirZ` is the way they are going (for the flip). */
  update(cam, pos, anchor, dirX = 0, dirZ = 0) {
    this.mesh.position.copy(pos);
    // a cut-out turns to the camera about its upright, and is turned over to face the way it is going
    this.mesh.rotation.set(0, Math.atan2(cam.position.x - pos.x, cam.position.z - pos.z), 0);
    _r.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const side = dirX * _r.x + dirZ * _r.z;
    if (Math.abs(side) > 0.2) this.flip = side > 0 ? 1 : -1;
    this.mesh.scale.x = this.flip;
    if (anchor) {
      // the tape runs from the raised hand to where it is stuck, turned about its length to face the camera
      const hand = _d.set(pos.x + 0.59 * this.flip * Math.cos(this.mesh.rotation.y), pos.y + 2.5, pos.z - 0.59 * this.flip * Math.sin(this.mesh.rotation.y));
      const ay = _r.copy(anchor).sub(hand), L = ay.length();
      ay.divideScalar(L || 1);
      const ax = _x.copy(cam.position).sub(hand).cross(ay).normalize(), az = _z.copy(ax).cross(ay);
      this.line.matrixAutoUpdate = false;
      this.line.matrix.makeBasis(ax, ay, az).scale(_s.set(1, L, 1)).setPosition(hand);
      this.line.visible = true;
    } else this.line.visible = false;
  }

  dispose() {
    this.scene.remove(this.group);
    this.mesh.geometry.dispose(); this.line.geometry.dispose(); this.mat.dispose(); this.lineMat.dispose(); this.tex.dispose();
  }
}

// -------------------------------------------------------------------------------------------- the race
/**
 * A race against the district's rival through a ring course on the real streets.  The rival takes the same line,
 * dipping between the rings as they swing, at a pace set by the job's level and kept close: they ease off when far
 * ahead and push when far behind, so the race is decided at the end.  Thread every ring before they finish.
 */
export class RivalCall extends Call {
  constructor() { super(); this.type = 'rival'; this.title = 'Rival race'; this.brief = ''; }
  prepare(run, site) {
    const m = MEDIA[site.medium];
    this.m = m; this.title = m.rival + ' wants a race'; this.brief = 'Thread every ring before ' + m.rival + ' does.';
    for (let i = 0; i < 14; i++) {
      const a = run.rnd() * TAU;
      const path = streetPath(run.game.world.streets, site.x, site.z, 760, run.rnd, Math.cos(a), Math.sin(a));
      if (path && path.length > 600) { this.path = path; this.start = { x: path.pts[0].x, y: 0, z: path.pts[0].z }; return true; }
    }
    return false;
  }
  begin(run) {
    const pts = samplePath(this.path, 48, 16), city = run.game.world.city;
    const phase = run.rnd() * TAU, amp = 4 + run.rnd() * 5;
    this.rings = pts.slice(1).map((q, i) => {
      const local = city.maxHeightNear(q.x, q.z, 60);
      const y = clamp(Math.min(local * 0.7, 44) + Math.sin(i * 0.9 + phase) * amp, 12, Math.max(14, local - 4));
      return run.ents.spawnRing(q.x, y, q.z, q.yaw, 7.5, 0xff3ea5);
    });
    this.i = 0; this.total = this.rings.length;
    if (this.rings[0]) this.rings[0].active = true;
    // the rival's line: from the start, through every ring's centre
    const s = this.start;
    this.route = [{ x: s.x, y: 1, z: s.z, s: 0 }];
    for (const r of this.rings) { const p = this.route[this.route.length - 1]; this.route.push({ x: r.pos.x, y: r.pos.y, z: r.pos.z, s: p.s + Math.hypot(r.pos.x - p.x, r.pos.y - p.y, r.pos.z - p.z) }); }
    this.len = this.route[this.route.length - 1].s;
    this.par = { gold: this.len / 23, silver: this.len / 17.5 };
    this.pace = 17 + (this.site.level || 2) * 1.1;
    this.rs = 0; this.wait = 1.6; this.gap = 0;
    this.fig = new RivalFigure(run.game.scene, this.m.id);
    this.pos = new THREE.Vector3(s.x, 0, s.z); this.anchor = new THREE.Vector3();
    this._place(run, 0);
    this.off = run.ents.on('ring', (r) => {
      if (r !== this.rings[this.i]) return;
      run.ents.removeRing(r);
      this.i++;
      run.addScore(120, null); run.addFlow(4);
      run.game.audio.play('ring', 1, 1 + this.i * 0.04);
      if (this.rings[this.i]) this.rings[this.i].active = true;
    });
    run.toast(this.m.rival + ': "Keep up."', 'Thread the pink rings. First through the last one wins');
  }

  /** Where the rival is at distance `s` along the route, with their swing's dip and the point the line is caught. */
  _place(run, dt) {
    const R = this.route;
    let k = 1; while (k < R.length - 1 && R[k].s < this.rs) k++;
    const a = R[k - 1], b = R[k], L = Math.max(1e-3, b.s - a.s), u = clamp((this.rs - a.s) / L, 0, 1);
    const dip = Math.sin(Math.PI * u) * Math.min(7, L * 0.13) * (k > 1 ? 1 : 0.4);
    this.pos.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - dip - 1.3, a.z + (b.z - a.z) * u);
    if (this.rs <= 0) this.pos.y = run.game.world.city.heightAt(this.pos.x, this.pos.z);
    this.anchor.set((a.x + b.x) / 2 + (b.x - a.x) * 0.2, Math.max(a.y, b.y) + 18, (a.z + b.z) / 2 + (b.z - a.z) * 0.2);
    this.fig.update(run.game.camera, this.pos, this.rs > 0 ? this.anchor : null, b.x - a.x, b.z - a.z);
  }

  update(run, dt) {
    this.elapsed = (this.elapsed || 0) + dt;
    if (this.i >= this.total) return run.finishCall(true, 1400 + this.total * 50, 'You beat ' + this.m.rival);
    // how far along the course the hero is: the last ring threaded, plus the way to the next
    const p = run.player.pos, nx = this.route[this.i + 1];
    const ps = this.route[this.i].s + Math.max(0, (this.route[this.i + 1].s - this.route[this.i].s) - Math.hypot(nx.x - p.x, nx.y - p.y, nx.z - p.z));
    this.gap = ps - this.rs;
    if ((this.wait -= dt) <= 0) this.rs += this.pace * clamp(1 + this.gap * 0.0014, 0.78, 1.16) * dt;
    if (this.rs >= this.len) { this.rs = this.len; this._place(run, dt); return run.finishCall(false, 0, this.m.rival + ' got there first'); }
    this._place(run, dt);
    const r = this.rings[this.i];
    this.target = { x: r.pos.x, y: r.pos.y, z: r.pos.z };
  }
  cleanup(run) { if (this.off) this.off(); for (const r of this.rings || []) run.ents.removeRing(r); if (this.fig) { this.fig.dispose(); this.fig = null; } }
  progress() { const g = Math.round(this.gap); return `Rings ${this.i}/${this.total} · ` + (g >= 0 ? 'ahead by ' + g + ' m' : this.m.rival + ' ahead by ' + -g + ' m'); }
}
CALLS.rival = RivalCall;
