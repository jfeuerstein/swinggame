// The art systems: streets only where they are at street level, buildings with varied materials,
// pedestrians on the pavement who fade in rather than pop, pigeons that scatter, suits that wear
// their own headgear, and the street-life props placed.
//   node tools/test/art.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open('autostart&noquality');
  const rows = await page.evaluate(async () => {
    const out = [], ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const st = world.streets;
    // streets
    const ramps = st.segs.filter((s) => s.type === 9 && s.atGrade).length;
    const bridges = st.segs.filter((s) => /Bridge/.test(s.name || '') && s.atGrade && !world.isLand(s.pts[0], s.pts[1])).length;
    const drawn = st.segs.filter((s) => s.atGrade).length;
    ok('ramps and bridges are not drawn on the ground', ramps === 0 && bridges === 0 && drawn > 9000, { ramps, bridges, drawn });
    const junctions = st.segs.filter((s) => s.atGrade && s._set && (s._set[0] > 0 || s._set[1] > 0)).length;
    ok('street ends at crossings carry a junction setback (markings stop there)', junctions > drawn * 0.6, { junctions });
    // buildings: a block of Midtown is not one colour
    const q = world.project(40.7520, -73.9810), walls = new Set(), wins = new Set();
    world.city.forNear(q.x, q.z, 260, (p) => { if (p._look) { walls.add(p._look.wall); wins.add(p._look.win); } });
    ok('a few blocks of Midtown use many materials and window styles', walls.size >= 12 && wins.size >= 4, { walls: walls.size, windowStyles: wins.size });
    const soho = world.project(40.7230, -74.0005);
    let lofts = 0, all = 0;
    world.city.forNear(soho.x, soho.z, 200, (p) => { if (p._look && p.style === 0 && p.y1 > 10 && p.y1 < 45) { all++; if (p._look.win === 2) lofts++; } });
    ok('SoHo is cast-iron lofts', all > 10 && lofts / all > 0.7, { lofts, of: all });
    // crowd
    game.save.data.settings.tutorialDone = true; game.startRoam(); game.state = 'draft';
    const cr = game.open.crowd, p = game.player;
    const fresh = []; const orig = cr._spawn.bind(cr);
    cr._spawn = (...a) => { const n = cr.people.length; orig(...a); if (cr.people.length > n) fresh.push(cr.people[cr.people.length - 1].fade); };
    cr.people.length = 0;
    for (let i = 0; i < 200; i++) cr.update(1 / 60, p.pos.x, p.pos.y, p.pos.z, 0);
    cr._spawn = orig;
    ok('new pedestrians start invisible and dissolve in', fresh.length > 20 && fresh.every((f) => f === 0) && cr.people.some((c) => c.fade === 1), { spawned: fresh.length });
    let onRoad = 0, checked = 0;
    for (const c of cr.people) {
      if (c.fixed || c.x === 0) continue;
      const along = c.fwd ? c.s : c.seg.len - c.s;
      if (along < 20 || along > c.seg.len - 20) continue;           // crossing at a corner is allowed
      checked++; if (cr._onRoad(c.x, c.z)) onRoad++;
    }
    ok('pedestrians walk on the pavement, not in the road', checked > 20 && onRoad <= checked * 0.05, { onRoad, checked });
    const far = cr.people.find((c) => !c.fixed);
    far.x += 1000; cr.t = 0; cr.update(1 / 60, p.pos.x, p.pos.y, p.pos.z, 0);
    ok('someone far away dissolves out instead of vanishing', far.leaving && cr.people.includes(far));
    const builds = new Set(cr.people.map((c) => c.build));
    ok('the crowd mixes all four builds', builds.size === 4);
    // pigeons
    const L = game.life; L.enabled = true; L.flocks.length = 0; L.birds.length = 0;
    const hero = { x: p.pos.x, y: 0.6, z: p.pos.z, speed: 0 };
    for (let i = 0; i < 400 && !L.birds.length; i++) L.update(1 / 30, game.camera.position, hero);
    const b = L.birds[0];
    const h2 = { x: b.x + 2, y: 0.6, z: b.z, speed: 8 };
    L.update(1 / 30, game.camera.position, h2);
    ok('pigeons scatter when the hero comes through', b && b.fly && b.vy > 0);
    ok('the street-life props are placed', L.boardCount > 100 && L.bladeCount > 500 && L.ventCount > 10, { boards: L.boardCount, blades: L.bladeCount, vents: L.ventCount });
    // trees: modelled up close, in three habits, and standing where the cards stood
    const G = world.ground, vq = world.project(40.7336, -73.9967);
    G._treeAt.x = 1e9; G._nearTrees({ x: vq.x, z: vq.z });
    const habits = G.nearTrees.filter((t) => t.mesh.geometry.instanceCount > 0).length;
    ok('trees near the camera are modelled, in three habits', G.nearTreeCount > 20 && G.nearTreeCount < 420 && habits === 3, { near: G.nearTreeCount, habits });
    G._treeAt.x = 1e9; G._nearTrees({ x: 1e6, z: 1e6 });
    ok('and none are drawn where there are no trees', G.nearTreeCount === 0);
    G._treeAt.x = 1e9;
    // roofs: parapets on plain flat roofs (not on corniced ones or on rooftop furniture), and furniture beyond tanks and bulkheads
    const mods2 = await import('/src/world/cityrender.js');
    const tile = [...world.city.tiles.values()].find((t) => t.prisms.length > 60), low = tile.prisms.filter((q) => q.y1 <= 60);
    const clutter = mods2.roofClutter(low, world.city);
    mods2.buildPrismGeometry(low.concat(clutter), world.zone);
    const par = low.filter((q) => q._par > 0).length, wrong = low.filter((q) => q._par > 0 && q._look.corn > 0).length + clutter.filter((q) => q._par > 0).length;
    ok('plain flat roofs get a parapet; corniced roofs and roof furniture do not', par > 0 && wrong === 0, { par, of: low.length });
    const dressed = clutter.filter((q) => q._look && q._look.wallRGB && q.clutter && [164, 78, 38].includes(q._look.wallRGB[0])).length;
    ok('roofs carry decks, planters or solar panels as well as tanks', dressed > 0, { dressed, clutter: clutter.length });
    // rooftop furniture is solid where its tile is loaded, and goes when the tile goes
    const R = world.render, solids = [...R.solids.values()].flat(), cap = solids.find((q) => q.n === 8 && q.y1 - q.y0 < 1);
    const hp = game.player; hp.reset(cap.cx, cap.y1 + 0.56, cap.cz, 0); hp.mode = 'ground';
    for (let k = 0; k < 40; k++) game.step(1 / 60, { hold: false, steer: 0, lift: 0, events: [] });
    ok('a water tank can be stood on', solids.length > 200 && hp.mode === 'ground' && Math.abs(hp.pos.y - 0.56 - cap.y1) < 0.05, { solids: solids.length, y: +(hp.pos.y - 0.56).toFixed(2), top: cap.y1 });
    ok('masts stay out of the way', solids.every((q) => q.maxx - q.minx > 0.7 && q.maxz - q.minz > 0.7));
    // people and cars far from the camera are drawn light: no outline, and for people a third of the triangles
    const near = cr.groups.reduce((a, q) => a + q.mesh.count, 0), far2 = cr.farGroups.reduce((a, q) => a + q.mesh.count, 0);
    const light = cr.farGroups.every((q, i) => q.geo.index.count < cr.groups[i].geo.index.count * 0.45 && !q.outline);
    ok('most of the crowd is drawn in its light version', far2 > near && light, { near, far: far2 });
    const T = game.traffic; for (let i = 0; i < 300; i++) T.update(1 / 60, p.pos.x, p.pos.z);
    const carsDrawn = T.meshes.reduce((a, q) => a + q.count, 0), inked = T.outlines.reduce((a, q) => a + q.count, 0);
    ok('only cars near the hero carry an ink outline', carsDrawn > 20 && inked < carsDrawn && T.outlines.every((q, i) => q.count <= T.meshes[i].count), { cars: carsDrawn, outlined: inked });
    // parked cars: a row along the kerb, the nearest solid enough to stand on
    const P = game.parked, sq = world.project(40.7336, -73.9967), sn = world.streets.nearest(sq.x, sq.z, 200);
    P.enabled = true; P.at.x = 1e9; P.update({ x: sn.x, z: sn.z }, { x: sn.x, z: sn.z });
    const car = P.solids[0];
    ok('cars are parked along the kerbs, and the nearest are solid', P.count > 30 && P.solids.length > 4 && P.outline.geometry.instanceCount < P.count && world.city.heightAt(car.cx, car.cz) === 1.3, { parked: P.count, solid: P.solids.length });
    ok('nobody parks in the middle of the road or on the pavement', P.solids.every((q) => { const n = world.streets.nearest(q.cx, q.cz, 40); return n && n.d > n.seg.w / 2 - 2.4 && n.d < n.seg.w / 2; }));
    const jb = game.open.jobs.find((q) => q.type !== 'crossing'); P.at.x = 1e9; P.update({ x: jb.x, z: jb.z }, { x: jb.x, z: jb.z });
    let onMarker = 0; for (let i = 0; i < P.count; i++) if (Math.hypot(P.car[i * 4] - jb.x, P.car[i * 4 + 1] - jb.z) < 7) onMarker++;
    ok('no car is parked on a job marker', P.count > 5 && onMarker === 0, { parked: P.count, onMarker });
    P.at.x = 1e9; P.update({ x: 1e6, z: 1e6 }, { x: 1e6, z: 1e6 });
    ok('and they are gone from the collision grid when the hero is not there', P.count === 0 && world.city.heightAt(car.cx, car.cz) === 0);
    P.at.x = 1e9;
    // landmark walls and the things you pick up
    const gq = world.project(40.8134, -73.9631); let tomb = null; world.city.forNear(gq.x, gq.z, 10, (q) => { if (!q.clutter && !q.bridge && (!tomb || q.y1 > tomb.y1)) tomb = q; });
    ok('Grant\'s Tomb is dressed stone, not an apartment block', tomb && tomb._look && (tomb._look.flags & 2) && tomb._look.base >= 50 && !(tomb._look.flags & 1), { base: tomb && tomb._look && tomb._look.base });
    const E = game.entities;
    ok('parcels, coins and patch-ups are printed objects, not primitives', !!E.pickupKinds.parcel[0].attributes.color && E.pickupKinds.parcel[0].attributes.position.count > 200 && !!E.pickupKinds.coin[0].attributes.color);
    // the hero looks at things: the head turns to a target and comes back, and a held pose never lets the turn pile up
    const A = game.avatar, hp2 = game.player, pk = world.project(40.7712, -73.9742);
    hp2.reset(pk.x, 0.56, pk.z, 0); hp2.heading = 0; hp2.mode = 'ground'; hp2.vel.set(0, 0, 0);
    A.debugClip = { name: 'Idle_Loop', t: 0.3 };
    const headYaw = (gz) => { A.gaze = gz; for (let k = 0; k < 150; k++) A.update(1 / 60); A.root.updateMatrixWorld(true); const hq = A._bones.Head.getWorldQuaternion(A._bones.Head.quaternion.clone()); return hq; };
    const q0 = headYaw(null), ql = headYaw({ x: hp2.pos.x - 9, y: 1.6, z: hp2.pos.z - 6 }), qb = headYaw(null);
    const fwdOf = (qq) => { const dq = qq.clone().multiply(q0.clone().invert()), v = hp2.pos.clone().set(0, 0, -1).applyQuaternion(dq); return Math.round(Math.atan2(-v.x, -v.z) * 57.3); };
    A.debugClip = null;
    ok('the hero turns his head to look, and looks back', Math.abs(fwdOf(ql) - 56) <= 3 && Math.abs(fwdOf(qb)) <= 2, { turned: fwdOf(ql), back: fwdOf(qb) });
    // people keep their colours: light and shade split the whole figure, not each pixel, so a swinging arm cannot flip a shirt's tone
    const pm = cr.groups[0].mesh.material;
    ok('a pedestrian is lit as one figure, not pixel by pixel', /vSide/.test(pm.fragmentShader) && !/dot\(normalize\(vN\), uSunDir\)/.test(pm.fragmentShader));
    // the hero: slimmer than the stock figure, and smooth (its normals shared across each seam)
    const body = []; A.model.traverse((q) => { if (q.isSkinnedMesh && !q.userData.outline && /Mannequin/.test(q.name)) body.push(q); });
    ok('the hero has been slimmed and smoothed', body.length >= 2 && A.model.scale.x < A.model.scale.y * 0.9 && body.every((q) => q.geometry.attributes.normal.array instanceof Float32Array), { meshes: body.length, widthToHeight: +(A.model.scale.x / A.model.scale.y).toFixed(2) });
    // a suit can be a whole character model: none are listed yet, so every suit is the stock figure with its kit, and
    // asking for one that does not exist changes nothing
    const bodyShown = () => { let n = 0; A.model.traverse((q) => { if (q.isSkinnedMesh && !q.userData.outline && /Mannequin/.test(q.name) && q.visible) n++; }); return n; };
    ok('with no suit models listed, the stock figure is worn', Object.keys(A.suitModels).length === 0 && bodyShown() >= 2 && !A.suitShown && Object.keys(A.bones).length === 72, { listed: Object.keys(A.suitModels).length, bones: Object.keys(A.bones).length });
    // suits
    const av = game.avatar, mods = await import('/src/player/avatar.js'), bad = [];
    for (const [id, s] of Object.entries(mods.SUITS)) {
      av.setSuit(id);
      const shown = Object.entries(av.pieces).filter(([k, o]) => k.startsWith('Acc_') && o.visible).map(([k]) => k);
      if (shown.length !== (s.hat ? 1 : 0) || (s.hat && shown[0] !== s.hat) || av.pieces.Kit_Goggles.visible !== !!s.goggles) bad.push(id);
    }
    av.setSuit(game.save.data.suit);
    ok('every suit wears its own headgear and nothing else', bad.length === 0, { bad });
    return out;
  });
  let pass = errors.length === 0;
  for (const r of rows) { pass = pass && r.pass; const { check, pass: p, ...info } = r; console.log((p ? 'ok   ' : 'FAIL ') + check + '  ' + JSON.stringify(info)); }
  if (errors.length) console.log('PAGE ERRORS:', errors.slice(0, 5));
  process.exitCode = pass ? 0 : 1;
  await browser.close();
})();
