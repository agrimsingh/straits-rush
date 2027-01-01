# Transit layers

Schema version **1**, release v1. Five global layers: `mrt`, `schedules`, `buses`, `ridership`, `boats`. They follow the shared envelope and conventions (points `[x, z]`, open rings, `heading` in radians where 0 faces −z and positive turns left). Missing values are `null`.

## Conventions
- **Extent.** Rail data (`mrt`, `schedules`, rail ridership) covers the whole island so a city map can draw the full network; `inArea` marks what lies inside `coverage`. Buses, bus ridership and boats are limited to `coverage`.
- **Heights are absolute world y**, the same datum as terrain (lowland ground `4.0`). This holds for `y`, `depthY` and `groundY`.
- **Clock times** are `"HH:MM"` in Singapore time within a service day and run past `24:00` after midnight.
- `source` on each record names its origin: `lta-datamall`, `lta-datamall-mirror` (same LTA data through a community mirror), `lta-gtfs`, `data.gov.sg`, `openstreetmap`, `mrtdown`, `curated`, `estimate`.
- `dayTypes` is `weekday | saturday | sunday` (sunday covers public holidays) except in ridership.

## mrt.json
Top level: `vertical {datum: "absolute", groundY, groundSource: "terrain"|"flat"}`, `lines[]`, `stations[]`.

### lines[]
| field | meaning |
|---|---|
| `id`, `code` | `NSL EWL NEL CCL DTL TEL BPLRT SKLRT PGLRT`; `code` is the two-letter prefix |
| `name`, `names`, `colour` (`#rrggbb`), `mode` (`mrt\|lrt`), `operator` | identity |
| `cars`, `doors`, `trainLength` | cars per train, platform doors per side (null on LRT), approximate length in metres |
| `loop` | true when a pattern is a closed loop |
| `stations[]` | `{id, code, x, z, inArea}` in code order with branch stations last (the Circle Line runs straight through from CC1) |
| `patterns[]` | `{id, kind: main\|branch\|loop\|lasso, loop, stations[], codes[], directions[]}`. A branch lists its own stations plus the junction; a lasso runs out and back around a loop |
| `history` | CCL only: `{loopClosed, stage, addedCodes, renamedCodes}` for the 2026 closing of the loop |
| `directions[]` | one per running direction, below |

### directions[]
`{id, direction, pattern, name, names, circular, headsign, headsignStation, stops[], points, y[], length, inAreaSpans, depthEstimated, source, osm}`
- `id` is `<pattern>:<direction>`, e.g. `DTL_MAIN:0`. `direction` 0 runs in ascending station-code order (on the Circle Line 0 is anticlockwise).
- `stops[]`: `{station, code, s}`, `s` being metres along `points`. Circular directions end where they start.
- `points` and `y[]` are parallel. Track is simplified to 0.5 m and densified to 60 m near coverage, 6 m elsewhere.
- `y` runs in a straight grade between consecutive platforms (tunnels pass straight under hills), with located ramps between viaduct and tunnel. Near coverage, tunnel profiles are solved together for at least 8 m clearance at crossings and grades near 3.5%; elsewhere crossings get a simpler dip. It is always estimated between stations.
- `inAreaSpans`: `[firstIndex, lastIndex]` pairs of `points` inside coverage, one vertex of margin included.

### stations[]
| field | meaning |
|---|---|
| `id` | slug of the English name, e.g. `raffles-place` |
| `codes[]`, `formerCodes[]`, `abbr` | current codes (`CC34`), retired ones (`CE1`), operator abbreviation |
| `name`, `names` | `en zh ms ta`; `ms` defaults to the English name |
| `x`, `z`, `groundY`, `tile`, `inArea` | mean of the platform centres |
| `lines[]`, `interchange`, `structure`, `opened` | `structure`: `underground\|elevated\|at_grade\|in_building`. `opened` is indicative |
| `featured` | true for the four priority interchanges (Bayfront, Raffles Place, Chinatown, Dhoby Ghaut) |
| `footprint`, `holes`, `areaM2`, `footprintSource`, `moreFootprints[]?` | station box, only within 300 m of coverage |
| `concourseLevel?`, `levels[]?`, `layoutNote?` | curated floor stack `{level, use}` for major interchanges |
| `exits[]`, `platforms[]`, `transfers[]`, `source` | |

**exits[]** `{id, code, x, z, y, heading, headingSource, accessible, accessibleSource, kind, source, osm, inArea, official?}`
- The exit list is LTA's (`source` `data.gov.sg`), completed with a few extra exits whose `source` is `openstreetmap` or `curated`. Position is the matching OSM entrance where one exists, with LTA's point kept in `official`.
- `heading` is the way a person faces **leaving** the station. `headingSource`, most trusted first: `curated` (set by hand), `walk-graph` (along the adjoining stairs, passage or footway), `building-footprint` (along an entrance shelter or through a frontage), `station-box` (along an arm of the station box), `away-from-station` (away from the nearest platform).
- `accessible` is step-free access; null when unknown. `kind`: `street|underground-link|building-link`.

**platforms[]** One entry per line per deck.
`{id, line, stationCode, deck, crossPlatform, points, footprint, holes, x, z, length, width, layout, deckForm, layoutSource, geometryEstimated, level, levelIndex, levelEstimated, depthY, depth, groundY, depthEstimated, depthSource, depthRef, faces[]}`
- `layout` describes how that line's two directions sit: `island|side|stacked`. `deckForm` is the shape of this deck: `island|side`.
- `signLevel?` is the label on station signage where it differs from `level`, which follows the physical order.
- On a cross-platform interchange both lines' entries share one `deck` id and repeat the same geometry. **Draw each `deck` once.**
- `points` is the deck centreline. Geometry is a rectangle fitted to the tracks.
- `level` like `B3` or `L2`; `levelIndex` is 0 at ground, negative below.
- `depthY` is the absolute platform height; `groundY` is the ground over the platform centre and `depth` the metres below it (negative on viaducts). `depthY = groundY − depth`. Published depths sometimes measure the excavation floor, so treat them as approximate.
- `depthSource`: `wikipedia|sgwiki|engineering-report|estimate`; `depthRef` holds the citation or reasoning.
- `faces[]`: `{code, codeSource, direction, next, heading, side, stop}`. `stop` is the point on the track where the train centre stops; `side` (`left|right`) is where the deck lies relative to travel; `next` is null at a terminus, except where trains reverse on that track.

**transfers[]** `{id, from, to, fromCode, toCode, station, kind, seconds, estimated, source}`. `kind`: `cross-platform|paid|unpaid-link|walk`. `walk` links lead to another station (`station`). All times are estimated from distance and height difference.

## schedules.json
`{dayTypes, serviceDates, periods[], feedVersion, directions[]}`. One concrete ordinary date per day type is read from LTA's GTFS (`serviceDates`). `periods[]` `{id, start, end}`: `early, amPeak, midday, pmPeak, evening, late`. **All durations and headways are seconds.**

`directions[]`: `{id, line, pattern, direction, name, referenceStation, headways, trips, workings[], dwellSeconds, totalSeconds, segments[], stops[], estimated, source}`. `id` matches `mrt` directions.
- `headways[dayType][period]`: mean gap between departures at `referenceStation` (a typical stop inside coverage); null when too few trains. Counts every train in that direction, except that a direction sharing track (the Dhoby Ghaut branch) counts only its own.
- `trips[dayType]`: own trains passing that stop.
- `workings[]`: the stopping patterns that make up at least 5% of them, `{from, to, headsign, trips, headways}`.
- `segments[]`: `{from, to, fromCode, toCode, distance, runSeconds, dwellSeconds, estimated, dwellEstimated}`. `runSeconds` is departure at `from` to arrival at `to`; dwell is spent at `to`. `distance` is in metres.
- On `CCL_BRANCH` much of the service counted in `headways` terminates early (at Stadium) and full runs are weekday-only, so pick destinations from `workings[]` and `lastToTerminus`.
- `stops[]`: `{station, code, offsetSeconds, firstLast[dayType]}`, one per departure point. `offsetSeconds` is relative to departure from the first stop. `firstLast` is `{first, last, lastToTerminus, estimated, source, headway: {amPeak, midday, pmPeak}}` or null when no train of that direction serves the stop that day. `lastToTerminus` is null on loops.

## buses.json
`{dayTypes, periods[], stops[], routes[]}`. Periods follow LTA's bands `amPeak, amOffpeak, pmPeak, pmOffpeak`.

**stops[]** `{id, code, name, road, x, z, positionSource, heading, edge, kerb, shelter, shelterSource, shelterBays, services[], source}`
- `id` and `code` are the 5-digit LTA stop code. LTA abbreviates names (`Bef`, `Opp`, `Stn`).
- `services[]` lists every service number calling there, in numeric order.
- `heading` is the direction of bus travel. `edge` is a `roads.json` edge; `kerb` is the point on its centreline beside the stop.
- `shelterBays` comes from LTA roof codes and is null when unknown.

**routes[]** One record per continuous stretch a service direction drives inside coverage.
`{id, service, direction, part, partCount, operator, category, loop, loopDesc, origin, destination, stops[], calls[], points, length, edges[], frequency, firstLast, source, pathSource, osm}`
- `id` is `<service>:<direction>` (`190:1`); later re-entries append `.1`, `.2`.
- `origin` and `destination` are the ends of the whole service; `direction` is LTA's 1 or 2.
- `points` follows road-edge centrelines in the legal direction; `edges[]` lists the edges in order.
- `calls[]`: `{stop, seq, s, t}`. `seq` is the stop's place in the full service, `s` metres along `points`, `t` **estimated** seconds since the first call of this part. Routes with no calls only pass through.
- `frequency[dayType][period]`: `{min, max, headway, estimated}` in **minutes**, or null. LTA publishes weekday ranges only, so weekend values are estimates. Buses before 06:30 fall in `amPeak`.
- `firstLast[dayType]`: `{first, last}` over the stops inside coverage, or null on days without service. Use it to bound spawns inside a period.
- `pathSource`: `osm-guided` or `routed`.

## ridership.json
`{dayTypes: [weekday, weekend], months, normalisation, stations[], busStops[]}`. `weekend` includes public holidays.
- `months.{rail,bus}`: `{month, days: {weekday, weekend}, holidaysKnown}`.
- Each record has `id` (station or bus stop id), `estimated`, `source` and per day type `{tapIn[24], tapOut[24], crowd[24], daily}`: average taps per hour (index 0 = 00:00–01:00) on one day; `daily` is the sum of tap-ins and tap-outs. Stations add `codes` (LTA's joined codes) and `inArea`.
- `crowd = min(1, sqrt((tapIn + tapOut) / reference))` where the reference (`normalisation.railReference`, `normalisation.busReference`) is the 99th percentile across the island. These are gate counts and exclude transfers inside a station.
- Stations opened after the measured month get the network median and `estimated: true`.

## boats.json
- `jetties[]`: `{id, name, names, kind: river-jetty|ferry-terminal, operator, x, z, berth, heading, pier, hours, estimated, osm, source}`. `x, z` is the landing, `berth` a point about 10 m out in open water, `heading` points from landing to berth, `pier` is a `piers.json` id or null.
- `routes[]`: `{id, name, kind: bumboat|ferry, loop, points, length, stops[], calls[], durationMinutes, headwayMinutes, hours, estimated, source}`. `calls[]` `{stop, s, at}` mark the nearest point on the route to each jetty.
- `hours` is `[start, end]`. The river cruise path and its timings are illustrative.

## Tools
```
cd tools/geo
uv run python -m geopipe.transit --area core --base V0 --out OUT --cache CACHE \
    [--lta-cache LTA_API_DIR] [--terrain DIR] [--date YYYY-MM-DD] [--offline] [--refresh] [--stats FILE]
uv run python -m geopipe.transit.check --base V0 --out OUT
```
LTA API data is taken from `--lta-cache` (env `LTA_API_CACHE`), then fetched when `LTA_ACCOUNT_KEY` is set, then from community mirrors. Terrain is read from `--terrain` or from `--base`; without it ground is flat at 4.0. Curated facts live in `curated/`.
