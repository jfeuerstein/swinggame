// Permanent equipment.  Four slots, one item each.  Items level up with tips, three levels each: enough to
// feel an upgrade, not so many that gear outgrows the movement it was tuned against (ten levels used to add a
// third to tether reach and sprint).  The formulas below are written per 'step'; a level is two steps past the
// first, so level 1 is step 1, level 2 step 3 and level 3 step 5.
// `apply(stats, mods, lvl)` mutates the same objects the in-run mods touch.
export const SLOTS = { gauntlet: 'Reel', boots: 'Boots', core: 'Suit Core', gadget: 'Gadget' };
export const MAX_GEAR_LEVEL = 3;
const STEP = [0, 1, 3, 5];
/** The step a level stands for (see the note above). */
export const gearStep = (lvl) => STEP[Math.max(1, Math.min(MAX_GEAR_LEVEL, lvl | 0))];
const RM = { common: 1, rare: 1.6, epic: 2.4 };

export const GEAR = [
  // ---- reels
  {
    id: 'g_standard',
    slot: 'gauntlet',
    name: 'Standard Issue Reel',
    rarity: 'common',
    desc: (l) => `+${4 + 3 * l}% tether reach.${l >= 3 ? ' Long enough for sky drops on the supertalls.' : ''}`,
    apply: (s, m, l) => {
      s.tether *= 1.04 + 0.03 * l;
    },
    source: 'Starter gear',
  },
  {
    id: 'g_piston',
    slot: 'gauntlet',
    name: 'Piston Reel',
    rarity: 'rare',
    desc: (l) => `+${8 + 3 * l}% swing acceleration, +${1 + Math.floor(l / 2)} m/s swing speed.`,
    apply: (s, m, l) => {
      s.swingAccel *= 1.08 + 0.03 * l;
      s.swingSpeed += 1 + Math.floor(l / 2);
    },
    source: 'Free the Financial District',
  },
  {
    id: 'g_arc',
    slot: 'gauntlet',
    name: 'Arc Reel',
    rarity: 'epic',
    desc: (l) => `Reels ${30 + 5 * l}% faster, +${12 + l}% tether reach (sky drops on the supertalls).`,
    apply: (s, m, l) => {
      s.reel *= 1.3 + 0.05 * l;
      s.tether *= 1.12 + 0.01 * l;
    },
    source: 'Free Harlem & The Heights',
  },
  {
    id: 'g_longshot',
    slot: 'gauntlet',
    name: 'Longshot',
    rarity: 'epic',
    desc: (l) => `+${20 + l}% tether reach (sky drops on the supertalls), +30% zip range.`,
    apply: (s, m, l) => {
      s.tether *= 1.2 + 0.01 * l;
      s.zipRange *= 1.3;
    },
    source: 'Reach courier level 15',
  },
  // ---- boots
  {
    id: 'b_runner',
    slot: 'boots',
    name: "Runner's Kicks",
    rarity: 'common',
    desc: (l) => `+${5 + 3 * l}% sprint speed.`,
    apply: (s, m, l) => {
      s.runSpeed *= 1.05 + 0.03 * l;
    },
    source: 'Starter gear',
  },
  {
    id: 'b_gecko',
    slot: 'boots',
    name: 'Gecko Soles',
    rarity: 'rare',
    desc: (l) => `Grip on wet walls: opens rain shifts. +${13 + 2 * l}% wall-run speed.`,
    apply: (s, m, l) => {
      s.climbSpeed *= 1.13 + 0.02 * l;
      s.grip = 1;
    },
    source: 'Free the Downtown Loop',
  },
  {
    id: 'b_spring',
    slot: 'boots',
    name: 'Coil Springs',
    rarity: 'rare',
    desc: (l) => `+1 mid-air jump, +${3 * l}% jump height.`,
    apply: (s, m, l) => {
      s.doubleJump += 1;
      s.jump *= 1 + 0.03 * l;
    },
    source: 'Free Midtown',
  },
  {
    id: 'b_rocket',
    slot: 'boots',
    name: 'Rocket Heels',
    rarity: 'epic',
    desc: (l) => `+1 boost charge, +${3 * l}% boost power.`,
    apply: (s, m, l) => {
      s.dashCharges += 1;
      s.dashPower *= 1 + 0.03 * l;
    },
    source: 'Reach courier level 10',
  },
  // ---- cores
  {
    id: 'c_mesh',
    slot: 'core',
    name: 'Courier Mesh',
    rarity: 'common',
    desc: (l) => `+${10 + 5 * l} max integrity.`,
    apply: (s, m, l) => {
      s.maxHp += 10 + 5 * l;
    },
    source: 'Starter gear',
  },
  {
    id: 'c_plate',
    slot: 'core',
    name: 'Padded Weave',
    rarity: 'rare',
    desc: (l) => `Fragile packages take ${20 + 3 * l}% less from knocks; you take ${10 + 2 * l}% less damage.`,
    apply: (s, m, l) => {
      m.care *= 0.8 - 0.03 * l;
      s.armor += 0.1 + 0.02 * l;
    },
    source: 'Free Chelsea & Flatiron',
  },
  {
    id: 'c_regen',
    slot: 'core',
    name: 'Medi-Gel Liner',
    rarity: 'rare',
    desc: (l) => `Regenerate ${(0.6 + 0.15 * l).toFixed(1)} integrity/s while Flow is x3 or higher.`,
    apply: (s, m, l) => {
      m.regen += 0.6 + 0.15 * l;
    },
    source: 'Reach courier level 5',
  },
  {
    id: 'c_flow',
    slot: 'core',
    name: 'Flowstate Core',
    rarity: 'epic',
    desc: (l) => `+${15 + 2 * l}% Flow gain, Flow drains ${10 + l}% slower.`,
    apply: (s, m, l) => {
      m.flowGain *= 1.15 + 0.02 * l;
      m.flowDecay *= 0.9 - 0.01 * l;
    },
    source: 'Collect 40 landmark postcards',
  },
  // ---- gadgets
  {
    id: 'x_magnet',
    slot: 'gadget',
    name: 'Tip Magnet',
    rarity: 'common',
    desc: (l) => `+${30 + 6 * l}% pickup radius, +${2 * l}% tips.`,
    apply: (s, m, l) => {
      s.magnet *= 1.3 + 0.06 * l;
      m.coinMult *= 1 + 0.02 * l;
    },
    source: 'Starter gear',
  },
  {
    id: 'x_clock',
    slot: 'gadget',
    name: "Dispatcher's Watch",
    rarity: 'rare',
    desc: (l) => `Halcyon's drones launch ${2 + l} s later.`,
    apply: (s, m, l) => {
      m.droneDelay += 2 + l;
    },
    source: 'Free Uptown',
  },
  {
    id: 'x_wing',
    slot: 'gadget',
    name: 'Fold-out Wingsuit',
    rarity: 'epic',
    desc: (l) => `Glide by holding when no anchor is in reach. +${2 * l}% air steering.`,
    apply: (s, m, l) => {
      s.glide = 1;
      s.airControl *= 1 + 0.02 * l;
    },
    source: 'Collect 20 landmark postcards',
  },
  {
    id: 'x_buddy',
    slot: 'gadget',
    name: 'Insulated Bag',
    rarity: 'epic',
    desc: (l) => `Hot food cools ${40 + 4 * l}% slower, coffee spills ${30 + 4 * l}% less.`,
    apply: (s, m, l) => {
      m.cool *= 0.6 - 0.04 * l;
      m.spill *= 0.7 - 0.04 * l;
    },
    source: 'Reach courier level 20',
  },
];
export const GEAR_BY_ID = Object.fromEntries(GEAR.map((g) => [g.id, g]));
export const STARTER_GEAR = ['g_standard', 'b_runner', 'c_mesh', 'x_magnet'];
export const LEVEL_GEAR = { 5: 'c_regen', 10: 'b_rocket', 15: 'g_longshot', 20: 'x_buddy' };
export const LANDMARK_GEAR = { 20: 'x_wing', 40: 'c_flow' };

/** Tips to go from `level` to the next: the price of the two steps it covers. */
export function upgradeCost(item, level) {
  const s = gearStep(level),
    one = (k) => 40 + 15 * k * k;
  return Math.round(((one(s) + one(s + 1)) * RM[item.rarity]) / 10) * 10;
}
/** An item's description at a level. */
export const gearDesc = (item, lvl) => item.desc(gearStep(lvl));
/** Applies an item at a level. */
export const applyGear = (item, stats, mods, lvl) => item.apply(stats, mods, gearStep(lvl));
/** Old saves levelled to ten: each lands on the nearest of the three new levels. */
export const migrateGearLevel = (old) => (old >= 4 ? 3 : old >= 2 ? 2 : 1);
