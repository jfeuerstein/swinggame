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

  // ---------------------------------------------------------------- knocking the drones about, and the shift's surprises
  const kn = await page.evaluate(() => {
    const g = game,
      p = g.player,
      out = {},
      idle = { hold: false, steer: 0, lift: 0, events: [] };
    const step = (s, inp = idle) => {
      for (let i = 0; i < s * 60; i++) g.step(1 / 60, inp);
    };
    const fly = (o) => {
      // its drone, up and on its way
      for (let i = 0; i < 60 * 40 && o.drone.phase === 'wait'; i++) g.run.dispatch._drone(o, 1 / 60);
      for (let i = 0; i < 90; i++) g.run.dispatch._drone(o, 1 / 60);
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
    let o = D._newOrder();
    fly(o);
    const eta0 = D.droneETA(o),
      at0 = o.t;
    ram(o.drone);
    out.knock = {
      hit: !!o.drone.hit,
      cost: +(D.droneETA(o) - (eta0 - (o.t - at0))).toFixed(1),
      up: p.vel.y > 0,
      knocks: D.tally.knocks,
      hop: g.run.stat.knocks,
    };
    // it is hit once, and still gets there when its card says
    out.again = D._targets().length;
    let t = 0;
    const eta1 = D.droneETA(o);
    while (o.state === 'open' && t < 60) {
      D._drone(o, 1 / 60);
      t += 1 / 60;
    }
    out.honest = +(t - eta1).toFixed(2);

    // an order it has made off with comes back into the bag, and off Halcyon's tally
    while (o.drone.phase !== 'fly2') D._drone(o, 1 / 60);
    for (let i = 0; i < 60; i++) D._drone(o, 1 / 60);
    const lost = D.tally.lost;
    o.drone.hit = false;
    ram(o.drone);
    out.steal = { state: o.state, bag: D.bag.length, lost: [lost, D.tally.lost], pin: !!o.pin };

    // a boost goes for a drone in front of the hero
    D = window.__shift(0);
    D.events = [];
    o = D._newOrder();
    fly(o);
    o.drone.v = 0;
    p.reset(o.drone.pos.x, o.drone.pos.y - 9, o.drone.pos.z + 26, 0);
    p.mode = 'air';
    p.vel.set(0, 0, -14);
    p.dash = 1;
    step(0.2);
    out.sign = !!p.knockAt && g.cues && g.cues.cur ? g.cues.cur.id : !!p.knockAt;
    g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: ['boost'] });
    step(1);
    out.boost = !!o.drone.hit;

    // Halcyon's network down: every drone stops, and the race with it
    D = window.__shift(0);
    D.events = [];
    o = D._newOrder();
    fly(o);
    const was = { ...o.drone.pos },
      e0 = D.droneETA(o);
    D._event('blackout');
    p.reset(D.run.center.x, 200, D.run.center.z, 0);
    step(5);
    out.dark = { moved: Math.hypot(o.drone.pos.x - was.x, o.drone.pos.z - was.z), eta: D.droneETA(o) - e0 };
    step(14);
    out.back = D.dark === 0 && D.droneETA(o) < e0;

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
    kn.knock.hit && Math.abs(kn.knock.cost - 5) < 0.2 && kn.knock.up && kn.knock.knocks === 1,
    'flying through a drone knocks it five seconds back and bounces the hero up',
    kn.knock,
  );
  ok(kn.again === 0 && Math.abs(kn.honest) < 0.2, '...once an order, and its time to the door is still the truth', { targets: kn.again, off: kn.honest });
  ok(
    kn.steal.state === 'carried' && kn.steal.bag === 1 && kn.steal.lost[1] === kn.steal.lost[0] - 1 && kn.steal.pin,
    'knock one that has your order and you have it back',
    kn.steal,
  );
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
    md.relay[0] === md.relay[1] && md.relay[2] && Math.abs(md.extra - 7) < 0.5,
    'Relay refills the boosts and throws the hero on; Time and a Half puts seconds back',
    { ...md.relay, extra: md.extra },
  );
  ok(md.alone === 0.75 && md.two === 1.7, 'Double Up: less alone, far more together', [md.alone, md.two]);
  ok(md.rush[0] <= 240 && md.rush[0] > 230 && md.rush[1] === 1.5 && md.cut === 60, 'Rush Hour takes a minute and pays half as much again', {
    ...md.rush,
    cut: md.cut,
  });
  ok(md.insured[0] === 0 && md.insured[1] === 1, 'Insurance forgives one strike', md.insured);
  ok(md.flow === 1.5, 'top Flow is worth half as much again, and the card shows it', md.flow);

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
    for (const id of ['midtown', 'chelsea']) d.chapters[id] = { stars: 0, best: 0, clears: 1, H: 9, A: 1, shifts: 2, freed: true };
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
    D._keepsake({ id: 'dolores', name: 'Dolores Vance' });
    out.keep = [d.keeps.cue === 1, g.run.gifts.length];
    g.closeDraft?.();
    // two strikes with the Red Ledger on, and none of it in a daily
    d.keeps.ledger = 1;
    d.charm = 'ledger';
    g.startShift(0, { seed: 3 });
    out.ledger = [g.run.mods.strikes, g.run.mods.coinMult];
    g.run.strike('LATE', 'x');
    g.run.strike('LATE', 'x');
    out.off = g.run.over;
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
  const sk = await page.evaluate(() => {
    const g = game;
    g.save.data.chapters.midtown = { stars: 0, best: 0, clears: 0, H: 9, A: 1, shifts: 2, freed: false };
    g.startShift(0, { showdown: true, seed: 5 });
    const S = g.run.showdown,
      p = g.player;
    const step = (s) => {
      for (let i = 0; i < s * 60; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
    };
    for (let i = 0; i < 60 * 12 && !(S.path && S.s > 60); i++) step(1 / 60);
    p.reset(S.track.x - 9, S.track.y, S.track.z, 0);
    p.mode = 'air';
    p.vel.set(28, 0, 0);
    step(0.4);
    const s0 = S.s,
      live = S.live;
    step(2);
    const held = S.s - s0;
    step(2.5);
    const out = { down: S.knocked === live, held: +held.toFixed(1), on: S.s > s0 || S.live !== live, rule: S.rule.name, dark: !!S.rule.dark };
    g.toHub();
    return out;
  });
  ok(sk.down && sk.held < 0.1 && sk.on && !sk.dark, 'the first flagship can be knocked back, and its race has a marker to follow', sk);
  ok(sd.chelsea && sd.rosa, 'freeing Midtown opens Chelsea and Rosa joins', { chelsea: sd.chelsea, rosa: sd.rosa });

  ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
