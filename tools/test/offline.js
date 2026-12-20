// Offline and update flow through the real service worker (served over an intercepted https origin):
// the first visit caches a complete build, the game boots with the network gone, a new build installs
// in the background copying unchanged files, waits for the player, and a broken deploy never replaces
// a working one.
//   node tools/test/offline.js
const { open } = require('./harness');
const fs = require('fs'),
  path = require('path'),
  crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', '..');
const sha12 = (b) => crypto.createHash('sha1').update(b).digest('hex').slice(0, 12);
(async () => {
  const net = { offline: false, overlay: new Map(), log: [] };
  const { browser, page, errors } = await open('autostart&noquality', { origin: 'https://game.local', net });
  const rows = [],
    ok = (check, pass, info = {}) => rows.push({ check, pass: !!pass, ...info });
  // a cache left by the first service worker (before builds were scoped and hash-checked)
  await page.evaluate(async () => {
    const c = await caches.open('skyhook-0123abcd');
    await c.put('/legacy', new Response('x'));
  });
  const waitController = () => page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 120000 });
  await waitController();
  const cached = await page.evaluate(async () => {
    const k = (await caches.keys()).filter((n) => n.startsWith('skyhook:'));
    const c = await caches.open(k[0]);
    return { caches: k, entries: (await c.keys()).length };
  });
  const sw0 = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'),
    files = (sw0.match(/^  '\.\/[^']+': '[0-9a-f]+',$/gm) || []).length;
  ok('the first visit caches the whole build', cached.caches.length === 1 && cached.entries === files + 1, { ...cached, files });

  // the network goes away: the game still boots, with no errors
  net.offline = true;
  errors.length = 0;
  await page.reload();
  await page.waitForFunction(() => window.game && window.game.state === 'hub', null, { timeout: 120000 });
  ok('the game boots offline', errors.length === 0, { errors: errors.slice(0, 3) });
  net.offline = false;

  // a deploy that changes one file: only that file is downloaded, the build waits for the player
  const cssPath = '/css/style.css',
    css = Buffer.concat([fs.readFileSync(path.join(ROOT, 'css/style.css')), Buffer.from('\n/* build two */\n')]);
  const sw2 = sw0.replace(/const VERSION = '[^']*'/, "const VERSION = 'test0002'").replace(/('\.\/css\/style\.css': ')[0-9a-f]+'/, '$1' + sha12(css) + "'");
  net.overlay.set(cssPath, css);
  net.overlay.set('/sw.js', Buffer.from(sw2));
  net.log.length = 0;
  // (the browser's own update check is not routed through the test server, so a deploy is a new script URL)
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('sw.js?deploy=2', { updateViaCache: 'none' });
  });
  await page.waitForFunction(() => !!window.game.applyUpdate, null, { timeout: 120000 });
  const fetched = net.log.filter((p) => p !== '/sw.js' && !p.endsWith('index.html'));
  ok('an update downloads only what changed', fetched.length === 1 && fetched[0] === cssPath, { fetched: fetched.slice(0, 6) });
  ok('the update waits for the player, with a chip in the hub', await page.evaluate(() => !!document.querySelector('.updchip')));
  const stillOld = await page.evaluate(async () => (await fetch('css/style.css').then((r) => r.text())).includes('build two'));
  ok('until then the running build keeps its own files', !stillOld);
  // the chip's own handler, then the reload it starts (a pointer click waits on rendered frames first, which a
  // software-GL runner can starve)
  await Promise.all([
    page.waitForEvent('framenavigated', { predicate: (f) => f === page.mainFrame(), timeout: 120000 }),
    page.evaluate(() => document.querySelector('.updchip').click()),
  ]);
  await page.waitForFunction(() => window.game && window.game.state === 'hub', null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(500);
  const now = await page.evaluate(async () => ({
    css: (await fetch('css/style.css').then((r) => r.text())).includes('build two'),
    caches: (await caches.keys()).filter((n) => n.startsWith('skyhook:')),
  }));
  ok('tapping the chip restarts into the new build and drops the old cache', now.css && now.caches.length === 1 && now.caches[0].endsWith('test0002'), now);
  ok("the old service worker's cache is cleared out too", await page.evaluate(async () => !(await caches.has('skyhook-0123abcd'))));

  // a broken deploy (a file missing): the install fails and the working build stays
  const sw3 = sw2.replace(/const VERSION = '[^']*'/, "const VERSION = 'test0003'").replace(/('\.\/src\/ui\/map\.js': ')[0-9a-f]+'/, "$1000000000000'");
  net.overlay.set('/sw.js', Buffer.from(sw3));
  net.overlay.set('/src/ui/map.js', null);
  const res = await page.evaluate(async () => {
    const r =
      (await navigator.serviceWorker.register('sw.js?deploy=3', { updateViaCache: 'none' }).catch(() => null)) ||
      (await navigator.serviceWorker.getRegistration());
    await new Promise((ok) => setTimeout(ok, 300));
    for (let i = 0; i < 100 && r.installing; i++) await new Promise((ok) => setTimeout(ok, 100));
    const url = (w) => (w ? w.scriptURL.replace(location.origin, '') : null);
    return {
      active: url(r.active),
      waiting: url(r.waiting),
      installing: url(r.installing),
      caches: (await caches.keys()).filter((n) => n.startsWith('skyhook:')),
    };
  });
  ok(
    'a broken deploy never replaces the working build',
    !/deploy=3/.test(res.waiting || '') && !res.installing && res.caches.length === 1 && res.caches[0].endsWith('test0002'),
    res,
  );
  net.offline = true;
  errors.length = 0;
  await page.reload();
  await page.waitForFunction(() => window.game && window.game.state === 'hub', null, { timeout: 120000 });
  ok('and the working build still boots offline', errors.length === 0, { errors: errors.slice(0, 3) });

  let pass = true;
  for (const r of rows) {
    pass = pass && r.pass;
    const { check, pass: p, ...info } = r;
    console.log((p ? 'ok   ' : 'FAIL ') + check + '  ' + JSON.stringify(info));
  }
  process.exitCode = pass ? 0 : 1;
  await browser.close();
})();
