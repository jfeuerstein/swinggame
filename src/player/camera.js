// Third-person chase camera tuned for a tall portrait screen.
import * as THREE from 'three';
import { clamp, damp, dampAngle } from '../core/util.js';

const _hit = {};
export class ChaseCamera {
  constructor(camera, player, world) {
    this.camera = camera; this.player = player; this.city = world.city;
    this.yaw = player.heading; this.pitch = -0.12; this.dist = 8; this.fov = 74; this.roll = 0;
    this.shake = 0; this.kick = 0;
    this.focus = new THREE.Vector3().copy(player.pos);
    this.orbit = null;       // {t, speed, radius, height} for menu / intro shots
    // looking around: an offset the player turns by hand, on top of the chase camera's own yaw and pitch
    this.look = { yaw: 0, pitch: 0, hold: 0 }; this.viewYaw = this.yaw;
    this.lookAhead = 0;
    // physical follow: the camera has mass.  It is left behind by acceleration and catches up after.
    this.prevVel = new THREE.Vector3(); this.acc = new THREE.Vector3(); this.bump = 0; this.bumpV = 0;
    player.on('land', (impact) => { this.bumpV -= Math.min(impact, 60) * 0.075; });
    player.on('taut', (load) => { this.bumpV -= load * 2.2; this.kick += load * 5; });
  }

  snap() {
    const p = this.player;
    this.yaw = p.heading; this.focus.copy(p.pos); this.pitch = -0.12; this.roll = 0;
    this.look.yaw = this.look.pitch = this.look.hold = 0; this.viewYaw = this.yaw;
    this.prevVel.copy(p.vel); this.acc.set(0, 0, 0); this.bump = 0; this.bumpV = 0;
  }

  addShake(a) { this.shake = Math.min(1.2, this.shake + a); }

  /**
   * The player turns the view by hand: dx, dy in screen px (drag right to look right, up to look up).  The view
   * stays where it was put while the hero stands still; once he is moving it eases back behind him a moment
   * after the finger lifts.
   */
  pan(dx, dy, touching) {
    const l = this.look;
    if (dx || dy) {
      l.yaw -= dx * 0.0062; l.pitch -= dy * 0.0045;
      if (l.yaw > Math.PI) l.yaw -= Math.PI * 2; else if (l.yaw < -Math.PI) l.yaw += Math.PI * 2;
      l.pitch = clamp(l.pitch, -1.15 - this.pitch, 0.95 - this.pitch);
    }
    if (touching || dx || dy) l.hold = 1.1;
  }
  /** True while the view has been turned noticeably away from straight behind. */
  get turned() { return Math.abs(this.look.yaw) > 0.12 || Math.abs(this.look.pitch) > 0.12; }

  update(dt) {
    const p = this.player, cam = this.camera, v = p.vel;
    const portrait = cam.aspect < 1;
    const sp = p.speed;
    if (this.postcard) {
      // hub postcard: a composed shot past the hero toward a landmark, the horizon raised into the top of the
      // screen (lens shift) so the skyline sits behind the title and above the menus
      const o = this.postcard; o.clock = (o.clock || 0) + dt;
      cam.position.copy(o.from).addScaledVector(o.side, Math.sin(o.clock * 0.22) * 0.18);
      cam.position.y += Math.sin(o.clock * 0.31) * 0.08;
      cam.lookAt(o.to);
      cam.fov = portrait ? 74 : 42;
      if (portrait) cam.setViewOffset(innerWidth, innerHeight * 1.44, 0, innerHeight * 0.44, innerWidth, innerHeight);
      else if (cam.view && cam.view.enabled) cam.clearViewOffset();
      cam.updateProjectionMatrix();
      return;
    }
    if (cam.view && cam.view.enabled) cam.clearViewOffset();
    if (this.orbit) {
      // menu / showcase shot: sway (or spin) around the hero, never clipping into a neighbouring building
      const o = this.orbit; o.clock = (o.clock || 0) + dt;
      const t = o.sweep ? o.base + Math.sin(o.clock * o.speed) * o.sweep : (o.t += dt * o.speed);
      const cx = p.pos.x, cy = p.pos.y, cz = p.pos.z;
      const dx = Math.sin(t), dz = Math.cos(t), dl = Math.hypot(o.radius, o.height);
      let k = 1;
      if (this.city.raycast(cx, cy + 0.6, cz, (dx * o.radius) / dl, o.height / dl, (dz * o.radius) / dl, dl + 0.8, _hit, true)) k = Math.max(0.25, (_hit.t - 0.6) / dl);
      o.k = o.k === undefined ? k : k < o.k ? k : damp(o.k, k, 2, dt);
      cam.position.set(cx + dx * o.radius * o.k, cy + 0.6 + (o.height - 0.6) * o.k + 0.0, cz + dz * o.radius * o.k);
      cam.lookAt(cx, cy + (o.lookUp || 0) * o.k, cz);
      cam.fov = portrait ? 70 : 50; cam.updateProjectionMatrix();
      return;
    }
    // yaw trails the heading; faster when grounded so turning feels direct
    this.yaw = dampAngle(this.yaw, p.heading, p.mode === 'wall' ? 3.5 : 6.5, dt);
    // a view turned by hand holds while the hero stands, and comes back round behind him once he is under way
    const lk = this.look;
    if (lk.hold > 0) lk.hold -= dt;
    else if (sp > 2.5 || p.mode !== 'ground') { lk.yaw = damp(lk.yaw, 0, 3.2, dt); lk.pitch = damp(lk.pitch, 0, 3.2, dt); if (Math.abs(lk.yaw) < 0.002) lk.yaw = 0; if (Math.abs(lk.pitch) < 0.002) lk.pitch = 0; }
    // pitch looks along the flight path a little
    let tp = -0.10;
    if (p.mode === 'air' || p.mode === 'swing') tp = clamp(-0.10 + (v.y / Math.max(sp, 12)) * 0.42, -0.75, 0.38);
    if (p.mode === 'wall' && p.wallKind === 'up') tp = 0.62;
    if (p.diving) tp = -1.0;          // look down the drop so the landing marker is in view
    this.pitch = damp(this.pitch, tp, p.mode === 'wall' ? 5 : 2.6, dt);
    const g = p.gForce;
    const td = (portrait ? 8.2 : 7) + clamp(sp * 0.06, 0, 3) + (p.mode === 'wall' ? 2 : 0) + clamp((g - 1) * 0.6, -0.5, 1.5);
    this.dist = damp(this.dist, td, 3, dt);
    this.kick = damp(this.kick, 0, 5, dt);
    const motion = this.motionScale === undefined ? 1 : this.motionScale;     // the reduce-motion setting scales every kick
    const tf = (portrait ? 74 : 56) + (clamp((sp - 12) * 0.4, 0, 14) + this.kick + clamp((g - 1) * 2.6, -2.5, 6)) * motion;
    this.fov = damp(this.fov, tf, 4, dt);
    this.roll = damp(this.roll, clamp(-p.steer * (p.mode === 'swing' ? 0.16 : 0.07), -0.2, 0.2), 3.5, dt);

    // focus point leads the player slightly
    const fl = 1 - Math.exp(-14 * dt);
    this.focus.x += (p.pos.x - this.focus.x) * fl; this.focus.z += (p.pos.z - this.focus.z) * fl;
    this.focus.y += (p.pos.y - this.focus.y) * (1 - Math.exp(-11 * dt));
    const yaw = this.yaw + lk.yaw, pitch = clamp(this.pitch + lk.pitch, -1.25, 0.95);
    this.viewYaw = yaw;
    const cp = Math.cos(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
    // forward vector of camera
    const fx = -sy * cp, fy = Math.sin(pitch), fz = -cy * cp;
    // acceleration pushes the hero around in the frame: he sinks as he drops into an arc, rises as the line hauls him up
    if (dt > 0) {
      const k = 1 - Math.exp(-7 * dt), inv = 1 / dt;
      let axx = (v.x - this.prevVel.x) * inv, ayy = (v.y - this.prevVel.y) * inv, azz = (v.z - this.prevVel.z) * inv;
      const al = Math.hypot(axx, ayy, azz);
      if (al > 140) { axx *= 140 / al; ayy *= 140 / al; azz *= 140 / al; }      // ignore teleports and hard stops
      this.acc.x += (axx - this.acc.x) * k; this.acc.y += (ayy - this.acc.y) * k; this.acc.z += (azz - this.acc.z) * k;
      this.prevVel.copy(v);
      // landing / catch bump: a damped spring on camera height
      this.bumpV += (-150 * this.bump - 17 * this.bumpV) * dt; this.bump += this.bumpV * dt;
    }
    const lagK = 0.028;
    // the aim point rides above the hero; when the camera is squeezed in close it drops toward the hero so they stay in frame
    const squeeze = this.dcur === undefined ? 1 : clamp((this.dcur - 1.2) / 5, 0, 1);
    const lift = (portrait ? 2.5 : 1.7) * (0.35 + 0.65 * squeeze);
    let tx = this.focus.x - clamp(this.acc.x * lagK, -2, 2), ty = this.focus.y + lift - clamp(this.acc.y * lagK, -2.2, 2.2) + this.bump, tz = this.focus.z - clamp(this.acc.z * lagK, -2, 2);
    // the acceleration lag must never push the aim point inside a building
    if (this.city.solidAt(tx, ty, tz)) { tx = this.focus.x; ty = this.focus.y + lift; tz = this.focus.z; }
    if (sp > 40 && motion > 0.5) this.shake = Math.max(this.shake, (sp - 40) * 0.006);        // wind buffet at speed
    let d = this.dist;
    // keep the camera out of buildings: three rays (centre and either side) so corners ease the camera in instead of popping it
    const rx = cy, rz = -sy;
    for (const o of [0, -0.7, 0.7]) {
      if (this.city.raycast(tx + rx * o, ty, tz + rz * o, -fx, -fy, -fz, d + 0.6, _hit, true)) d = Math.max(1.2, Math.min(d, _hit.t - 0.5));
    }
    this.dcur = this.dcur === undefined ? d : d < this.dcur ? (d < this.dcur - 2 ? d : damp(this.dcur, d, 18, dt)) : damp(this.dcur, d, 4, dt);
    d = this.dcur;
    cam.position.set(tx - fx * d, ty - fy * d, tz - fz * d);
    // ...and the hero must be visible from there: a ray from the hero's chest catches roof edges the aim-point ray misses
    {
      const hx = p.pos.x, hy = p.pos.y + 0.6, hz = p.pos.z;
      const vx = cam.position.x - hx, vy = cam.position.y - hy, vz = cam.position.z - hz, vl = Math.hypot(vx, vy, vz) || 1;
      if (this.city.raycast(hx, hy, hz, vx / vl, vy / vl, vz / vl, vl, _hit, true) && _hit.t > 0.8) {
        const k = (_hit.t - 0.4) / vl; cam.position.set(hx + vx * k, hy + vy * k, hz + vz * k);
      }
    }
    if (this.shake > 0.001) {
      // a buffet at a steady frequency, whatever the frame rate
      const s = this.shake * 0.35 * motion, t = (this._st = (this._st || 0) + dt);
      cam.position.x += Math.sin(t * 37.1) * Math.sin(t * 13.3) * s * 0.5; cam.position.y += Math.sin(t * 41.7 + 1.3) * s * 0.5; cam.position.z += Math.sin(t * 29.9 + 2.1) * s * 0.5;
      this.shake = damp(this.shake, 0, 7, dt);
    }
    cam.rotation.order = 'YXZ';
    cam.rotation.set(pitch + (portrait ? 0.07 : 0), yaw, this.roll);
    // last guard: if the hero would sit below the lower part of the frame, tilt down just enough to bring them back
    {
      const v = (this._hv ||= new THREE.Vector3()).set(p.pos.x, p.pos.y, p.pos.z);
      cam.updateMatrixWorld(); v.applyMatrix4(cam.matrixWorldInverse);
      const halfV = (cam.fov * Math.PI) / 360, ang = Math.atan2(v.y, -v.z), floor = -halfV * 0.62;
      const need = v.z < 0 && ang < floor ? Math.min(0.9, floor - ang) : 0;
      this.frameAdj = damp(this.frameAdj || 0, need, need > (this.frameAdj || 0) ? 14 : 3, dt);
      if (this.frameAdj > 0.001) cam.rotation.set(pitch + (portrait ? 0.07 : 0) - this.frameAdj, yaw, this.roll);
    }
    if (this.intro) {
      // the first second of play swoops down from high above the hero into the chase position
      const it = this.intro; it.t += dt;
      const k = Math.min(1, it.t / it.dur), e = 1 - Math.pow(1 - k, 3);
      const q = (this._iq ||= new THREE.Quaternion()).copy(cam.quaternion);
      const from = (this._if ||= new THREE.Vector3()).set(p.pos.x + sy * 26, p.pos.y + 34, p.pos.z + cy * 26);
      cam.position.lerpVectors(from, cam.position, e);
      cam.lookAt(p.pos.x, p.pos.y + 1, p.pos.z);
      cam.quaternion.slerp(q, e);
      if (k >= 1) this.intro = null;
    }
    if (Math.abs(cam.fov - this.fov) > 0.05) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
