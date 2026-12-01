// Landmarks with shapes of their own.  The footprint data gives every building one flat roof, so the things
// people know a building by are missing: Woolworth's copper crown, the gold pyramid on New York Life, Trinity's
// spire, Citigroup's sliced top, the arch in Washington Square.  They are added here, on top of (or beside) the
// real building at the real coordinates, with the same mesh builder and inks as the bridges.  Most are solid, so
// lines attach to them and their flat parts can be stood on.  The Statue of Liberty stands out in the harbour as
// scenery.
//
// To add one: a row in MONUMENTS with a lat/lon and a build function.  `R` is the roof it stands on (centre,
// height y, half-sizes hx east-west and hz north-south); the builder's frame is s = east, u = south, y = up.
import * as THREE from 'three';
import { Mesher, K, STONE, structureMaterial, roundArch } from './bridges.js';
import { makeLineMaterial, lineGeometry } from './inklines.js';
import { customLook, WIN, F } from './buildinglook.js';

const COPPER = [0.40, 0.64, 0.56], GOLD = [0.88, 0.69, 0.22], BROWN = [0.47, 0.32, 0.26], MARBLE = [0.93, 0.91, 0.85], RED = [0.76, 0.2, 0.15];
const STEEL = [0.62, 0.65, 0.68], GLASS = [0.42, 0.56, 0.68], BRICK = [0.63, 0.31, 0.23], DARK = [0.2, 0.2, 0.25], CREAM = [0.87, 0.83, 0.73], SLATE = [0.36, 0.4, 0.46];
const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * The roof a monument stands on.  A crown goes on the highest roof at or right beside the point (the top tier of
 * its tower); with `here`, on the building the point is in, however tall its neighbours (a church, a library).
 */
function roofAt(city, x, z, here = false, r = 20) {
  let best = null;
  city.forNear(x, z, r, (p) => {
    if (p.clutter || p.bridge) return;
    const d = Math.hypot(cl(x, p.minx, p.maxx) - x, cl(z, p.minz, p.maxz) - z);
    if (d > r) return;
    const better = !best || (here ? d < best.d - 0.5 || (Math.abs(d - best.d) <= 0.5 && p.y1 > best.y1) : p.y1 > best.y1 + 0.5 || (Math.abs(p.y1 - best.y1) <= 0.5 && d < best.d));
    if (better) best = { p, y1: p.y1, d };
  });
  if (!best) return { cx: x, cz: z, y: 0, hx: 8, hz: 8 };
  const p = best.p;
  return { cx: (p.minx + p.maxx) / 2, cz: (p.minz + p.maxz) / 2, y: p.y1, hx: (p.maxx - p.minx) / 2, hz: (p.maxz - p.minz) / 2 };
}

/** A needle: a thin taper to a point. */
const needle = (m, s, u, y0, h, r, col = STEEL) => { m.style(K.steel, col); m.taper(s, u, y0, y0 + h, r, r, 0.05, 0.05, 4); m.solidRound(s, u, y0, y0 + h * 0.6, r * 0.6, r * 0.6, 4); };
/** A pyramid roof over a rectangle, with an optional finial. */
const pyramid = (m, s, u, y0, h, a, b, col, tip = 0.08) => { m.style(K.steel, col); m.taper(s, u, y0, y0 + h, a, b, a * tip, b * tip, 4); m.solidRound(s, u, y0, y0 + h * 0.45, a * 0.6, b * 0.6, 4); };
/** A dome: a drum and three rings closing over it. */
function dome(m, s, u, y0, r, drum, col, drumCol = STONE) {
  m.style(K.stone, drumCol); m.taper(s, u, y0, y0 + drum, r, r, r, r, 12);
  m.style(K.steel, col);
  let y = y0 + drum;
  for (const [k0, k1, hk] of [[1.02, 0.86, 0.42], [0.86, 0.55, 0.3], [0.55, 0.12, 0.18]]) { m.taper(s, u, y, y + r * hk, r * k0, r * k0, r * k1, r * k1, 12); y += r * hk; }
  m.solidRound(s, u, y0, y0 + drum + r * 0.5, r * 0.9, r * 0.9, 8);
  return y;
}
/** A square tower with a pointed roof. */
function tower(m, s, u, y0, h, a, roofH, col, roofCol, n = 4) {
  m.style(K.stone, col); m.taper(s, u, y0, y0 + h, a, a, a, a, 4); m.solidRound(s, u, y0, y0 + h, a, a, 4);
  m.style(K.steel, roofCol); m.taper(s, u, y0 + h, y0 + h + roofH, a * (n === 4 ? 1.06 : 1.0), a * (n === 4 ? 1.06 : 1.0), 0.05, 0.05, n);
}

const MONUMENTS = [
  // ---- Lower Manhattan
  ['woolworth', 40.7123, -74.0081, (m, R) => {
    const a = cl(R.hx * 0.7, 5, 13), b = cl(R.hz * 0.7, 5, 13), y = R.y;
    m.style(K.stone, CREAM); m.taper(0, 0, y, y + 9, a, b, a * 0.92, b * 0.92, 4); m.solidRound(0, 0, y, y + 9, a, b, 4);
    pyramid(m, 0, 0, y + 9, 24, a * 0.86, b * 0.86, COPPER, 0.1);
    needle(m, 0, 0, y + 33, 9, 0.7, COPPER);
    m.mark = [a * 0.9, 0];
    for (const sx of [-1, 1]) for (const su of [-1, 1]) { m.style(K.stone, CREAM); m.taper(sx * a * 0.93, su * b * 0.93, y + 9, y + 19, 1.3, 1.3, 0.05, 0.05, 4); }
  }],
  ['40wall', 40.7070, -74.0097, (m, R) => {
    const a = cl(R.hx * 0.8, 5, 12), b = cl(R.hz * 0.8, 5, 12);
    pyramid(m, 0, 0, R.y, 26, a, b, COPPER, 0.12); needle(m, 0, 0, R.y + 26, 16, 0.8, COPPER);
  }],
  ['70pine', 40.7066, -74.0077, (m, R) => {
    const a = cl(Math.min(R.hx, R.hz) * 0.6, 3, 8);
    m.style(K.stone, CREAM); m.taper(0, 0, R.y, R.y + 12, a, a, a * 0.45, a * 0.45, 8); m.solidRound(0, 0, R.y, R.y + 12, a * 0.7, a * 0.7, 8);
    needle(m, 0, 0, R.y + 12, 26, a * 0.3, STEEL);
  }],
  ['trinity', 40.7081, -74.0121, (m, R) => {
    // the survey has the steeple as a plain shaft: it gets its brownstone spire and pinnacles
    const a = cl(Math.min(R.hx, R.hz), 2.5, 5);
    m.style(K.stone, BROWN); m.taper(0, 0, R.y, R.y + 18, a, a, 0.05, 0.05, 8); m.solidRound(0, 0, R.y, R.y + 7, a * 0.6, a * 0.6, 8);
    for (const sx of [-1, 1]) for (const su of [-1, 1]) m.taper(sx * a * 0.9, su * a * 0.9, R.y, R.y + 6, 0.8, 0.8, 0.05, 0.05, 4);
  }],
  // ---- Village and Chelsea
  ['wsq', 40.7311, -73.9971, (m) => {
    // the marble arch at the foot of Fifth Avenue: the opening runs north-south
    const W = 9.4, H = 23.5, d = 4.4, b = 4.6;
    m.style(K.stone, MARBLE);
    const arch = roundArch(b, 0, 9.4, b).slice(2).reverse();          // the opening, left jamb over to the right
    m.extrude({ outer: [[-W, 0], [-b, 0], ...arch, [b, 0], [W, 0], [W, H - 4.2], [W + 0.7, H - 4.2], [W + 0.7, H - 3.2], [W, H - 3.2], [W, H], [-W, H], [-W, H - 3.2], [-W - 0.7, H - 3.2], [-W - 0.7, H - 4.2], [-W, H - 4.2]] }, -d, d);
    m.solid(-d, d, -W, -b, 0, H); m.solid(-d, d, b, W, 0, H); m.solid(-d, d, -W, W, 13, H);
  }, { free: true, turn: true }],
  ['jefferson', 40.7347, -73.9991, (m, R) => {
    // the old courthouse's clock tower is in the survey as a plain shaft: it gets its banded top and steep slate roof
    const a = cl(Math.min(R.hx, R.hz), 2.5, 5);
    m.style(K.stone, CREAM); m.taper(0, 0, R.y, R.y + 2.4, a * 1.08, a * 1.08, a * 1.08, a * 1.08, 4); m.solidRound(0, 0, R.y, R.y + 2.4, a, a, 4);
    m.style(K.steel, SLATE); m.taper(0, 0, R.y + 2.4, R.y + 15, a * 1.05, a * 1.05, 0.05, 0.05, 4);
  }, { here: true }],
  ['metlifetower', 40.7413, -73.9874, (m, R) => {
    // a Venetian campanile: loggia, pyramid, gilded lantern
    const a = cl(Math.min(R.hx, R.hz) * 0.85, 5, 11), y = R.y;
    m.style(K.stone, MARBLE); m.taper(0, 0, y, y + 7, a, a, a, a, 4); m.solidRound(0, 0, y, y + 7, a, a, 4);
    pyramid(m, 0, 0, y + 7, 20, a * 1.04, a * 1.04, MARBLE, 0.18);
    m.style(K.steel, GOLD); m.taper(0, 0, y + 27, y + 31, a * 0.2, a * 0.2, a * 0.2, a * 0.2, 8); m.taper(0, 0, y + 31, y + 36, a * 0.22, a * 0.22, 0.05, 0.05, 8);
  }],
  ['nylife', 40.7429, -73.9857, (m, R) => {
    const a = cl(R.hx * 0.78, 5, 14), b = cl(R.hz * 0.78, 5, 14);
    m.style(K.stone, CREAM); m.taper(0, 0, R.y, R.y + 4, a, b, a, b, 4); m.solidRound(0, 0, R.y, R.y + 4, a, b, 4);
    pyramid(m, 0, 0, R.y + 4, 27, a * 0.96, b * 0.96, GOLD, 0.06); needle(m, 0, 0, R.y + 31, 6, 0.5, GOLD);
  }],
  ['30hy', 40.7539, -74.0009, (m, R) => {
    // Edge: the triangular deck that juts out of the tower's side, a hundred floors up
    const y = Math.min(335, R.y - 30), r = 17, s = R.hx + r / 2 - 2.5;
    m.style(K.girder, STEEL); m.taper(s, 0, y - 2.2, y, r * 0.7, r * 0.7, r, r, 3);
    m.style(K.steel, GLASS); m.taper(s, 0, y, y + 1.3, r, r, r, r, 3);
    m.solidRound(s, 0, y - 2.2, y, r, r, 3);
    m.mark = [s + r * 0.7, 0];
  }],
  // ---- Midtown
  ['vanderbilt', 40.7530, -73.9787, (m, R) => {
    const a = cl(R.hx * 0.8, 5, 16), b = cl(R.hz * 0.8, 5, 16);
    m.style(K.steel, GLASS); m.taper(0, 0, R.y, R.y + 30, a, b, a * 0.3, b * 0.3, 4); m.solidRound(0, 0, R.y, R.y + 12, a * 0.7, b * 0.7, 4);
    needle(m, 0, 0, R.y + 30, 38, 1.1, STEEL);
  }],
  ['boa', 40.7556, -73.9845, (m, R) => { needle(m, R.hx * 0.35, -R.hz * 0.3, R.y, 76, 1.5, STEEL); }],
  ['nyt', 40.7562, -73.9901, (m, R) => { needle(m, 0, 0, R.y, 88, 1.0, STEEL); }],
  ['citi', 40.7585, -73.9703, (m, R) => {
    // the roof sliced at 45 degrees, facing south
    const b = R.hz, a = R.hx, H = Math.min(34, b * 1.5);
    m.style(K.steel, [0.82, 0.84, 0.86]);
    m.extrude({ outer: [[-b, R.y], [b, R.y], [-b, R.y + H]] }, -a, a);
    m.solid(-a, a, -b, -b * 0.3, R.y, R.y + H * 0.6);
  }],
  ['stpats', 40.7585, -73.9760, (m, R) => {
    // twin spires over the Fifth Avenue (west) front
    for (const su of [-1, 1]) {
      const s = -R.hx + 5.5, u = su * Math.max(6, R.hz - 5.5);
      m.style(K.stone, MARBLE); m.taper(s, u, 0, 50, 5, 5, 4.2, 4.2, 4); m.solidRound(s, u, 0, 50, 4.8, 4.8, 4);
      m.taper(s, u, 50, 101, 4.0, 4.0, 0.05, 0.05, 8); m.solidRound(s, u, 50, 70, 2.3, 2.3, 8);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.taper(s + sx * 4.2, u + sz * 4.2, 46, 58, 0.9, 0.9, 0.05, 0.05, 4);
    }
  }, { here: true }],
  // ---- Uptown and the Heights
  ['grant', 40.8134, -73.9631, (m, R) => {
    const r = cl(Math.min(R.hx, R.hz) * 0.62, 6, 13);
    m.style(K.stone, MARBLE); m.taper(0, 0, R.y, R.y + 9, r, r, r, r, 12); m.solidRound(0, 0, R.y, R.y + 9, r, r, 8);
    m.mark = [Math.min(r + 2.5, R.hx - 1.5), 0];
    // a stepped cone
    let y = R.y + 9;
    for (let i = 0; i < 4; i++) { const r0 = r * (1.04 - i * 0.24), r1 = r * (0.9 - i * 0.24); m.taper(0, 0, y, y + 2.6, r0, r0, Math.max(0.3, r1), Math.max(0.3, r1), 12); y += 2.6; }
  }, { here: true }],
  ['columbia', 40.8083, -73.9619, (m, R) => { const r = cl(Math.min(R.hx, R.hz) * 0.55, 7, 15); dome(m, 0, 0, R.y, r, 5, [0.7, 0.72, 0.7]); }, { here: true }],
  ['lighthouse', 40.8502, -73.9469, (m) => {
    // the little red lighthouse under the great grey bridge
    m.style(K.stone, STONE); m.taper(0, 0, 0, 1.2, 3.6, 3.6, 3.6, 3.6, 8);
    m.style(K.steel, RED); m.taper(0, 0, 1.2, 10, 2.5, 2.5, 1.8, 1.8, 8);
    m.style(K.steel, DARK); m.taper(0, 0, 10, 10.5, 2.5, 2.5, 2.5, 2.5, 8);
    m.style(K.steel, MARBLE); m.taper(0, 0, 10.5, 12.4, 1.3, 1.3, 1.3, 1.3, 8);
    m.style(K.steel, DARK); m.taper(0, 0, 12.4, 14.2, 1.7, 1.7, 0.05, 0.05, 8);
    m.solidRound(0, 0, 0, 10.5, 2.4, 2.4, 8);
    m.mark = [5, 0];
  }, { free: true, shore: true }],
  ['cloisters', 40.8649, -73.9317, (m, R) => { tower(m, R.hx * 0.3, -R.hz * 0.3, 0, Math.max(R.y + 13, 28), 4.2, 5, STONE, [0.62, 0.36, 0.28]); m.mark = [R.hx * 0.3 - 8, -R.hz * 0.3]; }, { here: true }],
  // ---- out in the harbour
  ['liberty', 40.6892, -74.0445, (m) => {
    const G = [0.46, 0.70, 0.62];
    // the island, the star fort, the pedestal
    m.style(K.stone, [0.5, 0.62, 0.45]); m.taper(0, 0, -2, 1.5, 150, 95, 146, 91, 14);
    m.style(K.stone, STONE); m.taper(0, 0, 1.5, 13, 48, 48, 46, 46, 11);
    m.taper(0, 0, 13, 20, 17, 17, 14, 14, 4); m.taper(0, 0, 20, 47, 11.5, 11.5, 8.5, 8.5, 4);
    // the figure: robe, shoulders, head, crown, the raised arm and the torch
    m.style(K.steel, G);
    m.taper(0, 0, 47, 62, 6.2, 5.2, 4.6, 4.0, 8); m.taper(0, 0, 62, 73, 4.6, 4.0, 3.6, 3.0, 8); m.taper(0, 0, 73, 76.5, 3.6, 3.0, 1.5, 1.5, 8);
    m.taper(0, 0, 76.5, 81, 1.9, 1.9, 1.7, 1.7, 8);
    m.taper(0, 0, 80.6, 81.3, 3.3, 3.3, 3.3, 3.3, 7);
    m.tube([[0.5, 3.0, 74], [0.9, 4.6, 83], [1.0, 5.2, 90.5]], 1.0);
    m.taper(-0.6, -3.6, 65, 72, 0.5, 1.5, 0.5, 1.5, 4);
    m.style(K.steel, GOLD); m.taper(1.0, 5.2, 90.5, 91.6, 1.7, 1.7, 1.7, 1.7, 8); m.taper(1.0, 5.2, 91.6, 95.5, 1.2, 1.2, 0.05, 0.05, 6);
  }, { free: true, scenery: true, turn: 0.6 }],
];

// ---- the walls of landmark buildings.  Left to the general rules, Grant's Tomb gets apartment windows and Federal
// Hall a shopfront.  These looks are pinned on before the city is meshed: solid dressed stone (a stone base as tall
// as the wall) or tall arched church windows.
const stone = (wall, trim = wall) => customLook({ wall: trim, trim: wall, base: 51, flags: F.BASE, corn: 0.5, cornH: 1.2 });
const church = (wall, trim, floor = 12) => customLook({ wall, trim, win: WIN.LOFT, floor, base: 2, flags: F.BASE | F.ARCH });
const WALLS = [
  [40.8134, -73.9631, stone('#dcd7ca')],                        // Grant's Tomb
  [40.6892, -74.0445, stone('#cfc6b4')],                        // the Statue of Liberty's pedestal
  [40.8649, -73.9317, stone('#b9a98c', '#a89878')],             // The Cloisters
  [40.7794, -73.9691, stone('#a8a397')],                        // Belvedere Castle
  [40.7035, -74.0168, stone('#8a5a44')],                        // Castle Clinton
  [40.7830, -73.9590, stone('#f1ece0')],                        // the Guggenheim
  [40.7311, -73.9971, stone('#ece7da')],
  [40.7073, -74.0102, stone('#e7dcc2')],                  // Federal Hall
  [40.7069, -74.0112, stone('#e2d6ba')],                  // the Stock Exchange
  [40.8083, -73.9619, stone('#e7dcc2')],                  // Low Library
  [40.7794, -73.9632, stone('#e9dfc8')],                  // the Met
  [40.7532, -73.9822, stone('#efe9da')],                  // the Public Library
  [40.7813, -73.9740, stone('#c9a98a')],                  // Natural History
  [40.7128, -74.0060, church('#efe9da', '#d8d0bc', 6)],         // City Hall
  [40.7585, -73.9760, church('#e9e6dc', '#cfcabd', 14)],        // St Patrick's
  [40.7081, -74.0121, church('#7a4f3b', '#5f3d2e', 12)],        // Trinity Church
  [40.8038, -73.9619, church('#b9b3a7', '#9c9a93', 15)],        // St John the Divine
  [40.8118, -73.9631, church('#ddd0b2', '#c9bb9a', 12)],        // Riverside Church
  [40.7347, -73.9991, church('#a54a35', '#efe6d0', 7)],         // Jefferson Market
  [40.7527, -73.9772, church('#ddd0b2', '#c9bb9a', 17)],        // Grand Central
];

/** Pins those looks on the buildings at those places.  Must run before anything is meshed. */
export function dressLandmarks(city, project) {
  let n = 0;
  for (const [lat, lon, look] of WALLS) {
    const c = project(lat, lon);
    let hit = null, bd = 30;
    city.forNear(c.x, c.z, 30, (p) => { const d = Math.hypot(cl(c.x, p.minx, p.maxx) - c.x, cl(c.z, p.minz, p.maxz) - c.z); if (d < bd || (d === bd && hit && p.y1 > hit.y1)) { bd = d; hit = p; } });
    if (!hit) continue;
    // every tier of the same building (they share a seed), not the neighbours
    city.forNear(c.x, c.z, 130, (p) => { if (p.seed === hit.seed && Math.hypot(p.cx - hit.cx, p.cz - hit.cz) < 130) { p._look = look; n++; } });
  }
  return n;
}

export class Monuments {
  constructor(world, scene) {
    const city = world.city;
    this.group = new THREE.Group(); this.group.name = 'monuments';
    scene.add(this.group);
    const material = structureMaterial(world.env), lineMaterial = makeLineMaterial(world.env);
    this.list = []; this._solids = [];
    for (const [id, lat, lon, build, opt = {}] of MONUMENTS) {
      let c = world.project(lat, lon);
      // something that stands by the water is put on the nearest bit of shore
      if (opt.shore) for (let r = 0; r < 120 && !world.isLand(c.x, c.z); r += 4) for (let a = 0; a < 6.28; a += 0.5) { const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; if (world.isLand(x, z) && city.heightAt(x, z) === 0) { c = { x, z }; break; } }
      const R = opt.free ? { cx: c.x, cz: c.z, y: 0, hx: 8, hz: 8 } : roofAt(city, c.x, c.z, !!opt.here);
      const t = opt.turn === true ? Math.PI / 2 : opt.turn || 0;
      const m = new Mesher(R.cx, R.cz, Math.cos(t), Math.sin(t));
      build(m, R);
      const geo = m.geometry(), mesh = new THREE.Mesh(geo, material);
      mesh.matrixAutoUpdate = false;
      const lg = lineGeometry(m.lines); lg.boundingSphere = geo.boundingSphere;
      const lines = new THREE.Mesh(lg, lineMaterial); lines.matrixAutoUpdate = false;
      mesh.add(lines);
      this.group.add(mesh);
      let top = 0; for (let i = 1; i < m.pos.length; i += 3) top = Math.max(top, m.pos[i]);
      const mark = m.mark ? { x: m.P(m.mark[0], m.mark[1], 0)[0], z: m.P(m.mark[0], m.mark[1], 0)[2] } : null;      // somewhere on it to leave something to find
      this.list.push({ id, x: R.cx, z: R.cz, y: R.y, top, mark, mesh, lines, scenery: !!opt.scenery });
      if (!opt.scenery) this._solids.push(...m.solids);
    }
    this.byId = Object.fromEntries(this.list.map((q) => [q.id, q]));
  }

  /** Makes them solid (after the open city has been laid out, like the bridges). */
  attach(city) {
    if (this.attached) return;
    this.attached = true;
    for (const p of this._solids) city.addSolid(p);
  }

  update(cam) {
    for (const b of this.list) { const s = b.mesh.geometry.boundingSphere; b.lines.visible = Math.hypot(s.center.x - cam.x, s.center.z - cam.z) - s.radius < 2600; }
  }
}
