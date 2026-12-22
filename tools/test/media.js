// A medium per district (src/world/media.js, src/player/mediumpass.js): the district map covers every
// neighbourhood once, districts meet in soft bands, the hero reads at 3:1 or better against every medium at
// four hours of the day, every medium keeps the city's light (laid over the scene, not in place of it), nothing
// flashes more than three times a second, quiet ground stays quiet, and what
// belongs to the comic (the hero, markers, lettering) is left in the comic print.  Then each finished district end
// to end: Downtown's Photocopy, the Financial District's Engraved Note and Midtown's Neon & Deco, with their
// lettering, wipes, wardrobes, drifts, portfolio sets, rivals and boss disguises; then the systems over all six:
// quarter milestones, the main sets' covers (and no perks), rematches, the Broadway Line and the Album's district pages.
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
      'every neighbourhood is printed in exactly one medium',
      ids.every((id) => seen[id] === 1) && Object.keys(seen).length === ids.length && map.unmapped.length === 0,
      { hoods: ids.length, unmapped: map.unmapped, twice: Object.keys(seen).filter((k) => seen[k] > 1) },
    );
    const want = { fidi: 'engraved', downtown: 'photocopy', chelsea: 'silkscreen', midtown: 'neon', uptown: 'picture', harlem: 'relief' };
    const centres = CHAPTERS.filter((c) => want[c.id]).map((c) => {
      const q = world.project(c.lat, c.lon);
      return [c.id, MEDIA[map.mediumAt(q.x, q.z)].id];
    });
    ok("each district's centre is in its own medium", centres.length === 6 && centres.every(([id, m]) => want[id] === m), {
      centres: Object.fromEntries(centres),
    });
    ok('the locals are drawn on threes in the Engraved Note and the Photocopy, on twos elsewhere', MEDIA.map((m) => m.rate).join() === '8,8,12,12,12,12');
    ok('each district has its collectable sets', MEDIA.map((m) => m.sets.reduce((a, s) => a + s.n, 0)).join() === '32,36,38,44,43,47');
    // Broadway, the Battery to Inwood: weights always sum to one, change smoothly, and the media come in order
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
    ok('along Broadway the media come in order, the Battery to Inwood', seq.join() === '0,1,2,3,4,5', { seq: seq.map((k) => MEDIA[k].id) });
    const bytes = map.texA.image.data.length + map.texB.image.data.length;
    ok('the district map is small (two textures, built at load, nothing downloaded)', bytes < 2.5e6, {
      kb: Math.round(bytes / 1024),
      size: map.W + 'x' + map.H,
    });

    // --- in the picture
    game.save.data.settings.tutorialDone = true;
    game.startRoam();
    // every district free: a medium only prints where Halcyon has gone (a new save holds all six; the held look is
    // checked in its own section below)
    map.setHeld([]);
    game.state = 'draft';
    const p = game.player,
      r = game.renderer,
      gl = r.getContext(),
      mp = game.misprint,
      env = world.env;
    game.save.data.settings.print = true;
    game.save.data.settings.media = true;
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
    const frame = () => {
      game.update(1 / 60);
      game.render(1 / 60);
      const W = gl.drawingBufferWidth,
        H = gl.drawingBufferHeight,
        px = new Uint8Array(W * H * 4),
        mask = new Uint8Array(mp.rt.width * mp.rt.height * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      r.readRenderTargetPixels(mp.rt, 0, 0, mp.rt.width, mp.rt.height, mask);
      return { W, H, px, mask };
    };
    const lin = (v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    const lumAt = (f, i) => 0.2126 * lin(f.px[i * 4]) + 0.7152 * lin(f.px[i * 4 + 1]) + 0.0722 * lin(f.px[i * 4 + 2]);
    // the hero's edge against what is just outside it: median contrast ratio over the silhouette (inside the hero's own
    // screen box, so sparks and markers, which also stay in the comic print, do not count)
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
    ok('the hero reads at 3:1 or better against every medium at four hours', low.length === 0, { worstByDistrict: worst, low });
    // a medium is laid over the city, not printed in place of it (calmed in src/player/mediumpass.js): in every
    // district, by day and at night, the picture's light (its brightness in 8 px blocks, the band between the HUD
    // rows) follows the comic print's closely, so near and far, lit and shaded, road and roof read the same with
    // the media on.  Without the calm step this fails: the Picture Book at night keeps 0.48 of it, the Photocopy by
    // day and Neon at night barely half; with it, every district keeps 0.6 or more.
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
        const on = coarse(frame());
        game.save.data.settings.media = false;
        game.applySettings();
        const off = coarse(frame());
        game.save.data.settings.media = true;
        game.applySettings();
        map.setHeld([]);
        kept[d + '@' + hn] = +corr(on, off).toFixed(2);
      }
    const weak = Object.entries(kept).filter(([, v]) => !(v >= 0.55));
    ok("every medium keeps the city's light: by day and at night its picture follows the comic print's (0.55 or better)", weak.length === 0, { kept, weak });
    // a held district at night: Halcyon's grade is dark, so the outline goes back to paper (src/player/avatar.js
    // inkOutline: ink only where a district's own medium prints the night pale)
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
      place(SPOTS.harlem[0], SPOTS.harlem[1], 70, SPOTS.harlem[2]);
      run(0.3, HOLD);
      frame();
      return game.avatar.rig.outline.uniforms.uColor.value.getHexString();
    })();
    ok(
      'at night the hero reads at 3:1 in every held district (a paper outline), and a freed medium gets the ink one',
      Object.values(heldNight).every((v) => v >= 3) && heldInks.size === 1 && !heldInks.has(freeInk),
      { heldNight, heldInk: [...heldInks], freeInk },
    );
    // the mask: the hero and the markers are left alone, the city is reprinted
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
    ok('the hero is kept in the comic print; the city is reprinted', heroPx > 200 && cityPx > (f.mask.length / 4) * 0.8, {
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
    const fNeon = flashes(() => {
      clock(0.86);
      place(...SPOTS.midtown.slice(0, 2), 60, 0.2);
    });
    const fCopy = flashes(() => {
      clock(0.3);
      place(...SPOTS.downtown.slice(0, 2), 60, 0.3);
    });
    ok('no part of the screen flashes more than three times a second (neon at night, photocopy grain)', fNeon <= 3 && fCopy <= 3, {
      neon: fNeon,
      photocopy: fCopy,
    });
    // reduced motion: the grain holds still
    game.save.data.settings.motion = 'reduced';
    game.applySettings();
    const boils = new Set();
    for (let k = 0; k < 20; k++) {
      game.render(1 / 60);
      boils.add(mp.mat.uniforms.uBoilM.value);
    }
    ok('with reduced motion the media do not boil', mp.still && boils.size === 1 && boils.has(0), { values: [...boils] });
    game.save.data.settings.motion = 'full';
    game.applySettings();
    // the setting turns the media off; the clean look keeps the district as inks
    game.save.data.settings.media = false;
    game.applySettings();
    ok('the setting turns the media off', env.uniforms.uMedia.value === 0);
    game.save.data.settings.media = true;
    game.save.data.settings.print = false;
    game.applySettings();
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
    ok('the clean look still re-inks the city by district', a !== bb, { fidi: a, chelsea: bb });
    game.save.data.settings.print = true;
    game.applySettings();
    game.render(1 / 60);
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
    // world.media.setHeld / liberate / isHeld: a held district is printed machine-made (cool, drained, light) and
    // never shows its medium; the hero and the markers keep their colour; a liberation wave frees it in about three
    // seconds; held and free ground follow the district map, and nothing off the six districts is ever held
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
      // the 15 m held map and the 30 m media map name the same district on land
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

      // in the picture: the same Midtown view freed and held, in all four looks (comic print or clean, media on or off)
      const grab = () => {
        game.render(1 / 60);
        const W = gl.drawingBufferWidth,
          H = gl.drawingBufferHeight,
          px = new Uint8Array(W * H * 4),
          mask = new Uint8Array(mp.rt.width * mp.rt.height * 4);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
        r.readRenderTargetPixels(mp.rt, 0, 0, mp.rt.width, mp.rt.height, mask);
        return { W, H, px, mask };
      };
      // the comic layer's mask from a comic-print frame: the clean look draws straight to the screen when nothing is held
      let mask0 = null;
      const stats = (f) => {
        const [rx0, ry0, rx1, ry1] = heroRect(f.W, f.H),
          mask = mask0 || f.mask;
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
            // the city: the lower two thirds of the frame (the sky above is never graded)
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
      const set = (print, media) => {
        game.save.data.settings.print = print;
        game.save.data.settings.media = media;
        game.applySettings();
      };
      clock(0.3);
      env.set('day');
      set(true, false);
      place(...SPOTS.midtown.slice(0, 2), 62, 0.2);
      run(1.0, HOLD);
      quietFx();
      game.update(1 / 60);
      game.state = 'draft';
      // (the clean look's first frames compile two canvas variants of their own, held or not)
      for (const [print, media] of [
        [false, false],
        [false, true],
        [true, true],
        [true, false],
      ]) {
        set(print, media);
        grab();
      }
      const progs = r.info.programs.length;
      map.setHeld([]);
      mask0 = grab().mask;
      const callsFree = mp.sceneInfo.calls;
      // frames drawn only to move the wave on (20 a second of wave time each)
      const tickFrames = (n) => {
        for (let k = 0; k < n; k++) game.render(1 / 20);
      };
      const looks = {};
      for (const [print, media] of [
        [true, false],
        [true, true],
        [false, false],
        [false, true],
      ]) {
        set(print, media);
        map.setHeld([]);
        grab();
        const f0 = grab();
        map.setHeld(['midtown']);
        grab();
        const f1 = grab();
        map.setHeld([]);
        grab();
        const f2 = grab();
        const a = stats(f0),
          b = stats(f1);
        looks[(print ? 'print' : 'clean') + (media ? '+media' : '')] = {
          sat: +a.city.toFixed(3),
          heldSat: +b.city.toFixed(3),
          heldCool: +b.cool.toFixed(1),
          lum: +a.lum.toFixed(3),
          heldLum: +b.lum.toFixed(3),
          hero: +a.hero.toFixed(3),
          heldHero: +b.hero.toFixed(3),
          heroPx: b.heroPx,
          freedAgain: +diff(f0, f2).toFixed(2),
          f1,
        };
      }
      const L0 = Object.values(looks);
      ok(
        'a held Midtown is printed drained and cool in all four looks (the comic print at half its colour or less; elsewhere at most 60% of it, or near-grey where the freed inks are already muted; a steel cast; never darker), the hero keeps its colour, and freeing it gives back the same picture',
        looks['print'].heldSat <= looks['print'].sat * 0.5 &&
          L0.every(
            (q) =>
              q.heldSat <= Math.max(q.sat * 0.6, 0.08) &&
              q.heldCool > 2 &&
              q.heldLum >= q.lum * 0.97 &&
              q.heroPx > 150 &&
              Math.abs(q.heldHero - q.hero) <= q.hero * 0.05 &&
              q.freedAgain < 0.5,
          ),
        Object.fromEntries(Object.entries(looks).map(([k, { f1, ...v }]) => [k, v])),
      );
      // with the media on, a freed Midtown is printed in Neon & Deco; a held one never is
      const medOff = diff(looks['print'].f1, looks['print+media'].f1);
      ok('a held district never shows its medium (held with the media on prints as held with them off)', medOff < 1.5, { meanDiff: +medOff.toFixed(2) });
      set(true, false);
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
          mid.sat > looks['print'].heldSat * 1.5 &&
          Math.abs(after.sat - looks['print'].sat) <= looks['print'].sat * 0.02,
        { mid, after: { ...after, freeSat: looks['print'].sat } },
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
      set(true, true);
    }

    // ---------------------------------------------------------------- the finished districts, end to end
    // Downtown (the Photocopy), the Financial District (the Engraved Note), Midtown (Neon & Deco), Chelsea (the
    // Silkscreen), Uptown (the Picture Book), Harlem & The Heights (the Relief Print); with the district media turned
    // off in the settings, everything is the comic's
    const { PAGES, placePages } = await import('./src/game/portfolio.js');
    const { RIVALS } = await import('./src/game/rival.js');
    const { DISGUISES, Disguise } = await import('./src/game/disguise.js');
    const { heroUniforms } = await import('./src/core/toon.js');
    const { applyPlate } = await import('./src/game/plates.js');
    const { SHOP_SIGNS, SIGN_COLS, SIGN_ROWS } = await import('./src/world/signs.js');
    const { WARDROBE } = await import('./src/world/crowd.js');
    const DT = world.project(40.7308, -73.9973),
      MT = world.project(40.758, -73.9855),
      FD = world.project(40.7069, -74.011),
      CH = world.project(...SPOTS.chelsea.slice(0, 2));
    const UP = world.project(...SPOTS.uptown.slice(0, 2)),
      HL = world.project(...SPOTS.harlem.slice(0, 2));
    const V = (q) => new THREE.Vector3(q.x, 20, q.z);
    // lettering: each finished district letters its sound words in its own hand, and Midtown's neon has a day face and
    // a night face; a district without its own lettering yet keeps the comic's
    const sfxKey = (q) => {
      L.cache.clear();
      L.cd = 0;
      L.wordCd = {};
      L.sfx('slam', V(q));
      return [...L.cache.keys()].find((k) => k.startsWith('sfx:')) || '';
    };
    clock(0.3);
    env.set('day');
    game.render(1 / 60);
    const keys = { downtown: sfxKey(DT), fidi: sfxKey(FD), midtown: sfxKey(MT), chelsea: sfxKey(CH), uptown: sfxKey(UP), harlem: sfxKey(HL) };
    clock(0.86);
    env.set('night');
    game.render(1 / 60);
    keys.midnight = sfxKey(MT);
    keys.harlemNight = sfxKey(HL);
    clock(0.3);
    env.set('day');
    game.render(1 / 60);
    const mediaOn = game.save.data.settings.media;
    game.save.data.settings.media = false;
    keys.off = sfxKey(DT);
    game.save.data.settings.media = mediaOn;
    ok(
      "sound words are lettered in each district's own hand (marker on tape, banknote, Deco by day and tubes by night, plates off register, brush and wash, wood type in umber by day and brass by night); with the media off, the comic's",
      keys.downtown === 'sfx:slam:photocopy' &&
        keys.fidi === 'sfx:slam:engraved' &&
        keys.midtown === 'sfx:slam:neon' &&
        keys.midnight === 'sfx:slam:neon:n' &&
        keys.chelsea === 'sfx:slam:silkscreen' &&
        keys.uptown === 'sfx:slam:picture' &&
        keys.harlem === 'sfx:slam:relief' &&
        keys.harlemNight === 'sfx:slam:relief:n' &&
        keys.off === 'sfx:slam',
      keys,
    );
    // the wipe: the photocopier's scan bar, ticker tape, a marquee lighting up, a squeegee pull, a picture book's page,
    // a press roller; the comic's page turn with the media off
    const wipeDone = async () => {
      for (let i = 0; i < 60 && game._wiping; i++) await new Promise((r) => setTimeout(r, 50));
      game._wiping = false;
    };
    const wipeTo = async (q) => {
      await wipeDone();
      game.transition(() => {}, game.mediumIdAt(q.x, q.z));
      return game._wipe.dataset.m;
    };
    const wipes = {
      downtown: await wipeTo(DT),
      fidi: await wipeTo(FD),
      midtown: await wipeTo(MT),
      chelsea: await wipeTo(CH),
      uptown: await wipeTo(UP),
      harlem: await wipeTo(HL),
    };
    game.save.data.settings.media = false;
    wipes.off = await wipeTo(DT);
    game.save.data.settings.media = mediaOn;
    await wipeDone();
    ok(
      "each district has its own wipe (a photocopier's scan, ticker tape, a marquee lighting up, a squeegee pull, a page turning, a press roller); with the media off, the comic's",
      wipes.downtown === 'photocopy' &&
        wipes.fidi === 'engraved' &&
        wipes.midtown === 'neon' &&
        wipes.chelsea === 'silkscreen' &&
        wipes.uptown === 'picture' &&
        wipes.harlem === 'relief' &&
        wipes.off === '',
      wipes,
    );
    // the new wipes slide or fade, and with reduced motion only fade
    const rules = [...document.styleSheets].flatMap((sh) => {
      try {
        return [...sh.cssRules];
      } catch (e) {
        return [];
      }
    });
    const still = ['silkscreen', 'picture', 'relief'].map((m) =>
      rules.some((r) => r.selectorText && r.selectorText.includes(`.reduced #wipe[data-m="${m}"]`) && r.style.transform === 'none'),
    );
    ok('the squeegee, page-turn and press-roller wipes hold still with reduced motion (a fade, not a sweep)', still.every(Boolean), { still });
    // the marquee's flick-on: one flicker as the tubes catch, well inside three flashes a second, and none at all with reduced motion
    const kf = [...document.styleSheets]
      .flatMap((sh) => {
        try {
          return [...sh.cssRules];
        } catch (e) {
          return [];
        }
      })
      .find((r) => r.type === CSSRule.KEYFRAMES_RULE && r.name === 'tubeOn');
    const ops = kf
      ? [...kf.cssRules]
          .map((k) => [parseFloat(k.keyText), +k.style.opacity])
          .sort((a, b) => a[0] - b[0])
          .map((k) => k[1])
      : [];
    const swings = ops.slice(1).filter((v, i) => Math.abs(v - ops[i]) > 0.1).length;
    const calm = [...document.styleSheets]
      .flatMap((sh) => {
        try {
          return [...sh.cssRules];
        } catch (e) {
          return [];
        }
      })
      .some((r) => r.selectorText && r.selectorText.includes('.reduced #wipe[data-m="neon"]') && r.style.animationName === 'none');
    ok(
      'the marquee wipe flickers once as it lights, inside the three-flashes-a-second limit, and holds steady with reduced motion',
      kf && Math.ceil(swings / 2) <= 3 && calm,
      { opacity: ops, flashes: Math.ceil(swings / 2), calm },
    );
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
      "each district's locals mostly wear its wardrobe (Downtown black and plaid, FiDi suits, Midtown navy, red and gold, Chelsea black and a loud colour, Uptown camel and tweed, Harlem the district's own inks)",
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
    const coverBefore = o.portfolio().covers.has('photocopy');
    o.onPickup({ type: 'zine', page: zines[5] });
    const covers = o.portfolio().covers;
    game.save.data.cover = 'photocopy';
    const st0 = game.state;
    game.state = 'hub';
    game.render(1 / 60);
    const forced = mp.mat.uniforms.uForceM.value;
    game.state = st0;
    game.render(1 / 60);
    ok(
      'finding a piece counts it; a whole set unlocks the variant cover, which prints the hub in that medium',
      one === 1 && !coverBefore && covers.has('photocopy') && forced === 1 && mp.mat.uniforms.uForceM.value === -1,
      { one, forced },
    );
    wd0.pages = {};
    game.save.data.cover = '';
    // the rivals: PASTE in Greenwich Village, BURIN on Wall Street, HEADLINER off Times Square, PROOF in west Chelsea,
    // FIELD NOTES on the Upper West Side, SUGAR on Sugar Hill; lose, and nothing is won; win, and the plate is yours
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
    const rings = new Set(Object.values(RIVALS).map((r) => r.ring));
    ok(
      'six rivals race you through rings in their own districts (PASTE, BURIN, HEADLINER, PROOF, FIELD NOTES, SUGAR), each marked in their own colour; beat them for their plates',
      Object.keys(races).length === 6 &&
        Object.values(races).every((r) => r.home && r.type === 'rival' && r.rings >= 10 && r.len > 500 && r.fig && r.trail && r.lost && r.won) &&
        rings.size === 6,
      races,
    );
    // the plate: the hero's pixels carry the plate's alpha (and are printed in the medium), only when picked.
    // (Without one a few antialiased edge pixels, half hero and half city, land near the same alpha; the pass ignores them with no plate picked.)
    sd.plate = 'photocopy';
    applyPlate(game);
    clock(0.3);
    env.set('day');
    place(...SPOTS.downtown.slice(0, 2), 70, 0.3);
    run(0.6, HOLD);
    const fp = frame(),
      [qx0, qy0, qx1, qy1] = heroRect(fp.W, fp.H);
    let plateA = 0,
      comicA = 0;
    for (let y = Math.max(0, qy0 | 0); y < Math.min(fp.H, qy1); y++)
      for (let x = Math.max(0, qx0 | 0); x < Math.min(fp.W, qx1); x++) {
        const a = fp.mask[(y * fp.W + x) * 4 + 3];
        if (Math.abs(a - 128) < 4) plateA++;
        if (a < 10) comicA++;
      }
    sd.plate = '';
    applyPlate(game);
    const fc = frame();
    let back = 0;
    for (let y = Math.max(0, qy0 | 0); y < Math.min(fc.H, qy1); y++)
      for (let x = Math.max(0, qx0 | 0); x < Math.min(fc.W, qx1); x++) if (Math.abs(fc.mask[(y * fc.W + x) * 4 + 3] - 128) < 4) back++;
    ok(
      'with a plate picked the hero is printed in it; with none, back in the comic',
      plateA > 200 && plateA > back * 4 && heroUniforms.uHeroA.value === 0 && mp.mat.uniforms.uPlate.value === -1,
      { platePx: plateA, comicPx: comicA, after: back },
    );
    // the district bosses' disguises: a layer for each shield drone up (pasted notices, stock certificates, rings of
    // chasing bulbs, colour separations, painted umbrellas), put on as the shields come up and lost as the drones fall.
    // HALCYON PRIME wears none: it stays glossy, out of the print, until its gloss cracks at half strength
    const disg = {};
    for (const [ci, mid, lat, lon] of [
      [2, 'photocopy', 40.725, -73.996],
      [3, 'engraved', 40.7074, -74.0113],
      [0, 'neon', 40.758, -73.9855],
      [1, 'silkscreen', 40.7465, -74.0014],
      [4, 'picture', 40.7812, -73.9665],
      [5, 'relief', 40.81, -73.95],
    ]) {
      const bq = world.project(lat, lon),
        boss = game.entities.spawnBoss(CHAPTERS[ci].boss, bq.x, 70, bq.z, 2),
        dis = new Disguise(boss, mid);
      const at0 = dis.up;
      dis.update(0.5);
      const up0 = dis.up,
        shields = boss.shields.length;
      boss.shields.slice(0, 2).forEach((s) => {
        s.dead = true;
      });
      dis.update(0.05);
      const up1 = dis.up,
        live = boss.shields.filter((s) => !s.dead).length;
      dis.dispose();
      for (const e of [...game.entities.enemies]) game.entities.removeEnemy(e);
      disg[mid] = { boss: CHAPTERS[ci].boss, ok: !!DISGUISES[mid] && at0 === 0 && up0 === shields && up1 === live, start: at0, up: up0, afterTwo: up1 };
    }
    // the marquee's bulbs chase two and a half times a second, and hold still with reduced motion
    const mq = world.project(40.758, -73.9855),
      mb = game.entities.spawnBoss(CHAPTERS[0].boss, mq.x, 70, mq.z, 2);
    const chase = (still) => {
      const d = new Disguise(mb, 'neon', still),
        seen = new Set();
      for (let i = 0; i < 60; i++) {
        d.update(1 / 60);
        seen.add(d.tex.offset.x);
      }
      d.dispose();
      return seen.size;
    };
    const moving = chase(false),
      held = chase(true);
    // SKYLARK's plates wander off register, and hold their places with reduced motion
    const cq = world.project(40.7465, -74.0014),
      cb = game.entities.spawnBoss(CHAPTERS[1].boss, cq.x, 70, cq.z, 2);
    const wander = (still) => {
      const d = new Disguise(cb, 'silkscreen', still);
      d.update(0.5);
      const m = d.layers[0].meshes[0],
        a = m.position.clone();
      for (let i = 0; i < 60; i++) d.update(1 / 60);
      const moved = +a.distanceTo(m.position).toFixed(3);
      d.dispose();
      return moved;
    };
    const drift = wander(false),
      drifted = wander(true);
    const hq = world.project(40.81, -73.95),
      hb = game.entities.spawnBoss(CHAPTERS[5].boss, hq.x, 70, hq.z, 2),
      hd = new Disguise(hb, 'relief');
    const body = [];
    hb.inst.traverse((o) => {
      if (o.isMesh && !o.userData.outline) body.push(o);
    });
    const comicNow = () => body.every((o) => (o.material.customProgramCacheKey() || '').includes('|comic')),
      printedNow = () => body.every((o) => !(o.material.customProgramCacheKey() || '').includes('|comic'));
    hd.update(0.1);
    const glossy = comicNow() && !hd.cracked;
    hb.hp = hb.maxHp * 0.6;
    hd.update(0.1);
    const holds = comicNow();
    hb.hp = hb.maxHp * 0.45;
    hd.update(0.1);
    const cracked = hd.cracked && printedNow() && body.length > 0;
    hd.dispose();
    const restored = comicNow();
    for (const e of [...game.entities.enemies]) game.entities.removeEnemy(e);
    ok(
      'each district boss goes about in a disguise in its medium, one layer for each shield drone up, put on in front of you and lost as drones fall; the bulbs and plates hold still with reduced motion; HALCYON PRIME wears none, glossy until its gloss cracks into the print at half strength',
      Object.keys(disg).length === 6 &&
        Object.values(disg).every((d) => d.ok) &&
        moving === 2 &&
        held === 1 &&
        drift > 0.02 &&
        drifted === 0 &&
        glossy &&
        holds &&
        cracked &&
        restored,
      { ...disg, chase: moving, reduced: held, drift, driftReduced: drifted, prime: { glossy, holds, cracked, restored, meshes: body.length } },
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
    // ---- systems: the quarter milestones, the main sets' covers, rematches, the Broadway Line, the Album's district pages
    const { mainSet } = await import('./src/game/portfolio.js');
    const { LANDMARKS } = await import('./src/game/landmarks.js');
    const { rematchPace, REMATCH_TIERS } = await import('./src/game/rival.js');
    const { broadwayGates, BROADWAY_SPEED } = await import('./src/game/broadway.js');
    const W0 = game.save.data.world;
    // every quarter of a set pays once; a side set done unlocks no cover, the main set does, and neither changes a stat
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
    const sideCover = o.portfolio().covers.has('photocopy'),
      sideDone = o.portfolio().sets.find((q) => q.id === 'flyers').have === flyers.length;
    for (const q of bySet.zine) o.onPickup({ type: 'zine', page: q });
    const mainCover = o.portfolio().covers.has('photocopy'),
      sameStats = JSON.stringify(game.player.stats) === stats0;
    ok(
      'every quarter of a set pays a milestone once; a side set done unlocks nothing more, the main set unlocks the cover; no stat changes',
      steps.join('') === '001112223334' && sideDone && !sideCover && mainCover && sameStats,
      { steps: steps.join(''), sideCover, mainCover, sameStats },
    );
    // sets earn covers and the Album's pages, not perks: a save with every main set and every postcard builds the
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
        /race/.test(t0) &&
        /rematch/.test(t1) &&
        sd.rivals.relief.wins === 2 &&
        /Rematch 2 of /.test(line),
      { pace, p0, p1, t1, line },
    );
    sd.rivals.relief = { wins: 0, runs: 0 };
    delete sd.plates.relief;
    delete sd.world.jobs.rrelief;
    // the Broadway Line: the real Broadway, the Battery to Inwood, all six media in order, no beacon on quiet ground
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
      'the Broadway Line runs up the real Broadway from the Battery to Inwood, through all six media in order, with no beacon on quiet ground',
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
    // the City tab: a page per district with its postcards, its sets, its cover and its rival; what is found is listed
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
        cover: !!(f && f.querySelector('.fx')),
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
      'the City tab has a page per district with its postcards, sets, cover and rival (no perks); a whole main set can be read a piece at a time',
      chips === 6 &&
        pages.length === 6 &&
        pages.every(
          (q, i) =>
            q.cls &&
            q.head &&
            q.cards === LANDMARKS.filter((l) => l.district === MEDIA[i].district).length &&
            q.listed === LANDMARKS.filter((l) => l.district === MEDIA[i].district && game.save.data.landmarks[l.id]).length &&
            q.sets >= 3 &&
            q.cover &&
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
