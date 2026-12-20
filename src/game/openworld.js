// The open city.  Everything you can find or do while roaming Manhattan lives
// here: what exists (placed deterministically from the real map, so it is the
// same for every player), what is near enough to show, and what happens when
// the hero reaches it.
//
//   neighbourhoods  38 real ones (NYC Planning tabulation areas): discover by entering
//   stations        121 real subway stations: discover to unlock fast travel
//   jobs            repeatable street jobs and courses with bronze / silver / gold medals
//   summits         the roofs of the tallest towers, chained into the Summit Run courses (src/game/courses.js)
//   portfolio       each district's own sets of things to find, drawn in its medium (src/game/portfolio.js)
//
// To add a kind of thing: generate it in _generate(), show it in _nearby(),
// resolve it in update(), count it in progress().
import * as THREE from 'three';
import { mulberry32, hashStr, pointInPoly, clamp } from '../core/util.js';
import { climbTargetNear } from './calls.js';
import { Crowd } from '../world/crowd.js';
import { INK } from '../core/toon.js';
import { placePages, registerPieces, liveSets, mainSet, OBJECTS } from './portfolio.js';
import { RIVALS, RivalFigure, REMATCH_TIERS } from './rival.js';
import { broadwayRoute } from './broadway.js';
import { CREW } from '../player/crew.js';
import { MEDIA, DISTRICTS } from '../world/media.js';
import { ROAM_START } from './chapters.js';
import { CAR_TOP } from '../player/move_surface.js';
import { COURSE_INFO, COURSE_IDS } from './courses.js';

export const JOB_INFO = {
  delivery: { name: 'Express Delivery', verb: 'Deliver' },
  rings: { name: 'Ring Rush', verb: 'Race' },
  signals: { name: 'Signal Sweep', verb: 'Collect' },
  hunt: { name: 'Drone Sweep', verb: 'Fight' },
  chase: { name: 'Hot Pursuit', verb: 'Chase' },
  climb: { name: 'High Ground', verb: 'Climb' },
  rival: { name: 'Rival race', verb: 'Race' },
  broadway: { name: 'The Broadway Line', verb: 'Deliver' },
  ...COURSE_INFO,
};
export const MEDALS = ['', 'Bronze', 'Silver', 'Gold'];
const QUARTERS = ['A quarter', 'Half', 'Three quarters'];
const MEDAL_PAY = [0, 60, 100, 150];
export const fmtSecs = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
/** Pay grows with the job's level (1 near the start, 4 far uptown). */
const levelPay = (level) => 1 + 0.3 * ((level || 1) - 1);
// the day runs morning -> day -> golden hour -> dusk -> night and round again
const DAY = [
  [0, 'morning'],
  [0.16, 'day'],
  [0.42, 'day'],
  [0.52, 'golden'],
  [0.6, 'golden'],
  [0.68, 'sunset'],
  [0.74, 'sunset'],
  [0.8, 'night'],
  [0.93, 'night'],
  [1, 'morning'],
];
const DAY_SECONDS = 780;
const TITLE_INKS = ['#e8452c', '#ff3d7f', '#2f9a96', '#f08a3c', '#2f6be0', '#b56ad8']; // the coloured block behind a neighbourhood's title card
const _hit = {};

export class OpenWorld {
  constructor(game, places) {
    this.game = game;
    this.world = game.world;
    this.city = game.world.city;
    this.streets = game.world.streets;
    this.save = game.save;
    this.hoods = places.hoods.map((h) => {
      const rings = h.p.map((r) => Float32Array.from(r));
      let minx = 1e9,
        maxx = -1e9,
        minz = 1e9,
        maxz = -1e9,
        area = 0,
        cx = 0,
        cz = 0;
      for (const r of rings) {
        let a = 0,
          sx = 0,
          sz = 0;
        for (let i = 0, n = r.length / 2; i < n; i++) {
          const x = r[i * 2],
            z = r[i * 2 + 1],
            j = (i + 1) % n,
            c = x * r[j * 2 + 1] - r[j * 2] * z;
          a += c;
          sx += (x + r[j * 2]) * c;
          sz += (z + r[j * 2 + 1]) * c;
          if (x < minx) minx = x;
          if (x > maxx) maxx = x;
          if (z < minz) minz = z;
          if (z > maxz) maxz = z;
        }
        if (Math.abs(a) / 2 > area) {
          area = Math.abs(a) / 2;
          cx = sx / (3 * a);
          cz = sz / (3 * a);
        }
      }
      return { id: h.id, name: h.n, park: !!h.park, rings, minx, maxx, minz, maxz, area, cx, cz };
    });
    this.stations = places.stations.map((s) => ({ id: s.id, name: s.n, routes: s.r, x: s.x, z: s.z }));
    this.crowd = new Crowd(game.scene, game.world);
    this.crowd.camera = game.camera; // new people arrive out of view
    this.active = false;
    this.shown = { jobs: new Map(), stations: new Map(), pages: new Map() };
    this.t = 0;
    this.saveT = 0;
    this.standT = 0;
    this.standJob = null;
    this.clockT = 0;
    this.hood = null;
    this.waypoint = null;
    this.near = [];
    registerPieces(game.entities);
    this._generate();
  }

  // ------------------------------------------------------------------ content
  hoodAt(x, z) {
    const test = (h) => x >= h.minx && x <= h.maxx && z >= h.minz && z <= h.maxz && h.rings.some((r) => pointInPoly(x, z, r, r.length / 2));
    if (this.hood && test(this.hood)) return this.hood;
    for (const h of this.hoods) if (test(h)) return h;
    return null;
  }

  /**
   * Places everything, deterministically from the map.  `legacy` reproduces the first layout (with its
   * index-based ids, islands included) only so old saves can be carried over to the current ids.
   */
  _generate(legacy = false) {
    const city = this.city,
      streets = this.streets,
      w = this.world;
    const onLand = legacy ? (x, z) => w.isLand(x, z) : (x, z) => w.isMainland(x, z);
    // memorials and burial grounds are quiet ground: nothing to find, take or race through is placed there
    const quiet = legacy ? () => false : (x, z) => !!w.media && w.media.isQuiet(x, z, 15);
    const pid = (pre, x, z, g) => pre + Math.round(x / g) + '_' + Math.round(z / g);
    const flat = (x, z, h) =>
      city.heightAt(x + 2, z + 2) === h && city.heightAt(x - 2, z - 2) === h && city.heightAt(x + 2, z - 2) === h && city.heightAt(x - 2, z + 2) === h;
    const out = { jobs: [], summits: [] };
    // 'hunt' (Drone Sweep) was cut when drones became racers rather than targets.  It stays in the shuffle so the
    // seeded sequence, and with it every job's place and id (saved medals), is unchanged; it is filtered out after.
    const types = ['delivery', 'rings', 'signals', 'hunt', 'chase', 'climb'];
    const startPt = w.project(ROAM_START[0], ROAM_START[1]); // where a new courier starts: jobs get harder further from here
    const parcels = []; // where the lost parcels would have gone (see below)
    this.hoods.forEach((h, hi) => {
      const rnd = mulberry32(hashStr(h.id));
      const inHood = () => {
        for (let i = 0; i < 40; i++) {
          const x = h.minx + rnd() * (h.maxx - h.minx),
            z = h.minz + rnd() * (h.maxz - h.minz);
          if (h.rings.some((r) => pointInPoly(x, z, r, r.length / 2)) && onLand(x, z)) return { x, z };
        }
        return null;
      };
      // --- lost parcels were cut, but they drew from each neighbourhood's sequence before its jobs did: their draws
      // are replayed and thrown away, so every job keeps its place and id (saved medals and ghosts).  Where each
      // would have gone still steers the draws (they kept 90 m apart), so the spots are remembered, not placed.
      const want = h.park ? 3 : clamp(Math.round(h.area / 170000), 4, 9);
      for (let guard = 0, mine = 0; mine < want && guard++ < 400; ) {
        const q = inHood();
        if (!q) break;
        const hgt = city.heightAt(q.x, q.z),
          roll = rnd();
        let fits;
        if (hgt === 0) {
          const s = streets.nearest(q.x, q.z, 40);
          fits = (h.park || !s || s.d > s.seg.w / 2 + 5) && roll < 0.5;
        } else fits = (hgt < 75 ? hgt > 7 : roll < 0.25) && flat(q.x, q.z, hgt);
        if (!fits || quiet(q.x, q.z) || parcels.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 90)) continue;
        parcels.push(q);
        mine++;
      }
      if (h.park && h.name !== 'Central Park') return;
      // --- street jobs
      const nJobs = h.park ? 2 : clamp(Math.round(h.area / 330000), 2, 4);
      const order = rnd.shuffle([...types]).filter((t) => t !== 'hunt');
      for (let k = 0, guard = 0; k < nJobs && guard < 200; guard++) {
        const q = inHood();
        if (!q) break;
        const s = streets.nearest(q.x, q.z, 80);
        if (!s || s.seg.type !== 1 || city.heightAt(s.x, s.z) > 0 || !onLand(s.x, s.z)) continue;
        if (quiet(s.x, s.z) || out.jobs.some((j) => Math.hypot(j.x - s.x, j.z - s.z) < 170)) continue;
        let type = order[(k + hi) % order.length];
        if (type === 'climb' && (legacy ? city.maxHeightNear(s.x, s.z, 380) < 90 : !climbTargetNear(city, s.x, s.z))) type = 'delivery';
        if (h.park && (type === 'rings' || type === 'chase' || type === 'climb')) type = 'signals';
        const id = legacy ? 'j' + h.id + '_' + k : pid('j', s.x, s.z, 2);
        // level grows with distance from the start, so the first neighbourhoods are gentle
        const dist = Math.hypot(s.x - startPt.x, s.z - startPt.z);
        const level = legacy ? 1 + (hashStr(h.id + k) % 4) : dist < 2600 ? 1 : dist < 5600 ? 2 : dist < 9000 ? 3 : 4;
        out.jobs.push({ id, seed: id, type, x: s.x, y: 0, z: s.z, hood: h, level, where: streets.describe(s.x, s.z) });
        k++;
      }
    });
    this.hood = null;
    if (legacy) return out;
    // --- summits: the highest roofs on the island, spaced out so each is its own climb, and then each district's own
    // tallest until it has six, so every district has roofs for a Summit Run (src/game/courses.js) to chain together
    const tops = this.city.prisms
      .filter((p) => p.y1 >= 90 && p.style !== 4 && Math.abs(city.heightAt(p.cx, p.cz) - p.y1) <= 0.6) // the top tier at its own centre
      .sort((a, b) => b.y1 - a.y1);
    const summit = (p) => {
      const named = this.game.nearestNamed(p.cx, p.cz, 70);
      out.summits.push({
        id: pid('m', p.cx, p.cz, 1),
        x: p.cx,
        y: p.y1,
        z: p.cz,
        name: named ? named.n : 'Tower on ' + (streets.describe(p.cx, p.cz) || 'the skyline'),
        hood: this.hoodAt(p.cx, p.cz),
      });
    };
    const apart = (p, r) => !out.summits.some((s) => Math.hypot(s.x - p.cx, s.z - p.cz) < r);
    for (const p of tops) {
      if (out.summits.length >= 60 || p.y1 < 120) break;
      if (onLand(p.cx, p.cz) && !quiet(p.cx, p.cz) && apart(p, 190)) summit(p);
    }
    const inDistrict = (id) => out.summits.filter((s) => w.media.districtAt(s.x, s.z) === id).length;
    for (const id of DISTRICTS) {
      let n = inDistrict(id);
      for (const p of tops) {
        if (n >= 6) break;
        if (w.media.districtAt(p.cx, p.cz) !== id || !onLand(p.cx, p.cz) || quiet(p.cx, p.cz) || !apart(p, 150)) continue;
        summit(p);
        n++;
      }
    }
    Object.assign(this, out);
    // stations sit on the pavement beside their street; the ones across open water are left out
    for (const s of this.stations) {
      const n = streets.nearest(s.x, s.z, 70);
      if (n) {
        const L = Math.hypot(n.dx, n.dz) || 1,
          off = n.seg.w / 2 + 2.2;
        const x = n.x - (n.dz / L) * off,
          z = n.z + (n.dx / L) * off;
        if (city.heightAt(x, z) === 0) {
          s.x = x;
          s.z = z;
        } else {
          s.x = n.x;
          s.z = n.z;
        }
      }
      s.hood = this.hoodAt(s.x, s.z);
    }
    this.stations = this.stations.filter((s) => onLand(s.x, s.z));
    // --- the portfolio: each district's sets, placed in its own neighbourhoods
    this.pages = placePages(this, (x, z) => onLand(x, z) && !quiet(x, z));
    // --- rivals: one for each district that has one, waiting on a street in their home neighbourhood
    for (const [mid, spec] of Object.entries(RIVALS)) {
      const mi = MEDIA.findIndex((m) => m.id === mid),
        h = this.hoods.find((q) => q.id === spec.hood),
        rnd = mulberry32(hashStr('rival' + mid));
      for (let i = 0; h && i < 300; i++) {
        const s = streets.nearest(h.cx + (rnd() - 0.5) * 360, h.cz + (rnd() - 0.5) * 360, 80);
        if (!s || s.seg.type !== 1 || city.heightAt(s.x, s.z) > 0 || !onLand(s.x, s.z) || quiet(s.x, s.z) || this.hoodAt(s.x, s.z) !== h) continue;
        if (this.jobs.some((j) => Math.hypot(j.x - s.x, j.z - s.z) < 120)) continue;
        this.jobs.push({
          id: 'r' + mid,
          seed: 'rival' + mid,
          type: 'rival',
          medium: mi,
          x: s.x,
          y: 0,
          z: s.z,
          hood: h,
          level: 2,
          where: streets.describe(s.x, s.z),
        });
        break;
      }
    }
    // --- the Broadway Line: the signature job, waiting at the foot of Broadway by the Battery
    this.broadway = broadwayRoute(streets, w.unproject);
    const foot =
      this.broadway &&
      this.broadway.pts.find(
        (q) => city.heightAt(q.x, q.z) === 0 && onLand(q.x, q.z) && !quiet(q.x, q.z) && !this.jobs.some((j) => Math.hypot(j.x - q.x, j.z - q.z) < 90),
      );
    if (foot)
      this.jobs.push({
        id: 'broadway',
        seed: 'broadway',
        type: 'broadway',
        x: foot.x,
        y: 0,
        z: foot.z,
        hood: this.hoodAt(foot.x, foot.z) || this.hoods[0],
        level: 4,
        where: 'Broadway, by the Battery',
      });
    this.hood = null;
    this._migrate();
    this._syncSets();
  }

  /**
   * Save data uses position-based ids now.  An older save is carried across by finding what sat at each old id's
   * position; ids that no longer exist (content moved off the islands) are dropped so counts never pass 100%.
   */
  _migrate() {
    const d = this.save.data.world;
    if ((d.v || 1) < 2) {
      const old = this._generate(true),
        jobs = {};
      for (const [id, v] of Object.entries(d.jobs || {})) {
        const o = old.jobs.find((q) => q.id === id),
          n = o && this.jobs.find((q) => Math.hypot(q.x - o.x, q.z - o.z) < 6);
        if (n) jobs[n.id] = v;
      }
      d.jobs = jobs;
      d.v = 2;
    }
    const keep = (saved, ids) => {
      ids = new Set(ids);
      for (const id of Object.keys(saved)) if (!ids.has(id)) delete saved[id];
    };
    const id = (q) => q.id;
    keep(d.jobs, [...this.jobs.map(id), ...COURSE_IDS]); // the courses join the list later (addCourses), and some only where their surfaces are drawn
    keep(d.stations, this.stations.map(id));
    keep((d.pages ||= {}), this.pages.map(id));
    const hoodIds = new Set(this.hoods.map((h) => h.id));
    for (const id of Object.keys(d.hoods)) if (!hoodIds.has(id)) delete d.hoods[id];
    this.save.commit();
  }

  /** Collections pay out as they fill: a quarter, half, three quarters and all of each kind of thing. */
  _milestones() {
    const d = this.save.data.world,
      g = this.game,
      ms = (d.milestones ||= {});
    const STEPS = [0.25, 0.5, 0.75, 1],
      NAMES = ['A quarter', 'Half', 'Three quarters', 'Every one'];
    for (const r of this.progress().rows) {
      if (r.key === 'cards' || r.key === 'pages') continue; // postcards and the portfolio pay as they are found
      const done = ms[r.key] || 0,
        frac = r.have / r.total;
      let i = done;
      while (i < STEPS.length && frac >= STEPS[i] - 1e-9) i++;
      if (i === done) continue;
      ms[r.key] = i;
      const tips = 120 * i * i,
        xp = 150 * i;
      this._pay(tips, xp);
      g.hud.toast(NAMES[i - 1] + ' of the ' + r.label.toLowerCase(), r.have + ' of ' + r.total + ' · +' + tips + ' tips');
      g.audio.play('levelup', 0.5);
    }
  }

  /** Counts for the Album, the map legend and the hub: how much of the city is found or done (pct, 0..1). */
  progress() {
    const d = this.save.data.world,
      n = (o) => Object.keys(o).length;
    const done = Object.values(d.jobs).filter((j) => (j.medal || 0) > 0).length; // a job counts once done; its medal is a personal best, not three more boxes
    const rows = [
      { key: 'hoods', label: 'Neighbourhoods', have: n(d.hoods), total: this.hoods.length },
      { key: 'stations', label: 'Subway stations', have: n(d.stations), total: this.stations.length },
      { key: 'jobs', label: 'Jobs & courses', have: done, total: this.jobs.length },
      { key: 'cards', label: 'Postcards', have: this.save.landmarkCount(), total: this.game.landmarkTotal },
    ];
    if (this.pages.length && this.mediaOn) rows.push({ key: 'pages', label: 'Portfolio pieces', have: n(d.pages), total: this.pages.length });
    const pct = rows.reduce((a, r) => a + r.have / r.total, 0) / rows.length;
    return { rows, pct };
  }

  // ------------------------------------------------------------------ enter / leave
  enter() {
    this._statMark = null;
    this.active = true;
    this.crowd.enabled = true;
    this.hood = null;
    this.standJob = null;
    this.waypoint = null;
    this._clock(0, true);
  }
  leave() {
    this.active = false;
    this.crowd.enabled = false;
    this.crowd.people.length = 0;
    this.crowd.update(0, 0, 0, 0, 0);
    for (const m of Object.values(this.shown)) m.clear(); // the entities themselves are cleared with the run
    this._savePos();
    this.save.commit();
  }

  _savePos() {
    const p = this.game.player;
    if (p.mode === 'ground' && this.world.isMainland(p.pos.x, p.pos.z))
      this.save.data.world.pos = [Math.round(p.pos.x), +p.pos.y.toFixed(1), Math.round(p.pos.z), +p.heading.toFixed(2)];
    this._flushStats();
  }

  /** Time in the open city counts toward the career totals (distance, perfects, drones, play time, records). */
  _flushStats() {
    const run = this.game.run;
    if (!run || !run.roam) return;
    const st = run.stat,
      last = (this._statMark ||= { distance: 0, perfects: 0, drones: 0, time: 0 }),
      s = this.save.data.stats;
    s.distance += st.distance - last.distance;
    s.perfects += st.perfects - last.perfects;
    s.drones += st.drones - last.drones;
    s.playTime += st.time - last.time;
    s.topSpeed = Math.max(s.topSpeed, st.topSpeed);
    s.bestFlow = Math.max(s.bestFlow, st.maxFlow);
    this._statMark = { distance: st.distance, perfects: st.perfects, drones: st.drones, time: st.time };
  }

  _clock(dt, force = false) {
    const d = this.save.data.world;
    d.clock = (d.clock + dt / DAY_SECONDS) % 1;
    this.clockT -= dt;
    if (this.clockT > 0 && !force) return;
    this.clockT = 0.25;
    let i = 0;
    while (i < DAY.length - 2 && d.clock >= DAY[i + 1][0]) i++;
    const k = clamp((d.clock - DAY[i][0]) / (DAY[i + 1][0] - DAY[i][0]), 0, 1);
    this.world.env.mix(DAY[i][1], DAY[i + 1][1], k * k * (3 - 2 * k));
  }

  /** Fast travel: step out of a discovered station. */
  travelTo(station) {
    const g = this.game;
    g.audio.play('zip', 0.6, 0.7);
    const ride = () => {
      const p = g.player,
        hp = p.hp;
      p.reset(station.x, 0.56, station.z, p.heading);
      p.mode = 'ground';
      p.onRoof = false;
      p.hp = hp;
      this.save.data.world.clock = (this.save.data.world.clock + 0.03) % 1; // the ride takes a little while
      this.world.render.warm(station.x, station.z, 600);
      g.cam.dcur = undefined;
      g.cam.snap();
      g.cam.intro = null;
      for (const m of Object.values(this.shown)) m.clear();
      g.entities.clear();
      g._clearLandmarkBeacons();
      this.hood = null;
      this._clock(0, true);
      this._savePos();
      this.save.commit();
      g.hud.toast(station.name, 'Lines ' + station.routes);
    };
    if (g.transition && !g._wiping && g.state !== 'draft') g.transition(ride, g.mediumIdAt(station.x, station.z));
    else ride();
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (!this.active) return;
    const g = this.game,
      p = g.player,
      run = g.run,
      d = this.save.data.world,
      e = g.entities;
    const x = p.pos.x,
      z = p.pos.z,
      feet = p.pos.y - 0.56;
    this._clock(dt);
    this.crowd.update(dt, x, p.pos.y, z, p.speed);
    this.t -= dt;
    const busy = run.state === 'call';

    // --- which neighbourhood is this?
    const hood = this.hoodAt(x, z);
    if (hood && hood !== this.hood) {
      this.hood = hood;
      if (!d.hoods[hood.id]) {
        d.hoods[hood.id] = 1;
        this._pay(15, 40);
        // the name goes up on the skyline like a film's title card, and the location plate carries the count
        const count = 'New · ' + Object.keys(d.hoods).length + ' of ' + this.hoods.length + ' neighbourhoods';
        if (g.letters.on)
          g.letters.titleCard(hood.name, TITLE_INKS[[...hood.name].reduce((a, c) => a + c.charCodeAt(0), 0) % TITLE_INKS.length], false, { x, z });
        else g.hud.banner(hood.name.toUpperCase(), 'Neighbourhood discovered · ' + Object.keys(d.hoods).length + ' of ' + this.hoods.length);
        g.hud.discovered(count);
        this._milestones();
        g.audio.play('landmark', 0.5, 1.2);
      }
    }
    g.districtName = hood ? hood.name.toUpperCase() : this.world.isLand(x, z) ? 'MANHATTAN' : 'ON THE WATER';

    if (this.t <= 0) {
      this.t = 0.35;
      this._nearby(x, z, busy);
      this.saveT += 0.35;
      if (this.saveT > 6) {
        this.saveT = 0;
        this._savePos();
        this.save.commit();
      }
    }

    // --- stations: pass by at street level
    for (const [id, s] of this.shown.stations) {
      if (Math.hypot(s.ref.x - x, s.ref.z - z) < 20 && feet < 30) {
        d.stations[id] = 1;
        e.removeBeacon(s.beacon);
        this.shown.stations.delete(id);
        this._pay(20, 25);
        g.hud.toast('Station found: ' + s.ref.name, 'Lines ' + s.ref.routes + ' · fast travel from the map');
        g.audio.play('signal', 0.7, 0.8);
        this._milestones();
      }
    }
    // --- jobs: stand on the marker for a moment to take one
    let prompt = null;
    if (!busy) {
      let best = null,
        bd = 16;
      for (const s of this.shown.jobs.values()) {
        const dd = Math.hypot(s.ref.x - x, s.ref.z - z);
        if (dd < bd && feet < 12) {
          bd = dd;
          best = s.ref;
        }
      }
      // a job that has just ended does not start again until you step off its marker
      if (this.jobLock && (this.jobLock !== best || bd > 9)) this.jobLock = null;
      if (best) {
        const info = JOB_INFO[best.type],
          rec = d.jobs[best.id],
          rival = best.type === 'rival' ? MEDIA[best.medium] : null;
        const on = bd < 4.6 && p.mode === 'ground' && p.speed < 5 && !this.jobLock;
        if (on) {
          this.standT = this.standJob === best ? this.standT + dt : 0;
          this.standJob = best;
        } else {
          this.standT = 0;
          this.standJob = null;
        }
        // the marker says what it is, how hard, and what to beat
        const lvl = 'Level ' + best.level,
          targets = rec && rec.par ? 'Gold ' + fmtSecs(rec.par.gold) + (rec.best ? ' · best ' + fmtSecs(rec.best) : '') : 'Bronze, silver and gold by time';
        const medalTxt = rec && rec.medal ? ' · ' + MEDALS[rec.medal] : '';
        prompt = {
          title: rival ? rival.rival + ' · ' + info.name + (rec && rec.medal ? ' · beaten' : '') : info.name + ' · ' + lvl + medalTxt,
          sub: on
            ? 'Hold still to start'
            : this.jobLock
              ? 'Step off the marker to go again'
              : best.type === 'sky'
                ? best.name + (rec && rec.best ? ' · best ' + fmtSecs(rec.best) : ' · stay off the street')
                : best.type === 'summit'
                  ? best.name + ' · ' + (rec && rec.par ? targets : 'stand on ' + best.roofs.length + ' rooftops')
                  : best.type === 'broadway'
                    ? (this.broadway.length / 1000).toFixed(1) +
                      ' km up Broadway to Inwood · ' +
                      (rec && rec.best ? 'best ' + fmtSecs(rec.best) : 'all six districts')
                    : rival
                      ? rec && rec.medal
                        ? this._rematchLine(rival, rec)
                        : 'Win the ' + rival.tool + ' and the ' + rival.plate + ' plate'
                      : info.train && !(rec && rec.par)
                        ? info.train
                        : targets,
          k: on ? this.standT / 0.8 : 0,
          icon: rival ? 'rings' : best.type,
        };
        if (on && this.standT >= 0.8) {
          this.standT = 0;
          this.standJob = null;
          this._startJob(best);
          prompt = null;
        }
      } else {
        this.standT = 0;
        this.standJob = null;
      }
    }
    g.hud.prompt(prompt);
    this._rivalsWaiting(busy);
    this._surf(dt);
  }

  /** A rival stands beside their marker while it is shown (and not while you are racing them or anyone else). */
  _rivalsWaiting(busy) {
    const w = (this.waiting ||= new Map()),
      cam = this.game.camera;
    for (const s of this.shown.jobs.values()) {
      if (s.ref.type !== 'rival' || busy || w.has(s.ref.id)) continue;
      w.set(s.ref.id, { ref: s.ref, fig: new RivalFigure(this.game.scene, MEDIA[s.ref.medium].id), pos: new THREE.Vector3(s.ref.x + 3, 0, s.ref.z + 2) });
    }
    for (const [id, f] of w) {
      if (busy || !this.active || !this.shown.jobs.has(id)) {
        f.fig.dispose();
        w.delete(id);
        continue;
      }
      f.fig.update(cam, f.pos, null, this.game.player.pos.x - f.pos.x, this.game.player.pos.z - f.pos.z);
    }
  }

  /** The marker's second line for a rival you have beaten: which rematch is next, and your best time. */
  _rematchLine(m, rec) {
    const r = this.save.data.rivals[m.id] || {},
      t = Math.min(r.wins || 0, REMATCH_TIERS);
    return (r.top ? 'Full pace beaten' : 'Rematch ' + t + ' of ' + REMATCH_TIERS) + ' · best ' + fmtSecs(rec.best || r.best || 0);
  }

  /** The race against a district's rival is over. */
  _rivalDone(site, won, time) {
    const g = this.game,
      m = MEDIA[site.medium],
      sd = this.save.data,
      rec = (sd.rivals[m.id] ||= { wins: 0, runs: 0 });
    rec.runs++;
    if (!won) {
      g.hud.banner(m.rival + ' WINS', 'Rematch any time: their marker is still there', 'bad');
      g.audio.play('fail');
      this.save.commit();
      return;
    }
    const first = !rec.wins,
      tier = Math.min(rec.wins, REMATCH_TIERS),
      faster = !rec.best || time < rec.best;
    rec.wins++;
    if (faster) rec.best = Math.round(time * 10) / 10;
    sd.world.jobs[site.id] = { medal: 3, runs: rec.runs, best: rec.best }; // a beaten rival counts as a gold job
    if (first) {
      sd.plates[m.id] = 1;
      this._pay(500, 400);
      const spec = RIVALS[m.id],
        name = (CREW[sd.suit] || {}).name || 'Courier';
      g.hud.banner(
        'YOU BEAT ' + m.rival,
        spec.won ? spec.won(name, this.mediaOn) : 'Won: the ' + m.tool + (this.mediaOn ? '. The ' + m.plate + ' plate is in the Crew screen' : ''),
        'good',
      );
      if (spec.won) g.letters.titleCard(name, '#FFB547', false, { x: site.x, z: site.z }); // your name in the district's lettering, once the banner is read
      g.audio.play('levelup', 0.8);
      g.misprint.hit(0.8);
    } else if (tier >= REMATCH_TIERS && !rec.top) {
      // the last rematch: the rival at full pace
      rec.top = 1;
      this._pay(450, 350);
      g.hud.banner(m.rival + ' AT FULL PACE: BEATEN', fmtSecs(time) + ' · ' + m.rival + ' takes a bow · +450 tips', 'good');
      g.audio.play('levelup', 0.8);
      g.misprint.hit(0.6);
    } else {
      // each rematch pays a little more, and the next one will be faster
      this._pay(80 + 40 * tier, 60 + 20 * tier);
      g.hud.banner(
        'BEAT ' + m.rival + ' AGAIN',
        fmtSecs(time) + (faster ? ' · best time' : '') + (tier < REMATCH_TIERS ? ' · they will train harder' : ''),
        'good',
      );
      g.audio.play('success');
    }
    g.haptic(30);
    this._milestones();
    this.save.commit();
  }

  _pay(coins, xp) {
    const g = this.game;
    if (coins) {
      this.save.addCoins(coins * g.run.mods.coinMult);
      g.hud.pop('+' + Math.round(coins * g.run.mods.coinMult) + ' TIPS', INK.gold);
    }
    if (xp) g.announceAll(this.save.addXp(xp));
  }

  /** Show what is close, forget what is far. */
  _nearby(x, z, busy) {
    const e = this.game.entities,
      d = this.save.data.world,
      sh = this.shown;
    const sync = (list, map, got, rIn, rOut, make, drop) => {
      for (const it of list) {
        const dist = Math.hypot(it.x - x, it.z - z),
          has = map.has(it.id);
        if (!has && dist < rIn && !got(it)) map.set(it.id, make(it));
        else if (has && (dist > rOut || got(it))) {
          drop(map.get(it.id));
          map.delete(it.id);
        }
      }
    };
    sync(
      this.stations,
      sh.stations,
      (it) => d.stations[it.id],
      250,
      320,
      (it) => ({ ref: it, beacon: e.spawnBeacon(it.x, 0, it.z, 0x7fdca4, 2.6, 22, 4) }),
      (s) => e.removeBeacon(s.beacon),
    );
    sync(
      this.pages,
      sh.pages,
      (it) => !this.mediaOn || d.pages[it.id],
      200,
      260, // the portfolio belongs to the district looks
      (it) => {
        const k = e.spawnPickup(it.kind, it.x, it.y, it.z);
        k.page = it;
        return { ref: it, pickup: k };
      },
      (s) => {
        if (!s.pickup.taken) e.removePickup(s.pickup);
      },
    );
    sync(
      this.jobs,
      sh.jobs,
      () => busy,
      430,
      520,
      (it) => ({
        ref: it,
        beacon: e.spawnBeacon(
          it.x,
          0,
          it.z,
          it.type === 'rival' ? RIVALS[MEDIA[it.medium].id].ring : (d.jobs[it.id] || {}).medal === 3 ? 0xf6ead0 : 0x39c9bd,
          4.6,
          80,
        ),
      }),
      (s) => e.removeBeacon(s.beacon),
    );
    // things worth a blip on the minimap
    this.near.length = 0;
    for (const s of sh.jobs.values()) this.near.push({ x: s.ref.x, z: s.ref.z, kind: 'job' });
    for (const s of sh.stations.values()) this.near.push({ x: s.ref.x, z: s.ref.z, kind: 'station' });
    for (const s of sh.pages.values()) if (Math.hypot(s.ref.x - x, s.ref.z - z) < 110) this.near.push({ x: s.ref.x, z: s.ref.z, kind: 'page' });
  }

  /** Called by the entity layer when any pickup is collected. */
  onPickup(k) {
    if (this.active && k.page) this._found(k.page);
  }

  /** A piece of a district's set has been found. */
  _found(it) {
    const d = this.save.data.world,
      g = this.game,
      set = liveSets().find((s) => s.id === it.set);
    d.pages[it.id] = 1;
    this.shown.pages.delete(it.id);
    const all = this.pages.filter((q) => q.set === it.set),
      have = all.filter((q) => d.pages[q.id]).length;
    this._pay(set.pay[0], set.pay[1]);
    g.hud.toast(set.name + ' · ' + have + ' of ' + all.length, it.title);
    g.audio.play('signal', 0.8, 1.1 + (hashStr(it.set) % 5) * 0.06);
    g.haptic(16);
    // every quarter of a set pays a milestone bonus, as the city's other collections do; the whole set pays most
    const ms = (d.setMs ||= {}),
      step = Math.min(4, Math.floor((have / all.length) * 4 + 1e-9));
    if (step > (ms[it.set] || 0)) {
      ms[it.set] = step;
      if (step < 4) {
        const tips = 50 * step,
          xp = 40 * step;
        this._pay(tips, xp);
        g.hud.toast(QUARTERS[step - 1] + ' of the ' + set.name.toLowerCase(), have + ' of ' + all.length + ' · +' + tips + ' tips');
        g.audio.play('levelup', 0.4);
      }
    }
    if (have === all.length) {
      const m = MEDIA[set.mi],
        main = mainSet(m) === it.set,
        tips = main ? 600 : 400,
        xp = main ? 450 : 300;
      this._pay(tips, xp);
      // a main set assembles into its district's object, readable in the Album, and wins the district's variant cover
      if (main)
        g.hud.banner(
          set.phrase || OBJECTS[m.id].toUpperCase() + ' IS COMPLETE',
          'Read it in the Album. The ' + set.mediumName + ' cover is yours · +' + tips + ' tips',
          'good',
        );
      else g.hud.banner(set.name.toUpperCase() + ' COMPLETE', 'Every one found · +' + tips + ' tips', 'good');
      g.audio.play('levelup', 0.6);
      g.misprint.hit(0.5);
    }
    this.save.commit();
  }

  /** Covers come from a district's main set; a cover a save had already won from a side set, before that rule, is kept. */
  _syncSets() {
    const d = this.save.data.world;
    if (d.coverKeep) return;
    d.coverKeep = {};
    for (const s of this.portfolio().sets) if (s.all.length && s.have === s.all.length) d.coverKeep[MEDIA[s.mi].id] = 1;
  }

  /**
   * The district looks (Settings, Districts) carry their own layer of extras: the portfolio pieces, the variant
   * covers, the plates and the bosses' disguises.  With the all-comic look, which is the default, none of it is
   * placed or counted, and nothing earned is lost: it is all there again when the looks are turned back on.
   */
  get mediaOn() {
    return this.save.data.settings.media !== false;
  }
  /**
   * How much of each live set has been found (with whether it is its district's main set, and how many of its
   * quarter milestones are paid), and which media's variant covers are unlocked.
   */
  portfolio() {
    const d = this.save.data.world,
      ms = d.setMs || {},
      keep = d.coverKeep || {},
      sets = liveSets().map((s) => {
        const all = this.pages.filter((q) => q.set === s.id).sort((a, b) => a.n - b.n);
        return { ...s, all, have: all.filter((q) => d.pages[q.id]).length, main: mainSet(MEDIA[s.mi]) === s.id, ms: ms[s.id] || 0 };
      });
    const whole = (s) => s.all.length && s.have === s.all.length;
    const covers = new Set(MEDIA.filter((m, mi) => keep[m.id] || sets.some((s) => s.mi === mi && s.main && whole(s))).map((m) => m.id));
    return { sets, covers };
  }

  // ------------------------------------------------------------------ jobs
  _startJob(site) {
    const g = this.game;
    if (!g.run.startJob(site)) {
      g.hud.toast('Not right now', 'That job is not available at the moment');
      return;
    }
    for (const s of this.shown.jobs.values()) g.entities.removeBeacon(s.beacon);
    this.shown.jobs.clear();
  }

  /** The run reports how a job went. medal: 0 failed, 1..3 bronze..gold. */
  jobDone(site, medal, label, time = 0) {
    const g = this.game,
      d = this.save.data.world,
      info = JOB_INFO[site.type],
      call = g.run.lastJob;
    this.t = 0;
    this.jobLock = site;
    if (site.type === 'rival') return this._rivalDone(site, medal > 0, time);
    const rec = d.jobs[site.id] || { medal: 0, runs: 0 };
    if (call && call.par) rec.par = { gold: Math.round(call.par.gold), silver: Math.round(call.par.silver) }; // remembered so the marker can show the targets next time
    if (!medal) {
      d.jobs[site.id] = rec.runs || rec.par ? rec : d.jobs[site.id];
      g.hud.banner((label || 'JOB FAILED').toUpperCase(), info.name + ' · the marker is still there', 'bad');
      g.audio.play('fail');
      this.save.commit();
      return;
    }
    const better = medal > rec.medal,
      faster = !rec.best || time < rec.best;
    // a better medal pays the difference; a replay pays a little, and less again once the job is gold
    const k = site.type === 'broadway' ? 6 : levelPay(site.level); // the Broadway Line is twenty-odd jobs long
    const pay = Math.round((better ? MEDAL_PAY[medal] - MEDAL_PAY[rec.medal] + 30 : rec.medal >= 3 ? 15 : 30) * k);
    const xp = Math.round((better ? 40 + medal * 30 : rec.medal >= 3 ? 12 : 25) * k);
    rec.medal = Math.max(rec.medal, medal);
    rec.runs++;
    if (faster) rec.best = Math.round(time * 10) / 10;
    if (faster && call && call.splits) rec.splits = call.splits; // the Broadway Line's time in each district
    if (faster && call && call.ghostData) (d.courses ||= {})[site.id] = { ghost: call.ghostData, t: rec.best }; // a course's best run, to race next time
    d.jobs[site.id] = rec;
    this._pay(pay, xp);
    const sub = info.name + ' · ' + fmtSecs(time) + (faster && rec.runs > 1 ? ' · best time' : '');
    g.hud.banner(MEDALS[medal].toUpperCase() + (better && rec.runs > 1 ? ' · NEW MEDAL' : ''), sub, 'good');
    g.audio.play('success');
    g.haptic(30);
    if (medal === 3) g.misprint.hit(0.5);
    this._milestones();
    this.save.commit();
  }

  /** HUD waypoint while roaming: whatever the player pinned on the map, until they get there. */
  roamWaypoint() {
    if (!this.waypoint) return null;
    const p = this.game.player.pos;
    if (Math.hypot(this.waypoint.x - p.x, this.waypoint.z - p.z) < 18) {
      this.waypoint = null;
      return null;
    }
    return { x: this.waypoint.x, y: this.waypoint.y, z: this.waypoint.z, color: INK.paper };
  }

  // ------------------------------------------------------------------ cab surfing
  _surf(dt) {
    const g = this.game,
      p = g.player,
      cars = g.traffic.cars;
    if (p.platform) {
      const c = p.platform.car;
      if (!c) return; // standing on a tower top, not a cab
      if (p.mode !== 'ground' || !cars.includes(c)) {
        p.platform = null;
        return;
      }
      p.platform.dx = c.x - p.platform.x;
      p.platform.dz = c.z - p.platform.z;
      p.platform.x = c.x;
      p.platform.z = c.z;
      if (dt > 0) {
        p.platform.vx = p.platform.dx / dt;
        p.platform.vz = p.platform.dz / dt;
      }
      this.surfT = (this.surfT || 0) + dt;
      if (this.surfT > 1.5) {
        this.surfT = 0;
        g.run.addFlow(3);
        g.run.addScore(25, null);
      }
      // the driver is not pleased
      if ((this.honkT -= dt) <= 0) {
        this.honkT = 3 + Math.random() * 4;
        g.audio.honk(0.1);
        g.letters.sfx('honk', p.pos, 0.8);
      }
      return;
    }
    if (p.mode !== 'air' || p.vel.y > 0 || p.pos.y > 6.5 || p.pos.y < 1.4) return;
    for (const c of cars) {
      if (Math.abs(c.x - p.pos.x) > 1.7 || Math.abs(c.z - p.pos.z) > 1.7) continue;
      const top = CAR_TOP[c.type] || 1.5,
        fy = p.pos.y - p.radius;
      if (fy < top - 0.1 || fy > top + 1.9) continue;
      p.land(top + p.radius, true);
      p.platform = { car: c, x: c.x, z: c.z, dx: 0, dz: 0, top, r: c.bus ? 4.5 : 2.3 };
      g.hud.pop(c.bus ? 'BUS SURF' : 'CAB SURF', INK.gold);
      g.audio.play('land', 0.6);
      g.audio.honk(0.12);
      g.letters.sfx('honk', p.pos);
      this.honkT = 2.5 + Math.random() * 2;
      break;
    }
  }
}
