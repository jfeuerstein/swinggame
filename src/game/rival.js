// District rivals: a racer in one ink from head to foot (src/player/figure.js) who swings the same course you do, and a
// race against them as an open-world job (type 'rival').  Beat a rival and you win the district's tool and their ink
// for the line round your own courier (src/game/inks.js).
//   PASTE       Downtown   pink     pastes up the Village overnight
//   BURIN       FiDi       green    tags the bank roofs
//   PROOF       Chelsea    blue     a print-studio apprentice
//   HEADLINER   Midtown    cyan     changes the marquee letters along the theatre blocks
//   FIELD NOTES Uptown     lime     a birder with a sketchbook
//   SUGAR       Harlem     violet   a roller-skater from Sugar Hill
import * as THREE from 'three';
import { MEDIA } from '../world/media.js';
import { CALLS, Call, streetPath, samplePath, courseRings, gateFling } from './calls.js';
import { Figure } from '../player/figure.js';
import { clamp, TAU } from '../core/util.js';

/**
 * Who each district's rival is, by the id in src/world/media.js.  Their rings, their line and their trail are all drawn
 * in their ink (MEDIA line).
 *   hood    the neighbourhood they wait in     body    whose build they have (src/player/crew.js)
 *   ink     the word for their colour          taunt   what they say at the start       again   ... of a rematch
 *   won     the second line of the banner when you first beat them (gets the crew member's name)
 */
export const RIVALS = {
  photocopy: {
    hood: 'MN0202',
    body: 'nico',
    ink: 'pink',
    taunt: 'Keep up.',
    again: 'Back for more? Bring paste.',
    blurb: 'pastes up the Village overnight, and does not like company on the roofs',
  },
  engraved: {
    hood: 'MN0101',
    body: 'ari',
    ink: 'green',
    taunt: 'Time is money. Yours is up.',
    again: 'Double or nothing.',
    blurb: "tags the bank roofs with an engraver's burin and leaves the lines hanging in the air",
  },
  neon: {
    hood: 'MN0502',
    body: 'kenji',
    ink: 'cyan',
    taunt: 'Your name in lights? Not tonight.',
    again: 'Encore. Try to keep up.',
    blurb: 'changes the marquee letters along the theatre blocks, faster than anyone has ever read them',
    won: (name) => 'The marquees spell ' + name.toUpperCase() + '. Their cyan ink is yours too',
  },
  silkscreen: {
    hood: 'MN0401',
    body: 'june',
    ink: 'blue',
    taunt: "You're out of register.",
    again: "The second pull's always cleaner.",
    blurb: 'pulls proofs in a Chelsea print studio and numbers every roof they land on',
  },
  picture: {
    hood: 'MN0702',
    body: 'sol',
    ink: 'lime',
    taunt: "Shh. You'll scare the warblers.",
    again: 'Same route. Faster wings.',
    blurb: 'sketches every bird in the park from the roofs round it, and swings to the next sighting before it flies',
  },
  relief: {
    hood: 'MN0903',
    body: 'rosa',
    ink: 'violet',
    taunt: "It's all downhill from Edgecombe.",
    again: "I've been practising.",
    blurb: "skates Sugar Hill's avenues every evening, and swings down off the bluff faster than anyone rolls",
  },
};

// -------------------------------------------------------------------------------------------- the race
/**
 * A race against the district's rival through a ring course on the real streets.  The rival takes the same line,
 * dipping between the rings as they swing, at a pace set by the job's level and kept close: they ease off when far
 * ahead and push when far behind, so the race is decided at the end.  Thread every ring before they finish.
 * The course is seeded by the rival, so it is the same every time.  Each win sets up a faster rematch: the rival
 * trains (a little more pace per win, up to REMATCH_TIERS) and eases off less when ahead.
 */
export const REMATCH_TIERS = 4;
/** A rival, standing or racing: `trail` for the ribbon they leave when they race. */
export function rivalFigure(game, id, trail = false) {
  return new Figure(game, RIVALS[id].body, MEDIA.find((m) => m.id === id).line, trail);
}
/** The rival's pace factor and the least they ease off to, for a race after `wins` wins. */
export function rematchPace(wins) {
  const t = Math.min(wins || 0, REMATCH_TIERS);
  return { k: 1 + 0.045 * t, ease: 0.78 + 0.04 * t };
}

export class RivalCall extends Call {
  constructor() {
    super();
    this.type = 'rival';
    this.title = 'Rival race';
    this.brief = '';
  }
  prepare(run, site) {
    const m = MEDIA[site.medium];
    const rec = (run.save.data.rivals || {})[m.id] || {};
    this.m = m;
    this.spec = RIVALS[m.id];
    this.wins = rec.wins || 0;
    this.title = (this.wins ? 'Rematch: ' : 'Race ') + m.rival;
    this.brief = this.wins
      ? 'Rematch ' +
        Math.min(this.wins, REMATCH_TIERS) +
        ' of ' +
        REMATCH_TIERS +
        ': they have been training' +
        (rec.best ? '. Your best: ' + fmtTime(rec.best) : '')
      : 'Through the gate together, then every ring. Be first to the last one.';
    for (let i = 0; i < 14; i++) {
      const a = run.rnd() * TAU;
      const path = streetPath(run.game.world.streets, site.x, site.z, 760, run.rnd, Math.cos(a), Math.sin(a));
      if (path && path.length > 600) {
        this.path = path;
        this.start = { x: path.pts[0].x, y: 0, z: path.pts[0].z };
        return true;
      }
    }
    return false;
  }
  begin(run) {
    const m = this.m;
    const pts = samplePath(this.path, 48, 16);
    const phase = run.rnd() * TAU,
      amp = 4 + run.rnd() * 5;
    this.rings = courseRings(run, pts, phase, amp, 44, parseInt(m.line.slice(1), 16));
    this.i = 0;
    this.total = this.rings.length;
    this.gated = false;
    if (this.rings[0]) this.rings[0].active = true;
    // the rival's line: from the start, through every ring's centre
    const s = this.start;
    this.route = [{ x: s.x, y: 1, z: s.z, s: 0 }];
    for (const r of this.rings) {
      const p = this.route[this.route.length - 1];
      this.route.push({ x: r.pos.x, y: r.pos.y, z: r.pos.z, s: p.s + Math.hypot(r.pos.x - p.x, r.pos.y - p.y, r.pos.z - p.z) });
    }
    this.len = this.route[this.route.length - 1].s;
    // the race is timed from the gate
    const raced = this.len - this.route[1].s;
    this.par = { gold: raced / 23, silver: raced / 17.5 };
    this.rm = rematchPace(this.wins);
    this.pace = (17 + (this.site.level || 2) * 1.1) * this.rm.k;
    this.rs = 0;
    this.wait = 1.6;
    this.gap = 0;
    this.fig = rivalFigure(run.game, this.m.id, true);
    this.pos = new THREE.Vector3(s.x, 0, s.z);
    this.anchor = new THREE.Vector3();
    this._place(run, 0);
    this.off = run.ents.on('ring', (r) => {
      if (r !== this.rings[this.i]) return;
      run.ents.removeRing(r);
      this.i++;
      run.addFlow(5);
      run.game.audio.play('ring', 1, 1 + this.i * 0.04);
      if (this.rings[this.i]) this.rings[this.i].active = true;
      if (!this.gated) {
        // through the gate side by side: from here it is a race
        this.gated = true;
        run.game.hud.hush(); // the words were for the start line
        this.wait = 0;
        if (this.rings[this.i]) gateFling(run, this.rings[this.i]);
      }
    });
    run.toast(
      this.m.rival + ': "' + (this.wins && this.spec.again ? this.spec.again : this.spec.taunt) + '"',
      'Thread the ' + this.spec.ink + ' rings. First through the last one wins',
    );
  }

  /** Where the rival is at distance `s` along the route, with their swing's dip and the point the line is caught. */
  _place(run, dt) {
    const R = this.route;
    let k = 1;
    while (k < R.length - 1 && R[k].s < this.rs) k++;
    const a = R[k - 1],
      b = R[k],
      L = Math.max(1e-3, b.s - a.s),
      u = clamp((this.rs - a.s) / L, 0, 1);
    const dip = Math.sin(Math.PI * u) * Math.min(7, L * 0.13) * (k > 1 ? 1 : 0.4);
    this.pos.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - dip - 1.3, a.z + (b.z - a.z) * u);
    if (this.rs <= 0) this.pos.y = run.game.world.city.heightAt(this.pos.x, this.pos.z);
    this.anchor.set((a.x + b.x) / 2 + (b.x - a.x) * 0.2, Math.max(a.y, b.y) + 18, (a.z + b.z) / 2 + (b.z - a.z) * 0.2);
    this.fig.update(run.game.camera, this.pos, this.rs > 0 ? this.anchor : null, b.x - a.x, b.z - a.z, dt, u);
  }

  update(run, dt) {
    if (this.gated) this.elapsed = (this.elapsed || 0) + dt;
    if (this.i >= this.total) return run.finishCall(true, 14 + this.total * 0.5, 'You beat ' + this.m.rival);
    // how far along the course the hero is: the last ring threaded, plus the way to the next
    const p = run.player.pos,
      nx = this.route[this.i + 1];
    const ps = this.route[this.i].s + Math.max(0, this.route[this.i + 1].s - this.route[this.i].s - Math.hypot(nx.x - p.x, nx.y - p.y, nx.z - p.z));
    // up to the gate the rival keeps alongside, a couple of metres back; after it they race
    if (!this.gated) this.rs = clamp(ps - 2, 0, this.route[1].s);
    this.gap = ps - this.rs;
    if (this.gated && (this.wait -= dt) <= 0) this.rs += this.pace * clamp(1 + this.gap * 0.0014, this.rm.ease, 1.16) * dt;
    if (this.rs >= this.len) {
      this.rs = this.len;
      this._place(run, dt);
      return run.finishCall(false, 0, this.m.rival + ' got there first');
    }
    this._place(run, dt);
    const r = this.rings[this.i];
    this.target = { x: r.pos.x, y: r.pos.y, z: r.pos.z };
  }
  cleanup(run) {
    if (this.off) this.off();
    for (const r of this.rings || []) run.ents.removeRing(r);
    if (this.fig) {
      this.fig.dispose();
      this.fig = null;
    }
  }
  progress() {
    if (!this.gated) return 'Through the start gate with ' + this.m.rival;
    const g = Math.round(this.gap);
    return `Rings ${this.i - 1}/${this.total - 1} · ` + (g >= 0 ? g + ' m ahead' : -g + ' m behind');
  }
}
CALLS.rival = RivalCall;
const fmtTime = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
