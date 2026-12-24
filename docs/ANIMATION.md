# Natural motion: research and plan

Why the hero's tricks and moves can read as stiff, what film and game animators do about it, and what to build next. The diagnosis cites `file:line` as the code stood when the research was done (before the first pass below), so the line numbers have since moved.

## Where this stands

Two passes are built. Most of the second pass's procedural motion lives in `src/player/motion.js`. `src/player/avatar.js` decides when each layer runs and how strongly.

**First pass** (the cheap parts of recommendations 1, 4, 5 and 7):

| Done | What it changed |
| --- | --- |
| A measured centre of mass (1) | the spin pivot is the weighted position of the pelvis, spine, head and legs each frame (smoothed), not a fixed point, so a tuck spins about the ball the body has made |
| Head and neck look-at (5, part) | ahead along the arc on a swing (a little toward the anchor), along the fall, at the ground in a dive, along the run on the ground; clamped to about 55° and smoothed, the neck taking 40% of it; off during tricks and one-shots |
| Legs as a second pendulum (7) | as the body turns on the line the thighs keep some of their own swing, so they trail, and an underdamped spring brings them through past the line and back |

Its fade-from-current-weight fix and its switch to the open shape at 42% of the turn are superseded by the second pass.

**Second pass** (the rest of 1, 2 done in code, 3, 4, 5 and 6):

| Done | What it changed |
| --- | --- |
| Dead blending in place of cross-fades (4) | `play()` switches clip at once. For the fade time, the old pose carries on with each bone's own velocity, decaying with a half-life of half the blend, and is slerped into the new clip on a smoothstep. Only one clip is evaluated. The blend is smooth in velocity as well as position, and an interrupted blend starts again from what is on screen. Which way round each bone goes is chosen once, at the start: with the two poses near half a turn apart the shorter way changes from frame to frame, and the limb snapped across with it. |
| The mixer's pose kept straight | three.js's mixer only writes a bone when its clip value changes. Under a one-frame pose (every trick shape) a bone kept whatever was drawn last, so the layers read their own output back as the clip and built up until the next change snapped them back. `BodyMotion.sync()` puts the mixer's last value back on the bones it skipped. This also affected the first pass's look-at and leg swing under held poses. |
| Tricks driven by progress (1, and 2 in code) | The tight and open shapes run together, weighted by an openness curve on `spin.k`. It starts at 26% of the trick (about a third of the way round), is half open at 41% (three quarters round) and fully open at 56%, as the turn comes round. So the slowing turn reads as the body opening out. The wind-up turns the chest up to 20° against the trick and the hips with it; through the whip the chest leads by up to 18° and the legs trail. A corkscrew turns about an axis tilted 18° off the body's long axis, so it wobbles like a cork; a flat spin is tilted 8°. |
| Springs (3) | In the air (and at 70% on a line), the upper arms, forearms, hands, thighs and calves follow the clip on underdamped springs (16–22 rad/s), so a shape flung open arrives a moment late and overshoots. The spine, neck, head, clavicles and arms lag the body's turns and swing against its jolts. The legs join in when nothing holds them. A jolt is the change in velocity less its steady part, so gravity and a long swing's pull don't bend anything. |
| Reaches (5, 6) | Two-bone analytic IK, blended in and out round the shoulder or hip and not straight across (which can pass through the joint, and flips the limb). The gripping arm straightens along the rope as it takes the weight (35–80%, by g-force). The free hand reaches ahead and up for the next line over the last fifth of the arc. The legs reach down in the last quarter second of a fall. On landing the hips sink on a spring pushed by the impact (14 rad/s, damping 0.55): about 7–9 cm for a 10 m/s drop into a run, half that under the landing clip, none for a roll. Meanwhile the feet are held where the clip had them and the knees take it. The whole-body squash is down to a touch (at most 10%). |

**Why the trick arc is in code rather than re-keyed in Blender (2):**
- The rig that `tools/blender/make_swing_anims.py` builds on is not in the repo; `assets/models/hero.glb` carries the clips alone.
- Each trick shape is a single held pose.
- Layering the wind-up, overlap and opening in code keeps them on every crew body.
- It turns them the trick's way: a left cork winds the opposite way to a right one.
- It follows a trick that the next one cuts short.

**Measured** with a scripted run, jump, corkscrew, switch flip, line, release and landing. The unit is the change in a bone's turn from one frame to the next, in degrees per frame per frame; a pop shows as a spike.

| | after the first pass | now |
| --- | --- | --- |
| worst bone in the ten frames after a clip change, mean over changes | 30.8 | 13.8 |
| ...and the worst change | 159 (the pelvis, from a roll into a sprint) | 28 |
| worst frame of the run | 159 | 41 (the sprint clip's own foot strike: the same with the layers off) |
| median frame | 0.6 | 2.4 |

- The worst frames now come from the clips themselves (the sprint's foot strike) and from a hit-stop letting go.
- The median rises because the springs keep the limbs moving: follow-through, not popping.
- `tools/test/facing.js` checks the results:
  - no bone jolts (under 70) through that run;
  - a trick is half open while still less than 0.9 of the way round;
  - the gripping arm comes within 30° of the rope;
  - the free hand reaches above its shoulder;
  - a landing sinks the hips at least 4 cm with the feet above the ground, and settles.

**Not done:**

1. **The hood on the scarf chain (3, follow-up).** No vertex in any crew model is weighted to the scarf bones. It needs each crew GLB re-weighted in `tools/blender/fit_tripo_crew.py`, and the Tripo source meshes are not in the repo.
2. **Spin rate following shape (1, optional).** The physics owns the trick's timing: chaining, queueing and the bail window depend on it, and viewers read the link between shape and speed rather than the exact physics.
3. **On twos for the body's turn (8).** This is an art call. On twos the limbs step at 12 poses a second (with the layers held between them) while the body's turn, spin and stretch glide.

## Diagnosis: why it read as stiff (from the code)

1. **Tricks spin a fixed shape like a turntable.**
   - The turn is an axis–angle rotation of the whole root about one body axis (`src/player/avatar.js:876-889`), around a hard-coded pivot `COM=(0,0.4,0)` (`avatar.js:68`, `890-893`) that does not move when the pose changes.
   - Each trick clip is a 24-frame loop with only a small wobble (`tools/blender/make_swing_anims.py:396-397`, `458-459`). It plays in real time and has nothing to do with how far the trick has got (`spin.k`).
   - The only change of shape is a 0.06/0.08 s crossfade into the "hit" pose at `WHIP_END=0.7` (`avatar.js:744-751`). That is after the turn has finished. So the body opens *after* it stops, when in real diving opening up is what *causes* the slowdown.
   - Spin speed comes only from `trickCurve` (`physics.js:56-71`), not from the body's shape.
   - At about 2,000°/s every limb stays rigidly locked. Nothing drags behind, overlaps or overshoots.
2. **Transitions pop.**
   - `play()` calls `reset()` (which cancels any fade in progress) and then `crossFadeTo` (`avatar.js:377-391`).
   - In the vendored r170, `fadeOut` always starts from weight 1 (`_scheduleFading(t,1,0)`). So interrupting a fade that is still running makes its weight jump.
   - The weight ramps are linear, so the motion starts and stops abruptly. You see this in the 0.32 s melt from trick to fall (`avatar.js:760`) and in quick pose→hit→next-trick chains.
3. **No procedural layer on the bones.**
   - `_turnBody` puts a good critically damped spring on the *whole* root (`avatar.js:578-602`), but no individual bone has one.
   - `head` and `neck` are looked up and then never used (`avatar.js:268-269`, `351-352`).
   - The rig has a 7-bone `scarf_01..scarf_end` chain under `neck_01`. I decoded the skin weights in `crew/tobi.glb`: no vertex is weighted to it.
4. **Hands and feet aren't attached to anything.**
   - The rope is drawn from wherever the hand bone happens to end up (`avatar.js:899-901`); the arm is never pulled straight along the line.
   - Landings are clips picked by impact threshold (`avatar.js:481-490`), plus a volume-preserving scale of the whole figure (`avatar.js:770-784`). There is no knee bend, no pelvis drop and no foot planting.
5. **Mixed cadence on twos.** In "on twos" mode the mixer steps at 12 fps (`avatar.js:795-805`), but root rotation, spin and stretch update every frame (`avatar.js:808-889`). The limbs step while the body glides.

## Ranked recommendations

**1. Drive the trick's shape from the spin, and turn about the real centre of mass.** Cost S–M. Risk: low.
- **What:** add an "openness" value `o(k)`. It is open on the wind-up, tight through the whip, and starts opening at about k=0.45–0.55, *while the body is still turning*, so the slowdown visibly comes from opening up.
- **How:**
  - Run the tight action (Tuck/Twist) and the open action (Star/Lay) together with weights `1-o` and `o` (synced via `setEffectiveWeight`), instead of switching between them.
  - Optionally make the spin rate follow shape, using a simple inertia stand-in `I(o)`.
  - Each frame, compute the pivot from bone positions (pelvis, `spine_02`, thighs) instead of the constant `COM`.
- **Why this is enough:** in a perception study, viewers did not notice even a 25% error in angular momentum (Majkowska & Faloutsos 2007). What they read is the qualitative link between tuck and speed, not exact physics.
- **Where:** `avatar.update` default/`p.spin` branch and the spin block. No new assets.

**2. Author tricks as clips scrubbed by progress, with overlap built in.** Cost M. Risk: low.
- **What:** rewrite each `Trick_*` in `make_swing_anims.py` as one 0→1 clip with these beats:
  - anticipation (arms counter-wound),
  - whip (head and shoulders lead, hips and legs trail 2–3 frames),
  - open,
  - settle with a small overshoot.
- **How:** scrub it by `spin.k`, exactly as the swing clip is scrubbed by arc phase (`avatar.js:785-791`).
- Also tilt the corkscrew axis 15–25° off the body's long axis, so a "cork" wobbles instead of spinning perfectly true.

**3. A procedural layer of springs for follow-through and overlap.** Cost M. Risk: medium (needs tuning; hit-stop and on-twos interaction).
- **What:** after `mixer.update`, give about 8–12 bones (`spine_01..03`, `neck_01`, `Head`, `clavicle`/`upperarm`, `thigh`) a small rotation offset on an under-damped spring. Drive it from the root's angular velocity and linear acceleration, expressed in the parent bone's frame.
  - Each bone lags into a turn and overshoots when it stops.
  - The base→tip chain gets a little more lag at each step.
- **How:**
  - Use the spring forms in Holden's "Spring-It-On" article.
  - Cache the mixer's output pose and re-apply base×offset every frame. With on-twos and hit-stop the mixer does not run every frame, so offsets would otherwise build up.
  - Freeze the springs during `freeze`.
- **Cost on a phone:** negligible (tens of quaternion operations).
- **Hood/drawstrings (follow-up):** weight them to the unused scarf chain in `fit_tripo_crew.py`, then simulate it as a Verlet chain (Jakobsen) or a three-vrm-style spring bone (`@pixiv/three-vrm`: MIT; vendor only the logic).

**4. Replace `crossFadeTo` with inertialization / dead blending.** Cost M. Risk: medium (watch for the shortest-path flip Holden warns about).
- **What:** when a transition starts, snapshot each bone's current quaternion and angular velocity. Then either:
  - play the new clip at full weight and decay the difference to zero with a critically damped spring (half-life about 0.06–0.12 s keeps it snappy), or
  - dead-blend: keep extrapolating the old pose with decaying velocity and slerp toward the new one.
- **Why:** it is smooth through velocity as well as position, it stays clean when interrupted (re-snapshot from the current output), and it evaluates fewer clips at once than a crossfade.
- **Where:** `Avatar.play` / `once`.
- **Quick fix if this waits (S):** fade out from the action's *current* effective weight, and do not `reset()` an action that is still fading.

**5. Gaze and hand IK: look-at, grip on the rope, reach for the next anchor.** Cost S–M. Risk: low.
- **Head and neck look-at** (clamped to ±60°, smoothed on a spring):
  - at the anchor while swinging,
  - at the landing marker or along the direction of travel in the air,
  - in the spin direction at the wind-up (spotting, as gymnasts do).
- **Two-bone analytic IK** (port `two_bone`, `make_swing_anims.py:98-108`, to JS):
  - put the gripping hand on the rope line and straighten the arm under load (blend by `p.taut` / `gForce`),
  - near release, reach the free hand toward the candidate from `findAnchor`.
- Analytic IK is cheaper and more predictable than `CCDIKSolver`, which is an MIT add-on that is not vendored.

**6. Landings: legs reach for the ground, the pelvis absorbs the impact, feet stay planted.** Cost M. Risk: medium.
- **Before contact:** estimate time-to-impact from `v.y` and the shadow raycast height (`avatar.js:929`), and blend the legs toward reaching for the ground.
- **On contact:** drop the pelvis on a spring scaled by impact (the approach the GRAIL skateboarder devlog describes), and solve two-bone leg IK to keep the feet planted while the knees bend.
- Let the arms follow through via the spring layer from #3.
- Reduce the whole-body squash to a light accent.

**7. Swing: make the legs a second pendulum.** Cost S. Risk: low.
- Feed the rope's angular acceleration into a spring on the body's angle relative to the line. Add its output to `swingPhase` or to pelvis/thigh rotation.
- Result: the legs trail at the catch, whip through the bottom and flick at release.

**8. Make on-twos consistent.** Cost S. Risk: this is an art call.
- When `onTwos` is on, sample the root orientation, stretch and spring outputs on the same 12 fps clock as the pose, and let the smears and after-images carry the fast spin.
- Test this: a 2,000°/s spin stepped at 12 fps moves about 166° per drawing, which may need the smear to work hard.

**9. Not recommended at this scale:**
- **Motion matching** (Clavet, GDC 2016) needs a large mocap library that covers these moves and a root-motion-driven controller. Here a point-mass physics model is in charge.
- **Full active ragdoll** (e.g. a WASM physics engine) is too costly on mid-range phones for what it would add.
- Keep physics in charge and the animation following it, as the clip filter at `avatar.js:204-215` already does.

## Animation sources

**Worth using:**
- **Quaternius UAL 1 and 2 (CC0)** — https://quaternius.itch.io/universal-animation-library-2
  - Same rig as the game, so no retargeting.
  - Public pages list only the free UAL2 clips, e.g. NINJUMP_SPIN/LAND, SLIDE, CLIMB_UP_1M. I could not verify `CREDITS.md`'s claims of a backflip, jog-to-flip or wall runs in the paid tiers.
- **100STYLE (CC BY 4.0, credit "The 100STYLE Dataset - Ian Mason")** — https://www.ianxmason.com/100style
  - 100 styles of walk/run/idle, at 60 fps from an Xsens suit (BVH).
  - Good for idles, runs and hops with character; retarget offline in Blender.
- **CMU Mocap** — subject 85 is "jumps; flips; breakdance".
  - Its 2010 readme quotes the site: "free for use in research and commercial projects worldwide".
  - Mirrors of the site's FAQ add "you may not resell this data directly, even in converted form". The site was returning 503 so I could not confirm this.
  - Shipping retargeted clips in a public repo is a grey area. Safest is to use it as *reference*, or ask CMU.
- **Your own Blender keys (current pipeline)** remain the cleanest licence.

**Avoid:**
- **Mixamo:** the terms are widely reported to forbid redistributing raw animation files. Adobe's FAQ returned 403, so I could not read it directly.
- **Bandai Namco Research dataset:** CC BY-NC 4.0 (non-commercial).
- **Ubisoft LaFAN1:** CC BY-NC-ND 4.0.
- **AMASS / HumanML3D-trained text-to-motion models:** the training data is licensed for non-commercial research.
- **Tencent HY-Motion 1.0:** I read the licence. It excludes the EU, UK and South Korea, and forbids displaying outputs outside that territory, which a public web game cannot avoid.
- **Cascadeur Free:** no commercial use. The Indie tier is allowed under $100k/yr and is useful for its angular-momentum tools.
- **Rokoko free library:** commercial use is allowed, but whether you may redistribute the raw files is unclear.
- **Tripo text-to-motion:** paid-plan outputs are reportedly yours (help page citing ToS 5.2.2), but I could not read the ToS itself (403). Whether its motion presets are third-party is unknown.

## three.js r170 notes (checked in `vendor/`)

- `makeClipAdditive` and additive blend mode are in core. Use them for breathing, wind flutter or look-at offsets over the trick shapes.
- `SkeletonUtils.retarget/retargetClip` are vendored. Retarget offline in Blender instead: the runtime version is slow and has scale issues.
- `CCDIKSolver` is an MIT add-on that is not vendored.

## Sources

- Holden, Spring-It-On: https://theorangeduck.com/page/spring-roll-call
- Holden, Dead Blending: https://theorangeduck.com/page/dead-blending
- Holden, Simple Two Joint IK: https://theorangeduck.com/page/simple-two-joint
- Bollo, Inertialization (GDC 2018): https://gdcvault.com/play/1025165/Inertialization-High-Performance-Animation-Transitions
- Unreal blend nodes (inertialization / dead blending): https://dev.epicgames.com/documentation/en-us/unreal-engine/animation-blueprint-blend-nodes-in-unreal-engine
- Rosen, An Indie Approach to Procedural Animation (GDC 2014): https://gdcvault.com/play/1020583/Animation-Bootcamp-An-Indie-Approach
- Boxerman, physics-based swinging in Gibbon: https://www.gamedeveloper.com/programming/deep-dive-physics-based-animation-in-i-gibbon-beyond-the-trees-i-
- GRAIL procedural skater: https://upakai.itch.io/grail/devlog/734501/how-the-procedural-animation-of-the-skateboarder-works
- Majkowska & Faloutsos, Flipping with Physics: https://www.eecs.yorku.ca/~pfal/Petros_Faloutsos/Publications_files/SCA-07-flipping.pdf
- Cascadeur physics docs: https://cascadeur.com/help/animation/physics
- Cascadeur licensing FAQ: https://cascadeur.com/blog/general/cascadeurs-new-licensing-structure-comprehensive-faq
- Jakobsen, Advanced Character Physics: https://gamedeveloper.com/programming/advanced-character-physics
- Bereznyak, IK Rig: https://gdcvault.com/play/1022984/IK-Rig-Procedural-Pose
- Clavet, Motion Matching: https://www.gdcvault.com/play/1022985/Motion-Matching-and-The-Road
- Sheahan, Concrete Jungle Gym: https://gdcvault.com/play/1026422/Concrete-Jungle-Gym-Building-Traversal
- Unity Damped Transform: https://docs.unity3d.com/Packages/com.unity.animation.rigging@1.3/manual/constraints/DampedTransform.html
- three.js CCDIKSolver: https://threejs.org/docs/pages/CCDIKSolver.html
- three-vrm: https://github.com/pixiv/three-vrm
- Licence pages:
  - https://github.com/BandaiNamcoResearchInc/Bandai-Namco-Research-Motiondataset/blob/master/README.md
  - https://github.com/ubisoft/ubisoft-laforge-animation-dataset
  - https://huggingface.co/tencent/HY-Motion-1.0
  - https://github.com/meshula/cmu-mocap
