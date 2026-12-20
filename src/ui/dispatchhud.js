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
import { share } from '../game/campaign.js';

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
          h('span', { class: 'k' }, 'Halcyon'),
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
          h('div', { class: 'l1' }, (this.fName = h('b')), (this.fWhat = h('span', { class: 'k' }))),
          (this.fAddr = h('div', { class: 'addr' })),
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
        h('div', { class: 'eta' }, icon('drone'), (this.fEta = h('b'))),
      )),
      (this.chips = h('div', { class: 'chips', 'data-ui': true })),
    );
    hud.stack.prepend(this.el);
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
    if (!on) return;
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
        t2 = D.tally,
        H = (r.H ?? 1) * 0.5 + t2.delivered,
        A = (r.A ?? 9) * 0.5 + t2.lost * 0.25 + t2.late + t2.broken,
        k = run.daily ? share(run.save, run.chapter.id) : clamp(H / (H + A), 0, 1);
      this.barYou.style.width = (k * 100).toFixed(0) + '%';
      this.pct.textContent = 'You ' + Math.round(k * 100) + '%';
    }
    // the order being worked
    const o = D.focused;
    this.card.classList.toggle('hide', !o);
    if (o) {
      const carried = o.state === 'carried',
        s = carried ? o.drop : o.pick;
      if (c.fid !== o.id + o.state) {
        c.fid = o.id + o.state;
        this.fIcon.innerHTML = '';
        this.fIcon.append(icon(o.type));
        this.fIcon.style.setProperty('--pc', o.def.ink);
        this.fName.textContent = o.def.name;
        this.fWhat.textContent = carried ? (o.sky ? 'Sky drop' : 'Drop off') : 'Pick up';
        this.fAddr.textContent = s.addr;
        this.card.classList.toggle('carried', carried);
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
      this.hud.set('dFEta', this.fEta, Math.ceil(eta) + 's');
      // is the drone winning?  At the speed you are making, would you get there before it?
      const yours = d / Math.max(8, p.speed);
      this.card.classList.toggle('behind', yours > eta);
      // how the package is holding up
      let k = -1;
      if (carried && o.parcel) {
        if (o.type === 'hot') k = o.parcel.temp;
        else if (o.type === 'fragile' || o.type === 'coffee') k = Math.max(0, o.parcel.cond);
      }
      this.fCond.classList.toggle('hide', k < 0);
      if (k >= 0) {
        this.fCond.firstChild.style.width = (k * 100).toFixed(0) + '%';
        this.fCond.classList.toggle('low', k < 0.4);
      }
    }
    // the chips: everything else on the board and in the bag
    const others = [...D.bag, ...D.board].filter((q) => q !== o);
    const key = others.map((q) => q.id + q.state).join(',');
    if (c.chips !== key) {
      c.chips = key;
      this.chips.innerHTML = '';
      for (const q of others) {
        const b = h(
          'button',
          { class: 'chip' + (q.state === 'carried' ? ' carried' : ''), 'aria-label': q.def.name + (q.state === 'carried' ? ' in the bag' : ' on the board') },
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
        const q = b._o,
          s = q.state === 'carried' ? q.drop : q.pick,
          d = Math.hypot(s.x - p.pos.x, s.z - p.pos.z);
        b.children[1].textContent = Math.round(d / 10) * 10 + 'm';
        b.children[2].textContent = Math.ceil(D.droneETA(q)) + 's';
      }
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
