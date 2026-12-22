// The sign: the one thing on screen a shift is flown by.  A round mark in the colour of the pin it points to (yellow a
// pickup, teal a drop), with a pointer on its rim that turns toward the address as the crow flies; the cross streets;
// what is asked for and how far; and on the right how long Halcyon's drone needs, and what the order pays.  Under it the
// race, as a line to the door.  Every other order on the board and in the bag is a small mark down the edge: tap one
// to go for it instead.
//
// The full on-screen arrow at the edge of the screen is the Assist setting (settings.nav === 'arrow', src/ui/hud.js).
import { h } from './hud.js';
import { icon } from './icons.js';
import { fmtTime, clamp } from '../core/util.js';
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
        h('div', { class: 'end' }, h('div', { class: 'eta' }, icon('drone'), (this.fEta = h('span'))), (this.fPay = h('div', { class: 'pay' }))),
      )),
      // the customer, for a moment, as the package is picked up
      (this.fNote = h('div', { class: 'note hide' })),
      // the race: you and the drone, each at how much of the way it has left
      (this.race = h('div', { class: 'race', 'aria-hidden': 'true' }, h('i'), (this.rDr = h('b', { class: 'dr' })), (this.rMe = h('b', { class: 'me' })))),
      (this.chips = h('div', { class: 'chips', 'data-ui': true })),
    );
    hud.stack.prepend(this.el);
    // the focused order's drone while it is close and off screen: a mark at the edge of the screen turned toward it
    this.dpt = h('div', { id: 'dronept', class: 'hide' }, (this.dptA = h('i', { class: 'a' })), icon('drone'));
    hud.el.append(this.dpt);
    this._pt = { x: 0, y: 0 };
    this.wind = h('div', { id: 'wind', class: 'hide' });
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
      c = this.cache.run === run ? this.cache : this._fresh(run);
    const on = !!D && (run.state === 'shift' || run.state === 'between' || run.state === 'draft') && D.started;
    this.el.classList.toggle('hide', !on);
    this._wind(run);
    if (!on) {
      this.pointAt(null);
      return;
    }
    const t = D.overtime ? 'Overtime' : fmtTime(Math.max(0, D.clock) + 0.99);
    this.hud.set('clock', this.hud.clock, t);
    this.hud.flag('clockLow', this.hud.clock, 'low', D.overtime || D.clock < 30);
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
        this.fIcon.replaceChildren(icon(o.type));
        this.fIcon.className = 'bul ' + (carried ? 'go' : 'acc');
        this.fAddr.textContent = s.addr;
        this.fAddr.classList.toggle('long', s.addr.length > 20);
        // the customer: a regular's name and the next line of their story, or a one-off's note.  Read once, on the way out
        // of the door, and gone: the sign goes back to being two lines and a race
        const rg = o.regular;
        if (carried && rg) this.fNote.replaceChildren(h('b', {}, rg.name), ' “' + rg.line + '”');
        else this.fNote.textContent = carried && o.note ? '“' + o.note + '”' : '';
        c.noteT = this.fNote.textContent ? (rg ? 6.5 : 4) : 0;
        this.fNote.classList.toggle('hide', !c.noteT);
        c.fpay = c.what = '';
      }
      if (c.noteT > 0 && g.state === 'play' && (c.noteT -= dt) <= 0) this.fNote.classList.add('hide');
      // what is asked for: curtain tickets count down to the curtain; a sealed bid owns up once it has touched the street
      let what = carried ? (o.sky ? 'Sky drop' : 'Drop off') : o.priority ? 'Priority pickup' : 'Pick up';
      if (carried && o.parcel) {
        const pc = o.parcel;
        if (pc.def.curtain) what = pc.t > pc.deadline ? 'Curtain up' : 'Curtain ' + fmtTime(pc.deadline - pc.t + 0.99);
        else if (pc.def.clean) what = pc.street ? 'Scuffed' : 'Sealed';
      }
      if (c.what !== what) {
        c.what = what;
        this.fWhat.textContent = what + ' · ';
      }
      // what it pays as it stands, and what taking it on top of the one in the bag adds
      const q = D.quote(o),
        pk = Math.round(q.pay) + (q.extra >= 1 ? ' +' + Math.round(q.extra) : '');
      if (c.fpay !== pk) {
        c.fpay = pk;
        this.fPay.replaceChildren(icon('coin'), ' ' + pk);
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
      this.hud.set('dFEta', this.fEta, off ? 'Stuck' : dr && dr.down > 0 ? 'Down' : Math.ceil(eta) + 's');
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
      this.hud.flag('behind', this.el, 'behind', c.behind && !off);
      // how the package is holding up, once it is worse for the trip
      let k = 1;
      if (carried && o.parcel) {
        if (o.parcel.def.cool) k = o.parcel.temp;
        else if (CONDITION.has(o.type)) k = Math.max(0, o.parcel.cond);
      }
      this.hud.set('dFCond', this.fCond, k > 0.99 ? '' : ' · ' + Math.round(k * 100) + '%' + (o.parcel.def.cool ? ' warm' : ' whole'));
      this.hud.flag('condLow', this.fCond, 'low', k < 0.4);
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
          h('span'),
          h('u'),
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
      for (const b of this.chips.children) {
        if (b._gone) continue;
        const q = b._o,
          eta = D.droneETA(q);
        // what it pays, and under it how long is left before a drone has it
        b._eta = Math.max(b._eta || 12, eta);
        b.children[1].textContent = Math.round(D.quote(q).pay);
        b.children[2].style.width = ((100 * eta) / b._eta).toFixed(0) + '%';
        b.classList.toggle('soon', eta < 12);
      }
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

  /** An order Halcyon took off the board: its mark slides away, with no noise about it. */
  _gone(b) {
    b._gone = true;
    b.classList.add('gone');
    setTimeout(() => b.remove(), 900);
  }

  /** A drone (the focused order's, or a showdown's flagship) while it is off the screen: a mark at the edge of
   *  the screen pointing at it.  `pos` null hides it. */
  pointAt(pos) {
    let show = false;
    if (pos) {
      const p = this.game.player.pos,
        far = Math.hypot(pos.x - p.x, pos.z - p.z);
      const q = this.hud.screenEdge(pos.x, pos.y + 1.2, pos.z, this._pt, 30);
      const w = this.hud.wayAt;
      show = q.edge && far < (this.hud.full ? 900 : 260) && !(w && Math.hypot(q.x - w[0], q.y - w[1]) < 52);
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
      this.wind.textContent = txt;
    }
  }
}
