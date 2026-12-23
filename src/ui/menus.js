// The menus: three places (Play, Courier, City) and Settings, and the few things that come up over a run (the pause, a
// choice of mods, the shift report).
//
// Each screen answers one question and has one yellow button, near the thumb.  Whatever is not needed to answer it is a
// step away: a district's story behind Details, a set's pieces on the district's page, a shift's details folded up.
//   Play      which district, and go            (_shift, below)
//   Courier   who, and with what                (src/ui/courier.js)
//   City      what has been found               (src/ui/album.js)
//   Settings  a list of pages                   (src/ui/settings.js)
//   report    how the shift went                (src/ui/report.js)
import { h } from './hud.js';
import { icon } from './icons.js';
import { bullet, face, head, list, row, segments, stars, tips, timesK, DISTRICT_NAME, DISTRICT } from './bits.js';
import { courierTab, leaveCourier } from './courier.js';
import { cityTab, cityPage } from './album.js';
import { settingsTab, benchResults } from './settings.js';
import { shiftReport, rulePick, morePay } from './report.js';
import { fmtFull, fmtTime } from '../core/util.js';
import { CHAPTERS } from '../game/chapters.js';
import { TOOL_BY_ID } from '../game/gear.js';
import { RARITY, MOD_BY_ID, modsOf, rollDraft, goesWith, NOT_IN_A_RACE } from '../game/mods.js';
import { CREW, CREW_PERK } from '../player/crew.js';
import { todayStr } from '../game/run.js';
import {
  share,
  isFreed,
  showdownReady,
  district,
  need,
  ranked,
  rulesOf,
  rankPay,
  wonMods,
  RECRUIT,
  ORDER,
  RAID,
  RANK,
  TERMS,
  termsOf,
  termsHad,
  termsPay,
  setTerm,
  rulesSet,
  rulesFor,
  setRule,
  beaten,
  raid,
  rainOver,
} from '../game/campaign.js';
import { PACKAGES, DISTRICT_PACKAGE } from '../game/packages.js';
import { STREETS, HEAT, RAIN, times } from '../game/dispatch.js';

/** The mark on each district's own rule (src/game/dispatch.js STREETS), and on what has been made harder in one (campaign.js TERMS). */
export const RULE_ICON = {
  chelsea: 'flag',
  downtown: 'street',
  fidi: 'flame',
  uptown: 'rain',
  harlem: 'map',
  short: 'cards',
  haul: 'chase',
  calm: 'boost',
  steep: 'flame',
  quick: 'clock',
  shell: 'shield',
  elbows: 'drone',
};

/** Where each tab lives.  'gear' is the Courier tab opened on the tools, and 'more' is Settings, which has no tab. */
const TABS = [
  ['shift', 'Play', 'play'],
  ['suits', 'Courier', 'suits'],
  ['cards', 'City', 'shift'],
];
/** What ending a shift now would cost, for the pause page (src/game/dispatch.js walkOut). */
function leaving(D) {
  const races = D.bag.filter((o) => !o.last),
    lost = races.slice(D.run.insuredLeft()),
    bets = Math.round(lost.reduce((n, o) => n + (o.stake || 0), 0)),
    streak = D.run.daily ? 0 : D.streak,
    left = lost.reduce((n) => beaten(n, D.terms.has('steep')), streak), // (once for each of them)
    goes = [streak ? 'your streak goes ' + (left ? 'from ' + streak + ' to ' + left : 'with it') : '', bets ? bets + ' tips are lost on the bet' : ''].filter(
      Boolean,
    );
  if (!races.length) return 'What you have delivered counts' + (streak ? ', and your streak stands.' : '.');
  if (!lost.length) return 'What you have delivered counts. The race you are in is lost, but you are insured.';
  return (
    'What you have delivered counts. ' +
    (races.length > 1 ? 'The races you are in are lost' : 'The race you are in is lost') +
    (goes.length ? ': ' + goes.join(', and ') + '.' : '.')
  );
}

/** The mod already held that one on offer works with (src/game/mods.js BUILDS). */
const with_ = (m, held) => {
  const q = Object.keys(held).find((id) => id !== m.id && goesWith(id, m.id));
  return q ? 'Goes with ' + MOD_BY_ID[q].name : '';
};

/** A second mod to start a shift with: from which shift on it is offered, the share of the best shift there that it costs, and the least. */
const SECOND = { after: 3, share: 0.15, least: 150 };

const TITLE = { shift: 'Skyhook', suits: 'Courier', cards: 'City' };

export class Menus {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    this.save = game.save;
    this.layer = h('div', { class: 'hide', style: 'position:absolute;inset:0' });
    this.over = h('div', { class: 'hide', style: 'position:absolute;inset:0' });
    root.append(this.layer, this.over);
    this.tab = 'shift';
    this.chapter = 0;
    for (let i = 0; i < CHAPTERS.length; i++) if (this.save.chapterUnlocked(i)) this.chapter = i;
  }

  click(fn, snd = 'click') {
    return () => {
      this.game.audio.play(snd, 0.6);
      fn();
    };
  }

  // ------------------------------------------------------------------ the hub
  showHub(tab = this.tab) {
    if (tab === 'gear') {
      this.view = 'tools';
      tab = 'suits';
    }
    // refreshing the same page (a setting, an equip) keeps your place in the list
    const old = this.layer.querySelector('.body'),
      place = tab + (tab === 'more' ? this.page || '' : tab === 'cards' ? [this.album, this.folio] : ''),
      keep = place === this._placeWas && old ? old.scrollTop : 0;
    this._placeWas = place;
    if (tab === 'more' && this.tab !== 'more') this.from = this.tab;
    if (this.tab === 'suits' && tab !== 'suits') leaveCourier(this);
    this.tab = tab;
    const overScene = tab === 'shift' || tab === 'suits',
      sub = tab === 'cards' && cityPage(this), // a page of the City tab has its own name, and a way back
      body = h('div', { class: 'body', 'data-ui': true }),
      top = sub
        ? head(sub, { back: this.click(() => this._go('cards'), 'back') })
        : tab === 'more'
          ? null // Settings puts up its own
          : head(
              TITLE[tab],
              { logo: tab === 'shift' },
              h('div', { class: 'tips' }, ...tips(this.save.data.coins)),
              h(
                'button',
                { class: 'ibtn', 'aria-label': 'Settings', onclick: this.click(() => ((this.page = ''), this.showHub('more')), 'tab') },
                icon('more'),
              ),
            );
    const scr = h('div', { class: 'screen' + (overScene ? ' scene ' + tab : ''), 'data-ui': true }, top, body);
    if (tab !== 'more')
      scr.append(
        h(
          'nav',
          { class: 'tabs' },
          ...TABS.map(([id, name, glyph]) =>
            h(
              'button',
              { class: 'tab' + (tab === id ? ' on' : ''), 'aria-current': tab === id ? 'page' : false, onclick: this.click(() => this._go(id), 'tab') },
              icon(glyph),
              name,
            ),
          ),
        ),
      );
    if (this.game.applyUpdate && tab === 'shift')
      scr.append(h('button', { class: 'updchip', onclick: this.click(() => this.game.applyUpdate()) }, 'New version ready · tap to restart'));
    this.layer.classList.remove('hide');
    this.layer.replaceChildren(scr);
    this.game.covered.hub = !overScene; // a plain page hides the city completely: no need to draw it
    if (tab === 'shift') this._shift(body);
    else if (tab === 'suits') courierTab(this, body);
    else if (tab === 'cards') cityTab(this, body);
    else settingsTab(this, scr, body);
    if (keep) body.scrollTop = keep;
    this.game.onHubTab(tab);
  }
  /** A tab pressed: it opens at its own front page. */
  _go(id) {
    if (id === 'cards') {
      this.folio = null;
      this.album = 'districts';
    }
    this.showHub(id);
  }
  hideHub() {
    if (this.tab === 'suits') leaveCourier(this);
    this.layer.classList.add('hide');
    this.layer.replaceChildren();
    this.game.covered.hub = false;
  }

  /** A sideways swipe anywhere on a page: `go(1)` to the left, `go(-1)` to the right.  It is never also a tap. */
  _swipe(el, go) {
    let x = 0,
      y = 0,
      swiped = false;
    el.addEventListener('pointerdown', (e) => ((x = e.clientX), (y = e.clientY), (swiped = false)));
    el.addEventListener('pointerup', (e) => {
      const dx = e.clientX - x;
      if (Math.abs(dx) < 48 || Math.abs(dx) < 2 * Math.abs(e.clientY - y)) return;
      swiped = true;
      go(dx < 0 ? 1 : -1);
    });
    el.addEventListener('click', (e) => swiped && (e.stopPropagation(), e.preventDefault()), true);
  }
  /** Play: the six districts as stops on a line, where the chosen one stands, and one button. */
  _shift(body) {
    const d = this.save.data,
      g = this.game,
      rookie = d.stats.shifts < 1, // nothing worked yet: one big button, and nothing to weigh up
      before = d.fell === false; // Halcyon has not come yet: the city is in colour, and there is nothing to win back
    const ch = CHAPTERS[this.chapter],
      unlocked = this.save.chapterUnlocked(this.chapter),
      freed = isFreed(this.save, ch.id),
      ready = showdownReady(this.save, ch.id),
      { got, rank = 0 } = district(this.save, ch.id),
      bad = raid(this.save), // Halcyon back over a free district
      raided = bad && bad.id === ch.id,
      wet = rainOver(this.save); // the district it is raining over, if any
    body.classList.add('play');
    const pick = (i) => this.click(() => ((this.chapter = i), this.showHub()), 'tab');
    if (!before) this._swipe(body, (by) => CHAPTERS[this.chapter + by] && pick(this.chapter + by)());
    if (before)
      body.append(
        h('div', { class: 'place' }, h('span', { class: 'grow' }, h('h2', {}, ch.name), h('div', { class: 's' }, 'Somebody is waiting for a package.'))),
      );
    else {
      if (bad && !raided)
        body.append(h('button', { class: 'news', onclick: pick(ORDER.indexOf(bad.id)) }, 'Halcyon is back over ' + DISTRICT_NAME[bad.id], icon('right')));
      else if (wet && wet !== ch.id && !bad)
        body.append(
          h(
            'button',
            { class: 'news wet', onclick: pick(ORDER.indexOf(wet)) },
            'Rain over ' + DISTRICT_NAME[wet] + ': +' + Math.round(RAIN.pay * 100) + '% pay',
            icon('right'),
          ),
        );
      body.append(
        h(
          'div',
          { class: 'stops' },
          ...CHAPTERS.map((c, i) => {
            const open = this.save.chapterUnlocked(i),
              state = bad && bad.id === c.id ? 'raided' : isFreed(this.save, c.id) ? 'freed' : open ? '' : 'locked';
            return h(
              'button',
              {
                class: 'stop ' + state + (i === this.chapter ? ' on' : ''),
                'aria-label': c.name + (state ? ', ' + state : ''),
                'aria-pressed': String(i === this.chapter),
                onclick: pick(i),
              },
              h('i'),
            );
          }),
        ),
      );
      // where it stands, in a sentence
      const harder = termsPay(termsOf(this.save, ch.id)); // (and what the handicaps that are switched on there pay)
      const says = !unlocked
        ? 'Free ' + CHAPTERS[this.chapter - 1].name + ' to open it'
        : raided
          ? ['Raided: ', h('b', {}, bad.stains.length + ' of ' + bad.n), ' stains to wash out']
          : freed
            ? ready
              ? [h('b', {}, ch.boss.name), ' is back for a rematch']
              : [h('b', {}, got + ' of ' + need(ch.id, true)), ' deliveries to a rematch']
            : ready
              ? [h('b', {}, ch.boss.name), ' will race you for it']
              : [h('b', {}, got + ' of ' + need(ch.id)), ' deliveries to the showdown'];
      body.append(
        h(
          'button',
          { class: 'place', onclick: this.click(() => this._details(this.chapter), 'tab') },
          h(
            'span',
            { class: 'grow' },
            h('h2', { class: ch.name.length > 16 ? 'long' : '' }, ranked(ch.name, rank)),
            h('div', { class: 's' }, ...[].concat(says), wet === ch.id ? ' · Rain' : '', harder > 0 ? ' · Harder, +' + Math.round(harder * 100) + '%' : ''),
          ),
          h('span', { class: 'more' }, 'Details', icon('right')),
        ),
      );
    }
    const go = this._start(this.chapter),
      row = d.streak || 0, // wins in a row, carried from the last shift
      again = freed && ready;
    const main = !unlocked
      ? h('button', { class: 'btn', disabled: true }, 'Locked')
      : ready && !raided
        ? h('button', { class: 'btn', onclick: go.showdown }, 'Race ' + ch.boss.name, again ? h('small', {}, 'For ' + ranked(ch.name, rank + 1)) : null)
        : h(
            'button',
            { class: 'btn', onclick: go.shift },
            rookie ? 'First shift' : raided ? 'Defend' : 'Start shift',
            row > 1
              ? h('small', {}, 'Streak ' + row + ': pay ' + times(row) + ', drones ' + Math.round(Math.min(row, HEAT.max) * HEAT.speed * 100) + '% quicker')
              : d.bestStreak > 3
                ? h('small', {}, 'Your longest streak is ' + d.bestStreak)
                : null,
          );
    const best = d.daily[todayStr()];
    body.append(
      main,
      h(
        'div',
        { class: 'btns' },
        // (whichever of the two the big button is not)
        ready && unlocked
          ? raided
            ? h('button', { class: 'btn g', onclick: go.showdown }, 'Rematch')
            : h('button', { class: 'btn g', onclick: go.shift }, 'Shift')
          : null,
        h('button', { class: 'btn g', onclick: this.click(() => g.transition(() => g.startRoam()), 'start') }, 'Explore'),
        rookie
          ? null
          : h(
              'button',
              { class: 'btn g', onclick: this.click(() => g.transition(() => g.startShift(null, { daily: todayStr() })), 'start') },
              best ? h('span', {}, 'Daily · ', ...tips(best)) : 'Daily',
            ),
      ),
    );
    g.previewChapter(this.chapter);
  }

  /** The ways to set off for a district: { shift, showdown }, each a click handler. */
  _start(i, onBack = null) {
    const g = this.game,
      rookie = this.save.data.stats.shifts < 1;
    const go = (opts) => this.click(() => g.transition(() => g.startShift(i, opts)), 'start');
    // a shift is packed for before it starts: one mod of three (not the first shift of all: it has a lesson in it)
    const pack = (opts) =>
      rookie ? go(opts) : this.click(() => this.pack(i, (...ms) => go(ms[0] ? { ...opts, mods: ms.map((m) => m.id) } : opts)(), !!opts.showdown, onBack));
    return { shift: pack(rainOver(this.save) === CHAPTERS[i].id ? { rain: true } : {}), showdown: pack({ showdown: true }) };
  }

  /** What there is to know about a district before going: what it carries, what it takes to free it, what that brings. */
  _details(i) {
    const ch = CHAPTERS[i],
      rec = district(this.save, ch.id),
      freed = isFreed(this.save, ch.id),
      bad = raid(this.save),
      raided = bad && bad.id === ch.id,
      pkg = PACKAGES[DISTRICT_PACKAGE[ch.id]],
      who = RECRUIT[ch.id],
      tool = TOOL_BY_ID[ch.reward],
      rank = rec.rank || 0,
      back = showdownReady(this.save, ch.id),
      rules = [ch.id, ...(rulesSet(this.save, ch.id) && !rec.unpicked ? [] : rulesOf(this.save, ch.id))], // its own, and what it has picked up (where those can be set they are further down: _terms)
      harder = termsHad(this.save).length < Object.keys(TERMS).length, // (whether there is a handicap left to win)
      won = wonMods(this.save),
      deal = (at) => modsOf(ch.id, at).filter((id) => !won.has(id)),
      name = (ids) => ids.map((id) => MOD_BY_ID[id].name).join(' and '),
      brings = freed ? [1, 2, 3, 4, 5].map((n) => rank + n).find((n) => deal(n).length) : 0, // the next rank with a mod in it
      close = this.click(() => this.closeOverlay(), 'back');
    this.sheet(
      ranked(ch.name, rank),
      ch.sub,
      h(
        'div',
        { style: 'margin:-4px 0 18px' },
        h('div', { class: 'share' }, h('i', { style: 'width:' + share(this.save, ch.id) * 100 + '%' })),
        h('div', { class: 'note' }, Math.min(rec.got, need(ch.id, freed)) + ' of ' + need(ch.id, freed) + ' deliveries. Every one counts for good.'),
      ),
      list(
        row({ mark: bullet(DISTRICT_PACKAGE[ch.id], 'acc'), n: pkg.name, d: pkg.desc }),
        ...rules
          .filter((id) => STREETS[id].name)
          .map((id) =>
            row({ mark: bullet(RULE_ICON[id], 'acc'), n: STREETS[id].name, d: STREETS[id].two && rank ? 'Three districts’ rules at once' : STREETS[id].text }),
          ),
        rainOver(this.save) === ch.id
          ? row({
              mark: bullet('rain', 'acc'),
              n: 'Rain',
              d:
                'Slick walls, drones ' +
                Math.round((RAIN.speed - 1) * 100) +
                '% quicker, ' +
                Math.round(RAIN.pay * 100) +
                '% more pay. It moves on after your next shift.',
            })
          : null,
        raided
          ? row({ mark: bullet('drone', 'bad'), n: 'Raided', d: 'Every delivery washes out a stain, and pays ' + Math.round((RAID.pay - 1) * 100) + '% more.' })
          : row({
              mark: bullet('boss', freed ? '' : 'bad'),
              n: ch.boss.name,
              d: freed
                ? (back ? 'Back for a rematch' : 'Comes back for a rematch after ' + need(ch.id, true) + ' deliveries') +
                  '. Beat it for ' +
                  ranked(ch.name, rank + 1) +
                  ': ' +
                  fmtFull(RANK.prize * (rank + 1)) +
                  ' tips' +
                  (rank < RANK.max
                    ? ', pay at ' + timesK(rankPay(this.save, ch.id) + RANK.pay) + ', and another rule, your choice. '
                    : harder
                      ? ', and a handicap that pays. '
                      : '. ') +
                  (brings ? (brings === rank + 1 ? 'It brings ' : ranked(ch.name, brings) + ' brings ') + name(deal(brings)) + ' to draft.' : '')
                : 'Races you for the district after ' + need(ch.id) + ' deliveries.',
            }),
        freed
          ? row({ mark: bullet('star'), n: 'Best shift', v: h('span', {}, ...tips(rec.best || 0)), d: stars(rec.stars || 0) })
          : who
            ? row({
                mark: face(who),
                n: CREW[who].name + (tool ? ' and ' + tool.name : ''),
                d: 'Yours when it is free' + (deal(0).length ? ', with ' + name(deal(0)) + ' to draft' : '') + '. ' + CREW_PERK[who].desc + '.',
              })
            : null,
      ),
      rec.unpicked ? rulePick(this, ch.id, () => (this.closeOverlay(), this._details(i))) : null, // (left before it was)
      ...(freed && !rec.unpicked ? this._terms(ch.id, rec) : []),
      ...this._viewPick(i),
      h('div', { class: 'stk', style: 'margin-top:16px' }, h('button', { class: 'btn g', onclick: close }, 'Done')),
    );
  }

  /** How a free district is flown, where that is up to them: which two rules from the last rank that brings one, and any handicap that has been won. */
  _terms(id, rec) {
    const s = this.save,
      had = termsHad(s),
      out = [];
    const pick = (k, on, act) =>
      h(
        'button',
        {
          class: 'mod',
          'aria-pressed': String(on),
          'data-k': k,
          onclick: () => (act(), s.commit(), this.game.audio.play('mod', 0.6), show(), this.showHub()), // (the page underneath says what is on too)
        },
        bullet(RULE_ICON[k]),
        h(
          'span',
          { class: 'grow' },
          h('div', { class: 'n' }, (TERMS[k] || STREETS[k]).name),
          h('div', { class: 'd' }, (TERMS[k] || STREETS[k]).text),
          TERMS[k] ? h('div', { class: 'w' }, morePay(k)) : null,
        ),
      );
    if (rulesSet(s, id))
      out.push(
        h('div', { class: 'sec' }, 'Flown by two of these'),
        ...rulesFor(s, id).map((k) => pick(k, rulesOf(s, id).includes(k), () => setRule(s, id, k))),
      );
    const sum = h('div', { class: 'note', style: 'margin:-4px 0 12px' });
    if (had.length)
      out.push(
        h('div', { class: 'sec' }, 'Make it harder'),
        sum,
        ...had.map((k) => pick(k, termsOf(s, id).includes(k), () => setTerm(s, id, k, !termsOf(s, id).includes(k)))),
      );
    const show = () => {
      const on = termsOf(s, id),
        rules = rulesOf(s, id);
      for (const b of out) if (b.dataset.k) b.setAttribute('aria-pressed', String(TERMS[b.dataset.k] ? on.includes(b.dataset.k) : rules.includes(b.dataset.k)));
      sum.textContent =
        (on.length ? 'Every order pays ' + Math.round(termsPay(on) * 100) + '% more.' : 'Every one you switch on puts the pay up.') +
        (rec.hard ? ' The most you have had two stars with: +' + Math.round(rec.hard * 100) + '%.' : '');
    };
    show();
    return out;
  }

  /** Once a district's main set is complete, its view behind the menus can be seen at any hour. */
  _viewPick(i) {
    const ch = CHAPTERS[i],
      d = this.save.data;
    if (!this.game.open.portfolio().views.has(ch.id)) return [];
    return [
      h('div', { class: 'sec' }, 'See it at'),
      segments(
        [
          ['', 'Its hour'],
          ['morning', 'Dawn'],
          ['day', 'Noon'],
          ['golden', 'Golden'],
          ['dusk', 'Dusk'],
          ['night', 'Night'],
        ],
        d.views[ch.id] || '',
        (v) => {
          if (v) d.views[ch.id] = v;
          else delete d.views[ch.id];
          this.save.commit();
          this.game.audio.play('tab', 0.6);
          this.game._previewed = -1;
          this.showHub();
          this._details(i);
        },
      ),
    ];
  }

  // ------------------------------------------------------------------ over a run
  closeOverlay() {
    this.over.classList.add('hide');
    this.over.replaceChildren();
    this.game.covered.over = false;
  }
  /** `cls`: 'page' hides the game completely, 'dim' leaves it showing underneath. */
  _overlay(cls, ...kids) {
    const s = h('div', { class: 'screen ' + cls, 'data-ui': true }, ...kids);
    this.over.classList.remove('hide');
    this.over.replaceChildren(s);
    this.game.covered.over = cls === 'page';
    return s;
  }
  /** A question asked from the foot of the screen, where the thumb is: a title, a line, and what to do about it. */
  sheet(title, sub, ...kids) {
    return this._overlay('dim', h('div', { class: 'body sheet' }, h('h2', {}, title), h('div', { class: 'sub' }, sub), ...kids));
  }

  heldRow(held) {
    const ids = Object.keys(held);
    return ids.length
      ? h('div', { class: 'held' }, ...ids.map((id) => h('span', {}, icon(MOD_BY_ID[id].glyph), MOD_BY_ID[id].name + (held[id] > 1 ? ' ×' + held[id] : ''))))
      : null;
  }

  /**
   * Packing for a shift: the first mod of the build, chosen on the ground.  The three on offer stay the same until a
   * shift has been worked, so backing out does not deal again.  A second of the three can be had for tips (SECOND): what
   * a courier has made is always worth something to the next shift.
   */
  pack(chapter, onPick, race = false, onBack = null) {
    const d = this.save.data,
      ch = CHAPTERS[chapter],
      key = d.stats.shifts + ':' + chapter + ':' + district(this.save, ch.id).got + (race ? ':race' : '');
    const worn = this.save.build({}).mods?.bumper ? ['bumper'] : []; // (the Cat Bell does it already)
    // (each district's own, or a look at another would deal again; and in the save, or opening the app again would)
    const packs = (d.packs = Object.fromEntries(Object.entries(d.packs || {}).filter(([k]) => k.startsWith(d.stats.shifts + ':')))),
      kept = (packs[key] || []).map((id) => MOD_BY_ID[id]).filter(Boolean),
      deal = kept.length
        ? kept
        : race
          ? rollDraft(Math.random, d.level, {}, 3, 0, this.save.build({}).stats, [...NOT_IN_A_RACE, ...worn], wonMods(this.save))
          : rollDraft(Math.random, d.level, {}, 3, 0, this.save.build({}).stats, worn, wonMods(this.save));
    if (!kept.length) (packs[key] = deal.map((q) => q.id)), this.save.commit();
    if (!deal.length) return onPick(null);
    const sub = race ? 'One mod, for the race with ' + ch.boss.name + '.' : 'A mod to start the shift with. Deliveries bring more.';
    const best = district(this.save, ch.id).best || 0,
      price = d.stats.shifts < SECOND.after || deal.length < 2 ? 0 : Math.max(SECOND.least, Math.round((best * SECOND.share) / 50) * 50);
    this._draft(deal, {}, 'Pack one', sub, onPick, () => (onBack ? onBack() : this.closeOverlay()), price);
  }
  draft(choices, run, onPick) {
    this._draft(choices, run.held, 'Pick a mod', 'It lasts the shift.', onPick);
  }
  /** `price`: what a second of them costs (0: it is not for sale). */
  _draft(choices, held, title, sub, onPick, onBack = null, price = 0) {
    const opened = performance.now(),
      can = this.save.data.coins >= price,
      both = []; // the two being packed, once a second is being paid for
    let two = false;
    const second =
      price > 0 &&
      h(
        'button',
        {
          class: 'btn g',
          disabled: !can,
          'aria-pressed': 'false',
          onclick: this.click(() => {
            two = !two;
            both.length = 0;
            second.setAttribute('aria-pressed', String(two));
            this.root.querySelector('.sheet h2').textContent = two ? 'Pick two' : title;
            for (const b of this.root.querySelectorAll('.mod')) b.setAttribute('aria-pressed', 'false');
          }, 'tab'),
        },
        h('span', {}, 'Pack two · ', ...tips(price)),
      );
    this.sheet(
      title,
      sub,
      this.heldRow(held),
      h(
        'div',
        { class: 'draft' },
        // a tap meant for the game (a zip, a jump) can land on these as they appear: ignore taps until they have risen
        ...choices.map((m) =>
          h(
            'button',
            {
              class: 'mod r-' + m.rarity,
              onclick: (ev) => {
                if (performance.now() - opened < 480) return;
                if (two) {
                  // (the first of the two is only marked; tapped again, it is put back)
                  const i = both.indexOf(m);
                  if (i < 0) both.push(m);
                  else both.splice(i, 1);
                  ev.currentTarget.setAttribute('aria-pressed', String(i < 0));
                  this.game.audio.play('tab', 0.5);
                  if (both.length < 2) return;
                  this.save.addCoins(-price);
                  this.save.commit();
                }
                this.closeOverlay();
                onPick(...(two ? both : [m]));
              },
            },
            bullet(m.glyph),
            h(
              'span',
              { class: 'grow' },
              h('div', { class: 'n' }, m.name + (held[m.id] ? ' ×' + (held[m.id] + 1) : '')),
              h('div', { class: 'd' }, m.desc),
              with_(m, held) || m.rarity === 'common' ? h('div', { class: 'w' }, with_(m, held)) : h('div', { class: 'r' }, RARITY[m.rarity].name),
            ),
          ),
        ),
      ),
      h('div', { class: 'stk' }, second || null, onBack ? h('button', { class: 'btn g', onclick: this.click(onBack, 'back') }, 'Back') : null),
    );
  }

  pause(run, { onResume, onQuit, onRestart, onMap }) {
    const D = run.dispatch;
    const act = (label, fn, cls = 'g', snd) =>
      h(
        'button',
        {
          class: 'btn ' + cls,
          onclick: this.click(() => {
            this.closeOverlay();
            fn();
          }, snd),
        },
        label,
      );
    this.sheet(
      'Paused',
      run.roam
        ? (this.game.districtName || 'New York') + ' · ' + Math.round(this.game.open.progress().pct * 100) + '% of the city found'
        : D
          ? run.chapter.name + ' · ' + D.tally.delivered + ' delivered · ' + fmtTime(Math.max(0, D.clock)) + ' left'
          : run.chapter.name + ' · showdown',
      run.roam ? null : this.heldRow(run.held),
      h(
        'div',
        { class: 'stk' },
        act('Resume', onResume, ''),
        run.roam ? act('City map', onMap) : null,
        run.roam && run.state === 'call'
          ? act('Drop this job', () => {
              run.finishCall(false, 0, 'Job dropped');
              onResume();
            })
          : null,
        run.roam ? act('Leave', onQuit, 'g', 'back') : h('div', { class: 'btns' }, act('Restart', onRestart), act('End shift', onQuit, 'g', 'back')),
      ),
      // leaving early is allowed, and costs what it says
      D && D.started ? h('div', { class: 'note', style: 'margin-top:12px' }, leaving(D)) : null,
    );
  }

  /** The performance test's report (src/game/bench.js). */
  benchResults(text) {
    benchResults(this, text);
  }
  summary(r, onDone) {
    shiftReport(this, r, onDone);
  }
}
