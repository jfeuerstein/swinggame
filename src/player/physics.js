// The movement model's tuning and shared scratch objects (src/player/player.js and the mode files beside it).
// Feel constants are kept together so they can be tuned in one place.
export const G = 27;
export const EXIT_KEEP_LINE = 8; // leaving a surface faster than this (m/s) while holding keeps the line armed
export const CATCH_CAP = 46; // the most speed a line catch can hand on along the arc (m/s)
export const SNATCH = 6; // m/s lost letting go of a line at the bottom of its arc, where it pulls hardest
export const FREE_SPEED = 36, // off the line the air holds back anything faster than this (m/s)...
  FREE_TEMPO = [-6, -2, 2, 5, 8]; // ...give or take, by how many perfect releases in a row the hero is on
export const SWEET_LO = 0.28,
  SWEET_HI = 0.7,
  SWEET_MID = 0.49; // release window, as the upward share of velocity
export const STEP_DOWN = 1.3; // walking off a ledge lower than this just steps down
export const LIP = 0.3; // ...and an edge lower than this is no more than a kerb: walked over, up or down
export const INSIDE = 0.3; // how long anybody is let be inside a building before they are put back out of it (seconds)
export const HUNG = 0.6; // and how long on a line that is going nowhere before it is a climb instead
export const SHIMMY = { least: 0.9, speed: 15 }; // the underside of an overhang: how far out it has to stick (m) to be gone along and not stepped round, and how fast (m/s)
export const MAX_SUBSTEP = 1 / 240; // physics never integrates a longer step than this, so it feels the same at any refresh rate
// The tether is slightly elastic: it gives when it takes the hero's weight, then settles.
export const ROPE_K = 150,
  ROPE_C = 17; // spring and damping per unit mass (1/s^2, 1/s)
// Taking the line in: the most it comes in at (m/s), and how fast it gets to that and slows again (m/s^2).  A line only pulls:
// brought in at full speed and stopped dead it left the hero flying up at the anchor, the line loose, to be caught a second time.
export const REEL = { most: 30, start: 60, stop: 20 };
export const FLOOR = 4.6, // how far over what is under them the bottom of an arc is kept (m)...
  OVERHEAD = 0.22; // ...and the nearest to straight overhead the pivot comes for it, as a share of its height
export const R = 0.55;
// Ground feel
export const WALK = 3.6,
  JOG = 7.2; // a careful step, and where a fresh press starts running from
export const MANTLE = 2.7; // a wall no taller than this (above the feet) is mantled at a run, not climbed
// Tricks.  A swipe in the air (thumb up, no line) starts one; the avatar supplies the body turn.
// axis: the body axis the hero turns about; turns: full turns (sign flips the sense); pose: clip held during it.
// hit: the open shape the body flares into once the turn is done (a diver's tuck opening out), held for a beat.
export const TRICKS = {
  cork: { name: 'CORKSCREW', axis: 'roll', turns: 1, dur: 0.52, pts: 100, pose: 'Trick_Twist', hit: 'Trick_Star' },
  switch: { name: 'SWITCH FLIP', axis: 'pitch', turns: -1, dur: 0.56, pts: 220, pose: 'Trick_Tuck', hit: 'Trick_Lay' },
  flip: { name: 'FRONT FLIP', pts: 150 }, // a perfect release (its somersault is the avatar's own)
  dash: { name: 'DASH', pts: 40 },
  drop: { name: 'DROP', pts: 40 },
  // the city's surfaces (src/player/move_surface.js): each is a link of its own, and any of them starts a chain
  rail: { name: 'LINE RIDE', pts: 180, opens: true },
  railspin: { name: 'LINE SPIN', axis: 'yaw', turns: 1, dur: 0.46, pts: 240, pose: 'Trick_Grab', hit: 'Trick_Star' },
  bounce: { name: 'BOUNCE', pts: 120, opens: true },
  bflip: { name: 'BOUNCE FLIP', axis: 'pitch', turns: 1, dur: 0.55, pts: 260, pose: 'Trick_Tuck', hit: 'Trick_Lay' },
  climb: { name: 'SCAFFOLD RUN', pts: 120, opens: true },
  vault: { name: 'VAULT', pts: 100 },
  kick: { name: 'WALL KICK', pts: 140, opens: true },
  jib: { name: 'JIB RIDE', pts: 220, opens: true },
  sling: { name: 'SLINGSHOT', pts: 200 },
  spire: { name: 'SPIRE WHIP', pts: 300, opens: true },
  spirespin: { name: 'SPIRE SPIN', axis: 'yaw', turns: 2, dur: 0.6, pts: 340, pose: 'Trick_Twist', hit: 'Trick_Star' },
  whip: { name: 'CORNER WHIP', pts: 260, opens: true },
  skim: { name: 'SKIM', pts: 90, opens: true },
  roll: { name: 'ROLL', pts: 80 },
  steam: { name: 'STEAM LIFT', pts: 60, opens: true },
  launch: { name: 'POINT LAUNCH', pts: 120, opens: true }, // (a timed one: src/player/move_chain.js)
};
export const CORK_NAMES = ['CORKSCREW', 'DOUBLE CORK', 'TRIPLE CORK', 'QUAD CORK'];
// The timing of a trick, as a fraction of its duration: a wind-up against the turn, a whip through it that is fastest
// early and coasts in, a little past, and a settle back onto the pose.  WHIP_END is where the turn is done: a queued
// trick may start from there, and coming down after it is a clean landing, not a bail.
export const WIND_END = 0.1,
  WHIP_END = 0.7;
export const WIND = 0.05,
  OVER = 0.03; // in turns: how far it winds back, how far the whip carries past
/** Fraction of the trick's full turn at time k (0..1): C1-continuous, starting and ending at rest. */
export function trickCurve(k, turns = 1) {
  const a = WIND / Math.max(1, Math.abs(turns)),
    o = OVER / Math.max(1, Math.abs(turns));
  if (k <= 0) return 0;
  if (k < WIND_END) return -a * 0.5 * (1 - Math.cos(Math.PI * (k / WIND_END)));
  if (k < WHIP_END) {
    const x = (k - WIND_END) / (WHIP_END - WIND_END),
      g = 1 - (1 + 3 * x) * Math.pow(1 - x, 3);
    return -a + (1 + o + a) * g;
  }
  if (k < 1) {
    const x = (k - WHIP_END) / (1 - WHIP_END);
    return 1 + o * (1 - x * x * (3 - 2 * x));
  }
  return 1;
}
export const _hit = { t: 0, nx: 0, ny: 0, nz: 0, prism: null, x: 0, y: 0, z: 0 };
export const _res = { ground: false, wall: false, roof: false, ceil: false, prism: null, wallPrism: null, nx: 0, nz: 0 };
export const D2R = Math.PI / 180;
export const FAN = [
  [16, 54],
  [30, 46],
  [46, 40],
  [8, 64],
  [28, 68],
  [62, 38],
  [78, 36],
  [0, 58],
  [20, 30],
  [36, 17],
  [56, 14],
  [22, 22],
];
