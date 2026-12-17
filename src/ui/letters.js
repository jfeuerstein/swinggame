// Lettering in the world, the way a comic film letters its frames:
//   sound effects   a hand-lettered word that stamps in beside the hero on a big moment (a hard catch, a perfect
//                   release, a strike, a heavy landing) and hangs for a beat
//   title cards     a neighbourhood's name lettered huge across the skyline when the hero first reaches it
// The words are drawn once into canvas textures and kept.  Where the city is printed in a district's medium the
// lettering is that medium's too (Downtown's is marker on packing tape); everywhere else it is the comic's.
import * as THREE from 'three';
import { INK, keepComic } from '../core/toon.js';
import { mulberry32, hashStr } from '../core/util.js';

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

// ---------------------------------------------------------------------------------------- medium lettering
// Each medium letters its words its own way.  A style takes the text and the canvas size and returns a canvas;
// media without one yet fall back to the comic's block letters.

/** A strip of brown packing tape with torn ends, a sheen and a soft shadow, drawn centred at (cx, cy). */
function tapeStrip(g, cx, cy, w, h, rot, rnd, speckle = 0) {
  const hw = w / 2, hh = h / 2, teeth = Math.max(5, Math.round(h / 9));
  const path = () => {
    g.beginPath(); g.moveTo(-hw, -hh); g.lineTo(hw, -hh);
    for (let i = 1; i <= teeth; i++) g.lineTo(hw + (i % 2 ? 1 : -1) * (3 + rnd() * 6), -hh + (h * i) / teeth);
    g.lineTo(-hw, hh);
    for (let i = teeth - 1; i >= 0; i--) g.lineTo(-hw + (i % 2 ? 1 : -1) * (3 + rnd() * 6), -hh + (h * i) / teeth);
    g.closePath();
  };
  g.save(); g.translate(cx, cy); g.rotate(rot);
  g.save(); g.translate(4, 6); path(); g.fillStyle = 'rgba(0,0,0,0.32)'; g.fill(); g.restore();          // lifted off the page a little
  path(); g.fillStyle = 'rgba(200,180,138,0.96)'; g.fill();
  g.save(); g.clip();
  g.fillStyle = 'rgba(255,246,220,0.3)'; g.fillRect(-hw - 12, -hh + h * 0.1, w + 24, h * 0.14);           // the sheen down the tape
  g.strokeStyle = 'rgba(110,86,48,0.2)'; g.lineWidth = 1;
  for (let i = 0; i < 12; i++) { const y = -hh + rnd() * h; g.beginPath(); g.moveTo(-hw - 10, y); g.lineTo(hw + 10, y + (rnd() - 0.5) * 3); g.stroke(); }
  g.fillStyle = 'rgba(17,17,17,0.55)';                                                                    // toner speckle from the copier
  for (let i = 0; i < speckle; i++) { const r = rnd() < 0.85 ? 0.8 + rnd() * 0.9 : 1.8 + rnd() * 1.6; g.beginPath(); g.arc(-hw + rnd() * w, -hh + rnd() * h, r, 0, 6.283); g.fill(); }
  g.restore(); g.restore();
}

/** A staple across the end of a strip of tape. */
function staple(g, x, y, rot) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(-13, -1, 28, 5);
  g.fillStyle = '#c9ccd1'; g.fillRect(-14, -3, 28, 4); g.fillStyle = '#6c7078'; g.fillRect(-14, 0, 28, 1.2);
  g.restore();
}

/** Downtown: words written in black marker on packing tape, a fluoro pink copy slipped out of register behind. */
function photocopyLetters(text, { w, h, size, title = false }) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), rnd = mulberry32(hashStr(text + w));
  const font = (px) => `${px}px Marker, 'Permanent Marker', 'Comic Sans MS', cursive`;
  let s = Math.round(size * 0.82); g.font = font(s);
  while (g.measureText(text).width > w - (title ? 150 : 100) && s > 18) { s -= 3; g.font = font(s); }
  const tw = g.measureText(text).width, rot = (rnd() - 0.5) * (title ? 0.03 : 0.08);
  const cx = w / 2, cy = h / 2;
  tapeStrip(g, cx, cy + 2, tw + (title ? 120 : 70), Math.min(h - 26, s * 1.22), rot, rnd, Math.round(tw / 6));
  if (title) { staple(g, cx - tw / 2 - 40, cy - s * 0.2, 1.45 + rot); staple(g, cx + tw / 2 + 40, cy + s * 0.15, -1.5 + rot); }
  g.save(); g.translate(cx, cy); g.rotate(rot);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const y = s * 0.06;
  g.fillStyle = '#FF3EA5'; g.fillText(text, 5, y + 4);                                                     // the pink pass, off register
  g.fillStyle = '#111111'; g.fillText(text, 0, y);
  g.strokeStyle = 'rgba(17,17,17,0.5)'; g.lineWidth = 1.6; g.strokeText(text, 0.6, y + 0.4);                // marker bleeding into the tape
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / h };
}

export const LETTERING = { photocopy: photocopyLetters };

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
    for (const f of ['64px Letter', '64px Marker']) document.fonts?.load(f).then(() => this.cache.clear(), () => {});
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
    const style = LETTERING[this.mediumAt?.(pos.x, pos.z)];
    const { tex, aspect } = this._tex('sfx:' + kind + (style ? ':' + this.mediumAt(pos.x, pos.z) : ''), () => style ? style(d.text, { w: 512, h: 192, size: 150 }) : letterTexture(d.text, d));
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
  titleCard(name, accent = '#ffe14a', force = false, at = null) {
    if (!this.on) return;
    // a printed banner is being read: the card waits (up to a few seconds) rather than lettering over it
    if (!force && this.busy?.()) { this.held = { name, accent, wait: 4, at }; return; }
    this.held = null;
    if (this.title) this._kill(this.title);
    const medium = at && this.mediumAt?.(at.x, at.z), style = LETTERING[medium];
    const key = 'title:' + name + accent + (style ? ':' + medium : '');
    const { tex, aspect } = this._tex(key, () => style ? style(name.toUpperCase(), { w: 1024, h: 220, size: 170, title: true }) : letterTexture(name.toUpperCase(), { fill: '#f6ead0', shade: accent, w: 1024, h: 200, size: 170, depth: 12 }));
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
    if (this.held && ((this.held.wait -= dt) <= 0 || !this.busy?.())) { const h = this.held; this.held = null; this.titleCard(h.name, h.accent, true, h.at); }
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
