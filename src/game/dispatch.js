// A dispatch shift: five minutes on the board against Halcyon's drones.
//
// Orders come up on the board, each a package to collect at one address and bring to another.  Every order has a
// Halcyon drone on it too: it leaves one of the district's depots (the tallest roofs), flies straight to the pickup
// at a steady speed above the roofs, then straight on to the drop.  Get to the pickup first and the package is
// yours, then beat the drone to the drop and you are paid; let the drone get there first and Halcyon has it.  The
// bag holds two orders (three with Nico), so the money is in stacking: two pickups on the way, two drops on the way
// back.  A late order (its drone beat you to the drop) or a broken one is a strike, and three strikes end the shift.
//
// The drone's launch is timed from where the courier is when the order comes up, so every order is a fair race: a
// good route beats its drone by a quarter of the time in the first district down to a tenth in the last, and one
// fall to the street or a wrong turn loses it.  V_REF is how fast a good courier covers the city as the crow flies; the
// dispatch test (tools/test/dispatch.js) measures a bot against it.
import { TAU, clamp, hashStr, mulberry32 } from '../core/util.js';
import { PACKAGES, Parcel, packagePool, pickPackage, bagCarry, bagSpeed, applyCombos } from './packages.js';
import { ORDER, isFreed, hasTool } from './campaign.js';
import { noteFor, pickRegular } from './customers.js';

export const SHIFT_TIME = 300;
export const V_REF = 20; // m/s, crow-flies, for a courier who swings well (tools/test/dispatch.js)
const BOARD = 3; // open orders at once
const DWELL = 1.2; // seconds a drone hangs over a pickup
const REACH = 12; // how close (across) to a pin counts
const PICK_H = 32; // ...and how far above it (a courier can drop through the column from a swing)
const DEPOTS = 3;
/** A save's first order: a box, close by, both ends on the street. */
const FIRST = { type: 'parcel', pick: [90, 190], drop: [220, 340] };
const STACK = 1.2, // two orders in the bag at once both pay this much more
  PAIR = 1.1; // ...and two of a kind this much again

/** A drone's route between two spots: straight up to a cruising height clear of the roofs, across, straight down. */
function legPath(city, a, b) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    d = Math.hypot(dx, dz),
    n = Math.max(1, Math.ceil(d / 20));
  let top = 0;
  for (let i = 0; i <= n; i++) top = Math.max(top, city.maxHeightNear(a.x + (dx * i) / n, a.z + (dz * i) / n, 10));
  const alt = Math.max(top + 14, a.y + 6, b.y + 6, 40);
  const pts = [
    { x: a.x, y: a.y, z: a.z },
    { x: a.x, y: alt, z: a.z },
    { x: b.x, y: alt, z: b.z },
    { x: b.x, y: b.y, z: b.z },
  ];
  const seg = [];
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    const s = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
    seg.push(s);
    len += s;
  }
  return { pts, seg, len, alt };
}
function onPath(path, s, out) {
  let i = 0;
  while (i < path.seg.length - 1 && s > path.seg[i]) s -= path.seg[i++];
  const a = path.pts[i],
    b = path.pts[i + 1],
    k = clamp(path.seg[i] > 0 ? s / path.seg[i] : 1, 0, 1);
  out.x = a.x + (b.x - a.x) * k;
  out.y = a.y + (b.y - a.y) * k;
  out.z = a.z + (b.z - a.z) * k;
  return out;
}
/** A rough flying distance for a courier: across, plus a little for the climb or the drop. */
const courierDist = (a, b) => Math.hypot(b.x - a.x, b.z - a.z) + Math.abs(b.y - a.y) * 0.5;

const hex = (s) => parseInt(s.slice(1), 16);
export const PICK_COLOR = '#f5b83d';
export const DROP_COLOR = '#39c9bd';

export class Dispatch {
  constructor(run, opts = {}) {
    this.run = run;
    this.game = run.game;
    this.world = run.game.world;
    this.ents = run.ents;
    this.player = run.player;
    this.district = run.chapter.id;
    this.L = Math.max(1, ORDER.indexOf(this.district) + 1);
    // the daily: a day whose kit has the grip for it is a wet one
    this.rain = !!opts.rain || !!(run.kit && run.kit.includes('b_gecko'));
    this.sky = run.kit ? run.kit.includes('g_long') : hasTool(run.save, 'g_long'); // the Long Line reaches the supertalls' roofs: sky drops come up
    this.deal = run.daily ? [] : null; // the daily's orders, dealt in one fixed sequence (see _roll)
    this.clock = SHIFT_TIME;
    this.overtime = false;
    this.done = false;
    this.started = false;
    this.board = []; // open orders: nobody has the package yet
    this.bag = []; // orders the courier is carrying
    this.gone = []; // orders that have played out (their drones may still be flying)
    this.focusId = null;
    this.nextId = 1;
    this.spawnT = 0;
    this.pool = packagePool(this.district, ORDER);
    this.rnd = mulberry32(run.seed ^ 0x2c1b3c6d);
    this.crnd = mulberry32(run.seed ^ 0x51a7e5); // customers' notes and regulars: their own stream, so the orders stay as tuned
    this.tally = { delivered: 0, late: 0, broken: 0, lost: 0, left: 0, pay: 0, tips: 0, lead: 0, stacked: 0, photo: 0, combos: 0, best: null, byType: {} };
    this.combos = []; // what the packages in the bag are doing together (packages.js bagCombos)
    // a courier's first shift is coached: one line the first time each idea comes up (see _coach)
    this.coaching = run.save.data.stats.shifts < 1 && !run.daily;
    this.lead = false; // the first order of all, on its own: no clock, no strike, a drone that dawdles (see begin)
    this.said = {};
    this.lines = [];
    this.depots = this._depots();
    this._p = { x: 0, y: 0, z: 0 };
    this.lastEvent = null;
  }

  // ------------------------------------------------------------------ setup
  /** Halcyon's depots: the district's tallest roofs, the same every shift. */
  _depots() {
    const city = this.world.city,
      c = this.run.center,
      R = Math.min(this.run.areaRadius, 1100),
      rnd = mulberry32(hashStr('depots-' + this.district));
    const cand = [];
    for (let i = 0; i < 260; i++) {
      const a = rnd() * TAU,
        d = Math.sqrt(rnd()) * R,
        x = c.x + Math.cos(a) * d,
        z = c.z + Math.sin(a) * d,
        h = city.heightAt(x, z);
      if (h > 45 && h < 260 && this.world.isMainland(x, z)) cand.push({ x, y: h + 3, z, h });
    }
    cand.sort((a, b) => b.h - a.h);
    const out = [];
    for (const q of cand) {
      if (out.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > R * 0.6)) out.push(q);
      if (out.length >= DEPOTS) break;
    }
    if (!out.length) out.push({ x: c.x, y: 80, z: c.z, h: 77 });
    return out;
  }

  begin() {
    this.started = true;
    if (this.run.prologue) {
      // a first shift opens with one box, close by, and nothing else on the page until it is delivered
      this.lead = true;
      this._newOrder();
      this.game.hud.toast('Take it back', 'Pick up at the gold pin before the drone does');
      return;
    }
    // two orders to choose between at the start, the third a few seconds in
    this._newOrder();
    this._newOrder();
    this.spawnT = 6;
    this._coach('board', 'Gold pin: pick up. The needle on the order card points the way', 0);
  }

  /** First-shift coaching: queue a line once (after `delay` s); update() shows one at a time. */
  _coach(key, text, delay = 0) {
    if (!this.coaching || this.said[key]) return;
    this.said[key] = true;
    this.lines.push({ text, at: this.clock - delay });
  }

  // ------------------------------------------------------------------ orders
  /** What an order is and where: its package, pickup and drop, or null when nowhere fits. */
  _roll() {
    if (this.lead)
      return (
        this._place(this.player.pos, this.rnd, this.run.rnd, 30, () => false, FIRST) || this._place(this.player.pos, this.rnd, this.run.rnd, 8, () => false)
      );
    if (!this.deal) return this._place(this.player.pos, this.rnd, this.run.rnd, 8, (q) => this._crowded(q));
    // The daily is one deck, dealt the same to everyone: each order has dice of its own and starts from where the
    // order two before it ended (the first two from the start), never from where this courier happens to be.
    for (let guard = 0; guard < 6; guard++) {
      const i = this.deal.length,
        dice = mulberry32(this.run.seed ^ Math.imul(i + 1, 0x9e3779b1)),
        near = this.deal.slice(-3).filter(Boolean),
        prev = i > 1 && this.deal[i - 2],
        crowded = (q) => near.some((o) => Math.hypot(o.pick.x - q.x, o.pick.z - q.z) < 60 || Math.hypot(o.drop.x - q.x, o.drop.z - q.z) < 60),
        out = this._place(prev ? prev.drop : this.run.start0, dice, dice, 20, crowded);
      this.deal.push(out);
      if (out) return out;
    }
    return null;
  }

  /** Rolls a package and its two addresses, the pickup a short way from `p`: `rnd` for what, `spot` for where. */
  _place(p, rnd, spot, most, crowded, set = null) {
    const r = this.run,
      L = this.L;
    const type = set ? set.type : pickPackage(this.pool, rnd),
      [p0, p1] = set ? set.pick : [150, 420],
      [d0, d1] = set ? set.drop : [320 + 40 * L, 600 + 60 * L],
      where = set ? 'street' : 'any';
    // hot food and coffee come out of a street-level shop door; the rest from wherever
    const street = type === 'hot' || type === 'coffee';
    let pick = null,
      drop = null,
      sky = false;
    for (let tries = 0; tries < most && !drop; tries++) {
      pick = r.pickSpot(p0, p1, street ? 'street' : where, { x: p.x, z: p.z }, spot);
      if (!pick || crowded(pick)) {
        pick = null;
        continue;
      }
      // a sky drop, onto a supertall's roof, pays more (and only a courier with the line to reach it gets one)
      if (this.sky && rnd() < 0.25) {
        drop = this._skyRoof(pick, rnd);
        sky = !!drop;
      }
      if (!drop) drop = r.pickSpot(d0, d1, where, pick, spot);
      if (set && drop && !this.game.world.media.isHeld(drop.x, drop.z)) drop = null; // somewhere it will make a difference
      // not over a supertall: a drone that has to climb three hundred metres and come back down for a short hop
      // cannot be timed fairly (it would be late however fast it flew), so that drop is drawn again
      if (drop && !sky) {
        const lp = legPath(this.world.city, { ...pick, y: pick.y + 4 }, { ...drop, y: drop.y + 4 });
        if (lp.len > 1.9 * courierDist(pick, drop) + 120) drop = null;
      }
    }
    return pick && drop ? { type, pick, drop, sky } : null;
  }

  _newOrder() {
    const L = this.L,
      roll = this._roll();
    if (!roll) return null;
    const { type, pick, drop, sky } = roll,
      def = PACKAGES[type],
      streets = this.world.streets;
    const o = {
      id: this.nextId++,
      type,
      def,
      sky,
      pick: { x: pick.x, y: pick.y, z: pick.z, addr: streets.describe(pick.x, pick.z) || 'Somewhere near here' },
      drop: { x: drop.x, y: drop.y, z: drop.z, addr: streets.describe(drop.x, drop.z) || 'Somewhere near here' },
      state: 'open',
      t: 0,
      parcel: null,
      stacked: false,
    };
    o.dist = Math.hypot(drop.x - pick.x, drop.z - pick.z);
    // who it is for: a note from the customer, and now and then one of the district's regulars with the next line of
    // their story (customers.js; the last line waits for the district to be free)
    const save = this.run.save.data;
    o.note = noteFor(type, this.crnd);
    if (!this.run.daily) {
      const busy = [...this.board, ...this.bag].map((q) => q.regular && q.regular.id).filter(Boolean);
      o.regular = pickRegular(this.district, (save.regulars ||= {}), isFreed(this.run.save, this.district), this.crnd, busy);
    }
    o.pay = (def.pay + 0.06 * o.dist) * (1 + 0.08 * (L - 1)) * (sky ? 1.6 : 1) * (this.rain ? 1.5 : 1);
    this._fly(o);
    o.pin = this.ents.spawnBeacon(pick.x, pick.y, pick.z, hex(PICK_COLOR), 7, 120, 0);
    this.board.push(o);
    this.game.audio.play('call', 0.5);
    if (!this.focusId || !this._find(this.focusId)) this.focusId = o.id;
    this.lastEvent = { kind: 'new', o };
    return o;
  }

  /** A roof on a supertall (150 m and up) a fair way from the pickup, or null. */
  _skyRoof(pick, rnd) {
    const city = this.world.city;
    for (let i = 0; i < 40; i++) {
      const a = rnd() * TAU,
        d = 300 + rnd() * 500,
        x = pick.x + Math.cos(a) * d,
        z = pick.z + Math.sin(a) * d,
        h = city.heightAt(x, z);
      if (h >= 150 && h < 420 && this.world.isMainland(x, z)) return { x, y: h, z };
    }
    return null;
  }

  /** Not on top of another pin on the board or in the bag. */
  _crowded(q) {
    for (const o of this.board) if (Math.hypot(o.pick.x - q.x, o.pick.z - q.z) < 60) return true;
    for (const o of this.bag) if (Math.hypot(o.drop.x - q.x, o.drop.z - q.z) < 60) return true;
    return false;
  }

  /**
   * Times the order's drone.  A good route (V_REF) takes `tp` to the pickup and `t2` on to the drop; the drone gets
   * to the drop a margin after that, and leaves a depot so it does.  It never reaches the pickup before a courier who
   * set off straight away could, so every order on the board can be won.
   */
  _fly(o) {
    const p = this.player.pos,
      L = this.L,
      mods = this.run.mods,
      city = this.world.city;
    const tp = courierDist(p, o.pick) / V_REF + 2,
      t2 = courierDist(o.pick, o.drop) / V_REF;
    // a good route's lead: a quarter in the first district, a tenth in the last (as measured by tools/test/dispatch.js:
    // the two seconds on top and the pin's reach add about five points to this); a courier's first two shifts get
    // more slack while they learn the board
    const margin = 0.23 - 0.03 * L + (this.lead ? 0.9 : this.run.save.data.stats.shifts < 2 && !this.run.daily ? 0.15 : 0);
    const leg2 = legPath(city, { ...o.pick, y: o.pick.y + 4 }, { ...o.drop, y: o.drop.y + 4 });
    // when the drone should reach the drop, and the earliest it may reach the pickup
    const atDrop = (tp + t2) * (1 + margin) + 2,
      earliest = tp * 1.15 + 5;
    // its speed: the district's cruising speed, or quicker if the drop is far (it is still steady all the way)
    const base = V_REF * (0.95 + 0.03 * L) * o.def.drone;
    const v = clamp(leg2.len / Math.max(1, atDrop - earliest - DWELL), base, base * 2.2);
    const atPick = Math.max(earliest, atDrop - DWELL - leg2.len / v) + (mods.droneDelay || 0); // Kenji, Head Start
    // it leaves the depot that has to go soonest without being late; when every depot is too far it is already
    // out on patrol, the right distance off along the way from the nearest one
    let best = null;
    for (const d of this.depots) {
      const leg1 = legPath(city, d, { ...o.pick, y: o.pick.y + 4 }),
        wait = atPick - leg1.len / v;
      if (wait >= 0 && (!best || wait < best.wait)) best = { d, leg1, wait };
    }
    if (!best) {
      const d = this.depots.reduce((a, b) => (Math.hypot(b.x - o.pick.x, b.z - o.pick.z) < Math.hypot(a.x - o.pick.x, a.z - o.pick.z) ? b : a)),
        dx = d.x - o.pick.x,
        dz = d.z - o.pick.z,
        dl = Math.hypot(dx, dz) || 1;
      // cruising height over the pickup's neighbourhood, and as far off as it can fly in the time.  The path it
      // actually flies climbs over whatever is in the way, so the first guess can be too far out (and the drone late,
      // which hands a short order a lead of half its time): pull the start in until the path fits
      const alt = legPath(city, d, o.pick).alt,
        to = { ...o.pick, y: o.pick.y + 4 };
      let k = Math.min(1, Math.max(10, v * atPick - (alt - o.pick.y - 4)) / dl),
        start = null,
        leg1 = null;
      for (let i = 0; i < 5; i++) {
        start = { x: o.pick.x + dx * k, y: alt, z: o.pick.z + dz * k };
        leg1 = legPath(city, start, to);
        const over = leg1.len - v * atPick;
        if (over <= 2 || k < 0.01) break;
        k = Math.max(0, k - over / dl);
      }
      best = { d: start, leg1, wait: Math.max(0, atPick - leg1.len / v) };
    }
    o.drone = {
      v,
      leg1: best.leg1,
      leg2,
      wait: best.wait,
      phase: 'wait',
      s: 0,
      t: 0,
      pos: { x: best.d.x, y: best.d.y, z: best.d.z },
      e: null,
    };
    o.drone.atPick = best.wait + best.leg1.len / v;
    o.drone.atDrop = o.drone.atPick + DWELL + leg2.len / v;
    o.drone.e = this.ents.spawnDrone(best.d.x, best.d.y, best.d.z, {
      kind: 'courier',
      track: o.drone.pos,
      cargo: hex(o.def.ink),
      tint: '#d9dde6',
      scale: 0.85,
      coins: 0,
    });
  }

  _find(id) {
    return this.board.find((o) => o.id === id) || this.bag.find((o) => o.id === id) || null;
  }

  /** Seconds until the order's drone reaches where it is going next (the pickup for an open order, else the drop). */
  droneETA(o) {
    const d = o.drone;
    if (!d) return 0;
    return Math.max(0, (o.state === 'open' ? d.atPick : d.atDrop) - o.t);
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (!this.started || this.done) return;
    const p = this.player,
      r = this.run;
    if (!this.overtime && !this.lead) {
      this.clock -= dt;
      if (this.clock <= 0) this._closeBoard();
    }
    // coaching lines wait their turn (the hint line holds one; each gets ~4 s)
    if (this.lines.length && (this.coachT = (this.coachT || 0) - dt) <= 0 && this.clock <= this.lines[0].at) {
      this.game.hud.hintOnce(this.lines.shift().text, 4, 0, 1);
      this.coachT = 4.4;
    }
    // new orders while the board has room
    if (this.lead) {
      if (!this.board.length && !this.bag.length) this._newOrder();
    } else if (!this.overtime) {
      this.spawnT -= dt;
      if (this.board.length < BOARD && this.spawnT <= 0) {
        this._newOrder();
        this.spawnT = this.deal ? 11 : 9 + this.rnd() * 6;
      }
    }
    // the packages in the bag: cooling, spilling, and how the bag flies
    this._combos(applyCombos(this.bag));
    for (const o of [...this.bag]) {
      o.parcel.update(dt, p);
      if (o.parcel.broken) this._fail(o, 'broken');
    }
    // the drones and the races
    for (const o of [...this.board, ...this.bag, ...this.gone]) this._drone(o, dt);
    this.gone = this.gone.filter((o) => o.drone && o.drone.e && !o.drone.e.dead);
    // pins: through the column counts, no need to land on it
    const pp = p.pos;
    for (const o of [...this.board]) {
      const dx = pp.x - o.pick.x,
        dz = pp.z - o.pick.z,
        dy = pp.y - 0.55 - o.pick.y;
      if (dx * dx + dz * dz < REACH * REACH && dy > -4 && dy < PICK_H) this._collect(o);
    }
    for (const o of [...this.bag]) {
      const dx = pp.x - o.drop.x,
        dz = pp.z - o.drop.z,
        dy = pp.y - 0.55 - o.drop.y;
      if (dx * dx + dz * dz < REACH * REACH && dy > -4 && dy < PICK_H) this._deliver(o);
    }
    this._closeCalls();
    this._hum();
    if (this.overtime && !this.bag.length) {
      this.done = true;
      r.endShift();
    }
  }

  /**
   * A photo finish on the way in: the courier and the drone both within a second or so of the same door.  The world
   * slows for a beat so the last swing reads, once per order.
   */
  _closeCalls() {
    const p = this.player,
      g = this.game;
    for (const o of [...this.bag, ...this.board]) {
      const d = o.drone;
      if (o.photo || !d || !d.e || d.e.dead) continue;
      const open = o.state === 'open',
        s = open ? o.pick : o.drop;
      if ((open ? d.phase !== 'fly1' : d.phase !== 'fly2') || o.id !== this.focused?.id) continue;
      const far = Math.hypot(p.pos.x - s.x, p.pos.z - s.z),
        eta = this.droneETA(o);
      if (far > 55 || eta > 1.6) continue;
      const mine = Math.max(0, far - REACH) / Math.max(8, p.speed);
      if (Math.abs(mine - eta) < 1.1) {
        o.photo = true;
        g.slowmo(0.35, 1.1);
        g.audio.play('dive', 0.5, 0.7);
      }
    }
  }

  /** The nearest Halcyon drone in the air, heard where it is (src/audio/audio.js drone). */
  _hum() {
    const g = this.game,
      c = g.camera.position;
    let best = null,
      bd = 1e9;
    for (const list of [this.board, this.bag, this.gone])
      for (const o of list) {
        const d = o.drone;
        if (!d || !d.e || d.e.dead || d.phase === 'wait') continue;
        const k = Math.hypot(d.pos.x - c.x, d.pos.y - c.y, d.pos.z - c.z);
        if (k < bd) {
          bd = k;
          best = d;
        }
      }
    if (!best || bd > 260) return g.audio.drone(0);
    const a = Math.atan2(best.pos.x - c.x, -(best.pos.z - c.z)) + g.cam.yaw,
      near = 1 - bd / 260;
    g.audio.drone(near * near, Math.sin(a), best.phase === 'leave' ? 1 : clamp(best.v / 40, 0, 1));
  }

  _drone(o, dt) {
    o.t += dt;
    const d = o.drone;
    if (!d || !d.e || d.e.dead) return;
    const e = d.e;
    switch (d.phase) {
      case 'wait':
        d.t += dt;
        if (d.t >= d.wait) {
          d.phase = 'fly1';
          d.s = 0;
        }
        break;
      case 'fly1':
        d.s += d.v * dt;
        onPath(d.leg1, d.s, d.pos);
        // a frame of the door a beat before it lands, in case it wins the race you were running (src/game/game.js)
        if (!d.shot1 && o.state === 'open' && d.leg1.len - d.s < 6 && o.id === this.focused?.id) {
          d.shot1 = true;
          if (Math.hypot(this.player.pos.x - o.pick.x, this.player.pos.z - o.pick.z) < 350) this.game.doorShot(o.pick, 'p' + o.id, d.pos);
        }
        if (d.s >= d.leg1.len) {
          d.phase = 'dwell';
          d.t = 0;
          // first to the door: Halcyon has it
          if (o.state === 'open') {
            this.game.showDoorShot('p' + o.id, 'Halcyon got there first · ' + o.pick.addr);
            this._lose(o);
          }
        }
        break;
      case 'dwell':
        d.t += dt;
        if (d.t >= DWELL) {
          d.phase = 'fly2';
          d.s = 0;
          if (e.cargo) e.cargo.visible = o.state === 'lost' || o.state === 'carried';
        }
        break;
      case 'fly2':
        d.s += d.v * dt;
        onPath(d.leg2, d.s, d.pos);
        if (!d.shot2 && o.state === 'carried' && d.leg2.len - d.s < 6) {
          d.shot2 = true;
          this.game.doorShot(o.drop, 'd' + o.id, d.pos);
        }
        if (d.s >= d.leg2.len) {
          d.phase = 'leave';
          d.t = 0;
          if (o.state === 'carried') {
            const by = Math.hypot(this.player.pos.x - o.drop.x, this.player.pos.z - o.drop.z);
            this.game.showDoorShot('d' + o.id, (by < 70 ? 'By a propeller · ' : 'Halcyon got there first · ') + o.drop.addr);
            this._fail(o, 'late');
          }
          if (e.cargo) e.cargo.visible = false;
        }
        break;
      case 'leave':
        // off it goes, straight up and away
        d.t += dt;
        d.pos.y += 14 * dt;
        if (d.t > 3) this.ents.removeEnemy(e);
        break;
    }
  }

  /** Combos forming and breaking as the bag changes: a caption when one forms, and the Pair bonus marked on its orders. */
  _combos(list) {
    const had = this.combos.map((c) => c.id);
    for (const c of list)
      if (!had.includes(c.id)) {
        this.tally.combos++;
        this.game.hud.toast('Combo · ' + c.name, c.text);
        this.game.audio.play('signal', 0.5, 1.3);
      }
    this.combos = list;
    if (list.some((c) => c.id === 'pair')) {
      const types = this.bag.map((o) => o.type);
      for (const o of this.bag) if (types.filter((t) => t === o.type).length > 1) o.pair = true;
    }
  }

  _collect(o) {
    const g = this.game,
      r = this.run;
    if (this.bag.length >= this.player.stats.bag) {
      if (!o.fullWarned) {
        o.fullWarned = true;
        g.hud.toast('Bag full', 'Drop something off first');
        g.audio.play('deny', 0.5);
      }
      return;
    }
    this.board.splice(this.board.indexOf(o), 1);
    this.ents.removeBeacon(o.pin);
    o.state = 'carried';
    o.parcel = new Parcel(o.type, r.mods, mulberry32(r.seed ^ Math.imul(o.id, 0x51ed27))) /* dice of its own: a trick cannot change the next order */;
    o.got = o.t;
    // theatre tickets lose most of their worth once the curtain is up, at four fifths of the drone's time to the door:
    // a good route makes it, a fall on the way does not
    if (o.parcel.def.curtain) o.parcel.deadline = o.parcel.def.curtain * Math.max(8, (o.drone ? o.drone.atDrop : o.t + 40) - o.t);
    if (this.bag.length) {
      o.stacked = true;
      for (const b of this.bag) b.stacked = true;
    }
    this.bag.push(o);
    this._coach('drop', 'Teal pin: drop off. Get there before the Halcyon drone does');
    if (this.bag.length < this.player.stats.bag) this._coach('stack', 'Room in the bag: grab a second order on the way and both pay more', 6);
    // the first time any courier carries a kind of package, say how it changes the swing (once per save)
    const seen = (r.save.data.settings.pkgSeen ||= {});
    if (!seen[o.type] && o.type !== 'parcel') {
      seen[o.type] = 1;
      this.lines.push({ text: o.def.name + ': ' + o.def.desc.replace(/\.$/, ''), at: this.clock });
    }
    o.pin = this.ents.spawnBeacon(o.drop.x, o.drop.y, o.drop.z, hex(DROP_COLOR), 7, 120, 1);
    this.focusId = this._urgent()?.id ?? o.id;
    r.addFlow(6);
    // snatched from under the drone at the pickup
    const snatch = o.drone && o.drone.phase === 'fly1' && o.drone.atPick - o.t < 1.2;
    r.pop(snatch ? 'SNATCHED!' : 'PICKED UP', o.def.ink);
    if (snatch) g.snap('Snatched from a drone', 4);
    g.audio.play('signal', 0.8);
    g.haptic(12);
    g.hud.toast(o.def.name + ' to ' + o.drop.addr, Math.round(o.dist) + ' m · Halcyon drone ' + Math.round(this.droneETA(o)) + ' s');
    if (this.board.length < BOARD) this.spawnT = Math.min(this.spawnT, this.deal ? 4.5 : 3 + this.rnd() * 3);
    this.lastEvent = { kind: 'collect', o };
  }

  _deliver(o) {
    const g = this.game,
      r = this.run,
      t = this.tally;
    this.bag.splice(this.bag.indexOf(o), 1);
    this.ents.removeBeacon(o.pin);
    o.pin = null;
    o.state = 'done';
    // the drone gives up and goes home
    if (o.drone && o.drone.e && !o.drone.e.dead) {
      o.drone.phase = 'leave';
      o.drone.t = 0;
      if (o.drone.e.cargo) o.drone.e.cargo.visible = false;
    }
    this.gone.push(o);
    const lead = Math.max(0, o.drone ? o.drone.atDrop - o.t : 0);
    const photo = lead < 1.2 && o.drone && o.drone.phase === 'fly2';
    const worth = o.parcel.worth;
    let pay = o.pay * worth;
    if (o.stacked) pay *= STACK; // two at once: the stack bonus
    if (o.pair) pay *= PAIR; // two of a kind (the Pair combo)
    let tip = Math.max(0, r.tier - 1) * 6 * (1 + (r.mods.styleTip || 0)) + Math.min(20, lead * 0.5);
    if (r.mods.highRoller && r.tier >= 5) tip *= 1.5; // High Roller
    const paid = r.addCoins(pay + tip);
    t.delivered++;
    t.pay += pay;
    t.tips += tip;
    t.lead += lead;
    if (o.stacked) t.stacked++;
    t.byType[o.type] = (t.byType[o.type] || 0) + 1;
    if (!t.best || paid > t.best.paid) t.best = { type: o.type, paid: Math.round(paid), addr: o.drop.addr };
    r.addFlow(12);
    r.callsDone++;
    this._print(o, photo);
    const cond = o.type === 'hot' ? Math.round(o.parcel.temp * 100) + '% hot' : o.parcel.cond < 1 ? Math.round(o.parcel.cond * 100) + '% intact' : '';
    if (photo) {
      t.photo = (t.photo || 0) + 1;
      g.slowmo(0.3, 0.7);
      g.snap('Photo finish · by ' + lead.toFixed(1) + ' s', 5);
    }
    g.hud.banner(
      photo ? 'PHOTO FINISH' : 'DELIVERED',
      '+' +
        Math.round(paid) +
        (tip >= 1 ? ' with ' + Math.round(tip) + ' tip' : '') +
        ' · beat the drone by ' +
        Math.round(lead) +
        ' s' +
        (cond ? ' · ' + cond : '') +
        (o.stacked ? ' · stacked' : ''),
      'good',
    );
    g.audio.play('success');
    g.haptic(25);
    // a regular's story moves on a line, told as a caption once the banner has had its moment
    if (o.regular) {
      const got = (r.save.data.regulars ||= {});
      got[o.regular.id] = Math.max(got[o.regular.id] || 0, o.regular.beat + 1);
      t.regulars = (t.regulars || 0) + 1;
      g.hud.toast(o.regular.name + (o.regular.last ? ' · the last word' : ''), '“' + o.regular.line + '”');
    }
    this.focusId = this._urgent()?.id ?? null;
    this.lastEvent = { kind: 'deliver', o, paid };
    if (this.lead) {
      // that was the first of all: now the board opens and the clock starts
      this.lead = false;
      this._newOrder();
      this._newOrder();
      this.spawnT = 7;
      g.hud.toast('That is how we take it back', 'Every delivery prints a piece of the city in colour. Five minutes: go');
      return;
    }
    // a mod draft after every third delivery
    if (t.delivered % 3 === 0 && !this.overtime) r.offerDraft();
  }

  /** A delivery prints the blocks round its door back in colour, more of them the better it was done. */
  _print(o, photo) {
    const r = this.run,
      g = this.game,
      R = 215 + 22 * (r.tier - 1) + (o.stacked ? 35 : 0) + (photo ? 40 : 0),
      q = g.world.media.splash(o.drop.x, o.drop.z, R);
    if (!q) return;
    r.ink.push(q);
    r.hush = 1.3;
    g.letters.sfx('splat', this.player.pos, 1.15);
    g.audio.play('splash', 0.4, 1.35);
  }

  /**
   * What an order pays as things stand (before the tip): its price, what is left of the package, and the bonuses it
   * has earned.  `extra`: what taking it now, on top of the one in the bag, would add across the two of them.
   */
  quote(o) {
    const k = this.run.mods.coinMult,
      now = (q) => q.pay * (q.parcel ? q.parcel.worth : 1) * k,
      open = o.state === 'open';
    const pay = now(o) * (o.stacked ? STACK : 1) * (o.pair ? PAIR : 1);
    let extra = 0;
    if (open && this.bag.length && this.bag.length < this.player.stats.bag) {
      extra = now(o) * (STACK - 1);
      for (const b of this.bag) if (!b.stacked) extra += now(b) * (STACK - 1);
    }
    return { pay, extra };
  }

  _lose(o) {
    if (this.lead) this.tally.lost--; // the first one of all is practice: another comes up
    // was it one you were after?  Then you hear about it; the rest of the board goes quietly (its chip is struck out)
    const p = this.player.pos,
      chased = this.focusId === o.id && !this.bag.length && Math.hypot(p.x - o.pick.x, p.z - o.pick.z) < 220;
    this.board.splice(this.board.indexOf(o), 1);
    this.ents.removeBeacon(o.pin);
    o.pin = null;
    o.state = 'lost';
    this.gone.push(o);
    this.tally.lost++;
    if (this.focusId === o.id) this.focusId = this._urgent()?.id ?? null;
    if (chased) {
      this.game.hud.toast('Halcyon got there first', o.def.name + ' at ' + o.pick.addr);
      this.game.audio.play('deny', 0.4);
    }
    this._coach('lost', 'Orders you leave go to a drone, and Halcyon keeps the district');
    this.lastEvent = { kind: 'lost', o };
  }

  /** A late or broken order: a strike. */
  _fail(o, why) {
    const g = this.game,
      r = this.run;
    const i = this.bag.indexOf(o);
    if (i < 0) return;
    this.bag.splice(i, 1);
    this.ents.removeBeacon(o.pin);
    o.pin = null;
    o.state = why;
    if (why === 'broken' && o.drone && o.drone.e && !o.drone.e.dead) {
      o.drone.phase = 'leave';
      o.drone.t = 0;
    }
    this.gone.push(o);
    if (this.lead) {
      this.focusId = null;
      this.game.hud.toast(why === 'late' ? 'Halcyon got there first' : 'Broken on the way', 'No harm done: here is another');
      this.lastEvent = { kind: why, o };
      return;
    }
    this.tally[why]++;
    if (this.focusId === o.id) this.focusId = this._urgent()?.id ?? null;
    const what = why === 'late' ? 'Halcyon got there first' : o.type === 'coffee' ? 'Spilled' : o.type === 'fragile' ? 'Broken' : 'Ruined';
    r.strike(what.toUpperCase(), o.def.name + ' for ' + o.drop.addr);
    this.lastEvent = { kind: why, o };
  }

  /** Time's up: no more orders.  What is in the bag goes out in overtime; what is on the board goes to Halcyon. */
  _closeBoard() {
    this.clock = 0;
    this.overtime = true;
    for (const o of [...this.board]) {
      this.board.splice(this.board.indexOf(o), 1);
      this.ents.removeBeacon(o.pin);
      o.pin = null;
      o.state = 'closed';
      if (o.drone && o.drone.e && !o.drone.e.dead) {
        o.drone.phase = 'leave';
        o.drone.t = 0;
      }
      this.gone.push(o);
    }
    if (this.bag.length) this.game.hud.banner('OVERTIME', 'Board closed · finish what you are carrying', 'warn');
    else {
      this.done = true;
      this.run.endShift();
    }
  }

  /** The order that most needs the courier: the carried one whose drone is closest, else the nearest pickup. */
  _urgent() {
    if (this.bag.length) return this.bag.reduce((a, b) => (this.droneETA(b) < this.droneETA(a) ? b : a));
    const p = this.player.pos;
    let best = null,
      bd = 1e9;
    for (const o of this.board) {
      const d = Math.hypot(o.pick.x - p.x, o.pick.z - p.z);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }

  /** Point the waypoint at an order (a tap on its card). */
  focus(id) {
    if (this._find(id)) this.focusId = id;
  }

  get focused() {
    return (this.focusId && this._find(this.focusId)) || this._urgent();
  }

  /** Where the HUD points: the focused order's pickup, or its drop once it is in the bag. */
  waypoint() {
    const o = this.focused;
    if (!o) return null;
    const s = o.state === 'open' ? o.pick : o.drop;
    return { x: s.x, y: s.y + 1.5, z: s.z, color: o.state === 'open' ? PICK_COLOR : DROP_COLOR, addr: s.addr, order: o };
  }

  /** Every Halcyon drone in the air for this shift. */
  *drones() {
    for (const list of [this.board, this.bag, this.gone]) for (const o of list) if (o.drone && o.drone.e && !o.drone.e.dead) yield o.drone.e;
  }

  // ------------------------------------------------------------------ the bag in the swing
  /** How the bag flies this frame (src/player/player.js reads `carry`), and the speed cap it allows. */
  get carry() {
    return bagCarry(this.bag);
  }
  get speedK() {
    return bagSpeed(this.bag);
  }

  /** Player events, handed to every package in the bag. */
  onLand(impact, rolled) {
    for (const o of this.bag) this._hurtFx(o, o.parcel.land(impact, rolled));
  }
  onKnock(k) {
    for (const o of this.bag) this._hurtFx(o, o.parcel.knock(k));
  }
  onTrick() {
    for (const o of this.bag) {
      const lost = o.parcel.trick();
      if (lost > 0) {
        this.run.pop('CRACK!', o.def.ink);
        this._hurtFx(o, lost, true);
      }
    }
  }
  onBail() {
    for (const o of this.bag) this._hurtFx(o, o.parcel.bail());
  }
  _hurtFx(o, lost, quiet = false) {
    if (!(lost > 0.01)) return;
    const g = this.game;
    if (!quiet) this.run.pop(o.type === 'coffee' ? 'SPLASH' : 'CRACK', o.def.ink);
    g.audio.play('hurt', 0.25, 1.4);
    g.haptic(15);
    if (!o.warned && o.parcel.cond < 0.45 && !o.parcel.broken) {
      o.warned = true;
      g.hud.toast(o.def.name + ' is in a bad way', 'Go easy: ' + Math.round(o.parcel.cond * 100) + '% left');
    }
  }

  // ------------------------------------------------------------------ end
  dispose() {
    this.game.audio.drone(0);
    for (const o of [...this.board, ...this.bag, ...this.gone]) {
      if (o.pin) this.ents.removeBeacon(o.pin);
      if (o.drone && o.drone.e && !o.drone.e.dead) this.ents.removeEnemy(o.drone.e);
    }
    this.board = [];
    this.bag = [];
    this.gone = [];
  }

  /** The shift is being left early: what is open goes to Halcyon, and what is in the bag never arrives. */
  walkOut() {
    if (this.done) return;
    this.done = true;
    this.tally.lost += this.board.length;
    this.tally.left += this.bag.length;
  }

  /** The shift report's numbers. */
  report() {
    const t = this.tally;
    return {
      delivered: t.delivered,
      late: t.late,
      broken: t.broken,
      lost: t.lost,
      left: t.left,
      pay: Math.round(t.pay),
      tips: Math.round(t.tips),
      lead: t.delivered ? t.lead / t.delivered : 0,
      stacked: t.stacked,
      photo: t.photo,
      combos: t.combos,
      regulars: t.regulars || 0,
      best: t.best,
      byType: { ...t.byType },
      rain: this.rain,
    };
  }
}
