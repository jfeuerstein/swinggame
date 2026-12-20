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

    // --- content
    ok(
      'content generated',
      o.hoods.length === 38 && o.stations.length > 100 && o.parcels.length > 150 && o.summits.length >= 40 && o.jobs.length > 60 && o.cartSpots.length > 40,
      {
        hoods: o.hoods.length,
        stations: o.stations.length,
        parcels: o.parcels.length,
        summits: o.summits.length,
        jobs: o.jobs.length,
        carts: o.cartSpots.length,
      },
    );
    const types = {};
    for (const j of o.jobs) types[j.type] = (types[j.type] || 0) + 1;
    ok(
      'all five job types are placed (no Drone Sweep), one rival per district medium that has one, the Broadway Line, the three surface courses and every sky route',
      ['delivery', 'climb', 'signals', 'rings', 'chase'].every((t) => types[t] > 5) &&
        !types.hunt &&
        types.rival === 6 &&
        types.broadway === 1 &&
        ['laundry', 'crowns', 'awnings'].every((t) => types[t] === 1) &&
        types.sky === 6 &&
        Object.keys(types).length === 11,
      { types },
    );
    ok(
      'parcels sit on a surface, on land, outside walls',
      o.parcels.every((q) => world.isLand(q.x, q.z) && Math.abs(q.y - 1.3 - city.heightAt(q.x, q.z)) < 0.01),
    );
    ok(
      'jobs start on a street',
      o.jobs.every((j) => city.heightAt(j.x, j.z) === 0 && world.isLand(j.x, j.z)),
    );
    ok('every parcel and job belongs to a neighbourhood', o.parcels.every((q) => q.hood) && o.jobs.every((j) => j.hood));
    ok(
      'nothing is placed off Manhattan island (no bridges to the other islands)',
      o.parcels.every((q) => world.isMainland(q.x, q.z)) &&
        o.jobs.every((j) => world.isMainland(j.x, j.z)) &&
        o.stations.every((q) => world.isMainland(q.x, q.z)) &&
        o.cartSpots.every((q) => world.isMainland(q.x, q.z)),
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
        new Set(o.parcels.map((q) => q.id)).size === o.parcels.length &&
          new Set(o.jobs.map((q) => q.id)).size === o.jobs.length &&
          o.parcels.every((q) => /^p-?\d+_-?\d+$/.test(q.id)),
      );
    }

    // --- discovery
    tick(0.5);
    ok('entering a neighbourhood discovers it', Object.keys(d.hoods).length >= 1, { hood: o.hood && o.hood.name });
    const q = o.parcels[0];
    put(q.x, q.y, q.z);
    tick(1.0);
    ok('a parcel can be collected', !!d.parcels[q.id]);
    const s = o.summits[0];
    put(s.x, s.y + 0.56, s.z);
    tick(1.0);
    ok('standing on a summit claims it', !!d.summits[s.id], { name: s.name, feet: Math.round(s.y * 3.281) });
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
    // --- street requests: each kind can begin and resolve
    for (const kind of ['balloon', 'hat', 'cat', 'orders']) {
      if (o.request) o._endRequest(false, true);
      const j = o.jobs[10];
      put(j.x + 30, 0.56, j.z);
      tick(0.2);
      const title = { balloon: 'Runaway balloon', hat: 'Hat in the wind', cat: 'Cat on a roof', orders: 'Lunch orders' }[kind];
      o.request = {
        kind,
        title,
        x: p.pos.x + 2,
        z: p.pos.z,
        person: o.crowd.place(p.pos.x + 2, p.pos.z),
        beacon: g.entities.spawnBeacon(p.pos.x + 2, 0, p.pos.z, 0xf5b83d, 1.6, 9),
        standT: 0,
        active: false,
        timer: 0,
        got: false,
        age: 0,
      };
      tick(1.0);
      const began = o.request && o.request.active;
      const deeds = d.deeds;
      if (began) {
        const r = o.request;
        if (kind === 'orders') {
          for (const c of r.stops) {
            put(c.x, c.y + 0.56, c.z);
            tick(0.2);
          }
        } else {
          put(r.item.pos.x, r.item.pos.y, r.item.pos.z);
          tick(0.4);
          if (kind === 'cat') {
            put(r.x, 0.56, r.z);
            tick(0.3);
          }
        }
      }
      ok('request: ' + kind, began && d.deeds === deeds + 1);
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
    ok('progress adds up', pr.pct > 0 && pr.pct < 1, { explored: Math.round(pr.pct * 1000) / 10 + '%' });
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
