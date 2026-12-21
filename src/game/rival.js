// District rivals: a racer drawn in the district's own medium who swings the same course you do, and a race against
// them as an open-world job (type 'rival').  Beat a rival and you win the district's tool, which unlocks its plate
// (src/game/plates.js: the hero printed in that medium).  The rival is part of the city, not the comic layer, so the
// print pass prints them in the medium too.
//   PASTE       Downtown   a paper cut-out who swings on a line of packing tape
//   BURIN       FiDi       a messenger engraved like a banknote portrait, on a line of ticker tape, who leaves a
//                          guilloche trail hanging behind
//   PROOF       Chelsea    a print-studio apprentice pulled in four plates, none quite in register, on a magenta
//                          line, who floods the air behind with a yellow pull
//   HEADLINER   Midtown    a marquee-letter changer in Deco gold, on a neon tube, who leaves a light trail
//   FIELD NOTES Uptown     a teenage birder in watercolour washes and a sepia line, on a wet brush stroke, who
//                          leaves a green wash bleeding behind
//   SUGAR       Harlem     a roller-skater from Sugar Hill cut as a white-line relief print, on a brass line, who
//                          leaves a teal glow behind
import * as THREE from 'three';
import { MEDIA } from '../world/media.js';
import { CALLS, Call, streetPath, samplePath, courseRings, gateFling } from './calls.js';
import { mulberry32, hashStr, clamp, TAU } from '../core/util.js';

/**
 * Who each medium's rival is and how they look, by medium id.  A medium without an entry has no race yet.
 *   hood    the neighbourhood they wait in     tape   their swing line's colour     trail  a trail they leave, or none
 *   ring    their course's ring colour (and the word for it in the brief)        taunt  what they say at the start
 *   again   what they say at the start of a rematch
 *   won     the second line of the banner when you first beat them (gets the crew member's name)
 */
export const RIVALS = {
  photocopy: {
    hood: 'MN0202',
    tape: '#C8B48A',
    ring: 0xff3ea5,
    ringWord: 'pink',
    taunt: 'Keep up.',
    again: 'Back for more? Bring paste.',
    draw: drawPaste,
    blurb: 'pastes up the Village overnight, and does not like company on the roofs',
  },
  engraved: {
    hood: 'MN0101',
    tape: '#E9DFC4',
    trail: '#C9A44C',
    ring: 0xd8402e,
    ringWord: 'vermilion',
    taunt: 'Time is money. Yours is up.',
    again: 'Double or nothing.',
    draw: drawBurin,
    blurb: "tags the bank roofs with an engraver's burin and leaves the lines hanging in the air",
  },
  neon: {
    hood: 'MN0502',
    tape: '#3CF2FF',
    trail: '#FF2E4C',
    ring: 0x3cf2ff,
    ringWord: 'cyan',
    taunt: 'Your name in lights? Not tonight.',
    again: 'Encore. Try to keep up.',
    draw: drawHeadliner,
    blurb: 'changes the marquee letters along the theatre blocks, faster than anyone has ever read them',
    won: (name, plates) => 'The marquees spell ' + name.toUpperCase() + (plates ? '. The Neon plate is in the Crew screen' : ''),
  },
  silkscreen: {
    hood: 'MN0401',
    tape: '#E6007E',
    trail: '#FFE600',
    ring: 0xe6007e,
    ringWord: 'magenta',
    taunt: "You're out of register.",
    again: "The second pull's always cleaner.",
    draw: drawProof,
    blurb: 'pulls proofs in a Chelsea print studio and numbers every roof they land on',
  },
  picture: {
    hood: 'MN0702',
    tape: '#8DB6D9',
    trail: '#7FA36B',
    ring: 0xe98a6d,
    ringWord: 'coral',
    taunt: "Shh. You'll scare the warblers.",
    again: 'Same route. Faster wings.',
    draw: drawFieldNotes,
    blurb: 'sketches every bird in the park from the roofs round it, and swings to the next sighting before it flies',
  },
  relief: {
    hood: 'MN0903',
    tape: '#E0B04A',
    trail: '#4FA3A5',
    ring: 0xe0b04a,
    ringWord: 'brass',
    taunt: "It's all downhill from Edgecombe.",
    again: "I've been practising.",
    draw: drawSugar,
    blurb: "skates Sugar Hill's avenues every evening, and swings down off the bluff faster than anyone rolls",
  },
};

// -------------------------------------------------------------------------------------------- the figures
// One pose for all of them (an arm up on the line, a leg tucked), cut from different stock.
const POSE = {
  limbs: [
    [
      [150, 112],
      [196, 60],
      [214, 18],
    ], // the arm up, holding the line
    [
      [104, 116],
      [78, 170],
      [62, 206],
    ], // the arm back
    [
      [112, 222],
      [100, 290],
      [84, 366],
    ], // the leg down
    [
      [146, 222],
      [190, 270],
      [176, 338],
    ], // the leg tucked
  ],
  body: (g) => {
    g.beginPath();
    g.moveTo(98, 106);
    g.lineTo(160, 104);
    g.lineTo(158, 226);
    g.lineTo(102, 228);
    g.closePath();
  },
  head: (g) => {
    g.beginPath();
    g.arc(130, 72, 30, 0, TAU);
  },
};
/** Fills the pose in `col`, grown by `grow` px (a margin); `hat(g, grow)` adds headwear. */
function silhouette(g, col, grow, hat) {
  g.fillStyle = col;
  g.strokeStyle = col;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const l of POSE.limbs) {
    g.lineWidth = 26 + grow;
    g.beginPath();
    g.moveTo(...l[0]);
    g.lineTo(...l[1]);
    g.lineTo(...l[2]);
    g.stroke();
  }
  POSE.body(g);
  g.lineWidth = grow || 1;
  g.fill();
  if (grow) g.stroke();
  POSE.head(g);
  g.fill();
  if (grow) g.stroke();
  if (hat) hat(g, grow);
}

/** BURIN: a bike messenger engraved like a portrait on a note: cream, ruled in intaglio green, a vermilion name. */
function drawBurin(g, W, H, rnd) {
  const GREEN = '#1F4D3A',
    CREAM = '#F2EAD3';
  const cap = (g2, grow) => {
    g2.beginPath();
    g2.ellipse(130, 50, 31 + grow / 2, 18 + grow / 2, 0, Math.PI, TAU);
    g2.fill();
    g2.fillRect(130, 44 - grow / 2, 46 + grow / 2, 9 + grow);
  };
  g.save();
  g.translate(1.5, 1);
  silhouette(g, GREEN, 16, cap);
  g.restore(); // the cut edge, in green
  silhouette(g, CREAM, 0, cap);
  // engraved shading: ruled lines that swell toward the shaded side, crossed on the far limbs
  g.save();
  g.globalCompositeOperation = 'source-atop';
  for (let y = 0; y < H; y += 4) {
    g.fillStyle = GREEN;
    const t = y / H;
    g.fillRect(0, y, W, 0.8 + 1.6 * t);
  }
  g.strokeStyle = GREEN;
  g.lineWidth = 1.2;
  for (let x = -H; x < W; x += 5) {
    g.beginPath();
    g.moveTo(x, H);
    g.lineTo(x + H * 0.6, H * 0.4);
    g.stroke();
  }
  g.restore();
  // the messenger's bag strap and bag, and the burin in the raised hand
  g.strokeStyle = GREEN;
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(104, 108);
  g.lineTo(156, 210);
  g.stroke();
  g.fillStyle = GREEN;
  g.fillRect(144, 196, 40, 30);
  g.fillStyle = CREAM;
  g.fillRect(148, 200, 32, 4);
  g.fillStyle = '#C9A44C';
  g.save();
  g.translate(214, 18);
  g.rotate(-0.6);
  g.fillRect(-4, -26, 8, 30);
  g.beginPath();
  g.moveTo(-4, -26);
  g.lineTo(4, -26);
  g.lineTo(0, -40);
  g.fill();
  g.restore();
  // the face: a single engraved eye line and the cap's peak, as a portrait would carry them
  g.strokeStyle = CREAM;
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(112, 76);
  g.lineTo(150, 76);
  g.stroke();
  // the name, in banknote capitals on a vermilion ribbon
  g.save();
  g.translate(130, 168);
  g.rotate(-0.12);
  g.fillStyle = '#B5372C';
  g.fillRect(-58, -16, 116, 32);
  g.fillStyle = CREAM;
  g.fillRect(-58, -16, 116, 3);
  g.fillRect(-58, 13, 116, 3);
  g.font = 'bold 22px Banknote, Cinzel, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = CREAM;
  g.fillText('BURIN', 0, 1);
  g.restore();
  // a rosette stamped on the shoulder
  g.strokeStyle = '#C9A44C';
  g.lineWidth = 1;
  for (let k = 0; k < 2; k++) {
    g.beginPath();
    for (let i = 0; i <= 200; i++) {
      const t = (i / 200) * TAU * 5,
        r = 13 - k * 3;
      g.lineTo(108 + r * Math.cos(t) + 6 * Math.cos(2.4 * t), 124 + r * Math.sin(t) - 6 * Math.sin(2.4 * t));
    }
    g.stroke();
  }
}

/** HEADLINER: a marquee-letter changer in a Deco uniform: night navy, a gold keyline, bulbs down the seams. */
function drawHeadliner(g, W, H, rnd) {
  const NAVY = '#0B1033',
    GOLD = '#D4AF37',
    AMBER = '#FFB547';
  const pillbox = (g2, grow) => {
    g2.fillRect(104 - grow / 2, 30 - grow / 2, 52 + grow, 20 + grow);
  };
  g.save();
  g.translate(1.5, 1);
  silhouette(g, GOLD, 14, pillbox);
  g.restore(); // the gold keyline
  silhouette(g, NAVY, 0, pillbox);
  // Deco chevrons down the jacket, and a red band on the cap
  g.strokeStyle = GOLD;
  g.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const y = 128 + i * 22;
    g.beginPath();
    g.moveTo(106, y);
    g.lineTo(130, y + 12);
    g.lineTo(154, y);
    g.stroke();
  }
  g.fillStyle = '#FF2E4C';
  g.fillRect(104, 42, 52, 7);
  // marquee bulbs down the outer seams of the arm and leg
  for (const l of [POSE.limbs[0], POSE.limbs[3]])
    for (let s = 0; s < 2; s++)
      for (let k = 0.15; k < 1; k += 0.28) {
        const a = l[s],
          b = l[s + 1],
          x = a[0] + (b[0] - a[0]) * k,
          y = a[1] + (b[1] - a[1]) * k;
        g.fillStyle = AMBER;
        g.beginPath();
        g.arc(x, y, 4, 0, TAU);
        g.fill();
        g.fillStyle = '#fff6d8';
        g.beginPath();
        g.arc(x - 1, y - 1, 1.6, 0, TAU);
        g.fill();
      }
  // the letter they are carrying up to a marquee, hooked on the raised hand
  g.save();
  g.translate(206, 40);
  g.rotate(0.12);
  g.fillStyle = '#F7F1E3';
  g.fillRect(-20, -6, 40, 50);
  g.strokeStyle = NAVY;
  g.lineWidth = 3;
  g.strokeRect(-20, -6, 40, 50);
  g.fillStyle = '#FF2E4C';
  g.font = 'bold 40px Letter, Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('A', 0, 21);
  g.restore();
  // the name across the chest, Deco capitals on a red marquee strip with bulbs at the ends
  g.save();
  g.translate(130, 176);
  g.rotate(-0.1);
  g.fillStyle = '#FF2E4C';
  g.fillRect(-66, -14, 132, 28);
  g.strokeStyle = GOLD;
  g.lineWidth = 2;
  g.strokeRect(-66, -14, 132, 28);
  g.font = '20px Deco, "Poiret One", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff6d8';
  g.strokeStyle = '#fff6d8';
  g.lineWidth = 1.2;
  g.strokeText('HEADLINER', 0, 1);
  g.fillText('HEADLINER', 0, 1);
  for (const x of [-60, 60]) {
    g.fillStyle = AMBER;
    g.beginPath();
    g.arc(x, 0, 4, 0, TAU);
    g.fill();
  }
  g.restore();
}

/** PROOF: a print-studio apprentice pulled as a screen print: a yellow, a magenta and a cyan plate each slipped off
 *  register, a black key in register, an apron, a squeegee in the raised hand and the edition pencilled on the hip. */
function drawProof(g, W, H, rnd) {
  const K = '#1A1A1A',
    WHITE = '#FAFAF7';
  const cap = (g2, grow) => {
    g2.beginPath();
    g2.ellipse(130, 52, 31 + grow / 2, 16 + grow / 2, 0, Math.PI, TAU);
    g2.fill();
  };
  g.save();
  g.translate(1.5, 1);
  silhouette(g, WHITE, 16, cap);
  g.restore(); // the paper margin round the print
  // the plates, in opaque screen inks, each pulled a little off register so the ones under show at the edges
  g.save();
  g.translate(-7, 5);
  silhouette(g, '#00A7E1', 0, cap);
  g.restore();
  g.save();
  g.translate(6, -4);
  silhouette(g, '#FFE600', 0, cap);
  g.restore();
  g.save();
  g.translate(-1, -1);
  silhouette(g, '#E6007E', 0, cap);
  g.restore();
  // the key, in register: outlines and the apron
  g.strokeStyle = K;
  g.lineWidth = 3.5;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  POSE.head(g);
  g.stroke();
  POSE.body(g);
  g.stroke();
  g.fillStyle = K;
  g.beginPath();
  g.moveTo(108, 132);
  g.lineTo(152, 132);
  g.lineTo(156, 224);
  g.lineTo(104, 226);
  g.closePath();
  g.globalAlpha = 0.85;
  g.fill();
  g.globalAlpha = 1;
  g.beginPath();
  g.moveTo(112, 132);
  g.lineTo(124, 104);
  g.moveTo(148, 132);
  g.lineTo(136, 104);
  g.stroke(); // the apron's straps
  // a Ben-Day patch on the apron, in white
  g.fillStyle = WHITE;
  for (let y = 146; y < 214; y += 9)
    for (let x = 114 + ((y / 9) % 2 ? 4 : 0); x < 148; x += 9) {
      g.beginPath();
      g.arc(x, y, 2, 0, TAU);
      g.fill();
    }
  // the squeegee in the raised hand: a black rubber blade on a wooden handle
  g.save();
  g.translate(214, 18);
  g.rotate(-0.5);
  g.fillStyle = '#c9a06a';
  g.fillRect(-30, -10, 60, 12);
  g.fillStyle = K;
  g.fillRect(-32, 2, 64, 8);
  g.restore();
  // the name on the apron in the comic's letters, and the edition in pencil
  g.save();
  g.translate(130, 182);
  g.rotate(-0.1);
  g.font = '30px Letter, Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#FFE600';
  g.fillText('PROOF', 2, 2);
  g.lineWidth = 2.5;
  g.strokeStyle = K;
  g.strokeText('PROOF', 0, 0);
  g.restore();
  g.fillStyle = 'rgba(70,70,70,0.9)';
  g.font = 'italic 14px Caption, sans-serif';
  g.textAlign = 'center';
  g.fillText('A/P 1/1', 130, 244);
  // registration marks, top corners
  for (const [x, y] of [
    [26, 26],
    [W - 26, 26],
  ]) {
    g.strokeStyle = K;
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(x, y, 6, 0, TAU);
    g.moveTo(x - 11, y);
    g.lineTo(x + 11, y);
    g.moveTo(x, y - 11);
    g.lineTo(x, y + 11);
    g.stroke();
  }
}

/** FIELD NOTES: a teenage birder in loose watercolour washes with a broken sepia line, binoculars round the neck, a
 *  sketchbook in the back hand and a small bird riding on the cap. */
function drawFieldNotes(g, W, H, rnd) {
  const SEPIA = '#5B4636',
    PAPER = '#F7F1E3';
  const cap = (g2, grow) => {
    g2.beginPath();
    g2.ellipse(130, 50, 31 + grow / 2, 17 + grow / 2, 0, Math.PI, TAU);
    g2.fill();
    g2.fillRect(96 - grow / 2, 44 - grow / 2, 30 + grow, 8 + grow);
  };
  g.save();
  g.translate(1.5, 1);
  silhouette(g, PAPER, 16, cap);
  g.restore(); // the bare paper round the figure
  // washes, laid loosely so they slop over the line: a cerulean jacket, park-green trousers, a coral cap
  const wash = (col, draw) => {
    for (let i = 0; i < 4; i++) {
      g.save();
      g.globalAlpha = 0.32;
      g.translate((rnd() - 0.5) * 5, (rnd() - 0.5) * 5);
      g.fillStyle = col;
      g.strokeStyle = col;
      draw();
      g.restore();
    }
  };
  wash('#8DB6D9', () => {
    POSE.body(g);
    g.fill();
    g.lineCap = 'round';
    g.lineWidth = 26;
    for (const l of POSE.limbs.slice(0, 2)) {
      g.beginPath();
      g.moveTo(...l[0]);
      g.lineTo(...l[1]);
      g.lineTo(...l[2]);
      g.stroke();
    }
  });
  wash('#7FA36B', () => {
    g.lineCap = 'round';
    g.lineWidth = 26;
    for (const l of POSE.limbs.slice(2)) {
      g.beginPath();
      g.moveTo(...l[0]);
      g.lineTo(...l[1]);
      g.lineTo(...l[2]);
      g.stroke();
    }
  });
  wash('#f0d2b8', () => {
    POSE.head(g);
    g.fill();
  });
  wash('#E98A6D', () => cap(g, 0));
  // the sepia line, broken where the light falls on it
  g.strokeStyle = SEPIA;
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.setLineDash([22, 6, 9, 5]);
  POSE.head(g);
  g.stroke();
  POSE.body(g);
  g.stroke();
  for (const l of POSE.limbs)
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(l[0][0] + side * 11, l[0][1]);
      g.lineTo(l[1][0] + side * 11, l[1][1]);
      g.lineTo(l[2][0] + side * 9, l[2][1]);
      g.stroke();
    }
  g.setLineDash([]);
  // binoculars on their strap, the sketchbook in the back hand, a pencil behind the ear
  g.beginPath();
  g.moveTo(106, 108);
  g.quadraticCurveTo(130, 150, 154, 108);
  g.stroke();
  g.fillStyle = SEPIA;
  g.fillRect(116, 140, 12, 18);
  g.fillRect(132, 140, 12, 18);
  g.save();
  g.translate(62, 206);
  g.rotate(0.4);
  g.fillStyle = PAPER;
  g.fillRect(-20, -14, 40, 30);
  g.strokeRect(-20, -14, 40, 30);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(-14, -2);
  g.quadraticCurveTo(-4, -10, 8, -2);
  g.stroke();
  g.restore();
  // the bird on the cap, two brush marks
  g.fillStyle = '#c8322b';
  g.beginPath();
  g.ellipse(146, 28, 11, 7, -0.3, 0, TAU);
  g.fill();
  g.beginPath();
  g.arc(155, 22, 5, 0, TAU);
  g.fill();
  // the name, brushed across the jacket
  g.save();
  g.translate(130, 186);
  g.rotate(-0.12);
  g.font = '26px Brush, cursive';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.strokeStyle = PAPER;
  g.lineWidth = 5;
  g.strokeText('FIELD NOTES', 0, 0);
  g.fillStyle = SEPIA;
  g.fillText('FIELD NOTES', 0, 0);
  g.restore();
}

/** SUGAR: a roller-skater cut as a white-line relief print.  The block is inked umber and the figure is drawn by the
 *  cuts: linen lines along the limbs and gouged hatching on the body; a poster-red jacket and a teal helmet printed
 *  from their own blocks a little off the line, brass wheels on the skates. */
function drawSugar(g, W, H, rnd) {
  const UMBER = '#2A1D17',
    LINEN = '#EFE4CF',
    RED = '#D1342F',
    TEAL = '#4FA3A5',
    BRASS = '#E0B04A';
  const helmet = (g2, grow) => {
    g2.beginPath();
    g2.ellipse(130, 58, 33 + grow / 2, 24 + grow / 2, 0, Math.PI, TAU);
    g2.fill();
  };
  const skates = (col, grow) => {
    g.fillStyle = col;
    for (const [x, y, r] of [
      [84, 366, 0.1],
      [176, 338, -0.5],
    ]) {
      g.save();
      g.translate(x, y);
      g.rotate(r);
      g.fillRect(-16 - grow / 2, -12 - grow / 2, 40 + grow, 20 + grow);
      if (!grow) {
        g.fillStyle = BRASS;
        for (const wx of [-10, 0, 10, 20]) {
          g.beginPath();
          g.arc(wx, 12, 5, 0, TAU);
          g.fill();
        }
        g.fillStyle = col;
      }
      g.restore();
    }
  };
  // the block's edge round the figure, then the figure inked
  g.save();
  g.translate(1.5, 1);
  silhouette(g, UMBER, 18, helmet);
  skates(UMBER, 14);
  g.restore();
  silhouette(g, UMBER, 0, helmet);
  // the colour blocks, each pulled a few pixels off the key
  g.save();
  g.translate(4, 3);
  g.fillStyle = RED;
  POSE.body(g);
  g.fill();
  g.strokeStyle = RED;
  g.lineCap = 'round';
  g.lineWidth = 20;
  for (const l of POSE.limbs.slice(0, 2)) {
    g.beginPath();
    g.moveTo(...l[0]);
    g.lineTo(...l[1]);
    g.stroke();
  }
  g.restore();
  g.save();
  g.translate(-3, 2);
  g.fillStyle = TEAL;
  helmet(g, -4);
  g.restore();
  // the cuts: lines along both edges of every limb, the body's outline and hatching gouged into its shade
  g.strokeStyle = LINEN;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 2.6;
  for (const l of POSE.limbs)
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(l[0][0] + side * 9, l[0][1]);
      g.lineTo(l[1][0] + side * 9, l[1][1]);
      g.lineTo(l[2][0] + side * 7, l[2][1]);
      g.stroke();
    }
  g.save();
  POSE.body(g);
  g.clip();
  for (let y = 116; y < 226; y += 9) {
    g.lineWidth = 1.4 + rnd() * 1.4;
    g.beginPath();
    g.moveTo(140 + rnd() * 6, y);
    g.lineTo(158, y - 4);
    g.stroke();
  }
  g.restore();
  g.lineWidth = 2.6;
  POSE.body(g);
  g.stroke();
  g.beginPath();
  g.arc(130, 72, 24, 0.3, 2.9);
  g.stroke(); // the face, cut in one sweep
  g.beginPath();
  g.moveTo(122, 70);
  g.lineTo(128, 70);
  g.moveTo(138, 70);
  g.lineTo(144, 70);
  g.stroke();
  skates(UMBER, 0);
  g.strokeStyle = LINEN;
  g.lineWidth = 2;
  for (const [x, y, r] of [
    [84, 366, 0.1],
    [176, 338, -0.5],
  ]) {
    g.save();
    g.translate(x, y);
    g.rotate(r);
    g.strokeRect(-12, -8, 32, 12);
    g.restore();
  }
  // the name, cut in wood type across the jacket
  g.save();
  g.translate(130, 176);
  g.rotate(-0.08);
  g.font = "30px Wood, 'Alfa Slab One', serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = UMBER;
  g.fillText('SUGAR', 3, 3);
  g.fillStyle = LINEN;
  g.fillText('SUGAR', 0, 0);
  g.restore();
}

/** PASTE: a black silhouette cut from a photocopy, with a white scissor edge, a fluoro tag and tape at the joints. */
function drawPaste(g, W, H, rnd) {
  const limbs = [
    [
      [150, 112],
      [196, 60],
      [214, 18],
    ], // the arm up, holding the tape
    [
      [104, 116],
      [78, 170],
      [62, 206],
    ], // the arm back
    [
      [112, 222],
      [100, 290],
      [84, 366],
    ], // the leg down
    [
      [146, 222],
      [190, 270],
      [176, 338],
    ], // the leg tucked
  ];
  const body = () => {
    g.beginPath();
    g.moveTo(98, 106);
    g.lineTo(160, 104);
    g.lineTo(158, 226);
    g.lineTo(102, 228);
    g.closePath();
  };
  const head = () => {
    g.beginPath();
    g.arc(130, 72, 30, 0, TAU);
  };
  const shape = (col, grow) => {
    g.fillStyle = col;
    g.strokeStyle = col;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const l of limbs) {
      g.lineWidth = 26 + grow;
      g.beginPath();
      g.moveTo(...l[0]);
      g.lineTo(...l[1]);
      g.lineTo(...l[2]);
      g.stroke();
    }
    body();
    g.lineWidth = grow || 1;
    g.fill();
    if (grow) g.stroke();
    head();
    g.fill();
    if (grow) g.stroke();
    // the beanie, folded up at the brim
    g.beginPath();
    g.ellipse(130, 50, 31 + grow / 2, 22 + grow / 2, 0, Math.PI, TAU);
    g.fill();
  };
  // the scissor edge: a white margin, a little ragged
  g.save();
  g.translate(1.5, 1);
  shape('#F4F1EA', 18);
  g.restore();
  shape('#111111', 0);
  // white marker lines: the beanie fold, goggles, the hood's edge and a zip
  g.strokeStyle = '#F4F1EA';
  g.lineCap = 'round';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(100, 54);
  g.lineTo(160, 54);
  g.stroke();
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(108, 76);
  g.lineTo(152, 76);
  g.stroke();
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(104, 112);
  g.quadraticCurveTo(130, 128, 156, 110);
  g.stroke();
  g.beginPath();
  g.moveTo(130, 124);
  g.lineTo(129, 224);
  g.stroke();
  // the tag, sprayed across the chest in fluoro pink
  g.save();
  g.translate(130, 176);
  g.rotate(-0.22);
  g.font = '34px Marker, cursive';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#FF3EA5';
  g.fillText('PASTE', 0, 0);
  g.restore();
  // packing tape at the hand and the knees, where the cut-out was taped together
  const tape = (x, y, r) => {
    g.save();
    g.translate(x, y);
    g.rotate(r);
    g.fillStyle = 'rgba(200,180,138,0.92)';
    g.fillRect(-22, -8, 44, 16);
    g.fillStyle = 'rgba(255,246,220,0.35)';
    g.fillRect(-22, -6, 44, 3);
    g.restore();
  };
  tape(208, 30, 0.9);
  tape(100, 290, -0.3);
  tape(190, 270, 0.5);
  tape(80, 172, 1.1);
  // toner speckle
  g.fillStyle = 'rgba(17,17,17,0.6)';
  for (let i = 0; i < 160; i++) {
    g.beginPath();
    g.arc(rnd() * W, rnd() * H, 0.6 + rnd() * 1.3, 0, TAU);
    g.fill();
  }
}

const _d = new THREE.Vector3(),
  _r = new THREE.Vector3(),
  _x = new THREE.Vector3(),
  _z = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _t = new THREE.Vector3();

/** The rival's figure and their swing line.  update() places them; `anchor` (or null) is where the line is caught. */
export class RivalFigure {
  constructor(scene, mediumId) {
    const spec = RIVALS[mediumId];
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 384;
    const draw = () => {
      const g = c.getContext('2d');
      g.clearRect(0, 0, 256, 384);
      spec.draw(g, 256, 384, mulberry32(hashStr(mediumId)));
    };
    draw();
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    if (document.fonts)
      Promise.all(
        ['34px Marker', '34px Letter', '22px Banknote', '20px Deco', '26px Brush', '30px Wood', 'bold 14px Caption'].map((f) => document.fonts.load(f)),
      ).then(
        () => {
          draw();
          this.tex.needsUpdate = true;
        },
        () => {},
      );
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, alphaTest: 0.5, side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 2.62).translate(0, 1.31, 0), this.mat);
    this.mesh.frustumCulled = false;
    this.lineMat = new THREE.MeshBasicMaterial({ color: spec.tape, side: THREE.DoubleSide, fog: false });
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 1).translate(0, 0.5, 0), this.lineMat);
    this.line.frustumCulled = false;
    this.line.visible = false;
    this.group = new THREE.Group();
    this.group.add(this.mesh, this.line);
    if (spec.trail) this._trail(spec.trail);
    scene.add(this.group);
    this.scene = scene;
    this.flip = 1;
  }

  /** A ribbon left hanging behind the hand for a couple of seconds, narrowing as it goes (BURIN's guilloche,
   *  HEADLINER's light trail).  One mesh, rebuilt each frame from the last few dozen points. */
  _trail(colour) {
    const N = 40,
      geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < N - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    this.trail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide, fog: false }));
    this.trail.frustumCulled = false;
    this.trail.visible = false;
    this.trailPts = [];
    this.trailT = 0;
    this.group.add(this.trail);
  }
  _trailUpdate(cam, hand, on, dt) {
    const P = this.trailPts;
    this.trailT += dt;
    if (on && this.trailT > 0.06) {
      this.trailT = 0;
      P.unshift({ p: hand.clone(), age: 0 });
      if (P.length > 40) P.pop();
    }
    for (const q of P) q.age += dt;
    while (P.length && P[P.length - 1].age > 2.4) P.pop();
    const pos = this.trail.geometry.attributes.position,
      a = pos.array;
    this.trail.visible = P.length > 2;
    if (!this.trail.visible) return;
    for (let i = 0; i < 40; i++) {
      const e = P.length - 1,
        q = P[Math.min(i, e)],
        nx = P[Math.min(i + 1, e)],
        pv = P[Math.min(Math.max(i - 1, 0), e)];
      _d.copy(pv.p).sub(nx.p);
      if (_d.lengthSq() < 1e-6) _d.set(0, 1, 0);
      _x.copy(cam.position).sub(q.p).cross(_d).normalize();
      // a guilloche ribbon: its width breathes along its length, and it thins away with age
      const w = 0.32 * (1 - q.age / 2.4) * (0.75 + 0.25 * Math.sin(i * 1.3)) * (i < P.length ? 1 : 0);
      a[i * 6] = q.p.x + _x.x * w;
      a[i * 6 + 1] = q.p.y + _x.y * w;
      a[i * 6 + 2] = q.p.z + _x.z * w;
      a[i * 6 + 3] = q.p.x - _x.x * w;
      a[i * 6 + 4] = q.p.y - _x.y * w;
      a[i * 6 + 5] = q.p.z - _x.z * w;
    }
    pos.needsUpdate = true;
  }

  /** Stand or swing at `pos` (the feet), facing the camera; `dirX/dirZ` is the way they are going (for the flip). */
  update(cam, pos, anchor, dirX = 0, dirZ = 0, dt = 1 / 60) {
    this.mesh.position.copy(pos);
    // a cut-out turns to the camera about its upright, and is turned over to face the way it is going
    this.mesh.rotation.set(0, Math.atan2(cam.position.x - pos.x, cam.position.z - pos.z), 0);
    _r.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const side = dirX * _r.x + dirZ * _r.z;
    if (Math.abs(side) > 0.2) this.flip = side > 0 ? 1 : -1;
    this.mesh.scale.x = this.flip;
    if (anchor) {
      // the tape runs from the raised hand to where it is stuck, turned about its length to face the camera
      const hand = _d.set(pos.x + 0.59 * this.flip * Math.cos(this.mesh.rotation.y), pos.y + 2.5, pos.z - 0.59 * this.flip * Math.sin(this.mesh.rotation.y));
      const ay = _r.copy(anchor).sub(hand),
        L = ay.length();
      ay.divideScalar(L || 1);
      const ax = _x.copy(cam.position).sub(hand).cross(ay).normalize(),
        az = _z.copy(ax).cross(ay);
      this.line.matrixAutoUpdate = false;
      this.line.matrix
        .makeBasis(ax, ay, az)
        .scale(_s.set(1, L, 1))
        .setPosition(hand);
      this.line.visible = true;
    } else this.line.visible = false;
    if (this.trail) this._trailUpdate(cam, _t.set(pos.x, pos.y + 2.2, pos.z), !!anchor, dt);
  }

  dispose() {
    this.scene.remove(this.group);
    this.mesh.geometry.dispose();
    this.line.geometry.dispose();
    this.mat.dispose();
    this.lineMat.dispose();
    this.tex.dispose();
    if (this.trail) {
      this.trail.geometry.dispose();
      this.trail.material.dispose();
    }
  }
}

// -------------------------------------------------------------------------------------------- the race
/**
 * A race against the district's rival through a ring course on the real streets.  The rival takes the same line,
 * dipping between the rings as they swing, at a pace set by the job's level and kept close: they ease off when far
 * ahead and push when far behind, so the race is decided at the end.  Thread every ring before they finish.
 * The course is seeded by the rival, so it is the same every time.  Each win sets up a faster rematch: the rival
 * trains (a little more pace per win, up to REMATCH_TIERS) and eases off less when ahead.
 */
export const REMATCH_TIERS = 4;
/** The rival's pace factor and the least they ease off to, for a race after `wins` wins. */
export function rematchPace(wins) {
  const t = Math.min(wins || 0, REMATCH_TIERS);
  return { k: 1 + 0.045 * t, ease: 0.78 + 0.04 * t };
}

export class RivalCall extends Call {
  constructor() {
    super();
    this.type = 'rival';
    this.title = 'Rival race';
    this.brief = '';
  }
  prepare(run, site) {
    const m = MEDIA[site.medium];
    const rec = (run.save.data.rivals || {})[m.id] || {};
    this.m = m;
    this.spec = RIVALS[m.id];
    this.wins = rec.wins || 0;
    this.title = m.rival + (this.wins ? ' wants a rematch' : ' wants a race');
    this.brief = this.wins
      ? 'Rematch ' +
        Math.min(this.wins, REMATCH_TIERS) +
        ' of ' +
        REMATCH_TIERS +
        ': they have been training' +
        (rec.best ? '. Your best: ' + fmtTime(rec.best) : '')
      : 'Through the start gate together, then thread every ring before ' + m.rival + ' does.';
    for (let i = 0; i < 14; i++) {
      const a = run.rnd() * TAU;
      const path = streetPath(run.game.world.streets, site.x, site.z, 760, run.rnd, Math.cos(a), Math.sin(a));
      if (path && path.length > 600) {
        this.path = path;
        this.start = { x: path.pts[0].x, y: 0, z: path.pts[0].z };
        return true;
      }
    }
    return false;
  }
  begin(run) {
    const pts = samplePath(this.path, 48, 16);
    const phase = run.rnd() * TAU,
      amp = 4 + run.rnd() * 5;
    this.rings = courseRings(run, pts, phase, amp, 44, this.spec.ring);
    this.i = 0;
    this.total = this.rings.length;
    this.gated = false;
    if (this.rings[0]) this.rings[0].active = true;
    // the rival's line: from the start, through every ring's centre
    const s = this.start;
    this.route = [{ x: s.x, y: 1, z: s.z, s: 0 }];
    for (const r of this.rings) {
      const p = this.route[this.route.length - 1];
      this.route.push({ x: r.pos.x, y: r.pos.y, z: r.pos.z, s: p.s + Math.hypot(r.pos.x - p.x, r.pos.y - p.y, r.pos.z - p.z) });
    }
    this.len = this.route[this.route.length - 1].s;
    // the race is timed from the gate
    const raced = this.len - this.route[1].s;
    this.par = { gold: raced / 23, silver: raced / 17.5 };
    this.rm = rematchPace(this.wins);
    this.pace = (17 + (this.site.level || 2) * 1.1) * this.rm.k;
    this.rs = 0;
    this.wait = 1.6;
    this.gap = 0;
    this.fig = new RivalFigure(run.game.scene, this.m.id);
    this.pos = new THREE.Vector3(s.x, 0, s.z);
    this.anchor = new THREE.Vector3();
    this._place(run, 0);
    this.off = run.ents.on('ring', (r) => {
      if (r !== this.rings[this.i]) return;
      run.ents.removeRing(r);
      this.i++;
      run.addFlow(5);
      run.game.audio.play('ring', 1, 1 + this.i * 0.04);
      if (this.rings[this.i]) this.rings[this.i].active = true;
      if (!this.gated) {
        // through the gate side by side: from here it is a race
        this.gated = true;
        this.wait = 0;
        if (this.rings[this.i]) gateFling(run, this.rings[this.i]);
      }
    });
    run.toast(
      this.m.rival + ': "' + (this.wins && this.spec.again ? this.spec.again : this.spec.taunt) + '"',
      'Thread the ' + this.spec.ringWord + ' rings. First through the last one wins',
    );
  }

  /** Where the rival is at distance `s` along the route, with their swing's dip and the point the line is caught. */
  _place(run, dt) {
    const R = this.route;
    let k = 1;
    while (k < R.length - 1 && R[k].s < this.rs) k++;
    const a = R[k - 1],
      b = R[k],
      L = Math.max(1e-3, b.s - a.s),
      u = clamp((this.rs - a.s) / L, 0, 1);
    const dip = Math.sin(Math.PI * u) * Math.min(7, L * 0.13) * (k > 1 ? 1 : 0.4);
    this.pos.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - dip - 1.3, a.z + (b.z - a.z) * u);
    if (this.rs <= 0) this.pos.y = run.game.world.city.heightAt(this.pos.x, this.pos.z);
    this.anchor.set((a.x + b.x) / 2 + (b.x - a.x) * 0.2, Math.max(a.y, b.y) + 18, (a.z + b.z) / 2 + (b.z - a.z) * 0.2);
    this.fig.update(run.game.camera, this.pos, this.rs > 0 ? this.anchor : null, b.x - a.x, b.z - a.z, dt);
  }

  update(run, dt) {
    if (this.gated) this.elapsed = (this.elapsed || 0) + dt;
    if (this.i >= this.total) return run.finishCall(true, 14 + this.total * 0.5, 'You beat ' + this.m.rival);
    // how far along the course the hero is: the last ring threaded, plus the way to the next
    const p = run.player.pos,
      nx = this.route[this.i + 1];
    const ps = this.route[this.i].s + Math.max(0, this.route[this.i + 1].s - this.route[this.i].s - Math.hypot(nx.x - p.x, nx.y - p.y, nx.z - p.z));
    // up to the gate the rival keeps alongside, a couple of metres back; after it they race
    if (!this.gated) this.rs = clamp(ps - 2, 0, this.route[1].s);
    this.gap = ps - this.rs;
    if (this.gated && (this.wait -= dt) <= 0) this.rs += this.pace * clamp(1 + this.gap * 0.0014, this.rm.ease, 1.16) * dt;
    if (this.rs >= this.len) {
      this.rs = this.len;
      this._place(run, dt);
      return run.finishCall(false, 0, this.m.rival + ' got there first');
    }
    this._place(run, dt);
    const r = this.rings[this.i];
    this.target = { x: r.pos.x, y: r.pos.y, z: r.pos.z };
  }
  cleanup(run) {
    if (this.off) this.off();
    for (const r of this.rings || []) run.ents.removeRing(r);
    if (this.fig) {
      this.fig.dispose();
      this.fig = null;
    }
  }
  progress() {
    if (!this.gated) return 'Through the start gate with ' + this.m.rival;
    const g = Math.round(this.gap);
    return `Rings ${this.i - 1}/${this.total - 1} · ` + (g >= 0 ? 'ahead by ' + g + ' m' : this.m.rival + ' ahead by ' + -g + ' m');
  }
}
CALLS.rival = RivalCall;
const fmtTime = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
