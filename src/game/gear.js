// The courier's kit: six route tools, one for each district.  Freeing a district (src/game/campaign.js) hands over
// its tool, and from then on it is always on: no levels, no slots, nothing to equip.  Each one opens a way round
// the city rather than making a number bigger.
// `apply(stats, mods)` mutates the same objects the in-run mods touch (src/game/save.js build()).
export const TOOLS = [
  {
    id: 'b_spring',
    district: 'midtown',
    glyph: 'boots',
    name: 'Coil Springs',
    desc: 'A mid-air jump: tap in the air to jump again.',
    apply: (s) => {
      s.doubleJump += 1;
    },
  },
  {
    id: 'g_long',
    district: 'chelsea',
    glyph: 'gauntlet',
    name: 'Long Line',
    desc: 'A longer tether that reaches the supertalls: sky drops come up on the board.',
    // 98 m becomes 108, enough for a supertall's roof; owning it is what puts sky drops on the board (src/game/dispatch.js)
    apply: (s) => {
      s.tether *= 1.1;
    },
  },
  {
    id: 'b_gecko',
    district: 'downtown',
    glyph: 'boots',
    name: 'Gecko Soles',
    desc: 'Grip on wet walls: you can work in the rain, which pays more.',
    apply: (s) => {
      s.grip = 1;
    },
  },
  {
    id: 'b_rocket',
    district: 'fidi',
    glyph: 'boots',
    name: 'Rocket Heels',
    desc: 'A second air boost before you land.',
    apply: (s) => {
      s.dashCharges += 1;
    },
  },
  {
    id: 'x_wing',
    district: 'uptown',
    glyph: 'gadget',
    name: 'Fold-out Wingsuit',
    desc: 'Glide by holding when no anchor is in reach.',
    apply: (s) => {
      s.glide = 1;
    },
  },
  {
    id: 'g_winch',
    district: 'harlem',
    glyph: 'gauntlet',
    name: 'Winch Reel',
    desc: 'Reels in and out half as fast again, and zips to ledges a third further off.',
    apply: (s) => {
      s.reel *= 1.5;
      s.zipRange *= 1.3;
    },
  },
];
export const TOOL_BY_ID = Object.fromEntries(TOOLS.map((t) => [t.id, t]));
