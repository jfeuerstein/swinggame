# Skyhook NYC — design

## Goal

Make swinging through a real New York feel great with one thumb on a phone held upright, and wrap it in a run-based structure with enough build variety that the tenth shift plays differently from the first.

The reference points were the traversal of open-city web-swinging games, and the run / draft / meta-progression shape of current mobile roguelites (Dicero!: every fight feeds a build of stacking skills; Lumi Master: a large collection where everything you find has a use, two-tap actions, portrait play).

## Pillars

1. **Honest swinging.** Lines attach to real buildings. No anchor in reach, no swing. That single rule makes the city itself the level design: avenues are highways, low-rise blocks force wall-runs and boosts, parks are a hazard you plan around.
2. **One thumb.** Hold, drag, flick, tap. No virtual buttons. Everything contextual hangs off those four gestures. (The one addition is optional: a drag that starts in the top half of the screen, where the thumb does not rest, turns the camera. Nothing needs it.)
3. **Short runs, long builds.** A shift is 4–7 calls and a boss, about 6–12 minutes. Each success offers one of three mods. Mods stack, combine, and unlock into the pool gradually.
4. **The map is the collection.** Postcards are real landmarks at their real coordinates. Collecting them teaches the actual city and pays out permanent perks.

## The open city

The first version was shifts only, with free roam as an afterthought. The second brief was "a GTA without the crime": a dense city you live in, with lots to do, collect and explore. That is now the front door, and shifts are one of the things you can do from it.

What that genre gets right, and how it is answered here:

| Open-world need | In Skyhook |
| --- | --- |
| The map itself is the reward | 38 real neighbourhoods fog-of-war'd on the map until you enter them; names appear as you go |
| Something to do every 30 seconds of travel | 125 job markers on street corners, 273 parcels, 60 summits, 121 stations, 67 carts, 74 postcards: roughly one point of interest per block and a half |
| Activities with replay value | Jobs reuse the six call types at a fixed site with a fixed seed, so a route can be learned; bronze / silver / gold against target times shown on the marker, with your best time kept |
| A living street | Up to 110 pedestrians streaming around you who hop and turn when you land beside them, cabs you can ride on, a clock that takes the city from morning to midnight |
| Things that happen *to* you | Street requests appear a block ahead while you travel: balloon, hat, cat, lunch orders |
| A city that shrinks as you learn it | Find a subway station once, fast travel to it forever |
| One number to chase | "% explored", weighted across all of the above, with milestone bonuses at every quarter of each collection |
| Places you can see from across town and want to reach | The five great bridges: real silhouettes on the skyline, twelve tower tops to stand on, decks to cross |
| Finds that are not all alike | Ten line inks hidden at particular places, with a hint each and no marker: the reward is a colour you wear, and getting there is the puzzle |
| A reason to comb a place, not just pass through | Each neighbourhood counts what is left in it (on entry, and on the map) and is stamped complete when it is all found |

Rules that keep it honest:

- **Placed from data, not by dice at runtime.** Parcels, jobs and carts are generated once from the street graph and building heights with a fixed seed, so the city is identical for everyone and guides are possible. Neighbourhood borders and station names are the city's own.
- **Nothing starts by accident.** A job needs you to stand still on its marker; a finished job will not restart until you step off. Requests need you to stop next to the person.
- **No fail states while roaming.** Running out of integrity ends the job you were on and nothing else: you are patched up on the spot. Tips are banked the moment you earn them. A missed job or request costs nothing but the attempt.
- **Money is one wallet.** Tips earned anywhere buy gear in the hub and hot dogs on the street.

- **Collections say where you stand.** "7 of 19 found here" on coming back to a neighbourhood, the same count under its name on the map, and a breakdown on tapping it. Completion is per place, so there is always a near goal as well as the far one.

Code: `src/game/openworld.js` owns all of it; `Run.startJob(site)` borrows the shift machinery for a single call; `src/ui/map.js` is the map; `src/world/crowd.js` the people and carts.

## Core loop (dispatch shifts)

```
Hub ─► pick a district ─► SHIFT
                           │  travel to call marker   (free traversal, Flow building, tip trail)
                           │  call                    (timed objective, 6 types)
                           │  success → draft 1 of 3 mods      fail → strike (3 = shift over)
                           │  … repeat N times …
                           │  boss                    (shield drones → exposed core → repeat)
                           ▼
                        Summary: score, stars, tips, XP, unlocks ─► Hub (spend tips on gear)
```

### Flow

A 0–100 meter in five tiers (x1…x5). It multiplies all score. It rises from staying airborne at speed, perfect releases, dive catches, wall-runs, vaults, strikes and kills; it drains slowly always, quickly while standing in the street, and takes a hit when you are shot. Flow is the reason to play well between objectives and the main lever mods pull on.

### Calls

| Call | What it asks of the player |
| --- | --- |
| Express Delivery | Point-to-point speed across 350–850 m. "Fragile" variant penalises hits. |
| Ring Rush | Precision line following along a real street path; each ring adds time. |
| Signal Sweep | Local 3D search: rooftops and mid-air above streets. |
| Drone Sweep | Combat: tap-to-strike under fire from homing bolts. |
| Hot Pursuit | Chase a fleeing drone down real streets; three strikes to down it. |
| High Ground | Vertical: wall-run to the roof of the tallest tower nearby. |
| Boss | Multi-phase: clear shield drones, strike the core during the window, survive volleys. |

The first call of a shift is always a gentle one, the same type never repeats back to back, and difficulty scales with district level (distances, counts, drone fire rate, boss health).

### Mods (30)

Four families so drafts read at a glance:

- **Traversal** — reach, pump, perfect-release power, extra boosts, air jumps, wingsuit, wall speed, dive power.
- **Combat** — damage, lock-on range, chain lightning, shockwave landings, static field, wingman drone.
- **Survival** — plating, healing on perfects, one revive, invulnerable boosts.
- **Flow** — Flow gain/decay, tips, timers, magnet, high-roller scoring, hot streaks, adrenaline.

Rarity (common / rare / epic) weights the roll; holding a mod slightly raises the odds of seeing it again so builds can deepen; clean calls raise the odds of rarer offers. The pool grows with courier level (12 mods at level 1, all 30 by level 13).

### Meta-progression

- **Courier level** (XP from score and calls): unlocks mods into the pool, four gear items and three suits.
- **Gear**: 4 slots × 4 items, each with a distinct identity and 10 levels bought with tips. Sources are spread over district clears, levels and postcards so every system feeds another.
- **Postcards**: 74 landmarks in 6 sets. Each set grants a permanent perk; totals unlock gear and suits.
- **Stars**: up to 3 per district from score thresholds; the third also requires zero strikes.

## Movement model (the part that had to be right)

What the research said. Insomniac's own accounts of their swinging (see sources below) come down to a few rules: start from real pendulum physics but let player control win; make momentum build and carry; make release timing the skill (let go late to launch forward, early to drop); have buildings push the hero gently back toward the middle of the street; when he is a little too high to attach, tuck and drop him into range; forgive wall hits instead of punishing them; and let the camera fall behind and catch up with speed. General game-feel practice adds: tie camera, sound and vibration to the same physical quantity so they agree, give impacts a few frames of pause, and stretch or squash the figure with the forces on it.

How that is applied here:

- A fan of raycasts ahead/above picks a real attachment point. The rope is drawn to that point.
- The pendulum itself pivots in the *plane of travel* above the street. A pure pendulum on a side anchor drags you into the building you attached to; this keeps you in the canyon while still looking physically anchored.
- The line is elastic. It hangs slack until it takes the hero's weight, gives a little, then settles. That moment (the catch) redirects speed along the arc instead of discarding it, so dives convert into swing speed, and it is the anchor for feedback: the rope visibly snaps straight and rings, a twang plays lower for a long line and louder for a hard catch, the camera dips, the thumb gets a tick, and a heavy catch pauses the game for a couple of frames.
- The pendulum gains speed the way a playground swing does: gravity is heavier falling into the arc and lighter rising out of it. Leaning on the stick adds only a little.
- One number runs the feedback: the load on the line in g (about 3 g at the bottom of a fast swing, zero in freefall). It drives how far the camera pulls back and widens, a low strain hum, how much the body stretches along the line, and a tick as the hero passes under the pivot.
- After a release there is a beat of hang time at the top, then gravity bites harder on the way down.
- Holding with nothing in reach tucks the knees and drops faster toward attachable height.
- Facades push back gently so a line down the middle of a street holds itself; skimming one at speed is a scored near miss.
- The rope shortens automatically so the bottom of the arc clears whatever is below.
- Releases add a kick; a release while rising at a good angle is a PERFECT with a larger kick. The rope turns gold and a tick sounds while that window is open, so the timing can be learned by eye, ear or thumb.
- Head-on wall hits become wall-runs; glancing hits slide and keep speed.
- A zip is a promise. The ledge a tap would take you to is marked before you tap, it is always a real roof (not a water tank, a parked car or the inside of a spire), and the way there has been checked: a roof edge found by looking at its wall is flown in two legs, up to a point off the lip and then over, because the straight line would pass through the wall just under the edge. (Before this one zip in eight was knocked out of the air on the way.) With the camera turned by hand, the zip goes where the camera looks.
- A dive is a drop, not a glide. Forward and sideways speed bleed off within a few metres, the camera looks down, and a gold marker shows the landing point, so you can put the hero on a specific roof. Holding on the way down still catches a line and turns the fall into swing speed.
- On the ground a hold only moves you, building from a careful step to a sprint; it never fires a line. Swinging from the ground starts with a jump. Stepping off an edge at a walk, or topping out of a wall-run, needs a fresh press before a line fires; only a committed sprint off a roof carries the hold into a swing. (An earlier build fired a line from the street whenever one was in reach, which made precise positioning impossible.)
- Speed is soft-capped by drag above ~36 m/s so a canyon 30 m wide stays controllable.
- Physics runs in substeps of at most 1/240 s, so a swing travels the same way at 30, 60 or 120 fps (checked by `tools/test/moves.js`). A wall climb that reaches the top always vaults onto the roof.
- Leaving any surface while holding follows one rule: a committed exit (8 m/s or more across the ground) keeps the line armed; anything slower needs a fresh press, and a long fall re-arms it.

The figure sells it. The swing clip is scrubbed by where the hero is on the arc rather than played on a clock, so the body always matches the physics: stretched out with legs trailing when the line catches, hips leading through the bottom, legs kicking up on the rise, knees tucked with the free hand already reaching at the release point. The whole figure is rotated to hang along the line, and the line is drawn from whichever hand is gripping.

The camera has mass: it is left behind by acceleration and catches up, so the hero sinks in the frame dropping into an arc and rises as the line hauls him up; landings and catches bump it on a spring. On the thumb, every press, release and flick clicks like a trigger (`src/core/haptics.js`; Android vibrates, recent iOS uses the system switch tick, older devices get nothing).

Sources: [The Ringer, "How Marvel's Spider-Man got its swing"](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success); [Game Developer, interview with Ryan Smith](https://www.gamedeveloper.com/design/making-insomniac-s-i-spider-man-i-do-what-a-spider-can); [GDC 2019, "Concrete Jungle Gym: Building Traversal in Marvel's Spider-Man"](https://gdcvault.com/play/1026422/Concrete-Jungle-Gym-Building-Traversal); [Wikipedia, "Game feel"](https://en.wikipedia.org/wiki/Game_feel). None of them publish tuning values; every number here was tuned against the probe in `tools/test/feel.js`.

Numbers live at the top of `src/player/player.js` (`BASE_STATS`, gravity) and are all modifiable by gear and mods.

## World

Pipeline (`tools/build_city.py`): NYC Open Data → local metric projection → rotate 29° → simplify → quantise → 256 m tiles in one 1.8 MB binary. Towers over 60 m live in an always-loaded skyline mesh; everything else streams around the player. Buildings are drawn with one procedural shader (stepped light, window patterns per building era, storefronts, lit windows) so there are no building textures to download. Six palettes re-ink the whole scene, one per district.

**Bridges** (`src/world/bridges.js`). Each is a short spec (crossing point, heading, spans, heights, tower type) turned into two things kept in step: meshes for the eye, and prisms in the city's collision grid for the hero. Towers are face profiles (a pier with two pointed arches; two legs and an arched portal) extruded through their depth, so the openings are real. Decks and approach ramps are slabs; the ramps are *sloped* prisms, the one extension the collision code needed (`topAt` in `citydata.js`: a prism's top can be a tilted plane), because the ground controller walks flat tops and would hop up a staircase. The ramps find their own way down: the real length if the corridor is clear, a steeper one if a building is in the way, a wall to run up if neither fits. Bridges turn solid only after the open city has been laid out, so parcels and jobs sit exactly where they did before.

**Monuments** (`src/world/monuments.js`) use the same builder for the things a flat-roofed survey leaves out: crowns, spires, domes, an arch, a lighthouse. Each is a few lines placed on the roof found at a real coordinate, and solid like the bridges.

**Rooftop furniture is solid.** Tanks, bulkheads, plant, decks and skylights join the collision grid with their tile and leave with it. Low things are stepped onto, tall ones are walls to run up, and all of it gives lines something to bite on a roof.

**People and cars come in two weights.** A pedestrian is about 1,100 triangles and a car about 2,000, twice that with their ink outlines: they were the heaviest things in the frame. Beyond 50 m a person is a 370-triangle version of the same figure with no outline; beyond 95 m a car drops its outline. That pays for half as many cars again and a quarter more people, with the frame lighter than before.

**Trees.** Beyond about ninety metres a tree is a four-triangle card. Nearer, it is one of three modelled habits (a trunk and four or five lumpy lobes), drawn as three instanced meshes that are refilled as the camera moves; card and model swap through complementary halftone screens, so nothing pops. Forty to sixty modelled trees stand around the camera in a tree-lined street, some 20k triangles.

Budget measured with `tools/test/visual.js` while swinging over Bryant Park: about 180 draw calls and 450k triangles (the open world's markers, linework, street furniture and trees included). Park and street trees are four-triangle cards, so the parks no longer dominate the count; far linework and far tree and prop batches are skipped each frame.

## Art direction: the screen-printed travel poster

The whole game is drawn as an Art Deco travel poster for New York. It fits the fiction (a courier collecting postcards of real landmarks), it fits the city (the skyline people picture is a Deco skyline), and flat ink reads clearly at speed on a small screen while costing almost nothing to render.

**Rules**

1. **Each district is one print.** A palette is about a dozen flat inks with fixed roles (`TIMES` in `src/world/sky.js`): three sky bands, a sun or moon disc, three building tones (sunlit, glancing, shadow), a deepest ink, one accent, a haze ink and the ground inks. Nothing in the world uses a colour outside its district's palette.
2. **Light is stepped, never smooth.** A wall is one of three inks depending on which way it faces. Roofs take the lightest ink so every block has a clean top edge.
3. **Distance is layers.** Each building takes a single haze step from the distance of its footprint, so the skyline stacks up like cut paper instead of fading through fog.
4. **One accent per print.** Lit windows, lamp light and highlights share the accent ink. After dark it carries the image.
5. **Halftone only where a print would use it:** the edges between sky bands. Flat everywhere else, with a faint paper grain over the whole frame.
6. **Figures are silhouettes.** (Pedestrians are lit as whole figures: one plane through the body splits light from shade, so a shirt is one colour on each side and a swinging arm never flickers between two.) Toon-shaded in two inks with a screen-space outline: the hero in ink (paper-coloured at night), anything hostile in vermilion. Gameplay objects use five fixed spot inks that never change with the district (`INK` in `src/core/toon.js`): paper, ink, vermilion, gold and teal.
7. **The interface is the same poster.** Paper panels, navy ink, hard offset shadows like a mis-registered layer, a geometric display face (Zerove), a Deco stencil for labels (Operation Napalm), and one family of line glyphs (`src/ui/icons.js`). No emoji, no glow, no soft shadows.
8. **Everything is outlined.** Roof edges and building corners get a line of constant screen width in the deepest ink (`src/world/inklines.js`), taking their building's haze step and thinning to nothing in the far layers. Figures, cars, carts, rings, pickups and signals get the screen-space inverted-hull outline. The shoreline and park edges are inked too.
9. **No empty fields.** Anything that can fill the lower half of the screen carries a pattern: roofs have tar seams and gravel, lawns have mown stripes and stipple, water has wave dashes, pavements are scored. Props (water tanks, bulkheads, air-handling units, masts) break up big roofs; street furniture is placed from the real map.
10. **Motion is drawn, not blurred.** Speed is paper streaks with ink edges that hug the screen edges (gold at Flow x3, red at x5); a line biting is a paper star; a landing is an ink ring, a hard one a starburst crack; a perfect release, a summit or a gold medal is a print misregistration (the ink layers jump apart for a quarter of a second). There is no motion blur and no bloom.
11. **Markers are printed objects.** Jobs, stations and summits are striped poles with a shaped topper and a ring on the ground, in the spot inks, never translucent light beams. The topper's shape carries the meaning (diamond job, triangle summit, ring station, square postcard, circle person), so no one has to tell the inks apart; the minimap and map use the same shapes.
12. **Materials are real, the light is the print's.** Each building has a real-world material colour (brick, limestone, cast iron, glass), and the shader grades it into the time of day: the light band sets its value and the print's inks set its mood, with neutral materials taking more of the ink so golden hour stays golden. Variety comes from the material, not from confetti colours.
13. **The street is drawn the way it is used.** Pavements frame the asphalt, lots and courtyards sit a step darker, markings stop where a crossing street begins, and nothing that is above or below the street (bridges, ramps, decks) is laid flat on it.
14. **People and props never pop.** Pedestrians arrive out of view or far off and dissolve in through the halftone screen; far props fade with the haze.
15. **Show, don't tell.** While you roam the game does not announce things in sentences. Health appears when you are hurt, tips when they change, the score only during jobs and shifts. Something found is a *chip* (one glyph and a count, gone in two and a half seconds); where you are and how much of it you have found is the *plate* at the bottom, which jumps when a neighbourhood is new and takes a different ink when it is complete; a prompt is a name and a bar that fills, below the hero, never across him. If the world can say it (the line changes colour, a helped stranger jumps for joy, the tips counter shakes its head at a hot dog you cannot afford, the hero looks toward a parcel on a roof), nothing is written at all. Full message cards are kept for what has to be said in words: a save that failed. A job's one-line brief is shown the first time that kind of job is ever taken.

| District | Print | Mood |
| --- | --- | --- |
| Financial District | Brass Hour | apricot and plum under a teal sky |
| Downtown Loop | Harbor Blue | cream buildings, salmon shade, bright blue |
| Chelsea & Flatiron | Mint Morning | mint sky, cream and peach |
| Midtown | Marquee | violet and magenta with gold windows |
| Uptown | Slate & Signal | greys with taxi-yellow accents over the park |
| Harlem & The Heights | Midnight Edition | indigo on indigo, gold windows, paper-cut hero |

Adding a district means adding one palette; adding an object means picking from the spot inks; adding a screen means paper, ink and a glyph.

## What is deliberately left for later

More call types and enemy archetypes, bridges and the other boroughs, terrain elevation, interiors, a rideable subway, authored story beats, cloud saves (a backup code covers moving devices for now) and leaderboards. The code is organised so each of these is additive (see "Extending it" in the README).
