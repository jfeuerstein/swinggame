// The portfolio: each district's own things to find, made the way such a thing is made (src/world/media.js lists
// the sets).  A set lives here once it has its pieces written and a way to draw them:
//   Downtown   zine pages      24 pages of LOW TONER, a photocopied neighbourhood zine, left on the low roofs
//              gig flyers      12 flyers for made-up bands, pasted up at street level along the pavements
//   FiDi       bonds           20 certificates of invented companies, on the ledges and setbacks
//              rubbings        12 graphite rubbings of parade markers, on the pavements of lower Broadway
//   Chelsea    artist's proofs 20 numbered screen prints of the district's landmarks, each in its own colourway, on
//                              the gallery roofs and loading docks
//              invitations     10 cards for invented gallery openings, at the gallery doors
//   Midtown    neon letters    20 tube letters on the setbacks; together they spell a sign over Times Square
//              window cards    12 cards for invented shows, in the theatre blocks' windows
//   Uptown     pressed leaves  20 leaves of the park's trees, in the canopy, for a herbarium
//              bird cards      15 field sketches of the birds of the park, on the ledges and water towers round it
//   Harlem     linocut blocks  20 carved blocks of the district's streets and landmarks, on the roofs
//              record labels   12 78s of invented records in their sleeves, on the stoops and fire escapes
//              bird plates     15 plates of a field folio of the Heights' birds, on the roofs up there
// Everything is placed deterministically from the map (the same for every player) and kept out of quiet ground.
// A district's main set (the first it lists) assembles into an object, readable in the Album once whole, and
// lets the district's view behind the menus be seen at any hour.
import * as THREE from 'three';
import { MEDIA } from '../world/media.js';
import { mulberry32, hashStr, pointInPoly } from '../core/util.js';
import { toonMaterial } from '../core/toon.js';

/** Sets that are in the game, by id: where they go, how a piece is drawn, and what each one is. */
export const PAGES = {
  zine: {
    medium: 'photocopy',
    where: 'roof',
    kind: 'zine',
    pay: [25, 20],
    titles: [
      'Cover: LOW TONER, issue one',
      "Editor's note: printed after hours, folded by hand",
      'How to fold eight pages from one sheet',
      'A map of good stoops',
      'Fire-escape gardens: tomatoes, basil, one stubborn fig',
      'Overheard on the platform',
      'Letters: "please stop swinging past my window at 6am"',
      'Pigeon census, Tompkins Square',
      "Crate-digging, a beginner's guide",
      "The copy shop's opening hours, annotated",
      'How to read a paste-up wall, oldest layer first',
      'Wheat paste: flour, water, patience',
      'Water towers, ranked',
      'Comic strip: "The Courier"',
      'Classifieds: band seeks drummer, must own van',
      'Poetry corner: ode to a fourth-floor walk-up',
      'Street trees, a field guide',
      'Interview with a sign painter',
      'Night bus manners',
      'Free things to do this week',
      'Hand-drawn crossword',
      'Centrefold: the skyline in cut-outs',
      'Back issues, and where to find them',
      'Back cover: copy this and pass it on',
    ],
  },
  flyers: {
    medium: 'photocopy',
    where: 'wall',
    kind: 'flyer',
    pay: [30, 25],
    titles: [
      'LOW TONER · basement show, all ages',
      'PAPER JAM with THE COLLATORS',
      'SIDE B · record release',
      'FEEDBACK LOOP · free before nine',
      'THE STAPLE GUNS · Sunday matinee',
      'NIGHT SHIFT CHOIR · on the roof',
      'THE FIRE ESCAPES · acoustic set',
      'HALF-TONE HEROES · garden benefit',
      'DUPLEX · two bands, one floor',
      'THE WALK-UPS · fourth floor, bring earplugs',
      'MISFEED · noise night',
      'CLOSING TIME · last show at the copy shop',
    ],
  },
  // FiDi.  Every company, serial and parade is invented; no real certificate design is copied.
  bonds: {
    medium: 'engraved',
    where: 'roof',
    minH: 12,
    maxH: 140,
    spacing: 50,
    kind: 'bond',
    pay: [30, 25],
    tag: (q) => 'No. ' + q.serial,
    titles: [
      "The Harbour Pilots' Benevolent Bond",
      'The Pearl Street Oyster Company, one share',
      "The Bowling Green Lamplighters' Fund",
      'The Water Street Sail-Loft Company',
      "The Downtown Pigeon Fanciers' Society, life membership",
      "The Ferry Commuters' Rainy-Day Bond",
      "The Stone Street Bakers' Cooperative",
      'The Hot-Dog Cart Mutual Assurance Company',
      "The Night-Shift Elevator Operators' Union",
      'The Beaver Street Typewriter Repair Company',
      'The Old Slip Rope & Rigging Company',
      "The Maiden Lane Clockmakers' Guild",
      'The Battery Bench Preservation Bond',
      'The Exchange Place Shoeshine Company',
      "The Broad Street Window-Washers' Fund",
      'The Whitehall Tugboat Company, ordinary share',
      "The Front Street Sardine Packers' Concern",
      'The Hanover Square Map & Chart Company',
      'The Liberty Street Courier Company',
      "The Skyhook Couriers, founder's share",
    ],
  },
  rubbings: {
    medium: 'engraved',
    where: 'broadway',
    hoods: ['MN0101'],
    spacing: 55,
    kind: 'rubbing',
    pay: [30, 25],
    tag: (q) => 'no. ' + q.n,
    titles: [
      'For the harbour pilots, who brought the fog fleet home',
      'For the night-shift nurses',
      'For the bridge painters, who finished',
      'For the stickball champions of Pearl Street',
      "For the city's oldest crossing guard",
      'For the ferry that never missed a crossing',
      "For the motormen, on the line's hundredth birthday",
      'For the plough drivers after the big snow',
      "For the library's millionth book",
      'For the pigeons, by popular demand',
      'For the hot-dog vendors of the Battery',
      'For the couriers, who kept the city moving',
    ],
  },
  // Midtown.  The letters spell a sign of our own; the shows are invented, with no real titles or logos.
  letters: {
    medium: 'neon',
    where: 'roof',
    minH: 20,
    maxH: 160,
    kind: 'tube',
    pay: [25, 20],
    phrase: 'ALL THE LIGHTS ARE ON NOW',
    tag: (q) => q.ch,
  },
  cards: {
    medium: 'neon',
    where: 'wall',
    hoods: ['MN0502', 'MN0402'],
    kind: 'card',
    pay: [30, 25],
    tag: (q) => 'no. ' + q.n,
    titles: [
      'THE LAST FERRY HOME · a musical',
      'PIGEON SUITE IN C · a ballet',
      'TWELVE STOOPS · a comedy',
      'THE NIGHT DOORMAN · a thriller',
      'A TOKEN FOR THE EXPRESS · a revue',
      'WATER TOWER WALTZ · a musical',
      'ROOFTOP CANTATA · a concert',
      "THE SIGN PAINTER'S DAUGHTER · a drama",
      'STEAM FROM THE STREET · a mystery',
      'SEVEN FLIGHTS UP · a farce',
      'CURTAIN AT EIGHT · a backstage story',
      'THE UPTOWN LOCAL · a musical',
    ],
  },
  // Chelsea.  Landmarks as prints of our own, in process colours; the openings are invented.  No Warhol images.
  proofs: {
    medium: 'silkscreen',
    where: 'roof',
    minH: 6,
    maxH: 70,
    spacing: 45,
    kind: 'proof',
    pay: [30, 25],
    tag: (q) => 'A/P ' + q.n + '/20',
    titles: [
      'The Flatiron · magenta on cyan',
      'A Chelsea water tower · cyan on yellow',
      'The Metropolitan Life tower · silver on magenta',
      'The Hotel Chelsea sign · yellow on black',
      'Gramercy Park gate · black on yellow',
      'The High Line at dusk · magenta on silver',
      'Union Square greenmarket · four colours',
      'The sidewalk clock at Madison Square · cyan on silver',
      'A Tenth Avenue loading dock · yellow on magenta',
      'The Empire State from Twenty-third Street · cyan on magenta',
      'Pigeons of Union Square · black on cyan',
      'A cab on Fifth · yellow on yellow',
      'Stuyvesant Town oval · magenta on yellow',
      'The Seminary garden · cyan on black',
      'A fire escape on Twenty-second · silver on cyan',
      'The L train at Union Square · four colours',
      "An art handler's crate · yellow on silver",
      'Rooftop gardens of Gramercy · magenta on cyan',
      'Chelsea Market arcade · black on magenta',
      'The squeegee, a self-portrait · four colours',
    ],
  },
  invites: {
    medium: 'silkscreen',
    where: 'wall',
    hoods: ['MN0401', 'MN0501'],
    kind: 'invite',
    pay: [30, 25],
    tag: (q) => 'no. ' + q.n,
    titles: [
      'WET INK · new screen prints',
      'FOUR COLOURS, ONE CITY · a group show',
      'OFF REGISTER · prints that missed, on purpose',
      'PIGEON PORTRAITS · forty sitters, all of them pigeons',
      'THE HALFTONE HOUR · dots, large and small',
      'WATER TOWERS OF THE WEST SIDE · drawings',
      "SECOND PULL · the printers' own show",
      'NIGHT SHIFT · paintings of the late trains',
      'FIRE ESCAPES · a survey',
      'OPEN STUDIO · everyone welcome',
    ],
  },
  // Uptown.  Real trees and birds of the park, drawn as our own field sketches.
  leaves: {
    medium: 'picture',
    where: 'park',
    hoods: ['MN6491'],
    spacing: 45,
    kind: 'leaf',
    pay: [25, 20],
    tag: (q) => 'no. ' + q.n,
    titles: [
      'American elm · Ulmus americana',
      'Pin oak · Quercus palustris',
      'Red maple · Acer rubrum',
      'London plane · Platanus × acerifolia',
      'Black cherry · Prunus serotina',
      'Sugar maple · Acer saccharum',
      'Ginkgo · Ginkgo biloba',
      'Tulip tree · Liriodendron tulipifera',
      'Sweetgum · Liquidambar styraciflua',
      'Black locust · Robinia pseudoacacia',
      'Northern red oak · Quercus rubra',
      'White oak · Quercus alba',
      'American linden · Tilia americana',
      'Horse chestnut · Aesculus hippocastanum',
      'Sassafras · Sassafras albidum',
      'Black tupelo · Nyssa sylvatica',
      'Kentucky coffeetree · Gymnocladus dioicus',
      'Yellowwood · Cladrastis kentukea',
      'Hackberry · Celtis occidentalis',
      'Swamp white oak · Quercus bicolor',
    ],
    // the shape each leaf is pressed in: 0 a plain blade, 1 lobed like an oak, 2 palmate like a maple, 3 a ginkgo's fan
    shapes: [0, 1, 2, 2, 0, 2, 3, 2, 2, 0, 1, 1, 0, 2, 2, 0, 0, 0, 0, 1],
  },
  birds: {
    medium: 'picture',
    where: 'roof',
    hoods: ['MN0701', 'MN0702', 'MN0703', 'MN0801', 'MN0802', 'MN0803'],
    minH: 15,
    maxH: 120,
    spacing: 60,
    kind: 'bird',
    pay: [30, 25],
    tag: (q) => 'no. ' + q.n,
    titles: [
      'Red-tailed hawk',
      'Northern cardinal',
      'Blue jay',
      'American robin',
      'Black-capped chickadee',
      'Red-winged blackbird',
      'Mallard',
      'Great egret',
      'Downy woodpecker',
      'Northern flicker',
      'Baltimore oriole',
      'Mourning dove',
      'Gray catbird',
      'White-throated sparrow',
      'American goldfinch',
    ],
    // body, breast or head, and a mark, in washes
    inks: [
      ['#8a5a3a', '#efe2c8', '#b5482c'],
      ['#c8322b', '#c8322b', '#1a1a1a'],
      ['#4a7fc1', '#f4f2ee', '#1a1a1a'],
      ['#6e655c', '#d8662c', '#1a1a1a'],
      ['#8a8f95', '#f2ede2', '#1a1a1a'],
      ['#1d1d1f', '#1d1d1f', '#d33a2c'],
      ['#7a5a40', '#2f6b45', '#f0f0f0'],
      ['#f4f2ee', '#f4f2ee', '#e0b62c'],
      ['#2a2a2a', '#f4f2ee', '#c8322b'],
      ['#9a7a5a', '#efe2c8', '#e0b62c'],
      ['#1d1d1f', '#e8822c', '#f4f2ee'],
      ['#b8a48c', '#d9c8b0', '#5b4636'],
      ['#7c8088', '#7c8088', '#1a1a1a'],
      ['#8a6a4a', '#f4f2ee', '#e0c02c'],
      ['#f2d02c', '#f2d02c', '#1a1a1a'],
    ],
  },
  // Harlem & The Heights: carved blocks on the roofs, record labels on the stoops and fire escapes, a folio of the
  // Heights' birds.  Places and birds are real; the records, their labels and their bands are invented.
  blocks: {
    medium: 'relief',
    where: 'roof',
    hoods: ['MN0901', 'MN0902', 'MN0903', 'MN1001', 'MN1002', 'MN1101', 'MN1102'],
    minH: 8,
    maxH: 90,
    spacing: 50,
    kind: 'block',
    pay: [30, 25],
    tag: (q) => 'block ' + q.n,
    titles: [
      'Lenox Avenue at dusk',
      "A stoop on Strivers' Row",
      "The Apollo's marquee",
      "Morningside Park's stairs",
      "Shepard Hall's towers",
      'Hamilton Grange',
      'Edgecombe Avenue from the bluff',
      'The Broadway viaduct at 125th Street',
      'The fire watchtower in Marcus Garvey Park',
      'La Marqueta under the Park Avenue tracks',
      'Riverside Church at night',
      "Jackie Robinson Park's pool",
      'A water tower over Convent Avenue',
      'The High Bridge',
      'The Little Red Lighthouse',
      "The Cloisters' tower",
      "Inwood Hill's salt marsh",
      'The George Washington Bridge at night',
      'The heather garden at Fort Tryon',
      "Grant's Tomb in the snow",
    ],
  },
  labels: {
    medium: 'relief',
    where: 'wall',
    hoods: ['MN0903', 'MN1001', 'MN1002', 'MN1102'],
    kind: 'label',
    pay: [30, 25],
    tag: (q) => '78 · no. ' + q.n,
    titles: [
      'Stoop Light Stomp · The Convent Avenue Five',
      'Viaduct Blues · The 125th Street Serenaders',
      'Brass on the Bluff · The Edgecombe Orchestra',
      'Rooftop Rent Party · The Lenox Lantern Trio',
      'Guaguancó on 116th · Orquesta Ciento Dieciséis',
      'Sunrise on the Hill · The Hamilton Terrace Choir',
      'Lindy on the Plaza · The St. Nick Swingtet',
      "Fire Escape Lullaby · The Strivers' Row Strings",
      'Bomba for the Block · Conjunto Park Avenue',
      'Merengue on Dyckman · Orquesta Fort Tryon',
      'High Bridge Hymn · The Highbridge Gospel Singers',
      'Midnight at the Meer · The Morningside Seven',
    ],
    // each record's label: its colour and the (invented) label's name
    makers: [
      ['#D1342F', 'LENOX LANTERN'],
      ['#4FA3A5', 'CONVENT 78'],
      ['#E0B04A', 'HAMILTON TERRACE'],
      ['#3B2A5A', 'EDGECOMBE BLUFF'],
    ],
  },
  birdplates: {
    medium: 'relief',
    where: 'roof',
    hoods: ['MN1201', 'MN1202', 'MN1203'],
    minH: 8,
    maxH: 80,
    spacing: 55,
    kind: 'folio',
    pay: [30, 25],
    tag: (q) => 'Pl. ' + roman(q.n),
    titles: [
      'Wood thrush · Hylocichla mustelina',
      'Baltimore oriole · Icterus galbula',
      'Scarlet tanager · Piranga olivacea',
      'Canada warbler · Cardellina canadensis',
      'Cerulean warbler · Setophaga cerulea',
      'Bobolink · Dolichonyx oryzivorus',
      'Chimney swift · Chaetura pelagica',
      'American black duck · Anas rubripes',
      'Great blue heron · Ardea herodias',
      'Belted kingfisher · Megaceryle alcyon',
      'Rose-breasted grosbeak · Pheucticus ludovicianus',
      'Black-and-white warbler · Mniotilta varia',
      'Eastern towhee · Pipilo erythrophthalmus',
      'Brown creeper · Certhia americana',
      'Peregrine falcon · Falco peregrinus',
    ],
    // the block's ink, then the colour blocks for the breast and a mark, as the plate is pulled
    inks: [
      ['#5a3a22', '#f3eadb', '#9a6a3c'],
      ['#1a1a1a', '#e8782a', '#f0f0f0'],
      ['#c8202a', '#c8202a', '#1a1a1a'],
      ['#4e5560', '#f2d034', '#1a1a1a'],
      ['#2f5f8f', '#f4f4f0', '#5d9bd1'],
      ['#1a1a1a', '#1a1a1a', '#f1e3a8'],
      ['#3a362f', '#6b665c', '#8a8578'],
      ['#3b2e24', '#5a4535', '#5b3f8c'],
      ['#4e5f73', '#c9d0d6', '#1a1a1a'],
      ['#2f5276', '#f4f4f0', '#b5482a'],
      ['#1a1a1a', '#f4f4f0', '#d83a5a'],
      ['#1a1a1a', '#f4f4f0', '#1a1a1a'],
      ['#1a1a1a', '#f4f4f0', '#b5552a'],
      ['#5a4028', '#efe8dc', '#3a2a1c'],
      ['#3a4652', '#ece4d6', '#1a1a1a'],
    ],
  },
};
/** Plate numbers in a natural-history folio. */
function roman(n) {
  let out = '';
  for (const [v, r] of [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ])
    while (n >= v) {
      out += r;
      n -= v;
    }
  return out;
}
// the sign's letters, one piece each, with the word each belongs to
PAGES.letters.titles = [];
for (const word of PAGES.letters.phrase.split(' ')) for (const ch of word) PAGES.letters.titles.push(ch + ' · from ' + word);

/** The object each district's main set assembles into, by medium. */
export const OBJECTS = {
  engraved: 'The folio',
  photocopy: 'The zine',
  silkscreen: 'The portfolio box',
  neon: 'The sign',
  picture: 'The picture book',
  relief: 'The print portfolio',
};
/** The id of a district's main set: the first set it lists in src/world/media.js. */
export const mainSet = (m) => (m.sets && m.sets[0] ? m.sets[0].id : null);

/** Every set the game knows about, with its medium and how many pieces it should have. */
export function liveSets() {
  const out = [];
  MEDIA.forEach((m, mi) => {
    for (const s of m.sets || []) {
      const p = PAGES[s.id];
      if (p && p.medium === m.id) out.push({ ...s, ...p, mi, district: m.district });
    }
  });
  return out;
}

/**
 * Places every live set's pieces in its district's neighbourhoods.  `ow` is the OpenWorld (hoods, city, streets);
 * `ok(x, z)` says whether a point may hold something (mainland, not quiet ground).
 */
export function placePages(ow, ok) {
  const city = ow.city,
    streets = ow.streets,
    out = [];
  const flat = (x, z, h) =>
    city.heightAt(x + 2, z + 2) === h && city.heightAt(x - 2, z - 2) === h && city.heightAt(x + 2, z - 2) === h && city.heightAt(x - 2, z + 2) === h;
  const inHood = (h, x, z) => h.rings.some((r) => pointInPoly(x, z, r, r.length / 2));
  for (const set of liveSets()) {
    const hoods = (set.hoods || MEDIA[set.mi].hoods)
      .map((id) => ow.hoods.find((h) => h.id === id))
      .filter(Boolean)
      .sort((a, b) => b.area - a.area);
    if (!hoods.length) continue;
    const mine = [],
      apart = set.spacing || 70,
      minH = set.minH ?? 7,
      maxH = set.maxH ?? 45;
    // only where the set's own medium is the one printed: a piece in a border band would be drawn in the neighbour's
    const media = ow.world && ow.world.media,
      own = (x, z) => !media || media.mediumAt(x, z) === set.mi;
    const free = (x, z) => !mine.some((q) => Math.hypot(q.x - x, q.z - z) < apart) && !out.some((q) => Math.hypot(q.x - x, q.z - z) < 30);
    if (set.where === 'broadway') {
      // along one street's pavements, both sides, south to north: every few metres a candidate, taken in order
      const cand = [];
      for (const sg of streets.segs.filter((q) => q.name === 'Broadway' && q.type === 1).sort((a, b) => a.id - b.id)) {
        const P = sg.pts,
          off = sg.w / 2 + 2.4;
        for (let i = 0; i + 3 < P.length; i += 2) {
          const ex = P[i + 2] - P[i],
            ez = P[i + 3] - P[i + 1],
            L = Math.hypot(ex, ez) || 1,
            nx = -ez / L,
            nz = ex / L;
          for (let t = 0; t < L; t += 8)
            for (const side of [1, -1]) {
              const x = P[i] + (ex * t) / L + nx * off * side,
                z = P[i + 1] + (ez * t) / L + nz * off * side,
                h = hoods.find((q) => inHood(q, x, z));
              if (h && city.heightAt(x, z) === 0 && ok(x, z) && own(x, z)) cand.push({ x, y: 1.7, z, hood: h });
            }
        }
      }
      cand.sort((a, b) => b.z - a.z || a.x - b.x);
      for (const c of cand) {
        if (mine.length >= set.n) break;
        if (free(c.x, c.z)) mine.push({ id: set.id[0] + Math.round(c.x / 2) + '_' + Math.round(c.z / 2), set: set.id, x: c.x, y: c.y, z: c.z, hood: c.hood });
      }
    }
    for (let k = 0, miss = 0; set.where !== 'broadway' && mine.length < set.n && miss < hoods.length * 6; k++) {
      const h = hoods[k % hoods.length],
        rnd = mulberry32(hashStr(set.id + h.id + k));
      let spot = null;
      for (let i = 0; i < 160 && !spot; i++) {
        const x = h.minx + rnd() * (h.maxx - h.minx),
          z = h.minz + rnd() * (h.maxz - h.minz);
        if (!inHood(h, x, z) || !ok(x, z) || !own(x, z)) continue;
        if (set.where === 'park') {
          // in the canopy over open parkland, among the trees
          if (city.heightAt(x, z) !== 0 || (ow.world.ground && !ow.world.ground.parkAt(x, z))) continue;
          spot = { x, y: 4.6 + rnd() * 2.2, z };
        } else if (set.where === 'roof') {
          const hgt = city.heightAt(x, z);
          if (hgt < minH || hgt > maxH || !flat(x, z, hgt)) continue;
          spot = { x, y: hgt + 1.4, z };
        } else {
          // on the pavement, against a building's front: a paste-up at head height
          const s = streets.nearest(x, z, 60);
          if (!s || s.seg.type !== 1) continue;
          const L = Math.hypot(s.dx, s.dz) || 1,
            nx = -s.dz / L,
            nz = s.dx / L,
            off = s.seg.w / 2 + 2.4;
          for (const side of [1, -1]) {
            const px = s.x + nx * off * side,
              pz = s.z + nz * off * side;
            if (city.heightAt(px, pz) === 0 && city.heightAt(px + nx * 5 * side, pz + nz * 5 * side) > 6 && ok(px, pz) && own(px, pz)) {
              spot = { x: px, y: 2.3, z: pz };
              break;
            }
          }
        }
        if (spot && !free(spot.x, spot.z)) spot = null;
      }
      if (!spot) {
        miss++;
        continue;
      }
      mine.push({ id: set.id[0] + Math.round(spot.x / 2) + '_' + Math.round(spot.z / 2), set: set.id, ...spot, hood: h });
    }
    // numbered in a fixed order (west to east, then north to south) so page 1 is always the same page
    mine
      .sort((a, b) => a.x - b.x || a.z - b.z)
      .forEach((q, i) => {
        q.n = i + 1;
        q.title = set.titles[i];
        q.kind = set.kind;
        if (set.kind === 'tube') {
          q.ch = set.titles[i][0];
          q.kind = 'tube:' + q.ch;
        }
        if (set.kind === 'bond') q.serial = String(1000 + (hashStr(q.id) % 9000));
        if (set.kind === 'proof') q.kind = 'proof:' + (i % 4); // four colourways
        if (set.kind === 'leaf') q.kind = 'leaf:' + set.shapes[i];
        if (set.kind === 'bird') q.kind = 'bird:' + i;
        if (set.kind === 'block') q.kind = 'block:' + (i % 4); // four carvings
        if (set.kind === 'label' || set.kind === 'folio') q.kind = set.kind + ':' + i;
      });
    out.push(...mine);
  }
  return out;
}

/** A guilloche rosette: a few spirograph loops laid over each other, as on a note's corners. */
function rosette(g, cx, cy, R, colour, loops = 3, lw = 1.2) {
  g.save();
  g.strokeStyle = colour;
  g.lineWidth = lw;
  g.lineJoin = 'round';
  for (let k = 0; k < loops; k++) {
    const r = R * (0.23 + k * 0.035),
      d = R * (0.62 - k * 0.06),
      q = R - r;
    g.beginPath();
    for (let i = 0; i <= 720; i++) {
      const t = (i / 720) * 6.283 * 7 + k * 0.21;
      g.lineTo(cx + q * Math.cos(t) + d * Math.cos((q / r) * t), cy + q * Math.sin(t) - d * Math.sin((q / r) * t));
    }
    g.stroke();
  }
  g.restore();
}

// ------------------------------------------------------------------------------------------------ the pieces
/** A piece of the set as it is drawn: one texture per kind (the Album draws each piece's own title). */
function pieceTexture(kind) {
  if (kind.startsWith('proof:') || kind === 'invite' || kind.startsWith('leaf:') || kind.startsWith('bird:')) return fillTexture(kind);
  if (kind.startsWith('block:') || kind.startsWith('label:') || kind.startsWith('folio:')) return reliefTexture(kind);
  const land = kind === 'bond',
    square = kind.startsWith('tube:');
  const c = document.createElement('canvas');
  c.width = land ? 352 : 256;
  c.height = land ? 240 : square ? 256 : 352;
  const g = c.getContext('2d'),
    rnd = mulberry32(hashStr(kind)),
    W = c.width,
    H = c.height;
  const speckle = (n, a) => {
    g.fillStyle = `rgba(17,17,17,${a})`;
    for (let i = 0; i < n; i++) {
      g.beginPath();
      g.arc(rnd() * W, rnd() * H, 0.6 + rnd() * 1.4, 0, 6.283);
      g.fill();
    }
  };
  if (kind === 'zine') {
    g.fillStyle = '#F4F1EA';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#111';
    g.fillRect(0, 0, W, 8);
    g.fillRect(0, H - 8, W, 8); // the copier's dark edges
    g.font = '58px Marker, cursive';
    g.textAlign = 'center';
    g.fillStyle = '#FF3EA5';
    g.fillText('LOW', W / 2 + 4, 78);
    g.fillText('TONER', W / 2 + 4, 136);
    g.fillStyle = '#111';
    g.fillText('LOW', W / 2, 74);
    g.fillText('TONER', W / 2, 132);
    // a cut-out photo, copied once too often: hard blacks in a box
    g.fillStyle = '#111';
    g.fillRect(34, 160, 188, 128);
    g.fillStyle = '#F4F1EA';
    for (let i = 0; i < 7; i++) {
      const x = 40 + rnd() * 160,
        w = 10 + rnd() * 26,
        h = 30 + rnd() * 80;
      g.fillRect(x, 282 - h, w, h);
    }
    g.fillStyle = '#111';
    g.font = '20px Marker, cursive';
    g.fillText('no. 1 · copy & pass on', W / 2, 322);
    g.fillStyle = 'rgba(200,180,138,0.9)';
    g.save();
    g.translate(206, 30);
    g.rotate(0.7);
    g.fillRect(-40, -12, 80, 24);
    g.restore();
    speckle(260, 0.55);
  } else if (kind === 'bond') {
    // a share certificate: cream bond, a guilloche border, a rosette, a vermilion seal and a serial
    g.fillStyle = '#F2EAD3';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(31,77,58,0.14)';
    g.lineWidth = 1;
    for (let y = 0; y < H; y += 3) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }
    g.strokeStyle = '#1F4D3A';
    g.lineWidth = 2;
    for (const inset of [10, 22]) g.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
    g.save();
    g.beginPath();
    g.rect(10, 10, W - 20, 12);
    g.rect(10, H - 22, W - 20, 12);
    g.rect(10, 10, 12, H - 20);
    g.rect(W - 22, 10, 12, H - 20);
    g.clip();
    g.strokeStyle = '#1F4D3A';
    g.lineWidth = 0.9;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      for (let t = 0; t <= 1; t += 0.002) {
        const x = t * W;
        g.lineTo(x, 16 + Math.sin(t * 90 + k * 2.1) * 4);
      }
      g.stroke();
      g.beginPath();
      for (let t = 0; t <= 1; t += 0.002) {
        const x = t * W;
        g.lineTo(x, H - 16 + Math.sin(t * 90 + k * 2.1) * 4);
      }
      g.stroke();
      g.beginPath();
      for (let t = 0; t <= 1; t += 0.003) {
        const y = t * H;
        g.lineTo(16 + Math.sin(t * 60 + k * 2.1) * 4, y);
      }
      g.stroke();
      g.beginPath();
      for (let t = 0; t <= 1; t += 0.003) {
        const y = t * H;
        g.lineTo(W - 16 + Math.sin(t * 60 + k * 2.1) * 4, y);
      }
      g.stroke();
    }
    g.restore();
    rosette(g, 72, H / 2 + 6, 44, '#1F4D3A', 3, 1);
    rosette(g, 72, H / 2 + 6, 24, '#C9A44C', 2, 1);
    g.textAlign = 'center';
    g.fillStyle = '#1F4D3A';
    g.font = 'bold 34px Banknote, Cinzel, serif';
    g.fillText('BOND', 220, 82);
    g.font = '15px Banknote, Cinzel, serif';
    g.fillText('ONE SHARE', 220, 106);
    g.fillText('OF THE COMPANY', 220, 124);
    g.fillStyle = '#B5372C';
    g.beginPath();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * 6.283,
        r = i % 2 ? 26 : 31;
      g.lineTo(272 + Math.cos(a) * r, 176 + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = '#F2EAD3';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(272, 176, 18, 0, 6.283);
    g.stroke();
    // the serial is left as a ruled blank: every bond shares this sheet, and each one's own number is in the Portfolio
    g.fillStyle = '#B5372C';
    g.font = 'bold 14px Banknote, Cinzel, serif';
    g.textAlign = 'left';
    g.fillText('No.', 150, 214);
    g.strokeStyle = '#B5372C';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(180, 216);
    g.lineTo(236, 216);
    g.stroke();
  } else if (kind === 'rubbing') {
    // graphite rubbed over a granite strip: the cut letters stay paper-white
    g.fillStyle = '#F3F1EC';
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(58,60,66,0.9)';
    g.fillRect(24, 40, W - 48, H - 96);
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '20,20,24' : '235,235,230'},${0.1 + rnd() * 0.25})`;
      g.fillRect(24 + rnd() * (W - 48), 40 + rnd() * (H - 96), 1 + rnd() * 3, 1);
    }
    g.fillStyle = 'rgba(243,241,236,0.92)';
    g.textAlign = 'center';
    g.font = 'bold 30px Banknote, Cinzel, serif';
    g.fillText('A PARADE', W / 2, 110);
    g.font = 'bold 24px Banknote, Cinzel, serif';
    g.fillText('FOR THE', W / 2, 150);
    g.font = '20px Banknote, Cinzel, serif';
    g.fillText('· · · · ·', W / 2, 186);
    g.fillRect(56, 214, W - 112, 3);
    g.fillText('BROADWAY', W / 2, 256);
    g.strokeStyle = 'rgba(58,60,66,0.5)';
    g.lineWidth = 6;
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const y = 46 + rnd() * (H - 110);
      g.beginPath();
      g.moveTo(30, y);
      g.lineTo(W - 30, y + (rnd() - 0.5) * 18);
      g.stroke();
    } // the crayon's strokes
    g.fillStyle = '#B5372C';
    g.fillRect(W - 70, H - 42, 46, 16); // a scrap of tape
  } else if (square) {
    // one tube letter from the sign, on its navy raceway
    const ch = kind.slice(5),
      col = ['#FF2E4C', '#3CF2FF', '#FFB547'][hashStr(ch) % 3];
    g.fillStyle = '#0B1033';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#2a3262';
    g.lineWidth = 6;
    g.strokeRect(8, 8, W - 16, H - 16);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '200px Deco, "Poiret One", sans-serif';
    g.lineJoin = 'round';
    g.save();
    g.shadowColor = col;
    g.shadowBlur = 30;
    g.strokeStyle = col;
    g.fillStyle = col;
    g.lineWidth = 9;
    g.strokeText(ch, W / 2, H / 2 + 8);
    g.fillText(ch, W / 2, H / 2 + 8);
    g.strokeText(ch, W / 2, H / 2 + 8);
    g.restore();
    g.fillStyle = '#ffffff';
    g.fillText(ch, W / 2, H / 2 + 8);
  } else if (kind === 'card') {
    // a theatre window card: heavy card, a Deco spotlight, wood-type capitals, the dates along the foot
    g.fillStyle = '#E7DCC6';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#0B1033';
    g.fillRect(14, 14, W - 28, 200);
    g.fillStyle = 'rgba(255,181,71,0.85)';
    g.beginPath();
    g.moveTo(W / 2 - 14, 14);
    g.lineTo(W / 2 + 14, 14);
    g.lineTo(W / 2 + 90, 214);
    g.lineTo(W / 2 - 90, 214);
    g.closePath();
    g.fill();
    g.fillStyle = '#0B1033';
    g.beginPath();
    g.arc(W / 2, 182, 22, 0, 6.283);
    g.fill();
    g.fillRect(W / 2 - 16, 182, 32, 32); // a performer in the light
    g.fillStyle = '#FF2E4C';
    g.fillRect(14, 222, W - 28, 64);
    g.fillStyle = '#E7DCC6';
    g.font = '900 46px Archivo, Impact, sans-serif';
    g.textAlign = 'center';
    g.fillText('TONIGHT', W / 2, 270);
    g.fillStyle = '#0B1033';
    g.font = '22px Deco, "Poiret One", sans-serif';
    g.fillText("EIGHT O'CLOCK", W / 2, 314);
    g.fillText('ALL SEATS', W / 2, 338);
    g.strokeStyle = '#D4AF37';
    g.lineWidth = 4;
    g.strokeRect(6, 6, W - 12, H - 12);
  } else {
    g.fillStyle = '#F5E10A';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#111';
    g.font = '900 66px Archivo, Impact, sans-serif';
    g.textAlign = 'center';
    g.fillText('LIVE', W / 2, 84);
    g.font = '900 40px Archivo, Impact, sans-serif';
    g.fillText('TONIGHT', W / 2, 130);
    g.fillStyle = '#FF3EA5';
    g.beginPath(); // a pink starburst with the price
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 6.283,
        r = i % 2 ? 40 : 58;
      g.lineTo(128 + Math.cos(a) * r, 222 + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
    g.fillStyle = '#111';
    g.font = '26px Marker, cursive';
    g.fillText('$5', 128, 232);
    g.font = '20px Marker, cursive';
    g.fillText('all ages · doors at 8', W / 2, 316);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = 'rgba(17,17,17,0.12)';
      g.fillRect(20 + rnd() * 216, 0, 1 + rnd() * 2, H);
    } // streaks from the feeder
    speckle(160, 0.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The fill-led media's pieces: Chelsea's prints and invitations, Uptown's pressed leaves and bird sketches. */
const PROC = { c: '#00A7E1', m: '#E6007E', y: '#FFE600', k: '#1A1A1A', s: '#BFC3C7', w: '#FAFAF7' };
const WAYS = [
  ['m', 'c'],
  ['c', 'y'],
  ['s', 'm'],
  ['y', 'k'],
]; // the four colourways: figure on ground
function fillTexture(kind) {
  const proof = kind.startsWith('proof:'),
    leaf = kind.startsWith('leaf:'),
    bird = kind.startsWith('bird:');
  const c = document.createElement('canvas');
  c.width = bird ? 300 : 256;
  c.height = bird ? 220 : 352;
  const g = c.getContext('2d'),
    rnd = mulberry32(hashStr(kind)),
    W = c.width,
    H = c.height;
  const dots = (colour, x0, y0, w, h, pitch = 9, r = 2.3) => {
    g.fillStyle = colour;
    for (let y = y0; y < y0 + h; y += pitch)
      for (let x = x0 + ((y / pitch) % 2 ? pitch / 2 : 0); x < x0 + w; x += pitch) {
        g.beginPath();
        g.arc(x, y, r, 0, 6.283);
        g.fill();
      }
  };
  if (proof) {
    // a screen print on a deckled sheet: a flat ground, a skyline of the district pulled in a second ink and slipped off
    // register, the key in register (white where the ground is black), and the edition pencilled underneath
    const [fig, gr] = WAYS[+kind.slice(6)].map((k) => PROC[k]);
    g.fillStyle = PROC.w;
    g.fillRect(0, 0, W, H);
    g.fillStyle = gr;
    g.fillRect(22, 22, W - 44, H - 100);
    g.save();
    g.beginPath();
    g.rect(22, 22, W - 44, H - 100);
    g.clip();
    dots('rgba(255,255,255,0.35)', 22, 22, W - 44, 120, 10, 2.2);
    const sky = (dx, dy, col) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(22 + dx, H - 78 + dy);
      const tops = [
        [30, 190],
        [52, 150],
        [64, 150],
        [70, 112],
        [96, 112],
        [100, 70],
        [108, 58],
        [116, 70],
        [120, 112],
        [150, 130],
        [168, 100],
        [190, 100],
        [196, 160],
        [234, 160],
      ]; // a Flatiron-ish prow, a tower, a water tower
      for (const [x, y] of tops) {
        g.lineTo(x + dx, y + dy);
      }
      g.lineTo(W - 22 + dx, 160 + dy);
      g.lineTo(W - 22 + dx, H - 78 + dy);
      g.closePath();
      g.fill();
    };
    sky(5, -4, fig); // screen inks are opaque
    const key = gr === PROC.k ? PROC.w : PROC.k;
    g.strokeStyle = key;
    g.lineWidth = 3.5;
    g.lineJoin = 'round';
    sky(0, 0, 'rgba(0,0,0,0)');
    g.stroke();
    g.fillStyle = key;
    for (let i = 0; i < 9; i++) g.fillRect(118 + (i % 3) * 9, 128 + Math.floor(i / 3) * 14, 5, 8); // windows, in the key
    g.restore();
    g.fillStyle = 'rgba(70,70,70,0.85)';
    g.font = 'italic 20px Archivo, sans-serif';
    g.textAlign = 'left';
    g.fillText('A/P', 24, H - 44);
    g.textAlign = 'right';
    g.fillText('pulled in Chelsea', W - 24, H - 44);
    g.strokeStyle = 'rgba(70,70,70,0.6)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(24, H - 34);
    g.lineTo(W - 24, H - 34);
    g.stroke();
  } else if (kind === 'invite') {
    // an opening invitation: heavy white card, a magenta block overprinted on cyan dots, the evening in black
    g.fillStyle = PROC.w;
    g.fillRect(0, 0, W, H);
    dots(PROC.c, 30, 30, W - 60, 170, 11, 3);
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = PROC.m;
    g.fillRect(56, 60, 150, 120);
    g.fillStyle = PROC.y;
    g.beginPath();
    g.arc(178, 74, 38, 0, 6.283);
    g.fill();
    g.restore();
    g.fillStyle = PROC.k;
    g.textAlign = 'center';
    g.font = '900 40px Archivo, Impact, sans-serif';
    g.fillText('OPENING', W / 2, 252);
    g.font = 'bold 18px Archivo, sans-serif';
    g.fillText('THURSDAY · SIX TO EIGHT', W / 2, 284);
    g.fillText('WEST TWENTY-FIFTH STREET', W / 2, 308);
    g.strokeStyle = PROC.k;
    g.lineWidth = 3;
    g.strokeRect(10, 10, W - 20, H - 20);
  } else if (leaf) {
    // a herbarium sheet: a pressed leaf taped down, a label in sepia
    const shape = +kind.slice(5),
      greens = ['#6f9a5a', '#8a9a4a', '#c27a3a', '#d6b23a'];
    g.fillStyle = '#F7F1E3';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(91,70,54,${0.03 + rnd() * 0.05})`;
      g.fillRect(rnd() * W, rnd() * H, 2, 2);
    }
    const col = greens[shape],
      cx = W / 2,
      cy = 150;
    g.save();
    g.translate(cx, cy);
    g.rotate(-0.25);
    const outline = () => {
      g.beginPath();
      if (shape === 3) {
        g.moveTo(0, 70);
        g.lineTo(-70, -30);
        g.quadraticCurveTo(0, -80, 70, -30);
        g.closePath();
      } else
        for (let i = 0; i <= 64; i++) {
          const a = (i / 64) * 6.283,
            base = shape === 0 ? 1 : shape === 1 ? 1 + 0.22 * Math.sin(a * 7) : 1 + 0.38 * Math.max(0, Math.sin(a * 5 + 1.6)) ** 2;
          const r = base * (shape === 2 ? 72 : 80),
            x = Math.sin(a) * r * (shape === 0 ? 0.48 : 0.8),
            y = -Math.cos(a) * r;
          i ? g.lineTo(x, y) : g.moveTo(x, y);
        }
      g.closePath();
    };
    for (let i = 0; i < 6; i++) {
      g.globalAlpha = 0.22;
      g.fillStyle = col;
      g.save();
      g.scale(0.9 + i * 0.03, 0.9 + i * 0.03);
      outline();
      g.fill();
      g.restore();
    }
    g.globalAlpha = 0.6;
    g.strokeStyle = col;
    g.lineWidth = 2.5;
    outline();
    g.stroke();
    g.globalAlpha = 0.8;
    g.strokeStyle = '#5B4636';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(0, 96);
    g.lineTo(0, -66);
    g.stroke(); // the stalk and midrib
    for (let i = -3; i <= 3; i++) {
      if (!i) continue;
      g.beginPath();
      g.moveTo(0, i * 14 + 10);
      g.lineTo(Math.sign(i) * 34, i * 14 - 6);
      g.stroke();
    }
    g.restore();
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(235,224,196,0.9)';
    g.fillRect(cx - 18, 228, 36, 14); // the tape over the stalk
    g.strokeStyle = '#5B4636';
    g.lineWidth = 1.5;
    g.strokeRect(40, 270, W - 80, 58);
    g.fillStyle = '#5B4636';
    g.textAlign = 'center';
    g.font = '26px Brush, cursive';
    g.fillText('Central Park', W / 2, 300);
    g.font = '18px Brush, cursive';
    g.fillText('pressed by the crew', W / 2, 320);
  } else {
    // a field sketch: a quick sepia line over loose washes, the bird on a branch, notes in the margin
    const [body, breast, mark] = PAGES.birds.inks[+kind.slice(5)];
    g.fillStyle = '#F7F1E3';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(91,70,54,0.5)';
    g.lineWidth = 1;
    g.strokeRect(8, 8, W - 16, H - 16);
    const blob = (x, y, rx, ry, col, rot = 0) => {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      for (let i = 0; i < 5; i++) {
        g.globalAlpha = 0.28;
        g.fillStyle = col;
        g.beginPath();
        g.ellipse((rnd() - 0.5) * 3, (rnd() - 0.5) * 3, rx * (0.9 + i * 0.03), ry * (0.9 + i * 0.03), 0, 0, 6.283);
        g.fill();
      }
      g.restore();
      g.globalAlpha = 1;
    };
    g.strokeStyle = '#5B4636';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(30, 178);
    g.quadraticCurveTo(150, 160, 270, 186);
    g.stroke(); // the branch
    blob(150, 120, 56, 34, body, -0.25); // body
    blob(178, 88, 26, 24, breast === body ? body : breast); // head
    blob(136, 132, 30, 20, breast, -0.2); // breast
    blob(92, 140, 34, 10, body, 0.35); // tail
    blob(150, 112, 26, 12, mark, -0.3); // the wing's mark
    g.strokeStyle = '#5B4636';
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.beginPath();
    g.ellipse(150, 120, 56, 34, -0.25, 3.3, 6.0);
    g.stroke();
    g.beginPath();
    g.arc(178, 88, 24, 3.6, 7.2);
    g.stroke();
    g.beginPath();
    g.moveTo(200, 86);
    g.lineTo(220, 92);
    g.lineTo(200, 96);
    g.stroke(); // the bill
    g.fillStyle = '#1a1a1a';
    g.beginPath();
    g.arc(186, 84, 3.2, 0, 6.283);
    g.fill();
    g.beginPath();
    g.moveTo(140, 150);
    g.lineTo(136, 172);
    g.moveTo(158, 150);
    g.lineTo(160, 172);
    g.stroke(); // legs
    g.fillStyle = '#5B4636';
    g.font = '20px Brush, cursive';
    g.textAlign = 'left';
    g.fillText('seen from the roof', 22, 34);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Harlem & The Heights' pieces: a carved linocut block, a 78 in its kraft sleeve, a plate from a field folio. */
const RL = { linen: '#EFE4CF', umber: '#2A1D17', red: '#D1342F', teal: '#4FA3A5', brass: '#E0B04A', violet: '#3B2A5A', wood: '#B98A5A' };
function reliefTexture(kind) {
  const block = kind.startsWith('block:'),
    label = kind.startsWith('label:'),
    i = +kind.split(':')[1];
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = block || label ? 256 : 340;
  const g = c.getContext('2d'),
    rnd = mulberry32(hashStr(kind)),
    W = c.width,
    H = c.height;
  // a cut: a tapered gouge stroke, wide where the tool went in
  const cut = (x0, y0, x1, y1, w0 = 3, col = RL.linen) => {
    const dx = x1 - x0,
      dy = y1 - y0,
      L = Math.hypot(dx, dy) || 1,
      nx = -dy / L,
      ny = dx / L;
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(x0 + nx * w0, y0 + ny * w0);
    g.lineTo(x1, y1);
    g.lineTo(x0 - nx * w0, y0 - ny * w0);
    g.closePath();
    g.fill();
  };
  const rays = (cx, cy, r0, r1, n, w0 = 3) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.283 + rnd() * 0.1,
        r = r1 * (0.75 + rnd() * 0.25);
      cut(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r, cy + Math.sin(a) * r, w0);
    }
  };
  const rings = (cx, cy, r0, r1, step) => {
    g.strokeStyle = RL.linen;
    for (let r = r0; r < r1; r += step) {
      g.lineWidth = 2 + rnd() * 1.5;
      const a0 = rnd() * 6.283;
      g.beginPath();
      g.arc(cx, cy, r, a0, a0 + 4.6 + rnd());
      g.stroke();
    }
  };
  const hatch = (x0, y0, w, h, n) => {
    for (let k = 0; k < n; k++) {
      const y = y0 + (k + 0.5) * (h / n),
        x = x0 + rnd() * w * 0.3;
      cut(x, y, x + w * (0.4 + rnd() * 0.5), y + (rnd() - 0.5) * 3, 1.8);
    }
  };
  if (block) {
    // the block: its wooden edge, the face inked umber, the picture carved out of it in linen-coloured cuts
    g.fillStyle = RL.wood;
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(90,60,30,0.25)';
    for (let y = 0; y < H; y += 5) g.fillRect(0, y + rnd() * 2, W, 1);
    const m = 18;
    g.fillStyle = RL.umber;
    g.fillRect(m, m, W - 2 * m, H - 2 * m);
    g.save();
    g.beginPath();
    g.rect(m, m, W - 2 * m, H - 2 * m);
    g.clip();
    const sky = (top) => {
      for (let k = 0; k < 7; k++) {
        const y = m + 12 + k * ((top - m - 20) / 7);
        cut(m + 6 + rnd() * 30, y, W - m - 6 - rnd() * 30, y + (rnd() - 0.5) * 4, 1.4);
      }
    };
    if (i === 0) {
      // rooftops and a water tower under a moon, its light cut in rays
      g.fillStyle = RL.linen;
      g.beginPath();
      g.arc(176, 64, 20, 0, 6.283);
      g.fill();
      rays(176, 64, 28, 92, 22);
      g.fillStyle = RL.umber;
      g.beginPath();
      g.moveTo(m, 168);
      for (const [x, y] of [
        [40, 168],
        [40, 150],
        [96, 150],
        [96, 132],
        [150, 132],
        [150, 158],
        [196, 158],
        [196, 140],
        [W - m, 140],
      ])
        g.lineTo(x, y);
      g.lineTo(W - m, H);
      g.lineTo(m, H);
      g.closePath();
      g.fill();
      g.fillRect(104, 92, 34, 30);
      g.fillRect(106, 122, 3, 12);
      g.fillRect(133, 122, 3, 12);
      g.beginPath();
      g.moveTo(102, 92);
      g.lineTo(121, 78);
      g.lineTo(140, 92);
      g.fill();
      g.fillStyle = RL.linen;
      g.fillRect(104, 100, 34, 2);
      g.fillRect(104, 110, 34, 2); // the tank's hoops
      for (let k = 0; k < 14; k++) g.fillRect(30 + (k % 7) * 30 + (rnd() - 0.5) * 4, 176 + Math.floor(k / 7) * 28, 8, 12); // lit windows
      cut(m, 151, 96, 151, 1.5);
      cut(96, 133, 150, 133, 1.5);
      cut(196, 141, W - m, 141, 1.5); // the cornices
    } else if (i === 1) {
      // a bridge of stone arches over the river, the water cut in long strokes
      sky(110);
      hatch(m, 176, W - 2 * m, H - m - 176, 9);
      g.strokeStyle = RL.linen;
      g.lineWidth = 4;
      for (let k = 0; k < 5; k++) {
        const cx = m + 22 + k * 46;
        g.beginPath();
        g.arc(cx, 176, 19, Math.PI, 0);
        g.stroke();
      }
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(m, 128);
      g.lineTo(W - m, 128);
      g.stroke();
      g.beginPath();
      g.moveTo(m, 120);
      g.lineTo(W - m, 120);
      g.stroke();
      for (let k = 0; k < 6; k++) cut(m + 22 + k * 46 - 23, 130, m + 22 + k * 46 - 23, 176, 3);
    } else if (i === 2) {
      // a tower with bands of light spreading from its lantern
      rings(128, 82, 26, 160, 15);
      g.fillStyle = RL.umber;
      g.fillRect(106, 96, 44, H);
      g.beginPath();
      g.moveTo(102, 98);
      g.lineTo(128, 40);
      g.lineTo(154, 98);
      g.closePath();
      g.fill();
      g.fillStyle = RL.linen;
      g.beginPath();
      g.arc(128, 82, 7, 0, 6.283);
      g.fill();
      for (let k = 0; k < 4; k++) {
        g.fillRect(116, 116 + k * 26, 6, 16);
        g.fillRect(134, 116 + k * 26, 6, 16);
      }
      hatch(m, 206, W - 2 * m, H - m - 206, 4);
    } else {
      // a stoop under a street lamp, the lamp's light in rings, the steps cut along their noses
      rings(72, 62, 16, 110, 13);
      g.fillStyle = RL.linen;
      g.beginPath();
      g.arc(72, 62, 9, 0, 6.283);
      g.fill();
      cut(72, 76, 72, 230, 2.4);
      g.strokeStyle = RL.linen;
      g.lineWidth = 2.5;
      for (let k = 0; k < 6; k++) {
        const y = 150 + k * 14,
          x = 140 - k * 12;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(W - m, y);
        g.stroke();
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + 14);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(150, 146);
      g.lineTo(150, 60);
      g.arc(186, 60, 36, Math.PI, 0);
      g.lineTo(222, 146);
      g.stroke(); // the doorway
      g.beginPath();
      g.moveTo(136, 140);
      g.lineTo(84, 212);
      g.stroke(); // the railing
    }
    // the cutter's own marks: the odd nick and chip out of the inked face
    for (let k = 0; k < 24; k++) {
      const x = m + rnd() * (W - 2 * m),
        y = m + rnd() * (H - 2 * m);
      cut(x, y, x + 4 + rnd() * 8, y + (rnd() - 0.5) * 6, 1);
    }
    g.restore();
  } else if (label) {
    // a 78 in its kraft sleeve: the sleeve's round window shows the shellac and the label
    const [col, maker] = PAGES.labels.makers[i % PAGES.labels.makers.length],
      [song, band] = PAGES.labels.titles[i].split(' · ');
    const dark = col === RL.violet || col === RL.red || col === RL.teal,
      txt = dark ? RL.linen : RL.umber;
    g.fillStyle = '#C9A873';
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(90,60,30,0.12)';
    for (let k = 0; k < 500; k++) g.fillRect(rnd() * W, rnd() * H, 2, 2);
    const cx = W / 2,
      cy = H / 2;
    g.fillStyle = '#141012';
    g.beginPath();
    g.arc(cx, cy, 104, 0, 6.283);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.07)';
    g.lineWidth = 1;
    for (let r = 76; r < 103; r += 2.5) {
      g.beginPath();
      g.arc(cx, cy, r, 0, 6.283);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(cx, cy, 90, -2.4, -1.9);
    g.stroke(); // the shine
    g.fillStyle = col;
    g.beginPath();
    g.arc(cx, cy, 70, 0, 6.283);
    g.fill();
    g.strokeStyle = txt;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(cx, cy, 64, 0, 6.283);
    g.stroke();
    g.fillStyle = txt;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const fit = (text, px, face, maxW, y, pre = '') => {
      let s = px;
      g.font = `${pre}${s}px ${face}`;
      while (g.measureText(text).width > maxW && s > 7) {
        s -= 1;
        g.font = `${pre}${s}px ${face}`;
      }
      g.fillText(text, cx, y);
    };
    fit(maker, 14, "Wood, 'Alfa Slab One', serif", 104, cy - 44);
    g.fillStyle = '#141012';
    g.beginPath();
    g.arc(cx, cy, 5, 0, 6.283);
    g.fill();
    g.fillStyle = txt; // the spindle hole
    fit(song.toUpperCase(), 13, "Wood, 'Alfa Slab One', serif", 116, cy + 20);
    fit(band, 11, 'Archivo, sans-serif', 112, cy + 36, 'bold ');
    g.font = 'bold 9px Archivo, sans-serif';
    g.fillText('78 R.P.M.  ·  No. ' + (300 + i * 7), cx, cy + 52);
  } else {
    // a plate from a field folio, pulled from blocks: the bird cut in its block's ink, its colours printed in flat
    // blocks a little off the line, a carved branch, the plate number and the name in wood type
    const [ink, breast, mark] = PAGES.birdplates.inks[i],
      [name, latin] = PAGES.birdplates.titles[i].split(' · ');
    g.fillStyle = RL.linen;
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(42,29,23,0.05)';
    for (let k = 0; k < 900; k++) g.fillRect(rnd() * W, rnd() * H, 2, 2);
    g.strokeStyle = RL.umber;
    g.lineWidth = 2;
    g.strokeRect(14, 14, W - 28, H - 28);
    g.fillStyle = RL.umber;
    g.textAlign = 'center';
    g.font = "22px Wood, 'Alfa Slab One', serif";
    g.fillText('PL. ' + roman(i + 1), W / 2, 44);
    const body = () => {
      g.beginPath();
      g.ellipse(124, 150, 58, 34, -0.3, 0, 6.283);
      g.moveTo(170, 112);
      g.arc(166, 114, 24, 0, 6.283);
      g.moveTo(78, 168);
      g.lineTo(28, 196);
      g.lineTo(40, 206);
      g.lineTo(88, 178);
      g.closePath();
    };
    g.fillStyle = RL.umber;
    g.fillRect(24, 214, W - 48, 9); // the branch
    g.save();
    g.translate(4, 3);
    g.fillStyle = breast;
    g.beginPath();
    g.ellipse(112, 164, 40, 22, -0.3, 0, 6.283);
    g.fill();
    g.restore(); // the colour blocks, off the line
    g.fillStyle = ink;
    body();
    g.fill();
    g.fillStyle = breast;
    g.beginPath();
    g.ellipse(112, 166, 34, 17, -0.3, 0, 6.283);
    g.fill();
    g.fillStyle = mark;
    g.beginPath();
    g.ellipse(132, 140, 34, 13, -0.35, 0, 6.283);
    g.fill();
    g.strokeStyle = RL.linen;
    g.lineWidth = 2; // feathers, cut
    for (let k = 0; k < 5; k++) {
      g.beginPath();
      g.arc(150 - k * 11, 140 + k * 3, 14, 2.2, 3.4);
      g.stroke();
    }
    g.fillStyle = RL.linen;
    g.beginPath();
    g.arc(174, 108, 4, 0, 6.283);
    g.fill();
    g.fillStyle = '#111';
    g.beginPath();
    g.arc(175, 108, 2.2, 0, 6.283);
    g.fill();
    g.fillStyle = ink;
    g.beginPath();
    g.moveTo(188, 110);
    g.lineTo(208, 116);
    g.lineTo(188, 121);
    g.closePath();
    g.fill(); // the bill
    g.fillRect(114, 180, 4, 36);
    g.fillRect(134, 178, 4, 38); // legs
    g.fillStyle = RL.umber;
    let s = 22;
    g.font = `${s}px Wood, 'Alfa Slab One', serif`;
    while (g.measureText(name.toUpperCase()).width > W - 44 && s > 11) {
      s--;
      g.font = `${s}px Wood, 'Alfa Slab One', serif`;
    }
    g.fillText(name.toUpperCase(), W / 2, 268);
    g.font = 'italic bold 13px Archivo, sans-serif';
    g.fillText(latin, W / 2, 292);
    g.font = 'bold 11px Archivo, sans-serif';
    g.fillText('seen in the Heights', W / 2, 314);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Registers the pickup look of each kind with the entity layer (thin sheets that turn in the air). */
export function registerPieces(entities) {
  // drawn before the lettering faces load, a sheet would keep a fallback face: draw it again once they are in
  const faces = document.fonts
    ? Promise.all(
        ['40px Marker', '40px Letter', '40px Banknote', '40px Deco', '40px Brush', '40px Wood', 'bold 18px Caption'].map((f) => document.fonts.load(f)),
      )
    : null;
  const make = (kind, w, h, d, glow = 0.35) => {
    let tex = pieceTexture(kind);
    faces?.then(
      () => {
        const t = pieceTexture(kind);
        mat.map = t;
        mat.emissiveMap = t;
        mat.needsUpdate = true;
        tex.dispose();
        tex = t;
      },
      () => {},
    );
    const mat = toonMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow });
    entities.pickupKinds[kind] = [new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), mat, 1.5];
  };
  make('zine', 0.8, 1.1, 0.08);
  make('flyer', 0.9, 1.25, 0.03);
  make('bond', 1.25, 0.85, 0.04);
  make('rubbing', 0.9, 1.25, 0.02);
  make('card', 0.9, 1.4, 0.04);
  for (const ch of new Set(PAGES.letters.phrase.replace(/ /g, ''))) make('tube:' + ch, 1.1, 1.1, 0.14, 0.9);
  for (let i = 0; i < 4; i++) make('proof:' + i, 0.95, 1.3, 0.03);
  make('invite', 0.9, 1.25, 0.03);
  for (const k of new Set(PAGES.leaves.shapes)) make('leaf:' + k, 0.9, 1.25, 0.02);
  PAGES.birds.titles.forEach((_, i) => make('bird:' + i, 1.25, 0.92, 0.03));
  for (let i = 0; i < 4; i++) make('block:' + i, 1.0, 1.0, 0.18);
  PAGES.labels.titles.forEach((_, i) => make('label:' + i, 1.05, 1.05, 0.03));
  PAGES.birdplates.titles.forEach((_, i) => make('folio:' + i, 0.95, 1.26, 0.03));
}
