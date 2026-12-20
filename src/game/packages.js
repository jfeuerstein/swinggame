// What a courier carries, and how each kind changes the swing.  A package in the bag keeps its own state: its
// condition (a crack, a spill), its temperature (hot food cools) and the handling it lends the hero (the player's
// `carry`: gravity, air control, wind and whether tricks are on).  The dispatch shift (src/game/dispatch.js) owns
// the bag.  This module has no imports, so the unit test (tools/test/unit.mjs) loads it in plain node.
//
//   parcel    a box: the easy one
//   hot       pays less every second it cools
//   fragile   hard landings and wall hits crack it, and every trick is a gamble
//   coffee    hard catches and landings spill it: fly smooth lines
//   express   light and urgent: an express drone races it
//   balloons  floaty, and the wind shoves you about
//   bulky     heavy: low, slow swings and no tricks
//
// Each district brings one kind in (DISTRICT_PACKAGE), so the bag gets harder to fly as the city is won back.
/** What a hero carrying nothing handles like (src/player/player.js `carry`). */
export const CARRY_NONE = Object.freeze({ g: 1, air: 1, wind: 1, tricks: true });

export const PACKAGES = {
  parcel: { name: 'Parcel', ink: '#c9ad7a', pay: 36, drone: 1, desc: 'A box. The easy one.' },
  hot: { name: 'Hot food', ink: '#e8452c', pay: 42, drone: 1, cool: 1 / 95, desc: 'Pays less every second it cools.' },
  fragile: { name: 'Fragile', ink: '#7d9cc4', pay: 56, drone: 0.94, desc: 'Hard landings and wall hits crack it. Every trick is a gamble.' },
  coffee: { name: 'Coffee tray', ink: '#9a6a44', pay: 46, drone: 1, desc: 'Hard catches and landings spill it. Fly smooth.' },
  express: { name: 'Express docs', ink: '#f5b83d', pay: 62, drone: 1.22, speed: 1.03, desc: 'Light and urgent: an express drone races it.' },
  balloons: {
    name: 'Balloons',
    ink: '#e85aa0',
    pay: 50,
    drone: 0.88,
    carry: { g: 0.6, air: 1.25, wind: 2.6, tricks: true },
    desc: 'Floaty, and the avenue wind shoves you about.',
  },
  bulky: {
    name: 'Bulky',
    ink: '#6b6b74',
    pay: 60,
    drone: 0.84,
    speed: 0.88,
    carry: { g: 1.2, air: 0.55, wind: 0.6, tricks: false },
    desc: 'Heavy: low, slow swings and no tricks.',
  },
};
export const PACKAGE_IDS = Object.keys(PACKAGES);
/** Coffee: the felt load (g) above which it spills on a line and off one, and how much per g over, per second. */
export const SPILL_SWING = 4.2,
  SPILL_AIR = 2.5,
  SPILL_RATE = 0.09;

/** The kind of package each district brings into the bag (a gallery's glass in Chelsea, a café's tray Downtown). */
export const DISTRICT_PACKAGE = { midtown: 'hot', chelsea: 'fragile', downtown: 'coffee', fidi: 'express', uptown: 'balloons', harlem: 'bulky' };

/**
 * The kinds a shift in district `id` hands out, with weights: plain parcels, everything the districts before it
 * brought, and its own kind most of all.  `order` is the campaign's district order.
 */
export function packagePool(id, order) {
  const at = Math.max(0, order.indexOf(id)),
    pool = { parcel: 1.4 };
  for (let i = 0; i <= at; i++) {
    const k = DISTRICT_PACKAGE[order[i]];
    if (k) pool[k] = i === at ? 2.4 : 1;
  }
  return pool;
}

export function pickPackage(pool, rnd) {
  let total = 0;
  for (const w of Object.values(pool)) total += w;
  let r = rnd() * total;
  for (const [k, w] of Object.entries(pool)) if ((r -= w) <= 0) return k;
  return 'parcel';
}

/** One package in the bag. `mods` is the run's modifier bag (insulation, foam, lids, ballast). */
export class Parcel {
  constructor(type, mods = {}, rnd = Math.random) {
    this.type = type;
    this.def = PACKAGES[type];
    this.mods = mods;
    this.rnd = rnd;
    this.cond = 1; // 1 whole, 0 broken or spilled away
    this.temp = 1; // hot food: 1 fresh from the kitchen, 0 stone cold
    this.cracks = 0;
    this.t = 0;
  }

  get broken() {
    return this.cond <= 0;
  }

  /** What it pays out of its full price, now. */
  get worth() {
    let k = 1;
    if (this.def.cool) k *= 0.3 + 0.7 * this.temp;
    if (this.type === 'fragile' || this.type === 'coffee') k *= 0.25 + 0.75 * Math.max(0, this.cond);
    return k;
  }

  /** The handling this package lends the hero: balloons and boxes, eased toward normal by trim weights. */
  get carry() {
    const c = this.def.carry;
    if (!c) return CARRY_NONE;
    const b = this.mods.ballast || 0,
      e = (v) => v + (1 - v) * b;
    return { g: e(c.g), air: e(c.air), wind: e(c.wind), tricks: c.tricks || b >= 0.5 };
  }

  /** Damage taken by fragile and coffee: `k` of the whole.  Returns how much it actually lost. */
  _hurt(k) {
    if (k <= 0 || this.cond <= 0) return 0;
    const care = this.mods.care === undefined ? 1 : this.mods.care;
    const d = Math.min(this.cond, k * care);
    this.cond -= d;
    return d;
  }

  /** A landing.  `impact` is the speed it came down at (m/s), `rolled` a tapped roll that soaks most of it. */
  land(impact, rolled) {
    if (this.type === 'fragile') return this._hurt(Math.max(0, impact - 13) * (rolled ? 0.006 : 0.024));
    if (this.type === 'coffee') return this._hurt(Math.max(0, impact - 10) * (rolled ? 0.006 : 0.02) * this._lid());
    return 0;
  }

  /** Something hard: a wall taken at speed, a hit. */
  knock(k = 1) {
    if (this.type === 'fragile') return this._hurt(0.2 * k);
    if (this.type === 'coffee') return this._hurt(0.14 * k * this._lid());
    return 0;
  }

  /** A trick turned with it in the bag: a fragile package may crack (about one trick in three). */
  trick() {
    if (this.type !== 'fragile') return 0;
    const care = this.mods.care === undefined ? 1 : this.mods.care;
    if (this.rnd() < 0.33 * care) {
      this.cracks++;
      return this._hurt(0.34 / Math.max(0.2, care));
    }
    return 0;
  }

  /** A trick chain that came down mid-turn. */
  bail() {
    if (this.type === 'fragile') return this._hurt(0.6);
    if (this.type === 'coffee') return this._hurt(0.3 * this._lid());
    return 0;
  }

  _lid() {
    return this.mods.spill === undefined ? 1 : this.mods.spill;
  }

  /**
   * Time passes with it in the bag.  Hot food cools; coffee slops over when the line snaps tight or the hero is
   * thrown about.  On a line the tension runs about three g through an ordinary swing and past four in the hardest
   * quarter of it (a short line whipped round, a sharp turn at the bottom): above that it spills, the harder the
   * faster, so a courier with coffee flies longer, rounder arcs.  Off the line, anything over two and a half g.
   */
  update(dt, p) {
    this.t += dt;
    if (this.def.cool) this.temp = Math.max(0, this.temp - dt * this.def.cool * (this.mods.cool === undefined ? 1 : this.mods.cool));
    if (this.type === 'coffee' && p) {
      const felt = p.mode === 'swing' ? p.load : p.gForce,
        th = p.mode === 'swing' ? SPILL_SWING : SPILL_AIR;
      if (felt > th) this._hurt((felt - th) * SPILL_RATE * dt * this._lid());
    }
  }
}

/** How a bag of packages handles together: the heaviest wins, and balloons only float an otherwise light bag. */
export function bagCarry(bag) {
  if (!bag.length) return CARRY_NONE;
  let out = null;
  for (const o of bag) {
    const c = o.parcel ? o.parcel.carry : CARRY_NONE;
    if (!out) out = { ...c };
    else
      out = {
        g: Math.max(out.g, c.g) > 1 ? Math.max(out.g, c.g) : Math.min(out.g, c.g),
        air: Math.min(out.air, c.air),
        wind: Math.max(out.wind, c.wind),
        tricks: out.tricks && c.tricks,
      };
  }
  return out;
}

/** The speed cap a bag allows (a heavy box slows the pump; express papers are nothing). */
export function bagSpeed(bag) {
  let k = 1;
  for (const o of bag) if (o.parcel && o.parcel.def.speed) k = Math.min(k === 1 ? o.parcel.def.speed : k, o.parcel.def.speed);
  return k;
}
