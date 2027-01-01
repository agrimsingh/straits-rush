# Places and hotspots

Schema version **1**. Both files use the standard envelope and conventions of `tools/geo/SCHEMA.md`. Source: `tools/geo/geopipe/places/`.

## places.json
Named businesses and points of interest. The envelope adds `categories`, the fixed list of category values.

| field | meaning |
|---|---|
| `id` | `osm-n123`, `ovt-<16 hex of GERS id>` or `gov-<dataset>-<hash>` of the leading record |
| `name` | display name. Script-only native names get their real Latin counterpart prefixed when a source has one |
| `nameSource` | `osm`, `overture` or `official` |
| `names` | `{en, zh, ms, ta}` from source tags, Wikidata, or splitting a real bilingual name. Missing languages are absent; nothing is translated |
| `sign` | short signage text, about 26 Latin widths at most |
| `scripts` | ISO 15924 codes present in `name` and `names`: `Latn`, `Hani`, `Jpan`, `Kore`, `Taml`, `Thai`, `Arab`, `Deva`, `Mymr`, `Cyrl` |
| `category` | see below |
| `subcategory` | free text from the source, e.g. `korean`, `hairdresser`, `hawker_centre`, `food_court` |
| `brand` | chain brand or null |
| `x`, `z`, `tile` | original source position. It can lie outside `building` when an address placed the record elsewhere |
| `building` | v0 building id or null |
| `frontage` | see below, or null |
| `level` | 0 ground (Singapore `#01`), 1 = `#02`, -1 = `#B1` |
| `levelEstimated` | true when no source stated the floor |
| `storefront` | true for a ground-floor unit that should be drawn on the facade. Its `frontage` is always set |
| `unit` | normalised unit such as `#01-23/24`, or null |
| `hours` | OSM `opening_hours` string or null |
| `week` | optional parse of `hours`: 7 lists, Monday first, of `[open, close]` hours. `close` > 24 runs past midnight |
| `confidence` | 0–1 likelihood that the place exists here |
| `prominence` | 0–1 map importance. Roughly: <0.3 ordinary shop, >0.6 district landmark, >0.85 city landmark |
| `sources` | leading source first: `osm`, `overture`, `gov:<dataset>` (listed in ATTRIBUTION.md) |
| `inside` | optional id of the mall or hawker centre containing this place |
| `wikidata` | optional Wikidata id |

Categories: `cafe restaurant fast_food bakery hawker bar nightlife convenience supermarket retail fashion mall bank finance hotel office civic worship museum culture attraction park entertainment fitness clinic pharmacy beauty education services transit`.
`bakery` covers dessert shops, `finance` money changers and pawnshops, `beauty` salons and spas, `culture` theatres, galleries and libraries, `fitness` gyms and stadiums, `clinic` hospitals.

### frontage
`{x, z, a, b, edge, t, width, heading, street}` on the building's outer `footprint`.
- `x`, `z` is the centre. `edge` is the segment `footprint[edge]` → `footprint[(edge+1) % n]` and `t` the fraction along it.
- `a` is the left end and `b` the right end seen from the street. `width` = |b − a| in metres. A span may extend over nearly collinear neighbouring edges, so prefer `a`/`b` to `edge`/`t`.
- `heading` points out to the street (contract radians). `street` may be null.
- Storefronts on one building don't overlap. Numbered units run in sequence along each facade; the direction and exact spacing are estimated.
- Storefronts need `confidence` ≥ 0.7, a wall that reaches the ground and a position within 100 m of the place. Offices, schools and most civic buildings are never storefronts.
- A few non-storefront landmarks also carry a `frontage` marking their main face.

## hotspots.json
`{id, kind, name, x, z, tile, radius, intensity, peakPeople, profile, weekday, weekend, estimated, activitySource, places, sources}`
- `kind`: `hawker mall attraction museum worship park venue nightlife dining shopping office station`.
- `radius` in metres. `intensity` 0–1 compares hotspots. `peakPeople` is a very rough head count at full activity.
- `weekday`, `weekend`: 24 values 0–1, one per local hour starting at 00:00. Multiply by `intensity`.
- `profile` names the curve template. Known opening hours mask the curve.
- `estimated` is always true. `activitySource` is `estimated`, or `lta` when the curve shape comes from LTA station volumes.
- `places`: ids of the contributing places (up to 12).

## Tools
```
uv run python -m geopipe.places --area core --base <v0 dir> --out OUT --cache CACHE [--osm file.pbf] [--buildings v1/buildings.json]
uv run python -m geopipe.places.review <v0 dir> OUT map.jpg [fronts|points|hotspots] ["x0,z0,x1,z1"] [title]
```
Station curves use `CACHE/../lta-api/pv-train-*.zip` when present, or fetch it if `LTA_ACCOUNT_KEY` is set. Without `--osm` the extract is looked up in `$GEO_WORK/raw`, `CACHE` and `CACHE/../osm`. `--buildings` swaps in a newer building layer; `hidden`, `underConstruction` and `typology` are honoured. `places-stats.json` beside the output holds run statistics.
