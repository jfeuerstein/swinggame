// A showdown: the district's flagship, head to head.
//
// Once the crew has out-delivered Halcyon in a district (src/game/campaign.js), its flagship comes out to settle it
// in a race rather than a fight: a run of stops across the district, one live at a time, each claimed by whoever
// gets there first.  Both set off for the live stop together, so winning one is a head start on the next.  Take
// most of them and the district is free.  The flagship flies like Halcyon's couriers, straight and steady above the
// roofs; every stop the courier claims pays, and strips a layer of its disguise (src/game/disguise.js) and a bar off
// its board.
import { clamp } from '../core/util.js';
import { MEDIA } from '../world/media.js';
import { DISGUISES, Disguise } from './disguise.js';
import { V_REF } from './dispatch.js';
import { ORDER } from './campaign.js';

const STOPS = [5, 5, 5, 7, 7, 7];
/** What a stop taken from the flagship pays, and winning the race (each a little more in the later districts). */
const STOP_PAY = 15,
  WIN_PAY = 50;
const REACH = 13,
  REACH_H = 34;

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
  }

  /** Lays out the route from where the courier stands: each stop a few hundred metres on from the last. */
  plan() {
    const r = this.run;
    let from = { x: r.player.pos.x, z: r.player.pos.z };
    for (let i = 0; i < this.K; i++) {
      let s = null;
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

  begin() {
    const r = this.run,
      p = r.player.pos,
      spec = r.chapter.boss;
    this.plan();
    // the flagship pulls up alongside, a little above
    const a = r.player.heading + Math.PI / 2;
    this.track.x = p.x + Math.cos(a) * 14;
    this.track.y = p.y + 10;
    this.track.z = p.z + Math.sin(a) * 14;
    const b = (this.boss = r.ents.spawnBoss(spec, this.track.x, this.track.y, this.track.z, r.level, { race: true, track: this.track }));
    b.maxHp = this.K;
    b.hp = this.K;
    // its disguise has a layer for every stop: the fake shields are what the layers count
    b.shields = Array.from({ length: Math.min(this.K, (spec.shields || 4) + 2) }, () => ({ dead: false }));
    const medium = this.game.save.data.settings.media !== false && MEDIA.find((m) => m.district === r.chapter.id);
    if (medium && DISGUISES[medium.id]) this.disguise = new Disguise(b, medium.id, !!this.game.reducedMotion);
    this.game.hud.showBoss(b);
    this.game.audio.music('boss');
    this.count = 3.2;
    this.game.hud.banner(spec.name, 'First to ' + this.need + ' of ' + this.K + ' stops frees ' + r.chapter.name, 'warn');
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
    const alt = Math.max(top + 16, a.y, st.y + 10, 45);
    const pts = [a, { x: a.x, y: alt, z: a.z }, { x: st.x, y: alt, z: st.z }, { x: st.x, y: st.y + 6, z: st.z }];
    const seg = [];
    for (let i = 1; i < pts.length; i++) seg.push(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z));
    this.path = { pts, seg, len: seg.reduce((x, y) => x + y, 0) };
    this.s = 0;
    if (this.pin) this.run.ents.removeBeacon(this.pin);
    this.pin = this.run.ents.spawnBeacon(st.x, st.y, st.z, 0xe8452c, 8, 140, 2);
  }

  update(dt) {
    if (this.done || !this.boss) return;
    this.disguise?.update(dt);
    if (this.count > 0) {
      const before = Math.ceil(this.count);
      this.count -= dt;
      const now = Math.ceil(this.count);
      if (now !== before && now > 0) {
        this.run.pop(String(now), '#f6ead0');
        this.game.audio.play('beep', 0.6);
      }
      if (this.count <= 0) {
        this.run.pop('GO!', '#f5b83d');
        this.game.audio.play('start');
        this._aim();
      }
      return;
    }
    // the flagship flies its route
    if (this.path) {
      this.s = Math.min(this.path.len, this.s + this.v * dt);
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
      r.pop(name + ' TAKES STOP ' + (this.live + 1), '#e8452c');
      g.audio.play('deny', 0.6);
    }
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

  waypoint() {
    if (this.done || !this.stops.length || this.live >= this.K) return null;
    const s = this.stops[this.live];
    return { x: s.x, y: s.y + 1.5, z: s.z, color: '#e8452c', addr: s.addr };
  }

  progress() {
    return 'Stop ' + Math.min(this.K, this.live + 1) + ' of ' + this.K + ' · you ' + this.mine + ' – ' + this.theirs;
  }

  cleanup() {
    this.disguise?.dispose();
    this.disguise = null;
    if (this.pin) this.run.ents.removeBeacon(this.pin);
    this.pin = null;
    this.game.hud.showBoss(null);
  }
}
