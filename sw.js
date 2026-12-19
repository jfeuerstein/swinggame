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
const VERSION = 'bc4ac7dd';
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
  './assets/data/city.bin': '4022b4613cf8',
  './assets/data/ground.bin': '103c3ed52a3d',
  './assets/data/places.json': '9778e138ad7d',
  './assets/data/shops.json': '74800c8afc6e',
  './assets/data/street.bin': 'ff62deba39cb',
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
  './assets/models/arch.glb': '044f09a92178',
  './assets/models/boss.glb': 'acdf9db0b8b8',
  './assets/models/crew/ari.glb': 'edaa141b9f86',
  './assets/models/crew/imani.glb': 'e8691e5f243a',
  './assets/models/crew/june.glb': 'a848e366b2ea',
  './assets/models/crew/kenji.glb': '88046ba3b0b7',
  './assets/models/crew/nico.glb': 'b0b8b9756bac',
  './assets/models/crew/rosa.glb': '246e45c711d3',
  './assets/models/crew/sol.glb': '6eb9bdcafe2c',
  './assets/models/crew/tobi.glb': 'a76527463bdd',
  './assets/models/drone.glb': '28d1e2e2df20',
  './assets/models/furniture.glb': '1c42f82f8d1e',
  './assets/models/hero.glb': '67b21d164974',
  './assets/models/people.glb': '128b28be33db',
  './assets/models/props.glb': 'c78ee9328227',
  './assets/models/roof.glb': 'ad634c6459fe',
  './assets/models/street.glb': 'f674f1c305bb',
  './assets/models/trees.glb': '3cdb29c5adea',
  './assets/models/vehicles.glb': '2bec7806a85d',
  './css/style.css': '8a7e3dc94491',
  './index.html': 'c18f00ca8f02',
  './manifest.webmanifest': '3ec6270f1cfa',
  './src/audio/audio.js': 'd321aafc9bda',
  './src/core/haptics.js': '9bdccc8ce1fd',
  './src/core/toon.js': '7cf6cba97760',
  './src/core/util.js': '2e42b3ef4e85',
  './src/game/broadway.js': 'c7dda416ab67',
  './src/game/calls.js': '377ef99148eb',
  './src/game/chapters.js': '5929647f2109',
  './src/game/disguise.js': '702a07c3cfa6',
  './src/game/entities.js': 'd47fd55990a8',
  './src/game/game.js': '34abc88dfc06',
  './src/game/gear.js': 'b72ae3e08170',
  './src/game/landmarks.js': '26f6c3ecc51c',
  './src/game/mods.js': '2f6c015e4f88',
  './src/game/openworld.js': 'b16606a23d33',
  './src/game/perks.js': 'cc57c16584c6',
  './src/game/plates.js': '1f3d528b514c',
  './src/game/portfolio.js': 'd41be0e92ea1',
  './src/game/rival.js': '269e60cd380c',
  './src/game/run.js': '71c562a46af8',
  './src/game/save.js': 'b6f1955dbaec',
  './src/main.js': 'c0d5630a3a70',
  './src/player/avatar.js': '6d666c3b1f30',
  './src/player/camera.js': 'b3778e05207d',
  './src/player/crew.js': '3b5e9ade6822',
  './src/player/crewlook.js': '44920d2c1c4f',
  './src/player/input.js': 'a05be5834522',
  './src/player/mediumpass.js': '23fa9eda3d31',
  './src/player/motionfx.js': '5720e3ce7b0e',
  './src/player/move_ground.js': 'd1c06db772cd',
  './src/player/move_reach.js': 'defaee70f9ac',
  './src/player/move_swing.js': 'b32082d80576',
  './src/player/move_tricks.js': '8c0df302091d',
  './src/player/move_wall.js': 'fcb28f0a40dc',
  './src/player/physics.js': '477d6821bd1f',
  './src/player/player.js': 'c089eb6ad95d',
  './src/ui/hud.js': 'a23ecf6cf118',
  './src/ui/icons.js': '0c7151e35abd',
  './src/ui/letters.js': 'd1ae93896bcb',
  './src/ui/map.js': '52edcfabeb30',
  './src/ui/menus.js': 'be1535bc798d',
  './src/ui/notice.js': '9f1ff2d53307',
  './src/ui/stats.js': '56a71436ee68',
  './src/version.js': '944e50cb5423',
  './src/world/archparts.js': '4e40bc1762a8',
  './src/world/boats.js': '1f4a9c2004ab',
  './src/world/buildinglook.js': '72ce35a5b125',
  './src/world/citydata.js': 'e6ac3dda5ce6',
  './src/world/cityrender.js': '4a85e45949c3',
  './src/world/crowd.js': '2d148d531d5e',
  './src/world/fixtures.js': '2adee038adb7',
  './src/world/furniture.js': '998cf8012bfa',
  './src/world/ground.js': '595cd7b03e33',
  './src/world/groundplan.js': '6de1bce7c248',
  './src/world/inklines.js': '637d438cdf60',
  './src/world/landuse.js': '2e3bfc2dee68',
  './src/world/media.js': '84e1d23a48d6',
  './src/world/roofs.js': '6c6681c7be84',
  './src/world/shadows.js': '7e94df6275ff',
  './src/world/signs.js': '5bfa83133336',
  './src/world/sky.js': '356a1581f8fe',
  './src/world/streetdata.js': '9f2badf4fdd4',
  './src/world/streetlife.js': '5fbedca58a56',
  './src/world/streets.js': '60e90e1b6554',
  './src/world/ticker.js': '97af9176e76f',
  './src/world/traffic.js': 'c6d53043cf84',
  './src/world/trees.js': '4161408f92a6',
  './src/world/wallart.js': '7d293b0c380c',
  './src/world/world.js': 'ccf8428a2e3f',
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
