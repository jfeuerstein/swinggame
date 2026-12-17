// The portfolio: each district's own things to find, drawn in that district's medium (src/world/media.js lists the
// sets).  A set lives here once it has its pieces written and a way to draw them:
//   Downtown   zine pages      24 pages of LOW TONER, a photocopied neighbourhood zine, left on the low roofs
//              gig flyers      12 flyers for made-up bands, pasted up at street level along the pavements
//   FiDi       bonds           20 certificates of invented companies, on the ledges and setbacks
//              rubbings        12 graphite rubbings of parade markers, on the pavements of lower Broadway
//   Midtown    neon letters    20 tube letters on the setbacks; together they spell a sign over Times Square
//              window cards    12 cards for invented shows, in the theatre blocks' windows
// Everything is placed deterministically from the map (the same for every player) and kept out of quiet ground.
// Finding a whole set of a district's things unlocks that district's variant cover for the hub.
import * as THREE from 'three';
import { MEDIA } from '../world/media.js';
import { mulberry32, hashStr, pointInPoly } from '../core/util.js';
import { toonMaterial } from '../core/toon.js';
import { rosette } from '../ui/letters.js';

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
  // FiDi.  Every company, serial and parade is invented; no real certificate design is copied.
  bonds: {
    medium: 'engraved', where: 'roof', minH: 12, maxH: 140, spacing: 50, kind: 'bond', pay: [30, 25], tag: (q) => 'No. ' + q.serial,
    titles: [
      "The Harbour Pilots' Benevolent Bond", 'The Pearl Street Oyster Company, one share', "The Bowling Green Lamplighters' Fund", 'The Water Street Sail-Loft Company',
      "The Downtown Pigeon Fanciers' Society, life membership", "The Ferry Commuters' Rainy-Day Bond", "The Stone Street Bakers' Cooperative", 'The Hot-Dog Cart Mutual Assurance Company',
      "The Night-Shift Elevator Operators' Union", 'The Beaver Street Typewriter Repair Company', 'The Old Slip Rope & Rigging Company', "The Maiden Lane Clockmakers' Guild",
      'The Battery Bench Preservation Bond', 'The Exchange Place Shoeshine Company', "The Broad Street Window-Washers' Fund", 'The Whitehall Tugboat Company, ordinary share',
      "The Front Street Sardine Packers' Concern", 'The Hanover Square Map & Chart Company', 'The Liberty Street Courier Company', "The Skyhook Couriers, founder's share",
    ],
  },
  rubbings: {
    medium: 'engraved', where: 'broadway', hoods: ['MN0101'], spacing: 55, kind: 'rubbing', pay: [30, 25], tag: (q) => 'no. ' + q.n,
    titles: [
      'For the harbour pilots, who brought the fog fleet home', 'For the night-shift nurses', 'For the bridge painters, who finished', 'For the stickball champions of Pearl Street',
      "For the city's oldest crossing guard", 'For the ferry that never missed a crossing', 'For the motormen, on the line\'s hundredth birthday', 'For the plough drivers after the big snow',
      "For the library's millionth book", 'For the pigeons, by popular demand', 'For the hot-dog vendors of the Battery', 'For the couriers, who kept the city moving',
    ],
  },
  // Midtown.  The letters spell a sign of our own; the shows are invented, with no real titles or logos.
  letters: {
    medium: 'neon', where: 'roof', minH: 20, maxH: 160, kind: 'tube', pay: [25, 20], phrase: 'ALL THE LIGHTS ARE ON NOW', tag: (q) => q.ch,
  },
  cards: {
    medium: 'neon', where: 'wall', hoods: ['MN0502', 'MN0402'], kind: 'card', pay: [30, 25], tag: (q) => 'no. ' + q.n,
    titles: [
      'THE LAST FERRY HOME · a musical', 'PIGEON SUITE IN C · a ballet', 'TWELVE STOOPS · a comedy', 'THE NIGHT DOORMAN · a thriller',
      'A TOKEN FOR THE EXPRESS · a revue', 'WATER TOWER WALTZ · a musical', 'ROOFTOP CANTATA · a concert', "THE SIGN PAINTER'S DAUGHTER · a drama",
      'STEAM FROM THE STREET · a mystery', 'SEVEN FLIGHTS UP · a farce', 'CURTAIN AT EIGHT · a backstage story', 'THE UPTOWN LOCAL · a musical',
    ],
  },
};
// the sign's letters, one piece each, with the word each belongs to
PAGES.letters.titles = [];
for (const word of PAGES.letters.phrase.split(' ')) for (const ch of word) PAGES.letters.titles.push(ch + ' · from ' + word);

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
  const inHood = (h, x, z) => h.rings.some((r) => pointInPoly(x, z, r, r.length / 2));
  for (const set of liveSets()) {
    const hoods = (set.hoods || MEDIA[set.mi].hoods).map((id) => ow.hoods.find((h) => h.id === id)).filter(Boolean).sort((a, b) => b.area - a.area);
    if (!hoods.length) continue;
    const mine = [], apart = set.spacing || 70, minH = set.minH ?? 7, maxH = set.maxH ?? 45;
    // only where the set's own medium is the one printed: a piece in a border band would be drawn in the neighbour's
    const media = ow.world && ow.world.media, own = (x, z) => !media || media.mediumAt(x, z) === set.mi;
    const free = (x, z) => !mine.some((q) => Math.hypot(q.x - x, q.z - z) < apart) && !out.some((q) => Math.hypot(q.x - x, q.z - z) < 30);
    if (set.where === 'broadway') {
      // along one street's pavements, both sides, south to north: every few metres a candidate, taken in order
      const cand = [];
      for (const sg of streets.segs.filter((q) => q.name === 'Broadway' && q.type === 1).sort((a, b) => a.id - b.id)) {
        const P = sg.pts, off = sg.w / 2 + 2.4;
        for (let i = 0; i + 3 < P.length; i += 2) {
          const ex = P[i + 2] - P[i], ez = P[i + 3] - P[i + 1], L = Math.hypot(ex, ez) || 1, nx = -ez / L, nz = ex / L;
          for (let t = 0; t < L; t += 8) for (const side of [1, -1]) {
            const x = P[i] + (ex * t) / L + nx * off * side, z = P[i + 1] + (ez * t) / L + nz * off * side, h = hoods.find((q) => inHood(q, x, z));
            if (h && city.heightAt(x, z) === 0 && ok(x, z) && own(x, z)) cand.push({ x, y: 1.7, z, hood: h });
          }
        }
      }
      cand.sort((a, b) => b.z - a.z || a.x - b.x);
      for (const c of cand) { if (mine.length >= set.n) break; if (free(c.x, c.z)) mine.push({ id: set.id[0] + Math.round(c.x / 2) + '_' + Math.round(c.z / 2), set: set.id, x: c.x, y: c.y, z: c.z, hood: c.hood }); }
    }
    for (let k = 0, miss = 0; set.where !== 'broadway' && mine.length < set.n && miss < hoods.length * 6; k++) {
      const h = hoods[k % hoods.length], rnd = mulberry32(hashStr(set.id + h.id + k));
      let spot = null;
      for (let i = 0; i < 160 && !spot; i++) {
        const x = h.minx + rnd() * (h.maxx - h.minx), z = h.minz + rnd() * (h.maxz - h.minz);
        if (!inHood(h, x, z) || !ok(x, z) || !own(x, z)) continue;
        if (set.where === 'roof') {
          const hgt = city.heightAt(x, z);
          if (hgt < minH || hgt > maxH || !flat(x, z, hgt)) continue;
          spot = { x, y: hgt + 1.4, z };
        } else {
          // on the pavement, against a building's front: a paste-up at head height
          const s = streets.nearest(x, z, 60);
          if (!s || s.seg.type !== 1) continue;
          const L = Math.hypot(s.dx, s.dz) || 1, nx = -s.dz / L, nz = s.dx / L, off = s.seg.w / 2 + 2.4;
          for (const side of [1, -1]) {
            const px = s.x + nx * off * side, pz = s.z + nz * off * side;
            if (city.heightAt(px, pz) === 0 && city.heightAt(px + nx * 5 * side, pz + nz * 5 * side) > 6 && ok(px, pz) && own(px, pz)) { spot = { x: px, y: 2.3, z: pz }; break; }
          }
        }
        if (spot && !free(spot.x, spot.z)) spot = null;
      }
      if (!spot) { miss++; continue; }
      mine.push({ id: set.id[0] + Math.round(spot.x / 2) + '_' + Math.round(spot.z / 2), set: set.id, ...spot, hood: h });
    }
    // numbered in a fixed order (west to east, then north to south) so page 1 is always the same page
    mine.sort((a, b) => a.x - b.x || a.z - b.z).forEach((q, i) => {
      q.n = i + 1; q.title = set.titles[i]; q.kind = set.kind;
      if (set.kind === 'tube') { q.ch = set.titles[i][0]; q.kind = 'tube:' + q.ch; }
      if (set.kind === 'bond') q.serial = String(1000 + (hashStr(q.id) % 9000));
    });
    out.push(...mine);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ the pieces
/** A piece of the set as it is drawn: one texture per kind (the Album draws each piece's own title). */
function pieceTexture(kind) {
  const land = kind === 'bond', square = kind.startsWith('tube:');
  const c = document.createElement('canvas'); c.width = land ? 352 : 256; c.height = land ? 240 : square ? 256 : 352;
  const g = c.getContext('2d'), rnd = mulberry32(hashStr(kind)), W = c.width, H = c.height;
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
  } else if (kind === 'bond') {
    // a share certificate: cream bond, a guilloche border, a rosette, a vermilion seal and a serial
    g.fillStyle = '#F2EAD3'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(31,77,58,0.14)'; g.lineWidth = 1; for (let y = 0; y < H; y += 3) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.strokeStyle = '#1F4D3A'; g.lineWidth = 2;
    for (const inset of [10, 22]) g.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
    g.save(); g.beginPath(); g.rect(10, 10, W - 20, 12); g.rect(10, H - 22, W - 20, 12); g.rect(10, 10, 12, H - 20); g.rect(W - 22, 10, 12, H - 20); g.clip();
    g.strokeStyle = '#1F4D3A'; g.lineWidth = 0.9;
    for (let k = 0; k < 3; k++) { g.beginPath(); for (let t = 0; t <= 1; t += 0.002) { const x = t * W; g.lineTo(x, 16 + Math.sin(t * 90 + k * 2.1) * 4); } g.stroke(); g.beginPath(); for (let t = 0; t <= 1; t += 0.002) { const x = t * W; g.lineTo(x, H - 16 + Math.sin(t * 90 + k * 2.1) * 4); } g.stroke();
      g.beginPath(); for (let t = 0; t <= 1; t += 0.003) { const y = t * H; g.lineTo(16 + Math.sin(t * 60 + k * 2.1) * 4, y); } g.stroke(); g.beginPath(); for (let t = 0; t <= 1; t += 0.003) { const y = t * H; g.lineTo(W - 16 + Math.sin(t * 60 + k * 2.1) * 4, y); } g.stroke(); }
    g.restore();
    rosette(g, 72, H / 2 + 6, 44, '#1F4D3A', 3, 1); rosette(g, 72, H / 2 + 6, 24, '#C9A44C', 2, 1);
    g.textAlign = 'center'; g.fillStyle = '#1F4D3A'; g.font = 'bold 34px Banknote, Cinzel, serif'; g.fillText('BOND', 220, 82);
    g.font = '15px Banknote, Cinzel, serif'; g.fillText('ONE SHARE', 220, 106); g.fillText('OF THE COMPANY', 220, 124);
    g.fillStyle = '#B5372C'; g.beginPath(); for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.283, r = i % 2 ? 26 : 31; g.lineTo(272 + Math.cos(a) * r, 176 + Math.sin(a) * r); } g.closePath(); g.fill();
    g.strokeStyle = '#F2EAD3'; g.lineWidth = 1.5; g.beginPath(); g.arc(272, 176, 18, 0, 6.283); g.stroke();
    g.fillStyle = '#B5372C'; g.font = 'bold 14px Banknote, Cinzel, serif'; g.textAlign = 'left'; g.fillText('No. ' + (1000 + (hashStr(kind) % 9000)), 150, 214);
  } else if (kind === 'rubbing') {
    // graphite rubbed over a granite strip: the cut letters stay paper-white
    g.fillStyle = '#F3F1EC'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(58,60,66,0.9)'; g.fillRect(24, 40, W - 48, H - 96);
    for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '20,20,24' : '235,235,230'},${0.1 + rnd() * 0.25})`; g.fillRect(24 + rnd() * (W - 48), 40 + rnd() * (H - 96), 1 + rnd() * 3, 1); }
    g.fillStyle = 'rgba(243,241,236,0.92)'; g.textAlign = 'center'; g.font = 'bold 30px Banknote, Cinzel, serif';
    g.fillText('A PARADE', W / 2, 110); g.font = 'bold 24px Banknote, Cinzel, serif'; g.fillText('FOR THE', W / 2, 150);
    g.font = '20px Banknote, Cinzel, serif'; g.fillText('· · · · ·', W / 2, 186); g.fillRect(56, 214, W - 112, 3); g.fillText('BROADWAY', W / 2, 256);
    g.strokeStyle = 'rgba(58,60,66,0.5)'; g.lineWidth = 6; g.lineCap = 'round'; for (let i = 0; i < 9; i++) { const y = 46 + rnd() * (H - 110); g.beginPath(); g.moveTo(30, y); g.lineTo(W - 30, y + (rnd() - 0.5) * 18); g.stroke(); }    // the crayon's strokes
    g.fillStyle = '#B5372C'; g.fillRect(W - 70, H - 42, 46, 16);                                                     // a scrap of tape
  } else if (square) {
    // one tube letter from the sign, on its navy raceway
    const ch = kind.slice(5), col = ['#FF2E4C', '#3CF2FF', '#FFB547'][hashStr(ch) % 3];
    g.fillStyle = '#0B1033'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#2a3262'; g.lineWidth = 6; g.strokeRect(8, 8, W - 16, H - 16);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '200px Deco, "Poiret One", sans-serif'; g.lineJoin = 'round';
    g.save(); g.shadowColor = col; g.shadowBlur = 30; g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 9; g.strokeText(ch, W / 2, H / 2 + 8); g.fillText(ch, W / 2, H / 2 + 8); g.strokeText(ch, W / 2, H / 2 + 8); g.restore();
    g.fillStyle = '#ffffff'; g.fillText(ch, W / 2, H / 2 + 8);
  } else if (kind === 'card') {
    // a theatre window card: heavy card, a Deco spotlight, wood-type capitals, the dates along the foot
    g.fillStyle = '#E7DCC6'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#0B1033'; g.fillRect(14, 14, W - 28, 200);
    g.fillStyle = 'rgba(255,181,71,0.85)'; g.beginPath(); g.moveTo(W / 2 - 14, 14); g.lineTo(W / 2 + 14, 14); g.lineTo(W / 2 + 90, 214); g.lineTo(W / 2 - 90, 214); g.closePath(); g.fill();
    g.fillStyle = '#0B1033'; g.beginPath(); g.arc(W / 2, 182, 22, 0, 6.283); g.fill(); g.fillRect(W / 2 - 16, 182, 32, 32);          // a performer in the light
    g.fillStyle = '#FF2E4C'; g.fillRect(14, 222, W - 28, 64);
    g.fillStyle = '#E7DCC6'; g.font = 'bold 46px Letter, Impact, sans-serif'; g.textAlign = 'center'; g.fillText('TONIGHT', W / 2, 270);
    g.fillStyle = '#0B1033'; g.font = '22px Deco, "Poiret One", sans-serif'; g.fillText('EIGHT O\'CLOCK', W / 2, 314); g.fillText('ALL SEATS', W / 2, 338);
    g.strokeStyle = '#D4AF37'; g.lineWidth = 4; g.strokeRect(6, 6, W - 12, H - 12);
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
  // drawn before the lettering faces load, a sheet would keep a fallback face: draw it again once they are in
  const faces = document.fonts ? Promise.all(['40px Marker', '40px Letter', '40px Banknote', '40px Deco'].map((f) => document.fonts.load(f))) : null;
  const make = (kind, w, h, d, glow = 0.35) => {
    let tex = pieceTexture(kind);
    faces?.then(() => { const t = pieceTexture(kind); mat.map = t; mat.emissiveMap = t; mat.needsUpdate = true; tex.dispose(); tex = t; }, () => {});
    const mat = toonMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow });
    entities.pickupKinds[kind] = [new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), mat, 1.5];
  };
  make('zine', 0.8, 1.1, 0.08);
  make('flyer', 0.9, 1.25, 0.03);
  make('bond', 1.25, 0.85, 0.04);
  make('rubbing', 0.9, 1.25, 0.02);
  make('card', 0.9, 1.4, 0.04);
  for (const ch of new Set(PAGES.letters.phrase.replace(/ /g, ''))) make('tube:' + ch, 1.1, 1.1, 0.14, 0.9);
}
