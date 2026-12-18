// Regression check for screen-filling geometry: walks and flies the chase camera through the places
// where things crowd the camera (tree-lined pavements, low down avenues past lamps and signals, past
// job markers) and fails if any frame is mostly one flat colour.  Also checks the boats stay on water.
//   node tools/test/clutter.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open();
  const out = await page.evaluate(() => {
    game.save.data.settings.tutorialDone = true;
    game.startRoam();
    game.state = 'draft';
    const gl = game.renderer.getContext(),
      W = gl.drawingBufferWidth,
      H = gl.drawingBufferHeight,
      px = new Uint8Array(W * H * 4);
    // share of the play area (between the top and bottom HUD bands) covered by the single most common colour
    const flat = () => {
      game.render(0);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const hist = new Map();
      let n = 0;
      for (let y = Math.floor(H * 0.12); y < H * 0.8; y += 4)
        for (let x = 0; x < W; x += 4) {
          const o = (y * W + x) * 4,
            k = ((px[o] >> 4) << 8) | ((px[o + 1] >> 4) << 4) | (px[o + 2] >> 4);
          hist.set(k, (hist.get(k) || 0) + 1);
          n++;
        }
      let best = 0;
      for (const v of hist.values()) best = Math.max(best, v);
      return best / n;
    };
    const p = game.player,
      rows = [];
    const along = (label, lat, lon, side, y, steps, stride) => {
      const q = world.project(lat, lon),
        s = world.streets.nearest(q.x, q.z, 150),
        L = Math.hypot(s.dx, s.dz),
        dx = s.dx / L,
        dz = s.dz / L;
      let worst = 0;
      for (let k = 0; k < steps; k++) {
        const off = side * (s.seg.w / 2 + 1.3),
          t = k * stride,
          h = Math.atan2(-dx, -dz);
        p.reset(s.x + dx * t - dz * off, y, s.z + dz * t + dx * off, h);
        p.heading = h;
        p.mode = y > 1 ? 'air' : 'ground';
        p.vel.set(dx * 14, 0, dz * 14);
        game.cam.snap();
        for (let i = 0; i < 20; i++) game.cam.update(1 / 60);
        game.open.update(0.4);
        game.update(0);
        worst = Math.max(worst, flat());
      }
      rows.push({ check: label, worst: +worst.toFixed(2), pass: worst < 0.62 });
    };
    along('tree-lined pavement (W 10th St)', 40.7336, -73.9967, 1, 0.56, 24, 4);
    along('tree-lined pavement (Chelsea)', 40.744, -74.001, 1, 0.56, 24, 4);
    along('low along 6th Ave (lamps, signals)', 40.748, -73.989, 0.6, 6.5, 24, 6);
    along('low along Broadway', 40.74, -73.99, 0.3, 4.5, 24, 6);
    // straight through a job marker's pole and topper
    const j = game.open.jobs.find((x) => x.hood.name === 'Midtown');
    let worst = 0;
    for (const y of [1, 20, 60, 118])
      for (const r of [0.5, 2, 5]) {
        p.reset(j.x + r, y, j.z + r, Math.atan2(r, r));
        p.mode = 'air';
        p.vel.set(0, 0, 0);
        game.open.update(0.4);
        game.cam.snap();
        for (let i = 0; i < 20; i++) game.cam.update(1 / 60);
        game.update(0);
        worst = Math.max(worst, flat());
      }
    rows.push({ check: 'through a job marker', worst: +worst.toFixed(2), pass: worst < 0.62 });
    // the boats stay on open water along their whole routes
    const polys = world.meta.land.map((l) => Float32Array.from(l.p));
    const inPoly = (x, z, q) => {
      let c = false;
      for (let i = 0, k = q.length / 2 - 1; i < q.length / 2; k = i++) {
        const xi = q[i * 2],
          zi = q[i * 2 + 1],
          xk = q[k * 2],
          zk = q[k * 2 + 1];
        if (zi > z !== zk > z && x < ((xk - xi) * (z - zi)) / (zk - zi) + xi) c = !c;
      }
      return c;
    };
    let landHits = 0,
      samples = 0;
    for (const b of game.boats.boats)
      for (let k = 0; k + 1 < b.path.length; k++)
        for (let t = 0; t <= 1; t += 0.02) {
          const x = b.path[k].x + (b.path[k + 1].x - b.path[k].x) * t,
            z = b.path[k].z + (b.path[k + 1].z - b.path[k].z) * t;
          samples++;
          if (polys.some((q) => inPoly(x, z, q))) landHits++;
        }
    rows.push({ check: 'boats stay on the water', landHits, samples, pass: landHits === 0 });
    return rows;
  });
  let ok = errors.length === 0;
  for (const r of out) {
    ok = ok && r.pass;
    const { check, pass, ...info } = r;
    console.log((pass ? 'ok   ' : 'FAIL ') + check + '  ' + JSON.stringify(info));
  }
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
  process.exitCode = ok ? 0 : 1;
  await browser.close();
})();
