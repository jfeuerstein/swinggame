// The hero's movement model: tether swinging with real anchor points on real
// buildings, wall running, sprinting, air dashes, dives, ledge zips and homing
// strikes.  Pure simulation — rendering lives in avatar.js.
import * as THREE from 'three';
import { clamp, Emitter, angDiff } from '../core/util.js';

export const BASE_STATS = {
  tether: 92,            // max tether length (m)
  swingAccel: 5.5,       // how hard the hero can lean into a swing (m/s^2); most speed comes from the arc itself
  swingSpeed: 31,        // pumping stops above this speed
  releaseBoost: 3,       // forward kick on any release
  perfectBoost: 7,       // extra kick on a well timed release
  airControl: 1,
  dashCharges: 1, dashPower: 32, dashCooldown: 3.2,
  runSpeed: 13.5, jump: 11.5, climbSpeed: 16,
  maxHp: 100, armor: 0,
  magnet: 6,
  strikeRange: 40, strikeDamage: 1,
  zipRange: 95,
  diveGravity: 1.9,
  doubleJump: 0, glide: 0,
  slideTime: 0.75,       // length of a flicked power slide (s)
  nightSweet: 0,         // how much wider the release window is at night
  diveKeep: 0.86, catchCap: 46,   // a line caught out of a dive keeps at least this share of its speed, up to this cap (m/s)
};

const G = 27;
// Feel constants (kept together so they can be tuned in one place)
const ZIP_SPEED = 78, STRIKE_SPEED = 88;
const EXIT_KEEP_LINE = 8;          // leaving a surface faster than this (m/s) while holding keeps the line armed
const CATCH_CAP = 46;              // the most speed a line catch can hand on along the arc (m/s)
const SWEET_LO = 0.28, SWEET_HI = 0.7, SWEET_MID = 0.49;   // release window, as the upward share of velocity
const STEP_DOWN = 1.3;             // walking off a ledge lower than this just steps down
const MAX_SUBSTEP = 1 / 240;       // physics never integrates a longer step than this, so it feels the same at any refresh rate
// The tether is slightly elastic: it gives when it takes the hero's weight, then settles.
const ROPE_K = 150, ROPE_C = 17;       // spring and damping per unit mass (1/s^2, 1/s)
const R = 0.55;
// Ground feel
const WALK = 3.6, JOG = 7.2;       // a careful step, and where a fresh press starts running from
const MANTLE = 2.7;                // a wall no taller than this (above the feet) is mantled at a run, not climbed
// Tricks.  A swipe in the air (thumb up, no line) starts one; the avatar supplies the body turn.
// axis: the body axis the hero turns about; turns: full turns (sign flips the sense); pose: clip held during it.
// hit: the open shape the body flares into once the turn is done (a diver's tuck opening out), held for a beat.
export const TRICKS = {
  cork:   { name: 'CORKSCREW', axis: 'roll', turns: 1, dur: 0.52, pts: 100, pose: 'Trick_Twist', hit: 'Trick_Star' },
  switch: { name: 'SWITCH FLIP', axis: 'pitch', turns: -1, dur: 0.56, pts: 220, pose: 'Trick_Tuck', hit: 'Trick_Lay' },
  flip:   { name: 'FRONT FLIP', pts: 150 },           // a perfect release (its somersault is the avatar's own)
  dash:   { name: 'DASH', pts: 40 },
  drop:   { name: 'DROP', pts: 40 },
};
const CORK_NAMES = ['CORKSCREW', 'DOUBLE CORK', 'TRIPLE CORK', 'QUAD CORK'];
// The timing of a trick, as a fraction of its duration: a wind-up against the turn, a whip through it that is fastest
// early and coasts in, a little past, and a settle back onto the pose.  WHIP_END is where the turn is done: a queued
// trick may start from there, and coming down after it is a clean landing, not a bail.
export const WIND_END = 0.1, WHIP_END = 0.7;
const WIND = 0.05, OVER = 0.03;               // in turns: how far it winds back, how far the whip carries past
/** Fraction of the trick's full turn at time k (0..1): C1-continuous, starting and ending at rest. */
export function trickCurve(k, turns = 1) {
  const a = WIND / Math.max(1, Math.abs(turns)), o = OVER / Math.max(1, Math.abs(turns));
  if (k <= 0) return 0;
  if (k < WIND_END) return -a * 0.5 * (1 - Math.cos(Math.PI * (k / WIND_END)));
  if (k < WHIP_END) { const x = (k - WIND_END) / (WHIP_END - WIND_END), g = 1 - (1 + 3 * x) * Math.pow(1 - x, 3); return -a + (1 + o + a) * g; }
  if (k < 1) { const x = (k - WHIP_END) / (1 - WHIP_END); return 1 + o * (1 - x * x * (3 - 2 * x)); }
  return 1;
}
const _hit = { t: 0, nx: 0, ny: 0, nz: 0, prism: null, x: 0, y: 0, z: 0 };
const _res = { ground: false, wall: false, roof: false, ceil: false, prism: null, wallPrism: null, nx: 0, nz: 0 };
const D2R = Math.PI / 180;
const FAN = [[16, 54], [30, 46], [46, 40], [8, 64], [28, 68], [62, 38], [78, 36], [0, 58], [20, 30], [36, 17], [56, 14], [22, 22]];

export class Player extends Emitter {
  constructor(world) {
    super();
    this.world = world; this.city = world.city;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.anchor = new THREE.Vector3(); this.pivot = new THREE.Vector3();
    this.stats = { ...BASE_STATS };
    this.radius = R;
    this.getStrikeTarget = null;      // (player) => target | null, supplied by the game
    this.reset(0, 40, 0, 0);
  }

  reset(x, y, z, heading = 0) {
    this.pos.set(x, y, z); this.vel.set(0, 0, 0);
    this.heading = heading;
    this.mode = 'air';
    this.hp = this.stats.maxHp;
    this.airTime = 0; this.groundTime = 0; this.swingTime = 0; this.modeTime = 0;
    this.ropeLen = 0; this.ropeTarget = 0; this.swingLock = 0; this.wallCooldown = 0;
    this.diving = false; this.diveTime = 0;
    this.dash = this.stats.dashCharges; this.dashTimer = 0;
    this.jumpsLeft = this.stats.doubleJump;
    this.lastSide = 1;
    this.wallN = { x: 0, z: 0 }; this.wallPrism = null; this.wallKind = 'up'; this.wallDir = 1;
    this.zipTarget = new THREE.Vector3(); this.zipLaunch = false;
    this.strike = null;
    this.invuln = 0;
    this.onRoof = false; this.steer = 0; this.turnRate = 0;
    this.speed = 0; this.noAnchorT = 0;
    this.gliding = false; this.pushT = 0; this.pushGrace = 0; this.strikeCd = 0;
    // physical read-outs used by the camera, audio, haptics and animation
    this.load = 0;          // tension in the line right now, in g
    this.gForce = 1;        // smoothed acceleration felt by the hero, in g (0 = weightless, 1 = standing)
    this.sweet = false;     // inside the release timing window
    this.lineBlocked = false; this.paceT = 0; this.platform = null; this.holdGrace = false; this.blockedHinted = false; this.noAnchorPressed = false;
    this.floatT = 0; this.tucking = false; this.nearCd = 0; this.sideRepelX = 0; this.sideRepelZ = 0; this.arcSide = -1;
    this.frozen = false;
    this.slideT = 0; this.sliding = false;     // power slide timer; any slide (flicked, or carried out of a fast landing)
    this.moves = [];                           // tricks turning now (the first) and queued after it
    this.chain = []; this.chainPts = 0; this.sigUsed = false;
  }

  /** The trick turning right now, for the avatar: { id, axis, angle (radians), k (0..1), phase, pose, hit }, or null. */
  get spin() {
    const m = this.moves[0];
    if (!m) return null;
    const k = clamp(m.t / m.dur, 0, 1);
    const phase = k < WIND_END ? 'wind' : k < WHIP_END ? 'whip' : 'hold';
    return { id: m.id, axis: m.axis, angle: trickCurve(k, m.turns) * Math.PI * 2 * m.turns * m.dir, k, phase, pose: m.pose, hit: m.hit, kind: m.kind, dir: m.dir };
  }

  get fx() { return -Math.sin(this.heading); }
  get fz() { return -Math.cos(this.heading); }
  get feetY() { return this.pos.y - R; }

  // ------------------------------------------------------------------ intents
  _intent(ev, inp) {
    if (this.frozen) return;
    if (ev === 'boost') {
      if (this.mode === 'ground') return this._jump(1);
      if (this.mode === 'wall') return this._wallJump();
      if (this.mode === 'zip' || this.mode === 'strike') return;
      if ((this.mode === 'air' || this.mode === 'swing') && this.jumpsLeft > 0 && this.dash <= 0) {
        if (this.mode === 'swing') this._release(false, true);
        this.jumpsLeft--; this.vel.y = Math.max(this.vel.y, 0) + this.stats.jump; this.emit('jump', 'double'); return;
      }
      return this._dash();
    }
    if (ev === 'dive') {
      if (this.mode === 'air' || this.mode === 'swing') {
        if (this.mode === 'swing') this._release(false, true);
        this.diving = true; this.diveTime = 0; this.gliding = false; this.lineBlocked = false;
        this.vel.y = Math.min(this.vel.y, -14);
        this._link('drop');
        this.emit('dive');
      } else if (this.mode === 'wall') { this.mode = 'air'; this.wallCooldown = 0.4; this.vel.x += this.wallN.x * 5; this.vel.z += this.wallN.z * 5; }
      else if (this.mode === 'ground') this._powerSlide();
      return;
    }
    if (ev === 'trickL' || ev === 'trickR') return this._trick(ev === 'trickR' ? 1 : -1);
    if (ev === 'cancel') {
      // the press that just ended was a tap: a line it fired in its first moments was never wanted
      if (this.mode === 'swing' && !this.taut && this.modeTime < 0.32) { this.mode = 'air'; this.airTime = 0.2; this.modeTime = 0; this.swingLock = 0; this.load = 0; this.sweet = false; this.emit('detach'); }
      return;
    }
    if (ev === 'tap') {
      if (this.mode === 'zip' || this.mode === 'strike') return;
      const tgt = this.getStrikeTarget ? this.getStrikeTarget(this) : null;
      if (tgt && this.strikeCd <= 0) return this._startStrike(tgt);
      if (this.mode === 'ground') return this._jump(1);
      const perch = this.findPerch();
      if (perch) return this._startZip(perch, inp.hold);
      if (this.mode === 'wall') return this._wallJump();
      if (this.mode === 'air' && this.jumpsLeft > 0) { this.jumpsLeft--; this.vel.y = Math.max(this.vel.y, 0) + this.stats.jump; this.emit('jump', 'double'); }
    }
  }

  _jump(k) {
    this.lineBlocked = false;
    if (this.platform) { this.vel.x += this.platform.vx || 0; this.vel.z += this.platform.vz || 0; this.platform = null; }     // keep the ride's speed
    const long = this.sliding && Math.hypot(this.vel.x, this.vel.z) > 6;
    this.mode = 'air'; this.airTime = 0; this.modeTime = 0;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (long) {
      // out of a slide: a long, flat leap that keeps everything the slide carried
      const fwd = Math.min(32, sp + 6), hs = sp || 1;
      this.vel.x = (this.vel.x / hs) * fwd; this.vel.z = (this.vel.z / hs) * fwd;
      this.vel.y = this.stats.jump * 0.82 * k;
      this.floatT = 0.35;
    } else {
      this.vel.y = this.stats.jump * k + Math.min(4, sp * 0.18);
      this.vel.x += this.fx * 2.5; this.vel.z += this.fz * 2.5;
    }
    this.sliding = false; this.slideT = 0;
    this.swingLock = 0.16;
    this.emit('jump', long ? 'long' : 'ground');
  }

  /** Flick down on the ground: drop into a fast, low slide (jump out of it for a long jump). */
  _powerSlide() {
    const v = this.vel, hs = Math.hypot(v.x, v.z);
    if (this.platform) return;
    const sp = Math.max(hs, Math.min(18, Math.max(hs + 5, 9)));
    const dx = hs > 1 ? v.x / hs : this.fx, dz = hs > 1 ? v.z / hs : this.fz;
    v.x = dx * sp; v.z = dz * sp;
    this.slideT = this.stats.slideTime; this.sliding = true;
    this.emit('slide', 'power');
  }

  // ------------------------------------------------------------------ tricks
  /** A swipe in the air: a corkscrew that way, a switch flip if it reverses the last one, or the crew member's signature. */
  _trick(dir) {
    if (this.frozen) return;
    // swiping off a line lets go of it into the trick (the lift is the release, timed like any other)
    if (this.mode === 'swing' && this.taut && this.swingTime > 0.3) { this.trickRelease = true; this._release(false); this.trickRelease = false; }
    if (this.mode !== 'air') return;
    if (this.moves.length >= 2) return;                 // one turning and one waiting is plenty
    const last = this.moves[this.moves.length - 1] || null;
    const tricks = this.chain.filter((c) => c.move).length;
    let kind = 'cork';
    if (this.signature && !this.sigUsed && tricks >= 3) kind = 'sig';
    else if (last && last.kind === 'cork' && last.dir !== dir) kind = 'switch';
    const def = kind === 'sig' ? this.signature : TRICKS[kind];
    let name = def.name;
    if (kind === 'cork') {
      // consecutive corkscrews in the same chain build into doubles and triples
      let n = 0;
      for (let i = this.chain.length - 1; i >= 0 && this.chain[i].kind === 'cork'; i--) n++;
      name = CORK_NAMES[Math.min(n, CORK_NAMES.length - 1)];
    }
    if (kind === 'sig') this.sigUsed = true;
    const hit = def.hit || (def.pose === 'Trick_Star' ? 'Trick_Lay' : 'Trick_Star');
    // (several turns get a little more time, so even a triple stays readable at the top of its whip)
    const dur = Math.max(def.dur, Math.abs(def.turns || 1) > 1 ? 0.34 + 0.2 * Math.abs(def.turns) : 0);
    this.moves.push({ id: (this.moveId = (this.moveId || 0) + 1), kind, dir, t: 0, dur, axis: def.axis, turns: def.turns, pose: def.pose, hit });
    this._link(kind, name, true);
    // a little hang time so the turn reads, never enough to stay up forever
    if (this.chain.length < 6 && this.vel.y < 6) this.vel.y += 2.2;
    this.floatT = Math.max(this.floatT, 0.22);
    this.emit('trick', name, kind, dir);
  }

  /** Adds a link to the open trick chain (dashes and drops only count once a chain is open). */
  _link(kind, name, move = false) {
    const def = TRICKS[kind] || this.signature || { pts: 100 };
    if (!move && !this.chain.length && kind !== 'flip') return;
    name = name || def.name;
    const seen = this.chain.filter((c) => c.name === name).length;
    const pts = Math.round((kind === 'sig' ? def.pts || 600 : def.pts) * Math.pow(0.6, seen));        // repeats are worth less
    this.chain.push({ kind, name, pts, move });
    this.chainPts += pts;
    if (!move) this.emit('trickLink', name, kind);
  }

  /** Closes the chain when the hero catches something.  Coming down onto a surface mid-turn is a bail. */
  _bank(how) {
    if (!this.chain.length) { this.moves.length = 0; return; }
    const m = this.moves[0];
    // how much of the turning is still to come (a trick whose whip is done has been landed, even while it settles)
    const left = m ? Math.max(0, 1 - m.t / (m.dur * WHIP_END)) + (this.moves.length - 1) : 0;
    const links = this.chain.length, pts = this.chainPts * links, names = this.chain.map((c) => c.name);
    this.chain = []; this.chainPts = 0; this.sigUsed = false; this.moves.length = 0;
    if (how === 'land' && left > 0.35) { this.emit('bail', names); return false; }
    this.emit('trickBank', { names, pts, links, how });
    return true;
  }

  _wallJump() {
    this.lineBlocked = false;
    const n = this.wallN, sp = Math.max(12, this.speed * 0.8);
    // leap away from the wall, turning to face outward
    this.heading = Math.atan2(-n.x, -n.z);
    if (this.wallKind === 'up' && Math.abs(this.steer) > 0.35) {
      // steering while climbing kicks off to that side and turns a quarter, not all the way round
      const d = this.steer > 0 ? 1 : -1, tx = n.z * d, tz = -n.x * d;
      this.vel.set(n.x * 7 + tx * sp * 0.85, 11.5, n.z * 7 + tz * sp * 0.85);
      this.heading = Math.atan2(-(tx + n.x * 0.35), -(tz + n.z * 0.35));
    } else if (this.wallKind === 'side') {
      const tx = -n.z * this.wallDir, tz = n.x * this.wallDir;
      this.vel.set(n.x * 8 + tx * sp, 11, n.z * 8 + tz * sp);
      this.heading = Math.atan2(-(tx + n.x * 0.5), -(tz + n.z * 0.5));
    } else this.vel.set(n.x * sp, 12, n.z * sp);
    this.mode = 'air'; this.airTime = 0; this.wallCooldown = 0.35; this.swingLock = 0.12;
    this.emit('jump', 'wall');
  }

  _dash() {
    if (this.dash <= 0) { this.emit('denied', 'dash'); return; }
    this.dash--;
    if (this.mode === 'swing') this._release(false, true);
    const sp = Math.max(this.stats.dashPower, Math.hypot(this.vel.x, this.vel.z) + 9);
    this.vel.set(this.fx * sp, Math.max(this.vel.y * 0.3, 0) + 7.5, this.fz * sp);
    this.diving = false; this.mode = 'air'; this.swingLock = 0.14;
    this._link('dash');
    this.emit('dash');
  }

  /** Put the hero down on a surface at centre-height y (used for things the city data does not know about). */
  land(y, roof = true) {
    const impact = -this.vel.y;
    this.pos.y = y; this.vel.y = 0;
    this.mode = 'ground'; this.groundTime = 0; this.modeTime = 0; this.onRoof = roof; this.diving = false;
    this._seedPace();
    this.jumpsLeft = this.stats.doubleJump;
    this._bank('land');
    this.emit('land', impact, roof, 0);
  }

  hurt(amount, dx = 0, dz = 0) {
    if (this.invuln > 0 || this.frozen) return false;
    amount = Math.max(1, amount * (1 - this.stats.armor));
    this.hp = Math.max(0, this.hp - amount);
    this.invuln = 1.1; this.hurtT = 1.1;
    if (this.chain.length) { const names = this.chain.map((c) => c.name); this.chain = []; this.chainPts = 0; this.moves.length = 0; this.sigUsed = false; this.emit('bail', names); }
    if (this.mode === 'swing') this._release(false, true);
    if (this.mode === 'zip' || this.mode === 'strike') this.mode = 'air';
    this.vel.x += dx * 9; this.vel.z += dz * 9; this.vel.y += 4;
    this.emit('hurt', amount);
    return true;
  }

  // ------------------------------------------------------------------ tether
  /** Picks a real attachment point on a building ahead/above. Returns true on success. */
  findAnchor(steer) {
    const p = this.pos, city = this.city, st = this.stats;
    const fx = this.fx, fz = this.fz, rx = -fz, rz = fx;
    const side0 = steer > 0.2 ? 1 : steer < -0.2 ? -1 : -this.lastSide;
    let best = -1e9, bx = 0, by = 0, bz = 0, bside = side0;
    const oy = p.y + 0.6;
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? side0 : -side0;
      for (let i = 0; i < FAN.length; i++) {
        const az = FAN[i][0] * D2R * side, el = FAN[i][1] * D2R;
        const ce = Math.cos(el), dx = (fx * Math.cos(az) + rx * Math.sin(az)) * ce, dz = (fz * Math.cos(az) + rz * Math.sin(az)) * ce, dy = Math.sin(el);
        if (!city.raycast(p.x, oy, p.z, dx, dy, dz, st.tether, _hit, false)) continue;
        const gain = _hit.y - p.y;
        if (gain < 3.5 || _hit.t < 9) continue;
        let score = Math.min(gain, 48) / 48 * 2 - Math.abs(_hit.t - 52) / 52 - (FAN[i][0] / 90) * 1.3 + (s === 0 ? 0.55 : 0);
        if (_hit.ny > 0.5) score -= 0.4;
        if (score > best) { best = score; bx = _hit.x; by = _hit.y; bz = _hit.z; bside = side; }
      }
    }
    if (best === -1e9) return false;
    // The rope is drawn to that real point, but the pendulum itself pivots in
    // the plane of travel.  A pure pendulum on a side anchor would drag the
    // hero into the very building they attached to.
    const ox = bx - p.x, oz = bz - p.z;
    // (over low-rise blocks the pivot floats a little above the roofline so short buildings stay swingable)
    const H = clamp(by - p.y, 10, 62);
    const Fd = clamp(ox * fx + oz * fz, 0.38 * H, 0.95 * H);
    const lat = clamp((ox * rx + oz * rz) * 0.08, -0.1 * H, 0.1 * H);
    const px = p.x + fx * Fd + rx * lat, pz = p.z + fz * Fd + rz * lat, py = p.y + H;
    let L = Math.hypot(Fd, lat, H);
    // keep the bottom of the arc clear of whatever is underneath
    // (anything taller than the hero is a wall to run up, not a floor to clear)
    let clear = 0;
    for (const k of [0, 0.5, 1, 1.6]) { const hh = city.heightAt(p.x + fx * Fd * k, p.z + fz * Fd * k); if (hh > clear && hh < p.y + 1.5) clear = hh; }
    const maxL = py - (clear + 4.6);          // (leaves room for the line to stretch at the bottom)
    if (maxL < 8) return false;
    this.anchor.set(bx, by, bz);
    this.pivot.set(px, py, pz);
    this.ropeLen = L; this.ropeTarget = Math.min(L, maxL);
    this.lastSide = bside;
    return true;
  }

  _attach(steer) {
    if (!this.findAnchor(steer)) {
      if (this.noAnchorT <= 0) {
        if (!this.noAnchorPressed) { this.noAnchorPressed = true; this.emit('noanchor'); }
        this.noAnchorT = this.stats.glide > 0 ? 0.2 : 0.8;          // gliding keeps looking for a line several times a second
      }
      return false;
    }
    this.mode = 'swing'; this.swingTime = 0; this.modeTime = 0; this.gliding = false; this.taut = false; this.arcSide = -1; this.tucking = false;
    const wasDive = this.diving; this.diving = false;
    this.catchDive = wasDive && this.diveTime > 0.3;          // the catch that follows keeps more of a dive's speed (stats.diveKeep)
    this._bank('line');
    this.emit('attach', wasDive ? this.diveTime : 0);
    return true;
  }

  _release(auto, silent = false) {
    if (this.mode !== 'swing') return;
    this.mode = 'air'; this.airTime = 0; this.modeTime = 0; this.catchDive = false;
    const v = this.vel, sp = v.length();
    const up = sp > 1 ? v.y / sp : 0;
    const st = this.stats;
    let perfect = false;
    if (!silent) {
      perfect = !auto && this._inSweet(up, sp);
      // the closer to the middle of the window, the bigger the kick
      const q = perfect ? 0.6 + 0.4 * Math.max(0, 1 - Math.abs(up - SWEET_MID) / (SWEET_HI - SWEET_MID)) : 0;
      const k = st.releaseBoost + st.perfectBoost * q;
      const hs = Math.hypot(v.x, v.z) || 1;
      v.x += (v.x / hs) * k; v.z += (v.z / hs) * k;
      v.y += perfect ? 4.5 : up > 0 ? 2.2 : 0.6;
    }
    this.swingLock = silent ? 0.2 : 0.3;
    this.floatT = silent ? 0 : perfect ? 0.6 : 0.4;        // a beat of hang time at the top of the launch
    this.sweet = false; this.load = 0;
    if (perfect && !this.trickRelease) this._link('flip');          // (let go into a trick: the trick is the flourish)
    this.emit(silent ? 'detach' : 'release', perfect, auto);
  }

  /** Inside the release timing window (the gold rope and the PERFECT test share this). */
  _inSweet(up, sp) { const w = this.night ? this.stats.nightSweet : 0; return up > SWEET_LO - w && up < SWEET_HI + w && this.swingTime > 0.35 && sp > 14; }

  /** Ground pace picks up from the speed you arrive with, so landing mid-run keeps you running. */
  _seedPace() {
    const hs = Math.hypot(this.vel.x, this.vel.z), st = this.stats;
    this.paceT = 0.3 + 0.75 * clamp((hs - 3.6) / Math.max(1, st.runSpeed - 3.6), 0, 1);
  }

  /** One rule for every way of leaving a surface while holding: a committed, fast exit keeps the line armed. */
  _exitSurface(hold) {
    this.lineBlocked = hold && Math.hypot(this.vel.x, this.vel.z) < EXIT_KEEP_LINE;
    this.blockedHinted = false;
  }

  /** A ledge or rooftop to zip to, roughly where the player is looking. */
  findPerch() {
    const p = this.pos, city = this.city, range = this.stats.zipRange;
    const fx = this.fx, fz = this.fz, rx = -fz, rz = fx;
    let best = null, bs = 1e9;
    for (const yawOff of [0, -0.22, 0.22]) for (const pitch of [0.2, 0.42, 0.02, -0.25, 0.7, -0.6]) {
      const cp = Math.cos(pitch), c = Math.cos(yawOff), s = Math.sin(yawOff);
      const dx = (fx * c + rx * s) * cp, dz = (fz * c + rz * s) * cp, dy = Math.sin(pitch);
      if (!city.raycast(p.x, p.y + 0.5, p.z, dx, dy, dz, range, _hit, false) || !_hit.prism) continue;
      const pr = _hit.prism;
      let x, y, z;
      if (_hit.ny > 0.5) { x = _hit.x; y = _hit.y + R; z = _hit.z; }
      else {
        if (pr.y1 - _hit.y > 46) continue;
        x = _hit.x - _hit.nx * 1.1; z = _hit.z - _hit.nz * 1.1; y = pr.y1 + R;
        if (city.heightAt(x, z) > pr.y1 + 0.5) continue;
      }
      const d = Math.hypot(x - p.x, y - p.y, z - p.z);
      if (d < 7 || d > range * 1.1) continue;
      const score = d * 0.02 + Math.abs(yawOff) * 2 + Math.abs(pitch - 0.2);
      if (score < bs) { bs = score; best = { x, y, z }; }
    }
    return best;
  }

  _startZip(perch, launch) {
    if (this.mode === 'swing') this._release(false, true);
    this.zipTarget.set(perch.x, perch.y, perch.z);
    this.mode = 'zip'; this.modeTime = 0; this.diving = false; this.zipLaunch = launch;
    this._bank('line');
    this.emit('zip');
  }

  _startStrike(tgt) {
    if (this.mode === 'swing') this._release(false, true);
    this.strike = tgt; this.mode = 'strike'; this.modeTime = 0; this.diving = false;
    this._bank('line');
    this.emit('strikeStart', tgt);
  }

  // ------------------------------------------------------------------ step
  step(dt, inp) {
    if (this.frozen) return;
    this.steer = inp.steer;
    this.swingLock -= dt; this.wallCooldown -= dt; this.noAnchorT -= dt; this.invuln -= dt; this.hurtT = (this.hurtT || 0) - dt; this.strikeCd -= dt; this.modeTime += dt;
    // dash recharge
    if (this.dash < this.stats.dashCharges) {
      this.dashTimer += dt * (this.mode === 'ground' ? 2.2 : 1);
      if (this.dashTimer >= this.stats.dashCooldown) { this.dash++; this.dashTimer = 0; this.emit('dashReady'); }
    } else this.dashTimer = 0;

    if (this.platform && this.mode === 'ground') { this.pos.x += this.platform.dx; this.pos.z += this.platform.dz; } else this.platform = null;
    for (const ev of inp.events) this._intent(ev, inp);
    // after a pause or a menu the thumb is up; a swing in progress carries on until the next press or lift
    if (this.holdGrace && (inp.hold || this.mode !== 'swing')) this.holdGrace = false;
    const hold = inp.hold || this.holdGrace;
    if (!inp.hold) { this.lineBlocked = false; this.noAnchorPressed = false; }      // lifting the thumb always re-arms the line
    // a long fall while still holding clearly wants a line: the block only guards the first moments after stepping off
    if (this.lineBlocked && this.mode === 'air' && (this.airTime > 0.9 || this.vel.y < -16)) this.lineBlocked = false;
    if (hold && this.lineBlocked && this.mode === 'air' && !this.blockedHinted) { this.blockedHinted = true; this.emit('lineBlocked'); }

    this.holdNow = hold;
    // steering: on foot it is quick when slow and a wide carve at a sprint
    const m = this.mode, ghs = Math.hypot(this.vel.x, this.vel.z);
    const groundTurn = this.sliding ? 1.3 : 5.2 - 2.5 * clamp((ghs - 3) / 10.5, 0, 1) + (Math.abs(inp.steer) > 0.85 && ghs > 9 ? 0.9 : 0);
    const turn = m === 'ground' ? groundTurn : m === 'swing' ? 1.55 : m === 'air' ? 1.25 * this.stats.airControl : 0;
    // a turn eases in and out over a few frames (a body has to lean into it) instead of stepping with the thumb
    this.turnRate += (-inp.steer * turn - this.turnRate) * (1 - Math.exp(-(m === 'ground' ? 24 : 13) * dt));
    this.heading += this.turnRate * dt;

    if (m === 'air') {
      this.gliding = this.stats.glide > 0 && hold && this.swingLock <= -0.25 && this.noAnchorT > 0;
      if (hold && !this.lineBlocked && this.swingLock <= 0 && this.airTime > 0.1 && !this.gliding) this._attach(inp.steer);
    } else if (m === 'swing' && !hold) this._release(false);

    const sp = this.vel.length();
    const n = clamp(Math.max(Math.ceil((Math.max(sp, 20) * dt) / 0.42), Math.ceil(dt / MAX_SUBSTEP)), 1, 24), h = dt / n;
    for (let i = 0; i < n; i++) {
      switch (this.mode) {
        case 'air': this._air(h, inp); break;
        case 'swing': this._swing(h, inp); break;
        case 'ground': this._ground(h, hold, inp); break;
        case 'wall': this._wall(h, hold, inp); break;
        case 'zip': this._zip(h, hold); break;
        case 'strike': this._strike(h); break;
      }
    }
    if (this.mode === 'air') { this.airTime += dt; if (this.diving) this.diveTime += dt; } else this.diving = false;
    if (this.mode === 'swing') this.swingTime += dt;
    if (this.mode !== 'ground') { this.sliding = false; this.slideT = 0; }
    // a queued trick starts as soon as the one before has whipped round (the avatar blends the settle away)
    if (this.moves.length) {
      const mv = this.moves[0], before = mv.t < mv.dur * WHIP_END;
      mv.t += dt;
      if (before && mv.t >= mv.dur * WHIP_END) this.emit('trickHit', mv.kind, mv.dir, mv.axis);       // the turn lands on its shape
      if (mv.t >= mv.dur || (this.moves.length > 1 && mv.t >= mv.dur * WHIP_END)) this.moves.shift();
    }
    this.speed = this.vel.length();
    this._feel(dt, hold);
    // world bounds: keep the player over the map
    const b = this.city.bounds;
    if (this.pos.x < b.minx - 900) { this.pos.x = b.minx - 900; this.vel.x = Math.abs(this.vel.x); }
    if (this.pos.x > b.maxx + 900) { this.pos.x = b.maxx + 900; this.vel.x = -Math.abs(this.vel.x); }
    if (this.pos.z < b.minz - 900) { this.pos.z = b.minz - 900; this.vel.z = Math.abs(this.vel.z); }
    if (this.pos.z > b.maxz + 900) { this.pos.z = b.maxz + 900; this.vel.z = -Math.abs(this.vel.z); }
  }

  /** Once per frame: what the hero's body is going through, and the cushion of air along the facades. */
  _feel(dt, hold) {
    const v = this.vel, p = this.pos, m = this.mode;
    // felt acceleration: the line's pull while swinging, nothing in freefall, 1 g with feet down
    const felt = m === 'swing' ? this.load : m === 'ground' || m === 'wall' ? 1 : m === 'zip' || m === 'strike' ? 1.6 : 0;
    this.gForce += (felt - this.gForce) * (1 - Math.exp(-(felt > this.gForce ? 16 : 7) * dt));
    // release timing window
    const up = this.speed > 1 ? v.y / this.speed : 0;
    const sweet = m === 'swing' && this._inSweet(up, this.speed);
    if (sweet && !this.sweet) this.emit('sweet');
    this.sweet = sweet;
    this.floatT -= dt; this.nearCd -= dt;
    this.sideRepelX = 0; this.sideRepelZ = 0;
    if (m !== 'air' && m !== 'swing') return;
    // Facades push back gently, like the cushion of air off a wall, so a line
    // down the middle of a street holds itself.  Skimming one is a near miss.
    const hs = Math.hypot(v.x, v.z);
    if (hs < 12) return;
    const rx = -v.z / hs, rz = v.x / hs;
    for (let side = -1; side <= 1; side += 2) {
      if (!this.city.raycast(p.x, p.y, p.z, rx * side, 0, rz * side, 7, _hit, false)) continue;
      const k = 1 - _hit.t / 7, push = k * k * 30;
      this.sideRepelX -= rx * side * push; this.sideRepelZ -= rz * side * push;
      if (_hit.t < 3.3 && hs > 24 && this.nearCd <= 0 && !this.diving) { this.nearCd = 0.9; this.emit('nearmiss', side, _hit.t); }
    }
    v.x += this.sideRepelX * dt; v.z += this.sideRepelZ * dt;
    const hs2 = Math.hypot(v.x, v.z);
    if (hs2 > 0.1) { v.x *= hs / hs2; v.z *= hs / hs2; }          // steer, do not slow
  }

  _alignVelToHeading(h, rate) {
    // bleed off sideways velocity so the player follows the steering direction
    const rx = -this.fz, rz = this.fx, v = this.vel;
    const lat = v.x * rx + v.z * rz, k = 1 - Math.exp(-rate * h);
    const before = Math.hypot(v.x, v.z);
    v.x -= rx * lat * k; v.z -= rz * lat * k;
    const after = Math.hypot(v.x, v.z);
    // steering redirects momentum instead of destroying it
    if (after > 0.01 && before > after && v.x * this.fx + v.z * this.fz > 0) { const s = before / after; v.x *= s; v.z *= s; }
  }

  _contacts(h, prevVy) {
    const v = this.vel, p = this.pos;
    this.city.collide(p, R, v.y, _res);
    if (_res.ceil && v.y > 0) v.y = 0;
    if (_res.wall) {
      const vn = v.x * _res.nx + v.z * _res.nz;
      if (vn < 0) {
        const pr = _res.wallPrism;
        const tall = pr && pr.y1 - p.y > 1.6;
        const hsp = Math.hypot(v.x, v.z);
        // head-on hits become a wall-run; glancing touches just slide past so the flow is not broken
        const into = hsp > 0.5 ? -vn / hsp : 1;
        const minInto = this.mode === 'swing' ? 0.62 : 0.34;
        if (tall && this.wallCooldown <= 0 && (this.mode === 'air' || this.mode === 'swing') && (hsp > 7 || v.y > 3) && !this.diving && into > minInto) {
          this._enterWall(_res.nx, _res.nz, pr, vn);
          return;
        }
        v.x -= vn * _res.nx * 1.15; v.z -= vn * _res.nz * 1.15;
        if (into <= minInto && hsp > 6) {
          // keep the speed and turn to follow the wall, so a brushed corner never becomes a dead stop
          const k = hsp / (Math.hypot(v.x, v.z) || 1); v.x *= k; v.z *= k;
          if (this.mode !== 'ground') this.heading += angDiff(this.heading, Math.atan2(-v.x, -v.z)) * 0.5;
        }
      }
    }
    if (_res.ground && this.mode !== 'ground' && v.y <= 0.5) {
      if (this.mode === 'swing') this._release(false, true);
      const impact = -prevVy;
      this.onRoof = _res.roof;
      this.mode = 'ground'; this.groundTime = 0; this.modeTime = 0; v.y = 0;
      this.jumpsLeft = this.stats.doubleJump;
      const banked = this._bank('land');
      if (banked === false) { v.x *= 0.35; v.z *= 0.35; }          // came down mid-turn: a stumble
      else if (impact > 30) { v.x *= 0.85; v.z *= 0.85; }
      // a fast landing with the thumb up carries on as a slide instead of skating to a stop on its feet
      this.sliding = banked !== false && !this.holdNow && Math.hypot(v.x, v.z) > 9; this.slideT = 0;
      this._seedPace();
      this.emit('land', impact, _res.roof, this.diving ? this.diveTime : 0);
      this.diving = false;
    }
  }

  _enterWall(nx, nz, prism, vn) {
    const v = this.vel;
    if (this.mode === 'swing') this._release(false, true);
    const tx = -nz, tz = nx;
    const vt = v.x * tx + v.z * tz;
    this.wallN.x = nx; this.wallN.z = nz; this.wallPrism = prism;
    this.wallKind = Math.abs(vt) > Math.abs(vn) * 1.1 && Math.abs(vt) > 10 ? 'side' : 'up';
    this.wallDir = vt >= 0 ? 1 : -1;
    v.x -= vn * nx; v.z -= vn * nz;
    this.mode = 'wall'; this.modeTime = 0; this.diving = false; this.wallFromGround = false;
    this._bank('wall');
    this.jumpsLeft = this.stats.doubleJump;
    if (this.wallKind === 'up') { this.heading = Math.atan2(nx, nz); v.x = 0; v.z = 0; v.y = Math.max(v.y, Math.min(this.stats.climbSpeed, this.speed * 0.7)); }
    else this.heading = Math.atan2(-tx * this.wallDir, -tz * this.wallDir);
    this.emit('wallrun', this.wallKind);
  }

  _air(h, inp) {
    const v = this.vel, p = this.pos, prevVy = v.y;
    let g = G;
    if (this.diving) g *= this.stats.diveGravity;
    if (this.gliding) {
      // wingsuit: trade fall speed for forward speed
      const hs = Math.hypot(v.x, v.z);
      if (v.y < -4) { v.y += (-4 - v.y) * (1 - Math.exp(-3 * h)); const add = 9 * h; v.x += this.fx * add; v.z += this.fz * add; }
      if (hs > 34) { v.x *= 1 - 0.4 * h; v.z *= 1 - 0.4 * h; }
      g *= 0.35;
    }
    // hang time: gravity eases off around the top of a launch, then bites harder on the way down
    if (this.floatT > 0 && Math.abs(v.y) < 8 && !this.diving) g *= 0.5;
    else if (v.y < -4 && !this.diving && !this.gliding) g *= 1.12;
    // holding with no line in reach pulls the knees in and drops toward attachable height
    this.tucking = inp.hold && !this.lineBlocked && this.noAnchorT > 0 && !this.diving && !this.gliding && this.swingLock <= 0 && v.y > -34;
    if (this.tucking) g *= 1.5;
    v.y -= g * h;
    if (v.y < -78) v.y = -78;
    // A dive is a drop, not a glide: sideways and forward speed bleed away in a
    // few metres so you come down on the spot you were over when you flicked.
    if (this.diving) {
      // a little sideways drift lets you correct the drop
      v.x += -this.fz * this.steer * 26 * h; v.z += this.fx * this.steer * 26 * h;
      const k = Math.exp(-9 * h); v.x *= k; v.z *= k;
    }
    this._alignVelToHeading(h, 1.4 * this.stats.airControl);
    // light drag at very high horizontal speed
    const hs = Math.hypot(v.x, v.z);
    if (hs > 36) { const k = 1 - Math.min(1.6, 0.05 * (hs - 36)) * h; v.x *= k; v.z *= k; }
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
    this._contacts(h, prevVy);
  }

  _swing(h, inp) {
    const v = this.vel, p = this.pos, a = this.pivot, st = this.stats, prevVy = v.y;
    // A pendulum that gains energy the way a playground swing does: it falls
    // heavy into the arc and rises light out of it.
    v.y -= G * (v.y < 0 ? 1.22 : 0.84) * h;
    // reel the line in to its working length
    if (this.ropeLen > this.ropeTarget) this.ropeLen = Math.max(this.ropeTarget, this.ropeLen - 30 * h);
    let dx = p.x - a.x, dy = p.y - a.y, dz = p.z - a.z;
    let d = Math.hypot(dx, dy, dz) || 1;
    dx /= d; dy /= d; dz /= d;
    // lean into it: a modest push along the heading, on the swing sphere
    const sp = v.length();
    if (sp < st.swingSpeed && this.taut) {
      let tx = this.fx, ty = 0, tz = this.fz;
      const dot = tx * dx + tz * dz;
      tx -= dx * dot; ty -= dy * dot; tz -= dz * dot;
      const tl = Math.hypot(tx, ty, tz) || 1;
      const acc = st.swingAccel * (dy < 0 ? 1 : 0.4);
      v.x += (tx / tl) * acc * h; v.y += (ty / tl) * acc * h; v.z += (tz / tl) * acc * h;
    }
    this._alignVelToHeading(h, 2.2);
    if (sp > st.swingSpeed + 6) { const k = 1 - Math.min(1.6, 0.05 * (sp - st.swingSpeed - 6)) * h; v.x *= k; v.y *= k; v.z *= k; }

    // --- the line itself: an elastic tether, not a rigid rod
    const ext = d - this.ropeLen;
    let load = 0;
    if (ext > 0) {
      let vr = v.x * dx + v.y * dy + v.z * dz;
      if (!this.taut) {
        // The catch.  Most of the speed is redirected along the arc instead of
        // being thrown away (this is what makes a dive pay off); the rest goes
        // into the line, which is what you feel as it takes your weight.
        this.taut = true;
        const s0 = v.length();
        let tx = v.x - vr * dx, ty = v.y - vr * dy, tz = v.z - vr * dz;
        let tl = Math.hypot(tx, ty, tz);
        if (tl < s0 * 0.25 || tx * this.fx + tz * this.fz < 0) {
          const dot = this.fx * dx + this.fz * dz;
          tx = this.fx - dx * dot; ty = -dy * dot; tz = this.fz - dz * dot; tl = Math.hypot(tx, ty, tz) || 1;
        }
        const dive = this.catchDive; this.catchDive = false;
        const keep = Math.min(Math.max(Math.min(s0, tl), s0 * (dive ? this.stats.diveKeep : 0.86)), Math.max(dive ? this.stats.catchCap : CATCH_CAP, Math.min(s0, tl)));
        const give = clamp(vr * 0.3, 0, 7);
        v.x = (tx / tl) * keep + dx * give; v.y = (ty / tl) * keep + dy * give; v.z = (tz / tl) * keep + dz * give;
        vr = give;
        this.emit('taut', Math.max(0, s0 - 10) / 40, this.ropeLen);
      }
      const pull = Math.max(0, ROPE_K * ext + ROPE_C * vr);
      v.x -= dx * pull * h; v.y -= dy * pull * h; v.z -= dz * pull * h;
      load = pull / G;
      // it only stretches so far
      const maxExt = 0.9 + this.ropeLen * 0.035;
      if (ext > maxExt) {
        const k = (this.ropeLen + maxExt) / d;
        p.x = a.x + dx * d * k; p.y = a.y + dy * d * k; p.z = a.z + dz * d * k;
        const vo = v.x * dx + v.y * dy + v.z * dz;
        if (vo > 0) { v.x -= vo * dx; v.y -= vo * dy; v.z -= vo * dz; }
      }
    }
    this.load = load;
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
    // passing under the pivot is the bottom of the arc: the heaviest moment of the swing
    const side = (p.x - a.x) * this.fx + (p.z - a.z) * this.fz >= 0 ? 1 : -1;
    if (side > 0 && this.arcSide < 0 && this.taut) this.emit('bottom', load, v.length());
    this.arcSide = side;
    this._contacts(h, prevVy);
    if (this.mode !== 'swing') return;
    // let go automatically near the top of the arc
    dy = (p.y - a.y) / (Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) || 1);
    if (this.swingTime > 0.25 && v.y > 0 && (dy > -0.42 || p.y > a.y - 2.5)) this._release(true);
    else if (this.swingTime > 0.6 && v.y > 0 && v.length() < 7) this._release(true);
    else if (this.swingTime > 4) this._release(true);
  }

  _ground(h, hold, inp) {
    const v = this.vel, p = this.pos, st = this.stats;
    this.groundTime += h;
    // Pace builds with the hold: the first instant is a careful step, then a jog that opens into a sprint
    // within half a second.  Pulling the thumb down holds it at a walk.
    this.paceT = hold ? this.paceT + h : Math.max(0, this.paceT - h * 3);
    const ramp = clamp((this.paceT - 0.15) / 0.42, 0, 1);
    let pace = this.paceT < 0.15 ? WALK : JOG + (st.runSpeed - JOG) * (1 - (1 - ramp) * (1 - ramp));
    if (inp.lift < -0.4) pace = Math.min(pace, WALK);
    // a hard sideways drag at the start of a press turns on the spot instead of walking a circle
    if (hold && this.paceT < 0.6) pace *= 1 - clamp((Math.abs(inp.steer) - 0.6) / 0.3, 0, 1);
    // a hard turn at a sprint gives up a little speed for a tighter carve
    pace *= 1 - 0.2 * clamp((Math.abs(inp.steer) - 0.85) / 0.15, 0, 1) * clamp((pace - 9) / 4, 0, 1);
    const hs = Math.hypot(v.x, v.z);
    if (this.slideT > 0) this.slideT -= h;
    // pressing again during a coasting slide gets you up and running at whatever speed is left
    if (this.sliding && this.slideT <= 0 && hold) this.sliding = false;
    if (this.sliding) {
      // low to the ground: little friction while the flick lasts, then a scrubbing stop; steering only bends it
      const nhs = Math.max(0, hs - (this.slideT > 0 ? 4.5 : 14 + 0.3 * hs) * h);
      if (hs > 0.1) { const k = 1 - Math.exp(-2.5 * h); v.x += (this.fx * hs - v.x) * k; v.z += (this.fz * hs - v.z) * k; }
      const cur = Math.hypot(v.x, v.z) || 1;
      v.x *= nhs / cur; v.z *= nhs / cur;
      if (nhs < 2.5 && this.slideT <= 0) { this.sliding = false; if (!hold) { v.x = 0; v.z = 0; } }       // the slide ends in a stop, not a shuffle
    } else if (hold && hs <= pace + 0.5) {
      // speeding up or cruising: follow the heading closely
      const k = 1 - Math.exp(-11 * h);
      v.x += (this.fx * pace - v.x) * k; v.z += (this.fz * pace - v.z) * k;
    } else {
      // arriving faster than the pace (a landing) runs the speed out; letting go plants the feet
      const target = hold ? pace : 0, nhs = Math.max(target, hs - (hold ? 6 : hs > 7 ? 24 : 34) * h);
      if (hold && hs > 0.1) { const dot = (v.x * this.fx + v.z * this.fz) / hs; if (dot < 0.98) { const k = 1 - Math.exp(-6 * h); v.x += (this.fx * hs - v.x) * k; v.z += (this.fz * hs - v.z) * k; } }
      const cur = Math.hypot(v.x, v.z) || 1;
      v.x *= nhs / cur; v.z *= nhs / cur;
    }
    v.y = 0;
    if (this.platform) {
      // standing on something that moves (a cab roof): ride it, step off the edge to leave
      const pf = this.platform;
      p.x += v.x * h; p.z += v.z * h; p.y = pf.top + R;
      if (Math.hypot(p.x - pf.x, p.z - pf.z) > pf.r) { this.platform = null; this.mode = 'air'; this.airTime = 0; v.y = 1; this._exitSurface(hold); }
      return;
    }
    const y0 = p.y;
    p.x += v.x * h; p.z += v.z * h; p.y -= 0.25;
    this.city.collide(p, R, -1, _res);
    if (_res.wall) {
      const pr = _res.wallPrism, vn = v.x * _res.nx + v.z * _res.nz;
      const rise = pr ? pr.y1 - (y0 - R) : 0;
      if (pr && rise < 1.35 && pr.y1 > y0 - R) {
        p.y = pr.y1 + R; p.x -= _res.nx * 0.2; p.z -= _res.nz * 0.2; _res.ground = true;
        if (rise > 0.35) this.emit('stepup', rise);          // the avatar eases the body up and hops it over
      } else if (hold && pr && rise < MANTLE && hs > 5 && this.fx * _res.nx + this.fz * _res.nz < -0.5 && this._mantle(pr, rise, _res.nx, _res.nz)) return;
      else if (hold && pr && pr.y1 - (y0 - R) >= 1.35 && this.wallCooldown <= 0 && (vn < -5 || (this.pushT += h) > 0.22) && this.fx * _res.nx + this.fz * _res.nz < -0.3) {
        // sprinting (or leaning) into a wall turns into a wall-run
        p.y = y0; this.speed = Math.hypot(v.x, v.z); this.pushT = 0;
        this._enterWall(_res.nx, _res.nz, pr, Math.min(vn, -6)); this.wallKind = 'up'; this.heading = Math.atan2(_res.nx, _res.nz);
        this.wallFromGround = true;
        this.vel.set(0, st.climbSpeed * 0.8, 0);
        return;
      } else if (vn < 0) { v.x -= vn * _res.nx; v.z -= vn * _res.nz; }
      this.pushGrace = 0.12;
    } else if ((this.pushGrace -= h) <= 0) this.pushT = 0;      // pressing into a wall touches it only every few substeps: keep the push going between touches
    if (!_res.ground) {
      // a small drop (a lower roof tier, a step) is walked down, not fallen off
      const below = this.city.heightAt(p.x, p.z), drop = (y0 - R) - below;
      if (drop > 0 && drop < STEP_DOWN && this.city.heightAt(p.x + v.x * 0.05, p.z + v.z * 0.05) === below) { p.y = below + R; this.onRoof = below > 0.5; return; }
      // ran off an edge
      p.y = y0; this.mode = 'air'; this.airTime = 0; this.modeTime = 0;
      v.y = 1.5; this.swingLock = 0.1;
      // Stepping off an edge is not a request to swing.  Only a committed run
      // off a roof carries the hold into a line; otherwise press again.
      this._exitSurface(hold);
      this.emit('ledge');
    } else this.onRoof = _res.roof;
  }

  /** Running at a wall about chest height: hop straight up onto it and keep going, instead of climbing it. */
  _mantle(pr, rise, nx, nz) {
    const p = this.pos, v = this.vel, d = R + 0.6;
    const x = p.x - nx * d, z = p.z - nz * d;
    if (Math.abs(this.city.heightAt(x, z) - pr.y1) > 0.3 || this.city.solidAt(x, pr.y1 + 1.4, z)) return false;
    p.set(x, pr.y1 + R, z);
    const k = 0.85; v.x *= k; v.z *= k; v.y = 0;
    // keep only the part of the run that is not straight into the wall we just topped
    this.onRoof = true; this.sliding = false; this.pushT = 0;
    this.emit('mantle', rise);
    return true;
  }

  _wall(h, hold, inp) {
    const v = this.vel, p = this.pos, n = this.wallN, st = this.stats, pr = this.wallPrism;
    const tx = -n.z, tz = n.x;
    if (this.wallKind === 'up') {
      if (hold) {
        const k = 1 - Math.exp(-6 * h);
        v.y += (st.climbSpeed - v.y) * k;
        const lat = -inp.steer * 7;     // steer right moves to the climber's right
        v.x += (tx * lat - v.x) * k; v.z += (tz * lat - v.z) * k;
      } else {
        const k = 1 - Math.exp(-4 * h);
        v.y += (-5 - v.y) * k; v.x *= 1 - k; v.z *= 1 - k;
        if (this.modeTime > 1.4 && v.y < -3) { this.mode = 'air'; this.airTime = 0; this.wallCooldown = 0.5; v.x = n.x * 3; v.z = n.z * 3; return; }
      }
    } else {
      if (!hold || this.modeTime > 2.2) { this.mode = 'air'; this.airTime = 0; this.wallCooldown = 0.45; v.x += n.x * 4; v.z += n.z * 4; return; }
      const sp = Math.max(13, Math.min(this.speed, 30));
      v.x = tx * this.wallDir * sp; v.z = tz * this.wallDir * sp;
      v.y += ((this.modeTime < 1.2 ? 3.5 : -4) - v.y) * (1 - Math.exp(-4 * h));
    }
    p.x += v.x * h - n.x * 0.06; p.y += v.y * h; p.z += v.z * h - n.z * 0.06;
    const top = pr.y1;
    this.city.collide(p, R, 0, _res);
    if (_res.ground && v.y <= 0) { this.mode = 'ground'; this.groundTime = 0; this.onRoof = _res.roof; v.y = 0; this.emit('land', 0, _res.roof, 0); return; }
    // vault over the parapet.  The collider stops reporting the wall a little before the top edge, so a climb
    // that loses the wall within reach of the top is a vault too (not a fall off the "corner").
    if (p.y - R > top - 0.5 || (!_res.wall && this.wallKind === 'up' && p.y - R > top - 1.6)) {
      this.mode = 'air'; this.airTime = 0; this.wallCooldown = 0.3; this.swingLock = 0.25;
      const keep = this.wallKind === 'side' ? Math.hypot(v.x, v.z) : 0;
      v.x = -n.x * 6 + (this.wallKind === 'side' ? tx * this.wallDir * keep : 0); v.z = -n.z * 6 + (this.wallKind === 'side' ? tz * this.wallDir * keep : 0);
      v.y = Math.max(7.5, v.y * 0.6);
      p.y = top + R + 0.3;
      this._exitSurface(hold);          // a climb that tops out lands you on the roof; a fast run along the wall keeps its line
      this.wallFromGround = false;
      this.emit('vault');
      return;
    }
    if (!_res.wall) {
      // ran past the corner of the building
      this.mode = 'air'; this.airTime = 0; this.wallCooldown = 0.25; this.swingLock = 0.1;
      if (this.wallKind === 'up') { v.x += n.x * 2; v.z += n.z * 2; }
      this._exitSurface(hold);
      this.wallFromGround = false;
      this.emit('ledge');
    } else if (_res.wallPrism !== pr && _res.wallPrism) {
      this.wallPrism = _res.wallPrism; n.x = _res.nx; n.z = _res.nz;
    }
  }

  _zip(h, hold) {
    const p = this.pos, t = this.zipTarget, v = this.vel;
    const dx = t.x - p.x, dy = t.y - p.y, dz = t.z - p.z, d = Math.hypot(dx, dy, dz);
    const sp = ZIP_SPEED;
    // never fly through a building on the way (the last few metres may clip the parapet it is landing behind)
    if (d > 3.5 && this.city.raycast(p.x, p.y, p.z, dx / d, dy / d, dz / d, sp * h + R, _hit, true) && d - _hit.t > 3.5) {
      this.mode = 'air'; this.airTime = 0; v.set(_hit.nx * 4, 3, _hit.nz * 4); this.emit('bonk'); return;
    }
    if (d < sp * h + 0.3 || this.modeTime > 2.5) {
      p.copy(t);
      if (hold || this.zipLaunch) {
        // point launch: spring off the ledge
        this.mode = 'air'; this.airTime = 0; this.swingLock = 0.35;
        v.set(this.fx * 24, 15, this.fz * 24);
        this.emit('launch');
      } else { this.mode = 'ground'; this.groundTime = 0; this.onRoof = true; v.set(0, 0, 0); this.emit('land', 0, true, 0); }
      this.jumpsLeft = this.stats.doubleJump;
      return;
    }
    v.set((dx / d) * sp, (dy / d) * sp, (dz / d) * sp);
    this.heading += angDiff(this.heading, Math.atan2(-dx, -dz)) * Math.min(1, 10 * h);
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
  }

  _strike(h) {
    const p = this.pos, t = this.strike, v = this.vel;
    if (!t || t.dead || this.modeTime > 1.3) { this.mode = 'air'; this.airTime = 0; this.strike = null; return; }
    const dx = t.pos.x - p.x, dy = t.pos.y - p.y, dz = t.pos.z - p.z, d = Math.hypot(dx, dy, dz);
    const sp = STRIKE_SPEED;
    this.heading += angDiff(this.heading, Math.atan2(-dx, -dz)) * Math.min(1, 14 * h);
    if (d > 2 && this.city.raycast(p.x, p.y, p.z, dx / d, dy / d, dz / d, sp * h + R, _hit, true)) {
      this.mode = 'air'; this.airTime = 0; this.strike = null; v.set(_hit.nx * 5, 4, _hit.nz * 5); this.strikeCd = 0.25; this.emit('bonk'); return;
    }
    if (d < sp * h + (t.radius || 1.5) + 0.8) {
      this.mode = 'air'; this.airTime = 0; this.strike = null; this.swingLock = 0.22;
      v.set((dx / (d || 1)) * 9, 13.5, (dz / (d || 1)) * 9);
      this.dash = Math.min(this.stats.dashCharges, this.dash + 1);
      this.jumpsLeft = this.stats.doubleJump;
      this.invuln = Math.max(this.invuln, 0.35); this.strikeCd = 0.38;
      this.emit('strikeHit', t);
      return;
    }
    v.set((dx / d) * sp, (dy / d) * sp, (dz / d) * sp);
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
  }
}
