// The City tab: how much of New York has been found.  Its front page is one figure and six districts; a district's page
// has its postcards, its sets of pieces and its rival.  What has been found is listed; what has not is only counted, by
// neighbourhood, so a page gets longer as it is earned and not before.
import { h } from './hud.js';
import { icon } from './icons.js';
import { bullet, facts, head, list, row, section, stars, DISTRICT_NAME } from './bits.js';
import { LANDMARKS } from '../game/landmarks.js';
import { MEDIA } from '../world/media.js';
import { OBJECTS } from '../game/portfolio.js';
import { RIVALS, REMATCH_TIERS } from '../game/rival.js';
import { applyPlate } from '../game/plates.js';
import { ORDER, district, isFreed, raid } from '../game/campaign.js';
import { fmtTime } from '../core/util.js';

const cap = (t) => t[0].toUpperCase() + t.slice(1).toLowerCase();

/** What is found and what there is to find in a district: { cards, sets, have, total }. */
function count(m, mi, pf) {
  const cards = LANDMARKS.filter((l) => l.district === MEDIA[mi].district),
    sets = m.game.open.mediaOn ? pf.sets.filter((s) => s.mi === mi) : [],
    got = cards.filter((l) => m.save.data.landmarks[l.id]).length;
  return { cards, sets, got, have: sets.reduce((a, s) => a + s.have, got), total: sets.reduce((a, s) => a + s.all.length, cards.length) };
}
/** Which page of the tab is open: its title, or '' for the front page. */
export const cityPage = (m) => (m.album === 'covers' ? 'Covers' : m.folio != null ? DISTRICT_NAME[MEDIA[m.folio].district] : '');

export function cityTab(m, body) {
  if (m.album === 'covers') return covers(m, body);
  const pf = m.game.open.portfolio();
  if (m.folio != null) return page(m, body, m.folio, pf);
  const pr = m.game.open.progress(),
    shots = m.save.data.world.covers || [];
  const open = (fn) => m.click(() => (fn(), m.showHub()), 'tab');
  const bad = raid(m.save);
  body.append(
    h('div', { class: 'big' }, Math.round(pr.pct * 100) + '%', h('small', {}, 'of New York found')),
    h('div', { class: 'found' }, ...facts(pr.rows.map((r) => [r.label, r.have + ' / ' + r.total]))),
    list(
      ...ORDER.map((id) => {
        const mi = MEDIA.findIndex((q) => q.district === id),
          n = count(m, mi, pf),
          rec = district(m.save, id);
        return row({
          n: DISTRICT_NAME[id],
          d: bad && bad.id === id ? 'Raided' : isFreed(m.save, id) ? ['Free ', rec.stars ? stars(rec.stars) : ''] : 'Held by Halcyon',
          v: n.have + ' / ' + n.total,
          bar: n.have / n.total,
          onclick: open(() => (m.folio = mi)),
        });
      }),
    ),
    section('Covers'),
    list(
      row({
        mark: bullet('crowns'),
        n: shots.length ? shots.length + ' of 6 covers' : 'No covers yet',
        d: 'Land a chain of four on a crown at sunset',
        onclick: shots.length ? open(() => (m.album = 'covers')) : null,
      }),
    ),
  );
}

/** The covers: frames taken when a chain of four or more ended on a crown at golden hour or sunset. */
function covers(m, body) {
  body.append(
    h(
      'div',
      { class: 'lede' },
      'Land a chain of four or more on top of a crown at golden hour or sunset, and that frame is kept. The latest six stay on this device.',
    ),
    h(
      'div',
      { class: 'grid covers' },
      ...[...(m.save.data.world.covers || [])]
        .reverse()
        .map((c) => h('div', { class: 'pc cover' }, h('img', { src: c.img, alt: c.caption, loading: 'lazy' }), h('div', { class: 'f' }, c.caption))),
    ),
  );
}

/** "3 in SoHo, 2 in Tribeca": where the ones not found yet are. */
function left(list) {
  const by = new Map();
  for (const n of list) by.set(n, (by.get(n) || 0) + 1);
  return list.length
    ? h(
        'div',
        { class: 'left' },
        list.length +
          ' to find: ' +
          [...by]
            .sort((a, b) => b[1] - a[1])
            .map(([n, k]) => (k > 1 ? k + ' in ' : '') + n)
            .join(', '),
      )
    : null;
}

/** One district: what stands in it, what is hidden in it, who races for it. */
function page(m, body, mi, pf) {
  const g = m.game,
    d = m.save.data,
    media = g.open.mediaOn,
    q = MEDIA[mi],
    n = count(m, mi, pf),
    got = d.world.pages || {};
  const el = h(
    'div',
    { class: 'folio', 'data-id': q.id },
    h(
      'div',
      { class: 'fh lede' },
      n.got + ' of ' + n.cards.length + ' postcards' + (media ? ' · ' + (n.have - n.got) + ' of ' + (n.total - n.cards.length) + ' pieces' : ''),
    ),
  );
  el.append(
    h('div', { class: 'fs' }, h('span', { class: 'grow' }, 'Postcards'), h('b', {}, n.got + ' / ' + n.cards.length)),
    h(
      'div',
      { class: 'grid' },
      ...n.cards.filter((l) => d.landmarks[l.id]).map((l) => h('div', { class: 'pc' }, h('div', { class: 'n' }, l.name), h('div', { class: 'f' }, l.fact))),
      left(n.cards.filter((l) => !d.landmarks[l.id]).map((l) => (g.open.hoodAt(l.x, l.z) || {}).name || DISTRICT_NAME[q.district])),
    ),
  );
  if (media) {
    const main = n.sets.find((s) => s.main);
    for (const s of n.sets) el.append(...set(m, s, got));
    const more = [];
    // what the main set earns: the view behind the menus, printed in this district's medium
    if (main) {
      const won = pf.covers.has(q.id),
        on = d.cover === q.id;
      more.push(
        row({
          mark: bullet('cards', won ? 'go' : ''),
          n: q.plate + ' cover',
          d: won ? (on ? 'On the menu now. Tap to take it off' : 'Tap to print the menu’s view in it') : 'For the whole of ' + OBJECTS[q.id].toLowerCase(),
          onclick: won
            ? m.click(() => {
                d.cover = on ? '' : q.id;
                m.save.commit();
                m.showHub();
              }, 'tab')
            : null,
        }),
      );
      more.at(-1).classList.add('fx');
    }
    // the district's rival: how you stand, and the print their defeat wins
    if (RIVALS[q.id]) {
      const r = d.rivals[q.id] || {},
        t = Math.min(r.wins || 0, REMATCH_TIERS),
        won = !!d.plates[q.id],
        on = d.plate === q.id;
      const says = !r.wins
        ? cap(q.rival) + ' ' + RIVALS[q.id].blurb + '.' + (r.runs ? ' ' + r.runs + (r.runs > 1 ? ' races' : ' race') + ' lost so far.' : '')
        : 'Beaten ' +
          (r.wins > 1 ? r.wins + ' times' : 'once') +
          ', best ' +
          fmtTime(r.best || 0) +
          (r.top ? ', at full pace' : '. Rematch ' + t + ' of ' + REMATCH_TIERS + ' is faster');
      more.push(
        row({
          mark: bullet('chase', won ? 'go' : ''),
          n: cap(q.rival),
          d: says + (won ? (on ? ' · wearing the ' : ' · tap to wear the ') + q.plate.toLowerCase() + ' print' : ''),
          onclick: won
            ? m.click(() => {
                d.plate = on ? '' : q.id;
                m.save.commit();
                applyPlate(g);
                m.showHub();
              }, 'tab')
            : null,
        }),
      );
      more.at(-1).classList.add('fr');
    }
    el.append(h('div', { class: 'fs' }, h('span', { class: 'grow' }, 'To win')), list(...more));
  }
  body.append(el);
}

/** One set: how much of it is found, each piece that is, and a way to read it once it is whole. */
function set(m, s, got) {
  const whole = s.all.length > 0 && s.have === s.all.length,
    object = OBJECTS[MEDIA[s.mi].id].toLowerCase();
  const out = [
    h('div', { class: 'fs' }, h('span', { class: 'grow' }, s.name), h('b', {}, s.have + ' / ' + s.all.length)),
    h('div', { class: 'bar' }, h('i', { style: 'width:' + (100 * s.have) / (s.all.length || 1) + '%' })),
  ];
  // the neon letters are one sign: each letter found is lit
  if (s.phrase) {
    let i = 0;
    out.push(
      h(
        'div',
        { class: 'pf-sign' + (whole ? ' lit' : '') },
        ...s.phrase.split(' ').map((w) =>
          h(
            'span',
            { class: 'w' },
            ...[...w].map(() => {
              const q = s.all[i++];
              return h('b', { class: q && got[q.id] ? 'on' : '' }, q ? q.ch : '·');
            }),
          ),
        ),
      ),
    );
  }
  if (s.main && whole)
    out.push(h('button', { class: 'btn g read', style: 'margin-bottom:12px', onclick: m.click(() => reader(m, s, 0), 'tab') }, 'Read ' + object));
  const have = s.all.filter((q) => got[q.id]),
    rest = left(s.all.filter((q) => !got[q.id]).map((q) => q.hood.name));
  out.push(
    h(
      'div',
      { class: 'grid pf' },
      ...have.map((q) =>
        h(
          'div',
          { class: 'pc' },
          h('div', { class: 'n' }, q.title),
          h('div', { class: 'f' }, (q.title.startsWith(tag(s, q) + ' ·') ? '' : tag(s, q) + ' · ') + q.hood.name),
        ),
      ),
      rest,
    ),
  );
  return out;
}
const tag = (s, q) => (s.tag ? s.tag(q) : (s.kind === 'zine' ? 'p. ' : 'no. ') + q.n);

/** A finished main set, read a piece at a time: each piece as it is printed in the city, with its title. */
function reader(m, s, i) {
  const q = s.all[i],
    kind = m.game.entities.pickupKinds[q.kind],
    art = h('canvas', { class: 'art', width: 10, height: 10 }),
    src = kind && kind[1].map && kind[1].map.image;
  if (src) {
    art.width = src.width;
    art.height = src.height;
    art.getContext('2d').drawImage(src, 0, 0);
  }
  const go = (k) => m.click(() => reader(m, s, (k + s.all.length) % s.all.length), 'tab');
  m._overlay(
    'page',
    head(s.name, { back: m.click(() => m.closeOverlay(), 'back') }),
    h(
      'div',
      { class: 'reader' },
      h('div', { class: 'k' }, i + 1 + ' of ' + s.all.length),
      art,
      h('h3', {}, q.title),
      h('div', { class: 's' }, tag(s, q) + ' · ' + q.hood.name),
    ),
    h(
      'div',
      { class: 'foot even' },
      h('button', { class: 'btn g', 'aria-label': 'Previous', onclick: go(i - 1) }, icon('left')),
      h('button', { class: 'btn g', 'aria-label': 'Next', onclick: go(i + 1) }, icon('right')),
    ),
  );
}
