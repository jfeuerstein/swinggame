// Third-person chase camera tuned for a tall portrait screen.
import * as THREE from 'three';
import { clamp, damp, angDiff, spring } from '../core/util.js';
import { view } from '../core/viewport.js';

const _hit = {};
/** How far (rad) the camera will lean off the hero's own heading for a rival at the side of the frame. */
const LEAN = 0.16;
/** Up a wall in a race: how far (rad) it comes round toward the door, at least and at most, so a wall never fills the frame. */
const ASIDE = [0.95, 1.15];
/** With a wall at its back the camera has no room, and pressed in close the courier is a pair of shoes: so it steps round them,
 * or up over them, to the nearest place with room to stand.  [how far round (rad, either side), how far it looks down (rad; 0:
 * as it was)], in the order they are tried; how near is too near, and how far is far enough (m). */
const STEP = [
    [0.6, 0],
    [0, -0.8],
    [1.1, 0],
    [0.6, -0.8],
    [1.6, 0],
    [0, -1.2],
    [2.2, 0],
  ],
  TIGHT = 5,
  ROOM = 6.5;
export class ChaseCamera {
  constructor(camera, player, world) {
    this.camera = camera;
    this.player = player;
    this.city = world.city;
    this.yaw = player.heading;
    this.pitch = -0.12;
    this.dist = 8;
    this.fov = 74;
    this.roll = 0;
    this.shake = 0;
    this.kick = 0;
    this.focus = new THREE.Vector3().copy(player.pos);
    this.rival = null; // {x, z} of the drone being raced, while there is one (src/game/dispatch.js, src/game/showdown.js)
    this.orbit = null; // {t, speed, radius, height} for menu / intro shots
    this.lookAhead = 0;
    // physical follow: the camera has mass.  It is left behind by acceleration and catches up after.
    this.prevVel = new THREE.Vector3();
    this.acc = new THREE.Vector3();
    this.accS = new THREE.Vector3();
    this.bump = 0;
    this.bumpV = 0;
    // yaw, pitch, distance, field of view and roll each ride a critically damped spring (see spring() in util.js)
    this.yawV = 0;
    this.pitchV = 0;
    this.distV = 0;
    this.fovV = 0;
    this.rollV = 0;
    this.frameAdj = 0;
    this.frameAdjV = 0;
    this.sideAdj = 0; // (and to either side)
    this.sideAdjV = 0;
    player.on('land', (impact) => {
      this.bumpV -= Math.min(impact, 60) * 0.075;
    });
    player.on('taut', (load) => {
      this.bumpV -= load * 2.2;
      this.kick += load * 5;
    });
  }

  snap() {
    const p = this.player;
    this.yaw = p.heading;
    this.focus.copy(p.pos);
    this.pitch = -0.12;
    this.roll = 0;
    this.prevVel.copy(p.vel);
    this.acc.set(0, 0, 0);
    this.accS.set(0, 0, 0);
    this.bump = 0;
    this.bumpV = 0;
    this.yawV = this.pitchV = this.distV = this.fovV = this.rollV = this.frameAdjV = this.sideAdj = this.sideAdjV = 0;
    this.stepK = this.stepP = this.stepT = 0;
    this.step = null;
  }

  /** A flourish: a punch of the lens and a lean of the frame (a trick, a launch).  Scaled by the reduce-motion setting. */
  punch(fov = 2.5, roll = 0) {
    const m = this.motionScale === undefined ? 1 : this.motionScale;
    this.kick += fov;
    this.rollV += roll * m;
  }

  addShake(a) {
    this.shake = Math.min(1.2, this.shake + a);
  }

  /**
   * A big drop opening up under you (off a roof at a run, the street far below): the camera rises a little and tips
   * down to show it, and eases back.  Springs all the way: the frame never jumps.
   */
  reveal(dur = 1.1) {
    this.revealT = Math.max(this.revealT || 0, dur);
  }

  /**
   * Something to see across the rooftops (a delivery's colour going out).  On foot the camera drops and looks up at it; off
   * the ground it falls back and up for a moment, and looks out over the blocks.
   */
  lookOut(dur = 1.4) {
    this.outT = Math.max(this.outT || 0, dur);
  }

  /** How far back from a climber the camera could stand, looking along `yaw` (m). */
  _room(p, yaw) {
    const x = p.pos.x + p.wallN.x * 1.2,
      z = p.pos.z + p.wallN.z * 1.2;
    return this.city.raycast(x, p.pos.y + 2, z, Math.sin(yaw), 0.1, Math.cos(yaw), 14, _hit, true) ? _hit.t : 14;
  }

  /** How far back from the courier the camera could stand, looking along `yaw` and `pitch` (m). */
  _back(yaw, pitch) {
    const p = this.player.pos,
      cp = Math.cos(pitch);
    return this.city.raycast(p.x, p.y + 1, p.z, Math.sin(yaw) * cp, -Math.sin(pitch), Math.cos(yaw) * cp, 9, _hit, true) ? _hit.t : 9;
  }
  /** Where to stand instead, with a wall at the camera's back: {yaw, pitch} to add, or nothing (see STEP). */
  _stepRound(yaw, pitch) {
    // (somebody running or flying clear of the wall will have room in a moment without it)
    const v = this.player.vel,
      clear = Math.max(0, -(v.x * Math.sin(yaw) + v.z * Math.cos(yaw)));
    if (this._back(yaw, pitch) + clear * 0.4 > TIGHT) return null;
    const side = Math.sign(this.stepK || 0) || 1; // (the side it is on already, first)
    let best = null,
      most = 0;
    for (const [round, down] of STEP)
      for (const s of round ? [side, -side] : [1]) {
        const room = this._back(yaw + s * round, down ? Math.min(pitch, down) : pitch);
        if (room > most + 0.5) (most = room), (best = { yaw: s * round, pitch: down });
        if (room > ROOM) return best;
      }
    return most > TIGHT * 0.6 ? best : { yaw: 0, pitch: -1.2 };
  }

  /** A held, wide look out from a summit: the camera eases back and up for a few seconds. */
  vista(dur = 3) {
    this.vistaT = dur;
  }

  update(dt) {
    const p = this.player,
      cam = this.camera,
      v = p.vel;
    const portrait = cam.aspect < 1;
    const sp = p.speed;
    if (this.postcard) {
      // hub postcard: a composed shot past the hero toward a landmark, the horizon raised into the top of the
      // screen (lens shift) so the hero stands between the title and the menus, the skyline behind the title
      const o = this.postcard;
      o.clock = (o.clock || 0) + dt;
      cam.position.copy(o.from).addScaledVector(o.side, Math.sin(o.clock * 0.22) * 0.18);
      cam.position.y += Math.sin(o.clock * 0.31) * 0.08;
      cam.lookAt(o.to);
      const up = 0.17; // how far the lens is shifted; the hero stays the size a 0.44 shift at 74 degrees gives
      cam.fov = portrait ? 2 * THREE.MathUtils.RAD2DEG * Math.atan((Math.tan(37 * THREE.MathUtils.DEG2RAD) * (1 + up)) / 1.44) : 42;
      if (portrait) cam.setViewOffset(view.w, view.h * (1 + up), 0, view.h * up, view.w, view.h);
      else if (cam.view && cam.view.enabled) {
        cam.aspect = cam.view.width / cam.view.height;
        cam.clearViewOffset();
      }
      cam.updateProjectionMatrix();
      return;
    }
    // the postcard's lens shift sets the camera's aspect to the taller virtual frame; put the real one back
    if (cam.view && cam.view.enabled) {
      cam.aspect = cam.view.width / cam.view.height;
      cam.clearViewOffset();
    }
    if (this.orbit) {
      // menu / showcase shot: sway (or spin) around the hero, never clipping into a neighbouring building
      const o = this.orbit;
      o.clock = (o.clock || 0) + dt;
      const t = o.sweep ? o.base + Math.sin(o.clock * o.speed) * o.sweep : (o.t += dt * o.speed);
      if (o.rise) {
        // a crane shot: from where the chase left off, up and back over the roofs, to look out across the city
        const u = Math.min(1, o.clock / o.rise),
          k = u * u * (3 - 2 * u);
        // (going on over the roofs to look at somewhere further off, it goes up first, and then over)
        const over = o.back < 0,
          rise = (v) => v * v * (3 - 2 * v);
        o.radius = 7 + (o.back - 7) * (over ? rise(clamp((u - 0.45) / 0.55, 0, 1)) : k);
        o.height = 3 + (o.up - 3) * (over ? rise(clamp(u / 0.6, 0, 1)) : k);
        o.far = (o.reach || 160) * k;
        if (o.down !== undefined) o.low = o.height * 0.4 * (1 - k) + (o.down - p.pos.y) * k; // (to look down at a place, and not out over it)
      }
      const cx = p.pos.x,
        cy = p.pos.y,
        cz = p.pos.z;
      const dx = Math.sin(t),
        dz = Math.cos(t),
        dl = Math.hypot(o.radius, o.height);
      let k = 1;
      if (o.radius > 0 && this.city.raycast(cx, cy + 0.6, cz, (dx * o.radius) / dl, o.height / dl, (dz * o.radius) / dl, dl + 0.8, _hit, true))
        k = Math.max(0.25, (_hit.t - 0.6) / dl);
      o.k = o.k === undefined ? k : k < o.k ? k : damp(o.k, k, 2, dt);
      cam.position.set(cx + dx * o.radius * o.k, cy + 0.6 + (o.height - 0.6) * o.k + 0.0, cz + dz * o.radius * o.k);
      if (o.far !== undefined) cam.lookAt(cx - dx * o.far, cy + (o.low ?? o.height * 0.4), cz - dz * o.far);
      else cam.lookAt(cx, cy + (o.lookUp || 0) * o.k, cz);
      cam.fov = portrait || o.lookUp ? 70 : 50; // (a shot composed around a page keeps its framing on a wide window)
      cam.updateProjectionMatrix();
      return;
    }
    // yaw trails the heading; faster when grounded so turning feels direct
    // (on foot it follows more lazily, so a turn reads as the hero turning rather than the street swinging round).
    // A big about-turn (kicking off a wall back the way you came) comes round slower and from a little higher, so it
    // reads as the camera sweeping over to find the hero rather than the city whip-panning past
    const err = Math.abs(angDiff(this.yaw, p.heading));
    this.sweepK = Math.max(clamp((err - 1) / 1.3, 0, 1), damp(this.sweepK || 0, 0, 3, dt));
    const yawK = (p.mode === 'wall' ? 7.5 : p.mode === 'ground' ? 9 : 13) * (1 - 0.6 * this.sweepK);
    // a rival just out of the side of the frame (src/game/dispatch.js): in the air, the camera leans its way a little
    let lean = 0;
    if (this.rival && (p.mode === 'air' || p.mode === 'swing')) {
      const off = angDiff(p.heading, Math.atan2(p.pos.x - this.rival.x, p.pos.z - this.rival.z));
      if (Math.abs(off) < 1.3) lean = clamp(off * 0.4, -LEAN, LEAN);
    }
    this.leanK = damp(this.leanK || 0, lean, 2.4, dt);
    // half a second up a wall there is nothing to see but the wall: it comes round to the side the door is on
    let aside = 0;
    const aside0 = this.asideS || 0;
    const up = p.mode === 'zip' && p.zipS.way && p.zipS.way.up; // (hauled up one, the same)
    if (p.doorFor && (up || (p.mode === 'wall' && p.wallKind === 'up' && this.climbT > 0.45))) {
      const at = (!up && p.doorAt) || p.doorFor, // (the way round to it, if a line would reach that)
        off = angDiff(p.heading, Math.atan2(p.pos.x - at.x, p.pos.z - at.z));
      if (!aside0 || (this.roomT -= dt) <= 0) {
        // the side it is on, if the camera has the room to stand back there; or less far round, or the other side
        this.roomT = 0.3;
        const s = Math.abs(off) > 0.35 || !aside0 ? (off < 0 ? -1 : 1) : Math.sign(aside0),
          k = clamp(Math.abs(off), ASIDE[0], ASIDE[1]);
        this.asideS = [s * k, s * 0.6, -s * k, -s * 0.6].find((a) => this._room(p, p.heading + a) > 8) || 0;
      }
      aside = this.asideS;
    }
    if (!aside) this.asideS = 0;
    this.asideK = damp(this.asideK || 0, aside, 3.2, dt);
    // no room at its back: round to where there is some
    if ((this.stepT = (this.stepT || 0) - dt) <= 0) {
      this.stepT = 0.12;
      this.step = this._stepRound(p.heading + this.leanK + this.asideK, clamp(this.pitch - (this.stepP || 0), -1.2, 0.2));
    }
    this.stepK = damp(this.stepK || 0, this.step ? this.step.yaw : 0, this.step ? 7 : 3.5, dt);
    spring(this, 'yaw', 'yawV', this.yaw + angDiff(this.yaw, p.heading + this.leanK + this.asideK + this.stepK), yawK, dt);
    // pitch looks along the flight path a little
    let tp = p.mode === 'ground' ? 0.015 : -0.1;
    if (p.mode === 'air' || p.mode === 'swing') tp = clamp(-0.1 + (v.y / Math.max(sp, 12)) * 0.42, -0.75, 0.38);
    // up a wall, half a second of looking where the hero is going is enough: after that the camera comes back for the street
    this.climbT = p.mode === 'wall' && p.wallKind === 'up' ? (this.climbT || 0) + dt : 0;
    this.climbK = damp(this.climbK || 0, this.climbT > 0.45 ? 1 : 0, 2.8, dt);
    if (p.mode === 'wall' && p.wallKind === 'up') tp = 0.62 - 0.5 * this.climbK;
    if (p.mode === 'zip' && v.y > 12) tp = clamp((v.y - 12) * 0.02, 0, 0.5); // hauled up a face: the way is up
    if (p.diving) tp = -1.0; // look down the drop so the landing marker is in view
    if (this.vistaK > 0.01) tp += (-0.32 - tp) * this.vistaK; // a summit: look out and down over the city
    this.revealT = Math.max(0, (this.revealT || 0) - dt);
    this.revealK = damp(this.revealK || 0, this.revealT > 0 && p.mode === 'air' ? 1 : 0, this.revealT > 0 ? 3 : 2, dt);
    if (this.revealK > 0.01) tp += (-0.62 - tp) * this.revealK * 0.55; // a drop opening up: tip down to show it
    this.outT = Math.max(0, (this.outT || 0) - dt);
    this.outK = damp(this.outK || 0, this.outT > 0 && p.mode === 'ground' ? 1 : 0, this.outT > 0 ? 6 : 2.2, dt);
    tp += 0.2 * this.outK;
    this.awayT = p.mode === 'ground' ? 0 : this.outT;
    this.awayK = damp(this.awayK || 0, this.awayT > 0.45 && !p.diving ? 1 : 0, this.awayT > 0.45 ? 5 : 2.4, dt);
    tp += (-0.42 - tp) * this.awayK * 0.8;
    // with the back to a roof's edge the camera hangs out past it: it looks from higher up, over the parapet
    let over = 0;
    if (p.mode === 'ground' && p.onRoof) {
      const y0 = this.city.heightAt(p.pos.x, p.pos.z),
        bx = Math.sin(this.yaw),
        bz = Math.cos(this.yaw);
      let e = 0.5;
      while (e < 6 && this.city.heightAt(p.pos.x + bx * e, p.pos.z + bz * e) > y0 - 1.5) e += 0.5;
      if (e < 6) over = clamp(2.9 / e - 0.5, 0, 2.6);
    }
    this.overK = damp(this.overK || 0, over, 5, dt);
    tp -= Math.asin(Math.min(0.42, this.overK / 7.4));
    if (this.sweepK > 0.01) tp += (-0.5 - tp) * this.sweepK * 0.4; // (and the sweep looks down on the hero a little)
    const down = this.step && this.step.pitch ? Math.min(0, this.step.pitch - tp) : 0;
    this.stepP = damp(this.stepP || 0, down, down ? 7 : 2.5, dt);
    tp += this.stepP;
    spring(this, 'pitch', 'pitchV', tp, p.mode === 'wall' || this.step ? 10 : 5.5, dt);
    const g = p.gForce;
    // on foot the camera comes down and in, so the street is a place and not a flat field under the hero
    const onFoot = p.mode === 'ground';
    this.footK = damp(this.footK || 0, onFoot ? 1 : 0, 3, dt);
    this.vistaT = Math.max(0, (this.vistaT || 0) - dt);
    const vis = this.vistaT > 0 && p.mode === 'ground' ? 1 : 0;
    this.vistaK = damp(this.vistaK || 0, vis, vis ? 1.6 : 3, dt);
    this.closeK = damp(this.closeK || 0, this.closer && onFoot ? 1 : 0, 2.6, dt); // two of them squaring up (src/game/showdown.js)
    const td =
      (portrait ? 8.6 : 7.3) -
      1.2 * this.footK -
      2.5 * this.closeK +
      clamp(sp * 0.06, 0, 3) +
      (p.mode === 'wall' ? 2.5 + 4.5 * this.climbK : 0) +
      clamp((g - 1) * 0.6, -0.5, 1.5) +
      this.vistaK * 9 +
      this.awayK * 7 +
      (this.revealK || 0) * 2.5 +
      this.sweepK * 2;
    spring(this, 'dist', 'distV', td, 6, dt);
    this.kick = damp(this.kick, 0, 5, dt);
    const motion = this.motionScale === undefined ? 1 : this.motionScale; // the reduce-motion setting scales every kick
    const tf =
      (portrait ? 74 : 56) +
      (clamp((sp - 12) * 0.4, 0, 14) + (onFoot ? clamp((sp - 8) * 0.9, 0, 6) : 0) + (p.sliding ? 3 : 0) + this.kick + clamp((g - 1) * 2.6, -2.5, 6)) * motion;
    spring(this, 'fov', 'fovV', tf, 11, dt);
    // the frame leans with the turn the hero is actually making (the steering eases in, so the lean does too)
    spring(this, 'roll', 'rollV', clamp((p.turnRate || 0) * (p.mode === 'swing' ? 0.1 : p.mode === 'ground' ? 0.014 : 0.05), -0.2, 0.2), 7, dt);

    // focus point leads the player slightly
    const fl = 1 - Math.exp(-14 * dt);
    this.focus.x += (p.pos.x - this.focus.x) * fl;
    this.focus.z += (p.pos.z - this.focus.z) * fl;
    const haul = p.mode === 'zip' ? clamp(v.y * 0.3, 0, 16) : 0; // (a line hauls faster than the frame drifts: it keeps up)
    this.focus.y += (p.pos.y - this.focus.y) * (1 - Math.exp(-(11 + haul) * dt));
    const cp = Math.cos(this.pitch),
      sy = Math.sin(this.yaw),
      cy = Math.cos(this.yaw);
    // forward vector of camera
    const fx = -sy * cp,
      fy = Math.sin(this.pitch),
      fz = -cy * cp;
    // acceleration pushes the hero around in the frame: he sinks as he drops into an arc, rises as the line hauls him up
    if (dt > 0) {
      const k = 1 - Math.exp(-7 * dt),
        inv = 1 / dt;
      let axx = (v.x - this.prevVel.x) * inv,
        ayy = (v.y - this.prevVel.y) * inv,
        azz = (v.z - this.prevVel.z) * inv;
      const al = Math.hypot(axx, ayy, azz);
      if (al > 140) {
        axx *= 140 / al;
        ayy *= 140 / al;
        azz *= 140 / al;
      } // ignore teleports and hard stops
      this.acc.x += (axx - this.acc.x) * k;
      this.acc.y += (ayy - this.acc.y) * k;
      this.acc.z += (azz - this.acc.z) * k;
      // a second stage, so a sudden pull (the line biting) eases the frame over instead of jolting it
      const k2 = 1 - Math.exp(-9 * dt);
      this.accS.x += (this.acc.x - this.accS.x) * k2;
      this.accS.y += (this.acc.y - this.accS.y) * k2;
      this.accS.z += (this.acc.z - this.accS.z) * k2;
      this.prevVel.copy(v);
      // landing / catch bump: a damped spring on camera height
      this.bumpV += (-150 * this.bump - 17 * this.bumpV) * dt;
      this.bump += this.bumpV * dt;
    }
    const lagK = 0.028;
    // the aim point rides above the hero; when the camera is squeezed in close it drops toward the hero so they stay in frame
    const squeeze = this.dcur === undefined ? 1 : clamp((this.dcur - 1.2) / 5, 0, 1);
    const lift = (portrait ? 2.5 - 1.05 * this.footK : 1.7 - 0.3 * this.footK) * (0.35 + 0.65 * squeeze) - (p.sliding ? 0.35 : 0);
    let tx = this.focus.x - clamp(this.accS.x * lagK, -2, 2),
      ty = this.focus.y + lift - clamp(this.accS.y * lagK, -2.2, 2.2) + this.bump,
      tz = this.focus.z - clamp(this.accS.z * lagK, -2, 2);
    // round to one side of a climber, it looks past them from out where the wall does not crowd it
    const out = Math.min(1, Math.abs(this.asideK));
    if (out > 0.02 && p.mode === 'wall') {
      tx += p.wallN.x * out;
      tz += p.wallN.z * out;
    }
    // the acceleration lag must never push the aim point inside a building
    // (nor past the end of a wall they were just beside, from where it looks back at the wall's end from a step away)
    if (
      this.city.solidAt(tx, ty, tz) ||
      (this.city.raycast(tx, ty, tz, -fx, -fy, -fz, 3, _hit, true) &&
        !this.city.raycast(this.focus.x, this.focus.y + lift, this.focus.z, -fx, -fy, -fz, 3, _hit, true))
    ) {
      tx = this.focus.x;
      ty = this.focus.y + lift;
      tz = this.focus.z;
    }
    if (sp > 40 && motion > 0.5) this.shake = Math.max(this.shake, (sp - 40) * 0.006); // wind buffet at speed
    let d = this.dist,
      mid = d; // (what the ray down the middle leaves it)
    // keep the camera out of buildings: three rays (centre and either side) so corners ease the camera in instead of popping it
    const rx = cy,
      rz = -sy;
    for (const o of [0, -0.7, 0.7]) {
      if (o) {
        // Beside a wall, a ray that starts in it says nothing; nor does one from just past the end of it, which looks back at
        // the wall's end from a step away (off the end of a wall run, that threw the camera ten metres in at once)
        const at = (this.beside ||= {})[o];
        if (this.city.solidAt(tx + rx * o, ty, tz + rz * o)) {
          this.beside[o] = { x: tx, z: tz };
          continue;
        }
        if (at && Math.hypot(tx - at.x, tz - at.z) < d + 2) continue;
        this.beside[o] = null;
      }
      if (this.city.raycast(tx + rx * o, ty, tz + rz * o, -fx, -fy, -fz, d + 0.6, _hit, true)) d = Math.max(1.2, Math.min(d, _hit.t - 0.5));
      if (!o) mid = d;
    }
    // (only a wall straight behind them brings it in at once: there is no easing through a building)
    this.dcur = this.dcur === undefined ? d : d < this.dcur ? (mid < this.dcur - 2 ? mid : damp(this.dcur, d, 18, dt)) : damp(this.dcur, d, 4, dt);
    d = this.dcur;
    cam.position.set(tx - fx * d, ty - fy * d, tz - fz * d);
    // ...and the hero must be visible from there: a ray from the hero's chest catches roof edges the aim-point ray misses
    {
      const hx = p.pos.x,
        hy = p.pos.y + 0.6,
        hz = p.pos.z;
      const vx = cam.position.x - hx,
        vy = cam.position.y - hy,
        vz = cam.position.z - hz,
        vl = Math.hypot(vx, vy, vz) || 1;
      if (this.city.raycast(hx, hy, hz, vx / vl, vy / vl, vz / vl, vl, _hit, true) && _hit.t > 0.8) {
        const k = (_hit.t - 0.4) / vl;
        cam.position.set(hx + vx * k, hy + vy * k, hz + vz * k);
      }
    }
    if (this.shake > 0.001) {
      // a buffet at a steady frequency, whatever the frame rate
      const s = this.shake * 0.35 * motion,
        t = (this._st = (this._st || 0) + dt);
      cam.position.x += Math.sin(t * 37.1) * Math.sin(t * 13.3) * s * 0.5;
      cam.position.y += Math.sin(t * 41.7 + 1.3) * s * 0.5;
      cam.position.z += Math.sin(t * 29.9 + 2.1) * s * 0.5;
      this.shake = damp(this.shake, 0, 7, dt);
    }
    cam.rotation.order = 'YXZ';
    cam.rotation.set(this.pitch + (portrait ? 0.07 : 0), this.yaw, this.roll);
    // last guard: if the hero would sit below the lower part of the frame, or above the upper, or off to one side, turn just enough
    // to bring them back
    {
      const v = (this._hv ||= new THREE.Vector3()).set(p.pos.x, p.pos.y, p.pos.z);
      cam.updateMatrixWorld();
      v.applyMatrix4(cam.matrixWorldInverse);
      const halfV = (cam.fov * Math.PI) / 360,
        ang = Math.atan2(v.y, -v.z),
        floor = -halfV * 0.62,
        roof = halfV * 0.5;
      const need = v.z >= 0 ? 0 : ang < floor ? Math.min(0.9, floor - ang) : ang > roof ? Math.max(-0.9, roof - ang) : 0;
      spring(this, 'frameAdj', 'frameAdjV', need, Math.abs(need) > Math.abs(this.frameAdj || 0) ? 16 : 6, dt);
      const side = Math.atan(Math.tan(halfV) * cam.aspect) * 0.72,
        at = Math.atan2(v.x, -v.z), // (behind the camera too: that is a long way round to one side)
        turn = clamp(at > side ? at - side : at < -side ? at + side : 0, -1.4, 1.4);
      spring(this, 'sideAdj', 'sideAdjV', turn, Math.abs(turn) > Math.abs(this.sideAdj) ? 16 : 5, dt);
      if (Math.abs(this.frameAdj) > 0.001 || Math.abs(this.sideAdj) > 0.001)
        cam.rotation.set(this.pitch + (portrait ? 0.07 : 0) - this.frameAdj, this.yaw - this.sideAdj, this.roll);
    }
    if (this.intro) {
      // the first second of play swoops down from high above the hero into the chase position
      const it = this.intro;
      it.t += dt;
      const k = Math.min(1, it.t / it.dur),
        e = 1 - Math.pow(1 - k, 3);
      const q = (this._iq ||= new THREE.Quaternion()).copy(cam.quaternion);
      const from = (this._if ||= new THREE.Vector3()).set(p.pos.x + sy * 26, p.pos.y + 34, p.pos.z + cy * 26);
      cam.position.lerpVectors(from, cam.position, e);
      cam.lookAt(p.pos.x, p.pos.y + 1, p.pos.z);
      cam.quaternion.slerp(q, e);
      if (k >= 1) this.intro = null;
    }
    if (Math.abs(cam.fov - this.fov) > 0.05) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }
}
