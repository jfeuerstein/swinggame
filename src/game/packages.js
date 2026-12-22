// What a courier carries, and what each kind asks for.  Every package has one thing it wants done on the way, a move or
// a way of flying, and pays a bonus on top for as much of it as it gets (ASKS: up to half as much again, and shown
// building on the sign).  Two kinds also change how the hero flies, and three can be damaged.  A package in the bag
// keeps its own state: the bonus so far, its condition, and the handling it lends the hero (the player's `carry`:
// gravity, air control, wind and whether tricks are on).  The dispatch shift (src/game/dispatch.js) owns the bag.  This
// module has no imports, so the unit test (tools/test/unit.mjs) loads it in plain node.
//
//   parcel    a box: trick with it
//   hot       dive with it: every line caught out of a fall
//   fragile   never land; hard landings and wall hits crack it
//   coffee    perfect releases; hard catches and landings spill it
//   express   beat the drone by a clear few seconds, and it is a quick one
//   balloons  fly high; floaty, and the wind shoves you about
//   bulky     knock the drone down with it; heavy: low, slow swings and no tricks
//
// Each district brings one kind in (DISTRICT_PACKAGE), so there is more to do as the city is won back, and has one of
// its own that only turns up there (DISTRICT_SPECIAL):
//   tickets   Midtown: be there before the curtain
//   canvas    Chelsea: wet paint, so dry it: fly fast
//   pizza     Downtown: keep moving; it cools when you stop
//   bid       FiDi: never touch the street
//   bouquet   Uptown: fly low
//   cat       Harlem: it likes a climb: run up walls; hard landings upset it
//
// Two packages in the bag can work together (bagCombos): balloons lift a box, a box pads glass, and two of a kind pay a
// little more each.
/** What a hero carrying nothing handles like (src/player/player.js `carry`). */
export const CARRY_NONE = Object.freeze({ g: 1, air: 1, wind: 1, tricks: true });

export const PACKAGES = {
  parcel: { name: 'Parcel', ink: '#c9ad7a', pay: 38, drone: 1, ask: 'tricks', desc: 'Trick with it: each one adds to the pay.' },
  hot: { name: 'Hot food', ink: '#d98a3a', pay: 40, drone: 1.02, ask: 'dives', desc: 'Dive, then catch a line: each one adds to the pay.' },
  fragile: { name: 'Fragile', ink: '#7d9cc4', pay: 50, drone: 0.97, ask: 'aloft', desc: 'Pays more if you never land. Hard knocks crack it.' },
  coffee: { name: 'Coffee tray', ink: '#9a6a44', pay: 44, drone: 1, ask: 'smooth', desc: 'Perfect releases add to the pay. Hard landings spill it.' },
  express: {
    name: 'Express docs',
    ink: '#f5b83d',
    pay: 54,
    drone: 1.07,
    speed: 1.03,
    ask: 'clear',
    desc: 'A quick drone. Beat it by five seconds for the bonus.',
  },
  balloons: {
    name: 'Balloons',
    ink: '#e85aa0',
    pay: 46,
    drone: 0.93,
    carry: { g: 0.6, air: 1.25, wind: 2.6, tricks: true },
    ask: 'high',
    desc: 'Floaty. Time spent high over the street adds to the pay.',
  },
  bulky: {
    name: 'Bulky',
    ink: '#6b6b74',
    pay: 56,
    drone: 0.9,
    speed: 0.92,
    carry: { g: 1.2, air: 0.55, wind: 0.6, tricks: false },
    ask: 'ram',
    desc: 'Heavy, and no tricks. Knock the drone down with it for the bonus.',
  },
  // the districts' own (DISTRICT_SPECIAL)
  tickets: { name: 'Curtain tickets', ink: '#c2304f', pay: 50, drone: 1, curtain: 0.86, ask: 'curtain', desc: 'Be there before the curtain goes up.' },
  canvas: { name: 'Wet canvas', ink: '#3fa7a0', pay: 48, drone: 0.98, ask: 'fast', desc: 'Dry the paint on the way: fly fast.' },
  pizza: { name: 'Pizza', ink: '#e3882f', pay: 44, drone: 1, ask: 'moving', desc: 'Keep moving. It cools when you stop.' },
  bid: { name: 'Sealed bid', ink: '#2f6b4f', pay: 50, drone: 1.02, ask: 'clean', desc: 'Pays a premium if it never touches the street.' },
  bouquet: { name: 'Bouquet', ink: '#d0597a', pay: 48, drone: 0.98, ask: 'low', desc: 'Keep it out of the wind: time spent low adds to the pay.' },
  cat: { name: 'Cat carrier', ink: '#8a6d4b', pay: 50, drone: 0.95, ask: 'climb', desc: 'It likes a climb: every wall you run adds to the pay. Land softly.' },
};
/**
 * What a package can ask for: `text` (on the sign while it is in the bag), `did` (at the door, when it had all of it), and how the bonus is earned: `step` for each
 * time it is done, `rate` a second while it is being done, `full` for one that starts whole and is lost, or none of them
 * for one that is settled at the door.  `max` is the most it adds, as a share of the pay.
 */
export const ASKS = {
  tricks: { text: 'Do tricks', short: 'Tricks', did: 'tricks all the way', max: 0.5, step: 0.125 },
  dives: { text: 'Dive and catch', short: 'Dives', did: 'piping hot', max: 0.5, step: 0.17 },
  aloft: { text: 'Don’t land', did: 'never landed', max: 0.5, full: true },
  smooth: { text: 'Perfect releases', short: 'Perfects', did: 'not a drop spilled', max: 0.5, step: 0.0625 },
  clear: { text: 'Win by 5 s', did: 'clear of the drone', max: 0.5 },
  high: { text: 'Fly high', did: 'high all the way', max: 0.5, rate: 0.055 },
  ram: { text: 'Knock the drone', short: 'Drone hit', did: 'drone down', max: 0.6, step: 0.6 },
  curtain: { text: 'Before the curtain', did: 'before the curtain', max: 0.5 },
  fast: { text: 'Fly fast', did: 'bone dry', max: 0.5, rate: 0.07 },
  moving: { text: 'Keep moving', did: 'never stopped', max: 0.5, full: true },
  clean: { text: 'Off the street', did: 'never touched the street', max: 0.5, full: true },
  low: { text: 'Fly low', did: 'out of the wind', max: 0.5, rate: 0.06 },
  climb: { text: 'Run up walls', did: 'up the walls', max: 0.5, step: 0.17 },
};
/** Above this counts as high (metres), below this as low, and over this as fast (m/s); below this a pizza cools. */
export const HIGH = 55,
  LOW = 32,
  FAST = 33,
  KEEP = 17,
  CLEAR = 5;
export const PACKAGE_IDS = Object.keys(PACKAGES);
/** Coffee: the load on the line (g) above which it spills, and how much per g over, per second. */
export const SPILL_SWING = 5,
  SPILL_RATE = 0.06;

/** The kind of package each district brings into the bag (a gallery's glass in Chelsea, a café's tray Downtown). */
export const DISTRICT_PACKAGE = { midtown: 'hot', chelsea: 'fragile', downtown: 'coffee', fidi: 'express', uptown: 'balloons', harlem: 'bulky' };
/** The kind only a district's own shifts hand out. */
export const DISTRICT_SPECIAL = { midtown: 'tickets', chelsea: 'canvas', downtown: 'pizza', fidi: 'bid', uptown: 'bouquet', harlem: 'cat' };
/** The kinds that can be damaged: their condition is shown, and paid on. */
export const CONDITION = new Set(['fragile', 'coffee', 'cat']);

/**
 * The kinds a shift in district `id` hands out, with weights: plain parcels and coffee, everything the districts before it
 * brought, and its own kind most of all.  `order` is the campaign's district order.
 */
export function packagePool(id, order) {
  const at = Math.max(0, order.indexOf(id)),
    pool = { parcel: 1.4, coffee: 1.2 }; // a trick and a clean release: the two things to learn first
  for (let i = 0; i <= at; i++) {
    const k = DISTRICT_PACKAGE[order[i]];
    if (k) pool[k] = i === at ? (at ? 1.8 : 1.5) : 1; // (a little less of it in the first, where there is less to go round)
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

/** One package in the bag. `mods` is the run's modifier bag (care, spill, ballast, asks). */
export class Parcel {
  constructor(type, mods = {}) {
    this.type = type;
    this.def = PACKAGES[type];
    this.ask = ASKS[this.def.ask];
    this.mods = mods;
    this.cond = 1; // 1 whole, 0 broken or spilled away
    this.bonus = this.ask.full ? this.ask.max : 0; // what doing what it asks has earned so far, as a share of its pay
    this.lost = false; // a bonus that started whole and is gone for good
    this.t = 0;
    this.deadline = Infinity; // tickets: seconds in the bag until the curtain (set by the dispatch at pickup)
    this.street = false; // it has touched the street
    this.careK = 1; // glass padded by a box in the same bag
  }

  get broken() {
    return this.cond <= 0;
  }
  /** How much of what it asked for has been done, 0..1 (one that is settled at the door is all or nothing). */
  get done() {
    return this.bonus / this.ask.max;
  }

  /** What it pays, as a multiple of its price: what is left of it, and its bonus. */
  get worth() {
    const whole = CONDITION.has(this.type) ? 0.25 + 0.75 * Math.max(0, this.cond) : 1;
    return whole * (1 - (this.mods.plain || 0)) * (1 + this.bonus * (1 + (this.mods.asks || 0)));
  }

  /** The handling this package lends the hero: balloons and boxes, eased toward normal by trim weights. */
  get carry() {
    const c = this.def.carry;
    if (!c) return CARRY_NONE;
    const b = this.mods.ballast || 0,
      e = (v) => v + (1 - v) * b;
    return { g: e(c.g), air: e(c.air), wind: e(c.wind), tricks: c.tricks || b >= 0.5 };
  }

  /** It got some of what it asked for.  Returns how much that added (0 when it is already full). */
  _earn(n) {
    const was = this.bonus;
    this.bonus = Math.min(this.ask.max, was + n);
    return this.bonus - was;
  }
  /** Something the courier did: 'trick', 'perfect', 'dive', 'knock' or 'wallrun'.  Returns what it added to the bonus. */
  did(what) {
    const asks = { trick: 'tricks', perfect: 'smooth', dive: 'dives', knock: 'ram', wallrun: 'climb' }[what];
    return asks === this.def.ask ? this._earn(this.ask.step) : 0;
  }
  /** At the door, `lead` seconds ahead of the drone. */
  arrive(lead) {
    if (this.def.ask === 'clear' && lead >= CLEAR) this.bonus = this.ask.max;
    if (this.def.ask === 'curtain' && this.t <= this.deadline) this.bonus = this.ask.max;
  }

  /** Damage taken: `k` of the whole.  Returns how much it actually lost. */
  _hurt(k) {
    if (k <= 0 || this.cond <= 0) return 0;
    const care = (this.mods.care === undefined ? 1 : this.mods.care) * this.careK;
    // a cat only ever gets crosser: only glass and coffee are lost altogether
    const floor = this.type === 'cat' ? 0.05 : 0;
    const d = Math.max(0, Math.min(this.cond - floor, k * care));
    this.cond -= d;
    return d;
  }

  /** A landing.  `impact` is the speed it came down at (m/s), `rolled` a tapped roll that soaks most of it. */
  land(impact, rolled) {
    if (this.def.ask === 'aloft' && this.t > 1.2) this._spoil(); // (stepping off the roof it was picked up on is not a landing)
    if (this.type === 'fragile') return this._hurt(Math.max(0, impact - 15) * (rolled ? 0.004 : 0.018));
    if (this.type === 'coffee') return this._hurt(Math.max(0, impact - 13) * (rolled ? 0.004 : 0.016));
    if (this.type === 'cat') return this._hurt(Math.max(0, impact - 13) * (rolled ? 0.003 : 0.014));
    return 0;
  }
  _spoil() {
    this.bonus = 0;
    this.lost = true;
  }

  /** Something hard: a wall taken at speed, a hit. */
  knock(k = 1) {
    if (this.type === 'fragile') return this._hurt(0.15 * k);
    if (this.type === 'coffee') return this._hurt(0.1 * k);
    return 0;
  }

  /** A trick chain that came down mid-turn. */
  bail() {
    if (this.type === 'fragile') return this._hurt(0.5);
    if (this.type === 'coffee') return this._hurt(0.25);
    return 0;
  }

  /** Time passes with it in the bag. */
  update(dt, p) {
    this.t += dt;
    const ask = this.def.ask,
      fly = p && (p.mode === 'air' || p.mode === 'swing' || p.mode === 'wall'),
      y = p && p.pos ? p.pos.y : 0;
    // (one taken on foot has a moment to get off the ground with it)
    const down = p && p.mode === 'ground' && this.t > 3;
    if (down && !p.onRoof && p.pos && y < 2) this.street = true;
    if (ask === 'aloft' && down) this._spoil();
    if (ask === 'moving' && p && p.speed < KEEP && this.t > 2) this.bonus = Math.max(0, this.bonus - 0.12 * dt);
    else if (ask === 'clean' && this.street) this._spoil();
    else if (ask === 'high' && fly && y > HIGH) this._earn(this.ask.rate * dt);
    else if (ask === 'low' && fly && y < LOW && p.speed > 12) this._earn(this.ask.rate * dt);
    else if (ask === 'fast' && fly && p.speed > FAST) this._earn(this.ask.rate * dt);
    // coffee slops over when the line snaps tight on it: about three g is an ordinary swing, past five is a hard one
    if (this.type === 'coffee' && p && p.mode === 'swing' && p.load > SPILL_SWING) this._hurt((p.load - SPILL_SWING) * SPILL_RATE * dt);
  }
}

/**
 * What two packages in the bag do together, as a list of { id, name, text }:
 *   lift     balloons and a box: the balloons carry the box, and the bag flies like an empty one
 *   padded   a box pads glass: hard knocks crack it 40% less
 *   pair     two of the same kind: each pays 10% more
 */
export function bagCombos(bag) {
  const has = (t) => bag.some((o) => o.type === t || (o.parcel && o.parcel.type === t)),
    out = [];
  if (has('balloons') && has('bulky')) out.push({ id: 'lift', name: 'Lift', text: 'The balloons carry the box' });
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
