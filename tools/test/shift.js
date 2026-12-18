// End-to-end smoke test: an autopilot plays a whole shift (calls, drafts, boss)
// with the simulation stepped as fast as it will go, then prints what happened.
//   node tools/test/shift.js [districtIndex] [seed]
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open();
  const log = await page.evaluate(
    async (ch) => {
      game.save.data.settings.tutorialDone = true;
      game.startShift(ch.i, ch.seed ? { seed: ch.seed } : {});
      const g = game,
        p = g.player,
        out = [];
      let t = 0,
        last = '';
      const dt = 1 / 60;
      g.openDraft = (choices) => {
        out.push('  draft: ' + choices.map((c) => c.id).join(', '));
        g.run.pickMod(choices[0]);
      };
      while (t < 420 && !g.run.over) {
        const wp = g.run.waypoint();
        let steer = 0;
        const events = [];
        if (wp) {
          const want = Math.atan2(-(wp.x - p.pos.x), -(wp.z - p.pos.z));
          let d = want - p.heading;
          while (d > Math.PI) d -= 6.283;
          while (d < -Math.PI) d += 6.283;
          steer = Math.max(-1, Math.min(1, -d * 2));
        }
        if (g.strikeTarget && Math.random() < 0.2) events.push('tap');
        else if (p.mode === 'ground' && !p.onRoof && p.groundTime > 0.6) events.push('tap'); // from the street: jump, then the hold fires a line
        let hold = !(p.mode === 'swing' && p.vel.y > 6 && p.swingTime > 0.5);
        if (wp) {
          // near the marker and high above it: let go and drop (with some hysteresis, so the bot does not dither at the edge)
          const hd = Math.hypot(wp.x - p.pos.x, wp.z - p.pos.z),
            high = p.pos.y > wp.y + 12;
          if (high && (hd < 45 || (g._near && hd < 70))) {
            g._near = true;
            if (p.mode === 'air' || p.mode === 'swing' || p.mode === 'wall') hold = false;
            if (hd < 28 && p.mode === 'air' && !p.diving) events.push('dive');
          } else g._near = false;
        }
        g.step(dt, { hold, steer, lift: 0, events });
        g._landmarks(dt);
        t += dt;
        const st = g.run.state + ':' + (g.run.call ? g.run.call.type : '-');
        if (st !== last) {
          last = st;
          out.push(
            t.toFixed(0).padStart(4) + 's ' + st.padEnd(18) + ' score ' + Math.round(g.run.score) + '  hp ' + Math.round(p.hp) + '  strikes ' + g.run.strikes,
          );
        }
      }
      const r = g.run.result;
      out.push(
        r
          ? 'RESULT ' + JSON.stringify({ victory: r.victory, reason: r.reason, score: r.score, stars: r.stars, calls: r.calls, tips: r.coins, xp: r.xp })
          : 'RESULT none (ran out of time)',
      );
      return out;
    },
    { i: +(process.argv[2] || 0), seed: +(process.argv[3] || 0) },
  );
  console.log(log.join('\n'));
  if (errors.length) {
    console.log('PAGE ERRORS:', errors.slice(0, 5));
    process.exitCode = 1;
  }
  await browser.close();
})();
