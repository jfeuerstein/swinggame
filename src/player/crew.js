// The crew: the hoodie-clad couriers you can play as.  Each is a model of their own (assets/models/crew/<id>.glb,
// generated with Tripo and fitted to the game rig by tools/blender/fit_tripo_crew.py) with a painted badge for the
// menus (assets/icons/crew/<id>.webp, tools/blender/crew_portrait.py).  The save still calls them `suits`
// (save.data.suits, .suit).
//
//   hoodie, second   the two inks the menus show them in (the badge ring is `second`)
//   rope             the colour of their line
export const CREW = {
  tobi: { name: 'Tobi', from: 'Bed-Stuy', blurb: 'Knows every water tower in Brooklyn by name.',
    hoodie: '#e0a526', second: '#55613a', rope: '#f6ead0' },
  rosa: { name: 'Rosa', from: 'Sunset Park', blurb: 'Delivers to a playlist; never misses a beat or a door.',
    hoodie: '#7e2440', second: '#efe0c6', rope: '#ffe0c8' },
  kenji: { name: 'Kenji', from: 'Inwood', blurb: 'Cap pulled low, route planned three blocks ahead.',
    hoodie: '#f08a3c', second: '#2a3266', rope: '#fff0dc' },
  imani: { name: 'Imani', from: 'Harlem', blurb: 'Started swinging to beat the A train. Still does.',
    hoodie: '#b56ad8', second: '#7d9cc4', rope: '#f3ecff' },
  june: { name: 'June', from: 'Flushing', blurb: 'Hood up, head down, quickest line in Queens.',
    hoodie: '#2f9a96', second: '#f5b83d', rope: '#fff1c8' },
  sol: { name: 'Sol', from: 'the Lower East Side', blurb: 'Fixes bikes by day; reads the wind off the river.',
    hoodie: '#3e8a4a', second: '#c9ad7a', rope: '#eefadc' },
  nico: { name: 'Nico', from: 'Astoria', blurb: 'Prints their own hoodies. This is the good one.',
    hoodie: '#c8e04a', second: '#3a6fd0', rope: '#fbf6c8' },
  ari: { name: 'Ari', from: 'Tribeca', blurb: 'Has been to every landmark in the city. Twice.',
    hoodie: '#3a3a40', second: '#e0b040', rope: '#ffe6a3' },
};
export const CREW_START = 'tobi';
// how each crew member joins (the menus show it until they have)
export const CREW_HINT = { rosa: 'Reach level 3', kenji: 'Reach level 7', june: 'Reach level 12', nico: 'Reach level 18',
  imani: 'Find 10 landmarks', sol: 'Find 30 landmarks', ari: 'Find every landmark' };
// or hire them outright with tips
export const CREW_PRICE = { rosa: 1500, kenji: 3000, june: 5000, nico: 6000, imani: 2500, sol: 4000, ari: 8000 };
// saves from before the crew wore the old suit ids
export const OLD_SUIT = { courier: 'tobi', ember: 'rosa', midnight: 'kenji', subway: 'june', taxi: 'imani', liberty: 'sol', gold: 'ari' };
