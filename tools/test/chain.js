// One move handed on to the next (src/player/move_chain.js): a launch timed on the gold, and steered; what is asked for in
// the middle of a zip, a corner whip or an awning done when it lets go; a fresh press answered at once; a pull on a line
// where there is no ledge; a wall run into, run along and leapt off with the pace they came with; a leap off the edge of a
// roof.  Exits non-zero on failure.
//   node tools/test/chain.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open('autostart&noquality');
  const rows = await page.evaluate(() => {
    const out = [],
      ok = (name, pass, info = {}) => out.push({ name, pass: !!pass, ...info });
    window.requestAnimationFrame = () => 0;
    game.save.data.settings.tutorialDone = true;
    game.startRoam(3);
    const p = game.player,
      city = p.city,
      dt = 1 / 60,
      ev = [];
    for (const k of [
      'wallrun',
      'launch',
      'dash',
      'dive',
      'trick',
      'jump',
      'zip',
      'vault',
      'tug',
      'denied',
      'wallLeap',
      'ledge',
      'attach',
      'release',
      'whip',
      'bounce',
      'sweet',
    ])
      p.on(k, (...a) => ev.push([k, ...a]));
    const has = (k) => ev.some((e) => e[0] === k),
      got = (k) => ev.find((e) => e[0] === k),
      hs = () => Math.hypot(p.vel.x, p.vel.z),
      mid2 = (a) => [...a].sort((x, y) => x - y)[a.length >> 1],
      r1 = (x) => +x.toFixed(1);
    const step = (o = {}) => {
      p.doorFor = null;
      p.step(dt, { hold: false, steer: 0, lift: 0, events: [], ...o });
    };
    const until = (o, f, max = 3) => {
      for (let t = 0; t < max; t += dt) {
        if (f()) return t;
        step(typeof o === 'function' ? o() : o);
      }
      return null;
    };
    const air = (x, y, z, h, v, vy) => {
      p.reset(x, y, z, h);
      p.airTime = 0.3;
      p.vel.set(-Math.sin(h) * v, vy, -Math.cos(h) * v);
      ev.length = 0;
    };
    // places: out over the avenues and streets of midtown, with a way along them; and walls square across from them
    const c = world.project(40.7505, -73.989),
      spots = [],
      walls = [];
    for (let i = 0; i < 160; i++) {
      const s = world.streets.nearest(c.x + ((i * 137) % 1100) - 550, c.z + ((i * 211) % 1100) - 550, 150);
      if (!s) continue;
      const l = Math.hypot(s.dx, s.dz) || 1,
        dx = s.dx / l,
        dz = s.dz / l,
        q = { t: 0, prism: null };
      if (spots.length < 40) spots.push([s.x, [40, 60, 85][i % 3], s.z, Math.atan2(-dx, -dz) + ((i % 5) - 2) * 0.15]);
      for (const k of [1, -1]) {
        const nx = -dz * k,
          nz = dx * k;
        if (!city.raycast(s.x, 30, s.z, nx, 0, nz, 30, q, false) || !q.prism) continue;
        if (q.prism.y1 > 44 && q.prism.y1 < 95 && Math.abs(q.nx * nx + q.nz * nz) > 0.95 && walls.length < 40)
          walls.push({ x: s.x, z: s.z, dx, dz, nx, nz, d: q.t, top: q.prism.y1 });
      }
    }
    // thrown at a ledge from there; what the thumb does on the way is `how(zip, seconds)`
    const zip = (s, how) => {
      air(...s, 30, 0);
      const f = p.findPerch();
      if (!f || !f.lip) return null;
      step({ events: ['tap'] });
      let t = 0,
        jolt = 0;
      while (p.mode === 'zip' && t < 3) {
        const v = p.vel.clone();
        step(how(p.zipS, t) || {});
        jolt = Math.max(jolt, p.vel.distanceTo(v));
        t += dt;
      }
      const L = got('launch');
      return { launch: !!L, timed: !!(L && L[2]), fast: hs(), up: p.vel.y, way: Math.atan2(p.vel.x, p.vel.z), jolt, t };
    };

    // ---- a launch, timed: pressed while the mark is gold
    {
      let was = false;
      const all = spots.map((s) => {
        was = false;
        const held = zip(s, () => ({ hold: true })),
          early = zip(s, (z, t) => ({ down: t < dt, events: t < dt ? ['tap'] : [] })),
          timed = zip(s, () => {
            const now = p.sweet && !was;
            was = was || now;
            return { down: now, events: now ? ['tap'] : [] };
          }),
          none = zip(s, () => ({}));
        return held && early && timed && none && held.launch ? { held, early, timed, none } : null;
      });
      const a = all.filter(Boolean);
      ok(
        'a press as the ledge goes gold is a timed launch: faster and higher than one held for, which is a launch all the same',
        a.length > 12 &&
          a.every((q) => q.timed.timed && !q.held.timed && q.timed.up > q.held.up + 1) &&
          mid2(a.map((q) => q.timed.fast)) > mid2(a.map((q) => q.held.fast)) + 4,
        { n: a.length, held: r1(mid2(a.map((q) => q.held.fast))), timed: r1(mid2(a.map((q) => q.timed.fast))) },
      );
      ok(
        'a tap too early is a launch, and not a timed one; nothing pressed, and they come over onto the roof',
        a.every((q) => q.early.launch && !q.early.timed && !q.none.launch),
        {
          n: a.length,
        },
      );
      ok(
        'a timed launch does not jolt (nine in ten change the velocity by under 14 m/s in any one frame)',
        a.filter((q) => q.timed.jolt < 14).length >= a.length * 0.9,
        {
          worst: r1(Math.max(...a.map((q) => q.timed.jolt))),
        },
      );
      // gold for long enough to be answered, and gold means it: pressed on any frame of it, it counts, and on any other it does not
      let gold = 0,
        wrong = 0,
        n = 0;
      const s = spots[all.findIndex(Boolean)];
      for (let k = 0; k < 90; k++) {
        let i = 0,
          lit = null;
        const q = zip(s, () => (i++ === k ? ((lit = p.sweet), { down: true, events: ['tap'] }) : {}));
        if (lit === null) break;
        n++;
        gold += lit;
        wrong += q.timed !== lit;
      }
      ok('gold is when it counts, and never when it does not; and it lasts a quarter of a second at least', n > 20 && !wrong && gold >= 15, {
        frames: n,
        gold,
        wrong,
      });
      const mash = spots.map((q) => zip(q, (z, t) => (Math.round(t * 60) % 5 === 0 ? { down: true, events: ['tap'] } : {}))).filter(Boolean);
      ok('tapping away all the way up is not timing', mash.length > 12 && mash.every((q) => !q.timed), { n: mash.length });
      p.tempo = 1;
      air(...s, 30, 0);
      p.tempo = 1;
      step({ events: ['tap'] });
      was = false;
      until(
        () => {
          const now = p.sweet && !was;
          was = was || now;
          return { down: now };
        },
        () => p.mode !== 'zip',
      );
      ok('a timed launch is a beat of the tempo, and opens a chain of tricks', p.tempo === 2 && p.chain.some((q) => q.name === 'POINT LAUNCH'), {
        tempo: p.tempo,
      });
    }

    // ---- as a thumb does it: down first, and only when it lifts is it a tap (or a flick up), by when they may be off already
    {
      let n = 0,
        clean = 0,
        kept = 0,
        bad = '';
      for (const s of spots)
        for (const [after, e] of [
          [5, 'tap'],
          [12, 'tap'],
          [7, 'boost'],
          [14, 'boost'],
          [0, 'hold'],
        ]) {
          air(...s, 30, 0);
          const f = p.findPerch();
          if (!f || !f.lip) continue;
          const dash = p.dash;
          step({ events: ['tap'], down: true }); // (a key is a press and a tap in one)
          let down = -1,
            i = 0;
          for (; i < 240 && (down < 0 || i < down + 26); i++) {
            // the thumb comes down with the mark gold and the ledge right there
            const now = down < 0 && p.mode === 'zip' && p.zipS.thereT >= 0.05;
            if (now) (down = i), (ev.length = 0);
            step({ down: now, events: down >= 0 && e !== 'hold' && i === down + after ? [e] : [], hold: e === 'hold' && down >= 0 && i >= down + 9 });
          }
          if (down < 0) continue;
          n++;
          const L = got('launch');
          kept += !!(L && L[2]);
          const ok1 = p.mode !== 'zip' && !has('zip') && !has('tug') && !has('denied') && !has('dash') && !has('attach') && p.dash >= dash;
          clean += ok1;
          if (!ok1) bad = [e, after, p.mode, ...ev.map((q) => q[0])].join(' ');
        }
      ok(
        'one touch is one thing: a tap or a flick up that launches them is not a zip, a pull or a boost as well, nor is a hold a line at once',
        n > 60 && clean === n && kept === n,
        {
          n,
          clean,
          timed: kept,
          bad,
        },
      );
    }

    // ---- steered on the way up
    {
      const d = [];
      for (const s of spots) {
        const l = zip(s, () => ({ hold: true, steer: -1 })),
          r = zip(s, () => ({ hold: true, steer: 1 }));
        if (!l || !r || !l.launch || !r.launch) continue;
        let a = l.way - r.way;
        a = Math.atan2(Math.sin(a), Math.cos(a));
        d.push((Math.abs(a) * 180) / Math.PI);
      }
      ok('steering on the way up a line turns the launch', d.length > 12 && mid2(d) > 40, { n: d.length, apart: Math.round(mid2(d)) });
    }

    // ---- asked for in the middle of a zip
    {
      const ask = (e, want) => {
        let n = 0,
          yes = 0,
          at = 0;
        for (const s of spots) {
          let sent = false;
          const q = zip(s, (z, t) => {
            if (sent || t < 0.15) return {};
            sent = true;
            ev.length = 0;
            return { events: [e] };
          });
          if (!q || !sent) continue;
          n++;
          until({}, () => has(want), 0.3);
          if (has(want)) yes++, (at += q.t);
        }
        return { n, yes, secs: +(at / Math.max(1, yes)).toFixed(2) };
      };
      const dive = ask('dive', 'dive'),
        up = ask('boost', 'launch'),
        trick = ask('trickR', 'trick');
      ok('a flick down on the way up a line lets go of it, and dives', dive.n > 12 && dive.yes === dive.n && dive.secs < 0.25, dive);
      ok('a flick up is a leap off the ledge', up.n > 12 && up.yes >= up.n * 0.85, up);
      ok('a swipe is a leap off it into the trick', trick.n > 12 && trick.yes >= trick.n * 0.85, trick);
    }

    // ---- asked for in the middle of a corner whip
    {
      const whip = (e, late) => {
        for (const w of walls)
          for (const k of [1, -1]) {
            air(w.x, 30, w.z, Math.atan2(-w.dx * k, -w.dz * k), 32, 0);
            p.swingLock = 9;
            p._held = true;
            until({}, () => p.whipSeen && p.whipSeen.along < 22, 1.6);
            const c2 = p.whipSeen;
            if (!c2) continue;
            p.pos.y = Math.max(p.pos.y, 22);
            p.vel.y = 0;
            p.swingLock = 0;
            until({ hold: true, steer: c2.side }, () => p.mode !== 'air', 0.5);
            if (p.mode !== 'whip') continue;
            until({ hold: true, steer: c2.side }, () => p.mode !== 'whip' || (p.whip.taut && p.whip.turn > p.whip.phi * late), 2);
            if (p.mode !== 'whip') continue;
            ev.length = 0;
            step({ hold: true, steer: c2.side, events: [e] });
            const still = p.mode === 'whip';
            until({ hold: true, steer: c2.side }, () => p.mode !== 'whip', 1.5);
            for (let i = 0; i < 3; i++) step({});
            return { still, whip: has('whip'), dash: has('dash'), dive: has('dive'), trick: has('trick') };
          }
        return null;
      };
      const boost = whip('boost', 0.6),
        trick = whip('trickR', 0.6),
        dive = whip('dive', 0.3);
      ok(
        'a boost asked for late in a corner whip is given as it slings them out, and so is a trick',
        boost && boost.whip && boost.dash && trick && trick.whip && trick.trick,
        {
          boost,
          trick,
        },
      );
      ok('a flick down in the middle of one lets go of it at once', dive && !dive.still && dive.dive && !dive.whip, dive || {});
      p.asked = { ev: 'boost', till: p.clock - 0.01 };
      ev.length = 0;
      air(...spots[0], 20, 0);
      p.asked = { ev: 'boost', till: p.clock - 0.01 };
      step({});
      ok('and what was asked for too long ago is let drop', !has('dash') && !p.asked);
    }

    // ---- a fresh press is answered at once; a thumb left down has its beat of hang time
    {
      const wait = (fresh) => {
        const w = [];
        for (const s of spots) {
          air(s[0], 45, s[2], s[3], 28, -6);
          if (until({ hold: true }, () => p.mode === 'swing' && p.taut, 1.5) === null) continue;
          p._release(false);
          if (fresh) for (let i = 0; i < 4; i++) step({});
          const t = until({ hold: true }, () => p.mode === 'swing', 1);
          if (t !== null) w.push(t + (fresh ? 4 * dt : 0));
        }
        return w;
      };
      const left = wait(false),
        fresh = wait(true);
      ok('let go and pressed again, the next line goes out at once; a thumb left down waits for the top of it', mid2(left) > 0.28 && mid2(fresh) < 0.2, {
        left: +mid2(left).toFixed(2),
        fresh: +mid2(fresh).toFixed(2),
      });
    }

    // ---- no ledge about: a pull on a line
    {
      const a = [];
      for (const s of spots) {
        air(s[0], 40, s[2], Math.round(s[3] * 100) / 100, 18, -10);
        p.findPerch = p._tapPerch = () => null;
        let jolt = 0;
        const y = p.pos.y;
        step({ events: ['tap'] });
        if (has('tug')) {
          for (let i = 0; i < 18; i++) {
            const v = p.vel.clone();
            step({});
            jolt = Math.max(jolt, p.vel.distanceTo(v));
          }
          const q = { fast: hs(), up: p.pos.y - y, jolt };
          step({ events: ['tap'] });
          for (let i = 0; i < 18; i++) step({});
          step({ events: ['tap'] });
          a.push({ ...q, twice: ev.filter((e) => e[0] === 'tug').length, denied: has('denied') });
        }
        delete p.findPerch;
        delete p._tapPerch;
      }
      ok(
        'a tap with no ledge about pulls them on, up to a speed that swinging beats, and holds them up; twice, and then not till they have caught hold of something',
        a.length > 20 &&
          a.every((q) => q.twice === 2 && q.denied) &&
          a.filter((q) => q.fast > 25 && q.fast < 35 && q.up > -1.5 && q.jolt < 8).length > a.length * 0.85,
        { n: a.length, fast: a.length && r1(mid2(a.map((q) => q.fast))), jolt: a.length && r1(Math.max(...a.map((q) => q.jolt))) },
      );
      const sea = { x: city.bounds.minx - 500, z: city.bounds.minz - 500 };
      air(sea.x, 60, sea.z, 0, 20, 0);
      step({ events: ['tap'] });
      ok('with nothing at all to pull on, it says so', has('denied') && !has('tug'));
    }

    // ---- walls
    {
      const up = [];
      for (const w of walls) {
        air(w.x + w.nx * (w.d - 9), w.top - 25, w.z + w.nz * (w.d - 9), Math.atan2(-w.nx, -w.nz), 34, 0);
        p.swingLock = 2;
        p._held = true;
        until({ hold: true }, () => p.mode === 'wall', 1.5);
        if (p.mode !== 'wall') continue;
        for (let i = 0; i < 6; i++) step({ hold: true });
        const v = p.vel.y,
          t = until({ hold: true }, () => p.mode !== 'wall', 5);
        if (t === null || !has('vault')) continue;
        up.push({ v, t, over: hs() });
      }
      ok(
        'run into head on, a wall is run up with the pace they came at it with, and the last of it goes over the top with them',
        up.length > 15 && mid2(up.map((q) => q.v)) > 22 && mid2(up.map((q) => q.t)) < 1.3 && mid2(up.map((q) => q.over)) > 10,
        {
          n: up.length,
          up: up.length && r1(mid2(up.map((q) => q.v))),
          secs: up.length && r1(mid2(up.map((q) => q.t))),
          over: up.length && r1(mid2(up.map((q) => q.over))),
        },
      );
      const along = (how) => {
        const a = [];
        for (const w of walls)
          for (const k of [1, -1]) {
            const b = 0.6,
              hx = w.dx * k * Math.cos(b) + w.nx * Math.sin(b),
              hz = w.dz * k * Math.cos(b) + w.nz * Math.sin(b);
            air(w.x + w.nx * (w.d - 5), 34, w.z + w.nz * (w.d - 5), Math.atan2(-hx, -hz), 34, 0);
            p.swingLock = 0.9;
            p._held = true;
            p.whipCd = 2;
            const into = -p.fz * w.nx + p.fx * w.nz > 0 ? 1 : -1;
            until({ hold: true, steer: into * 0.6 }, () => p.mode !== 'air', 0.9);
            if (p.mode !== 'wall' || p.wallKind !== 'side') continue;
            const n = how === 'brush' ? 3 : 25;
            for (let i = 0; i < n && p.mode === 'wall'; i++) step({ hold: true });
            if (p.mode !== 'wall' || p.wallKind !== 'side') continue;
            const v = hs();
            ev.length = 0;
            if (how === 'away') until({ hold: true, steer: -into }, () => p.mode !== 'wall', 0.4);
            else step({});
            if (has('ledge') || has('wallrun')) continue; // (the wall ended first, or another stood across the way)
            a.push({ v, off: p.mode === 'air', keeps: hs() / v, up: p.vel.y, out: -(p.vel.x * w.nx + p.vel.z * w.nz) });
          }
        return a;
      };
      const off = along('lift'),
        away = along('away'),
        brush = along('brush');
      const leapt = (a) => a.length > 12 && a.every((q) => q.off && q.keeps > 0.9 && q.up > 6 && q.out > 3);
      ok('a run along a wall keeps their pace, and letting go of it is a leap off it: out, up, and as fast', leapt(off) && mid2(off.map((q) => q.v)) > 27, {
        n: off.length,
        pace: off.length && r1(mid2(off.map((q) => q.v))),
        up: off.length && r1(mid2(off.map((q) => q.up))),
      });
      ok('and so is steering away from it', leapt(away), { n: away.length, worst: r1(Math.min(...away.map((q) => q.up))) });
      // into an inside corner: on up the wall that stands across the way
      const corner = [];
      for (const w of walls)
        for (const k of [1, -1]) {
          const b = 0.6,
            hx = w.dx * k * Math.cos(b) + w.nx * Math.sin(b),
            hz = w.dz * k * Math.cos(b) + w.nz * Math.sin(b);
          air(w.x + w.nx * (w.d - 5), 34, w.z + w.nz * (w.d - 5), Math.atan2(-hx, -hz), 34, 0);
          p.swingLock = 0.9;
          p._held = true;
          p.whipCd = 2;
          const into = -p.fz * w.nx + p.fx * w.nz > 0 ? 1 : -1;
          until({ hold: true, steer: into * 0.6 }, () => p.mode !== 'air', 0.9);
          if (p.mode !== 'wall' || p.wallKind !== 'side') continue;
          let stuck = 0;
          const from = p.pos.clone();
          until(
            { hold: true },
            () => {
              stuck += p.wallKind === 'side' && p.modeTime > 0.05 && p.pos.distanceTo(from) < 0.25 * p.speed * dt;
              from.copy(p.pos);
              return p.mode !== 'wall' || p.wallKind === 'up';
            },
            2.5,
          );
          if (p.mode === 'wall' && p.wallKind === 'up') corner.push({ stuck, up: p.vel.y });
          else if (stuck) corner.push({ stuck, up: 0 });
        }
      ok(
        'a run along a wall into an inside corner goes on up the wall across it, and never on the spot',
        corner.length && corner.every((q) => !q.stuck && q.up > 20),
        {
          n: corner.length,
          stuck: corner.filter((q) => q.stuck).length,
          up: corner.length && r1(Math.min(...corner.map((q) => q.up))),
        },
      );
      ok('only brushed, it gives next to no height (they do not bounce up between two walls)', brush.length > 12 && brush.every((q) => q.up < 3), {
        n: brush.length,
        most: r1(Math.max(...brush.map((q) => q.up))),
      });
    }

    // ---- the edge of a roof
    {
      const run = (hold) => {
        const a = [];
        for (const w of walls) {
          air(w.x + w.nx * (w.d + 5), w.top + 1.2, w.z + w.nz * (w.d + 5), Math.atan2(w.nx, w.nz), 15, -3);
          p.swingLock = 1;
          p._held = true;
          until({ hold: true }, () => p.mode === 'ground', 0.6);
          if (p.mode !== 'ground' || Math.abs(p.pos.y - p.radius - w.top) > 0.5) continue;
          ev.length = 0;
          until({ hold }, () => p.mode !== 'ground', 1.5);
          const e = got('ledge');
          if (e) a.push({ leap: !!e[1], up: p.vel.y, v: hs() });
        }
        return a;
      };
      const held = run(true);
      ok('run off the edge of a roof, they leap', held.length >= 5 && held.every((q) => q.leap && q.up > 6 && q.v > 14), {
        n: held.length,
        up: held.length && r1(mid2(held.map((q) => q.up))),
      });
      const w = walls[0];
      p.reset(w.x + w.nx * (w.d + 1.2), w.top + p.radius, w.z + w.nz * (w.d + 1.2), Math.atan2(w.nx, w.nz));
      p.mode = 'ground';
      p.onRoof = true;
      ev.length = 0;
      until({ hold: true, lift: -1 }, () => has('ledge'), 2);
      ok('walked off (the thumb pulled down), they step', !has('ledge') || (!got('ledge')[1] && p.vel.y < 2), { ledge: has('ledge') });
    }

    // ---- the body and the camera go over with them: no limb snaps, and the camera is not thrown about
    {
      const av = game.avatar,
        cam = game.cam,
        b = av.rig.bones,
        C = game.camera,
        snaps = { bone: 0, at: '', cam: 0, camAt: '' };
      let prev = null,
        was = null,
        n = 0;
      const turn = (a, z) => {
        const q = a.clone().invert().multiply(z),
          l = Math.hypot(q.x, q.y, q.z),
          k = l > 1e-9 ? (2 * Math.atan2(l * Math.sign(q.w || 1), Math.abs(q.w))) / l : 0;
        return new THREE.Vector3(q.x * k, q.y * k, q.z * k);
      };
      const watch = (secs, label, how) => {
        prev = was = null;
        cam.snap();
        for (let t = 0; t < secs; t += dt) {
          step(how(t) || {});
          av.update(dt);
          cam.update(dt);
          const now = { q: {}, c: C.position.clone().sub(p.pos) };
          for (const k in b) now.q[k] = b[k].quaternion.clone();
          if (prev) {
            const d = { q: {}, c: now.c.clone().sub(prev.c) };
            for (const k in b) d.q[k] = turn(prev.q[k], now.q[k]);
            if (was && t > 0.15) {
              n++;
              const c2 = d.c.distanceTo(was.c);
              if (c2 > snaps.cam) (snaps.cam = c2), (snaps.camAt = label + ' ' + p.mode);
              for (const k in b) {
                const j = d.q[k].distanceTo(was.q[k]) * 57.3;
                if (j > snaps.bone) (snaps.bone = j), (snaps.at = [label, k, av.currentName, p.mode].join(' '));
              }
            }
            was = d;
          }
          prev = now;
        }
      };
      for (const w of walls.slice(0, 12)) {
        air(w.x + w.nx * (w.d - 9), w.top - 18, w.z + w.nz * (w.d - 9), Math.atan2(-w.nx, -w.nz), 33, 0);
        p.swingLock = 1.5;
        p._held = true;
        watch(2.2, 'over the top', () => ({ hold: true }));
        for (const k of [1, -1]) {
          const hx = w.dx * k * 0.82 + w.nx * 0.57,
            hz = w.dz * k * 0.82 + w.nz * 0.57;
          air(w.x + w.nx * (w.d - 5), 34, w.z + w.nz * (w.d - 5), Math.atan2(-hx, -hz), 34, 0);
          p.swingLock = 0.9;
          p._held = true;
          p.whipCd = 2;
          const into = -p.fz * w.nx + p.fx * w.nz > 0 ? 1 : -1;
          let on = 0;
          watch(2, 'along a wall', () => {
            on += p.mode === 'wall' ? dt : 0;
            return { hold: !(on > 0.7 && (p.mode === 'wall' || p.airTime < 0.15)), steer: on ? 0 : into * 0.6 };
          });
        }
      }
      for (const s of spots.slice(0, 12)) {
        let done = 0;
        air(...s, 28, 0);
        watch(2.2, 'a launch, a trick and a line', () => {
          if (p.mode === 'air' && !done && p.findPerch()) return (done = 1), { events: ['tap'] };
          if (p.mode === 'zip') return p.sweet && done === 1 ? ((done = 2), { down: true, events: ['tap'] }) : {};
          if (done === 2) return (done = 3), { events: ['trickR'] };
          return { hold: done === 3 && p.airTime > 0.5 };
        });
        air(s[0], 90, s[2], s[3], 24, -4);
        p.swingLock = 0.8;
        p._held = true;
        watch(2.2, 'a tuck and a line', () => ({ hold: true }));
      }
      ok('the body goes from move to move with no limb snapping across (wall runs, leaps, launches, tricks and lines)', n > 3000 && snaps.bone < 75, {
        frames: n,
        worst: r1(snaps.bone),
        at: snaps.at,
      });
      ok('and the camera is not thrown in or out by one (off the end of a wall run it was, by ten metres)', n > 3000 && snaps.cam < 5, {
        worst: r1(snaps.cam),
        at: snaps.camAt,
      });
    }

    // ---- and none of it is a quicker way about than swinging
    {
      const st = [];
      for (let i = 0; i < 400 && st.length < 16; i++) {
        const q = world.project(40.708 + 0.00171 * ((i * 7) % 61), -74 + 0.0009 * ((i * 11) % 31)),
          s = world.streets.nearest(q.x, q.z, 150);
        if (!s || city.heightAt(s.x, s.z) > 4) continue;
        const l = Math.hypot(s.dx, s.dz) || 1;
        for (const k of [1, -1]) {
          let clear = true;
          for (let d = 0; d < 260; d += 20) if (city.heightAt(s.x + (s.dx / l) * k * d, s.z + (s.dz / l) * k * d) > 6) clear = false;
          if (clear) {
            st.push([s.x, s.z, (s.dx / l) * k, (s.dz / l) * k]);
            break;
          }
        }
      }
      const go = (zips) =>
        mid2(
          st.map(([x0, z0, dx, dz]) => {
            const h0 = Math.atan2(-dx, -dz);
            air(x0, 42, z0, h0, 28, 0);
            let look = 0;
            for (let t = 0; t < 10; t += dt) {
              const off = (p.pos.x - x0) * -dz + (p.pos.z - z0) * dx,
                e = h0 + Math.max(-0.5, Math.min(0.5, off * 0.03)) - p.heading,
                steer = Math.max(-1, Math.min(1, -Math.atan2(Math.sin(e), Math.cos(e)) * 2.5)),
                o = { hold: true, steer, events: [] };
              if (p.mode === 'swing') o.hold = !(p.swingTime > 0.36 && p.vel.y / (p.speed || 1) > 0.42);
              else if (zips && p.mode === 'zip') {
                o.hold = false;
                o.down = p.sweet;
              } else if (zips && p.mode === 'air') {
                o.hold = p.vel.y < -6;
                if (p.airTime > 0.15 && p.vel.y < 9 && (look -= dt) <= 0) {
                  look = 0.12;
                  if (p.findPerch()) o.events.push('tap'), (o.hold = false);
                }
              }
              if (p.mode === 'ground' && p.groundTime > 0.3) o.events.push('boost');
              step(o);
            }
            return ((p.pos.x - x0) * dx + (p.pos.z - z0) * dz) / 10;
          }),
        );
      const swing = go(false),
        zips = go(true);
      ok('zips sprung off one after another, every one of them timed, are slower down an avenue than swinging', st.length > 10 && zips < swing * 0.9, {
        runs: st.length,
        swinging: r1(swing),
        zips: r1(zips),
      });
    }
    return out;
  });
  let bad = 0;
  for (const { name, pass, ...info } of rows) {
    if (!pass) bad++;
    console.log((pass ? 'ok   ' : 'FAIL ') + name + '  ' + JSON.stringify(info));
  }
  if (errors.length) {
    bad++;
    console.log('FAIL page errors', errors.slice(0, 5));
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
