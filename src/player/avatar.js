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
import { trickCurve } from './player.js';
import { toonMaterial, addOutline, keepComic, keepHero, INK } from '../core/toon.js';
import { CREW, CREW_START } from './crew.js';
import { applyCrewLook, restScale } from './crewlook.js';

const crewUrl = (id) => `assets/models/crew/${id}.glb`;
const HERO_SCALE = 0.91; // the crew are fitted with the pelvis 0.917 m up; this makes the hero ~1.58 m, a touch under the
// pedestrians, so a building, a lamp post or a cab reads big around them
// clips that play once and hold their last frame
const ONCE = [
  'Jump_Start',
  'Jump_Land',
  'Roll',
  'ClimbUp_1m',
  'Punch_Cross',
  'Melee_Hook',
  'Hit_Chest',
  'Hit_Knockback',
  'Death01',
  'NinjaJump_Start',
  'Swing_Release_Flip',
  'Point_Launch',
];

/** Camera-facing ribbon material: vS runs across the ribbon (-1..1), vT along it (0..1). */
function ribbonMaterial(body) {
  return keepComic(
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uCore: { value: new THREE.Color(INK.paper) },
        uInk: { value: new THREE.Color(INK.ink) },
        uHot: { value: new THREE.Color(INK.gold) },
        uPulse: { value: -1 },
      },
      vertexShader: `attribute float aSide; attribute float aT; varying float vS; varying float vT; void main(){ vS = aSide; vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uCore, uInk, uHot; uniform float uPulse; varying float vS; varying float vT; void main(){ ${body} gl_FragColor = vec4(c, 1.0);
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
// a trick's shape opens while the body is still turning (from this far through the trick: about three quarters of the
// way round), so the hit shape arrives with the turn rather than after it
const OPEN_K = 0.42;
const _pq = new THREE.Quaternion(),
  _wq = new THREE.Quaternion(),
  _dq = new THREE.Quaternion(),
  _v3 = new THREE.Vector3();
const _hit = {};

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
    this.ropeMat = ribbonMaterial(`float pulse = (1.0 - smoothstep(0.0, .09, abs(vT - uPulse))) * step(0.0, uPulse);
      vec3 c = abs(vS) > .52 ? uInk : mix(uCore, uHot, pulse);`);
    this.ropeCore = this.ropeMat.uniforms.uCore.value;
    this.rope = new THREE.Mesh(rg, this.ropeMat);
    this.rope.visible = false;
    this.rope.frustumCulled = false;
    scene.add(this.rope);
    this.ropeColor = new THREE.Color(0xf6ead0);
    this.ropeGold = new THREE.Color(INK.gold);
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
    const sg = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(
      sg,
      new THREE.MeshBasicMaterial({
        color: 0x161c36,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      }),
    );
    this.shadow.renderOrder = 5;
    scene.add(this.shadow);
    const mg = new THREE.RingGeometry(0.78, 1, 4, 1).rotateX(-Math.PI / 2); // a diamond, like the waypoint marker
    this.mark = new THREE.Mesh(
      mg,
      keepComic(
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
    // secondary motion on top of the clips (see _secondary): where the head looks, and the legs trailing the swing
    this.lookDir = new THREE.Vector3(0, 0, -1);
    this.lookW = 0;
    this.legA = 0; // the legs' lag behind the body on the line (radians), an underdamped spring
    this.legV = 0;
    this.arcPrev = null;
    this.posed = false;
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
    // ink outline: dark by day, paper-coloured at night so the figure reads as a cut-out against the dark comic city
    // (and Halcyon's grey).  A district's own medium prints the night pale (an engraving, a relief print), so there
    // the outline stays ink: the game says which with setPaperAtNight as the hero moves.
    this.outlineInk = INK.ink;
    this.paperAtNight = true;
    this.world.env.onChange(() => this.inkOutline());
    await this._wear(this.suitId || CREW_START);
    this.play('Idle_Loop', 0);
    this._bindEvents();
  }

  setPaperAtNight(on) {
    if (on === this.paperAtNight) return;
    this.paperAtNight = on;
    this.inkOutline();
  }
  /** Picks the outline's ink for the hour and the print under the hero (called when either changes). */
  inkOutline() {
    const t = this.world.env.preset;
    this.outlineInk = t && t.night > 0.6 && this.paperAtNight ? INK.paper : INK.ink;
    // the body being worn changes at once (a promise's callback would land a frame late, and out of step with the
    // hour if the clock moves twice in one frame); bodies still loading take the ink they are made with
    if (this.rig) this.rig.outline.uniforms.uColor.value.set(this.outlineInk);
    for (const r of Object.values(this.rigs)) r.then?.((rig) => rig.outline.uniforms.uColor.value.set(this.outlineInk));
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
            applyCrewLook(o.material, this.world.env.uniforms, restScale(o.geometry));
            keepHero(o.material); // printed in the player's plate, if one is picked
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
        rig.outline = addOutline(model, this.outlineInk, 0.6);
        rig.outline.uniforms.uPush.value = 0.06; // the hood, pockets and cuffs are deep enough to show the hull through
        // which way the face points in the head bone's own frame (the rest pose looks straight ahead), for the look-at
        if (rig.head) {
          model.updateMatrixWorld(true);
          rig.face = new THREE.Vector3(0, 0, 1).applyQuaternion(model.quaternion).applyQuaternion(rig.head.getWorldQuaternion(_q).invert());
        }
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
    this.ropeColor.set(this.suit.rope);
    this.ropeCore.copy(this.ropeColor);
    this.player.signature = this.suit.sig || null; // the fourth trick of a chain becomes theirs
    return this.clips ? this._wear(id) : Promise.resolve();
  }

  has(name) {
    return !!this.actions[name];
  }

  play(name, fade = 0.16, timeScale = 1) {
    const a = this.actions[name];
    if (!a) return;
    a.timeScale = timeScale;
    if (this.current === a) return;
    // A blend fades each clip from the weight it has now.  (three.js's crossFadeTo starts the outgoing clip from full
    // weight, so changing clips mid-blend made the old one jump back in for a frame; and a clip still fading out is
    // picked up where it is, not restarted from its first frame.)
    const old = this.current,
      live = a.isScheduled() && a.getEffectiveWeight() > 0.02,
      w0 = live ? a.getEffectiveWeight() : 0;
    if (!live) a.reset();
    a.enabled = true;
    a.play();
    if (old && fade > 0) {
      old._scheduleFading(fade, old.getEffectiveWeight(), 0);
      a.stopFading();
      a._scheduleFading(fade, w0, 1);
    } else {
      if (old) old.stop();
      a.stopFading();
      a.setEffectiveWeight(1);
    }
    this.current = a;
    this.currentName = name;
    this.poseFresh = true;
  }

  once(name, dur, fade = 0.08, timeScale = 1) {
    if (!this.actions[name]) return;
    this.current = this.current === this.actions[name] ? null : this.current;
    this.play(name, fade, timeScale);
    this.oneShot = dur;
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
          const m = keepComic(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }));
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

  /** Leave an after-image of the body where it is now, printed in the crew member's colours, fading out. */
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
    p.on('strikeStart', () => this.once('Melee_Hook', 0.5, 0.05));
    p.on('strikeHit', () => this.once('Punch_Cross', 0.3, 0.04));
    p.on('hurt', () => this.once('Hit_Chest', 0.4, 0.05));
    p.on('vault', () => this.once('NinjaJump_Start', 0.35, 0.08));
    p.on('attach', () => {
      this.oneShot = 0;
      // remember where on the arc the line was caught, so the swing clip can be scrubbed from there
      this.swingA0 = Math.min(-0.2, this._arcAngle());
      this.swingPhase = 0;
      this.grip = p.lastSide > 0 ? 'R' : 'L';
    });
    p.on('release', (perfect) => {
      if (perfect && !p.trickRelease && this.has('Swing_Release_Flip')) {
        this.once('Swing_Release_Flip', 0.7, 0.06);
        this.flipT = this.flipDur;
      }
    });
    p.on('launch', () => this.once('Point_Launch', 0.5, 0.04));
    p.on('taut', (load) => {
      this.ring = 0.25 + load * 0.9;
      this.ringT = 0;
    }); // the line rings when it takes the weight
    p.on('land', (impact) => {
      this.squash = clamp(impact * 0.011, 0, 0.28);
      this.trickHold = 0;
      if (impact > 22) this.freeze = Math.max(this.freeze, 0.06);
    });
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
    p.on('strikeHit', () => {
      this.freeze = Math.max(this.freeze, 0.06);
    });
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
      const w = Math.max(0.045, td * 0.0029) * (show ? 1 : this.ropeFade);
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
    this.ropeCore.lerp(p.sweet ? this.ropeGold : this.ropeColor, 1 - Math.exp(-18 * dt));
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

  /**
   * Secondary motion on top of the clips.  The head turns to look where the hero is going (down the line of a swing,
   * along a fall, at the ground coming up in a dive), the neck taking two fifths of the turn; and on a line the legs
   * trail the body like a second pendulum, swinging through and settling after each change of direction.  The
   * mixer's pose for these bones is kept (it only changes when the mixer runs: twelve times a second on twos) and
   * the offsets go on top of it, so nothing accumulates; on twos and in a held frame the offsets hold too.
   */
  _secondary(dt, p, v, stepped) {
    const r = this.rig;
    if (!r || !r.bones.pelvis) return;
    const b = r.bones;
    const sec = (r.sec ||= {
      bones: [b.neck_01, b.Head, b.thigh_l, b.thigh_r],
      base: [0, 1, 2, 3].map(() => new THREE.Quaternion()),
      out: [0, 1, 2, 3].map(() => new THREE.Quaternion()),
      ready: false,
    });
    if (sec.bones.some((o) => !o)) return;
    const posed = this.posed;
    this.posed = false;
    if (posed || !sec.ready) for (let i = 0; i < 4; i++) sec.base[i].copy(sec.bones[i].quaternion);
    if (!sec.ready) for (let i = 0; i < 4; i++) sec.out[i].copy(sec.base[i]);
    sec.ready = true;
    if ((stepped && !posed) || this.freeze > 0) {
      for (let i = 0; i < 4; i++) sec.bones[i].quaternion.copy(sec.out[i]);
      return;
    }
    for (let i = 0; i < 4; i++) sec.bones[i].quaternion.copy(sec.base[i]);
    // where to look, and how much
    const sp = v.length(),
      hs = Math.hypot(v.x, v.z);
    let wT = 0;
    if (p.spin || this.debugClip || this.oneShot > 0) wT = 0;
    else if (p.mode === 'swing' || p.mode === 'whip') {
      if (sp > 3) {
        _v3.copy(v).normalize();
        _v.copy(p.anchor).sub(p.pos).normalize();
        _v3.lerp(_v, 0.25).normalize();
        wT = 0.75;
      }
    } else if (p.mode === 'air') {
      if (p.diving) {
        _v3.set(v.x * 0.25, -1, v.z * 0.25).normalize();
        wT = 0.85;
      } else if (sp > 4) {
        _v3.set(v.x, v.y * 0.6, v.z).normalize();
        wT = 0.65;
      }
    } else if ((p.mode === 'ground' || p.mode === 'rail') && hs > 2) {
      _v3.set(v.x, 0, v.z).normalize();
      wT = 0.45;
    }
    if (wT > 0) this.lookDir.lerp(_v3, 1 - Math.exp(-7 * dt)).normalize();
    this.lookW = damp(this.lookW, wT, 5, dt);
    // the legs: they keep their own swing while the body turns on the line, and a spring brings them back into line
    let dA = 0;
    if (p.mode === 'swing' && !this.debugClip) {
      const a = this._arcAngle();
      if (this.arcPrev !== null) dA = clamp(a - this.arcPrev, -0.3, 0.3);
      this.arcPrev = a;
    } else this.arcPrev = null;
    this.legA -= dA * 0.55; // not wholly their own: the hips carry the legs most of the way round
    this.legV += (-81 * this.legA - 2 * 0.3 * 9 * this.legV) * dt; // 9 rad/s, damped to about a third
    this.legA = clamp(this.legA + this.legV * dt, -0.5, 0.5);
    this.root.updateMatrixWorld(true);
    const [neck, head, thL, thR] = sec.bones;
    if (this.lookW > 0.01 && r.face) {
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
    if (Math.abs(this.legA) > 0.002) {
      const P = thL.parent.getWorldQuaternion(new THREE.Quaternion()),
        Pi = P.clone().invert();
      _dq.setFromAxisAngle(_v.set(-p.fz, 0, p.fx), this.legA);
      for (const t of [thL, thR]) {
        const W = t.getWorldQuaternion(new THREE.Quaternion());
        t.quaternion.copy(Pi).multiply(_dq).multiply(W);
      }
    }
    for (let i = 0; i < 4; i++) sec.out[i].copy(sec.bones[i].quaternion);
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
          this.stillT = hs < 0.6 ? this.stillT + dt : 0;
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
          if (p.spin && this.has(p.spin.pose)) {
            const open = p.spin.k > OPEN_K && this.has(p.spin.hit);
            this.play(open ? p.spin.hit : p.spin.pose, open ? 0.14 : 0.06);
          } else this.play(this.has('Slide_Loop') ? 'Slide_Loop' : 'Crouch_Idle_Loop', 0.12);
          break;
        case 'pad':
          this.play(this.has('Crouch_Idle_Loop') ? 'Crouch_Idle_Loop' : 'Jump_Land', 0.05);
          break;
        case 'zip':
        case 'strike':
          this.play(this.has('Zip_Loop') ? 'Zip_Loop' : 'NinjaJump_Idle_Loop', 0.1);
          break;
        default:
          if (p.spin) {
            // tight through the wind-up and the first of the whip, then opening into the hit shape over the last
            // quarter turn, so the shape lands with the turn
            const sp = p.spin,
              hit = sp.k > OPEN_K,
              pose = hit ? sp.hit : sp.pose;
            this.play(this.has(pose) ? pose : 'NinjaJump_Idle_Loop', hit ? 0.14 : 0.06);
            this.hitPose = this.has(sp.hit) ? sp.hit : null;
            this.trickHold = 0.16;
          } else if (this.trickHold > 0 && this.hitPose && !p.diving)
            this.play(this.hitPose, 0.08); // ...and held a beat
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
    // Timing.  The body is posed every frame, so it flows; the comic's held frames are kept for the accents (a trick
    // landing its shape, the line biting, a hard landing, a hit), where the pose stops dead for a few frames while
    // the body carries on.  "On twos" (twelve poses a second, as in hand-drawn film) is a choice in the settings.
    const stepped = this.onTwos && !this.debugClip && !p.diving && p.mode !== 'strike' && p.mode !== 'zip';
    this.freeze -= dt;
    if (this.freeze > 0 && !this.debugClip && !this.poseFresh) this.poseAcc = 0;
    else {
      this.poseAcc += dt;
      if (!stepped || this.poseAcc >= 1 / 12 || this.poseFresh) {
        this.mixer.update(this.poseAcc);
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
    } else if (p.mode === 'air' || p.mode === 'zip' || p.mode === 'strike') {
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
      const ax = sp.axis === 'pitch' ? _v.set(1, 0, 0) : sp.axis === 'yaw' ? _v.set(0, 1, 0) : _v.set(0, 0, 1);
      this.spinQ.setFromAxisAngle(ax, sp.angle);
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
    this._secondary(dt, p, v, stepped);
    if (p.hurtT > 0 && p.hp > 0) this.root.visible = Math.floor(p.hurtT * 18) % 2 === 0 || p.hurtT < 0.1; // blink only when actually hurt
    this._updateGhosts(dt);

    // --- tether
    this.root.updateMatrixWorld(true);
    const gripBone = this.grip === 'L' && this.handL && p.mode === 'swing' ? this.handL : this.hand;
    if (gripBone) gripBone.getWorldPosition(this.handPos);
    else this.handPos.copy(p.pos).y += 0.6;
    let show = false;
    if (p.mode === 'swing' || p.mode === 'whip') {
      this.ropeTo.copy(p.anchor);
      show = true;
    } else if (p.mode === 'zip') {
      this.ropeTo.copy(p.zipTarget);
      show = true;
    } else if (p.mode === 'strike' && p.strike) {
      this.ropeTo.copy(p.strike.pos);
      show = true;
    }
    if (show) {
      this.ropeFade = 1;
      this.ropeShow = Math.min(1, this.ropeShow + dt * 14);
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
    this.shadow.visible = hgt < 120;
    this.shadow.position.set(p.pos.x, gy + 0.06, p.pos.z);
    const ss = 0.55 + Math.min(hgt, 60) * 0.035;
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
