// (temporary diagnostic) the cost of a frame (game.render and a GPU sync) at four places, median of five
const { open } = require(process.env.HARNESS || '../harness.js');
(async () => {
  const { browser, page, errors } = await open('autostart', {});
  await page.waitForFunction(() => window.game && game.state === 'hub', null, { timeout: 120000 });
  const r = await page.evaluate(() => {
    const out = {};
    const gl = game.renderer ? game.renderer.getContext() : null;
    for (const [k, lat, lon, h, vz, night] of [
      ['bryant', 40.7535, -73.9845, 45, -22, 0],
      ['evil', 40.7265, -73.984, 30, -18, 0],
      ['harlem', 40.807, -73.945, 30, -18, 0],
      ['midtown', 40.758, -73.979, 90, -22, 0],
    ]) {
      const p = game.player,
        s = game.world.project(lat, lon);
      game.startRoam();
      game.state = 'draft';
      p.reset(s.x, h, s.z, 0);
      p.mode = 'air';
      p.vel.set(0, 0, vz);
      game.cam.snap();
      game.world.render.warm(s.x, s.z);
      const H = { hold: true, steer: 0, lift: 0, events: [] };
      for (let t = 0; t < 1.4; t += 1 / 60) {
        game.step(1 / 60, H);
        game.open.update(1 / 60);
        game.avatar.update(1 / 60);
        game.cam.update(1 / 60);
      }
      game.world.render.warm(p.pos.x, p.pos.z);
      game.world.update(game.camera.position, 1e9);
      game.props.update(game.camera.position);
      if (game.arch) {
        game.arch._last.x = 1e9;
        game.arch.update(game.camera.position);
      }
      for (let i = 0; i < 3; i++) game.render(1 / 60);
      const g = gl || game.misprint.renderer.getContext();
      g.finish();
      const ts = [];
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        game.render(1 / 60);
        g.finish();
        const px = new Uint8Array(4);
        g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
        ts.push(performance.now() - t0);
      }
      ts.sort((a, b) => a - b);
      out[k] = +ts[2].toFixed(1);
    }
    return out;
  });
  console.log(JSON.stringify(r), 'errors', errors.slice(0, 2));
  await browser.close();
})();
