// The crew: the hoodie-clad couriers you can play as.  Every one wears the same rig and the pieces modelled in
// Blender (tools/blender/make_hoodie_cast.py), shown or hidden and coloured per character; the hoodie's
// design is painted on in src/player/crewlook.js.  The save still calls them `suits` (save.data.suits, .suit).
//
//   hood     'up' (the hood over the head; hair is a fringe in the opening) or 'down' (a roll round the neck)
//   hair     the hair mesh: Hair_* with the hood down, Fringe_* with it up
//   pants    'Joggers' (cuffed at the ankle) or 'Jeans' (straight, turned up)
//   acc      accessory meshes: Backpack (+ Straps), Phones, Cap, Glasses
//   face     which of the four drawn faces (0..3), iris its eye colour
//   pattern  the hoodie design (crewlook.js): 0 plain, 1 raglan, 2 chest band, 3 sleeve stripes,
//            4 colour block, 5 skyline print, 6 halftone fade
export const CREW = {
  tobi: { name: 'Tobi', from: 'Bed-Stuy', blurb: 'Knows every water tower in Brooklyn by name.',
    hood: 'up', hair: 'Fringe_Curls', hairC: '#1c1410', pants: 'Joggers', acc: ['Backpack', 'Straps'],
    hoodie: '#e0a526', second: '#c98d18', trim: '#f6ead0', rib: '#c98d18', lining: '#f3e2b8', cord: '#f6ead0',
    pantsC: '#55613a', shoe: '#f2efe6', sole: '#2b2d3a', accMain: '#2f8f86', accDark: '#1d2130',
    skin: '#6b4430', face: 0, iris: '#3a2416', pattern: 0, rope: '#f6ead0' },
  rosa: { name: 'Rosa', from: 'Sunset Park', blurb: 'Delivers to a playlist; never misses a beat or a door.',
    hood: 'down', hair: 'Hair_Bob', hairC: '#24160f', pants: 'Jeans', acc: ['Phones'],
    hoodie: '#8e2f3c', second: '#efe0c6', trim: '#efe0c6', rib: '#6d2230', lining: '#efe0c6', cord: '#efe0c6',
    pantsC: '#2c3a5e', shoe: '#efe7d6', sole: '#8e2f3c', accMain: '#7fdca4', accDark: '#1d2130',
    skin: '#b07a55', face: 3, iris: '#4a2c18', pattern: 1, rope: '#ffe0c8' },
  kenji: { name: 'Kenji', from: 'Inwood', blurb: 'Cap on backwards, route planned three blocks ahead.',
    hood: 'down', hair: 'Hair_Fade', hairC: '#15110e', pants: 'Joggers', acc: ['Cap', 'Backpack', 'Straps'],
    hoodie: '#e8672c', second: '#2d3142', trim: '#f6ead0', rib: '#2d3142', lining: '#2d3142', cord: '#2d3142',
    pantsC: '#6f7480', shoe: '#24262f', sole: '#f2efe6', accMain: '#2d3142', accDark: '#15161d',
    skin: '#e2b48c', face: 2, iris: '#2a1c12', pattern: 2, rope: '#fff0dc' },
  imani: { name: 'Imani', from: 'Harlem', blurb: 'Started swinging to beat the A train. Still does.',
    hood: 'down', hair: 'Hair_Puffs', hairC: '#140f0c', pants: 'Jeans', acc: [],
    hoodie: '#a993d6', second: '#f6ead0', trim: '#f6ead0', rib: '#8a73bd', lining: '#f6ead0', cord: '#f6ead0',
    pantsC: '#7d9cc4', shoe: '#f2efe6', sole: '#a993d6', accMain: '#a993d6', accDark: '#1d2130',
    skin: '#5a3a28', face: 1, iris: '#2a1a10', pattern: 0, rope: '#f3ecff' },
  june: { name: 'June', from: 'Flushing', blurb: 'Hood up, headphones in, quickest line in Queens.',
    hood: 'up', hair: 'Fringe_Bangs', hairC: '#0f0d0c', pants: 'Jeans', acc: [],
    hoodie: '#2f8f86', second: '#f5b83d', trim: '#f5b83d', rib: '#236b64', lining: '#f5b83d', cord: '#f5b83d',
    pantsC: '#22232b', shoe: '#f2efe6', sole: '#f5b83d', accMain: '#2f8f86', accDark: '#1d2130',
    skin: '#efc6a0', face: 1, iris: '#2b1d14', pattern: 3, rope: '#fff1c8' },
  sol: { name: 'Sol', from: 'the Lower East Side', blurb: 'Fixes bikes by day; reads the wind off the river.',
    hood: 'down', hair: 'Hair_Locs', hairC: '#1a120d', pants: 'Joggers', acc: ['Glasses'],
    hoodie: '#3e6b4a', second: '#2b4c34', trim: '#e8d9b0', rib: '#2e5238', lining: '#e8d9b0', cord: '#e8d9b0',
    pantsC: '#b49a6a', shoe: '#6b4a32', sole: '#e8d9b0', accMain: '#c9a56a', accDark: '#1d1a18',
    skin: '#8d5a3c', face: 0, iris: '#3b2616', pattern: 4, rope: '#eefadc' },
  nico: { name: 'Nico', from: 'Astoria', blurb: 'Prints their own hoodies. This is the good one.',
    hood: 'down', hair: 'Hair_Curls', hairC: '#3a2618', pants: 'Jeans', acc: ['Phones'],
    hoodie: '#d9d24a', second: '#3a6fb0', trim: '#3a6fb0', rib: '#b9b232', lining: '#3a6fb0', cord: '#3a6fb0',
    pantsC: '#3b4250', shoe: '#3a6fb0', sole: '#f2efe6', accMain: '#e8452c', accDark: '#1d2130',
    skin: '#c48a5c', face: 2, iris: '#3a5a3a', pattern: 6, rope: '#fbf6c8' },
  ari: { name: 'Ari', from: 'Tribeca', blurb: 'Has been to every landmark in the city. Twice.',
    hood: 'down', hair: 'Hair_Bun', hairC: '#3a2618', pants: 'Joggers', acc: ['Backpack', 'Straps'],
    hoodie: '#34353d', second: '#f5b83d', trim: '#f5b83d', rib: '#f5b83d', lining: '#f5b83d', cord: '#f5b83d',
    pantsC: '#1e1f25', shoe: '#f2efe6', sole: '#f5b83d', accMain: '#f5b83d', accDark: '#15161d',
    skin: '#f0c9a4', face: 3, iris: '#2e4a5a', pattern: 5, rope: '#ffe6a3' },
};
export const CREW_START = 'tobi';
// how each crew member joins (the menus show it until they have)
export const CREW_HINT = { rosa: 'Reach level 3', kenji: 'Reach level 7', june: 'Reach level 12', nico: 'Reach level 18',
  imani: 'Find 10 landmarks', sol: 'Find 30 landmarks', ari: 'Find every landmark' };
// or hire them outright with tips
export const CREW_PRICE = { rosa: 1500, kenji: 3000, june: 5000, nico: 6000, imani: 2500, sol: 4000, ari: 8000 };
// saves from before the crew wore the old suit ids
export const OLD_SUIT = { courier: 'tobi', ember: 'rosa', midnight: 'kenji', subway: 'june', taxi: 'imani', liberty: 'sol', gold: 'ari' };
