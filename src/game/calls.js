// "Calls" are the mission types a shift is built from.  Each call exposes:
//   title / brief            strings for the HUD
//   prepare(run) -> bool     choose a start location (this.start = {x,y,z})
//   begin(run)               player arrived at the start beacon
//   update(run, dt)          per-frame logic; call run.finishCall(ok, bonus)
//   cleanup(run)             remove anything spawned
//   target                   {x,y,z} the HUD waypoint should point at (or null)
//   progress()               short status string
// To add a call type, write a class with this shape and register it in CALLS.
import { TAU, clamp } from '../core/util.js';
import { MEDIA } from '../world/media.js';
import { DISGUISES, Disguise } from './disguise.js';

/** Walk the real street graph and return a polyline of roughly `length` metres. */
export function streetPath(streets, x, z, length, rnd, dirX = 0, dirZ = 0) {
  const near = streets.nearest(x, z, 260);
  if (!near) return null;
  let seg = near.seg;
  // initial direction: prefer the one matching the hint
  const p = seg.pts,
    n = p.length;
  let fwd = (p[n - 2] - p[0]) * dirX + (p[n - 1] - p[1]) * dirZ >= 0;
  if (!dirX && !dirZ) fwd = rnd() < 0.5;
  const out = [{ x: near.x, z: near.z }];
  let total = 0,
    guard = 0;
  // first partial segment from the snapped point
  const pushSeg = (s, forward, fromSnap) => {
    const q = s.pts,
      m = q.length / 2;
    const order = [];
    for (let i = 0; i < m; i++) order.push(forward ? i : m - 1 - i);
    let started = !fromSnap;
    for (const i of order) {
      const px = q[i * 2],
        pz = q[i * 2 + 1];
      const last = out[out.length - 1];
      if (!started) {
        // skip vertices that lie behind the snapped start point
        const ex = q[order[order.length - 1] * 2] - last.x,
          ez = q[order[order.length - 1] * 2 + 1] - last.z;
        if ((px - last.x) * ex + (pz - last.z) * ez <= 0.5) continue;
        started = true;
      }
      const d = Math.hypot(px - last.x, pz - last.z);
      if (d < 0.5) continue;
      total += d;
      out.push({ x: px, z: pz });
    }
  };
  pushSeg(seg, fwd, true);
  while (total < length && guard++ < 200) {
    const last = out[out.length - 1],
      prev = out[out.length - 2] || last;
    const hx = last.x - prev.x,
      hz = last.z - prev.z,
      hl = Math.hypot(hx, hz) || 1;
    const opts = [];
    for (const c of streets.nodeAt(last.x, last.z)) {
      if (c.seg === seg || c.seg.type !== 1) continue;
      const q = c.seg.pts,
        m = q.length;
      const ox = c.end === 0 ? q[2] - q[0] : q[m - 4] - q[m - 2],
        oz = c.end === 0 ? q[3] - q[1] : q[m - 3] - q[m - 1];
      const ol = Math.hypot(ox, oz) || 1;
      const dot = (ox * hx + oz * hz) / (ol * hl);
      if (dot < -0.5) continue; // no U-turns
      opts.push({ c, dot });
    }
    if (!opts.length) break;
    opts.sort((a, b) => b.dot - a.dot);
    const pick = rnd() < 0.72 ? opts[0] : opts[Math.floor(rnd() * opts.length)];
    seg = pick.c.seg;
    pushSeg(seg, pick.c.end === 0, false);
  }
  return total > length * 0.5 ? { pts: out, length: total } : null;
}

/** Evenly spaced samples along a polyline. */
export function samplePath(path, step, maxCount = 999) {
  const out = [];
  let carry = 0;
  for (let i = 0; i + 1 < path.pts.length && out.length < maxCount; i++) {
    const a = path.pts[i],
      b = path.pts[i + 1];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    let t = carry;
    while (t < d && out.length < maxCount) {
      out.push({ x: a.x + ((b.x - a.x) * t) / d, z: a.z + ((b.z - a.z) * t) / d, yaw: Math.atan2(b.x - a.x, b.z - a.z) });
      t += step;
    }
    carry = t - d;
  }
  return out;
}

export class Call {
  constructor() {
    this.start = null;
    this.target = null;
    this.timer = 0;
    this.timed = false;
    this.objects = [];
  }
  prepare(run, site) {
    this.start = site ? { x: site.x, y: site.y, z: site.z } : run.pickSpot(170, 380);
    return !!this.start;
  }
  begin() {}
  update() {}
  cleanup(run) {
    for (const b of this.beacons || []) run.ents.removeBeacon(b);
  }
  progress() {
    return '';
  }
  setTimer(run, seconds) {
    this.timer = seconds * run.mods.timeMult;
    this.timeMax = this.timer;
    this.timed = true;
    // target times for the medals: gold leaves about a third of the clock, silver about a fifth
    if (!this.par) this.par = { gold: this.timeMax * 0.64, silver: this.timeMax * 0.82 };
  }
  tick(run, dt) {
    this.elapsed = (this.elapsed || 0) + dt;
    if (!this.timed) return false;
    this.timer -= dt;
    if (this.timer <= 0) {
      run.finishCall(false, 0, "Time's up");
      return true;
    }
    return false;
  }
}

// ---------------------------------------------------------------- delivery
export class DeliveryCall extends Call {
  constructor() {
    super();
    this.type = 'delivery';
    this.title = 'Express Delivery';
    this.brief = 'Grab the package and get it across town before the clock runs out.';
  }
  prepare(run, site) {
    this.start = site ? { x: site.x, y: site.y, z: site.z } : run.pickSpot(160, 360, 'any');
    return !!this.start;
  }
  begin(run) {
    const lvl = run.level;
    let dest = null;
    for (let i = 0; i < 30 && !dest; i++) dest = run.pickSpot(330 + lvl * 35, 520 + lvl * 60, 'any', this.start);
    if (!dest) dest = run.pickSpot(200, 700, 'any', this.start) || { x: this.start.x + 300, y: 0, z: this.start.z };
    this.dest = dest;
    const d = Math.hypot(dest.x - this.start.x, dest.z - this.start.z);
    this.fragile = lvl >= 2 && run.rnd() < 0.4;
    if (this.fragile) {
      this.title = 'Fragile Delivery';
      this.brief = 'Handle with care — every hit costs you 6 seconds.';
    }
    this.setTimer(run, d / (15 + lvl * 0.6) + 15 + dest.y / 9);
    this.beacons = [run.ents.spawnBeacon(dest.x, dest.y, dest.z, 0x7fdca4, 7)];
    this.target = { x: dest.x, y: dest.y + 1.5, z: dest.z };
    this.where = run.game.world.streets.describe(dest.x, dest.z);
    this.hp0 = run.player.hp;
    run.toast('Package secured', 'Deliver to ' + (this.where || 'the drop point'));
  }
  update(run, dt) {
    if (this.tick(run, dt)) return;
    const p = run.player;
    if (this.fragile && p.hp < this.hp0) {
      this.timer -= 6;
      run.toast('Package rattled', '-6 s');
    }
    this.hp0 = p.hp;
    const d = Math.hypot(p.pos.x - this.dest.x, p.pos.z - this.dest.z),
      dy = p.pos.y - 0.55 - this.dest.y;
    if (d < 11 && dy > -4 && dy < 40) run.finishCall(true, 900 + Math.round(this.timer * 55), 'Delivered');
  }
  progress() {
    return this.where ? 'To ' + this.where : 'Deliver the package';
  }
}

// ---------------------------------------------------------------- ring rush
export class RingsCall extends Call {
  constructor() {
    super();
    this.type = 'rings';
    this.title = 'Ring Rush';
    this.brief = 'Thread every ring in order. Each one adds a little time.';
  }
  prepare(run, site) {
    for (let i = 0; i < 12; i++) {
      const s = site || run.pickSpot(150, 340, 'street');
      if (!s) continue;
      const a = run.rnd() * TAU;
      const path = streetPath(run.game.world.streets, s.x, s.z, 480 + run.level * 70, run.rnd, Math.cos(a), Math.sin(a));
      if (!path) continue;
      this.path = path;
      this.start = { x: path.pts[0].x, y: 0, z: path.pts[0].z };
      return true;
    }
    return false;
  }
  begin(run) {
    const pts = samplePath(this.path, 46, 16 + run.level),
      city = run.game.world.city;
    // ring heights follow the skyline around each ring (with a seeded wave), so every one is in swinging reach
    const phase = run.rnd() * TAU,
      amp = 4 + run.rnd() * 6;
    this.rings = pts.slice(1).map((q, i) => {
      const local = city.maxHeightNear(q.x, q.z, 60);
      const y = clamp(Math.min(local * 0.7, 46) + Math.sin(i * 0.9 + phase) * amp, 12, Math.max(14, local - 4));
      return run.ents.spawnRing(q.x, y, q.z, q.yaw, 7.5);
    });
    this.i = 0;
    this.total = this.rings.length;
    if (this.rings[0]) this.rings[0].active = true;
    // target times come from the course length (each ring tops the clock up, so the clock alone says little)
    const len = 46 * this.total;
    this.par = { gold: len / 23, silver: len / 17.5 };
    this.setTimer(run, 13);
    this.timeMax = 20 * run.mods.timeMult;
    this.off = run.ents.on('ring', (r) => {
      if (r !== this.rings[this.i]) return;
      run.ents.removeRing(r);
      this.i++;
      this.timer = Math.min(this.timer + 3.4 * run.mods.timeMult, 20 * run.mods.timeMult);
      run.addScore(120, null);
      run.addFlow(4);
      run.game.audio.play('ring', 1, 1 + this.i * 0.04);
      if (this.rings[this.i]) this.rings[this.i].active = true;
    });
  }
  update(run, dt) {
    if (this.tick(run, dt)) return;
    const r = this.rings[this.i];
    if (!r) return run.finishCall(true, 700 + this.total * 40 + Math.round(this.timer * 40), 'Clean run');
    this.target = { x: r.pos.x, y: r.pos.y, z: r.pos.z };
  }
  cleanup(run) {
    if (this.off) this.off();
    for (const r of this.rings || []) run.ents.removeRing(r);
  }
  progress() {
    return `Rings ${this.i}/${this.total}`;
  }
}

// ---------------------------------------------------------------- signal sweep
export class SignalsCall extends Call {
  constructor() {
    super();
    this.type = 'signals';
    this.title = 'Signal Sweep';
    this.brief = 'Halcyon scattered tracker beacons over these blocks. Collect them all.';
  }
  begin(run) {
    const n = 9 + run.level * 2,
      city = run.game.world.city,
      streets = run.game.world.streets;
    this.items = [];
    let guard = 0;
    while (this.items.length < n && guard++ < 400) {
      const a = run.rnd() * TAU,
        r = 25 + run.rnd() * 105;
      let x = this.start.x + Math.cos(a) * r,
        z = this.start.z + Math.sin(a) * r;
      if (!run.game.world.isLand(x, z)) continue;
      let y;
      const h = city.heightAt(x, z);
      if (h > 0 && h < 75) y = h + 2.4;
      else if (h === 0) {
        const s = streets.nearest(x, z, 60);
        if (s) {
          x = s.x;
          z = s.z;
        }
        if (city.heightAt(x, z) > 0) continue;
        // floating signals only where there is something to swing up to them from; otherwise they sit at running height
        const reach = city.maxHeightNear(x, z, 80);
        y = reach < 14 ? 2.2 : Math.min(10 + run.rnd() * 30, reach * 0.8);
      } else continue;
      if (this.items.some((k) => Math.hypot(k.pos.x - x, k.pos.z - z) < 14)) continue;
      this.items.push(run.ents.spawnPickup('signal', x, y, z, 1));
    }
    this.total = this.items.length;
    this.got = 0;
    this.setTimer(run, 40 + this.total * 4.4);
    this.off = run.ents.on('pickup', (k) => {
      if (k.type === 'signal') {
        this.got++;
        run.addScore(90, null);
        run.addFlow(3);
      }
    });
  }
  update(run, dt) {
    if (this.tick(run, dt)) return;
    if (this.got >= this.total) return run.finishCall(true, 600 + this.total * 45 + Math.round(this.timer * 30), 'Area swept');
    // waypoint: nearest remaining signal
    let best = null,
      bd = 1e9;
    for (const k of this.items) {
      if (k.taken) continue;
      const d = k.pos.distanceTo(run.player.pos);
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    this.target = best ? { x: best.pos.x, y: best.pos.y, z: best.pos.z } : null;
  }
  cleanup(run) {
    if (this.off) this.off();
    for (const k of this.items || []) if (!k.taken) run.ents.removePickup(k);
  }
  progress() {
    return `Signals ${this.got}/${this.total}`;
  }
}

// ---------------------------------------------------------------- drone sweep
export class HuntCall extends Call {
  constructor() {
    super();
    this.type = 'hunt';
    this.title = 'Drone Sweep';
    this.brief = 'A Halcyon patrol is shaking down the block. Tap to strike them out of the sky.';
  }
  begin(run) {
    const n = 3 + Math.ceil(run.level * 0.9),
      city = run.game.world.city;
    this.drones = [];
    let guard = 0;
    while (this.drones.length < n && guard++ < 200) {
      const a = run.rnd() * TAU,
        r = 15 + run.rnd() * 70;
      const x = this.start.x + Math.cos(a) * r,
        z = this.start.z + Math.sin(a) * r;
      const h = city.heightAt(x, z);
      if (h > 90) continue;
      const y = Math.max(h + 7 + run.rnd() * 10, 16 + run.rnd() * 26);
      if (this.drones.some((d) => Math.hypot(d.pos.x - x, d.pos.z - z) < 12)) continue;
      this.drones.push(
        run.ents.spawnDrone(x, y, z, {
          hp: run.level >= 3 && run.rnd() < 0.2 + run.level * 0.08 ? 2 : 1,
          fireRate: Math.max(1.7, 3.6 - run.level * 0.28),
          coins: 3,
        }),
      );
    }
    this.total = this.drones.length;
    this.setTimer(run, 40 + this.total * 9);
  }
  update(run, dt) {
    if (this.tick(run, dt)) return;
    const alive = this.drones.filter((d) => !d.dead);
    this.left = alive.length;
    if (!alive.length) return run.finishCall(true, 800 + this.total * 120 + Math.round(this.timer * 25), 'Airspace clear');
    let best = alive[0],
      bd = 1e9;
    for (const d of alive) {
      const k = d.pos.distanceTo(run.player.pos);
      if (k < bd) {
        bd = k;
        best = d;
      }
    }
    this.target = best.pos;
  }
  cleanup(run) {
    for (const d of this.drones || []) if (!d.dead) run.ents.removeEnemy(d);
  }
  progress() {
    return `Drones ${this.total - (this.left ?? this.total)}/${this.total}`;
  }
}

// ---------------------------------------------------------------- hot pursuit
export class ChaseCall extends Call {
  constructor() {
    super();
    this.type = 'chase';
    this.title = 'Hot Pursuit';
    this.brief = 'A courier drone just lifted a package. Run it down and strike it three times.';
  }
  prepare(run, site) {
    for (let i = 0; i < 12; i++) {
      const s = site || run.pickSpot(120, 300, 'street');
      if (!s) continue;
      const p = run.player.pos,
        a = run.rnd() * TAU;
      const path = streetPath(
        run.game.world.streets,
        s.x,
        s.z,
        1500 + run.level * 180,
        run.rnd,
        site ? Math.cos(a) : s.x - p.x,
        site ? Math.sin(a) : s.z - p.z,
      );
      if (!path || path.length < 900) continue;
      this.path = path;
      this.start = { x: path.pts[0].x, y: 0, z: path.pts[0].z };
      return true;
    }
    return false;
  }
  begin(run) {
    const pts = samplePath(this.path, 24).map((q, i) => ({ x: q.x, y: 26 + Math.sin(i * 0.35) * 9, z: q.z }));
    // the thief must stay catchable: its top speed stays under the hero's swing speed at every level
    const speed = Math.min(19.5 + run.level * 1.3, 25);
    this.thief = run.ents.spawnDrone(pts[0].x, pts[0].y, pts[0].z, {
      kind: 'thief',
      hp: 3,
      path: pts,
      speed,
      maxSpeed: 29,
      tint: '#f5b83d',
      coins: 8,
      scale: 1.25,
    });
    this.setTimer(run, this.path.length / speed - 3);
    this.off = run.ents.on('pathEnd', (e) => {
      if (e === this.thief) run.finishCall(false, 0, 'It got away');
    });
    this.off2 = run.ents.on('enemyHit', (e) => {
      if (e === this.thief && !e.dead) {
        e.speed = Math.min(e.speed * 1.05, e.maxSpeed || 29);
        run.ents.dropCoins(e.pos.x, e.pos.y, e.pos.z, 3);
      }
    });
  }
  update(run, dt) {
    if (this.thief.dead) return run.finishCall(true, 1300 + Math.round(this.timer * 45), 'Package recovered');
    if (this.tick(run, dt)) return;
    this.target = this.thief.pos;
  }
  cleanup(run) {
    this.off && this.off();
    this.off2 && this.off2();
    if (this.thief && !this.thief.dead) run.ents.removeEnemy(this.thief);
  }
  progress() {
    return this.thief ? `Hits ${this.thief.maxHp - Math.max(0, this.thief.hp)}/${this.thief.maxHp}` : '';
  }
}

// ---------------------------------------------------------------- high ground
/** True when there is a tower a High Ground job could send you up from (x, z) (the same test the job itself uses). */
export function climbTargetNear(city, x, z) {
  let found = false;
  city.forNear(x, z, 520, (pr) => {
    if (found || pr.y1 < 85 || pr.style === 4) return;
    const d = Math.hypot(pr.cx - x, pr.cz - z);
    if (d < 120 || d > 1000) return;
    const top = city.heightAt(pr.cx, pr.cz);
    if (top > pr.y1 + 0.5 || top < pr.y1 - 0.5) return;
    found = true;
  });
  return found;
}

export class ClimbCall extends Call {
  constructor() {
    super();
    this.type = 'climb';
    this.title = 'High Ground';
    this.brief = 'Dispatch needs a relay planted on the tallest roof around. Get up there.';
  }
  prepare(run) {
    const p = run.player.pos,
      city = run.game.world.city;
    let best = null;
    city.forNear(p.x, p.z, 520, (pr) => {
      if (pr.y1 < 85 || pr.style === 4) return;
      const d = Math.hypot(pr.cx - p.x, pr.cz - p.z);
      if (d < 120) return;
      if (run.lastClimb && Math.hypot(pr.cx - run.lastClimb.x, pr.cz - run.lastClimb.z) < 60) return;
      const c = run.center;
      if (Math.hypot(pr.cx - c.x, pr.cz - c.z) > run.areaRadius * 1.25) return;
      // must actually be the top tier at its centre
      if (city.heightAt(pr.cx, pr.cz) > pr.y1 + 0.5 || city.heightAt(pr.cx, pr.cz) < pr.y1 - 0.5) return;
      const score = pr.y1 - d * 0.12 + run.rnd() * 60;
      if (!best || score > best.score) best = { score, pr };
    });
    if (!best) return false;
    const pr = best.pr;
    this.top = { x: pr.cx, y: pr.y1, z: pr.cz };
    run.lastClimb = this.top;
    // the call starts the moment it is accepted: the "start" is right where the player is
    this.start = null;
    this.instant = true;
    return true;
  }
  begin(run) {
    const p = run.player.pos,
      t = this.top;
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    this.setTimer(run, d / 15 + Math.max(0, t.y - p.y) / 9 + 16);
    this.beacons = [run.ents.spawnBeacon(t.x, t.y, t.z, 0xf5b83d, 7, 160)];
    this.target = { x: t.x, y: t.y + 1.5, z: t.z };
    const named = run.game.nearestNamed(t.x, t.z, 60);
    this.name = named ? named.n : null;
    this.h = Math.round(t.y);
    run.toast((this.name || 'Tower') + ' — ' + this.h + ' m', 'Wall-run straight up the side');
  }
  update(run, dt) {
    if (this.tick(run, dt)) return;
    const p = run.player,
      t = this.top;
    if (Math.hypot(p.pos.x - t.x, p.pos.z - t.z) < 9 && Math.abs(p.pos.y - 0.55 - t.y) < 4)
      run.finishCall(true, 900 + Math.round(t.y * 3) + Math.round(this.timer * 40), 'Relay planted');
  }
  progress() {
    return (this.name ? this.name : 'Rooftop') + ' · ' + this.h + ' m';
  }
}

// ---------------------------------------------------------------- boss
export class BossCall extends Call {
  constructor() {
    super();
    this.type = 'boss';
    this.title = 'District Boss';
    this.brief = 'Break its shield drones, then strike the core while it is exposed.';
    this.isBoss = true;
  }
  prepare(run) {
    const spec = run.chapter.boss;
    this.title = spec.name;
    this.brief = spec.title + ' — break the shield drones, then strike the core.';
    for (let i = 0; i < 30; i++) {
      const s = run.pickSpot(200, 420, 'street');
      if (s) {
        this.start = s;
        return true;
      }
    }
    const p = run.player.pos;
    this.start = { x: p.x, y: 0, z: p.z };
    return true;
  }
  begin(run) {
    const city = run.game.world.city,
      s = this.start;
    const y = clamp(city.maxHeightNear(s.x, s.z, 45) + 22, 55, 190);
    this.boss = run.ents.spawnBoss(run.chapter.boss, s.x, y, s.z, run.level);
    // a boss in a district with a medium of its own goes about in that medium's disguise (src/game/disguise.js)
    const medium = run.game.save.data.settings.media !== false && MEDIA.find((m) => m.district === run.chapter.id); // only with the district looks on
    if (medium && DISGUISES[medium.id]) this.disguise = new Disguise(this.boss, medium.id, !!run.game.reducedMotion);
    run.game.hud.showBoss(this.boss);
    run.game.audio.music('boss');
    this.off = run.ents.on('bossShield', (b, up) =>
      run.toast(up ? 'Shields restored' : 'Core exposed!', up ? 'Take out the shield drones again' : 'Strike it now'),
    );
    // the boss will not hang around forever: a generous clock, so a stalled fight ends instead of dragging on
    this.setTimer(run, 150 + run.level * 15);
  }
  update(run, dt) {
    this.disguise?.update(dt);
    if (this.boss.dead) return run.finishCall(true, 2500 + run.level * 400 + Math.round(this.timer * 20), 'District liberated');
    if (this.tick(run, dt)) return;
    const b = this.boss;
    if (b.vulnerable > 0) this.target = b.pos;
    else {
      let best = null,
        bd = 1e9;
      for (const sdr of b.shields) {
        if (sdr.dead) continue;
        const d = sdr.pos.distanceTo(run.player.pos);
        if (d < bd) {
          bd = d;
          best = sdr;
        }
      }
      this.target = best ? best.pos : b.pos;
    }
  }
  cleanup(run) {
    this.off && this.off();
    this.disguise?.dispose();
    this.disguise = null;
    run.game.hud.showBoss(null);
  }
  progress() {
    const b = this.boss;
    return !b ? '' : b.vulnerable > 0 ? `Core exposed ${Math.ceil(b.vulnerable)}s` : `Shield drones ${b.shields.filter((s) => !s.dead).length}`;
  }
}

export const CALLS = { delivery: DeliveryCall, rings: RingsCall, signals: SignalsCall, hunt: HuntCall, chase: ChaseCall, climb: ClimbCall, boss: BossCall };
