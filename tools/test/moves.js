// Movement regressions: each check is a bug that was found and fixed.
//   node tools/test/moves.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open();
  const rows = await page.evaluate(async () => {
    const out = [],
      ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    game.save.data.settings.tutorialDone = true;
    game.startRoam();
    game.state = 'draft';
    const p = game.player,
      city = world.city,
      ev = [];
    for (const k of ['attach', 'release', 'detach', 'land', 'ledge']) p.on(k, () => ev.push(k));
    const I = (o = {}) => ({ hold: !!o.hold, steer: o.steer || 0, lift: 0, events: o.events || [] });
    const run = (secs, o = {}, dt = 1 / 60) => {
      for (let t = 0; t < secs; t += dt) game.step(dt, I(o));
    };
    const street = (lat, lon) => {
      const q = world.project(lat, lon),
        s = world.streets.nearest(q.x, q.z, 150);
      return { s, h: Math.atan2(-s.dx, -s.dz) };
    };

    // 1. bumping the underside of an overhang must not cancel every later jump
    const probe = { ceil: true };
    city.collide(new THREE.Vector3(0, 400, 0), 0.55, 0, probe);
    ok('a collision check clears the ceiling flag', probe.ceil === false);
    let over = null;
    for (const pr of city.prisms) {
      if (pr.y0 > 3 && pr.y0 < 20) {
        over = pr;
        break;
      }
    }
    const { s: st, h: sh } = street(40.748, -73.989);
    p.reset(st.x, 0.56, st.z, sh);
    p.mode = 'ground';
    run(0.2);
    run(1 / 60, { events: ['boost'] });
    let peak0 = 0;
    for (let t = 0; t < 1.2; t += 1 / 60) {
      game.step(1 / 60, I());
      peak0 = Math.max(peak0, p.pos.y);
    }
    if (over) {
      p.reset(over.cx, over.y0 - 0.7, over.cz, 0);
      p.mode = 'air';
      p.vel.set(0, 12, 0);
      run(0.3);
    } else {
      p.reset(st.x, 0.56, st.z, sh);
      city.collide(p.pos, 0.55, 0, { ceil: true });
    }
    p.reset(st.x, 0.56, st.z, sh);
    p.mode = 'ground';
    run(0.2);
    run(1 / 60, { events: ['boost'] });
    let peak1 = 0;
    for (let t = 0; t < 1.2; t += 1 / 60) {
      game.step(1 / 60, I());
      peak1 = Math.max(peak1, p.pos.y);
    }
    ok('jumping still works after bumping an overhang', peak1 > peak0 * 0.9, { jump: +(peak0 - 0.56).toFixed(2), after: +(peak1 - 0.56).toFixed(2) });

    // 2. sprinting over a small step down stays on the ground and fires no line
    let step = null;
    const q0 = world.project(40.7505, -73.994);
    // a seeded search, so every run looks at the same spots (a random one sometimes found nothing)
    let seed = 0x5eed;
    const rnd = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 20000 && !step; i++) {
      const x = q0.x + (rnd() - 0.5) * 1400,
        z = q0.z + (rnd() - 0.5) * 1400,
        a = city.heightAt(x, z);
      if (a < 8 || a > 80) continue;
      for (const [dx, dz] of [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ]) {
        const b = city.heightAt(x + dx * 2.2, z + dz * 2.2),
          b2 = city.heightAt(x + dx * 6, z + dz * 6);
        if (a - b > 0.4 && a - b < 1.1 && b2 === b && city.heightAt(x - dx * 6, z - dz * 6) === a && city.heightAt(x - dx * 12, z - dz * 12) === a) {
          step = { x: x - dx * 12, z: z - dz * 12, y: a, dx, dz, drop: a - b };
          break;
        }
      }
    }
    if (step) {
      p.reset(step.x, step.y + 0.56, step.z, Math.atan2(-step.dx, -step.dz));
      p.mode = 'ground';
      p.onRoof = true;
      ev.length = 0;
      run(1.4, { hold: true });
      ok('sprinting over a small step down keeps you on the roof', p.mode === 'ground' && !ev.includes('attach'), {
        drop: +step.drop.toFixed(2),
        mode: p.mode,
        events: [...new Set(ev)],
      });
    } else ok('sprinting over a small step down keeps you on the roof', false, { note: 'no step found' });

    // 3. landing mid-run keeps the run going
    const roof = game.spawnPoint(40.744, -73.999);
    p.reset(roof.x, roof.y + 2, roof.z, 0);
    p.mode = 'air';
    p.vel.set(0, -6, -22);
    run(0.5, { hold: true });
    const held = p.mode === 'ground' ? Math.hypot(p.vel.x, p.vel.z) : -1;
    p.reset(roof.x, roof.y + 2, roof.z, 0);
    p.mode = 'air';
    p.vel.set(0, -6, -22);
    run(0.12);
    run(0.3);
    const free = p.mode === 'ground' ? Math.hypot(p.vel.x, p.vel.z) : -1;
    ok('landing mid-run keeps your speed', held > 12 && free >= 0, { holdingAfter: +held.toFixed(1), lettingGoAfter: +free.toFixed(1) });

    // a tap or a flick that can do nothing says so: the hint for a tap with no ledge in reach, the meter for a boost
    // with none left (a phone is often on silent)
    {
      const q = p.pos.clone(),
        nope = [];
      p.on('denied', (what) => nope.push(what));
      const up = (y) => {
        p.reset(q.x, y, q.z, 0);
        p.mode = 'air';
        p.vel.set(0, 0, -20);
        p.dash = 0;
        p.jumpsLeft = 0;
      };
      game.hud.hintSeen = {};
      up(620);
      game.step(1 / 60, I({ events: ['tap'] }));
      const hint = game.hud.hint.textContent;
      up(620);
      game.step(1 / 60, I({ events: ['boost'] }));
      ok(
        'a tap or a boost that can do nothing says so',
        nope.join() === 'reach,dash' && /hold to swing/.test(hint) && game.hud.pips.classList.contains('nope'),
        {
          nope,
          hint,
        },
      );
    }

    // 4. a tap in the air takes back the line it fired, with no release kick or sound
    const { s: av, h: ah } = street(40.7535, -73.9845);
    p.reset(av.x, 40, av.z, ah);
    p.mode = 'air';
    p.vel.set(-Math.sin(ah) * 20, 0, -Math.cos(ah) * 20);
    run(0.3);
    ev.length = 0;
    run(0.1, { hold: true });
    const attached = p.mode === 'swing',
      sp0 = p.vel.length();
    game.step(1 / 60, I({ events: ['cancel', 'tap'] }));
    ok('a tap takes back the line it fired (no release kick or sound)', attached && p.mode !== 'swing' && !ev.includes('release') && ev.includes('detach'), {
      attached,
      mode: p.mode,
      events: ev.slice(),
    });

    // 5. resuming from a pause mid-swing does not hand out a free release
    p.reset(av.x, 40, av.z, ah);
    p.mode = 'air';
    p.vel.set(-Math.sin(ah) * 20, 0, -Math.cos(ah) * 20);
    run(0.3);
    run(0.6, { hold: true });
    ev.length = 0;
    p.holdGrace = true;
    run(1 / 60);
    ok('a pause mid-swing does not release the line', p.mode === 'swing' && !ev.includes('release'), { mode: p.mode });

    // 6. the same swing travels the same way at 30, 60 and 120 fps
    const res = [];
    for (const fps of [30, 60, 120]) {
      p.reset(av.x, 40, av.z, ah);
      p.mode = 'air';
      p.vel.set(-Math.sin(ah) * 20, 0, -Math.cos(ah) * 20);
      const x0 = p.pos.x,
        z0 = p.pos.z;
      let top = 0;
      for (let t = 0; t < 6; t += 1 / fps) {
        game.step(1 / fps, I({ hold: t % 2 < 1.6 }));
        top = Math.max(top, p.speed);
      }
      res.push({ fps, dist: Math.round(Math.hypot(p.pos.x - x0, p.pos.z - z0)), top: Math.round(top) });
    }
    const d = res.map((r) => r.dist),
      spread = (Math.max(...d) - Math.min(...d)) / Math.max(...d);
    ok('a swing feels the same at 30, 60 and 120 fps', spread < 0.1, { res, spread: +spread.toFixed(3) });

    // 7. climbing a wall all the way up vaults you onto the roof (at every frame rate, since the top-out band is thin)
    const climbs = [],
      pushes = [];
    let tried = 0;
    for (const pr of city.prisms) {
      if (climbs.length >= 8 || tried > 4000) break;
      if (pr.y1 < 30 || pr.y1 > 90 || pr.y0 > 0.5 || pr.n < 4) continue;
      tried++;
      const ax = pr.pts[0],
        az = pr.pts[1],
        bx = pr.pts[2],
        bz = pr.pts[3],
        L = Math.hypot(bx - ax, bz - az);
      if (L < 14) continue;
      let nx = (bz - az) / L,
        nz = -(bx - ax) / L;
      const mx = (ax + bx) / 2,
        mz = (az + bz) / 2;
      if (city.heightAt(mx + nx * 2, mz + nz * 2) > 0) {
        nx = -nx;
        nz = -nz;
      }
      if (
        city.heightAt(mx + nx * 5, mz + nz * 5) > 0 ||
        city.heightAt(mx + nx * 1.2, mz + nz * 1.2) > 0 ||
        Math.abs(city.heightAt(mx - nx * 3, mz - nz * 3) - pr.y1) > 0.3
      )
        continue;
      if (
        city.heightAt(mx + nx * 3, mz + nz * 3) > 0 ||
        city.heightAt(mx + nx * 5 + nz * 1.5, mz + nz * 5 - nx * 1.5) > 0 ||
        city.heightAt(mx + nx * 5 - nz * 1.5, mz + nz * 5 + nx * 1.5) > 0
      )
        continue;
      for (const fps of [60, 144]) {
        p.reset(mx + nx * 5, 0.56, mz + nz * 5, Math.atan2(nx, nz));
        p.mode = 'ground';
        p.vel.set(-nx * 9, 0, -nz * 9);
        for (let t = 0; t < pr.y1 / 12 + 4; t += 1 / fps) {
          game.step(1 / fps, I({ hold: true }));
          if (p.mode === 'ground' && p.pos.y > pr.y1) break;
        }
        climbs.push({ top: +pr.y1.toFixed(1), fps, onRoof: p.mode === 'ground' && p.pos.y > pr.y1 - 0.1 });
        // and from a standstill right against the wall, a held press climbs it (contact flickers between substeps)
        p.reset(mx + nx * 1.2, 0.56, mz + nz * 1.2, Math.atan2(nx, nz));
        p.mode = 'ground';
        p.vel.set(0, 0, 0);
        let up = false;
        for (let t = 0; t < 1.5 && !up; t += 1 / fps) {
          game.step(1 / fps, I({ hold: true }));
          up = p.mode === 'wall';
        }
        pushes.push({ fps, climbed: up });
      }
    }
    ok('climbing a wall to the top lands you on the roof', climbs.length >= 4 && climbs.every((c) => c.onRoof), { climbs });
    ok('pressing into a wall from a standstill climbs it', pushes.length >= 4 && pushes.every((c) => c.climbed), {
      stuck: pushes.filter((c) => !c.climbed).length,
      of: pushes.length,
    });

    // 9. on foot: a fast landing with the thumb up becomes a slide that stops in a sensible distance;
    //    a flicked slide carries speed and jumping out of it is a long jump
    {
      const { s: g, h: gh } = street(40.748, -73.989),
        fx = -Math.sin(gh),
        fz = -Math.cos(gh);
      p.reset(g.x, 2.4, g.z, gh);
      p.mode = 'air';
      p.vel.set(fx * 28, -8, fz * 28);
      run(0.5);
      const sl = p.sliding;
      const x0 = p.pos.x,
        z0 = p.pos.z;
      let t = 0;
      while (p.speed > 0.1 && t < 4) {
        game.step(1 / 60, I());
        t += 1 / 60;
      }
      const far = Math.hypot(p.pos.x - x0, p.pos.z - z0);
      ok('a fast landing with the thumb up slides to a stop', sl && far < 26 && t < 2.5, { sliding: sl, metres: +far.toFixed(1), secs: +t.toFixed(2) });
      p.reset(g.x, 0.56, g.z, gh);
      p.mode = 'ground';
      run(0.8, { hold: true });
      const vr = Math.hypot(p.vel.x, p.vel.z);
      run(1 / 60, { events: ['dive'] });
      run(0.2);
      const vs = Math.hypot(p.vel.x, p.vel.z),
        slid = p.sliding;
      run(1 / 60, { events: ['boost'] });
      const lx = p.pos.x,
        lz = p.pos.z;
      t = 0;
      while (p.mode !== 'ground' && t < 3) {
        game.step(1 / 60, I());
        t += 1 / 60;
      }
      const lj = Math.hypot(p.pos.x - lx, p.pos.z - lz);
      ok('a flicked slide keeps the run and jumps out long', slid && vs > vr && lj > 15, {
        run: +vr.toFixed(1),
        slide: +vs.toFixed(1),
        longJump: +lj.toFixed(1),
      });
    }

    // 10. tricks: swipes in the air chain, a caught line banks them, and coming down mid-turn is a bail
    {
      const tev = [];
      const offs = ['trickBank', 'bail', 'trick'].map((k) => p.on(k, (a) => tev.push([k, a])));
      const { s: a, h: ah2 } = street(40.7535, -73.9845),
        fx = -Math.sin(ah2),
        fz = -Math.cos(ah2);
      p.reset(a.x, 45, a.z, ah2);
      p.mode = 'air';
      p.vel.set(fx * 22, 4, fz * 22);
      run(1 / 60, { events: ['trickR'] });
      run(0.15);
      run(1 / 60, { events: ['trickR'] });
      run(0.5);
      run(1 / 60, { events: ['trickL'] });
      run(0.5);
      const names = p.chain.map((c) => c.name);
      let caught = false;
      for (let i = 0; i < 90 && !caught; i++) {
        game.step(1 / 60, I({ hold: true }));
        caught = p.mode === 'swing';
      }
      const bank = tev.find((e) => e[0] === 'trickBank');
      ok(
        'swiped tricks chain into doubles and switches and bank on the next line',
        names.join() === 'CORKSCREW,DOUBLE CORK,SWITCH FLIP' && caught && bank && bank[1].links === 3,
        { names, caught, bank: bank && { pts: bank[1].pts, links: bank[1].links } },
      );
      tev.length = 0;
      p.reset(a.x, 1.2, a.z, ah2);
      p.mode = 'air';
      p.vel.set(fx * 12, -7, fz * 12);
      run(1 / 60, { events: ['trickL'] });
      run(0.6);
      ok('landing in the middle of a trick is a bail', tev.some((e) => e[0] === 'bail') && !tev.some((e) => e[0] === 'trickBank') && p.mode === 'ground', {
        events: tev.map((e) => e[0]),
        speed: +p.speed.toFixed(1),
      });
      // the crew member's signature takes the fourth trick
      tev.length = 0;
      p.signature = { name: 'TEST SIG', axis: 'roll', turns: 1, dur: 0.3, pts: 600, pose: 'Trick_Star' };
      p.reset(a.x, 60, a.z, ah2);
      p.mode = 'air';
      p.vel.set(fx * 20, 8, fz * 20);
      for (const d of ['trickR', 'trickR', 'trickR', 'trickR']) {
        run(1 / 60, { events: [d] });
        run(0.45);
      }
      ok('the fourth trick of a chain is the crew signature', p.chain.length === 4 && p.chain[3].name === 'TEST SIG', { names: p.chain.map((c) => c.name) });
      p.signature = (game.avatar.suit && game.avatar.suit.sig) || null;
      // a swipe while hanging on a taut line lets go of it into the trick (the lift is the release)
      p.reset(a.x, 45, a.z, ah2);
      p.mode = 'air';
      p.vel.set(fx * 22, 0, fz * 22);
      let swung = false;
      for (let i = 0; i < 150 && !swung; i++) {
        game.step(1 / 60, I({ hold: true }));
        swung = p.mode === 'swing' && p.taut && p.swingTime > 0.4;
      }
      const rel = [],
        offR = p.on('release', (perfect) => rel.push(perfect));
      game.step(1 / 60, I({ hold: true, events: ['trickR'] }));
      offR();
      ok(
        'a trick swipe on a line lets go of it into the trick',
        swung && rel.length === 1 && p.mode === 'air' && p.moves.length === 1 && p.chain.some((c) => c.name === 'CORKSCREW'),
        { swung, releases: rel.length, mode: p.mode, chain: p.chain.map((c) => c.name) },
      );
      // a queued trick starts once the one before has whipped round, not after its settle
      p.reset(a.x, 80, a.z, ah2);
      p.mode = 'air';
      p.vel.set(fx * 20, 5, fz * 20);
      run(1 / 60, { events: ['trickR'] });
      run(3 / 60);
      run(1 / 60, { events: ['trickL'] });
      let startAt = -1;
      for (let i = 0; i < 60 && startAt < 0; i++) {
        game.step(1 / 60, I());
        if (p.moves.length === 1 && p.moves[0].kind === 'switch') startAt = i + 5;
      }
      ok('a queued trick starts as soon as the one before has whipped round', startAt > 0 && startAt / 60 < 0.42, { secs: +(startAt / 60).toFixed(3) });
      // the turn: rests at both ends, winds back first, carries a little past, and never jumps between frames
      const { trickCurve } = await import('./src/player/player.js');
      let jump = 0,
        lo = 0,
        hi = 0;
      for (let i = 0; i < 600; i++) {
        const a0 = trickCurve(i / 600),
          a1 = trickCurve((i + 1) / 600);
        jump = Math.max(jump, Math.abs(a1 - a0));
        lo = Math.min(lo, a0);
        hi = Math.max(hi, a0);
      }
      const rest0 = Math.abs(trickCurve(0.002) - trickCurve(0)) < 1e-3,
        rest1 = Math.abs(trickCurve(1) - trickCurve(0.998)) < 1e-3;
      ok(
        'a trick turn starts and ends at rest, with a wind-up and an overshoot',
        rest0 && rest1 && jump < 0.006 && lo < -0.02 && hi > 1.01 && trickCurve(1) === 1,
        { jump: +jump.toFixed(4), lo: +lo.toFixed(3), hi: +hi.toFixed(3) },
      );
      for (const off of offs) off();
    }

    // 8. gestures through the real input: taps, slow flicks, flick then hold
    const inp = game.input,
      cv = game.renderer.domElement,
      sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // the strokes run on a virtual clock (the input reads event time stamps and performance.now), so a busy
    // machine cannot stretch a quick flick into a slow drag; only the long pauses really wait, for the input's timers
    const realNow = performance.now.bind(performance);
    let vt = realNow();
    performance.now = () => vt;
    const pe = (type, x, y, id = 7) => {
      const ev = new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'timeStamp', { value: vt });
      cv.dispatchEvent(ev);
    };
    // headless rendering is slow enough to stretch a 140 ms tap past the tap window: pause the loop while timing gestures
    const upd = game.update,
      ren = game.render;
    game.update = () => {};
    game.render = () => {};
    game.state = 'draft';
    inp.enabled = true;
    inp.reset();
    const gesture = async (steps) => {
      inp.reset();
      inp.take();
      let held = false;
      const got = [];
      for (const [type, x, y, wait] of steps) {
        if (type) pe(type, x, y);
        vt += wait;
        await sleep(wait >= 100 ? wait : 0);
        inp.update();
        held = held || inp.hold;
        got.push(...inp.take());
      }
      return { held, got };
    };
    const tap = await gesture([
      ['pointerdown', 200, 500, 70],
      [null, 0, 0, 70],
      ['pointerup', 200, 500, 20],
    ]);
    ok('a 140 ms tap is a tap (any line it started is taken back)', tap.got.includes('tap'), tap);
    const slow = [];
    for (let i = 1; i <= 9; i++) slow.push(['pointermove', 200, 500 - i * 10, 10]);
    const flick = await gesture([['pointerdown', 200, 500, 8], ...slow, ['pointerup', 200, 410, 20]]);
    ok('a slow flick up is a boost, not a hold', flick.got.includes('boost') && !flick.held, flick);
    const dn = [];
    for (let i = 1; i <= 6; i++) dn.push(['pointermove', 200, 300 + i * 12, 8]);
    const keep = await gesture([['pointerdown', 200, 300, 8], ...dn, [null, 0, 0, 420], ['pointerup', 200, 372, 10]]);
    ok('flick down then keep holding becomes a hold', keep.got.includes('dive') && keep.held, keep);
    const steer = [];
    for (let i = 1; i <= 8; i++) steer.push(['pointermove', 200 + i * 14, 500 - i * 4, 8]);
    const drag = await gesture([['pointerdown', 200, 500, 30], ...steer, [null, 0, 0, 100], ['pointerup', 312, 468, 10]]);
    ok('steering sideways never boosts', !drag.got.includes('boost') && !drag.got.includes('dive') && drag.held, drag);
    // a quick sideways stroke that lifts while still moving is a trick swipe, and never fires a line on the way
    const sw = [];
    for (let i = 1; i <= 6; i++) sw.push(['pointermove', 200 + i * 16, 500 + i, 12]);
    const swipe = await gesture([['pointerdown', 200, 500, 12], ...sw, ['pointerup', 296, 506, 10]]);
    ok('a quick sideways swipe is a trick, not a hold', swipe.got.includes('trickR') && !swipe.held, swipe);
    performance.now = realNow;
    inp.enabled = false;
    game.update = upd;
    game.render = ren;
    // a good swing is a beat of slow motion, eased in and out, with gold lines and a trail of after-images; nothing
    // flashes (the old two-ink impact frame read as a glitch)
    {
      const p = game.player;
      game.beatS = null;
      game.speedLines.glint = 0;
      game.avatar.ghostT = 0;
      game.pass.amp = 0; // (whatever the gestures before this set off)
      p.vel.set(30, 12, 0);
      p.emit('release', true);
      const ks = [];
      let flashed = game.pass.active;
      for (let i = 0; i < 60; i++) {
        ks.push(game._beatK(1 / 60));
        flashed = flashed || game.pass.active;
      }
      let step = 0;
      for (let i = 1; i < ks.length; i++) step = Math.max(step, Math.abs(ks[i] - ks[i - 1]));
      const low = Math.min(...ks),
        back = ks.findIndex((k, i) => i > 5 && k === 1);
      ok(
        'a perfect release eases into a beat of slow motion and back, with gold lines and after-images, and no flash',
        low > 0.35 && low < 0.75 && step < 0.22 && back > 0 && back / 60 < 0.75 && game.speedLines.glint > 0 && game.avatar.ghostT > 0 && !flashed,
        { low: +low.toFixed(2), maxStep: +step.toFixed(3), backSecs: +(back / 60).toFixed(2), flashed },
      );
      // a heavy catch: deeper and shorter, still eased
      game.hitStop(0.04);
      const hs = [];
      for (let i = 0; i < 30; i++) hs.push(game._beatK(1 / 60));
      ok('hit-stop is a short eased dip, not a frozen frame', Math.min(...hs) <= 0.25 && hs[hs.length - 1] === 1 && hs[0] > 0.3, {
        first: +hs[0].toFixed(2),
        low: +Math.min(...hs).toFixed(2),
      });
    }

    // a line caught low down takes their weight once: it had to be taken in to clear the street, at full speed and then
    // stopped dead, and the hero flew on up at the anchor with it loose and was caught a second time
    const catches = [],
      swing0 = p._swing;
    let loose = 0,
      most = 0,
      pull = 0,
      low = 99;
    p._swing = function (h, i) {
      swing0.call(this, h, i);
      if (this.mode !== 'swing' || !this.taut) return;
      const far = this.pos.distanceTo(this.pivot) - this.ropeLen;
      loose = far < -0.02 ? loose + h : 0;
      most = Math.max(most, loose);
      pull = Math.max(pull, this.load);
      low = Math.min(low, this.feetY - city.heightAt(this.pos.x, this.pos.z));
    };
    for (let i = 0; i < 48; i++) {
      const q = world.project(40.708 + 0.0018 * ((i * 7) % 48), -74.0 + 0.0009 * ((i * 11) % 31)),
        s = world.streets.nearest(q.x, q.z, 150);
      if (!s || city.heightAt(s.x, s.z) > 3) continue;
      const h = Math.atan2(-s.dx, -s.dz);
      p.reset(s.x, [5, 9, 14, 22][i % 4], s.z, h);
      p.mode = 'air';
      p.airTime = 0.3;
      p.vel.set(-Math.sin(h) * 30, -8, -Math.cos(h) * 30);
      loose = most = pull = 0;
      low = 99;
      let swung = 0;
      for (let t = 0; t < 2.6 && !(swung && p.mode !== 'swing'); t += 1 / 60) {
        p.step(1 / 60, I({ hold: true }));
        if (p.mode === 'swing') swung += 1 / 60;
      }
      if (swung > 0.4) catches.push({ loose: most, pull, low });
    }
    delete p._swing;
    const pulls = catches.map((k) => k.pull).sort((a, b) => a - b),
      again = catches.filter((k) => k.loose > 0.06).length;
    ok(
      'a line caught low down takes their weight once, gently, and keeps them off the street',
      catches.length > 20 && again <= catches.length * 0.04 && pulls[pulls.length >> 1] < 5.5 && catches.every((k) => k.low > 0.8),
      { catches: catches.length, twice: again, pull: +pulls[pulls.length >> 1]?.toFixed(1), lowest: +Math.min(...catches.map((k) => k.low)).toFixed(1) },
    );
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
