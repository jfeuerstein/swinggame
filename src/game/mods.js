// In-run upgrades ("Mods").  Before a shift, and after the first delivery and every other one from there (dispatch.js
// DRAFTS), the courier drafts one of three.  Each mod mutates the player's stats and/or the run modifiers; all effects
// stack linearly with the number of copies held.
//
// A mod changes how a shift is flown: what to go for, what to risk, what the boosts are for.  One that only makes a
// number a little better is not worth stopping the race to read, so there are none.  The route tools (src/game/gear.js)
// are the only lasting change to how the courier moves.
//
// To add a mod: append an entry here.  `apply(stats, mod, n)` receives the
// player stats object, the run modifier bag and the stack count.

export const RARITY = {
  common: { name: 'Common', color: '#3a4470', weight: 62 },
  rare: { name: 'Rare', color: '#4f8fd8', weight: 28 },
  epic: { name: 'Epic', color: '#b97d08', weight: 10 },
};

/**
 * The mods that make something of each other.  Once one is held, a draft always has one on it that goes with it, and says
 * so: a build is put together, and not a matter of what happened to come up.
 */
export const BUILDS = {
  wrecker: ['bumper', 'hotwire', 'whiplash', 'afterburner', 'matador'], // boosts to have, and drones to spend them on
  flyer: ['highroller', 'showboat', 'pump', 'meteor', 'drafting', 'wingsuit'], // a full Flow, and what fills it
  asks: ['special', 'showboat', 'whiplash', 'meteor'], // what the packages want
  carrier: ['double', 'pocket', 'insurance'], // more in the bag, and more to lose
  clock: ['relay', 'extratime', 'rush', 'goodarm'], // more doors in a shift
  lead: ['headstart', 'relay', 'pump', 'afterburner'], // seconds ahead, and what they pay
  bets: ['bounty', 'insurance'], // aces, and what makes one safer:
  odds: ['bounty', 'headstart'], // ...not losing the stake, or a start on them
};
export const goesWith = (a, b) => Object.values(BUILDS).some((ids) => ids.includes(a) && ids.includes(b));

/** Fresh run modifier bag (anything that is not a movement stat). */
export function baseRunMods() {
  return {
    coinMult: 1,
    flowGain: 1,
    flowDecay: 1,
    dropMult: 1,
    // the swing
    meteor: 0, // a line caught out of a dive throws the hero on
    whiplash: 0, // a perfect release gives a boost back
    pump: 0, // speed for swings in a row
    // the Flow
    highRoller: 0, // all or nothing: what a full Flow adds, with nothing below it
    showboat: 0, // what every trick landed with a package in the bag adds to its pay
    burn: 20, // what a boost at a drone costs in Flow when there is no charge for it: a whole tier
    hotwire: 0, // ...and whether one can be had for anything else
    // the bag (src/game/packages.js)
    care: 1, // how much damage fragile packages and coffee take
    asks: 0, // how much more a package's bonus is worth
    plain: 0, // ...and how much less it pays without one
    double: 0, // stacked orders pay far more, one alone less
    insure: 0, // races lost that cost nothing
    owe: 0, // how much of its pay a race lost is charged (the Red Ledger)
    // the race (src/game/dispatch.js, src/world/cityfx.js)
    droneDelay: 0, // seconds later Halcyon's drones leave
    lead: 0, // more pay for every second won by
    drafting: 0, // more pull in the wake of a drone in front (wake.js)
    matador: 0, // dodging a drone that cuts across costs it twice as much, and gives a boost back
    bumper: 0, // knocked drones stay down longer
    knock: 5, // tips for knocking one down,
    loot: 0, // and how much of what its order pays (the Cat Bell)
    bounty: 0, // the quick drones' orders pay far more
    rush: 0, // a shorter shift that pays half as much again
    extra: 0, // seconds each delivery puts back on the clock
    relay: 0, // a delivery refills the boosts and throws the hero on
    tail: 1, // how hard a tailwind pushes
    head: 1, // ...and a headwind
    gridlock: 1, // how much the street slows a courier on foot
    scout: 0, // hidden perches on the minimap (Ari)
    grab: 0, // extra metres round a pickup that count as there (Ari)
    lift: 0, // an awning gives a boost back (Imani)
  };
}

const mod = (id, name, glyph, tag, rarity, max, desc, apply, more) => ({ id, name, glyph, tag, rarity, max, desc, apply, ...more });

export const MODS = [
  // ---- the swing
  mod('whiplash', 'Whiplash', 'release', 'swing', 'common', 1, 'Every perfect release gives a boost back.', (s, m) => {
    m.whiplash = 1;
  }),
  mod('pump', 'Pump Action', 'pump', 'swing', 'common', 1, 'Every swing in a row without touching down is faster than the last, up to eight.', (s, m) => {
    m.pump = 1;
  }),
  mod('afterburner', 'Afterburner', 'flame', 'swing', 'rare', 1, 'One more boost. Every boost hits a third harder, and the speed stays with you.', (s) => {
    s.dashCharges += 1;
    s.dashPower *= 1.34;
    s.dashRush = 14;
  }),
  mod('meteor', 'Meteor', 'meteor', 'swing', 'rare', 1, 'Dive, then catch a line: it throws you on a third faster.', (s, m) => {
    s.diveGravity *= 1.3;
    m.meteor = 1;
  }),
  mod('wingsuit', 'Wingsuit', 'wing', 'swing', 'epic', 1, 'Hold with no anchor in reach to glide.', (s) => {
    s.glide = 1;
  }),
  // ---- the Flow
  mod(
    'hotwire',
    'Hot Wire',
    'flow',
    'flow',
    'common',
    1,
    'Out of boosts and jumps, flick up anyway: any boost can burn Flow, and for half as much.',
    (s, m) => {
      m.burn = 10;
      m.hotwire = 1;
    },
  ),
  mod('showboat', 'Showboat', 'swipe', 'flow', 'common', 1, 'Every trick you land with a package adds 3% to what it pays, up to ten of them.', (s, m) => {
    m.showboat = 0.03;
  }),
  mod('highroller', 'High Roller', 'dice', 'flow', 'rare', 1, 'At full Flow a delivery pays double. Below it, Flow adds nothing.', (s, m) => {
    m.highRoller = 1;
  }),
  // ---- the bag
  mod('special', 'Special Handling', 'fragile', 'pack', 'rare', 1, 'What a package asks for pays double. The rest of its pay is 15% less.', (s, m) => {
    m.asks = 1;
    m.plain = 0.15;
  }),
  mod(
    'double',
    'Double Up',
    'double',
    'pack',
    'rare',
    1,
    'Two orders in the bag at once both pay more than double. One on its own pays a tenth less.',
    (s, m) => {
      m.double = 1;
    },
  ),
  mod('insurance', 'Insurance', 'shield', 'pack', 'common', 2, 'The next race you lose costs nothing: not your streak, not your bet.', (s, m, n) => {
    m.insure += n;
  }),
  mod('pocket', 'Side Pocket', 'pocket', 'pack', 'epic', 1, 'Carry one more order at once.', (s) => {
    s.bag += 1;
  }),
  // ---- the race
  mod(
    'headstart',
    'Head Start',
    'flag',
    'route',
    'common',
    2,
    'Every drone leaves 2.5 s after you, and each second you win by pays 3% more, up to ten.',
    (s, m, n) => {
      m.droneDelay += 2.5 * n;
      m.lead += 0.03 * n;
    },
  ),
  mod('bumper', 'Wrecking Ball', 'burst', 'route', 'common', 1, 'A drone you knock down stays down twice as long.', (s, m) => {
    m.bumper = 1;
  }),
  mod(
    'matador',
    'Matador',
    'gauntlet',
    'route',
    'rare',
    1,
    'Get clear of a drone cutting across you and it loses twice the time, and you get a boost back.',
    (s, m) => {
      m.matador = 1;
    },
  ),
  mod('drafting', 'Drafting', 'drone', 'route', 'common', 1, 'The wake of a drone in front pulls you half as hard again, and builds Flow.', (s, m) => {
    m.drafting = 1;
  }),
  mod('goodarm', 'Good Arm', 'throw', 'route', 'rare', 1, 'The line you throw at the door reaches it from half as far again.', (s) => {
    s.doorLine += 30;
  }),
  mod(
    'relay',
    'Relay',
    'signals',
    'route',
    'common',
    1,
    'A delivery refills your boosts and throws you on. Make the next within 25 s and it pays a third more.',
    (s, m) => {
      m.relay = 1;
    },
  ),
  mod('bounty', 'Bounty', 'boss', 'route', 'rare', 1, 'Beat an ace and it pays three times over, not twice. Your bet stays the same.', (s, m) => {
    m.bounty = 1;
  }),
  mod(
    'rush',
    'Rush Hour',
    'clock',
    'route',
    'rare',
    1,
    'Forty seconds off the clock, now. Everything after it pays a third more.',
    (s, m) => {
      m.rush = 1;
      m.coinMult *= 1.33;
    },
    { onPick: (run) => run.dispatch?.cutClock(RUSH) },
  ),
  mod('extratime', 'Time and a Half', 'moretime', 'route', 'common', 2, 'Every delivery puts 5 s back on the clock.', (s, m, n) => {
    m.extra += 5 * n;
  }),
];
/** Mods with nothing to do in a showdown, which has no orders, no clock and no streak in it. */
export const NOT_IN_A_RACE = ['insurance', 'special', 'double', 'pocket', 'bounty', 'rush', 'extratime', 'showboat', 'highroller'];
/** Seconds Rush Hour takes. */
export const RUSH = 40;
export const MOD_BY_ID = Object.fromEntries(MODS.map((m) => [m.id, m]));

// The first shifts deal from a short list, so a draft stays readable; two more come with the first levels.  Every other
// mod is won: one with each district freed, and one more in a rematch there (src/game/campaign.js), so there is something
// new to fly with for as long as the city is being fought over, however fast the tips come in.
export const MOD_UNLOCK_LEVEL = {
  whiplash: 1,
  relay: 1,
  insurance: 1,
  showboat: 1,
  bumper: 1,
  headstart: 1,
  goodarm: 1,
  hotwire: 2,
  special: 3,
};
/** ...and where each of the others is won: the district, and how many times its flagship has to be beaten again (0: with freeing it). */
export const MOD_FROM = {
  wingsuit: ['midtown', 0],
  pump: ['chelsea', 0],
  double: ['downtown', 0],
  extratime: ['fidi', 0],
  bounty: ['uptown', 0],
  meteor: ['harlem', 0],
  rush: ['midtown', 3],
  highroller: ['downtown', 3],
  matador: ['uptown', 3],
  drafting: ['chelsea', 5],
  afterburner: ['fidi', 5],
  pocket: ['harlem', 5],
};
/** The mods a district gives at a rank (0: as it is freed). */
export const modsOf = (district, rank) => Object.keys(MOD_FROM).filter((id) => MOD_FROM[id][0] === district && MOD_FROM[id][1] === rank);
/** The levels those came at before they were won: a save that had got there keeps them (src/game/save.js). */
export const MOD_ONCE = {
  extratime: 4,
  afterburner: 5,
  drafting: 5,
  double: 5,
  matador: 6, // (in the place of one that is gone)
  pump: 6,
  meteor: 6,
  rush: 7,
  wingsuit: 8,
  bounty: 8,
  highroller: 9,
  pocket: 12,
};

/**
 * Mods on offer at this level, with the ones won (`has`: a set of ids; null is all of them).  The wingsuit is left out once
 * the courier's kit has one (the route tools in src/game/gear.js, through the stats they set).
 */
export function modPool(level, stats = null, has = null) {
  return MODS.filter(
    (m) => (MOD_FROM[m.id] ? !has || has.has(m.id) : (MOD_UNLOCK_LEVEL[m.id] || 1) <= level) && !(stats && m.id === 'wingsuit' && stats.glide > 0),
  );
}

/** Roll a draft of `count` distinct mods. held: map id->stacks; `skip`: ids that may not come up. */
export function rollDraft(rnd, level, held, count = 3, luck = 0, stats = null, skip = [], has = null) {
  const pool = modPool(level, stats, has).filter((m) => (held[m.id] || 0) < m.max && !skip.includes(m.id));
  const out = [];
  const mine = Object.keys(held).filter((id) => held[id] > 0),
    fits = (m) => mine.some((id) => goesWith(id, m.id));
  while (out.length < count && pool.length) {
    let total = 0;
    const must = !out.length && pool.some(fits), // (the first of them goes with something held)
      w = pool.map((m) => {
        if (must && !fits(m)) return 0;
        let k = RARITY[m.rarity].weight;
        if (m.rarity !== 'common') k *= 1 + luck;
        total += k;
        return k;
      });
    let r = rnd() * total,
      i = 0;
    while (i < pool.length - 1 && (!w[i] || (r -= w[i]) > 0)) i++;
    out.splice(Math.floor(rnd() * (out.length + 1)), 0, pool[i]);
    pool.splice(i, 1);
  }
  return out;
}
