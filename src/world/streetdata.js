// street.bin (tools/build_street.py): every piece of street furniture the city's inventories list, snapped to its
// kerb and turned to face the road, tile by tile; how busy each 32 m of the island is (the crowds and the traffic
// follow it); and the streets with a bus route.  No three.js here, so the node tests can read it too.

/** street.bin: every fixture as (x, z, kind, yaw, a, b), tile by tile, and the activity grid the crowds read. */
export function parseStreet(buf) {
  const dv = new DataView(buf);
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'STR1') throw new Error('bad street.bin');
  const hl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
  const T = head.tile;
  let p = 8 + hl;
  // count first, then fill flat arrays
  let n = 0;
  const tiles = [];
  for (let t = 0; t < head.tiles; t++) {
    const tx = dv.getInt16(p, true),
      tz = dv.getInt16(p + 2, true),
      c = dv.getUint32(p + 4, true);
    tiles.push({ tx, tz, at: p + 8, start: n, count: c });
    n += c;
    p += 8 + c * 8;
  }
  const x = new Float32Array(n),
    z = new Float32Array(n),
    kind = new Uint8Array(n),
    yaw = new Float32Array(n),
    a = new Uint8Array(n),
    b = new Uint8Array(n);
  const byTile = new Map();
  for (const t of tiles) {
    // records are sorted by kind within a tile: keep where each kind's run starts
    const runs = new Map();
    for (let i = 0; i < t.count; i++) {
      const q = t.at + i * 8,
        j = t.start + i;
      x[j] = t.tx * T + dv.getUint16(q, true) / 100;
      z[j] = t.tz * T + dv.getUint16(q + 2, true) / 100;
      kind[j] = dv.getUint8(q + 4);
      yaw[j] = (dv.getUint8(q + 5) / 256) * Math.PI * 2;
      a[j] = dv.getUint8(q + 6);
      b[j] = dv.getUint8(q + 7);
      const r = runs.get(kind[j]);
      if (r) r[1]++;
      else runs.set(kind[j], [j, 1]);
    }
    byTile.set(tkey(t.tx, t.tz), runs);
  }
  const act = new Map(),
    C = head.cell,
    per = T / C;
  for (let t = 0; t < head.act; t++) {
    const tx = dv.getInt16(p, true),
      tz = dv.getInt16(p + 2, true);
    act.set(tkey(tx, tz), new Uint8Array(buf.slice(p + 4, p + 4 + per * per)));
    p += 4 + per * per;
  }
  const counts = {};
  for (const k of head.kinds) counts[k] = 0;
  for (let i = 0; i < n; i++) counts[head.kinds[kind[i]]]++;
  return {
    kinds: head.kinds,
    tile: T,
    cell: C,
    bus: new Set(head.bus || []),
    n,
    x,
    z,
    kind,
    yaw,
    a,
    b,
    byTile,
    counts,
    /** The fixtures of the given kind ids (a Set) within r metres: a list of indices into the arrays above. */
    near(px, pz, r, ids, out = []) {
      out.length = 0;
      for (let ix = Math.floor((px - r) / T); ix <= Math.floor((px + r) / T); ix++)
        for (let iz = Math.floor((pz - r) / T); iz <= Math.floor((pz + r) / T); iz++) {
          const runs = byTile.get(tkey(ix, iz));
          if (!runs) continue;
          for (const [k, run] of runs) {
            if (!ids.has(k)) continue;
            for (let i = run[0]; i < run[0] + run[1]; i++) if (Math.hypot(x[i] - px, z[i] - pz) < r) out.push(i);
          }
        }
      return out;
    },
    /** How busy the pavement is here, 0 (nothing draws people) to 1 (Times Square, Herald Square, the hubs). */
    activityAt(px, pz) {
      const g = act.get(tkey(Math.floor(px / T), Math.floor(pz / T)));
      if (!g) return 0;
      const i = Math.floor(px / C) - Math.floor(px / T) * per,
        j = Math.floor(pz / C) - Math.floor(pz / T) * per;
      return g[j * per + i] / 255;
    },
  };
}
export function tkey(tx, tz) {
  return (tx + 512) * 1024 + (tz + 512);
}
