// Hub screens (shift select, kit, the Album, crew, settings) and the
// in-run overlays (mod draft, pause, shift summary).  All of it is paper and
// ink: see css/style.css for the print language, ui/icons.js for the glyphs.
import { h } from './hud.js';
import { icon } from './icons.js';
import { fmtNum } from '../core/util.js';
import { CHAPTERS, ROAM_START, xpForLevel } from '../game/chapters.js';
import { TOOLS, TOOL_BY_ID } from '../game/gear.js';
import { shareShift } from './sharecard.js';
import { MODS, RARITY, TAGS, MOD_UNLOCK_LEVEL, MOD_BY_ID, rollDraft } from '../game/mods.js';
import { LANDMARKS } from '../game/landmarks.js';
import { CREW, CREW_HINT, CREW_PRICE } from '../player/crew.js';
import { CHARMS, LINES, isCharm } from '../game/keepsakes.js';
import { REGULARS } from '../game/customers.js';
import { TIMES } from '../world/sky.js';
import { todayStr } from '../game/run.js';
import { BUILD } from '../version.js';
import { MEDIA } from '../world/media.js';
import { wonPlates, applyPlate } from '../game/plates.js';
import { OBJECTS } from '../game/portfolio.js';
import { RIVALS, REMATCH_TIERS } from '../game/rival.js';
import { share, isFreed, showdownReady, district, ownedTools, hasTool, frontline, RECRUIT, SHOWDOWN_SHARE, ORDER, RAID, raid } from '../game/campaign.js';
import { PACKAGES, DISTRICT_PACKAGE, packagePool } from '../game/packages.js';
import { CREW_PERK } from '../player/crew.js';
import { SHIFT_TIME } from '../game/dispatch.js';

const stars = (n) => h('span', { class: 'stars' }, ...[0, 1, 2].map((i) => icon('star', i < n ? '' : 'off')));
const coins = (n) => [icon('coin'), ' ' + fmtNum(Math.floor(n))];
/** Square stamp carrying the glyph of a mod family or route tool, inked in the rarity colour. */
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
          ['gear', 'Kit'], // the id stays 'gear': tests and the perf warm-up open the tab by it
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
    const pr = g.open.progress(),
      rookie = d.stats.shifts < 1, // nothing worked yet: one big button, and nothing to weigh up
      before = d.fell === false; // Halcyon has not come yet: the city is in colour, and there is nothing to win back
    // the postcard view fills the top of the screen; the menu sits at the bottom, above the tabs: the shift first,
    // then the other ways to spend five minutes, then (below the fold) what the district is about
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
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
      pct = Math.round(share(this.save, ch.id) * 100),
      bad = raid(this.save), // Halcyon back over a free district
      raided = bad && bad.id === ch.id;
    const pkg = PACKAGES[DISTRICT_PACKAGE[ch.id]],
      who = RECRUIT[ch.id],
      reward = TOOL_BY_ID[ch.reward];
    // where the district stands: held, contested (its flagship will race you) or free
    const status = !unlocked ? 'Locked' : raided ? 'Raided' : freed ? 'Free' : ready ? 'Contested' : 'Halcyon’s';
    // the hub is the cover of this week's comic: the masthead, an issue box (the courier's level) and a blurb
    // the first screen is all of this and no more: the cover, the hero, and what to press
    const fold = h('div', { class: 'fold' + (rookie ? ' all' : '') });
    fold.append(
      h(
        'div',
        { class: 'title cover' },
        h('div', { class: 'issue', 'aria-hidden': 'true' }, 'No.', h('b', {}, String(d.level)), h('small', {}, 'Courier ed.')),
        h('h1', {}, 'Skyhook', h('small', {}, 'New York')),
        bad && !raided
          ? // the headline is the way there
            h(
              'button',
              {
                class: 'blurb news',
                onclick: this.click(() => {
                  this.chapter = ORDER.indexOf(bad.id);
                  this.showHub();
                }, 'tab'),
              },
              'Halcyon is back over ' + DISTRICT_NAME[bad.id] + '!',
              icon('right'),
            )
          : h(
              'div',
              { class: 'blurb' },
              before
                ? 'New York, delivered by hand!'
                : raided
                  ? 'They came back. Wash them out!'
                  : freed && !frontline(this.save)
                    ? 'The city is yours. Keep it that way!'
                    : 'One courier against a sky full of drones!',
            ),
      ),
      h('div', { style: 'flex:1 0 12vh' }),
      before
        ? ''
        : h(
            'div',
            { class: 'card sel district strip' + (raided ? ' raided' : freed ? ' freed' : ready ? ' ready' : '') },
            h(
              'div',
              { class: 'row' },
              h('button', { class: 'ibtn', 'aria-label': 'Previous district', onclick: step(-1) }, icon('left')),
              h(
                'div',
                { class: 'grow', style: 'text-align:center' },
                h('h3', {}, ch.name),
                h(
                  'div',
                  { class: 'mkt' },
                  h('span', { class: 'st' }, status),
                  h(
                    'div',
                    { class: 'sb' },
                    h('i', { style: 'width:' + (raided ? (1 - bad.stains.length / bad.n) * 100 : pct) + '%' }),
                    raided ? '' : h('b', { style: 'left:' + SHOWDOWN_SHARE * 100 + '%' }),
                  ),
                  h('span', { class: 'k' }, raided ? bad.stains.length + (bad.stains.length === 1 ? ' stain' : ' stains') : 'You ' + pct + '%'),
                ),
              ),
              h('button', { class: 'ibtn', 'aria-label': 'Next district', onclick: step(1) }, icon('right')),
            ),
          ),
    );
    const grip = hasTool(this.save, 'b_gecko');
    const go = (opts) => this.click(() => g.transition(() => g.startShift(this.chapter, opts), g.chapterMedium(CHAPTERS[this.chapter])), 'start');
    // a shift is packed for before it starts: one mod of three (not the first shift of all: it has a lesson in it)
    const pack = (opts) => (rookie ? go(opts) : this.click(() => this.pack(this.chapter, (m) => go(m ? { ...opts, mods: [m.id] } : opts)())));
    const mins = Math.round(SHIFT_TIME / 60) + ' minutes';
    const main = !unlocked
      ? h('button', { class: 'btn', disabled: true }, icon('lock'), ' Locked', h('small', {}, 'Free ' + CHAPTERS[this.chapter - 1].name + ' first'))
      : ready
        ? h('button', { class: 'btn', onclick: go({ showdown: true }) }, 'Showdown', h('small', {}, 'Race ' + ch.boss.name + ' for ' + ch.name))
        : h(
            'button',
            { class: 'btn', onclick: pack({}) },
            rookie ? 'First shift' : raided ? 'Defend' : 'Start shift',
            h(
              'small',
              {},
              before
                ? 'Learn the line over Midtown'
                : rookie
                  ? 'Take the city back'
                  : raided
                    ? 'Every delivery washes out a stain · pays ' + Math.round((RAID.pay - 1) * 100) + '% more'
                    : mins + ' · beat the drones',
            ),
          );
    const more = [
      ready && unlocked ? h('button', { class: 'btn y', onclick: pack({}) }, 'Shift', h('small', {}, mins)) : null,
      h(
        'button',
        { class: 'btn g', onclick: this.click(() => g.transition(() => g.startRoam(), g.roamMedium()), 'start') },
        'Scout',
        h('small', {}, pr.pct < 0.005 ? 'No clock, no drones' : Math.round(pr.pct * 100) + '% explored'),
      ),
      rookie
        ? null
        : h(
            'button',
            { class: 'btn g', onclick: this.click(() => g.transition(() => g.startShift(null, { daily: today })), 'start') },
            'Daily',
            h('small', {}, ...(dailyBest ? ['Best ', ...coins(dailyBest)] : ['Same for everyone'])),
          ),
    ].filter(Boolean);
    fold.append(main, h('div', { class: 'btnrow' }, ...more));
    body.append(fold);
    if (!rookie)
      body.append(
        h('div', { class: 'sec' }, ch.name),
        h(
          'div',
          { class: 'card district' },
          h(
            'div',
            { class: 'rar', style: '--rc:var(--red);text-align:center' },
            'District ' + (this.chapter + 1) + ' of ' + CHAPTERS.length + ' · ' + TIMES[ch.time].label,
          ),
          h('div', { class: 's', style: 'text-align:center' }, ch.sub),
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
              ? [
                  raided ? 'Halcyon is back, but the district stays yours. Best shift ' : 'Free since you beat ' + ch.boss.name + '. Best shift ',
                  ...coins(rec.best || 0),
                  '.',
                ]
              : ready
                ? ch.boss.name + ' will race you for it: first to most stops frees ' + ch.name + '.'
                : 'Out-deliver Halcyon here (' + Math.round(SHOWDOWN_SHARE * 100) + '% of the deliveries) and ' + ch.boss.name + ' comes out to race.',
            !freed && who ? ' Free it and ' + CREW[who].name + ' joins (' + CREW_PERK[who].name + ')' + (reward ? ', with ' + reward.name : '') + '.' : '',
          ),
          h('div', { class: 'row', style: 'margin-top:6px;justify-content:center' }, stars(rec.stars || 0)),
          ...this._coverPick(),
        ),
        unlocked
          ? h(
              'div',
              { class: 'btnrow' },
              h(
                'button',
                { class: 'btn g', disabled: !grip, onclick: grip ? pack({ rain: true }) : null },
                icon('rain'),
                ' Rain shift',
                h('small', {}, grip ? 'Half as much pay again · slick walls' : 'Needs grip: Gecko Soles (free ' + DISTRICT.downtown + ')'),
              ),
            )
          : '',
      );
    g.previewChapter(this.chapter);
  }

  // the kit: six route tools, one for each district, always on from the day that district is free
  _gear(body) {
    const views = [
      ['kit', 'Tools'],
      ['charms', 'Charms'],
      ['lines', 'Lines'],
    ];
    this.kit ||= 'kit';
    body.append(
      h(
        'div',
        { class: 'seg', style: 'margin:2px 0 4px' },
        ...views.map(([v, label]) =>
          h(
            'button',
            {
              class: this.kit === v ? 'on' : '',
              onclick: this.click(() => {
                this.kit = v;
                this.showHub();
              }, 'tab'),
            },
            label,
          ),
        ),
      ),
    );
    if (this.kit !== 'kit') return this._keeps(body, this.kit === 'charms');
    const owned = new Set(ownedTools(this.save).map((t) => t.id));
    body.append(h('div', { class: 'sec', style: 'margin-top:2px' }, 'Kit · ' + owned.size + ' of ' + TOOLS.length));
    for (const t of TOOLS) {
      const has = owned.has(t.id);
      body.append(
        h(
          'div',
          { class: 'card r-rare' + (has ? '' : ' lock') },
          h(
            'div',
            { class: 'row' },
            emblem(t.glyph, 'rare', !has),
            h(
              'div',
              { class: 'grow' },
              h('div', { class: 'rar' }, has ? 'In the kit' : 'Free ' + DISTRICT_NAME[t.district]),
              h('h3', { style: 'font-size:17px' }, t.name),
              h('div', { class: 's', style: 'color:var(--ink)' }, t.desc),
            ),
          ),
        ),
      );
    }
    body.append(h('div', { class: 'note' }, 'Win a district back from Halcyon and its tool goes in the kit for good.'));
  }

  /** The charms or the lines: owned ones to put on, the rest with who gives them and what they cost (src/game/keepsakes.js). */
  _keeps(body, charms) {
    const d = this.save.data,
      list = charms ? CHARMS : LINES,
      slot = charms ? 'charm' : 'line';
    const wear = (id) => {
      d[slot] = id;
      this.save.commit();
      if (!charms) this.game.avatar.setLine(id);
      this.showHub();
    };
    body.append(
      h('div', { class: 'sec' }, charms ? 'Charms · wear one' : 'Lines · what you swing on'),
      h(
        'div',
        { class: 'note', style: 'margin:0 0 8px' },
        charms ? 'Each gives something and takes something. ' : 'Only looks: every line goes gold when it is time to let go. ',
        'A regular who has told you their whole story gives you theirs; tips buy the rest.',
      ),
    );
    if (!charms) {
      const c = CREW[d.suit];
      body.append(
        h(
          'button',
          { class: 'card keep' + (d.line ? '' : ' sel'), onclick: this.click(() => wear(''), 'equip') },
          h('i', { class: 'ln', style: 'background:' + c.rope }),
          h('div', { class: 'grow' }, h('h3', {}, 'House line'), h('div', { class: 's' }, c.name + '’s own')),
          d.line ? '' : icon('check'),
        ),
      );
    }
    for (const k of list) {
      const own = !!d.keeps[k.id],
        on = d[slot] === k.id,
        afford = d.coins >= k.price,
        r = k.from && REGULARS[k.from],
        told = r ? Math.min(r.beats.length, d.regulars?.[k.from] || 0) : 0;
      body.append(
        h(
          'button',
          {
            class: 'card keep' + (on ? ' sel' : '') + (own ? '' : ' lock'),
            onclick: () => {
              if (!own) {
                if (!afford) {
                  this.game.audio.play('deny', 0.6);
                  return;
                }
                this.save.addCoins(-k.price);
                d.keeps[k.id] = 1;
              }
              this.game.audio.play(own ? 'equip' : 'upgrade');
              wear(on && charms ? '' : k.id); // a charm comes off again
            },
          },
          charms ? emblem(k.glyph, 'rare') : h('i', { class: 'ln', style: 'background:' + k.css }),
          h(
            'div',
            { class: 'grow' },
            h('h3', {}, k.name),
            charms
              ? h('div', { class: 's pm' }, h('b', {}, '+ '), k.plus, h('br'), h('b', { class: 'm' }, '− '), k.minus[0].toUpperCase() + k.minus.slice(1))
              : '',
            own
              ? r
                ? h('div', { class: 's from' }, 'From ' + r.name)
                : ''
              : h(
                  'div',
                  { class: 's from' },
                  r
                    ? r.name + ', ' + DISTRICT[r.district] + ': ' + (told ? told + ' of ' + r.beats.length + ' of their story told' : 'hear their story')
                    : 'From the shop on Canal St',
                ),
          ),
          own ? (on ? icon('check') : '') : h('span', { class: 'btn sm' + (afford ? ' y' : ' off'), style: 'pointer-events:none' }, ...coins(k.price)),
        ),
      );
    }
  }

  _cards(body) {
    const pr = this.game.open.progress();
    body.append(
      h('div', { class: 'sec', style: 'margin-top:2px' }, 'The city · ' + Math.round(pr.pct * 100) + '% explored'),
      h('div', { class: 'card' }, ...pr.rows.map((r) => h('div', { class: 'kv' }, h('span', {}, r.label), h('b', {}, r.have + ' / ' + r.total)))),
    );
    // the Album: a page per district (its postcards and, with the district looks on, its portfolio), and the covers
    const views = [
      ['districts', 'Districts'],
      ['covers', 'Covers'], // summit covers: a long chain ending on a crown at sunset
    ];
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
    if (this.album === 'covers') this._covers(body);
    else this._district(body, this.game.open.portfolio());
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
   * A page per district: its postcards (the landmarks that stand in it), and with the district looks on, the page is
   * laid out in its medium (the folio, the zine, the portfolio box, the sign, the picture book and the print
   * portfolio) and also holds the district's portfolio sets with their quarter milestones, the variant cover its main
   * set earns, and its rival: the record, the rematch that comes next, and the plate to wear.  A finished main set
   * becomes readable, a piece at a time.
   */
  _district(body, pf) {
    const g = this.game,
      d = this.save.data,
      media = g.open.mediaOn,
      got = d.world.pages || {};
    if (this.folio == null) {
      // open on the district the courier is in
      const q = d.world.pos ? { x: d.world.pos[0], z: d.world.pos[2] } : g.world.project(ROAM_START[0], ROAM_START[1]),
        here = g.world.media.districtAt(q.x, q.z);
      this.folio = Math.max(
        0,
        MEDIA.findIndex((m) => m.district === here),
      );
    }
    const cards = (mi) => LANDMARKS.filter((l) => l.district === MEDIA[mi].district),
      sets = (mi) => (media ? pf.sets.filter((s) => s.mi === mi) : []);
    const count = (mi) => {
      const c = cards(mi),
        p = sets(mi);
      return {
        cards: [c.filter((l) => d.landmarks[l.id]).length, c.length],
        pieces: [p.reduce((a, s) => a + s.have, 0), p.reduce((a, s) => a + s.all.length, 0)],
      };
    };
    const look = (m) => 'm-' + (media ? m.id : 'comic');
    body.append(
      h(
        'div',
        { class: 'pf-tabs' },
        ...MEDIA.map((m, mi) => {
          const n = count(mi);
          return h(
            'button',
            {
              class: 'pf-chip ' + look(m) + (this.folio === mi ? ' on' : ''),
              onclick: this.click(() => {
                this.folio = mi;
                this.showHub();
              }, 'tab'),
            },
            DISTRICT[m.district] || m.district,
            h('small', {}, n.cards[0] + n.pieces[0] + '/' + (n.cards[1] + n.pieces[1])),
          );
        }),
      ),
    );
    const mi = this.folio,
      m = MEDIA[mi],
      n = count(mi),
      list = cards(mi);
    const page = h(
      'div',
      { class: 'folio ' + look(m) },
      h(
        'div',
        { class: 'fh' },
        h('div', { class: 'k' }, m.name),
        h('h3', {}, DISTRICT_NAME[m.district] || m.district),
        h('div', { class: 'c' }, n.cards[0] + ' of ' + n.cards[1] + ' postcards' + (media ? ' · ' + n.pieces[0] + ' of ' + n.pieces[1] + ' pieces' : '')),
      ),
    );
    // the postcards: swing right up to a real landmark in any mode to collect it
    const whole = n.cards[0] === n.cards[1];
    page.append(
      h('div', { class: 'fs' }, h('span', { class: 'grow' }, 'Postcards' + (whole ? ' · page complete' : '')), h('b', {}, n.cards[0] + '/' + n.cards[1])),
      h(
        'div',
        { class: 'grid' },
        ...list.map((l) =>
          d.landmarks[l.id]
            ? h('div', { class: 'pc' }, h('div', { class: 'n' }, l.name), h('div', { class: 'f' }, l.fact))
            : h(
                'div',
                { class: 'pc no' },
                h('div', { class: 'n' }, 'Not found yet'),
                h('div', { class: 'f' }, 'Somewhere in ' + ((g.open.hoodAt(l.x, l.z) || {}).name || DISTRICT_NAME[m.district])),
              ),
        ),
      ),
    );
    if (!media) {
      page.append(
        h('div', { class: 'note', style: 'margin-top:10px' }, "Turn the district looks on (Settings) for this district's portfolio, cover and rival."),
      );
      body.append(page);
      return;
    }
    const all = sets(mi),
      main = all.find((s) => s.main),
      done = (s) => s.all.length && s.have === s.all.length;
    for (const s of all) page.append(...this._folioSet(s, got, s.main && done(s)));
    // what the main set earns: the district's variant cover for the hub
    if (main) {
      const cover = pf.covers.has(m.id);
      page.append(
        h(
          'div',
          { class: 'fx' + (cover ? ' on' : '') },
          h('b', {}, 'Variant cover'),
          cover
            ? h(
                'button',
                {
                  class: 'btn sm' + ((d.cover || '') === m.id ? ' g' : ' y'),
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

  /** One set on a district's page: its name, the quarter milestones, the pieces, and a way to read it once whole. */
  _folioSet(s, got, readable) {
    const tag = (q) => (s.tag ? s.tag(q) : (s.kind === 'zine' ? 'p. ' : 'no. ') + q.n),
      object = OBJECTS[MEDIA[s.mi].id];
    const pips = h('span', { class: 'pips', 'aria-label': s.ms + ' of 4 milestones' }, ...[1, 2, 3, 4].map((k) => h('i', { class: s.ms >= k ? 'on' : '' })));
    const out = [
      h(
        'div',
        { class: 'fs' },
        h('span', { class: 'grow' }, s.name + (s.main ? ' · ' + object.toLowerCase() : ' · side set')),
        pips,
        h('b', {}, s.have + '/' + s.all.length),
      ),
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
      out.push(h('button', { class: 'btn sm y read', onclick: this.click(() => this._reader(s, 0), 'tab') }, icon('cards'), ' Read ' + object.toLowerCase()));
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
        h('div', { class: 'k' }, OBJECTS[m.id] + ' · ' + (i + 1) + ' of ' + s.all.length),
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

  /** The performance test (src/game/bench.js): not in the middle of a shift. */
  _bench() {
    const g = this.game;
    if (g.run && !g.run.roam) return g.hud.toast('Finish the shift first', 'The performance test flies over the open city');
    this.closeOverlay();
    g.bench.run();
  }

  /** The performance test's report, with a copy button. */
  benchResults(text) {
    const ta = h('textarea', { class: 'code', readonly: true, rows: 16, 'aria-label': 'Performance test results' });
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
      'Copy results',
    );
    this._overlay(
      'solid',
      h(
        'div',
        { class: 'body' },
        h('div', { class: 'sec', style: 'margin-top:calc(var(--sat) + 18px)' }, 'Performance test'),
        h(
          'div',
          { class: 'card' },
          h('div', { class: 'note', style: 'margin:0 0 10px' }, 'Paste these into a message to say how the game runs on this device.'),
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
          ['tap', 'Tap', 'Zip to a ledge. On the street, tap to jump, then hold to swing.'],
          [
            'corner',
            'Steer toward a marked corner',
            'Corner whip: your line goes onto the corner and slings you round it onto the cross street. A sign over your hero shows each move as it comes up.',
          ],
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
            'Every order has a Halcyon drone on it, and you can watch it go: up over the roofs, across, and down at a steady pace. A good line through the towers beats it. Leave an order and the drone takes it.',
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
        h('div', { class: 'setl' }, 'Move cues'),
        seg('cues', [
          ['learn', 'While learning'],
          ['always', 'Always'],
          ['off', 'Off'],
        ]),
        h(
          'div',
          { class: 'note', style: 'margin:5px 0 0' },
          'A small sign over your hero shows the move you can make right now and the gesture for it. While learning, its words go once you have done that move a few times, and the sign once it is second nature. Corners you can whip round keep their mark.',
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
        h(
          'div',
          { class: 'note', style: 'margin:14px 0 10px' },
          'Choppy? The performance test flies the same minute down Broadway on autopilot and times every frame. Keep the phone still and hands off; afterwards, copy the results into a message.',
        ),
        h('button', { class: 'btn sm g', onclick: this.click(() => this._bench()) }, 'Run the performance test'),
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
          ['Perfect releases', d.stats.perfects],
          ['Distance travelled', (d.stats.distance / 1609).toFixed(1) + ' mi'],
          ['Top speed', Math.round(d.stats.topSpeed * 2.237) + ' mph'],
          ['Best Flow', 'x' + (1 + Math.min(4, Math.floor((d.stats.bestFlow || 0) / 20)))],
          ['Time on the job', Math.floor((d.stats.playTime || 0) / 3600) + ' h ' + Math.floor(((d.stats.playTime || 0) % 3600) / 60) + ' min'],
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

  /**
   * Packing for a shift: the first mod of the build, chosen on the ground.  The three on offer stay the same until a
   * shift has been worked, so backing out does not deal again.
   */
  pack(chapter, onPick) {
    const d = this.save.data,
      ch = CHAPTERS[chapter],
      key = d.stats.shifts + ':' + chapter + ':' + Math.round(share(this.save, ch.id) * 1000);
    if (!this._packed || this._packed.key !== key)
      this._packed = {
        key,
        choices: rollDraft(Math.random, d.level, {}, 3, 0, this.save.build({}).stats, packagePool(ch.id, ORDER)),
      };
    if (!this._packed.choices.length) return onPick(null);
    this._draft(this._packed.choices, {}, 'Pack for ' + ch.name, 'One mod to set off with. More come with your deliveries', onPick, () => this.closeOverlay());
  }
  draft(choices, run, onPick) {
    this._draft(choices, run.held, 'Pick a mod', (run.dispatch ? run.dispatch.tally.delivered + ' delivered' : 'Showdown') + ' · your build so far', onPick);
  }
  _draft(choices, held, title, sub, onPick, onBack = null) {
    const opened = performance.now();
    this._overlay(
      'inkbg',
      h(
        'div',
        { class: 'center draft' },
        h('h2', {}, title),
        h('div', { class: 'sub' }, sub),
        onBack ? '' : this.heldRow(held),
        h('div', { style: 'height:16px' }),
        // a tap meant for the game (a zip, a jump) can land on the cards as they appear: ignore taps until they have risen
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
                held[m.id] ? 'Owned x' + held[m.id] + ', becomes x' + (held[m.id] + 1) : m.max > 1 ? 'Stacks up to x' + m.max : 'One of a kind',
              ),
            ),
          ),
        ),
        onBack ? h('button', { class: 'btn g', style: 'max-width:420px;margin:4px auto 0', onclick: this.click(onBack, 'back') }, 'Back') : '',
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
        // leaving early is allowed, and costs what it says
        run.dispatch && run.dispatch.started && !run.daily
          ? h('div', { class: 'sub', style: 'margin-top:12px;opacity:.85' }, 'Leave now and the open orders go to Halcyon.')
          : null,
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

  /** Share: the shift as a picture and a line of text (src/ui/sharecard.js), through the phone's own share sheet. */
  _shareBtn(r) {
    let busy = false;
    const b = h('button', { class: 'btn g' }, 'Share');
    b.onclick = this.click(async () => {
      if (busy) return;
      busy = true;
      const how = await shareShift(r, this.game.snaps || []).catch(() => '');
      if (how && how !== 'shared') {
        b.textContent = how === 'saved' ? 'Saved' : 'Copied';
        setTimeout(() => (b.textContent = 'Share'), 2200);
      }
      busy = false;
    }, 'tab');
    return b;
  }

  summary(r, onDone) {
    const body = h('div', { class: 'body' });
    const unl = (u) =>
      u.type === 'level'
        ? ['level', 'Courier level ' + u.level]
        : u.type === 'mod'
          ? [u.mod.tag, 'New mod in the pool: ', u.mod.name]
          : u.type === 'gear'
            ? [u.gear.glyph, 'New in the kit: ', u.gear.name]
            : u.type === 'suit'
              ? ['suits', 'Joined the crew: ', CREW[u.suit].name]
              : u.type === 'tips'
                ? ['coin', 'Level ' + u.level + ' bonus: ', u.n + ' tips']
                : u.type === 'keep'
                  ? [isCharm(u.keep) ? u.keep.glyph : 'swing', 'A keepsake from ' + u.who + ': ', u.keep.name]
                  : u.type === 'district'
                    ? ['shift', 'District open: ', DISTRICT_NAME[u.id]]
                    : ['cards', 'Album page complete: ', DISTRICT_NAME[u.district]];
    const D = r.dispatch,
      sd = r.showdown,
      m = r.market,
      media = this.game.world.media;
    if (m) this.game.syncHeld(); // what this shift printed, less what slipped
    const bad = raid(this.save),
      freed = !!m && isFreed(this.save, r.chapter.id),
      left = freed && bad?.id === r.chapter.id ? bad.stains.length : 0;
    const inked = m && (!freed || left) && media.inked ? Math.round(media.inked(r.chapter.id) * 100) : -1;
    const title = sd ? (r.victory ? r.chapter.name + ' is free' : 'Beaten to the door') : r.victory ? 'Shift report' : 'Off shift';
    // the shift report: what you delivered, what Halcyon got, and where the district stands now
    const report = D
      ? [
          ['Delivered', D.delivered + (D.stacked ? ' · ' + D.stacked + ' stacked' : '') + (D.photo ? ' · ' + D.photo + ' by a whisker' : '')],
          D.combos || D.regulars ? ['Combos · regulars', (D.combos || 0) + ' · ' + (D.regulars || 0)] : null,
          ['Late (Halcyon first)', D.late],
          ['Broken or spilled', D.broken],
          ['Left to Halcyon', D.lost],
          D.knocks ? ['Drones knocked down', D.knocks] : null,
          D.washed ? ['Stains washed out', D.washed] : null,
          D.left ? ['Still in the bag', D.left] : null,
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
        // what the shift paid is its score
        h('div', { class: 'big' }, ...coins(r.pay)),
        h(
          'div',
          { class: 'rar', style: 'text-align:center;margin:2px 0 14px;' + (r.newBest ? '--rc:var(--red)' : '') },
          r.newBest ? 'New best' : D ? ['Best pay ', ...coins(r.best || 0)] : 'Pay',
        ),
      ),
      ...this._page(),
      m
        ? h(
            'div',
            { class: 'card district' + (m.after >= SHOWDOWN_SHARE ? ' ready' : '') },
            // the district as it stands: what is back in colour, this shift's deliveries ringed
            inked >= 0
              ? h(
                  'div',
                  { class: 'inkmap' },
                  media.sketch(r.chapter.id, 2, r.ink),
                  h(
                    'div',
                    {},
                    h('b', {}, inked + '%'),
                    h('span', {}, 'of ' + r.chapter.name + (freed ? ' in colour' : ' back in colour')),
                    r.ink.length ? h('small', {}, 'Ringed: this shift’s ' + (r.ink.length === 1 ? 'delivery' : r.ink.length + ' deliveries')) : '',
                  ),
                )
              : '',
            freed
              ? h('div', { class: 'rar', style: 'text-align:center' }, r.chapter.name + ' · free')
              : h('div', { class: 'rar', style: 'text-align:center' }, 'Market share · ' + r.chapter.name),
            freed
              ? ''
              : h(
                  'div',
                  { class: 'mkt' },
                  h('span', { class: 'k', style: 'color:var(--ink2)' }, Math.round(m.before * 100) + '%'),
                  h(
                    'div',
                    { class: 'sb' },
                    h('i', { style: 'width:' + Math.round(m.after * 100) + '%' }),
                    h('b', { style: 'left:' + SHOWDOWN_SHARE * 100 + '%' }),
                  ),
                  h('span', { class: 'k' }, Math.round(m.after * 100) + '%'),
                ),
            h(
              'div',
              { class: 'note', style: 'margin:6px 0 0;text-align:center' },
              freed
                ? D.held
                  ? 'The raid is over. Every stain is out, and the block paid you for it.'
                  : left
                    ? left + (left === 1 ? ' stain' : ' stains') + ' still to wash out here.'
                    : 'No sign of Halcyon here.'
                : m.opened
                  ? r.chapter.boss.name + ' will race you now: Showdown is open on the City tab.'
                  : m.after >= SHOWDOWN_SHARE
                    ? 'The showdown is open on the City tab.'
                    : 'Showdown at ' + Math.round(SHOWDOWN_SHARE * 100) + '%. Deliver more than Halcyon takes; every late or broken order counts for it.',
            ),
          )
        : null,
      // Halcyon's answer to a shift worked somewhere else
      r.trouble
        ? h(
            'div',
            { class: 'card district raided trouble' },
            media.sketch
              ? h(
                  'div',
                  { class: 'inkmap' },
                  media.sketch(r.trouble.id, 2),
                  h(
                    'div',
                    {},
                    h('b', {}, r.trouble.began ? 'Raid!' : 'It is spreading'),
                    h(
                      'span',
                      {},
                      r.trouble.began
                        ? 'Halcyon is back over ' + DISTRICT_NAME[r.trouble.id] + '. Deliver there to wash it out.'
                        : 'Nobody has answered the raid on ' + DISTRICT_NAME[r.trouble.id] + '.',
                    ),
                  ),
                )
              : '',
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
        { class: 'foot' + (D && D.delivered ? ' two' : '') },
        D && D.delivered ? this._shareBtn(r) : '',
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
