// The dispatch shift's rules, measured in the real game: the race against Halcyon's drones, the city's wind lanes
// and gridlock, how the bag flies, and the showdown.  Pure numbers (crack odds, spill, the campaign's share) are in
// unit.mjs; the whole shift from the opening panels to the report is shiftflow.js; a bot playing one is shift.js.
//
// The race is checked with a kinematic courier: from the pickup it covers the crow-flies way to the door at a set speed
// while the real drone flies its own way there, so the margins are the game's own and not a bot's.  The targets, beside
// the pace the district's drones are set to (src/game/dispatch.js DRONE):
//   a sixth quicker than the drone wins every order, and by a few seconds, not half a minute
//   one fall on the way (eight seconds lost) loses most of them
//   a quarter slower than the drone loses every one, with the drone in sight for most of the way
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
      g.save.data.streak = opts.streak || 0; // (it carries over from shift to shift,
      g.save.data.ease = opts.ease || 0; // and so do the drones a losing run has slowed)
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
    // an order picked up, and its drone away: the race is on, with the courier over the pickup
    window.__race = (D, secs = 1.5, up = 40) => {
      const g = game,
        o = D._newOrder();
      D.board.splice(D.board.indexOf(o), 1);
      g.entities.removeBeacon(o.pin);
      D._take(o);
      g.player.reset(o.pick.x, o.pick.y + up, o.pick.z, 0);
      g.player.mode = 'air';
      for (let k = 0; k < secs * 60; k++) g.step(1 / 60, window.__idle);
      return o;
    };
  });

  // ---------------------------------------------------------------- the race
  const race = await page.evaluate(async () => {
    const g = game,
      out = {},
      { DRONE } = await import('/src/game/dispatch.js'),
      { asFlown: crow } = await import('/src/game/racer.js');
    for (const ci of [0, 5]) {
      const runs = { good: [], fall: [], down: [], slow: [] };
      for (const [kind, k, stall] of [
        ['good', 1.17, 0],
        ['fall', 1.17, 8],
        ['down', 1.17, 14],
        ['slow', 0.75, 0],
      ]) {
        const D = window.__shift(ci),
          p = g.player,
          V = DRONE.v[ci] * k, // (beside the drone it is up against: a box as heavy as Harlem's has a slower one)
          home = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
        g.run.offerDraft = () => false;
        D.events = [];
        for (let n = 0; n < 6; n++) {
          D.clock = 300;
          D.streak = D.ease = D.tally.delivered = 0; // each from the start of a streak, against drones no loss has slowed, and no aces
          p.pos.set(home.x, home.y + 60, home.z);
          for (const q of [...D.board]) D._drop(q);
          D.spawnT = 1e9; // (one order at a time: the next would come up ahead, and be flown through)
          const o = D._newOrder();
          if (!o) continue;
          for (let i = 0; i < 60; i++) D.update(1 / 30);
          const waits = o.state === 'open' && o.drone.phase === 'hover';
          const A = { x: o.pick.x, y: o.pick.y + 10, z: o.pick.z },
            dt = 1 / 30,
            T = crow(o.pick, o.drop) / (V * o.def.drone) + o.wall + stall; // (it flies through walls, so it is charged for them as a courier would be)
          let t = 0,
            seen = 0,
            raced = 0,
            lead = null;
          p.pos.set(A.x, A.y, A.z);
          D.update(dt);
          while (t < T + 60 && o.state === 'carried') {
            t += dt;
            const half = (T - stall) / 2,
              u = Math.min(1, (t < half ? t : Math.max(half, t - stall)) / (T - stall)),
              going = u < 1 && !(t > half && t < half + stall);
            p.pos.set(A.x + (o.drop.x - A.x) * u, A.y + (o.drop.y + 6 - A.y) * u, A.z + (o.drop.z - A.z) * u);
            p.vel.set(going ? (o.drop.x - o.pick.x) / (T - stall) : 0, 0, going ? (o.drop.z - o.pick.z) / (T - stall) : 0);
            raced++;
            const d = o.drone.pos;
            if (Math.hypot(d.x - p.pos.x, d.y - p.pos.y, d.z - p.pos.z) < 130) seen++;
            lead = Math.max(0, o.drone.gauge(p.pos));
            D.spawnT = 1e9;
            D.update(dt);
          }
          runs[kind].push({
            state: o.state,
            type: o.type,
            waits,
            T: +T.toFixed(1),
            lead: +(o.state === 'done' ? lead : t - T).toFixed(1),
            seen: +(seen / raced).toFixed(2),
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
      name = ci === '0' ? 'first district' : 'last district',
      sum = (a) => a.map((x) => x.state + ' ' + x.type + ' ' + x.lead + ' of ' + x.T + ' s, seen ' + x.seen);
    ok(
      [...r.good, ...r.slow].every((x) => x.waits),
      name + ': the drone waits at the pickup until the order is taken',
    );
    ok(r.good.length >= 5 && won(r.good) === r.good.length, name + ': a courier a sixth quicker than the drone wins every order', sum(r.good));
    ok(
      r.good.every((x) => x.lead > 1 && x.lead < 13),
      name + ': ...by seconds, not by half a minute',
      r.good.map((x) => x.lead),
    );
    const mid = (a) => a.map((x) => x.lead).sort((x, y) => x - y)[a.length >> 1];
    ok(
      mid(r.fall) < 1.6 && r.fall.every((x) => Math.abs(x.lead) < 4) && mid(r.fall) < mid(r.good) / 2,
      name + ': one fall on the way makes it a photo finish, either way',
      sum(r.fall),
    );
    ok(won(r.down) <= 1, name + ': ...and a long one loses it', sum(r.down));
    ok(won(r.slow) === 0, name + ': a courier a quarter slower than the drone loses every order', sum(r.slow));
    const seen = [...r.good, ...r.slow].map((x) => x.seen).sort((a, b) => a - b);
    ok(seen[seen.length >> 1] > 0.6, name + ': the drone is close by for most of the race', seen);
  }

  // ---------------------------------------------------------------- a building in front of the door is in the race's time
  const way = await page.evaluate(async () => {
    const g = game,
      { city, streets } = g.world,
      { inTheWay, wallOn, Approach } = await import('/src/game/approach.js'),
      { CLIMB, Racer, asFlown } = await import('/src/game/racer.js'),
      out = { open: 0, shut: 0, bad: [], jump: 0, long: [], level: [] };
    // from a street on one side of a block to a street on the other, all over Midtown
    const c = g.world.project(40.755, -73.984);
    let sd = 7;
    const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 160; i++) {
      const s = streets.nearest(c.x + (rnd() - 0.5) * 1200, c.z + (rnd() - 0.5) * 1200, 200),
        e = s && streets.nearest(s.x + (rnd() - 0.5) * 800, s.z + (rnd() - 0.5) * 800, 120);
      if (!e || Math.hypot(e.x - s.x, e.z - s.z) < 180) continue;
      const a = { x: s.x, y: 1, z: s.z },
        b = { x: e.x, y: 1, z: e.z },
        l = Math.hypot(b.x - a.x, b.z - a.z),
        near = { x: b.x + ((a.x - b.x) * 90) / l, y: 20, z: b.z + ((a.z - b.z) * 90) / l };
      if (city.heightAt(near.x, near.z) < 3) {
        const cost = inTheWay(g.world, near, b);
        let top = 0;
        for (let k = 0; k < 40; k++) top = Math.max(top, city.heightAt(near.x + ((b.x - near.x) * k) / 40, near.z + ((b.z - near.z) * k) / 40));
        cost ? out.shut++ : out.open++;
        if (cost > 9 || cost > Math.max(0, top - 20) / CLIMB + 1 || (top < 3 && cost)) out.bad.push([cost, top]);
      }
      // the drone is given what the building is worth, and a courier as good as it is still starts level
      const wall = wallOn(g.world, a, b),
        r0 = new Racer(g.world, a, b, 20),
        r = new Racer(g.world, a, b, 20 + wall, { wall });
      out.long.push(Math.abs(r.eta - r0.eta - wall));
      out.level.push(Math.abs(r.gauge(a)));
      // and the number slides as they come in: it never jumps
      const w = new Approach(g.world);
      let was = null;
      for (let u = 0; u < 1; u += 25 / 60 / l) {
        const n = w.update(
          1 / 60,
          { x: a.x + (b.x - a.x) * u, y: Math.max(12, city.heightAt(a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u) + 2), z: a.z + (b.z - a.z) * u },
          b,
          wall,
        );
        if (was !== null) out.jump = Math.max(out.jump, Math.abs(n - was));
        was = n;
      }
    }
    out.long = Math.max(...out.long);
    out.level = Math.max(...out.level);
    return out;
  });
  ok(
    way.open > 8 && way.shut > 8 && !way.bad.length,
    'a building in front of the door costs what it takes to get over or round it, and an open door nothing',
    way,
  );
  ok(way.long < 0.01 && way.level < 0.01, 'the drone is given that much longer, and a courier as good as it is starts level', [way.long, way.level]);
  ok(way.jump < 0.5, 'the number slides as they come in', way.jump);

  // ---------------------------------------------------------------- the streak, and what is bet on an ace
  const heat = await page.evaluate(async () => {
    const g = game,
      D = window.__shift(1),
      r = g.run,
      out = {},
      { HEAT, EASE, heatPay } = await import('/src/game/dispatch.js');
    r.offerDraft = () => false;
    D.events = [];
    const take = () => {
        D.clock = 300;
        D.tally.delivered = 0;
        const o = D._newOrder();
        D.board.splice(D.board.indexOf(o), 1);
        g.entities.removeBeacon(o.pin);
        D._take(o);
        return o;
      },
      win = () => D._deliver(take());
    const o = take(),
      v0 = D._pace(o) / o.def.drone,
      q0 = D.quote(o).pay;
    D.streak = 4;
    out.speed = +(D._pace(o) / o.def.drone / v0).toFixed(3);
    out.pay = +(D.quote(o).pay / q0).toFixed(3);
    out.want = [1 + 4 * HEAT.speed, heatPay(4)].map((v) => +v.toFixed(3));
    D._fail(o, 'late');
    g.hud.update(1 / 60);
    const said = document.querySelector('#dispatch.lost')?.textContent || '';
    out.lost = [D.streak, r.over, D.overtime, /Streak 4 to 2/.test(said) && said.includes('×1.2')];
    D.grudge = 0; // (its drone's coming back for the rest of the streak is another matter: further down)
    out.curve = [2, 4, 8, 12, 20].map((n) => +heatPay(n).toFixed(2));
    out.plain = [Math.round(r.coins), D.tally.staked];
    // a win by a clear few seconds is worth two, a close one one
    const by = (lead) => {
      const q = take(),
        s = D.streak;
      q.drone.gauge = () => lead;
      D._deliver(q);
      return D.streak - s;
    };
    D.streak = 0;
    out.clear = [by(HEAT.clear + 0.5), by(HEAT.clear - 0.5), by(HEAT.street + 0.5)];
    // an ace is a bet: what it would pay comes out of the shift's pay when it is lost, but never more than a third of it
    const bet = (coins) => {
      r.coins = coins;
      D.streak = 7;
      D.clock = 300;
      const q = D._newOrder();
      q.ace = true;
      q.pay *= 2;
      const sum = D.stakeOf(q),
        pays = Math.round(Math.min(D.quote(q).pay, coins / 3));
      D.board.splice(D.board.indexOf(q), 1);
      g.entities.removeBeacon(q.pin);
      D._take(q);
      r.tier = 5; // (what it pays goes up with the Flow; what is bet on it does not)
      const fixed = D.stakeOf(q);
      r.tier = 1;
      D._fail(q, 'late');
      return [sum === pays && fixed === sum, Math.round(coins - r.coins) === sum, D.streak];
    };
    out.bet = [bet(5000), bet(10)];
    r.coins = 0;
    // with no streak to lose, losing slows the drones instead, for the same pay; a win takes a notch of it back
    D.streak = D.ease = 0;
    const e = take();
    (e.size = ''), (e.grudge = 0); // (an order like any other: neither a short one nor a rematch)
    const ev = D._pace(e),
      ep = D._heatK();
    D._fail(e, 'late');
    D._fail(take(), 'late');
    out.ease = [D.ease, +(D._pace(e) / ev).toFixed(3), +(D._heatK() / ep).toFixed(3), 1 - 2 * EASE.speed];
    win();
    out.ease.push(D.ease);
    for (let i = 0; i < 9; i++) D.streak = 0, D._fail(take(), 'late'); // prettier-ignore
    out.most = [D.ease, EASE.max];
    out.open = [r.over, D.overtime]; // (however many are lost, the shift goes on until the clock runs out)
    D.ease = 0;
    // an order nobody takes costs nothing
    D.streak = 4;
    const n = D._newOrder();
    D._drop(n);
    out.quiet = [n.state, D.streak, D.board.includes(n)];
    for (let i = 0; i < 60 * 5; i++) D.update(1 / 60);
    out.home = !n.drone.e || n.drone.e.dead;
    return out;
  });
  ok(heat.speed === heat.want[0] && heat.pay === heat.want[1], 'a streak brings quicker drones and better pay', heat);
  ok(heat.lost[0] === 2 && !heat.lost[1] && !heat.lost[2] && heat.lost[3] && !heat.plain[1], 'a race lost costs half the streak, says so, and nothing else', [
    heat.lost,
    heat.plain,
  ]);
  ok(heat.clear.join() === '2,1,3', 'a clear win counts twice toward the streak, and a runaway one three times', heat.clear);
  ok(
    heat.bet.every((b) => b[0] && b[1] && b[2] === 3),
    'an ace is a bet: what it pays, on its sign from the start, comes out of the pay when it is lost, and never more than a third of it',
    heat.bet,
  );
  ok(
    heat.ease[0] === 2 && heat.ease[1] === heat.ease[3] && heat.ease[2] === 1 && heat.ease[4] === 1 && heat.most[0] === heat.most[1],
    'with no streak to lose, a loss slows the drones for the same pay, to a limit, and a win takes it back',
    [heat.ease, heat.most],
  );
  ok(!heat.open[0] && !heat.open[1], 'no number of losses closes a shift early', heat.open);
  ok(heat.quiet[0] === 'closed' && heat.quiet[1] === 4 && !heat.quiet[2] && heat.home, 'an order let go costs nothing, and its drone goes home', heat);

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

  // ---------------------------------------------------------------- knocking the drones about, and the shift's surprises
  const kn = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      out = {},
      idle = { hold: false, steer: 0, lift: 0, events: [] };
    const step = (s, inp = idle) => {
      for (let i = 0; i < s * 60; i++) g.step(1 / 60, inp);
    };
    // through a drone at speed, with a boost or without one
    const ram = (d, boost = true) => {
      p.reset(d.pos.x - 2.5, d.pos.y, d.pos.z, 0);
      p.mode = 'air';
      p.vel.set(26, 0, 0);
      if (boost) g.run.knocker.dashed();
      step(0.15);
    };
    let D = window.__shift(0);
    D.events = [];
    let o = window.__race(D);
    ram(o.drone, false);
    out.brush = [!!o.drone.hit, D.tally.knocks];
    const eta0 = o.drone.eta,
      at0 = o.t,
      worth = D._worth(o, true);
    ram(o.drone);
    out.knock = {
      hit: !!o.drone.hit,
      worth,
      cost: +(o.drone.eta - (eta0 - (o.t - at0))).toFixed(1),
      up: p.vel.y > 0,
      knocks: D.tally.knocks,
      hop: g.run.stat.knocks,
    };
    // it is hit once, and when it wins it is at the door it wins at
    out.again = D._targets().length;
    for (let i = 0; i < 60 * 90 && o.state === 'carried'; i++) g.step(1 / 60, idle);
    out.there = [o.state, Math.round(Math.hypot(o.drone.pos.x - o.drop.x, o.drone.pos.z - o.drop.z))];

    // behind a drone, on whichever side of it there is nothing in the way (once it is somewhere there is)
    const behind = (far, under) => {
      const q = o.drone.pos,
        open = (h) =>
          [0, -0.25, 0.25].every((w) => !g.world.city.raycast(q.x, q.y - under, q.z, Math.sin(h + w), 0, Math.cos(h + w), far + 6, {}, false)) &&
          g.world.city.heightAt(q.x + Math.sin(h) * far, q.z + Math.cos(h) * far) < q.y - under - 3,
        round = Array.from({ length: 24 }, (_, k) => (k * Math.PI) / 12);
      let a;
      for (let i = 0; i < 100 && (a = round.find(open)) === undefined; i++) {
        p.reset(q.x, q.y + 40, q.z, 0);
        p.mode = 'air';
        o.drone.down = 0;
        step(0.1);
      }
      a ||= 0;
      p.reset(q.x + Math.sin(a) * far, q.y - under, q.z + Math.cos(a) * far, a);
      p.mode = 'air';
      p.vel.set(-Math.sin(a) * 14, 0, -Math.cos(a) * 14);
    };
    // a boost goes for a drone in front of the hero
    D = window.__shift(0);
    D.events = [];
    o = window.__race(D);
    behind(22, 9);
    p.dash = 1;
    step(0.1);
    out.sign = !!p.knockAt && g.cues && g.cues.cur ? g.cues.cur.id : !!p.knockAt;
    // (what it would cost the drone stands on it, and is said)
    const cue = g.cues._pick(0.1, false);
    g.hud.project = (x, y, z, to) => ((to.x = to.y = 300), true);
    g.hud._cue(1 / 60, cue, p);
    delete g.hud.project;
    out.ring = [D._worth(o, p.knockFull), g.hud.cueMark.textContent, cue?.items[0]?.[1]];
    g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: ['boost'] });
    // (a thumb held down all the way there catches no line until it lands)
    out.held = p.homing;
    for (let i = 0; i < 60 && !o.drone.hit; i++) {
      g.step(1 / 60, { hold: true, steer: 0, lift: 0, events: [] });
      if (!o.drone.hit && p.mode !== 'air') out.held = p.mode;
    }
    out.boost = !!o.drone.hit;
    // a boost out of the Flow is as good as one with a charge
    D = window.__shift(0);
    D.events = [];
    o = window.__race(D);
    behind(22, 9);
    p.dash = 0;
    g.run.flow = 90;
    step(0.1);
    out.burn = !!p.knockAt;
    out.burnSign = [];
    // ...and only that knocks one down a second time
    const again = (dash, flow) => {
      behind(20, 3);
      p.dash = dash;
      g.run.flow = flow;
      o.drone.down = 0; // (flying again)
      o.drone.brace(0);
      step(0.2); // (it looks round for one ten times a second)
      out.burnSign.push(g.cues._pick(0.1, false)?.id || '');
      const eta = o.drone.eta,
        downs = o.drone.downs || 0;
      g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: ['boost'] });
      for (let i = 0; i < 60 && (o.drone.downs || 0) === downs; i++) g.step(1 / 60, idle);
      return [(o.drone.downs || 0) - downs, o.drone.eta - eta > 0.5, Math.round(g.run.flow)];
    };
    out.twice = [again(0, 90), again(1, 90), again(0, 90)];
    out.charge = p.dash; // (the second one was not paid for with the boost in hand)
    // the first goes out of the boost in hand; then a race well won is not one to spend Flow on without being asked, and one that is close is
    D = window.__shift(0);
    D.events = [];
    o = window.__race(D);
    out.dear = [again(1, 90)];
    o.drone.left += 60;
    out.dear.push(again(1, 90));
    o.drone.left -= 60;
    out.dear.push(again(1, 5), again(1, 90)); // (nor is there any to be had without the Flow for it)

    // Halcyon's network down: every drone stops, and the race with it
    D = window.__shift(0);
    D.events = [];
    out.idle = D._event('blackout'); // nobody racing: it waits for somebody to be
    o = window.__race(D);
    const was = { ...o.drone.pos },
      e0 = o.drone.eta,
      l0 = o.drone.left;
    D._event('blackout');
    step(5);
    out.dark = { moved: Math.hypot(o.drone.pos.x - was.x, o.drone.pos.z - was.z), eta: o.drone.eta - e0 };
    step(4);
    out.back = D.dark === 0 && o.drone.left < l0;

    // a priority order pays three times over
    const { FARE } = await import('/src/game/dispatch.js');
    const pr = D._event('priority') && D.board.find((q) => q.priority);
    out.priority = pr ? +(pr.pay / ((pr.def.pay + FARE.metre * pr.dist) * (pr.sky ? FARE.sky : 1))).toFixed(2) : 0;

    // the payroll drone runs down a street, and pays when it is brought down
    D = window.__shift(0);
    D.events = [];
    out.sent = D._event('payroll');
    if (out.sent) {
      const q = D.payroll,
        from = { ...q.pos };
      step(4);
      out.ran = Math.round(Math.hypot(q.pos.x - from.x, q.pos.z - from.z));
      const coins = g.run.coins;
      ram(q);
      out.paid = [D.payroll === null, Math.round(g.run.coins - coins)];
    }
    // each shift has two of the three, the same for the same seed; a first shift has none
    const deck = (seed) => {
      g.startShift(0, { seed });
      return g.run.dispatch.events.map((e) => e.kind).join();
    };
    out.decks = [deck(5), deck(5), deck(6), deck(7), deck(8)];
    const n = g.save.data.stats.shifts;
    g.save.data.stats.shifts = 0;
    out.first = deck(5);
    g.save.data.stats.shifts = n;
    return out;
  });
  ok(!kn.brush[0] && !kn.brush[1], 'brushing past a drone does nothing', kn.brush);
  ok(
    kn.knock.hit && kn.knock.worth >= 2 && Math.abs(kn.knock.cost - kn.knock.worth) < 0.4 && kn.knock.up && kn.knock.knocks === 1,
    'a boost into one knocks it back for good by what it is worth just then, and bounces the hero up',
    kn.knock,
  );
  ok(kn.again === 0, '...once an order', kn.again);
  ok(kn.twice.map((q) => q[0]).join() === '1,1,0' && kn.twice[0][1] && kn.twice[1][1] && kn.twice[1][2] < 90, '...and once more for some of the Flow', [
    kn.twice,
    kn.charge,
  ]);
  ok(
    kn.dear.map((q) => q[0]).join() === '1,0,0,1' && kn.dear[0][2] > 85 && kn.dear[3][2] < 80,
    '...with a boost in hand or without, but not in a race that is as good as won, nor with no Flow for it',
    kn.dear,
  );
  const sign = kn.burnSign.map((s) => s.replace('full', ''));
  ok(
    sign.slice(0, 2).join() === 'burn,burn' && sign[2] !== 'burn' && sign[3] === 'knock' && sign[6] === 'burn' && !/knock|burn/.test(sign[4] + sign[5]),
    '...which the sign says',
    kn.burnSign,
  );
  ok(kn.there[0] !== 'carried' && kn.there[1] < 12, 'a drone that wins is at the door when it does', kn.there);
  ok(kn.burn, '...and so does one burned out of the Flow', kn.burn);
  ok(
    kn.ring[0] > 0 && kn.ring[1] === '+' + kn.ring[0] && kn.ring[2] === 'BOOST: IT LOSES ' + kn.ring[0] + ' S',
    '...and what a hit would cost it stands on it',
    kn.ring,
  );
  ok(kn.idle === false, 'the network does not go down with nobody racing', kn.idle);
  ok(kn.sign && kn.boost && kn.held === true, 'a boost goes for the drone in front of you, and no line is caught on the way', {
    sign: kn.sign,
    hit: kn.boost,
    held: kn.held,
  });
  ok(kn.dark.moved < 0.01 && Math.abs(kn.dark.eta) < 0.01 && kn.back, 'a blackout stops every drone and its clock, then lets them go', kn.dark);
  ok(kn.priority === 3, 'a priority order pays three times over', kn.priority);
  ok(kn.sent && kn.ran > 25 && kn.paid[0] && kn.paid[1] >= 45, 'the payroll drone runs, and pays when it is caught', { ran: kn.ran, paid: kn.paid });
  ok(
    kn.decks[0] === kn.decks[1] && kn.decks[0].split(',').length === 2 && new Set(kn.decks).size > 1 && kn.first === '',
    'two surprises a shift, from its seed, and none on a first',
    {
      decks: kn.decks,
    },
  );

  // ---------------------------------------------------------------- the lunge: a drone being beaten comes for you
  const lg = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      out = {},
      { LUNGE } = await import('/src/game/lunge.js');
    const flick = (ev) => ({ hold: false, steer: 0, lift: 0, events: ev ? [ev] : [] });
    // a race the courier is ahead in, half way there, hanging in the air with the drone at their shoulder
    const lead = (secs = 4, opts = {}) => {
      const D = window.__shift(0, opts);
      D.events = [];
      const o = window.__race(D, 0.5),
        d = o.drone;
      // (half way, or as near to it as there is nothing standing)
      const dx = o.drop.x - o.pick.x,
        dz = o.drop.z - o.pick.z,
        l = Math.hypot(dx, dz);
      let at = null;
      for (let k = 0; k < 90 && !at; k++) {
        const u = 0.5 + ((k % 5) - 2) * 0.03,
          side = Math.ceil(((k / 5) | 0) / 2) * (((k / 5) | 0) % 2 ? 8 : -8),
          x = o.pick.x + dx * u - (dz / l) * side,
          z = o.pick.z + dz * u + (dx / l) * side;
        if (g.world.city.maxHeightNear(x, z, 9) < 80 && g.world.city.maxHeightNear(x + (dx / l) * 25, z + (dz / l) * 25, 9) < 80) at = { x, z };
      }
      p.reset(at.x, 90, at.z, Math.atan2(-dx, -dz));
      g.slowT = 0;
      Object.assign(d.pos, { x: p.pos.x - p.fx * 6, y: 90, z: p.pos.z - p.fz * 6 });
      const hang = (ev) => {
        p.mode = 'air';
        p.pos.y = 90;
        p.vel.set(p.fx * 8, 0, p.fz * 8);
        g.slowT = 0;
        g.step(1 / 60, flick(ev));
      };
      hang();
      d.left += secs - d.margin;
      return { D, o, d, hang };
    };
    // until it is winding up
    const wait = (q, most = 8) => {
      for (let i = 0; i < 60 * most && !g.run.lunge.on; i++) q.hang(), (q.d.left = Math.max(q.d.left, q.d.time * 0.45));
      return !!g.run.lunge.on;
    };
    // nobody gets out of its way
    let q = lead();
    out.came = wait(q);
    for (let i = 0; i < 6; i++) g.cues.update(1 / 60, false);
    out.cue = g.cues.cur?.id;
    let flow = (g.run.flow = 50),
      left = q.d.left;
    let t = 0;
    for (; t < 60 * 3 && g.run.lunge.on; t++) q.hang();
    out.hit = [+(left - q.d.left - t / 60).toFixed(1), g.run.flow < flow - 5, +(t / 60).toFixed(2)];
    for (let i = 0; i < 60 * 8; i++) q.hang(), (q.d.left = Math.max(q.d.left, q.d.time * 0.45));
    out.once = q.d.lunges;
    // any flick gets out of it, and one at the last moment is worth more
    for (const [key, ev, at] of [
      ['early', 'trickL', 0.2],
      ['dive', 'dive', 0.3],
      ['late', 'trickR', LUNGE.wind - 0.2],
    ]) {
      q = lead();
      if (!wait(q)) continue;
      for (let i = 0; i < at * 60; i++) q.hang();
      left = q.d.left;
      q.hang(ev);
      out[key] = [+(q.d.left - left).toFixed(1), g.run.lunge.on === null, g.run.stat.dodges];
    }
    // a boost with the drone picked out is a knock and not a dodge
    q = lead();
    if (wait(q)) {
      g.run.knocker.lock = { key: q.o.id, pos: q.d.pos, r: 2, knock() {}, brace() {} };
      q.hang('boost');
      out.boost = [g.run.lunge.on === null, g.run.stat.dodges || 0];
    }
    // it does not come when it is winning, or well beaten, or in the first races of a first shift
    out.never = [-2, 14].map((m) => ((q = lead(m)), wait(q, 4)));
    const n = g.save.data.stats.shifts;
    g.save.data.stats.shifts = 0;
    q = lead();
    out.never.push(wait(q, 4));
    g.save.data.stats.shifts = n;
    g.toHub();
    return out;
  });
  ok(lg.came && lg.cue === 'dodge', 'a drone being beaten winds up to cut across, and the sign says to flick', [lg.came, lg.cue]);
  ok(Math.abs(lg.hit[0] - 2) < 0.3 && lg.hit[1] && lg.hit[2] > 1 && lg.once === 1, '...it gains two seconds and takes some Flow if nobody does, once a race', [
    ...lg.hit,
    lg.once,
  ]);
  ok(
    lg.early && Math.abs(lg.early[0] - 1) < 0.1 && lg.early[1] && lg.dive && Math.abs(lg.dive[0] - 1) < 0.1 && lg.late && Math.abs(lg.late[0] - 2.5) < 0.1,
    '...and loses time to any flick, most of all to a late one',
    { early: lg.early, dive: lg.dive, late: lg.late },
  );
  ok(lg.boost && lg.boost[0] && lg.boost[1] === 0, '...but a boost straight at it is a knock', lg.boost);
  ok(!lg.never.some(Boolean), 'it does not come when it is winning, well beaten, or new to the courier', lg.never);

  // ---------------------------------------------------------------- with nothing in the bag, the pin flown at is the one gone for
  const aim = await page.evaluate(() => {
    const g = game,
      p = g.player,
      D = window.__shift(0),
      out = {};
    D.events = [];
    for (let i = 0; i < 40 && D.board.length < 2; i++) D._newOrder();
    const [a, b] = D.board;
    if (!b) return out;
    // one on either hand
    const c = { x: p.pos.x, z: p.pos.z };
    Object.assign(a.pick, { x: c.x + 150, z: c.z });
    Object.assign(b.pick, { x: c.x, z: c.z + 170 });
    const fly = (q, secs) => {
      for (let i = 0; i < secs * 60; i++) {
        const l = Math.hypot(q.pick.x - c.x, q.pick.z - c.z);
        p.reset(c.x, 120, c.z, 0);
        p.mode = 'air';
        p.vel.set(((q.pick.x - c.x) / l) * 15, 0, ((q.pick.z - c.z) / l) * 15);
        g.step(1 / 60, window.__idle);
        g.slowT = 0;
      }
      return D.focused === q;
    };
    D.focusId = a.id;
    out.glance = fly(b, 0.2);
    out.held = fly(b, 0.6);
    out.back = fly(a, 0.6);
    // a card tapped is not undone by a look the other way
    D.focus(b.id);
    out.tap = fly(a, 1.5) === false;
    // each of them has its price at its pin
    out.offers = [a, b].map((q) => g.hud.dsp._offer(D, q, null).up);
    out.quotes = [a, b].map((q) => String(Math.round(D.quote(q).pay)));
    g.toHub();
    return out;
  });
  ok(aim.glance === false && aim.held && aim.back && aim.tap, 'with nothing in the bag, the pin flown at for a moment is the one gone for', aim);
  ok(aim.offers && aim.offers.every((q, i) => q.includes(aim.quotes[i])), '...and each has what it pays over it', [aim.offers, aim.quotes]);

  // ---------------------------------------------------------------- the first race of all is flown side by side, lesson or no lesson
  const side = await page.evaluate(() => {
    const g = game,
      d = g.save.data,
      n = d.stats.shifts,
      out = [];
    for (const shifts of [0, 1]) {
      d.stats.shifts = shifts;
      g.startShift(0, { seed: 3 });
      for (let i = 0; i < 60 * 3 && g.run.state === 'intro'; i++) g.step(1 / 60, window.__idle);
      out.push([g.run.dispatch.lead, g.run.dispatch.board.length]);
    }
    d.stats.shifts = n;
    g.toHub();
    return out;
  });
  ok(JSON.stringify(side) === '[[true,1],[false,2]]', 'a first shift opens with the race flown side by side, though the lesson was had somewhere else', side);

  // ---------------------------------------------------------------- a first shift: parcels first, one order up at a time, then hot food
  const diet = await page.evaluate(() => {
    const g = game,
      n = g.save.data.stats.shifts;
    g.save.data.stats.shifts = 0;
    const seen = [[], []];
    for (let seed = 1; seed < 9; seed++) {
      g.startShift(0, { seed });
      const D = g.run.dispatch;
      for (let i = 0; i < 60 * 3 && g.run.state === 'intro'; i++) g.step(1 / 60, window.__idle);
      for (const [k, strip] of [
        [0, []],
        [1, ['d', 'd', 'x', 'd']],
      ]) {
        D.tally.strip = strip;
        D.lead = !strip.length; // (the first race of all is over by the second order)
        for (let i = 0; i < 4; i++) {
          const o = D._newOrder();
          if (o) seen[k].push(o.type), D._drop(o);
        }
      }
    }
    g.save.data.stats.shifts = n;
    g.toHub();
    return seen.map((s) => [...new Set(s)].sort().join());
  });
  ok(diet[0] === 'parcel' && diet[1] === 'hot,parcel', 'a first shift carries parcels, and then hot food as well', diet);

  // ---------------------------------------------------------------- nothing is taken from anybody who did not ask for it, and nothing dealt again for free
  const fair2 = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      d = g.save.data,
      out = {},
      { rulesOffered, recordShift, district } = await import('/src/game/campaign.js'),
      { streetRule } = await import('/src/game/dispatch.js');
    const was = JSON.stringify([d.chapters, d.streak, d.ease, d.coins, d.daily, d.stats]);
    // a press flying away from an order's pickup is not a line back to it; flying at it, it is, but never to an ace's (a bet is not made
    // with a thumb held down for the next wall), save for the last call, which costs nothing
    let D = window.__shift(0);
    D.events = [];
    D.tally.delivered = 5;
    let o = D._newOrder();
    o.ace = true;
    D.focusId = o.id;
    const by = (dir) => {
      p.reset(o.pick.x, o.pick.y + 24, o.pick.z + 26, 0);
      p.mode = 'air';
      for (let i = 0; i < 12; i++) {
        p.vel.set(0, 2, 14 * dir);
        g.step(1 / 60, window.__idle);
      }
      return !!p.doorFor;
    };
    const ace = by(-1);
    o.ace = false;
    out.away = [by(1), by(-1), ace];
    o.ace = o.last = true;
    out.away.push(by(-1));
    o.last = false;
    // a drone picked out, no boost left, a jump to spare and the Flow for it: the flick goes for the drone
    p.reset(p.pos.x, 90, p.pos.z, 0);
    p.mode = 'air';
    p.dash = 0;
    p.jumpsLeft = 1;
    g.run.flow = 60;
    p.knockAt = { x: p.pos.x, y: 90, z: p.pos.z - 20 };
    const did = [];
    const offs = [p.on('dash', () => did.push('dash')), p.on('jump', () => did.push('jump'))];
    g.run.knocker.lock = { key: 'x', pos: p.knockAt, r: 2, knock() {}, brace() {} };
    p._intent('boost', { hold: false });
    for (const off of offs) off();
    out.boost = did.join();
    // ...and with none in front of them the Flow is kept: it buys nothing else, but for Hot Wire
    const dry = (hot) => {
      p.reset(p.pos.x, 90, p.pos.z, 0);
      p.mode = 'air';
      p.dash = p.jumpsLeft = 0;
      p.knockAt = g.run.knocker.lock = g.run.knocker.home = null; // (the last boost is over)
      g.run.mods.hotwire = hot;
      g.run.flow = 60;
      p._intent('boost', { hold: false });
      return Math.round(g.run.flow);
    };
    out.dry = [dry(0), dry(1)];
    g.run.mods.hotwire = 0;
    // the river: put back where they last had dry land under them, not where they last stood on it
    const at = g.run.lastSafe.clone();
    p.reset(at.x, 320, at.z, 0); // (over whatever stands on the way there)
    for (let i = 0; i < 60 * 6; i++) {
      p.mode = 'air';
      p.pos.y = 320;
      p.vel.set(at.x > 0 ? -30 : 30, 0, 0);
      g.step(1 / 60, window.__idle);
    }
    out.safe = Math.round(Math.hypot(g.run.lastSafe.x - at.x, g.run.lastSafe.z - at.z));
    // two bets at once: a third of what there is, and a third of what that leaves
    D = window.__shift(0);
    D.events = [];
    D.tally.delivered = 5;
    g.run.coins = 450;
    const two = [D._newOrder(), D._newOrder()].filter(Boolean);
    for (const q of two) (q.ace = true), D.board.splice(D.board.indexOf(q), 1), D._take(q);
    out.bets = [two.length, two.reduce((n, q) => n + q.stake, 0)];
    // ...and leaving with both on is both lost
    D.streak = 12;
    D.walkOut();
    out.left = [d.streak, Math.round(g.run.coins)];
    // insured, nothing is at stake, and the sign says so
    D = window.__shift(0, { mods: ['insurance'] });
    D.tally.delivered = 5;
    g.run.coins = 450;
    o = D._newOrder();
    o.ace = true;
    out.insured = [D.stakeOf(o) > 0, D.owes(o)];
    // beaten by what the sign had
    o = window.__race(D, 2);
    p.reset(o.pick.x, o.pick.y + 40, o.pick.z, 0);
    out.by = [+D._why(o)[0], +Math.max(0.1, -o.drone.gauge(p.pos)).toFixed(1)];
    // a shift started and left moves nothing on: not the weather, not the two rules of the whole board
    const r0 = district(g.save, 'uptown').shifts || 0;
    recordShift(g.save, 'uptown', 0);
    out.idle = (district(g.save, 'uptown').shifts || 0) - r0;
    recordShift(g.save, 'uptown', 1);
    out.worked = (district(g.save, 'uptown').shifts || 0) - r0;
    const names = [1, 2, 3].map(() => (window.__shift(5, { seed: Math.floor(Math.random() * 1e9) }), g.run.dispatch.rule.name));
    out.harlem = new Set(names).size;
    out.kinds = new Set(Array.from({ length: 12 }, (_, i) => streetRule('harlem', Math.imul(i + 1, 0x9e3779b1) >>> 0, i).name)).size;
    // two different rules to pick from, at every rank of every district
    out.pairs = [];
    for (const id of ['midtown', 'chelsea', 'downtown', 'fidi', 'uptown', 'harlem'])
      for (let rank = 1; rank < 6; rank++) {
        d.chapters[id] = { ...(d.chapters[id] || {}), freed: true, rank, rules: ['fidi', 'downtown', 'fidi', 'chelsea', 'downtown'].slice(0, rank - 1) };
        const [a, b] = rulesOffered(g.save, id);
        if (!a || !b || a === b) out.pairs.push(id + rank);
      }
    // starting a daily over: what it had delivered counts
    [d.chapters, d.streak, d.ease, d.coins, d.daily, d.stats] = JSON.parse(was);
    g.startShift(null, { daily: '2031-01-01' });
    for (let i = 0; i < 60 * 3 && g.run.state === 'intro'; i++) g.step(1 / 60, window.__idle);
    g.run.coins = 321;
    const coins = d.coins;
    g.run.abandon();
    out.daily = [d.daily['2031-01-01'], d.coins - coins];
    // the High line, raced for: every stop is up on a roof, in the lowest district too
    out.roofs = 1e9;
    d.chapters.harlem = { freed: true, rank: 1, rules: ['chelsea'], got: 99 };
    for (let seed = 1; seed < 5; seed++) {
      g.startShift(5, { showdown: true, seed });
      if (!g.run.showdown.stops.length) g.run.showdown.plan();
      if (g.run.showdown.rule.high) out.roofs = Math.min(out.roofs, ...g.run.showdown.stops.map((s) => s.y));
    }
    [d.chapters, d.streak, d.ease, d.coins, d.daily, d.stats] = JSON.parse(was);
    g.toHub();
    return out;
  });
  ok(
    fair2.away.join() === 'false,true,false,true',
    'an order is taken by going to it: no line back to one being flown away from, and none to a bet but the last call',
    fair2.away,
  );
  ok(fair2.boost === 'dash', 'with a drone picked out a flick goes for it, out of the Flow if it has to', fair2.boost);
  ok(fair2.dry[0] === 60 && fair2.dry[1] === 40, '...and with none to go for the Flow is kept, but for Hot Wire', fair2.dry);
  ok(fair2.safe > 100, 'out of the river, a courier is put down by the last dry land they flew over', fair2.safe);
  ok(
    fair2.bets[0] === 2 && fair2.bets[1] <= 250 && fair2.left[0] === 3,
    'two bets are a third of the pay and a third of what that leaves, and leaving loses both races',
    [fair2.bets, fair2.left],
  );
  ok(fair2.insured[0] && fair2.insured[1] === 0, 'the sign bets nothing on a race that is insured', fair2.insured);
  ok(Math.abs(fair2.by[0] - fair2.by[1]) < 0.11 || fair2.by[1] >= 9.95, 'a race is lost by the number the sign had', fair2.by);
  ok(fair2.idle === 0 && fair2.worked === 1 && fair2.harlem === 1 && fair2.kinds > 2, 'a shift started and left deals no new weather and no new rules', fair2);
  ok(!fair2.pairs.length, 'every rank has two different rules to pick from', fair2.pairs);
  ok(fair2.daily[0] === 321 && fair2.daily[1] === 321, 'a daily started over keeps what it had delivered', fair2.daily);
  ok(fair2.roofs > 12 && fair2.roofs < 1e9, 'on the High line every stop of a showdown is up on a roof', fair2.roofs);

  // ---------------------------------------------------------------- the mods that change the rules
  const md = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      out = {};
    const go = (q, up = 3) => {
      p.reset(q.x, q.y + up, q.z, 0);
      p.mode = 'air';
      for (let i = 0; i < 4; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
    };
    const shift = (...mods) => {
      const D = window.__shift(0, { mods });
      D.events = [];
      return D;
    };
    // Good Arm: the line to the door from further off
    let D = shift();
    const short = p.stats.doorLine;
    D = shift('goodarm');
    out.arm = [short, p.stats.doorLine];
    let o;
    // Relay and Time and a Half
    D = shift('relay', 'extratime');
    o = D._newOrder();
    go(o.pick);
    p.dash = 0;
    const c0 = D.clock;
    go(o.drop);
    out.relay = [p.dash, p.stats.dashCharges, p.vel.y > 5];
    out.extra = +(D.clock - c0).toFixed(1);
    // Double Up: alone, then together
    D = shift('double');
    o = D._newOrder();
    out.alone = +D._stackK(o).toFixed(2);
    o.stacked = true;
    out.two = +D._stackK(o).toFixed(2);
    // Rush Hour, packed or picked
    D = shift('rush');
    out.rush = [Math.round(D.clock), g.run.mods.coinMult];
    D = shift();
    const c1 = D.clock;
    g.run.pickMod((await import('/src/game/mods.js')).MOD_BY_ID.rush); // (the card itself: a stand-in for it hid that it did nothing)
    out.cut = Math.round(c1 - D.clock);
    // Insurance
    D = shift('insurance');
    D.streak = 6;
    for (const k of [0, 1]) {
      o = window.__race(D, 0.1);
      o.stake = 40;
      g.run.coins = 100;
      D._fail(o, 'late');
      (out.insured ||= [])[k] = [D.streak, g.run.coins];
    }
    // High Roller: nothing until the Flow is full, and then the pay over again
    D = shift('highroller');
    g.run.tier = 4;
    out.roller = [D._flowK()];
    g.run.tier = 5;
    out.roller.push(D._flowK());
    // the Flow is a share of the pay, and the card says so
    D = shift();
    o = D._newOrder();
    const a = D.quote(o).pay;
    g.run.tier = 5;
    out.flow = [+(D.quote(o).pay / a).toFixed(2)];
    // ...of the pay the streak has brought it to, so a tier burnt costs as much of an order at any streak
    D.streak = 10;
    const c = D.quote(o).pay;
    g.run.tier = 1;
    out.flow.push(+(c / D.quote(o).pay).toFixed(2));
    // Special Handling: more for what a package asks for, less for one that gets none of it
    D = shift();
    o = window.__race(D, 0.1);
    o.parcel.bonus = 0;
    const plain = o.parcel.worth;
    o.parcel.bonus = 0.5;
    const full = o.parcel.worth;
    D = shift('special');
    o = window.__race(D, 0.1);
    o.parcel.bonus = 0;
    out.special = [+(o.parcel.worth / plain).toFixed(2)];
    o.parcel.bonus = 0.5;
    out.special.push(+(o.parcel.worth / full).toFixed(2));
    // the odds against an ace are how the last few races would have gone against it
    D = shift();
    const form = g.save.data.form;
    o = D._newOrder();
    o.ace = true;
    const pace = D._pace(o);
    g.save.data.form = [pace * 1.2];
    out.odds = [D.odds(o)];
    g.save.data.form = [pace * 0.5, pace * 0.6, pace * 0.7];
    out.odds.push(D.odds(o));
    g.save.data.form = [pace * 1.2, pace * 0.8, pace * 1.1, pace * 0.7, pace * 0.9];
    out.odds.push(D.odds(o));
    // a race won or lost goes on the end of it, as fast as it was flown
    g.save.data.form = [1, 2, 3, 4, 5, 6, 7, 8];
    o = window.__race(D, 0.1);
    o.drone.left = 0;
    D._form(o);
    out.form = [g.save.data.form.length, g.save.data.form[0], g.save.data.form[7] > 5 && g.save.data.form[7] < 60];
    g.save.data.form = form;
    return out;
  });
  ok(md.arm[1] >= md.arm[0] * 1.4, 'Good Arm throws the line at the door from half as far again', md.arm);
  ok(md.roller[0] === 0 && md.roller[1] === 1, 'High Roller pays at full Flow, and only there', md.roller);
  ok(
    md.relay[0] === md.relay[1] && md.relay[2] && Math.abs(md.extra - 5) < 0.5,
    'Relay refills the boosts and throws the hero on; Time and a Half puts seconds back',
    { ...md.relay, extra: md.extra },
  );
  ok(md.alone === 0.9 && md.two === 2.2, 'Double Up: less alone, far more together', [md.alone, md.two]);
  ok(md.rush[0] <= 200 && md.rush[0] > 192 && md.rush[1] === 1.33 && md.cut === 40, 'Rush Hour takes forty seconds and pays a third more', {
    ...md.rush,
    cut: md.cut,
  });
  ok(md.insured.join('|') === '6,100|3,60', 'Insurance covers one loss: the streak and the bet', md.insured);
  ok(md.flow.join() === '1.4,1.4', 'top Flow is worth four tenths more at any streak, and the card shows it', md.flow);
  ok(md.special[0] === 0.85 && md.special[1] > 1.1, 'Special Handling pays for what a package asks for, and less without it', md.special);
  ok(
    md.odds[0] === null && md.odds[1] === 4 && md.odds[2] === 5,
    'an ace’s odds are the last few races against it, counted in with an ordinary courier’s luck: never none, never certain',
    md.odds,
  );
  ok(md.form[0] === 8 && md.form[1] === 2 && md.form[2], '...and every race goes into them', md.form);

  // ---------------------------------------------------------------- how a shift builds, what carries over, and what cannot be lost
  const arc = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      out = {},
      { streetRule } = await import('/src/game/dispatch.js'),
      { bankPending } = await import('/src/game/campaign.js'),
      idle = window.__idle;
    const quiet = (D) => ((D.events = []), (g.run.offerDraft = () => false), D);
    let D = quiet(window.__shift(0));
    // the drones find a little more as the clock runs, and the last minute pays more
    let o = window.__race(D, 0.1);
    D.clock = 240;
    const v0 = D._pace(o),
      q0 = D.quote(o).pay;
    D.clock = 60.01;
    const v1 = D._pace(o);
    g.step(1 / 60, idle);
    g.step(1 / 60, idle);
    out.rise = +(v1 / v0).toFixed(3);
    out.final = [D.final, +(D.quote(o).pay / q0).toFixed(2)];
    // the clock out and the bag empty: the last call is close by, with an ace on it
    D._deliver(o);
    D.clock = 0.01;
    for (let i = 0; i < 30; i++) g.step(1 / 60, idle);
    out.read = !D.last; // (a moment for the last delivery to be read first)
    for (let i = 0; i < 60; i++) g.step(1 / 60, idle);
    const last = D.board.find((q) => q.ace),
      safe = D.board.find((q) => !q.ace);
    out.pair = last && safe && [safe.last, +(last.pay / safe.pay).toFixed(2), D.focused === safe];
    out.last = last && [last.last, last.ace, Math.round(Math.hypot(last.pick.x - p.pos.x, last.pick.z - p.pos.z))];
    // what was delivered is in the save as it happens, and an app closed there and then loses none of it
    D = quiet(window.__shift(0, { streak: 4 }));
    out.carried = D.streak;
    o = window.__race(D, 0.1);
    D._deliver(o);
    const rec = g.save.data.chapters.midtown || {},
      got = rec.got || 0;
    out.kept = [g.save.data.streak, !!g.save.data.pending, g.save.data.pending?.got];
    const copy = { data: JSON.parse(JSON.stringify(g.save.data)), addCoins(n) { this.paid = n; }, addXp(n) { this.xp = n; } }; // prettier-ignore
    out.banked = [
      bankPending(copy)?.got,
      copy.data.chapters.midtown.got - got,
      copy.paid > 0 && copy.xp > 0 && copy.data.chapters.midtown.best >= copy.paid,
      copy.data.pending === undefined,
    ];
    // walking out on a race costs the streak what losing it would; starting over banks what there was
    o = window.__race(D, 0.1);
    g.run.abandon();
    out.walked = [g.save.data.streak, g.save.data.chapters.midtown.got - got, g.save.data.pending === undefined];
    // the daily starts everyone level
    g.save.data.streak = 6;
    g.startShift(null, { daily: '2026-12-18' });
    out.daily = g.run.dispatch.streak;
    // walking out on an ace costs what was bet on it
    D = quiet(window.__shift(0, { streak: 4 }));
    o = window.__race(D, 0.1);
    D._deliver(o);
    o = window.__race(D, 0.1);
    o.stake = 30;
    const purse = Math.round(g.run.coins),
      tips0 = g.save.data.coins;
    g.save.addXp = () => []; // (a level brings tips of its own)
    g.run.abandon();
    delete g.save.addXp;
    out.paidUp = [purse, Math.round(g.save.data.coins - tips0)];
    // the last call: won it counts three, lost it costs nothing, and the shift is seen through either way
    const lastCall = (won, safe = false) => {
      const E = quiet(window.__shift(0, { streak: 6 }));
      E.clock = 0.01;
      for (let i = 0; i < 60 * 3 && !E.last; i++) g.step(1 / 60, idle);
      const l = E.board.find((q) => q.last && q.safe === safe);
      if (!l || E.board.length !== 2) return [false];
      E.board.splice(E.board.indexOf(l), 1);
      E._take(l);
      if (E.board.length) return [false]; // (one or the other)
      g.run.coins = 100;
      if (won) E._deliver(l);
      else E._fail(l, 'late');
      const n = E.counts,
        same = g.run.coins >= 100 && (won || E.streak === 6);
      for (let i = 0; i < 60 * 3; i++) g.step(1 / 60, idle);
      return [true, same, g.run.over, !!g.run.result?.victory, n];
    };
    out.saved = lastCall(true);
    out.sunk = lastCall(false);
    out.easy = lastCall(true, true);
    // a head start for the drone is one it can use
    const eta = (delay) => {
      const E = quiet(window.__shift(0));
      g.run.mods.droneDelay = delay;
      return window.__race(E, 0).drone.eta;
    };
    out.delay = +(eta(0) - eta(-1)).toFixed(2);
    // tricks still in the air at the door are paid for
    D = quiet(window.__shift(0));
    g.run.mods.showboat = 0.03;
    o = window.__race(D, 0.1);
    const plain = D._modK(o);
    const asked = [];
    D.did = (w) => asked.push(w);
    p.chain = [{ name: 'a', move: true, pts: 1 }, { name: 'b', pts: 1 }]; // prettier-ignore
    D._openTricks();
    D._openTricks();
    const one = D._modK(o) - plain;
    D.shown(40);
    out.tricks = [asked.join(), +one.toFixed(3), +(D._modK(o) - plain).toFixed(3)];
    p.chain = [];
    // a priority order does not take a place on the board from the others
    D = quiet(window.__shift(0));
    D._event('priority');
    D.spawnT = 0;
    p.reset(p.pos.x, p.pos.y + 30, p.pos.z, 0);
    for (let i = 0; i < 60 * 6; i++) g.step(1 / 60, idle);
    out.board = [D.board.filter((q) => q.priority).length, D.board.filter((q) => !q.priority).length];
    // ...and one left half a mile behind comes up again where the courier is
    {
      const left = D.board.find((q) => q.priority);
      left.pick.x += 700;
      D._clear(p.pos);
      for (let i = 0; i < 60 * 4; i++) g.step(1 / 60, idle);
      const now = D.board.filter((q) => q.priority);
      out.follows = [now.length, now[0] ? Math.round(Math.hypot(now[0].pick.x - p.pos.x, now[0].pick.z - p.pos.z)) : -1];
    }
    // every district has a rule of its own
    out.rules = ['midtown', 'chelsea', 'downtown', 'fidi', 'uptown', 'harlem'].map((id) => streetRule(id, 11, 0).name || '');
    out.storm = [0, 1, 2, 3].map((n) => !!streetRule('uptown', 11, n).wet);
    D = quiet(window.__shift(1));
    let high = 0;
    for (let i = 0; i < 12; i++) {
      D.clock = 200;
      const q = D._newOrder();
      if (!q) continue;
      if (q.drop.y > 28) high++;
      D.board.length = 0;
      g.entities.removeBeacon(q.pin);
      if (q.drone.e) g.entities.removeEnemy(q.drone.e);
    }
    out.roofs = high;
    return out;
  });
  ok(
    arc.rise > 1.03 && arc.rise < 1.12 && arc.final[0] && arc.final[1] === 1.5,
    'the drones quicken through a shift, and its last minute pays half as much again',
    arc,
  );
  ok(arc.read && arc.last && arc.last[0] && arc.last[1] && arc.last[2] < 110, 'the last call is close by, with an ace on it', [arc.read, arc.last]);
  ok(arc.pair && arc.pair[0] && arc.pair[1] === 1.33 && arc.pair[2], '...beside one with an ordinary drone, for three times the pay to its four', arc.pair);
  ok(
    arc.carried === 4 && arc.kept[0] === 5 && arc.kept[1] && arc.kept[2] >= 1 && arc.daily === 0,
    'a streak carries over from shift to shift, and not into the daily',
    {
      start: arc.carried,
      kept: arc.kept,
      daily: arc.daily,
    },
  );
  ok(
    arc.banked[0] === arc.kept[2] && arc.banked[1] === arc.kept[2] && arc.banked[2] && arc.banked[3],
    'a shift the app was closed under still counts and is paid',
    arc.banked,
  );
  ok(arc.walked[0] === 2 && arc.walked[1] === arc.kept[2] && arc.walked[2], 'starting over keeps the deliveries, and costs the race under way', arc.walked);
  ok(arc.paidUp[0] - arc.paidUp[1] === 30, '...and with it whatever was bet on it', arc.paidUp);
  ok(arc.saved.join() === 'true,true,true,true,3', 'winning the last call counts three', arc.saved);
  ok(arc.easy.join() === 'true,true,true,true,1', '...and the one with no ace on it, one', arc.easy);
  ok(arc.sunk.join() === 'true,true,true,true,0', '...and losing it costs nothing: the shift is seen through', arc.sunk);
  ok(Math.abs(arc.delay - 1) < 0.05, 'a drone that leaves a second sooner is a second quicker', arc.delay);
  ok(arc.tricks[0] === 'trick' && arc.tricks[1] === 0.03, 'a trick still in the air at the door counts, once', arc.tricks);
  ok(arc.tricks[2] === 0.3, 'Showboat pays for ten tricks an order, and no more', arc.tricks);
  ok(arc.board[0] === 1 && arc.board[1] === 2, 'a priority order comes on top of the two on the board', arc.board);
  ok(
    arc.follows[0] === 1 && arc.follows[1] > 0 && arc.follows[1] < 300,
    'a priority order left half a mile behind comes up again where the courier is',
    arc.follows,
  );
  ok(new Set(arc.rules).size === 6 && arc.storm.join() === 'false,true,false,true' && arc.roofs >= 6, 'each district is flown by a rule of its own', {
    rules: arc.rules,
    storm: arc.storm,
    roofs: arc.roofs,
  });

  // ---------------------------------------------------------------- behind, beaten, and back in it
  const back = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      d = g.save.data,
      out = {},
      idle = window.__idle,
      keep = JSON.stringify(d),
      { bankPending, free, raise, need, AGAIN, RANK } = await import('/src/game/campaign.js');
    const quiet = (D) => ((D.eventT = 1e9), (D.ev = null), D);
    const secs = (n) => {
      for (let i = 0; i < 60 * n && g.state === 'play'; i++) g.step(1 / 60, idle);
    };
    const put = (D, o) => {
      D.board.splice(D.board.indexOf(o), 1);
      g.entities.removeBeacon(o.pin);
      D._take(o);
    };
    // in the wake of a drone that is winning, a courier is drawn along after it; not with one behind, nor where they leave none
    const wake = (margin, calm) => {
      const D = quiet(window.__shift(0));
      if (calm) D.terms.add('calm');
      const o = window.__race(D, 0.1),
        r = o.drone,
        W = g.run.wake;
      p.reset(o.pick.x, o.pick.y + 90, o.pick.z, 0);
      p.mode = 'air';
      let most = 0;
      p.vel.set(0, 6, -20);
      for (let i = 0; i < 40; i++) {
        // (held where it is: straight ahead of them, and so much ahead or behind)
        const at = { x: p.pos.x, y: p.pos.y, z: p.pos.z - 40 };
        Object.assign(r, { phase: 'race', free: true, margin, down: 0 });
        W.update(1 / 60, D.terms.has('calm') ? null : { ...r, racing: true, pos: at }, r.e);
        most = Math.max(most, Math.hypot(p.vel.x, p.vel.z));
      }
      return +most.toFixed(1);
    };
    out.wake = [wake(-4), wake(2), wake(-4, true)];
    // a race lost is said on the sign, with what it has cost; and the drone that won comes back for the streak, once
    let D = quiet(window.__shift(0, { streak: 8 }));
    let o = window.__race(D, 0.5);
    D._fail(o, 'late');
    out.lost = [D.won?.bad, /^Beaten by/.test(D.won?.a), D.won?.from, D.won?.heat, D.streak];
    g.hud.update?.(1 / 60);
    let q = D._newOrder();
    out.rematch = [q.grudge, q.ace, +(D._pace(q) / D._pace({ ...q, grudge: 0 })).toFixed(2) > 1];
    put(D, q);
    q.drone.margin = 1;
    D._deliver(q);
    out.won = [D.streak, D.won.a];
    D = quiet(window.__shift(0, { streak: 8 }));
    D._fail(window.__race(D, 0.5), 'late');
    q = D._newOrder();
    put(D, q);
    D._fail(q, 'late');
    out.gone = [D.streak, D.grudge];
    D = quiet(window.__shift(0, { streak: 2 }));
    D._fail(window.__race(D, 0.5), 'late');
    out.short = D.grudge;
    // two lost one after the other: what comes back is what there was before the first
    D = quiet(window.__shift(0, { streak: 9 }));
    for (const x of [window.__race(D, 0.5), window.__race(D, 0.5)]) D._fail(x, 'late');
    out.both = [D.streak, D.grudge];
    // the picture of a door is taken from where the door can be seen, and has no holes in it; or it is not taken
    const pics = [];
    for (let i = 0; i < 6; i++) {
      const { drop } = D._newOrder(),
        a = i * 1.1;
      D.board.length = 0;
      p.reset(drop.x + Math.cos(a) * 60, drop.y + 40, drop.z + Math.sin(a) * 60, 0);
      g._doorPics?.clear();
      g._takeDoorShot({ at: { ...drop }, key: 'z', drone: { x: drop.x, y: drop.y + 9, z: drop.z } });
      const c = g._doorPics?.get('z'),
        cam = g._doorCam.position,
        v = { x: drop.x - cam.x, y: drop.y + 9 - cam.y, z: drop.z - cam.z },
        l = Math.hypot(v.x, v.y, v.z);
      if (c)
        pics.push(
          !g.world.city.raycast(cam.x, cam.y, cam.z, v.x / l, v.y / l, v.z / l, l - 3, {}, false) &&
            c
              .getContext('2d')
              .getImageData(0, 0, c.width, c.height)
              .data.every((b, k) => k % 4 !== 3 || b === 255),
        );
    }
    out.pics = [pics.length > 2, pics.every(Boolean)];
    // a boost from close up hits a drone square, and one from far off only clips it: worth half as much
    const hit = (off, gone = 0) => {
      const E = quiet(window.__shift(0)),
        x = window.__race(E, 0.1),
        r = x.drone,
        K = g.run.knocker;
      p.reset(x.pick.x, 260, x.pick.z, 0);
      p.mode = 'air';
      p.dash = 2;
      const at = { x: p.pos.x + p.fx * off, y: 260, z: p.pos.z + p.fz * off },
        T = [{ key: x.id, pos: at, r: 2.2, knock: (by, square) => E._knock(x, by, square), worth: (square) => E._worth(x, square) }];
      K.scanT = 0;
      K.update(1 / 60, T);
      r.left = r.time * (1 - gone); // (so much of the race gone)
      r.mine = r.time;
      K.update(1 / 60, T);
      const eta = r.eta,
        near = p.knockFull,
        said = p.knockWorth;
      p._dash();
      for (let i = 0; i < 90 && !r.down; i++) {
        p.pos.addScaledVector(p.vel, 1 / 60);
        p.mode = 'air';
        K.update(1 / 60, T);
      }
      return [near, +(r.eta - eta).toFixed(1), said, E._worth(x, true)].join();
    };
    out.square = [hit(10), hit(30), hit(10, 0.5), hit(30, 0.5), hit(10, 0.95)];
    // two and three in the bag, and the sign pointed from one to another at any moment: the race goes on
    D = quiet(window.__shift(0));
    p.stats.bag = 3;
    const bag = [window.__race(D, 0), window.__race(D, 0), window.__race(D, 0)];
    p.reset(p.pos.x, p.pos.y + 60, p.pos.z, 0);
    for (const b of bag) b.drone.wait = 60;
    let ok = true;
    try {
      for (const i of [0, 1, 2, 1, 0, 2, 0]) {
        D.focus(bag[i].id);
        for (let k = 0; k < 4; k++) g.step(1 / 60, idle);
      }
      D._deliver(bag[1]);
      for (let k = 0; k < 10; k++) g.step(1 / 60, idle);
    } catch (e) {
      ok = String(e.message);
    }
    out.three = ok;
    // an ace is taken by whoever goes for it, or stops at it: never by going past
    const past = (aim, slow) => {
      const E = quiet(window.__shift(0)),
        a = E._newOrder(),
        b = E._newOrder();
      a.ace = true;
      E.focusId = aim ? a.id : b.id;
      E.aimT = -1e9;
      p.reset(a.pick.x + 9, a.pick.y + 8, a.pick.z, 0);
      for (let i = 0; i < 60 && a.state === 'open'; i++) {
        p.pos.set(a.pick.x + 9, a.pick.y + 8, a.pick.z + (slow ? 0 : (i - 30) * 0.4));
        p.mode = 'air';
        p.vel.set(0, 0, slow ? 0 : 24);
        E.update(1 / 60);
      }
      return a.state;
    };
    out.past = [past(false, false), past(true, false), past(false, true)];
    // a second bet is made out of what the first has left, and it is one
    D = quiet(window.__shift(0));
    g.run.coins = 900;
    const [a, b] = [D._newOrder(), D._newOrder()];
    a.ace = b.ace = true;
    a.pay = b.pay = 5000;
    const first = D.stakeOf(a);
    a.stake = first;
    a.state = 'carried';
    D.board.splice(D.board.indexOf(a), 1);
    D.bag.push(a);
    out.bets = [first, D.stakeOf(b)];
    // the lead at the door is the one there is: nothing is left in it of a building that was in the way a moment ago
    D = quiet(window.__shift(0));
    o = window.__race(D, 0.1);
    p.pos.set(o.drop.x, o.drop.y + 2, o.drop.z);
    o.drone.round = 5;
    D._deliver(o);
    out.lead = +(o.drone.down + o.drone.wait + o.drone.left - D.lastEvent.lead).toFixed(1);
    // rain, and what else pays a share more: each of them is that much more
    D = quiet(window.__shift(0, { rain: true }));
    const wet = g.run.mods.coinMult;
    g.run.held.rush = 1;
    g.run.rebuild();
    out.more = +(g.run.mods.coinMult / wet).toFixed(2);
    // the app closed in the middle of a daily: what it had paid is kept, and the district's record is not touched
    D = quiet(window.__shift(null, { daily: '2030-01-01' }));
    d.daily = {};
    o = window.__race(D, 0.1);
    D._deliver(o);
    g.save.addXp = () => []; // (a level brings tips of its own)
    const made = Math.round(g.run.coins),
      had = [d.coins, JSON.stringify(d.chapters)],
      cut = bankPending(g.save);
    delete g.save.addXp;
    out.daily = [made > 0, d.coins - had[0] === made, d.daily['2030-01-01'] === made, JSON.stringify(d.chapters) === had[1], cut.got];
    // the ordinary last call is one delivery, and the report knows it for one; the two of them are one package, at three to four
    out.pair = [];
    for (const seed of [3, 4, 5, 6]) {
      D = quiet(window.__shift(seed % 5, { seed }));
      D.tally.delivered = 5;
      D.clock = 0.05;
      for (let i = 0; i < 60 * 6 && !(D.last && D.board.length === 2); i++) g.step(1 / 60, idle);
      const [x, y] = D.board;
      if (y) out.pair.push([x.type === y.type, +(D.quote(x.ace ? x : y).pay / D.quote(x.ace ? y : x).pay).toFixed(2)].join());
    }
    D = quiet(window.__shift(0));
    o = window.__race(D, 0.1);
    o.last = o.safe = true;
    D._deliver(o);
    out.safe = [D.counts, D.report().big];
    // deliveries made while a flagship waits go toward the next time it comes, short of bringing it straight back
    const c = d.chapters.midtown;
    Object.assign(c, { freed: false, got: need('midtown') + 5, rank: 0, rules: undefined });
    free(g.save, 'midtown');
    const kept = [c.got];
    for (const n of [AGAIN + 4, AGAIN * 4]) {
      c.got = n;
      raise(g.save, 'midtown');
      kept.push(c.got);
    }
    out.kept = kept;
    // the first race of all is close the whole way, and theirs at the door
    Object.assign(d, JSON.parse(keep));
    D = quiet(window.__shift(0));
    D.lead = true;
    o = window.__race(D, 0.1);
    const from = { ...p.pos },
      seen = [];
    for (const v of [12, 30]) {
      let k = 0;
      Object.assign(o.drone, { left: o.drone.time, phase: 'race', wait: 0 });
      for (let i = 0; i < 60 * 90 && k < 0.985 && o.state === 'carried'; i++) {
        k += v / 60 / o.dist;
        p.pos.set(from.x + (o.drop.x - from.x) * k, Math.max(from.y, o.drop.y) + 20, from.z + (o.drop.z - from.z) * k);
        p.vel.set(0, 0, 0);
        p.mode = 'air';
        D._fly(o, 1 / 60);
        if (k > 0.35 && k < 0.7) seen.push(o.drone.margin);
      }
      seen.push(o.state === 'carried' && o.drone.margin > 0 ? 0 : 99);
    }
    out.first = [+Math.min(...seen).toFixed(1), +Math.max(...seen).toFixed(1)];
    Object.assign(d, JSON.parse(keep));
    return out;
  });
  ok(
    back.wake[0] > back.wake[1] + 4 && back.wake[2] <= back.wake[1] + 0.5,
    'behind a drone that is winning its wake draws them along, and not otherwise',
    back.wake,
  );
  ok(back.lost.join() === 'true,true,8,4,4', 'a race lost is said on the sign, with what it has cost the streak', back.lost);
  ok(
    back.rematch.join() === '8,false,true' && back.won[0] >= 9 && back.won[1] === 'Streak won back' && back.gone.join() === '2,0' && back.short === 0,
    'the drone that ended a streak comes back over the next order, as quick as it was, and beating it gives the streak back: once',
    { rematch: back.rematch, won: back.won, gone: back.gone, short: back.short },
  );
  ok(back.both.join() === '2,9', '...and for two lost together, all of it', back.both);
  ok(back.pics.join() === 'true,true', 'the picture of a door is of the door, and not of a wall', back.pics);
  ok(
    back.square.join(' ') === 'true,2,2,2 false,1,1,2 true,5,5,2 false,2.5,2.5,2 true,6,6,2',
    'a hit is worth more the nearer the door, twice as much from close up, what the ring said it was, and the second one little whenever it comes',
    back.square,
  );
  ok(back.three === true, 'with two or three in the bag the sign can be pointed at any of them', back.three);
  ok(back.past.join() === 'open,carried,carried', 'nobody takes an ace by flying past it', back.past);
  ok(back.bets[0] === 300 && back.bets[1] === 200, 'a second bet is a third of what the first has left', back.bets);
  ok(Math.abs(back.lead) < 0.2, 'the lead at the door is the whole of it', back.lead);
  ok(back.more === 1.33, 'what says it pays a third more pays a third more, in the rain too', back.more);
  ok(back.daily.join() === 'true,true,true,true,1', 'a daily shift the app was closed in still pays what it had made', back.daily);
  ok(back.safe.join() === '1,false', 'the ordinary last call counts once, and is not called the ace', back.safe);
  ok(
    back.pair.length > 2 && back.pair.every((q) => q === 'true,1.33'),
    'the last call is one package at three times the pay, or four against the ace',
    back.pair,
  );
  ok(back.kept.join() === '5,4,11', 'deliveries past what a flagship was waiting for go toward its next return', back.kept);
  ok(back.first[0] > -2.5 && back.first[1] < 3.5, 'the first race of all is flown side by side, and won', back.first);

  // ---------------------------------------------------------------- a raid on a free district, and what the regulars give
  const rd = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      d = g.save.data,
      out = {},
      keep = JSON.stringify(d);
    const to = (q) => {
      p.reset(q.x, q.y + 3, q.z, 0);
      p.mode = 'air';
      for (let i = 0; i < 4; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
    };
    for (const id of ['midtown', 'chelsea']) d.chapters[id] = { stars: 0, best: 0, clears: 1, got: 10, shifts: 2, freed: true };
    const c = g.world.project(40.757, -73.981),
      at = { x: c.x, z: c.z, r: 900 },
      stains = [];
    let sd = 11;
    const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; // the same three stains every run (one board in sixty has no order near any)
    for (let i = 0; i < 3; i++) stains.push(g.world.media.spotFor('midtown', at, stains, rnd));
    out.spots = stains.every((q) => q && g.world.media.districtAt(q[0], q[1]) === 'midtown');
    d.raid = { id: 'midtown', n: 3, stains };
    g.toHub();
    out.hub = [document.querySelector('.place .s').textContent, document.querySelector('.play > .btn').textContent];
    g.startShift(0, { seed: 3 });
    const D = g.run.dispatch;
    D.events = [];
    D.begin();
    g.run.state = 'shift';
    const o1 = D.board.find((o) => o.stain);
    out.aimed = !!o1 && g.world.media.isHeld(o1.drop.x, o1.drop.z);
    const { FARE } = await import('/src/game/dispatch.js');
    out.rate = o1 ? +(o1.pay / (o1.def.pay + FARE.metre * o1.dist)).toFixed(2) : 0;
    const coins = g.run.coins;
    for (let i = 0; i < 3; i++) {
      const o = D.board[0] || D._newOrder();
      to(o.pick);
      if (g.state === 'draft') g.run.state = 'shift';
      to(o.drop);
      for (let k = 0; k < 90; k++) g.world.media.tick(1 / 60);
      g.state = 'play';
      g.run.state = 'shift';
      out['left' + i] = d.raid ? d.raid.stains.length : 0;
    }
    out.done = [D.tally.held === true, D.tally.washed, g.world.media.stain.length, g.world.media.isHeld(stains[0][0], stains[0][1]), d.stats.raids];
    out.tips = g.run.coins - coins > 180;
    // the last line of a regular's story comes with a keepsake
    d.regulars = { dolores: 3 };
    d.keeps = {};
    const gifts = g.run.gifts.length;
    D._keepsake({ id: 'dolores', name: 'Dolores Vance' });
    out.keep = [d.keeps.cue === 1, g.run.gifts.length - gifts];
    g.closeDraft?.();
    // the Red Ledger bets half of every order's pay on it, and none of it in a daily
    d.keeps.ledger = 1;
    d.charm = 'ledger';
    g.startShift(0, { seed: 3 });
    {
      const E = g.run.dispatch;
      E.started || E.begin();
      const q = E.board[0] || E._newOrder();
      g.run.coins = 9000; // (it is never more than a third of what there is)
      out.ledger = [+(E.stakeOf(q) / E.quote(q).pay).toFixed(2), g.run.mods.coinMult];
    }
    g.startShift(null, { daily: '2026-12-18' });
    out.daily = [g.run.mods.owe, !g.run.dispatch.raid];
    g.toHub();
    Object.assign(d, JSON.parse(keep));
    delete d.regulars;
    d.charm = '';
    d.raid = null;
    g.syncHeld();
    return out;
  });
  ok(rd.spots && /^Raided: 3 of 3/.test(rd.hub[0]) && /Defend/.test(rd.hub[1]), 'a raided district says so on the hub, and its shift is a defence', rd.hub);
  ok(rd.aimed && rd.rate >= 1.2, 'in a raid orders go to the stains and pay a quarter more', { aimed: rd.aimed, rate: rd.rate });
  ok(
    rd.left0 === 2 && rd.left1 === 1 && rd.left2 === 0 && rd.done[0] && rd.done[1] === 3 && rd.done[2] === 0 && !rd.done[3] && rd.done[4] === 1 && rd.tips,
    'each delivery washes out a stain; the last ends the raid and pays',
    rd,
  );
  ok(rd.keep[0] && rd.keep[1] === 1, 'a story heard out leaves a keepsake', rd.keep);
  ok(
    Math.abs(rd.ledger[0] - 0.5) < 0.02 && Math.abs(rd.ledger[1] - 1.3) < 1e-6 && rd.daily[0] === 0 && rd.daily[1],
    'the Red Ledger: 30% more pay, half of it bet on every order, and not in a daily',
    rd,
  );

  // ---------------------------------------------------------------- what each district, each mod and a second order are worth
  const pay = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      out = {},
      { streetRule } = await import('/src/game/dispatch.js'),
      { ORDER } = await import('/src/game/campaign.js');
    const shift = (ci, opts) => {
      const D = window.__shift(ci, opts);
      g.run.offerDraft = () => false;
      D.events = [];
      D.sinceDrop = 1e3;
      return D;
    };
    // market hours: an order starts at half as much again as its own price, falls to seven tenths of it while the bag is empty, and stays where it was once it is taken
    let D = shift(3),
      o = D._newOrder();
    const at = (t) => ((o.faded = t), D._ruleK(o)); // (the rule's share of its price: a package has bonuses of its own)
    const now = at(0);
    out.market = [+(at(5) / now).toFixed(3), +(at(60) / now).toFixed(3), +(at(90) / now).toFixed(3)];
    o.faded = 5;
    const five = D._ruleK(o);
    D.board.splice(D.board.indexOf(o), 1);
    D._take(o);
    o.faded = 60;
    out.frozen = +(D._ruleK(o) / five).toFixed(3);
    D.spawnT = 0;
    for (let i = 0; i < 60 && !D.board.length; i++) g.step(1 / 60, window.__idle);
    const up = D.board[0],
      f0 = up?.faded;
    for (let i = 0; i < 60; i++) g.step(1 / 60, window.__idle);
    out.falls = up ? +(up.faded - f0).toFixed(1) : null; // (whatever is in the bag)
    // gridlock: an order that touches the street loses its bonus
    D = shift(2);
    o = window.__race(D, 0.1);
    // (above it all the way, under it once on the way, and down in the street; and going down to the door is no dip)
    const fly = (y, x = o.pick.x, z = o.pick.z) => (p.pos.set(x, y, z), (p.mode = 'air'), D._fly(o, 1 / 60), +D._ruleK(o).toFixed(2));
    o.up = o.low = o.street = false;
    o.raced = 1;
    out.jam = [fly(5), fly(30), fly(5, o.drop.x + 10, o.drop.z), fly(30), fly(5), fly(30)];
    p.mode = 'ground';
    p.pos.y = 0.5;
    D._fly(o, 1 / 60);
    out.jam.push(+D._ruleK(o).toFixed(2));
    // the two on the board are different things to do: a short one for less, a long one for more
    const seen = [];
    for (let i = 0; i < 14; i++) {
      D = shift(i % 5, { seed: 40 + i });
      for (let k = 0; k < 2; k++) D._newOrder();
      seen.push(D.board.map((q) => [q.size, Math.round(q.dist), q.pay / q.dist]));
    }
    out.sizes = {
      both: seen.filter((s) => s[1] && s[0][0] && s[1][0]).length,
      same: seen.filter((s) => s[1] && s[0][0] && s[0][0] === s[1][0]).length,
      far: ['quick', 'rich'].map((n) => {
        const l = seen.flat().filter((q) => q[0] === n);
        return [Math.min(...l.map((q) => q[1])), Math.max(...l.map((q) => q[1]))];
      }),
    };
    // a storm is wet every other time and blows the times between; nobody without the grip is sent out in the rain
    out.storm = [0, 1, 2, 3].map((n) => (streetRule('uptown', 11, n).wet ? 'wet' : streetRule('uptown', 11, n).gale ? 'gale' : ''));
    // a rank brings in another district's rule and better pay, and no quicker drones
    const ch = (g.save.data.chapters.midtown ||= {}),
      was = JSON.stringify(ch),
      { rulesOf, rulesOffered, chooseRule, raise, wonMods } = await import('/src/game/campaign.js');
    Object.assign(ch, { freed: false, rank: 0, got: 0, rules: undefined });
    const mine = () => ['wingsuit', 'rush', 'pocket'].map((id) => +wonMods(g.save).has(id)).join('');
    out.wonMods = [mine()];
    ch.freed = true;
    out.wonMods.push(mine());
    out.ranks = [];
    out.offers = [];
    for (let n = 1; n <= 5; n++) {
      raise(g.save, 'midtown');
      if (n === 1 || n === 3) out.wonMods.push(mine());
      const two = rulesOffered(g.save, 'midtown'),
        had = out.ranks[out.ranks.length - 1] || [];
      out.offers.push(two[0] !== two[1] && !two.includes(had[0]) && rulesOf(g.save, 'midtown')[0] === two[0]);
      chooseRule(g.save, 'midtown', two[1]);
      out.ranks.push(rulesOf(g.save, 'midtown'));
      out.offers.push(out.ranks[n - 1][0] === two[1]);
    }
    chooseRule(g.save, 'midtown', 'nonsense');
    out.offers.push(rulesOf(g.save, 'midtown')[0] === out.ranks[4][0]);
    // from five on, which two rules it is flown by is the courier's to set: a new one takes the place of the older
    const C = await import('/src/game/campaign.js'),
      { termsOf, termsHad, setTerm, termsPay, rankPay, TERMS } = C,
      rules = () => rulesOf(g.save, 'midtown').join();
    out.set = [C.rulesSet(g.save, 'midtown'), C.rulesSet(g.save, 'chelsea')];
    const was2 = rulesOf(g.save, 'midtown'),
      other = C.rulesFor(g.save, 'midtown').filter((k) => !was2.includes(k));
    C.setRule(g.save, 'midtown', other[0]);
    out.set.push(rules() === [other[0], was2[0]].join());
    C.setRule(g.save, 'midtown', 'nonsense');
    C.setRule(g.save, 'midtown', was2[0]);
    out.set.push(rules() === [other[0], was2[0]].join());
    // past five each rank wins a handicap, one of two to pick, every one of them once.  It is on until it is switched off,
    // it can be flown with in any free district, and it pays for as long as it is on
    const last = Object.keys(TERMS).length,
      kept = rules(),
      same = (a, b) => Math.abs(a - b) < 1e-9;
    out.terms = { offers: [], kept: true, on: true, paid: true };
    for (let n = 1; n <= last + 2; n++) {
      const had = termsHad(g.save);
      raise(g.save, 'midtown');
      const two = rulesOffered(g.save, 'midtown');
      out.terms.offers.push(two.length);
      if (two.some((k) => had.includes(k) || !TERMS[k])) out.terms.kept = false;
      if (two[1]) chooseRule(g.save, 'midtown', two[1]);
      if (rules() !== kept) out.terms.kept = false;
      if (two.length && !termsOf(g.save, 'midtown').includes(two[1] || two[0])) out.terms.on = false;
      if (termsHad(g.save).length !== Math.min(n, last)) out.terms.on = false;
      if (!same(rankPay(g.save, 'midtown'), 1.75 * (1 + termsPay(termsOf(g.save, 'midtown'))))) out.terms.paid = false;
    }
    out.terms.all = new Set(termsOf(g.save, 'midtown')).size === last && ch.rank === last + 7;
    const free2 = (g.save.data.chapters.chelsea ||= {}),
      was3 = JSON.stringify(free2);
    Object.assign(free2, { freed: true, rank: 0, on: undefined });
    out.any = [termsOf(g.save, 'chelsea').length];
    setTerm(g.save, 'chelsea', 'quick', true);
    out.any.push(termsOf(g.save, 'chelsea').join(), +rankPay(g.save, 'chelsea').toFixed(2));
    setTerm(g.save, 'chelsea', 'quick', false);
    out.any.push(+rankPay(g.save, 'chelsea').toFixed(2));
    for (const k of termsHad(g.save)) setTerm(g.save, 'midtown', k, false);
    out.any.push(+rankPay(g.save, 'midtown').toFixed(2));
    free2.freed = false;
    setTerm(g.save, 'chelsea', 'quick', true);
    out.any.push(termsOf(g.save, 'chelsea').length);
    g.save.data.chapters.chelsea = JSON.parse(was3);
    // ...and what each of them does
    const hard = (k, f) => {
      const get = (on) => {
        setTerm(g.save, 'midtown', k, on);
        g.save.data.stats.shifts = 9;
        return f(shift(0, { streak: 9 }));
      };
      return [get(false), get(true)];
    };
    out.hard = {
      haul: hard('haul', (E) => ((E.clock = 0), +(E._pace({ def: { drone: 1 } }) / ((E.clock = 240), E._pace({ def: { drone: 1 } }))).toFixed(2))),
      steep: hard('steep', (E) => (E._beaten(), E.streak)),
      quick: hard('quick', (E) => E._after()),
      shell: hard('shell', (E) => {
        const q = window.__race(E, 0.1),
          t0 = q.drone.eta;
        E._knock(q, { x: 0, z: 0 });
        return Math.round(q.drone.eta - t0);
      }),
      short: hard(
        'short',
        (E) =>
          [1, 2, 3, 4, 5, 6, 7, 8].filter((n) => {
            const q = window.__race(E, 0);
            E.draftT = 0;
            E.tally.delivered = n - 1;
            E._deliver(q);
            return E.draftT > 0;
          }).length,
      ),
      calm: hard('calm', (E) => {
        const q = window.__race(E, 0.1);
        let got = null;
        g.run.wake.update = (dt, r) => (got = r);
        E.focusId = q.id;
        E._wake(1 / 60);
        return !!got;
      }),
      elbows: hard('elbows', (E) => {
        let sharp = null;
        g.run.lunge.update = (dt, r, e, most, how) => (sharp = !!how);
        E._lunge(1 / 60);
        return sharp;
      }),
    };
    out.named = [
      streetRule('midtown', 11, 0, ['fidi']).name,
      streetRule('midtown', 11, 0, ['fidi', 'chelsea']).name,
      streetRule('chelsea', 11, 0, ['fidi', 'downtown']).name,
    ];
    const both = streetRule('chelsea', 11, 0, ['downtown']);
    out.own = both.roofs === true && both.jam === true;
    Object.assign(ch, { freed: true, rank: 0, got: 0, rules: undefined });
    D = shift(0);
    o = D._newOrder();
    const v = D._pace(o);
    D.rankPay = 1.3;
    out.rank = +(D._pace(o) / v).toFixed(3);
    // the mods that help win a race pay for winning it
    D = shift(0);
    o = window.__race(D, 0.1);
    const base = D.quote(o).pay;
    g.run.mods.lead = 0.03;
    const led = D._modK(o, 5),
      far = [D._modK(o, 10), D._modK(o, 60)];
    g.run.mods.lead = 0;
    g.run.mods.relay = 1;
    D.sinceDrop = 5;
    const quick = D.quote(o).pay - base;
    D.sinceDrop = 60;
    const slow = D.quote(o).pay - base;
    g.run.mods.relay = 0;
    // the Cat Bell: a drone knocked down drops a fifth of what its order pays
    const c1 = g.run.coins;
    D._knock(o, { x: 0, z: 0 });
    const c2 = g.run.coins;
    g.run.mods.loot = 0.2;
    const worth = D.quote(o).pay;
    D._knock(o, { x: 0, z: 0 });
    g.run.mods.loot = 0;
    out.mods = {
      led: Math.abs(led - 0.15) < 1e-9 && far[0] === far[1],
      relay: quick > 0 && slow === 0,
      loot: +((g.run.coins - c2 - (c2 - c1)) / worth).toFixed(2),
    };
    // two at once pays more and slows the courier, but not when the second is on the first one's doorstep
    D = shift(0);
    o = window.__race(D, 0.1);
    const far2 = { ...D._newOrder() },
      near = { ...far2, pick: { ...o.drop } };
    far2.pick = { x: o.drop.x + 400, y: o.drop.y, z: o.drop.z };
    p.pos.set(o.drop.x + 700, 60, o.drop.z);
    out.stack = [!!D._stacks(far2), !!D._stacks(near)];
    // the flagship of a free district, beaten again
    Object.assign(ch, { freed: true, rank: 0, got: 99, shifts: 9, clears: 1 });
    g.startShift(0, { showdown: true, seed: 5 });
    const S = g.run.showdown;
    out.again = [S.again, S.rank];
    for (let t = 0; t < 400 * 30 && !g.run.over; t++) {
      const st = S.stops[S.live];
      if (g.run.state === 'race' && S.count <= 0 && st) p.pos.set(st.x, st.y + 4, st.z);
      g.run.update(1 / 30);
    }
    const now2 = g.save.data.chapters.midtown;
    out.raised = [g.run.result?.raised, now2.rank, now2.got, now2.freed, g.run.result?.freed];
    g.toHub();
    g.menus.showHub?.();
    out.hub = [document.querySelector('.place h2')?.textContent, document.querySelector('.place .s')?.textContent];
    g.startShift(0, { showdown: true, seed: 5 });
    out.ruled = [g.run.showdown.rank, !!g.run.showdown.rule.name];
    g.toHub();
    // the flagship comes back quicker every time, and by more once its ranks bring no more rules; it asks for nothing but the race
    g.save.addXp = () => []; // (a level brings tips of its own)
    const wallet = g.save.data.coins,
      race = (rank) => {
        Object.assign(g.save.data.chapters.midtown, { freed: true, rank, got: 99, tries: 0 });
        g.save.data.coins = 100;
        g.startShift(0, { showdown: true, seed: 5 });
        const S = g.run.showdown;
        for (let t = 0; t < 400 * 30 && !g.run.over; t++) {
          const st = S.stops[S.live];
          if (g.run.state === 'race' && S.count <= 0 && st) p.pos.set(st.x, st.y + 4, st.z);
          g.run.update(1 / 30);
        }
        return { v: +S.v.toFixed(2), prize: g.save.data.coins - (g.run.result?.coins || 0) - 100, rank: g.save.data.chapters.midtown.rank };
      };
    out.again5 = [race(4), race(5), race(7)];
    delete g.save.addXp;
    g.save.data.coins = wallet;
    g.save.data.chapters.midtown = JSON.parse(was);
    return out;
  });
  ok(
    pay.again5.map((q) => q.prize).join() === '750,900,1200' && pay.again5.map((q) => q.rank).join() === '5,6,8',
    'every rank pays for being won, past five too, and asks for nothing first',
    pay.again5,
  );
  ok(
    pay.again5[1].v / pay.again5[0].v < 1.03 && pay.again5[2].v / pay.again5[1].v > 1.1,
    '...against a flagship that gets quicker by more each time',
    pay.again5,
  );
  ok(
    pay.market[0] < 0.95 && pay.market[1] === 0.467 && pay.market[2] === 0.467 && pay.frozen === 1,
    'market hours: an order falls to under its own price until it is taken, then holds',
    [pay.market, pay.frozen],
  );
  ok(pay.falls === 1, '...with something in the bag too', pay.falls);
  ok(
    pay.jam.join() === '1.35,1.35,1.35,1.35,1,1,0.8',
    'gridlock: an order flown above it all the way pays a third more, one that dips into it its price, one that touches the street a fifth less',
    pay.jam,
  );
  ok(
    pay.sizes.both >= 3 && pay.sizes.same === 0 && pay.sizes.far[0][1] < pay.sizes.far[1][0],
    'the two orders on the board are a short one and a long one, never two alike',
    pay.sizes,
  );
  ok(pay.storm.join() === 'gale,wet,gale,wet', 'a storm front is wet every other shift, and blows the ones between', pay.storm);
  ok(
    pay.offers.every(Boolean) && pay.ranks.map((r) => r.length).join() === '1,1,1,2,2' && pay.own && pay.rank === 1,
    'a rank brings another district’s rule, picked from two that are new to it, a second one from rank four, and no quicker drones',
    [pay.ranks, pay.offers, pay.rank],
  );
  ok(
    pay.terms.kept && pay.terms.all && pay.terms.on && pay.terms.paid && pay.terms.offers.join() === '2,2,2,2,2,2,1,0,0',
    'past five, a rank wins a handicap, picked from two, each of them once; it is on, and pays, and the rules stay',
    pay.terms,
  );
  ok(pay.any.join() === '0,quick,1.3,1,1.75,0', '...to be switched on and off in any district that is free, for what it pays', pay.any);
  ok(pay.set.join() === 'true,false,true,true', 'from rank five, which two rules a district is flown by can be set again', pay.set);
  const H = pay.hard;
  ok(
    H.haul.join() === '1.08,1.24' &&
      H.steep.join() === '4,0' &&
      Math.abs(H.quick[0] - H.quick[1] - 2) < 1e-9 &&
      H.shell.join() === '2,1' && // (as early as that: late, it is one instead of six)
      H.short.join() === '4,2',
    '...a steeper shift, a steeper loss, two seconds’ start, a harder shell, two drafts fewer',
    H,
  );
  ok(H.calm.join() === 'true,false' && H.elbows.join() === 'false,true', '...no wake to ride, and a lunge with less warning', [H.calm, H.elbows]);
  ok(pay.wonMods.join() === '000,100,100,110', 'freeing a district wins a mod, and its third rank another', pay.wonMods);
  ok(new Set(pay.named).size === 3 && pay.named.every(Boolean), 'one, two or three rules at once have a name', pay.named);
  ok(pay.mods.led && pay.mods.relay, 'Head Start and Relay pay for the race they help win', pay.mods);
  ok(Math.abs(pay.mods.loot - 0.2) < 0.015, 'the Cat Bell makes a drone drop a fifth of what its order pays', pay.mods.loot);
  ok(pay.stack[0] && !pay.stack[1], 'two orders stack, but not on the first one’s doorstep', pay.stack);
  ok(
    pay.again[0] && pay.again[1] === 0 && pay.raised[0] === 1 && pay.raised[1] === 1 && pay.raised[2] === 11 && pay.raised[3] && !pay.raised[4],
    'beating a free district’s flagship again is a rank, and frees nothing twice',
    [pay.again, pay.raised],
  );
  ok(
    / II$/.test(pay.hub[0]) && /11 of 12/.test(pay.hub[1]) && pay.ruled[0] === 1 && pay.ruled[1],
    '...the hub says so, and its next race has a rule of its own',
    [pay.hub, pay.ruled],
  );

  // ---------------------------------------------------------------- one number, and nothing that dodges it
  const fair = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      out = {},
      { bankPending } = await import('/src/game/campaign.js'),
      { streetRule } = await import('/src/game/dispatch.js');
    const shift = (ci, opts) => {
      const D = window.__shift(ci, opts);
      g.run.offerDraft = () => false;
      D.events = [];
      D.sinceDrop = 1e3;
      return D;
    };
    // seconds spent on a wall are counted for the report, and are not a taller building in front of the door
    let D = shift(0),
      o = window.__race(D, 0.1);
    const wall = o.wall;
    p.mode = 'wall';
    for (let i = 0; i < 300; i++) D._fly(o, 1 / 60);
    out.wall = [o.wall === wall, Math.round(o.climb)];
    p.mode = 'air';
    // a second order taken on the way: what the chip says it adds is what it adds, whatever the district and the mods
    out.extra = [];
    out.leap = [];
    out.then = [];
    for (const [ci, mods] of [
      [0, {}],
      [3, {}],
      [2, {}],
      [0, { bounty: 1 }],
      [0, { double: 1 }],
      [0, 'pair'],
    ]) {
      D = shift(ci);
      o = window.__race(D, 2);
      o.ace = mods.bounty ? true : o.ace;
      D._stacks = (x) => D.bag.length === 1 && !D.bag.includes(x); // (however near the first one's door this one comes up)
      const q = D._newOrder();
      if (!q) continue;
      p.pos.set(q.pick.x + 30, q.pick.y + 40, q.pick.z); // (near it, and not so near as to have it)
      if (mods === 'pair') q.type = o.type;
      else Object.assign(g.run.mods, mods);
      g.run.addFlow = () => {}; // (taking one is worth some Flow, which is not what is being asked)
      g.step(1 / 60, window.__idle);
      const was = D.quote(o).pay,
        said = D.quote(q),
        then = D.detour(q);
      p.pos.set(q.pick.x, q.pick.y + 8, q.pick.z);
      D.board.splice(D.board.indexOf(q), 1);
      D._take(q);
      D._combos(o.type === q.type ? [{ id: 'pair', name: '', text: '' }] : []);
      out.extra.push(+((D.quote(o).pay + D.quote(q).pay) / (was + said.pay + said.extra)).toFixed(3));
      // ...and the number on the sign does not leap as it is taken
      let last = null,
        leap = 0;
      const first = D.focused;
      for (let i = 0; i < 90; i++) {
        p.pos.set(q.pick.x, q.pick.y + 8, q.pick.z);
        g.step(1 / 60, window.__idle);
        if (D.focused === first && last !== null) leap = Math.max(leap, Math.abs(first.drone.margin - last));
        last = first.drone.margin;
      }
      out.leap.push(+leap.toFixed(2));
      out.then.push(+(Math.min(o.drone.margin, q.drone.margin) - then).toFixed(1));
      // ...nor the other one's as the first is handed over
      const f = D.focused,
        s = f === o ? q : o;
      for (let i = 0; i < 40; i++) {
        p.pos.set(f.drop.x, f.drop.y + 20, f.drop.z);
        D.approach.update(1 / 60, p.pos, f.drop, f.wall);
        D._fly(f, 1 / 60);
        D._fly(s, 1 / 60);
      }
      const before = s.drone.margin;
      D._deliver(f);
      for (let i = 0; i < 3; i++) D.approach.update(1 / 60, p.pos, s.drop, s.wall), D._fly(s, 1 / 60);
      out.after = Math.max(out.after || 0, Math.abs(s.drone.margin - before));
    }
    // what the race was won by is what the sign said as it was
    D = shift(0);
    out.lead = [];
    for (let n = 0; n < 5; n++) {
      o = window.__race(D, 3);
      for (let i = 0; i < 60 && o.state === 'carried'; i++) {
        p.pos.set(o.drop.x + (60 - i), o.drop.y + 9, o.drop.z);
        p.vel.set(-30, 0, 0);
        const m = o.drone.margin;
        D.update(1 / 60);
        if (o.state === 'done') out.lead.push(+(D.lastEvent.lead - m).toFixed(2));
      }
    }
    // an order does not go stale while they are busy with another
    D = shift(0);
    const b = D._newOrder();
    o = window.__race(D, 0.1);
    p.pos.set(b.pick.x + 300, 200, b.pick.z);
    for (let i = 0; i < 60 * 30; i++) (o.drone.left = 60), D.update(1 / 60), p.pos.set(b.pick.x + 300, 200, b.pick.z);
    out.stale = [D.board.includes(b)];
    D._deliver(o);
    b.idle = 0;
    D._clear = () => {};
    for (let i = 0; i < 60 * 28; i++) D.update(1 / 60), p.pos.set(b.pick.x + 300, 200, b.pick.z);
    out.stale.push(D.board.includes(b));
    // closing the app in a race that is being lost is losing it; in one that is being won it costs nothing
    const shut = (margin, stake = 0, insure = 0) => {
      D = shift(0, { streak: 6 });
      g.run.mods.insure = insure;
      o = window.__race(D, 0.1);
      o.stake = stake;
      o.drone.margin = margin;
      g.save.data.pending = { id: 'midtown', got: 1, ink: [], pay: 100 };
      g.run.coins = 100; // (what the shift has made is what is paid)
      D.park();
      let paid = 0;
      const copy = { data: JSON.parse(JSON.stringify(g.save.data)), addCoins: (n) => (paid = n), addXp() {} };
      bankPending(copy);
      delete g.save.data.pending;
      return copy.data.streak + ':' + paid + (copy.data.owe === undefined ? '' : '!');
    };
    out.shut = [shut(5, 40), shut(-5), shut(-5, 40), shut(-5, 400), shut(-5, 40, 1)];
    // races thrown do not soften the last call, and leaving does not slow the drones
    D = shift(0);
    o = D._newOrder();
    o.last = true;
    const v = D._pace(o);
    D.ease = 5;
    out.soft = +(D._pace(o) / v).toFixed(3);
    D = shift(0);
    window.__race(D, 0.1);
    g.run.abandon();
    out.left = g.save.data.ease;
    // Harlem's flagship beaten again brings in a third rule
    const R = streetRule('harlem', 11, 0, ['fidi']);
    out.three = ['jam', 'market', 'roofs', 'storm'].filter((k) => R[k] || (k === 'storm' && (R.wet || R.gale))).length;
    // looking at another district does not deal the first mod again
    const names = () => [...document.querySelectorAll('.mod .n')].map((x) => x.textContent).join();
    g.toHub();
    g.menus.pack(0, () => {});
    const n0 = names();
    g.menus.closeOverlay();
    g.menus.pack(1, () => {});
    g.menus.closeOverlay();
    g.menus.pack(0, () => {});
    out.pack = [n0 !== '', names() === n0];
    g.menus.closeOverlay();
    return out;
  });
  ok(fair.wall[0] && fair.wall[1] === 5, 'running up a wall does not move the number', fair.wall);
  ok(fair.extra.length >= 5 && fair.extra.every((k) => Math.abs(k - 1) < 0.02), 'a second order adds what its chip says it will', fair.extra);
  ok(Math.max(...fair.leap) < 0.5 && fair.after < 1.2, 'the number does not leap as a second order is taken, or the first handed over', [
    fair.leap,
    fair.after,
  ]);
  ok(
    fair.then.every((k) => Math.abs(k) < 5),
    '...and comes to about what the chip said it would',
    fair.then,
  );
  ok(fair.lead.length === 5 && fair.lead.every((k) => Math.abs(k) < 0.8), 'a race is won by what the sign said', fair.lead);
  ok(fair.stale[0] && !fair.stale[1], 'an order waits while another is carried, and goes when nobody comes for it', fair.stale);
  ok(
    fair.shut.join() === '6:100,3:100,3:60,3:0,6:100',
    'closing the app in a race being lost is losing it, bet and all; in one being won, or insured, it is not',
    fair.shut,
  );
  ok(fair.soft === 1 && fair.left === 0, 'races thrown do not soften the last call, nor does leaving slow the drones', [fair.soft, fair.left]);
  ok(fair.three === 3, 'Harlem’s ranks bring in a third rule', fair.three);
  ok(fair.pack[0] && fair.pack[1], 'looking at another district does not deal the first mod again', fair.pack);

  // ---------------------------------------------------------------- what the race is played by
  const play = await page.evaluate(() => {
    const g = game,
      p = g.player,
      out = {};
    const shift = (ci) => {
      const D = window.__shift(ci);
      g.run.offerDraft = () => false;
      D.events = [];
      D.sinceDrop = 1e3;
      return D;
    };
    const step = (n, inp = {}) => {
      for (let i = 0; i < n; i++) g.step(1 / 60, { ...window.__idle, ...inp });
    };
    // near the door with a clear view of it, a press throws the line at it: there and handed over in a moment
    let D = shift(0),
      o = window.__race(D, 0.1);
    const s = g.world.streets.nearest(o.drop.x, o.drop.z, 60),
      L = Math.hypot(s.dx, s.dz) || 1;
    for (const k of [34, -34]) {
      p.reset(o.drop.x + (s.dx / L) * k, o.drop.y + 18, o.drop.z + (s.dz / L) * k, 0);
      p.mode = 'air';
      p.vel.set((-s.dx / L) * Math.sign(k) * 6, 2, (-s.dz / L) * Math.sign(k) * 6);
      step(4);
      out.saw = !!p.doorAt;
      if (out.saw) break;
    }
    let thrown = 0;
    p.on('doorLine', () => thrown++);
    let n = 0;
    while (n < 150 && o.state === 'carried') step(1, { hold: true }), n++;
    out.door = [thrown > 0, o.state, +(n / 60).toFixed(2)];
    // with the corner of a block in the way it goes to where the door is seen from, and at the foot of a tower up the face of
    // it: held, it is thrown again from there, and there is no door that is near and cannot be finished at
    out.ways = { round: [], up: [] };
    for (let seed = 1; seed < 60 && (out.ways.round.length < 3 || out.ways.up.length < 3); seed++) {
      g.startShift(seed % 2 ? 0 : 3, { seed });
      for (let i = 0; i < 60 * 9 && g.run.state === 'intro'; i++) step(1);
      D = g.run.dispatch;
      D.events = [];
      g.run.offerDraft = () => false;
      o = D.board.find((q) => q.drop.y > 45) || D.board[0];
      if (!o) continue;
      D.board.splice(D.board.indexOf(o), 1);
      D._take(o);
      const high = o.drop.y > 45,
        kind = high ? 'up' : 'round';
      if (out.ways[kind].length >= 3) continue;
      for (let k = 0; k < 32; k++) {
        const a = (k * Math.PI) / 8,
          far = k < 16 ? 34 : 50,
          x = o.drop.x + Math.sin(a) * far,
          z = o.drop.z + Math.cos(a) * far,
          y = high ? 12 : o.drop.y + 14;
        if (g.world.city.maxHeightNear(x, z, 3) > y - 6) continue;
        p.reset(x, y, z, Math.atan2(x - o.drop.x, z - o.drop.z));
        p.mode = 'air';
        p.vel.set(0, 2, 0);
        step(2);
        if (!p.doorAt || !p.doorAt.of) continue;
        const said = g.cues.cur?.id;
        let t = 0;
        while (t < 60 * 8 && o.state === 'carried') step(1, { hold: t % 90 > 6 }), t++;
        out.ways[kind].push([o.state, +(t / 60).toFixed(1), said || '']);
        break;
      }
    }
    // well clear of the drone it falls away for real, and nothing points at it; when it gains again the courier is told
    D = shift(0);
    o = window.__race(D, 0.5);
    const said = [];
    const say = g.run.say;
    g.run.say = (t, ...a) => (said.push(t), say.call(g.run, t, ...a));
    const hang = () => ((p.mode = 'air'), p.vel.set(0, 0, 0), p.pos.set(o.pick.x, o.pick.y + 40, o.pick.z));
    o.drone.left += 26;
    for (let i = 0; i < 330; i++) hang(), step(1); // (long enough for "in front" to have been said, and done with)
    g.hud.update(1 / 60); // (it is drawn with the frame, and there has been none)
    out.lost = [
      o.drone.lost,
      o.drone.margin > 6,
      Math.round(Math.hypot(o.drone.pos.x - p.pos.x, o.drone.pos.z - p.pos.z)),
      !g.hud.dsp.dpt.classList.contains('hide'),
    ];
    o.drone.left -= o.drone.margin - 1.5;
    for (let i = 0; i < 20; i++) hang(), step(1);
    out.back = [o.drone.lost, said.some((t) => /catching up/i.test(t))];
    // an order on the way to the door is said at its own pin, what it adds and how the race would stand, and not twice over
    out.bet = null;
    for (let seed = 1; seed < 40 && !out.bet; seed++) {
      g.startShift(0, { seed });
      for (let i = 0; i < 60 * 8 && g.run.state === 'intro'; i++) step(1);
      D = g.run.dispatch;
      D.events = [];
      step(270);
      o = D.board[0];
      if (!o) continue;
      D.board.splice(0, 1);
      D._take(o);
      step(4);
      const q = D.board.find((b) => D.onTheWay(b));
      if (!q) continue;
      const dx = q.pick.x - p.pos.x,
        dz = q.pick.z - p.pos.z,
        l = Math.hypot(dx, dz),
        k = Math.max(0, (l - 85) / l);
      p.reset(p.pos.x + dx * k, Math.max(30, q.pick.y + 32), p.pos.z + dz * k, Math.atan2(-dx, -dz));
      p.mode = 'air';
      p.vel.set((dx / l) * 14, 2, (dz / l) * 14);
      g.cam.yaw = p.heading;
      g.cam.snap();
      for (let i = 0; i < 24; i++) g.update(1 / 60);
      g.render(1 / 60);
      g.hud.update(1 / 60);
      if (!D.onTheWay(q) || g.hud.dsp.bet.classList.contains('hide')) continue;
      const chip = [...g.hud.dsp.chips.children].find((b) => b._o === q),
        up = D.quote(q);
      out.bet = [
        g.hud.dsp.bet.textContent,
        Math.abs(parseInt(g.hud.dsp.bet.textContent.match(/\d+/)[0], 10) - (up.pay + up.extra)) < 4,
        chip.classList.contains('there'),
        q.pin.wide === 1,
        [...g.hud.dsp.chips.children].filter((b) => b._o.state === 'open' && !b.classList.contains('hide')).length,
      ];
    }
    g.toHub();
    return out;
  });
  ok(
    play.saw && play.door[0] && play.door[1] === 'done' && play.door[2] < 1.6,
    'near a door, a press throws the line at it and that is the delivery',
    play.door,
  );
  ok(
    play.ways.round.length === 3 && play.ways.round.every((w) => w[0] === 'done' && w[1] < 5),
    'near a door with a corner in the way, held presses are enough to get round to it',
    play.ways.round,
  );
  ok(
    play.ways.up.length > 0 && play.ways.up.every((w) => w[0] === 'done' && w[1] < 8),
    '...and at the foot of a tower, to get up to one on its roof',
    play.ways.up,
  );
  ok(play.lost[0] && play.lost[1] && play.lost[2] > 45 && !play.lost[3], 'a drone well beaten falls away, and nothing points back at it', play.lost);
  ok(!play.back[0] && play.back[1], '...and when it gains again the courier is told', play.back);
  ok(
    play.bet && /^Both \+\d+then (level|[+−]\d+ s)$/.test(play.bet[0]) && play.bet[1] && play.bet[2] && play.bet[3] && play.bet[4] === 1,
    'an order on the way says what it adds at its own pin, and only there',
    play.bet,
  );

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
    g.save.data.chapters.midtown = { stars: 0, best: 0, clears: 0, got: 10, shifts: 2, freed: false };
    out.lose = play(false);
    g.toHub();
    g.save.data.chapters.midtown = { stars: 0, best: 0, clears: 0, got: 10, shifts: 2, freed: false };
    out.win = play(true);
    out.chelsea = g.save.chapterUnlocked(1);
    out.rosa = !!g.save.data.suits.rosa;
    g.toHub();
    return out;
  });
  ok(sd.lose.over && !sd.lose.victory && sd.lose.theirs >= sd.lose.need && !sd.lose.freed, 'a showdown the flagship wins leaves the district held', sd.lose);
  ok(sd.win.over && sd.win.victory && sd.win.mine >= sd.win.need && sd.win.freed, 'taking most of the stops frees the district', sd.win);
  const sk = await page.evaluate(() => {
    const g = game;
    g.save.data.chapters.midtown = { stars: 0, best: 0, clears: 0, got: 10, shifts: 2, freed: false };
    g.startShift(0, { showdown: true, seed: 5 });
    const S = g.run.showdown,
      p = g.player;
    const step = (s) => {
      for (let i = 0; i < s * 60; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
    };
    for (let i = 0; i < 60 * 12 && !(S.count <= 0 && S.racer?.phase === 'race'); i++) step(1 / 60);
    step(2);
    p.reset(S.racer.pos.x - 4, S.racer.pos.y, S.racer.pos.z, 0);
    p.mode = 'air';
    p.vel.set(28, 0, 0);
    g.run.knocker.dashed();
    const e0 = S.racer.eta,
      worth = S._worth(true),
      live = S.live;
    step(0.2);
    const out = { worth, down: S.knocked === live, cost: +(S.racer.eta - (e0 - 0.2)).toFixed(1), rule: S.rule.name, dark: !!S.rule.dark };
    g.toHub();
    return out;
  });
  ok(
    sk.down && Math.abs(sk.cost - sk.worth) < 0.5 && sk.worth >= 2 && !sk.dark,
    'the first flagship can be knocked back, and its race has a marker to follow',
    sk,
  );
  ok(sd.chelsea && sd.rosa, 'freeing Midtown opens Chelsea and Rosa joins', { chelsea: sd.chelsea, rosa: sd.rosa });

  // ---------------------------------------------------------------- how a race opens, and what nobody chose
  const op = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      d = g.save.data,
      out = {},
      idle = window.__idle,
      { RAIN, GALE } = await import('/src/game/dispatch.js');
    d.stats.shifts = 9;
    // the door is ahead of whoever takes the order, and the order throws them at it
    let on = 0,
      all = 0,
      thrown = 0,
      quick = 1e9;
    for (const ci of [0, 1, 3]) {
      const D = window.__shift(ci);
      D.events = [];
      for (let i = 0; i < 10; i++) {
        const from = { x: p.pos.x, z: p.pos.z },
          o = D._newOrder();
        if (!o) continue;
        const ax = o.pick.x - from.x,
          az = o.pick.z - from.z,
          bx = o.drop.x - o.pick.x,
          bz = o.drop.z - o.pick.z;
        all++;
        on += ax * bx + az * bz > 0;
        // taken in the air on the way there
        const a = Math.hypot(ax, az);
        p.reset(o.pick.x, o.pick.y + 25, o.pick.z, Math.atan2(-ax, -az));
        p.mode = 'air';
        p.vel.set((ax / a) * 12, 0, (az / a) * 12);
        D.board.splice(D.board.indexOf(o), 1);
        D._take(o);
        thrown += p.vel.x * bx + p.vel.z * bz > 0;
        quick = Math.min(quick, Math.hypot(p.vel.x, p.vel.z));
        D._deliver(o);
        for (const q of [...D.board]) D._drop(q);
        D.spawnT = 1e9;
      }
    }
    out.ahead = [all, on, thrown, Math.round(quick)];
    // an ace is taken by going for it, and not by going past
    let D = window.__shift(0);
    D.events = [];
    D._place = (
      (f) => (a, b, c, m, k, q) =>
        f.call(D, a, b, c, m, k, { ...q, ace: true })
    )(D._place);
    const ace = D._newOrder();
    D._place = (
      (f) => (a, b, c, m, k, q) =>
        f.call(D, a, b, c, m, k, { ...q, ace: false })
    )(Object.getPrototypeOf(D)._place);
    const box = D._newOrder(),
      past = (secs) => {
        for (let i = 0; i < secs * 60; i++) {
          p.reset(ace.pick.x, ace.pick.y + 14, ace.pick.z, 0);
          p.mode = 'air';
          g.step(1 / 60, idle);
        }
        return ace.state;
      };
    D.focusId = null;
    out.first = D.focused === box && D._urgent() === box;
    D.focus(box.id);
    out.past = past(0.2);
    p.reset(ace.pick.x + 90, 40, ace.pick.z, 0);
    g.step(1 / 60, idle);
    D.focus(ace.id);
    out.meant = past(0.1);
    // a gale is there, and paid for, from the first order on; rain on top of it is paid for too
    d.chapters.uptown = { ...(d.chapters.uptown || {}), shifts: 2 };
    const k = (opts) => {
      window.__shift(4, opts);
      return +g.run.mods.coinMult.toFixed(2);
    };
    const flat = (window.__shift(0), g.run.mods.coinMult);
    out.gale = [k({}) - flat * (1 + GALE), k({ rain: true }) - flat * (1 + GALE) * (1 + RAIN.pay)].map((x) => Math.abs(x) < 0.02);
    out.tail = g.run.mods.tail > 1.5;
    // Relay's share is not bet on
    D = window.__shift(0);
    g.run.coins = 1e5;
    const q = D._newOrder();
    q.ace = true;
    D.sinceDrop = 99;
    const bare = D.stakeOf(q);
    g.run.mods.relay = true;
    D.sinceDrop = 1;
    out.relay = [D.quote(q).pay > bare * 1.2, Math.abs(D.stakeOf(q) - bare) <= 1];
    // three in the bag: each one's lead is by way of the doors before it
    D = window.__shift(0);
    D.events = [];
    p.stats.bag = 3;
    const three = [0, 1, 2].map(() => D._newOrder()).filter(Boolean);
    for (const o of three) (o.ace = false), D.board.splice(D.board.indexOf(o), 1), D._take(o);
    for (let i = 0; i < 10; i++) g.step(1 / 60, idle);
    const chain = three.map((o) => {
      let n = 0;
      for (let v = o.drone.via; v; v = v.via) n++;
      return n;
    });
    out.three = chain.sort().join();
    // a clock run out standing still is no shift
    D = window.__shift(0);
    const was = [d.stats.shifts, d.coins, d.xp + d.level * 1e6];
    g.run.end(true);
    out.still = [d.stats.shifts - was[0], d.coins - was[1], d.xp + d.level * 1e6 - was[2], g.run.result.stars];
    // the rule a district has is the one it is flown by, picked or not
    d.chapters.midtown.unpicked = true;
    g.toHub();
    g.startShift(0, { seed: 3 });
    out.kept = d.chapters.midtown.unpicked === undefined;
    // the page of a district past the last rule: which rules it is flown by, and what is switched on, set by a press; and
    // what comes of a shift seen through with it on
    Object.assign(d.chapters.midtown, {
      freed: true,
      rank: 7,
      rules: ['chelsea', 'downtown', 'chelsea', 'downtown', 'chelsea', 'quick', 'haul'],
      on: [],
      set: undefined,
      hard: undefined,
      got: 3,
    });
    g.toHub();
    g.menus.chapter = 0;
    g.menus.showHub();
    const hub = () => document.querySelector('.place').textContent,
      pressed = () =>
        [...document.querySelectorAll('.sheet [data-k][aria-pressed=true]')]
          .map((b) => b.dataset.k)
          .sort()
          .join(),
      press = (k) => document.querySelector('.sheet [data-k=' + k + ']').click();
    g.menus._details(0);
    out.page = [pressed(), /Harder/.test(hub())];
    press('quick');
    press('fidi');
    out.page.push(pressed(), /Harder, \+30%/.test(hub()));
    g.menus.closeOverlay();
    const finish = () => {
      window.__shift(0);
      const E = g.run.dispatch;
      E.tally.delivered = 9;
      E.tally.strip = ['d'];
      g.run.end(true);
      return +(g.run.result.hardest || 0).toFixed(2);
    };
    out.hard = [finish(), finish(), d.chapters.midtown.hard];
    g.toHub();
    return out;
  });
  ok(op.ahead[0] >= 20 && op.ahead[1] / op.ahead[0] > 0.9, 'a door is ahead of whoever takes its order', op.ahead);
  ok(op.ahead[2] / op.ahead[0] > 0.9 && op.ahead[3] >= 24, '...and taking it throws them toward it', op.ahead);
  ok(op.first && op.past === 'open' && op.meant === 'carried', 'an ace is taken by going for it, not by going past', [op.first, op.past, op.meant]);
  ok(op.gale[0] && op.gale[1] && op.tail, 'a gale blows and pays from the first order on, and rain with it pays as well', [op.gale, op.tail]);
  ok(op.relay[0] && op.relay[1], 'what Relay adds is on the sign and not in the bet', op.relay);
  ok(op.three === '0,1,2', 'with three in the bag, each lead is by way of the doors before it', op.three);
  ok(op.still.join() === '0,0,0,0', 'a clock run out standing still pays nothing', op.still);
  ok(op.kept, 'a rule not picked is kept once a shift is flown by it', op.kept);
  ok(
    op.page.join('|') === 'chelsea,downtown|false|chelsea,fidi,quick|true',
    'a district’s page sets its rules and its handicaps, and the hub says so',
    op.page,
  );
  ok(op.hard.join() === '0.3,0,0.3', 'the most a shift has been seen through with is kept, and said the first time', op.hard);

  ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
