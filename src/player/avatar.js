// Visual side of the hero: the rigged model (Quaternius Universal Animation
// Library, CC0), animation blending driven by the movement mode, the tether
// line, a blob shadow and the suit palette.
//
// The swinging clips (Swing_R/L, Air_Fall_Loop, Dive_Loop, Swing_Release_Flip,
// Zip_Loop, Point_Launch, Perch_Idle_Loop) are authored for this game in Blender:
// see tools/blender/make_swing_anims.py.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { damp, clamp } from '../core/util.js';
import { toonMaterial, addOutline, outlineMaterial, INK } from '../core/toon.js';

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

/** Camera-facing ribbon material: vS runs across the ribbon (-1..1), vT along it (0..1). */
function ribbonMaterial(body) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uCore: { value: new THREE.Color(INK.paper) }, uInk: { value: new THREE.Color(INK.ink) }, uHot: { value: new THREE.Color(INK.gold) }, uPulse: { value: -1 } },
    vertexShader: `attribute float aSide; attribute float aT; varying float vS; varying float vT; void main(){ vS = aSide; vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uCore, uInk, uHot; uniform float uPulse; varying float vS; varying float vT; void main(){ ${body} gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`,
  });
}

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

    // tether line: a camera-facing ribbon, so it can hang slack, snap taut and ring like a plucked string
    this.ropeN = 16;
    const rg = new THREE.BufferGeometry();
    this.ropePos = new Float32Array(this.ropeN * 2 * 3);
    rg.setAttribute('position', new THREE.BufferAttribute(this.ropePos, 3));
    const ri = [], rs = [], rt = [];
    for (let i = 0; i < this.ropeN - 1; i++) { const a = i * 2; ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    for (let i = 0; i < this.ropeN; i++) { rs.push(1, -1); rt.push(i / (this.ropeN - 1), i / (this.ropeN - 1)); }
    rg.setIndex(ri);
    rg.setAttribute('aSide', new THREE.Float32BufferAttribute(rs, 1));
    rg.setAttribute('aT', new THREE.Float32BufferAttribute(rt, 1));
    // an inked line: paper (gold in the release window) between two ink edges, with a bright pulse that runs
    // down from the anchor when the line takes the weight
    this.ropeMat = ribbonMaterial(`float pulse = (1.0 - smoothstep(0.0, .09, abs(vT - uPulse))) * step(0.0, uPulse);
      vec3 c = abs(vS) > .52 ? uInk : mix(uCore, uHot, pulse);`);
    this.ropeCore = this.ropeMat.uniforms.uCore.value;
    this.rope = new THREE.Mesh(rg, this.ropeMat);
    this.rope.visible = false; this.rope.frustumCulled = false;
    scene.add(this.rope);
    this.ropeColor = new THREE.Color(0xf6ead0); this.ropeGold = new THREE.Color(INK.gold); this.pulse = -1;
    // courier scarf: a short verlet chain from the neck, drawn as an inked ribbon in the suit accent
    this.scarfN = 9; this.scarfP = []; this.scarfQ = []; this.flowTier = 1;
    for (let i = 0; i < this.scarfN; i++) { this.scarfP.push(new THREE.Vector3()); this.scarfQ.push(new THREE.Vector3()); }
    const sgeo = new THREE.BufferGeometry(), spos = new Float32Array(this.scarfN * 6), ss = [], st = [], si = [];
    for (let i = 0; i < this.scarfN; i++) { ss.push(1, -1); st.push(i / (this.scarfN - 1), i / (this.scarfN - 1)); }
    for (let i = 0; i < this.scarfN - 1; i++) { const a = i * 2; si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    sgeo.setAttribute('position', new THREE.BufferAttribute(spos, 3));
    sgeo.setAttribute('aSide', new THREE.Float32BufferAttribute(ss, 1)); sgeo.setAttribute('aT', new THREE.Float32BufferAttribute(st, 1)); sgeo.setIndex(si);
    this.scarfMat = ribbonMaterial(`if (vT > .97) discard; vec3 c = abs(vS) > .62 - vT * .2 ? uInk : uCore;`);
    this.scarf = new THREE.Mesh(sgeo, this.scarfMat); this.scarf.frustumCulled = false; this.scarfInit = false;
    scene.add(this.scarf);
    this.ring = 0; this.ringT = 0; this.squash = 0; this.stretchY = 1; this.camera = null;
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
    const mg = new THREE.RingGeometry(0.78, 1, 4, 1).rotateX(-Math.PI / 2);          // a diamond, like the waypoint marker
    this.mark = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ color: INK.gold, fog: false, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }));
    this.mark.renderOrder = 6; this.mark.visible = false; this.markT = 0;
    scene.add(this.mark);
    this.lean = 0; this.pitch = 0; this.yaw = 0;
    this.grip = 'R'; this.swingA0 = -0.6; this.swingPhase = 0; this.flipT = 0; this.flipDur = 0.55; this.stillT = 0; this.perch = false;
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
    model.rotation.y = Math.PI;          // glTF models face +Z; the game's forward is -Z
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
        if (/^neck/i.test(o.name) && !this.neck) this.neck = o;
      }
    });
    // ink outline: dark by day, paper-coloured at night so the figure reads as a cut-out
    this.outline = addOutline(model, INK.ink, 1);
    this._gear(model);
    this.world.env.onChange((t) => this.outline.uniforms.uColor.value.set(t.night > 0.6 ? INK.paper : INK.ink));
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      const a = this.mixer.clipAction(clip);
      this.actions[clip.name] = a;
    }
    for (const n of ['Jump_Start', 'Jump_Land', 'Roll', 'Punch_Cross', 'Melee_Hook', 'Hit_Chest', 'Hit_Knockback', 'ClimbUp_1m', 'Death01', 'NinjaJump_Start', 'Swing_Release_Flip', 'Point_Launch']) {
      const a = this.actions[n];
      if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    }
    this.setSuit(this.suit);
    this.play('Idle_Loop', 0);
    this._bindEvents();
  }

  /**
   * Courier kit: a messenger bag on the hip, its strap across the chest and goggles pushed up on the head.
   * Each piece is placed in the rest pose and then parented to the nearest bone, so it follows every animation.
   */
  _gear(model) {
    const bones = {};
    model.traverse((o) => { if (o.isBone) bones[o.name.toLowerCase()] = o; });
    const pick = (...names) => { for (const n of names) for (const k in bones) if (k === n || k.endsWith(n)) return bones[k]; return null; };
    const pelvis = pick('pelvis', 'hips'), chest = pick('spine_03', 'spine_02', 'spine2', 'chest'), head = this.head;
    if (!pelvis || !chest || !head) return;
    model.updateMatrixWorld(true);
    // work in the model's own frame (it faces +Z there, so the back is -Z and the hero's right is -X), in metres
    const s = model.scale.x, local = (b) => model.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
    const hip = local(pelvis), ch = local(chest), hd = local(head), M = 1 / s;
    this.gearMats = { bag: toonMaterial({ color: this.suit.accent }), ink: toonMaterial({ color: INK.ink }), gold: toonMaterial({ color: INK.gold, emissive: INK.gold, emissiveIntensity: 0.25 }) };
    const piece = (w, h, d, mat, x, y, z, bone, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * M, h * M, d * M), mat);
      m.position.set(x, y, z); m.rotation.z = rz;
      model.add(m); m.updateMatrixWorld(true);
      bone.attach(m);             // keep the placement, follow the bone from now on
      m.frustumCulled = false;
      return m;
    };
    this.gear = [
      piece(0.3, 0.23, 0.1, this.gearMats.bag, hip.x - 0.17 * M, hip.y - 0.03 * M, hip.z - 0.15 * M, pelvis),
      piece(0.07, 0.07, 0.03, this.gearMats.gold, hip.x - 0.17 * M, hip.y + 0.02 * M, hip.z - 0.205 * M, pelvis),
      piece(0.05, 0.6, 0.025, this.gearMats.ink, ch.x, ch.y - 0.04 * M, ch.z + 0.125 * M, chest, 0.62),
      piece(0.05, 0.6, 0.025, this.gearMats.ink, ch.x, ch.y - 0.04 * M, ch.z - 0.125 * M, chest, -0.62),
      piece(0.235, 0.05, 0.235, this.gearMats.ink, hd.x, hd.y + 0.1 * M, hd.z, head),
      piece(0.075, 0.055, 0.04, this.gearMats.gold, hd.x + 0.05 * M, hd.y + 0.105 * M, hd.z + 0.115 * M, head),
      piece(0.075, 0.055, 0.04, this.gearMats.gold, hd.x - 0.05 * M, hd.y + 0.105 * M, hd.z + 0.115 * M, head),
    ];
    const ol = outlineMaterial(INK.ink);
    for (const m of this.gear) { const t = new THREE.Mesh(m.geometry, ol); t.userData.outline = true; m.add(t); }
    this.world.env.onChange((t) => ol.uniforms.uColor.value.set(t.night > 0.6 ? INK.paper : INK.ink));
  }

  setSuit(suit) {
    if (typeof suit === 'string') suit = SUITS[suit] || SUITS.courier;
    this.suit = suit;
    if (this.mats) {
      if (this.mats.main) this.mats.main.color.set(suit.main);
      if (this.mats.accent) { this.mats.accent.color.set(suit.accent); this.mats.accent.emissive.set(suit.glow); this.mats.accent.emissiveIntensity = 0.35; }
    }
    this.ropeColor.set(suit.rope); this.ropeCore.copy(this.ropeColor);
    this.scarfMat.uniforms.uCore.value.set(suit.accent);
    if (this.gearMats) this.gearMats.bag.color.set(suit.accent === suit.main ? INK.paper : suit.accent);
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
    p.on('taut', () => { this.pulse = 0; });
    p.on('jump', (kind) => this.once(kind === 'double' && this.has('DoubleJump') ? 'DoubleJump' : 'Jump_Start', 0.22));
    p.on('strikeStart', () => this.once('Melee_Hook', 0.5, 0.05));
    p.on('strikeHit', () => this.once('Punch_Cross', 0.3, 0.04));
    p.on('hurt', () => this.once('Hit_Chest', 0.4, 0.05));
    p.on('vault', () => this.once('NinjaJump_Start', 0.35, 0.08));
    p.on('attach', () => {
      this.sparkT = 0.25; this.oneShot = 0;
      // remember where on the arc the line was caught, so the swing clip can be scrubbed from there
      this.swingA0 = Math.min(-0.2, this._arcAngle()); this.swingPhase = 0;
      this.grip = p.lastSide > 0 ? 'R' : 'L';
    });
    p.on('release', (perfect) => { if (perfect && this.has('Swing_Release_Flip')) { this.once('Swing_Release_Flip', 0.7, 0.06); this.flipT = this.flipDur; } });
    p.on('launch', () => this.once('Point_Launch', 0.5, 0.04));
    p.on('taut', (load) => { this.ring = 0.25 + load * 0.9; this.ringT = 0; });       // the line rings when it takes the weight
    p.on('land', (impact) => { this.squash = clamp(impact * 0.011, 0, 0.28); });
    p.on('dash', () => this.once('NinjaJump_Start', 0.3, 0.05));
  }

  /** Rebuilds the tether ribbon: slack sag before the catch, a decaying ring after it, gold in the release window. */
  _drawRope(dt, show) {
    const p = this.player, cam = this.camera, N = this.ropeN, P = this.ropePos;
    const ax = this.handPos.x, ay = this.handPos.y, az = this.handPos.z;
    let bx = this.ropeTo.x, by = this.ropeTo.y, bz = this.ropeTo.z;
    let sx = ax, sy = ay, sz = az;
    if (show) { const k = this.ropeShow; bx = ax + (bx - ax) * k; by = ay + (by - ay) * k; bz = az + (bz - az) * k; }
    else { const k = this.ropeFade; sx = bx + (ax - bx) * k; sy = by + (ay - by) * k; sz = bz + (az - bz) * k; }   // let go: the line whips up toward the anchor
    const dx = bx - sx, dy = by - sy, dz = bz - sz, len = Math.hypot(dx, dy, dz) || 1;
    // slack: how much spare line there is before it takes the weight
    let sag = 0;
    if (p.mode === 'swing' && !p.taut) { const d = p.pos.distanceTo(p.pivot); sag = Math.sqrt(Math.max(0, p.ropeLen - d) / Math.max(p.ropeLen, 1)) * len * 0.3; }
    if (!show) sag = len * 0.12 * (1 - this.ropeFade);
    this.ringT += dt; this.ring *= Math.exp(-5.5 * dt);
    const wob = this.ring * Math.cos(this.ringT * 46);
    const cx = cam ? cam.position.x : sx, cy = cam ? cam.position.y : sy + 5, cz = cam ? cam.position.z : sz + 8;
    // horizontal axis the string rings along (perpendicular to the line)
    let px = dz, pz = -dx; const pl = Math.hypot(px, pz) || 1; px /= pl; pz /= pl;
    for (let i = 0; i < N; i++) {
      const s = i / (N - 1), bow = 4 * s * (1 - s);
      const x = sx + dx * s + px * wob * Math.sin(Math.PI * s), y = sy + dy * s - sag * bow + wob * 0.35 * Math.sin(2 * Math.PI * s), z = sz + dz * s + pz * wob * Math.sin(Math.PI * s);
      // ribbon faces the camera; width holds about two pixels at any distance
      const tx = cx - x, ty = cy - y, tz = cz - z, td = Math.hypot(tx, ty, tz) || 1;
      let wx = dy * tz - dz * ty, wy = dz * tx - dx * tz, wz = dx * ty - dy * tx; const wl = Math.hypot(wx, wy, wz) || 1;
      const w = Math.max(0.045, td * 0.0029) * (show ? 1 : this.ropeFade);
      wx *= w / wl; wy *= w / wl; wz *= w / wl;
      const o = i * 6;
      P[o] = x + wx; P[o + 1] = y + wy; P[o + 2] = z + wz; P[o + 3] = x - wx; P[o + 4] = y - wy; P[o + 5] = z - wz;
    }
    this.rope.geometry.attributes.position.needsUpdate = true;
    this.ropeCore.lerp(p.sweet ? this.ropeGold : this.ropeColor, 1 - Math.exp(-18 * dt));
    if (this.pulse >= 0) { this.pulse += dt / 0.2; if (this.pulse > 1.1) this.pulse = -1; }
    this.ropeMat.uniforms.uPulse.value = this.pulse < 0 ? -1 : 1 - this.pulse;
  }

  /** Verlet scarf: pinned at the neck, left behind by the air, longer at higher Flow. */
  _scarf(dt) {
    const p = this.player, P = this.scarfP, Q = this.scarfQ, N = this.scarfN, cam = this.camera;
    this.scarf.visible = !p.hidden && this.root.visible;
    if (!this.neck || !cam) return;
    const a = this.neck.getWorldPosition(_v);
    // tie it at the back of the neck
    const yaw = Math.atan2(-this._fwd.x, -this._fwd.z);
    a.x += Math.sin(yaw) * 0.12; a.z += Math.cos(yaw) * 0.12;
    if (!this.scarfInit || P[0].distanceToSquared(a) > 36) {
      for (let i = 0; i < N; i++) { P[i].set(a.x + Math.sin(yaw) * i * 0.12, a.y - i * 0.1, a.z + Math.cos(yaw) * i * 0.12); Q[i].copy(P[i]); }
      this.scarfInit = true;
    }
    const len = 0.75 + 0.16 * (this.flowTier - 1), seg = len / (N - 1), h = Math.min(dt, 1 / 30);
    const sp = p.vel.length(), t = performance.now() / 1000;
    P[0].copy(a); Q[0].copy(a);
    for (let i = 1; i < N; i++) {
      const v = _v2.copy(P[i]).sub(Q[i]).multiplyScalar(0.93);
      Q[i].copy(P[i]);
      P[i].add(v); P[i].y -= 14 * h * h;
      // flutter: a travelling wave across the ribbon, stronger with speed
      const f = Math.sin(t * (9 + sp * 0.25) - i * 0.9) * Math.min(1, sp / 25) * 0.035 * i / N;
      P[i].x += Math.cos(yaw) * f; P[i].z -= Math.sin(yaw) * f; P[i].y += f * 0.5;
    }
    const bx = Math.sin(yaw), bz = Math.cos(yaw);
    for (let it = 0; it < 3; it++) for (let i = 1; i < N; i++) {
      const d = _v2.copy(P[i]).sub(P[i - 1]), l = d.length() || 1e-4;
      P[i].copy(P[i - 1]).addScaledVector(d, seg / l);
      // the body: keep the scarf outside a plane just behind the back
      const off = (P[i].x - a.x) * bx + (P[i].z - a.z) * bz, min = 0.1 + 0.03 * i;
      if (off < min) { P[i].x += bx * (min - off); P[i].z += bz * (min - off); }
    }
    const pos = this.scarf.geometry.attributes.position.array;
    for (let i = 0; i < N; i++) {
      const q = P[i], nx = i < N - 1 ? P[i + 1].x - q.x : q.x - P[i - 1].x, ny = i < N - 1 ? P[i + 1].y - q.y : q.y - P[i - 1].y, nz = i < N - 1 ? P[i + 1].z - q.z : q.z - P[i - 1].z;
      const tx = cam.position.x - q.x, ty = cam.position.y - q.y, tz = cam.position.z - q.z, td = Math.hypot(tx, ty, tz) || 1;
      let wx = ny * tz - nz * ty, wy = nz * tx - nx * tz, wz = nx * ty - ny * tx; const wl = Math.hypot(wx, wy, wz) || 1;
      const w = Math.max(0.055 * (1 - (i / N) * 0.5), td * 0.0022);
      wx *= w / wl; wy *= w / wl; wz *= w / wl;
      pos.set([q.x + wx, q.y + wy, q.z + wz, q.x - wx, q.y - wy, q.z - wz], i * 6);
    }
    this.scarf.geometry.attributes.position.needsUpdate = true;
  }

  /** Signed angle of the hero around the swing pivot: negative behind it, 0 at the bottom, positive on the upswing. */
  _arcAngle() {
    const p = this.player, dx = p.pos.x - p.pivot.x, dy = p.pos.y - p.pivot.y, dz = p.pos.z - p.pivot.z;
    return Math.atan2(dx * p.fx + dz * p.fz, -dy);
  }

  update(dt) {
    const p = this.player, v = p.vel;
    if (!this.model) return;
    const hs = Math.hypot(v.x, v.z);
    this.oneShot -= dt;
    // --- animation selection (debugClip = { name, t } pins a pose for inspection)
    if (this.debugClip) { this.play(this.debugClip.name, 0, 0); if (this.current) this.current.time = this.debugClip.t * this.current.getClip().duration * 0.999; }
    else if (this.oneShot <= 0) {
      switch (p.mode) {
        case 'ground':
          // settle into a crouch on the ledge after standing still on a roof for a moment
          this.stillT = hs < 0.6 ? this.stillT + dt : 0;
          if (hs < 1.2 && (this.perch || (p.onRoof && this.stillT > 2.2)) && this.has('Perch_Idle_Loop')) this.play('Perch_Idle_Loop', 0.4);
          else if (hs < 1.2) this.play('Idle_Loop', 0.25);
          else if (hs < 7) this.play('Jog_Fwd_Loop', 0.15, clamp(hs / 4.5, 0.6, 1.6));
          else this.play('Sprint_Loop', 0.15, clamp(hs / 9.5, 0.9, 1.9));
          break;
        // optional clips (WallRun_*) come from the paid UAL2 Source tier and are used when present
        case 'wall':
          if (p.wallKind === 'side' && this.has(p.wallDir > 0 ? 'WallRun_R' : 'WallRun_L')) this.play(p.wallDir > 0 ? 'WallRun_R' : 'WallRun_L', 0.1, 1.2);
          else this.play('Sprint_Loop', 0.1, 1.6);
          break;
        case 'swing':
          if (this.has('Swing_' + this.grip)) this.play('Swing_' + this.grip, 0.14, 0);
          else this.play('Jump_Loop', 0.18, 0.7);
          break;
        case 'zip': case 'strike': this.play(this.has('Zip_Loop') ? 'Zip_Loop' : 'NinjaJump_Idle_Loop', 0.1); break;
        default:
          if (p.diving) this.play(this.has('Dive_Loop') ? 'Dive_Loop' : 'NinjaJump_Idle_Loop', 0.22);
          else if (p.tucking && this.has('Swing_' + this.grip)) { this.play('Swing_' + this.grip, 0.2, 0); this.current.time = this.current.getClip().duration * 0.999; }   // knees in, dropping toward a line
          else if (p.airTime < 0.3 && v.y > 3 && this.currentName !== 'Air_Fall_Loop') this.play('Jump_Loop', 0.15);
          else this.play(this.has('Air_Fall_Loop') ? 'Air_Fall_Loop' : 'Jump_Loop', 0.22);
      }
    }
    if (p.mode !== 'ground') this.stillT = 0;
    // The swing clip is scrubbed by position on the arc instead of by time:
    // 0 = line just caught, 0.5 = bottom of the arc, 1 = release point.
    // the body stretches along the line under load, floats long when weightless and squashes on landing
    this.squash *= Math.exp(-9 * dt);
    const sT = (p.mode === 'swing' ? 1 + clamp((p.gForce - 1) * 0.05, -0.03, 0.14) : p.mode === 'air' ? 1.025 : 1) - this.squash;
    this.stretchY = damp(this.stretchY, sT, 14, dt);
    const sXZ = 1 / Math.sqrt(this.stretchY);
    this.tilt.scale.set(sXZ, this.stretchY, sXZ);
    if (!this.debugClip && p.mode === 'swing' && this.current && /^Swing_[RL]$/.test(this.currentName)) {
      const a = this._arcAngle();
      const ph = a <= 0 ? 0.5 * (1 - clamp(a / this.swingA0, 0, 1)) : 0.5 + 0.5 * clamp(a / 0.8, 0, 1);
      this.swingPhase = damp(this.swingPhase, ph, 22, dt);
      const clip = this.current.getClip();
      this.current.time = this.swingPhase * clip.duration * 0.999;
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
      _v2.set(0, 1, 0).lerp(_v, 0.86).normalize();
      _q2.setFromUnitVectors(UP, _v2);
      _q.premultiply(_q2);
    } else if (p.mode === 'wall') {
      if (p.wallKind === 'up') { _q.setFromAxisAngle(UP, yaw); _q2.setFromAxisAngle(_v.set(Math.cos(yaw), 0, -Math.sin(yaw)), Math.PI * 0.42); _q.premultiply(_q2); }
      else { _q2.setFromAxisAngle(_v.set(-Math.sin(yaw), 0, -Math.cos(yaw)), p.wallDir * -0.9); _q.premultiply(_q2); }
    } else if (p.mode === 'air' || p.mode === 'zip' || p.mode === 'strike') {
      const sp = v.length() || 1;
      // in a dive the body points along the fall: head first, straight down once the forward speed is gone
      pitch = p.diving ? -(Math.PI / 2 + Math.atan2(-v.y, hs + 0.01) * 0.9) : clamp(-(v.y / sp) * -0.5, -0.9, 0.5);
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
    (this._fwd ||= new THREE.Vector3()).set(-Math.sin(yaw), 0, -Math.cos(yaw));
    this.root.quaternion.copy(this.quat);
    if (this.flipT > 0) {
      // forward somersault on a perfect release (the clip supplies the tuck, this supplies the turn)
      this.flipT -= dt;
      const k = clamp(1 - this.flipT / this.flipDur, 0, 1), e = k * k * (3 - 2 * k);
      this.root.quaternion.multiply(_q2.setFromAxisAngle(_v.set(1, 0, 0), -Math.PI * 2 * e));
      if (p.mode === 'ground' || p.mode === 'wall') this.flipT = 0;
    }
    this.root.visible = !p.hidden;
    if (p.invuln > 0 && p.hp > 0) this.root.visible = Math.floor(p.invuln * 18) % 2 === 0 || p.invuln < 0.1;

    // --- tether
    this.root.updateMatrixWorld(true);
    const gripBone = this.grip === 'L' && this.handL && p.mode === 'swing' ? this.handL : this.hand;
    if (gripBone) gripBone.getWorldPosition(this.handPos); else this.handPos.copy(p.pos).y += 0.6;
    let show = false;
    if (p.mode === 'swing') { this.ropeTo.copy(p.anchor); show = true; }
    else if (p.mode === 'zip') { this.ropeTo.copy(p.zipTarget); show = true; }
    else if (p.mode === 'strike' && p.strike) { this.ropeTo.copy(p.strike.pos); show = true; }
    if (show) { this.ropeFade = 1; this.ropeShow = Math.min(1, this.ropeShow + dt * 14); }
    else { this.ropeFade -= dt * 7; }
    if (this.ropeFade > 0 && !p.hidden) {
      this.rope.visible = true;
      this._drawRope(dt, show);
    } else { this.rope.visible = false; this.ropeShow = 0; }
    this.spark.visible = false;          // the bite is drawn as a printed star by the motion graphics
    this._scarf(dt);

    // --- blob shadow on whatever is below
    const city = this.world.city;
    const gy = city.raycast(p.pos.x, p.pos.y, p.pos.z, 0, -1, 0, 400, _hit, true) ? _hit.y : 0;
    const hgt = p.pos.y - p.radius - gy;
    this.shadow.visible = hgt < 120 && !p.hidden;
    this.shadow.position.set(p.pos.x, gy + 0.06, p.pos.z);
    const ss = 0.6 + Math.min(hgt, 60) * 0.035;
    this.shadow.scale.setScalar(ss);
    this.shadow.material.opacity = 0.42 * clamp(1 - hgt / 120, 0, 1);
    // landing marker: while diving, a ring on the surface directly below shows exactly where you will come down
    this.mark.visible = p.diving && !p.hidden && hgt > 1.5;
    if (this.mark.visible) {
      this.markT += dt;
      this.mark.position.set(p.pos.x, gy + 0.09, p.pos.z);
      this.mark.scale.setScalar(1.5 + Math.min(hgt, 80) * 0.03 + Math.sin(this.markT * 10) * 0.12);
      this.mark.rotation.y = this.markT * 1.5;
    }
  }
}
