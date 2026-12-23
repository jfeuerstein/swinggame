// Pure logic, no browser: the gesture classifier (src/player/input.js) fed synthetic pointer strokes on a fake
// clock, and the economy's numbers (the kit, the mod pool, the level curve).  Runs in a second.
//   node tools/test/unit.mjs
let fails = 0;
const ok = (cond, name, info) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info) : ''));
  if (!cond) fails++;
};

// ------------------------------------------------------------------ a fake page for the input module
let NOW = 1000;
const timers = [];
globalThis.innerHeight = 844;
globalThis.performance = { now: () => NOW };
globalThis.addEventListener = () => {};
globalThis.setTimeout = (fn, ms) => {
  timers.push({ at: NOW + ms, fn });
  return timers.length;
};
const tick = (ms) => {
  NOW += ms;
  for (const t of timers.splice(0)) {
    if (t.at <= NOW) t.fn();
    else timers.push(t);
  }
};
class FakeEl {
  constructor() {
    this.on = {};
  }
  addEventListener(k, fn) {
    this.on[k] = fn;
  }
  setPointerCapture() {}
}

const { Input } = await import('../../src/player/input.js');
const fresh = () => {
  timers.length = 0;
  const el = new FakeEl();
  return { el, inp: new Input(el) };
};
const ev = (x, y) => ({ pointerId: 1, clientX: x, clientY: y, timeStamp: NOW, target: {}, preventDefault() {} });
/** A stroke: press at the first point, move through the rest `dt` ms apart, optionally lift at the end. */
function stroke(points, dt = 16, lift = true, frames = true) {
  const { el, inp } = fresh();
  el.on.pointerdown(ev(...points[0]));
  for (const p of points.slice(1)) {
    tick(dt);
    el.on.pointermove(ev(...p));
    if (frames) inp.update();
  }
  if (frames) inp.update();
  const held = inp.hold,
    steer = inp.steer;
  if (lift) el.on.pointerup(ev(...points[points.length - 1]));
  return { events: [...inp.events], held, steer, inp, el };
}
const line = (x0, y0, x1, y1, n) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);

{
  const r = stroke(
    [
      [200, 500],
      [201, 501],
    ],
    40,
  );
  ok(r.events.join() === 'tap', 'a quick still press is a tap', r.events);
}
{
  const { el, inp } = fresh();
  el.on.pointerdown(ev(200, 500));
  tick(60);
  inp.update();
  const early = inp.hold;
  tick(40);
  inp.update();
  ok(!early && inp.hold, 'a press becomes a hold after the hold delay (about 85 ms), not before', { early, after: inp.hold });
  tick(200);
  inp.update();
  el.on.pointerup(ev(200, 500));
  ok(!inp.events.includes('tap'), 'lifting a press held a moment is not a tap', inp.events);
  const q = fresh();
  q.el.on.pointerdown(ev(200, 500));
  tick(120);
  q.inp.update();
  q.el.on.pointerup(ev(200, 500));
  ok(q.inp.events.join() === 'cancel,tap', 'a tap that outlived the hold delay takes its line back and still taps', q.inp.events);
}
{
  const r = stroke(line(200, 500, 202, 440, 4), 16);
  ok(r.events.includes('boost') && !r.held, 'a quick upward stroke is a boost, not a hold', r.events);
}
{
  const r = stroke(line(200, 500, 202, 560, 4), 16);
  ok(r.events.includes('dive'), 'a quick downward stroke is a dive', r.events);
}
{
  const r = stroke(line(200, 500, 280, 504, 5), 18, true, false);
  ok(r.events.includes('trickR') && !r.events.includes('tap'), 'a quick sideways stroke that lifts while moving is a trick to that side', r.events);
  const l = stroke(line(200, 500, 120, 497, 5), 18, true, false);
  ok(l.events.includes('trickL'), '...and to the left', l.events);
}
{
  // drag sideways and settle: steering, then a lift that has stopped moving is no trick
  const pts = [...line(200, 500, 250, 502, 6), ...Array(12).fill([250, 502])];
  const r = stroke(pts, 30);
  ok(r.held && r.steer > 0.4 && !r.events.some((e) => e.startsWith('trick')), 'a slow sideways drag steers and is never a trick', {
    steer: +r.steer.toFixed(2),
    events: r.events,
  });
}
{
  // already holding: a sharp vertical flick still boosts
  const { el, inp } = fresh();
  el.on.pointerdown(ev(200, 500));
  tick(120);
  inp.update();
  for (const p of line(200, 500, 201, 430, 4)) {
    tick(14);
    el.on.pointermove(ev(...p));
  }
  ok(inp.hold === true && inp.events.includes('boost'), 'a sharp flick up while holding boosts', inp.events);
}
{
  // a short wobble during a hold is not a flick
  const { el, inp } = fresh();
  el.on.pointerdown(ev(200, 500));
  tick(120);
  inp.update();
  for (const p of line(200, 500, 204, 520, 6)) {
    tick(30);
    el.on.pointermove(ev(...p));
  }
  ok(!inp.events.length, 'a slow small wobble while holding fires nothing', inp.events);
}
{
  // the home-indicator strip belongs to the system
  const { el, inp } = fresh();
  el.on.pointerdown(ev(200, 840));
  tick(150);
  inp.update();
  ok(!inp.hold && !inp.touch, 'a press in the home-indicator strip is ignored', { hold: inp.hold });
}

// ------------------------------------------------------------------ economy
const gear = await import('../../src/game/gear.js');
const mods = await import('../../src/game/mods.js');
const { xpForLevel } = await import('../../src/game/chapters.js');

// the kit: six route tools, one for each district, owned once it is free and always on (src/game/gear.js)
{
  const { CHAPTERS } = await import('../../src/game/chapters.js');
  ok(
    gear.TOOLS.length === 6 && new Set(gear.TOOLS.map((t) => t.district)).size === 6,
    'the kit holds six tools, one for each district',
    gear.TOOLS.map((t) => t.id + ':' + t.district),
  );
  ok(
    CHAPTERS.every((ch) => gear.TOOL_BY_ID[ch.reward] && gear.TOOL_BY_ID[ch.reward].district === ch.id),
    "freeing a district hands over that district's own tool",
    CHAPTERS.map((ch) => ch.id + ':' + ch.reward),
  );
  ok(
    gear.TOOLS.every((t) => !('level' in t) && !('slot' in t) && !('cost' in t) && typeof t.desc === 'string'),
    'tools have no levels, slots or prices: a tool is either in the kit or not',
  );
  // the same base the hero starts from (src/player/player.js BASE_STATS)
  const base = () => ({ tether: 98.4, doubleJump: 0, dashCharges: 1, glide: 0, zipRange: 95, reel: 1 });
  const kit = (id) => {
    const s = base();
    gear.TOOL_BY_ID[id].apply(s, mods.baseRunMods());
    return s;
  };
  ok(kit('g_long').tether >= 104 && kit('g_long').tether < 110, 'the Long Line takes the 98 m tether to a supertall roof', +kit('g_long').tether.toFixed(1));
  ok(
    kit('b_spring').doubleJump === 1 && kit('b_rocket').dashCharges === 2 && kit('b_gecko').grip === 1 && kit('x_wing').glide === 1,
    'Coil Springs add a mid-air jump, Rocket Heels a boost, Gecko Soles grip and the Wingsuit a glide',
  );
  ok(kit('g_winch').reel === 1.5 && Math.abs(kit('g_winch').zipRange - 95 * 1.3) < 1e-9, 'the Winch Reel reels half as fast again and zips a third further', {
    reel: kit('g_winch').reel,
    zip: +kit('g_winch').zipRange.toFixed(1),
  });
  // a mod the kit already gives never comes up in a draft
  const kitted = { ...base(), glide: 1 },
    pool = mods.modPool(99, kitted).map((m) => m.id),
    bare = mods.modPool(99, base()).map((m) => m.id);
  ok(bare.includes('wingsuit') && !pool.includes('wingsuit'), 'the wingsuit mod drops out of the draft once the kit grants it');
  ok(mods.MODS.length === 21 && mods.MODS.every((m) => m.desc && m.max >= 1), 'there are twenty-one run mods', mods.MODS.length);
  // every mod goes with another, and once one is held one of the three on offer always goes with it
  const lone = mods.MODS.filter((m) => !mods.MODS.some((o) => o.id !== m.id && mods.goesWith(m.id, o.id))).map((m) => m.id),
    ids = Object.values(mods.BUILDS).flat();
  ok(!lone.length && ids.every((id) => mods.MOD_BY_ID[id]), 'every mod goes with some other', { lone, unknown: ids.filter((id) => !mods.MOD_BY_ID[id]) });
  let fits = 0,
    sets = 0,
    first = 0;
  let seed = 5;
  const dr = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const m of mods.MODS)
    for (let i = 0; i < 20; i++) {
      const three = mods.rollDraft(dr, 30, { [m.id]: 1 });
      sets++;
      fits += three.length === 3 && new Set(three.map((o) => o.id)).size === 3 && three.some((o) => mods.goesWith(o.id, m.id));
      first += mods.goesWith(three[0].id, m.id);
    }
  ok(fits === sets && first < sets * 0.75, 'a draft always has one that goes with what is held, and not always in the same place', { fits, sets, first });
}
{
  const ids = new Set(mods.MODS.map((m) => m.id)),
    unlock = Object.keys(mods.MOD_UNLOCK_LEVEL);
  const won = Object.keys(mods.MOD_FROM);
  ok(
    [...unlock, ...won].every((id) => ids.has(id)) && [...ids].every((id) => !mods.MOD_UNLOCK_LEVEL[id] !== !mods.MOD_FROM[id]),
    'every mod comes with a level or is won in a district, and never both',
    { mods: ids.size, levels: unlock.length, won: won.length },
  );
  const at = Object.values(mods.MOD_FROM);
  ok(
    new Set(at.filter((q) => !q[1]).map((q) => q[0])).size === 6 && new Set(at.filter((q) => q[1]).map((q) => q[0])).size === 6 && at.length === 12,
    'every district has a mod that comes with freeing it, and one to be won in a rematch',
    mods.MOD_FROM,
  );
  ok(
    Object.keys(mods.MOD_FROM).every((id) => mods.MOD_ONCE[id] > 1),
    'a save that had a mod by its level keeps it',
    mods.MOD_ONCE,
  );
  const has = mods.modPool(20, null, new Set(['meteor'])).map((m) => m.id);
  ok(has.includes('meteor') && !has.includes('pocket') && has.includes('special'), 'the ones won are the ones dealt', has);
  const lv1 = mods.modPool(1);
  ok(
    lv1.length >= 6,
    'a new courier has enough mods for real choices in a draft',
    lv1.map((m) => m.id),
  );
  const flat = mods.MODS.filter((m) => /^\+\d+% /.test(m.desc) || /^\+\d+% [a-z ]+\.$/.test(m.desc));
  ok(
    !flat.length,
    'no mod is a bare percentage',
    flat.map((m) => m.id),
  );
  let rnd = 1;
  const r = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  let distinct = true;
  for (let i = 0; i < 200; i++) {
    const d = mods.rollDraft(r, 1 + (i % 14), {}, 3);
    if (new Set(d.map((m) => m.id)).size !== d.length || d.length !== 3) distinct = false;
  }
  ok(distinct, 'a draft always offers three different mods at every level');
}
{
  let rising = true;
  for (let l = 1; l < 30; l++) if (!(xpForLevel(l + 1) > xpForLevel(l))) rising = false;
  ok(rising, 'each courier level needs more XP than the last', [1, 2, 5, 10, 20].map(xpForLevel));
}

// ------------------------------------------------------------------ packages: how each changes the swing (src/game/packages.js)
const pk = await import('../../src/game/packages.js');
const camp = await import('../../src/game/campaign.js');
{
  // rain moves over one open district at a time, once there is the grip for it
  const save = (n) => ({
      data: { chapters: Object.fromEntries(camp.ORDER.slice(0, n).map((id) => [id, { got: 0, freed: true, rank: 0 }])), stats: { shifts: 0 } },
    }),
    over = (n) => {
      const s = save(n);
      return Array.from({ length: 24 }, (_, k) => ((s.data.stats.shifts = k), camp.rainOver(s)));
    };
  ok(
    over(2).every((id) => id === null),
    'it rains on nobody without the grip for it',
  );
  for (const n of [3, 4, 5, 6]) {
    const r = over(n),
      at = new Set(r.filter(Boolean)),
      open = camp.ORDER.slice(0, Math.min(6, n + 1)).filter((id) => id !== 'uptown');
    ok(
      open.every((id) => at.has(id)) && at.size === open.length && r.includes(null) && r.every((id, k) => !id || id !== r[k + 1]),
      'with ' + n + ' districts free the rain gets to every open one, moves on each shift, and some days it is dry',
      r.slice(0, 8),
    );
  }
}
{
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // every package asks for one thing, and pays more for as much of it as it gets, up to its most
  ok(
    pk.PACKAGE_IDS.every((t) => pk.ASKS[pk.PACKAGES[t].ask] && pk.PACKAGES[t].desc) &&
      new Set(pk.PACKAGE_IDS.map((t) => pk.PACKAGES[t].ask)).size === pk.PACKAGE_IDS.length,
    'every kind of package asks for something of its own',
    pk.PACKAGE_IDS.length,
  );
  const box = new pk.Parcel('parcel'),
    first = box.did('trick');
  for (let i = 0; i < 20; i++) box.did('trick');
  ok(
    first > 0 && box.did('trick') === 0 && box.done === 1 && Math.abs(box.worth - 1.5) < 1e-9 && box.did('perfect') === 0,
    'tricks build a parcel’s bonus, to half as much again, and nothing else does',
    {
      first,
      worth: box.worth,
    },
  );
  const cup = new pk.Parcel('coffee');
  for (let i = 0; i < 4; i++) cup.did('perfect');
  ok(cup.bonus > 0.2 && cup.bonus < 0.5 && cup.did('trick') === 0, 'a coffee tray wants perfect releases', +cup.bonus.toFixed(3));
  const twice = new pk.Parcel('parcel', { asks: 1 });
  for (let i = 0; i < 20; i++) twice.did('trick');
  ok(Math.abs(twice.worth - 2) < 1e-9, 'Special Handling doubles what a package asks for', twice.worth);
  // landings: a soft landing is free, a hard one costs, a roll soaks most of it
  const hard = new pk.Parcel('fragile').land(25, false),
    rolled = new pk.Parcel('fragile').land(25, true),
    soft = new pk.Parcel('fragile').land(10, false);
  ok(soft === 0 && hard > 0.15 && rolled < hard * 0.4, 'a hard landing cracks glass, a roll mostly saves it', {
    soft,
    hard: +hard.toFixed(2),
    rolled: +rolled.toFixed(2),
  });
  // coffee: an ordinary swing (line tension about three g) keeps it; whipping short lines round spills it
  const fly = (loads, mods = {}) => {
    const c = new pk.Parcel('coffee', mods);
    for (let t = 0; t < 10; t += 1 / 60) c.update(1 / 60, { mode: 'swing', load: loads(t), gForce: 1 });
    return 1 - c.cond;
  };
  const smooth = fly((t) => 2.6 + 1.2 * Math.max(0, Math.sin(t * 2.4))); // peaks at 3.8 g
  const rough = fly((t) => 3 + 3.4 * Math.max(0, Math.sin(t * 2.4))); // peaks at 6.4 g
  ok(smooth < 0.01 && rough > 0.15 && rough < 0.9, 'coffee survives ten seconds of round arcs and spills on hard whips', {
    smooth: +smooth.toFixed(3),
    rough: +rough.toFixed(2),
  });
  // hot food: every line caught out of a dive adds to it, three of them are all it takes, and nothing else does
  const hot = new pk.Parcel('hot'),
    cold = hot.worth;
  hot.did('perfect');
  hot.did('dive');
  const once = hot.worth;
  for (let i = 0; i < 4; i++) hot.did('dive');
  ok(cold === 1 && once > 1.1 && once < 1.25 && hot.worth === 1.5, 'hot food pays for every dive caught', { cold, once, all: hot.worth });
  // the bag: bulky wins over balloons, and no tricks with a box in it
  const bag = (...t) => t.map((type) => ({ parcel: new pk.Parcel(type) }));
  const bp = pk.bagCarry(bag('bulky', 'parcel')),
    bl = pk.bagCarry(bag('balloons', 'parcel'));
  ok(bp.g > 1 && !bp.tricks && bl.g < 1 && bl.wind > 2, 'a box sinks the bag; balloons float a light one', { bp, bl });
  // combos: balloons carry a box (the Lift), a box pads glass, two of a kind pay more
  const lift = bag('balloons', 'bulky'),
    lc = pk.bagCarry(lift);
  ok(lc.g === 1 && lc.air === 1 && lc.tricks && pk.bagSpeed(lift) === 1, 'balloons and a box together fly like an empty bag (Lift)', lc);
  const padBag = bag('bulky', 'fragile');
  pk.applyCombos(padBag);
  const padded = padBag[1].parcel.knock(1),
    bare = new pk.Parcel('fragile').knock(1);
  ok(padded < bare * 0.65, 'a box pads the glass', { padded, bare });
  const ids = (b) => pk.bagCombos(b).map((c) => c.id);
  ok(
    ids(bag('hot', 'hot')).includes('pair') && !ids(bag('hot', 'parcel')).length,
    'two of a kind make a pair; a mixed bag makes nothing',
    ids(bag('hot', 'hot')),
  );
  // the districts' own packages
  const show = (t) => {
    const k = new pk.Parcel('tickets');
    k.deadline = 20;
    for (let i = 0; i < t; i++) k.update(1, null);
    k.arrive(1);
    return k.worth;
  };
  ok(show(19) === 1.5 && show(22) === 1, 'curtain tickets pay the bonus before the curtain and their price after it', [show(19), show(22)]);
  const flown = (type, pos, speed, secs = 6) => {
    const k = new pk.Parcel(type);
    for (let t = 0; t < secs; t++) k.update(1, { mode: 'swing', pos: { y: pos }, speed, load: 2 });
    return +k.bonus.toFixed(2);
  };
  ok(flown('canvas', 40, 40) > 0.3 && flown('canvas', 40, 20) === 0, 'wet paint dries in a fast wind', [flown('canvas', 40, 40), flown('canvas', 40, 20)]);
  ok(flown('bouquet', 20, 25) > 0.3 && flown('bouquet', 90, 25) === 0, 'a bouquet wants a low line', [flown('bouquet', 20, 25), flown('bouquet', 90, 25)]);
  ok(flown('balloons', 90, 25) > 0.3 && flown('balloons', 20, 25) === 0, 'balloons want a high one', [flown('balloons', 90, 25), flown('balloons', 20, 25)]);
  const pz = new pk.Parcel('pizza');
  for (let t = 0; t < 30; t++) pz.update(1, { speed: 22 });
  const moving = pz.worth;
  for (let t = 0; t < 10; t++) pz.update(1, { speed: 0 });
  ok(moving === 1.5 && pz.worth === 1, 'a pizza keeps its bonus while the courier keeps moving and loses it standing about', { moving, stopped: pz.worth });
  const bidClean = new pk.Parcel('bid'),
    bidDirty = new pk.Parcel('bid');
  for (let i = 0; i < 4; i++) bidDirty.update(1, { mode: 'ground', onRoof: false, pos: { y: 0.5 }, speed: 3 });
  ok(bidClean.worth === 1.5 && bidDirty.worth === 1 && bidDirty.lost, 'a sealed bid pays a premium until it touches the street', {
    clean: bidClean.worth,
    dirty: bidDirty.worth,
  });
  const glass = new pk.Parcel('fragile');
  glass.update(0.5, null);
  glass.land(3, false); // stepping off the roof it was picked up on
  const stepped = glass.worth;
  glass.update(2, null);
  glass.land(3, false);
  ok(stepped === 1.5 && glass.worth === 1, 'glass pays more until the first landing', { stepped, landed: glass.worth });
  const ex = new pk.Parcel('express'),
    ex2 = new pk.Parcel('express');
  ex.arrive(pk.CLEAR + 0.1);
  ex2.arrive(pk.CLEAR - 0.1);
  ok(ex.worth === 1.5 && ex2.worth === 1, 'express papers pay for a clear win', [ex.worth, ex2.worth]);
  const cat = new pk.Parcel('cat');
  cat.did('wallrun');
  ok(cat.bonus > 0 && cat.land(10, false) === 0 && cat.land(26, false) > 0.15 && !cat.broken, 'a cat likes a climb and not a hard landing', {
    cond: +cat.cond.toFixed(2),
  });
  // each district brings its own kind, on top of what the earlier ones brought
  const pools = camp.ORDER.map((id) => pk.packagePool(id, camp.ORDER));
  ok(
    pools.every(
      (pl, i) =>
        Object.keys(pl).length === i + 4 - (i >= 2 ? 1 : 0) &&
        pl[pk.DISTRICT_PACKAGE[camp.ORDER[i]]] === Math.max(...Object.values(pl)) &&
        pl.parcel < pl[pk.DISTRICT_PACKAGE[camp.ORDER[i]]] &&
        pl[pk.DISTRICT_SPECIAL[camp.ORDER[i]]] > 0,
    ) && pools.every((pl, i) => pools.every((q, j) => j === i || !q[pk.DISTRICT_SPECIAL[camp.ORDER[i]]])),
    'each district adds its own package to the mix, weighted most, plus one only it hands out',
    pools.map((pl) => Object.keys(pl).join('+')),
  );
}

// ------------------------------------------------------------------ customers and regulars (src/game/customers.js)
{
  const cu = await import('../../src/game/customers.js');
  ok(
    pk.PACKAGE_IDS.every((t) => cu.NOTES[t] && cu.NOTES[t].length),
    'every kind of package has customer notes',
    pk.PACKAGE_IDS.filter((t) => !cu.NOTES[t]),
  );
  const per = {};
  for (const r of Object.values(cu.REGULARS)) per[r.district] = (per[r.district] || 0) + (r.beats.length === 4 ? 1 : 0);
  ok(
    camp.ORDER.every((id) => per[id] === 2),
    'two regulars a district, four lines each',
    per,
  );
  const always = () => 0;
  const first = cu.pickRegular('midtown', {}, false, always);
  ok(first && first.beat === 0 && cu.REGULARS[first.id].district === 'midtown', 'a regular turns up with their first line', first);
  const three = { dolores: 3, benny: 3 };
  ok(
    !cu.pickRegular('midtown', three, false, always) && cu.pickRegular('midtown', three, true, always)?.last,
    'the last line waits for the district to be free',
  );
  ok(cu.pickRegular('midtown', {}, false, always, ['dolores'])?.id === 'benny', 'a regular with an order out is not asked again');
  ok(!cu.pickRegular('midtown', {}, false, () => 0.9), 'most orders are one-offs');
}

// ------------------------------------------------------------------ keepsakes (src/game/keepsakes.js) and raids (campaign.js)
{
  const cu = await import('../../src/game/customers.js'),
    kp = await import('../../src/game/keepsakes.js');
  const all = [...kp.CHARMS, ...kp.LINES];
  ok(
    Object.keys(cu.REGULARS).every((id) => kp.KEEP_OF[id]) && new Set(all.map((k) => k.id)).size === all.length && all.every((k) => k.price > 0),
    'every regular has a keepsake to give, and tips buy any of them',
    all.length,
  );
  ok(new Set(kp.CHARMS.map((c) => cu.REGULARS[c.from].district)).size === 6 && kp.CHARMS.length === 6, 'one charm a district');
  // a charm gives and takes: each changes at least two things, in opposite directions for the courier
  const base = () => ({ sweet: 0, releaseBoost: 3, bag: 2, tether: 98.4, dashCooldown: 3.2 });
  const both = kp.CHARMS.filter((c) => {
    const s = base(),
      m = mods.baseRunMods();
    c.apply(s, m);
    const s0 = base(),
      m0 = mods.baseRunMods();
    return Object.keys(s).filter((k) => s[k] !== s0[k]).length + Object.keys(m).filter((k) => m[k] !== m0[k]).length >= 2 && c.plus && c.minus;
  });
  ok(both.length === 6, 'every charm gives something and takes something', both.length);

  const sv = { data: { chapters: {}, suits: {}, stats: {} } },
    [a, b, c] = camp.ORDER;
  let k = 0;
  const place = (id, taken) => [k++ * 500, taken.length, 250];
  const tick = (id) => camp.tickRaid(sv, id, place, () => 0);
  camp.free(sv, a);
  ok([1, 2, 3, 4, 5].every(() => !tick(b)) && !camp.raid(sv), 'no raids while only one district is free');
  camp.free(sv, b);
  sv.data.calm = 0;
  const seen = [tick(c), tick(c), tick(c)];
  ok(
    !seen[0] && !seen[1] && seen[2]?.began && camp.raid(sv).stains.length === camp.RAID.stains,
    'after three quiet shifts Halcyon comes back for a free district',
    seen,
  );
  const id = camp.raid(sv).id;
  ok(!tick(id) && camp.raid(sv).stains.length === 3, 'a raid does not grow while it is being answered');
  for (let i = 0; i < 9; i++) tick(c);
  ok(
    camp.raid(sv).stains.length === camp.RAID.most && camp.isFreed(sv, id),
    'left alone it spreads, to a limit, and takes nothing for good',
    camp.raid(sv).stains.length,
  );
  const left = [];
  while (camp.raid(sv)) left.push(camp.washStain(sv, camp.raid(sv).stains[0][0], camp.raid(sv).stains[0][1]));
  ok(
    left.length === camp.RAID.most && left[left.length - 1] === 0 && !camp.raid(sv) && sv.data.stats.raids === 1,
    'a delivery washes out a stain, and the last ends the raid',
    left,
  );
  ok(!tick(c), 'and then there is peace for a while');
}

// ------------------------------------------------------------------ the campaign: share, showdown, freeing (src/game/campaign.js)
{
  const fake = () => {
    return { data: { chapters: {}, suits: { tobi: 1 } } };
  };
  const sv = fake(),
    id = camp.ORDER[0];
  ok(camp.share(sv, id) === 0 && !camp.showdownReady(sv, id), 'a district starts with nothing delivered');
  ok(camp.unlocked(sv, 0) && !camp.unlocked(sv, 1), 'only the first district is open at the start');
  // every delivery counts for good: the flagship comes out at the district's number, whoever makes them and however slowly
  const n = camp.need(id),
    a = camp.recordShift(sv, id, 5),
    b = camp.recordShift(sv, id, 0),
    c = camp.recordShift(sv, id, n - 5);
  ok(
    a.after === 5 && !a.opened && b.after === 5 && c.opened && c.after === n && camp.showdownReady(sv, id),
    'deliveries add up, a shift with none takes nothing away, and enough of them open the showdown',
    { a, b, c },
  );
  ok(!camp.recordShift(sv, id, 3).opened && camp.showdownReady(sv, id) && camp.share(sv, id) === 1, 'it opens once, and stays open');
  ok(
    camp.NEED.length === camp.ORDER.length && camp.NEED.every((v, i) => !i || v > camp.NEED[i - 1]) && camp.NEED[0] <= 10,
    'each district asks for more than the last, and the first for two good shifts',
    camp.NEED,
  );
  // a save from when a district was a share of its deliveries keeps the ground it had
  const half = { data: { chapters: { [id]: { H: 5, A: 5, stars: 2, best: 900, clears: 0 } }, suits: {} } },
    none = { data: { chapters: { [id]: { H: 1, A: 9, stars: 0, best: 0, clears: 0 } }, suits: {} } },
    won = { data: { chapters: { [id]: { H: 9, A: 1, stars: 3, best: 900, clears: 1 } }, suits: {} } };
  ok(
    camp.showdownReady(half, id) &&
      camp.district(none, id).got === 0 &&
      camp.isFreed(won, id) &&
      half.data.chapters[id].best === 900 &&
      half.data.chapters[id].H === undefined,
    'an old save keeps how far along each district was',
    [camp.district(half, id).got, camp.district(none, id).got],
  );
  // (three more than it asked for had been handed over by then: they go toward the next time)
  const un = camp.free(sv, id);
  ok(
    camp.isFreed(sv, id) && camp.district(sv, id).got === 3 && camp.unlocked(sv, 1) && sv.data.suits[camp.RECRUIT[id]] === 1,
    'beating the flagship frees the district, opens the next and a courier joins',
    un,
  );
  ok(
    un.some((u) => u.type === 'gear' && u.gear.district === id) && camp.hasTool(sv, gear.TOOLS.find((t) => t.district === id).id),
    'its tool goes in the kit',
    un.map((u) => u.type + (u.gear ? ':' + u.gear.id : '')),
  );
  ok(
    camp.ownedTools(sv).length === 1 && !camp.hasTool(sv, gear.TOOLS.find((t) => t.district === camp.ORDER[1]).id) && !camp.hasTool(sv, 'nope'),
    'the kit holds only the tools of the districts that are free',
    camp.ownedTools(sv).map((t) => t.id),
  );
  ok(camp.free(sv, id).length === 0 && sv.data.chapters[id].clears === 1, 'a district is only freed once');
  // a free district goes on counting: its flagship comes back, and every time it is beaten the district is worth more
  camp.recordShift(sv, id, camp.AGAIN - 1 - camp.district(sv, id).got);
  const early = camp.showdownReady(sv, id),
    back = camp.recordShift(sv, id, 1),
    due = camp.showdownReady(sv, id),
    rank = camp.raise(sv, id);
  ok(
    !early && back.opened && back.need === camp.AGAIN && due && rank === 1 && camp.share(sv, id) === 0 && !camp.showdownReady(sv, id) && camp.isFreed(sv, id),
    'a free district’s flagship comes back after enough deliveries, and beating it again is a rank',
    { early, back, due, rank },
  );
  for (let i = 0; i < 40; i++) camp.recordShift(sv, id, camp.AGAIN), camp.showdownReady(sv, id) && camp.raise(sv, id);
  ok(
    camp.district(sv, id).rank === 41 &&
      camp.ranked('Midtown', 0) === 'Midtown' &&
      camp.ranked('Midtown', 2) === 'Midtown III' &&
      camp.ranked('Midtown', 8) === 'Midtown IX' &&
      camp.ranked('Midtown', 41) === 'Midtown XLII',
    'there is always another rank, and every one has a name',
    [camp.district(sv, id).rank, camp.ranked('Midtown', 41)],
  );
  const long = { data: { chapters: { [id]: { stars: 3, best: 900, clears: 1, got: 41, freed: true } }, suits: {} } };
  ok(
    !camp.showdownReady(long, id) && camp.district(long, id).rank === 0 && camp.district(long, id).got === 0,
    'a save from before the ranks starts counting toward the first',
    long.data.chapters[id],
  );
  ok(camp.frontline(sv) === camp.ORDER[1] && camp.heldIds(sv).length === camp.ORDER.length - 1, 'the front line moves on');
  // an old save that beat a boss before the campaign existed: that district counts as free
  const old = fake();
  old.data.chapters[camp.ORDER[2]] = { stars: 3, best: 9000, clears: 2 };
  ok(camp.isFreed(old, camp.ORDER[2]) && !camp.isFreed(old, camp.ORDER[0]), 'old saves keep the districts they cleared');
  ok(
    camp
      .ownedTools(old)
      .map((t) => t.district)
      .join() === camp.ORDER[2],
    'and the tools that come with them',
    camp.ownedTools(old).map((t) => t.id),
  );
}

// ------------------------------------------------------------------ the buildings' lot data (assets/data/city.bin v2, shops.json)
{
  const fs = await import('node:fs');
  const { CityData } = await import('../../src/world/citydata.js');
  const { STORE, D } = await import('../../src/world/buildinglook.js').catch(() => ({}));
  const buf = fs.readFileSync(new URL('../../assets/data/city.bin', import.meta.url));
  const city = new CityData(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const shops = JSON.parse(fs.readFileSync(new URL('../../assets/data/shops.json', import.meta.url), 'utf8'));
  const lots = fs.readFileSync(new URL('../lots.py', import.meta.url), 'utf8');
  const cats = JSON.parse(
    lots
      .match(/^CATS = (\[[^\]]*\])/m)[1]
      .replace(/'/g, '"')
      .replace(/\s+/g, ' '),
  );
  ok(JSON.stringify(cats) === JSON.stringify(shops.cats), 'the game reads the same storefront kinds the builder writes');
  ok(
    ['vacant', 'lobby', 'office', 'stoop', 'worship'].every((k, i) => shops.cats[27 + i] === k),
    'the shader knows the vacant shops and the doors by number',
    shops.cats.slice(27, 32),
  );
  const n = { prisms: city.prisms.length, known: 0, spans: 0, stores: 0, escapes: 0, tanks: 0, floors: 0 };
  let badSpan = 0,
    badWord = 0;
  for (const p of city.prisms) {
    if (p.cls) n.known++;
    if (p.feat & 1) n.escapes++;
    if (p.feat & 2) n.tanks++;
    if (p.floorH > 0) n.floors++;
    if (!p.spans) continue;
    for (let j = 0; j < p.spans.length; j += 6) {
      n.spans++;
      const [e, cat, word, , u0, u1] = p.spans.slice(j, j + 6);
      if (STORE && STORE(cat)) n.stores++;
      if (e >= p.n || cat >= shops.cats.length || !(u1 > u0)) badSpan++;
      if (word >= shops.words.length) badWord++;
    }
  }
  ok(
    n.known > 40000 && n.spans > 50000 && n.stores > 30000 && n.escapes > 5000 && n.tanks > 3000 && n.floors > 30000,
    'the buildings carry their lot data and storefronts',
    n,
  );
  ok(badSpan === 0 && badWord === 0, 'every storefront span lies on its building and names a known kind and word', { badSpan, badWord });
  ok(!D || (D.ESCAPE === 1 && D.TANK === 2 && D.AC === 4 && D.LOFT === 8 && D.ROW === 16), 'the look reads the same feature bits the builder writes');
}

// ------------------------------------------------------------------ the street furniture and activity (assets/data/street.bin)
{
  const fs = await import('node:fs');
  const { parseStreet } = await import('../../src/world/streetdata.js');
  const py = fs.readFileSync(new URL('../build_street.py', import.meta.url), 'utf8');
  const kinds = JSON.parse(
    py
      .match(/^KINDS = (\[[^\]]*\])/m)[1]
      .replace(/'/g, '"')
      .replace(/\s+/g, ' '),
  );
  const buf = fs.readFileSync(new URL('../../assets/data/street.bin', import.meta.url));
  const D = parseStreet(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  ok(JSON.stringify(kinds) === JSON.stringify(D.kinds), 'the game reads the same fixture kinds the builder writes');
  const c = D.counts;
  ok(
    c.lamp > 15000 &&
      c.signal > 4000 &&
      c.hydrant > 10000 &&
      c.subway > 400 &&
      c.bussign > 1500 &&
      c.shelter > 500 &&
      c.dock > 2000 &&
      c.shed > 5000 &&
      c.cafe > 1000,
    'the fixtures cover the island',
    c,
  );
  let far = 0;
  for (let i = 0; i < D.n; i++) if (Math.abs(D.x[i]) > 9000 || Math.abs(D.z[i]) > 20000 || D.kind[i] >= D.kinds.length) far++;
  ok(far === 0, 'every fixture is on the island and of a known kind', far);
  // Times Square is busier than Stuyvesant Town
  const at = (lat, lon) => {
    const e = (lon + 73.985664) * 84334.11122789941,
      nn = (lat - 40.748441) * 110574,
      r = (29 * Math.PI) / 180;
    const x = e * Math.cos(r) - nn * Math.sin(r),
      z = -(e * Math.sin(r) + nn * Math.cos(r));
    let a = 0;
    for (let k = 0; k < 16; k++) a += D.activityAt(x + Math.cos(k * 0.39) * 80, z + Math.sin(k * 0.39) * 80);
    return a / 16;
  };
  const busy = at(40.758, -73.9855),
    quiet = at(40.732, -73.9775);
  ok(busy > quiet * 2.5 && busy <= 1, 'the crowds follow the busy blocks', { busy: +busy.toFixed(2), quiet: +quiet.toFixed(2) });
  ok(D.bus.size > 1000, 'the buses have their streets', D.bus.size);
}

// ------------------------------------------------------------------ the ground plan (assets/data/ground.bin)
{
  const fs = await import('node:fs');
  const { parseGround, KINDS, PROPS, RUNS } = await import('../../src/world/groundplan.js');
  const py = fs.readFileSync(new URL('../build_ground.py', import.meta.url), 'utf8');
  const list = (name) =>
    JSON.parse(
      py
        .match(new RegExp('^' + name + ' = (\\[[^\\]]*\\])', 'm'))[1]
        .replace(/'/g, '"')
        .replace(/\s+/g, ' '),
    );
  ok(JSON.stringify(list('KINDS')) === JSON.stringify(KINDS), 'the game reads the same ground kinds the builder writes');
  ok(JSON.stringify(list('PROPS')) === JSON.stringify(PROPS), 'the game reads the same furniture kits the builder places');
  ok(JSON.stringify(list('RUNS')) === JSON.stringify(RUNS), 'the game reads the same fence runs the builder lays');
  const buf = fs.readFileSync(new URL('../../assets/data/ground.bin', import.meta.url));
  const plan = parseGround(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const n = { shapes: 0, trees: 0, props: 0, runs: 0 },
    kinds = new Set();
  let bad = 0;
  for (const t of plan.tiles) {
    n.shapes += t.shapes.length;
    n.trees += t.trees.length / 5;
    n.props += t.props.length / 6;
    n.runs += t.runs.length / 5;
    for (const s of t.shapes) {
      kinds.add(KINDS[s.kind]);
      // every vertex inside (or on the edge of) its tile
      for (const r of s.rings)
        for (let i = 0; i < r.length; i += 2)
          if (r[i] < t.x0 - 0.1 || r[i] > t.x0 + plan.tile + 0.1 || r[i + 1] < t.z0 - 0.1 || r[i + 1] > t.z0 + plan.tile + 0.1) bad++;
    }
  }
  ok(n.shapes > 15000 && n.trees > 80000 && n.props > 30000 && n.runs > 5000, 'the plan holds the whole island', n);
  ok(
    ['lawn', 'path', 'water', 'court', 'tennis', 'ballfield', 'plaza', 'parking', 'pier', 'yard'].every((k) => kinds.has(k)),
    'every main kind of ground is surveyed',
    [...kinds],
  );
  ok(bad === 0, 'every shape is cut to its tile', bad);
}

process.exit(fails ? 1 : 0);
