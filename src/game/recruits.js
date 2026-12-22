// The recruit on the roof.  Freeing a district brings its courier over to the crew (src/game/campaign.js RECRUIT);
// in the open city they wait on a roof near the district's heart, dancing on the spot under a pin of their own colour,
// until the hero drops in to meet them.  Meeting them is a line of their own and a photo for the City tab.  Who has been met is kept in save.world.met.
import * as THREE from 'three';
import { CREW } from '../player/crew.js';
import { Figure } from '../player/figure.js';
import { CHAPTERS } from './chapters.js';
import { RECRUIT, isFreed } from './campaign.js';
import { mulberry32, hashStr } from '../core/util.js';

// what each says when the hero lands beside them (the boss they saw beaten is filled in)
const LINES = {
  rosa: 'Saw you take %B down to the beat. Count me in.',
  kenji: 'I had a route for every one of %B’s stops. You found a quicker one. I’m in.',
  sol: 'The wind was with you against %B. It will be again. I’m in.',
  june: '%B never saw your line coming. Teach me that and I’m yours.',
  nico: 'You beat %B with a bag on your back? I carry three. Let’s go.',
  imani: 'You took the whole board off %B. The Heights are with you.',
};

export class Recruits {
  constructor(game) {
    this.game = game;
    this.waiting = new Map(); // crew id -> { x, y, z, at, fig, pin, boss }
  }

  /** A flat roof near a district's heart, the same one every time. */
  _roof(ch) {
    const w = this.game.world,
      c = w.project(ch.lat, ch.lon),
      rnd = mulberry32(hashStr('recruit-' + ch.id));
    let best = null;
    for (let i = 0; i < 300; i++) {
      const a = rnd() * Math.PI * 2,
        d = 40 + rnd() * 360,
        x = c.x + Math.cos(a) * d,
        z = c.z + Math.sin(a) * d,
        h = w.city.heightAt(x, z);
      if (h < 25 || h > 120 || !w.isMainland(x, z)) continue;
      if ([-3, 3].some((o) => Math.abs(w.city.heightAt(x + o, z) - h) > 0.8 || Math.abs(w.city.heightAt(x, z + o) - h) > 0.8)) continue;
      if (!best || Math.abs(h - 60) < Math.abs(best.y - 60)) best = { x, y: h, z };
    }
    return best;
  }

  /** Put out every freed district's recruit who has not been met yet (on entering the open city). */
  enter() {
    this.leave();
    const save = this.game.save,
      met = (save.data.world.met ||= {});
    for (const ch of CHAPTERS) {
      const id = RECRUIT[ch.id];
      if (!id || met[id] || !isFreed(save, ch.id) || !CREW[id]) continue;
      const at = this._roof(ch);
      if (!at) continue;
      const cr = CREW[id];
      const fig = new Figure(this.game, id);
      fig.idle = 'Dance_Loop';
      const pin = this.game.entities.spawnBeacon(at.x, at.y, at.z, parseInt(cr.hoodie.slice(1), 16), 4, 90, 1);
      this.waiting.set(id, { ...at, at: new THREE.Vector3(at.x, at.y, at.z), fig, pin, boss: ch.boss.name, name: cr.name, where: ch.name });
    }
    if (this.waiting.size) {
      const [first] = this.waiting.values();
      this.game.hud.toast(first.name + ' is waiting on a roof', first.where + ' · follow the ' + first.name + ' pin');
    }
  }

  leave() {
    for (const r of this.waiting.values()) this._drop(r);
    this.waiting.clear();
  }
  _drop(r) {
    r.fig.dispose();
    if (r.pin) this.game.entities.removeBeacon(r.pin);
  }

  update(dt) {
    if (!this.waiting.size) return;
    const p = this.game.player.pos;
    for (const [id, r] of this.waiting) {
      r.fig.update(this.game.camera, r.at, null, p.x - r.x, p.z - r.z, dt); // turned to whoever is coming
      if (Math.hypot(p.x - r.x, p.z - r.z) < 6 && Math.abs(p.y - r.y) < 4) this._meet(id, r);
    }
  }

  _meet(id, r) {
    const g = this.game;
    this.waiting.delete(id);
    this._drop(r);
    g.save.data.world.met[id] = 1;
    g.save.commit();
    g.hud.banner(r.name + ' joins the crew', (LINES[id] || 'I’m in.').replace('%B', r.boss), 'good');
    g.audio.play('levelup', 0.7);
    g.haptic(25);
    g.letters.titleCard(r.name.toUpperCase(), CREW[id].hoodie, true);
    g._cover?.(r.name + ' joins the crew');
  }
}
