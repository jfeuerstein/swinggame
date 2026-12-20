// The dispatch shift's rules, measured in the real game: the race against Halcyon's drones, the city's wind lanes
// and gridlock, how the bag flies, and the showdown.  Pure numbers (crack odds, spill, the campaign's share) are in
// unit.mjs; the whole shift from the opening panels to the report is shiftflow.js; a bot playing one is shift.js.
//
// The race is checked with a kinematic courier: it covers the crow-flies route (src/game/dispatch.js courierDist) at
// a set speed while the real drones fly theirs, so the margins are the game's own and not a bot's.  The targets:
//   a good route (V_REF) wins every order, by a quarter of its time in the first district down to a tenth in the last
//   one fall to the street (about ten seconds lost getting back up to speed) eats the whole lead in the first
//   district and loses in the later ones
//   a slow route (three quarters of V_REF) loses most of them
//   node tools/test/dispatch.js
const { open } = require('./harness');

let fails = 0;
const ok = (cond, name, info) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info) : ''));
  if (!cond) fails++;
};

(async () => {
  const { browser, page, errors } = await open();
  await page.evaluate(() => {
    game.save.data.settings.tutorialDone = true;
    game.save.data.stats.shifts = 5; // a courier past their first shifts: no learner's slack on the drones
    window.__idle = { hold: false, steer: 0, lift: 0, events: [] };
    // into the shift proper (past the opening panels), with the board emptied and no new orders
    window.__shift = (ci, opts = {}) => {
      const g = game;
      g.startShift(ci, { seed: 11, ...opts });
      for (let i = 0; i < 60 * 3 && g.run.state === 'intro'; i++) g.step(1 / 60, window.__idle);
      const D = g.run.dispatch;
      if (D) {
        for (const o of D.board) {
          g.entities.removeBeacon(o.pin);
          if (o.drone && o.drone.e) g.entities.removeEnemy(o.drone.e);
        }
        D.board.length = 0;
        D.spawnT = 1e9;
      }
      return D;
    };
  });

  // ---------------------------------------------------------------- the race
  const race = await page.evaluate(() => {
    const g = game,
      out = {};
    const courierDist = (a, b) => Math.hypot(b.x - a.x, b.z - a.z) + Math.abs(b.y - a.y) * 0.5;
    for (const ci of [0, 5]) {
      const runs = { good: [], fall: [], slow: [] };
      for (const [kind, k, stall] of [
        ['good', 1, 0],
        ['fall', 1, 10],
        ['slow', 0.75, 0],
      ]) {
        const D = window.__shift(ci),
          p = g.player,
          V = 20 * k,
          home = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
        g.run.strikes = -99; // a late order is a strike; this courier is never sent home
        for (let n = 0; n < 6; n++) {
          D.clock = 300;
          p.pos.set(home.x, home.y, home.z);
          const o = D._newOrder();
          if (!o) continue;
          // two seconds to read the card, then the pickup, then the drop; a fall costs `stall` seconds halfway there
          const t1 = courierDist(home, o.pick) / V,
            t2 = courierDist(o.pick, o.drop) / V,
            T = 2 + t1 + stall + t2;
          const at = (t) => {
            if (t < 2) return home;
            if (t < 2 + t1) {
              const u = (t - 2) / t1;
              return { x: home.x + (o.pick.x - home.x) * u, y: o.pick.y + 10, z: home.z + (o.pick.z - home.z) * u };
            }
            const u = Math.min(1, Math.max(0, (t - 2 - t1 - (t - 2 - t1 > t2 / 2 ? stall : 0)) / t2));
            const lift = u < 1 ? 10 : 6;
            return { x: o.pick.x + (o.drop.x - o.pick.x) * u, y: o.pick.y + (o.drop.y - o.pick.y) * u + lift, z: o.pick.z + (o.drop.z - o.pick.z) * u };
          };
          const dt = 1 / 30;
          let t = 0;
          while (t < T + 60 && (o.state === 'open' || o.state === 'carried')) {
            t += dt;
            const q = at(Math.min(t, T));
            p.pos.set(q.x, q.y, q.z);
            D.update(dt);
          }
          runs[kind].push({
            state: o.state,
            type: o.type,
            T: +T.toFixed(1),
            drone: +o.drone.atDrop.toFixed(1),
            lead: +((o.drone.atDrop - T) / T).toFixed(3),
          });
        }
      }
      out[ci] = runs;
    }
    return out;
  });
  for (const ci of ['0', '5']) {
    const r = race[ci],
      won = (a) => a.filter((x) => x.state === 'done').length,
      leads = r.good.map((x) => x.lead),
      name = ci === '0' ? 'first district' : 'last district';
    const [lo, hi] = ci === '0' ? [0.2, 0.31] : [0.07, 0.15];
    ok(
      r.good.length >= 5 && won(r.good) === r.good.length,
      name + ': a good route wins every order',
      r.good.map((x) => x.state),
    );
    ok(
      leads.every((l) => l >= lo && l <= hi),
      name + ': ...by ' + (ci === '0' ? 'about a quarter' : 'about a tenth') + ' of its time',
      r.good.map((x) => x.type + ' ' + x.lead + ' of ' + x.T + ' s'),
    );
    // the first district forgives a little: one fall eats the whole lead (a coin toss); after that it loses
    if (ci === '0')
      ok(
        r.fall.every((x) => Math.abs(x.lead) < 0.08),
        name + ': one fall on the way eats the whole lead',
        r.fall.map((x) => x.state + ' ' + x.lead),
      );
    else
      ok(
        won(r.fall) <= r.fall.length / 2,
        name + ': one fall on the way loses most orders',
        r.fall.map((x) => x.state + ' ' + x.lead),
      );
    ok(
      won(r.slow) <= r.slow.length / 2,
      name + ': a slow route loses most orders',
      r.slow.map((x) => x.state + ' ' + x.lead),
    );
  }

  // ---------------------------------------------------------------- an order left on the board goes to Halcyon
  const left = await page.evaluate(() => {
    const g = game,
      D = window.__shift(1);
    D.clock = 300;
    const o = D._newOrder();
    let t = 0;
    while (t < 200 && o.state === 'open') {
      t += 1 / 30;
      D.update(1 / 30);
    }
    // it hangs over the door a moment, then takes the package on
    for (let i = 0; i < 60; i++) D.update(1 / 30);
    const cargo = o.drone.e && o.drone.e.cargo ? o.drone.e.cargo.visible : null;
    // the drone carries it on to the drop and goes home
    let t2 = 0;
    while (t2 < 200 && o.drone.e && !o.drone.e.dead) {
      t2 += 1 / 30;
      D.update(1 / 30);
    }
    return {
      state: o.state,
      at: +t.toFixed(1),
      atPick: +o.drone.atPick.toFixed(1),
      lost: D.tally.lost,
      cargo,
      gone: !o.drone.e || o.drone.e.dead,
      strikes: g.run.strikes,
    };
  });
  ok(
    left.state === 'lost' && Math.abs(left.at - left.atPick) < 0.5 && left.lost === 1 && left.strikes === 0,
    'an order left alone goes to its drone when it reaches the door (no strike)',
    left,
  );
  ok(left.cargo === true && left.gone, 'the drone flies the package on and leaves', left);

  // ---------------------------------------------------------------- the bag in the hand
  const bag = await page.evaluate(() => {
    const g = game,
      D = window.__shift(5), // Harlem brings bulky boxes
      p = g.player,
      out = {};
    let o = null;
    for (let i = 0; i < 40 && !o; i++) {
      D.clock = 300;
      const n = D._newOrder();
      if (n && n.type === 'bulky') o = n;
    }
    if (!o) return { none: true };
    p.pos.set(o.pick.x, o.pick.y + 2, o.pick.z);
    D.update(1 / 60);
    g.run.update(1 / 60);
    out.carried = o.state;
    out.carry = { ...p.carry };
    out.speedK = D.speedK;
    let denied = 0;
    p.on('trickDenied', () => denied++);
    p.mode = 'air';
    p.pos.y += 40;
    p.vel.set(0, 0, -20);
    g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: ['trickR'] });
    out.denied = denied;
    out.tricking = !!p.trick;
    return out;
  });
  ok(bag.carried === 'carried' && bag.carry.g > 1 && bag.carry.tricks === false && bag.speedK < 1, 'a bulky box makes the hero heavy and slow', bag);
  ok(bag.denied === 1 && !bag.tricking, '...and no tricks with it in the bag', { denied: bag.denied, tricking: bag.tricking });

  // ---------------------------------------------------------------- the city: wind lanes and gridlock
  const city = await page.evaluate(() => {
    const g = game,
      w = g.world,
      fx = g.fx;
    const P = (lat, lon) => w.project(lat, lon);
    const a = P(40.7644, -73.973),
      b = P(40.7532, -73.9806);
    const down = { x: b.x - a.x, z: b.z - a.z },
      dl = Math.hypot(down.x, down.z);
    down.x /= dl;
    down.z /= dl;
    // east: across the island, the downtown direction turned a quarter
    const c = P(40.758, -73.985),
      e = P(40.758, -73.975),
      east = { x: e.x - c.x, z: e.z - c.z },
      el = Math.hypot(east.x, east.z);
    east.x /= el;
    east.z /= el;
    const mid = P(40.756, -73.981);
    const probe = (re, n = 6) => {
      // at the middle of each block (a segment's own vertices sit on the crossings)
      const segs = w.streets.segs
        .filter((s) => s.type === 1 && s.len > 60 && re.test(s.name || '') && Math.hypot(s.mx - mid.x, s.mz - mid.z) < 1400)
        .slice(0, n);
      return segs.map((s) => {
        const p = { pos: { x: s.mx, y: 20, z: s.mz }, vel: { x: 0, y: 0, z: 0 }, mode: 'air', ext: { x: 0, y: 0, z: 0 } };
        fx._windT = 0;
        fx._findWind(1 / 60, p);
        const W = fx.wind;
        return {
          name: s.name,
          dir: s.dir,
          lane: W.lane,
          down: +(W.x * down.x + W.z * down.z).toFixed(2),
          east: +(W.x * east.x + W.z * east.z).toFixed(2),
          k: +W.k.toFixed(2),
        };
      });
    };
    return {
      fifth: probe(/^5th Ave$/),
      madison: probe(/^Madison Ave$/),
      sixth: probe(/^Ave of the Americas$/),
      seventh: probe(/^7th Ave$/),
      even: probe(/^[EW] (44|46|48)th St$/),
      odd: probe(/^[EW] (45|47)th St$/),
      twoWay: probe(/^W (42nd|57th) St$/),
    };
  });
  const lanes = (list, key, sign) =>
    list.length >= 2 && list.filter((s) => s.lane && Math.sign(s[key]) === sign && Math.abs(s[key]) > 0.6).length >= list.length * 0.8;
  ok(lanes(city.fifth, 'down', 1), 'Fifth Avenue blows downtown, the way its traffic runs', city.fifth);
  ok(lanes(city.madison, 'down', -1), 'Madison Avenue blows uptown', city.madison);
  ok(lanes(city.sixth, 'down', -1) && lanes(city.seventh, 'down', 1), 'Sixth blows uptown and Seventh downtown', { sixth: city.sixth, seventh: city.seventh });
  ok(lanes(city.even, 'east', 1) && lanes(city.odd, 'east', -1), 'even-numbered streets blow east and odd ones west', { even: city.even, odd: city.odd });
  ok(city.twoWay.length >= 2 && city.twoWay.filter((s) => !s.lane).length >= city.twoWay.length * 0.8, 'a two-way street is no lane', city.twoWay);
  ok(
    city.fifth.length && city.even.length && Math.min(...city.fifth.map((s) => s.k)) > Math.max(...city.even.map((s) => s.k)),
    'an avenue lane blows harder than a side street',
    { avenue: city.fifth.map((s) => s.k), street: city.even.map((s) => s.k) },
  );

  const grid = await page.evaluate(() => {
    const g = game,
      p = g.player;
    window.__shift(0);
    const s = g.world.streets.segs.find(
      (q) => q.type === 1 && q.w > 15 && Math.hypot(q.cx - p.pos.x, q.cz - p.pos.z) < 500 && g.world.city.heightAt(q.cx, q.cz) === 0,
    );
    p.reset(s.cx, 0.56, s.cz, 0);
    p.mode = 'ground';
    for (let i = 0; i < 30; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
    return { street: p.stats.runSpeed, base: g.run.baseRunSpeed, mode: p.mode, y: +p.pos.y.toFixed(2) };
  });
  ok(grid.street < grid.base * 0.75, 'down on the street a shift wades through gridlock', grid);

  // ---------------------------------------------------------------- the showdown
  const sd = await page.evaluate(() => {
    const g = game,
      out = {};
    const play = (win) => {
      g.startShift(0, { showdown: true, seed: 5 });
      const r = g.run,
        S = r.showdown,
        p = g.player;
      let t = 0;
      while (t < 400 && !r.over) {
        t += 1 / 30;
        if (win && r.state === 'race' && S.count <= 0 && S.stops[S.live]) {
          const st = S.stops[S.live];
          // a little behind the flagship's pace would lose; teleporting there the moment it opens wins
          p.pos.set(st.x, st.y + 4, st.z);
        }
        r.update(1 / 30);
        if (r.showdown && r.showdown.done && !r.over) break;
      }
      for (let i = 0; i < 30 && !r.over; i++) r.update(1 / 30);
      return {
        over: r.over,
        victory: r.result && r.result.victory,
        mine: S.mine,
        theirs: S.theirs,
        K: S.K,
        need: S.need,
        freed: g.save.data.chapters.midtown.freed,
      };
    };
    g.save.data.chapters.midtown = { stars: 0, best: 0, clears: 0, H: 9, A: 1, shifts: 2, freed: false };
    out.lose = play(false);
    g.toHub();
    g.save.data.chapters.midtown = { stars: 0, best: 0, clears: 0, H: 9, A: 1, shifts: 2, freed: false };
    out.win = play(true);
    out.chelsea = g.save.chapterUnlocked(1);
    out.rosa = !!g.save.data.suits.rosa;
    g.toHub();
    return out;
  });
  ok(sd.lose.over && !sd.lose.victory && sd.lose.theirs >= sd.lose.need && !sd.lose.freed, 'a showdown the flagship wins leaves the district held', sd.lose);
  ok(sd.win.over && sd.win.victory && sd.win.mine >= sd.win.need && sd.win.freed, 'taking most of the stops frees the district', sd.win);
  ok(sd.chelsea && sd.rosa, 'freeing Midtown opens Chelsea and Rosa joins', { chelsea: sd.chelsea, rosa: sd.rosa });

  ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
