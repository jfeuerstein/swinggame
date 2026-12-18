// Platform guards: a crash gets a card (and the game keeps going), a crash every frame offers a restart,
// storage failures and a second copy of the game are explained, leaving the app saves, and a lost WebGL
// context comes back.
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
  process.exitCode = pass ? 0 : 1;
  await browser.close();
})();
