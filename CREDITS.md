# Credits and licences

## City data

NYC Open Data (<https://opendata.cityofnewyork.us>), used under the NYC Open Data terms of use:

| Dataset | Id | Publisher |
| --- | --- | --- |
| Building Footprints | `5zhs-2jue` | Office of Technology and Innovation |
| Centerline (streets) | `inkn-q76z` | Office of Technology and Innovation |
| Borough Boundaries | `gthc-hcne` | Department of City Planning |
| Parks Properties | `enfh-gkve` | Department of Parks and Recreation |
| 2020 Neighborhood Tabulation Areas (neighbourhood borders and names) | `9nt8-h7nd` | Department of City Planning |
| NYC Planimetric Database: Hydrography, Open Space (Parks), Open Space (Other), Plazas, Parking Lots, Medians, Hydro Structures, Boardwalks, Cooling Towers (the ground plan: lakes, courts, fields, plazas, car parks, medians, piers, roof cooling towers) | `pjs3-c3z5`, `y6ja-fw4f`, `b7j8-z8a7`, `ue2e-9jm2`, `7cgt-uhhz`, `ees7-4ufv`, `6hbv-tek4`, `p9cw-7gsv`, `x748-37q7` | Office of Technology and Innovation |
| 2015 Street Tree Census (every street tree, where it stands, sized by its trunk) | `uvpi-gqnh` | Department of Parks and Recreation |

New York State Open Data (<https://data.ny.gov>), used under its terms of use:

| Dataset | Id | Publisher |
| --- | --- | --- |
| MTA Subway Stations (names, lines, locations) | `39hk-dx4f` | Metropolitan Transportation Authority |

OpenStreetMap (<https://www.openstreetmap.org>): park paths and steps, woods, lawns, gardens, playgrounds, dog runs, rock outcrops, fountains, piers and surface railways in `assets/data/ground.bin` are derived from OpenStreetMap data, © OpenStreetMap contributors, available under the Open Database License (ODbL 1.0, <https://opendatacommons.org/licenses/odbl/>). `assets/data/ground.bin` is a derived database and is made available under the ODbL; `tools/build_ground.py` rebuilds it from the sources (`tools/fetch_ground_data.sh` fetches them).

The New Jersey shoreline and the skylines across the rivers are hand-approximated decoration, not data.

## Assets (all from itch.io, all free tiers)

| Used for | Pack | Author | Licence | Link |
| --- | --- | --- | --- | --- |
| Hero rig + animations | Universal Animation Library (Standard) | Quaternius | CC0 | <https://quaternius.itch.io/universal-animation-library> |
| Extra hero animations | Universal Animation Library 2 (Standard) | Quaternius | CC0 | <https://quaternius.itch.io/universal-animation-library-2> |
| Drones and boss | Sci-Fi Essentials Kit (Standard) | Quaternius | CC0 | <https://quaternius.itch.io/sci-fi-essentials-kit> |
| Music | Music Loop Bundle | Abstraction / Tallbeard Studios | CC0 | <https://tallbeard.itch.io/music-loop-bundle> |
| Sound effects | 400 Sounds Pack | Chequered Ink | CC0 | <https://ci.itch.io/400-sounds-pack> |
| Sound effects | 200 Free SFX | Kronbits | CC0 | <https://kronbits.itch.io/freesfx> |
| Whooshes | Whoosh Sound Effects | Tagirijus | **CC BY 4.0** | <https://tagirijus.itch.io/whoosh-sound-effects> |
| Body font | Jupiteroid (GGBotNet Fonts CC0) | GGBotNet | CC0 | <https://ggbot.itch.io/ggbotnet-fonts-cc0> |
| Comic lettering font ("Letter") | Bangers | Vernon Adams / The Bangers Project Authors | SIL OFL 1.1 (`assets/fonts/OFL-Bangers.txt`) | <https://github.com/googlefonts/bangers> |
| Caption font ("Caption") | Comic Neue Bold | Craig Rozynski / The Comic Neue Project Authors | SIL OFL 1.1 (`assets/fonts/OFL-ComicNeue.txt`) | <https://github.com/crozynski/comicneue> |
| Graffiti font ("Marker") | Permanent Marker | Font Diner | Apache 2.0 (`assets/fonts/Apache-PermanentMarker.txt`) | <https://fonts.google.com/specimen/Permanent+Marker> |
| Banknote capitals ("Banknote", the Engraved Note) | Cinzel, Bold instance, subset to Latin | Natanael Gama / The Cinzel Project Authors | SIL OFL 1.1 (`assets/fonts/OFL-Cinzel.txt`) | <https://github.com/NDISCOVER/Cinzel> |
| Deco capitals and neon tubes ("Deco", Neon & Deco) | Poiret One, subset to Latin | Denis Masharov / The Poiret One Project Authors | SIL OFL 1.1 (`assets/fonts/OFL-PoiretOne.txt`) | <https://github.com/alexeiva/poiretone> |
| Brush lettering ("Brush", the Picture Book) | Caveat Brush, subset to Latin | Impallari Type (Google Inc.) | SIL OFL 1.1 (`assets/fonts/OFL-CaveatBrush.txt`) | <https://github.com/google/fonts/tree/main/ofl/caveatbrush> |
| Wood type ("Wood", the Relief Print) | Alfa Slab One, unmodified (only repacked as WOFF2) | JM Solé | SIL OFL 1.1, Reserved Font Name "Alfa Slab" (`assets/fonts/OFL-AlfaSlabOne.txt`) | <https://github.com/google/fonts/tree/main/ofl/alfaslabone> |

**Required attribution:** "Whoosh Sound Effects" by Tagirijus, CC BY 4.0 (also shown in-game under More → Credits).

Music tracks used: "Patreon Challenge 02" (menu), "Patreon Challenge 03" and "Sketchbook 2024-10-23" (shifts), "Sketchbook 2025-12-14" (boss).

Models were trimmed and re-packed with `tools/pack_models.mjs`; audio was transcoded to MP3. The hero's swinging and trick animations (`Swing_R/L`, `Swing_Release_Flip`, `Air_Fall_Loop`, `Dive_Loop`, `Zip_Loop`, `Point_Launch`, `Perch_Idle_Loop`, `Trick_Twist`, `Trick_Tuck`, `Trick_Star`, `Trick_Grab`, `Trick_Lay`) are original to this project, keyed on the Quaternius rig in Blender with `tools/blender/make_swing_anims.py`. The eight playable crew members (`assets/models/crew`) were generated for this project with Tripo (<https://www.tripo3d.ai/>) from original text prompts, using the project owner's own account, then fitted to the Quaternius rig with `tools/blender/fit_tripo_crew.py`; their menu badges are rendered from those models. The characters, names and designs are original and do not depict any existing character. The traffic (taxis, sedans, SUVs, patrol cars, vans, delivery and box trucks, buses; `tools/blender/vehicles_kit.py`), the street trees (`tools/blender/trees_kit.py`), the street fixtures (lamp posts, signals, hydrants, subway entrances; `tools/blender/street_kit.py`), the pedestrians and the park furniture are modelled for this project in Blender from code, and their liveries are generic and invented. The app icon, the UI line icons, all shaders, the sound words, and the wall art (every ad brand, graffiti piece and poster is invented and painted in code by `src/world/wallart.js`) are original to this project.

## Code

three.js r170, MIT licence (`vendor/three/LICENSE`).

meshoptimizer 0.22 decoder (`vendor/meshopt/meshopt_decoder.module.js`), MIT licence (`vendor/meshopt/LICENSE.md`), © Arseny Kapoulkine.

## Paid options considered (not purchased, not included)

Prices as listed on itch.io on 2026-11-30. Contents of paid tiers are taken from the store pages; they could not be inspected without buying.

| Option | Price | Licence | What it would add |
| --- | --- | --- | --- |
| **Quaternius — Universal Animation Library 2 [Source]** (recommended) | $14.99 | CC0 | Wall-run L/R, wall-run jumps, double jump, jog-to-flip, vaults, air-fall loops, melee combos — on the hero's existing rig. <https://quaternius.itch.io/universal-animation-library-2> |
| Quaternius — Universal Animation Library [Pro] + KayKit — City Builder Bits [Extra] | $9.99 + $3.95 = $13.94 | CC0 | Climb up/down/idle/sideways, ledge climb, backflip, kick, dodges; plus park and street props. <https://quaternius.itch.io/universal-animation-library>, <https://kaylousberg.itch.io/city-builder-bits> |
| Quaternius — Downtown City MegaKit [Source] | $14.99 | CC0 | 310+ modular NYC-style facade and street pieces (heavier PBR assets; only useful if street-level set dressing is added). <https://quaternius.itch.io/downtown-city-megakit> |

Looked at and not recommended because the store page gives no clear redistribution licence for a public repository: POLY New York City (Animpic Studio), Synthwave Game Music Pack (Lufus), Future Action Music Pack (Sef).
