// Accessibility and comfort: tap targets, reduced motion, sensitivity, left-handed layout, contrast of
// small red text, and the backup code round trip.
//   node tools/test/a11y.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open('autostart&noquality');
  const rows = await page.evaluate(async () => {
    const out = [],
      ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const s = game.save.data.settings;
    // every control in the hub tabs and the play HUD is at least 44 x 44 (an .ibtn carries a 6 px invisible margin)
    const small = [];
    const scan = (where) => {
      for (const el of document.querySelectorAll('#ui button, #ui [onclick], #ui input[type=range], #ui .minibox')) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
        const pad = el.classList.contains('ibtn') ? 12 : 0;
        if (r.width + pad < 44 || r.height + pad < 44)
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
    for (const tab of ['shift', 'gear', 'cards', 'suits', 'more']) {
      game.menus.showHub(tab);
      await sleep(60);
      scan(tab);
    }
    s.tutorialDone = true;
    game.startRoam();
    game.state = 'play';
    game.update(1 / 60);
    await sleep(100);
    scan('play');
    ok('every control is at least 44 x 44', small.length === 0, { small: small.slice(0, 8) });
    // reduced motion
    s.motion = 'reduced';
    game.applySettings();
    game.misprint.amp = 0;
    game.misprint.hit(1);
    ok(
      'reduced motion calms the camera, drops the print slip, thins speed lines and holds the waypoint pins still',
      game.cam.motionScale <= 0.3 && !game.misprint.active && game.speedLines.scale < 0.5 && game.entities.still && document.body.classList.contains('reduced'),
    );
    s.motion = 'full';
    game.applySettings();
    ok(
      'full motion restores it',
      game.cam.motionScale === 1 && game.misprint.scale === 1 && !game.entities.still && !document.body.classList.contains('reduced'),
    );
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
    s.lefty = true;
    game.applySettings();
    await sleep(50);
    const sp = document.querySelector('#speed').getBoundingClientRect();
    s.lefty = false;
    game.applySettings();
    ok('left-handed play moves the speed readout to the left', sp.right < innerWidth / 2, { right: Math.round(sp.right) });
    // contrast of small red text on paper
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
    game.toHub();
    game.menus.showHub('more');
    await sleep(60);
    const sec = getComputedStyle(document.querySelector('.sec')).color,
      paper = lum('rgb(246,234,208)');
    const ratio = (paper + 0.05) / (lum(sec) + 0.05);
    ok('small red headings meet 4.5:1 on paper', ratio >= 4.5, { ratio: +ratio.toFixed(2) });
    // backup code round trip
    const before = JSON.stringify(game.save.data),
      code = game.save.exportCode();
    game.save.data.coins = 123456;
    const okImport = game.save.importCode(code);
    ok('a backup code restores the profile exactly', okImport && JSON.stringify(game.save.data) === before);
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
