// The city map: the whole island on one sheet, with everything found so far.
// Drag to pan, pinch or use the buttons to zoom, tap a symbol for details.
// Discovered subway stations are fast-travel points; tap anywhere else to pin a waypoint.
import { h } from './hud.js';
import { icon } from './icons.js';
import { JOB_INFO, MEDALS } from '../game/openworld.js';
import { LANDMARKS } from '../game/landmarks.js';

const SCALE = 0.17; // base sheet: pixels per metre (about 4 Mpx for the island; it is scaled up smoothly when zoomed in)
const C = {
  water: '#9fd0d8',
  land: '#f6ead0',
  park: '#b9d7a2',
  street: '#e2cfa6',
  ave: '#cfb487',
  ink: '#161c36',
  red: '#e8452c',
  gold: '#f5b83d',
  teal: '#1f9c96',
  mint: '#3fae78',
};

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

  /** The printed sheet (land, parks, streets, neighbourhood names) is drawn once and reused. */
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
    // the rivers print as rows of short wave dashes, like the water in the city itself
    c.strokeStyle = 'rgba(22,28,54,.16)';
    c.lineWidth = 1.6;
    c.lineCap = 'round';
    let sd = 7;
    const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let y = 6; y < cv.height; y += 13) {
      c.beginPath();
      for (let x = (y * 7) % 23; x < cv.width; x += 18 + rnd() * 26) {
        c.moveTo(x, y);
        c.lineTo(x + 7 + rnd() * 6, y);
      }
      c.stroke();
    }
    c.setTransform(SCALE, 0, 0, SCALE, -this.x0 * SCALE, -this.z0 * SCALE);
    const poly = (p) => {
      c.beginPath();
      c.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
      c.closePath();
    };
    for (const l of w.meta.land) {
      poly(l.p);
      c.fillStyle = l.m ? C.land : '#d5dcc9';
      c.fill();
      if (l.m) {
        c.strokeStyle = C.ink;
        c.lineWidth = 6;
        c.stroke();
      }
    }
    // parks: flat green with a stipple of darker dots
    const dots = document.createElement('canvas');
    dots.width = dots.height = 10;
    const dc = dots.getContext('2d');
    dc.fillStyle = C.park;
    dc.fillRect(0, 0, 10, 10);
    dc.fillStyle = '#8fbc7e';
    dc.beginPath();
    dc.arc(3, 3, 1.3, 0, 7);
    dc.arc(8, 8, 1.3, 0, 7);
    dc.fill();
    const pat = c.createPattern(dots, 'repeat');
    pat.setTransform(new DOMMatrix().scale(1 / SCALE));
    c.fillStyle = pat;
    for (const k of w.meta.parks) {
      poly(k.p);
      c.fill();
    }
    c.strokeStyle = 'rgba(22,28,54,.5)';
    c.lineWidth = 3;
    for (const k of w.meta.parks) {
      poly(k.p);
      c.stroke();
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
    // the bridges, as inked lines out over the water
    c.strokeStyle = 'rgba(22,28,54,.55)';
    c.lineWidth = 7;
    for (const s of w.streets.segs) if (s.type === 3 && /Bridge/i.test(s.name || '')) line(s);
    // neighbourhood boundaries and names
    c.setLineDash([26, 22]);
    c.strokeStyle = 'rgba(22,28,54,.45)';
    c.lineWidth = 5;
    for (const hd of this.game.open.hoods)
      for (const r of hd.rings) {
        poly(r);
        c.stroke();
      }
    c.setLineDash([]);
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
            h('span', { style: 'font:400 30px Letter,sans-serif;line-height:.6' }, '–'),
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
        this.card,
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
    const sw = { hoods: C.land, stations: C.mint, parcels: C.gold, summits: C.gold, jobs: C.teal, cards: C.red, pages: '#ff3ea5' };
    this.stats.append(
      h('b', {}, 'New York · ' + Math.round(pr.pct * 100) + '% explored'),
      ...pr.rows.map((r) =>
        h(
          'span',
          {},
          h('i', {
            style:
              'background:' +
              sw[r.key] +
              (r.key === 'jobs'
                ? ';transform:rotate(45deg) scale(.85)'
                : r.key === 'summits'
                  ? ';clip-path:polygon(50% 0,100% 100%,0 100%)'
                  : r.key === 'stations' || r.key === 'parcels'
                    ? ';border-radius:50%'
                    : ''),
          }),
          r.label + ' ' + r.have + '/' + r.total,
        ),
      ),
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
    for (const s of o.summits) out.push({ kind: 'summit', x: s.x, z: s.z, ref: s, done: !!d.summits[s.id], min: 0.07 });
    for (const q of o.parcels) if (!d.parcels[q.id] && d.hoods[q.hood.id]) out.push({ kind: 'parcel', x: q.x, z: q.z, ref: q, min: 0.3 });
    for (const l of LANDMARKS) out.push({ kind: 'card', x: l.x, z: l.z, ref: l, done: !!g.save.data.landmarks[l.id], min: 0.16 });
    // the hidden things you have found: perches on the towers, washing lines, climbs, crane cabs (src/game/game.js find)
    for (const f of Object.values(d.found || {}))
      out.push({ kind: 'found', sub: f[0], x: f[1], z: f[2], min: f[0] === 'perch' || f[0] === 'crane' ? 0.12 : 0.4 });
    return out;
  }

  /** A small inked glyph for something found: a crown, a line of washing, a ladder, a crane. */
  _found(c, sub, x, y) {
    c.lineWidth = 1.6;
    c.strokeStyle = C.ink;
    c.fillStyle = '#fff';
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
    // a zine's printed map: the water a screen of ink lines, the unexplored city cross-hatched, names lettered by hand
    if (!this.pats) {
      const mk = (draw) => {
        const t = document.createElement('canvas');
        t.width = t.height = 12;
        draw(t.getContext('2d'));
        return c.createPattern(t, 'repeat');
      };
      this.pats = {
        water: mk((t) => {
          t.fillStyle = C.water;
          t.fillRect(0, 0, 12, 12);
          t.strokeStyle = 'rgba(22,28,54,.16)';
          t.lineWidth = 1.2;
          t.beginPath();
          t.moveTo(0, 12);
          t.lineTo(12, 0);
          t.stroke();
        }),
        unseen: mk((t) => {
          t.fillStyle = 'rgba(22,28,54,.14)';
          t.fillRect(0, 0, 12, 12);
          t.strokeStyle = 'rgba(22,28,54,.34)';
          t.lineWidth = 1.1;
          t.beginPath();
          t.moveTo(0, 0);
          t.lineTo(12, 12);
          t.moveTo(0, 12);
          t.lineTo(12, 0);
          t.stroke();
        }),
      };
    }
    c.fillStyle = this.pats.water;
    c.fillRect(0, 0, W, H);
    const z = this.zoom,
      b = this.base;
    c.imageSmoothingEnabled = true;
    c.drawImage(b, 0, 0, b.width, b.height, this._sx(this.x0), this._sy(this.z0), (b.width / SCALE) * z, (b.height / SCALE) * z);
    // the city you have seen is clean paper; the rest is under a cross-hatched grey screen.  Names appear once visited.
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const p = g.player,
      px = this._sx(p.pos.x),
      py = this._sy(p.pos.z);
    for (const hd of o.hoods) {
      if (d.hoods[hd.id]) continue;
      c.fillStyle = this.pats.unseen;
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
        c.font = `400 ${Math.round(Math.max(13, Math.min(21, 12 + z * 17)))}px Letter, Impact, sans-serif`;
        let lx = this._sx(hd.cx),
          ly = this._sy(hd.cz);
        const txt = seen ? hd.name.toUpperCase() : '?',
          tw = c.measureText(txt).width;
        // a name never prints over your own arrow: it steps down out of the way
        if (Math.abs(lx - px) < tw / 2 + 16 && Math.abs(ly - py) < 22) ly = py + 28;
        c.lineJoin = 'round';
        c.lineWidth = 4.5;
        c.strokeStyle = seen ? C.land : C.ink;
        c.strokeText(txt, lx, ly);
        c.fillStyle = seen ? C.ink : C.land;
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
      const r = it.kind === 'parcel' ? 3.5 : 7;
      c.lineWidth = 2;
      c.strokeStyle = C.ink;
      c.beginPath();
      if (it.kind === 'job') {
        const m = (d.jobs[it.ref.id] || {}).medal || 0;
        c.fillStyle = m === 3 ? C.gold : m === 2 ? '#cfd3dc' : m === 1 ? '#c9874a' : C.teal;
        const q = r * 1.3;
        c.moveTo(x, y - q);
        c.lineTo(x + q, y);
        c.lineTo(x, y + q);
        c.lineTo(x - q, y);
        c.closePath();
      } else if (it.kind === 'summit') {
        c.fillStyle = it.done ? '#fff' : C.gold;
        c.moveTo(x, y - r - 2);
        c.lineTo(x + r, y + r - 1);
        c.lineTo(x - r, y + r - 1);
        c.closePath();
      } else if (it.kind === 'station') {
        c.fillStyle = C.mint;
        c.arc(x, y, r, 0, 7);
      } else if (it.kind === 'card') {
        // a little stepped-tower pictogram for each landmark
        c.fillStyle = it.done ? '#fff' : C.red;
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
      } else {
        c.fillStyle = C.gold;
        c.arc(x, y, r, 0, 7);
      }
      c.fill();
      c.stroke();
      if (it.kind === 'station' && z > 0.5) {
        c.fillStyle = C.ink;
        c.font = '700 9px Jup, sans-serif';
        c.fillText('M', x, y + 0.5);
      }
      // medals carry a letter too, so they never rely on telling gold, silver and bronze apart
      if (it.kind === 'job' && z > 0.5) {
        const m = (d.jobs[it.ref.id] || {}).medal || 0;
        if (m) {
          c.fillStyle = C.ink;
          c.font = '700 9px Jup, sans-serif';
          c.fillText(' BSG'[m], x, y + 0.5);
        }
      }
      if (it.kind !== 'parcel') this.hit.push({ it, x, y });
    }
    // compass rose to true north (the street grid is rotated 29 degrees)
    c.save();
    c.translate(34, H - 160);
    c.rotate(-g.world.gridRot);
    c.fillStyle = C.land;
    c.strokeStyle = C.ink;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, 20, 0, 7);
    c.fill();
    c.stroke();
    c.fillStyle = C.red;
    c.beginPath();
    c.moveTo(0, -17);
    c.lineTo(6, 0);
    c.lineTo(-6, 0);
    c.closePath();
    c.fill();
    c.fillStyle = C.ink;
    c.beginPath();
    c.moveTo(0, 17);
    c.lineTo(6, 0);
    c.lineTo(-6, 0);
    c.closePath();
    c.fill();
    c.font = '400 14px Letter, Impact, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('N', 0, -28);
    c.restore();
    // pinned waypoint and the hero
    if (o.waypoint) {
      const x = this._sx(o.waypoint.x),
        y = this._sy(o.waypoint.z);
      c.strokeStyle = C.ink;
      c.lineWidth = 3;
      c.fillStyle = C.land;
      c.beginPath();
      c.arc(x, y, 9, 0, 7);
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(x, y, 3, 0, 7);
      c.fillStyle = C.ink;
      c.fill();
    }
    // you: a red arrow on a paper disc with an ink ring, so it reads on any part of the sheet
    c.save();
    c.translate(px, py);
    c.fillStyle = C.land;
    c.strokeStyle = C.ink;
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(0, 0, 17, 0, 7);
    c.fill();
    c.stroke();
    c.rotate(-p.heading);
    c.fillStyle = C.red;
    c.strokeStyle = C.ink;
    c.lineWidth = 2;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(0, -12);
    c.lineTo(8.5, 9);
    c.lineTo(0, 4);
    c.lineTo(-8.5, 9);
    c.closePath();
    c.fill();
    c.stroke();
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
          class: 'btn sm g',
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
        h('div', { class: 'btnrow' }, pin(wx, g.world.city.heightAt(wx, wz) + 2, wz)),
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
          { class: 'btnrow' },
          h(
            'button',
            {
              class: 'btn sm',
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
        h('div', { class: 's' }, (r.where || r.hood.name) + ' · ' + (rec ? 'best: ' + MEDALS[rec.medal] : 'not attempted')),
        JOB_INFO[r.type].train ? h('div', { class: 's' }, JOB_INFO[r.type].train) : null,
        h('div', { class: 'btnrow' }, pin(r.x, 2, r.z)),
      );
    } else if (it.kind === 'summit')
      card.append(
        h('h3', {}, r.name),
        h('div', { class: 's' }, 'Summit · ' + Math.round(r.y * 3.281) + ' ft' + (it.done ? ' · climbed' : '')),
        h('div', { class: 'btnrow' }, pin(r.x, r.y + 2, r.z)),
      );
    else if (it.kind === 'card')
      card.append(
        h('h3', {}, it.done ? r.name : 'Unknown landmark'),
        h('div', { class: 's' }, it.done ? r.fact : 'Swing close to collect its postcard'),
        h('div', { class: 'btnrow' }, pin(r.x, r.top + 2, r.z)),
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
