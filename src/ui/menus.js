// Hub screens (shift select, gear, postcards, crew, settings) and the
// in-run overlays (mod draft, pause, shift summary).  All of it is paper and
// ink: see css/style.css for the print language, ui/icons.js for the glyphs.
import { h } from './hud.js';
import { icon } from './icons.js';
import { fmtNum } from '../core/util.js';
import { CHAPTERS, xpForLevel } from '../game/chapters.js';
import { GEAR, GEAR_BY_ID, SLOTS, MAX_GEAR_LEVEL, upgradeCost, gearDesc } from '../game/gear.js';
import { MODS, RARITY, TAGS, MOD_UNLOCK_LEVEL, MOD_BY_ID } from '../game/mods.js';
import { LANDMARKS, SETS } from '../game/landmarks.js';
import { CREW, CREW_HINT, CREW_PRICE } from '../player/crew.js';
import { TIMES } from '../world/sky.js';
import { todayStr } from '../game/run.js';
import { BUILD } from '../version.js';
import { MEDIA } from '../world/media.js';
import { wonPlates, applyPlate } from '../game/plates.js';
import { PERKS } from '../game/perks.js';
import { RIVALS, REMATCH_TIERS } from '../game/rival.js';
import { share, isFreed, showdownReady, district, RECRUIT, SHOWDOWN_SHARE } from '../game/campaign.js';
import { PACKAGES, DISTRICT_PACKAGE } from '../game/packages.js';
import { CREW_PERK } from '../player/crew.js';
import { SHIFT_TIME } from '../game/dispatch.js';

const stars = (n) => h('span', { class: 'stars' }, ...[0, 1, 2].map((i) => icon('star', i < n ? '' : 'off')));
const coins = (n) => [icon('coin'), ' ' + fmtNum(Math.floor(n))];
/** Square stamp carrying the glyph of a mod family or gear slot, inked in the rarity colour. */
const emblem = (glyph, rarity, locked = false) => h('div', { class: 'emb r-' + rarity }, icon(locked ? 'lock' : glyph));
// a crew member's badge: a face in their hood (or under their hair) on their hoodie colour
// a crew member's badge: their painted portrait in a ring of their second colour
const DISTRICT = { fidi: 'FiDi', downtown: 'Downtown', chelsea: 'Chelsea', midtown: 'Midtown', uptown: 'Uptown', harlem: 'Harlem' };
const DISTRICT_NAME = {
  fidi: 'Financial District',
  downtown: 'Downtown Loop',
  chelsea: 'Chelsea & Flatiron',
  midtown: 'Midtown',
  uptown: 'Uptown',
  harlem: 'Harlem & The Heights',
};
const fmtTime = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const crewBadge = (id, c) => `background:url(assets/icons/crew/${id}.webp) center/cover,${c.hoodie};border-color:${c.second}`;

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
    this.slot = 'gauntlet';
    for (let i = 0; i < CHAPTERS.length; i++) if (this.save.chapterUnlocked(i)) this.chapter = i;
  }

  click(fn, snd = 'click') {
    return () => {
      this.game.audio.play(snd, 0.6);
      fn();
    };
  }

  // ------------------------------------------------------------------ hub
  showHub(tab = this.tab) {
    // refreshing the same tab (equip, upgrade, a setting) keeps your place in the list
    const old = this.layer.querySelector('.body'),
      keep = tab === this.tab && old ? old.scrollTop : 0;
    this.tab = tab;
    const d = this.save.data,
      L = this.layer;
    L.classList.remove('hide');
    L.innerHTML = '';
    const body = h('div', { class: 'body', 'data-ui': true });
    const overScene = tab === 'shift' || tab === 'suits';
    const scr = h(
      'div',
      { class: 'screen ' + (overScene ? 'scrim' : 'solid'), 'data-ui': true },
      h(
        'div',
        { class: 'topbar' },
        h('div', { class: 'lvl' }, h('span', {}, d.level)),
        h(
          'div',
          { class: 'xp' },
          h('div', { class: 'n' }, 'Courier level ' + d.level + ' · ' + d.xp + '/' + xpForLevel(d.level) + ' XP'),
          h('div', { class: 'bar' }, h('i', { style: `width:${(d.xp / xpForLevel(d.level)) * 100}%` })),
        ),
        h('div', { class: 'wallet' }, ...coins(d.coins)),
      ),
      body,
      h(
        'div',
        { class: 'tabs' },
        ...[
          ['shift', 'City'],
          ['gear', 'Gear'],
          ['cards', 'Album'],
          ['suits', 'Crew'],
          ['more', 'More'],
        ].map(([id, name]) => h('button', { class: 'tab' + (tab === id ? ' on' : ''), onclick: this.click(() => this.showHub(id), 'tab') }, icon(id), name)),
      ),
    );
    if (this.game.applyUpdate) {
      scr.append(
        h(
          'button',
          {
            class: 'updchip',
            onclick: this.click(() => {
              this.game.applyUpdate();
            }),
          },
          'New version ready · tap to restart',
        ),
      );
    }
    L.append(scr);
    this.game.covered.hub = !overScene; // a paper tab hides the city completely: no need to draw it
    this['_' + tab](body);
    if (keep) body.scrollTop = keep;
    this.game.onHubTab(tab);
  }
  hideHub() {
    this.layer.classList.add('hide');
    this.layer.innerHTML = '';
    this.game.covered.hub = false;
  }

  _shift(body) {
    const d = this.save.data,
      g = this.game;
    const pr = g.open.progress();
    // the postcard view fills the top of the screen; the menu sits at the bottom, above the tabs
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    // the hub is the cover of this week's comic: the masthead, an issue box (the courier's level) and a blurb
    body.append(
      h(
        'div',
        { class: 'title cover' },
        h('div', { class: 'issue', 'aria-hidden': 'true' }, 'No.', h('b', {}, String(d.level)), h('small', {}, 'Courier ed.')),
        h('h1', {}, 'Skyhook', h('small', {}, 'New York')),
        h('div', { class: 'blurb' }, pr.pct < 0.02 ? 'The whole city is your line!' : Math.round(pr.pct * 100) + '% of the city on the map!'),
      ),
      h('div', { style: 'flex:1 0 14vh' }),
      h(
        'button',
        { class: 'btn', style: 'margin-bottom:14px', onclick: this.click(() => g.transition(() => g.startRoam(), g.roamMedium()), 'start') },
        'Scout New York',
        h('small', {}, Math.round(pr.pct * 100) + '% explored · shortcuts you find go on the dispatch map'),
      ),
      h('div', { class: 'sec', style: 'color:var(--gold);margin-top:4px' }, 'The campaign · win the city back from Halcyon'),
    );
    const today = todayStr(),
      dailyBest = d.daily[today];
    const ch = CHAPTERS[this.chapter],
      rec = district(this.save, ch.id);
    const step = (dir) =>
      this.click(() => {
        this.chapter = (this.chapter + CHAPTERS.length + dir) % CHAPTERS.length;
        this.showHub();
      }, 'tab');
    const unlocked = this.save.chapterUnlocked(this.chapter),
      freed = isFreed(this.save, ch.id),
      ready = showdownReady(this.save, ch.id),
      pct = Math.round(share(this.save, ch.id) * 100);
    const pkg = PACKAGES[DISTRICT_PACKAGE[ch.id]],
      who = RECRUIT[ch.id],
      reward = GEAR_BY_ID[ch.reward];
    // where the district stands: held, contested (its flagship will race you) or free
    const status = !unlocked ? 'Locked' : freed ? 'Free' : ready ? 'Contested' : 'Held by Halcyon';
    const picker = h(
      'div',
      { class: 'card sel district' + (freed ? ' freed' : ready ? ' ready' : '') },
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'ibtn', 'aria-label': 'Previous district', onclick: step(-1) }, icon('left')),
        h(
          'div',
          { class: 'grow', style: 'text-align:center' },
          h('div', { class: 'rar', style: '--rc:var(--red)' }, 'District ' + (this.chapter + 1) + ' of ' + CHAPTERS.length + ' · ' + TIMES[ch.time].label),
          h('h3', {}, ch.name),
          h('div', { class: 's' }, ch.sub),
        ),
        h('button', { class: 'ibtn', 'aria-label': 'Next district', onclick: step(1) }, icon('right')),
      ),
      h(
        'div',
        { class: 'mkt' },
        h('span', { class: 'st' }, status),
        h('div', { class: 'sb' }, h('i', { style: 'width:' + pct + '%' }), h('b', { style: 'left:' + SHOWDOWN_SHARE * 100 + '%' })),
        h('span', { class: 'k' }, 'You ' + pct + '%'),
      ),
      h(
        'div',
        { class: 'brings' },
        h('span', { class: 'pk', style: '--pc:' + pkg.ink }, icon(DISTRICT_PACKAGE[ch.id])),
        h('div', {}, h('b', {}, pkg.name + ' comes in'), h('span', {}, pkg.desc)),
      ),
      h(
        'div',
        { class: 'note', style: 'margin:6px 0 0;text-align:center' },
        freed
          ? 'Free since you beat ' + ch.boss.name + '. Best shift ' + fmtNum(rec.best || 0) + '.'
          : ready
            ? ch.boss.name + ' will race you for it: first to most stops frees ' + ch.name + '.'
            : 'Out-deliver Halcyon here (' + Math.round(SHOWDOWN_SHARE * 100) + '% of the deliveries) and ' + ch.boss.name + ' comes out to race.',
        !freed && who ? ' Free it and ' + CREW[who].name + ' joins (' + CREW_PERK[who].name + ')' + (reward ? ', with ' + reward.name : '') + '.' : '',
      ),
      h('div', { class: 'row', style: 'margin-top:6px;justify-content:center' }, stars(rec.stars || 0)),
      ...this._coverPick(),
    );
    const grip = !!d.gear.b_gecko && d.equip.boots === 'b_gecko';
    const go = (opts) => this.click(() => g.transition(() => g.startShift(this.chapter, opts), g.chapterMedium(CHAPTERS[this.chapter])), 'start');
    body.append(
      picker,
      h(
        'div',
        { class: 'btnrow', style: 'margin-top:0' },
        unlocked
          ? h('button', { class: 'btn y', onclick: go({}) }, 'Start shift', h('small', {}, Math.round(SHIFT_TIME / 60) + ' minutes · beat the drones'))
          : h('button', { class: 'btn', disabled: true }, icon('lock'), ' Locked', h('small', {}, 'Free ' + CHAPTERS[this.chapter - 1].name + ' first')),
        unlocked && ready
          ? h('button', { class: 'btn r', onclick: go({ showdown: true }) }, 'Showdown', h('small', {}, 'Race ' + ch.boss.name))
          : h(
              'button',
              { class: 'btn g', onclick: this.click(() => g.transition(() => g.startShift(null, { daily: today })), 'start') },
              'Daily',
              h('small', {}, dailyBest ? 'Best ' + fmtNum(dailyBest) : 'Same shift for everyone'),
            ),
      ),
      unlocked
        ? h(
            'div',
            { class: 'btnrow' },
            h(
              'button',
              { class: 'btn g', disabled: !grip, onclick: grip ? go({ rain: true }) : null },
              icon('rain'),
              ' Rain shift',
              h('small', {}, grip ? 'Half as much pay again · slick walls' : d.gear.b_gecko ? 'Wear the Gecko Soles' : 'Needs grip: Gecko Soles'),
            ),
            ready
              ? h(
                  'button',
                  { class: 'btn g', onclick: this.click(() => g.transition(() => g.startShift(null, { daily: today })), 'start') },
                  'Daily',
                  h('small', {}, dailyBest ? 'Best ' + fmtNum(dailyBest) : 'Same shift for everyone'),
                )
              : null,
          )
        : null,
    );
    g.previewChapter(this.chapter);
  }

  _gear(body) {
    const d = this.save.data;
    body.append(h('div', { class: 'sec', style: 'margin-top:2px' }, 'Loadout'));
    body.append(
      h(
        'div',
        { class: 'slots' },
        ...Object.entries(SLOTS).map(([slot, label]) => {
          const it = GEAR_BY_ID[d.equip[slot]];
          return h(
            'button',
            {
              class: 'slot' + (this.slot === slot ? ' on' : ''),
              onclick: this.click(() => {
                this.slot = slot;
                this.showHub();
              }, 'tab'),
            },
            h(
              'div',
              { class: 'row', style: 'gap:8px' },
              emblem(slot, it.rarity),
              h(
                'div',
                { class: 'grow' },
                h('div', { class: 'l' }, label),
                h('div', { class: 'n' }, it.name),
                h('div', { class: 'rar r-' + it.rarity }, 'Lv ' + d.gear[it.id]),
              ),
            ),
          );
        }),
      ),
    );
    body.append(h('div', { class: 'sec' }, SLOTS[this.slot] + ' options'));
    for (const it of GEAR.filter((x) => x.slot === this.slot)) {
      const lvl = d.gear[it.id] || 0,
        on = d.equip[this.slot] === it.id,
        cost = lvl ? upgradeCost(it, lvl) : 0;
      body.append(
        h(
          'div',
          { class: 'card r-' + it.rarity + (on ? ' sel' : '') + (lvl ? '' : ' lock') },
          h(
            'div',
            { class: 'row' },
            emblem(it.slot, it.rarity, !lvl),
            h(
              'div',
              { class: 'grow' },
              h('div', { class: 'rar' }, RARITY[it.rarity].name + (lvl ? ' · Level ' + lvl + (lvl >= MAX_GEAR_LEVEL ? ' max' : '') : '')),
              h('h3', { style: 'font-size:17px' }, it.name),
              h('div', { class: 's', style: 'color:var(--ink)' }, gearDesc(it, Math.max(1, lvl))),
            ),
          ),
          lvl
            ? h(
                'div',
                { class: 'btnrow' },
                h(
                  'button',
                  {
                    class: 'btn sm g',
                    disabled: on,
                    onclick: this.click(() => {
                      this.save.equip(it.id);
                      this.game.applyLoadout();
                      this.showHub();
                    }, 'equip'),
                  },
                  on ? 'Equipped' : 'Equip',
                ),
                lvl < MAX_GEAR_LEVEL
                  ? h(
                      'button',
                      {
                        class: 'btn sm y',
                        disabled: d.coins < cost,
                        onclick: () => {
                          if (this.save.upgrade(it.id)) {
                            this.game.audio.play('upgrade');
                            this.game.applyLoadout();
                            this.showHub();
                          }
                        },
                      },
                      'Upgrade ',
                      ...coins(cost),
                    )
                  : null,
              )
            : h('div', { class: 'note', style: 'margin-top:8px' }, 'Unlock: ' + it.source),
        ),
      );
    }
  }

  _cards(body) {
    const pr = this.game.open.progress(),
      pf = this.game.open.portfolio();
    body.append(
      h('div', { class: 'sec', style: 'margin-top:2px' }, 'The city · ' + Math.round(pr.pct * 100) + '% explored'),
      h(
        'div',
        { class: 'card' },
        ...pr.rows.map((r) => h('div', { class: 'kv' }, h('span', {}, r.label), h('b', {}, r.have + ' / ' + r.total))),
        h('div', { class: 'kv' }, h('span', {}, 'Good deeds'), h('b', {}, pr.deeds)),
      ),
    );
    // the Album holds the Portfolio (each district's own sets) and the postcards
    const views =
      pf.sets.length && this.game.open.mediaOn
        ? [
            ['portfolio', 'Portfolio'],
            ['postcards', 'Postcards'],
          ]
        : [['postcards', 'Postcards']]; // the Portfolio comes with the district looks
    views.push(['covers', 'Covers']); // summit covers: a long chain ending on a crown at sunset
    if (!views.some(([v]) => v === this.album)) this.album = views[0][0];
    body.append(
      h(
        'div',
        { class: 'seg', style: 'margin:12px 0 4px' },
        ...views.map(([v, label]) =>
          h(
            'button',
            {
              class: this.album === v ? 'on' : '',
              onclick: this.click(() => {
                this.album = v;
                this.showHub();
              }, 'tab'),
            },
            label,
          ),
        ),
      ),
    );
    if (this.album === 'portfolio') this._portfolio(body, pf);
    else if (this.album === 'covers') this._covers(body);
    else this._postcards(body);
  }

  /** The summit covers: frames taken when a chain of four or more ended on a crown at golden hour or sunset. */
  _covers(body) {
    const list = this.save.data.world.covers || [];
    body.append(
      h(
        'div',
        { class: 'card', style: 'margin-top:9px' },
        h(
          'div',
          { class: 'row' },
          h('div', { class: 'emb', style: '--rc:var(--gold)' }, icon('crowns')),
          h(
            'div',
            { class: 'grow' },
            h('h3', {}, list.length ? list.length + ' / 6 covers' : 'No covers yet'),
            h(
              'div',
              { class: 's' },
              'At golden hour or sunset, land a chain of four or more on top of a crown: that frame becomes a cover. The latest six are kept on this device.',
            ),
          ),
        ),
      ),
    );
    if (list.length)
      body.append(
        h(
          'div',
          { class: 'grid covers' },
          ...[...list]
            .reverse()
            .map((c) => h('div', { class: 'pc cover' }, h('img', { src: c.img, alt: c.caption, loading: 'lazy' }), h('div', { class: 'n' }, c.caption))),
        ),
      );
  }

  _postcards(body) {
    const d = this.save.data,
      n = this.save.landmarkCount();
    body.append(
      h(
        'div',
        { class: 'card', style: 'margin-top:9px' },
        h(
          'div',
          { class: 'row' },
          h('div', { class: 'emb', style: '--rc:var(--red)' }, icon('cards')),
          h(
            'div',
            { class: 'grow' },
            h('h3', {}, n + ' / ' + LANDMARKS.length + ' postcards'),
            h('div', { class: 's' }, 'Swing right up to a real landmark in any mode to collect its postcard. Complete a set for a permanent perk.'),
          ),
        ),
      ),
    );
    for (const [key, set] of Object.entries(SETS)) {
      const list = LANDMARKS.filter((l) => l.set === key),
        got = list.filter((l) => d.landmarks[l.id]).length,
        done = got === list.length;
      body.append(
        h('div', { class: 'sec' }, set.name + ' · ' + got + '/' + list.length),
        h(
          'div',
          { class: 'note', style: 'margin:-3px 2px 9px;' + (done ? 'color:var(--teal);font-weight:700' : '') },
          (done ? 'Active: ' : 'Set perk: ') + set.perk,
        ),
        h(
          'div',
          { class: 'grid' },
          ...list.map((l) =>
            d.landmarks[l.id]
              ? h('div', { class: 'pc' }, h('div', { class: 'n' }, l.name), h('div', { class: 'f' }, l.fact))
              : h('div', { class: 'pc no' }, h('div', { class: 'n' }, 'Not found yet'), h('div', { class: 'f' }, 'Somewhere in ' + set.name)),
          ),
        ),
      );
    }
  }

  /** Variant covers: once a district's main set is complete, the hub's cover can be printed in that district's medium. */
  _coverPick() {
    const covers = this.game.open.portfolio().covers,
      d = this.save.data;
    if (!covers.size || d.settings.media === false) return [];
    const opts = [['', 'Own medium'], ...MEDIA.filter((m) => covers.has(m.id)).map((m) => [m.id, m.plate])];
    return [
      h(
        'div',
        { class: 'seg', style: 'margin-top:9px' },
        ...opts.map(([v, label]) =>
          h(
            'button',
            {
              class: (d.cover || '') === v ? 'on' : '',
              onclick: this.click(() => {
                d.cover = v;
                this.save.commit();
                this.showHub();
              }, 'tab'),
            },
            label,
          ),
        ),
      ),
    ];
  }

  /**
   * The Portfolio: one page per district, laid out in that district's medium (the folio, the zine, the portfolio
   * box, the sign, the picture book and the print portfolio).  Each page holds the district's sets with their
   * quarter milestones, the perk and variant cover its main set earns, and its rival: the record, the rematch
   * that comes next, and the plate to wear.  A finished main set becomes readable, a piece at a time.
   */
  _portfolio(body, pf) {
    const d = this.save.data,
      got = d.world.pages || {};
    const here = this.game.mediumIdAt ? MEDIA.findIndex((m) => m.id === this.game.roamMedium()) : -1;
    if (this.folio == null) this.folio = here >= 0 ? here : 0;
    const count = (mi) => pf.sets.filter((s) => s.mi === mi).reduce((a, s) => [a[0] + s.have, a[1] + s.all.length], [0, 0]);
    body.append(
      h(
        'div',
        { class: 'pf-tabs' },
        ...MEDIA.map((m, mi) => {
          const [a, b] = count(mi);
          return h(
            'button',
            {
              class: 'pf-chip m-' + m.id + (this.folio === mi ? ' on' : ''),
              onclick: this.click(() => {
                this.folio = mi;
                this.showHub();
              }, 'tab'),
            },
            DISTRICT[m.district] || m.district,
            h('small', {}, a + '/' + b),
          );
        }),
      ),
    );
    const m = MEDIA[this.folio],
      mi = this.folio,
      perk = PERKS[m.id],
      sets = pf.sets.filter((s) => s.mi === mi);
    const main = sets.find((s) => s.main),
      whole = (s) => s.all.length && s.have === s.all.length,
      [have, all] = count(mi);
    const page = h(
      'div',
      { class: 'folio m-' + m.id },
      h(
        'div',
        { class: 'fh' },
        h('div', { class: 'k' }, m.name + ' · ' + (DISTRICT_NAME[m.district] || m.district)),
        h('h3', {}, perk ? perk.object : m.name),
        h('div', { class: 'c' }, have + ' of ' + all + ' found'),
      ),
    );
    for (const s of sets) page.append(...this._folioSet(s, got, s.main && whole(s)));
    // what the main set earns
    if (main && perk) {
      const done = whole(main),
        cover = pf.covers.has(m.id);
      page.append(
        h(
          'div',
          { class: 'fx' + (done ? ' on' : '') },
          h('b', {}, done ? 'Perk, active' : 'Perk'),
          h('span', {}, perk.perk + (done ? '' : ' · finish the ' + main.name.toLowerCase())),
        ),
        h(
          'div',
          { class: 'fx' + (cover ? ' on' : '') },
          h('b', {}, 'Variant cover'),
          cover
            ? h(
                'button',
                {
                  class: 'btn sm' + ((d.cover || '') === m.id ? ' g' : ' y'),
                  disabled: d.settings.media === false,
                  onclick: this.click(() => {
                    d.cover = d.cover === m.id ? '' : m.id;
                    this.save.commit();
                    this.showHub();
                  }, 'tab'),
                },
                (d.cover || '') === m.id ? 'On the hub' : 'Use on the hub',
              )
            : h('span', {}, 'The ' + m.plate + ' cover, for the whole ' + main.name.toLowerCase()),
        ),
      );
    }
    // the district's rival: the record, the next rematch, and the plate their tool unlocks
    if (RIVALS[m.id]) {
      const r = d.rivals[m.id] || {},
        t = Math.min(r.wins || 0, REMATCH_TIERS),
        won = !!d.plates[m.id];
      const line = !r.wins
        ? (r.runs ? 'Lost ' + r.runs + (r.runs > 1 ? ' races' : ' race') + ' so far · ' : 'Not raced yet · ') + RIVALS[m.id].blurb
        : 'Beaten ' +
          (r.wins > 1 ? r.wins + ' times' : 'once') +
          ' · best ' +
          fmtTime(r.best || 0) +
          ' · ' +
          (r.top ? 'beaten at full pace' : 'next: rematch ' + t + ' of ' + REMATCH_TIERS + ', faster');
      page.append(
        h(
          'div',
          { class: 'fr' },
          h('div', { class: 'grow' }, h('b', {}, m.rival), h('div', { class: 's' }, line)),
          won
            ? h(
                'button',
                {
                  class: 'btn sm' + (d.plate === m.id ? ' g' : ' y'),
                  onclick: this.click(() => {
                    d.plate = d.plate === m.id ? '' : m.id;
                    this.save.commit();
                    applyPlate(this.game);
                    this.showHub();
                  }, 'tab'),
                },
                d.plate === m.id ? 'Wearing the plate' : 'Wear the ' + m.plate + ' plate',
              )
            : h('span', { class: 'note' }, 'Wins the ' + m.tool),
        ),
      );
    }
    body.append(page);
  }

  /** One set on a Portfolio page: its name, the quarter milestones, the pieces, and a way to read it once whole. */
  _folioSet(s, got, readable) {
    const tag = (q) => (s.tag ? s.tag(q) : (s.kind === 'zine' ? 'p. ' : 'no. ') + q.n);
    const pips = h('span', { class: 'pips', 'aria-label': s.ms + ' of 4 milestones' }, ...[1, 2, 3, 4].map((k) => h('i', { class: s.ms >= k ? 'on' : '' })));
    const out = [
      h('div', { class: 'fs' }, h('span', { class: 'grow' }, s.name + (s.main ? '' : ' · side set')), pips, h('b', {}, s.have + '/' + s.all.length)),
    ];
    // the neon letters are one sign: each letter found is lit
    if (s.phrase) {
      let i = 0;
      out.push(
        h(
          'div',
          { class: 'pf-sign' + (s.have === s.all.length ? ' lit' : '') },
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
    if (readable)
      out.push(
        h(
          'button',
          { class: 'btn sm y read', onclick: this.click(() => this._reader(s, 0), 'tab') },
          icon('cards'),
          ' Read ' + (PERKS[MEDIA[s.mi].id] || {}).object.toLowerCase(),
        ),
      );
    out.push(
      h(
        'div',
        { class: 'grid pf' },
        ...s.all.map((q) =>
          got[q.id]
            ? h('div', { class: 'pc pf-' + s.kind }, h('div', { class: 'n' }, tag(q)), h('div', { class: 'f' }, q.title))
            : h('div', { class: 'pc no' }, h('div', { class: 'n' }, tag(q)), h('div', { class: 'f' }, 'Somewhere in ' + q.hood.name)),
        ),
      ),
    );
    return out;
  }

  /** A finished main set, read a piece at a time: each piece as it is printed in the city, with its title. */
  _reader(s, i) {
    const q = s.all[i],
      m = MEDIA[s.mi],
      kind = this.game.entities.pickupKinds[q.kind];
    const art = h('canvas', { class: 'art', width: 10, height: 10 });
    const src = kind && kind[1].map && kind[1].map.image;
    if (src) {
      art.width = src.width;
      art.height = src.height;
      art.getContext('2d').drawImage(src, 0, 0);
    }
    const go = (k) => this.click(() => this._reader(s, (k + s.all.length) % s.all.length), 'tab');
    this._overlay(
      'inkbg',
      h(
        'div',
        { class: 'center reader m-' + m.id },
        h('div', { class: 'k' }, (PERKS[m.id] || {}).object + ' · ' + (i + 1) + ' of ' + s.all.length),
        art,
        h('h3', {}, q.title),
        h('div', { class: 's' }, (s.tag ? s.tag(q) : 'no. ' + q.n) + ' · found in ' + q.hood.name),
        h(
          'div',
          { class: 'btnrow' },
          h('button', { class: 'btn g', 'aria-label': 'Previous', onclick: go(i - 1) }, icon('left')),
          h('button', { class: 'btn g', onclick: this.click(() => this.closeOverlay(), 'back') }, 'Close'),
          h('button', { class: 'btn g', 'aria-label': 'Next', onclick: go(i + 1) }, icon('right')),
        ),
      ),
    );
  }

  _suits(body) {
    const d = this.save.data;
    body.append(h('div', { style: 'height:36vh' }));
    // plates: won from the district rivals, the courier printed in that district's medium wherever they swing
    const won = wonPlates(this.save);
    if (won.length && d.settings.media !== false) {
      // plates are part of the district looks
      body.append(
        h(
          'div',
          { class: 'card' },
          h('h3', { style: 'margin-bottom:7px' }, 'Plate'),
          h(
            'div',
            { class: 'seg' },
            ...[{ id: '', plate: 'Comic' }, ...won].map((m) =>
              h(
                'button',
                {
                  class: (d.plate || '') === m.id ? 'on' : '',
                  onclick: this.click(() => {
                    d.plate = m.id;
                    this.save.commit();
                    applyPlate(this.game);
                    this.showHub();
                  }, 'tab'),
                },
                m.plate,
              ),
            ),
          ),
          h(
            'div',
            { class: 'note', style: 'margin:6px 0 0' },
            "Your courier is printed in the plate you pick, in every district. Beat a district's rival to win its plate.",
          ),
        ),
      );
    }
    for (const [id, c] of Object.entries(CREW)) {
      const own = !!d.suits[id],
        on = d.suit === id,
        price = CREW_PRICE[id] || 0,
        afford = d.coins >= price;
      // someone not yet on the crew can be earned (the hint) or hired outright with tips
      body.append(
        h(
          'button',
          {
            class: 'card suit' + (on ? ' sel' : '') + (own ? '' : ' lock'),
            style: 'width:100%;text-align:left;display:flex',
            onclick: () => {
              if (!own) {
                if (!price || !afford) {
                  this.game.audio.play('deny', 0.6);
                  return;
                }
                this.save.addCoins(-price);
                d.suits[id] = 1;
              }
              d.suit = id;
              this.save.commit();
              this.game.avatar.setSuit(id);
              this.game.audio.play(own ? 'equip' : 'upgrade');
              this.showHub();
            },
          },
          h('div', { class: 'sw', style: crewBadge(id, c) }),
          h(
            'div',
            { class: 'grow' },
            h('h3', { style: 'font-size:18px' }, c.name, h('span', { class: 's', style: 'font-weight:400' }, ' · ' + c.from)),
            h(
              'div',
              { class: 's' },
              own ? (on ? 'On the line now' : c.blurb) : (CREW_HINT[id] || 'Locked') + (price ? ' · or hire for ' + fmtNum(price) + ' tips' : ''),
            ),
            CREW_PERK[id] ? h('div', { class: 'perk' }, h('b', {}, CREW_PERK[id].name), ' · ' + CREW_PERK[id].desc) : null,
          ),
          own ? (on ? icon('check') : null) : price && afford ? h('span', { class: 'btn sm y', style: 'pointer-events:none' }, ...coins(price)) : icon('lock'),
        ),
      );
    }
    this.game.previewSuit();
  }

  /** The playtest notes (src/ui/playtest.js), shown and copied. */
  _playtestNotes() {
    const text = this.game.playtest.notes();
    const ta = h('textarea', { class: 'code', readonly: true, rows: 14, 'aria-label': 'Playtest notes' });
    ta.value = text;
    const copy = h(
      'button',
      {
        class: 'btn sm',
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(text);
            copy.textContent = 'Copied';
          } catch (e) {
            ta.select();
            copy.textContent = 'Select and copy';
          }
        },
      },
      'Copy notes',
    );
    this._overlay(
      'solid',
      h(
        'div',
        { class: 'body' },
        h('div', { class: 'sec', style: 'margin-top:calc(var(--sat) + 18px)' }, 'Playtest notes'),
        h(
          'div',
          { class: 'card' },
          ta,
          h(
            'div',
            { class: 'btnrow', style: 'margin-top:10px' },
            copy,
            h('button', { class: 'btn sm g', onclick: this.click(() => this.closeOverlay(), 'back') }, 'Done'),
          ),
        ),
      ),
    );
  }

  /** Show the backup code, with a copy button. */
  _backup() {
    const code = this.save.exportCode();
    const ta = h('textarea', { class: 'code', readonly: true, rows: 4, 'aria-label': 'Backup code' });
    ta.value = code;
    const copy = h(
      'button',
      {
        class: 'btn sm',
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(code);
            copy.textContent = 'Copied';
          } catch (e) {
            ta.select();
            copy.textContent = 'Select and copy';
          }
        },
      },
      'Copy code',
    );
    this._overlay(
      'solid',
      h(
        'div',
        { class: 'body' },
        h('div', { class: 'sec', style: 'margin-top:calc(var(--sat) + 18px)' }, 'Backup code'),
        h(
          'div',
          { class: 'card' },
          h(
            'div',
            { class: 'note', style: 'margin-bottom:8px' },
            'This code is your whole profile: level, tips, gear, crew and the city you have explored. Paste it into Restore on any device.',
          ),
          ta,
          h(
            'div',
            { class: 'btnrow', style: 'margin-top:10px' },
            copy,
            h('button', { class: 'btn sm g', onclick: this.click(() => this.closeOverlay(), 'back') }, 'Done'),
          ),
        ),
      ),
    );
  }
  /** Paste a backup code to replace this profile. */
  _restore() {
    const ta = h('textarea', { class: 'code', rows: 4, placeholder: 'SKY1.…', 'aria-label': 'Paste a backup code' });
    const msg = h('div', { class: 'note', style: 'margin-top:8px;min-height:18px' });
    this._overlay(
      'solid',
      h(
        'div',
        { class: 'body' },
        h('div', { class: 'sec', style: 'margin-top:calc(var(--sat) + 18px)' }, 'Restore progress'),
        h(
          'div',
          { class: 'card' },
          h('div', { class: 'note', style: 'margin-bottom:8px' }, 'Paste a backup code. It replaces everything on this device.'),
          ta,
          msg,
          h(
            'div',
            { class: 'btnrow', style: 'margin-top:10px' },
            h(
              'button',
              {
                class: 'btn sm',
                onclick: () => {
                  let okay = false;
                  try {
                    okay = this.save.importCode(ta.value);
                  } catch (e) {
                    okay = false;
                  }
                  if (!okay) {
                    msg.textContent = 'That code did not work. Check it was copied whole.';
                    this.game.audio.play('deny', 0.6);
                    return;
                  }
                  location.reload();
                },
              },
              'Restore',
            ),
            h('button', { class: 'btn sm g', onclick: this.click(() => this.closeOverlay(), 'back') }, 'Cancel'),
          ),
        ),
      ),
    );
  }

  _more(body) {
    const d = this.save.data,
      s = d.settings,
      g = this.game;
    const slider = (label, key) =>
      h(
        'div',
        {},
        h('div', { class: 'row' }, h('div', { class: 'grow' }, label), h('span', { class: 'note' }, Math.round(s[key] * 100) + '%')),
        h('input', {
          type: 'range',
          min: 0,
          max: 100,
          value: Math.round(s[key] * 100),
          oninput: (e) => {
            s[key] = e.target.value / 100;
            e.target.previousSibling.lastChild.textContent = e.target.value + '%';
            g.audio.applyVolumes();
          },
          onchange: () => this.save.commit(),
        }),
      );
    const seg = (key, opts) =>
      h(
        'div',
        { class: 'seg' },
        ...opts.map(([v, label]) =>
          h(
            'button',
            {
              class: s[key] === v ? 'on' : '',
              onclick: this.click(() => {
                s[key] = v;
                this.save.commit();
                g.applySettings();
                this.showHub();
              }, 'tab'),
            },
            label,
          ),
        ),
      );
    body.append(
      h('div', { class: 'sec', style: 'margin-top:2px' }, 'How to play'),
      h(
        'div',
        { class: 'card' },
        ...[
          ['hold', 'Hold', 'In the air, fire your line and swing. On the ground, run. On a wall, climb.'],
          ['drag', 'Drag sideways', 'Steer. The thumb-stick appears wherever you touch.'],
          ['release', 'Let go on the upswing', 'A well-timed release is a PERFECT: more speed and more Flow.'],
          ['up', 'Flick up', 'Boost in the air, jump on the ground or off a wall.'],
          ['down', 'Flick down', 'Dive straight down onto a pin. Hold on the way down to catch a line out of the fall.'],
          ['tap', 'Tap', 'Zip to a ledge, or strike a marked drone in the open city. On the street, tap to jump, then hold to swing.'],
        ].map(([gph, a, b]) => h('div', { class: 'how' }, h('div', { class: 'g' }, icon(gph)), h('div', {}, h('b', {}, a), h('span', {}, b)))),
        h('div', { class: 'note' }, 'Keyboard: Space = hold, A/D = steer, W = boost, S = dive, E = tap.'),
      ),
      h('div', { class: 'sec' }, 'The job'),
      h(
        'div',
        { class: 'card' },
        ...[
          ['delivery', 'Take orders', 'A gold pin is a pickup, a teal pin the drop. The card at the top points the way and names the cross streets.'],
          [
            'drone',
            'Beat the drones',
            'Every order has a Halcyon drone on it. It flies straight at a steady speed: a good line beats it. Leave an order and the drone takes it.',
          ],
          ['pack', 'Stack the bag', 'Two orders at once both pay more. Each kind of package changes how you swing.'],
          ['cross', 'Three strikes', 'A late or broken order pays nothing and is a strike. Three and the shift is over.'],
          ['boss', 'Free the district', 'Take half the deliveries and the district’s flagship races you. Win, and a new courier joins.'],
        ].map(([gph, a, b]) => h('div', { class: 'how' }, h('div', { class: 'g' }, icon(gph)), h('div', {}, h('b', {}, a), h('span', {}, b)))),
      ),
      h('div', { class: 'sec' }, 'Settings'),
      h(
        'div',
        { class: 'card' },
        slider('Sound effects', 'sfx'),
        slider('Music', 'music'),
        h('div', { class: 'setl' }, 'Graphics'),
        seg('quality', [
          ['auto', 'Auto'],
          ['low', 'Battery'],
          ['high', 'Sharp'],
        ]),
        h('div', { class: 'setl' }, 'Look'),
        seg('print', [
          [true, 'Comic print'],
          [false, 'Clean'],
        ]),
        h('div', { class: 'setl' }, 'Hero animation'),
        seg('anim', [
          ['smooth', 'Smooth'],
          ['twos', 'On twos'],
        ]),
        h('div', { class: 'setl' }, 'Districts'),
        seg('media', [
          [true, 'Freed ones print'],
          [false, 'All comic'],
        ]),
        h(
          'div',
          { class: 'note', style: 'margin:5px 0 0' },
          'A district Halcyon holds is printed in its grey. Free one and it prints in its own medium (engraving, photocopy, silkscreen, neon, watercolour, linocut), with its own pieces to collect, rival plates and boss disguises. All comic keeps the whole city in the plain comic print.',
        ),
        h('div', { class: 'setl' }, 'Frame rate'),
        seg('fpsCap', [
          [0, 'Smooth'],
          [30, '30 · saves battery'],
        ]),
        h('div', { class: 'setl' }, 'Haptics (where supported)'),
        seg('haptics', [
          [true, 'On'],
          [false, 'Off'],
        ]),
      ),
      h('div', { class: 'sec' }, 'Comfort'),
      h(
        'div',
        { class: 'card' },
        h('div', { class: 'setl' }, 'Finding the address'),
        seg('nav', [
          ['bearing', 'Bearing + streets'],
          ['arrow', 'Full arrow (assist)'],
        ]),
        h(
          'div',
          { class: 'note', style: 'margin:5px 0 0' },
          'On a shift the dispatch card points the way as the crow flies and names the cross streets. Assist adds an arrow at the edge of the screen.',
        ),
        h('div', { class: 'setl' }, 'Camera motion'),
        seg('motion', [
          ['auto', 'Auto'],
          ['full', 'Full'],
          ['reduced', 'Reduced'],
        ]),
        h(
          'div',
          { class: 'note', style: 'margin:5px 0 0' },
          'Reduced calms the camera kick, shake, speed lines and screen flashes. Auto follows your device setting.',
        ),
        h('div', { class: 'setl' }, 'Steering sensitivity'),
        seg('sensitivity', [
          [0.75, 'Low'],
          [1, 'Normal'],
          [1.35, 'High'],
        ]),
        h('div', { class: 'setl' }, 'Playing thumb'),
        seg('lefty', [
          [false, 'Right'],
          [true, 'Left'],
        ]),
        h('div', { class: 'note', style: 'margin:5px 0 0' }, 'Left moves the speed readout and the trick chain out from under your thumb.'),
        h(
          'button',
          {
            class: 'btn sm g',
            style: 'margin-top:12px',
            onclick: this.click(() => {
              s.tutorialDone = false;
              s.tutorialStep = 0;
              this.save.commit();
              g.transition(() => g.startRoam(), g.roamMedium());
            }, 'start'),
          },
          'Replay the training',
        ),
      ),
      h('div', { class: 'sec' }, 'Playtesting'),
      h(
        'div',
        { class: 'card' },
        h(
          'div',
          { class: 'note', style: 'margin:0 0 10px' },
          'Testing on a phone? After a few shifts, copy the notes (this device, your settings, how each shift went, the frame rate) and paste them into a message. Open the game with ?playtest for a flag button that marks confusing moments.',
        ),
        h('button', { class: 'btn sm g', onclick: this.click(() => this._playtestNotes()) }, 'Copy playtest notes'),
      ),
      h('div', { class: 'sec' }, 'Your progress'),
      h(
        'div',
        { class: 'card' },
        h(
          'div',
          { class: 'note', style: 'margin:0 0 10px' },
          'Progress lives in this browser. Keep a backup code somewhere safe to move to another device, or to recover after clearing site data.',
        ),
        h(
          'div',
          { class: 'btnrow' },
          h('button', { class: 'btn sm g', onclick: this.click(() => this._backup()) }, 'Back up'),
          h('button', { class: 'btn sm g', onclick: this.click(() => this._restore()) }, 'Restore'),
        ),
      ),
      h('div', { class: 'sec' }, 'Mod codex · ' + MODS.filter((m) => (MOD_UNLOCK_LEVEL[m.id] || 1) <= d.level).length + '/' + MODS.length),
      h(
        'div',
        { class: 'card' },
        h(
          'div',
          { class: 'note', style: 'margin-bottom:10px' },
          'Mods are drafted during a shift. New ones join the pool as your courier level rises. The glyph shows the family, the colour shows the rarity.',
        ),
        ...MODS.map((m) => {
          const lv = MOD_UNLOCK_LEVEL[m.id] || 1,
            own = lv <= d.level;
          return h(
            'div',
            { class: 'how r-' + m.rarity, style: own ? '' : 'opacity:.5' },
            h('div', { class: 'g' }, icon(own ? m.tag : 'lock')),
            h(
              'div',
              {},
              h('b', {}, m.name + ' · ' + TAGS[m.tag]),
              h('span', {}, own ? m.desc + (m.max > 1 ? ' Stacks x' + m.max + '.' : '') : 'Unlocks at courier level ' + lv),
            ),
          );
        }),
      ),
      h('div', { class: 'sec' }, 'Career'),
      h(
        'div',
        { class: 'card' },
        ...[
          ['Shifts worked', d.stats.shifts],
          ['Calls completed', d.stats.calls],
          ['Drones downed', d.stats.drones],
          ['Perfect releases', d.stats.perfects],
          ['Distance travelled', (d.stats.distance / 1609).toFixed(1) + ' mi'],
          ['Top speed', Math.round(d.stats.topSpeed * 2.237) + ' mph'],
          ['Best Flow', 'x' + (1 + Math.min(4, Math.floor((d.stats.bestFlow || 0) / 20)))],
          ['Time on the job', Math.floor((d.stats.playTime || 0) / 3600) + ' h ' + Math.floor(((d.stats.playTime || 0) % 3600) / 60) + ' min'],
          ['Good deeds', d.world.deeds || 0],
          ['Postcards', this.save.landmarkCount() + '/' + LANDMARKS.length],
        ].map(([k, v]) => h('div', { class: 'kv' }, h('span', {}, k), h('b', {}, v))),
      ),
      h('div', { class: 'sec' }, 'Credits'),
      h('div', {
        class: 'card note',
        html: `City: NYC Open Data — Building Footprints, Street Centerline (OTI), Borough Boundaries (DCP), Parks Properties and the 2015 Street Tree Census (NYC Parks), the Planimetric Database (OTI).<br>Park paths, woods, lawns and piers: © OpenStreetMap contributors (ODbL).<br><br>
        Hero &amp; animations: Quaternius, Universal Animation Library 1 &amp; 2 (CC0).<br>Drones &amp; boss: Quaternius, Sci-Fi Essentials Kit (CC0).<br>Traffic, trees, street fixtures and people: modelled for this game.<br>
        Music: Abstraction, Music Loop Bundle (CC0).<br>Sound: Chequered Ink, Kronbits (CC0); <b>Whoosh Sound Effects by Tagirijus (CC BY 4.0)</b>.<br>
        Fonts: Bangers, Comic Neue, Cinzel, Poiret One, Caveat Brush and Alfa Slab One (SIL OFL 1.1); Jupiteroid by GGBotNet (CC0); Permanent Marker by Font Diner (Apache 2.0).<br>Engine: three.js (MIT).<br><br>Sources and links for every asset are in CREDITS.md.`,
      }),
      h(
        'button',
        {
          class: 'btn sm r',
          style: 'margin:6px 0 10px',
          onclick: () => {
            if (confirm('Erase all progress? This cannot be undone.')) {
              this.save.reset();
              location.reload();
            }
          },
        },
        'Reset progress',
      ),
      h('div', { class: 'note lab', style: 'margin:0 2px 20px;opacity:.7' }, 'Skyhook NYC · build ' + BUILD),
    );
  }

  // ------------------------------------------------------------------ overlays
  closeOverlay() {
    this.over.classList.add('hide');
    this.over.innerHTML = '';
    this.game.covered.over = false;
  }
  _overlay(cls, ...kids) {
    this.over.innerHTML = '';
    this.over.classList.remove('hide');
    this.game.covered.over = cls === 'solid' || cls === 'inkbg';
    const s = h('div', { class: 'screen ' + cls, 'data-ui': true }, ...kids);
    this.over.append(s);
    return s;
  }

  heldRow(held) {
    const ids = Object.keys(held);
    if (!ids.length) return h('div', { class: 'note', style: 'text-align:center' }, 'No mods yet');
    return h(
      'div',
      { class: 'held' },
      ...ids.map((id) => {
        const m = MOD_BY_ID[id];
        return h('span', { class: 'r-' + m.rarity, title: m.name }, icon(m.tag), held[id] > 1 ? h('b', {}, 'x' + held[id]) : null);
      }),
    );
  }

  draft(choices, run, onPick) {
    const opened = performance.now();
    this._overlay(
      'inkbg',
      h(
        'div',
        { class: 'center draft' },
        h('h2', {}, 'Pick a mod'),
        h('div', { class: 'sub' }, (run.dispatch ? run.dispatch.tally.delivered + ' delivered' : 'Showdown') + ' · your build so far'),
        this.heldRow(run.held),
        h('div', { style: 'height:16px' }),
        // a tap meant for the game (a strike, a zip) can land on the cards as they appear: ignore taps until they have risen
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
            h('div', { class: 'stub' }, icon(m.tag)),
            h(
              'div',
              { class: 'info' },
              h('div', { class: 'rar' }, RARITY[m.rarity].name + ' · ' + TAGS[m.tag]),
              h('div', { class: 'n' }, m.name),
              h('div', { class: 'd' }, m.desc),
              h(
                'div',
                { class: 'st' },
                run.held[m.id] ? 'Owned x' + run.held[m.id] + ', becomes x' + (run.held[m.id] + 1) : m.max > 1 ? 'Stacks up to x' + m.max : 'One of a kind',
              ),
            ),
          ),
        ),
      ),
    );
  }

  pause(run, { onResume, onQuit, onRestart, onMap }) {
    const ch = run.chapter;
    this._overlay(
      'inkbg',
      h(
        'div',
        { class: 'center draft' },
        h('h2', {}, 'Paused'),
        h(
          'div',
          { class: 'sub' },
          run.roam
            ? this.game.districtName || 'New York'
            : ch.name +
                (run.dispatch ? ' · ' + run.dispatch.tally.delivered + ' delivered · ' + fmtTime(Math.max(0, run.dispatch.clock)) + ' left' : ' · showdown'),
        ),
        run.roam
          ? h('div', { class: 'sub', style: 'margin-top:6px;opacity:.8' }, Math.round(this.game.open.progress().pct * 100) + '% of the city explored')
          : this.heldRow(run.held),
        h('div', { style: 'height:18px' }),
        h(
          'button',
          {
            class: 'btn',
            onclick: this.click(() => {
              this.closeOverlay();
              onResume();
            }),
          },
          'Resume',
        ),
        run.roam && run.state === 'call'
          ? h(
              'button',
              {
                class: 'btn g',
                style: 'margin-top:9px',
                onclick: this.click(() => {
                  this.closeOverlay();
                  run.finishCall(false, 0, 'Job dropped');
                  onResume();
                }, 'back'),
              },
              'Drop this job',
            )
          : null,
        h(
          'div',
          { class: 'btnrow' },
          run.roam
            ? h(
                'button',
                {
                  class: 'btn g',
                  onclick: this.click(() => {
                    this.closeOverlay();
                    onMap();
                  }),
                },
                'City map',
              )
            : h(
                'button',
                {
                  class: 'btn g',
                  onclick: this.click(() => {
                    this.closeOverlay();
                    onRestart();
                  }),
                },
                'Restart',
              ),
          h(
            'button',
            {
              class: 'btn g',
              onclick: this.click(() => {
                this.closeOverlay();
                onQuit();
              }, 'back'),
            },
            run.roam ? 'To hub' : 'End shift',
          ),
        ),
      ),
    );
  }

  /** The shift's best moments, captured as they happened, laid out as a comic page with captions. */
  _page() {
    const snaps = this.game.snaps || [];
    if (!snaps.length) return [];
    const page = h(
      'div',
      { class: 'page' + (snaps.length === 1 ? ' one' : '') },
      ...snaps.map((sn, i) => {
        const img = h('img', { alt: sn.caption, src: sn.img.toDataURL('image/jpeg', 0.82) });
        return h('figure', { class: 'panel', style: '--i:' + i }, img, h('figcaption', {}, sn.caption));
      }),
    );
    return [h('div', { class: 'sec' }, 'This shift, in panels'), page];
  }

  summary(r, onDone) {
    const body = h('div', { class: 'body' });
    const unl = (u) =>
      u.type === 'level'
        ? ['level', 'Courier level ' + u.level]
        : u.type === 'mod'
          ? [u.mod.tag, 'New mod in the pool: ', u.mod.name]
          : u.type === 'gear'
            ? [u.gear.slot, 'New gear: ', u.gear.name]
            : u.type === 'suit'
              ? ['suits', 'Joined the crew: ', CREW[u.suit].name]
              : u.type === 'tips'
                ? ['coin', 'Level ' + u.level + ' bonus: ', u.n + ' tips']
                : u.type === 'district'
                  ? ['shift', 'District open: ', DISTRICT_NAME[u.id]]
                  : ['cards', 'Set complete: ', u.set.name + ' — ' + u.set.perk];
    const D = r.dispatch,
      sd = r.showdown,
      m = r.market;
    const title = sd ? (r.victory ? r.chapter.name + ' is free' : 'Beaten to the door') : r.victory ? 'Shift report' : 'Off shift';
    // the shift report: what you delivered, what Halcyon got, and where the district stands now
    const report = D
      ? [
          ['Delivered', D.delivered + (D.stacked ? ' · ' + D.stacked + ' stacked' : '') + (D.photo ? ' · ' + D.photo + ' by a whisker' : '')],
          D.combos || D.regulars ? ['Combos · regulars', (D.combos || 0) + ' · ' + (D.regulars || 0)] : null,
          ['Late (Halcyon first)', D.late],
          ['Broken or spilled', D.broken],
          ['Left to Halcyon', D.lost],
          ['Pay', coins(D.pay)],
          ['Tips (style, lead)', coins(D.tips)],
          ['Average lead on the drone', D.delivered ? Math.round(D.lead) + ' s' : '—'],
          D.best ? ['Best delivery', [coins(D.best.paid), ' · ' + PACKAGES[D.best.type].name]] : null,
          ['Total tips', coins(r.coins)],
          ['XP earned', '+' + fmtNum(r.xp)],
        ]
      : sd
        ? [
            ['Stops', sd.mine + ' yours · ' + sd.theirs + ' ' + r.chapter.boss.name + "'s"],
            ['Tips earned', coins(r.coins)],
            ['XP earned', '+' + fmtNum(r.xp)],
            ['Top speed', Math.round(r.stat.topSpeed * 2.237) + ' mph'],
          ]
        : [
            ['Tips earned', coins(r.coins)],
            ['XP earned', '+' + fmtNum(r.xp)],
          ];
    const parts = [
      h(
        'div',
        { class: 'res ' + (r.victory ? 'win' : 'lose'), style: 'padding-top:calc(var(--sat) + 22px)' },
        h(
          'div',
          { class: 'rar', style: 'text-align:center' },
          (r.daily ? 'Daily shift · ' : sd ? 'Showdown · ' : D && D.rain ? 'Rain shift · ' : '') + r.chapter.name,
        ),
        h('h2', {}, title),
        r.victory ? stars(r.stars) : h('div', { class: 'note', style: 'text-align:center;margin:8px 0' }, r.reason),
        h('div', { class: 'big' }, fmtNum(r.score)),
        h('div', { class: 'rar', style: 'text-align:center;margin:2px 0 14px;' + (r.newBest ? '--rc:var(--red)' : '') }, r.newBest ? 'New best' : 'Score'),
      ),
      ...this._page(),
      m
        ? h(
            'div',
            { class: 'card district' + (m.after >= SHOWDOWN_SHARE ? ' ready' : '') },
            h('div', { class: 'rar', style: 'text-align:center' }, 'Market share · ' + r.chapter.name),
            h(
              'div',
              { class: 'mkt' },
              h('span', { class: 'k', style: 'color:var(--ink2)' }, Math.round(m.before * 100) + '%'),
              h('div', { class: 'sb' }, h('i', { style: 'width:' + Math.round(m.after * 100) + '%' }), h('b', { style: 'left:' + SHOWDOWN_SHARE * 100 + '%' })),
              h('span', { class: 'k' }, Math.round(m.after * 100) + '%'),
            ),
            h(
              'div',
              { class: 'note', style: 'margin:6px 0 0;text-align:center' },
              m.opened
                ? r.chapter.boss.name + ' will race you now: Showdown is open on the City tab.'
                : m.after >= SHOWDOWN_SHARE
                  ? 'The showdown is open on the City tab.'
                  : 'Showdown at ' + Math.round(SHOWDOWN_SHARE * 100) + '%. Deliver more than Halcyon takes; every late or broken order counts for it.',
            ),
          )
        : null,
      h('div', { class: 'card' }, ...report.filter(Boolean).map(([k, v]) => h('div', { class: 'kv' }, h('span', {}, k), h('b', {}, ...[].concat(v))))),
      h(
        'div',
        { class: 'card' },
        h(
          'div',
          { class: 'xp' },
          h('div', { class: 'n' }, 'Courier level ' + r.level + ' · ' + r.xpNow + '/' + r.xpNeed + ' XP'),
          h('div', { class: 'bar' }, h('i', { style: `width:${(r.xpNow / r.xpNeed) * 100}%` })),
        ),
      ),
      r.unlocked.length ? h('div', { class: 'sec' }, 'Unlocked') : null,
      ...r.unlocked.map((u) => {
        const [ic, a, b] = unl(u);
        return h('div', { class: 'unl' }, icon(ic), h('span', {}, a, b ? h('b', {}, b) : null));
      }),
      Object.keys(r.held).length ? h('div', { class: 'sec' }, 'Your build') : null,
      Object.keys(r.held).length ? this.heldRow(r.held) : null,
    ];
    body.append(...parts.filter(Boolean)); // DOM append would print a null as the text "null"
    this._overlay(
      'solid',
      body,
      h(
        'div',
        { class: 'foot' },
        h(
          'button',
          {
            class: 'btn',
            onclick: this.click(() => {
              this.closeOverlay();
              onDone();
            }),
          },
          'Continue',
        ),
      ),
    );
    if (r.unlocked.length) this.game.audio.play('levelup', 0.7);
  }
}
