// Inks: the colour of the line round the courier.  Everybody starts with plain ink; beating a district's rival
// (src/game/rival.js) wins theirs along with their tool, and the player wears it from the Crew screen, or doesn't.
import { MEDIA } from '../world/media.js';

/** The inks the player has won, in the district table's order. */
export function wonInks(save) {
  return MEDIA.filter((m) => save.data.plates[m.id]);
}

/** Draws the courier's line in the picked ink (or the plain one, with none). */
export function applyInk(game) {
  const d = game.save.data,
    m = MEDIA.find((q) => q.id === d.plate && d.plates[q.id]);
  game.avatar?.setInk(m ? m.line : null);
}
