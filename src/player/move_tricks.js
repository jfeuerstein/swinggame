// Air tricks: starting one from a swipe, linking a chain and banking it on landing.
// Mixed into Player (src/player/player.js): `this` is the hero.
import { TRICKS, CORK_NAMES, WHIP_END } from './physics.js';

export class TrickMoves {
  // ------------------------------------------------------------------ tricks
  /** A swipe in the air: a corkscrew that way, a switch flip if it reverses the last one, or the crew member's signature. */
  _trick(dir) {
    if (this.frozen) return;
    // something heavy in the bag: no spinning with it
    if (!this.carry.tricks) {
      if (this.mode === 'air' || this.mode === 'swing') this.emit('trickDenied');
      return;
    }
    // swiping off a line lets go of it into the trick (the lift is the release, timed like any other)
    let from = null;
    if (this.mode === 'swing' && this.taut && this.swingTime > 0.3) {
      from = this.ride ? this.ride.kind : null;
      this.trickRelease = true;
      this._release(false);
      this.trickRelease = false;
    }
    if (this.mode !== 'air') return;
    if (this.moves.length >= 2) return; // one turning and one waiting is plenty
    const last = this.moves[this.moves.length - 1] || null;
    const tricks = this.chain.filter((c) => c.move).length;
    let kind = 'cork';
    // each surface has its own: off a spire a spin, just off an awning a flip
    if (from === 'spire') kind = 'spirespin';
    else if ((this.clock || 0) - (this.bounceT || -9) < 0.6 && !last) kind = 'bflip';
    else if (this.signature && !this.sigUsed && tricks >= 3) kind = 'sig';
    else if (last && last.kind === 'cork' && last.dir !== dir) kind = 'switch';
    const def = kind === 'sig' ? this.signature : TRICKS[kind];
    let name = def.name;
    if (kind === 'cork') {
      // consecutive corkscrews in the same chain build into doubles and triples
      let n = 0;
      for (let i = this.chain.length - 1; i >= 0 && this.chain[i].kind === 'cork'; i--) n++;
      name = CORK_NAMES[Math.min(n, CORK_NAMES.length - 1)];
    }
    if (kind === 'sig') this.sigUsed = true;
    const hit = def.hit || (def.pose === 'Trick_Star' ? 'Trick_Lay' : 'Trick_Star');
    // (several turns get a little more time, so even a triple stays readable at the top of its whip)
    const dur = Math.max(def.dur, Math.abs(def.turns || 1) > 1 ? 0.34 + 0.2 * Math.abs(def.turns) : 0);
    this.moves.push({ id: (this.moveId = (this.moveId || 0) + 1), kind, dir, t: 0, dur, axis: def.axis, turns: def.turns, pose: def.pose, hit });
    this._link(kind, name, true);
    // a little hang time so the turn reads, never enough to stay up forever
    if (this.chain.length < 6 && this.vel.y < 6) this.vel.y += 2.2;
    this.floatT = Math.max(this.floatT, 0.22);
    this.emit('trick', name, kind, dir);
  }

  /** Adds a link to the open trick chain (dashes and drops only count once a chain is open). */
  _link(kind, name, move = false) {
    const def = TRICKS[kind] || this.signature || { pts: 100 };
    if (!move && !this.chain.length && kind !== 'flip' && !def.opens) return;
    name = name || def.name;
    const seen = this.chain.filter((c) => c.name === name).length;
    const pts = Math.round((kind === 'sig' ? def.pts || 600 : def.pts) * Math.pow(0.6, seen)); // repeats are worth less
    this.chain.push({ kind, name, pts, move });
    this.chainPts += pts;
    if (!move) this.emit('trickLink', name, kind);
  }

  /** Closes the chain when the hero catches something.  Coming down onto a surface mid-turn is a bail. */
  _bank(how) {
    if (!this.chain.length) {
      this.moves.length = 0;
      return;
    }
    const m = this.moves[0];
    // how much of the turning is still to come (a trick whose whip is done has been landed, even while it settles)
    const left = m ? Math.max(0, 1 - m.t / (m.dur * WHIP_END)) + (this.moves.length - 1) : 0;
    const links = this.chain.length,
      pts = this.chainPts * links,
      names = this.chain.map((c) => c.name),
      tricks = this.chain.filter((c) => c.move).length, // the ones asked for, rather than the ones that happened on the way
      paid = this.chain.filter((c) => c.paid).length; // (and the ones a package has been credited with already: src/game/dispatch.js _openTricks)
    this.chain = [];
    this.chainPts = 0;
    this.sigUsed = false;
    this.moves.length = 0;
    if (how === 'land' && left > 0.35) {
      this.emit('bail', names);
      return false;
    }
    this.emit('trickBank', { names, pts, links, tricks, paid, how });
    return true;
  }
}
