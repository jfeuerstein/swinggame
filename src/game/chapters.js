// Districts ("chapters").  Each one is a real slice of Manhattan with its own
// time of day, call mix and boss.  Add a district by appending an entry; the
// centre is a real lat/lon and the radius bounds where calls can spawn.
/**
 * Where a new courier first stands in the open city: a roof on 6th Avenue by Bryant Park.  A wide, straight
 * avenue lined with tall anchors forgives a first swing; the old start in the Financial District's narrow
 * canyons put new players into a wall in seconds and into the river within a minute.
 */
export const ROAM_START = [40.754, -73.9845];

export const CHAPTERS = [
  {
    id: 'fidi',
    name: 'Financial District',
    sub: 'Wall St · Battery · WTC',
    lat: 40.7085,
    lon: -74.0095,
    radius: 650,
    time: 'golden',
    calls: 4,
    level: 1,
    pool: ['delivery', 'rings', 'signals', 'hunt', 'climb'],
    boss: { name: 'LEDGER', title: 'Halcyon Audit Carrier', hp: 10, shields: 3, fire: 2.6 },
    stars: [50000, 100000, 150000],
    reward: 'g_piston',
    start: [40.7074, -74.0113],
  },
  {
    id: 'downtown',
    name: 'Downtown Loop',
    sub: 'SoHo · Village · Lower East Side',
    lat: 40.725,
    lon: -73.996,
    radius: 900,
    time: 'day',
    calls: 5,
    level: 2,
    pool: ['delivery', 'rings', 'signals', 'hunt', 'chase', 'climb'],
    boss: { name: 'GRIDLOCK', title: 'Halcyon Traffic Warden', hp: 12, shields: 4, fire: 2.3 },
    stars: [70000, 135000, 200000],
    reward: 'b_gecko',
    start: [40.7308, -73.9973],
  },
  {
    id: 'chelsea',
    name: 'Chelsea & Flatiron',
    sub: 'High Line · Flatiron · Empire State',
    lat: 40.7445,
    lon: -73.993,
    radius: 950,
    time: 'morning',
    calls: 5,
    level: 3,
    pool: ['delivery', 'rings', 'signals', 'hunt', 'chase', 'climb'],
    boss: { name: 'SKYLARK', title: 'Halcyon Interceptor', hp: 14, shields: 4, fire: 2.0 },
    stars: [85000, 170000, 255000],
    reward: 'c_plate',
    start: [40.7411, -73.9897],
  },
  {
    id: 'midtown',
    name: 'Midtown',
    sub: 'Times Sq · Rockefeller · Grand Central',
    lat: 40.757,
    lon: -73.981,
    radius: 900,
    time: 'dusk',
    calls: 6,
    level: 4,
    pool: ['delivery', 'rings', 'signals', 'hunt', 'chase', 'climb'],
    boss: { name: 'MARQUEE', title: 'Halcyon Broadcast Platform', hp: 16, shields: 4, fire: 1.8 },
    stars: [100000, 205000, 310000],
    reward: 'b_spring',
    start: [40.758, -73.9855],
  },
  {
    id: 'uptown',
    name: 'Uptown',
    sub: 'Central Park · Upper East & West',
    lat: 40.776,
    lon: -73.969,
    radius: 1300,
    time: 'storm',
    calls: 6,
    level: 5,
    pool: ['delivery', 'rings', 'signals', 'hunt', 'chase', 'climb'],
    boss: { name: 'CANOPY', title: 'Halcyon Weather Rig', hp: 18, shields: 5, fire: 1.6 },
    stars: [120000, 240000, 360000],
    reward: 'x_clock',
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
    calls: 7,
    level: 6,
    pool: ['delivery', 'rings', 'signals', 'hunt', 'chase', 'climb'],
    boss: { name: 'HALCYON PRIME', title: 'The Dispatcher', hp: 22, shields: 5, fire: 1.4 },
    stars: [140000, 280000, 420000],
    reward: 'g_arc',
    start: [40.81, -73.95],
  },
];
export const CHAPTER_BY_ID = Object.fromEntries(CHAPTERS.map((c) => [c.id, c]));

export function xpForLevel(l) {
  return Math.round(220 * Math.pow(l, 1.45));
}
