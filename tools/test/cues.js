// Move cues and readable moves: each move's cue shows while its gesture works (and only then), the gesture done while
// it shows does the move, the cues step back as you learn, and the corner whip and the camera never jerk or cut.
//   node tools/test/cues.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open();
  const rows = await page.evaluate(async () => {
    const out = [],
      ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    game.save.data.settings.tutorialDone = true;
    game.save.data.settings.cues = 'learn';
    game.save.data.cues = {};
    game.startRoam();
    game.state = 'draft';
    const p = game.player,
      S = game.surfaces,
      city = world.city,
      cues = game.cues,
      cam = game.cam,
      camera = game.camera,
      ev = [];
    for (const k of ['whipStart', 'whip', 'whipOff', 'roll', 'bounce', 'zip', 'zipBite', 'launch', 'vault', 'bonk', 'rail', 'wallrun', 'land'])
      p.on(k, (...a) => ev.push([k, ...a]));
    const has = (k) => ev.some((e) => e[0] === k);
    const I = (o = {}) => ({ hold: !!o.hold, steer: o.steer || 0, lift: o.lift || 0, events: o.events || [] });
    // one frame the way the game runs it: the step, the cue, the body and the camera
    const frame = (o = {}) => {
      game.step(1 / 60, I(o));
      cues.update(1 / 60, !!o.hold);
      game.avatar.update(1 / 60);
      cam.update(1 / 60);
    };
    const settle = (x, z) => {
      p.reset(x, 400, z, 0);
      p.mode = 'air';
      for (let i = 0; i < 40; i++) S.update(1 / 60, p);
    };

    // ---- the corner whip: swing down the street holding, steer toward the corner once its mark is up
    const mid = world.project(40.7505, -73.989);
    let whip = null,
      tried = 0;
    const shown = [];
    for (const pr of city.prisms) {
      if (whip || tried > 60) break;
      if (pr.clutter || pr.y1 < 40 || pr.y0 > 0 || pr.n !== 4 || Math.hypot(pr.cx - mid.x, pr.cz - mid.z) > 900) continue;
      const pts = pr.pts;
      for (let i = 0; i < 4 && !whip; i++) {
        const cx = pts[i * 2],
          cz = pts[i * 2 + 1],
          ax = pts[((i + 3) % 4) * 2] - cx,
          az = pts[((i + 3) % 4) * 2 + 1] - cz,
          al = Math.hypot(ax, az),
          bx = pts[((i + 1) % 4) * 2] - cx,
          bz = pts[((i + 1) % 4) * 2 + 1] - cz,
          bl = Math.hypot(bx, bz);
        const fx = -ax / al,
          fz = -az / al,
          ox = -bx / bl,
          oz = -bz / bl;
        for (const side of [1, -1]) {
          if (whip) break;
          if (-fz * side * -ox + fx * side * -oz < 0.7) continue;
          const sx = cx + ox * 8 - fx * 30,
            sz = cz + oz * 8 - fz * 30;
          if (city.heightAt(sx, sz) > 4 || city.heightAt(cx + ox * 8 + fx * 6, cz + oz * 8 + fz * 6) > 4) continue;
          tried++;
          p.reset(sx, 22, sz, Math.atan2(-fx, -fz));
          p.mode = 'air';
          p.vel.set(fx * 26, 0, fz * 26);
          p.whipCd = 0;
          cues.cur = null;
          cam.yaw = p.heading;
          cam.yawV = 0;
          for (let k = 0; k < 10; k++) cam.update(1 / 60);
          ev.length = 0;
          let marked = false,
            startedBeforeMark = null,
            glyph = null,
            maxTurn = 0,
            maxDv = 0,
            maxCamMove = 0,
            maxCamTurn = 0,
            prevV = p.vel.clone(),
            prevC = camera.position.clone();
          const prevQ = camera.quaternion.clone();
          for (let t = 0; t < 2.6 && !has('whip') && !has('whipOff'); t += 1 / 60) {
            const c = cues.cur;
            const mine = c && c.mark === 'corner' && Math.hypot(c.at.x - cx, c.at.z - cz) < 0.5;
            if (mine && !marked) (marked = true), (startedBeforeMark = has('whipStart')), (glyph = c.items[0] && c.items[0][0]);
            frame({ hold: true, steer: marked ? side : 0 });
            if (has('whipStart')) {
              const v = p.vel,
                a0 = Math.atan2(prevV.x, prevV.z),
                a1 = Math.atan2(v.x, v.z);
              if (Math.hypot(prevV.x, prevV.z) > 3) maxTurn = Math.max(maxTurn, Math.abs(((a1 - a0 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI));
              maxDv = Math.max(maxDv, Math.abs(v.length() - prevV.length()));
              maxCamMove = Math.max(maxCamMove, camera.position.distanceTo(prevC));
              maxCamTurn = Math.max(maxCamTurn, camera.quaternion.angleTo(prevQ) * 60);
            }
            prevV.copy(p.vel);
            prevC.copy(camera.position);
            prevQ.copy(camera.quaternion);
          }
          shown.push(marked);
          if (marked && has('whipStart'))
            whip = {
              start: { sx, sz, fx, fz },
              startedBeforeMark,
              glyph,
              side,
              done: has('whip'),
              cross: +(p.vel.x * -ox + p.vel.z * -oz).toFixed(2) / Math.hypot(p.vel.x, p.vel.z),
              maxTurnDeg: +((maxTurn * 180) / Math.PI).toFixed(1),
              maxDv: +maxDv.toFixed(2),
              maxCamMove: +maxCamMove.toFixed(2),
              maxCamTurnDeg: Math.round((maxCamTurn * 180) / Math.PI),
            };
        }
      }
    }
    ok(
      'a corner you can whip round is marked, with the way to steer, before the line goes onto it',
      whip && !whip.startedBeforeMark && whip.glyph === (whip.side > 0 ? 'steerR' : 'steerL'),
      whip || { tried, shown: shown.filter(Boolean).length },
    );
    ok('steering toward the marked corner whips you round it onto the cross street', whip && whip.done && whip.cross > 0.9, whip || {});
    ok(
      'the whip never jerks: frame to frame the way you go turns under 6° and the speed changes under 1.2 m/s, and the camera follows (no cut: under 1.5 m and 360°/s)',
      whip && whip.maxTurnDeg < 6 && whip.maxDv < 1.2 && whip.maxCamMove < 1.5 && whip.maxCamTurnDeg < 360,
      whip || {},
    );
    ok('the camera has no hard cuts left', typeof cam.cut !== 'function' && typeof cam.reveal === 'function');

    // the same approach with the thumb centred: the corner is marked, but nothing fires unless you steer for it
    if (whip) {
      const { sx, sz, fx, fz } = whip.start;
      p.reset(sx, 22, sz, Math.atan2(-fx, -fz));
      p.mode = 'air';
      p.vel.set(fx * 26, 0, fz * 26);
      p.whipCd = 0;
      cues.cur = null;
      ev.length = 0;
      let marked = false;
      for (let t = 0; t < 2; t += 1 / 60) {
        if (cues.cur && cues.cur.mark === 'corner') marked = true;
        frame({ hold: true });
      }
      ok('holding a line past a marked corner without steering for it does not whip', marked && !has('whipStart'), { marked, fired: has('whipStart') });
      for (let i = 0; i < 60; i++) frame();
    }

    // ---- a roll: the cue shows as the ground comes up at speed; a tap while it shows rolls out of the landing
    const q = world.project(40.7484, -73.9857),
      st = world.streets.nearest(q.x, q.z, 150),
      L = Math.hypot(st.dx, st.dz);
    const dropRoll = (tapOnCue) => {
      p.reset(st.x, 9, st.z, Math.atan2(-st.dx, -st.dz));
      p.mode = 'air';
      p.vel.set((-st.dx / L) * 16, -13, (-st.dz / L) * 16);
      cues.cur = null;
      ev.length = 0;
      let seen = 0,
        tapped = false,
        seenAt = null;
      for (let t = 0; t < 1.5 && p.mode !== 'ground'; t += 1 / 60) {
        const c = cues.cur,
          on = c && c.id === 'roll';
        if (on && !seen) seenAt = +((p.pos.y - p.radius - city.heightAt(p.pos.x, p.pos.z)) / -p.vel.y).toFixed(2);
        if (on) seen++;
        frame({ events: tapOnCue && on && !tapped ? ((tapped = true), ['tap']) : [] });
      }
      for (let i = 0; i < 10; i++) frame();
      return { seen, seenAt, rolled: has('roll') };
    };
    const r1 = dropRoll(true);
    ok(
      'coming down fast, the roll cue shows a moment before touching down, and a tap the moment it shows rolls',
      r1.seen >= 4 && r1.seenAt > 0.25 && r1.rolled,
      r1,
    );

    // ---- an awning: the cue shows on the way down onto it; a press while it shows sinks in for the high bounce
    const les = world.project(40.7205, -73.9888),
      near = S.around(les.x, les.z, 400),
      pd = near.pads.find((x) => x.kind === 'awning');
    if (pd) {
      settle(pd.x, pd.z);
      const u0 = -pd.half * 0.4,
        cx = pd.x + pd.nx * pd.d1 * 0.6 + pd.tx * u0,
        cz = pd.z + pd.nz * pd.d1 * 0.6 + pd.tz * u0;
      p.reset(cx, pd.top + p.radius + 3.5, cz, Math.atan2(-pd.tx, -pd.tz));
      p.mode = 'air';
      p.vel.set(pd.tx * 2.5, -7, pd.tz * 2.5);
      cues.cur = null;
      ev.length = 0;
      let pressed = false,
        seen = false;
      for (let t = 0; t < 1.2 && !has('bounce'); t += 1 / 60) {
        const on = cues.cur && cues.cur.id === 'bounce';
        if (on) seen = true;
        if (on && !pressed) pressed = true;
        frame({ hold: pressed });
      }
      const b = ev.find((e) => e[0] === 'bounce');
      ok('dropping onto an awning shows the press cue, and pressing the moment it shows sinks in for the high bounce', seen && b && b[2] === true, {
        seen,
        deep: b && b[2],
      });
    } else ok('dropping onto an awning shows the press cue', false, { note: 'no awning' });

    // ---- a washing line: on it, the cue lists the three ways off
    const rl = near.rails.sort((a, b) => b.len - a.len)[0];
    if (rl) {
      settle(rl.cx, rl.cz);
      const { railY } = await import('./src/world/surfaces.js');
      const s0 = rl.len * 0.2;
      p.reset(rl.ax + rl.dx * s0, railY(rl, s0) + p.radius + 0.4, rl.az + rl.dz * s0, Math.atan2(-rl.dx, -rl.dz));
      p.mode = 'air';
      p.vel.set(rl.dx * 10, -3, rl.dz * 10);
      p.railCd = 0;
      cues.cur = null;
      for (let t = 0; t < 0.6 && p.mode !== 'rail'; t += 1 / 60) frame();
      for (let i = 0; i < 6; i++) frame();
      const c = cues.cur;
      ok('riding a washing line, the cue shows the hop, the jump and the spin', c && c.id === 'rail' && c.items.map((x) => x[0]).join() === 'tap,up,swipe', {
        mode: p.mode,
        cue: c && c.id,
      });
      for (let i = 0; i < 200 && p.mode === 'rail'; i++) frame();
    }

    // ---- a ledge to zip to: falling free, the cue marks the ledge a tap would take you to, and the tap goes there
    p.reset(mid.x, 60, mid.z, 0);
    p.mode = 'air';
    p.vel.set(0, 4, -16);
    p.airTime = 0.3;
    cues.cur = null;
    let zipAt = null;
    for (let t = 0; t < 1.2 && !zipAt; t += 1 / 60) {
      frame();
      if (cues.cur && cues.cur.id === 'zip') zipAt = { ...cues.cur.at };
    }
    if (zipAt) {
      ev.length = 0;
      frame({ events: ['tap'] });
      const zt = p.zipTarget;
      ok('falling free, the zip cue marks a ledge and a tap zips to that ledge', has('zip') && Math.hypot(zt.x - zipAt.x, zt.y - zipAt.y, zt.z - zipAt.z) < 3, {
        off: +Math.hypot(zt.x - zipAt.x, zt.y - zipAt.y, zt.z - zipAt.z).toFixed(2),
      });
      for (let i = 0; i < 120 && p.mode === 'zip'; i++) frame();
    } else ok('falling free, the zip cue marks a ledge and a tap zips to that ledge', false, { note: 'no zip cue' });

    // ---- the zip itself: the line flies out, bites and hauls you up smoothly, over the lip and onto the roof
    const zipRun = (la, lo, y, vz, hd, holdTop) => {
      const m = world.project(la, lo);
      settle(m.x, m.z);
      p.reset(m.x, y, m.z, hd);
      p.mode = 'air';
      p.vel.set(-Math.sin(hd) * vz, 3, -Math.cos(hd) * vz);
      p.airTime = 0.3;
      cues.cur = null;
      ev.length = 0;
      let tapped = false;
      const r = { shots: 0, dv: [], launchCue: false, cueAfter: false, endY: 0, roof: 0, over: null };
      for (let t = 0; t < 4 && !(tapped && p.mode !== 'zip' && p.mode !== 'air'); t += 1 / 60) {
        const c = cues.cur,
          v0 = p.vel.clone(),
          was = p.mode;
        if (was === 'zip' && !p.zipS.bit) r.shots++;
        if (was === 'zip' && c && c.id === 'launch') r.launchCue = true;
        if (tapped && was !== 'zip' && c && c.id === 'launch') r.cueAfter = true;
        const go = !tapped && c && c.id === 'zip';
        if (go) tapped = true;
        frame({ events: go ? ['tap'] : [], hold: !!holdTop && was === 'zip' && p.zipS && p.zipS.over === false && p.zipS.bit });
        if (was === 'zip' && p.mode === 'zip' && p.zipS.bit) r.dv.push(p.vel.distanceTo(v0));
        if (was === 'zip' && p.mode !== 'zip' && !r.over) r.over = { speed: +p.vel.length().toFixed(1), y: +p.pos.y.toFixed(1) };
        if (tapped && p.mode === 'air' && has('launch')) break;
      }
      r.dv.sort((a, b) => a - b);
      r.p95 = +(r.dv[Math.floor(r.dv.length * 0.95)] || 0).toFixed(2);
      r.endY = +p.pos.y.toFixed(1);
      r.mode = p.mode;
      r.roof = p.onRoof;
      r.bonk = has('bonk');
      r.launch = has('launch') ? +p.vel.y.toFixed(1) : null;
      r.tapped = tapped;
      delete r.dv;
      return r;
    };
    const zips = [zipRun(40.7505, -73.989, 60, 16, 0), zipRun(40.7484, -73.9857, 45, 14, 1.2), zipRun(40.7205, -73.9888, 30, 12, 0.6)];
    ok(
      'a zip ends on the roof it was aimed at, never bonking off the building on the way',
      zips.every((r) => r.tapped && !r.bonk && r.mode === 'ground' && r.roof && r.endY > 8),
      { zips },
    );
    ok(
      'the line flies out before it bites (several frames), then hauls without a jolt (95% of frames change the velocity under 5 m/s), and you come over gently (under 13 m/s)',
      zips.every((r) => r.shots >= 3 && r.p95 < 5 && r.over && r.over.speed < 13),
      { zips: zips.map((r) => ({ shots: r.shots, p95: r.p95, over: r.over })) },
    );
    ok(
      'hauled up, the cue shows TAP · LAUNCH ON GOLD, and it goes the moment the zip ends',
      zips.every((r) => r.launchCue && !r.cueAfter),
      { zips: zips.map((r) => ({ cue: r.launchCue, after: r.cueAfter })) },
    );
    const zl = zipRun(40.7484, -73.9857, 45, 14, 1.2, true);
    ok('holding as you come up to the lip springs you up and off it (a point launch)', zl.launch > 10, zl);
    for (let i = 0; i < 90; i++) frame();

    // ---- a point launch: only ever at the ledge, on the way they were flying and as fast, with no jolt; and never a way to
    // get about faster than swinging
    const throwAt = (x, y, z, hd, v, vy = 0) => {
      p.reset(x, y, z, hd);
      p.mode = 'air';
      p.vel.set(-Math.sin(hd) * v, vy, -Math.cos(hd) * v);
      p.airTime = 0.3;
    };
    const launchRun = (x, y, z, hd, v, vy) => {
      throwAt(x, y, z, hd, v, vy);
      const q = p.findPerch();
      if (!q || !q.lip) return null;
      const L = q.lip,
        r = { below: +(y - L.y).toFixed(1), jolt: 0, short: null };
      ev.length = 0;
      p.step(1 / 60, I({ events: ['tap'] }));
      for (let t = 0; t < 3 && !has('launch') && p.mode === 'zip'; t += 1 / 60) {
        const v0 = p.vel.clone(),
          at = p.pos.distanceTo(L);
        p.step(1 / 60, I({ hold: t > 0.05 }));
        r.jolt = Math.max(r.jolt, p.vel.distanceTo(v0));
        if (r.short === null && (p.mode !== 'zip' || p.zipS.off >= 0)) r.short = +at.toFixed(1); // (how far off it they were when it sprang them)
      }
      if (!has('launch')) return { ...r, none: p.mode };
      r.jolt = +r.jolt.toFixed(1);
      r.fast = +Math.hypot(p.vel.x, p.vel.z).toFixed(1);
      r.up = +p.vel.y.toFixed(1);
      r.turned = Math.round(
        (Math.abs(Math.atan2(p.vel.x * -Math.cos(hd) - p.vel.z * -Math.sin(hd), p.vel.x * -Math.sin(hd) + p.vel.z * -Math.cos(hd))) * 180) / Math.PI,
      );
      return r;
    };
    const runs = [];
    for (let i = 0; i < 60; i++) {
      const s = world.streets.nearest(mid.x + ((i * 137) % 900) - 450, mid.z + ((i * 211) % 900) - 450, 150);
      if (!s) continue;
      const r = launchRun(s.x, [30, 55, 90, 130][i % 4], s.z, (i * 0.7) % 6.28, 30, [-12, 0, 6][i % 3]);
      if (r) runs.push(r);
    }
    const flew = runs.filter((r) => !r.none),
      lows = flew.filter((r) => r.below > 6);
    ok(
      'a point launch is only ever sprung at the ledge, one far below as much as one above',
      flew.length > 15 && lows.length > 3 && flew.every((r) => r.short < 7),
      {
        launches: flew.length,
        below: lows.length,
        worst: Math.max(...flew.map((r) => r.short)),
      },
    );
    ok(
      'it goes the way they were flying (within 45 degrees, nine times in ten), no slower than they came, and with no jolt',
      flew.filter((r) => r.turned < 45).length >= flew.length * 0.9 &&
        flew.every((r) => r.fast > 29 && r.up > 13) &&
        flew.filter((r) => r.jolt < 10).length >= flew.length * 0.9,
      {
        turned: flew
          .map((r) => r.turned)
          .sort((a, b) => b - a)
          .slice(0, 5),
        slowest: Math.min(...flew.map((r) => r.fast)),
        jolts: flew
          .map((r) => r.jolt)
          .sort((a, b) => b - a)
          .slice(0, 5),
      },
    );
    const spring = (sprung) => {
      throwAt(mid.x, 60, mid.z, 0, 30);
      p.sprung = sprung;
      const q = p.findPerch();
      if (!q) return 0;
      p.step(1 / 60, I({ events: ['tap'] }));
      for (let t = 0; t < 3 && p.mode === 'zip'; t += 1 / 60) p.step(1 / 60, I({ hold: true }));
      return +Math.hypot(p.vel.x, p.vel.z).toFixed(1);
    };
    const one = spring(0),
      two = spring(1);
    ok('sprung from ledge to ledge with no swing between, each launch has less in it than the last', one > 29 && two < one * 0.85 && two > 15, { one, two });

    // ---- the ledge a tap goes to is marked for good: quieter once zipping is known, and with the sign left free for what is not
    const open = [];
    for (let i = 0; i < 40; i++) {
      const s = world.streets.nearest(mid.x + ((i * 137) % 900) - 450, mid.z + ((i * 211) % 900) - 450, 150);
      if (s) open.push([s.x, s.z, Math.atan2(-s.dx, -s.dz)]);
    }
    const fall = (at) => {
      throwAt(at[0], 60, at[1], at[2], 16, 4);
      cues.cur = null;
      const seen = [];
      for (let t = 0; t < 1.2; t += 1 / 60) {
        frame();
        const k = cues.cur;
        if (k && k.mark === 'ledge') seen.push({ id: k.id, level: k.level, quiet: k.quiet, x: k.at.x, y: k.at.y, z: k.at.z });
      }
      return seen;
    };
    game.save.data.cues = { zip: 99, trick: 99 };
    // (down an open street with a ledge in sight all the way)
    const at = open.find((q) => fall(q).length > 55) || open[0],
      known = fall(at),
      hops = known.filter((k, i) => i && Math.hypot(k.x - known[i - 1].x, k.y - known[i - 1].y, k.z - known[i - 1].z) > 8).length;
    game.save.data.cues = { zip: 99 };
    const learning = fall(at);
    game.save.data.settings.cues = 'off';
    const none = fall(at);
    game.save.data.settings.cues = 'learn';
    ok(
      'somebody who knows how to zip still has the ledge marked, with no sign, and the mark does not hop about; with cues off there is none',
      known.length > 55 && known.every((k) => k.quiet && k.level === 0) && hops <= 1 && none.length === 0,
      { frames: known.length, hops, off: none.length },
    );
    ok(
      '...and the sign over them is then for a move still being learned',
      learning.some((k) => k.id === 'trick' && k.level === 2 && k.quiet),
      {
        ids: [...new Set(learning.map((k) => k.id))],
      },
    );

    // ---- learning: the words go after a few goes, the sign once it is second nature; a whip corner keeps its mark
    const { KNOW } = await import('./src/player/cues.js');
    game.save.data.cues = {};
    const lv = (id) => cues.level(id);
    const l0 = lv('roll');
    for (let i = 0; i < KNOW.words; i++) cues.did('roll');
    const l1 = lv('roll');
    for (let i = KNOW.words; i < KNOW.sign; i++) cues.did('roll');
    const l2 = lv('roll');
    game.save.data.settings.cues = 'always';
    const la = lv('roll');
    game.save.data.settings.cues = 'off';
    const lo = lv('roll');
    game.save.data.settings.cues = 'learn';
    ok(
      'a cue shows its words while you learn the move, then just the glyph, then nothing; Always keeps the words, Off shows nothing',
      l0 === 2 && l1 === 1 && l2 === 0 && la === 2 && lo === -1,
      {
        l0,
        l1,
        l2,
        always: la,
        off: lo,
      },
    );

    // ---- the HUD draws it: the sign over the hero with the words, the mark on the corner
    game.save.data.cues = {};
    game.state = 'play';
    // (the corner 20 m in front of the camera)
    const ahead = camera.getWorldDirection(camera.position.clone()).multiplyScalar(20).add(camera.position);
    cues.cur = {
      id: 'whip',
      key: 'whipR',
      items: [['steerR', 'CORNER WHIP']],
      level: 2,
      at: { x: ahead.x, y: ahead.y, z: ahead.z },
      mark: 'corner',
      side: 1,
      lock: false,
    };
    cues.update = () => cues.cur;
    game.hud.update(1 / 60);
    const sign = document.getElementById('cue'),
      mark = document.getElementById('cuemark');
    ok(
      'the HUD shows the sign (glyph and words) and the mark on the corner',
      sign.classList.contains('on') &&
        /corner whip/i.test(sign.textContent) &&
        sign.querySelector('svg') &&
        mark.classList.contains('on') &&
        mark.classList.contains('corner'),
      {
        sign: sign.className,
        text: sign.textContent,
        mark: mark.className,
      },
    );
    // a wide sign (three moves) over a hero at the very edge of the screen still shows whole
    const project = game.hud.project.bind(game.hud);
    game.hud.project = (x, y, z, o) => ((o.x = 4), (o.y = innerHeight * 0.6), true);
    cues.cur = {
      id: 'rail',
      key: 'rail',
      items: [
        ['tap', 'HOP OFF'],
        ['up', 'JUMP'],
        ['swipe', 'SPIN'],
      ],
      level: 2,
      at: null,
      mark: null,
      side: 0,
      lock: false,
    };
    for (let i = 0; i < 30; i++) game.hud.update(1 / 60);
    const box = sign.getBoundingClientRect();
    game.hud.project = project;
    ok('a wide sign over a hero at the edge of the screen stays on screen', box.left >= 0 && box.right <= innerWidth && box.width > 150, {
      left: Math.round(box.left),
      right: Math.round(box.right),
      width: innerWidth,
    });
    // a place name lettered across the frame fades back while a cue shows, and comes back once it goes
    const lt = game.letters;
    lt.on = true;
    lt.titleCard('Chelsea', '#ffe14a', true);
    for (let i = 0; i < 30; i++) game.hud.update(1 / 60), lt.update(1 / 60);
    const dimmed = lt.title && lt.title.sp.material.opacity;
    cues.cur = null;
    for (let i = 0; i < 30; i++) game.hud.update(1 / 60), lt.update(1 / 60);
    const back = lt.title && lt.title.sp.material.opacity;
    ok('a place name lettered over the frame fades back while a cue shows, and comes back after', dimmed < 0.45 && back > 0.9, {
      dimmed: dimmed && +dimmed.toFixed(2),
      back: back && +back.toFixed(2),
    });
    lt.clear();
    cues.cur = null;
    game.hud.update(1 / 60);
    ok('with nothing to do, the HUD shows no cue', !sign.classList.contains('on') && !mark.classList.contains('on'), {
      sign: sign.className,
      mark: mark.className,
    });

    // ---- a line that finds nothing is said as news a few times, and after that only to somebody who goes on falling
    game.save.data.cues = {};
    const told = [];
    for (let n = 0; n < 11; n++) {
      if (n === 10) for (let i = 0; i < 26 * 60; i++) game.hud.update(1 / 60); // (and not one fall after another)
      p.reset(0, 900, 0, 0);
      p.mode = 'air';
      p.noAnchorT = -1;
      let first = null;
      for (let i = 0; i < 130; i++) {
        game.step(1 / 60, I({ hold: true }));
        game.hud.update(1 / 60);
        if (first === null && game.hud.hint.classList.contains('on') && /anchor/.test(game.hud.hint.textContent)) first = +(i / 60).toFixed(1);
      }
      for (let i = 0; i < 20; i++) game.step(1 / 60, I()), game.hud.update(1 / 60);
      told.push(first);
    }
    ok(
      '"No anchor in reach" is said at once while it is news, and later only to somebody who goes on falling, and now and then',
      told[0] !== null && told[0] < 0.6 && told[7] < 0.6 && told[8] === null && told[9] === null && told[10] > 1.3,
      { told },
    );
    game.state = 'draft';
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
