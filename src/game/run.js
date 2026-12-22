// A run: a dispatch shift in a district (src/game/dispatch.js), a showdown with its flagship (src/game/showdown.js),
// or the open city.  Keeps the Flow meter and the pay, hands out mod drafts, applies the bag's handling and
// the street's gridlock to the hero, and resolves into a summary (and the district's deliveries: src/game/campaign.js).
// There is no points score: a shift is measured in what it paid.  The moves feed Flow, which is a tank with a leak: it
// raises the tips while it is full, and a boost with no charge left burns some of it.
import * as THREE from 'three';
import { mulberry32, clamp, fmtFull, TAU, hashStr } from '../core/util.js';
import { CALLS } from './calls.js';
import { rollDraft, MOD_BY_ID, modsOf, RUSH } from './mods.js';
import { xpForLevel, CHAPTERS, CHAPTER_BY_ID } from './chapters.js';
import { Dispatch, SHIFT_TIME, RAIN, GALE } from './dispatch.js';
import { Showdown } from './showdown.js';
import { recordShift, bankPending, free, raise, need, ranked, wonMods, RANK, district, isFreed, tickRaid, ORDER } from './campaign.js';
import { CARRY_NONE } from './packages.js';
import { Lunge } from './lunge.js';
import { Knocker } from './knock.js';
import { TOOLS, TOOL_BY_ID } from './gear.js';

const _UP = new THREE.Vector3(0, 1, 0);

export const FLOW_TIERS = [0, 20, 40, 60, 80];
/** What being out on a job adds to the swing (m/s).  (It came with the Flow once, so a boost burned out of it cost speed as
 * well as pay and was never worth it.) */
const WARM = 2.4;
/** What Flow leaks a second, at each tier: the fuller it is, the more it takes to keep it there. */
const LEAK = [0.8, 1.6, 2.6, 3.7, 5];
/** What three other mods cost at a draft, the first time in a shift: a tenth of what it has made, and at least this many tips. */
const FIRST_BLOT = 150; // metres of colour left round the courier when Halcyon takes the rest
/** XP per tip of a shift's pay.  Calibrated with tools/test/shift.js against the points a shift used to score: over
 * the finished shifts of eight seeds, points/90 came to about 2.6 per tip of delivery pay, so a finished shift gives
 * about the XP it did (a poor one a little less: its points came from swinging about, not from deliveries). */
export const XP_PER_TIP = 2.6;

/** The Flow a banked trick chain adds: more for a longer, richer chain (src/player/move_tricks.js values each link). */
export const bankFlow = (pts) => Math.round(Math.min(20, 2 + pts / 100));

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
    this.held = Object.fromEntries((opts.mods || []).map((id) => [id, 1])); // what was packed before setting off (src/ui/menus.js pack)
    this.kit = this.daily ? dailyKit(this.seed) : null; // the daily flies on the day's tools, not your own (and no knack)
    this.start0 = { x: this.player.pos.x, y: this.player.pos.y, z: this.player.pos.z }; // where the shift began
    this.coins = 0; // what this run has paid so far (in the open city tips go straight to the wallet instead)
    this.flow = 0;
    this.tier = 1;
    this.callIndex = 0;
    this.callsDone = 0;
    this.call = null;
    this.state = 'intro';
    this.quick = !!opts.quick; // a flagship raced again there and then: no more ceremony than a count of three
    this.stateT = 0;
    this.lastType = null;
    this.stat = { perfects: 0, maxFlow: 0, topSpeed: 0, distance: 0, time: 0, swings: 0, tricks: 0, bestChain: 0 };
    this.groundT = 0;
    this.lastSafe = this.player.pos.clone();
    this.safeT = 0;
    this.over = false;
    this.result = null;
    this.popQueue = [];
    this.frame = 0;
    this.rebuild(true);
    this._hooks = [];
    this._wire();
    this.knocker = this.roam ? null : new Knocker(this); // Halcyon's machines can be hit (src/game/knock.js)
    this.lunge = this.roam ? null : new Lunge(this); // ...and have something of their own to try (src/game/lunge.js)
    // what kind of run this is: the open city, a showdown, or (anything else) a dispatch shift
    this.dispatch = !this.roam && !opts.showdown ? new Dispatch(this, opts) : null;
    if (this.daily) {
      // the daily shift hands everyone the same two starting mods
      for (const m of rollDraft(this.draftRnd, 99, {}, 2, 1, this.player.stats)) this.held[m.id] = 1;
      this.rebuild(true);
      if (this.mods.rush) this.dispatch.cutClock(RUSH);
    }
    if (this.dispatch?.rain) this.rebuild(true);
    this.showdown = opts.showdown ? new Showdown(this) : null;
    this.player.carry = CARRY_NONE;
    // a boost with no charge left burns Flow, if there is enough of it (the open city's boosts are free of it)
    this.player.fuel = this.roam ? null : () => this._burn();
    this.gifts = []; // what regulars have given the courier this run (dispatch.js _keepsake)
    this.sayT = 0; // seconds the middle of the screen is taken for (say)
    this.hush = 0; // seconds the HUD's move signs keep quiet for, while something big is on the page
    this.ink = []; // the blots of colour this run's deliveries have won back (src/world/media.js splash)
    // The first shift of a save is when Halcyon comes: the city is in full colour until then.  A courier who has not
    // had the basics yet gets them first, over that city, with nothing on the clock (states 'lesson' and 'fall').
    this.fall = !!this.dispatch && !this.daily && this.save.data.fell === false && !/[?&]held=/.test(globalThis.location?.search || '');
    this.prologue = this.fall && !this.save.data.settings.tutorialDone && (this.save.data.settings.tutorialStep || 0) < 3;
  }
  /** The page is kept nearly bare: before the first order has come (the lesson, the fall), and until it is delivered. */
  get bare() {
    return this.state === 'lesson' || this.state === 'fall' || !!this.dispatch?.lead;
  }

  // ------------------------------------------------------------------ build
  rebuild(full = false) {
    const { stats, mods } = this.save.build(this.held, this.kit);
    const p = this.player;
    if (this.dispatch?.rain)
      mods.coinMult += RAIN.pay; // a wet shift pays for itself (whole-shift bonuses add up, they do not multiply)
    else if (this.dispatch?.rule.storm) mods.coinMult += GALE;
    if (this.dispatch?.rule.gale) (mods.tail *= 1.9), (mods.head *= 1.4); // Storm front, on a dry day
    this.mods = mods;
    p.stats = stats;
    if (full) p.dash = stats.dashCharges;
    this.baseSwingSpeed = stats.swingSpeed;
    this.baseRunSpeed = stats.runSpeed;
    const fx = this.game.fx;
    if (fx) {
      fx.tail = mods.tail;
      fx.head = mods.head;
    }
  }

  _wire() {
    const p = this.player,
      e = this.ents,
      g = this.game,
      on = (em, ev, fn) => this._hooks.push(em.on(ev, fn));
    // a move is a word in the air and some Flow; a run of the same one folds into a single word ("PERFECT ×3")
    on(p, 'release', (perfect, auto) => {
      this.stat.swings++;
      if (perfect) {
        this.stat.perfects++;
        this.addFlow(8);
        this.dispatch?.did('perfect');
        g.hud.pop('PERFECT', '#39c9bd', true);
        if (this.mods.whiplash && p.dash < p.stats.dashCharges) {
          p.dash++;
          g.audio.play('tab', 0.3, 1.5);
        }
        g.audio.play('perfect', 0.7);
        g.cam.kick = 5;
        g.haptic(12);
      } else if (!auto) this.addFlow(1.5);
    });
    on(p, 'attach', (diveTime) => {
      if (this.mods.pump) this.pumpN = Math.min(8, (this.pumpN || 0) + 1); // Pump Action: speed for swings in a row
      if (diveTime > 0.7) {
        this.addFlow(4 + Math.min(8, diveTime * 3));
        this.dispatch?.did('dive');
        g.hud.pop('DIVE CATCH', '#f5b83d', true);
        if (this.mods.meteor) {
          const v = p.vel,
            s = 1.33;
          v.x *= s;
          v.z *= s;
          p.rush(3, 12);
        }
      }
    });
    on(p, 'dash', () => this.knocker?.dashed());
    on(p, 'wallrun', () => {
      this.addFlow(3);
      this.dispatch?.did('wallrun');
    });
    on(p, 'nearmiss', () => {
      this.addFlow(3);
      g.hud.pop('CLOSE', '#f6ead0', true);
    });
    on(p, 'vault', () => this.addFlow(3)); // a vault is part of a run: it counts, quietly
    on(p, 'launch', (door) => {
      if (door) return; // (off the line to a door: the delivery is the news)
      this.addFlow(5);
      g.hud.pop('POINT LAUNCH', '#f6ead0', true);
    });
    on(p, 'mantle', () => this.addFlow(1.5));
    on(p, 'bounce', () => this.mods.lift && (p.dash = Math.min(p.stats.dashCharges, p.dash + 1))); // High Bounce
    // the city's own surfaces: they ride on the trick chain, and each keeps the Flow up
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
    // tricks: the chain is shown as it builds, with the Flow it will bank when the hero catches something
    const chainShow = () =>
      g.hud.trickChain(
        p.chain.map((c) => c.name),
        Math.round(bankFlow(p.chainPts * p.chain.length) * this.mods.flowGain),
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
      // a banked chain is Flow, and Flow is the tier: bigger tips
      const v = this.addFlow(bankFlow(b.pts)),
        D = this.dispatch;
      if (D && D.bag.length) {
        const n = b.tricks - (b.paid || 0); // (some may have been counted at a door on the way)
        for (let i = 0; i < n; i++) D.did('trick');
        if (this.mods.showboat) this.addCoins(this.mods.showboat * n); // Showboat
      }
      g.hud.trickChain(b.names, Math.round(v), 'bank');
      g.audio.play(b.links >= 3 ? 'perfect' : 'tierUp', 0.45, 1 + Math.min(0.4, b.links * 0.06));
      g.haptic(10);
      if (b.links >= 3) {
        g.impact(1);
        g.letters.sfx('chain', p.pos);
      }
      if (b.links >= 2) g.snap(b.names.slice(-3).join(' · '), b.pts);
    });
    // the bag feels everything the hero does (src/game/packages.js)
    on(p, 'roll', () => (this._rollF = this.frame));
    on(p, 'land', (impact) => this.dispatch?.onLand(impact, this._rollF === this.frame));
    on(p, 'wallHit', (v) => this.dispatch?.onKnock(clamp((v - 14) / 10, 0.3, 1.5)));
    on(p, 'bail', () => this.dispatch?.onBail());
    on(p, 'trickDenied', () => g.hud.hintOnce('Too heavy for tricks: a bulky package flies straight', 1.8, 30, 3));
    on(p, 'bail', (names) => {
      this.addFlow(-12, true);
      g.hud.trickChain(names, 0, 'bail');
      g.cam.addShake(0.5);
      g.audio.play('hurt', 0.4);
      g.haptic(30);
      g.letters.sfx('bail', p.pos);
    });
    // a knock (a splash, a clip): no health to lose, so the package takes the hit, and the Flow
    on(p, 'hurt', () => {
      this.dispatch?.onKnock(1);
      this.addFlow(-22, true);
      g.cam.addShake(0.8);
      g.hud.flashDamage();
      g.audio.play('hurt');
      g.haptic(40);
    });
    on(e, 'pickup', (k) => {
      if (k.type === 'coin') {
        this.addCoins(k.loose !== undefined ? k.value * this.mods.dropMult : k.value);
        g.audio.play('coin', 0.5, 0.95 + Math.random() * 0.15);
      } else if (k.type === 'signal') g.audio.play('signal', 0.7);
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
    this.dispatch?.dispose();
    this.showdown?.cleanup();
    this.player.carry = CARRY_NONE;
    this.player.fuel = null;
    this.ents.clear();
  }

  // ------------------------------------------------------------------ helpers
  get mult() {
    return this.tier;
  }

  /** Adds to the Flow meter (gains scaled by the build's Flow gain unless `raw`); returns what was added. */
  addFlow(n, raw = false) {
    if (n > 0 && !raw) n *= this.mods.flowGain;
    this.flow = clamp(this.flow + n, 0, 100);
    const t = 1 + Math.min(4, Math.floor(this.flow / 20));
    if (t !== this.tier) {
      if (t > this.tier) this.game.audio.play('tierUp', 0.6, 0.9 + t * 0.08);
      this.tier = t;
    }
    if (this.flow > this.stat.maxFlow) this.stat.maxFlow = this.flow;
    return n;
  }

  /** Pays for a boost out of the Flow: false when there is not enough. */
  _burn() {
    if (this.flow < this.mods.burn) return false;
    this.addFlow(-this.mods.burn, true);
    this.stat.burns = (this.stat.burns || 0) + 1;
    this.pop('BURN', '#f5b83d');
    return true;
  }

  addCoins(n) {
    const v = n * this.mods.coinMult;
    if (this.roam) this.save.addCoins(v);
    else this.coins += v;
    return v;
  } // in the open city tips go straight to the wallet
  pop(text, color = '#fff') {
    this.game.hud.pop(text, color);
  }
  /** The race's own news, in the middle of the screen where nothing else is said: `way` 1 theirs, -1 the drone's. */
  say(text, way = 0, sub = '') {
    this.sayT = sub ? 1.4 : 1;
    this.game.hud.race(text, way, sub);
  }
  toast(title, sub) {
    this.game.hud.toast(title, sub);
  }

  /** Can (x, y, z) be flown into?  Not a light well or a yard walled in all round: open air three ways out of eight. */
  _open(x, y, z) {
    const hit = (this._hit ||= {});
    let n = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      if (!this.game.world.city.raycast(x, y + 9, z, Math.cos(a), 0, Math.sin(a), 38, hit, false)) n++;
    }
    return n >= 3;
  }

  /**
   * A reachable spot inside the district, between minD and maxD metres from
   * `from` (default: the player).  kind: 'street' | 'roof' | 'any'.  `rnd`: the dice (default: the run's own).  `top`: the
   * highest roof it may be on.  `ahead`: the way to look (an angle), rather than all round.
   */
  pickSpot(minD, maxD, kind = 'any', from = null, rnd = this.rnd, top = 110, ahead = null) {
    const w = this.game.world,
      c = this.center,
      R = this.areaRadius;
    const o = from || this.player.pos;
    for (let i = 0; i < 60; i++) {
      const a = ahead === null ? rnd() * TAU : ahead + (rnd() - 0.5) * 2.4,
        d = minD + rnd() * (maxD - minD);
      let x = o.x + Math.cos(a) * d,
        z = o.z + Math.sin(a) * d;
      if (Math.hypot(x - c.x, z - c.z) > R) {
        // bias back toward the district centre, at the same distance (a shorter hop than asked for is an order the
        // drone cannot time: most of its path would be the climb over the roofs and back down)
        const bx = c.x - o.x,
          bz = c.z - o.z,
          bl = Math.hypot(bx, bz) || 1,
          ux = Math.cos(a) * 0.5 + (bx / bl) * 0.8,
          uz = Math.sin(a) * 0.5 + (bz / bl) * 0.8,
          ul = Math.hypot(ux, uz) || 1;
        x = o.x + (ux / ul) * d;
        z = o.z + (uz / ul) * d;
        if (Math.hypot(x - c.x, z - c.z) > R * 1.15) continue;
      }
      if (!w.isMainland(x, z) || w.media.isQuiet(x, z, 30)) continue; // never a call on quiet ground (memorials, burial grounds)
      const h = w.city.heightAt(x, z);
      const want = kind === 'any' ? (rnd() < 0.5 ? 'roof' : 'street') : kind;
      if (want === 'roof') {
        if (h < 8 || h > top || !this._open(x, h, z)) continue;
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
    this.state = this.prologue ? 'lesson' : 'intro';
    this.stateT = 0;
    if (this.prologue) return; // no panels: straight onto the line
    const ch = this.chapter,
      { got, freed, rank = 0 } = district(this.save, ch.id),
      of = need(ch.id, freed);
    // a shift opens on its place: the district, and a line on what stands in the way
    const mins = Math.round(SHIFT_TIME / 60) + ' minutes',
      sd = this.showdown;
    if (sd && this.quick) return;
    if (sd)
      return g.hud.opener({
        kicker: 'Showdown',
        head: ch.boss.name,
        sub: [
          'First to ' + sd.need + ' of ' + sd.K + ' stops ' + (sd.again ? 'makes it ' + ranked(ch.name, rank + 1) : 'frees ' + ch.name),
          sd.purse ? fmtFull(sd.purse) + ' tips on it, and ' + fmtFull(sd.purse * RANK.back) + ' if you win' : '',
          sd.rule.name ? sd.rule.name + '. ' + sd.rule.text : '',
        ].filter(Boolean),
      });
    if (this.save.data.fell === false) return g.hud.opener({ kicker: 'First shift', head: ch.name, sub: 'Somebody is waiting for a package.' });
    g.hud.opener({
      kicker: this.daily
        ? 'Daily shift'
        : this.dispatch.rain
          ? 'Rain shift'
          : got >= of
            ? ch.boss.name + ' is waiting'
            : got + ' of ' + of + ' deliveries' + (freed ? ' to a rematch' : ''),
      head: this.daily ? ch.name : ranked(ch.name, rank),
      sub: this.kit
        ? [
            mins + ' with ' + this.kit.map((id) => TOOL_BY_ID[id].name).join(' and '),
            [this.dispatch.rain && 'Rain: quicker drones, a fifth more pay', this.dispatch.rule.name].filter(Boolean).join('. '),
            Object.keys(this.held)
              .map((id) => MOD_BY_ID[id].name)
              .join(' and '),
          ]
        : this.dispatch.rule.name
          ? [mins + ', then the last call', this.dispatch.rule.name + '. ' + this.dispatch.rule.text]
          : mins + ', then the last call. Beat the drones to the door.',
    });
  }

  /**
   * Halcyon takes the city: the colour drains out of every district, the last of it running in toward the courier and
   * stopping round their feet.  Once per save, and saved at once (it has happened, however the shift goes).
   */
  _fall() {
    const g = this.game,
      d = this.save.data,
      id = this.chapter.id,
      p = this.player.pos,
      m = g.world.media;
    this.state = 'fall';
    this.stateT = 0;
    this.hush = 3.4;
    this.fall = false;
    d.fell = true;
    district(this.save, id).ink = [[Math.round(p.x), Math.round(p.z), FIRST_BLOT]];
    this.save.commit();
    m.setHeld(ORDER.filter((q) => q !== id && !isFreed(this.save, q)));
    m.drain(id, p.x, p.z, FIRST_BLOT);
    g.boards?.setHeld(m.held);
    g.hud.banner('Halcyon Air', 'Every delivery in New York, now by drone', 'bad');
    g.audio.play('bigboom', 0.55, 0.7);
    g.haptic(40);
    g.cam.addShake(0.35);
  }

  /** A mod draft (a dispatch shift offers one before it starts and as deliveries go in: dispatch.js DRAFTS). */
  offerDraft() {
    const choices = this._draw();
    if (!choices.length) return false;
    this.state = 'draft';
    this.game.openDraft(choices);
    return true;
  }
  _draw() {
    return rollDraft(
      this.draftRnd,
      this.daily ? 99 : this.save.data.level,
      this.held,
      3,
      this.callsDone * 0.04,
      this.player.stats,
      [
        ...(this.dispatch && this.dispatch.clock < 110 ? ['rush'] : []), // (an hour's rush needs an hour to cut)
        ...(this.mods.bumper ? ['bumper'] : []), // (the Cat Bell does it already)
      ],
      this.daily ? null : wonMods(this.save),
    );
  }

  insuredLeft() {
    return this.mods.insure - (this.claims || 0);
  }
  /** Insurance: a race lost that costs nothing.  True when there was some left. */
  insured(title) {
    if (this.insuredLeft() <= 0) return false;
    this.claims = (this.claims || 0) + 1;
    this.game.hud.banner(title, 'Insured: it costs you nothing', 'warn');
    this.game.audio.play('deny');
    return true;
  }
  /** A race lost, or a package broken: said, with what it cost, and it takes some of the Flow with it. */
  setback(title, sub) {
    const g = this.game;
    g.hud.banner(title, sub, 'bad');
    g.audio.play('fail');
    g.haptic(40);
    this.addFlow(-30, true);
  }

  /** The last call is over, and the shift with it. */
  endShift() {
    if (!this.over) this.end(true);
  }
  /** Relay: a door reached gives the boosts back and throws the hero on, the way they were going. */
  relay() {
    const p = this.player;
    if (!this.mods.relay) return;
    p.dash = p.stats.dashCharges;
    if (p.mode === 'air' || p.mode === 'ground') p.fling(p.fx * Math.max(24, p.speed + 4), 15, p.fz * Math.max(24, p.speed + 4));
  }

  /** Starting over: a shift under way ends as one quit does: what it delivered counts and is paid (no report shown). */
  abandon() {
    if (this.over || !this.dispatch?.started) return;
    if (this.daily) {
      // (the daily has no record of its own to settle from: what it has paid is put down here)
      this.dispatch.walkOut();
      const d = this.save.data,
        pay = Math.round(this.coins);
      d.daily[this.daily] = Math.max(d.daily[this.daily] || 0, pay);
      this.save.addCoins(pay);
      if (pay) this.save.addXp(Math.round(pay * XP_PER_TIP + this.callsDone * 40));
      this.save.commit();
      return;
    }
    this.dispatch.walkOut();
    bankPending(this.save);
    this.save.commit();
  }
  endShowdown(won, reason) {
    if (!this.over) this.end(won, reason);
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
    this.state = 'call';
    c.begin(this);
    this.game.hud.hush();
    this.game.hud.banner('', c.brief); // (the sign has its name)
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

  /** A street job in the open city is over: medal it by the time it took, then straight back to roaming.  A job done
   * well (`flow`: its bonus, mostly the time it had left) tops up the Flow. */
  finishCall(ok, flow = 0, label = '') {
    if (this.state !== 'call' || !this.roam) return;
    const c = this.call,
      g = this.game;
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
      this.addFlow(10 + clamp(flow, 0, 30));
      this.save.data.stats.calls++;
    } else this.addFlow(-20, true);
    this.lastJob = c;
    g.open.jobDone(c.site, medal, label, ok ? t : 0);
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
    this.hush -= dt;
    this.sayT -= dt;
    this.frame++;
    this.stat.distance += p.speed * dt;
    if (p.speed > this.stat.topSpeed) this.stat.topSpeed = p.speed;

    // --- Flow upkeep
    let decay = LEAK[this.tier - 1];
    if (p.mode === 'ground') {
      this.groundT += dt;
      if (this.groundT > (p.onRoof ? 1.6 : 0.8)) decay += p.onRoof ? 4 : 9;
    } else this.groundT = 0;
    if (this.state === 'draft' || this.state === 'outro') decay = 0;
    this.addFlow(-decay * this.mods.flowDecay * dt, true);
    if (p.mode === 'ground' || p.mode === 'wall') this.pumpN = 0;
    // Pump Action: more speed on the line, and leave to keep it off the line
    const more = this.pumpN || 0;
    p.stats.swingSpeed = this.baseSwingSpeed + WARM + more;
    p.stats.free = more;
    if (this.dispatch) {
      // the bag: how it flies, and how fast it lets the hero pump
      p.carry = this.dispatch.carry;
      p.stats.swingSpeed *= this.dispatch.speedK;
      // the street is gridlock: on foot down there a courier is wading through it (a fall costs seconds)
      const street = p.mode === 'ground' && !p.onRoof && p.pos.y < 2;
      p.stats.runSpeed = this.baseRunSpeed * (street ? 1 - (this.dispatch.rule.jam ? 0.75 : 0.5) * this.mods.gridlock : 1);
      if (street && (this.gridT = (this.gridT || 0) + dt) > 0.8 && !this.gridSaid) {
        this.gridSaid = true;
        g.hud.hintOnce('Gridlock: the street is slow. Get back on a line', 2.2, 60, 3);
      } else if (!street) {
        this.gridT = 0;
        this.gridSaid = false;
      }
    } else if (this.showdown && this.showdown.rule.jam) {
      // Gridlock (a showdown rule): the avenues are jammed solid, on foot down there a courier barely moves
      const street = p.mode === 'ground' && !p.onRoof && p.pos.y < 2;
      p.stats.runSpeed = this.baseRunSpeed * (street ? 0.18 : 1);
      if (street && !this.gridSaid) {
        this.gridSaid = true;
        g.hud.hintOnce('Jammed solid: get back on a line', 2.2, 20, 4);
      } else if (!street) this.gridSaid = false;
    }

    // --- Drafting: in a Halcyon drone's wake, it pulls you along
    if (this.mods.drafting && this.dispatch && (p.mode === 'air' || p.mode === 'swing')) {
      for (const e of this.dispatch.drones()) {
        const sp = Math.hypot(e.vel.x, e.vel.z);
        if (sp < 4) continue;
        const ux = e.vel.x / sp,
          uz = e.vel.z / sp,
          dx = e.pos.x - p.pos.x,
          dz = e.pos.z - p.pos.z,
          ahead = dx * ux + dz * uz,
          side = Math.abs(dx * uz - dz * ux);
        if (ahead > 1 && ahead < 26 && side < 8 && Math.abs(e.pos.y - p.pos.y) < 12) {
          p.vel.x += ux * 9 * dt;
          p.vel.z += uz * 9 * dt;
          this.addFlow(6 * dt);
          if ((this.draftT = (this.draftT || 0) + dt) > 0.5 && !this.draftSaid) {
            this.draftSaid = true;
            this.pop('DRAFTING', '#7fe8ff');
          }
          break;
        }
        this.draftT = 0;
      }
    } else this.draftSaid = false;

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
    // (flown over counts, or the better they were flying the further back they would be put)
    if (this.safeT > 0.5 && w.isLand(p.pos.x, p.pos.z) && this._dry(p.pos.x, p.pos.z, 22)) {
      const y = p.mode === 'ground' ? p.pos.y : w.city.heightAt(p.pos.x, p.pos.z);
      if (p.mode === 'ground' || (y < p.pos.y && y < 60)) {
        this.safeT = 0;
        this.lastSafe.set(p.pos.x, y, p.pos.z);
      }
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
      if (!again) p.hurt();
      p.invuln = 1.5;
      this.toast('Splash!', again ? 'Set down inland' : 'Fished out — stay over the island');
      g.cam.snap();
    }

    // --- shift state machine
    switch (this.state) {
      case 'intro':
        if (this.stateT > (this.quick ? 0.4 : 2.2)) {
          if (this.fall) this._fall();
          else if (this.dispatch) {
            this.state = 'shift';
            this.dispatch.begin();
          } else if (this.showdown) {
            this.state = 'race';
            this.showdown.begin();
          }
        }
        break;
      case 'lesson':
        // the first three moves are known (or enough time has gone by swinging)
        if (g.tut.step >= 3 || (this.stateT > 80 && this.stat.swings > 2)) this._fall();
        break;
      case 'fall':
        if (this.stateT > 4) {
          this.state = 'shift';
          this.dispatch.begin();
        }
        break;
      case 'shift':
        this.dispatch.update(dt);
        break;
      case 'race':
        this.showdown.update(dt);
        break;
      case 'call':
        this.call.update(this, dt);
        break;
      case 'between':
        if (this.dispatch) this.state = 'shift';
        break;
      default:
        break;
    }
  }

  /** Current waypoint for the HUD. */
  waypoint() {
    if (this.dispatch) return this.state === 'shift' || this.state === 'between' ? this.dispatch.waypoint() : null;
    if (this.showdown) return this.state === 'race' ? this.showdown.waypoint() : null;
    if (this.state === 'call' && this.call && this.call.target)
      return { x: this.call.target.x, y: this.call.target.y, z: this.call.target.z, color: '#f5b83d' };
    if (this.roam && this.game.open) return this.game.open.roamWaypoint();
    return null;
  }

  // ------------------------------------------------------------------ end
  end(victory, reason = '') {
    if (this.over) return;
    this.over = true;
    // the run is finished: nothing left in it may keep paying or failing behind the summary
    if (this.call) {
      this.call.cleanup(this);
      this.call = null;
    }
    if (this.dispatch && !victory) this.dispatch.walkOut();
    delete this.save.data.pending; // (banked here, in full)
    delete this.save.data.left;
    delete this.save.data.owe;
    const report = this.dispatch ? this.dispatch.report() : null;
    this.dispatch?.dispose();
    this.showdown?.cleanup();
    this.player.carry = CARRY_NONE;
    for (const en of [...this.ents.enemies]) this.ents.removeEnemy(en);
    this.state = 'over';
    const d = this.save.data,
      ch = this.chapter;
    // what the run paid is its measure: the summary's big number, the district's best and the XP
    const pay = Math.round(this.coins);
    const coins = Math.round(this.coins + (victory ? (60 + this.level * 30) * this.mods.coinMult : 0));
    const xp = Math.round(pay * XP_PER_TIP + this.callsDone * 40 + (victory ? 200 + this.level * 60 : 0));
    // stars: a shift seen through to the end, a good one (five delivered), a clean great one (eight, and no more than two lost);
    // a showdown won is three
    let stars = 0;
    if (victory) {
      stars = 1;
      if (this.showdown) stars = 3;
      else if (report && report.delivered >= QUOTA[0]) stars = report.delivered >= QUOTA[1] && report.late + report.broken <= QUOTA[2] ? 3 : 2;
    }
    // work on a copy: the daily shift must never change a district's record.  Best pay is a shift's; a showdown
    // only adds its stars
    const rec = { stars: 0, best: 0, clears: 0, ...(d.chapters[ch.id] || {}) };
    const shift = !!report,
      newBest = shift && (this.daily ? pay > (d.daily[this.daily] || 0) : pay > rec.best);
    if (shift) rec.best = Math.max(rec.best, pay);
    rec.stars = Math.max(rec.stars, stars);
    if (!this.daily) d.chapters[ch.id] = { ...(d.chapters[ch.id] || {}), best: rec.best, stars: rec.stars };
    else d.daily[this.daily] = Math.max(d.daily[this.daily] || 0, pay);
    this.save.addCoins(coins);
    const unlocked = this.save.addXp(xp);
    // the district's deliveries, and freeing it
    let market = null,
      freed = false;
    if (!this.daily && report) market = recordShift(this.save, ch.id, report.counts, this.ink, victory || report.counts > 0);
    const had = wonMods(this.save),
      won = (rank) => {
        for (const id of modsOf(ch.id, rank)) if (!had.has(id)) unlocked.push({ type: 'mod', mod: MOD_BY_ID[id] });
      };
    let prize = 0,
      raised = 0; // a free district's flagship beaten again: the rank that makes it
    if (!this.daily && this.showdown && victory && isFreed(this.save, ch.id)) {
      raised = raise(this.save, ch.id);
      prize = this.showdown.purse ? this.showdown.purse * RANK.back : RANK.prize * raised;
      this.save.addCoins(prize);
      won(raised);
    } else if (!this.daily && this.showdown && victory) {
      freed = true;
      unlocked.push(...free(this.save, ch.id));
      won(0);
      this.game.world.media.liberate?.(ch.id, this.player.pos.x, this.player.pos.z);
    }
    // a flagship that has won gets a little careless about the next time (src/game/showdown.js AGAIN)
    const raced = this.showdown?.done; // (one walked out of is no race)
    if (!this.daily && raced && !victory) d.chapters[ch.id].tries = (d.chapters[ch.id].tries || 0) + 1;
    unlocked.push(...this.gifts);
    const s = d.stats;
    // (a shift left before anything was delivered is not one worked: the first one's coaching and slack still wait)
    if (victory || this.callsDone || raced) {
      s.shifts++;
      if (this.daily) s.dailies = (s.dailies || 0) + 1;
    }
    // Halcyon's answer: a raid on ground already won back (src/game/campaign.js)
    let trouble = null;
    if (!this.daily && (victory || this.callsDone || raced)) {
      const w = this.game.world;
      trouble = tickRaid(
        this.save,
        ch.id,
        (id, taken) => {
          const c = CHAPTER_BY_ID[id],
            q = w.project(c.lat, c.lon);
          return w.media.spotFor(id, { x: q.x, z: q.z, r: c.radius * 1.05 }, taken, this.draftRnd);
        },
        this.draftRnd,
      );
    }
    s.calls += this.callsDone;
    s.distance += this.stat.distance;
    s.perfects += this.stat.perfects;
    s.bestFlow = Math.max(s.bestFlow, this.stat.maxFlow);
    s.topSpeed = Math.max(s.topSpeed, this.stat.topSpeed);
    s.playTime += this.stat.time;
    this.save.commit();
    this.result = {
      victory,
      reason,
      pay,
      best: this.daily ? d.daily[this.daily] : rec.best,
      coins,
      xp,
      stars,
      newBest,
      firstClear: freed,
      freed,
      raised,
      prize, // what that paid
      purse: this.showdown ? this.showdown.purse : 0, // and what was put up for it
      rank: this.daily ? 0 : district(this.save, ch.id).rank || 0,
      unlocked,
      calls: this.callsDone,
      total: report ? report.delivered + report.late + report.broken : this.showdown ? this.showdown.K : 0,
      dispatch: report,
      market,
      trouble, // { id, began }: a raid that began or grew after this one
      ink: this.ink,
      showdown: this.showdown
        ? { mine: this.showdown.mine, theirs: this.showdown.theirs, K: this.showdown.K, need: this.showdown.need, log: this.showdown.log }
        : null,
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

/** Deliveries in a shift for two stars, and for three, with how many lost on the way at most. */
export const QUOTA = [5, 8, 2];

/** The daily's tools: two of the six, by the day.  The same for everyone, so it is a fair board to compare. */
export function dailyKit(seed) {
  const rnd = mulberry32(seed ^ 0x3d9a71),
    ids = TOOLS.map((t) => t.id);
  while (ids.length > 2) ids.splice(Math.floor(rnd() * ids.length), 1);
  return ids;
}
export function dailySeed(dateStr) {
  return hashStr('skyhook-daily-' + dateStr);
}
/** The daily changes at midnight UTC, so everyone everywhere plays the same shift on the same day. */
export function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
