# Vegetation placement baker

Offline Python tool that writes `placement/plants.bin` and `placement/ground.bin` in the formats of `../core/placement.ts`.

## Run

```
python3 src/world/vegetation/placement/tools/bake.py
```

One command regenerates everything, also after a track is added or redesigned: authored stretches and overrides are fixed in world space, and race clearance for every in-city track is exported again whenever track, road or landmark sources change.

Needs `pip install -r src/world/vegetation/placement/tools/requirements.txt`. A full bake covers the whole geo coverage, takes about a minute and writes to `public/__cursor/assets/vegetation/placement/`.

- `--data DIR` root holding `processed/`, `staging/v1/<topic>/` and `raw/vegetation/` (default `$STORE/internal/data`, with `$STORE` defaulting to `.cache/studio`)
- `--out DIR`, `--stage DIR` output and an optional mirror
- `--area=minX,minZ,maxX,maxZ` bake a smaller rectangle
- `--extra DIR` layer folder that overrides every other source
- `--live DIR` live road surfaces, landmark masks and race clearance (default `out/placement/live`). `tools/export-live.ts` produces it when missing or stale; `--refresh` forces that. `--track ID` limits clearance to one track; the default `all` takes every registered in-city track plus specs of routes still on `origin/wip/tracks-<id>`. `--live ''` falls back to geo centrelines.
- `--buildings FILE` the buildings bake (default `public/__cursor/assets/buildings/city.json`). Every mass in it is kept clear.
- `--corridor FILE` authored plan (default `corridor.json`); `--corridor ''` disables it.
- `--routes FILE` treatment along every race route (default `routes.json`); `--routes ''` disables it.
- `--verges FILE` fill for photographed verges beside race routes (default `verges.json`); `--verges ''` disables it.
- `--canopy FILE` canopy fitted to measured cover and height (default `canopy.json`); `--canopy ''` disables it.
- `--base FILE` reviewed generated planting used in place of steps 1–10 (default `base.npz`); `--base ''` generates afresh, which is needed for changes to `rules.json`, `corridor.json`, `routes.json` or `--seed` to show. `--save-base FILE` writes the generated planting so it can become the new base.
- `--overrides FILE` hand corrections (default `overrides.json`); `--overrides ''` disables them.

Follow-ups: `tools/evaluate.py` writes `out/placement/metrics.json` and map overlays in `out/placement/shots/`. `--prev plants.bin` adds before/after corridor metrics and paired maps; `--interim plants.bin` adds a third column to the correction metrics. `npx vitest run src/world/vegetation/placement` decodes the committed fixture and, when present, the full bake. Regenerate the fixture with `tools/fixture.py` after changing rules.

## Inputs

`tools/adapters.py` picks each layer from the published v1 release, then `staging/v1/`, then v0. To support a new layer add a function decorated with `@adapter('<name>')`.

| Layer | Use |
|---|---|
| v0 base layers | buildings, roads, walks, water, land, green, ground, bridges, rail, trees |
| `terrain`, `road-heights` | plant and ground heights (4.0 m when absent); low decks |
| `trees`, `canopy`, `green`, `planting` (v1 greenery) | tree positions and mix, canopy density, extra green areas, shrub beds |
| `paths`, `crossings`, `structures`, `furniture`, `mrt` | keep-out areas, exits, clear trunks of poles |
| `conflicts` | `{items: [{id, footprint, holes?}]}` for permanent keep-outs. Files named `*vegetation-conflicts*.json` in `--guides` work too. |

Without v1 greenery the baker falls back to `interim_greenery()` (canopy raster and heritage trees in `raw/vegetation/`) and generates all unsurveyed trees itself.

## Rules

- `rules.json`: exclusion margins, open lawns, spacing and heights per species, mixes, road classes, districts, named roads, named sites.
- `corridor.json`: per-stretch planting along `marina-night` and the bay frontage, photographed palm rows, canopy-led regions, open-street limits and authored beds. The `_doc` line explains the fields.
- `routes.json`: styles and per-stretch planting for marina-night, river-run, supertree-loop, chinatown-sprint and skyline-glide. Route points more than `snap` metres from any stretch use the track's default style, so a new or rerouted track is planted too. Routes the live export lacks come from `tracks-centrelines.json` in `--guides`.
- `base.npz`: the generated planting of a saved bake, before hand corrections (`tools/base.py`). It holds that layout still when roads, landmarks or tracks change. Each plant remembers what it was allowed to stand in, and a rebake drops every plant that a later change covers with a road, path, building, landmark mask or other exclusion, with new race clearance, or (trees) with a stand or race dressing. Under new race clearance a plant stays only where a fresh generation would still plant there and leave the clearing to the runtime. Ground that a later change frees up stays empty until a fresh generation.
- `verges.json`: the photographed stretches that get verge fill (`streets`, with shared presets in `looks`), plus defaults and clearances.
- `canopy.json`: stretches for the canopy pass, with the species and typical height of each side, continuous verge looks and the stretches left to lookdev.
- `overrides.json`: hand-placed remove, move, resize and add zones, plus the landmark sightlines they protect.
- `layouts/*.json`: hand-placed planting that replaces everything generated inside a zone. `fullerton.json` covers Fullerton Road with `hero-*` species fitted to 2026 street photos. The two `east-tall` trees on the island use the rebuilt `tembusu`, and `east-hero` stands in the kerb bed north of the Fullerton Bay Hotel tree clearance, where races clear it. Each hedge run uses one variant and beds stay at or below 1.3 in height scale. Every segment and shrub in a run differs a little in height, offset and turn (`vary` scales this), and neighbouring trees use different variants. Positions follow the bed outlines of `wip/roads-surface` (5eddd7a5, `fullertonBeds` in `roads/surface/beds.ts`) and `wip/roads-ground2` (b437732c, `bedsOf` in `roads/ground/hero.ts`). Roads drops its stand-in trees and hedges inside the zone, so the layout covers the median, the forecourt row, the east verge toward Collyer Quay with its lay-by island, and `east-verge-6`. Roads keeps the planting in its raised planters, in the guarded bed north of z -339 and south of z -144. Paved ground carries only trees, because roads clears understory from it. `may-*` holds the palm row and beds in front of Maybank Tower and the hedge on the lawn south of it. Where the 2026 imagery disagrees with an older photo the layout mostly follows the newer imagery: the tall trees on the east kerb in `kartaview-1881616617` (2023) are gone, the verge at the bus shelter is paved, and the two trees beside the walk in `mapillary-3491234044515818-fwd` (2023) stand further south, near where trees remain. The palms on the hotel terrace from `src/world/landmarks/fullerton/planting.ts`. Everything outside this layout uses ordinary catalog ids. `--layouts ''` disables them; `tools/layout.py --base --ground --out` applies them over an existing bake.
- `species-map.json`: botanical and common names to catalog ids.
- `observations.json`: visual estimates from street photos, used only for evaluation.

## What gets baked

1. Surveyed trees (SURVEYED flag), nudged clear of paths and carriageways. Those in paved plazas stay in pits.
2. Authored corridor and frontage stretches (`tools/corridor.py`), with photographed palm rows first. These own their zones.
3. Street and median trees: positions from geo greenery, then rule-driven rows that fill gaps across the city (`areas.citywide`), narrow verges on main streets included. Named-road rules replace the species. `variety` caps how often a row repeats its lead species, widens narrow mixes and varies size, spacing and gaps.
4. Kerb beds facing the road, with a second row behind on main avenues, and median beds. Some runs take a clipped hedge in front. A `bedVariants` list changes the `bed-layered` variant along a run; runs are joined and lone segments become mixed shrubs.
5. Area trees and shrubs.
6. Canopy-led regions (`tools/masses.py`): generated trees stand only on measured canopy and fill the gaps inside it, so lawns stay open. The `city` region covers whatever the named regions leave.
7. Route treatment (`tools/routes.py`): trees beside each route take the stretch's species and size, trees inside the clearance step outward, gaps are filled and layered beds line the edge.
8. Citywide rules (`tools/citywide.py`): `crowns` limits generated crowns by distance from the kerb and clears junction corners, `quays` puts small trees in pits on paved waterfronts, and `edges` plants beside walks, lanes and building fronts and scatters grass drifts on large open turf.
9. Corrections (`tools/edits.py`): crown limits on open streets, authored beds, and crowns kept off MRT shelters and sports courts.
10. `calmBeds` swaps chosen stretches to the calm `bed-layered` variants 4 and 5 once the catalog lists them. They are never picked at random.
11. Hand overrides (`tools/overrides.py`) run on the finished placement, or on `base.npz` in its place. They remove, move, resize and add trees, plant and resize understory (`variants` picks the variants used by added or resized plants, `each` turns a bed segment into that many shrubs, `fixed` keeps added trees exactly at their points); those marked `late` run after the verge fill, and `"late": "after"` also hides them from that fill, so they correct it without reshuffling it. `"late": "canopy"` runs after the canopy pass and leaves lookdev stretches alone, except that a correction naming a `stretch` may change that one stretch; those run last and hold what lookdev asked for (`bay10-*`).
12. Verge fill (`tools/verges.py`) touches only the sides of the stretches in `streets`. Each entry names its photos and describes the left and right side along its `line`. Where the edge that survives the race has no understory or no trees, it gets the hedge, bed, shrubs or trees of the seen size and spacing that the entry asks for. Every other stretch keeps its planting. Some entries give standing generated trees the observed species and size; surveyed and hand-corrected planting stays. `vary` keeps that fill from looking repeated: neighbouring trees avoid the same species and variant, sizes and spacing differ, and segments shift and rise slightly. Inside these stretches, generated trees that grow through dressing, railings or spectators step aside to the nearest clear spot. It reads the turf the ground layer draws, race dressing and set pieces, spectators, railings and the clearances and planting of the roads layers (`tools/export-site.ts`). Where that ground is drawn paved, a narrow planted strip takes the edge beside the kerb. Open lawns, bridges, hand-cleared zones, landmark sightlines and the Fullerton zone stay as they are. Loose shrub beds are graded drifts: grasses, ferns and ground cover in front, broadleaf shrubs rising behind, few flowers. Each graded mix holds its species to one height and width (`h`, `w`) and gathers them into swells along the edge (`drift`, `group`, `swell`). On garden stretches `regrade` gives standing generated shrubs beside the route the same drifts. `accents` mixes palms and frangipani in among the trees. The third bed layer (unless a layer names its own rank) and the extra ground cover between shrubs (`infill`) have rank 3 and show on high and ultra only. `bake.json` records plants added per track and edge cover before and after.
13. Canopy pass (`tools/canopy.py`) works on the route stretches where measured canopy fills most of the chase view; `python3 tools/canopy.py <live dir> <geo canopy.json> [stretches.json]` ranks them. Species come from named surveyed trees nearby, published accounts or photos of the street, mapped through `species-map.json` and `standIn`. Height scales the street's typical height by the local measured canopy height. New trees close uncovered canopy, with a front row on the first free ground beside the route, and crowns of neighbours under continuous canopy grow until they overlap. Sides with a `verge` get one unbroken planted strip, a clipped hedge, loose shrubs or a mixed bed as surveyed; `edges` lists stretches that get only that strip. New planting stays outside race clearance and dressing and, under `race`, clear of spectators and marshals, the start and finish, and the outside of corners where chevron boards stand; standing crowns there don't grow. Street stretches with source `guide` follow the studio's corridor planting survey: each side, and the median, has its species, height, spacing and ground cover. `form` fixes crown shape (width over height) and `thin` spaces crowded trunks. A `standIn` list tries a species still being grown first and falls back to the closest existing tree. Under `grown`, that species takes over in the next bake once its catalog id and model folder exist, within its own scale and spread; younger rows and spots too tight for it keep the stand-in. A side's own `grown` entry then gives that row its recorded height, crown shape and variant, and closes gaps along its recorded `span` at the recorded spacing; `rows` lets those trunks use the narrow strip between race clearance and a facade. New trees stand only within `seen` metres of a route edge, where the chase camera sees them. Elsewhere `close` shuts leftover gaps with the trees themselves, by widening the two crowns and, where that falls short, planting a tree in or just behind the gap; `open` is the share of gaps a street keeps. Remaining gaps between linked crowns go to `canopy-joins.json` beside `plants.bin`, for canopy-mass pieces; the trees stand complete without them. Stretches in `owned` and in the guides' `stretches.json`, hand corrections, heritage trees and named surveyed trees stay as they are. `bake.json` records cover and the share of merged neighbours before and after.
14. Authored layouts (`tools/layout.py`) replace the generated planting in their zones, unchanged by any rule. `tools/sightlines.py` measures crown occlusion of landmarks before and after.

Crowns near facades are shrunk or swapped for a narrower species. Canopy trees have rank 0, beds 1–2, shrubs 1–3, and everything in an authored zone or within 30 m of a route 0–1. MEDIAN marks median planting; HERO marks heritage trees and signature avenues. `budget` in `rules.json` caps the totals, favouring the slice.

Ground cover (2 m cells) stays inside geo green polygons, with varied density and patches of longer grass. Drapes and climbers are left to the owners of those structures. Permanent landmark masks stay clear. Authored trunks stand outside every known race route plus 2 m. The runtime clears the route of whichever track is raced, including tracks added after the bake. Vegetation-only `verge-*` bands that a track suppresses during its race are left to the runtime, so that planting stays in the city the rest of the time. The verge fill plants just outside those bands.
