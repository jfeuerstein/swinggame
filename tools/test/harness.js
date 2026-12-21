// Opens the game in headless Chromium at phone size, serving the repo straight
// from disk through request interception (no web server needed).
//   npm i playwright   (or use a machine where it is already installed)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

async function open(query = 'autostart&noquality', opts = {}) {
  const browser = await chromium.launch(opts.launch || {});
  const ctx = await browser.newContext({
    viewport: { width: opts.w || 390, height: opts.h || 844 },
    deviceScaleFactor: opts.dsf || +process.env.DSF || 1,
    hasTouch: true,
    isMobile: true,
    ...(opts.screen ? { screen: opts.screen } : {}),
  });
  // opts.init: a script run in the page before the game's own (to stand in for a browser quirk)
  if (opts.init) await ctx.addInitScript(opts.init);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  // opts.origin: serve from another origin (https makes it a secure context, so the service worker runs);
  // opts.net: { offline, overlay: Map(path -> Buffer | null for a 404), log: [] } to fake deploys and outages
  const origin = opts.origin || 'http://game.local',
    net = opts.net || null;
  await ctx.route(origin + '/**', (route) => {
    let p = decodeURIComponent(new URL(route.request().url()).pathname);
    if (net) {
      net.log && net.log.push(p);
      if (net.offline) return route.abort('internetdisconnected');
    }
    if (p.endsWith('/')) p += 'index.html';
    const type = { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' };
    if (net && net.overlay && net.overlay.has(p)) {
      const body = net.overlay.get(p);
      return body ? route.fulfill({ status: 200, body, headers: type }) : route.fulfill({ status: 404, body: 'not found' });
    }
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'not found' });
    const body = fs.readFileSync(file);
    route.fulfill({ status: 200, body, headers: { ...type, 'content-length': String(body.length) } });
  });
  await page.goto(origin + '/index.html?' + query);
  await page.waitForFunction(() => window.game && window.game.state === 'hub', null, { timeout: 120000 });
  // a save's first shift opens with practice and Halcyon's arrival (src/game/run.js): the tests start after all that,
  // with the city held, unless they ask for a fresh save
  if (!opts.fresh)
    await page.evaluate(() => {
      const g = window.game;
      if (g.save.data.fell !== false) return;
      g.save.data.fell = true;
      g.syncHeld();
      g.menus.showHub();
    });
  return { browser, ctx, page, errors };
}
module.exports = { open };
