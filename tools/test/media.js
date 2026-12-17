// A medium per district (src/world/media.js, src/player/mediumpass.js): the district map covers every
// neighbourhood once, districts meet in soft bands, the hero reads at 3:1 or better against every medium at
// four hours of the day, nothing flashes more than three times a second, quiet ground stays quiet, and what
// belongs to the comic (the hero, markers, lettering) is left in the comic print.
//   node tools/test/media.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open('autostart&noquality');
  const rows = await page.evaluate(async () => {
    const out = [], ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const { MEDIA, QUIET } = await import('./src/world/media.js');
    const { CHAPTERS } = await import('./src/game/chapters.js');
    const THREE = await import('three');
    const map = world.media, places = world.places;
    // --- the district map
    const seen = {};
    for (const m of MEDIA) for (const h of m.hoods) seen[h] = (seen[h] || 0) + 1;
    const ids = places.hoods.map((h) => h.id);
    ok('every neighbourhood is printed in exactly one medium', ids.every((id) => seen[id] === 1) && Object.keys(seen).length === ids.length && map.unmapped.length === 0,
      { hoods: ids.length, unmapped: map.unmapped, twice: Object.keys(seen).filter((k) => seen[k] > 1) });
    const want = { fidi: 'engraved', downtown: 'photocopy', chelsea: 'silkscreen', midtown: 'neon', uptown: 'picture', harlem: 'relief' };
    const centres = CHAPTERS.filter((c) => want[c.id]).map((c) => { const q = world.project(c.lat, c.lon); return [c.id, MEDIA[map.mediumAt(q.x, q.z)].id]; });
    ok("each district's centre is in its own medium", centres.length === 6 && centres.every(([id, m]) => want[id] === m), { centres: Object.fromEntries(centres) });
    ok('the locals are drawn on threes in the Engraved Note and the Photocopy, on twos elsewhere', MEDIA.map((m) => m.rate).join() === '8,8,12,12,12,12');
    ok('each district has its collectable sets', MEDIA.map((m) => m.sets.reduce((a, s) => a + s.n, 0)).join() === '32,36,38,44,43,47');
    // Broadway, the Battery to Inwood: weights always sum to one, change smoothly, and the media come in order
    const BW = [[40.7049, -74.0137], [40.7074, -74.0113], [40.7142, -74.0063], [40.7190, -74.0020], [40.7253, -73.9970], [40.7352, -73.9908], [40.7414, -73.9894],
      [40.7497, -73.9877], [40.7570, -73.9858], [40.7681, -73.9819], [40.7785, -73.9818], [40.7937, -73.9722], [40.8016, -73.9668], [40.8155, -73.9586],
      [40.8263, -73.9503], [40.8406, -73.9395], [40.8496, -73.9336], [40.8657, -73.9264], [40.8728, -73.9123]].map(([a, b]) => world.project(a, b));
    let maxStep = 0, maxSumErr = 0, prev = null, seq = [], dist = 0;
    for (let i = 0; i + 1 < BW.length; i++) {
      const a = BW[i], b = BW[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = 0; s < L; s += 10) {
        const x = a.x + ((b.x - a.x) * s) / L, z = a.z + ((b.z - a.z) * s) / L, w = map.weights(x, z);
        maxSumErr = Math.max(maxSumErr, Math.abs(w.reduce((p, q) => p + q, 0) - 1));
        if (prev) maxStep = Math.max(maxStep, ...w.map((v, k) => Math.abs(v - prev[k])));
        prev = w; dist += 10;
        const top = w.indexOf(Math.max(...w));
        if (seq[seq.length - 1] !== top) seq.push(top);
      }
    }
    ok('along Broadway the weights sum to one and never jump (soft bands, no hard edges)', maxSumErr < 0.02 && maxStep < 0.12, { km: (dist / 1000).toFixed(1), maxStep: +maxStep.toFixed(3), maxSumErr: +maxSumErr.toFixed(3) });
    ok('along Broadway the media come in order, the Battery to Inwood', seq.join() === '0,1,2,3,4,5', { seq: seq.map((k) => MEDIA[k].id) });
    const bytes = (map.texA.image.data.length + map.texB.image.data.length);
    ok('the district map is small (two textures, built at load, nothing downloaded)', bytes < 2.5e6, { kb: Math.round(bytes / 1024), size: map.W + 'x' + map.H });

    // --- in the picture
    game.save.data.settings.tutorialDone = true; game.startRoam(); game.state = 'draft';
    const p = game.player, r = game.renderer, gl = r.getContext(), mp = game.misprint, env = world.env;
    game.save.data.settings.print = true; game.save.data.settings.media = true; game.save.data.settings.motion = 'full'; game.applySettings();
    const run = (secs, inp) => { for (let t = 0; t < secs; t += 1 / 60) { game.step(1 / 60, inp); game.open.update(1 / 60); game.avatar.update(1 / 60); game.cam.update(1 / 60); } };
    const HOLD = { hold: true, steer: 0, lift: 0, events: [] };
    const place = (lat, lon, y, heading) => { const q = world.project(lat, lon); p.reset(q.x, y, q.z, heading); p.heading = heading; p.mode = 'air'; p.vel.set(-Math.sin(heading) * 22, 0, -Math.cos(heading) * 22); game.cam.snap(); };
    const clock = (k) => { game.save.data.world.clock = k; game.open._clock(0, true); };
    const frame = () => {
      game.update(1 / 60); game.render(1 / 60);
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(W * H * 4), mask = new Uint8Array(mp.rt.width * mp.rt.height * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      r.readRenderTargetPixels(mp.rt, 0, 0, mp.rt.width, mp.rt.height, mask);
      return { W, H, px, mask };
    };
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const lumAt = (f, i) => 0.2126 * lin(f.px[i * 4]) + 0.7152 * lin(f.px[i * 4 + 1]) + 0.0722 * lin(f.px[i * 4 + 2]);
    // the hero's edge against what is just outside it: median contrast ratio over the silhouette (inside the hero's own
    // screen box, so sparks and markers, which also stay in the comic print, do not count)
    const box = new THREE.Box3(), cv = new THREE.Vector3();
    const heroRect = (W, H) => {
      box.setFromObject(game.avatar.rig.model);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let i = 0; i < 8; i++) {
        cv.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(game.camera);
        const x = (cv.x * 0.5 + 0.5) * W, y = (cv.y * 0.5 + 0.5) * H;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      return [x0 - 4, y0 - 4, x1 + 4, y1 + 4];
    };
    const heroContrast = (f) => {
      const { W, H, mask } = f, [rx0, ry0, rx1, ry1] = heroRect(W, H);
      const hero = (x, y) => x >= rx0 && y >= ry0 && x <= rx1 && y <= ry1 && x >= 0 && y >= 0 && x < W && y < H && mask[(y * W + x) * 4 + 3] < 100;
      let cx = 0, cy = 0, n = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (hero(x, y)) { cx += x; cy += y; n++; }
      if (n < 60) return { n };
      cx /= n; cy /= n;
      const ratios = [];
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        if (!hero(x, y) || (hero(x + 1, y) && hero(x - 1, y) && hero(x, y + 1) && hero(x, y - 1))) continue;
        const dx = x - cx, dy = y - cy, dl = Math.hypot(dx, dy) || 1, ox = Math.round(x + (dx / dl) * 2), oy = Math.round(y + (dy / dl) * 2);
        if (hero(ox, oy) || ox < 0 || oy < 0 || ox >= W || oy >= H) continue;
        const a = lumAt(f, y * W + x), b = lumAt(f, oy * W + ox);
        ratios.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
      }
      ratios.sort((a, b) => a - b);
      return { n, edge: ratios.length, median: ratios[ratios.length >> 1] || 0 };
    };
    const SPOTS = { fidi: [40.7075, -74.0085, 0.9], downtown: [40.7236, -73.9985, 0.3], chelsea: [40.7450, -74.0010, 0.5], midtown: [40.7570, -73.9860, 0.2], uptown: [40.7800, -73.9790, 0.3], harlem: [40.8110, -73.9450, 0.4] };
    const HOURS = { morning: 0.05, day: 0.3, golden: 0.56, night: 0.86 };
    const worst = {};
    let low = [];
    const quietFx = () => { game.letters.clear(); game.entities.fx.mesh.visible = false; for (const k of ['rings', 'cracks', 'stars']) for (const d of game.decals[k]) d.m.visible = false; };
    for (const [d, [lat, lon, hd]] of Object.entries(SPOTS)) for (const [hn, k] of Object.entries(HOURS)) {
      clock(k); place(lat, lon, 70, hd); run(0.8, HOLD); quietFx();
      const c = heroContrast(frame());
      worst[d] = Math.min(worst[d] ?? 99, +(c.median || 0).toFixed(2));
      if (!(c.median >= 3)) low.push(d + '@' + hn + ':' + (c.median || 0).toFixed(2) + (c.n < 60 ? '(hero not on screen)' : ''));
    }
    ok('the hero reads at 3:1 or better against every medium at four hours', low.length === 0, { worstByDistrict: worst, low });
    // the mask: the hero and the markers are left alone, the city is reprinted
    clock(0.3); place(...SPOTS.midtown.slice(0, 2), 60, 0.2); run(1.0, HOLD);
    const f = frame();
    let heroPx = 0, cityPx = 0;
    for (let i = 0; i < f.mask.length / 4; i++) { if (f.mask[i * 4 + 3] < 100) heroPx++; else if (f.mask[i * 4 + 3] > 250) cityPx++; }
    ok('the hero is kept in the comic print; the city is reprinted', heroPx > 200 && cityPx > f.mask.length / 4 * 0.8, { heroPx, cityShare: +(cityPx / (f.mask.length / 4)).toFixed(3) });
    // no large-area flashing: the mean brightness of each sixteenth of the screen, frame by frame, for one second
    const flashes = (setup) => {
      setup(); run(0.6, HOLD); game.state = 'draft';
      const G = 4, series = [];
      for (let k = 0; k < 60; k++) {
        env.update(1 / 60, game.camera); const fr = frame(), cells = new Array(G * G).fill(0), cnt = new Array(G * G).fill(0);
        for (let y = 0; y < fr.H; y += 3) for (let x = 0; x < fr.W; x += 3) { const c = Math.min(G - 1, Math.floor((x / fr.W) * G)) + G * Math.min(G - 1, Math.floor((y / fr.H) * G)); cells[c] += lumAt(fr, y * fr.W + x); cnt[c]++; }
        series.push(cells.map((v, i) => v / cnt[i]));
      }
      let most = 0;
      for (let c = 0; c < G * G; c++) {
        let n = 0, last = 0;
        for (let k = 1; k < series.length; k++) { const dlt = series[k][c] - series[k - 1][c]; if (Math.abs(dlt) > 0.1) { if (last && Math.sign(dlt) !== last) n++; last = Math.sign(dlt); } }
        most = Math.max(most, n);
      }
      return most;
    };
    const fNeon = flashes(() => { clock(0.86); place(...SPOTS.midtown.slice(0, 2), 60, 0.2); });
    const fCopy = flashes(() => { clock(0.3); place(...SPOTS.downtown.slice(0, 2), 60, 0.3); });
    ok('no part of the screen flashes more than three times a second (neon at night, photocopy grain)', fNeon <= 3 && fCopy <= 3, { neon: fNeon, photocopy: fCopy });
    // reduced motion: the grain holds still
    game.save.data.settings.motion = 'reduced'; game.applySettings();
    const boils = new Set(); for (let k = 0; k < 20; k++) { game.render(1 / 60); boils.add(mp.mat.uniforms.uBoilM.value); }
    ok('with reduced motion the media do not boil', mp.still && boils.size === 1 && boils.has(0), { values: [...boils] });
    game.save.data.settings.motion = 'full'; game.applySettings();
    // the setting turns the media off; the clean look keeps the district as inks
    game.save.data.settings.media = false; game.applySettings();
    ok('the setting turns the media off', env.uniforms.uMedia.value === 0);
    game.save.data.settings.media = true; game.save.data.settings.print = false; game.applySettings();
    const inkAt = (lat, lon) => { const q = world.project(lat, lon); p.pos.set(q.x, 60, q.z); game.render(1 / 60); return env.uniforms.uLit.value.getHexString() + env.uniforms.uDeep.value.getHexString(); };
    clock(0.3); env.set('day');
    const a = inkAt(...SPOTS.fidi.slice(0, 2)), bb = inkAt(...SPOTS.chelsea.slice(0, 2));
    ok('the clean look still re-inks the city by district', a !== bb, { fidi: a, chelsea: bb });
    game.save.data.settings.print = true; game.applySettings(); game.render(1 / 60);
    // quiet ground
    const o = game.open, nearQuiet = (list) => list.filter((q) => QUIET.some((z) => { const c = world.project(z.lat, z.lon); return Math.hypot(q.x - c.x, q.z - c.z) < z.r + 10; }));
    const placed = [...nearQuiet(o.parcels), ...nearQuiet(o.jobs), ...nearQuiet(o.summits), ...nearQuiet(o.cartSpots)];
    const mem = world.project(40.7115, -74.0134), qw = map.quietW[Math.floor((mem.z - map.z0) / 30) * map.W + Math.floor((mem.x - map.x0) / 30)];
    ok('quiet ground (memorials, burial grounds): nothing to find, take or race is placed there', placed.length === 0 && qw > 0.9, { placed: placed.length, memorialQuiet: +qw.toFixed(2) });
    const L = game.letters; L.on = true; L.cd = 0; L.wordCd = {};
    const before = L.live.length; L.sfx('release', { x: mem.x, y: 20, z: mem.z, clone() { return this; } });
    ok('no sound words are lettered over quiet ground', L.live.length === before);
    for (let i = 0; i < 40; i++) { game.step(1 / 60, HOLD); game.render(1 / 60); }
    return out;
  });
  let fail = 0;
  for (const r of rows) { const { check, pass, ...info } = r; if (!pass) fail++; console.log((pass ? 'ok  ' : 'FAIL') + ' ' + check + (Object.keys(info).length ? '  ' + JSON.stringify(info) : '')); }
  const errs = errors.filter((e) => !/favicon/.test(e));
  if (errs.length) { fail++; console.log('FAIL page errors', errs.slice(0, 5)); }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
