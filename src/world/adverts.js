// What is on the big screens round Times Square: eight adverts for things that do not exist, each one picture, a word
// or two and three flat colours, drawn once into an atlas (src/world/streetlife.js hangs them).
import * as THREE from 'three';

export const ADVERTS = 8;
const COLS = 2,
  ROWS = 4,
  W = 512,
  H = 256;
const CREAM = '#f7ecd2',
  YELLOW = '#f2c94f',
  TEAL = '#2f8f98',
  VIOLET = '#5b4b96',
  ROSE = '#d98a93',
  NAVY = '#1e2747';

const T = Math.PI * 2;
const disc = (g, x, y, r, c) => ((g.fillStyle = c), g.beginPath(), g.arc(x, y, r, 0, T), g.fill());
const poly = (g, c, ...p) => {
  g.fillStyle = c;
  g.beginPath();
  for (let i = 0; i < p.length; i += 2) g[i ? 'lineTo' : 'moveTo'](p[i], p[i + 1]);
  g.fill();
};
const box = (g, x, y, w, h, r, c) => ((g.fillStyle = c), g.beginPath(), g.roundRect(x, y, w, h, r), g.fill());
/** Lines of lettering, as large as fits `w`. */
const words = (g, lines, x, y, w, c, align = 'left', size = 92) => {
  g.fillStyle = c;
  g.textAlign = align;
  g.textBaseline = 'middle';
  let s = size;
  const set = () => (g.font = `800 ${s}px Archivo, Arial, sans-serif`);
  set();
  while (Math.max(...lines.map((l) => g.measureText(l).width)) > w && s > 20) (s -= 2), set();
  lines.forEach((l, i) => g.fillText(l, x, y + (i - (lines.length - 1) / 2) * s * 0.92));
};

// each draws itself in a W x H box: [ground, picture and words]
const ART = [
  // a soda
  [
    TEAL,
    (g) => {
      box(g, 74, 60, 92, 226, 26, CREAM);
      box(g, 98, -6, 44, 90, 8, CREAM);
      box(g, 74, 128, 92, 74, 0, YELLOW);
      [214, 36, 16, 246, 96, 10, 206, 142, 12, 30, 80, 11, 40, 168, 16].forEach((v, i, a) => i % 3 || disc(g, v, a[i + 1], a[i + 2], CREAM));
      words(g, ['FIZZ'], 268, 134, 220, CREAM, 'left', 120);
    },
  ],
  // a slice
  [
    CREAM,
    (g) => {
      poly(g, YELLOW, 40, 38, 226, 38, 133, 240);
      box(g, 26, 20, 214, 36, 18, ROSE);
      disc(g, 98, 92, 19, ROSE);
      disc(g, 160, 100, 19, ROSE);
      disc(g, 130, 160, 17, ROSE);
      words(g, ['BIG', 'SLICE'], 270, 132, 218, NAVY, 'left', 104);
    },
  ],
  // a show about the moon
  [
    NAVY,
    (g) => {
      disc(g, 392, 128, 96, YELLOW);
      disc(g, 352, 104, 84, NAVY);
      disc(g, 470, 40, 6, CREAM);
      disc(g, 300, 214, 6, CREAM);
      disc(g, 318, 40, 5, CREAM);
      words(g, ['LATE', 'MOON'], 34, 130, 250, CREAM, 'left', 100);
    },
  ],
  // somewhere cooler
  [
    ROSE,
    (g) => {
      disc(g, 398, 92, 50, YELLOW);
      poly(g, VIOLET, 190, 256, 318, 84, 446, 256);
      poly(g, VIOLET, 330, 256, 430, 138, 540, 256);
      poly(g, CREAM, 318, 84, 350, 127, 326, 118, 312, 134, 290, 122);
      words(g, ['GO', 'NORTH'], 32, 118, 236, CREAM, 'left', 96);
    },
  ],
  // a hat
  [
    YELLOW,
    (g) => {
      box(g, 78, 34, 112, 160, 10, NAVY);
      box(g, 30, 184, 208, 30, 15, NAVY);
      box(g, 78, 142, 112, 26, 0, CREAM);
      words(g, ['TALL', 'HATS'], 270, 130, 218, NAVY, 'left', 108);
    },
  ],
  // a bowl of noodles
  [
    VIOLET,
    (g) => {
      g.strokeStyle = CREAM;
      g.lineWidth = 11;
      g.lineCap = 'round';
      for (const x of [94, 134, 174]) {
        g.beginPath();
        g.moveTo(x, 104);
        g.bezierCurveTo(x - 26, 82, x + 26, 62, x, 36);
        g.stroke();
      }
      g.fillStyle = YELLOW;
      g.beginPath();
      g.ellipse(134, 128, 104, 104, 0, 0, Math.PI);
      g.fill();
      box(g, 94, 222, 80, 16, 4, YELLOW);
      words(g, ['OPEN', 'LATE'], 270, 130, 218, CREAM, 'left', 104);
    },
  ],
  // a bed
  [
    CREAM,
    (g) => {
      box(g, 262, 150, 220, 48, 10, TEAL);
      box(g, 262, 92, 18, 128, 6, NAVY);
      box(g, 464, 134, 18, 86, 6, NAVY);
      box(g, 288, 122, 66, 32, 14, NAVY);
      words(g, ['Z'], 366, 92, 60, NAVY, 'left', 52);
      words(g, ['Z'], 412, 50, 80, NAVY, 'left', 74);
      words(g, ['SLEEP', 'IN'], 30, 130, 216, NAVY, 'left', 96);
    },
  ],
  // a play with a lead who has not turned up
  [
    NAVY,
    (g) => {
      poly(g, ROSE, 384, -10, 420, -10, 500, 220, 300, 220);
      g.fillStyle = CREAM;
      g.beginPath();
      g.ellipse(400, 220, 100, 22, 0, 0, T);
      g.fill();
      words(g, ['THE', 'UNDER-', 'STUDY'], 34, 130, 250, CREAM, 'left', 76);
    },
  ],
];

/** Which advert a screen is showing: `seed` is its place in the row, `t` the clock.  The shader's own sum. */
const showing = (seed, t) => (Math.round(seed) + 4 * (Math.floor(t / 14 + ((seed * 0.137) % 1) * 9) % 2)) % ADVERTS;
const LIGHT = [0.26, 0.6, 0.1, 0.3, 0.5, 0.15, 0.62, 0.12]; // how bright each is, near enough (relative luminance)
/** How bright the screen hung at a point on a wall is, or -1 if there is none; `list` as streetlife.js lays it out. */
export function screenLight(list, x, y, z, t) {
  for (let i = 0; i < list.length; i += 7)
    if (y > list[i + 2] && y < list[i + 2] + list[i + 5] && Math.hypot(x - list[i], z - list[i + 1]) < list[i + 4] / 2 + 0.4)
      return LIGHT[showing(list[i + 6], t)];
  return -1;
}

export function makeAdverts() {
  const c = document.createElement('canvas');
  c.width = W * COLS;
  c.height = H * ROWS;
  const g = c.getContext('2d');
  const draw = () =>
    ART.forEach(([ground, paint], i) => {
      g.save();
      g.translate((i % COLS) * W, ((i / COLS) | 0) * H);
      g.beginPath();
      g.rect(0, 0, W, H);
      g.clip();
      g.fillStyle = ground;
      g.fillRect(0, 0, W, H);
      paint(g);
      g.restore();
    });
  draw();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  document.fonts?.load('800 90px Archivo').then(
    () => {
      draw();
      tex.needsUpdate = true;
    },
    () => {},
  );
  return tex;
}
/** The part of the atlas an advert is in, for a shader: `cell` and `uv` to a texture coordinate. */
export const ADVERT_UV = `vec2 advertUv(float cell, vec2 uv){ cell = mod(cell, ${ADVERTS}.0); vec2 q = mix(vec2(.006, .012), vec2(.994, .988), uv);
  return vec2((mod(cell, ${COLS}.0) + q.x) / ${COLS}.0, 1.0 - (floor(cell / ${COLS}.0) + 1.0 - q.y) / ${ROWS}.0); }`;
