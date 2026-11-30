// Boot: renderer, loading screen, world load, then hand over to Game.
import * as THREE from 'three';
import { World } from './world/world.js';
import { Game } from './game/game.js';
import { Save } from './game/save.js';

const $ = (s) => document.querySelector(s);
const loading = $('#loading'), bar = $('#loading .bar i'), msg = $('#loading .msg');
const progress = (p, text) => { bar.style.width = Math.round(p * 100) + '%'; if (text) msg.textContent = text; };

function fail(err) {
  console.error(err);
  msg.textContent = 'Could not start: ' + (err && err.message ? err.message : err);
  msg.style.color = '#ff8a7a';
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
  let last = performance.now();
  function frame(t) {
    const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000)); last = t;
    if (!document.hidden) { game.update(dt); renderer.render(scene, camera); }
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
    game.audio.init(); game.audio.music('menu');
    loading.removeEventListener('pointerup', go);
  };
  loading.addEventListener('pointerup', go);
  if (q.has('autostart')) go();

  document.addEventListener('visibilitychange', () => { if (document.hidden && game.state === 'play') game.pause(); last = performance.now(); });
  // iOS Safari: no pinch / double-tap zoom, no rubber-band scrolling outside menus
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => { if (!(e.target.closest && e.target.closest('.body'))) e.preventDefault(); }, { passive: false });
  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => { const now = Date.now(); if (now - lastTouchEnd < 320 && !(e.target.closest && e.target.closest('button,input'))) e.preventDefault(); lastTouchEnd = now; }, { passive: false });
}

boot().catch(fail);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
