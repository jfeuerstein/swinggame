// In-game overlay.  Plain DOM on top of the canvas so text stays crisp.
import * as THREE from 'three';
import { fmtNum, fmtTime, clamp } from '../core/util.js';
import { MAX_STRIKES } from '../game/run.js';
import { LANDMARKS } from '../game/landmarks.js';
import { icon } from './icons.js';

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

export class Hud {
  constructor(root, game) {
    this.game = game;
    const el = (this.el = h('div', { id: 'hud', class: 'hide' }));
    el.append(
      h('div', { id: 'speedfx' }),
      (this.flowfx = h('div', { id: 'flowfx' })),
      h('div', { class: 'top' },
        (this.vitals = h('div', { class: 'vitals' },
          (this.hp = h('div', { class: 'bar', id: 'hp' }, h('i'))),
          h('div', { class: 'pips' }, (this.pips = h('div', { class: 'pips', style: 'margin:0' })), (this.strikes = h('span', { class: 'strikes' }, h('i'), h('i'), h('i')))))),
        h('div', { class: 'scorebox' },
          (this.score = h('div', { id: 'score' }, '0')),
          h('div', { class: 'flow' }, (this.mult = h('span', { id: 'mult' }, 'x1')), (this.flow = h('div', { class: 'bar', id: 'flow' }, h('i'))))),
        h('div', { class: 'right' },
          h('div', { class: 'row', style: 'gap:7px' }, (this.coinPill = h('div', { class: 'pill' }, icon('coin'), (this.coins = h('span', {}, '0')))), h('button', { class: 'ibtn', 'data-ui': true, 'aria-label': 'Pause', onclick: () => game.pause() }, icon('pause'))),
          // the minimap is drawn north-up a few times a second and turned smoothly every frame; the arrow sits on top
          (this.minibox = h('div', { class: 'minibox', 'data-ui': true, role: 'button', 'aria-label': 'Open the city map', onpointerup: () => game.openMap() },
            (this.mini = h('canvas', { id: 'mini', width: 184, height: 184 })),
            (this.miniArrow = h('i', { class: 'arrow' })))))),
      // one column under the top bar: whatever is showing stacks, nothing overlaps
      (this.stack = h('div', { id: 'stack' },
        (this.objective = h('div', { id: 'objective', class: 'hide' }, (this.objTitle = h('div', { class: 't' }, (this.objI = h('span')), (this.objT = h('span')))), (this.objTime = h('div', { class: 'time' })), (this.objP = h('div', { class: 'p' })))),
        (this.bossbar = h('div', { id: 'bossbar', class: 'hide' }, (this.bossName = h('div', { class: 'n' })), (this.bossHp = h('div', { class: 'bar' }, h('i'))))),
        (this.tut = h('div', { id: 'tut', class: 'hide' })),
        (this.chips = h('div', { id: 'chips' })),
        (this.toastEl = h('div', { id: 'toast' }, (this.toastA = h('div', { class: 'a' })), (this.toastB = h('div', { class: 'b' })))),
        (this.post = h('div', { id: 'post' })))),
      (this.bannerEl = h('div', { id: 'banner' }, (this.banA = h('div', { class: 'a' })), (this.banB = h('div', { class: 'b' })))),
      (this.pops = h('div', { id: 'pops' })),
      (this.hint = h('div', { id: 'hint' }, 'No anchor in reach')),
      (this.way = h('div', { id: 'way', class: 'hide' }, (this.wayD = h('div', { class: 'd' })), (this.wayM = h('div', { class: 'm' })))),
      (this.ret = h('div', { id: 'ret', class: 'hide' }, h('i'), h('b', {}, 'TAP'))),
      (this.perchEl = h('div', { id: 'perch', class: 'hide' }, h('i'))),
      (this.stick = h('div', { id: 'stick' }, (this.stickKnob = h('i')))),
      (this.promptEl = h('div', { id: 'prompt', class: 'hide' }, (this.promptI = h('span', { class: 'pi' })), h('div', { class: 'grow' }, (this.promptA = h('div', { class: 'a' })), (this.promptB = h('div', { class: 'b' })), h('div', { class: 'bar' }, (this.promptK = h('i')))))),
      (this.alt = h('div', { id: 'alt' })),
      (this.loc = h('div', { id: 'loc' }, (this.locA = h('b')), (this.locB = h('span')), (this.locBar = h('i', { class: 'bar', style: 'display:none' }, h('i'))))),
      (this.speed = h('div', { id: 'speed' })),
      (this.dmg = h('div', { id: 'dmg' })),
    );
    root.append(el);
    this.speedfx = el.firstChild;
    this.mctx = this.mini.getContext('2d');
    this.t = 0; this.slow = 0; this.popN = 0; this.lastBeep = 0;
    this.boss = null; this.cache = {};
    this.toastQ = []; this.toastT = 0; this.bannerT = 0; this.postT = 0;
    this.dScore = 0; this.dCoins = 0; this.hurtT = 0; this.lastHp = 0; this.coinT = 0; this.lastCoins = -1;
  }

  show(on) { this.el.classList.toggle('hide', !on); }
  set(key, el, value) { if (this.cache[key] !== value) { this.cache[key] = value; el.textContent = value; } }

  banner(a, b = '', kind = '') {
    this.banA.textContent = a; this.banB.textContent = b; this.bannerEl.className = 'on ' + kind; this.bannerT = 2.4;
    this._placeBanner();
  }
  /** Banners sit a little above the middle, or just under the stacked panels when those reach further down. */
  _placeBanner() {
    const r = this.stack.getBoundingClientRect(), y = Math.max(innerHeight * 0.37, (this.stack.childElementCount ? r.bottom : 0) + 16);
    this.bannerEl.style.top = Math.min(y, innerHeight * 0.58) + 'px';
    // remember where it sits, so score pops and the waypoint can keep clear of it
    const b = this.bannerEl.getBoundingClientRect(); this.banTop = b.top; this.banBottom = b.bottom;
  }
  /** A full message card.  Kept for the few things that have to be said in words (a save that failed, the end of training). */
  toast(a, b = '') { this.toastQ.push([a, b]); if (this.toastQ.length > 3) this.toastQ.shift(); }
  /**
   * A chip: one glyph and a few characters, gone in two and a half seconds.  Whatever the game used to announce in a
   * sentence ("Lost parcel recovered, 5 of 267") it now shows as one of these (a box and 5/267).
   */
  chip(text, glyph = 'star', color = '') {
    const el = h('div', { class: 'chip' }, h('span', { class: 'ci', style: color ? 'color:' + color : null }, icon(glyph)), String(text));
    this.chips.append(el);
    setTimeout(() => el.remove(), 2700);
    while (this.chips.children.length > 3) this.chips.firstChild.remove();
    this.lastChip = String(text);
  }
  tally(glyph, have, total, name = '') { this.chip((name ? name + ' · ' : '') + have + '/' + total, glyph); }
  /**
   * The location plate carries the neighbourhood's progress: a bar that fills as things in it are found, and a
   * different ink once it is complete.  `pr` is { have, total, stamped }, or null where there is nothing to count.
   */
  place(pr) {
    const on = !!(pr && pr.total);
    this.locBar.style.display = on ? '' : 'none';
    if (on) this.locBar.firstChild.style.width = Math.round((pr.have / pr.total) * 100) + '%';
    this.loc.classList.toggle('done', !!(pr && pr.stamped));
  }
  /** The plate jumps up large for a moment: 'new' for a neighbourhood just discovered, 'stamp' for one just completed. */
  plateFlash(kind = 'new') {
    this.loc.classList.remove('new', 'stamp'); void this.loc.offsetWidth; this.loc.classList.add(kind);
    clearTimeout(this._plateT); this._plateT = setTimeout(() => this.loc.classList.remove('new', 'stamp'), 2100);
  }
  /** The tips counter shakes its head: not enough for that. */
  shakeCoins() { this.coinT = 2; this.coinPill.classList.remove('shake'); void this.coinPill.offsetWidth; this.coinPill.classList.add('shake'); }
  /** A ring pulses around the minimap, to say "this can be opened" without saying it. */
  pingMap() { this.minibox.classList.remove('ping'); void this.minibox.offsetWidth; this.minibox.classList.add('ping'); setTimeout(() => this.minibox.classList.remove('ping'), 4200); }
  pop(text, color) {
    // while a banner is up, pops rise from just under it instead of printing over it
    this.pops.style.top = this.bannerT > 0 && this.banBottom ? Math.max(innerHeight * 0.44, this.banBottom + 14) + 'px' : '';
    const el = h('div', { class: 'pop', style: `color:${color};top:${(this.popN++ % 4) * 22}px` }, text);
    this.pops.append(el);
    setTimeout(() => el.remove(), 1100);
    while (this.pops.children.length > 6) this.pops.firstChild.remove();
  }
  /** A short line of guidance in the middle of the screen (used for 'no anchor' and 'line blocked'). */
  hintOnce(text, secs = 1.5) { this.hint.textContent = text; this.hintT = secs; }
  pulseFlow() { this.mult.classList.add('pulse'); setTimeout(() => this.mult.classList.remove('pulse'), 180); }
  flashDamage() { this.dmg.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => this.dmg.classList.remove('on'))); }
  showBoss(b) { this.boss = b; this.bossbar.classList.toggle('hide', !b); if (b) this.bossName.textContent = b.spec.name; }
  postcard(lm, extra) {
    this.post.innerHTML = '';
    this.post.append(h('div', { class: 'stamp' }, icon('shift')), h('div', { class: 'h' }, 'Greetings from New York'), h('div', { class: 'n' }, lm.name), h('div', { class: 'f' }, lm.fact), h('div', { class: 'c' }, extra));
    this.post.classList.add('on'); this.postT = 4;
  }
  /** Contextual prompt near something you can interact with: { title, sub, k (0..1 progress), icon } or null. */
  prompt(pr) {
    if (!pr) { if (!this.cache.promptOff) { this.cache.promptOff = true; this.promptEl.classList.add('hide'); } return; }
    if (this.cache.promptOff !== false) { this.cache.promptOff = false; this.promptEl.classList.remove('hide'); }
    this.set('prA', this.promptA, pr.title); this.set('prB', this.promptB, pr.sub || '');
    if (this.cache.prBon !== !!pr.sub) { this.cache.prBon = !!pr.sub; this.promptB.style.display = pr.sub ? '' : 'none'; }
    if (this.cache.prI !== pr.icon) { this.cache.prI = pr.icon; this.promptI.innerHTML = ''; this.promptI.append(icon(pr.icon)); }
    this.promptK.style.width = Math.round(clamp(pr.k || 0, 0, 1) * 100) + '%';
  }

  tutorial(step) {
    this.el.classList.toggle('tut', !!step);
    if (!step) { this.tut.classList.add('hide'); return; }
    this.tut.classList.remove('hide'); this.tut.innerHTML = '';
    this.tut.append(h('div', { class: 'g' }, icon(step.g)), h('div', { class: 'a' }, step.a), h('div', { class: 'b' }, step.b));
  }

  /** world position -> screen px; returns false when behind the camera */
  project(x, y, z, out) {
    _v.set(x, y, z).project(this.game.camera);
    out.x = (_v.x * 0.5 + 0.5) * innerWidth; out.y = (-_v.y * 0.5 + 0.5) * innerHeight;
    return _v.z < 1;
  }

  update(dt) {
    const g = this.game, p = g.player, run = g.run;
    if (!run) return;
    this.t += dt; this.slow -= dt;
    // --- vitals
    const hpPct = clamp(p.hp / p.stats.maxHp, 0, 1);
    this.hp.firstChild.style.width = (hpPct * 100).toFixed(1) + '%';
    this.hp.classList.toggle('low', hpPct < 0.3);
    if (this.pips.children.length !== p.stats.dashCharges) { this.pips.innerHTML = ''; for (let i = 0; i < p.stats.dashCharges; i++) this.pips.append(h('div', { class: 'pip' }, h('i'))); }
    for (let i = 0; i < this.pips.children.length; i++) this.pips.children[i].firstChild.style.width = (i < p.dash ? 100 : i === p.dash ? (p.dashTimer / p.stats.dashCooldown) * 100 : 0) + '%';
    // numbers tick up rather than jump
    const coinsNow = run.roam ? g.save.data.coins : run.coins;
    this.dScore += (run.score - this.dScore) * Math.min(1, dt * 9); if (Math.abs(run.score - this.dScore) < 1) this.dScore = run.score;
    this.dCoins += (coinsNow - this.dCoins) * Math.min(1, dt * 9); if (Math.abs(coinsNow - this.dCoins) < 1) this.dCoins = coinsNow;
    this.set('score', this.score, fmtNum(Math.round(this.dScore)));
    this.set('coins', this.coins, fmtNum(Math.floor(this.dCoins + 0.001)));
    // the HUD stays quiet while you roam: vitals when hurt or dashing, score during jobs, tips when they change
    if (p.hp < this.lastHp - 0.01) this.hurtT = 3.5;
    this.lastHp = p.hp; this.hurtT -= dt;
    if (coinsNow !== this.lastCoins) { if (this.lastCoins >= 0) this.coinT = 3; this.lastCoins = coinsNow; }
    this.coinT -= dt;
    const busy = !run.roam || run.state === 'call';
    const dashing = p.dash < p.stats.dashCharges;
    this.vitals.classList.toggle('quiet', !(busy || this.hurtT > 0 || hpPct < 0.995 || dashing));
    this.score.classList.toggle('quiet', !busy);
    this.coinPill.classList.toggle('quiet', run.roam && this.coinT <= 0 && g.state === 'play');
    if (this.cache.flowfx !== run.tier) { this.cache.flowfx = run.tier; this.flowfx.className = 't' + run.tier; }
    this.set('mult', this.mult, 'x' + run.tier);
    if (this.cache.tier !== run.tier) { this.cache.tier = run.tier; this.mult.className = 't' + run.tier; }
    this.flow.firstChild.style.width = (run.tier >= 5 ? 100 : ((run.flow % 20) / 20) * 100).toFixed(0) + '%';
    if (this.cache.strikes !== run.strikes + (run.roam ? 'r' : '')) {
      this.cache.strikes = run.strikes + (run.roam ? 'r' : '');
      this.strikes.style.display = run.roam ? 'none' : '';
      for (let i = 0; i < MAX_STRIKES; i++) this.strikes.children[i].className = i < run.strikes ? 'on' : '';
    }

    // --- objective
    const call = run.call;
    const showObj = call && (run.state === 'call' || run.state === 'travel');
    this.objective.classList.toggle('hide', !showObj);
    if (showObj) {
      if (this.cache.objI !== call.type) { this.cache.objI = call.type; this.objI.innerHTML = ''; this.objI.append(icon(call.type)); }
      if (run.state === 'travel') {
        const s = call.start, d = Math.hypot(p.pos.x - s.x, p.pos.z - s.z);
        this.set('objT', this.objT, call.title);
        this.set('objTime', this.objTime, ''); this.objTime.classList.remove('low');
        this.set('objP', this.objP, 'Head to the marker · ' + Math.round(d) + ' m');
      } else {
        this.set('objT', this.objT, call.title);
        if (call.timed) {
          this.set('objTime', this.objTime, fmtTime(call.timer + 0.99));
          const low = call.timer < 6;
          this.objTime.classList.toggle('low', low);
          if (low && Math.floor(call.timer) !== this.lastBeep) { this.lastBeep = Math.floor(call.timer); g.audio.play('beep', 0.5); }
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
      const m = 34, W = innerWidth, H = innerHeight;
      let x = o.x, y = o.y, edge = false;
      if (!front) { x = W - x; y = H * 2; }
      if (x < m || x > W - m || y < m + 150 || y > H - m - 70) {
        edge = true;
        const cx = W / 2, cy = H / 2, dx = x - cx, dy = y - cy;
        const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-3), (dy < 0 ? H / 2 - m - 150 : H / 2 - m - 70) / Math.abs(dy || 1e-3));
        x = cx + dx * k; y = cy + dy * k;
      }
      this.way.classList.remove('hide');
      this.way.classList.toggle('edge', edge);
      // a banner is being read: the waypoint steps back rather than printing across it
      this.way.classList.toggle('dim', this.bannerT > 0 && this.banBottom > 0 && y > this.banTop - 24 && y < this.banBottom + 34);
      this.way.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
      if (this.cache.wayC !== wp.color) { this.cache.wayC = wp.color; this.wayD.style.background = wp.color; }
      this.set('wayM', this.wayM, Math.round(Math.hypot(wp.x - p.pos.x, wp.y - p.pos.y, wp.z - p.pos.z)) + ' m');
    } else this.way.classList.add('hide');

    // --- strike reticle
    const tgt = g.strikeTarget;
    if (tgt && !tgt.dead && p.mode !== 'strike' && this.project(tgt.pos.x, tgt.pos.y, tgt.pos.z, o)) {
      this.ret.classList.remove('hide');
      this.ret.style.transform = `translate(${o.x.toFixed(0)}px,${o.y.toFixed(0)}px)`;
    } else this.ret.classList.add('hide');

    // --- where a tap would zip to: a small mark on that ledge (never while there is something to strike)
    const pc = p.perchHint;
    if (pc && !(tgt && !tgt.dead) && this.project(pc.x, pc.y - 0.3, pc.z, o) && o.x > 8 && o.x < innerWidth - 8 && o.y > 8 && o.y < innerHeight - 8) {
      this.perchEl.classList.remove('hide');
      this.perchEl.style.transform = `translate(${o.x.toFixed(0)}px,${o.y.toFixed(0)}px)`;
    } else this.perchEl.classList.add('hide');

    this.hintT = (this.hintT || 0) - dt;
    if (this.hintT <= 0 && p.noAnchorT > 0.2 && p.mode === 'air' && p.noAnchorPressed && this.hint.textContent !== 'No anchor in reach') this.hint.textContent = 'No anchor in reach';
    this.hint.classList.toggle('on', this.hintT > 0 || (p.noAnchorT > 0.2 && p.mode === 'air' && p.noAnchorPressed));
    this.speedfx.style.opacity = clamp((p.speed - 30) / 30, 0, 1).toFixed(2);

    // --- minimap turns with the camera every frame (cheap: a compositor transform), the arrow with the hero
    this.mini.style.transform = 'rotate(' + g.cam.viewYaw.toFixed(3) + 'rad)';
    this.miniArrow.style.transform = 'rotate(' + (g.cam.viewYaw - p.heading).toFixed(3) + 'rad)';

    // --- thumb stick visual
    const t = g.input.touch;
    if (t && g.state === 'play') {
      this.stick.classList.add('on');
      this.stick.style.left = t.x0 + 'px'; this.stick.style.top = t.y0 + 'px';
      this.stickKnob.style.transform = `translate(${clamp(t.x - t.x0, -70, 70)}px,${clamp(t.y - t.y0, -70, 70)}px)`;
    } else this.stick.classList.remove('on');

    // --- timers for banner / toast / postcard
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.bannerEl.className = ''; else if (this.slow <= 0) this._placeBanner(); }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.toastEl.classList.remove('on'); }
    else if (this.toastQ.length) { const [a, b] = this.toastQ.shift(); this.toastA.textContent = a; this.toastB.textContent = b; this.toastEl.classList.add('on'); this.toastT = 3.4; }
    if (this.postT > 0) { this.postT -= dt; if (this.postT <= 0) this.post.classList.remove('on'); }

    // --- slow updates: location text, minimap
    if (this.slow <= 0) {
      this.slow = 0.12;
      const st = g.world.streets.describe(p.pos.x, p.pos.z);
      const park = g.world.ground.parkAt(p.pos.x, p.pos.z);
      const named = p.mode === 'ground' && p.onRoof ? g.nearestNamed(p.pos.x, p.pos.z, 45) : null;
      const where = named ? named.n : park ? park.name : st;
      if (this.cache.loc !== where + g.districtName) {
        this.cache.loc = where + g.districtName;
        this.locA.textContent = g.districtName || 'MANHATTAN'; this.locB.textContent = where || '';
      }
      this.speed.innerHTML = Math.round(p.speed * 2.237) + '<small>MPH</small><em>' + Math.round(Math.max(0, p.pos.y - 0.55) * 3.281) + ' FT</em>';
      this._minimap(wp);
    }
  }

  _minimap(wp) {
    const g = this.game, p = g.player, c = this.mctx, S = 184, R = 230, k = S / (R * 2);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath(); c.arc(S / 2, S / 2, S / 2, 0, 7); c.clip();
    c.fillStyle = g.world.isLand(p.pos.x, p.pos.z) ? '#1f2a52' : '#1f6f7c';
    c.fillRect(0, 0, S, S);
    // drawn north-up (grid space); the canvas itself is rotated every frame so camera-forward is up
    c.translate(S / 2, S / 2); c.scale(k, k); c.translate(-p.pos.x, -p.pos.z);
    c.lineCap = 'round';
    const st = g.world.streets, cell = 96;
    const seen = this._seen || (this._seen = new Set());
    seen.clear();
    c.strokeStyle = 'rgba(246,234,208,.5)';
    for (let a = Math.floor((p.pos.x - R) / cell); a <= Math.floor((p.pos.x + R) / cell); a++) for (let b = Math.floor((p.pos.z - R) / cell); b <= Math.floor((p.pos.z + R) / cell); b++) {
      const list = st.grid.get((a + 1024) * 4096 + (b + 1024));
      if (!list) continue;
      for (const s of list) {
        if (seen.has(s.id)) continue;
        seen.add(s.id);
        c.lineWidth = Math.max(5, s.w * 0.7);
        c.beginPath(); c.moveTo(s.pts[0], s.pts[1]);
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
      c.fillStyle = found[l.id] ? 'rgba(246,234,208,.35)' : '#f5b83d'; c.strokeStyle = '#161c36'; c.lineWidth = 3;
      c.beginPath(); c.rect(l.x - r, l.z - r, r * 2, r * 2); c.fill(); if (!found[l.id]) c.stroke();
    }
    // open world: jobs, summits, stations, parcels close by, carts, people asking for help
    if (g.open && g.open.active) for (const it of g.open.near) {
      if (Math.abs(it.x - p.pos.x) > R || Math.abs(it.z - p.pos.z) > R) continue;
      const k = it.kind;
      c.fillStyle = k === 'job' ? '#39c9bd' : k === 'station' ? '#7fdca4' : k === 'cart' ? '#e8452c' : '#f5b83d';
      c.strokeStyle = '#161c36'; c.lineWidth = 3;
      c.beginPath();
      // shapes match the markers in the street: jobs diamonds, summits triangles, stations rings, people circles
      if (k === 'job') { c.moveTo(it.x, it.z - 15); c.lineTo(it.x + 15, it.z); c.lineTo(it.x, it.z + 15); c.lineTo(it.x - 15, it.z); c.closePath(); }
      else if (k === 'summit') { c.moveTo(it.x, it.z - 15); c.lineTo(it.x + 13, it.z + 10); c.lineTo(it.x - 13, it.z + 10); c.closePath(); }
      else if (k === 'cart') c.rect(it.x - 5, it.z - 5, 10, 10);
      else c.arc(it.x, it.z, k === 'parcel' ? 7 : 11, 0, 7);
      c.fill(); if (k !== 'parcel' && k !== 'cart') c.stroke();
      if (k === 'station') { c.fillStyle = '#161c36'; c.beginPath(); c.arc(it.x, it.z, 4, 0, 7); c.fill(); }
    }
    for (const e of g.entities.enemies) { if (e.dead) continue; c.fillStyle = '#e8452c'; c.beginPath(); c.arc(e.pos.x, e.pos.z, e.type === 'boss' ? 18 : 9, 0, 7); c.fill(); }
    if (wp) {
      let dx = wp.x - p.pos.x, dz = wp.z - p.pos.z; const d = Math.hypot(dx, dz);
      if (d > R - 16) { dx *= (R - 16) / d; dz *= (R - 16) / d; }
      c.fillStyle = wp.color; c.strokeStyle = '#f6ead0'; c.lineWidth = 4;
      c.beginPath(); c.arc(p.pos.x + dx, p.pos.z + dz, 13, 0, 7); c.fill(); c.stroke();
    }
    c.restore();
    // a printed compass ring: paper band, ink ticks, N in vermilion (the grid is rotated 29 degrees from true north)
    c.save(); c.translate(S / 2, S / 2);
    c.lineWidth = 16; c.strokeStyle = '#f6ead0'; c.beginPath(); c.arc(0, 0, S / 2 - 8, 0, 7); c.stroke();
    c.lineWidth = 2; c.strokeStyle = '#161c36'; c.beginPath(); c.arc(0, 0, S / 2 - 16, 0, 7); c.stroke();
    c.rotate(-g.world.gridRot);
    for (let i = 0; i < 24; i++) { if (i === 0) continue; c.rotate(Math.PI / 12); c.lineWidth = i % 6 === 0 ? 3 : 1.6; c.beginPath(); c.moveTo(0, -S / 2 + 3); c.lineTo(0, -S / 2 + (i % 6 === 0 ? 12 : 7)); c.stroke(); }
    c.rotate(Math.PI / 12);
    c.fillStyle = '#e8452c'; c.font = '700 15px Zerove, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('N', 0, -S / 2 + 8.5);
    c.restore();
  }
}
