// What each building is made of.  The footprint data only knows an era (prewar, mid-century, glass,
// modern) and a height, so the look is decided here, deterministically from the building's seed,
// its size and the neighbourhood it stands in: SoHo's painted cast iron, brownstone rows in Harlem and
// the Village, limestone and buff brick towers in Midtown and the Financial District, white glazed
// brick and concrete from the 1960s, glass from the last thirty years.
//
// A look is real-world colour (the print grades it into the time of day in the shader), a trim colour
// for cornices, stone bases and window frames, a window style, a floor height, and feature flags.

// swatches are poster versions of New York building materials (sRGB)
const SW = {
  redBrick: ['#b5573a', '#a54a35', '#c0644a', '#ad5a42'],
  brownBrick: ['#8a5440', '#7a4a3a', '#97604a'],
  buffBrick: ['#d6aa78', '#c99b6a', '#dfb889', '#cfa46f'],
  limestone: ['#e7dcc2', '#ddd0b2', '#efe6d0', '#d8c8a6'],
  whiteBrick: ['#eee8d8', '#e6e0cf', '#f1ece0'],
  concrete: ['#b9b3a7', '#a8a397', '#c6c0b4', '#9c9a93'],
  brownstone: ['#7e4f3b', '#8a5a44', '#6f4535', '#946049'],
  castIron: ['#e8dcbc', '#cfd2c4', '#b8c4b0', '#d9c7a4', '#a9b8c4', '#e3c9b6'],
  terracotta: ['#e3a97c', '#d9956c', '#e8b48e'],
  pastel: ['#a9cfb6', '#e8b0a4', '#ecd391', '#b9c6e3', '#e9c4a0'],
  glass: ['#5f8fb5', '#5ba29a', '#3e4a5e', '#9fb4c6', '#6d5a4a', '#4f7fa0', '#7da6a8'],
  darkGlass: ['#2f3848', '#3b3f4a', '#4a3e36'],
  metal: ['#c7ccd2', '#b6bcc4', '#d9c38a'],
};
const TRIM = {
  concrete: '#b9b3a7',
  stone: '#efe6d0',
  cream: '#f4ead2',
  dark: '#34343c',
  green: '#3f5f4c',
  white: '#f6f1e4',
  metal: '#c7ccd2',
  bronze: '#7a5c3c',
  brick: '#8f4430',
  granite: '#8d8a86',
};

// window styles (the facade shader draws each one)
export const WIN = { PUNCHED: 0, PAIRED: 1, LOFT: 2, RIBBON: 3, CURTAIN: 4, SQUARE: 5, ROWHOUSE: 6, FINS: 7 };
// feature flags
export const F = { SHOP: 1, BASE: 2, ESCAPE: 4, AC: 8, ARCH: 16, AWNING: 32, SIGNS: 64, CORN: 128 };
// what the lot data says about a building (city.bin v2 feature bits, tools/lots.py)
export const D = { ESCAPE: 1, TANK: 2, AC: 4, LOFT: 8, ROW: 16, OFFICE: 32, HIST: 64, RES: 128 };
// storefront kinds (tools/lots.py CATS): everything but the doors (lobby 28, office 29, stoop 30, worship 31)
export const STORE = (c) => c > 0 && (c < 28 || c > 31);
// what the wall is made of, which decides the texture the facade shader draws on it
export const MAT = { BRICK: 0, STONE: 1, STUCCO: 2, GLASS: 3, IRON: 4, WOOD: 5 };

const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];
function weighted(r, pairs) {
  let t = 0;
  for (const [, w] of pairs) t += w;
  let x = r() * t;
  for (const [v, w] of pairs) {
    if ((x -= w) <= 0) return v;
  }
  return pairs[pairs.length - 1][0];
}
// colours are stored as sRGB bytes; the vertex shader converts them to linear
const srgb = (hex) => {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};

/**
 * Neighbourhood zones from real coordinates.  `project` maps lat/lon to world x/z.
 * Returns zone(x, z) -> 'castIron' | 'rowhouse' | 'core' | 'times' | ''.
 */
export function makeZones(project) {
  // a lat/lon box is a rotated quad in world space (the grid is turned 29 degrees)
  const box = (s, w, n, e) => [project(s, w), project(n, e), project(s, e), project(n, w)];
  const zones = [
    // order matters: first match wins
    ['times', box(40.7562, -73.9885, 40.7598, -73.984)], // the bow tie of Broadway and 7th Avenue, 42nd to 47th
    ['castIron', box(40.7155, -74.011, 40.7295, -73.9935)],
    ['rowhouse', box(40.7985, -73.962, 40.835, -73.933)], // Harlem
    ['rowhouse', box(40.776, -73.985, 40.7985, -73.965)], // Upper West Side side streets
    ['rowhouse', box(40.729, -74.009, 40.742, -73.996)], // the West Village
    ['rowhouse', box(40.74, -74.007, 40.752, -73.995)], // Chelsea
    ['rowhouse', box(40.77, -73.964, 40.784, -73.948)], // Upper East Side side streets
    ['core', box(40.748, -73.993, 40.764, -73.968)], // Midtown
    ['core', box(40.701, -74.017, 40.713, -74.003)], // the Financial District
  ].map(([name, q]) => {
    // corners in order around the quad: (s,w) (s,e) (n,e) (n,w)
    const [sw, ne, se, nw] = q;
    return { name, pts: [sw.x, sw.z, se.x, se.z, ne.x, ne.z, nw.x, nw.z] };
  });
  const inQuad = (x, z, p) => {
    let c = false;
    for (let i = 0, j = 3; i < 4; j = i++) {
      const xi = p[i * 2],
        zi = p[i * 2 + 1],
        xj = p[j * 2],
        zj = p[j * 2 + 1];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  return (x, z) => {
    for (const zn of zones) if (inQuad(x, z, zn.pts)) return zn.name;
    return '';
  };
}

function areaOf(p) {
  let a = 0;
  const t = p.pts,
    n = p.n;
  for (let i = 0, j = n - 1; i < n; j = i++) a += (t[j * 2] + t[i * 2]) * (t[j * 2 + 1] - t[i * 2 + 1]);
  return Math.abs(a) / 2;
}

/** The look of one prism (cached on it).  Tiers of one building share a seed, so they share a look. */
export function lookFor(p, zone) {
  if (p._look) return p._look;
  let s = (p.seed * 2654435761) >>> 0 || 1;
  const r = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  const h = p.y1,
    st = p.style,
    z = zone ? zone(p.cx !== undefined ? p.cx : (p.minx + p.maxx) / 2, p.cz !== undefined ? p.cz : (p.minz + p.maxz) / 2) : '';
  const L = { wall: '#c0644a', trim: TRIM.stone, win: WIN.PUNCHED, floor: 3.3, base: 0, flags: 0, corn: 0, cornH: 0.9, mat: MAT.BRICK };
  if (st === 0) {
    if (z === 'castIron' && h >= 8 && h <= 48 && r() < 0.82) {
      Object.assign(L, {
        mat: MAT.IRON,
        wall: pick(r, SW.castIron),
        trim: pick(r, [TRIM.dark, TRIM.green, TRIM.white, TRIM.dark]),
        win: WIN.LOFT,
        floor: 4.3,
        corn: 0.6,
        cornH: 1.2,
        flags: F.SHOP | (r() < 0.5 ? F.ARCH : 0) | (r() < 0.45 ? F.ESCAPE : 0) | (r() < 0.6 ? F.SIGNS : 0) | (r() < 0.4 ? F.AWNING : 0),
      });
    } else if ((z === 'rowhouse' || p.feat & D.ROW) && h < 22 && areaOf(p) < 400) {
      const kind = weighted(r, [
        ['brownstone', 55],
        ['red', 28],
        ['pastel', 17],
      ]);
      Object.assign(L, {
        mat: kind === 'brownstone' ? MAT.STONE : kind === 'red' ? MAT.BRICK : MAT.STUCCO,
        wall: kind === 'brownstone' ? pick(r, SW.brownstone) : kind === 'red' ? pick(r, SW.redBrick) : pick(r, SW.pastel),
        trim: kind === 'brownstone' ? TRIM.cream : TRIM.stone,
        win: WIN.ROWHOUSE,
        floor: 3.4,
        corn: 0.45,
        cornH: 0.8,
        flags: (r() < 0.15 ? F.SHOP | F.AWNING : 0) | (r() < 0.25 ? F.ESCAPE : 0) | (r() < 0.5 ? F.AC : 0),
      });
    } else if (h >= 60) {
      const kind = weighted(r, [
        ['lime', 45],
        ['buff', 35],
        ['brown', 12],
        ['red', 8],
      ]);
      const wall =
        kind === 'lime' ? pick(r, SW.limestone) : kind === 'buff' ? pick(r, SW.buffBrick) : kind === 'brown' ? pick(r, SW.brownBrick) : pick(r, SW.redBrick);
      Object.assign(L, {
        mat: kind === 'lime' ? MAT.STONE : MAT.BRICK,
        wall,
        trim: kind === 'lime' ? TRIM.granite : TRIM.stone,
        win: r() < 0.55 ? WIN.PAIRED : WIN.PUNCHED,
        floor: 3.5 + r() * 0.4,
        base: kind === 'lime' ? 0 : 4 + Math.floor(r() * 2) * 4,
        corn: h < 150 ? 0.55 : 0,
        cornH: 1.3,
        flags: F.SHOP | (kind === 'lime' ? 0 : F.BASE) | (r() < 0.5 ? F.SIGNS : 0),
      });
    } else if (h >= 12) {
      const kind = weighted(r, [
        ['red', 34],
        ['brown', 20],
        ['buff', 20],
        ['lime', 11],
        ['white', 6],
        ['terra', 9],
      ]);
      const wall = { red: SW.redBrick, brown: SW.brownBrick, buff: SW.buffBrick, lime: SW.limestone, white: SW.whiteBrick, terra: SW.terracotta }[kind];
      const brick = kind === 'red' || kind === 'brown' || kind === 'buff';
      Object.assign(L, {
        mat: kind === 'lime' || kind === 'terra' ? MAT.STONE : MAT.BRICK,
        wall: pick(r, wall),
        trim: kind === 'lime' ? TRIM.granite : r() < 0.7 ? TRIM.stone : TRIM.cream,
        win: r() < 0.6 ? WIN.PUNCHED : WIN.PAIRED,
        floor: 3.05 + r() * 0.4,
        base: h > 25 && r() < 0.35 ? 4.4 : 0,
        corn: r() < 0.86 ? 0.5 : 0,
        cornH: 0.7 + Math.min(0.6, h / 80),
        flags:
          (r() < 0.62 ? F.SHOP : 0) |
          (h > 25 && r() < 0.35 ? F.BASE : 0) |
          (brick && h < 38 && r() < 0.66 ? F.ESCAPE : 0) |
          (r() < 0.7 ? F.AC : 0) |
          (r() < 0.45 ? F.AWNING : 0) |
          (r() < 0.35 ? F.SIGNS : 0),
      });
    } else {
      const kind = weighted(r, [
        ['red', 35],
        ['brown', 20],
        ['pastel', 20],
        ['concrete', 15],
        ['buff', 10],
      ]);
      Object.assign(L, {
        mat: kind === 'pastel' || kind === 'concrete' ? MAT.STUCCO : MAT.BRICK,
        wall: pick(r, { red: SW.redBrick, brown: SW.brownBrick, pastel: SW.pastel, concrete: SW.concrete, buff: SW.buffBrick }[kind]),
        trim: TRIM.stone,
        win: WIN.PUNCHED,
        floor: 3.2,
        corn: r() < 0.6 ? 0.35 : 0,
        cornH: 0.6,
        flags: (r() < 0.72 ? F.SHOP : 0) | (r() < 0.5 ? F.AWNING : 0) | (r() < 0.5 ? F.SIGNS : 0),
      });
    }
  } else if (st === 1) {
    if (h >= 40) {
      const kind = weighted(r, [
        ['white', 40],
        ['office', 35],
        ['dark', 25],
      ]);
      if (kind === 'white')
        Object.assign(L, {
          mat: MAT.BRICK,
          wall: pick(r, SW.whiteBrick),
          trim: TRIM.concrete,
          win: WIN.SQUARE,
          floor: 2.8,
          flags: F.SHOP | F.AC | (r() < 0.4 ? F.SIGNS : 0),
        });
      else if (kind === 'office')
        Object.assign(L, {
          mat: MAT.STUCCO,
          wall: pick(r, SW.concrete),
          trim: pick(r, [TRIM.metal, TRIM.dark]),
          win: WIN.FINS,
          floor: 3.7,
          base: 7.5,
          flags: F.SHOP | F.BASE,
        });
      else
        Object.assign(L, {
          mat: MAT.GLASS,
          wall: pick(r, SW.darkGlass),
          trim: pick(r, [TRIM.bronze, TRIM.dark, TRIM.metal]),
          win: WIN.RIBBON,
          floor: 3.7,
          base: 7.5,
          flags: F.SHOP | F.BASE,
        });
    } else {
      const kind = weighted(r, [
        ['concrete', 35],
        ['brick', 30],
        ['white', 25],
        ['buff', 10],
      ]);
      Object.assign(L, {
        mat: kind === 'concrete' ? MAT.STUCCO : MAT.BRICK,
        wall: pick(r, { concrete: SW.concrete, brick: SW.redBrick, white: SW.whiteBrick, buff: SW.buffBrick }[kind]),
        trim: TRIM.white,
        win: r() < 0.5 ? WIN.SQUARE : WIN.RIBBON,
        floor: 3.0,
        flags: (r() < 0.6 ? F.SHOP : 0) | (r() < 0.5 ? F.AC : 0) | (r() < 0.4 ? F.SIGNS : 0) | (r() < 0.3 ? F.AWNING : 0),
      });
    }
  } else if (st === 2) {
    Object.assign(L, {
      mat: MAT.GLASS,
      wall: pick(r, SW.glass),
      trim: pick(r, [TRIM.metal, TRIM.dark, TRIM.metal, TRIM.white]),
      win: WIN.CURTAIN,
      floor: 3.8 + r() * 0.5,
      base: 8,
      flags: F.SHOP,
    });
  } else if (st === 3) {
    const kind = weighted(r, [
      ['concrete', 35],
      ['buff', 18],
      ['red', 20],
      ['pastel', 12],
      ['glass', 15],
    ]);
    if (kind === 'glass') Object.assign(L, { mat: MAT.GLASS, wall: pick(r, SW.glass), trim: TRIM.metal, win: WIN.CURTAIN, floor: 3.6, flags: F.SHOP });
    else
      Object.assign(L, {
        mat: kind === 'buff' || kind === 'red' ? MAT.BRICK : MAT.STUCCO,
        wall: pick(r, { concrete: SW.concrete, buff: SW.buffBrick, red: SW.redBrick, pastel: SW.pastel }[kind]),
        trim: TRIM.white,
        win: r() < 0.6 ? WIN.SQUARE : WIN.RIBBON,
        floor: 3.1,
        flags: (r() < 0.7 ? F.SHOP : 0) | (r() < 0.45 ? F.AWNING : 0) | (r() < 0.5 ? F.SIGNS : 0),
      });
  } else if (st === 4) Object.assign(L, { mat: MAT.GLASS, wall: pick(r, SW.metal), trim: TRIM.metal, win: WIN.FINS, floor: 3.6 });
  else if (st === 5)
    Object.assign(L, { mat: MAT.STONE, wall: pick(r, SW.limestone), trim: TRIM.granite, win: WIN.FINS, floor: 3.6, corn: 0, flags: F.SHOP | F.BASE, base: 12 });
  else if (st === 6)
    Object.assign(L, { mat: MAT.WOOD, wall: '#8a5b3c', trim: '#3a2a22' }); // cedar water tank
  else Object.assign(L, { mat: MAT.STUCCO, wall: pick(r, ['#a9a49b', '#b45f45', '#9c9a93', '#c9c3b6']), trim: TRIM.dark }); // bulkheads and plant
  // what the lot data says (tools/lots.py) settles what the dice above only guessed: storefronts only where the
  // real ones are, fire escapes on the walk-ups, tenements and lofts built before the war, window units in the older
  // flats, loft windows on the loft buildings, and the window grid at the building's real floor height
  if (p.spans) {
    let shop = false;
    for (let j = 0; j < p.spans.length; j += 6) if (STORE(p.spans[j + 1])) shop = true;
    L.flags &= ~(F.SHOP | F.ESCAPE | F.AC | F.AWNING | F.SIGNS);
    if (shop) L.flags |= F.SHOP;
    if (p.feat & D.ESCAPE) L.flags |= F.ESCAPE;
    if (p.feat & D.AC) L.flags |= F.AC;
    if (p.feat & D.LOFT && L.mat !== MAT.GLASS && L.win !== WIN.CURTAIN) {
      L.win = WIN.LOFT;
      if (!(L.flags & F.ESCAPE) && p.year && p.year < 1915) L.flags |= F.ARCH;
    }
    if (p.floorH > 0) L.floor = p.floorH;
  }
  // the setback tiers of a tower (and anything that does not stand on the ground) carry no shopfronts
  if (p.y0 > 0.5) {
    L.flags &= ~(F.SHOP | F.AWNING | F.SIGNS | F.BASE);
    L.base = 0;
  }
  if (z === 'times' && L.flags & F.SHOP) L.flags |= F.SIGNS;
  // tiny prisms and curvy outlines keep plain tops (cornices cost triangles, and a 3 m box does not need one)
  if (p.n > 20 || p.y1 - p.y0 < 4 || p.maxx - p.minx < 4 || p.maxz - p.minz < 4) L.corn = 0;
  if (L.corn > 0) L.flags |= F.CORN;
  L.wallRGB = srgb(L.wall);
  L.trimRGB = srgb(L.trim);
  return (p._look = L);
}
