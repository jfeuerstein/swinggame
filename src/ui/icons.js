// One small family of line glyphs, drawn on a 24-unit grid with the same
// stroke weight, so every icon in the game belongs to the same poster.
const G = {
  // navigation
  shift: '<path d="M3 21V12h4v9M9 21V6l3-3 3 3v15M17 21v-8h4v8M2 21h20"/>',
  gear: '<circle cx="10" cy="12" r="6"/><circle cx="10" cy="12" r="1.6" class="f"/><path d="M16 10h3.5a2.5 2.5 0 0 1 0 5H18"/>',
  cards: '<rect x="3" y="6" width="18" height="12" rx="1"/><rect x="14.5" y="8.5" width="4" height="4.5"/><path d="M6 10.5h5.5M6 13.5h4.5"/>',
  suits: '<circle cx="12" cy="5.5" r="2.8"/><path d="M5.5 21l2-9.5h9l2 9.5M9 11.5l3 4 3-4"/>',
  more: '<path d="M4 7h8M17 7h3M4 12h2M11 12h9M4 17h10M19 17h1"/><circle cx="14.5" cy="7" r="2"/><circle cx="8.5" cy="12" r="2"/><circle cx="16.5" cy="17" r="2"/>',
  // HUD
  coin: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><path d="M12 9.5v5"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14" stroke-width="3.2"/>',
  lock: '<rect x="5.5" y="11" width="13" height="9" rx="1"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/><path d="M12 14.5v2"/>',
  star: '<path class="f" d="M12 2.6l2.8 6 6.6.7-4.9 4.5 1.4 6.5L12 17l-5.9 3.3 1.4-6.5-4.9-4.5 6.6-.7z"/>',
  check: '<path d="M4.5 12.5l5 5 10-11" stroke-width="2.6"/>',
  cross: '<path d="M6 6l12 12M18 6L6 18" stroke-width="2.6"/>',
  left: '<path d="M15 4.5l-7.5 7.5 7.5 7.5" stroke-width="2.6"/>',
  right: '<path d="M9 4.5l7.5 7.5-7.5 7.5" stroke-width="2.6"/>',
  plus: '<path d="M12 5v14M5 12h14" stroke-width="2.6"/>',
  // calls
  delivery: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
  rings: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.2"/>',
  signals: '<path d="M12 21V11.5M8 21h8"/><circle cx="12" cy="9" r="2" class="f"/><path d="M7.3 4.8a6.5 6.5 0 0 0 0 8.4M16.7 4.8a6.5 6.5 0 0 1 0 8.4"/>',
  hunt: '<circle cx="12" cy="13" r="4.5"/><circle cx="12" cy="13" r="1.4" class="f"/><path d="M3 6h6M15 6h6M6 6l3.2 3.6M18 6l-3.2 3.6"/>',
  chase: '<path d="M2.5 12h10M8.5 7l5 5-5 5M17 6v12M21 6v12"/>',
  climb: '<path d="M8 21V8l4-5 4 5v13M4.5 21h15M12 17.5v-6M9.6 13.6L12 11.2l2.4 2.4"/>',
  boss: '<path d="M12 2.5l9.5 9.5-9.5 9.5L2.5 12z"/><circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="1.1" class="f"/>',
  // mod families
  swing: '<path d="M4.5 4.5c7 0 12.5 4 14 11"/><circle cx="4.5" cy="4.5" r="1.7" class="f"/><path d="M18.5 15.5a3 3 0 1 1-4.2 3.2"/>',
  strike: '<path d="M13.5 2.5L5 14h6l-1.5 7.5L19 10h-6z"/>',
  guard: '<path d="M12 3l8 3v6c0 5-3.4 8-8 9.2C7.4 20 4 17 4 12V6z"/><path d="M12 8v8"/>',
  flow: '<path d="M3 9c3-3.2 6 3.2 9 0s6 3.2 9 0M3 15.5c3-3.2 6 3.2 9 0s6 3.2 9 0"/>',
  // gear slots
  gauntlet: '<circle cx="10" cy="12" r="6"/><circle cx="10" cy="12" r="1.6" class="f"/><path d="M16 10h3.5a2.5 2.5 0 0 1 0 5H18"/>',
  boots: '<path d="M8 3.5v9.5l-3.5 3.5v3.5h15v-3L13 13.5V3.5z"/><path d="M4.5 17h15"/>',
  core: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><circle cx="12" cy="12" r="3"/>',
  gadget: '<circle cx="12" cy="12" r="8.5"/><path d="M15.6 8.4l-2.2 5-5 2.2 2.2-5z"/>',
  // unlocks
  level: '<path d="M6 10l6-5.5 6 5.5M6 15l6-5.5 6 5.5M6 20l6-5.5 6 5.5"/>',
  // things found in the city (tally chips)
  hood: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2" class="f"/>',
  station: '<circle cx="12" cy="12" r="8.5"/><path d="M8 16V8.5l4 4.5 4-4.5V16"/>',
  bridge: '<path d="M2 17h20M6.5 17V5.5M17.5 17V5.5M6.5 6.5c3 6 8 6 11 0M2 11.5c2 0 3.8-2 4.5-5M22 11.5c-2 0-3.8-2-4.500-5"/>',
  crossing: '<path d="M2 17h20M6.5 17V5.5M17.5 17V5.5M6.5 6.5c3 6 8 6 11 0M2 11.5c2 0 3.8-2 4.5-5M22 11.5c-2 0-3.8-2-4.500-5"/>',
  ink: '<path class="f" d="M12 3c3.5 5 6 8 6 11.5a6 6 0 0 1-12 0C6 11 8.500 8 12 3z"/>',
  heart: '<path d="M12 20S4 14.5 4 9a4.200 4.200 0 0 1 8-1.800A4.200 4.200 0 0 1 20 9c0 5.500-8 11-8 11z"/>',
  stamp: '<circle cx="12" cy="12" r="8.5"/><path d="M7.5 12.500l3 3 6-6.500" stroke-width="2.4"/>',
  // gestures
  hold: '<circle cx="12" cy="12" r="3.6" class="f"/><circle cx="12" cy="12" r="8"/>',
  drag: '<circle cx="12" cy="12" r="3" class="f"/><path d="M2.5 12h4.5M17 12h4.5M5 9.2L2.3 12 5 14.8M19 9.2l2.7 2.8-2.7 2.8"/>',
  release: '<circle cx="12" cy="16.5" r="3"/><path d="M12 10.5V3M8.8 6l3.2-3.2L15.2 6"/>',
  up: '<circle cx="12" cy="18" r="2.6" class="f"/><path d="M12 13V3M7.5 7.5L12 3l4.5 4.5" stroke-width="2.6"/>',
  down: '<circle cx="12" cy="6" r="2.6" class="f"/><path d="M12 11v10M7.5 16.5L12 21l4.5-4.5" stroke-width="2.6"/>',
  tap: '<circle cx="12" cy="12" r="3" class="f"/><path d="M12 2.5v3.5M12 18v3.5M2.5 12H6M18 12h3.5M5.3 5.3l2.4 2.4M16.3 16.3l2.4 2.4M18.7 5.3l-2.4 2.4M7.7 16.3l-2.4 2.4"/>',
};

/** Returns an inline <svg> element for a glyph name. */
export function icon(name, cls = '') {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${G[name] || G.rings}</svg>`;
  return t.content.firstChild;
}
export const hasIcon = (name) => !!G[name];
