// Line inks: ten pots of ink hidden at particular places in the city.  Each recolours the tether once found,
// and each is somewhere worth going: on top of the arch, at the foot of the lighthouse, out on the tip of a
// sky deck, at the far end of a bridge.  There is no marker on the map: the hint is the map.
//
// `where(world, landmark)` returns the spot (the pot is set down on whatever is under it).
import { LANDMARK_BY_ID } from './landmarks.js';

const mon = (id) => (w) => { const q = w.monuments.byId[id]; return q.mark || { x: q.x, z: q.z }; };
/** On the landmark's own roof (the point itself is often out in the street beside it). */
const roof = (id, reach = 30, tallest = false) => (w) => {
  const l = LANDMARK_BY_ID[id];
  let best = { x: l.x, z: l.z }, bh = w.city.heightAt(l.x, l.z);
  for (let r = 3; r <= reach; r += 3) for (let a = 0; a < 6.28; a += 0.785) {
    const x = l.x + Math.cos(a) * r, z = l.z + Math.sin(a) * r, h = w.city.heightAt(x, z);
    if (h > bh + 0.5 && (tallest || h <= l.top + 0.6) && w.city.heightAt(x + 1.5, z + 1.5) === h && w.city.heightAt(x - 1.5, z - 1.5) === h) { bh = h; best = { x, z }; }
  }
  return best;
};
/** A few metres in from the far end of a bridge's deck. */
const farEnd = (id) => (w) => { const b = w.bridges.list.find((q) => q.id === id), dx = b.x1 - b.x0, dz = b.z1 - b.z0, L = Math.hypot(dx, dz); return { x: b.x1 - (dx / L) * 10, z: b.z1 - (dz / L) * 10 }; };

export const INKS = [
  { id: 'marble', name: 'Marble', color: '#fff8e6', hint: 'On top of the arch at the foot of Fifth Avenue.', where: mon('wsq') },
  { id: 'lighthouse', name: 'Lighthouse Red', color: '#ff4a2e', hint: 'Beside the little red lighthouse, under the great grey bridge.', where: mon('lighthouse') },
  { id: 'verdigris', name: 'Verdigris', color: '#7fdca4', hint: 'Up at the copper crown of the Cathedral of Commerce.', where: mon('woolworth') },
  { id: 'sky', name: 'Sky Deck Blue', color: '#8fd3ff', hint: 'Out on the tip of the deck that juts from the tallest tower in Hudson Yards.', where: mon('30hy') },
  { id: 'taxi', name: 'Taxi Gold', color: '#f5b83d', hint: 'On the roof where the ball drops every New Year.', where: roof('timessq', 48, true) },
  { id: 'harbor', name: 'Harbor Teal', color: '#39c9bd', hint: 'Walk the Brooklyn Bridge to its very end.', where: farEnd('brooklyn') },
  { id: 'marquee', name: 'Marquee Pink', color: '#ff7eb6', hint: 'At the little castle that watches the weather in Central Park.', where: roof('belvedere') },
  { id: 'brass', name: 'Cloister Brass', color: '#f08a3c', hint: 'By the tower of the medieval museum at the top of the island.', where: mon('cloisters') },
  { id: 'violet', name: 'Palisade Violet', color: '#b79cff', hint: 'Cross the George Washington Bridge as far as it goes.', where: farEnd('gw') },
  { id: 'midnight', name: 'Midnight Blue', color: '#5c7ad2', hint: 'On the roof of the general\'s tomb, beside its dome.', where: mon('grant') },
];
export const INK_BY_ID = Object.fromEntries(INKS.map((k) => [k.id, k]));
