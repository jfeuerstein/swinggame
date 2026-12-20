// (temporary diagnostic) a swing across the island under the CPU profiler: wall time, and self time by function
const { open } = require(process.env.HARNESS || '../harness.js');
(async () => {
  const { browser, page } = await open('autostart', {});
  await page.waitForFunction(() => window.game && game.state === 'hub', null, { timeout: 180000 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  await cdp.send('Profiler.start');
  const t0 = Date.now();
  const r = await page.evaluate(async () => {
    const out = {};
    const spots = [
      [40.7535, -73.9845],
      [40.7265, -73.984],
      [40.807, -73.945],
      [40.758, -73.979],
      [40.715, -74.009],
      [40.78, -73.95],
    ];
    let render = 0,
      step = 0,
      arch = 0,
      world = 0;
    for (const [lat, lon] of spots) {
      const p = game.player,
        s = game.world.project(lat, lon);
      game.startRoam();
      game.state = 'draft';
      p.reset(s.x, 40, s.z, 0);
      p.mode = 'air';
      p.vel.set(0, 0, -22);
      game.cam.snap();
      const H = { hold: true, steer: 0.2, lift: 0, events: [] };
      for (let f = 0; f < 90; f++) {
        let t = performance.now();
        game.step(1 / 30, H);
        game.open.update(1 / 30);
        game.avatar.update(1 / 30);
        game.cam.update(1 / 30);
        step += performance.now() - t;
        t = performance.now();
        game.world.update(game.camera.position, 1 / 30);
        game.props.update(game.camera.position);
        world += performance.now() - t;
        t = performance.now();
        if (game.arch) game.arch.update(game.camera.position);
        arch += performance.now() - t;
        t = performance.now();
        game.render(1 / 30);
        render += performance.now() - t;
        if (f % 10 === 0) await new Promise((r) => setTimeout(r, 0));
      }
    }
    const g = game.renderer.getContext();
    let t = performance.now();
    g.finish();
    render += performance.now() - t;
    return { step: Math.round(step), world: Math.round(world), arch: Math.round(arch), render: Math.round(render) };
  });
  const wall = Date.now() - t0;
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map(),
    byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const counts = new Map();
  profile.samples.forEach((id, i) => counts.set(id, (counts.get(id) || 0) + (profile.timeDeltas[i] || 0)));
  for (const [id, us] of counts) {
    const cf = byId.get(id).callFrame;
    const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').slice(-1)[0]}:${cf.lineNumber + 1}`;
    self.set(k, (self.get(k) || 0) + us);
  }
  const top = [...self]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 22)
    .map(([k, us]) => `${(us / 1000).toFixed(0).padStart(6)} ms  ${k}`);
  console.log('wall', wall, JSON.stringify(r) + '\n' + top.join('\n'));
  await browser.close();
})();
