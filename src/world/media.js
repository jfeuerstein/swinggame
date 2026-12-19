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
    // bond paper and toner; spots: fluoro pink, safety yellow, ballpoint blue; kraft for pasted-down ground.  Night: a reversed copy
    day: { paper: '#F4F1EA', ink: '#111111', key: '#111111' },
    night: { paper: '#141414', ink: '#ECE8DD', key: '#000000' },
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
    // gallery white, black key; plates: magenta, cyan, yellow; silver for greys.  Night: black stock, fluorescent inks
    day: { paper: '#FAFAF7', ink: '#1A1A1A', key: '#1A1A1A' },
    night: { paper: '#111113', ink: '#FAFAF7', key: '#000000' },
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
    const fill = (h, out, m) => {
      const xs = [];
      for (let row = 0; row < H; row++) {
        const z = this.z0 + (row + 0.5) * CELL;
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
          const c0 = Math.max(0, Math.ceil((xs[k] - this.x0) / CELL - 0.5)),
            c1 = Math.min(W - 1, Math.floor((xs[k + 1] - this.x0) / CELL - 0.5));
          for (let c = c0; c <= c1; c++) out[row * W + c] = m;
        }
      }
    };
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
