// Open-world check: what exists in the city, and that every kind of thing can be found or done.
//   node tools/test/world.js          exits non-zero on failure
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open();
  const rows = await page.evaluate(async () => {
    const out = [], ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const g = game, o = g.open, city = world.city;
    g.save.data.settings.tutorialDone = true;
    g.startRoam(); g.state = 'draft';                 // the test steps the simulation itself
    const p = g.player, d = g.save.data.world;
    const idle = { hold: false, steer: 0, lift: 0, events: [] };
    const tick = (secs, inp = idle) => { for (let t = 0; t < secs; t += 1 / 60) { g.step(1 / 60, inp); o.update(1 / 60); } };
    const put = (x, y, z) => { p.reset(x, y, z, 0); p.mode = 'ground'; p.onRoof = y > 2; p.stats = g.run.player.stats; };

    // --- content
    ok('content generated', o.hoods.length === 38 && o.stations.length > 100 && o.parcels.length > 150 && o.summits.length >= 40 && o.jobs.length > 60 && o.cartSpots.length > 40,
      { hoods: o.hoods.length, stations: o.stations.length, parcels: o.parcels.length, summits: o.summits.length, jobs: o.jobs.length, carts: o.cartSpots.length });
    const types = {}; for (const j of o.jobs) types[j.type] = (types[j.type] || 0) + 1;
    ok('all six street job types are placed, and a bridge run at each bridge', Object.keys(types).length === 7 && types.crossing === 5, { types });
    ok('parcels sit on a surface, on land, outside walls', o.parcels.every((q) => world.isLand(q.x, q.z) && Math.abs(q.y - 1.3 - city.heightAt(q.x, q.z)) < 0.01));
    ok('jobs start on a street', o.jobs.every((j) => city.heightAt(j.x, j.z) === 0 && world.isLand(j.x, j.z)));
    ok('every parcel and job belongs to a neighbourhood', o.parcels.every((q) => q.hood) && o.jobs.every((j) => j.hood));
    ok('nothing is placed off Manhattan island (no bridges to the other islands)', o.parcels.every((q) => world.isMainland(q.x, q.z)) && o.jobs.every((j) => world.isMainland(j.x, j.z)) && o.stations.every((q) => world.isMainland(q.x, q.z)) && o.cartSpots.every((q) => world.isMainland(q.x, q.z)));
    {
      // every job can actually start from its own marker (a High Ground job was once placed where no tower qualified)
      const bad = [];
      for (const j of o.jobs) {
        put(j.x, 0.56, j.z);
        if (!g.run.startJob(j)) { bad.push(j.id + ':' + j.type); continue; }
        g.run.finishCall(false, 0, 'test');
      }
      o.jobLock = null;
      ok('every job can start from its marker', bad.length === 0, { bad });
      ok('content ids are position based and unique', new Set(o.parcels.map((q) => q.id)).size === o.parcels.length && new Set(o.jobs.map((q) => q.id)).size === o.jobs.length && o.parcels.every((q) => /^p-?\d+_-?\d+$/.test(q.id)));
    }

    // --- discovery
    tick(0.5);
    ok('entering a neighbourhood discovers it', Object.keys(d.hoods).length >= 1, { hood: o.hood && o.hood.name });
    const q = o.parcels[0]; put(q.x, q.y, q.z); tick(1.0);
    ok('a parcel can be collected', !!d.parcels[q.id]);
    const s = o.summits[0]; put(s.x, s.y + 0.56, s.z); tick(1.0);
    ok('standing on a summit claims it', !!d.summits[s.id], { name: s.name, feet: Math.round(s.y * 3.281) });
    const st = o.stations[60]; put(st.x, 0.56, st.z); tick(1.0);
    ok('passing a station finds it', !!d.stations[st.id], { name: st.name });
    const far = o.stations[5]; o.travelTo(far); tick(0.3);
    ok('fast travel moves the hero', Math.hypot(p.pos.x - far.x, p.pos.z - far.z) < 5, { to: far.name });

    // --- every job type: stand on the marker to start, then finish it
    for (const type of ['delivery', 'rings', 'signals', 'hunt', 'chase', 'climb']) {
      const j = o.jobs.find((x) => x.type === type);
      put(j.x, 0.56, j.z); tick(1.6);
      const started = g.run.state === 'call' && g.run.call && g.run.call.type === type;
      if (started) { tick(0.5); g.run.finishCall(true, 500, 'test'); }
      ok('job: ' + type, started && g.run.state === 'roam' && d.jobs[j.id] && d.jobs[j.id].medal >= 1, { where: j.where, medal: d.jobs[j.id] && d.jobs[j.id].medal });
      tick(0.4);
      if (type === 'climb') { put(j.x, 0.56, j.z); tick(1.6); ok('a finished job waits until you step off its marker', g.run.state === 'roam'); put(j.x + 20, 0.56, j.z); tick(0.2); put(j.x, 0.56, j.z); tick(1.6); const again = g.run.state === 'call'; if (again) g.run.finishCall(false, 0, 'test'); ok('...and can then be replayed', again); tick(0.4); }
    }
    // --- street requests: each kind can begin and resolve
    for (const kind of ['balloon', 'hat', 'cat', 'orders']) {
      if (o.request) o._endRequest(false, true);
      const j = o.jobs[10]; put(j.x + 30, 0.56, j.z); tick(0.2);
      const title = { balloon: 'Runaway balloon', hat: 'Hat in the wind', cat: 'Cat on a roof', orders: 'Lunch orders' }[kind];
      o.request = { kind, title, x: p.pos.x + 2, z: p.pos.z, person: o.crowd.place(p.pos.x + 2, p.pos.z), beacon: g.entities.spawnBeacon(p.pos.x + 2, 0, p.pos.z, 0xf5b83d, 1.6, 9), standT: 0, active: false, timer: 0, got: false, age: 0 };
      tick(1.0);
      const began = o.request && o.request.active;
      const deeds = d.deeds;
      if (began) {
        const r = o.request;
        if (kind === 'orders') { for (const c of r.stops) { put(c.x, c.y + 0.56, c.z); tick(0.2); } }
        else { put(r.item.pos.x, r.item.pos.y, r.item.pos.z); tick(0.4); if (kind === 'cat') { put(r.x, 0.56, r.z); tick(0.3); } }
      }
      ok('request: ' + kind, began && d.deeds === deeds + 1);
    }
    // --- cab surfing: drop onto a moving roof and be carried along
    {
      const j = o.jobs.find((x) => x.hood.name === 'Midtown'); put(j.x, 0.56, j.z);
      for (let i = 0; i < 240; i++) g.traffic.update(1 / 60, p.pos.x, p.pos.z);
      const car = g.traffic.cars.slice().sort((a, b) => Math.hypot(a.x - p.pos.x, a.z - p.pos.z) - Math.hypot(b.x - p.pos.x, b.z - p.pos.z))[0];
      let rode = 0, on = false;
      if (car) {
        p.reset(car.x, 3.2, car.z, 0); p.mode = 'air'; p.vel.set(0, -2, 0);
        const x0 = car.x, z0 = car.z;
        for (let i = 0; i < 90; i++) { g.traffic.update(1 / 60, p.pos.x, p.pos.z); g.step(1 / 60, idle); o.update(1 / 60); on = on || !!p.platform; }
        rode = Math.hypot(car.x - x0, car.z - z0);
        ok('cab surfing carries the hero', on && p.platform && Math.hypot(p.pos.x - car.x, p.pos.z - car.z) < 1.5, { cars: g.traffic.cars.length, rode: Math.round(rode * 10) / 10 });
        g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: ['tap'] }); o.update(1 / 60);
        ok('jumping off a cab works', !p.platform && p.mode === 'air');
      } else ok('cab surfing carries the hero', false, { cars: 0 });
    }
    // --- map and clock
    g.state = 'play'; g.openMap(); g.map.zoom = 0.2; g.map.draw(); g.map._select(null, 0, 0);
    ok('city map opens and draws', g.state === 'map' && g.map.hit.length > 20, { symbols: g.map.hit.length });
    g.closeMap(); g.state = 'draft';
    const n0 = world.env.name; d.clock = 0.85; o._clock(0, true);
    ok('the day turns', world.env.name === 'night' && world.env.uniforms.uNight.value > 0.9, { was: n0, now: world.env.name });
    // --- the bridges: solid, walkable from the street, swingable, and something to collect
    const B = world.bridges, hold = { hold: true, steer: 0, lift: 0, events: [] };
    ok('five bridges stand, with twelve towers to climb', B.list.length === 5 && o.towers.length === 12, { bridges: B.list.map((b) => b.id), towers: o.towers.length });
    const decks = B.list.map((b) => { const a = b.towers[0], c = b.towers[1]; return +city.heightAt((a.x + c.x) / 2, (a.z + c.z) / 2).toFixed(1); });
    ok('every deck is solid out over the river', decks.every((h) => h >= 40 && h <= 66), { decks });
    const walks = B.list.map((b) => {
      // from a few metres up the ramp, hold to run: the hero should reach the first tower without ever leaving the ground
      const dx = b.x1 - b.x0, dz = b.z1 - b.z0, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, need = (b.towers[0].x - b.x0) * ux + (b.towers[0].z - b.z0) * uz - 20;
      p.reset(b.x0 + ux * 8, city.heightAt(b.x0 + ux * 8, b.z0 + uz * 8) + 0.56, b.z0 + uz * 8, Math.atan2(-dx, -dz)); p.mode = 'ground'; p.stats = g.run.player.stats;
      for (let k = 0; k < 20; k++) g.step(1 / 60, idle);
      let along = 0, flew = false;
      for (let t = 0; t < 120 && along < need; t += 1 / 60) { g.step(1 / 60, hold); flew = flew || p.mode !== 'ground'; along = (p.pos.x - b.x0) * ux + (p.pos.z - b.z0) * uz; }
      return { id: b.id, reached: along >= need, flew, y: +p.pos.y.toFixed(1) };
    });
    ok('each bridge can be walked from its ramp to its first tower', walks.every((w) => w.reached && !w.flew && w.y > 38), { walks });
    const catches = B.list.map((b) => {
      const dx = b.x1 - b.x0, dz = b.z1 - b.z0, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, tw = b.towers[0];
      p.reset(tw.x - ux * 70, city.heightAt(tw.x - ux * 70, tw.z - uz * 70) + 14, tw.z - uz * 70, Math.atan2(-dx, -dz)); p.mode = 'air'; p.vel.set(ux * 18, 0, uz * 18);
      let sw = false; for (let k = 0; k < 150; k++) { g.step(1 / 60, hold); sw = sw || p.mode === 'swing'; }
      return sw;
    });
    ok('a line catches every bridge', catches.every(Boolean), { catches });
    const tw = o.towers[0], tw2 = o.towers[1], c0 = g.save.data.coins;
    put(tw.x, tw.y + 0.56, tw.z); tick(0.8); const first = !!d.towers[tw.id];
    put(tw2.x, tw2.y + 0.56, tw2.z); tick(0.8);
    ok('standing on a bridge tower claims it, and both claim the bridge', first && d.towers[tw2.id] && g.save.data.coins - c0 >= 300, { towers: Object.keys(d.towers).length, tips: g.save.data.coins - c0 });
    for (const t of o.towers) { put(t.x, t.y + 0.56, t.z); tick(0.6); }
    ok('all twelve towers can be reached and claimed (none lies outside the world\'s edge)', Object.keys(d.towers).length === 12, { claimed: Object.keys(d.towers).length });
    g.run.stat.time = 10; put(tw.x, tw.y + 0.56, tw.z); for (let k = 0; k < 40; k++) g._landmarks(1 / 60);
    ok('the bridge has its own postcard', !!g.save.data.landmarks.brooklynbr);
    // --- a bridge run: past both towers to the far end, for a medal
    if (g.run.call) g.run.finishCall(false, 0, 'x');
    const bj = o.jobs.find((j) => j.id === 'jb_brooklyn'), bb = B.list[0];
    put(bj.x, 0.56, bj.z); tick(0.3); o._startJob(bj);
    const cc = g.run.call, gates = cc ? cc.gates.length : 0;
    for (const gt of (cc ? cc.gates : [])) { put(gt.x, gt.y + 0.56, gt.z); tick(0.4); }
    ok('a bridge run goes past both towers to the far end and pays a medal', gates === 3 && !g.run.call && (d.jobs[bj.id] || {}).medal >= 1, { gates, medal: (d.jobs[bj.id] || {}).medal });
    // --- traffic on the nearest bridge's deck
    const mid = { x: (bb.towers[0].x + bb.towers[1].x) / 2, z: (bb.towers[0].z + bb.towers[1].z) / 2 };
    for (let i = 0; i < 900; i++) g.traffic.update(1 / 30, bb.towers[0].x, bb.towers[0].z);
    const deckCars = g.traffic.cars.filter((c) => c.deck);
    ok('cars cross the nearest bridge at deck height', deckCars.length >= 6 && deckCars.every((c) => c.deck === bb) && deckCars.filter((c) => c.y > 30).length >= 3, { cars: deckCars.length, onDeck: deckCars.filter((c) => c.y > 30).length });
    // --- landmarks with their own shapes, and the inks hidden on them
    const M = world.monuments, arch = M.byId.wsq;
    ok('the landmarks have their shapes', M.list.length >= 18 && M.list.every((q) => q.top > 10) && city.heightAt(arch.x, arch.z) > 20 && city.heightAt(arch.x + 2, arch.z) > 20, { monuments: M.list.length, archTop: +city.heightAt(arch.x, arch.z).toFixed(1) });
    ok('the Statue of Liberty stands in the harbour as scenery', M.byId.liberty.scenery && M.byId.liberty.top > 90 && !world.isMainland(M.byId.liberty.x, M.byId.liberty.z),
      { top: Math.round(M.byId.liberty.top), scenery: M.byId.liberty.scenery, mainland: world.isMainland(M.byId.liberty.x, M.byId.liberty.z) });
    const inks = await import('/src/game/inks.js'), sv = g.save.data, found = [];
    for (const k of o.inks) {
      world.render.warm(k.x, k.z, 300);
      put(k.x, city.heightAt(k.x, k.z) + 0.56, k.z); tick(1.2);
      if (sv.inks[k.id] && p.mode === 'ground') found.push(k.id);
    }
    ok('ten line inks are hidden, each somewhere the hero can stand and pick it up', o.inks.length === 10 && found.length === 10 && o.inks.filter((k) => k.y > 20).length >= 6, { found: found.length, high: o.inks.filter((k) => k.y > 20).length });
    const last = inks.INK_BY_ID[sv.ink];
    ok('a found ink is worn at once and recolours the line', last && '#' + g.avatar.ropeColor.getHexString() === last.color && (g.avatar.setInk(null), '#' + g.avatar.ropeColor.getHexString() !== last.color), { ink: sv.ink });
    // --- said with chips and the location plate, not with message cards
    g.hud.toastQ.length = 0; g.hud.lastChip = '';
    const pq = o.parcels.find((q) => !d.parcels[q.id]); world.render.warm(pq.x, pq.z, 300);
    put(pq.x, pq.y - 0.74, pq.z); tick(0.8);
    ok('finding a parcel shows a tally, not a message', d.parcels[pq.id] && /^\d+\/\d+$/.test(g.hud.lastChip) && g.hud.toastQ.length === 0 && !g.hud.toastEl.classList.contains('on'), { chip: g.hud.lastChip });
    const hd = o.hood, bar = g.hud.locBar;
    ok('the location plate carries the neighbourhood\'s progress', hd && bar.style.display !== 'none' && parseInt(bar.firstChild.style.width, 10) === Math.round((o.hoodProgress(hd).have / o.hoodProgress(hd).total) * 100), { hood: hd && hd.name, bar: bar.firstChild.style.width });
    ok('tips are whole numbers', Number.isInteger(g.save.data.coins), { coins: g.save.data.coins });
    // --- neighbourhood stamps
    const small = o.hoods.filter((q) => !q.park).map((q) => ({ q, n: o.hoodProgress(q).total })).filter((e) => e.n > 0).sort((a, b) => a.n - b.n)[0].q;
    d.hoods[small.id] = 1;
    for (const k of small.items.parcels) d.parcels[k.id] = 1;
    for (const k of small.items.jobs) d.jobs[k.id] = { medal: 1, runs: 1 };
    for (const k of small.items.stations) d.stations[k.id] = 1;
    for (const k of small.items.summits) d.summits[k.id] = 1;
    for (const k of small.items.cards) g.save.data.landmarks[k.id] = 1;
    const before = Object.keys(d.stamps).length; o._milestones(); const after = Object.keys(d.stamps).length; o._milestones();
    ok('a neighbourhood with everything found is stamped complete, once', before === 0 && after === 1 && Object.keys(d.stamps).length === 1 && o.hoodProgress(small).stamped, { hood: small.name });
    const filed = o.hoods.reduce((a, q) => a + o.hoodProgress(q).total, 0);
    ok('nearly everything in the city belongs to a neighbourhood', filed > (o.parcels.length + o.jobs.length + o.stations.length + o.summits.length) * 0.9, { filed });
    const pr = o.progress();
    ok('progress adds up', pr.pct > 0 && pr.pct < 1, { explored: Math.round(pr.pct * 1000) / 10 + '%' });
    return out;
  });
  let ok = errors.length === 0;
  for (const r of rows) { ok = ok && r.pass; const { check, pass, ...info } = r; console.log((pass ? 'ok   ' : 'FAIL ') + check + (Object.keys(info).length ? '  ' + JSON.stringify(info) : '')); }
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 6));
  process.exitCode = ok ? 0 : 1;
  await browser.close();
})();
