// Audio engine checks: scenes, the open-city rotation, the job swell, request races,
// decoded-track eviction and staying quiet while suspended.
//   node tools/test/audio.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open('autostart&noquality', { launch: { args: ['--autoplay-policy=no-user-gesture-required'] } });
  const rows = await page.evaluate(async () => {
    const out = [],
      ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const a = game.audio,
      sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (fn, ms = 8000) => {
      const t0 = performance.now();
      while (!fn() && performance.now() - t0 < ms) await sleep(50);
      return fn();
    };
    a.init();
    await a.ctx.resume();
    await until(() => a.live);
    ok('the audio context runs', a.live, { state: a.ctx.state });
    game.update = () => {};
    game.render = () => {}; // drive the engine by hand
    const info = (o = {}) => ({ alt: 0, night: 0, job: false, active: true, ...o });
    a.setScene('menu');
    await until(() => a.current && a.current.name === 'menu');
    ok('the hub plays the menu track', a.current && a.current.name === 'menu');
    // the open city starts straight into a track
    a.setScene('roam');
    a.tick(0.016, info());
    await until(() => a.current && a.current.name !== 'menu');
    const first = a.current && a.current.name;
    ok('arriving in the city starts a roam track', first === 'action1' || first === 'action2', { first });
    // near the end of its second pass it fades out and the city gets a quiet stretch
    a.current.started -= a.current.dur * 2;
    a.tick(0.016, info());
    ok('a roam track fades out after two passes', a.currentName === null && a.roam.gap > 20, { gap: a.roam && +a.roam.gap.toFixed(1) });
    // a street job swells into action music, finishing one settles back to quiet
    a.tick(0.016, info({ job: true }));
    await until(() => a.current && a.current.name === a.currentName);
    const jobTrack = a.currentName;
    a.tick(0.016, info({ job: false }));
    ok('a street job brings in action music, then lets it go', /^action/.test(jobTrack || '') && a.currentName === null && a.roam.gap === 8, { jobTrack });
    // after the gap the next track comes in, preloaded, and it is not the same one twice in a row
    a.roam.gap = 5;
    a.tick(0.016, info());
    const pre = a.preload;
    await sleep(600);
    a.roam.gap = 0;
    a.tick(0.016, info());
    await until(() => a.current && a.current.name === a.currentName);
    ok('the next track is decoded ahead and differs from the last', !!pre && a.currentName === pre && pre !== jobTrack, {
      pre,
      now: a.currentName,
      last: jobTrack,
    });
    // at night the rotation leans on the calmer list
    a.current.started -= a.current.dur * 2;
    a.tick(0.016, info({ night: 1 }));
    a.roam.gap = 0;
    a.roam.last = 'action1';
    a.tick(0.016, info({ night: 1 }));
    ok('nights rotate through the calmer list', a.currentName === 'menu', { night: a.currentName });
    // rapid requests: the newest one wins and only one track plays
    a.setScene('shift', { track: 'action1' });
    a.music('boss');
    a.music(null);
    a.music('action2');
    await sleep(2500);
    const playing = a.current ? a.current.name : null;
    ok('rapid music requests settle on the newest', playing === 'action2' && a.currentName === 'action2', { playing });
    ok('only the tracks in use stay decoded', Object.keys(a.musicBuffers).length <= 2, { decoded: Object.keys(a.musicBuffers) });
    // suspended: per-frame automation is skipped (nothing piles up on the timeline)
    await a.ctx.suspend();
    let threw = null;
    try {
      a.wind(40, true);
      a.strain(2);
      a.tick(0.016, info());
    } catch (e) {
      threw = e.message;
    }
    ok('suspended audio skips per-frame automation', !a.live && !threw, { threw });
    a.resume();
    await until(() => a.live);
    ok('resume brings it back', a.live);
    // a horn goes off now and then near the street, never far above it
    let horns = 0;
    const h = a._horn.bind(a);
    a._horn = (l) => {
      horns++;
      h(l);
    };
    a.hornT = 0;
    a.tick(0.016, info({ alt: 10 }));
    a.hornT = 0;
    a.tick(0.016, info({ alt: 300 }));
    ok('horns sound near the street only', horns === 1, { horns });
    return out;
  });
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
