// The campaign: Halcyon's delivery drones hold the city, and the crew wins it back one district at a time.
//
// Every district keeps a tally of who delivered there: H for the crew, A for Halcyon.  Each dispatch shift adds its
// deliveries to H and the orders Halcyon got (the ones left on the board, the ones its drone beat you to, the ones
// broken on the way) to A, after halving what was there before, so the share follows how you have been doing lately
// rather than how long you have played.  Out-deliver Halcyon (a share of half or more) and the district's flagship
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

/** The districts Halcyon still holds (for the city's look: src/world/media.js). */
export function heldIds(save) {
  return ORDER.filter((id) => !isFreed(save, id));
}

/** The district being fought for now: the first one not yet free (null once the whole city is). */
export function frontline(save) {
  return ORDER.find((id) => !isFreed(save, id)) || null;
}

/**
 * Adds a shift's work to a district's tally.  `got` is what the crew delivered; `lost` what Halcyon took (src/game/run.js weighs it:
 * an order left on the board counts a quarter, a late or broken one in full).  Returns the share before and after, and whether the showdown just opened.
 */
export function recordShift(save, id, got, lost) {
  const r = district(save, id),
    before = share(save, id),
    wasReady = showdownReady(save, id);
  if (!r.freed) {
    r.H = r.H * 0.5 + got;
    r.A = r.A * 0.5 + lost;
    // never quite all one way: a very good shift cannot make the next bad one free
    r.H = Math.max(0.5, r.H);
    r.A = Math.max(0.5, r.A);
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
