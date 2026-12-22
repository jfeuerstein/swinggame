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
import { bullet, face, head, list, row, segments, stars, tips, DISTRICT_NAME, DISTRICT } from './bits.js';
import { courierTab, leaveCourier } from './courier.js';
import { cityTab, cityPage } from './album.js';
import { settingsTab, benchResults } from './settings.js';
import { shiftReport } from './report.js';
import { fmtTime } from '../core/util.js';
import { CHAPTERS } from '../game/chapters.js';
import { TOOL_BY_ID } from '../game/gear.js';
import { RARITY, MOD_BY_ID, MOD_FROM, rollDraft, NOT_IN_A_RACE } from '../game/mods.js';
import { CREW, CREW_PERK } from '../player/crew.js';
import { todayStr } from '../game/run.js';
import { share, isFreed, showdownReady, district, need, ranked, hasTool, rulesOf, wonMods, RECRUIT, ORDER, RAID, RANK, raid } from '../game/campaign.js';
import { PACKAGES, DISTRICT_PACKAGE, packagePool } from '../game/packages.js';
import { STREETS, HEAT } from '../game/dispatch.js';

/** The mark on each district's own rule (src/game/dispatch.js STREETS). */
export const RULE_ICON = { chelsea: 'flag', downtown: 'street', fidi: 'flame', uptown: 'rain', harlem: 'map' };

/** Where each tab lives.  'gear' is the Courier tab opened on the tools, and 'more' is Settings, which has no tab. */
const TABS = [
  ['shift', 'Play', 'play'],
  ['suits', 'Courier', 'suits'],
  ['cards', 'City', 'shift'],
];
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
      raided = bad && bad.id === ch.id;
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
      const says = !unlocked
        ? 'Free ' + CHAPTERS[this.chapter - 1].name + ' to open it'
        : raided
          ? ['Raided: ', h('b', {}, bad.stains.length + ' of ' + bad.n), ' stains to wash out']
          : freed
            ? ready
              ? [h('b', {}, ch.boss.name), ' is back for a rematch']
              : rank >= RANK.max
                ? ['Yours, and nobody disputes it']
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
            h('div', { class: 's' }, ...[].concat(says)),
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
              ? h(
                  'small',
                  {},
                  'Streak ' + row + ': ' + Math.round(row * HEAT.pay * 100) + '% more pay, drones ' + Math.round(row * HEAT.speed * 100) + '% quicker',
                )
              : null,
          );
    const best = d.daily[todayStr()];
    body.append(
      main,
      h(
        'div',
        { class: 'btns' },
        ready && unlocked ? h('button', { class: 'btn g', onclick: go.shift }, 'Shift') : null,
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

  /** The ways to set off for a district: { shift, showdown, rain }, each a click handler. */
  _start(i, onBack = null) {
    const g = this.game,
      rookie = this.save.data.stats.shifts < 1;
    const go = (opts) => this.click(() => g.transition(() => g.startShift(i, opts)), 'start');
    // a shift is packed for before it starts: one mod of three (not the first shift of all: it has a lesson in it)
    const pack = (opts) => (rookie ? go(opts) : this.click(() => this.pack(i, (m) => go(m ? { ...opts, mods: [m.id] } : opts)(), !!opts.showdown, onBack)));
    return { shift: pack({}), rain: pack({ rain: true }), showdown: pack({ showdown: true }) };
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
      grip = hasTool(this.save, 'b_gecko'),
      rank = rec.rank || 0,
      back = showdownReady(this.save, ch.id),
      rules = [ch.id, ...rulesOf(this.save, ch.id)], // its own, and what it has picked up
      prize = rank || !freed ? [] : Object.keys(MOD_FROM).filter((id) => MOD_FROM[id] === ch.id && !wonMods(this.save).has(id)), // (the first rematch brings a mod)
      close = this.click(() => this.closeOverlay(), 'back');
    this.sheet(
      ranked(ch.name, rank),
      ch.sub,
      freed && rank >= RANK.max
        ? null
        : h(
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
        raided
          ? row({ mark: bullet('drone', 'bad'), n: 'Raided', d: 'Every delivery washes out a stain, and pays ' + Math.round((RAID.pay - 1) * 100) + '% more.' })
          : row({
              mark: bullet('boss', freed ? '' : 'bad'),
              n: ch.boss.name,
              d: freed
                ? rank >= RANK.max
                  ? 'Beaten for good.'
                  : (back ? 'Back for a rematch' : 'Comes back for a rematch after ' + need(ch.id, true) + ' deliveries') +
                    '. Beat it for ' +
                    ranked(ch.name, rank + 1) +
                    ': ' +
                    Math.round(RANK.pay * 100) +
                    '% more pay for good' +
                    (prize.length ? ', ' : ' and ') +
                    'another rule of your choosing' +
                    (prize.length ? ', and ' + prize.map((id) => MOD_BY_ID[id].name).join(' and ') + ' to draft' : '') +
                    '.'
                : 'Races you for the district after ' + need(ch.id) + ' deliveries.',
            }),
        freed
          ? row({ mark: bullet('star'), n: 'Best shift', v: h('span', {}, ...tips(rec.best || 0)), d: stars(rec.stars || 0) })
          : who
            ? row({ mark: face(who), n: CREW[who].name + (tool ? ' and ' + tool.name : ''), d: 'Yours when it is free. ' + CREW_PERK[who].desc + '.' })
            : null,
      ),
      ...this._viewPick(i),
      h(
        'div',
        { class: 'stk', style: 'margin-top:16px' },
        this.save.chapterUnlocked(i) && this.save.data.stats.shifts > 0
          ? h(
              'button',
              { class: 'btn g', disabled: !grip, onclick: grip ? this._start(i).rain : null },
              'Rain shift',
              h('small', {}, grip ? 'Slick walls, half as much pay again' : 'Needs Gecko Soles (free ' + DISTRICT.downtown + ')'),
            )
          : null,
        h('button', { class: 'btn g', onclick: close }, 'Done'),
      ),
    );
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
   * shift has been worked, so backing out does not deal again.
   */
  pack(chapter, onPick, race = false, onBack = null) {
    const d = this.save.data,
      ch = CHAPTERS[chapter],
      key = d.stats.shifts + ':' + chapter + ':' + district(this.save, ch.id).got + (race ? ':race' : '');
    const worn = this.save.build({}).mods?.bumper ? ['bumper'] : []; // (the Cat Bell does it already)
    const packed = (this._packed ||= {}), // (each district's own, or a look at another would deal again)
      deal = (packed[key] ||= race
        ? rollDraft(Math.random, d.level, {}, 3, 0, this.save.build({}).stats, {}, [...NOT_IN_A_RACE, ...worn], wonMods(this.save))
        : rollDraft(Math.random, d.level, {}, 3, 0, this.save.build({}).stats, packagePool(ch.id, ORDER), worn, wonMods(this.save)));
    if (!deal.length) return onPick(null);
    const sub = race ? 'One mod, for the race with ' + ch.boss.name + '.' : 'A mod to start the shift with. Deliveries bring more.';
    this._draft(deal, {}, 'Pack one', sub, onPick, () => (onBack ? onBack() : this.closeOverlay()));
  }
  draft(choices, run, onPick, onAgain) {
    const cost = run.redrawCost;
    this._draft(choices, run.held, 'Pick a mod', 'It lasts the shift.', onPick, null, run.coins >= cost ? { cost, go: onAgain } : null);
  }
  /** `again`: three others for a price ({ cost, go }), when the shift has paid enough for them. */
  _draft(choices, held, title, sub, onPick, onBack = null, again = null) {
    const opened = performance.now();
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
              onclick: () => {
                if (performance.now() - opened < 480) return;
                this.closeOverlay();
                onPick(m);
              },
            },
            bullet(m.glyph),
            h(
              'span',
              { class: 'grow' },
              h('div', { class: 'n' }, m.name + (held[m.id] ? ' ×' + (held[m.id] + 1) : '')),
              h('div', { class: 'd' }, m.desc),
              m.rarity === 'common' ? null : h('div', { class: 'r' }, RARITY[m.rarity].name),
            ),
          ),
        ),
      ),
      again
        ? h(
            'button',
            {
              class: 'btn g',
              onclick: () => {
                if (performance.now() - opened < 480) return;
                this.game.audio.play('tab', 0.8);
                this.closeOverlay();
                again.go();
              },
            },
            h('span', {}, 'Three others · ', ...tips(again.cost)),
          )
        : null,
      onBack ? h('button', { class: 'btn g', onclick: this.click(onBack, 'back') }, 'Back') : null,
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
      D && D.started && !run.daily
        ? h(
            'div',
            { class: 'note', style: 'margin-top:12px' },
            D.bag.some((o) => !o.last) && D.streak > 0
              ? 'What you have delivered counts. The race you are in is lost, and ' +
                  (D.streak < 2 ? 'your streak' : 'half your streak of ' + D.streak) +
                  (D.bag.some((o) => o.stake) ? ' and what you bet on it' : '') +
                  ' with it.'
              : 'What you have delivered counts, and your streak stands.',
          )
        : null,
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
