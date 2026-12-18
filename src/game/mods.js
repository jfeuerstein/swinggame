// In-run upgrades ("Mods").  After every completed call the player drafts one
// of three.  Each mod mutates the player's stats and/or the run modifiers; all
// effects stack linearly with the number of copies held.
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
    coinMult: 1, flowGain: 1, flowDecay: 1, timeMult: 1,
    perfectHeal: 0, pickupHeal: 0, revive: 0, dashInvuln: 0, regen: 0,
    chain: 0, shockwave: 0, staticField: 0, wingman: 0, wingmanRate: 4.5,
    highRoller: 0, hotStreak: 0, dropMult: 1, adrenaline: 0, tailwind: 0, meteor: 0,
    deliveryTip: 1, chainDrain: 1, bankMult: 1,          // district perks (src/game/perks.js)
  };
}

export const MODS = [
  // ---- traversal
  { id: 'longline', name: 'Long Line', tag: 'swing', rarity: 'common', max: 3, desc: '+18% tether reach.', apply: (s, m, n) => { s.tether *= 1 + 0.18 * n; s.zipRange *= 1 + 0.12 * n; } },
  { id: 'whiplash', name: 'Whiplash', tag: 'swing', rarity: 'common', max: 3, desc: 'Perfect releases kick 35% harder.', apply: (s, m, n) => { s.perfectBoost *= 1 + 0.35 * n; } },
  { id: 'pump', name: 'Pump Action', tag: 'swing', rarity: 'common', max: 3, desc: '+15% swing acceleration, +3 m/s top swing speed.', apply: (s, m, n) => { s.swingAccel *= 1 + 0.15 * n; s.swingSpeed += 3 * n; } },
  { id: 'afterburner', name: 'Afterburner', tag: 'swing', rarity: 'rare', max: 2, desc: '+1 boost charge.', apply: (s, m, n) => { s.dashCharges += n; } },
  { id: 'quickcharge', name: 'Quick Charge', tag: 'swing', rarity: 'common', max: 3, desc: 'Boost recharges 28% faster.', apply: (s, m, n) => { s.dashCooldown *= Math.pow(0.72, n); } },
  { id: 'springheels', name: 'Spring Heels', tag: 'swing', rarity: 'rare', max: 2, desc: '+1 mid-air jump (tap with no target).', apply: (s, m, n) => { s.doubleJump += n; } },
  { id: 'wingsuit', name: 'Wingsuit', tag: 'swing', rarity: 'epic', max: 1, desc: 'Hold with no anchor in reach to glide.', apply: (s) => { s.glide = 1; } },
  { id: 'gecko', name: 'Gecko Grip', tag: 'swing', rarity: 'common', max: 3, desc: '+30% wall-run speed.', apply: (s, m, n) => { s.climbSpeed *= 1 + 0.3 * n; } },
  { id: 'slipstream', name: 'Slipstream', tag: 'swing', rarity: 'common', max: 2, desc: '+35% air steering.', apply: (s, m, n) => { s.airControl *= 1 + 0.35 * n; } },
  { id: 'meteor', name: 'Meteor', tag: 'swing', rarity: 'rare', max: 2, desc: 'Dives fall faster and catching a line out of a dive gives a speed burst.', apply: (s, m, n) => { s.diveGravity *= 1 + 0.2 * n; m.meteor += n; } },
  // ---- combat
  { id: 'heavy', name: 'Heavy Hitter', tag: 'strike', rarity: 'rare', max: 2, desc: '+1 strike damage.', apply: (s, m, n) => { s.strikeDamage += n; } },
  { id: 'longarm', name: 'Long Arm', tag: 'strike', rarity: 'common', max: 3, desc: '+30% strike lock-on range.', apply: (s, m, n) => { s.strikeRange *= 1 + 0.3 * n; } },
  { id: 'chain', name: 'Chain Lightning', tag: 'strike', rarity: 'epic', max: 2, desc: 'Strikes arc to another enemy nearby.', apply: (s, m, n) => { m.chain += n; } },
  { id: 'shockwave', name: 'Shockwave', tag: 'strike', rarity: 'rare', max: 2, desc: 'Landing from a dive blasts nearby enemies.', apply: (s, m, n) => { m.shockwave += n; } },
  { id: 'static', name: 'Static Field', tag: 'strike', rarity: 'rare', max: 1, desc: 'Buzzing an enemy at high speed damages it.', apply: (s, m) => { m.staticField = 1; } },
  { id: 'wingman', name: 'Wingman', tag: 'strike', rarity: 'epic', max: 2, desc: 'A sidekick drone zaps the nearest enemy.', apply: (s, m, n) => { m.wingman += n; } },
  // ---- survival
  { id: 'plating', name: 'Plating', tag: 'guard', rarity: 'common', max: 3, desc: '+25 max integrity and patch up 25.', apply: (s, m, n) => { s.maxHp += 25 * n; }, onPick: (run) => run.heal(25) },
  { id: 'medic', name: 'Field Medic', tag: 'guard', rarity: 'rare', max: 2, desc: 'Perfect releases restore 4 integrity, pickups 3.', apply: (s, m, n) => { m.perfectHeal += 4 * n; m.pickupHeal += 6 * n; } },
  { id: 'secondwind', name: 'Second Wind', tag: 'guard', rarity: 'epic', max: 1, desc: 'Once per shift, get back up at half integrity.', apply: (s, m) => { m.revive = 1; } },
  { id: 'phase', name: 'Phase Shift', tag: 'guard', rarity: 'rare', max: 1, desc: 'Boosting makes you briefly untouchable.', apply: (s, m) => { m.dashInvuln = 0.7; } },
  // ---- flow / economy
  { id: 'showoff', name: 'Show-off', tag: 'flow', rarity: 'common', max: 3, desc: '+25% Flow gain.', apply: (s, m, n) => { m.flowGain *= 1 + 0.25 * n; } },
  { id: 'unbroken', name: 'Unbroken', tag: 'flow', rarity: 'common', max: 2, desc: 'Flow drains 40% slower.', apply: (s, m, n) => { m.flowDecay *= Math.pow(0.6, n); } },
  { id: 'tipjar', name: 'Tip Jar', tag: 'flow', rarity: 'common', max: 3, desc: '+20% tips.', apply: (s, m, n) => { m.coinMult *= 1 + 0.2 * n; } },
  { id: 'overtime', name: 'Overtime', tag: 'flow', rarity: 'common', max: 3, desc: '+12% time on every call.', apply: (s, m, n) => { m.timeMult *= 1 + 0.12 * n; } },
  { id: 'magnet', name: 'Magnet', tag: 'flow', rarity: 'common', max: 2, desc: '+70% pickup radius.', apply: (s, m, n) => { s.magnet *= 1 + 0.7 * n; } },
  { id: 'highroller', name: 'High Roller', tag: 'flow', rarity: 'rare', max: 1, desc: 'At max Flow, all score is worth 50% more.', apply: (s, m) => { m.highRoller = 1; } },
  { id: 'hotstreak', name: 'Hot Streak', tag: 'flow', rarity: 'rare', max: 1, desc: 'Each call finished without taking damage adds +10% score for the shift.', apply: (s, m) => { m.hotStreak = 1; } },
  { id: 'jackpot', name: 'Jackpot', tag: 'flow', rarity: 'rare', max: 2, desc: 'Enemies drop three times the tips, and every downed drone pays 10 more.', apply: (s, m, n) => { m.dropMult *= 1 + 2 * n; m.droneBounty = (m.droneBounty || 0) + 10 * n; } },
  { id: 'adrenaline', name: 'Adrenaline', tag: 'flow', rarity: 'rare', max: 1, desc: 'Below 35% integrity: +20% swing speed and +50% Flow gain.', apply: (s, m) => { m.adrenaline = 1; } },
  { id: 'tailwind', name: 'Tailwind', tag: 'flow', rarity: 'common', max: 2, desc: 'Staying above 28 m/s steadily builds Flow.', apply: (s, m, n) => { m.tailwind += n; } },
];
export const MOD_BY_ID = Object.fromEntries(MODS.map((m) => [m.id, m]));

// Mods unlock into the draft pool as the courier levels up, so early shifts
// stay readable and later ones open into real builds.
export const MOD_UNLOCK_LEVEL = {
  longline: 1, whiplash: 1, pump: 1, quickcharge: 1, longarm: 1, plating: 1, showoff: 1, tipjar: 1, overtime: 1, magnet: 1, gecko: 1, heavy: 2,
  meteor: 1, springheels: 1, afterburner: 1, unbroken: 2, slipstream: 2, medic: 3, shockwave: 3, jackpot: 4, tailwind: 5,
  highroller: 6, phase: 6, static: 7, hotstreak: 8, chain: 9, adrenaline: 10, secondwind: 11, wingman: 12, wingsuit: 13,
};

/** Mods on offer at this level; anything the equipped gear already does (a wingsuit, a double jump) is left out. */
export function modPool(level, stats = null) {
  return MODS.filter((m) => (MOD_UNLOCK_LEVEL[m.id] || 1) <= level && !(stats && ((m.id === 'wingsuit' && stats.glide > 0) || (m.id === 'springheels' && stats.doubleJump > 0))));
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
      if (held[m.id]) k *= 1.35;              // gently favour deepening an existing build
      total += k; return k;
    });
    let r = rnd() * total, i = 0;
    while (i < pool.length - 1 && (r -= w[i]) > 0) i++;
    out.push(pool[i]); pool.splice(i, 1);
  }
  return out;
}
