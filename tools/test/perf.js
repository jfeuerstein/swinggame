// Performance guards: shaders compiled at load, no render behind opaque screens, traffic uploads only
// what it uses, the frame's own target exists before the first frame, and auto-quality tells a 30 Hz
// display cap apart from a struggling GPU.
//   node tools/test/perf.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open('autostart');
  const rows = await page.evaluate(async () => {
    const out = [],
      ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const r = game.renderer;
    await game.entities.bossReady;
    await sleep(300);
    // the final pass draws through this target every frame: it carries its own MSAA, and a depth texture to find the held ground by
    const mrt = game.pass.rt;
    ok('the frame target is allocated before the first frame, with MSAA and depth', mrt && mrt.samples === 4 && !!mrt.depthTexture, {
      samples: mrt && mrt.samples,
      depth: !!(mrt && mrt.depthTexture),
    });
    // shader programs: spawning one of everything mid-play compiles nothing new
    game.save.data.settings.tutorialDone = true;
    game.startRoam();
    game.state = 'draft';
    game.update(1 / 60);
    game.render(1 / 60);
    const before = r.info.programs.length,
      e = game.entities,
      p = game.player.pos;
    const drone = e.spawnDrone(p.x + 8, p.y + 4, p.z - 10, { kind: 'drone' });
    const ring = e.spawnRing(p.x, p.y + 6, p.z - 20, 0, 7);
    const beacon = e.spawnBeacon(p.x + 5, 0, p.z - 30, 0xe8452c, 5, 60);
    const pick = e.spawnPickup('balloon', p.x - 3, p.y + 2, p.z - 8);
    const boss = e.spawnBoss({ hp: 10, shields: 3, name: 'x' }, p.x, p.y + 30, p.z - 60, 1);
    game.update(1 / 60);
    game.render(1 / 60);
    const added = r.info.programs.length - before;
    game.pass.hit(1, 0.3);
    game.render(1 / 60);
    const addedFlash = r.info.programs.length - before - added;
    e.removeEnemy(drone);
    e.removeEnemy(boss);
    e.removeRing(ring);
    e.removeBeacon(beacon);
    e.removePickup(pick);
    ok('spawning drones, rings, markers, pickups and the boss compiles no new shaders', added === 0, { before, added });
    ok('the first impact flash compiles no new shaders', addedFlash === 0, { addedFlash });
    // traffic: only the slots in use are uploaded, empty car types are skipped
    game.traffic.update(1 / 60, p.x, p.z);
    const used = game.traffic.meshes.filter((m) => m.count > 0),
      empty = game.traffic.meshes.filter((m) => m.count === 0);
    ok(
      'traffic uploads only the cars it draws',
      used.length > 0 &&
        used.every((m) => m.instanceMatrix.updateRanges.length === 1 && m.instanceMatrix.updateRanges[0].count === m.count * 16) &&
        empty.every((m) => !m.visible),
      { used: used.length, empty: empty.length },
    );
    // opaque screens: no 3D render behind them (Play and Courier stand in the live scene)
    game.toHub();
    const drawn = (tab) => {
      game.menus.showHub(tab);
      const f = r.info.render.frame;
      game.render(1 / 60);
      return r.info.render.frame - f;
    };
    const city = drawn('cards'),
      settings = drawn('more'),
      courier = drawn('suits'),
      play = drawn('shift');
    ok('nothing is drawn behind City or Settings, and Play and Courier draw the scene', !city && !settings && courier > 0 && play > 0, {
      city,
      settings,
      courier,
      play,
    });
    game.startRoam();
    game.state = 'play';
    game.render(1 / 60);
    game.openMap();
    const f3 = r.info.render.frame;
    game.render(1 / 60);
    const f4 = r.info.render.frame;
    game.closeMap();
    game.render(1 / 60);
    ok('nothing is drawn behind the map', f4 === f3 && r.info.render.frame > f4);
    // Halcyon's grey is laid on in the final pass: it adds no draw calls and no geometry to the scene
    game.state = 'draft';
    game.startRoam();
    game.state = 'draft';
    const callsWith = (on) => {
      game.world.media.setHeld(on ? ['midtown', 'chelsea', 'downtown', 'fidi', 'uptown', 'harlem'] : []);
      game.render(1 / 60);
      game.render(1 / 60);
      return game.pass.sceneInfo.calls;
    };
    const cOn = callsWith(true),
      cOff = callsWith(false);
    callsWith(true);
    const pAfter = r.info.programs.length;
    game.render(1 / 60);
    ok('held ground adds no draw calls (its grey is one more step of the final pass)', cOn === cOff && r.info.programs.length === pAfter, {
      calls: cOn,
      off: cOff,
    });
    // auto-quality: a 30 Hz cap keeps full resolution, a slow GPU sheds resolution
    const q = game.save.data.settings;
    q.quality = 'auto';
    game.noAutoQuality = false;
    game.applySettings();
    game.state = 'play';
    for (let i = 0; i < 60 * 30; i++) game._autoQuality(1 / 30 + (i % 2 ? 0.0004 : -0.0004));
    const capped = { scale: game.fps.scale, capped: game.fps.capped };
    game.applySettings();
    for (let i = 0; i < 60 * 30; i++) game._autoQuality(0.026 + (i % 7) * 0.004);
    const slow = { scale: +game.fps.scale.toFixed(2), shed: game.fps.shed };
    game.state = 'draft';
    game.noAutoQuality = true;
    game.applySettings();
    ok('a 30 Hz display cap keeps full resolution', capped.scale === 1 && capped.capped > 0, capped);
    ok('a struggling GPU drops resolution first', slow.scale <= 0.61, slow);
    // the scene budget (docs/DESIGN.md, World): swinging over Bryant Park with every nearby tile streamed in
    {
      const p = game.player,
        s = game.world.project(40.7535, -73.9845);
      game.startRoam();
      game.state = 'draft';
      p.reset(s.x, 45, s.z, 0);
      // the budget was set from the swing a 98 m line makes here (the old starter reel); pinned so the vantage stays
      // the same whatever the kit holds
      p.stats.tether = 98.4;
      p.mode = 'air';
      p.vel.set(0, 0, -22);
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
      game.world.update(game.camera.position, 1e9); // the whole ground plan around the camera: lawns, paths, trees, furniture
      game.props.update(game.camera.position); // and the street fixtures in reach
      for (let k = 0; k < 30; k++) game.arch.update(game.camera.position); // and the modelled fire escapes, stoops and plant
      game.render(1 / 60);
      game.render(1 / 60);
      const i = game.pass.sceneInfo;
      ok('swinging over Bryant Park stays inside the scene budget (270 draw calls, 700k triangles)', i.calls <= 270 && i.triangles <= 700000, {
        calls: i.calls,
        tris: i.triangles,
      });
    }
    return out;
  });
  // the performance test: a few seconds of its flight down Broadway (the real main loop running) gives a report to
  // paste, puts the game back in the hub and leaves the save as it was
  {
    const b = await open('autostart&noquality');
    const res = await b.page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      await sleep(800);
      const d = game.save.data;
      d.settings.tutorialDone = true;
      d.world.met ||= {}; // the album of who you've met starts empty on any first visit to the city
      const keep = () => JSON.stringify([d.world, d.landmarks, d.stats, d.level, d.xp]);
      const before = keep();
      const states = new Set();
      const watch = setInterval(() => states.add(game.state), 50);
      const rep = await game.bench.run({ secs: 1 });
      clearInterval(watch);
      await sleep(200);
      return {
        report: !!rep,
        frames: rep && rep.frames,
        text: rep ? rep.text : '',
        states: [...states],
        state: game.state,
        same: keep() === before,
        shown: !!document.querySelector('.screen textarea.code') && document.querySelector('.screen textarea.code').value === (rep && rep.text),
        strip: !!document.getElementById('bench'),
      };
    });
    const errs = b.errors.slice();
    await b.browser.close();
    const text = res.text;
    delete res.text;
    console.log(text);
    rows.push({
      check: 'the performance test flies down Broadway, reports every frame by stretch, and leaves the save as it was',
      pass:
        res.report &&
        res.frames > 10 &&
        res.states.includes('bench') &&
        res.state === 'hub' &&
        res.same &&
        res.shown &&
        !res.strip &&
        /SKYHOOK PERFORMANCE TEST/.test(text) &&
        /Times Square/.test(text) &&
        /Frame interval/.test(text) &&
        !errs.length,
      ...res,
      errs: errs.slice(0, 3),
    });
  }
  let ok = errors.length === 0;
  for (const r of rows) {
    ok = ok && r.pass;
    const { check, pass, ...info } = r;
    console.log((pass ? 'ok   ' : 'FAIL ') + check + '  ' + JSON.stringify(info));
  }
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
  process.exitCode = ok ? 0 : 1;
  await browser.close();
})();
