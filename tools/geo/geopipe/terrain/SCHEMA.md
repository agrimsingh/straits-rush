# Terrain layers

Bare-earth heightfield, road profiles and water levels in the shared `world-xz` frame. All `y` values are absolute metres, nominally Singapore Height Datum (SHD). Low ground is a designed flat plain at `groundY` = 4.0. Files use the standard envelope (`geo.terrain`, `geo.road-heights`, `geo.water-levels`).

## terrain.json + terrain.bin
Metadata object (no `items`).
| field | meaning |
|---|---|
| `file` | `terrain.bin`, raw samples with no header |
| `encoding`, `endianness` | `float32` (default) or `uint16`, `little`. For uint16, `y = offset + scale * value` |
| `x0`, `z0` | position of the first sample, equal to `coverage.minX, minZ` |
| `width`, `height`, `spacing` | sample counts and spacing in metres (4 for core) |
| `samplesPerTile` | samples along one 256 m tile edge, shared edges included (65 at 4 m) |
| `min`, `max` | extremes of `terrain.bin` |
| `groundY` | level of the lowland plain (4.0) |
| `waterY` | surface of sea, bay and river (1.0) |
| `quayY` | suggested top of seawall/quay, equal to `groundY` |
| `minLandY` | lowest land height, equal to `groundY` |
| `flatZones`, `flatFraction` | `[{id, footprint, holes, y}]` polygons where the grid is exactly `groundY` (traced at ~8 m), and that share of samples. `frozenCore` notes how the core is fixed |
| `bed` | `{file, min, max, edgeDepth, maxDepth, localMaxDepth}`: `terrain-bed.bin`, same grid and encoding with an illustrative bed carved under water. Not bathymetry |
| `verticalDatum`, `datumShift` | EGM2008 to SHD conversion applied |
| `preview` | `{file, width, height, spacing, min, max}`: 8-bit grayscale PNG, 0 = `min`, 255 = `max` |
| `licences` | `[{id, title, licence, url, credit, resolution}]` for every source used |

Layout is row-major: `index = row*width + col`, `x = x0 + col*spacing`, `z = z0 + row*spacing`. Rows run north to south. The grid covers the coverage bounds inclusively, so `width = (maxX-minX)/spacing + 1`. Cut 256 m tiles with a one-sample overlap and neighbouring tiles share identical edge samples.

`terrain.bin` is the land surface continued across water, with no carved bed. Connected water areas sit at `groundY`; isolated upland ponds sit at their shore level. Clip water using `land.json`. Use `terrain-bed.bin` only if you want a floor below the water.

Relief: cleaned heights at or below 8.5 m map to exactly 4.0 and rise through a smooth knee back to true height. Isolated bumps are dropped, each hill gets a concave foot of about 130 m, and a 30 m strip along the sea, bay and river stays flat. `relief.json` lists `smallHills` (Ann Siang, Duxton and Morison hills, lifted because the DEM understates them) and `keepFlat` areas.

Frozen core: `frozen-core.png` in the package stores the relief field for the core working grid (centimetres above 4.0), and `relief.json` `frozen` records its bounds and hill outlines. Inside those bounds every run, including `wide`, uses the stored field and blends to the general rule over 300 m outside. Flat ground, hill positions and the base relief therefore match. Road and bank shaping on hills is recomputed per run and can differ slightly. For a bit-identical result, paste the published core `terrain.bin` into the larger grid.

## road-heights.json
One item per `roads.json` edge, same order. Top-level `gradeLimits` maps road class to maximum rise/run (links below 0.1 get +0.01).
| field | meaning |
|---|---|
| `id`, `edge` | road edge id |
| `y[]` | height of the carriageway centre for each point of the edge. Shared nodes have identical heights |
| `kind` | `ground`, `bridge` or `tunnel` |
| `profile` | optional `[[x, y, z], ...]`. Present only when interpolating along `y` misses the solved curve by more than 0.15 m, mostly long bridges. Prefer it when present |
| `maxGrade` | steepest grade on the edge |
| `ramp` | true on ground edges that ramp toward or dip under a structure (any deviation on flat ground, over 0.3 m elsewhere). Their embankment or cutting is not in `terrain.bin` and is left to road geometry |
| `offset` | largest signed height relative to local ground (structures and ramps) |
| `heightSource` | `terrain`, `estimated` or `curated` |
| `estimated` | true on structures and ramps |

Edges tagged `layer<0` count as tunnels and `layer>0` as bridges. Estimates: 7 m deck-to-road at grade separations, about 4.5–6 m above water on river and sea crossings, expressway tunnels about 10 m down. Short service tunnels and tunnels bored through hills run straight between portals. On flat ground every ground edge except ramps is exactly 4.0. Elsewhere `ground` profiles are pressed into the heightfield with a level cross-section; driveways are pressed only partly. Bridges, tunnels and ramps are not in the heightfield.

## water-levels.json
Top-level `waterY`, `groundY`, `quayY`. `items[]`: `{id, water, kind, name, surfaceY, shoreY, baseSurfaceY, levelSource, estimated, edgeDepth, maxDepth}`, one per `cutsLand` item of `water.json`. `levelSource` is `connected` (`surfaceY = waterY`, `shoreY = groundY`; includes lowland ponds) or `estimated` (upland water just below its shore). `shoreY` is the `terrain.bin` height across the water. Use `surfaceY` from here when it differs from `water.json`.

## Tools
```
uv run python -m geopipe.terrain --area core --base V0 --out OUT --cache CACHE [--debug dbg.pkl]
    [--spacing 4] [--encoding float32|uint16] [--water-y 1.0] [--osm EXTRACT.pbf]
uv run python -m geopipe.terrain.review --base V0 --out OUT --debug dbg.pkl --cache CACHE --review DIR
```
`structures.json` holds curated deck and tunnel heights and cuttings under named decks; `spots.json` holds reference heights used only for evaluation. `geopipe.terrain.io.load(dir)` reads a grid back.
