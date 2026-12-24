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
const VERSION = 'a053b85f';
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
  './assets/fonts/CaveatBrush-Regular.woff2': '5fa1eba11715',
  './assets/fonts/Cinzel-Bold.woff2': '542f8d648b92',
  './assets/fonts/PermanentMarker-Regular.woff2': 'f5617a0f0876',
  './assets/fonts/PoiretOne-Regular.woff2': '3b403d272f88',
  './assets/icons/apple-touch-icon.png': '84c288cb51c8',
  './assets/icons/crew/ari.webp': '4194277a9ab0',
  './assets/icons/crew/imani.webp': '0defe20ded4a',
  './assets/icons/crew/june.webp': '666d94a3bb2a',
  './assets/icons/crew/kenji.webp': 'be94e635cfe1',
  './assets/icons/crew/nico.webp': '8176536f8631',
  './assets/icons/crew/rosa.webp': '387636aa983e',
  './assets/icons/crew/sol.webp': '3532a82bf97c',
  './assets/icons/crew/tobi.webp': 'f54373b9aaf0',
  './assets/icons/icon-192.png': '58ef155b4c5e',
  './assets/icons/icon-512.png': '9f2fb103c78e',
  './assets/icons/icon-maskable-512.png': '5f1fa3e37e74',
  './assets/icons/skyhook.svg': 'bd11a06458b5',
  './assets/models/arch.glb': 'e347475c5b99',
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
  './css/style.css': '433e39ef3010',
  './index.html': 'efc9dd81c8de',
  './manifest.webmanifest': '1af7f2ef2ac2',
  './src/audio/audio.js': '568994e354dc',
  './src/core/haptics.js': '9bdccc8ce1fd',
  './src/core/toon.js': '568bada24e8b',
  './src/core/util.js': '2c5577669a47',
  './src/core/viewport.js': '93559d95ef81',
  './src/game/approach.js': '214c7422c79f',
  './src/game/bench.js': '6c461372b0e5',
  './src/game/boards.js': 'b4c783a98cb3',
  './src/game/broadway.js': 'dba4f79be09f',
  './src/game/calls.js': 'edf09f373ae8',
  './src/game/campaign.js': '44b34e933349',
  './src/game/chapters.js': '0d1afecc8127',
  './src/game/courses.js': '0b6a82921899',
  './src/game/customers.js': '16c42181f425',
  './src/game/dispatch.js': '93f0f3553827',
  './src/game/entities.js': '5c7c03caf35c',
  './src/game/flagships.js': 'caa2eccb38a2',
  './src/game/game.js': '1a4911e9e2b7',
  './src/game/gear.js': '9b3a92035154',
  './src/game/inks.js': 'b391c5d2897d',
  './src/game/keepsakes.js': 'ce107e4a206a',
  './src/game/knock.js': '7aee4202c35c',
  './src/game/landmarks.js': 'd355bb8747b8',
  './src/game/lunge.js': '862fac39bfc9',
  './src/game/mods.js': 'b88e5cb888fe',
  './src/game/openworld.js': '885edde01767',
  './src/game/packages.js': '4ab228467067',
  './src/game/portfolio.js': 'a61fcf6af515',
  './src/game/racer.js': 'f7fd8986cac9',
  './src/game/recruits.js': 'df8ea3432234',
  './src/game/rival.js': '7dffd577a019',
  './src/game/run.js': 'b5d5e4791ca7',
  './src/game/save.js': 'a6965127ed1c',
  './src/game/showdown.js': 'feb761c004e6',
  './src/game/wake.js': '5f6339672f73',
  './src/main.js': 'a3ffaeb86716',
  './src/player/avatar.js': '846b11d89161',
  './src/player/camera.js': 'ba35fadc3b3b',
  './src/player/crew.js': 'ed28a89ab751',
  './src/player/crewlook.js': '00d8094ab6c9',
  './src/player/cues.js': 'd28b91cd83c3',
  './src/player/figure.js': '918e3adb5c6e',
  './src/player/heldpass.js': 'a3d57738e4cb',
  './src/player/input.js': '571a65218178',
  './src/player/motion.js': 'c4f25e5cd3f7',
  './src/player/motionfx.js': 'ffc1f809441a',
  './src/player/move_chain.js': '19948148f504',
  './src/player/move_ground.js': 'c0538f107363',
  './src/player/move_reach.js': '02d9e4a63cc2',
  './src/player/move_surface.js': 'dd4f1c543d23',
  './src/player/move_swing.js': '7cce53fa128c',
  './src/player/move_tricks.js': 'adab06310294',
  './src/player/move_wall.js': 'c45327d6fb23',
  './src/player/physics.js': '836c11112e43',
  './src/player/player.js': 'ba2fe06c8b85',
  './src/ui/album.js': '9b64d5c5e7ca',
  './src/ui/bits.js': 'dd269427df35',
  './src/ui/courier.js': '90cc9fc5331d',
  './src/ui/dispatchhud.js': '4b78a6f198e8',
  './src/ui/hud.js': '50473191f80f',
  './src/ui/icons.js': '8dbf56aba036',
  './src/ui/letters.js': '0d87c93a6d62',
  './src/ui/map.js': '588a1ddc72a9',
  './src/ui/menus.js': '32d7386255f0',
  './src/ui/notice.js': '9f1ff2d53307',
  './src/ui/playtest.js': '3ae729ce1cb7',
  './src/ui/report.js': '9e11dae0160f',
  './src/ui/settings.js': 'f703284a6eae',
  './src/ui/sharecard.js': '11bb34cd6183',
  './src/ui/stats.js': 'b5034ee7b392',
  './src/version.js': '33ce9988eea0',
  './src/world/adverts.js': '188ecaa5de54',
  './src/world/archparts.js': 'c9c527a69e88',
  './src/world/billboards.js': '7eb1d8848ed9',
  './src/world/boats.js': '985e06666f56',
  './src/world/buildinglook.js': '8ac6ac3660f2',
  './src/world/citydata.js': '9b5605fb0ed6',
  './src/world/cityfx.js': 'f28580d7f591',
  './src/world/cityrender.js': '191487f431c9',
  './src/world/crowd.js': '627b705f0846',
  './src/world/farcity.js': '7b6543992666',
  './src/world/fixtures.js': '813f04c9d65c',
  './src/world/furniture.js': '3f2a81f75b35',
  './src/world/ground.js': 'eb4c67b30cce',
  './src/world/groundplan.js': '6de1bce7c248',
  './src/world/inklines.js': '2b79084cc644',
  './src/world/landuse.js': '74c3be83f362',
  './src/world/media.js': '750863a9a7fc',
  './src/world/parked.js': '1e54bebfc339',
  './src/world/roofs.js': '31d54b5924d0',
  './src/world/roofspace.js': '467d08c271b7',
  './src/world/shadows.js': '63ea8ff3a154',
  './src/world/signs.js': '5bfa83133336',
  './src/world/sky.js': '55d9f253242e',
  './src/world/streetdata.js': '9f2badf4fdd4',
  './src/world/streetlife.js': '98ad2d17a46e',
  './src/world/streets.js': 'aa50a772e4c4',
  './src/world/surfaces.js': 'b98d47b04222',
  './src/world/ticker.js': 'e964e5facc3a',
  './src/world/traffic.js': '7d8f822347ab',
  './src/world/trees.js': 'b2563a84db42',
  './src/world/wallart.js': '64715905c7ad',
  './src/world/world.js': '3970cb7cb4bf',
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
