// Boot: renderer, loading screen, world load, then hand over to Game.
import * as THREE from 'three';
import { World } from './world/world.js';
import { Game } from './game/game.js';
import { Save } from './game/save.js';
import { bankPending } from './game/campaign.js';
import { BUILD } from './version.js';
import { notice, closeNotice, hasNotice } from './ui/notice.js';
import { statsOverlay } from './ui/stats.js';
import { view, measureView } from './core/viewport.js';

const $ = (s) => document.querySelector(s);
const loading = $('#loading'),
  bar = $('#loading .bar i'),
  msg = $('#loading .msg');
window.BUILD = BUILD;
const progress = (p, text) => {
  bar.style.width = Math.round(p * 100) + '%';
  if (text) msg.textContent = text;
};

// Anything that goes wrong after boot gets a card instead of a silently frozen screen.  The game keeps
// running underneath if it can; an error that repeats every frame only offers a restart.
let errorShown = false;
function reportError(err, stuck = false) {
  console.error(err);
  if (!window.game) return;
  window.game.playtest?.error((err && err.message) || String(err)); // every one, for the playtest notes
  if (errorShown && !stuck) return;
  if (stuck && hasNotice('error') && errorShown === 'stuck') return;
  errorShown = stuck ? 'stuck' : true;
  const g = window.game;
  if (g.state === 'play') {
    try {
      g.pause();
    } catch (e) {
      /* the pause menu may be what broke */
    }
  }
  const msg = (err && (err.message || (err.reason && err.reason.message))) || String(err);
  notice({
    id: 'error',
    title: 'Something went wrong',
    text: (stuck ? 'The game cannot carry on from here. ' : 'Your progress is saved. ') + 'Details: ' + msg.slice(0, 160) + ' (build ' + BUILD + ')',
    actions: stuck
      ? [['Restart', () => location.reload(), true]]
      : [
          ['Keep playing', null, true],
          ['Restart', () => location.reload()],
        ],
  });
}
addEventListener('error', (e) => {
  if (e.filename && e.filename.startsWith(location.origin)) reportError(e.error || e.message);
});
// only our own failures: a rejected promise from a browser API we already handle elsewhere is not a crash
addEventListener('unhandledrejection', (e) => {
  const r = e.reason;
  if (r && r.stack && r.stack.includes(location.origin)) reportError(r);
  else console.warn('unhandled rejection', r);
});

function fail(err) {
  console.error(err);
  msg.textContent = 'Could not start: ' + (err && err.message ? err.message : err);
  msg.style.color = '#ff705c';
}

async function boot() {
  const canvas = $('#gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.4, 26000);
  const resize = () => {
    measureView();
    renderer.setSize(view.w, view.h, false);
    camera.aspect = view.w / view.h;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 200));
  resize();

  const save = new Save();
  const cut = bankPending(save); // a shift the app was closed in the middle of: what it had delivered still counts
  if (cut) save.commit();
  const world = await World.load(scene, progress);
  const game = new Game(renderer, scene, camera, world, save);
  await game.init(progress);
  Object.assign(window, { game, world, THREE }); // handy in the console

  // debug / test switches: ?noquality (fixed resolution), ?time=night, ?stats (frame rate, resolution and draw calls in a corner)
  const q = new URLSearchParams(location.search);
  if (q.has('noquality')) game.noAutoQuality = true;
  const stats = q.has('stats') ? statsOverlay(game, renderer) : null;
  // ?playtest: a flag button on the HUD for marking moments in the playtest notes (docs/PLAYTEST.md)
  if (q.has('playtest')) game.playtest.showFlag(game.hud.el);

  // presses in the system home-indicator strip belong to the OS gesture, not the game
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:var(--sab);visibility:hidden;pointer-events:none';
  document.body.append(probe);
  const inset = () => {
    game.input.bottomInset = probe.offsetHeight;
  };
  inset();
  addEventListener('resize', inset);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => game.applySettings());
  game.toHub();
  // turning the phone sideways pauses play behind the "turn upright" card
  const land = matchMedia('(orientation: landscape) and (max-height: 540px) and (pointer: coarse)');
  land.addEventListener('change', () => {
    if (land.matches && game.state === 'play') game.pause();
  });
  // the save: tell the player when it cannot be written, when another copy took it over, or when it was rebuilt from the backup
  save.on('saveFailed', () => game.hud.toast('Progress not saved', 'This browser is refusing storage (private mode, or full)'));
  save.on('otherTab', () => {
    if (game.state === 'play') game.pause();
    notice({
      id: 'otherTab',
      title: 'Open somewhere else',
      text: "Skyhook was opened in another tab or window, so this copy stopped saving to keep that one's progress safe.",
      actions: [['Play here instead', () => location.reload(), true]],
    });
  });
  if (save.recovered)
    notice({
      id: 'recovered',
      title: 'Save restored',
      text: 'Your save was damaged, so it was rebuilt from the last good copy (from when you last opened the game).',
      actions: [['OK', null, true]],
    });
  if (cut)
    notice({
      id: 'cut',
      title: 'Your last shift was cut short',
      text: [
        cut.got ? cut.got + (cut.got === 1 ? ' delivery' : ' deliveries') + ' and ' + Math.round(cut.pay) + ' tips from it are banked.' : '',
        cut.left ? 'The race you were losing as you left counts as lost.' : '',
      ]
        .filter(Boolean)
        .join(' '),
      actions: [['OK', null, true]],
    });
  // leaving the app (home button, app switcher, closing the tab) saves right away
  const flush = () => {
    try {
      if (game.open && game.open.active) game.open._savePos();
      if (game.run && !game.run.over && game.state !== 'hub') game.run.dispatch?.park();
      save.commit();
    } catch (e) {
      /* best effort */
    }
  };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
  });
  // the browser can take the GPU away (memory pressure, a driver reset); three.js restores its resources when it comes back
  canvas.addEventListener('webglcontextlost', () => {
    if (game.state === 'play') game.pause();
    notice({ id: 'gl', title: 'Restoring graphics', text: 'The browser took the graphics away for a moment. Hang on…' });
  });
  canvas.addEventListener('webglcontextrestored', () => {
    closeNotice('gl');
    game.warmShaders().catch(() => {});
  });

  let last = performance.now(),
    errRun = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    if (game.fpsCap && t - last < 1000 / game.fpsCap - 4) return; // the 30 fps battery setting skips every other display frame
    const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
    last = t;
    if (!document.hidden) {
      try {
        const t0 = performance.now();
        game.update(dt);
        game.render(dt);
        if (game.bench.on) game.bench.sample(t, performance.now() - t0);
        errRun = 0;
      } catch (e) {
        errRun++;
        reportError(e, errRun > 20);
      }
      if (stats) stats();
      game.playtest.frame();
    }
    window.__frames = (window.__frames || 0) + 1;
  }
  requestAnimationFrame(frame);

  // first tap dismisses the loading card and unlocks audio (iOS needs a gesture)
  msg.textContent = '';
  const tap = document.createElement('div');
  tap.className = 'tap btn';
  tap.textContent = 'Tap to start';
  loading.classList.add('ready');
  loading.append(tap);
  const go = () => {
    loading.style.opacity = '0';
    setTimeout(() => loading.remove(), 500);
    game.audio.init();
    game.audio.setScene('menu');
    loading.removeEventListener('pointerup', go);
  };
  loading.addEventListener('pointerup', go);
  if (q.has('autostart')) go();
  // ?bench: the performance test, once the game is on screen
  if (q.has('bench')) setTimeout(() => game.bench.run(), 800);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.state === 'play') game.pause();
    last = performance.now();
  });
  // iOS Safari: no pinch / double-tap zoom, no rubber-band scrolling outside menus
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  document.addEventListener(
    'touchmove',
    (e) => {
      if (!(e.target.closest && e.target.closest('.body'))) e.preventDefault();
    },
    { passive: false },
  );
  let lastTouchEnd = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = Date.now();
      if (now - lastTouchEnd < 320 && !(e.target.closest && e.target.closest('button,input,[data-ui]'))) e.preventDefault();
      lastTouchEnd = now;
    },
    { passive: false },
  );
}

boot().then(registerSW).catch(fail);

// Offline support, and updates that never interrupt play.  A build installed during an earlier
// visit takes over the moment the app launches (before anything has loaded); one that arrives while
// playing waits for the player to tap "update ready" in the hub.
const swOk = 'serviceWorker' in navigator && location.protocol === 'https:';
if (swOk) {
  const sw = navigator.serviceWorker,
    hadController = !!sw.controller;
  let reloading = false;
  sw.addEventListener('controllerchange', () => {
    if (hadController && !reloading) {
      reloading = true;
      location.reload();
    }
  });
  sw.getRegistration()
    .then((reg) => {
      if (reg && reg.waiting && hadController) reg.waiting.postMessage('activate');
    })
    .catch(() => {});
}
/** Register once the game has loaded, so installing the offline copy never competes with the first load. */
function registerSW() {
  if (!swOk) return;
  const sw = navigator.serviceWorker;
  const ready = (reg) => {
    if (window.game) window.game.updateReady(() => reg.waiting && reg.waiting.postMessage('activate'));
  };
  sw.register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      if (reg.waiting && sw.controller) ready(reg);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (nw)
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && sw.controller) ready(reg);
          });
      });
      // an installed app can sit in memory for days: look for a new build whenever it comes back to the front
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) reg.update().catch(() => {});
      });
      // keep the offline copy from being evicted under storage pressure (granted silently for installed apps)
      if (navigator.storage && navigator.storage.persist)
        navigator.storage
          .persisted()
          .then((p) => p || navigator.storage.persist())
          .catch(() => {});
    })
    .catch(() => {});
}
