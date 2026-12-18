// Movement probe: a steering bot swings up an avenue with human-ish release
// timing and reports the numbers that describe how the swing feels.
//   node tools/test/feel.js [lat lon streetNameRegex startHeight]
// Defaults to 6th Avenue in Midtown.  Try: 40.7265 -73.9815 "Ave.A$" 12   (low-rise)
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open();
  const res = await page.evaluate(([lat, lon, pat, y0]) => {
    game.save.data.settings.tutorialDone = true;
    game.startRoam(3);
    game.state = 'draft'; // 'draft' stops the real-time loop; the test steps the sim
    const p = game.player,
      c = world.project(+(lat || 40.7575), +(lon || -73.9825)),
      re = new RegExp(pat || 'Americas', 'i');
    const near = world.streets.segs.find((s) => re.test(s.name) && Math.hypot(s.cx - c.x, s.cz - c.z) < 250);
    p.reset(near.cx, +(y0 || 30), near.cz, 0);
    p.mode = 'air';
    const ev = {};
    let peakG = 0;
    for (const n of ['attach', 'release', 'taut', 'bottom', 'sweet', 'nearmiss', 'land', 'wallrun', 'noanchor'])
      p.on(n, (a) => {
        ev[n] = (ev[n] || 0) + 1;
        if (n === 'release' && a === true) ev.perfect = (ev.perfect || 0) + 1;
      });
    const dt = 1 / 60,
      sp = [],
      ys = [];
    let t = 0,
      releaseAt = 0;
    while (t < 45) {
      const off = p.pos.x - near.cx;
      let d = p.heading;
      while (d > Math.PI) d -= 6.283;
      while (d < -Math.PI) d += 6.283;
      const steer = Math.max(-1, Math.min(1, -off * 0.05 + d * 1.5));
      let hold = t > releaseAt;
      if (p.mode === 'swing' && p.sweet && p.vel.y / (p.speed || 1) > 0.45) {
        hold = false;
        releaseAt = t + 0.4;
      }
      game.step(dt, { hold, steer, lift: 0, events: [] });
      t += dt;
      sp.push(p.speed);
      ys.push(p.pos.y);
      if (p.gForce > peakG) peakG = p.gForce;
    }
    return {
      street: near.name,
      events: ev,
      avgSpeed: +(sp.reduce((a, b) => a + b) / sp.length).toFixed(1),
      maxSpeed: +Math.max(...sp).toFixed(1),
      peakG: +peakG.toFixed(2),
      minY: +Math.min(...ys).toFixed(1),
      maxY: +Math.max(...ys).toFixed(1),
      blocksTravelled: +((near.cz - p.pos.z) / 80).toFixed(1),
    };
  }, process.argv.slice(2));
  console.log(JSON.stringify(res, null, 1));
  if (errors.length) {
    console.log('PAGE ERRORS:', errors.slice(0, 5));
    process.exitCode = 1;
  }
  await browser.close();
})();
