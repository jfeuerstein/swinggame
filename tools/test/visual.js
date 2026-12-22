// Visual check: the same camera set-ups every time, written out as PNGs plus a contact sheet,
// with draw calls and triangles for the heavy views.  Compare two runs side by side
// to see what a change did to the look.
//   node tools/test/visual.js [outDir]        (default tools/test/out/visual; PRINT=off for the clean look)
const { open } = require('./harness');
const fs = require('fs');
const path = require('path');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, 'out', 'visual'));

// each set-up runs in the page: it freezes the real-time loop (state 'draft'), places the hero,
// steps the simulation deterministically and leaves the camera settling on the result
const SHOTS = [
  ['hub', `game.toHub(); game.menus.showHub('shift');`, 2200],
  [
    'album',
    `game.toHub(); for (const k of ['owtc', 'oculus', 'woolworth']) game.save.data.landmarks[k] = 1; game.menus.showHub('cards'); document.querySelector('#menus .body, .body').scrollTop = 260;`,
    900,
  ],
  ['crew', `game.toHub(); game.menus.showHub('suits');`, 1800],
  ['swing', `play(); place(40.7535, -73.9845, 45, 0, 'air', -22); run(1.4, HOLD);`],
  ['release', `play(); place(40.7535, -73.9845, 45, 0, 'air', -22); run(1.9, HOLD); run(0.35, IDLE);`],
  ['park', `play(); place(40.7635, -73.9740, 90, 0, 'air', -20); run(1.2, HOLD);`],
  ['roof', `play(); roof(40.7440, -73.9990, 0.6); run(0.6, IDLE);`],
  ['street', `play(); street(40.7336, -73.9967); run(0.6, IDLE);`],
  ['water', `play(); roof(40.7470, -74.0060, Math.PI / 2 + 0.5); run(0.6, IDLE);`],
  ['golden', `play(); clock(0.56); place(40.7560, -73.9850, 50, 0, 'air', -22); run(1.4, HOLD);`],
  ['dusk', `play(); clock(0.71); place(40.7560, -73.9850, 50, 0, 'air', -22); run(1.4, HOLD);`],
  ['night', `play(); clock(0.86); place(40.7560, -73.9850, 50, 0, 'air', -22); run(1.4, HOLD);`],
  ['rings', `play(); clock(0.3); rings(); run(1.0, HOLD);`],
  ['speed', `play(); clock(0.45); place(40.7480, -73.9870, 110, 0, 'air', -55); run(0.2, IDLE); game.state = 'play';`, 450],
  ['misprint', `play(); place(40.7535, -73.9845, 45, 0, 'air', -22); run(1.4, HOLD); game.misprint.hit(1, 6);`, 500],
  [
    'landing',
    `play(); roof(40.7440, -73.9990, 0.6); run(0.3, IDLE); const f = game.player.pos; game.decals.crack(f.x + 2, f.y - 0.56, f.z - 3, 3); game.decals.ring(f.x + 2, f.y - 0.56, f.z - 3, 3); game.decals.update(0.15);`,
    300,
  ],
  [
    'trick',
    `play(); clock(0.45); place(40.7535, -73.9845, 60, 0, 'air', -22); run(0.4, IDLE); run(1 / 60, { ...IDLE, events: ['trickR'] }); run(0.1, IDLE); run(1 / 60, { ...IDLE, events: ['trickR'] }); run(0.2, IDLE);`,
  ],
  ['dash', `play(); clock(0.45); place(40.7535, -73.9845, 60, 0, 'air', -22); run(0.4, IDLE); run(1 / 60, { ...IDLE, events: ['dash'] }); run(0.16, IDLE);`],
  [
    'letters',
    `play(); clock(0.45); place(40.7640, -73.9920, 70, 0, 'air', -22); run(0.4, IDLE); game.letters.cd = 0; game.letters.all = true; game.letters.wordCd = {}; game.letters.titleCard("Hell's Kitchen", '#ff3d7f'); run(0.25, IDLE); game.letters.update(0.25); game.letters.sfx('release', game.player.pos); game.letters.update(0.2);`,
    120,
  ],
  ['map', `play(); clock(0.3); game.state = 'play'; game.openMap();`, 900],
  // the district media (src/world/media.js): one set-up per district, by day and by night, and the debug map
  ...[
    ['fidi', 40.7075, -74.0085, 0.9],
    ['downtown', 40.7236, -73.9985, 0.3],
    ['chelsea', 40.745, -74.001, 0.5],
    ['midtown', 40.757, -73.986, 0.2],
    ['uptown', 40.78, -73.979, 0.3],
    ['harlem', 40.811, -73.945, 0.4],
  ].flatMap(([n, lat, lon, h]) => [
    ['m_' + n, `play(); clock(0.3); place(${lat}, ${lon}, 62, ${h}, 'air', -22); run(1.3, HOLD);`],
    ['n_' + n, `play(); clock(0.86); place(${lat}, ${lon}, 62, ${h}, 'air', -22); run(1.3, HOLD);`],
  ]),
  [
    'm_debug',
    `play(); clock(0.3); game.misprint.mat.uniforms.uMediaDebug.value = 1; place(40.7300, -73.9950, 420, 0.2, 'air', 0); run(0.2, IDLE); game.cam.snap();`,
    900,
  ],
  ['m_border', `play(); game.misprint.mat.uniforms.uMediaDebug.value = 0; clock(0.3); place(40.7385, -73.9955, 70, 0.1, 'air', -18); run(1.2, HOLD);`],
];
// ONLY=trick,dash runs just those set-ups
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { browser, page, errors } = await open();
  // PRINT=off renders the clean look (the comic print is on by default), for before/after comparisons
  if (process.env.PRINT === 'off')
    await page.evaluate(() => {
      game.save.data.settings.print = false;
      game.applySettings();
    });
  await page.evaluate(() => {
    game.save.data.settings.tutorialDone = true;
    const p = game.player,
      av = game.avatar;
    window.HOLD = { hold: true, steer: 0, lift: 0, events: [] };
    window.IDLE = { hold: false, steer: 0, lift: 0, events: [] };
    window.run = (secs, inp) => {
      for (let t = 0; t < secs; t += 1 / 60) {
        game.step(1 / 60, inp);
        if (game.open.active) game.open.update(1 / 60);
        av.update(1 / 60);
        game.cam.update(1 / 60);
      }
    };
    window.play = () => {
      if (game.state === 'hub' || !game.open.active) {
        game.map.close();
        game.startRoam();
      }
      game.map.close();
      game.state = 'draft';
    };
    window.clock = (k) => {
      game.save.data.world.clock = k;
      game.open._clock(0, true);
    };
    window.place = (lat, lon, y, heading, mode, vz = 0) => {
      const q = world.project(lat, lon);
      p.reset(q.x, y, q.z, heading);
      p.heading = heading;
      p.mode = mode;
      p.vel.set(-Math.sin(heading) * -vz, 0, -Math.cos(heading) * -vz);
      game.cam.snap();
    };
    window.roof = (lat, lon, heading) => {
      const s = game.spawnPoint(lat, lon);
      p.reset(s.x, s.y, s.z, heading);
      p.heading = heading;
      p.mode = 'ground';
      p.onRoof = true;
      game.cam.snap();
    };
    window.street = (lat, lon) => {
      const q = world.project(lat, lon),
        s = world.streets.nearest(q.x, q.z, 120),
        h = Math.atan2(-s.dx, -s.dz);
      p.reset(s.x, 0.56, s.z, h);
      p.heading = h;
      p.mode = 'ground';
      p.onRoof = false;
      game.cam.snap();
    };
    window.rings = () => {
      if (game.run.call) game.run.finishCall(false, 0, 'visual');
      const j = game.open.jobs.find((x) => x.type === 'rings' && x.hood.name === 'Midtown') || game.open.jobs.find((x) => x.type === 'rings');
      game.run.startJob(j);
      const r = game.run.call.rings[0],
        yaw = r.mesh.rotation.y;
      p.reset(r.pos.x + Math.sin(yaw) * 45, r.pos.y + 6, r.pos.z + Math.cos(yaw) * 45, yaw);
      p.heading = yaw;
      p.mode = 'air';
      game.cam.snap();
    };
  });
  const stats = {};
  for (const [name, setup, wait = 700] of SHOTS.filter(([n]) => !ONLY || ONLY.includes(n))) {
    try {
      await page.evaluate(setup);
      await page.waitForTimeout(wait);
      await page.screenshot({ path: path.join(OUT, name + '.png') });
      stats[name] = await page.evaluate(() => {
        const i = (game.misprint.print && game.misprint.sceneInfo) || game.renderer.info.render;
        return { calls: i.calls, tris: i.triangles };
      });
    } catch (e) {
      console.log('FAIL', name, e.message.slice(0, 120));
    }
  }
  // contact sheet
  const shots = SHOTS.map(([n]) => n).filter((n) => fs.existsSync(path.join(OUT, n + '.png')));
  const sheet = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const cells = shots
    .map(
      (n) =>
        `<figure><img src="data:image/png;base64,${fs.readFileSync(path.join(OUT, n + '.png')).toString('base64')}"><figcaption>${n} · ${stats[n] ? stats[n].calls + ' calls · ' + Math.round(stats[n].tris / 1000) + 'k tris' : ''}</figcaption></figure>`,
    )
    .join('');
  await sheet.setContent(
    `<style>body{margin:0;background:#1d2236;font:13px system-ui;color:#f6ead0}#g{display:grid;grid-template-columns:repeat(4,240px);gap:10px;padding:10px;width:max-content}figure{margin:0}img{width:240px;display:block}figcaption{padding:3px 0}</style><div id=g>${cells}</div>`,
  );
  await sheet.locator('#g').screenshot({ path: path.join(OUT, 'sheet.png') });
  for (const n of shots) console.log(n.padEnd(8), stats[n] ? `${stats[n].calls} calls  ${stats[n].tris} tris` : '');
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 6));
  console.log('sheet:', path.join(OUT, 'sheet.png'));
  process.exitCode = errors.length ? 1 : 0;
  await browser.close();
})();
