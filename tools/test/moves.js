// Movement regressions: each check is a bug that was found and fixed.
//   node tools/test/moves.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open();
  const rows = await page.evaluate(async () => {
    const out = [], ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    game.save.data.settings.tutorialDone = true; game.startRoam(); game.state = 'draft';
    const p = game.player, city = world.city, ev = [];
    for (const k of ['attach', 'release', 'detach', 'land', 'ledge']) p.on(k, () => ev.push(k));
    const I = (o = {}) => ({ hold: !!o.hold, steer: o.steer || 0, lift: 0, events: o.events || [] });
    const run = (secs, o = {}, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) game.step(dt, I(o)); };
    const street = (lat, lon) => { const q = world.project(lat, lon), s = world.streets.nearest(q.x, q.z, 150); return { s, h: Math.atan2(-s.dx, -s.dz) }; };

    // 1. bumping the underside of an overhang must not cancel every later jump
    const probe = { ceil: true };
    city.collide(new THREE.Vector3(0, 400, 0), 0.55, 0, probe);
    ok('a collision check clears the ceiling flag', probe.ceil === false);
    let over = null;
    for (const pr of city.prisms) { if (pr.y0 > 3 && pr.y0 < 20) { over = pr; break; } }
    const { s: st, h: sh } = street(40.7480, -73.9890);
    p.reset(st.x, 0.56, st.z, sh); p.mode = 'ground'; run(0.2); run(1 / 60, { events: ['boost'] });
    let peak0 = 0; for (let t = 0; t < 1.2; t += 1 / 60) { game.step(1 / 60, I()); peak0 = Math.max(peak0, p.pos.y); }
    if (over) { p.reset(over.cx, over.y0 - 0.7, over.cz, 0); p.mode = 'air'; p.vel.set(0, 12, 0); run(0.3); }
    else { p.reset(st.x, 0.56, st.z, sh); city.collide(p.pos, 0.55, 0, { ceil: true }); }
    p.reset(st.x, 0.56, st.z, sh); p.mode = 'ground'; run(0.2); run(1 / 60, { events: ['boost'] });
    let peak1 = 0; for (let t = 0; t < 1.2; t += 1 / 60) { game.step(1 / 60, I()); peak1 = Math.max(peak1, p.pos.y); }
    ok('jumping still works after bumping an overhang', peak1 > peak0 * 0.9, { jump: +(peak0 - 0.56).toFixed(2), after: +(peak1 - 0.56).toFixed(2) });

    // 2. sprinting over a small step down stays on the ground and fires no line
    let step = null;
    const q0 = world.project(40.7505, -73.9940);
    for (let i = 0; i < 4000 && !step; i++) {
      const x = q0.x + (Math.random() - 0.5) * 1400, z = q0.z + (Math.random() - 0.5) * 1400, a = city.heightAt(x, z);
      if (a < 8 || a > 80) continue;
      for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const b = city.heightAt(x + dx * 2.2, z + dz * 2.2), b2 = city.heightAt(x + dx * 6, z + dz * 6);
        if (a - b > 0.4 && a - b < 1.1 && b2 === b && city.heightAt(x - dx * 6, z - dz * 6) === a && city.heightAt(x - dx * 12, z - dz * 12) === a) { step = { x: x - dx * 12, z: z - dz * 12, y: a, dx, dz, drop: a - b }; break; }
      }
    }
    if (step) {
      p.reset(step.x, step.y + 0.56, step.z, Math.atan2(-step.dx, -step.dz)); p.mode = 'ground'; p.onRoof = true;
      ev.length = 0; run(1.4, { hold: true });
      ok('sprinting over a small step down keeps you on the roof', p.mode === 'ground' && !ev.includes('attach'), { drop: +step.drop.toFixed(2), mode: p.mode, events: [...new Set(ev)] });
    } else ok('sprinting over a small step down keeps you on the roof', false, { note: 'no step found' });

    // 3. landing mid-run keeps the run going
    const roof = game.spawnPoint(40.7440, -73.9990);
    p.reset(roof.x, roof.y + 2, roof.z, 0); p.mode = 'air'; p.vel.set(0, -6, -22);
    run(0.5, { hold: true });
    const held = p.mode === 'ground' ? Math.hypot(p.vel.x, p.vel.z) : -1;
    p.reset(roof.x, roof.y + 2, roof.z, 0); p.mode = 'air'; p.vel.set(0, -6, -22);
    run(0.12); run(0.3);
    const free = p.mode === 'ground' ? Math.hypot(p.vel.x, p.vel.z) : -1;
    ok('landing mid-run keeps your speed', held > 12 && free >= 0, { holdingAfter: +held.toFixed(1), lettingGoAfter: +free.toFixed(1) });

    // 4. a tap in the air takes back the line it fired, with no release kick or sound
    const { s: av, h: ah } = street(40.7535, -73.9845);
    p.reset(av.x, 40, av.z, ah); p.mode = 'air'; p.vel.set(-Math.sin(ah) * 20, 0, -Math.cos(ah) * 20);
    run(0.3); ev.length = 0;
    run(0.1, { hold: true });
    const attached = p.mode === 'swing', sp0 = p.vel.length();
    game.step(1 / 60, I({ events: ['cancel', 'tap'] }));
    ok('a tap takes back the line it fired (no release kick or sound)', attached && p.mode !== 'swing' && !ev.includes('release') && ev.includes('detach'), { attached, mode: p.mode, events: ev.slice() });

    // 5. resuming from a pause mid-swing does not hand out a free release
    p.reset(av.x, 40, av.z, ah); p.mode = 'air'; p.vel.set(-Math.sin(ah) * 20, 0, -Math.cos(ah) * 20);
    run(0.3); run(0.6, { hold: true }); ev.length = 0;
    p.holdGrace = true; run(1 / 60);
    ok('a pause mid-swing does not release the line', p.mode === 'swing' && !ev.includes('release'), { mode: p.mode });

    // 6. the same swing travels the same way at 30, 60 and 120 fps
    const res = [];
    for (const fps of [30, 60, 120]) {
      p.reset(av.x, 40, av.z, ah); p.mode = 'air'; p.vel.set(-Math.sin(ah) * 20, 0, -Math.cos(ah) * 20);
      const x0 = p.pos.x, z0 = p.pos.z; let top = 0;
      for (let t = 0; t < 6; t += 1 / fps) { game.step(1 / fps, I({ hold: (t % 2) < 1.6 })); top = Math.max(top, p.speed); }
      res.push({ fps, dist: Math.round(Math.hypot(p.pos.x - x0, p.pos.z - z0)), top: Math.round(top) });
    }
    const d = res.map((r) => r.dist), spread = (Math.max(...d) - Math.min(...d)) / Math.max(...d);
    ok('a swing feels the same at 30, 60 and 120 fps', spread < 0.1, { res, spread: +spread.toFixed(3) });

    // 7. climbing a wall all the way up vaults you onto the roof (at every frame rate, since the top-out band is thin)
    const climbs = [], pushes = [];
    let tried = 0;
    for (const pr of city.prisms) {
      if (climbs.length >= 8 || tried > 4000) break;
      if (pr.y1 < 30 || pr.y1 > 90 || pr.y0 > 0.5 || pr.n < 4) continue;
      tried++;
      const ax = pr.pts[0], az = pr.pts[1], bx = pr.pts[2], bz = pr.pts[3], L = Math.hypot(bx - ax, bz - az);
      if (L < 14) continue;
      let nx = (bz - az) / L, nz = -(bx - ax) / L;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (city.heightAt(mx + nx * 2, mz + nz * 2) > 0) { nx = -nx; nz = -nz; }
      if (city.heightAt(mx + nx * 5, mz + nz * 5) > 0 || city.heightAt(mx + nx * 1.2, mz + nz * 1.2) > 0 || Math.abs(city.heightAt(mx - nx * 3, mz - nz * 3) - pr.y1) > 0.3) continue;
      if (city.heightAt(mx + nx * 3, mz + nz * 3) > 0 || city.heightAt(mx + nx * 5 + nz * 1.5, mz + nz * 5 - nx * 1.5) > 0 || city.heightAt(mx + nx * 5 - nz * 1.5, mz + nz * 5 + nx * 1.5) > 0) continue;
      for (const fps of [60, 144]) {
        p.reset(mx + nx * 5, 0.56, mz + nz * 5, Math.atan2(nx, nz)); p.mode = 'ground'; p.vel.set(-nx * 9, 0, -nz * 9);
        for (let t = 0; t < (pr.y1 / 12 + 4); t += 1 / fps) { game.step(1 / fps, I({ hold: true })); if (p.mode === 'ground' && p.pos.y > pr.y1) break; }
        climbs.push({ top: +pr.y1.toFixed(1), fps, onRoof: p.mode === 'ground' && p.pos.y > pr.y1 - 0.1 });
        // and from a standstill right against the wall, a held press climbs it (contact flickers between substeps)
        p.reset(mx + nx * 1.2, 0.56, mz + nz * 1.2, Math.atan2(nx, nz)); p.mode = 'ground'; p.vel.set(0, 0, 0);
        let up = false;
        for (let t = 0; t < 1.5 && !up; t += 1 / fps) { game.step(1 / fps, I({ hold: true })); up = p.mode === 'wall'; }
        pushes.push({ fps, climbed: up });
      }
    }
    ok('climbing a wall to the top lands you on the roof', climbs.length >= 4 && climbs.every((c) => c.onRoof), { climbs });
    ok('pressing into a wall from a standstill climbs it', pushes.length >= 4 && pushes.every((c) => c.climbed), { stuck: pushes.filter((c) => !c.climbed).length, of: pushes.length });

    // 8. gestures through the real input: taps, slow flicks, flick then hold
    const inp = game.input, cv = game.renderer.domElement, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const pe = (type, x, y, id = 7) => cv.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    // headless rendering is slow enough to stretch a 140 ms tap past the tap window: pause the loop while timing gestures
    const upd = game.update, ren = game.render; game.update = () => {}; game.render = () => {};
    game.state = 'draft'; inp.enabled = true; inp.reset();
    const gesture = async (steps) => { inp.reset(); inp.take(); let held = false; const got = []; for (const [type, x, y, wait] of steps) { if (type) pe(type, x, y); await sleep(wait); inp.update(); held = held || inp.hold; got.push(...inp.take()); } return { held, got }; };
    const tap = await gesture([['pointerdown', 200, 500, 70], [null, 0, 0, 70], ['pointerup', 200, 500, 20]]);
    ok('a 140 ms tap is a tap (any line it started is taken back)', tap.got.includes('tap'), tap);
    const slow = []; for (let i = 1; i <= 9; i++) slow.push(['pointermove', 200, 500 - i * 10, 10]);
    const flick = await gesture([['pointerdown', 200, 500, 8], ...slow, ['pointerup', 200, 410, 20]]);
    ok('a slow flick up is a boost, not a hold', flick.got.includes('boost') && !flick.held, flick);
    const dn = []; for (let i = 1; i <= 6; i++) dn.push(['pointermove', 200, 520 + i * 12, 8]);
    const keep = await gesture([['pointerdown', 200, 520, 8], ...dn, [null, 0, 0, 420], ['pointerup', 200, 592, 10]]);
    ok('flick down then keep holding becomes a hold', keep.got.includes('dive') && keep.held, keep);
    const steer = []; for (let i = 1; i <= 8; i++) steer.push(['pointermove', 200 + i * 14, 500 - i * 4, 8]);
    const drag = await gesture([['pointerdown', 200, 500, 30], ...steer, [null, 0, 0, 100], ['pointerup', 312, 468, 10]]);
    ok('steering sideways never boosts', !drag.got.includes('boost') && !drag.got.includes('dive') && drag.held, drag);
    // 9. the top half of the screen looks around: a drag there turns the camera, never the hero, and a tap there is still a tap
    const lookSteps = []; for (let i = 1; i <= 8; i++) lookSteps.push(['pointermove', 200 + i * 15, 200 - i * 5, 8]);
    const yaw0 = game.cam.look.yaw, pitch0 = game.cam.look.pitch;
    const look = await gesture([['pointerdown', 200, 200, 30], ...lookSteps, [null, 0, 0, 200], ['pointerup', 320, 160, 10]]);
    const lk = inp.takeLook({}); game.cam.pan(lk.dx, lk.dy, false);
    ok('dragging the top half turns the view (right and up), and is not a hold, a flick or a tap', !look.held && look.got.length === 0 && lk.dx === 120 && lk.dy === -40 && game.cam.look.yaw < yaw0 - 0.5 && game.cam.look.pitch > pitch0 + 0.1 && game.cam.turned, { got: look.got, held: look.held, dx: lk.dx, dy: lk.dy, yaw: +game.cam.look.yaw.toFixed(2) });
    const topTap = await gesture([['pointerdown', 200, 150, 70], [null, 0, 0, 60], ['pointerup', 200, 150, 20]]);
    ok('a tap in the top half is still a tap', topTap.got.join() === 'tap' && !topTap.held, topTap);
    // two fingers: the thumb holds below while another finger looks above
    inp.reset(); inp.take(); pe('pointerdown', 200, 600, 7); await sleep(140); pe('pointerdown', 150, 200, 8); pe('pointermove', 210, 200, 8); inp.update();
    const both = { hold: inp.hold, look: inp.takeLook({}).dx }; pe('pointerup', 210, 200, 8); inp.update(); both.after = inp.hold; pe('pointerup', 200, 600, 7);
    ok('one thumb can hold a swing while another finger looks around', both.hold && both.look === 60 && both.after, both);
    inp.lookZone = 0; const off = await gesture([['pointerdown', 200, 200, 120], [null, 0, 0, 60], ['pointerup', 200, 200, 20]]); inp.lookZone = 0.5;
    ok('with looking switched off the whole screen is the thumb again', off.held, off);
    // the view comes back round behind the hero once he is moving, and stays put while he stands
    game.update = upd; game.render = ren;
    const pl = game.player, cm = game.cam; pl.mode = 'ground'; pl.vel.set(0, 0, 0); pl.speed = 0;
    cm.look.yaw = 1; cm.look.hold = 0; for (let i = 0; i < 60; i++) cm.update(1 / 60);
    const stood = cm.look.yaw; pl.speed = 10; for (let i = 0; i < 180; i++) cm.update(1 / 60);
    ok('a turned view holds while standing and eases back when moving', stood === 1 && Math.abs(cm.look.yaw) < 0.02, { stood, moving: +cm.look.yaw.toFixed(3) });
    // 10. zips: in mid-air all over town, a tap either finds a real roof it can reach or does nothing; it is never knocked out on the way
    {
      const city = world.city, idle2 = { hold: false, steer: 0, lift: 0, events: [] };
      let seed = 4242, zips = 0, bonks = 0, bad = 0; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const onBonk = () => { bonks++; }; pl.on('bonk', onBonk);
      for (const [lat, lon] of [[40.7549, -73.9840], [40.7336, -73.9967], [40.7074, -74.0113]]) {
        const c = world.project(lat, lon); world.render.warm(c.x, c.z, 400);
        for (let i = 0; i < 40; i++) {
          const st = world.streets.nearest(c.x + (rnd() - 0.5) * 400, c.z + (rnd() - 0.5) * 400, 120), y = 6 + rnd() * 45, hd = rnd() * 6.283;
          if (!st || city.solidAt(st.x, y, st.z)) continue;
          pl.reset(st.x, y, st.z, hd); pl.heading = hd; pl.mode = 'air'; pl.vel.set(-Math.sin(hd) * 14, 0, -Math.cos(hd) * 14); pl.perchHint = null; pl.aim = null;
          game.step(1 / 60, idle2); game.step(1 / 60, { hold: false, steer: 0, lift: 0, events: ['tap'] });
          if (pl.mode !== 'zip') continue;
          zips++;
          const t = pl.zipTarget.clone(); let under = null;
          city.forNear(t.x, t.z, 1, (q) => { if (t.x >= q.minx && t.x <= q.maxx && t.z >= q.minz && t.z <= q.maxz && Math.abs(city.topAt(q, t.x, t.z) - (t.y - 0.56)) < 0.3) under = q; });
          if (!under || under.clutter || under.soft) bad++;
          for (let f = 0; f < 200 && pl.mode === 'zip'; f++) game.step(1 / 60, idle2);
          if (pl.mode !== 'ground' || pl.pos.distanceTo(t) > 0.5) bad++;
        }
      }
      ok('a zip always arrives, and only ever on a real roof', zips > 60 && bonks === 0 && bad === 0, { zips, bonks, bad });
    }
    inp.enabled = false;
    return out;
  });
  let ok = errors.length === 0;
  for (const r of rows) { ok = ok && r.pass; const { check, pass, ...info } = r; console.log((pass ? 'ok   ' : 'FAIL ') + check + '  ' + JSON.stringify(info)); }
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
  process.exitCode = ok ? 0 : 1;
  await browser.close();
})();
