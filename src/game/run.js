// A "shift": one roguelite run through a district.  Sequences calls, keeps the
// Flow meter and score, hands out mod drafts and resolves into a summary.
import * as THREE from 'three';
import { mulberry32, clamp, TAU, hashStr } from '../core/util.js';
import { CALLS } from './calls.js';
import { rollDraft, MOD_BY_ID } from './mods.js';
import { xpForLevel, CHAPTERS } from './chapters.js';

const _UP = new THREE.Vector3(0, 1, 0);

export const FLOW_TIERS = [0, 20, 40, 60, 80];
export const MAX_STRIKES = 3;

export class Run {
  constructor(game, chapter, opts = {}) {
    this.game = game;
    this.chapter = chapter;
    this.opts = opts;
    this.player = game.player;
    this.ents = game.entities;
    this.save = game.save;
    this.roam = !!opts.roam;
    this.daily = opts.daily || null;
    this.seed = opts.seed !== undefined ? opts.seed : (Math.random() * 2 ** 31) | 0;
    this.rnd = mulberry32(this.seed);
    this.draftRnd = mulberry32(this.seed ^ 0x5bd1e995); // drafts roll their own dice, so where you went cannot change what you are offered
    this.level = chapter ? chapter.level : 1;
    this.center = chapter ? game.world.project(chapter.lat, chapter.lon) : { x: 0, z: 0 };
    this.areaRadius = chapter && !opts.roam ? chapter.radius : 1e9; // where calls may place things
    this.held = {};
    this.score = 0;
    this.coins = 0;
    this.flow = 0;
    this.tier = 1;
    this.strikes = 0;
    this.callIndex = 0;
    this.callsDone = 0;
    this.call = null;
    this.state = 'intro';
    this.stateT = 0;
    this.lastType = null;
    this.cleanCalls = 0;
    this.hpAtCall = 0;
    this.usedRevive = false;
    this.stat = { perfects: 0, drones: 0, maxFlow: 0, topSpeed: 0, distance: 0, time: 0, swings: 0, tricks: 0, bestChain: 0 };
    this.groundT = 0;
    this.lastSafe = this.player.pos.clone();
    this.safeT = 0;
    this.wingmanT = 0;
    this.over = false;
    this.result = null;
    this.popQueue = [];
    this.rebuild(true);
    this._hooks = [];
    this._wire();
    if (this.daily) {
      // the daily shift hands everyone the same two starting mods
      for (const m of rollDraft(this.draftRnd, 99, {}, 2, 1)) this.held[m.id] = 1;
      this.rebuild(true);
    }
  }

  // ------------------------------------------------------------------ build
  rebuild(full = false) {
    const { stats, mods } = this.save.build(this.held);
    const p = this.player,
      hpPct = p.stats ? p.hp / p.stats.maxHp : 1;
    this.mods = mods;
    p.stats = stats;
    p.hp = full ? stats.maxHp : Math.min(stats.maxHp, Math.max(p.hp, 1));
    if (full) p.dash = stats.dashCharges;
    this.ents.staticField = mods.staticField;
    this.baseSwingSpeed = stats.swingSpeed;
  }

  _wire() {
    const p = this.player,
      e = this.ents,
      g = this.game,
      on = (em, ev, fn) => this._hooks.push(em.on(ev, fn));
    on(p, 'release', (perfect, auto) => {
      this.stat.swings++;
      if (perfect) {
        this.stat.perfects++;
        this.addFlow(9);
        this.addScore(110, 'PERFECT', '#39c9bd');
        if (this.mods.perfectHeal) this.heal(this.mods.perfectHeal);
        if (this.mods.whiplash && p.dash < p.stats.dashCharges) {
          p.dash++;
          g.audio.play('tab', 0.3, 1.5);
        }
        g.audio.play('perfect', 0.7);
        g.cam.kick = 5;
        g.haptic(12);
      } else this.addFlow(auto ? 1 : 2);
    });
    on(p, 'attach', (diveTime) => {
      if (this.mods.pump) this.pumpN = Math.min(5 * this.mods.pump, (this.pumpN || 0) + 1); // Pump Action: speed for swings in a row
      if (diveTime > 0.7) {
        this.addFlow(4 + Math.min(8, diveTime * 3));
        this.addScore(60 + Math.round(diveTime * 70), 'DIVE CATCH', '#f5b83d');
        if (this.mods.meteor) {
          const v = p.vel,
            s = 1 + 0.12 * this.mods.meteor;
          v.x *= s;
          v.z *= s;
        }
      }
    });
    on(p, 'wallrun', () => {
      this.addFlow(3);
      this.addScore(40, null);
    });
    on(p, 'nearmiss', () => {
      this.addFlow(3);
      this.addScore(35, 'CLOSE', '#f6ead0');
    });
    on(p, 'vault', () => {
      this.addFlow(3);
      this.addScore(50, null);
    }); // a vault is part of a run: it counts, quietly
    on(p, 'launch', () => {
      this.addFlow(5);
      this.addScore(80, 'POINT LAUNCH', '#f6ead0');
    });
    on(p, 'mantle', () => {
      this.addFlow(1.5);
      this.addScore(20, null);
    });
    // the city's own surfaces: their points ride on the trick chain, and each keeps the Flow up
    for (const [ev, f] of [
      ['rail', 3],
      ['bounce', 2.5],
      ['whip', 5],
      ['wallKick', 2],
      ['climb', 2],
      ['skim', 2],
      ['roll', 2],
      ['stick', 3],
    ])
      on(p, ev, () => this.addFlow(f));
    // tricks: the chain is shown as it builds and paid out when the hero catches something
    const chainShow = () =>
      g.hud.trickChain(
        p.chain.map((c) => c.name),
        Math.round(p.chainPts * p.chain.length * this.tier),
        'open',
      );
    on(p, 'trick', (name, kind) => {
      chainShow();
      g.audio.play(kind === 'sig' ? 'twang' : 'dash', kind === 'sig' ? 0.5 : 0.3, 1.05 + 0.07 * Math.min(6, p.chain.length));
      g.haptic(6);
    });
    on(p, 'trickLink', chainShow);
    on(p, 'trickBank', (b) => {
      this.stat.tricks += b.names.length;
      this.stat.bestChain = Math.max(this.stat.bestChain, b.links);
      this.addFlow(Math.min(18, 2 + b.links * 3));
      const pts = Math.round(b.pts * this.mods.bankMult);
      const v = this.addScore(pts, null);
      if (pts >= 150) this.addCoins(Math.floor(pts / 150));
      g.hud.trickChain(b.names, v, 'bank');
      g.audio.play(b.links >= 3 ? 'perfect' : 'tierUp', 0.45, 1 + Math.min(0.4, b.links * 0.06));
      g.haptic(10);
      if (b.links >= 3) {
        g.impact(1);
        g.hitStop(0.06);
        g.letters.sfx('chain', p.pos);
      }
      if (b.links >= 2) g.snap(b.names.slice(-3).join(' · '), b.pts);
    });
    on(p, 'bail', (names) => {
      this.addFlow(-12, true);
      g.hud.trickChain(names, 0, 'bail');
      g.cam.addShake(0.5);
      g.audio.play('hurt', 0.4);
      g.haptic(30);
      g.letters.sfx('bail', p.pos);
    });
    on(p, 'dash', () => {
      if (this.mods.dashInvuln) p.invuln = Math.max(p.invuln, this.mods.dashInvuln);
    });
    on(p, 'land', (impact, roof, diveTime) => {
      if (diveTime > 0.6 && this.mods.shockwave) {
        const r = 13 + 4 * this.mods.shockwave;
        e.fx.burst(p.pos.x, p.pos.y, p.pos.z, 0xf6ead0, 40, 24, 0.7, 0.5, 2);
        for (const en of [...e.enemies]) if (!en.dead && en.pos.distanceTo(p.pos) < r + en.radius) e.damage(en, this.mods.shockwave, 'shockwave');
        g.cam.addShake(0.6);
      }
    });
    on(p, 'strikeHit', (t) => {
      if (!t || t.dead) return;
      e.damage(t, p.stats.strikeDamage, 'strike');
      this.addFlow(8);
      this.addScore(140, 'STRIKE', '#f5b83d');
      g.cam.addShake(0.5);
      g.haptic(20);
      g.hitStop(0.07);
      if (this.mods.chain) {
        let n = this.mods.chain;
        for (const o of [...e.enemies]) {
          if (n <= 0) break;
          if (o === t || o.dead || o.pos.distanceTo(t.pos) > 30) continue;
          if (o.type === 'boss' && o.vulnerable <= 0) continue;
          e.fx.burst(o.pos.x, o.pos.y, o.pos.z, 0xf6ead0, 18, 14, 0.5, 0.4, 0);
          e.damage(o, 1, 'chain');
          n--;
        }
      }
    });
    on(p, 'hurt', (amount) => {
      this.hurtThisCall = true;
      this.addFlow(-22, true);
      g.cam.addShake(0.8);
      g.hud.flashDamage();
      g.audio.play('hurt');
      g.haptic(40);
    });
    on(e, 'enemyDown', (en, why) => {
      if (why === 'boss' || why === 'cleanup') return;
      this.stat.drones++;
      if (this.mods.droneBounty) this.addCoins(this.mods.droneBounty);
      this.addFlow(6);
      this.addScore(en.type === 'boss' ? 1500 : 260, en.type === 'boss' ? 'BOSS DOWN' : 'DRONE DOWN', '#f08a3c');
      g.audio.play('explode');
      g.cam.addShake(en.type === 'boss' ? 1.2 : 0.4);
      if (en.type === 'boss') {
        g.impact(1);
        g.hitStop(0.12);
        g.letters.sfx('boss', en.pos || p.pos, 1.6);
        g.snap(this.chapter.boss.name + ' goes down!', 5000);
      }
    });
    on(e, 'pickup', (k) => {
      if (k.type === 'coin') {
        this.addCoins(k.loose !== undefined ? k.value * this.mods.dropMult : k.value);
        g.audio.play('coin', 0.5, 0.95 + Math.random() * 0.15);
      } else if (k.type === 'health') {
        this.heal(22);
        g.audio.play('heal');
        this.pop('+22 INTEGRITY', '#7fdca4');
      } else if (k.type === 'signal') g.audio.play('signal', 0.7);
      if (this.mods.pickupHeal && k.type !== 'health') this.heal(this.mods.pickupHeal * 0.5);
    });
    on(e, 'shot', () => g.audio.play('shot', 0.35));
    on(e, 'blocked', () => {
      this.pop('SHIELDED', '#39c9bd');
      g.audio.play('deny');
    });
  }

  /** True when there is land all round (x, z) at radius r: well away from the water's edge. */
  _dry(x, z, r) {
    const w = this.game.world;
    for (let k = 0; k < 8; k++) if (!w.isLand(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r)) return false;
    return true;
  }
  /** The unit direction from (x, z) with the most land ahead of it: the way back into the city. */
  _inland(x, z) {
    const w = this.game.world;
    let best = { x: 0, z: -1 },
      bs = -1;
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8,
        dx = Math.cos(a),
        dz = Math.sin(a);
      let n = 0;
      for (let r = 15; r <= 150; r += 15)
        if (w.isLand(x + dx * r, z + dz * r)) n++;
        else if (r <= 45) n -= 2;
      if (n > bs) {
        bs = n;
        best = { x: dx, z: dz };
      }
    }
    return best;
  }

  dispose() {
    for (const off of this._hooks) off();
    this._hooks = [];
    if (this.call) this.call.cleanup(this);
    this.ents.clear();
  }

  // ------------------------------------------------------------------ helpers
  get mult() {
    return this.tier;
  }

  addFlow(n, raw = false) {
    if (n > 0 && !raw) {
      n *= this.mods.flowGain;
      if (this.mods.adrenaline && this.player.hp < this.player.stats.maxHp * 0.35) n *= 1.5;
    }
    this.flow = clamp(this.flow + n, 0, 100);
    const t = 1 + Math.min(4, Math.floor(this.flow / 20));
    if (t !== this.tier) {
      if (t > this.tier) {
        this.game.audio.play('tierUp', 0.6, 0.9 + t * 0.08);
        this.game.hud.pulseFlow();
      }
      this.tier = t;
    }
    if (this.flow > this.stat.maxFlow) this.stat.maxFlow = this.flow;
  }

  addScore(n, label, color) {
    let k = this.tier;
    if (this.mods.highRoller && this.tier >= 5) k *= 1.5;
    if (this.mods.hotStreak) k *= 1 + 0.1 * this.cleanCalls;
    const v = Math.round(n * k);
    this.score += v;
    if (label) this.game.hud.pop(label, color, v);
    return v;
  }
  addCoins(n) {
    const v = n * this.mods.coinMult;
    if (this.roam) this.save.addCoins(v);
    else this.coins += v;
    return v;
  } // in the open city tips go straight to the wallet
  heal(n) {
    const p = this.player;
    p.hp = Math.min(p.stats.maxHp, p.hp + n);
  }
  pop(text, color = '#fff') {
    this.game.hud.pop(text, color);
  }
  toast(title, sub) {
    this.game.hud.toast(title, sub);
  }

  /**
   * A reachable spot inside the district, between minD and maxD metres from
   * `from` (default: the player).  kind: 'street' | 'roof' | 'any'.
   */
  pickSpot(minD, maxD, kind = 'any', from = null) {
    const w = this.game.world,
      c = this.center,
      R = this.areaRadius;
    // the daily measures from the district centre, so every player's calls land in the same places
    const o = from || (this.daily ? { x: c.x, z: c.z } : this.player.pos);
    for (let i = 0; i < 60; i++) {
      const a = this.rnd() * TAU,
        d = minD + this.rnd() * (maxD - minD);
      let x = o.x + Math.cos(a) * d,
        z = o.z + Math.sin(a) * d;
      if (Math.hypot(x - c.x, z - c.z) > R) {
        // bias back toward the district centre
        const bx = c.x - o.x,
          bz = c.z - o.z,
          bl = Math.hypot(bx, bz) || 1;
        x = o.x + (Math.cos(a) * 0.5 + (bx / bl) * 0.8) * d;
        z = o.z + (Math.sin(a) * 0.5 + (bz / bl) * 0.8) * d;
        if (Math.hypot(x - c.x, z - c.z) > R * 1.15) continue;
      }
      if (!w.isMainland(x, z) || w.media.isQuiet(x, z, 30)) continue; // never a call on quiet ground (memorials, burial grounds)
      const h = w.city.heightAt(x, z);
      const want = kind === 'any' ? (this.rnd() < 0.5 ? 'roof' : 'street') : kind;
      if (want === 'roof') {
        if (h < 8 || h > 110) continue;
        return { x, y: h, z };
      }
      const s = w.streets.nearest(x, z, 90);
      if (!s || s.seg.type !== 1) continue;
      if (w.city.heightAt(s.x, s.z) > 0 || !w.isMainland(s.x, s.z) || w.media.isQuiet(s.x, s.z, 30)) continue;
      // a street call needs buildings to swing from (the middle of Central Park has none)
      if (w.city.maxHeightNear(s.x, s.z, 92) < 20) continue;
      return { x: s.x, y: 0, z: s.z };
    }
    return null;
  }

  // ------------------------------------------------------------------ flow of a shift
  start() {
    const g = this.game;
    if (this.roam) {
      this.state = 'roam';
      return;
    }
    this.state = 'intro';
    this.stateT = 0;
    const ch = this.chapter,
      idx = CHAPTERS.indexOf(ch);
    // a shift opens like an issue: three panels (the district, tonight's trouble, who is on the line)
    if (g.letters.on)
      g.hud.opener([
        { kicker: this.daily ? 'Daily shift' : 'Issue #' + (idx + 1), head: ch.name, sub: ch.sub, tone: 'a' },
        { kicker: "Tonight's trouble", head: ch.boss.name, sub: ch.boss.title, tone: 'b' },
        { kicker: 'On the line', head: (g.avatar.suit && g.avatar.suit.name) || 'You', sub: ch.calls + ' calls + boss', tone: 'c' },
      ]);
    else g.hud.banner(ch.name.toUpperCase(), this.daily ? 'Daily Shift' : 'Shift ' + (this.save.data.stats.shifts + 1) + ' · ' + ch.calls + ' calls + boss');
  }

  _offer() {
    const ch = this.chapter;
    const isBoss = this.callIndex >= ch.calls;
    // the boss model streams in after boot; on the rare slow connection, hold the offer a moment until it lands
    if (isBoss && !this.ents.models.boss) {
      this.state = 'between';
      this.stateT = 0.4;
      return;
    }
    let call = null;
    if (isBoss) {
      call = new CALLS.boss();
      call.prepare(this);
    } else {
      for (let tries = 0; tries < 12 && !call; tries++) {
        let pool = ch.pool.filter((t) => t !== this.lastType);
        // a gentle first call on every shift
        if (this.callIndex === 0) pool = pool.filter((t) => t === 'delivery' || t === 'rings' || t === 'signals');
        const type = pool[Math.floor(this.rnd() * pool.length)];
        const c = new CALLS[type]();
        if (c.prepare(this)) call = c;
      }
      if (!call) {
        call = new CALLS.signals();
        call.start = { x: this.player.pos.x, y: 0, z: this.player.pos.z };
      }
    }
    this.call = call;
    this.lastType = call.type;
    this.hpAtCall = this.player.hp;
    this.hurtThisCall = false;
    const g = this.game;
    if (call.instant || !call.start) {
      this._begin();
      return;
    }
    this.state = 'travel';
    const s = call.start;
    this.startBeacon = this.ents.spawnBeacon(s.x, s.y, s.z, call.isBoss ? 0xe8452c : 0x39c9bd, 8);
    g.hud.toast((call.isBoss ? 'Boss inbound: ' : 'Incoming call: ') + call.title, call.brief);
    g.audio.play('call');
    this._coinTrail(s);
  }

  _coinTrail(s) {
    const p = this.player.pos,
      city = this.game.world.city;
    const d = Math.hypot(s.x - p.x, s.z - p.z),
      n = Math.min(10, Math.floor(d / 34));
    for (let i = 1; i < n; i++) {
      const x = p.x + ((s.x - p.x) * i) / n,
        z = p.z + ((s.z - p.z) * i) / n,
        h = city.heightAt(x, z);
      if (h > 95) continue;
      this.ents.spawnPickup('coin', x, Math.max(h + 3.5, 20 + Math.sin(i) * 6), z, 2);
    }
  }

  _begin() {
    const c = this.call;
    if (this.startBeacon) {
      this.ents.removeBeacon(this.startBeacon);
      this.startBeacon = null;
    }
    this.state = 'call';
    c.begin(this);
    this.game.hud.banner(c.title.toUpperCase(), c.isBoss ? this.chapter.boss.title : 'Call ' + (this.callIndex + 1) + ' of ' + this.chapter.calls);
    this.game.audio.play('start');
  }

  /** Open world: take a street job.  The layout is seeded by the job, so it is the same course every time. */
  startJob(site) {
    if (!this.roam || this.state !== 'roam') return false;
    const c = new CALLS[site.type]();
    // a job borrows the run's dice, area and level; they are handed back when it ends (or fails to start)
    this._roamCtx = { rnd: this.rnd, center: this.center, areaRadius: this.areaRadius, level: this.level, entsLevel: this.ents.level };
    this.rnd = mulberry32(hashStr(site.seed || site.id));
    this.center = { x: site.x, z: site.z };
    this.areaRadius = 1000;
    this.level = site.level;
    this.lastClimb = null;
    this.ents.level = site.level;
    if (!c.prepare(this, site)) {
      this._restoreRoam();
      return false;
    }
    if (!c.instant) c.start = { x: site.x, y: site.y, z: site.z };
    c.site = site;
    this.call = c;
    this.hpAtCall = this.player.hp;
    this.hurtThisCall = false;
    this.state = 'call';
    c.begin(this);
    this.game.hud.banner(c.title.toUpperCase(), c.brief);
    this.game.audio.play('start');
    return true;
  }

  _restoreRoam() {
    const k = this._roamCtx;
    if (!k) return;
    this.rnd = k.rnd;
    this.center = k.center;
    this.areaRadius = k.areaRadius;
    this.level = k.level;
    this.ents.level = k.entsLevel;
    this._roamCtx = null;
  }

  finishCall(ok, bonus = 0, label = '') {
    if (this.state !== 'call') return;
    const c = this.call,
      g = this.game;
    if (this.roam) {
      // a street job: medal by the time it took against the job's target times, then straight back to roaming
      c.cleanup(this);
      for (const en of [...this.ents.enemies]) this.ents.removeEnemy(en);
      this.call = null;
      this.state = 'roam';
      this._restoreRoam();
      this.areaRadius = 1e9;
      const t = c.elapsed || 0,
        par = c.par || { gold: 1e9, silver: 1e9 };
      const medal = !ok ? 0 : t <= par.gold ? 3 : t <= par.silver ? 2 : 1;
      if (ok) {
        this.addScore(bonus, null);
        this.addFlow(10);
        this.save.data.stats.calls++;
      } else this.addFlow(-20, true);
      this.lastJob = c;
      g.open.jobDone(c.site, medal, label, ok ? t : 0);
      return;
    }
    c.cleanup(this);
    this.callIndex++;
    this.state = 'outro';
    this.stateT = 0;
    this.lastOk = ok;
    if (ok) {
      this.callsDone++;
      if (this.player.hp >= this.hpAtCall && !this.hurtThisCall && this.mods.hotStreak) this.cleanCalls++; // only clean calls since Hot Streak was picked count
      const pts = this.addScore(bonus, null);
      const tips = Math.round(this.addCoins(30 + this.level * 10 + bonus / 80));
      g.hud.banner('' + (label || 'CALL COMPLETE').toUpperCase(), '+' + pts.toLocaleString() + ' pts · +' + tips + ' tips', 'good');
      g.audio.play('success');
      this.addFlow(10);
      if (c.isBoss) return this.end(true);
      // patch-up drop between calls, a few metres ahead (but never inside a wall) and within reach
      if (this.player.hp < this.player.stats.maxHp * 0.6) {
        const p = this.player.pos,
          city = g.world.city;
        let x = p.x + this.player.fx * 5,
          z = p.z + this.player.fz * 5;
        if (city.heightAt(x, z) > p.y - 0.5) {
          x = p.x;
          z = p.z;
        }
        this.ents.spawnPickup('health', x, Math.max(p.y + 1.5, city.heightAt(x, z) + 1.5), z);
      }
    } else {
      this.strikes++;
      g.hud.banner('' + (label || 'CALL FAILED').toUpperCase(), 'Strike ' + this.strikes + ' of ' + MAX_STRIKES, 'bad');
      g.audio.play('fail');
      this.addFlow(-30, true);
      if (c.isBoss || this.strikes >= MAX_STRIKES)
        return this.end(false, this.strikes >= MAX_STRIKES ? 'Three strikes — dispatch pulled you off shift' : 'The boss got away');
    }
    this.call = null;
  }

  pickMod(mod) {
    this.held[mod.id] = (this.held[mod.id] || 0) + 1;
    this.rebuild();
    if (mod.onPick) mod.onPick(this);
    this.game.audio.play('mod');
    this.state = 'between';
    this.stateT = 0;
  }

  // ------------------------------------------------------------------ update
  update(dt) {
    if (this.over) return;
    const p = this.player,
      g = this.game,
      w = g.world;
    this.stateT += dt;
    this.stat.time += dt;
    this.stat.distance += p.speed * dt;
    if (p.speed > this.stat.topSpeed) this.stat.topSpeed = p.speed;

    // --- Flow upkeep
    const moving = p.mode !== 'ground' && p.speed > 16;
    if (moving) this.addFlow(2.0 * dt);
    if (this.mods.tailwind && p.speed > 28) this.addFlow(2.2 * this.mods.tailwind * dt);
    let decay = 1.0;
    if (p.mode === 'ground') {
      this.groundT += dt;
      if (this.groundT > (p.onRoof ? 1.6 : 0.8)) decay += p.onRoof ? 4 : 9;
    } else this.groundT = 0;
    if (this.state === 'draft' || this.state === 'outro') decay = 0;
    this.addFlow(-decay * this.mods.flowDecay * (p.chain.length ? this.mods.chainDrain : 1) * dt, true);
    if (moving) this.score += p.speed * dt * 0.35 * this.tier;
    if (this.mods.regen && this.tier >= 3) this.heal(this.mods.regen * dt);
    if (p.mode === 'ground' || p.mode === 'wall') this.pumpN = 0;
    p.stats.swingSpeed = this.baseSwingSpeed * (this.mods.adrenaline && p.hp < p.stats.maxHp * 0.35 ? 1.2 : 1) + (this.tier - 1) * 1.2 + (this.pumpN || 0);

    // --- wingman drone
    if (this.mods.wingman) {
      this.wingmanT += dt;
      if (this.wingmanT >= this.mods.wingmanRate / this.mods.wingman) {
        let best = null,
          bd = 60;
        for (const e of this.ents.enemies) {
          if (e.dead || (e.type === 'boss' && e.vulnerable <= 0)) continue;
          const d = e.pos.distanceTo(p.pos);
          if (d < bd) {
            bd = d;
            best = e;
          }
        }
        if (best) {
          this.wingmanT = 0;
          this.ents.fx.burst(best.pos.x, best.pos.y, best.pos.z, 0xf6ead0, 14, 10, 0.5, 0.3, 0);
          this.ents.damage(best, 1, 'wingman');
          g.audio.play('zap', 0.5);
        }
      }
    }

    // --- tidy up coin lines left far behind (a long shift used to pile up hundreds of them)
    if (!this.roam && (this.cullT = (this.cullT || 0) - dt) <= 0) {
      this.cullT = 1;
      for (const k of this.ents.pickups) if (k.type === 'coin' && !k.taken && k.pos.distanceTo(p.pos) > 450) this.ents.removePickup(k);
    }

    // --- safety net: water and falling out of the world
    // A safe spot is ground with land all round it, not the last step before the river: rescued to the
    // edge of the quay, a player still holding would swing straight back in.
    this.safeT += dt;
    this.splashT = Math.max(0, (this.splashT || 0) - dt);
    if (p.mode === 'ground' && this.safeT > 0.5 && w.isLand(p.pos.x, p.pos.z) && this._dry(p.pos.x, p.pos.z, 22)) {
      this.safeT = 0;
      this.lastSafe.copy(p.pos);
    }
    if ((p.mode === 'ground' && p.pos.y < 1.5 && !w.isLand(p.pos.x, p.pos.z)) || p.pos.y < -5) {
      g.audio.play('splash');
      this.ents.fx.burst(p.pos.x, 0.5, p.pos.z, 0xf6ead0, 40, 12, 0.7, 0.8, 14);
      const again = this.splashT > 0;
      this.splashT = 15;
      const s = this.lastSafe,
        dir = this._inland(s.x, s.z);
      let x = s.x,
        y = s.y + 1.5,
        z = s.z;
      if (again) {
        // twice in a row: set down on a roof well inland instead of on the same quay
        const q = g.spawnAt(s.x + dir.x * 140, s.z + dir.z * 140);
        if (w.isLand(q.x, q.z)) {
          x = q.x;
          y = q.y + 0.3;
          z = q.z;
        }
      }
      const heading = Math.atan2(-dir.x, -dir.z); // facing the city, so a held thumb swings inland
      p.pos.set(x, y, z);
      p.vel.set(0, 0, 0);
      p.mode = 'air';
      p.airTime = 0;
      p.heading = heading;
      g.avatar.quat.setFromAxisAngle(_UP, heading);
      if (!again) p.hurt(12);
      p.invuln = 1.5;
      this.toast('Splash!', again ? 'Set down inland' : 'Fished out — stay over the island');
      g.cam.snap();
    }

    // --- death
    if (p.hp <= 0) {
      if (this.mods.revive && !this.usedRevive) {
        this.usedRevive = true;
        p.hp = p.stats.maxHp * 0.5;
        p.invuln = 2.5;
        this.toast('Second Wind', 'Back in the fight');
        g.audio.play('heal');
      } else if (this.roam) {
        // a knock-out in the city costs a little: the medics want paying (a hot dog beforehand is cheaper)
        const fee = Math.min(60, Math.floor(this.save.data.coins * 0.1));
        if (fee > 0) this.save.addCoins(-fee);
        p.hp = p.stats.maxHp;
        p.invuln = 2;
        if (this.state === 'call') this.finishCall(false, 0, 'Knocked out of the sky');
        this.toast('Patched up', fee > 0 ? 'The medics charged ' + fee + ' tips' : 'Back on your feet');
      } else return this.end(false, 'Suit integrity failed');
    }

    // --- shift state machine
    switch (this.state) {
      case 'intro':
        if (this.stateT > 2.2) this._offer();
        break;
      case 'travel': {
        // flying through the column over the marker counts — no need to land on it
        const s = this.call.start,
          d = Math.hypot(p.pos.x - s.x, p.pos.z - s.z),
          dy = p.pos.y - 0.55 - s.y;
        if (d < 13 && dy > -4 && dy < 55) this._begin();
        break;
      }
      case 'call':
        this.call.update(this, dt);
        break;
      case 'outro':
        if (this.stateT > 1.7) {
          if (this.lastOk) {
            this.state = 'draft';
            // the daily offers everyone the whole pool; a normal shift offers what your level has unlocked
            const choices = rollDraft(this.draftRnd, this.daily ? 99 : this.save.data.level, this.held, 3, this.cleanCalls * 0.08, this.player.stats);
            if (choices.length) g.openDraft(choices);
            else {
              this.state = 'between';
              this.stateT = 0;
            }
          } else {
            this.state = 'between';
            this.stateT = 0;
          }
        }
        break;
      case 'between':
        if (this.stateT > 0.9) this._offer();
        break;
      default:
        break;
    }
  }

  /** Current waypoint for the HUD. */
  waypoint() {
    if (this.state === 'travel' && this.call && this.call.start)
      return { x: this.call.start.x, y: this.call.start.y + 1.5, z: this.call.start.z, color: this.call.isBoss ? '#e8452c' : '#39c9bd' };
    if (this.state === 'call' && this.call && this.call.target)
      return { x: this.call.target.x, y: this.call.target.y, z: this.call.target.z, color: '#f5b83d' };
    if (this.roam && this.game.open) return this.game.open.roamWaypoint();
    return null;
  }

  // ------------------------------------------------------------------ end
  end(victory, reason = '') {
    if (this.over) return;
    this.over = true;
    // the run is finished: nothing left in it may keep shooting, scoring or failing behind the summary
    if (this.call) {
      this.call.cleanup(this);
      this.call = null;
    }
    for (const en of [...this.ents.enemies]) this.ents.removeEnemy(en);
    this.state = 'over';
    const d = this.save.data,
      ch = this.chapter;
    const score = Math.round(this.score);
    const coins = Math.round(this.coins + (victory ? (60 + this.level * 30) * this.mods.coinMult : 0));
    const xp = Math.round(score / 90 + this.callsDone * 40 + (victory ? 200 + this.level * 60 : 0));
    let stars = 0;
    if (victory) {
      stars = 1;
      if (score >= ch.stars[1]) stars = 2;
      if (score >= ch.stars[2] && this.strikes === 0) stars = 3;
    }
    // work on a copy: the daily shift must never change a district's record (or its first-clear reward)
    const rec = { stars: 0, best: 0, clears: 0, ...(d.chapters[ch.id] || {}) };
    const firstClear = victory && rec.clears === 0;
    const newBest = this.daily ? score > (d.daily[this.daily] || 0) : score > rec.best;
    rec.best = Math.max(rec.best, score);
    rec.stars = Math.max(rec.stars, stars);
    if (victory) rec.clears++;
    if (!this.daily) d.chapters[ch.id] = rec;
    else d.daily[this.daily] = Math.max(d.daily[this.daily] || 0, score);
    this.save.addCoins(coins);
    const unlocked = this.save.addXp(xp);
    if (firstClear && !this.daily) this.save.grantGear(ch.reward, unlocked);
    const s = d.stats;
    s.shifts++;
    s.calls += this.callsDone;
    s.drones += this.stat.drones;
    s.distance += this.stat.distance;
    s.perfects += this.stat.perfects;
    s.bestFlow = Math.max(s.bestFlow, this.stat.maxFlow);
    s.topSpeed = Math.max(s.topSpeed, this.stat.topSpeed);
    s.playTime += this.stat.time;
    this.save.commit();
    this.result = {
      victory,
      reason,
      score,
      coins,
      xp,
      stars,
      newBest,
      firstClear,
      unlocked,
      calls: this.callsDone,
      total: ch.calls + 1,
      stat: this.stat,
      held: { ...this.held },
      chapter: ch,
      daily: this.daily,
      level: d.level,
      xpNow: d.xp,
      xpNeed: xpForLevel(d.level),
      dailyBest: this.daily ? d.daily[this.daily] : 0,
    };
    this.game.onRunEnd(this);
  }
}

export function dailySeed(dateStr) {
  return hashStr('skyhook-daily-' + dateStr);
}
/** The daily changes at midnight UTC, so everyone everywhere plays the same shift on the same day. */
export function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
