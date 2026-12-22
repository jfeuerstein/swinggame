// The dispatch card: the shift's clock and the district's share across the top, the order the courier is working
// (what it is, a bearing needle and how far as the crow flies, the cross streets, Halcyon's drone's time to the
// door, how the package is holding up), and a row of chips for everything else on the board and in the bag (tap
// one to work it next).  Plus the wind plate by the speed readout: TAILWIND or HEADWIND down a one-way street.
//
// Navigation is the bearing and the address by default: the city is a grid, and reading it is the skill.  The full
// on-screen arrow at the edge of the screen is the Assist setting (settings.nav === 'arrow', src/ui/hud.js).
import { h } from './hud.js';
import { icon } from './icons.js';
import { fmtTime, clamp } from '../core/util.js';
import { share, tallied, against } from '../game/campaign.js';
import { V_REF } from '../game/dispatch.js';
import { CONDITION } from '../game/packages.js';

/** The flying distance from p to a spot: across, plus a little for the climb or the drop. */
const toGo = (p, s) => Math.hypot(s.x - p.x, s.z - p.z) + Math.abs(s.y - p.y) * 0.5;

export class DispatchHud {
  constructor(hud) {
    this.hud = hud;
    this.game = hud.game;
    this.cache = {};
    this.el = h(
      'div',
      { id: 'dispatch', class: 'hide' },
      h(
        'div',
        { class: 'hd' },
        (this.clock = h('div', { class: 'clock' }, '5:00')),
        h(
          'div',
          { class: 'share', title: 'Share of deliveries in this district' },
          (this.barWho = h('span', { class: 'k' }, 'Halcyon')),
          (this.bar = h('div', { class: 'sb' }, (this.barYou = h('i')))),
          (this.pct = h('span', { class: 'k you' }, 'You 10%')),
        ),
      ),
      (this.card = h(
        'div',
        { class: 'focus' },
        (this.fIcon = h('span', { class: 'pi' })),
        h(
          'div',
          { class: 'grow' },
          h('div', { class: 'l1' }, (this.fName = h('b')), (this.fPay = h('span', { class: 'price' }))),
          h('div', { class: 'addr' }, (this.fWhat = h('span', { class: 'k' })), (this.fAddr = h('span'))),
          (this.fNote = h('div', { class: 'note' })),
          (this.fCond = h('div', { class: 'cond' }, h('i'))),
        ),
        h(
          'div',
          { class: 'nav' },
          (this.needle = h('div', {
            class: 'needle',
            html: '<svg viewBox="-12 -12 24 24" aria-hidden="true"><circle r="10.5"/><path d="M0-8.5L4.2 4.5 0 2-4.2 4.5Z"/></svg>',
          })),
          (this.fDist = h('div', { class: 'dist' })),
        ),
      )),
      // the race, as a strip to the door: your pip and the drone's, each at how much of the way it has left
      (this.race = h(
        'div',
        { class: 'race', 'aria-hidden': 'true' },
        h('span', { class: 'k' }, 'You'),
        h('div', { class: 'trk' }, (this.rDr = h('b', { class: 'dr' }, icon('drone'))), (this.rMe = h('b', { class: 'me' })), h('i', { class: 'door' })),
        (this.fEta = h('b', { class: 'eta' })),
      )),
      (this.chips = h('div', { class: 'chips', 'data-ui': true })),
      // what the packages in the bag are doing together (Lift, Warm, Padded, Pair)
      (this.combo = h('div', { class: 'combo hide' })),
    );
    hud.stack.prepend(this.el);
    // the focused order's drone when it is off screen: a red tick at the edge of the screen turned toward it
    this.dpt = h('div', { id: 'dronept', class: 'hide' }, (this.dptA = h('i', { class: 'a' })), icon('drone'));
    hud.el.append(this.dpt);
    this._pt = { x: 0, y: 0 };
    this.wind = h('div', { id: 'wind', class: 'plate hide' });
    hud.el.append(this.wind);
  }

  hide() {
    this.el.classList.add('hide');
    this.wind.classList.add('hide');
  }

  update(dt, run) {
    const D = run.dispatch,
      g = this.game,
      p = g.player,
      c = this.cache;
    const on = !!D && (run.state === 'shift' || run.state === 'between' || run.state === 'draft') && D.started;
    this.el.classList.toggle('hide', !on);
    this._wind(run);
    if (!on) {
      this.pointAt(null);
      return;
    }
    // the clock and the share
    const t = D.overtime ? 'OVERTIME' : fmtTime(Math.max(0, D.clock) + 0.99);
    if (c.clock !== t) {
      c.clock = t;
      this.clock.textContent = t;
      this.clock.classList.toggle('low', D.overtime || D.clock < 30);
    }
    if ((c.shareT = (c.shareT || 0) - dt) <= 0) {
      c.shareT = 1;
      // the share as it would stand if the shift ended now
      const r = run.save.data.chapters[run.chapter.id] || {},
        q = D.tally,
        s2 = tallied(r, q.delivered, against(q)),
        k = run.daily || r.freed ? share(run.save, run.chapter.id) : clamp(s2.H / (s2.H + s2.A), 0, 1);
      const bad = D.raid; // a raid shows how much of it is washed out instead
      this.barWho.textContent = bad ? 'Raid' : 'Halcyon';
      this.barYou.style.width = ((bad ? 1 - bad.stains.length / bad.n : k) * 100).toFixed(0) + '%';
      this.pct.textContent = bad ? bad.n - bad.stains.length + ' of ' + bad.n + ' clean' : 'You ' + Math.round(k * 100) + '%';
    }
    // the order being worked
    const o = D.focused;
    this.card.classList.toggle('hide', !o);
    this.race.classList.toggle('hide', !o || !o.drone);
    const dr = o && o.drone;
    // (the payroll drone comes first while there is one to chase)
    const rich = D.payroll && !D.payroll.leaving;
    this.pointAt(rich ? D.payroll.pos : dr && dr.e && !dr.e.dead && (dr.phase === 'fly1' || dr.phase === 'dwell' || dr.phase === 'fly2') ? dr.pos : null);
    if (c.rich !== !!rich) this.dpt.classList.toggle('rich', (c.rich = !!rich));
    const off = D.dark > 0;
    if (c.off !== off) this.el.classList.toggle('off', (c.off = off));
    if (o) {
      const carried = o.state === 'carried',
        s = carried ? o.drop : o.pick;
      if (c.fid !== o.id + o.state) {
        c.fid = o.id + o.state;
        this.fIcon.innerHTML = '';
        this.fIcon.append(icon(o.type));
        this.fIcon.style.setProperty('--pc', o.def.ink);
        this.fName.textContent = (o.priority ? 'Priority: ' : '') + o.def.name;
        this.fWhat.textContent = carried ? (o.sky ? 'Sky drop' : 'Drop off') : 'Pick up';
        delete this.hud.cache.dFWhat;
        this.fAddr.textContent = s.addr;
        // the customer: a regular's name and the next line of their story, or a one-off's note
        const rg = o.regular;
        this.fNote.textContent = rg ? rg.name + ', ' + rg.where + ': “' + rg.line + '”' : o.note ? '“' + o.note + '”' : '';
        this.fNote.classList.toggle('reg', !!rg);
        this.fNote.classList.toggle('hide', !this.fNote.textContent);
        this.card.classList.toggle('carried', carried);
        this.card.classList.toggle('prio', o.priority);
        c.noteT = rg ? 7 : 4.5;
      }
      // the note is read once, then folds away: the card goes back to being two lines and a race
      if (c.noteT > 0 && g.state === 'play' && (c.noteT -= dt) <= 0) this.fNote.classList.add('hide');
      // curtain tickets count down to the curtain; a sealed bid owns up once it has touched the street
      if (carried && o.parcel) {
        const pc = o.parcel;
        let what = o.sky ? 'Sky drop' : 'Drop off';
        if (pc.def.curtain) what = pc.t > pc.deadline ? 'Curtain up' : 'Curtain ' + fmtTime(pc.deadline - pc.t + 0.99);
        else if (pc.def.clean) what = pc.street ? 'Scuffed' : 'Sealed';
        this.hud.set('dFWhat', this.fWhat, what);
      }
      // what it pays as it stands, and what taking it on top of the one in the bag adds
      const q = D.quote(o),
        pk = Math.round(q.pay) + '+' + Math.round(q.extra);
      if (c.fpay !== pk) {
        // it ticks up as the Flow builds: that is what the Flow is for
        const up = c.fpid === c.fid && q.pay > c.fpn + 1.5;
        c.fpay = pk;
        c.fpid = c.fid;
        c.fpn = q.pay;
        if (up) {
          this.fPay.classList.remove('up');
          void this.fPay.offsetWidth;
          this.fPay.classList.add('up');
        }
        this.fPay.replaceChildren(icon('coin'), ' ' + Math.round(q.pay), q.extra >= 1 ? h('em', {}, '+' + Math.round(q.extra) + ' stacked') : '');
      }
      const dx = s.x - p.pos.x,
        dz = s.z - p.pos.z,
        d = Math.hypot(dx, dz);
      this.hud.set('dFDist', this.fDist, d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m');
      // the bearing, relative to where the camera looks (screen up is straight ahead)
      const a = Math.atan2(dx, -dz) + g.cam.yaw;
      const ak = a.toFixed(2);
      if (c.needle !== ak) {
        c.needle = ak;
        this.needle.style.transform = 'rotate(' + ak + 'rad)';
      }
      const eta = D.droneETA(o);
      this.hud.set('dFEta', this.fEta, off ? 'Stuck' : dr && dr.down > 0 ? 'Down!' : Math.ceil(eta) + 's');
      // the strip: both runners in seconds to the door, on a scale set when this leg began.  Yours is at the pace you
      // have been making good toward it over the last few seconds (a swing's own ups and downs average out), starting
      // from a good courier's
      const far = toGo(p.pos, s),
        leg = c.rid !== c.fid;
      if (leg || !(c.pace > 0)) {
        c.pace = V_REF;
        c.far = far;
        c.behind = false;
        c.behindT = 0;
      }
      if (dt > 0 && g.state === 'play') {
        const v = clamp((c.far - far) / dt, -10, 60);
        c.pace += (v - c.pace) * Math.min(1, dt / 4);
      }
      c.far = far;
      const mine = far / clamp(c.pace, 9, 34);
      if (leg || !(c.rs > 0)) {
        c.rid = c.fid;
        c.rs = Math.max(mine, eta, 4) * 1.08;
        this.race.classList.toggle('carried', carried);
      }
      c.rs = Math.max(c.rs, mine, eta);
      const kMe = (100 * (1 - mine / c.rs)).toFixed(1),
        kDr = (100 * (1 - eta / c.rs)).toFixed(1);
      if (c.kMe !== kMe) this.rMe.style.left = (c.kMe = kMe) + '%';
      if (c.kDr !== kDr) this.rDr.style.left = (c.kDr = kDr) + '%';
      // is the drone winning?  It takes a clear second either way to change its mind, so the warning never flickers
      c.behindT = mine > eta + (c.behind ? -1.2 : 1.2) === c.behind ? 0 : c.behindT + dt;
      if (c.behindT > 0.7) {
        c.behind = !c.behind;
        c.behindT = 0;
      }
      const behind = c.behind;
      this.card.classList.toggle('behind', behind);
      this.race.classList.toggle('behind', behind);
      // how the package is holding up
      let k = -1;
      if (carried && o.parcel) {
        if (o.parcel.def.cool) k = o.parcel.temp;
        else if (CONDITION.has(o.type)) k = Math.max(0, o.parcel.cond);
      }
      this.fCond.classList.toggle('hide', k < 0);
      if (k >= 0) {
        this.fCond.firstChild.style.width = (k * 100).toFixed(0) + '%';
        this.fCond.classList.toggle('low', k < 0.4);
      }
    }
    const cn = D.combos.map((q) => q.name).join(' · ');
    if (c.combo !== cn) {
      c.combo = cn;
      this.combo.textContent = cn ? 'Combo · ' + cn : '';
      this.combo.classList.toggle('hide', !cn);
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
        else if (b._o.state === 'lost') this._gone(b);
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
            class: 'chip' + (q.state === 'carried' ? ' carried' : '') + (q.priority ? ' prio' : ''),
            'aria-label': q.def.name + (q.state === 'carried' ? ' in the bag' : ' on the board'),
          },
          icon(q.type),
          h('b'),
          h('span'),
        );
        b.style.setProperty('--pc', q.def.ink);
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
      for (const b of this.chips.children) {
        if (b._gone) continue;
        const q = b._o,
          s = q.state === 'carried' ? q.drop : q.pick,
          d = Math.hypot(s.x - p.pos.x, s.z - p.pos.z),
          w = D.quote(q);
        b.children[1].replaceChildren(String(Math.round(w.pay)), w.extra >= 1 ? h('em', {}, '+' + Math.round(w.extra)) : '');
        b.children[2].replaceChildren(Math.round(d / 10) * 10 + 'm', h('i', {}, Math.ceil(D.droneETA(q)) + 's'));
      }
    }
  }

  /** An order Halcyon took off the board: its chip is struck through and drops away. */
  _gone(b) {
    b._gone = true;
    b.classList.add('gone');
    setTimeout(() => b.remove(), 1100);
  }

  /** A drone (the focused order's, or a showdown's flagship) while it is off the screen: a red tick at the edge of
   *  the screen pointing at it.  `pos` null hides it. */
  pointAt(pos) {
    let show = false;
    if (pos) {
      const p = this.game.player.pos,
        far = Math.hypot(pos.x - p.x, pos.z - p.z);
      const q = this.hud.screenEdge(pos.x, pos.y + 1.2, pos.z, this._pt, 30);
      show = q.edge && far < 900;
      if (show) {
        this.dpt.style.transform = `translate(${q.x.toFixed(0)}px,${q.y.toFixed(0)}px)`;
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
      this.wind.textContent = txt ? (txt === 'Tailwind' ? '» ' : '« ') + txt : '';
    }
  }
}
