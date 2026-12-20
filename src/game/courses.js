// Named courses: street jobs built on the city's own surfaces (src/world/surfaces.js), each with medals by time and a
// ghost of your best run to race.
//   Laundry Day    six washing lines strung across the Lower East Side's tenement yards, ridden in order
//   Crown Tour     five Midtown crowns, stood on in order
//   Awning Alley   bounce off five awnings down a block of shops and reach the far corner without touching the street
//   Sky routes     from one square to another without once touching the street (cab roofs and awnings are fine)
//   Summit Runs    four or five of a district's tallest roofs, stood on in order (the summits: src/game/openworld.js)
// The courses are laid out from the same layout the drawn parts come from, so every checkpoint is a thing you can see.
import * as THREE from 'three';
import { Call, CALLS } from './calls.js';

// Each course is route training for the dispatch shift (`train`: what it teaches); every line, crown and awning
// touched on one is pinned on the shift's minimap like any shortcut found in the open city.
export const COURSE_INFO = {
  laundry: { name: 'Laundry Day', verb: 'Ride', train: 'Route training: the low lines across the yards' },
  crowns: { name: 'Crown Tour', verb: 'Summit', train: 'Route training: Midtown over the crowns' },
  awnings: { name: 'Awning Alley', verb: 'Bounce', train: 'Route training: a block clear of the gridlock' },
  sky: { name: 'Sky Route', verb: 'Cross', train: 'Route training: square to square, never touching the street' },
  summit: { name: 'Summit Run', verb: 'Climb', train: 'Route training: roof to roof over the tallest towers' },
};
// where each course waits (lat, lon), and the sky routes' two ends
const ANCHORS = {
  laundry: [40.7205, -73.9888, 'Orchard Street yards'],
  crowns: [40.7558, -73.9786, 'Fifth Avenue, Midtown'],
  awnings: [40.7175, -73.9975, 'Mott Street'],
};
const SKY = [
  ['Washington Square to Union Square', 40.7308, -73.9973, 40.7359, -73.9906],
  ['Union Square to Madison Square', 40.7362, -73.9904, 40.7423, -73.9874],
  ['Bryant Park to Times Square', 40.7536, -73.9842, 40.7577, -73.9858],
  ['City Hall to Foley Square', 40.7127, -74.0063, 40.7146, -74.0014],
  ['Columbus Circle to Lincoln Center', 40.7681, -73.9822, 40.7727, -73.9836],
  ['Marcus Garvey Park to 125th Street', 40.8043, -73.9446, 40.8079, -73.9484],
];
// a Summit Run in each district: the marker's spot, and the summits within reach of it make the route
const SUMMIT_RUNS = [
  ['Wall Street towers', 40.7076, -74.0113],
  ['Chinatown and Two Bridges', 40.7147, -73.9952],
  ['Hudson Yards', 40.7537, -74.0001],
  ['Grand Central towers', 40.7534, -73.9793],
  ['Columbus Circle and Lincoln Square', 40.7714, -73.9825],
  ['East Harlem', 40.7966, -73.9469],
];
const SUMMIT_REACH = 1300; // how far from the marker a route's roofs may be (m)
const SUMMIT_GOLD = 120; // five roofs where the round stays within this at gold pace (s), else four, so a ghost fits
/** Every id a course can have, placed or not (a save keeps their records even where a course is not drawn). */
export const COURSE_IDS = [...Object.keys(ANCHORS).map((t) => 'c' + t), ...SKY.map((_, i) => 'sky' + i), ...SUMMIT_RUNS.map((_, i) => 'summit' + i)];
const GHOST_DT = 0.1; // seconds between ghost samples
const GHOST_MAX = 1800; // three minutes

/**
 * Put the courses into the open city's job list.  The washing lines, awnings and crowns are found when a course
 * starts (laying out a few tiles of kit parts is too slow to do for all of them at load); the markers wait on the
 * nearest pavement to each anchor.
 */
export function addCourses(open, surfaces) {
  const w = open.world,
    streets = open.streets,
    city = open.city;
  const free = (x, z) => !open.jobs.some((j) => Math.hypot(j.x - x, j.z - z) < 90);
  const spot = (lat, lon) => {
    const q = w.project(lat, lon);
    for (let r = 0; r < 240; r += 30)
      for (let a = 0; a < 6.28; a += 0.8) {
        const s = streets.nearest(q.x + Math.cos(a) * r, q.z + Math.sin(a) * r, 70);
        if (!s || s.seg.type !== 1 || city.heightAt(s.x, s.z) > 0 || !w.isLand(s.x, s.z) || w.media.isQuiet(s.x, s.z, 30)) continue;
        if (free(s.x, s.z)) return { x: s.x, z: s.z };
        if (r === 0) break;
      }
    return null;
  };
  const add = (id, type, s, where, extra = {}) => {
    const hood = open.hoodAt(s.x, s.z) || open.hoods[0];
    open.jobs.push({ id, seed: id, type, x: s.x, y: 0, z: s.z, hood, level: 3, where, ...extra });
  };
  if (surfaces && surfaces.on)
    for (const [type, [lat, lon, where]] of Object.entries(ANCHORS)) {
      const s = spot(lat, lon);
      if (s) add('c' + type, type, s, where);
    }
  SKY.forEach(([name, la, lo, lb, lob], i) => {
    const s = spot(la, lo);
    if (!s) return;
    // the finish on the street nearest the place (a wide plaza like Lincoln Center's can put it a block off)
    const b = w.project(lb, lob),
      e = streets.nearest(b.x, b.z, 80) || streets.nearest(b.x, b.z, 200);
    if (!e || Math.hypot(e.x - s.x, e.z - s.z) < 200) return;
    add('sky' + i, 'sky', s, name, { to: { x: e.x, z: e.z }, name });
  });
  // last, so the courses above keep their spots. Of the ten summits nearest the marker, the four or five that make
  // the quickest round, so the roofs are near each other rather than strung out across the district
  const choose = (arr, k) => (k ? arr.flatMap((q, n) => choose(arr.slice(n + 1), k - 1).map((c) => [q, ...c])) : [[]]);
  SUMMIT_RUNS.forEach(([name, lat, lon], i) => {
    const s = spot(lat, lon);
    if (!s) return;
    const near = open.summits
      .map((q) => ({ q, d: Math.hypot(q.x - s.x, q.z - s.z) }))
      .filter((r) => r.d < SUMMIT_REACH)
      .sort((a, b) => a.d - b.d)
      .slice(0, 10)
      .map((r) => r.q);
    const best = (k) =>
      choose(near, k).reduce((b, roofs) => {
        const t = summitTour(s.x, s.z, roofs);
        return b && b.gold <= t.gold ? b : t;
      }, null);
    const five = best(5),
      run = five && five.gold <= SUMMIT_GOLD ? five : best(4);
    if (run) add('summit' + i, 'summit', s, name, { roofs: run.order, name });
  });
}

/** The shortest way from (x, z) round the roofs (every order of four or five is tried) and its gold time: the path
 *  plus the climb, as on the Crown Tour. */
function summitTour(x, z, roofs) {
  let order = roofs,
    len = Infinity;
  const go = (left, path, px, pz, d) => {
    if (d >= len) return;
    if (!left.length) {
      order = path;
      len = d;
      return;
    }
    left.forEach((q, n) =>
      go(
        left.filter((_, k) => k !== n),
        [...path, q],
        q.x,
        q.z,
        d + Math.hypot(q.x - px, q.z - pz),
      ),
    );
  };
  go(roofs, [], x, z, 0);
  const up = roofs.reduce((sum, q) => sum + q.y, 0);
  return { order, len, gold: (len + up * 0.6) / 17 + roofs.length * 3 };
}

// ---------------------------------------------------------------- ghosts
/** Positions every tenth of a second, relative to the start, packed as int16 half-metres and base64'd. */
export class GhostTape {
  constructor(x0, z0) {
    this.x0 = x0;
    this.z0 = z0;
    this.a = new Int16Array(GHOST_MAX * 3);
    this.n = 0;
    this.t = 0;
  }
  record(dt, p) {
    this.t += dt;
    while (this.t >= GHOST_DT && this.n < GHOST_MAX) {
      this.t -= GHOST_DT;
      const i = this.n++ * 3,
        c = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 2)));
      this.a[i] = c(p.x - this.x0);
      this.a[i + 1] = c(p.y);
      this.a[i + 2] = c(p.z - this.z0);
    }
  }
  encode() {
    const b = new Uint8Array(this.a.buffer, 0, this.n * 6);
    let s = '';
    for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return { x0: Math.round(this.x0 * 10) / 10, z0: Math.round(this.z0 * 10) / 10, d: btoa(s) };
  }
  static decode(g) {
    try {
      const s = atob(g.d),
        b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      return { x0: g.x0, z0: g.z0, a: new Int16Array(b.buffer, 0, Math.floor(b.length / 2)), n: Math.floor(b.length / 6) };
    } catch (e) {
      return null;
    }
  }
}

/** Your best run, played back as a pale printed figure a few frames behind the ink. */
class GhostFigure {
  constructor(scene, tape) {
    this.tape = tape;
    const c = document.createElement('canvas');
    c.width = 192;
    c.height = 256;
    const g = c.getContext('2d');
    // a hooded figure mid-stride, filled with a screen of dots and inked round the edge
    const shape = () => {
      g.beginPath();
      g.arc(96, 46, 23, 0, Math.PI * 2);
      g.moveTo(66, 78);
      g.lineTo(126, 78);
      g.lineTo(140, 134);
      g.lineTo(118, 138);
      g.lineTo(114, 150);
      g.lineTo(150, 212);
      g.lineTo(130, 222);
      g.lineTo(98, 168);
      g.lineTo(70, 236);
      g.lineTo(50, 228);
      g.lineTo(78, 150);
      g.lineTo(72, 138);
      g.lineTo(48, 122);
      g.lineTo(60, 104);
      g.closePath();
    };
    g.save();
    shape();
    g.clip('nonzero');
    g.fillStyle = 'rgba(127,232,255,.28)';
    g.fillRect(0, 0, 192, 256);
    g.fillStyle = 'rgba(127,232,255,.95)';
    for (let y = 0; y < 256; y += 7) for (let x = (y / 7) % 2 ? 3.5 : 0; x < 192; x += 7) g.fillRect(x, y, 3.2, 3.2);
    g.restore();
    shape();
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(27,27,42,.85)';
    g.stroke();
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.73).translate(0, 0.2, 0), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    this.scene = scene;
  }
  /** Where the best run was t seconds in (null once it has finished). */
  at(t, out) {
    const T = this.tape,
      f = t / GHOST_DT,
      i = Math.floor(f);
    if (i >= T.n - 1) return null;
    const k = f - i,
      a = T.a,
      j = i * 3;
    out.set(T.x0 + (a[j] + (a[j + 3] - a[j]) * k) / 2, (a[j + 1] + (a[j + 4] - a[j + 1]) * k) / 2, T.z0 + (a[j + 2] + (a[j + 5] - a[j + 2]) * k) / 2);
    return out;
  }
  update(t, camera) {
    const p = this.at(t, (this._p ||= new THREE.Vector3()));
    this.mesh.visible = !!p;
    if (!p) return;
    this.mesh.position.copy(p);
    // stood up to the camera, turned only about the vertical
    this.mesh.rotation.set(0, Math.atan2(camera.position.x - p.x, camera.position.z - p.z), 0);
  }
  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

// ---------------------------------------------------------------- the course job
class CourseCall extends Call {
  constructor(type) {
    super();
    this.type = type;
    this.title = COURSE_INFO[type].name;
    this.street = false; // touching the street ends the run
  }
  prepare(run, site) {
    this.start = { x: site.x, y: 0, z: site.z };
    this.site = site;
    this.surf = run.game.surfaces;
    return true;
  }
  /** The checkpoints in a good order: nearest first from the start, then nearest from each. */
  _order(list, n) {
    const out = [];
    let x = this.start.x,
      z = this.start.z,
      len = 0;
    const left = [...list];
    while (out.length < n && left.length) {
      let bi = 0,
        bd = 1e9;
      left.forEach((q, i) => {
        const d = Math.hypot(q.x - x, q.z - z);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      });
      const q = left.splice(bi, 1)[0];
      out.push(q);
      len += bd;
      x = q.x;
      z = q.z;
    }
    this.pathLen = len;
    return out;
  }
  begin(run) {
    this.i = 0;
    this.beacons = [];
    this.lifted = false;
    this.tapeRec = new GhostTape(this.start.x, this.start.z);
    // the best run so far, to race
    const best = run.save.data.world.courses?.[this.site.id];
    const tape = best && best.ghost && GhostTape.decode(best.ghost);
    this.ghost = tape && tape.n > 4 ? new GhostFigure(run.game.scene, tape) : null;
    this._show(run);
  }
  _show(run) {
    for (const b of this.beacons) run.ents.removeBeacon(b);
    this.beacons = [];
    const a = this.points[this.i],
      b = this.points[this.i + 1];
    if (a) this.beacons.push(run.ents.spawnBeacon(a.x, a.by ?? 0, a.z, this.i === this.points.length - 1 ? 0x7fdca4 : 0xffb547, a.r || 5, a.bh || 40, a.shape));
    if (b) this.beacons.push(run.ents.spawnBeacon(b.x, b.by ?? 0, b.z, 0xf6ead0, Math.max(2.5, (b.r || 5) * 0.6), b.bh || 30, b.shape));
  }
  _next(run) {
    this.i++;
    run.addScore(80, null);
    run.addFlow(4);
    run.game.audio.play('ring', 0.8, 1 + Math.min(0.5, this.i * 0.05));
    if (this.i >= this.points.length) return this._done(run);
    this._show(run);
  }
  _done(run) {
    this.ghostData = this.tapeRec.encode();
    run.finishCall(true, 1500, this.title + ' complete');
  }
  update(run, dt) {
    this.tick(run, dt);
    const p = run.player;
    this.tapeRec.record(dt, p.pos);
    if (this.ghost) this.ghost.update(this.elapsed || 0, run.game.camera);
    if (p.mode !== 'ground') this.lifted = true;
    // the street is lava: standing on it (not on a cab, not on a roof) ends the run
    if (this.street && this.lifted && p.mode === 'ground' && !p.platform && run.game.world.city.heightAt(p.pos.x, p.pos.z) < 0.5 && p.pos.y - p.radius < 0.6)
      return run.finishCall(false, 0, 'You touched the street');
    if (this.check(run, p)) this._next(run);
    if (run.state !== 'call') return;
    const q = this.points[this.i];
    if (q) this.target = { x: q.x, y: q.ty ?? Math.max(6, q.by || 0), z: q.z };
  }
  cleanup(run) {
    super.cleanup(run);
    this.beacons = [];
    if (this.ghost) this.ghost.dispose();
    this.ghost = null;
  }
  progress() {
    return this.i + ' of ' + this.points.length + (this.ghost ? ' · racing your best' : '');
  }
}

/** Laundry Day: ride six washing lines, in order. */
class LaundryCall extends CourseCall {
  constructor() {
    super('laundry');
    this.brief = 'Ride six washing lines across the tenement yards.';
  }
  prepare(run, site) {
    super.prepare(run, site);
    if (!this.surf || !this.surf.on) return false;
    const rails = this.surf.around(site.x, site.z, 300).rails.filter((r) => r.len >= 6);
    // one line per yard: lines closer than 20 m to one already picked are the same washing
    const pick = [];
    for (const r of rails.sort((a, b) => Math.hypot(a.cx - site.x, a.cz - site.z) - Math.hypot(b.cx - site.x, b.cz - site.z)))
      if (!pick.some((q) => Math.hypot(q.cx - r.cx, q.cz - r.cz) < 20)) pick.push(r);
    if (pick.length < 4) return false;
    this.points = this._order(
      pick.map((r) => ({ x: r.cx, z: r.cz, rail: r, by: 0, bh: r.ay + 3, ty: r.ay + 1, r: Math.max(2.5, r.len / 2) })),
      6,
    );
    this.par = { gold: this.pathLen / 12 + this.points.length * 2.2, silver: 0 };
    this.par.silver = this.par.gold * 1.4;
    return true;
  }
  begin(run) {
    super.begin(run);
    run.toast(this.points.length + ' lines to ride', 'Land on each washing line and ride it to the end');
  }
  check(run, p) {
    const q = this.points[this.i];
    return q && p.mode === 'rail' && p.rail && p.rail.rl.id === q.rail.id;
  }
}

/** Crown Tour: stand on five Midtown crowns. */
class CrownCall extends CourseCall {
  constructor() {
    super('crowns');
    this.brief = 'Stand on five Midtown crowns, in order.';
  }
  prepare(run, site) {
    super.prepare(run, site);
    if (!this.surf || !this.surf.on) return false;
    const tops = this.surf.tops.filter((t) => t.r && Math.hypot(t.x - site.x, t.z - site.z) < 1400);
    if (tops.length < 3) return false;
    this.points = this._order(
      tops.map((t) => ({ x: t.x, z: t.z, top: t, by: t.top, bh: 8, ty: t.top + 1, r: t.r + 1 })),
      5,
    );
    // climbing counts: each crown's height is distance too
    const up = this.points.reduce((s, q) => s + q.top.top, 0);
    this.par = { gold: (this.pathLen + up * 0.6) / 17 + this.points.length * 3, silver: 0 };
    this.par.silver = this.par.gold * 1.4;
    return true;
  }
  begin(run) {
    super.begin(run);
    run.toast(this.points.length + ' crowns', 'Land on top of each one');
  }
  check(run, p) {
    const q = this.points[this.i];
    return q && p.mode === 'ground' && p.platform && p.platform.perch && p.platform.perch.id === q.top.id;
  }
}

/** Awning Alley: five awnings down a block of shops, then the far corner, all without touching the street. */
class AwningCall extends CourseCall {
  constructor() {
    super('awnings');
    this.brief = 'Bounce off five awnings and reach the far corner without touching the street.';
    this.street = true;
  }
  prepare(run, site) {
    super.prepare(run, site);
    if (!this.surf || !this.surf.on) return false;
    const pads = this.surf.around(site.x, site.z, 220).pads.filter((q) => q.kind === 'awning');
    // the block (one street segment) with the most awnings near the marker
    const streets = run.game.world.streets,
      by = new Map();
    for (const q of pads) {
      const s = streets.nearest(q.cx, q.cz, 25);
      if (!s) continue;
      by.set(s.seg, (by.get(s.seg) || 0) + 1);
    }
    let seg = null,
      n = 0;
    for (const [s, c] of by)
      if (c > n) {
        seg = s;
        n = c;
      }
    if (!seg || n < 3) return false;
    const P = seg.pts,
      a = { x: P[0], z: P[1] },
      b = { x: P[P.length - 2], z: P[P.length - 1] },
      far = Math.hypot(a.x - site.x, a.z - site.z) > Math.hypot(b.x - site.x, b.z - site.z) ? a : b;
    this.need = Math.min(5, n);
    this.bounces = 0;
    this.points = [{ x: far.x, z: far.z, by: 0, bh: 20, ty: 4, r: 8 }];
    this.par = { gold: Math.hypot(far.x - site.x, far.z - site.z) / 9 + this.need * 1.5, silver: 0 };
    this.par.silver = this.par.gold * 1.5;
    this.blockName = seg.name || 'the block';
    return true;
  }
  begin(run) {
    super.begin(run);
    this.lastBounce = run.player.bounceT;
    run.toast('Down ' + this.blockName, 'Bounce off ' + this.need + ' awnings, then the far corner; stay off the street');
  }
  check(run, p) {
    if (p.bounceT !== this.lastBounce) {
      this.lastBounce = p.bounceT;
      if (this.bounces < this.need) {
        this.bounces++;
        run.game.hud.pop('AWNING ' + this.bounces + '/' + this.need, '#ffb02e');
      }
    }
    const q = this.points[0];
    return this.bounces >= this.need && Math.hypot(p.pos.x - q.x, p.pos.z - q.z) < q.r;
  }
  progress() {
    return 'Awnings ' + this.bounces + ' of ' + this.need + (this.ghost ? ' · racing your best' : '');
  }
}

/** A sky route: from one square to another without touching the street. */
class SkyCall extends CourseCall {
  constructor() {
    super('sky');
    this.street = true;
    this.brief = 'Get there without touching the street.';
  }
  prepare(run, site) {
    super.prepare(run, site);
    this.title = site.name || 'Sky Route';
    const t = site.to;
    this.points = [{ x: t.x, z: t.z, by: 0, bh: 60, ty: 10, r: 14 }];
    const d = Math.hypot(t.x - site.x, t.z - site.z);
    this.par = { gold: d / 17 + 6, silver: d / 12 + 8 };
    return true;
  }
  begin(run) {
    super.begin(run);
    run.toast('The street is lava', 'Cab roofs, awnings and rooftops are fine');
  }
  check(run, p) {
    const q = this.points[0];
    return Math.hypot(p.pos.x - q.x, p.pos.z - q.z) < q.r;
  }
}

/** A Summit Run: stand on top of four or five of the district's tallest towers, in order. */
class SummitCall extends CourseCall {
  constructor() {
    super('summit');
    this.brief = 'Stand on the roof of each tower, in order.';
  }
  prepare(run, site) {
    super.prepare(run, site);
    if (!site.roofs || site.roofs.length < 4) return false;
    // the summit's own triangle, riding over each roof, in the shortest order round them from the marker
    const t = summitTour(site.x, site.z, site.roofs);
    this.points = t.order.map((q) => ({ x: q.x, z: q.z, roof: q, by: q.y, bh: 46, ty: q.y + 1, r: 9, shape: 2 }));
    this.pathLen = t.len;
    this.par = { gold: t.gold, silver: t.gold * 1.4 };
    return true;
  }
  begin(run) {
    super.begin(run);
    run.toast(this.site.name, this.points.length + ' roofs: stand on top of each one');
  }
  /** Standing on the roof: near its middle, feet at its height. */
  check(run, p) {
    const q = this.points[this.i];
    return q && p.mode === 'ground' && Math.hypot(p.pos.x - q.x, p.pos.z - q.z) < 9 && Math.abs(p.pos.y - 0.56 - q.roof.y) < 3.5;
  }
  _next(run) {
    const q = this.points[this.i];
    if (q) run.game.hud.pop(Math.round(q.roof.y * 3.281) + ' FT', '#ffb547');
    super._next(run);
  }
}

CALLS.laundry = LaundryCall;
CALLS.crowns = CrownCall;
CALLS.awnings = AwningCall;
CALLS.sky = SkyCall;
CALLS.summit = SummitCall;
