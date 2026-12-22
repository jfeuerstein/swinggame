// Accessibility and comfort: tap targets and the size of the text on every screen, reduced motion, sensitivity,
// left-handed layout, the contrast of every text colour, and the backup code round trip.
//   node tools/test/a11y.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open('autostart&noquality');
  const rows = await page.evaluate(async () => {
    const out = [],
      ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const s = game.save.data.settings;
    // every control on every screen is at least 44 x 44, and no words are set smaller than 13 px or in capitals
    const small = [],
      tiny = [];
    const scan = (where) => {
      for (const el of document.querySelectorAll('#ui button, #ui [onclick], #ui input[type=range], #ui .minibox')) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
        if (r.width < 43.9 || r.height < 43.9)
          small.push(
            where +
              ': ' +
              (el.className || el.tagName) +
              ' ' +
              Math.round(r.width) +
              'x' +
              Math.round(r.height) +
              ' "' +
              (el.textContent || '').trim().slice(0, 18) +
              '"',
          );
      }
    };
    const read = (where) => {
      const walk = document.createTreeWalker(document.getElementById('ui'), NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const t = walk.currentNode.textContent.trim(),
          el = walk.currentNode.parentElement;
        if (!t || !el.getClientRects().length) continue;
        const st = getComputedStyle(el);
        if (parseFloat(st.fontSize) < 13 || st.textTransform === 'uppercase') tiny.push(where + ': ' + st.fontSize + ' "' + t.slice(0, 24) + '"');
      }
    };
    const look = async (where) => {
      await sleep(40);
      scan(where);
      read(where);
    };
    const m = game.menus;
    for (const tab of ['shift', 'gear', 'cards', 'suits', 'more']) {
      m.showHub(tab);
      await look(tab);
    }
    for (const view of ['crew', 'charms', 'lines', 'tools']) {
      m.view = view;
      m.showHub('suits');
      await look('courier ' + view);
    }
    for (const page of ['help', 'job', 'codex', 'controls', 'display', 'sound', 'comfort', 'career', 'progress', 'testing', 'credits']) {
      m.page = page;
      m.showHub('more');
      await look('settings ' + page);
    }
    m.page = '';
    for (let i = 0; i < 6; i++) {
      m.folio = i;
      m.showHub('cards');
      await look('district ' + i);
    }
    m.folio = null;
    m.showHub('shift');
    m._details(1);
    await look('details');
    m.pack(1, () => {});
    await look('pack');
    m.closeOverlay();
    s.tutorialDone = true;
    game.startRoam();
    game.state = 'play';
    game.update(1 / 60);
    await sleep(100);
    await look('play');
    game.pause();
    await look('pause');
    m.closeOverlay();
    game.state = 'play';
    ok('every control is at least 44 x 44', small.length === 0, { small: small.slice(0, 8) });
    ok('no words are smaller than 13 px, or set in capitals', tiny.length === 0, { tiny: tiny.slice(0, 8) });
    // reduced motion
    s.motion = 'reduced';
    game.applySettings();
    game.pass.amp = 0;
    game.pass.hit(1);
    ok(
      'reduced motion calms the camera, drops the impact punch, thins speed lines and holds the waypoint pins still',
      game.cam.motionScale <= 0.3 && !game.pass.active && game.speedLines.scale < 0.5 && game.entities.still && document.body.classList.contains('reduced'),
    );
    s.motion = 'full';
    game.applySettings();
    ok('full motion restores it', game.cam.motionScale === 1 && game.pass.scale === 1 && !game.entities.still && !document.body.classList.contains('reduced'));
    s.motion = 'auto';
    game.applySettings();
    // steering sensitivity
    s.sensitivity = 1.35;
    game.applySettings();
    const hi = game.input.stickRadius;
    s.sensitivity = 0.75;
    game.applySettings();
    const lo = game.input.stickRadius;
    s.sensitivity = 1;
    game.applySettings();
    ok('sensitivity changes how far the thumb travels for full steer', hi < 60 && lo > 85, { hi: +hi.toFixed(1), lo: +lo.toFixed(1) });
    // left-handed: the speed readout moves out from under a left thumb
    s.hud = 'full'; // (the speed is one of the readouts only the full HUD has)
    s.lefty = true;
    game.applySettings();
    await sleep(50);
    const sp = document.querySelector('#speed').getBoundingClientRect();
    s.lefty = false;
    s.hud = 'essential';
    game.applySettings();
    ok('left-handed play moves the speed readout to the left', sp.right < innerWidth / 2, { right: Math.round(sp.right) });
    // contrast: every colour text is set in, on every ground it is set on
    const lum = (c) => {
      const v = c
        .match(/\d+(\.\d+)?/g)
        .slice(0, 3)
        .map((x) => {
          x /= 255;
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    };
    const css = getComputedStyle(document.documentElement),
      rgb = (v) => {
        const c = document.createElement('i');
        c.style.color = css.getPropertyValue(v);
        document.body.append(c);
        const out = getComputedStyle(c).color;
        c.remove();
        return out;
      },
      ratio = (a, b) => {
        const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p);
        return (x + 0.05) / (y + 0.05);
      };
    const pairs = [
      ...['--fg', '--fg2', '--fg3', '--acc', '--go', '--bad'].flatMap((a) => ['--bg', '--raise'].map((b) => [a, b])),
      ...['--fg', '--fg2'].map((a) => [a, '--raise2']),
      ...['--acc', '--go', '--bad', '--fg'].map((b) => ['--on-acc', b]),
    ].map(([a, b]) => ({ on: a + ' on ' + b, r: +ratio(a, b).toFixed(2) }));
    ok(
      'every text colour meets 4.5:1 on every ground it is used on',
      pairs.every((q) => q.r >= 4.5),
      { least: pairs.sort((a, b) => a.r - b.r)[0] },
    );
    // backup code round trip
    const before = JSON.stringify(game.save.data),
      code = game.save.exportCode();
    game.save.data.coins = 123456;
    const okImport = game.save.importCode(code);
    ok('a backup code restores the profile exactly', okImport && JSON.stringify(game.save.data) === before);
    // mods that are won with districts: a save from before that keeps the ones its level gave it, a new one has none to keep
    const had = (d) => game.save._merge(d).modsHad,
      made = JSON.parse(before);
    ok(
      'a save made now is not given mods when it is loaded, and one from before they were won keeps its own',
      had({ ...made, level: 9 }).length === 0 &&
        had({ v: 3, level: 5 }).join() === 'extratime,afterburner,drafting,double' &&
        had({ v: 3, level: 1, modsHad: ['rush'] }).join() === 'rush',
      { now: had({ ...made, level: 9 }), then: had({ v: 3, level: 5 }) },
    );
    ok('a mangled code is refused', !game.save.importCode('SKY1.nope') && !game.save.importCode('hello'));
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
