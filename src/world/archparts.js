// The parts of a New York building that stand out from its walls, modelled (tools/blender/arch_kit.py) and hung
// where the building data puts them: fire escapes down the walk-ups and tenements (the stacks the facade shader
// paints in the distance, buildinglook.js escapeFace), the window units in the older flats, the awnings over the
// shops that put them up, the stoops up to the row houses' parlour floors, bay windows on the brownstones,
// balconies on the post-war apartment towers, brackets under the cornices, and on the roofs the stair bulkheads,
// air-handling plant, skylights, chimney stacks and vent pipes.
//
// Each building's parts are laid out once, from its look and its faces (which ones stand free, how far down they
// reach, where the shops and doors are), when its tile streams in.  The ones in reach of the camera are drawn in
// two BatchedMeshes, detailed near and light further out, handing over through the print's halftone; at the edge
// of their reach they dissolve into what the building mesh paints there (archUniforms in cityrender.js says how
// far that is, so the two never both show).  The rooftop boxes that stand in for the plant in the distance fold away
// where the modelled plant is drawn.
import * as THREE from 'three';
import { INK_GLSL } from './sky.js';
import { CASTER_LAYER } from './shadows.js';
import { INK, outlineUniforms } from '../core/toon.js';
import { lookFor, F, D, STORE, WIN, cellOf, gridOf, bandsOf, escapeFace } from './buildinglook.js';
import { edgeProbe, parapetOf, edgeSegments, ROOF_PART, GRADE_GLSL, archUniforms } from './cityrender.js';
import { loadKits, batchGeometry } from './fixtures.js';
import { RoofSpace, boxCorners } from './roofspace.js';

/** The modelled landmark pieces, in the order world.json's marks name them by. */
export const LANDMARK_PIECES = [
  'esb_mast',
  'chrysler_crown',
  'wtc_spire',
  'woolworth_crown',
  'metlife_top',
  'nylife_pyramid',
  'wall40_top',
  'clock_face',
  'radiocity_marquee',
  'radiocity_sign',
  'gct_facade',
  'wsq_arch',
  'stpat_front',
  'stpat_roof',
  'oculus',
  'liberty',
];
// Each group draws out to its own reach (lo, at most cap of them, the reach pulled in to the cap'th nearest) and in
// full detail inside hi (at most hiCap); edge is the dissolve band at the far end, which the facade shader's band for
// the painted version matches.  outline: which levels carry an ink hull [lo, hi].
const GROUPS = [
  { name: 'escape', parts: ['escape_drop', 'escape_a', 'escape_b', 'escape_cap'], lo: 170, cap: 2400, hi: 50, hiCap: 140, edge: 30, outline: [false, false] },
  { name: 'ac', parts: ['ac'], lo: 120, cap: 900, hi: 40, hiCap: 80, edge: 20, outline: [false, false] },
  { name: 'awning', parts: ['awning', 'canopy'], lo: 180, cap: 260, hi: 60, hiCap: 30, edge: 25, outline: [false, true] },
  { name: 'stoop', parts: ['stoop'], lo: 180, cap: 160, hi: 60, hiCap: 16, edge: 25, outline: [false, true] },
  { name: 'bay', parts: ['bay', 'bay_cap'], lo: 220, cap: 300, hi: 60, hiCap: 30, edge: 30, outline: [false, true] },
  { name: 'balcony', parts: ['balcony'], lo: 200, cap: 700, hi: 50, hiCap: 50, edge: 30, outline: [false, false] },
  { name: 'bracket', parts: ['bracket'], lo: 110, cap: 1800, hi: 35, hiCap: 260, edge: 20, outline: [false, false] },
  { name: 'roof', parts: ['bulkhead', 'hvac', 'skylight', 'chimney', 'vent'], lo: 240, cap: 900, hi: 70, hiCap: 60, edge: 30, outline: [false, true] },
  // what the people living there put out: plants, a chair and a bike on the fire-escape landings, washing across the yards
  { name: 'life', parts: ['life_plants', 'life_chair', 'life_bike'], lo: 100, cap: 500, hi: 35, hiCap: 70, edge: 15, outline: [false, false] },
  { name: 'laundry', parts: ['laundry'], lo: 150, cap: 400, hi: 45, hiCap: 60, edge: 20, outline: [false, false] },
  // the pavement edge of the buildings: areaways by the stoops, cellar doors, standpipe connections
  { name: 'street', parts: ['areaway', 'cellar', 'siamese'], lo: 140, cap: 400, hi: 45, hiCap: 50, edge: 20, outline: [false, true] },
  // pipe scaffold up the fronts that have a sidewalk shed, netted on most
  { name: 'scaffold', parts: ['scaffold', 'scaffold_net'], lo: 320, cap: 1400, hi: 70, hiCap: 160, edge: 30, outline: [false, false] },
  { name: 'roofx', parts: ['dish', 'antenna', 'roofdeck'], lo: 220, cap: 500, hi: 60, hiCap: 50, edge: 25, outline: [false, true] },
  // laid out once for the whole island (global), seen from across it: the tops of the towers, the cranes
  {
    name: 'tower',
    parts: ['penthouse', 'crown', 'spire', 'mast', 'pyramid'],
    lo: 2600,
    cap: 520,
    hi: 260,
    hiCap: 40,
    edge: 260,
    outline: [false, true],
    global: true,
  },
  { name: 'crane', parts: ['crane_mast', 'crane_top'], lo: 2600, cap: 420, hi: 260, hiCap: 60, edge: 260, outline: [false, false], global: true },
  // the landmarks' own pieces (tools/blender/landmark_kit.py), where tools/build_city.py puts them: seen from
  // anywhere on the island
  { name: 'landmark', parts: LANDMARK_PIECES, lo: 16000, cap: 48, hi: 450, hiCap: 16, edge: 400, outline: [false, true], global: true },
];
const G = Object.fromEntries(GROUPS.map((g, i) => [g.name, i]));
/** The groups by name and how many there are, for the surfaces a hero uses (src/world/surfaces.js). */
export const ARCH_G = G,
  ARCH_GROUPS = GROUPS.length;
const FADE = 10; // the halftone hand-over band, detailed to light
const REC = 10; // per part: variant, x, y, z, yaw, sx, sy, sz, wall colour, trim colour (24-bit ints)
// the parts' sizes as modelled (metres: across the wall, up, out from it)
const ESC_W = 4.6,
  ESC_H = 3.2,
  CAP_H = 4.15,
  STOOP_H = 1.6,
  BAY_W = 4.0,
  BAY_H = 3.2,
  BAL_W = 3.2,
  BRK_D = 0.55,
  BRK_H = 0.6,
  AC_W = 0.66,
  AC_H = 0.4,
  AWN_W = 4.0,
  AWN_H = 1.05,
  SCAF_W = 3.0,
  SCAF_H = 2.0,
  LAUN_W = 4.0,
  CAN_D = 4.0,
  MAST_H = 10.0,
  SHED_TOP = 3.45, // the deck of a sidewalk shed (furniture_kit.py shed)
  TOWER_W = 12, // the crowns and the plant on the towers, as modelled: footprint, and the height of crown and penthouse
  CROWN_H = 21,
  PENT_H = 7.3,
  TOWER_HW = 6.25, // ... the detailed crown's and pyramid's half width, and the penthouse's box (local x along its long side)
  PENT_X0 = -6.16,
  PENT_X1 = 6.33,
  PENT_Z0 = -4.66,
  PENT_Z1 = 4.79,
  TOP_M = 0.6; // how far in from the edge of the roof a tower's top stands (its parapet's inner face is 0.3 m in)
// window openings per style, as cell fractions (the facade shader's r): left, right, bottom, top
const WINR = [
  [0.3, 0.7, 0.2, 0.8],
  [0.12, 0.44, 0.2, 0.8],
  [0.12, 0.88, 0.12, 0.86],
  [0, 1, 0.4, 0.88],
  [0, 1, 0, 1],
  [0.22, 0.78, 0.26, 0.74],
  [0.27, 0.73, 0.16, 0.84],
  [0.24, 0.76, 0.1, 0.9],
];
// per shop kind (tools/lots.py CATS): how likely its awning is, and whether it stays open after dark (shopKind in
// the facade shader)
const AWN_P = [0, 0.3, 0.85, 0.7, 0.55, 0.5, 0.25, 0.45, 0.65, 0, 0, 0.55, 0.35, 0.3, 0.35, 0.5, 0.7, 0.35, 0.1, 0.2, 0.2, 0.1, 0, 1, 0, 0, 0.2, 0];
const LATE = [0, 0, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0];
// the awning canvases the facade shader paints (linear colours; the last is the print's accent)
const CANVAS = [
  [0.35, [0.12, 0.35, 0.22]],
  [0.55, [0.62, 0.09, 0.07]],
  [0.75, [0.1, 0.2, 0.45]],
  [0.88, [0.05, 0.05, 0.06]],
  [1.01, null],
];

/** The facade shader's hash, in single precision, so the parts land on the windows and shops it picks. */
const f32 = Math.fround;
const fr = (x) => f32(x - Math.floor(x));
/** A crane jib's slewing phase (0..1, packed into 24 bits), from where it stands. */
export function jibSeed(x, z) {
  return Math.floor(fr(Math.sin(Math.floor(x) * 12.9898 + Math.floor(z) * 78.233) * 43758.5453) * 16777215);
}
/** Which way a crane's jib points at time t (radians about +y; the jib runs along local +x): its slewing over the
 *  site (the shader below turns it the same way) plus whatever a hero riding it has pushed it round by. */
export function jibAngle(yaw, seed24, t, extra = 0) {
  const s = seed24 / 16777215;
  return yaw + Math.sin(t * 0.021 + s * 40) * 1.6 + s * 6.283 + extra;
}
export function glslHash(x, y) {
  let px = f32(x),
    py = f32(y);
  px = f32(px - f32(289 * Math.floor(f32(px / 289))));
  py = f32(py - f32(289 * Math.floor(f32(py / 289))));
  px = fr(f32(px * f32(123.34)));
  py = fr(f32(py * f32(456.21)));
  const d = f32(f32(px * f32(px + f32(45.32))) + f32(py * f32(py + f32(45.32))));
  return fr(f32(f32(px + d) * f32(py + d)));
}
const pack = (c) => (c[0] << 16) | (c[1] << 8) | c[2];
const h2 = (a, b) => {
  let h = Math.imul(a ^ 0x2c1b3c6d, 0x85ebca6b) ^ Math.imul(b + 0x9e3779b9, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x297a2d39);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/**
 * Every part of one building, pushed onto out[group] as REC numbers each.  `city` answers the height probes that
 * say which faces stand free; `zone` picks the look; `streets` (optional) says where the kerbs are, for the
 * canopies out to them and to keep washing lines off the streets.
 */
export function layoutPrism(p, city, zone, out, streets = null) {
  if (p.clutter || p.top || p.y1 - p.y0 < 3) return;
  const L = lookFor(p, zone),
    { pts, n, y0, y1 } = p;
  if (p.style > 3 && p.style !== 5) return;
  const probe = edgeProbe(p, city),
    cell = cellOf(p, L),
    { floorH, shopH, baseTop } = bandsOf(L),
    wall = pack(L.wallRGB),
    trim = pack(L.trimRGB),
    seed = f32((p.seed & 255) + (p.seed >> 8) * 256) / 65535,
    s71 = f32(seed * 71),
    s13 = f32(seed * 13),
    P = parapetOf(p, L),
    segs = edgeSegments(p),
    ws = L.win,
    R = WINR[ws] || WINR[0];
  const put = (g, v, x, y, z, yaw, sx, sy, sz, w = wall, t = trim) => out[g].push(v, x, y, z, yaw, sx, sy, sz, w, t);
  // a row house's main face, and where its door is on it
  let doorA = -1,
    doorT = 0;
  if (p.spans)
    for (let j = 0; j < p.spans.length; j += 6)
      if (p.spans[j + 1] >= 28 && p.spans[j + 1] <= 30) {
        doorA = p.spans[j];
        doorT = (p.spans[j + 4] + p.spans[j + 5]) / 2;
      }
  const bays = p.feat & D.ROW && doorA >= 0 && y0 < 0.5 && y1 >= 8 && !(L.flags & F.SHOP) && h2(p.seed, 3) < 0.45;
  // who lives here: the tenements and walk-ups whose people put things out on the landings and string washing
  const lived = (p.feat & (D.ESCAPE | D.RES | D.ROW)) !== 0 && p.style === 0 && !(p.feat & D.OFFICE);
  let siamese = y0 < 0.5 && y1 >= 19 && !(p.feat & D.ROW);
  const balc = p.feat & D.RES && p.year >= 1950 && p.year <= 1990 && y1 >= 18 && ws !== WIN.CURTAIN && ws !== WIN.RIBBON && h2(p.seed, 5) < 0.6;
  for (let a = 0; a < n; a++) {
    const lo = probe[a * 3],
      hi = probe[a * 3 + 1],
      inn = probe[a * 3 + 2];
    if (lo >= y1 - 0.3) continue; // a neighbour stands against the whole face
    const bottom = lo > y0 + 0.5 ? Math.min(lo, y1) : y0;
    const b = (a + 1) % n,
      ax = pts[a * 2],
      az = pts[a * 2 + 1],
      ex = pts[b * 2] - ax,
      ez = pts[b * 2 + 1] - az,
      len = Math.hypot(ex, ez) || 1,
      nx = ez / len,
      nz = -ex / len,
      yaw = Math.atan2(nx, nz);
    const X = (t) => ax + (ex * t) / len,
      Z = (t) => az + (ez * t) / len;
    const grid = gridOf(a, len, cell),
      party = lo > y0 + 0.5; // a party wall above a lower neighbour: blank, and no cornice
    // ---- fire escapes: a dropping platform at the bottom, a storey module (deck, railings, the flight down to the
    // deck below) at every floor above, and the ladder up over the parapet from the top one
    const esc = escapeFace(p, L, a, len, bottom);
    if (esc) {
      const v = esc.mirror ? 1 : 2,
        sy = esc.floorH / ESC_H;
      for (let k = 0; k < 8; k++) {
        if (!(esc.mask & (1 << k))) continue;
        const w = esc.n * esc.cell,
          t = esc.margin + (esc.o + k * esc.P) * esc.cell + w / 2,
          x = X(t),
          z = Z(t),
          sx = w / ESC_W;
        for (let j = esc.j0; j <= esc.j1; j++) put(G.escape, j === esc.j0 ? 0 : v, x, esc.baseTop + j * esc.floorH, z, yaw, sx, sy, 1);
        const yt = esc.baseTop + esc.j1 * esc.floorH;
        put(G.escape, 3, x, yt, z, yaw, sx, Math.max(0.6, y1 + P + 0.9 - yt) / CAP_H, 1);
        // ---- on a quarter of the landings: pots of plants along the wall, a folding chair, a bike against the rail,
        // kept toward the hatch end (x 1.15 on escape_a), where the stair coming down from the landing above has
        // climbed clear of them (its foot is at x -1.5)
        if (lived)
          for (let j = esc.j0 + 1; j <= esc.j1; j++) {
            const lh = h2(p.seed + k * 131, a * 64 + j);
            if (lh >= 0.26) continue;
            const kind = lh < 0.15 ? 0 : lh < 0.21 ? 1 : 2,
              lx0 = kind === 0 ? 0.05 + fr(lh * 37.1) * 0.35 : 0.3,
              lx = (v === 1 ? lx0 : -lx0) * sx;
            put(G.life, kind, X(t - lx), esc.baseTop + j * esc.floorH, Z(t - lx), yaw, 1, 1, 1);
          }
      }
    }
    if (grid.u0 > -1 && grid.cells > 0 && !party) {
      // ---- window units, in the windows the facade shader puts them in
      if (L.flags & F.AC && ws !== WIN.RIBBON && ws !== WIN.CURTAIN) {
        const ci0 = 4 + 40 * a,
          ww = (R[1] - R[0]) * cell,
          aw = ww * 0.64,
          ah = (R[3] - R[2]) * 0.26 * floorH,
          xs = ws === WIN.PAIRED ? [(R[0] + R[1]) / 2, 1 - (R[0] + R[1]) / 2] : [0.5];
        for (let r = 0; baseTop + (r + R[2] + (R[3] - R[2]) * 0.26) * floorH <= y1 - 0.3; r++) {
          const yb = baseTop + (r + R[2]) * floorH;
          if (yb < bottom + 0.1) continue;
          for (let j = 0; j < grid.cells; j++) {
            if (glslHash(ci0 + j + s71, r + s71) >= 0.13) continue;
            for (const fx of xs) {
              const t = grid.margin + (j + fx) * cell;
              put(G.ac, 0, X(t), yb + 0.01 * floorH, Z(t), yaw, aw / AC_W, ah / AC_H, 1);
            }
          }
        }
      }
      // ---- bay windows up a brownstone's front, on the side away from its stoop
      if (bays && a === doorA && grid.cells >= 3) {
        let best = -1,
          bd = -1;
        for (let j = 0; j + 1 < grid.cells; j++) {
          const d = Math.abs(grid.margin + (j + 1) * cell - doorT);
          if (d > bd) {
            bd = d;
            best = j;
          }
        }
        const t = grid.margin + (best + 1) * cell,
          sx = (2 * cell) / BAY_W,
          sy = floorH / BAY_H;
        let r = 1;
        for (; baseTop + (r + 1) * floorH <= y1 - 0.2; r++) put(G.bay, 0, X(t), baseTop + r * floorH, Z(t), yaw, sx, sy, 1);
        if (r > 1) put(G.bay, 1, X(t), baseTop + r * floorH, Z(t), yaw, sx, 1, 1);
      }
      // ---- washing lines from the back windows across the yard to the wall opposite (never over a street)
      if (
        lived &&
        streets &&
        !party &&
        bottom < y0 + 0.5 &&
        y0 < 0.5 &&
        y1 >= 9 &&
        y1 <= 34 &&
        !(segs[a] && segs[a].length) &&
        grid.cells >= 2 &&
        h2(p.seed, 40 + a) < 0.5
      ) {
        const nL = h2(p.seed, 60 + a) < 0.3 ? 2 : 1;
        for (let q = 0; q < nL; q++) {
          const j = Math.floor(h2(p.seed + q, 70 + a) * grid.cells),
            r = 1 + Math.floor(h2(p.seed + q, 80 + a) * Math.min(3, Math.max(1, Math.floor((y1 - baseTop) / floorH) - 1))),
            ly = baseTop + (r + R[2]) * floorH + 0.15,
            t = grid.margin + (j + 0.5) * cell,
            wx = X(t),
            wz = Z(t);
          if (ly > y1 - 1) continue;
          // out across the yard until a wall stands taller than the line; anything in the way below it ends the try
          let D = 0;
          for (let k = 1.5; k <= 26; k += 1) {
            const h = city.heightAt(wx + nx * k, wz + nz * k);
            if (h >= ly + 1) {
              let lo2 = k - 1,
                hi2 = k;
              for (let it = 0; it < 4; it++) {
                const mid = (lo2 + hi2) / 2;
                if (city.heightAt(wx + nx * mid, wz + nz * mid) >= ly + 1) hi2 = mid;
                else lo2 = mid;
              }
              D = lo2;
              break;
            }
            if (h > ly - 1.4) break;
          }
          if (D < 6 || streets.nearest(wx + (nx * D) / 2, wz + (nz * D) / 2, 16)) continue;
          const m = Math.max(1, Math.round(D / LAUN_W)),
            seg = D / m,
            lyaw = Math.atan2(-nz, nx);
          for (let i = 0; i < m; i++) {
            const k = (i + 0.5) * seg,
              flip = h2(p.seed + i, 90 + q) < 0.5 ? Math.PI : 0;
            put(G.laundry, 0, wx + nx * k, ly, wz + nz * k, lyaw + flip, seg / LAUN_W, 1, 1);
          }
        }
      }
      // ---- balconies in columns up a post-war tower's long faces
      if (balc && len >= 9 && grid.cells >= 3) {
        for (let j = 1; j + 1 < grid.cells; j += 3) {
          const t = grid.margin + (j + 0.5) * cell;
          for (let r = 1; baseTop + (r + 1) * floorH <= y1 - 0.5; r++) {
            const y = baseTop + r * floorH;
            if (y < bottom + 3) continue;
            put(G.balcony, 0, X(t), y, Z(t), yaw, 1, 1, 1);
          }
        }
      }
    }
    // ---- the ground floor: awnings over the shops that have them, and the stoops
    const sg = segs[a];
    if (sg && bottom < 1)
      for (let k = 0; k < sg.length; k += 4) {
        const t0 = sg[k],
          t1 = sg[k + 1],
          cat = sg[k + 2],
          sW = Math.max(0.5, Math.round((t1 - t0) * 4) / 4);
        const tm = t0 + sW / 2;
        // the standpipe connection by the main door of anything six storeys or more
        if (siamese && (cat === 28 || cat === 29 || cat === 23 || cat === 31) && len > 4) {
          const ts = t0 > 1.4 ? t0 - 0.7 : t1 + 0.7 < len - 0.5 ? t1 + 0.7 : -1;
          if (ts > 0) {
            put(G.street, 2, X(ts), y0, Z(ts), yaw, 1, 1, 1);
            siamese = false;
          }
        }
        // a canopy out to the kerb over the lobby door of an apartment tower or a hotel
        if (streets && ((cat === 28 && p.feat & D.RES && y1 >= 28) || cat === 23) && sW >= 1.5 && h2(p.seed, 9 + k) < 0.75) {
          const sn = streets.nearest(X(tm), Z(tm), 40),
            pd = sn ? sn.d - (sn.seg.w || 10) / 2 - 0.45 : 0;
          if (pd >= 2.2 && pd <= 7) {
            // its canvas (linear, as an awning's): hunter green, oxblood, navy or black
            const ck = h2(p.seed, 11),
              rgb = ck < 0.3 ? 0x0a2412 : ck < 0.55 ? 0x3a0a0c : ck < 0.8 ? 0x0a1230 : 0x0a0a0c;
            put(G.awning, 1, X(tm), y0, Z(tm), yaw, 1, 1, pd / CAN_D, rgb, 0);
          }
        }
        if (cat === 30) {
          put(G.stoop, 0, X(tm), y0, Z(tm), yaw, 1, 1.35 / STOOP_H, 1);
          // the areaway beside it, railed off, down to the basement door: on the side with the room for it
          if (h2(p.seed, 13 + k) < 0.8) {
            const side = tm + 2.9 < len - 0.3 ? 1 : tm - 2.9 > 0.3 ? -1 : 0;
            if (side) put(G.street, 0, X(tm + side * 2.55), y0, Z(tm + side * 2.55), yaw, 1, 1, 1);
          }
        } else if (STORE(cat) && cat !== 23 && shopH > 0 && sW > 1.6 && grid.u0 > -1) {
          const sh = glslHash(Math.floor((grid.u0 + t0) * 4 + 0.5), s13),
            vacant = cat === 27,
            f77 = fr(sh * 7.7),
            shut = (vacant && f77 >= 0.35) || (f77 >= 0.9 && !LATE[cat]);
          // steel cellar doors in the pavement in front of some shops, at the end of the front away from its door
          if (h2(p.seed + k, 17 + a) < 0.28 && sW > 3.2) put(G.street, 1, X(t1 - 1.0), y0, Z(t1 - 1.0), yaw, 1, 1, 1);
          if (fr(sh * 17.9) >= (AWN_P[cat] || 0) || shut) continue;
          const ak = fr(sh * 23.3),
            c = CANVAS.find((q) => ak < q[0])[1],
            rgb = c ? (Math.round(c[0] * 255) << 16) | (Math.round(c[1] * 255) << 8) | Math.round(c[2] * 255) : 0;
          // the canvas colour rides as the wall colour; the trim slot says accent (1) and striped (2)
          put(G.awning, 0, X(t0 + sW / 2), shopH - 1.12, Z(t0 + sW / 2), yaw, (sW - 0.6) / AWN_W, 0.95 / AWN_H, 1, rgb, (c ? 0 : 1) | (ak >= 0.8 ? 2 : 0));
        }
      }
    // ---- brackets under a cornice, a little over a metre apart
    if (P > 0 && L.corn > 0 && !party && hi < y1 - 0.4 && inn < y1 + 0.3 && len > 2) {
      const top = y1 + P,
        ys = top - L.cornH * 0.6,
        m = Math.max(1, Math.floor((len - 1.2) / 1.1)),
        step = (len - 1.2) / m,
        sz = (L.corn * 0.92) / BRK_D,
        sy = (L.cornH * 0.5) / BRK_H;
      for (let i = 0; i < m; i++) {
        const t = 0.6 + (i + 0.5) * step;
        put(G.bracket, 0, X(t), ys, Z(t), yaw, 1, sy, sz);
      }
    }
  }
}

/** The modelled rooftop parts of a tile (roofClutter's list): REC numbers each onto out[roof group]. */
function layoutRoof(list, city, out) {
  for (let i = 0; i < list.length; i += 10) {
    const kind = list[i],
      pid = list[i + 9],
      b = pid >= 0 ? city.prisms[pid] : null,
      L = b && b._look;
    const wall = L ? pack(L.wallRGB) : 0xa9a49b,
      trim = L ? pack(L.trimRGB) : 0x34343c;
    // the plant's own sizes are its stand-in box's; the size it was modelled at is scaled out at load (kitSize)
    out[G.roof].push(kind, list[i + 1], list[i + 3], list[i + 2], -list[i + 4], list[i + 5], list[i + 6], list[i + 7], wall, trim);
  }
}

/** Roof extras for a tile's low roofs (dishes, aerials, a timber deck), on spots clear of the roof plant and tanks. */
function layoutRoofExtras(tile, city, south, out) {
  // each roof as roofClutter left it: what stands there already (the plant, the tanks, the cooling towers)
  const spaces = (tile.roof && tile.roof.spaces) || new Map();
  for (const p of tile.prisms) {
    if (p.clutter || p.style > 1 || p.y0 > 0 || p.y1 < 8 || p.y1 > 60) continue;
    const w = p.maxx - p.minx,
      d = p.maxz - p.minz,
      y = p.y1,
      res = (p.feat & (D.RES | D.ROW | D.ESCAPE)) !== 0;
    if (w < 6 || d < 6) continue;
    let r = (p.seed * 7 + 3) % 233280;
    const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    const S = spaces.get(p.id),
      R = S ? S.fork() : new RoofSpace(p, city);
    if (!S && city.roofPlant) city.roofPlant.takeOn(p, R);
    // a satellite dish turned to the southern sky, an old television aerial, a timber deck with its chairs (their
    // boxes as modelled in arch_kit.py)
    if (res && rnd() < 0.2) {
      const yaw = south + (rnd() - 0.5) * 0.7,
        c = R.spot(rnd, yaw, -0.45, 0.45, -0.37, 0.49);
      if (c) out[G.roofx].push(0, c.x, y, c.z, yaw, 1, 1, 1, 0, 0);
    }
    if (p.style === 0 && rnd() < 0.3) {
      const yaw = rnd() * 6.28,
        sy = 0.8 + rnd() * 0.5,
        c = R.spot(rnd, yaw, -0.55, 0.55, -0.52, 0.72);
      if (c) out[G.roofx].push(1, c.x, y, c.z, yaw, 1, sy, 1, 0, 0);
    }
    if (res && y < 32 && rnd() < 0.12) {
      // square to the building, along its long wall or across it
      const yaw = R.yaw + (rnd() < 0.5 ? 0 : Math.PI / 2),
        c = R.spot(rnd, yaw, -2.5, 2.5, -2, 2);
      if (c) out[G.roofx].push(2, c.x, y, c.z, yaw, 1, 1, 1, 0, 0);
    }
  }
}

/** Pipe scaffold up the fronts with a sidewalk shed (street.bin's shed modules), on four buildings in ten. */
export function layoutScaffold(tile, ix, iz, ts, street, city, out) {
  const sk = street.kinds.indexOf('shed');
  if (sk < 0) return;
  const list = street.near((ix + 0.5) * ts, (iz + 0.5) * ts, ts * 0.72, new Set([sk]));
  for (const i of list) {
    const x = street.x[i],
      z = street.z[i];
    if (x < ix * ts || x >= (ix + 1) * ts || z < iz * ts || z >= (iz + 1) * ts) continue;
    const yaw = street.yaw[i],
      fx = Math.sin(yaw),
      fz = Math.cos(yaw);
    // back from the shed to the wall it butts
    let k = 0.4;
    while (k < 4 && city.heightAt(x - fx * k, z - fz * k) < 4) k += 0.2;
    if (k >= 4) continue;
    const wx = x - fx * (k - 0.1),
      wz = z - fz * (k - 0.1),
      H = city.heightAt(x - fx * (k + 0.8), z - fz * (k + 0.8));
    if (H < 9 || H > 64) continue;
    let pr = null;
    city.forNear(x - fx * (k + 0.8), z - fz * (k + 0.8), 0.5, (p) => {
      if (!p.clutter && p.y1 === H) pr = p;
    });
    if (!pr || h2(pr.seed, 23) >= 0.4) continue;
    const net = h2(pr.seed, 29) < 0.7,
      n = Math.ceil((H + 1.1 - SHED_TOP) / SCAF_H);
    for (let j = 0; j < n; j++) out[G.scaffold].push(net && j < n - 1 ? 1 : 0, wx, SHED_TOP + j * SCAF_H, wz, yaw, 1, 1, 1, 0, 0);
  }
}

/** The tops of the towers and the cranes over the big building sites: laid out once for the whole island. */
export function layoutGlobal(city, zone, named, plan, out, marks = []) {
  // the landmarks' pieces, floodlit warm after dark (the colour index in the trim's low bits)
  for (const [piece, x, y, z, yaw] of marks) {
    const v = LANDMARK_PIECES.indexOf(piece);
    if (v >= 0) out[G.landmark].push(v, x, y, z, yaw, 1, 1, 1, 0, 1);
  }
  const famous = named.filter((b) => b.h >= 80);
  for (const p of city.prisms) {
    if (p.clutter || p.top || p.y1 < 90 || p.style > 2) continue;
    // only the topmost tier (nothing stands higher at its middle), wide enough to carry it, not a named tower
    if (city.heightAt(p.cx, p.cz) !== p.y1) continue;
    if (famous.some((b) => b.x > p.minx - 15 && b.x < p.maxx + 15 && b.z > p.minz - 15 && b.z < p.maxz + 15)) continue;
    // its width and depth, across and along its longest wall
    const R = new RoofSpace(p, city),
      W = Math.min(R.u1 - R.u0, R.v1 - R.v0);
    if (W < 15) continue;
    const L = lookFor(p, zone),
      wall = pack(L.wallRGB),
      seed = f32((p.seed & 255) + (p.seed >> 8) * 256) / 65535,
      // floodlit after dark in the colour the facade shader washes the top of the same tower with (its colour index in
      // the trim's low bits): the plant on top only where the facade lights the tower's top, the crowns, pyramids and
      // spires on most pre-war towers too, as the city lights them
      lr = fr(f32(seed * 59.3)),
      ck = fr(f32(seed * 19.3)),
      tr = pack(L.trimRGB) & ~7,
      trimLit = tr | (1 + (ck < 0.35 ? 0 : ck < 0.6 ? 1 : ck < 0.8 ? 2 : 3)),
      topLit = p.y1 > 140 && lr < 0.5,
      hs = h2(p.seed, 101),
      // standing on the roof, inside the parapet
      y = p.y1,
      push = (v, c, yy, yaw, s, sy) =>
        out[G.tower].push(v, c.x, yy, c.z, yaw, s, sy, s, wall, topLit || (p.style === 0 && v !== 0 && lr < 0.65) ? trimLit : tr);
    // as big as it was meant to be where the roof has room for it, smaller where it does not, and left off where even
    // the smallest would overhang: in the middle of the roof (of its widest part, on an L or a stepped top), square to
    // its walls, clear of its parapet and of any taller part beside it.  The crowns and pyramids are square, and the
    // surveyed cooling towers make way for them (they are what the skyline knows the tower by); a penthouse runs its
    // long side (local x) along the longest wall and keeps clear of the cooling towers, the plant already up there.
    const crownYaw = R.yaw + Math.PI / 2,
      square = (smin, smax) => {
        const c = R.largest(crownYaw, -TOWER_HW, TOWER_HW, -TOWER_HW, TOWER_HW, smin, smax, TOP_M);
        if (c && city.roofPlant)
          city.roofPlant.clear(p, boxCorners(new Float64Array(8), c.x, c.z, crownYaw, -TOWER_HW * c.s, TOWER_HW * c.s, -TOWER_HW * c.s, TOWER_HW * c.s));
        return c;
      },
      pent = (smin, smax) => {
        if (city.roofPlant) city.roofPlant.takeOn(p, R);
        return R.largest(R.yaw, PENT_X0, PENT_X1, PENT_Z0, PENT_Z1, smin, smax, TOP_M);
      };
    if (p.style === 0) {
      // pre-war: a crown, a stepped pyramid, or plain plant; a spire on the tallest crowns
      const s = Math.min(2.2, Math.max(0.7, (W * 0.62) / TOWER_W));
      if (hs < 0.55) {
        const c = square(0.7, s);
        if (c) {
          push(1, c, y, crownYaw, c.s, c.s);
          if (p.y1 > 170 && h2(p.seed, 103) < 0.6) push(2, c, y + CROWN_H * c.s, crownYaw, c.s * 0.8, c.s);
        }
      } else if (hs < 0.8) {
        const c = square(0.7, s);
        if (c) push(4, c, y, crownYaw, c.s, c.s * 0.9);
      } else {
        const c = pent(0.6, Math.min(1.6, Math.max(0.6, (W * 0.45) / TOWER_W)));
        if (c) push(0, c, y, R.yaw, c.s, 1);
      }
    } else {
      // after the war: the mechanical penthouse, and a broadcast mast on the tallest
      const sy = 0.8 + h2(p.seed, 105) * 0.6,
        c = pent(0.6, Math.min(1.8, Math.max(0.6, (W * 0.45) / TOWER_W)));
      if (!c) continue;
      push(0, c, y, R.yaw, c.s, sy);
      if (p.y1 > 230 && h2(p.seed, 107) < 0.4) push(3, c, y + PENT_H * sy, R.yaw, 1, 0.7 + h2(p.seed, 109) * 0.5);
    }
  }
  // tower cranes over the big vacant lots (the building sites): a mast of 10 m sections, as high as the block around
  // needs, and the jib
  const vac = 8;
  for (const t of plan.tiles || [])
    for (const sh of t.shapes || []) {
      if (sh.kind !== vac) continue;
      const [cx, cz, ang, w, d] = sh.box;
      if (w < 14 || d < 14 || w * d < 400) continue;
      const H = Math.min(140, Math.max(45, city.maxHeightNear(cx, cz, 45) + 14)),
        n = Math.ceil(H / MAST_H),
        yaw = h2(Math.round(cz), Math.round(cx)) * 6.283;
      for (let j = 0; j < n; j++) out[G.crane].push(0, cx, j * MAST_H, cz, ang, 1, 1, 1, 0, 0);
      // the jib carries the phase of its slewing in its colour slot, so the game can tell where it is pointing
      out[G.crane].push(1, cx, n * MAST_H, cz, yaw, 1, 1, 1, jibSeed(cx, cz), 0);
    }
}

export class ArchParts {
  /** opts.multiDraw: false where the browser has no WEBGL_multi_draw (then nothing is drawn: thousands of parts would
   * be thousands of draw calls, and the facade shader keeps painting them) */
  constructor(scene, world, opts = {}) {
    this.scene = scene;
    this.env = world.env;
    this.render = world.render;
    this.city = world.city;
    this.zone = world.zone;
    this.streets = world.streets;
    this.street = world.street;
    this.named = world.named || [];
    this.marks = (world.meta && world.meta.marks) || [];
    this.plan = world.plan || { tiles: [] };
    // which way the southern sky is, for the dishes
    const a = world.project(40.75, -73.98),
      b = world.project(40.74, -73.98);
    this.south = Math.atan2(b.x - a.x, b.z - a.z);
    this.on = opts.multiDraw !== false;
    this.meshes = [];
    this.counts = {};
    this._last = { x: 1e9, z: 1e9, n: 0, tiles: -1 };
    this.reach = { hi: GROUPS.map((g) => g.hi), lo: GROUPS.map((g) => g.lo) };
    this.uWake = { value: new THREE.Vector4(0, -999, 0, 0) };
    this.uJib = { value: new THREE.Vector4(1e9, 1e9, 0, 0) };
    this.uPad = { value: new THREE.Vector4(0, -999, 0, 1) };
  }

  async load() {
    if (!this.on) return;
    const [arch, marks] = await Promise.all([loadKits('assets/models/arch.glb').catch(() => null), loadKits('assets/models/landmarks.glb').catch(() => ({}))]);
    if (!arch) return;
    const kit = { ...arch, ...marks };
    // per group and variant, its geometry at each level; and the modelled size of the roof parts
    this.geo = GROUPS.map(() => []);
    this.size = GROUPS.map(() => []);
    const geos = [[], []];
    GROUPS.forEach((g, gi) =>
      g.parts.forEach((name, vi) => {
        const ids = [-1, -1];
        ['lo', 'hi'].forEach((lod, li) => {
          const parts = kit[name + '_' + lod];
          if (!parts) return;
          const geo = batchGeometry(parts, g.outline[li]);
          // the light fire-escape landings mark their railing panels (a quarter on the group) to print them as grilles
          // and a crane's jib (a half) slews round its mast
          const grille = li === 0 && gi === G.escape && vi < 3 ? 0.25 : gi === G.crane && vi === 1 ? 0.5 : 0;
          geo.setAttribute('aGroup', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(gi + grille), 1));
          ids[li] = geos[li].length;
          geos[li].push(geo);
          if (li === 0 || !this.size[gi][vi]) {
            const bb = new THREE.Box3();
            for (const q of parts) {
              q.computeBoundingBox();
              bb.union(q.boundingBox);
            }
            this.size[gi][vi] = bb.getSize(new THREE.Vector3());
          }
        });
        this.geo[gi][vi] = ids;
      }),
    );
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.env.uniforms,
        uLod: { value: 0 },
        uHiR: { value: this.reach.hi },
        uLoR: { value: this.reach.lo },
        uEdge: { value: GROUPS.map((g) => g.edge) },
        uW: outlineUniforms.uW,
        uAspect: outlineUniforms.uAspect,
        uInk: { value: new THREE.Color(INK.ink) },
        uPaper: { value: new THREE.Color(INK.paper) },
        uMint: { value: new THREE.Color(INK.mint) },
        // the hero (position, speed), the crane jib a hero is riding (x, z, extra slew) and the last awning bounced on
        // (x, y, z, time since 0..1); set by src/world/surfaces.js
        uWake: this.uWake,
        uJib: this.uJib,
        uPad: this.uPad,
      },
      vertexShader: /* glsl */ `#include <batching_pars_vertex>
        attribute float aTone; attribute float aHull; attribute float aGroup;
        uniform float uW, uAspect, uFogDensity, uTime; uniform float uHiR[${GROUPS.length}], uLoR[${GROUPS.length}], uEdge[${GROUPS.length}];
        uniform vec4 uWake, uJib, uPad;
        varying vec3 vN; varying vec3 vW; varying float vDepth; varying float vTone; varying float vHand; varying float vOut; varying float vHull;
        varying vec3 vWall; varying vec3 vTrim; varying float vFlag; varying float vHaze; varying float vAwn; varying float vLx; varying float vRail;
        varying float vGrp; varying float vSeed; varying float vFl;
        void main(){
          #include <batching_vertex>
          mat4 M = modelMatrix * batchingMatrix;
          vec3 root = (M * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float fg = fract(aGroup);
          vSeed = fract(sin(dot(floor(root.xz), vec2(12.9898, 78.233))) * 43758.5453);
          vec3 pos = position, nrm = normal;
          int g = int(aGroup + .5);
          vGrp = float(g);
          #ifdef USE_BATCHING_COLOR
            int ii = int(getIndirectIndex(gl_DrawID)), size = textureSize(batchingColorTexture, 0).x;
            vec4 ic = texelFetch(batchingColorTexture, ivec2(ii % size, ii / size), 0);
          #else
            vec4 ic = vec4(.6, .4, .3, 0.0);
          #endif
          if (fg > .4) {
            // a crane's jib slewing slowly to and fro over its site (its phase rides in the colour slot: jibAngle()
            // in archparts.js turns it the same way), and round further if a hero riding it has pushed it
            float js = (floor(ic.r * 255.0 + .5) * 65536.0 + floor(ic.g * 255.0 + .5) * 256.0 + floor(ic.b * 255.0 + .5)) / 16777215.0;
            float a = sin(uTime * .021 + js * 40.0) * 1.6 + js * 6.283 + (length(root.xz - uJib.xy) < 1.5 ? uJib.z : 0.0), ca = cos(a), sa = sin(a);
            pos.xz = mat2(ca, -sa, sa, ca) * pos.xz;
            nrm.xz = mat2(ca, -sa, sa, ca) * nrm.xz;
          }
          // the city answers the hero going past: washing flies up in the wake, netting ripples, an awning gives
          float wake = smoothstep(11.0, 2.5, length(root - uWake.xyz)) * clamp(uWake.w / 18.0, 0.0, 1.3);
          if (aTone > 22.5 && aTone < 25.5) {
            float hang = clamp(-pos.y / .9, 0.0, 1.0);
            pos.z += hang * (sin(uTime * 1.7 + pos.x * 1.3 + vSeed * 6.0) * .05 + wake * (.32 + sin(uTime * 15.0 + pos.x * 2.7) * .2));
            pos.y += hang * hang * wake * .3;
          } else if (abs(aTone - 15.0) < .5) pos.z += wake * sin(uTime * 11.0 + pos.x * 2.1 + pos.y * 1.7) * .22;
          if (g == ${G.awning} && uPad.w < 1.0) {
            // a bounce: the canvas dips under the feet and rings out
            float k = smoothstep(3.5, .5, length(root.xz - uPad.xz)) * (1.0 - uPad.w);
            pos.y -= k * sin(uPad.w * 26.0) * .35 * smoothstep(0.0, 1.3, pos.z + .2);
          }
          vec4 wp = M * vec4(pos, 1.0);
          // the building's wall colour (sRGB) and its trim packed into the alpha; an awning's is its canvas (linear)
          float tp = floor(ic.a + .5);
          vec3 tr = vec3(floor(tp / 65536.0), mod(floor(tp / 256.0), 256.0), mod(tp, 256.0)) / 255.0;
          bool awn = g == ${G.awning};
          vWall = awn ? ic.rgb : pow(ic.rgb, vec3(2.2)); vTrim = pow(tr, vec3(2.2)); vFlag = tp; vAwn = awn ? 1.0 : 0.0;
          // a tower top's floodlight colour, in the trim's low bits: taken here, as the whole number is too big to
          // come through the interpolation exactly
          vFl = mod(tp, 8.0);
          vLx = position.x * length(M[0].xyz);
          vRail = fg > .1 && fg < .4 ? position.y : -9.0;
          vN = normalize(mat3(M) * nrm); vW = wp.xyz; vTone = aTone; vHull = aHull;
          float d = length(cameraPosition.xz - root.xz);
          vHand = smoothstep(uHiR[g] - ${FADE.toFixed(1)}, uHiR[g], d);
          vOut = smoothstep(uLoR[g] - uEdge[g], uLoR[g], d);
          float fd = d * uFogDensity; vHaze = 1.0 - exp(-fd * fd);
          vec4 mv = viewMatrix * wp; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
          if (aHull > .5) {
            vec2 n = normalize((mat3(viewMatrix) * vN).xy + vec2(1e-5));
            float w = uW * .7 * clamp(14.0 / max(gl_Position.w, 0.1), 0.45, 1.6);
            gl_Position.xy += n * vec2(w / uAspect, w) * gl_Position.w;
          }
        }`,
      fragmentShader: /* glsl */ `precision highp float; uniform vec3 uInk, uPaper, uMint; uniform float uLod;
        varying vec3 vN; varying vec3 vW; varying float vDepth; varying float vTone; varying float vHand; varying float vOut; varying float vHull;
        varying vec3 vWall; varying vec3 vTrim; varying float vFlag; varying float vHaze; varying float vAwn; varying float vLx; varying float vRail;
        varying float vGrp; varying float vSeed; varying float vFl;
        ${INK_GLSL}
        ${GRADE_GLSL}
        void main(){
          if (uLod > .5) { if (vHand > 0.0 && halftone(vHand) > .5) discard; }
          else if ((vHand < 1.0 && halftone(vHand) < .5) || (vOut > 0.0 && halftone(1.0 - vOut) < .5)) discard;
          float near = 1.0 - smoothstep(2.5, 6.0, vDepth);
          if (vDepth < 2.5 || (near > 0.0 && halftone(1.0 - near) < .5)) discard;
          if (vHull > .5) {
            if (vDepth < 4.5) discard;
            gl_FragColor = vec4(uInk, 1.0);
            #include <colorspace_fragment>
            return;
          }
          vec3 n = normalize(vN);
          // a light landing's railing is a solid panel: print it as a grille, its top rail and deck edge left whole
          if (vRail > .12 && vRail < .84 && abs(n.y) < .6 && halftone(.55) > .5) discard;
          float ndl = dot(n, uSunDir);
          float band = n.y > .5 ? 2.0 : n.y < -.5 ? 0.0 : ndl > .42 ? 2.0 : ndl > -.05 ? 1.0 : 0.0;
          float sun = band > .5 ? sunLight(vW, n) : 0.0;
          if (sun < .5) band = 0.0;
          float t = vTone;
          // a scaffold's netting and a crane's lattice print as grilles: the sky shows through
          if ((abs(t - 15.0) < .5 && halftone(.5) > .5) || (abs(t - 19.0) < .5 && halftone(.58) > .5)) discard;
          vec3 iron = mix(uDeep, uInk, .5);
          float blink = step(.55, fract(uTime * .45 + vSeed));
          vec3 c = t < .5 ? mix(iron, uPaper, step(.5, sun) * step(.5, n.y) * .22 + sun * .06)          // black iron
            : t < 3.5 ? grade(vec3(.9, .88, .82), band)                                                   // paper white
            : t < 11.5 ? grade(vec3(.5, .52, .55), band)                                                   // galvanised steel
            : t < 12.5 ? mix(mix(mix(uMint, uPaper, .55), uLow, .3) * mix(.8, 1.0, sun), mix(uDeep, uAccent, .3), uNight * .8)   // glass
            : t < 13.5 ? mix(grade(vec3(.95, .9, .78), band), vec3(1.0, .82, .5) * 1.5, uNight)             // a bulb, lit after dark
            : t < 14.5 ? grade(vec3(.72, .55, .22), band)                                                  // brass
            : t < 15.5 ? grade(vec3(.16, .3, .36), band)                                                   // scaffold netting
            : t < 16.5 ? grade(vec3(.5, .35, .22), band)                                                   // wood
            : t < 17.5 ? grade(vec3(.96, .7, .06), band)                                                   // safety yellow
            : t < 18.5 ? grade(vWall, band)
            : t < 19.5 ? grade(vec3(.95, .64, .1), band)                                                   // crane lattice
            : t < 20.5 ? mix(grade(vec3(.66, .12, .1), band), vec3(1.0, .2, .12) * 2.0, uNight * blink)    // a red beacon, blinking after dark
            : t < 21.5 ? grade(vec3(.36, .62, .52), band)                                                  // verdigris copper
            : t < 22.5 ? grade(vec3(.28, .52, .26), band)                                                  // leaves
            : t < 23.5 ? grade(vec3(.95, .76, .78), band)                                                  // washing: pink,
            : t < 24.5 ? grade(mix(uAccent, vec3(1.0), .15), band)                                          // ... the print's colour,
            : t < 25.5 ? grade(vec3(.36, .52, .86), band)                                                  // ... blue
            : t < 30.5 ? grade(vWall, band)                                                                // the building's wall
            : t < 31.5 ? grade(vTrim, band)                                                                // ... and its trim
            : t < 32.5 ? grade(vec3(.62, .3, .2), band)                                                    // terracotta
            : t < 33.5 ? grade(vec3(.16, .16, .18), band)                                                  // tar and roofing felt
            : t < 34.5 ? grade(vec3(.84, .86, .9), band)                                                   // stainless steel
            : t < 35.5 ? grade(vec3(.95, .74, .22), band)                                                  // gold leaf
            : t < 36.5 ? grade(vec3(.88, .85, .78), band)                                                  // pale stone
            : t < 37.5 ? mix(grade(vec3(.84, .14, .16), band), vec3(1.0, .16, .22) * 2.2, uNight)          // neon, lit after dark
            : mix(grade(vec3(.24, .29, .35), band), vec3(1.0, .93, .78) * 1.5, uNight);                    // a window, lit after dark
          // a tower's crown floodlit after dark (all but its glass, bulbs and beacons) in the colour the facade shader
          // washes its top with
          float fl = vFl;
          if ((abs(vGrp - ${G.tower}.0) < .5 || abs(vGrp - ${G.landmark}.0) < .5) && fl > .5 && uNight > .01 && t > 13.5 && t < 36.5 && abs(t - 20.0) > .5) {
            vec3 cc = fl < 1.5 ? mix(uAccent, vec3(1.0, .92, .75), .5) : fl < 2.5 ? vec3(.92, .95, 1.0) : fl < 3.5 ? uAccent : mix(uDisc, vec3(1.0), .3);
            // lit from the roofs below, stronger from one side, so each face keeps its own shade and the tops catch least
            float fs = n.y > .5 ? .5 : mix(.58, 1.0, .5 + .5 * dot(n.xz, vec2(.6, -.8)));
            c = mix(c, cc * fs, uNight * .62);
          }
          if (vAwn > .5 && t > 25.5 && t < 30.5) {
            // an awning's canvas: its own colour (or the print's accent), striped on some, darker underneath
            vec3 cv = mod(vFlag, 2.0) > .5 ? uAccent : vWall;
            cv = mix(cv, uLow, step(.5, fract(vLx / .45)) * step(1.5, vFlag) * .8);
            c = cv * (band > 1.5 ? 1.0 : band > .5 ? .84 : .62) * (n.y < -.3 ? .72 : 1.0);
          }
          gl_FragColor = vec4(printGrain(mix(c, uHaze, layered(vHaze) * .94)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.batches = [0, 1].map((li) => {
      const list = geos[li];
      let verts = 0;
      for (const g of list) verts += g.attributes.position.count;
      const maxN = GROUPS.reduce((s, g) => s + (li ? g.hiCap : g.cap), 0) + 1;
      const m = mat.clone();
      m.uniforms = { ...mat.uniforms, uLod: { value: li } };
      const bm = new THREE.BatchedMesh(maxN, Math.max(1, verts), Math.max(1, verts), m);
      bm.name = li ? 'arch_hi' : 'arch_lo';
      bm.ids = list.map((g) => bm.addGeometry(g));
      bm.used = 0;
      bm.matrixAutoUpdate = false;
      bm.frustumCulled = false;
      bm.perObjectFrustumCulled = true;
      bm.sortObjects = false;
      bm.visible = false;
      if (li) bm.layers.enable(CASTER_LAYER);
      if (bm.ids.length) {
        bm.addInstance(bm.ids[0]);
        bm.setColorAt(0, new THREE.Color(0, 0, 0));
        bm.setVisibleAt(0, false);
        bm.used = 1;
      }
      this.scene.add(bm);
      return bm;
    });
    this.meshes = this.batches;
    this._m4 = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._c = new THREE.Color();
    // per group, the parts in reach as sortable keys: the distance in quarter-millimetres above the part's reference
    this._cand = GROUPS.map((g) => ({ k: new Float64Array(g.cap * 6), n: 0 }));
    // the tower tops and the cranes, laid out once for the whole island
    const glob = GROUPS.map(() => []);
    layoutGlobal(this.city, this.zone, this.named, this.plan, glob, this.marks);
    this._global = glob.map((a) => Float32Array.from(a));
  }

  /** A tile's parts, laid out once it has been built (its roof list comes with the build). */
  _layout(tile) {
    if (tile._arch && tile._archRoof === tile.roof) return tile._arch;
    const out = GROUPS.map(() => []);
    for (const p of tile.prisms) layoutPrism(p, this.city, this.zone, out, this.streets);
    if (tile.roof) {
      layoutRoof(tile.roof, this.city, out);
      layoutRoofExtras(tile, this.city, this.south, out);
    }
    if (this.street) layoutScaffold(tile, tile.tx, tile.tz, this.city.tileSize, this.street, this.city, out);
    tile._archRoof = tile.roof;
    return (tile._arch = out.map((a) => Float32Array.from(a)));
  }

  /** Re-pick the parts in reach when the camera has moved a few metres or new tiles have streamed in. */
  update(cam) {
    if (!this.batches) return;
    const L = this._last,
      tiles = this.render.live.size;
    if (Math.hypot(cam.x - L.x, cam.z - L.z) < 5 && tiles === L.tiles && ++L.n < 40) return;
    L.x = cam.x;
    L.z = cam.z;
    L.n = 0;
    L.tiles = tiles;
    const ts = this.city.tileSize,
      far = Math.max(...GROUPS.map((g) => (g.global ? 0 : g.lo))),
      tx0 = Math.floor((cam.x - far) / ts),
      tx1 = Math.floor((cam.x + far) / ts),
      tz0 = Math.floor((cam.z - far) / ts),
      tz1 = Math.floor((cam.z + far) / ts);
    const lays = [];
    let fresh = 0;
    for (const c of this._cand) c.n = 0;
    for (let ix = tx0; ix <= tx1; ix++)
      for (let iz = tz0; iz <= tz1; iz++) {
        const m = this.render.live.get(ix + ',' + iz),
          tile = m && m.userData;
        if (!tile || !tile.prisms || !tile.roof) continue;
        // laying a tile out takes a few milliseconds: one a frame, the rest on the frames after
        if (!(tile._arch && tile._archRoof === tile.roof) && ++fresh > 1) {
          L.tiles = -1;
          continue;
        }
        const lay = this._layout(tile),
          li = lays.length,
          near = Math.hypot(Math.max(0, ix * ts - cam.x, cam.x - (ix + 1) * ts), Math.max(0, iz * ts - cam.z, cam.z - (iz + 1) * ts));
        lays.push(lay);
        GROUPS.forEach((g, gi) => {
          if (near >= g.lo || g.global) return;
          const a = lay[gi],
            c = this._cand[gi];
          for (let i = 0; i < a.length; i += REC) {
            const d = Math.hypot(a[i + 1] - cam.x, a[i + 3] - cam.z);
            if (d >= g.lo) continue;
            if (c.n >= c.k.length) {
              const nk = new Float64Array(c.k.length * 2);
              nk.set(c.k);
              c.k = nk;
            }
            c.k[c.n++] = Math.floor(d * 4096) * 268435456 + li * 1048576 + i / REC;
          }
        });
      }
    // the island-wide groups: every part in reach
    const gl = lays.length;
    lays.push(this._global);
    GROUPS.forEach((g, gi) => {
      if (!g.global) return;
      const a = this._global[gi],
        c = this._cand[gi];
      for (let i = 0; i < a.length; i += REC) {
        const d = Math.hypot(a[i + 1] - cam.x, a[i + 3] - cam.z);
        if (d >= g.lo) continue;
        if (c.n >= c.k.length) {
          const nk = new Float64Array(c.k.length * 2);
          nk.set(c.k);
          c.k = nk;
        }
        c.k[c.n++] = Math.floor(d * 4096) * 268435456 + gl * 1048576 + i / REC;
      }
    });
    const slot = [0, 0];
    const { _m4: m4, _q: q, _p: p, _s: s, _up: up, _c: col } = this;
    const R = archUniforms.uArchR.value;
    GROUPS.forEach((g, gi) => {
      const c = this._cand[gi],
        keys = c.k.subarray(0, c.n).sort(),
        dist = (j) => Math.floor(keys[j] / 268435456) / 4096;
      const loR = c.n > g.cap ? dist(g.cap) : g.lo,
        hiR = Math.min(g.hi, c.n > g.hiCap ? dist(g.hiCap) : g.hi, loR);
      this.reach.lo[gi] = loR;
      this.reach.hi[gi] = hiR;
      let nHi = 0;
      for (let j = 0; j < Math.min(c.n, g.cap); j++) {
        const ref = keys[j] % 268435456,
          a = lays[Math.floor(ref / 1048576)][gi],
          i = (ref % 1048576) * REC,
          d = dist(j),
          v = a[i],
          ids = this.geo[gi][v];
        if (!ids) continue;
        q.setFromAxisAngle(up, a[i + 4]);
        let sx = a[i + 5],
          sy = a[i + 6],
          sz = a[i + 7];
        if (gi === G.roof) {
          // the plant is sized to its stand-in box, a chimney to its stack; a vent pipe keeps its girth
          const k = this.size[gi][v];
          sy /= Math.max(0.1, k.y);
          if (v === ROOF_PART.vent) sx = sz = 1;
          else {
            sx /= Math.max(0.1, k.x);
            sz /= Math.max(0.1, k.z);
          }
        }
        m4.compose(p.set(a[i + 1], a[i + 2], a[i + 3]), q, s.set(sx, sy, sz));
        const w = a[i + 8];
        col.setRGB(((w >> 16) & 255) / 255, ((w >> 8) & 255) / 255, (w & 255) / 255);
        if (d < hiR && ids[1] >= 0 && nHi < g.hiCap) {
          this._put(1, ids[1], m4, col, a[i + 9], slot);
          nHi++;
        }
        if (d > hiR - FADE && ids[0] >= 0) this._put(0, ids[0], m4, col, a[i + 9], slot);
      }
      this.counts[g.name] = Math.min(c.n, g.cap);
    });
    // the facade shader paints what is out of reach, and the stand-in boxes on the roofs fold where the plant is drawn
    R.set(this.reach.lo[G.escape], this.reach.lo[G.ac], this.reach.lo[G.awning], this.reach.lo[G.stoop]);
    archUniforms.uRoofR.value = this.reach.lo[G.roof] - GROUPS[G.roof].edge / 2;
    this.batches.forEach((bm, li) => {
      for (let i = slot[li]; i < bm.used; i++) bm.setVisibleAt(i, false);
      bm.visible = slot[li] > 0;
    });
    this.shown = slot;
  }

  _put(li, gi, m4, col, trim, slot) {
    const bm = this.batches[li],
      id = bm.ids[gi],
      i = slot[li]++;
    if (i >= bm.maxInstanceCount) return;
    if (i >= bm.used) {
      bm.addInstance(id);
      bm.used++;
    } else bm.setGeometryIdAt(i, id);
    bm.setMatrixAt(i, m4);
    bm.setColorAt(i, col);
    bm._colorsTexture.image.data[i * 4 + 3] = trim;
    bm.setVisibleAt(i, true);
  }
}
