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
const VERSION = '9e4218f6';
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
  './assets/data/city.bin': '1b4799b39e81',
  './assets/data/ground.bin': '103c3ed52a3d',
  './assets/data/places.json': '9778e138ad7d',
  './assets/data/shops.json': '74800c8afc6e',
  './assets/data/street.bin': 'ff62deba39cb',
  './assets/data/streets.json': '0d120e7c3369',
  './assets/data/world.json': '44b3b0423e9d',
  './assets/fonts/AlfaSlabOne-Regular.woff2': 'da9a110f0366',
  './assets/fonts/Archivo-Variable.woff2': 'ea1aa37b49d7',
  './assets/fonts/Bangers-Regular.woff2': '2a47ce178cd6',
  './assets/fonts/CaveatBrush-Regular.woff2': '5fa1eba11715',
  './assets/fonts/Cinzel-Bold.woff2': '542f8d648b92',
  './assets/fonts/ComicNeue-Bold.woff2': '5013bb58895b',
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
  './assets/models/arch.glb': 'e347475c5b99',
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
  './assets/models/landmarks.glb': '5be22826214e',
  './assets/models/people.glb': '128b28be33db',
  './assets/models/props.glb': 'c78ee9328227',
  './assets/models/roof.glb': 'ad634c6459fe',
  './assets/models/street.glb': 'f674f1c305bb',
  './assets/models/trees.glb': '3cdb29c5adea',
  './assets/models/vehicles.glb': '2bec7806a85d',
  './css/style.css': '87b0fb9611e8',
  './index.html': '65ec6006a07a',
  './manifest.webmanifest': '1af7f2ef2ac2',
  './src/audio/audio.js': '39c825c5938c',
  './src/core/haptics.js': '9bdccc8ce1fd',
  './src/core/toon.js': '7cf6cba97760',
  './src/core/util.js': '2e42b3ef4e85',
  './src/core/viewport.js': '93559d95ef81',
  './src/game/bench.js': 'bf2e155a501b',
  './src/game/broadway.js': 'acd3fc206410',
  './src/game/calls.js': 'edf09f373ae8',
  './src/game/campaign.js': 'c21682fef9f4',
  './src/game/chapters.js': '000d23b133a7',
  './src/game/courses.js': '1065dd85b256',
  './src/game/customers.js': 'f8c905431e8d',
  './src/game/disguise.js': '702a07c3cfa6',
  './src/game/dispatch.js': '839f5e721b4e',
  './src/game/entities.js': '1a634ba8fd47',
  './src/game/game.js': '6a4cf2dd7d41',
  './src/game/gear.js': '05791906de81',
  './src/game/keepsakes.js': '58d68ffaf37f',
  './src/game/knock.js': '0254408e9d49',
  './src/game/landmarks.js': 'd355bb8747b8',
  './src/game/mods.js': '572dd4b36d3e',
  './src/game/openworld.js': '7439d9aa8735',
  './src/game/packages.js': 'c0fa7a67b519',
  './src/game/plates.js': '1f3d528b514c',
  './src/game/portfolio.js': '69d6326775bc',
  './src/game/recruits.js': 'e4ffbb7e0e52',
  './src/game/rival.js': '6aa8b43ab88b',
  './src/game/run.js': 'ffda35e97925',
  './src/game/save.js': 'b6611b36d66e',
  './src/game/showdown.js': '93dceb299d9f',
  './src/main.js': '9ea8227ef172',
  './src/player/avatar.js': '645e727891af',
  './src/player/camera.js': '23dcb8a272fc',
  './src/player/crew.js': 'cf71ec0653af',
  './src/player/crewlook.js': '44920d2c1c4f',
  './src/player/cues.js': '8072385f10be',
  './src/player/input.js': '87a768f5ffe0',
  './src/player/mediumpass.js': '1594d21cc88f',
  './src/player/motion.js': '8701f6a05f20',
  './src/player/motionfx.js': '378b2dce47cd',
  './src/player/move_ground.js': '988f0de1846a',
  './src/player/move_reach.js': 'cfd3c4b5e15a',
  './src/player/move_surface.js': 'de550090d267',
  './src/player/move_swing.js': '2a3e01a37b3c',
  './src/player/move_tricks.js': '7dae92e53774',
  './src/player/move_wall.js': '1d0be1fd7f3d',
  './src/player/physics.js': '79193329575c',
  './src/player/player.js': 'bb60d1b0de1d',
  './src/ui/album.js': '3adab2a58ad1',
  './src/ui/bits.js': '61428ad0270d',
  './src/ui/courier.js': '8a464325600b',
  './src/ui/dispatchhud.js': '44304a5e0066',
  './src/ui/hud.js': 'bc090b1102d1',
  './src/ui/icons.js': '0eccccb9c5f4',
  './src/ui/letters.js': '8aae2a8cd24b',
  './src/ui/map.js': 'e185a5da1ee5',
  './src/ui/menus.js': '8404423a1589',
  './src/ui/notice.js': '9f1ff2d53307',
  './src/ui/playtest.js': '7f10843cb746',
  './src/ui/report.js': 'be0834c581ef',
  './src/ui/settings.js': 'c4873032a66c',
  './src/ui/sharecard.js': 'e908ed8f0288',
  './src/ui/stats.js': 'cddae2c57b41',
  './src/version.js': '99dee3c31155',
  './src/world/archparts.js': 'b721fcf17225',
  './src/world/billboards.js': 'd32a926eb726',
  './src/world/boats.js': '1f4a9c2004ab',
  './src/world/buildinglook.js': '92fde2787203',
  './src/world/citydata.js': 'a04f40c1edca',
  './src/world/cityfx.js': '52785b2c2a89',
  './src/world/cityrender.js': '9b5247fc94f9',
  './src/world/crowd.js': 'db0456763eee',
  './src/world/fixtures.js': '2adee038adb7',
  './src/world/furniture.js': '5928a9d56f35',
  './src/world/ground.js': '595cd7b03e33',
  './src/world/groundplan.js': '6de1bce7c248',
  './src/world/inklines.js': '3034d220bae6',
  './src/world/landuse.js': '2e3bfc2dee68',
  './src/world/media.js': '399a9b5719ed',
  './src/world/roofs.js': '6c6681c7be84',
  './src/world/roofspace.js': '467d08c271b7',
  './src/world/shadows.js': '7e94df6275ff',
  './src/world/signs.js': '5bfa83133336',
  './src/world/sky.js': '2bd727948b53',
  './src/world/streetdata.js': '9f2badf4fdd4',
  './src/world/streetlife.js': 'd11391e3bb73',
  './src/world/streets.js': '60e90e1b6554',
  './src/world/surfaces.js': 'b98d47b04222',
  './src/world/ticker.js': '4f08798db7ac',
  './src/world/traffic.js': 'c6d53043cf84',
  './src/world/trees.js': '4161408f92a6',
  './src/world/wallart.js': '7d293b0c380c',
  './src/world/world.js': 'fddb40ac6f14',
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
