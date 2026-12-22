// The campaign: Halcyon's delivery drones hold the city, and the crew wins it back one district at a time.
//
// Every district keeps a tally of who delivered there: H for the crew, A for Halcyon.  Each dispatch shift adds its
// deliveries to H and the orders Halcyon got (the ones left on the board, the ones its drone beat you to, the ones
// broken on the way, the ones still in the bag or on the board when you walked out) to A, after fading what was there
// before (by half for a full shift's work, by less for a short one), so the share follows how you have been doing
// lately rather than how long you have played, and a shift with nothing delivered can only lose ground.  Out-deliver Halcyon (a share of half or more) and the district's flagship
// comes out for a showdown; beat it and the district is free: its colour comes back, a new courier joins the crew, its
// route tool goes in the kit (src/game/gear.js) and the next district opens.
import { CHAPTERS, CHAPTER_BY_ID } from './chapters.js';
import { TOOLS, TOOL_BY_ID } from './gear.js';

/** The order the districts are won back in (CHAPTERS is kept in the same order). */
export const ORDER = CHAPTERS.map((c) => c.id);
/** The share of a district's deliveries the crew needs before its flagship will race them. */
export const SHOWDOWN_SHARE = 0.5;
/** Where every district starts: Halcyon has nine deliveries in ten. */
const H0 = 1,
  A0 = 9;
/** Who joins the crew when a district is freed. */
export const RECRUIT = { midtown: 'rosa', chelsea: 'kenji', downtown: 'sol', fidi: 'june', uptown: 'nico', harlem: 'imani' };

/** A district's record, filled in for old saves (a district whose boss was beaten before the campaign is free). */
export function district(save, id) {
  const d = save.data;
  let r = d.chapters[id];
  if (!r) r = d.chapters[id] = { stars: 0, best: 0, clears: 0 };
  if (r.H === undefined) {
    r.H = H0;
    r.A = A0;
    r.shifts = 0;
    r.freed = (r.clears || 0) > 0;
  }
  return r;
}

export function share(save, id) {
  const r = district(save, id);
  return r.freed ? 1 : r.H / (r.H + r.A);
}

export function isFreed(save, id) {
  return !!district(save, id).freed;
}

/** The district a shift can be worked in: the first one, and every one after a freed one. */
export function unlocked(save, i) {
  return i === 0 || isFreed(save, ORDER[i - 1]);
}

/** Whether the district's flagship will race you now. */
export function showdownReady(save, id) {
  const r = district(save, id);
  return !r.freed && share(save, id) >= SHOWDOWN_SHARE;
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
/** The held ground deliveries have printed back in colour, over every district: blots [x, z, radius]. */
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
 * How much an order left on the board counts to Halcyon's share: it was never yours, and the board always holds
 * more than one courier can do, so it counts for a quarter of one you dropped.
 */
export const LOST_WEIGHT = 0.25;
/** What a shift's work counts for Halcyon: the board it took, and in full the ones that were yours and went wrong. */
export const against = (t) => t.lost * LOST_WEIGHT + t.late + t.broken + (t.left || 0);

/** Orders settled (yours and Halcyon's, as weighed below) that make a full shift: that much halves the old tally. */
const FULL_SHIFT = 4;
/**
 * Where a district's tally { H, A } would stand after a shift of `got` and `lost` (the dispatch card shows it live).
 * What was there fades with the work done, not with the visit: a shift abandoned at the door barely moves it, and
 * one that delivered nothing never moves it your way.
 */
export function tallied(r, got, lost) {
  const H = r.H ?? H0,
    A = r.A ?? A0,
    k = 1 - 0.5 * Math.min(1, (got + lost) / FULL_SHIFT);
  // never quite all one way: a very good shift cannot make the next bad one free
  const h = Math.max(0.5, H * k + got),
    a = Math.max(0.5, A * k + lost);
  return got <= 0 && h * A > H * a ? { H: h, A: (h * A) / H } : { H: h, A: a };
}

/**
 * Adds a shift's work to a district's tally.  `got` is what the crew delivered; `lost` what Halcyon took (src/game/run.js weighs it:
 * an order left on the board counts a quarter, a late or broken one in full); `ink` the blots its deliveries left.  A share that slips
 * takes the oldest colour with it.  Returns the share before and after, and whether the showdown just opened.
 */
export function recordShift(save, id, got, lost, ink = []) {
  const r = district(save, id),
    before = share(save, id),
    wasReady = showdownReady(save, id);
  if (!r.freed) {
    Object.assign(r, tallied(r, got, lost));
    const old = r.ink || [],
      kept = Math.round(old.length * Math.min(1, share(save, id) / Math.max(before, 0.01)));
    r.ink = [...old.slice(old.length - kept), ...ink].slice(-INK_MAX);
  }
  r.shifts = (r.shifts || 0) + 1;
  return { before, after: share(save, id), opened: !wasReady && showdownReady(save, id) };
}

/** The flagship is down: the district is free.  Returns what that unlocked (its route tool, a recruit, the next district). */
export function free(save, id) {
  const r = district(save, id),
    out = [];
  if (r.freed) return out;
  r.freed = true;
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
