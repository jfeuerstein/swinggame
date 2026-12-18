// The city's painted walls, drawn once into a texture atlas with the game's lettering faces:
//   painted ads   faded hand-painted signs for made-up businesses on the blank brick walls above the roofs next door
//   graffiti      pieces and throw-ups high on the parapets (the "heaven spots") and low on the side streets
//   posters       wheat-pasted bills for block parties, bands and lost cats at street level
// Every brand, band and tag here is invented for the game.
import * as THREE from 'three';

export const ART = { COLS: 4, ROWS: 8, ADS: 16, TAGS: 8, POSTERS: 8 };
export const ART_KIND = (cell) => (cell < ART.ADS ? 0 : cell < ART.ADS + ART.TAGS ? 1 : 2);

const ADS = [
  ['SUNNYSIDE', 'SODA WATER · 5¢', '#b8322a', '#f3e3c0'],
  ['CAPSTONE', 'COFFEE ROASTERS', '#1f3d6b', '#f0d9a0'],
  ['ORCHARD ST.', 'HATS & CAPS', '#efe0bd', '#7a2a22'],
  ['BLUE LANTERN', 'PIANOS · ORGANS', '#2a5a8a', '#f5ead0'],
  ['MERIDIAN', 'BISCUITS', '#c9862f', '#2b1f1a'],
  ['HALCYON', 'THREAD CO.', '#3d6b4a', '#f3e6c4'],
  ['NORTH STAR', 'STORAGE · FIREPROOF', '#f2ebd6', '#1d2a4a'],
  ['KESTREL', 'CAMERAS & FILM', '#e0b23a', '#1a1a1a'],
  ['PEARL', 'BUTTON WORKS', '#7a2f4f', '#f5e6d0'],
  ['BRIGHTWAY', 'LAUNDRY · DRY CLEANING', '#2d4f7a', '#f0e4c8'],
  ['RIVERSIDE', 'HOUSE PAINTS', '#d75a2a', '#fff2d6'],
  ['HOOK & LADDER', 'MOVERS', '#1c1c24', '#e9c46a'],
  ['MAPLE LEAF', 'TOFFEE', '#9b3a22', '#f6e3b6'],
  ['STARLING', 'RADIO · TELEVISION', '#f4efe2', '#a3242a'],
  ['DANDY', 'SHOE SHINE', '#2f6b6b', '#f7e7c6'],
  ['ACORN', 'SAVINGS BANK', '#ead9b0', '#2f3f2a'],
];
const TAGS = ['SKYHOOK', 'LINE UP', 'ZIP!', 'KITE', 'HOOKD', 'FLY HI', 'SWING', 'UPTOWN'];
const TAG_INKS = [
  ['#ff4f9a', '#ffd84a'],
  ['#3fd0c9', '#f6f2e0'],
  ['#ffb02e', '#ff4b2b'],
  ['#c8d0dc', '#9aa6b8'],
  ['#7fdca4', '#2fa8e0'],
  ['#f6ead0', '#ff6b4a'],
  ['#b56ad8', '#ff8fc8'],
  ['#ffe14a', '#3fd0c9'],
];
const BILLS = [
  ['BLOCK PARTY', 'SAT · 2PM', '#ffe14a'],
  ['THE STOOPS', 'LIVE TONIGHT', '#ff6b4a'],
  ['RENT PARTY', '5TH FLOOR', '#7fdca4'],
  ['VINYL SALE', 'SUNDAY', '#f6ead0'],
  ['LOW BRIDGES', 'NEW RECORD', '#3fd0c9'],
  ['LOST CAT', 'ANSWERS TO "BEANS"', '#ffffff'],
  ['SKATE JAM', 'PIER 25', '#ff8fc8'],
  ['POETRY NIGHT', 'OPEN MIC', '#f5b83d'],
  ['SUBWAY SAINTS', 'ONE NIGHT ONLY', '#b9c6e3'],
  ['STOOP SALE', 'EVERYTHING $1', '#ecd391'],
  ['DANCE CLASS', 'ALL AGES', '#a9cfb6'],
  ['FIX YOUR BIKE', 'FREE CLINIC', '#e8b0a4'],
];

function fit(ctx, text, font, size, maxW) {
  let s = size;
  ctx.font = `${s}px ${font}`;
  while (ctx.measureText(text).width > maxW && s > 10) {
    s -= 2;
    ctx.font = `${s}px ${font}`;
  }
  return s;
}

function drawAd(ctx, x, y, w, h, [name, sub, bg, fg], r) {
  ctx.fillStyle = bg;
  ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(x + 20, y + 20, w - 40, h - 40);
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 30, y + 30, w - 60, h - 60);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // a hand-painted sign: the name in big block letters, a line of small caps under it, and the odd flourish
  const s = fit(ctx, name, 'Letter, Impact, sans-serif', 108, w - 90);
  ctx.fillText(name, x + w / 2, y + h * 0.56 + s * 0.12);
  fit(ctx, sub, 'Caption, Georgia, serif', 34, w - 120);
  ctx.fillText(sub, x + w / 2, y + h * 0.82);
  if (r < 0.5) {
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + w / 2 + sx * (w / 2 - 52), y + 52, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillRect(x + w * 0.3, y + h * 0.66, w * 0.4, 4);
  }
}

function drawTag(ctx, x, y, w, h, word, [fill, fill2], r) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((r - 0.5) * 0.18);
  ctx.translate(-w / 2, -h / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const s = fit(ctx, word, 'Marker, "Comic Sans MS", cursive', 150, w - 70);
  const cx = w / 2,
    cy = h / 2 + s * 0.05;
  // the 3D block behind the letters
  ctx.fillStyle = '#161c36';
  for (let i = 1; i <= 9; i++) ctx.fillText(word, cx + i * 1.6, cy + i * 1.6);
  ctx.lineWidth = 16;
  ctx.strokeStyle = '#161c36';
  ctx.strokeText(word, cx, cy);
  const g = ctx.createLinearGradient(0, cy - s / 2, 0, cy + s / 2);
  g.addColorStop(0, fill);
  g.addColorStop(1, fill2);
  ctx.fillStyle = g;
  ctx.fillText(word, cx, cy);
  // a highlight on the letters, and drips running down from the bottom
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,.75)';
  ctx.strokeText(word, cx - 3, cy - 3);
  ctx.fillStyle = fill2;
  for (let i = 0; i < 5; i++) {
    const dx = 60 + ((r * 977 + i * 131) % (w - 120)),
      dl = 12 + ((r * 541 + i * 37) % 40);
    ctx.fillRect(dx, cy + s * 0.32, 5, dl);
    ctx.beginPath();
    ctx.arc(dx + 2.5, cy + s * 0.32 + dl, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPosters(ctx, x, y, w, h, start, r) {
  // three to five bills pasted over each other, a little crooked, with torn corners
  const n = 3 + Math.floor(r * 3);
  for (let i = 0; i < n; i++) {
    const [head, sub, paper] = BILLS[(start + i * 5) % BILLS.length];
    const pw = 120 + ((i * 37 + start * 13) % 40),
      ph = 170 + ((i * 53 + start * 7) % 50);
    const px = x + 20 + ((w - pw - 40) * (i + 0.5)) / n,
      py = y + 18 + ((i * 29 + start * 11) % Math.max(1, h - ph - 36));
    ctx.save();
    ctx.translate(px + pw / 2, py + ph / 2);
    ctx.rotate((((i * 0.37 + start * 0.21) % 1) - 0.5) * 0.16);
    ctx.fillStyle = paper;
    ctx.beginPath();
    ctx.moveTo(-pw / 2, -ph / 2);
    ctx.lineTo(pw / 2 - 14, -ph / 2);
    ctx.lineTo(pw / 2, -ph / 2 + 12);
    ctx.lineTo(pw / 2, ph / 2);
    ctx.lineTo(-pw / 2 + 10, ph / 2);
    ctx.lineTo(-pw / 2, ph / 2 - 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#161c36';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const words = head.split(' ');
    const hs = Math.min(...words.map((wd) => fit(ctx, wd, 'Letter, Impact, sans-serif', 46, pw - 18)));
    ctx.font = `${hs}px Letter, Impact, sans-serif`;
    words.forEach((wd, k) => ctx.fillText(wd, 0, -ph / 2 + 30 + k * hs * 0.95));
    // a block of print or a picture in the middle, the details at the foot
    if ((i + start) % 2) {
      ctx.beginPath();
      ctx.arc(0, ph * 0.08, pw * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else {
      for (let k = 0; k < 4; k++) ctx.fillRect(-pw / 2 + 14, ph * -0.02 + k * 12, pw - 28 - (k % 2) * 30, 5);
    }
    fit(ctx, sub, 'Caption, Georgia, serif', 18, pw - 16);
    ctx.fillText(sub, 0, ph / 2 - 20);
    ctx.restore();
  }
}

/** Draws the atlas once the lettering faces have loaded (or after a short wait without them). */
export function makeWallArtTexture() {
  const W = 2048,
    H = 2048,
    cw = W / ART.COLS,
    ch = H / ART.ROWS;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  const ready = { value: 0 };
  const draw = () => {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < ART.COLS * ART.ROWS; i++) {
      const x = (i % ART.COLS) * cw,
        y = Math.floor(i / ART.COLS) * ch,
        r = (i * 0.618034) % 1;
      if (i < ART.ADS) drawAd(ctx, x, y, cw, ch, ADS[i], r);
      else if (i < ART.ADS + ART.TAGS) drawTag(ctx, x, y, cw, ch, TAGS[i - ART.ADS], TAG_INKS[i - ART.ADS], r);
      else drawPosters(ctx, x, y, cw, ch, i - ART.ADS - ART.TAGS, r);
    }
    tex.needsUpdate = true;
    ready.value = 1;
  };
  const fonts = document.fonts ? ['64px Letter', '64px Caption', '64px Marker'].map((f) => document.fonts.load(f).catch(() => null)) : [];
  Promise.race([Promise.all(fonts), new Promise((res) => setTimeout(res, 2500))]).then(draw);
  return { tex, ready };
}
