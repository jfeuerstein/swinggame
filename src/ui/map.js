// The city map: the whole island on one dark sheet, with everything found so far.  What there is to do is bright on it
// and what is done is not; every kind of mark has its own shape as well as its colour.
// Drag to pan, pinch or use the buttons to zoom, tap a symbol for details.
// Discovered subway stations are fast-travel points; tap anywhere else to pin a waypoint.
import { h } from './hud.js';
import { icon } from './icons.js';
import { JOB_INFO, MEDALS } from '../game/openworld.js';
import { LANDMARKS } from '../game/landmarks.js';

const SCALE = 0.17; // base sheet: pixels per metre (about 4 Mpx for the island; it is scaled up smoothly when zoomed in)
const C = {
  water: '#0d141d',
  land: '#252c38',
  far: '#131b26', // the other boroughs and New Jersey
  park: '#1f3a33',
  street: '#39424f',
  ave: '#4b5665',
  unseen: 'rgba(13,20,29,.55)',
  edge: 'rgba(255,255,255,.16)',
  fg: '#fff',
  dim: '#8d96a6',
  on: '#15171c',
  acc: '#ffc72c',
  go: '#45d0c1',
};
const FONT = 'Archivo, system-ui, sans-serif';

export class CityMap {
  constructor(root, game) {
    this.game = game;
    this.root = root;
    this.el = null;
    this.base = null;
    this.cx = 0;
    this.cz = 0;
    this.zoom = 0.5;
    this.sel = null;
  }

  /** The sheet (land, parks, streets, where the neighbourhoods end) is drawn once and reused. */
  _base() {
    if (this.base) return this.base;
    const w = this.game.world,
      b = w.city.bounds,
      pad = 500;
    this.x0 = b.minx - pad;
    this.z0 = b.minz - pad;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((b.maxx - b.minx + pad * 2) * SCALE);
    cv.height = Math.ceil((b.maxz - b.minz + pad * 2) * SCALE);
    const c = cv.getContext('2d');
    c.fillStyle = C.water;
    c.fillRect(0, 0, cv.width, cv.height);
    c.setTransform(SCALE, 0, 0, SCALE, -this.x0 * SCALE, -this.z0 * SCALE);
    const poly = (p) => {
      c.beginPath();
      c.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
      c.closePath();
    };
    for (const l of w.meta.land) {
      poly(l.p);
      c.fillStyle = l.m ? C.land : C.far;
      c.fill();
    }
    c.fillStyle = C.park;
    for (const k of w.meta.parks) {
      poly(k.p);
      c.fill();
    }
    c.lineCap = 'round';
    const line = (s) => {
      c.beginPath();
      c.moveTo(s.pts[0], s.pts[1]);
      for (let i = 2; i < s.pts.length; i += 2) c.lineTo(s.pts[i], s.pts[i + 1]);
      c.stroke();
    };
    for (const s of w.streets.segs) {
      if (!s.atGrade) continue; // ramps and elevated decks would scribble over the grid
      c.strokeStyle = s.w > 16 ? C.ave : C.street;
      c.lineWidth = Math.max(5, s.w * 0.75);
      line(s);
    }
    // the bridges, out over the water
    c.strokeStyle = C.street;
    c.lineWidth = 9;
    for (const s of w.streets.segs) if (s.type === 3 && /Bridge/i.test(s.name || '')) line(s);
    // where one neighbourhood ends and the next begins
    c.strokeStyle = C.edge;
    c.lineWidth = 6;
    for (const hd of this.game.open.hoods)
      for (const r of hd.rings) {
        poly(r);
        c.stroke();
      }
    this.base = cv;
    return cv;
  }

  open() {
    const g = this.game,
      p = g.player;
    this._base();
    // opens wide enough to see the neighbourhoods around you (about a mile and a half across a phone)
    this.cx = p.pos.x;
    this.cz = p.pos.z;
    this.zoom = 0.26;
    this.sel = null;
    const cv = h('canvas');
    this.stats = h('div', { class: 'mapstats' });
    this.card = h('div', { class: 'mapcard hide' });
    this.el = h(
      'div',
      { class: 'screen mapscreen', 'data-ui': true },
      h(
        'div',
        { class: 'mapwrap' },
        cv,
        h('div', { class: 'maptop' }, this.stats, h('button', { class: 'ibtn', 'aria-label': 'Close map', onclick: () => g.closeMap() }, icon('cross'))),
        this.card, // (before the buttons: they step up out of its way, css/style.css)
        h(
          'div',
          { class: 'mapzoom' },
          h(
            'button',
            {
              class: 'ibtn',
              'aria-label': 'Zoom in',
              onclick: () => {
                this.zoom = Math.min(2.5, this.zoom * 1.5);
                this.draw();
              },
            },
            icon('plus'),
          ),
          h(
            'button',
            {
              class: 'ibtn',
              'aria-label': 'Zoom out',
              onclick: () => {
                this.zoom = Math.max(0.045, this.zoom / 1.5);
                this.draw();
              },
            },
            icon('minus'),
          ),
          h(
            'button',
            {
              class: 'ibtn',
              'aria-label': 'Centre on me',
              onclick: () => {
                this.cx = p.pos.x;
                this.cz = p.pos.z;
                this.draw();
              },
            },
            icon('hold'),
          ),
        ),
      ),
    );
    this.root.append(this.el);
    this.game.covered.map = true;
    this.cv = cv;
    this.ctx = cv.getContext('2d');
    this._bind(cv);
    this._stats();
    this.draw();
  }

  close() {
    this.game.covered.map = false;
    if (this.el) {
      this.el.remove();
      this.el = null;
    }
    if (this._onResize) removeEventListener('resize', this._onResize);
    this._onResize = null;
  }

  _stats() {
    const pr = this.game.open.progress();
    this.stats.innerHTML = '';
    const mark = { stations: 'ring', jobs: 'dia', cards: 'tow' },
      short = { hoods: 'Neighbourhoods', stations: 'Subway', jobs: 'Jobs', cards: 'Postcards', pages: 'Pieces' };
    this.stats.append(
      h('b', {}, Math.round(pr.pct * 100) + '% of New York found'),
      h('div', {}, ...pr.rows.map((r) => h('span', {}, mark[r.key] ? h('i', { class: mark[r.key] }) : null, short[r.key] + ' ' + r.have + '/' + r.total))),
    );
  }

  // --- screen <-> world
  _sx(x) {
    return (x - this.cx) * this.zoom + this.W / 2;
  }
  _sy(z) {
    return (z - this.cz) * this.zoom + this.H / 2;
  }

  /** Everything that can be drawn as a symbol, with whether it is visible yet. */
  _items() {
    const g = this.game,
      o = g.open,
      d = g.save.data.world,
      out = [];
    for (const s of o.stations) if (d.stations[s.id]) out.push({ kind: 'station', x: s.x, z: s.z, ref: s, min: 0.12 });
    for (const j of o.jobs) if (d.hoods[j.hood.id]) out.push({ kind: 'job', x: j.x, z: j.z, ref: j, min: 0.1 });
    for (const l of LANDMARKS) out.push({ kind: 'card', x: l.x, z: l.z, ref: l, done: !!g.save.data.landmarks[l.id], min: 0.16 });
    // the hidden things you have found: perches on the towers, washing lines, climbs, crane cabs (src/game/game.js find)
    for (const f of Object.values(d.found || {}))
      out.push({ kind: 'found', sub: f[0], x: f[1], z: f[2], min: f[0] === 'perch' || f[0] === 'crane' ? 0.12 : 0.4 });
    return out;
  }

  /** A small glyph for something found: a crown, a line of washing, a ladder, a crane. */
  _found(c, sub, x, y) {
    c.lineWidth = 1.6;
    c.strokeStyle = C.dim;
    c.fillStyle = C.dim;
    c.beginPath();
    if (sub === 'perch') {
      c.moveTo(x - 5, y + 3);
      c.lineTo(x - 5, y - 3);
      c.lineTo(x - 2.5, y - 0.5);
      c.lineTo(x, y - 5);
      c.lineTo(x + 2.5, y - 0.5);
      c.lineTo(x + 5, y - 3);
      c.lineTo(x + 5, y + 3);
      c.closePath();
      c.fill();
      c.stroke();
    } else if (sub === 'line') {
      c.moveTo(x - 6, y - 3);
      c.quadraticCurveTo(x, y + 1, x + 6, y - 3);
      c.stroke();
      c.beginPath();
      c.rect(x - 3.5, y - 1.5, 2.6, 3.4);
      c.rect(x + 1, y - 1.5, 2.6, 3.4);
      c.fill();
      c.stroke();
    } else if (sub === 'crane') {
      c.moveTo(x - 1, y + 5);
      c.lineTo(x - 1, y - 4);
      c.lineTo(x - 6, y - 4);
      c.moveTo(x - 1, y - 4);
      c.lineTo(x + 6, y - 4);
      c.stroke();
    } else {
      // a climb: a ladder
      c.moveTo(x - 2.5, y + 5);
      c.lineTo(x - 2.5, y - 5);
      c.moveTo(x + 2.5, y + 5);
      c.lineTo(x + 2.5, y - 5);
      for (let k = -3; k <= 3; k += 3) {
        c.moveTo(x - 2.5, y + k);
        c.lineTo(x + 2.5, y + k);
      }
      c.stroke();
    }
  }

  draw() {
    if (!this.el) return;
    const cv = this.cv,
      c = this.ctx,
      g = this.game,
      o = g.open,
      d = g.save.data.world;
    const dpr = Math.min(window.devicePixelRatio || 1, 2),
      W = (this.W = cv.clientWidth),
      H = (this.H = cv.clientHeight);
    if (cv.width !== W * dpr) {
      cv.width = W * dpr;
      cv.height = H * dpr;
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = C.water;
    c.fillRect(0, 0, W, H);
    const z = this.zoom,
      b = this.base;
    c.imageSmoothingEnabled = true;
    c.drawImage(b, 0, 0, b.width, b.height, this._sx(this.x0), this._sy(this.z0), (b.width / SCALE) * z, (b.height / SCALE) * z);
    // the city you have seen is lit; the rest is dark until you have been there, and so is its name
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const p = g.player,
      px = this._sx(p.pos.x),
      py = this._sy(p.pos.z);
    for (const hd of o.hoods) {
      if (d.hoods[hd.id]) continue;
      c.fillStyle = C.unseen;
      for (const r of hd.rings) {
        c.beginPath();
        c.moveTo(this._sx(r[0]), this._sy(r[1]));
        for (let i = 2; i < r.length; i += 2) c.lineTo(this._sx(r[i]), this._sy(r[i + 1]));
        c.closePath();
        c.fill();
      }
    }
    if (z > 0.09)
      for (const hd of o.hoods) {
        const seen = !!d.hoods[hd.id];
        if (!seen && z < 0.16) continue;
        c.font = `700 ${Math.round(Math.max(13, Math.min(18, 11 + z * 14)))}px ${FONT}`;
        let ly = this._sy(hd.cz);
        const lx = this._sx(hd.cx),
          txt = seen ? hd.name : '?',
          tw = c.measureText(txt).width;
        // a name never prints over your own arrow: it steps down out of the way
        if (Math.abs(lx - px) < tw / 2 + 16 && Math.abs(ly - py) < 22) ly = py + 28;
        c.lineJoin = 'round';
        c.lineWidth = 4;
        c.strokeStyle = 'rgba(13,20,29,.85)';
        c.strokeText(txt, lx, ly);
        c.fillStyle = seen ? C.fg : C.dim;
        c.fillText(txt, lx, ly);
      }
    // symbols
    this.hit = [];
    for (const it of this._items()) {
      if (z < it.min) continue;
      const x = this._sx(it.x),
        y = this._sy(it.z);
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
      if (it.kind === 'found') {
        this._found(c, it.sub, x, y);
        continue;
      }
      const r = 7;
      c.lineWidth = 3;
      c.strokeStyle = C.water;
      c.beginPath();
      if (it.kind === 'job') {
        // to do: yellow.  Done: a white one with the medal's letter in it
        const m = (d.jobs[it.ref.id] || {}).medal || 0,
          q = r * (m ? 1.5 : 1.25);
        c.fillStyle = m ? '#c9d0db' : C.acc;
        c.moveTo(x, y - q);
        c.lineTo(x + q, y);
        c.lineTo(x, y + q);
        c.lineTo(x - q, y);
        c.closePath();
        c.stroke();
        c.fill();
        if (m && z > 0.2) {
          c.fillStyle = C.on;
          c.font = '800 10px ' + FONT;
          c.fillText(' BSG'[m], x, y + 0.5);
        }
      } else if (it.kind === 'station') {
        c.arc(x, y, r - 1, 0, 7);
        c.lineWidth = 7;
        c.stroke();
        c.fillStyle = C.water;
        c.fill();
        c.lineWidth = 3;
        c.strokeStyle = C.fg;
        c.stroke();
      } else if (it.kind === 'card') {
        // a little stepped tower for each landmark: teal until its postcard is yours
        c.fillStyle = it.done ? C.dim : C.go;
        c.moveTo(x - 6, y + 8);
        c.lineTo(x - 6, y - 1);
        c.lineTo(x - 3.5, y - 1);
        c.lineTo(x - 3.5, y - 6);
        c.lineTo(x - 1.2, y - 6);
        c.lineTo(x, y - 12);
        c.lineTo(x + 1.2, y - 6);
        c.lineTo(x + 3.5, y - 6);
        c.lineTo(x + 3.5, y - 1);
        c.lineTo(x + 6, y - 1);
        c.lineTo(x + 6, y + 8);
        c.closePath();
        c.stroke();
        c.fill();
      }
      this.hit.push({ it, x, y });
    }
    // a pinned waypoint
    if (o.waypoint) {
      const x = this._sx(o.waypoint.x),
        y = this._sy(o.waypoint.z);
      c.beginPath();
      c.arc(x, y, 9, 0, 7);
      c.lineWidth = 7;
      c.strokeStyle = C.water;
      c.stroke();
      c.fillStyle = C.acc;
      c.fill();
      c.beginPath();
      c.arc(x, y, 3.5, 0, 7);
      c.fillStyle = C.on;
      c.fill();
    }
    // you: an arrow in a yellow disc, turned the way you face
    c.save();
    c.translate(px, py);
    c.beginPath();
    c.arc(0, 0, 16, 0, 7);
    c.lineWidth = 6;
    c.strokeStyle = C.water;
    c.stroke();
    c.fillStyle = C.acc;
    c.fill();
    c.rotate(-p.heading);
    c.fillStyle = C.on;
    c.beginPath();
    c.moveTo(0, -10);
    c.lineTo(7, 7.5);
    c.lineTo(0, 3.5);
    c.lineTo(-7, 7.5);
    c.closePath();
    c.fill();
    c.restore();
  }

  _select(it, wx, wz) {
    const g = this.game,
      o = g.open,
      d = g.save.data.world,
      card = this.card;
    card.innerHTML = '';
    card.classList.remove('hide');
    const pin = (x, y, zz) =>
      h(
        'button',
        {
          class: 'btn g',
          onclick: () => {
            o.waypoint = { x, y, z: zz };
            g.audio.play('click', 0.6);
            g.closeMap();
          },
        },
        'Set waypoint',
      );
    if (!it) {
      card.append(
        h('h3', {}, g.world.streets.describe(wx, wz) || 'Open water'),
        h('div', { class: 's' }, (o.hoodAt(wx, wz) || { name: '' }).name),
        h('div', { class: 'btns' }, pin(wx, g.world.city.heightAt(wx, wz) + 2, wz)),
      );
      return;
    }
    const r = it.ref;
    if (it.kind === 'station')
      card.append(
        h('h3', {}, r.name),
        h('div', { class: 's' }, 'Subway · lines ' + r.routes),
        h(
          'div',
          { class: 'btns' },
          h(
            'button',
            {
              class: 'btn',
              disabled: g.run.state === 'call',
              onclick: () => {
                g.closeMap();
                o.travelTo(r);
              },
            },
            'Ride here',
          ),
          pin(r.x, 2, r.z),
        ),
      );
    else if (it.kind === 'job') {
      const rec = d.jobs[r.id];
      card.append(
        h('h3', {}, JOB_INFO[r.type].name),
        h(
          'div',
          { class: 's' },
          (r.where || r.hood.name) + ' · ' + (rec ? (rec.medal ? 'best: ' + MEDALS[rec.medal].toLowerCase() : 'not finished yet') : 'not tried yet'),
        ),
        JOB_INFO[r.type].train ? h('div', { class: 's' }, JOB_INFO[r.type].train) : null,
        h('div', { class: 'btns' }, pin(r.x, 2, r.z)),
      );
    } else if (it.kind === 'card')
      card.append(
        h('h3', {}, it.done ? r.name : 'Unknown landmark'),
        h('div', { class: 's' }, it.done ? r.fact : 'Swing close to it for its postcard'),
        h('div', { class: 'btns' }, pin(r.x, r.top + 2, r.z)),
      );
  }

  /** Redraws at most once per frame, however many pointer events arrive. */
  _queue() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      this.draw();
    });
  }

  _bind(cv) {
    const pts = new Map();
    let moved = 0,
      pinch = 0;
    cv.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) moved = 0;
      pinch = 0;
      try {
        cv.setPointerCapture(e.pointerId);
      } catch (_) {
        /* synthetic */
      }
    });
    cv.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      if (pts.size === 1) {
        const dx = e.clientX - p.x,
          dy = e.clientY - p.y;
        this.cx -= dx / this.zoom;
        this.cz -= dy / this.zoom;
        moved += Math.abs(dx) + Math.abs(dy);
      }
      p.x = e.clientX;
      p.y = e.clientY;
      if (pts.size === 2) {
        // pinch zooms about the point between the fingers, so what is under them stays under them
        const [a, b] = [...pts.values()],
          dist = Math.hypot(a.x - b.x, a.y - b.y);
        const r = cv.getBoundingClientRect(),
          mx = (a.x + b.x) / 2 - r.left,
          my = (a.y + b.y) / 2 - r.top;
        if (pinch) {
          const wx = (mx - this.W / 2) / this.zoom + this.cx,
            wz = (my - this.H / 2) / this.zoom + this.cz;
          this.zoom = Math.max(0.045, Math.min(2.5, this.zoom * (dist / pinch)));
          this.cx = wx - (mx - this.W / 2) / this.zoom;
          this.cz = wz - (my - this.H / 2) / this.zoom;
        }
        pinch = dist;
        moved += 10;
      }
      this._queue();
    });
    const up = (e) => {
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      pinch = 0;
      if (!p || moved > 8 || pts.size) return;
      const r = cv.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = e.clientY - r.top;
      let best = null,
        bd = 26;
      for (const hh of this.hit || []) {
        const dd = Math.hypot(hh.x - x, hh.y - y);
        if (dd < bd) {
          bd = dd;
          best = hh.it;
        }
      }
      this._select(best, (x - this.W / 2) / this.zoom + this.cx, (y - this.H / 2) / this.zoom + this.cz);
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', (e) => {
      pts.delete(e.pointerId);
      pinch = 0;
    });
    cv.addEventListener(
      'wheel',
      (e) => {
        const r = cv.getBoundingClientRect(),
          mx = e.clientX - r.left,
          my = e.clientY - r.top;
        const wx = (mx - this.W / 2) / this.zoom + this.cx,
          wz = (my - this.H / 2) / this.zoom + this.cz;
        this.zoom = Math.max(0.045, Math.min(2.5, this.zoom * (e.deltaY < 0 ? 1.15 : 0.87)));
        this.cx = wx - (mx - this.W / 2) / this.zoom;
        this.cz = wz - (my - this.H / 2) / this.zoom;
        this._queue();
        e.preventDefault();
      },
      { passive: false },
    );
    this._onResize = () => this._queue();
    addEventListener('resize', this._onResize);
  }
}
