// The sign: the one thing on screen a shift is flown by.  A round mark in the colour of the pin it points to (yellow a
// pickup, teal a drop), with a pointer on its rim that turns toward the address as the crow flies; the cross streets;
// what the package asks for, how much of that it has had, and how far; and on the right the race: seconds ahead of the
// drone, or behind it, and what the order pays.  Before it is taken there is no race, so there is only the pay.  Under
// it, once the order is taken, the way to the door as a line with the two of you on it.  Every other order up or in the
// bag is a small sign down the edge with which way it is and how far: tap one to go for it instead.
//
// The full on-screen arrow at the edge of the screen is the Assist setting (settings.nav === 'arrow', src/ui/hud.js).
import { h } from './hud.js';
import { icon } from './icons.js';
import { fmtTime, clamp } from '../core/util.js';
import { view } from '../core/viewport.js';
import { CONDITION } from '../game/packages.js';
import { times, LAST, SIZES } from '../game/dispatch.js';

/** A lead, in whole seconds, as the sign has it. */
const secs = (s) => (Math.round(s) ? (s > 0 ? '+' : '−') + Math.abs(Math.round(s)) + ' s' : 'level');
/** Seconds into a race that what it pays stays up: after that there is the race to look at, and the pay is said again at the door. */
const TOLD = 4;
/** A second order that would leave them this far behind (seconds) can still be made good: a drone knocked back is as much. */
const WITHIN = -3;
/** What an order pays, and what is bet on it: "258", "±258" while they are the same, "+291 −258" when they are not. */
const bet = (pay, owe) => (!owe ? String(pay) : String(pay) === String(owe) ? '±' + pay : '+' + pay + ' −' + owe);

export class DispatchHud {
  constructor(hud) {
    this.hud = hud;
    this.game = hud.game;
    this.cache = {};
    this.el = h(
      'div',
      { id: 'dispatch', class: 'sign hide' },
      (this.card = h(
        'div',
        { class: 'wayto' },
        h('div', { class: 'dial' }, (this.needle = h('i', { class: 'needle' })), (this.fIcon = h('span', { class: 'bul' }))),
        h(
          'div',
          { class: 'mid' },
          (this.fAddr = h('div', { class: 'a' })),
          h('div', { class: 'b' }, (this.fWhat = h('span')), (this.fDist = h('em')), (this.fCond = h('span'))),
        ),
        (this.end = h('div', { class: 'end' }, (this.fEta = h('div', { class: 'eta' })), (this.fPay = h('div', { class: 'pay' })))),
      )),
      // the customer, for a moment, as the package is picked up
      (this.fNote = h('div', { class: 'note hide' })),
      // the race: you and the drone, each at how much of the way it has left
      (this.race = h('div', { class: 'race', 'aria-hidden': 'true' }, h('i'), (this.rDr = h('b', { class: 'dr' })), (this.rMe = h('b', { class: 'me' })))),
      (this.chips = h('div', { class: 'chips', 'data-ui': true })),
    );
    hud.stack.prepend(this.el);
    // the focused order's drone while it is close and off screen: a mark at the edge of the screen turned toward it
    this.dpt = h('div', { id: 'dronept', class: 'hide' }, (this.dptA = h('i', { class: 'a' })), icon('drone'), (this.dptM = h('span')));
    hud.el.append(this.dpt);
    this._pt = { x: 0, y: 0 };
    // an order's price, said at its own pin in the street: with nothing in the bag, what each of them pays (they are
    // chosen by flying at one); in a race, what going round by the second one adds, and how the race would stand after
    this.tags = [0, 1, 2].map(() => {
      const a = h('b'),
        b = h('em'),
        el = h('div', { class: 'tag hide' }, a, b);
      hud.el.append(el);
      return { el, big: a, small: b, x: 0, y: 0 }; // (x, y: where it is, as screenEdge writes it)
    });
    this.bet = this.tags[0].el;
    this.wind = h('div', { id: 'wind', class: 'hide' });
    hud.el.append(this.wind);
  }

  /** A customer's note is up. */
  get reading() {
    return this.cache.noteT > 0 && !this.el.classList.contains('hide');
  }

  hide() {
    this.el.classList.add('hide');
    this.wind.classList.add('hide');
  }

  update(dt, run) {
    const D = run.dispatch,
      g = this.game,
      p = g.player,
      c = this.cache.run === run ? this.cache : this._fresh(run);
    const on = !!D && (run.state === 'shift' || run.state === 'between' || run.state === 'draft') && D.started;
    this.el.classList.toggle('hide', !on);
    this._wind(run);
    if (!on) {
      this.hud.flag('racing', this.hud.stat, 'racing', false);
      this.pointAt(null);
      this._price(null, D);
      return;
    }
    const t = D.last ? 'Last call' : D.overtime ? 'Overtime' : fmtTime(Math.max(0, D.clock) + 0.99);
    this.hud.set('clock', this.hud.clock, t);
    this.hud.flag('wordy', this.hud.stat, 'wordy', !!D.last || D.overtime); // (words are wider than a time: the rest makes room)
    this.hud.flag('clockLow', this.hud.clock, 'low', D.overtime || D.final);
    // the order being worked
    const o = D.focused,
      won = D.won;
    this.el.classList.toggle('hide', !o && !won); // (nothing on the board for a moment: no empty sign over it)
    this.race.classList.toggle('hide', !!won || !o || o.state !== 'carried');
    // a delivery just made: the sign says so before it says where to next
    if (c.won !== won) {
      c.won = won;
      this.el.classList.toggle('won', !!won && !won.bad);
      this.el.classList.toggle('lost', !!won && !!won.bad);
      if (won) {
        this.fIcon.replaceChildren(icon(won.bad ? 'cross' : 'check'));
        this.fIcon.className = 'bul ' + (won.bad ? 'bad' : 'go');
        this.fAddr.textContent = won.a;
        this.fAddr.classList.remove('long');
        this.fWhat.textContent = won.b;
        this.fDist.textContent = this.fCond.textContent = '';
        this.fEta.textContent = won.heat ? times(won.heat) : '';
        this.fPay.classList.remove('two');
        this.fPay.textContent = won.heat ? 'Streak ' + (won.from ? won.from + ' to ' : '') + won.heat : '';
        c.noteT = 0;
        this.hud.flag('noteOff', this.fNote, 'hide', true);
      }
      c.fid = c.what = c.fpay = c.dFDist = c.dFCond = c.dFEta = undefined; // (all of it is written again after)
      for (const k of ['dFDist', 'dFCond', 'dFEta', 'asked', 'openEnd', 'ahead', 'behind']) delete this.hud.cache[k];
      if (won) this.end.classList.remove('open'), this.fEta.classList.remove('ahead', 'behind'), this.fWhat.classList.remove('got');
    }
    // once a race is under way the money goes: the sign is who is ahead, and the bar over it the clock, the Flow and the streak
    const flat = !!o && !won && o.state === 'carried' && (o.raced > TOLD || D.dark > 0);
    this.hud.flag('flat', this.end, 'flat', flat);
    this.hud.flag('racing', this.hud.stat, 'racing', flat);
    const dr = o && o.drone;
    // (the payroll drone comes first while there is one to chase)
    const rich = D.payroll && !D.payroll.leaving;
    // (nor is one that has been left behind pointed at: it is out of the race until it is seen to be back in it)
    this.pointAt(rich ? D.payroll.pos : dr && dr.e && !dr.e.dead && dr.racing && !dr.lost ? dr.pos : null, rich);
    if (c.rich !== !!rich) this.dpt.classList.toggle('rich', (c.rich = !!rich));
    const off = D.dark > 0;
    if (c.off !== off) this.el.classList.toggle('off', (c.off = off));
    if (o && !won) {
      const carried = o.state === 'carried',
        s = carried ? o.drop : o.pick;
      if (c.fid !== o.id + o.state) {
        c.fid = o.id + o.state;
        this.fIcon.replaceChildren(icon(o.type));
        this.fIcon.className = 'bul ' + (carried ? 'go' : 'acc');
        this.card.classList.toggle('ace', o.ace || !!o.grudge);
        this.fAddr.textContent = s.addr;
        this.fAddr.classList.toggle('long', s.addr.length > 20);
        // the customer: a regular's name and the next line of their story, or a one-off's note.  Read once, on the way out
        // of the door, and gone: the sign goes back to being two lines and a race
        const rg = o.regular;
        if (carried && rg) this.fNote.replaceChildren(h('b', {}, rg.name), ' “' + rg.line + '”');
        else this.fNote.textContent = carried && o.note ? '“' + o.note + '”' : '';
        c.noteT = 0;
        c.noteT = this.fNote.textContent && !this.hud.saying ? (rg ? 6.5 : 4) : 0; // (one thing to read at a time)
        c.fpay = c.what = '';
      }
      // (news over it: it steps aside for as long as that takes)
      if (this.hud.bannerT > 0) c.noteT = 0; // (a headline ends it: read once, not in instalments)
      const aside = this.hud.toastT > 0;
      if (c.noteT > 0 && g.state === 'play' && !aside) c.noteT -= dt;
      this.hud.flag('noteOff', this.fNote, 'hide', aside || !(c.noteT > 0));
      // before it is taken, what it is; from then on what it asks for, and the bonus that has earned so far
      let what =
          (o.last
            ? 'Last call · '
            : o.grudge
              ? 'Rematch · '
              : o.priority
                ? 'Priority · '
                : o.ace
                  ? 'Ace · '
                  : o.size && !carried
                    ? SIZES[o.size].short + ' · '
                    : '') + o.def.name,
        some = 0;
      const odds = (o.ace || o.last) && !carried ? D.odds(o) : null; // (a bet: how the last few races would have gone against it)
      if (o.grudge && !carried) what = 'Win back your ' + o.grudge;
      if (odds) what = 'Win ' + odds + ' in 10' + (o.last && o.ace ? ' · counts ' + LAST.counts : ''); // (short: beside both halves of a bet there is room for no more)
      if (carried && o.parcel) {
        const pc = o.parcel;
        some = pc.bonus;
        what = pc.lost ? 'Bonus gone' : pc.ask.text;
        if (pc.def.curtain) what = pc.t > pc.deadline ? 'Curtain up' : 'Curtain ' + fmtTime(pc.deadline - pc.t + 0.99);
        else if (some >= 0.01) what = (pc.ask.short || what) + ' +' + Math.round(some * 100 * (1 + (run.mods.asks || 0))) + '%';
      }
      if (c.what !== what) {
        c.what = what;
        this.fWhat.textContent = what + ' · ';
        this.fWhat.parentNode.classList.toggle('long', what.length > 17); // (drawn narrower: cut short, it is the distance that goes)
        // something done that it asked for: the line says so
        if (some > (c.some || 0) + 0.02) {
          this.fWhat.classList.remove('hit');
          void this.fWhat.offsetWidth;
          this.fWhat.classList.add('hit');
        }
        c.some = some;
      }
      this.hud.flag('asked', this.fWhat, 'got', carried && some >= 0.01);
      // what it pays as it stands, and what taking it on top of the one in the bag adds
      const q = D.quote(o),
        pk = bet(Math.round(q.pay) + (q.extra >= 1 ? ' +' + Math.round(q.extra) : ''), D.owes(o));
      if (c.fpay !== pk) {
        c.fpay = pk;
        // (a bet is what there is to win over what there is to lose: side by side they left no room for how far it is)
        const two = D.owes(o) && pk.includes(' ') ? pk.split(' ') : null;
        this.fPay.classList.toggle('two', !!two);
        if (two) this.fPay.replaceChildren(two[0], h('em', {}, two[1]));
        else this.fPay.replaceChildren(icon('coin'), ' ' + pk);
      }
      const dx = s.x - p.pos.x,
        dz = s.z - p.pos.z,
        d = Math.hypot(dx, dz);
      // how far, or how the package is holding up once it is a good deal worse for the trip
      const k = carried && o.parcel && CONDITION.has(o.type) ? Math.max(0, o.parcel.cond) : 1;
      const m = Math.hypot(d, s.y - p.pos.y); // (as its pin has it: a roof overhead is not no distance at all)
      this.hud.set('dFDist', this.fDist, k < 0.85 ? '' : m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 10) * 10 + ' m');
      this.hud.set('dFCond', this.fCond, k < 0.85 ? Math.round(k * 100) + '% whole' : '');
      this.hud.flag('condLow', this.fCond, 'low', k < 0.5);
      // the bearing, relative to where the camera looks (screen up is straight ahead)
      const a = Math.atan2(dx, -dz) + g.cam.yaw;
      const ak = a.toFixed(2);
      if (c.needle !== ak) {
        c.needle = ak;
        this.needle.style.transform = 'rotate(' + ak + 'rad)';
      }
      // the race: how far ahead of the drone they are, in seconds, once there is one.  It eases to a new number, so a drone
      // knocked down can be watched counting up, and it takes a little more than a rounding to change it
      this.hud.flag('openEnd', this.end, 'open', !carried);
      if (carried && dr) {
        const m = dr.margin;
        if (c.rid !== o.id) (c.rid = o.id), (c.lead = m), (c.shown = 99);
        c.lead += (m - c.lead) * Math.min(1, dt * 4);
        if (Math.abs(c.lead - c.shown) > 0.6) c.shown = Math.round(c.lead);
        const up = c.shown > 0,
          even = c.shown === 0;
        this.hud.set('dFEta', this.fEta, off ? 'Stuck' : even ? 'Level' : (up ? '+' : '−') + Math.abs(c.shown) + ' s');
        this.hud.flag('ahead', this.fEta, 'ahead', off || up);
        this.hud.flag('behind', this.fEta, 'behind', !off && !up && !even);
      }
      // the strip: how much of the way each of you has left, as the crow flies: what you would see from the air
      // (each is as far off as it has seconds left to fly: a drone's dot is at the door when the drone is, and not before,
      // and a courier under a door with a wall still to climb is not there yet)
      const me = dr && carried ? Math.max(0, dr.mine * dr.par) : d,
        it = dr && carried ? (dr.down + dr.wait + dr.left / dr.load) * dr.par : o.dist;
      // (the length of it is the farthest off that either has been: the way round a block can be a good deal longer than the way
      // across it, and measured by that both would stand at the start for the first half of the race)
      if (c.span?.id !== o.id || c.span.on !== carried) c.span = { id: o.id, on: carried, m: Math.max(40, o.dist) };
      c.span.m = Math.max(c.span.m, me, it);
      const along = (m) => (100 * clamp(1 - m / c.span.m, 0, 1)).toFixed(1),
        kMe = along(me),
        kDr = along(it);
      if (c.kMe !== kMe) this.rMe.style.left = (c.kMe = kMe) + '%';
      if (c.kDr !== kDr) this.rDr.style.left = (c.kDr = kDr) + '%';
    }
    // the chips: everything else on the board and in the bag
    const others = [...D.bag, ...D.board].filter((q) => q !== o);
    const key = others.map((q) => q.id + q.state).join(',');
    if (c.chips !== key) {
      c.chips = key;
      c.chipT = 0;
      const had = new Map();
      for (const b of [...this.chips.children])
        if (b._gone) continue;
        else if (others.includes(b._o)) had.set(b._o, b);
        else if (b._o.state === 'closed') this._gone(b);
        else b.remove();
      for (const q of others) {
        const old = had.get(q);
        if (old) {
          old.classList.toggle('carried', q.state === 'carried');
          this.chips.append(old);
          continue;
        }
        const b = h(
          'button',
          {
            class: 'chip' + (q.state === 'carried' ? ' carried' : '') + (q.priority ? ' prio' : '') + (q.ace || q.grudge ? ' ace' : ''),
            'aria-label': q.def.name + (q.state === 'carried' ? ' in the bag' : ' on the board'),
          },
          icon(q.type),
          h('span', {}, h('b'), h('em')),
          h('i', { class: 'to' }),
        );
        b.addEventListener('pointerup', (e) => {
          e.stopPropagation();
          D.focus(q.id);
          g.audio.play('tab', 0.4);
        });
        b._o = q;
        this.chips.append(b);
      }
    }
    if ((c.chipT = (c.chipT || 0) - dt) <= 0) {
      c.chipT = 0.25;
      // in a race there is one other order worth a glance, if there is any: the one that is on the way
      const racing = !!o && o.state === 'carried',
        near = (q) => Math.hypot(q.pick.x - p.pos.x, q.pick.z - p.pos.z),
        open = racing ? D.board.filter((q) => q !== o && D.onTheWay(q)) : [],
        best = open.length ? open.reduce((a, q) => (near(q) < near(a) ? q : a)) : null;
      const offers = [];
      for (const b of this.chips.children) {
        if (b._gone) continue;
        const q = b._o;
        b.classList.toggle('hide', racing && q.state === 'open' && q !== best);
        const mine = q.state === 'carried',
          s = mine ? q.drop : q.pick,
          dx = s.x - p.pos.x,
          dz = s.z - p.pos.z,
          far = Math.round(Math.hypot(dx, dz) / 10) * 10,
          pay = D.quote(q),
          // taken on top of what is in the bag it pays more on both: what that comes to
          both = pay.extra >= 1,
          way = both && D.onTheWay(q), // close by, and going much the same way: what it would do to the race is said, not how far
          then = mine ? q.drone.margin : way ? D.detour(q) : 0,
          to = b.children[2];
        const sum = String(Math.round(both ? pay.pay + pay.extra : pay.pay)),
          owe = D.owes(q);
        // (in a race it is one number: what it would pay, or how the other race stands)
        b.children[1].firstChild.textContent = racing && mine ? '' : owe ? bet(sum, owe) : (both ? '+' : '') + sum;
        b.children[1].lastChild.textContent = mine
          ? D.dark > 0
            ? 'Stuck'
            : secs(then)
          : racing
            ? 'then ' + secs(then)
            : (q.size ? SIZES[q.size].short + ' · ' : '') + far + ' m';
        to.style.transform = 'rotate(' + (Math.atan2(dx, -dz) + g.cam.yaw).toFixed(2) + 'rad)';
        b.classList.toggle('soon', mine ? then < 0 && !(D.dark > 0) : way && then < WITHIN);
        b.classList.toggle('way', way);
        if (way && q === best)
          offers.push({ q, b, up: 'Both ' + (owe ? bet(sum, owe) : '+' + sum), sub: 'then ' + secs(then), bad: then < WITHIN, ring: true });
        else if (!racing && q.state === 'open') offers.push(this._offer(D, q, b));
      }
      if (o && !racing && o.state === 'open') offers.push(this._offer(D, o, null));
      c.offers = offers;
      // (what is being said keeps clear of them, and they are as wide as the sums on them)
      const wide = Math.ceil(this.chips.offsetWidth / 8) * 8;
      if (c.wide !== wide) this.hud.el.style.setProperty('--chips', (c.wide = wide) + 'px');
    }
    this._price(o && !won ? c.offers : null, D, o);
  }
  /** An open order as its pin has it: what it pays (or what is bet on it, both ways), and what it is. */
  _offer(D, q, b) {
    const pay = D.quote(q),
      owe = D.owes(q),
      odds = q.ace || q.last ? D.odds(q) : null;
    return {
      q,
      b,
      up: bet(Math.round(pay.pay), owe),
      sub: q.grudge
        ? 'Rematch'
        : odds
          ? 'Win ' + odds + ' in 10' + (q.last && q.ace ? ' · counts ' + LAST.counts : '')
          : q.last
            ? 'Last call'
            : q.size
              ? SIZES[q.size].name
              : q.def.name,
      bad: (q.ace && !q.last) || !!q.grudge,
    };
  }
  /**
   * The prices, where they can be taken: over the pin of each order on offer.  While one is on screen its chip steps
   * aside, so it is said once, and the one being gone for is the brighter.  One on the way in a race also gets a wider
   * ring in the street (entities.js).
   */
  _price(list, D, o) {
    const w = this.hud.banTop,
      p = this.game.player.pos,
      me = (this._me ||= { x: 0, y: 0 });
    let n = 0,
      ring = null,
      at = null;
    for (const f of list || []) {
      let show = false,
        under = false;
      if (f.q.state === 'open' && n < this.tags.length) {
        const t = this.tags[n],
          s = f.q.pick,
          q = this.hud.screenEdge(s.x, s.y + (f.q.pin ? this.game.entities.headOf(f.q.pin, this.game.camera.position) : 7), s.z, t, 40);
        // (two pins in a line: one price over the other)
        for (let i = 0; i < n; i++) if (Math.abs(this.tags[i].x - q.x) < 96 && Math.abs(this.tags[i].y - q.y) < 46) q.y = this.tags[i].y - 46;
        show = !q.edge && !(this.hud.bannerT > 0 && w && q.y < this.hud.banBottom + 40);
        // (nor over what is being said in the middle: what a win paid is read before what the next one would)
        // (nor on the courier: the one being flown at has it on the sign, and the other on its chip)
        if (show && this.hud.project(p.x, p.y + 1, p.z, me) && Math.abs(q.x - me.x) < 80 && q.y > me.y - 40 && q.y < me.y + 75) show = false;
        if (show && this.game.run.sayT > 0) under = Math.abs(q.x - view.w / 2) < 170 && q.y > view.h * 0.33 - 50 && q.y < view.h * 0.41 + 70;
        if (show && !under) {
          t.el.style.transform = `translate(${q.x.toFixed(0)}px,${q.y.toFixed(0)}px)`;
          if (t.up !== f.up) t.big.textContent = t.up = f.up;
          if (t.sub !== f.sub) t.small.textContent = t.sub = f.sub;
          const cls = 'tag' + (f.bad ? ' bad' : '') + (f.ring ? ' ring' : f.q === o ? ' on' : '');
          if (t.cls !== cls) t.el.className = t.cls = cls;
          if (f.ring || f.q === o) at = t;
          if (f.ring) ring = f.q;
          n++;
        }
      }
      if (f.b && f.b._bet !== show) f.b.classList.toggle('there', (f.b._bet = show));
    }
    for (let i = n; i < this.tags.length; i++) if (this.tags[i].cls !== '') (this.tags[i].el.className = 'tag hide'), (this.tags[i].cls = '');
    this.hud.betAt = at; // (what else is said over the hero keeps off it)
    if (D && D.bet !== ring) {
      if (D.bet && D.bet.pin) D.bet.pin.wide = 0;
      D.bet = ring;
      if (D.bet && D.bet.pin) D.bet.pin.wide = 1;
    }
  }

  /** A new shift counts its orders from one again: nothing kept of the last one's may pass for this one's. */
  _fresh(run) {
    this.chips.replaceChildren();
    this.dpt.classList.add('hide');
    this.el.classList.remove('off');
    this.dpt.classList.remove('rich');
    return (this.cache = { run });
  }

  /** An order nobody took, let go: its mark slides away, with no noise about it. */
  _gone(b) {
    b._gone = true;
    b.classList.add('gone');
    setTimeout(() => b.remove(), 900);
  }

  /** A drone (the focused order's, or a showdown's flagship) while it is off the screen: a mark at the edge of
   *  the screen pointing at it.  `pos` null hides it.  `always`: and over it on the screen, once it is too far off to be
   *  made out or there is a building in the way (a flagship: the whole race is with that one). */
  pointAt(pos, chase = false, always = false) {
    let show = false;
    if (pos) {
      const p = this.game.player.pos,
        far = Math.hypot(pos.x - p.x, pos.z - p.z);
      const q = this.hud.screenEdge(pos.x, pos.y + 1.2, pos.z, this._pt, 30);
      const w = this.hud.wayAt;
      if (always && !q.edge && (this.hideT = (this.hideT || 0) - 1) <= 0) {
        const c = this.game.camera.position,
          l = Math.hypot(pos.x - c.x, pos.y - c.y, pos.z - c.z) || 1;
        this.hideT = 8; // (frames)
        this.unseen = far > 90 || this.game.world.city.raycast(c.x, c.y, c.z, (pos.x - c.x) / l, (pos.y - c.y) / l, (pos.z - c.z) / l, l - 6, {}, true);
      }
      const over = always && !q.edge && this.unseen;
      if (over) (q.y -= 24), (q.a = Math.PI / 2);
      show = (over || q.edge) && far < (this.hud.full || always ? 900 : 260) && !(w && Math.hypot(q.x - w[0], q.y - w[1]) < 52);
      if (show) {
        this.dpt.style.transform = `translate(${q.x.toFixed(0)}px,${q.y.toFixed(0)}px)`;
        this.hud.set('dptM', this.dptM, chase ? Math.round(far / 5) * 5 + ' m' : ''); // (a race is told in seconds, on the sign)
        this.dptM.classList.toggle('up', q.y > view.h * 0.6);
        const a = q.a.toFixed(2);
        if (this.cache.dptA !== a) {
          this.cache.dptA = a;
          this.dptA.style.transform = 'rotate(' + a + 'rad)';
        }
      }
    }
    if (this.cache.dpt !== show) {
      this.cache.dpt = show;
      this.dpt.classList.toggle('hide', !show);
    }
  }

  /** TAILWIND or HEADWIND, while a one-way street's wind is on the hero. */
  _wind(run) {
    const fx = this.game.fx,
      w = fx && fx.enabled ? fx.wind : null;
    const p = this.game.player;
    const air = p.mode === 'air' || p.mode === 'swing';
    let txt = '';
    if (w && w.lane && w.reach > 0.4 && air && Math.abs(w.with) > 0.55) txt = w.with > 0 ? 'Tailwind' : 'Headwind';
    if (this.cache.wind !== txt) {
      this.cache.wind = txt;
      this.wind.classList.toggle('hide', !txt);
      this.wind.classList.toggle('head', txt === 'Headwind');
      this.wind.textContent = txt;
    }
  }
}
