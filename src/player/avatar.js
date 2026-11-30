// Visual side of the hero: the rigged model (Quaternius Universal Animation
// Library, CC0), animation blending driven by the movement mode, the tether
// line, a blob shadow and the suit palette.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { damp, clamp } from '../core/util.js';
import { toonMaterial, addOutline, INK } from '../core/toon.js';

// Suits are two-ink figures: a body ink and one accent, like a poster silhouette.
export const SUITS = {
  courier: { name: 'Night Courier', main: '#1f2a52', accent: '#e8452c', glow: '#e8452c', rope: '#f6ead0' },
  ember: { name: 'Ember', main: '#8a2f24', accent: '#f5b83d', glow: '#f5b83d', rope: '#f6ead0' },
  taxi: { name: 'Checker Cab', main: '#f2b632', accent: '#161c36', glow: '#161c36', rope: '#f6ead0' },
  liberty: { name: 'Liberty Patina', main: '#3f9a8a', accent: '#f6ead0', glow: '#f6ead0', rope: '#f6ead0' },
  midnight: { name: 'Midnight Violet', main: '#43307a', accent: '#39c9bd', glow: '#39c9bd', rope: '#f6ead0' },
  subway: { name: 'Express Line', main: '#f1e6cf', accent: '#e8452c', glow: '#e8452c', rope: '#f6ead0' },
  gold: { name: 'Gilded Age', main: '#161c36', accent: '#f5b83d', glow: '#f5b83d', rope: '#f6ead0' },
};

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _hit = {};

export class Avatar {
  constructor(scene, player, world) {
    this.scene = scene; this.player = player; this.world = world;
    this.root = new THREE.Group(); this.root.name = 'hero';
    this.tilt = new THREE.Group();
    this.root.add(this.tilt);
    scene.add(this.root);
    this.actions = {}; this.current = null; this.mixer = null;
    this.hand = null; this.handL = null;
    this.oneShot = 0;
    this.handPos = new THREE.Vector3();
    this.suit = SUITS.courier;

    // tether line: a unit cylinder stretched between hand and anchor
    const rg = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, 0.5, 0);
    this.ropeMat = new THREE.MeshBasicMaterial({ color: 0xf6ead0, fog: false });
    this.rope = new THREE.Mesh(rg, this.ropeMat);
    this.rope.visible = false; this.rope.frustumCulled = false;
    scene.add(this.rope);
    this.ropeTo = new THREE.Vector3(); this.ropeShow = 0; this.ropeFade = 0;
    // anchor spark
    this.spark = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, fog: false }));
    this.spark.visible = false;
    scene.add(this.spark);
    // blob shadow
    const sg = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x161c36, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    this.shadow.renderOrder = 5;
    scene.add(this.shadow);
    this.lean = 0; this.pitch = 0; this.yaw = 0;
    this.quat = new THREE.Quaternion();
  }

  async load(url = 'assets/models/hero.glb') {
    const gltf = await new GLTFLoader().loadAsync(url);
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const h = box.max.y - box.min.y || 1.8;
    const s = 1.82 / h;
    model.scale.setScalar(s);
    model.position.y = -box.min.y * s - this.player.radius;
    this.tilt.add(model);
    this.model = model;
    this.mats = {};
    model.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const out = mats.map((mm) => {
          const key = /joint/i.test(mm.name) ? 'accent' : 'main';
          const nm = toonMaterial({ color: 0xffffff });
          this.mats[key] = nm;
          return nm;
        });
        o.material = Array.isArray(o.material) ? out : out[0];
      }
      if (o.isBone) {
        if (/hand_r$|hand\.r$|handr$|righthand$/i.test(o.name)) this.hand = o;
        if (/hand_l$|hand\.l$|handl$|lefthand$/i.test(o.name)) this.handL = o;
        if (/^head$/i.test(o.name)) this.head = o;
      }
    });
    // ink outline: dark by day, paper-coloured at night so the figure reads as a cut-out
    this.outline = addOutline(model, INK.ink, 1);
    this.world.env.onChange((t) => this.outline.uniforms.uColor.value.set(t.night > 0.6 ? INK.paper : INK.ink));
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      const a = this.mixer.clipAction(clip);
      this.actions[clip.name] = a;
    }
    for (const n of ['Jump_Start', 'Jump_Land', 'Roll', 'Punch_Cross', 'Melee_Hook', 'Hit_Chest', 'Hit_Knockback', 'ClimbUp_1m', 'Death01', 'NinjaJump_Start']) {
      const a = this.actions[n];
      if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    }
    this.setSuit(this.suit);
    this.play('Idle_Loop', 0);
    this._bindEvents();
  }

  setSuit(suit) {
    if (typeof suit === 'string') suit = SUITS[suit] || SUITS.courier;
    this.suit = suit;
    if (this.mats) {
      if (this.mats.main) this.mats.main.color.set(suit.main);
      if (this.mats.accent) { this.mats.accent.color.set(suit.accent); this.mats.accent.emissive.set(suit.glow); this.mats.accent.emissiveIntensity = 0.35; }
    }
    this.ropeMat.color.set(suit.rope);
    this.spark.material.color.set(suit.glow);
  }

  has(name) { return !!this.actions[name]; }

  play(name, fade = 0.16, timeScale = 1) {
    const a = this.actions[name];
    if (!a) return;
    a.timeScale = timeScale;
    if (this.current === a) return;
    a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play();
    if (this.current && fade > 0) this.current.crossFadeTo(a, fade, false);
    else if (this.current) this.current.stop();
    this.current = a; this.currentName = name;
  }

  once(name, dur, fade = 0.08) {
    if (!this.actions[name]) return;
    this.current = this.current === this.actions[name] ? null : this.current;
    this.play(name, fade);
    this.oneShot = dur;
  }

  _bindEvents() {
    const p = this.player;
    p.on('land', (impact) => { if (impact > 22) this.once('Roll', 0.55); else if (impact > 6) this.once('Jump_Land', 0.25); });
    p.on('jump', (kind) => this.once(kind === 'double' && this.has('DoubleJump') ? 'DoubleJump' : 'Jump_Start', 0.22));
    p.on('strikeStart', () => this.once('Melee_Hook', 0.5, 0.05));
    p.on('strikeHit', () => this.once('Punch_Cross', 0.3, 0.04));
    p.on('hurt', () => this.once('Hit_Chest', 0.4, 0.05));
    p.on('vault', () => this.once('NinjaJump_Start', 0.35, 0.08));
    p.on('attach', () => { this.sparkT = 0.25; });
    p.on('dash', () => this.once('NinjaJump_Start', 0.3, 0.05));
  }

  update(dt) {
    const p = this.player, v = p.vel;
    if (!this.model) return;
    const hs = Math.hypot(v.x, v.z);
    this.oneShot -= dt;
    // --- animation selection
    if (this.oneShot <= 0) {
      switch (p.mode) {
        case 'ground':
          if (hs < 1.2) this.play('Idle_Loop', 0.2);
          else if (hs < 7) this.play('Jog_Fwd_Loop', 0.15, clamp(hs / 4.5, 0.6, 1.6));
          else this.play('Sprint_Loop', 0.15, clamp(hs / 9.5, 0.9, 1.9));
          break;
        // optional clips (WallRun_*, LiftAir_*) come from the paid UAL2 Source tier and are used when present
        case 'wall':
          if (p.wallKind === 'side' && this.has(p.wallDir > 0 ? 'WallRun_R' : 'WallRun_L')) this.play(p.wallDir > 0 ? 'WallRun_R' : 'WallRun_L', 0.1, 1.2);
          else this.play('Sprint_Loop', 0.1, 1.6);
          break;
        case 'swing': this.play('Jump_Loop', 0.18, 0.7); break;
        case 'zip': case 'strike': this.play('NinjaJump_Idle_Loop', 0.08); break;
        default:
          if (p.diving || p.gliding) this.play('NinjaJump_Idle_Loop', 0.2);
          else if (v.y < -14 && this.has('LiftAir_Fall_Loop')) this.play('LiftAir_Fall_Loop', 0.25);
          else this.play('Jump_Loop', 0.2, 1);
      }
    }
    this.mixer.update(dt);

    // --- orientation
    this.root.position.copy(p.pos);
    let yaw = p.heading;
    if ((p.mode === 'air' || p.mode === 'swing') && hs > 4) yaw = Math.atan2(-v.x, -v.z);
    let pitch = 0, roll = 0;
    _q.setFromAxisAngle(UP, yaw);
    if (p.mode === 'swing') {
      // hang from the line: body "up" leans toward the anchor
      _v.copy(p.anchor).sub(p.pos).normalize();
      _v2.set(0, 1, 0).lerp(_v, 0.72).normalize();
      _q2.setFromUnitVectors(UP, _v2);
      _q.premultiply(_q2);
    } else if (p.mode === 'wall') {
      if (p.wallKind === 'up') { _q.setFromAxisAngle(UP, yaw); _q2.setFromAxisAngle(_v.set(Math.cos(yaw), 0, -Math.sin(yaw)), Math.PI * 0.42); _q.premultiply(_q2); }
      else { _q2.setFromAxisAngle(_v.set(-Math.sin(yaw), 0, -Math.cos(yaw)), p.wallDir * -0.9); _q.premultiply(_q2); }
    } else if (p.mode === 'air' || p.mode === 'zip' || p.mode === 'strike') {
      const sp = v.length() || 1;
      pitch = p.diving ? -1.25 : clamp(-(v.y / sp) * -0.5, -0.9, 0.5);
      if (p.mode !== 'air') pitch = clamp(Math.asin(clamp(v.y / sp, -1, 1)) - 0.6, -1.4, 0.4);
      roll = clamp(-p.steer * 0.45, -0.5, 0.5);
      _q2.setFromEuler(new THREE.Euler(pitch, 0, roll, 'YXZ'));
      _q.multiply(_q2);
    } else if (p.mode === 'ground') {
      roll = clamp(-p.steer * hs * 0.02, -0.3, 0.3);
      _q2.setFromEuler(new THREE.Euler(clamp(hs * 0.012, 0, 0.2) * -1, 0, roll, 'YXZ'));
      _q.multiply(_q2);
    }
    this.quat.slerp(_q, 1 - Math.exp(-(p.mode === 'wall' ? 18 : 11) * dt));
    this.root.quaternion.copy(this.quat);
    this.root.visible = !p.hidden;
    if (p.invuln > 0 && p.hp > 0) this.root.visible = Math.floor(p.invuln * 18) % 2 === 0 || p.invuln < 0.1;

    // --- tether
    this.root.updateMatrixWorld(true);
    if (this.hand) this.hand.getWorldPosition(this.handPos); else this.handPos.copy(p.pos).y += 0.6;
    let show = false;
    if (p.mode === 'swing') { this.ropeTo.copy(p.anchor); show = true; }
    else if (p.mode === 'zip') { this.ropeTo.copy(p.zipTarget); show = true; }
    else if (p.mode === 'strike' && p.strike) { this.ropeTo.copy(p.strike.pos); show = true; }
    if (show) { this.ropeFade = 1; this.ropeShow = Math.min(1, this.ropeShow + dt * 14); }
    else { this.ropeFade -= dt * 7; }
    if (this.ropeFade > 0 && !p.hidden) {
      this.rope.visible = true;
      _v.copy(this.ropeTo).sub(this.handPos);
      const len = _v.length() * (show ? this.ropeShow : this.ropeFade);
      _v.normalize();
      this.rope.position.copy(show ? this.handPos : _v2.copy(this.ropeTo).addScaledVector(_v, -len));
      this.rope.quaternion.setFromUnitVectors(UP, _v);
      const w = 0.05 + 0.03 * (show ? 1 - this.ropeShow : 0);
      this.rope.scale.set(w, len, w);
    } else { this.rope.visible = false; this.ropeShow = 0; }
    if (this.sparkT > 0) {
      this.sparkT -= dt;
      this.spark.visible = true; this.spark.position.copy(p.anchor);
      const k = this.sparkT / 0.25;
      this.spark.scale.setScalar(0.4 + (1 - k) * 1.6); this.spark.material.opacity = k * 0.9;
    } else this.spark.visible = false;

    // --- blob shadow on whatever is below
    const city = this.world.city;
    const gy = city.raycast(p.pos.x, p.pos.y, p.pos.z, 0, -1, 0, 400, _hit, true) ? _hit.y : 0;
    const hgt = p.pos.y - p.radius - gy;
    this.shadow.visible = hgt < 120 && !p.hidden;
    this.shadow.position.set(p.pos.x, gy + 0.06, p.pos.z);
    const ss = 0.6 + Math.min(hgt, 60) * 0.035;
    this.shadow.scale.setScalar(ss);
    this.shadow.material.opacity = 0.42 * clamp(1 - hgt / 120, 0, 1);
  }
}
