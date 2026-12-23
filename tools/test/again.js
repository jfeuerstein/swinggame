// Things that went wrong once, in the game as it is played: found by playing whole shifts by bot and by judges with the code
// open, fixed, and kept fixed here.  The rules of a race are in dispatch.js, and how the courier moves is in moves.js.
//   node tools/test/again.js
const { open } = require('./harness');

let fails = 0;
const ok = (cond, name, info) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info) : ''));
  if (!cond) fails++;
};

(async () => {
  const { browser, page, errors } = await open();
  await page.evaluate(() => {
    const g = game;
    g.save.data.settings.tutorialDone = true;
    g.save.data.stats.shifts = 5;
    g.update = () => {}; // (only the checks step it)
    window.__idle = { hold: false, steer: 0, lift: 0, events: [] };
    window.__sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // a shift past its opening, with nothing on the board and no more to come
    window.__shift = (ci, opts = {}) => {
      g.save.data.streak = opts.streak || 0;
      g.save.data.ease = 0;
      g.startShift(ci, { seed: 11, ...opts });
      for (let i = 0; i < 60 * 3 && g.run.state === 'intro'; i++) g.step(1 / 60, window.__idle);
      const D = g.run.dispatch;
      for (const o of [...D.board]) D._drop(o);
      D.grudge = 0;
      D.spawnT = 1e9;
      D.events = [];
      return D;
    };
    window.__take = (D, type) => {
      const o = D._newOrder(type);
      D.board.splice(D.board.indexOf(o), 1);
      g.entities.removeBeacon(o.pin);
      D._take(o);
      return o;
    };
    window.__free = (rank) => {
      for (const id of ['midtown', 'chelsea', 'downtown', 'fidi', 'uptown', 'harlem'])
        g.save.data.chapters[id] = { stars: 1, best: 1000, clears: 1, got: 0, shifts: 3, freed: true, rank };
      g.syncHeld();
    };
  });

  // ---------------------------------------------------------------- the pages
  const pages = await page.evaluate(async () => {
    const g = game,
      out = { opened: 0, broke: [] };
    for (const rank of [0, 1, 2, 3, 4, 5, 6, 7]) {
      window.__free(rank);
      g.toHub();
      for (let i = 0; i < 6; i++) {
        try {
          g.menus._details(i);
          out.opened += document.querySelector('.sheet h2') ? 1 : 0;
          g.menus.closeOverlay();
        } catch (e) {
          out.broke.push([rank, i, e.message]);
        }
      }
    }
    return out;
  });
  ok(pages.opened === 48 && !pages.broke.length, 'a district’s page opens at every rank it can have', pages);

  const pack = await page.evaluate(async () => {
    const g = game,
      d = g.save.data,
      out = {},
      two = () => [...document.querySelectorAll('.btn')].find((b) => /Pack two/.test(b.textContent)),
      mods = () => [...document.querySelectorAll('.mod')];
    let got = null;
    const show = async (coins, shifts = 6, best = 4000) => {
      d.stats.shifts = shifts;
      d.coins = coins;
      d.chapters.chelsea.best = best;
      got = null;
      g.menus.pack(1, (...m) => (got = m.map((q) => q.id)));
      await window.__sleep(520); // (the cards take no tap until they have risen)
    };
    await show(5000);
    out.price = +two().textContent.replace(/\D/g, '');
    mods()[1].click();
    out.one = [got.length, d.coins];
    await show(5000);
    two().click();
    mods()[0].click();
    out.marked = [got, d.coins, mods()[0].getAttribute('aria-pressed')];
    mods()[0].click(); // (put back)
    mods()[1].click();
    mods()[2].click();
    out.two = [new Set(got).size, d.coins];
    await show(100);
    out.poor = two().disabled;
    await show(5000, 2);
    out.early = !two();
    g.menus.closeOverlay();
    // and it is what the shift starts with
    d.stats.shifts = 6;
    g.startShift(1, { seed: 3, mods: ['whiplash', 'headstart'] });
    out.held = Object.keys(g.run.held).join();
    return out;
  });
  ok(pack.price === 600 && pack.one.join() === '1,5000', 'a second mod to pack has a price, a share of the best shift there, and one is free', pack);
  ok(pack.marked[0] === null && pack.marked[1] === 5000 && pack.marked[2] === 'true', '...the first of two is marked, and nothing is paid yet', pack.marked);
  ok(pack.two.join() === '2,4400' && pack.held === 'whiplash,headstart', '...and with the second it is paid for, and both are in the bag', [
    pack.two,
    pack.held,
  ]);
  ok(pack.poor === true && pack.early, 'not for sale to somebody without the tips for it, nor in the first shifts', [pack.poor, pack.early]);

  const card = await page.evaluate(async () => {
    const g = game,
      { MOD_BY_ID } = await import('/src/game/mods.js'),
      D = window.__shift(0),
      was = D.clock;
    g.openDraft([MOD_BY_ID.rush, MOD_BY_ID.relay, MOD_BY_ID.whiplash]);
    await window.__sleep(520);
    document.querySelector('.mod').click();
    return [Math.round(was - D.clock), g.run.mods.coinMult, g.state];
  });
  ok(card[0] === 40 && card[1] > 1.4 && card[2] === 'play', 'Rush Hour picked in a shift takes its time off the clock', card);

  // ---------------------------------------------------------------- what is on offer is what there is
  const offer = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      out = {};
    // an ace (and a priority order) on the way, with a package in the bag: "Both", says its sign, and flown through it is both
    for (const kind of ['', 'priority']) {
      const D = window.__shift(0);
      g.run.coins = 900;
      D.tally.delivered = 3;
      const o = window.__take(D),
        q = D._newOrder(kind);
      q.ace = true;
      const ux = (o.drop.x - o.pick.x) / o.crow,
        uz = (o.drop.z - o.pick.z) / o.crow;
      Object.assign(q.pick, { x: o.pick.x + ux * 60, z: o.pick.z + uz * 60, y: 30 });
      Object.assign(q.drop, { x: o.drop.x + 40, z: o.drop.z + 30, y: 0 });
      q.dist = q.crow = Math.hypot(q.drop.x - q.pick.x, q.drop.z - q.pick.z);
      const offered = D.onTheWay(q);
      for (let s = 0; s < 90 && q.state === 'open'; s += 0.45) {
        p.pos.set(o.pick.x + ux * s, 38, o.pick.z + uz * s);
        p.vel.set(ux * 27, 0, uz * 27);
        p.mode = 'air';
        D.update(1 / 60);
      }
      out[kind || 'ace'] = [offered, q.state, D.bag.length];
    }
    // a pin is taken from a stride wide of it
    {
      const D = window.__shift(0),
        o = D._newOrder();
      p.pos.set(o.pick.x + 15, o.pick.y + 6, o.pick.z);
      p.vel.set(0, 0, 20);
      p.mode = 'air';
      D.update(1 / 60);
      out.wide = o.state;
    }
    // a rematch nobody has flown is still owed when its order goes from the board
    {
      const D = window.__shift(0);
      D.grudge = 7;
      const o = D._newOrder(),
        had = o.grudge;
      D._drop(o);
      const again = D._newOrder();
      out.rematch = [had, again.grudge, D.grudge];
    }
    // a lunge that has begun is not called off by a look at another door
    {
      const D = window.__shift(0, { streak: 6 });
      const o = window.__take(D);
      const other = D._newOrder();
      D.focusId = o.id;
      const r = o.drone,
        L = g.run.lunge;
      let n = 0;
      while (n++ < 1500 && !(r.free && r.racing && !(r.held > 0) && r.t > 3)) {
        p.pos.set(r.pos.x + 6, r.pos.y + 1, r.pos.z);
        p.vel.set(20, 0, 0);
        p.mode = 'air';
        D.update(1 / 60);
      }
      if (!L.on) L._start(r, r.e);
      let through = false;
      const was = L._through;
      L._through = function () {
        through = true;
        was.call(this);
      };
      for (let i = 0; i < 160 && !through; i++) {
        if (i === 12) D.focus(other.id);
        D.update(1 / 60);
      }
      delete L._through;
      out.lunge = [through, D.focusId === other.id];
    }
    return out;
  });
  ok(offer.ace.join() === 'true,carried,2', 'an ace offered as one of two is taken by flying through it', offer.ace);
  ok(offer.priority.join() === 'true,carried,2', '...and a priority order', offer.priority);
  ok(offer.wide === 'carried', 'an order is taken from a stride wide of its pin', offer.wide);
  ok(offer.rematch.join() === '7,7,0', 'a rematch is owed until it is flown, whatever becomes of the order it was on', offer.rematch);
  ok(offer.lunge[0] && offer.lunge[1], 'a lunge that has begun is not called off by a tap on another sign', offer.lunge);

  // ---------------------------------------------------------------- nothing made is lost on the way out
  const kept = await page.evaluate(() => {
    const g = game,
      d = g.save.data,
      out = {};
    for (const how of ['restart', 'close']) {
      d.coins = 0;
      delete d.pending;
      const D = window.__shift(0);
      D._deliver(window.__take(D));
      const first = Math.round(g.run.coins);
      g.run.coins += 77; // (a payroll drone, a knock)
      if (how === 'close') {
        D.park();
        out.close = [d.pending.pay - first];
      } else {
        g.run.abandon();
        out.restart = [d.coins - first];
      }
    }
    return out;
  });
  ok(kept.restart[0] === 77 && kept.close[0] === 77, 'what was made since the last delivery is paid when a shift is started over, or the app closed', kept);

  // ---------------------------------------------------------------- a first shift
  const first = await page.evaluate(() => {
    const g = game,
      d = g.save.data,
      out = {};
    d.stats.shifts = 0;
    d.streak = 0;
    const D = window.__shift(0);
    D.lead = false;
    D.streak = 0;
    const o = window.__take(D);
    const at = (v) => {
      D.flown = [v * 30, 30];
      return o.crow / D._pace(o) + D._after() + 1 + o.wall - o.crow / v; // (how many seconds before the drone somebody at `v` is there)
    };
    out.by = [16, 20, 24].map((v) => +at(v).toFixed(1));
    D.streak = 3;
    out.later = +at(20).toFixed(1);
    D.streak = 0;
    out.floor = [2, 90].map((v) => ((D.flown = [v * 30, 30]), +(D._pace(o) / D._pace.call({ ...D, coaching: false, rookie: 9, __proto__: D }, o)).toFixed(2)));
    // no streak run up by two at a time
    D.flown = [0, 0];
    o.drone.left = 60;
    o.drone.total = 60;
    D._deliver(o);
    out.streak = D.streak;
    d.stats.shifts = 5;
    return out;
  });
  ok(
    first.by.every((s) => s > 0.8 && s < 4),
    'in a first shift a drone is as quick as makes a race of it, for a slow courier and a quick one',
    first.by,
  );
  ok(first.later < first.by[1] - 0.5, '...and closer with each win', [first.by[1], first.later]);
  ok(first.floor[0] >= 0.5 && first.floor[0] < 0.9 && first.floor[1] <= 1.6, '...but never a crawl, nor out of reach', first.floor);
  ok(first.streak === 1, 'and a win by a street counts once', first.streak);

  // ---------------------------------------------------------------- the race, as it is shown
  const seen = await page.evaluate(() => {
    const g = game,
      p = g.player,
      out = {},
      D = window.__shift(0),
      o = window.__take(D);
    D.focusId = o.id;
    // off the wrong way, with the drone a good way behind that: both are further from the door than when they started, and the strip still says who is nearer
    const ux = (o.drop.x - o.pick.x) / o.crow,
      uz = (o.drop.z - o.pick.z) / o.crow;
    p.pos.set(o.pick.x - ux * 260, 40, o.pick.z - uz * 260);
    p.mode = 'air';
    for (let i = 0; i < 90; i++) g.step(1 / 60, window.__idle);
    o.drone.left += (o.drone.load * o.dist * 1.6) / o.drone.par; // (sent the long way round)
    g.hud.update(1 / 60, g.run);
    out.strip = ['me', 'dr'].map((k) => parseFloat(document.querySelector('.race .' + k).style.left));
    return out;
  });
  ok(seen.strip.some((s) => s < 1) && seen.strip.some((s) => s > 3), 'with the courier gone the wrong way, the race strip still tells the two apart', seen);

  // ---------------------------------------------------------------- nobody is stuck
  const stuck = await page.evaluate(() => {
    const g = game,
      p = g.player,
      c = world.city,
      out = { still: [], inside: 0, worst: 0 };
    g.startRoam(3);
    g.state = 'draft';
    // (two pockets between buildings that a line or a climb once went on hauling somebody into, and an open spot by each)
    for (const [x, y, z] of [
      [374.2, 5.6, 2255.7],
      [368.2, 5.6, 2264.3],
      [-882.2, 6, -709],
      [-884, 22, -705.1],
    ])
      for (let h = 0; h < 6; h += 0.8)
        for (const steer of [0, -1, 1]) {
          p.reset(x, y, z, h);
          p.vel.set(-Math.sin(h) * 12, 0, -Math.cos(h) * 12);
          const from = p.pos.clone();
          let still = 0,
            most = 0,
            inside = 0;
          for (let k = 0; k < 8 * 60; k++) {
            g.step(1 / 60, { hold: k % 90 < 80, steer, lift: 0, events: [] });
            if (from.distanceToSquared(p.pos) > 2.25) from.copy(p.pos), (still = 0);
            else most = Math.max(most, (still += 1 / 60));
            inside = c.solidAt(p.pos.x, p.pos.y, p.pos.z) ? inside + 1 : 0;
            out.inside = Math.max(out.inside, inside);
          }
          out.worst = Math.max(out.worst, +most.toFixed(1));
          if (most > 3) out.still.push([x, h, steer, +most.toFixed(1)]);
        }
    return out;
  });
  ok(!stuck.still.length, 'with the thumb down, nobody hangs in one place between two buildings', stuck);
  ok(stuck.inside < 24, '...nor is anybody left inside one', stuck.inside);

  const under = await page.evaluate(() => {
    const g = game,
      p = g.player,
      c = world.city,
      D = { x: 380, y: 0, z: 5145 };
    // under a cornice, with the door on the far side of the building: the way over it goes up clear of the cornice
    p.reset(411.1, 30, 5148.4, 0);
    p.wallN.x = p.wallN.z = 0;
    p.mode = 'air';
    const way = p._wayTo(D, null);
    let hits = 0;
    if (way)
      for (let k = 0; k <= 40; k++)
        if (c.solidAt(p.pos.x + ((way.x - p.pos.x) * k) / 40, p.pos.y + ((way.y - p.pos.y) * k) / 40, p.pos.z + ((way.z - p.pos.z) * k) / 40)) hits++;
    // and a line that does meet something lets go of it, and is not thrown the same way again
    p.doorFor = D;
    p.doorAt = { x: 410.6, y: 49.7, z: 5148.4, of: D, over: true };
    p._doorLine();
    let t = 0;
    while (p.mode === 'zip' && t < 4) p.step(1 / 60, window.__idle), (t += 1 / 60);
    return { way: way && [way.x, way.y, way.z].map((v) => +v.toFixed(1)), hits, secs: +t.toFixed(2), not: !!p.badWay };
  });
  ok(under.hits === 0, 'a line over a roof goes up clear of what juts out below it', under);
  ok(under.secs < 1.8 && under.not, '...and one that meets the underside of something lets go, and is not offered again', under);

  const over = await page.evaluate(() => {
    // up a wall with a wider storey over it, in every place there is one near the start of the game: out and up, not from one side of it to the other in a frame
    const p = game.player,
      c = world.city,
      all = new Set();
    for (const cell of c.grid.values()) for (const q of cell) if (q.y0 > 6 && q.y1 - q.y0 > 5) all.add(q);
    const inP = (q, x, z) => {
      let s = false;
      for (let a = 0, b = q.n - 1; a < q.n; b = a++) {
        const ax = q.pts[a * 2],
          az = q.pts[a * 2 + 1],
          bx = q.pts[b * 2],
          bz = q.pts[b * 2 + 1];
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) s = !s;
      }
      return s;
    };
    const jumps = [];
    for (const P of all) {
      if (jumps.length >= 60) break;
      const low = [];
      c.forNear((P.minx + P.maxx) / 2, (P.minz + P.maxz) / 2, 30, (q) => q !== P && Math.abs(q.y1 - P.y0) < 1 && q.y1 - q.y0 > 5 && low.push(q));
      for (const Q of low)
        for (let a = 0; a < Q.n; a++) {
          const b = (a + 1) % Q.n,
            ax = Q.pts[a * 2],
            az = Q.pts[a * 2 + 1],
            bx = Q.pts[b * 2],
            bz = Q.pts[b * 2 + 1],
            l = Math.hypot(bx - ax, bz - az);
          if (l < 4) continue;
          for (const s of [1, -1]) {
            const nx = (s * (bz - az)) / l,
              nz = (-s * (bx - ax)) / l,
              x = (ax + bx) / 2 + nx * 0.57,
              z = (az + bz) / 2 + nz * 0.57;
            if (inP(Q, x, z) || !inP(P, x, z) || c.solidAt(x, Q.y1 - 4, z)) continue;
            p.reset(x, Q.y1 - 4, z, Math.atan2(nx, nz));
            p.vel.set(-nx * 12, 2, -nz * 12);
            const was = p.pos.clone();
            let most = 0;
            for (let k = 0; k < 240; k++) {
              p.step(1 / 60, { hold: true, steer: 0, lift: 0, events: [] });
              most = Math.max(most, Math.hypot(p.pos.x - was.x, p.pos.z - was.z) - Math.hypot(p.vel.x, p.vel.z) / 60);
              was.copy(p.pos);
              if (p.pos.y > P.y1 + 0.5 && p.mode !== 'wall') break; // (over the top, and off across the roof)
            }
            jumps.push(+most.toFixed(2));
          }
        }
    }
    jumps.sort((x, y) => y - x);
    return { n: jumps.length, most: jumps.slice(0, 4) };
  });
  ok(over.n >= 30 && over.most[0] < 2.5, 'up under a wider storey a climber goes round the lip of it, and is not put there in a jump', over);

  // ---------------------------------------------------------------- a wall at the camera's back
  const cam = await page.evaluate(() => {
    const g = game,
      p = g.player,
      out = [];
    for (const [x, y, z, h] of [
      [49, 59.6, -1837.3, 3.14],
      [49, 80, -1836.6, 3.3],
    ]) {
      p.reset(x, y + 0.56, z, h);
      p.mode = 'air';
      g.cam.snap();
      for (let i = 0; i < 90; i++) {
        p.pos.set(x, y + 0.56, z);
        p.vel.set(0, 0, 0);
        g.cam.update(1 / 60);
      }
      g.camera.updateMatrixWorld();
      const v = p.pos.clone().applyMatrix4(g.camera.matrixWorldInverse);
      out.push([+v.length().toFixed(1), +v.clone().applyMatrix4(g.camera.projectionMatrix).x.toFixed(2)]);
    }
    return out;
  });
  ok(
    cam.every(([far, x]) => far > 3 && Math.abs(x) < 0.9),
    'with a wall at its back the camera finds somewhere to stand, with the courier in the frame',
    cam,
  );

  // ---------------------------------------------------------------- what the sign says is not cut short on a narrow phone
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(200);
  const sign = await page.evaluate(async () => {
    const g = game,
      { PACKAGES } = await import('/src/game/packages.js'),
      S = g.hud.dsp,
      line = S.fWhat.parentNode,
      frame = window.requestAnimationFrame,
      out = [];
    g.save.data.stats.shifts = 9;
    g.save.data.streak = 16;
    g.startShift(0, { seed: 5 });
    for (let i = 0; i < 180 && g.run.state === 'intro'; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
    const D = g.run.dispatch;
    D.events = [];
    window.requestAnimationFrame = () => 0; // (nothing moves but what is asked to)
    g.state = 'play';
    const look = () => {
      S.update(1 / 60, g.run);
      if (line.scrollWidth > line.clientWidth) out.push([line.textContent, line.scrollWidth - line.clientWidth]);
      return line.textContent;
    };
    const said = [];
    // every way a race can be lost, with sixteen in a row on it
    for (const stake of [0, 1230]) {
      const o = D.board[0] || D._newOrder();
      D.board.splice(D.board.indexOf(o), 1);
      D._take(o);
      D.streak = 16;
      o.grudge = 0;
      o.stake = stake;
      g.run.coins = 5000;
      D.focusId = o.id;
      D._fail(o, 'late');
      said.push(look());
    }
    D.won = null;
    // and every order there is, on offer
    const o = D.board[0] || D._newOrder();
    D.focusId = o.id;
    o.pay = 900;
    for (const def of Object.values(PACKAGES))
      for (const as of [{ size: 'quick' }, { size: 'rich' }, { priority: true, ace: true }, { grudge: 16 }, { last: true, ace: true }]) {
        Object.assign(o, { def, size: '', priority: false, ace: false, grudge: 0, last: false }, as);
        look();
      }
    said.push(line.textContent);
    window.requestAnimationFrame = frame;
    return { out, said };
  });
  ok(/Rematch for your 16/.test(sign.said[0]) && !sign.out.length, 'what the sign says of a loss, or of an order, fits on a narrow phone', sign);

  // ---------------------------------------------------------------- a save that has been cut about
  const save = await page.evaluate(async () => {
    const { Save } = await import('/src/game/save.js'),
      { streetRule } = await import('/src/game/dispatch.js'),
      s = new Save(),
      out = {};
    const m = s._merge({
      ...JSON.parse(JSON.stringify(game.save.data)),
      suits: null,
      chapters: null,
      stats: null,
      settings: null,
      coins: null,
      level: 'x',
      streak: 'lots',
      ease: null,
    });
    out.nulls = Object.entries(m)
      .filter(([k, v]) => v === null && ['suits', 'chapters', 'stats', 'settings', 'coins'].includes(k))
      .map(([k]) => k);
    out.words = [m.level, m.streak, m.ease];
    try {
      out.rule = !!streetRule('midtown', 5, 1, ['gone', 'chelsea']);
    } catch (e) {
      out.rule = e.message;
    }
    return out;
  });
  ok(
    !save.nulls.length && save.rule === true && save.words[0] === 1 && save.words[1] === undefined && save.words[2] === undefined,
    'a save with holes in it is filled in, and a rule that is gone is passed over',
    save,
  );

  ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
