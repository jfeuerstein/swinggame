// Loads the NYC data files and owns all static world objects.
import { CityData } from './citydata.js';
import { CityRenderer } from './cityrender.js';
import { makeZones } from './buildinglook.js';
import { Environment } from './sky.js';
import { Ground } from './ground.js';
import { Streets } from './streets.js';
import { MediaMap, heldFromQuery } from './media.js';
import { signAtlas, wordAtlas } from './signs.js';
import { parseGround } from './groundplan.js';
import { LandUse } from './landuse.js';
import { Furniture } from './furniture.js';
import { NearTrees } from './trees.js';
import { RoofTanks } from './roofs.js';
import { RoofPlant } from './roofspace.js';
import { parseStreet } from './streetdata.js';

async function fetchProgress(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to load ' + url);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body || !total) return res.arrayBuffer();
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(Math.min(1, got / total));
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out.buffer;
}
const tick = () => new Promise((r) => setTimeout(r, 0));

export class World {
  static async load(scene, onProgress = () => {}) {
    const w = new World();
    onProgress(0.02, 'Surveying Manhattan');
    const [buf, worldJson, streetsJson, places, groundBuf, shops, streetBuf] = await Promise.all([
      fetchProgress('assets/data/city.bin', (p) => onProgress(0.02 + p * 0.4, 'Surveying Manhattan')),
      fetch('assets/data/world.json').then((r) => r.json()),
      fetch('assets/data/streets.json').then((r) => r.json()),
      fetch('assets/data/places.json').then((r) => r.json()),
      fetch('assets/data/ground.bin').then((r) => (r.ok ? r.arrayBuffer() : null)),
      fetch('assets/data/shops.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('assets/data/street.bin')
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null),
    ]);
    // the street furniture where the city's inventories put it, and how busy each block is (tools/build_street.py)
    w.street = streetBuf ? parseStreet(streetBuf) : null;
    w.shops = shops;
    w.places = places;
    await tick();
    onProgress(0.45, 'Raising 45,000 buildings');
    await tick();
    w.meta = worldJson;
    w.city = new CityData(buf);
    onProgress(0.6, 'Paving the streets');
    await tick();
    w.streets = new Streets(streetsJson);
    w.env = new Environment(scene);
    onProgress(0.7, 'Planting Central Park');
    await tick();
    // the ground plan: every park, court, plaza, pier and yard, the trees and the furniture
    w.plan = groundBuf ? parseGround(groundBuf) : { tile: 512, tiles: [] };
    // the surveyed cooling towers, which the roofs' other plant keeps clear of (and furniture.js draws)
    w.city.roofPlant = new RoofPlant(w.city, w.plan);
    w.ground = new Ground(worldJson, w.streets, scene, w.env, w.city, w.plan);
    w.landuse = new LandUse(w.plan, w.env, scene, (x, z) => !w.ground.isIsland(x, z));
    onProgress(0.82, 'Lighting the skyline');
    await tick();
    w.named = worldJson.named;
    const o = worldJson.origin;
    const rot = (o.rotDeg * Math.PI) / 180,
      cr = Math.cos(rot),
      sr = Math.sin(rot);
    w.gridRot = rot;
    w.project = (lat, lon) => {
      const e = (lon - o.lon) * o.mLon,
        n = (lat - o.lat) * o.mLat;
      return { x: e * cr - n * sr, z: -(e * sr + n * cr) };
    };
    // which medium each district is printed in, from the real neighbourhood outlines
    w.media = new MediaMap(places.hoods, w.project);
    w.env.useMedia(w.media);
    // the districts the Halcyon network holds: ?held=all or ?held=midtown,fidi for screenshots and tests (none by default)
    const held = typeof location !== 'undefined' ? heldFromQuery(location.search) : [];
    if (held.length) w.media.setHeld(held);
    w.env.uniforms.uSigns.value = signAtlas();
    // the generic words on the storefront signs (tools/lots.py)
    if (shops) {
      const atlas = await wordAtlas(shops.words);
      w.env.uniforms.uWords.value = atlas;
      w.env.uniforms.uWordRows.value = atlas.userData.rows;
    }
    // neighbourhood character for the buildings: cast iron, brownstone rows, limestone cores
    w.zone = makeZones(w.project);
    w.render = new CityRenderer(w.city, scene, w.env, w.zone);
    w.ground.attachFarSkyline(w.render.material);
    w.furniture = await Furniture.load(scene, w.env, w.plan, w.city);
    // the trees near the camera, modelled; the cards hand over to them through a halftone
    w.trees = new NearTrees(scene, w.env, w.ground.treeList, w.ground.treeNear);
    await w.trees.load();
    // the water towers on the roofs near the camera, modelled
    w.tanks = new RoofTanks(scene, w.env, w.render);
    await w.tanks.load();
    w.unproject = (x, z) => {
      const u = x,
        v = -z;
      const e = u * cr + v * sr,
        n = -u * sr + v * cr;
      return { lat: o.lat + n / o.mLat, lon: o.lon + e / o.mLon };
    };
    onProgress(0.9, 'Almost there');
    return w;
  }

  isLand(x, z) {
    return this.ground.isLand(x, z);
  }

  /** The ground plan near the camera: builds what comes into view, frees what is left behind. */
  update(cam, budgetMs) {
    this.ground.update(cam);
    this.landuse.update(cam, budgetMs);
    this.furniture.update(cam, budgetMs);
    this.trees.update(cam);
    this.tanks.update(cam);
  }
  isMainland(x, z) {
    return this.ground.isMainland(x, z);
  }
}
