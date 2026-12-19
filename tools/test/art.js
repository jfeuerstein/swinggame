// The art systems: streets only where they are at street level, buildings with varied materials,
// pedestrians on the pavement who fade in rather than pop, pigeons that scatter, a crew who each
// wear their own clothes, the street-life props placed, and the comic lettering kept clear of banners.
//   node tools/test/art.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open('autostart&noquality');
  const rows = await page.evaluate(async () => {
    const out = [],
      ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const st = world.streets;
    // streets
    const ramps = st.segs.filter((s) => s.type === 9 && s.atGrade).length;
    const bridges = st.segs.filter((s) => /Bridge/.test(s.name || '') && s.atGrade && !world.isLand(s.pts[0], s.pts[1])).length;
    const drawn = st.segs.filter((s) => s.atGrade).length;
    ok('ramps and bridges are not drawn on the ground', ramps === 0 && bridges === 0 && drawn > 9000, { ramps, bridges, drawn });
    const junctions = st.segs.filter((s) => s.atGrade && s._set && (s._set[0] > 0 || s._set[1] > 0)).length;
    ok('street ends at crossings carry a junction setback (markings stop there)', junctions > drawn * 0.6, { junctions });
    // buildings: a block of Midtown is not one colour
    const q = world.project(40.752, -73.981),
      walls = new Set(),
      wins = new Set();
    world.city.forNear(q.x, q.z, 260, (p) => {
      if (p._look) {
        walls.add(p._look.wall);
        wins.add(p._look.win);
      }
    });
    ok('a few blocks of Midtown use many materials and window styles', walls.size >= 12 && wins.size >= 4, { walls: walls.size, windowStyles: wins.size });
    const soho = world.project(40.723, -74.0005);
    let lofts = 0,
      all = 0;
    world.city.forNear(soho.x, soho.z, 200, (p) => {
      if (p._look && p.style === 0 && p.y1 > 10 && p.y1 < 45) {
        all++;
        if (p._look.win === 2) lofts++;
      }
    });
    ok('SoHo is cast-iron lofts', all > 10 && lofts / all > 0.7, { lofts, of: all });
    // crowd
    game.save.data.settings.tutorialDone = true;
    game.startRoam();
    game.state = 'draft';
    const cr = game.open.crowd,
      p = game.player;
    const fresh = [];
    const orig = cr._spawn.bind(cr);
    cr._spawn = (...a) => {
      const n = cr.people.length;
      orig(...a);
      if (cr.people.length > n) fresh.push(cr.people[cr.people.length - 1].fade);
    };
    cr.people.length = 0;
    for (let i = 0; i < 200; i++) cr.update(1 / 60, p.pos.x, p.pos.y, p.pos.z, 0);
    cr._spawn = orig;
    ok('new pedestrians start invisible and dissolve in', fresh.length > 20 && fresh.every((f) => f === 0) && cr.people.some((c) => c.fade === 1), {
      spawned: fresh.length,
    });
    let onRoad = 0,
      checked = 0;
    for (const c of cr.people) {
      if (c.fixed || c.anchored || c.x === 0) continue; // people waiting at a stop stand still, checked below
      const along = c.fwd ? c.s : c.seg.len - c.s;
      if (along < 20 || along > c.seg.len - 20) continue; // crossing at a corner is allowed
      checked++;
      if (cr._onRoad(c.x, c.z)) onRoad++;
    }
    ok('pedestrians walk on the pavement, not in the road', checked > 20 && onRoad <= checked * 0.05, { onRoad, checked });
    const waiting = cr.people.filter((c) => c.anchored);
    ok(
      'people waiting by a stop, a stair or a newsstand stand on the pavement',
      waiting.every((c) => !cr._onRoad(c.x, c.z)),
      {
        waiting: waiting.length,
      },
    );
    const far = cr.people.find((c) => !c.fixed);
    far.x += 1000;
    cr.t = 0;
    cr.update(1 / 60, p.pos.x, p.pos.y, p.pos.z, 0);
    ok('someone far away dissolves out instead of vanishing', far.leaving && cr.people.includes(far));
    const builds = new Set(cr.people.map((c) => c.build));
    ok('the crowd mixes all four builds', builds.size === 4);
    // the comic layer keeps its own lettering out of the way of a printed banner
    const hud = game.hud,
      lt = game.letters;
    hud.banner('Ring rush', 'Thread every ring in order');
    hud.trickChain(['Corkscrew', 'Double cork'], 400, 'open');
    const cb = hud.chainEl.getBoundingClientRect(),
      bb = hud.bannerEl.getBoundingClientRect();
    ok('a trick chain hangs under a banner, not across it', bb.height > 0 && cb.top >= bb.bottom - 1, {
      chainTop: Math.round(cb.top),
      bannerBottom: Math.round(bb.bottom),
    });
    lt.on = true;
    lt.clear();
    lt.titleCard('Midtown');
    const waited = !lt.title && !!lt.held;
    hud.bannerT = 0;
    lt.update(1 / 60);
    ok('a neighbourhood title card waits for a banner to clear', waited && !!lt.title);
    lt.clear();
    hud.chainT = 0;
    hud.chainEl.className = '';
    hud.bannerEl.className = '';
    // pigeons
    const L = game.life;
    L.enabled = true;
    L.flocks.length = 0;
    L.birds.length = 0;
    const hero = { x: p.pos.x, y: 0.6, z: p.pos.z, speed: 0 };
    for (let i = 0; i < 400 && !L.birds.length; i++) L.update(1 / 30, game.camera.position, hero);
    const b = L.birds[0];
    const h2 = { x: b.x + 2, y: 0.6, z: b.z, speed: 8 };
    L.update(1 / 30, game.camera.position, h2);
    ok('pigeons scatter when the hero comes through', b && b.fly && b.vy > 0);
    ok('the street-life props are placed', L.boardCount > 100 && L.bladeCount > 500 && L.ventCount > 10 && L.artCount > 300, {
      boards: L.boardCount,
      blades: L.bladeCount,
      vents: L.ventCount,
      wallArt: L.artCount,
    });
    // the crew: each member is a textured model of their own, and every clip finds its bones on it
    const av = game.avatar,
      mods = await import('/src/player/crew.js'),
      bad = [];
    for (const id of Object.keys(mods.CREW)) {
      try {
        await av.setSuit(id);
      } catch (e) {
        bad.push({ id, error: String(e) });
        continue;
      }
      let skinned = 0,
        mapped = 0;
      av.model.traverse((o) => {
        if (o.isSkinnedMesh && !o.userData.outline) {
          skinned++;
          if (o.material.map) mapped++;
        }
      });
      const nodes = new Set(av.clips.flatMap((c) => c.tracks.map((t) => t.name.slice(0, t.name.lastIndexOf('.')))));
      const missing = [...nodes].filter((n) => !av.model.getObjectByName(n));
      if (av.suitId !== id || !skinned || mapped !== skinned || missing.length || !av.hand || !av.handL || !av.head)
        bad.push({ id, skinned, mapped, missing: missing.slice(0, 5) });
    }
    const held = av.live.size;
    await av.setSuit(game.save.data.suit);
    ok('every crew member is a textured model that plays every clip', bad.length === 0, { bad });
    ok('trying on the whole crew keeps only the last few bodies in memory', held <= 3 && av.model.parent === av.tilt, { held });
    const moving = av.clips.flatMap((c) => c.tracks.filter((t) => !t.name.endsWith('.quaternion')).map((t) => t.name.split('.')[0]));
    ok(
      'clips only turn bones, besides moving the root and pelvis',
      moving.every((n) => n === 'root' || n === 'pelvis'),
      { moving: [...new Set(moving)] },
    );
    // the hub's postcard shot shifts the lens (which changes the camera's aspect); play must get the screen's own back
    game.toHub();
    game.menus.showHub('shift');
    game.cam.update(1 / 60);
    game.menus.hideHub();
    game.cam.postcard = null;
    game.cam.orbit = null;
    game.cam.update(1 / 60);
    const asp = game.camera.aspect,
      want = innerWidth / innerHeight;
    ok(
      "after the hub, the play camera has the screen's aspect (no stretched frame)",
      Math.abs(asp - want) < 0.01 && !(game.camera.view && game.camera.view.enabled),
      { aspect: +asp.toFixed(3), screen: +want.toFixed(3) },
    );
    return out;
  });
  let pass = errors.length === 0;
  for (const r of rows) {
    pass = pass && r.pass;
    const { check, pass: p, ...info } = r;
    console.log((p ? 'ok   ' : 'FAIL ') + check + '  ' + JSON.stringify(info));
  }
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
  process.exitCode = pass ? 0 : 1;
  await browser.close();
})();
