// Skyhook NYC service worker: offline play after the first visit.
//
// Code (HTML, JS, CSS) is network-first, so a deploy is live on the very next
// launch; the cached copy is only used when the network is slow or absent.
// Large immutable assets (city data, models, audio, fonts, three.js) are
// cache-first.  Run `python3 tools/gen_sw.py` after changing files so the
// precache list and version stamp stay current (the deploy workflow does this).
const VERSION = '131b04c1';
const PRECACHE = [
  './',
  './assets/audio/sfx/attach.mp3',
  './assets/audio/sfx/back.mp3',
  './assets/audio/sfx/beep.mp3',
  './assets/audio/sfx/bigboom.mp3',
  './assets/audio/sfx/call.mp3',
  './assets/audio/sfx/click.mp3',
  './assets/audio/sfx/coin.mp3',
  './assets/audio/sfx/dash.mp3',
  './assets/audio/sfx/deny.mp3',
  './assets/audio/sfx/dive.mp3',
  './assets/audio/sfx/equip.mp3',
  './assets/audio/sfx/explode.mp3',
  './assets/audio/sfx/fail.mp3',
  './assets/audio/sfx/heal.mp3',
  './assets/audio/sfx/hurt.mp3',
  './assets/audio/sfx/impact.mp3',
  './assets/audio/sfx/jump.mp3',
  './assets/audio/sfx/land.mp3',
  './assets/audio/sfx/landmark.mp3',
  './assets/audio/sfx/levelup.mp3',
  './assets/audio/sfx/mod.mp3',
  './assets/audio/sfx/perfect.mp3',
  './assets/audio/sfx/release.mp3',
  './assets/audio/sfx/ring.mp3',
  './assets/audio/sfx/shot.mp3',
  './assets/audio/sfx/signal.mp3',
  './assets/audio/sfx/slam.mp3',
  './assets/audio/sfx/splash.mp3',
  './assets/audio/sfx/start.mp3',
  './assets/audio/sfx/strike.mp3',
  './assets/audio/sfx/success.mp3',
  './assets/audio/sfx/tab.mp3',
  './assets/audio/sfx/tierUp.mp3',
  './assets/audio/sfx/twang.mp3',
  './assets/audio/sfx/upgrade.mp3',
  './assets/audio/sfx/zap.mp3',
  './assets/audio/sfx/zip.mp3',
  './assets/data/city.bin',
  './assets/data/places.json',
  './assets/data/streets.json',
  './assets/data/world.json',
  './assets/fonts/Jupiteroid-Bold.woff2',
  './assets/fonts/Jupiteroid-Regular.woff2',
  './assets/fonts/OperationNapalm-Regular.woff2',
  './assets/fonts/Zerove-Regular.woff2',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/icon.svg',
  './assets/models/boss.glb',
  './assets/models/car-delivery.glb',
  './assets/models/car-police.glb',
  './assets/models/car-sedan.glb',
  './assets/models/car-suv.glb',
  './assets/models/car-taxi.glb',
  './assets/models/car-truck.glb',
  './assets/models/car-van.glb',
  './assets/models/drone.glb',
  './assets/models/hero.glb',
  './css/style.css',
  './index.html',
  './manifest.webmanifest',
  './src/audio/audio.js',
  './src/core/haptics.js',
  './src/core/toon.js',
  './src/core/util.js',
  './src/game/calls.js',
  './src/game/chapters.js',
  './src/game/entities.js',
  './src/game/game.js',
  './src/game/gear.js',
  './src/game/landmarks.js',
  './src/game/mods.js',
  './src/game/openworld.js',
  './src/game/run.js',
  './src/game/save.js',
  './src/main.js',
  './src/player/avatar.js',
  './src/player/camera.js',
  './src/player/input.js',
  './src/player/motionfx.js',
  './src/player/player.js',
  './src/ui/hud.js',
  './src/ui/icons.js',
  './src/ui/map.js',
  './src/ui/menus.js',
  './src/version.js',
  './src/world/boats.js',
  './src/world/citydata.js',
  './src/world/cityrender.js',
  './src/world/crowd.js',
  './src/world/ground.js',
  './src/world/inklines.js',
  './src/world/sky.js',
  './src/world/streetprops.js',
  './src/world/streets.js',
  './src/world/traffic.js',
  './src/world/world.js',
  './vendor/three/addons/loaders/GLTFLoader.js',
  './vendor/three/addons/utils/BufferGeometryUtils.js',
  './vendor/three/addons/utils/SkeletonUtils.js',
  './vendor/three/three.module.min.js',
];
const CACHE = 'skyhook-' + VERSION;

self.addEventListener('install', (e) => {
  // {cache: 'reload'} bypasses the browser's HTTP cache, so a new version never precaches stale files
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(PRECACHE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('skyhook-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'version' && e.source) e.source.postMessage({ version: VERSION }); });

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const immutable = url.pathname.includes('/assets/') || url.pathname.includes('/vendor/');
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = () => cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    const store = (res) => { if (res.ok && res.status === 200) cache.put(req, res.clone()); return res; };
    if (immutable) {
      const hit = await cached();
      return hit || fetch(req).then(store);
    }
    // code: fresh from the network (revalidated, not the HTTP cache), falling back to the cached copy
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 4000);
      const res = await fetch(req.url, { cache: 'no-cache', signal: ctl.signal, credentials: 'same-origin' });
      clearTimeout(timer);
      return store(res);
    } catch (err) {
      const hit = (await cached()) || (req.mode === 'navigate' ? await cache.match('./index.html') : null);
      if (hit) return hit;
      throw err;
    }
  }));
});
