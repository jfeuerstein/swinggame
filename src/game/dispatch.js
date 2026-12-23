// A dispatch shift: four minutes of races to the door against Halcyon's drones, and one more to finish on.
//
// Two orders are up at a time, close by.  A Halcyon drone hangs over each, waiting: nothing happens until the courier
// flies through one, and then they are both off, down the same streets, side by side (src/game/racer.js).  First to the
// door is paid.  So the courier always chooses the race: which package (each asks for something of its own,
// src/game/packages.js), an ace's order (a red drone, quicker: a bet, for double or against it), or both at once.
//
// Winning makes it harder and worth more: every win in a row is a streak, and with it the drones fly quicker and the
// orders pay more (HEAT); a win by a clear few seconds is two of them.  The streak is what there is to lose: a race
// lost, or a package broken, halves it.  With no streak to halve, a loss makes the drones a little slower instead, until
// the wins come back (EASE).  Both are the courier's and not the shift's: they are there again next time, so the races
// settle at how good they are, whoever they are.
//
// A shift builds.  The drones find a little more all the way through it (RISE), the last minute pays half as much again
// (FINAL), and when the clock runs out there are two orders left to pick from, the last call: the quickest drone of the day for
// four times the pay, or an ordinary one for three, with nothing to lose.  And no two districts are flown alike: each has a rule of its own (STREETS).
//
// V_REF is how fast a good courier covers the city as the crow flies, in m/s.
import { TAU, clamp, mulberry32, hashStr } from '../core/util.js';
import { PACKAGES, Parcel, packagePool, pickPackage, bagCarry, bagSpeed, applyCombos } from './packages.js';
import { ORDER, district, isFreed, hasTool, raid, washStain, rulesOf, termsOf, rankPay, beaten, RAID, RULE_KEYS } from './campaign.js';
import { KEEP_OF, isCharm } from './keepsakes.js';
import { noteFor, pickRegular } from './customers.js';
import { Racer, asFlown } from './racer.js';
import { Approach, wallOn } from './approach.js';
import { RUSH } from './mods.js';
import { hitWorth, WRECK } from './knock.js';

export const SHIFT_TIME = 240;
export const V_REF = 20;
/** What a drone is good for with no streak behind it, as the crow flies, district by district (each has its own streets:
 * a courier covers the wide-open ones faster), and how long after the courier it leaves the pickup. */
export const DRONE = { v: [17.9, 20.7, 20.2, 18.4, 20.3, 21.6], start: 0 };
/** What an order pays on top of its package's own price: for every metre of the way, for each district further on, and for a door on a supertall. */
export const FARE = { metre: 0.045, district: 0.05, sky: 1.4 };
/** A streak: how much quicker the drones are for each win in it, how much more the orders pay (heatPay), where it
 * stops, pay and pace together (a win past that would only make the next one harder), and the lead at the door (seconds)
 * that makes a win worth two. */
export const HEAT = { speed: 0.075, pay: 0.05, more: 0.015, max: 16, clear: 8, street: 12 };
/** What an order pays with `n` wins in a row behind it, over its price.  It climbs steeper as it goes (4: x1.4, 8: x2.4, 12:
 * x3.8, 16: x5.6), so half a long streak is a lot to lose: that is what makes the next race matter, and an ace at eight a second bet. */
export const heatPay = (n) => 1 + HEAT.pay * Math.min(HEAT.max, n) + HEAT.more * Math.min(HEAT.max, n) ** 2;
/** What every tier of Flow past the first adds to an order, as a share of its pay. */
const FLOW_PAY = 0.1;
/** Races looked back on for the odds against an ace (the last few of them, whatever shift they were in). */
const FORM = 8;
/** ...and how many races' worth of an ordinary courier's luck is counted in with them: a few races say less than they seem to. */
const LUCK = { races: 5, won: 0.6 };
/** Losing with no streak to lose: how much slower the drones are for each one, and the most of them that count. */
export const EASE = { speed: 0.07, max: 5 };
/** How much quicker the drones are by the end of a shift than at its start. */
const RISE = 0.08;
/** The last minute: when it starts (seconds left), and what every order handed over from then on pays. */
const FINAL = { at: 60, pay: 1.5 };
/**
 * What a shift is like in each district: something of what its flagship races by (src/game/showdown.js RULES), gentler.
 *   roofs     most doors are up on the roofs, and a roof pays a little more (ROOF)
 *   jam       the street is worse than slow, and an order flown well clear of it all the way pays more, and one that touches it less (JAM)
 *   market    an order is worth most as it comes up, and less every second until it is taken, whatever else is in the bag (MARKET)
 *   storm     every other shift is a wet one: slick walls, quicker drones and more pay (RAIN); the
 *             ones between blow a gale down the one-way streets
 *   two       two of the others, a different two each time (three, once its flagship has been beaten again)
 * A free district whose flagship has been beaten again has one or two more of these on top of its own, the ones its
 * courier picked (campaign.js rulesOf): how it is flown there, and what it is worth, is theirs to build.
 */
export const STREETS = {
  midtown: {},
  chelsea: { name: 'High line', text: 'Most doors are up on the roofs, and a roof pays a tenth more', roofs: true },
  downtown: {
    name: 'Gridlock',
    text: 'The street is jammed. Stay above the third floor all the way and an order pays a third more. Touch the street and it pays a fifth less',
    jam: true,
  },
  fidi: { name: 'Market hours', text: 'A new order pays half as much again, and less by the second until you take it, even with one in the bag', market: true },
  uptown: {
    name: 'Storm front',
    text: 'A gale down the one-way streets, and a tenth more pay. Every other shift is a wet one: quicker drones, and 30% more',
    storm: true,
    gale: true,
  },
  harlem: { name: 'The whole board', text: 'Two districts’ rules at once', two: true },
};
/** Market hours: what an order is worth over its price, how much of that goes for every second it is up, and what is left of it in the end: a dawdler's price is under the usual one. */
const MARKET = { top: 1.5, rate: 0.03, low: 0.7 };
/**
 * Gridlock: an order is worth `clear` flown above the jam all the way, its price if it dipped into it, and `street` if it
 * touched down.  `high`: where the jam ends (metres: a swing's lowest point has to be picked for it, which is what makes
 * it more than a bonus for turning up), `secs` to get up there after taking one, and `door`: this near the door, down is where they are going.
 * High line: what one is worth to any roof, and how high the ones it goes looking for are (metres).
 */
const JAM = { clear: 1.35, street: 0.8, high: 10, secs: 5, door: 50 },
  ROOF = { pay: 1.1, high: 32, any: 3 };
// Which order they are going for is the one they are flying at: a pin held within this much of straight ahead (the cosine
// of it), this near, for this long, with nothing in the bag.
// `near`: and within this much of straight ahead a press throws a line at it (an ace's has to be flown at dead on: it is a bet).
const AIM = { cos: 0.93, far: 340, secs: 0.4, near: 0.8 },
  STAY = 0.5, // seconds stopped at an ace's pin that nobody was flying at before it is taken for meant,
  STILL = 8; // and how slow that is (m/s)
const SEEN = { tries: 10, up: 14, pin: 16 }; // tries at a pickup in plain sight, and how far up the look is taken from, and to (metres)
/** The first race of all (_escort): the drone's pace in it, and how close it is kept: by this many seconds either way, changing over
 * so often (radians a second), until this near the door (metres), where they are let win by so much and it comes on as fast as this to make it so (seconds a second). */
const LEAD = { pace: 0.85, by: 1.2, swap: 0.55, home: 110, win: 2.5, dash: 4 };
/** The shortest streak whose loss is worth a rematch: the drone that won comes back over the next order, as quick as it was, and
 * beating it gives the streak back.  Once: lose that one too and it is gone. */
const GRUDGE = 3;
const WON = 8; // seconds in hand from which a race is as good as won
const BOARD = 2, // open orders at once
  NEAR = [45, 110], // metres from the courier (or the door they are heading for) to a new pickup,
  CLIMB = 9, // how far above them it may be,
  LAST_NEAR = [30, 80], // and how far off the last call is: right there
  FAR = 260, // how far from the last door an order nobody took is let go,
  AWAY = { far: 125, off: 220, secs: 2, speed: 6 }, // ...or as soon as they have been going away from all of them for this long, this fast (m/s), with none nearer than `far`, or there is none nearer than `off` whichever way they are going;
  STALE = 26, // and how long one waits (seconds) for a courier with an empty bag who is getting no nearer to it,
  STUCK = 16, // or cannot find the way to one that is close by
  REACH = 12, // how close (across) to a pin counts
  PICK_H = 32, // ...and how far above it (a courier can drop through the column from a swing):
  GRAB_H = 48, // more to take an order than to hand it over,
  GRAB_W = 4; // and a little wider: missing one by a stride and coming round again for it is no fun, and no race
/** Deliveries that bring up a mod draft: early enough in the shift to get some use out of it. */
const DRAFTS = new Set([1, 3, 5, 8]),
  FEWER = new Set([1, 5]); // (a district short staffed: campaign.js TERMS)
/** Seconds a hit costs a drone with a thick shell, whenever it comes (one without: src/game/knock.js HIT). */
const SHELL = 1;
/** An ace: about one order in four once a courier has their eye in, a quicker drone, and a bet.  Beat it for twice the
 * pay; lose, and the same comes out of what the shift has made (see stakeOf). */
const ACE = { every: 0.26, speed: 1.17, pay: 2, bounty: 1.5 };
/** The two on the board are two different things to do.  `quick`: a short one for less, with a drone in no hurry: a win to
 * add to the streak and to the district's count.  `rich`: a long one for over twice as much, and a drone to match.
 * `far`: how far its door is (metres, and so many more for each district on), and what that does to the pay and the pace.
 * (Two that go the same way, to be carried together, are neither.)  Alike, whichever was nearer was the one to take. */
export const SIZES = {
  quick: { name: 'Quick run', short: 'Quick', far: [250, 340, 18], pay: 0.7, pace: 0.96 },
  rich: { name: 'Big job', short: 'Big', far: [580, 730, 36], pay: 2.2, pace: 1.06 },
};
/** The most of a shift's pay there can be on one race. */
const MOST_BET = 1 / 3;
/** A wet shift: how much more it pays, and how much quicker the drones are for it (they do not mind the rain; a courier's walls are slick). */
export const RAIN = { pay: 0.3, speed: 1.12 };
/** ...and what a gale adds, on a dry day of the storm. */
export const GALE = 0.1;
/** How gently the drones go with a new courier: their first shift, their second, and so on until they do not. */
const ROOKIE = [0.74, 0.82, 0.88, 0.93, 0.97],
  AT_IT = -1.4; // ...and how long before them the drone in their second race sets off (seconds)
/** In a first shift nobody knows yet how quick this courier is, so each drone is as quick as the races before say they are: a
 * race that is won by a street with the drone out of sight teaches nothing, and nor does one that was never on.  `by`: how
 * many seconds they would beat it by if they flew just as they have so far; `less`: how much closer each win of the streak
 * makes it, and `least`: how close that gets.  `slow`, `quick`: never less than this of the district's own pace, or more. */
const MEET = { by: 2.7, less: 0.3, least: 1.4, slow: 0.6, quick: 1.5, first: 0.8, keep: 0.55 };
/** The last orders of a shift, one or the other: an ace with four times the pay on it, which is worth three deliveries to
 * the district, or an ordinary drone for three times it.  (At five and four one race with nothing to lose was a third of the shift.)  `wait`: how long there is to choose (seconds). */
export const LAST = { speed: 1.22, pay: 4, wait: 25, counts: 3, safe: 3 };
/** A door is in front of whoever takes its order: no further round than this from the way they came to it (its cosine). */
const ONWARD = 0.25;
/** ...and the order throws them at it as it is taken: how fast (m/s: at least, at most), how high, and how much clear air a way has to have. */
const THROW = { min: 25, max: 36, up: 12, clear: 16 };
/** Head Start pays for no more of a lead than this (seconds); Relay is for a next door within this many. */
const LEAD_MOST = 10,
  RELAY = { secs: 25, pay: 0.33 },
  SHOWN = 10; // tricks: the most of them Showboat pays for on one order
/**
 * Two orders in the bag at once: both pay more, two of a kind more again, and both drones are held up by it, though not
 * by as much as going round for the second one costs.  It has to be carried to count: one taken on the doorstep of the
 * first (`near`, metres) is just the next race, started early.
 */
const STACK = { pay: 1.5, near: 150 },
  PAIR = 1.1,
  LOAD = 0.85;
/** What happens on the clock's way down: two of these a shift, at these seconds left (see _event). */
const EVENTS = ['priority', 'payroll', 'blackout'],
  EVENT_AT = [170, 80];
const PRIORITY = 3, // how much more a priority order pays
  DARK = 7; // seconds Halcyon's drones hang in the air for when its network goes down
/** A save's first order: a box, close by, both ends on the street. */
const FIRST = { type: 'parcel', pick: [90, 190], drop: [220, 340] };
/** What a first shift carries: parcels until the race itself makes sense, and then hot food, which is a dive.  The rest can wait for the next one. */
const FIRST_POOL = [{ parcel: 1 }, { parcel: 1, hot: 1.6 }];

/** The streak's worth, as it is written: x2.4. */
export const times = (n) => '×' + heatPay(n).toFixed(1);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Whether a door is ahead of somebody who comes from `p` and takes its order at `pick`. */
const onward = (p, pick, drop, least = ONWARD) => {
  const ax = pick.x - p.x,
    az = pick.z - p.z,
    bx = drop.x - pick.x,
    bz = drop.z - pick.z;
  return (ax * bx + az * bz) / ((Math.hypot(ax, az) || 1) * (Math.hypot(bx, bz) || 1)) >= least;
};

/** Names in a line: "High line, gridlock and market hours". */
const inLine = (all) => all.map((s, i) => (i ? (i === all.length - 1 ? ' and ' : ', ') + s.toLowerCase() : s)).join('');
/**
 * The rule a shift in `id` is flown by: `n` is how many have been flown there (it picks the wet ones, and Harlem's two),
 * `more` the rules it has picked up (campaign.js rulesOf).
 */
export function streetRule(id, seed, n, more = []) {
  const own = STREETS[id] || {},
    keys = more.filter((k) => STREETS[k]); // (one a save remembers may be gone from the game)
  if (own.two) {
    // two of the four, or those picked and enough of the rest to make three
    const rest = RULE_KEYS.filter((k) => !keys.includes(k)),
      want = more.length ? 3 : 2;
    for (let i = 0; keys.length < want; i++) keys.push(rest.splice((seed >>> (3 + 4 * i)) % rest.length, 1)[0]);
  }
  const all = [own, ...keys.map((k) => STREETS[k])].filter((q) => q.name && !q.two);
  let r = own;
  if (keys.length) {
    r = Object.assign({}, ...all, { name: inLine(all.map((q) => q.name)), text: all.map((q) => q.text).join('. ') });
    if (all.length > 2) (r.text = r.name), (r.name = own.two ? own.name : 'Three rules at once'); // (too much to say in full)
  }
  // a storm is a wet one every other time, and a gale the times between
  if (r.storm) r = { ...r, wet: n % 2 === 1, gale: n % 2 === 0 };
  return r;
}

const hex = (s) => parseInt(s.slice(1), 16);
export const PICK_COLOR = '#f5b83d';
export const DROP_COLOR = '#39c9bd';

export class Dispatch {
  constructor(run, opts = {}) {
    this.run = run;
    this.game = run.game;
    this.world = run.game.world;
    this.ents = run.ents;
    this.player = run.player;
    this.district = run.chapter.id;
    this.L = Math.max(1, ORDER.indexOf(this.district) + 1);
    // the daily: a day whose kit has the grip for it is a wet one
    this.rankPay = run.daily ? 1 : rankPay(run.save, this.district); // what beating its flagship since it was freed has brought its pay to
    this.terms = new Set(run.daily ? [] : termsOf(run.save, this.district)); // ...and what that has made harder
    this.rule = streetRule(
      this.district,
      run.daily ? run.seed : Math.imul((district(run.save, this.district).shifts || 0) + 1, 0x9e3779b1) >>> 0, // (the same ones until a shift has been worked: starting over does not deal again)
      run.daily ? run.seed : district(run.save, this.district).shifts || 0,
      run.daily ? [] : rulesOf(run.save, this.district),
    );
    // nobody is sent out in the rain without the grip for it: it blows instead
    const grip = run.kit ? run.kit.includes('b_gecko') : hasTool(run.save, 'b_gecko');
    if (this.rule.wet && !grip) this.rule = { ...this.rule, wet: false, gale: true };
    this.rain = !!opts.rain || !!this.rule.wet || !!(run.kit && run.kit.includes('b_gecko'));
    this.sky = run.kit ? run.kit.includes('g_long') : hasTool(run.save, 'g_long'); // the Long Line reaches the supertalls' roofs: sky drops come up
    this.deal = run.daily ? [] : null; // the daily's orders, dealt in one fixed sequence (see _roll)
    this.clock = SHIFT_TIME - (run.mods.rush ? RUSH : 0);
    this.overtime = false; // the clock has run out: what is in the bag, then the last call
    this.last = null; // the last call, once it is up
    this.approach = new Approach(run.game.world); // what is in front of the door they are racing for
    this.restT = 0; // seconds for what has just happened to be read, before the last call goes up
    this.done = false;
    this.started = false;
    this.board = []; // open orders: nobody has the package yet
    this.bag = []; // orders the courier is racing with
    this.gone = []; // orders that have played out (their drones may still be flying off)
    this.focusId = null;
    this.nextId = 1;
    this.spawnT = 0;
    this.streak = run.daily ? 0 : Math.min(HEAT.max, run.save.data.streak || 0); // races won in a row, less what losing one costs it: carried from shift to shift
    this.ease = run.daily ? 0 : Math.min(EASE.max, run.save.data.ease || 0); // races lost with no streak to lose, less the ones won since: as many notches slower the drones are
    this.ease0 = this.ease; // (what they were slower by as it began: races thrown since do not soften the last call)
    this.final = false; // the last minute
    this.won = null; // the delivery just made, for the sign: { t, a, b, by, pay, heat }
    this.age = 0; // seconds it has been going, clock or no clock
    this.news = []; // headlines waiting for the last one to be read: { t, a, b }
    this.grudge = 0; // the streak a race just lost has cost, for as long as its drone has still to come back with it (GRUDGE)
    this.farT = 0; // seconds there has been nothing near
    this.again = false; // a priority order was left behind: it comes up again where they are
    this.miss = 0; // orders in a row that found nowhere to be: the next looks further
    this.sinceDrop = 99; // seconds since the last delivery
    this.draftT = 0; // seconds until a mod draft comes up
    this.pool = packagePool(this.district, ORDER);
    this.raid = !run.daily && raid(run.save)?.id === this.district ? raid(run.save) : null; // Halcyon is back over free ground here (campaign.js)
    this.rnd = mulberry32(run.seed ^ 0x2c1b3c6d);
    this.crnd = mulberry32(run.seed ^ 0x51a7e5); // customers' notes and regulars: their own stream, so the orders stay as tuned
    this.tally = {
      delivered: 0,
      late: 0,
      broken: 0,
      pay: 0,
      tips: 0,
      asks: 0, // what doing what the packages asked for added
      lead: 0,
      stacked: 0,
      photo: 0,
      combos: 0,
      knocks: 0,
      aces: 0,
      staked: 0, // what the bets lost took out of the pay
      streak: 0, // the longest
      last: '', // the last call: 'won', 'lost' or '' when it never came
      best: null,
      byType: {},
      strip: [], // how each order went, in the order it happened (src/ui/sharecard.js)
    };
    this.combos = []; // what the packages in the bag are doing together (packages.js bagCombos)
    // a courier's first shifts: the ideas are given a line each the first time they come up (see _coach), and the
    // drones take it easy
    this.rookie = run.daily ? 9 : run.save.data.stats.shifts - (run.save.data.stats.dailies || 0);
    this.coaching = this.rookie < 1;
    this.flown = [0, 0]; // metres raced so far this shift, as the crow flies, and the seconds they took
    this.lead = false; // the first order of all, on its own: no clock, nothing to lose, a drone that dawdles (see begin)
    // the shift's two surprises, from dice of their own (a courier's first shift has enough going on without them)
    const ev = mulberry32(run.seed ^ 0x3e7e27),
      kinds = [...EVENTS];
    this.events = this.coaching ? [] : EVENT_AT.map((at) => ({ at, kind: kinds.splice(Math.floor(ev() * kinds.length), 1)[0] }));
    this.dark = 0; // Halcyon's network is down: seconds left of it
    this.payroll = null; // the payroll drone, while there is one to chase
    this.said = {};
    this.lines = [];
    this.lastEvent = null;
  }

  // ------------------------------------------------------------------ setup
  begin() {
    this.started = true;
    if (this.run.prologue) {
      // a first shift opens with one box, close by, and nothing else on the page until it is delivered
      this.lead = true;
      this._newOrder();
      this.game.hud.toast('Take it back', 'Fly through the gold pin and the race is on');
      return;
    }
    // (somebody who left their first shift after the lesson, or had it out in the open city, still has a first race to fly)
    this.lead = this.coaching;
    this._newOrder();
    if (!this.coaching) this._newOrder();
    this.spawnT = 4;
    this._coach('board', 'Gold pin: fly through it to take the order. The drone waits for you', 0);
  }

  /** First-shift coaching: a line, once, `delay` seconds from now.  `now`: it takes the place of whatever is being said. */
  _coach(key, text, delay = 0, now = false, still = null) {
    if (!this.coaching || this.said[key]) return;
    this.said[key] = true;
    if (now) (this.lines.length = 0), (this.coachT = 0);
    this.lines.push({ key, text, at: this.age + delay, still }); // (`still`: whether it is worth saying by the time there is room to)
  }

  /** Something the courier has shown they know, so it need not be said again. */
  _know(key) {
    const seen = (this.run.save.data.cues ||= {});
    seen[key] = 9;
  }
  /** What a red drone means, the first few times there is one to take: said before it is taken, while it is a choice. */
  _tellAce() {
    const seen = (this.run.save.data.cues ||= {});
    if (this.run.daily || this.game.hud.saying || (seen.ace || 0) > 2 || this.said.ace || this.bag.length || this.sinceDrop < 1.6) return;
    if (!this.board.some((o) => o.ace && !o.last && flat(o.pick, this.player.pos) < 220)) return; // (in time to be read before it is reached)
    this.said.ace = true;
    seen.ace = (seen.ace || 0) + 1;
    this.game.hud.hintOnce(
      this.run.insuredLeft() > 0
        ? 'A red drone is a bet: beat it for double. You are insured for this one'
        : 'A red drone is a bet: beat it for double, or lose the sum on its sign',
      5,
      0,
      3,
    );
  }
  /** Two at once is the shift's best trick and the easiest to miss: said the first few times there is one to be had. */
  _tellStack() {
    const seen = (this.run.save.data.cues ||= {});
    if (this.rookie < 1 || this.run.daily || this.game.hud.saying || (seen.stack || 0) > 2 || this.said.stack) return;
    if (this.bag.length !== 1 || this.sincePick < 2.5 || !this.board.some((q) => this.onTheWay(q))) return;
    this.said.stack = true;
    seen.stack = (seen.stack || 0) + 1;
    this.game.hud.hintOnce('That wide gold ring is on your way. Take both and each pays half as much again', 5, 0, 3);
  }

  // ------------------------------------------------------------------ orders
  /** Where the next orders should come up: round the courier, or the door they are on their way to. */
  get _from() {
    const o = this.bag.length ? this.focused : null;
    return o && o.state === 'carried' ? o.drop : this.player.pos;
  }

  /** Which way the courier faces, for a drone to keep in front of one who is hardly moving. */
  get face() {
    const f = (this._face ||= { x: 0, z: 0 });
    f.x = this.player.fx;
    f.z = this.player.fz;
    f.climb = this.player.mode === 'wall' && this.player.wallKind === 'up';
    f.wall = this.player.mode === 'wall' ? this.player.wallN : null;
    return f;
  }

  /** Which way a courier will be going when they get there, so the next pickup is ahead of them and not behind. */
  get _ahead() {
    const o = this.bag.length ? this.focused : null,
      v = this.player.vel,
      [x, z] = o && o.state === 'carried' ? [o.drop.x - o.pick.x, o.drop.z - o.pick.z] : [v.x, v.z];
    return Math.hypot(x, z) > 5 ? Math.atan2(z, x) : null;
  }

  /** What an order is and where: its package, pickup and drop, or null when nowhere fits. */
  _roll() {
    const r = this.run;
    if (this.lead)
      return this._place(this.player.pos, this.rnd, r.rnd, 30, () => false, { set: FIRST }) || this._place(this.player.pos, this.rnd, r.rnd, 8, () => false);
    if (!this.deal)
      return this._place(this._from, this.rnd, r.rnd, 16, (q) => this._crowded(q), {
        by: this.board[0],
        ahead: this._ahead,
        sized: !r.daily && !this.coaching,
      });
    // The daily is one deck, dealt the same to everyone: each order has dice of its own and starts from where the
    // order two before it ended (the first two from the start), never from where this courier happens to be.
    for (let guard = 0; guard < 6; guard++) {
      const i = this.deal.length,
        dice = mulberry32(r.seed ^ Math.imul(i + 1, 0x9e3779b1)),
        near = this.deal.slice(-3).filter(Boolean),
        prev = i > 1 && this.deal[i - 2],
        crowded = (q) => near.some((o) => flat(o.pick, q) < 60 || flat(o.drop, q) < 60),
        out = this._place(prev ? prev.drop : r.start0, dice, dice, 20, crowded, {
          by: i % 2 ? this.deal[i - 1] : null,
          ahead: prev ? Math.atan2(prev.drop.z - prev.pick.z, prev.drop.x - prev.pick.x) : null,
          ace: i > 2 && dice() < ACE.every,
        });
      this.deal.push(out);
      if (out) return out;
    }
    return null;
  }

  /**
   * Rolls a package and its two addresses, the pickup a short way from `p`: `rnd` for what, `spot` for where.  `by`:
   * another order that is up; more often than not this one goes the same way, so the two can be taken together.
   * `ahead`: the way the courier will be going (an angle), for a pickup in front of them.
   */
  _place(p, rnd, spot, most, crowded, { set = null, by = null, ahead = null, ace, plain = false, far = 1, near = NEAR, sized = false, same = '' } = {}) {
    const r = this.run,
      L = this.L;
    const type = set ? set.type : same || pickPackage(this.coaching ? FIRST_POOL[this.tally.strip.length < 3 ? 0 : 1] : this.pool, rnd),
      [p0, p1] = set ? set.pick : near,
      where = set ? 'street' : 'any',
      together = !!by && rnd() < 0.55,
      size = !sized || together ? '' : by?.size ? (by.size === 'quick' ? 'rich' : 'quick') : rnd() < 0.5 ? 'quick' : 'rich',
      z = size && SIZES[size].far,
      [d0, d1] = set ? set.drop : z ? [z[0] + z[2] * L, z[1] + z[2] * L] : [(330 + 30 * L) * far, (540 + 45 * L) * far],
      up = !this.bag.length && !r.daily ? clamp(this.player.pos.y + CLIMB, 14, 45) : 45; // nobody wants to start with a climb
    if (ace === undefined) ace = !set && !this.coaching && this.tally.delivered >= 1 && rnd() < ACE.every; // (nobody bets in their first shift)
    // hot food and coffee come out of a street-level shop door; the rest from wherever
    const street = type === 'hot' || type === 'coffee' || type === 'pizza';
    let pick = null,
      drop = null,
      stain = null,
      sky = false;
    let hid = 0; // places that were near enough, and behind something
    for (let tries = 0; tries < most && !drop; tries++) {
      stain = null;
      sky = false;
      drop = null;
      pick = r.pickSpot(p0, p1 + Math.min(tries, 8) * 12 + this.miss * 40, street ? 'street' : where, { x: p.x, z: p.z }, spot, up, tries < 6 ? ahead : null);
      // (and where they can see it, if there is anywhere: a pin behind a tower is a long way round for a short hop)
      if (pick && !set && hid < SEEN.tries && !crowded(pick) && !this._inSight(p, pick)) {
        hid++;
        tries--; // (looked for again, and no further off)
        pick = null;
        continue;
      }
      if (!pick || crowded(pick)) {
        pick = null;
        continue;
      }
      const on = Math.atan2(pick.z - p.z, pick.x - p.x), // the way they will be going as they take it
        way = tries < most - 3 ? on : null;
      // a sky drop, onto a supertall's roof, pays more (and only a courier with the line to reach it gets one)
      if (this.sky && rnd() < 0.2) {
        drop = this._skyRoof(pick, rnd);
        sky = !!drop;
      }
      // in a raid most orders go to a door in the grey: that is what delivering there washes out
      if (!drop && this.raid && !plain) {
        const q = this._stain(pick);
        if (q) {
          drop = r.pickSpot(0, q[2] * 0.55, where, { x: q[0], z: q[1] }, spot);
          if (drop && flat(drop, pick) < 180) drop = null;
          stain = drop ? q : null;
        }
      }
      if (!drop && together && tries < 6) {
        drop = r.pickSpot(60, 190, where, by.drop, spot);
        if (drop && (flat(drop, pick) < d0 * 0.8 || flat(drop, pick) > d1 * 1.2)) drop = null;
        if (!drop) continue;
      }
      if (!drop && this.rule.roofs && tries < most - 3 && rnd() < 0.7) {
        // High line
        for (let k = 0; k < 4 && !drop; k++) {
          drop = r.pickSpot(d0, d1, 'roof', pick, spot, 100, way);
          if (drop && (drop.y < ROOF.high || (way !== null && !onward(p, pick, drop)))) drop = null;
        }
        if (!drop) continue;
      }
      if (!drop) drop = r.pickSpot(d0, d1, where, pick, spot, 110, way);
      if (drop && crowded(drop)) drop = null;
      if (drop && way !== null && !stain && !onward(p, pick, drop)) drop = null; // (no race opens by turning round)
      if (set && drop && !this.game.world.media.isHeld(drop.x, drop.z)) drop = null; // somewhere it will make a difference
    }
    return pick && drop ? { type, pick, drop, sky, stain, ace: !!ace, size: stain || sky ? '' : size } : null;
  }
  /** Whether there is open air between somebody at `p` (on their way up or down from it) and a pin at `q`. */
  _inSight(p, q) {
    const y0 = Math.max(p.y + 2, SEEN.up),
      y1 = q.y + SEEN.pin,
      dx = q.x - p.x,
      dy = y1 - y0,
      dz = q.z - p.z,
      d = Math.hypot(dx, dy, dz) || 1;
    return !this.world.city.raycast(p.x, y0, p.z, dx / d, dy / d, dz / d, d - 2, (this._ray ||= {}), false);
  }
  /** The nearest stain to a pickup that no order out now is going to, within a delivery's reach. */
  _stain(pick) {
    const going = [...this.board, ...this.bag].map((o) => o.stain).filter(Boolean);
    let best = null,
      bd = 1150;
    for (const q of this.raid.stains) {
      const d = Math.hypot(q[0] - pick.x, q[1] - pick.z);
      if (d < bd && !going.includes(q)) {
        bd = d;
        best = q;
      }
    }
    return best;
  }

  /** Takes seconds off the clock (Rush Hour). */
  cutClock(s) {
    if (!this.overtime) this.clock = Math.max(25, this.clock - s);
  }

  /** Puts an order up.  `special`: 'priority' (a surprise: triple pay, an ace on it), or one of the last two: 'last' (with an ace on it) and 'safe'. */
  _newOrder(special = '') {
    const L = this.L,
      crowded = (q) => this._crowded(q),
      dice = special && mulberry32(this.run.seed ^ hashStr(special) ^ Math.imul(this.miss, 0x9e3779b1)), // (the same package and the same way off for everybody on a Daily)
      roll = special
        ? this._place(this._from, dice, dice, 24, crowded, {
            ahead: this._ahead,
            ace: special !== 'safe',
            same: special === 'safe' && this.last ? this.last.type : '',
            plain: special === 'priority',
            far: special === 'last' ? 1.1 : 1,
            near: special === 'priority' ? NEAR : LAST_NEAR,
          })
        : this._roll();
    if (!roll) {
      this.miss++;
      return null;
    }
    this.miss = 0;
    const grudge = special || this.lead || roll.ace ? 0 : this.grudge;
    if (grudge) this.grudge = 0;
    const { type, pick, drop, sky, stain, ace, size = '' } = roll,
      def = PACKAGES[type],
      streets = this.world.streets;
    const o = {
      id: this.nextId++,
      type,
      def,
      sky,
      ace,
      size, // 'quick', 'rich' or neither (SIZES)
      pick: { x: pick.x, y: pick.y, z: pick.z, addr: streets.describe(pick.x, pick.z) || 'Somewhere near here' },
      drop: { x: drop.x, y: drop.y, z: drop.z, addr: streets.describe(drop.x, drop.z) || 'Somewhere near here' },
      state: 'open',
      t: 0, // seconds since it was put up,
      faded: 0, // of those, the ones with nothing in the bag (Market hours), and
      raced: 0, // since it was taken
      parcel: null,
      stacked: false,
      priority: special === 'priority',
      grudge, // the streak that beating this one gives back (0: it is nobody's rematch)
      last: special === 'last' || special === 'safe',
      safe: special === 'safe', // the one of the last two with no ace on it
      stain, // the patch of a raid it goes to, if any
    };
    o.dist = flat(drop, pick);
    // who it is for: a note from the customer, and now and then one of the district's regulars with the next line of
    // their story (customers.js; the last line waits for the district to be free)
    const save = this.run.save.data;
    o.note = noteFor(type, this.crnd);
    if (!this.run.daily) {
      const busy = [...this.board, ...this.bag].map((q) => q.regular && q.regular.id).filter(Boolean),
        free = isFreed(this.run.save, this.district);
      o.regular = pickRegular(this.district, (save.regulars ||= {}), free, this.crnd, busy, free ? 0.4 : 0.25);
    }
    // (the two of a last call are one package and one fare, three times over or four: drawn apart, the bet could pay less than the sure thing)
    const fare = def.pay + FARE.metre * o.dist;
    if (o.last) this.lastFare ??= fare;
    o.pay =
      (o.last ? this.lastFare : fare) *
      (1 + FARE.district * (L - 1)) *
      (sky ? FARE.sky : 1) *
      (size ? SIZES[size].pay : 1) *
      this.rankPay *
      (o.safe ? LAST.safe : o.last ? LAST.pay : o.priority ? PRIORITY : ace ? ACE.pay : 1) *
      (this.raid?.stains.length ? RAID.pay : 1);
    this._drone(o);
    o.pin = this.ents.spawnBeacon(pick.x, pick.y, pick.z, hex(PICK_COLOR), 7, 120, 0);
    this.board.push(o);
    this.game.audio.play('call', 0.5);
    if (!this.focusId || !this._find(this.focusId)) this.focusId = this._urgent()?.id ?? o.id;
    this.lastEvent = { kind: 'new', o };
    return o;
  }

  /** A roof on a supertall (150 m and up) a fair way from the pickup, or null. */
  _skyRoof(pick, rnd) {
    const city = this.world.city;
    for (let i = 0; i < 40; i++) {
      const a = rnd() * TAU,
        d = 300 + rnd() * 500,
        x = pick.x + Math.cos(a) * d,
        z = pick.z + Math.sin(a) * d,
        h = city.heightAt(x, z);
      if (h >= 150 && h < 420 && this.world.isMainland(x, z)) return { x, y: h, z };
    }
    return null;
  }

  /** Not on top of another pin on the board or in the bag. */
  _crowded(q) {
    for (const o of this.board) if (flat(o.pick, q) < 55 || flat(o.drop, q) < 40) return true;
    for (const o of this.bag) if (flat(o.drop, q) < 40) return true;
    return false;
  }

  /** How quick the drones are just now, as the crow flies: the district's own pace, the streak and the time of day on it. */
  _pace(o) {
    if (this.coaching && !this.lead && this.flown[1] > 0) return this._meet(o);
    const easy = this.lead ? LEAD.pace : (ROOKIE[this.rookie] ?? 1),
      heat = 1 + HEAT.speed * Math.min(HEAT.max, Math.max(this.streak, o.grudge || 0)) - EASE.speed * (o.last ? Math.min(this.ease, this.ease0) : this.ease),
      late = 1 + RISE * (this.terms.has('haul') ? 3 : 1) * (1 - clamp(this.clock / SHIFT_TIME, 0, 1));
    return (
      DRONE.v[this.L - 1] *
      easy *
      heat *
      late *
      (this.rain ? RAIN.speed : 1) *
      o.def.drone *
      (o.size ? SIZES[o.size].pace : 1) *
      (o.last && o.ace ? LAST.speed : o.ace ? ACE.speed : 1)
    );
  }
  /** ...and in a first shift: as quick as makes a race of it (MEET). */
  _meet(o) {
    const [far, secs] = this.flown,
      by = Math.max(MEET.least, MEET.by - MEET.less * this.streak),
      time = (o.crow * secs) / far + by - this._after() - 1 - o.wall,
      own = DRONE.v[this.L - 1];
    return clamp(o.crow / Math.max(1, time), own * MEET.slow, own * MEET.quick) * (o.last && o.ace ? LAST.speed : 1);
  }
  /** Seconds after the courier that a drone leaves the pickup (less than nothing: before them). */
  _after() {
    return DRONE.start + (this.coaching && this.tally.strip.length === 1 ? AT_IT : 0) + (this.run.mods.droneDelay || 0) - (this.terms.has('quick') ? 2 : 0); // (a courier's second race starts with the drone in front of them: there to be hit)
  }
  /** Seconds the order's drone takes from the pickup to the door. */
  _time(o) {
    return o.crow / this._pace(o) + 1 + o.wall;
  }
  /** Puts the order's drone over its pickup, to wait for whoever takes it. */
  _drone(o) {
    o.crow = asFlown(o.pick, o.drop);
    o.wall = wallOn(this.world, o.pick, o.drop); // a door behind a tower takes longer to get to, and the drone is given longer
    o.drone = new Racer(this.world, o.pick, o.drop, this._time(o), { wall: o.wall });
    const p = o.drone.pos;
    o.drone.e = this.ents.spawnDrone(p.x, p.y, p.z, {
      kind: 'courier',
      track: p,
      cargo: hex(o.def.ink),
      tint: o.ace ? '#ff5b45' : o.grudge ? '#ff9d8c' : '#d9dde6',
      scale: o.last && o.ace ? 1.25 : o.ace ? 1 : 0.85,
      coins: 0,
    });
    if (o.drone.e.cargo) o.drone.e.cargo.visible = true;
  }

  _find(id) {
    return this.board.find((o) => o.id === id) || this.bag.find((o) => o.id === id) || null;
  }

  /** Seconds the order's drone needs: what is left of its run once the race is on, the whole of it before. */
  droneETA(o) {
    const d = o.drone;
    if (!d) return 0;
    return o.state === 'open' ? this._time(o) : Math.max(0, d.eta);
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (!this.started || this.done) return;
    const p = this.player,
      r = this.run;
    if (!this.overtime && !this.lead) {
      this.clock -= dt;
      if (!this.final && this.clock <= FINAL.at) this._lastMinute();
      // nothing in the bag, nothing to hand and no time to go and find it: straight to the last call
      const idle = this.clock < 10 && !this.bag.length && this.sinceDrop > 2 && !this.board.some((o) => flat(o.pick, p.pos) < 130);
      if (this.clock <= 0 || idle) this._closeBoard();
    }
    this.sinceDrop += dt;
    this.age += dt;
    if (this.won && (this.won.t -= dt) <= 0) this.won = null;
    if (this.draftT > 0 && (this.draftT -= dt) <= 0 && !this.overtime && r.offerDraft()) return;
    if (this.news.length && (this.news[0].t -= dt) <= 0) {
      const n = this.news.shift();
      this.game.hud.banner(n.a, n.b, 'good');
      this.game.audio.play('success', 0.8, 0.8);
      if (this.news.length) this.news[0].t = Math.max(this.news[0].t, 2.4);
    }
    // coaching lines wait their turn (the hint line holds one; each gets ~4 s)
    this.sincePick = (this.sincePick || 0) + dt;
    if (this.lines.length === 0) this._tellStack(), this._tellAce();
    this.coachT = (this.coachT || 0) - dt;
    const say = this.coachT <= 0 && !this.game.hud.saying ? this.lines.findIndex((l) => l.at <= this.age) : -1;
    if (say >= 0) {
      const l = this.lines.splice(say, 1)[0];
      if (l.still && !l.still())
        this.said[l.key] = false; // (its moment has gone: another time)
      else {
        this.game.hud.hintOnce(l.text, 4, 0, 1);
        this.coachT = 7;
      }
    }
    // new orders while the board has room
    if (this.lead) {
      if (!this.board.length && !this.bag.length) this._newOrder();
    } else if (!this.overtime) {
      this.spawnT -= dt;
      // an order they are getting no nearer to makes way for another
      if (!this.bag.length)
        for (const o of [...this.board]) {
          const far = flat(o.pick, p.pos);
          if (far < (o.near ?? 1e9) - 6) (o.near = far), (o.idle = 0); // (they are on their way)
          if ((o.idle = (o.idle || 0) + dt) > (far > 75 ? STALE : STUCK) && !o.priority) this._drop(o);
        }
      // ...and with every one of them well behind, one comes up where they are going instead (nobody wants to fly back for one)
      const off = this.bag.length || !this.board.length || this.deal ? null : this.board.reduce((a, b) => (flat(b.pick, p.pos) < flat(a.pick, p.pos) ? b : a));
      const leaving = off && (off.pick.x - p.pos.x) * p.vel.x + (off.pick.z - p.pos.z) * p.vel.z < -AWAY.speed * flat(off.pick, p.pos);
      this.farT = off && flat(off.pick, p.pos) > (leaving ? AWAY.far : AWAY.off) ? this.farT + dt : 0;
      if (this.farT > AWAY.secs) {
        this.farT = 0;
        for (const o of [...this.board]) if (!o.priority) this._drop(o);
        this.spawnT = 0;
      }
      if (this.again && this.spawnT <= 0 && this.clock > 12 && this._newOrder('priority')) this.again = false;
      if (this.board.filter((o) => !o.priority).length < (this.coaching && this.tally.strip.length < 3 ? 1 : BOARD) && this.spawnT <= 0 && this.clock > 12) {
        this.spawnT = this._newOrder() ? 1.5 : 0.4;
      }
    }
    // the packages in the bag: what they ask for, what they have been through, and how the bag flies
    this._combos(applyCombos(this.bag));
    for (const o of [...this.bag]) {
      const was = o.parcel.done;
      o.parcel.update(dt, p);
      if (was < 1 && o.parcel.done >= 1 && o.parcel.ask.rate) this._full(o);
      if (o.parcel.broken) this._fail(o, 'broken');
    }
    // the drones and the races
    this._aim(dt);
    const f = this.focused;
    // (one thing to learn in a race: the drone in the second, as it is there to be flown at; the line to a door in the third)
    if (this.player.knockFull && this.tally.strip.length)
      this._coach(
        'ram',
        'Flick up to hit it. The ring says how many seconds that costs it: once a race, and more the nearer the door',
        0,
        true,
        () => !!this.player.knockAt,
      );
    this.approach.update(dt, p.pos, f && f.state === 'carried' ? f.drop : null, f ? f.wall : 0);
    // a line can be thrown at the pin they are going for, once it is near.  (An order is only ever taken by going to it: a
    // press on the way past one, or away from it, is for the next wall)
    p.doorFor = f ? (f.state === 'carried' ? f.drop : !(f.ace && !f.last) && this._toward(f.pick, AIM.near) ? f.pick : null) : null; // (never at an ace's: a thumb held down for the next wall is no way to make a bet)
    if (p.doorAt && this.said.drop && this.tally.strip.length > 1)
      this._coach('door', 'Close to a pin, a press throws your line at it, round a corner if it has to', 0, true);
    // whose door is on the way to whose is settled for all of them before any is asked how far behind it is
    for (const o of this.bag) if (o.drone) o.drone.via = null;
    if (f && f.state === 'carried') for (const o of this.bag) if (o !== f && o.drone) o.drone.via = this._before(o, f).drone;
    for (const o of [...this.board, ...this.bag, ...this.gone]) {
      this._fly(o, dt);
      if (r.over) return;
    }
    this.gone = this.gone.filter((o) => o.drone && o.drone.e && !o.drone.e.dead);
    // pins: through the column counts, no need to land on it
    const pp = p.pos;
    for (const o of [...this.board]) {
      const dx = pp.x - o.pick.x,
        dz = pp.z - o.pick.z,
        dy = pp.y - 0.55 - o.pick.y;
      const grab = r.mods.grab || 0, // Ari
        wide = REACH + GRAB_W + grab;
      if (!(dx * dx + dz * dz < wide * wide && dy > -4 - grab && dy < GRAB_H + grab)) o.at = 0;
      else if (((o.at = Math.hypot(p.vel.x, p.vel.y, p.vel.z) < STILL ? (o.at || 0) + dt : 0), this._meant(o))) this._collect(o);
    }
    for (const o of [...this.bag]) {
      const dx = pp.x - o.drop.x,
        dz = pp.z - o.drop.z,
        dy = pp.y - 0.55 - o.drop.y;
      if (dx * dx + dz * dz < REACH * REACH && dy > -4 && dy < PICK_H) this._deliver(o);
    }
    this._events(dt);
    r.knocker.update(dt, this._targets());
    this._lunge(dt);
    this._wake(dt);
    this._closeCalls();
    this._hum();
    if (this.overtime && !this.done && !this.bag.length) this._lastCall(dt);
  }

  /**
   * The bag is empty and the clock has run out: the last call.  Two orders go up, an ace's for four times the pay and an
   * ordinary one for three, and taking either is the end of the other; with it over so is the shift.
   */
  _lastCall(dt) {
    const r = this.run;
    if ((this.restT -= dt) > 0) return; // what has just happened is read first
    if (this.last === null) {
      this.last = this._newOrder('last') || (this.miss < 8 ? null : false);
      if (this.last === null) return; // nowhere for it round here: further off next time
      if (this.last) {
        const safe = this._newOrder('safe') || this._newOrder('safe');
        this.focusId = (safe || this.last).id;
        this.lastT = LAST.wait;
        this.game.hud.hintT = 0; // (whatever was being said was about another order)
        this.game.hud.banner('Last call', safe ? 'Take one: three times the pay, or four against an ace' : 'One more, for four times the pay', 'warn');
        this.game.audio.play('ring', 0.9);
        this.game.haptic(30);
        return;
      }
    }
    if (this.board.length && (this.lastT -= dt) > 0) return;
    for (const o of [...this.board]) this._drop(o);
    this.done = true;
    r.endShift();
  }

  /**
   * A photo finish on the way in: the courier and the drone both within a second or so of the same door.  The world
   * slows for a beat so the last swing reads, once per order.
   */
  _closeCalls() {
    const p = this.player,
      g = this.game;
    for (const o of this.bag) {
      const d = o.drone;
      if (o.photo || !d || !d.racing || o.id !== this.focused?.id) continue;
      const far = flat(p.pos, o.drop),
        eta = d.eta;
      if (far > 55 || eta > 1.6) continue;
      const mine = Math.max(0, far - REACH) / Math.max(8, p.speed);
      if (Math.abs(mine - eta) < 1) {
        o.photo = true;
        g.slowmo(0.35, 1);
        g.audio.play('dive', 0.5, 0.7);
      }
    }
  }

  /** The nearest Halcyon drone in the air, heard where it is (src/audio/audio.js drone). */
  _hum() {
    const g = this.game,
      c = g.camera.position;
    let best = null,
      bd = 1e9;
    for (const list of [this.board, this.bag, this.gone])
      for (const o of list) {
        const d = o.drone;
        if (!d || !d.e || d.e.dead) continue;
        const k = Math.hypot(d.pos.x - c.x, d.pos.y - c.y, d.pos.z - c.z) + (d.racing ? 0 : 60);
        if (k < bd) {
          bd = k;
          best = d;
        }
      }
    g.cam.rival = best && best.phase === 'race' && bd < 90 ? best.pos : null;
    if (!best || bd > 260) return g.audio.drone(0);
    const a = Math.atan2(best.pos.x - c.x, -(best.pos.z - c.z)) + g.cam.yaw,
      near = 1 - bd / 260;
    g.audio.drone(near * near, Math.sin(a), best.cut > 0 ? 1 + best.cut * 1.6 : best.racing ? clamp(best.v / 45, 0.2, 1) : 0.1); // (its motors climb as it winds up)
  }

  /** An order's drone: waiting, racing, or on its way home. */
  _fly(o, dt) {
    const d = o.drone,
      e = d && d.e;
    const m = this.player.mode;
    // the street counts once they are up off it, so an order taken on foot has not lost its bonus as it is picked up
    if (o.state === 'carried' && m !== 'ground' && !o.flown) o.flown = true;
    if (o.state === 'carried' && m === 'ground' && !o.street && (o.flown || o.raced > 3) && !this.player.onRoof) {
      o.street = true;
      if (this.rule.jam && !o.last) this.run.pop('THE STREET: PAY CUT', '#ff705c');
    }
    if (o.state === 'carried' && !o.low) {
      const p = this.player.pos;
      if (p.y >= JAM.high) o.up = true;
      else if ((o.up || o.raced > JAM.secs) && flat(p, o.drop) > JAM.door) {
        o.low = true;
        if (this.rule.jam && !o.last && !o.street) this.run.pop('TOO LOW: BONUS GONE', '#ff705c');
      }
    }
    if (this.dark > 0) return; // its network is down: every one of them hangs where it was, and its time with it
    o.t += dt;
    if (o.state === 'open') o.faded += dt;
    if (!e || e.dead) return;
    if (o.state === 'carried') {
      o.raced += dt;
      if (m === 'ground') o.foot = (o.foot || 0) + dt;
      else if (m === 'wall') o.climb = (o.climb || 0) + dt;
    }
    if (d.phase === 'leave') {
      // off it goes, straight up and away
      d.t += dt;
      d.pos.y += 16 * dt;
      if (d.t > 3) this.ents.removeEnemy(e);
      return;
    }
    const f = this.focused,
      load = this._load(o);
    d.load = load < d.load ? Math.max(load, d.load - dt * 0.3) : load; // two races at once: they are both held up (and the number is seen to climb)
    d.round = o === f && o.state === 'carried' ? this.approach.extra : o.wall;
    if (this.lead && o.state === 'carried' && d.phase === 'race') this._escort(o, dt);
    const there = d.update(dt, this.player.pos, this.player.vel, this.face);
    e.spin = Math.max(d.down, d.wobble);
    if (o.state !== 'carried') return;
    this._passing(o);
    if (!d.shot && d.left < 0.3) {
      d.shot = true;
      this.game.doorShot(o.drop, 'd' + o.id, d.pos); // a frame of the door a beat before it lands
    }
    if (there) {
      const by = flat(this.player.pos, o.drop);
      this.game.showDoorShot('d' + o.id, (by < 70 ? 'By a propeller · ' : 'Halcyon got there first · ') + o.drop.addr);
      this._fail(o, 'late');
    }
  }
  /**
   * The first race of all is flown beside its drone the whole way: it waits for somebody who has lost their way, and is only
   * just beaten to the door.  (The one race it does that in.  There is nothing to lose in it, and what a race is, is what it
   * is there to show.)
   */
  _escort(o, dt) {
    const d = o.drone,
      home = flat(this.player.pos, o.drop) < LEAD.home,
      want = home ? LEAD.win : LEAD.by * Math.sin(o.raced * LEAD.swap);
    // (it makes a run for the door at the end: a race that has been close all the way is not won by seven seconds)
    d.left = Math.max(1.2, d.left - clamp((d.margin - want) * (home ? 1.5 : 0.6), -0.95, home ? LEAD.dash : 1) * dt);
  }
  /** With three in the bag: whose door comes before this one's.  The one being gone for is first, and then the nearer of the others to it. */
  _before(o, f) {
    const other = this.bag.length > 2 && this.bag.find((q) => q !== o && q !== f);
    return other && flat(other.drop, f.drop) < flat(o.drop, f.drop) ? other : f;
  }
  /** The drone of the race they are flying has it in it to cut across them, once (an ace, twice): not in a first race or two, which
   * have enough in them to learn, and not against somebody who keeps losing (EASE). */
  _lunge(dt) {
    // (once it is coming, it comes: tapping the sign for another door is not a way out of it)
    const at = this.run.lunge.on,
      o = (at && this.bag.find((q) => q.drone === at.r)) || this.focused,
      d = o && o.state === 'carried' && !(this.dark > 0) ? o.drone : null,
      ok = d && d.e && !d.e.dead && !this.lead && !this.ease && !(this.coaching && this.tally.strip.length < 3);
    this.run.lunge.update(dt, ok ? d : null, ok ? d.e : null, o && o.ace ? 2 : 1, this.terms.has('elbows'));
  }
  /** The drone of the race they are flying draws them along behind it (src/game/wake.js). */
  _wake(dt) {
    const o = this.focused,
      d = o && o.state === 'carried' && !(this.dark > 0) && !this.terms.has('calm') ? o.drone : null,
      w = this.run.wake;
    w.update(dt, d, d ? d.e : null);
    if (w.t > 0.4 && !(this.run.sayT > 0)) this._tellWake();
  }
  _tellWake() {
    const seen = (this.run.save.data.cues ||= {});
    if ((seen.wake || 0) > 2 || this.said.wake || this.game.hud.saying) return;
    this.said.wake = true;
    seen.wake = (seen.wake || 0) + 1;
    this.game.hud.hintOnce('You are in its wake: stay off the ground and it pulls you back into the race', 4, 0, 3);
  }
  /** The lead changing hands, said as the drone is seen to be passed (or goes by): the race's own small wins and losses. */
  _passing(o) {
    const at = o.drone.passed(this.player.pos);
    if (this.run.sayT > 0) return; // (something of the race's own is still being read)
    if (o.drone.back && !at && this.age > (this.passT || 0)) {
      // left for dead a while ago, and here it is again
      this.passT = this.age + 4;
      this.run.say('It’s catching up', -1);
      this.game.audio.play('beep', 0.5, 0.8);
      this.game.haptic(18);
    }
    if (!at || this.age < (this.passT || 0)) return;
    this.passT = this.age + 4;
    if (at > 0) {
      this.run.addFlow(8);
      this.run.say('In front', 1);
      this.game.audio.play('dash', 0.5, 1.2);
      this.game.haptic(12);
    } else {
      this.run.say('It’s past you', -1);
      this.game.audio.play('deny', 0.3, 1.3);
    }
  }
  /** Sends an order's drone home. */
  _home(o) {
    const d = o.drone;
    if (!d || !d.e || d.e.dead) return;
    d.phase = 'leave';
    d.t = 0;
    d.e.spin = 0;
    if (d.e.cargo) d.e.cargo.visible = false;
  }

  /** What there is to knock out of the sky (src/game/knock.js): every drone in a race, and the payroll. */
  _targets() {
    const out = (this._tg ||= []);
    out.length = 0;
    // (one already hit comes down again only for a boost burned out of the Flow: dear, and worth it in a race that is close)
    const p = this.player,
      kn = this.run.knocker,
      burns = kn.boosting ? kn.burned : this.run.flow >= this.run.mods.burn,
      free = p.dash > 0 && !kn.boosting; // (with a boost in hand, not in a race that is as good as won: that is not worth the Flow, and the boost is theirs to use)
    for (const o of this.bag) {
      const d = o.drone;
      if (!d || !d.e || d.e.dead || !d.racing) continue;
      if (d.hit && !(d.down <= 0 && d.downs < 2 && burns && !(free && d.margin > WON))) continue;
      out.push(
        (d.target ||= {
          key: o.id,
          pos: d.pos,
          r: 2.2,
          knock: (by, square) => this._knock(o, by, square),
          worth: (square) => this._worth(o, square),
          brace: (s) => d.brace(s),
        }),
      );
      d.target.dear = !!d.hit; // (whatever boosts there are)
    }
    if (this.payroll && !this.payroll.leaving) out.push(this.payroll.target);
    return out;
  }

  /** The seconds a hit would cost an order's drone, as it stands. */
  _worth(o, square) {
    return hitWorth(o.drone, square, this.run.mods.bumper ? WRECK : 0, this.terms.has('shell') ? SHELL : 0);
  }
  /** A drone has been hit: out of the race for a few seconds, once each (and once more for a burned boost). */
  _knock(o, by, square = true) {
    const d = o.drone,
      r = this.run,
      down = this._worth(o, square);
    d.knock(down, by);
    d.downs = (d.downs || 0) + 1;
    d.e.flash = 0.25;
    this.tally.knocks++;
    const loot = r.mods.loot ? Math.round(r.mods.loot * this.quote(o).pay) : 0; // the Cat Bell
    r.addCoins(r.mods.knock);
    if (loot) (r.coins += loot), r.pop('+' + loot, '#f5b83d');
    this.did('knock');
    r.say((square ? 'Full hit +' : 'Clipped it +') + down + ' s', 1); // (the number on the sign can be watched going up: no notice about it)
    this.lastEvent = { kind: 'knock', o };
  }

  // ------------------------------------------------------------------ the shift's surprises
  _events(dt) {
    if (this.dark > 0 && (this.dark -= dt) <= 0) {
      this.dark = 0;
      this.game.hud.toast('Halcyon is back online', 'The race is on again');
      this.game.audio.play('beep', 0.6);
    }
    this._payday(dt);
    const e = this.events[0];
    if (!e || this.overtime || this.lead || this.clock > e.at || (this.eventT = (this.eventT || 0) - dt) > 0) return;
    if (this._event(e.kind)) {
      this.events.shift();
      this.eventT = 25; // never two on top of each other
    } else this.eventT = 1.5; // nowhere for it just now: try again in a moment
  }
  _event(kind) {
    const g = this.game;
    if (kind === 'priority') {
      const o = this._newOrder('priority');
      if (!o) return false;
      g.hud.banner('Priority order', 'Triple pay, and an ace has it: lose and that comes out of yours', 'good');
      g.audio.play('call', 0.8);
    } else if (kind === 'blackout') {
      if (!this.bag.some((o) => o.drone?.racing)) return false; // (it is worth nothing with nobody racing)
      this.dark = DARK;
      g.hud.banner('Signal lost', 'Every Halcyon drone is stuck for ' + DARK + ' seconds', 'good');
      g.audio.play('zap', 0.8, 0.6);
    } else if (!this._sendPayroll()) return false;
    g.haptic(20);
    this.lastEvent = { kind };
    return true;
  }
  /** The payroll drone: it comes past and makes off down the longest street there is.  Knock it down and it is yours. */
  _sendPayroll() {
    const p = this.player,
      city = this.world.city,
      y = clamp(p.pos.y, 24, 62),
      hit = {};
    let best = null;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU,
        dx = -Math.sin(a),
        dz = -Math.cos(a),
        free = city.raycast(p.pos.x, y, p.pos.z, dx, 0, dz, 640, hit, false) ? hit.t : 640,
        k = free + 160 * (dx * p.fx + dz * p.fz);
      if (free > 240 && this.world.isMainland(p.pos.x + dx * (free - 30), p.pos.z + dz * (free - 30)) && (!best || k > best.k)) best = { k, dx, dz, free };
    }
    if (!best) return false;
    const pos = { x: p.pos.x + best.dx * 48, y, z: p.pos.z + best.dz * 48 },
      e = this.ents.spawnDrone(pos.x, pos.y, pos.z, { kind: 'courier', track: pos, cargo: 0xf5b83d, tint: '#f5b83d', scale: 1.5, coins: 0 });
    e.cargo.visible = true;
    const pay = Math.round(((45 + 10 * this.L) * this._heatK()) / 5) * 5; // (the longer the streak, the more a second is worth: so is this)
    this.payroll = {
      e,
      pos,
      dx: best.dx,
      dz: best.dz,
      left: best.free - 48 - 30,
      t: 0,
      pin: this.ents.spawnBeacon(pos.x, pos.y, pos.z, 0xf5b83d, 5, 30, 3),
      target: { key: 'payroll', pos, r: 3, knock: () => this._robbed(pay) },
    };
    this.game.hud.banner('Payroll drone', 'Catch it and knock it down: ' + Math.round(pay * this.run.mods.coinMult) + ' tips', 'good');
    this.game.audio.play('ring', 0.8);
    return true;
  }
  _payday(dt) {
    const q = this.payroll;
    if (!q) return;
    q.t += dt;
    if (!q.leaving) {
      // it hurries when you close in, and never quite enough
      const p = this.player.pos,
        d = Math.hypot(q.pos.x - p.x, q.pos.z - p.z),
        v = (d < 30 ? 18 : d > 90 ? 11 : 15) * Math.min(1, 0.3 + q.t * 0.4);
      q.pos.x += q.dx * v * dt;
      q.pos.z += q.dz * v * dt;
      q.left -= v * dt;
      q.pin.pos.set(q.pos.x, q.pos.y, q.pos.z);
      if (q.left <= 0 || q.t > 45) {
        q.leaving = true;
        q.t = 0;
        this.ents.removeBeacon(q.pin);
        q.pin = null;
      }
    } else {
      q.pos.y += 16 * dt;
      if (q.t > 4) {
        this.ents.removeEnemy(q.e);
        this.payroll = null;
      }
    }
  }
  _robbed(pay) {
    const q = this.payroll,
      got = this.run.addCoins(pay);
    if (q.pin) this.ents.removeBeacon(q.pin);
    this.ents.kill(q.e);
    this.payroll = null;
    this.tally.knocks++;
    this.tally.payroll = Math.round(got);
    this.game.hud.banner('Payday', '+' + Math.round(got) + ' tips off the back of a drone', 'good');
    this.game.audio.play('coin', 1);
    this.game.audio.play('success', 0.6);
    this.game.snap('The payroll drone', 6);
    this.lastEvent = { kind: 'payday' };
  }
  /** Combos forming and breaking as the bag changes: a caption when one forms, and the Pair bonus marked on its orders. */
  _combos(list) {
    const had = this.combos.map((c) => c.id);
    for (const c of list)
      if (!had.includes(c.id)) {
        this.tally.combos++;
        this.game.hud.toast('Combo · ' + c.name, c.text);
        this.game.audio.play('signal', 0.5, 1.3);
      }
    this.combos = list;
    if (list.some((c) => c.id === 'pair')) {
      const types = this.bag.map((o) => o.type);
      for (const o of this.bag) if (types.filter((t) => t === o.type).length > 1) o.pair = true;
    }
  }
  _collect(o) {
    const g = this.game;
    if (this.bag.length >= this.player.stats.bag) {
      if (!o.fullWarned) {
        o.fullWarned = true;
        g.hud.toast('Bag full', 'Drop something off first');
        g.audio.play('deny', 0.5);
      }
      return;
    }
    this.board.splice(this.board.indexOf(o), 1);
    this.ents.removeBeacon(o.pin);
    this._take(o);
    this.lastEvent = { kind: 'collect', o };
  }

  /** Into the bag it goes, and the race is on. */
  _take(o) {
    const g = this.game,
      r = this.run,
      d = o.drone;
    o.value = this.rule.market ? Math.max(MARKET.low, MARKET.top - MARKET.rate * o.faded) : 1; // Market hours: what it was worth when it was taken
    o.stake = this.stakeOf(o); // (fixed from here)
    o.state = 'carried';
    o.parcel = new Parcel(o.type, r.mods);
    // the drone is timed now, at the pace the streak has brought it to
    const time = this._time(o);
    const after = this._after();
    d.retime(time + Math.min(0, after));
    d.go(after);
    o.par = d.eta;
    if (o.parcel.def.curtain) o.parcel.deadline = o.parcel.def.curtain * o.par; // a good route makes it, a fall on the way does not
    if (this._stacks(o)) {
      o.stacked = true;
      for (const b of this.bag) b.stacked = true;
    }
    this.bag.push(o);
    if (o.last) for (const q of [...this.board]) this._drop(q); // (one or the other)
    this.player.doorFor = null;
    this.player.doorDone();
    this._coach('drop', 'Teal pin: that door, before the drone', 0, true);
    // the first time any courier carries a kind of package, say what it asks for (once per save)
    const seen = (r.save.data.settings.pkgSeen ||= {});
    if (!seen[o.type] && !this.lead && !(this.coaching && this.tally.strip.length < 3)) {
      seen[o.type] = 1;
      this.lines.push({ text: o.def.name + ': ' + o.def.desc.replace(/\.$/, ''), at: this.age + 1.5 });
    }
    o.pin = this.ents.spawnBeacon(o.drop.x, o.drop.y, o.drop.z, hex(DROP_COLOR), 7, 120, 1);
    this.focusId = this._urgent()?.id ?? o.id;
    this._throw(this.focused);
    // straight out of one door and through the next: the Flow keeps up
    r.addFlow(this.sinceDrop < 9 ? 14 : 6);
    this.sincePick = 0;
    if (!this.won) r.say(o.last ? 'Last call' : 'Race on', o.ace ? -1 : 0); // (a win still being read is not talked over)
    g.audio.play('signal', 0.8);
    g.audio.play('start', 0.35, 1.25);
    g.haptic(12);
    this.spawnT = Math.min(this.spawnT, 1.2);
  }

  /**
   * An order taken throws the courier on, the clearest way there is toward its door: a race opens flat out and pointed the
   * right way.  (Only out of the air, off a line or off the ground: whoever is on a wall has their own way to go.)
   */
  _throw(o) {
    const p = this.player,
      city = this.world.city,
      hit = {},
      to = Math.atan2(o.drop.z - p.pos.z, o.drop.x - p.pos.x),
      far = Math.min(90, flat(o.drop, p.pos));
    let best = null,
      most = 0;
    for (let i = -8; i <= 8; i++) {
      const a = to + i * 0.2,
        x = Math.cos(a),
        z = Math.sin(a),
        free = city.raycast(p.pos.x, p.pos.y + 3, p.pos.z, x, 0.1, z, far, hit, false) ? hit.t : far,
        k = (1.5 * free) / far + Math.cos(i * 0.2);
      if (free > THROW.clear && k > most) (most = k), (best = { x, z });
    }
    if (!best) return;
    const v = clamp(p.speed + 4, THROW.min, THROW.max);
    if (p.fling(best.x * v, Math.max(THROW.up, p.vel.y), best.z * v)) p.face(best.x, best.z);
  }

  _deliver(o) {
    const g = this.game,
      r = this.run,
      t = this.tally;
    if (o.drone) (o.drone.via = null), (o.drone.round = 0); // (they are at this door: nothing is in the way of it now, and no other door comes first)
    this._form(o);
    const lead = o.drone ? Math.max(0, o.drone.gauge(this.player.pos)) : 0, // (the number on the sign as it is handed over)
      photo = lead < 1.2 && !!o.drone && o.drone.phase === 'race';
    this.atDoor = true;
    this._openTricks();
    this.atDoor = false;
    o.parcel.arrive(lead);
    this.bag.splice(this.bag.indexOf(o), 1);
    this.ents.removeBeacon(o.pin);
    o.pin = null;
    o.state = 'done';
    this._home(o); // the drone gives up and goes home
    this.gone.push(o);
    const price = o.pay * o.parcel.worth * this._stackK(o) * (this.final && !o.last ? FINAL.pay : 1),
      pay = price * this._heatK() * (1 + this._modK(o, lead)),
      asked = pay * (1 - 1 / (1 + o.parcel.bonus * (1 + (r.mods.asks || 0)))),
      tip = price * this._heatK() * this._flowK(), // a share of the pay for every tier of Flow
      all = r.mods.coinMult, // rain, Rush Hour, the Red Ledger
      paid = r.addCoins(pay + tip);
    t.delivered++;
    t.pay += pay * all;
    t.tips += tip * all;
    t.asks += asked * all;
    t.lead += lead;
    if (o.stacked) t.stacked++;
    if (o.ace) t.aces++;
    if (o.last) (t.last = 'won'), (t.big = o.ace);
    t.byType[o.type] = (t.byType[o.type] || 0) + 1;
    if (!t.best || paid > t.best.paid) t.best = { type: o.type, paid: Math.round(paid), addr: o.drop.addr };
    r.addFlow(photo ? 20 : 12);
    r.hush = Math.max(r.hush, 1.3); // (the door is the news: no word about how it was got to)
    r.callsDone++;
    t.strip.push(o.last && o.ace ? 'a' : photo ? 'p' : 'd');
    if (!this.lead) {
      this.streak = Math.min(HEAT.max, Math.max(this.streak, o.grudge) + this._wins(lead)); // (a first shift is for finding out how it goes, not for running up a streak the second has to live with)
      this.ease = Math.max(0, this.ease - 1);
      t.streak = Math.max(t.streak, this.streak);
    }
    this._keep();
    this._print(o, photo);
    if (photo) {
      t.photo++;
      g.snap('Photo finish · by ' + lead.toFixed(1) + ' s', 5);
    }
    const did = o.parcel.done >= 0.99 ? o.parcel.ask.did : '',
      cond = o.parcel.cond < 1 ? Math.round(o.parcel.cond * 100) + '% intact' : '';
    // the win, in two places and each thing said once: what it paid and by how much in the middle of the screen, and on
    // the sign, where the race was, what kind of a win it was and what the next one is worth for it
    const by = (lead < 9.95 ? lead.toFixed(1) : Math.round(lead)) + ' s ahead',
      wins = o.last ? 1 : this._wins(lead);
    this.won = {
      t: o.last ? 2.4 : 1.6,
      a: o.last
        ? o.ace
          ? 'Beat the ace'
          : 'Last call won'
        : o.grudge
          ? 'Streak won back'
          : photo
            ? 'Photo finish'
            : wins > 2
              ? 'Runaway win'
              : wins > 1
                ? 'Clear win'
                : 'Delivered',
      b: wins > 1 ? 'Counts as ' + (wins > 2 ? 'three' : 'two') : did || cond ? (did || cond)[0].toUpperCase() + (did || cond).slice(1) : o.drop.addr,
      by,
      pay: Math.round(paid),
      heat: !this.lead && this.streak > 1 && !o.last ? this.streak : 0,
    };
    r.say('+' + this.won.pay, 1, by);
    g.audio.play('success', 1, 1 + Math.min(0.3, this.streak * 0.03));
    g.haptic(25);
    // a regular's story moves on a line (it was told on the sign as their package was picked up: src/ui/dispatchhud.js)
    if (o.regular) {
      const got = (r.save.data.regulars ||= {});
      got[o.regular.id] = Math.max(got[o.regular.id] || 0, o.regular.beat + 1);
      if (o.regular.last) this._keepsake(o.regular);
      t.regulars = (t.regulars || 0) + 1;
    }
    this.sinceDrop = 0;
    this.player.doorFor = null;
    this.player.doorDone();
    this.restT = o.last ? 2 : 1.2;
    if (o.stacked) this._know('stack');
    this._clear(o.drop);
    this.focusId = this._urgent()?.id ?? null;
    this.lastEvent = { kind: 'deliver', o, paid, lead };
    if (this.lead) {
      // that was the first of all: now the board opens and the clock starts
      this.lead = false;
      this._newOrder();
      return;
    }
    // what the mods make of it
    if (r.mods.extra && !this.overtime) {
      // Time and a Half (once the last minute has started, a minute is the most there is)
      const more = this.final ? clamp(FINAL.at - this.clock, 0, r.mods.extra) : r.mods.extra;
      this.clock += more;
      if (more >= 1) r.pop('+' + Math.round(more) + ' S', '#39c9bd');
    }
    r.relay();
    if (this.streak > 1 && t.delivered > 3) this._coach('heat', 'Every win in a row pays more, and brings quicker drones', 2);
    if ((this.terms.has('short') ? FEWER : DRAFTS).has(t.delivered) && !this.overtime && this.clock > 12) this.draftT = 1.1; // once the delivery has been read
  }

  /**
   * What the shift has done so far goes in the save with every delivery, so an app closed (or killed) in the middle of
   * one costs nothing that was already handed over (src/game/campaign.js bankPending).
   */
  _keep() {
    const r = this.run,
      d = r.save.data;
    if (r.daily) {
      // (it has no record of its own to settle from, and no streak: only what it has paid)
      delete d.owe;
      if (this.tally.delivered) d.pending = { daily: r.daily, got: this.tally.delivered, pay: Math.round(r.coins), calls: r.callsDone };
      return r.save.commit();
    }
    d.streak = this.streak;
    d.ease = this.ease;
    delete d.left;
    delete d.owe;
    d.bestStreak = Math.max(d.bestStreak || 0, this.streak);
    if (this.tally.delivered) d.pending = { id: this.district, got: this.counts, ink: r.ink, pay: Math.round(r.coins), calls: r.callsDone };
    r.save.commit();
  }
  /** ...and what has been made since the last of them (a knock, a payroll drone, a patch won back), for when the app is left or the shift started over. */
  paid() {
    const p = this.run.save.data.pending;
    if (p) p.pay = Math.round(this.run.coins);
  }
  /** Left with a race still on: that is a race lost, for the streak and for whatever was bet on it. */
  walkOut() {
    const d = this.run.save.data,
      out = this.bag.filter((o) => !o.last);
    if (this.lead || !out.length) return; // (there is nothing to lose on the last call)
    out.splice(0, this.run.insuredLeft()); // Insurance: this one too
    if (!out.length) return;
    for (const o of out) this._pay(o);
    this.paid();
    delete d.owe;
    if (this.run.daily) return;
    const ease = this.ease;
    for (let i = 0; i < out.length; i++) this._beaten();
    this.ease = ease; // (nobody is given slower drones for leaving)
    d.streak = this.streak;
    delete d.left;
  }
  /**
   * The app is being left, and may never come back.  A race that was being won costs nothing; one that was being lost is
   * put down as lost, or closing the app would be the way out of every one of them (campaign.js bankPending settles it).
   */
  park() {
    const d = this.run.save.data,
      losing = this.lead || this.done ? [] : this.bag.filter((o) => !o.last && o.drone.margin < 0);
    delete d.left;
    delete d.owe;
    delete d.steep;
    this.paid();
    losing.splice(0, this.run.insuredLeft());
    if (!losing.length) return;
    if (!this.run.daily) d.left = losing.length;
    if (this.terms.has('steep')) d.steep = 1;
    d.owe = Math.round(losing.reduce((n, o) => n + o.stake, 0));
  }
  /** What losing a race does to the ones after it: half the streak (all of it, up a steep drop), or slower drones when there is none. */
  _beaten() {
    if (this.streak < 1) this.ease = Math.min(EASE.max, this.ease + 1);
    this.streak = beaten(this.streak, this.terms.has('steep'));
  }
  /**
   * What is bet on an order: with an ace on it, all that it would pay as it is taken; with the Red Ledger in the pocket,
   * half of that on any of them.  Never more than a third of what the shift has made and is not bet already, so no one race (or two) can empty it.  Set as it
   * is taken, and on the sign from before then until the race is over.
   */
  stakeOf(o) {
    if (o.last || this.lead) return 0;
    if (o.state === 'carried') return o.stake || 0;
    const owe = o.ace ? 1 : this.run.mods.owe;
    const out = this.bag.reduce((n, q) => n + (q.stake || 0), 0); // (what is on the other race already is not there to be bet again)
    if (!owe) return 0;
    const more = 1 + this._modK(o) + this._flowK(),
      sure = more - this._relayK(); // (Relay's share is only there for somebody quick: it is not bet on)
    return Math.round(clamp((this.run.coins - out) * MOST_BET, 0, (owe * this.quote(o).pay * sure) / more / this._bountyK(o)));
  }
  /** What the sign says is bet on an order: nothing, for as long as the next loss is insured. */
  owes(o) {
    return this.run.insuredLeft() > 0 ? 0 : this.stakeOf(o);
  }
  /** A bet lost: out of what the shift has made, and never more than there is.  Returns what went. */
  _pay(o) {
    const n = Math.min(Math.round(this.run.coins), o.stake || 0);
    this.run.coins -= n;
    this.tally.staked += n;
    return n;
  }
  /** Bounty: an ace is worth half as much again (and no more is bet on it). */
  _bountyK(o) {
    return this.run.mods.bounty && o.ace && !o.last ? ACE.bounty : 1;
  }
  /** Tricks still in the air at the door count: it is where the best ones are thrown. */
  _openTricks() {
    const p = this.player,
      r = this.run;
    let n = 0;
    for (const c of p.chain) if (c.move && !c.paid) (c.paid = true), n++;
    for (let i = 0; i < n; i++) this.did('trick');
    if (n) this.shown(n);
  }
  /** Tricks landed (or thrown at the door) with something in the bag: Showboat pays for them. */
  shown(n) {
    for (const o of this.bag) o.shown = Math.min(SHOWN, (o.shown || 0) + n);
  }

  /** Offers a long way from the door just reached are let go, and so are ones whose door would be back the way they came: the next come up here, and ahead. */
  _clear(at) {
    if (this.lead || this.overtime) return;
    for (const o of [...this.board])
      if (flat(o.pick, at) > FAR || !onward(at, o.pick, o.drop, -0.2)) {
        if (o.priority) this.again = true; // (it is worth too much to be left half a mile back: it follows them)
        this._drop(o);
      }
    this.spawnT = Math.min(this.spawnT, 0.3);
  }
  /** Takes an open order down: its drone goes off with it, and nothing is said. */
  _drop(o) {
    this.board.splice(this.board.indexOf(o), 1);
    this.grudge = Math.max(this.grudge, o.grudge); // (a rematch comes along, for as long as nobody has flown it)
    if (o.pin) this.ents.removeBeacon(o.pin);
    o.pin = null;
    o.state = 'closed';
    this._home(o);
    if (o.drone?.e?.cargo) o.drone.e.cargo.visible = true;
    this.gone.push(o);
    if (this.focusId === o.id) this.focusId = this._urgent()?.id ?? null;
  }

  /** A story heard out: its teller gives the courier something to remember them by (src/game/keepsakes.js). */
  _keepsake(who) {
    const k = KEEP_OF[who.id],
      keeps = (this.run.save.data.keeps ||= {});
    if (!k || keeps[k.id]) return;
    keeps[k.id] = 1;
    this.run.gifts.push({ type: 'keep', keep: k, who: who.name });
    this.game.hud.toast('From ' + who.name + ': ' + k.name, isCharm(k) ? k.plus : 'A line of your own, to fly on');
  }
  /** What an order is worth over its price: for being carried with another, a little more for two of a kind (Pair), and for an ace with Bounty. */
  _stackK(o, stacked = o.stacked, pair = o.pair) {
    const m = this.run.mods; // Double Up, Bounty
    return this._ruleK(o) * (stacked ? (m.double ? 2.2 : STACK.pay) : m.double ? 0.9 : 1) * (pair ? PAIR : 1) * this._bountyK(o);
  }
  /** What the district's own rule makes of its price: the market falling, the street kept off. */
  _ruleK(o) {
    if (o.last) return 1;
    const market = this.rule.market ? (o.value ?? Math.max(MARKET.low, MARKET.top - MARKET.rate * o.faded)) : 1;
    return market * (this.rule.jam ? (o.street ? JAM.street : o.low ? 1 : JAM.clear) : 1) * (this.rule.roofs && o.drop.y > ROOF.any ? ROOF.pay : 1);
  }
  /** What the race mods add to its pay, as a share of what it pays with the streak on it; `lead`: how far ahead of the drone it is handed over. */
  _modK(o, lead = 0) {
    const m = this.run.mods;
    return (
      (m.lead || 0) * Math.min(LEAD_MOST, lead) + // Head Start
      this._relayK() +
      (m.showboat || 0) * (o.shown || 0) // Showboat
    );
  }
  /** Relay: the next door within so many seconds of the last. */
  _relayK() {
    return this.run.mods.relay && this.sinceDrop < RELAY.secs ? RELAY.pay : 0;
  }
  /** Whether taking this one now would be carrying two at once, and not just starting the next race on a doorstep. */
  _stacks(o) {
    const n = this.bag.length;
    return n > 0 && n < this.player.stats.bag && this.bag.every((b) => flat(b.drop, o.pick) > STACK.near && flat(b.drop, this.player.pos) > STACK.near);
  }
  /** How much of its pace an order's drone keeps: less of it while the order is carried with another. */
  _load(o) {
    return o.stacked && this.bag.length > 1 ? LOAD : 1;
  }
  /** What the streak is worth, as things stand. */
  _heatK() {
    return heatPay(this.streak);
  }
  /**
   * What the Flow adds to an order's pay, as a share of what the streak has brought it to: a tenth for every tier past the
   * first.  (Of the pay as it stands and not of the bare price, so what a boost burns is worth keeping at any streak.)
   */
  _flowK() {
    const r = this.run;
    if (r.mods.highRoller) return r.tier >= 5 ? r.mods.highRoller : 0; // High Roller: all or nothing
    return FLOW_PAY * (r.tier - 1);
  }

  /** A delivery brings the blocks round its door back in colour, more of them the better it was done. */
  _print(o, photo) {
    const r = this.run,
      g = this.game,
      p0 = this.raid?.stains.length ? g.world.media.wash(o.drop.x, o.drop.z) : null;
    if (p0) return this._washed(p0);
    const R = 215 + 22 * (r.tier - 1) + (o.stacked ? 35 : 0) + (photo ? 40 : 0),
      q = this._splash(o.drop, R);
    if (!q) return;
    r.ink.push(q);
    r.hush = 1.3;
    this.ents.fx.burst(this.player.pos.x, this.player.pos.y + 0.6, this.player.pos.z, 0x2fc7b5, 34, 15, 0.7, 0.9, 7);
    this.ents.fx.burst(this.player.pos.x, this.player.pos.y + 0.6, this.player.pos.z, 0xffc72c, 24, 12, 0.55, 0.8, 7);
    g.cam.lookOut();
    g.audio.play('splash', 0.4, 1.35);
    g.slowmo(0.45, photo || o.last ? 0.9 : 0.5); // (a beat to see it in)
  }
  /** The colour runs on from the door the way the courier is going, so it is the street in front of them that comes back. */
  _splash(at, R) {
    const m = this.game.world.media,
      v = this.player.vel,
      l = Math.hypot(v.x, v.z),
      id = m.districtAt(at.x, at.z);
    for (const k of l > 6 ? [0.55, 0.3] : []) {
      const x = at.x + (v.x / l) * R * k,
        z = at.z + (v.z / l) * R * k;
      if (m.districtAt(x, z) === id) return m.splash(x, z, R, at);
    }
    return m.splash(at.x, at.z, R);
  }
  /** A stain of a raid washed out; the last of them ends it. */
  _washed(q) {
    const r = this.run,
      g = this.game,
      n = this.raid.n,
      left = washStain(r.save, q[0], q[1]);
    this.tally.washed = (this.tally.washed || 0) + 1;
    r.hush = 1.3;
    g.audio.play('splash', 0.4, 1.35);
    if (left) return g.hud.toast('Stain washed out', left + ' to go');
    this.tally.held = true;
    const tips = r.addCoins(RAID.bonus * n);
    this.news.push({ t: 1.7, a: 'Raid over', b: r.chapter.name + ' stays free · ' + Math.round(tips) + ' tips from the block' }); // once the delivery has been read
    g.snap('The raid on ' + this.run.chapter.name, 6);
  }
  /**
   * What an order pays as things stand: its price, what is left of the package, the bonuses it has earned, the streak
   * and what the Flow adds.  `extra`: what taking it now, on top of the one in the bag, would add across the two of them.
   */
  quote(o) {
    const k = this.run.mods.coinMult * (this.final && !o.last ? FINAL.pay : 1),
      now = (q) =>
        q.pay *
        (q.parcel ? q.parcel.worth : (q.worth ??= new Parcel(q.type, this.run.mods).worth)) *
        k *
        this._heatK() *
        (1 + this._modK(q, q.state === 'carried' ? Math.max(0, q.drone.margin) : 0) + this._flowK()),
      pay = now(o) * this._stackK(o);
    let extra = 0;
    if (o.state === 'open' && this._stacks(o)) {
      const more = (q, pair) => now(q) * (this._stackK(q, true, pair) - this._stackK(q));
      extra = more(
        o,
        this.bag.some((b) => b.type === o.type),
      );
      for (const b of this.bag) extra += more(b, b.pair || b.type === o.type);
    }
    return { pay, extra };
  }

  /**
   * Two orders handed over one after the other, `a` first, by somebody who is at `at` in `t` seconds and is as good as
   * the drones: the smaller of the two leads there would be (seconds).
   */
  _both(a, b, at, t = 0) {
    const left = (o) => {
        const D = o.drone;
        return o.state === 'open' ? this._time(o) + this._after() : Math.max(0, D.down + D.wait + D.left - t * this._load(o)); // (one still open sets off when it is taken)
      },
      go = (from, o) => asFlown(from, o.drop) / o.drone.par + o.wall,
      one = go(at, a),
      held = left(b) / LOAD;
    return Math.min(left(a) / LOAD - one, (held <= one ? held : one + left(b) - one * LOAD) - one - go(a.drop, b)); // (the second drone is only held up until the first is beaten)
  }
  /** How it would stand after going round by `q` to take it too, and then to the two doors the better way round. */
  detour(q) {
    const o = this.focused,
      t = asFlown(this.player.pos, q.pick) / o.drone.par;
    return Math.max(this._both(o, q, q.pick, t), this._both(q, o, q.pick, t));
  }

  /** Whether an open order is on the way to the door being raced for: close to pick up, and going to much the same place. */
  onTheWay(q) {
    const o = this.focused;
    if (!o || o.state !== 'carried' || q.state !== 'open' || !this._stacks(q)) return false;
    const a = this.player.pos,
      more = flat(a, q.pick) + flat(q.pick, o.drop) - flat(a, o.drop);
    return more < 110 && flat(q.drop, o.drop) < 230;
  }

  /**
   * How fast the courier got from door to door in the race that is just over, as the crow flies: a drone that quick would
   * have drawn level with them.  (One lost counts too, for as far behind as they were.)
   */
  _form(o) {
    if (this.coaching) {
      // (MEET: what was knocked off the drone counts as time flown faster, the latest says the most, and the first of all is slow
      // going, with everything in it new)
      const f = this.flown,
        secs = this.lead ? o.raced * MEET.first : o.par - o.drone.gauge(this.player.pos);
      f[0] = f[0] * MEET.keep + o.crow;
      f[1] = f[1] * MEET.keep + Math.max(3, secs);
    }
    if (this.lead || o.stacked || !o.drone) return; // (two at once is a longer way round, and says nothing about one)
    const secs = o.par - o.drone.gauge(this.player.pos) - 1 - o.wall,
      form = (this.run.save.data.form ||= []);
    form.push(+(o.crow / Math.max(3, secs)).toFixed(1));
    if (form.length > FORM) form.splice(0, form.length - FORM);
  }
  /** The chance of beating this order's drone, in tenths, by how the courier's last few races would have gone against it; null: too few to say. */
  odds(o) {
    const form = this.run.save.data.form || [];
    if (form.length < 3) return null;
    const t = this._time(o) + this._after();
    return Math.round((10 * (form.filter((v) => o.crow / v + 1 + o.wall < t).length + LUCK.races * LUCK.won)) / (form.length + LUCK.races));
  }

  /** A race lost, or a package broken: half the streak, and whatever was bet on it. */
  _fail(o, why) {
    const g = this.game,
      r = this.run;
    const i = this.bag.indexOf(o);
    if (i < 0) return;
    if (why === 'late') this._form(o);
    const worth = Math.round(this.quote(o).pay);
    this.bag.splice(i, 1);
    this.ents.removeBeacon(o.pin);
    o.pin = null;
    o.state = why;
    this._home(o);
    this.gone.push(o);
    if (this.focusId === o.id) this.focusId = this._urgent()?.id ?? null;
    this.lastEvent = { kind: why, o };
    const [by, how] = this._why(o),
      what = why === 'late' ? 'Beaten by ' + by + ' s' : o.type === 'coffee' ? 'Spilled' : o.type === 'fragile' ? 'Broken' : 'Ruined';
    if (this.lead) return g.hud.toast(why === 'late' ? what : 'Broken on the way', 'No harm done: here is another');
    this.tally[why]++;
    this.tally.strip.push('x');
    this.restT = 2;
    if (o.last) {
      // nothing to lose on the last call but the call
      this.tally.last = 'lost';
      if (why === 'late') (this.tally.lastBy = by), (this.tally.lastPay = worth);
      g.hud.banner(what, (how ? how + ' · ' : '') + (o.ace ? 'The ace had it. Next time' : 'Next time'), 'bad');
      g.audio.play('fail');
      return;
    }
    if (r.insured(what)) return this._clear(this.player.pos); // (nothing lost but the race)
    const had = this.streak,
      paid = this._pay(o),
      again = had >= GRUDGE && !o.grudge && !this.overtime;
    this._beaten();
    // said where a win is said, and as plainly: by how much, why, and what it has cost
    this.won = {
      bad: true,
      t: 2,
      a: what,
      b: [paid ? '−' + paid + ' tips' : '', again ? (paid ? 'rematch' : 'Rematch for your ' + had) : how].filter(Boolean).join(' · ') || o.drop.addr,
      heat: had > 1 ? this.streak : 0,
      from: had > 1 ? had : 0,
    };
    r.setback();
    if (again) this.grudge = Math.max(this.grudge, had); // (it will be back; and with two lost together, for what there was before the first)
    this._keep();
    this._clear(this.player.pos);
  }
  /** How many wins one by so many seconds is worth to the streak: the further out of the drones' reach, the sooner they are quicker. */
  _wins(lead) {
    return this.coaching || lead < HEAT.clear ? 1 : lead < HEAT.street ? 2 : 3;
  }
  /** How a race was lost: by how many seconds, and what the time went on. */
  _why(o) {
    const p = this.player,
      by = Math.max(0.1, o.drone ? -o.drone.gauge(p.pos) : 0), // (the number the sign had)
      spent = o.foot > 4 && o.foot >= (o.climb || 0) ? Math.round(o.foot) + ' s on foot' : o.climb > 4 ? Math.round(o.climb) + ' s on walls' : '';
    return [by < 9.95 ? by.toFixed(1) : Math.round(by), spent || (!o.drone.hit && p.dash >= p.stats.dashCharges ? 'Your boosts were full' : '')];
  }

  /** The last minute of the clock: everything handed over from here on pays half as much again. */
  _lastMinute() {
    this.final = true;
    this.game.hud.banner('Last minute', 'Every delivery pays half as much again', 'warn');
    this.game.audio.play('ring', 0.8);
    this.game.audio.hurry?.(true);
    this.game.haptic(20);
  }

  /** Time's up: the orders nobody took are let go.  What is in the bag goes out in overtime, and then the last call. */
  _closeBoard() {
    this.clock = 0;
    this.overtime = true;
    for (const o of [...this.board]) this._drop(o);
    this.final = true;
    if (this.bag.length) this.game.hud.banner('Overtime', 'Finish what you are carrying. Then the last call', 'warn');
  }

  /** The order to go for: of two in the bag the one that is better first, else the one whose drone is closest, or the nearest pickup. */
  _urgent() {
    if (this.bag.length === 2) {
      const [a, b] = this.bag,
        at = this.player.pos;
      return this._both(a, b, at) >= this._both(b, a, at) ? a : b;
    }
    if (this.bag.length) return this.bag.reduce((a, b) => (this.droneETA(b) < this.droneETA(a) ? b : a));
    const p = this.player.pos;
    let best = null,
      bd = 1e9;
    for (const o of this.board) {
      const d = flat(o.pick, p) + (o.ace ? 1e4 : 0); // (never an ace while there is another: that one is for them to go for)
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }

  /** Whether the courier is heading for a place (or is as good as there). */
  _toward(q, least) {
    const p = this.player,
      dx = q.x - p.pos.x,
      dz = q.z - p.pos.z,
      far = Math.hypot(dx, dz),
      v = Math.hypot(p.vel.x, p.vel.z) > 4 ? p.vel : { x: p.fx, z: p.fz };
    return far < 9 || (dx * v.x + dz * v.z) / (far * (Math.hypot(v.x, v.z) || 1)) > least;
  }
  /** An ace is a bet, and nobody makes one by going past: it is the one being gone for, or they have stopped at it, or it is flown through to be carried with another. */
  _meant(o) {
    if (!o.ace || o.at > STAY) return true;
    return o === this.focused || (this.bag.length > 0 && this.onTheWay(o)); // (the sign offers it as one of the two: "Both +291 −147")
  }
  /** Point the waypoint at an order (a tap on its card). */
  focus(id) {
    if (this._find(id)) this.focusId = id;
    this.aimT = -3; // (asked for: it takes more than a glance the other way to change it)
  }
  /** With nothing in the bag, the pin flown at is the one gone for: no card to tap, and no list to read. */
  _aim(dt) {
    const p = this.player,
      now = this.focused,
      v = p.vel,
      sp = Math.hypot(v.x, v.z);
    if (this.bag.length || this.board.length < 2 || sp < 7 || p.mode === 'zip') return void (this.aimT = Math.min(0, this.aimT || 0));
    const on = (o) => ((o.pick.x - p.pos.x) * v.x + (o.pick.z - p.pos.z) * v.z) / (sp * (flat(o.pick, p.pos) || 1));
    let best = null,
      bd = 1e9;
    for (const o of this.board) {
      const far = flat(o.pick, p.pos),
        k = far * (2 - on(o));
      if (on(o) > AIM.cos && far < AIM.far && k < bd) (bd = k), (best = o);
    }
    if (!best || best === now || (now && on(now) > AIM.cos && flat(now.pick, p.pos) < flat(best.pick, p.pos)))
      return void (this.aimT = Math.min(0, this.aimT || 0));
    if ((this.aimT = (this.aimT || 0) + dt) < AIM.secs * (best.ace ? 2 : 1)) return; // (a bet is not made by a glance)
    this.aimT = 0;
    this.focusId = best.id;
    this.game.audio.play('tab', 0.5, 1.2);
    this.game.haptic(10);
  }

  get focused() {
    return (this.focusId && this._find(this.focusId)) || this._urgent();
  }

  /** Where the HUD points: the focused order's pickup, or its drop once it is in the bag. */
  waypoint() {
    const o = this.focused;
    if (!o) return null;
    const s = o.state === 'open' ? o.pick : o.drop;
    return { x: s.x, y: s.y + 1.5, z: s.z, color: o.state === 'open' ? PICK_COLOR : DROP_COLOR, addr: s.addr, order: o };
  }

  /** Every Halcyon drone in the air for this shift. */
  *drones() {
    for (const list of [this.bag, this.board, this.gone]) for (const o of list) if (o.drone && o.drone.e && !o.drone.e.dead) yield o.drone.e;
  }

  // ------------------------------------------------------------------ the bag in the swing
  /** How the bag flies this frame (src/player/player.js reads `carry`), and the speed cap it allows. */
  get carry() {
    return bagCarry(this.bag);
  }
  get speedK() {
    return bagSpeed(this.bag);
  }

  /** Something the courier did that a package may have asked for: 'trick', 'perfect', 'dive', 'knock' or 'wallrun'. */
  did(what) {
    for (const o of this.bag) {
      const full = o.parcel.done >= 1,
        got = o.parcel.did(what);
      if (got > 0) {
        this.run.pop('+' + Math.round(got * 100 * (1 + (this.run.mods.asks || 0))) + '%', o.def.ink);
        if (!full && o.parcel.done >= 1) this._full(o);
      }
    }
  }
  /** A package has had all it asked for. */
  _full(o) {
    if (this.atDoor) return; // (the sign is about to say so)
    this.game.audio.play('tierUp', 0.5, 1.2);
    this.run.pop('Full bonus', o.def.ink);
  }

  /** Player events, handed to every package in the bag. */
  onLand(impact, rolled) {
    for (const o of this.bag) {
      const had = !o.parcel.lost && o.parcel.bonus > 0;
      this._hurtFx(o, o.parcel.land(impact, rolled));
      if (had && o.parcel.lost) this.run.pop('BONUS GONE', '#ff705c');
    }
  }
  onKnock(k) {
    for (const o of this.bag) this._hurtFx(o, o.parcel.knock(k));
  }
  onBail() {
    for (const o of this.bag) this._hurtFx(o, o.parcel.bail());
  }
  _hurtFx(o, lost, quiet = false) {
    if (!(lost > 0.01)) return;
    const g = this.game;
    if (!quiet) this.run.pop(o.type === 'coffee' ? 'SPLASH' : 'CRACK', o.def.ink);
    g.audio.play('hurt', 0.25, 1.4);
    g.haptic(15);
    if (!o.warned && o.parcel.cond < 0.45 && !o.parcel.broken) {
      o.warned = true;
      g.hud.toast(o.def.name + ' is in a bad way', 'Go easy: ' + Math.round(o.parcel.cond * 100) + '% left');
    }
  }
  // ------------------------------------------------------------------ end
  dispose() {
    this.done = true;
    this.game.audio.drone(0);
    this.game.audio.hurry?.(false);
    this.game.cam.rival = null;
    for (const o of [...this.board, ...this.bag, ...this.gone]) {
      if (o.pin) this.ents.removeBeacon(o.pin);
      if (o.drone && o.drone.e && !o.drone.e.dead) this.ents.removeEnemy(o.drone.e);
    }
    if (this.payroll) {
      if (this.payroll.pin) this.ents.removeBeacon(this.payroll.pin);
      this.ents.removeEnemy(this.payroll.e);
      this.payroll = null;
    }
    this.player.knockAt = this.player.knockFull = this.player.lungeAt = this.player.doorFor = this.player.doorAt = null;
    this.board = [];
    this.bag = [];
    this.gone = [];
  }

  /** What the shift counts for toward the district: every delivery, an ace's twice, the last call's three times if there was an ace on it, and one more for a stain washed out. */
  get counts() {
    return this.tally.delivered + this.tally.aces + (this.tally.last === 'won' && this.tally.big ? LAST.counts - 2 : 0) + (this.tally.washed || 0);
  }

  /** The shift report's numbers. */
  report() {
    const t = this.tally;
    return {
      delivered: t.delivered,
      counts: this.counts,
      late: t.late,
      broken: t.broken,
      pay: Math.round(t.pay),
      tips: Math.round(t.tips),
      asks: Math.round(t.asks),
      lead: t.delivered ? t.lead / t.delivered : 0,
      stacked: t.stacked,
      photo: t.photo,
      combos: t.combos,
      knocks: t.knocks,
      aces: t.aces,
      staked: Math.round(t.staked),
      streak: t.streak,
      now: this.streak, // what the next shift starts with
      last: t.last,
      big: !!t.big, // (it was the ace's)
      lastBy: t.lastBy,
      lastPay: t.lastPay,
      payroll: t.payroll || 0,
      washed: t.washed || 0,
      held: !!t.held,
      strip: [...t.strip],
      regulars: t.regulars || 0,
      best: t.best,
      byType: { ...t.byType },
      rain: this.rain,
    };
  }
}
