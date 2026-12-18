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
const VERSION = '46a76248';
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
  './assets/fonts/AlfaSlabOne-Regular.woff2': 'da9a110f0366',
  './assets/fonts/Bangers-Regular.woff2': '2a47ce178cd6',
  './assets/fonts/CaveatBrush-Regular.woff2': '5fa1eba11715',
  './assets/fonts/Cinzel-Bold.woff2': '542f8d648b92',
  './assets/fonts/ComicNeue-Bold.woff2': '5013bb58895b',
  './assets/fonts/Jupiteroid-Bold.woff2': '5c8650cd5f97',
  './assets/fonts/Jupiteroid-Regular.woff2': '226c12e66cd6',
  './assets/fonts/PermanentMarker-Regular.woff2': 'f5617a0f0876',
  './assets/fonts/PoiretOne-Regular.woff2': '3b403d272f88',
  './assets/icons/apple-touch-icon.png': '601849282f4d',
  './assets/icons/crew/ari.webp': '4194277a9ab0',
  './assets/icons/crew/imani.webp': '0defe20ded4a',
  './assets/icons/crew/june.webp': '666d94a3bb2a',
  './assets/icons/crew/kenji.webp': 'be94e635cfe1',
  './assets/icons/crew/nico.webp': '8176536f8631',
  './assets/icons/crew/rosa.webp': '387636aa983e',
  './assets/icons/crew/sol.webp': '3532a82bf97c',
  './assets/icons/crew/tobi.webp': 'f54373b9aaf0',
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
  './assets/models/crew/ari.glb': 'edaa141b9f86',
  './assets/models/crew/imani.glb': 'e8691e5f243a',
  './assets/models/crew/june.glb': 'a848e366b2ea',
  './assets/models/crew/kenji.glb': '88046ba3b0b7',
  './assets/models/crew/nico.glb': 'b0b8b9756bac',
  './assets/models/crew/rosa.glb': '246e45c711d3',
  './assets/models/crew/sol.glb': '6eb9bdcafe2c',
  './assets/models/crew/tobi.glb': 'a76527463bdd',
  './assets/models/drone.glb': '28d1e2e2df20',
  './assets/models/hero.glb': '67b21d164974',
  './css/style.css': '8a7e3dc94491',
  './index.html': 'c18f00ca8f02',
  './manifest.webmanifest': '3ec6270f1cfa',
  './src/audio/audio.js': '42defbf86811',
  './src/core/haptics.js': 'a6201235a933',
  './src/core/toon.js': '09c798cef15c',
  './src/core/util.js': '44257295646a',
  './src/game/broadway.js': '3e7ee701f856',
  './src/game/calls.js': '27096db9d110',
  './src/game/chapters.js': '0e4c9298df63',
  './src/game/disguise.js': '323abdc775d7',
  './src/game/entities.js': '648333bde0c8',
  './src/game/game.js': '70b6d8e573df',
  './src/game/gear.js': 'f45c532f8af5',
  './src/game/landmarks.js': '1a0f563fd028',
  './src/game/mods.js': '159beb20073a',
  './src/game/openworld.js': 'ab7b70b9bb56',
  './src/game/perks.js': '272649ab75be',
  './src/game/plates.js': '17d4668d20ff',
  './src/game/portfolio.js': '19ee8eebf17c',
  './src/game/rival.js': 'ab3d494de8b2',
  './src/game/run.js': '7415c6fa3a08',
  './src/game/save.js': '64fc25e16f1b',
  './src/main.js': 'a0eebf4acc8e',
  './src/player/avatar.js': '273ba067d8bb',
  './src/player/camera.js': 'baf3949041c7',
  './src/player/crew.js': '214ad870fdbd',
  './src/player/crewlook.js': '498601201ef0',
  './src/player/input.js': '36a871b1dd2b',
  './src/player/mediumpass.js': '23fa9eda3d31',
  './src/player/motionfx.js': '0ad62ac52c05',
  './src/player/move_ground.js': '1ee53a2c87d6',
  './src/player/move_reach.js': '29631780f7e5',
  './src/player/move_swing.js': '15ecbc35be25',
  './src/player/move_tricks.js': 'ad99be41c39c',
  './src/player/move_wall.js': '03ff88b6e404',
  './src/player/physics.js': '975395ac4f5a',
  './src/player/player.js': '9cf194d7ed3e',
  './src/ui/hud.js': '7b0657460bd2',
  './src/ui/icons.js': '0c7151e35abd',
  './src/ui/letters.js': '42df367b85c9',
  './src/ui/map.js': '51ce8c7474a9',
  './src/ui/menus.js': 'cce75abd2671',
  './src/ui/notice.js': 'e7969c94d3c4',
  './src/ui/stats.js': 'a409c799269f',
  './src/version.js': 'ab68eb1856da',
  './src/world/boats.js': 'b4b4bd6f67df',
  './src/world/buildinglook.js': '9707120455ff',
  './src/world/citydata.js': '071daa6d4b5b',
  './src/world/cityrender.js': '3631fe39841f',
  './src/world/crowd.js': '6ae1cf71a06a',
  './src/world/ground.js': 'cbefac8dbd42',
  './src/world/inklines.js': 'be08591ce683',
  './src/world/media.js': '45656a95fedd',
  './src/world/shadows.js': '157e5ce88976',
  './src/world/signs.js': '7bc7f0ba45fe',
  './src/world/sky.js': 'fc0d269a4eed',
  './src/world/streetlife.js': 'fe268c9c8828',
  './src/world/streetprops.js': '0e07527dffc6',
  './src/world/streets.js': 'ccfde9d47b30',
  './src/world/ticker.js': '9f577893171c',
  './src/world/traffic.js': '6ac1442ca288',
  './src/world/wallart.js': '38c9ffa32371',
  './src/world/world.js': '25f730d115c0',
  './vendor/meshopt/meshopt_decoder.module.js': '13ca8c58d3bb',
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
