// Player profile, persisted in localStorage.  Also derives the stat block
// from gear + landmark sets + in-run mods.
import { BASE_STATS } from '../player/player.js';
import { GEAR_BY_ID, STARTER_GEAR, LEVEL_GEAR, LANDMARK_GEAR, MAX_GEAR_LEVEL, upgradeCost } from './gear.js';
import { MOD_BY_ID, baseRunMods, MOD_UNLOCK_LEVEL } from './mods.js';
import { LANDMARKS, SETS } from './landmarks.js';
import { CHAPTERS, xpForLevel } from './chapters.js';
import { Emitter } from '../core/util.js';

const KEY = 'skyhook.save.v1';

function fresh() {
  const gear = {};
  for (const id of STARTER_GEAR) gear[id] = 1;
  return {
    v: 1, coins: 0, xp: 0, level: 1,
    gear, equip: { gauntlet: 'g_standard', boots: 'b_runner', core: 'c_mesh', gadget: 'x_magnet' },
    chapters: {},                 // id -> { stars, best, clears }
    landmarks: {},                // id -> 1
    suits: { courier: 1 }, suit: 'courier',
    stats: { shifts: 0, calls: 0, drones: 0, distance: 0, perfects: 0, bestFlow: 0, topSpeed: 0, playTime: 0 },
    daily: {},                    // yyyy-mm-dd -> best score
    // open world: everything found or finished in the city
    world: { parcels: {}, summits: {}, stations: {}, hoods: {}, jobs: {}, deeds: 0, pos: null, clock: 0.12 },
    settings: { sfx: 0.8, music: 0.6, quality: 'auto', haptics: true, lefty: false, tutorialDone: false },
    seenIntro: false,
  };
}

export class Save extends Emitter {
  constructor() {
    super();
    this.data = fresh();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw), f = fresh();
        this.data = { ...f, ...d, stats: { ...f.stats, ...d.stats }, settings: { ...f.settings, ...d.settings }, equip: { ...f.equip, ...d.equip }, gear: { ...f.gear, ...d.gear }, suits: { ...f.suits, ...d.suits }, world: { ...f.world, ...(d.world || {}) } };
      }
    } catch (e) { console.warn('save load failed', e); }
  }

  commit() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* private mode */ }
    this.emit('change');
  }

  reset() { this.data = fresh(); this.commit(); }

  // ---------------------------------------------------------------- economy
  addCoins(n) { this.data.coins = Math.max(0, Math.round(this.data.coins + n)); }

  /** Adds XP; returns the list of things unlocked by any level-ups. */
  addXp(n) {
    const d = this.data, unlocked = [];
    d.xp += Math.round(n);
    while (d.xp >= xpForLevel(d.level)) {
      d.xp -= xpForLevel(d.level); d.level++;
      unlocked.push({ type: 'level', level: d.level });
      for (const [id, lv] of Object.entries(MOD_UNLOCK_LEVEL)) if (lv === d.level) unlocked.push({ type: 'mod', mod: MOD_BY_ID[id] });
      const g = LEVEL_GEAR[d.level];
      if (g && !d.gear[g]) { d.gear[g] = 1; unlocked.push({ type: 'gear', gear: GEAR_BY_ID[g] }); }
      if (d.level === 3) this._suit('ember', unlocked);
      if (d.level === 7) this._suit('midnight', unlocked);
      if (d.level === 12) this._suit('subway', unlocked);
    }
    return unlocked;
  }
  _suit(id, unlocked) { if (!this.data.suits[id]) { this.data.suits[id] = 1; unlocked.push({ type: 'suit', suit: id }); } }

  grantGear(id, unlocked = []) {
    if (id && !this.data.gear[id]) { this.data.gear[id] = 1; unlocked.push({ type: 'gear', gear: GEAR_BY_ID[id] }); }
    return unlocked;
  }

  canUpgrade(id) {
    const lvl = this.data.gear[id];
    return !!lvl && lvl < MAX_GEAR_LEVEL && this.data.coins >= upgradeCost(GEAR_BY_ID[id], lvl);
  }
  upgrade(id) {
    if (!this.canUpgrade(id)) return false;
    this.data.coins -= upgradeCost(GEAR_BY_ID[id], this.data.gear[id]);
    this.data.gear[id]++;
    this.commit();
    return true;
  }
  equip(id) {
    const g = GEAR_BY_ID[id];
    if (!g || !this.data.gear[id]) return;
    this.data.equip[g.slot] = id; this.commit();
  }

  // ---------------------------------------------------------------- progress
  chapterUnlocked(i) {
    if (i === 0) return true;
    const prev = this.data.chapters[CHAPTERS[i - 1].id];
    return !!(prev && prev.clears > 0);
  }

  /** Marks a landmark as found; returns unlocks (set perks, gear, suits). */
  tagLandmark(id) {
    const d = this.data;
    if (d.landmarks[id]) return null;
    d.landmarks[id] = 1;
    const unlocked = [];
    const count = Object.keys(d.landmarks).length;
    const g = LANDMARK_GEAR[count];
    if (g) this.grantGear(g, unlocked);
    const lm = LANDMARKS.find((l) => l.id === id);
    if (this.setComplete(lm.set)) unlocked.push({ type: 'set', set: SETS[lm.set] });
    if (count === 10) this._suit('taxi', unlocked);
    if (count === 30) this._suit('liberty', unlocked);
    if (count === LANDMARKS.length) this._suit('gold', unlocked);
    return unlocked;
  }
  setComplete(set) { return LANDMARKS.filter((l) => l.set === set).every((l) => this.data.landmarks[l.id]); }
  landmarkCount() { return Object.keys(this.data.landmarks).length; }

  // ---------------------------------------------------------------- stats
  /** Builds { stats, mods } from gear, landmark sets and held run mods. */
  build(held = {}) {
    const stats = { ...BASE_STATS }, mods = baseRunMods();
    for (const slot of Object.keys(this.data.equip)) {
      const id = this.data.equip[slot], g = GEAR_BY_ID[id];
      if (g && this.data.gear[id]) g.apply(stats, mods, this.data.gear[id]);
    }
    for (const [key, set] of Object.entries(SETS)) if (this.setComplete(key)) set.apply(stats, mods);
    for (const [id, n] of Object.entries(held)) { const m = MOD_BY_ID[id]; if (m && n > 0) m.apply(stats, mods, n); }
    return { stats, mods };
  }
}
