// The six districts and the held look (src/world/media.js, src/player/heldpass.js): the district map covers every
// neighbourhood once, districts meet in soft bands, the hero reads at 3:1 or better in every district at four hours of
// the day, free or held, nothing flashes more than three times a second, and quiet ground stays quiet.  A held district is
// the same picture with its colour drained, and freeing it gives the colour back; the courier and Halcyon's own things
// always keep theirs.  Then what sets a district apart: its locals' wardrobe, what drifts down its streets, its sets, its
// rival and its flagship's boards; and the systems over all six: quarter milestones, what a main set earns (and no
// perks), rematches, the Broadway Line and the City tab's district pages.
//   node tools/test/media.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open('autostart&noquality');
  const rows = await page.evaluate(async () => {
    const out = [],
      ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const { MEDIA, QUIET } = await import('./src/world/media.js');
    const { CHAPTERS } = await import('./src/game/chapters.js');
    const THREE = await import('three');
    const map = world.media,
      places = world.places;
    // --- the district map
    const seen = {};
    for (const m of MEDIA) for (const h of m.hoods) seen[h] = (seen[h] || 0) + 1;
    const ids = places.hoods.map((h) => h.id);
    ok(
      'every neighbourhood belongs to exactly one district',
      ids.every((id) => seen[id] === 1) && Object.keys(seen).length === ids.length && map.unmapped.length === 0,
      { hoods: ids.length, unmapped: map.unmapped, twice: Object.keys(seen).filter((k) => seen[k] > 1) },
    );
    const want = { fidi: 'engraved', downtown: 'photocopy', chelsea: 'silkscreen', midtown: 'neon', uptown: 'picture', harlem: 'relief' };
    const centres = CHAPTERS.filter((c) => want[c.id]).map((c) => {
      const q = world.project(c.lat, c.lon);
      return [c.id, MEDIA[map.mediumAt(q.x, q.z)].id];
    });
    ok("each district's centre is in it", centres.length === 6 && centres.every(([id, m]) => want[id] === m), {
      centres: Object.fromEntries(centres),
    });
    ok('each district has its collectable sets', MEDIA.map((m) => m.sets.reduce((a, s) => a + s.n, 0)).join() === '32,36,38,44,43,47');
    // Broadway, the Battery to Inwood: weights always sum to one, change smoothly, and the districts come in order
    const BW = [
      [40.7049, -74.0137],
      [40.7074, -74.0113],
      [40.7142, -74.0063],
      [40.719, -74.002],
      [40.7253, -73.997],
      [40.7352, -73.9908],
      [40.7414, -73.9894],
      [40.7497, -73.9877],
      [40.757, -73.9858],
      [40.7681, -73.9819],
      [40.7785, -73.9818],
      [40.7937, -73.9722],
      [40.8016, -73.9668],
      [40.8155, -73.9586],
      [40.8263, -73.9503],
      [40.8406, -73.9395],
      [40.8496, -73.9336],
      [40.8657, -73.9264],
      [40.8728, -73.9123],
    ].map(([a, b]) => world.project(a, b));
    let maxStep = 0,
      maxSumErr = 0,
      prev = null,
      seq = [],
      dist = 0;
    for (let i = 0; i + 1 < BW.length; i++) {
      const a = BW[i],
        b = BW[i + 1],
        L = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = 0; s < L; s += 10) {
        const x = a.x + ((b.x - a.x) * s) / L,
          z = a.z + ((b.z - a.z) * s) / L,
          w = map.weights(x, z);
        maxSumErr = Math.max(maxSumErr, Math.abs(w.reduce((p, q) => p + q, 0) - 1));
        if (prev) maxStep = Math.max(maxStep, ...w.map((v, k) => Math.abs(v - prev[k])));
        prev = w;
        dist += 10;
        const top = w.indexOf(Math.max(...w));
        if (seq[seq.length - 1] !== top) seq.push(top);
      }
    }
    ok('along Broadway the weights sum to one and never jump (soft bands, no hard edges)', maxSumErr < 0.02 && maxStep < 0.12, {
      km: (dist / 1000).toFixed(1),
      maxStep: +maxStep.toFixed(3),
      maxSumErr: +maxSumErr.toFixed(3),
    });
    ok('along Broadway the districts come in order, the Battery to Inwood', seq.join() === '0,1,2,3,4,5', { seq: seq.map((k) => MEDIA[k].id) });
    const bytes = map.texA.image.data.length + map.texB.image.data.length;
    ok('the district map is small (two textures, built at load, nothing downloaded)', bytes < 2.5e6, {
      kb: Math.round(bytes / 1024),
      size: map.W + 'x' + map.H,
    });

    // --- in the picture
    game.save.data.settings.tutorialDone = true;
    game.startRoam();
    // every district free (a new save holds all six; the held look is checked in its own section below)
    map.setHeld([]);
    game.state = 'draft';
    const p = game.player,
      r = game.renderer,
      gl = r.getContext(),
      mp = game.pass,
      env = world.env;
    game.save.data.settings.motion = 'full';
    game.applySettings();
    const run = (secs, inp) => {
      for (let t = 0; t < secs; t += 1 / 60) {
        game.step(1 / 60, inp);
        game.open.update(1 / 60);
        game.avatar.update(1 / 60);
        game.cam.update(1 / 60);
      }
    };
    const HOLD = { hold: true, steer: 0, lift: 0, events: [] };
    const place = (lat, lon, y, heading) => {
      const q = world.project(lat, lon);
      p.reset(q.x, y, q.z, heading);
      p.heading = heading;
      p.mode = 'air';
      p.vel.set(-Math.sin(heading) * 22, 0, -Math.cos(heading) * 22);
      game.cam.snap();
    };
    const clock = (k) => {
      game.save.data.world.clock = k;
      game.open._clock(0, true);
    };
    // what keeps its colour (alpha 0) and what is city (alpha 1), as the last pass is told: a free frame goes straight to
    // the screen, so the scene is drawn once more into the pass's own target to read it
    const readMask = (mask) => {
      mp._target();
      r.setRenderTarget(mp.rt);
      r.render(game.scene, game.camera);
      r.setRenderTarget(null);
      r.readRenderTargetPixels(mp.rt, 0, 0, mp.rt.width, mp.rt.height, mask);
    };
    const frame = (still = false) => {
      if (!still) game.update(1 / 60);
      game.render(1 / 60);
      const W = gl.drawingBufferWidth,
        H = gl.drawingBufferHeight,
        px = new Uint8Array(W * H * 4),
        mask = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      readMask(mask);
      return { W, H, px, mask };
    };
    const lin = (v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    const lumAt = (f, i) => 0.2126 * lin(f.px[i * 4]) + 0.7152 * lin(f.px[i * 4 + 1]) + 0.0722 * lin(f.px[i * 4 + 2]);
    // the hero's edge against what is just outside it: median contrast ratio over the silhouette (inside the hero's own
    // screen box, so sparks and markers, which also keep their colour, do not count)
    const box = new THREE.Box3(),
      cv = new THREE.Vector3();
    const heroRect = (W, H) => {
      box.setFromObject(game.avatar.rig.model);
      let x0 = 1e9,
        y0 = 1e9,
        x1 = -1e9,
        y1 = -1e9;
      for (let i = 0; i < 8; i++) {
        cv.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(game.camera);
        const x = (cv.x * 0.5 + 0.5) * W,
          y = (cv.y * 0.5 + 0.5) * H;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      return [x0 - 4, y0 - 4, x1 + 4, y1 + 4];
    };
    const heroContrast = (f) => {
      const { W, H, mask } = f,
        [rx0, ry0, rx1, ry1] = heroRect(W, H);
      const hero = (x, y) => x >= rx0 && y >= ry0 && x <= rx1 && y <= ry1 && x >= 0 && y >= 0 && x < W && y < H && mask[(y * W + x) * 4 + 3] < 100;
      let cx = 0,
        cy = 0,
        n = 0;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
          if (hero(x, y)) {
            cx += x;
            cy += y;
            n++;
          }
      if (n < 60) return { n };
      cx /= n;
      cy /= n;
      const ratios = [];
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
          if (!hero(x, y) || (hero(x + 1, y) && hero(x - 1, y) && hero(x, y + 1) && hero(x, y - 1))) continue;
          const dx = x - cx,
            dy = y - cy,
            dl = Math.hypot(dx, dy) || 1,
            ox = Math.round(x + (dx / dl) * 2),
            oy = Math.round(y + (dy / dl) * 2);
          if (hero(ox, oy) || ox < 0 || oy < 0 || ox >= W || oy >= H) continue;
          const a = lumAt(f, y * W + x),
            b = lumAt(f, oy * W + ox);
          ratios.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
        }
      ratios.sort((a, b) => a - b);
      return { n, edge: ratios.length, median: ratios[ratios.length >> 1] || 0 };
    };
    const SPOTS = {
      fidi: [40.7075, -74.0085, 0.9],
      downtown: [40.7236, -73.9985, 0.3],
      chelsea: [40.745, -74.001, 0.5],
      midtown: [40.757, -73.986, 0.2],
      uptown: [40.78, -73.979, 0.3],
      harlem: [40.811, -73.945, 0.4],
    };
    const HOURS = { morning: 0.05, day: 0.3, golden: 0.56, night: 0.86 };
    const worst = {};
    let low = [];
    const quietFx = () => {
      game.letters.clear();
      game.entities.fx.mesh.visible = false;
      for (const k of ['rings', 'cracks', 'stars']) for (const d of game.decals[k]) d.m.visible = false;
    };
    for (const [d, [lat, lon, hd]] of Object.entries(SPOTS))
      for (const [hn, k] of Object.entries(HOURS)) {
        clock(k);
        place(lat, lon, 70, hd);
        run(0.8, HOLD);
        quietFx();
        const c = heroContrast(frame());
        worst[d] = Math.min(worst[d] ?? 99, +(c.median || 0).toFixed(2));
        if (!(c.median >= 3)) low.push(d + '@' + hn + ':' + (c.median || 0).toFixed(2) + (c.n < 60 ? '(hero not on screen)' : ''));
      }
    ok('the hero reads at 3:1 or better in every district at four hours', low.length === 0, { worstByDistrict: worst, low });
    // held ground is the same picture with the colour gone: in every district, by day and at night, its light (its
    // brightness in 8 px blocks, the band between the HUD rows) follows the free picture's, so near and far, lit and
    // shaded, road and roof read the same either way
    const coarse = (f) => {
      const B = 8,
        nx = Math.floor(f.W / B),
        y0 = Math.floor((f.H * 0.17) / B),
        y1 = Math.floor((f.H * 0.83) / B),
        out = [];
      for (let by = y0; by < y1; by++)
        for (let bx = 0; bx < nx; bx++) {
          let sum = 0;
          for (let y = 0; y < B; y += 2) for (let x = 0; x < B; x += 2) sum += lumAt(f, (by * B + y) * f.W + bx * B + x);
          out.push(sum / 16);
        }
      return out;
    };
    const corr = (a, b) => {
      const n = a.length,
        ma = a.reduce((s, v) => s + v, 0) / n,
        mb = b.reduce((s, v) => s + v, 0) / n;
      let ab = 0,
        aa = 0,
        bb = 0;
      for (let i = 0; i < n; i++) {
        ab += (a[i] - ma) * (b[i] - mb);
        aa += (a[i] - ma) ** 2;
        bb += (b[i] - mb) ** 2;
      }
      return ab / Math.sqrt(aa * bb + 1e-12);
    };
    const kept = {};
    for (const [d, [lat, lon, hd]] of Object.entries(SPOTS))
      for (const hn of ['day', 'night']) {
        clock(HOURS[hn]);
        place(lat, lon, 70, hd);
        run(0.8, HOLD);
        quietFx();
        const free = coarse(frame());
        map.setHeld(Object.keys(SPOTS));
        const held = coarse(frame(true)); // (nothing stepped in between: the same view, held)
        map.setHeld([]);
        kept[d + '@' + hn] = +corr(free, held).toFixed(2);
      }
    const weak = Object.entries(kept).filter(([, v]) => !(v >= 0.9));
    ok("held ground keeps the city's light: by day and at night its picture follows the free one's (0.9 or better)", weak.length === 0, { kept, weak });
    // the courier's line goes pale after dark, held ground or free (src/player/avatar.js inkOutline)
    map.setHeld(Object.keys(SPOTS));
    const heldNight = {},
      heldInks = new Set();
    for (const [d, [lat, lon, hd]] of Object.entries(SPOTS)) {
      clock(HOURS.night);
      place(lat, lon, 70, hd);
      run(0.8, HOLD);
      quietFx();
      heldNight[d] = +(heroContrast(frame()).median || 0).toFixed(2);
      heldInks.add(game.avatar.rig.outline.uniforms.uColor.value.getHexString());
    }
    const freeInk = (() => {
      map.setHeld([]);
      clock(HOURS.night);
      run(0.1, HOLD);
      return game.avatar.rig.outline.uniforms.uColor.value.getHexString();
    })();
    ok(
      'at night the hero reads at 3:1 in every held district, under the same pale outline as on free ground',
      Object.values(heldNight).every((v) => v >= 3) && heldInks.size === 1 && heldInks.has(freeInk),
      { heldNight, heldInk: [...heldInks], freeInk },
    );
    // the mask: the hero and the markers keep their colour, the city is what can be drained
    clock(0.3);
    place(...SPOTS.midtown.slice(0, 2), 60, 0.2);
    run(1.0, HOLD);
    const f = frame();
    let heroPx = 0,
      cityPx = 0;
    for (let i = 0; i < f.mask.length / 4; i++) {
      if (f.mask[i * 4 + 3] < 100) heroPx++;
      else if (f.mask[i * 4 + 3] > 250) cityPx++;
    }
    ok('the hero is marked to keep their colour; the city is not', heroPx > 200 && cityPx > (f.mask.length / 4) * 0.8, {
      heroPx,
      cityShare: +(cityPx / (f.mask.length / 4)).toFixed(3),
    });
    // no large-area flashing: the mean brightness of each sixteenth of the screen, frame by frame, for one second
    const flashes = (setup) => {
      setup();
      run(0.6, HOLD);
      game.state = 'draft';
      const G = 4,
        series = [];
      for (let k = 0; k < 60; k++) {
        env.update(1 / 60, game.camera);
        const fr = frame(),
          cells = new Array(G * G).fill(0),
          cnt = new Array(G * G).fill(0);
        for (let y = 0; y < fr.H; y += 3)
          for (let x = 0; x < fr.W; x += 3) {
            const c = Math.min(G - 1, Math.floor((x / fr.W) * G)) + G * Math.min(G - 1, Math.floor((y / fr.H) * G));
            cells[c] += lumAt(fr, y * fr.W + x);
            cnt[c]++;
          }
        series.push(cells.map((v, i) => v / cnt[i]));
      }
      let most = 0;
      for (let c = 0; c < G * G; c++) {
        let n = 0,
          last = 0;
        for (let k = 1; k < series.length; k++) {
          const dlt = series[k][c] - series[k - 1][c];
          if (Math.abs(dlt) > 0.1) {
            if (last && Math.sign(dlt) !== last) n++;
            last = Math.sign(dlt);
          }
        }
        most = Math.max(most, n);
      }
      return most;
    };
    const fNight = flashes(() => {
      clock(0.86);
      place(...SPOTS.midtown.slice(0, 2), 60, 0.2);
    });
    const fDay = flashes(() => {
      clock(0.3);
      place(...SPOTS.downtown.slice(0, 2), 60, 0.3);
    });
    ok('no part of the screen flashes more than three times a second (Midtown at night, Downtown by day)', fNight <= 3 && fDay <= 3, {
      midtown: fNight,
      downtown: fDay,
    });
    // the district leans the hour's palette
    const inkAt = (lat, lon) => {
      const q = world.project(lat, lon);
      p.pos.set(q.x, 60, q.z);
      game.render(1 / 60);
      return env.uniforms.uLit.value.getHexString() + env.uniforms.uDeep.value.getHexString();
    };
    clock(0.3);
    env.set('day');
    const a = inkAt(...SPOTS.fidi.slice(0, 2)),
      bb = inkAt(...SPOTS.chelsea.slice(0, 2));
    ok("each district leans the hour's inks its own way", a !== bb, { fidi: a, chelsea: bb });
    // quiet ground
    const o = game.open,
      nearQuiet = (list) =>
        list.filter((q) =>
          QUIET.some((z) => {
            const c = world.project(z.lat, z.lon);
            return Math.hypot(q.x - c.x, q.z - c.z) < z.r + 10;
          }),
        );
    const placed = [...nearQuiet(o.jobs), ...nearQuiet(o.summits), ...nearQuiet(o.pages)];
    const mem = world.project(40.7115, -74.0134),
      qw = map.quietW[Math.floor((mem.z - map.z0) / 30) * map.W + Math.floor((mem.x - map.x0) / 30)];
    ok('quiet ground (memorials, burial grounds): nothing to find, take or race is placed there', placed.length === 0 && qw > 0.9, {
      placed: placed.length,
      memorialQuiet: +qw.toFixed(2),
    });
    const L = game.letters;
    L.on = L.all = true;
    L.cd = 0;
    L.wordCd = {};
    const before = L.live.length;
    L.sfx('release', {
      x: mem.x,
      y: 20,
      z: mem.z,
      clone() {
        return this;
      },
    });
    ok('no sound words are lettered over quiet ground', L.live.length === before);

    // ---------------------------------------------------------------- held districts (the campaign)
    // world.media.setHeld / liberate / isHeld: a held district is drained (cool, light, about a fifth of its own colour);
    // the hero and the markers keep theirs; a liberation wave frees it in about three seconds; held and free ground follow
    // the district map, and nothing off the six districts is ever held
    {
      const { DISTRICTS, MEDIUM_BY_HOOD, heldFromQuery } = await import('./src/world/media.js');
      // the district map, sampled every 97 m over the whole island and the water round it (points within 25 m of an
      // outline are left out: that is where the soft border is)
      const rings = places.hoods.flatMap((h) => h.p.map((r) => ({ r, h })));
      const inRing = (x, z, r) => {
        let c = false;
        for (let i = 0, j = r.length / 2 - 1; i < r.length / 2; j = i++) {
          const xi = r[i * 2],
            zi = r[i * 2 + 1],
            xj = r[j * 2],
            zj = r[j * 2 + 1];
          if (zi > z !== zj > z && x < xi + ((z - zi) / (zj - zi)) * (xj - xi)) c = !c;
        }
        return c;
      };
      const nearEdge = (x, z, r, d) => {
        for (let i = 0, j = r.length / 2 - 1; i < r.length / 2; j = i++) {
          const ax = r[j * 2],
            az = r[j * 2 + 1],
            bx = r[i * 2] - ax,
            bz = r[i * 2 + 1] - az,
            t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
          if (Math.hypot(x - ax - bx * t, z - az - bz * t) < d) return true;
        }
        return false;
      };
      const pts = [];
      for (let x = map.hx0 + 40; x < map.hx0 + map.HW * 15; x += 97)
        for (let z = map.hz0 + 40; z < map.hz0 + map.HH * 15; z += 97) {
          if (rings.some(({ r }) => nearEdge(x, z, r, 25))) continue;
          const hood = places.hoods.find((h) => h.p.reduce((a, r) => (inRing(x, z, r) ? !a : a), false));
          pts.push({ x, z, d: hood ? DISTRICTS[MEDIUM_BY_HOOD[hood.id]] : null });
        }
      const agree = (set) => pts.filter((q) => map.isHeld(q.x, q.z) !== (!!q.d && set.includes(q.d)) || map.districtAt(q.x, q.z) !== q.d);
      map.setHeld(['midtown', 'fidi']);
      const bad2 = agree(['midtown', 'fidi']);
      map.setHeld(DISTRICTS);
      const badAll = agree(DISTRICTS),
        water = pts.filter((q) => !q.d),
        land = pts.filter((q) => q.d);
      map.setHeld([]);
      const badNone = pts.filter((q) => map.isHeld(q.x, q.z));
      const hudson = world.project(40.75, -74.018),
        eastR = world.project(40.73, -73.966);
      map.setHeld(DISTRICTS);
      const waterHeld = map.isHeld(hudson.x, hudson.z) || map.isHeld(eastR.x, eastR.z);
      // the 15 m held map and the 30 m district map name the same district on land
      const mediaAgree = land.filter((q) => MEDIA[map.mediumAt(q.x, q.z)].district !== q.d).length;
      map.setHeld([]);
      ok(
        'isHeld agrees with the district map (held districts only, never the rivers or the other shores); setHeld replaces the set',
        land.length > 1500 && water.length > 1000 && !bad2.length && !badAll.length && !badNone.length && !waterHeld && mediaAgree <= land.length * 0.01,
        { land: land.length, water: water.length, wrong: bad2.length + badAll.length + badNone.length, waterHeld, mediaMapDisagrees: mediaAgree },
      );
      const q1 = heldFromQuery('?held=all'),
        q2 = heldFromQuery('?autostart&held=midtown,fidi'),
        q3 = heldFromQuery('?held=none'),
        q4 = heldFromQuery('?autostart');
      ok(
        '?held=all, ?held=midtown,fidi, ?held=none and no parameter',
        q1.join() === DISTRICTS.join() && q2.join() === 'midtown,fidi' && !q3.length && !q4.length,
        {
          q1,
          q2,
        },
      );

      // in the picture: the same Midtown view freed and held
      const grab = () => {
        game.render(1 / 60);
        const W = gl.drawingBufferWidth,
          H = gl.drawingBufferHeight,
          px = new Uint8Array(W * H * 4),
          mask = new Uint8Array(W * H * 4);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
        readMask(mask);
        return { W, H, px, mask };
      };
      const stats = (f) => {
        const [rx0, ry0, rx1, ry1] = heroRect(f.W, f.H),
          mask = f.mask;
        let cs = 0,
          cl = 0,
          cr = 0,
          cb = 0,
          cn = 0,
          hs = 0,
          hn = 0;
        for (let y = 0; y < f.H; y++)
          for (let x = 0; x < f.W; x++) {
            const i = y * f.W + x,
              a = mask[i * 4 + 3],
              R = f.px[i * 4],
              G = f.px[i * 4 + 1],
              B = f.px[i * 4 + 2],
              s = (Math.max(R, G, B) - Math.min(R, G, B)) / 255; // chroma: how much colour, whatever the brightness
            // the city: the lower two thirds of the frame
            if (a > 250 && y < f.H * 0.66) {
              cs += s;
              cl += lumAt(f, i);
              cr += R;
              cb += B;
              cn++;
            } else if (a < 100 && x >= rx0 && x <= rx1 && y >= ry0 && y <= ry1) {
              hs += s;
              hn++;
            }
          }
        return { city: cs / cn, lum: cl / cn, cool: cb / cn - cr / cn, hero: hs / (hn || 1), heroPx: hn };
      };
      const diff = (a, b) => {
        let d = 0;
        for (let i = 0; i < a.px.length; i += 4) d += Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2]);
        return d / (a.px.length * 0.75);
      };
      clock(0.3);
      env.set('day');
      place(...SPOTS.midtown.slice(0, 2), 62, 0.2);
      run(1.0, HOLD);
      quietFx();
      game.update(1 / 60);
      game.state = 'draft';
      // (the first held frame compiles the last pass if nothing has yet)
      map.setHeld(['midtown']);
      grab();
      map.setHeld([]);
      grab();
      const progs = r.info.programs.length;
      game.render(1 / 60);
      const callsFree = mp.sceneInfo.calls;
      // frames drawn only to move the wave on (20 a second of wave time each)
      const tickFrames = (n) => {
        for (let k = 0; k < n; k++) game.render(1 / 20);
      };
      // the hour's palette leans toward a free district over a second or two (src/world/sky.js lean): let it arrive
      const settle = () => env.lean(map.liveWeights(game.camera.position.x, game.camera.position.z, []), 1);
      settle();
      const f0 = grab();
      map.setHeld(['midtown']);
      const f1 = grab();
      map.setHeld([]);
      settle();
      const f2 = grab(),
        a = stats(f0),
        b = stats(f1),
        look = {
          sat: +a.city.toFixed(3),
          heldSat: +b.city.toFixed(3),
          heldCool: +b.cool.toFixed(1),
          lum: +a.lum.toFixed(3),
          heldLum: +b.lum.toFixed(3),
          hero: +a.hero.toFixed(3),
          heldHero: +b.hero.toFixed(3),
          heroPx: b.heroPx,
          freedAgain: +diff(f0, f2).toFixed(2),
        };
      ok(
        'a held Midtown is drained and cool (at most 60% of its colour, never darker), the hero keeps theirs, and freeing it gives back the same picture',
        look.heldSat <= look.sat * 0.6 &&
          look.heldCool > 2 &&
          look.heldLum >= look.lum * 0.97 &&
          look.heroPx > 150 &&
          Math.abs(look.heldHero - look.hero) <= look.hero * 0.05 &&
          look.freedAgain < 0.5,
        look,
      );
      map.setHeld(['midtown']);
      grab();
      const callsHeld = mp.sceneInfo.calls;
      // the liberation wave, from the hero: the ground under the hero frees first, the far side of the district last
      const hp = p.pos.clone(),
        un = world.project(40.7489, -73.968);
      let freed = null;
      const wave = map.liberate('midtown', hp.x, hp.z).then((v) => (freed = v));
      const sat = () => stats(grab()).city;
      tickFrames(17);
      const mid = {
        at: map.liberating,
        hero: map.isHeld(hp.x, hp.z),
        far: map.isHeld(un.x, un.z),
        radius: Math.round(map.waveRadius()),
        sat: +sat().toFixed(3),
      };
      tickFrames(50);
      await wave;
      settle();
      const after = { at: map.liberating, held: map.held, far: map.isHeld(un.x, un.z), on: map.heldUniforms.uHeldOn.value, freed, sat: +sat().toFixed(3) };
      ok(
        'liberate: colour floods out from the point over about three seconds, then the district is free (and setHeld still works after it)',
        mid.at === 'midtown' &&
          !mid.hero &&
          mid.far &&
          mid.radius > 50 &&
          mid.radius < 2000 &&
          after.at === null &&
          !after.held.length &&
          !after.far &&
          after.on === 0 &&
          freed === true &&
          mid.sat > look.heldSat * 1.5 &&
          Math.abs(after.sat - look.sat) <= look.sat * 0.02,
        { mid, after: { ...after, freeSat: look.sat } },
      );
      // a delivery's blot: a splash frees the ground round it for good, and only that; a drain is the wave backwards
      // and leaves its own blot; stains hold bits of a free district
      {
        const run = (s) => {
            for (let i = 0; i < s * 60; i++) map.tick(1 / 60);
          },
          far = { x: hp.x + 420, z: hp.z };
        map.setHeld(['midtown']);
        const q = map.splash(hp.x, hp.z, 200),
          early = map.isHeld(hp.x + 150, hp.z);
        run(1.3);
        const blot = {
          near: map.isHeld(hp.x, hp.z),
          side: map.isHeld(hp.x + 150, hp.z),
          far: map.isHeld(far.x, far.z),
          inked: map.inked('midtown'),
          wave: !!map.wave,
        };
        ok(
          'splash: a delivery prints the blocks round it back in colour, and the rest of the district stays held',
          !!q && early && !blot.near && !blot.side && blot.far && blot.inked > 0.005 && blot.inked < 0.1 && !blot.wave && map.held.join() === 'midtown',
          { q, early, ...blot },
        );
        // the held texture says the same as isHeld (the splash only repaints its own cells)
        const patched = map.heldTex.image.data.slice();
        map.setHeld(['midtown'], { paint: [q] });
        let off = 0;
        for (let i = 0; i < patched.length; i++) off = Math.max(off, Math.abs(patched[i] - map.heldTex.image.data[i]));
        ok('...and the map it leaves is the one a reload builds', off <= 2, { off });
        map.setHeld([]);
        const none = map.splash(hp.x, hp.z, 200);
        map.drain('midtown', hp.x, hp.z, 150);
        run(0.2);
        const start = { near: map.isHeld(hp.x, hp.z), far: map.isHeld(far.x, far.z) };
        run(5);
        const end = { near: map.isHeld(hp.x, hp.z), far: map.isHeld(far.x, far.z), held: map.held.join() };
        ok(
          'drain: the colour runs in toward the courier and leaves a blot there; free ground takes no splash',
          !none && !start.near && !start.far && !end.near && end.far && end.held === 'midtown',
          { none, start, end },
        );
        map.setHeld([], { stain: [[Math.round(far.x), Math.round(far.z), 160]] });
        ok('stain: a patch of a free district goes grey and the rest does not', map.isHeld(far.x, far.z) && !map.isHeld(hp.x, hp.z) && map.heldActive, {
          free: map.inked('midtown'),
        });
        // a delivery near it washes it out, from the delivery's door outward, and leaves nothing behind
        const red = () => map._hdata.reduce((a, v, i) => a + (i % 2 ? 0 : v), 0);
        const before = red(),
          gone = map.wash(far.x + 150, far.z);
        run(0.04);
        const yet = map.isHeld(far.x, far.z);
        run(2);
        ok(
          'wash: a stain goes from the delivery outward and is gone from the map',
          gone && yet && !map.isHeld(far.x, far.z) && before > 0 && red() === 0 && !map.heldActive && !map.wave,
          {
            before,
            after: red(),
            yet,
          },
        );
        ok('...with none left there is nothing to wash', map.wash(far.x, far.z) === null);
      }
      map.setHeld(['midtown']);
      const again = map.isHeld(hp.x, hp.z);
      // setHeld drops a wave mid-flight; with reduced motion the wave is a quick fade
      let cut = null;
      map.liberate('midtown', hp.x, hp.z).then((v) => (cut = v));
      tickFrames(8);
      map.setHeld(['fidi']);
      await null;
      const dropped = { cut, at: map.liberating, held: map.held.join() };
      game.save.data.settings.motion = 'reduced';
      game.applySettings();
      map.setHeld(['midtown']);
      let fast = null;
      map.liberate('midtown', un.x, un.z).then((v) => (fast = v));
      const fade = map.heldUniforms.uHeldWave.value.z < 0;
      tickFrames(14);
      await null;
      game.save.data.settings.motion = 'full';
      game.applySettings();
      ok(
        'setHeld cuts a wave short; with reduced motion the wave is a quick fade (done in under a second)',
        again && cut === false && dropped.at === null && dropped.held === 'fidi' && fade && fast === true && !map.held.length,
        { again, dropped, fade, fast },
      );
      map.setHeld([]);
      grab();
      ok('held districts and the wave add no draw calls and compile no new shaders', callsHeld === callsFree && r.info.programs.length === progs, {
        calls: callsFree,
        held: callsHeld,
        programs: r.info.programs.length - progs,
      });
    }

    // ---------------------------------------------------------------- what sets each district apart
    const { PAGES, placePages } = await import('./src/game/portfolio.js');
    const { RIVALS } = await import('./src/game/rival.js');
    const { NOTICES, Boards } = await import('./src/game/boards.js');
    const { applyInk } = await import('./src/game/inks.js');
    const { SHOP_SIGNS, SIGN_COLS, SIGN_ROWS } = await import('./src/world/signs.js');
    const { WARDROBE } = await import('./src/world/crowd.js');
    const DT = world.project(40.7308, -73.9973),
      MT = world.project(40.758, -73.9855),
      FD = world.project(40.7069, -74.011),
      CH = world.project(...SPOTS.chelsea.slice(0, 2));
    const UP = world.project(...SPOTS.uptown.slice(0, 2)),
      HL = world.project(...SPOTS.harlem.slice(0, 2));
    const V = (q) => new THREE.Vector3(q.x, 20, q.z);
    // sound words are lettered one way everywhere, by day and by night
    const sfxKey = (q) => {
      L.cache.clear();
      L.cd = 0;
      L.wordCd = {};
      L.sfx('slam', V(q));
      return [...L.cache.keys()].join();
    };
    const keys = {};
    for (const [hn, k] of [
      ['day', 0.3],
      ['night', 0.86],
    ]) {
      clock(k);
      env.set(hn);
      game.render(1 / 60);
      for (const [d, q] of Object.entries({ downtown: DT, fidi: FD, midtown: MT, chelsea: CH, uptown: UP, harlem: HL })) keys[d + '@' + hn] = sfxKey(q);
    }
    clock(0.3);
    env.set('day');
    game.render(1 / 60);
    ok('sound words are lettered in one hand in all six districts, by day and by night', !!keys['fidi@day'] && new Set(Object.values(keys)).size === 1, {
      key: keys['fidi@day'],
    });
    // the locals dress the part: three in four wear the district's wardrobe at home; next to nobody does in the next
    // district up
    const cr = o.crowd,
      share = (q, mi) => {
        const before = cr.people.length,
          mine = new Set(WARDROBE[mi].s);
        for (let i = 0; i < 160; i++) cr._spawn(q.x, q.z, 10, 60);
        const got = cr.people.splice(before);
        return +(got.filter((c) => mine.has(c.pal[0])).length / Math.max(1, got.length)).toFixed(2);
      };
    const mIx = (id) => MEDIA.findIndex((m) => m.id === id),
      dress = {};
    const homes = [
      ['engraved', FD],
      ['photocopy', DT],
      ['silkscreen', CH],
      ['neon', MT],
      ['picture', UP],
      ['relief', HL],
    ];
    homes.forEach(([id, q], k) => {
      dress[id] = { home: share(q, mIx(id)), away: share(homes[(k + 1) % homes.length][1], mIx(id)) };
    });
    ok(
      "each district's locals mostly wear its wardrobe (Downtown black and plaid, FiDi suits, Midtown navy, red and gold, Chelsea black and a loud colour, Uptown camel and tweed, Harlem the district's own colours)",
      Object.values(dress).every((d) => d.home > 0.6 && d.away < 0.15),
      dress,
    );
    // ticker tape: only over the Financial District's streets, and never with reduced motion
    const tk = game.life.ticker,
      tape = (q, n) => {
        for (let i = 0; i < n; i++) tk.update(1 / 30, new THREE.Vector3(q.x, 20, q.z), true, { x: q.x, z: q.z + 8 });
        return tk.mesh.count;
      };
    const tapeFD = tape(FD, 120),
      tapeMT = tape(MT, 240);
    tk.still = true;
    const tapeStill = tape(FD, 240);
    tk.still = false;
    tape(MT, 240);
    ok(
      "ticker tape drifts down the Financial District's canyons, and only there; reduced motion keeps the air clear",
      tapeFD > 100 && tapeMT === 0 && tapeStill === 0,
      { fidi: tapeFD, midtown: tapeMT, reduced: tapeStill },
    );
    // and leaves come down uptown, from the park's trees and the side streets' planes
    const lv = game.life.leaves,
      fall = (q, n) => {
        for (let i = 0; i < n; i++) lv.update(1 / 30, new THREE.Vector3(q.x, 20, q.z), true, { x: q.x, z: q.z + 8 });
        return lv.mesh.count;
      };
    const leafUP = fall(UP, 120),
      leafMT = fall(MT, 240);
    lv.still = true;
    const leafStill = fall(UP, 240);
    lv.still = false;
    fall(MT, 240);
    ok('leaves drift down uptown, and only there; reduced motion keeps the air clear', leafUP > 60 && leafMT === 0 && leafStill === 0, {
      uptown: leafUP,
      midtown: leafMT,
      reduced: leafStill,
    });
    // the portfolio: each district's two sets, in its own neighbourhoods, the same for everyone
    const SETS = {
      zine: [24, 'photocopy', 'roof'],
      flyers: [12, 'photocopy', 'wall'],
      bonds: [20, 'engraved', 'roof'],
      rubbings: [12, 'engraved', 'wall'],
      letters: [20, 'neon', 'roof'],
      cards: [12, 'neon', 'wall'],
      proofs: [20, 'silkscreen', 'roof'],
      invites: [10, 'silkscreen', 'wall'],
      leaves: [20, 'picture', 'park'],
      birds: [15, 'picture', 'roof'],
      blocks: [20, 'relief', 'roof'],
      labels: [12, 'relief', 'wall'],
      birdplates: [15, 'relief', 'roof'],
    };
    const sitsRight = (q, where) => (where === 'roof' ? q.y > 7 : where === 'park' ? q.y > 4 && q.y < 7.5 && world.ground.parkAt(q.x, q.z) : q.y < 3);
    const bySet = Object.fromEntries(Object.keys(SETS).map((k) => [k, o.pages.filter((q) => q.set === k)]));
    const again = placePages(o, (x, z) => world.isMainland(x, z) && !map.isQuiet(x, z, 15))
      .map((q) => q.id)
      .join();
    const setBad = Object.entries(SETS)
      .filter(
        ([k, [n, mid, where]]) =>
          bySet[k].length !== n ||
          PAGES[k].titles.length !== n ||
          PAGES[k].medium !== mid ||
          !bySet[k].every((q) => MEDIA[map.mediumAt(q.x, q.z)].id === mid && sitsRight(q, where)),
      )
      .map(([k]) => k);
    const spelled =
      bySet.letters
        .map((q) => q.ch)
        .sort()
        .join('') === [...PAGES.letters.phrase.replace(/ /g, '')].sort().join('');
    const onWall = bySet.rubbings.every((q) => q.hood.id === 'MN0101'),
      inPark = bySet.leaves.every((q) => q.hood.id === 'MN6491'),
      heights = bySet.birdplates.every((q) => ['MN1201', 'MN1202', 'MN1203'].includes(q.hood.id));
    ok(
      "each district's portfolio is in its own neighbourhoods, the same for everyone: zines and flyers Downtown, bonds and Broadway's parade plaques in FiDi, a sign's letters and show cards in Midtown, prints and openings in Chelsea, pressed leaves in the park and birds on Uptown's roofs, carved blocks and 78s in Harlem and a folio of birds in the Heights",
      setBad.length === 0 && spelled && onWall && inPark && heights && again === o.pages.map((q) => q.id).join() && o.pages.length === 212,
      {
        counts: Object.fromEntries(Object.entries(bySet).map(([k, v]) => [k, v.length])),
        bad: setBad,
        spelled,
        onWall,
        inPark,
        heights,
        same: again === o.pages.map((q) => q.id).join(),
        hoods: [...new Set(o.pages.map((q) => q.hood.name))].length,
      },
    );
    const zines = bySet.zine;
    const wd0 = game.save.data.world;
    wd0.pages = {};
    const row = () => o.progress().rows.find((r) => r.key === 'pages');
    o.onPickup({ type: 'zine', page: zines[0] });
    const one = row().have;
    for (const q of zines.slice(1)) if (q !== zines[5]) wd0.pages[q.id] = 1;
    const viewBefore = o.portfolio().views.has('downtown');
    o.onPickup({ type: 'zine', page: zines[5] });
    const views = o.portfolio().views;
    game.save.data.views = { downtown: 'night' };
    const st0 = game.state;
    game.state = 'hub';
    game.previewChapter(CHAPTERS.findIndex((c) => c.id === 'downtown'));
    const seenAt = env.preset.name || env.name;
    const night = env.uniforms.uNight.value;
    game.save.data.views = {};
    game._previewed = -1;
    game.previewChapter(CHAPTERS.findIndex((c) => c.id === 'downtown'));
    const home = env.uniforms.uNight.value;
    game.state = st0;
    ok(
      'finding a piece counts it; a whole main set lets you see that district behind the menus at any hour',
      one === 1 && !viewBefore && views.has('downtown') && night > 0.9 && home < 0.5,
      {
        one,
        seenAt,
        night,
        home,
      },
    );
    wd0.pages = {};
    // the rivals: PASTE in Greenwich Village, BURIN on Wall Street, HEADLINER off Times Square, PROOF in west Chelsea,
    // FIELD NOTES on the Upper West Side, SUGAR on Sugar Hill; lose, and nothing is won; win, and their ink is yours
    // (but not put on)
    const sd = game.save.data,
      races = {};
    for (const mid of ['photocopy', 'engraved', 'neon', 'silkscreen', 'picture', 'relief']) {
      const site = o.jobs.find((j) => j.id === 'r' + mid);
      if (!site) {
        races[mid] = { missing: true };
        continue;
      }
      const start = () => {
        o.jobLock = null;
        o._startJob(site);
        return game.run.call;
      };
      const c1 = start(),
        shape = {
          type: c1 && c1.type,
          rings: c1 && c1.total,
          len: c1 && Math.round(c1.len),
          fig: !!(c1 && c1.fig && c1.fig.group.parent),
          trail: !!(c1 && c1.fig && (c1.fig.trail || !RIVALS[mid].trail)),
        };
      c1.gated = true;
      c1.wait = 0;
      c1.rs = c1.len - 0.05;
      c1.update(game.run, 0.1);
      const lost = !game.run.call && !sd.plates[mid] && sd.rivals[mid].runs === 1 && !c1.fig;
      const c2 = start();
      c2.i = c2.total;
      c2.update(game.run, 1 / 60);
      const won = !game.run.call && sd.plates[mid] === 1 && sd.rivals[mid].wins === 1 && sd.world.jobs[site.id].medal === 3 && sd.plate === '';
      races[mid] = { where: site.where, home: site.hood.id === RIVALS[mid].hood && MEDIA[site.medium].id === mid, ...shape, lost, won };
    }
    const rings = new Set(Object.keys(RIVALS).map((id) => MEDIA.find((m) => m.id === id).line)); // a rival's colour is their district's ink
    ok(
      'six rivals race you through rings in their own districts (PASTE, BURIN, HEADLINER, PROOF, FIELD NOTES, SUGAR), each marked in their own colour; beat them for their ink',
      Object.keys(races).length === 6 &&
        Object.values(races).every((r) => r.home && r.type === 'rival' && r.rings >= 10 && r.len > 500 && r.fig && r.trail && r.lost && r.won) &&
        rings.size === 6,
      races,
    );
    // an ink: the line round the courier takes the rival's colour, only when picked
    const outline = () => game.avatar.rig.outline.uniforms.uColor.value.getHexString(),
      plain = outline();
    sd.plate = 'photocopy';
    applyInk(game);
    const worn = outline();
    sd.plate = '';
    applyInk(game);
    ok(
      "with a rival's ink picked the courier is outlined in it; with none, back in plain ink",
      worn === new THREE.Color(MEDIA.find((m) => m.id === 'photocopy').line).getHexString() && outline() === plain && plain !== worn,
      {
        plain,
        worn,
      },
    );
    // the flagships' boards: a layer for each shield drone up, put on as the shields come up and knocked off as the drones
    // fall, each district's saying its own thing
    const worn6 = {};
    for (const [ci, district, lat, lon] of [
      [2, 'downtown', 40.725, -73.996],
      [3, 'fidi', 40.7074, -74.0113],
      [0, 'midtown', 40.758, -73.9855],
      [1, 'chelsea', 40.7465, -74.0014],
      [4, 'uptown', 40.7812, -73.9665],
      [5, 'harlem', 40.81, -73.95],
    ]) {
      const bq = world.project(lat, lon),
        boss = game.entities.spawnBoss(CHAPTERS[ci].boss, bq.x, 70, bq.z, 2),
        boards = new Boards(boss, district);
      const at0 = boards.up;
      boards.update(0.5);
      const up0 = boards.up,
        shields = boss.shields.length,
        hung = boss.holder.children.length;
      boss.shields.slice(0, 2).forEach((s) => {
        s.dead = true;
      });
      boards.update(0.05);
      const up1 = boards.up,
        live = boss.shields.filter((s) => !s.dead).length,
        falling = boards.flying.length;
      for (let i = 0; i < 100; i++) boards.update(1 / 60);
      const gone = boards.flying.length === 0 && boards.layers.every((l) => l.on || l.meshes.every((m) => !m.visible));
      boards.dispose();
      const clean = boss.holder.children.length < hung;
      for (const e of [...game.entities.enemies]) game.entities.removeEnemy(e);
      worn6[district] = {
        boss: CHAPTERS[ci].boss,
        ok: CHAPTERS[ci].id === district && at0 === 0 && up0 === shields && up1 === live && falling === 2 && gone && clean,
        start: at0,
        up: up0,
        afterTwo: up1,
      };
    }
    const lines6 = Object.values(NOTICES).flat();
    ok(
      'each flagship is hung with boards of its own, a layer for each shield drone up, put on in front of you and knocked off as drones fall',
      Object.keys(worn6).length === 6 && Object.values(worn6).every((d) => d.ok) && new Set(lines6).size === lines6.length,
      worn6,
    );
    // Chinatown's shop signs: Traditional Chinese with English, only on its own ground
    const ct = world.project(40.7155, -73.9985);
    ok(
      "Chinatown's shop signs are lettered in Traditional Chinese and English, and only there",
      map.signsAt(ct.x, ct.z) &&
        !map.signsAt(MT.x, MT.z) &&
        !map.signsAt(DT.x, DT.z) &&
        SHOP_SIGNS.length <= SIGN_COLS * SIGN_ROWS &&
        SHOP_SIGNS.every(([zh, en]) => /^[\u4e00-\u9fff]+$/.test(zh) && en.length > 1),
      { signs: SHOP_SIGNS.length, cjkFace: env.uniforms.uSigns.value.userData.cjk },
    );
    // ---- systems: the quarter milestones, what the main sets earn, rematches, the Broadway Line, the City tab's district pages
    const { mainSet } = await import('./src/game/portfolio.js');
    const { LANDMARKS } = await import('./src/game/landmarks.js');
    const { rematchPace, REMATCH_TIERS } = await import('./src/game/rival.js');
    const { broadwayGates, BROADWAY_SPEED } = await import('./src/game/broadway.js');
    const W0 = game.save.data.world;
    // every quarter of a set pays once; a side set done unlocks no view, the main set does, and neither changes a stat
    W0.pages = {};
    W0.setMs = {};
    W0.coverKeep = {};
    game.applyLoadout();
    game.run.rebuild();
    const flyers = bySet.flyers,
      steps = [];
    const stats0 = JSON.stringify(game.player.stats);
    for (const q of flyers) {
      o.onPickup({ type: 'flyer', page: q });
      steps.push(W0.setMs.flyers || 0);
    }
    const sideView = o.portfolio().views.has('downtown'),
      sideDone = o.portfolio().sets.find((q) => q.id === 'flyers').have === flyers.length;
    for (const q of bySet.zine) o.onPickup({ type: 'zine', page: q });
    const mainView = o.portfolio().views.has('downtown'),
      sameStats = JSON.stringify(game.player.stats) === stats0;
    ok(
      'every quarter of a set pays a milestone once; a side set done unlocks nothing more, the main set unlocks the view; no stat changes',
      steps.join('') === '001112223334' && sideDone && !sideView && mainView && sameStats,
      { steps: steps.join(''), sideView, mainView, sameStats },
    );
    // sets earn views and the City tab's pages, not perks: a save with every main set and every postcard builds the
    // same stats as a bare one
    const bare = game.save.build({}),
      had = { ...sd.landmarks };
    for (const m of MEDIA) for (const q of bySet[mainSet(m)]) W0.pages[q.id] = 1;
    for (const l of LANDMARKS) sd.landmarks[l.id] = 1;
    const built = game.save.build({});
    sd.landmarks = had;
    ok(
      'a finished main set or a whole postcard page changes no stat (no set perks)',
      MEDIA.every((m) => bySet[mainSet(m)].length > 0) &&
        JSON.stringify(built.stats) === JSON.stringify(bare.stats) &&
        JSON.stringify(built.mods) === JSON.stringify(bare.mods),
      { tether: [bare.stats.tether, built.stats.tether], coinMult: [bare.mods.coinMult, built.mods.coinMult] },
    );
    W0.pages = {};
    W0.setMs = {};
    game.applyLoadout();
    game.run.rebuild();
    // rematches: each win makes the rival faster (up to the last tier), and the marker says which rematch is next
    const pace = [0, 1, 2, 4, 9].map((w) => rematchPace(w).k);
    const rsite = o.jobs.find((j) => j.id === 'rrelief');
    sd.rivals.relief = { wins: 0, runs: 0 };
    o.jobLock = null;
    o._startJob(rsite);
    const first = game.run.call,
      p0 = first.pace,
      t0 = first.title;
    first.i = first.total;
    first.update(game.run, 1 / 60);
    o.jobLock = null;
    o._startJob(rsite);
    const second = game.run.call,
      p1 = second.pace,
      t1 = second.title;
    second.i = second.total;
    second.update(game.run, 1 / 60);
    const line = o._rematchLine(
      MEDIA.find((m) => m.id === 'relief'),
      sd.world.jobs.rrelief,
    );
    ok(
      'a beaten rival trains: each rematch is faster, up to a last rematch at full pace, and the marker says which is next',
      pace[0] === 1 &&
        pace[1] > pace[0] &&
        pace[2] > pace[1] &&
        pace[3] === pace[4] &&
        p1 > p0 &&
        /^Race /.test(t0) &&
        /^Rematch: /.test(t1) &&
        sd.rivals.relief.wins === 2 &&
        /Rematch 2 of /.test(line),
      { pace, p0, p1, t1, line },
    );
    sd.rivals.relief = { wins: 0, runs: 0 };
    delete sd.plates.relief;
    delete sd.world.jobs.rrelief;
    // the Broadway Line: the real Broadway, the Battery to Inwood, all six districts in order, no beacon on quiet ground
    const R = o.broadway,
      bj = o.jobs.find((j) => j.id === 'broadway');
    let north = true;
    for (let i = 1; i < R.pts.length; i++) if (world.unproject(R.pts[i].x, R.pts[i].z).lat < world.unproject(R.pts[i - 1].x, R.pts[i - 1].z).lat) north = false;
    const BG = broadwayGates(
      R,
      (x, z) => map.mediumAt(x, z),
      (x, z) => !map.isQuiet(x, z, 15),
    );
    const foot = world.unproject(R.pts[0].x, R.pts[0].z),
      top = world.unproject(R.pts[R.pts.length - 1].x, R.pts[R.pts.length - 1].z);
    const quietGates = BG.gates.filter((q) => map.isQuiet(q.x, q.z, 0)).length;
    ok(
      'the Broadway Line runs up the real Broadway from the Battery to Inwood, through all six districts in order, with no beacon on quiet ground',
      R.length > 20000 &&
        R.length < 23500 &&
        north &&
        foot.lat < 40.706 &&
        top.lat > 40.87 &&
        BG.legs.map((l) => MEDIA[l.mi].id).join() === 'engraved,photocopy,silkscreen,neon,picture,relief' &&
        quietGates === 0 &&
        !!bj,
      { km: +(R.length / 1000).toFixed(1), gates: BG.gates.length, legs: BG.legs.map((l) => MEDIA[l.mi].id + ':' + (l.to - l.from + 1)), quietGates },
    );
    // a run: every beacon passed in order, a split for each district, a medal by time; dropping a job ends it cleanly
    const pl = game.player;
    pl.reset(bj.x, 0.56, bj.z, 0);
    pl.mode = 'ground';
    o.jobLock = null;
    o._startJob(bj);
    const bc = game.run.call,
      I0 = { hold: false, steer: 0, lift: 0, events: [] };
    for (let i = 0; i < bc.gates.length && game.run.call === bc; i++) {
      const q = bc.gates[i];
      pl.reset(q.x, 40, q.z, 0);
      pl.mode = 'air';
      for (let k = 0; k < 30 && game.run.call === bc && bc.i <= i; k++) game.run.update(1 / 60, I0);
    }
    const brec = sd.world.jobs.broadway || {};
    o.jobLock = null;
    pl.reset(bj.x, 0.56, bj.z, 0);
    o._startJob(bj);
    const dropped = game.run.call;
    game.run.finishCall(false, 0, 'Job dropped');
    ok(
      'the Broadway Line is one run: each beacon in turn, a split for each of the six districts, a medal by the time it took; a job can be dropped from the pause menu',
      bc.type === 'broadway' &&
        brec.medal === 3 &&
        (brec.splits || []).length === 6 &&
        Math.abs(bc.par.gold - R.length / BROADWAY_SPEED.gold) < 1 &&
        dropped &&
        !game.run.call &&
        sd.world.jobs.broadway.medal === 3,
      { medal: brec.medal, splits: brec.splits, gold: Math.round(bc.par.gold) },
    );
    delete sd.world.jobs.broadway;
    // the City tab: a page per district with its postcards, its sets, what they earn and its rival; what is found is listed
    // and what is not is counted.  A whole main set is readable a piece at a time, and a page never talks of perks
    W0.pages = {};
    for (const q of bySet.bonds) W0.pages[q.id] = 1;
    o._syncSets();
    const menus = game.menus,
      pages = [];
    game.toHub();
    menus.album = 'districts';
    menus.folio = null;
    menus.showHub('cards');
    const chips = document.querySelector('.body .list').querySelectorAll('button.row').length; // the front page: a row for each
    for (let i = 0; i < MEDIA.length; i++) {
      menus.folio = i;
      menus.showHub('cards');
      const f = document.querySelector('.folio'),
        head = f ? f.querySelector('.fh').textContent : '',
        title = document.querySelector('.head h1').textContent;
      pages.push({
        m: MEDIA[i].id,
        cls: f && f.dataset.id === MEDIA[i].id && title.length > 5,
        head: /\d+ of \d+ postcards · \d+ of \d+ pieces/.test(head),
        listed: f ? f.querySelectorAll('.grid:not(.pf) .pc').length : 0,
        cards: f ? +f.querySelector('.fs b').textContent.split(' / ')[1] : 0,
        sets: f ? f.querySelectorAll('.fs').length : 0,
        read: !!(f && f.querySelector('.read')),
        earns: !!(f && f.querySelector('.fx')),
        rival: !!(f && f.querySelector('.fr')),
        perk: f ? /perk/i.test(f.textContent) : true,
      });
    }
    menus.folio = 0;
    menus.showHub('cards');
    document.querySelector('.folio .read').click();
    const reader = document.querySelector('.reader'),
      art = reader && reader.querySelector('canvas.art');
    const readOk = !!(art && art.width > 100 && reader.querySelector('h3').textContent.length > 4);
    menus.closeOverlay();
    ok(
      'the City tab has a page per district with its postcards, sets, what they earn and rival (no perks); a whole main set can be read a piece at a time',
      chips === 6 &&
        pages.length === 6 &&
        pages.every(
          (q, i) =>
            q.cls &&
            q.head &&
            q.cards === LANDMARKS.filter((l) => l.district === MEDIA[i].district).length &&
            q.listed === LANDMARKS.filter((l) => l.district === MEDIA[i].district && game.save.data.landmarks[l.id]).length &&
            q.sets >= 3 &&
            q.earns &&
            q.rival &&
            !q.perk,
        ) &&
        pages.reduce((a, q) => a + q.cards, 0) === LANDMARKS.length &&
        pages[0].read &&
        pages.slice(1).every((q) => !q.read) &&
        readOk,
      { pages, readOk },
    );
    W0.pages = {};
    o._syncSets();
    W0.coverKeep = {};
    for (let i = 0; i < 40; i++) {
      game.step(1 / 60, HOLD);
      game.render(1 / 60);
    }
    return out;
  });
  let fail = 0;
  for (const r of rows) {
    const { check, pass, ...info } = r;
    if (!pass) fail++;
    console.log((pass ? 'ok  ' : 'FAIL') + ' ' + check + (Object.keys(info).length ? '  ' + JSON.stringify(info) : ''));
  }
  const errs = errors.filter((e) => !/favicon/.test(e));
  if (errs.length) {
    fail++;
    console.log('FAIL page errors', errs.slice(0, 5));
  }
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
