// Move cues: what the hero can do right now, and the gesture that does it.  One cue at a time, picked by what
// matters most this instant, which the HUD draws as a small sign over the hero (the gesture's glyph and a word or two)
// and, for a move aimed at a place (a corner to whip round, a ledge to zip to), a mark on the place itself.
// Each cue's window is the move's own: when the sign is up, the gesture works.  The words go once a move has been
// done a few times and the sign once it is second nature; a whip corner keeps its mark (which corners take a whip is
// not something you can see).  Settings > Move cues: While learning (the default), Always, Off.

import { WHIP_CUE } from './move_surface.js';

// a move done this many times shows its glyph without the words, and this many times only its mark (if it has one)
export const KNOW = { words: 3, sign: 12 };

// where a ledge is marked: on the lip you will come over (a roof spot as it is)
const ledgeAt = (l) => ({ x: l.x, y: l.nx !== undefined ? l.y + 0.4 : l.y, z: l.z });

// the cues, each with its gestures: [glyph (src/ui/icons.js), words]
const CUE = {
  rail: [
    ['tap', 'HOP OFF'],
    ['up', 'JUMP'],
    ['swipe', 'SPIN'],
  ],
  wall: [
    ['up', 'JUMP OFF'],
    ['swipe', 'KICK'],
    ['cling', 'CLING'],
  ],
  wallrun: [
    ['up', 'JUMP OFF'],
    ['swipe', 'KICK'],
  ],
  whipR: [['steerR', 'CORNER WHIP']],
  whipL: [['steerL', 'CORNER WHIP']],
  roll: [['tap', 'ROLL']],
  bounce: [['hold', 'SINK IN']],
  jib: [['release', 'LET GO · SLING']],
  spire: [['release', 'LET GO · SLING']],
  zip: [['tap', 'ZIP UP']],
  launch: [['tap', 'LAUNCH ON GOLD']],
  door: [['tap', 'LINE TO IT']],
  doorgo: [['release', 'LET GO, THEN PRESS']],
  round: [['tap', 'ROUND THE CORNER']],
  over: [['tap', 'OVER THE ROOF']],
  climb: [['hold', 'HOLD · STRAIGHT UP']],
  trick: [['swipe', 'TRICK']],
  knock: [['up', 'BOOST AT IT']], // (these two say what it would come to: _hit)
  burn: [['up', 'BOOST AT IT']],
  dodge: [['swipe', 'FLICK CLEAR']],
  reel: [['reel', 'REEL']],
};

export class MoveCues {
  /** `racing`: whether a shift is on, and not a wander about the open city (src/game/game.js). */
  constructor(player, save, racing = () => true) {
    this.p = player;
    this.save = save;
    this.racing = racing;
    this.cur = null; // what the HUD shows: { id, items, level, at, mark, side, lock }
    this.cand = null;
    this.candT = 0;
    this.goneT = 0;
    this.zip = null; // the ledge a tap would zip to (looked for a few times a second)
    this.zipT = 0;
  }

  /** A move was done: one more toward knowing it. */
  did(id) {
    const d = (this.save.data.cues ||= {});
    d[id] = (d[id] || 0) + 1;
  }

  /** 2: glyph and words, 1: the glyph, 0: only a mark, -1: nothing at all (cues off). */
  level(id) {
    const how = this.save.data.settings.cues || 'learn';
    if (how === 'off') return -1;
    if (how === 'always') return 2;
    const n = (this.save.data.cues && this.save.data.cues[id]) || 0;
    return n < KNOW.words ? 2 : n < KNOW.sign ? 1 : 0;
  }

  /** A courier's first shift has enough in it to learn without a corner whip and a reel.  (Out exploring is the place to.) */
  _new() {
    return this.racing() && !this.save.data.stats.shifts && (this.save.data.settings.cues || 'learn') === 'learn';
  }

  update(dt, hold) {
    const c = this._pick(dt, hold);
    // a cue settles for a few frames before it shows, and lingers a moment after its window closes (no flicker); the
    // corner a whip is going round shows at once
    if (c) {
      if (!this.cand || this.cand.id !== c.id) this.candT = 0;
      this.cand = c;
      this.candT += dt;
      this.goneT = 0;
      if (this.candT >= 0.06 || c.lock) this.cur = c;
      else if (this.cur && this.cur.id === c.id) this.cur = c;
    } else {
      this.cand = null;
      // (a locked cue, the move under way, goes the moment the move ends: its gesture no longer does anything)
      if (this.cur && (this.cur.lock || this.cur.id === 'dodge' || (this.goneT += dt) > 0.18)) this.cur = null;
    }
    return this.cur;
  }

  /** What a boost at a drone would come to, in words: the seconds it loses, and what a burned one costs the courier. */
  _hit(q, s) {
    if (!s) return null;
    return { key: q + s, items: [['up', (q === 'burn' ? '' : 'BOOST: ') + 'IT LOSES ' + s + ' S' + (q === 'burn' ? ', YOU 10% PAY' : '')]] };
  }

  _cue(id, key, extra) {
    const level = this.level(id);
    if (level < 0) return null;
    return { id, key, items: CUE[key], level, at: null, mark: null, side: 0, lock: false, quiet: false, ...extra };
  }

  _pick(dt, hold) {
    const p = this.p,
      m = p.mode;
    if (p.frozen) return null;
    // a drone about to cut across them: nothing else is worth saying for that second (src/game/lunge.js)
    // (the same ring closes on it as on one to be hit: yellow is when a flick gets the most out of it)
    if (p.lungeAt) return this._cue('dodge', 'dodge', { at: p.lungeAt, mark: 'drone', near: p.lungeNear, full: p.lungeLate });
    // hauled up a zip line: the ledge stays marked (locked), and a tap springs you off it, best as the line and the mark go gold
    if (m === 'zip' && p.zipS) {
      const z = p.zipS;
      if (z.door) return null;
      return z.bit
        ? this._cue('launch', 'launch', {
            at: ledgeAt(z.lip || p.zipTarget),
            mark: 'ledge',
            lock: true,
            full: p.sweet,
            quiet: !this.level('launch'),
            ...(z.pressed && { items: [] }),
          })
        : null;
    }
    if (m === 'rail') return this._cue('rail', 'rail');
    // the door being raced for, within a line's throw: nothing else matters
    if (p.doorAt) {
      const D = p.doorAt,
        free = m === 'air' || (m === 'wall' && !hold);
      return this._cue('door', !free ? 'doorgo' : D.up ? 'climb' : D.of ? (D.over ? 'over' : 'round') : 'door', {
        at: { x: D.x, y: D.y + (D.of ? 0 : 2), z: D.z },
        mark: 'door',
      });
    }
    // (in a race nobody wants to hang on a wall)
    if (m === 'wall') return p.wallKind === 'up' && !p.doorFor ? this._cue('wall', 'wall') : this._cue('wall', 'wallrun');
    // the corner a whip is going round stays marked (locked) until it lets you go
    if (m === 'whip' && p.whip) {
      const w = p.whip;
      return this._cue('whip', w.side > 0 ? 'whipR' : 'whipL', { items: [], at: { x: w.cx, y: w.y, z: w.cz }, mark: 'corner', side: w.side, lock: true });
    }
    const air = m === 'air',
      c = p.whipSeen;
    // a Halcyon drone within a boost's reach (src/game/knock.js), marked for as long as it is
    if (p.knockAt && (air || m === 'swing')) {
      const q = p.dash > 0 && !p.knockDear ? 'knock' : 'burn'; // (out of boosts, or for a second time, it comes out of the Flow, and the pay)
      return this._cue(q, q, { at: p.knockAt, mark: 'drone', full: p.knockFull, near: p.knockNear, worth: p.knockWorth, ...this._hit(q, p.knockWorth) });
    }
    if (c && c.along <= WHIP_CUE && (air || m === 'swing') && !this._new())
      return this._cue('whip', c.side > 0 ? 'whipR' : 'whipL', { at: { x: c.cx, y: p.pos.y, z: c.cz }, mark: 'corner', side: c.side });
    if (air && Math.hypot(p.vel.x, p.vel.z) > 9 && p.rollSoon()) return this._cue('roll', 'roll');
    if (air && p._padSoon()) return this._cue('bounce', 'bounce');
    if (m === 'swing' && p.ride) return this._cue(p.ride.kind === 'jib' ? 'jib' : 'spire', p.ride.kind === 'jib' ? 'jib' : 'spire');
    // a ledge to zip to, while falling free with the thumb up (a few times a second: it casts a fan of rays).  Its mark stays
    // for good, quieter: which ledge a tap goes to is not a thing anybody can know by heart.  The sign is for what is still new
    let ledge = null;
    if (air && !hold && p.airTime > 0.2 && this.level('zip') >= 0) {
      if ((this.zipT -= dt) <= 0) {
        this.zipT = 0.16;
        this.zip = p.findPerch();
      }
      if (this.zip) ledge = { at: ledgeAt(this.zip.lip || this.zip), mark: 'ledge', quiet: !this.level('zip') };
      if (ledge && !ledge.quiet) return this._cue('zip', 'zip', ledge);
    } else this.zip = null;
    // up in the open after letting go: room for a trick
    if (air && !hold && !p.moves.length && p.airTime > 0.12 && p.airTime < 1.3 && p.vel.y > -12 && p.pos.y - p.city.heightAt(p.pos.x, p.pos.z) > 7)
      return this._cue('trick', 'trick', ledge);
    if (ledge) return this._cue('zip', 'zip', ledge);
    if (m === 'swing' && p.swingTime > 0.9 && !this._new()) return this._cue('reel', 'reel');
    return null;
  }
}
