// The campaign: Halcyon's delivery drones hold the city, and the crew wins it back one district at a time.
//
// Every delivery made in a district counts toward it for good (`got`): nothing Halcyon does takes one away, and a shift
// that goes badly still leaves what it delivered.  Once a district has had enough of them (NEED) its flagship comes out
// for a showdown; beat it and the district is free: its colour comes back, a new courier joins the crew, its route
// tool goes in the kit (src/game/gear.js) and the next district opens.
//
// It does not end there.  A free district goes on counting, and after AGAIN more its flagship comes back for it.  Beat
// it again and the district is the crew's by one more rank (RANK), for good: better pay, and another district's rule on
// top of its own, which the courier picks (rulesOffered).  (Not quicker drones: the streak finds how good a courier is, and
// a rank that took back what it gave would be no prize.)  From the fifth rank there are no more rules to be had, and which two
// of them the district is flown by is set on its page.  Every rank past that wins a handicap (TERMS), one of two: a way of
// making a shift harder, in any free district, that pays for being switched on and is there to be switched off.  Some ranks
// bring a mod for every shift from then on too (src/game/mods.js MOD_FROM).  Losing a rematch costs nothing.
import { clamp } from '../core/util.js';
import { CHAPTERS, CHAPTER_BY_ID, xpFor } from './chapters.js';
import { TOOLS, TOOL_BY_ID } from './gear.js';
import { MOD_FROM } from './mods.js';

/** The order the districts are won back in (CHAPTERS is kept in the same order). */
export const ORDER = CHAPTERS.map((c) => c.id);
/** Deliveries that bring each district's flagship out: two good shifts' work in the first, three or so in the last. */
export const NEED = [10, 14, 17, 20, 22, 24];
/** ...and the ones that bring it back once the district is free. */
export const AGAIN = 12;
/** What every rank adds to a free district's pay, as long as they bring a rule; what beating the flagship again pays for each one; and the last rank that brings a rule. */
export const RANK = { pay: 0.15, prize: 150, max: 5 };
/**
 * Handicaps, one for each rank past that: something about how Halcyon races, or what there is to lose.  They are switched on
 * and off before a shift, as many at once as anybody likes, and every one on puts up the pay of the whole shift by its
 * `pay`: about what it was measured to cost a courier who is good enough to be there, on its own, and a little over.  They
 * cost more the more of them there are, and the pay does not, so how many to take is the question (docs/DESIGN.md).
 * When all of them have been won the flagship still comes back, quicker by more each time (src/game/showdown.js), so how far a
 * district can be taken is how good its courier is.
 */
export const TERMS = {
  short: { name: 'Short staffed', text: 'Two drafts fewer', pay: 0.15 },
  haul: { name: 'Long haul', text: 'The drones find three times as much pace by the end of the shift', pay: 0.1 },
  calm: { name: 'Clean air', text: 'The drones leave no wake to ride', pay: 0.1 },
  steep: { name: 'Steep drop', text: 'A race lost takes all of your streak, not half', pay: 0.15 },
  quick: { name: 'Quick off the mark', text: 'Every drone is away two seconds before you', pay: 0.3 },
  shell: { name: 'Thick shell', text: 'A hit costs a drone one second, however late it comes', pay: 0.35 },
  elbows: { name: 'Sharp elbows', text: 'A drone cuts across you with half the warning, and gains three seconds by it', pay: 0.1 },
};
/** The districts whose rule can be had in another (src/game/dispatch.js STREETS), and the rank from which two are. */
export const RULE_KEYS = ['chelsea', 'downtown', 'fidi', 'uptown'];
const TWO_RULES = 4;
export const need = (id, free = false) => (free ? AGAIN : NEED[Math.max(0, ORDER.indexOf(id))]);
/** A district's name with its rank: Midtown, Midtown II... */
export const ranked = (name, rank) => (rank ? name + ' ' + roman(rank + 1) : name);
const roman = (n) =>
  [
    ['L', 50],
    ['XL', 40],
    ['X', 10],
    ['IX', 9],
    ['V', 5],
    ['IV', 4],
    ['I', 1],
  ].reduce((s, [a, v]) => {
    for (; n >= v; n -= v) s += a;
    return s;
  }, '');
/** Who joins the crew when a district is freed. */
export const RECRUIT = { midtown: 'rosa', chelsea: 'kenji', downtown: 'sol', fidi: 'june', uptown: 'nico', harlem: 'imani' };

/** A district's record, filled in for old saves (a district whose boss was beaten before the campaign is free). */
export function district(save, id) {
  const d = save.data;
  let r = d.chapters[id];
  if (!r) r = d.chapters[id] = { stars: 0, best: 0, clears: 0 };
  if (r.got === undefined) {
    // from before deliveries were counted: a district's record was a share of its deliveries (H to Halcyon's A), and
    // half of them brought the flagship out
    const was = r.H === undefined ? 0 : r.H / (r.H + r.A);
    r.got = was > 0.1001 ? Math.min(need(id), Math.round((need(id) * was) / 0.5)) : 0;
    delete r.H;
    delete r.A;
    r.shifts = r.shifts || 0;
    r.freed = !!r.freed || (r.clears || 0) > 0;
  }
  if (r.freed && r.rank === undefined) (r.rank = 0), (r.got = 0); // free from here on: counting toward its flagship's return
  return r;
}

/** How far along a district is, 0..1: at 1 its flagship will race for it (once more, when it is free). */
export function share(save, id) {
  const r = district(save, id);
  return Math.min(1, r.got / need(id, r.freed));
}

export function isFreed(save, id) {
  return !!district(save, id).freed;
}

/**
 * The district it is raining over just now, or null.  It moves on with every shift worked, and is out over the river some of
 * the time; Uptown has weather of its own, and it is only told of once the courier has the grip to fly in it.  A wet shift
 * pays better (src/game/dispatch.js RAIN), so it is a reason to go somewhere else today.
 */
export function rainOver(save) {
  if (!hasTool(save, 'b_gecko')) return null;
  const open = ORDER.filter((id, i) => id !== 'uptown' && unlocked(save, i));
  return open[((save.data.stats.shifts || 0) * 5 + 2) % (open.length + 2)] || null;
}

/** The district a shift can be worked in: the first one, and every one after a freed one. */
export function unlocked(save, i) {
  return i === 0 || isFreed(save, ORDER[i - 1]);
}

/** Whether the district's flagship will race you now. */
export function showdownReady(save, id) {
  const r = district(save, id);
  return r.got >= need(id, r.freed);
}
/** The route tools in the kit: one for each freed district (so an old save that freed a district has its tool). */
export function ownedTools(save) {
  return TOOLS.filter((t) => isFreed(save, t.district));
}
export function hasTool(save, id) {
  const t = TOOL_BY_ID[id];
  return !!t && isFreed(save, t.district);
}

/** The districts Halcyon still holds (for the city's look: src/world/media.js): none until it has come (save.data.fell). */
export function heldIds(save) {
  return save.data.fell === false ? [] : ORDER.filter((id) => !isFreed(save, id));
}
/** How many of a district's deliveries keep their blot of colour (the oldest go first). */
const INK_MAX = 60;
/** The held ground deliveries have brought back in colour, over every district: blots [x, z, radius]. */
export function inkMarks(save) {
  const out = [];
  for (const id of ORDER) if (!isFreed(save, id)) out.push(...(district(save, id).ink || []));
  return out;
}

// ------------------------------------------------------------------ raids
// Halcyon does not take no for an answer.  Once two districts are free it comes back, now and then, for one of them:
// grey stains spread over it, one more for every shift worked somewhere else.  A raid takes nothing for good (the
// district, its tool and its courier are the crew's); it is a reason to go back, at the crew's strength by then, for a
// quarter more pay.  Every delivery there washes out a stain, and with the last of them the raid is over.
export const RAID = { stains: 3, most: 6, pay: 1.25, bonus: 60 };
/** Shifts of peace between two raids: while there are districts still to free, and once there are not. */
const CALM = [3, 2];

/** The raid under way: { id, n (stains it has had), stains: [[x, z, radius], ...] }, or null. */
export function raid(save) {
  const r = save.data.raid;
  return r && r.stains.length && isFreed(save, r.id) ? r : null;
}
/**
 * After a shift worked in `worked`: a raid grows while nobody answers it, and with none on, one may begin.  `place(id,
 * taken)` finds a spot in a district for the next stain.  Returns { id, began } when something changed, or null.
 */
export function tickRaid(save, worked, place, rnd = Math.random) {
  const d = save.data,
    r = raid(save);
  if (r) {
    const q = r.id !== worked && r.stains.length < RAID.most && place(r.id, r.stains);
    if (!q) return null;
    r.stains.push(q);
    r.n++;
    return { id: r.id, began: false };
  }
  d.calm = (d.calm || 0) + 1;
  const free = ORDER.filter((id) => isFreed(save, id)),
    open = free.filter((id) => id !== worked);
  if (free.length < 2 || !open.length || d.calm < CALM[frontline(save) ? 0 : 1]) return null;
  const id = open[Math.floor(rnd() * open.length) % open.length],
    stains = [];
  for (let i = 0; i < RAID.stains; i++) {
    const q = place(id, stains);
    if (q) stains.push(q);
  }
  if (!stains.length) return null;
  d.raid = { id, n: stains.length, stains };
  d.calm = 0;
  return { id, began: true };
}
/** A delivery washed out a stain (the one centred at x, z).  Returns how many are left, 0 when that was the raid over. */
export function washStain(save, x, z) {
  const r = raid(save);
  if (!r) return 0;
  r.stains = r.stains.filter((q) => q[0] !== x || q[1] !== z);
  if (r.stains.length) return r.stains.length;
  delete save.data.raid;
  save.data.calm = 0;
  save.data.stats.raids = (save.data.stats.raids || 0) + 1;
  return 0;
}

/** The district being fought for now: the first one not yet free (null once the whole city is). */
export function frontline(save) {
  return ORDER.find((id) => !isFreed(save, id)) || null;
}

/**
 * Adds a shift's deliveries to a district.  `got` is how many it made (an ace's counts double: src/game/dispatch.js);
 * `ink` the blots of colour they left.  Returns where the district stood before and after, how many it takes, and
 * whether the showdown just opened.
 */
export function recordShift(save, id, got, ink = [], worked = got > 0) {
  const r = district(save, id),
    before = r.got,
    wasReady = showdownReady(save, id);
  r.got += got;
  if (!r.freed) r.ink = [...(r.ink || []), ...ink].slice(-INK_MAX);
  if (worked) r.shifts = (r.shifts || 0) + 1; // (one started and left does not bring the next day's weather round)
  return { before, after: r.got, need: need(id, r.freed), opened: !wasReady && showdownReady(save, id) };
}

/** The rules a district has picked up on top of its own, newest first: one, and from TWO_RULES on the one before it too; from the last rank that brings one, the two it is set to. */
export function rulesOf(save, id) {
  const r = district(save, id),
    n = Math.min(RANK.max, r.rank || 0),
    all = RULE_KEYS.filter((k) => k !== id),
    at = (k) => (r.rules && r.rules[k - 1]) || all[(k - 1) % all.length], // (a rank from before there was a choice)
    out = [];
  if (n >= RANK.max && r.set && r.set.length === 2) return [...r.set];
  for (let k = n; k > 0 && out.length < (n >= TWO_RULES ? 2 : 1); k--) if (!out.includes(at(k))) out.push(at(k));
  return out;
}
/** Whether its two rules are the courier's to set, and the ones there are to set it to. */
export const rulesSet = (save, id) => (district(save, id).rank || 0) >= RANK.max;
export const rulesFor = (save, id) => RULE_KEYS.filter((k) => k !== id && (k !== 'uptown' || hasTool(save, 'b_gecko'))); // (no storm without the grip for it)
/** Set it to fly by `k` too: it takes the place of the one it has had for longest. */
export function setRule(save, id, k) {
  const now = rulesOf(save, id);
  if (!rulesSet(save, id) || now.includes(k) || !rulesFor(save, id).includes(k)) return;
  district(save, id).set = [k, now[0]];
}
/** The handicaps that have been won, in the order they were, anywhere in the city. */
export function termsHad(save) {
  const out = [];
  for (const id of ORDER) for (const k of (district(save, id).rules || []).slice(RANK.max)) if (TERMS[k] && !out.includes(k)) out.push(k);
  return out;
}
/** ...and the ones a district is being flown with. */
export function termsOf(save, id) {
  const had = termsHad(save);
  return isFreed(save, id) ? (district(save, id).on || []).filter((k) => had.includes(k)) : [];
}
export function setTerm(save, id, k, on) {
  const r = district(save, id);
  if (!isFreed(save, id) || !termsHad(save).includes(k)) return;
  r.on = [...(r.on || []).filter((q) => q !== k), ...(on ? [k] : [])];
}
/** What those put on its pay, as a share of it. */
export const termsPay = (keys) => keys.reduce((n, k) => n + TERMS[k].pay, 0);
/** What a district's ranks have brought its pay to, and the handicaps it is being flown with. */
export const rankPay = (save, id) => (1 + RANK.pay * Math.min(RANK.max, district(save, id).rank || 0)) * (1 + termsPay(termsOf(save, id)));
/** What a streak of `n` is after a race lost there. */
export const beaten = (n, steep) => (steep ? 0 : Math.floor(n / 2));
/** The two rules to pick from for the rank a district has just come to: never the one it had last, while there are two others.  Past
 * the last of those ranks, two handicaps nobody has won yet (one, or none, once there are hardly any). */
export function rulesOffered(save, id) {
  const r = district(save, id),
    n = r.rank || 0;
  if (n > RANK.max) {
    const now = r.rules && r.rules[n - 1], // (whatever has been picked for this rank so far is still one of them)
      has = termsHad(save),
      left = Object.keys(TERMS).filter((k) => k === now || !has.includes(k)),
      i = (n * 3 + ORDER.indexOf(id)) % (left.length || 1);
    return [...new Set([left[i], left[(i + 1) % left.length]])].filter(Boolean);
  }
  const had = n > 1 ? (r.rules && r.rules[n - 2]) || '' : '',
    can = rulesFor(save, id),
    fresh = can.filter((k) => k !== had),
    rest = fresh.length > 1 ? fresh : can, // (with only two to be had, the last one is on offer again)
    i = Math.max(0, n - 1) % rest.length;
  return [rest[i], rest[(i + 1) % rest.length]];
}
export function chooseRule(save, id, key) {
  const r = district(save, id);
  if (!r.rank || !rulesOffered(save, id).includes(key)) return;
  const was = (r.rules ||= [])[r.rank - 1];
  r.rules[r.rank - 1] = key;
  // (one that has just been won is on where it was won, until it is switched off)
  if (TERMS[key]) r.on = [...(r.on || []).filter((k) => k !== key && k !== was), key];
  delete r.unpicked;
}
/** A shift is being flown there: the rule it has is the one it keeps until the next rank, picked or not. */
export function keepRule(save, id) {
  delete district(save, id).unpicked;
}
/** The mods won with districts and in their rematches (and those a save had by its level, from before they were won). */
export function wonMods(save) {
  const got = new Set(save.data.modsHad || []);
  for (const [m, [id, at]] of Object.entries(MOD_FROM)) if (isFreed(save, id) && (district(save, id).rank || 0) >= at) got.add(m);
  return got;
}

/** Deliveries made while the flagship was waiting go toward the next time it comes: every one of them counts (short of bringing it straight back). */
const over = (got, was) => clamp((got || 0) - was, 0, AGAIN - 1);
/** The flagship of a free district beaten again: one more rank, and the count toward its next return starts over. */
export function raise(save, id) {
  const r = district(save, id);
  r.rank = (r.rank || 0) + 1;
  const on = rulesOffered(save, id);
  if (on.length) chooseRule(save, id, on[0]); // (until they have picked: src/ui/report.js, and the district's own page)
  if (on.length > 1) r.unpicked = true;
  r.got = over(r.got, AGAIN);
  r.tries = 0;
  return r.rank;
}

/** The flagship is down: the district is free.  Returns what that unlocked (its route tool, a recruit, the next district). */
export function free(save, id) {
  const r = district(save, id),
    out = [];
  if (r.freed) return out;
  r.freed = true;
  r.rank = 0;
  r.got = over(r.got, need(id)); // toward its flagship's return, from here on
  r.tries = 0;
  delete r.ink; // all of it is in colour now
  r.clears = (r.clears || 0) + 1;
  const ch = CHAPTER_BY_ID[id];
  if (ch && TOOL_BY_ID[ch.reward]) out.push({ type: 'gear', gear: TOOL_BY_ID[ch.reward] }); // in the kit from now on: ownedTools()
  const who = RECRUIT[id];
  if (who && !save.data.suits[who]) {
    save.data.suits[who] = 1;
    out.push({ type: 'suit', suit: who });
  }
  const next = ORDER[ORDER.indexOf(id) + 1];
  if (next) out.push({ type: 'district', id: next });
  return out;
}

/**
 * A shift cut short (the app closed under it, or started over): what it had handed over by then still counts, and is
 * paid.  `save.data.pending` is kept up to date by the shift itself (src/game/dispatch.js _keep).  Returns it, or null.
 */
export function bankPending(save) {
  const p = save.data.pending,
    { left = 0, owe = 0, steep = 0 } = save.data; // closed in the middle of a race that was being lost, and what was bet on it (dispatch.js park)
  delete save.data.pending;
  delete save.data.left;
  delete save.data.owe;
  delete save.data.steep;
  for (let i = 0; i < left; i++) save.data.streak = beaten(save.data.streak || 0, steep);
  if (p && owe) p.pay = Math.max(0, (p.pay || 0) - owe);
  if (p && p.daily) {
    // a daily: what it had paid, against the day's best, and no district's record touched
    save.data.daily[p.daily] = Math.max(save.data.daily[p.daily] || 0, p.pay || 0);
    save.addCoins(p.pay || 0);
    if (p.pay) save.addXp(xpFor(p.pay, p.calls || 0));
    return { ...p, left: 0 };
  }
  if (!p || !p.got || !ORDER.includes(p.id)) return left ? { got: 0, pay: 0, left } : null;
  recordShift(save, p.id, p.got, p.ink || []);
  save.addCoins(p.pay || 0);
  save.addXp(xpFor(p.pay || 0, p.calls || 0));
  const r = (save.data.chapters[p.id] ||= {});
  r.best = Math.max(r.best || 0, p.pay || 0);
  save.data.stats.shifts++;
  save.data.stats.calls = (save.data.stats.calls || 0) + (p.calls || 0);
  return { ...p, left };
}
