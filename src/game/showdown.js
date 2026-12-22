// A showdown: the district's flagship, head to head.
//
// Once the crew has out-delivered Halcyon in a district (src/game/campaign.js), its flagship comes out to settle it
// in a race rather than a fight: a run of stops across the district, one live at a time, each claimed by whoever
// gets there first.  Both set off for the live stop together, so winning one is a head start on the next.  Take
// most of them and the district is free.  The flagship flies like Halcyon's couriers, straight and steady above the
// roofs; every stop the courier claims pays, and knocks a layer of boards off it (src/game/boards.js) and a bar off
// its board. Each flagship has a rule of its own (RULES below) that changes how its race plays.
import { Vector3 } from 'three';
import { clamp } from '../core/util.js';
import { Boards } from './boards.js';
import { V_REF } from './dispatch.js';
import { ORDER } from './campaign.js';

const STOPS = [5, 5, 5, 7, 7, 7];
/** What a stop taken from the flagship pays, and winning the race (each a little more in the later districts). */
const STOP_PAY = 15,
  WIN_PAY = 50;
const REACH = 13,
  REACH_H = 34;

/**
 * Each flagship races by a rule of its own, so the six showdowns play differently:
 *   (none)    a straight race, and the one it is worth learning to knock the flagship about in (Midtown, the first)
 *   dark      no marker on screen: the stop is a searchlight on the skyline (the bearing on the card still points)
 *   high      every stop is on a tall roof, and the flagship cruises higher and quicker to reach it
 *   jam       the avenues are jammed: on foot in the street a courier barely moves
 *   interest  every stop it takes makes it quicker; every stop you take slows it
 *   rain      a downpour for the whole race: slick walls, heavy air
 */
export const RULES = {
  midtown: { name: 'Opening night', text: 'A straight race. Knock it and it loses its place' },
  chelsea: { name: 'High line', text: 'Every stop is a tall roof', high: true },
  downtown: { name: 'Gridlock', text: 'The streets are jammed. Stay off them', jam: true },
  fidi: { name: 'Compound interest', text: 'Each stop it takes makes it quicker', interest: true },
  uptown: { name: 'Storm front', text: 'Rain, and no marker. Follow the searchlight', rain: true, dark: true },
  harlem: { name: 'The whole board', text: 'Jammed streets, rain, and it gets quicker', jam: true, rain: true, interest: true },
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
    this.track = { x: 0, y: 0, z: 0 };
    this.path = null;
    this.s = 0;
    this.v = V_REF * (0.92 + 0.035 * this.L);
    this.rule = RULES[run.chapter.id] || {};
    if (this.rule.high) this.v *= 1.06;
    this.pace = 1; // the rubber band: the flagship eases off when it is far ahead and pushes when it is far behind
  }

  /** Lays out the route from where the courier stands: each stop a few hundred metres on from the last. */
  plan() {
    const r = this.run;
    let from = { x: r.player.pos.x, z: r.player.pos.z };
    for (let i = 0; i < this.K; i++) {
      let s = null;
      for (let tries = 0; tries < (this.rule.high ? 40 : 20) && !s; tries++) {
        s = this.rule.high ? this._highRoof(from) : r.pickSpot(260, 440, 'any', from);
        if (s && this.stops.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 150)) s = null;
      }
      if (!s && this.rule.high) s = r.pickSpot(260, 440, 'any', from);
      if (!s) s = { x: from.x + 300 * Math.cos(i), y: 0, z: from.z + 300 * Math.sin(i) };
      s.addr = this.game.world.streets.describe(s.x, s.z) || '';
      s.owner = null;
      this.stops.push(s);
      from = s;
    }
  }

  /** A roof of 70 m or more, 260-440 m on from `from` (the High line). */
  _highRoof(from) {
    const r = this.run,
      w = this.game.world,
      c = r.center;
    for (let i = 0; i < 30; i++) {
      const a = r.rnd() * Math.PI * 2,
        d = 260 + r.rnd() * 180,
        x = from.x + Math.cos(a) * d,
        z = from.z + Math.sin(a) * d;
      if (Math.hypot(x - c.x, z - c.z) > r.areaRadius * 1.1 || !w.isMainland(x, z)) continue;
      const h = w.city.heightAt(x, z);
      if (h >= 70 && h < 330) return { x, y: h, z };
    }
    return null;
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

  _aim() {
    // the flagship's route to the live stop: up clear of the roofs, across, down onto it
    const city = this.game.world.city,
      a = { ...this.track },
      st = this.stops[this.live];
    const dx = st.x - a.x,
      dz = st.z - a.z,
      d = Math.hypot(dx, dz),
      n = Math.max(1, Math.ceil(d / 20));
    let top = 0;
    for (let i = 0; i <= n; i++) top = Math.max(top, city.maxHeightNear(a.x + (dx * i) / n, a.z + (dz * i) / n, 12));
    const alt = Math.max(top + (this.rule.high ? 24 : 10), st.y + 10, 45);
    // it climbs on the slant and comes down on the slant, so it stays in the same sky as a courier on the swing
    // rather than standing on its tail; the slants are short enough that the roofs under them are cleared
    const k1 = Math.min(0.3, Math.max(0, alt - a.y) / Math.max(1, d) / 1.5),
      k2 = Math.min(0.25, Math.max(0, alt - st.y) / Math.max(1, d) / 1.5);
    const pts = [a, { x: a.x + dx * k1, y: alt, z: a.z + dz * k1 }, { x: st.x - dx * k2, y: alt, z: st.z - dz * k2 }, { x: st.x, y: st.y + 6, z: st.z }];
    const seg = [];
    for (let i = 1; i < pts.length; i++) seg.push(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z));
    this.path = { pts, seg, len: seg.reduce((x, y) => x + y, 0) };
    this.s = 0;
    if (this.pin) this.run.ents.removeBeacon(this.pin);
    // Lights out: the stop is a searchlight on the skyline, tall enough to steer by from anywhere in the district
    this.pin = this.run.ents.spawnBeacon(st.x, st.y, st.z, 0xff705c, this.rule.dark ? 11 : 8, this.rule.dark ? 320 : 140, 2);
  }

  update(dt) {
    this.game.cam.closer = this.game.avatar.ready = this.count > 0; // the face-off is held close, with the courier on their feet
    if (this.done || !this.boss) return;
    this.boards?.update(dt);
    if (this.boss && !this.target) this.target = { key: 'boss', pos: this.boss.pos, r: 5, knock: () => this._knock() };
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
    // the rubber band: measured in seconds to the stop, the flagship eases off when it is more than a few seconds
    // ahead and pushes a little when it is behind, so the race stays in sight without being handed over
    const st0 = this.stops[this.live],
      pp = this.run.player.pos;
    const mine = (Math.hypot(st0.x - pp.x, st0.z - pp.z) + Math.abs(st0.y - pp.y) * 0.5) / V_REF,
      theirs = this.path ? (this.path.len - this.s) / this.v : 0,
      lead = mine - theirs;
    const want = lead > 4 ? 0.9 : lead < -4 ? 1.07 : 1;
    this.pace += (want - this.pace) * Math.min(1, dt * 0.8);
    this.mineT = mine;
    this.theirT = theirs;
    this._hum();
    this.run.knocker.update(dt, this.knocked === this.live ? [] : [this.target]);
    // the flagship flies its route (unless it has just been hit: it wallows for a moment, shaking it off)
    if (this.down > 0) {
      this.down -= dt;
      this.boss.spin = Math.max(0, this.down) * 0.4;
    } else if (this.path) {
      this.s = Math.min(this.path.len, this.s + this.v * this.pace * dt);
      let s = this.s,
        i = 0;
      const P = this.path;
      while (i < P.seg.length - 1 && s > P.seg[i]) s -= P.seg[i++];
      const a = P.pts[i],
        b = P.pts[i + 1],
        k = clamp(P.seg[i] > 0 ? s / P.seg[i] : 1, 0, 1);
      this.track.x = a.x + (b.x - a.x) * k;
      this.track.y = a.y + (b.y - a.y) * k;
      this.track.z = a.z + (b.z - a.z) * k;
      if (this.s >= P.len) return this._claim('them');
    }
    const p = this.run.player.pos,
      st = this.stops[this.live];
    const dx = p.x - st.x,
      dz = p.z - st.z,
      dy = p.y - 0.55 - st.y;
    if (dx * dx + dz * dz < REACH * REACH && dy > -4 && dy < REACH_H) this._claim('me');
  }

  /** Hit at speed, a flagship loses a few seconds: once for every stop. */
  _knock() {
    const r = this.run;
    this.knocked = this.live;
    this.down = 3.2;
    this.boss.flash = 0.3;
    r.addCoins(8);
    this.game.hud.toast(r.chapter.boss.name + ' knocked back', 'Three seconds: go');
  }

  _claim(who) {
    const st = this.stops[this.live],
      r = this.run,
      g = this.game,
      b = this.boss,
      name = r.chapter.boss.name;
    st.owner = who;
    if (who === 'me') {
      this.mine++;
      b.hp = Math.max(0, b.hp - 1);
      const sh = b.shields.find((s) => !s.dead);
      if (sh) sh.dead = true;
      b.flash = 0.4;
      r.addFlow(14);
      r.addCoins(STOP_PAY + 5 * this.L);
      r.pop('STOP ' + (this.live + 1) + ' YOURS', '#39c9bd');
      g.audio.play('success', 0.7);
      g.haptic(25);
      g.cam.addShake(0.4);
    } else {
      this.theirs++;
      r.pop(name + ' TAKES STOP ' + (this.live + 1), '#ff705c');
      g.audio.play('deny', 0.6);
    }
    // Compound interest: the flagship banks every stop it takes, and loses a little for each one you take
    if (this.rule.interest) this.v *= who === 'me' ? 0.97 : 1.07;
    this.live++;
    if (this.mine >= this.need) return this._finish(true);
    if (this.theirs >= this.need || this.live >= this.K) return this._finish(this.mine > this.theirs);
    g.hud.toast(this.mine + ' – ' + this.theirs, 'Next stop: ' + (this.stops[this.live].addr || 'the red pin'));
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

  waypoint() {
    if (this.done || this.count > 0 || !this.stops.length || this.live >= this.K) return null;
    const s = this.stops[this.live];
    return { x: s.x, y: s.y + 1.5, z: s.z, color: '#ff705c', addr: s.addr, hidden: !!this.rule.dark };
  }

  progress() {
    return 'Stop ' + Math.min(this.K, this.live + 1) + ' of ' + this.K;
  }

  cleanup() {
    this.game.cam.closer = this.game.avatar.ready = false;
    this.run.player.knockAt = null;
    this.game.audio.drone(0);
    this.boards?.dispose();
    this.boards = null;
    if (this.pin) this.run.ents.removeBeacon(this.pin);
    this.pin = null;
  }
}
