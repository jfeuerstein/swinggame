// The few pieces every screen is built from (css/style.css has how they look): a header, a list row, a choice of a few,
// a round mark, a way to copy some text.  A screen that needs something else should first ask whether it does.
import { h } from './hud.js';
import { icon } from './icons.js';
import { fmtNum } from '../core/util.js';

export const DISTRICT = { fidi: 'FiDi', downtown: 'Downtown', chelsea: 'Chelsea', midtown: 'Midtown', uptown: 'Uptown', harlem: 'Harlem' };
/** What a district's ranks have brought its pay to: ×1.75. */
export const timesK = (k) => '×' + +k.toFixed(2);
export const DISTRICT_NAME = {
  fidi: 'Financial District',
  downtown: 'Downtown Loop',
  chelsea: 'Chelsea & Flatiron',
  midtown: 'Midtown',
  uptown: 'Uptown',
  harlem: 'Harlem & The Heights',
};

/** An amount of tips. */
export const tips = (n) => [icon('coin', 'coin'), ' ' + fmtNum(Math.floor(n))];
export const stars = (n) =>
  h('span', { class: 'stars', role: 'img', 'aria-label': n + ' of 3 stars' }, ...[0, 1, 2].map((i) => icon('star', i < n ? '' : 'off')));
/** A round mark with a glyph in it (or a face). */
export const bullet = (glyph, cls = '') => h('span', { class: 'bul ' + cls }, icon(glyph));
export const face = (id) => h('span', { class: 'bul' }, h('img', { src: 'assets/icons/crew/' + id + '.webp', alt: '' }));

/** A screen's header: what it is, a way back when there is one, whatever else goes on the right. */
export const head = (title, { back = null, logo = false } = {}, ...right) =>
  h(
    'div',
    { class: 'head' },
    back ? h('button', { class: 'ibtn back', 'aria-label': 'Back', onclick: back }, icon('left')) : null,
    h('h1', { class: logo ? 'logo' : '' }, logo ? h('img', { src: 'assets/icons/skyhook.svg', alt: title }) : title),
    ...right,
  );

/** A row of a list: a mark, a name, a line about it, a value.  With `onclick` it is a button that leads somewhere. */
export function row({ mark = null, n, d = '', v = '', bar = null, onclick = null }) {
  return h(
    onclick ? 'button' : 'div',
    { class: 'row', onclick: onclick || undefined },
    mark,
    h(
      'span',
      { class: 'grow' },
      h('div', { class: 'n' }, n),
      d ? h('div', { class: 'd' }, d) : null,
      bar == null ? null : h('div', { class: 'bar' }, h('i', { style: 'width:' + Math.round(bar * 100) + '%' })),
    ),
    v === '' ? null : h('span', { class: 'v' }, v),
    onclick ? icon('right') : null,
  );
}
export const list = (...rows) => h('div', { class: 'list' }, ...rows);
export const section = (title, right = '') => h('div', { class: 'sec' }, title, right ? h('span', {}, right) : null);
export const facts = (rows) => rows.map(([k, v]) => h('div', { class: 'kv' }, h('span', {}, k), h('b', {}, ...[].concat(v))));

/** A choice of a few: `opts` [[value, label]], `on` the one chosen. */
export const segments = (opts, on, pick) =>
  h(
    'div',
    { class: 'seg' },
    ...opts.map(([v, label]) => h('button', { class: v === on ? 'on' : '', 'aria-pressed': String(v === on), onclick: () => pick(v) }, label)),
  );

/** Some text to take away: a box with it in, and a button that copies it. */
export function copyBox(text, label, rows = 14) {
  const ta = h('textarea', { class: 'code', readonly: true, rows, 'aria-label': label });
  ta.value = text;
  const copy = h(
    'button',
    {
      class: 'btn',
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
    'Copy',
  );
  return [ta, copy];
}
