// Player profile, persisted in localStorage.  Also derives the stat block
// from gear + the crew member's knack + in-run mods.
import { BASE_STATS } from '../player/player.js';
import { GEAR_BY_ID, STARTER_GEAR, LEVEL_GEAR, LANDMARK_GEAR, MAX_GEAR_LEVEL, upgradeCost, applyGear, migrateGearLevel } from './gear.js';
import { MOD_BY_ID, baseRunMods, MOD_UNLOCK_LEVEL } from './mods.js';
import { LANDMARKS } from './landmarks.js';
import { CHAPTERS, xpForLevel } from './chapters.js';
import { Emitter } from '../core/util.js';
import { CREW, CREW_START, OLD_SUIT, CREW_PERK } from '../player/crew.js';
import { unlocked as districtUnlocked } from './campaign.js';

const KEY = 'skyhook.save.v1';

function fresh() {
  const gear = {};
  for (const id of STARTER_GEAR) gear[id] = 1;
  return {
    v: 2,
    gearV: 2,
    coins: 0,
    xp: 0,
    level: 1,
    gear,
    equip: { gauntlet: 'g_standard', boots: 'b_runner', core: 'c_mesh', gadget: 'x_magnet' },
    chapters: {}, // id -> { stars, best, clears }
    landmarks: {}, // id -> 1
    suits: { [CREW_START]: 1 },
    suit: CREW_START, // the crew you can play as (src/player/crew.js)
    stats: { shifts: 0, calls: 0, drones: 0, distance: 0, perfects: 0, bestFlow: 0, topSpeed: 0, playTime: 0 },
    daily: {}, // yyyy-mm-dd -> best score
    rivals: {}, // medium id -> { wins, runs, best }  (src/game/rival.js)
    plates: {},
    plate: '', // the plates won (medium id -> 1) and the one the hero is printed in ('' is the comic)
    cover: '', // the hub's variant cover: '' for each chapter's own medium, or a medium id
    // open world: everything found or finished in the city
    world: {
      v: 2,
      stations: {},
      hoods: {},
      jobs: {},
      pages: {},
      pos: null,
      clock: 0.12,
      milestones: {},
      found: {},
      courses: {},
      covers: [],
    },
    settings: {
      sfx: 0.8,
      music: 0.6,
      quality: 'auto',
      haptics: true,
      lefty: false,
      tutorialDone: false,
      tutorialStep: 0,
      motion: 'auto',
      sensitivity: 1,
      fpsCap: 0,
      print: true,
      media: true,
      looksV: 3,
      anim: 'smooth',
      nav: 'bearing', // a shift's waypoint: 'bearing' (the needle and the address) or 'arrow' (Assist: the full arrow)
    },
    seenIntro: false,
  };
}

export class Save extends Emitter {
  constructor() {
    super();
    this.data = fresh();
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch (_) {
      /* storage blocked */
    }
    if (raw) {
      const d = parse(raw);
      if (d) {
        this.data = this._merge(d);
        try {
          localStorage.setItem(KEY + '.bak', raw);
        } catch (_) {
          /* full */
        }
      } // last known good, from this session's start
      else {
        // damaged: keep the broken copy aside (so the next save cannot destroy it) and fall back to the backup
        try {
          localStorage.setItem(KEY + '.damaged', raw);
        } catch (_) {
          /* full */
        }
        const b = parse(safeGet(KEY + '.bak'));
        if (b) this.data = this._merge(b);
        this.recovered = !!b;
      }
    }
    // two copies of the game open at once would overwrite each other's progress: the newer one takes over
    this.instance = Math.random().toString(36).slice(2);
    try {
      localStorage.setItem(KEY + '.owner', this.instance);
    } catch (_) {
      /* blocked */
    }
    addEventListener('storage', (e) => {
      if (e.key === KEY + '.owner' && e.newValue && e.newValue !== this.instance) {
        this.readOnly = true;
        this.emit('otherTab');
      }
    });
  }

  /** Fills in anything an older save lacks, and drops references that no longer exist. */
  _merge(d) {
    const f = fresh();
    const out = {
      ...f,
      ...d,
      stats: { ...f.stats, ...d.stats },
      settings: { ...f.settings, ...d.settings },
      equip: { ...f.equip, ...d.equip },
      gear: { ...f.gear, ...d.gear },
      suits: { ...f.suits, ...d.suits },
      world: { ...f.world, ...(d.world || {}), v: (d.world && d.world.v) || 1 },
    };
    // lost parcels, the summits as collectibles, street requests and the set perks were cut: what a save kept of them goes
    for (const k of ['parcels', 'summits', 'deeds', 'sets']) delete out.world[k];
    if (out.world.milestones) for (const k of ['parcels', 'summits']) delete out.world.milestones[k];
    for (const slot of Object.keys(out.equip)) if (!GEAR_BY_ID[out.equip[slot]] || !out.gear[out.equip[slot]]) out.equip[slot] = f.equip[slot];
    for (const id of Object.keys(out.gear)) if (!GEAR_BY_ID[id]) delete out.gear[id];
    // the crew replaced the old suits: whoever a suit became joins in its place
    out.suits = Object.fromEntries(
      Object.keys(out.suits)
        .map((id) => [OLD_SUIT[id] || id, 1])
        .filter(([id]) => CREW[id]),
    );
    out.suits[CREW_START] = 1;
    out.suit = OLD_SUIT[out.suit] || out.suit;
    if (!out.suits[out.suit]) out.suit = CREW_START;
    // the district media were the default until they proved harder to read than the comic; now a district prints in
    // its medium only once the crew has freed it (Halcyon's grey everywhere else), so every save moves to that once,
    // and the plain comic stays a choice in Settings
    if (out.settings.looksV !== 3) {
      out.settings.media = true;
      out.settings.looksV = 3;
    }
    // gear went from ten levels to three
    if (d.gearV !== 2) {
      for (const id of Object.keys(out.gear)) out.gear[id] = migrateGearLevel(out.gear[id]);
      out.gearV = 2;
    }
    out.v = 2;
    return out;
  }

  commit() {
    if (this.readOnly) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
      this.failed = false;
    } catch (e) {
      if (!this.failed) {
        this.failed = true;
        this.emit('saveFailed', e);
      }
    }
    this.emit('change');
  }

  /** The whole profile as a compact code the player can keep somewhere else, and the way back in. */
  exportCode() {
    // the summit covers are pictures: they stay on this device and keep the code short
    const d = { ...this.data, world: { ...this.data.world, covers: [] } };
    return 'SKY1.' + btoa(unescape(encodeURIComponent(JSON.stringify(d))));
  }
  importCode(code) {
    const t = String(code || '').trim();
    if (!t.startsWith('SKY1.')) return false;
    let d = null;
    try {
      d = parse(decodeURIComponent(escape(atob(t.slice(5).replace(/\s+/g, '')))));
    } catch (e) {
      return false;
    } // a code cut short or mistyped
    if (!d || typeof d !== 'object' || !d.world) return false;
    this.data = this._merge(d);
    this.readOnly = false;
    this.commit();
    return true;
  }

  reset() {
    this.data = fresh();
    this.commit();
  }

  // ---------------------------------------------------------------- economy
  // tips keep their fractions (a 1.3x bonus on a 1-tip coin must count); screens show the whole number
  addCoins(n) {
    this.data.coins = Math.max(0, Math.round((this.data.coins + n) * 100) / 100);
  }

  /** Adds XP; returns the list of things unlocked by any level-ups. */
  addXp(n) {
    const d = this.data,
      unlocked = [];
    d.xp += Math.round(n);
    while (d.xp >= xpForLevel(d.level)) {
      d.xp -= xpForLevel(d.level);
      d.level++;
      const mark = unlocked.length;
      unlocked.push({ type: 'level', level: d.level });
      for (const [id, lv] of Object.entries(MOD_UNLOCK_LEVEL)) if (lv === d.level) unlocked.push({ type: 'mod', mod: MOD_BY_ID[id] });
      const g = LEVEL_GEAR[d.level];
      if (g && !d.gear[g]) {
        d.gear[g] = 1;
        unlocked.push({ type: 'gear', gear: GEAR_BY_ID[g] });
      }
      // (the crew join as districts are freed: src/game/campaign.js)
      // a level that unlocks nothing new still pays
      if (unlocked.length - mark === 1) {
        const n = 150 + d.level * 40;
        this.addCoins(n);
        unlocked.push({ type: 'tips', n, level: d.level });
      }
    }
    return unlocked;
  }
  _suit(id, unlocked) {
    if (!this.data.suits[id]) {
      this.data.suits[id] = 1;
      unlocked.push({ type: 'suit', suit: id });
    }
  }

  grantGear(id, unlocked = []) {
    if (id && !this.data.gear[id]) {
      this.data.gear[id] = 1;
      unlocked.push({ type: 'gear', gear: GEAR_BY_ID[id] });
    }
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
    this.data.equip[g.slot] = id;
    this.commit();
  }

  // ---------------------------------------------------------------- progress
  /** A district can be worked once the one before it is free (src/game/campaign.js). */
  chapterUnlocked(i) {
    return districtUnlocked(this, i);
  }

  /** Marks a landmark as found; returns unlocks (a whole Album page, gear, suits). */
  tagLandmark(id) {
    const d = this.data;
    if (d.landmarks[id]) return null;
    d.landmarks[id] = 1;
    const unlocked = [];
    const count = Object.keys(d.landmarks).length;
    const g = LANDMARK_GEAR[count];
    if (g) this.grantGear(g, unlocked);
    const lm = LANDMARKS.find((l) => l.id === id);
    if (lm.district && this.pageComplete(lm.district)) unlocked.push({ type: 'page', district: lm.district });
    if (count === LANDMARKS.length) this._suit('ari', unlocked);
    return unlocked;
  }
  /** Every postcard on a district's Album page found (landmarks are given their district when placed). */
  pageComplete(district) {
    return LANDMARKS.filter((l) => l.district === district).every((l) => this.data.landmarks[l.id]);
  }
  landmarkCount() {
    return Object.keys(this.data.landmarks).length;
  }

  // ---------------------------------------------------------------- stats
  /** Builds { stats, mods } from gear, the crew member's knack and held run mods. */
  build(held = {}) {
    const stats = { ...BASE_STATS },
      mods = baseRunMods();
    for (const slot of Object.keys(this.data.equip)) {
      const id = this.data.equip[slot],
        g = GEAR_BY_ID[id];
      if (g && this.data.gear[id]) applyGear(g, stats, mods, this.data.gear[id]);
    }
    const knack = CREW_PERK[this.data.suit];
    if (knack) knack.apply(stats, mods); // the courier on the line: their knack
    for (const [id, n] of Object.entries(held)) {
      const m = MOD_BY_ID[id];
      if (m && n > 0) m.apply(stats, mods, n);
    }
    return { stats, mods };
  }
}

function parse(raw) {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    return d && typeof d === 'object' ? d : null;
  } catch (_) {
    return null;
  }
}
function safeGet(k) {
  try {
    return localStorage.getItem(k);
  } catch (_) {
    return null;
  }
}
