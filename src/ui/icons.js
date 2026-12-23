// One small family of line glyphs, drawn on a 24-unit grid with the same
// stroke weight, so every icon in the game belongs to the same set.
const G = {
  // navigation
  shift: '<path d="M3 21V12h4v9M9 21V6l3-3 3 3v15M17 21v-8h4v8M2 21h20"/>',
  gear: '<circle cx="10" cy="12" r="6"/><circle cx="10" cy="12" r="1.6" class="f"/><path d="M16 10h3.5a2.5 2.5 0 0 1 0 5H18"/>',
  cards: '<rect x="3" y="6" width="18" height="12" rx="1"/><rect x="14.5" y="8.5" width="4" height="4.5"/><path d="M6 10.5h5.5M6 13.5h4.5"/>',
  suits: '<circle cx="12" cy="5.5" r="2.8"/><path d="M5.5 21l2-9.5h9l2 9.5M9 11.5l3 4 3-4"/>',
  more: '<path d="M4 7h8M17 7h3M4 12h2M11 12h9M4 17h10M19 17h1"/><circle cx="14.5" cy="7" r="2"/><circle cx="8.5" cy="12" r="2"/><circle cx="16.5" cy="17" r="2"/>',
  play: '<path class="f" d="M7 4.6c0-1 1.1-1.6 2-1.1l11 7.2c.8.5.8 1.7 0 2.2L9 20.4c-.9.6-2 0-2-1z"/>',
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
  minus: '<path d="M5 12h14" stroke-width="2.6"/>',
  // calls
  delivery: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
  rings: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.2"/>',
  broadway: '<path d="M7 21L10.5 3M17 21L13.5 3M9.7 7h4.6M8.8 12h6.4M7.9 17h8.2"/>',
  signals: '<path d="M12 21V11.5M8 21h8"/><circle cx="12" cy="9" r="2" class="f"/><path d="M7.3 4.8a6.5 6.5 0 0 0 0 8.4M16.7 4.8a6.5 6.5 0 0 1 0 8.4"/>',
  chase: '<path d="M2.5 12h10M8.5 7l5 5-5 5M17 6v12M21 6v12"/>',
  climb: '<path d="M8 21V8l4-5 4 5v13M4.5 21h15M12 17.5v-6M9.6 13.6L12 11.2l2.4 2.4"/>',
  laundry: '<path d="M2.5 5.5c6 4 13 4 19 0"/><path d="M6 8v6h3.5V8.6M13.5 8.8V16l2.2-1.5 2.3 1.5V8.2"/>',
  crowns: '<path d="M4 20h16M6 20V12l3 2 3-6 3 6 3-2v8M12 8V3"/>',
  awnings: '<path d="M3 6h18l-2 6H5zM5 12c0 2 2.3 2 2.3 0 0 2 2.4 2 2.4 0 0 2 2.3 2 2.3 0 0 2 2.4 2 2.4 0 0 2 2.3 2 2.3 0 0 2 2.3 2 2.3 0M5 12v9M19 12v9"/>',
  sky: '<path d="M3 20h4M17 20h4M5 20c1-9 13-9 14 0" stroke-dasharray="2.4 2.2"/><circle cx="5" cy="20" r="1.6" class="f"/><circle cx="19" cy="20" r="1.6" class="f"/>',
  boss: '<path d="M12 2.5l9.5 9.5-9.5 9.5L2.5 12z"/><circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="1.1" class="f"/>',
  // packages (src/game/packages.js)
  parcel: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
  hot: '<path d="M3.5 12h17a8.5 7 0 0 1-17 0zM8 20h8"/><path d="M8.5 3.5c-1 1.5 1 2.5 0 4.5M12 3c-1 1.5 1 2.5 0 4.5M15.5 3.5c-1 1.5 1 2.5 0 4.5"/>',
  fragile: '<path d="M7 3h10c0 6-2 8.5-5 8.5S7 9 7 3zM12 11.5V20M8 20.5h8"/><path d="M9.5 5.5l1.5 2-1 1.5"/>',
  coffee: '<path d="M5 8h12l-1.3 12H6.3zM4 8h14M7 8l1-4h6l1 4M17.5 11h1.5a2 2 0 0 1 0 4h-1.9"/>',
  express: '<rect x="7" y="6" width="14" height="12" rx="1"/><path d="M7 7l7 6 7-6M2 9h3M1 12.5h4M2 16h3"/>',
  balloons: '<ellipse cx="9" cy="8" rx="4" ry="5"/><ellipse cx="16" cy="9.5" rx="3.5" ry="4.5"/><path d="M9 13c0 3 3 4 3 8M16 14c0 3-4 3-4 7"/>',
  bulky: '<rect x="2.5" y="7" width="19" height="13" rx="1"/><path d="M2.5 11.5h19M9 7V4h6v3M10 15h4"/>',
  tickets: '<path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z"/><path d="M15 7v10" stroke-dasharray="1.6 1.6"/><path d="M6.5 12h5"/>',
  canvas: '<path d="M5 3l2 18M19 3l-2 18M4 6h16v10H4z"/><path d="M7 13c2-4 4 1 6-2s3 1 4-1"/>',
  pizza:
    '<path d="M12 21L3.5 5.5a16 16 0 0 1 17 0z"/><path d="M4.8 7.8a13 13 0 0 1 14.4 0"/><circle cx="10" cy="11" r="1.3" class="f"/><circle cx="14" cy="13" r="1.3" class="f"/>',
  bid: '<rect x="3" y="6" width="18" height="12" rx="1"/><path d="M3 7l9 6 9-6"/><circle cx="12" cy="15.5" r="2.2" class="f"/>',
  bouquet:
    '<circle cx="8" cy="7" r="2.6"/><circle cx="16" cy="7" r="2.6"/><circle cx="12" cy="4.5" r="2.6"/><path d="M8 9.5l4 6 4-6M12 15.5v6M8.5 14h7l-3.5 7.5z"/>',
  cat: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 4h8M12 4v3M14.5 10v10M18 10v10"/><path d="M6 14l1-2.5 1 1.5h1.5l1-1.5 1 2.5"/>',
  drone: '<path d="M7 12h10M12 12v3M9.5 15h5"/><circle cx="5" cy="9" r="2.6"/><circle cx="19" cy="9" r="2.6"/><path d="M7 10.5l2 1.5M17 10.5l-2 1.5"/>',
  clock: '<circle cx="12" cy="13" r="8"/><path d="M12 8.5V13l3 2M9.5 2.5h5"/>',
  rain: '<path d="M6 13a4 4 0 0 1 .8-7.9A5.5 5.5 0 0 1 17.5 6 3.5 3.5 0 0 1 18 13zM8 16l-1.5 4M12.5 16L11 20M17 16l-1.5 4"/>',
  // mod families
  pack: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
  route:
    '<circle cx="6" cy="18" r="2.2" class="f"/><circle cx="18" cy="6" r="2.2"/><path d="M8 18h5a3.5 3.5 0 0 0 0-7h-2a3.5 3.5 0 0 1 0-7h5" stroke-dasharray="2.6 2"/>',
  swing: '<path d="M4.5 4.5c7 0 12.5 4 14 11"/><circle cx="4.5" cy="4.5" r="1.7" class="f"/><path d="M18.5 15.5a3 3 0 1 1-4.2 3.2"/>',
  flow: '<path d="M3 9c3-3.2 6 3.2 9 0s6 3.2 9 0M3 15.5c3-3.2 6 3.2 9 0s6 3.2 9 0"/>',
  // mods (src/game/mods.js: glyph), those that are not already something else's picture
  pump: '<path d="M4 20v-4M9.3 20v-7M14.7 20V9.5M20 20V6" stroke-width="2.8"/><path d="M3.5 9.5L10 4M6.4 3.6L10.2 3.8 9.9 7.6"/>',
  flame:
    '<path d="M12 21.5c-4 0-6.5-2.7-6.5-6.2C5.5 11 9.5 9 10 2.5c4.5 2 5 6 4.5 8 1.2-.5 1.8-1.5 2-2.7 1.5 2 2 4.5 2 6.8 0 4.2-2.5 6.9-6.5 6.9z"/><path d="M12 21.5c-1.8-1.5-2-4 0-6.5 2 2.5 1.8 5 0 6.5z"/>',
  wing: '<path d="M12 4.5L2 14.5l5.5-1L12 20l4.5-6.5 5.5 1z"/><path d="M12 4.5V20"/>',
  meteor: '<circle cx="8.5" cy="15.5" r="5"/><path d="M12.5 11.5L21 3M8.5 7.5L13 3M16.5 15.5L21 11"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><circle cx="8.7" cy="8.7" r="1.5" class="f"/><circle cx="15.3" cy="15.3" r="1.5" class="f"/><circle cx="12" cy="12" r="1.5" class="f"/>',
  jar: '<path d="M7 7.5h10v11a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 7 18.5zM6 4h12v3.5H6z"/><circle cx="10.5" cy="17" r="1.6" class="f"/><circle cx="13.7" cy="14" r="1.6" class="f"/>',
  double: '<rect x="3" y="10.5" width="10.5" height="10" rx="1"/><path d="M8 7V3.5h13V14h-4M3 14.5h10.5"/>',
  door: '<path d="M6.5 21V3.5h11V21M4 21h16"/><circle cx="14" cy="12.5" r="1.3" class="f"/>',
  drop: '<path d="M12 2.5c4.5 5.5 7 8.8 7 12a7 7 0 0 1-14 0c0-3.2 2.5-6.5 7-12z"/><path d="M8.5 14.5a3.5 3.5 0 0 0 3 3.5"/>',
  shield: '<path d="M12 2.5l8 3v6c0 5-3.5 8.3-8 10-4.5-1.7-8-5-8-10v-6z"/><path d="M8.3 11.7l2.7 2.7 4.7-5"/>',
  pocket: '<path d="M4 5h16v8.5a8 7.5 0 0 1-16 0zM4 9h16"/><path d="M12 12v5M9.5 14.5h5"/>',
  throw: '<path d="M3 19C5 9 12 5 18 9" stroke-dasharray="2.6 2.2"/><path d="M15 14.5l5-1.5 1 4.5-5 1.5z"/><circle cx="3.5" cy="19.5" r="1.7" class="f"/>',
  moretime: '<path d="M19.5 11A8 8 0 1 0 12 21M12 8.5V13l-2.5 2M9.5 2.5h5"/><path d="M18 14.5v7M14.5 18h7" stroke-width="2.6"/>',
  burst: '<path d="M12 2.5l2.2 5.2 5.3-2-2 5.3 5 2.2-5 2.2 2 5.3-5.3-2L12 22l-2.2-5.3-5.3 2 2-5.3-5-2.2 5-2.2-2-5.3 5.3 2z"/>',
  flag: '<path d="M5 21.5v-18M5 4h14l-3 4.5 3 4.5H5"/>',
  wind: '<path d="M2.5 9H14a3 3 0 1 0-2.8-4M2.5 13.5h15.7a2.8 2.8 0 1 1-2.6 3.9M2.5 18H10"/>',
  street: '<path d="M8 3L3.5 21M16 3l4.5 18M12 3.5v3M12 10.5v3.5M12 18v3"/>',
  // the kit's tools
  gauntlet: '<circle cx="10" cy="12" r="6"/><circle cx="10" cy="12" r="1.6" class="f"/><path d="M16 10h3.5a2.5 2.5 0 0 1 0 5H18"/>',
  boots: '<path d="M8 3.5v9.5l-3.5 3.5v3.5h15v-3L13 13.5V3.5z"/><path d="M4.5 17h15"/>',
  core: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><circle cx="12" cy="12" r="3"/>',
  gadget: '<circle cx="12" cy="12" r="8.5"/><path d="M15.6 8.4l-2.2 5-5 2.2 2.2-5z"/>',
  // unlocks
  level: '<path d="M6 10l6-5.5 6 5.5M6 15l6-5.5 6 5.5M6 20l6-5.5 6 5.5"/>',
  // gestures
  hold: '<circle cx="12" cy="12" r="3.6" class="f"/><circle cx="12" cy="12" r="8"/>',
  drag: '<circle cx="12" cy="12" r="3" class="f"/><path d="M2.5 12h4.5M17 12h4.5M5 9.2L2.3 12 5 14.8M19 9.2l2.7 2.8-2.7 2.8"/>',
  release: '<circle cx="12" cy="16.5" r="3"/><path d="M12 10.5V3M8.8 6l3.2-3.2L15.2 6"/>',
  up: '<circle cx="12" cy="18" r="2.6" class="f"/><path d="M12 13V3M7.5 7.5L12 3l4.5 4.5" stroke-width="2.6"/>',
  down: '<circle cx="12" cy="6" r="2.6" class="f"/><path d="M12 11v10M7.5 16.5L12 21l4.5-4.5" stroke-width="2.6"/>',
  tap: '<circle cx="12" cy="12" r="3" class="f"/><path d="M12 2.5v3.5M12 18v3.5M2.5 12H6M18 12h3.5M5.3 5.3l2.4 2.4M16.3 16.3l2.4 2.4M18.7 5.3l-2.4 2.4M7.7 16.3l-2.4 2.4"/>',
  // move cues (src/player/cues.js): a held thumb is the filled dot, the arrow is where it goes
  steerR: '<circle cx="6" cy="12" r="3" class="f"/><path d="M10.5 12H21M17 8l4 4-4 4"/>',
  steerL: '<circle cx="18" cy="12" r="3" class="f"/><path d="M13.5 12H3M7 8l-4 4 4 4"/>',
  swipe: '<path d="M2.5 12h19M6.5 8l-4 4 4 4M17.5 8l4 4-4 4"/>',
  cling: '<circle cx="12" cy="6.5" r="2.6" class="f"/><circle cx="12" cy="6.5" r="5"/><path d="M12 14.5V21M8.8 17.8L12 21l3.2-3.2"/>',
  reel: '<circle cx="12" cy="12" r="2.8" class="f"/><path d="M12 2.5V8M12 16v5.5M8.8 5.7L12 2.5l3.2 3.2M8.8 18.3l3.2 3.2 3.2-3.2"/>',
  corner: '<path d="M6 21v-8a6 6 0 0 1 6-6h8"/><path d="M16 3l4 4-4 4"/>',
  ledge: '<path d="M3.5 20h17"/><path d="M12 16V5M7.5 9.5L12 5l4.5 4.5"/>',
};

/** Returns an inline <svg> element for a glyph name. */
export function icon(name, cls = '') {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${G[name] || G.rings}</svg>`;
  return t.content.firstChild;
}
