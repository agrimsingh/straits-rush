# Alternative dense hedges

Continuous beds and hedges built from generated photographs, for the dense foliage host (`../README.md`).

## Method
- `tools/atlas.py` cuts generated plant photographs out of their backdrops, removes broad lighting and packs them into 16 layers of 1024×512.
- `geo.ts` fills the strip between each bed's `inner` and `outer` edges. Loose beds are a dark inner core under rows of curved strips and overlapping clumps of folded cards. Clipped hedges and mounds are solid volumes. Garden beds rise in tiers from low ferns at the path to taller broad leaves at the back. Beds of the same form that meet end to end join without a seam, and beds drape over the track's made-up embankments.
- `style.ts` picks a mix (dark red, strap leaves, ferns, yellow-green) from an optional `look` string on the bed, or from its rollout survey id.
- On supertree-loop the optional `species` and `look` choose planting from the garden survey: spider lily with burgundy clumps, crinum, liriope, dianella, loose grass clumps, reeds, bromeliads and sansevieria over soil, tall song of India built from stacked clumps, ferns, fern understorey with burgundy shrubs, and flowering shrubs.
- `material.ts` lights everything from the engine's sun, sky, shadows and city lamps. Only occlusion, volume normals and translucency are authored. Light falls off steeply toward the inside of each bed and into the gaps between leaves.
- At night lamp light wraps around each clump and rolls off softly, with its own level for streets, the floodlit circuit and gardens. `lamps.ts` adds spill from the garden's path lamps, which aim at the path, so the planting beside each one is lit and the gaps between stay dark. Lookdev's garden light kit recognises the material as dense beds and scales its light by the same occlusion.
- `renderer.ts` builds geometry in 24 m chunks as the camera nears, culls chunks outside a wide wedge ahead and draws all of it in one call. Over budget, or while finer geometry is pending, chunks use the coarse level.

## Forms
`loose-shrubs`, `garden-bed`, `mixed-bed`, `clipped-hedge`, `clipped-mounds`, `grass` and `none`.

## Cost
| Form (depth) | Triangles per metre, near / mid / far |
|---|---|
| loose-shrubs (2 m) | 88 / 23 / 5 |
| garden-bed (5 m) | 261 / 70 / 13 |
| mixed-bed (3 m) | 163 / 43 / 10 |
| clipped-hedge (1.8 m) | 18 / 7 / 2 |
| clipped-mounds (3 m) | 194 / 64 / 29 |

At medium the levels reach 40, 90 and 200 m in one draw. By day a second draw casts shadows, within 20 m at medium and for every near chunk above it. Assets ship as one archive, `kit.pack.bin`, 2.1 MB on disk and 45 MB on the GPU. Older builds read it, and this build fills in cells that older archives lack.

## Tuning
`DAY`, `NIGHT` and `LAMPS` in `material.ts`, tuned to the measured hedge tone in sun (30/70/130, saturation 0.5–0.55) and under street lamps (19/32/44, saturation 0.35). Live: `__denseHedges.tune({ gain, sat, sun, sky }, { gain }, { top, near, street })`. `?hedgelod=0|1|2` forces a level.

## Pre-composed clumps
On supertree-loop the beds are laid with pre-composed planting clumps from `clumps.pack.bin` when that archive is present. `../clumps/tools/clumps.py` composes each clump from mixed species and bakes its occlusion, `../clumps/clumps.ts` places them and `../clumps/look.ts` holds their tone. `?beds=0` keeps the continuous beds.
