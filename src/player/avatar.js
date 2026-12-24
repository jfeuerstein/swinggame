// Visual side of the hero: the crew member being played, animation blending driven by the movement mode, the
// tether line, a blob shadow and the crew member's rope colour.
//
// assets/models/hero.glb holds the clips alone, on the Quaternius Universal Animation Library rig (CC0).  The
// swinging clips (Swing_R/L, Air_Fall_Loop, Dive_Loop, Swing_Release_Flip, Zip_Loop, Point_Launch,
// Perch_Idle_Loop) are authored for this game in Blender: see tools/blender/make_swing_anims.py.
// Each crew member is a model of their own in assets/models/crew/<id>.glb, generated with Tripo and fitted to the
// same rig by tools/blender/fit_tripo_crew.py: the same bones, turned the same way, with the joints moved to where
// that body's joints are.  A clip turns bones (and moves only the root and the pelvis), so it plays on anyone.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from '../../vendor/meshopt/meshopt_decoder.module.js';
import { damp, clamp, angDiff } from '../core/util.js';
import { HERO_LAYER } from '../world/shadows.js';
import { screenLight } from '../world/adverts.js';
import { trickCurve } from './player.js';
import { toonMaterial, addOutline, keepColour, INK } from '../core/toon.js';
import { LINE_BY_ID, BANDS } from '../game/keepsakes.js';
import { CREW, CREW_START } from './crew.js';
import { lookFor } from '../world/buildinglook.js';
import { applyCrewLook } from './crewlook.js';
import { BodyMotion, logQ, turnWorld } from './motion.js';

const crewUrl = (id) => `assets/models/crew/${id}.glb`;
const HERO_SCALE = 0.91; // the crew are fitted with the pelvis 0.917 m up; this makes the hero ~1.58 m, a touch under the
// pedestrians, so a building, a lamp post or a cab reads big around them
// clips that play once and hold their last frame
const ONCE = ['Jump_Start', 'Jump_Land', 'Roll', 'ClimbUp_1m', 'Hit_Chest', 'Hit_Knockback', 'NinjaJump_Start', 'Swing_Release_Flip', 'Point_Launch'];

/** Camera-facing ribbon material: vS runs across the ribbon (-1..1), vT along it (0..1). */
function ribbonMaterial(body, extra = {}, decl = '') {
  return keepColour(
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uCore: { value: new THREE.Color(INK.paper) },
        uInk: { value: new THREE.Color(INK.ink) },
        uHot: { value: new THREE.Color(INK.gold) },
        uPulse: { value: -1 },
        // the line's own pattern (src/game/keepsakes.js LINES): which, its other colour, metres of line, seconds, and how
        // far into the release window it is (gold over everything)
        uPat: { value: 0 },
        uAlt: { value: new THREE.Color(INK.paper) },
        uLen: { value: 1 },
        uT: { value: 0 },
        uSweet: { value: 0 },
        uGold: { value: new THREE.Color(INK.gold) },
        ...extra,
      },
      vertexShader: `attribute float aSide; attribute float aT; varying float vS; varying float vT; void main(){ vS = aSide; vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${decl} uniform vec3 uCore, uInk, uHot, uAlt, uGold; uniform float uPulse, uPat, uLen, uT, uSweet; varying float vS; varying float vT; void main(){ ${body} gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`,
    }),
  );
}

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(),
  _v2 = new THREE.Vector3(),
  _q = new THREE.Quaternion(),
  _q2 = new THREE.Quaternion(),
  _m = new THREE.Matrix4();
const _qs = new THREE.Quaternion(),
  _qI = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _w = new THREE.Vector3();
const COM = new THREE.Vector3(0, 0.4, 0); // where the centre of mass sits in a standing pose, above the player's centre
// The centre of mass, measured off the bones every frame: a tucked flip turns about the ball the body has made, a
// layout about its middle.  The weights are roughly how a body's mass is shared out.
const COM_BONES = [
  ['pelvis', 0.3],
  ['spine_02', 0.25],
  ['Head', 0.08],
  ['thigh_l', 0.1],
  ['thigh_r', 0.1],
  ['calf_l', 0.06],
  ['calf_r', 0.06],
  ['upperarm_l', 0.025],
  ['upperarm_r', 0.025],
];
// A trick is driven by how far through it is (spin.k), not by the clock: tight through the wind-up and the first of
// the whip, then opening into the hit shape while the body is still turning (the whip carries most of the turn
// early: the shape starts to open about a third of the way round, is half open at three quarters and open as the
// turn comes round), so the slowing turn reads as the body opening out, as a diver's does.
const openness = (k) => {
  const x = clamp((k - 0.26) / 0.3, 0, 1);
  return x * x * x * (x * (6 * x - 15) + 10);
};
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// the wind-up (the chest turns against the trick, the hips a little with it) and the whip's overlap (the chest
// leads, the legs trail), as a fraction of their full amount at k
const windUp = (k) => (k < 0.1 ? ease(k / 0.1) : 1 - ease((k - 0.1) / 0.12));
const lead = (k) => (k < 0.1 ? 0 : k < 0.24 ? ease((k - 0.1) / 0.14) : 1 - ease((k - 0.24) / 0.26));
const WIND_A = 0.35,
  LEAD_A = 0.32; // radians, at the chest
const CHEST = [
  ['spine_01', 0.25],
  ['spine_02', 0.3],
  ['spine_03', 0.3],
  ['neck_01', 0.15],
];
// A corkscrew turns about an axis tilted off the body's own (about 18 degrees), so it wobbles like a real cork rather
// than spinning true like a drill; a flat spin is a touch off-axis too.  A whole turn about any axis is no turn, so
// the body still lands each turn square.
const AXES = {
  roll: new THREE.Vector3(0, Math.sin(0.31), Math.cos(0.31)),
  yaw: new THREE.Vector3(0, Math.cos(0.14), Math.sin(0.14)),
  pitch: new THREE.Vector3(1, 0, 0),
};
const _pq = new THREE.Quaternion(),
  _wq = new THREE.Quaternion(),
  _dq = new THREE.Quaternion(),
  _v3 = new THREE.Vector3(),
  _A = new THREE.Vector3(),
  _B = new THREE.Vector3(),
  _C = new THREE.Vector3(),
  _T = new THREE.Vector3(),
  _J = new THREE.Vector3(),
  _h = new THREE.Vector3();
const _hit = {},
  _hit2 = {};
// where the look behind the courier goes: the chest, and a little to every side (metres across the view)
const LOOKS = [
    [0, 0.2],
    [1.6, 0.4],
    [-1.6, 0.4],
    [0.5, 1.9],
    [-0.5, -1.6],
  ],
  lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

export class Avatar {
  constructor(scene, player, world) {
    this.scene = scene;
    this.player = player;
    this.world = world;
    this.root = new THREE.Group();
    this.root.name = 'hero';
    this.tilt = new THREE.Group();
    this.root.add(this.tilt);
    scene.add(this.root);
    this.actions = {};
    this.current = null;
    this.mixer = null;
    this.hand = null;
    this.handL = null;
    this.oneShot = 0;
    this.handPos = new THREE.Vector3();
    this.suit = CREW[CREW_START];
    this.suitId = CREW_START;

    // tether line: a camera-facing ribbon, so it can hang slack, snap taut and ring like a plucked string
    this.ropeN = 16;
    const rg = new THREE.BufferGeometry();
    this.ropePos = new Float32Array(this.ropeN * 2 * 3);
    rg.setAttribute('position', new THREE.BufferAttribute(this.ropePos, 3));
    const ri = [],
      rs = [],
      rt = [];
    for (let i = 0; i < this.ropeN - 1; i++) {
      const a = i * 2;
      ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    for (let i = 0; i < this.ropeN; i++) {
      rs.push(1, -1);
      rt.push(i / (this.ropeN - 1), i / (this.ropeN - 1));
    }
    rg.setIndex(ri);
    rg.setAttribute('aSide', new THREE.Float32BufferAttribute(rs, 1));
    rg.setAttribute('aT', new THREE.Float32BufferAttribute(rt, 1));
    // an inked line: paper (gold in the release window) between two ink edges, with a bright pulse that runs
    // down from the anchor when the line takes the weight
    this.ropeMat = ribbonMaterial(
      `float pulse = (1.0 - smoothstep(0.0, .09, abs(vT - uPulse))) * step(0.0, uPulse);
      vec3 body = uCore; float m = vT * uLen, px = max(fwidth(m), 1e-4); // m: metres along the line
      if (uPat > .5) {
        // a pattern finer than the pixels it is drawn with opens out by doubling, so it never shimmers
        float k = exp2(ceil(log2(max(1., px * 3.)))), q = m / k;
        if (uPat < 1.5) body = mix(uCore, uAlt, step(.5, fract(q * .62 + vS * .3)));
        else if (uPat < 2.5) body = mix(uCore, uAlt, step(length(vec2((fract(q * .8) - .5) * 1.7, vS * .9)), .4));
        else if (uPat < 3.5) { float b = floor(mod(q * .7, 6.)); body = b < 1. ? uBand[0] : b < 2. ? uBand[1] : b < 3. ? uBand[2] : b < 4. ? uBand[3] : b < 5. ? uBand[4] : uBand[5]; }
        else if (uPat < 4.5) { float r = fract(m * .09 - uT * 1.1); body = mix(uCore, uAlt, smoothstep(.55, .95, r) * step(r, .97)); }
        else if (uPat < 5.5) body = mix(uCore, uAlt, step(abs(vS), .17));
        else { float h = m * .14 + uT * .35 + vS * .25; body = mix(mix(uCore, uAlt, .5 + .5 * sin(h * 6.283)), vec3(.85, 1., .6), .35 + .35 * sin(h * 11. + 2.)); }
      }
      body = mix(body, uGold, uSweet);
      vec3 c = abs(vS) > (uPat > .5 ? .68 : .52) ? uInk : mix(body, uHot, pulse);`,
      { uBand: { value: BANDS.map((c) => new THREE.Color(c)) } },
      'uniform vec3 uBand[6];',
    );
    this.ropeCore = this.ropeMat.uniforms.uCore.value;
    this.rope = new THREE.Mesh(rg, this.ropeMat);
    this.rope.visible = false;
    this.rope.frustumCulled = false;
    scene.add(this.rope);
    this.ropeColor = new THREE.Color(0xf6ead0);
    this.pulse = -1;
    this.flowTier = 1;
    this.ring = 0;
    this.ringT = 0;
    this.squash = 0;
    this.stretchY = 1;
    this.camera = null;
    this.ropeTo = new THREE.Vector3();
    this.ropeShow = 0;
    this.ropeFade = 0;
    // blob shadow
    const under = (geo) => {
      const m = new THREE.Mesh(
        geo.rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: 0x161c36,
          // blended, but drawn with the solid things and before the body, so the body's outline and shoes stay clear of it
          blending: THREE.CustomBlending,
          opacity: 0.4,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -6,
          polygonOffsetUnits: -6,
        }),
      );
      m.renderOrder = 5;
      scene.add(m);
      return m;
    };
    this.shadow = under(new THREE.CircleGeometry(1, 20)); // the dark under the feet
    this.below = under(new THREE.RingGeometry(0.86, 1, 40)); // and, in the air, a thin ring on whatever is straight below
    const mg = new THREE.RingGeometry(0.78, 1, 4, 1).rotateX(-Math.PI / 2); // a diamond, like the waypoint marker
    this.mark = new THREE.Mesh(
      mg,
      keepColour(
        new THREE.MeshBasicMaterial({
          color: INK.gold,
          fog: false,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -8,
          polygonOffsetUnits: -8,
        }),
      ),
    );
    this.mark.renderOrder = 6;
    this.mark.visible = false;
    this.markT = 0;
    scene.add(this.mark);
    this.lean = 0;
    this.pitch = 0;
    this.yaw = 0;
    this.grip = 'R';
    this.swingA0 = -0.6;
    this.swingPhase = 0;
    this.flipT = 0;
    this.flipDur = 0.55;
    this.stillT = 0;
    this.perch = false;
    this.liftOff = 0;
    this.liftRate = 12;
    this.spinAng = 0;
    this.onTwos = false;
    this.poseAcc = 0;
    this.poseFresh = false; // posing on twos, an option (see update)
    this.freeze = 0; // a held pose: the accent on a hit, a catch, a landing
    this.ghostT = 0;
    this.ghostEvery = 0;
    this.ghostN = 0;
    this.ghostsOn = true;
    this.ghostGap = 0.065;
    this.ghostLife = 0.3; // after-images (see _ghost)
    this.quat = new THREE.Quaternion();
    this.angV = new THREE.Vector3();
    this.spinQ = new THREE.Quaternion();
    this.spinRes = new THREE.Quaternion();
    this.spinId = 0;
    this.resRate = 16;
    this.trickPhase = null;
    this.trickHold = 0;
    this.hitPose = null;
    this.whip = 0;
    this.com = COM.clone(); // the centre of mass the tricks turn about (measured from the bones, see _measureCom)
    // procedural motion on top of the clips (see _layers and src/player/motion.js)
    this.partner = null; // a trick's open shape, weighted against its tight one by how far through the trick it is
    this.lookDir = new THREE.Vector3(0, 0, -1);
    this.lookW = 0;
    this.legA = 0; // the legs' lag behind the body on the line (radians), an underdamped spring
    this.legV = 0;
    this.arcPrev = null;
    this.posed = false;
    this.layDt = 0;
    this.spinW = new THREE.Vector3(); // the body's angular velocity (world, rad/s)
    this.dW = new THREE.Vector3(); // ...and the change in it, and in the velocity, since the layers last ran
    this.dV = new THREE.Vector3();
    this.rootPrev = null;
    this.velPrev = new THREE.Vector3();
    this.accAvg = new THREE.Vector3(); // the steady part of the acceleration (gravity, a long swing's pull)
    this.posPrev = new THREE.Vector3();
    this.loose = 0;
    this.legsLag = 0;
    this.trickId = 0;
    this.ropeW = 0;
    this.reachW = 0;
    this.landW = 0;
    this.dropY = 0;
    this.dropV = 0; // the hips sinking into a landing (metres), an underdamped spring
    this.hgt = 99; // height of the feet above whatever is below, last frame
  }

  async load(url = 'assets/models/hero.glb') {
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const moves = await this.loader.loadAsync(url);
    // a clip may only turn bones, and move the root and the pelvis: every other bone keeps the joint of the body it is on
    this.clips = moves.animations.map(
      (c) =>
        new THREE.AnimationClip(
          c.name,
          c.duration,
          c.tracks.filter((t) => {
            const i = t.name.lastIndexOf('.'),
              node = t.name.slice(0, i),
              prop = t.name.slice(i + 1);
            return prop === 'quaternion' || (prop === 'position' && (node === 'root' || node === 'pelvis'));
          }),
        ),
    );
    this.rigs = {}; // id -> promise of a loaded body
    this.live = new Map(); // the loaded bodies, least recently worn first
    // the line round the courier: the only heavy one in the picture.  Dark by day, pale at night so the figure stands out
    // of the dark city, or a rival's ink at any hour (src/game/inks.js)
    this.outlineInk = INK.ink;
    this.ink ??= null;
    this.world.env.onChange(() => this.inkOutline());
    await this._wear(this.suitId || CREW_START);
    this.play('Idle_Loop', 0);
    this._bindEvents();
  }

  setInk(hex) {
    if (hex === this.ink) return;
    this.ink = hex;
    this.inkOutline();
  }
  /** Picks the outline's colour for the hour (called when the hour or the ink changes). */
  inkOutline() {
    const t = this.world.env.preset;
    this.outlineInk = this.ink || (t && (t.night > 0.6 || (this.dim && this.lowSun)) ? INK.paper : INK.ink);
    // the body being worn changes at once (a promise's callback would land a frame late, and out of step with the
    // hour if the clock moves twice in one frame); bodies still loading take the ink they are made with
    if (this.rig) this.rig.outline.uniforms.uColor.value.set(this.outlineInk);
    for (const r of Object.values(this.rigs)) r.then?.((rig) => rig.outline.uniforms.uColor.value.set(this.outlineInk));
  }

  /** The sun is so low that a wall in shade is nearly as dark as a dark line: the outline is then picked by what is behind. */
  get lowSun() {
    const t = this.world.env.preset;
    return !!t && t.night <= 0.6 && lum(t.shade) < 0.16;
  }

  /**
   * With the sun low the city is half bright and half dark, so the line round the courier goes pale against shade and
   * dark against light.  Looks along the view, one ray at a time, at what stands behind them (sky, a sunlit wall or
   * roof, or one in shade), and goes by the middle one of the last five, with a margin so it never flickers.
   */
  _backdrop(dt) {
    if (this.ink || !this.camera) return;
    // (the hour's colours also shift as a district leans them, which no change of hour announces)
    if (this.low !== this.lowSun) {
      this.low = this.lowSun;
      this.seen = null;
      this.dim = false;
      this.inkOutline();
    }
    if (!this.low) return;
    this.lookT = (this.lookT || 0) - dt;
    if (this.lookT > 0) return;
    this.lookT = 0.05;
    const t = this.world.env.preset,
      city = this.world.city,
      cam = this.camera,
      s = this.world.env.uniforms.uSunDir.value,
      p = this.player,
      k = (this.lookI = ((this.lookI || 0) + 1) % 5);
    _v.set(LOOKS[k][0], LOOKS[k][1], 0).applyQuaternion(cam.quaternion).add(p.pos).sub(cam.position);
    const d = _v.length();
    _v.divideScalar(d || 1);
    let L = lum(t.low);
    if (city.raycast(p.pos.x + _v.x, p.pos.y + _v.y, p.pos.z + _v.z, _v.x, _v.y, _v.z, 900, _hit, true)) {
      const up = _hit.ny > 0.5,
        face = _hit.nx * s.x + _hit.ny * s.y + _hit.nz * s.z,
        lit = face > 0.04 && !city.raycast(_hit.x + _hit.nx * 0.4, _hit.y + 0.4 * _hit.ny, _hit.z + _hit.nz * 0.4, s.x, s.y, s.z, 700, _hit2, false),
        air = 1 - Math.exp(-_hit.t / 1300);
      // the same sum as the facades' own (src/world/cityrender.js grade): the wall's colour, partly the hour's ink
      const wall = _hit.prism ? lookFor(_hit.prism, this.world.zone).wallRGB : null,
        alb = wall ? lum({ r: (wall[0] / 255) ** 2.2, g: (wall[1] / 255) ** 2.2, b: (wall[2] / 255) ** 2.2 }) : 0,
        [ink, lv, mix] = !lit ? [t.shade, 0.58, 0.6] : face > 0.5 || up ? [t.lit, 1.06, 0.33] : [t.half, 0.8, 0.46];
      L = wall ? (alb * lv * (1 - mix) + lum(ink) * mix) * (up ? 1 : 0.8) : lum(t.street) * (lit ? 1.25 : 0.65); // (a wall is part dark window)
      if (wall && !up && this.world.screens) {
        const lit = screenLight(this.world.screens, _hit.x, _hit.y, _hit.z, this.world.env.uniforms.uTime.value);
        if (lit >= 0) L = lit;
      }
      L += (lum(t.haze) - L) * air;
    }
    const seen = (this.seen ||= []);
    seen[k] = L;
    const mid = [...seen].sort((a, b) => a - b)[seen.length >> 1],
      dim = mid < (this.dim ? 0.2 : 0.185); // (the two lines read equally well over a luminance of about .18)
    if (dim !== !!this.dim) {
      this.dim = dim;
      this.inkOutline();
    }
  }

  /** A crew body for someone other than the hero to wear (src/player/figure.js clones it): loaded once, then kept. */
  body(id) {
    return ((this.bodies ||= {})[id] ||= this.loader.loadAsync(crewUrl(id)).catch((e) => {
      delete this.bodies[id];
      throw e;
    }));
  }

  /** A crew member's model, ready to play: loaded once, then kept. */
  _rig(id) {
    return (this.rigs[id] ||= this.loader.loadAsync(crewUrl(id)).then(
      (gltf) => {
        const model = gltf.scene;
        model.scale.setScalar(HERO_SCALE);
        model.position.y = -this.player.radius; // the soles are at 0
        model.rotation.y = Math.PI; // glTF models face +Z; the game's forward is -Z
        const rig = { model, hand: null, handL: null, head: null, neck: null, actions: {}, bones: {}, ghosts: null };
        model.traverse((o) => {
          if (o.isMesh) {
            o.frustumCulled = false;
            const src = o.material;
            o.material = toonMaterial({ map: src.map || null, color: 0xffffff });
            applyCrewLook(o.material, this.world.env.uniforms);
            src.dispose();
          }
          if (o.isBone) {
            rig.bones[o.name] = o;
            if (o.name === 'hand_r') rig.hand = o;
            if (o.name === 'hand_l') rig.handL = o;
            if (o.name === 'Head') rig.head = o;
            if (o.name === 'neck_01') rig.neck = o;
          }
        });
        this._bag(model, rig);
        rig.outline = addOutline(model, this.outlineInk, 0.6);
        rig.outline.uniforms.uPush.value = 0.16; // the hood, pockets and cuffs are deep enough to show the hull through
        model.traverse((o) => {
          o.renderOrder = 7; // after their own shadow on the ground
          if (o.isMesh && !o.userData.outline) o.layers.enable(HERO_LAYER);
        });
        // which way the face points in the head bone's own frame (the rest pose looks straight ahead), for the look-at
        if (rig.head) {
          model.updateMatrixWorld(true);
          rig.face = new THREE.Vector3(0, 0, 1).applyQuaternion(model.quaternion).applyQuaternion(rig.head.getWorldQuaternion(_q).invert());
        }
        rig.motion = new BodyMotion(rig.bones);
        rig.mixer = new THREE.AnimationMixer(model);
        for (const clip of this.clips) rig.actions[clip.name] = rig.mixer.clipAction(clip);
        for (const n of ONCE) {
          const a = rig.actions[n];
          if (a) {
            a.setLoop(THREE.LoopOnce, 1);
            a.clampWhenFinished = true;
          }
        }
        return rig;
      },
      (e) => {
        delete this.rigs[id];
        throw e;
      },
    )); // a failed download can be tried again
  }

  /** Free a body that is not on screen (its geometry, texture, materials and clip bindings). */
  _drop(id, rig) {
    rig.mixer.stopAllAction();
    rig.mixer.uncacheRoot(rig.model);
    rig.model.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        if (!o.userData.outline) {
          o.material.map?.dispose();
          o.material.dispose();
        }
      }
    });
    rig.outline.dispose();
    for (const gh of rig.ghosts || []) {
      this.scene.remove(gh.g);
      for (const m of gh.mats) m.dispose();
    }
    delete this.rigs[id];
    this.live.delete(id);
  }

  /** Swap the body for another crew member's, carrying on with whatever clip was playing. */
  async _wear(id) {
    this.wanted = id;
    let rig;
    try {
      rig = await this._rig(id);
    } catch (e) {
      if (this.rig) {
        console.warn('crew model failed to load:', id, e);
        return;
      } // keep the body on screen
      if (id !== CREW_START) return this._wear(CREW_START);
      throw e;
    }
    if (this.wanted !== id || this.rig === rig) return;
    // keep the last few bodies ready for the crew menu; free the rest
    this.live.delete(id);
    this.live.set(id, rig);
    for (const [k, r] of this.live) if (this.live.size > 3 && k !== id) this._drop(k, r);
    const name = this.currentName,
      t = this.current ? this.current.time : 0,
      ts = this.current ? this.current.timeScale : 1;
    if (this.rig) {
      this.rig.mixer.stopAllAction();
      this.tilt.remove(this.rig.model);
      for (const gh of this.rig.ghosts || []) {
        gh.t = 0;
        gh.g.visible = false;
      }
    }
    this.rig = rig;
    this.model = rig.model;
    this.mixer = rig.mixer;
    this.actions = rig.actions;
    this.outline = rig.outline;
    this.hand = rig.hand;
    this.handL = rig.handL;
    this.head = rig.head;
    this.neck = rig.neck;
    this.tilt.add(rig.model);
    this.current = null;
    this.partner = null;
    rig.motion.reset();
    if (name && this.actions[name]) {
      this.play(name, 0, ts);
      this.current.time = t;
    }
  }

  /** Play as a crew member (an id from src/player/crew.js, or the entry itself).  Resolves once they are on screen. */
  setSuit(suit) {
    let id = typeof suit === 'string' ? suit : Object.keys(CREW).find((k) => CREW[k] === suit);
    if (!CREW[id]) id = CREW_START;
    this.suit = CREW[id];
    this.suitId = id;
    this.setLine(this.line);
    this.player.signature = this.suit.sig || null; // the fourth trick of a chain becomes theirs
    return this.clips ? this._wear(id) : Promise.resolve();
  }

  /** The line in use (src/game/keepsakes.js LINES), or the crew member's own for ''. */
  setLine(id) {
    this.line = id || '';
    const l = LINE_BY_ID[id],
      u = this.ropeMat.uniforms;
    this.ropeColor.set(l ? l.ink[0] : this.suit.rope);
    this.ropeCore.copy(this.ropeColor);
    u.uAlt.value.set(l ? l.ink[1] : this.suit.rope);
    u.uPat.value = l ? l.pat : 0;
    this.ropeWide = l ? 2.1 : 1;
  }

  has(name) {
    return !!this.actions[name];
  }

  /**
   * Changes clip.  The new clip takes over at once and alone; `fade` is how long the old pose is carried on and eased
   * into it (a dead blend, src/player/motion.js), so a change of clip keeps the body's motion going instead of
   * cross-fading two clips (which starts and stops abruptly, and pops when interrupted).
   */
  play(name, fade = 0.16, timeScale = 1) {
    const a = this.actions[name];
    if (!a) return;
    a.timeScale = timeScale;
    if (this.current === a) return;
    if (fade > 0 && this.rig) this.rig.motion.start(fade);
    else if (this.rig) this.rig.motion.T = 0;
    const adopt = a === this.partner; // a trick's open shape, already showing, becomes the clip
    if (this.current) this.current.stop();
    if (this.partner && !adopt) this.partner.stop();
    this.partner = null;
    if (!adopt) a.reset();
    a.enabled = true;
    a.setEffectiveWeight(1);
    a.play();
    this.current = a;
    this.currentName = name;
    this.poseFresh = true;
  }

  /** Shows a second clip with the current one, at weight `w` (0..1) against it: a trick's open shape. */
  _blendWith(name, w) {
    let b = name ? this.actions[name] : null;
    if (b === this.current) b = null;
    if (this.partner !== b) {
      if (this.partner) this.partner.stop();
      this.partner = b;
      if (b) {
        b.reset();
        b.enabled = true;
        b.play();
      }
    }
    if (!this.current) return;
    if (b) {
      b.setEffectiveWeight(w);
      this.current.setEffectiveWeight(1 - w);
    } else this.current.setEffectiveWeight(1);
  }

  once(name, dur, fade = 0.08, timeScale = 1) {
    if (!this.actions[name]) return;
    this.current = this.current === this.actions[name] ? null : this.current;
    this.play(name, fade, timeScale);
    this.oneShot = dur;
  }

  /** The courier's bag: worn high on the back, fitted to each body, dark with one pale band, so the back view has a shape. */
  _bag(model, rig) {
    const bone = rig.bones.spine_03;
    if (!bone) return;
    model.updateMatrixWorld(true);
    const inv = model.matrixWorld.clone().invert(),
      at = bone.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv),
      v = new THREE.Vector3();
    // how far the back of this body stands out behind the spine (models face +z)
    let back = 0;
    model.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      o.skeleton.update();
      const n = o.geometry.attributes.position.count;
      for (let i = 0; i < n; i += 3) {
        o.localToWorld(o.getVertexPosition(i, v)).applyMatrix4(inv);
        if (Math.abs(v.x - at.x) < 0.09 && Math.abs(v.y - at.y) < 0.12) back = Math.min(back, v.z - at.z);
      }
    });
    const slab = (w, h, d, r) => {
      const s = new THREE.Shape(),
        x = w / 2 - r,
        y = h / 2 - r;
      s.absarc(x, y, r, 0, Math.PI / 2)
        .absarc(-x, y, r, Math.PI / 2, Math.PI)
        .absarc(-x, -y, r, Math.PI, Math.PI * 1.5)
        .absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
      return new THREE.ExtrudeGeometry(s, {
        depth: d,
        bevelEnabled: true,
        bevelSize: 0.02,
        bevelThickness: 0.025,
        bevelSegments: 2,
        curveSegments: 5,
      }).translate(0, 0, -d);
    };
    const part = (geo, color, y, z) => {
      const m = toonMaterial({ color });
      applyCrewLook(m, this.world.env.uniforms);
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(at.x, at.y + y, at.z + back + z);
      model.add(mesh);
      mesh.updateMatrixWorld(true);
      bone.attach(mesh);
      mesh.frustumCulled = false;
    };
    part(slab(0.3, 0.36, 0.1, 0.06), '#2a3350', -0.05, 0.03);
    part(slab(0.31, 0.05, 0.11, 0.02), '#f1ead8', -0.09, 0.022);
    part(slab(0.26, 0.13, 0.03, 0.05), '#3b4668', 0.07, -0.085);
  }

  /** A pool of frozen copies of a body, for after-images.  They share the body's geometry and are drawn in one flat ink. */
  _ghostPool(rig) {
    if (rig.ghosts) return rig.ghosts;
    rig.ghosts = [];
    for (let i = 0; i < 4; i++) {
      const g = cloneSkinned(rig.model),
        bones = {},
        mats = [];
      const drop = [];
      g.traverse((o) => {
        if (o.userData.outline) {
          drop.push(o);
          return;
        }
        if (o.isMesh) {
          const m = keepColour(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }));
          o.material = m;
          mats.push(m);
          o.castShadow = o.receiveShadow = false;
          o.frustumCulled = false;
          o.renderOrder = 3;
        }
        if (o.isBone) bones[o.name] = o;
      });
      for (const o of drop) o.parent.remove(o);
      g.matrixAutoUpdate = false;
      g.visible = false;
      this.scene.add(g);
      rig.ghosts.push({ g, bones, mats, t: 0, life: 0.3 });
    }
    return rig.ghosts;
  }

  /** Leave an after-image of the body where it is now, in the crew member's colours, fading out. */
  _ghost() {
    const rig = this.rig;
    if (!rig || !this.ghostsOn) return;
    const pool = this._ghostPool(rig);
    const gh = pool.reduce((a, b) => (a.t <= b.t ? a : b));
    this.root.updateMatrixWorld(true);
    gh.g.matrix.copy(rig.model.matrixWorld);
    gh.g.matrixWorldNeedsUpdate = true;
    for (const n in gh.bones) {
      const src = rig.bones[n],
        dst = gh.bones[n];
      if (src) {
        dst.position.copy(src.position);
        dst.quaternion.copy(src.quaternion);
        dst.scale.copy(src.scale);
      }
    }
    const col = (this.ghostN++ % 2 ? this.suit.second : this.suit.hoodie) || INK.teal;
    for (const m of gh.mats) m.color.set(col);
    gh.life = this.ghostLife;
    gh.t = gh.life;
    gh.g.visible = true;
  }

  _updateGhosts(dt) {
    if (this.ghostT > 0) {
      this.ghostT -= dt;
      this.ghostEvery -= dt;
      if (this.ghostEvery <= 0) {
        this._ghost();
        this.ghostEvery = this.ghostGap;
      }
    }
    for (const gh of this.rig?.ghosts || []) {
      if (gh.t <= 0) continue;
      gh.t -= dt;
      if (gh.t <= 0) {
        gh.g.visible = false;
        continue;
      }
      const k = gh.t / gh.life;
      for (const m of gh.mats) m.opacity = 0.5 * k * k;
    }
  }

  _bindEvents() {
    const p = this.player;
    p.on('land', (impact) => {
      // a landing into a run or a slide carries straight on; only a drop onto the spot shows the landing pose
      const hs = Math.hypot(p.vel.x, p.vel.z);
      if (p.sliding) {
        this.oneShot = 0;
        return;
      }
      if (impact > 22) this.once('Roll', 0.55);
      else if (impact > 6 && hs < 4) this.once('Jump_Land', 0.25);
    });
    // the city's surfaces: a roll out of a landing, a stuck landing held for the photo, kicks and bounces
    p.on('roll', () => this.once('Roll', 0.5, 0.05, 1.15));
    p.on('stick', () => {
      this.once('Jump_Land', 0.75, 0.04, 0.6);
      this.freeze = Math.max(this.freeze, 0.12);
    });
    p.on('wallKick', () => this.once('Jump_Start', 0.24, 0.04, 1.3));
    p.on('railOff', (how) => {
      if (how !== 'drop') this.once('Jump_Start', 0.22, 0.05, 1.2);
    });
    p.on('perch', () => {
      this.perch = true;
    });
    p.on('jump', () => {
      this.perch = false;
    });
    p.on('bail', () => {
      if (p.mode === 'ground') this.once('Hit_Knockback', 0.55, 0.04);
      this.resRate = 34;
      this.trickHold = 0;
    }); // a stumble: the turn falls out fast
    // stepping or mantling up: the body is drawn where it was and eased up, with a hop or a climb
    p.on('stepup', (rise) => {
      this.liftOff = Math.min(this.liftOff, -rise);
      this.liftRate = 16;
      if (rise > 0.6) this.once('NinjaJump_Start', 0.22, 0.05, 1.6);
    });
    p.on('mantle', (rise) => {
      this.liftOff = Math.min(this.liftOff, -rise);
      this.liftRate = 9;
      this.once('ClimbUp_1m', 0.3, 0.04, 2.4);
    });
    p.on('taut', (load) => {
      this.pulse = 0;
      if (load > 0.6) this.freeze = Math.max(this.freeze, 0.05);
    }); // the line bites: a held frame
    p.on('attach', () => {
      this.flipT = 0;
    }); // a new line ends the release somersault
    p.on('jump', (kind) =>
      kind === 'long' ? this.once('NinjaJump_Start', 0.4, 0.05) : this.once(kind === 'double' && this.has('DoubleJump') ? 'DoubleJump' : 'Jump_Start', 0.22),
    );
    p.on('hurt', () => this.once('Hit_Chest', 0.4, 0.05));
    p.on('vault', () => this.once('NinjaJump_Start', 0.35, 0.08));
    p.on('attach', () => {
      this.oneShot = 0;
      // remember where on the arc the line was caught, so the swing clip can be scrubbed from there
      this.swingA0 = Math.min(-0.2, this._arcAngle());
      this.swingPhase = 0;
      this.grip = p.lastSide > 0 ? 'R' : 'L';
      // (knees in and dropping toward a line is the last of the swing's clip, and catching one the first of it: the same clip,
      // so nothing eased the one into the other)
      if (this.rig && /^Swing_[RL]$/.test(this.currentName)) this.rig.motion.start(0.14);
    });
    p.on('release', (perfect) => {
      if (perfect && !p.trickRelease && this.has('Swing_Release_Flip')) {
        this.once('Swing_Release_Flip', 0.7, 0.06);
        this.flipT = this.flipDur;
      }
    });
    p.on('launch', (door, timed) => {
      this.once('Point_Launch', 0.5, 0.08);
      if (timed) this._trail();
    });
    p.on('wallLeap', () => this.once('NinjaJump_Start', 0.34, 0.07));
    p.on('ledge', (leap) => leap && this.once('NinjaJump_Start', 0.34, 0.07));
    p.on('tug', () => {
      this.oneShot = 0;
      this.flipT = 0;
      this.ring = 0.5;
      this.ringT = 0;
      this.grip = p.lastSide > 0 ? 'L' : 'R';
    });
    p.on('zipBite', () => {
      this.ring = 0.6;
      this.ringT = 0;
    }); // the zip line rings as it bites
    p.on('taut', (load) => {
      this.ring = 0.25 + load * 0.9;
      this.ringT = 0;
    }); // the line rings when it takes the weight
    p.on('land', (impact) => {
      // the hips sink into the landing and the legs take it (see _layers); the squash is only a touch on top
      this.squash = clamp(impact * 0.004, 0, 0.1);
      if (impact > 3 && impact <= 22 && !p.sliding) {
        const k = this.currentName === 'Jump_Land' && this.oneShot > 0 ? 0.5 : 1; // the landing clip crouches too
        this.dropV = Math.min(this.dropV, -impact * 0.2 * k);
      }
      this.trickHold = 0;
      if (impact > 22) this.freeze = Math.max(this.freeze, 0.06);
    });
    // a good swing leaves a short trail of after-images off the line
    p.on('release', (perfect) => perfect && this._trail());
    p.on('dash', () => {
      this.once('NinjaJump_Start', 0.3, 0.05);
      this.ghostT = 0.24;
      this.ghostEvery = 0;
      this.ghostGap = 0.065;
      this.ghostLife = 0.3;
    });
    // a trick takes the body at once (a jump or a dash still playing gives way), and a release flip becomes the trick
    p.on('trick', () => {
      this.oneShot = 0;
      this.flipT = 0;
    });
  }

  /** A short trail of after-images: a line let go of, or a ledge jumped off, at the right moment. */
  _trail() {
    this.ghostT = 0.18;
    this.ghostEvery = 0;
    this.ghostGap = 0.05;
    this.ghostLife = 0.26;
  }

  /** Turns the body toward q on a critically damped angular spring (stiffness w, in 1/s). */
  _turnBody(q, w, dt) {
    if (dt <= 0) return;
    const n = Math.ceil(dt / (1 / 120)),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      // the error as a rotation vector (axis times angle), the short way round
      _q2.copy(q).multiply(_qs.copy(this.quat).invert());
      if (_q2.w < 0) {
        _q2.x = -_q2.x;
        _q2.y = -_q2.y;
        _q2.z = -_q2.z;
        _q2.w = -_q2.w;
      }
      const sh = Math.hypot(_q2.x, _q2.y, _q2.z),
        a = 2 * Math.atan2(sh, _q2.w),
        k = sh > 1e-6 ? a / sh : 2;
      _w.set(_q2.x * k, _q2.y * k, _q2.z * k);
      this.angV.addScaledVector(_w, w * w * h).multiplyScalar(1 / (1 + 2 * w * h));
      const wl = this.angV.length();
      if (wl > 1e-6) {
        this.quat.premultiply(_q2.setFromAxisAngle(_v2.copy(this.angV).divideScalar(wl), wl * h));
        this.quat.normalize();
      }
    }
  }

  /** Rebuilds the tether ribbon: slack sag before the catch, a decaying ring after it, gold in the release window. */
  _drawRope(dt, show) {
    const p = this.player,
      cam = this.camera,
      N = this.ropeN,
      P = this.ropePos;
    const ax = this.handPos.x,
      ay = this.handPos.y,
      az = this.handPos.z;
    let bx = this.ropeTo.x,
      by = this.ropeTo.y,
      bz = this.ropeTo.z;
    let sx = ax,
      sy = ay,
      sz = az;
    if (show) {
      const k = this.ropeShow;
      bx = ax + (bx - ax) * k;
      by = ay + (by - ay) * k;
      bz = az + (bz - az) * k;
    } else {
      const k = this.ropeFade;
      sx = bx + (ax - bx) * k;
      sy = by + (ay - by) * k;
      sz = bz + (az - bz) * k;
    } // let go: the line whips up toward the anchor
    const dx = bx - sx,
      dy = by - sy,
      dz = bz - sz,
      len = Math.hypot(dx, dy, dz) || 1;
    // slack: how much spare line there is before it takes the weight
    let sag = 0;
    if (p.mode === 'swing' && !p.taut) {
      const d = p.pos.distanceTo(p.pivot);
      sag = Math.sqrt(Math.max(0, p.ropeLen - d) / Math.max(p.ropeLen, 1)) * len * 0.3;
    }
    if (!show) sag = len * 0.12 * (1 - this.ropeFade);
    this.ringT += dt;
    this.ring *= Math.exp(-5.5 * dt);
    const wob = this.ring * Math.cos(this.ringT * 46);
    const cx = cam ? cam.position.x : sx,
      cy = cam ? cam.position.y : sy + 5,
      cz = cam ? cam.position.z : sz + 8;
    // horizontal axis the string rings along (perpendicular to the line)
    let px = dz,
      pz = -dx;
    const pl = Math.hypot(px, pz) || 1;
    px /= pl;
    pz /= pl;
    for (let i = 0; i < N; i++) {
      const s = i / (N - 1),
        bow = 4 * s * (1 - s);
      const x = sx + dx * s + px * wob * Math.sin(Math.PI * s),
        y = sy + dy * s - sag * bow + wob * 0.35 * Math.sin(2 * Math.PI * s),
        z = sz + dz * s + pz * wob * Math.sin(Math.PI * s);
      // ribbon faces the camera; width holds about two pixels at any distance
      const tx = cx - x,
        ty = cy - y,
        tz = cz - z,
        td = Math.hypot(tx, ty, tz) || 1;
      let wx = dy * tz - dz * ty,
        wy = dz * tx - dx * tz,
        wz = dx * ty - dy * tx;
      const wl = Math.hypot(wx, wy, wz) || 1;
      // (a line with a pattern to show is a heavier one)
      const w = Math.max(0.045, td * 0.0029) * (this.ropeWide || 1) * (show ? 1 : this.ropeFade);
      wx *= w / wl;
      wy *= w / wl;
      wz *= w / wl;
      const o = i * 6;
      P[o] = x + wx;
      P[o + 1] = y + wy;
      P[o + 2] = z + wz;
      P[o + 3] = x - wx;
      P[o + 4] = y - wy;
      P[o + 5] = z - wz;
    }
    this.rope.geometry.attributes.position.needsUpdate = true;
    const u = this.ropeMat.uniforms;
    u.uSweet.value += ((p.sweet ? 1 : 0) - u.uSweet.value) * (1 - Math.exp(-18 * dt));
    u.uLen.value = len;
    u.uT.value = (u.uT.value + dt) % 1000;
    if (this.pulse >= 0) {
      this.pulse += dt / 0.2;
      if (this.pulse > 1.1) this.pulse = -1;
    }
    this.ropeMat.uniforms.uPulse.value = this.pulse < 0 ? -1 : 1 - this.pulse;
  }

  /** Signed angle of the hero around the swing pivot: negative behind it, 0 at the bottom, positive on the upswing. */
  /** The centre of mass in the body's own frame, from where the bones were last drawn, eased so a change of clip
   *  slides the pivot rather than jumping it. */
  _measureCom(dt) {
    const b = this.rig && this.rig.bones;
    if (!b || !b.pelvis) return;
    let ws = 0;
    _v3.set(0, 0, 0);
    for (const [n, w] of COM_BONES) {
      if (!b[n]) continue;
      _v3.addScaledVector(b[n].getWorldPosition(_w), w);
      ws += w;
    }
    _v3.multiplyScalar(1 / ws);
    this.root.worldToLocal(_v3);
    // the first frame of a new body has not been drawn yet: keep the last answer
    if (!(Math.abs(_v3.x) < 0.8 && Math.abs(_v3.z) < 0.8 && _v3.y > -0.6 && _v3.y < 1.2)) return;
    this.com.lerp(_v3, 1 - Math.exp(-18 * dt));
  }

  /** A trick's shape: the tight one, opening into the hit shape by how far through the trick it is (openness). */
  _trickShape(sp, tight) {
    if (sp.id !== this.trickId) {
      // a new trick, perhaps on the same shapes as the last: ease in from wherever the body is
      this.trickId = sp.id;
      if (this.current === this.actions[tight] && this.rig) this.rig.motion.start(0.1);
    }
    this.play(tight, 0.1);
    this._blendWith(this.has(sp.hit) ? sp.hit : null, openness(sp.k));
  }

  /**
   * The procedural layers on top of the clips (src/player/motion.js), in order: limbs that follow the clip a little
   * loosely; a trick's wind-up and overlap; bones lagging the body's turns and jolts; the legs' own swing on a line;
   * the head looking where the hero is going; then the reaches (the gripping arm along the rope, the free hand for
   * the next line, the legs for the ground, the hips sinking into a landing over planted feet).  Each pass starts
   * again from the clip's pose, so nothing accumulates.  When the mixer has not posed this frame (on twos, a held
   * frame) the last result is held, and the body's turns and jolts are saved up for the next pose.
   */
  _layers(dt, p, v) {
    const r = this.rig;
    if (!r || !r.bones.pelvis) return;
    const m = r.motion,
      b = r.bones;
    const posed = this.posed;
    this.posed = false;
    if (dt > 0) {
      // a jump of the body (a respawn, a reset) is no jolt: let everything settle where it is
      if (this.rootPrev && p.pos.distanceTo(this.posPrev) > Math.max(3, 90 * dt)) {
        m.lagReset();
        this.rootPrev = null;
        this.dropY = this.dropV = this.legA = this.legV = 0;
      }
      this.posPrev.copy(p.pos);
      // how the body's turning changed (world rad/s), and its velocity, less any steady pull (gravity, a long swing):
      // the springs feel the jolts, not the weight
      const rq = this.root.quaternion;
      if (this.rootPrev) {
        logQ(_q.copy(rq).multiply(_q2.copy(this.rootPrev).invert()), _w)
          .divideScalar(dt)
          .clampLength(0, 40);
        this.dW.add(_v.copy(_w).sub(this.spinW));
        this.spinW.copy(_w);
        _v.copy(v).sub(this.velPrev);
        _v2.copy(_v).addScaledVector(this.accAvg, -dt);
        this.accAvg.lerp(_v.divideScalar(dt), 1 - Math.exp(-3 * dt));
        this.dV.add(_v2.clampLength(0, 18));
      } else {
        this.rootPrev = new THREE.Quaternion();
        this.spinW.set(0, 0, 0);
        this.accAvg.set(0, 0, 0);
      }
      this.rootPrev.copy(rq);
      this.velPrev.copy(v);
    }
    this.layDt += dt;
    if (!posed) {
      m.hold();
      return;
    }
    const h = Math.min(this.layDt, 0.1);
    this.layDt = 0;
    m.restore();
    if (this.debugClip) {
      // a pinned pose for inspection is the clip as authored
      m.lagReset();
      this.dW.set(0, 0, 0);
      this.dV.set(0, 0, 0);
      m.keep();
      return;
    }
    const air = p.mode === 'air',
      swing = p.mode === 'swing' || p.mode === 'whip',
      sp = p.spin;
    // 1. the limbs follow the clip a little loosely, so a shape flung open arrives late and overshoots (not on the
    // ground, where the feet must land where the clip puts them)
    this.loose = damp(this.loose, air && !p.diving ? 1 : swing ? 0.7 : 0, air || swing ? 6 : 12, h);
    m.follow(h, this.loose);
    // 2. a trick's wind-up and overlap, about the axis it turns on: the chest turns against the trick as it winds
    // (the hips a little with it), then leads it round while the legs trail
    if (sp) {
      _v3.copy(AXES[sp.axis] || AXES.roll).applyQuaternion(this.root.quaternion);
      const sense = Math.sign((sp.turns || 1) * (sp.dir || 1)) || 1,
        sc = sense * (sp.axis === 'pitch' ? 0.8 : 1),
        chest = sc * (LEAD_A * lead(sp.k) - WIND_A * windUp(sp.k)),
        legs = sc * (0.17 * windUp(sp.k) - 0.24 * lead(sp.k));
      for (const [n, w] of CHEST) if (b[n]) turnWorld(b[n], _q.setFromAxisAngle(_v3, chest * w));
      for (const n of ['thigh_l', 'thigh_r']) if (b[n]) turnWorld(b[n], _q.setFromAxisAngle(_v3, legs));
    }
    // 3. bones lag the body's turns and swing against its jolts (the legs join in when nothing holds them)
    this.legsLag = damp(this.legsLag, air ? 1 : swing ? 0.3 : 0, air ? 6 : 14, h);
    m.lagStep(h, this.dW, this.dV, this.legsLag);
    m.lagApply();
    this.dW.set(0, 0, 0);
    this.dV.set(0, 0, 0);
    // 4. on a line the legs keep their own swing while the body turns, and a spring brings them back into line
    let dA = 0;
    if (p.mode === 'swing') {
      const a = this._arcAngle();
      if (this.arcPrev !== null) dA = clamp(a - this.arcPrev, -0.3, 0.3);
      this.arcPrev = a;
    } else this.arcPrev = null;
    this.legA -= dA * 0.55; // not wholly their own: the hips carry the legs most of the way round
    this.legV += (-81 * this.legA - 2 * 0.3 * 9 * this.legV) * h; // 9 rad/s, damped to about a third
    this.legA = clamp(this.legA + this.legV * h, -0.5, 0.5);
    if (Math.abs(this.legA) > 0.002) {
      _dq.setFromAxisAngle(_v.set(-p.fz, 0, p.fx), this.legA);
      for (const n of ['thigh_l', 'thigh_r']) if (b[n]) turnWorld(b[n], _dq);
    }
    // 5. the head looks where the hero is going: down the line of a swing, along a fall, at the ground coming up in
    // a dive (the neck taking two fifths of the turn)
    const spd = v.length(),
      hs = Math.hypot(v.x, v.z);
    let wT = 0;
    if (sp || this.oneShot > 0) wT = 0;
    else if (swing) {
      if (spd > 3) {
        _v3.copy(v).normalize();
        _v.copy(p.anchor).sub(p.pos).normalize();
        _v3.lerp(_v, 0.25).normalize();
        wT = 0.75;
      }
    } else if (air) {
      if (p.diving) {
        _v3.set(v.x * 0.25, -1, v.z * 0.25).normalize();
        wT = 0.85;
      } else if (spd > 4) {
        _v3.set(v.x, v.y * 0.6, v.z).normalize();
        wT = 0.65;
      }
    } else if ((p.mode === 'ground' || p.mode === 'rail') && hs > 2) {
      _v3.set(v.x, 0, v.z).normalize();
      wT = 0.45;
    }
    if (wT > 0) this.lookDir.lerp(_v3, 1 - Math.exp(-7 * h)).normalize();
    this.lookW = damp(this.lookW, wT, 5, h);
    const neck = b.neck_01,
      head = b.Head;
    if (this.lookW > 0.01 && r.face && neck && head) {
      const Wh = head.getWorldQuaternion(new THREE.Quaternion()),
        Wn = neck.getWorldQuaternion(new THREE.Quaternion()),
        Pn = neck.parent.getWorldQuaternion(new THREE.Quaternion());
      _v.copy(r.face).applyQuaternion(Wh);
      _dq.setFromUnitVectors(_v, this.lookDir);
      // at most about fifty-five degrees, and only as much as the weight says
      const ang = 2 * Math.acos(clamp(Math.abs(_dq.w), 0, 1)),
        k = this.lookW * Math.min(1, 0.96 / Math.max(ang, 1e-4));
      const d = _wq.identity().slerp(_dq, k),
        dn = _pq.identity().slerp(d, 0.4);
      // neck: Pn^-1 · dn · Wn;  head: (dn · Wn)^-1 · d · Wh
      neck.quaternion.copy(Pn).invert().multiply(dn).multiply(Wn);
      head.quaternion.copy(dn).multiply(Wn).invert().multiply(d).multiply(Wh);
    }
    // 6. the reaches
    this._reaches(h, p, v, m, b, swing, air);
    m.keep();
  }

  /** Two-bone IK on top of the clip: the gripping arm, the free hand, the legs for the ground, the hips on landing. */
  _reaches(h, p, v, m, b, swing, air) {
    const fwd = this._fwd,
      R = this.grip !== 'L',
      arm = (right) => (right ? [b.upperarm_r, b.lowerarm_r, b.hand_r] : [b.upperarm_l, b.lowerarm_l, b.hand_l]),
      len = (a, c, e) => a.getWorldPosition(_A).distanceTo(c.getWorldPosition(_B)) + _B.distanceTo(e.getWorldPosition(_C));
    const back = _h.copy(fwd).negate();
    // the gripping arm straightens along the line as it takes the weight
    const [ga, gb, gc] = arm(R);
    this.ropeW = damp(this.ropeW, swing && this.oneShot <= 0 ? 0.35 + 0.45 * clamp((p.gForce - 0.8) / 1.5, 0, 1) : 0, 10, h);
    if (this.ropeW > 0.01 && ga && gb && gc) {
      const l = len(ga, gb, gc);
      _T.copy(p.anchor)
        .sub(_A)
        .normalize()
        .multiplyScalar(l * 0.97)
        .add(_A);
      m.reach(ga, gb, gc, _T, this.ropeW, back);
    }
    // the free hand reaches ahead and up for the next line as the swing comes round to letting go
    const [fa, fb, fc] = arm(!R);
    const reachT = swing && this.oneShot <= 0 ? 0.7 * clamp((this.swingPhase - 0.62) / 0.2, 0, 1) : 0;
    this.reachW = damp(this.reachW, reachT, swing ? 8 : p.spin || p.mode === 'wall' ? 12 : 4, h);
    if (this.reachW > 0.01 && fa && fb && fc && ga) {
      const l = len(fa, fb, fc);
      ga.getWorldPosition(_B);
      _J.copy(_A).sub(_B).setY(0).normalize(); // out to the free hand's side
      _T.copy(fwd).multiplyScalar(0.6).add(_J.multiplyScalar(0.4));
      _T.y += 0.7;
      _T.normalize()
        .multiplyScalar(l * 0.95)
        .add(_A);
      m.reach(fa, fb, fc, _T, this.reachW, back);
    }
    // the legs reach for the ground in the last moments of a fall
    const legs = [
      [b.thigh_l, b.calf_l, b.foot_l, 0],
      [b.thigh_r, b.calf_r, b.foot_r, 1],
    ];
    const fall = air && !p.diving && !p.spin && this.oneShot <= 0 && v.y < -2,
      tImp = fall ? Math.max(0, this.hgt) / -v.y : 9;
    this.landW = damp(this.landW, tImp < 0.25 ? 0.25 + 0.5 * clamp(1 - tImp / 0.25, 0, 1) : 0, 14, h);
    if (this.landW > 0.01)
      for (const [a, c, e] of legs) {
        if (!a || !c || !e) continue;
        const l = len(a, c, e);
        _T.copy(_A).lerp(_C, 0.6);
        _T.x += clamp(v.x * 0.03, -0.25, 0.25);
        _T.z += clamp(v.z * 0.03, -0.25, 0.25);
        _T.y = _A.y - l * 0.97;
        m.reach(a, c, e, _T, this.landW, fwd);
      }
    // the hips sink into a landing on a spring the impact pushes down (14 rad/s, damping 0.55), the feet staying
    // where the clip has them and the knees taking it
    if (p.mode !== 'ground') {
      this.dropY = 0;
      this.dropV = 0;
      return;
    }
    const n = Math.max(1, Math.ceil(h * 120)),
      s = h / n;
    for (let i = 0; i < n; i++) {
      this.dropV += (-196 * this.dropY - 2 * 0.55 * 14 * this.dropV) * s;
      this.dropY += this.dropV * s;
    }
    this.dropY = clamp(this.dropY, -0.2, 0.02);
    if (Math.abs(this.dropY) < 0.002 || !b.pelvis) return;
    const feet = (this._feet ||= [0, 1].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() })));
    for (const [, , e, i] of legs) {
      if (!e) continue;
      e.getWorldPosition(feet[i].p);
      e.getWorldQuaternion(feet[i].q);
    }
    b.pelvis.getWorldPosition(_v3);
    _v3.y += this.dropY;
    b.pelvis.position.copy(b.pelvis.parent.worldToLocal(_v3));
    for (const [a, c, e, i] of legs) {
      if (!a || !c || !e) continue;
      m.reach(a, c, e, feet[i].p, 1, fwd);
      e.quaternion.copy(e.parent.getWorldQuaternion(_pq).invert().multiply(feet[i].q));
    }
  }

  _arcAngle() {
    const p = this.player,
      dx = p.pos.x - p.pivot.x,
      dy = p.pos.y - p.pivot.y,
      dz = p.pos.z - p.pivot.z;
    return Math.atan2(dx * p.fx + dz * p.fz, -dy);
  }

  update(dt) {
    const p = this.player,
      v = p.vel;
    if (!this.model) return;
    const hs = Math.hypot(v.x, v.z);
    this.oneShot -= dt;
    // --- animation selection (debugClip = { name, t } pins a pose for inspection)
    if (this.debugClip) {
      this.play(this.debugClip.name, 0, 0);
      if (this.current) this.current.time = this.debugClip.t * this.current.getClip().duration * 0.999;
    } else if (this.oneShot <= 0) {
      switch (p.mode) {
        case 'ground':
          // settle into a crouch on the ledge after standing still on a roof for a moment
          this.stillT = hs < 0.6 && !this.ready ? this.stillT + dt : 0;
          if (p.sliding && this.has('Slide_Loop')) this.play('Slide_Loop', 0.1, 1);
          else if (hs < 1.2 && (this.perch || (p.onRoof && this.stillT > 2.2)) && this.has('Perch_Idle_Loop')) this.play('Perch_Idle_Loop', 0.4);
          else if (hs < (this.currentName === 'Idle_Loop' ? 1.5 : 0.9))
            this.play('Idle_Loop', 0.25); // a little hysteresis so clips do not flicker at the boundaries
          else if (hs < (this.currentName === 'Sprint_Loop' ? 6.4 : 7.6)) this.play('Jog_Fwd_Loop', 0.15, clamp(hs / 4.5, 0.7, 1.5));
          else this.play('Sprint_Loop', 0.15, clamp(hs / 9.5, 0.9, 1.5)); // faster than this the body leans in rather than the legs blurring
          break;
        // optional clips (WallRun_*) come from the paid UAL2 Source tier and are used when present
        case 'wall':
          if (p.clinging && this.has('Crouch_Idle_Loop')) this.play('Crouch_Idle_Loop', 0.12);
          else if (p.wallKind === 'side' && this.has(p.wallDir > 0 ? 'WallRun_R' : 'WallRun_L')) this.play(p.wallDir > 0 ? 'WallRun_R' : 'WallRun_L', 0.1, 1.2);
          else this.play('Sprint_Loop', 0.1, 1.6);
          break;
        case 'swing':
        case 'whip':
          if (this.has('Swing_' + this.grip)) this.play('Swing_' + this.grip, 0.14, 0);
          else this.play('Jump_Loop', 0.18, 0.7);
          break;
        // riding a washing line: low on it like a board, or turning a spin on it
        case 'rail':
          if (p.spin && this.has(p.spin.pose)) this._trickShape(p.spin, p.spin.pose);
          else this.play(this.has('Slide_Loop') ? 'Slide_Loop' : 'Crouch_Idle_Loop', 0.12);
          break;
        case 'pad':
          this.play(this.has('Crouch_Idle_Loop') ? 'Crouch_Idle_Loop' : 'Jump_Land', 0.05);
          break;
        case 'zip':
          this.play(this.has('Zip_Loop') ? 'Zip_Loop' : 'NinjaJump_Idle_Loop', 0.1);
          break;
        default:
          if (p.spin) {
            const sp = p.spin;
            this._trickShape(sp, this.has(sp.pose) ? sp.pose : 'NinjaJump_Idle_Loop');
            this.hitPose = this.has(sp.hit) ? sp.hit : null;
            this.trickHold = 0.16;
          } else if (this.trickHold > 0 && this.hitPose && !p.diving)
            this.play(this.hitPose, 0.08); // ...and held a beat
          else if (p.tug) this.play(this.has('Zip_Loop') ? 'Zip_Loop' : 'NinjaJump_Idle_Loop', 0.07);
          else if (p.diving) this.play(this.has('Dive_Loop') ? 'Dive_Loop' : 'NinjaJump_Idle_Loop', 0.22);
          else if (p.tucking && this.has('Swing_' + this.grip)) {
            this.play('Swing_' + this.grip, 0.2, 0);
            this.current.time = this.current.getClip().duration * 0.999;
          } // knees in, dropping toward a line
          else if (p.airTime < 0.3 && v.y > 3 && this.currentName !== 'Air_Fall_Loop') this.play('Jump_Loop', 0.15);
          else this.play(this.has('Air_Fall_Loop') ? 'Air_Fall_Loop' : 'Jump_Loop', /^Trick_/.test(this.currentName) ? 0.32 : 0.22); // a trick shape melts back into the fall
      }
    }
    if (p.mode !== 'ground') this.stillT = 0;
    if (p.mode !== 'ground' || !p.platform) this.perch = false;
    if (!p.spin) this.trickHold -= dt;
    if (p.mode !== 'air') this.trickHold = 0;
    // The swing clip is scrubbed by position on the arc instead of by time:
    // 0 = line just caught, 0.5 = bottom of the arc, 1 = release point.
    // the body stretches along the line under load, floats long when weightless and squashes on landing
    this.squash *= Math.exp(-9 * dt);
    let sT = (p.mode === 'swing' ? 1 + clamp((p.gForce - 1) * 0.05, -0.03, 0.14) : p.mode === 'air' ? 1.025 : 1) - this.squash;
    // the whip of a trick is a smear: a twist pulls the body long, a flip balls it up
    const spn = p.spin;
    this.whip = spn && spn.phase === 'whip' ? Math.sin(Math.PI * clamp((spn.k - 0.1) / 0.6, 0, 1)) : 0;
    if (this.whip) sT += spn.axis === 'pitch' ? -0.07 * this.whip : 0.1 * this.whip;
    if (spn && spn.phase === 'whip' && this.ghostsOn) {
      if (this.ghostT <= 0) this.ghostEvery = 0.012;
      this.ghostT = 0.02;
      this.ghostGap = 0.034;
      this.ghostLife = 0.2;
    }
    this.stretchY = damp(this.stretchY, sT, this.whip ? 30 : 14, dt);
    const sXZ = 1 / Math.sqrt(this.stretchY);
    this.tilt.scale.set(sXZ, this.stretchY, sXZ);
    if (!this.debugClip && p.mode === 'swing' && this.current && /^Swing_[RL]$/.test(this.currentName)) {
      const a = this._arcAngle();
      const ph = a <= 0 ? 0.5 * (1 - clamp(a / this.swingA0, 0, 1)) : 0.5 + 0.5 * clamp(a / 0.8, 0, 1);
      this.swingPhase = damp(this.swingPhase, ph, 22, dt);
      const clip = this.current.getClip();
      this.current.time = this.swingPhase * clip.duration * 0.999;
    }
    // Timing.  The body is posed every frame, so it flows; held frames are kept for the accents (a trick
    // landing its shape, the line biting, a hard landing, a hit), where the pose stops dead for a few frames while
    // the body carries on.  "On twos" (twelve poses a second, as in hand-drawn film) is a choice in the settings.
    const stepped = this.onTwos && !this.debugClip && !p.diving && p.mode !== 'zip';
    this.freeze -= dt;
    if (this.freeze > 0 && !this.debugClip && !this.poseFresh) this.poseAcc = 0;
    else {
      this.poseAcc += dt;
      if (!stepped || this.poseAcc >= 1 / 12 || this.poseFresh) {
        this.mixer.update(this.poseAcc);
        if (this.rig) {
          this.rig.motion.sync();
          this.rig.motion.blend(this.poseAcc);
          this.rig.motion.capture(this.poseAcc);
        }
        this.poseAcc = 0;
        this.poseFresh = false;
        this.posed = true;
      }
    }

    // --- orientation
    this.root.position.copy(p.pos);
    if (this.liftOff < 0) {
      this.liftOff = Math.min(0, this.liftOff + Math.max(-this.liftOff, 0.4) * this.liftRate * dt);
      this.root.position.y += this.liftOff;
    }
    // in the air the body faces where it is going; at a crawl (or straight up and down) it keeps the heading
    let yaw = p.heading;
    if (p.mode === 'air' || p.mode === 'swing') yaw = p.heading + angDiff(p.heading, Math.atan2(-v.x, -v.z)) * clamp((hs - 2.5) / 3, 0, 1);
    // how fast the line of travel is turning: the body banks into it as a runner or a skater does
    if (dt > 0) {
      const raw = clamp(angDiff(this.yawPrev === undefined ? yaw : this.yawPrev, yaw) / dt, -6, 6);
      this.yawRate = damp(this.yawRate || 0, raw, 9, dt);
    }
    this.yawPrev = yaw;
    let pitch = 0,
      roll = 0;
    _q.setFromAxisAngle(UP, yaw);
    if (p.mode === 'swing' || p.mode === 'whip') {
      // hang from the line: body "up" leans toward the anchor, and twists a little into a steered arc
      _v.copy(p.anchor).sub(p.pos).normalize();
      _v2.set(0, 1, 0).lerp(_v, 0.86).normalize();
      _q2.setFromUnitVectors(UP, _v2);
      _q.premultiply(_q2);
      roll = clamp(this.yawRate * 0.32, -0.35, 0.35);
      _q.multiply(_q2.setFromEuler(_e.set(0, 0, roll, 'YXZ')));
    } else if (p.mode === 'wall') {
      if (p.wallKind === 'up') {
        _q.setFromAxisAngle(UP, yaw);
        _q2.setFromAxisAngle(_v.set(Math.cos(yaw), 0, -Math.sin(yaw)), Math.PI * 0.42);
        _q.premultiply(_q2);
      } else {
        _q2.setFromAxisAngle(_v.set(-Math.sin(yaw), 0, -Math.cos(yaw)), p.wallDir * -0.9);
        _q.premultiply(_q2);
      }
    } else if (p.mode === 'air' || p.mode === 'zip') {
      const sp = v.length() || 1;
      // in a dive the body points along the fall: head first, straight down once the forward speed is gone
      pitch = p.diving ? -(Math.PI / 2 + Math.atan2(-v.y, hs + 0.01) * 0.9) : clamp(-(v.y / sp) * -0.5, -0.9, 0.5);
      if (p.mode !== 'air') pitch = clamp(Math.asin(clamp(v.y / sp, -1, 1)) - 0.6, -1.4, 0.4);
      roll = clamp(this.yawRate * hs * (0.55 / 27), -0.55, 0.55);
      _q.multiply(_q2.setFromEuler(_e.set(pitch, 0, roll, 'YXZ')));
    } else if (p.mode === 'ground' || p.mode === 'rail' || p.mode === 'pad') {
      roll = clamp(this.yawRate * hs * (0.35 / 27), -0.3, 0.3);
      _q.multiply(_q2.setFromEuler(_e.set(clamp(hs * 0.012, 0, 0.2) * -1, 0, roll, 'YXZ')));
    }
    // The body turns toward that on a critically damped spring: it gathers speed into a turn and eases out of it,
    // so a change of mode (catching a line, hitting a wall, letting go) is a swing of the body, never a snap.
    this._turnBody(_q, p.mode === 'wall' ? 30 : p.mode === 'ground' ? 22 : 19, dt);
    (this._fwd ||= new THREE.Vector3()).set(-Math.sin(yaw), 0, -Math.cos(yaw));
    // flourishes on top of the body's orientation, turned about the centre of mass (not the feet)
    _qs.identity();
    if (this.flipT > 0) {
      // forward somersault on a perfect release (the clip supplies the tuck, this supplies the turn)
      this.flipT -= dt;
      const k = clamp(1 - this.flipT / this.flipDur, 0, 1);
      _qs.multiply(_q2.setFromAxisAngle(_v.set(1, 0, 0), -Math.PI * 2 * trickCurve(k)));
      if (p.mode === 'ground' || p.mode === 'wall') this.flipT = 0;
    }
    // trick turns: the player says how far round the current trick is.  Whatever turn the body still has when a
    // trick hands over (to the next one, or to a caught line) is kept as a residue that settles to the nearest
    // whole turn, so nothing ever snaps upright.
    const sp = p.spin,
      id = sp ? sp.id : 0;
    if (id !== this.spinId) {
      this.spinRes.multiply(this.spinQ);
      this.spinQ.identity();
      this.spinId = id;
    }
    if (sp) {
      this.spinQ.setFromAxisAngle(AXES[sp.axis] || AXES.roll, sp.angle);
      this.spinAng = sp.angle;
      if (sp.phase === 'hold' && this.trickPhase === 'whip') this.freeze = Math.max(this.freeze, 0.05); // the pose lands: hold it a beat
      this.trickPhase = sp.phase;
    } else {
      this.spinAng = 0;
      this.trickPhase = null;
    }
    this.spinRes.slerp(_qI, 1 - Math.exp(-this.resRate * dt));
    if (this.resRate > 16) this.resRate = damp(this.resRate, 16, 4, dt);
    _qs.multiply(this.spinRes).multiply(this.spinQ);
    this.root.quaternion.copy(this.quat).multiply(_qs);
    // pivot about the centre of mass: offset the root by how far the centre would have moved
    this._measureCom(dt);
    _v.copy(this.com).applyQuaternion(this.quat);
    _v2.copy(this.com).applyQuaternion(this.root.quaternion);
    this.root.position.add(_v.sub(_v2));
    this._layers(dt, p, v);
    if (this.rig) this.rig.motion.seal();
    if (p.hurtT > 0) this.root.visible = Math.floor(p.hurtT * 18) % 2 === 0 || p.hurtT < 0.1; // a blink just after a knock (and only then: others hide the hero too)
    this._updateGhosts(dt);

    // --- tether
    this._backdrop(dt);
    this.root.updateMatrixWorld(true);
    const gripBone = this.grip === 'L' && this.handL && p.mode === 'swing' ? this.handL : this.hand;
    if (gripBone) gripBone.getWorldPosition(this.handPos);
    else this.handPos.copy(p.pos).y += 0.6;
    let show = false;
    if (p.mode === 'swing' || p.mode === 'whip') {
      this.ropeTo.copy(p.anchor);
      show = true;
    } else if (p.mode === 'zip') {
      // the zip line goes onto the lip you will come over (or the roof spot), and flies out at the line's own speed
      const lip = p.zipS && p.zipS.lip;
      if (lip) this.ropeTo.set(lip.x, lip.y + 0.15, lip.z);
      else this.ropeTo.copy(p.zipTarget);
      show = true;
    } else if (p.tug) {
      this.ropeTo.set(p.tug.x, p.tug.y, p.tug.z);
      show = true;
    }
    if (show) {
      this.ropeFade = 1;
      this.ropeShow = p.mode === 'zip' ? p.zipShot : Math.min(1, this.ropeShow + dt * (p.tug ? 24 : 14));
    } else {
      this.ropeFade -= dt * 7;
    }
    if (this.ropeFade > 0) {
      this.rope.visible = true;
      this._drawRope(dt, show);
    } else {
      this.rope.visible = false;
      this.ropeShow = 0;
    }

    // --- blob shadow on whatever is below
    const city = this.world.city;
    const gy = city.raycast(p.pos.x, p.pos.y, p.pos.z, 0, -1, 0, 400, _hit, true) ? _hit.y : 0;
    const hgt = p.pos.y - p.radius - gy;
    this.hgt = hgt;
    this.shadow.visible = hgt < 120;
    this.shadow.position.set(p.pos.x, gy + 0.06, p.pos.z);
    // standing, the courier throws a real shadow (src/world/shadows.js) and this is only the dark where the feet meet the
    // ground; off it, that gives way to a thin ring that says what is straight below
    const up = clamp(hgt / 1.6, 0, 1);
    this.shadow.scale.setScalar(0.36 + 0.2 * up);
    this.shadow.material.opacity = 0.3 * (1 - up);
    this.shadow.visible = hgt < 1.6; // (nothing of it is left above that)
    this.below.visible = hgt < 120 && up > 0 && !(p.diving && hgt > 1.5);
    this.below.position.copy(this.shadow.position);
    this.below.scale.setScalar(0.5 + 0.25 * up + Math.min(hgt, 60) * 0.022);
    this.below.material.opacity = 0.45 * up * clamp(1 - hgt / 120, 0, 1);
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
