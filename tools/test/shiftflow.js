// The dispatch shift's structure, end to end and every time: the opening panels, the board, collecting and stacking
// orders, the mod draft after every third delivery, the clock running out into overtime and the shift report with the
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
        return { state: g.state, run: r.state, over: r.over, tally: { ...D.tally }, bag: D.bag.length };
      }, want);
    let s = await work(3);
    ok(s.tally.delivered >= 3 && s.state === 'draft', label + ': three deliveries bring up a mod draft', s);
    const shown = await page.evaluate(() => document.querySelectorAll('.draft .mod').length);
    if (shown) {
      await page.waitForTimeout(520); // the cards ignore taps until they have risen
      await page.evaluate(() => document.querySelector('.draft .mod').click());
    }
    const after = await page.evaluate(() => {
      game.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] }); // 'between' hands back to the board
      return { state: game.state, run: game.run.state, held: Object.keys(game.run.held).length };
    });
    ok(after.state === 'play' && after.run === 'shift' && after.held >= 1, label + ': a picked mod is held and the shift goes on', after);
    s = await work(4);
    ok(s.tally.stacked >= 2, label + ': two orders in the bag at once are stacked', s.tally);
    // pick something up and run the clock out: the board closes, the bag goes out in overtime, then the report
    const ot = await page.evaluate(() => {
      const g = game,
        r = g.run,
        D = r.dispatch,
        p = g.player;
      const o = D.board[0] || D._newOrder();
      p.reset(o.pick.x, o.pick.y + 3, o.pick.z, p.heading);
      p.mode = 'air';
      for (let i = 0; i < 20; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
      D.clock = 0.05;
      for (let i = 0; i < 20; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
      const mid = { overtime: D.overtime, board: D.board.length, bag: D.bag.length, over: r.over };
      const q = D.bag[0] && D.bag[0].drop;
      if (q) {
        p.reset(q.x, q.y + 3, q.z, p.heading);
        p.mode = 'air';
      }
      for (let i = 0; i < 60 && !r.over; i++) g.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
      return { mid, over: r.over };
    });
    ok(ot.mid.overtime && ot.mid.board === 0 && ot.mid.bag === 1 && !ot.mid.over, label + ': time up closes the board but the bag still goes out', ot.mid);
    ok(ot.over, label + ': the shift ends when the bag is empty in overtime', ot);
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
        market: r && r.market,
        text: document.body.textContent,
      };
    });
    ok(res.state === 'summary' && res.dom && res.victory && res.delivered >= 5 && res.stars >= 2, label + ': the shift report is shown', {
      state: res.state,
      delivered: res.delivered,
      stars: res.stars,
    });
    if (opts.daily) ok(!res.market, label + ': a daily does not move any district’s share', res.market);
    else
      ok(
        res.market && res.market.after > res.market.before && /Market share/.test(res.text),
        label + ': the district’s share goes up and the report says so',
        res.market,
      );
    await page.evaluate(() => game.toHub());
  }
  ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
