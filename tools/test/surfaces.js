// The city's surfaces and the moves that use them: washing lines, awnings, crowns, crane jibs, spires, corner whips,
// reeling, wall kicks, rolls, skims, steam, the courses (Summit Runs too) and the reactive city.
//   node tools/test/surfaces.js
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
      S = game.surfaces,
      city = world.city,
      ev = [];
    const kinds = [
      'attach',
      'release',
      'rail',
      'railOff',
      'bounce',
      'perch',
      'whipStart',
      'whip',
      'wallKick',
      'roll',
      'skim',
      'stick',
      'reel',
      'tempo',
      'trickBank',
      'land',
    ];
    for (const k of kinds) p.on(k, (...a) => ev.push([k, ...a]));
    const has = (k) => ev.some((e) => e[0] === k);
    const I = (o = {}) => ({ hold: !!o.hold, steer: o.steer || 0, lift: o.lift || 0, events: o.events || [] });
    const run = (secs, o = {}, dt = 1 / 60, until = null) => {
      for (let t = 0; t < secs; t += dt) {
        game.step(dt, I(o));
        if (until && until()) return t;
      }
      return secs;
    };
    // let the surfaces near a point lay themselves out (one tile a frame)
    const settle = (x, z) => {
      p.reset(x, 400, z, 0);
      p.mode = 'air';
      for (let i = 0; i < 40; i++) S.update(1 / 60, p);
    };
    ok('the surfaces load with the kit parts', S.on && S.cranes.length > 0 && S.tops.length > 0, { on: S.on, cranes: S.cranes.length, tops: S.tops.length });
    if (!S.on) return out;

    // ---- washing lines: dropped onto one, you ride it to its end and pop off
    const les = world.project(40.7205, -73.9888);
    const near = S.around(les.x, les.z, 400);
    ok('the Lower East Side has washing lines, awnings and climbs', near.rails.length >= 4 && near.pads.length > 4 && near.climbs.length > 0, {
      rails: near.rails.length,
      pads: near.pads.length,
      climbs: near.climbs.length,
    });
    const rl = near.rails.sort((a, b) => b.len - a.len)[0];
    if (rl) {
      settle(rl.cx, rl.cz);
      const { railY } = await import('./src/world/surfaces.js');
      const s0 = rl.len * 0.2;
      p.reset(rl.ax + rl.dx * s0, railY(rl, s0) + p.radius + 0.4, rl.az + rl.dz * s0, Math.atan2(-rl.dx, -rl.dz));
      p.mode = 'air';
      p.vel.set(rl.dx * 12, -3, rl.dz * 12);
      ev.length = 0;
      run(0.4, {}, 1 / 60, () => p.mode === 'rail');
      const rode = p.mode === 'rail';
      run(4, {}, 1 / 60, () => has('railOff'));
      const off = ev.find((e) => e[0] === 'railOff');
      ok('landing on a washing line rides it to the end and pops off', rode && off && off[1] === 'end' && p.vel.y > 5, {
        len: +rl.len.toFixed(1),
        rode,
        off: off && off[1],
        vy: +p.vel.y.toFixed(1),
        chain: p.chain.map((c) => c.name),
      });
      // a tap hops off partway
      p.reset(rl.ax + rl.dx * s0, railY(rl, s0) + p.radius + 0.4, rl.az + rl.dz * s0, 0);
      p.mode = 'air';
      p.vel.set(rl.dx * 10, -3, rl.dz * 10);
      p.railCd = 0;
      ev.length = 0;
      run(0.4, {}, 1 / 60, () => p.mode === 'rail');
      run(0.1);
      run(1 / 60, { events: ['tap'] });
      const hop = ev.find((e) => e[0] === 'railOff');
      ok('a tap on the line hops off it', hop && hop[1] === 'hop' && p.mode === 'air', { off: hop && hop[1], mode: p.mode });
    } else ok('landing on a washing line rides it to the end and pops off', false, { note: 'no line' });

    // ---- awnings: a bounce keeps your speed and throws you up; holding sinks in for a bigger one
    const pd = near.pads.find((q) => q.kind === 'awning');
    if (pd) {
      settle(pd.x, pd.z);
      // over the awning, a little back along it, drifting forward along the shopfront
      const u0 = -pd.half * 0.4,
        cx = pd.x + pd.nx * pd.d1 * 0.6 + pd.tx * u0,
        cz = pd.z + pd.nz * pd.d1 * 0.6 + pd.tz * u0;
      const drop = (hold) => {
        p.reset(cx, pd.top + p.radius + 2.5, cz, Math.atan2(-pd.tx, -pd.tz));
        p.mode = 'air';
        p.vel.set(pd.tx * 2.5, -7, pd.tz * 2.5);
        ev.length = 0;
        let vy = 0;
        for (let t = 0; t < 1; t += 1 / 60) {
          // the press comes as you touch down, the way a thumb would
          const gap = p.pos.y - p.radius - pd.top;
          game.step(1 / 60, I({ hold: hold && (p.mode === 'pad' || gap < 0.6) }));
          if (has('bounce') && !vy) vy = p.vel.y;
          if (vy) break;
        }
        return { vy, hs: Math.hypot(p.vel.x, p.vel.z) };
      };
      const a = drop(false);
      p.bounceT = -9;
      const b = drop(true);
      ok('an awning bounces you up and sends you on', a.vy >= 9.4 && a.hs >= 5.5, { vy: +a.vy.toFixed(1), hs: +a.hs.toFixed(1) });
      ok('a press as you land sinks into the awning for a higher bounce', b.vy > a.vy + 1.5 && !has('attach'), {
        plain: +a.vy.toFixed(1),
        deep: +b.vy.toFixed(1),
      });
    } else ok('an awning bounces you up and sends you on', false, { note: 'no awning' });

    // ---- a crown: land on the top and stand there
    const crown = S.tops.find((t) => t.kind === 'crown' && !t.spired) || S.tops.find((t) => t.r);
    if (crown) {
      p.reset(crown.x, crown.top + p.radius + 2, crown.z, 0);
      p.mode = 'air';
      p.vel.set(0, -6, 0);
      ev.length = 0;
      run(1.2);
      ok('you can stand on a crown', has('perch') && p.mode === 'ground' && Math.abs(p.pos.y - p.radius - crown.top) < 0.3, {
        mode: p.mode,
        y: +(p.pos.y - p.radius).toFixed(2),
        top: +crown.top.toFixed(2),
      });
      run(1);
      ok('standing on a crown stays put', p.mode === 'ground' && p.platform && p.platform.perch, { mode: p.mode });
    } else ok('you can stand on a crown', false, { note: 'no crowns' });

    // ---- a crane jib: a line fired at it rides the jib round
    const cr = S.cranes[0];
    if (cr) {
      const q = { x: 0, y: 0, z: 0 };
      S.jibPoint(cr, 30, q);
      const a = S.jibAngleNow(cr),
        // under the jib, 22 m out to its side and 24 m down, facing it
        sx = q.x + Math.sin(a) * 22,
        sz = q.z + Math.cos(a) * 22;
      p.reset(sx, q.y - 24, sz, Math.atan2(sx - q.x, sz - q.z));
      p.mode = 'air';
      p.vel.set((q.x - sx) * 0.3, 0, (q.z - sz) * 0.3);
      const blocked = city.heightAt(sx, sz) > q.y - 30;
      ev.length = 0;
      run(0.5, { hold: true }, 1 / 60, () => has('attach'));
      const att = ev.find((e) => e[0] === 'attach');
      const e0 = cr.extra;
      run(1.5, { hold: true });
      ok('a line fired at a crane catches its jib', blocked || (att && att[2] === 'jib'), { kind: att && att[2], blocked, mode: p.mode });
      if (att && att[2] === 'jib') ok('riding the jib slews it round', Math.abs(cr.extra - e0) > 0.01, { extra: +cr.extra.toFixed(3) });
      run(1 / 60);
    }

    // ---- corner whip: hold and steer toward a corner at speed and the line wraps it onto the cross street
    let whipOk = null;
    const mid = world.project(40.7505, -73.989);
    for (const pr of city.prisms) {
      if (whipOk || pr.clutter || pr.y1 < 40 || pr.y0 > 0 || pr.n !== 4 || Math.hypot(pr.cx - mid.x, pr.cz - mid.z) > 900) continue;
      const pts = pr.pts;
      for (let i = 0; i < 4 && !whipOk; i++) {
        const cx = pts[i * 2],
          cz = pts[i * 2 + 1],
          ax = pts[((i + 3) % 4) * 2] - cx,
          az = pts[((i + 3) % 4) * 2 + 1] - cz,
          al = Math.hypot(ax, az),
          bx = pts[((i + 1) % 4) * 2] - cx,
          bz = pts[((i + 1) % 4) * 2 + 1] - cz,
          bl = Math.hypot(bx, bz);
        // run past the corner along the face a->corner, on the outside, 8 m off it
        const fx = -ax / al,
          fz = -az / al,
          ox = -bx / bl,
          oz = -bz / bl;
        for (const side of [1, -1]) {
          // steer toward the building: the side the building is on
          const rx = -fz * side,
            rz = fx * side;
          if (rx * -ox + rz * -oz < 0.7) continue;
          const y = 22,
            sx = cx + ox * 8 - fx * 22,
            sz = cz + oz * 8 - fz * 22;
          if (city.heightAt(sx, sz) > 4 || city.heightAt(cx + ox * 8 + fx * 6, cz + oz * 8 + fz * 6) > 4) continue;
          p.reset(sx, y, sz, Math.atan2(-fx, -fz));
          p.mode = 'air';
          p.vel.set(fx * 26, 0, fz * 26);
          p.whipCd = 0;
          ev.length = 0;
          run(1.6, { hold: true, steer: side }, 1 / 60, () => has('whip'));
          if (has('whipStart')) whipOk = { started: true, whip: has('whip'), side, speed: +p.speed.toFixed(1) };
          run(1 / 60);
        }
      }
    }
    ok('holding and steering toward a corner whips round it onto the cross street', whipOk && whipOk.whip, whipOk || { note: 'no corner whip' });

    // ---- reel: dragging up on a held line shortens it
    const { s: st } = (() => {
      const q = world.project(40.7484, -73.9857),
        s = world.streets.nearest(q.x, q.z, 150);
      return { s };
    })();
    p.reset(st.x, 30, st.z, Math.atan2(-st.dx, -st.dz));
    p.mode = 'air';
    p.vel.set((-st.dx / Math.hypot(st.dx, st.dz)) * 20, 0, (-st.dz / Math.hypot(st.dx, st.dz)) * 20);
    ev.length = 0;
    run(0.6, { hold: true });
    if (p.mode === 'swing') {
      const L0 = p.ropeTarget;
      run(0.6, { hold: true, lift: 1 });
      ok('dragging up on a held line reels it in', p.ropeTarget < L0 - 2 && has('reel'), { before: +L0.toFixed(1), after: +p.ropeTarget.toFixed(1) });
      const L1 = p.ropeTarget;
      run(0.6, { hold: true, lift: -1 });
      ok('dragging down lets it out again', p.ropeTarget > L1 + 2, { before: +L1.toFixed(1), after: +p.ropeTarget.toFixed(1) });
    } else ok('dragging up on a held line reels it in', false, { note: 'no swing', mode: p.mode });
    run(1 / 60);

    // ---- a roll: tap just before touching down keeps the speed
    const land = (tap) => {
      p.reset(st.x, 6, st.z, Math.atan2(-st.dx, -st.dz));
      p.mode = 'air';
      const L = Math.hypot(st.dx, st.dz);
      p.vel.set((-st.dx / L) * 16, -14, (-st.dz / L) * 16);
      ev.length = 0;
      for (let t = 0; t < 1; t += 1 / 60) {
        const gap = p.pos.y - p.radius - city.heightAt(p.pos.x, p.pos.z);
        game.step(1 / 60, I({ events: tap && gap < 2.5 && gap > 0.5 && !p.rollQ ? ['tap'] : [] }));
        if (p.mode === 'ground') break;
      }
      run(0.25);
      return Math.hypot(p.vel.x, p.vel.z);
    };
    const plain = land(false),
      rolled = land(true);
    ok('a tap just before landing rolls out with the speed', has('roll') && rolled > plain + 2, { plain: +plain.toFixed(1), rolled: +rolled.toFixed(1) });

    // ---- walls: drag down to cling, swipe to kick off that way
    let wall = null;
    for (const pr of city.prisms) {
      if (wall) break;
      if (pr.y1 < 30 || pr.y1 > 90 || pr.y0 > 0.5 || pr.n < 4 || Math.hypot(pr.cx - mid.x, pr.cz - mid.z) > 1500) continue;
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
      if (city.heightAt(mx + nx * 6, mz + nz * 6) > 0 || city.heightAt(mx + nx * 1.2, mz + nz * 1.2) > 0) continue;
      wall = { mx, mz, nx, nz, top: pr.y1 };
    }
    if (wall) {
      p.reset(wall.mx + wall.nx * 1.2, 0.56, wall.mz + wall.nz * 1.2, Math.atan2(wall.nx, wall.nz));
      p.mode = 'ground';
      p.vel.set(0, 0, 0);
      run(1.2, { hold: true }, 1 / 60, () => p.mode === 'wall' && p.pos.y > 5);
      const y0 = p.pos.y;
      run(0.8, { hold: true, lift: -1 });
      const clung = p.mode === 'wall' && Math.abs(p.pos.y - y0) < 1.2 && p.clinging;
      ok('dragging down on a wall clings to it', clung, { mode: p.mode, moved: +(p.pos.y - y0).toFixed(2) });
      ev.length = 0;
      run(1 / 60, { hold: true, lift: -1, events: ['trickR'] });
      const away = p.vel.x * wall.nx + p.vel.z * wall.nz;
      ok('a swipe on a wall kicks off it', has('wallKick') && p.mode === 'air' && away > 4 && p.vel.y > 6, { away: +away.toFixed(1), vy: +p.vel.y.toFixed(1) });
      run(1.5);
    } else ok('dragging down on a wall clings to it', false, { note: 'no wall' });

    // ---- a spire: a line on its tip whips you round it
    const spire = S.tops.find((t) => t.pivot && t.top - t.base > 20);
    if (spire) {
      const r = 26,
        sx = spire.x + r,
        sz = spire.z;
      p.reset(sx, spire.top - 30, sz, Math.atan2(r, 0)); // facing the spire (heading points along -forward)
      p.heading = Math.atan2(sx - spire.x, sz - spire.z);
      p.mode = 'air';
      p.vel.set(0, 2, -22);
      ev.length = 0;
      run(0.5, { hold: true }, 1 / 60, () => has('attach'));
      const att = ev.find((e) => e[0] === 'attach');
      ok('a line fired at a spire catches its tip', att && att[2] === 'spire', { kind: att && att[2], blocked: city.heightAt(sx, sz) > spire.top - 35 });
      run(1 / 60);
    }

    // ---- the tempo: perfect releases in a row build it, anything else drops it
    p.tempo = 0;
    p._beat(true, false);
    p._beat(true, false);
    const two = p.tempo;
    p._beat(false, false);
    ok('perfect releases build the tempo, a sloppy one drops it', two === 2 && p.tempo === 0, { two, after: p.tempo });

    // ---- steam: a stack lifts a hero passing low over it
    const vents = game.fx && [...game.fx.vents.values()][0];
    if (vents) {
      game.fx.enabled = true;
      p.reset(vents[0], 6, vents[1], 0);
      p.mode = 'air';
      p.vel.set(4, -2, 0);
      game.fx.ventCd = 0;
      run(0.1);
      ok('a steam stack lifts you', p.vel.y > 5, { vy: +p.vel.y.toFixed(1) });
      game.fx.enabled = false;
      p.ext.set(0, 0, 0);
    }

    // ---- courses: each prepares a route from the city's own surfaces (the Summit Runs from the summits' roofs)
    const jobs = game.open.jobs.filter((j) => ['laundry', 'crowns', 'awnings', 'sky', 'summit'].includes(j.type));
    ok(
      'the courses, sky routes and Summit Runs are on the job list',
      ['laundry', 'crowns', 'awnings'].every((t) => jobs.some((j) => j.type === t)) &&
        jobs.filter((j) => j.type === 'sky').length >= 4 &&
        jobs.filter((j) => j.type === 'summit').length === 6,
      {
        jobs: jobs.map((j) => j.type),
      },
    );
    const prep = {},
      climbs = {};
    for (const j of jobs) {
      const key = j.type === 'summit' ? j.id : j.type;
      if (prep[key] !== undefined && j.type === 'sky') continue;
      game.state = 'play';
      game.run.state = 'roam';
      p.reset(j.x, 0.56, j.z, 0);
      p.mode = 'ground';
      const started = game.run.startJob(j);
      const c = game.run.call;
      prep[key] = started ? { n: c.points.length, par: Math.round(c.par.gold) } : false;
      if (started && j.type === 'summit') {
        // a Summit Run checks in by standing on each roof: near its middle, feet at its height; a ledge well below
        // the roof, or the roof's far edge, does not count
        const q = c.points[0],
          low = { ...p.pos, x: q.x, y: q.roof.y - 8 + 0.56, z: q.z },
          wide = { ...p.pos, x: q.x + 12, y: q.roof.y + 0.56, z: q.z };
        const at = (pos) => c.check(game.run, { mode: 'ground', pos });
        climbs[j.id] = {
          low: at(low),
          wide: at(wide),
          air: c.check(game.run, { mode: 'air', pos: { x: q.x, y: q.roof.y + 0.56, z: q.z } }),
          all: c.points.every((r, i) => {
            c.i = i;
            return at({ x: r.x, y: r.roof.y + 0.56, z: r.z });
          }),
          silver: Math.abs(c.par.silver / c.par.gold - 1.4) < 1e-6,
        };
        c.i = 0;
      }
      if (started) {
        game.run.finishCall(false, 0, 'test');
        game.open.jobLock = null;
      }
    }
    game.state = 'draft';
    ok('every course finds its route', Object.values(prep).every(Boolean), prep);
    ok(
      'every Summit Run checks in on each of its roofs, and only standing on top (not below it, off to the side or in the air); silver is 1.4x gold',
      Object.keys(climbs).length === 6 && Object.values(climbs).every((r) => !r.low && !r.wide && !r.air && r.all && r.silver),
      climbs,
    );

    // a ghost tape survives the round trip
    const { GhostTape } = await import('./src/game/courses.js');
    const tape = new GhostTape(100, -50);
    for (let i = 0; i < 30; i++) tape.record(0.1, { x: 100 + i, y: 20 + i * 0.5, z: -50 - i });
    const back = GhostTape.decode(JSON.parse(JSON.stringify(tape.encode())));
    ok('a ghost of your best run is saved and read back', back && back.n === tape.n && back.a[3 * 10] === 20, { n: back && back.n });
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
