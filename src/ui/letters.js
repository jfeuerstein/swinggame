// Lettering in the world, the way a comic film letters its frames:
//   sound effects   a hand-lettered word that stamps in beside the hero on a big moment (a hard catch, a perfect
//                   release, a strike, a heavy landing) and hangs for a beat
//   title cards     a neighbourhood's name lettered huge across the skyline when the hero first reaches it
// The words are drawn once into canvas textures with the game's lettering face and kept.
import * as THREE from 'three';
import { INK, keepComic } from '../core/toon.js';

const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3();

function letterTexture(text, { fill, shade, w = 512, h = 192, size = 150, font = 'Letter, Impact, sans-serif', depth = 9 }) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  let s = size; g.font = `${s}px ${font}`;
  while (g.measureText(text).width > w - 48 && s > 20) { s -= 4; g.font = `${s}px ${font}`; }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const x = w / 2, y = h / 2 + s * 0.04;
  // the block: the letters pulled back in a darker ink, then outlined and filled
  g.fillStyle = INK.ink;
  for (let i = depth; i >= 1; i--) g.fillText(text, x + i * 1.4, y + i * 1.4);
  g.fillStyle = shade; g.fillText(text, x + 3, y + 3);
  g.lineWidth = Math.max(8, s * 0.1); g.strokeStyle = INK.ink; g.strokeText(text, x, y);
  const gr = g.createLinearGradient(0, y - s / 2, 0, y + s / 2);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.18, fill); gr.addColorStop(1, fill);
  g.fillStyle = gr; g.fillText(text, x, y);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / h };
}

// each moment has its own word and colours (all original onomatopoeia)
export const SFX = {
  catch: { text: 'TWANG!', fill: '#ffe14a', shade: '#e8452c' },
  release: { text: 'FWOOSH!', fill: '#7fe8ff', shade: '#ff3d7f' },
  dash: { text: 'VWOOM!', fill: '#ff8fc8', shade: '#3fd0c9' },
  strike: { text: 'KRAK!', fill: '#ffe14a', shade: '#ff3d7f' },
  slam: { text: 'THOOM!', fill: '#f6ead0', shade: '#e8452c' },
  boss: { text: 'KA-BLAM!', fill: '#ffb02e', shade: '#e8452c' },
  bail: { text: 'OOF!', fill: '#f6ead0', shade: '#7a8aa8' },
  chain: { text: 'SNAP!', fill: '#7fdca4', shade: '#2f6be0' },
};

export class Letters {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.cache = new Map(); this.live = []; this.on = true; this.still = false;
    this.cd = 0; this.wordCd = {};
    this.title = null;
    // words drawn before the lettering face has loaded would keep the fallback face: draw them again once it is in
    document.fonts?.load('64px Letter').then(() => this.cache.clear(), () => {});
  }

  _tex(key, make) { let t = this.cache.get(key); if (!t) { t = make(); this.cache.set(key, t); } return t; }

  _sprite(tex, depthTest) {
    const m = keepComic(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest, depthWrite: false, fog: false }));       // lettering is the comic's, not the district's
    const s = new THREE.Sprite(m); s.renderOrder = 9; s.frustumCulled = false;
    this.scene.add(s);
    return s;
  }

  /** A sound-effect word beside a point in the world (usually the hero). */
  sfx(kind, pos, scale = 1) {
    const d = SFX[kind];
    if (!d || !this.on || this.cd > 0 || (this.wordCd[kind] || 0) > 0) return;
    if (this.quietAt?.(pos.x, pos.z)) return;                    // no sound words lettered over a memorial or a burial ground
    this.cd = 0.3; this.wordCd[kind] = 1.1;
    const { tex, aspect } = this._tex('sfx:' + kind, () => letterTexture(d.text, d));
    const sp = this._sprite(tex, false);
    // the word is lettered into the frame: it keeps its size on screen and its place beside the hero (pos is
    // usually the hero's live position) while the camera chases, drifting up a little as it hangs
    const side = Math.random() < 0.5 ? -1 : 1;
    sp.material.rotation = (Math.random() - 0.5) * 0.35;
    this.live.push({ sp, t: 0, life: 0.85, anchor: pos, at: pos.clone(), side, size: Math.min(scale, 1.3), aspect, title: false });
    this._frame(this.live[this.live.length - 1], 1);
    while (this.live.filter((l) => !l.title).length > 4) this._kill(this.live.find((l) => !l.title));
  }

  /** A neighbourhood's name lettered across the skyline ahead of the camera. */
  titleCard(name, accent = '#ffe14a', force = false) {
    if (!this.on) return;
    // a printed banner is being read: the card waits (up to a few seconds) rather than lettering over it
    if (!force && this.busy?.()) { this.held = { name, accent, wait: 4 }; return; }
    this.held = null;
    if (this.title) this._kill(this.title);
    const key = 'title:' + name + accent;
    const { tex, aspect } = this._tex(key, () => letterTexture(name.toUpperCase(), { fill: '#f6ead0', shade: accent, w: 1024, h: 200, size: 170, depth: 12 }));
    const sp = this._sprite(tex, false);
    this.title = { sp, t: 0, life: 3.4, aspect, title: true };
    this._place(this.title, 1);
    this.live.push(this.title);
    if (this.cache.size > 40) { for (const [k, v] of this.cache) if (k.startsWith('title:') && k !== key) { v.tex.dispose(); this.cache.delete(k); break; } }
  }

  /** Places a sound-effect word in the frame: beside its anchor, a fixed share of the screen wide. */
  _frame(l, pop) {
    const cam = this.camera;
    if (l.anchor.distanceToSquared(l.at) < 400) l.at.copy(l.anchor);         // a respawn or a teleport leaves the word where it was
    cam.updateMatrixWorld();
    _r.set(1, 0, 0).applyQuaternion(cam.quaternion);
    _v.copy(l.at).project(cam); const x0 = _v.x;
    _v.copy(l.at).add(_r).project(cam);
    const perM = Math.max(Math.abs(_v.x - x0), 1e-4);         // screen widths (NDC, 2 = the whole width) per metre
    const w = (l.size / perM) * pop;
    l.sp.position.copy(l.at).addScaledVector(_r, (l.side * 0.36) / perM);
    l.sp.position.y += (0.5 + 0.12 * Math.min(1, l.t / l.life)) / perM;
    l.sp.scale.set(w, w / l.aspect, 1);
  }

  /** Places a title card far off in the frame, a little above the middle (clear of the hero, the captions
   *  and the minimap), rising slowly as it hangs. */
  _place(l, pop) {
    const cam = this.camera, d = 420;
    cam.updateMatrixWorld();
    _f.set(0, 0.1 + 0.05 * (l.t / l.life), 0.5).unproject(cam).sub(cam.position).normalize();
    l.sp.position.copy(cam.position).addScaledVector(_f, d);
    _v.copy(l.sp.position).project(cam); const x0 = _v.x;
    _r.set(1, 0, 0).applyQuaternion(cam.quaternion);
    _v.copy(l.sp.position).add(_r).project(cam);
    const w = (1.5 / Math.max(Math.abs(_v.x - x0), 1e-6)) * pop;      // three quarters of the frame's width
    l.sp.scale.set(w, w / l.aspect, 1);
  }

  _kill(l) {
    if (!l) return;
    this.scene.remove(l.sp); l.sp.material.dispose();
    this.live = this.live.filter((x) => x !== l);
    if (this.title === l) this.title = null;
  }

  update(dt) {
    this.cd -= dt;
    if (this.held && ((this.held.wait -= dt) <= 0 || !this.busy?.())) { const h = this.held; this.held = null; this.titleCard(h.name, h.accent, true); }
    for (const k in this.wordCd) this.wordCd[k] -= dt;
    for (const l of [...this.live]) {
      l.t += dt;
      if (l.t >= l.life) { this._kill(l); continue; }
      // stamp in (overshoot and settle), hang, then go
      const t = l.t, pop = this.still ? 1 : t < 0.07 ? 0.45 + (t / 0.07) * 0.8 : t < 0.15 ? 1.25 - ((t - 0.07) / 0.08) * 0.25 : 1;
      if (l.title) this._place(l, pop);
      else this._frame(l, pop);
      const out = l.title ? 0.5 : 0.22;
      l.sp.material.opacity = Math.min(1, (l.life - t) / out);
    }
  }

  clear() { this.held = null; for (const l of [...this.live]) this._kill(l); }
}
