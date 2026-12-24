// The hero's movement model: tether swinging with real anchor points on real
// buildings, wall running, sprinting, air dashes, dives and ledge zips.
// Pure simulation — rendering lives in avatar.js.
import * as THREE from 'three';
import { clamp, Emitter, angDiff } from '../core/util.js';
import {
  G,
  EXIT_KEEP_LINE,
  FREE_SPEED,
  FREE_TEMPO,
  SWEET_LO,
  SWEET_HI,
  MAX_SUBSTEP,
  INSIDE,
  HUNG,
  R,
  WIND_END,
  WHIP_END,
  trickCurve,
  _hit,
  _res,
} from './physics.js';
import { SwingMoves } from './move_swing.js';
import { GroundMoves } from './move_ground.js';
import { WallMoves } from './move_wall.js';
import { TrickMoves } from './move_tricks.js';
import { ReachMoves } from './move_reach.js';
import { SurfaceMoves } from './move_surface.js';
import { ChainMoves, CHAIN } from './move_chain.js';
import { CARRY_NONE } from '../game/packages.js';
export { TRICKS, trickCurve, WIND_END, WHIP_END } from './physics.js';

export const BASE_STATS = {
  tether: 98.4, // max tether length (m); the old starter reel's reach, kept when gear became the route tools
  swingAccel: 5.5, // how hard the hero can lean into a swing (m/s^2); most speed comes from the arc itself
  swingSpeed: 31, // pumping stops above this speed
  releaseBoost: 3, // forward kick on any release
  perfectBoost: 7, // extra kick on a well timed release
  airControl: 1,
  dashCharges: 1,
  dashPower: 32,
  dashCooldown: 3.2,
  runSpeed: 14.6,
  jump: 11.5,
  climbSpeed: 16,
  magnet: 8.2,
  zipRange: 95,
  diveGravity: 1.9,
  doubleJump: 0,
  glide: 0,
  slideTime: 0.75, // length of a flicked power slide (s)
  diveKeep: 0.86,
  catchCap: 46, // a line caught out of a dive keeps at least this share of its speed, up to this cap (m/s)
  reel: 1, // how fast a held line reels in and out
  doorLine: 58, // how far off the door being raced for a line can be thrown at it (m): the race ends on a throw, not on a landing
  sweet: 0, // how much wider the release window is (a crew member's knack)
  bounce: 1, // how high an awning sends you
  bag: 2, // how many orders the courier can carry at once
};

export { CARRY_NONE }; // what a hero carrying nothing handles like (a package in the bag swaps in its own)

export class Player extends Emitter {
  constructor(world) {
    super();
    this.world = world;
    this.city = world.city;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.anchor = new THREE.Vector3();
    this.pivot = new THREE.Vector3();
    this.stats = { ...BASE_STATS };
    this.radius = R;
    this.surfaces = null; // the city's lines, awnings, scaffolds, jibs and tower tops (src/world/surfaces.js), from the game
    this.cars = null; // the traffic, for skimming its roofs
    this.ext = new THREE.Vector3(); // outside pushes on a hero in the air, in m/s^2 (the wind down an avenue, a steam vent)
    this.wet = 0; // 0..1: rain on the walls
    this.carry = CARRY_NONE; // how the bag handles: gravity, air control, how hard the wind pushes, whether tricks are on
    this.reset(0, 40, 0, 0);
  }

  reset(x, y, z, heading = 0) {
    this.insideT = this.hungT = 0;
    this._open = this._at = this.touched = this.badWay = null;
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.heading = heading;
    this.mode = 'air';
    this.airTime = 0;
    this.groundTime = 0;
    this.swingTime = 0;
    this.modeTime = 0;
    this.ropeLen = 0;
    this.ropeTarget = 0;
    this.swingLock = 0;
    this.wallCooldown = 0;
    this.diving = false;
    this.diveTime = 0;
    this.dash = this.stats.dashCharges;
    this.dashTimer = 0;
    this.jumpsLeft = this.stats.doubleJump;
    this.lastSide = 1;
    this.wallN = { x: 0, z: 0 };
    this.wallPrism = null;
    this.wallKind = 'up';
    this.wallDir = 1;
    this.zipTarget = new THREE.Vector3();
    this.zipLaunch = false;
    this.sprung = 0; // point launches since they last swung, landed or took hold of anything
    this.tugs = 0; // and pulls on a line (src/player/move_chain.js)
    this.tug = null; // the one they are being pulled by now: { x, y, z (where the line is), ... }
    this.asked = null; // what was asked for in the middle of a move, to be done when it lets go
    this.spent = -1; // till when what the thumb does is still the press that launched them (the clock's time)
    this.offer = null; // the ledge a tap would zip to, as it was last looked for (src/player/move_reach.js)
    this.zipS = null; // the zip under way (src/player/move_reach.js)
    this.homing = false; // a boost is on its way into a drone (src/game/knock.js): no line, no whip until it is there
    this.doorFor = null; // the door being raced for (src/game/dispatch.js, src/game/showdown.js),
    this.doorAt = null; // while a line would reach it, or the way round to it (src/player/move_reach.js)
    this.doorT = this.wayT = 0;
    this.ways = 0; // how many corners it has been thrown round since
    this.zipShot = 0; // how far the zip's line has flown out (0..1)
    this.invuln = 0;
    this.hurtT = 0;
    this.onRoof = false;
    this.steer = 0;
    this.turnRate = 0;
    this.speed = 0;
    this.noAnchorT = 0;
    this.gliding = false;
    this.pushT = 0;
    this.pushGrace = 0;
    // physical read-outs used by the camera, audio, haptics and animation
    this.load = 0; // tension in the line right now, in g
    this.gForce = 1; // smoothed acceleration felt by the hero, in g (0 = weightless, 1 = standing)
    this.sweet = false; // inside the release timing window
    this.lineBlocked = false;
    this.paceT = 0;
    this.platform = null;
    this.holdGrace = false;
    this.blockedHinted = false;
    this.noAnchorPressed = false;
    this.floatT = 0;
    this.tucking = false;
    this.nearCd = 0;
    this.sideRepelX = 0;
    this.sideRepelZ = 0;
    this.arcSide = -1;
    this.frozen = false;
    this.slideT = 0;
    this.sliding = false; // power slide timer; any slide (flicked, or carried out of a fast landing)
    this.moves = []; // tricks turning now (the first) and queued after it
    this.chain = [];
    this.chainPts = 0;
    this.sigUsed = false;
    // the city's surfaces and the moves around them (src/player/move_surface.js)
    this.rail = null;
    this.railCd = 0;
    this.padHit = null;
    this.padPress = 0;
    this._held = false;
    this.ride = null; // the free-standing anchor the line is on: { kind: 'jib' | 'spire', ... }
    this.maxRope = 0;
    this.reeling = 0;
    this.reelV = 0; // how fast the line is being taken in to its length (m/s)
    this.whip = null;
    this.whipCd = 0;
    this.whipLook = 0;
    this.whipSeen = null; // the next corner you could whip round (the cue marks it)
    this.climb = null;
    this.climbChk = 0;
    this.clinging = false;
    this.rollQ = 0;
    this.rollT = 0;
    this.skimCd = 0;
    this.tempo = 0; // back-to-back perfect releases, 0..4
    this.tempoT = 0;
    this.clock = 0;
    this.bounceN = 0;
    this.bounceT = -9;
  }

  /** The trick turning right now, for the avatar: { id, axis, angle (radians), k (0..1), phase, pose, hit }, or null. */
  get spin() {
    const m = this.moves[0];
    if (!m) return null;
    const k = clamp(m.t / m.dur, 0, 1);
    const phase = k < WIND_END ? 'wind' : k < WHIP_END ? 'whip' : 'hold';
    return {
      id: m.id,
      axis: m.axis,
      angle: trickCurve(k, m.turns) * Math.PI * 2 * m.turns * m.dir,
      k,
      phase,
      pose: m.pose,
      hit: m.hit,
      kind: m.kind,
      dir: m.dir,
      turns: m.turns,
    };
  }

  get fx() {
    return -Math.sin(this.heading);
  }
  get fz() {
    return -Math.cos(this.heading);
  }
  get feetY() {
    return this.pos.y - R;
  }

  // ------------------------------------------------------------------ intents
  _intent(ev, inp) {
    if (this.frozen) return;
    if (ev !== 'tap' && ev !== 'cancel') this.emit('flick', ev); // (whatever comes of it: something coming at them has been answered)
    // (a tap, or a flick up, whose thumb coming down has launched them already: it is not another zip, nor a boost)
    if (this.mode === 'air' && this.clock < this.spent && (ev === 'tap' || ev === 'boost')) return void (this.spent = -1);
    this._act(ev, inp);
  }
  _act(ev, inp) {
    if (this.mode === 'rail') {
      // on a washing line: a tap hops off, a flick up jumps off, a flick down drops, a swipe spins on it
      if (ev === 'tap') return this._railOff('hop');
      if (ev === 'boost') return this._railOff('boost');
      if (ev === 'dive') return this._railOff('drop');
      if (ev === 'trickL' || ev === 'trickR') return this._railTrick(ev === 'trickR' ? 1 : -1);
      return;
    }
    if (ev === 'cancel' && this.mode !== 'swing') return;
    if (this.mode === 'zip') return this._zipAsk(ev, inp);
    if (this.mode === 'whip' && ev === 'dive') this._whipOut(false); // (let go of the corner, and down)
    if (this.mode === 'pad' || this.mode === 'whip') return this._ask(ev);
    if (ev === 'boost') {
      if (this.mode === 'ground') return this._jump(1);
      if (this.mode === 'wall') return this._wallJump();
      if ((this.mode === 'air' || this.mode === 'swing') && this.jumpsLeft > 0 && this.dash <= 0 && !this.knockAt) {
        // (with a drone picked out it is that they are after: the boost comes out of the Flow)
        if (this.mode === 'swing') this._release(false, true);
        this.jumpsLeft--;
        this.vel.y = Math.max(this.vel.y, 0) + this.stats.jump;
        this.emit('jump', 'double');
        return;
      }
      return this._dash();
    }
    if (ev === 'dive') {
      if (this.mode === 'air' || this.mode === 'swing') {
        if (this.mode === 'swing') this._release(false, true);
        this.diving = true;
        this.diveTime = 0;
        this.gliding = false;
        this.lineBlocked = false;
        this.vel.y = Math.min(this.vel.y, -14);
        this._link('drop');
        this.emit('dive');
      } else if (this.mode === 'wall') {
        this.mode = 'air';
        this.wallCooldown = 0.4;
        this.vel.x += this.wallN.x * 5;
        this.vel.z += this.wallN.z * 5;
      } else if (this.mode === 'ground') this._powerSlide();
      return;
    }
    if (ev === 'trickL' || ev === 'trickR') {
      // on a wall a swipe kicks off it that way
      if (this.mode === 'wall') return this._wallKick(ev === 'trickR' ? 1 : -1);
      return this._trick(ev === 'trickR' ? 1 : -1);
    }
    if (ev === 'cancel') {
      // the press that just ended was a tap: a line it fired in its first moments was never wanted
      if (this.mode === 'swing' && !this.taut && this.modeTime < 0.32) {
        this.mode = 'air';
        this.airTime = 0.2;
        this.modeTime = 0;
        this.swingLock = 0;
        this.load = 0;
        this.sweet = false;
        this.emit('detach');
      }
      return;
    }
    if (ev === 'tap') {
      // just before touching down (or the instant after) a tap is a roll out of the landing
      if (this._queueRoll()) return;
      if (this.mode === 'ground') return this._jump(1);
      if (this.doorAt) return this._doorLine();
      const perch = this._tapPerch();
      if (perch) return this._startZip(perch, inp.hold);
      if (this.mode === 'wall') return this._wallJump();
      if (this.mode === 'air' && this.jumpsLeft > 0) {
        this.jumpsLeft--;
        this.vel.y = Math.max(this.vel.y, 0) + this.stats.jump;
        this.emit('jump', 'double');
      } else if (this.mode === 'air' && !this._tug()) this.emit('denied', 'reach');
    }
  }

  _jump(k) {
    this.lineBlocked = false;
    if (this.platform) {
      this.vel.x += this.platform.vx || 0;
      this.vel.z += this.platform.vz || 0;
      this.platform = null;
    } // keep the ride's speed
    const long = this.sliding && Math.hypot(this.vel.x, this.vel.z) > 6;
    this.mode = 'air';
    this.airTime = 0;
    this.modeTime = 0;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (long) {
      // out of a slide: a long, flat leap that keeps everything the slide carried
      const fwd = Math.min(32, sp + 6),
        hs = sp || 1;
      this.vel.x = (this.vel.x / hs) * fwd;
      this.vel.z = (this.vel.z / hs) * fwd;
      this.vel.y = this.stats.jump * 0.82 * k;
      this.floatT = 0.35;
    } else {
      this.vel.y = this.stats.jump * k + Math.min(4, sp * 0.18);
      this.vel.x += this.fx * 2.5;
      this.vel.z += this.fz * 2.5;
    }
    this.sliding = false;
    this.slideT = 0;
    this.swingLock = 0.16;
    this.emit('jump', long ? 'long' : 'ground');
  }

  _dash() {
    // no charge left: a run may let the hero burn Flow for one (src/game/run.js)
    let more = 9; // what it adds to a hero already going fast (m/s)
    // (or for a second go at a drone, which is only to be had out of the Flow: src/game/dispatch.js _targets)
    if ((this.dash <= 0 || this.knockDear) && this.fuel && this.fuel())
      more = 28; // paid for, so worth it
    else if (this.dash > 0) this.dash--;
    else {
      this.emit('denied', 'dash');
      return;
    }
    if (this.mode === 'swing') this._release(false, true);
    const sp = Math.max(this.stats.dashPower, Math.hypot(this.vel.x, this.vel.z) + (more * this.stats.dashPower) / BASE_STATS.dashPower);
    this.vel.set(this.fx * sp, Math.max(this.vel.y * 0.3, 0) + 7.5, this.fz * sp);
    this.diving = false;
    this.mode = 'air';
    this.swingLock = 0.14;
    if (this.stats.dashRush) this.rush(2.5, this.stats.dashRush); // Afterburner
    this._link('dash');
    this.emit('dash');
  }

  /**
   * Thrown along (vx, vy, vz) by something in the world (a race's start gate): off the ground or the line and into the
   * air with that velocity.  Only from the ground, the air or a swing; anything riding a surface keeps its own way.
   */
  fling(vx, vy, vz) {
    if (this.mode === 'swing') this._release(true, true);
    else if (this.mode !== 'ground' && this.mode !== 'air') return false;
    this.platform = null;
    this.sliding = false;
    this.slideT = 0;
    this.diving = false;
    this.mode = 'air';
    this.airTime = 0;
    this.modeTime = 0;
    this.vel.set(vx, vy, vz);
    this.swingLock = 0.25;
    this.lineBlocked = false;
    this.emit('fling');
    return true;
  }

  /** Turns the hero to look along (x, z), the short way round. */
  face(x, z) {
    this.heading += angDiff(this.heading, Math.atan2(-x, -z));
  }

  /** Put the hero down on a surface at centre-height y (used for things the city data does not know about). */
  land(y, roof = true) {
    const impact = -this.vel.y;
    this.pos.y = y;
    this.vel.y = 0;
    this.mode = 'ground';
    this.groundTime = 0;
    this.modeTime = 0;
    this.onRoof = roof;
    this.diving = false;
    this._seedPace();
    this.jumpsLeft = this.stats.doubleJump;
    this._bank('land');
    this.emit('land', impact, roof, 0);
  }

  /**
   * A knock (a splash, a clip): there is no health, so it costs the trick chain, the Flow and whatever is in the bag.
   * A moment's grace after one, so a single mishap is never counted twice.
   */
  hurt(dx = 0, dz = 0) {
    if (this.invuln > 0 || this.frozen) return false;
    this.invuln = 1.1;
    this.hurtT = 1.1;
    if (this.chain.length) {
      const names = this.chain.map((c) => c.name);
      this.chain = [];
      this.chainPts = 0;
      this.moves.length = 0;
      this.sigUsed = false;
      this.emit('bail', names);
    }
    if (this.mode === 'swing') this._release(false, true);
    if (this.mode === 'zip') this.mode = 'air';
    this.vel.x += dx * 9;
    this.vel.z += dz * 9;
    this.vel.y += 4;
    this.emit('hurt');
    return true;
  }

  /**
   * The speed (m/s) above which the air starts to hold the hero back, from `base`: out of rhythm it bites early; every
   * perfect release in a row (the tempo, 0..4) lets them carry more.  This is what timing is worth, in metres.
   */
  _free(base) {
    return base + FREE_TEMPO[this.tempo] + (this.stats.free || 0) + (this.rushT > 0 ? this.rushK : 0);
  }
  /** For `secs` seconds the air lets the hero carry `k` m/s more than it would (Afterburner, Meteor). */
  rush(secs, k) {
    this.rushT = secs;
    this.rushK = k;
  }

  /** Inside the release timing window (the gold rope and the PERFECT test share this). */
  _inSweet(up, sp) {
    const w = this.stats.sweet || 0;
    return up > SWEET_LO - w && up < SWEET_HI + w && this.swingTime > 0.35 && sp > 14;
  }

  /** One rule for every way of leaving a surface while holding: a committed, fast exit keeps the line armed. */
  _exitSurface(hold) {
    this.lineBlocked = hold && Math.hypot(this.vel.x, this.vel.z) < EXIT_KEEP_LINE;
    this.blockedHinted = false;
  }

  // ------------------------------------------------------------------ step
  step(dt, inp) {
    if (this.frozen) return;
    this.steer = inp.steer;
    this.swingLock -= dt;
    this.wallCooldown -= dt;
    this.noAnchorT -= dt;
    this.rushT -= dt;
    this.invuln -= dt;
    this.hurtT -= dt;
    this.modeTime += dt;
    this.clock += dt;
    this.railCd = Math.max(0, this.railCd - dt);
    this.whipCd = Math.max(0, this.whipCd - dt);
    this.skimCd = Math.max(0, this.skimCd - dt);
    this.rollQ = Math.max(0, this.rollQ - dt);
    this.rollT = Math.max(0, this.rollT - dt);
    // the tempo fades if the releases stop coming, and is gone once you are standing about
    this.tempoT += dt;
    if (this.tempo > 0 && (this.tempoT > 5 || (this.mode === 'ground' && this.groundTime > 1.2))) {
      const before = this.tempo;
      this.tempo = this.mode === 'ground' ? 0 : this.tempo - 1;
      this.tempoT = 3.5;
      this.emit('tempo', this.tempo, before);
    }
    // dash recharge
    if (this.dash < this.stats.dashCharges) {
      this.dashTimer += dt * (this.mode === 'ground' ? 2.2 : 1);
      if (this.dashTimer >= this.stats.dashCooldown) {
        this.dash++;
        this.dashTimer = 0;
        this.emit('dashReady');
      }
    } else this.dashTimer = 0;

    if (this.platform && this.mode === 'ground') {
      this.pos.x += this.platform.dx;
      this.pos.z += this.platform.dz;
    } else this.platform = null;
    // (a thumb put down on the way up a line jumps off the ledge there and then: before what it does next, which may be some time)
    if (inp.down) this._thumbDown();
    for (const ev of inp.events) this._intent(ev, inp);
    // after a pause or a menu the thumb is up; a swing in progress carries on until the next press or lift
    if (this.holdGrace && (inp.hold || this.mode !== 'swing')) this.holdGrace = false;
    const hold = inp.hold || this.holdGrace;
    if (!inp.hold) {
      this.lineBlocked = false;
      this.noAnchorPressed = false;
    } // lifting the thumb always re-arms the line
    // a long fall while still holding clearly wants a line: the block only guards the first moments after stepping off
    if (this.lineBlocked && this.mode === 'air' && (this.airTime > 0.9 || this.vel.y < -16)) this.lineBlocked = false;
    // say why only if the thumb stays down a moment (a quick drop to the next roof needs no coaching)
    if (hold && this.lineBlocked && this.mode === 'air' && !this.blockedHinted && this.airTime > 0.35) {
      this.blockedHinted = true;
      this.emit('lineBlocked');
    }

    this.holdNow = hold;
    if (this.mode !== 'air' && this.mode !== 'zip' && (this.mode !== 'swing' || this.swingTime > 0.4)) this.sprung = this.tugs = 0;
    // a press as you come down onto an awning sinks you into it (it fires no line)
    const press = inp.hold && !this._held;
    this._held = inp.hold;
    this.padPress = Math.max(0, (this.padPress || 0) - dt);
    if (press && this.mode === 'air' && this._padSoon()) this.padPress = 0.5;
    // the beat between lines is for a thumb left down: put down afresh, it is asking for one now
    if (press && this.mode === 'air' && this.clock > this.spent) this.swingLock = Math.min(this.swingLock, CHAIN.press);
    if (press && this.mode === 'zip') this._zipPress();
    // steering: on foot it is quick when slow and a wide carve at a sprint
    const m = this.mode,
      ghs = Math.hypot(this.vel.x, this.vel.z);
    const groundTurn = this.sliding ? 1.3 : 5.2 - 2.5 * clamp((ghs - 3) / 10.5, 0, 1) + (Math.abs(inp.steer) > 0.85 && ghs > 9 ? 0.9 : 0);
    const turn =
      m === 'ground'
        ? groundTurn
        : m === 'swing'
          ? 1.55
          : m === 'air'
            ? 1.25 * this.stats.airControl * this.carry.air
            : m === 'zip' && !this.zipS.door
              ? 1.9
              : 0;
    // a turn eases in and out over a few frames (a body has to lean into it) instead of stepping with the thumb
    if (m !== 'whip') {
      this.turnRate += (-inp.steer * turn - this.turnRate) * (1 - Math.exp(-(m === 'ground' ? 24 : 13) * dt));
      this.heading += this.turnRate * dt;
      if (m === 'zip') this._zipTurn(this.turnRate * dt);
    }

    this._doorTick(dt);
    if (m === 'air') {
      // the door in reach: the next press is a line to it, whatever else there is to hang one on
      if (hold && this.doorAt && this.swingLock <= 0.15 && !this.homing) this._doorLine();
    } else if (m === 'wall' && press && this.doorAt) this._doorLine(); // (up a wall the thumb is down already: let go, and press)
    if (this.mode === 'air' && m === 'air' && !this.homing) {
      this.gliding = this.stats.glide > 0 && hold && this.swingLock <= -0.25 && this.noAnchorT > 0;
      if (!this._whipTick(dt, inp, hold) && hold && !this.lineBlocked && !(this.padPress > 0) && this.swingLock <= 0 && this.airTime > 0.1 && !this.gliding)
        this._attach(inp.steer);
    } else if (m === 'swing' && !hold) this._release(false);
    else if (m === 'swing') this._whipTick(dt, inp, hold);
    else this.whipSeen = null;

    const sp = this.vel.length();
    const n = clamp(Math.max(Math.ceil((Math.max(sp, 20) * dt) / 0.42), Math.ceil(dt / MAX_SUBSTEP)), 1, 24),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      switch (this.mode) {
        case 'air':
          this._air(h, inp);
          break;
        case 'swing':
          this._swing(h, inp);
          break;
        case 'ground':
          this._ground(h, hold, inp);
          break;
        case 'wall':
          this._wall(h, hold, inp);
          break;
        case 'zip':
          this._zip(h, hold);
          break;
        case 'rail':
          this._rail(h);
          break;
        case 'pad':
          this._pad(h);
          break;
        case 'whip':
          this._whip(h, hold, inp.steer);
          break;
      }
    }
    if (this.asked) this._answer(inp);
    this._outside(dt);
    this._hung(dt);
    if (this.mode === 'air') {
      this.airTime += dt;
      if (this.diving) this.diveTime += dt;
    } else {
      this.diving = false;
      this.tug = null;
    }
    if (this.mode === 'swing') this.swingTime += dt;
    if (this.mode !== 'ground') {
      this.sliding = false;
      this.slideT = 0;
    }
    // a queued trick starts as soon as the one before has whipped round (the avatar blends the settle away)
    if (this.moves.length) {
      const mv = this.moves[0],
        before = mv.t < mv.dur * WHIP_END;
      mv.t += dt;
      if (before && mv.t >= mv.dur * WHIP_END) this.emit('trickHit', mv.kind, mv.dir, mv.axis); // the turn lands on its shape
      if (mv.t >= mv.dur || (this.moves.length > 1 && mv.t >= mv.dur * WHIP_END)) this.moves.shift();
    }
    this.speed = this.vel.length();
    this._feel(dt, hold);
    // world bounds: keep the player over the map
    const b = this.city.bounds;
    if (this.pos.x < b.minx - 900) {
      this.pos.x = b.minx - 900;
      this.vel.x = Math.abs(this.vel.x);
    }
    if (this.pos.x > b.maxx + 900) {
      this.pos.x = b.maxx + 900;
      this.vel.x = -Math.abs(this.vel.x);
    }
    if (this.pos.z < b.minz - 900) {
      this.pos.z = b.minz - 900;
      this.vel.z = Math.abs(this.vel.z);
    }
    if (this.pos.z > b.maxz + 900) {
      this.pos.z = b.maxz + 900;
      this.vel.z = -Math.abs(this.vel.z);
    }
  }

  /** Once per frame: what the hero's body is going through, and the cushion of air along the facades. */
  _feel(dt, hold) {
    const v = this.vel,
      p = this.pos,
      m = this.mode;
    // felt acceleration: the line's pull while swinging, nothing in freefall, 1 g with feet down
    const felt = m === 'swing' ? this.load : m === 'ground' || m === 'wall' ? 1 : m === 'zip' ? 1.6 : 0;
    this.gForce += (felt - this.gForce) * (1 - Math.exp(-(felt > this.gForce ? 16 : 7) * dt));
    // release timing window
    const up = this.speed > 1 ? v.y / this.speed : 0;
    // (and the moment to jump off a ledge a line is hauling them up to: gold means now, whichever line it is)
    const sweet = m === 'swing' ? this._inSweet(up, this.speed) : m === 'zip' && this.zipS.now && !this.zipS.pressed;
    if (sweet && !this.sweet) this.emit('sweet');
    this.sweet = sweet;
    this.floatT -= dt;
    this.nearCd -= dt;
    this.sideRepelX = 0;
    this.sideRepelZ = 0;
    if (m !== 'air' && m !== 'swing') return;
    // Facades push back gently, like the cushion of air off a wall, so a line
    // down the middle of a street holds itself.  Skimming one is a near miss.
    const hs = Math.hypot(v.x, v.z);
    if (hs < 12) return;
    const rx = -v.z / hs,
      rz = v.x / hs;
    for (let side = -1; side <= 1; side += 2) {
      if (!this.city.raycast(p.x, p.y, p.z, rx * side, 0, rz * side, 7, _hit, false)) continue;
      const k = 1 - _hit.t / 7,
        push = k * k * 30;
      this.sideRepelX -= rx * side * push;
      this.sideRepelZ -= rz * side * push;
      if (_hit.t < 3.3 && hs > 24 && this.nearCd <= 0 && !this.diving) {
        this.nearCd = 0.9;
        this.emit('nearmiss', side, _hit.t);
      }
    }
    v.x += this.sideRepelX * dt;
    v.z += this.sideRepelZ * dt;
    const hs2 = Math.hypot(v.x, v.z);
    if (hs2 > 0.1) {
      v.x *= hs / hs2;
      v.z *= hs / hs2;
    } // steer, do not slow
  }

  _alignVelToHeading(h, rate) {
    // bleed off sideways velocity so the player follows the steering direction
    const rx = -this.fz,
      rz = this.fx,
      v = this.vel;
    const lat = v.x * rx + v.z * rz,
      k = 1 - Math.exp(-rate * h);
    const before = Math.hypot(v.x, v.z);
    v.x -= rx * lat * k;
    v.z -= rz * lat * k;
    const after = Math.hypot(v.x, v.z);
    // steering redirects momentum instead of destroying it
    if (after > 0.01 && before > after && v.x * this.fx + v.z * this.fz > 0) {
      const s = before / after;
      v.x *= s;
      v.z *= s;
    }
  }

  /**
   * Swung hard into a gap narrower than they are, a courier can end up inside a building, and the line goes on pulling them
   * in.  A corner of one gone through is nothing anybody sees; longer than that, and they are back where they were last in
   * the open, off the line.
   */
  _outside(dt) {
    const p = this.pos,
      was = (this._open ||= p.clone());
    if (this.mode === 'zip' || this.mode === 'rail' || !this.city.solidAt(p.x, p.y, p.z)) return void (was.copy(p), (this.insideT = 0));
    if ((this.insideT += dt) < INSIDE || was.distanceToSquared(p) > 900) return;
    this.insideT = 0;
    if (this.mode === 'swing') this._release(false, true);
    this.mode = 'air';
    this.airTime = 0;
    this.swingLock = 0.35;
    this.wallCooldown = 0.35;
    p.copy(was);
    this.vel.set(0, Math.min(0, this.vel.y), 0);
  }
  /** On a line that is getting them nowhere (hauled into the pocket between two buildings): with the thumb still down, they climb out. */
  _hung(dt) {
    const p = this.pos,
      at = (this._at ||= p.clone());
    if (this.mode !== 'swing' || !this.holdNow || at.distanceToSquared(p) > 1) return void (at.copy(p), (this.hungT = 0), (this.touched = null));
    if ((this.hungT += dt) < HUNG || !this.touched) return;
    const { pr, nx, nz } = this.touched;
    this.hungT = 0;
    this._enterWall(nx, nz, pr, -6);
    this.wallKind = 'up';
    this.heading = Math.atan2(nx, nz);
    this.vel.set(0, this.stats.climbSpeed * 0.8, 0);
  }
  _contacts(h, prevVy) {
    const v = this.vel,
      p = this.pos;
    this.city.collide(p, R, v.y, _res);
    if (_res.wall && _res.wallPrism && _res.wallPrism.y1 - p.y > 1.6) this.touched = { pr: _res.wallPrism, nx: _res.nx, nz: _res.nz };
    if (_res.ceil && v.y > 0) v.y = 0;
    if (_res.wall) {
      const vn = v.x * _res.nx + v.z * _res.nz;
      if (vn < 0) {
        const pr = _res.wallPrism;
        const tall = pr && pr.y1 - p.y > 1.6;
        const edge = pr && !tall && this.holdNow; // the last of a wall, with its top in reach: held, that is gone over and not run into
        const hsp = Math.hypot(v.x, v.z);
        // head-on hits become a wall-run; glancing touches just slide past so the flow is not broken
        const into = hsp > 0.5 ? -vn / hsp : 1;
        const minInto = this.mode === 'swing' ? 0.62 : 0.34;
        if (
          (tall || edge) &&
          // (just off a wall they do not catch it again, nor one across from it; one that stands square across their way they do)
          (this.wallCooldown <= 0 || (into > 0.8 && Math.abs(_res.nx * this.wallN.x + _res.nz * this.wallN.z) < 0.4)) &&
          (this.mode === 'air' || this.mode === 'swing') &&
          (hsp > 7 || v.y > 3) &&
          !this.diving &&
          into > minInto
        ) {
          this._enterWall(_res.nx, _res.nz, pr, vn);
          if (edge) this.wallCarry = hsp;
          return;
        }
        // a wall taken hard and not caught as a wall-run: a package in the bag feels it (src/game/packages.js)
        if (vn < -12 && this.mode !== 'ground') this.emit('wallHit', -vn);
        v.x -= vn * _res.nx * 1.15;
        v.z -= vn * _res.nz * 1.15;
        if (into <= minInto && hsp > 6) {
          // keep the speed and turn to follow the wall, so a brushed corner never becomes a dead stop
          const k = hsp / (Math.hypot(v.x, v.z) || 1);
          v.x *= k;
          v.z *= k;
          if (this.mode !== 'ground') this.heading += angDiff(this.heading, Math.atan2(-v.x, -v.z)) * 0.5;
        }
      }
    }
    if (_res.ground && this.mode !== 'ground' && v.y <= 0.5) {
      if (this.mode === 'swing') this._release(false, true);
      const impact = -prevVy;
      this.onRoof = _res.roof;
      this.mode = 'ground';
      this.groundTime = 0;
      this.modeTime = 0;
      v.y = 0;
      this.jumpsLeft = this.stats.doubleJump;
      // tapped just before touching down: roll out of it with all the speed (a roll saves a trick still turning)
      const rolling = this.rollQ > 0 && Math.hypot(v.x, v.z) > 5;
      if (rolling) this._link('roll');
      const links = this.chain.length;
      const banked = this._bank(rolling ? 'roll' : 'land');
      if (rolling) this._roll(false);
      else if (banked === false) {
        v.x *= 0.35;
        v.z *= 0.35;
      } // came down mid-turn: a stumble
      else if (impact > 30) {
        v.x *= 0.85;
        v.z *= 0.85;
      }
      // a fast landing with the thumb up carries on as a slide instead of skating to a stop on its feet
      this.sliding = !rolling && banked !== false && !this.holdNow && Math.hypot(v.x, v.z) > 9;
      this.slideT = 0;
      this._seedPace();
      this.emit('land', impact, _res.roof, this.diving ? this.diveTime : 0);
      // ...or let go and come down hard on a long chain or a big drop: stick it, and hold the pose for the photo
      if (!rolling && banked !== false && !this.holdNow && impact > 22 && (links >= 3 || impact > 34)) this.emit('stick', impact, links);
      this.diving = false;
    }
  }

  _air(h, inp) {
    const v = this.vel,
      p = this.pos,
      prevVy = v.y,
      fy0 = p.y - R;
    // the wind down an avenue (a bunch of balloons catches it), the lift over a steam vent
    const cw = this.carry.wind;
    v.x += this.ext.x * cw * h;
    v.y += this.ext.y * h;
    v.z += this.ext.z * cw * h;
    let g = G * this.carry.g;
    if (this.diving) g *= this.stats.diveGravity;
    if (this.gliding) {
      // wingsuit: trade fall speed for forward speed
      const hs = Math.hypot(v.x, v.z);
      if (v.y < -4) {
        v.y += (-4 - v.y) * (1 - Math.exp(-3 * h));
        const add = 9 * h;
        v.x += this.fx * add;
        v.z += this.fz * add;
      }
      if (hs > 34) {
        v.x *= 1 - 0.4 * h;
        v.z *= 1 - 0.4 * h;
      }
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
    if (this.tug) this._tugging(h);
    // A dive is a drop, not a glide: sideways and forward speed bleed away in a
    // few metres so you come down on the spot you were over when you flicked.
    if (this.diving) {
      // a little sideways drift lets you correct the drop
      v.x += -this.fz * this.steer * 26 * h;
      v.z += this.fx * this.steer * 26 * h;
      const k = Math.exp(-9 * h);
      v.x *= k;
      v.z *= k;
    }
    this._alignVelToHeading(h, 1.4 * this.stats.airControl * this.carry.air);
    // light drag at very high horizontal speed
    const hs = Math.hypot(v.x, v.z),
      free = this._free(FREE_SPEED);
    if (hs > free) {
      const k = 1 - Math.min(1.6, 0.05 * (hs - free)) * h;
      v.x *= k;
      v.z *= k;
    }
    p.x += v.x * h;
    p.y += v.y * h;
    p.z += v.z * h;
    this._contacts(h, prevVy);
    if (this.mode === 'air') this._surfAir(fy0);
  }
}

// Each way of moving lives in its own file; their methods are mixed into the one Player class.
for (const M of [SwingMoves, GroundMoves, WallMoves, TrickMoves, ReachMoves, SurfaceMoves, ChainMoves])
  for (const k of Object.getOwnPropertyNames(M.prototype))
    if (k !== 'constructor') Object.defineProperty(Player.prototype, k, Object.getOwnPropertyDescriptor(M.prototype, k));
