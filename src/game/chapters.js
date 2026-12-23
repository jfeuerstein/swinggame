// Districts ("chapters").  Each one is a real slice of Manhattan with its own time of day, its own package
// (src/game/packages.js DISTRICT_PACKAGE), its own Halcyon flagship and the route tool freeing it hands over
// (`reward`: src/game/gear.js).  They are listed in the order the campaign wins them back (src/game/campaign.js):
// Midtown first, Harlem & The Heights last.  The centre is a real lat/lon and the radius bounds where orders can be
// placed.
/**
 * Where a new courier first stands in the open city: a roof on 6th Avenue by Bryant Park.  A wide, straight
 * avenue lined with tall anchors forgives a first swing; the old start in the Financial District's narrow
 * canyons put new players into a wall in seconds and into the river within a minute.
 */
export const ROAM_START = [40.754, -73.9845];

export const CHAPTERS = [
  {
    id: 'midtown',
    name: 'Midtown',
    sub: 'Times Sq · Rockefeller · Grand Central',
    lat: 40.757,
    lon: -73.981,
    radius: 900,
    time: 'dusk',
    level: 1,
    boss: { at: 'midtown', name: 'Marquee', title: 'Halcyon Broadcast Platform', hp: 16, shields: 4 },
    reward: 'b_spring',
    start: [40.758, -73.9855],
  },
  {
    id: 'chelsea',
    name: 'Chelsea & Flatiron',
    sub: 'High Line · Flatiron · Empire State',
    lat: 40.7445,
    lon: -73.993,
    radius: 950,
    time: 'morning',
    level: 2,
    boss: { at: 'chelsea', name: 'Skylark', title: 'Halcyon Interceptor', hp: 14, shields: 4 },
    reward: 'g_long',
    start: [40.7411, -73.9897],
  },
  {
    id: 'downtown',
    name: 'Downtown Loop',
    sub: 'SoHo · Village · Lower East Side',
    lat: 40.725,
    lon: -73.996,
    radius: 900,
    time: 'day',
    level: 3,
    boss: { at: 'downtown', name: 'Gridlock', title: 'Halcyon Traffic Warden', hp: 12, shields: 4 },
    reward: 'b_gecko',
    start: [40.7308, -73.9973],
  },
  {
    id: 'fidi',
    name: 'Financial District',
    sub: 'Wall St · Battery · WTC',
    lat: 40.7085,
    lon: -74.0095,
    radius: 650,
    time: 'golden',
    level: 4,
    boss: { at: 'fidi', name: 'Ledger', title: 'Halcyon Audit Carrier', hp: 10, shields: 3 },
    reward: 'b_rocket',
    start: [40.7074, -74.0113],
  },
  {
    id: 'uptown',
    name: 'Uptown',
    sub: 'Central Park · Upper East & West',
    lat: 40.776,
    lon: -73.969,
    radius: 1300,
    time: 'storm',
    level: 5,
    boss: { at: 'uptown', name: 'Canopy', title: 'Halcyon Weather Rig', hp: 18, shields: 5 },
    reward: 'x_wing',
    start: [40.7681, -73.9819],
  },
  {
    id: 'harlem',
    name: 'Harlem & The Heights',
    sub: 'Harlem · Morningside · Washington Heights',
    lat: 40.812,
    lon: -73.95,
    radius: 1400,
    time: 'night',
    level: 6,
    boss: { at: 'harlem', name: 'Halcyon Prime', title: 'The Dispatcher', hp: 22, shields: 5 },
    reward: 'g_winch',
    start: [40.81, -73.95],
  },
];
export const CHAPTER_BY_ID = Object.fromEntries(CHAPTERS.map((c) => [c.id, c]));

export function xpForLevel(l) {
  return Math.round(220 * Math.pow(l, 1.45));
}
/** What a shift is worth in XP: so much for a tip of its pay, and for a delivery. */
export const xpFor = (pay, calls) => Math.round(pay * 2.6 + calls * 40);
