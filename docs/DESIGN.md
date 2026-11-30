# Skyhook NYC — design

## Goal

Make swinging through a real New York feel great with one thumb on a phone held upright, and wrap it in a run-based structure with enough build variety that the tenth shift plays differently from the first.

The reference points were the traversal of open-city web-swinging games, and the run / draft / meta-progression shape of current mobile roguelites (Dicero!: every fight feeds a build of stacking skills; Lumi Master: a large collection where everything you find has a use, two-tap actions, portrait play).

## Pillars

1. **Honest swinging.** Lines attach to real buildings. No anchor in reach, no swing. That single rule makes the city itself the level design: avenues are highways, low-rise blocks force wall-runs and boosts, parks are a hazard you plan around.
2. **One thumb.** Hold, drag, flick, tap. No virtual buttons. Everything contextual hangs off those four gestures.
3. **Short runs, long builds.** A shift is 4–7 calls and a boss, about 6–12 minutes. Each success offers one of three mods. Mods stack, combine, and unlock into the pool gradually.
4. **The map is the collection.** Postcards are real landmarks at their real coordinates. Collecting them teaches the actual city and pays out permanent perks.

## Core loop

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

- A fan of raycasts ahead/above picks a real attachment point. The rope is drawn to that point.
- The pendulum itself pivots in the *plane of travel* above the street. A pure pendulum on a side anchor drags you into the building you attached to; this keeps you in the canyon while still looking physically anchored.
- When the line first goes taut, speed is redirected along the arc instead of discarded. Dives therefore convert into swing speed.
- The rope shortens automatically so the bottom of the arc clears whatever is below.
- Releases add a kick; a release while rising at a good angle is a PERFECT with a larger kick.
- Head-on wall hits become wall-runs; glancing hits slide and keep speed.
- Speed is soft-capped by drag above ~36 m/s so a canyon 30 m wide stays controllable.

Numbers live at the top of `src/player/player.js` (`BASE_STATS`, gravity) and are all modifiable by gear and mods.

## World

Pipeline (`tools/build_city.py`): NYC Open Data → local metric projection → rotate 29° → simplify → quantise → 256 m tiles in one 1.8 MB binary. Towers over 60 m live in an always-loaded skyline mesh; everything else streams around the player. Buildings are drawn with one procedural shader (windows, storefronts, glass reflection, lit windows at night) so there are no building textures to download. Six time-of-day presets recolour the whole scene and give each district a mood.

Budget measured in Midtown at phone resolution: about 40 draw calls and 110k triangles, tiles build in under a millisecond.

## What 1.0 deliberately leaves for later

More call types and enemy archetypes, bridges and the other boroughs, terrain elevation, pedestrians, authored story beats, cloud saves and leaderboards. The code is organised so each of these is additive (see "Extending it" in the README).
