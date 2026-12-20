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
// Each district brings one kind in (DISTRICT_PACKAGE), so the bag gets harder to fly as the city is won back, and
// has one of its own that only turns up there (DISTRICT_SPECIAL):
//   tickets   Midtown: curtain tickets, worth a fraction once the curtain is up (a deadline inside the race)
//   canvas    Chelsea: wet paint; every trick smudges it
//   pizza     Downtown: stays hot while the courier keeps moving, cools fast when they stop
//   bid       FiDi: a sealed bid that pays a premium if it never touches the street
//   bouquet   Uptown: high wind strips the petals, so it wants a low line
//   cat       Harlem: a cat in a carrier; hard landings and tricks upset it
//
// Two packages in the bag can work together (bagCombos): balloons lift a box, coffee keeps hot food warm, a box
// pads glass, and two of a kind pay a little more each.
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
  // the districts' own (DISTRICT_SPECIAL)
  tickets: { name: 'Curtain tickets', ink: '#c2304f', pay: 58, drone: 1, curtain: 0.8, desc: 'Miss the curtain and they are worth a fraction.' },
  canvas: { name: 'Wet canvas', ink: '#3fa7a0', pay: 54, drone: 0.95, smudge: 0.17, desc: 'Every trick smudges the paint.' },
  pizza: { name: 'Pizza', ink: '#e3882f', pay: 48, drone: 1, cool: 1 / 55, keepWarm: 17, desc: 'Stays hot while you keep moving. Stop and it cools.' },
  bid: { name: 'Sealed bid', ink: '#2f6b4f', pay: 50, drone: 1.04, clean: 1.6, desc: 'Pays a premium if it never touches the street.' },
  bouquet: { name: 'Bouquet', ink: '#d0597a', pay: 52, drone: 0.96, petals: 85, desc: 'High wind strips the petals. Fly low.' },
  cat: { name: 'Cat carrier', ink: '#8a6d4b', pay: 56, drone: 0.92, desc: 'Hard landings and tricks upset it.' },
};
export const PACKAGE_IDS = Object.keys(PACKAGES);
/** Coffee: the felt load (g) above which it spills on a line and off one, and how much per g over, per second. */
export const SPILL_SWING = 4.2,
  SPILL_AIR = 2.5,
  SPILL_RATE = 0.09;

/** The kind of package each district brings into the bag (a gallery's glass in Chelsea, a café's tray Downtown). */
export const DISTRICT_PACKAGE = { midtown: 'hot', chelsea: 'fragile', downtown: 'coffee', fidi: 'express', uptown: 'balloons', harlem: 'bulky' };
/** The kind only a district's own shifts hand out. */
export const DISTRICT_SPECIAL = { midtown: 'tickets', chelsea: 'canvas', downtown: 'pizza', fidi: 'bid', uptown: 'bouquet', harlem: 'cat' };
/** The kinds whose condition is shown and paid on (the rest are whole until they are not). */
export const CONDITION = new Set(['fragile', 'coffee', 'canvas', 'bouquet', 'cat']);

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
  const sp = DISTRICT_SPECIAL[id];
  if (sp) pool[sp] = 1.2;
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
    this.deadline = Infinity; // tickets: seconds in the bag until the curtain (set by the dispatch at pickup)
    this.street = false; // a sealed bid that has touched the street
    this.warmK = 1; // hot food kept warm by a coffee tray in the same bag (bagCombos)
    this.careK = 1; // glass padded by a box in the same bag
  }

  get broken() {
    return this.cond <= 0;
  }

  /** What it pays out of its full price, now. */
  get worth() {
    let k = 1;
    if (this.def.cool) k *= 0.3 + 0.7 * this.temp;
    if (CONDITION.has(this.type)) k *= 0.25 + 0.75 * Math.max(0, this.cond);
    if (this.def.curtain && this.t > this.deadline) k *= 0.35;
    if (this.def.clean && !this.street) k *= this.def.clean;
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
    const care = (this.mods.care === undefined ? 1 : this.mods.care) * this.careK;
    // paint, petals and a cat only ever get worse, they never break outright: only glass and coffee are a strike
    const floor = this.type === 'fragile' || this.type === 'coffee' ? 0 : 0.05;
    const d = Math.max(0, Math.min(this.cond - floor, k * care));
    this.cond -= d;
    return d;
  }

  /** A landing.  `impact` is the speed it came down at (m/s), `rolled` a tapped roll that soaks most of it. */
  land(impact, rolled) {
    if (this.type === 'fragile') return this._hurt(Math.max(0, impact - 13) * (rolled ? 0.006 : 0.024));
    if (this.type === 'coffee') return this._hurt(Math.max(0, impact - 10) * (rolled ? 0.006 : 0.02) * this._lid());
    if (this.type === 'cat') return this._hurt(Math.max(0, impact - 12) * (rolled ? 0.004 : 0.018));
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
    if (this.def.smudge) return this._hurt(this.def.smudge);
    if (this.type === 'cat') return this._hurt(0.12);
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
    // pizza holds its heat while the courier keeps up a pace; everything hot cools half as fast beside a coffee tray
    const moving = this.def.keepWarm && p && p.speed > this.def.keepWarm;
    if (this.def.cool && !moving) this.temp = Math.max(0, this.temp - dt * this.def.cool * this.warmK * (this.mods.cool === undefined ? 1 : this.mods.cool));
    if (this.def.clean && p && p.mode === 'ground' && !p.onRoof && p.pos && p.pos.y < 2) this.street = true;
    // a bouquet loses petals to the wind high over the avenues: the higher and the faster, the more
    if (this.def.petals && p && p.pos && p.pos.y > this.def.petals && p.speed > 16)
      this._hurt(dt * 0.035 * Math.min(2, (p.pos.y - this.def.petals) / 40) * (p.speed / 25));
    if (this.type === 'coffee' && p) {
      const felt = p.mode === 'swing' ? p.load : p.gForce,
        th = p.mode === 'swing' ? SPILL_SWING : SPILL_AIR;
      if (felt > th) this._hurt((felt - th) * SPILL_RATE * dt * this._lid());
    }
  }
}

/**
 * What two packages in the bag do together, as a list of { id, name, text }:
 *   lift     balloons and a box: the balloons carry the box, and the bag flies like an empty one
 *   warm     a coffee tray keeps hot food (and pizza) warm: it cools half as fast
 *   padded   a box pads glass: hard knocks crack it 40% less
 *   pair     two of the same kind: each pays 10% more
 */
export function bagCombos(bag) {
  const has = (t) => bag.some((o) => o.type === t || (o.parcel && o.parcel.type === t)),
    out = [];
  if (has('balloons') && has('bulky')) out.push({ id: 'lift', name: 'Lift', text: 'The balloons carry the box' });
  if (has('coffee') && (has('hot') || has('pizza'))) out.push({ id: 'warm', name: 'Warm', text: 'The coffee keeps the food hot' });
  if (has('bulky') && has('fragile')) out.push({ id: 'padded', name: 'Padded', text: 'The box pads the glass' });
  const types = bag.map((o) => o.type || (o.parcel && o.parcel.type));
  if (types.some((t, i) => types.indexOf(t) !== i)) out.push({ id: 'pair', name: 'Pair', text: 'Two of a kind pay more' });
  return out;
}
/** Apply the bag's combos to its packages (each frame, before they update). */
export function applyCombos(bag, combos = bagCombos(bag)) {
  const on = (id) => combos.some((c) => c.id === id);
  for (const o of bag) {
    if (!o.parcel) continue;
    o.parcel.warmK = on('warm') ? 0.5 : 1;
    o.parcel.careK = on('padded') && o.parcel.type === 'fragile' ? 0.6 : 1;
  }
  return combos;
}

/** How a bag of packages handles together: the heaviest wins, and balloons only float an otherwise light bag (or,
 *  with a box, carry it: the Lift combo). */
export function bagCarry(bag) {
  if (!bag.length) return CARRY_NONE;
  if (bagCombos(bag).some((c) => c.id === 'lift')) return { g: 1, air: 1, wind: 1.4, tricks: true };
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
  if (bagCombos(bag).some((c) => c.id === 'lift')) return 1;
  let k = 1;
  for (const o of bag) if (o.parcel && o.parcel.def.speed) k = Math.min(k === 1 ? o.parcel.def.speed : k, o.parcel.def.speed);
  return k;
}
