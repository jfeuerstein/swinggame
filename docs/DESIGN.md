# Skyhook NYC — design

## Goal

Make swinging through a real New York feel great with one thumb on a phone held upright, and make it a game: every shift asks for the best line across a real district against an opponent that flies the straight one, and the city is won back a district at a time.

The reference points were the traversal of open-city web-swinging games, and the run / draft / meta-progression shape of current mobile roguelites (Dicero!: every fight feeds a build of stacking skills; Lumi Master: a large collection where everything you find has a use, two-tap actions, portrait play).

## Pillars

1. **Honest swinging.** Lines attach to real buildings. No anchor in reach, no swing. That single rule makes the city itself the level design: avenues are highways, low-rise blocks force wall-runs and boosts, parks are a hazard you plan around.
2. **One thumb.** Hold, drag, flick, tap. No virtual buttons. Everything contextual hangs off those four gestures.
3. **Short shifts, long campaign.** A shift is five minutes on one district's order board. A mod is packed before it and more are drafted along the way; every freed district adds a courier, a perk and a route tool.
4. **The map is the collection.** Postcards are real landmarks at their real coordinates. Collecting them teaches the actual city; the City tab keeps them a page per district.

## The open city

The first version was shifts only, with free roam as an afterthought. The second brief was "a GTA without the crime": a dense city you live in, with lots to do, collect and explore. The third turned the toy into a game (see "Core loop" below): dispatch shifts are the game now, and the open city is where a courier scouts the routes they will use in them.

What that genre gets right, and how it is answered here:

| Open-world need | In Skyhook |
| --- | --- |
| The map itself is the reward | 38 real neighbourhoods fog-of-war'd on the map until you enter them; names appear as you go |
| Something to do every 30 seconds of travel | 132 job markers on street corners, 15 courses, 119 stations, 76 postcards (the counts the map legend shows, with the courses among the jobs). Lost parcels, summit claims, street requests and hot-dog carts were cut: they filled the map without teaching a route |
| Activities with replay value | Jobs reuse five call types at a fixed site with a fixed seed, so a route can be learned; bronze / silver / gold against target times shown on the marker, with your best time kept. Named courses (Laundry Day, the Crown Tour, Awning Alley), sky routes and Summit Runs keep a ghost of your best run to race |
| A living street | Up to 110 pedestrians streaming around you who hop and turn when you land beside them, cabs you can ride on, a clock that takes the city from morning to midnight |
| A city that shrinks as you learn it | Find a subway station once, fast travel to it forever |
| One number to chase | "% explored", weighted across all of the above, with milestone bonuses at every quarter of each collection |

Rules that keep it honest:

- **Placed from data, not by dice at runtime.** Jobs and the summit roofs are generated once from the street graph and building heights with a fixed seed, so the city is identical for everyone and guides are possible. Neighbourhood borders and station names are the city's own.
- **A first minute that works.** A new save starts on a roof at Sixth Avenue and 41st Street, facing Bryant Park, with clear avenues and towers in reach on every side (`ROAM_START` in `src/game/chapters.js`); the old start in the Financial District had narrow streets and the harbour on three sides. Falling in the water sets you down on a roof inland, facing the island; fall in again within 15 seconds and you are set down further in (`_inland` in `src/game/run.js`).
- **Messages are rationed.** One toast per moment: a level-up and everything it unlocks is a single toast (`announceAll` in `src/game/game.js`). A pop repeated within a second stacks (`VAULT ×3`: words only, no points), with at most three on screen. A hint is shown at most three times a session, 45 seconds apart (`hintOnce` in `src/ui/hud.js`). Sound words have per-word cooldowns. There are no fights: Halcyon's drones are racers, not targets, and nothing shoots at the courier.
- **Nothing starts by accident.** A job needs you to stand still on its marker; a finished job will not restart until you step off.
- **A race starts at a gate, not on the clock.** Ring Rush and the rivals' races used to start the clock while you stood in the street with the first ring 15 to 40 m up, so the first few seconds were a scramble for height. Now the first ring is a start gate standing on the street (`courseRings` in `src/game/calls.js`: its foot just under the pavement, so a run or a jump goes through it), the clock waits for it, and the gate throws you on a ballistic arc into the next ring (`gateFling`: the speed you came in with plus a little, at 30 to 36 m/s across the ground, timed to arrive at the ring's height). The rings after it climb no more than 7 m and then 13 m a ring toward their cruising height, which follows the skyline. A rival waits beside you at the gate and starts with you.
- **No fail states while roaming, and no health.** A knock (a splash in the river, a clip) bails the trick chain, costs some Flow and knocks whatever is in the bag (a fragile delivery job loses six seconds); it never ends a job or a run. Tips are banked the moment you earn them. A missed job costs nothing but the attempt.
- **Money is one wallet.** Tips earned anywhere hire crew in the hub. On a shift the pay is the score: the number beside the clock is what the shift has paid so far, and in the open city it is the wallet.

Code: `src/game/openworld.js` owns all of it; `Run.startJob(site)` borrows the shift machinery for a single call; `src/ui/map.js` is the map; `src/world/crowd.js` the people.

## Core loop: couriers against the drone network

### Why

By the movement pass the city was a great toy: everything to swing on, everything to find, and nothing that made one way through it better than another. Collectables were easter eggs, jobs were six unrelated mini-games, and the shift was a chain of them. The fix was to make the one thing the game is about (getting across a real Manhattan faster and better than the obvious way) the thing every shift is scored on, and to give it an opponent that makes "better" measurable: Halcyon's delivery drones, which fly the straight line at a steady speed. A courier only beats one by reading the city: which avenue to swing up, where the tall anchors are, which street the wind is blowing down, when to stack a second order on the way.

```
Hub (City tab) ─► pick a district ─► pack 1 of 3 mods ─► SHIFT (5 minutes)
                                      │  board: up to 3 orders, each with its drone       (leave one: the drone takes it)
                                      │  collect (gold pin) ─► bag of 2 ─► drop (teal pin) (stack two: both pay 20% more)
                                      │  after deliveries 2, 4, 7, 10... → draft 1 of 3 mods
                                      │  late or broken → strike (3 = off shift)
                                      │  clock out → overtime: the bag still goes out, the board closes
                                      ▼
                                   Shift report: pay, tips, lead, left to Halcyon, the district's share, Share ─► Hub
share ≥ 50% ─► SHOWDOWN: the flagship, head to head over 5–7 stops ─► won: the district is free
```

### The race

Each order's drone is timed from where the courier is when the order comes up (`_fly` in `src/game/dispatch.js`), so every race on the board can be won and none is won by luck of position:

- A *good route* is the crow-flies distance (plus half the climb) at `V_REF` = 20 m/s, with two seconds to read the card. The drone reaches the drop a margin after that route would: 25% of its time in the first district down to 10% in the last, measured with a kinematic courier in `tools/test/dispatch.js`. A first-time courier gets 15 points more for their first two shifts.
- The drone never reaches the pickup before a courier who set off straight away could, so an order is only lost by leaving it.
- It leaves one of the district's three depots (its tallest roofs) or, when none is close enough, is already out on patrol; its speed is steady and visible, so the card's ETA is honest.
- Targets, as measured: a good route wins every order; one fall (about ten seconds lost getting back up to speed) eats the whole lead in the first district and loses after that; three quarters of the good pace loses. The shift autopilot (`tools/test/shift.js`), which steers straight at the pin, manages 10–16 m/s and loses most races, which is the right side of the line for a bot that never plans a route.
- An order left on the board costs nothing but goes to Halcyon (a quarter of a delivery in the share). A late one, or one broken or spilled on the way, pays nothing and is a strike.
- **The race is on screen.** The drone is a model in the sky from the moment the order comes up: it climbs out of its depot, crosses above the roofs and drops on the door, with its cargo slung underneath once it has the package. The focused card carries a strip with two runners, you and the drone, each placed by their seconds to the door at a good pace, and the card turns red when the speed you are making would lose. Taking a package from under a drone that is just arriving is a *snatch* and goes on the comic page; a delivery within about a second of the drone is a *photo finish* (a slow-motion beat and a panel).
- **Drops are fair to the path, not just the crow.** A drone's route is up, across and down, so a short hop over a supertall is mostly climb. A drop whose drone path is more than 1.9 times the crow-flies distance plus 120 m is drawn again (sky drops excepted: the climb is the point), and the spots are drawn at their intended distance whichever way the district's centre lies.

### Packages change the swing

| Package | District | What it does |
| --- | --- | --- |
| Parcel | everywhere | nothing: the easy one |
| Hot food | Midtown | pays less every second it cools (a third of its price after a minute and a half) |
| Fragile | Chelsea | hard landings and wall slaps crack it; every trick is a gamble (one in three cracks it; three cracks break it); a roll on landing soaks most of a hard one |
| Coffee tray | Downtown | spills when the line snaps tight (over about four g on a line, two and a half off one): an ordinary swing runs about three, so a courier with coffee flies longer, rounder arcs |
| Express docs | Financial District | light and urgent: its drone is a fifth faster |
| Balloons | Uptown | floaty (gravity × 0.6, more air control) and the wind shoves you about |
| Bulky box | Harlem & The Heights | heavy and low (gravity × 1.2, less air control), a slower pump, and no tricks at all |

Each district brings its own kind on top of what the earlier ones brought (`packagePool` in `src/game/packages.js`), so the bag gets harder to fly as the city is won back. The bag flies as its heaviest item.

Each district also has one package that only its own shifts hand out (`DISTRICT_SPECIAL`), so a district's board has a flavour of its own:

| Package | District | What it does |
| --- | --- | --- |
| Curtain tickets | Midtown | a deadline inside the race: the curtain goes up at 0.8 of the drone's time from pickup, and after that the tickets are worth a fraction |
| Wet canvas | Chelsea | every trick smudges the paint (about a sixth each) |
| Pizza | Downtown | stays hot while the courier keeps moving and cools fast when they stop |
| Sealed bid | Financial District | pays 1.6 times if it never touches the street |
| Bouquet | Uptown | high wind strips the petals: it wants a low line under the roofs |
| Cat carrier | Harlem & The Heights | hard landings and tricks upset it |

Two packages in the bag can work together (`bagCombos`): **Lift** (balloons carry a box, so the bag handles like an empty one), **Warm** (a coffee tray halves how fast hot food or a pizza cools), **Padded** (a box takes 40% of the knocks off glass) and **Pair** (two of a kind pay 10% more each). A combo is toasted the moment it forms and shown on a plate under the order card. They reward picking the second order for what is already in the bag, not just for where it is. Calibration of the coffee threshold came from measuring line tension across a minute of bot swinging (median 2.9 g, 75th percentile 4.1 g, 90th 5.5 g); the crack odds and spill are checked in `tools/test/unit.mjs`.

### Customers and regulars

Every order has a customer and a line from them on the card (`src/game/customers.js`): a note that fits the package (*Buzzer’s broken: knock twice.*; *Curtain’s at eight. It’s ten to.*). A quarter of the orders, never the Daily's, come from one of twelve **regulars**, two to a district, who each have a story in four lines told one delivery at a time: Dolores and Benny in Midtown, Mara and Theo in Chelsea, Rocco and Juno Downtown, Ashby and Gloria in the Financial District, Adeyemi and Kofi Uptown, Bev and Wills in Harlem. The last line of each waits until their district is free, so the campaign shows up in the people as well as the print. Progress is kept in the save (`regulars`), and the shift report counts the regulars served. Customers draw from their own random stream, so adding a line never changes a seeded shift's orders.

### The city resists

- **Wind lanes.** One-way streets blow the way their traffic runs, steady (a courier can plan on it), stronger down a wide avenue than a side street, and only below the roofs; two-way streets and avenues off the grid get the old gusting wind. The HUD shows *» Tailwind* or *« Headwind* when it is pushing. Fifth and Seventh blow downtown, Madison and Sixth uptown, even-numbered streets east and odd ones west, as in the real city (checked in `tools/test/dispatch.js`).
- **Gridlock.** On foot in the street during a shift the courier wades at half speed, so a fall costs real seconds.
- **Parks** have no high anchors, as before: a route across Central Park is a decision.
- **Rain shifts** (once the Gecko Soles are in the kit) pay half again and make every wall slick.

### Flow and tips

There is no points score: a shift is measured in what it paid. Flow (0–100, five tiers) rises from staying airborne at speed, perfect releases, tricks and catches, and a banked trick chain adds to it (the chain's tally shows the trick names and the Flow it will add). Flow pays: a delivery's tip is the Flow tier (style) plus up to 20 for how far ahead of the drone it arrived (lead). Every trick with glass in the bag is a gamble against that.

### Music follows the shift

Each district plays its own take on the shift music (`DISTRICT_MUSIC` in `src/audio/audio.js`): which of the two action tracks, a slightly different speed, and a colour from a high-pass and low-pass filter pair (Downtown's is a narrow, photocopied band, the Financial District darker and slower). The perfect-release stab is played in the district's key and wave. The mix also follows the multiplier: at the first tier the music is muffled, it opens up through the second and is full by the third, and at the top two tiers it pushes on a little faster. The open city plays the tracks as recorded.

### The campaign

Each district keeps a tally of who delivered there (`src/game/campaign.js`): the crew's deliveries against Halcyon's (orders left at a quarter, late and broken in full), halved before each shift is added so it follows recent form rather than time played. A district starts at 10%. Three typical shifts (five delivered, fifteen left) or one great one (eight delivered) bring it past half, and then its flagship comes out for a **showdown**: a run of five to seven stops, one live at a time, each claimed by whoever gets there first; the flagship flies like the couriers' drones and loses a layer of its disguise for every stop the courier takes. Each flagship races by a rule of its own (`RULES` in `src/game/showdown.js`), so the six showdowns play differently:

| District | Rule | What changes |
| --- | --- | --- |
| Midtown | Opening night | nothing: a straight race, with a marker on every stop. It teaches the one new idea, that the flagship can be knocked back |
| Chelsea | High line | every stop is a tall roof, and the flagship cruises higher to reach it |
| Downtown | Gridlock | the avenues are jammed: on foot in the street a courier barely moves |
| Financial District | Compound interest | every stop it takes makes it quicker; every stop you take slows it |
| Uptown | Storm front | rain and the lights out for the whole race: slick walls, heavy air, and no marker, only a searchlight on the skyline (the card's bearing still points) |
| Harlem & The Heights | The whole board | jammed streets, rain, and a flagship that speeds up |

Win, and:

- the district is **free**: its medium prints back in a wave from where you stand (Halcyon's districts are drawn greyed and cold until then), its six grey Halcyon billboards peel off their towers as the wave reaches them (`src/world/billboards.js`), and the people in the street turn and cheer;
- the next district opens;
- a **recruit** joins, and in the open city waits on a roof near the district's heart, a cut-out in their own hoodie under a pin of the same colour, until the hero drops in to meet them: a line about the flagship you beat and a cover for the City tab (`src/game/recruits.js`). Each has one movement perk (Rosa a wider perfect window, Kenji drones a beat later, Sol a stronger tailwind and weaker headwind, June a faster reel, Nico a bag of three, though the drones launch two seconds sooner for them, Imani higher bounces that give a boost back; Tobi, the first, has steady hands for glass and coffee, and Ari, who joins when every landmark is found, sees hidden perches and picks up from further off);
- its **route tool** goes in the kit for good (`src/game/gear.js`): Coil Springs (a mid-air jump) for Midtown, the Long Line (a 98 m tether becomes 108: sky drops on supertall roofs, which pay 60% more) for Chelsea, Gecko Soles (grip on wet walls: rain shifts) for Downtown, Rocket Heels (a second air boost) for the Financial District, the Fold-out Wingsuit (a glide) for Uptown and the Winch Reel (a faster reel, longer zips) for Harlem.

### Colour is what a delivery wins

The campaign's prize was colour, but it used to arrive only when a district was freed, three or more shifts away. Now it is what every delivery does:

- **The fall.** A new save starts over a city in full colour. A short lesson (hold, let go, steer) with nothing on the clock, then Halcyon comes: the colour drains in from the edges and stops at a small pool round the courier. The first order is alone on the board, close by, and prints the first blocks back.
- **Blots.** A delivery on held ground bursts colour over about 215 m round its door, more with Flow, a stacked order or a photo finish. The blots are kept in the save (60 a district) and drawn into the same held map the liberation wave uses, so they show in the world, on the shift report's map and on the billboards (which come down). A share that slips takes the oldest with it.
- **Raids.** With two districts free, Halcyon comes back for one after three quiet shifts (two once the whole city is free): three grey stains, one more for every shift worked elsewhere, up to six. It takes nothing for good, because losing a district you had won would punish a player for playing the campaign in order; it is a reason to go back with a stronger courier. Orders there go to the stained blocks, pay a quarter more, and each delivery washes a stain out. The last pays 60 tips a stain.

### Knocking drones

The drones were scenery you raced against. Now they can be touched: fly through one, or boost at one inside 42 m and in sight (the boost homes on it), and it tumbles for five seconds, the courier bounces up with a boost back and some Flow, and its card's countdown says so. A drone already carrying the order it beat you to gives the order up. Each can be knocked once, so a race is delayed rather than broken, and a drone's stated time stays true.

Two of three **surprises** come up in a shift at about 1:28 and 3:16 in, from dice of their own: a priority order at three times the pay, a payroll drone running down an avenue with tips in it, or an 18-second blackout with every drone stuck in the air.

### The open city: scouting

The open city is where routes are learned. Every crown, washing line, climb and crane found there is pinned on the city map and the minimap (a shift shows the minimap with a scout on the line, or if asked for in Settings), and with Ari (or the Shortcut Sense perk) the unfound ones show too. The courses are route training (`train` in `src/game/courses.js`, shown on their markers and map cards): Laundry Day teaches the low lines across the yards, the Crown Tour Midtown over its crowns, Awning Alley a block clear of the gridlock, the sky routes square to square without touching the street and the Summit Runs roof to roof over a district's tallest towers, and everything touched on one is pinned like any other find. Its other jobs and collections stay, optional. The Drone Sweep job was cut: drones are racers now, not targets. Hot Pursuit is a game of tag: swing or fly right through the thief three times (a second apart), and it speeds up and drops tips at each tag.

### Mods (26)

Four families, each tied to the loop: **swing** (pumping, boosts, air jumps, dive bursts), **flow** (In the Zone, tips from style), **package** (insulated bag, foam, lids, trim weights: only drafted where their package comes in) and **route** (head start on the drones, a pocket for a third order, slipstream in a drone's wake, streetwise in gridlock, drafting). One is packed before the shift (three to choose from on the hub; a first shift skips it), and drafts come after deliveries 2, 4, 7, 10, 14 and 18: close together at the start, so a four-delivery shift still has a build and an eight-delivery one a strong one.

Eight of them change a rule of the shift rather than a move, and are where builds come from: Good Arm (a delivery counts from 30 m), Relay (a delivery refills the boosts and throws you on), Double Up (stacked orders pay 70% more, single ones 25% less), Rush Hour (a minute off the clock, everything pays half as much again), Fresh Ink (bigger splashes, and you swing faster over ground in colour), Insurance (a strike forgiven), Time and a Half (deliveries put seconds back) and Bumper (knocked drones stay down longer).

A mod changes what you do, not how big a number is. The flat percentages there used to be (+reach, +tips, +Flow gain, +pickup radius) made a draft a spreadsheet and, stacked, pushed the movement past what it was tuned for, so they were cut (`src/game/mods.js`). The kit is the only place a stat grows, and each tool opens a way round rather than making a number bigger.

### Meta-progression

- **Courier level** (XP from a shift's pay and the calls done: `XP_PER_TIP` in `src/game/run.js`, calibrated with `tools/test/shift.js` so a finished shift gives about what it did when shifts were scored in points): unlocks mods into the pool.
- **The kit**: six route tools, one for each district, owned once it is free and always on: no levels, slots, loadout or upgrades (checked in `tools/test/unit.mjs`). An old save that freed a district has its tool. A draft never offers the wingsuit or springheels mods once the kit grants them.
- **Crew**: one recruit per freed district, each with a perk.
- **Keepsakes** (`src/game/keepsakes.js`): what tips are for, and what the regulars' stories come to. Six **charms**, one a district, worn one at a time, each a trade (Cue Light: a much wider perfect release, and no kick from any other). Nine **lines** for looks: a bought line is drawn twice as thick as the plain one, because one drawn at the usual two pixels could not be seen. All go gold in the release window. Each regular gives theirs with their last line; tips buy any of them. The daily ignores both.
- **Postcards**: 76 landmarks, one City page per district (bucketed by where each stands on the district map). A whole page is celebrated; no stat changes.
- **Best pay**: each district, and each day's Daily, keeps the best a shift paid.
- **Stars**: two for five deliveries, three for eight with no strikes or for a won showdown.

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
- Facades push back gently so a line down the middle of a street holds itself; skimming one at speed is a near miss (Flow).
- The rope shortens automatically so the bottom of the arc clears whatever is below.
- Releases add a kick; a release while rising at a good angle is a PERFECT with a larger kick. The rope turns gold and a tick sounds while that window is open, so the timing can be learned by eye, ear or thumb.
- Head-on wall hits become wall-runs; glancing hits slide and keep speed.
- A dive is a drop, not a glide. Forward and sideways speed bleed off within a few metres, the camera looks down, and a gold marker shows the landing point, so you can put the hero on a specific roof. Holding on the way down still catches a line and turns the fall into swing speed.
- On the ground a hold only moves you, building from a careful step to a sprint; it never fires a line. Swinging from the ground starts with a jump. Stepping off an edge at a walk, or topping out of a wall-run, needs a fresh press before a line fires; only a committed sprint off a roof carries the hold into a swing. (An earlier build fired a line from the street whenever one was in reach, which made precise positioning impossible.)
- Speed is soft-capped by drag above ~36 m/s so a canyon 30 m wide stays controllable.
- Physics runs in substeps of at most 1/240 s, so a swing travels the same way at 30, 60 or 120 fps (checked by `tools/test/moves.js`). A wall climb that reaches the top always vaults onto the roof.
- Leaving any surface while holding follows one rule: a committed exit (8 m/s or more across the ground) keeps the line armed; anything slower needs a fresh press, and a long fall re-arms it.

**On the ground.** A hold walks for a beat, then breaks into a jog and builds to a sprint; turning is sharp at a walk and wide at a sprint, so a run carves instead of snapping round. A flick down is a power slide, and a jump out of a slide is a long jump. Kerbs and steps under knee height are stepped up without a jump, and a wall no taller than about 2.7 m is mantled at a run instead of climbed.

**Tricks.** A swipe in the air with no line out starts a trick: a corkscrew in the swipe's direction, a switch flip if it reverses the last one, and repeated corkscrews build into doubles and triples. The third trick in a chain can be the crew member's own signature move. Perfect releases, dashes and drops add links to an open chain. The chain is banked, multiplied by its length, when the hero catches a line, a wall or the ground; coming down onto a surface mid-turn is a bail and the chain is lost. Each trick gives a little hang time so it reads, never enough to stay up. Repeats in one chain are worth less, so variety pays. A swipe while hanging on a taut line lets go of it into the trick (the lift is the release, judged like any other, so a perfect release can open the chain).

A trick is timed like a drawn move, not a spin on a clock (`trickCurve` in `src/player/player.js`). It winds back a few degrees against the turn, whips through it (fastest early, about 2,000 degrees a second at the peak, so it is snappy but never strobes), carries a little past and settles onto the shape. The body is tight through the whip (`Trick_Twist`, `Trick_Tuck`) and flings open into a hit shape as the turn lands (`Trick_Star`, `Trick_Lay`), held for a beat before it melts back into the fall: a diver's tuck opening out. The turn is made about the body's centre of mass, not its feet. During the whip a twist pulls the figure long and a flip balls it up, and after-images trail it as smears. The moment the turn lands the page slips a little (a signature lands with a full impact frame and a held beat). A trick swiped while another is turning starts as soon as that one has whipped round instead of waiting for its settle, and whatever turn the body still has at a hand-over (to the next trick, or to a caught line) settles to the nearest whole turn, so nothing snaps upright. Coming down after the whip is a clean landing; only a landing mid-whip is a bail.

The figure sells it. The swing clip is scrubbed by where the hero is on the arc rather than played on a clock, so the body always matches the physics: stretched out with legs trailing when the line catches, hips leading through the bottom, legs kicking up on the rise, knees tucked with the free hand already reaching at the release point. The whole figure is rotated to hang along the line, and the line is drawn from whichever hand is gripping.

The camera has mass: it is left behind by acceleration and catches up, so the hero sinks in the frame dropping into an arc and rises as the line hauls him up; landings and catches bump it on a spring. Its yaw, pitch, distance, field of view, roll and framing each ride a critically damped spring (`spring()` in `src/core/util.js`), so when what it is aiming for jumps (a wall, a release, a kick) it gathers speed and eases in instead of lurching, and the frame leans with the turn the hero is actually making. A trick punches the lens in and leans the frame with a twist. The camera never cuts: when the hero turns right round (off a wall, say) the yaw spring is softened in proportion to how far round it has to go, so it sweeps round and lifts a little to show where you are heading.

The body works the same way. It turns toward where it should face on an angular spring, so catching a line, hitting a wall or letting go is a swing of the body, never a snap, and it banks into turns by how fast its line of travel is actually turning (in a swing it twists into a steered arc). Steering itself eases in and out over a few frames, as a body has to lean into a turn. These were measured, not eyeballed: with a scripted swing, trick chain, run and wall entry recorded frame by frame, the worst body snap fell from 1,166 to 556 rad/s² on a swing (600 to 87 entering a wall, 146 to 29 on foot), and the largest frame-to-frame jump of a hand or foot from 0.82 m to 0.34 m. On the thumb, every press, release and flick clicks like a trigger (`src/core/haptics.js`; Android vibrates, recent iOS uses the system switch tick, older devices get nothing).

Sources: [The Ringer, "How Marvel's Spider-Man got its swing"](https://www.theringer.com/2018/9/24/17895602/marvels-spider-man-swing-success); [Game Developer, interview with Ryan Smith](https://www.gamedeveloper.com/design/making-insomniac-s-i-spider-man-i-do-what-a-spider-can); [GDC 2019, "Concrete Jungle Gym: Building Traversal in Marvel's Spider-Man"](https://gdcvault.com/play/1026422/Concrete-Jungle-Gym-Building-Traversal); [Wikipedia, "Game feel"](https://en.wikipedia.org/wiki/Game_feel). None of them publish tuning values; every number here was tuned against the probe in `tools/test/feel.js`.

Numbers live at the top of `src/player/player.js` (`BASE_STATS`, gravity) and are all modifiable by the kit and mods.

### The city as the playground

Swinging between towers was the whole game for a long time. The facade passes filled the streets with washing lines, awnings, scaffolds, fire escapes, cranes and tower tops, and these are now things to move on, not scenery. Every one of them is read from the same layout the drawn kit parts come from (`src/world/surfaces.js`, laid out a tile a frame as the hero comes near), so every surface is exactly where its model is. All of it stays one-thumb: tap, hold, swipe, drag.

| Surface or move | How it plays | Code |
| --- | --- | --- |
| Washing lines | Come down onto a line and you ride its sag: downhill speeds you up, the climb out of each dip slows you, the washing slaps past. At the end you pop off with a kick; a tap hops off, a flick up jumps, a flick down drops, a swipe spins on the line. | `_startRail`, `_rail` in `src/player/move_surface.js` |
| Awnings and canopies | Springs: you bounce off and keep your forward speed. A press as you touch down (or just before) sinks you into the canvas for a higher bounce, and the press fires no line. Bounces within a couple of seconds count up (DOUBLE, TRIPLE, AWNING RUN). The canvas visibly gives. | `_bounce`, `_pad` |
| Scaffolds and fire escapes | Climbing a wall with one on it is a ladder: much faster, zig-zagging up the flights, and you vault out off the top. | `_wall` in `move_wall.js` |
| Crane jibs | A line can catch a jib. The jib slews round with you as you swing (and is drawn slewing: the crane's turn is shared with the shader through `uJib`), and letting go adds the jib's own speed: a slingshot. | `_rideJib` in `move_swing.js`, `jibAngle` in `archparts.js` |
| Spires and masts | A line on a tip is a real pivot: it reels in and whips you round it; a full turn is SPIRE WHIP, two are FULL WHIP. | `_specialAnchor`, `_swing` |
| Crowns, pyramids, crane cabs | You can stand on them. The camera pulls back for the view, the perch goes on your map, and a chain of four or more that ends on a crown at golden hour or sunset is kept as a comic cover in the City tab. | `_perchLand`, `_perch` in `src/game/game.js` |
| Corner whip | At speed, a corner you could whip round is marked on the building up to 28 m ahead (only where the turn and the cross street beyond are clear). Hold and steer toward it: the line goes onto the corner, straightens you along the street and hauls you in, goes taut as you come abreast, and carries you round on an eased curve onto the cross street, where it slings you on. Let go, or steer away before it bites, to call it off. The camera follows round on its springs. | `whipScan`, `_whipTick`, `_whip` |
| Reel | Drag up on a held line to reel in (a tighter, faster arc), down to let it out (lower, down to cab-roof height). | `_swing` |
| Cling and kick | On a wall, drag down to cling where you are; swipe to kick off that way. | `_wallKick` |
| Skims | Swinging low over a bus, a cab or an awning tags it for a little speed (and the cab honks). Cab and bus roofs can be stood on and ridden. | `_skim`; `_surf` in `openworld.js` |
| Roll and stick | A tap just before touching down rolls out of the landing with the speed. A hard landing at the end of a long chain, held still, is stuck: the frame freezes on it. | `_queueRoll`, `_roll` |
| Tempo | Perfect releases back to back build a tempo (up to four): the hero's own beat is added over the music (a hat on releases, a kick on catches, bass at the bottom of the arc, a stab on perfects) and the print pulls into register. A sloppy release loses it. | `_beat`; `AudioEngine.beat`; `uTempo` |

Each of these is a link in the trick chain with its own name (LINE RIDE, LINE SPIN, BOUNCE FLIP, SCAFFOLD RUN, VAULT, WALL KICK, JIB RIDE, SLINGSHOT, SPIRE WHIP, SPIRE SPIN, CORNER WHIP, SKIM, ROLL, STEAM LIFT), and the ones that make sense on their own open a chain. A trick swiped off a spire is a SPIRE SPIN; one swiped just after a bounce is a BOUNCE FLIP.

**Move cues.** A move you can make right now is signed over the hero: a small dark sign with the gesture's glyph and, while you are learning it, its name (Hop off, Jump, Spin on a washing line; JUMP OFF, KICK, CLING on a wall; CORNER WHIP; ROLL; SINK IN over an awning; LET GO · SLING on a jib or spire; ZIP UP, then HOLD · LAUNCH as the line hauls you up; TRICK; REEL). Where the move goes somewhere, the place is marked too: the corner you can whip round, the ledge a tap would zip you to. One cue shows at a time, picked by what is most urgent (the surface you are on, then a corner, then the ground coming up), and each shows exactly as long as the move's own window is open, so a cue on screen always means the gesture works now. The roll and the awning press open 0.42 s before touching down, long enough to see the cue and act on it. The cues fade as you learn: after three of a move the words go, after twelve the sign goes too, and the counts are kept in the save. Settings → Comfort → *Move cues* has *While learning* (the default), *Always* and *Off*; the corner mark stays in every mode but Off, since it is the only way to know which corners will take a whip. Code: `src/player/cues.js` (which cue, and how well you know it), `_cue` in `src/ui/hud.js` (the sign and the mark).

**Readable moves.** The moves are drawn so that you can follow them. The corner whip used to fire only when the hero happened to be pointing almost straight along the street (a few corners in every ten), snapped onto its arc and cut the camera to a low wide shot; now the corner is found in the street's own frame, so any corner you are passing along the street counts, and the turn is eased in and out on a transition curve (as a road is), so the hero never changes direction by more than a few degrees a frame and the camera follows round without a cut. The zip used to set you moving at 78 m/s in a single frame, in a straight line that often ran into the building's own wall (a bonk and a fall), and stopped you dead at the top; now it reads in three beats (`src/player/move_reach.js`): the line flies out to the lip (you carry on as you were, the fall eased), bites (a tick, the lens punching in, the line ringing) and hauls, turning your own momentum onto the line and building speed over a fifth of a second (up to 30 to 64 m/s, by distance), then eases off and takes you over the lip onto the roof, aimed just off the wall and above the parapet so the path stays clear. How fast you come over is set by how much roof there is before it drops away or a taller part rises, so you stop on it. Holding as you reach the lip (the cue says HOLD · LAUNCH) springs you up and off it instead. A big about-turn off a wall eases the camera round instead of whipping it (its peak turn rate fell from about 860° to 360° a second), and a gap between roofs is shown by a short pull back and up while you are in the air over it, no longer a cut. Checked by `tools/test/cues.js`.

**A city that answers.** Pigeons sit on the pavements, on parapet copings and round the rims of water tanks, and go up as a flock when you pass. Washing flaps and scaffold netting ripples in your wake (`uWake` in the kit shader). People stop, look up and hold up their phones as you swing by overhead. The wind runs down the avenues, shown by paper and long streaks blown along them, and pushes you along if you go with it. Steam stacks over the avenue manholes lift you if you pass low over one. Now and then a shower comes through the open city: drawn rain, a murkier distance, and slick walls (shorter wall-runs, longer slides). `?weather=rain` forces one. Code: `src/world/cityfx.js` (wind, steam, rain), `src/world/streetlife.js` (pigeons), `src/world/crowd.js` (onlookers).

**Reasons to go there.** Named courses are street jobs built on these surfaces, each with medals by time and a pale printed ghost of your best run to race (`src/game/courses.js`): *Laundry Day* (six washing lines across the Lower East Side's tenement yards), the *Crown Tour* (five Midtown crowns), *Awning Alley* (five awnings down a block of shops, then the far corner, without touching the street) and six *sky routes* from one square to another without touching the street (cab roofs and awnings are fine). Perches, washing lines, climbs and crane cabs appear on the map once found.

Checked by `tools/test/surfaces.js`: riding a line to its end and hopping off one, a plain and a deep awning bounce, standing on a crown, catching and slewing a jib, catching a spire, a corner whip, reeling in and out, clinging and kicking off a wall, a roll that keeps the speed, the tempo, a steam lift, every course finding its route, and a ghost surviving the save.

## World

Pipeline (`tools/build_city.py`): NYC Open Data → local metric projection → rotate 29° → simplify → quantise → 256 m tiles in one 1.8 MB binary. Towers over 60 m live in an always-loaded skyline mesh; everything else streams around the player. Buildings are drawn with one procedural shader (stepped light, window patterns per building era, storefronts, lit windows) so there are no building textures to download. Six palettes re-ink the whole scene, one per district.

### The ground plan: every inch on purpose

The buildings came from the survey, but for a long time everything between them was guessed: random lot cells, a flat green for every park, a tree wherever a hash said so. Now the ground between the buildings is planned too. `tools/build_ground.py` surveys it once, from the city's planimetric layers (parks, courts and fields, plazas, parking, medians, piers, boardwalks, hydrography, cooling towers), the 2015 street tree census, and OpenStreetMap for what the city does not map (paths, woods, gardens, playgrounds, dog runs, pitches). It writes `assets/data/ground.bin`, about 2.5 MB over the wire, in 512 m tiles. Its rules are what make the result read as designed rather than scattered:

- **Every surface has a use.** Each polygon on the island is one of 32 kinds (lawn, wood, garden, court, ballfield, track, plaza, pier, path, yard, courtyard and so on). What is left between the surveyed uses and the buildings is classified by what surrounds it: a strip with no building beside it is a verge, a lot behind low rowhouses is a back garden, and a space between taller buildings is a paved courtyard. Nothing is drawn as "unknown".
- **Each kind is drawn by its own pattern**, in the box of the shape it belongs to, so the markings line up with the place: a ball field has its diamond at the sharpest corner of the field, with the infield and foul lines thrown towards the outfield; a court gets keys, arcs and a net along its length; a lawn's mown stripes run along the lawn, not the screen; pier planks run across the pier. Patterns print only near the camera; further out each kind is one flat ink, so the aerial view stays calm.
- **Furniture belongs to a place.** There is no random clutter: lamps every 32 m along the paths on alternating sides, a bench half-way between them facing the path, a bin by every other bench; planters along a plaza's street edges and benches along the rest; light poles on a grid over car parks with a booth by the entrance; railings, lamps and benches along every waterfront esplanade and pier; chainlink with a gate round a court, low fences round a playground, hoarding round a vacant lot, headstones in rows in the cemeteries. The props are 25 small modelled kits (`tools/blender/props_kit.py`, ~140 KB together), streamed by `src/world/furniture.js`.
- **Trees are where trees are.** The 62,000 street trees are the census trees, with their crown shape from the species (honey locusts airy, pears and ginkgos oval, conifers tiered) and their size from the trunk. Park trees are allées along paths, groves on a noise field with open lawns between them, woods on a jittered grid, and back-garden trees behind the rowhouses: 147,000 in all.
- **The map stays true.** Shapes are the surveyed ones; the builder only classifies, cuts round roads and buildings, and places.

`src/world/landuse.js` draws the plan in 1 km chunks with one shader for every kind (fills with ink edges near the camera, fills only further out). The bare island underneath is pushed slightly back in depth, so streets, paths and lots printed on it always win, even where its long thin triangles pass close to the camera.

The look was also made lighter and calmer in the same pass. The palettes' shade, street and water inks are lighter, and the night print much more so. The print grain is fainter. Facade and ground hatching now fades out behind the nearest buildings instead of covering every facade on screen. The river has fewer, softer wave dashes. The far shores carry a faint street grid and green, so they read as more city. Across the visual tour the mean brightness rose about 8%, and the share of near-black pixels fell from 13% to 8% (from 50% to 17% in the night view). The hero is 0.91 of the rig's size (about 1.58 m), and the camera sits a little closer to match.

![Before and after the ground plan: Stuyvesant Town, the Central Park lake, Inwood, Randalls Island, Battery Park City, Morningside, the East River esplanade and East Harlem from the air, then the swing, park, street and night views of the visual tour](img/city-plan-before-after.jpg)

### Modelled, not stood in

Everything the camera passes close to is modelled for the game in Blender, from code, at its real size, in a detailed version for near the camera and a light one for the distance. The two hand over through the print's halftone screen (each pixel shows exactly one of them across a short band), so nothing pops.

- **Traffic** (`tools/blender/vehicles_kit.py`, `src/world/traffic.js`): a taxi with its roof sign, sedan, SUV, patrol car with a light bar, van, delivery van with a roll-up door, box truck with dual rear wheels, and a 40 ft bus. Bodies are lofted from cross-sections, with wheel arches cut out, glass, lamps that light at night and generic invented liveries. Trucks and buses keep to the wide streets.
- **Trees** (`tools/blender/trees_kit.py`, `src/world/trees.js`): within about 110 m each tree of the plan is drawn as a modelled tree of its crown shape (round, oval, airy, conifer), with a trunk, limbs and clumps of leaves whose normals are bent outward so the crown shades as one soft mass. Beyond, it is the poster card.
- **Street fixtures** (`tools/blender/street_kit.py`, `tools/blender/furniture_kit.py`, `src/world/fixtures.js`): the octagonal lamp post with its davit arm and cobra head, the signal pole with a mast arm, three-lens heads with visors and green street-name blades, the turned hydrant, and the subway stair with railings and globe lamps; then the litter basket, the parking pay station, the bus-stop sign, the post box, hoop racks, the city bench, café tables with a parasol, the Wi-Fi kiosk, the newsstand, the glass bus shelter with its poster panel, a bike-share dock module with five bikes, a dining shed with planters and string lights, and a 3 m bay of sidewalk shed that repeats along a building's front. Each signal runs its own red, amber and green cycle.
- **People** (`tools/blender/people_kit.py`, `src/world/crowd.js`): a t-shirt and jeans, a long coat and beanie, a dress with a shoulder bag, and a hoodie with a backpack and cap. Arms and legs swing about the shoulders and hips in the vertex shader; the near figures are outlined in ink.
- **Water towers** (`tools/blender/roof_kit.py`, `src/world/roofs.js`): the cedar tank bound with steel hoops, on a braced stand with a ladder up its side, wherever a pre-war roof has one.
- **Shopfronts** (the facade shader in `src/world/cityrender.js`): bays with piers, a lettered fascia, a framed display window over a panelled bulkhead, a door to one side, awnings with a scalloped edge, and the shop seen through the glass in parallax: shelves of stock, a tiled or boarded floor, strip lights, lit warm after dark. Some have the roller shutter down, more of them at night.
- **Clouds** (the sky dome in `src/world/sky.js`): rows of drawn cumulus with flat bases, lit tops, a shaded underside and an ink edge, drifting.

The street fixtures went from 80k triangles to 22k in the Bryant Park view while gaining all that detail, because only the nearest few dozen are detailed.

### The city as it is, not as dice would have it

The model pass made every piece look right; the next pass made every piece be where it is. Nothing at street level is placed by a hash or a rule of thumb any more when the city has a record of it.

- **What each building is** comes from its tax lot (PLUTO, joined on the lot number every footprint carries): its class, floors and year. A walk-up or tenement built before the war gets its fire escapes; a building of six storeys or more from before 1990 gets its water tank (two on a big roof); older flats get window units; lofts get loft windows (and cast-iron arches on the oldest); the window grid sits at the building's real floor height. `tools/lots.py` writes these as feature bits in `city.bin`.
- **The ground floors** are cut into spans along each street face. A lot gets as many storefronts as the city's storefront registry counts on it (shared out by frontage when a lot has several buildings), the vacant ones shuttered and papered; each storefront takes the kind of the OpenStreetMap shop, café or restaurant nearest it (about thirty kinds), and the facade shader draws that kind: its sign lettered with a generic word for it (DELI, PIZZA, PHARMACY, LAUNDROMAT, from a 180-word atlas in four faces), the right interior behind the glass (shelves, tables, a bar, rails of clothes, washing machines, mirrors, produce out front), an awning where that kind has one, the shutter down after hours unless it keeps late hours, a bank's dark board with gilt letters, a theatre's marquee of bulbs. The kinds of business that hang a blade sign out over the pavement (bars, pharmacies, laundromats, liquor stores, doctors, garages, and the tall ones of hotels and theatres) get one at the end of their own frontage, about 2,600 in all; restaurants and delis sign their awnings instead. The building's own door takes its span too: a lobby with lamps, an office entrance, a brownstone's stoop, a church door. A building with no frontage on a street gets plain wall there.
- **The street furniture** (`tools/build_street.py`, `assets/data/street.bin`) is the city's inventory of it: every hydrant, subway stair, bus stop, shelter, newsstand, kiosk, litter basket, pay station, bench, bike rack, bike-share station, café and roadway-dining licence, sidewalk-shed permit and post box, each snapped to the kerb of its street and turned to face the road; signal poles on two corners of every junction OpenStreetMap marks as signalised (mast arms over both streets); lamp posts every 32 m by the same rule the road shader prints their light by. Each kerb keeps a list of what stands on it in four bands (the kerb edge, the walk, the building line, the parking lane), so a fixture that would collide slides along a little or is left out, nothing stands in a crossing, and anything that lands in a park, a building or the river is dropped. Bike-share docks are rows of modules as long as the station's capacity, out in the parking lane; sidewalk sheds run the whole front of the building the permit is for. About 89,000 pieces in all, in 0.8 MB.
- **Life follows the data.** `street.bin` also carries how busy each 32 m of the island is, from its storefronts (food counts more), office, hotel and shop floor area, subway stairs, bus stops, newsstands and cafés. The crowd sizes itself from it (thirty people on a Stuyvesant Town path, two hundred around Times Square), people turn up on the busy blocks, and some stand and wait at the bus stops and shelters, by the subway stairs, at the newsstands and the café tables. Traffic thickens the same way. Buses run only on the streets with real bus stops, keep to that network at each junction, slow for each stop on their side of the street, pull in to the kerb and wait there before going on.

Every kind of fixture, at both levels of detail, draws through two `BatchedMesh`es (one draw call each with multi-draw), and the ink outline is baked into the same geometry as an inside-out hull pushed out in the vertex shader, so seventeen kinds of furniture cost two draw calls (and the near ones still throw shadows).

![Before and after at kerb level: Amsterdam Avenue's licensed café tables and dining sheds, the signal and subway stair at 7th Avenue, SoHo, the East Village, and the residential and office blocks of Pine Street and West 45th Street, which no longer get shopfronts by chance](img/data-city-street-before-after.jpg)

![Before and after at the shopfronts: Hell's Kitchen, SoHo, a vacant shuttered store on the Lower East Side, an Upper West Side lobby, Chinatown's lettered boards and a sidewalk shed over Fifth Avenue's shops](img/data-city-shops-before-after.jpg)

![Before and after the model pass at street level: Fifth Avenue, SoHo, the Village, Harlem, the Lower East Side and the Financial District](img/model-pass-before-after.jpg)

Budget while swinging over Bryant Park with every nearby tile streamed in: about 245 to 255 draw calls and 600k to 650k triangles (the open world's markers, linework, street furniture, people, water towers, the ground plan and trees included; `tools/test/perf.js` fails above 270 calls or 700k triangles). The ground plan is drawn in tiers to fit: land-use chunks drop their ink edges beyond 300 m, furniture is built within 200 m and the small pieces (benches, bins, tables) are drawn only within 75 m, and trees beyond 200 m draw their crowns only. In that view the buildings are about 200k triangles, roads and trees 140k, the street fixtures (lamps, signals, hydrants, subway stairs) 22k, the always-loaded skyline about 100k, land use 47k and the furniture 42k. The fast, high `speed` view of `tools/test/visual.js` is the heaviest at about 330 calls and 780k triangles. The streets of each tile are drawn in several layers (asphalt buckets, pavements, park paths), and those layers are the next place to merge if a phone needs fewer calls; nothing has yet been measured on a phone. Park and street trees are four-triangle cards, so the parks no longer dominate the count; far linework and far tree and prop batches are skipped each frame.

### Built up, not painted on

The data pass put every feature where it belongs, but most of a building was still a box with a picture on it: fire escapes, window units and awnings were paint on a flat wall, a roof met the sky as one sharp edge, and a window was a dab of colour. This pass gives the buildings their depth.

- **Massing** (`buildPrismGeometry` in `src/world/cityrender.js`). The walls rise past the roof into a parapet with a coping, or under a cornice that juts out over the street on a stepped profile: a bed moulding with a row of dentils, a soffit in shadow, the corona with a lit cap and a drip line. A storefront cornice runs over the shops and a belt course caps a stone base. Each face probes the city's height field just outside it and just inside it, so a party wall a neighbour stands against is not drawn at all (in a packed block that is most of them, which pays for the rest) and a taller part of the same building rising flush gets no parapet. Tiles near the camera are built with these rooflines; further out, where they would be under a pixel, tiles are plain boxes and are rebuilt as the camera comes and goes.
- **Windows with depth.** The facade shader follows the view ray into each opening: it meets the glass and its sash at the window's depth, or first a jamb, the head (in shadow) or the sill (lit), and the sun's shadow falls into the recess. Shopfronts stand back between their piers under the fascia the same way, with the pier sides, soffit and step drawn as returns (a shut shop's roller shutter is flush). With distance the depth runs out and a window is a flat dab again.
- **An architecture kit** (`tools/blender/arch_kit.py`, `assets/models/arch.glb`, about 260 KB): fire-escape landings (the lowest with its drop ladder, the rest with a hatch and a stair down to the one below, and a gooseneck ladder up over the parapet at the top), window air conditioners, shop awnings, brownstone stoops with iron railings, bay windows and their caps, balconies, cornice brackets, and the rooftop plant (stair bulkheads, HVAC units, skylights, chimney stacks, vent pipes). Each comes in a detailed version and a light one of 8 to 50 triangles.
- **Placed from the building, not by chance** (`src/world/archparts.js`). Every part is laid out from the same data and the same arithmetic the facade shader paints from, so the modelled version lands exactly where the painted one was: the fire-escape stacks on the bays `escapeFace` in `buildinglook.js` picks for a walk-up's street faces, a landing on every floor from the first above the shops to the top; a window unit in the window the shader's hash picks, at the sill; an awning over each storefront whose kind has one, in its canvas colour, striped on some; a stoop at every brownstone's door; bay windows up a row house's front, away from its stoop; balconies on the post-war flats; brackets every 1.1 m under every cornice; chimneys along the party walls of the old walk-ups and row houses, and plant on the bigger roofs. A test compiles the shader's hash on the GPU and checks that the script makes the same choice for every window and storefront (12,288 of them).
- **Painted far, modelled near.** Each kind of part has its own reach and a cap on how many are drawn: up to 2,400 landings within 170 m, 900 window units within 120 m, 1,800 brackets within 110 m and so on, with the reach pulled in to the cap'th nearest one in a dense block. Inside it the parts are modelled; outside it the facade shader paints them, and across the band at the edge each pixel shows exactly one of the two through the print's halftone, the painted one dissolving the other way round. The stand-in boxes on the roofs fold away inside the plant's reach. Within the nearest 35 to 60 m the parts are detailed and throw shadows; beyond, the light landings' railing panels print as a grille so a stack does not read as a black slab.

![Before and after at kerb level: the East Village, Harlem, SoHo and the Upper West Side, with the fire escapes, window units and awnings modelled, the windows set back in the wall and the rooflines built up](img/structure-kerb-before-after.jpg)

![Before and after from the swing: the Lower East Side, Harlem, the East Village and West 84th Street, with the cornices, brackets, rooftop plant, balconies and fire escapes modelled near the camera](img/structure-air-before-after.jpg)

All of it, both levels, draws through two `BatchedMesh`es: two more draw calls. Swinging over Bryant Park the scene is now 254 draw calls and about 616k triangles (`tools/test/perf.js`); in the densest tenement blocks of the East Village and Harlem the parts add 9k to 18k triangles, because most of the thousands in reach are outside the view and each light one is a handful of triangles. Re-picking the nearest parts, every 5 m the camera moves, takes 1 to 2.5 ms.

### Lived in, worked on

With the walls built up, the buildings still looked like nobody lived in them and nothing was being done to them. This pass adds the marks of the people inside, of the work on the street front, and the tops that make the skyline.

- **Window surrounds by era** (the facade shader in `src/world/cityrender.js`). Pre-war brick takes one of four lintels per building (a flat stone lintel, one with a keystone, a projecting hood with its drip and shadow, or a soldier course of upright bricks); a row house's windows sit under hoods on consoles, the parlour floor under a triangular or segmental pediment; stone fronts get an architrave round each opening; the brick towers of the 1920s recess their spandrels between lit and shaded piers. Nearly half the old brick buildings have stone quoins up their corners, worked out from the same window grid so they stop short of the first window.
- **Lived-in windows.** Sashes are white vinyl, bronze or the trim's paint; a meeting rail crosses each double-hung window, and on a warm day a few are pushed up. Some pre-war buildings keep six-over-six muntins. The flats with children have window guards on the lower floors, and here and there a window box of flowers hangs under a sill. After dark the lamps vary: the warm lamps of the district's accent, cooler white ones, and the blue flicker of a television.
- **Exposed party walls** (`buildPrismGeometry`). Where a building stands taller than its neighbour, what shows above the neighbour is a lot-line wall: common brick with no windows but the odd one punched through later, a plain coping instead of a cornice, and the ghost of the building that once stood against it: the outline of its gable or its flat roof, the faded paint of its rooms, the lines of its floors and two flue stripes up the brick. No fire escape, window unit or bracket is hung there.
- **Life on the landings and across the yards** (`src/world/archparts.js`). A quarter of the tenement fire-escape landings carry something: pots of plants along the wall, a folding chair, a bike against the rail, all kept toward the hatch end, clear of the stair coming down from the landing above. From the back windows, washing lines run across the yard to the wall opposite, probed through the city's height field so they reach a wall and never cross a street.
- **The street front.** Railed areaways beside the brownstone stoops, steel cellar doors in the pavement before some shops, a standpipe connection by the main door of anything six storeys or more, and a canopy on posts out to the kerb over the lobby of an apartment tower or a hotel (the kerb found from the street centreline and its width).
- **Work going on.** Every sidewalk shed the city lists (street.bin) now has a reason: on four buildings in ten, a pipe scaffold rises from its deck to the roof, netted on most, the netting printed as a grille so the facade shows through. Tower cranes stand over the island's big vacant lots, their masts as high as the block around needs, their jibs slewing slowly to and fro.
- **Roofs and tops.** Satellite dishes turned to the southern sky, old television aerials, and timber roof decks with string lights on the low roofs, on spots clear of the plant and the tanks. On every tower of 90 m and more (its top tier, wide enough to carry one, and not one of the named landmarks, which keep their own shapes) stands a top that fits its era: a stepped crown, a copper pyramid or plain plant on the pre-war towers, a spire on the tallest crowns; a mechanical penthouse on the later ones, with a broadcast mast on the tallest. After dark the crowns are floodlit in the colour the facade shader washes the tower's top with, and the beacons blink red.
- **Everything stands on its own roof** (`RoofSpace` in `src/world/roofspace.js`). Each thing put on a roof (the plant, tanks, chimneys and vents of `roofClutter`, the dishes, aerials and decks, the tower tops and the surveyed cooling towers) is fitted as its turned box to the outline of the roof it belongs to: wholly inside it and 0.5 m in from the edge (a parapet's inner face is 0.3 m in), square to the longest wall, clear of anything taller rising over it, and clear of what already stands there. Chimneys stand against the party walls. A tower's crown, pyramid or penthouse (its long side along the longest wall) goes on the middle of the widest part of an irregular top, as big as that part has room for, and is left off where even the smallest would overhang. Cooling towers keep the survey's place where they fit and are moved up to 3 m or trimmed where they do not. Placing every part on the island used to leave about 49,000 of them overlapping, through a parapet, over an edge or a light well, or into a taller neighbour; now none of the low-roof parts do, and the tower tops sit on their roofs.

![Before and after at the facade: tenements in the East Village and on the Upper West Side, with lintels and hoods, sashes, muntins and window guards, and the bare party wall the Lower East Side tower shows above its neighbour, with the ghost of the house that once stood there](img/detail-facade-before-after.jpg)

![Before and after at the street front: an areaway beside a Harlem stoop, an apartment tower's canopy out to the kerb, a netted scaffold over a sidewalk shed, and a tower crane over a building site](img/detail-street-before-after.jpg)

![Before and after at the tops: a stepped crown with its spire and a copper pyramid on pre-war towers, the crown floodlit after dark, and a bike on a tenement's fire-escape landing at night](img/detail-tops-before-after.jpg)

![Before and after on the roofs: walk-up plant no longer overlapping or crossing the parapets, surveyed cooling towers inside their roofs, and a penthouse on an irregular tower top instead of hanging off it](img/roofprops-before-after.jpg)

The new parts come from the same kit (`tools/blender/arch_kit.py`, 20 more kinds, each with a detailed and a light version) and draw through the same two batched meshes, so they add no draw calls. The tower tops and the cranes are laid out once for the whole island and drawn out to 2.6 km, the rest per tile like the other parts. Over Bryant Park the scene is now 255 draw calls and about 619k triangles, inside its budget; in the East Village, the densest tenement blocks, all the parts together come to about 21k triangles.

### The landmarks, built as themselves

A footprint carries one roof height, so for a long time the towers everyone knows were extruded lots with a few guessed setbacks: the Empire State a stepped box with an octagon on it, One World Trade a stack of shrinking squares, Grand Central and Radio City plain blocks. Now the buildings that make the skyline New York's are built by hand (`LANDMARKS` in `tools/build_city.py`), each found by its building id, in metres from its own footprint:

- **Massing from the real building.** The Empire State's setbacks to the 86th floor; the Chrysler's shaft to the base of its crown; One World Trade's 200 ft cube, then its eight tall triangles of glass, the square turning as it rises into a smaller square at 45 degrees (drawn as lofted walls, each face ruled from a side of the square up to a corner of the diamond, its windows kept level); Citigroup lifted 114 ft on four columns at the middle of its sides, its crown sliced off at 45 degrees to the south; 30 Rockefeller Plaza's slab, sheer to the plaza and stepping back on its long sides, with the annex to Sixth Avenue; the MetLife Building's long octagon across Park Avenue (missing from the footprint data altogether); the Seagram's tower, spine and bustle behind its plaza; the UN Secretariat and the Flatiron left plain, as they are, instead of wedding-caked by the generic 1916-zoning rule; St Patrick's aisles and its clerestory cross.
- **What no outline can be is modelled** (`tools/blender/landmark_kit.py` with `lm_tops.py`, `lm_street.py`, `lm_harbour.py` → `assets/models/landmarks.glb`): the Chrysler's seven stainless vaults with their sunburst ribs and the lit triangular windows; the Empire State's mast, glass cap and antenna; One World Trade's glass parapet and white spire; the Woolworth's Gothic crown; the MetLife Tower's loggia, pyramid and gold cupola with its four clock faces; New York Life's gilded pyramid; 40 Wall's copper pyramid; the Radio City marquee wrapping the corner of Sixth Avenue and 50th Street, lined with bulbs and neon, and the blade sign over it; Grand Central's Beaux-Arts front with its three great windows, clock and crowning group; St Patrick's twin spires, rose window and slate roofs; the Washington Square Arch; the Oculus's white ribs; the statue in the harbour on her pedestal, turned to face the Narrows. The pieces are placed from `world.json` (`marks`) and drawn through the same two batched meshes as the rest of the architecture kit, so they add no draw calls; their light versions are drawn from anywhere on the island, the detailed ones within 450 m, and after dark they are floodlit like the tower tops, the bulbs, neon and windows lit on their own. The sixteen pieces come to about 35,000 triangles detailed and 3,500 light, a 1.8 MB file; over Bryant Park, in sight of Grand Central, the scene stays at 261 draw calls and 647k triangles.
- **Felt where it is drawn.** A modelled piece stands on hidden boxes that match it (they collide, carry you and take a rope, but are not drawn); the lofted walls are felt the same way, as a stack of their sections. The arch keeps its opening clear, so you can swing through it. The needles are pivots to whip round: the Empire State's mast, the Chrysler's needle, One World Trade's spire and the rest.
- **Names on the right buildings.** The landmark table names its buildings itself, so the Seagram's label is on the Seagram and not on a neighbour, and the general name list leaves them alone.

Architecture only: no signage, logos or liveries are reproduced, and the blade sign over the marquee says only MUSIC HALL. A commercial release may still want to check the trademark position on recognisable buildings (some owners register their buildings' likeness), which is a question for a lawyer, not for the code.

## Art direction: a comic book you can swing through

Every frame should read as a still from an animated comic-book film: a printed page that moves. That started as an Art Deco travel poster (flat inks, stepped light, a Deco skyline) and still keeps its bones, but the look is now built from the things that make those films feel drawn: animation that moves on held poses, a colour grade with hued shadows and true blacks, hand lettering in the world, a city covered in paint and paper, and an interface that is the comic itself. All of it is original; the techniques are borrowed, the characters, words and symbols are not.

**The print**

1. **Each district is one print.** A palette is about a dozen flat inks with fixed roles (`TIMES` in `src/world/sky.js`): three sky bands, a sun or moon disc, three building tones (sunlit, glancing, shadow), a deepest ink, one accent, a haze ink and the ground inks. Nothing in the world uses a colour outside its district's palette.
2. **Light is stepped, never smooth.** A wall is one of three inks depending on which way it faces. Roofs take the lightest ink so every block has a clean top edge.
3. **Distance is layers.** Each building takes a single haze step from the distance of its footprint, so the skyline stacks up like cut paper instead of fading through fog.
4. **One accent per print.** Lit windows, lamp light and highlights share the accent ink. After dark it carries the image.
5. **Halftone only where a print would use it:** the edges between sky bands, and (in the *Comic print* look) Ben-Day dots in the mid-tones away from the hero; highlights stay clean paper. Shade on walls is ruled hatching over a lifted fill. Depth is plate misregistration (the colour plates slip apart with distance from the hero), never blur. Ink lines vary in pen weight (heavier in *Comic print*) and redraw ("boil") at 12 a second. The *Clean* look turns the dots, hatching, misregistration, boil, held poses and lettering off.
6. **Materials are real, the light is the print's.** Each building has a real-world material colour (brick, limestone, cast iron, glass), and the shader grades it into the time of day. Variety comes from the material, not from confetti colours.
7. **Everything is outlined.** Roof edges and building corners get a line of constant screen width in the deepest ink (`src/world/inklines.js`), thinning to nothing in the far layers. Figures, cars, rings, pickups and signals get the screen-space inverted-hull outline. The shoreline and park edges are inked too.
8. **No empty fields.** Roofs have tar seams and gravel, lawns have mown stripes and stipple, water has wave dashes, pavements are scored. Props break up big roofs; street furniture is placed from the real map.

**The grade** (`src/player/motionfx.js`, the *Misprint* pass, on in *Comic print*)

9. **Shadows have a colour.** Shade is pushed toward the district's sky and deep inks instead of grey, a little S-curve adds contrast, and the darkest values crush to the print's ink so blacks are flat and solid, never muddy. Night lowers that floor.
10. **Figures carry a rim.** The crew are lit with a soft sky rim plus a crisp coloured kicker band on the edge away from the sun (`src/player/crewlook.js`), so a hoodie always separates from a wall of the same colour.
11. **Flow heats the frame.** As Flow climbs, highlights warm to gold and a hot magenta edge closes in at the corners; at x5 the whole frame is running hot.

**Timing**

12. **Animation flows, and holds on the accents.** The hero is posed every frame, so a swing or a run never stutters; the comic's held frames are kept for the moments that earn them: a trick landing its shape, the line biting, a hard landing and a hit each stop the pose dead for three or four frames while the body carries on. Posing on twos throughout (twelve drawings a second, as in hand-drawn film) is a choice under Settings, *Hero animation* (pedestrians walk on that beat with the comic print on). A new clip always shows its first pose at once.
    The body moves on top of the clips (`src/player/motion.js`, driven from `src/player/avatar.js`). This is what film and game animators do to make a rig feel driven by physics rather than played back. The research is in `docs/ANIMATION.md`.
    - **Clip changes are dead blends, not cross-fades.** The new clip takes over at once, and the old pose carries on with its own motion, slowing, as it eases in. There is no hitch, and an interrupted change starts again from what is on screen.
    - **A trick is driven by how far through it is.** The tight and open shapes run together. The body coils against the turn and the chest leads it round while the legs trail. The shape opens from a third of the way round, so the slowing turn reads as the body opening out. A corkscrew turns about a tilted axis, so it wobbles like a cork.
    - **The limbs follow through.** In the air they follow the clip a little loosely, so a shape flung open overshoots. The spine, head and arms lag the body's turns and swing against its jolts (a line biting, a landing).
    - **Hands and feet reach.** The gripping arm straightens along the rope as it takes the weight, and the free hand reaches up for the next line before letting go. The legs reach for the ground in the last moments of a fall. On landing the hips sink over planted feet.
    - **The spin and the eyes.** The turn spins about the centre of mass measured off the bones, so a tuck spins about the ball the body has made. The head looks where the hero is going. On a line the legs trail like a second pendulum.
    - **Held frames hold.** Every layer starts again from the clip's pose each frame, and holds with the held frames.
13. **Hits are timed, not flashed.** A good swing (a perfect release), a signature trick, a banked chain, a hard landing or a flagship beaten to the door eases the world into a beat of slow motion and back (`beat` in `src/game/game.js`: down to as little as 0.4 of its speed over 0.08 s, held a tenth of a second or so, and eased back over 0.3 s), with gold lines streaming past and a firm tick in the thumb; a perfect release also breathes the lens out with the speed and leaves a short trail of after-images off the line. A heavy catch or a stuck landing is the same beat, deeper and shorter (hit-stop, eased, never a frozen frame). There used to be an impact frame as well, two frames of the page printed in two inks with the first inverted; on a phone it read as a glitch, so it is gone. Dashes leave after-images, fading copies of the pose in the hoodie's colours; a trick's whip leaves a tighter, quicker fan of them, a smear.
14. **Motion is drawn, not blurred.** Speed is paper streaks with ink edges that hug the screen edges (gold at Flow x3, red at x5); a line biting is a paper star; a landing is an ink ring, a hard one a starburst crack; a perfect release or a gold medal is a print misregistration. There is no motion blur and no bloom.

**Lettering** (`src/ui/letters.js`)

15. **Sounds are words, and rare.** A slam, a drone knocked off course, a burst package or balloon and a flagship beaten each stamp an original sound word (THOOM!, KLONK!, SPLASH!, KA-BLAM!) beside the hero, in the comic face with an ink block and stroke. The smaller ones (TWANG! on a catch, FWOOSH! on a release, VWOOM! on a dash) said the same thing every few seconds and are off by default: Settings → Display → On screen in play → *Everything* letters them again. Each word has its own cooldown, no two land within 0.9 s, and never more than two hang at once. They hold still under reduced motion.
16. **Places get title cards.** Discovering a neighbourhood letters its name across the skyline ahead, three quarters of the frame wide, in the district's accent. A title card waits for a printed banner to clear rather than lettering over it. The count ("New · 3 of 38 neighbourhoods") goes with the place name at the foot of the screen, which shows for a few seconds; crossing back into a known neighbourhood only changes the name.
17. **Notices are signs.** A toast is one dark sign under the order: a short heading and, where it needs one, a line.

**The city's paper** (`src/world/wallart.js`, placed by `src/world/streetlife.js`)

18. **Walls are covered.** Painted wall ads for invented brands fade and flake on blank brick and stucco near the roof; graffiti pieces sit at the parapets of street-facing walls ("heaven spots"); wheat-pasted bills and tags cover the street level. They come from one canvas atlas painted at load, so they cost one texture and are instanced by the thousand.

**Figures and markers**

19. **Figures are silhouettes.** Toon-shaded in two inks with an outline: anything hostile in vermilion. Gameplay objects use five fixed spot inks that never change with the district (`INK` in `src/core/toon.js`): paper, ink, vermilion, gold and teal.
20. **Markers are pins, not towers.** Jobs, stations and postcards each get a small printed emblem in a spot ink, with an ink rim and a paper keyline, that always faces the camera. The emblem's shape carries the meaning (diamond job, ring station, square postcard); the minimap and map use the same shapes, and a Summit Run's roofs carry a triangle while it runs. From afar it is a pip of a fixed size on screen riding over the rooftops, its outline pinging out every few seconds; at mid range a hairline thread fades down to its spot; as you close in it settles to a few metres over the spot and thins away, and a thin ring with a halftone shading shows on the ground (drawn only within about 80 m). Reduced motion holds them still. Off screen, the HUD's waypoint arrow at the edge turns to point at the current objective (`spawnBeacon` in `src/game/entities.js`).
21. **People and props never pop.** Pedestrians arrive out of view or far off and dissolve in through the halftone screen; far props fade with the haze.

**The city is loud, the interface is quiet**

The picture is a comic at full volume, so the interface is what a comic is not: flat, dark and still. It used to wear the comic too (cream boxes, ink outlines, hard shadows, tilts, two shouting faces, five tabs and about fifteen readouts in play), and next to that city it was noise. What it is now, and why, is in [the section on the interface](#the-interface).

22. **One job per screen.** Every screen has one yellow button, the thing most people came to do, in the same place at the foot, under the thumb. Everything else is grey.
23. **Two greys, white, and three colours that mean something.** Near-black signs (`--bg`, `--raise`), white type, taxi yellow for what is yours and what to press, teal for a drop-off or a gain, coral for Halcyon or a loss. No outlines, shadows, tilts, dots or gradients on a panel. Colour never carries a meaning alone: a word, a shape or a number says it too.
24. **One face.** Archivo, in sentence case, never smaller than 13 px, every colour at 4.5:1 or better on its ground (`tools/test/a11y.js` checks all three). The district faces appear only on things printed in a district's medium, and comic lettering (Bangers, Comic Neue) only in the world itself.
25. **Progress is a line with stops.** The race to a door, the six districts and the orders of a shift are the same drawing.
26. **One headline at a time.** A banner is the loudest thing on screen: a notice being read when one arrives steps aside and comes back after it, new ones wait for it and for a shift's opening title, and a place's title card waits for the banner too.

| District | Print | Mood |
| --- | --- | --- |
| Financial District | Brass Hour | apricot and plum under a teal sky |
| Downtown Loop | Harbor Blue | cream buildings, salmon shade, bright blue |
| Chelsea & Flatiron | Mint Morning | mint sky, cream and peach |
| Midtown | Marquee | violet and magenta with gold windows |
| Uptown | Slate & Signal | greys with taxi-yellow accents over the park |
| Harlem & The Heights | Midnight Edition | indigo on indigo, gold windows, paper-cut hero |

Adding a district means adding one palette; adding an object means picking from the spot inks; adding a screen means paper, ink, a lettered heading and a glyph, with its text in the two faces and its panels from the three kinds above (the tokens are at the top of `css/style.css`).

### Held and freed districts

The Halcyon drone network holds districts and the player frees them one by one, so the page shows which is which. A **held** district is printed machine-made, as if run off an office printer: most of its colour drained and the rest cast in cool steel, the fills lifted a step toward the paper (flatter, and never darker, so it stays light and readable), the ink lines and solid blacks kept at their weight (crisper), the plates in perfect register and no Ben-Day dots; it never shows its medium. A **freed** district is the full comic print, in its medium unless the *Districts* setting is *All comic*. The hero, the markers and the hero's motion graphics keep their colour (the comic layer the pass leaves alone), and the sky is not graded. Held and free ground meet along a soft band of about 40 m drawn from the same neighbourhood outlines as the media; the rivers and the other shores are never held. **Liberating** a district floods the colour back from a point over about three seconds: a ragged ink-bleed front that covers a few blocks in the first second and the far side of the district by the end, where the colour returns as halftone dots that grow and merge, with the ink just behind it briefly richer; with reduced motion it is a quick fade. It is one more stage of the print pass (one texture read, no draw calls), which also runs in the clean look while anything is held. `world.media.setHeld`, `liberate` and `isHeld` are in `src/world/media.js`, the grade in `src/player/mediumpass.js`, and `?held=all` or `?held=midtown,fidi` holds districts from the start.

![The same Midtown view held, mid-way through its liberation wave and freed, by day and by night: the held print drained and cool in steel, the wave's halftone front crossing the street below the hero, the hero in full colour throughout](img/held-districts.jpg)

### A medium per district

The hero, the markers and the interface are always a comic. The city around them is printed in the medium of the place, chosen for what each part of the island makes and prints. **Medium follows place, palette follows the clock:** each medium has fixed inks and a day and a night paper stock, and the hour still lights the scene underneath.

| Medium | Where | How it prints | Locals |
| --- | --- | --- | --- |
| The Engraved Note | Financial District, Tribeca, the Battery | parallel engraved lines that swell with the shade, crossed in the deepest dark; stock-certificate inks (intaglio green, vermilion, ticker gold, chart blue) on cream; at night gold lines on green-black, bright on lit faces and faint in the dark | on threes |
| The Photocopy | SoHo, the Villages, Chinatown, the Lower East Side, the East Village | hard toner contrast, a clumped grain redrawn on threes, edges thickened by generation loss, kraft paste-ups on the ground, fluoro pink and safety-yellow spots; at night a reversed copy on charcoal | on threes |
| The Silkscreen | Chelsea, Flatiron and Union Square, Gramercy, Stuy Town | flat magenta, cyan and yellow plates (overprinted for reds and greens), silver for greys, a dot screen in the light and a black key off register in the deepest shade; at night the plates printed where there is light, on a blue-black stock | on twos |
| Neon & Deco | Midtown, Hell's Kitchen, Murray Hill, Turtle Bay, the UN | by day Deco bands (night navy, slate, limestone, Deco gold) under an airbrushed sky; by night the city sinks into navy (never black, so the blocks keep their shape) and every silhouette glows as a tube, each block its own colour | on twos |
| The Picture Book | Central Park, the Upper West and East Sides | watercolour glazes on cold-press paper (leaf green, cerulean, coral, ochre, lavender shade), washes that pool at edges and wander, a sepia pen line; at night an indigo wash with gouache lights | on twos |
| The Relief Print | Morningside Heights to Inwood, Harlem, East Harlem and El Barrio | a linocut: a chewed key block, one colour block by hue (poster red, brass, mural green, teal), white gouge cuts carrying the light into the dark, a linen weave; at night violet stock and brass | on twos |

How it works:

- **The district map** is built at load from the 38 real neighbourhood outlines in `assets/data/places.json` (`src/world/media.js`). It holds one weight per medium, blurred so that districts meet in a band about 150 m wide, in two small textures (1.4 MB) that shaders read by world position. Water takes the medium of the nearest shore.
- **The print pass draws it** (`src/player/mediumpass.js`, one more stage of the existing composite, so it adds no draw calls).
  - Every pixel of the city is put back into the world from the depth buffer and looks up its medium. It is then redrawn from its colour, its brightness and its surface.
  - Marks that belong to a surface (engraved lines, gouge cuts) are laid out in metres on that surface. Their spacing doubles, one octave at a time and cross-faded, whenever they would crowd closer than a few pixels on screen (read from the screen-space derivative, so a wall seen edge-on thins out as early as a far one). They keep their size without sliding, and never beat into moiré.
  - Marks that belong to the paper (toner grain, tooth, weave) are locked to the page.
- **A medium is laid over the city, not printed in place of it.** On its own each medium redraws every pixel from a few inks in two or three tones. That reads as a print, but it hid what is near or far, lit or in shade, road or roof, and some of the inks at full strength (fluoro pink, process magenta, neon on black) made the place hard to read. So part of the scene's own colour and light comes back under the medium's marks (about two fifths; a sixth under the Picture Book, which is a wash already), and no ink prints at full chroma (`calmed` in `src/player/mediumpass.js`). The key plate and the key block print only the deepest shade, so a street stays a street, and no night stock is black. A variant cover in the hub is an art print and stays at full strength.
- **Where two media meet, the page tears** along the blend band, with a white fibre edge, like a collage.
- **Distance prints thinner**: far blocks fade toward the stock.
- **The night stock turns over block by block** as the lights come on, not as a grey cross-fade.
- **The comic layer is masked, not re-drawn.** What belongs to the comic leaves alpha 0 in the print target (`keepComic` in `src/core/toon.js`), and the pass leaves it alone. That covers the hero, the tether, the markers and spot inks, pickups, drones, sparks, speed lines, decals and lettering. Every medium cuts a knock-out ring of its paper round the hero, so the figure reads at 3:1 or better in every district at every hour (tested).
- **The locals take their medium's rate.** Pedestrians' held poses are read from the map in the vertex shader: eight a second in the Engraved Note and the Photocopy, twelve elsewhere.
- **Quiet ground.** The 9/11 Memorial and the island's burial grounds (the African Burial Ground, Trinity and St. Paul's churchyards, the Marble Cemeteries, the First Shearith Israel Graveyard and Trinity Church Cemetery uptown) are calm. There is no grain boil and no spot inks there. No jobs, summits, calls or portfolio pieces are placed there, and no sound words are lettered over them.
- **Comfort and choice:**
  - Reduced motion holds the grain still.
  - Nothing flashes more than three times a second (tested on neon and photocopy grain).
  - The media come back as the campaign does: *Districts: Freed ones print* (the default) prints a district in its medium once it is free and leaves the held ones in Halcyon's grey, so the media are a reward and a held district is never busy to read; *All comic* keeps the whole city in the plain comic print. A review of every look had found the city most legible with no media at all; printing only the freed ones keeps that legibility where the campaign is still being fought, and every save was moved to it once (`looksV` 3 in `src/game/save.js`). The sets, covers and rivals on the Album's district pages, the rival plates and the boss's disguise belong to the media and appear only with them on; the postcards are on the pages either way.
  - The clean look has no print pass, so there a district arrives as inks alone: the hour's inks are re-mixed from the medium's paper, ink and key by where the hero is.
  - `?media=debug` paints each medium one flat colour, to check the map.

#### Downtown, the first full district: the Photocopy

Downtown was the first district with everything the plan gives one; the others follow it. Each piece is keyed by the medium's id, so the next district adds rows to the same tables.

- **Lettering** (`LETTERING` in `src/ui/letters.js`). Sound words and neighbourhood title cards are written in marker on a strip of packing tape, with a staple. Elsewhere they stay the comic's.
- **The wipe** (`#wipe[data-m=photocopy]` in `css/style.css`). Going anywhere in Downtown (Explore, a chapter, the subway), the screen is covered by a copier's lid: a sheet of speckled bond scans down under a cyan lamp bar. Elsewhere it is the comic's page turn. Reduced motion fades instead.
- **The locals' wardrobe** (`wardrobe` in `src/world/media.js`). Three in four Downtown pedestrians dress from its own rail: black, charcoal, denim, oxblood plaid, kraft brown, the odd fluoro.
- **The portfolio** (`src/game/portfolio.js`). Two sets are spread round-robin over the medium's neighbourhoods:
  - *LOW TONER*, an invented zine: 24 pages on the low flat roofs;
  - 12 gig flyers for invented bands, pasted at street level.

  The same layout for everyone. Each piece has a title and is listed on Downtown's page of the City tab. Every quarter of a set pays a milestone. The whole zine (the district's main set) becomes readable and unlocks the **variant cover**: the hub's page printed in the Photocopy (picked on that page or in the district's Details on the Play tab).
- **The rival** (`src/game/rival.js`). PASTE, a paper cut-out of a paste-up artist, waits by a pink marker at Mercer St & Waverly Pl. Their race is about 700 m through 15 pink rings along the streets, from a start gate on the street that throws you both into the air. They run on a rubber band (a little faster when you lead, slower when you trail), so it stays a race either way.
  - Beat them once for the **Photocopy plate**.
  - Each win sets up a faster rematch (see "Across the six" below).
  - Rivals only race. They never fight, and nothing happens to them.
- **The plate** (`src/game/plates.js`, the Crew screen). A won plate prints the hero in that medium instead of the comic. It is only ever put on by choice; the hero never changes medium by walking into a district. In the print target a plated hero leaves alpha ½ instead of 0, and the pass prints those pixels in the plate's medium, lifted so the figure keeps its detail.
- **The boss's disguise** (`src/game/disguise.js`). GRIDLOCK goes about under pasted street notices (DETOUR, TOW ZONE, NO STANDING…), one layer for each shield drone up. The layers slap on with a pop as the shields come up at the start of the fight, so it is put on in front of you; a layer tears off and tumbles as its drone falls and goes back on when the shields return.
- **Chinatown's shop signs** (`src/world/signs.js`).
  - The shopfront signboards in Chinatown are lettered with 20 everyday shop names, each in Traditional Chinese with its English below (餐廳 RESTAURANT, 茶行 TEA, 藥材行 HERBS, 銀行 BANK…).
  - They use a plain system face, never a "wonton" display face, and carry no lanterns or dragons.
  - The atlas is painted at load and checks that a CJK face exists; without one the boards are English only.
  - The facade shader reads a script mask from the district map, and un-mirrors the text on faces whose UVs run backwards.
  - **Owed: a native reader's review** of the 20 names and their pairing before anything more is added there.

#### The Financial District: the Engraved Note

- **Lettering.** Sound words are set in green banknote capitals (Cinzel) with a cream outline and a ruled, hatched shadow. Neighbourhood titles sit in a cartouche between two guilloche rosettes over a double rule. The rosettes are spirographs drawn at load (`rosette` in `src/ui/letters.js`); no real note or certificate is copied.
- **The wipe** (`#wipe[data-m=engraved]`). Three ribbons of ticker tape run across the screen, printed with an invented quote line (SWING ▲ 12⅜ · BAGELS ▼ 1¼ …) with gold edges. Reduced motion fades instead.
- **Ticker tape** (`src/world/ticker.js`). Curled cream and gold strips drift down the district's canyons: one instanced mesh of 140 strips, recycled into the camera's view cone and into open air (never inside a tower), on the comic layer so the hatching never swallows them. They thin out across the border, are gone elsewhere, and stay away with reduced motion or with the media off.
- **The locals' wardrobe**: navy and charcoal suits, white and blue shirts, camel, the odd green or oxblood.
- **The portfolio**:
  - *Bonds*: 20 invented company certificates on the flat roofs between 12 and 140 m, each with its own serial (the last is the Skyhook Couriers' founder's share).
  - *Parade plaques*: 12 rubbings of invented ticker-tape parades, set in the pavement along Broadway's Canyon of Heroes, read north to south. (The real plaques are not reproduced; these are made up.)
- **The rival.** BURIN, an engraver with a burin, waits by a vermilion marker at Wall St & New St. Their swing leaves a gold guilloche trail that narrows over two seconds. Beat them for the **Engraved plate**. Taunt: "Time is money. Yours is up."
- **The boss's disguise.** LEDGER goes about under invented stock certificates (CERTIFICATE · HALCYON AUDIT CARRIER, a vermilion seal, a serial), one layer for each shield drone.
- No Charging Bull, no Fearless Girl, no real currency, and the 9/11 Memorial is quiet ground (above).

#### Midtown: Neon & Deco

- **Lettering** has a day face and a night face (`neonLetters.byNight`). By day sound words are Deco gold capitals (Poiret One, thickened) with a stepped navy shadow, and titles sit on a stepped limestone plaque under a sunburst. By night they are tubes, a coloured glow round a white core, and titles hang in a red tube frame on a navy raceway.
- **The wipe** (`#wipe[data-m=neon]`). A navy fade with a red and a cyan tube frame that catch with one flicker (0 → 1 → 0.35 → 1 in 0.3 s, tested inside the three-flashes-a-second limit). Reduced motion skips the flicker.
- **The locals' wardrobe**: night navy, black, limestone cream, theatre red, Deco gold, the odd sky blue.
- **The portfolio**:
  - *ALL THE LIGHTS ARE ON NOW*: 20 tube letters on the roofs between 20 and 160 m, which spell the phrase. Its City page shows the sign with each found letter lit, and the whole sign lights when it is complete.
  - *Show cards*: 12 window cards for invented shows, at street level in Midtown and Hell's Kitchen. No real show titles or logos.
- **The rival.** HEADLINER, a marquee showman outlined in gold bulbs, waits by a cyan marker on Ave of the Americas & W 46th St. Their swing leaves a red light trail. Beat them for the **Neon plate**; the first win letters your crew name as a title card ("The marquees spell …"). Taunt: "Your name in lights? Not tonight."
- **The boss's disguise.** MARQUEE wears rings of chasing bulbs, one ring for each shield drone. The chase swaps lit and dark bulbs five times a second (each bulb blinks two and a half times a second, and the ring's overall brightness does not change); with reduced motion the bulbs hold still. A ring bursts outward and goes dark as its drone falls.
- No Hirschfeld line, no Rockettes, and neon flicker stays under three flashes a second.

#### Chelsea & Flatiron: the Silkscreen

- **Lettering** (`silkscreenLetters`) is the comic's own capitals pulled in plates: a yellow fill and a magenta Ben-Day plate each slipped a few pixels off register, a thin cyan plate, then the black key in register. Titles are a poster sheet: a magenta block with a yellow block overprinted, a patch of cyan dots, register marks at the corners and an edition number pencilled underneath.
- **The wipe** (`#wipe[data-m=silkscreen]`) is a squeegee pull. A black blade with a bead of yellow ink sweeps down the screen and leaves a magenta flood with cyan dots behind it. With reduced motion it fades instead.
- **The locals' wardrobe**: gallery black, white and grey, with one loud colour (magenta, cyan, yellow, orange) here and there.
- **The portfolio**:
  - *Artist's proofs*: 20 numbered screen prints (A/P 1/20 to 20/20) on the roofs, each a district landmark in one of four colourways (magenta on cyan, cyan on yellow, silver on magenta, yellow on black). Screen inks are opaque, so each print is a flat ground with the skyline pulled over it, off register, and the key line on top.
  - *Opening invitations*: 10 cards for invented gallery openings, at street level in Chelsea and around Union Square.
- **The rival.** PROOF, a print-studio apprentice pulled in three opaque plates (cyan, yellow, magenta) none of them quite in register, with a black key line, an apron of white dots and a squeegee raised on the line. They wait by a magenta marker on 10th Ave & W 25th St and leave a yellow trail. Beat them for the squeegee and the **Silkscreen plate**. Taunt: "You're out of register."
- **The boss's disguise.** SKYLARK wears its colour separations: one plate for each shield drone, in the order a printer would pull them (cyan, magenta, yellow, key, silver, magenta again). Every plate is a halftone disc screened at its own angle, so where the plates overlap the dots make rosettes. Each plate sits at the same three places round the body, a little further out than the one before. The plates wander off register while you fight; with reduced motion they hold their places. A plate slides off sideways as its drone falls.
- Care: no Warhol images (no Marilyn, soup cans or Brillo boxes). Ben-Day dots, misregistration and Lichtenstein-style panels are used only as technique.

#### Uptown: the Picture Book

- **Lettering** (`pictureLetters`) is hand-lettered with a brush (Caveat Brush) in sepia, dry-brushed at the edges, over a wash in one of four colours (cerulean, coral, park green, lavender), picked by the word. Titles sit on a deckled strip of cold-press paper.
- **The wipe** (`#wipe[data-m=picture]`) is a page turn: a cream page with watercolour washes swings over from the spine. With reduced motion it fades instead.
- **The locals' wardrobe**: camel, cream, navy and tweed greens, with a coral or lavender coat now and then.
- **Leaves** drift down uptown, from the park's trees and the side streets' planes (`DRIFTS.leaves` in `src/world/ticker.js`, the same drift as FiDi's ticker tape). Reduced motion keeps the air clear.
- **The portfolio**:
  - *Pressed leaves*: 20 herbarium sheets in the trees of Central Park, each a native or long-planted species with its Latin name.
  - *Bird sketch cards*: 15 field sketches on the roofs of the Upper West and Upper East Sides, birds you can see in the park.
- **The rival.** FIELD NOTES, a teenage birder in loose washes with a broken sepia line, binoculars round the neck, a sketchbook and a small bird riding on the cap. They wait by a coral marker on Broadway & W 85th St and leave a green wash. Beat them for the sable brush and the **Watercolour plate**. Taunt: "Shh. You'll scare the warblers."
- **The boss's disguise.** CANOPY goes about under a ring of open umbrellas, two for each shield drone, their eight panels washed in two colours that pool darker at the hem. A lost umbrella drops, its colour runs and it fades into the paper.
- **Lincoln Center's postcard** says it was built on San Juan Hill, a Black and Puerto Rican neighbourhood whose families were moved out to make way for it. No West Side Story pastiche anywhere; Bemelmans' mural is not copied, and Madeline and Eloise stay out.

#### Harlem & The Heights: the Relief Print

Built conservatively, and **owed a review by people from the district** before anything more is added. The plan asks for Harlem, East Harlem and Heights artists to lead its wall art, posters, murals and locals; none of that is in yet, and nothing here stands in for it.

- **Lettering** (`reliefLetters`) is wood type (Alfa Slab One) inked from a grained block. Ink misses in specks, and a poster-red pull sits under the word. By day the ink is umber on linen; by night it is brass on the dark stock. Titles are carved out of a block: the name is the paper showing through, with gouge marks fanning out from it.
- **The wipe** (`#wipe[data-m=relief]`) is a press roller. A brayer rolls across the screen and leaves umber ink behind it, with the block's grain showing as fine linen lines. Reduced motion fades it instead.
- **The locals' wardrobe**: the district's own inks worn every day (umber, linen, dusk violet, mustard, teal, brick red, mural green) over denim, charcoal and stone. No costume or shorthand.
- **The portfolio**:
  - *Linocut blocks*: 20 carved blocks on the roofs of Morningside, Manhattanville, Hamilton Heights, Harlem and East Harlem. Each is a real street or landmark (Lenox Avenue at dusk, Strivers' Row, La Marqueta under the Park Avenue tracks, the High Bridge, the Little Red Lighthouse…), carved in one of four simple compositions.
  - *Record labels*: 12 78s in kraft sleeves on the stoops and fire escapes. Every record, band and label is invented, across jazz, gospel, Latin and swing.
  - *Bird plates*: 15 plates of a field folio on the roofs of Washington Heights, Hudson Heights and Inwood, birds seen in the Heights' parks with their Latin names. The plan's "climate-threatened" framing is left out until each species is checked against a published list.
- **The rival.** SUGAR, a roller-skater from Sugar Hill, cut as a white-line relief print: the figure is drawn by the cuts in an umber block, with a red jacket and a teal helmet printed off the line and brass wheels. They wait by a brass marker in Hamilton Heights and leave a teal glow. Beat them for the gouge and the **Relief plate**. Taunt: "It's all downhill from Edgecombe."
- **The boss.** HALCYON PRIME wears no disguise. It is the one glossy, machine-made thing in a hand-printed world, kept out of the print pass in the comic's look with its vermilion ring. At half strength its gloss cracks: its body takes plain copies of its materials, the print takes it like everything else, and the ring goes (the relief print draws no outlines).
- **Postcards**: 409 Edgecombe Avenue (Du Bois, Thurgood Marshall, Aaron Douglas), the 145th Street station ("Take the A Train" and Ellington's directions to Sugar Hill), and the Little Red Lighthouse's 1942 book.
- Care: no minstrel imagery, no "exotic" nightclub tropes, no decay, crime, gang or drug-era imagery. Dominoes and bodegas are not used as shorthand, and nothing from In the Heights or West Side Story appears. No work by Aaron Douglas, Jacob Lawrence, Romare Bearden, Elizabeth Catlett, Taller Boricua's members or the Audubon Mural Project's muralists is copied. The posters and murals of El Barrio and the Heights are not attempted without the artists the plan names.

Every piece above keeps to one rule for placement: a piece is only put where its own medium is the one printed, so nothing sits in a border band drawn in the neighbour's medium. Pieces already found keep their ids (the Downtown layout is unchanged).

The faces: Permanent Marker for the Photocopy (Apache 2.0), Cinzel (a bold instance) for the Engraved Note, Poiret One for Deco and Caveat Brush for the Picture Book (all three under the SIL Open Font License), subset to Latin, and Alfa Slab One for the Relief Print's wood type (SIL OFL with a Reserved Font Name, so it ships unmodified, only repacked as WOFF2), all in `assets/fonts/` with their licences (see `CREDITS.md`). The Silkscreen letters in the comic's own face.

#### Across the six: the district pages, rematches and the Broadway Line

- **The district pages** (`src/ui/album.js`, the City tab). The front page is a row per district with how much of it is found. A district's page shows the postcards you have, with their facts, and counts the ones you don't by neighbourhood; a landmark goes on the page of the district it stands in (`districtAt`, with its old set as a fallback, tested for all 76). With the media on it then lists the district's sets with their quarter milestones, the variant cover its main set earns, and its rival: the record, the next rematch and a button to wear their plate. A whole main set gets a **Read** button that pages through its pieces as they are printed in the city. The page itself is plain: the pieces are in their medium, the page they sit on is not. With the media off it holds the postcards alone.
- **Milestones** (`_found` in `src/game/openworld.js`). Every quarter of any set pays a bonus once (50, 100, 150 tips); the whole set pays 400, a main set 600 and a banner. Sets and pages grant no perks: the district perks (and the postcard set perks before them) were cut.
- **Covers** come from the main set only. A save that had already won a cover from a side set keeps it (`world.coverKeep`).
- **Rematches** (`rematchPace` in `src/game/rival.js`). Each course is seeded by its rival, so it is the same every time. Each win makes the rival train: a little more pace and less easing off when ahead, over four rematches, the last at full pace (a bigger payout and a banner of its own). The marker says which rematch is next and your best time.
- **The Broadway Line** (`src/game/broadway.js`). The signature job, at the foot of Broadway by the Battery: a parcel to Inwood, 21.7 km up the real Broadway through all six media, in order. The route is traced at load from the street centrelines named Broadway, binned by latitude, so the dual carriageways uptown collapse onto their median. There are 50 gold beacons, 420 m apart; pass close to each at any height, or cut a corner past it to one of the next two. No beacon stands on quiet ground: Broadway passes Trinity's churchyard and runs through Trinity's cemetery uptown. There is no clock. Medals go by the whole run's time (gold at an average of 20.5 m/s), and each district's leg is timed as a split, kept with your best. It pays like a long job.
- **Dropping a job.** Any street job can be dropped from the pause menu, which matters for a run this long. The marker stays where it was.

Still to come (the plan in the district mediums pitch):
- for Harlem & The Heights: the community review, then the commissioned wall art, El Barrio's posters and murals, the Heights' murals, PLUMAGE (a muralist who paints a bird wherever you finish a job) and the district's locals, led by artists from there;
- sub-zones that need their own shading: the gum-print haze over Flatiron in the morning, the painted diorama horizon at the park's edges, and the bands of light round Harlem's lamps;
- three sets that need things the map does not have yet: the High Line's seed packets (there is no High Line geometry), the crew's picture-book pages and Midtown's constellation tiles;
- more covers, and the side sets' changes to the world (the High Line in bloom, the Times Square sign lit, the reversed star map over Midtown);
- the stories a whole main set should tell when read (the zine's three issues, the picture book's tale of the crew, the record crate's set lists): for now a finished set reads a piece at a time.

## The interface

**The rule.** A thing earns a permanent place on screen in play only if it is needed often *and* at once. Everything else shows while it is true, or when asked for, or on a page. Each was tried by taking it away and playing.

| When | What | Where |
| --- | --- | --- |
| Always | the clock and the pay; the sign (what, where to, which way, how far, how long its drone has, the race); pause | top |
| While it is so | the other orders (a square each, its time as a bar), Flow, strikes, a boost coming back, a tailwind, an edge marker for a drone about to beat you | under the sign, or at the edge it is past |
| For a moment | one banner, one notice, a customer's note, a lesson, a hint, a place's name | under the sign, or at the foot |
| If asked for | speed, height, wind, the street's name and the minimap on a shift, every sound word | Settings → Display → On screen in play → *Everything* |

The middle of the screen belongs to the flight. In the open city there is no clock and no race, so the street's name and the minimap come back.

**The hub.** Three tabs along the foot: **Play** (the city, the six districts as a line you swipe along, one button), **Courier** (who flies, their charm, line and tools, tried on over the live scene) and **City** (what you have found). Settings is a page behind the corner button, one list of short pages. A thing is picked first and explained second: rows and faces stay short, and the detail of the one picked is in a single place.

**Words.** Sentence case, no tracked capitals, 13 px and up. A button is a verb ("Start shift", "Showdown", "Hire"). A number has its unit. Halcyon is not mentioned until Halcyon has come.

**Where it lives.** Colours, type and spacing are the variables at the top of `css/style.css` (spacing in steps of 4 px, changes of state in 150 to 250 ms, no looping animation under reduced motion). `src/ui/bits.js` has the pieces every page is made of (`head`, `row`, `list`, `section`, `facts`, `segments`); a new page should need nothing else.

## Playtesting

Nothing in the tuning has met a phone yet, so the next round of decisions should come from people playing. [`PLAYTEST.md`](PLAYTEST.md) is the kit: getting the game onto a phone without making the repository public, a 25-minute session script (first run, a shift, the open city, a second shift), what to watch for, and what to send back. With `?playtest` in the address a flag button notes a moment in one tap (`src/ui/playtest.js`); *More → Copy playtest notes* gives one block of plain text with the build, device, settings, progress, a frame-rate summary (median, worst tenth, lowest), the session's shifts, the flagged moments and any errors, ready to paste into a message.

### The performance test

*Settings → Testing → Run the performance test* (or `?bench` in the address) flies the hero hands-off down Broadway at 55 m/s, 33 to 59 m up on a gentle wave, from Times Square through Herald, Madison and Union Squares to Houston Street (about 3.5 km, a minute), with the real frame loop running, auto quality on and the camera following as in play. Every frame after the first two and a half seconds is kept: its interval, the time the game's own code took (update and render calls, so the GPU's share is the rest), draw calls, triangles and the resolution scale. At the end it shows one block of text to copy: the device and GPU, the settings, the resolution auto quality settled on, frame intervals (median, 90th, 95th, 99th percentile, worst), how many frames missed 60 and 30 fps and how many hitched over 50 ms, then the same by stretch and the six slowest frames with where they were. The test leaves the save as it was and returns to the hub; a tap stops it early. `src/game/bench.js`; `tools/test/perf.js` runs a second of it.

## What is deliberately left for later

Harlem & The Heights' commissioned art (see above), more call types, bridges and the other boroughs, terrain elevation, interiors, a rideable subway, longer authored stories than the regulars' four lines, cloud saves (a backup code covers moving devices for now) and leaderboards. The code is organised so each of these is additive (see "Extending it" in the README).
