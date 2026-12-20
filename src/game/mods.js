// In-run upgrades ("Mods").  After every third delivery the courier drafts one
// of three: a knack for the swing, or something for the bag and the route.  Each mod mutates the player's stats and/or the run modifiers; all
// effects stack linearly with the number of copies held.
//
// A mod changes what you do, not how big a number is: flat percentages (reach, tips,
// Flow gain, pickup radius) made a draft a spreadsheet and crept the movement past
// what it was tuned for, so they are gone.  Gear (src/game/gear.js) is the only
// place stats grow, and only a little.
//
// To add a mod: append an entry here.  `apply(stats, mod, n)` receives the
// player stats object, the run modifier bag and the stack count.

export const RARITY = {
  common: { name: 'Common', color: '#3a4470', weight: 62 },
  rare: { name: 'Rare', color: '#e8452c', weight: 28 },
  epic: { name: 'Epic', color: '#b97d08', weight: 10 },
};

export const TAGS = { swing: 'Traversal', pack: 'Package', route: 'Route', flow: 'Flow', strike: 'Combat', guard: 'Survival' };

/** Fresh run modifier bag (anything that is not a movement stat). */
export function baseRunMods() {
  return {
    coinMult: 1,
    flowGain: 1,
    flowDecay: 1,
    timeMult: 1,
    perfectHeal: 0,
    pickupHeal: 0,
    revive: 0,
    dashInvuln: 0,
    regen: 0,
    staticField: 0,
    highRoller: 0,
    hotStreak: 0,
    dropMult: 1,
    tailwind: 0,
    meteor: 0,
    whiplash: 0,
    pump: 0,
    deliveryTip: 1,
    chainDrain: 1,
    bankMult: 1, // district perks (src/game/perks.js)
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
    scout: 0, // hidden perches on the minimap (Ari)
  };
}

export const MODS = [
  // ---- traversal
  {
    id: 'whiplash',
    name: 'Whiplash',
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
    tag: 'flow',
    rarity: 'rare',
    max: 1,
    desc: 'At max Flow, all score is worth 50% more.',
    apply: (s, m) => {
      m.highRoller = 1;
    },
  },
  {
    id: 'tailwind',
    name: 'In the Zone',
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
    tag: 'flow',
    rarity: 'common',
    max: 2,
    desc: 'Delivering on a high Flow tips half as much again.',
    apply: (s, m, n) => {
      m.styleTip += 0.5 * n;
    },
  },
  // ---- the bag
  {
    id: 'insulated',
    name: 'Insulated Liner',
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
    id: 'headstart',
    name: 'Head Start',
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
 * Mods on offer at this level; anything the equipped gear already does (a wingsuit, a double jump) is left out, and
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

/** Roll `count` distinct draft choices. `held` maps mod id -> stacks. */
export function rollDraft(rnd, level, held, count = 3, luck = 0, stats = null, packages = null) {
  const pool = modPool(level, stats, packages).filter((m) => (held[m.id] || 0) < m.max);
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
