// In-run upgrades ("Mods").  After every completed call the player drafts one
// of three.  Each mod mutates the player's stats and/or the run modifiers; all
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

export const TAGS = { swing: 'Traversal', strike: 'Combat', guard: 'Survival', flow: 'Flow' };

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
    chain: 0,
    shockwave: 0,
    staticField: 0,
    wingman: 0,
    wingmanRate: 4.5,
    highRoller: 0,
    hotStreak: 0,
    dropMult: 1,
    adrenaline: 0,
    tailwind: 0,
    meteor: 0,
    whiplash: 0,
    pump: 0,
    deliveryTip: 1,
    chainDrain: 1,
    bankMult: 1, // district perks (src/game/perks.js)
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
  // ---- combat
  {
    id: 'heavy',
    name: 'Heavy Hitter',
    tag: 'strike',
    rarity: 'rare',
    max: 2,
    desc: '+1 strike damage.',
    apply: (s, m, n) => {
      s.strikeDamage += n;
    },
  },
  {
    id: 'chain',
    name: 'Chain Lightning',
    tag: 'strike',
    rarity: 'epic',
    max: 2,
    desc: 'Strikes arc to another enemy nearby.',
    apply: (s, m, n) => {
      m.chain += n;
    },
  },
  {
    id: 'shockwave',
    name: 'Shockwave',
    tag: 'strike',
    rarity: 'rare',
    max: 2,
    desc: 'Landing from a dive blasts nearby enemies.',
    apply: (s, m, n) => {
      m.shockwave += n;
    },
  },
  {
    id: 'static',
    name: 'Static Field',
    tag: 'strike',
    rarity: 'rare',
    max: 1,
    desc: 'Buzzing an enemy at high speed damages it.',
    apply: (s, m) => {
      m.staticField = 1;
    },
  },
  {
    id: 'wingman',
    name: 'Wingman',
    tag: 'strike',
    rarity: 'epic',
    max: 2,
    desc: 'A sidekick drone zaps the nearest enemy.',
    apply: (s, m, n) => {
      m.wingman += n;
    },
  },
  // ---- survival
  {
    id: 'plating',
    name: 'Plating',
    tag: 'guard',
    rarity: 'common',
    max: 3,
    desc: '+25 max integrity and patch up 25.',
    apply: (s, m, n) => {
      s.maxHp += 25 * n;
    },
    onPick: (run) => run.heal(25),
  },
  {
    id: 'medic',
    name: 'Field Medic',
    tag: 'guard',
    rarity: 'rare',
    max: 2,
    desc: 'Perfect releases restore 4 integrity, pickups 3.',
    apply: (s, m, n) => {
      m.perfectHeal += 4 * n;
      m.pickupHeal += 6 * n;
    },
  },
  {
    id: 'secondwind',
    name: 'Second Wind',
    tag: 'guard',
    rarity: 'epic',
    max: 1,
    desc: 'Once per shift, get back up at half integrity.',
    apply: (s, m) => {
      m.revive = 1;
    },
  },
  {
    id: 'phase',
    name: 'Phase Shift',
    tag: 'guard',
    rarity: 'rare',
    max: 1,
    desc: 'Boosting makes you briefly untouchable.',
    apply: (s, m) => {
      m.dashInvuln = 0.7;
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
    id: 'hotstreak',
    name: 'Hot Streak',
    tag: 'flow',
    rarity: 'rare',
    max: 1,
    desc: 'Each call finished without taking damage adds +10% score for the shift.',
    apply: (s, m) => {
      m.hotStreak = 1;
    },
  },
  {
    id: 'jackpot',
    name: 'Jackpot',
    tag: 'flow',
    rarity: 'rare',
    max: 2,
    desc: 'Enemies drop three times the tips, and every downed drone pays 10 more.',
    apply: (s, m, n) => {
      m.dropMult *= 1 + 2 * n;
      m.droneBounty = (m.droneBounty || 0) + 10 * n;
    },
  },
  {
    id: 'adrenaline',
    name: 'Adrenaline',
    tag: 'flow',
    rarity: 'rare',
    max: 1,
    desc: 'Below 35% integrity: +20% swing speed and +50% Flow gain.',
    apply: (s, m) => {
      m.adrenaline = 1;
    },
  },
  {
    id: 'tailwind',
    name: 'Tailwind',
    tag: 'flow',
    rarity: 'common',
    max: 2,
    desc: 'Staying above 28 m/s steadily builds Flow.',
    apply: (s, m, n) => {
      m.tailwind += n;
    },
  },
];
export const MOD_BY_ID = Object.fromEntries(MODS.map((m) => [m.id, m]));

// Mods unlock into the draft pool as the courier levels up, so early shifts
// stay readable and later ones open into real builds.
export const MOD_UNLOCK_LEVEL = {
  whiplash: 1,
  pump: 1,
  plating: 1,
  meteor: 1,
  springheels: 1,
  afterburner: 1,
  heavy: 1,
  medic: 1,
  tailwind: 2,
  shockwave: 3,
  jackpot: 4,
  highroller: 5,
  phase: 6,
  static: 7,
  hotstreak: 8,
  chain: 9,
  adrenaline: 10,
  secondwind: 11,
  wingman: 12,
  wingsuit: 13,
};

/** Mods on offer at this level; anything the equipped gear already does (a wingsuit, a double jump) is left out. */
export function modPool(level, stats = null) {
  return MODS.filter(
    (m) => (MOD_UNLOCK_LEVEL[m.id] || 1) <= level && !(stats && ((m.id === 'wingsuit' && stats.glide > 0) || (m.id === 'springheels' && stats.doubleJump > 0))),
  );
}

/** Roll `count` distinct draft choices. `held` maps mod id -> stacks. */
export function rollDraft(rnd, level, held, count = 3, luck = 0, stats = null) {
  const pool = modPool(level, stats).filter((m) => (held[m.id] || 0) < m.max);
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
