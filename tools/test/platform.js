// Platform guards: a crash gets a card (and the game keeps going), a crash every frame offers a restart,
// storage failures and a second copy of the game are explained, leaving the app saves, a lost WebGL
// context comes back, and an iPhone home-screen app handed a short window prints the strip below it as a margin.
//   node tools/test/platform.js
const { open } = require('./harness');
(async () => {
  const { browser, page, errors } = await open('autostart&noquality');
  const rows = await page.evaluate(async () => {
    const out = [],
      ok = (check, pass, info = {}) => out.push({ check, pass: !!pass, ...info });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const frames = async (n) => {
      const f0 = window.__frames;
      while (window.__frames < f0 + n) await sleep(20);
    };
    const card = () => document.querySelector('.notice .t') && document.querySelector('.notice .t').textContent;
    const buttons = () => [...document.querySelectorAll('.notice button')].map((b) => b.textContent);
    // one bad frame: a card, the loop carries on
    const upd = game.update;
    let once = true;
    game.update = function (dt) {
      if (once) {
        once = false;
        throw new Error('test crash');
      }
      return upd.call(this, dt);
    };
    await frames(3);
    const f0 = window.__frames;
    await frames(5);
    ok('a crash shows a card and the game keeps running', card() === 'Something went wrong' && buttons().includes('Keep playing') && window.__frames > f0, {
      card: card(),
      buttons: buttons(),
    });
    document.querySelector('.notice button').click();
    ok('"Keep playing" closes it', !document.querySelector('.notice'));
    // a crash every frame: only a restart is offered
    game.update = () => {
      throw new Error('test crash every frame');
    };
    await frames(30);
    ok('a crash every frame offers a restart only', card() === 'Something went wrong' && buttons().length === 1 && buttons()[0] === 'Restart', {
      buttons: buttons(),
    });
    game.update = upd;
    document.querySelector('.notice').remove();
    // storage refuses the save
    const ls = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    game.save.failed = false;
    game.save.commit();
    Storage.prototype.setItem = ls;
    ok(
      'a refused save is explained',
      game.hud.toastQ.some((t) => t[0] === 'Progress not saved'),
    );
    game.save.commit();
    // leaving the app saves straight away
    game.save.data.stats.calls = 4242;
    dispatchEvent(new Event('pagehide'));
    ok('leaving the app saves', JSON.parse(localStorage.getItem('skyhook.save.v1') || '{}').stats.calls === 4242);
    // a second copy takes the save over
    const key = 'skyhook.save.v1.owner';
    dispatchEvent(new StorageEvent('storage', { key, newValue: 'someone-else' }));
    const before = localStorage.getItem(key.replace('.owner', ''));
    game.save.data.stats.calls = 1;
    game.save.commit();
    ok(
      'another copy taking over stops this one saving and says so',
      card() === 'Open somewhere else' && game.save.readOnly && localStorage.getItem(key.replace('.owner', '')) === before,
      { card: card() },
    );
    document.querySelector('.notice').remove();
    game.save.readOnly = false;
    // the GPU goes away and comes back
    const gl = game.renderer.getContext(),
      lose = gl.getExtension('WEBGL_lose_context');
    lose.loseContext();
    await sleep(300);
    const during = card();
    lose.restoreContext();
    await sleep(1500);
    await frames(5);
    game.save.data.settings.tutorialDone = true;
    game.startRoam();
    game.state = 'draft';
    game.update(1 / 60);
    game.render(1 / 60);
    const px = new Uint8Array(4 * 64 * 64);
    gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let lit = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 30) lit++;
    ok(
      'a lost WebGL context is explained and comes back',
      during === 'Restoring graphics' && !document.querySelector('.notice') && !gl.isContextLost() && lit > 100,
      { during, lit },
    );
    return out;
  });
  // the crashes above were on purpose
  const real = errors.filter((e) => !/test crash/.test(e) && !/CONTEXT_LOST|context lost/i.test(e));
  let pass = real.length === 0;
  for (const r of rows) {
    pass = pass && r.pass;
    const { check, pass: p, ...info } = r;
    console.log((p ? 'ok   ' : 'FAIL ') + check + '  ' + JSON.stringify(info));
  }
  if (real.length) console.log('PAGE ERRORS:', real.slice(0, 5));
  await browser.close();

  // An iPhone home-screen app can be launched in a window a status bar (here 47 px) short of the screen, with the
  // strip at the bottom, where nothing but the page's background is drawn, and WebKit keeps it short only while the
  // page is no taller than the window.  The page is made as tall as the screen; while the window is short the game
  // stays in it (canvas, HUD layer, drawing size and the frame's shape), the strip is noticed and the bottom safe area
  // dropped; when WebKit grows the window (a resize) the game follows it to the screen's bottom edge and the safe area
  // comes back.  A plain browser window is left alone.
  const fit = async (standalone) => {
    const o = await open('autostart&noquality', {
      h: 797,
      screen: { width: 390, height: 844 },
      init: standalone ? () => Object.defineProperty(navigator, 'standalone', { get: () => true }) : undefined,
    });
    // an iPhone's safe area (the status bar, the home indicator)
    const cdp = await o.page.context().newCDPSession(o.page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34, left: 0, right: 0 } });
    await o.page.evaluate(() => dispatchEvent(new Event('resize')));
    const read = () =>
      o.page.evaluate(async () => {
        const { view } = await import('./src/core/viewport.js');
        const box = (s) => Math.round(document.querySelector(s).getBoundingClientRect().height),
          cam = game.camera;
        return {
          page: box('html'),
          canvas: box('#gl'),
          ui: box('#ui'),
          buffer: game.renderer.domElement.height / game.renderer.getPixelRatio(),
          aspect: +(cam.view && cam.view.enabled ? cam.view.width / cam.view.height : cam.aspect).toFixed(3),
          strip: view.strip,
          cls: document.documentElement.classList.contains('strip'),
          sab: getComputedStyle(document.documentElement).getPropertyValue('--sab').trim(),
          inset: game.input.bottomInset,
        };
      });
    const r = await read();
    // WebKit growing the window to the screen
    await o.page.setViewportSize({ width: 390, height: 844 });
    await o.page.evaluate(() => dispatchEvent(new Event('resize')));
    await o.page.waitForTimeout(100);
    const grown = await read();
    const errs = o.errors.slice();
    await o.browser.close();
    return { ...r, grown, errs };
  };
  const app = await fit(true),
    tab = await fit(false);
  const fills = (q, h) => q.canvas === h && q.ui === h && q.buffer === h && q.aspect === +(390 / h).toFixed(3);
  const inWindow = (q) => fills(q, 797) && !q.errs.length;
  // The strip itself: a window shorter than the screen (the root box 797 px in an 844 px page, every layer hidden)
  // shows the page's ink below it.
  const m = await open('autostart&noquality');
  await m.page.evaluate(() => {
    document.documentElement.style.height = '797px';
    for (const el of document.body.children) el.style.visibility = 'hidden';
  });
  await m.page.waitForTimeout(100);
  const shot = (await m.page.screenshot({ clip: { x: 0, y: 790, width: 390, height: 54 } })).toString('base64');
  const margin = await m.page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const k = img.height / 54,
      at = (y) => Array.from(g.getImageData(Math.round(195 * k), Math.round(y * k), 1, 1).data.slice(0, 3));
    return { edge: at(8.5), below: at(30) };
  }, shot);
  await m.browser.close();
  const near = (a, hex) => a.every((v, i) => Math.abs(v - parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16)) <= 6);
  const fits = [
    [
      'an iPhone home-screen app handed a short window makes the page as tall as the screen, stays in the window, ' +
        'notices the strip and drops the bottom safe area',
      app.page === 844 && inWindow(app) && app.strip === 47 && app.cls && app.sab === '0px' && app.inset === 0,
      app,
    ],
    [
      'when the window grows to the screen the game reaches its bottom edge, with no strip and the safe area back',
      fills(app.grown, 844) && app.grown.page === 844 && app.grown.strip === 0 && !app.grown.cls && app.grown.inset === 34,
      app.grown,
    ],
    [
      'a browser window is sized to the window, with no strip, and the page is left alone',
      inWindow(tab) && tab.page === 797 && tab.strip === 0 && !tab.cls && tab.inset === 34,
      tab,
    ],
    ['below a short window the page shows its ink', near(margin.edge, '#0f1218') && near(margin.below, '#0f1218'), margin],
  ];
  for (const [check, p, info] of fits) {
    pass = pass && p;
    console.log((p ? 'ok   ' : 'FAIL ') + check + '  ' + JSON.stringify(info));
  }
  process.exitCode = pass ? 0 : 1;
})();
