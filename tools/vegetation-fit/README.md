# vegetation-fit

Builds the per-track plans in `src/world/vegetation/fit/plans/`. Each plan shrinks, thins or removes trees beside a race
route where they are larger or denser than the corridor survey records, so facades seen from the chase camera stay visible.
`?vegfit=0` turns the refit off; `?vegfit=<style>` loads `plans/<track>.<style>.json` when present.

```sh
npm run headless -- tools/vegetation-fit/export-world.ts work/world skyline-glide
node tools/eval/lib/node.mjs tools/vegetation-fit/live.ts 'track=skyline-glide&time=16.25&vegfit=0' &
(cd work && python3 <repo>/tools/vegetation-fit/grab-live.py skyline-glide)   # writes live/<track>.json
python3 tools/vegetation-fit/trim.py --survey corridor-planting.json --world work/world --live work/live --out src/world/vegetation/fit/plans -v
```

- `models.json`: height, crown, clear trunk and crown centre of each drawn model variant.
- `tune.json`: per-row corrections made after comparing renders with street photos. `skip` leaves a row alone.
- `occl.py` measures how much facade each tree hides from chase views every 15 m.

The survey file `corridor-planting.json` is the studio guide of that name. Python needs numpy, scipy and shapely.

`src/world/vegetation/fit/placed.ts` publishes the planned size of each refitted tree. Where floodlit bough trees are on,
`nightbough/fitted.ts` draws each one with the bough model of the nearest proportions, at that size.
Each row of them alternates between light and shade on its own, and trees the refit left alone keep their light.

`plans/marina-night.json` covers four stretches, laid out by hand against the survey and street photos. On Raffles Avenue
(s 0–280) it resizes and thins the stock trees; the right verge from s 280 to 450 belongs to `nightform-b`.
On Temasek Avenue (s 3500–3740) it adds trees with `from` -1. `verge: true` lets them stand in the band a track clears of generated canopies; the route,
landmarks and every other clearance still remove them. Where the route runs on a flyover, heights include most of the
deck's rise, so crowns stand above the road as they do in the photos. `light` sets each tree's floodlight, one value per
tree, where 1 is a fully lit crown and -1 leaves it to the lamps.

The same plan refits two more stretches. From the end of Raffles Avenue through the Esplanade esses (s 455–560) it
trims oversized rain trees to the crown widths seen in street photos and opens the view of the towers. Where the
circuit joins Bayfront Avenue (s 2270–2375) it restores the joined rows of trees on both sides, set back behind the
grandstands and event compounds.

At the far end of the esses (s 545–555) the crowns stay near 11 m, below the towers. On Raffles Boulevard (s 3845–3935)
the plan adds scattered trees in the open ground between the viaducts. On Raffles Avenue before the start (s 4415–4475)
it fills the gap in the dense row on the right, mostly behind the event compounds. Two of those trees replace stock
trees and stand in open gaps between the compounds, inside the margin those compounds clear.

`src/world/vegetation/fit/extra/skyline-glide.json` refits the trees around Marina Meadows (s 1070–1310) and is joined
to the main plan when the race loads. `?vegfit7=0` leaves it out. `kit` lists trees that the `meadows` stretch draws
itself; `fit/kit.ts` collapses them. Trees with `from` -2 stand on the ground that stretch clears of city trees, and
only while the stretch named by `owner` is in the scene.
