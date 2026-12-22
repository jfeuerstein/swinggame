// The dispatch shift's structure, end to end and every time: the opening panels, the board, collecting and stacking
// orders, a mod draft early on, the clock running out into overtime and the shift report with the
// district's share.  shift.js plays a shift with a bot, which tells you how a bot does; this scripts the courier
// instead (it is carried to each pin), so a broken hand-over anywhere between the board and the report fails here
// whatever the movement or the tuning does.  The race itself is measured in dispatch.js.
//   node tools/test/shiftflow.js
const { open } = require('./harness');

let fails = 0;
const ok = (cond, name, info) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info) : ''));
  if (!cond) fails++;
};

(async () => {
  const { browser, page, errors } = await open();
  for (const [label, opts] of [
    ['district 1 (Midtown)', { i: 0 }],
    ['daily shift', { daily: '2026-12-18' }],
  ]) {
    await page.evaluate((o) => {
      game.save.data.settings.tutorialDone = true;
      if (o.daily) game.startShift(null, { daily: o.daily });
      else game.startShift(o.i, {});
      window.__flow = { states: [], drafts: 0, t: 0, before: game.save.data.chapters[game.run.chapter.id]?.H };
    }, opts);
    // carry the courier to pins: `want` deliveries in all, collecting two at a time where the bag allows
    const work = (want) =>
      page.evaluate((want) => {
        const g = game,
          r = g.run,
          p = g.player,
          f = window.__flow,
          D = r.dispatch,
          dt = 1 / 60;
        const go = (q) => {
          p.reset(q.x, q.y + 3, q.z, p.heading);
          p.mode = 'air';
        };
        for (let n = 0; n < 60 * 120 && !r.over && g.state === 'play' && D.tally.delivered < want; n++, f.t += dt) {
          if (f.states[f.states.length - 1] !== r.state) f.states.push(r.state);
          if (r.state === 'shift') {
            if (D.bag.length < 2 && D.board.length && n % 30 === 0) go(D.board[0].pick);
            else if (D.bag.length && (D.bag.length >= 2 || !D.board.length) && n % 30 === 0) go(D.bag[0].drop);
            D.clock = Math.max(D.clock, 60); // the clock is run out on purpose below, not here
          }
          g.step(dt, { hold: false, steer: 0, lift: 0, events: [] });
        }
        // (a draft waits until the delivery has been read)
        for (let n = 0; n < 90 && g.state === 'play' && !r.over; n++) g.step(dt, { hold: false, steer: 0, lift: 0, events: [] });
        return { state: g.state, run: r.state, over: r.over, tally: { ...D.tally }, bag: D.bag.length };
      }, want);
    const pick = async () => {
      const shown = await page.evaluate(() => document.querySelectorAll('.draft .mod').length);
      if (shown) {
        await page.waitForTimeout(520); // the cards ignore taps until they have risen
        await page.evaluate(() => document.querySelector('.draft .mod').click());
      }
      return page.evaluate(() => {
        game.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] }); // 'between' hands back to the board
        return { state: game.state, run: game.run.state, held: Object.values(game.run.held).reduce((a, b) => a + b, 0) };
      });
    };
    let s = await work(1);
    ok(s.tally.delivered === 1 && s.state === 'draft', label + ': the first delivery brings up a mod draft', s);
    const after = await pick();
    ok(after.state === 'play' && after.run === 'shift' && after.held >= 1, label + ': a picked mod is held and the shift goes on', after);
    s = await work(2);
    ok(s.tally.delivered === 2 && s.state === 'play', label + ': the second does not', s.state);
    s = await work(3);
    const again = await pick();
    ok(s.tally.delivered === 3 && s.state === 'draft' && again.held === after.held + 1, label + ': ...and the third brings up another', {
      s: s.state,
      ...again,
    });
    s = await work(5);
    await pick();
    ok(s.tally.stacked >= 2, label + ': two orders in the bag at once are stacked', s.tally);
    // pick something up and run the clock out: the board closes, the bag goes out in overtime, then the report
    const ot = await page.evaluate(() => {
      const g = game,
        r = g.run,
        D = r.dispatch,
        p = g.player;
      const go = (q) => {
        p.reset(q.x, q.y + 3, q.z, p.heading);
        p.mode = 'air';
        for (let i = 0; i < 12 && !r.over; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
      };
      const o = D.board[0] || D._newOrder();
      p.reset(o.pick.x, o.pick.y + 3, o.pick.z, p.heading);
      p.mode = 'air';
      for (let i = 0; i < 20; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
      D.clock = 0.05;
      for (let i = 0; i < 20; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
      const mid = { overtime: D.overtime, board: D.board.length, bag: D.bag.length, over: r.over };
      while (D.bag.length && !r.over) go(D.bag[0].drop);
      // ...and then the last call: one more order, with an ace on it
      for (let i = 0; i < 60 * 4 && !r.over && !D.board.length; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
      const last = D.board[0];
      mid.last = !!last && !!last.last && last.ace;
      if (last) go(last.pick);
      if (last) go(last.drop);
      for (let i = 0; i < 60 * 3 && !r.over; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
      return { mid, over: r.over };
    });
    ok(ot.mid.overtime && ot.mid.board === 0 && ot.mid.bag >= 1 && !ot.mid.over, label + ': time up closes the board but the bag still goes out', ot.mid);
    ok(ot.mid.last && ot.over, label + ': the bag empty, the last call comes, and the shift ends with it', ot);
    // the report follows the outro after a beat: wait for it rather than for a fixed time (software WebGL is slow)
    await page.waitForFunction(() => !!document.querySelector('.res'), null, { timeout: 12000 }).catch(() => {});
    const res = await page.evaluate(() => {
      const r = game.run.result;
      return {
        state: game.state,
        dom: !!document.querySelector('.res'),
        victory: r && r.victory,
        stars: r && r.stars,
        delivered: r && r.dispatch && r.dispatch.delivered,
        settled: r && r.dispatch && r.dispatch.delivered + r.dispatch.late + r.dispatch.broken,
        market: r && r.market,
        text: document.body.textContent,
      };
    });
    ok(res.state === 'summary' && res.dom && res.victory && res.delivered >= 5 && res.stars >= 2, label + ': the shift report is shown', {
      state: res.state,
      delivered: res.delivered,
      stars: res.stars,
    });
    // a shift to show someone: a square for each order in the text, and a picture
    const shared = await page.evaluate(async () => {
      const m = await import('./src/ui/sharecard.js'),
        r = game.run.result,
        c = await m.shareCard(r, game.snaps);
      const g = c.getContext('2d').getImageData(540, 500, 1, 1).data;
      return {
        text: m.shareText(r),
        size: [c.width, c.height],
        drawn: g[3] === 255,
        btn: [...document.querySelectorAll('.foot .btn')].map((b) => b.textContent),
      };
    });
    ok(
      shared.text.split('\n').length === 3 &&
        [...shared.text.split('\n')[1]].length === res.settled &&
        shared.text.includes(opts.daily ? 'daily' : 'Midtown') &&
        !/http/.test(shared.text) &&
        shared.size[0] === 1080 &&
        shared.drawn &&
        shared.btn.join() === (res.market && res.market.opened ? 'Share,Later,Race Marquee' : 'Share,Continue'),
      label + ': the report can be shared as a picture and a line of squares',
      shared,
    );
    if (opts.daily) ok(!res.market, label + ': a daily does not move any district’s share', res.market);
    else
      ok(
        res.market && res.market.after > res.market.before && /\d+ of 10 deliveries/.test(res.text) && /races? you for it|race you for it now/.test(res.text),
        label + ': the deliveries count for the district and the report says so',
        res.market,
      );
    await page.evaluate(() => game.toHub());
  }
  // the daily is one deck: whoever flies it, wherever they are and whatever they own, the same orders in the same
  // sequence with the same kit
  const deck = await page.evaluate(() => {
    const play = (who, tools, at) => {
      const d = game.save.data;
      d.suit = who;
      d.suits[who] = 1;
      for (const id of ['midtown', 'chelsea', 'downtown', 'fidi', 'uptown', 'harlem'])
        d.chapters[id] = { stars: 0, best: 0, clears: 0, got: 1, shifts: 0, freed: tools };
      game.startShift(null, { daily: '2026-12-18' });
      const r = game.run,
        p = game.player,
        D = r.dispatch,
        home = p.pos.clone(),
        seen = new Map();
      for (let k = 0; k < 60 * 80 && seen.size < 5 && !r.over; k++) {
        if (k % 30 === 0) {
          p.reset(home.x + at, 220, home.z + at, 0);
          p.mode = 'air';
        }
        game.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
        for (const o of [...D.board]) if (o.t > 6) D._drop(o); // nobody takes these: they make way for the next
        for (const o of [...D.board, ...D.gone])
          if (!seen.has(o.id))
            seen.set(o.id, [o.type, o.sky, Math.round(o.pick.x), Math.round(o.pick.z), Math.round(o.drop.x), Math.round(o.drop.z), Math.round(o.pay)].join());
      }
      const s = p.stats,
        out = {
          orders: [...seen.values()].slice(0, 6),
          kit: r.kit.join(),
          held: Object.keys(r.held).join(),
          s: [s.bag, s.tether, s.dashCharges, s.sweet, s.glide, s.doubleJump].join(),
        };
      game.toHub();
      return out;
    };
    return [play('tobi', false, 0), play('nico', true, 260), play('rosa', false, -300)];
  });
  ok(
    deck[0].orders.length === 5 && deck.every((d) => JSON.stringify(d) === JSON.stringify(deck[0])),
    'the daily deals everyone the same orders and the same kit',
    { orders: deck.map((d) => d.orders.length), kit: deck[0].kit, held: deck[0].held },
  );
  // quitting: the race under way is lost, for the streak, and it is not a shift worked
  const quit = await page.evaluate(() => {
    const d = game.save.data;
    d.chapters.midtown = { stars: 0, best: 0, clears: 0, got: 4, shifts: 0, freed: false };
    d.streak = 4;
    const n = d.stats.shifts;
    game.startShift(0, { seed: 5 });
    const r = game.run,
      D = r.dispatch,
      p = game.player;
    const go = (q) => {
      p.reset(q.x, q.y + 3, q.z, p.heading);
      p.mode = 'air';
      for (let i = 0; i < 5; i++) game.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
    };
    for (let i = 0; i < 60 * 4 && !D.started; i++) game.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
    go(D.board[0].pick);
    const bag = D.bag.length;
    game.pause();
    r.end(false, 'Shift ended early');
    return { bag, got: d.chapters.midtown.got, streak: d.streak, counted: d.stats.shifts - n, shown: !!r.result.dispatch };
  });
  ok(
    quit.bag === 1 && quit.got === 4 && quit.streak === 2 && quit.counted === 0 && quit.shown,
    'a shift quit in the middle of a race costs half the streak, and nothing that was delivered',
    quit,
  );
  // ---------------------------------------------------------------- a save's first shift
  {
    const r = await page.evaluate(() => {
      const g = game,
        d = g.save.data,
        m = g.world.media,
        was = [d.fell, d.settings.tutorialDone, d.settings.tutorialStep, d.stats.shifts, JSON.stringify(d.chapters)],
        out = {};
      const step = (s) => {
        for (let i = 0; i < s * 60; i++) {
          g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
          if (m.wave) m.tick(1 / 60);
        }
      };
      d.fell = false;
      d.settings.tutorialDone = false;
      d.settings.tutorialStep = 0;
      d.stats.shifts = 0;
      d.chapters = {};
      g.syncHeld();
      g.startShift(0, { seed: 3 });
      const R = g.run,
        D = R.dispatch;
      step(3);
      out.lesson = [R.state, m.held.length, D.board.length, R.bare, d.fell];
      g.skipLesson();
      step(5);
      out.fell = [R.state, m.held.length, D.board.length, D.lead, d.fell, D.clock];
      // the first order cannot be lost: another comes up, and it is no strike
      const p = g.player,
        put = (q) => {
          p.reset(q.x, q.y + 4, q.z, 0);
          p.mode = 'air';
        };
      put(D.board[0].pick);
      step(0.2);
      D._fail(D.bag[0], 'late');
      step(0.5);
      out.practice = [D.board.length, D.bag.length, R.strikes];
      const o = D.board[0];
      out.leg = Math.round(Math.hypot(o.drop.x - o.pick.x, o.drop.z - o.pick.z));
      put(o.pick);
      step(0.5);
      put(o.drop);
      const before = m.isHeld(o.drop.x, o.drop.z);
      step(0.5);
      step(2);
      out.delivered = [D.tally.delivered, before, m.isHeld(o.drop.x, o.drop.z), D.lead, D.board.length >= 2, R.ink.length, D.clock < 240];
      // what it printed is kept
      R.abandon();
      out.kept = (d.chapters.midtown.ink || []).length;
      g.toHub();
      out.hub = [m.held.length, m.isHeld(o.drop.x, o.drop.z)];
      [d.fell, d.settings.tutorialDone, d.settings.tutorialStep, d.stats.shifts] = was;
      d.chapters = JSON.parse(was[4]);
      g.syncHeld();
      return out;
    });
    ok(r.lesson.join() === 'lesson,0,0,true,false', 'a first shift opens in full colour with nothing on the clock', r.lesson);
    ok(r.fell.join() === 'shift,6,1,true,true,240', '...then Halcyon takes the city, once, and one order comes up', r.fell);
    ok(r.practice.join() === '1,0,0' && r.leg > 200 && r.leg < 360, '...which cannot be lost for good', { ...r.practice, leg: r.leg });
    ok(r.delivered.join() === '1,true,false,false,true,1,true', '...and whose delivery brings back colour, the board and the clock', r.delivered);
    ok(r.kept >= 1 && r.hub.join() === '6,false', 'the colour a shift brings back stays', { kept: r.kept, hub: r.hub });
  }

  // ---- the Crew tab shows the courier, whichever district's roof they are on: the camera stays on their side of the
  // parapet all the way across its sway, and they face it
  {
    const r = await page.evaluate(() => {
      const g = game,
        city = g.world.city,
        bad = [];
      for (let i = 0; i < 6; i++) {
        g._previewed = -1;
        g.previewChapter(i);
        g.previewSuit();
        const o = g.cam.orbit,
          p = g.player.pos,
          roof = city.heightAt(p.x, p.z);
        if (o.base === undefined) {
          bad.push([i, 'no clear side']);
          continue;
        }
        for (const k of [-1, -0.5, 0, 0.5, 1]) {
          const a = o.base + o.sweep * k;
          for (let d = 0.5; d <= o.radius; d += 0.5)
            if (Math.abs(city.heightAt(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d) - roof) > 0.4) {
              bad.push([i, k, d]);
              break;
            }
        }
        const face = -Math.sin(g.player.heading) * Math.sin(o.base) - Math.cos(g.player.heading) * Math.cos(o.base);
        if (face < 0.95) bad.push([i, 'turned away', +face.toFixed(2)]);
      }
      g.toHub();
      return bad;
    });
    ok(r.length === 0, "the Crew tab has the courier in full view and facing you on every district's roof", r.slice(0, 6));
  }

  ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
