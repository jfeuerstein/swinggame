// Small shared helpers: math, seeded RNG, event bus.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const sstep = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const TAU = Math.PI * 2;
export function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
export function dampAngle(a, b, lambda, dt) {
  return a + angDiff(a, b) * (1 - Math.exp(-lambda * dt));
}
/** Critically damped spring: moves o[k] toward target with stiffness w (1/s), keeping its velocity in o[kv].
 *  Unlike damp(), a jump in the target never jumps the velocity, so the motion gathers and eases (exact for any dt). */
export function spring(o, k, kv, target, w, dt) {
  const x = o[k] - target,
    v = o[kv] || 0,
    e = Math.exp(-w * dt),
    t = (v + w * x) * dt;
  o[kv] = (v - w * t) * e;
  o[k] = target + (x + t) * e;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.int = (n) => Math.floor(f() * n);
  f.range = (a, b) => a + f() * (b - a);
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.chance = (p) => f() < p;
  f.shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(f() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  return f;
}
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class Emitter {
  constructor() {
    this._l = {};
  }
  on(ev, fn) {
    (this._l[ev] ||= []).push(fn);
    return () => this.off(ev, fn);
  }
  off(ev, fn) {
    const a = this._l[ev];
    if (a) {
      const i = a.indexOf(fn);
      if (i >= 0) a.splice(i, 1);
    }
  }
  // a listener may remove itself (or another) while the event is going out: walk a copy so nobody is skipped
  emit(ev, a, b, c) {
    const l = this._l[ev];
    if (l && l.length) for (const fn of l.slice()) fn(a, b, c);
  }
}

export function pointInPoly(x, z, pts, n) {
  let c = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i * 2],
      zi = pts[i * 2 + 1],
      xj = pts[j * 2],
      zj = pts[j * 2 + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

export function fmtTime(s) {
  s = Math.max(0, s);
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return m + ':' + (r < 10 ? '0' : '') + r;
}
/** Every digit of it, for a price. */
export const fmtFull = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export function fmtNum(n) {
  n = Math.round(n);
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + 'M';
  if (n >= 1e4) return (n / 1e3).toFixed(1) + 'K';
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
