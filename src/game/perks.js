// District perks: finishing a district's main set (the first set its medium lists in src/world/media.js) makes the
// object it assembles into readable in the Portfolio, unlocks that medium's variant cover, and grants one small
// permanent perk, tuned to the way that district is played:
//   FiDi       the folio            a little more tip on delivery jobs
//   Downtown   the zine             power slides last longer
//   Chelsea    the portfolio box    Flow drains more slowly while a trick chain is open
//   Midtown    the sign             the perfect-release window is a little wider at night
//   Uptown     the picture book     a dive caught on a line keeps more of its speed
//   Harlem     the print portfolio  banked trick chains pay a little more
// `apply(stats, mods)` works like a gear item's or a postcard set's (src/game/save.js build()).
import { MEDIA } from '../world/media.js';

export const PERKS = {
  engraved: {
    object: 'The folio',
    perk: '+15% tips from delivery jobs',
    apply: (s, m) => {
      m.deliveryTip *= 1.15;
    },
  },
  photocopy: {
    object: 'The zine',
    perk: 'Power slides last a third longer',
    apply: (s) => {
      s.slideTime *= 1.35;
    },
  },
  silkscreen: {
    object: 'The portfolio box',
    perk: 'Flow drains 40% slower while a trick chain is open',
    apply: (s, m) => {
      m.chainDrain *= 0.6;
    },
  },
  neon: {
    object: 'The sign',
    perk: 'A wider perfect-release window at night',
    apply: (s) => {
      s.nightSweet += 0.05;
    },
  },
  picture: {
    object: 'The picture book',
    perk: 'A dive caught on a line keeps more of its speed',
    apply: (s) => {
      s.diveKeep = Math.max(s.diveKeep, 0.95);
      s.catchCap += 6;
    },
  },
  relief: {
    object: 'The print portfolio',
    perk: 'Banked trick chains pay 15% more',
    apply: (s, m) => {
      m.bankMult *= 1.15;
    },
  },
};

/** The id of a medium's main set (the one that assembles into its Portfolio object). */
export const mainSet = (m) => (m.sets && m.sets[0] ? m.sets[0].id : null);

/** The media whose main set the player has finished (src/game/openworld.js keeps `world.sets` current). */
export function perkMedia(save) {
  const done = (save.data.world && save.data.world.sets) || {};
  return MEDIA.filter((m) => PERKS[m.id] && done[mainSet(m)]);
}
