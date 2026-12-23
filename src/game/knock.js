// Knocking Halcyon's machines about.  They fly straight, they are light, and they look where they are going rather
// than at you: a boost fired at one in front of you goes for it, and it tumbles and loses a few seconds.  From close up it
// is hit square, and loses twice what one clipped from far off does: so there is a drone to be closed on (in its own wake,
// if it is winning: src/game/wake.js) and a moment to go.  It takes the boost: brushing past one does nothing, so a drone is only ever down because somebody meant it to be.  A
// shift's couriers (dispatch.js), its payroll drone and the showdown's flagships (showdown.js) all come down the same way:
// each hands over its targets every frame.

const LOCK = 34, // metres: how far off a boost can pick one out
  FULL = 15, // ...and how far off a full hit can be had from,
  HOME = 1.4, // seconds a boost keeps after its drone,
  BOOST = 0.6, // and that one with no drone picked out can still run into one
  CHASE = 50, // m/s it does it at: a drone cruises at twenty or so.
  FLUNG = 1.25; // how much of the courier's own speed it is knocked on with: it goes tumbling off ahead of them, where it is seen
/**
 * Seconds a hit costs a drone, by how much of the race is gone: the nearer the door, the less time it has to make
 * them up.  It can be had once, so there is something to decide: take it now, while the drone is there to be hit, or hold on
 * for more and perhaps not get it.  (`AGAIN`: a second one, for a boost burned out of the Flow. It is looking out for that.)
 * At three whenever it came, the thing to do was always the same one, as soon as it could be done.
 */
export const HIT = [2, 3, 4, 5, 6],
  HIT_BY = 0.8, // (the last of them from this much of the race: after that the drone goes its own way to the door, and is next to never there to be hit)
  AGAIN = 2,
  WRECK = 2; // Wrecking Ball: so many more
/** What a hit on a racing drone is worth just now (seconds), from close up or not. */
export const hitWorth = (racer, square, more = 0, flat = 0) =>
  ((flat || (racer.hit ? AGAIN : HIT[Math.min(HIT.length - 1, Math.floor((racer.into / HIT_BY) * HIT.length))])) + more) * (square ? 1 : 0.5);

export class Knocker {
  constructor(run) {
    this.run = run;
    this.lock = null; // the target a boost would go for now
    this.home = null; // ...and the one it is going for
    this.homeT = 0;
    this.boostT = 0;
    this.scanT = 0;
    this.hit = {};
    this.full = false; // whether a boost now would hit it square,
    this.square = true; // and whether the one under way will
  }

  /** `targets`: a list of { key, pos: {x, y, z}, r: metres, knock(by, square), worth(square): seconds }; an entry's `key` is what it is from frame to frame. */
  update(dt, targets) {
    const p = this.run.player,
      fly = p.mode === 'air' || p.mode === 'swing';
    // the pick: the nearest one ahead with nothing in the way
    if ((this.scanT -= dt) <= 0) {
      this.scanT = 0.1;
      this.lock = fly && (p.dash > 0 || this.run.flow >= this.run.mods.burn) ? this._pick(targets) : null; // (a boost out of the Flow will do)
    }
    if (this.lock && !targets.some((t) => t.key === this.lock.key)) this.lock = null;
    p.knockAt = this.lock && !this.home ? this.lock.pos : null; // the move sign (src/player/cues.js)
    const off = p.knockAt ? Math.hypot(p.knockAt.x - p.pos.x, p.knockAt.y - p.pos.y, p.knockAt.z - p.pos.z) - this.lock.r + 2 : 0,
      full = !!p.knockAt && off < (this.full ? FULL + 2 : FULL);
    p.knockNear = p.knockAt ? Math.min(1, Math.max(0, (LOCK - off) / (LOCK - FULL))) : 0; // how nearly it is one, for the mark on it
    if (full && !this.full) {
      this.run.game.audio.play('tab', 0.5, 1.7);
      this.run.game.haptic(8);
    }
    p.knockFull = this.full = full;
    p.knockWorth = p.knockAt && this.lock.worth ? this.lock.worth(full) : 0; // the seconds it would cost it, for the mark
    p.knockDear = !!p.knockAt && !!this.lock.dear; // one hit once already: only a boost burned out of the Flow will do it (src/player/player.js)
    // a boost that has one to go for bends its flight onto it
    if (this.home) {
      const t = targets.find((q) => q.key === this.home);
      if (!t || (this.homeT -= dt) <= 0 || p.mode !== 'air') this.home = null;
      else this._bend(t);
    }
    p.homing = !!this.home; // (a thumb still down catches no line on the way: src/player/player.js)
    if ((this.boostT -= dt) <= 0 && !this.home) return;
    for (const t of targets) {
      if (this.home && t.key !== this.home) continue;
      const dx = p.pos.x - t.pos.x,
        dy = p.pos.y - t.pos.y,
        dz = p.pos.z - t.pos.z,
        r = t.r + 1.6;
      if (dx * dx + dy * dy + dz * dz < r * r) {
        this._hit(t);
        break;
      }
    }
  }

  /** Whether a boost is under way that could still knock something down. */
  get boosting() {
    return !!this.home || this.boostT > 0;
  }

  _pick(targets) {
    const p = this.run.player,
      city = this.run.game.world.city;
    let best = null,
      bd = 1e9;
    for (const t of targets) {
      const dx = t.pos.x - p.pos.x,
        dy = t.pos.y - p.pos.y,
        dz = t.pos.z - p.pos.z,
        d = Math.hypot(dx, dy, dz),
        flat = Math.hypot(dx, dz) || 1;
      if (d >= bd || d > (t.reach || LOCK) || d < 3 || (dx * p.fx + dz * p.fz) / flat < 0.8 || Math.abs(dy) > flat * 1.6 + 6) continue;
      if (city.raycast(p.pos.x, p.pos.y, p.pos.z, dx / d, dy / d, dz / d, d - 2, this.hit, false)) continue;
      bd = d;
      best = t;
    }
    return best;
  }

  /** The hero has just boosted (a player 'dash' event). */
  dashed() {
    this.boostT = BOOST;
    this.burned = this.run.stat.burns !== this.burns; // (this one came out of the Flow)
    this.burns = this.run.stat.burns;
    this.square = true; // (one that is run into with nothing picked out was as close as they come)
    if (!this.lock) return;
    this.square = this.full;
    this.home = this.lock.key;
    this.homeT = HOME;
    this.run.player.homing = true;
    this.lock.brace?.(HOME);
    this._bend(this.lock);
  }
  _bend(t) {
    const p = this.run.player,
      dx = t.pos.x - p.pos.x,
      dy = t.pos.y - p.pos.y,
      dz = t.pos.z - p.pos.z,
      d = Math.hypot(dx, dy, dz) || 1,
      v = Math.max(CHASE, p.speed);
    p.vel.set((dx / d) * v, (dy / d) * v, (dz / d) * v);
  }

  _hit(t) {
    const run = this.run,
      g = run.game,
      p = run.player;
    this.home = null;
    this.lock = null;
    this.boostT = 0; // (it is spent: the next one down takes the next boost)
    p.homing = false;
    const by = { x: p.vel.x * FLUNG, z: p.vel.z * FLUNG };
    // up and over it.  (The boost it took is spent: hitting the drone or getting clear of it is the choice)
    if (p.mode === 'air') p.vel.set(p.vel.x * 0.75, Math.max(p.vel.y * 0.3, 0) + 10, p.vel.z * 0.75);
    if (!this.burned) run.addFlow(10); // (one paid for out of the Flow does not hand half of it back)
    run.hush = 0.8;
    const k = this.square ? 1 : 0.55;
    g.impact(0.9 * k);
    g.cam.addShake(0.45 * k);
    g.haptic(35);
    g.audio.play('impact', 0.8, 1.15);
    g.audio.play('zap', 0.45, 0.8);
    g.letters.sfx('klonk', p.pos, 1.2);
    run.ents.fx.burst(t.pos.x, t.pos.y, t.pos.z, 0xf5b83d, 26, 17, 0.6, 0.7, 6);
    run.stat.knocks = (run.stat.knocks || 0) + 1;
    p.emit('knock', this.burned);
    t.knock(by, this.square);
  }
}
