// Keepsakes: what the regulars give a courier who has heard their story out (src/game/customers.js), and what a
// courier with tips to spend can buy instead.  Two kinds:
//   charms   one to a district, worn one at a time: each gives something and takes something, so which to wear (or
//            whether to) is a choice about how to fly, not a number to raise.  Applied by src/game/save.js build();
//            the daily leaves them off, as it does the kit.
//   lines    what the line itself looks like.  Only looks: a line in its release window goes gold whatever it is.
// save.data.keeps holds the ones owned (id -> 1), .charm and .line the ones in use ('' for none: the crew's own line).
// No imports, so the unit test loads it in plain node.

export const CHARMS = [
  {
    id: 'cue',
    from: 'dolores',
    name: 'Cue Light',
    glyph: 'release',
    price: 900,
    plus: 'A much wider window for a perfect release',
    minus: 'any other release has no kick at all',
    apply: (s) => {
      s.sweet += 0.09;
      s.releaseBoost = 0;
    },
  },
  {
    id: 'gloves',
    from: 'mara',
    name: 'Gallery Gloves',
    glyph: 'fragile',
    price: 900,
    plus: 'Fragile packages and coffee take a third of the damage',
    minus: 'every drone leaves a second sooner',
    apply: (s, m) => {
      m.care *= 0.34;
      m.droneDelay -= 1;
    },
  },
  {
    id: 'hotbag',
    from: 'rocco',
    name: 'Second Hot Bag',
    glyph: 'pack',
    price: 1600,
    plus: 'Room for one more order',
    minus: 'the line is an eighth shorter',
    apply: (s) => {
      s.bag += 1;
      s.tether *= 0.875;
    },
  },
  {
    id: 'ledger',
    from: 'ashby',
    name: 'The Red Ledger',
    glyph: 'bid',
    price: 1600,
    plus: 'Everything pays 30% more',
    minus: 'a race you lose is charged to you, at half its pay',
    apply: (s, m) => {
      m.coinMult += 0.3;
      m.owe = 0.5;
    },
  },
  {
    id: 'petal',
    from: 'adeyemi',
    name: 'Pressed Flower',
    glyph: 'bouquet',
    price: 1200,
    plus: 'Flow drains at half the speed',
    minus: 'and takes a quarter longer to build',
    apply: (s, m) => {
      m.flowDecay *= 0.5;
      m.flowGain *= 0.75;
    },
  },
  {
    id: 'bell',
    from: 'bev',
    name: 'Cat Bell',
    glyph: 'cat',
    price: 1200,
    plus: 'Knocked drones stay down twice as long and drop 25 tips',
    minus: 'boosts take half as long again to come back',
    apply: (s, m) => {
      m.bumper = 1;
      m.knock = 25;
      s.dashCooldown *= 1.5;
    },
  },
];

/**
 * `ink`: the line's own two colours.  `pat`: how the shader lays them (src/player/avatar.js): 0 plain, 1 a twist of two
 * strands, 2 dots, 3 bands of six colours, 4 beads of light running up the line, 5 a groove down the middle, 6 foil.
 * `css`: the same thing as a swatch for the menu.
 */
const twist = (a, b, w = 9) => `repeating-linear-gradient(118deg,${a} 0 ${w}px,${b} ${w}px ${w * 2}px)`;
export const BANDS = ['#e8452c', '#ff9a3c', '#ffe04a', '#3fae62', '#2f7fd6', '#8d5bd1'];
export const LINES = [
  { id: 'twine', from: 'benny', name: 'Bakery Twine', price: 400, pat: 1, ink: ['#fff6e2', '#e8452c'], css: twist('#fff6e2', '#e8452c') },
  {
    id: 'vine',
    from: 'theo',
    name: 'Garden Vine',
    price: 400,
    pat: 2,
    ink: ['#3f8f4a', '#d8f07a'],
    css: 'radial-gradient(circle,#d8f07a 3px,transparent 3.6px) 0 50%/16px 16px,#3f8f4a',
  },
  {
    id: 'toner',
    from: 'juno',
    name: 'Zine Toner',
    price: 400,
    pat: 2,
    ink: ['#ff5fa8', '#fff6e2'],
    css: 'radial-gradient(circle,#fff6e2 3px,transparent 3.6px) 0 50%/16px 16px,#ff5fa8',
  },
  { id: 'lace', from: 'gloria', name: 'Bootlace', price: 400, pat: 1, ink: ['#7a4a2a', '#d9a066'], css: twist('#7a4a2a', '#d9a066', 6) },
  {
    id: 'leash',
    from: 'kofi',
    name: 'Six-Dog Leash',
    price: 700,
    pat: 3,
    ink: ['#fff6e2', '#fff6e2'],
    css: `repeating-linear-gradient(90deg,${BANDS.map((c, i) => `${c} ${i * 14}px ${i * 14 + 14}px`).join(',')})`,
  },
  {
    id: 'groove',
    from: 'wills',
    name: 'Long Player',
    price: 700,
    pat: 5,
    ink: ['#ff8fc7', '#3a3f5c'],
    css: 'linear-gradient(180deg,#ff8fc7 0 38%,#3a3f5c 38% 62%,#ff8fc7 62%)',
  },
  { id: 'tape', name: 'Caution Tape', price: 500, pat: 1, ink: ['#ff8a1f', '#23233a'], css: twist('#ff8a1f', '#23233a', 11) },
  {
    id: 'live',
    name: 'Live Wire',
    price: 3000,
    pat: 4,
    ink: ['#1f7fe0', '#b8fbff'],
    css: 'radial-gradient(ellipse 9px 5px,#b8fbff 60%,transparent) 0 50%/38px 100%,#1f7fe0',
  },
  {
    id: 'foil',
    name: 'Holo Foil',
    price: 10000,
    pat: 6,
    ink: ['#ff9ad8', '#8ff0ff'],
    css: 'linear-gradient(100deg,#ff9ad8,#c9b6ff,#8ff0ff,#d8ffb0,#ff9ad8)',
  },
];

export const CHARM_BY_ID = Object.fromEntries(CHARMS.map((c) => [c.id, c]));
export const LINE_BY_ID = Object.fromEntries(LINES.map((l) => [l.id, l]));
/** What each regular gives when their story is told. */
export const KEEP_OF = Object.fromEntries([...CHARMS, ...LINES].filter((k) => k.from).map((k) => [k.from, k]));
export const isCharm = (k) => !!CHARM_BY_ID[k.id];
