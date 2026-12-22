// The Courier tab: who is on the line tonight, and what they carry.  The courier stands behind it, and everything is
// chosen the same way: a strip of round marks to pick from, the one picked described above it, and a button only when
// there is something to pay for.  What is yours goes on as you pick it; what is not can be tried on, and comes off
// again when you leave (leaveCourier).
import { h } from './hud.js';
import { icon } from './icons.js';
import { bullet, face, segments, tips, DISTRICT, DISTRICT_NAME } from './bits.js';
import { CREW, CREW_HINT, CREW_PERK, CREW_PRICE } from '../player/crew.js';
import { CHARMS, LINES } from '../game/keepsakes.js';
import { REGULARS } from '../game/customers.js';
import { TOOLS } from '../game/gear.js';
import { ownedTools } from '../game/campaign.js';
import { wonPlates, applyPlate } from '../game/plates.js';
import { MEDIA } from '../world/media.js';

const cap = (t) => t[0].toUpperCase() + t.slice(1);
const swatch = (css) => h('span', { class: 'ln', style: 'background:' + css });

/** Puts back whatever was only being tried on. */
export function leaveCourier(m) {
  const d = m.save.data,
    av = m.game.avatar;
  if (av.suitId !== d.suit) av.setSuit(d.suit);
  if (av.line !== (d.line || '')) av.setLine(d.line);
  m.picked = null;
}

/** What each part of the page offers: [{ id, name, mark, own, on, words, price, from }]. */
const VIEWS = {
  crew(m) {
    const d = m.save.data;
    return Object.entries(CREW).map(([id, c]) => ({
      id,
      name: c.name,
      mark: () => face(id),
      own: !!d.suits[id],
      on: d.suit === id,
      words: [h('b', {}, CREW_PERK[id].name), '. ' + CREW_PERK[id].desc + '.'],
      price: CREW_PRICE[id] || 0,
      from: CREW_HINT[id] ? CREW_HINT[id] + ', or hire them now.' : 'Locked',
      buy: 'Hire',
      keep: () => (d.suits[id] = 1),
      wear: () => (d.suit = id),
      show: () => m.game.avatar.setSuit(id),
    }));
  },
  charms(m) {
    return keeps(
      m,
      CHARMS,
      'charm',
      (k) => bullet(k.glyph),
      (k) => [k.plus + ', but ' + k.minus + '.'],
    );
  },
  lines(m) {
    const d = m.save.data,
      c = CREW[d.suit];
    return [
      {
        id: '',
        name: 'House line',
        mark: () => swatch(c.rope),
        own: true,
        on: !d.line,
        words: [c.name + '’s own.'],
        wear: () => (d.line = ''),
        show: () => m.game.avatar.setLine(''),
      },
      ...keeps(
        m,
        LINES,
        'line',
        (k) => swatch(k.css),
        () => ['Only for looks. Every line goes gold when it is time to let go.'],
      ),
    ];
  },
  tools(m) {
    const owned = new Set(ownedTools(m.save).map((t) => t.id));
    return TOOLS.map((t) => ({
      id: t.id,
      name: t.name,
      mark: () => bullet(t.glyph),
      own: owned.has(t.id),
      on: owned.has(t.id), // a tool that is yours is always with you
      words: [t.desc],
      from: 'Free ' + DISTRICT_NAME[t.district] + ' and it is yours.',
    }));
  },
  plates(m) {
    const d = m.save.data;
    const wear = (id) => () => {
      d.plate = id;
      applyPlate(m.game);
    };
    return [
      { id: '', name: 'Comic', mark: () => swatch('#f6ead0'), own: true, on: !d.plate, words: ['The way everybody starts.'], wear: wear('') },
      ...wonPlates(m.save).map((p) => ({
        id: p.id,
        name: p.plate,
        mark: () => swatch('linear-gradient(90deg,' + p.spots.map((c, i) => c + ' ' + i * 33.4 + '% ' + (i + 1) * 33.4 + '%').join(',') + ')'),
        own: true,
        on: d.plate === p.id,
        words: ['Your courier printed the way ' + DISTRICT_NAME[p.district] + ' is, wherever they swing. Won from ' + cap(p.rival.toLowerCase()) + '.'],
        wear: wear(p.id),
      })),
    ];
  },
};
/** Charms and lines: from a regular who has told their whole story, or from the shop (src/game/keepsakes.js). */
function keeps(m, all, slot, mark, words) {
  const d = m.save.data;
  return all.map((k) => {
    const r = k.from && REGULARS[k.from],
      told = r ? Math.min(r.beats.length, d.regulars?.[k.from] || 0) : 0;
    return {
      id: k.id,
      name: k.name,
      mark: () => mark(k),
      own: !!d.keeps[k.id],
      on: d[slot] === k.id,
      words: words(k),
      price: k.price,
      from: r
        ? r.name +
          ' in ' +
          DISTRICT[r.district] +
          ' gives you theirs once you know their story' +
          (told ? ' (' + told + ' of ' + r.beats.length + ' told).' : '.')
        : 'From the shop on Canal Street.',
      buy: 'Buy',
      keep: () => (d.keeps[k.id] = 1),
      wear: () => (d[slot] = k.id),
      off: slot === 'charm' ? () => (d.charm = '') : null,
      show: slot === 'line' ? () => m.game.avatar.setLine(k.id) : null,
    };
  });
}

export function courierTab(m, body) {
  const d = m.save.data,
    g = m.game,
    plates = d.settings.media !== false && wonPlates(m.save).length > 0;
  if (!VIEWS[m.view] || (m.view === 'plates' && !plates)) m.view = 'crew';
  const items = VIEWS[m.view](m);
  const it = items.find((i) => i.id === m.picked) || items.find((i) => i.on) || items[0];
  const pick = (i) => {
    m.picked = i.id;
    if (i.show) i.show();
    if (i.own && i.wear && !i.on) {
      i.wear();
      m.save.commit();
    }
    g.audio.play(i.own && i.wear ? 'equip' : 'tab', 0.6);
    m.showHub();
  };
  // under the words: what it takes to have it, or a way to take a charm off; nothing at all when there is nothing to do
  let act = null;
  if (!it.own && it.price) {
    const can = d.coins >= it.price;
    act = h(
      'button',
      {
        class: 'btn',
        disabled: !can,
        onclick: () => {
          m.save.addCoins(-it.price);
          it.keep();
          it.wear();
          m.save.commit();
          g.audio.play('upgrade');
          m.showHub();
        },
      },
      h('span', {}, it.buy + ' · ', ...tips(it.price)),
    );
  } else if (it.own && it.on && it.off)
    act = h('button', { class: 'btn g', onclick: m.click(() => (it.off(), m.save.commit(), m.showHub()), 'back') }, 'Take off');
  const strip = h(
    'div',
    { class: 'picks' },
    ...items.map((i) =>
      h(
        'button',
        {
          class: 'pick' + (i === it ? ' on' : '') + (i.own ? '' : ' lock') + (i.on && i.wear ? ' worn' : ''),
          'aria-label': i.name + (i.own ? (i.on ? ', on' : '') : ', locked'),
          'aria-pressed': String(i === it),
          onclick: () => pick(i),
        },
        i.mark(),
      ),
    ),
  );
  body.classList.add('courier');
  body.append(
    h(
      'div',
      { class: 'detail' },
      h('h2', {}, it.name, it.own ? null : icon('lock')),
      h('div', { class: 's' }, ...it.words, it.own ? null : h('div', { class: 'from' }, it.from)),
      act,
    ),
    strip,
    segments([['crew', 'Crew'], ['charms', 'Charms'], ['lines', 'Lines'], ['tools', 'Tools'], ...(plates ? [['plates', 'Prints']] : [])], m.view, (v) => {
      leaveCourier(m);
      m.view = v;
      g.audio.play('tab', 0.6);
      m.showHub();
    }),
  );
  const on = strip.querySelector('.on');
  if (on) strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
}
