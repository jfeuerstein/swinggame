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
      const runs = { good: [], fall: [], slow: [] };
      for (const [kind, k, stall] of [
        ['good', 1.17, 0],
        ['fall', 1.17, 8],
        ['slow', 0.75, 0],
      ]) {
        const D = window.__shift(ci),
          p = g.player,
          V = DRONE.v[ci] * k,
          home = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
        g.run.offerDraft = () => false;
        D.events = [];
        for (let n = 0; n < 6; n++) {
          D.clock = 300;
          D.streak = D.ease = D.tally.delivered = g.run.strikes = 0; // each from the start of a streak, against drones no loss has slowed, and no aces
          p.pos.set(home.x, home.y + 60, home.z);
          const o = D._newOrder();
          if (!o) continue;
          for (let i = 0; i < 60; i++) D.update(1 / 30);
          const waits = o.state === 'open' && o.drone.phase === 'hover';
          const A = { x: o.pick.x, y: o.pick.y + 10, z: o.pick.z },
            dt = 1 / 30,
            T = crow(o.pick, o.drop) / V + o.wall + stall; // (it flies through walls, so it is charged for them as a courier would be)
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
            lead = o.drone.eta;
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
      mid(r.fall) < 2.6 && mid(r.fall) < mid(r.good) / 2 && won(r.fall) < r.fall.length,
      name + ': one fall on the way makes it a photo finish, or loses it',
      sum(r.fall),
    );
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

  // ---------------------------------------------------------------- the streak, and the way back from a strike
  const heat = await page.evaluate(async () => {
    const g = game,
      D = window.__shift(1),
      r = g.run,
      out = {},
      { HEAT, EASE } = await import('/src/game/dispatch.js');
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
    out.want = [1 + 4 * HEAT.speed, 1 + 4 * HEAT.pay].map((v) => +v.toFixed(3));
    D._fail(o, 'late');
    out.lost = [D.streak, r.strikes];
    out.eased = +(D._pace(o) / (v0 * o.def.drone * (1 + D.streak * HEAT.speed))).toFixed(3); // three in a hundred for a strike
    win();
    win();
    const two = r.strikes;
    win();
    out.wiped = [two, r.strikes, D.streak];
    // a win by a clear few seconds is worth two, a close one one
    const by = (lead) => {
      const q = take(),
        s = D.streak;
      Object.defineProperty(q.drone, 'eta', { value: lead });
      D._deliver(q);
      return D.streak - s;
    };
    D.streak = 0;
    out.clear = [by(HEAT.clear + 0.5), by(HEAT.clear - 0.5)];
    // an ace lost takes the whole streak
    D.streak = 7;
    r.strikes = 0;
    const ace = take();
    ace.ace = true;
    D._fail(ace, 'late');
    out.ace = D.streak;
    // with no streak to lose, losing slows the drones instead, for the same pay; a win takes a notch of it back
    D.streak = D.ease = r.strikes = 0;
    const e = take(),
      ev = D._pace(e),
      ep = D._heatK();
    D._fail(e, 'late');
    r.strikes = 0;
    D._fail(take(), 'late');
    r.strikes = 0;
    out.ease = [D.ease, +(D._pace(e) / ev).toFixed(3), +(D._heatK() / ep).toFixed(3), 1 - 2 * EASE.speed];
    win();
    out.ease.push(D.ease);
    for (let i = 0; i < 9; i++) D.streak = r.strikes = 0, D._fail(take(), 'late'); // prettier-ignore
    out.most = [D.ease, EASE.max];
    D.out = false;
    D.ease = r.strikes = 0;
    // an order nobody takes costs nothing
    const s0 = r.strikes,
      n = D._newOrder();
    D._drop(n);
    out.quiet = [n.state, r.strikes - s0, D.board.includes(n)];
    for (let i = 0; i < 60 * 5; i++) D.update(1 / 60);
    out.home = !n.drone.e || n.drone.e.dead;
    return out;
  });
  ok(heat.speed === heat.want[0] && heat.pay === heat.want[1], 'a streak brings quicker drones and better pay', heat);
  ok(heat.lost[0] === 2 && heat.lost[1] === 1 && heat.eased === 0.97, 'a race lost is a strike and half the streak, and the drones ease off', heat);
  ok(heat.clear[0] === 2 && heat.clear[1] === 1, 'a clear win counts twice toward the streak', heat.clear);
  ok(heat.ace === 0, 'an ace lost takes the whole streak', heat.ace);
  ok(
    heat.ease[0] === 2 && heat.ease[1] === heat.ease[3] && heat.ease[2] === 1 && heat.ease[4] === 1 && heat.most[0] === heat.most[1],
    'with no streak to lose, a loss slows the drones for the same pay, to a limit, and a win takes it back',
    [heat.ease, heat.most],
  );
  ok(heat.wiped[0] === 1 && heat.wiped[1] === 0, 'three wins in a row wipe a strike out', heat.wiped);
  ok(heat.quiet[0] === 'closed' && heat.quiet[1] === 0 && !heat.quiet[2] && heat.home, 'an order let go is no strike, and its drone goes home', heat);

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
  const kn = await page.evaluate(() => {
    const g = game,
      p = g.player,
      out = {},
      idle = { hold: false, steer: 0, lift: 0, events: [] };
    const step = (s, inp = idle) => {
      for (let i = 0; i < s * 60; i++) g.step(1 / 60, inp);
    };
    // through a drone at speed
    const ram = (d) => {
      p.reset(d.pos.x - 2.5, d.pos.y, d.pos.z, 0);
      p.mode = 'air';
      p.vel.set(26, 0, 0);
      step(0.15);
    };
    let D = window.__shift(0);
    D.events = [];
    let o = window.__race(D);
    const eta0 = o.drone.eta,
      at0 = o.t;
    ram(o.drone);
    out.knock = {
      hit: !!o.drone.hit,
      cost: +(o.drone.eta - (eta0 - (o.t - at0))).toFixed(1),
      up: p.vel.y > 0,
      knocks: D.tally.knocks,
      hop: g.run.stat.knocks,
    };
    // it is hit once, and when it wins it is at the door it wins at
    out.again = D._targets().length;
    for (let i = 0; i < 60 * 90 && o.state === 'carried'; i++) g.step(1 / 60, idle);
    out.there = [o.state, Math.round(Math.hypot(o.drone.pos.x - o.drop.x, o.drone.pos.z - o.drop.z))];

    // a boost goes for a drone in front of the hero
    D = window.__shift(0);
    D.events = [];
    o = window.__race(D);
    p.reset(o.drone.pos.x, o.drone.pos.y - 9, o.drone.pos.z + 22, 0);
    p.mode = 'air';
    p.vel.set(0, 0, -14);
    p.dash = 1;
    step(0.1);
    out.sign = !!p.knockAt && g.cues && g.cues.cur ? g.cues.cur.id : !!p.knockAt;
    g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: ['boost'] });
    step(1);
    out.boost = !!o.drone.hit;
    // a boost out of the Flow is as good as one with a charge
    D = window.__shift(0);
    D.events = [];
    o = window.__race(D);
    p.reset(o.drone.pos.x, o.drone.pos.y - 9, o.drone.pos.z + 22, 0);
    p.mode = 'air';
    p.vel.set(0, 0, -14);
    p.dash = 0;
    g.run.flow = 90;
    step(0.1);
    out.burn = !!p.knockAt;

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
    const pr = D._event('priority') && D.board.find((q) => q.priority);
    out.priority = pr ? +(pr.pay / ((pr.def.pay + 0.06 * pr.dist) * (pr.sky ? 1.6 : 1))).toFixed(2) : 0;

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
  ok(
    kn.knock.hit && Math.abs(kn.knock.cost - 3) < 0.4 && kn.knock.up && kn.knock.knocks === 1,
    'flying through a drone knocks it three seconds back and bounces the hero up',
    kn.knock,
  );
  ok(kn.again === 0, '...once an order', kn.again);
  ok(kn.there[0] !== 'carried' && kn.there[1] < 12, 'a drone that wins is at the door when it does', kn.there);
  ok(kn.burn, '...and so does one burned out of the Flow', kn.burn);
  ok(kn.idle === false, 'the network does not go down with nobody racing', kn.idle);
  ok(kn.sign && kn.boost, 'a boost goes for the drone in front of you', { sign: kn.sign, hit: kn.boost });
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

  // ---------------------------------------------------------------- the mods that change the rules
  const md = await page.evaluate(() => {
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
    // Good Arm: from 25 m off
    let D = shift('goodarm');
    let o = D._newOrder();
    go(o.pick);
    p.reset(o.drop.x + 25, o.drop.y + 6, o.drop.z, 0);
    p.mode = 'air';
    g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
    out.arm = o.state;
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
    g.run.pickMod({ id: 'rush', onPick: (r) => r.dispatch.cutClock(60) });
    out.cut = Math.round(c1 - D.clock);
    // Insurance
    D = shift('insurance');
    g.run.strike('LATE', 'x');
    const s1 = g.run.strikes;
    g.run.strike('LATE', 'x');
    out.insured = [s1, g.run.strikes];
    // the Flow is a share of the pay, and the card says so
    D = shift();
    o = D._newOrder();
    const a = D.quote(o).pay;
    g.run.tier = 5;
    out.flow = +(D.quote(o).pay / a).toFixed(2);
    return out;
  });
  ok(md.arm === 'done', 'Good Arm delivers from 25 m away', md.arm);
  ok(
    md.relay[0] === md.relay[1] && md.relay[2] && Math.abs(md.extra - 8) < 0.5,
    'Relay refills the boosts and throws the hero on; Time and a Half puts seconds back',
    { ...md.relay, extra: md.extra },
  );
  ok(md.alone === 0.75 && md.two === 2.2, 'Double Up: less alone, far more together', [md.alone, md.two]);
  ok(md.rush[0] <= 200 && md.rush[0] > 192 && md.rush[1] === 1.33 && md.cut === 60, 'Rush Hour takes forty seconds and pays a third more', {
    ...md.rush,
    cut: md.cut,
  });
  ok(md.insured[0] === 0 && md.insured[1] === 1, 'Insurance forgives one strike', md.insured);
  ok(md.flow === 1.5, 'top Flow is worth half as much again, and the card shows it', md.flow);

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
    // the clock out and the bag empty: the last call is close by, with an ace on it, for triple
    D._deliver(o);
    D.clock = 0.01;
    for (let i = 0; i < 30; i++) g.step(1 / 60, idle);
    out.read = !D.last; // (a moment for the last delivery to be read first)
    for (let i = 0; i < 60; i++) g.step(1 / 60, idle);
    const last = D.board[0];
    out.last = last && [last.last, last.ace, Math.round(Math.hypot(last.pick.x - p.pos.x, last.pick.z - p.pos.z))];
    // what was delivered is in the save as it happens, and an app closed there and then loses none of it
    D = quiet(window.__shift(0, { streak: 4 }));
    out.carried = D.streak;
    o = window.__race(D, 0.1);
    D._deliver(o);
    const rec = g.save.data.chapters.midtown || {},
      got = rec.got || 0;
    out.kept = [g.save.data.streak, !!g.save.data.pending, g.save.data.pending?.got];
    const copy = { data: JSON.parse(JSON.stringify(g.save.data)), addCoins(n) { this.paid = n; } }; // prettier-ignore
    out.banked = [bankPending(copy)?.got, copy.data.chapters.midtown.got - got, copy.paid > 0, copy.data.pending === undefined];
    // walking out on a race costs the streak what losing it would; starting over banks what there was
    o = window.__race(D, 0.1);
    g.run.abandon();
    out.walked = [g.save.data.streak, g.save.data.chapters.midtown.got - got, g.save.data.pending === undefined];
    // the daily starts everyone level
    g.save.data.streak = 6;
    g.startShift(null, { daily: '2026-12-18' });
    out.daily = g.run.dispatch.streak;
    // a third strike closes the board, but not the shift: the last call is still to come, and it can save it
    const struck = (won) => {
      const E = quiet(window.__shift(0));
      const q = window.__race(E, 0.1);
      E._newOrder();
      g.run.strikes = g.run.mods.strikes - 1;
      E._fail(q, 'late');
      const shut = !E.board.length && !g.run.over;
      for (let i = 0; i < 60 * 3; i++) g.step(1 / 60, idle);
      const l = E.last;
      if (!l) return [shut, false];
      E.board.splice(E.board.indexOf(l), 1);
      E._take(l);
      if (won) E._deliver(l);
      else E._fail(l, 'late');
      const n = E.counts;
      for (let i = 0; i < 60 * 3; i++) g.step(1 / 60, idle);
      return [shut, true, g.run.over, !!g.run.result?.victory, n];
    };
    out.saved = struck(true);
    out.sunk = struck(false);
    // ...and one in overtime is the same
    D = quiet(window.__shift(0));
    o = window.__race(D, 0.1);
    D.clock = 0;
    g.step(1 / 60, idle);
    g.run.strikes = g.run.mods.strikes - 1;
    D._fail(o, 'late');
    for (let i = 0; i < 60 * 3; i++) g.step(1 / 60, idle);
    out.out = [g.run.over, !!D.last];
    // a head start for the drone is one it can use
    const eta = (delay) => {
      const E = quiet(window.__shift(0));
      g.run.mods.droneDelay = delay;
      return window.__race(E, 0).drone.eta;
    };
    out.delay = +(eta(0) - eta(-1)).toFixed(2);
    // tricks still in the air at the door are paid for
    D = quiet(window.__shift(0));
    g.run.mods.showboat = 9;
    o = window.__race(D, 0.1);
    const asked = [];
    D.did = (w) => asked.push(w);
    p.chain = [{ name: 'a', move: true, pts: 1 }, { name: 'b', pts: 1 }]; // prettier-ignore
    const c0 = g.run.coins;
    D._openTricks();
    D._openTricks();
    out.tricks = [asked.join(), Math.round(g.run.coins - c0)];
    p.chain = [];
    // a priority order does not take a place on the board from the others
    D = quiet(window.__shift(0));
    D._event('priority');
    D.spawnT = 0;
    p.reset(p.pos.x, p.pos.y + 30, p.pos.z, 0);
    for (let i = 0; i < 60 * 6; i++) g.step(1 / 60, idle);
    out.board = [D.board.filter((q) => q.priority).length, D.board.filter((q) => !q.priority).length];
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
  ok(
    arc.carried === 4 &&
      arc.kept[0] === 6 && // (won by a street: two)
      arc.kept[1] &&
      arc.kept[2] >= 1 &&
      arc.daily === 0,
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
  ok(arc.walked[0] === 3 && arc.walked[1] === arc.kept[2] && arc.walked[2], 'starting over keeps the deliveries, and costs the race under way', arc.walked);
  ok(
    arc.saved[0] && arc.saved[1] && arc.saved[2] && arc.saved[3] && arc.saved[4] === 3,
    'a third strike closes the board, and winning the last call saves the shift and counts three',
    arc.saved,
  );
  ok(arc.sunk[0] && arc.sunk[1] && arc.sunk[2] && !arc.sunk[3] && arc.sunk[4] === 0, '...and losing it ends the shift there', arc.sunk);
  ok(!arc.out[0] && arc.out[1], 'a third strike in overtime leaves the last call too', arc.out);
  ok(Math.abs(arc.delay - 1) < 0.05, 'a drone that leaves a second sooner is a second quicker', arc.delay);
  ok(arc.tricks[0] === 'trick' && arc.tricks[1] === 9, 'a trick still in the air at the door counts, once', arc.tricks);
  ok(arc.board[0] === 1 && arc.board[1] === 2, 'a priority order comes on top of the two on the board', arc.board);
  ok(new Set(arc.rules).size === 6 && arc.storm.join() === 'false,true,false,true' && arc.roofs >= 6, 'each district is flown by a rule of its own', {
    rules: arc.rules,
    storm: arc.storm,
    roofs: arc.roofs,
  });

  // ---------------------------------------------------------------- a raid on a free district, and what the regulars give
  const rd = await page.evaluate(() => {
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
    out.rate = o1 ? +(o1.pay / (o1.def.pay + 0.06 * o1.dist)).toFixed(2) : 0;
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
    // two strikes with the Red Ledger on, and none of it in a daily
    d.keeps.ledger = 1;
    d.charm = 'ledger';
    g.startShift(0, { seed: 3 });
    out.ledger = [g.run.mods.strikes, g.run.mods.coinMult];
    g.run.strike('LATE', 'x');
    g.run.strike('LATE', 'x');
    out.off = g.run.dispatch.out && !g.run.dispatch.board.length;
    g.startShift(null, { daily: '2026-12-18' });
    out.daily = [g.run.mods.strikes, !g.run.dispatch.raid];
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
    rd.ledger[0] === 2 && Math.abs(rd.ledger[1] - 1.3) < 1e-6 && rd.off && rd.daily[0] === 3 && rd.daily[1],
    'the Red Ledger: 30% more pay, two strikes, and not in a daily',
    rd,
  );

  // ---------------------------------------------------------------- what each district, each mod and a second order are worth
  const pay = await page.evaluate(async () => {
    const g = game,
      p = g.player,
      out = {},
      { streetRule } = await import('/src/game/dispatch.js'),
      { ORDER, RANK } = await import('/src/game/campaign.js');
    const shift = (ci, opts) => {
      const D = window.__shift(ci, opts);
      g.run.offerDraft = () => false;
      D.events = [];
      D.sinceDrop = 1e3;
      return D;
    };
    // market hours: an order falls until it is taken, and stays where it was
    let D = shift(3),
      o = D._newOrder();
    const at = (t) => ((o.t = t), D._ruleK(o)); // (the rule's share of its price: a package has bonuses of its own)
    const now = at(0);
    out.market = [+(at(5) / now).toFixed(3), +(at(60) / now).toFixed(3), +(at(90) / now).toFixed(3)];
    o.t = 5;
    const five = D._ruleK(o);
    D.board.splice(D.board.indexOf(o), 1);
    D._take(o);
    o.t = 60;
    out.frozen = +(D._ruleK(o) / five).toFixed(3);
    // gridlock: an order that touches the street loses its bonus
    D = shift(2);
    o = window.__race(D, 0.1);
    const dry = D.quote(o).pay;
    o.street = true;
    out.jam = +(dry / D.quote(o).pay).toFixed(3);
    // a storm is wet every other time and blows the times between; nobody without the grip is sent out in the rain
    out.storm = [0, 1, 2, 3].map((n) => (streetRule('uptown', 11, n).wet ? 'wet' : streetRule('uptown', 11, n).gale ? 'gale' : ''));
    // a rank brings in another district's rule, better pay and quicker drones
    out.ranks = [0, 1, 2, 5].map((n) => streetRule('midtown', 11, 0, n).name || '');
    out.own = streetRule('chelsea', 11, 0, 1).roofs === true && Object.keys(streetRule('chelsea', 11, 0, 1)).length > 3;
    const ch = (g.save.data.chapters.midtown ||= {}),
      was = JSON.stringify(ch);
    Object.assign(ch, { freed: true, rank: 0, got: 0 });
    D = shift(0);
    o = D._newOrder();
    const v = D._pace(o);
    D.rank = 2;
    out.rank = [+(D._pace(o) / v).toFixed(3), +(1 + 2 * RANK.speed).toFixed(3)];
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
    g.run.mods.bumper = 1;
    const up = D.quote(o).pay - base;
    o.drone.hit = true;
    const down = D.quote(o).pay - base;
    g.run.mods.bumper = 0;
    out.mods = { led: Math.abs(led - 0.15) < 1e-9 && far[0] === far[1], relay: quick > 0 && slow === 0, wreck: up === 0 && down > 0 };
    // two at once pays more and slows the courier, but not when the second is on the first one's doorstep
    D = shift(0);
    o = window.__race(D, 0.1);
    const far2 = { ...D._newOrder() },
      near = { ...far2, pick: { ...o.drop } };
    far2.pick = { x: o.drop.x + 400, y: o.drop.y, z: o.drop.z };
    p.pos.set(o.drop.x + 700, 60, o.drop.z);
    out.stack = [!!D._stacks(far2), !!D._stacks(near)];
    // three others at a draft, for tips, twice as many each time
    D = shift(0);
    g.run.coins = 500;
    g.run.redraws = 0;
    const had = [{ id: 'hot' }],
      costs = [];
    for (let i = 0; i < 3; i++) {
      const c = g.run.coins,
        more = g.run.redraw(had);
      costs.push([c - g.run.coins, more.length, more.some((m) => m.id === 'hot')]);
    }
    out.redraw = costs;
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
    g.save.data.chapters.midtown = JSON.parse(was);
    return out;
  });
  ok(
    pay.market[0] < 0.9 && pay.market[1] === 0.5 && pay.market[2] === 0.5 && pay.frozen === 1,
    'market hours: an order falls to half until it is taken, then holds',
    [pay.market, pay.frozen],
  );
  ok(pay.jam === 1.25, 'gridlock: an order kept off the street pays a quarter more', pay.jam);
  ok(pay.storm.join() === 'gale,wet,gale,wet', 'a storm front is wet every other shift, and blows the ones between', pay.storm);
  ok(
    pay.ranks[0] === '' && pay.ranks[1] && pay.ranks[2] !== pay.ranks[1] && pay.own && pay.rank[0] === pay.rank[1],
    'a rank brings another district’s rule and quicker drones',
    [pay.ranks, pay.rank],
  );
  ok(pay.mods.led && pay.mods.relay && pay.mods.wreck, 'Head Start, Relay and Wrecking Ball pay for the race they help win', pay.mods);
  ok(pay.stack[0] && !pay.stack[1], 'two orders stack, but not on the first one’s doorstep', pay.stack);
  ok(
    pay.redraw.map((c) => c[0]).join() === '40,80,160' && pay.redraw.every((c) => c[1] === 3 && !c[2]),
    'three others at a draft cost tips, twice as many each time',
    pay.redraw,
  );
  ok(
    pay.again[0] && pay.again[1] === 0 && pay.raised[0] === 1 && pay.raised[1] === 1 && pay.raised[2] === 0 && pay.raised[3] && !pay.raised[4],
    'beating a free district’s flagship again is a rank, and frees nothing twice',
    [pay.again, pay.raised],
  );
  ok(
    / II$/.test(pay.hub[0]) && /0 of 12/.test(pay.hub[1]) && pay.ruled[0] === 1 && pay.ruled[1],
    '...the hub says so, and its next race has a rule of its own',
    [pay.hub, pay.ruled],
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
    const e0 = S.racer.eta,
      live = S.live;
    step(0.2);
    const out = { down: S.knocked === live, cost: +(S.racer.eta - (e0 - 0.2)).toFixed(1), rule: S.rule.name, dark: !!S.rule.dark };
    g.toHub();
    return out;
  });
  ok(sk.down && sk.cost > 2.4 && !sk.dark, 'the first flagship can be knocked back, and its race has a marker to follow', sk);
  ok(sd.chelsea && sd.rosa, 'freeing Midtown opens Chelsea and Rosa joins', { chelsea: sd.chelsea, rosa: sd.rosa });

  ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
