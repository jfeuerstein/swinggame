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
import { toonMaterial, addOutline, INK } from '../core/toon.js';
import { outfitUniforms, applyOutfit } from './outfit.js';

// Suits are designed outfits (src/player/outfit.js paints them onto the body) with their own headgear,
// modelled in Blender (tools/blender/make_suit_hats.py).  `pattern` picks the outfit design; `hat` names the
// headgear mesh (null keeps the courier's goggles); `scarf` null leaves the scarf off.
export const SUITS = {
  courier: { name: 'Night Courier', pattern: 0, visor: '#f1e6cf',  base: '#1f2a52', second: '#121a38', accent: '#e8452c', trim: '#f1e6cf', glove: '#f1e6cf', boot: '#161c36',
    hat: null, goggles: true, scarf: '#e8452c', bag: '#e3d3ae', rope: '#f6ead0', glow: 0 },
  ember: { name: 'Ember', pattern: 1, visor: '#f5b83d',  base: '#6e2419', second: '#f5b83d', accent: '#f08a3c', trim: '#f5b83d', glove: '#f5b83d', boot: '#2a1715',
    hat: 'Acc_Beanie', hatMain: '#3a1712', hatDark: '#f5b83d', goggles: false, scarf: '#f5b83d', bag: '#c9a56a', rope: '#ffd38a', glow: 0.5 },
  taxi: { name: 'Checker Cab', pattern: 2, visor: '#161c36',  base: '#f2b632', second: '#161c36', accent: '#f6ead0', trim: '#161c36', glove: '#161c36', boot: '#161c36',
    hat: 'Acc_TaxiCap', hatMain: '#f2b632', hatDark: '#161c36', goggles: false, scarf: null, bag: '#161c36', rope: '#f6ead0', glow: 0 },
  liberty: { name: 'Liberty Patina', pattern: 3, base: '#3f9a8a', second: '#a6dccb', accent: '#2a6b60', trim: '#f5b83d', glove: '#2a6b60', boot: '#22524a',
    hat: 'Acc_Crown', hatMain: '#56b29f', hatDark: '#2a6b60', goggles: false, scarf: null, bag: '#e3d3ae', rope: '#c9f0e2', glow: 0 },
  midnight: { name: 'Midnight Violet', pattern: 4, visor: '#39c9bd', visorGlow: 1,  base: '#2a1d5c', second: '#3b2a78', accent: '#39c9bd', trim: '#39c9bd', glove: '#161033', boot: '#161033',
    hat: 'Acc_Hood', hatMain: '#3b2a78', hatDark: '#161033', goggles: false, scarf: null, bag: '#161033', rope: '#7ff0e4', glow: 1.4 },
  subway: { name: 'Express Line', pattern: 5, visor: '#161c36',  base: '#f3eee2', second: '#cfc8b6', accent: '#e8452c', trim: '#161c36', glove: '#161c36', boot: '#161c36',
    hat: 'Acc_Conductor', hatMain: '#1f2a52', hatDark: '#161c36', goggles: false, scarf: null, bag: '#e8452c', rope: '#f6ead0', glow: 0 },
  gold: { name: 'Gilded Age', pattern: 6, visor: '#f5b83d',  base: '#151a30', second: '#0b0e1d', accent: '#f5b83d', trim: '#f5b83d', glove: '#f5b83d', boot: '#0b0e1d',
    hat: 'Acc_TopHat', hatMain: '#151a30', hatDark: '#0b0e1d', goggles: false, scarf: '#f5b83d', bag: '#3a2f1c', rope: '#ffe6a3', glow: 0 },
};
// the two inks a suit shows in the menus
export const suitInks = (s) => [s.base, s.accent];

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

const _pq = new THREE.Quaternion(), _pl = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _pc = new THREE.Vector3(), _pd = new THREE.Vector3();
// How the stock figure is reshaped: narrower, a touch taller, and every limb thinned by `inset` metres.
const SLIM = { width: 0.87, depth: 0.93, height: 1.035, inset: 0.012 };

/**
 * Smooths and thins a body mesh in place.  The source figure is faceted (every face its own normal), which the stepped
 * toon light turns into a patchwork, and it is thick-limbed.  Normals are averaged over every vertex at the same
 * position (so seams in the paint or the skinning cannot open), and each vertex is then pulled in along that
 * normal by `inset` (in the mesh's own units: the rest pose in a box about a metre either way, arms out along x).
 */
function refine(geo, inset) {
  const pos = geo.attributes.position, n = pos.count, idx = geo.index;
  const key = (i) => Math.round(pos.getX(i) * 4096) + ',' + Math.round(pos.getY(i) * 4096) + ',' + Math.round(pos.getZ(i) * 4096);
  const at = new Map(), slot = new Int32Array(n); let m = 0;
  for (let i = 0; i < n; i++) { const k = key(i); let j = at.get(k); if (j === undefined) at.set(k, (j = m++)); slot[i] = j; }
  const acc = new Float64Array(m * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const tris = idx ? idx.count / 3 : n / 3;
  for (let t = 0; t < tris; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    b.sub(a); c.sub(a); b.cross(c);                       // area-weighted face normal
    for (const i of [i0, i1, i2]) { const j = slot[i] * 3; acc[j] += b.x; acc[j + 1] += b.y; acc[j + 2] += b.z; }
  }
  const nor = new Float32Array(n * 3), out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const j = slot[i] * 3, L = Math.hypot(acc[j], acc[j + 1], acc[j + 2]) || 1, nx = acc[j] / L, ny = acc[j + 1] / L, nz = acc[j + 2] / L;
    nor[i * 3] = nx; nor[i * 3 + 1] = ny; nor[i * 3 + 2] = nz;
    // hands are left alone (a finger is thinner than the inset: it would turn inside out), easing in along the forearm
    const x = pos.getX(i), y = pos.getY(i), ax = Math.abs(x), k = y > 0.3 ? inset * (1 - Math.min(1, Math.max(0, (ax - 0.6) / 0.14))) : inset;
    out[i * 3] = x - nx * k; out[i * 3 + 1] = y - ny * k; out[i * 3 + 2] = pos.getZ(i) - nz * k;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('position', new THREE.BufferAttribute(out, 3));
}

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
    // courier scarf: the tail modelled in Blender hangs on a bone chain (scarf_01..06) that a verlet sim drives
    this.flowTier = 1; this.chain = null; this.scarfInit = false;
    this.ring = 0; this.ringT = 0; this.squash = 0; this.stretchY = 1; this.camera = null;
    this.ropeTo = new THREE.Vector3(); this.ropeShow = 0; this.ropeFade = 0;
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
    // drawn a little taller and narrower than the stock figure, which is built like a mannequin
    model.scale.set(s * SLIM.width, s * SLIM.height, s * SLIM.depth);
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
          // the courier kit (tools/blender/make_courier_kit.py) and the suit hats (make_suit_hats.py) are keyed by material name
          const n = mm.name || '';
          const key = /joint/i.test(n) ? 'accent' : /kit_bag/i.test(n) ? 'bag' : /kit_strap/i.test(n) ? 'strap' : /kit_metal/i.test(n) ? 'metal'
            : /kit_lens/i.test(n) ? 'lens' : /kit_scarf/i.test(n) ? 'scarf' : /acc_main/i.test(n) ? 'accMain' : /acc_dark/i.test(n) ? 'accDark'
            : /acc_gold/i.test(n) ? 'accGold' : /acc_light/i.test(n) ? 'accLight' : 'main';
          return (this.mats[key] ||= toonMaterial({ color: 0xffffff }));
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
    // the body is slimmed and smoothed before anything is drawn from it (the outline is a second copy of the same mesh)
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      if (list.includes(this.mats.main) || list.includes(this.mats.accent)) refine(o.geometry, SLIM.inset / (new THREE.Vector3().setFromMatrixScale(o.bindMatrix).x * s));
    });
    // ink outline: dark by day, paper-coloured at night so the figure reads as a cut-out
    this.outline = addOutline(model, INK.ink, 1);
    // the outfit is painted on the body and its joints from the suit's uniforms
    this.outfit = outfitUniforms();
    if (this.mats.main) applyOutfit(this.mats.main, this.outfit, false);
    if (this.mats.accent) applyOutfit(this.mats.accent, this.outfit, true);
    if (this.mats.accGold) { this.mats.accGold.color.set(INK.gold); this.mats.accGold.emissive.set(INK.gold); this.mats.accGold.emissiveIntensity = 0.2; }
    if (this.mats.accLight) { this.mats.accLight.color.set('#fff3d2'); this.mats.accLight.emissive.set('#ffd866'); this.mats.accLight.emissiveIntensity = 0.7; }
    // pieces a suit can show or hide: every hat, the goggles and the scarf (with their outline twins)
    this.pieces = {};
    model.traverse((o) => { const m = /^(Acc_[A-Za-z]+|Kit_Goggles|Kit_Scarf)$/.exec(o.name); if (m && !this.pieces[m[1]]) this.pieces[m[1]] = o; });
    if (this.mats.strap) this.mats.strap.color.set(INK.ink);
    if (this.mats.metal) { this.mats.metal.color.set(INK.gold); this.mats.metal.emissive.set(INK.gold); this.mats.metal.emissiveIntensity = 0.2; }
    if (this.mats.lens) this.mats.lens.color.set(INK.teal);
    const chain = [1, 2, 3, 4, 5, 6].map((i) => model.getObjectByName('scarf_0' + i)), tip = model.getObjectByName('scarf_end');
    if (chain.every(Boolean) && tip) {
      this.chain = [...chain, tip];
      this.chainRest = this.chain.map((b) => b.quaternion.clone());
      this.chainAxis = this.chain.slice(0, -1).map((b, i) => this.chain[i + 1].position.clone().normalize());   // bone direction in its own frame
      this.scarfP = this.chain.map(() => new THREE.Vector3()); this.scarfQ = this.chain.map(() => new THREE.Vector3()); this.scarfL = [];
      // the tail drapes over the torso and the bag: spheres on the spine and pelvis it cannot pass through
      this.scarfBody = [['spine_03', 0.15, 0], ['spine_02', 0.15, 0], ['spine_01', 0.155, 0], ['pelvis', 0.2, 0.04]]
        .map(([n, r, back]) => ({ bone: model.getObjectByName(n), r, back, c: new THREE.Vector3() })).filter((c) => c.bone);
    }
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
    // suits that are whole characters of their own (see tools/character): which exist is listed beside them
    this.baseScale = s; this.suitModels = {}; this.suitCache = {};
    try { this.suitModels = await (await fetch('assets/models/suits/index.json')).json(); } catch (_) { /* none: every suit is painted on the stock figure */ }
    this.bones = {}; model.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    this.setSuit(this.suit);
    this.play('Idle_Loop', 0);
    this._bindEvents();
  }

  setSuit(suit) {
    if (typeof suit === 'string') suit = SUITS[suit] || SUITS.courier;
    this.suit = suit;
    if (this.outfit) {
      const u = this.outfit;
      for (const k of ['base', 'second', 'accent', 'trim', 'glove', 'boot']) u['u' + k[0].toUpperCase() + k.slice(1)].value.set(suit[k]);
      u.uPattern.value = suit.pattern; u.uGlow.value = suit.glow || 0;
      u.uVisorOn.value = suit.visor ? 1 : 0; if (suit.visor) u.uVisor.value.set(suit.visor); u.uVisorGlow.value = suit.visorGlow || 0;
    }
    if (this.pieces) {
      const show = (o, on) => { if (!o) return; o.visible = on; o.traverse((c) => { if (c.userData.twin) c.userData.twin.visible = on; }); if (o.userData.twin) o.userData.twin.visible = on; };
      for (const [k, o] of Object.entries(this.pieces)) if (k.startsWith('Acc_')) show(o, k === suit.hat);
      show(this.pieces.Kit_Goggles, !!suit.goggles);
      show(this.pieces.Kit_Scarf, !!suit.scarf);
    }
    if (this.mats) {
      if (this.mats.accMain && suit.hatMain) this.mats.accMain.color.set(suit.hatMain);
      if (this.mats.accDark && suit.hatDark) this.mats.accDark.color.set(suit.hatDark);
      if (this.mats.scarf && suit.scarf) this.mats.scarf.color.set(suit.scarf);
      if (this.mats.bag) this.mats.bag.color.set(suit.bag || '#e3d3ae');
    }
    this.suitRope = suit.rope;
    this.ropeColor.set(this.ink || suit.rope); this.ropeCore.copy(this.ropeColor);
    this._wear(Object.keys(SUITS).find((k) => SUITS[k] === suit));
  }

  /**
   * A suit can be a whole character: its own body, clothes and head, modelled elsewhere and fitted to this skeleton
   * (tools/character/fit_character.py), in assets/models/suits/<file>.  When the suit being worn has one, it is
   * loaded, bound to the hero's bones and shown in place of the stock figure and its kit; when it has none, the
   * stock figure wears the suit as paint, as before.  The skeleton and every clip are shared, so nothing else changes.
   */
  _wear(id) {
    const entry = id && this.suitModels ? this.suitModels[id] : null;
    this._wearing = id;
    if (!this.model) return;
    if (!entry) return this._showBody(null);
    const file = typeof entry === 'string' ? entry : entry.file;
    (this.suitCache[id] ||= new GLTFLoader().loadAsync('assets/models/suits/' + file).then((gltf) => {
      const meshes = [];
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (!o.isSkinnedMesh) return;
        const bones = o.skeleton.bones.map((b) => this.bones[b.name]);
        if (bones.some((b) => !b)) throw new Error('suit ' + id + ' has bones the hero does not');
        const src = Array.isArray(o.material) ? o.material[0] : o.material;
        const mat = toonMaterial({ color: 0xffffff, map: (src && src.map) || null });
        if (!mat.map && src && src.color) mat.color.copy(src.color);
        for (const twin of [false, true]) {
          const m = new THREE.SkinnedMesh(o.geometry, twin ? this.outline : mat);
          m.bind(new THREE.Skeleton(bones, o.skeleton.boneInverses), o.bindMatrix);
          m.frustumCulled = false; m.visible = false; m.userData.outline = twin;
          this.model.add(m); meshes.push(m);
        }
      });
      return meshes;
    })).then((meshes) => { if (this._wearing === id) this._showBody(meshes, entry); }, (err) => { console.warn(err); if (this._wearing === id) this._showBody(null); });
  }

  /** Shows one body: a suit's own meshes, or (null) the stock figure with its kit. */
  _showBody(meshes, entry = null) {
    for (const list of Object.values(this.suitShown ? { now: this.suitShown } : {})) for (const m of list) m.visible = false;
    this.suitShown = meshes;
    if (meshes) for (const m of meshes) m.visible = true;
    const stock = !meshes, s = this.baseScale;
    // the stock figure is narrowed to look less like a mannequin; a modelled character keeps its own proportions
    if (stock) this.model.scale.set(s * SLIM.width, s * SLIM.height, s * SLIM.depth); else this.model.scale.setScalar(s);
    this.model.traverse((o) => {
      if (!(o.isMesh || o.isSkinnedMesh) || o.userData.outline || (meshes && meshes.includes(o))) return;
      const kit = /^(Kit_|Acc_)/.test(o.name) || /^(Kit_|Acc_)/.test(o.parent.name), body = /^Mannequin/.test(o.name) || /^Mannequin/.test(o.parent.name);
      if (!kit && !body) return;
      const set = (on) => { o.visible = on; if (o.userData.twin) o.userData.twin.visible = on; };      // a piece and its ink outline go together
      if (stock) { if (body) set(true); return; }                         // the kit's own visibility is the suit's business (below)
      if (!(entry && entry.scarf && /Kit_Scarf/.test(o.name + o.parent.name))) set(false);
    });
    if (stock && this.suit) {
      // put the kit back the way this suit wears it
      const show = (o, on) => { if (!o) return; o.visible = on; o.traverse((c) => { c.visible = on; if (c.userData.twin) c.userData.twin.visible = on; }); };
      this.model.traverse((o) => { if (/^Kit_(Bag|Strap)$/.test(o.name)) show(o, true); });
      for (const [k, o] of Object.entries(this.pieces || {})) show(o, k.startsWith('Acc_') ? k === this.suit.hat : k === 'Kit_Goggles' ? !!this.suit.goggles : !!this.suit.scarf);
    }
  }

  /** A found line ink recolours the tether, whatever suit is worn; null goes back to the suit's own. */
  setInk(color) {
    this.ink = color || null;
    this.ropeColor.set(this.ink || this.suitRope || '#f6ead0'); this.ropeCore.copy(this.ropeColor);
  }

  has(name) { return !!this.actions[name]; }

  /**
   * Touches added on top of the clips, in world space, after the body has been placed:
   *  - standing or walking, the head turns to whatever nearby is worth a look (`gaze`, set by the open city:
   *    a parcel on a roof, someone waving, a job marker), so the hero points things out without a word;
   *  - running along a wall, the arm on the wall's side reaches out and trails a hand on it (the sprint clip is
   *    otherwise used as it is).
   */
  _pose(dt, p) {
    const B = (this._bones ||= (() => { const o = {}; this.root.traverse((q) => { if (q.isBone) o[q.name] = q; }); return o; })());
    // The mixer only rewrites a bone when its animated value changes, so a held pose would let an added turn pile up
    // frame after frame.  Each touched bone remembers the clip's own rotation and starts from it every time.
    const begin = (bone) => {
      const st = (bone.userData.pose ||= { base: new THREE.Quaternion(), mine: new THREE.Quaternion(), on: false });
      if (st.on && bone.quaternion.equals(st.mine)) bone.quaternion.copy(st.base); else st.base.copy(bone.quaternion);
      st.on = false;
    };
    const turn = (bone, qWorld) => {
      // a world-space rotation applied to a bone: into its parent's frame and back
      bone.parent.getWorldQuaternion(_pq); _pl.copy(_pq).invert().multiply(qWorld).multiply(_pq);
      bone.quaternion.premultiply(_pl);
      bone.userData.pose.mine.copy(bone.quaternion); bone.userData.pose.on = true;
    };
    const touched = [B.neck_01, B.Head, B.upperarm_l, B.lowerarm_l, B.upperarm_r, B.lowerarm_r, B.thigh_l, B.thigh_r].filter(Boolean);
    for (const b of touched) begin(b);
    // the head
    let yaw = 0, pitch = 0;
    const g = this.gaze, calm = (p.mode === 'ground' && p.speed < 7) && !this.perch;
    if (g && calm && B.Head && this._fwd) {
      B.Head.getWorldPosition(_pa);
      const dx = g.x - _pa.x, dy = g.y - _pa.y, dz = g.z - _pa.z, d = Math.hypot(dx, dz);
      if (d > 1.5 && d < 90) {
        // the turn from straight ahead to the target, about the vertical (positive is to the left)
        const cross = this._fwd.z * dx - this._fwd.x * dz, dot = this._fwd.x * dx + this._fwd.z * dz, rel = Math.atan2(cross, dot);
        if (Math.abs(rel) < 2.3) { yaw = clamp(rel, -1.15, 1.15); pitch = clamp(Math.atan2(dy, d), -0.5, 0.7); }      // behind: do not crane round
      }
    }
    const k = 1 - Math.exp(-5 * dt);
    this.lookYaw = (this.lookYaw || 0) + (yaw - (this.lookYaw || 0)) * k; this.lookPitch = (this.lookPitch || 0) + (pitch - (this.lookPitch || 0)) * k;
    if (B.Head && (Math.abs(this.lookYaw) > 0.01 || Math.abs(this.lookPitch) > 0.01)) {
      // the neck takes a third of the turn, the head the rest; looking up tips the head back about the hero's right
      _pb.set(-this._fwd.z, 0, this._fwd.x);
      for (const [bone, share] of [[B.neck_01, 0.35], [B.Head, 0.65]]) {
        if (!bone) continue;
        _qa.setFromAxisAngle(UP, this.lookYaw * share); _qb.setFromAxisAngle(_pb, this.lookPitch * share);
        turn(bone, _qa.multiply(_qb));
      }
    }
    // standing still, the stock idle plants the feet wide and holds the arms out like a wrestler: both are brought in
    const idle = this.currentName === 'Idle_Loop' && p.mode === 'ground' ? 1 : 0;
    this.easeIn = (this.easeIn || 0) + (idle - (this.easeIn || 0)) * (1 - Math.exp(-6 * dt));
    if (this.easeIn > 0.02 && this._fwd) {
      _pb.set(-this._fwd.z, 0, this._fwd.x);                                           // the hero's right
      for (const [name, next, amount] of [['upperarm_l', 'lowerarm_l', 0.13], ['upperarm_r', 'lowerarm_r', 0.13], ['thigh_l', 'calf_l', 0.085], ['thigh_r', 'calf_r', 0.085]]) {
        const bone = B[name], child = B[next]; if (!bone || !child) continue;
        if (!bone.userData.pose) begin(bone);
        bone.getWorldPosition(_pa); child.getWorldPosition(_pc); _pc.sub(_pa);
        // turn about the line of travel, whichever way carries the limb toward the body's centre line
        const out = _pc.dot(_pb), swing = _pd.crossVectors(this._fwd, _pc).dot(_pb);
        _qa.setFromAxisAngle(this._fwd, -Math.sign(out * swing || 1) * amount * this.easeIn);
        turn(bone, _qa);
      }
    }
    // the trailing hand
    const want = p.mode === 'wall' && p.wallKind === 'side' ? 1 : 0;
    this.reach = (this.reach || 0) + (want - (this.reach || 0)) * (1 - Math.exp(-10 * dt));
    if (this.reach > 0.02 && B.upperarm_l && B.upperarm_r) {
      B.upperarm_l.getWorldPosition(_pa); B.upperarm_r.getWorldPosition(_pb);
      // whichever shoulder is nearer the wall (the wall lies against its normal)
      const side = (_pb.x - _pa.x) * -p.wallN.x + (_pb.z - _pa.z) * -p.wallN.z > 0 ? 'r' : 'l';
      const up = B['upperarm_' + side], lo = B['lowerarm_' + side], hand = B['hand_' + side];
      // out to the wall, a little up and a little behind
      _pd.set(-p.wallN.x, 0.3, -p.wallN.z); if (this._fwd) _pd.addScaledVector(this._fwd, -0.35); _pd.normalize();
      for (const [bone, next] of [[up, lo], [lo, hand]]) {
        if (!bone || !next) continue;
        bone.updateWorldMatrix(true, true);
        bone.getWorldPosition(_pa); next.getWorldPosition(_pc);
        _pc.sub(_pa).normalize();
        _qa.setFromUnitVectors(_pc, _pd); _qb.identity().slerp(_qa, this.reach);
        turn(bone, _qb);
      }
    }
  }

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
    p.on('attach', () => { this.flipT = 0; });          // a new line ends the release somersault
    p.on('jump', (kind) => this.once(kind === 'double' && this.has('DoubleJump') ? 'DoubleJump' : 'Jump_Start', 0.22));
    p.on('strikeStart', () => this.once('Melee_Hook', 0.5, 0.05));
    p.on('strikeHit', () => this.once('Punch_Cross', 0.3, 0.04));
    p.on('hurt', () => this.once('Hit_Chest', 0.4, 0.05));
    p.on('vault', () => this.once('NinjaJump_Start', 0.35, 0.08));
    p.on('attach', () => {
      this.oneShot = 0;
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

  /** Verlet scarf: the joints of the modelled tail, pinned at the knot and left behind by the air; the bones are then aimed along it. */
  _scarf(dt) {
    const C = this.chain;
    if (!C || dt <= 0) return;
    const p = this.player, P = this.scarfP, Q = this.scarfQ, N = C.length, R = this.chainRest;
    // start from the rest pose so the knot follows the animated neck
    for (let i = 0; i < N - 1; i++) C[i].quaternion.copy(R[i]);
    C[0].updateMatrixWorld(true);
    const a = C[0].getWorldPosition(_v);
    if (!this.scarfInit || P[0].distanceToSquared(a) > 36) {
      for (let i = 0; i < N; i++) { C[i].getWorldPosition(P[i]); Q[i].copy(P[i]); }
      for (let i = 0; i < N - 1; i++) this.scarfL[i] = P[i].distanceTo(P[i + 1]);
      this.scarfInit = true;
    }
    const h = Math.min(dt, 1 / 30), sp = p.vel.length(), t = performance.now() / 1000;
    const yaw = Math.atan2(-this._fwd.x, -this._fwd.z), bx = Math.sin(yaw), bz = Math.cos(yaw);
    const flutter = Math.min(1, sp / 25) * (0.028 + 0.008 * (this.flowTier - 1));
    P[0].copy(a); Q[0].copy(a);
    for (let i = 1; i < N; i++) {
      const v = _v2.copy(P[i]).sub(Q[i]).multiplyScalar(Math.pow(0.9, h * 60));
      Q[i].copy(P[i]);
      // gravity, plus a gentle pull back toward the spine so at rest the tail hangs straight down the back
      P[i].add(v); P[i].y -= 18 * h * h;
      const side = (P[i].x - a.x) * Math.cos(yaw) - (P[i].z - a.z) * Math.sin(yaw);
      const pull = 1 - Math.pow(0.92, h * 60);
      P[i].x -= Math.cos(yaw) * side * pull; P[i].z += Math.sin(yaw) * side * pull;
      const f = Math.sin(t * (9 + sp * 0.25) - i * 0.9) * flutter * i / N;       // a travelling wave, stronger with speed and Flow
      P[i].x += Math.cos(yaw) * f; P[i].z -= Math.sin(yaw) * f; P[i].y += f * 0.4;
    }
    for (const c of this.scarfBody) { c.bone.getWorldPosition(c.c); c.c.x += bx * c.back; c.c.z += bz * c.back; }
    for (let it = 0; it < 4; it++) for (let i = 1; i < N; i++) {
      const d = _v2.copy(P[i]).sub(P[i - 1]), l = d.length() || 1e-4;
      P[i].copy(P[i - 1]).addScaledVector(d, this.scarfL[i - 1] / l);
      // the body: push the joint out of the torso spheres (toward the back if it is right at a centre)
      for (const c of this.scarfBody) {
        const ox = P[i].x - c.c.x, oy = P[i].y - c.c.y, oz = P[i].z - c.c.z, ol = Math.hypot(ox, oy, oz);
        if (ol >= c.r) continue;
        if (ol < 1e-4) { P[i].x = c.c.x + bx * c.r; P[i].z = c.c.z + bz * c.r; continue; }
        const k = c.r / ol; P[i].set(c.c.x + ox * k, c.c.y + oy * k, c.c.z + oz * k);
      }
    }
    // aim each bone at the next joint, keeping the twist it was modelled with
    const qp = (this._qp ||= new THREE.Quaternion()), qs = (this._qs ||= new THREE.Quaternion()), rd = (this._rd ||= new THREE.Vector3()), dir = (this._dir ||= new THREE.Vector3());
    for (let i = 0; i < N - 1; i++) {
      const b = C[i];
      b.parent.getWorldQuaternion(qp).invert();
      dir.copy(P[i + 1]).sub(b.getWorldPosition(_v)).normalize().applyQuaternion(qp);
      rd.copy(this.chainAxis[i]).applyQuaternion(R[i]);
      qs.setFromUnitVectors(rd, dir);
      b.quaternion.copy(qs).multiply(R[i]);
      b.updateMatrixWorld(true);
    }
  }

  /** Signed angle of the hero around the swing pivot: negative behind it, 0 at the bottom, positive on the upswing. */
  _arcAngle() {
    const p = this.player, dx = p.pos.x - p.pivot.x, dy = p.pos.y - p.pivot.y, dz = p.pos.z - p.pivot.z;
    return Math.atan2(dx * p.fx + dz * p.fz, -dy);
  }

  update(dt) {
    if (this.outfit) this.outfit.uTimeO.value += dt;            // Ember's flames flicker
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
          else if (hs < (this.currentName === 'Idle_Loop' ? 1.5 : 0.9)) this.play('Idle_Loop', 0.25);          // a little hysteresis so clips do not flicker at the boundaries
          else if (hs < (this.currentName === 'Sprint_Loop' ? 6.4 : 7.6)) this.play('Jog_Fwd_Loop', 0.15, clamp(hs / 4.5, 0.6, 1.6));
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
    if (p.hurtT > 0 && p.hp > 0) this.root.visible = Math.floor(p.hurtT * 18) % 2 === 0 || p.hurtT < 0.1;     // blink only when actually hurt

    // --- tether
    this.root.updateMatrixWorld(true);
    this._pose(dt, p);
    const gripBone = this.grip === 'L' && this.handL && p.mode === 'swing' ? this.handL : this.hand;
    if (gripBone) gripBone.getWorldPosition(this.handPos); else this.handPos.copy(p.pos).y += 0.6;
    let show = false;
    if (p.mode === 'swing') { this.ropeTo.copy(p.anchor); show = true; }
    else if (p.mode === 'zip') { this.ropeTo.copy(p.zipTarget); show = true; }
    else if (p.mode === 'strike' && p.strike) { this.ropeTo.copy(p.strike.pos); show = true; }
    if (show) { this.ropeFade = 1; this.ropeShow = Math.min(1, this.ropeShow + dt * 14); }
    else { this.ropeFade -= dt * 7; }
    if (this.ropeFade > 0) {
      this.rope.visible = true;
      this._drawRope(dt, show);
    } else { this.rope.visible = false; this.ropeShow = 0; }
    this._scarf(dt);

    // --- blob shadow on whatever is below
    const city = this.world.city;
    const gy = city.raycast(p.pos.x, p.pos.y, p.pos.z, 0, -1, 0, 400, _hit, true) ? _hit.y : 0;
    const hgt = p.pos.y - p.radius - gy;
    this.shadow.visible = hgt < 120;
    this.shadow.position.set(p.pos.x, gy + 0.06, p.pos.z);
    const ss = 0.6 + Math.min(hgt, 60) * 0.035;
    this.shadow.scale.setScalar(ss);
    this.shadow.material.opacity = 0.42 * clamp(1 - hgt / 120, 0, 1);
    // landing marker: while diving, a ring on the surface directly below shows exactly where you will come down
    this.mark.visible = p.diving && hgt > 1.5;
    if (this.mark.visible) {
      this.markT += dt;
      this.mark.position.set(p.pos.x, gy + 0.09, p.pos.z);
      this.mark.scale.setScalar(1.5 + Math.min(hgt, 80) * 0.03 + Math.sin(this.markT * 10) * 0.12);
      this.mark.rotation.y = this.markT * 1.5;
    }
  }
}
