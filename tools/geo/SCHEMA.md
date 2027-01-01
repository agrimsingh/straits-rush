# Processed geo data

Schema version **1**. Build tools live in the repo under `tools/geo/`.

## Releases
- Files directly in `processed/` are the **latest** published data. `manifest.json` lists every layer with its file, count and release.
- A `<release>.ready` marker appears once that release is fully written. `releases/<release>/` holds a frozen copy.
- v0 and v1 cover the whole phase 1–3 play area plus margin: x [-2560, 2304], z [-2048, 2560]. v0 is OpenStreetMap only; v1 adds terrain, streets, places, greenery, transit, landmarks and improved buildings (see "v1 layers" below, or `geopipe/<topic>/SCHEMA.md` in the repo).
- Within schema version 1 changes are additive: new layers and new optional fields. Ignore fields you don't know.

## Conventions
- Frame `world-xz` from `src/core/geo.ts`: metres, +x east, +z south. Points are `[x, z]`, rounded to 1 cm.
- Every file: `{schema: "geo.<layer>", schemaVersion, release, frame, coverage: {name,minX,minZ,maxX,maxZ}, sources, items: [...]}`. Graph files (`roads`, `walks`) replace `items` with the arrays listed below.
- Polygons: `footprint` (outer ring) and `holes` (array of rings). Rings are **open**: the first vertex isn't repeated. Seen from above (north up), `footprint` runs counter-clockwise and holes clockwise. Numerically in (x, z) the outer shoelace sum Σ(x0·z1 − x1·z0) is negative. Multipolygons are split into one item per polygon, with ids suffixed `.1`, `.2`…
- Polylines: `points`. Point features: `x`, `z`. Mixed layers carry `form`: `"area" | "line" | "point"`.
- Ids come from OSM: `n123` node, `w123` way, `r123` relation, `w123:4` the 5th segment of a way.
- `names` is a map of `en|zh|ms|ta` to localized names. Missing values are `null` or `{}`.
- `layer` is the OSM stacking order (0 = ground). Heights are metres above local ground; `height` is the top of the volume, roof included.

## buildings.json
One item per building. **To draw massing, extrude every entry of `parts`** and ignore the outer footprint for drawing. Every building has at least one part.
| field | meaning |
|---|---|
| `id`, `footprint`, `holes`, `centroid`, `tile`, `areaM2` | outline |
| `height`, `minHeight` | top of the tallest part; lowest base of any part |
| `heightSource` | `measured` (explicit height tag or surveyed value), `osm-levels` (storeys × storey height), `estimated`; v1 adds `hdb`, `published`, `overture` |
| `heightEstimated` | true for inferred values |
| `levels` | storeys, or null |
| `name`, `names`, `site` | building name; `site` is the enclosing complex or estate |
| `type` | OSM `building` value (`yes`, `office`, `residential`, `hotel`, `roof`, `construction`, …) |
| `use` | e.g. `amenity:place_of_worship`, `shop:mall`, `residential:HDB`, or null |
| `landuse` | enclosing OSM land use, or null |
| `address` | `{houseNumber, street, postcode, houseName, text}` or null |
| `year`, `layer`, `wikidata`, `underConstruction` | some `year` values are rough |
| `appearance` | optional `colour`, `material`, `roofColour`, `roofMaterial` |
| `parts[]` | `{id, footprint, holes, minHeight, height, heightSource, levels, minLevel, name, appearance, synthetic, roof: {shape,height,levels,orientation,direction}\|null}`. `synthetic` parts were generated from the outline. |

OSM `height` tags in Singapore are sometimes approximate. Underground station boxes and indoor rooms are excluded.

## roads.json (drivable graph)
Singapore drives on the **left**. Dual carriageways are usually two one-way edges.
- `nodes[]`: `{id, x, z, signal, kind, degree, boundary}`. `kind` is `signal`, `crossing`, `motorway_junction`, `turning_circle`, `toll_gantry`, `stop`, … or null. Nodes exist at junctions, way ends and these features. `boundary` marks dead ends at the coverage edge.
- `edges[]`: `{id, way, from, to, points, length}` plus
  - `class` (OSM highway value, e.g. `primary`, `primary_link`, `service`), `link`, `service`
  - `name`, `names`, `ref`
  - `lanes`, `lanesForward`, `lanesBackward`, `lanesEstimated`
  - `width` (metres of carriageway), `widthSource` (`measured|estimated`)
  - `oneway`: `1` = only `from`→`to`, `0` = both ways
  - `layer`, `bridge`, `tunnel`, `passage` (through a building), `covered`
  - `maxspeed` (km/h), `restricted`, `access`, `roundabout`, `surface`, `lit`, `sidewalk`
  - `busLanes`, `busLanesConditional`, `turnLanes`, `turnLanesBackward` (OSM syntax, left to right)
- `signals[]`: `{id, x, z, onRoad, kind: "vehicle"|"crossing", direction}`. Vehicle signals coincide with a graph node of the same id. Signals often sit on stop lines before a junction.
- `restrictions[]`: `{id, from, via, to, type}` where `from`/`to` are **way** ids (`edge.way`) and `via` is a node or way id.

## walks.json (pedestrian graph)
`nodes[]` as above (plus kind `elevator`). `edges[]`: `{id, way, from, to, points, length, class, subtype, name, width, widthSource, layer, bridge, tunnel, passage, covered, incline, conveying, stepCount, crossing, surface, level}`.
`class`: `footway|pedestrian|path|steps|cycleway|corridor|track`. `subtype`: `sidewalk|crossing|traffic_island|null`. Nodes shared with the road graph share ids. Pedestrian plazas are in `ground.json`.

## Surface layers
- `water.json`: `{id, footprint, holes, areaM2, kind, name, names, surfaceY, cutsLand, navigable, layer}`. `kind`: `sea|reservoir|river|canal|lake|pond|water|swimming_pool|fountain|…`. `surfaceY` is absolute world y (1.0) for connected water, null when it should follow the terrain or roof.
- `land.json`: `{id, footprint, holes, areaM2, kind}`. Dry land clipped to coverage; water with `cutsLand` is removed.
- `coast.json`: `{id, points, kind, landSide}`. Sea coastline; land is on the left of travel.
- `green.json`: `{id, footprint, holes, areaM2, kind, name, names, layer, sport, surface}`. `kind`: `park|garden|grass|meadow|wood|scrub|pitch|playground|cemetery|flowerbed|wetland|golf`. Polygons may overlap (a wood inside a park). `pitch` and `playground` may be hard surfaces.
- `ground.json`: `{id, footprint, holes, areaM2, kind, name, layer, surface?, tag?}` with `kind`: `plaza|construction|parking|beach|sand|bare_rock|cycleway`.
- `trees.json`: `{id, x, z, species, commonName, leafType, denotation, name, height, crown (diameter), sizeEstimated, source}`. OSM trees are sparse; v1 adds density.

## Structures
- `bridges.json`: area items `{form:"area", kind:"bridge", footprint, holes, areaM2, name, names, structure, layer}` are deck outlines; line items `{form:"line", kind:"road"|"foot"|"bridge", edge?, points, length, width?, name, structure, layer}` reference graph edges.
- `piers.json`: `{form, kind: pier|breakwater|quay|groyne, name, floating, width?}` plus footprint or points.
- `rail.json`: tracks `{form:"line", kind: subway|rail|light_rail|monorail|disused|platform|…, points, length, name, names, ref, colour, service, layer, bridge, tunnel, passage, covered}`; areas `{form:"area", kind: station|platform, …}`; points `{form:"point", kind: station|entrance|stop|halt, x, z, name, names, ref, layer, level}`.

## Tools
```
cd tools/geo
uv run geo all --area core            # slice | core | wide | --area=minx,minz,maxx,maxz
uv run geo fetch --area core && uv run geo build --area core --out OUT   # base layers only
uv run geo render OUT map.jpg
```
