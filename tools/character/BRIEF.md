# The courier: a character, and suits that are whole outfits

The hero has been a stock mannequin wearing paint. This is the brief for replacing it with a modelled character, and
for making each suit a different outfit with a different silhouette instead of a different pattern on the same body.

The models are sculpted shapes (a face, cloth), so they are made with a 3D generator (Tripo Studio) and then fitted to
the game's skeleton by `fit_character.py`. Nothing here needs new animation: a fitted model plays every clip the game
already has.

## Direction: a 1930s poster courier

A person, not a robot. One young, lean bike messenger who took to the rooftops, drawn the way a travel poster would
draw them.

- **A face.** Bare head and face, never a full mask: a strong jaw, a nose, ears, brows, hair. Eyes can be simple
  shapes. Goggles sit up on the forehead or the cap unless a suit says otherwise.
- **Poster proportions.** About seven heads tall, long legs (a little over half the height), narrow waist, hands and
  shoes a size too big so they read at a distance. Athletic, not muscular.
- **Big flat shapes.** The game shades in flat inks with an ink outline and the hero is usually sixty pixels tall, so
  detail smaller than a collar is noise. Large panels of one colour, hard edges between them, no gradients, no baked
  shadows, no fine stitching or fabric texture.
- **Reads from behind.** The camera is behind the hero nearly all the time. Every suit needs something on the back:
  the bag across the lower back, a stripe or emblem between the shoulders, a collar, a hat brim, coat tails.
- **Spot inks.** Navy `#161c36`, vermilion `#e8452c`, gold `#f5b83d`, paper `#f6ead0`, teal `#39c9bd`, plus one or
  two colours of the suit's own.
- **What the game adds itself.** The scarf tail is simulated by the game and the line comes from the hand, so the
  model has no trailing scarf, no rope and nothing in its hands.

## What every model needs (so it can be fitted)

- One figure, standing straight, facing forward, feet a little apart.
- Arms held out from the body, straight, anywhere from level (T-pose) to about 45 degrees down (A-pose), palms down,
  **hands empty and open, fingers together**. Arms against the body or hands in pockets fuse to the torso and cannot
  be separated afterwards.
- Legs straight. A long coat or cape should hang clear of the arms; it will swing with the legs and spine.
- Nothing loose: no floating parts, no ground plane, no props.
- Export as GLB with its colour texture. Size and triangle count do not matter (the fit scales to the hero's height
  and decimates to about 14,000 triangles).

## The suits

Same person in every one. Each line is a prompt to start from; the opening sentence is shared.

> Shared opening: *Full-body stylised game character, a lean young bicycle courier in the style of a 1930s Art Deco
> travel poster, bare face with a strong jaw and short swept-back dark hair, seven heads tall with long legs, large
> hands and shoes, standing straight in a T-pose with arms straight out to the sides and open empty hands, feet
> slightly apart, flat cel-shaded colours in large simple panels with no gradients and no baked shadows, clean
> low-poly shapes, front view, single character, plain light grey background.*

| Suit (id) | Unlock | Outfit | Silhouette it should add |
| --- | --- | --- | --- |
| Night Courier (`courier`) | start | Cropped navy bomber jacket with a vermilion collar and one broad vermilion stripe down the back, cream gloves, navy tapered cargo trousers with a vermilion side stripe, vermilion high-top sneakers, flat cap worn backwards with brass goggles pushed up on it, cream canvas messenger bag on the lower back with its strap across the chest. | The baseline: short jacket, bag, cap. |
| Ember (`ember`) | level 3 | Rust-brown leather flight jacket with a thick cream shearling collar, leather aviator cap with ear flaps, gold-rimmed goggles down over the eyes, dark brown trousers tucked into heavy tan boots, orange lining showing at the cuffs. | Bulky collar and shoulders, boots. |
| Checker Cab (`taxi`) | 10 postcards | Taxi-yellow windbreaker with a black-and-white checker band across the chest, back and both sleeves, black trousers, white sneakers, yellow newsboy cap with a short black peak. | Bright block of yellow, peaked cap. |
| Liberty Patina (`liberty`) | 30 postcards | Knee-length verdigris-green duster coat, open at the front, belted, with a wide collar, a spiked crown-shaped visor band around the head, the right glove gold, sandals over dark leggings. | Long coat to the knee, crown spikes. |
| Midnight Violet (`midnight`) | level 7 | Deep violet hooded poncho to mid-thigh with the hood up, teal lining at the hood and hem, a teal visor strip across the eyes, slim dark trousers, soft dark boots. | Hood and cape shape, glowing strip. |
| Subway Conductor (`subway`) | level 12 | Double-breasted navy uniform coat to the hip with two rows of brass buttons and red piping, peaked conductor's cap with a brass badge, white gloves, grey trousers with a red stripe, black shoes. | Square shoulders, peaked cap, buttons. |
| Gilded (`gold`) | every postcard | Black evening tailcoat with gold lapels and gold waistcoat, tails to the back of the knee, black top hat with a gold band, white gloves, white spats over black shoes. | Top hat and tails. |

For the same face across suits, generate the Night Courier first, then make the others from an image of it (a front
render with the outfit described) rather than from text alone.

## Fitting one

```sh
blender -b --python tools/character/fit_character.py -- assets/models/hero.glb courier_from_tripo.glb assets/models/suits/courier.glb --preview /tmp/courier
```

It prints what it measured (how far the arms hang, the rest-pose size) and, with `--preview`, renders the result at
rest and in a sprint, a swing, a perch and a jump. Look at those before anything else: a hand that stretches or a coat
that tears shows there. `--yaw 180` if the model faces backwards; `--arms 35` to override the measured arm angle;
`--inks 0` to keep the texture as generated instead of posterising it to flat inks.

Then list it in `assets/models/suits/index.json`, keyed by the suit's id:

```json
{ "courier": { "file": "courier.glb", "scarf": true } }
```

`scarf: true` keeps the game's simulated scarf on that suit (leave it out for a suit with a hood or a high collar).
A suit with no entry is still worn as paint on the stock figure, so suits can be replaced one at a time. Run
`python3 tools/gen_sw.py` afterwards, as after any change to the files.

The fit has been checked on a stand-in (the stock figure with its arms lowered 40 degrees, its skeleton removed and
its surface puffed out): it measured 41 degrees, returned a rest pose within the puff of the original, and the result
played the hero's clips in Blender and in the game. It has not yet been run on a real generated model.
