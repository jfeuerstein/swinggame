// The portfolio: each district's own things to find, drawn in that district's medium (src/world/media.js lists the
// sets).  A set lives here once it has its pages written and a way to draw them; Downtown's are the first:
//   zine pages   24 pages of LOW TONER, a photocopied neighbourhood zine, left on the low roofs
//   gig flyers   12 flyers for made-up bands, pasted up at street level along the pavements
// Everything is placed deterministically from the map (the same for every player) and kept out of quiet ground.
// Finding a whole set of a district's things unlocks that district's variant cover for the hub.
import * as THREE from 'three';
import { MEDIA } from '../world/media.js';
import { mulberry32, hashStr, pointInPoly } from '../core/util.js';
import { toonMaterial } from '../core/toon.js';

/** Sets that are in the game, by id: where they go, how a piece is drawn, and what each one is. */
export const PAGES = {
  zine: {
    medium: 'photocopy', where: 'roof', kind: 'zine', pay: [25, 20],
    titles: [
      'Cover: LOW TONER, issue one', "Editor's note: printed after hours, folded by hand", 'How to fold eight pages from one sheet', 'A map of good stoops',
      'Fire-escape gardens: tomatoes, basil, one stubborn fig', 'Overheard on the platform', 'Letters: "please stop swinging past my window at 6am"', 'Pigeon census, Tompkins Square',
      'Crate-digging, a beginner\'s guide', "The copy shop's opening hours, annotated", 'How to read a paste-up wall, oldest layer first', 'Wheat paste: flour, water, patience',
      'Water towers, ranked', 'Comic strip: "The Courier"', 'Classifieds: band seeks drummer, must own van', 'Poetry corner: ode to a fourth-floor walk-up',
      'Street trees, a field guide', 'Interview with a sign painter', 'Night bus manners', 'Free things to do this week',
      'Hand-drawn crossword', 'Centrefold: the skyline in cut-outs', 'Back issues, and where to find them', 'Back cover: copy this and pass it on',
    ],
  },
  flyers: {
    medium: 'photocopy', where: 'wall', kind: 'flyer', pay: [30, 25],
    titles: [
      'LOW TONER · basement show, all ages', 'PAPER JAM with THE COLLATORS', 'SIDE B · record release', 'FEEDBACK LOOP · free before nine',
      'THE STAPLE GUNS · Sunday matinee', 'NIGHT SHIFT CHOIR · on the roof', 'THE FIRE ESCAPES · acoustic set', 'HALF-TONE HEROES · garden benefit',
      'DUPLEX · two bands, one floor', 'THE WALK-UPS · fourth floor, bring earplugs', 'MISFEED · noise night', 'CLOSING TIME · last show at the copy shop',
    ],
  },
};

/** Every set the game knows about, with its medium and how many pieces it should have. */
export function liveSets() {
  const out = [];
  MEDIA.forEach((m, mi) => {
    for (const s of m.sets || []) {
      const p = PAGES[s.id];
      if (p && p.medium === m.id) out.push({ ...s, ...p, mi, mediumName: m.name, district: m.district });
    }
  });
  return out;
}

/**
 * Places every live set's pieces in its medium's neighbourhoods.  `ow` is the OpenWorld (hoods, city, streets);
 * `ok(x, z)` says whether a point may hold something (mainland, not quiet ground).
 */
export function placePages(ow, ok) {
  const city = ow.city, streets = ow.streets, out = [];
  const flat = (x, z, h) => city.heightAt(x + 2, z + 2) === h && city.heightAt(x - 2, z - 2) === h && city.heightAt(x + 2, z - 2) === h && city.heightAt(x - 2, z + 2) === h;
  for (const set of liveSets()) {
    const hoods = MEDIA[set.mi].hoods.map((id) => ow.hoods.find((h) => h.id === id)).filter(Boolean).sort((a, b) => b.area - a.area);
    if (!hoods.length) continue;
    const mine = [];
    for (let k = 0, miss = 0; mine.length < set.n && miss < hoods.length * 3; k++) {
      const h = hoods[k % hoods.length], rnd = mulberry32(hashStr(set.id + h.id + k));
      let spot = null;
      for (let i = 0; i < 160 && !spot; i++) {
        const x = h.minx + rnd() * (h.maxx - h.minx), z = h.minz + rnd() * (h.maxz - h.minz);
        if (!h.rings.some((r) => pointInPoly(x, z, r, r.length / 2)) || !ok(x, z)) continue;
        if (set.where === 'roof') {
          const hgt = city.heightAt(x, z);
          if (hgt < 7 || hgt > 45 || !flat(x, z, hgt)) continue;
          spot = { x, y: hgt + 1.4, z };
        } else {
          // on the pavement, against a building's front: a paste-up at head height
          const s = streets.nearest(x, z, 60);
          if (!s || s.seg.type !== 1) continue;
          const L = Math.hypot(s.dx, s.dz) || 1, nx = -s.dz / L, nz = s.dx / L, off = s.seg.w / 2 + 2.4;
          for (const side of [1, -1]) {
            const px = s.x + nx * off * side, pz = s.z + nz * off * side;
            if (city.heightAt(px, pz) === 0 && city.heightAt(px + nx * 5 * side, pz + nz * 5 * side) > 6 && ok(px, pz)) { spot = { x: px, y: 2.3, z: pz }; break; }
          }
        }
        if (spot && (mine.some((q) => Math.hypot(q.x - spot.x, q.z - spot.z) < 70) || out.some((q) => Math.hypot(q.x - spot.x, q.z - spot.z) < 30))) spot = null;
      }
      if (!spot) { miss++; continue; }
      mine.push({ id: set.id[0] + Math.round(spot.x / 2) + '_' + Math.round(spot.z / 2), set: set.id, ...spot, hood: h });
    }
    // numbered in a fixed order (west to east, then north to south) so page 1 is always the same page
    mine.sort((a, b) => a.x - b.x || a.z - b.z).forEach((q, i) => { q.n = i + 1; q.title = set.titles[i]; });
    out.push(...mine);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ the pieces
/** A piece of the set as it is drawn: one texture per kind (the Album draws each piece's own title). */
function pieceTexture(kind) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 352;
  const g = c.getContext('2d'), rnd = mulberry32(hashStr(kind)), W = 256, H = 352;
  const speckle = (n, a) => { g.fillStyle = `rgba(17,17,17,${a})`; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(rnd() * W, rnd() * H, 0.6 + rnd() * 1.4, 0, 6.283); g.fill(); } };
  if (kind === 'zine') {
    g.fillStyle = '#F4F1EA'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#111'; g.fillRect(0, 0, W, 8); g.fillRect(0, H - 8, W, 8);            // the copier's dark edges
    g.font = '58px Marker, cursive'; g.textAlign = 'center'; g.fillStyle = '#FF3EA5'; g.fillText('LOW', W / 2 + 4, 78); g.fillText('TONER', W / 2 + 4, 136);
    g.fillStyle = '#111'; g.fillText('LOW', W / 2, 74); g.fillText('TONER', W / 2, 132);
    // a cut-out photo, copied once too often: hard blacks in a box
    g.fillStyle = '#111'; g.fillRect(34, 160, 188, 128); g.fillStyle = '#F4F1EA';
    for (let i = 0; i < 7; i++) { const x = 40 + rnd() * 160, w = 10 + rnd() * 26, h = 30 + rnd() * 80; g.fillRect(x, 282 - h, w, h); }
    g.fillStyle = '#111'; g.font = '20px Marker, cursive'; g.fillText('no. 1 · copy & pass on', W / 2, 322);
    g.fillStyle = 'rgba(200,180,138,0.9)'; g.save(); g.translate(206, 30); g.rotate(0.7); g.fillRect(-40, -12, 80, 24); g.restore();
    speckle(260, 0.55);
  } else {
    g.fillStyle = '#F5E10A'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#111'; g.font = 'bold 66px Letter, Impact, sans-serif'; g.textAlign = 'center';
    g.fillText('LIVE', W / 2, 84); g.font = 'bold 40px Letter, Impact, sans-serif'; g.fillText('TONIGHT', W / 2, 130);
    g.fillStyle = '#FF3EA5'; g.beginPath();                                               // a pink starburst with the price
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283, r = i % 2 ? 40 : 58; g.lineTo(128 + Math.cos(a) * r, 222 + Math.sin(a) * r); }
    g.closePath(); g.fill();
    g.fillStyle = '#111'; g.font = '26px Marker, cursive'; g.fillText('$5', 128, 232);
    g.font = '20px Marker, cursive'; g.fillText('all ages · doors at 8', W / 2, 316);
    for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(17,17,17,0.12)'; g.fillRect(20 + rnd() * 216, 0, 1 + rnd() * 2, H); }      // streaks from the feeder
    speckle(160, 0.5);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Registers the pickup look of each kind with the entity layer (thin sheets that turn in the air). */
export function registerPieces(entities) {
  const make = (kind, w, h, d) => {
    let tex = pieceTexture(kind);
    // drawn before the lettering faces load, the sheet would keep a fallback face: draw it again once they are in
    document.fonts?.load('40px Marker').then(() => { const t = pieceTexture(kind); mat.map = t; mat.emissiveMap = t; mat.needsUpdate = true; tex.dispose(); tex = t; }, () => {});
    const mat = toonMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 });
    entities.pickupKinds[kind] = [new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), mat, 1.5];
  };
  make('zine', 0.8, 1.1, 0.08);
  make('flyer', 0.9, 1.25, 0.03);
}
