# buildings.json v1

File produced by `tools/geo/geopipe/buildings_v1`. Same layout and conventions as v0 (`tools/geo/SCHEMA.md`, additions below). Every v0 id, field, footprint, vertex order and part id is kept. Fields marked optional are omitted when unknown.

Known OSM massing changes only where it was contradicted by better evidence or was clearly implausible.

## Changed meanings
| field | meaning |
|---|---|
| `height` | top of the tallest part. For active construction sites this is the height built so far; see `construction.plannedHeight`. |
| `minHeight` | lowest base of any part |
| `heightSource` | `measured` (OSM height tag), `osm-levels` (OSM storeys), `estimated`, plus `hdb` (HDB floor count), `published` (published height or storey count), `overture` |
| `heightEstimated` | true for every inferred value (`heightSource == "estimated"`) |
| `levels` | corrected when HDB or a published source gives a storey count; otherwise as in v0 |
| `year` | completion year. v1 also reads 20th-century OSM dates, which v0 dropped. Years that OSM stamps on a whole conserved district (founding or restoration dates) are cleared. |
| `underConstruction` | true for active sites, including towers OSM maps as finished inside an active site. False for sites known to be complete. |
| `address`, `name`, `type` | rarely filled or corrected (HDB address where missing; a few curated fixes) |
| `parts[].height`, `minHeight`, `heightSource`, `levels`, `roof` | parts are rescaled together with the building so stacks stay joined; a roof `height` taller than its part is cleared |

## Added building fields
| field | meaning |
|---|---|
| `source` | footprint origin: `openstreetmap`, or `overture:<dataset>` for added buildings (ids `ov-<overture id>`) |
| `heightRef` | detail of where the height came from; corrections end with `[v0 <m>]` |
| `heightConfidence` | 0–1 |
| `heightV0` | optional. The v0 height, present when v1 changed it |
| `typology` | `glass-tower` `brutalist` `colonial` `shophouse` `condo` `hdb` `modern-midrise` `mall` `worship` `hawker` `industrial` `landed` `canopy` `station` `construction` `utility` |
| `kit` | buildings kit: `glass` `concrete` `colonial` `shophouse` `condo` `hdb` `mall` `utility` |
| `typologyConfidence` | 0–1 |
| `typologyReason` | the rule that fired |
| `storeys` | optional integer. Omitted for canopies, some stations and structures |
| `storeysEstimated` | optional `true` when `storeys` was derived from the height |
| `hdbBlock` | optional HDB block number, e.g. `"1C"` |
| `hdb` | optional `{units, types}`; `types` lists flat types, most common first |
| `conserved` | URA conserved building or national monument |
| `conservationArea` | optional URA conservation area |
| `nationalMonument` | optional gazetted name |
| `zoning` | optional URA Master Plan 2025 land use, as published (upper case) |
| `plotRatio` | optional gross plot ratio |
| `zoningCode` | optional non-numeric ratio code: `EVA` (subject to evaluation), `LND` (landed), `SDP` |
| `heightLimit` | optional URA control, e.g. `"6 storeys"` or `"36 m SHD"` |
| `era` | optional `pre-war` (<1946), `post-war` (<1965), `1970s` (1965–84), `1990s` (1985–99), `2000s` (2000–14), `contemporary` |
| `yearSource` | optional `hdb` `published` `wikidata` `nea` `osm` `curated` |
| `district` | optional URA subzone |
| `frontEdges` | indices `i` of `footprint` edges `i → (i+1) % n` facing a street; may be empty |
| `fiveFootWay` | true for shophouses with a street front |
| `construction` | optional `{progress (0–1), plannedHeight, plannedStoreys, expectedYear}`. At progress 1 the building takes its finished `typology` and `kit` while `underConstruction` stays true |
| `hidden`, `hiddenReason` | optional. Duplicate or redundant footprint that should not be drawn |

`parts[].typology` and `parts[].kit` are optional and appear only when a part differs from its building, such as a mall podium under a tower, an HDB slab over a market podium, or a conserved front below a later block. Otherwise use the building's values.

## Typology to kit
| typology | kit |
|---|---|
| `colonial`, `shophouse`, `condo` (includes serviced apartments), `hdb`, `mall` | same name |
| `glass-tower` (any tall non-residential tower) | `glass`; `concrete` before 1984, for hotels before 2005, institutions, and other towers under 120 m built before 1990 or undated |
| `brutalist` | `concrete` |
| `modern-midrise` | `concrete`; `glass` for glazed or recent (2008+) office blocks of 25 m and up; `mall` for large podiums around CBD towers and low, shop-dense commercial blocks |
| `hawker` | `mall` |
| `landed` | `condo` |
| `worship` | for heritage temples, mosques, churches and synagogues `colonial`, or `shophouse` for Chinese halls and narrow ones; else `concrete` |
| `utility` | `concrete` for multi-storey car parks and large plants, else `utility` |
| `industrial` | `utility`; `concrete` from 25 m |
| `shophouse` with a 9+ storey block | the block's own class; low parts keep `shophouse` |
| `canopy`, `station`, `construction` (progress below 1) | `utility` |

## stats.json
Counts by source, typology and kit; attribute coverage; estimator holdout metrics against the v0 estimator; per-tower comparison with published heights.

## Usage
```
cd tools/geo
uv run python -m geopipe.buildings_v1 --area core --base DIR --out DIR --cache DIR [--osm FILE] [--no-eval]
uv run python -m geopipe.buildings_v1.review BASE OUT IMGDIR
uv run python -m geopipe.buildings_v1.check BASE OUT
```
If `--base` doesn't cover the area, v0 layers are generated inside `--cache`. Areas with few known heights reuse `train.csv`, an anonymous sample of features.

Cached downloads are bundled as `raw/buildings/cache.tar.gz`; extract that archive into `--cache` to reuse them. `check` compares a full run with its base.
