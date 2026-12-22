// Open-world check: what exists in the city, and that every kind of thing can be found or done.
//   node tools/test/world.js          exits non-zero on failure
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open();
  const rows = await page.evaluate(async () => {
    const out = [],
      ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const g = game,
      o = g.open,
      city = world.city;
    g.save.data.settings.tutorialDone = true;
    g.startRoam();
    g.state = 'draft'; // the test steps the simulation itself
    const p = g.player,
      d = g.save.data.world;
    const idle = { hold: false, steer: 0, lift: 0, events: [] };
    const tick = (secs, inp = idle) => {
      for (let t = 0; t < secs; t += 1 / 60) {
        g.step(1 / 60, inp);
        o.update(1 / 60);
      }
    };
    const put = (x, y, z) => {
      p.reset(x, y, z, 0);
      p.mode = 'ground';
      p.onRoof = y > 2;
      p.stats = g.run.player.stats;
    };

    // --- content: no lost parcels, hot-dog carts or street requests (cut); the summits are roofs for the Summit Runs
    ok(
      'content generated',
      o.hoods.length === 38 && o.stations.length > 100 && o.jobs.length > 60 && !('parcels' in o) && !('cartSpots' in o) && !('request' in o),
      { hoods: o.hoods.length, stations: o.stations.length, jobs: o.jobs.length },
    );
    const types = {};
    for (const j of o.jobs) types[j.type] = (types[j.type] || 0) + 1;
    ok(
      'all five job types are placed (no Drone Sweep), one rival per district medium that has one, the Broadway Line, the three surface courses, every sky route and a Summit Run in each district',
      ['delivery', 'climb', 'signals', 'rings', 'chase'].every((t) => types[t] > 5) &&
        !types.hunt &&
        types.rival === 6 &&
        types.broadway === 1 &&
        ['laundry', 'crowns', 'awnings'].every((t) => types[t] === 1) &&
        types.sky === 6 &&
        types.summit === 6 &&
        Object.keys(types).length === 12,
      { types },
    );
    const runs = o.jobs.filter((j) => j.type === 'summit'),
      runDistricts = runs.map((j) => world.media.districtAt(j.x, j.z));
    ok(
      'the summits are the tops of tall towers, at least six in each district, and each Summit Run chains four or five of them near its marker, one run per district',
      o.summits.length >= 60 &&
        o.summits.every((q) => q.y >= 90 && Math.abs(city.heightAt(q.x, q.z) - q.y) < 0.7) &&
        ['fidi', 'downtown', 'chelsea', 'midtown', 'uptown', 'harlem'].every(
          (id) => o.summits.filter((q) => world.media.districtAt(q.x, q.z) === id).length >= 6 && runDistricts.includes(id),
        ) &&
        runs.every((j) => j.roofs.length >= 4 && j.roofs.length <= 5 && j.roofs.every((q) => o.summits.includes(q) && Math.hypot(q.x - j.x, q.z - j.z) < 1300)),
      { summits: o.summits.length, runs: runs.map((j) => j.name + ': ' + j.roofs.length + ' roofs in ' + world.media.districtAt(j.x, j.z)) },
    );
    ok(
      'jobs start on a street',
      o.jobs.every((j) => city.heightAt(j.x, j.z) === 0 && world.isLand(j.x, j.z)),
    );
    ok(
      'every job belongs to a neighbourhood',
      o.jobs.every((j) => j.hood),
    );
    ok(
      'nothing is placed off Manhattan island (no bridges to the other islands)',
      o.summits.every((q) => world.isMainland(q.x, q.z)) &&
        o.jobs.every((j) => world.isMainland(j.x, j.z)) &&
        o.stations.every((q) => world.isMainland(q.x, q.z)),
    );
    {
      // every job can actually start from its own marker (a High Ground job was once placed where no tower qualified)
      const bad = [];
      for (const j of o.jobs) {
        put(j.x, 0.56, j.z);
        if (!g.run.startJob(j)) {
          bad.push(j.id + ':' + j.type);
          continue;
        }
        g.run.finishCall(false, 0, 'test');
      }
      o.jobLock = null;
      ok('every job can start from its marker', bad.length === 0, { bad });
      ok(
        'content ids are position based and unique',
        new Set(o.summits.map((q) => q.id)).size === o.summits.length &&
          new Set(o.jobs.map((q) => q.id)).size === o.jobs.length &&
          o.summits.every((q) => /^m-?\d+_-?\d+$/.test(q.id)),
      );
    }

    // --- discovery
    tick(0.5);
    ok('entering a neighbourhood discovers it', Object.keys(d.hoods).length >= 1, { hood: o.hood && o.hood.name });
    const st = o.stations[60];
    put(st.x, 0.56, st.z);
    tick(1.0);
    ok('passing a station finds it', !!d.stations[st.id], { name: st.name });
    const far = o.stations[5];
    o.travelTo(far);
    tick(0.3);
    ok('fast travel moves the hero', Math.hypot(p.pos.x - far.x, p.pos.z - far.z) < 5, { to: far.name });

    // --- every job type: stand on the marker to start, then finish it
    for (const type of ['delivery', 'rings', 'signals', 'chase', 'climb']) {
      const j = o.jobs.find((x) => x.type === type);
      put(j.x, 0.56, j.z);
      tick(1.6);
      const started = g.run.state === 'call' && g.run.call && g.run.call.type === type;
      if (started) {
        tick(0.5);
        g.run.finishCall(true, 500, 'test');
      }
      ok('job: ' + type, started && g.run.state === 'roam' && d.jobs[j.id] && d.jobs[j.id].medal >= 1, {
        where: j.where,
        medal: d.jobs[j.id] && d.jobs[j.id].medal,
      });
      tick(0.4);
      if (type === 'climb') {
        put(j.x, 0.56, j.z);
        tick(1.6);
        ok('a finished job waits until you step off its marker', g.run.state === 'roam');
        put(j.x + 20, 0.56, j.z);
        tick(0.2);
        put(j.x, 0.56, j.z);
        tick(1.6);
        const again = g.run.state === 'call';
        if (again) g.run.finishCall(false, 0, 'test');
        ok('...and can then be replayed', again);
        tick(0.4);
      }
    }
    // --- a ring course starts at a gate: low enough to run or jump through from the street, the clock waiting for it;
    // through it you are thrown up the course into the next ring, with no input at all.  A rival keeps alongside up
    // to the gate and races from it
    for (const type of ['rings', 'rival']) {
      const j = type === 'rings' ? o.jobs.find((x) => x.type === 'rings') : o.jobs.find((x) => x.id === 'rneon');
      put(j.x + 20, 0.56, j.z);
      tick(0.2);
      put(j.x, 0.56, j.z);
      tick(1.6);
      const c = g.run.state === 'call' && g.run.call && g.run.call.type === type ? g.run.call : null,
        res = { started: !!c };
      if (c) {
        const gate = c.rings[0],
          next = c.rings[1],
          s = c.start;
        res.gateFoot = +(gate.pos.y - gate.radius - city.heightAt(gate.pos.x, gate.pos.z)).toFixed(2);
        res.climb = [1, 2, 3, 4].map((k) => Math.round(c.rings[k].pos.y));
        const timer0 = c.timer;
        tick(2);
        res.waited = !c.elapsed && c.timer === timer0 && (type === 'rings' || c.rs < c.route[1].s);
        // a jump from the street 10 m short of the gate, heading through it
        const dx = gate.pos.x - s.x,
          dz = gate.pos.z - s.z,
          dl = Math.hypot(dx, dz);
        p.reset(gate.pos.x - (dx / dl) * 10, 1.2, gate.pos.z - (dz / dl) * 10, Math.atan2(-dx, -dz));
        p.mode = 'air';
        p.vel.set((dx / dl) * 10, 5, (dz / dl) * 10);
        let t = 0,
          thrown = 0;
        while (t < 4 && c.i < 2 && g.run.call === c) {
          tick(1 / 60);
          t += 1 / 60;
          if (c.gated && !thrown) thrown = Math.round(p.vel.y);
        }
        res.through = c.i;
        res.thrown = thrown;
        res.secs = +t.toFixed(2);
        res.clock = +(c.elapsed || 0).toFixed(2);
        if (type === 'rival') res.rivalGoes = c.rs > c.route[1].s;
        if (g.run.call === c) g.run.finishCall(false, 0, 'test');
      }
      ok(
        type === 'rings'
          ? 'a ring course starts at a gate in the street; the clock waits for it, and it throws you into the next ring'
          : 'a rival keeps alongside to the gate and races from it',
        res.started &&
          res.gateFoot < 0 &&
          res.gateFoot > -1.5 &&
          res.waited &&
          res.through === 2 &&
          res.thrown > 8 &&
          res.clock > 0 &&
          res.clock < res.secs &&
          (type === 'rings' || res.rivalGoes),
        res,
      );
      tick(0.4);
    }
    // --- Hot Pursuit is a game of tag: swing through the thief three times, a second apart; each tag spurts it away
    // and spills tips, and the third brings it down
    {
      const j = o.jobs.find((x) => x.type === 'chase');
      put(j.x + 20, 0.56, j.z);
      tick(0.2);
      put(j.x, 0.56, j.z);
      tick(1.6);
      const c = g.run.state === 'call' && g.run.call && g.run.call.type === 'chase' ? g.run.call : null,
        res = { started: !!c };
      if (c) {
        const e = c.thief,
          coins = () => g.entities.pickups.filter((k) => k.type === 'coin' && !k.taken).length;
        const pass = () => {
          p.reset(e.pos.x, e.pos.y, e.pos.z, 0);
          p.mode = 'air';
          p.stats = g.run.player.stats;
          tick(1 / 60);
        };
        const v0 = e.speed,
          c0 = coins();
        pass();
        res.first = { tags: c.tags, faster: e.speed > v0, spilled: coins() - c0 };
        pass(); // straight back through: inside the second's cooldown, so it does not count
        res.again = c.tags;
        tick(1.1);
        pass();
        res.progress = c.progress();
        tick(1.1);
        pass();
        res.done = { state: g.run.state, down: e.dead, medal: d.jobs[j.id] && d.jobs[j.id].medal };
      }
      ok(
        'Hot Pursuit: three tags a second apart bring the thief down, each one speeding it up and spilling tips',
        res.started &&
          res.first.tags === 1 &&
          res.first.faster &&
          res.first.spilled >= 3 &&
          res.again === 1 &&
          res.progress === 'Tags 2/3' &&
          res.done.state === 'roam' &&
          res.done.down &&
          res.done.medal >= 1,
        res,
      );
      tick(0.4);
    }
    // --- every Summit Run: stand on its marker to start, then on each roof in turn, and the medal is won
    {
      const done = [];
      for (const j of runs) {
        o.jobLock = null;
        put(j.x, 0.56, j.z);
        tick(1.6);
        const c = g.run.call,
          started = g.run.state === 'call' && c && c.type === 'summit';
        const checked = [];
        if (started) {
          // the roofs count in order: standing on the second one first does nothing
          put(c.points[1].x, c.points[1].roof.y + 0.56, c.points[1].z);
          tick(0.3);
          checked.push(c.i);
          for (const q of [...c.points]) {
            put(q.x, q.roof.y + 0.56, q.z);
            tick(0.3);
            checked.push(c.i);
          }
        }
        done.push({
          id: j.id,
          started,
          checked: checked.join(''),
          par: c && c.par && Math.round(c.par.gold),
          medal: (d.jobs[j.id] || {}).medal || 0,
          ghost: !!(d.courses && d.courses[j.id]),
        });
        tick(0.4);
      }
      ok(
        'every Summit Run starts from its marker, checks in on each roof in order (not out of turn), pays a medal and keeps a ghost',
        done.length === 6 &&
          done.every((r) => r.started && /^0(12345|1234)$/.test(r.checked) && r.par > 30 && r.medal >= 1 && r.ghost) &&
          g.run.state === 'roam',
        { done },
      );
    }
    // --- cab surfing: drop onto a moving roof and be carried along
    {
      const j = o.jobs.find((x) => x.hood.name === 'Midtown');
      put(j.x, 0.56, j.z);
      for (let i = 0; i < 240; i++) g.traffic.update(1 / 60, p.pos.x, p.pos.z);
      const car = g.traffic.cars.slice().sort((a, b) => Math.hypot(a.x - p.pos.x, a.z - p.pos.z) - Math.hypot(b.x - p.pos.x, b.z - p.pos.z))[0];
      let rode = 0,
        on = false;
      if (car) {
        p.reset(car.x, 3.2, car.z, 0);
        p.mode = 'air';
        p.vel.set(0, -2, 0);
        const x0 = car.x,
          z0 = car.z;
        for (let i = 0; i < 90; i++) {
          g.traffic.update(1 / 60, p.pos.x, p.pos.z);
          g.step(1 / 60, idle);
          o.update(1 / 60);
          on = on || !!p.platform;
        }
        rode = Math.hypot(car.x - x0, car.z - z0);
        ok('cab surfing carries the hero', on && p.platform && Math.hypot(p.pos.x - car.x, p.pos.z - car.z) < 1.5, {
          cars: g.traffic.cars.length,
          rode: Math.round(rode * 10) / 10,
        });
        g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: ['tap'] });
        o.update(1 / 60);
        ok('jumping off a cab works', !p.platform && p.mode === 'air');
      } else ok('cab surfing carries the hero', false, { cars: 0 });
    }
    // --- map and clock
    g.state = 'play';
    g.openMap();
    g.map.zoom = 0.2;
    g.map.draw();
    g.map._select(null, 0, 0);
    ok('city map opens and draws', g.state === 'map' && g.map.hit.length > 20, { symbols: g.map.hit.length });
    g.closeMap();
    g.state = 'draft';
    const n0 = world.env.name;
    d.clock = 0.85;
    o._clock(0, true);
    ok('the day turns', world.env.name === 'night' && world.env.uniforms.uNight.value > 0.9, { was: n0, now: world.env.name });
    const pr = o.progress();
    ok(
      'progress adds up: neighbourhoods, stations, jobs and courses, postcards (and portfolio pieces with the district looks on)',
      pr.pct > 0 && pr.pct < 1 && pr.rows.map((r) => r.key).join() === (o.mediaOn ? 'hoods,stations,jobs,cards,pages' : 'hoods,stations,jobs,cards'),
      { explored: Math.round(pr.pct * 1000) / 10 + '%', rows: pr.rows.map((r) => r.key).join() },
    );
    // --- an old save loads: what it kept of the cut collectibles (parcels, summits, good deeds, set perks) goes, and
    // the courses' records survive the pruning of ids that no longer exist (the courses join the job list last)
    {
      const old = g.save._merge({
        coins: 5,
        world: { v: 2, parcels: { a: 1 }, summits: { b: 1 }, deeds: 4, sets: { zine: 1 }, milestones: { parcels: 2, summits: 1, hoods: 1 }, jobs: {} },
      });
      const W = old.world,
        kept = Object.keys(d.jobs).filter((id) => /^(summit|sky|c)/.test(id));
      o._migrate();
      ok(
        'an old save sheds the cut collectibles and keeps the rest; course medals are kept on load',
        !['parcels', 'summits', 'deeds', 'sets'].some((k) => k in W) &&
          W.milestones.hoods === 1 &&
          !('parcels' in W.milestones) &&
          old.coins === 5 &&
          kept.length >= 6 &&
          kept.every((id) => d.jobs[id]),
        { kept },
      );
    }
    // --- the Album: a page per district, each holding the postcards of the landmarks that stand in it; every one of
    // the 76 is on exactly one page, with the district looks off (the comic's paper) and on (the page in its medium,
    // with the district's portfolio and rival)
    {
      const { LANDMARKS } = await import('/src/game/landmarks.js'),
        { MEDIA } = await import('/src/world/media.js');
      const s = g.save.data,
        had = { ...s.landmarks },
        look = s.settings.media,
        menus = g.menus;
      for (const l of LANDMARKS) s.landmarks[l.id] = 1;
      g.toHub();
      menus.album = 'districts';
      const pages = {};
      for (const media of [false, true]) {
        s.settings.media = media;
        const seen = [];
        pages[media ? 'on' : 'off'] = MEDIA.map((m, i) => {
          menus.folio = i;
          menus.showHub('cards');
          const f = document.querySelector('.folio'),
            names = [...f.querySelectorAll('.grid:not(.pf) .pc .n')].map((e) => e.textContent);
          seen.push(...names);
          return {
            id: m.district,
            cards: names.length,
            own: names.length === LANDMARKS.filter((l) => l.district === m.district).length,
            look: f.dataset.id === m.id,
            head: document.querySelector('.head h1').textContent.length > 5 && /\d+ of \d+ postcards/.test(f.querySelector('.fh').textContent),
            sets: f.querySelectorAll('.fs').length,
            rival: !!f.querySelector('.fr'),
          };
        });
        pages[media ? 'onSeen' : 'offSeen'] = seen;
      }
      s.settings.media = look;
      s.landmarks = had;
      const all = LANDMARKS.map((l) => l.name)
        .sort()
        .join('|');
      const once = (seen) => seen.length === 76 && [...seen].sort().join('|') === all;
      ok(
        'every one of the 76 landmarks is on exactly one district page, with the district looks off and on',
        LANDMARKS.length === 76 &&
          LANDMARKS.every((l) => MEDIA.some((m) => m.district === l.district)) &&
          once(pages.offSeen) &&
          once(pages.onSeen) &&
          pages.off.every((q) => q.own && q.cards > 0 && q.look && q.head && q.sets === 1 && !q.rival) &&
          pages.on.every((q) => q.own && q.look && q.head && q.sets >= 3 && q.rival),
        { off: pages.off.map((q) => q.id + ' ' + q.cards), on: pages.on.map((q) => q.id + ' ' + q.sets + ' rows') },
      );
    }
    // --- the landmarks are built as themselves (tools/build_city.py LANDMARKS): their modelled pieces placed and
    // drawn from anywhere, felt through hidden stand-ins (the Empire State's mast, the arch over Washington Square,
    // with its opening clear), One World Trade's tapered glass drawn as lofted walls, and the needles to whip round
    {
      const A = await import('/src/world/archparts.js'),
        G = A.ARCH_G,
        city = world.city,
        marks = world.meta.marks || [],
        ar = game.arch,
        lm = ar && ar._global ? ar._global[G.landmark] : [],
        p = { x: 78.8, z: 2131.2 }, // the arch's middle
        wtc = city.prisms.filter((q) => q.top && Math.abs(q.cx + 129.7) < 3 && Math.abs(q.cz - 4551.4) < 3);
      ok('the landmark pieces are placed', marks.length >= 19 && marks.every((m) => A.LANDMARK_PIECES.includes(m[0])) && lm.length / 10 === marks.length, {
        marks: marks.length,
        placed: lm.length / 10,
      });
      ok(
        'every landmark piece is modelled at both levels',
        !!ar && ar.geo[G.landmark].length === A.LANDMARK_PIECES.length && ar.geo[G.landmark].every((ids) => ids && ids[0] >= 0 && ids[1] >= 0),
        { pieces: ar && ar.geo[G.landmark].map((ids) => ids && ids.join('/')).join(' ') },
      );
      ok(
        'the landmarks are felt where they are modelled',
        city.heightAt(0.6, -0.3) > 440 && city.heightAt(-129.7, 4551.4) > 540 && city.solidAt(p.x, 18, p.z) && !city.solidAt(p.x, 5, p.z),
        { esb: city.heightAt(0.6, -0.3), wtc: city.heightAt(-129.7, 4551.4), arch: [city.solidAt(p.x, 18, p.z), city.solidAt(p.x, 5, p.z)] },
      );
      ok('One World Trade tapers as it rises', wtc.length === 1 && wtc[0].y0 === 57 && wtc[0].y1 > 416 && city.prisms.every((q) => q.id >= 0), {
        lofted: wtc.length,
      });
      const tops = game.surfaces.tops.filter((t) => t.pivot && t.top > 300);
      ok('the Empire State mast and the Chrysler needle are pivots to whip round', tops.length >= 3, {
        tops: tops.map((t) => t.kind + ' ' + Math.round(t.top)),
      });
    }
    // --- the modelled window units and awnings go where the facade shader paints them: the shader's hash, run on the
    // GPU over a grid of window ids, and its single-precision port in archparts.js make the same choices
    {
      const A = await import('/src/world/archparts.js'),
        { INK_GLSL } = await import('/src/world/sky.js');
      const hashSrc = INK_GLSL.match(/float hash\(vec2 p\)\{[^}]*\}/)[0];
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const gl = cv.getContext('webgl2', { preserveDrawingBuffer: true }),
        sh = (type, src) => {
          const s = gl.createShader(type);
          gl.shaderSource(s, src);
          gl.compileShader(s);
          return s;
        },
        prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }'));
      gl.attachShader(
        prog,
        sh(
          gl.FRAGMENT_SHADER,
          `#version 300 es
precision highp float; uniform float uS; out vec4 o; ${hashSrc}
void main(){ vec2 id = floor(gl_FragCoord.xy) + vec2(404.0, 0.0); float h = hash(id + uS); o = vec4(step(h, .13), step(fract(h * 17.9), .5), step(fract(h * 23.3), .55), 1.0); }`,
        ),
      );
      gl.linkProgram(prog);
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      let same = 0,
        all = 0;
      const px = new Uint8Array(64 * 64 * 4);
      for (const seed of [12345, 777, 40001]) {
        const sf = Math.fround(Math.fround((seed & 255) + (seed >> 8) * 256) / 65535),
          s71 = Math.fround(sf * 71);
        gl.uniform1f(gl.getUniformLocation(prog, 'uS'), s71);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, px);
        for (let y = 0; y < 64; y++)
          for (let x = 0; x < 64; x++) {
            const h = A.glslHash(x + 404 + s71, y + s71),
              i = (y * 64 + x) * 4,
              fr = (v) => v - Math.floor(v);
            all++;
            if (px[i] > 127 === h <= 0.13 && px[i + 1] > 127 === fr(h * 17.9) <= 0.5 && px[i + 2] > 127 === fr(h * 23.3) <= 0.55) same++;
          }
      }
      ok('the modelled facade parts pick the windows and shops the facade shader paints', same / all > 0.995, { same, all });
    }
    return out;
  });
  let ok = errors.length === 0;
  for (const r of rows) {
    ok = ok && r.pass;
    const { check, pass, ...info } = r;
    console.log((pass ? 'ok   ' : 'FAIL ') + check + (Object.keys(info).length ? '  ' + JSON.stringify(info) : ''));
  }
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 6));
  process.exitCode = ok ? 0 : 1;
  await browser.close();
})();
