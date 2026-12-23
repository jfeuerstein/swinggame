// Regression checks for precise movement.  Exits non-zero on failure.
//   node tools/test/control.js
// 1. A dive is a drop: from fast forward flight, you land close to the point below where you dived.
// 2. Holding on the ground only moves you: it never fires a line; a short press is a short step and a held one is a run within half a second.
// 3. Stepping off a roof at a walk does not fire a line; lifting and pressing again does.
// 4. Jumping from the street and then holding does fire a line.
// 5. Holding always gets you somewhere: off a low step, over a kerb-high lip, out of a slot, up a tower with setbacks or overhangs.
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open();
  const rows = await page.evaluate(() => {
    game.save.data.settings.tutorialDone = true;
    game.startRoam(3);
    game.state = 'draft';
    const p = game.player,
      c = world.project(40.7575, -73.9825);
    const near = world.streets.segs.find((s) => /Americas/i.test(s.name) && Math.hypot(s.cx - c.x, s.cz - c.z) < 250);
    const I = (o = {}) => ({ hold: !!o.hold, steer: 0, lift: o.lift || 0, events: o.events || [] });
    const run = (secs, o, until) => {
      for (let t = 0; t < secs; t += 1 / 60) {
        game.step(1 / 60, I(typeof o === 'function' ? o(t) : o));
        if (until && until()) return t;
      }
      return secs;
    };
    const out = [];
    let attached = 0;
    p.on('attach', () => attached++);

    // 1. dive from 35 m/s forward flight, 90 m up, over the avenue
    p.reset(near.cx, 90, near.cz, 0);
    p.mode = 'air';
    p.vel.set(0, 0, -35);
    run(0.05, {});
    const dx0 = p.pos.x,
      dz0 = p.pos.z;
    let first = true;
    run(
      8,
      () => ({ events: first ? ((first = false), ['dive']) : [] }),
      () => p.mode === 'ground',
    );
    const drift = Math.hypot(p.pos.x - dx0, p.pos.z - dz0);
    out.push({ check: 'dive lands under the dive point', driftMetres: +drift.toFixed(1), landed: p.mode === 'ground', pass: p.mode === 'ground' && drift < 6 });

    // 2. street: long hold never fires a line; short press is a small step
    p.reset(near.cx, 0.56, near.cz, 0);
    p.mode = 'ground';
    attached = 0;
    run(4, { hold: true });
    out.push({
      check: 'holding on the street only runs',
      mode: p.mode,
      lines: attached,
      speed: +p.speed.toFixed(1),
      pass: p.mode === 'ground' && attached === 0 && p.speed > 10,
    });
    p.reset(near.cx, 0.56, near.cz, 0);
    p.mode = 'ground';
    // (a fresh press opens into a run within half a second, so a third of a second is a short dash forward, not a sprint away)
    const z0 = p.pos.z;
    run(0.3, { hold: true });
    run(0.6, {});
    out.push({ check: 'a short press is a short step', metres: +Math.abs(p.pos.z - z0).toFixed(2), pass: Math.abs(p.pos.z - z0) < 2.8 });
    p.reset(near.cx, 0.56, near.cz, 0);
    p.mode = 'ground';
    const t90 = run(2, { hold: true }, () => Math.hypot(p.vel.x, p.vel.z) > 0.9 * p.stats.runSpeed);
    out.push({ check: 'a held press is at full run within 0.6 s', secs: +t90.toFixed(2), pass: t90 < 0.6 });

    // 3. walk off a roof: no line until the thumb is lifted and pressed again
    const spot = game.spawnPoint(40.758, -73.9855),
      city = world.city,
      roofY = spot.y - 0.56;
    // face the nearest open edge of this roof
    let best = 1e9,
      head = 0;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2,
        fx = -Math.sin(a),
        fz = -Math.cos(a);
      for (let d = 1; d < 80; d++) {
        const hgt = city.heightAt(spot.x + fx * d, spot.z + fz * d);
        if (hgt > roofY + 0.5) break; // a taller wall in the way
        if (hgt < roofY - 3) {
          if (d < best) {
            best = d;
            head = a;
          }
          break;
        }
      }
    }
    p.reset(spot.x, spot.y, spot.z, head);
    p.mode = 'ground';
    p.onRoof = true;
    attached = 0;
    run(30, { hold: true, lift: -1 }, () => p.mode === 'air'); // thumb pulled down = walk
    const leftRoof = p.mode === 'air';
    run(0.5, { hold: true, lift: -1 });
    const duringWalkOff = attached;
    run(0.1, {});
    run(0.6, { hold: true });
    out.push({
      check: 'walking off a roof does not fire a line; pressing again does',
      leftRoof,
      linesWhileStillHolding: duringWalkOff,
      linesAfterRepress: attached,
      pass: leftRoof && duringWalkOff === 0 && attached >= 1,
    });

    // 4. street: tap to jump, then hold
    p.reset(near.cx, 0.56, near.cz, 0);
    p.mode = 'ground';
    attached = 0;
    game.step(1 / 60, I({ events: ['tap'] }));
    run(1.0, { hold: true });
    out.push({ check: 'jump then hold swings from the street', lines: attached, mode: p.mode, pass: attached >= 1 });

    // ...and a swing or a leap into the last metre of a building goes over the edge of its roof with most of its speed, held;
    // with the thumb up it is still a wall
    for (const hold of [true, false]) {
      p.reset(49, 101.6, -1834, 0); // (4 m off the wall of a tower 102.5 m high, its roof a metre over the hero's middle)
      p.mode = 'air';
      p.vel.set(0, 3, -30);
      run(0.5, () => ({ hold }));
      const over = p.pos.z < -1841 && p.pos.y > 102.5;
      out.push({
        check: 'the edge of a roof is ' + (hold ? 'gone over, held' : 'a wall, let go'),
        mode: p.mode,
        z: +p.pos.z.toFixed(1),
        y: +p.pos.y.toFixed(1),
        speed: +p.speed.toFixed(1),
        pass: hold ? over && p.speed > 14 : !over,
      });
    }

    // 5. the thumb down and nothing else, from places in the real city where that once was to run on the spot, or to climb and fall
    //    and climb again, for as long as it was held.  After seven seconds: still going somewhere?
    for (const [what, x, y, z, h] of [
      ['stepping down from a low step', -99.8, 19.4, 2522.4, -2.65],
      ['over a lip no higher than a kerb', 243.4, 22.9, 3079, 6.22],
      ['a tower with a narrow setback', 49, 60.6, -1837.79, -0.01],
      ['a slot between two buildings', 432.5, 0, 2966.44, 6.27],
      ['a storey that sticks out over the one below', 347.85, 0, 3549.04, 1.29],
    ]) {
      p.reset(x, y + 0.56, z, h);
      p.mode = 'ground';
      p.onRoof = y > 1;
      const at = [];
      run(14, () => (at.push([p.pos.x, p.pos.y, p.pos.z]), { hold: true }));
      const late = at.slice(-7 * 60),
        across = Math.hypot(...[0, 2].map((i) => Math.max(...late.map((q) => q[i])) - Math.min(...late.map((q) => q[i])))),
        up = Math.min(...at.slice(-3.5 * 60).map((q) => q[1])) - y; // (up a tower and still up there is somewhere; up and down it is not)
      out.push({ check: 'holding gets you somewhere: ' + what, metres: +across.toFixed(1), up: +up.toFixed(1), pass: across > 8 || up > 20 });
    }
    return out;
  });
  let ok = errors.length === 0;
  for (const r of rows) {
    ok = ok && r.pass;
    console.log((r.pass ? 'ok   ' : 'FAIL ') + JSON.stringify(r));
  }
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
  process.exitCode = ok ? 0 : 1;
  await browser.close();
})();
