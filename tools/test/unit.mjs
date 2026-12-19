// Pure logic, no browser: the gesture classifier (src/player/input.js) fed synthetic pointer strokes on a fake
// clock, and the economy's numbers (gear levels and prices, the mod pool, the level curve).  Runs in a second.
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

ok(gear.MAX_GEAR_LEVEL === 3, 'gear has three levels', gear.MAX_GEAR_LEVEL);
{
  let total = 0,
    rising = true;
  for (const it of gear.GEAR) {
    let prev = 0;
    for (let l = 1; l < gear.MAX_GEAR_LEVEL; l++) {
      const c = gear.upgradeCost(it, l);
      total += c;
      if (c <= prev) rising = false;
      prev = c;
    }
  }
  ok(rising, 'each gear level costs more than the one before');
  ok(total > 5000 && total < 25000, 'maxing every piece of gear costs a few weeks of tips, not 130,000', total);
}
{
  // the top level adds at most about a fifth to any movement stat
  const base = {
    tether: 1,
    runSpeed: 1,
    climbSpeed: 1,
    swingAccel: 1,
    swingSpeed: 30,
    jump: 1,
    dashPower: 1,
    airControl: 1,
    zipRange: 1,
    strikeRange: 1,
    magnet: 1,
    maxHp: 100,
    armor: 0,
    doubleJump: 0,
    dashCharges: 1,
    strikeDamage: 1,
    glide: 0,
  };
  let worst = ['', 0];
  for (const it of gear.GEAR) {
    const s = { ...base },
      m = mods.baseRunMods();
    gear.applyGear(it, s, m, gear.MAX_GEAR_LEVEL);
    for (const k of ['tether', 'runSpeed', 'climbSpeed', 'swingAccel', 'jump', 'dashPower', 'airControl'])
      if (s[k] / base[k] - 1 > worst[1]) worst = [it.id + '.' + k, +(s[k] / base[k] - 1).toFixed(3)];
  }
  ok(worst[1] <= 0.25, 'no gear at its top level adds more than a quarter to a movement stat', worst);
}
ok(
  [1, 2, 3, 4, 7, 10].map(gear.migrateGearLevel).join() === '1,2,2,3,3,3',
  'old ten-level gear lands on the nearest new level',
  [1, 2, 3, 4, 7, 10].map(gear.migrateGearLevel),
);
ok(gear.gearDesc(gear.GEAR[0], 1) === gear.GEAR[0].desc(1), 'level 1 gear reads as it always did', gear.gearDesc(gear.GEAR[0], 1));

{
  const ids = new Set(mods.MODS.map((m) => m.id)),
    unlock = Object.keys(mods.MOD_UNLOCK_LEVEL);
  ok(unlock.every((id) => ids.has(id)) && [...ids].every((id) => mods.MOD_UNLOCK_LEVEL[id]), 'every mod has an unlock level and every unlock names a mod', {
    mods: ids.size,
    unlocks: unlock.length,
  });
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
