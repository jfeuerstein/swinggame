// The drone an order is raced against.  It waits a little way down the street from the pickup (GRID), and is off when the
// courier takes the package, in front of them.  It flies the way a courier does, down the real streets and round the
// real corners at about the courier's own height, so the race is run side by side in the same canyon rather than on two
// different maps.  First to the door is paid.  (A district's flagship flies the stops of a showdown the same way:
// src/game/showdown.js.)
//
// What decides the race is a clock, not a place: the order gives the drone so many seconds to the door (src/game/
// dispatch.js _pace), and they run down as it flies.  How far the courier is ahead of that clock, in seconds, is the
// race (`margin`), and it is what everything on screen says.  Where the drone is follows from it.  Through the middle of
// a race it flies in the courier's own air, down whatever open way they are taking, in front of them by a distance that
// is the margin made visible (`spot`): behind on the clock it is up ahead, level it is a swing in front, and a
// courier two seconds to the good has gone past it.  What is seen, what the sign says and what is paid at the door are one
// number.  One that is well clear stops keeping company and flies its own way there (GONE).
//
// The clock itself runs as clocks do: a drone never dawdles in front, nor finds anything more on the quiet when it is
// behind.  What keeps a race a race is out where it can be seen: one in front leaves a wake to be drawn along by
// (src/game/wake.js), and one that is behind comes for the courier, who can get out of its way (src/game/lunge.js).
import { clamp, angDiff } from '../core/util.js';

const CRUISE = 30, // metres up, in the canyon, before it settles to the courier's height
  LANE = 4, // metres off the centre line it keeps, so it is beside the courier and not inside them
  TURN = 28, // metres a corner is worth when the way is chosen: one avenue and one street rather than a staircase
  GRID = 38, // metres down the way it waits, for the courier to take the order
  AIR = 26, // metres of open air it wants in front of the courier, to fly in,
  LEVEL = 4, // how far in front of them it is when the race is level: at their shoulder, where they can see it,
  CLOSE = 6, // how much further for every second it is winning by (or nearer, and then behind, for every one it is losing by),
  OVER = 1.2, // seconds: behind by this much it is just past their shoulder, and
  HANG = 0.8, // it hangs on there, in the frame, dropping only so much for every second more,
  CLEAR = 8, // until they are this far clear of it (which is a clear win: src/game/dispatch.js HEAT).  Then it is beaten for now and falls away down the street for real,
  DROP = 15, // so far for every second, out of sight: when it is seen again it is because it is catching up
  BESIDE = 0.65, // how much of its lane it keeps to from there on, out to one side: not over their head, and not in the way of them
  BLIND = -13, // metres behind a courier that their camera does not see,
  SHOULDER = 2.8, // how much higher it goes by than it flies: a tall frame has room over the courier's head and none beside them
  GONE = 8, // seconds clear at which it is off on its own
  BRAKE = 5.5, // seconds from the door at which it goes in to land, whatever the courier is doing
  APART = 34, // metres from the courier's line before it looks for a way back to it,
  LOOK = 0.6, // how often it does (seconds),
  FAST = 58, // and the most it will do to get there (m/s)
  HELD = 16, // how fast it goes with a boost coming at it
  ABOVE = [30, 0.4, 24], // a flagship that has got away from them climbs, over the roofs and into the sky, where it can be seen to be winning: past this far (m), this much a metre, and no more than this
  HURRY = 40; // when it has to do this much to be on time, it stops keeping anybody company
// The lunge, as it is flown: metres in front of the courier and to the side of them it winds up at, how long it takes to
// be through (seconds), and how much further out it goes when they were not there to be cut across.
const WIND = { at: 5.5, lane: 3, up: 0.8 },
  LOOM = { at: 13, lane: 8, up: 7 }, // (a flagship needs more room to do it in)
  DART = 0.75,
  WIDE = 2.4;
// What going up is worth: a metre up a wall is a metre on the way, so a door on a roof is so much further away.  Going down
// costs a drone something and gives a courier a little speed.
const UP = 1,
  TALL = 40, // (past this many metres up, a courier is hauled up the face on a line, and it is worth so much of that)
  HAULED = 0.45,
  DOWN = 0.5,
  FALL = 0.15,
  DEEP = 0.4; // (from further up than a door can be reached from, the drop itself takes time)
const HIGH_UP = 48;
const climb = (h) => (Math.min(h, TALL) + Math.max(0, h - TALL) * HAULED) * UP;
/** How far it is from one place to another for somebody who has to get up there, in metres. */
export const asFlown = (a, b) => Math.hypot(b.x - a.x, b.z - a.z) + (b.y > a.y ? climb(b.y - a.y) : (a.y - b.y) * DOWN);

const WAYS = [0, 0.18, -0.18, 0.36, -0.36, 0.6, -0.6, 0.9, -0.9], // the ways it looks for open air, off the courier's own
  _hit = {};
const lerp = (a, b, k) => a + (b - a) * k;
/** Metres in front of the courier (less than nothing: behind) that a margin of `m` seconds puts a drone at. */
const spot = (m, level) => (m < OVER ? level - CLOSE * m : level - CLOSE * OVER - HANG * (Math.min(m, CLEAR) - OVER) - DROP * Math.max(0, m - CLEAR));
/** The same for a flagship: it is too big to lose, and stays about them whatever the number says. */
const loom = (m, level) => (m < 3 ? level - 4.5 * m : Math.max(-29, level - 13.5 - 1.2 * (m - 3)));
const smooth = (k) => ((k = clamp(k, 0, 1)), k * k * (3 - 2 * k));

/** The part of a segment from the point on it nearest (x, z) to one of its ends (0 or 1), as [x, z] points. */
function partTo(seg, x, z, end) {
  const p = seg.pts,
    n = p.length / 2;
  let bi = 0,
    bd = 1e9,
    bx = p[0],
    bz = p[1];
  for (let i = 0; i + 1 < n; i++) {
    const ax = p[i * 2],
      az = p[i * 2 + 1],
      ex = p[i * 2 + 2] - ax,
      ez = p[i * 2 + 3] - az,
      t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1),
      qx = ax + ex * t,
      qz = az + ez * t,
      d = (x - qx) ** 2 + (z - qz) ** 2;
    if (d < bd) (bd = d), (bi = i), (bx = qx), (bz = qz);
  }
  const out = [[bx, bz]];
  if (end) for (let i = bi + 1; i < n; i++) out.push([p[i * 2], p[i * 2 + 1]]);
  else for (let i = bi; i >= 0; i--) out.push([p[i * 2], p[i * 2 + 1]]);
  return out;
}
const lengthOf = (pts) => {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
};

/** The way from a to b along the streets, with as few corners as it can: [x, z] points, or null when there is none. */
export function streetRoute(streets, a, b) {
  const A = streets.nearest(a.x, a.z, 160),
    B = streets.nearest(b.x, b.z, 160);
  if (!A || !B) return null;
  if (A.seg === B.seg)
    return [
      [A.x, A.z],
      [B.x, B.z],
    ];
  const ends = [0, 1].map((e) => partTo(B.seg, b.x, b.z, e)), // from the door back out to each end of its block
    best = new Map(), // node and the way it was reached -> its cost
    open = [];
  let done = null;
  const at = (seg, end) => (end ? [seg.pts[seg.pts.length - 2], seg.pts[seg.pts.length - 1]] : [seg.pts[0], seg.pts[1]]);
  const push = (g, seg, end, prev, pts) => {
    const [x, z] = at(seg, end),
      q = pts[pts.length - 2] || pts[0],
      dir = Math.round(Math.atan2(z - q[1], x - q[0]) / (Math.PI / 6)),
      k = streets._nk(x, z) + '|' + dir;
    if (best.has(k) && best.get(k) <= g) return;
    best.set(k, g);
    open.push({ f: g + Math.hypot(B.x - x, B.z - z), g, x, z, seg, prev, pts, dir });
  };
  // the first street taken is the one that points most nearly at the door, as anybody's would be
  const D = Math.hypot(B.x - A.x, B.z - A.z) || 1;
  for (const e of [0, 1]) {
    const pts = partTo(A.seg, a.x, a.z, e),
      [x, z] = pts[pts.length - 1],
      l = Math.hypot(x - A.x, z - A.z),
      to = l > 1 ? ((x - A.x) * (B.x - A.x) + (z - A.z) * (B.z - A.z)) / (l * D) : 0;
    push(lengthOf(pts) + 80 * (1 - to), A.seg, e, null, pts);
  }
  for (let guard = 0; open.length && guard < 2600; guard++) {
    let i = 0;
    for (let j = 1; j < open.length; j++) if (open[j].f < open[i].f) i = j;
    const n = open[i];
    open[i] = open[open.length - 1];
    open.pop();
    if (done && n.f >= done.g) break;
    for (const c of streets.nodeAt(n.x, n.z)) {
      const s = c.seg;
      if (s === n.seg || s.type !== 1 || s.atGrade === false) continue;
      if (s === B.seg) {
        const pts = ends[c.end].slice().reverse(),
          g = n.g + lengthOf(pts);
        if (!done || g < done.g) done = { g, prev: n, pts };
        continue;
      }
      const p = s.pts,
        pts = [];
      if (c.end) for (let k = p.length - 2; k >= 0; k -= 2) pts.push([p[k], p[k + 1]]);
      else for (let k = 0; k < p.length; k += 2) pts.push([p[k], p[k + 1]]);
      const dir = Math.round(Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]) / (Math.PI / 6)),
        bend = Math.abs(((dir - n.dir + 18) % 12) - 6);
      push(n.g + s.len + (bend >= 2 ? TURN : 0), s, 1 - c.end, n, pts);
    }
  }
  if (!done) return null;
  const legs = [];
  for (let n = done; n; n = n.prev) legs.unshift(n.pts);
  const out = [];
  for (const l of legs) for (const q of l) if (!out.length || Math.hypot(out[out.length - 1][0] - q[0], out[out.length - 1][1] - q[1]) > 1) out.push(q);
  return out;
}

/** Corners cut twice over, so a drone banks round them. */
function rounded(pts) {
  for (let n = 0; n < 2; n++) {
    const out = [pts[0]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i],
        [bx, bz] = pts[i + 1],
        k = Math.min(0.25, 14 / Math.max(1, Math.hypot(bx - ax, bz - az)));
      if (i) out.push([lerp(ax, bx, k), lerp(az, bz, k)]);
      if (i + 2 < pts.length) out.push([lerp(bx, ax, k), lerp(bz, az, k)]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
}

/** Metres along to each point of a path: { pts, at, len }. */
function measured(pts) {
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z));
  return { pts, at, len: at[at.length - 1] };
}

/**
 * The way to a door: { pts: [{x, y, z, k}], at: [metres along], len }.  `k` (0..1) is how much of it is out in the
 * canyon, where the drone may settle to the courier's height.  `a`: a pickup to climb off, or (`flying`) a place in the
 * canyon it is already at.  `via`: somewhere to go by, straight there over the roofs when they are low enough (`off`:
 * how far above the path it is flying).  Null when a drone already flying has no street to follow.
 */
export function racePath(world, a, b, flying = false, via = null, off = 0) {
  const { city, streets } = world,
    crow = Math.hypot(b.x - a.x, b.z - a.z);
  let flat = null,
    cut = null; // the way across to `via`
  if (via) {
    const two = streetRoute(streets, via, b),
      m = Math.ceil(Math.hypot(via.x - a.x, via.z - a.z) / 14);
    cut = [];
    for (let i = 1; i < m && cut; i++) {
      const x = lerp(a.x, via.x, i / m),
        z = lerp(a.z, via.z, i / m),
        top = city.maxHeightNear(x, z, 9);
      if (top > a.y + off + 45) cut = null;
      else cut.push({ x, y: Math.max(lerp(a.y, CRUISE, i / m), top + 7 - off), z, k: 1 });
    }
    const one = !cut && two && streetRoute(streets, a, via);
    flat = cut ? two : one && [...one, ...two.slice(1)];
  } else {
    flat = streetRoute(streets, a, b);
    if (flat && lengthOf(flat) > crow * 1.75 + 120) flat = null;
  }
  if (flying && !flat) return null;
  // over a roof on the way in or out, clear of whatever stands between it and the street
  const over = (p, q, y) => Math.max(y, city.maxHeightNear((p.x + q[0]) / 2, (p.z + q[1]) / 2, Math.hypot(p.x - q[0], p.z - q[1]) / 2 + 2) + 4);
  if (flat) {
    const mid = rounded(flat),
      L = Math.max(1, lengthOf(mid)),
      ya = cut ? CRUISE : flying ? a.y : over(a, mid[0], a.y + 7),
      yb = over(b, mid[mid.length - 1], b.y + 5),
      ra = flying ? 30 : Math.min(L * 0.4, Math.max(45, Math.abs(ya - CRUISE))),
      rb = Math.min(L * 0.4, Math.max(45, Math.abs(yb - CRUISE)));
    const pts = flying
      ? [{ x: a.x, y: a.y, z: a.z, k: 1 }, ...(cut || [])]
      : [
          { x: a.x, y: a.y + 7, z: a.z, k: 0 },
          { x: a.x, y: ya, z: a.z, k: 0 },
        ];
    let s = 0;
    for (let i = 0; i < mid.length; i++) {
      const from = mid[i - 1] || mid[0],
        d = Math.hypot(mid[i][0] - from[0], mid[i][1] - from[1]),
        n = Math.max(1, Math.ceil(d / 12));
      for (let j = i ? 1 : n; j <= n; j++) {
        const at = s + (d * j) / n,
          up = smooth(at / ra),
          dn = smooth((L - at) / rb);
        pts.push({
          x: lerp(from[0], mid[i][0], j / n),
          y: at < L - rb ? lerp(ya, CRUISE, up) : lerp(yb, CRUISE, dn),
          z: lerp(from[1], mid[i][1], j / n),
          k: Math.min(flying ? 1 : up, dn),
        });
      }
      s += d;
    }
    pts.push({ x: b.x, y: yb, z: b.z, k: 0 }, { x: b.x, y: b.y + 3, z: b.z, k: 0 });
    return measured(pts);
  }
  return straight(city, a, b);
}

/** No street to follow (across the park): straight over whatever is in the way. */
function straight(city, a, b) {
  const crow = Math.hypot(b.x - a.x, b.z - a.z),
    n = Math.max(2, Math.ceil(crow / 20)),
    pts = [{ x: a.x, y: a.y, z: a.z, k: 0 }];
  let top = CRUISE;
  for (let i = 0; i <= n; i++) top = Math.max(top, city.maxHeightNear(lerp(a.x, b.x, i / n), lerp(a.z, b.z, i / n), 10) + 10);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    pts.push({ x: lerp(a.x, b.x, u), y: Math.max(top * Math.min(1, smooth(u * 4), smooth((1 - u) * 4)), lerp(a.y, b.y, u) + 7), z: lerp(a.z, b.z, u), k: 0 });
  }
  pts.push({ x: b.x, y: b.y + 3, z: b.z, k: 0 });
  return measured(pts);
}

/**
 * One drone on one order.  `time`: how many seconds the run should take it, left to itself.  `from`: where it is already
 * flying, for one that does not start from a hover (`grid` 0); `lane`, `over`, `level`: metres off the middle of the
 * street it keeps, above the courier it flies and in front of them it is when the race is level.  `wide`: how much
 * higher it goes to get past them, for one too big to do it at their shoulder.  `wall`: how many of its seconds are for
 * what stands in front of the door (src/game/approach.js).  `theirs`: how far the courier has to go, when that is not the
 * same as it has (a showdown, where each sets off from where the last stop left them).
 */
export class Racer {
  constructor(world, pick, drop, time, { from = null, grid = GRID, lane = LANE, over = 2.5, level = LEVEL, wide = 0, wall = 0, theirs = 0 } = {}) {
    this.world = world;
    this.lane = lane;
    this.over = over;
    this.level = level;
    this.wide = wide;
    this.spot = wide ? loom : spot;
    this.lost = false; // it has been left behind, out of sight, and
    this.back = false; // is catching up again (for one frame: src/game/dispatch.js says so)
    this.path = (from && world.city.heightAt(from.x, from.z) < 3 && racePath(world, from, drop, true)) || racePath(world, pick, drop);
    this.drop = drop;
    this.crow = asFlown(pick, drop);
    this.theirs = theirs || this.crow;
    this.wall = this.round = wall; // (and `round`: what of that the courier still has in front of them, as they come in)
    this.retime(time);
    this.load = 1; // what a second race at the same time holds it up by
    this.via = null; // the drone of the race that is finished first, when there are two
    this.mine = 0;
    this.phase = 'hover'; // hover (at the pickup) -> start -> race -> leave
    this.wait = 0; // seconds until it sets off, once the order is taken
    this.s = Math.min(this.path.len * 0.25, this.path.at[1] + grid); // metres along the path, and the point on it that comes next
    this.i = 1;
    this.t = 0;
    this.held = 0; // seconds it is holding its line for (a boost is coming for it)
    this.cut = 0; // how far it is into winding up to cut across the courier (0: it is not),
    this.dartT = 0; // seconds it is still going through for,
    this.dartW = 1; // how wide,
    this.wobble = 0; // and shaking itself level again
    this.lookT = 0.5; // seconds until it looks at where the courier has got to
    this.off = 0; // how far off its path's height it has settled, to be level with the courier
    this.down = 0; // knocked: seconds before it is flying again, of
    this.downT = 1;
    this.hit = false;
    this.pos = { x: 0, y: 0, z: 0 };
    this.v = 0; // m/s, and what the courier is making toward the door
    this.near = 20;
    this.margin = 0; // seconds the courier is ahead by (less than nothing: behind)
    this.place = 0; // who was in front when it was last clear: 1 the courier, -1 the drone
    this.free = false; // flying in the courier's air, and not along a path of its own:
    this.vx = this.vy = this.vz = 0; // how it is moving,
    this.way = 0; // which way is open in front of the courier (an angle),
    this.room = GRID; // how far,
    this.scanT = 0;
    this.lostT = 0; // and how long it has been cut off from them
    this.e = null;
    this._put(1, null);
    if (from) Object.assign(this.pos, { x: from.x, y: from.y, z: from.z });
  }
  /** How long the run should take it. */
  retime(time) {
    this.time = this.left = Math.max(4, time); // `left`: the seconds it still needs, with nothing holding it up
    this.par = this.theirs / Math.max(3, this.time - this.wall); // the courier is taken to be as good, over the same ground
  }
  get racing() {
    return this.phase === 'race' || this.phase === 'start';
  }
  /** Seconds until it is at the door, as it is going now. */
  get eta() {
    return this.down + this.wait + this.left / this.load;
  }
  /** Metres it still has to go to the door, as the crow flies. */
  get away() {
    return Math.hypot(this.drop.x - this.pos.x, this.drop.z - this.pos.z);
  }
  /** Off with the courier, or `after` seconds behind them. */
  go(after) {
    this.phase = 'start';
    this.wait = Math.max(0, after);
  }
  /** The lunge is over: `way` 1, across in front of the courier; -1, they were not there, and it goes wide; 0, it never came. */
  dart(way) {
    if (!way) return;
    this.lane = -this.lane; // (it comes out on the other side of them, and stays there)
    this.dartT = DART;
    this.dartW = way < 0 ? WIDE : 1;
    this.wobble = way < 0 ? 1.1 : 0;
  }
  /** A boost is coming for it: it holds its line for this long, so one aimed at it gets there. */
  brace(secs) {
    this.held = secs;
  }
  /** Hit: it is knocked on down the street (`by`: how fast, m/s), dropping and spinning for `secs`, and climbs back up. */
  knock(secs, by = null) {
    this.kx = by ? by.x : 0;
    this.kz = by ? by.z : 0;
    this.held = 0;
    this.hit = true;
    this.down = this.downT = secs;
    this.y0 = this.pos.y;
  }

  /**
   * The courier has gone another way: a new way to the door that goes by where they are heading, if there is one it can
   * fly in the time it has.  (`vx`, `vz`: their velocity.)
   */
  _follow(p, vx, vz) {
    const D = this.drop,
      sp = Math.hypot(vx, vz),
      here = this.pos,
      mine = Math.hypot(D.x - p.x, D.z - p.z);
    if (sp < 8 || mine < 110 || this.away < 110) return;
    const ux = vx / sp,
      uz = vz / sp,
      cross = Math.abs((here.x - p.x) * uz - (here.z - p.z) * ux);
    if (cross < APART) return; // it is on the courier's line, ahead or behind
    // a place on the courier's street, in front of them and of itself
    const d = clamp(mine - this.away, 0, 120) + 45,
      q = this.world.streets.nearest(p.x + ux * d, p.z + uz * d, 60);
    if (!q || Math.hypot(D.x - q.x, D.z - q.z) > Math.min(this.away + 15, mine)) return; // that would be going backwards
    const path = racePath(this.world, { x: here.x, y: here.y - this.off, z: here.z }, D, true, { x: q.x, z: q.z }, this.off);
    if (!path || path.len / this.left > FAST) return;
    this.path = path;
    this.s = 0;
    this.i = 1;
  }

  /** What a knock leaves it with, for a second or so, for as far as there is air in front of it. */
  _tumble(dt) {
    if (!this.kx && !this.kz) return;
    const q = this.pos,
      x = q.x + this.kx * dt,
      z = q.z + this.kz * dt;
    if (this.world.city.heightAt(x + Math.sign(this.kx), z + Math.sign(this.kz)) > q.y - 1) return void (this.kx = this.kz = 0);
    q.x = x;
    q.z = z;
    const k = Math.exp(-0.7 * dt);
    this.kx *= k;
    this.kz *= k;
  }

  /** Moves it on by dt.  `p`, `v`, `f`: the courier's place, velocity and facing.  True when it reaches the door. */
  update(dt, p, v, f) {
    this.t += dt;
    this.wobble = Math.max(0, this.wobble - dt);
    if (this.phase === 'leave') return false;
    if (this.down > 0) {
      this.down = Math.max(0, this.down - dt);
      const t = this.downT - this.down;
      this.pos.y = this.y0 + Math.max(-7, 9 * t - 7 * t * t) * Math.min(1, this.down / 0.6); // (up, over and down, and then it finds itself again)
      this._tumble(dt);
      this.gauge(p);
      return false;
    }
    if (this.phase === 'start' && (this.wait -= dt) <= 0) {
      this.wait = 0;
      this.phase = 'race';
    }
    this.held = Math.max(0, this.held - dt);
    if (this.phase === 'race') this._run(dt, p, v, f);
    else if (this.phase === 'start') this.gauge(p);
    if (!this.free) this._put(dt, p);
    return this.left <= 0;
  }

  /** How much of the race is gone, 0 to 1, by whoever is nearer the door. */
  get into() {
    return clamp(1 - Math.min(this.left, this.mine) / this.time, 0, 1);
  }

  /** Seconds the courier needs to its door, by way of any before it. */
  get whole() {
    return this.mine + (this.via ? this.via.whole : 0);
  }
  /**
   * Seconds the courier is ahead by: what the drone still needs, less what the courier would at the drone's own pace.
   * With another race to finish on the way (`via`: that one's drone), it is by that door, and this drone is only held up
   * until it is reached.
   */
  gauge(p) {
    const D = this.drop,
      q = this.via,
      at = q ? q.drop : p,
      up = D.y - at.y,
      way = Math.hypot(D.x - at.x, D.z - at.z) + (up > 0 ? climb(up) : -up * FALL + Math.max(0, -up - HIGH_UP) * DEEP);
    this.mine = way / this.par + this.round; // seconds the courier needs
    const first = q ? q.whole : 0; // (and what the doors before this one take)
    let eta = this.left / this.load;
    if (q && eta > first) eta = first + this.left - first * this.load;
    return (this.margin = this.down + this.wait + eta - this.mine - first);
  }

  /**
   * The lead changing hands, told as the drone is seen to be passed (1) or to go by (-1), with it close enough to see;
   * 0 the rest of the time.
   */
  passed(p) {
    const at = this.margin > 0.8 ? 1 : this.margin < -0.8 ? -1 : 0,
      was = this.place;
    if (this.phase !== 'race' || this.down > 0 || !at || at === was) return 0;
    const near = Math.hypot(this.pos.x - p.x, this.pos.y - p.y, this.pos.z - p.z) < 70;
    if (near && (this.away - Math.hypot(this.drop.x - p.x, this.drop.z - p.z)) * at < 0) return 0; // not yet: it is still on the wrong side of them
    this.place = at;
    return was && near ? at : 0;
  }

  /** The race: the clock, and where that puts it.  `f`: which way the courier faces, for one who is hardly moving. */
  _run(dt, p, v, f) {
    const D = this.drop,
      m = this.gauge(p),
      rate = this.load,
      far = Math.hypot(D.x - p.x, D.z - p.z) || 1,
      crow = this.crow / this.time;
    this.near += ((v ? (v.x * (D.x - p.x) + v.z * (D.z - p.z)) / far : 0) - this.near) * Math.min(1, dt * 1.5); // how fast the courier is closing on the door
    this.left -= rate * dt;
    this.gone = m < -(this.gone ? GONE - 2 : GONE);
    this.back = this.lost && m < CLEAR - 2;
    if (m > CLEAR + 1) this.lost = true;
    else if (this.back) this.lost = false;
    const alone = this.gone || this.left < BRAKE || far < 60;
    if (!alone && v && this._company(dt, p, v, f, m, (D.x - p.x) / far, (D.z - p.z) / far)) return;
    if (this.free) this._ownWay();
    // along its path: to the door by its clock, or to where the courier can see it
    if (!alone && (this.lookT -= dt) <= 0) {
      this.lookT = LOOK;
      if (v) this._follow(p, v.x, v.z);
    }
    const due = ((this.path.len - this.s) / Math.max(dt, this.left)) * rate, // what gets it there on time
      goal = alone ? this.left * crow : Math.max(20, far - this.spot(m, this.level)), // metres from the door it ought to be now
      v0 = (alone ? crow * rate : this.near) + (this.away - goal) * 0.9;
    this.v = this.held > 0 ? HELD : this.left < BRAKE || due > HURRY ? due : clamp(v0, 3, FAST);
    this.s = Math.min(this.path.len, this.s + this.v * dt);
  }

  /**
   * In the courier's air: down the open way in front of them, nearest the way to the door, and in it by the margin.
   * False when it cannot (it is not in sight of them, or they are going the other way).
   */
  _company(dt, p, v, f, m, ux, uz) {
    const city = this.world.city,
      h = f ? Math.atan2(f.z, f.x) : Math.atan2(v.z, v.x), // where they are looking is where it has to be
      to = Math.atan2(uz, ux),
      here = this.pos,
      y = Math.max(7, p.y + this.over);
    if (Math.cos(h - to) < (this.free ? -0.35 : -0.1)) return false;
    const off = Math.hypot(here.x - p.x, here.y - p.y, here.z - p.z) || 1;
    this.scanT -= dt;
    if (!this.free && this.scanT > 0) return false;
    if (this.scanT <= 0) {
      this.scanT = 0.1;
      const seen = off < 120 && !city.raycast(p.x, p.y + 1, p.z, (here.x - p.x) / off, (here.y - p.y - 1) / off, (here.z - p.z) / off, off - 1, _hit, false);
      this.lostT = seen ? 0 : this.lostT + 0.1;
      if (!this.free && !seen) return false;
      if (!this.free) this.way = Math.atan2(here.z - p.z, here.x - p.x);
      // the way: straight on if it is open, and a turn toward the door when there is one
      const need = AIR + 14;
      let best = -1e9,
        way = h,
        room = need;
      for (const a of WAYS) {
        const w = h + a,
          free = city.raycast(p.x, y, p.z, Math.cos(w), 0, Math.sin(w), need, _hit, false) ? _hit.t : need,
          k = Math.min(1, free / AIR) - Math.abs(a) * 1.1 - Math.abs(angDiff(w, to)) * 0.12;
        if (k > best) (best = k), (way = w), (room = free);
      }
      this.goal = way;
      this.room = room;
    }
    if (this.lostT > 1.1 || off > 130) return false;
    if (!this.free) {
      this.free = true;
      this.vx = v.x;
      this.vy = 0;
      this.vz = v.z;
    }
    this.way += angDiff(this.way, this.goal) * Math.min(1, dt * 5);
    // (up a wall the way on is up: it goes up in front of it, out from the wall, where a climber is looking)
    const at = this.spot(m, this.level),
      up1 = !!(f && f.climb),
      by = 1 - clamp(at / 26, 0, 1), // how nearly it is going past them: over their head then, and not beside them;
      past = smooth(-at / 3), // and once they are past it, down at their shoulder again
      dart = this.dartT > 0 && !up1,
      wind = this.cut > 0 && !up1 ? (this.wide ? LOOM : WIND) : null, // (beside them and a little in front, winding up to cut across)
      climb = up1
        ? clamp(at, -4, 26)
        : wind
          ? wind.up
          : (this.wide || SHOULDER) * (this.wide ? smooth(1 - Math.abs(at) / 22) : by) * (1 - 0.8 * past) + this._above(at),
      gap = up1 ? -3.5 : Math.min(wind ? wind.at : dart ? (this.wide ? 26 : 9) * this.dartW : at, Math.max(9, this.room - 5)),
      cx = up1 ? f.x : Math.cos(this.way),
      cz = up1 ? f.z : Math.sin(this.way),
      lane = wind
        ? Math.sign(this.lane) * wind.lane
        : this.lane * (dart ? this.dartW : (1 + 0.35 * Math.sin(this.t * 0.8)) * (1 - 0.7 * by + (BESIDE - 0.3) * past)),
      wall = f && f.wall && !up1, // (along a wall it keeps to the open side of them)
      tx = p.x + cx * gap + (wall ? f.wall.x * 3 : -cz * lane),
      tz = p.z + cz * gap + (wall ? f.wall.z * 3 : cx * lane);
    // it flies there: quick, but with some weight to it
    let gx = v.x + (tx - here.x) * 2.6,
      gz = v.z + (tz - here.z) * 2.6;
    // out of sight behind them, it does what it takes to be back at their shoulder: hurries, and cuts the corner
    const back = (here.x - p.x) * Math.cos(h) + (here.z - p.z) * Math.sin(h) < BLIND,
      g = Math.hypot(gx, gz),
      top = this.held > 0 ? HELD : Math.max(FAST, Math.hypot(v.x, v.z) + (back ? 60 : 24)),
      k = Math.min(1, dt * (this.held > 0 || wind || dart ? 14 : 6));
    this.dartT -= dt;
    if (g > top) (gx *= top / g), (gz *= top / g);
    this.vx += (gx - this.vx) * k;
    this.vz += (gz - this.vz) * k;
    const up = Math.max(24, Math.abs(v.y) + 12); // (it rises and falls with them, or a swing would drop them out from under it)
    this.vy += (clamp(v.y * 0.8 + (y + climb - here.y) * 2.4, -up, up) - this.vy) * k;
    // and never through a wall: along it, or up
    let x = here.x + this.vx * dt,
      z = here.z + this.vz * dt;
    const clear = (a, b) => city.heightAt(a, b) < here.y - 1;
    const ghost = back || !clear(here.x, here.z); // (and comes out of a building it cut through before it minds them again)
    if (!ghost && !clear(x, z)) {
      if (clear(x, here.z)) (z = here.z), (this.vz = 0);
      else if (clear(here.x, z)) (x = here.x), (this.vx = 0);
      else (x = here.x), (z = here.z), (this.vy = 22);
    }
    here.x = x;
    here.z = z;
    here.y = Math.max(ghost ? 3 : city.heightAt(x, z) + 3, here.y + this.vy * dt);
    this.v = Math.hypot(this.vx, this.vz);
    return true;
  }
  /** How much higher a flagship flies for being `far` from the courier (ABOVE). */
  _above(far) {
    return this.wide ? clamp((far - ABOVE[0]) * ABOVE[1], 0, ABOVE[2]) : 0;
  }
  /** Out of the courier's air, and off along a path of its own from where it is. */
  _ownWay() {
    this.free = false;
    const here = { ...this.pos };
    this.path = racePath(this.world, here, this.drop, true) || straight(this.world.city, here, this.drop);
    this.s = 0;
    this.i = 1;
    this.off = 0;
  }

  /** Puts it where it has got to along its way, beside the courier's lane and at about their height. */
  _put(dt, p) {
    const { pts, at } = this.path;
    while (this.i < pts.length - 1 && at[this.i] < this.s) this.i++;
    const a = pts[this.i - 1],
      b = pts[this.i],
      u = clamp((this.s - at[this.i - 1]) / Math.max(0.01, at[this.i] - at[this.i - 1]), 0, 1),
      k = lerp(a.k, b.k, u),
      y = lerp(a.y, b.y, u) + (this.phase === 'hover' ? Math.sin(this.t * 2.1) * 0.6 : 0),
      dx = b.x - a.x,
      dz = b.z - a.z,
      l = Math.hypot(dx, dz) || 1,
      lane = this.lane * k,
      near = p && Math.hypot(this.pos.x - p.x, this.pos.z - p.z) < 170;
    this.off +=
      ((near ? clamp(p.y + this.over + this._above(Math.hypot(this.pos.x - p.x, this.pos.z - p.z)) - y, -16, 52) : 0) - this.off) * Math.min(1, dt * 1.2);
    // eased onto its line, so changing lanes at a corner is flown, not jumped
    const ease = Math.min(1, dt * 7);
    this.pos.x += (lerp(a.x, b.x, u) - (dz / l) * lane - this.pos.x) * (p ? ease : 1);
    this.pos.y += (y + this.off * k - this.pos.y) * (p ? ease : 1);
    this.pos.z += (lerp(a.z, b.z, u) + (dx / l) * lane - this.pos.z) * (p ? ease : 1);
  }
}
