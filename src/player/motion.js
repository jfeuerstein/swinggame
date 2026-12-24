// Procedural motion on top of the clips (src/player/avatar.js decides when and how much):
//
//   dead blending   a change of clip carries on the old pose's motion and eases into the new clip, instead of
//                   cross-fading two clips (smooth in velocity as well as position, clean when interrupted, and only
//                   one clip is evaluated)
//   springs         follow-through: limbs that track the clip a little loosely (so they overshoot when a shape
//                   flings open), and bones that lag the body's turns and jolts and swing back through
//   two-bone IK     a hand on the rope, a hand reaching for the next line, legs that reach for the ground and stay
//                   planted while the hips sink into a landing
//
// After the techniques in Daniel Holden's "Dead Blending" and "Spring-It-On" articles (see docs/ANIMATION.md).
// The pose the mixer (and the dead blend) makes is kept as the base; every layer starts from it each frame, so
// nothing accumulates, and on frames where the mixer does not run (posing on twos, a held frame) the last result
// is put back as it was.
//
// three.js's mixer only writes a bone when the clip's value for it has changed since its last update, so under a
// held pose (a trick shape is one frame) a bone keeps whatever was drawn last.  sync() tells the two apart: a bone
// still exactly as this module left it was not written, and gets the mixer's last value back.
import * as THREE from 'three';
import { clamp } from '../core/util.js';

const _q = new THREE.Quaternion(),
  _q2 = new THREE.Quaternion(),
  _q3 = new THREE.Quaternion(),
  _pw = new THREE.Quaternion(),
  _A = new THREE.Vector3(),
  _B = new THREE.Vector3(),
  _C = new THREE.Vector3(),
  _T = new THREE.Vector3(),
  _J = new THREE.Vector3(),
  _E = new THREE.Vector3(),
  _n = new THREE.Vector3(),
  _h = new THREE.Vector3(),
  _u1 = new THREE.Vector3(),
  _u2 = new THREE.Vector3(),
  _v = new THREE.Vector3(),
  _w = new THREE.Vector3();
const MAX_W = 25; // rad/s: the fastest a dead blend carries a bone on (a pose snapped by a clip is not a velocity)

/** The rotation vector (axis × angle) of a unit quaternion, the short way round. */
export function logQ(q, out) {
  let x = q.x,
    y = q.y,
    z = q.z,
    w = q.w;
  if (w < 0) {
    x = -x;
    y = -y;
    z = -z;
    w = -w;
  }
  const s = Math.hypot(x, y, z),
    k = s > 1e-7 ? (2 * Math.atan2(s, w)) / s : 2;
  return out.set(x * k, y * k, z * k);
}
/** The quaternion of a rotation vector. */
export function expQ(x, y, z, out) {
  const a = Math.hypot(x, y, z);
  if (a < 1e-8) return out.identity();
  const s = Math.sin(a / 2) / a;
  return out.set(x * s, y * s, z * s, Math.cos(a / 2));
}
/** Turns a bone by a world-space rotation about its own joint. */
export function turnWorld(bone, r) {
  bone.parent.getWorldQuaternion(_pw);
  _q3.copy(_pw).invert().multiply(r).multiply(_pw);
  bone.quaternion.premultiply(_q3).normalize();
}
const smooth = (x) => x * x * (3 - 2 * x);
/** Part of the way (0..1) from one quaternion to another, into the first: by the way they are written, be it the longer. */
function arc(q, to, k) {
  const c = q.dot(to);
  if (c > 0.999 || c < -0.95) return q.slerp(to, k); // (next to nothing between them; or all but a whole turn, which is nothing too)
  const a = Math.acos(c),
    s = Math.sin(a),
    u = Math.sin((1 - k) * a) / s,
    v = Math.sin(k * a) / s;
  return q.set(q.x * u + to.x * v, q.y * u + to.y * v, q.z * u + to.z * v, q.w * u + to.w * v).normalize();
}

/**
 * Per-bone spring settings: w natural frequency (rad/s), z damping ratio, spin how much the bone lags the body's
 * turns, jolt how much it swings against a sudden change of velocity, max the furthest it lags (radians).
 */
const LAG = {
  spine_02: { w: 15, z: 0.6, spin: 0.05, jolt: 0.05, max: 0.25 },
  spine_03: { w: 15, z: 0.6, spin: 0.05, jolt: 0.05, max: 0.25 },
  neck_01: { w: 13, z: 0.5, spin: 0.06, jolt: 0.08, max: 0.3 },
  Head: { w: 13, z: 0.5, spin: 0.05, jolt: 0.06, max: 0.3 },
  clavicle_l: { w: 16, z: 0.45, spin: 0.06, jolt: 0.06, max: 0.3 },
  clavicle_r: { w: 16, z: 0.45, spin: 0.06, jolt: 0.06, max: 0.3 },
  upperarm_l: { w: 13, z: 0.35, spin: 0.1, jolt: 0.14, max: 0.55 },
  upperarm_r: { w: 13, z: 0.35, spin: 0.1, jolt: 0.14, max: 0.55 },
  lowerarm_l: { w: 12, z: 0.3, spin: 0.06, jolt: 0.1, max: 0.45 },
  lowerarm_r: { w: 12, z: 0.3, spin: 0.06, jolt: 0.1, max: 0.45 },
  thigh_l: { w: 15, z: 0.45, spin: 0.07, jolt: 0.08, max: 0.4, legs: true },
  thigh_r: { w: 15, z: 0.45, spin: 0.07, jolt: 0.08, max: 0.4, legs: true },
  calf_l: { w: 14, z: 0.4, spin: 0.05, jolt: 0.07, max: 0.4, legs: true },
  calf_r: { w: 14, z: 0.4, spin: 0.05, jolt: 0.07, max: 0.4, legs: true },
};
/** The limbs that follow the clip a little loosely (natural frequency, damping): they arrive late and overshoot. */
const LOOSE = {
  upperarm_l: [20, 0.42],
  upperarm_r: [20, 0.42],
  lowerarm_l: [17, 0.38],
  lowerarm_r: [17, 0.38],
  hand_l: [16, 0.4],
  hand_r: [16, 0.4],
  thigh_l: [22, 0.5],
  thigh_r: [22, 0.5],
  calf_l: [19, 0.45],
  calf_r: [19, 0.45],
};
// the bones the layers touch, parents before children (their base pose is put back each frame, and their result
// kept for the frames the mixer skips)
const LAYERED = [
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'neck_01',
  'Head',
  'clavicle_l',
  'clavicle_r',
  'upperarm_l',
  'upperarm_r',
  'lowerarm_l',
  'lowerarm_r',
  'hand_l',
  'hand_r',
  'thigh_l',
  'thigh_r',
  'calf_l',
  'calf_r',
  'foot_l',
  'foot_r',
];

/** The most a reaching limb's elbow or knee comes round in a frame (rad). */
const TURN = 0.35;

export class BodyMotion {
  constructor(bones) {
    this.b = bones;
    this.list = Object.values(bones);
    this.frame = 0;
    this.bends = new Map(); // which way each limb that reaches was bending, and the frame it did
    const n = this.list.length;
    // (doubles: sync() compares them with the bones exactly)
    this.mix = new Float64Array(n * 4); // what the mixer last wrote to each bone
    this.left = new Float64Array(n * 4); // ...and what was drawn last frame, on top of it
    this.base = new Float64Array(n * 4); // the clip's pose (after the dead blend), local rotations
    this.prev = new Float64Array(n * 4); // ...the pose before it
    this.src = new Float64Array(n * 4); // a dead blend: the pose it started from
    this.dest = new Float64Array(n * 4); // ...the one it is going to, as it was last frame
    this.fresh = true; // (none yet)
    this.vel = new Float64Array(n * 3); // ...and how fast each bone was turning (rad/s, rotation vectors)
    this.pos = this.list.map((o) => (o.name === 'pelvis' || o.name === 'root' ? o : null)); // the bones a clip moves
    this.mixPos = this.list.map(() => new THREE.Vector3());
    this.leftPos = this.list.map(() => new THREE.Vector3());
    this.basePos = this.list.map(() => new THREE.Vector3());
    this.prevPos = this.list.map(() => new THREE.Vector3());
    this.srcPos = this.list.map(() => new THREE.Vector3());
    this.velPos = this.list.map(() => new THREE.Vector3());
    this.index = new Map(this.list.map((o, i) => [o, i]));
    this.caps = 0;
    this.capDt = 1 / 60;
    this.t = 0;
    this.T = 0; // dead blend: time since it began, and how long it lasts (0: none)
    this.layered = LAYERED.map((n) => bones[n]).filter(Boolean);
    this.out = this.layered.map(() => new THREE.Quaternion());
    this.outPelvis = new THREE.Vector3();
    this.ready = false;
    // springs: lag (world rotation vectors) and the loose limbs (local rotations)
    this.lag = Object.entries(LAG)
      .filter(([n]) => bones[n])
      .map(([n, s]) => ({ bone: bones[n], s, th: new THREE.Vector3(), tv: new THREE.Vector3() }));
    this.loose = Object.entries(LOOSE)
      .filter(([n]) => bones[n])
      .map(([n, [w, z]]) => ({ bone: bones[n], w, z, q: new THREE.Quaternion(), v: new THREE.Vector3(), i: 0, live: false }));
    for (const l of this.loose) l.i = this.index.get(l.bone);
  }

  // ------------------------------------------------------------------ the mixer's pose
  /** Right after the mixer has run: puts its pose back on the bones it did not write (see the top of this file). */
  sync() {
    const L = this.list,
      M = this.mix,
      F = this.left;
    this.frame++;
    for (let i = 0; i < L.length; i++) {
      const q = L[i].quaternion,
        o = i * 4;
      if (q.x === F[o] && q.y === F[o + 1] && q.z === F[o + 2] && q.w === F[o + 3]) q.set(M[o], M[o + 1], M[o + 2], M[o + 3]);
      else {
        M[o] = q.x;
        M[o + 1] = q.y;
        M[o + 2] = q.z;
        M[o + 3] = q.w;
      }
      if (this.pos[i]) {
        const p = L[i].position;
        if (p.equals(this.leftPos[i])) p.copy(this.mixPos[i]);
        else this.mixPos[i].copy(p);
      }
    }
  }
  /** At the end of the frame: what was drawn, for sync() to recognise next time. */
  seal() {
    const L = this.list,
      F = this.left;
    for (let i = 0; i < L.length; i++) {
      const q = L[i].quaternion,
        o = i * 4;
      F[o] = q.x;
      F[o + 1] = q.y;
      F[o + 2] = q.z;
      F[o + 3] = q.w;
      if (this.pos[i]) this.leftPos[i].copy(L[i].position);
    }
  }

  // ------------------------------------------------------------------ dead blending
  /** Keeps the pose the mixer (and the blend) just made as the base, and the one before it for a velocity. */
  capture(dt) {
    const L = this.list;
    this.prev.set(this.base);
    for (let i = 0; i < L.length; i++) {
      const q = L[i].quaternion,
        o = i * 4;
      this.base[o] = q.x;
      this.base[o + 1] = q.y;
      this.base[o + 2] = q.z;
      this.base[o + 3] = q.w;
      if (this.pos[i]) {
        this.prevPos[i].copy(this.basePos[i]);
        this.basePos[i].copy(L[i].position);
      }
    }
    this.capDt = Math.max(dt, 1 / 240);
    this.caps++;
  }

  /** A change of clip: remember the pose shown now and how it was moving, to carry it on for `T` seconds. */
  start(T) {
    if (this.caps < 1 || !(T > 0)) {
      this.T = 0;
      return;
    }
    this.src.set(this.base);
    const moving = this.caps >= 2;
    for (let i = 0; i < this.list.length; i++) {
      const o = i * 4,
        v = i * 3;
      if (moving) {
        _q.set(this.base[o], this.base[o + 1], this.base[o + 2], this.base[o + 3]);
        _q2.set(this.prev[o], this.prev[o + 1], this.prev[o + 2], this.prev[o + 3]).invert();
        logQ(_q.multiply(_q2), _v).divideScalar(this.capDt);
        const s = _v.length();
        if (s > MAX_W) _v.multiplyScalar(MAX_W / s);
      } else _v.set(0, 0, 0);
      this.vel[v] = _v.x;
      this.vel[v + 1] = _v.y;
      this.vel[v + 2] = _v.z;
      if (this.pos[i]) {
        this.srcPos[i].copy(this.basePos[i]);
        if (moving) this.velPos[i].copy(this.basePos[i]).sub(this.prevPos[i]).divideScalar(this.capDt).clampLength(0, 6);
        else this.velPos[i].set(0, 0, 0);
      }
    }
    this.t = 0;
    this.T = T;
    this.fresh = true;
  }

  /** After the mixer has posed the new clip: the old pose, carried on and slowing, eased into it. */
  blend(dt) {
    if (!(this.T > 0)) return;
    this.t += dt;
    if (this.t >= this.T) {
      this.T = 0;
      return;
    }
    const L = this.list,
      x = this.t / this.T,
      w = smooth(x),
      // the old motion carries on and dies away: the distance covered by a velocity decaying with a half-life
      // of half the blend
      lam = Math.LN2 / Math.max(0.025, this.T * 0.5),
      f = (1 - Math.exp(-lam * this.t)) / lam;
    for (let i = 0; i < L.length; i++) {
      const o = i * 4,
        v = i * 3;
      expQ(this.vel[v] * f, this.vel[v + 1] * f, this.vel[v + 2] * f, _q);
      _q.multiply(_q2.set(this.src[o], this.src[o + 1], this.src[o + 2], this.src[o + 3]));
      // the way round is chosen once: with the two poses near half a turn apart, the shorter way changes from one frame to
      // the next, and the limb would snap across with it
      const to = _q2.copy(L[i].quaternion),
        D = this.dest;
      if ((this.fresh ? _q.dot(to) : D[o] * to.x + D[o + 1] * to.y + D[o + 2] * to.z + D[o + 3] * to.w) < 0) to.set(-to.x, -to.y, -to.z, -to.w);
      D[o] = to.x;
      D[o + 1] = to.y;
      D[o + 2] = to.z;
      D[o + 3] = to.w;
      L[i].quaternion.copy(arc(_q, to, w));
      if (this.pos[i]) {
        _v.copy(this.srcPos[i]).addScaledVector(this.velPos[i], f);
        L[i].position.lerpVectors(_v, L[i].position, w);
      }
    }
    this.fresh = false;
  }

  // ------------------------------------------------------------------ the layers
  /** Puts the base pose back on the layered bones (the start of every frame the layers run). */
  restore() {
    for (const o of this.layered) {
      const i = this.index.get(o) * 4;
      o.quaternion.set(this.base[i], this.base[i + 1], this.base[i + 2], this.base[i + 3]);
    }
    const p = this.b.pelvis;
    if (p) p.position.copy(this.basePos[this.index.get(p)]);
  }
  /** Keeps what the layers made, for the frames the mixer skips. */
  keep() {
    this.layered.forEach((o, i) => this.out[i].copy(o.quaternion));
    if (this.b.pelvis) this.outPelvis.copy(this.b.pelvis.position);
    this.ready = true;
  }
  /** Puts back the last frame's result (posing on twos, a held frame). */
  hold() {
    if (!this.ready) return;
    this.layered.forEach((o, i) => o.quaternion.copy(this.out[i]));
    if (this.b.pelvis) this.b.pelvis.position.copy(this.outPelvis);
  }

  /**
   * The loose limbs: each follows its clip rotation on an underdamped spring, so a limb flung out arrives a moment
   * late and overshoots.  `k` (0..1) is how loose (0 on the ground, where the feet must land where the clip puts
   * them).  When tight, the springs sit on the clip, so loosening never jumps.
   */
  follow(dt, k) {
    for (const l of this.loose) {
      const o = l.i * 4,
        tq = _q.set(this.base[o], this.base[o + 1], this.base[o + 2], this.base[o + 3]);
      if (!l.live || k <= 0.001) {
        l.q.copy(tq);
        l.v.set(0, 0, 0);
        l.live = true;
        if (k <= 0.001) continue;
      }
      const n = Math.max(1, Math.ceil(dt / (1 / 120))),
        h = dt / n;
      for (let s = 0; s < n; s++) {
        // error as a rotation vector, in the parent's frame
        logQ(_q2.copy(tq).multiply(_q3.copy(l.q).invert()), _v);
        l.v.addScaledVector(_v, l.w * l.w * h).multiplyScalar(1 / (1 + 2 * l.z * l.w * h));
        l.q.premultiply(expQ(l.v.x * h, l.v.y * h, l.v.z * h, _q3)).normalize();
      }
      // never more than about half a radian from the clip
      logQ(_q2.copy(l.q).multiply(_q3.copy(tq).invert()), _v);
      if (_v.length() > 0.5) {
        _v.setLength(0.5);
        l.q.copy(expQ(_v.x, _v.y, _v.z, _q3).multiply(tq));
      }
      l.bone.quaternion.copy(tq).slerp(l.q, k);
    }
  }

  /**
   * Lag: bones that trail the body's turns and swing back through when it stops, and swing against a jolt (the line
   * biting, a landing).  `dw` is the change in the body's angular velocity this frame and `dv` the change in its
   * velocity (both world space); `legs` 0..1 says how much the legs join in (in the air, not on a line or the ground).
   */
  lagStep(dt, dw, dv, legs) {
    this.legsK = legs;
    for (const g of this.lag) {
      const s = g.s,
        k = s.legs ? legs : 1;
      // the bone's own axis (bones run along their y): a limb held out swings against a jolt, one hanging does not
      _u1.set(0, 1, 0).applyQuaternion(g.bone.getWorldQuaternion(_q));
      g.tv.addScaledVector(dw, -s.spin * k);
      g.tv.addScaledVector(_w.crossVectors(_u1, dv), -s.jolt * k);
      const n = Math.max(1, Math.ceil(dt / (1 / 120))),
        h = dt / n;
      for (let i = 0; i < n; i++) {
        g.tv.addScaledVector(g.th, -s.w * s.w * h).multiplyScalar(1 / (1 + 2 * s.z * s.w * h));
        g.th.addScaledVector(g.tv, h);
      }
      if (g.th.length() > s.max) g.th.setLength(s.max);
    }
  }
  /** Applies the lag (parents first, so it adds up down a limb); the legs' only as far as they are free to swing. */
  lagApply() {
    for (const g of this.lag) {
      const k = g.s.legs ? (this.legsK ?? 1) : 1;
      if (k * k * g.th.lengthSq() > 1e-7) turnWorld(g.bone, expQ(g.th.x * k, g.th.y * k, g.th.z * k, _q));
    }
  }
  /** A body put back on after a while (a change of crew member): nothing it remembers is current. */
  reset() {
    this.left.fill(NaN); // so sync() takes every bone as written
    this.caps = 0;
    this.T = 0;
    this.ready = false;
    this.lagReset();
  }
  /** Lets the lag settle at once (a teleport, a new body). */
  lagReset() {
    for (const g of this.lag) {
      g.th.set(0, 0, 0);
      g.tv.set(0, 0, 0);
    }
    for (const l of this.loose) l.live = false;
  }

  /**
   * Two-bone IK: turns `a` (upper arm or thigh) and `b` (forearm or shin) so the end of `c` reaches toward `target`
   * (world), the middle joint bending the way it already bends, or toward `hint` when the limb is straight.
   * `w` blends from the clip's reach (0) to the target (1).
   */
  reach(a, b, c, target, w, hint) {
    if (!(w > 0.001) || !a || !b || !c) return;
    a.getWorldPosition(_A);
    b.getWorldPosition(_B);
    c.getWorldPosition(_C);
    const l1 = _A.distanceTo(_B),
      l2 = _B.distanceTo(_C);
    // round from where the clip has it to the target, about the shoulder (or hip): straight across, with the two on opposite
    // sides, it would go through the joint, and the limb would snap from one side to the other
    _u1.copy(_C).sub(_A);
    _u2.copy(target).sub(_A);
    const near = _u1.length() || 1e-4,
      far = _u2.length() || 1e-4,
      k = clamp(w, 0, 1);
    _q.identity().slerp(_q2.setFromUnitVectors(_u1.divideScalar(near), _u2.divideScalar(far)), k);
    _T.copy(_u1)
      .applyQuaternion(_q)
      .multiplyScalar(near + (far - near) * k)
      .add(_A);
    _n.copy(_T).sub(_A);
    let d = _n.length();
    if (d < 1e-4) return;
    _n.divideScalar(d);
    d = clamp(d, Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999);
    // the plane the joint bends in: the way it bends now, nudged toward the hint so a straight limb has one
    _h.copy(_B).sub(_A);
    if (hint) _h.addScaledVector(hint, 0.08 * l1);
    _h.addScaledVector(_n, -_h.dot(_n));
    if (_h.lengthSq() < 1e-10) return;
    _h.normalize();
    // a limb nearly straight can find itself bending the other way from one frame to the next: it comes round, it does not flip
    const was = this.bends.get(a);
    if (was && this.frame - was.at < 3) {
      const t = was.n.angleTo(_h);
      if (t > TURN)
        _h.lerp(was.n, 1 - TURN / t)
          .addScaledVector(_n, -_h.dot(_n))
          .normalize();
      was.n.copy(_h);
      was.at = this.frame;
    } else this.bends.set(a, { n: _h.clone(), at: this.frame });
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
      y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    _J.copy(_A).addScaledVector(_n, x).addScaledVector(_h, y);
    _u1.copy(_B).sub(_A).normalize();
    _u2.copy(_J).sub(_A).normalize();
    turnWorld(a, _q.setFromUnitVectors(_u1, _u2));
    b.getWorldPosition(_B);
    c.getWorldPosition(_C);
    _u1.copy(_C).sub(_B).normalize();
    _E.copy(_A).addScaledVector(_n, d);
    _u2.copy(_E).sub(_B).normalize();
    turnWorld(b, _q.setFromUnitVectors(_u1, _u2));
  }
}
