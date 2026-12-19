// The ground plan: what tools/build_ground.py surveyed and laid out between the buildings (ground.bin).
// landuse.js draws the shapes, ground.js plants the trees and furniture.js builds the fixtures.

// must match KINDS, PROPS and RUNS in tools/build_ground.py
export const KINDS = [
  'yard', 'courtyard', 'lawn', 'wood', 'garden', 'rock', 'cemetery', 'rec', 'vacant', 'parking', 'plaza', 'dogrun',
  'playground', 'ballfield', 'field', 'track', 'court', 'handball', 'tennis', 'rink', 'pool', 'wetland', 'beach', 'water',
  'pier', 'boardwalk', 'island', 'median', 'paint', 'rail', 'path', 'steps',
]; // prettier-ignore
export const PROPS = [
  'bench', 'lamp', 'bin', 'table', 'planter', 'bollard', 'climber', 'swings', 'spray', 'hoop', 'net', 'wall', 'mooring',
  'pierlamp', 'pole', 'booth', 'fountain', 'boulder', 'stone', 'cooling', 'shrub', 'drinker',
]; // prettier-ignore
export const RUNS = ['chainlink', 'lowfence', 'railing', 'hoarding', 'rail', 'hedge'];
export const K = Object.fromEntries(KINDS.map((k, i) => [k, i]));

/** Parses ground.bin into tiles of shapes (rings in world metres), trees, furniture and fence runs. */
export function parseGround(buffer) {
  const dv = new DataView(buffer);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'GRN1') throw new Error('bad ground.bin');
  const tile = dv.getFloat32(4, true),
    Q = 1 / dv.getFloat32(8, true),
    n = dv.getUint32(12, true),
    base = 16 + n * 12;
  const tiles = [];
  let p = 0;
  // zigzag LEB128: the steps between ring vertices and between trees
  const vi = () => {
    let v = 0,
      sh = 0,
      b;
    do {
      b = dv.getUint8(p++);
      v |= (b & 0x7f) << sh;
      sh += 7;
    } while (b & 0x80);
    return (v >>> 1) ^ -(v & 1);
  };
  for (let i = 0; i < n; i++) {
    const o = 16 + i * 12,
      tx = dv.getInt16(o, true),
      tz = dv.getInt16(o + 2, true);
    p = base + dv.getUint32(o + 4, true);
    const ox = tx * tile,
      oz = tz * tile;
    const ns = dv.getUint16(p, true),
      nt = dv.getUint16(p + 2, true),
      np = dv.getUint16(p + 4, true),
      nr = dv.getUint16(p + 6, true);
    p += 8;
    const shapes = [];
    for (let s = 0; s < ns; s++) {
      const kind = dv.getUint8(p),
        sub = dv.getUint8(p + 1),
        sub2 = dv.getUint8(p + 2),
        nrings = dv.getUint16(p + 3, true);
      const box = [
        ox + dv.getInt16(p + 5, true) * Q,
        oz + dv.getInt16(p + 7, true) * Q,
        (dv.getUint16(p + 9, true) / 65536) * Math.PI * 2,
        dv.getUint16(p + 11, true) * Q,
        dv.getUint16(p + 13, true) * Q,
      ];
      p += 15;
      const rings = [];
      for (let r = 0; r < nrings; r++) {
        const m = dv.getUint16(p, true);
        p += 2;
        const ring = new Float32Array(m * 2);
        let qx = 0,
          qz = 0;
        for (let j = 0; j < m; j++) {
          qx += vi();
          qz += vi();
          ring[j * 2] = ox + qx * Q;
          ring[j * 2 + 1] = oz + qz * Q;
        }
        rings.push(ring);
      }
      shapes.push({ kind, sub, sub2, box, rings });
    }
    const trees = new Float32Array(nt * 5);
    let qx = 0,
      qz = 0;
    for (let t = 0; t < nt; t++) {
      qx += vi();
      qz += vi();
      trees[t * 5] = ox + qx * Q;
      trees[t * 5 + 1] = oz + qz * Q;
      trees[t * 5 + 2] = dv.getUint8(p);
      trees[t * 5 + 3] = dv.getUint8(p + 1) / 20;
      trees[t * 5 + 4] = dv.getUint8(p + 2) / 8;
      p += 3;
    }
    const props = new Float32Array(np * 6);
    for (let t = 0; t < np; t++) {
      props[t * 6] = dv.getUint8(p);
      props[t * 6 + 1] = ox + dv.getInt16(p + 1, true) * Q;
      props[t * 6 + 2] = oz + dv.getInt16(p + 3, true) * Q;
      props[t * 6 + 3] = (dv.getUint8(p + 5) / 256) * Math.PI * 2;
      props[t * 6 + 4] = dv.getUint8(p + 6);
      props[t * 6 + 5] = dv.getUint8(p + 7);
      p += 8;
    }
    const runs = new Float32Array(nr * 5);
    for (let t = 0; t < nr; t++) {
      runs[t * 5] = dv.getUint8(p);
      runs[t * 5 + 1] = ox + dv.getInt16(p + 1, true) * Q;
      runs[t * 5 + 2] = oz + dv.getInt16(p + 3, true) * Q;
      runs[t * 5 + 3] = ox + dv.getInt16(p + 5, true) * Q;
      runs[t * 5 + 4] = oz + dv.getInt16(p + 7, true) * Q;
      p += 9;
    }
    tiles.push({ tx, tz, x0: ox, z0: oz, shapes, trees, props, runs });
  }
  return { tile, tiles };
}
