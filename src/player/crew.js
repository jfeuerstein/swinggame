// The crew: the hoodie-clad couriers you can play as.  Each is a model of their own (assets/models/crew/<id>.glb,
// generated with Tripo and fitted to the game rig by tools/blender/fit_tripo_crew.py) with a painted badge for the
// menus (assets/icons/crew/<id>.webp, tools/blender/crew_portrait.py).  The save still calls them `suits`
// (save.data.suits, .suit).
//
//   hoodie, second   the two inks the menus show them in (the badge ring is `second`)
//   rope             the colour of their line
//   sig              their signature trick: the fourth trick of a chain becomes it (see TRICKS in player.js)
const sig = (name, axis, turns, dur, pose) => ({ name, axis, turns, dur, pose, pts: 600 });
export const CREW = {
  tobi: {
    name: 'Tobi',
    from: 'Bed-Stuy',
    blurb: 'Knows every water tower in Brooklyn by name.',
    hoodie: '#e0a526',
    second: '#55613a',
    rope: '#f6ead0',
    sig: sig('SUNSPOT', 'roll', 2, 0.72, 'Trick_Star'),
  },
  rosa: {
    name: 'Rosa',
    from: 'Sunset Park',
    blurb: 'Delivers to a playlist; never misses a beat or a door.',
    hoodie: '#7e2440',
    second: '#efe0c6',
    rope: '#ffe0c8',
    sig: sig('LAYOUT BACK', 'pitch', -1, 0.62, 'Trick_Lay'),
  },
  kenji: {
    name: 'Kenji',
    from: 'Inwood',
    blurb: 'Cap pulled low, route planned three blocks ahead.',
    hoodie: '#f08a3c',
    second: '#2a3266',
    rope: '#fff0dc',
    sig: sig('CAP SPIN 720', 'yaw', 2, 0.68, 'Trick_Grab'),
  },
  imani: {
    name: 'Imani',
    from: 'Harlem',
    blurb: 'Started swinging to beat the A train. Still does.',
    hoodie: '#b56ad8',
    second: '#7d9cc4',
    rope: '#f3ecff',
    sig: sig('HALO FLIP', 'pitch', 1, 0.6, 'Trick_Star'),
  },
  june: {
    name: 'June',
    from: 'Flushing',
    blurb: 'Hood up, head down, quickest line in Queens.',
    hoodie: '#2f9a96',
    second: '#f5b83d',
    rope: '#fff1c8',
    sig: sig('RIPTIDE', 'roll', 3, 0.8, 'Trick_Twist'),
  },
  sol: {
    name: 'Sol',
    from: 'the Lower East Side',
    blurb: 'Fixes bikes by day; reads the wind off the river.',
    hoodie: '#3e8a4a',
    second: '#c9ad7a',
    rope: '#eefadc',
    sig: sig('DOUBLE BACK', 'pitch', -2, 0.82, 'Trick_Tuck'),
  },
  nico: {
    name: 'Nico',
    from: 'Astoria',
    blurb: 'Prints their own hoodies. This is the good one.',
    hoodie: '#c8e04a',
    second: '#3a6fd0',
    rope: '#fbf6c8',
    sig: sig('PRINT ROLL', 'roll', 1, 0.62, 'Trick_Grab'),
  },
  ari: {
    name: 'Ari',
    from: 'Tribeca',
    blurb: 'Has been to every landmark in the city. Twice.',
    hoodie: '#3a3a40',
    second: '#e0b040',
    rope: '#ffe6a3',
    sig: sig('GOLDEN TUCK', 'pitch', 2, 0.8, 'Trick_Tuck'),
  },
};
export const CREW_START = 'tobi';
// how each crew member joins (the menus show it until they have): each district freed from Halcyon brings one in
// (src/game/campaign.js RECRUIT); Ari is still the landmark hunter's
export const CREW_HINT = {
  rosa: 'Free Midtown',
  kenji: 'Free Chelsea & Flatiron',
  sol: 'Free the Downtown Loop',
  june: 'Free the Financial District',
  nico: 'Free Uptown',
  imani: 'Free Harlem & The Heights',
  ari: 'Find every landmark',
};
/**
 * Each courier's knack: one perk that changes how they fly a shift (applied by src/game/save.js build() for the one
 * on the line).  `apply(stats, mods)` works like a gear item's.
 */
export const CREW_PERK = {
  tobi: { name: 'Steady Hands', desc: 'Fragile packages and coffee take 40% less damage', apply: (s, m) => (m.care *= 0.6) },
  rosa: { name: 'On the Beat', desc: 'A wider perfect-release window', apply: (s) => (s.sweet += 0.06) },
  kenji: { name: 'Route Planner', desc: 'Halcyon drones leave the pickup 1.5 s later', apply: (s, m) => (m.droneDelay += 1.5) },
  sol: {
    name: 'Wind Reader',
    desc: 'Tailwinds push 60% harder, headwinds half as hard',
    apply: (s, m) => {
      m.tail *= 1.6;
      m.head *= 0.5;
    },
  },
  june: { name: 'Quick Line', desc: 'Reels in and out half again as fast', apply: (s) => (s.reel *= 1.5) },
  nico: {
    name: 'Big Bag',
    desc: 'Carries three orders at once, but the drones leave a second sooner',
    apply: (s, m) => {
      s.bag = Math.max(s.bag, 3);
      m.droneDelay -= 1;
    },
  },
  imani: {
    name: 'High Bounce',
    desc: 'Awnings send you 30% higher and give a boost back',
    apply: (s, m) => {
      s.bounce *= 1.3;
      m.lift = 1;
    },
  },
  ari: {
    name: 'Shortcut Sense',
    desc: 'Hidden perches show on the minimap, and a pickup counts from 12 m further off',
    apply: (s, m) => {
      m.scout = 1;
      m.grab += 12;
    },
  },
};
// or hire them outright with tips
export const CREW_PRICE = { rosa: 1500, kenji: 3000, june: 5000, nico: 6000, imani: 2500, sol: 4000, ari: 8000 };
// saves from before the crew wore the old suit ids
export const OLD_SUIT = { courier: 'tobi', ember: 'rosa', midnight: 'kenji', subway: 'june', taxi: 'imani', liberty: 'sol', gold: 'ari' };
