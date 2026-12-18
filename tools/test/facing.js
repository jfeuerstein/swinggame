// Regression check: the hero must face the way he is travelling.
// Measures the chest direction from the skeleton (not from any assumption about
// the model file) while sprinting, swinging and in free air.  Exits non-zero on failure.
//   node tools/test/facing.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open();
  const rows = await page.evaluate(() => {
    game.save.data.settings.tutorialDone = true;
    game.startRoam(3);
    game.state = 'draft';
    const p = game.player,
      av = game.avatar,
      c = world.project(40.7575, -73.9825);
    const near = world.streets.segs.find((s) => /Americas/i.test(s.name) && Math.hypot(s.cx - c.x, s.cz - c.z) < 250);
    const wp = (n) => {
      let b = null;
      av.model.traverse((o) => {
        if (o.isBone && o.name === n) b = o;
      });
      return b.getWorldPosition(new THREE.Vector3());
    };
    const measure = (label) => {
      av.root.updateMatrixWorld(true);
      const sh = wp('upperarm_r').sub(wp('upperarm_l')).normalize(),
        up = wp('neck_01').sub(wp('pelvis')).normalize();
      const chest = new THREE.Vector3().crossVectors(up, sh).normalize();
      const hs = Math.hypot(p.vel.x, p.vel.z);
      const t = hs > 2 ? new THREE.Vector3(p.vel.x / hs, 0, p.vel.z / hs) : new THREE.Vector3(p.fx, 0, p.fz);
      const right = new THREE.Vector3(-t.z, 0, t.x);
      return {
        label,
        mode: p.mode,
        clip: av.currentName,
        chestAlongTravel: +chest.dot(t).toFixed(2),
        rightHandOnRight: wp('hand_r').sub(wp('hand_l')).dot(right) > 0,
      };
    };
    const run = (secs, inp) => {
      for (let t = 0; t < secs; t += 1 / 60) {
        game.step(1 / 60, inp);
        av.update(1 / 60);
      }
    };
    const out = [],
      spot = game.spawnPoint(40.758, -73.9855);
    p.reset(spot.x, spot.y, spot.z, 0.3);
    p.mode = 'ground';
    p.onRoof = true;
    run(1.0, { hold: false, steer: 0, lift: 0, events: [] });
    out.push(measure('standing'));
    run(0.35, { hold: true, steer: 0, lift: 0, events: [] });
    out.push(measure('sprinting'));
    p.reset(near.cx, 32, near.cz, 0);
    p.mode = 'air';
    run(1.3, { hold: true, steer: 0, lift: 0, events: [] });
    out.push(measure('swinging'));
    run(0.5, { hold: false, steer: 0, lift: 0, events: [] });
    out.push(measure('free air'));
    p.reset(near.cx, 32, near.cz, Math.PI);
    p.mode = 'air';
    run(1.3, { hold: true, steer: 0, lift: 0, events: [] });
    out.push(measure('swinging the other way'));
    return out;
  });
  let ok = errors.length === 0;
  for (const r of rows) {
    const pass = r.chestAlongTravel > 0.4 && r.rightHandOnRight;
    ok = ok && pass;
    console.log((pass ? 'ok   ' : 'FAIL ') + JSON.stringify(r));
  }
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
  process.exitCode = ok ? 0 : 1;
  await browser.close();
})();
