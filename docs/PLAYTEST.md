# Playtesting on a phone

A playtest answers a few questions that no test in `tools/test` can: whether a new player understands the job,
whether the swing feels like theirs within a minute, whether a race against a drone reads as a race, and whether the
game holds 60 fps on a phone in someone's hand. This page is the kit for one: how to get the game onto the phone,
a 25-minute session script, what to watch for, and how the notes come back.

## Getting it onto the phone

If the repository is published to GitHub Pages (README, *GitHub Pages*), its address with `?playtest` on the end is all a
tester needs. To try something that has not been deployed, any of these work:

- **Same Wi-Fi.** On a laptop in the repository root, run `python3 -m http.server 8080`. Then, on the phone,
  open `http://<laptop's LAN address>:8080/?playtest`. Plain HTTP on a LAN address works for playing. It will not
  install to the home screen or work offline, which needs HTTPS.
- **Another static host.** Any HTTPS static host serves the repository root as it is, including one behind a password
  or an access list. Then open the address with `?playtest` and, on an iPhone, use Share →
  **Add to Home Screen** to test it fullscreen, the way it is meant to be played.
- **A tunnel.** A tunnel from the laptop (for example `cloudflared` or `ngrok`) gives a temporary HTTPS address
  without hosting anything. Close it after the session.

Add `&stats` to the address for the corner frame-rate readout as well (README, Testing on a phone). Leave it off
for a first-time player, because it is one more thing on the screen.

## The session (about 25 minutes)

Use a fresh profile: a private tab, or clear the site's data first (back up your own progress from Settings if it
is your phone). The tester holds the phone and plays one-handed in portrait. You sit beside them and say as little as you can.

1. **Cold start (3 min).** Hand over the phone on the loading card. Say only: "It's a courier game in New York.
   Play it as if I weren't here, and think out loud." Don't explain the controls. The training is the game's job.
2. **The training and the open city (5 min).** Let them swing around. If they are stuck for more than a minute
   with no idea what to try, say "try holding". Write down that you had to.
3. **Three shifts in Midtown (12 min).** Ask them to start a shift from the hub. Between shifts, ask one
   question at most ("what happened there?").
4. **Their choice (5 min).** "Do whatever you like." Whether they go back to a shift, wander, or put the phone
   down is an answer too.
5. **Notes.** Settings → Testing → **Copy playtest notes**, then paste into a message to yourself. Fill in the TESTER lines
   at the end with them, in their words.

## What to watch for

Write the time beside each note. With `?playtest`, the **⚑** button on the HUD stamps the time, place and state
into the notes; the tester can tap it, or you can.

- **The first swing.** How long until the first deliberate swing, and the first PERFECT release? Do they find the
  release, or only the hold?
- **The thumb.** Does their thumb cover the sign at the top, the other orders beside it or the street name at the foot? Do they switch
  hands? (Settings → Playing thumb.)
- **The race.** Do they look at the line on the sign? Do they say anything when the drone's dot passes theirs, at a
  photo finish, or when the "Halcyon got there first" inset comes up?
- **The bag.** Do they stack a second order on purpose? Do they notice that a package changes the swing (balloons,
  coffee, a box)? Do they notice combos?
- **Reading the city.** Do they use the arrow on the sign and the cross streets, or wander until they see a pin?
- **Strikes.** When a shift ends on three strikes, do they know why?
- **Frustration.** Getting stuck on a wall or the street, the camera fighting them, a tap they expected to
  work that did nothing.
- **Delight.** Laughs, "ooh", a replay of the same jump: note what caused it.
- **Comfort.** Motion sickness, a hot phone, battery drain over 25 minutes.

## What comes back

The notes are plain text with:

- the build and the date;
- the device: user agent, screen, pixel ratio, installed or in the browser;
- their settings and progress;
- the frame rate in play: the median, the worst tenth and the lowest of the three-second samples;
- each shift and showdown: how it ended, delivered, late, broken, left, pay and strikes;
- every flagged moment;
- any errors.

Nothing is sent anywhere by the game. The notes exist only in the phone's memory until the tester copies them,
and they reset when the page reloads.

Send back:

- the notes;
- your timestamped observations;
- a screen recording, if the tester agreed to one.

The frame-rate lines from a mid-range Android phone and an older iPhone are the readings the performance budget in
`docs/DESIGN.md` most needs. For a reading that can be compared between phones and builds, end the session with
**Settings → Testing → Run the performance test**: a minute's hands-off flight down Broadway, then a block of text
(device, GPU, frame intervals, hitches, draw calls, slowest frames by place) to copy and send with the notes. Run it
with the phone cool and on charge if you can, and say if it was not.

## After a round of tests

Look for anything that happened to more than one tester. One tester stuck on the same wall is a bug. Three testers
who never stack a second order is a design problem. File each as an issue with the build stamp from the notes.
