# Skyhook NYC

A one-thumb, portrait, 3D tether-swinging roguelite set in a **real, to-scale Manhattan**. Installable as a PWA, built with three.js, no build step.

You are a rooftop courier with a pair of tether reels. Hold to fire a line at a real building and swing; let go on the upswing; run up skyscrapers; dive off them. Work "shifts" across six districts: each shift is a chain of randomly drawn calls (deliveries, ring runs, drone fights, chases, tower climbs) with a mod draft after every success and a boss at the end.

> **About the brief.** The request was for a "Spider-Man PS4 style" game. Skyhook is an original game in that genre: the same kind of physically anchored swinging and open-city traversal, with its own hero, world fiction, name and look. It does not use Marvel's character, suit, names or art.

## The look

Skyhook is drawn as a screen-printed Art Deco travel poster: every district is one print in a dozen flat inks, light falls in three steps, the skyline stacks up in paper layers, and the interface is paper and ink to match. The rules are written down in [`docs/DESIGN.md`](docs/DESIGN.md#art-direction-the-screen-printed-travel-poster) so new content stays on-style.

## Play it

It is a static site. Serve the repo root over HTTP and open it:

```bash
python3 -m http.server 8080        # then open http://localhost:8080
```

**On an iPhone:** host it on any HTTPS static host (GitHub Pages works: see below), open the URL in Safari, then Share → **Add to Home Screen**. It launches fullscreen in portrait and plays offline after the first load.

**GitHub Pages:** `.github/workflows/pages.yml` publishes the repo root. In the repository settings choose *Pages → Build and deployment → Source: GitHub Actions*; it then deploys on every push to `main` (or run it by hand from the Actions tab).

### Controls

| Gesture | Action |
| --- | --- |
| **Hold** | Swing in the air · walk, building to a sprint, on the ground · run up a wall |
| **Drag sideways** | Steer (the stick appears wherever your thumb lands) |
| **Release on the upswing** | PERFECT release: extra speed and Flow |
| **Flick up** | Air boost · jump from ground or wall |
| **Flick down** | Drop straight down onto the gold marker (hold on the way down to catch a line for a speed burst) |
| **Tap** | Strike the marked drone · otherwise zip to a ledge · on the ground, jump |

On the ground a hold never fires a line by itself: tap (or flick up) to jump, then hold. The one exception is a committed sprint off a roof edge, which carries straight into a swing. A short press is a single careful step; pull the thumb down while holding to stay at a walk.

Desktop testing: `Space` hold, `A`/`D` steer, `W` boost, `S` dive, `E` tap (mouse works as a thumb).

## What is in 1.0

- **Manhattan from open data.** 45,171 real building footprints extruded to their surveyed roof heights, 12,779 named street segments, 277 parks and the real shoreline, all from NYC Open Data. Street names in the HUD are the real ones under you. The grid is rotated 29° so avenues run straight up a portrait screen.
- **Movement.** Tethers attach to real geometry (no sky hooks) on an elastic line with real pendulum weight; wall-running, vaulting, dives, air boosts, ledge zips, homing strikes. Camera, sound and haptics are all driven by the load on the line.
- **Shifts (roguelite runs).** 6 districts, 6 call types + a multi-phase boss per district, Flow multiplier, three-strikes failure, star ratings.
- **Builds.** 30 mods in four families drafted during a run; 16 gear items in 4 slots with 10 upgrade levels each.
- **Collection.** 74 real landmarks to find as postcards, in six sets that grant permanent perks; 7 suits.
- **Modes.** District shifts, a seeded Daily Shift, Free Roam.
- **PWA.** Manifest, icons, offline service worker, safe-area aware portrait UI, adaptive resolution.

Design rationale and tuning numbers are in [`docs/DESIGN.md`](docs/DESIGN.md). Asset sources and licences are in [`CREDITS.md`](CREDITS.md).

## Project layout

```
index.html, sw.js, manifest.webmanifest
css/style.css               all UI styling
src/main.js                 boot + loading screen
src/core/util.js            math, seeded RNG, event emitter
src/core/toon.js            toon materials, ink outlines, the fixed spot inks
src/core/haptics.js         touch feedback (Android vibrate, iOS switch tick)
src/world/                  the city
  citydata.js               parses city.bin; raycast / collision / height queries
  cityrender.js             tile streaming, skyline mesh, building window shader
  ground.js                 land, rivers, parks, roads, trees, far shores
  streets.js                street graph, names, spatial lookup
  traffic.js                instanced cars on the street graph
  sky.js                    district palettes (the art direction), sky dome, shared ink shader code
src/player/                 player.js (movement model), avatar.js, camera.js, input.js
src/game/
  game.js                   state machine: hub ↔ shift ↔ draft ↔ summary
  run.js                    one shift: call sequencing, Flow, score, rewards
  calls.js                  mission types          ← add new ones here
  entities.js               drones, boss, shots, pickups, rings, beacons, particles
  mods.js gear.js           in-run mods / permanent gear   ← data tables
  chapters.js landmarks.js  districts / postcards          ← data tables
  save.js                   localStorage profile + stat builder
src/ui/                     hud.js, menus.js, icons.js (the line-glyph family)
src/audio/audio.js          SFX, music crossfades, synthesised wind
assets/                     data (city), models, audio, fonts, icons
tools/                      data + asset pipelines (not needed at runtime); tools/blender = animation authoring
vendor/three/               three.js r170 (MIT)
```

## Extending it

Everything content-like is a data table, so most expansions are one entry:

- **New mod:** append to `MODS` in `src/game/mods.js` (`apply(stats, runMods, stacks)`), add its unlock level to `MOD_UNLOCK_LEVEL`.
- **New gear / suit:** append to `GEAR` in `gear.js` / `SUITS` in `src/player/avatar.js`.
- **New district:** append to `CHAPTERS` in `chapters.js` (real lat/lon centre, radius, time of day, call pool, boss spec).
- **New landmark:** append to `LANDMARKS` in `landmarks.js` with a real lat/lon; it is placed on the nearest roof automatically.
- **New call type:** add a class in `calls.js` with `prepare / begin / update / cleanup / progress`, register it in `CALLS`, add its key to a district's `pool`.
- **New enemy:** add a spawn function and behaviour branch in `entities.js`.
- **New palette:** add a print to `TIMES` in `src/world/sky.js` (a dozen inks with fixed roles) and name it in a district's `time`.

### Rebuilding the city

```bash
tools/fetch_nyc_data.sh raw            # ~35 MB of raw NYC Open Data into ./raw (git-ignored)
python3 tools/build_city.py raw assets/data
python3 tools/gen_sw.py                # refresh the offline precache list
```

`build_city.py` is where to add other boroughs (change the `bin` filter and bounds), terrain, or hand-authored massing for more landmark towers (`LANDMARK_TIERS`).

### Swinging animations (Blender)

The hero's swing set is authored in Blender by `tools/blender/make_swing_anims.py` and baked into `assets/models/hero.glb`:

| Clip | Use |
| --- | --- |
| `Swing_R`, `Swing_L` | One-arm hang through the arc. Not played in real time: the game scrubs it by position on the arc (line caught → bottom → release). |
| `Swing_Release_Flip` | Tuck and open-out on a PERFECT release (the somersault turn is added in code). |
| `Air_Fall_Loop`, `Dive_Loop` | Freefall between lines; head-first dive. |
| `Zip_Loop`, `Point_Launch` | Hauled along a tight line; springing off a ledge. |
| `Perch_Idle_Loop` | Crouched on a ledge (hub screen, and after standing still on a roof). |

![Contact sheet of the swing, release flip and perch poses](docs/img/swing-animations.jpg)

These are original keyframes. They follow the body mechanics of the genre but use no animation data from any other game. Poses are written in character space (aim a limb along a direction, two-bone IK, bend the spine in degrees) so they are easy to read and retime.

```bash
# Blender 4.2 LTS (https://download.blender.org/release/Blender4.2/), headless
blender -b --python tools/blender/make_swing_anims.py -- assets/models/hero.glb /tmp/hero_raw.glb --preview /tmp/previews
node tools/blender/optimize_glb.mjs /tmp/hero_raw.glb assets/models/hero.glb
```

`--preview` renders five frames of each clip from two angles with Cycles (CPU, no display needed). The script replaces its own clips if they already exist, so it can be re-run on its own output. To pin a pose in the running game, set `game.avatar.debugClip = { name: 'Swing_R', t: 0.5 }` in the console.

### Rebuilding models

`tools/pack_models.mjs` trims the itch.io source packs into the small GLBs in `assets/models` (needs `@gltf-transform/core|functions|extensions` and `ffmpeg`). It rebuilds `hero.glb` without the swing set, so run the Blender step above afterwards.

### Tests

Headless checks that drive the real game at phone size (they need `playwright` with Chromium; no web server):

```bash
node tools/test/feel.js                 # a steering bot swings up 6th Ave: speeds, peak g, perfect releases, wall hits
node tools/test/feel.js 40.7265 -73.9815 "Ave.A$" 12    # same on a low-rise avenue
node tools/test/shift.js 0              # an autopilot plays a whole shift in district 1
node tools/test/facing.js               # the hero faces the way he travels (measured from the skeleton)
node tools/test/control.js              # precise movement: dives land under the dive point, ground holds never fire a line
```

The bots are blunt (the shift autopilot cannot thread rings), so read them as regression checks, not balance verdicts.

### After any change

Run `python3 tools/gen_sw.py` before deploying by hand (the Pages workflow does it for you). It stamps a build id into `sw.js` and `src/version.js`; the id is shown on the loading screen and at the bottom of the More tab, so you can always tell which build a device is running. Code is fetched network-first, and an open game reloads itself into a new build as soon as it is back at the hub.

## Suggested paid upgrade (≤ $15, itch.io)

Nothing paid is required or bundled. If you want to spend the $15, the best single purchase is:

- **Quaternius — Universal Animation Library 2 [Source], $14.99, CC0** — <https://quaternius.itch.io/universal-animation-library-2>.
  Same rig as the hero already in the game, and it adds real wall-run, double-jump, vault and air-fall clips. `src/player/avatar.js` already looks for `WallRun_L`, `WallRun_R`, `LiftAir_Fall_Loop` and `DoubleJump` and uses them when present; point `tools/pack_models.mjs` at the Source GLB and re-run it.

Alternatives are listed in [`CREDITS.md`](CREDITS.md).

## Known limits / roadmap

- Ground is flat (Manhattan's real elevation is not modelled), and only Manhattan's buildings are real: the far shores are decorative.
- Footprint data has one height per lot, so most towers are straight extrusions; the Empire State, Chrysler and One WTC have hand-authored setbacks and spires, and pre-1961 towers get generic "wedding cake" setbacks.
- Bridges and tunnels are not built yet.
- The swing animations are hand-keyed poses blended by the engine, not motion capture; there is no wall-run clip yet (the sprint loop is reused).
- Tested here in headless desktop Chromium at phone size; it has not been run on a physical iPhone in this session, so on-device tuning (thumb sensitivity, resolution) is the first thing to check.

Ideas that slot into the existing structure: more call types (rescue catches, timed photo ops, stealth tails), elite drone variants, district-specific modifiers, weekly challenge seeds, ghost replays for the Daily, bridges and outer boroughs, ground elevation, pedestrians.
