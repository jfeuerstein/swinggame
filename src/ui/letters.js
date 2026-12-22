// Lettering in the world, in one voice with the interface: heavy Archivo capitals, pale, cut round with the courier's own
// dark line.
//   sound effects   a word that stamps in beside the hero on a big moment (a heavy landing, a drone knocked down) and
//                   hangs for a beat
//   title cards     a neighbourhood's name set large across the skyline when the hero first reaches it
// The words are drawn once into canvas textures and kept.
import * as THREE from 'three';
import { INK, keepColour } from '../core/toon.js';

const _v = new THREE.Vector3(),
  _f = new THREE.Vector3(),
  _u = new THREE.Vector3(),
  _r = new THREE.Vector3();
const FACE = '900 64px Archivo';

/** A word drawn into a texture of its own: `rule` sets a bar of colour under it (a title card's). */
function letterTexture(text, { fill = INK.paper, rule = '', w = 512, h = 160, size = 120 }) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'),
    font = (s) => (g.font = `900 ${s}px Archivo, "Arial Black", Arial, sans-serif`);
  if ('fontStretch' in g) g.fontStretch = 'expanded';
  let s = size;
  font(s);
  while (g.measureText(text).width > w - 40 && s > 20) font((s -= 3));
  const y = h / 2 - (rule ? 10 : 0),
    tw = g.measureText(text).width;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = INK.ink;
  g.lineWidth = Math.max(8, s * 0.14);
  if (rule) {
    const bw = Math.min(tw, 180),
      by = y + s * 0.5 + 8;
    g.fillStyle = INK.ink;
    g.fillRect((w - bw) / 2 - 5, by - 5, bw + 10, 20);
    g.fillStyle = rule;
    g.fillRect((w - bw) / 2, by, bw, 10);
  }
  g.strokeText(text, w / 2, y);
  g.fillStyle = fill;
  g.fillText(text, w / 2, y);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / h };
}

// each moment has its own word (all original onomatopoeia), pale or in the interface's yellow.  Words are punctuation, not a running
// commentary: only the ones marked `key` are lettered (a heavy landing, a drone knocked down, a stain washed out, a
// flagship beaten) unless the player asks for everything (settings.hud 'full' sets `all`).  cd is how long (s) before the
// same word can be lettered again, and no two words land within GAP.
export const SFX = {
  catch: { text: 'TWANG!', fill: INK.gold, cd: 9 },
  release: { text: 'FWOOSH!', cd: 8 },
  dash: { text: 'VWOOM!', fill: INK.gold, cd: 6 },
  slam: { text: 'THOOM!', cd: 3, key: true },
  boss: { text: 'KA-BLAM!', fill: INK.gold, cd: 0, key: true },
  bail: { text: 'OOF!', cd: 2 },
  chain: { text: 'SNAP!', cd: 2.5 },
  bounce: { text: 'BWOMP!', cd: 2.5 },
  whip: { text: 'SHHWIP!', cd: 4 },
  honk: { text: 'HONK!', cd: 5 },
  flap: { text: 'FLAP-FLAP!', cd: 6 },
  stick: { text: 'KTHUNK!', cd: 3 },
  jib: { text: 'CREEAK!', cd: 6 },
  klonk: { text: 'KLONK!', cd: 0.6, key: true },
  splat: { text: 'SPLASH!', cd: 0, key: true },
};
const GAP = 2;

export class Letters {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.cache = new Map();
    this.live = [];
    this.on = true;
    this.all = false; // every word, or only the key ones
    this.still = false;
    this.cd = 0;
    this.wordCd = {};
    this.title = null;
    // a move cue on screen puts the title card away, so the sign over the hero is never read through a place name
    this.dimTitle = false;
    this.titleK = 1;
    // words drawn before the lettering face has loaded would keep the fallback face: draw them again once it is in
    document.fonts?.load(FACE).then(
      () => this.cache.clear(),
      () => {},
    );
  }

  _tex(key, make) {
    let t = this.cache.get(key);
    if (!t) {
      t = make();
      this.cache.set(key, t);
    }
    return t;
  }

  _sprite(tex, depthTest) {
    const m = keepColour(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest, depthWrite: false, fog: false })); // held ground does not drain it
    const s = new THREE.Sprite(m);
    s.renderOrder = 21; // over the paper bursts (src/game/entities.js)
    s.frustumCulled = false;
    this.scene.add(s);
    return s;
  }

  /** A sound-effect word beside a point in the world (usually the hero). */
  sfx(kind, pos, scale = 1) {
    const d = SFX[kind];
    if (!d || !this.on || (!this.all && !d.key) || this.cd > 0 || (this.wordCd[kind] || 0) > 0) return;
    if (this.quietAt?.(pos.x, pos.z)) return; // no sound words lettered over a memorial or a burial ground
    this.cd = GAP;
    this.wordCd[kind] = d.cd;
    this.onWord?.();
    const { tex, aspect } = this._tex('sfx:' + kind, () => letterTexture(d.text, d));
    const sp = this._sprite(tex, false);
    // the word is lettered into the frame: it keeps its size on screen and its place beside the hero (pos is
    // usually the hero's live position) while the camera chases, drifting up a little as it hangs
    const side = Math.random() < 0.5 ? -1 : 1;
    sp.material.rotation = (Math.random() - 0.5) * 0.35;
    this.live.push({ sp, t: 0, life: 0.85, anchor: pos, at: pos.clone(), side, size: Math.min(scale, 1.3), aspect, title: false });
    this._frame(this.live[this.live.length - 1], 1);
    while (this.live.filter((l) => !l.title).length > 2) this._kill(this.live.find((l) => !l.title));
  }

  /** A neighbourhood's name lettered across the skyline ahead of the camera. */
  titleCard(name, accent = INK.gold, force = false) {
    if (!this.on) return;
    // a banner is being read: the card waits (up to a few seconds) rather than lettering over it
    if (!force && this.busy?.()) {
      this.held = { name, accent, wait: 4 };
      return;
    }
    this.held = null;
    if (this.title) this._kill(this.title);
    const key = 'title:' + name + accent;
    const { tex, aspect } = this._tex(key, () => letterTexture(name.toUpperCase(), { rule: accent, w: 1024, h: 200, size: 118 }));
    const sp = this._sprite(tex, false);
    this.title = { sp, t: 0, life: 3.4, aspect, title: true };
    this._place(this.title, 1);
    this.live.push(this.title);
    if (this.cache.size > 40) {
      for (const [k, v] of this.cache)
        if (k.startsWith('title:') && k !== key) {
          v.tex.dispose();
          this.cache.delete(k);
          break;
        }
    }
  }

  /** Places a sound-effect word in the frame: beside its anchor, a fixed share of the screen wide. */
  _frame(l, pop) {
    const cam = this.camera;
    if (l.anchor.distanceToSquared(l.at) < 400) l.at.copy(l.anchor); // a respawn or a teleport leaves the word where it was
    cam.updateMatrixWorld();
    _r.set(1, 0, 0).applyQuaternion(cam.quaternion);
    _v.copy(l.at).project(cam);
    const x0 = _v.x;
    _v.copy(l.at).add(_r).project(cam);
    const perM = Math.max(Math.abs(_v.x - x0), 1e-4); // screen widths (NDC, 2 = the whole width) per metre
    const w = (l.size / perM) * pop;
    // beside the hero, and all of it on the screen
    const room = Math.max(0, 0.96 - l.size / 2),
      x = Math.max(-room, Math.min(room, x0 + l.side * 0.36));
    l.sp.position.copy(l.at).addScaledVector(_r, (x - x0) / perM);
    l.sp.position.y += (0.5 + 0.12 * Math.min(1, l.t / l.life)) / perM;
    l.sp.scale.set(w, w / l.aspect, 1);
  }

  /** Places a title card far off in the frame, a little above the middle (clear of the hero, the captions
   *  and the minimap), rising slowly as it hangs. */
  _place(l, pop) {
    const cam = this.camera,
      d = 420;
    cam.updateMatrixWorld();
    _f.set(0, 0.1 + 0.05 * (l.t / l.life), 0.5)
      .unproject(cam)
      .sub(cam.position)
      .normalize();
    l.sp.position.copy(cam.position).addScaledVector(_f, d);
    _v.copy(l.sp.position).project(cam);
    const x0 = _v.x;
    _r.set(1, 0, 0).applyQuaternion(cam.quaternion);
    _v.copy(l.sp.position).add(_r).project(cam);
    const w = (1.5 / Math.max(Math.abs(_v.x - x0), 1e-6)) * pop; // three quarters of the frame's width
    l.sp.scale.set(w, w / l.aspect, 1);
  }

  _kill(l) {
    if (!l) return;
    this.scene.remove(l.sp);
    l.sp.material.dispose();
    this.live = this.live.filter((x) => x !== l);
    if (this.title === l) this.title = null;
  }

  update(dt) {
    this.cd -= dt;
    if (this.held && ((this.held.wait -= dt) <= 0 || !this.busy?.())) {
      const h = this.held;
      this.held = null;
      this.titleCard(h.name, h.accent, true);
    }
    for (const k in this.wordCd) this.wordCd[k] -= dt;
    this.titleK += ((this.dimTitle ? 0 : 1) - this.titleK) * Math.min(1, dt * 8);
    for (const l of [...this.live]) {
      l.t += dt;
      if (l.t >= l.life) {
        this._kill(l);
        continue;
      }
      // stamp in (overshoot and settle), hang, then go
      const t = l.t,
        pop = this.still ? 1 : t < 0.07 ? 0.45 + (t / 0.07) * 0.8 : t < 0.15 ? 1.25 - ((t - 0.07) / 0.08) * 0.25 : 1;
      if (l.title) this._place(l, pop);
      else this._frame(l, pop);
      const out = l.title ? 0.5 : 0.22;
      l.sp.material.opacity = Math.min(1, (l.life - t) / out) * (l.title ? this.titleK : 1);
    }
  }

  clear() {
    this.held = null;
    for (const l of [...this.live]) this._kill(l);
  }
}
