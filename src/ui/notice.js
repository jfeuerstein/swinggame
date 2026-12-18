// Notices that sit above everything (menus, the HUD, the loading card): the game crashed, another
// copy took over the save, the graphics were lost for a moment.  One per id; showing it again replaces it.
import { h } from './hud.js';

const shown = new Map();

/** { id, title, text, actions: [[label, fn, primary?]] }.  Returns a function that closes it. */
export function notice({ id, title, text, actions = [] }) {
  closeNotice(id);
  const close = () => closeNotice(id);
  const el = h(
    'div',
    { class: 'notice', 'data-ui': true, role: 'alertdialog', 'aria-label': title },
    h(
      'div',
      { class: 'card' },
      h('div', { class: 't' }, title),
      text ? h('div', { class: 'x' }, text) : null,
      actions.length
        ? h(
            'div',
            { class: 'acts' },
            ...actions.map(([label, fn, primary]) =>
              h(
                'button',
                {
                  class: 'btn' + (primary ? '' : ' g'),
                  onclick: () => {
                    close();
                    if (fn) fn();
                  },
                },
                label,
              ),
            ),
          )
        : null,
    ),
  );
  document.body.append(el);
  shown.set(id, el);
  return close;
}
export function closeNotice(id) {
  const el = shown.get(id);
  if (el) {
    el.remove();
    shown.delete(id);
  }
}
export const hasNotice = (id) => shown.has(id);
