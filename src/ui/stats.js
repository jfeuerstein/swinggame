// ?stats: a corner readout for testing on a real phone. Shows the frame rate and the
// slowest frame of the last half second, the canvas size and the resolution scale that
// auto quality has settled on (and whether it has shed city or cars, or decided the
// display is capped at 30 Hz), and what the scene cost to draw: draw calls and triangles.
// docs/DESIGN.md gives the budget these are read against.

export function statsOverlay(game, renderer) {
  const el = document.createElement('div');
  el.id = 'stats';
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText =
    'position:fixed;left:6px;top:calc(env(safe-area-inset-top,0px) + 6px);z-index:999;pointer-events:none;' +
    'font:600 11px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#fff;background:rgba(0,0,0,.62);' +
    'padding:4px 6px;border-radius:4px;white-space:pre';
  document.body.append(el);
  let last = performance.now(),
    t0 = last,
    n = 0,
    worst = 0;
  return function tick() {
    const now = performance.now(),
      dt = now - last;
    last = now;
    n++;
    worst = Math.max(worst, dt);
    if (now - t0 < 500) return;
    const f = game.fps,
      i = (game.misprint && game.misprint.sceneInfo) || {},
      c = renderer.domElement;
    const fps = (n * 1000) / (now - t0),
      q = game.save.data.settings.quality;
    const tags = [f.shed ? 'shed ' + f.shed : '', f.capped > 0 ? '30 Hz cap' : '', game.noAutoQuality ? 'fixed' : ''].filter(Boolean).join(' ');
    el.textContent =
      `${fps.toFixed(0)} fps  worst ${worst.toFixed(0)} ms\n` +
      `${c.width}×${c.height}  dpr ${renderer.getPixelRatio().toFixed(2)}  scale ${f.scale.toFixed(2)} ${q}${tags ? '  ' + tags : ''}\n` +
      `${i.calls ?? '–'} calls  ${i.triangles ? Math.round(i.triangles / 1000) + 'k' : '–'} tris`;
    t0 = now;
    n = 0;
    worst = 0;
  };
}
