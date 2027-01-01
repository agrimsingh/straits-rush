# Street layers

Schema version **1**, following the base geo schema (`tools/geo/SCHEMA.md`). Built by `tools/geo/geopipe/streets/` from LTA DataMall, data.gov.sg and OpenStreetMap.

## Conventions
Every file uses the shared envelope with `items`. Geometry follows that schema: `[x, z]` in metres, `form` is `point` (`x`, `z`), `line` (`points`, `length`) or `area` (`footprint`, `holes`, `areaM2`). Lines and crossing spans are clipped at the coverage edge. Kerb and lane lines are simplified to 0.1 m. Optional fields are omitted when unknown.

| field | meaning |
|---|---|
| `id` | stable id. LTA features are `<prefix>-<hash>` of their source coordinates and type; OSM features keep their `n`/`w` id; an OSM node used as both a crossing and a hump gives the hump the suffix `-hump`. |
| `kind`, `subtype` | feature family and decoded variant. `unknown` marks an undecoded code. |
| `level` | vertical level: 0 at grade, 1 and 2 elevated, -1 and -2 below ground. From LTA `LVL_NUM` (2, 9, 10, 8, 7). `temporary` marks LTA level 16. |
| `levelEstimated` | LTA gives no level for this layer, so it was taken from the nearest parallel lane markings. |
| `edge` | id of the matched edge in `roads.json`, or null when none is near (for LTA crossings, when no edge crosses the line or its extension within 15 m). |
| `side` | `left` or `right` of that edge's `from`→`to` direction (positive lateral = left), at the feature's midpoint. Null when `edge` is null. |
| `heading` | radians, 0 = north, positive = counter-clockwise. Forward = (-sin h, -cos h). |
| `headingEstimated` | true when `heading` was inferred or its convention is uncertain. |
| `source` | `lta`, `lta-api`, `data.gov.sg` or `osm`. |
| `estimated` | the geometry itself was generated or its position was corrected. |
| `sideMismatch` | true on paint that runs against left-hand traffic on its side of a two-way carriageway, and on a bus stop left on the right of a one-way edge. |

`heading` meaning: arrows and words point in the direction of travel. Everything else points out of its front face, so a sign or signal faces oncoming traffic, a lamp's arm reaches over the road and a bench faces the way a seated person looks.

## kerbs.json
`kerb` lines. `subtype`: `edge` or `island` (closed loop).

## markings.json
`styles` maps each lane `code` to `{subtype, colour, pattern: solid|dash|zigzag|symbol, width, dash?: [mark, gap], double?, secondColour?, secondWidth?, sideWidth?, busLane?, styleEstimated?, description}` in metres. `styleEstimated` means the width or dash length is assumed. Codes follow the current LTA scheme: Q, Q1, Q2 = full-day bus lane, R = vibraline, S = bus zone, Z = multi-headed arrow. The 2021 table in the DataMall user guide assigns Q, R, S and V differently.

| kind | form | fields |
|---|---|---|
| `lane_line` | line | `colour`, `code`. Subtypes include `lane`, `lane_approach`, `centre_solid` (also used for hatching), `centre_dashed`, `double_white`, `stop_line`, `shoulder_edge`, `edge`, `give_way`, `no_parking`, `no_parking_day`, `zigzag*`, `bus_lane*`, `full_day_bus_lane*`, `bus_zone`, `turning_pocket`, `crossing_edge`, `vibraline`. |
| `yellow_box` | area | `colour`, `code`, `strokes` (the surveyed paint lines). The outline is assembled from the strokes. |
| `arrow` | point | At the base of the arrow. `colour`, `code`, `partTime?`. On two-way edges, lying on the correct side of the divide between directions (from the measured kerbs and tagged lanes) helps choose the edge. Subtypes `straight`, `left`, `right`, `straight_left`, `straight_right`, `left_right`, `straight_left_right`, `merge_left`, `merge_right`, `u_turn`. |
| `word` | point | Centre of one painted word. `text`, `colour`, `colourEstimated`. Subtypes `text`, `reserved`, `bus_lane_hours`, `speed`, `route`, `number`, `graphic`. |
| `street_paint` | area | Red surfacing near schools. |
| `detector_loop` | area | Signal detector loop cut into the asphalt. |

## crossings.json
`crossing` lines along the centre of the crossing. `subtype`: `signalised`, `zebra`, `bicycle`, `marked`, `informal` (unmarked OSM crossing). `width`, `widthSource`, `subtypeSource` (`lta-context`, `osm`, `default`), `raised?`, `beacons?`. `raised` also marks OSM crossings on a traffic-calming node. LTA publishes no crossing type, so it is read from nearby signals, beacons, zigzag lines and crossing edge markings. OSM crossings fill gaps more than 8 m from LTA ones.

## furniture.json
`signs` maps a sign `code` to `{meaning, category, speedLimit?, heightLimit?}`.

| kind | form | fields and subtypes |
|---|---|---|
| `signal` | point | One item per signal head; several share a pole. `code`, `bearingDeg` (raw LTA value), `armHeading?` for overhead heads. Subtypes `ground`, `ground_green_man_plus`, `miniature`, `overhead`, `overhead_median`, `filter_arrow`, `rag_arrow`, `pedestrian`, `pedestrian_countdown`, `countdown_timer`, `bicycle`, `beacon`, `advance_warning`, `bus_b_signal`, `jumping_amber`, `floodlight`, `school_zone`. |
| `sign` | point | `code`, `mount` (`pole`, `two_poles`, `lamp_post`, `signal`, `gantry`, `bridge`, `wall`, `other`). Subtype is the category: `prohibitory`, `warning`, `information`, `supplementary`, `mandatory`, `street_name`, `cycling`, `*_name`. |
| `lamp_post` | point | `street` or `footpath` (from the F suffix LTA uses), `ref?` |
| `bollard`, `control_box`, `mirror` | point | |
| `bus_stop` | point | `ref` (5-digit code), `name`, `services?`, `servicesSource`, `shelter?`, `shelterRef?`. When LTA's point lies right of a one-way centreline and no nearby bus road has it on the left, and OSM confirms the left or the point is inside the carriageway, the stop is moved to 1 m beyond the left kerb and marked `estimated`. |
| `taxi_stand` | point | `stand`, `stop`, `pickup_dropoff`; `ref?`, `name?`, `lots?`, `barrierFree?` |
| `bicycle_parking` | point | `capacity?`, `covered?` |
| `bench`, `bin`, `post_box`, `hydrant`, `barrier_gate`, `speed_camera`, `drinking_water`, `life_ring` | point | From OSM. `material?`, `backrest?` |
| `guard_rail`, `railing`, `fence`, `retaining_wall`, `pickup_bay` | line | |
| `hump` | line | `road_hump` or `raised_table`, across the road. |
| `strips` | line | `strip` is one strip. `strip_series` gives the first strip in `points`, the last in `end` `[x0,z0,x1,z1]` and the distance between them in `span`. |

LTA records a rotation for each signal symbol type. `heading` corrects for it with offsets measured against traffic direction: ground and pedestrian heads 0°, roadside overhead +90°, median overhead −90°, countdown timers and beacons 180°, filter and RAG arrows −90°. Signs are recorded in the direction of travel, so their face is turned 180°. No Entry signs (1003), with any exemption plate on the same pole, match the one-way edge whose traffic runs toward their back; `headingEstimated` is true when no edge fits that direction.

## structures.json
| kind | form | fields |
|---|---|---|
| `linkway` | area | Roof outline of a covered walkway. `length`, `width` (approximate). |
| `overhead_bridge`, `underpass`, `footbridge` | area (OSM: line) | Outline including stairs. `name?`, `ref?`, `covered?`, `clearance?`, `lift?` with `liftSource`, `lifts?` (positions from OSM), `ramp?`, `wheelchair?`, `cycleRamp?`, `width` for lines. A missing `lift` means unknown. |
| `flyover`, `vehicle_bridge`, `vehicle_underpass`, `vehicle_tunnel` | area | Deck or bore outline. `name?`, `clearance?`, `edges?` (road edges carried by it). A `vehicle_bridge` takes the elevated level of the edges it mostly carries; low river bridges stay at 0. |
| `culvert` | area | Drain crossing under the road. |
| `gantry` | line | `erp`, `directional`, `emas` (expressway message sign), `height_limit`. `ref?`, `clearance?`, `heading?` (faces oncoming traffic), `edges?`. |

## paths.json
Centrelines. `footpath` (`footpath`, `covered`) and `cycling_path` (`dedicated`, `shared`; `oneway` 1 = along `points`; `surface?`, `surfaceCode?`, `speedLimit?`, `name?`). Both carry `width` and `widthSource`. `CHSCS` is LTA's coloured high-strength coating; the other surface codes are interpreted from their abbreviations.

## road-extras.json
One item per `roads.json` edge.

| field | meaning |
|---|---|
| `id`, `edge` | road edge id |
| `measuredWidth` | kerb-to-kerb width, median over cross-sections, or null |
| `widthRejected` | true when kerbs were found but gave a width outside 2.7–5.5 m per tagged lane (edges with two or more tagged lanes; two-lane edges may have 3 m more for a shoulder or parking), so the measurement is null |
| `kerbLeft`, `kerbRight` | distances in metres from the centreline to each kerb, both positive |
| `offCentre` | true when one kerb offset is more than 4 times the other. The OSM line runs near, or possibly outside, one kerb; trust `measuredWidth` more than the split. |
| `kerbCoverage` | share of cross-sections that gave a usable measurement |
| `ltaRoadCode`, `ltaCategory` | LTA road code and `expressway`, `major_arterial`, `minor_arterial`, `primary_access`, `local_access`, or null (LTA leaves many central streets uncategorised) |
| `busLane` | `{type: normal\|full_day\|unknown, sides: [left\|right], source}` |
| `trafficFlow` | `{vehiclesPerHour, source, method, estimated, site?}`, both directions combined. See `traffic.json`. |
| `zone` | `school` or `silver` |
| `destinationTags` | raw OSM `destination*`, `junction:ref` and `exit_to*` tags from the way and the edge's end node (the node wins) |
| `junction` | `{ref?, name?}` of the OSM `motorway_junction` node at the start of an exit link or the end of an edge. OSM stores Singapore exit numbers there. |

Top level: `alignment` (measured LTA→OSM shift per method and any `applied` correction) and `zones[]` (`{id, kind, name, footprint, holes}`).

## traffic.json
`items[]`: `{id, edge, flow?, speed?}`.

- `flow`: `{vehiclesPerHour, weekend?, source, method, estimated, site?, from?, date?}`. `vehiclesPerHour` covers all lanes in both directions. `method`: `api` (weekday mean of the hourly volumes between 07:00 and 09:00 from LTA TrafficFlow; `weekend` is the same for Saturdays and Sundays), `along-road` (carried from edge `from`), `midblock` (peak survey hour), `midblock-split` (half of a two-direction count per carriageway), `junction-share` (junction total divided by incoming lanes), `class-per-lane` (estimate for other main roads).
- `speed`: `{band, speedKmh, samples[]}`. `band` is LTA's 1–8 speed band (10 km/h steps), `speedKmh` the middle of it, `samples` aligned with `speedSamples`.

Top level:
- `speedSamples[]`: capture times of the speed samples.
- `classFlowPerLane`: vehicles per hour per lane used for estimates.
- `countSites[]`: `{id, x, z, kind: midblock|junction, location, edge, date, unit, hours, total, peakHour, peakHourStart, meanHour, hourly, mix, movements, pedestrianPeakHour?}`. Motor vehicles only. `mix` holds shares of `car`, `taxi`, `lgv`, `hgv`, `privateBus`, `publicBus`, `motorcycle`.
- `roadWorks[]`: `{id, kind: works|opening, road, roadKey, start, end, owner}` for approved road works and planned openings. `owner` is `lta`, `private`, `telecom`, `water`, `power`, `infrastructure` or `other`. `roadWorksEdges[roadKey]` lists the edges of that road; LTA names only the road, so the list covers all of it.
- `taxiDensity`: `{cellSize, samples: [{time, count}], meanCount, cells: {"tx_tz": mean available taxis}}` on the shared 256 m tiles, or null.

## Usage
```
cd tools/geo
uv run python -m geopipe.streets --area core --base BASE --out OUT --cache CACHE [--pbf F] [--lta-api DIR] [--stats F]
uv run python -m geopipe.streets.render BASE OUT map.jpg cx cz size "title"
```
The cache holds `lta/*.zip`, `dgs/*.geojson` and `traffic_counts.json.gz`, downloaded on first use. A cache of loose layer zips plus `*.tar` bundles of that layout is also accepted. LTA API data is read only from a `geo.lta-api-cache` folder; the pipeline never calls the API.
