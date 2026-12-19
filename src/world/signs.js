// Shop signs lettered in another script as well as English, where the neighbourhood's signs are (src/world/media.js
// SIGN_HOODS marks the ground; Chinatown is the first).  The signs are a small atlas of real, everyday shop words in
// Traditional Chinese, set in the device's own CJK typeface with the English beside them, on the plain boards of
// the street (no novelty "oriental" lettering, no dragons or lanterns).  The building shader picks a board from the
// atlas for each shopfront on that ground (src/world/cityrender.js).
// A native reader's review of these signs is still owed; until then they stay to plain, common shop words.
import * as THREE from 'three';

/** [Traditional Chinese, English] for each board.  Plain words for the shops on the street. */
export const SHOP_SIGNS = [
  ['餐廳', 'RESTAURANT'],
  ['麵包店', 'BAKERY'],
  ['茶行', 'TEA'],
  ['藥材行', 'HERBS'],
  ['書店', 'BOOKS'],
  ['理髮店', 'BARBER'],
  ['珠寶行', 'JEWELRY'],
  ['海鮮', 'SEAFOOD'],
  ['點心', 'DIM SUM'],
  ['銀行', 'BANK'],
  ['律師', 'ATTORNEY'],
  ['牙醫', 'DENTIST'],
  ['旅行社', 'TRAVEL'],
  ['中醫', 'CLINIC'],
  ['雜貨店', 'GROCERY'],
  ['燒臘', 'ROAST MEATS'],
  ['粥麵', 'CONGEE · NOODLES'],
  ['花店', 'FLORIST'],
  ['電器', 'ELECTRONICS'],
  ['麵家', 'NOODLES'],
];
// board and lettering colours: red and gold, green and white, cream and red, black and gold, white and blue
const BOARDS = [
  ['#a8231c', '#f2c94c'],
  ['#1f5b3a', '#f6f1e3'],
  ['#efe3c4', '#a8231c'],
  ['#151515', '#e8b923'],
  ['#f6f1e3', '#1d3f8f'],
];
export const SIGN_COLS = 4,
  SIGN_ROWS = 5;
const CJK = '"PingFang TC", "Noto Sans CJK TC", "Noto Sans TC", "Microsoft JhengHei", "Heiti TC", "Source Han Sans TC", "Noto Sans CJK SC", sans-serif';

/** Can this device draw the characters?  Without a CJK face they come out as empty boxes, and then the boards are English only. */
function hasCJK() {
  const c = document.createElement('canvas');
  c.width = 40;
  c.height = 40;
  const g = c.getContext('2d');
  const draw = (ch) => {
    g.clearRect(0, 0, 40, 40);
    g.font = '32px ' + CJK;
    g.fillStyle = '#000';
    g.fillText(ch, 2, 32);
    return g.getImageData(0, 0, 40, 40).data.join(',');
  };
  const a = draw('餐'),
    b = draw('廳'),
    tofu = draw('\uE000');
  return a !== b && a !== tofu;
}

/** The atlas: one board per sign, four across and five down. */
export function signAtlas() {
  const CW = 256,
    CH = 56,
    c = document.createElement('canvas');
  c.width = CW * SIGN_COLS;
  c.height = CH * SIGN_ROWS;
  const g = c.getContext('2d'),
    cjk = hasCJK();
  SHOP_SIGNS.forEach(([zh, en], i) => {
    const x = (i % SIGN_COLS) * CW,
      y = Math.floor(i / SIGN_COLS) * CH,
      [bg, fg] = BOARDS[i % BOARDS.length];
    g.fillStyle = bg;
    g.fillRect(x, y, CW, CH);
    g.strokeStyle = fg;
    g.lineWidth = 2;
    g.strokeRect(x + 4, y + 4, CW - 8, CH - 8);
    g.fillStyle = fg;
    g.textBaseline = 'middle';
    if (cjk) {
      g.font = `700 34px ${CJK}`;
      g.textAlign = 'left';
      g.fillText(zh, x + 14, y + CH / 2 + 1);
      const zw = g.measureText(zh).width;
      let s = 17;
      g.font = `700 ${s}px "Helvetica Neue", Arial, sans-serif`;
      while (g.measureText(en).width > CW - zw - 40 && s > 9) {
        s--;
        g.font = `700 ${s}px "Helvetica Neue", Arial, sans-serif`;
      }
      g.textAlign = 'right';
      g.fillText(en, x + CW - 14, y + CH / 2 + 1);
    } else {
      g.font = '700 24px "Helvetica Neue", Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText(en, x + CW / 2, y + CH / 2 + 1);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.userData = { cjk };
  return t;
}

/** GLSL for the building shader: the board for shop `sh` (0-1) at the sign band's coordinates, on lettered ground. */
export const SIGNS_GLSL = /* glsl */ `
uniform sampler2D uSigns, uMediaB; uniform vec4 uMediaBox;
float signScript(vec2 xz){ return texture2D(uMediaB, (xz - uMediaBox.xy) * uMediaBox.zw).w; }
vec3 signBoard(float sh, vec2 st){
  float i = floor(fract(sh * 7.31) * ${SHOP_SIGNS.length}.0);
  vec2 cell = vec2(mod(i, ${SIGN_COLS}.0), floor(i / ${SIGN_COLS}.0));
  return texture2D(uSigns, vec2((cell.x + st.x) / ${SIGN_COLS}.0, 1.0 - (cell.y + 1.0 - st.y) / ${SIGN_ROWS}.0)).rgb;
}`;

// ---------------------------------------------------------------- the words on the city's shop signs
// Every storefront the data knows is lettered with a plain word for what it is (DELI, PIZZA, LAUNDROMAT, FOR LEASE:
// tools/lots.py picks it from the shop's OpenStreetMap kind), never a business's name.  The words are set four ways,
// one per channel of a single atlas: a heavy grotesque for delis and groceries, a slab for diners and hardware, a
// thin deco face for bars and salons, and engraved capitals for banks and hotels.  The shader picks the channel.
export const WORD_COLS = 8,
  WORD_W = 256,
  WORD_H = 40;
const WORD_FACES = [
  '900 {s}px "Arial Black", "Helvetica Neue", Arial, sans-serif',
  '{s}px Wood, Georgia, serif',
  '{s}px Deco, "Avenir Next", sans-serif',
  '{s}px Banknote, "Times New Roman", serif',
];

/** The atlas for `words` (index 0 is the unknown name: left empty).  Resolves once the faces have loaded. */
export async function wordAtlas(words) {
  if (document.fonts) await Promise.all(['40px Wood', '40px Deco', '40px Banknote'].map((f) => document.fonts.load(f).catch(() => null)));
  const rows = Math.ceil(words.length / WORD_COLS),
    W = WORD_COLS * WORD_W,
    H = rows * WORD_H;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const out = new Uint8Array(W * H * 4);
  WORD_FACES.forEach((face, ch) => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    words.forEach((wd, i) => {
      if (!wd) return;
      const x = (i % WORD_COLS) * WORD_W + WORD_W / 2,
        y = Math.floor(i / WORD_COLS) * WORD_H + WORD_H / 2 + 1;
      let s = 30;
      g.font = face.replace('{s}', s);
      const tw = g.measureText(wd).width,
        room = WORD_W - 14;
      // long words are squeezed rather than shrunk, the way a sign painter fits them to the board
      g.save();
      g.translate(x, y);
      if (tw > room) g.scale(room / tw, 1);
      g.fillText(wd, 0, 0);
      g.restore();
    });
    const px = g.getImageData(0, 0, W, H).data;
    for (let i = 0; i < W * H; i++) out[i * 4 + ch] = px[i * 4 + 3];
  });
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat);
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  t.userData = { rows };
  return t;
}

/** GLSL: the coverage (0-1) of sign word `w` in lettering style `face` (0-3) at st in [0,1]^2 of its box. */
export const WORDS_GLSL = /* glsl */ `
uniform sampler2D uWords; uniform float uWordRows;
float wordInk(float w, float face, vec2 st){
  if (w < .5 || uWordRows < .5 || st.x < 0.0 || st.x > 1.0 || st.y < 0.0 || st.y > 1.0) return 0.0;
  vec2 cell = vec2(mod(w, ${WORD_COLS}.0), floor(w / ${WORD_COLS}.0));
  vec4 t = texture2D(uWords, vec2((cell.x + st.x) / ${WORD_COLS}.0, (cell.y + 1.0 - st.y) / uWordRows));
  return face < .5 ? t.r : face < 1.5 ? t.g : face < 2.5 ? t.b : t.a;
}`;
