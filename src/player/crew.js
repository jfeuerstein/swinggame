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
// how each crew member joins (the menus show it until they have)
export const CREW_HINT = {
  rosa: 'Reach level 3',
  kenji: 'Reach level 7',
  june: 'Reach level 12',
  nico: 'Reach level 18',
  imani: 'Find 10 landmarks',
  sol: 'Find 30 landmarks',
  ari: 'Find every landmark',
};
// or hire them outright with tips
export const CREW_PRICE = { rosa: 1500, kenji: 3000, june: 5000, nico: 6000, imani: 2500, sol: 4000, ari: 8000 };
// saves from before the crew wore the old suit ids
export const OLD_SUIT = { courier: 'tobi', ember: 'rosa', midnight: 'kenji', subway: 'june', taxi: 'imani', liberty: 'sol', gold: 'ari' };
