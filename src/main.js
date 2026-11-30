// Boot: renderer, loading screen, world load, then hand over to Game.
import * as THREE from 'three';
import { World } from './world/world.js';
import { Game } from './game/game.js';
import { Save } from './game/save.js';
import { BUILD } from './version.js';

const $ = (s) => document.querySelector(s);
const loading = $('#loading'), bar = $('#loading .bar i'), msg = $('#loading .msg');
const buildTag = document.createElement('div'); buildTag.className = 'build'; buildTag.textContent = 'build ' + BUILD; loading.append(buildTag);
window.BUILD = BUILD;
const progress = (p, text) => { bar.style.width = Math.round(p * 100) + '%'; if (text) msg.textContent = text; };

function fail(err) {
  console.error(err);
  msg.textContent = 'Could not start: ' + (err && err.message ? err.message : err);
  msg.style.color = '#e8452c';
}

async function boot() {
  const canvas = $('#gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.4, 26000);
  const resize = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 200));
  resize();

  const save = new Save();
  const world = await World.load(scene, progress);
  const game = new Game(renderer, scene, camera, world, save);
  await game.init(progress);
  Object.assign(window, { game, world, THREE });        // handy in the console

  // debug / test switches: ?noquality (fixed resolution), ?time=night
  const q = new URLSearchParams(location.search);
  if (q.has('noquality')) game.noAutoQuality = true;

  game.toHub();
  // turning the phone sideways pauses play behind the "turn upright" card
  const land = matchMedia('(orientation: landscape) and (max-height: 540px) and (pointer: coarse)');
  land.addEventListener('change', () => { if (land.matches && game.state === 'play') game.pause(); });
  let last = performance.now();
  function frame(t) {
    const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000)); last = t;
    if (!document.hidden) { game.update(dt); game.render(dt); }
    window.__frames = (window.__frames || 0) + 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // first tap dismisses the loading card and unlocks audio (iOS needs a gesture)
  msg.textContent = '';
  const tap = document.createElement('div'); tap.className = 'tap'; tap.textContent = 'TAP TO START';
  loading.append(tap);
  const go = () => {
    loading.style.opacity = '0'; setTimeout(() => loading.remove(), 500);
    game.audio.init(); game.audio.setScene('menu');
    loading.removeEventListener('pointerup', go);
  };
  loading.addEventListener('pointerup', go);
  if (q.has('autostart')) go();

  document.addEventListener('visibilitychange', () => { if (document.hidden && game.state === 'play') game.pause(); last = performance.now(); });
  // iOS Safari: no pinch / double-tap zoom, no rubber-band scrolling outside menus
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => { if (!(e.target.closest && e.target.closest('.body'))) e.preventDefault(); }, { passive: false });
  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => { const now = Date.now(); if (now - lastTouchEnd < 320 && !(e.target.closest && e.target.closest('button,input,[data-ui]'))) e.preventDefault(); lastTouchEnd = now; }, { passive: false });
}

boot().catch(fail);

// Offline support, and updates that actually arrive.  When a new build takes
// over while the game is open, reload into it as soon as that is safe (never in
// the middle of a shift).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const sw = navigator.serviceWorker, hadController = !!sw.controller;
  let reloading = false;
  const reloadWhenSafe = () => {
    if (reloading) return;
    const g = window.game;
    if (!g || g.state === 'hub' || g.state === 'boot') { reloading = true; location.reload(); } else g.pendingReload = true;
  };
  sw.addEventListener('controllerchange', () => { if (hadController) reloadWhenSafe(); });
  addEventListener('load', () => {
    sw.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      // an installed app can sit in memory for days: look for a new build whenever it comes back to the front
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
  });
}
