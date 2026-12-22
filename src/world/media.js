// A medium per district.  The hero, the markers and the interface are always drawn as a comic; the city around them
// is printed in the medium of the place.  The rule: medium follows place, palette follows the clock.  Each medium
// has a fixed ink set and a day and a night paper stock; the time of day still lights the scene underneath, and
// the print pass (src/player/motionfx.js) restyles every pixel of the city by where it is in the world.
//
//   The Engraved Note   Financial District, Tribeca, the Battery          line engraving, stock-certificate inks
//   The Photocopy       SoHo to the East Village, Chinatown, the LES       toner on bond paper, two spot inks
//   The Silkscreen      Chelsea, Flatiron, Gramercy, Stuy Town            flat CMY plates, a black key off register
//   Neon & Deco         Midtown, Hell's Kitchen, Murray Hill, Turtle Bay   Deco bands by day, tubes at night
//   The Picture Book    Central Park, the Upper West and East Sides        watercolour wash on cold-press paper
//   The Relief Print    Morningside Heights to Inwood, Harlem, El Barrio   linocut: key block, colour block, gouge
//
// The district map is built at load from the real neighbourhood outlines (assets/data/places.json): one weight per
// medium, blurred so that districts meet along a band about 150 m wide, packed into two textures the shaders read
// by world position.  Where two media meet, the print pass tears the page along that band (a collage edge).
//
// Held districts (the campaign): the Halcyon drone network holds districts and the player frees them one by one.
// A held district is printed machine-made (cool, flat, drained of warmth; the print pass grades it, see heldGrade in
// src/player/mediumpass.js) and never shows its medium; a freed one is the comic print, with its medium if the media
// are on.  world.media.setHeld(ids), liberate(id, x, z) and isHeld(x, z) below; ?held=all or ?held=midtown,fidi at boot.
import * as THREE from 'three';

export const MEDIA = [
  {
    id: 'engraved',
    name: 'The Engraved Note',
    district: 'fidi',
    rate: 8,
    hoods: ['MN0101', 'MN0102', 'MN0191'],
    // cream bond, intaglio green, black; spots: vermilion, ticker gold, chart blue.  Night: green-black paper, gold lines
    day: { paper: '#F2EAD3', ink: '#1F4D3A', key: '#1B1B1F' },
    night: { paper: '#0E2018', ink: '#C9A44C', key: '#06100B' },
    spots: ['#B5372C', '#C9A44C', '#5C7F95'],
    extra: '#1F4D3A',
    debug: '#2f7a55',
    rival: 'BURIN',
    boss: 'LEDGER',
    tool: 'burin',
    plate: 'Engraved',
    wipe: 'ticker ribbon',
    line: 'ticker tape',
    lettering: 'banknote capitals',
    sets: [
      { id: 'bonds', name: 'Bond certificates', n: 20 },
      { id: 'rubbings', name: 'Parade-marker rubbings', n: 12 },
    ],
    // office navy and charcoal, white and pale-blue shirts, a camel coat, a messenger's green
    wardrobe: {
      shirts: ['#1d2433', '#2e3138', '#E9E6DC', '#a9c1d9', '#b08d5b', '#141414', '#6b7078', '#3e5a4a', '#8c2f2a'],
      pants: ['#1b1f2a', '#2e3138', '#4a4d55', '#7a6a52', '#141414'],
    },
  },
  {
    id: 'photocopy',
    name: 'The Photocopy',
    district: 'downtown',
    rate: 8,
    hoods: ['MN0201', 'MN0202', 'MN0203', 'MN0301', 'MN0302', 'MN0303'],
    // bond paper and toner; spots: fluoro pink, safety yellow, ballpoint blue; kraft for pasted-down ground.  Night: a reversed copy on charcoal
    day: { paper: '#F4F1EA', ink: '#111111', key: '#111111' },
    night: { paper: '#1E2129', ink: '#ECE8DD', key: '#000000' },
    spots: ['#FF3EA5', '#F5E10A', '#2B59C3'],
    extra: '#C8B48A',
    debug: '#ff3ea5',
    rival: 'PASTE',
    boss: 'GRIDLOCK',
    tool: 'long-arm stapler',
    plate: 'Photocopy',
    wipe: 'scan bar',
    line: 'packing tape',
    lettering: 'marker on tape',
    sets: [
      { id: 'zine', name: 'Zine pages', n: 24 },
      { id: 'flyers', name: 'Gig flyers', n: 12 },
    ],
    // what the locals wear (src/world/crowd.js): black and charcoal, white tees, a red plaid, army green, worn denim, the odd fluoro
    wardrobe: {
      shirts: ['#151515', '#2b2b2b', '#ECE8DD', '#a8322b', '#4f5a3a', '#5f7fa6', '#6b4a33', '#FF3EA5', '#F5E10A'],
      pants: ['#121212', '#26303d', '#3d5a80', '#55565a', '#8c7b5e'],
    },
  },
  {
    id: 'silkscreen',
    name: 'The Silkscreen',
    district: 'chelsea',
    rate: 12,
    hoods: ['MN0401', 'MN0501', 'MN0602', 'MN0601'],
    // gallery white, black key; plates: magenta, cyan, yellow; silver for greys.  Night: a blue-black stock, the plates printed where there is light
    day: { paper: '#FAFAF7', ink: '#1A1A1A', key: '#1A1A1A' },
    night: { paper: '#1A1D2A', ink: '#FAFAF7', key: '#000000' },
    spots: ['#E6007E', '#00A7E1', '#FFE600'],
    extra: '#BFC3C7',
    debug: '#00a7e1',
    rival: 'PROOF',
    boss: 'SKYLARK',
    tool: 'squeegee',
    plate: 'Silkscreen',
    wipe: 'squeegee pull',
    line: 'squeegee pull',
    lettering: 'CMY plate split',
    sets: [
      { id: 'proofs', name: "Artist's proofs", n: 20 },
      { id: 'invites', name: 'Opening invitations', n: 10 },
      { id: 'seeds', name: 'High Line seed packets', n: 8 },
    ],
    // gallery sitters and art handlers: black, white, concrete grey, denim, a handler's orange, the odd process colour
    wardrobe: {
      shirts: ['#1A1A1A', '#FAFAF7', '#8f949a', '#E6007E', '#00A7E1', '#FFE600', '#3d5a80', '#BFC3C7', '#e8742c'],
      pants: ['#1A1A1A', '#2b3150', '#8f949a', '#3d5a80', '#d9d4c7'],
    },
  },
  {
    id: 'neon',
    name: 'Neon & Deco',
    district: 'midtown',
    rate: 12,
    hoods: ['MN0502', 'MN0402', 'MN0603', 'MN0604', 'MN0661'],
    // limestone and night navy; tubes: neon red, neon cyan, bulb amber; Deco gold for the day bands
    day: { paper: '#E7DCC6', ink: '#0B1033', key: '#0B1033' },
    night: { paper: '#0B1033', ink: '#3CF2FF', key: '#04061A' },
    spots: ['#FF2E4C', '#3CF2FF', '#FFB547'],
    extra: '#D4AF37',
    debug: '#ffb547',
    rival: 'HEADLINER',
    boss: 'MARQUEE',
    tool: "tube-bender's torch",
    plate: 'Neon',
    wipe: 'neon flick-on',
    line: 'neon tube',
    lettering: 'tubes and Deco capitals',
    sets: [
      { id: 'letters', name: 'Neon letters', n: 20 },
      { id: 'cards', name: 'Window cards', n: 12 },
      { id: 'tiles', name: 'Constellation tiles', n: 12 },
    ],
    // theatregoers and commuters: night navy, black, limestone, an usher's burgundy, Deco gold, a red coat, sky blue
    wardrobe: {
      shirts: ['#0B1033', '#1c1c22', '#E7DCC6', '#7a1f2e', '#c9a43c', '#d94c3d', '#2a5c8a', '#5a5f6a', '#ece6d6'],
      pants: ['#141414', '#1b2036', '#3a3f4a', '#6b5a44', '#0B1033'],
    },
  },
  {
    id: 'picture',
    name: 'The Picture Book',
    district: 'uptown',
    rate: 12,
    hoods: ['MN6491', 'MN0701', 'MN0702', 'MN0703', 'MN0801', 'MN0802', 'MN0803'],
    // cold-press paper, sepia pen; washes: leaf green, cerulean, coral; lavender for the shadows.  Night: an indigo wash with gouache
    day: { paper: '#F7F1E3', ink: '#5B4636', key: '#5B4636' },
    night: { paper: '#262B57', ink: '#F7F1E3', key: '#121530' },
    spots: ['#7FA36B', '#8DB6D9', '#E98A6D'],
    extra: '#B9B2D6',
    debug: '#7fa36b',
    rival: 'FIELD NOTES',
    boss: 'CANOPY',
    tool: 'sable brush',
    plate: 'Watercolour',
    wipe: 'page turn',
    line: 'wet brush',
    lettering: 'brush',
    sets: [
      { id: 'leaves', name: 'Pressed leaves', n: 20 },
      { id: 'birds', name: 'Bird sketch cards', n: 15 },
      { id: 'pages', name: 'Picture-book pages', n: 8 },
    ],
    // dog walkers, birders and museumgoers: camel, cream, navy, field green, coral, lavender, oatmeal, a cerulean mac
    wardrobe: {
      shirts: ['#c19a6b', '#F7F1E3', '#2c3a5a', '#4f6b45', '#E98A6D', '#B9B2D6', '#d8cdb6', '#8DB6D9', '#7a5c45'],
      pants: ['#2c3a5a', '#5B4636', '#7a6a52', '#d8cdb6', '#3a4a3a'],
    },
  },
  {
    id: 'relief',
    name: 'The Relief Print',
    district: 'harlem',
    rate: 12,
    hoods: ['MN0901', 'MN0902', 'MN0903', 'MN1001', 'MN1002', 'MN1101', 'MN1102', 'MN1191', 'MN1201', 'MN1202', 'MN1203', 'MN1291', 'MN1292'],
    // linen and umber; colour blocks: poster red, teal, brass; mural green.  Night: dusk violet stock, brass lines
    day: { paper: '#EFE4CF', ink: '#2A1D17', key: '#2A1D17' },
    night: { paper: '#4E3A78', ink: '#E0B04A', key: '#160E1C' },
    spots: ['#D1342F', '#4FA3A5', '#E0B04A'],
    extra: '#3E8E5E',
    debug: '#d1342f',
    rival: 'SUGAR',
    boss: 'HALCYON PRIME',
    tool: 'gouge',
    plate: 'Relief',
    wipe: 'press roller',
    line: 'carved gouge',
    lettering: 'wood type',
    sets: [
      { id: 'blocks', name: 'Linocut blocks', n: 20 },
      { id: 'labels', name: 'Record labels', n: 12 },
      { id: 'birdplates', name: 'Bird plates', n: 15 },
    ],
    // students, neighbours on the stoops, people on their way somewhere: the district's own inks worn every day
    // (umber, linen, dusk violet, mustard, teal, brick red, mural green) over denim, charcoal and stone
    wardrobe: {
      shirts: ['#2A1D17', '#EFE4CF', '#3B2A5A', '#D9A63E', '#4FA3A5', '#B8322D', '#3E8E5E', '#22304a', '#857a6c'],
      pants: ['#1d2433', '#2A1D17', '#4a4d55', '#3b3f58', '#7a6a52'],
    },
  },
];
export const MEDIUM_BY_HOOD = {};
MEDIA.forEach((m, i) => {
  for (const h of m.hoods) MEDIUM_BY_HOOD[h] = i;
});
/** The six districts the campaign can hold, in the order of MEDIA (one medium each). */
export const DISTRICTS = MEDIA.map((m) => m.district);

/** The districts named by ?held= (all, none, or a comma list of district ids), for screenshots and tests. */
export function heldFromQuery(search) {
  const q = new URLSearchParams(search).get('held');
  if (!q || q === 'none') return [];
  if (q === 'all') return DISTRICTS.slice();
  return q
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

// Quiet ground: memorials and burial grounds.  The medium there is calm (no boil, no spot inks), nothing is placed
// there to find or race through, and no sound words are lettered over it.  r in metres.
/** Neighbourhoods whose shop signs carry Traditional Chinese as well as English (Chinatown). */
export const SIGN_HOODS = ['MN0301'];

export const QUIET = [
  { name: 'National September 11 Memorial', lat: 40.7115, lon: -74.0134, r: 120 },
  { name: 'African Burial Ground National Monument', lat: 40.7147, lon: -74.0042, r: 45 },
  { name: 'Trinity Churchyard', lat: 40.708, lon: -74.0122, r: 55 },
  { name: "St. Paul's Chapel churchyard", lat: 40.7112, lon: -74.009, r: 45 },
  { name: 'First Shearith Israel Graveyard', lat: 40.7123, lon: -73.998, r: 20 },
  { name: 'New York Marble Cemetery', lat: 40.7252, lon: -73.9903, r: 28 },
  { name: 'New York City Marble Cemetery', lat: 40.7249, lon: -73.9872, r: 32 },
  { name: 'Trinity Church Cemetery and Mausoleum', lat: 40.834, lon: -73.946, r: 170 },
];

// --------------------------------------------------------------------------------------------- the district map
const CELL = 30; // metres per texel
const BLUR = 2; // box radius in cells; three passes come close to a Gaussian (about 150 m of blend)
// the held map is finer: held and free ground meet along a band of about 40 m (two passes of a three-cell box)
const HCELL = 15;
const WAVE_T = 3; // seconds for the colour to flood back across a district
const SPLASH_T = 1.1; // ...and for a delivery's blot to burst
const FADE_T = 0.6; // with reduced motion the district fades back instead
const WAVE_R0 = 60; // the wave's radius grows as r0 (e^kt - 1): a few blocks in the first second, the whole district by the end
/** The liberation wave's soft front, in metres, at radius r (wider as it travels, so it still reads far off). */
export const waveBand = (r) => 16 + r * 0.07;
const BLOT_EDGE = 34; // metres a blot's edge takes to fade (a little over two cells of the held map)
/** How far inside a blot [x, z, radius] a point is, 0 to 1: a ragged ink blot, its lobes set by where it fell. */
export function blotAt(q, x, z) {
  const dx = x - q[0],
    dz = z - q[1],
    d = Math.hypot(dx, dz);
  if (d > q[2] * 1.2 + BLOT_EDGE) return 0;
  const a = Math.atan2(dz, dx),
    p = q[0] * 0.7 + q[1] * 1.3,
    r = q[2] * (1 + 0.09 * Math.sin(3 * a + p) + 0.06 * Math.sin(5 * a - p * 1.7) + 0.04 * Math.sin(9 * a + p * 0.3));
  return clamp01((r - d) / BLOT_EDGE + 0.5);
}

// even-odd scanline fill of one neighbourhood's rings into a grid (so islands and holes come out right)
function rasterize(h, out, m, x0, z0, cell, W, H) {
  const xs = [];
  for (let row = 0; row < H; row++) {
    const z = z0 + (row + 0.5) * cell;
    xs.length = 0;
    for (const r of h.p) {
      const n = r.length / 2;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const zi = r[i * 2 + 1],
          zj = r[j * 2 + 1];
        if (zi > z !== zj > z) xs.push(r[i * 2] + ((z - zi) / (zj - zi)) * (r[j * 2] - r[i * 2]));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((xs[k] - x0) / cell - 0.5)),
        c1 = Math.min(W - 1, Math.floor((xs[k + 1] - x0) / cell - 0.5));
      for (let c = c0; c <= c1; c++) out[row * W + c] = m;
    }
  }
}
function emptyTexture() {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

/** The district map: which medium every point of the island is printed in. */
export class MediaMap {
  constructor(hoods, project) {
    let minx = 1e9,
      maxx = -1e9,
      minz = 1e9,
      maxz = -1e9;
    for (const h of hoods)
      for (const r of h.p)
        for (let i = 0; i < r.length; i += 2) {
          minx = Math.min(minx, r[i]);
          maxx = Math.max(maxx, r[i]);
          minz = Math.min(minz, r[i + 1]);
          maxz = Math.max(maxz, r[i + 1]);
        }
    const pad = 600;
    this.x0 = minx - pad;
    this.z0 = minz - pad;
    const W = (this.W = Math.ceil((maxx - minx + 2 * pad) / CELL)),
      H = (this.H = Math.ceil((maxz - minz + 2 * pad) / CELL));
    // 1. paint every neighbourhood's medium into a label grid (even-odd scanline fill, so islands and holes come out right)
    const label = new Int8Array(W * H).fill(-1);
    const fill = (h, out, m) => rasterize(h, out, m, this.x0, this.z0, CELL, W, H);
    this.unmapped = [];
    for (const h of hoods) {
      const m = MEDIUM_BY_HOOD[h.id];
      if (m === undefined) {
        this.unmapped.push(h.id);
        continue;
      }
      fill(h, label, m);
    }
    // where the shop signs are lettered in another script (src/world/signs.js): their neighbourhoods, unblurred
    const script = new Uint8Array(W * H);
    for (const h of hoods) if (SIGN_HOODS.includes(h.id)) fill(h, script, 255);
    this.script = script;
    // 2. water and everything off the map take the medium of the nearest land (breadth-first from the coast)
    const q = new Int32Array(W * H);
    let head = 0,
      tail = 0;
    for (let i = 0; i < W * H; i++) if (label[i] >= 0) q[tail++] = i;
    while (head < tail) {
      const i = q[head++],
        x = i % W,
        y = (i / W) | 0,
        m = label[i];
      if (x > 0 && label[i - 1] < 0) {
        label[i - 1] = m;
        q[tail++] = i - 1;
      }
      if (x < W - 1 && label[i + 1] < 0) {
        label[i + 1] = m;
        q[tail++] = i + 1;
      }
      if (y > 0 && label[i - W] < 0) {
        label[i - W] = m;
        q[tail++] = i - W;
      }
      if (y < H - 1 && label[i + W] < 0) {
        label[i + W] = m;
        q[tail++] = i + W;
      }
    }
    this.label = label;
    // 3. one weight per medium, blurred, so neighbouring districts meet along a soft band
    const N = MEDIA.length,
      wts = [];
    for (let m = 0; m < N; m++) {
      let a = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) a[i] = label[i] === m ? 1 : 0;
      for (let pass = 0; pass < 3; pass++) a = blur(a, W, H, BLUR);
      wts.push(a);
    }
    this.wts = wts;
    // 4. quiet ground, a soft disc each
    const quiet = new Float32Array(W * H);
    this.quiet = QUIET.map((z) => ({ ...z, ...project(z.lat, z.lon) }));
    for (const z of this.quiet) {
      const cx = (z.x - this.x0) / CELL,
        cz = (z.z - this.z0) / CELL,
        rr = z.r / CELL + 1.5;
      for (let y = Math.max(0, Math.floor(cz - rr)); y <= Math.min(H - 1, Math.ceil(cz + rr)); y++)
        for (let x = Math.max(0, Math.floor(cx - rr)); x <= Math.min(W - 1, Math.ceil(cx + rr)); x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cz) * CELL;
          quiet[y * W + x] = Math.max(quiet[y * W + x], clamp01((z.r + CELL - d) / (CELL * 1.5)));
        }
    }
    this.quietW = quiet;
    // 5. pack: media 0-3 in A, media 4-5 and quiet in B
    const A = new Uint8Array(W * H * 4),
      B = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      for (let k = 0; k < 4; k++) A[i * 4 + k] = Math.round(wts[k][i] * 255);
      B[i * 4] = Math.round(wts[4][i] * 255);
      B[i * 4 + 1] = Math.round(wts[5][i] * 255);
      B[i * 4 + 2] = Math.round(quiet[i] * 255);
      B[i * 4 + 3] = script[i];
    }
    const tex = (data) => {
      const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false;
      t.needsUpdate = true;
      return t;
    };
    this.texA = tex(A);
    this.texB = tex(B);
    this.box = new THREE.Vector4(this.x0, this.z0, 1 / (W * CELL), 1 / (H * CELL));
    // 6. the held map's districts: the same outlines at 15 m and unblurred; the rivers and the other shores are in none
    const hp = 150;
    this.hx0 = minx - hp;
    this.hz0 = minz - hp;
    const HW = (this.HW = Math.ceil((maxx - minx + 2 * hp) / HCELL)),
      HH = (this.HH = Math.ceil((maxz - minz + 2 * hp) / HCELL));
    this.dlabel = new Int8Array(HW * HH).fill(-1);
    for (const h of hoods) if (MEDIUM_BY_HOOD[h.id] !== undefined) rasterize(h, this.dlabel, MEDIUM_BY_HOOD[h.id], this.hx0, this.hz0, HCELL, HW, HH);
    this.heldSet = new Set();
    this.paint = []; // held ground printed back in colour, a delivery at a time: [x, z, radius]
    this.stain = []; // free ground going grey again, in a district Halcyon is contesting
    this.wave = null;
    this._dw = []; // each district's soft mask at 15 m, built the first time it is held
    // what the print pass reads (src/player/motionfx.js shares these objects): the held map (red: every held
    // district, green: the one being freed), its box, the wave (x, z, radius, fade) and whether anything is held
    this.heldUniforms = {
      uHeldMap: { value: emptyTexture() },
      uHeldBox: { value: new THREE.Vector4(this.hx0, this.hz0, 1 / (HW * HCELL), 1 / (HH * HCELL)) },
      uHeldWave: { value: new THREE.Vector4(0, 0, -1, 0) },
      uHeldOn: { value: 0 },
    };
  }

  // ------------------------------------------------------------------------------------------- held districts
  /** The district a point lies in ('fidi', 'downtown', 'chelsea', 'midtown', 'uptown', 'harlem'), or null off the six. */
  districtAt(x, z) {
    const cx = Math.floor((x - this.hx0) / HCELL),
      cz = Math.floor((z - this.hz0) / HCELL);
    if (cx < 0 || cz < 0 || cx >= this.HW || cz >= this.HH) return null;
    const m = this.dlabel[cz * this.HW + cx];
    return m >= 0 ? DISTRICTS[m] : null;
  }
  /** The districts held now (a wave's district stays in the list until its wave completes). */
  get held() {
    return [...this.heldSet];
  }
  /** The district whose liberation wave is playing, or null. */
  get liberating() {
    return this.wave && this.wave.kind === 'free' ? this.wave.id : null;
  }
  /** Anything held, or a wave playing: the print pass then runs in every look. */
  get heldActive() {
    return this.heldSet.size > 0 || this.stain.length > 0 || !!this.wave;
  }
  /**
   * Replace the held districts at once, with no animation (a wave in progress is dropped).  ids: district ids.
   * `paint`: blots [x, z, radius] of held ground printed back in colour (deliveries, src/game/run.js); `stain`: blots
   * of free ground Halcyon is creeping back into (a contested district).
   */
  setHeld(ids, { paint = [], stain = [] } = {}) {
    const next = new Set();
    for (const id of ids || [])
      if (DISTRICTS.includes(id)) next.add(id);
      else console.warn('setHeld: no district called', id);
    this._endWave(false, false);
    this.heldSet = next;
    this.paint = paint.map((q) => q.slice(0, 3));
    this.stain = stain.map((q) => q.slice(0, 3));
    this._compose();
  }
  /** How far a point is inside any of a list of blots, 0 to 1. */
  _in(list, x, z) {
    let k = 0;
    for (const q of list) if (k < 1) k = Math.max(k, blotAt(q, x, z));
    return k;
  }
  /** How deep a point is in stained free ground, 0 to 1 (less what a wave is washing out of it). */
  _stained(x, z) {
    if (!this.stain.length) return 0;
    const w = this.wave,
      q = w && w.kind === 'wash' ? w.q : null;
    let k = this._in(q ? this.stain.filter((s) => s !== q) : this.stain, x, z);
    if (q && k < 1) k = Math.max(k, blotAt(q, x, z) * (1 - this._passed(x, z)));
    return k;
  }
  /** How far the wave under way has come past a point, 0 to 1. */
  _passed(x, z) {
    const w = this.wave,
      t = Math.min(1, w.t / w.T);
    if (w.reduced) return w.kind === 'drain' ? 1 - t : t;
    const r = this.waveRadius();
    return clamp01((r - Math.hypot(x - w.x, z - w.z)) / waveBand(r) + 0.5);
  }
  _reduced() {
    return typeof document !== 'undefined' && !!document.body && document.body.classList.contains('reduced');
  }
  /**
   * Free a held district: colour floods back across it from the world point (x, z) over about three seconds (a quick
   * fade with reduced motion), then it is no longer held.  One wave at a time: a wave still playing in another
   * district finishes at once (asking again for the district already being freed just waits for its wave).
   * Resolves true when the district is free, false if it was not held or setHeld cut the wave short.
   */
  liberate(id, x, z) {
    if (this.liberating === id) return this.wave.promise;
    if (!this.heldSet.has(id) || !Number.isFinite(x) || !Number.isFinite(z)) return Promise.resolve(false);
    if (this.wave) this._endWave(true, false);
    return this._startWave({ kind: 'free', id, x, z, far: this._reach(id, x, z), T: WAVE_T });
  }
  /**
   * The other way about, once per save: Halcyon takes a district.  It must be free; its colour drains in from the far
   * edges toward (x, z) and stops short, leaving a blot of `keep` metres round that point.  Resolves when it has.
   */
  drain(id, x, z, keep = 150) {
    if (this.wave) this._endWave(true, false);
    this.heldSet.add(id);
    return this._startWave({ kind: 'drain', id, x, z, far: this._reach(id, x, z), T: WAVE_T * 1.25, q: [x, z, keep] });
  }
  /**
   * A delivery's blot: colour bursts back over about `r` metres of held ground round (x, z) in a second, and stays.
   * Returns the blot, or null when nothing there is held.
   */
  splash(x, z, r) {
    const id = this.districtAt(x, z);
    if (!Number.isFinite(r) || !this.heldSet.has(id) || this.liberating) return null;
    if (this.wave) this._endWave(true);
    const q = [Math.round(x), Math.round(z), Math.round(r)];
    this._startWave({ kind: 'splash', id, x, z, far: r * 1.25 + 40, T: SPLASH_T, q });
    return q;
  }
  /**
   * A delivery in a raided district: the stain at (x, z), or the nearest to it, is washed out from there.
   * Returns that stain, or null when there is none.
   */
  wash(x, z) {
    if (this.liberating || !this.stain.length) return null;
    if (this.wave) this._endWave(true);
    let q = null,
      best = Infinity;
    for (const s of this.stain) {
      const d = Math.hypot(s[0] - x, s[1] - z) - s[2] * 0.7;
      if (d < best) {
        best = d;
        q = s;
      }
    }
    if (!q) return null;
    this._startWave({ kind: 'wash', id: this.districtAt(q[0], q[1]), x, z, far: Math.hypot(q[0] - x, q[1] - z) + q[2] * 1.25 + 40, T: SPLASH_T, q });
    return q;
  }
  /** Somewhere in a district for a stain: [x, z, radius] within `c.r` of (c.x, c.z), clear of the ones it has, or null. */
  spotFor(id, c, taken = [], rnd = Math.random) {
    for (let i = 0; i < 80; i++) {
      const a = rnd() * Math.PI * 2,
        d = Math.sqrt(rnd()) * c.r,
        x = Math.round(c.x + Math.cos(a) * d),
        z = Math.round(c.z + Math.sin(a) * d),
        clear = 420 - i * 3;
      if (this.districtAt(x, z) === id && taken.every((q) => Math.hypot(q[0] - x, q[1] - z) > clear)) return [x, z, Math.round(230 + rnd() * 60)];
    }
    return null;
  }
  /** How far colour has to travel to cover a district from (x, z): its farthest cell, plus the front and the soft border. */
  _reach(id, x, z) {
    const mi = DISTRICTS.indexOf(id),
      W = this.HW,
      lab = this.dlabel;
    let far = 0;
    for (let i = 0; i < lab.length; i++)
      if (lab[i] === mi) {
        const dx = this.hx0 + ((i % W) + 0.5) * HCELL - x,
          dz = this.hz0 + (((i / W) | 0) + 0.5) * HCELL - z;
        far = Math.max(far, dx * dx + dz * dz);
      }
    far = Math.sqrt(far) + 90;
    return far + waveBand(far) * 1.8;
  }
  _startWave(w) {
    const reduced = this._reduced();
    let done;
    const p = new Promise((r) => (done = r));
    this.wave = { ...w, t: 0, reduced, T: reduced ? FADE_T : w.T, done, promise: p };
    this._compose(w.kind === 'splash' || w.kind === 'wash');
    return p;
  }
  /** Is this point in a held district?  Ground printed back is free, and during a wave so is what the colour has reached. */
  isHeld(x, z) {
    const id = this.districtAt(x, z);
    if (!id) return false;
    if (!this.heldSet.has(id)) return this._stained(x, z) > 0.5;
    if (this.paint.length && this._in(this.paint, x, z) > 0.5) return false;
    const w = this.wave;
    if (w && w.id === id && !(w.kind === 'splash' && blotAt(w.q, x, z) <= 0.5)) {
      if (w.reduced) return w.t < w.T * 0.5 === (w.kind !== 'drain');
      const r = this.waveRadius();
      return Math.hypot(x - w.x, z - w.z) > r - waveBand(r) * 0.5;
    }
    return true;
  }
  /** The wave's radius in metres now (0 with none, or with reduced motion). */
  waveRadius() {
    const w = this.wave;
    if (!w || w.reduced) return 0;
    // a splash bursts and settles; the wave across a district gathers as it goes (and a drain is that run backwards)
    if (w.kind === 'splash' || w.kind === 'wash') {
      const u = 1 - Math.min(1, w.t / w.T);
      return w.far * (1 - u * u * u);
    }
    const k = Math.log(1 + w.far / WAVE_R0) / w.T,
      t = w.kind === 'drain' ? w.T - w.t : w.t,
      r = WAVE_R0 * (Math.exp(k * Math.max(0, Math.min(t, w.T))) - 1);
    return w.kind === 'drain' ? Math.max(r, w.q[2]) : r;
  }
  /** Moves the wave on (the print pass calls it every drawn frame, so a wave waits while a paper screen covers the city). */
  tick(dt) {
    const w = this.wave;
    if (!w) return;
    w.t += Math.max(0, dt || 0);
    if (w.t >= w.T) this._endWave(true);
    else this._waveUniform();
  }
  /** weights(), with the media of held ground taken out (held ground never shows its medium). */
  liveWeights(x, z, out) {
    out = this.weights(x, z, out);
    if (!this.heldActive) return out;
    const w = this.wave,
      paint = this.paint.length ? this._in(this.paint, x, z) : 0,
      stain = this._stained(x, z);
    for (let m = 0; m < out.length; m++) {
      const id = DISTRICTS[m];
      if (!this.heldSet.has(id)) {
        out[m] *= 1 - stain;
        continue;
      }
      let free = paint;
      if (w && w.id === id) {
        // the medium comes back with the colour: once the wave has passed this point
        let k = this._passed(x, z);
        if (w.kind === 'splash') k *= blotAt(w.q, x, z);
        free = Math.max(free, k);
      }
      out[m] *= free;
    }
    return out;
  }
  /** A copy of a weights array with the media of held districts scaled out (a wave's district by its progress). */
  liveScale(w, out = []) {
    for (let m = 0; m < w.length; m++) {
      const id = DISTRICTS[m],
        wv = this.wave && this.wave.kind !== 'splash' && this.wave.kind !== 'wash' ? this.wave : null,
        k = wv ? Math.min(1, wv.t / wv.T) : 0;
      out[m] = !this.heldSet.has(id) ? w[m] : wv && wv.id === id ? w[m] * (wv.kind === 'drain' ? 1 - k : k) : 0;
    }
    return out;
  }

  _endWave(done, compose = true) {
    const w = this.wave;
    if (!w) return;
    this.wave = null;
    if (w.kind === 'free') {
      if (done) this.heldSet.delete(w.id);
    } else if (w.kind === 'wash') this.stain = this.stain.filter((q) => q !== w.q);
    else this.paint.push(w.q); // a splash (or what a drain leaves) stays, however its wave ended
    if (compose) this._compose(w.kind === 'splash', w.kind === 'wash' ? w.q : null);
    w.done(done);
  }
  _waveUniform() {
    const w = this.wave,
      u = this.heldUniforms.uHeldWave.value;
    if (!w) u.set(0, 0, -1, 0);
    else if (w.reduced) {
      const k = w.kind === 'drain' ? 1 - Math.min(1, w.t / w.T) : Math.min(1, w.t / w.T);
      u.set(w.x, w.z, -1, k * k * (3 - 2 * k));
    } else u.set(w.x, w.z, Math.max(0.01, this.waveRadius()), 0);
  }
  /** How much of a district is in colour, 0 to 1 (its blots; a free one is all of it, less any stains). */
  inked(id) {
    const mi = DISTRICTS.indexOf(id),
      held = this.heldSet.has(id),
      list = held ? this.paint : this.stain;
    let n = 0,
      k = 0;
    for (let i = 0; i < this.dlabel.length; i += 3) {
      if (this.dlabel[i] !== mi) continue;
      n++;
      if (list.length) k += this._in(list, this.hx0 + ((i % this.HW) + 0.5) * HCELL, this.hz0 + (((i / this.HW) | 0) + 0.5) * HCELL);
    }
    return n ? (held ? k / n : 1 - k / n) : 0;
  }
  /**
   * A small map of a district as it stands: the ground in colour in its own inks, the rest in Halcyon's grey, and
   * `fresh` blots (this shift's) ringed.  Drawn into a canvas of its own shape, `px` pixels to a 15 m cell.
   */
  sketch(id, px = 2, fresh = []) {
    const mi = DISTRICTS.indexOf(id),
      W = this.HW,
      lab = this.dlabel,
      held = this.heldSet.has(id),
      list = held ? this.paint : this.stain;
    let x0 = W,
      x1 = 0,
      y0 = this.HH,
      y1 = 0;
    for (let i = 0; i < lab.length; i++) {
      if (lab[i] !== mi) continue;
      const x = i % W,
        y = (i / W) | 0;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const c = document.createElement('canvas');
    c.width = (x1 - x0 + 3) * px;
    c.height = (y1 - y0 + 3) * px;
    const g = c.getContext('2d');
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (lab[y * W + x] !== mi) continue;
        const k = this._in(list, this.hx0 + (x + 0.5) * HCELL, this.hz0 + (y + 0.5) * HCELL) > 0.5 === held;
        // the grid of streets shows through, so the shape reads as city and not as a blob
        const block = (x + y * 0.55) % 5 < 1 || (y - x * 0.55 + 500) % 9 < 1;
        g.fillStyle = k ? (block ? '#7fe3d8' : '#45d0c1') : block ? '#4a5364' : '#394150';
        g.fillRect((x - x0 + 1) * px, (y - y0 + 1) * px, px, px);
      }
    g.lineWidth = Math.max(1.5, px * 0.9);
    g.strokeStyle = '#ffffff';
    for (const q of fresh) {
      g.beginPath();
      g.arc(((q[0] - this.hx0) / HCELL - x0 + 1) * px, ((q[1] - this.hz0) / HCELL - y0 + 1) * px, (q[2] / HCELL) * px, 0, 7);
      g.stroke();
    }
    return c;
  }

  // one district's soft mask at 15 m: the land, reaching two cells out over the water so the land keeps its colour
  // (or its grey) right to the waterline, then blurred into a band of about 40 m
  _maskOf(mi) {
    if (this._dw[mi]) return this._dw[mi];
    const W = this.HW,
      H = this.HH,
      lab = this.dlabel;
    let a = new Float32Array(W * H);
    for (let i = 0; i < a.length; i++) a[i] = lab[i] === mi ? 1 : 0;
    for (let it = 0; it < 2; it++) {
      const b = a.slice();
      for (let i = 0; i < a.length; i++) {
        if (a[i] || lab[i] >= 0) continue;
        const x = i % W;
        if ((x > 0 && a[i - 1]) || (x < W - 1 && a[i + 1]) || (i >= W && a[i - W]) || (i + W < a.length && a[i + W])) b[i] = 1;
      }
      a = b;
    }
    for (let pass = 0; pass < 2; pass++) a = blur(a, W, H, 1);
    const out = new Uint8Array(W * H);
    for (let i = 0; i < out.length; i++) out[i] = Math.round(a[i] * 255);
    return (this._dw[mi] = out);
  }
  // the held map: red is the held ground, green the part of it a wave is freeing.  `dab`: only a splash has come or
  // gone, so only its own cells change (a delivery lands in the middle of a swing: no time to rebuild the island)
  _compose(dab = false, washed = null) {
    const u = this.heldUniforms;
    u.uHeldOn.value = this.heldActive ? 1 : 0;
    this._waveUniform();
    if (!this.heldActive && !washed) return;
    const N = this.HW * this.HH,
      data = (this._hdata ||= new Uint8Array(N * 2)),
      w = this.wave,
      wi = w && w.kind !== 'splash' && w.kind !== 'wash' ? DISTRICTS.indexOf(w.id) : -1;
    if (washed && this.heldTex) {
      // a stain gone: its cells keep only what another stain has of them
      this._blot(washed, (i) => {
        if (this.dlabel[i] < 0 || this.heldSet.has(DISTRICTS[this.dlabel[i]])) return;
        data[i * 2] = 255 * this._in(this.stain, this.hx0 + ((i % this.HW) + 0.5) * HCELL, this.hz0 + (((i / this.HW) | 0) + 0.5) * HCELL);
        data[i * 2 + 1] = 0;
      });
      this.heldTex.needsUpdate = true;
      return;
    }
    if (dab && this.heldTex) {
      if (w) this._blot(w.q, (i, k) => (data[i * 2 + 1] = data[i * 2] * k));
      else
        this._blot(this.paint[this.paint.length - 1], (i, k) => {
          data[i * 2] *= 1 - k;
          data[i * 2 + 1] = 0;
        });
      this.heldTex.needsUpdate = true;
      return;
    }
    data.fill(0);
    for (const id of this.heldSet) {
      const a = this._maskOf(DISTRICTS.indexOf(id));
      for (let i = 0; i < N; i++) {
        const v = data[i * 2] + a[i];
        data[i * 2] = v > 255 ? 255 : v;
      }
    }
    for (const q of this.paint) this._blot(q, (i, k) => (data[i * 2] *= 1 - k));
    for (const q of this.stain)
      this._blot(q, (i, k) => {
        const m = this.dlabel[i];
        if (m >= 0 && !this.heldSet.has(DISTRICTS[m])) data[i * 2] = Math.max(data[i * 2], 255 * k);
      });
    if (wi >= 0) {
      const a = this._maskOf(wi);
      for (let i = 0; i < N; i++) data[i * 2 + 1] = Math.min(a[i], data[i * 2]);
    } else if (w) this._blot(w.q, (i, k) => (data[i * 2 + 1] = data[i * 2] * k));
    if (!this.heldTex) {
      const t = (this.heldTex = new THREE.DataTexture(data, this.HW, this.HH, THREE.RGFormat, THREE.UnsignedByteType));
      t.unpackAlignment = 1;
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false;
      u.uHeldMap.value = t;
    }
    this.heldTex.needsUpdate = true;
  }
  /** Runs fn(cell, how far inside) over the cells of a blot. */
  _blot(q, fn) {
    const R = q[2] * 1.2 + BLOT_EDGE,
      x0 = Math.max(0, Math.floor((q[0] - R - this.hx0) / HCELL)),
      x1 = Math.min(this.HW - 1, Math.ceil((q[0] + R - this.hx0) / HCELL)),
      y0 = Math.max(0, Math.floor((q[1] - R - this.hz0) / HCELL)),
      y1 = Math.min(this.HH - 1, Math.ceil((q[1] + R - this.hz0) / HCELL));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const k = blotAt(q, this.hx0 + (x + 0.5) * HCELL, this.hz0 + (y + 0.5) * HCELL);
        if (k > 0) fn(y * this.HW + x, k);
      }
  }

  /** Bilinear weights of every medium at a world point (what the shaders see). */
  weights(x, z, out = new Array(MEDIA.length).fill(0)) {
    const fx = (x - this.x0) / CELL - 0.5,
      fz = (z - this.z0) / CELL - 0.5;
    const x0 = Math.max(0, Math.min(this.W - 1, Math.floor(fx))),
      z0 = Math.max(0, Math.min(this.H - 1, Math.floor(fz)));
    const x1 = Math.min(this.W - 1, x0 + 1),
      z1 = Math.min(this.H - 1, z0 + 1),
      tx = clamp01(fx - x0),
      tz = clamp01(fz - z0);
    for (let m = 0; m < MEDIA.length; m++) {
      const a = this.wts[m];
      out[m] = (a[z0 * this.W + x0] * (1 - tx) + a[z0 * this.W + x1] * tx) * (1 - tz) + (a[z1 * this.W + x0] * (1 - tx) + a[z1 * this.W + x1] * tx) * tz;
    }
    return out;
  }
  /** The medium a point is printed in (the strongest weight). */
  mediumAt(x, z) {
    const cx = Math.max(0, Math.min(this.W - 1, Math.floor((x - this.x0) / CELL))),
      cz = Math.max(0, Math.min(this.H - 1, Math.floor((z - this.z0) / CELL)));
    return this.label[cz * this.W + cx];
  }
  /** Are the shop signs here lettered in Chinese as well as English (src/world/signs.js)? */
  signsAt(x, z) {
    const cx = Math.floor((x - this.x0) / CELL),
      cz = Math.floor((z - this.z0) / CELL);
    return cx >= 0 && cz >= 0 && cx < this.W && cz < this.H && this.script[cz * this.W + cx] > 0;
  }
  /** Inside quiet ground (a memorial or a burial ground)? */
  isQuiet(x, z, pad = 0) {
    return this.quiet.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + pad);
  }
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
// separable box blur with running sums, edges clamped
function blur(src, W, H, r) {
  const tmp = new Float32Array(W * H),
    out = new Float32Array(W * H),
    n = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[y * W + Math.min(W - 1, Math.max(0, k))];
    for (let x = 0; x < W; x++) {
      tmp[y * W + x] = s / n;
      s += src[y * W + Math.min(W - 1, x + r + 1)] - src[y * W + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[Math.min(H - 1, Math.max(0, k)) * W + x];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = s / n;
      s += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x];
    }
  }
  return out;
}

// --------------------------------------------------------------------------------------------- shader side
/** Uniforms the world shaders and the print pass share (created empty; MediaMap fills them at load). */
export function mediaUniforms() {
  const empty = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  empty.needsUpdate = true;
  return {
    uMediaA: { value: empty },
    uMediaB: { value: empty },
    uMediaBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    uMedia: { value: 1 },
    uSigns: { value: empty },
    uWords: { value: empty },
    uWordRows: { value: 0 },
  };
}

/** GLSL: read the district map at a world point.  a = media 0-3, b = media 4-5, quiet ground and the signs' script. */
export const MEDIA_GLSL = /* glsl */ `
uniform sampler2D uMediaA, uMediaB; uniform vec4 uMediaBox; uniform float uMedia;
void mediaAt(vec2 xz, out vec4 a, out vec4 b){ vec2 uv = (xz - uMediaBox.xy) * uMediaBox.zw; a = texture2D(uMediaA, uv); b = texture2D(uMediaB, uv); }
// held poses per second for the locals here: the Engraved Note and the Photocopy are drawn on threes, the rest on twos
float mediaRate(vec2 xz){ vec4 a, b; mediaAt(xz, a, b); return a.x + a.y > .5 ? 8.0 : 12.0; }
`;

const lin = (hex) => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};
/** The media's inks as GLSL constants (linear, like everything the print pass works in). */
export function mediaInksGLSL() {
  return MEDIA.map((m, i) =>
    [
      `const vec3 M${i}_P0 = ${lin(m.day.paper)}, M${i}_P1 = ${lin(m.night.paper)};`,
      `const vec3 M${i}_I0 = ${lin(m.day.ink)}, M${i}_I1 = ${lin(m.night.ink)};`,
      `const vec3 M${i}_K0 = ${lin(m.day.key)}, M${i}_K1 = ${lin(m.night.key)};`,
      `const vec3 M${i}_S0 = ${lin(m.spots[0])}, M${i}_S1 = ${lin(m.spots[1])}, M${i}_S2 = ${lin(m.spots[2])}, M${i}_X = ${lin(m.extra)}, M${i}_D = ${lin(m.debug)};`,
    ].join('\n'),
  ).join('\n');
}
