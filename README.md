# Skyhook NYC

A one-thumb, portrait, 3D tether-swinging open-world game set in a **real, to-scale Manhattan**. Installable as a PWA, built with three.js, no build step.

You are a rooftop courier with a pair of tether reels, and Halcyon's delivery drones have taken the city's trade. Hold to fire a line at a real building and swing; let go on the upswing; run up skyscrapers; dive off them.

**The game is the dispatch shift.** Four minutes on one district's order board, racing Halcyon's drones to the door. Two orders are up at a time, as a rule a quick one for a little and a big one for a lot, and a drone waits over each; take the package and it goes too, down the same streets, in the same air. The sign counts the seconds you are ahead or behind, a boost aimed at the drone knocks it back, once a race and by more the nearer the door, and first to the door is paid. Get ahead and it comes back at you: it pulls up alongside and cuts across in front, and a flick at the last moment sends it wide. Every package wants something on the way (tricks with a parcel, dives with hot food, perfect releases with a coffee, glass that must never land) and pays up to half as much again for it. The bag holds two, and two at once pay far more. Every win in a row pays better and brings quicker drones, and a race lost costs half of that. A red drone is a bet: beat it for double, lose and the sum on its sign comes out of your pay, with your odds from how your last races were flown beside it. Near the door, a press throws a line right at it: round a corner, over a roof or straight up a tower if that is where it is. The last minute pays more, and then comes the last call, of your choosing: an ordinary drone for three times the pay, or their quickest for four. Halcyon's city is grey: every delivery brings the blocks round its door back in colour, and counts toward the district for good. Make enough and its flagship races you for it; win, and the district is free, all of its colour comes back and a new courier joins the crew with their own way of moving. Keep delivering there and the flagship comes back for a rematch: every one you win is a rank, with better pay, new mods and another rule for the district, which you pick. Past the fifth each one wins a handicap: switch any of them on before a shift, and it pays more for as long as it is on. From the sixth on, what you pick is something harder.

**The open city is for scouting.** The whole island is open from the first minute: 38 real neighbourhoods, 132 street jobs, 15 courses (six of them Summit Runs over the tallest towers), 119 subway stations to ride between, 76 landmark postcards. The crowns, lines and climbs you find there are pinned on the dispatch map for your shifts, and its courses are route training for them.

> **About the brief.** The request was for a "Spider-Man PS4 style" game. Skyhook is an original game in that genre: the same kind of physically anchored swinging and open-city traversal, with its own hero, world fiction, name and look. It does not use Marvel's character, suit, names or art.

## The look

The city, the people in it and the interface are drawn by one hand, by a few rules that are kept to everywhere: flat colour in two values, sun and shade; soft air between near and far; a thin line on near edges and nowhere else.

- **The hour sets the palette.** Morning, midday, a low gold sun, sunset, cloud and night, each about sixteen inks; each district leans them its own way. Buildings keep their real materials, graded into the light.
- **Depth is air.** Every step back loses contrast, detail and line, until the skyline is part of the sky. All 45,000 buildings are there, however far off.
- **The courier reads first.** The brightest thing in the frame and the only one with a heavy line, at 3:1 or better against the city at every hour.
- **Coral is Halcyon.** Its drones, its flagships, its markers and the banners it hangs over the districts it holds, and nothing else in the city.
- **Held and free.** A district Halcyon holds is the same picture with the colour drained out of it. Every delivery brings it back round one door; beating the flagship brings it all back in a wave from where you stand.
- **Timing.** The hero flows at the full frame rate and holds a pose dead on the accents (a trick landing, the line biting, a hard landing, a hit). Tricks wind up, whip round and fling open into a held shape, trailed by after-images. A perfect release eases the world into a beat of slow motion. The camera and the body ride springs, so nothing lurches.
- **The city is loud, the interface is quiet.** Near-black signs, white type and one yellow, in the same lettering as the words in the world. In play there is a clock, the pay and one sign saying where to go; everything else appears only while it matters. The hub is three tabs (Play, Courier, City) with one main button, and everything else is in Settings. A shift ends on a report with frames from its best moments.
- **What makes a district itself is what is there.** Its buildings and shop signs, what people wear, two or three sets of things to find, a rival who races you through rings (beat them for their tool and their ink, which colours your line), and a flagship with a shape and a set of notices of its own. Every quarter of a set pays a milestone; a finished main set can be read. **The Broadway Line** is a 21.7 km delivery up the real Broadway, from the Battery to Inwood, through all six.

The rules are written down in [`docs/DESIGN.md`](docs/DESIGN.md#art-direction-one-look) so new content stays on-style.

![The Play tab, a delivery, the last seconds of a shift, and the shift report](docs/img/look.jpg)

## Play it

It is a static site. Serve the repo root over HTTP and open it:

```bash
python3 -m http.server 8080        # then open http://localhost:8080
```

**On an iPhone:** host it on any HTTPS static host (GitHub Pages works: see below), open the URL in Safari, then Share → **Add to Home Screen**. It launches fullscreen in portrait and plays offline after the first load. Since iOS 26 an app on the home screen can be handed a window a status bar short of the screen, with the strip at the bottom ([WebKit bug 313800](https://bugs.webkit.org/show_bug.cgi?id=313800)). WebKit keeps the window that short only while the page is no taller than it, so the game makes its page as tall as the screen and WebKit grows the window to fit, within a second of launch; the game then re-measures and fills the screen to its bottom edge. If a window ever stays short, the strip shows the page's ink and the HUD moves down to the window's edge (`src/core/viewport.js`). No need to add the icon again: the page is read afresh at every launch.

**GitHub Pages:** `.github/workflows/pages.yml` publishes the repo root. In the repository settings choose *Pages → Build and deployment → Source: GitHub Actions*; it then deploys on every push to `main` (or run it by hand from the Actions tab). The unit, whole-shift and offline tests run first, and a build that fails them is not published.

### Controls

| Gesture | Action |
| --- | --- |
| **Hold** | Swing in the air · walk, building to a sprint, on the ground · run up a wall |
| **Drag sideways** | Steer (the stick appears wherever your thumb lands) |
| **Release on the upswing** | PERFECT release: extra speed and Flow |
| **Flick up** | Air boost · jump from ground or wall |
| **Flick down** | Drop straight down onto a pin (hold on the way down to catch a line for a speed burst) · on the ground, a power slide (jump out of it for a long jump) |
| **Swipe sideways** (in the air, quick stroke and lift) | A trick: a corkscrew that way, a switch flip the other way (swiped off a line, it lets go into the trick). Chain them, then catch a line, a wall or the ground to bank the chain; land mid-whip and you bail |
| **Tap** | Zip to a ledge (the line flies out, hauls you up and over onto the roof; tap again as its mark goes gold and you launch off it, faster and higher, the way you steer; a thumb left down launches too, untimed) · with no ledge about, a short pull forward on a line · on the ground, jump · just before touching down, roll out of the landing with your speed (it saves a fragile package too) · on a washing line, hop off |
| **Swipe or flick on the way up a zip** | Heard: a swipe launches you off the ledge into the trick, a flick up launches, a flick down lets go and dives |
| **Drag up / down on a held line** | Reel in (a tighter, faster arc) / let out (lower, down to cab-roof height) |
| **Steer toward a marked corner** (holding, at speed) | Corner whip: your line goes onto the corner and slings you round it onto the cross street |
| **Drag down on a wall** | Cling where you are · then swipe to kick off that way |
| **Press as you land on an awning** | Sink into it for a higher bounce |

The city's own surfaces are things to move on: ride the sag of a washing line, bounce off awnings and canopies, run up scaffolds and fire escapes like ladders, catch a crane's jib (it slews round with you) or a spire's tip (it whips you round), stand on a crown, skim bus and cab roofs. Perfect releases back to back build a tempo that adds your own beat over the music.

You don't have to remember any of this: when a move can be made, a sign over the hero shows the gesture for it (and, while you are learning it, its name), and the corner or ledge it goes to is marked. The signs fade once you know a move; Settings → Comfort → *Move cues* keeps them on or turns them off.

On the ground a hold never fires a line by itself: tap (or flick up) to jump, then hold. The one exception is a committed sprint off a roof edge, which carries straight into a swing. A short press is a single careful step; pull the thumb down while holding to stay at a walk. Kerbs and steps are stepped up without a jump, and low walls are vaulted at a run.

### A shift

| On screen | What it is |
| --- | --- |
| **The clock and the number beside it** | The time left, and what the shift has paid so far, in tips: pay is the score. Tricks, chains and perfect releases feed Flow instead, and Flow raises the tips. |
| **Gold pin** | A pickup. Swing through its column (no need to land) to take the package. |
| **Teal pin** | Where a package in your bag goes. |
| **The sign at the top** | The order you are on: the cross streets, an arrow pointing the way, how far, what the package asks for and how much of its bonus you have. Once you have it, the number on the right is the race: seconds ahead of the drone (teal) or behind it (red). The line under it is the way to the door: yellow is you, red is the drone. Settings → Comfort → *Finding the address* puts a full arrow over the city instead. |
| **A price over a pin** | An order you could take: what it pays, and what it is. Fly at it and it is the one you are going for. A red price is an ace. |
| **The small signs under it** | The other orders: what each pays (or adds, on top of the one in your bag), which way and how far. One framed in teal is on your way; once its pin is in view the same is said there. Tap one to go for it instead. |
| **A door in a ring** | You are near enough to a pin to throw your line at it. Press, and you are there. |
| **The drone** | Halcyon. Boost at it (the number on it is the seconds it would lose) and it is knocked back: by two early in a race and up to six near the door, half that unless you are close (the ring on it closes, and turns yellow), once a race; brushing past does nothing. *It loses 2 s, you 10% pay* means it can be done a second time, for some of your Flow (and of your pay with it). |
| **Flick clear** | You are winning, and the drone has come up beside you, glowing, to cut across in front. Flick any way (boost, dive or trick) and it goes wide and loses a second, or two and a half if you leave it until the ring on it turns yellow. Do nothing and it makes up two. |
| **A red drone** | It is an ace, and a bet, for the sum on its sign (*±258*): beat it for double, or lose that much of what the shift has made. |
| **The flame and its number** | Wins in a row, and what they multiply your pay by: ×1.4 at four, ×2.4 at eight, ×3.8 at twelve, ×5.6 at sixteen. Every one brings quicker drones. A win by eight seconds or more counts as two, by twelve as three; a loss halves it, and so does closing the game in a race you are losing. It carries over to your next shift. |
| **Priority order / Payroll drone / Signal lost** | The shift's surprises, two of the three every time: an order that pays triple, a gold drone full of tips to chase down, or seven seconds with every Halcyon drone stuck. |
| **» Tailwind / « Headwind** | You are low in a one-way street: the wind blows the way its traffic runs, steady and strongest down the avenues. Above the roofs you are out of it. |
| **GRIDLOCK** | On foot in the street during a shift you wade at half speed: a fall costs seconds. |

The very first shift of a save is a short lesson over a city in full colour; then Halcyon comes, the colour drains, and the first order is how you start to take it back. From the second on you pack one mod of three before you set off (after a few shifts a second of them can be had for tips, a share of your best shift there), and more drafts come with your first, third, fifth and eighth deliveries. One of the three always goes with a mod you hold, and says which. When the clock runs out the board closes, what is in the bag goes out in overtime, and then the last call comes up: one of two, three times the pay or a longer shot for four. The report shows the pay, how each race went, the streak you carry on with and how many deliveries the district still needs.

### Things to do in the city

| Look for | What it is |
| --- | --- |
| **Teal diamond marker on a street corner** | A job. Stand on the marker and hold still to start it: deliveries, ring runs (through the start gate on the street and up), signal sweeps, pursuits (swing through the thief three times), tower climbs. Each pays a bronze, silver or gold medal against its target times (shown on the marker), and can be replayed for a better one. |
| **Mint ring marker at street level** | A subway station. Pass it once and you can fast travel to it from the map. |
| **Gold square marker on a landmark** | A postcard. Touch the landmark to add it to your City tab. |
| **A yellow cab or a bus** | Land on its roof and ride it (the driver honks). Jump off and you keep its speed. |
| **A course on the job list** | *Laundry Day* (ride six washing lines in the Lower East Side), the *Crown Tour* (stand on five Midtown crowns), *Awning Alley* (five awnings down a block, never touching the street), six *sky routes* from square to square without touching the street and six *Summit Runs* (stand on four of a district's tallest roofs in turn, under gold triangles). A pale printed ghost races you with your best run. |
| **Crowns, washing lines, climbs, crane cabs** | Hidden perches and shortcuts: each goes on your map once found. A long chain that ends on a crown at golden hour or sunset becomes a cover in the City tab. |
| **The minimap** | Tap it for the full city map: pan, pinch, tap anything to pin a waypoint or ride the subway. |

Markers differ by shape as well as ink (diamond, ring, square), on the street, the minimap and the map; a Summit Run's roofs carry gold triangles while you run it. Every quarter of a collection found pays a milestone bonus.

The city keeps its own clock: a full day passes in about thirteen minutes of play, and each hour re-inks the skyline.

Desktop testing: `Space` hold, `A`/`D` steer, `W` boost, `S` dive, `E` tap, `Q`/`R` trick left/right (mouse works as a thumb).

## What is in it

- **Manhattan from open data.** 45,171 real building footprints extruded to their surveyed roof heights, 12,779 named street segments, 277 parks and the real shoreline, all from NYC Open Data. Street names in the HUD are the real ones under you. The grid is rotated 29° so avenues run straight up a portrait screen.
- **A city with character.** Every building takes a material from its era, height and neighbourhood: painted cast iron and arched lofts in SoHo, brownstone rows in Harlem and the Village, limestone and buff brick towers in Midtown, white glazed brick and glass from later decades. What each building is comes from its tax lot: fire escapes on the walk-ups and tenements that have them, water tanks on the older mid-rises, window units in the older flats, the real floor height; the ground floors carry the storefronts the city's registry lists, each the kind of shop really there, with its sign, window and awning; roofs are tar, silver, gravel or green. The buildings are built up, not painted on: parapets with copings and cornices on a moulded profile, windows and shopfronts set back in the wall, and near the camera modelled fire escapes, window units, awnings, stoops, bay windows, balconies, cornice brackets and rooftop plant, placed where the facade paints them further out. And the city is lived in and worked on: lintels, hoods, pediments and quoins by era; sashes, window guards and window boxes; the bare party walls a taller building shows above its neighbour, with the ghost of the one that once stood there; plants, chairs and bikes on the fire-escape landings and washing across the back yards; areaways, cellar doors, standpipes and canopies on the street front; scaffolds over the city's sidewalk sheds and cranes over its vacant lots; dishes, aerials and roof decks on the low roofs, and a crown, pyramid, penthouse, spire or mast on every tall tower, floodlit at night. Only streets at street level are drawn (no bridges or ramps lying on the ground), with sidewalks, junction-aware markings and crossings.
- **The street as the city lists it.** About 90,000 pieces of street furniture stand where the city's own inventories put them: 12,000 hydrants, 6,000 signal poles on the junctions that really have signals, 540 subway stairs, 2,000 bus stops and 730 shelters, newsstands, kiosks, litter baskets, pay stations, benches, 10,000 bike racks, the bike-share docks in the parking lane, café tables outside the restaurants licensed for them, dining sheds, and 2,100 buildings wrapped in the sidewalk sheds of their real permits. Crowds gather where the blocks are busy (Midtown, SoHo, the hubs) and thin out on the quiet ones, and wait at the bus stops, subway stairs and newsstands; the buses keep to the real bus streets and pull in at the real stops.
- **A planned ground.** Everything between the buildings is surveyed and laid out on purpose rather than scattered: 32 kinds of ground (lawns, woods, gardens, courts, ball fields, tracks, plazas, piers, paths, back gardens, courtyards and more), each drawn with its own markings in the place's own frame; 147,000 trees (the census street trees by species, plus allées, groves and woods in the parks); and about 59,000 modelled pieces of furniture placed by rule: lamps and benches along the paths, railings and lamps on the waterfront, fences round courts and playgrounds, planters round plazas, headstones in rows. See "The ground plan" in [`docs/DESIGN.md`](docs/DESIGN.md).
- **Street life.** About 130 pedestrians in four builds and many outfits, who arrive out of view and dissolve in; Times Square's stacked billboards, neon blade signs over the bars, pharmacies, laundromats, hotels and theatres the city lists, painted wall ads, graffiti and wheat-pasted bills, steaming Con Ed stacks on the avenues and pigeons that scatter when you land among them. In a district Halcyon holds, its grey billboards hang on the towers (six to a district).
- **Movement.** Tethers attach to real geometry (no sky hooks) on an elastic line with real pendulum weight; wall-running, vaulting, dives, air boosts, ledge zips. There is no health: a knock (a splash, a clip) costs the trick chain, Flow and whatever the package can take. Camera, sound and haptics are all driven by the load on the line. The hero's body follows through: clips blend from whatever weight they have, a trick's shape opens while the turn is still going, the turn spins about the body's real centre of mass, the head looks where the hero is going, and on a line the legs trail and swing through. On the ground: a walk that builds to a sprint and carves its turns, power slides, long jumps, step-ups and mantles.
- **Tricks.** Swipe in the air for corkscrews (doubles, triples), switch flips and each crew member's own signature move; perfect releases, dashes and drops join the chain, and catching anything banks it, multiplied by its length.
- **The city as a playground.** Washing lines to ride, awnings to bounce on, scaffolds and fire escapes to run up, crane jibs that slew round with you, spires to whip round, crowns to stand on, corner whips onto the cross street, reeling, wall clings and kicks, rolls, skims over the traffic and a tempo that builds over the music. The city answers: pigeons going up off ledges and water tanks, washing flapping in your wake, people stopping to film you, cabs honking, wind down the avenues, steam stacks that lift you, and showers that make the walls slick. Named courses with ghosts of your best run.
- **Dispatch.** Four-minute shifts racing Halcyon's drones door to door: thirteen packages that each ask for something on the way, a bag of two (three with Nico) for stacking, a streak that carries from shift to shift, aces to bet on, one-way wind lanes, street gridlock, a last minute and a last call, two surprises a shift. The drone flies beside you through the real streets, and the sign at the top says who is ahead and by how many seconds. Each district has a rule of its own (doors on the roofs, jammed streets, orders worth less every second until you take them, storms and gales), a package of its own on its board (theatre tickets that must beat the curtain, a wet canvas, a pizza, a sealed bid, a bouquet, a cat), and two packages that suit each other make a combo in the bag (Lift, Padded, Pair). Every order carries a note from its customer, and twelve regulars, two to a district, come back shift after shift with a story told a line at a time; the last line waits until their district is free, and comes with a keepsake.
- **The campaign.** Six districts held by Halcyon. Every delivery counts toward its district for good; at ten in the first (twenty-four in the last) its flagship races you, first to three of five stops or four of seven, each flagship by a rule of its own (a straight race, tall roofs only, jammed streets, a flagship that speeds up, a storm in the dark, and all of it at once), and each can be knocked back once a stop; beat it and the district is free: its colour comes back in a wave from where you stand, the Halcyon billboards peel off, the crowd cheers, the next district opens, a recruit waits on a nearby roof and joins with one movement perk, and the district's route tool goes in the kit for good (a mid-air jump, a longer line for sky drops on the supertalls, grip to work in the rain, a second air boost, a wingsuit, a faster winch). Free two and Halcyon starts coming back: a **raid** spreads grey stains over a district you had won, one more for every shift you work elsewhere. It never takes the district; deliveries there wash the stains out at a quarter more pay, and clearing the last one pays a bonus. A free district can be worked for ever: every twelve deliveries its flagship is back for a rematch, and each one won is a rank.
- **Builds.** 21 mods in four families (swing, flow, package and route), one packed before a shift and the rest drafted during it, several of which change its rules (stacked orders worth far more and single ones less, nothing for your Flow until it is full, forty seconds off the clock for a third more pay), half of them won with districts and in rematches; six route tools in the kit, one for each district freed, always on (no levels, slots or upgrades); and one **charm** to wear, which gives something and takes something (six of them: from the regulars, or for tips).
- **Collection.** 76 real landmarks to find as postcards, kept on a page per district in the City tab; a crew of eight couriers in hoodies, each with a knack and a signature trick; nine lines to swing on (bakery twine, a six-dog leash, holo foil...).
- **The open city.** One continuous Manhattan with a persistent position, wallet and clock. 38 neighbourhoods (the city's own Neighborhood Tabulation Areas), 119 subway station complexes with their real names and lines, 132 repeatable jobs and 15 courses with medals, walking crowds that react to you, cabs you can ride, a day and night cycle, and a full map with waypoints and fast travel. Everything is placed deterministically from the real map, so every player's city is the same.
- **Modes.** Dispatch shifts (wet ones where the rain is) and showdowns, a seeded Daily Shift, and the open city.
- **Sharing.** The shift report's *Share* makes a picture of the shift on the phone (its best frame, the pay, a square for how each order went) and hands it to the phone's own share sheet with the same in text; where there is none it saves the picture and copies the text (`src/ui/sharecard.js`).
- **PWA.** Manifest, icons, safe-area aware portrait UI, adaptive resolution. Each build is cached as one consistent, hash-checked set, so it plays offline and a bad deploy can never replace a working one; new builds are offered in the hub, never forced mid-shift.
- **Comfort.** Move cues that fade as you learn (or always on, or off), reduced camera motion (follows the device setting), steering sensitivity, a left-handed layout, a 30 fps battery mode, replayable training, 44 px touch targets, and a backup code to move progress between devices.
- **Sound.** Music rotates through the open city with quiet stretches between tracks (calmer at night) and swells when you take a job; a traffic bed and distant horns follow your height above the street. Each district's shift has its own take on the music (track, speed, a filtered colour, the key of the perfect-release stab), and the mix opens up as the multiplier climbs.

Design rationale and tuning numbers are in [`docs/DESIGN.md`](docs/DESIGN.md). The research behind the hero's motion, and what is next for it, is in [`docs/ANIMATION.md`](docs/ANIMATION.md). Asset sources and licences are in [`CREDITS.md`](CREDITS.md).

## Project layout

```
index.html, sw.js, manifest.webmanifest
css/style.css               all UI styling
src/main.js                 boot + loading screen
src/core/util.js            math, seeded RNG, event emitter
src/core/toon.js            toon materials, ink outlines, the fixed spot inks
src/core/haptics.js         touch feedback (Android vibrate, iOS switch tick)
src/core/viewport.js        the window's size, and the strip below it when iOS hands a home-screen app a short one
src/world/                  the city
  citydata.js               parses city.bin; raycast / collision / height queries
  cityrender.js             tile streaming, skyline mesh, cornices, the facade shader (materials, windows, fire escapes, shopfronts)
  buildinglook.js           what each building is made of: material, trim, window style, floors, features, by era, height and neighbourhood
  ground.js                 land, rivers, parks, roads, trees, far shores
  groundplan.js             reads ground.bin: the surveyed land use, trees, furniture and fence runs, per 512 m tile
  landuse.js                draws the land use: one shader for all 32 kinds (courts, fields, plazas, piers, paths, yards…)
  furniture.js              the modelled street and park furniture (props.glb kits) and procedural fences, streamed by distance
  streets.js                street graph, names, spatial lookup
  traffic.js                instanced cars on the street graph (re-inked by part: paint, glass, tyres; cabs always gold)
  crowd.js                  pedestrians in four builds on the pavements (dissolving in and out)
  streetlife.js             Times Square billboards, neon blade signs, wall art, steam stacks, pigeons in the street and on ledges and tanks (they scatter as a flock)
  surfaces.js               the city read as a playground: washing-line rails, awning pads, scaffold and fire-escape climbs, crowns and cabs to perch on, crane jibs and spires, derived from the modelled parts
  cityfx.js                 the reactive city: avenue wind with paper and streaks, steam lifts from the vents, passing rain
  ticker.js                 things drifting down: ticker tape in the Financial District's canyons, leaves uptown
  wallart.js                the wall-art atlas painted at load: ads for invented brands, graffiti pieces, wheat-pasted bills
  adverts.js                the eight adverts on the screens round Times Square
  inklines.js               the ink linework: roof edges, building corners, shoreline and park edges
  fixtures.js               the street furniture from street.bin: every kind, both levels of detail, in two batched draw calls
  archparts.js              the modelled facade and roof parts (arch.glb): fire escapes and what stands on them, window units, awnings, canopies, stoops, areaways, bays, balconies, brackets, rooftop plant, washing lines, scaffolds, tower tops and cranes, laid out from each building, and the landmarks' own pieces (landmarks.glb) where world.json places them, all drawn in two batched draw calls
  streetdata.js             reads street.bin: the fixtures tile by tile, the activity grid, the bus streets
  boats.js                  the Staten Island ferry, tour boats and tugs on the rivers
  sky.js                    district palettes (the art direction), sky dome, shared ink shader code
  media.js                  the six districts: how each leans the light, its wardrobe, sets and rival, the district map built from the neighbourhood outlines, quiet ground; the districts Halcyon holds and the wave that frees them
  signs.js                  Chinatown's shop signs: the bilingual signboard atlas and the facade shader's lookup
  billboards.js             Halcyon's coral boards and banners over a held district, peeled off by the liberation wave
src/player/                 player.js (the movement state machine), physics.js (its constants), move_swing / move_ground / move_wall / move_tricks / move_reach / move_surface.js (each mode's update, mixed into Player; move_surface is the city's surfaces: rails, awnings, climbs, perches, jibs, whips, skims), avatar.js (the crew member being played, clip choice, inked line), motion.js (dead blending, springs and IK on top of the clips), crew.js (the roster), crewlook.js (their paint), camera.js, input.js
  motionfx.js               speed lines, landing rings and cracks, the line-bite star, and the final pass every frame is drawn through
  heldpass.js               held ground: each pixel put back in the world, and the colour drained where Halcyon holds it
src/game/
  game.js                   state machine: hub ↔ shift ↔ draft ↔ summary
  run.js                    one shift: Flow, pay, strikes, rewards, gridlock; also runs single jobs in the open city
  dispatch.js               the order board, the bag and the drone races   ← the race's tuning (DRONE, HEAT, ACE...) is here
  racer.js                  a drone in the air: its clock, its margin, and where it flies
  approach.js               what a building in front of the door is worth in seconds, for the drone's clock and the number on the sign
  packages.js               the packages, each district's own, the bag's combos, and how each changes the swing   ← data table
  customers.js              customers' notes and the regulars' stories   ← data table
  recruits.js               the recruit waiting on a roof after a district is freed
  campaign.js               market share per district, the showdown, freeing, recruits, the colour deliveries leave, raids
  showdown.js               a district's flagship: the face-off, then head to head over a run of stops
  openworld.js              the open city: what exists, what is nearby, discovery, jobs, the summits, clock   ← add activities here
  calls.js                  the open city's job types   ← add new ones here
  portfolio.js              each district's sets of things to find (Downtown: zine, flyers; FiDi: bonds, parade plaques; Chelsea: artist's proofs, opening invitations; Midtown: a sign's letters, show cards; Uptown: pressed leaves, bird sketches; Harlem: linocut blocks, record labels, bird plates), placed by neighbourhood; the object each main set makes
  bench.js                  the performance test: a hands-off flight down Broadway and its report
  rival.js                  each district's rival and their ring race (PASTE, BURIN, PROOF, HEADLINER, FIELD NOTES, SUGAR), with rematches that get faster
  courses.js                the timed courses (Laundry Day, Crown Tour, Awning Alley, the no-ground Sky Routes, the Summit Runs): routes from the surfaces, ghost tapes and the ghost figure
  broadway.js               the Broadway Line: the route traced up the real Broadway, its beacons, legs and splits
  inks.js                   the inks won from rivals: the colour of the courier's line and trail, by choice
  flagships.js              Halcyon's six flagships, a body each, built in code
  boards.js                 the notices a flagship is hung with, one for every stop of the race
  entities.js               drones, flagships, pickups, rings, waypoint pins, particles
  wake.js                   the way back into a race: a drone in front draws the courier along behind it
  knock.js                  hitting Halcyon's drones: the lock, the boost that homes on it, what a hit does
  mods.js gear.js           in-run mods / the kit's route tools   ← data tables
  keepsakes.js              charms and lines: what the regulars give and tips buy   ← data table
  chapters.js landmarks.js  districts / postcards          ← data tables
  save.js                   localStorage profile + stat builder
src/ui/                     hud.js, dispatchhud.js (the sign: where to, the race, the other orders), playtest.js (the notes a tester copies back: device, frame rate, flagged moments, errors), menus.js (the shell, the Play tab, pause and mod picks) with courier.js, album.js (the City tab), settings.js, report.js and the pieces they share in bits.js, map.js (the city map), sharecard.js (the picture a shift is shared as), letters.js (sound words and title cards in the world), icons.js (the line-glyph family), notice.js (crash / save / graphics notices)
src/audio/audio.js          SFX, music scenes and the open-city rotation, synthesised wind, city bed and horns
assets/                     data (city), models, audio, fonts, icons
tools/                      data + asset pipelines (not needed at runtime); tools/blender = models and animation
vendor/three/               three.js r170 (MIT)
```

## Extending it

Everything content-like is a data table, so most expansions are one entry:

- **New mod:** append to `MODS` in `src/game/mods.js` (`apply(stats, runMods, stacks)`), add its unlock level to `MOD_UNLOCK_LEVEL`.
- **New tool / crew member:** append to `TOOLS` in `gear.js` (and name it as a district's `reward` in `chapters.js`) / `CREW` in `src/player/crew.js` (its knack in `CREW_PERK`).
- **New charm or line:** a row in `CHARMS` or `LINES` in `src/game/keepsakes.js` (a line's pattern is a branch of the rope shader in `src/player/avatar.js`).
- **New package, note or regular:** a package is a row in `PACKAGES` in `packages.js` (a district's own one goes in `DISTRICT_SPECIAL`); customer notes and the regulars' lines are in `src/game/customers.js`.
- **New district:** append to `CHAPTERS` in `chapters.js` (real lat/lon centre, radius, time of day, call pool, boss spec; the flagship's body goes in `CRAFT` in `flagships.js`, its notices in `boards.js`).
- **New landmark:** append to `LANDMARKS` in `landmarks.js` with a real lat/lon; it is placed on the nearest roof automatically.
- **New call type:** add a class in `calls.js` with `prepare / begin / update / cleanup / progress`, register it in `CALLS`, add its key to a district's `pool`. To make it a street job too, add it to `JOB_INFO` and the type list in `_generate()` in `openworld.js`.
- **New collectible or thing to find:** generate its spots in `OpenWorld._generate()`, show and hide it in `_nearby()`, pay it out in `update()` or `onPickup()`, and add a row to `progress()`; the map and the City tab read from there.
- **New enemy:** add a spawn function and behaviour branch in `entities.js`.
- **New palette:** add a print to `TIMES` in `src/world/sky.js` (a dozen inks with fixed roles) and name it in a district's `time`.
- **A district's content:** key each piece by the district's id from `MEDIA` in `src/world/media.js`: its `tone`, `wardrobe`, `ink` and `sets` there, the pieces in `PAGES` (`portfolio.js`), a rival in `RIVALS` (`rival.js`), and its flagship's `NOTICES` and `CROWNS` (`boards.js`).

### Rebuilding the city

```bash
tools/fetch_nyc_data.sh raw            # ~35 MB of raw NYC Open Data into ./raw (git-ignored)
tools/fetch_street_data.sh raw_street  # ~50 MB: PLUTO, the storefront registry, the street inventories, OSM shops (git-ignored)
python3 -I tools/build_city.py raw assets/data raw_street   # buildings + their lot data and storefronts → city.bin, shops.json
python3 -I tools/build_street.py raw_street assets/data     # the street furniture and the activity grid → street.bin
python3 tools/build_places.py raw assets/data    # neighbourhoods + subway stations → places.json
python3 tools/gen_mark.py              # the wordmark, assets/icons/skyhook.svg (needs fonttools, brotli)
python3 tools/gen_sw.py                # refresh the offline precache list
```

`build_city.py` joins every footprint to its tax lot (PLUTO) and decides what the building is from that, not by chance: fire escapes on the pre-war walk-ups and tenements, a water tank on the older buildings of six storeys or more, window units in the older flats, loft windows on the lofts, the window grid at the real floor height. `tools/lots.py` then cuts each street face of the ground floor into spans: the storefronts the city's registry counts on that lot (vacant ones shuttered), each taking the kind of the OpenStreetMap shop or restaurant standing there, lettered with a generic word for that kind (DELI, PHARMACY, NOODLES, never a business's name), and the building's own door (a lobby, an office entrance, a stoop). `build_street.py` stands every hydrant, subway stair, bus stop, shelter, newsstand, kiosk, litter basket, pay station, bench, bike rack, bike-share dock, café licence, dining shed, sidewalk shed and post box the city lists on the kerb of its street, with a signal on the corners of every signalised junction, and writes how busy each 32 m of the island is (storefronts, offices, stations, stops) for the crowds and the traffic. The kind lists must match the game (`tools/test/unit.mjs` checks this).

The ground plan (land use, trees and furniture) is built separately, from the city's planimetric layers, the street tree census and OpenStreetMap:

```bash
tools/fetch_ground_data.sh raw_ground                       # planimetrics, tree census, OSM extracts (git-ignored)
python3 -I tools/build_ground.py raw_ground assets/data     # needs shapely and numpy; ~3 minutes → ground.bin
# the furniture kits (Blender 4.2+ headless): writes assets/models/props.glb, and a preview sheet with a second path
blender -b -P tools/blender/props_kit.py -- assets/models/props.glb
```

The rest of the world's models are built the same way, one script each, all from code at real size (each takes an optional preview directory after the output path):

```bash
blender -b -P tools/blender/vehicles_kit.py -- assets/models/vehicles.glb   # the traffic: taxi to bus
blender -b -P tools/blender/trees_kit.py -- assets/models/trees.glb         # near trees, four crown shapes
blender -b -P tools/blender/street_kit.py -- assets/models/street.glb       # lamp posts, signals, hydrants, subway stairs
blender -b -P tools/blender/furniture_kit.py -- assets/models/furniture.glb # bins, pay stations, bus stops, shelters, newsstands, docks, sheds…
blender -b -P tools/blender/people_kit.py -- assets/models/people.glb       # the four pedestrian builds
blender -b -P tools/blender/roof_kit.py -- assets/models/roof.glb           # the cedar water tower
blender -b -P tools/blender/arch_kit.py -- assets/models/arch.glb           # fire escapes, window units, awnings, stoops, bays, balconies, brackets, roof plant, street front, scaffolds, tower tops, cranes
blender -b -P tools/blender/landmark_kit.py -- assets/models/landmarks.glb # the landmarks' crowns, masts, spires, marquee, facades, the arch, the Oculus and the statue (lm_tops / lm_street / lm_harbour.py)
```

Each kit names its materials `role_<n>`, `tone_<n>` or `ped_<part>_<tone>`, and the game re-inks them by that number, so the colours in Blender are only previews.

`ground.bin`, `city.bin`, `shops.json` and `street.bin` contain data from OpenStreetMap, so they are derived databases under the Open Database Licence: keep the attribution in [`CREDITS.md`](CREDITS.md) and the credits screen if you redistribute it. The builder's rules (what becomes a yard or a courtyard, where lamps and benches go, how far apart) are at the top of each step in `build_ground.py`; the kind, prop and fence lists must match `src/world/groundplan.js` (`tools/test/unit.mjs` checks this).

`build_city.py` is where to add other boroughs (change the `bin` filter and bounds), terrain, or another hand-built landmark (`LANDMARKS`: found by its building id, its setbacks, tapers and stand-ins in metres from its footprint, and where its modelled pieces go). A new piece is a function in one of the `lm_*.py` modules (the kit frame and the tones are at the top of `landmark_kit.py`; the shared geometry helpers are in `kitgeo.py`) and a name in `LANDMARK_PIECES` in `src/world/archparts.js`.

### Swinging animations (Blender)

The hero's swing set is authored in Blender by `tools/blender/make_swing_anims.py`:

| Clip | Use |
| --- | --- |
| `Swing_R`, `Swing_L` | One-arm hang through the arc. Not played in real time: the game scrubs it by position on the arc (line caught → bottom → release). |
| `Swing_Release_Flip` | Tuck and open-out on a PERFECT release (the somersault turn is added in code). |
| `Air_Fall_Loop`, `Dive_Loop` | Freefall between lines; head-first dive. |
| `Zip_Loop`, `Point_Launch` | Hauled along a tight line; springing off a ledge. |
| `Perch_Idle_Loop` | Crouched on a ledge (hub screen, and after standing still on a roof). |
| `Trick_Twist`, `Trick_Tuck`, `Trick_Star`, `Trick_Grab`, `Trick_Lay` | Trick shapes: tight through the whip (twist, tuck, grab), flung open as the turn lands (star, layout), for the corkscrew, the switch flip and the crew's signature moves (the body turn itself is added in code). |

![Contact sheet of the swing, release flip and perch poses](docs/img/swing-animations.jpg)

These are original keyframes. They follow the body mechanics of the genre but use no animation data from any other game. Poses are written in character space (aim a limb along a direction, two-bone IK, bend the spine in degrees) so they are easy to read and retime.

`assets/models/hero.glb` holds the clips alone: every rotation, plus the root and pelvis translations, and no meshes. Start from the rig that `tools/pack_models.mjs` writes (see below):

```bash
# Blender 4.2 LTS or later, including 5.x (https://download.blender.org/), headless
blender -b --python tools/blender/make_swing_anims.py -- assets/models/hero.glb /tmp/hero_raw.glb --preview /tmp/previews
# the packer needs: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
node tools/blender/pack_crew.mjs moves /tmp/hero_raw.glb assets/models/hero.glb
```

`--preview` renders five frames of each clip from two angles with Cycles (CPU, no display needed). To pin a pose in the running game, set `game.avatar.debugClip = { name: 'Swing_R', t: 0.5 }` in the console.

### The crew (Tripo + Blender)

The eight playable couriers (`src/player/crew.js`) are generated models: each was made with [Tripo](https://www.tripo3d.ai/) from an original text prompt (a slim, stylised teenager in a particular hoodie, standing in a T-pose), textured by Tripo, and auto-rigged by it with the Mixamo bone convention. `tools/blender/fit_tripo_crew.py` then seats each one on the game's rig so it plays every clip above:

1. turns the model to face the rig's way, stands it on the floor and scales it so its hips sit at the rig's pelvis height (the clips move the pelvis in absolute units);
2. poses its skeleton into the rig's T-pose (each limb bone turned to point where the matching game bone points) and applies that pose to the mesh;
3. moves the game rig's joints onto the character's joints, keeping every bone's orientation, so a rotation in a clip means the same on every body;
4. renames the skin weights to the game's bones (bones the game rig lacks hand theirs to the nearest ancestor), decimates to 16k triangles and caps the texture at 1024 px.

```bash
blender -b --python tools/blender/fit_tripo_crew.py -- /tmp/hero_raw.glb tobi_rigged.glb /tmp/tobi.glb --preview /tmp/tobi
node tools/blender/pack_crew.mjs crew /tmp/tobi.glb assets/models/crew/tobi.glb      # quantised + meshopt, ~300 KB
blender -b --python tools/blender/crew_portrait.py -- /tmp/tobi.glb /tmp/tobi.png    # the menu badge (then 96 px WebP in assets/icons/crew)
```

Tripo's own exports are meshopt-compressed; decode them first (for example with glTF-Transform's `dequantize` and the meshopt decoder) because Blender's importer does not read `EXT_meshopt_compression`. `--preview` renders the rest pose from four sides and a pose sheet (swing, jog, roll, fall, idle) to check the weights. In the game (`src/player/avatar.js`) a crew member's model is loaded when they are first played, gets its own animation mixer on the shared clips, and is painted by `src/player/crewlook.js`: a few brush strokes over the texture, the buildings' cast shadows, print hatching in the shade and a rim of sky light, with an ink outline set back in depth so the folds of the hoodie do not show it through.

### Rebuilding models

`tools/pack_models.mjs` trims the itch.io source packs into the small GLBs in `assets/models` (needs `@gltf-transform/core|functions|extensions` and `ffmpeg`). It rebuilds `hero.glb` as the plain rig (with its clips but without the swing set), so run the Blender step above afterwards.

### Testing on a phone

[`docs/PLAYTEST.md`](docs/PLAYTEST.md) is the kit for a round of phone playtests: how to get the game onto a phone, a 25-minute session script, what to watch for and what to send back. With `?playtest` in the address a flag button (⚑) sits in the corner: a tap notes the moment (where, what mode, how fast). **Settings → Testing → Copy playtest notes** then gives one block of text with the build, device, settings, progress, frame rate, the session's shifts, the flagged moments and any errors.

For numbers to compare between phones, **Settings → Testing → Run the performance test** (or `?bench` in the address) flies hands-off down Broadway from Times Square to Houston Street for about a minute and then shows a block of text to copy: the device and GPU, settings, frame intervals (median to worst), missed frames and hitches, game code time, draw calls and triangles, by stretch, and the slowest frames. It leaves the save as it was (`src/game/bench.js`).

Add `?stats` to the address (for example `https://jfeuerstein.github.io/swinggame/?stats`) for a corner readout of the frame rate and the slowest frame, the canvas size and the resolution scale auto quality has settled on, and the scene's draw calls and triangles. `?noquality` holds the resolution fixed. The budget these are read against is in [`docs/DESIGN.md`](docs/DESIGN.md) under World; nothing has been measured on a phone yet, so a reading from a mid-range Android phone and an older iPhone is the most useful thing to send back.

### Tests

Headless checks that drive the real game at phone size (they need `playwright` with Chromium; no web server):

```bash
node tools/test/feel.js                 # a steering bot swings up 6th Ave: speeds, peak g, perfect releases, wall hits
node tools/test/feel.js 40.7265 -73.9815 "Ave.A$" 12    # same on a low-rise avenue
node tools/test/shift.js 0 [seed] [vet] # an autopilot plays a whole dispatch shift in district 1: each delivery's leg speed and its margin on the drone (blunt: it never plans a route)
node tools/test/shiftflow.js            # a first shift (the lesson, Halcyon coming, the order that starts it), a scripted shift and a daily: the board, collecting, stacking, the drafts, overtime and the last call, the report with the district's deliveries and the picture it is shared as, a showdown lost, raced again and won, and the Crew tab's view of the courier
node tools/test/dispatch.js             # the race against the drones (a good courier wins by seconds, a fall makes it a photo finish, a long one or a slow courier loses; the drone stays in sight, and falls away once it is well beaten; the line to the door), the streak and the bet on an ace, a box in the bag, the wind lanes on the real one-way streets, gridlock, knocking drones back, the shift's surprises, the mods that change the rules, how a shift builds, what carries over and what cannot be lost, each district's rule and the ones picked for it, a raid washed out, keepsakes, a showdown won and lost
node tools/test/again.js                # what went wrong once: every district page at every rank, the second mod to pack, an ace taken as one of two, a rematch kept, tips kept on the way out, a first shift's drones, pockets between buildings, a line under a cornice, a wall at the camera's back, a save with holes in it
node tools/test/unit.mjs                # no browser: the gesture classifier, the economy (the kit, mod pool, drafts, XP), the packages (what each asks for and what it pays, what breaks and spills, each district's own, the bag's combos), customers' notes and the regulars, and the campaign's deliveries
node tools/test/facing.js               # the hero faces the way he travels; no bone jolts, tricks open while turning, hands and hips reach
node tools/test/control.js              # precise movement: dives land under the dive point, ground holds never fire a line, holding gets you out of every kind of corner the city has and over the edge of a roof
node tools/test/clutter.js              # no frame is ever mostly one flat colour (trees, lamps, markers at the camera); boats stay on the water
node tools/test/visual.js [outDir]      # the same 34 camera set-ups every run (every district by day and night too) (ONLY=hub,trick to pick some): PNGs, a contact sheet, draw calls and triangles
node tools/test/world.js                # the open city: content counts and placement, discovery, every job type, the ring races' start gate, the Summit Runs, cab surfing, the City tab's district pages, fast travel, map, clock
node tools/test/cues.js                 # move cues: each shows while its move works (a tap on the roll cue rolls, a press on the awning cue sinks in, a tap on the zip cue zips to the marked ledge), fading as you learn; the zip hauls smoothly onto the roof it was aimed at, and holding launches, only at the ledge and with the speed you came with; the ledge stays marked; the corner whip marked, then smooth round onto the cross street, with no camera cut
node tools/test/chain.js                # one move handed on to the next: a launch timed on the gold and steered, what is asked for in the middle of a zip or a whip, a fresh press answered at once, a pull where there is no ledge, wall runs that keep their pace, leaps off walls and roofs, and swinging still the quickest way about
node tools/test/surfaces.js             # the city's surfaces: washing lines, awnings, crowns, jibs, spires, corner whips, reeling, clinging and kicking, rolls, the tempo, steam, the courses (Summit Runs included) and their ghosts
node tools/test/moves.js                # movement regressions: overhangs, step-downs, landings, taps, pauses, frame-rate independence, wall climbs to the roof, slides, trick chains and bails, real gestures
node tools/test/perf.js                 # shaders all compiled at load, nothing drawn behind opaque screens, traffic uploads, auto-quality vs a 30 Hz cap, the scene budget over Bryant Park, a second of the performance test
node tools/test/audio.js                # music scenes, the open-city rotation, job swell, request races, each district's music and the layers the multiplier opens, decoded-track eviction, suspended contexts
node tools/test/platform.js             # crash card, refused storage, a second tab, saving on exit, WebGL context loss, a short home-screen window, and the game following it when it grows
node tools/test/offline.js              # the real service worker: offline boot, delta updates, the update chip, a broken deploy kept out
node tools/test/a11y.js                 # tap targets, reduced motion, sensitivity, left-handed layout, contrast, backup codes
node tools/test/media.js                # the district map covers every neighbourhood once, soft borders along Broadway, the hero at 3:1 everywhere at four hours, no flashing, quiet ground, what keeps its colour on held ground, reduced motion; held districts (drained and cool, isHeld against the map, the wave that frees them); the lettering, wardrobes, drifts, sets, rivals, inks and flagships' boards, and Chinatown's signs; set milestones (no stat perks), rematches, the Broadway Line and the City tab's district pages
node tools/test/art.js                  # streets only at grade, junction setbacks, building variety, SoHo lofts, pedestrians fading in and out, pigeons, wall art, every crew model, lettering kept clear of banners, the play camera's aspect
```

`.github/workflows/test.yml` runs unit, world, moves, chain, surfaces, control, facing, perf, audio, platform, offline, art, media, shiftflow, dispatch, again, cues, clutter and a11y on every pull request, as three jobs side by side (core, art and media), since some hosted runners draw software WebGL several times slower than others. The bots are blunt (the shift autopilot steers straight at the pin, so `shiftflow.js` scripts the courier and `dispatch.js` races a kinematic one instead), so read them as regression checks, not balance verdicts.

### Formatting

Code in `src/` and `tools/test/` is formatted with Prettier 3.3.3 (`.prettierrc.json`: single quotes, 160 columns), and CI checks it. Run `npx prettier@3.3.3 --write "src/**/*.js" "tools/test/*.js" "tools/test/*.mjs"` before committing. The commit that first formatted everything is listed in `.git-blame-ignore-revs`; `git config blame.ignoreRevsFile .git-blame-ignore-revs` makes `git blame` look past it. CI also looks for names that nothing defines: `npx eslint@9.17.0 -c tools/eslint.config.mjs src`.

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
- Bridges and tunnels are not built yet. The subway is fast travel between stations, not a ride.
- Pedestrians are simple block figures that walk the pavements and react when you land near them; they do not cross streets or go indoors, and there are no interiors.
- The swing animations are hand-keyed poses blended by the engine, not motion capture; there is no wall-run clip yet (the sprint loop is reused).
- Music is four short loops; the rotation and quiet stretches keep them from wearing thin, but more tracks would help most.
- Tested here in headless desktop Chromium at phone size; it has not been run on a physical iPhone in this session, so on-device tuning (thumb sensitivity, resolution) is the first thing to check.

Ideas that slot into the existing structure: more call types (rescue catches, timed photo ops, stealth tails), elite drone variants, district-specific modifiers, weekly challenge seeds, ghost replays for the Daily, bridges and outer boroughs, ground elevation; and for the open city: photo spots, shop fronts to enter, per-neighbourhood completion rewards, rideable subway and ferries.
