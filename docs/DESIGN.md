# Skyhook NYC — design

## Goal

Make swinging through a real New York feel great with one thumb on a phone held upright, and make it a game: every shift asks for the best line across a real district against an opponent that flies it beside you, and the city is won back a district at a time.

The reference points were the traversal of open-city web-swinging games, and the run / draft / meta-progression shape of current mobile roguelites (Dicero!: every fight feeds a build of stacking skills; Lumi Master: a large collection where everything you find has a use, two-tap actions, portrait play).

## Pillars

1. **Honest swinging.** Lines attach to real buildings. No anchor in reach, no swing. That single rule makes the city itself the level design: avenues are highways, low-rise blocks force wall-runs and boosts, parks are a hazard you plan around.
2. **One thumb.** Hold, drag, flick, tap. No virtual buttons. Everything contextual hangs off those four gestures.
3. **Short shifts, long campaign.** A shift is four minutes on one district's order board, and one last call. A mod is packed before it and more are drafted along the way; every freed district adds a courier, a perk and a route tool.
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
- **Messages are rationed.** One toast per moment: a level-up and everything it unlocks is a single toast (`announceAll` in `src/game/game.js`). A pop repeated within a second stacks (`VAULT ×3`: words only, no points), with at most three on screen. A hint is shown at most three times a session, 45 seconds apart (`hintOnce` in `src/ui/hud.js`). One thing is said at a time (`saying`): coaching waits for silence, news waits for coaching, and a small lesson steps aside for both and comes back. What the sign's own number already shows (a drone knocked back, a bonus earned) gets a word over the action and no notice. Sound words have per-word cooldowns. There are no fights: Halcyon's drones are racers, not targets, and nothing shoots at the courier.
- **Nothing starts by accident.** A job needs you to stand still on its marker; a finished job will not restart until you step off.
- **A race starts at a gate, not on the clock.** Ring Rush and the rivals' races used to start the clock while you stood in the street with the first ring 15 to 40 m up, so the first few seconds were a scramble for height. Now the first ring is a start gate standing on the street (`courseRings` in `src/game/calls.js`: its foot just under the pavement, so a run or a jump goes through it), the clock waits for it, and the gate throws you on a ballistic arc into the next ring (`gateFling`: the speed you came in with plus a little, at 30 to 36 m/s across the ground, timed to arrive at the ring's height). The rings after it climb no more than 7 m and then 13 m a ring toward their cruising height, which follows the skyline. A rival waits beside you at the gate and starts with you.
- **No fail states while roaming, and no health.** A knock (a splash in the river, a clip) bails the trick chain, costs some Flow and knocks whatever is in the bag (a fragile delivery job loses six seconds); it never ends a job or a run. Tips are banked the moment you earn them. A missed job costs nothing but the attempt.
- **Money is one wallet.** Tips earned anywhere hire crew in the hub. On a shift the pay is the score: the number beside the clock is what the shift has paid so far, and in the open city it is the wallet.

Code: `src/game/openworld.js` owns all of it; `Run.startJob(site)` borrows the shift machinery for a single call; `src/ui/map.js` is the map; `src/world/crowd.js` the people.

## Core loop: couriers against the drone network

### Why

By the movement pass the city was a great toy: everything to swing on, everything to find, and nothing that made one way through it better than another. The fix was to make the one thing the game is about (getting across a real Manhattan faster and better than the obvious way) the thing every shift is scored on, and to give it an opponent that makes "better" measurable: Halcyon's delivery drones.

The first version of that had the opponent on paper only. A drone crossed above the roofs on a timer, the courier swung through the streets below it, and the two were almost never in the same picture. Measured, the middle race was won by 12 to 20 seconds, no race in the sample was a photo finish, Flow sat at its maximum 90% of the time, the best mods earned what none did, and a district could be lost again as fast as it was won. It was a delivery game with a countdown. The loop below is what replaced it, over several rounds of building, measuring with bots, and reviewing each round cold.

```
Hub ─► pick a district ─► pack 1 of 3 mods ─► SHIFT (4 minutes)
                            │  two orders up, a drone waiting over each       (nothing races yet)
                            │  take one (gold pin) ─► the drone goes too      (the sign: seconds ahead or behind)
                            │     on the way: do what the package asks, hit the drone, take a second order
                            │  first to the door (teal pin) is paid           (a win: streak +1, by 8 s +2; better pay, quicker drones)
                            │  beaten, or broken ─► half the streak (an ace is a bet: what it would have paid goes too)
                            │  deliveries 1, 3, 5, 7, 10, 13 ─► draft 1 of 3 mods (three others for a tenth of the pay)
                            │  last minute: everything pays half as much again
                            │  clock out ─► LAST CALL: one quick drone, five times the pay
                            ▼
                         Report ─► enough deliveries, ever? ─► SHOWDOWN: the flagship, first to 3 of 5 (or 4 of 7) stops
                            ▲                                      │  won ─► the district is free, or up a rank
                            └── 12 more, by a rule you pick ◄──────┘
```

### The race

`src/game/racer.js` flies a drone; `src/game/dispatch.js` says how quick it is.

- **It starts when you do.** A drone waits over every open order. Take the package and it goes. So nothing is lost by looking round, no race is decided before it begins, and the first thing that happens is the other one setting off.
- **A clock decides it, and one number says how it stands.** The order gives the drone so many seconds to the door (the distance as it is flown, with the climb in it, at the district's pace: `DRONE.v`). How far ahead of that clock the courier is, in seconds, is `margin`, and everything on screen is that number: the sign (*+4 s* in teal, *−6 s* in coral), *In front* and *It's past you* when it changes hands, and where the drone is in the picture.
- **The wall is in the number.** A door can be forty metres off and behind a tower. Races used to be lost there with *+14 s* on the sign: with the way open bots won 38 of 46, and with a building in front of the door 28 of 49. `src/game/approach.js` says what such a building costs, over it or round it, whichever is less. The drone is given that much longer when the order is made, and as the courier comes in the number counts what is really in front of them. The number is also the result: what the sign says at the door is what the race was won by. Told they are ahead halfway, a bot goes on to win four in five; told they are behind, a little under half. (A marker that pointed to the corner to go round by was built too, and measured: couriers who followed it were two seconds slower than ones who used their eyes, so it was taken out.)
- **It flies in your air.** Through the middle of a race the drone keeps to whatever open way the courier is taking, in front of them by a distance that is the margin made visible: a few swings ahead when level, further as it wins, alongside and then behind as it loses. It is in the frame for a quarter to a third of the open road, from one part in eight before. More than five seconds down it is beaten for now and falls away down the street for real, with nothing pointing back at it (it used to hang in the corner of the frame however far ahead you were, so a lead never looked like one); when it gains again it says so (*It's catching up*). The last block is flown by the clock alone.
- **A rubber band, on a short leash.** It eases off when it is well ahead and finds a little more when well behind (`EASE`, `PUSH`), so a race is still a race at the last corner. Measured in `tools/test/dispatch.js` with a kinematic courier: one a sixth quicker than the drone wins every order, by seconds; one who falls for eight seconds on the way has a photo finish, either way; one who falls for fourteen loses; one a quarter slower loses them all.
- **It can be hit, on purpose.** Boost at it inside 34 m and in sight (the boost homes, and the drone holds its line for it): three seconds, which the rubber band does not give back, and some Flow. Once a race. It takes a boost. Touching it used to be enough, and with the drone flying in front of you two knocks in three were accidents nobody had decided on; and it used to hand the boost back, which made ramming free.
- **A line to the door.** The last forty metres used to be the worst flying of the race: a courier at speed, over a pin in the street, circling down to it. Within 58 m of a pin with a clear view of it, a press throws the line right at it and hauls the courier in (`_doorLine` in `src/player/move_reach.js`), in under a second. It works on the door being raced for, on the next pickup and on a showdown's stops, and the way out is thrown along the front of the building, so the next swing is already begun. The pin wears a mark while it can be thrown at. So a race is a run of swings and then a throw, and when to throw is the last thing to get right.
- **The end is a moment.** The sign turns into the result and holds it before the next order takes its place. A win inside about a second is a photo finish (slow motion and a panel). A loss says by how much and what the time went on: *Beaten by 2.1 s · 6 s on foot*.

### Winning makes it harder and worth more

- **The streak.** Each win in a row pays 15% more and brings drones a twentieth quicker (`HEAT`). A win by eight seconds or more is a *clear win* and counts twice, so somebody the drones are too slow for is out of their reach in minutes and not in shifts. A loss halves it, and that is what a race is flown for: the number beside the flame drops where it can be seen, and the banner says it (*Beaten by 2.1 s · streak 6 to 3*). It is the courier's, not the shift's: it is there again next time, so it finds the level each player is at and stays a little above it. The Daily starts everybody at none. Closing the app in the middle of a race that is being lost counts as losing it.
- **And a floor.** With no streak left to lose, each loss slows the drones by a twentieth instead, up to five times, and a win takes one back (`EASE`). A weak bot on a new save finished two shifts in twelve before; now it finishes most of them and wins a little over half its races.
- **No strikes.** Three losses used to close the board. In practice winning the last call saved most of those shifts and three wins in a row wiped a strike, so it was a second set of books for the same thing the streak already kept, and it cut short exactly the shifts that needed the practice. A shift now ends when the clock does.
- **Aces are a bet.** From the third order or so about one in four has an ace on it: a red drone, a sixth quicker. Beat it for double pay and two deliveries' worth toward the district; lose, and the same sum comes out of what the shift has made (`stakeOf`; never more than there is). The sign has both halves of it before it is taken (*±258*), and through the race (*+291 −258*). It used to cost the whole streak, which sounded worse and measured better: taking every ace was always right. Now it is right for somebody who wins two aces in three and wrong for somebody who wins half, which is a thing a player can know about themselves.
- **The arc.** The drones find 8% more over the four minutes, the last minute pays half as much again and the music picks up its feet, and then the last call: one order, close by, against the quickest drone of the shift, for five times the pay and three deliveries' worth. (What a losing shift has slowed the drones by does not count for it: there is nothing to be had by throwing races first.)
- **Where that comes out.** Bots, over some 180 shifts: a casual one that never boosts wins 59% of its races (51% in Harlem to 67% in Midtown), one that sometimes boosts at the drone 68%, a skilled one 75%, a weak one on a new save 53%. Between a quarter and a third are decided by less than three seconds. Showdowns go to the casual bot 58% of the time (seldom in Harlem, the last), to the one that sometimes boosts 82%, and to the skilled one nearly always; six in ten of the casual one's go to the last stop.
- **Skill pays.** Flow used to be a bar that filled. It leaks now, faster the fuller it is, and is worth up to half as much again; boosts with no charge left burn it. A skilled bot earns about twice what a casual one does on the same shifts; before, it earned 12% more.

### Packages change the swing

Every package asks for one thing on the way, and pays up to half as much again for it, building on the sign as it is earned (`ASKS` in `src/game/packages.js`). It is what makes one race different from the next: the same six blocks are flown low with a bouquet, high with balloons, and without once touching down with glass.

| Package | District | What it asks for | How it handles |
| --- | --- | --- | --- |
| Parcel | everywhere | tricks | |
| Coffee tray | everywhere | perfect releases | spills on a hard landing, or a line snapping tight past five g |
| Hot food | Midtown | dives, each caught on a line | |
| Fragile | Chelsea | never landing | hard landings and wall slaps crack it |
| Express docs | Financial District | winning by five seconds | a quicker drone, with no rubber band to keep it close |
| Balloons | Uptown | flying high | floaty (gravity × 0.6), and the wind shoves you about |
| Bulky box | Harlem & The Heights | knocking the drone down | heavy (gravity × 1.2), slower swings, no tricks |

Each district brings its own kind on top of what the earlier ones brought (`packagePool` in `src/game/packages.js`), so the bag gets harder to fly as the city is won back. The bag flies as its heaviest item.

Each district also has one package that only its own shifts hand out (`DISTRICT_SPECIAL`), so a district's board has a flavour of its own:

| Package | District | What it asks for |
| --- | --- | --- |
| Curtain tickets | Midtown | being there before the curtain, a little ahead of the drone's own time |
| Wet canvas | Chelsea | flying fast: it dries the paint |
| Pizza | Downtown | keeping moving |
| Sealed bid | Financial District | never touching the street |
| Bouquet | Uptown | flying low, out of the wind |
| Cat carrier | Harlem & The Heights | running up walls, and landing softly |

A second order in the bag pays half as much again on both, and slows both drones to 70%: the shift's biggest choice, and it was the easiest to miss. It has to be close by (150 m) to count, or it was only ever free money. So it is put where it is decided. An order that is on the way says what it adds and what lead it would leave (*+166*, *then +3 s*) over its own pin in the street, and its ring opens out to be seen from the air (`_bet` in `src/ui/dispatchhud.js`). Off screen, the same is said by the small sign down the side, framed in teal. In a race that is the only other order shown: the one on the way, or a special one, or the nearest. Two packages can also work together (`bagCombos`): **Lift** (balloons carry a box, so the bag handles like an empty one), **Padded** (a box takes 40% of the knocks off glass) and **Pair** (two of a kind pay 10% more each).

### Customers and regulars

Every order has a customer and a line from them on the card (`src/game/customers.js`): a note that fits the package (*Buzzer’s broken: knock twice.*; *Curtain’s at eight. It’s ten to.*). A quarter of the orders, never the Daily's, come from one of twelve **regulars**, two to a district, who each have a story in four lines told one delivery at a time: Dolores and Benny in Midtown, Mara and Theo in Chelsea, Rocco and Juno Downtown, Ashby and Gloria in the Financial District, Adeyemi and Kofi Uptown, Bev and Wills in Harlem. The last line of each waits until their district is free, so the campaign shows up in the people as well as the print. Progress is kept in the save (`regulars`), and the shift report counts the regulars served. Customers draw from their own random stream, so adding a line never changes a seeded shift's orders.

### The city resists

- **Wind lanes.** One-way streets blow the way their traffic runs, steady (a courier can plan on it), stronger down a wide avenue than a side street, and only below the roofs; two-way streets and avenues off the grid get the old gusting wind. The HUD shows *» Tailwind* or *« Headwind* when it is pushing. Fifth and Seventh blow downtown, Madison and Sixth uptown, even-numbered streets east and odd ones west, as in the real city (checked in `tools/test/dispatch.js`).
- **Gridlock.** On foot in the street during a shift the courier wades at half speed, so a fall costs real seconds.
- **Parks** have no high anchors, as before: a route across Central Park is a decision.
- **Rain shifts** (once the Gecko Soles are in the kit) pay half again and make every wall slick.
- **Each district has a rule of its own on every shift** (`STREETS` in `src/game/dispatch.js`), a gentler form of the one its flagship races by. Each one asks for a different way of flying or choosing: Chelsea's doors are mostly on the roofs, so height is worth keeping; Downtown's street is jammed solid, and an order that never touches it pays a quarter more; in the Financial District an order is worth most as it comes up and less every second until it is taken, so it is where you go next that pays; Uptown is a storm one shift and a gale down the one-way streets the next; and Harlem has two of those at a time (three once it is free and up a rank).

### Flow and tips

There is no points score: a shift is measured in what it paid. Flow (0–100, five tiers) rises from perfect releases, dives caught, tricks, close passes and deliveries, and leaks all the time, faster the fuller it is: the top is somewhere to visit, not to live. Every tier past the first adds an eighth of an order's price to it, shown beside the pay as what it is (*+38%*). A boost with no charge left burns a tier of it (20), and is a bigger one than the free kind. Over 50 shifts each, bots that burned only when they were behind earned 2,959 a shift, ones that never did 2,896 and ones that always did 2,767: burning is about an even trade, and a habit of it loses a little. It is for the race a second would win.

### Music follows the shift

Each district plays its own take on the shift music (`DISTRICT_MUSIC` in `src/audio/audio.js`): which of the two action tracks, a slightly different speed, and a colour from a high-pass and low-pass filter pair (Downtown's is a narrow, photocopied band, the Financial District darker and slower). The perfect-release stab is played in the district's key and wave. The mix also follows the multiplier: at the first tier the music is muffled, it opens up through the second and is full by the third, and at the top two tiers it pushes on a little faster. The open city plays the tracks as recorded.

### The campaign

Every delivery made in a district counts toward it for good (`got` in `src/game/campaign.js`): nothing Halcyon does takes one away, and a shift that goes badly still leaves what it delivered. At 10 in Midtown, up to 24 in Harlem (`NEED`; an ace's counts twice), its flagship comes out for a **showdown**: first to three of five stops, or four of seven, one live at a time, each claimed by whoever gets there first. Each stop is a race of its own: wherever the last one left the two of them, they set off within a second or two of level, and the flagship goes harder for every stop it is behind and easier for every one it is ahead (without that, whoever won the first stop won them all). About half the showdowns a casual bot flies go to the last stop. It was a share of recent deliveries before, which a weak player could push back and forth for ever without a showdown coming. The flagship flies the way the drones do and is read off the same sign, and one mod is packed for it. A shift is saved as it goes, so an app closed in the middle of one loses nothing that was handed over. Each flagship races by a rule of its own (`RULES` in `src/game/showdown.js`), so the six showdowns play differently:

| District | Rule | What changes |
| --- | --- | --- |
| Midtown | Opening night | nothing: a straight race, with a marker on every stop. It teaches the one new idea, that the flagship can be knocked back |
| Chelsea | High line | every stop is a tall roof, and the flagship cruises higher to reach it |
| Downtown | Gridlock | the avenues are jammed: on foot in the street a courier barely moves |
| Financial District | Compound interest | every stop it takes makes it quicker; every stop you take slows it |
| Uptown | Storm front | rain and the lights out for the whole race: slick walls, heavy air, and no marker, only a searchlight on the skyline (the sign has the address and the distance, and no pointer) |
| Harlem & The Heights | The whole board | jammed streets, rain, and a flagship that gets quicker with every stop, whoever takes it |

Win, and:

- the district is **free**: its colour comes back in a wave from where you stand (Halcyon's districts are drained and cold until then), Halcyon's coral boards and banners peel off its walls as the wave reaches them (`src/world/billboards.js`), and the people in the street turn and cheer;
- the next district opens;
- a **recruit** joins, and in the open city waits on a roof near the district's heart, a cut-out in their own hoodie under a pin of the same colour, until the hero drops in to meet them: a line about the flagship you beat and a cover for the City tab (`src/game/recruits.js`). Each has one movement perk (Rosa a wider perfect window, Kenji drones a beat later, Sol a stronger tailwind and weaker headwind, June a faster reel, Nico a bag of three, though the drones leave a second sooner for them, Imani higher bounces that give a boost back; Tobi, the first, has steady hands for glass and coffee, and Ari, who joins when every landmark is found, sees hidden perches and picks up from further off);
- its **route tool** goes in the kit for good (`src/game/gear.js`): Coil Springs (a mid-air jump) for Midtown, the Long Line (a 98 m tether becomes 108: sky drops on supertall roofs, which pay 60% more) for Chelsea, Gecko Soles (grip on wet walls: rain shifts) for Downtown, Rocket Heels (a second air boost) for the Financial District, the Fold-out Wingsuit (a glide) for Uptown and the Winch Reel (a faster reel, longer zips) for Harlem.

### Ranks: what a free district is for

Freeing a district used to be the end of it. Now deliveries there go on counting, and every twelve bring its flagship back for a rematch (`AGAIN`, `RANK`, `ranked` in `src/game/campaign.js`). Beat it and the district is up a rank: Midtown II, Midtown III, up to nine times. A rank is another district's rule on top of its own, drones 4% quicker, everything there paying 15% more, and 150 tips.

- **The rule is picked.** The report puts up two (`rulesOffered`), never the one it was flown by last, and the district is flown by it until the next rank; from the fourth, the last two hold at once (`rulesOf`). Each rule has something in it for a courier who flies to it (a roof pays a tenth more, an order that never touches the street a quarter, a wet shift half as much again, a fresh order 60%), so what Midtown IV is like is somebody's own doing.
- **It brings mods.** Eight of the 23, the ones that change a shift most, are won and not levelled into: one or two from each district's first rematch (`MOD_FROM` in `src/game/mods.js`). New things used to run out at about the fifteenth shift, before the campaign was over; now the last of them comes from the last rematch. A save that already had them keeps them.

So Midtown in week three is not Midtown in week one: it has roofs to climb to, or a gale down it, and mods in the draft that were not there before. A lost rematch costs nothing and makes the next one a little easier.

**One tap back in.** Losing is when a player decides whether to go again, so nothing stands in the way. A lost showdown shows each stop and what it was lost by (*1 −2.1 s*, *2 +4 s*, *3 −0.6 s*), and its first button is *Race again*: the same mod, and none of the ceremony. A finished shift's is *Next shift*.

**Winning a district back is watched.** The camera leaves the courier and rises over the roofs while the colour goes out across the district, with its name over it, before anything is counted (`_freed` in `src/game/game.js`). It is what the whole campaign is for, and it used to happen behind the report.

### Colour is what a delivery wins

The campaign's prize was colour, but it used to arrive only when a district was freed, three or more shifts away. Now it is what every delivery does:

- **The fall.** A new save starts over a city in full colour. A short lesson (hold, let go, steer) with nothing on the clock, then Halcyon comes: the colour drains in from the edges and stops at a small pool round the courier. The first order is alone on the board, close by, and prints the first blocks back.
- **Blots.** A delivery on held ground bursts colour over about 215 m round its door, more with Flow, a stacked order or a photo finish. The blots are kept in the save (60 a district) and drawn into the same held map the liberation wave uses, so they show in the world, on the shift report's map and on the billboards (which come down).
- **Raids.** With two districts free, Halcyon comes back for one after three quiet shifts (two once the whole city is free): three grey stains, one more for every shift worked elsewhere, up to six. It takes nothing for good, because losing a district you had won would punish a player for playing the campaign in order; it is a reason to go back with a stronger courier. Orders there go to the stained blocks, pay a quarter more, and each delivery washes a stain out. The last pays 60 tips a stain.

### Surprises

Two of three come up in a shift, at about 1:10 and 2:40 in, from dice of their own and never on a first shift: a priority order at three times the pay with an ace on it, a payroll drone running down an avenue with tips in it, or a blackout that leaves every drone stuck in the air for seven seconds, kept for when one is racing you.

### The open city: scouting

The open city is where routes are learned. Every crown, washing line, climb and crane found there is pinned on the city map and the minimap (a shift shows the minimap with a scout on the line, or if asked for in Settings), and with Ari (or the Shortcut Sense perk) the unfound ones show too. The courses are route training (`train` in `src/game/courses.js`, shown on their markers and map cards): Laundry Day teaches the low lines across the yards, the Crown Tour Midtown over its crowns, Awning Alley a block clear of the gridlock, the sky routes square to square without touching the street and the Summit Runs roof to roof over a district's tallest towers, and everything touched on one is pinned like any other find. Its other jobs and collections stay, optional. The Drone Sweep job was cut: drones are racers now, not targets. Hot Pursuit is a game of tag: swing or fly right through the thief three times (a second apart), and it speeds up and drops tips at each tag.

### Mods (23)

Four families, each tied to the loop: **swing** (perfects that give a boost back, swings that build speed, harder boosts, dive bursts, a glide), **flow** (cheap boosts, tips for tricks, all or nothing at the top), **package** (double for what a package asks, double for two at once, a loss that costs nothing) and **route** (a head start, drones that stay down, a line to the door from half as far again, a bigger prize for an ace). One is packed before the shift (a first shift skips it), and drafts come after deliveries 1, 3, 5, 7, 10 and 13: early enough that a shift gets some use out of its build. If none of the three is any good, three others can be had for a tenth of what the shift has made (40 tips at least), and twice the share each time after. One is packed for a showdown too, from the ones that do something there.

A mod changes what you do, not how big a number is, and several pay for the race itself: Head Start pays for the seconds you win by, Relay for a second delivery close on the first, Wrecking Ball for beating a drone you knocked down. When the best six were flown against none by the same bot they came out level, so the ones that only nudged a number were cut or given a rule. Then one of them (delivering from 40 m away) was worth more than any other three, so that was made a longer throw of the line, which still has to be aimed. Measured over 32 shifts each, a bot with mods earns a quarter to a third more than one with none; but one that picks them at random does as well as one with a list of favourites, so which to take is a matter of how you like to fly more than of what pays. Bonuses that last the whole shift (Rush Hour, rain, the Red Ledger) add up rather than multiply.

### Meta-progression

- **Courier level** (XP from a shift's pay and the calls done: `XP_PER_TIP` in `src/game/run.js`, calibrated with `tools/test/shift.js` so a finished shift gives about what it did when shifts were scored in points): unlocks the plainer half of the mods into the pool; the rest are won in rematches.
- **The kit**: six route tools, one for each district, owned once it is free and always on: no levels, slots, loadout or upgrades (checked in `tools/test/unit.mjs`). An old save that freed a district has its tool. A draft never offers the wingsuit or springheels mods once the kit grants them.
- **Crew**: one recruit per freed district, each with a perk.
- **Keepsakes** (`src/game/keepsakes.js`): what tips are for, and what the regulars' stories come to. Six **charms**, one a district, worn one at a time, each a trade (Cue Light: a much wider perfect release, and no kick from any other). Nine **lines** for looks: a bought line is drawn twice as thick as the plain one, because one drawn at the usual two pixels could not be seen. All go gold in the release window. Each regular gives theirs with their last line; tips buy any of them. The daily ignores both.
- **Postcards**: 76 landmarks, one City page per district (bucketed by where each stands on the district map). A whole page is celebrated; no stat changes.
- **Best pay**: each district, and each day's Daily, keeps the best a shift paid.
- **Stars**: two for five deliveries, three for eight with no more than two lost, or for a won showdown.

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
| Crowns, pyramids, crane cabs | You can stand on them. The camera pulls back for the view, the perch goes on your map, and a chain of four or more that ends on a crown at golden hour or sunset is kept as a picture in the City tab. | `_perchLand`, `_perch` in `src/game/game.js` |
| Corner whip | At speed, a corner you could whip round is marked on the building up to 28 m ahead (only where the turn and the cross street beyond are clear). Hold and steer toward it: the line goes onto the corner, straightens you along the street and hauls you in, goes taut as you come abreast, and carries you round on an eased curve onto the cross street, where it slings you on. Let go, or steer away before it bites, to call it off. The camera follows round on its springs. | `whipScan`, `_whipTick`, `_whip` |
| Reel | Drag up on a held line to reel in (a tighter, faster arc), down to let it out (lower, down to cab-roof height). | `_swing` |
| Cling and kick | On a wall, drag down to cling where you are; swipe to kick off that way. | `_wallKick` |
| Skims | Swinging low over a bus, a cab or an awning tags it for a little speed (and the cab honks). Cab and bus roofs can be stood on and ridden. | `_skim`; `_surf` in `openworld.js` |
| Roll and stick | A tap just before touching down rolls out of the landing with the speed. A hard landing at the end of a long chain, held still, is stuck: the frame freezes on it. | `_queueRoll`, `_roll` |
| Tempo | Perfect releases back to back build a tempo (up to four): the hero's own beat is added over the music (a hat on releases, a kick on catches, bass at the bottom of the arc, a stab on perfects) and the print pulls into register. A sloppy release loses it. | `_beat`; `AudioEngine.beat`; `uTempo` |

Each of these is a link in the trick chain with its own name (LINE RIDE, LINE SPIN, BOUNCE FLIP, SCAFFOLD RUN, VAULT, WALL KICK, JIB RIDE, SLINGSHOT, SPIRE WHIP, SPIRE SPIN, CORNER WHIP, SKIM, ROLL, STEAM LIFT), and the ones that make sense on their own open a chain. A trick swiped off a spire is a SPIRE SPIN; one swiped just after a bounce is a BOUNCE FLIP.

**Move cues.** A move you can make right now is signed over the hero: a small dark sign with the gesture's glyph and, while you are learning it, its name (Hop off, Jump, Spin on a washing line; JUMP OFF, KICK, CLING on a wall; CORNER WHIP; ROLL; SINK IN over an awning; LET GO · SLING on a jib or spire; ZIP UP, then HOLD · LAUNCH as the line hauls you up; TRICK; REEL). Where the move goes somewhere, the place is marked too: the corner you can whip round, the ledge a tap would zip you to. One cue shows at a time, picked by what is most urgent (a pin near enough to throw at, the surface you are on, then a corner, then the ground coming up), and each shows exactly as long as the move's own window is open, so a cue on screen always means the gesture works now. The roll and the awning press open 0.42 s before touching down, long enough to see the cue and act on it. The cues fade as you learn: after three of a move the words go, after twelve the sign goes too, and the counts are kept in the save. Settings → Comfort → *Move cues* has *While learning* (the default), *Always* and *Off*; the corner mark stays in every mode but Off, since it is the only way to know which corners will take a whip. Code: `src/player/cues.js` (which cue, and how well you know it), `_cue` in `src/ui/hud.js` (the sign and the mark).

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

Everything the camera passes close to is modelled for the game in Blender, from code, at its real size, in a detailed version for near the camera and a light one for the distance. The two hand over through a dither (each pixel shows exactly one of them across a short band), so nothing pops.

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
- **Painted far, modelled near.** Each kind of part has its own reach and a cap on how many are drawn: up to 2,400 landings within 170 m, 900 window units within 120 m, 1,800 brackets within 110 m and so on, with the reach pulled in to the cap'th nearest one in a dense block. Inside it the parts are modelled; outside it the facade shader paints them, and across the band at the edge each pixel shows exactly one of the two through a dither, the painted one dissolving the other way round. The stand-in boxes on the roofs fold away inside the plant's reach. Within the nearest 35 to 60 m the parts are detailed and throw shadows; beyond, the light landings' railing panels print as a grille so a stack does not read as a black slab.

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
- **What no outline can be is modelled** (`tools/blender/landmark_kit.py` with `lm_tops.py`, `lm_street.py`, `lm_harbour.py` → `assets/models/landmarks.glb`): the Chrysler's seven stainless vaults with their sunburst ribs and the lit triangular windows; the Empire State's mast, glass cap and antenna; One World Trade's glass parapet and white spire; the Woolworth's Gothic crown; the MetLife Tower's loggia, pyramid and gold cupola with its four clock faces; New York Life's gilded pyramid; 40 Wall's copper pyramid; the Radio City marquee wrapping the corner of Sixth Avenue and 50th Street, lined with bulbs and neon, and the blade sign over it; Grand Central's Beaux-Arts front with its three great windows, clock and crowning group; St Patrick's twin spires, rose window and slate roofs; the Washington Square Arch; the Oculus's white ribs; the statue in the harbour on her pedestal, turned to face the Narrows. The pieces are placed from `world.json` (`marks`) and drawn through the same two batched meshes as the rest of the architecture kit, so they add no draw calls; their light versions are drawn from anywhere on the island, the detailed ones within 450 m, and after dark they are floodlit like the tower tops, the bulbs, neon and windows lit on their own. The sixteen pieces come to about 35,000 triangles detailed and 3,500 light, a 1.8 MB file; over Bryant Park, in sight of Grand Central, the scene stays inside its budget of 270 draw calls and 700k triangles.
- **Felt where it is drawn.** A modelled piece stands on hidden boxes that match it (they collide, carry you and take a rope, but are not drawn); the lofted walls are felt the same way, as a stack of their sections. The arch keeps its opening clear, so you can swing through it. The needles are pivots to whip round: the Empire State's mast, the Chrysler's needle, One World Trade's spire and the rest.
- **Names on the right buildings.** The landmark table names its buildings itself, so the Seagram's label is on the Seagram and not on a neighbour, and the general name list leaves them alone.

Architecture only: no signage, logos or liveries are reproduced, and the blade sign over the marquee says only MUSIC HALL. A commercial release may still want to check the trademark position on recognisable buildings (some owners register their buildings' likeness), which is a question for a lawyer, not for the code.

## Art direction: one look

The city, the people in it and the interface are drawn by one hand. The game had grown a comic print (dots, hatching, colour plates out of register), a printing medium for each district, a drained print for held ground and an interface in a style of its own, each good alone and none of them the same picture. Those are gone. What is left is one way of drawing, kept to everywhere, and eight rules that say what it is. The research behind them (small teams with a strong look: Alto's Odyssey, Firewatch, Sable, Rollerdrome, Mirror's Edge, Kill Knight) came down to the same advice each time: pick a few rules and never break them.

1. **One technique.** Flat colour in two values to a plane, sun and shade; soft air between; a thin tinted line on near edges. No dots, hatching, grain, paper, bloom or motion blur.
2. **The hour picks the palette, the district leans it.** Six hours (`TIMES` in `src/world/sky.js`), each about sixteen inks with fixed roles. A district moves the light a little warmer or cooler and gives the shade its hue (`lean`, `tone` in `src/world/media.js`). Neither changes how anything is drawn.
3. **Depth is air.** Each step back loses contrast, detail and line: first towards the hour's air colour, then into the sky that is really behind it (`air`, `layered` in `INK_GLSL`). Streets hold mist and towers rise out of it. Past the streets that are built in full, the 43,000 low buildings stand as plain boxes of their real footprint, height and colour (`src/world/farcity.js`), so there is a city under every skyline.
4. **The courier is first.** The most saturated thing in the frame, and the only one with a heavy line: dark by day, pale after dark, and with the sun low whichever stands off what is behind them at that moment (`_backdrop` in `src/player/avatar.js`). A dark bag with one pale band gives the back view, which is the one you play, a shape of its own. Nothing in the city uses the hoodie's yellow-orange at that strength: cabs are a paler, greener yellow, and awnings, brick and painted signs are held back. The figure keeps 3:1 against what is behind it at every hour (tested).
5. **Coral is Halcyon.** Its drones, its flagships, its markers, the boards and banners it hangs over the districts it holds, and `--bad` in the interface (`INK.coral`). Nothing else is.
6. **Quiet planes.** Roads, roofs, walls and skies are allowed to be empty. Detail sits at edges and at street level: kerbs, patches and gutters in the road, laps in the roofing felt, fire escapes, parked cars, shop windows.
7. **Held is the same picture with its colour drained**, sky included; free is the hour's colour come back.
8. **One voice.** Archivo, near-black, taxi yellow, in the interface and on the lettering in the world.

**Light**

- A wall is lit or it is not. Its material (brick, limestone, cast iron, glass) gives the colour and `grade` in `src/world/cityrender.js` takes it into the hour. Shade is never the same colour made darker: it moves towards the hour's shade ink.
- A tower loses its windows with distance, never its storeys: past the point where a window is a pixel it is drawn as floors and the piers between its bays, further on as a few broad courses, until the haze has it. At night the lit rooms close up into short warm dashes along the same floors.
- Shadows are cast by the sun from two maps (`src/world/shadows.js`), a wide one for the blocks around and a near one, 84 m across and drawn every frame, for street furniture and the courier. On the ground the courier throws a real shadow (none on a wall the sun only grazes, where it would smear), and every edge is cut clean and a little rounded rather than following the steps of the map (`sunTaps` in `src/world/sky.js`); in the air a thin ring on what is straight below says where they would land.
- After dark, unlit walls are held down to one dark value, a fifth to a quarter of the windows are lit, in runs, and each street lamp lays a warm pool on the road that is gone by its edge (`src/world/fixtures.js`).

**Weather**

- Rain comes out of a closed sky: one flat deck of cloud slides over the hour's colours, and the sun, moon and stars go behind it (`uWet` in `src/world/sky.js`). A drop is never wider than two pixels of a phone's screen or longer than forty.

**The street**

- Kerbs are about half full of parked cars, the same ones in the same places every time (`src/world/parked.js`). Within 34 m they are the fleet's own models; out to 230 m one simple car stands in for all of them in a single draw call, and it stands in for moving cars past 54 m as well. On foot the courier is turned aside by them, and moving cars stop behind somebody standing in the lane. No car is drawn between the camera and the courier.
- The wider one-way streets have what the city's have: lane arrows, a parking line, manholes, patches, and on two in five of them a green bicycle lane.
- On foot the camera comes down and levels out, so a street is a place and not a floor.

**Roofs, yards and screens**

- A roof is felt in long rolls, a pale coat or loose gravel, whichever the building drew; a back garden is split into its houses' own strips, each with a surface of its own. Neither is a pattern you can count.
- The screens round Times Square carry eight adverts for things that do not exist (`src/world/adverts.js`), each one picture, a word or two and three flat colours. They are hung in order, so no two alike are side by side.

**Motion**

- **Animation flows, and holds on the accents.** The hero is posed every frame, so a swing or a run never stutters; held frames are kept for the moments that earn them: a trick landing its shape, the line biting, a hard landing and a hit each stop the pose dead for three or four frames while the body carries on. Posing on twos throughout (twelve drawings a second, as in hand-drawn film) is a choice under Settings, *Hero animation*. A new clip always shows its first pose at once.
  The body moves on top of the clips (`src/player/motion.js`, driven from `src/player/avatar.js`). This is what film and game animators do to make a rig feel driven by physics rather than played back. The research is in `docs/ANIMATION.md`.
  - **Clip changes are dead blends, not cross-fades.** The new clip takes over at once, and the old pose carries on with its own motion, slowing, as it eases in. There is no hitch, and an interrupted change starts again from what is on screen.
  - **A trick is driven by how far through it is.** The tight and open shapes run together. The body coils against the turn and the chest leads it round while the legs trail. The shape opens from a third of the way round, so the slowing turn reads as the body opening out. A corkscrew turns about a tilted axis, so it wobbles like a cork.
  - **The limbs follow through.** In the air they follow the clip a little loosely, so a shape flung open overshoots. The spine, head and arms lag the body's turns and swing against its jolts (a line biting, a landing).
  - **Hands and feet reach.** The gripping arm straightens along the rope as it takes the weight, and the free hand reaches up for the next line before letting go. The legs reach for the ground in the last moments of a fall. On landing the hips sink over planted feet.
  - **The spin and the eyes.** The turn spins about the centre of mass measured off the bones, so a tuck spins about the ball the body has made. The head looks where the hero is going. On a line the legs trail like a second pendulum.
  - **Held frames hold.** Every layer starts again from the clip's pose each frame, and holds with the held frames.
- **Hits are timed, not flashed.** A good swing (a perfect release), a signature trick, a banked chain, a hard landing or a flagship beaten to the door eases the world into a beat of slow motion and back (`beat` in `src/game/game.js`: down to as little as 0.4 of its speed over 0.08 s, held a tenth of a second or so, and eased back over 0.3 s), with gold lines streaming past and a firm tick in the thumb; a perfect release also breathes the lens out with the speed and leaves a short trail of after-images off the line. A heavy catch or a stuck landing is the same beat, deeper and shorter (hit-stop, eased, never a frozen frame). There is no impact flash: on a phone it read as a glitch. Dashes leave after-images, fading copies of the pose in the hoodie's colours; a trick's whip leaves a tighter, quicker fan of them, a smear.
- **Motion is drawn, not blurred.** Speed is a few pale tapered lines at the edge of the frame (part gold as Flow climbs); a line biting is a small star; a landing is a ring, a hard one a crack. No motion blur.

**Lettering** (`src/ui/letters.js`)

- **Sounds are words, and rare.** A slam, a drone knocked off course, a burst package or balloon and a flagship beaten each set an original sound word (THOOM!, KLONK!, SPLASH!, KA-BLAM!) beside the courier in heavy Archivo with a dark edge. The smaller ones are off unless Settings → Display → On screen in play is *Everything*. Each word has its own cooldown, no two land within 0.9 s, and there are never more than two. They hold still under reduced motion.
- **Places get title cards.** Discovering a neighbourhood sets its name across the skyline ahead. A card waits for a headline to clear, and goes while a move is being taught. The count goes with the place name at the foot of the screen.

**Figures and markers**

- **People are models, not cut-outs.** The six rivals and the recruits on the roofs are the crew's own bodies: a recruit in their own clothes, a rival with theirs dyed two values of one ink (`src/player/figure.js`; skin, hair and shoes are left alone), so at any distance you know who is racing you.
- **Halcyon's machines** are dark, flat and edged in coral, with one eye. The drone you are racing never shrinks past a readable size and draws a coral streak behind it. The six flagships (`src/game/flagships.js`) are one family with six bodies, each made of what it runs: a theatre marquee under its arch (Marquee), a glider that is all wing (Skylark), a gantry of signal heads (Gridlock), a bank with columns and a stepped tower (Ledger), a striped parasol with a cabin under it (Canopy) and an orb inside a crown (Halcyon Prime). They share a slate hull, one eye, Halcyon's diamond on the back, ducted rotors and a rail round the belly, and the notices hang from that rail, one for every stop of the race (`src/game/boards.js`). They are built in code from flat facets, each one value of its colour by the way it faces.
- **A showdown opens face to face.** The courier is put where the roof has open air in front, room for the camera behind and no tank or plant between (`faceOff` in `src/game/showdown.js`). The flagship comes down out of the sky, stops in front of them and looks them over while the count runs, and the camera holds close with the courier on their feet.
- **The payoff is framed.** Make a delivery on foot and the camera drops and looks up at the blocks coming back in colour for a moment (`lookOut` in `src/player/camera.js`). With the courier's back to a roof's edge it looks from higher up, over the parapet, and a shift never starts in that spot. The end-of-shift photo prefers a frame with a skyline to one looking straight down.
- **Markers are pins, not towers.** Jobs, stations and postcards each get a small emblem that always faces the camera; its shape carries the meaning (diamond job, ring station, square postcard), and the minimap and map use the same shapes. From afar it is a pip of fixed size over the rooftops; at mid range a thread runs down to its spot; close in it settles and a thin ring shows on the ground. Reduced motion holds them still.
- **People and props never pop, and are never half there.** Pedestrians arrive out of view, or grow up from the pavement in a moment, solid all the way; far props go with the haze; whatever is falling through the air (tape, leaves, rain) stays clear of the lens.

**The name, the icon and the link**

- The name is drawn, once (`tools/gen_mark.py` writes `assets/icons/skyhook.svg`): heavy Archivo leaning like a ballpark jersey, and the tail of the y thrown out under the rest as the courier's line, ending in the hook. It is on the loading page, the front page, the share picture and the link preview, and nothing else is set like it.
- The home-screen icon and the link preview are the game's own picture, shot at dusk with the camera just behind the courier. If the look changes, they are shot again.

**The city is loud, the interface is quiet.** What the interface is, and why, is in [its own section](#the-interface).

- **One job per screen.** Every screen has one yellow button, in the same place at the foot, under the thumb. Everything else is grey.
- **Two greys, white, and three colours that mean something**: yellow for what is yours and what to press, teal for a drop-off or a gain, coral for Halcyon. Colour never carries a meaning alone.
- **One face.** Archivo, in sentence case, never smaller than 13 px, at 4.5:1 or better (`tools/test/a11y.js` checks all three).
- **Progress is a line with stops.** The race to a door, the six districts and the orders of a shift are the same drawing.
- **One headline at a time.**

| District | Its shift | Leans |
| --- | --- | --- |
| Financial District | Brass Hour, low gold sun | brass light, green-blue shade |
| Downtown Loop | Harbor Blue, midday | salmon light, blue shade |
| Chelsea & Flatiron | Mint Morning | peach light, sea-green shade |
| Midtown | Marquee, sunset | rose light, violet shade |
| Uptown | Slate & Signal, under cloud | straw light, park-green shade |
| Harlem & The Heights | Midnight Edition | brass light, indigo shade |

Adding an hour means adding one palette; adding a district, one `tone`; adding an object, picking from the inks and leaving coral and the hoodie's yellow alone; adding a screen, the pieces in `src/ui/bits.js`.

### Held and freed districts

Halcyon holds districts and the player frees them one by one, so the picture says which is which. **Held** ground is the same drawing with about seven eighths of its colour gone and the rest cast in cool grey, its sky with it. What was told apart by hue has to be told apart by light, so the grade works like a black-and-white film with a yellow filter: warm things go up, cool ones down, and the middle greys are opened out; at night the lit windows go to a pale office light. Down the walls of its streets hang Halcyon's coral banners, over a hundred to a district, and boards stand on its roofs (`src/world/billboards.js`), so it looks occupied and not just grey. The courier, the markers, Halcyon's coral and anything else that must read keep their colour: they leave alpha 0 in the frame (`keepColour` in `src/core/toon.js`) and the grade leaves them alone. **Freeing** a district floods the hour's colour back from where you stand over about three seconds, a little richer just behind the front, and tears the banners down as it passes; with reduced motion it is a quick fade. Each delivery does the same for the blocks round its door. It is one step of the final pass (`heldGrade` in `src/player/heldpass.js`, one texture read, no draw calls). `world.media.setHeld`, `liberate` and `isHeld` are in `src/world/media.js`, and `?held=all`, `?held=none` or `?held=midtown,fidi` sets it from the address.

![The same Midtown view held, mid-way through being freed, and free, by day and by night](img/held-districts.jpg)

### What makes a district itself

Not a filter: what is really there. Its buildings, its shop signs, what people wear, what is hidden in it and who races for it. Each piece is keyed by the district's id in `MEDIA` (`src/world/media.js`); the ids (`engraved`, `photocopy`, `silkscreen`, `neon`, `picture`, `relief`) date from when each district was printed in a medium of its own, and saves are keyed by them, so they stay.

- **The district map** is built at load from the 38 real neighbourhood outlines in `assets/data/places.json`: one weight per district, blurred so they meet in a band about 150 m wide, in two small textures that shaders read by world position.
- **Quiet ground.** The 9/11 Memorial and the island's burial grounds (the African Burial Ground, Trinity and St. Paul's churchyards, the Marble Cemeteries, the First Shearith Israel Graveyard and Trinity Church Cemetery uptown) are left alone: no jobs, summits, calls or pieces are placed there and no sound words are lettered over them.
- **The locals' wardrobe** (`wardrobe`): Downtown's black, denim and plaid; FiDi's navy, camel and white shirts; gallery black with one loud colour in Chelsea; Midtown's night navy; Uptown's camel, cream and tweed green; Harlem's umber, linen, mustard and brick, worn every day.
- **What is in the air** (`DRIFTS` in `src/world/ticker.js`): ticker tape down FiDi's canyons, leaves uptown. Reduced motion keeps the air clear.
- **Rivals only race.** They never fight, and nothing happens to them. Beat one and you win their tool and their **ink**: the courier's line and trail in that colour (`src/game/inks.js`, Courier → Inks). It is only ever put on by choice.
- **Finish a district's main set** and it can be read, and its view on the Play tab can be seen at any hour of the day, not only its own.

| District | Rival, and where they wait | Main set | Side set | Flagship |
| --- | --- | --- | --- | --- |
| Financial District | BURIN, an engraver, Wall St & New St | 20 invented company certificates on the roofs | 12 rubbings of invented parades down the Canyon of Heroes | LEDGER |
| Downtown Loop | PASTE, a paste-up artist, Mercer St & Waverly Pl | *LOW TONER*, an invented zine, 24 pages on low flat roofs | 12 gig flyers at street level | GRIDLOCK |
| Chelsea & Flatiron | PROOF, a print-studio apprentice, 10th Ave & W 25th St | 20 numbered screen prints of district landmarks | 10 cards for invented gallery openings | SKYLARK |
| Midtown | HEADLINER, a marquee showman, Ave of the Americas & W 46th St | *ALL THE LIGHTS ARE ON NOW*, 20 letters of a sign | 12 window cards for invented shows | MARQUEE |
| Uptown | FIELD NOTES, a teenage birder, Broadway & W 85th St | 20 pressed leaves from Central Park's trees | 15 bird sketches | CANOPY |
| Harlem & The Heights | SUGAR, a roller-skater from Sugar Hill, Hamilton Heights | 20 carved linocut blocks of real streets and landmarks | 12 invented 78s; 15 bird plates | HALCYON PRIME |

- **Chinatown's shop signs** (`src/world/signs.js`) are lettered with 20 everyday shop names, each in Traditional Chinese with its English below, in a plain system face, never a "wonton" display face. The atlas checks that a CJK face exists; without one the boards are English only. **Owed: a native reader's review** before anything more is added there.
- **Harlem & The Heights was built conservatively, and is owed a review by people from the district** before anything more is added. The plan asks for Harlem, East Harlem and Heights artists to lead its wall art, posters, murals and locals; none of that is in yet, and nothing here stands in for it.
- **Lincoln Center's postcard** says it was built on San Juan Hill, a Black and Puerto Rican neighbourhood whose families were moved out to make way for it.
- **Care, everywhere.** Every company, show, band, record and gallery is invented. No real currency, logos, titles or show names; no work by a named artist is copied (no Warhol images, no Hirschfeld line, no Bemelmans, nothing by the Harlem painters or the district's muralists). No minstrel imagery, "exotic" nightclub tropes, or decay, crime or drug-era imagery.

Pieces are only put well inside their own district, and pieces already found keep their ids.

### Across the six: the district pages, rematches and the Broadway Line

- **The district pages** (`src/ui/album.js`, the City tab). The front page opens on the island lying on its side, teal as far as it is yours and grey where it is not (`island` in `src/world/media.js`), then a row per district with how much of it is found. A district's page shows the postcards you have, with their facts, and counts the ones you don't by neighbourhood; a landmark goes on the page of the district it stands in (`districtAt`, with its old set as a fallback, tested for all 76). It then lists the district's sets with their quarter milestones, what its main set earns, and its rival: the record, the next rematch and a button to wear their plate. A whole main set gets a **Read** button that pages through its pieces as they are printed in the city. The page itself is plain: the pieces are in their medium, the page they sit on is not. With the media off it holds the postcards alone.
- **Milestones** (`_found` in `src/game/openworld.js`). Every quarter of any set pays a bonus once (50, 100, 150 tips); the whole set pays 400, a main set 600 and a banner. Sets and pages grant no perks: the district perks (and the postcard set perks before them) were cut.
- **A district's view at any hour** comes with its main set only. A save that had already won a cover, which this replaced, keeps it (`world.coverKeep`).
- **Rematches** (`rematchPace` in `src/game/rival.js`). Each course is seeded by its rival, so it is the same every time. Each win makes the rival train: a little more pace and less easing off when ahead, over four rematches, the last at full pace (a bigger payout and a banner of its own). The marker says which rematch is next and your best time.
- **The Broadway Line** (`src/game/broadway.js`). The signature job, at the foot of Broadway by the Battery: a parcel to Inwood, 21.7 km up the real Broadway through all six districts, in order. The route is traced at load from the street centrelines named Broadway, binned by latitude, so the dual carriageways uptown collapse onto their median. There are 50 gold beacons, 420 m apart; pass close to each at any height, or cut a corner past it to one of the next two. No beacon stands on quiet ground: Broadway passes Trinity's churchyard and runs through Trinity's cemetery uptown. There is no clock. Medals go by the whole run's time (gold at an average of 20.5 m/s), and each district's leg is timed as a split, kept with your best. It pays like a long job.
- **Dropping a job.** Any street job can be dropped from the pause menu, which matters for a run this long. The marker stays where it was.

Still to come:
- for Harlem & The Heights: the community review, then the commissioned wall art, El Barrio's posters and murals, the Heights' murals, PLUMAGE (a muralist who paints a bird wherever you finish a job) and the district's locals, led by artists from there;
- three sets that need things the map does not have yet: the High Line's seed packets (there is no High Line geometry), the crew's picture-book pages and Midtown's constellation tiles;
- the side sets' changes to the world (the High Line in bloom, the Times Square sign lit, the reversed star map over Midtown);
- the stories a whole main set should tell when read (the zine's three issues, the picture book's tale of the crew, the record crate's set lists): for now a finished set reads a piece at a time.

## The interface

**The rule.** A thing earns a permanent place on screen in play only if it is needed often *and* at once. Everything else shows while it is true, or when asked for, or on a page. Each was tried by taking it away and playing.

| When | What | Where |
| --- | --- | --- |
| Always | the clock and the pay; the sign (what, where to, which way, how far, how long its drone has, the race); pause | top |
| While it is so | the other orders (one of them in a race, and the one on the way at its own pin), Flow, strikes, a boost coming back, a tailwind, an edge marker for a drone about to beat you | under the sign, or at the edge it is past |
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
