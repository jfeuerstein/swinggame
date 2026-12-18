// The Broadway Line: the signature job.  A parcel from the Battery to Inwood, up Broadway, in one continuous run
// through all six districts and so all six media: the whole idea of the city in a single clip.
// The route is traced at load from the real street centrelines named Broadway (assets/data/streets.json): their
// points are binned by latitude, and each bin's median is one point of the line, so the dual carriageways of upper
// Broadway collapse onto their median and the route runs strictly north.  Gold beacons stand along it; pass close to
// each (at any height) to keep the parcel moving.  There is no clock: medals go by the time the whole run took, and
// each district's leg is timed as a split.
import { Call, CALLS, samplePath } from './calls.js';
import { MEDIA } from '../world/media.js';

const BIN = 0.0018; // latitude per route point (about 200 m)
const GATE_STEP = 420; // metres between beacons
const GATE_R = 48; // pass within this (horizontally) to clear a beacon
export const BROADWAY_SPEED = { gold: 20.5, silver: 15.5 }; // the average speeds (m/s) the medals ask for

/**
 * The route up Broadway, south to north, as { pts: [{x, z}], length }, or null if the streets have no Broadway.
 * `unproject(x, z)` gives { lat, lon } (src/world/world.js).
 */
export function broadwayRoute(streets, unproject) {
  const bins = new Map();
  for (const s of streets.segs) {
    if (s.name !== 'Broadway' || s.type !== 1) continue;
    for (let i = 0; i < s.pts.length; i += 2) {
      const x = s.pts[i],
        z = s.pts[i + 1],
        k = Math.floor(unproject(x, z).lat / BIN);
      let b = bins.get(k);
      if (!b) bins.set(k, (b = { xs: [], zs: [] }));
      b.xs.push(x);
      b.zs.push(z);
    }
  }
  if (bins.size < 8) return null;
  const med = (a) => {
    const v = [...a].sort((p, q) => p - q);
    return v[v.length >> 1];
  };
  const pts = [...bins.keys()].sort((a, b) => a - b).map((k) => ({ x: med(bins.get(k).xs), z: med(bins.get(k).zs) }));
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  return { pts, length };
}

/**
 * The beacons along a route, with the medium each stands in and the leg (a run of one medium) it belongs to.
 * `ok(x, z)` keeps beacons off quiet ground: Broadway runs past Trinity's churchyard and through Trinity's
 * cemetery uptown, and no beacon stands in either.
 */
export function broadwayGates(route, mediumAt, ok = () => true) {
  const gates = samplePath(route, GATE_STEP)
      .slice(1)
      .filter((q) => ok(q.x, q.z)),
    end = route.pts[route.pts.length - 1];
  if (!gates.length || Math.hypot(gates[gates.length - 1].x - end.x, gates[gates.length - 1].z - end.z) > 60) gates.push({ x: end.x, z: end.z });
  // each gate's medium, smoothed: a gate takes the medium most of its neighbours share, so a corner clipped
  // across a border does not count as a leg of its own
  const raw = gates.map((q) => mediumAt(q.x, q.z));
  const mi = raw.map((m, i) => {
    const n = new Map();
    for (let k = Math.max(0, i - 2); k <= Math.min(raw.length - 1, i + 2); k++) n.set(raw[k], (n.get(raw[k]) || 0) + 1);
    let best = m,
      bn = 0;
    for (const [v, c] of n)
      if (c > bn || (c === bn && v === m)) {
        best = v;
        bn = c;
      }
    return best;
  });
  // legs: runs of one medium; a medium met again later (a district the avenue re-enters) continues the same leg
  const legs = [];
  for (let i = 0; i < gates.length; i++) {
    const last = legs[legs.length - 1];
    if (last && (last.mi === mi[i] || legs.some((l, j) => j < legs.length - 1 && l.mi === mi[i]))) {
      last.to = i;
      continue;
    }
    legs.push({ mi: mi[i], from: i, to: i });
  }
  gates.forEach((g, i) => {
    g.leg = legs.findIndex((l) => i >= l.from && i <= l.to);
  });
  return { gates, legs };
}

export class BroadwayCall extends Call {
  constructor() {
    super();
    this.type = 'broadway';
    this.title = 'The Broadway Line';
    this.brief = 'A parcel from the Battery to Inwood, up Broadway through all six districts.';
  }
  prepare(run, site) {
    this.route = run.game.open && run.game.open.broadway;
    if (!this.route) return false;
    this.start = { x: site.x, y: 0, z: site.z };
    return true;
  }
  begin(run) {
    const media = run.game.world.media;
    Object.assign(
      this,
      broadwayGates(
        this.route,
        (x, z) => media.mediumAt(x, z),
        (x, z) => !media.isQuiet(x, z, 15),
      ),
    );
    this.i = 0;
    this.leg = 0;
    this.legT = 0;
    this.splits = [];
    this.beacons = [];
    this.par = { gold: this.route.length / BROADWAY_SPEED.gold, silver: this.route.length / BROADWAY_SPEED.silver };
    this._show(run);
    run.toast('A parcel for Inwood', 'Up Broadway: pass close to each gold beacon, at any height');
  }
  /** The next beacon, and a smaller one after it so the line ahead reads. */
  _show(run) {
    for (const b of this.beacons) run.ents.removeBeacon(b);
    this.beacons = [];
    const a = this.gates[this.i],
      b = this.gates[this.i + 1];
    if (a) this.beacons.push(run.ents.spawnBeacon(a.x, 0, a.z, this.i === this.gates.length - 1 ? 0x7fdca4 : 0xffb547, 9, 160));
    if (b) this.beacons.push(run.ents.spawnBeacon(b.x, 0, b.z, 0xf6ead0, 5, 90));
  }
  update(run, dt) {
    this.tick(run, dt);
    this.legT += dt;
    const p = run.player.pos;
    // a beacon counts once you pass close to it; cutting a corner past it to one of the next two counts as well
    let hit = -1;
    for (let k = Math.min(this.gates.length - 1, this.i + 2); k >= this.i; k--) {
      const q = this.gates[k];
      if (Math.hypot(q.x - p.x, q.z - p.z) < GATE_R) {
        hit = k;
        break;
      }
    }
    if (hit >= 0) {
      this.i = hit + 1;
      run.addScore(60, null);
      run.addFlow(3);
      run.game.audio.play('ring', 0.8, 1 + Math.min(0.5, this.i * 0.01));
      if (this.i >= this.gates.length) {
        this._split(run);
        return run.finishCall(true, 3000, 'Delivered to Inwood');
      }
      if (this.gates[this.i].leg !== this.leg) this._split(run);
      this._show(run);
    }
    const q = this.gates[this.i];
    this.target = { x: q.x, y: Math.max(12, run.game.world.city.maxHeightNear(q.x, q.z, 40) * 0.6), z: q.z };
  }
  /** A leg is done: its time is a split, and the next district's leg starts. */
  _split(run) {
    const m = MEDIA[this.legs[this.leg].mi];
    this.splits.push(Math.round(this.legT * 10) / 10);
    this.leg++;
    this.legT = 0;
    const next = this.legs[this.leg];
    if (next)
      run.toast(
        'Leg ' + (this.leg + 1) + ' of ' + this.legs.length + ' · ' + MEDIA[next.mi].name,
        (m ? m.name : 'Last leg') + ' in ' + fmt(this.splits[this.splits.length - 1]),
      );
  }
  cleanup(run) {
    super.cleanup(run);
    this.beacons = [];
  }
  progress() {
    const g = this.gates[this.i],
      left = g ? ((this.gates.length - this.i) * GATE_STEP) / 1000 : 0,
      leg = this.legs[this.leg];
    return (leg ? MEDIA[leg.mi].name + ' · ' : '') + left.toFixed(1) + ' km to Inwood';
  }
}
CALLS.broadway = BroadwayCall;
const fmt = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
