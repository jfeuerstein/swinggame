// The last stretch to a door.  One can be forty metres away and on the wrong side of a tower: a few seconds up a wall and
// down the back, or round by the corner.  That is not the courier's doing, so it is not held against them.  This says
// how many seconds such a building is worth.  An order's drone is given that much longer when it is made, and as
// the courier comes in, the race's number has what is really in front of them in it (src/game/racer.js gauge), so it
// never promises a win that a wall is about to take back.
import { clamp } from '../core/util.js';
import { streetRoute } from './racer.js';

const NEAR = 230, // metres from the door at which what is really in the way starts to count,
  SURE = 110, // and at which nothing else does
  CLOSE = 75, // and from which the race has to be told it as it is: the number at the door is the one that counts,
  LOOK = 0.35, // how often it looks (seconds)
  OVER = 30, // how fast a courier gets up something in the way (m/s: a line goes over it for them, near the door), and
  FLY = 27, // round it; and what a corner costs them (seconds)
  BEND = 0.8,
  OUT = 150, // where they will be coming in from, for an order nobody has yet: this far out (metres), and this high
  HIGH = 35,
  MOST = 9; // the most seconds a building is ever said to cost
const _hit = {};

const sees = (city, a, b) => {
  const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  return l < 4 || !city.raycast(a.x, a.y, a.z, (b.x - a.x) / l, (b.y - a.y) / l, (b.z - a.z) / l, l - 3, _hit, false);
};

/** Seconds what stands between `p` and the door at `to` costs somebody going there: over it or round it, whichever is less. */
export function inTheWay({ city, streets }, p, to) {
  const far = Math.hypot(to.x - p.x, to.z - p.z);
  if (far < 12 || sees(city, { x: p.x, y: p.y + 1.5, z: p.z }, { x: to.x, y: to.y + 5, z: to.z })) return 0;
  let top = 0;
  const n = Math.ceil(far / 7);
  for (let i = 0; i < n; i++) top = Math.max(top, city.heightAt(p.x + ((to.x - p.x) * i) / n, p.z + ((to.z - p.z) * i) / n));
  // (what climbing to the door itself needs is counted already: this is what the building asks on top of that)
  const over = Math.max(0, top - Math.max(p.y, to.y)) / OVER + BEND;
  if (over < BEND * 1.5) return over;
  const way = streetRoute(streets, p, to);
  let len = way ? 0 : 1e9;
  if (way) for (let i = 1; i < way.length; i++) len += Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]);
  return Math.min(MOST, over, Math.max(0, len - far) / FLY + BEND);
}

/** The same for an order as it is made: what will be in the way of whoever brings it from `a` to the door at `b`. */
export function wallOn(world, a, b) {
  const far = Math.hypot(b.x - a.x, b.z - a.z);
  if (far <= OUT) return inTheWay(world, a, b);
  const k = OUT / far,
    x = b.x + (a.x - b.x) * k,
    z = b.z + (a.z - b.z) * k,
    s = world.streets.nearest(x, z, 120) || { x, z };
  return inTheWay(world, { x: s.x, y: Math.max(HIGH, world.city.heightAt(s.x, s.z) + 2), z: s.z }, b);
}

/** Keeps up with it as a courier comes in. */
export class Approach {
  constructor(world) {
    this.world = world;
    this.to = null;
    this.cost = 0; // seconds what is in front of them will take, as last looked at,
    this.extra = 0; // and as the race is told it: eased, so the number slides and does not jump
    this.t = 0;
  }
  /** `p`: the courier; `to`: the door they are racing for (null: none); `wall`: what was put down for it from afar. */
  update(dt, p, to, wall = 0) {
    const fresh = this.to !== to;
    if (!to) return (this.to = null), (this.extra = 0);
    if (fresh) (this.to = to), (this.t = 0);
    const far = Math.hypot(to.x - p.x, to.z - p.z),
      k = clamp((NEAR - far) / (NEAR - SURE), 0, 1);
    if ((this.t -= dt) <= 0) {
      this.t = far < CLOSE ? LOOK / 3 : LOOK;
      this.cost = k > 0 ? inTheWay(this.world, p, to) : wall;
    }
    const goal = wall + (this.cost - wall) * k;
    return (this.extra = fresh ? wall : this.extra + (goal - this.extra) * Math.min(1, dt * (2.5 + 5 * clamp(1.4 * (1 - far / CLOSE), 0, 1)))); // (from what it was told: it slides from there, and is there by the door)
  }
}
