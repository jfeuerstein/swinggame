// Plates: the hero printed in a district's medium instead of the comic's.  A plate is won by beating that district's
// rival (src/game/rival.js), which also wins its tool; the player picks one in the Crew screen, or none.  It is the
// player's choice only: the hero never changes print on their own, wherever they swing.
// How it works: the hero's materials (src/core/toon.js keepHero) write alpha 0.5 into the print target instead of 0,
// and the print pass (src/player/mediumpass.js printPlate) prints those pixels in the plate's medium.
import { MEDIA } from '../world/media.js';
import { heroUniforms } from '../core/toon.js';

/** The plates the player has won, in the media table's order. */
export function wonPlates(save) {
  return MEDIA.filter((m) => save.data.plates[m.id]);
}

/** Prints the hero in the picked plate (or the comic, with none). */
export function applyPlate(game) {
  // a plate prints the hero in a district's medium: part of the district looks, so off with them
  const d = game.save.data,
    i = d.settings.media === false ? -1 : MEDIA.findIndex((m) => m.id === d.plate && d.plates[m.id]);
  heroUniforms.uHeroA.value = i >= 0 ? 0.502 : 0;
  game.misprint.mat.uniforms.uPlate.value = i;
}
