// Lettering in the world, the way a comic film letters its frames:
//   sound effects   a hand-lettered word that stamps in beside the hero on a big moment (a hard catch, a perfect
//                   release, a heavy landing) and hangs for a beat
//   title cards     a neighbourhood's name lettered huge across the skyline when the hero first reaches it
// The words are drawn once into canvas textures and kept.  Where the city is printed in a district's medium the
// lettering is that medium's too: banknote capitals in a cartouche in FiDi, marker on packing tape Downtown, the
// comic's letters pulled as a screen print in Chelsea, Deco capitals in Midtown that turn to neon tubes after dark,
// brush lettering over a watercolour wash uptown, wood type and carved blocks in Harlem & The Heights; everywhere else
// it is the comic's.
import * as THREE from 'three';
import { INK, keepComic } from '../core/toon.js';
import { mulberry32, hashStr } from '../core/util.js';

const _v = new THREE.Vector3(),
  _f = new THREE.Vector3(),
  _u = new THREE.Vector3(),
  _r = new THREE.Vector3();

function letterTexture(text, { fill, shade, w = 512, h = 192, size = 150, font = 'Letter, Impact, sans-serif', depth = 9 }) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  let s = size;
  g.font = `${s}px ${font}`;
  while (g.measureText(text).width > w - 48 && s > 20) {
    s -= 4;
    g.font = `${s}px ${font}`;
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const x = w / 2,
    y = h / 2 + s * 0.04;
  // the block: the letters pulled back in a darker ink, then outlined and filled
  g.fillStyle = INK.ink;
  for (let i = depth; i >= 1; i--) g.fillText(text, x + i * 1.4, y + i * 1.4);
  g.fillStyle = shade;
  g.fillText(text, x + 3, y + 3);
  g.lineWidth = Math.max(8, s * 0.1);
  g.strokeStyle = INK.ink;
  g.strokeText(text, x, y);
  const gr = g.createLinearGradient(0, y - s / 2, 0, y + s / 2);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.18, fill);
  gr.addColorStop(1, fill);
  g.fillStyle = gr;
  g.fillText(text, x, y);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / h };
}

// ---------------------------------------------------------------------------------------- medium lettering
// Each medium letters its words its own way.  A style takes the text and the canvas size and returns a canvas;
// media without one yet fall back to the comic's block letters.

/** A strip of brown packing tape with torn ends, a sheen and a soft shadow, drawn centred at (cx, cy). */
function tapeStrip(g, cx, cy, w, h, rot, rnd, speckle = 0) {
  const hw = w / 2,
    hh = h / 2,
    teeth = Math.max(5, Math.round(h / 9));
  const path = () => {
    g.beginPath();
    g.moveTo(-hw, -hh);
    g.lineTo(hw, -hh);
    for (let i = 1; i <= teeth; i++) g.lineTo(hw + (i % 2 ? 1 : -1) * (3 + rnd() * 6), -hh + (h * i) / teeth);
    g.lineTo(-hw, hh);
    for (let i = teeth - 1; i >= 0; i--) g.lineTo(-hw + (i % 2 ? 1 : -1) * (3 + rnd() * 6), -hh + (h * i) / teeth);
    g.closePath();
  };
  g.save();
  g.translate(cx, cy);
  g.rotate(rot);
  g.save();
  g.translate(4, 6);
  path();
  g.fillStyle = 'rgba(0,0,0,0.32)';
  g.fill();
  g.restore(); // lifted off the page a little
  path();
  g.fillStyle = 'rgba(200,180,138,0.96)';
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = 'rgba(255,246,220,0.3)';
  g.fillRect(-hw - 12, -hh + h * 0.1, w + 24, h * 0.14); // the sheen down the tape
  g.strokeStyle = 'rgba(110,86,48,0.2)';
  g.lineWidth = 1;
  for (let i = 0; i < 12; i++) {
    const y = -hh + rnd() * h;
    g.beginPath();
    g.moveTo(-hw - 10, y);
    g.lineTo(hw + 10, y + (rnd() - 0.5) * 3);
    g.stroke();
  }
  g.fillStyle = 'rgba(17,17,17,0.55)'; // toner speckle from the copier
  for (let i = 0; i < speckle; i++) {
    const r = rnd() < 0.85 ? 0.8 + rnd() * 0.9 : 1.8 + rnd() * 1.6;
    g.beginPath();
    g.arc(-hw + rnd() * w, -hh + rnd() * h, r, 0, 6.283);
    g.fill();
  }
  g.restore();
  g.restore();
}

/** A staple across the end of a strip of tape. */
function staple(g, x, y, rot) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(-13, -1, 28, 5);
  g.fillStyle = '#c9ccd1';
  g.fillRect(-14, -3, 28, 4);
  g.fillStyle = '#6c7078';
  g.fillRect(-14, 0, 28, 1.2);
  g.restore();
}

/** Downtown: words written in black marker on packing tape, a fluoro pink copy slipped out of register behind. */
function photocopyLetters(text, { w, h, size, title = false }) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'),
    rnd = mulberry32(hashStr(text + w));
  const font = (px) => `${px}px Marker, 'Permanent Marker', 'Comic Sans MS', cursive`;
  let s = Math.round(size * 0.82);
  g.font = font(s);
  while (g.measureText(text).width > w - (title ? 150 : 100) && s > 18) {
    s -= 3;
    g.font = font(s);
  }
  const tw = g.measureText(text).width,
    rot = (rnd() - 0.5) * (title ? 0.03 : 0.08);
  const cx = w / 2,
    cy = h / 2;
  tapeStrip(g, cx, cy + 2, tw + (title ? 120 : 70), Math.min(h - 26, s * 1.22), rot, rnd, Math.round(tw / 6));
  if (title) {
    staple(g, cx - tw / 2 - 40, cy - s * 0.2, 1.45 + rot);
    staple(g, cx + tw / 2 + 40, cy + s * 0.15, -1.5 + rot);
  }
  g.save();
  g.translate(cx, cy);
  g.rotate(rot);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const y = s * 0.06;
  g.fillStyle = '#FF3EA5';
  g.fillText(text, 5, y + 4); // the pink pass, off register
  g.fillStyle = '#111111';
  g.fillText(text, 0, y);
  g.strokeStyle = 'rgba(17,17,17,0.5)';
  g.lineWidth = 1.6;
  g.strokeText(text, 0.6, y + 0.4); // marker bleeding into the tape
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / h };
}

/** A guilloche rosette: a few spirograph loops laid over each other, as on a note's corners. */
export function rosette(g, cx, cy, R, colour, loops = 3, lw = 1.2) {
  g.save();
  g.strokeStyle = colour;
  g.lineWidth = lw;
  g.lineJoin = 'round';
  for (let k = 0; k < loops; k++) {
    const r = R * (0.23 + k * 0.035),
      d = R * (0.62 - k * 0.06),
      q = R - r;
    g.beginPath();
    for (let i = 0; i <= 720; i++) {
      const t = (i / 720) * 6.283 * 7 + k * 0.21;
      g.lineTo(cx + q * Math.cos(t) + d * Math.cos((q / r) * t), cy + q * Math.sin(t) - d * Math.sin((q / r) * t));
    }
    g.stroke();
  }
  g.restore();
}

/** Fills `text` at (x, y) with fine ruled lines in `colour` instead of solid ink (an engraved shadow). */
function ruledText(g, text, x, y, colour, pitch = 3.2, weight = 1.3) {
  const c = document.createElement('canvas');
  c.width = g.canvas.width;
  c.height = g.canvas.height;
  const o = c.getContext('2d');
  o.font = g.font;
  o.textAlign = g.textAlign;
  o.textBaseline = g.textBaseline;
  o.setTransform(g.getTransform());
  o.fillStyle = '#000';
  o.fillText(text, x, y);
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.globalCompositeOperation = 'source-in';
  o.fillStyle = colour;
  for (let yy = 0; yy < c.height; yy += pitch) o.fillRect(0, yy, c.width, weight);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(c, 0, 0);
  g.restore();
}

/** FiDi: banknote capitals in intaglio green with a ruled shadow; title cards sit in a cartouche between rosettes. */
function engravedLetters(text, { w, h, size, title = false }) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'),
    GREEN = '#1F4D3A',
    CREAM = '#F2EAD3',
    GOLD = '#C9A44C',
    VERM = '#B5372C';
  const font = (px) => `${px}px Banknote, Cinzel, 'Times New Roman', serif`;
  let s = Math.round(size * (title ? 0.62 : 0.66));
  g.font = font(s);
  const room = title ? w - 330 : w - 60;
  while (g.measureText(text).width > room && s > 18) {
    s -= 3;
    g.font = font(s);
  }
  const tw = g.measureText(text).width,
    cx = w / 2,
    cy = h / 2;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (title) {
    // the cartouche: cream bond, a double rule, a gold hairline, rosettes at the ends and a serial
    const bw = tw + 250,
      bh = Math.min(h - 16, s * 1.75),
      x0 = cx - bw / 2,
      y0 = cy - bh / 2;
    const shape = (inset) => {
      const r = bh / 2 - inset;
      g.beginPath();
      g.moveTo(x0 + r + inset, y0 + inset);
      g.lineTo(x0 + bw - r - inset, y0 + inset);
      g.arc(x0 + bw - r - inset, cy, r, -1.5708, 1.5708);
      g.lineTo(x0 + r + inset, y0 + bh - inset);
      g.arc(x0 + r + inset, cy, r, 1.5708, 4.7124);
      g.closePath();
    };
    g.save();
    g.translate(5, 7);
    shape(0);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fill();
    g.restore();
    shape(0);
    g.fillStyle = CREAM;
    g.fill();
    g.save();
    shape(0);
    g.clip();
    g.strokeStyle = 'rgba(31,77,58,0.13)';
    g.lineWidth = 1; // a ruled tint behind
    for (let yy = y0; yy < y0 + bh; yy += 3) {
      g.beginPath();
      g.moveTo(x0, yy);
      g.lineTo(x0 + bw, yy);
      g.stroke();
    }
    g.restore();
    shape(5);
    g.strokeStyle = GREEN;
    g.lineWidth = 4;
    g.stroke();
    shape(12);
    g.strokeStyle = GOLD;
    g.lineWidth = 1.5;
    g.stroke();
    for (const sx of [-1, 1]) {
      const rx = cx + sx * (bw / 2 - bh / 2);
      rosette(g, rx, cy, bh * 0.36, GREEN, 3, 1.3);
      rosette(g, rx, cy, bh * 0.2, VERM, 2, 1);
    }
  }
  const y = cy + s * 0.04;
  ruledText(g, text, cx + s * 0.06, y + s * 0.07, GREEN); // the engraved shadow
  if (!title) {
    g.lineJoin = 'round';
    g.lineWidth = Math.max(6, s * 0.12);
    g.strokeStyle = CREAM;
    g.strokeText(text, cx, y);
  }
  g.fillStyle = GREEN;
  g.fillText(text, cx, y);
  // fine cream hairlines cut across the capitals, as a die cuts them
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(242,234,211,0.28)';
  for (let yy = cy - s; yy < cy + s; yy += 4.5) g.fillRect(0, yy, w, 1);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / h };
}

/** Midtown: Deco capitals in gold by day; by night the same capitals bent as glowing tubes. */
const TUBES = ['#FF2E4C', '#3CF2FF', '#FFB547'];
function neonLetters(text, { w, h, size, title = false, night = false }) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'),
    NAVY = '#0B1033',
    GOLD = '#D4AF37',
    LIME = '#E7DCC6';
  const font = (px) => `${px}px Deco, 'Poiret One', 'Century Gothic', sans-serif`;
  let s = Math.round(size * (title ? 0.7 : 0.78));
  g.font = font(s);
  while (g.measureText(text).width > w - (title ? 170 : 70) && s > 18) {
    s -= 3;
    g.font = font(s);
  }
  const tw = g.measureText(text).width,
    cx = w / 2,
    cy = h / 2,
    y = cy + s * 0.03;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  if (night) {
    const col = title ? TUBES[1] : TUBES[hashStr(text) % 3],
      frame = title ? TUBES[0] : null;
    const tube = (draw, colour, width) => {
      g.save();
      g.shadowColor = colour;
      g.shadowBlur = width * 3.2;
      g.strokeStyle = colour;
      g.fillStyle = colour;
      g.lineWidth = width;
      draw();
      draw();
      g.restore(); // the glow, twice over
      g.save();
      g.strokeStyle = colour;
      g.fillStyle = colour;
      g.lineWidth = width;
      draw();
      g.restore(); // the glass
      g.save();
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = width * 0.28;
      draw();
      g.restore(); // the hot core
    };
    if (frame) {
      const bw = tw + 110,
        bh = Math.min(h - 30, s * 1.45),
        r = 22;
      const box = () => {
        g.beginPath();
        g.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, r);
        g.stroke();
      };
      g.save();
      g.fillStyle = 'rgba(11,16,51,0.72)';
      g.beginPath();
      g.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, r);
      g.fill();
      g.restore(); // the raceway behind
      tube(box, frame, 5);
    }
    tube(
      () => {
        g.strokeText(text, cx, y);
        g.fillText(text, cx, y);
      },
      col,
      Math.max(3, s * 0.045),
    );
  } else {
    if (title) {
      // a stepped Deco plaque in limestone, sunburst rays behind the name
      const bw = tw + 120,
        bh = Math.min(h - 24, s * 1.45),
        x0 = cx - bw / 2,
        y0 = cy - bh / 2,
        st = 14;
      const plaque = (o) => {
        g.beginPath();
        g.moveTo(x0 + st * 2 + o, y0 + o);
        g.lineTo(x0 + bw - st * 2 - o, y0 + o);
        g.lineTo(x0 + bw - st * 2 - o, y0 + st + o);
        g.lineTo(x0 + bw - st - o, y0 + st + o);
        g.lineTo(x0 + bw - st - o, y0 + st * 2 + o);
        g.lineTo(x0 + bw - o, y0 + st * 2 + o);
        g.lineTo(x0 + bw - o, y0 + bh - st * 2 - o);
        g.lineTo(x0 + bw - st - o, y0 + bh - st * 2 - o);
        g.lineTo(x0 + bw - st - o, y0 + bh - st - o);
        g.lineTo(x0 + bw - st * 2 - o, y0 + bh - st - o);
        g.lineTo(x0 + bw - st * 2 - o, y0 + bh - o);
        g.lineTo(x0 + st * 2 + o, y0 + bh - o);
        g.lineTo(x0 + st * 2 + o, y0 + bh - st - o);
        g.lineTo(x0 + st + o, y0 + bh - st - o);
        g.lineTo(x0 + st + o, y0 + bh - st * 2 - o);
        g.lineTo(x0 + o, y0 + bh - st * 2 - o);
        g.lineTo(x0 + o, y0 + st * 2 + o);
        g.lineTo(x0 + st + o, y0 + st * 2 + o);
        g.lineTo(x0 + st + o, y0 + st + o);
        g.lineTo(x0 + st * 2 + o, y0 + st + o);
        g.closePath();
      };
      g.save();
      g.translate(6, 7);
      plaque(0);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fill();
      g.restore();
      plaque(0);
      g.fillStyle = LIME;
      g.fill();
      g.save();
      plaque(0);
      g.clip();
      g.strokeStyle = 'rgba(212,175,55,0.45)';
      g.lineWidth = 3;
      for (let i = 0; i < 26; i++) {
        const a = Math.PI + (i / 25) * Math.PI;
        g.beginPath();
        g.moveTo(cx, y0 + bh + 30);
        g.lineTo(cx + Math.cos(a) * bw, y0 + bh + 30 + Math.sin(a) * bw);
        g.stroke();
      }
      g.restore();
      plaque(6);
      g.strokeStyle = NAVY;
      g.lineWidth = 4;
      g.stroke();
      plaque(13);
      g.strokeStyle = GOLD;
      g.lineWidth = 2;
      g.stroke();
    }
    // Deco capitals: gold, built up from the face's hairline, with a stepped navy shadow and a navy keyline
    const k = s * 0.055;
    g.fillStyle = NAVY;
    g.strokeStyle = NAVY;
    g.lineWidth = k * 2.4;
    for (let i = 7; i >= 1; i--) {
      g.strokeText(text, cx + i * 1.6, y + i * 1.6);
      g.fillText(text, cx + i * 1.6, y + i * 1.6);
    }
    if (!title) {
      g.strokeStyle = LIME;
      g.lineWidth = k * 4.6;
      g.strokeText(text, cx, y);
    }
    g.strokeStyle = NAVY;
    g.lineWidth = k * 2.8;
    g.strokeText(text, cx, y);
    g.strokeStyle = GOLD;
    g.lineWidth = k;
    g.strokeText(text, cx, y);
    g.fillStyle = GOLD;
    g.fillText(text, cx, y);
    g.strokeStyle = 'rgba(255,244,200,0.7)';
    g.lineWidth = Math.max(1, k * 0.25);
    g.strokeText(text, cx - k * 0.2, y - k * 0.2); // a gilt highlight
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / h };
}
neonLetters.byNight = true;

/** Chelsea: the comic's own block letters pulled as a screen print.  A yellow plate, a magenta plate laid in Ben-Day
 *  dots and a thin cyan plate, each slipped a little off register, overprinting where they cross, under a black key
 *  that is in register.  Titles are printed on a poster sheet with crop and registration marks and a pencilled
 *  edition number. */
const PLATES = { c: '#00A7E1', m: '#E6007E', y: '#FFE600', k: '#1A1A1A', white: '#FAFAF7' };
function benDay(g, colour, pitch = 9, r = 2.6) {
  const t = document.createElement('canvas');
  t.width = t.height = pitch * 2;
  const q = t.getContext('2d');
  q.fillStyle = colour;
  for (const [x, y] of [
    [pitch / 2, pitch / 2],
    [pitch * 1.5, pitch * 1.5],
  ]) {
    q.beginPath();
    q.arc(x, y, r, 0, 6.283);
    q.fill();
  }
  return g.createPattern(t, 'repeat');
}
function regMark(g, x, y, r) {
  g.save();
  g.strokeStyle = PLATES.k;
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(x, y, r, 0, 6.283);
  g.stroke();
  g.beginPath();
  g.moveTo(x - r * 1.7, y);
  g.lineTo(x + r * 1.7, y);
  g.moveTo(x, y - r * 1.7);
  g.lineTo(x, y + r * 1.7);
  g.stroke();
  g.restore();
}
function silkscreenLetters(text, { w, h, size, title = false }) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'),
    rnd = mulberry32(hashStr(text + w));
  const font = (px) => `${px}px Letter, Impact, sans-serif`;
  let s = Math.round(size * (title ? 0.74 : 0.9));
  g.font = font(s);
  while (g.measureText(text).width > w - (title ? 170 : 64) && s > 18) {
    s -= 3;
    g.font = font(s);
  }
  const tw = g.measureText(text).width,
    cx = w / 2,
    cy = h / 2,
    y = cy + s * 0.05;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (title) {
    // the poster: a white sheet, a flat magenta block a few pixels off its own margin, a yellow block overprinted on
    // it (red where they cross), crop and registration marks, and the edition pencilled in the margin
    const bw = tw + 130,
      bh = Math.min(h - 18, s * 1.62),
      x0 = cx - bw / 2,
      y0 = cy - bh / 2;
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(x0 + 6, y0 + 7, bw, bh);
    g.fillStyle = PLATES.white;
    g.fillRect(x0, y0, bw, bh);
    g.fillStyle = PLATES.m;
    g.fillRect(x0 + 22, y0 + 14, bw - 40, bh - 30);
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = PLATES.y;
    g.fillRect(x0 + 30 + 4, y0 + 20 - 3, bw * 0.38, bh - 30);
    g.restore();
    g.save();
    g.globalAlpha = 0.5;
    g.fillStyle = benDay(g, PLATES.c, 10, 2.4);
    g.fillRect(x0 + bw * 0.55, y0 + 14, bw * 0.45 - 18, bh - 30);
    g.restore();
    regMark(g, x0 + 11, y0 + 11, 5);
    regMark(g, x0 + bw - 11, y0 + bh - 11, 5);
    g.save();
    g.fillStyle = 'rgba(70,70,70,0.8)';
    g.font = `italic 15px Caption, 'Comic Neue', sans-serif`;
    g.textAlign = 'right';
    g.fillText('A/P ' + (1 + (hashStr(text) % 9)) + '/20', x0 + bw - 22, y0 + bh - 5);
    g.restore();
  } else {
    // a white knock-out under the word, so it reads on the busiest page
    g.strokeStyle = PLATES.white;
    g.lineWidth = Math.max(10, s * 0.2);
    g.strokeText(text, cx, y);
  }
  const k = title ? 0.7 : 1,
    d = () => (rnd() - 0.5) * 2;
  const oy = [d() * 5 * k - 4 * k, d() * 4 * k + 3 * k],
    om = [d() * 4 * k + 4 * k, d() * 4 * k - 3 * k],
    oc = [d() * 4 * k - 2 * k, d() * 4 * k - 5 * k];
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = PLATES.y;
  g.fillText(text, cx + oy[0], y + oy[1]);
  g.fillStyle = benDay(g, PLATES.m, title ? 8 : 9, title ? 2.2 : 2.8);
  g.fillText(text, cx + om[0], y + om[1]);
  g.strokeStyle = PLATES.c;
  g.lineWidth = Math.max(2, s * 0.03);
  g.strokeText(text, cx + oc[0], y + oc[1]);
  g.restore();
  g.strokeStyle = PLATES.k;
  g.lineWidth = Math.max(5, s * (title ? 0.06 : 0.075));
  g.strokeText(text, cx, y); // the key, in register
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / h };
}

/** Uptown: words brushed in sepia over a loose watercolour wash that bleeds past them, darker at its edge where the
 *  pigment dried and grainy in its shade; titles on a deckle-edged strip of cold-press paper. */
const WASHES = ['#8DB6D9', '#E98A6D', '#7FA36B', '#B9B2D6'];
export function washBlot(g, cx, cy, rw, rh, colour, rnd, strength = 1) {
  const blob = (k) => {
    g.beginPath();
    const n = 26,
      ph = rnd() * 6.283;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 6.283,
        wob = 1 + 0.09 * Math.sin(a * 3 + ph) + 0.06 * Math.sin(a * 7 + ph * 2) + (rnd() - 0.5) * 0.05;
      const x = cx + Math.cos(a) * rw * k * wob,
        y = cy + Math.sin(a) * rh * k * wob;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.closePath();
  };
  g.save();
  g.fillStyle = colour;
  for (let i = 0; i < 9; i++) {
    g.globalAlpha = 0.11 * strength;
    blob(0.72 + i * 0.035);
    g.fill();
  } // glazes laid one over another
  g.globalAlpha = 0.42 * strength;
  g.strokeStyle = colour;
  g.lineWidth = 2.5;
  blob(1.02);
  g.stroke(); // the dried edge
  g.globalAlpha = 0.2 * strength; // granulation
  for (let i = 0; i < rw * rh * 0.012; i++) {
    const a = rnd() * 6.283,
      r = Math.sqrt(rnd());
    g.fillRect(cx + Math.cos(a) * rw * r * 0.95, cy + Math.sin(a) * rh * r * 0.95, 1.6, 1.6);
  }
  g.restore();
}
function pictureLetters(text, { w, h, size, title = false }) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'),
    rnd = mulberry32(hashStr(text + w)),
    SEPIA = '#5B4636',
    PAPER = '#F7F1E3';
  const font = (px) => `${px}px Brush, 'Caveat Brush', 'Comic Sans MS', cursive`;
  let s = Math.round(size * (title ? 0.82 : 0.95));
  g.font = font(s);
  while (g.measureText(text).width > w - (title ? 150 : 70) && s > 18) {
    s -= 3;
    g.font = font(s);
  }
  const tw = g.measureText(text).width,
    cx = w / 2,
    cy = h / 2,
    y = cy + s * 0.02,
    colour = WASHES[hashStr(text) % WASHES.length];
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (title) {
    // a strip torn from a sheet of cold-press: deckled edges, a soft shadow, the paper's tooth
    const bw = tw + 120,
      bh = Math.min(h - 20, s * 1.3),
      x0 = cx - bw / 2,
      y0 = cy - bh / 2;
    const deckle = () => {
      g.beginPath();
      g.moveTo(x0, y0);
      for (let x = x0; x <= x0 + bw; x += 7) g.lineTo(x, y0 + (rnd() - 0.5) * 4);
      for (let yy = y0; yy <= y0 + bh; yy += 7) g.lineTo(x0 + bw + (rnd() - 0.5) * 4, yy);
      for (let x = x0 + bw; x >= x0; x -= 7) g.lineTo(x, y0 + bh + (rnd() - 0.5) * 4);
      for (let yy = y0 + bh; yy >= y0; yy -= 7) g.lineTo(x0 + (rnd() - 0.5) * 4, yy);
      g.closePath();
    };
    g.save();
    g.translate(5, 6);
    deckle();
    g.fillStyle = 'rgba(40,30,20,0.25)';
    g.fill();
    g.restore();
    deckle();
    g.fillStyle = PAPER;
    g.fill();
    g.save();
    deckle();
    g.clip();
    g.fillStyle = 'rgba(91,70,54,0.06)';
    for (let i = 0; i < bw * bh * 0.01; i++) g.fillRect(x0 + rnd() * bw, y0 + rnd() * bh, 2, 2);
    washBlot(g, cx, cy, tw / 2 + 34, bh * 0.36, colour, rnd, 1);
    g.restore();
  } else {
    washBlot(g, cx, cy, tw / 2 + 26, s * 0.46, colour, rnd, 1.25);
    g.strokeStyle = 'rgba(247,241,227,0.92)';
    g.lineWidth = Math.max(8, s * 0.13);
    g.strokeText(text, cx, y); // the paper left bare round the ink
  }
  // the ink, on its own sheet first so the brush can drag dry across it without lifting the wash
  const ink = document.createElement('canvas');
  ink.width = w;
  ink.height = h;
  const q = ink.getContext('2d');
  q.font = g.font;
  q.textAlign = 'center';
  q.textBaseline = 'middle';
  q.fillStyle = SEPIA;
  q.fillText(text, cx, y);
  q.globalCompositeOperation = 'destination-out';
  q.fillStyle = 'rgba(0,0,0,0.55)';
  for (let i = 0; i < 26; i++) {
    const yy = cy - s * 0.45 + rnd() * s * 0.9;
    q.fillRect(cx - tw / 2 + rnd() * tw * 0.3, yy, tw * (0.2 + rnd() * 0.5), 1 + rnd() * 1.2);
  }
  g.drawImage(ink, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / h };
}

/** Harlem & The Heights: sound words set in wood type (a slab face, the grain of the block and the odd unlinked
 *  speck in the ink, a poster-red pull under it); titles carved out of a block, so the name is the paper showing
 *  through, with gouge marks fanning out from it.  By night the stock is dusk violet and the ink brass. */
const RELIEF = { linen: '#EFE4CF', umber: '#2A1D17', red: '#D1342F', violet: '#3B2A5A', brass: '#E0B04A', key: '#160E1C' };
function reliefLetters(text, { w, h, size, title = false, night = false }) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'),
    rnd = mulberry32(hashStr(text + w + (night ? 'n' : '')));
  const font = (px) => `${px}px Wood, 'Alfa Slab One', Rockwell, serif`;
  let s = Math.round(size * (title ? 0.62 : 0.72));
  g.font = font(s);
  while (g.measureText(text).width > w - (title ? 170 : 60) && s > 18) {
    s -= 3;
    g.font = font(s);
  }
  const tw = g.measureText(text).width,
    cx = w / 2,
    cy = h / 2,
    y = cy + s * 0.04;
  const ink = night ? RELIEF.brass : RELIEF.umber,
    stock = night ? RELIEF.key : RELIEF.linen;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const sheet = () => {
    const k = document.createElement('canvas');
    k.width = w;
    k.height = h;
    const q = k.getContext('2d');
    q.font = g.font;
    q.textAlign = 'center';
    q.textBaseline = 'middle';
    q.lineJoin = 'round';
    return [k, q];
  };
  // the grain of the block and the specks the roller missed, lifted out of whatever has just been inked
  const grain = (q, x0, y0, bw, bh, k = 1) => {
    q.save();
    q.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 16 * k; i++) {
      const yy = y0 + rnd() * bh,
        a = 1 + rnd() * 3,
        ph = rnd() * 6;
      q.strokeStyle = `rgba(0,0,0,${0.18 + rnd() * 0.3})`;
      q.lineWidth = 0.8 + rnd() * 1.6;
      q.beginPath();
      for (let x = x0; x <= x0 + bw; x += 12) q.lineTo(x, yy + Math.sin(x / (40 + a * 20) + ph) * a);
      q.stroke();
    }
    q.fillStyle = 'rgba(0,0,0,0.7)';
    for (let i = 0; i < 40 * k; i++) {
      q.beginPath();
      q.arc(x0 + rnd() * bw, y0 + rnd() * bh, 0.6 + rnd() * 1.8, 0, 6.283);
      q.fill();
    }
    q.restore();
  };
  if (title) {
    // the block, inked: everything not cut away prints
    const bw = tw + 150,
      bh = Math.min(h - 16, s * 1.75),
      x0 = cx - bw / 2,
      y0 = cy - bh / 2;
    const ragged = (q) => {
      q.beginPath();
      q.moveTo(x0, y0);
      for (let x = x0; x <= x0 + bw; x += 9) q.lineTo(x, y0 + (rnd() - 0.5) * 5);
      for (let yy = y0; yy <= y0 + bh; yy += 9) q.lineTo(x0 + bw + (rnd() - 0.5) * 5, yy);
      for (let x = x0 + bw; x >= x0; x -= 9) q.lineTo(x, y0 + bh + (rnd() - 0.5) * 5);
      for (let yy = y0 + bh; yy >= y0; yy -= 9) q.lineTo(x0 + (rnd() - 0.5) * 5, yy);
      q.closePath();
    };
    g.save();
    g.translate(5, 6);
    ragged(g);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fill();
    g.restore();
    ragged(g);
    g.fillStyle = night ? RELIEF.brass : RELIEF.linen;
    g.fill(); // what the cuts show
    const [k, q] = sheet();
    ragged(q);
    q.fillStyle = night ? RELIEF.key : RELIEF.umber;
    q.fill();
    q.globalCompositeOperation = 'destination-out';
    q.fillText(text, cx, y); // the name, cut away
    // gouge marks: tapered cuts fanning out from either end of the name, like light coming off it
    for (const side of [-1, 1])
      for (let i = 0; i < 9; i++) {
        const a = (i / 8 - 0.5) * 1.5,
          r0 = tw / 2 + 18,
          len = 22 + rnd() * 34,
          x1 = cx + side * r0,
          y1 = cy + Math.sin(a) * bh * 0.32;
        const dx = Math.cos(a) * side,
          dy = Math.sin(a) * 0.55,
          wd = 3 + rnd() * 3;
        q.beginPath();
        q.moveTo(x1 - dy * wd, y1 + dx * wd);
        q.lineTo(x1 + dx * len, y1 + dy * len);
        q.lineTo(x1 + dy * wd, y1 - dx * wd);
        q.closePath();
        q.fill();
      }
    for (let i = 0; i < 14; i++) {
      const x = x0 + 16 + rnd() * (bw - 32),
        yy = rnd() < 0.5 ? y0 + 8 + rnd() * 8 : y0 + bh - 16 + rnd() * 8;
      q.fillRect(x, yy, 10 + rnd() * 18, 2 + rnd() * 2);
    } // nicks along the edges
    q.globalCompositeOperation = 'source-over';
    grain(q, x0, y0, bw, bh, 1.5);
    g.drawImage(k, 0, 0);
  } else {
    g.strokeStyle = stock;
    g.lineWidth = Math.max(10, s * 0.2);
    g.strokeText(text, cx, y); // the stock, round the word
    g.fillStyle = RELIEF.red;
    g.fillText(text, cx + s * 0.05, y + s * 0.05); // the second colour, pulled first
    const [k, q] = sheet();
    q.fillStyle = ink;
    q.fillText(text, cx, y);
    grain(q, cx - tw / 2, y - s / 2, tw, s, 1);
    g.drawImage(k, 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: w / h };
}
reliefLetters.byNight = true;

export const LETTERING = {
  photocopy: photocopyLetters,
  engraved: engravedLetters,
  neon: neonLetters,
  silkscreen: silkscreenLetters,
  picture: pictureLetters,
  relief: reliefLetters,
};

// each moment has its own word and colours (all original onomatopoeia).  Words are punctuation, not a running
// commentary: only the ones marked `key` are lettered (a heavy landing, a drone knocked down, a stain washed out, a
// flagship beaten) unless the player asks for everything (settings.hud 'full' sets `all`).  cd is how long (s) before the
// same word can be lettered again, and no two words land within GAP.
export const SFX = {
  catch: { text: 'TWANG!', fill: '#ffe14a', shade: '#e8452c', cd: 9 },
  release: { text: 'FWOOSH!', fill: '#7fe8ff', shade: '#ff3d7f', cd: 8 },
  dash: { text: 'VWOOM!', fill: '#ff8fc8', shade: '#3fd0c9', cd: 6 },
  slam: { text: 'THOOM!', fill: '#f6ead0', shade: '#e8452c', cd: 3, key: true },
  boss: { text: 'KA-BLAM!', fill: '#ffb02e', shade: '#e8452c', cd: 0, key: true },
  bail: { text: 'OOF!', fill: '#f6ead0', shade: '#7a8aa8', cd: 2 },
  chain: { text: 'SNAP!', fill: '#7fdca4', shade: '#2f6be0', cd: 2.5 },
  bounce: { text: 'BWOMP!', fill: '#ffb02e', shade: '#2f6be0', cd: 2.5 },
  whip: { text: 'SHHWIP!', fill: '#7fe8ff', shade: '#e8452c', cd: 4 },
  honk: { text: 'HONK!', fill: '#ffe14a', shade: '#1b1b2a', cd: 5 },
  flap: { text: 'FLAP-FLAP!', fill: '#f6ead0', shade: '#7a8aa8', cd: 6 },
  stick: { text: 'KTHUNK!', fill: '#f6ead0', shade: '#e8452c', cd: 3 },
  jib: { text: 'CREEAK!', fill: '#ffb02e', shade: '#1b1b2a', cd: 6 },
  klonk: { text: 'KLONK!', fill: '#f6ead0', shade: '#e8452c', cd: 0.6, key: true },
  splat: { text: 'SPLASH!', fill: '#ffe14a', shade: '#ff3d7f', cd: 0, key: true },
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
    // a move cue on screen fades the title card back, so the sign over the hero is never read through a place name
    this.dimTitle = false;
    this.titleK = 1;
    // words drawn before the lettering face has loaded would keep the fallback face: draw them again once it is in
    for (const f of ['64px Letter', '64px Marker', '64px Banknote', '64px Deco', '64px Brush', '64px Wood'])
      document.fonts?.load(f).then(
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
    const m = keepComic(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest, depthWrite: false, fog: false })); // lettering is the comic's, not the district's
    const s = new THREE.Sprite(m);
    s.renderOrder = 9;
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
    const medium = this.mediumAt?.(pos.x, pos.z),
      style = LETTERING[medium],
      night = !!(style?.byNight && this.nightAt?.());
    const { tex, aspect } = this._tex('sfx:' + kind + (style ? ':' + medium : '') + (night ? ':n' : ''), () =>
      style ? style(d.text, { w: 512, h: 192, size: 150, night }) : letterTexture(d.text, d),
    );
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
  titleCard(name, accent = '#ffe14a', force = false, at = null) {
    if (!this.on) return;
    // a printed banner is being read: the card waits (up to a few seconds) rather than lettering over it
    if (!force && this.busy?.()) {
      this.held = { name, accent, wait: 4, at };
      return;
    }
    this.held = null;
    if (this.title) this._kill(this.title);
    const medium = at && this.mediumAt?.(at.x, at.z),
      style = LETTERING[medium],
      night = !!(style?.byNight && this.nightAt?.());
    const key = 'title:' + name + accent + (style ? ':' + medium : '') + (night ? ':n' : '');
    const { tex, aspect } = this._tex(key, () =>
      style
        ? style(name.toUpperCase(), { w: 1024, h: 220, size: 170, title: true, night })
        : letterTexture(name.toUpperCase(), { fill: '#f6ead0', shade: accent, w: 1024, h: 200, size: 170, depth: 12 }),
    );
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
    l.sp.position.copy(l.at).addScaledVector(_r, (l.side * 0.36) / perM);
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
      this.titleCard(h.name, h.accent, true, h.at);
    }
    for (const k in this.wordCd) this.wordCd[k] -= dt;
    this.titleK += ((this.dimTitle ? 0.3 : 1) - this.titleK) * Math.min(1, dt * 8);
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
