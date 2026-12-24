// Top-level game object: owns the player, entities, UI and the current run,
// and moves between the hub, a shift, free roam, drafts and summaries.
import * as THREE from 'three';
import { Player } from '../player/player.js';
import { Avatar } from '../player/avatar.js';
import { MoveCues } from '../player/cues.js';
import { Letters } from '../ui/letters.js';
import { CREW } from '../player/crew.js';
import { ChaseCamera } from '../player/camera.js';
import { Input } from '../player/input.js';
import { Entities } from './entities.js';
import { Traffic } from '../world/traffic.js';
import { Run, dailySeed } from './run.js';
import { faceOff } from './showdown.js';
import { CHAPTERS, ROAM_START } from './chapters.js';
import { LANDMARKS, placeLandmarks } from './landmarks.js';
import { Hud, h } from '../ui/hud.js';
import { Menus } from '../ui/menus.js';
import { AudioEngine } from '../audio/audio.js';
import { clamp, smooth, fmtNum, TAU } from '../core/util.js';
import { view } from '../core/viewport.js';
import { setOutlineViewport } from '../core/toon.js';
import { setLineViewport } from '../world/inklines.js';
import { Fixtures } from '../world/fixtures.js';
import { ArchParts } from '../world/archparts.js';
import { Surfaces } from '../world/surfaces.js';
import { StreetLife } from '../world/streetlife.js';
import { CityFX } from '../world/cityfx.js';
import { addCourses } from './courses.js';
import { Bench } from './bench.js';
import { Boats } from '../world/boats.js';
import { HalcyonBoards } from '../world/billboards.js';
import { Recruits } from './recruits.js';
import { SpeedLines, Decals, FinalPass } from '../player/motionfx.js';
import { SunShadow } from '../world/shadows.js';
import { Haptics } from '../core/haptics.js';
import { OpenWorld } from './openworld.js';
import { CityMap } from '../ui/map.js';
import { heldIds, inkMarks, raid, rainOver, keepRule } from './campaign.js';
import { applyInk } from './inks.js';
import { Playtest } from '../ui/playtest.js';

// hub postcards: where the hero perches for each district and the landmark they look out at
export const HUB_VIEWS = {
  fidi: { perch: [40.7035, -74.0125], look: [40.7075, -74.0085], lift: 0, low: 18 }, // the Wall Street towers with the sun on them, from down by the Battery
  downtown: { perch: [40.7238, -73.9985], look: [40.713, -74.0132], lift: 0 },
  chelsea: { perch: [40.7402, -73.993], look: [40.7484, -73.9857], lift: 0 }, // the Empire State from the south-west
  midtown: { perch: [40.745, -73.9745], look: [40.7484, -73.9857], lift: 0, pan: 50 }, // the Empire State against the sunset, from Murray Hill
  uptown: { perch: [40.7765, -73.9638], look: [40.7662, -73.981], lift: -12 }, // across Central Park to the towers on its south side
  harlem: { perch: [40.8058, -73.9498], look: [40.758, -73.98], lift: 0 }, // the Midtown skyline, far off
};

const TUTORIAL = [
  {
    id: 'hold',
    g: 'hold',
    a: 'Hold to swing',
    b: 'Press and hold: you run off the roof and your line grabs a building.',
    street: { g: 'tap', a: 'Tap to jump, then hold', b: 'Down on the street, tap to jump and hold to throw a line.' },
    done: (t) => t.attach >= 1 && t.time > 1.2,
  },
  { id: 'steer', g: 'drag', a: 'Drag to steer', b: 'Keep holding and slide your thumb left or right to follow the street.', done: (t) => t.steer > 1.2 },
  {
    id: 'release',
    g: 'release',
    a: 'Let go on the upswing',
    b: 'Release as you rise: a perfect one gives more speed and more Flow.',
    done: (t) => t.perfect >= 1 || t.release >= 3,
  },
  { id: 'boost', g: 'up', a: 'Flick up to boost', b: 'A quick upward flick fires an air boost (or a jump on the ground).', done: (t) => t.dash >= 1 },
  {
    id: 'dive',
    g: 'down',
    a: 'Flick down to dive',
    b: 'Drop straight down onto the gold marker, or hold to catch a line out of the fall.',
    done: (t) => t.dive >= 1,
  },
  {
    id: 'wall',
    g: 'climb',
    a: 'Run up walls',
    b: 'Swing into a building and keep holding: you sprint straight up it.',
    done: (t) => t.wall >= 1 || t.time > 14,
  },
  {
    id: 'tap',
    g: 'tap',
    a: 'Tap to zip',
    b: 'Look at a ledge and tap: your line zips you up to it. Tap again as its mark goes gold to leap off it.',
    done: (t) => t.zip >= 1 || t.time > 12,
  },
];

/** The lessons nobody can play without: hold, steer, let go. */
const BASICS = 3;

export class Game {
  constructor(renderer, scene, camera, world, save) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.save = save;
    this.speedLines = new SpeedLines(scene);
    this.decals = new Decals(scene, world.env);
    this.pass = new FinalPass(renderer);
    this.pass.attachEnv(world.env.uniforms);
    this.pass.attachMedia(world.media);
    this.letters = new Letters(scene, camera);
    this.letters.onWord = () => this.run && (this.run.hush = Math.max(this.run.hush, 0.7)); // a word in the air and a move sign over the hero: one at a time
    this.letters.busy = () => this.hud?.bannerT > 0;
    this.letters.quietAt = (x, z) => world.media.isQuiet(x, z, 20);
    this.sunShadow = new SunShadow(world.env);
    this.state = 'boot';
    this.finale = null; // something to watch before the report: { t, on } (_freed)
    this.run = null;
    this.timeScale = 1;
    this.beatS = null; // a beat of slow motion running (see beat)
    this.bench = new Bench(this); // the performance test (state 'bench')
    this.districtName = '';
    this.lmT = 0;
    this.roamT = 0;
    this.lmBeacons = new Map();
    this.fps = { acc: 0, n: 0, band: 0, scale: 1, trial: null, capped: 0, shed: 0 };
    this.covered = { hub: false, over: false, map: false }; // opaque UI over the whole scene (set by menus and the map)
  }

  async init(onProgress) {
    const { scene, world, save } = this;
    this.audio = new AudioEngine(save);
    this.haptics = new Haptics(save);
    this.player = new Player(world);
    this.avatar = new Avatar(scene, this.player, world);
    this.cues = new MoveCues(this.player, save, () => !!this.run && !this.run.roam);
    this.entities = new Entities(scene, world, this.player);
    this.entities.eye = this.camera.position;
    this.traffic = new Traffic(scene, world);
    onProgress(0.92, 'Suiting up');
    this.avatar.setLine(save.data.line);
    this.avatar.setSuit(save.data.suit); // before load, so the right crew member is the one fetched
    await Promise.all([this.avatar.load(), this.entities.load(), this.traffic.load()]);
    this.cam = new ChaseCamera(this.camera, this.player, world);
    this.input = new Input(document.getElementById('gl'));
    this.input.enabled = false;
    // the thumb gets a click on press, release and flick, like a physical trigger
    this.input.onGesture = (g) => {
      if (this.state === 'play') this.haptics.tick(g === 'flick' ? 'medium' : 'light');
    };
    this.avatar.camera = this.camera;
    const ui = document.getElementById('ui');
    this.hud = new Hud(ui, this);
    this.menus = new Menus(ui, this);
    placeLandmarks(world);
    this.landmarkTotal = LANDMARKS.length;
    // the open city: everything there is to find and do while roaming
    this.open = new OpenWorld(this, world.places);
    await this.open.crowd.load();
    this.props = new Fixtures(this.scene, this.world, { multiDraw: this.renderer.extensions.has('WEBGL_multi_draw') });
    await this.props.load();
    // the fire escapes, stoops, bays, awnings, window units and rooftop plant modelled near the camera
    this.arch = new ArchParts(this.scene, this.world, { multiDraw: this.renderer.extensions.has('WEBGL_multi_draw') });
    await this.arch.load();
    this.world.arch = this.arch;
    // the washing lines, awnings, scaffolds, cranes and tower tops the hero can use, read from the same layout
    this.surfaces = new Surfaces(this.world);
    this.surfaces.init(this.arch);
    this.world.surfaces = this.player.surfaces = this.surfaces;
    addCourses(this.open, this.surfaces); // Laundry Day, the Crown Tour, Awning Alley, the sky routes and the Summit Runs
    this.recruits = new Recruits(this);
    this.playtest = new Playtest(this); // docs/PLAYTEST.md
    // Halcyon's billboards on the held districts' roofs, torn down by the colour wave when one is freed
    this.boards = new HalcyonBoards(
      this.scene,
      world,
      CHAPTERS.map((c) => ({ id: c.id, ...world.project(c.lat, c.lon), r: c.radius })),
    );
    this.life = new StreetLife(this.scene, this.world);
    // the wind down the avenues, the steam stacks and the showers
    this.fx = new CityFX(this.scene, this.world, this.life.vents);
    this.boats = new Boats(this.scene, this.world);
    this.map = new CityMap(ui, this);
    this.entities.on('pickup', (k) => this.open.onPickup(k));
    this._wireAudio();
    this.applySettings();
    this.applyLoadout();
    this.syncHeld();
    onProgress(0.97, 'Mixing inks');
    await this.warmShaders();
    onProgress(1, 'Ready');
  }

  /** The districts Halcyon still holds wear its grade (src/world/media.js); a `?held=` in the address overrides it. */
  syncHeld() {
    if (!(typeof location !== 'undefined' && /[?&]held=/.test(location.search)))
      this.world.media.setHeld?.(heldIds(this.save), { paint: inkMarks(this.save), stain: raid(this.save)?.stains });
    this.boards?.setHeld(this.world.media.held || []);
  }

  /**
   * Compile every shader program up front (hidden things too: far tiles, markers, drones, the boss), so the first
   * ring, drone or impact never stalls a frame while the GPU driver compiles.
   */
  async warmShaders() {
    const r = this.renderer,
      extra = this.entities.warmGroup(),
      hidden = [];
    extra.position.copy(this.camera.position);
    this.scene.add(extra);
    this.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    try {
      // held ground sends the picture through the last pass (an offscreen target, which needs its own variant of every
      // program); a free city is drawn straight to the screen.  Both are ready before the first frame
      this.pass.warm();
      const both = [this.pass.rt, null];
      if (!this.world.media.heldActive) both.reverse();
      for (const rt of both) {
        r.setRenderTarget(rt);
        if (r.compileAsync) await r.compileAsync(this.scene, this.camera);
        else r.compile(this.scene, this.camera);
      }
      r.setRenderTarget(null);
    } catch (e) {
      console.warn('shader warm-up skipped', e);
    }
    for (const o of hidden) o.visible = false;
    this.scene.remove(extra);
  }

  _wireAudio() {
    const p = this.player,
      a = this.audio,
      t = (this.tut = { attach: 0, steer: 0, perfect: 0, release: 0, dash: 0, dive: 0, wall: 0, zip: 0, time: 0, step: -1 });
    const hp = this.haptics;
    p.on('attach', (dive, kind) => {
      a.play('attach', 0.5, 0.9 + Math.random() * 0.25);
      t.attach++;
      this.decals.star(p.anchor, 1.1);
      // a crane's jib groans as it takes the weight; a spire rings
      if (kind === 'jib') {
        a.play('twang', 0.45, 0.55);
        this.letters.sfx('jib', p.pos);
        this.hud.hintOnce('The jib turns with you: swing hard to slew it, let go for the sling', 2.4, 90, 2);
      } else if (kind === 'spire') a.play('tab', 0.35, 0.7);
    });
    // the catch: the line takes the hero's weight.  A long line sounds lower, a hard catch hits harder.
    p.on('taut', (load, len) => {
      a.play('twang', 0.16 + Math.min(load, 1) * 0.5, clamp(Math.sqrt(34 / Math.max(len, 8)), 0.65, 1.7));
      hp.tick(load > 0.55 ? 'heavy' : 'medium');
      if (load > 0.6) this.hitStop(0.04);
      if (load > 0.85) this.letters.sfx('catch', p.pos);
      a.beat('catch');
    });
    p.on('bottom', (load) => {
      a.beat('bottom');
      if (load > 1.6) {
        a.play('dive', clamp((load - 1.2) * 0.12, 0, 0.4), 1.6);
        hp.tick('light');
      }
    });
    p.on('sweet', () => {
      a.play('tab', 0.22, 2.0);
      hp.tick('light');
    });
    p.on('nearmiss', () => {
      a.play('release', 0.55, 1.55);
      this.cam.addShake(0.14);
      hp.tick('light');
    });
    p.on('release', (perfect) => {
      a.play('release', 0.35, 0.9 + Math.random() * 0.2);
      a.beat('release');
      t.release++;
      if (perfect) {
        a.beat('perfect');
        t.perfect++;
        // a good swing: the world eases into a beat of slow motion as you leave the line, the lens breathes out with
        // the speed, gold lines stream past and the thumb gets a firm tick; the faster the swing, the longer the beat
        const k = clamp((p.vel.length() - 16) / 28, 0.3, 1);
        this.impact(k);
        this.cam.punch(2.5 + 3 * k);
        this.letters.sfx('release', p.pos);
        const mph = Math.round(p.vel.length() * 2.237);
        this.snap('Perfect release · ' + mph + ' mph', mph * 4);
      }
    });
    p.on('dash', () => {
      this.letters.sfx('dash', p.pos);
      a.play('dash', 0.8);
      this.cam.kick = 9;
      this.haptic(15);
      t.dash++;
      this.speedLines.burst = 0.8;
    });
    p.on('dive', () => {
      a.play('dive', 0.5);
      t.dive++;
    });
    // a trick: the lens punches in and the frame leans with a twist; when the turn lands its shape the page slips a
    // little (a signature lands with a beat of slow motion)
    p.on('trick', (name, kind, dir) => {
      const m = p.moves[p.moves.length - 1];
      this.cam.punch(kind === 'sig' ? 3.5 : 2.2, m && m.axis === 'roll' ? -dir * 0.9 : 0);
      this.speedLines.burst = Math.max(this.speedLines.burst, 0.25);
    });
    p.on('trickHit', (kind) => {
      if (kind === 'sig') {
        this.impact(0.6);
        this.cam.addShake(0.2);
      } else this.pass.hit(0.3, 0.2);
      hp.tick('light');
    });
    p.on('jump', () => a.play('jump', 0.5));
    // a zip: the line flies (its whizz), bites (a tick in the thumb, the lens punching in a touch) and hauls you up
    p.on('zip', () => {
      a.play('zip', 0.6);
      t.zip++;
    });
    p.on('zipBite', () => {
      a.play('tab', 0.35, 0.9);
      hp.tick('light');
      this.cam.punch(1.6);
      this.speedLines.burst = Math.max(this.speedLines.burst, 0.3);
    });
    p.on('launch', (door, timed) => {
      a.play('dash', 0.7, 1.2);
      this.cam.kick = 8;
      if (!timed) return;
      // jumped off right as they got there: the same beat as letting go of a line at the right moment
      a.beat('perfect');
      this.impact(0.55);
      this.cam.punch(4);
      this.letters.sfx('release', p.pos);
    });
    // a pull on a line, a leap off a wall or the edge of a roof: small, and quick to be over
    p.on('tug', (at) => {
      a.play('zip', 0.4, 1.35);
      hp.tick('light');
      this.decals.star(at, 0.8);
      this.cam.punch(1.4);
      this.speedLines.burst = Math.max(this.speedLines.burst, 0.3);
    });
    p.on('wallLeap', () => {
      a.play('jump', 0.45, 1.15);
      hp.tick('light');
      this.cam.punch(1.4);
    });
    p.on('ledge', (leap) => leap && a.play('jump', 0.45, 1.1));
    p.on('wallrun', () => {
      a.play('land', 0.4, 1.3);
      t.wall++;
    });
    p.on('vault', () => a.play('jump', 0.4, 1.2));
    p.on('land', (impact) => {
      if (impact > 26) {
        a.play('slam', 0.8);
        this.cam.addShake(0.45);
        this.haptic(25);
        if (impact > 36) this.impact(0.8, false);
        if (impact > 30) this.letters.sfx('slam', p.pos, 1.1);
      } else if (impact > 4) a.play('land', 0.5);
      this._dust(impact);
    });
    p.on('noanchor', () => a.play('deny', 0.25, 1.4));
    p.on('lineBlocked', () => this.hud.hintOnce('Lift and press again to fire a line', 1.6));
    p.on('bonk', () => {
      a.play('land', 0.5, 0.8);
      this.cam.addShake(0.2);
    });
    // a boost with none left, or a tap with nothing in reach: said, not just ignored (a phone is often on silent)
    p.on('denied', (what) => {
      a.play('deny', what === 'reach' ? 0.15 : 0.3, what === 'reach' ? 1.4 : 1);
      this.haptic(6);
      if (what === 'reach') return this.hud.hintOnce('No ledge in reach · hold to swing', 1.4, 30);
      this.hud.noBoost();
      this.hud.hintOnce('No boost left: it comes back on its own', 1.6);
    });
    p.on('dashReady', () => a.play('tab', 0.3, 1.5));
    this._wireSurfaces();
    // each move done counts toward knowing it: its cue drops the words, then the sign (src/player/cues.js)
    const cu = this.cues;
    p.on('whip', () => cu.did('whip'));
    p.on('roll', () => cu.did('roll'));
    p.on('bounce', (pd, deep) => deep && cu.did('bounce'));
    p.on('zip', (door) => cu.did(door ? 'door' : 'zip'));
    p.on('launch', (door) => door || cu.did('launch'));
    p.on('railOff', () => cu.did('rail'));
    p.on('wallKick', () => cu.did('wall'));
    p.on('jump', (kind) => kind === 'wall' && cu.did('wall'));
    p.on('trickHit', () => cu.did('trick'));
    p.on('reel', () => cu.did('reel'));
    p.on('knock', (burned) => cu.did(burned ? 'burn' : 'knock'));
    p.on('dodge', () => cu.did('dodge'));
    p.on('release', (perfect, auto, kind) => (kind === 'jib' || kind === 'spire') && cu.did(kind));
  }

  /** The city's own surfaces and the moves that use them: what they sound like, how the camera and the page answer. */
  _wireSurfaces() {
    const p = this.player,
      a = this.audio,
      hp = this.haptics;
    p.on('rail', (rl) => {
      a.play('land', 0.4, 1.5);
      a.slap(1);
      hp.tick('light');
      this.find('line', rl);
    });
    p.on('slap', (sp) => a.slap(Math.min(1, sp / 28)));
    p.on('railOff', (how, t) => {
      a.play('jump', 0.45, 1.25);
      if (how === 'end' && t > 0.6) this.speedLines.burst = Math.max(this.speedLines.burst, 0.5);
    });
    p.on('bounce', (pd, deep, n) => {
      a.play('land', 0.45, 0.6);
      a.play('tab', 0.3, 0.75 + Math.min(n, 4) * 0.12);
      hp.tick(deep ? 'heavy' : 'medium');
      this.cam.kick = deep ? 7 : 4;
      if (deep || n >= 2) this.letters.sfx('bounce', p.pos);
    });
    p.on('perch', (top) => this._perch(top));
    // the corner whip reads in two beats after the corner is marked: the line on it (a zip), the sling (the lettering
    // and a breath of speed lines); the camera follows round on its springs, no cut and no page slip
    p.on('whipStart', () => {
      a.play('zip', 0.5, 1.1);
      hp.tick('medium');
      this.cam.punch(2);
    });
    p.on('whip', () => {
      a.play('release', 0.5, 1.3);
      this.letters.sfx('whip', p.pos);
      this.speedLines.burst = Math.max(this.speedLines.burst, 0.5);
      this.cam.kick = Math.max(this.cam.kick, 3);
    });
    p.on('wallKick', () => {
      a.play('jump', 0.5, 1.1);
      this.cam.kick = 5;
      hp.tick('medium');
    });
    p.on('climb', (c) => {
      a.play('tab', 0.25, 1.2);
      this.find('climb', c);
    });
    p.on('skim', (what) => {
      a.play('land', 0.3, 1.6);
      hp.tick('light');
      // a cab or a bus you tag leans on its horn
      if (what && what.seg) {
        a.honk(0.1);
        this.letters.sfx('honk', p.pos, 0.8);
      }
    });
    p.on('roll', () => {
      a.play('land', 0.35, 1.4);
      hp.tick('light');
    });
    // a hard landing held still: the frame freezes on it
    p.on('stick', (impact, links) => {
      this.letters.sfx('stick', p.pos, 1.1);
      this.cam.addShake(0.3);
      this.hitStop(0.07);
      this.hud.pop('STUCK IT', '#f6ead0', true);
      this.snap('Stuck the landing', 400 + links * 120);
    });
    p.on('reel', (dir) => {
      a.play('zip', 0.18, dir < 0 ? 1.5 : 0.85);
      this.hud.hintOnce(dir < 0 ? 'Reeling in: a tighter, faster arc' : 'Paying out: a longer, lower arc', 1.6, 120, 1);
    });
    p.on('tempo', (level, before) => {
      a.tempo(level);
      if (level > before && level >= 2) this.hud.pop('Tempo ' + level, '#7fe8ff');
    });
    p.on('trickBank', (b) => {
      this._lastBank = { links: b.links, at: performance.now() };
    });
    // the city answers: pigeons going up, steam under you, the weather turning
    this.life.onScatter = (flock) => {
      const n = flock.birds.length;
      a.flap(Math.min(10, 3 + n));
      if (n >= 6 && flock.ledge) this.letters.sfx('flap', p.pos, 0.8);
    };
    this.fx.onSteam = () => {
      a.steam();
      this.cam.kick = 3;
    };
    this.fx.onRain = (on) => {
      if (on) this.hud.toast('Rain', 'The walls are slick: shorter wall-runs, longer slides.');
    };
  }

  /** Standing on a crown, a pyramid or a crane's cab: the camera pulls out for the view, and a long run up to it at sunset makes a photo. */
  _perch(top) {
    const ft = Math.round(top.top * 3.281);
    this.audio.play('perfect', 0.35, 0.8);
    this.cam.vista(3.2);
    const fresh = this.find(top.kind === 'crane' ? 'crane' : 'perch', top);
    const label = top.kind === 'crane' ? 'Crane cab' : top.kind === 'pyramid' ? 'Pyramid top' : 'Crown';
    this.hud.banner(label, ft + ' ft' + (fresh ? ' · new perch' : ''), 'summit');
    if (this.run) this.run.addFlow(fresh ? 12 : 4);
    // a summit photo: golden hour or sunset, and a chain of four or more that ended on the crown
    const b = this._lastBank,
      golden = ['golden', 'sunset', 'dusk'].includes(this.world.env.name);
    if (golden && b && b.links >= 4 && performance.now() - b.at < 1500 && top.kind !== 'crane')
      this._cover(label + ' · ' + ft + ' ft · ' + b.links + '-link chain');
    this._lastBank = null;
  }

  /**
   * Somewhere found for the first time (a perch, a washing line, a climb): kept in the save so the city map can show it.
   * Returns true the first time.
   */
  find(kind, it) {
    const w = this.save.data.world,
      f = (w.found ||= {}),
      x = it.cx ?? it.x,
      z = it.cz ?? it.z,
      id = it.id || kind[0] + Math.round(x) + ',' + Math.round(z);
    if (f[id]) return false;
    f[id] = [kind, Math.round(x), Math.round(z)];
    this.save.commit();
    if (this.map && this.map.invalidate) this.map.invalidate();
    return true;
  }

  /** A photo of the frame a beat from now: kept (six at most) in the save for the City tab. */
  _cover(caption) {
    this._coverReq = { caption, at: performance.now() + 900 };
  }
  _takeCover() {
    const r = this._coverReq;
    this._coverReq = null;
    const src = this.renderer.domElement,
      w = 300,
      h = Math.round((300 * src.height) / Math.max(1, src.width));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    let url;
    try {
      c.getContext('2d').drawImage(src, 0, 0, w, h);
      url = c.toDataURL('image/jpeg', 0.72);
    } catch (e) {
      return;
    }
    const list = (this.save.data.world.covers ||= []);
    list.push({ img: url, caption: r.caption, at: Date.now() });
    while (list.length > 6) list.shift();
    this.save.commit();
    this.hud.toast('Photo kept', r.caption + ' · in the City tab');
  }

  _dust(impact) {
    if (impact < 8) return;
    const p = this.player.pos,
      fy = p.y - this.player.radius;
    this.decals.ring(p.x, fy, p.z, 1.6 + Math.min(impact, 40) * 0.07);
    if (impact > 26) {
      this.decals.crack(p.x, fy, p.z, 2.2 + Math.min(impact, 50) * 0.04);
      this.pass.hit(0.5, 0.25);
    }
    this.entities.fx.burst(p.x, p.y - 0.4, p.z, 0xf6ead0, Math.min(24, 6 + impact * 0.5), 5 + impact * 0.1, 0.6, 0.5, 3);
  }

  haptic(ms) {
    this.haptics.tick(ms >= 25 ? 'heavy' : ms >= 14 ? 'medium' : 'light');
  }
  /** Weight on a moment: the world all but stops for `sec`, eased in and out rather than frozen on a frame. */
  hitStop(sec) {
    this.beat(0.2, sec, 0.12, 0.04);
  }
  /**
   * A beat of slow motion: the world eases down to `k` of its speed over `ease`, holds it for `hold` and eases back
   * over `out` (all in real time).  A deeper beat already running is kept, held at least as long.
   */
  beat(k, hold, out = 0.3, ease = 0.08) {
    const b = this.beatS;
    if (b && b.t < b.in + b.hold + b.out) {
      if (b.k <= k) {
        if (b.t < b.in + b.hold) b.hold = Math.max(b.hold, b.t - b.in + hold);
        return;
      }
      this.beatS = { k, hold, out, in: ease, t: 0, from: this._beatK(0) };
      return;
    }
    this.beatS = { k, hold, out, in: ease, t: 0, from: 1 };
  }
  /** The speed the world runs at in the current beat, after `rawDt` more real time. */
  _beatK(rawDt) {
    const b = this.beatS;
    if (!b) return 1;
    b.t += rawDt;
    const t = b.t;
    if (t < b.in) return b.from + (b.k - b.from) * smooth(t / b.in);
    if (t < b.in + b.hold) return b.k;
    if (t < b.in + b.hold + b.out) return b.k + (1 - b.k) * smooth((t - b.in - b.hold) / b.out);
    this.beatS = null;
    return 1;
  }
  /** A photo finish: the world runs at `k` for `secs` (real time) and eases back over the last fifth. */
  slowmo(k, secs) {
    this.slowK = k;
    this.slowT = this.slowT0 = secs;
  }
  /**
   * An inset of a door across the city: a frame drawn from a camera near `at`, taken on the next render (a beat
   * before a drone lands there) and kept under `key`; showDoorShot puts it in the corner if the drone does win.
   */
  doorShot(at, key, drone = null) {
    if (!this.run || this.run.roam) return;
    (this._doorReqs ||= []).push({ at: { x: at.x, y: at.y, z: at.z }, key, drone });
  }
  showDoorShot(key, caption) {
    const c = this._doorPics && this._doorPics.get(key);
    if (!c) return;
    this._doorPics.delete(key);
    this.hud.inset(c, caption);
  }
  _takeDoorShot(r) {
    const cam = (this._doorCam ||= new THREE.PerspectiveCamera(50, 1, 0.5, 3000)),
      main = this.camera,
      a = r.at;
    // from the hero's side of the door, off to one side and high enough to clear the roofs between, looking at the
    // air over the pin (where the drone is coming down)
    const p = this.player.pos,
      city = this.world.city,
      dx = p.x - a.x,
      dz = p.z - a.z,
      d = Math.hypot(dx, dz) || 1,
      ux = dx / d,
      uz = dz / d,
      q = r.drone || { x: a.x, y: a.y + 8, z: a.z };
    let cx = a.x + ux * 17 - uz * 6,
      cz = a.z + uz * 17 + ux * 6,
      cy = Math.max(a.y + 7, city.maxHeightNear(cx, cz, 6) + 5, city.maxHeightNear((cx + a.x) / 2, (cz + a.z) / 2, 4) + 4);
    // ...unless there is a better place at the door's own height: the nearest way round from there that has the door and
    // the drone in plain sight (over a roof all there was in the picture could be the roof)
    const clear = (x, y, z, t) => {
      const ex = t.x - x,
        ey = t.y - y,
        ez = t.z - z,
        l = Math.hypot(ex, ey, ez);
      return !city.raycast(x, y, z, ex / l, ey / l, ez / l, l - 2, {}, false);
    };
    for (let i = 0, from = Math.atan2(uz, ux) + 0.34; i < 16; i++) {
      const w = from + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.39,
        x = a.x + Math.cos(w) * 18,
        z = a.z + Math.sin(w) * 18,
        y = a.y + 7;
      if (city.maxHeightNear(x, z, 3) > y - 2 || !clear(x, y, z, q) || !clear(x, y, z, { x: a.x, y: a.y + 3, z: a.z })) continue;
      [cx, cy, cz] = [x, y, z];
      break;
    }
    if (!clear(cx, cy, cz, q)) return; // (nowhere to see it from: no picture is better than one of a wall)
    // Only as many pixels as the inset has, no further than the blocks behind the door, and into a target of the kind
    // the final pass draws the city in, so every shader it needs is one that is already in use: a second look at the
    // whole city at full size, straight to the screen, was a dropped frame in the middle of a swing (and the first
    // of them a long one).
    const w = 240,
      h = 200,
      R = this.renderer;
    cam.aspect = w / h;
    cam.far = 700;
    cam.fov = 44;
    cam.position.set(cx, cy, cz);
    cam.lookAt(q.x, q.y - 2, q.z);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    try {
      if (!this._doorRT) {
        this._doorRT = new THREE.WebGLRenderTarget(w, h, { samples: 4, depthTexture: new THREE.DepthTexture(w, h) });
        this._doorRT.texture.colorSpace = THREE.SRGBColorSpace;
      }
      R.setRenderTarget(this._doorRT);
      R.clear();
      R.render(this.scene, cam);
      const c = document.createElement('canvas'),
        px = (this._doorPx ||= new Uint8Array(w * h * 4));
      c.width = w;
      c.height = h;
      R.readRenderTargetPixels(this._doorRT, 0, 0, w, h, px);
      const g = c.getContext('2d'),
        im = g.createImageData(w, h);
      for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); // the GPU's rows run up
      for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; // (what a pin or a glow leaves in the alpha is not a hole in the picture)
      g.putImageData(im, 0, 0);
      const pics = (this._doorPics ||= new Map());
      pics.set(r.key, c);
      if (pics.size > 6) pics.delete(pics.keys().next().value);
    } catch (e) {
      /* no inset: the frame could not be drawn */
    }
    R.setRenderTarget(null);
  }
  /** Ask for a highlight frame for the end-of-shift report; it is taken a beat later, once the moment has
   *  its lettering on it.  The best few (by weight) are kept, a couple of seconds apart at least. */
  snap(caption, weight = 1) {
    if (!this.run || this.run.roam || this.run.over) return;
    const now = performance.now();
    if (this._snapReq || now - (this._lastSnap || 0) < 1800) {
      if (this._snapReq && weight > this._snapReq.weight) Object.assign(this._snapReq, { caption, weight });
      return;
    }
    this._snapReq = { caption, weight, at: now + 130 };
  }
  _takeSnap() {
    const r = this._snapReq;
    this._snapReq = null;
    this._lastSnap = performance.now();
    const src = this.renderer.domElement,
      w = 540, // (sharp enough for the picture a player shares: src/ui/sharecard.js)
      h = Math.round((540 * src.height) / Math.max(1, src.width));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    try {
      c.getContext('2d').drawImage(src, 0, 0, w, h);
    } catch (e) {
      return;
    }
    const list = (this.snaps ||= []);
    // (and how far down the picture the courier is, so a page that crops it keeps them in the middle)
    const at = 0.5 - this.world.env.uniforms.uHero.value.y / 2;
    // (a picture with a skyline in it beats one looking straight down at the road)
    const down = -this.camera.getWorldDirection((this._sv ||= new THREE.Vector3())).y,
      weight = r.weight * (down > 0.45 ? 0.25 : down > 0.3 ? 0.6 : 1);
    list.push({ img: c, at, caption: r.caption, weight, t: this.run ? this.run.stat.time : 0 });
    // keep the six best, in the order they happened
    if (list.length > 6) {
      const worst = list.reduce((a, b) => (b.weight < a.weight ? b : a));
      list.splice(list.indexOf(worst), 1);
    }
  }
  /**
   * A big moment (a perfect release, a signature trick, a chain banked, a hard landing, a showdown won): a beat of
   * slow motion, gold lines streaming past (not for a landing) and a firm tick in the thumb.  It used to be two
   * inverted two-ink frames, which read as a glitch; this is eased in and out, so it never looks like a dropped frame.
   */
  impact(strength = 1, lines = true) {
    const k = clamp(strength, 0, 1);
    this.beat(1 - 0.6 * k, 0.05 + 0.1 * k, 0.32);
    if (lines) {
      this.speedLines.burst = Math.max(this.speedLines.burst, 0.45 + 0.4 * k);
      this.speedLines.glint = 0.5;
    }
    this.haptic(14);
  }
  /** Draws the frame. */
  render(dt) {
    const c = this.covered;
    if (c.hub || c.over || c.map) return; // the last frame stays on the canvas under the paper; save the battery
    // the hour's palette, leaned toward the district the camera is in (free ground only: src/world/sky.js lean)
    const at = this.camera.position;
    this.world.env.lean(this.world.media.liveWeights(at.x, at.z, (this._mw ||= [])), dt);
    // the door a drone just beat you to: drawn first, copied out, then the frame proper draws over it
    if (this._doorReqs && this._doorReqs.length) this._takeDoorShot(this._doorReqs.shift());
    // (running a wall the sun only grazes, the courier's shadow would be smeared across half the front: they throw none)
    const pl = this.player,
      wn = pl.wallN,
      sd = this.world.env.uniforms.uSunDir.value;
    this.sunShadow.hero = pl.mode !== 'wall' || wn.x * sd.x + wn.z * sd.z > 0.62;
    this.sunShadow.render(this.renderer, this.scene, this.camera);
    this.pass.render(this.scene, this.camera, dt);
    // a highlight frame is copied straight after it is drawn (the canvas is not kept between frames)
    if (this._snapReq && performance.now() >= this._snapReq.at) this._takeSnap();
    if (this._coverReq && performance.now() >= this._coverReq.at) this._takeCover();
  }
  /** Tells the world shaders where the hero is on screen, so trees in front of the hero can open up. */
  _heroOnScreen() {
    const u = this.world.env.uniforms.uHero.value,
      p = this.player.pos,
      v = (this._hv ||= new THREE.Vector3());
    v.set(p.x, p.y + 0.4, p.z).applyMatrix4(this.camera.matrixWorldInverse);
    const depth = -v.z;
    v.set(p.x, p.y + 0.4, p.z).project(this.camera);
    u.set(v.x, v.y, depth, this.state === 'hub' ? 0 : 0.2);
  }

  applySettings() {
    const q = this.save.data.settings.quality,
      dpr = window.devicePixelRatio || 1;
    this.baseRatio = q === 'low' ? Math.min(dpr, 1.25) : q === 'high' ? Math.min(dpr, 3) : Math.min(dpr, 2);
    Object.assign(this.fps, { scale: 1, trial: null, capped: 0, shed: 0 });
    this.renderer.setPixelRatio(this.baseRatio);
    this.world.render.radius = q === 'low' ? 900 : q === 'high' ? 1700 : 1300;
    this.sunShadow.setSize(q === 'low' ? 1024 : 2048);
    this.traffic.max = q === 'low' ? 26 : 46;
    this.audio.applyVolumes();
    // accessibility and comfort
    const st = this.save.data.settings;
    const reduced = st.motion === 'reduced' || (st.motion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.reducedMotion = reduced;
    if (this.life) this.life.ticker.still = this.life.leaves.still = reduced;
    if (this.cam) this.cam.motionScale = reduced ? 0.25 : 1; // camera kick, FOV punch and shake
    this.pass.scale = reduced ? 0 : 1; // no punch at all
    this.speedLines.scale = reduced ? 0.35 : 1;
    if (this.entities) this.entities.still = reduced; // waypoint pins hold still: no bob, no ripple, no spring
    document.body.classList.toggle('reduced', reduced);
    document.body.classList.toggle('lefty', !!st.lefty);
    if (this.input) this.input.stickRadius = 70 / (st.sensitivity || 1);
    this.fpsCap = st.fpsCap || 0;
    // the hero's poses flow at the full frame rate; posing on twos (twelve a second) is a look you can choose
    if (this.avatar) {
      this.avatar.onTwos = st.anim === 'twos';
      this.avatar.ghostsOn = !reduced;
    }
    if (this.letters) {
      this.letters.all = st.hud === 'full';
      this.letters.still = reduced;
    }
    applyInk(this);
  }

  /** Rebuilds the hero's stats from the save (the kit, the sets, the crew member's knack) and the run's mods. */
  applyLoadout() {
    const { stats } = this.save.build(this.run ? this.run.held : {}, this.run ? this.run.kit : null);
    this.player.stats = stats;
    if (!this.run) this.player.dash = stats.dashCharges;
  }

  nearestNamed(x, z, r) {
    let best = null,
      bd = r;
    for (const n of this.world.named) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ placement
  /** A sensible rooftop near a lat/lon to stand the hero on. */
  spawnPoint(lat, lon) {
    const c = this.world.project(lat, lon);
    return this.spawnAt(c.x, c.z);
  }
  /** The same, from a point in world metres. */
  spawnAt(cx, cz) {
    const c = { x: cx, z: cz },
      city = this.world.city;
    // prefer a tall-ish flat roof (a good view and a good first dive), then settle for any roof
    for (const [lo, hi] of [
      [42, 125],
      [18, 80],
    ]) {
      for (let r = 0; r <= 170; r += 14)
        for (let a = 0; a < 8; a++) {
          const x = c.x + Math.cos(a * 0.785 + r) * r,
            z = c.z + Math.sin(a * 0.785 + r) * r;
          const h = city.heightAt(x, z);
          if (!(h > lo && h < hi && city.heightAt(x + 4, z + 4) === h && city.heightAt(x - 4, z - 4) === h && city.heightAt(x + 4, z - 4) === h)) continue;
          // not boxed in by taller neighbours: the chase camera and the first swing both need open sky around
          let walls = 0;
          for (let k = 0; k < 8; k++) if (city.heightAt(x + Math.cos(k * 0.785) * 9, z + Math.sin(k * 0.785) * 9) > h + 3) walls++;
          if (walls <= 2) return { x, y: h + 0.56, z };
        }
    }
    return { x: c.x, y: city.heightAt(c.x, c.z) + 0.56, z: c.z };
  }

  _place(ch, heading = 0) {
    const s = this.spawnPoint(ch.start[0], ch.start[1]),
      p = this.player;
    // face the most open direction so a run never starts staring at a wall
    const hit = {};
    let bestD = -1;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const d = this.world.city.raycast(s.x, s.y + 1.2, s.z, -Math.sin(a), 0.05, -Math.cos(a), 260, hit, false) ? hit.t : 260;
      // and leave the chase camera room behind (it sits about 8 m back and 3 m up)
      const back = this.world.city.raycast(s.x, s.y + 2.5, s.z, Math.sin(a), 0.3, Math.cos(a), 10, hit, false) ? hit.t : 10;
      const score = d + Math.cos(a) * 12 + Math.min(back, 9) * 14;
      if (score > bestD) {
        bestD = score;
        heading = a;
      }
    }
    if (ch.edge) {
      // a first run starts a few strides from the drop, so the first hold is a swing and not a long jog
      const roof = s.y - 0.56,
        dx = -Math.sin(heading),
        dz = -Math.cos(heading);
      let d = 0;
      while (d < 90 && Math.abs(this.world.city.heightAt(s.x + dx * d, s.z + dz * d) - roof) < 0.4) d += 0.5;
      d = Math.max(0, d - ch.edge);
      s.x += dx * d;
      s.z += dz * d;
    } else {
      // stood too close to the edge behind, the camera would hang off the roof with a parapet between: a few steps in
      const roof = s.y - 0.56,
        fx = -Math.sin(heading),
        fz = -Math.cos(heading),
        flat = (k) => {
          let d = 0;
          while (d < 16 && Math.abs(this.world.city.heightAt(s.x + fx * d * k, s.z + fz * d * k) - roof) < 0.4) d += 0.5;
          return d;
        },
        step = Math.max(0, Math.min(9 - flat(-1), flat(1) - 4));
      s.x += fx * step;
      s.z += fz * step;
    }
    p.reset(s.x, s.y, s.z, heading);
    p.mode = 'ground';
    p.onRoof = true;
    this.world.env.set((this.state === 'hub' && this.save.data.views[ch.id]) || ch.time);
    this.world.render.warm(s.x, s.z, this.state === 'hub' ? 520 : undefined); // the hub only needs the view; the rest streams in
    this.cam.dcur = undefined;
    this.cam.snap();
    this.avatar.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
    return heading;
  }

  // ------------------------------------------------------------------ hub
  toHub() {
    this._uncrane();
    this.letters.clear();
    if (this.open.active) this.open.leave();
    this.recruits?.leave();
    this.map.close();
    if (this.run) {
      this.run.dispose();
      this.run = null;
    }
    this._clearLandmarkBeacons();
    this.state = 'hub';
    this.input.enabled = false;
    this.input.reset();
    this.hud.show(false);
    this.hud.hush();
    this.hud.tutorial(null);
    this.player.frozen = true;
    this.applyLoadout();
    this.audio.setScene('menu');
    this.syncHeld(); // the city as the save has it now: what the last shift won back, less what slipped
    this._previewed = -1;
    this.menus.showHub();
  }
  /** Covers the screen while `fn` swaps the scene underneath, then opens it again. */
  transition(fn) {
    if (this._wiping) return; // a second tap during the wipe must not start a second run
    this._wiping = true;
    let w = this._wipe;
    if (!w) {
      w = this._wipe = Object.assign(document.body.appendChild(document.createElement('div')), { id: 'wipe' });
      w.appendChild(document.createElement('i'));
    }
    w.classList.add('in');
    setTimeout(() => {
      try {
        fn();
      } catch (e) {
        console.error(e);
        this.toHub();
      } finally {
        // never leave the iris closed
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            w.classList.remove('in');
            this._wiping = false;
          }),
        );
      }
    }, 300);
  }
  onHubTab(tab) {
    if (tab !== 'shift') {
      if (this._previewed < 0) this.previewChapter(0);
      this.previewSuit();
    }
  }
  previewChapter(i) {
    if (this._previewed !== i) {
      this._previewed = i;
      this._heading = this._place(CHAPTERS[i], 0.6);
      this.player.frozen = true;
    }
    // park the camera where it has room behind the hero and open skyline beyond, then sway gently
    const p = this.player.pos,
      city = this.world.city,
      hit = {};
    let best = -1,
      base = this._heading;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2,
        dx = Math.sin(a),
        dz = Math.cos(a);
      const camFree = city.raycast(p.x, p.y + 1.2, p.z, dx, 0.12, dz, 14, hit, false) ? hit.t : 14;
      const viewFree = city.raycast(p.x, p.y + 1.2, p.z, -dx, 0.03, -dz, 400, hit, false) ? hit.t : 400;
      const score = Math.min(camFree, 11) * 30 + viewFree;
      if (score > best) {
        best = score;
        base = a;
      }
    }
    this.player.heading = base;
    this.avatar.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), base);
    this.cam.orbit = { base, sweep: 0.32, speed: 0.25, radius: 9, height: 1.5, lookUp: -2.4 };
    this.cam.postcard = null;
    this.avatar.perch = true; // the hub shows the hero crouched on the ledge, looking out over the district
    this._postcard(CHAPTERS[i]);
  }

  /** The shade behind the hub's heading is the top of the sky over it, darkened: never a grey band across the picture. */
  _skyShade() {
    const c = (this._ss ||= new THREE.Color()).copy(this.world.env.uniforms.uZen.value).multiplyScalar(0.2).getStyle();
    if (c !== this._ssNow) document.documentElement.style.setProperty('--sky', (this._ssNow = c).replace(')', ' / .62)').replace(/,/g, ' '));
  }

  /** Perches the hero on the edge of a roof looking out at the district's landmark, and frames it like a postcard. */
  _postcard(ch) {
    const v = HUB_VIEWS[ch.id];
    if (!v) return;
    const city = this.world.city,
      T = this.world.project(v.look[0], v.look[1]),
      p = this.player,
      hit = {};
    const th = Math.max(40, city.heightAt(T.x, T.z));
    // how far it is to this roof's edge going that way, if the city drops away below it
    const brink = (x, z, dx, dz, h) => {
      let d = 0;
      while (d < 40 && city.heightAt(x + dx * d, z + dz * d) >= h - 0.4) d += 0.5;
      return d < 40 && [6, 16, 30].every((q) => city.heightAt(x + dx * (d + q), z + dz * (d + q)) < h - 10) ? d : -1;
    };
    // a flat roof near the perch with a clear line of sight to the landmark, and its edge close by on that side
    const c0 = this.world.project(v.perch[0], v.perch[1]);
    let spot = null;
    for (let r = 0; r <= 320 && !spot; r += 20)
      for (let a = 0; a < (r ? 14 : 1) && !spot; a++) {
        const x = c0.x + Math.cos(a * 0.449) * r,
          z = c0.z + Math.sin(a * 0.449) * r,
          h = city.heightAt(x, z);
        if (h < (v.low || 35) || h > 170 || city.heightAt(x + 3, z + 3) !== h || city.heightAt(x - 3, z - 3) !== h) continue;
        const dx = T.x - x,
          dz = T.z - z,
          L = Math.hypot(dx, dz),
          ty = Math.max(h + 10, th * 0.55),
          dy = ty - (h + 1.4),
          D = Math.hypot(L, dy);
        if (brink(x, z, dx / L, dz / L, h) < 0) continue;
        if (!city.raycast(x, h + 1.4, z, dx / D, dy / D, dz / D, D - 40, hit, false)) spot = { x, y: h + 0.56, z };
      }
    const s = spot || this.spawnPoint(v.perch[0], v.perch[1]);
    let dx = T.x - s.x,
      dz = T.z - s.z;
    const L = Math.hypot(dx, dz) || 1;
    dx /= L;
    dz /= L;
    const roof = s.y - 0.56;
    let ex = s.x,
      ez = s.z;
    for (let d = 0; d < 90; d += 0.5) {
      const x = s.x + dx * d,
        z = s.z + dz * d;
      if (city.heightAt(x, z) < roof - 0.4) break;
      ex = x;
      ez = z;
    }
    ex -= dx * 0.8;
    ez -= dz * 0.8;
    const heading = Math.atan2(-dx, -dz);
    p.reset(ex, s.y, ez, heading);
    p.mode = 'ground';
    p.onRoof = true;
    p.heading = heading;
    this.avatar.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
    this.world.render.warm(ex, ez, 520);
    const sx = -dz,
      sz = dx; // to the hero's right
    const camY = roof + 1.6; // over the parapet
    this.cam.orbit = null;
    this.cam.postcard = {
      from: new THREE.Vector3(ex - dx * 6.8 + sx * 0.76, camY, ez - dz * 6.8 + sz * 0.76),
      // (`pan`: metres to the left of the landmark, to stand it clear of the name at the top of the page)
      to: new THREE.Vector3(T.x - sx * (v.pan || 0), camY + (th * 0.5 - camY) * 0.3 + v.lift - L * 0.055, T.z - sz * (v.pan || 0)),
      side: new THREE.Vector3(sx, 0, sz),
    };
  }
  previewSuit() {
    this.avatar.perch = false;
    this.cam.postcard = null;
    // turn round the courier where there is a clear view of all of them, head to shoes: at the edge of a roof that is
    // from the roof's side, not all the way round (from out past the parapet they are a hood above a wall; and a parapet
    // is only drawn, the collision city has the bare roof, so it is the roof that is asked about)
    const p = this.player.pos,
      city = this.world.city,
      roof = city.heightAt(p.x, p.z),
      N = 32,
      R = 4.6,
      hit = {},
      clear = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU,
        dx = Math.sin(a),
        dz = Math.cos(a);
      clear.push(
        [1.5, 3, 4.6, 5.2].every((d) => Math.abs(city.heightAt(p.x + dx * d, p.z + dz * d) - roof) < 0.4) &&
          !city.raycast(p.x, p.y + 0.6, p.z, dx, 0, dz, R + 0.8, hit, true),
      );
    }
    let run = 0,
      best = 0,
      end = 0;
    for (let i = 0; i < N * 2; i++) {
      run = clear[i % N] ? run + 1 : 0;
      if (run > best && run <= N) {
        best = run;
        end = i;
      }
    }
    const shot = { speed: 0.5, radius: R, height: 0.6, lookUp: -1.3 };
    if (best === N || best < 2) {
      this.cam.orbit = { ...shot, t: this.player.heading + 2.6 };
      return;
    }
    // ...swaying across the middle of that side, with the courier turned round to face it
    const base = ((end - (best - 1) / 2) / N) * TAU;
    this.cam.orbit = { ...shot, base, sweep: Math.max(0.05, Math.min(1.1, ((best - 1) / N) * Math.PI - 0.1)) };
    this.player.heading = base + Math.PI;
    this.avatar.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.player.heading);
  }

  // ------------------------------------------------------------------ runs
  _begin(ch, opts) {
    this.menus.hideHub();
    this.menus.closeOverlay();
    if (this.run) this.run.dispose();
    this.snaps = [];
    this._snapReq = null;
    this.letters.clear();
    this.cam.orbit = null;
    this.cam.postcard = null;
    this.avatar.perch = false;
    this._place(ch, Math.PI * 0.1);
    if (opts.showdown) faceOff(this); // turned to where the flagship will come down in front of them
    this.cam.intro = { t: 0, dur: 1.3 };
    this.player.frozen = false;
    if (!opts.daily && !opts.roam) keepRule(this.save, ch.id);
    this.run = new Run(this, ch, opts);
    this.lastStart = { ch, opts };
    this.state = 'play';
    this.input.enabled = true;
    this.input.reset();
    this.hud.show(true);
    this.hud.hush();
    this.hud.cache = {};
    this.entities.level = ch.level;
    this.run.start();
    if (opts.roam) this.audio.setScene('roam');
    else this.audio.setScene('shift', { district: ch.id });
    // training picks up where it was left (a run that ends mid-tutorial does not start it over)
    this.tut.step = this.save.data.settings.tutorialDone ? 99 : Math.min(TUTORIAL.length - 1, this.save.data.settings.tutorialStep || 0);
    this._tutReset();
    this.tut.on = this.tut.street = false;
    this.tut.shown = 0;
    this.tut.had = false;
    this.hud.tutorial(null);
    this._tutorial(0);
  }
  _tutReset() {
    const t = this.tut;
    t.attach = t.steer = t.perfect = t.release = t.dash = t.dive = t.wall = t.zip = t.time = 0;
  }

  startShift(index, opts = {}) {
    let ch = index === null ? null : CHAPTERS[index];
    if (opts.daily) {
      // the daily is the same district for everyone (it is played regardless of what you have unlocked)
      ch = CHAPTERS[dailySeed(opts.daily) % CHAPTERS.length];
      opts = { ...opts, seed: dailySeed(opts.daily) };
    }
    // the first shift of all starts where a first swing is easiest: a few strides from the edge, over a wide avenue
    const d = this.save.data;
    if (index === 0 && !opts.showdown && d.fell === false && !d.settings.tutorialDone) ch = { ...ch, start: ROAM_START, edge: 9 };
    this._begin(ch, opts);
  }
  /** The open city: pick up where you left off. */
  startRoam(index) {
    const first = !this.save.data.world.pos,
      ch = CHAPTERS[index] || CHAPTERS[0];
    this._begin(first && index === undefined ? { ...ch, start: ROAM_START } : ch, { roam: true });
    const pos = this.save.data.world.pos,
      p = this.player;
    if (pos && index === undefined) {
      p.reset(pos[0], pos[1] + 0.3, pos[2], pos[3] || 0);
      p.mode = 'air';
      this.world.render.warm(pos[0], pos[2]);
      this.cam.dcur = undefined;
      this.cam.snap();
    }
    this.open.enter();
    this.recruits.enter(); // a freed district's courier, waiting on a roof to meet the crew
    // first time, the training card does the talking; the welcome note comes when training is done
    if (this.save.data.settings.tutorialDone)
      this.hud.toast(
        first ? 'New York is yours' : 'Back on the street',
        first ? 'Tap the minimap for the city map. Diamond markers are jobs; the other shapes are things to find.' : 'Tap the minimap for the city map',
      );
  }

  /** A new build has installed in the background: offer it in the hub (never forced mid-shift). */
  updateReady(apply) {
    this.applyUpdate = apply;
    if (this.state === 'hub') this.menus.showHub();
  }

  openMap() {
    if (this.state !== 'play' || !this.run || !this.run.roam) return;
    this.state = 'map';
    this.input.enabled = false;
    this.input.reset();
    this.player.holdGrace = true;
    this.audio.play('tab', 0.5);
    this.map.open();
  }
  closeMap() {
    this.map.close();
    if (this.state === 'map') {
      this.state = 'play';
      this.input.enabled = true;
    }
  }

  /**
   * Everything one moment unlocked, in as few toasts as it takes: a level-up and the mods and tips that came
   * with it share one card, rather than four queuing up behind each other.
   */
  announceAll(list) {
    if (!list || !list.length) return;
    const of = (t) => list.filter((u) => u.type === t),
      lv = of('level'),
      mods = of('mod'),
      tips = of('tips').reduce((a, u) => a + u.n, 0);
    const bits = [];
    if (mods.length === 1) bits.push('New mod: ' + mods[0].mod.name);
    else if (mods.length) bits.push(mods.length + ' new mods in the pool');
    if (tips) bits.push('+' + tips + ' tips');
    if (lv.length) {
      this.hud.toast('Courier level ' + lv[lv.length - 1].level, bits.join(' · '));
      this.audio.play('levelup', 0.6);
    } else if (mods.length === 1 && !tips) this.announce(mods[0]);
    else if (bits.length) this.hud.toast(bits[0], bits.slice(1).join(' · '));
    for (const u of list) if (!['level', 'mod', 'tips'].includes(u.type)) this.announce(u);
  }
  /** One line of feedback for something newly unlocked. */
  announce(u) {
    if (u.type === 'page') this.hud.toast('Album page complete', 'Every postcard from ' + CHAPTERS.find((c) => c.id === u.district).name);
    else if (u.type === 'gear') this.hud.toast('New in the kit: ' + u.gear.name, u.gear.desc);
    else if (u.type === 'suit') this.hud.toast(CREW[u.suit].name + ' joined the crew', 'Play as them from the Crew tab');
    else if (u.type === 'level') {
      this.hud.toast('Courier level ' + u.level, '');
      this.audio.play('levelup', 0.6);
    } else if (u.type === 'mod') this.hud.toast('New mod in the pool: ' + u.mod.name, u.mod.desc);
    else if (u.type === 'tips') this.hud.toast('Level ' + u.level + ' bonus', '+' + u.n + ' tips');
  }

  pause() {
    if (this.state !== 'play') return;
    this.state = 'paused';
    this.input.enabled = false;
    this.input.reset();
    this.player.holdGrace = true;
    this.audio.play('tab', 0.5);
    this.menus.pause(this.run, {
      onResume: () => {
        this.state = 'play';
        this.input.enabled = true;
      },
      onQuit: () => {
        if (this.run.roam) {
          this.save.commit();
          this.toHub();
        } else this.run.end(false, 'Shift ended early');
      },
      onRestart: () => {
        this.run.abandon();
        const { ch, opts } = this.lastStart; // (the weather is whatever it is by now)
        this._begin(ch, opts.daily || opts.showdown || opts.roam ? opts : { ...opts, rain: rainOver(this.save) === ch.id });
      },
      onMap: () => {
        this.state = 'play';
        this.openMap();
      },
    });
  }

  openDraft(choices) {
    this.state = 'draft';
    this.input.enabled = false;
    this.input.reset();
    this.player.holdGrace = true;
    this.menus.draft(choices, this.run, (mod) => {
      this.run.pickMod(mod);
      this.hud.toast(mod.name, mod.desc);
      this.state = 'play';
      this.input.enabled = true;
    });
  }

  onRunEnd(run) {
    this.playtest.run(run);
    this.state = 'summary';
    this.input.enabled = false;
    this.input.reset();
    this.hud.tutorial(null);
    this.audio.setScene(null);
    this.audio.play(run.result.victory ? 'success' : 'fail');
    if (run.result.victory) this.audio.play('bigboom', 0.6);
    const r = run.result;
    if (r.freed) return this._freed(r);
    if (r.dispatch && r.victory) return this._knockOff(r);
    setTimeout(
      () => {
        this.hud.show(false);
        this.menus.summary(r, () => this.toHub());
      },
      r.victory ? 1800 : 1200,
    );
  }

  /**
   * A district won back is what the whole campaign is for, so nothing covers it: the camera goes up over the roofs and
   * the colour is watched all the way across.  A tap goes on to the report.
   */
  _freed(r) {
    this._crane(r, 2.4, 6, [
      h('div', { class: 'k' }, r.chapter.boss.name + ' is beaten'),
      h('div', { class: 'h' }, r.chapter.name),
      h('div', { class: 's' }, 'is ours again'),
    ]);
  }
  /**
   * The end of a shift, seen from over the blocks it was flown in: what it paid is counted up there, before the report.
   * Longer with the last call won.
   */
  _knockOff(r) {
    const won = r.dispatch.last === 'won',
      n = h('div', { class: 'h' }, '0'),
      over = won ? 1.5 : 0.9; // seconds it counts for
    const S = this._crane(
      r,
      won ? 2.2 : 1.7,
      won ? 4.6 : 2.8,
      [
        h('div', { class: 'k' }, won ? 'Last call won' : r.dispatch.last ? 'Last call lost' : 'Shift over'),
        n,
        h('div', { class: 's' }, 'tips · ' + r.dispatch.delivered + ' delivered'),
      ],
      r.ink,
    );
    S.tick = (t) => {
      const k = clamp((t - 0.5) / over, 0, 1),
        s = fmtNum(Math.round(r.pay * (1 - (1 - k) ** 3)));
      if (n.textContent === s) return;
      n.textContent = s;
      if (k < 1 && t - (S.at || 0) > 0.07) (S.at = t), this.audio.play('coin', 0.35, 1 + k * 0.5);
    };
  }
  /**
   * A crane shot before the report, up over whatever is in the way, with `lines` on it.  A tap, or `last` seconds, ends it.
   * `ink`: the blocks the shift brought back in colour ([x, z, radius] each), to look over them and not past them.
   */
  _crane(r, rise, last, lines, ink = null) {
    this.hud.show(false);
    this.cam.rival = null;
    const p = this.player.pos;
    let yaw = this.cam.yaw,
      up = 46,
      over = null;
    if (ink && ink.length) {
      // (those near by, if there are any: the middle of all of them can be a place nobody has been)
      const near = ink.filter((q) => Math.hypot(q[0] - p.x, q[1] - p.z) < 380),
        of = near.length ? near : ink,
        x = of.reduce((a, q) => a + q[0], 0) / of.length - p.x,
        z = of.reduce((a, q) => a + q[1], 0) / of.length - p.z,
        far = Math.min(700, Math.hypot(x, z));
      if (far > 40) yaw = Math.atan2(-x, -z);
      over = { reach: Math.max(90, far), down: 20, back: 70 - Math.max(0, far - 190) }; // (a long way off, it goes on over there to look)
      up = 150;
      if (over.back < 0) (rise += 0.7), (last += 0.9);
    }
    for (let k = -40; k < Math.max(260, over ? over.reach * 0.8 : 0); k += 12)
      for (const s of [-26, 0, 26]) {
        const h0 = this.world.city.heightAt(p.x - Math.sin(yaw) * k + Math.cos(yaw) * s, p.z - Math.cos(yaw) * k - Math.sin(yaw) * s);
        // (looking down on them, it has to be over the top of whatever stands between)
        up = Math.max(up, over ? (k < over.reach * 0.8 ? h0 + 50 - p.y : 0) : h0 + 22 - p.y - Math.max(0, k) * 0.25);
      }
    // (it turns a little as it looks, and is square on to it half way through the looking)
    this.cam.orbit = { t: yaw - (0.05 * (rise + last)) / 2, speed: 0.05, radius: 7, height: 3, rise, back: 30, up: Math.min(up, over ? 300 : 170), ...over };
    const el = h('div', { id: 'freed', role: 'status' }, ...lines);
    this.menus.root.append(el);
    this.letters.clear();
    // (on the game's own clock, so a slow phone sees all of it too)
    const S = (this.finale = {
      t: 0,
      last,
      el,
      on: () => {
        if (S.t < 0.9 || this.finale !== S) return; // (not the last swipe of the race)
        this._uncrane();
        if (this.state === 'summary') this.menus.summary(r, () => this.toHub());
      },
    });
    el.addEventListener('pointerdown', S.on);
    return S;
  }

  /** The shot is over, or whatever it was of is being left: its lines go. */
  _uncrane() {
    const S = this.finale;
    this.finale = null;
    if (!S) return;
    S.el.classList.add('out');
    setTimeout(() => S.el.remove(), 400);
  }

  // ------------------------------------------------------------------ landmarks
  _landmarks(dt) {
    this.lmT -= dt;
    if (this.lmT > 0) return;
    this.lmT = 0.25;
    const p = this.player.pos,
      found = this.save.data.landmarks,
      roam = this.run && this.run.roam;
    const settle = this.run && (this.run.stat.time < 6 || this.run.bare); // let the shift intro breathe before any postcard pops
    // district label
    let name = '',
      bd = 1e9;
    for (const ch of CHAPTERS) {
      const c = ch._c || (ch._c = this.world.project(ch.lat, ch.lon));
      const d = Math.hypot(c.x - p.x, c.z - p.z) / ch.radius;
      if (d < 1.35 && d < bd) {
        bd = d;
        name = ch.name;
      }
    }
    if (!this.open.active) this.districtName = name || (this.world.isLand(p.x, p.z) ? 'Manhattan' : 'On the water');
    for (const l of LANDMARKS) {
      if (found[l.id]) continue;
      const d = Math.hypot(l.x - p.x, l.z - p.z);
      // landmark markers come and go with distance (and are dropped if something else cleared them)
      const lb = this.lmBeacons.get(l.id);
      if (lb && (lb.removed || d > 900)) {
        if (!lb.removed) this.entities.removeBeacon(lb);
        this.lmBeacons.delete(l.id);
      }
      // (the landmark is the thing to look for, so its pin rides only a little way over its top)
      if (roam && d < 650 && !this.lmBeacons.has(l.id)) this.lmBeacons.set(l.id, this.entities.spawnBeacon(l.x, l.top, l.z, 0xf5b83d, 5, 60, 3));
      const py = p.y - 0.55;
      const near = d < 34 || (d < 62 && Math.abs(py - l.top) < 70) || (d < 90 && l.top > 150 && py > l.top * 0.5);
      if (!near || settle) continue;
      const unlocked = this.save.tagLandmark(l.id) || [];
      this.save.addCoins(40);
      const xpUnl = this.save.addXp(60);
      this.save.commit();
      if (this.run) {
        this.run.addFlow(12);
      }
      this.hud.postcard(l, 'Postcard ' + this.save.landmarkCount() + ' of ' + LANDMARKS.length + ' · +40 tips');
      this.audio.play('landmark', 0.8);
      const b = this.lmBeacons.get(l.id);
      if (b) {
        this.entities.removeBeacon(b);
        this.lmBeacons.delete(l.id);
      }
      this.announceAll([...unlocked, ...xpUnl]);
    }
  }
  _clearLandmarkBeacons() {
    for (const b of this.lmBeacons.values()) this.entities.removeBeacon(b);
    this.lmBeacons.clear();
  }

  /** Free roam keeps the sky busy with coin lines to chase.  Fights belong to jobs and shifts: no patrols drift in uninvited. */
  _roam(dt) {
    this.roamT -= dt;
    if (this.roamT > 0) return;
    this.roamT = 2.5;
    const p = this.player,
      e = this.entities,
      city = this.world.city;
    if (e.pickups.length < 26) {
      const a = p.heading + (Math.random() - 0.5) * 1.6,
        d = 70 + Math.random() * 90;
      const x = p.pos.x - Math.sin(a) * d,
        z = p.pos.z - Math.cos(a) * d;
      const s = this.world.streets.nearest(x, z, 80);
      if (s && this.world.isLand(s.x, s.z)) {
        const L = Math.hypot(s.dx, s.dz) || 1,
          y = 16 + Math.random() * 30;
        for (let i = -2; i <= 2; i++) {
          const cx = s.x + (s.dx / L) * i * 7,
            cz = s.z + (s.dz / L) * i * 7;
          if (city.heightAt(cx, cz) === 0) e.spawnPickup('coin', cx, y + Math.sin(i) * 2, cz, 1);
        }
      }
    }
    e.pickups = e.pickups.filter((k) => {
      if (!k.taken && k.type === 'coin' && k.pos.distanceTo(p.pos) > 420) {
        e.removePickup(k);
        return false;
      }
      return true;
    });
    if (this.run.state === 'roam') for (const en of e.enemies) if (!en.dead && en.pos.distanceTo(p.pos) > 500) e.removeEnemy(en);
  }

  /**
   * Is there a lesson to show now?  The first three (hold, steer, let go) come at once, wherever you are; in the open
   * city the rest follow one after another; on a shift they come one a shift, once a delivery is in, on a small card
   * that goes away by itself: a courier under a clock has enough to read.
   */
  _lesson() {
    const t = this.tut,
      r = this.run;
    if (!r || t.step >= TUTORIAL.length) return false;
    if (t.step < BASICS) return r.state !== 'fall';
    if (r.roam) return true;
    if (r.dispatch?.coaching) return false; // (a first shift has lines of its own: src/game/dispatch.js _coach)
    return (
      !!r.dispatch &&
      r.state === 'shift' &&
      !r.dispatch.lead &&
      !r.dispatch.overtime &&
      r.dispatch.tally.delivered > 0 &&
      !t.had &&
      t.shown < 22 &&
      (t.on || (r.dispatch.sinceDrop > 5 && !this.hud.saying))
    );
  }
  /** The lesson is known already: on with it. */
  skipLesson() {
    const t = this.tut;
    t.step = Math.max(t.step, BASICS);
    this.save.data.settings.tutorialStep = t.step;
    this.save.commit();
    this._tutReset();
    t.on = false;
    this.hud.tutorial(null);
  }
  _tutorial(dt) {
    const t = this.tut;
    if (t.step >= TUTORIAL.length) return;
    const on = this._lesson(),
      slim = t.step >= BASICS && !!this.run && !this.run.roam,
      p = this.player,
      skip = this.run && this.run.state === 'lesson' ? () => this.skipLesson() : null;
    // (while the first moves are being learned, a courier who has ended up in the street is told the way back up)
    const street = on && t.step < BASICS && p.mode === 'ground' && !p.onRoof && p.groundTime > 0.8,
      card = () => (street ? { id: 'hold', ...TUTORIAL[0].street } : TUTORIAL[t.step]);
    if (on !== t.on || street !== t.street) {
      if (on !== t.on) t.time = 0;
      t.on = on;
      t.street = street;
      this.hud.tutorial(on ? card() : null, slim, skip);
    }
    if (on) {
      t.time += dt;
      if (slim && !this.hud.cache.tutAside) t.shown += dt; // (the time it could be read)
    }
    if (this.player.mode === 'swing' && Math.abs(this.input.steer) > 0.4) t.steer += dt;
    if (TUTORIAL[t.step].done(t)) {
      t.step++;
      if (slim && on) t.had = true; // one a shift
      const showing = t.on;
      this._tutReset();
      this.save.data.settings.tutorialStep = t.step;
      this.save.commit();
      this.audio.play('perfect', 0.4);
      if (t.step >= TUTORIAL.length) {
        this.hud.tutorial(null);
        this.save.data.settings.tutorialDone = true;
        this.save.commit();
        this.hud.toast('Training complete', 'Chain swings without touching the street to build Flow.');
        if (this.run && this.run.roam)
          this.hud.toast('New York is yours', 'Tap the minimap for the city map. Diamond markers are jobs; the other shapes are things to find.');
      } else if (this._lesson()) this.hud.tutorial(card(), slim, skip);
      else if (showing) {
        t.on = false;
        this.hud.tutorial(null);
      }
    }
  }

  // ------------------------------------------------------------------ frame
  /** Fixed-input simulation step (also used by headless tests). */
  step(dt, inp) {
    this.player.cars = this.traffic.cars;
    if (this.surfaces) this.surfaces.update(dt, this.player);
    if (this.fx) this.fx.apply(dt, this.player);
    this.player.step(dt, inp);
    this.traffic.parked?.nudge(this.player);
    this.entities.update(dt);
    if (this.run) this.run.update(dt);
  }

  update(rawDt) {
    let dt = rawDt * this._beatK(rawDt);
    if (this.slowT > 0) {
      this.slowT -= rawDt;
      const ease = clamp(this.slowT / (this.slowT0 * 0.2), 0, 1);
      dt *= 1 + (this.slowK - 1) * ease;
    }
    const playing = this.state === 'play',
      bench = this.state === 'bench', // the performance test: the world runs as in play, the hero on autopilot
      live = playing || bench;
    if (bench) {
      this.bench.drive(dt);
      this.entities.fx.update(dt);
    } else if (playing) {
      this.input.update();
      this.step(dt, { hold: this.input.hold, steer: this.input.steer, lift: this.input.lift, down: this.input.down, events: this.input.take() });
      this.cues.update(dt, this.input.hold);
      if (this.state === 'play' || this.state === 'summary') {
        this._landmarks(dt);
        this._tutorial(dt);
        if (this.run && this.run.roam) {
          this._roam(dt);
          this.open.update(dt);
          this.recruits.update(dt);
        }
      }
    } else if (this.state === 'summary') {
      // let the world coast behind the result banner
      this.entities.update(dt * 0.3);
      const S = this.finale;
      if (S && (S.t += dt) > S.last) S.on();
      else S?.tick?.(S.t);
    } else if (this.state === 'hub') {
      this.entities.fx.update(dt);
      this._skyShade();
    }
    const p = this.player;
    this.avatar.update(live || this.state === 'hub' ? dt : 0);
    this.cam.update(rawDt);
    this.world.env.update(rawDt, this.camera);
    this.world.update(this.camera.position);
    const tier = this.run && playing ? this.run.tier : 1;
    // a shift's music builds with the multiplier (src/audio/audio.js flow)
    this.audio.flow(this.run && !this.run.roam ? this.run.tier : 0);
    this.speedLines.update(rawDt, this.camera, p, tier, live, this.renderer.getPixelRatio());
    this.decals.update(dt);
    this.letters.update(dt);
    const fu = this.world.env.uniforms.uFlow;
    fu.value += ((tier >= 3 ? (tier - 2) / 3 : 0) - fu.value) * Math.min(1, rawDt * 2);
    // a big gap: off a roof at a run with the street dropping away ahead, the camera rises and tips down to show it
    if (playing) {
      if (p.mode === 'air' && this._wasGround && p.speed > 15 && (this._gapCd || 0) <= 0) {
        const ahead = this.world.city.heightAt(p.pos.x + p.vel.x * 0.7, p.pos.z + p.vel.z * 0.7);
        if (p.pos.y - ahead > 14) {
          this.cam.reveal();
          this._gapCd = 8;
        }
      }
      this._wasGround = p.mode === 'ground';
      this._gapCd = (this._gapCd || 0) - rawDt;
    }
    this.avatar.flowTier = tier;
    if (this.props) this.props.update(this.camera.position);
    if (this.arch) this.arch.update(this.camera.position);
    if (this.life) {
      this.life.enabled = !!(this.open && this.open.active);
      const h = (this._heroInfo ||= {});
      h.x = p.pos.x;
      h.y = p.pos.y;
      h.z = p.pos.z;
      h.speed = p.speed;
      this.life.update(live ? dt : 0, this.camera.position, h);
    }
    if (this.fx) {
      // the wind lanes and the weather: the open city's, and every shift's (a rain shift brings its own downpour)
      const r = this.run,
        shift = !!(r && !r.roam && !r.over);
      this.fx.enabled = (!!(this.open && this.open.active) || shift) && !bench;
      this.fx.showers = !shift;
      this.fx.forceRain = this.fx.urlRain || !!(r && r.dispatch && r.dispatch.rain) || !!(r && r.showdown && r.showdown.rule.rain);
      this.fx.update(live ? dt : 0, this.camera.position, p);
      this.audio.rain(this.fx.rain);
    }
    if (this.boats) this.boats.update(rawDt, this.world.env.uniforms.uTime.value);
    if (this.boards) this.boards.update(rawDt);
    this._heroOnScreen();
    this.world.render.update(p.pos.x, p.pos.z, 1);
    this.traffic.update(live || this.state === 'hub' ? dt : 0, p.pos.x, p.pos.z, p.pos.y < 3, this.camera.position);
    if (this.state !== 'hub' && this.state !== 'boot') this.hud.update(rawDt);
    this.audio.wind(live ? p.speed : 0, p.mode !== 'ground');
    this.audio.strain(playing && p.mode === 'swing' ? p.gForce : 0);
    const run = this.run;
    this.audio.tick(rawDt, {
      alt: this.camera.position.y,
      night: this.world.env.uniforms.uNight.value,
      job: !!(run && run.roam && run.state === 'call'),
      active: this.state !== 'boot',
    });
    setOutlineViewport(view.w, view.h);
    setLineViewport(view.w, view.h, this.renderer.getPixelRatio());
    this.world.env.uniforms.uPx.value = this.renderer.getPixelRatio();
    this._autoQuality(rawDt);
  }

  /** In "auto" quality, trade resolution for frame rate when the device struggles. */
  _autoQuality(dt) {
    if (this.save.data.settings.quality !== 'auto' || this.noAutoQuality) return;
    const f = this.fps;
    if (this.state !== 'play' && this.state !== 'hub' && this.state !== 'bench') {
      f.acc = 0;
      f.n = 0;
      f.band = 0;
      return;
    } // menus over a still scene say nothing
    f.acc += dt;
    f.n++;
    if (dt > 0.0305 && dt < 0.0365) f.band++; // frames that look like a 30 Hz display cap (low power mode)
    if (f.acc < 2) return;
    // with the 30 fps battery setting the frame budget is twice as long, and a 33 ms frame is the cap, not a struggle
    const avg = (f.acc / f.n) * (this.fpsCap ? this.fpsCap / 60 : 1),
      capLike = !this.fpsCap && f.band / f.n > 0.85;
    f.acc = 0;
    f.n = 0;
    f.band = 0;
    if (f.capped > 0) {
      f.capped -= 2;
      return;
    }
    // a step down that changed nothing means the display is capped, not the GPU busy: put the resolution back
    if (f.trial) {
      const t = f.trial;
      f.trial = null;
      if (capLike && avg > t.avg * 0.93) {
        f.scale = t.scale;
        this.renderer.setPixelRatio(this.baseRatio * f.scale);
        f.capped = 30;
        return;
      }
    }
    let s = f.scale;
    if (avg > 1 / 44 && s > 0.6) {
      if (capLike) f.trial = { avg, scale: s };
      s -= 0.1;
    } else if (avg > 1 / 40 && s <= 0.6 && f.shed < 3 && !capLike) {
      // already at the lowest resolution and still slow: draw less city and fewer cars
      f.shed++;
      this.world.render.radius = Math.max(800, this.world.render.radius * 0.85);
      this.traffic.max = Math.max(20, Math.round(this.traffic.max * 0.75));
    } else if (avg < 1 / 57 && s < 1) s += 0.05;
    s = clamp(s, 0.6, 1);
    if (s !== f.scale) {
      f.scale = s;
      this.renderer.setPixelRatio(this.baseRatio * s);
    }
  }
}
