// The shift's structure, end to end and every time: intro, travel, each call, the mod draft after it, the boss
// fight and the summary page.  shift.js plays a shift with a bot, which tells you whether a bot can win; this
// scripts the player instead (it is carried to each call's start and each call is finished for it), so a broken
// hand-over anywhere between dispatch and the summary fails here whatever the movement or the call tuning does.
// The boss is fought for real: its shield drones are shot down and its core is struck while it is open.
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
    ['district 1 (Financial District)', { i: 0 }],
    ['daily shift', { daily: '2026-12-18' }],
  ]) {
    await page.evaluate((o) => {
      game.save.data.settings.tutorialDone = true;
      if (o.daily) game.startShift(null, { daily: o.daily });
      else game.startShift(o.i, {});
      window.__flow = { states: [], drafts: 0, picks: [], t: 0, calls: 0, boss: false };
    }, opts);
    // step the shift until it wants the player (a draft or the summary), driving the player through each call
    const until = () =>
      page.evaluate(() => {
        const g = game,
          r = g.run,
          p = g.player,
          f = window.__flow,
          dt = 1 / 60;
        for (let n = 0; n < 60 * 40 && !r.over && g.state === 'play'; n++, f.t += dt) {
          if (f.states[f.states.length - 1] !== r.state) f.states.push(r.state);
          if (r.state === 'travel' && r.call && r.call.start) {
            const s = r.call.start;
            p.reset(s.x, s.y + 2, s.z, p.heading);
            p.mode = 'air'; // carried to the call
          } else if (r.state === 'call' && r.call) {
            const c = r.call;
            if (c.isBoss) {
              f.boss = true;
              const b = c.boss;
              if (b && !b.dead) {
                p.pos.set(b.pos.x, b.pos.y - 8, b.pos.z + 14);
                p.vel.set(0, 0, 0);
                p.mode = 'air';
                for (const s of b.shields) if (!s.dead) g.entities.damage(s, 99, 'test');
                if (b.vulnerable > 0 && (f.hit = (f.hit || 0) + dt) > 0.15) {
                  f.hit = 0;
                  g.entities.damage(b, 1, 'test');
                }
              }
            } else if ((c.elapsed || 0) > 0.5 || (f.ct = (f.ct || 0) + dt) > 0.5) {
              f.ct = 0;
              f.calls++;
              r.finishCall(true, 500, 'Scripted');
            }
          }
          g.step(dt, { hold: false, steer: 0, lift: 0, events: [] });
        }
        return { state: g.state, run: r.state, over: r.over, t: +f.t.toFixed(1) };
      });
    let s = await until(),
      guard = 0;
    while (s.state === 'draft' && guard++ < 12) {
      const shown = await page.evaluate(() => document.querySelectorAll('.draft .mod').length);
      if (!shown) break;
      await page.waitForTimeout(520); // the cards ignore taps until they have risen
      await page.evaluate(() => document.querySelector('.draft .mod').click()); // a click on the first card (its own handler)
      await page.evaluate(() => {
        window.__flow.drafts++;
      });
      s = await until();
    }
    // the summary page follows the boss's fall after a beat (1.8 s). Wait for it rather than for a fixed time: in a
    // software-rendered headless browser every frame is a long task of a few hundred ms, so the beat's timer fires
    // late by up to a frame, and later still on a slow CI runner
    await page.waitForFunction(() => !!document.querySelector('.res'), null, { timeout: 12000 }).catch(() => {});
    const f = await page.evaluate(() => ({
      ...window.__flow,
      result: game.run.result && { victory: game.run.result.victory, calls: game.run.result.calls, score: game.run.result.score },
      held: Object.keys(game.run.held).length,
      summary: !!document.querySelector('.res'),
      state: game.state,
    }));
    const ch = await page.evaluate((o) => (o.daily ? null : game.run.chapter.calls), opts);
    ok(f.states.includes('travel') && f.states.includes('call'), label + ': calls are dispatched, travelled to and started', f.states.slice(0, 6));
    ok(f.drafts >= 1 && f.held >= 1, label + ': a draft follows a finished call and a picked mod is held', { drafts: f.drafts, held: f.held });
    ok(f.boss, label + ': the boss call comes after the last call', { calls: f.calls, chapterCalls: ch });
    ok(f.result && f.result.victory, label + ': beating the boss wins the shift', f.result);
    ok(f.state === 'summary' && f.summary, label + ': the summary page is shown', { state: f.state, summaryDom: f.summary, t: f.t });
    await page.evaluate(() => game.toHub());
  }
  ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
