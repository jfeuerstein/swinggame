// In-game overlay.  Plain DOM on top of the canvas so text stays crisp.
import * as THREE from 'three';
import { fmtNum, fmtTime, clamp } from '../core/util.js';
import { view } from '../core/viewport.js';
import { MAX_STRIKES } from '../game/run.js';
import { LANDMARKS } from '../game/landmarks.js';
import { icon } from './icons.js';
import { DispatchHud } from './dispatchhud.js';

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

const _v = new THREE.Vector3();

const BASIC = new Set(['hold', 'steer', 'release']);
/** Signs whose moment will not wait for a word in the air to clear. */
const URGENT = new Set(['roll', 'whip', 'bounce']);

export class Hud {
  constructor(root, game) {
    this.game = game;
    const el = (this.el = h('div', { id: 'hud', class: 'hide' }));
    el.append(
      (this.flowfx = h('div', { id: 'flowfx' })),
      h(
        'div',
        { class: 'top' },
        (this.vitals = h(
          'div',
          { class: 'vitals' },
          h(
            'div',
            { class: 'pips' },
            (this.pips = h('div', { class: 'pips', style: 'margin:0' })),
            (this.strikes = h('span', { class: 'strikes' }, h('i'), h('i'), h('i'))),
          ),
        )),
        h(
          'div',
          { class: 'scorebox' },
          // a shift's pay so far: the one number a shift is measured by (no points score)
          (this.score = h('div', { id: 'score', class: 'hide' }, icon('coin'), (this.pay = h('span', {}, '0')))),
          (this.flowRow = h(
            'div',
            { class: 'flow' },
            (this.mult = h('span', { id: 'mult' }, 'x1')),
            (this.flow = h('div', { class: 'bar', id: 'flow' }, h('i'))),
          )),
        ),
        h(
          'div',
          { class: 'right' },
          h(
            'div',
            { class: 'row', style: 'gap:7px' },
            (this.coinPill = h('div', { class: 'pill' }, icon('coin'), (this.coins = h('span', {}, '0')))),
            h('button', { class: 'ibtn', 'data-ui': true, 'aria-label': 'Pause', onclick: () => game.pause() }, icon('pause')),
          ),
          // the minimap is drawn north-up a few times a second and turned smoothly every frame; the arrow sits on top
          h(
            'div',
            { class: 'minibox', 'data-ui': true, role: 'button', 'aria-label': 'Open the city map', onpointerup: () => game.openMap() },
            (this.mini = h('canvas', { id: 'mini', width: 184, height: 184 })),
            (this.miniArrow = h('i', { class: 'arrow' })),
          ),
        ),
      ),
      // one column under the top bar: whatever is showing stacks, nothing overlaps
      (this.stack = h(
        'div',
        { id: 'stack' },
        (this.objective = h(
          'div',
          { id: 'objective', class: 'hide' },
          (this.objTitle = h('div', { class: 't' }, (this.objI = h('span')), (this.objT = h('span')))),
          (this.objTime = h('div', { class: 'time' })),
          (this.objP = h('div', { class: 'p' })),
          // a showdown's race to the live stop: your pip and the flagship's, in seconds to the stop
          (this.sdRace = h(
            'div',
            { class: 'race hide', 'aria-hidden': 'true' },
            h('span', { class: 'k' }, 'You'),
            h('div', { class: 'trk' }, (this.sdDr = h('b', { class: 'dr' }, icon('boss'))), (this.sdMe = h('b', { class: 'me' })), h('i', { class: 'door' })),
            (this.sdEta = h('b', { class: 'eta' })),
          )),
        )),
        (this.bossbar = h(
          'div',
          { id: 'bossbar', class: 'hide' },
          (this.bossName = h('div', { class: 'n' })),
          (this.bossHp = h('div', { class: 'bar' }, h('i'))),
        )),
        (this.tut = h('div', { id: 'tut', class: 'hide' })),
        (this.toastEl = h('div', { id: 'toast' }, (this.toastA = h('div', { class: 'a' })), (this.toastB = h('div', { class: 'b' })))),
        (this.post = h('div', { id: 'post' })),
      )),
      (this.bannerEl = h('div', { id: 'banner' }, (this.banA = h('div', { class: 'a' })), (this.banB = h('div', { class: 'b' })))),
      (this.pops = h('div', { id: 'pops' })),
      (this.countEl = h('div', { id: 'count', 'aria-live': 'assertive' }, (this.countA = h('b')), (this.countB = h('small')))),
      (this.chainEl = h('div', { id: 'chain', 'aria-live': 'polite' })),
      (this.hint = h('div', { id: 'hint' }, 'No anchor in reach')),
      // the waypoint: a small inked diamond on the spot while it is on screen, an arrow at the edge turned toward it when not
      (this.way = h(
        'div',
        { id: 'way', class: 'hide' },
        h('div', { class: 'd' }),
        (this.wayA = h('div', {
          class: 'a',
          html: '<svg viewBox="-13 -13 26 26" aria-hidden="true"><path class="k" d="M10 0L-6-8.5-2.5 0-6 8.5Z"/><path class="f" d="M10 0L-6-8.5-2.5 0-6 8.5Z"/></svg>',
        })),
        (this.wayM = h('div', { class: 'm' })),
      )),
      // a move cue (src/player/cues.js): the sign over the hero, and the mark on the place a move is aimed at
      (this.cueMark = h('div', { id: 'cuemark', 'aria-hidden': 'true' }, h('i'))),
      (this.cueEl = h('div', { id: 'cue', 'aria-hidden': 'true' })),
      (this.stick = h('div', { id: 'stick' }, (this.stickKnob = h('i')))),
      (this.promptEl = h(
        'div',
        { id: 'prompt', class: 'hide' },
        (this.promptI = h('span', { class: 'pi' })),
        h(
          'div',
          { class: 'grow' },
          (this.promptA = h('div', { class: 'a' })),
          (this.promptB = h('div', { class: 'b' })),
          h('div', { class: 'bar' }, (this.promptK = h('i'))),
        ),
      )),
      (this.loc = h('div', { id: 'loc' })),
      (this.speed = h('div', { id: 'speed' })),
      (this.dmg = h('div', { id: 'dmg' })),
      (this.insetEl = h(
        'div',
        { id: 'inset', class: 'hide', 'aria-hidden': 'true' },
        (this.insetImg = h('div', { class: 'img' })),
        (this.insetCap = h('div', { class: 'cap' })),
      )),
    );
    root.append(el);
    this.dsp = new DispatchHud(this); // the dispatch card, at the top of the stack (src/ui/dispatchhud.js)
    this.mctx = this.mini.getContext('2d');
    this.t = 0;
    this.slow = 0;
    this.popN = 0;
    this.lastBeep = 0;
    this.boss = null;
    this.cache = {};
    this.toastQ = [];
    this.toastT = 0;
    this.bannerT = 0;
    this.postT = 0;
    this.dPay = 0;
    this.dCoins = 0;
    this.hurtT = 0;
    this.coinT = 0;
    this.lastCoins = -1;
  }

  show(on) {
    this.el.classList.toggle('hide', !on);
  }
  set(key, el, value) {
    if (this.cache[key] !== value) {
      this.cache[key] = value;
      el.textContent = value;
    }
  }

  banner(a, b = '', kind = '') {
    this.banA.textContent = a;
    this.banB.textContent = b;
    this.bannerEl.className = 'on ' + kind;
    this.bannerT = 2.4;
    // one headline at a time: a caption being read steps aside and comes back once the banner has gone
    if (this.toastT > 0) {
      if (this.toastT > 1) this.toastQ.unshift([this.toastA.textContent, this.toastB.textContent]);
      this.toastT = 0;
      this.toastEl.classList.remove('on');
    }
    this._placeBanner();
  }
  /** How far down the stacked panels reach (px), measured a few times a second rather than every frame. */
  _stackBottom() {
    if (!(this.t - this._stackAt < 0.2) || this._stackAt > this.t) {
      this._stackAt = this.t;
      const r = this.stack.getBoundingClientRect();
      this._stackB = r.height > 4 ? r.bottom : 0;
    }
    return this._stackB;
  }
  /** Banners sit a little above the middle, or just under the stacked panels when those reach further down. */
  _placeBanner() {
    const r = this.stack.getBoundingClientRect(),
      y = Math.max(view.h * 0.37, (this.stack.childElementCount ? r.bottom : 0) + 16);
    this.bannerEl.style.top = Math.min(y, view.h * 0.58) + 'px';
    // remember where it sits, so score pops and the waypoint can keep clear of it
    const b = this.bannerEl.getBoundingClientRect();
    this.banTop = b.top;
    this.banBottom = b.bottom;
  }
  toast(a, b = '') {
    this.toastQ.push([a, b]);
    if (this.toastQ.length > 3) this.toastQ.shift();
  }
  /**
   * A word popped over the action.  With `fold`, a repeat of the same word while the last one is still rising folds
   * into it ("PERFECT ×3") instead of stacking another line: a run of perfect swings is one beat, not five.
   */
  pop(text, color, fold = false) {
    const now = performance.now(),
      last = this.lastPop;
    if (fold && last && last.key === text && now - last.at < 900 && last.el.isConnected) {
      last.n++;
      last.at = now;
      last.el.textContent = text + ' ×' + last.n;
      last.el.classList.remove('again');
      void last.el.offsetWidth;
      last.el.classList.add('again');
      clearTimeout(last.timer);
      last.timer = setTimeout(() => last.el.remove(), 1100);
      return;
    }
    // while a banner is up, pops rise from just under it instead of printing over it
    this.pops.style.top = this.bannerT > 0 && this.banBottom ? Math.max(view.h * 0.44, this.banBottom + 14) + 'px' : '';
    const el = h('div', { class: 'pop', style: `color:${color};top:${(this.popN++ % 3) * 22}px` }, text);
    this.pops.append(el);
    const timer = setTimeout(() => el.remove(), 1100);
    this.lastPop = fold ? { key: text, el, n: 1, at: now, timer } : null;
    while (this.pops.children.length > 3) this.pops.firstChild.remove();
  }
  /** A short line of guidance in the middle of the screen (used for 'no anchor' and 'line blocked'). */
  /**
   * The trick chain as lettered caption boxes down the left side: it builds while the hero is in the air with the
   * Flow it will bank, stamps that Flow when the chain is banked, and is struck through on a bail.
   */
  trickChain(names, flow, state) {
    const el = this.chainEl,
      shown = names.slice(-4);
    el.replaceChildren(
      ...(names.length > 4 ? [h('div', { class: 'more' }, '+' + (names.length - 4))] : []),
      ...shown.map((n, i) => h('div', { class: 'link' + (i === shown.length - 1 && state === 'open' ? ' new' : ''), style: '--i:' + i }, n)),
      h('div', { class: 'tally ' + state }, state === 'bail' ? 'BAIL!' : '+' + flow + ' FLOW'),
    );
    el.className = 'on ' + state;
    this.chainT = state === 'open' ? 99 : state === 'bank' ? 1.5 : 1.2;
    this._placeChain();
  }
  /** The chain hangs under whatever the stack is showing, and under a banner when one is up, so the three never print over each other. */
  _placeChain() {
    const H = view.h,
      r = this.stack.getBoundingClientRect();
    let y = Math.max(H * 0.3, r.height > 4 ? r.bottom + 12 : 0);
    if (this.bannerT > 0 && this.banBottom > 0) y = Math.max(y, this.banBottom + 12);
    this.chainEl.style.top = Math.min(y, H * 0.6) + 'px';
    this.chainPlaceT = 0.2;
  }

  /** The opening of a shift, as three comic panels stamped in one after another. */
  opener(panels) {
    this.openerEl?.remove();
    const el = (this.openerEl = h(
      'div',
      { id: 'opener', 'aria-live': 'polite' },
      ...panels.map((p, i) =>
        h(
          'div',
          { class: 'panel ' + p.tone, style: '--i:' + i },
          h('div', { class: 'k' }, p.kicker),
          h('div', { class: 'h' }, p.head),
          h('div', { class: 's' }, p.sub),
        ),
      ),
    ));
    this.el.append(el);
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => {
      el.remove();
      if (this.openerEl === el) this.openerEl = null;
    }, 3000);
  }

  /** A neighbourhood seen for the first time: the location plate turns yellow and carries the count for a while. */
  discovered(text, secs = 4.5) {
    this.locNew = text;
    this.locNewT = secs;
    this.slow = 0;
  }
  /**
   * A one-line coaching hint.  It really is once in a while: the same words wait `gap` seconds before they
   * can show again, and stop after `max` showings in a session (a player who has read it three times knows).
   */
  hintOnce(text, secs = 1.5, gap = 45, max = 3) {
    const seen = (this.hintSeen ||= {}),
      s = seen[text] || (seen[text] = { n: 0, at: -1e9 }),
      now = performance.now() / 1000;
    if (s.n >= max || now - s.at < gap) return false;
    s.n++;
    s.at = now;
    this.hint.textContent = text;
    this.hintT = secs;
    return true;
  }
  /** A boost asked for with none left: the meter it is waiting on jumps out. */
  noBoost() {
    this.pips.classList.remove('nope');
    void this.pips.offsetWidth; // start again from the top
    this.pips.classList.add('nope');
  }
  pulseFlow() {
    this.mult.classList.add('pulse');
    setTimeout(() => this.mult.classList.remove('pulse'), 180);
  }
  /** A knock: the red flash, and the vitals come up for a moment while roaming. */
  flashDamage() {
    this.hurtT = 3.5;
    this.dmg.classList.add('on');
    requestAnimationFrame(() => requestAnimationFrame(() => this.dmg.classList.remove('on')));
  }
  showBoss(b) {
    this.boss = b;
    this.bossbar.classList.toggle('hide', !b);
    if (b) this.bossName.textContent = b.spec.name;
  }
  postcard(lm, extra) {
    this.post.innerHTML = '';
    this.post.append(
      h('div', { class: 'stamp' }, icon('shift')),
      h('div', { class: 'h' }, 'Greetings from New York'),
      h('div', { class: 'n' }, lm.name),
      h('div', { class: 'f' }, lm.fact),
      h('div', { class: 'c' }, extra),
    );
    this.post.classList.add('on');
    this.postT = 4;
  }
  /** Contextual prompt near something you can interact with: { title, sub, k (0..1 progress), icon } or null. */
  prompt(pr) {
    if (!pr) {
      if (!this.cache.promptOff) {
        this.cache.promptOff = true;
        this.promptEl.classList.add('hide');
      }
      return;
    }
    if (this.cache.promptOff !== false) {
      this.cache.promptOff = false;
      this.promptEl.classList.remove('hide');
    }
    this.set('prA', this.promptA, pr.title);
    this.set('prB', this.promptB, pr.sub);
    if (this.cache.prI !== pr.icon) {
      this.cache.prI = pr.icon;
      this.promptI.innerHTML = '';
      this.promptI.append(icon(pr.icon));
    }
    this.promptK.style.width = Math.round(clamp(pr.k || 0, 0, 1) * 100) + '%';
  }

  /** A lesson's card, or none.  `slim`: the one-line kind a shift gets; `skip`: a way past it, for a courier who knows. */
  tutorial(step, slim = false, skip = null) {
    this.lesson = step ? step.id : '';
    this.el.classList.toggle('tut', !!step);
    this.tut.classList.toggle('slim', !!slim);
    if (!step) {
      this.tut.classList.add('hide');
      return;
    }
    this.tut.classList.remove('hide');
    this.tut.innerHTML = '';
    this.tut.append(h('div', { class: 'g' }, icon(step.g)), h('div', { class: 't' }, h('div', { class: 'a' }, step.a), h('div', { class: 'b' }, step.b)));
    if (skip) this.tut.append(h('button', { class: 'skip', 'data-ui': true, onclick: skip }, 'I know this'));
  }

  /** world position -> screen px; returns false when behind the camera */
  project(x, y, z, out) {
    _v.set(x, y, z).project(this.game.camera);
    out.x = (_v.x * 0.5 + 0.5) * view.w;
    out.y = (-_v.y * 0.5 + 0.5) * view.h;
    return _v.z < 1;
  }
  /** Where a point sits on screen ({x, y}, edge false), or where the screen's edge points at it (edge true, a the
   *  angle to turn an arrow by).  Keeps clear of the stacked panels at the top and the readouts at the bottom. */
  screenEdge(x, y, z, out, m = 34) {
    const W = view.w,
      H = view.h,
      front = this.project(x, y, z, out);
    let px = out.x,
      py = out.y;
    if (!front) {
      px = W - px;
      py = H * 2;
    }
    const top = Math.min(H * 0.6, Math.max(m + 150, this._stackBottom() + 30));
    out.edge = px < m || px > W - m || py < top || py > H - m - 70;
    if (out.edge) {
      const cx = W / 2,
        cy = H / 2,
        dx = px - cx,
        dy = py - cy;
      const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-3), (dy < 0 ? H / 2 - top : H / 2 - m - 70) / Math.abs(dy || 1e-3));
      px = cx + dx * k;
      py = cy + dy * k;
      out.a = Math.atan2(dy, dx);
    }
    out.x = px;
    out.y = py;
    return out;
  }
  /** The showdown strip: both racers in seconds to the live stop, on a scale set when the stop went live. */
  _sdRace(sd) {
    const c = this.cache,
      on = sd.count <= 0 && sd.mineT != null;
    this.sdRace.classList.toggle('hide', !on);
    if (!on) return;
    if (c.sdLive !== sd.live || !(c.sdS > 0)) {
      c.sdLive = sd.live;
      c.sdS = Math.max(sd.mineT, sd.theirT, 4) * 1.08;
    }
    c.sdS = Math.max(c.sdS, sd.mineT, sd.theirT);
    const kMe = (100 * (1 - sd.mineT / c.sdS)).toFixed(1),
      kDr = (100 * (1 - sd.theirT / c.sdS)).toFixed(1);
    if (c.sdMe !== kMe) this.sdMe.style.left = (c.sdMe = kMe) + '%';
    if (c.sdDr !== kDr) this.sdDr.style.left = (c.sdDr = kDr) + '%';
    this.set('sdEta', this.sdEta, Math.ceil(sd.theirT) + 's');
    this.sdRace.classList.toggle('behind', sd.mineT > sd.theirT);
  }
  /** The showdown's countdown: a numeral stamped big in the middle of the screen (and the rule under GO). */
  countdown(text, sub = '') {
    this.countA.textContent = text;
    this.countB.textContent = sub;
    const el = this.countEl;
    el.classList.remove('on', 'go');
    void el.offsetWidth;
    el.classList.add('on');
    el.classList.toggle('go', text.length > 1);
  }
  /** A comic inset in the corner: a frame from somewhere else in the city (the door a drone just beat you to). */
  inset(canvas, caption, secs = 2.8) {
    this.insetImg.innerHTML = '';
    this.insetImg.append(canvas);
    this.insetCap.textContent = caption;
    this.insetEl.classList.remove('hide');
    void this.insetEl.offsetWidth;
    this.insetEl.classList.add('on');
    clearTimeout(this._insetT);
    this._insetT = setTimeout(() => {
      this.insetEl.classList.remove('on');
      this._insetT = setTimeout(() => this.insetEl.classList.add('hide'), 300);
    }, secs * 1000);
  }

  update(dt) {
    // an open chain that the hero no longer has (a respawn, a restart) is taken down
    if (this.chainT > 50 && !this.game.player.chain.length) this.chainT = 0.01;
    if (this.chainT > 0 && (this.chainT -= dt) <= 0) this.chainEl.className = '';
    else if (this.chainT > 0 && (this.chainPlaceT -= dt) <= 0) this._placeChain();
    const g = this.game,
      p = g.player,
      run = g.run;
    if (!run) return;
    this.t += dt;
    this.slow -= dt;
    // a first shift starts on a bare page: the city and one thing to do (src/game/run.js bare)
    const bare = run.bare;
    if (this.cache.bare !== bare) {
      this.cache.bare = bare;
      this.el.classList.toggle('bare', bare);
    }
    if (this.locNewT > 0 && (this.locNewT -= dt) <= 0) this.slow = 0;
    // --- vitals: the boost charges and the strikes
    if (this.pips.children.length !== p.stats.dashCharges) {
      this.pips.innerHTML = '';
      for (let i = 0; i < p.stats.dashCharges; i++) this.pips.append(h('div', { class: 'pip' }, h('i')));
    }
    for (let i = 0; i < this.pips.children.length; i++)
      this.pips.children[i].firstChild.style.width = (i < p.dash ? 100 : i === p.dash ? (p.dashTimer / p.stats.dashCooldown) * 100 : 0) + '%';
    // numbers tick up rather than jump.  A dispatch shift's pay is the big number at the top, in place of the tips pill;
    // the open city shows the wallet in the pill, and a showdown what it has paid (its score is on the objective card)
    const shift = !!run.dispatch,
      coinsNow = run.roam ? g.save.data.coins : run.coins;
    if (shift) {
      if (this.payRun !== run) (this.payRun = run), (this.dPay = run.coins); // a new shift starts from its own pay, not the last one's
      this.dPay += (run.coins - this.dPay) * Math.min(1, dt * 9);
      if (Math.abs(run.coins - this.dPay) < 1) this.dPay = run.coins;
      this.set('pay', this.pay, fmtNum(Math.floor(this.dPay + 0.001)));
    } else {
      this.dCoins += (coinsNow - this.dCoins) * Math.min(1, dt * 9);
      if (Math.abs(coinsNow - this.dCoins) < 1) this.dCoins = coinsNow;
      this.set('coins', this.coins, fmtNum(Math.floor(this.dCoins + 0.001)));
    }
    if (this.cache.shift !== shift) {
      this.cache.shift = shift;
      this.score.classList.toggle('hide', !shift);
      this.coinPill.classList.toggle('hide', shift);
    }
    // the HUD stays quiet while you roam: vitals after a knock or while a boost recharges, tips when they change
    this.hurtT -= dt;
    if (coinsNow !== this.lastCoins) {
      if (this.lastCoins >= 0) this.coinT = 3;
      this.lastCoins = coinsNow;
    }
    this.coinT -= dt;
    const busy = !run.roam || run.state === 'call';
    const dashing = p.dash < p.stats.dashCharges;
    this.vitals.classList.toggle('quiet', !(busy || this.hurtT > 0 || dashing));
    // Flow only shows once it is building (a job always shows it)
    this.flowRow.classList.toggle('quiet', !busy && run.tier <= 1 && run.flow < 0.5);
    this.coinPill.classList.toggle('quiet', run.roam && this.coinT <= 0 && g.state === 'play');
    if (this.cache.flowfx !== run.tier) {
      this.cache.flowfx = run.tier;
      this.flowfx.className = 't' + run.tier;
    }
    this.set('mult', this.mult, 'x' + run.tier);
    if (this.cache.tier !== run.tier) {
      this.cache.tier = run.tier;
      this.mult.className = 't' + run.tier;
    }
    this.flow.firstChild.style.width = (run.tier >= 5 ? 100 : ((run.flow % 20) / 20) * 100).toFixed(0) + '%';
    if (this.cache.strikes !== run.strikes + (run.roam ? 'r' : '/' + run.mods.strikes)) {
      this.cache.strikes = run.strikes + (run.roam ? 'r' : '/' + run.mods.strikes);
      this.strikes.style.display = run.roam ? 'none' : '';
      for (let i = 0; i < MAX_STRIKES; i++) this.strikes.children[i].className = i < run.strikes ? 'on' : i < run.mods.strikes ? '' : 'none';
    }

    // --- the dispatch card
    if (run.dispatch) this.dsp.update(dt, run);
    else {
      this.dsp.hide();
      // a showdown's flagship gets the same red tick at the screen edge as a courier drone
      const sd2 = run.showdown && run.state === 'race' && run.showdown.count <= 0 && !run.showdown.done ? run.showdown : null;
      this.dsp.pointAt(sd2 ? sd2.track : null);
    }
    if (!(run.showdown && run.state === 'race')) this.sdRace.classList.add('hide');

    // --- objective
    const call = run.call,
      sd = run.showdown && run.state === 'race' ? run.showdown : null;
    const showObj = (call && (run.state === 'call' || run.state === 'travel')) || !!sd;
    this.objective.classList.toggle('hide', !showObj);
    if (sd) {
      // a showdown: the race's score
      if (this.cache.objI !== 'boss') {
        this.cache.objI = 'boss';
        this.objI.innerHTML = '';
        this.objI.append(icon('boss'));
      }
      this.set('objT', this.objT, run.chapter.boss.name + ' · showdown');
      this.set('objTime', this.objTime, sd.mine + ' – ' + sd.theirs);
      this.objTime.classList.remove('low');
      this.set('objP', this.objP, sd.count > 0 ? 'Get ready' : sd.progress());
      this._sdRace(sd);
    } else if (showObj) {
      if (this.cache.objI !== call.type) {
        this.cache.objI = call.type;
        this.objI.innerHTML = '';
        this.objI.append(icon(call.type));
      }
      if (run.state === 'travel') {
        const s = call.start,
          d = Math.hypot(p.pos.x - s.x, p.pos.z - s.z);
        this.set('objT', this.objT, call.title);
        this.set('objTime', this.objTime, '');
        this.objTime.classList.remove('low');
        this.set('objP', this.objP, 'Head to the marker · ' + Math.round(d) + ' m');
      } else {
        this.set('objT', this.objT, call.title);
        if (call.timed) {
          this.set('objTime', this.objTime, fmtTime(call.timer + 0.99));
          const low = call.timer < 6;
          this.objTime.classList.toggle('low', low);
          if (low && Math.floor(call.timer) !== this.lastBeep) {
            this.lastBeep = Math.floor(call.timer);
            g.audio.play('beep', 0.5);
          }
        } else this.set('objTime', this.objTime, '');
        this.set('objP', this.objP, call.progress());
      }
    }
    if (this.boss) {
      const b = this.boss;
      this.bossHp.firstChild.style.width = clamp(b.hp / b.maxHp, 0, 1) * 100 + '%';
      this.bossbar.classList.toggle('shield', b.vulnerable <= 0);
    }

    // --- waypoint marker
    const wp = run.waypoint ? run.waypoint() : null;
    const o = this._o || (this._o = { x: 0, y: 0 });
    if (wp) {
      const front = this.project(wp.x, wp.y, wp.z, o);
      const m = 34,
        W = view.w,
        H = view.h;
      // keep below the stacked panels (the call card, a notice)
      const top = Math.min(H * 0.6, Math.max(m + 150, this._stackBottom() + 30));
      let x = o.x,
        y = o.y,
        edge = false;
      if (!front) {
        x = W - x;
        y = H * 2;
      }
      // in a dispatch shift the edge arrow is the Assist setting: by default you go by the bearing and the address
      const bearing = run.dispatch && g.save.data.settings.nav !== 'arrow';
      if (x < m || x > W - m || y < top || y > H - m - 70) {
        edge = true;
        const cx = W / 2,
          cy = H / 2,
          dx = x - cx,
          dy = y - cy;
        const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-3), (dy < 0 ? H / 2 - top : H / 2 - m - 70) / Math.abs(dy || 1e-3));
        x = cx + dx * k;
        y = cy + dy * k;
        // the arrow turns toward the target (a compositor transform, like the waypoint's own)
        const a = Math.atan2(dy, dx).toFixed(2);
        if (this.cache.wayR !== a) {
          this.cache.wayR = a;
          this.wayA.style.transform = 'rotate(' + a + 'rad)';
        }
      }
      // Lights out (a showdown rule): no marker at all, the searchlight on the skyline is the way
      this.way.classList.toggle('hide', (edge && bearing) || !!wp.hidden);
      this.way.classList.toggle('edge', edge);
      // a banner is being read: the waypoint steps back rather than printing across it
      this.way.classList.toggle('dim', this.bannerT > 0 && this.banBottom > 0 && y > this.banTop - 24 && y < this.banBottom + 34);
      this.way.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
      if (this.cache.wayC !== wp.color) {
        this.cache.wayC = wp.color;
        this.way.style.setProperty('--wc', wp.color);
      }
      this.set('wayM', this.wayM, Math.round(Math.hypot(wp.x - p.pos.x, wp.y - p.pos.y, wp.z - p.pos.z)) + ' m');
    } else this.way.classList.add('hide');

    this.hintT = (this.hintT || 0) - dt;
    if (this.hintT <= 0 && p.noAnchorT > 0.2 && p.mode === 'air' && p.noAnchorPressed && this.hint.textContent !== 'No anchor in reach')
      this.hint.textContent = 'No anchor in reach';
    this.hint.classList.toggle('on', this.hintT > 0 || (p.noAnchorT > 0.2 && p.mode === 'air' && p.noAnchorPressed));

    // --- move cue
    this._cue(dt, g.state === 'play' && g.cues ? g.cues.cur : null, p);

    // --- minimap turns with the camera every frame (cheap: a compositor transform), the arrow with the hero
    this.mini.style.transform = 'rotate(' + g.cam.yaw.toFixed(3) + 'rad)';
    this.miniArrow.style.transform = 'rotate(' + (g.cam.yaw - p.heading).toFixed(3) + 'rad)';

    // --- thumb stick visual
    const t = g.input.touch;
    if (t && g.state === 'play') {
      this.stick.classList.add('on');
      this.stick.style.left = t.x0 + 'px';
      this.stick.style.top = t.y0 + 'px';
      this.stickKnob.style.transform = `translate(${clamp(t.x - t.x0, -70, 70)}px,${clamp(t.y - t.y0, -70, 70)}px)`;
    } else this.stick.classList.remove('on');

    // --- timers for banner / toast / postcard
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.bannerEl.className = '';
      else if (this.slow <= 0) this._placeBanner();
    }
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) this.toastEl.classList.remove('on');
    } else if (this.toastQ.length && this.bannerT <= 0 && !this.openerEl) {
      const [a, b] = this.toastQ.shift();
      this.toastA.textContent = a;
      this.toastB.textContent = b;
      this.toastEl.classList.add('on');
      this.toastT = 3.4;
    }
    if (this.postT > 0) {
      this.postT -= dt;
      if (this.postT <= 0) this.post.classList.remove('on');
    }

    // --- slow updates: location text, minimap
    if (this.slow <= 0) {
      this.slow = 0.12;
      const st = g.world.streets.describe(p.pos.x, p.pos.z);
      const park = g.world.ground.parkAt(p.pos.x, p.pos.z);
      const named = p.mode === 'ground' && p.onRoof ? g.nearestNamed(p.pos.x, p.pos.z, 45) : null;
      const where = named ? named.n : park ? park.name : st;
      const fresh = this.locNewT > 0 ? this.locNew : '';
      if (this.cache.loc !== where + g.districtName + fresh) {
        this.cache.loc = where + g.districtName + fresh;
        this.loc.innerHTML = '';
        this.loc.append(h('b', {}, fresh || g.districtName || 'MANHATTAN'), where || '');
        this.loc.classList.toggle('new', !!fresh);
      }
      this.speed.innerHTML = Math.round(p.speed * 2.237) + '<small>MPH</small><em>' + Math.round(Math.max(0, p.pos.y - 0.55) * 3.281) + ' FT</em>';
      this._minimap(wp);
    }
  }

  /**
   * The move cue: a sign over the hero with the gesture (and, while you are learning it, its words), and a mark on the
   * place the move is aimed at: the corner a whip goes round (locked, in yellow, once the line is on it) or the ledge
   * a tap would zip to.  Both ride on compositor transforms, eased so they never jitter.
   */
  _cue(dt, c, p) {
    // (one thing at a time: while a first lesson is up, no signs for other moves)
    const sign = !!(c && c.level > 0 && c.items.length) && !BASIC.has(this.lesson) && !(this.game.run?.hush > 0 && !URGENT.has(c.id));
    if (sign) {
      const key = c.key + c.level;
      if (this.cache.cue !== key) {
        this.cache.cue = key;
        this.cueEl.replaceChildren(...c.items.map(([g, words]) => h('span', { class: 'it' }, icon(g), c.level > 1 ? h('b', {}, words) : null)));
        this.cueEl.classList.toggle('g', c.level < 2);
        // its width, read once per new sign (it is hidden by opacity, so it has one), keeps all of it on screen
        this.cueW = this.cueEl.offsetWidth;
        this.cueH = this.cueEl.offsetHeight;
      }
      const o = (this._co ||= { x: 0, y: 0 });
      if (this.project(p.pos.x, p.pos.y + 1.2, p.pos.z, o)) {
        const W = view.w,
          H = view.h,
          half = Math.min(W / 2, (this.cueW || 140) / 2 + 8),
          x = clamp(o.x, half, W - half),
          // clear of whatever is stacked under the top bar (the order card, a lesson): under it, never across it
          // (nor across a headline)
          top = Math.max(H * 0.26, Math.max(this._stackBottom(), this.bannerT > 0 ? this.banBottom : 0) + 12 + (this.cueH || 30)),
          y = clamp(o.y - 34, Math.min(top, H - 150), H - 150),
          fresh = !this.cueOn;
        this.cueX = fresh ? x : this.cueX + (x - this.cueX) * Math.min(1, dt * 16);
        this.cueY = fresh ? y : this.cueY + (y - this.cueY) * Math.min(1, dt * 16);
        this.cueEl.style.transform = `translate(${this.cueX.toFixed(0)}px,${this.cueY.toFixed(0)}px) translate(-50%,-100%)`;
      }
    }
    if (this.cueOn !== sign) {
      this.cueOn = sign;
      this.cueEl.classList.toggle('on', sign);
      if (this.game.letters) this.game.letters.dimTitle = sign;
    }
    // the mark: a whip corner always (unless cues are off), a ledge while zipping is still being learned
    const mk = c && c.at && c.level >= 0 && (c.mark === 'corner' || c.mark === 'drone' || c.level > 0) ? c : null;
    const o = (this._cm ||= { x: 0, y: 0 });
    const shown = !!mk && this.project(mk.at.x, mk.at.y, mk.at.z, o) && o.x > -20 && o.x < view.w + 20 && o.y > -20 && o.y < view.h + 20;
    if (shown) {
      const cls = mk.mark + (mk.side < 0 ? ' left' : '') + (mk.lock ? ' lock' : '');
      if (this.cache.cueM !== cls) {
        this.cache.cueM = cls;
        this.cueMark.className = 'on ' + cls;
        this.cueMark.firstChild.replaceChildren(icon(mk.mark));
      }
      this.cueMark.style.transform = `translate(${o.x.toFixed(0)}px,${o.y.toFixed(0)}px)`;
    } else if (this.cache.cueM !== '') {
      this.cache.cueM = '';
      this.cueMark.className = '';
    }
  }

  /**
   * Scouting: the shortcuts found in the open city (perches, washing lines, climbs) are pinned on a shift's minimap,
   * and with Ari on the line (Shortcut Sense) every crown and crane cab in reach is.
   */
  _scout(c, p, R, run) {
    const found = this.game.save.data.world.found || {};
    c.fillStyle = 'rgba(246,234,208,.85)';
    for (const f of Object.values(found)) {
      if (Math.abs(f[1] - p.pos.x) > R || Math.abs(f[2] - p.pos.z) > R) continue;
      c.beginPath();
      c.moveTo(f[1], f[2] - 8);
      c.lineTo(f[1] + 7, f[2] + 5);
      c.lineTo(f[1] - 7, f[2] + 5);
      c.closePath();
      c.fill();
    }
    const S = this.game.surfaces;
    if (run.mods && run.mods.scout && S) {
      c.fillStyle = 'rgba(127,232,255,.8)';
      for (const t of [...S.tops, ...S.cranes]) {
        if ((t.kind && t.kind !== 'crown' && t.kind !== 'pyramid') || Math.abs(t.x - p.pos.x) > R || Math.abs(t.z - p.pos.z) > R) continue;
        c.beginPath();
        c.arc(t.x, t.z, 5, 0, 7);
        c.fill();
      }
    }
  }

  _minimap(wp) {
    const g = this.game,
      p = g.player,
      c = this.mctx,
      S = 184,
      R = 230,
      k = S / (R * 2);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath();
    c.arc(S / 2, S / 2, S / 2, 0, 7);
    c.clip();
    c.fillStyle = g.world.isLand(p.pos.x, p.pos.z) ? '#1f2a52' : '#1f6f7c';
    c.fillRect(0, 0, S, S);
    // drawn north-up (grid space); the canvas itself is rotated every frame so camera-forward is up
    c.translate(S / 2, S / 2);
    c.scale(k, k);
    c.translate(-p.pos.x, -p.pos.z);
    c.lineCap = 'round';
    const st = g.world.streets,
      cell = 96;
    const seen = this._seen || (this._seen = new Set());
    seen.clear();
    c.strokeStyle = 'rgba(246,234,208,.5)';
    for (let a = Math.floor((p.pos.x - R) / cell); a <= Math.floor((p.pos.x + R) / cell); a++)
      for (let b = Math.floor((p.pos.z - R) / cell); b <= Math.floor((p.pos.z + R) / cell); b++) {
        const list = st.grid.get((a + 1024) * 4096 + (b + 1024));
        if (!list) continue;
        for (const s of list) {
          if (seen.has(s.id)) continue;
          seen.add(s.id);
          c.lineWidth = Math.max(5, s.w * 0.7);
          c.beginPath();
          c.moveTo(s.pts[0], s.pts[1]);
          for (let i = 2; i < s.pts.length; i += 2) c.lineTo(s.pts[i], s.pts[i + 1]);
          c.stroke();
        }
      }
    // landmarks not yet tagged
    const found = g.save.data.landmarks;
    for (const l of LANDMARKS) {
      if (Math.abs(l.x - p.pos.x) > R || Math.abs(l.z - p.pos.z) > R) continue;
      // postcards are squares (the same shape as their marker's topper)
      const r = found[l.id] ? 6 : 10;
      c.fillStyle = found[l.id] ? 'rgba(246,234,208,.35)' : '#f5b83d';
      c.strokeStyle = '#161c36';
      c.lineWidth = 3;
      c.beginPath();
      c.rect(l.x - r, l.z - r, r * 2, r * 2);
      c.fill();
      if (!found[l.id]) c.stroke();
    }
    // open world: jobs, stations, and portfolio pieces close by
    if (g.open && g.open.active)
      for (const it of g.open.near) {
        if (Math.abs(it.x - p.pos.x) > R || Math.abs(it.z - p.pos.z) > R) continue;
        const k = it.kind;
        c.fillStyle = k === 'job' ? '#39c9bd' : k === 'station' ? '#7fdca4' : '#ff3ea5';
        c.strokeStyle = '#161c36';
        c.lineWidth = 3;
        c.beginPath();
        // shapes match the markers in the street: jobs diamonds, stations rings, pieces cards
        if (k === 'job') {
          c.moveTo(it.x, it.z - 15);
          c.lineTo(it.x + 15, it.z);
          c.lineTo(it.x, it.z + 15);
          c.lineTo(it.x - 15, it.z);
          c.closePath();
        } else if (k === 'page') c.rect(it.x - 5, it.z - 7, 10, 14);
        else c.arc(it.x, it.z, 11, 0, 7);
        c.fill();
        c.stroke();
        if (k === 'station') {
          c.fillStyle = '#161c36';
          c.beginPath();
          c.arc(it.x, it.z, 4, 0, 7);
          c.fill();
        }
      }
    const run = g.run,
      D = run && run.dispatch;
    if (run && !run.roam) this._scout(c, p, R, run);
    if (D) {
      // the board: pickups (gold diamonds), drops (teal rings), each drone's line to where it is going
      c.lineWidth = 3;
      for (const o of [...D.board, ...D.bag]) {
        const s = o.state === 'carried' ? o.drop : o.pick,
          dr = o.drone;
        if (dr && dr.e && !dr.e.dead && dr.phase !== 'leave') {
          c.strokeStyle = 'rgba(232,69,44,.55)';
          c.setLineDash([10, 9]);
          c.beginPath();
          c.moveTo(dr.pos.x, dr.pos.z);
          if (dr.phase === 'wait' || dr.phase === 'fly1') c.lineTo(o.pick.x, o.pick.z);
          c.lineTo(o.drop.x, o.drop.z);
          c.stroke();
          c.setLineDash([]);
        }
        const focus = D.focused === o;
        c.fillStyle = o.state === 'carried' ? '#39c9bd' : '#f5b83d';
        c.strokeStyle = '#161c36';
        c.lineWidth = focus ? 5 : 3;
        c.beginPath();
        if (o.state === 'carried') c.arc(s.x, s.z, focus ? 15 : 11, 0, 7);
        else {
          const r = focus ? 15 : 11;
          c.moveTo(s.x, s.z - r);
          c.lineTo(s.x + r, s.z);
          c.lineTo(s.x, s.z + r);
          c.lineTo(s.x - r, s.z);
          c.closePath();
        }
        c.fill();
        c.stroke();
      }
    }
    for (const e of g.entities.enemies) {
      if (e.dead) continue;
      c.fillStyle = e.kind === 'courier' ? '#f6ead0' : '#e8452c';
      c.strokeStyle = '#e8452c';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(e.pos.x, e.pos.z, e.type === 'boss' ? 18 : e.kind === 'courier' ? 7 : 9, 0, 7);
      c.fill();
      if (e.kind === 'courier') c.stroke();
    }
    if (wp) {
      let dx = wp.x - p.pos.x,
        dz = wp.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > R - 16) {
        dx *= (R - 16) / d;
        dz *= (R - 16) / d;
      }
      c.fillStyle = wp.color;
      c.strokeStyle = '#f6ead0';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(p.pos.x + dx, p.pos.z + dz, 13, 0, 7);
      c.fill();
      c.stroke();
    }
    c.restore();
    // a printed compass ring: paper band, ink ticks, N in vermilion (the grid is rotated 29 degrees from true north)
    c.save();
    c.translate(S / 2, S / 2);
    c.lineWidth = 16;
    c.strokeStyle = '#f6ead0';
    c.beginPath();
    c.arc(0, 0, S / 2 - 8, 0, 7);
    c.stroke();
    c.lineWidth = 2;
    c.strokeStyle = '#161c36';
    c.beginPath();
    c.arc(0, 0, S / 2 - 16, 0, 7);
    c.stroke();
    c.rotate(-g.world.gridRot);
    for (let i = 0; i < 24; i++) {
      if (i === 0) continue;
      c.rotate(Math.PI / 12);
      c.lineWidth = i % 6 === 0 ? 3 : 1.6;
      c.beginPath();
      c.moveTo(0, -S / 2 + 3);
      c.lineTo(0, -S / 2 + (i % 6 === 0 ? 12 : 7));
      c.stroke();
    }
    c.rotate(Math.PI / 12);
    c.fillStyle = '#e8452c';
    c.font = '400 17px Letter, Impact, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('N', 0, -S / 2 + 9);
    c.restore();
  }
}
