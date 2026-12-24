// Settings: a list of pages, each short enough to take in at once.
import { h } from './hud.js';
import { bullet, copyBox, facts, head, list, row, section, DISTRICT_NAME } from './bits.js';
import { MODS, RARITY, MOD_UNLOCK_LEVEL, MOD_FROM } from '../game/mods.js';
import { ORDER, wonMods } from '../game/campaign.js';
import { LANDMARKS } from '../game/landmarks.js';
import { BUILD } from '../version.js';

/** The front page, in groups: [page, title]. */
const PAGES = [
  [
    ['help', 'How to play'],
    ['job', 'How a shift works'],
    ['codex', 'Mods'],
  ],
  [
    ['controls', 'Controls'],
    ['display', 'Display'],
    ['sound', 'Sound and haptics'],
    ['comfort', 'Comfort'],
  ],
  [
    ['career', 'Career'],
    ['progress', 'Back up and restore'],
    ['testing', 'Testing tools'],
    ['credits', 'Credits'],
  ],
];
const TITLES = Object.fromEntries(PAGES.flat());

const HOW = [
  ['hold', 'Hold', 'In the air, your line catches a building and you swing. On the ground you run, on a wall you climb.'],
  ['drag', 'Drag sideways', 'Steer. It works from wherever your thumb is.'],
  ['release', 'Let go on the upswing', 'A well-timed release is a perfect: more speed, and more Flow.'],
  ['up', 'Flick up', 'Boost in the air. Jump from the ground or off a wall.'],
  ['down', 'Flick down', 'Dive onto a pin. Hold on the way down to catch a line out of the fall.'],
  ['tap', 'Tap', 'Zip to a ledge, and tap again as its mark goes gold to launch off it. With no ledge about, a pull forward. On the street, jump.'],
  ['corner', 'Steer at a marked corner', 'Your line goes onto the corner and slings you round it, onto the cross street.'],
];
const JOB = [
  ['delivery', 'Take an order', 'A yellow pin is a pickup and a teal pin a drop. The sign at the top points the way and names the cross streets.'],
  [
    'drone',
    'Beat the drone',
    'A Halcyon drone waits at every pickup. Take the package and it goes too. The sign counts the seconds you are ahead or behind. A boost aimed at it knocks it back, once a race: the ring on it says how many seconds. It is more the nearer the door, and twice as much from close up. Behind it, stay off the ground: its wake pulls you along. When it cuts across you, any flick gets clear, and the later the better.',
  ],
  ['pack', 'Do what it asks', 'Every package wants something: tricks, perfect releases, a dive. Do it on the way and it pays up to half as much again.'],
  ['double', 'Carry two', 'An order framed in teal is on your way. With both in the bag, each pays half as much again.'],
  [
    'flow',
    'Build Flow',
    'Swings, tricks and perfects fill it. The fuller it is, the more every delivery pays, and the faster it drains, so fill it for the door. Out of boosts, a step of it buys one at a drone, even one already knocked down.',
  ],
  [
    'flame',
    'Keep winning',
    'Every win in a row pays more than the last, up to more than five times over at sixteen, and brings quicker drones. Win by eight seconds and it counts as two, by twelve and it counts as three. Your streak carries over to the next shift.',
  ],
  [
    'cross',
    'Lose one',
    'A race lost or a package broken pays nothing, halves the streak and takes some of the Flow. The shift goes on until the clock runs out.',
  ],
  [
    'star',
    'Take on an ace',
    'A red drone is a bet, for the sum on its sign, and the sign gives your chances, by how your last races went. Nobody takes one by flying past: go straight at it. Seven in ten is worth taking, and less than that while your streak is short: the longer it is, the more a loss costs. Beat it and you are paid double, and the win counts twice for the district. Lose, and what is on the sign comes out of your pay: never more than a third of what is not bet already.',
  ],
  [
    'clock',
    'Finish strong',
    'The last minute pays half as much again. Then comes the last call, and you pick it: an ordinary drone for three times the pay, or their quickest for four.',
  ],
  [
    'boss',
    'Free the district',
    'Every delivery counts for good. Make enough and the district’s flagship races you for it. Win, and a new courier joins. Later it comes back for a rematch: better pay, new mods, and a rule you pick. From the sixth on you win handicaps: they pay for as long as you have them switched on.',
  ],
];
const howRows = (rows) => list(...rows.map(([glyph, n, d]) => row({ mark: bullet(glyph), n, d })));

export function settingsTab(m, scr, body) {
  const s = m.save.data.settings,
    g = m.game;
  const to = (page) => m.click(() => ((m.page = page), m.showHub()), page ? 'tab' : 'back');
  scr.prepend(m.page ? head(TITLES[m.page], { back: to('') }) : head('Settings', { back: m.click(() => m.showHub(m.from || 'shift'), 'back') }));

  const slider = (label, key) => {
    const val = h('span', {}, Math.round(s[key] * 100) + '%');
    return h(
      'div',
      { class: 'set' },
      h('div', { class: 'n' }, label, val),
      h('input', {
        type: 'range',
        min: 0,
        max: 100,
        value: Math.round(s[key] * 100),
        'aria-label': label,
        oninput: (e) => {
          s[key] = e.target.value / 100;
          val.textContent = e.target.value + '%';
          g.audio.applyVolumes();
        },
        onchange: () => m.save.commit(),
      }),
    );
  };
  const choice = (label, key, opts, note = '') =>
    h(
      'div',
      { class: 'set' },
      h('div', { class: 'n' }, label),
      h(
        'div',
        { class: 'seg' },
        ...opts.map(([v, name]) =>
          h(
            'button',
            {
              class: s[key] === v ? 'on' : '',
              'aria-pressed': String(s[key] === v),
              onclick: m.click(() => {
                s[key] = v;
                m.save.commit();
                g.applySettings();
                m.showHub();
              }, 'tab'),
            },
            name,
          ),
        ),
      ),
      note ? h('div', { class: 'note' }, note) : null,
    );

  const pages = {
    '': () => [
      ...PAGES.map((rows) => h('div', { style: 'margin-bottom:16px' }, list(...rows.map(([id, n]) => row({ n, onclick: to(id) }))))),
      h('div', { class: 'note', style: 'text-align:center' }, 'Skyhook NYC · build ' + BUILD),
    ],
    help: () => [
      howRows(HOW),
      h('div', { class: 'note', style: 'margin:14px 0' }, 'On a keyboard: Space to hold, A and D to steer, W to boost, S to dive, E to tap.'),
      h(
        'button',
        {
          class: 'btn g',
          onclick: m.click(() => {
            s.tutorialDone = false;
            s.tutorialStep = 0;
            m.save.commit();
            g.transition(() => g.startRoam());
          }, 'start'),
        },
        'Replay the training',
      ),
    ],
    job: () => [howRows(JOB)],
    controls: () => [
      choice('Playing thumb', 'lefty', [
        [false, 'Right'],
        [true, 'Left'],
      ]),
      choice('Steering', 'sensitivity', [
        [0.75, 'Low'],
        [1, 'Normal'],
        [1.35, 'High'],
      ]),
      choice(
        'Finding the address',
        'nav',
        [
          ['bearing', 'Pointer'],
          ['arrow', 'Pointer and arrow'],
        ],
        'The sign points the way as the crow flies. The arrow adds a mark at the edge of the screen.',
      ),
      choice(
        'Move cues',
        'cues',
        [
          ['learn', 'While learning'],
          ['always', 'Always'],
          ['off', 'Off'],
        ],
        'A small sign over your courier with the move you can make now. While learning, it goes once you know the move.',
      ),
    ],
    display: () => [
      choice(
        'On screen in play',
        'hud',
        [
          ['essential', 'Essentials'],
          ['full', 'Everything'],
        ],
        'Everything adds speed, height, wind, the street name, a minimap on shifts and every sound word.',
      ),
      choice('Animation', 'anim', [
        ['smooth', 'Smooth'],
        ['twos', 'On twos'],
      ]),
      choice('Graphics', 'quality', [
        ['auto', 'Auto'],
        ['low', 'Battery'],
        ['high', 'Sharp'],
      ]),
      choice('Frame rate', 'fpsCap', [
        [0, 'Smooth'],
        [30, '30, saves battery'],
      ]),
    ],
    sound: () => [
      slider('Sound effects', 'sfx'),
      slider('Music', 'music'),
      choice('Haptics, where supported', 'haptics', [
        [true, 'On'],
        [false, 'Off'],
      ]),
    ],
    comfort: () => [
      choice(
        'Camera motion',
        'motion',
        [
          ['auto', 'Auto'],
          ['full', 'Full'],
          ['reduced', 'Reduced'],
        ],
        'Reduced calms the camera’s kick and shake, the speed lines and the screen flashes. Auto follows your device.',
      ),
    ],
    codex: () => codex(m),
    career: () => career(m),
    progress: () => progress(m),
    testing: () => testing(m),
    credits: () => [h('div', { class: 'note', html: CREDITS })],
  };
  body.append(...(pages[m.page || ''] || pages[''])());
}

/** Every mod, by how rare it is; the ones still to come say when. */
function codex(m) {
  const got = wonMods(m.save),
    lv = (q) => (MOD_FROM[q.id] ? 100 + ORDER.indexOf(MOD_FROM[q.id][0]) + 10 * MOD_FROM[q.id][1] : MOD_UNLOCK_LEVEL[q.id] || 1), // (the ones to be won come last)
    own = (q) => (MOD_FROM[q.id] ? got.has(q.id) : lv(q) <= m.save.data.level),
    have = MODS.filter(own),
    rest = MODS.filter((q) => !own(q)).sort((a, b) => lv(a) - lv(b));
  const line = (q, own) => {
    const el = row({
      mark: bullet(own ? q.tag : 'lock'),
      n: q.name,
      d: own
        ? q.desc.replace(/\.$/, '') + '.' + (q.max > 1 ? ' Stacks ' + q.max + ' times.' : '')
        : MOD_FROM[q.id]
          ? MOD_FROM[q.id][1]
            ? 'Won in ' + DISTRICT_NAME[MOD_FROM[q.id][0]] + ', in its ' + ['first', 'second'][MOD_FROM[q.id][1] - 1] + ' rematch'
            : 'Comes with freeing ' + DISTRICT_NAME[MOD_FROM[q.id][0]]
          : 'Level ' + lv(q),
    });
    el.classList.add('r-' + (own ? q.rarity : 'common'));
    return el;
  };
  const by = (r) => have.filter((q) => q.rarity === r);
  return [
    h('div', { class: 'lede' }, 'You pick one before a shift and more as you deliver. Each lasts the shift.'),
    ...['common', 'rare', 'epic'].flatMap((r) =>
      by(r).length ? [section(RARITY[r].name, String(by(r).length)), list(...by(r).map((q) => line(q, true)))] : [],
    ),
    ...(rest.length ? [section('Still to come', String(rest.length)), list(...rest.map((q) => line(q, false)))] : []),
  ];
}

function career(m) {
  const d = m.save.data,
    t = d.stats.playTime || 0;
  return [
    h('div', { class: 'big' }, String(d.level), h('small', {}, 'courier level')),
    h(
      'div',
      { class: 'found', style: 'display:block' },
      ...facts([
        ['Shifts worked', d.stats.shifts],
        ['Jobs done', d.stats.calls],
        ['Perfect releases', d.stats.perfects],
        ['Distance', (d.stats.distance / 1609).toFixed(1) + ' mi'],
        ['Top speed', Math.round(d.stats.topSpeed * 2.237) + ' mph'],
        ['Best Flow', '+' + 10 * Math.min(4, Math.floor((d.stats.bestFlow || 0) / 20)) + '%'],
        ['Time in the air', Math.floor(t / 3600) + ' h ' + Math.floor((t % 3600) / 60) + ' min'],
        ['Postcards', m.save.landmarkCount() + ' of ' + LANDMARKS.length],
      ]),
    ),
  ];
}

/** A backup code to take away, a place to paste one, and a way to start over. */
function progress(m) {
  const [ta, copy] = copyBox(m.save.exportCode(), 'Backup code', 3),
    inp = h('textarea', { class: 'code', rows: 3, placeholder: 'SKY1.…', 'aria-label': 'Paste a backup code' }),
    msg = h('div', { class: 'note', style: 'min-height:21px;margin:-6px 0 10px', role: 'status' });
  copy.className = 'btn g';
  return [
    h('div', { class: 'lede' }, 'Your progress lives in this browser. This code is all of it: keep it somewhere safe, or use it to move to another device.'),
    ta,
    copy,
    section('Restore'),
    inp,
    msg,
    h(
      'button',
      {
        class: 'btn g',
        onclick: () => {
          let okay = false;
          try {
            okay = m.save.importCode(inp.value);
          } catch (e) {
            okay = false;
          }
          if (okay) return location.reload();
          msg.textContent = 'That code did not work. Check that it was copied whole.';
          m.game.audio.play('deny', 0.6);
        },
      },
      'Restore',
      h('small', {}, 'Replaces everything on this device'),
    ),
    section('Start over'),
    h(
      'button',
      {
        class: 'btn bad',
        onclick: () => {
          if (confirm('Erase all progress? This cannot be undone.')) {
            m.save.reset();
            location.reload();
          }
        },
      },
      'Erase all progress',
    ),
  ];
}

function testing(m) {
  const g = m.game;
  return [
    section('Playtest notes'),
    h(
      'div',
      { class: 'lede' },
      'This device, your settings, how each shift went and the frame rate, to paste into a message. Open the game with ?playtest for a flag button that marks confusing moments.',
    ),
    h('button', { class: 'btn g', onclick: m.click(() => report(m, 'Playtest notes', '', g.playtest.notes())) }, 'Show the notes'),
    section('Performance test'),
    h('div', { class: 'lede' }, 'Flies the same minute down Broadway and times every frame. Keep the phone still and your hands off it.'),
    h(
      'button',
      {
        class: 'btn g',
        onclick: m.click(() => {
          if (g.run && !g.run.roam) return g.hud.toast('Finish the shift first', 'The performance test flies over the open city');
          m.closeOverlay();
          g.bench.run();
        }),
      },
      'Run the test',
    ),
  ];
}

/** A page of text to copy. */
function report(m, title, lede, text) {
  const [ta, copy] = copyBox(text, title, 16),
    done = m.click(() => m.closeOverlay(), 'back');
  m._overlay(
    'page',
    head(title, { back: done }),
    h('div', { class: 'body' }, lede ? h('div', { class: 'lede' }, lede) : null, ta),
    h('div', { class: 'foot' }, h('button', { class: 'btn g', onclick: done }, 'Done'), copy),
  );
}
/** The performance test's results (src/game/bench.js). */
export const benchResults = (m, text) => report(m, 'Performance test', 'Copy these into a message to say how the game runs on this device.', text);

const CREDITS = `<b>City</b><br>NYC Open Data: Building Footprints, Street Centerline (OTI), Borough Boundaries (DCP), Parks Properties and the 2015 Street Tree Census (NYC Parks), the Planimetric Database (OTI). Park paths, woods, lawns and piers: © OpenStreetMap contributors (ODbL).<br><br>
<b>Models and animation</b><br>Hero and animations: Quaternius, Universal Animation Library 1 &amp; 2 (CC0). Drones and boss: Quaternius, Sci-Fi Essentials Kit (CC0). Traffic, trees, street fixtures and people: modelled for this game.<br><br>
<b>Music and sound</b><br>Abstraction, Music Loop Bundle (CC0). Chequered Ink, Kronbits (CC0). Whoosh Sound Effects by Tagirijus (CC BY 4.0).<br><br>
<b>Type</b><br>Archivo by Omnibus-Type, Cinzel, Poiret One, Caveat Brush and Alfa Slab One (SIL OFL 1.1). Permanent Marker by Font Diner (Apache 2.0).<br><br>
<b>Engine</b><br>three.js (MIT).<br><br>Sources and links for every asset are in CREDITS.md.`;
