// In-game overlay.  Plain DOM on top of the canvas so text stays crisp.
import * as THREE from 'three';
import { fmtNum, fmtTime, clamp } from '../core/util.js';
import { view } from '../core/viewport.js';
import { LANDMARKS } from '../game/landmarks.js';
import { icon } from './icons.js';
import { DispatchHud } from './dispatchhud.js';
import { times } from '../game/dispatch.js';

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

/** How much of the foot of the screen (px) markers at the edge keep off: the street name, and a hint while there is one. */
const FOOT = 70,
  FOOT_HINT = 124;
/** "No anchor in reach": how many times it is said as news, how long a fall with nothing to hold it is said for after that (seconds), and
 * how long before it is said again. */
const NONE = { told: 8, long: 1.5, rest: 25 };
const BASIC = new Set(['hold', 'steer', 'release']);
/** Signs whose moment will not wait for a word in the air to clear. */
const URGENT = new Set(['dodge', 'roll', 'whip', 'bounce']);

/** Words that reach the interface in capitals (a call's label, a move's name) are set as a sentence. */
export const plain = (t) => (t === t.toUpperCase() && /[A-Z]{2}/.test(t) ? t[0] + t.slice(1).toLowerCase() : t);
const bullet = (glyph, cls = '') => h('span', { class: 'bul ' + cls }, icon(glyph));

/**
 * What is on screen in play, by how often it is needed and how urgently:
 *   always        the sign (where to, how far, who is ahead), the clock and the pay, the pause button
 *   when it is so a boost coming back, Flow once there is some, a lesson, a hint, one line of
 *                 news at a time, the open city's street name and minimap
 *   if you ask    speed, height, wind, the street and the minimap on a shift (settings.hud 'full')
 */
export class Hud {
  constructor(root, game) {
    this.game = game;
    this.foot = FOOT;
    const el = (this.el = h('div', { id: 'hud', class: 'hide' }));
    el.append(
      (this.flowfx = h('div', { id: 'flowfx' })),
      h(
        'div',
        { class: 'top' },
        (this.stat = h(
          'div',
          { class: 'sign stat' },
          (this.clock = h('span', { class: 'clock' }, '4:00')),
          h('span', { class: 'tips' }, icon('coin'), (this.pay = h('span', {}, '0'))),
          (this.mult = h('span', { id: 'mult' }, (this.multN = h('span', {}, 'Flow')), (this.flow = h('i')))),
          (this.streak = h('span', { class: 'streak hide', role: 'img' }, icon('flame'), (this.streakN = h('span', {}, '0')), (this.streakX = h('small', {})))),
        )),
        h('button', { class: 'ibtn', 'data-ui': true, 'aria-label': 'Pause', onclick: () => game.pause() }, icon('pause')),
      ),
      // the minimap is drawn north-up a few times a second and turned smoothly every frame; the arrow sits on top
      (this.minibox = h(
        'div',
        { class: 'minibox', 'data-ui': true, role: 'button', 'aria-label': 'Open the city map', onpointerup: () => game.openMap() },
        (this.mini = h('canvas', { id: 'mini', width: 184, height: 184 })),
        (this.miniArrow = h('i', { class: 'arrow' })),
      )),
      // one column under the top row: where to go, then the one thing being said
      (this.stack = h(
        'div',
        { id: 'stack' },
        (this.objective = h(
          'div',
          { id: 'objective', class: 'sign hide' },
          h(
            'div',
            { class: 'wayto' },
            h('div', { class: 'dial' }, (this.objN = h('i', { class: 'needle hide' })), (this.objI = h('span', { class: 'bul acc' }))),
            h('div', { class: 'mid' }, (this.objT = h('div', { class: 'a' })), (this.objP = h('div', { class: 'b' }))),
            h('div', { class: 'end' }, (this.objTime = h('div', { class: 'eta time' })), (this.objS = h('div', { class: 'pay' }))),
          ),
          // a showdown's race to the live stop: you and the flagship, by how much of the way is done
          (this.sdRace = h(
            'div',
            { class: 'race hide', 'aria-hidden': 'true' },
            h('i'),
            (this.sdDr = h('b', { class: 'dr' })),
            (this.sdMe = h('b', { class: 'me' })),
          )),
        )),
        (this.tut = h('div', { id: 'tut', class: 'sign hide' })),
        (this.bannerEl = h(
          'div',
          { id: 'banner', class: 'say', role: 'status' },
          (this.banA = h('div', { class: 'a' })),
          (this.banB = h('div', { class: 'b' })),
        )),
        (this.toastEl = h(
          'div',
          { id: 'toast', class: 'say', role: 'status' },
          (this.toastA = h('div', { class: 'a' })),
          (this.toastB = h('div', { class: 'b' })),
        )),
      )),
      (this.pops = h('div', { id: 'pops' })),
      (this.countEl = h('div', { id: 'count', 'aria-live': 'assertive' }, (this.countA = h('b')), (this.countB = h('small')))),
      (this.chainEl = h('div', { id: 'chain', 'aria-live': 'polite' })),
      (this.hint = h('div', { id: 'hint', class: 'sign' }, 'No anchor in reach')),
      // the waypoint: a mark on the spot while it is on screen, an arrow at the edge turned toward it when not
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
        { id: 'prompt', class: 'sign hide' },
        (this.promptI = h('span', { class: 'bul acc' })),
        h(
          'div',
          { class: 'grow' },
          (this.promptA = h('div', { class: 'a' })),
          (this.promptB = h('div', { class: 'b' })),
          h('div', { class: 'bar' }, (this.promptK = h('i'))),
        ),
      )),
      h('div', { id: 'foot' }, (this.pips = h('div', { class: 'pips quiet' })), (this.loc = h('div', { id: 'loc' }))),
      (this.speed = h('div', { id: 'speed' })),
      (this.dmg = h('div', { id: 'dmg' })),
      (this.insetEl = h(
        'div',
        { id: 'inset', class: 'sign hide', 'aria-hidden': 'true' },
        (this.insetImg = h('div', { class: 'img' })),
        (this.insetCap = h('div', { class: 'cap' })),
      )),
    );
    root.append(el);
    this.dsp = new DispatchHud(this); // the sign, at the top of the stack (src/ui/dispatchhud.js)
    this.mctx = this.mini.getContext('2d');
    this.t = 0;
    this.slow = 0;
    this.popN = 0;
    this.lastBeep = 0;
    this.cache = {};
    this.toastQ = [];
    this.toastT = 0;
    this.bannerT = 0;
    this.dPay = 0;
    this.coinT = 0;
    this.lastCoins = -1;
    this.full = false;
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
  /** Toggles a class only when it changes (the DOM is left alone on every other frame). */
  flag(key, el, cls, on) {
    if (this.cache[key] !== !!on) {
      this.cache[key] = !!on;
      el.classList.toggle(cls, !!on);
    }
  }

  /** A headline.  It says its piece in the one place things are said, under the sign: never across the flight. */
  banner(a, b = '', kind = '') {
    this.banA.textContent = plain(a);
    this.banB.textContent = b;
    this.bannerEl.className = 'say sign on ' + kind;
    this.bannerT = 2.6;
    this._stackAt = -9;
    // one thing at a time: news being read steps aside and comes back once the headline has gone
    if (this.toastT > 0) {
      if (this.toastT > 1) this.toastQ.unshift(this.toastNow);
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
  /** Remembers where the headline sits, so the waypoint and the trick chain can keep clear of it. */
  _placeBanner() {
    const b = this.bannerEl.getBoundingClientRect();
    this.banTop = b.top;
    this.banBottom = b.bottom;
  }
  toast(a, b = '', extra = '') {
    this.toastQ.push([plain(a), b, extra]);
    if (this.toastQ.length > 3) this.toastQ.shift();
  }
  /** Whether the hero is nearly at the pin they are going for. */
  _atPin() {
    const o = this.game.run?.dispatch?.focused,
      s = o && (o.state === 'carried' ? o.drop : o.pick),
      p = this.game.player.pos;
    return !!s && Math.hypot(s.x - p.x, s.z - p.z) < 70;
  }
  /**
   * A word about a move or a package.  In a race it is said at the edge of the screen, with the Flow: the middle is for
   * the race (race()).  With `fold`, a repeat of the same word while the last one is still up folds into it ("Perfect ×3"):
   * a run of perfect swings is one beat, not five.  There is only ever one.
   */
  pop(text, color, fold = false) {
    const run = this.game.run;
    if (fold && run?.hush > 0) return; // (a move, with something bigger on the page: src/game/run.js hush)
    text = plain(text);
    const now = performance.now(),
      last = this.lastPop,
      again = fold && last && last.key === text && now - last.at < 900 && last.el.isConnected;
    if (run && (run.dispatch || run.showdown)) {
      if (this.chainT > 90) return; // (an open chain of tricks has that place)
      const n = again ? last.n + 1 : 1,
        el = h('div', { class: 'word' }, n > 1 ? text + ' ×' + n : text);
      if (!fold && color) el.style.color = color;
      this.chainEl.replaceChildren(el);
      this.chainEl.className = 'on';
      this.chainT = 0.9;
      this._placeChain();
      this.lastPop = { key: text, el, n, at: now };
      return;
    }
    if (again) {
      last.n++;
      last.at = now;
      last.el.textContent = text + ' ×' + last.n;
      last.el.classList.remove('again');
      void last.el.offsetWidth;
      last.el.classList.add('again');
      clearTimeout(last.timer);
      last.timer = setTimeout(() => last.el.remove(), 900);
      return;
    }
    const el = h('div', { class: 'pop' }, text);
    this.pops.replaceChildren(el);
    const timer = setTimeout(() => el.remove(), 900);
    this.lastPop = fold ? { key: text, el, n: 1, at: now, timer } : null;
  }
  /**
   * What has just happened in the race, in the middle of the screen and big enough to be read without looking away from
   * it: the lead changing hands, a knock, a dodge, a door.  Teal is theirs (`way` 1), coral the drone's (-1).
   */
  race(text, way = 0, sub = '') {
    const el = h('div', { class: 'pop race' + (way > 0 ? ' up' : way < 0 ? ' down' : '') + (sub ? ' long' : '') }, text, sub ? h('small', {}, sub) : null);
    this.pops.replaceChildren(el);
    this.lastPop = null;
    clearTimeout(this.raceT);
    this.raceT = setTimeout(() => el.remove(), sub ? 1500 : 1100);
  }
  /**
   * The trick chain: the trick being turned, how many are in the chain and the Flow it will bank; that Flow once it is
   * banked, or a line through it on a bail.
   */
  trickChain(names, flow, state) {
    const el = this.chainEl,
      n = names.length;
    if (state === 'bank' && n < 2) return void (this.chainT = 0.4); // (one trick is its name: the bar has what it was worth)
    el.replaceChildren(
      ...names.slice(-1).map((t) => h('div', { class: 'link' }, plain(t))),
      h('div', { class: 'tally' }, state === 'bail' ? 'Bailed' : n < 2 ? '' : (state === 'open' ? n + ' tricks · ' : '') + '+' + flow + ' Flow'),
    );
    el.className = 'on ' + state;
    this.chainT = state === 'open' ? 99 : state === 'bank' ? 1.3 : 1.1;
    this._placeChain();
  }
  /** The chain hangs under whatever the stack is showing, so the two never overlap. */
  _placeChain() {
    const r = this.stack.getBoundingClientRect();
    this.chainEl.style.top = Math.min(Math.max(view.h * 0.3, r.height > 4 ? r.bottom + 12 : 0), view.h * 0.6) + 'px';
    this.chainPlaceT = 0.2;
  }

  /** What was being said is over with (a job begins, a run ends): nothing of it is left to come. */
  hush() {
    this.toastQ.length = 0;
    this.toastT = this.bannerT = 0;
    this.toastEl.classList.remove('on');
    this.bannerEl.className = 'say sign';
    this.openerEl?.remove();
    this.openerEl = null;
  }
  /** A shift opens on its place: the district, and a line on what stands in the way. */
  opener({ kicker, head, sub }) {
    this.openerEl?.remove();
    const el = (this.openerEl = h(
      'div',
      { id: 'opener', role: 'status' },
      h('div', { class: 'k' }, kicker),
      h('div', { class: 'h' }, head),
      ...[].concat(sub).map((s) => h('div', { class: 's' }, s)),
    ));
    this.el.append(el);
    this.openerT = 2.6; // in play time (update): a slow first second must not eat it
  }

  /** A neighbourhood seen for the first time: the count joins its name at the foot of the screen for a while. */
  discovered(text, secs = 4.5) {
    this.locNew = text;
    this.locNewT = secs;
    this.slow = 0;
  }
  /** Whether something is being said already: a headline, news, a line of coaching or a lesson.  The rest waits its turn. */
  get saying() {
    return !!this.lesson || this.dsp.reading || this.bannerT > 0 || this.toastT > 0 || this.toastQ.length > 0 || this.hintT > 0 || !!this.openerEl;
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
  /** A boost asked for with none left: the meter it is waiting on shakes its head. */
  noBoost() {
    this.pips.classList.remove('nope');
    void this.pips.offsetWidth; // start again from the top
    this.pips.classList.add('nope');
  }
  /** A knock: the edges flash. */
  flashDamage() {
    this.dmg.classList.add('on');
    requestAnimationFrame(() => requestAnimationFrame(() => this.dmg.classList.remove('on')));
  }
  /** A landmark collected: its name and the thing to know about it, in turn with the rest of the news. */
  postcard(lm, extra) {
    const roam = this.game.run && this.game.run.roam; // on a shift there is no time to read about it: it waits in the City tab
    this.toast(lm.name, roam ? lm.fact : extra, roam ? extra : '');
  }
  /** Contextual prompt near something you can interact with: { title, sub, k (0..1 progress), icon } or null. */
  prompt(pr) {
    this.flag('promptOff', this.promptEl, 'hide', !pr);
    if (!pr) return;
    this.set('prA', this.promptA, pr.title);
    this.set('prB', this.promptB, pr.sub);
    if (this.cache.prI !== pr.icon) {
      this.cache.prI = pr.icon;
      this.promptI.replaceChildren(icon(pr.icon));
    }
    this.promptK.style.width = Math.round(clamp(pr.k || 0, 0, 1) * 100) + '%';
  }

  /** A lesson, or none.  `slim`: the small kind a shift gets; `skip`: a way past it, for a courier who knows. */
  tutorial(step, slim = false, skip = null) {
    this.lesson = step ? step.id : '';
    this.el.classList.toggle('tut', !!step);
    this.tut.classList.toggle('slim', !!slim);
    this.tut.classList.toggle('hide', !step);
    if (!step) return;
    this.tut.replaceChildren(
      bullet(step.g, 'acc'),
      h(
        'div',
        { class: 't' },
        h('div', { class: 'a' }, step.a),
        h('div', { class: 'b' }, step.b),
        skip ? h('button', { class: 'skip', 'data-ui': true, onclick: skip }, 'I know this') : null,
      ),
    );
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
    out.edge = px < m || px > W - m || py < top || py > H - m - this.foot;
    if (out.edge) {
      const cx = W / 2,
        cy = H / 2,
        dx = px - cx,
        dy = py - cy;
      const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-3), (dy < 0 ? H / 2 - top : H / 2 - m - this.foot) / Math.abs(dy || 1e-3));
      px = cx + dx * k;
      py = cy + dy * k;
      out.a = Math.atan2(dy, dx);
    }
    out.x = px;
    out.y = py;
    return out;
  }
  /** The showdown strip: how much of the way to the live stop each of them has done, as the crow flies. */
  _sdRace(sd) {
    const c = this.cache,
      on = sd.count <= 0 && !sd.done;
    this.sdRace.classList.toggle('hide', !on);
    if (!on) return;
    const kMe = (100 * sd.along('me')).toFixed(1),
      kDr = (100 * sd.along('them')).toFixed(1);
    if (c.sdMe !== kMe) this.sdMe.style.left = (c.sdMe = kMe) + '%';
    if (c.sdDr !== kDr) this.sdDr.style.left = (c.sdDr = kDr) + '%';
  }
  /** The showdown's countdown: a big numeral in the middle of the screen (and the rule under GO). */
  countdown(text, sub = '') {
    this.countA.textContent = text;
    this.countB.textContent = sub;
    const el = this.countEl;
    el.classList.remove('on', 'go');
    void el.offsetWidth;
    el.classList.add('on');
    el.classList.toggle('go', text.length > 1);
  }
  /** A small picture in the corner: a frame from somewhere else in the city (the door a drone just beat you to). */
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
    const shift = !!run.dispatch,
      full = (this.full = g.save.data.settings.hud === 'full'),
      mini = (run.roam || full || !!(run.mods && run.mods.scout)) && !run.bare;
    this.flag('shift', this.el, 'shift', !run.roam);
    this.flag('full', this.el, 'full', full);
    this.flag('mini', this.el, 'mini', mini);
    // a first shift starts on a bare page: the city and one thing to do (src/game/run.js bare)
    this.flag('bare', this.el, 'bare', run.bare);
    if (this.locNewT > 0 && (this.locNewT -= dt) <= 0) this.slow = 0;

    // --- the boost: its charges, while one is coming back
    if (this.pips.children.length !== p.stats.dashCharges)
      this.pips.replaceChildren(...Array.from({ length: p.stats.dashCharges }, () => h('div', { class: 'pip' }, h('i'))));
    for (let i = 0; i < this.pips.children.length; i++)
      this.pips.children[i].firstChild.style.width = (i < p.dash ? 100 : i === p.dash ? (p.dashTimer / p.stats.dashCooldown) * 100 : 0) + '%';
    this.flag('dashing', this.pips, 'quiet', p.dash >= p.stats.dashCharges);

    // --- the clock and what has been earned: a shift's pay so far, or the wallet when it changes in the open city.
    // Numbers tick up rather than jump
    const now = run.roam ? g.save.data.coins : run.coins;
    if (this.payRun !== run) (this.payRun = run), (this.dPay = now), (this.lastCoins = now); // a new shift starts from its own pay, not the last one's
    this.dPay += (now - this.dPay) * Math.min(1, dt * 9);
    if (Math.abs(now - this.dPay) < 1) this.dPay = now;
    this.set('pay', this.pay, fmtNum(Math.floor(this.dPay + 0.001)));
    if (now !== this.lastCoins) {
      this.lastCoins = now;
      this.coinT = 3;
    }
    this.coinT -= dt;
    this.flag('clockOff', this.clock, 'hide', !shift);
    // Flow, once it multiplies anything
    this.flag('multOff', this.mult, 'quiet', run.tier <= 1);
    // Flow: what it adds to every tip on a shift.  Anywhere else it pays nothing (it is speed, and boosts), so no number
    this.set('mult', this.multN, run.dispatch ? '+' + Math.round(100 * run.dispatch._flowK()) + '%' : 'Flow');
    this.flow.style.width = (run.tier >= 5 ? 100 : ((run.flow % 20) / 20) * 100).toFixed(0) + '%';
    this.flag('statOff', this.stat, 'quiet', run.roam && this.coinT <= 0 && run.tier <= 1);
    if (this.cache.flowfx !== run.tier) {
      this.cache.flowfx = run.tier;
      this.flowfx.className = 't' + run.tier;
    }
    // wins in a row, once there are two.  Losing some of them is what a lost race costs, so it is seen to happen
    const row = run.dispatch ? run.dispatch.streak : 0,
      was = this.cache.row;
    if (was !== row) {
      this.cache.row = row;
      this.streakN.textContent = row;
      this.streakX.textContent = row > 1 ? times(row) : '';
      this.streak.setAttribute('aria-label', row + ' in a row, pay ' + times(row));
      const fell = row < was && was > 1;
      this.streakT = fell ? 2.4 : 0;
      this.streak.classList.toggle('fell', fell);
    }
    if (this.streakT > 0 && (this.streakT -= dt) <= 0) this.streak.classList.remove('fell');
    this.flag('noStreak', this.streak, 'hide', row < 2 && !(this.streakT > 0));

    // --- the sign
    if (run.dispatch) this.dsp.update(dt, run);
    else {
      this.dsp.hide();
      // a showdown's flagship gets the same mark at the screen edge as a courier drone
      const sd2 = run.showdown && run.state === 'race' && run.showdown.count <= 0 && !run.showdown.done ? run.showdown : null;
      this.dsp.pointAt(sd2 ? sd2.track : null, false, true);
    }
    if (!(run.showdown && run.state === 'race')) this.sdRace.classList.add('hide');

    // --- a job in the open city, or a showdown's score
    const call = run.call,
      sd = run.showdown && run.state === 'race' ? run.showdown : null;
    const showObj = (call && (run.state === 'call' || run.state === 'travel')) || !!sd;
    this.flag('objOff', this.objective, 'hide', !showObj);
    if (showObj) {
      const glyph = sd ? 'flag' : call.type;
      if (this.cache.objI !== glyph) {
        this.cache.objI = glyph;
        this.objI.replaceChildren(icon(glyph));
        this.objI.className = 'bul ' + (sd ? 'go' : 'acc');
        if (!sd)
          this.objN.classList.add('hide'),
            (this.cache.objN = undefined),
            this.objTime.classList.remove('ahead', 'behind'),
            (this.objS.textContent = ''),
            this.objT.classList.remove('long'),
            (this.cache.objLong = undefined);
      }
      let time = '',
        low = false;
      if (sd) {
        // a showdown is flown by the same sign as an order: where the stop is, which way and how far, and who is winning
        const st = sd.count > 0 ? null : sd.stops[sd.live];
        this.set('objT', this.objT, st ? st.addr || 'The next stop' : run.chapter.boss.name);
        this.flag('objLong', this.objT, 'long', !!st && (st.addr || '').length > 20);
        this.set('objS', this.objS, 'You ' + sd.mine + ' – ' + sd.theirs);
        if (st) {
          const dx = st.x - p.pos.x,
            dz = st.z - p.pos.z,
            m = Math.round(sd.margin);
          this.set('objP', this.objP, 'Stop ' + (sd.live + 1) + ' of ' + sd.K + ' · ' + Math.round(Math.hypot(dx, dz) / 10) * 10 + ' m');
          this.objN.style.transform = 'rotate(' + (Math.atan2(dx, -dz) + g.cam.yaw).toFixed(2) + 'rad)';
          time = m ? (m > 0 ? '+' : '−') + Math.abs(m) + ' s' : 'Level';
          this.flag('objUp', this.objTime, 'ahead', m > 0);
          this.flag('objDown', this.objTime, 'behind', m < 0);
        } else this.set('objP', this.objP, 'Get ready');
        this.flag('objN', this.objN, 'hide', !st || !!sd.rule.dark); // (Storm front: no pointer, there is a searchlight to follow)
        this._sdRace(sd);
      } else {
        this.set('objT', this.objT, call.title);
        if (run.state === 'travel') {
          const s = call.start;
          this.set('objP', this.objP, 'Head to the marker · ' + Math.round(Math.hypot(p.pos.x - s.x, p.pos.z - s.z)) + ' m');
        } else {
          this.set('objP', this.objP, call.progress());
          if (call.timed) {
            time = fmtTime(call.timer + 0.99);
            low = call.timer < 6;
            if (low && Math.floor(call.timer) !== this.lastBeep) {
              this.lastBeep = Math.floor(call.timer);
              g.audio.play('beep', 0.5);
            }
          }
        }
      }
      this.set('objTime', this.objTime, time);
      this.flag('objLow', this.objTime, 'low', low);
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
      // in a dispatch shift the edge arrow is the Assist setting: by default you go by the bearing and the address, and it
      // comes up for a courier's first shifts and for one who has lost sight of the door (up a wall, or turned about)
      this.lostT = front && x > m && x < W - m ? 0 : (this.lostT || 0) + dt;
      const bearing = run.dispatch && g.save.data.settings.nav !== 'arrow' && !(run.dispatch.rookie < 3 || this.lostT > 1.5 || p.mode === 'wall');
      if (x < m || x > W - m || y < top || y > H - m - this.foot) {
        edge = true;
        const cx = W / 2,
          cy = H / 2,
          dx = x - cx,
          dy = y - cy;
        const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-3), (dy < 0 ? H / 2 - top : H / 2 - m - this.foot) / Math.abs(dy || 1e-3));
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
      this.wayAt = edge && !bearing && !wp.hidden ? [x, y] : null; // where the arrow is at the edge of the screen: a drone's mark keeps off it
      // a banner is being read: the waypoint steps back rather than crossing it
      this.way.classList.toggle('dim', this.bannerT > 0 && this.banBottom > 0 && y > this.banTop - 24 && y < this.banBottom + 34);
      this.way.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
      if (this.cache.wayC !== wp.color) {
        this.cache.wayC = wp.color;
        this.way.style.setProperty('--wc', wp.color);
      }
      this.set('wayM', this.wayM, Math.round(Math.hypot(wp.x - p.pos.x, wp.y - p.pos.y, wp.z - p.pos.z)) + ' m');
    } else {
      this.wayAt = null;
      this.way.classList.add('hide');
    }

    this.hintT = (this.hintT || 0) - dt;
    const none = p.noAnchorT > -0.05 && p.mode === 'air' && p.noAnchorPressed && !this._atPin(), // (dropping in on a pin, there is no line wanted)
      known = (g.save.data.cues ||= {});
    // said each time while it is news, and after that only to somebody who has been falling for a while with nothing to hold:
    // the sound of a line that finds nothing says it well enough
    if (none && !this.noneT) known.none = (known.none || 0) + 1;
    this.noneT = none ? (this.noneT || 0) + dt : 0;
    this.noneOff = (this.noneOff || 0) - dt;
    const long = this.noneT > NONE.long && (this.noneLong || this.noneOff <= 0);
    if (this.noneLong && !long) this.noneOff = NONE.rest;
    this.noneLong = long;
    const alone = none && (known.none <= NONE.told || long || g.save.data.settings.cues === 'always');
    if (this.hintT <= 0 && alone && this.hint.textContent !== 'No anchor in reach') this.hint.textContent = 'No anchor in reach';
    const hinted = this.hintT > 0 || alone;
    this.flag('hintOn', this.hint, 'on', hinted);
    this.foot = hinted ? FOOT_HINT : FOOT;

    // --- move cue
    this._cue(dt, g.state === 'play' && g.cues ? g.cues.cur : null, p);

    // --- minimap turns with the camera every frame (cheap: a compositor transform), the arrow with the hero
    if (mini) {
      this.mini.style.transform = 'rotate(' + g.cam.yaw.toFixed(3) + 'rad)';
      this.miniArrow.style.transform = 'rotate(' + (g.cam.yaw - p.heading).toFixed(3) + 'rad)';
    }

    // --- thumb stick visual
    const t = g.input.touch;
    if (t && g.state === 'play') {
      this.stick.classList.add('on');
      this.stick.style.left = t.x0 + 'px';
      this.stick.style.top = t.y0 + 'px';
      this.stickKnob.style.transform = `translate(${clamp(t.x - t.x0, -70, 70)}px,${clamp(t.y - t.y0, -70, 70)}px)`;
    } else this.stick.classList.remove('on');

    // --- the one place things are said: a headline first, then the news in turn
    if (this.openerEl) {
      this.openerT -= dt;
      if (this.openerT < 0.4) this.openerEl.classList.add('out');
      if (this.openerT <= 0) {
        this.openerEl.remove();
        this.openerEl = null;
      }
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.bannerEl.className = 'say sign';
      else if (this.slow <= 0) this._placeBanner();
    }
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) this.toastEl.classList.remove('on');
    } else if (this.toastQ.length && this.bannerT <= 0 && !this.openerEl && !(this.hintT > 0) && !this.dsp.reading) {
      const [a, b, c] = (this.toastNow = this.toastQ.shift());
      this.toastA.textContent = a;
      this.toastB.replaceChildren(b || '', c ? h('div', { class: 'c' }, c) : '');
      this.toastEl.classList.add('on');
      this._stackAt = -9; // what keeps clear of the column measures it again at once
      this.toastT = 2.4 + Math.min(2.4, (b || '').length * 0.03); // long enough to read what it says
    }

    // a small lesson steps aside for the length of anything else that is said, and comes back
    this.flag('tutAside', this.tut, 'aside', this.toastT > 0 || this.bannerT > 0 || this.hintT > 0);

    // --- slow updates: the street, the speed, the minimap
    if (this.slow <= 0) {
      this.slow = 0.12;
      if (run.roam || full) {
        const st = g.world.streets.describe(p.pos.x, p.pos.z);
        const park = g.world.ground.parkAt(p.pos.x, p.pos.z);
        const named = p.mode === 'ground' && p.onRoof ? g.nearestNamed(p.pos.x, p.pos.z, 45) : null;
        const where = named ? named.n : park ? park.name : st;
        const fresh = this.locNewT > 0 ? this.locNew : '';
        if (this.cache.loc !== where + g.districtName + fresh) {
          this.cache.loc = where + g.districtName + fresh;
          this.loc.replaceChildren(h('b', {}, fresh || g.districtName || 'Manhattan'), where || '');
          this.loc.classList.toggle('new', !!fresh);
        }
      }
      if (full) {
        const mph = Math.round(p.speed * 2.237),
          ft = Math.round(Math.max(0, p.pos.y - 0.55) * 3.281);
        if (this.cache.speed !== mph + '/' + ft) {
          this.cache.speed = mph + '/' + ft;
          this.speed.innerHTML = mph + '<small>mph</small><em>' + ft + ' ft</em>';
        }
      }
      if (mini) this._minimap(wp);
    }
  }

  /**
   * The move cue: a sign over the hero with the gesture (and, while you are learning it, its words), and a mark on the
   * place the move is aimed at: the corner a whip goes round (locked, in yellow, once the line is on it) or the ledge
   * a tap would zip to.  Both ride on compositor transforms, eased so they never jitter.
   */
  _cue(dt, c, p) {
    // (one thing at a time: while a first lesson is up, no signs for other moves)
    const o0 = (this._co ||= { x: 0, y: 0 }),
      seen = this.project(p.pos.x, p.pos.y + 1.2, p.pos.z, o0); // (never with the hero out of frame)
    const b = this.betAt,
      over = !!b && Math.abs(b.x - o0.x) < 105 && Math.abs(b.y - 34 - (o0.y - 48)) < 52; // (an order on the way has its pay standing there)
    const sign =
      seen &&
      (!over || c?.id === 'dodge') &&
      !!(c && c.level > 0 && c.items.length) &&
      !BASIC.has(this.lesson) &&
      !((this.game.run?.hush > 0 || this.game.run?.sayT > 0.3) && !URGENT.has(c.id)); // (nor over the race's own news)
    if (sign) {
      const key = c.key + c.level;
      if (this.cache.cue !== key) {
        this.cache.cue = key;
        this.cueEl.replaceChildren(...c.items.map(([g, words]) => h('span', { class: 'it' }, icon(g), c.level > 1 ? h('b', {}, plain(words)) : null)));
        this.cueEl.classList.toggle('g', c.level < 2);
        this.cueEl.classList.toggle('hot', c.id === 'dodge'); // (a second to read it in, and it is about to cost them something)
        // its width, read once per new sign (it is hidden by opacity, so it has one), keeps all of it on screen
        this.cueW = this.cueEl.offsetWidth;
        this.cueH = this.cueEl.offsetHeight;
      }
      const o = o0;
      {
        const W = view.w,
          H = view.h,
          half = Math.min(W / 2, (this.cueW || 140) / 2 + 8),
          x = clamp(o.x, half, W - half),
          // clear of whatever is stacked under the top bar (the order card, a lesson): under it, never across it
          // (nor across a headline)
          top = Math.max(H * 0.26, Math.max(this._stackBottom(), this.bannerT > 0 ? this.banBottom : 0) + 12 + (this.cueH || 30)),
          // (with a drone picked out it goes under the courier: over them it would stand on the drone, and hide the ring closing
          // on it, which is the one thing there is to watch.  And the same hauled up to a ledge, where that is the ledge)
          under = (c.mark === 'drone' && !!c.at) || c.id === 'launch',
          y = clamp(under ? o.y + 62 + (this.cueH || 30) : o.y - 34, Math.min(top, H - 150), H - 150),
          fresh = !this.cueOn || this.cueLow !== under;
        this.cueLow = under;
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
    // the mark: wherever the move goes, always (unless cues are off), and quieter for a ledge once zipping is known
    const mk = c && c.at && c.level >= 0 && (c.mark || c.level > 0) ? c : null;
    const o = (this._cm ||= { x: 0, y: 0 });
    const shown = !!mk && this.project(mk.at.x, mk.at.y, mk.at.z, o) && o.x > -20 && o.x < view.w + 20 && o.y > this._stackBottom() + 8 && o.y < view.h + 20;
    if (shown) {
      const cls =
        mk.mark + (mk.side < 0 ? ' left' : '') + ((mk.full ?? mk.lock) ? ' lock' : '') + (mk.quiet ? ' quiet' : '') + (mk.near !== undefined ? ' aim' : '');
      // (on a drone to be hit, the seconds it would cost it: a number to watch, and to decide by)
      const says = mk.worth ? '+' + mk.worth : '';
      if (this.cache.cueM !== cls + says) {
        this.cache.cueM = cls + says;
        this.cueMark.className = 'on ' + cls + (says ? ' says' : '');
        this.cueMark.firstChild.replaceChildren(says || icon(mk.mark));
      }
      this.cueMark.style.transform = `translate(${o.x.toFixed(0)}px,${o.y.toFixed(0)}px)`;
      if (mk.near !== undefined) this.cueMark.style.setProperty('--aim', (2.1 - 1.1 * mk.near).toFixed(2)); // (a ring that closes on a drone as it is closed on)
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
    c.fillStyle = 'rgba(255,255,255,.8)';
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
    c.fillStyle = g.world.isLand(p.pos.x, p.pos.z) ? '#1b212c' : '#0d141d';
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
    c.strokeStyle = '#4b566a';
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
      c.fillStyle = found[l.id] ? 'rgba(255,255,255,.3)' : '#ffffff';
      c.strokeStyle = '#0f1218';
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
        c.fillStyle = k === 'job' ? '#45d0c1' : k === 'station' ? '#8fa9d8' : '#ff8ad0';
        c.strokeStyle = '#0f1218';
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
          c.fillStyle = '#0f1218';
          c.beginPath();
          c.arc(it.x, it.z, 4, 0, 7);
          c.fill();
        }
      }
    const run = g.run,
      D = run && run.dispatch;
    if (run && !run.roam) this._scout(c, p, R, run);
    if (D) {
      // the board: pickups (gold diamonds), drops (teal rings), and the way each racing drone will fly
      c.lineWidth = 3;
      for (const o of [...D.board, ...D.bag]) {
        const s = o.state === 'carried' ? o.drop : o.pick,
          dr = o.drone;
        if (dr && dr.e && !dr.e.dead && dr.racing) {
          c.strokeStyle = 'rgba(255,112,92,.6)';
          c.setLineDash([10, 9]);
          c.beginPath();
          c.moveTo(dr.pos.x, dr.pos.z);
          for (let i = dr.i; i < dr.path.pts.length; i++) c.lineTo(dr.path.pts[i].x, dr.path.pts[i].z);
          c.stroke();
          c.setLineDash([]);
        }
        const focus = D.focused === o;
        c.fillStyle = o.state === 'carried' ? '#45d0c1' : '#ffc72c';
        c.strokeStyle = '#0f1218';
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
      c.fillStyle = e.kind === 'courier' ? '#ffffff' : '#ff705c';
      c.strokeStyle = '#ff705c';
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
      c.strokeStyle = '#ffffff';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(p.pos.x + dx, p.pos.z + dz, 13, 0, 7);
      c.fill();
      c.stroke();
    }
    c.restore();
  }
}
