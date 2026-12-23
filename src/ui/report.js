// The shift report: what it paid, how it went as a line of stops, what it changed.  The rest is folded up under
// Details.
import { h } from './hud.js';
import { icon } from './icons.js';
import { bullet, face, facts, list, row, stars, tips, DISTRICT_NAME } from './bits.js';
import { shareShift } from './sharecard.js';
import { CREW } from '../player/crew.js';
import { isCharm } from '../game/keepsakes.js';
import { ORDER, district, isFreed, raid, ranked, showdownReady, rulesOf, rulesOffered, chooseRule, RANK, TERMS } from '../game/campaign.js';
import { STREETS } from '../game/dispatch.js';

/** A district's rule, or what has been made harder there, by its key: { name, text }. */
const ruleOf = (k) => TERMS[k] || STREETS[k];
/** What a handicap puts on the pay. */
export const morePay = (k) => '+' + Math.round(TERMS[k].pay * 100) + '% pay';
import { RULE_ICON } from './menus.js';
import { PACKAGES } from '../game/packages.js';
import { fmtNum } from '../core/util.js';

/** Something won: [its mark, what it is, a line about it]. */
const won = (u) =>
  ({
    level: () => [bullet('level', 'acc'), 'Courier level ' + u.level, 'New mods come with it'],
    mod: () => [bullet(u.mod.glyph), u.mod.name, 'New mod in the pool'],
    gear: () => [bullet(u.gear.glyph, 'go'), u.gear.name, u.gear.desc],
    suit: () => [face(u.suit), CREW[u.suit].name, 'Joins the crew'],
    tips: () => [bullet('coin'), u.n + ' tips', 'For reaching level ' + u.level],
    keep: () => [bullet(isCharm(u.keep) ? u.keep.glyph : 'swing', 'go'), u.keep.name, 'A keepsake from ' + u.who],
    district: () => [bullet('shift', 'go'), DISTRICT_NAME[u.id], 'District open'],
  })[u.type]?.() || [bullet('cards', 'go'), DISTRICT_NAME[u.district], 'Every postcard found'];

/** Levels reached, all in one row with what came of them: it is the next race for the district that wants reading, not a list. */
const levelled = (all) => {
  const levels = all.filter((u) => u.type === 'level'),
    mods = all.filter((u) => u.type === 'mod'),
    paid = all.filter((u) => u.type === 'tips').reduce((n, u) => n + u.n, 0);
  if (!levels.length) return null;
  const names = mods.map((u) => u.mod.name),
    says = [
      names.length
        ? 'New mod' +
          (names.length > 1 ? 's' : '') +
          ': ' +
          (names.length > 3 ? names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more' : names.join(', '))
        : '',
      paid ? fmtNum(paid) + ' tips' : '',
    ].filter(Boolean);
  return row({
    mark: bullet('level', 'acc'),
    n: 'Courier level ' + Math.max(...levels.map((u) => u.level)),
    d: says.join(' · ') || 'One step nearer the next mod',
  });
};

/** Share: the shift as a picture and a line of text (src/ui/sharecard.js), through the phone's own share sheet. */
function shareButton(m, r) {
  let busy = false;
  const b = h('button', { class: 'btn g' }, 'Share');
  b.onclick = m.click(async () => {
    if (busy) return;
    busy = true;
    const how = await shareShift(r, m.game.snaps || []).catch(() => '');
    if (how && how !== 'shared') {
      b.textContent = how === 'saved' ? 'Saved' : 'Copied';
      setTimeout(() => (b.textContent = 'Share'), 2200);
    }
    busy = false;
  }, 'tab');
  return b;
}

/**
 * How a district is flown from now on: one of two rules, or past the last of those one of two handicaps, to be picked by
 * whoever has just beaten its flagship again.  In
 * the shift report, and on the district's page for as long as it has not been picked.  `then`: once one is.
 */
export function rulePick(m, id, then) {
  const rank = district(m.save, id).rank || 0,
    hard = rank > RANK.max,
    was = rulesOf(m.save, id)
      .slice(1)
      .filter((k) => STREETS[k]), // (from rank four the last one stays)
    until = ', until its next rank.';
  const pick = h(
    'div',
    { class: 'rules', role: 'group', 'aria-label': hard ? 'Pick a handicap' : 'Pick a rule' },
    h('h3', {}, hard ? 'Win a handicap' : 'Pick a rule for ' + ranked(DISTRICT_NAME[id], rank)),
    h(
      'div',
      { class: 'note' },
      hard
        ? 'It pays for being flown with, in any free district. It is on here until you switch it off, on the district’s page.'
        : was.length
          ? 'It joins ' + was.map((k) => STREETS[k].name.toLowerCase()).join(' and ') + until
          : 'Every shift there is flown by it' + until,
    ),
    ...rulesOffered(m.save, id).map((k) =>
      h(
        'button',
        {
          class: 'mod',
          'aria-pressed': 'false',
          onclick: (e) => {
            chooseRule(m.save, id, k);
            m.save.commit();
            m.game.audio.play('mod', 0.7);
            for (const b of pick.querySelectorAll('.mod')) b.setAttribute('aria-pressed', String(b === e.currentTarget));
            then?.();
          },
        },
        bullet(RULE_ICON[k]),
        h(
          'span',
          { class: 'grow' },
          h('div', { class: 'n' }, ruleOf(k).name),
          h('div', { class: 'd' }, ruleOf(k).text),
          TERMS[k] ? h('div', { class: 'w' }, morePay(k)) : null,
        ),
      ),
    ),
  );
  return pick;
}

const ORDER_WORD = { d: 'delivered', p: 'photo finish', a: 'last call won', x: 'lost' };

export function shiftReport(m, r, onDone) {
  const D = r.dispatch,
    sd = r.showdown,
    k = r.market,
    g = m.game,
    media = g.world.media,
    snaps = g.snaps || [];
  if (k) g.syncHeld(); // what this shift won back
  const bad = raid(m.save),
    freed = !!k && isFreed(m.save, r.chapter.id),
    left = freed && bad?.id === r.chapter.id ? bad.stains.length : 0;

  const at = ORDER.indexOf(r.chapter.id),
    ready = !!k && showdownReady(m.save, r.chapter.id);

  // the top: what it was, what it paid
  const top = h(
    'div',
    { class: 'res ' + (r.victory ? 'win' : 'lose') },
    h('div', { class: 'k' }, (r.daily ? 'Daily shift · ' : sd ? 'Showdown · ' : D && D.rain ? 'Rain shift · ' : '') + r.chapter.name),
    h(
      'h2',
      {},
      sd
        ? r.victory
          ? r.raised
            ? ranked(r.chapter.name, r.raised)
            : r.chapter.name + ' is free'
          : 'Beaten to the door'
        : r.victory
          ? 'Shift over'
          : 'Off the shift',
    ),
    r.victory || !r.reason ? null : h('div', { class: 'k' }, r.reason),
    // (what a lost race paid is not what anybody wants to know about it)
    sd && !r.victory ? null : h('div', { class: 'pay' }, h('b', {}, fmtNum(Math.round(r.pay))), h('span', {}, 'tips'), r.victory ? stars(r.stars) : null),
    // how near the last call was: there is no better reason for another go
    D && D.last === 'lost' && D.lastBy ? h('div', { class: 'k near' }, 'Last call lost by ' + D.lastBy + ' s. It was worth ' + fmtNum(D.lastPay)) : null,
    r.newBest ? h('div', { class: 'best' }, 'Your best yet') : D && r.best ? h('div', { class: 'k' }, 'Best ' + fmtNum(Math.round(r.best))) : null,
    // (seen through well with more against them than ever before: the other thing there is to beat)
    r.hardest ? h('div', { class: 'best' }, 'Your hardest yet: +' + Math.round(r.hardest * 100) + '%') : null,
  );

  // the shift as a line of orders, or the showdown as a line of stops
  const strip = D ? D.strip || [] : [];
  const line = strip.length
    ? [
        h(
          'div',
          { class: 'run' + (strip.length > 1 ? '' : ' one'), role: 'img', 'aria-label': strip.map((s) => ORDER_WORD[s]).join(', ') },
          ...strip.map((s) => h('i', { class: s })),
        ),
        h(
          'div',
          { class: 'key' },
          h('span', {}, h('b', {}, String(D.delivered)), ' delivered'),
          D.now > 1 && !r.daily
            ? h('span', {}, 'streak ', h('b', {}, String(D.now)), ' to carry on')
            : D.streak > 2
              ? h('span', {}, h('b', {}, String(D.streak)), ' in a row')
              : null,
          D.photo ? h('span', {}, h('b', {}, String(D.photo)), D.photo > 1 ? ' photo finishes' : ' photo finish') : null,
          D.late + D.broken ? h('span', {}, h('b', {}, String(D.late + D.broken)), ' lost') : null,
        ),
      ]
    : sd
      ? [
          // every stop, and what it was won or lost by: the near ones are why there is another go in it
          h(
            'div',
            { class: 'legs', role: 'list', style: 'margin-top:20px' },
            ...sd.log.map((s, i) => {
              const by = s.by < 9.95 ? s.by.toFixed(1) : String(Math.round(s.by));
              return h(
                'div',
                {
                  role: 'listitem',
                  class: s.who === 'me' ? 'me' : 'them',
                  'aria-label': 'Stop ' + (i + 1) + (s.who === 'me' ? ', yours by ' : ', lost by ') + by + ' seconds',
                },
                h('i', {}, String(i + 1)),
                h('b', {}, (s.who === 'me' ? '+' : '−') + by + ' s'),
              );
            }),
          ),
          h(
            'div',
            { class: 'key', style: 'margin-top:14px' },
            h('span', {}, h('b', {}, String(sd.mine)), ' yours'),
            h('span', {}, h('b', {}, String(sd.theirs)), ' ' + r.chapter.boss.name + '’s'),
            r.victory ? null : h('span', {}, 'first to ', h('b', {}, String(sd.need))),
          ),
        ]
      : [];

  // where the district stands now
  const district = [];
  // (what counted for more than one: aces for two, and a last call that was one, for three)
  const big = !!D && D.last === 'won' && D.big,
    aces = D ? D.aces - (big ? 1 : 0) : 0,
    twice =
      (aces > 1 ? ' Aces count twice' : aces ? ' The ace counted twice' : '') +
      (big ? (aces ? ', and the last call three times.' : ' The last call counted three times.') : aces ? '.' : '');
  if (k) {
    const inked = (!freed || left) && media.inked ? Math.round(media.inked(r.chapter.id) * 100) : -1,
      from = Math.min(k.need, k.before),
      to = Math.min(k.need, k.after),
      more = k.need - to;
    const says = freed
      ? (D.held ? 'The raid is over, and the block paid you for it. ' : left ? left + (left === 1 ? ' stain' : ' stains') + ' still to wash out. ' : '') +
        (more <= 0 ? r.chapter.boss.name + ' is back, for a rematch.' : more + ' more and ' + r.chapter.boss.name + ' comes back for a rematch.')
      : more <= 0
        ? r.chapter.boss.name + ' will race you for it now.'
        : more + ' more and ' + r.chapter.boss.name + ' races you for it.' + twice;
    if (says)
      district.push(
        h(
          'div',
          { class: 'panel' + (inked >= 0 ? ' map' : '') },
          inked >= 0 ? media.sketch(r.chapter.id, 2, r.ink) : null,
          h(
            'div',
            { class: 'grow' },
            h('h3', {}, to + ' of ' + k.need + ' deliveries'),
            h(
              'div',
              { class: 'share', role: 'img', 'aria-label': from + ' before, ' + to + ' now' },
              h('i', { style: 'width:' + (100 * from) / k.need + '%' }),
              to > from ? h('u', { style: 'left:' + (100 * from) / k.need + '%;width:' + (100 * (to - from)) / k.need + '%' }) : null,
            ),
            h('div', { class: 'note' }, says),
          ),
        ),
      );
  }
  // (and on the button, what the next one is for)
  const togo = k ? k.need - Math.min(k.need, k.after) : 0,
    next = togo > 0 ? togo + ' more to ' + r.chapter.boss.name : '';
  // Halcyon's answer to a shift worked somewhere else
  if (r.trouble)
    district.push(
      h(
        'div',
        { class: 'panel map trouble' },
        media.sketch(r.trouble.id, 2),
        h(
          'div',
          { class: 'grow' },
          h('h3', {}, (r.trouble.began ? 'Halcyon is back over ' : 'The raid is spreading over ') + DISTRICT_NAME[r.trouble.id]),
          h('div', { class: 'note' }, r.trouble.began ? 'Deliver there to wash it out.' : 'Nobody has answered it yet.'),
        ),
      ),
    );

  const level = levelled(r.unlocked),
    got = [
      level,
      ...r.unlocked.filter((u) => !level || !['level', 'mod', 'tips'].includes(u.type)).map((u) => (([mark, n, d]) => row({ mark, n, d }))(won(u))),
    ].filter(Boolean);
  const frames =
    (sd ? !r.freed && r.victory : true) && snaps.length // (none of a lost race; and a district just freed has had its picture)
      ? h(
          'div',
          { class: 'frames' },
          ...snaps.map((sn) => {
            // a square out of a tall picture, with the whole courier in the middle of it
            const k = sn.img.width / sn.img.height,
              y = k < 1 && sn.at ? Math.round(100 * Math.min(1, Math.max(0, (sn.at - k / 2) / (1 - k)))) : 66;
            return h(
              'figure',
              {},
              h('img', { alt: '', style: `object-position:50% ${y}%`, src: sn.img.toDataURL('image/jpeg', 0.82) }),
              h('figcaption', {}, sn.caption),
            );
          }),
        )
      : null;

  // the details
  const staked = (D && D.staked) || 0, // the bets lost
    prize = r.prize || 0;
  const more = [
    D && ['Pay', tips(D.pay)],
    D && ['Tips on top', tips(D.tips)],
    D && r.pay + staked - D.pay - D.tips > 1 && ['Knocks, tricks and the rest', tips(r.pay + staked - D.pay - D.tips)],
    staked > 0 && ['Bets lost', ['−', ...tips(staked)]],
    D && D.delivered && ['Average lead on the drone', Math.round(D.lead) + ' s'],
    D && D.best && ['Best delivery', [...tips(D.best.paid), ' · ' + PACKAGES[D.best.type].name]],
    D && D.asks && ['For what the packages asked', tips(D.asks)],
    D && D.streak > 1 && ['Longest streak', D.streak],
    D && D.aces && ['Aces beaten', D.aces],
    D && D.last && ['Last call', D.last === 'won' ? 'Won' : 'Lost'],
    D && D.stacked && ['Stacked', D.stacked],
    D && D.combos && ['Combos', D.combos],
    D && D.regulars && ['Regulars', D.regulars],
    D && D.late && ['Late', D.late],
    D && D.broken && ['Broken or spilled', D.broken],
    D && D.knocks && ['Drones knocked down', D.knocks],
    D && D.washed && ['Stains washed out', D.washed],
    prize > 0 && ['For the rank', tips(prize)],
    Math.round(r.coins + prize) !== Math.round(r.pay) && ['Earned in all', tips(r.coins + prize)],
    ['Top speed', Math.round(r.stat.topSpeed * 2.237) + ' mph'],
    ['Experience', '+' + fmtNum(r.xp) + ' · level ' + r.level + ', ' + Math.round((100 * r.xpNow) / r.xpNeed) + '%'],
  ].filter(Boolean);
  const held = m.heldRow(r.held);
  if (held) held.style.margin = '14px 0 0';

  // a flagship beaten again: how the district is flown from now on is up to them.  One of two rules (or handicaps, as long
  // as there are any left), and nowhere to go until it is picked
  const on = h('button', { class: 'btn', onclick: m.click(() => (m.closeOverlay(), onDone())) }, 'Continue');
  let pick = null;
  if (r.raised && rulesOffered(m.save, r.chapter.id).length) {
    on.disabled = true;
    on.textContent = 'Pick one';
    pick = rulePick(m, r.chapter.id, () => {
      on.disabled = false;
      on.textContent = 'Continue';
    });
  }

  const body = h(
    'div',
    { class: 'body' },
    top,
    ...line,
    pick,
    ...district,
    got.length ? h('div', { style: 'margin-top:24px' }, list(...got)) : null,
    frames,
    h('details', {}, h('summary', {}, 'Details', icon('right')), ...facts(more), held),
  );
  m._overlay(
    'page',
    body,
    h(
      'div',
      { class: 'foot' },
      D && D.delivered ? shareButton(m, r) : null,
      // enough delivered: the race for the district is the next thing to do, and one tap away
      ...(ready
        ? [
            h('button', { class: 'btn g', onclick: m.click(() => (m.closeOverlay(), onDone())) }, 'Later'),
            h('button', { class: 'btn', onclick: m._start(at, () => shiftReport(m, r, onDone)).showdown }, 'Race ' + r.chapter.boss.name),
          ]
        : sd && !r.victory
          ? [
              // beaten: straight back into it, with the same mod and none of the ceremony
              h('button', { class: 'btn g', onclick: m.click(() => (m.closeOverlay(), onDone())) }, 'Hub'),
              h(
                'button',
                {
                  class: 'btn',
                  onclick: m.click(() => g.transition(() => g.startShift(at, { showdown: true, quick: true, mods: Object.keys(r.held) })), 'start'),
                },
                'Race again',
              ),
            ]
          : D && !r.daily
            ? [
                h('button', { class: 'btn g', onclick: m.click(() => (m.closeOverlay(), onDone())) }, 'Hub'),
                h('button', { class: 'btn', onclick: m._start(at, () => shiftReport(m, r, onDone)).shift }, 'Next shift', next ? h('small', {}, next) : null),
              ]
            : [on]),
    ),
  );
  if (r.unlocked.length) g.audio.play('levelup', 0.7);
}
