// Skyhook NYC service worker: offline play after the first visit.
// Code is stale-while-revalidate (updates land on the next launch); the big
// immutable assets are cache-first.  Run `python3 tools/gen_sw.py` after adding
// or changing files so the precache list and version stamp stay current.
const VERSION = '6f641803dd';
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
  './src/game/run.js',
  './src/game/save.js',
  './src/main.js',
  './src/player/avatar.js',
  './src/player/camera.js',
  './src/player/input.js',
  './src/player/player.js',
  './src/ui/hud.js',
  './src/ui/icons.js',
  './src/ui/menus.js',
  './src/world/citydata.js',
  './src/world/cityrender.js',
  './src/world/ground.js',
  './src/world/sky.js',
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
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(PRECACHE.map((u) => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('skyhook-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const immutable = url.pathname.includes('/assets/') || url.pathname.includes('/vendor/');
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    const refresh = () => fetch(req).then((res) => { if (res.ok && res.status === 200) cache.put(req, res.clone()); return res; });
    if (hit) { if (!immutable) e.waitUntil(refresh().catch(() => null)); return hit; }
    try { return await refresh(); } catch (err) {
      if (req.mode === 'navigate') { const idx = await cache.match('./index.html'); if (idx) return idx; }
      throw err;
    }
  }));
});
