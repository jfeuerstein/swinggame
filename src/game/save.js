// Player profile, persisted in localStorage.  Also derives the stat block
// from the route tools + the crew member's knack + in-run mods.
import { BASE_STATS } from '../player/player.js';
import { MOD_BY_ID, baseRunMods, MOD_UNLOCK_LEVEL, MOD_ONCE } from './mods.js';
import { TOOL_BY_ID } from './gear.js';
import { LANDMARKS } from './landmarks.js';
import { CHAPTERS, xpForLevel } from './chapters.js';
import { Emitter } from '../core/util.js';
import { CREW, CREW_START, OLD_SUIT, CREW_PERK } from '../player/crew.js';
import { unlocked as districtUnlocked, ownedTools } from './campaign.js';
import { CHARM_BY_ID, LINE_BY_ID, KEEP_OF } from './keepsakes.js';
import { REGULARS } from './customers.js';

const KEY = 'skyhook.save.v1';

const VERSION = 4; // what a save is written as; _merge brings an older one up to it

function fresh() {
  return {
    v: VERSION,
    coins: 0,
    xp: 0,
    level: 1,
    // (the route tools are not stored: a freed district's tool is in the kit, src/game/campaign.js ownedTools)
    chapters: {}, // id -> { stars, best (pay), clears }
    modsHad: [], // mods this save had before they had to be won (src/game/mods.js MOD_FROM)
    landmarks: {}, // id -> 1
    suits: { [CREW_START]: 1 },
    suit: CREW_START, // the crew you can play as (src/player/crew.js)
    stats: { shifts: 0, calls: 0, drones: 0, distance: 0, perfects: 0, bestFlow: 0, topSpeed: 0, playTime: 0 },
    // what the regulars gave, or tips bought (src/game/keepsakes.js): id -> 1, the charm worn and the line in use
    keeps: {},
    charm: '',
    line: '',
    raid: null, // Halcyon back over a free district: { id, n, stains } (src/game/campaign.js), and shifts since the last one
    calm: 0,
    daily: {}, // yyyy-mm-dd -> best pay
    rivals: {}, // district row id -> { wins, runs, best }  (src/game/rival.js)
    plates: {},
    plate: '', // the inks won (district row id, src/world/media.js -> 1) and the one the hero's line is drawn in ('' is plain)
    views: {}, // the hour a district is seen at behind the menus (district id -> hour), for one whose main set is complete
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
      anim: 'smooth',
      nav: 'bearing', // a shift's waypoint: 'bearing' (the needle and the address) or 'arrow' (Assist: the full arrow)
      hud: 'essential', // what is on screen in play: 'essential' (what is needed now) or 'full' (speed, height, wind, street and minimap too)
      cues: 'learn', // move cues (src/player/cues.js): 'learn' (they step back as you learn each move), 'always' or 'off'
    },
    seenIntro: false,
    fell: false, // whether Halcyon has come: the city starts in colour, and the first shift is when it goes (src/game/run.js)
    cues: {}, // how many times each move has been done (the move cues step back as you learn them)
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
      suits: { ...f.suits, ...d.suits },
      world: { ...f.world, ...(d.world || {}), v: (d.world && d.world.v) || 1 },
    };
    // (a save cut about by hand, or by another game's tool: nothing where there was something, words where there was a number)
    for (const k in f) if ((out[k] === null && f[k] !== null) || (typeof f[k] === 'number' && !Number.isFinite(out[k]))) out[k] = f[k];
    for (const k of ['streak', 'ease']) if (k in out && !Number.isFinite(out[k])) delete out[k];
    // lost parcels, the summits as collectibles, street requests and the set perks were cut: what a save kept of them goes
    for (const k of ['parcels', 'summits', 'deeds', 'sets']) delete out.world[k];
    if (out.world.milestones) for (const k of ['parcels', 'summits']) delete out.world.milestones[k];
    // gear had levels, slots and a loadout; the route tools come from the districts freed, so none of it is kept
    delete out.gear;
    delete out.equip;
    delete out.gearV;
    // the crew replaced the old suits: whoever a suit became joins in its place
    out.suits = Object.fromEntries(
      Object.keys(out.suits)
        .map((id) => [OLD_SUIT[id] || id, 1])
        .filter(([id]) => CREW[id]),
    );
    out.suits[CREW_START] = 1;
    out.suit = OLD_SUIT[out.suit] || out.suit;
    if (!out.suits[out.suit]) out.suit = CREW_START;
    // the choices of look went when the city got one look of its own
    for (const k of ['print', 'media', 'looksV']) delete out.settings[k];
    delete out.cover;
    // a shift was scored in points until v3, and is measured in pay since: an old best in points would read as a
    // fortune in tips, so the bests start again
    if (!(d.v >= 3)) {
      out.chapters = Object.fromEntries(Object.entries(out.chapters || {}).map(([id, r]) => [id, { ...r, best: 0 }]));
      out.daily = {};
    }
    // mods that came with a level once are won now (src/game/mods.js MOD_FROM): the ones a save had, it keeps
    if (!(d.v >= 4)) out.modsHad = Object.keys(MOD_ONCE).filter((id) => MOD_ONCE[id] <= (d.level || 1) || (d.modsHad || []).includes(id));
    // a save from before the city had anything to lose: Halcyon is already there if any work has been done
    if (d.fell === undefined) out.fell = out.stats.shifts > 0 || Object.keys(out.chapters || {}).length > 0;
    // a regular's story already heard out has its keepsake waiting; nothing worn that is not owned
    out.keeps = Object.fromEntries(Object.keys(out.keeps || {}).filter((id) => CHARM_BY_ID[id] || LINE_BY_ID[id]).map((id) => [id, 1])); // prettier-ignore
    for (const [id, r] of Object.entries(REGULARS)) if (KEEP_OF[id] && (out.regulars?.[id] || 0) >= r.beats.length) out.keeps[KEEP_OF[id].id] = 1;
    if (!out.keeps[out.charm] || !CHARM_BY_ID[out.charm]) out.charm = '';
    if (!out.keeps[out.line] || !LINE_BY_ID[out.line]) out.line = '';
    if (!out.raid || !Array.isArray(out.raid.stains) || !out.chapters[out.raid.id]) out.raid = null;
    out.v = VERSION;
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
      // (the crew and the route tools come as districts are freed: src/game/campaign.js)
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
  /**
   * Builds { stats, mods } from the route tools, the crew member's knack and held run mods.  `kit` (a list of tool
   * ids) replaces the first two: the daily shift hands everyone the same tools, whatever they own and whoever flies.
   */
  build(held = {}, kit = null) {
    const stats = { ...BASE_STATS },
      mods = baseRunMods();
    for (const t of kit ? kit.map((id) => TOOL_BY_ID[id]) : ownedTools(this)) t.apply(stats, mods); // the kit: always on
    const knack = kit ? null : CREW_PERK[this.data.suit];
    if (knack) knack.apply(stats, mods); // the courier on the line: their knack
    if (!kit) CHARM_BY_ID[this.data.charm]?.apply(stats, mods); // ...and the charm they wear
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
