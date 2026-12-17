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
const VERSION = '1dea2978';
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
  './assets/models/hero.glb': '3f8af1533e4d',
  './css/style.css': 'f9344991fac8',
  './index.html': 'd0d6ea4b2ee1',
  './manifest.webmanifest': '3ec6270f1cfa',
  './src/audio/audio.js': '42defbf86811',
  './src/core/haptics.js': 'a6201235a933',
  './src/core/toon.js': '2b4078a8e6b6',
  './src/core/util.js': 'f8bca75b59d2',
  './src/game/calls.js': '8cb004fe476b',
  './src/game/chapters.js': '0302becda473',
  './src/game/entities.js': '706868a63880',
  './src/game/game.js': 'd0507ec89e38',
  './src/game/gear.js': '752dbc90216e',
  './src/game/landmarks.js': 'f2896ece82fd',
  './src/game/mods.js': 'fb0cb394b7b3',
  './src/game/openworld.js': '15a6be8bc047',
  './src/game/run.js': '9ed26cfaa064',
  './src/game/save.js': 'a62e05c8dbbf',
  './src/main.js': '47bf77d407fe',
  './src/player/avatar.js': '107c659c8d11',
  './src/player/camera.js': '76a9ebec6e28',
  './src/player/crew.js': '30b8245d37a8',
  './src/player/crewlook.js': 'a4509b56ae32',
  './src/player/input.js': '25298ac811e7',
  './src/player/motionfx.js': 'ecc712c00245',
  './src/player/player.js': '603429061496',
  './src/ui/hud.js': '0319847e2cbd',
  './src/ui/icons.js': 'b93252027d1d',
  './src/ui/map.js': '89e1007bfa13',
  './src/ui/menus.js': '2975c0bbcb23',
  './src/ui/notice.js': 'e7969c94d3c4',
  './src/version.js': '01a56968780b',
  './src/world/boats.js': 'b4b4bd6f67df',
  './src/world/buildinglook.js': '9707120455ff',
  './src/world/citydata.js': '071daa6d4b5b',
  './src/world/cityrender.js': 'e562f36e9a66',
  './src/world/crowd.js': 'f1fede046c80',
  './src/world/ground.js': 'cbefac8dbd42',
  './src/world/inklines.js': 'be08591ce683',
  './src/world/shadows.js': '157e5ce88976',
  './src/world/sky.js': '26235eb3c081',
  './src/world/streetlife.js': '832402777ac8',
  './src/world/streetprops.js': '0e07527dffc6',
  './src/world/streets.js': 'ccfde9d47b30',
  './src/world/traffic.js': '6ac1442ca288',
  './src/world/world.js': 'b22c9f26f58e',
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
