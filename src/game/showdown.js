// A showdown: the district's flagship, head to head.
//
// Once the crew has made enough deliveries in a district (src/game/campaign.js), its flagship comes out to settle it
// in a race rather than a fight: a run of stops across the district, one live at a time, each claimed by whoever
// gets there first.  Take most of them and the district is free.  The flagship flies as Halcyon's couriers do
// (src/game/racer.js), down the same streets as the courier and just in front of them, filling the road; every stop the
// courier claims pays, and knocks a layer of boards off it (src/game/boards.js) and a bar off its board.  It presses
// harder for every stop it is behind and gets careless when it is ahead (PRESS), so most races go to the last stop or
// the one before.  Each flagship has a rule of its own (RULES below) that changes how its race plays.
import { Vector3 } from 'three';
import { clamp } from '../core/util.js';
import { Boards } from './boards.js';
import { ORDER, RANK, district, isFreed, rulesOf } from './campaign.js';
import { Racer, asFlown } from './racer.js';
import { hitWorth, WRECK } from './knock.js';
import { Approach, wallOn } from './approach.js';

const STOPS = [5, 5, 5, 7, 7, 7];
/** What a stop taken from the flagship pays, and winning the race (each a little more in the later districts). */
const STOP_PAY = 15,
  WIN_PAY = 50;
const REACH = 13,
  REACH_H = 34;
/** What each flagship is good for, as the crow flies (m/s: a courier never stops between stops, so more than a drone);
 * how much more for every stop it is behind (and less for every one it is ahead), and how much it eases off for each
 * time it has already won this race. */
const PACE = [23.6, 26.5, 25.1, 24.6, 25.3, 23.6],
  PRESS = 0.12,
  LEAD = 30, // the most a stop won or lost is worth on the way to the next (metres): each is a race of its own
  AGAIN = 0.04,
  TRIED = 6, // (for having come within this many seconds of it at one stop, or won one)
  STIFFER = [0.024, 0.07]; // ...and how much quicker one comes back for every time it has been beaten: while a rank brings a rule, and past that (campaign.js RANK)

/**
 * Each flagship races by a rule of its own, so the six showdowns play differently:
 *   (none)    a straight race, and the one it is worth learning to knock the flagship about in (Midtown, the first)
 *   dark      no marker on screen: the stop is a searchlight on the skyline (the bearing on the card still points)
 *   high      every stop is on a tall roof, and the flagship cruises higher and quicker to reach it
 *   jam       the avenues are jammed: on foot in the street a courier barely moves
 *   interest  every stop it takes makes it quicker; every stop you take slows it
 *   rise      it gets quicker with every stop, whoever takes it: the last race is won at the last door
 *   press     how much harder it goes for every stop it is behind, where that is not PRESS
 *   rain      a downpour for the whole race: slick walls, heavy air
 */
export const RULES = {
  midtown: { name: 'Opening night', text: 'A straight race. Knock it and it loses its place' },
  chelsea: { name: 'High line', text: 'Every stop is up on a roof', high: true },
  downtown: { name: 'Gridlock', text: 'The streets are jammed. Stay off them', jam: true },
  fidi: { name: 'Compound interest', text: 'Each stop it takes makes it quicker', interest: true, press: 0.08 },
  uptown: { name: 'Storm front', text: 'Rain, and no marker. Follow the searchlight', rain: true, dark: true },
  harlem: { name: 'The whole board', text: 'Jammed streets, rain, and it gets quicker', jam: true, rain: true, rise: 0.03, press: 0.2 },
};

const AHEAD = 25, // how far in front of the courier the flagship waits for the start, and how high over them
  OVER = 6,
  DROP = 34;
/**
 * Puts the courier, before the camera settles, where the flagship can come down in front of them in plain view: a spot on
 * the roof they stand on and a way to face, with open air ahead, room for the camera behind, and no tank or plant between.
 */
export function faceOff(game) {
  const p = game.player,
    { city, render } = game.world,
    roof = city.heightAt(p.pos.x, p.pos.z),
    things = [], // what stands on the roofs round about: x, z, half its width, its top
    hit = {};
  for (const m of render.live.values()) {
    const { tanks = [], roof: parts = [] } = m.userData || {};
    for (let i = 0; i < tanks.length; i += 4) things.push([tanks[i], tanks[i + 1], 2, tanks[i + 2] + 7]);
    for (let i = 0; i < parts.length; i += 10) things.push([parts[i + 1], parts[i + 2], Math.max(parts[i + 5], parts[i + 7]) / 2, parts[i + 3] + parts[i + 6]]);
  }
  city.forNear(p.pos.x, p.pos.z, 30, (b) => {
    if (city.roofPlant && !b.clutter) for (const f of city.roofPlant.on(b)) things.push([f.x, f.z, Math.max(f.L, f.W) / 2 + 0.4, f.y + 5]);
  });
  const near = things.filter((t) => Math.hypot(t[0] - p.pos.x, t[1] - p.pos.z) < 60 && t[3] > roof);
  let best = -1e9,
    to = null;
  for (let s = 0; s < 17; s++) {
    const r = s ? (s < 9 ? 7 : 14) : 0,
      x = p.pos.x + Math.cos(s * 0.785) * r,
      z = p.pos.z + Math.sin(s * 0.785) * r;
    if (r && city.heightAt(x, z) !== roof) continue;
    for (let i = 0; i < 24; i++) {
      const a = p.heading + (i / 24) * Math.PI * 2,
        dx = -Math.sin(a),
        dz = -Math.cos(a),
        y = p.pos.y + 1.5;
      let score = city.maxHeightNear(x + dx * AHEAD, z + dz * AHEAD, 9) < p.pos.y + OVER - 7 ? 400 : 0;
      score += city.raycast(x, y, z, dx, 0.12, dz, 300, hit, false) ? Math.min(200, hit.t) : 200;
      score += 14 * (city.raycast(x, y, z, -dx, 0.3, -dz, 10, hit, false) ? hit.t : 10);
      // nothing standing between them and any part of it
      for (const side of [-6, -3, 3, 6]) {
        const lx = dx * AHEAD - dz * side,
          lz = dz * AHEAD + dx * side,
          l = Math.hypot(lx, lz);
        if (city.raycast(x, y, z, lx / l, 0.07, lz / l, l + 4, hit, false)) score -= 120;
      }
      if (Math.abs(city.heightAt(x - dx * 8, z - dz * 8) - roof) > 0.5) score -= 260; // the camera over this same roof, not out past its edge
      for (const [tx, tz, half, top] of near) {
        const on = (tx - x) * dx + (tz - z) * dz, // along the line of sight from nine metres back to the flagship, and off it
          off = Math.abs((tx - x) * dz - (tz - z) * dx) - half;
        if (on > -10 && on < AHEAD + 6 && off < (on < 1 ? 1.6 : 1.5 + (on / AHEAD) * 8) && top > roof + (on < 1 ? 1 : 0.4 + on * 0.12))
          score -= on < 4 ? 500 : 160;
      }
      if (score > best) (best = score), (to = [x, z, a]);
    }
  }
  p.reset(to[0], p.pos.y, to[1], to[2]);
  game.avatar.quat.setFromAxisAngle(new Vector3(0, 1, 0), to[2]);
  game.cam.snap();
}

export class Showdown {
  constructor(run) {
    this.run = run;
    this.game = run.game;
    this.L = Math.max(1, ORDER.indexOf(run.chapter.id) + 1);
    this.K = STOPS[this.L - 1] || 5;
    this.need = Math.floor(this.K / 2) + 1;
    this.stops = [];
    this.live = 0;
    this.mine = 0;
    this.theirs = 0;
    this.started = false;
    this.done = false;
    this.count = 0;
    this.log = [];
    this.track = { x: 0, y: 0, z: 0 };
    this.racer = null;
    this.approach = new Approach(run.game.world); // what is in front of the live stop
    const rec = district(run.save, run.chapter.id);
    this.again = isFreed(run.save, run.chapter.id); // it has come back for a free district: a rematch,
    this.rank = rec.rank || 0; // a little quicker for every one it has lost, and by the rule the shifts there have picked up
    this.rule = RULES[run.chapter.id] || {};
    if (this.rank) {
      const a = this.rule,
        b = RULES[run.chapter.id === 'harlem' ? 'chelsea' : rulesOf(run.save, run.chapter.id)[0]];
      this.rule = run.chapter.id === 'midtown' ? b : { ...a, ...b, name: a.name + ' and ' + b.name.toLowerCase(), text: a.text + '. ' + b.text };
    }
    // what it is good for, as the crow flies (m/s)
    this.v =
      PACE[this.L - 1] *
      (1 - AGAIN * Math.min(3, rec.tries || 0)) *
      (1 + STIFFER[0] * Math.min(RANK.max, this.rank) + STIFFER[1] * Math.max(0, this.rank - RANK.max)); // (the rule it picks up is most of what makes it harder)
  }

  /** Whether it was raced for: a stop won, or one lost by little.  (Standing still is no way to get a slower one.) */
  get tried() {
    return this.log.some((s) => s.who === 'me' || s.by < TRIED);
  }

  /** Lays out the route from where the courier stands: each stop a few hundred metres on from the last. */
  plan() {
    const r = this.run;
    let from = { x: r.player.pos.x, z: r.player.pos.z };
    for (let i = 0; i < this.K; i++) {
      let s = null;
      if (this.rule.high) s = this._highRoof(from);
      for (let tries = 0; tries < 20 && !s; tries++) {
        s = r.pickSpot(260, 440, 'any', from);
        if (s && this.stops.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 150)) s = null;
      }
      if (!s) s = { x: from.x + 300 * Math.cos(i), y: 0, z: from.z + 300 * Math.sin(i) };
      s.addr = this.game.world.streets.describe(s.x, s.z) || '';
      s.owner = null;
      this.stops.push(s);
      from = s;
    }
  }

  /** A roof of 70 m or more, 260-440 m on from `from` (the High line), or the tallest there is where none of them is that tall. */
  _highRoof(from) {
    const r = this.run,
      w = this.game.world,
      c = r.center;
    let best = null;
    for (let i = 0; i < 400; i++) {
      const a = r.rnd() * Math.PI * 2,
        d = 260 + r.rnd() * (i < 200 ? 180 : 320),
        x = from.x + Math.cos(a) * d,
        z = from.z + Math.sin(a) * d;
      if (Math.hypot(x - c.x, z - c.z) > r.areaRadius * 1.1 || !w.isMainland(x, z)) continue;
      const h = w.city.heightAt(x, z);
      if (h >= 330 || (best && h <= best.y) || this.stops.some((q) => Math.hypot(q.x - x, q.z - z) < 150)) continue;
      best = { x, y: h, z };
      if (h >= 70) break;
    }
    return best && best.y > 12 ? best : null;
  }

  begin() {
    const r = this.run,
      p = r.player.pos,
      spec = r.chapter.boss;
    this.plan();
    // the flagship comes down out of the sky in front of the courier and looks them over
    const a = this.game.cam.yaw;
    this.at = { x: p.x - Math.sin(a) * AHEAD, y: p.y + OVER, z: p.z - Math.cos(a) * AHEAD };
    Object.assign(this.track, this.at, { y: this.at.y + DROP });
    const b = (this.boss = r.ents.spawnBoss(spec, this.track.x, this.track.y, this.track.z, r.level, { race: true, track: this.track }));
    b.yaw = a; // facing them
    b.maxHp = this.K;
    b.hp = this.K;
    // it wears a layer of boards for every stop: these stand-in shields are what the layers count
    b.shields = Array.from({ length: Math.min(this.K, (spec.shields || 4) + 2) }, () => ({ dead: false }));
    this.boards = new Boards(b, r.chapter.id);
    this.game.audio.music('boss');
    this.count = 3.2;
  }

  /** The next stop goes live: the flagship is off for it from wherever it is. */
  _aim() {
    const from = { ...this.track },
      st = this.stops[this.live],
      p = this.run.player.pos,
      mine = asFlown(p, st),
      crow = clamp(asFlown(from, st), mine - LEAD, mine + LEAD),
      wall = wallOn(this.game.world, p, st),
      press = (this.rule.press || PRESS) * (this.mine - this.theirs);
    this.racer = new Racer(this.game.world, from, st, crow / (this.v * (1 + press)) + 0.6 + wall, {
      from,
      grid: 0,
      lane: 2,
      over: 6,
      level: 24,
      wide: 13,
      wall,
      theirs: crow,
    });
    this.racer.go(this.log.length ? 0 : Math.max(0, this.run.mods.droneDelay || 0)); // Head Start, Kenji: off the first stop, and no other
    this.far = Math.max(60, Math.hypot(st.x - from.x, st.z - from.z), Math.hypot(st.x - p.x, st.z - p.z)); // the strip's scale (src/ui/hud.js)
    if (this.pin) this.run.ents.removeBeacon(this.pin);
    // Lights out: the stop is a searchlight on the skyline, tall enough to steer by from anywhere in the district
    this.pin = this.run.ents.spawnBeacon(st.x, st.y, st.z, 0x39c9bd, this.rule.dark ? 11 : 8, this.rule.dark ? 320 : 140, 1);
  }

  update(dt) {
    this.game.cam.closer = this.game.avatar.ready = this.count > 0; // the face-off is held close, with the courier on their feet
    if (this.done || !this.boss) return;
    this.boards?.update(dt);
    if (this.boss && !this.target)
      this.target = {
        key: 'boss',
        pos: this.boss.pos,
        r: 5,
        reach: 46,
        brace: (s) => this.racer.brace(s),
        knock: (by, square) => this._knock(by, square),
        worth: (square) => this._worth(square),
      };
    if (this.count > 0) {
      const before = Math.ceil(this.count);
      this.count -= dt;
      const now = Math.ceil(this.count),
        in_ = clamp((3.2 - this.count) / 1.1, 0, 1);
      this.track.y = this.at.y + DROP * (1 - in_) ** 3 + Math.sin(this.count * 2.4) * 0.35 * in_;
      if (now !== before && now > 0) {
        this.game.hud.countdown(String(now));
        this.game.audio.play('beep', 0.6);
      }
      if (this.count <= 0) {
        this.game.hud.countdown('Go', this.rule.name);
        this.game.audio.play('start');
        this._aim();
      }
      return;
    }
    this._hum();
    this.run.knocker.update(dt, this.knocked === this.live ? [] : [this.target]);
    // the flagship flies its way to the stop (unless it has just been hit: it wallows for a moment, shaking it off)
    this.run.player.doorFor = this.stops[this.live];
    this.racer.round = this.approach.update(dt, this.run.player.pos, this.stops[this.live], this.racer.wall);
    const there = this.racer.update(dt, this.run.player.pos, this.run.player.vel, this.face);
    this.boss.spin = Math.max(this.racer.down, this.racer.wobble) * 0.4;
    this.run.lunge.update(dt, this.racer, this.boss);
    this.run.wake.update(dt, this.racer, this.boss);
    Object.assign(this.track, this.racer.pos);
    this.game.cam.rival = this.racer.phase === 'race' ? this.racer.pos : null;
    if (there) return this._claim('them');
    const passed = this.racer.passed(this.run.player.pos);
    if (passed && !(this.run.sayT > 0)) {
      this.run.say(passed > 0 ? 'In front' : 'It’s past you', passed);
      this.game.audio.play(passed > 0 ? 'dash' : 'deny', passed > 0 ? 0.5 : 0.3, passed > 0 ? 1.2 : 1.3);
    }
    const p = this.run.player.pos,
      st = this.stops[this.live];
    const dx = p.x - st.x,
      dz = p.z - st.z,
      dy = p.y - 0.55 - st.y;
    if (dx * dx + dz * dz < REACH * REACH && dy > -4 && dy < REACH_H) this._claim('me');
  }

  _worth(square) {
    return hitWorth(this.racer, square, this.run.mods.bumper ? WRECK : 0);
  }
  /** Hit with a boost, a flagship loses a few seconds: once for every stop. */
  _knock(by, square = true) {
    const r = this.run;
    this.knocked = this.live;
    const down = this._worth(square);
    this.racer.knock(down, by && { x: by.x * 0.4, z: by.z * 0.4 }); // (it is a big thing to send anywhere)
    this.boss.flash = 0.3;
    r.addCoins(8);
    this.game.hud.toast(r.chapter.boss.name + (square ? ' hit square' : ' clipped'), '+' + down + ' s: go');
  }

  _claim(who) {
    const st = this.stops[this.live],
      r = this.run,
      g = this.game,
      b = this.boss;
    st.owner = who;
    this.log.push({ who, by: Math.abs(this.racer.gauge(r.player.pos)) }); // (what each stop was won or lost by, for the report)
    this.run.player.doorFor = null;
    if (who === 'me') {
      this.run.player.doorDone();
      this.mine++;
      b.hp = Math.max(0, b.hp - 1);
      const sh = b.shields.find((s) => !s.dead);
      if (sh) sh.dead = true;
      b.flash = 0.4;
      r.addFlow(14);
      r.addCoins(STOP_PAY + 5 * this.L);
      r.say('Stop ' + (this.live + 1) + ' is yours', 1);
      r.relay(); // Relay
      g.audio.play('success', 0.7);
      g.haptic(25);
      g.cam.addShake(0.4);
    } else {
      this.theirs++;
      r.say('Stop ' + (this.live + 1) + ' is theirs', -1); // (whose is on the sign: with its name in it this ran off the edge)
      g.audio.play('deny', 0.6);
    }
    // Compound interest: the flagship banks every stop it takes, and loses a little for each one you take
    if (this.rule.interest) this.v *= who === 'me' ? 0.97 : 1.04; // (and it still eases off when it is ahead: at more than that, the first two stops decided the rest)
    if (this.rule.rise) this.v *= 1 + this.rule.rise;
    this.live++;
    if (this.mine >= this.need) return this._finish(true);
    if (this.theirs >= this.need || this.live >= this.K) return this._finish(this.mine > this.theirs);
    this._aim();
  }

  _finish(won) {
    this.done = true;
    const r = this.run,
      g = this.game,
      b = this.boss;
    if (this.pin) r.ents.removeBeacon(this.pin);
    this.pin = null;
    if (won) {
      g.impact(1);
      g.hitStop(0.12);
      g.letters.sfx('boss', b.pos, 1.6);
      r.ents.fx.burst(b.pos.x, b.pos.y, b.pos.z, 0xf5b83d, 60, 30, 0.9, 0.9, 4);
      g.audio.play('explode');
      g.snap(r.chapter.boss.name + ' beaten to the door', 5000);
      r.ents.removeEnemy(b);
      r.addCoins(WIN_PAY + 25 * this.L); // the district's custom, won outright
    }
    this.cleanup();
    r.endShowdown(won, won ? '' : r.chapter.boss.name + ' won the race ' + this.theirs + ' – ' + this.mine);
  }

  /** The flagship's propellers, heard where it is: louder than a courier drone. */
  _hum() {
    const g = this.game,
      c = g.camera.position,
      t = this.track,
      d = Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z);
    if (d > 340) return g.audio.drone(0);
    const a = Math.atan2(t.x - c.x, -(t.z - c.z)) + g.cam.yaw,
      near = 1 - d / 340;
    g.audio.drone(Math.min(1, near * near * 1.4), Math.sin(a), 0.85);
  }

  /** Which way the courier faces, for the flagship to keep in front of one who is hardly moving. */
  get face() {
    const f = (this._face ||= { x: 0, z: 0 }),
      p = this.run.player;
    f.x = p.fx;
    f.z = p.fz;
    f.climb = p.mode === 'wall' && p.wallKind === 'up';
    f.wall = p.mode === 'wall' ? p.wallN : null;
    return f;
  }
  /** Seconds the courier is ahead by on the way to the live stop (less than nothing: behind). */
  get margin() {
    return this.racer ? this.racer.margin : 0;
  }

  /** How far along each of them is to the live stop, 0..1, as the crow flies. */
  along(who) {
    const st = this.stops[this.live],
      p = this.run.player.pos,
      lead = who === 'me' || !this.racer ? 0 : this.racer.margin * this.racer.par; // (the flagship's place is the number on the sign, in metres)
    return st && this.far ? clamp(1 - (Math.hypot(st.x - p.x, st.z - p.z) + lead) / this.far, 0, 1) : 0;
  }

  waypoint() {
    if (this.done || this.count > 0 || !this.stops.length || this.live >= this.K) return null;
    const s = this.stops[this.live];
    return { x: s.x, y: s.y + 1.5, z: s.z, color: '#39c9bd', addr: s.addr, hidden: !!this.rule.dark };
  }

  progress() {
    return 'Stop ' + Math.min(this.K, this.live + 1) + ' of ' + this.K;
  }

  cleanup() {
    this.game.cam.closer = this.game.avatar.ready = false;
    this.game.cam.rival = null;
    const p = this.run.player;
    p.knockAt = p.knockFull = p.lungeAt = p.doorFor = p.doorAt = null;
    this.game.audio.drone(0);
    this.boards?.dispose();
    this.boards = null;
    if (this.pin) this.run.ents.removeBeacon(this.pin);
    this.pin = null;
  }
}
