// Everyone else on a line: the rivals (src/game/rival.js) and the couriers waiting to join (src/game/recruits.js).  They
// are the crew's own bodies, playing the hero's clips under the same light, so they belong to the same picture.  A
// recruit wears their own clothes; a rival's are all of one ink, in two values, which is how you tell them
// from the crew at any distance (and what beating them wins: src/game/inks.js).
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { toonMaterial, addOutline, INK } from '../core/toon.js';
import { applyCrewLook } from './crewlook.js';
import { HERO_LAYER } from '../world/shadows.js';

const SCALE = 0.91; // the hero's (src/player/avatar.js)
const TRAIL = 32,
  TRAIL_LIFE = 1.6;
const _d = new THREE.Vector3(),
  _x = new THREE.Vector3(),
  _z = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _h = new THREE.Vector3();

/** Marks each corner of a body with what it is, by the bone it hangs from: 0 head, hands and feet; 1 top; 2 legs. */
function markParts(mesh) {
  const g = mesh.geometry;
  if (g.attributes.aPart) return;
  const ix = g.attributes.skinIndex,
    w = g.attributes.skinWeight,
    kind = mesh.skeleton.bones.map((b) => (/head|neck|hand|thumb|index|middle|ring|pinky|foot|ball/i.test(b.name) ? 0 : /thigh|calf/i.test(b.name) ? 2 : 1)),
    out = new Float32Array(ix.count);
  for (let i = 0; i < ix.count; i++) {
    let best = -1;
    for (let k = 0; k < 4; k++) {
      const q = w.getComponent(i, k);
      if (q > best) (best = q), (out[i] = kind[ix.getComponent(i, k)]);
    }
  }
  g.setAttribute('aPart', new THREE.BufferAttribute(out, 1));
}

/** Dyes a body's clothes two values of one ink (the legs a deeper pair), keeping the folds, the skin, the hair and the shoes. */
function oneInk(mat, hex) {
  const lit = new THREE.Color(hex),
    dark = new THREE.Color(hex).lerp(new THREE.Color(INK.ink), 0.62),
    prev = mat.onBeforeCompile,
    key = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    sh.uniforms.uTone0 = { value: dark };
    sh.uniforms.uTone1 = { value: lit };
    sh.vertexShader = ('attribute float aPart; varying float vPart;\n' + sh.vertexShader).replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n  vPart = aPart;',
    );
    sh.fragmentShader = ('uniform vec3 uTone0, uTone1; varying float vPart;\n' + sh.fragmentShader).replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        vec3 dyed = mix(uTone0, uTone1, smoothstep(.03, .3, dot(diffuseColor.rgb, vec3(.299, .587, .114))) * mix(1.0, .32, smoothstep(1.4, 1.6, vPart)));
        diffuseColor.rgb = mix(diffuseColor.rgb, dyed, step(.5, vPart));
      }`,
    );
  };
  mat.customProgramCacheKey = function () {
    return key.call(this) + '|oneink';
  };
}

export class Figure {
  /** `body` is a crew id (src/player/crew.js), `ink` a rival's colour or null for the body's own clothes. */
  constructor(game, body, ink = null, trail = false) {
    this.game = game;
    this.group = new THREE.Group();
    this.root = new THREE.Group();
    this.group.add(this.root);
    this.hand = null;
    this.yaw = 0;
    this.lean = 0;
    this.lineMat = new THREE.MeshBasicMaterial({ color: ink || INK.paper, side: THREE.DoubleSide, fog: false });
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 1).translate(0, 0.5, 0), this.lineMat);
    this.line.frustumCulled = false;
    this.line.visible = false;
    this.line.matrixAutoUpdate = false;
    this.group.add(this.line);
    if (trail) this._trail(ink);
    // the dark under the feet of somebody standing (they throw a real shadow too, close to the courier)
    this.foot = new THREE.Mesh(
      new THREE.CircleGeometry(0.46, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x161c36,
        blending: THREE.CustomBlending,
        opacity: 0.3,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      }),
    );
    this.foot.renderOrder = 5; // before the body, so the shoes stay clear of it
    this.group.add(this.foot);
    game.scene.add(this.group);
    const av = game.avatar;
    this.ready = av.body(body).then(
      (gltf) => {
        if (this.gone) return;
        const model = (this.model = cloneSkinned(gltf.scene));
        model.scale.setScalar(SCALE);
        model.rotation.y = Math.PI; // glTF models face +Z; the game's forward is -Z
        this.mats = [];
        model.traverse((o) => {
          if (o.isMesh) {
            const m = toonMaterial({ map: o.material.map || null, color: 0xffffff });
            applyCrewLook(m, game.world.env.uniforms);
            if (ink) markParts(o), oneInk(m, ink);
            this.mats.push(m);
            o.material = m;
            o.frustumCulled = false;
            o.layers.enable(HERO_LAYER);
          }
          if (o.name === 'hand_r') this.hand = o;
        });
        this.outline = addOutline(model, av.outlineInk, 0.6);
        this.outline.uniforms.uPush.value = 0.16;
        this.mixer = new THREE.AnimationMixer(model);
        this.actions = {};
        for (const n of ['Idle_Loop', 'Swing_R', 'Dance_Loop']) {
          const c = av.clips.find((q) => q.name === n);
          if (c) this.actions[n] = this.mixer.clipAction(c);
        }
        this._play(this.idle || 'Idle_Loop');
        this.mixer.update(0); // never a frame of the rest pose
        this.root.add(model);
      },
      (e) => console.warn('a figure failed to load:', body, e),
    );
  }

  /** A ribbon hanging behind the hand for a moment, narrowing as it goes. */
  _trail(ink) {
    const geo = new THREE.BufferGeometry(),
      idx = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(idx);
    this.trail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: ink, side: THREE.DoubleSide, fog: false }));
    this.trail.frustumCulled = false;
    this.trail.visible = false;
    this.trailPts = [];
    this.trailT = 0;
    this.group.add(this.trail);
  }
  _trailUpdate(cam, at, on, dt) {
    const P = this.trailPts;
    this.trailT += dt;
    if (on && this.trailT > 0.05) {
      this.trailT = 0;
      P.unshift({ p: at.clone(), age: 0 });
      if (P.length > TRAIL) P.pop();
    }
    for (const q of P) q.age += dt;
    while (P.length && P[P.length - 1].age > TRAIL_LIFE) P.pop();
    this.trail.visible = P.length > 2;
    if (!this.trail.visible) return;
    const pos = this.trail.geometry.attributes.position,
      a = pos.array,
      e = P.length - 1;
    for (let i = 0; i < TRAIL; i++) {
      const q = P[Math.min(i, e)];
      _d.copy(P[Math.max(0, Math.min(i, e) - 1)].p).sub(P[Math.min(i + 1, e)].p);
      if (_d.lengthSq() < 1e-6) _d.set(0, 1, 0);
      _x.copy(cam.position).sub(q.p).cross(_d).normalize();
      const w = 0.032 * (1 - q.age / TRAIL_LIFE) * (i <= e ? 1 : 0);
      a.set([q.p.x + _x.x * w, q.p.y + _x.y * w, q.p.z + _x.z * w, q.p.x - _x.x * w, q.p.y - _x.y * w, q.p.z - _x.z * w], i * 6);
    }
    pos.needsUpdate = true;
  }

  _play(name) {
    const a = this.actions[name];
    if (!a || this.now === a) return;
    a.reset().play();
    if (this.now) a.crossFadeFrom(this.now, 0.2, false);
    this.now = a;
  }

  /**
   * Stand at `pos` (the feet) facing (dirX, dirZ), or, with an `anchor`, hang from it on a line: `phase` (0 to 1) is how
   * far through the swing they are.
   */
  update(cam, pos, anchor, dirX = 0, dirZ = 0, dt = 1 / 60, phase = 0) {
    this.root.position.copy(pos);
    if (dirX || dirZ) {
      const to = Math.atan2(-dirX, -dirZ),
        d = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw));
      this.yaw += this.placed ? d * Math.min(1, dt * 8) : d;
      this.placed = true;
    }
    // on the line the body tips the way a pendulum does: back on the way down, forward as it comes up
    this.lean += ((anchor ? (phase - 0.5) * 1.1 : 0) - this.lean) * Math.min(1, dt * 10);
    this.root.rotation.set(this.lean, this.yaw, 0, 'YXZ');
    if (this.mixer) {
      this._play(anchor ? 'Swing_R' : this.idle || 'Idle_Loop');
      const sw = this.actions.Swing_R;
      if (anchor && sw) sw.timeScale = 0;
      if (anchor && sw) sw.time = Math.min(0.999, Math.max(0, phase)) * sw.getClip().duration;
      this.mixer.update(dt);
      this.outline.uniforms.uColor.value.set(this.game.avatar.outlineInk);
    }
    if (this.hand) {
      this.root.updateMatrixWorld(true);
      this.hand.getWorldPosition(_h);
    } else _h.set(pos.x, pos.y + 1.5, pos.z);
    this.line.visible = !!anchor;
    this.foot.visible = !anchor;
    this.foot.position.set(pos.x, pos.y + 0.05, pos.z);
    if (anchor) {
      const ay = _z.copy(anchor).sub(_h),
        L = ay.length() || 1;
      ay.divideScalar(L);
      const ax = _x.copy(cam.position).sub(_h).cross(ay).normalize();
      this.line.matrix
        .makeBasis(ax, ay, _d.copy(ax).cross(ay))
        .scale(_s.set(1, L, 1))
        .setPosition(_h);
    }
    if (this.trail) this._trailUpdate(cam, _h, !!anchor, dt);
  }

  dispose() {
    this.gone = true;
    this.game.scene.remove(this.group);
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.model);
    }
    for (const m of this.mats || []) m.dispose();
    this.foot.geometry.dispose();
    this.foot.material.dispose();
    this.outline?.dispose();
    this.line.geometry.dispose();
    this.lineMat.dispose();
    if (this.trail) {
      this.trail.geometry.dispose();
      this.trail.material.dispose();
    }
  }
}
