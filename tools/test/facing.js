// Regression checks on the hero's body.  The hero must face the way he is travelling: measured from the skeleton
// (not from any assumption about the model file) while sprinting, swinging and in free air.  And the motion on top of
// the clips (src/player/motion.js) must hold up: no bone jolts when the clip changes, a trick's shape opens while the
// body is still turning, the gripping arm lines up with the rope, the free hand reaches for the next line, and a
// landing sinks the hips with the feet kept above the ground.  Exits non-zero on failure.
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
  const body = await page.evaluate(() => {
    const out = [],
      ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const p = game.player,
      av = game.avatar,
      b = av.rig.bones,
      I = (o = {}) => ({ hold: !!o.hold, steer: 0, lift: 0, events: o.events || [] });
    const wp = (n) => b[n].getWorldPosition(new THREE.Vector3());
    // every bone's turn each frame, and how much that turn changes from one frame to the next (degrees per frame,
    // per frame): a pop shows as a spike
    let prev = null,
      prevD = null,
      worst = 0,
      worstAt = '';
    const sample = (label) => {
      const cur = {};
      for (const n in b) cur[n] = b[n].quaternion.clone();
      if (prev) {
        const d = {};
        for (const n in cur) {
          const q = prev[n].clone().invert().multiply(cur[n]);
          if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
          const s = Math.hypot(q.x, q.y, q.z),
            k = s > 1e-9 ? (2 * Math.atan2(s, q.w)) / s : 0;
          d[n] = [q.x * k, q.y * k, q.z * k];
          if (prevD) {
            const j = Math.hypot(d[n][0] - prevD[n][0], d[n][1] - prevD[n][1], d[n][2] - prevD[n][2]) * 57.3;
            if (j > worst) {
              worst = j;
              worstAt = label + ' ' + n + ' ' + av.currentName;
            }
          }
        }
        prevD = d;
      }
      prev = cur;
    };
    const step = (n, o, label, each) => {
      for (let i = 0; i < n; i++) {
        game.step(1 / 60, I(o));
        av.update(1 / 60);
        sample(label);
        if (each) each(i);
      }
    };
    const lawn = world.project(40.7536, -73.9832),
      av6 = world.streets.segs.find((s) => /Americas/i.test(s.name) && Math.hypot(s.cx - lawn.x, s.cz - lawn.z) < 400);
    // a run, a jump off a height, a corkscrew into a switch flip, a line, a release and a landing
    p.reset(lawn.x, 0.56, lawn.z, -0.5);
    p.mode = 'ground';
    step(20, {}, 'stand');
    step(50, { hold: true }, 'run');
    p.reset(av6.cx, 40, av6.cz, 0);
    p.mode = 'air';
    p.vel.set(0, 6, -16);
    step(10, {}, 'air');
    let open = null;
    step(1, { events: ['trickR'] }, 'trick');
    step(30, {}, 'trick', () => {
      const sp = p.spin;
      if (sp && !open && av.partner && av.partner.getEffectiveWeight() > 0.5)
        open = { k: +sp.k.toFixed(2), turned: +(Math.abs(sp.angle) / (2 * Math.PI)).toFixed(2) };
    });
    step(1, { events: ['trickL'] }, 'trick');
    step(40, {}, 'trick');
    let grip = 180,
      reach = -9,
      phase = 0;
    step(150, { hold: true }, 'swing', () => {
      if (p.mode !== 'swing' || !p.taut) return;
      phase = Math.max(phase, av.swingPhase);
      const R = av.grip !== 'L',
        sh = wp(R ? 'upperarm_r' : 'upperarm_l'),
        h = wp(R ? 'hand_r' : 'hand_l'),
        fsh = wp(R ? 'upperarm_l' : 'upperarm_r'),
        fh = wp(R ? 'hand_l' : 'hand_r');
      grip = Math.min(grip, (h.sub(sh).angleTo(p.anchor.clone().sub(sh)) * 180) / Math.PI);
      if (av.reachW > 0.4) reach = Math.max(reach, fh.y - fsh.y);
    });
    step(40, {}, 'release');
    // down onto the lawn at a run, the thumb up until they are on it (with it down a line takes their weight before they touch)
    p.reset(lawn.x, 0.56, lawn.z, -0.5);
    step(10, {}, 'stand');
    const gy = p.pos.y - 0.56;
    p.pos.y += 1.5;
    p.mode = 'air';
    p.vel.set(Math.sin(0.5) * 8, -10, -Math.cos(0.5) * 8);
    let sink = 0,
      feet = 9;
    const thumb = { hold: false };
    step(40, thumb, 'land', () => {
      if (p.mode !== 'ground') return;
      thumb.hold = true;
      sink = Math.min(sink, av.dropY);
      feet = Math.min(feet, wp('foot_l').y - gy, wp('foot_r').y - gy);
    });
    const settled = Math.abs(av.dropY) < 0.01;
    ok('no bone jolts through a run, two tricks, a line and a landing', worst < 70, { worst: +worst.toFixed(1), at: worstAt });
    ok('a trick opens into its hit shape while still turning', open && open.turned < 0.9, { open });
    ok('the gripping arm lines up with the rope under load', grip < 30, { degrees: +grip.toFixed(1) });
    ok('the free hand reaches up for the next line before letting go', reach > 0.05, { aboveShoulder: +reach.toFixed(2), phase: +phase.toFixed(2) });
    ok('a landing sinks the hips and the feet stay above the ground', sink < -0.04 && feet > 0 && settled, {
      sink: +sink.toFixed(3),
      feet: +feet.toFixed(3),
      settled,
    });
    return out;
  });
  let ok = errors.length === 0;
  for (const r of rows) {
    const pass = r.chestAlongTravel > 0.4 && r.rightHandOnRight;
    ok = ok && pass;
    console.log((pass ? 'ok   ' : 'FAIL ') + JSON.stringify(r));
  }
  for (const r of body) {
    ok = ok && r.pass;
    console.log((r.pass ? 'ok   ' : 'FAIL ') + JSON.stringify(r));
  }
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
  process.exitCode = ok ? 0 : 1;
  await browser.close();
})();
