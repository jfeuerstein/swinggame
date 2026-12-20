// End-to-end smoke test: an autopilot plays a whole dispatch shift (the board, drafts, overtime) with the simulation
// stepped as fast as it will go, then prints each delivery's leg speed and its margin on the drone.  It is a blunt bot
// (it steers straight at the focused pin and never plans a route), so read it as "does a shift play through", and
// for the race's tuning see dispatch.js.  Add `vet` for a courier past their first two shifts (no learner's slack).
//   node tools/test/shift.js [districtIndex] [seed] [vet]
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open();
  const log = await page.evaluate(
    async (ch) => {
      game.save.data.settings.tutorialDone = true;
      if (ch.vet) game.save.data.stats.shifts = 5;
      game.startShift(ch.i, ch.seed ? { seed: ch.seed } : {});
      const g = game,
        p = g.player,
        out = [];
      let t = 0,
        last = null;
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
        if (p.mode === 'ground' && !p.onRoof && p.groundTime > 0.6) events.push('tap'); // from the street: jump, then the hold fires a line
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
        const D = g.run.dispatch,
          e = D && D.lastEvent;
        if (e && e !== last) {
          last = e;
          const o = e.o;
          if (e.kind === 'deliver' || e.kind === 'late' || e.kind === 'broken') {
            const leg = Math.hypot(o.drop.x - o.pick.x, o.drop.z - o.pick.z),
              lt = o.t - o.got;
            out.push(
              t.toFixed(0).padStart(4) +
                's ' +
                e.kind.padEnd(8) +
                o.type.padEnd(9) +
                Math.round(leg) +
                ' m at ' +
                (leg / lt).toFixed(1) +
                ' m/s, drone ' +
                (e.kind === 'broken' ? '-' : ((o.drone.atDrop / o.t - 1) * 100).toFixed(0) + '%') +
                '  strikes ' +
                g.run.strikes,
            );
          } else if (e.kind === 'lost') out.push(t.toFixed(0).padStart(4) + 's lost    ' + o.type);
        }
      }
      const r = g.run.result;
      out.push(
        r
          ? 'RESULT ' +
              JSON.stringify({
                victory: r.victory,
                reason: r.reason,
                pay: r.pay,
                xp: r.xp,
                calls: r.calls,
                stars: r.stars,
                tips: r.coins,
                dispatch: r.dispatch,
                market: r.market,
              })
          : 'RESULT none (ran out of time)',
      );
      return out;
    },
    { i: +(process.argv[2] || 0), seed: +(process.argv[3] || 0), vet: process.argv[4] === 'vet' },
  );
  console.log(log.join('\n'));
  if (errors.length) {
    console.log('PAGE ERRORS:', errors.slice(0, 5));
    process.exitCode = 1;
  }
  await browser.close();
})();
