// Skyhook NYC service worker: offline play after the first visit, and updates that never break it.
//
// Every build is one consistent set of files in its own cache.  A new build installs in the
// background: files whose content hash has not changed are copied over from the old cache, the rest
// are downloaded and checked against their hash.  If anything fails the install fails and the old
// build keeps running (and keeps working offline); the browser tries again on the next update check.
// The installed build then waits until the page asks it to take over: on the loading card, or when
// the player taps "update ready" in the hub, never in the middle of a shift.
//
// Run `python3 tools/gen_sw.py` after changing files so the precache list and version stamp stay
// current (the deploy workflow does this).
const VERSION = '81c0b153';
const PRECACHE = {
  './assets/audio/music/action1.mp3': 'c307f7de85d0',
  './assets/audio/music/action2.mp3': '9fbbfd4e1870',
  './assets/audio/music/boss.mp3': 'bc96e1af01f0',
  './assets/audio/music/menu.mp3': '264212e90c70',
  './assets/audio/sfx/attach.mp3': 'ca35b3b0538e',
  './assets/audio/sfx/back.mp3': '0e682d4fa059',
  './assets/audio/sfx/beep.mp3': 'c811dc59b48d',
  './assets/audio/sfx/bigboom.mp3': '15acc4628ff4',
  './assets/audio/sfx/call.mp3': '0335e1a6293b',
  './assets/audio/sfx/click.mp3': 'dc6c044017ee',
  './assets/audio/sfx/coin.mp3': '551ded97fa70',
  './assets/audio/sfx/dash.mp3': '2da36b078fb1',
  './assets/audio/sfx/deny.mp3': 'ee0e15056e29',
  './assets/audio/sfx/dive.mp3': '0917657ed299',
  './assets/audio/sfx/equip.mp3': '10140d011b57',
  './assets/audio/sfx/explode.mp3': '81ce96070744',
  './assets/audio/sfx/fail.mp3': '3efa6851c69a',
  './assets/audio/sfx/heal.mp3': 'f0289da80bce',
  './assets/audio/sfx/hurt.mp3': 'e848901f9d45',
  './assets/audio/sfx/impact.mp3': 'a5dd8f6d3a07',
  './assets/audio/sfx/jump.mp3': '013e8e40bd7b',
  './assets/audio/sfx/land.mp3': 'd88349b5bb44',
  './assets/audio/sfx/landmark.mp3': 'c46e4a10fe07',
  './assets/audio/sfx/levelup.mp3': '80e028497ab2',
  './assets/audio/sfx/mod.mp3': 'd247583feb69',
  './assets/audio/sfx/perfect.mp3': '5b0f75503607',
  './assets/audio/sfx/release.mp3': 'e2cad8a1765f',
  './assets/audio/sfx/ring.mp3': '2670657b6013',
  './assets/audio/sfx/shot.mp3': 'bd800611471f',
  './assets/audio/sfx/signal.mp3': 'ec5a0a9fb639',
  './assets/audio/sfx/slam.mp3': '8a83c7c3c4b8',
  './assets/audio/sfx/splash.mp3': '48c50a7a7e6f',
  './assets/audio/sfx/start.mp3': 'a00fb0d93c6b',
  './assets/audio/sfx/strike.mp3': 'bc995c26125c',
  './assets/audio/sfx/success.mp3': '2a134d1c583b',
  './assets/audio/sfx/tab.mp3': 'f9295d850d36',
  './assets/audio/sfx/tierUp.mp3': 'fcacfe781a94',
  './assets/audio/sfx/twang.mp3': '9fa0b666c6fe',
  './assets/audio/sfx/upgrade.mp3': '387142054cdd',
  './assets/audio/sfx/zap.mp3': '99e21ebc1a95',
  './assets/audio/sfx/zip.mp3': '72a49041cc76',
  './assets/data/city.bin': '1b18d0e288dc',
  './assets/data/places.json': '9778e138ad7d',
  './assets/data/streets.json': '0d120e7c3369',
  './assets/data/world.json': 'e14743ed1464',
  './assets/fonts/Jupiteroid-Bold.woff2': '5c8650cd5f97',
  './assets/fonts/Jupiteroid-Regular.woff2': '226c12e66cd6',
  './assets/fonts/OperationNapalm-Regular.woff2': '3358a2529c0a',
  './assets/fonts/Zerove-Regular.woff2': 'f73b868743f5',
  './assets/icons/apple-touch-icon.png': '601849282f4d',
  './assets/icons/icon-192.png': 'a6b8986a82e0',
  './assets/icons/icon-512.png': 'e386036b46d6',
  './assets/icons/icon-maskable-512.png': '483e64b94ee6',
  './assets/icons/icon.svg': '83f167d9d603',
  './assets/models/boss.glb': 'acdf9db0b8b8',
  './assets/models/car-delivery.glb': 'e86b475a2c8a',
  './assets/models/car-police.glb': '335faef9bd0d',
  './assets/models/car-sedan.glb': 'b3138c5b1c06',
  './assets/models/car-suv.glb': '0bfa10d71c29',
  './assets/models/car-taxi.glb': '3c2b5e385729',
  './assets/models/car-truck.glb': '665160bf4d1e',
  './assets/models/car-van.glb': '1f5ff4795983',
  './assets/models/drone.glb': '28d1e2e2df20',
  './assets/models/hero.glb': 'ffbaaebfbd28',
  './assets/models/suits/index.json': '5f36b2ea2906',
  './css/style.css': 'fa543e00cfed',
  './index.html': 'd0d6ea4b2ee1',
  './manifest.webmanifest': '3ec6270f1cfa',
  './src/audio/audio.js': '42defbf86811',
  './src/core/haptics.js': 'a6201235a933',
  './src/core/toon.js': '15f94190996d',
  './src/core/util.js': 'f8bca75b59d2',
  './src/game/calls.js': '2e7c94524c36',
  './src/game/chapters.js': '0302becda473',
  './src/game/entities.js': 'eebea342c96a',
  './src/game/game.js': 'f9c6cce53197',
  './src/game/gear.js': '752dbc90216e',
  './src/game/inks.js': 'a1dfc1e0175a',
  './src/game/landmarks.js': '0d434d3302b8',
  './src/game/mods.js': 'fb0cb394b7b3',
  './src/game/openworld.js': '0c2a6c92546b',
  './src/game/run.js': 'ecbeed3221d4',
  './src/game/save.js': '297051b83ef3',
  './src/main.js': '47bf77d407fe',
  './src/player/avatar.js': '024970dbbcf8',
  './src/player/camera.js': '09c9cb20f3a1',
  './src/player/input.js': '7fd758f50e3d',
  './src/player/motionfx.js': '92876c2ff1a5',
  './src/player/outfit.js': '29f57036dddd',
  './src/player/player.js': '53b9173ac520',
  './src/ui/hud.js': 'd0ce0d3d715e',
  './src/ui/icons.js': 'e77732a5c6b8',
  './src/ui/map.js': '8141761bc5a9',
  './src/ui/menus.js': '575db4aef7e6',
  './src/ui/notice.js': 'e7969c94d3c4',
  './src/version.js': 'e9e58fa79f98',
  './src/world/boats.js': 'b4b4bd6f67df',
  './src/world/bridges.js': '391311cb2d29',
  './src/world/buildinglook.js': '9b281abd3a34',
  './src/world/citydata.js': '13d8d24c8519',
  './src/world/cityrender.js': 'a788e463381e',
  './src/world/crowd.js': '092877da6744',
  './src/world/ground.js': 'f114a0035913',
  './src/world/inklines.js': '840960fd41e6',
  './src/world/monuments.js': 'd8be043d4e89',
  './src/world/parked.js': '906f8caa2e2c',
  './src/world/sky.js': '3b271a8ecefd',
  './src/world/streetlife.js': '832402777ac8',
  './src/world/streetprops.js': '0e07527dffc6',
  './src/world/streets.js': 'ccfde9d47b30',
  './src/world/traffic.js': 'fad8e7ebb10d',
  './src/world/world.js': 'de18f61e0ba5',
  './vendor/three/addons/loaders/GLTFLoader.js': '72125f26c5de',
  './vendor/three/addons/utils/BufferGeometryUtils.js': '1fbbb6214482',
  './vendor/three/addons/utils/SkeletonUtils.js': '24ebe3b49ae2',
  './vendor/three/three.module.min.js': '512c8b83df15',
};
// caches are per origin, and a GitHub Pages origin is shared by every project on it: scope the names
const PREFIX = 'skyhook:' + new URL(self.registration.scope).pathname + ':';
const CACHE = PREFIX + VERSION;
const MANIFEST = './__manifest.json';

const abs = (u) => new URL(u, self.registration.scope).href;
async function sha12(res) {
  const buf = await res.clone().arrayBuffer();
  const h = await crypto.subtle.digest('SHA-1', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
}

/** Download one file and make sure it is the file this build expects (an HTTP cache may hold an older copy). */
async function download(url, hash) {
  for (const mode of ['default', 'reload', 'reload']) {
    try {
      const res = await fetch(new Request(url, { cache: mode, credentials: 'same-origin' }));
      if (res.ok && res.status === 200 && (!crypto.subtle || (await sha12(res)) === hash)) return res;
    } catch (e) { /* try again */ }
  }
  throw new Error('precache failed: ' + url);
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // what the builds already on this device hold, by content hash
    const have = new Map();
    for (const key of await caches.keys()) {
      if (!key.startsWith(PREFIX) || key === CACHE) continue;
      const old = await caches.open(key), m = await old.match(abs(MANIFEST));
      if (!m) continue;
      const list = await m.json().catch(() => ({}));
      for (const [u, h] of Object.entries(list)) if (!have.has(u + h)) have.set(u + h, old);
    }
    const urls = Object.keys(PRECACHE);
    let i = 0;
    const worker = async () => {
      while (i < urls.length) {
        const u = urls[i++], h = PRECACHE[u], url = abs(u);
        const old = have.get(u + h), hit = old && (await old.match(url));
        await cache.put(url, hit || (await download(url, h)));
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    await cache.put(abs(MANIFEST), new Response(JSON.stringify(PRECACHE), { headers: { 'content-type': 'application/json' } }));
    // the very first install has nothing to wait for
    if (!self.registration.active) self.skipWaiting();
  })().catch(async (err) => { await caches.delete(CACHE); throw err; }));
});

self.addEventListener('activate', (e) => {
  // older builds of this scope, and the caches of the first service worker (named 'skyhook-<build>')
  const stale = (k) => (k.startsWith(PREFIX) && k !== CACHE) || /^skyhook-[0-9a-f]{8}$/.test(k);
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter(stale).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => {
  if (e.data === 'version' && e.source) e.source.postMessage({ version: VERSION });
  if (e.data === 'activate') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // this build's own copy first (a consistent set of files), the network for anything it does not hold
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match(abs('./index.html')) : null);
    if (hit) return hit;
    return fetch(req);
  })());
});
