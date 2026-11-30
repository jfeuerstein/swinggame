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
    this.lookAhead = 0;
  }

  snap() {
    const p = this.player;
    this.yaw = p.heading; this.focus.copy(p.pos); this.pitch = -0.12; this.roll = 0;
  }

  addShake(a) { this.shake = Math.min(1.2, this.shake + a); }

  update(dt) {
    const p = this.player, cam = this.camera, v = p.vel;
    const portrait = cam.aspect < 1;
    const sp = p.speed;
    if (this.orbit) {
      const o = this.orbit; o.t += dt * o.speed;
      const cx = o.center ? o.center.x : p.pos.x, cy = o.center ? o.center.y : p.pos.y, cz = o.center ? o.center.z : p.pos.z;
      cam.position.set(cx + Math.sin(o.t) * o.radius, cy + o.height, cz + Math.cos(o.t) * o.radius);
      cam.lookAt(cx, cy + (o.lookUp || 0), cz);
      cam.fov = portrait ? 70 : 50; cam.updateProjectionMatrix();
      return;
    }
    // yaw trails the heading; faster when grounded so turning feels direct
    this.yaw = dampAngle(this.yaw, p.heading, p.mode === 'wall' ? 3.5 : 6.5, dt);
    // pitch looks along the flight path a little
    let tp = -0.10;
    if (p.mode === 'air' || p.mode === 'swing') tp = clamp(-0.10 + (v.y / Math.max(sp, 12)) * 0.42, -0.75, 0.38);
    if (p.mode === 'wall' && p.wallKind === 'up') tp = 0.62;
    if (p.diving) tp -= 0.2;
    this.pitch = damp(this.pitch, tp, p.mode === 'wall' ? 5 : 2.6, dt);
    const td = (portrait ? 8.2 : 7) + clamp(sp * 0.07, 0, 4.2) + (p.mode === 'wall' ? 2 : 0);
    this.dist = damp(this.dist, td, 3, dt);
    this.kick = damp(this.kick, 0, 5, dt);
    const tf = (portrait ? 74 : 56) + clamp((sp - 12) * 0.48, 0, 22) + this.kick;
    this.fov = damp(this.fov, tf, 4, dt);
    this.roll = damp(this.roll, clamp(-p.steer * (p.mode === 'swing' ? 0.16 : 0.07), -0.2, 0.2), 3.5, dt);

    // focus point leads the player slightly
    const fl = 1 - Math.exp(-14 * dt);
    this.focus.x += (p.pos.x - this.focus.x) * fl; this.focus.z += (p.pos.z - this.focus.z) * fl;
    this.focus.y += (p.pos.y - this.focus.y) * (1 - Math.exp(-11 * dt));
    const cp = Math.cos(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    // forward vector of camera
    const fx = -sy * cp, fy = Math.sin(this.pitch), fz = -cy * cp;
    const tx = this.focus.x, ty = this.focus.y + (portrait ? 2.5 : 1.7), tz = this.focus.z;
    let d = this.dist;
    // keep the camera out of buildings
    if (this.city.raycast(tx, ty, tz, -fx, -fy, -fz, d + 0.6, _hit, true)) d = Math.max(1.2, _hit.t - 0.5);
    this.dcur = this.dcur === undefined ? d : d < this.dcur ? d : damp(this.dcur, d, 4, dt);
    d = this.dcur;
    cam.position.set(tx - fx * d, ty - fy * d, tz - fz * d);
    if (this.shake > 0.001) {
      const s = this.shake * 0.35;
      cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; cam.position.z += (Math.random() - 0.5) * s;
      this.shake = damp(this.shake, 0, 7, dt);
    }
    cam.rotation.order = 'YXZ';
    cam.rotation.set(this.pitch + (portrait ? 0.07 : 0), this.yaw, this.roll);
    if (Math.abs(cam.fov - this.fov) > 0.05) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
