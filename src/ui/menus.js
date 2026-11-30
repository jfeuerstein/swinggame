// Hub screens (shift select, gear, postcards, suits, settings) and the
// in-run overlays (mod draft, pause, shift summary).
import { h } from './hud.js';
import { fmtNum } from '../core/util.js';
import { CHAPTERS, xpForLevel } from '../game/chapters.js';
import { GEAR, GEAR_BY_ID, SLOTS, MAX_GEAR_LEVEL, upgradeCost } from '../game/gear.js';
import { MODS, RARITY, TAGS, MOD_UNLOCK_LEVEL, MOD_BY_ID } from '../game/mods.js';
import { LANDMARKS, SETS } from '../game/landmarks.js';
import { SUITS } from '../player/avatar.js';
import { TIMES } from '../world/sky.js';
import { todayStr } from '../game/run.js';

const stars = (n) => h('span', { class: 'stars' }, '★'.repeat(n), h('i', {}, '★'.repeat(3 - n)));
const SUIT_HINT = { ember: 'Reach courier level 3', midnight: 'Reach courier level 7', subway: 'Reach courier level 12', taxi: 'Collect 10 postcards', liberty: 'Collect 30 postcards', gold: 'Collect every postcard' };

export class Menus {
  constructor(root, game) {
    this.root = root; this.game = game; this.save = game.save;
    this.layer = h('div', { class: 'hide', style: 'position:absolute;inset:0' });
    this.over = h('div', { class: 'hide', style: 'position:absolute;inset:0' });
    root.append(this.layer, this.over);
    this.tab = 'shift'; this.chapter = 0; this.slot = 'gauntlet';
    for (let i = 0; i < CHAPTERS.length; i++) if (this.save.chapterUnlocked(i)) this.chapter = i;
  }

  click(fn, snd = 'click') { return () => { this.game.audio.play(snd, 0.6); fn(); }; }

  // ------------------------------------------------------------------ hub
  showHub(tab = this.tab) {
    this.tab = tab;
    const d = this.save.data, L = this.layer;
    L.classList.remove('hide'); L.innerHTML = '';
    const body = h('div', { class: 'body', 'data-ui': true });
    const scr = h('div', { class: 'screen ' + (tab === 'shift' || tab === 'suits' ? 'scrim' : 'solid'), 'data-ui': true },
      h('div', { class: 'topbar' },
        h('div', { class: 'lvl' }, d.level),
        h('div', { class: 'xp' }, h('div', { class: 'n' }, 'COURIER LEVEL ' + d.level + ' · ' + d.xp + '/' + xpForLevel(d.level) + ' XP'), h('div', { class: 'bar' }, h('i', { style: `width:${(d.xp / xpForLevel(d.level)) * 100}%` }))),
        h('div', { class: 'wallet' }, '🪙 ' + fmtNum(d.coins))),
      body,
      h('div', { class: 'tabs' }, ...[['shift', '🏙️', 'Shifts'], ['gear', '🧤', 'Gear'], ['cards', '🗽', 'Postcards'], ['suits', '🎨', 'Suits'], ['more', '⚙️', 'More']].map(([id, ic, name]) =>
        h('button', { class: 'tab' + (tab === id ? ' on' : ''), onclick: this.click(() => this.showHub(id), 'tab') }, h('b', {}, ic), name))));
    L.append(scr);
    this['_' + tab](body);
    this.game.onHubTab(tab);
  }
  hideHub() { this.layer.classList.add('hide'); this.layer.innerHTML = ''; }

  _shift(body) {
    const d = this.save.data, g = this.game;
    body.append(h('div', { class: 'title' }, h('h1', {}, 'SKYHOOK', h('small', {}, 'NEW YORK'))), h('div', { style: 'height:30vh' }));
    const today = todayStr(), dailyBest = d.daily[today];
    const ch = CHAPTERS[this.chapter], rec = d.chapters[ch.id] || { stars: 0, best: 0, clears: 0 };
    // district picker
    const picker = h('div', { class: 'card sel' },
      h('div', { class: 'row' },
        h('button', { class: 'ibtn', onclick: this.click(() => { this.chapter = (this.chapter + CHAPTERS.length - 1) % CHAPTERS.length; this.showHub(); }, 'tab') }, '◀'),
        h('div', { class: 'grow', style: 'text-align:center' },
          h('div', { class: 'rar', style: 'color:var(--cy)' }, 'DISTRICT ' + (this.chapter + 1) + ' / ' + CHAPTERS.length + ' · ' + TIMES[ch.time].label.toUpperCase()),
          h('h3', {}, ch.name), h('div', { class: 's' }, ch.sub)),
        h('button', { class: 'ibtn', onclick: this.click(() => { this.chapter = (this.chapter + 1) % CHAPTERS.length; this.showHub(); }, 'tab') }, '▶')),
      h('div', { class: 'row', style: 'margin-top:8px;justify-content:center' }, stars(rec.stars), h('span', { class: 's', style: 'font-size:13px;color:var(--dim)' }, rec.best ? 'Best ' + fmtNum(rec.best) : ch.calls + ' calls + boss ' + ch.boss.name)));
    const unlocked = this.save.chapterUnlocked(this.chapter);
    body.append(picker,
      h('button', { class: 'btn', disabled: !unlocked, onclick: this.click(() => g.startShift(this.chapter), 'start') }, unlocked ? 'START SHIFT' : '🔒 CLEAR ' + CHAPTERS[this.chapter - 1].name.toUpperCase()),
      h('div', { class: 'btnrow' },
        h('button', { class: 'btn y', onclick: this.click(() => g.startShift(null, { daily: today }), 'start') }, 'DAILY', h('div', { style: 'font:400 11px Jup;letter-spacing:.06em;margin-top:2px' }, dailyBest ? 'Best ' + fmtNum(dailyBest) : 'Same shift for everyone today')),
        h('button', { class: 'btn g', onclick: this.click(() => g.startRoam(this.chapter), 'start') }, 'FREE ROAM', h('div', { style: 'font:400 11px Jup;letter-spacing:.06em;margin-top:2px;color:var(--dim)' }, this.save.landmarkCount() + '/' + LANDMARKS.length + ' postcards'))));
    g.previewChapter(this.chapter);
  }

  _gear(body) {
    const d = this.save.data;
    body.append(h('div', { class: 'sec', style: 'margin-top:2px' }, 'LOADOUT'));
    body.append(h('div', { class: 'slots' }, ...Object.entries(SLOTS).map(([slot, label]) => {
      const it = GEAR_BY_ID[d.equip[slot]];
      return h('button', { class: 'slot r-' + it.rarity + (this.slot === slot ? ' on' : ''), onclick: this.click(() => { this.slot = slot; this.showHub(); }, 'tab') },
        h('div', { class: 'row' }, h('div', { class: 'ico rb' }, it.icon), h('div', { class: 'grow' }, h('div', { class: 'l' }, label), h('div', { class: 'n' }, it.name), h('div', { class: 'rar' }, 'LV ' + d.gear[it.id]))));
    })));
    body.append(h('div', { class: 'sec' }, SLOTS[this.slot].toUpperCase() + ' OPTIONS'));
    for (const it of GEAR.filter((x) => x.slot === this.slot)) {
      const lvl = d.gear[it.id] || 0, on = d.equip[this.slot] === it.id, cost = lvl ? upgradeCost(it, lvl) : 0;
      const card = h('div', { class: 'card r-' + it.rarity + (on ? ' sel' : '') + (lvl ? '' : ' lock') },
        h('div', { class: 'row' }, h('div', { class: 'ico rb' }, lvl ? it.icon : '🔒'),
          h('div', { class: 'grow' }, h('div', { class: 'rar' }, RARITY[it.rarity].name + (lvl ? ' · Level ' + lvl + (lvl >= MAX_GEAR_LEVEL ? ' MAX' : '') : '')), h('h3', { style: 'font-size:16px' }, it.name),
            h('div', { class: 's', style: 'color:var(--txt)' }, it.desc(Math.max(1, lvl))))),
        lvl ? h('div', { class: 'btnrow' },
          h('button', { class: 'btn sm g', disabled: on, onclick: this.click(() => { this.save.equip(it.id); this.game.applyLoadout(); this.showHub(); }, 'equip') }, on ? 'EQUIPPED' : 'EQUIP'),
          lvl < MAX_GEAR_LEVEL ? h('button', { class: 'btn sm y', disabled: d.coins < cost, onclick: () => { if (this.save.upgrade(it.id)) { this.game.audio.play('upgrade'); this.game.applyLoadout(); this.showHub(); } } }, 'UPGRADE · 🪙 ' + fmtNum(cost)) : null)
          : h('div', { class: 'note', style: 'margin-top:8px' }, '🔓 ' + it.source));
      body.append(card);
    }
  }

  _cards(body) {
    const d = this.save.data, n = this.save.landmarkCount();
    body.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { class: 'ico' }, '🗽'), h('div', { class: 'grow' }, h('h3', {}, n + ' / ' + LANDMARKS.length + ' Postcards'),
      h('div', { class: 's' }, 'Swing right up to a real landmark in any mode to collect its postcard. Complete a set for a permanent perk.')))));
    for (const [key, set] of Object.entries(SETS)) {
      const list = LANDMARKS.filter((l) => l.set === key), got = list.filter((l) => d.landmarks[l.id]).length;
      body.append(h('div', { class: 'sec' }, set.name.toUpperCase() + ' · ' + got + '/' + list.length),
        h('div', { class: 'note', style: 'margin:-3px 2px 7px;' + (got === list.length ? 'color:var(--gr)' : '') }, (got === list.length ? '✔ Active: ' : 'Set perk: ') + set.perk),
        h('div', { class: 'grid' }, ...list.map((l) => d.landmarks[l.id]
          ? h('div', { class: 'pc' }, h('div', { class: 'n' }, l.name), h('div', { class: 'f' }, l.fact))
          : h('div', { class: 'pc no' }, h('div', { class: 'n' }, '???'), h('div', { class: 'f' }, 'Somewhere in ' + set.name)))));
    }
  }

  _suits(body) {
    const d = this.save.data;
    body.append(h('div', { style: 'height:36vh' }), h('div', { class: 'sec', style: 'margin-top:2px' }, 'SUITS'));
    for (const [id, s] of Object.entries(SUITS)) {
      const own = !!d.suits[id], on = d.suit === id;
      body.append(h('button', { class: 'card suit' + (on ? ' sel' : '') + (own ? '' : ' lock'), style: 'width:100%;text-align:left;display:flex', onclick: () => {
        if (!own) { this.game.audio.play('deny', 0.6); return; }
        d.suit = id; this.save.commit(); this.game.avatar.setSuit(id); this.game.audio.play('equip'); this.showHub();
      } }, h('div', { class: 'sw', style: `background:${s.main};border-color:${s.accent};box-shadow:0 0 14px ${s.glow}` }),
        h('div', { class: 'grow' }, h('h3', { style: 'font-size:17px' }, s.name), h('div', { class: 's' }, own ? (on ? 'Wearing now' : 'Tap to wear') : '🔒 ' + (SUIT_HINT[id] || 'Locked')))));
    }
    this.game.previewSuit();
  }

  _more(body) {
    const d = this.save.data, s = d.settings, g = this.game;
    const slider = (label, key) => h('div', {}, h('div', { class: 'row' }, h('div', { class: 'grow' }, label), h('span', { class: 'note' }, Math.round(s[key] * 100) + '%')),
      h('input', { type: 'range', min: 0, max: 100, value: Math.round(s[key] * 100), oninput: (e) => { s[key] = e.target.value / 100; e.target.previousSibling.lastChild.textContent = e.target.value + '%'; g.audio.applyVolumes(); }, onchange: () => this.save.commit() }));
    const seg = (key, opts) => h('div', { class: 'seg' }, ...opts.map(([v, label]) => h('button', { class: s[key] === v ? 'on' : '', onclick: this.click(() => { s[key] = v; this.save.commit(); g.applySettings(); this.showHub(); }, 'tab') }, label)));
    body.append(
      h('div', { class: 'sec', style: 'margin-top:2px' }, 'HOW TO PLAY'),
      h('div', { class: 'card' }, ...[
        ['👆', 'Hold', 'Fire your tether and swing. On the ground it sprints; on a wall it climbs.'],
        ['↔️', 'Drag sideways', 'Steer. The thumb-stick appears wherever you touch.'],
        ['🖐️', 'Let go on the upswing', 'A well-timed release is a PERFECT: more speed and more Flow.'],
        ['⬆️', 'Flick up', 'Boost in the air, jump on the ground or off a wall.'],
        ['⬇️', 'Flick down', 'Dive. Catch a line out of a dive for a burst of speed.'],
        ['👉', 'Tap', 'Strike the marked drone — or zip to a ledge when nothing is marked.'],
      ].map(([gph, a, b]) => h('div', { class: 'how' }, h('div', { class: 'g' }, gph), h('div', {}, h('b', {}, a), h('span', {}, b)))),
        h('div', { class: 'note' }, 'Keyboard: Space = hold, A/D = steer, W = boost, S = dive, E = tap.')),
      h('div', { class: 'sec' }, 'SETTINGS'),
      h('div', { class: 'card' }, slider('Sound effects', 'sfx'), slider('Music', 'music'),
        h('div', { style: 'margin:6px 0 4px' }, 'Graphics'), seg('quality', [['auto', 'Auto'], ['low', 'Battery'], ['high', 'Sharp']]),
        h('div', { style: 'margin:10px 0 4px' }, 'Haptics (where supported)'), seg('haptics', [[true, 'On'], [false, 'Off']])),
      h('div', { class: 'sec' }, 'MOD CODEX · ' + MODS.filter((m) => (MOD_UNLOCK_LEVEL[m.id] || 1) <= d.level).length + '/' + MODS.length),
      h('div', { class: 'card' }, h('div', { class: 'note', style: 'margin-bottom:8px' }, 'Mods are drafted during a shift. New ones join the pool as your courier level rises.'),
        ...MODS.map((m) => {
          const lv = MOD_UNLOCK_LEVEL[m.id] || 1, own = lv <= d.level;
          return h('div', { class: 'how r-' + m.rarity, style: own ? '' : 'opacity:.45' }, h('div', { class: 'g' }, own ? m.icon : '🔒'),
            h('div', {}, h('b', { style: 'color:var(--rc)' }, m.name + ' · ' + TAGS[m.tag]), h('span', {}, own ? m.desc + (m.max > 1 ? ' Stacks x' + m.max + '.' : '') : 'Unlocks at courier level ' + lv)));
        })),
      h('div', { class: 'sec' }, 'CAREER'),
      h('div', { class: 'card' }, ...[['Shifts worked', d.stats.shifts], ['Calls completed', d.stats.calls], ['Drones downed', d.stats.drones], ['Perfect releases', d.stats.perfects],
        ['Distance travelled', (d.stats.distance / 1609).toFixed(1) + ' mi'], ['Top speed', Math.round(d.stats.topSpeed * 2.237) + ' mph'], ['Postcards', this.save.landmarkCount() + '/' + LANDMARKS.length]]
        .map(([k, v]) => h('div', { class: 'kv' }, h('span', {}, k), h('b', {}, v)))),
      h('div', { class: 'sec' }, 'CREDITS'),
      h('div', { class: 'card note', html: `City: NYC Open Data — Building Footprints, Street Centerline (OTI), Borough Boundaries (DCP), Parks Properties (NYC Parks).<br><br>
        Hero &amp; animations: Quaternius, Universal Animation Library 1 &amp; 2 (CC0).<br>Drones &amp; boss: Quaternius, Sci-Fi Essentials Kit (CC0).<br>Traffic: Kenney, Car Kit (CC0).<br>
        Music: Abstraction, Music Loop Bundle (CC0).<br>Sound: Chequered Ink, Kronbits (CC0); <b>Whoosh Sound Effects by Tagirijus (CC BY 4.0)</b>.<br>
        Fonts: Kaph (SIL OFL) and Jupiteroid (CC0) by GGBotNet.<br>Engine: three.js (MIT).<br><br>All assets sourced from itch.io. See CREDITS.md for links.` }),
      h('button', { class: 'btn sm r', style: 'margin:6px 0 20px', onclick: () => { if (confirm('Erase all progress? This cannot be undone.')) { this.save.reset(); location.reload(); } } }, 'RESET PROGRESS'),
    );
  }

  // ------------------------------------------------------------------ overlays
  closeOverlay() { this.over.classList.add('hide'); this.over.innerHTML = ''; }
  _overlay(...kids) {
    this.over.innerHTML = ''; this.over.classList.remove('hide');
    const s = h('div', { class: 'screen solid', 'data-ui': true }, ...kids);
    this.over.append(s);
    return s;
  }

  heldRow(held) {
    const ids = Object.keys(held);
    if (!ids.length) return h('div', { class: 'note', style: 'text-align:center' }, 'No mods yet');
    return h('div', { class: 'held' }, ...ids.map((id) => { const m = MOD_BY_ID[id]; return h('span', { class: 'r-' + m.rarity, title: m.name }, m.icon, held[id] > 1 ? h('b', {}, 'x' + held[id]) : null); }));
  }

  draft(choices, run, onPick) {
    this._overlay(h('div', { class: 'center draft' },
      h('h2', {}, 'PICK A MOD'), h('div', { class: 'sub' }, 'Call ' + run.callIndex + ' of ' + (run.chapter.calls + 1) + ' done · your build so far'),
      this.heldRow(run.held), h('div', { style: 'height:14px' }),
      ...choices.map((m) => h('button', { class: 'mod r-' + m.rarity, onclick: () => { this.closeOverlay(); onPick(m); } },
        h('div', { class: 'ico rb' }, m.icon),
        h('div', { class: 'grow' }, h('div', { class: 'rar' }, RARITY[m.rarity].name + ' · ' + TAGS[m.tag]), h('div', { class: 'n' }, m.name), h('div', { class: 'd' }, m.desc),
          h('div', { class: 'st' }, run.held[m.id] ? 'OWNED x' + run.held[m.id] + ' → x' + (run.held[m.id] + 1) : m.max > 1 ? 'STACKS UP TO x' + m.max : 'UNIQUE'))))));
  }

  pause(run, { onResume, onQuit, onRestart }) {
    const ch = run.chapter;
    this._overlay(h('div', { class: 'center' },
      h('h2', { style: 'text-align:center;font-size:32px' }, 'PAUSED'),
      h('div', { class: 'note', style: 'text-align:center;margin:4px 0 12px' }, run.roam ? 'Free Roam' : ch.name + ' · call ' + Math.min(run.callIndex + 1, ch.calls + 1) + ' of ' + (ch.calls + 1)),
      this.heldRow(run.held), h('div', { style: 'height:16px' }),
      h('button', { class: 'btn', onclick: this.click(() => { this.closeOverlay(); onResume(); }) }, 'RESUME'),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn g', onclick: this.click(() => { this.closeOverlay(); onRestart(); }) }, 'RESTART'), h('button', { class: 'btn g', onclick: this.click(() => { this.closeOverlay(); onQuit(); }, 'back') }, run.roam ? 'BACK TO HUB' : 'END SHIFT'))));
  }

  summary(r, onDone) {
    const body = h('div', { class: 'body' });
    const unl = (u) => u.type === 'level' ? ['🎖️', 'Courier level ' + u.level] : u.type === 'mod' ? [u.mod.icon, 'New mod in the pool: ', u.mod.name] : u.type === 'gear' ? [u.gear.icon, 'New gear: ', u.gear.name]
      : u.type === 'suit' ? ['🎨', 'New suit: ', SUITS[u.suit].name] : ['🗽', 'Set complete: ', u.set.name + ' — ' + u.set.perk];
    body.append(
      h('div', { class: 'res ' + (r.victory ? 'win' : 'lose'), style: 'padding-top:calc(var(--sat) + 26px)' },
        h('div', { class: 'rar', style: 'text-align:center;color:var(--dim)' }, (r.daily ? 'DAILY SHIFT · ' : '') + r.chapter.name.toUpperCase()),
        h('h2', {}, r.victory ? 'DISTRICT CLEARED' : 'SHIFT OVER'),
        r.victory ? stars(r.stars) : h('div', { class: 'note', style: 'text-align:center;margin:6px 0 8px' }, r.reason),
        h('div', { class: 'big' }, fmtNum(r.score)), h('div', { class: 'note', style: 'text-align:center;margin-bottom:12px' }, r.newBest ? '★ NEW BEST ★' : 'SCORE')),
      h('div', { class: 'card' }, ...[['Calls completed', r.calls + ' / ' + r.total], ['Tips earned', '🪙 ' + fmtNum(r.coins)], ['XP earned', '+' + fmtNum(r.xp)], ['Perfect releases', r.stat.perfects], ['Drones downed', r.stat.drones],
        ['Top speed', Math.round(r.stat.topSpeed * 2.237) + ' mph'], ['Peak Flow', 'x' + (1 + Math.min(4, Math.floor(r.stat.maxFlow / 20)))]].map(([k, v]) => h('div', { class: 'kv' }, h('span', {}, k), h('b', {}, v)))),
      h('div', { class: 'card' }, h('div', { class: 'xp' }, h('div', { class: 'n' }, 'COURIER LEVEL ' + r.level + ' · ' + r.xpNow + '/' + r.xpNeed + ' XP'), h('div', { class: 'bar' }, h('i', { style: `width:${(r.xpNow / r.xpNeed) * 100}%` })))),
      r.unlocked.length ? h('div', { class: 'sec' }, 'UNLOCKED') : null,
      ...r.unlocked.map((u) => { const [ic, a, b] = unl(u); return h('div', { class: 'unl' }, h('span', { style: 'font-size:22px' }, ic), h('span', {}, a, b ? h('b', {}, b) : null)); }),
      Object.keys(r.held).length ? h('div', { class: 'sec' }, 'YOUR BUILD') : null, Object.keys(r.held).length ? this.heldRow(r.held) : null,
    );
    this._overlay(body, h('div', { class: 'foot' }, h('button', { class: 'btn', onclick: this.click(() => { this.closeOverlay(); onDone(); }) }, 'CONTINUE')));
    if (r.unlocked.length) this.game.audio.play('levelup', 0.7);
  }
}
