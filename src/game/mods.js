// In-run upgrades ("Mods").  Before a shift, and every couple of deliveries through it (dispatch.js DRAFTS), the
// courier drafts one of three: a knack for the swing, or something for the bag and the route.  Each mod mutates the player's stats and/or the run modifiers; all
// effects stack linearly with the number of copies held.
//
// A mod changes what you do, not how big a number is: flat percentages (reach, tips,
// Flow gain, pickup radius) made a draft a spreadsheet and crept the movement past
// what it was tuned for, so they are gone.  The route tools (src/game/gear.js) are
// the only lasting change to how the courier moves.
//
// To add a mod: append an entry here.  `apply(stats, mod, n)` receives the
// player stats object, the run modifier bag and the stack count.

export const RARITY = {
  common: { name: 'Common', color: '#3a4470', weight: 62 },
  rare: { name: 'Rare', color: '#4f8fd8', weight: 28 },
  epic: { name: 'Epic', color: '#b97d08', weight: 10 },
};

export const TAGS = { swing: 'Traversal', pack: 'Package', route: 'Route', flow: 'Flow' };

/** Fresh run modifier bag (anything that is not a movement stat). */
export function baseRunMods() {
  return {
    coinMult: 1,
    flowGain: 1,
    flowDecay: 1,
    highRoller: 0,
    dropMult: 1,
    tailwind: 0,
    meteor: 0,
    whiplash: 0,
    pump: 0,
    // the courier's: the bag (src/game/packages.js) and the route (src/game/dispatch.js, src/world/cityfx.js)
    cool: 1, // how fast hot food cools
    care: 1, // how much damage fragile packages and coffee take
    spill: 1, // how much coffee slops
    ballast: 0, // 0..1: balloons and bulky boxes handle that much nearer normal
    styleTip: 0, // extra tip for delivering at high Flow
    droneDelay: 0, // seconds later Halcyon's drones launch
    tail: 1, // how hard a tailwind pushes
    head: 1, // ...and a headwind
    gridlock: 1, // how much the street slows a courier on foot
    drafting: 0, // a push in a Halcyon drone's wake
    throw: 0, // extra metres round a drop that count as there
    relay: 0, // a delivery refills the boosts and throws the hero on
    double: 0, // stacked orders pay far more, one alone less
    rush: 0, // a shorter shift that pays half as much again
    extra: 0, // seconds each delivery puts back on the clock
    insure: 0, // strikes forgiven
    ink: 0, // bigger splashes, and faster over ground that is back in colour
    bumper: 0, // knocked drones stay down longer and drop more
    scout: 0, // hidden perches on the minimap (Ari)
    grab: 0, // extra metres round a pickup that count as there (Ari)
    lift: 0, // an awning gives a boost back (Imani)
    strikes: 3, // late or broken orders before dispatch pulls the courier off
  };
}

export const MODS = [
  // ---- traversal
  {
    id: 'whiplash',
    name: 'Whiplash',
    glyph: 'release',
    tag: 'swing',
    rarity: 'common',
    max: 1,
    desc: 'A perfect release refills a boost charge.',
    apply: (s, m) => {
      m.whiplash = 1;
    },
  },
  {
    id: 'pump',
    name: 'Pump Action',
    glyph: 'pump',
    tag: 'swing',
    rarity: 'common',
    max: 2,
    desc: 'Each swing in a row without touching down adds 1 m/s of top speed, up to 5 a copy.',
    apply: (s, m, n) => {
      m.pump += n;
    },
  },
  {
    id: 'afterburner',
    name: 'Afterburner',
    glyph: 'flame',
    tag: 'swing',
    rarity: 'rare',
    max: 2,
    desc: '+1 boost charge.',
    apply: (s, m, n) => {
      s.dashCharges += n;
    },
  },
  {
    id: 'springheels',
    name: 'Spring Heels',
    glyph: 'boots',
    tag: 'swing',
    rarity: 'rare',
    max: 2,
    desc: '+1 mid-air jump (tap with no target).',
    apply: (s, m, n) => {
      s.doubleJump += n;
    },
  },
  {
    id: 'wingsuit',
    name: 'Wingsuit',
    glyph: 'wing',
    tag: 'swing',
    rarity: 'epic',
    max: 1,
    desc: 'Hold with no anchor in reach to glide.',
    apply: (s) => {
      s.glide = 1;
    },
  },
  {
    id: 'meteor',
    name: 'Meteor',
    glyph: 'meteor',
    tag: 'swing',
    rarity: 'rare',
    max: 2,
    desc: 'Dives fall faster and catching a line out of a dive gives a speed burst.',
    apply: (s, m, n) => {
      s.diveGravity *= 1 + 0.2 * n;
      m.meteor += n;
    },
  },
  // ---- flow / economy
  {
    id: 'highroller',
    name: 'High Roller',
    glyph: 'dice',
    tag: 'flow',
    rarity: 'rare',
    max: 1,
    desc: 'At max Flow (x5), every tip is half as much again.',
    apply: (s, m) => {
      m.highRoller = 1;
    },
  },
  {
    id: 'tailwind',
    name: 'In the Zone',
    glyph: 'flow',
    tag: 'flow',
    rarity: 'common',
    max: 2,
    desc: 'Staying above 28 m/s steadily builds Flow.',
    apply: (s, m, n) => {
      m.tailwind += n;
    },
  },
  {
    id: 'tipjar',
    name: 'Tip Jar',
    glyph: 'jar',
    tag: 'flow',
    rarity: 'common',
    max: 2,
    desc: 'Delivering on a high Flow tips half as much again.',
    apply: (s, m, n) => {
      m.styleTip += 0.5 * n;
    },
  },
  {
    id: 'double',
    name: 'Double Up',
    glyph: 'double',
    tag: 'flow',
    rarity: 'rare',
    max: 1,
    desc: 'Orders carried two at a time pay 70% more instead of 20%. One on its own pays a quarter less.',
    apply: (s, m) => {
      m.double = 1;
    },
  },
  {
    id: 'rush',
    name: 'Rush Hour',
    glyph: 'clock',
    tag: 'flow',
    rarity: 'rare',
    max: 1,
    desc: 'A minute off the clock, now. Everything after it pays half as much again.',
    apply: (s, m) => {
      m.rush = 1;
      m.coinMult *= 1.5;
    },
    onPick: (run) => run.dispatch?.cutClock(60),
  },
  {
    id: 'freshink',
    name: 'Fresh Ink',
    glyph: 'drop',
    tag: 'flow',
    rarity: 'common',
    max: 2,
    desc: 'Your splashes of colour are a third bigger, and you swing 3 m/s faster over blocks that are back in colour.',
    apply: (s, m, n) => {
      m.ink += n;
    },
  },
  // ---- the bag
  {
    id: 'insurance',
    name: 'Insurance',
    glyph: 'shield',
    tag: 'pack',
    rarity: 'common',
    max: 2,
    desc: 'The next late or broken order is not a strike.',
    apply: (s, m, n) => {
      m.insure += n;
    },
  },
  {
    id: 'insulated',
    name: 'Insulated Liner',
    glyph: 'hot',
    tag: 'pack',
    rarity: 'common',
    max: 2,
    pkg: ['hot'],
    desc: 'Hot food cools a third slower.',
    apply: (s, m, n) => {
      m.cool *= Math.pow(0.65, n);
    },
  },
  {
    id: 'foam',
    name: 'Foam Wrap',
    glyph: 'fragile',
    tag: 'pack',
    rarity: 'common',
    max: 2,
    pkg: ['fragile', 'coffee'],
    desc: 'Fragile packages and coffee take 30% less from every knock, and tricks crack them less.',
    apply: (s, m, n) => {
      m.care *= Math.pow(0.7, n);
    },
  },
  {
    id: 'lids',
    name: 'Snap Lids',
    glyph: 'coffee',
    tag: 'pack',
    rarity: 'common',
    max: 2,
    pkg: ['coffee'],
    desc: 'Coffee spills 40% less.',
    apply: (s, m, n) => {
      m.spill *= Math.pow(0.6, n);
    },
  },
  {
    id: 'ballast',
    name: 'Trim Weights',
    glyph: 'balloons',
    tag: 'pack',
    rarity: 'rare',
    max: 1,
    pkg: ['balloons', 'bulky'],
    desc: 'Balloons and bulky boxes handle halfway to normal, and you can trick with a bulky one.',
    apply: (s, m) => {
      m.ballast = 0.5;
    },
  },
  {
    id: 'pocket',
    name: 'Side Pocket',
    glyph: 'pocket',
    tag: 'pack',
    rarity: 'epic',
    max: 1,
    desc: 'Carry one more order at once.',
    apply: (s) => {
      s.bag += 1;
    },
  },
  // ---- the route
  {
    id: 'goodarm',
    name: 'Good Arm',
    glyph: 'throw',
    tag: 'route',
    rarity: 'rare',
    max: 1,
    desc: 'Throw it: a delivery counts from 30 m away.',
    apply: (s, m) => {
      m.throw = 18;
    },
  },
  {
    id: 'relay',
    name: 'Relay',
    glyph: 'signals',
    tag: 'route',
    rarity: 'common',
    max: 1,
    desc: 'Every delivery refills your boosts and throws you on toward the next.',
    apply: (s, m) => {
      m.relay = 1;
    },
  },
  {
    id: 'extratime',
    name: 'Time and a Half',
    glyph: 'moretime',
    tag: 'route',
    rarity: 'common',
    max: 2,
    desc: 'Every delivery puts 7 s back on the clock.',
    apply: (s, m, n) => {
      m.extra += 7 * n;
    },
  },
  {
    id: 'bumper',
    name: 'Bumper',
    glyph: 'burst',
    tag: 'route',
    rarity: 'common',
    max: 1,
    desc: 'A drone you knock stays down twice as long and drops 15 tips.',
    apply: (s, m) => {
      m.bumper = 1;
    },
  },
  {
    id: 'headstart',
    name: 'Head Start',
    glyph: 'flag',
    tag: 'route',
    rarity: 'rare',
    max: 2,
    desc: "Halcyon's drones launch 3 s later.",
    apply: (s, m, n) => {
      m.droneDelay += 3 * n;
    },
  },
  {
    id: 'slipstream',
    name: 'Slipstream',
    glyph: 'wind',
    tag: 'route',
    rarity: 'common',
    max: 2,
    desc: 'Tailwinds down the one-way streets push 40% harder; headwinds 30% less.',
    apply: (s, m, n) => {
      m.tail *= 1 + 0.4 * n;
      m.head *= Math.pow(0.7, n);
    },
  },
  {
    id: 'streetwise',
    name: 'Streetwise',
    glyph: 'street',
    tag: 'route',
    rarity: 'common',
    max: 1,
    desc: 'Gridlock slows you half as much on the street.',
    apply: (s, m) => {
      m.gridlock *= 0.5;
    },
  },
  {
    id: 'drafting',
    name: 'Drafting',
    glyph: 'drone',
    tag: 'route',
    rarity: 'rare',
    max: 1,
    desc: "Fly in a Halcyon drone's wake and it pulls you along.",
    apply: (s, m) => {
      m.drafting = 1;
    },
  },
];
export const MOD_BY_ID = Object.fromEntries(MODS.map((m) => [m.id, m]));

// Mods unlock into the draft pool as the courier levels up, so early shifts
// stay readable and later ones open into real builds.
export const MOD_UNLOCK_LEVEL = {
  whiplash: 1,
  pump: 1,
  insulated: 1,
  foam: 1,
  lids: 1,
  tipjar: 1,
  streetwise: 1,
  relay: 1,
  insurance: 1,
  extratime: 1,
  freshink: 1,
  bumper: 2,
  goodarm: 2,
  double: 3,
  rush: 4,
  slipstream: 2,
  springheels: 2,
  afterburner: 3,
  headstart: 3,
  meteor: 4,
  ballast: 4,
  highroller: 5,
  tailwind: 6,
  drafting: 8,
  pocket: 10,
  wingsuit: 13,
};

/**
 * Mods on offer at this level; anything the courier's kit already does (the wingsuit, the springs' mid-air jump: the
 * route tools in src/game/gear.js, through the stats they set) is left out, and
 * so is anything for a package the shift will not hand out (`packages`: the shift's package pool, or null for any).
 */
export function modPool(level, stats = null, packages = null) {
  return MODS.filter(
    (m) =>
      (MOD_UNLOCK_LEVEL[m.id] || 1) <= level &&
      !(stats && ((m.id === 'wingsuit' && stats.glide > 0) || (m.id === 'springheels' && stats.doubleJump > 0))) &&
      !(m.pkg && packages && !m.pkg.some((k) => packages[k])),
  );
}

/** Roll `count` distinct draft choices. `held` maps mod id -> stacks; `skip` leaves out mods that make no sense now. */
export function rollDraft(rnd, level, held, count = 3, luck = 0, stats = null, packages = null, skip = []) {
  const pool = modPool(level, stats, packages).filter((m) => (held[m.id] || 0) < m.max && !skip.includes(m.id));
  const out = [];
  while (out.length < count && pool.length) {
    let total = 0;
    const w = pool.map((m) => {
      let k = RARITY[m.rarity].weight;
      if (m.rarity !== 'common') k *= 1 + luck;
      if (held[m.id]) k *= 1.35; // gently favour deepening an existing build
      total += k;
      return k;
    });
    let r = rnd() * total,
      i = 0;
    while (i < pool.length - 1 && (r -= w[i]) > 0) i++;
    out.push(pool[i]);
    pool.splice(i, 1);
  }
  return out;
}
