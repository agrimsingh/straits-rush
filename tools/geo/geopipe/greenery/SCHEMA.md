# Greenery layers (v1)

Extends the shared geo schema. Conventions (world x/z, open rings, multipart `.1` suffixes) are unchanged. Ids do not depend on the build extent or release. Surveyed features keep OSM or NParks ids (data.gov.sg areas and routes use the dataset's object id or a name slug). Estimated trees use `t<cx>.<cz>`, their 5 m cell on a fixed world grid, so an id survives small shifts inside that cell. Estimated area ids encode a representative point.

```
uv run python -m geopipe.greenery --area core --base BASE --out OUT --cache CACHE [--pbf extract.osm.pbf] [--streets DIR]
uv run python -m geopipe.greenery.render BASE OUT map.jpg --mode trees|canopy|green [--area=x0,z0,x1,z1]
uv run python -m geopipe.greenery.evaluate --base BASE --out OUT --cache CACHE --pbf FILE --json metrics.json
```
`--max-trees` caps the count (default 2300 per km² of land) by widening spacing. `--pbf` is optional; it defaults to a matching extract in `CACHE/osm`, `CACHE/../osm` or `$GEO_WORK/raw`.
`--streets` (output of `geopipe.streets`, found automatically beside `--base`) widens carriageways out to surveyed kerbs, by at most 3 m per side, and keeps trunks off kerb lines, crossings, surveyed paths, linkways and street furniture.

## green.json
Every v0 item is kept with its id, geometry and v0 fields. New items use only the v0 `kind` values and carry only ground that v0 left uncovered. Added fields:
| field | meaning |
|---|---|
| `canopyCover` | 0–1, share under observed tree canopy (≥ 3 m) |
| `source` | `osm`, `nparks`, `ura` (Master Plan 2025), `ncs` (ecosystem map) or `canopy` (canopy/NDVI-derived) |
| `access` | `public`, `residents`, `private`, `restricted`, `paid` |
| `accessSource` | `osm` (tag), `curated`, `estimated` (from designation, land use and kind) |
| `designation` | null or `park`, `nature-park`, `nature-reserve`, `national-park`, `nature-area`, `heritage-road`, `park-connector`, `open-space`, `secondary-forest`, `managed-grove`, `mangrove`, `scrub` |
| `canopyHeight`, `lowVegCover` | mean height (m) of the covered part; 0–1 share of turf/shrubs outside canopy |
| `estimated` | true when the outline is inferred |
| `manager`, `altName` | optional; `manager: "NParks"` when matched to an NParks park |
| `zones` | optional ids of containing `zones` |

Mangrove extents are items with `designation: "mangrove"` (`kind: "wetland"`); scrub extents have `kind: "scrub"`.

Inferred areas (`source` other than `osm`) with mean NDVI below 0.25 are dropped.

Two extra top-level arrays keep non-surface data out of `items`, so that consumers drawing `items` as lawn do not paint over city blocks:
- `zones[]`: `{id, footprint, holes, areaM2, kind: tree-conservation-area|nature-area|nature-reserve|national-park, name, canopyCover, source, access}`. Regulatory overlays. `access` is `mixed` for conservation areas, which span private land. Vegetated, previously unmapped parts of nature zones also appear in `items`.
- `routes[]`: `{id, kind: park-connector|nature-way, name, group (loop), points, length, canopyCover (within 8 m), source, access}`. Planted verges along park connectors appear in `items` with `designation: "park-connector"`.

## trees.json
Every v0 tree is kept with its id and position. Items are ordered by tile. Top level: `kinds[]`, `contexts[]`, `species{name: {commonName, kind}}`.
All v0 fields are present on every item, plus:
| field | meaning |
|---|---|
| `kind` | `rain-tree`, `angsana`, `broadleaf`, `palm`, `frangipani`, `shrub-tree` (small ornamental, under ~9 m), `mangrove` |
| `estimated` | false for surveyed positions (OSM, NParks heritage), true for detected or generated ones |
| `context` | `street`, `median`, `park` (also open land away from buildings), `waterfront`, `courtyard` (within 40 m of buildings off the street), `forest` |
| `source` | `osm`, `osm-row`, `nparks-heritage`, `canopy` (crown found in CHMv2), `ncs-canopy` (crown in canopy refilled from the ecosystem map), `canopy-verge` (verge position under observed canopy), `verge-fill` (verge position filled without canopy evidence) |
| `road` | optional v0 road edge id for trees placed along a verge or median |
| `heritage`, `heritageRef` | `heritage: true` on NParks heritage and OSM `natural_monument` trees, omitted otherwise; `heritageRef` is the NParks reference |
| `trunkDiameter`, `trunkEstimated` | trunk diameter (m) at breast height; estimated from kind, height and crown unless OSM tags it |
| `sizeAdjusted` | optional `mature-avenue`: height and crown were raised by hand on a mature avenue. `observedHeight` and `observedCrown` hold the values from before |
| `onCarriageway` | optional `true` on surveyed trees that lie more than 0.2 m inside a base carriageway, with `onCarriagewayDepth` (m) and `carriagewayRoad` (edge id). They are not moved |
| `kindEstimated` | optional, on v0 trees whose kind was inferred |

For `estimated` trees, `species` and `commonName` are assigned from a context palette weighted by local prevalence and observed height, with one dominant species per stretch of road. They describe the mix, not the individual tree. v0 trees with `sizeEstimated` get new `height` and `crown` values from the canopy model. `crown` is diameter.
Generated trees are never inside building footprints (any height), on any non-tunnel carriageway, or in water. `mangrove` trees therefore stand only on the land side of the shore.

## canopy.json + canopy.bin
`canopy.bin` is raw, headerless uint8. Bands are planar: all of band 0, then all of band 1.
`raster`: `{file, encoding, layout, cellSize: 4, width, height, originX, originZ, bands[], minCanopyHeight, ecosystemClasses}`.
Cell (`row`, `col`) covers x in [originX + 4·col, +4) and z in [originZ + 4·row, +4); row 0 is the north edge. Byte index = `band.offset + row·width + col`. Value = `byte·scale + bias`.

| band | meaning |
|---|---|
| `height` | mean canopy height (m) of the covered part of the cell, 0.25 m steps |
| `cover` | 0–1 canopy fraction |
| `groundVeg` | 0–1 fraction of turf or shrubs outside canopy |
| `ecosystem` | class code from `ecosystemClasses`, 0 unknown (to 2018) |
| `ndvi` | Sentinel-2 median NDVI 2025–2026; raw byte 0 = no data |
| `ethHeight` | ETH 10 m canopy height, unmodified reference |

`height` and `cover` combine CHMv2 (≥ 3 m, with construction sites and areas cleared since the imagery removed), canopy refilled from the ecosystem map where recent NDVI agrees, and the crowns of `verge-fill` and surveyed trees. `ecosystem`, `ndvi` and `ethHeight` are omitted when unavailable.
`stats` gives land-area shares. `items[]` summarises each 256 m tile: `{id: "<tx>_<tz>", minX, minZ, canopyCover, canopyHeight}`.

## planting.json
Top level: `palettes{id: {title, plants: [{species, height}]}}`.
Items: `{id, form, kind, palette, species, height, context, source, estimated}`.
- `form: "line"` → `points`, `length`, `width`. `form: "area"` → `footprint`, `holes`, `areaM2`.
- `kind`: `strip` (continuous bed along a verge, median, shore or path), `hedge`, `planter` (bed against a building), `shrub-bed`.
- `source`: `osm`, `canopy` (low canopy in gardens) or `generated`. `species` is the lead species and is always illustrative; mix in others from `palette`.
- Optional `road` (v0 edge), `building` (v0 id), `green` (green.json id).
