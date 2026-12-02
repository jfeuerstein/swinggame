# Skyhook NYC

A one-thumb, portrait, 3D tether-swinging open-world game set in a **real, to-scale Manhattan**. Installable as a PWA, built with three.js, no build step.

You are a rooftop courier with a pair of tether reels. Hold to fire a line at a real building and swing; let go on the upswing; run up skyscrapers; dive off them. The whole island is open from the first minute: 38 real neighbourhoods to discover, 125 street jobs to medal, 273 lost parcels, 60 skyscraper summits, five great bridges to cross and twelve bridge towers to stand on, ten pots of line ink hidden at particular places, 119 subway stations to find and ride between, 79 landmark postcards, and people on every pavement who now and then need a hand. Find everything in a neighbourhood and it is stamped complete. No crime, no combat grind: it is a city to get to know.

For a tighter session there are also **dispatch shifts**: roguelite runs through one district, a chain of randomly drawn calls with a mod draft after every success and a boss at the end.

> **About the brief.** The request was for a "Spider-Man PS4 style" game. Skyhook is an original game in that genre: the same kind of physically anchored swinging and open-city traversal, with its own hero, world fiction, name and look. It does not use Marvel's character, suit, names or art.

## The look

Skyhook is drawn as a screen-printed Art Deco travel poster: every district is one print in a dozen flat inks, light falls in three steps, the skyline stacks up in paper layers, and the interface is paper and ink to match. Every roof edge and building corner carries an ink line; trees are modelled up close (three habits, lit in the park inks, stirring in the wind) and scalloped paper discs in the distance; flat roofs have parapets, decks, solar panels and tanks; streets are dressed with lamp posts, signals, hydrants and subway globes from the real map; speed is drawn as streaks, big moments as a print misregistration. The rules are written down in [`docs/DESIGN.md`](docs/DESIGN.md#art-direction-the-screen-printed-travel-poster) so new content stays on-style.

![The hub postcard, a swing over Bryant Park, a Village street and Midtown at night](docs/img/look.jpg)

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
| **Tap** | Strike the marked drone · otherwise zip to the ledge marked with a small diamond · on the ground, jump |
| **Drag in the top half of the screen** | Look around: the camera turns about the hero. It stays where you put it while he stands, and comes back behind him once he is moving. A second finger can do it while your thumb holds a swing. With the view turned, a tap zips where you are looking. (Can be switched off in More.) |

Holds, steering and flicks belong to the lower half of the screen; a quick tap works anywhere. On the ground a hold never fires a line by itself: tap (or flick up) to jump, then hold. The one exception is a committed sprint off a roof edge, which carries straight into a swing. A short press is a single careful step; pull the thumb down while holding to stay at a walk.

### Things to do in the city

| Look for | What it is |
| --- | --- |
| **Teal diamond marker on a street corner** | A job. Stand on the marker and hold still to start it (a bar fills): deliveries, ring runs, signal sweeps, drone clear-outs, pursuits, tower climbs, and at the foot of each bridge a Bridge Run past its towers to the far end. Each pays a bronze, silver or gold medal against its target times (shown on the marker), and can be replayed for a better one. |
| **Gold glint** | A lost parcel. Some are on the pavement, most are on roofs, ledges and water towers. |
| **Gold triangle marker on a tower top** | A summit. Stand on the roof of one of the 60 tallest buildings to claim it. |
| **Gold triangle marker on a bridge tower** | A bridge tower. Twelve of them, out over the rivers: stand on the top. Both towers of a bridge (all four on the Queensboro) conquer it for a bonus. Walk up the ramp from the street, run up the tower, or swing in from the cables' height. |
| **Mint ring marker at street level** | A subway station. Pass it once and you can fast travel to it from the map. |
| **Gold square marker on a landmark** | A postcard. Touch the landmark to add it to your Album. |
| **Someone waving under a gold circle** | A street request: a runaway balloon, a hat in the wind, a cat on a roof, lunch orders to drop off. Stand by them to help. |
| **A pot of ink (no marker)** | A line ink. Ten are hidden at particular places: on top of the arch in Washington Square, beside the little red lighthouse, out on the tip of the sky deck at Hudson Yards, at the far end of a bridge. Each recolours your tether. The Suits tab lists a hint for every one you have not found. |
| **Hot dog cart** | Stand next to it: 8 tips patches you up. |
| **A yellow cab** | Land on its roof and ride it. Jump off and you keep its speed. |
| **The minimap** | Tap it for the full city map: pan, pinch, tap anything to pin a waypoint or ride the subway. |

Markers differ by shape as well as ink (diamond, triangle, ring, square, circle), on the street, the minimap and the map. Every quarter of a collection found pays a milestone bonus.

**Neighbourhoods.** The plate at the bottom of the screen that names where you are carries a thin bar: how much of this neighbourhood you have found. The map prints the count under each name, and tapping an empty spot breaks it down by parcels, jobs, stations, summits and postcards. Find all of it and the plate is stamped, with a bonus.

**Shown, not told.** The game says very little in words while you roam. Something found is a chip with a glyph and a count (a box and 5/267); a new neighbourhood is its name jumping up off the plate; a new line ink is your line changing colour; someone you helped jumps for joy. The hero turns his head toward whatever nearby is worth a look. What a kind of job asks for is explained the first time you take one, and never again.

The city keeps its own clock: a full day passes in about thirteen minutes of play, and each hour re-inks the skyline.

Desktop testing: `Space` hold, `A`/`D` steer, `W` boost, `S` dive, `E` tap (mouse works as a thumb).

## What is in it

- **Manhattan from open data.** 45,171 real building footprints extruded to their surveyed roof heights, 12,779 named street segments, 277 parks and the real shoreline, all from NYC Open Data. Street names in the HUD are the real ones under you. The grid is rotated 29° so avenues run straight up a portrait screen.
- **The bridges.** The Brooklyn, Manhattan, Williamsburg, Queensboro and George Washington bridges, built from their real spans, tower heights and clearances along their real alignments: granite Gothic arches, steel portals, lattice towers, a cantilever truss, main cables with suspenders (and a necklace of lamps after dark), Brooklyn's fan of stays. They are solid: lines attach to towers and decks, the ramps can be walked up from the street, the roadways run out over the river, and every tower top is a place to stand.
- **Landmarks with their own shapes.** The survey gives every building one flat roof, so eighteen get what they are known for (`src/world/monuments.js`): Woolworth's copper crown, the gold pyramid on New York Life, the MetLife campanile, Trinity's and St Patrick's spires, Citigroup's sliced roof, One Vanderbilt's crown, the Edge sky deck, the arch in Washington Square, the domes of Low Library and Grant's Tomb, the Little Red Lighthouse under the George Washington Bridge, and the Statue of Liberty out in the harbour. They are solid. Twenty landmark buildings also get walls of their own (dressed stone for Grant's Tomb, the Met and the Public Library; tall arched windows for the churches and Grand Central) instead of whatever the general rules would have dealt them.
- **A city with character.** Every building takes a material from its era, height and neighbourhood: painted cast iron and arched lofts in SoHo, brownstone rows in Harlem and the Village, limestone and buff brick towers in Midtown, white glazed brick and glass from later decades. Prewar blocks get projecting cornices, fire escapes and window units; shopfronts have sign boards and awnings; roofs are tar, silver, gravel or green. Only streets at street level are drawn (no bridges or ramps lying on the ground), with sidewalks, junction-aware markings and crossings.
- **Parked cars.** The kerbs are lined with them (`src/world/parked.js`): simple printed cars, a couple of hundred around you for the cost of a dozen modelled ones, the same cars in the same places every time. The nearest are solid: land on a roof and run along the row.
- **Street life.** About 165 pedestrians in four builds and many outfits, who arrive out of view and dissolve in through the print's halftone (drawn in full near the camera, as lighter figures beyond it); up to 62 cars that gather on the avenues (and cross the nearest bridge); Times Square's stacked billboards, neon blade signs over the shops, steaming Con Ed stacks on the avenues and pigeons that scatter when you land among them.
- **Movement.** Tethers attach to real geometry (no sky hooks) on an elastic line with real pendulum weight; wall-running, vaulting, dives, air boosts, ledge zips, homing strikes. A zip only ever offers a real roof it can reach (it flies up to the lip and over, never through the wall under it), and marks it before you tap. Camera, sound and haptics are all driven by the load on the line.
- **Shifts (roguelite runs).** 6 districts, 6 call types + a multi-phase boss per district, Flow multiplier, three-strikes failure, star ratings.
- **Builds.** 30 mods in four families drafted during a run; 16 gear items in 4 slots with 10 upgrade levels each.
- **Collection.** 79 real landmarks to find as postcards, in seven sets that grant permanent perks; 7 designed suits, each with its own pattern and modelled headgear.
- **The open city.** One continuous Manhattan with a persistent position, wallet and clock. 38 neighbourhoods (the city's own Neighborhood Tabulation Areas), 119 subway station complexes with their real names and lines, 125 repeatable jobs with medals, 267 parcels, 60 summits, 12 bridge towers, a completion stamp for each neighbourhood, street requests, hot dog carts, walking crowds that react to you, cabs you can ride, a day and night cycle, and a full map with waypoints and fast travel. Everything is placed deterministically from the real map, so every player's city is the same.
- **Modes.** The open city, district shifts, a seeded Daily Shift.
- **PWA.** Manifest, icons, safe-area aware portrait UI, adaptive resolution. Each build is cached as one consistent, hash-checked set, so it plays offline and a bad deploy can never replace a working one; new builds are offered in the hub, never forced mid-shift.
- **Comfort.** Reduced camera motion (follows the device setting), steering sensitivity, a left-handed layout, a 30 fps battery mode, replayable training, 44 px touch targets, and a backup code to move progress between devices.
- **Sound.** Music rotates through the open city with quiet stretches between tracks (calmer at night) and swells when you take a job; a traffic bed and distant horns follow your height above the street.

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
  citydata.js               parses city.bin; raycast / collision / height queries (flat-topped prisms, plus sloped ones for ramps)
  cityrender.js             tile streaming, skyline mesh, cornices and parapets, roof furniture, the facade and roof shader (materials, windows, fire escapes, shopfronts)
  bridges.js                the five great bridges: what you see, and the collision prisms (ramps included) that make them solid; the mesh builder monuments share
  monuments.js              landmarks with their own shapes: crowns, spires, domes, the arch, the lighthouse, the Statue of Liberty
  buildinglook.js           what each building is made of: material, trim, window style, floors, features, by era, height and neighbourhood
  ground.js                 land, rivers, parks, roads, trees (modelled near the camera, cards beyond), far shores
  streets.js                street graph, names, spatial lookup
  traffic.js                instanced cars on the street graph (re-inked by part: paint, glass, tyres; cabs always gold)
  parked.js                 parked cars along the kerbs (instanced around the camera, the nearest solid)
  crowd.js                  pedestrians in four builds and many outfits on the pavements (dissolving in and out), hot dog carts
  streetlife.js             Times Square billboards, neon blade signs, steam stacks, pigeons
  inklines.js               the ink linework: roof edges, building corners, shoreline and park edges
  streetprops.js            lamp posts, signals, hydrants and subway entrances placed from the street map and stations
  boats.js                  the Staten Island ferry, tour boats and tugs on the rivers
  sky.js                    district palettes (the art direction), sky dome, shared ink shader code
src/player/                 player.js (movement model), avatar.js (hero, suits, inked line, scarf, kit, hats), outfit.js (suit painting), camera.js, input.js
  motionfx.js               speed lines, landing rings and cracks, the line-bite star, the misprint flash
src/game/
  game.js                   state machine: hub ↔ shift ↔ draft ↔ summary
  run.js                    one shift: call sequencing, Flow, score, rewards; also runs single jobs in the open city
  openworld.js              the open city: what exists, what is nearby, discovery, jobs, requests, clock   ← add activities here
  calls.js                  mission types          ← add new ones here
  entities.js               drones, boss, shots, pickups, rings, beacons, particles
  mods.js gear.js           in-run mods / permanent gear   ← data tables
  inks.js                   the ten line inks: colour, hint and where each is hidden   ← data table
  chapters.js landmarks.js  districts / postcards          ← data tables
  save.js                   localStorage profile + stat builder
src/ui/                     hud.js (chips, the location plate, prompts: see "Shown, not told"), menus.js, map.js (the city map), icons.js (the line-glyph family), notice.js (crash / save / graphics cards)
src/audio/audio.js          SFX, music scenes and the open-city rotation, synthesised wind, city bed and horns
assets/                     data (city), models, audio, fonts, icons
tools/                      data + asset pipelines (not needed at runtime); tools/blender = animation authoring;
                            tools/character = fitting a modelled character to the hero's skeleton (see BRIEF.md there)
assets/models/suits/        suits that are whole character models, and index.json listing which exist
vendor/three/               three.js r170 (MIT)
```

## Extending it

Everything content-like is a data table, so most expansions are one entry:

- **New mod:** append to `MODS` in `src/game/mods.js` (`apply(stats, runMods, stacks)`), add its unlock level to `MOD_UNLOCK_LEVEL`.
- **New gear / suit:** append to `GEAR` in `gear.js` / `SUITS` in `src/player/avatar.js`.
- **A suit as a whole character:** generate the model (the brief and prompts are in `tools/character/BRIEF.md`), fit it to the skeleton with `tools/character/fit_character.py`, and list it in `assets/models/suits/index.json`. The game then shows that model, on the same skeleton and clips, in place of the stock figure whenever the suit is worn; suits without one are still painted on the stock figure.
- **New district:** append to `CHAPTERS` in `chapters.js` (real lat/lon centre, radius, time of day, call pool, boss spec).
- **New landmark:** append to `LANDMARKS` in `landmarks.js` with a real lat/lon; it is placed on the nearest roof automatically.
- **New landmark shape:** add a row to `MONUMENTS` in `src/world/monuments.js`: a lat/lon and a few lines of tapers, boxes and extrusions on the roof found there.
- **New line ink:** append to `INKS` in `src/game/inks.js` (colour, hint, and a `where` that names a monument, a landmark's roof or a bridge end).
- **New bridge:** append a spec to `SPECS` in `src/world/bridges.js` (the middle of the crossing, its heading, spans, tower height, deck height and a tower type). Its towers join the bridge-tower collection and the map by themselves.
- **New call type:** add a class in `calls.js` with `prepare / begin / update / cleanup / progress`, register it in `CALLS`, add its key to a district's `pool`. To make it a street job too, add it to `JOB_INFO` and the type list in `_generate()` in `openworld.js`.
- **New collectible or thing to find:** generate its spots in `OpenWorld._generate()`, show and hide it in `_nearby()`, pay it out in `update()` or `onPickup()`, and add a row to `progress()`; the map and the Collection tab read from there.
- **New street request:** add a kind to `_requests()` / `_beginRequest()` in `openworld.js`.
- **New enemy:** add a spawn function and behaviour branch in `entities.js`.
- **New palette:** add a print to `TIMES` in `src/world/sky.js` (a dozen inks with fixed roles) and name it in a district's `time`.

### Rebuilding the city

```bash
tools/fetch_nyc_data.sh raw            # ~35 MB of raw NYC Open Data into ./raw (git-ignored)
python3 tools/build_city.py raw assets/data
python3 tools/build_places.py raw assets/data    # neighbourhoods + subway stations → places.json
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

`--preview` renders five frames of each clip from two angles with Cycles (CPU, no display needed).

The courier kit is modelled onto the same rig by a second script, run after the animations:

```bash
blender -b --python tools/blender/make_courier_kit.py -- assets/models/hero.glb /tmp/hero_kit.glb --preview /tmp/kit
node tools/blender/optimize_glb.mjs /tmp/hero_kit.glb assets/models/hero.glb
```

It fits four skinned meshes to the body in the bind pose: a canvas messenger bag behind the right hip (bevelled body, flap with an ink hem, buckle strap, brass buckle and tabs), a cross-body strap laid on the body surface with weights copied from the nearest body vertices, goggles pushed up on the head, and a neck scarf whose tail hangs on six new bones (`scarf_01`..`scarf_06`). The game drives those bones with a small verlet simulation, so the tail streams behind at speed and drapes over the back and the bag at rest. The game inks each piece by material name (`Kit_Bag`, `Kit_Strap`, `Kit_Metal`, `Kit_Lens`, `Kit_Scarf`); the scarf takes the suit's accent colour. The script replaces its own clips if they already exist, so it can be re-run on its own output. To pin a pose in the running game, set `game.avatar.debugClip = { name: 'Swing_R', t: 0.5 }` in the console.

The suit headgear is a third script, run after the kit:

```bash
blender -b --python tools/blender/make_suit_hats.py -- assets/models/hero.glb /tmp/hero_hats.glb --preview /tmp/hats
node tools/blender/optimize_glb.mjs /tmp/hero_hats.glb assets/models/hero.glb
```

It fits six hats to the head in the bind pose, weighted to the head bone (the hood's hem follows the neck): a cab-yellow cap with a lit roof sign, the Liberty crown, a lined hood, a conductor's cap with a badge, a gold-banded top hat and a beanie. Each suit names the one it wears (`hat` in `SUITS`, `src/player/avatar.js`); the game shows only that one, hides the goggles and scarf when the suit says so, and inks the hats by material name (`Acc_Main` takes the suit colour, `Acc_Dark`, `Acc_Gold`, `Acc_Light`). The outfits themselves are painted onto the body by `src/player/outfit.js`, in the mesh's rest pose (its quantised positions), so stripes, panels, emblems and patterns stay put while it animates.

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
node tools/test/clutter.js              # no frame is ever mostly one flat colour (trees, lamps, markers at the camera); boats stay on the water
node tools/test/visual.js [outDir]      # the same 16 camera set-ups every run: PNGs, a contact sheet, draw calls and triangles
node tools/test/world.js                # the open city: content counts and placement, discovery, every job type and street request, cab surfing, fast travel, map, clock, the bridges (solid decks, walkable ramps, lines, all twelve towers, postcard), a bridge run, deck traffic, landmark shapes, line inks, chips and the plate in place of messages, neighbourhood stamps
node tools/test/moves.js                # movement regressions: overhangs, step-downs, landings, taps, pauses, frame-rate independence, wall climbs to the roof, real gestures, looking around from the top half, zips that always arrive
node tools/test/perf.js                 # shaders all compiled at load, nothing drawn behind opaque screens, traffic uploads, auto-quality vs a 30 Hz cap
node tools/test/audio.js                # music scenes, the open-city rotation, job swell, request races, decoded-track eviction, suspended contexts
node tools/test/platform.js             # crash card, refused storage, a second tab, saving on exit, WebGL context loss
node tools/test/offline.js              # the real service worker: offline boot, delta updates, the update chip, a broken deploy kept out
node tools/test/a11y.js                 # tap targets, reduced motion, sensitivity, left-handed layout, contrast, backup codes
node tools/test/art.js                  # streets only at grade, junction setbacks, building variety, SoHo lofts, pedestrians on the pavement fading in and out, pigeons, modelled trees, parapets and solid roof furniture, near and far versions of people and cars, parked cars, landmark walls, printed pickups, the hero's head turn, suit headgear
```

`.github/workflows/test.yml` runs world, moves, control, facing, perf, audio, platform, offline, art on every pull request. The bots are blunt (the shift autopilot cannot thread rings), so read them as regression checks, not balance verdicts.

### After any change

Run `python3 tools/gen_sw.py` before deploying by hand (the Pages workflow does it for you). It stamps a build id and a content hash for every file into `sw.js`, and the id into `src/version.js`; the id is shown on the loading screen and at the bottom of the More tab, so you can always tell which build a device is running. A new build installs in the background (copying unchanged files from the old one), takes over the next time the app launches, or straight away if the player taps "New version ready" in the hub.

## Suggested paid upgrade (≤ $15, itch.io)

Nothing paid is required or bundled. If you want to spend the $15, the best single purchase is:

- **Quaternius — Universal Animation Library 2 [Source], $14.99, CC0** — <https://quaternius.itch.io/universal-animation-library-2>.
  Same rig as the hero already in the game, and it adds real wall-run, double-jump, vault and air-fall clips. `src/player/avatar.js` already looks for `WallRun_L`, `WallRun_R`, `LiftAir_Fall_Loop` and `DoubleJump` and uses them when present; point `tools/pack_models.mjs` at the Source GLB and re-run it.

Alternatives are listed in [`CREDITS.md`](CREDITS.md).

## Known limits / roadmap

- Ground is flat (Manhattan's real elevation is not modelled), and only Manhattan's buildings are real: the far shores are decorative.
- Footprint data has one height per lot, so most towers are straight extrusions; the Empire State, Chrysler and One WTC have hand-authored setbacks and spires, and pre-1961 towers get generic "wedding cake" setbacks.
- The five big bridges are built; the Harlem River bridges and the tunnels are not. The far ends stop at their anchorages (the other boroughs are scenery), and no traffic or pedestrians use the decks yet. The subway is fast travel between stations, not a ride.
- Rooftop furniture is solid only on buildings up to 60 m (taller roofs have none), and exists only where its tile is loaded.
- Landmark walls come from two looks (dressed stone, arched windows); there are no columns, pediments or sculpture.
- Parked cars and traffic are separate things: a parked car never pulls out, and moving cars are not solid.
- Pedestrians are simple low-poly figures that walk the pavements and react when you land near them; they do not cross streets or go indoors, and there are no interiors.
- The hero is still the stock figure reshaped in code when it loads (narrower, limbs thinned, normals smoothed, the idle stance brought in). The replacement is designed and the pipeline for it is built and tested on a stand-in (`tools/character`), but no modelled character has been generated yet, so `assets/models/suits/index.json` is empty.
- The swing animations are hand-keyed poses blended by the engine, not motion capture; there is no wall-run clip (the sprint loop is reused, with the wall-side arm reaching out to trail a hand), and the standing idle is the stock one.
- Music is four short loops; the rotation and quiet stretches keep them from wearing thin, but more tracks would help most. Adding one is a file in `assets/audio/music/` and its name in `ROAM` (or a district's track) in `src/audio/audio.js`; it has to be chosen by ear.
- Tested here in headless desktop Chromium at phone size; it has not been run on a physical iPhone in this session, so on-device tuning (thumb sensitivity, resolution) is the first thing to check.

Ideas that slot into the existing structure: more call types (rescue catches, timed photo ops, stealth tails), elite drone variants, district-specific modifiers, weekly challenge seeds, ghost replays for the Daily, the outer boroughs beyond the bridges, ground elevation; and for the open city: photo spots, rooftop races between summits, bridge-to-bridge races, shop fronts to enter, traffic on the bridge decks, rideable subway and ferries.
