# LTA DataMall API cache

Raw downloads from the LTA DataMall API ([user guide v6.11](https://datamall.lta.gov.sg/content/dam/datamall/datasets/LTA_DataMall_API_User_Guide.pdf)). Cache schema version **1** (`geo.lta-api-cache`). This is raw input, so coordinates stay WGS84 latitude/longitude and field names stay as LTA publishes them. Convert with `geopipe.frame`.

## Layout
- `index.json` lists every dataset under `entries`. An entry is written only after its file is complete.
- Markers appear when a stage finishes: `TRANSIT_READY`, `BULK_READY`, `DONE`. Each is JSON with `readyAt`, `entries` and `missing` (ids that were skipped).
- Static datasets sit in the cache root; live samples sit in `samples/<dataset>-<YYYYMMDDTHHMMSS>.json.gz`.

## Index entries
| field | meaning |
|---|---|
| `id`, `dataset`, `title`, `stage` | `stage` is `transit`, `bulk` or `samples`. Sample rounds have ids `<dataset>-<n>` and a `round` number. |
| `status` | `ok`, or `skipped` with `reason` and `attemptedAt` |
| `endpoint`, `params` | the API URL and query. `{}` means defaults. Bundles list `params.queries`. |
| `file`, `format` | path relative to the cache root; format below |
| `capturedAt`, `finishedAt`, `weekday` | start and end of the fetch, ISO 8601 in Singapore time (+08:00) |
| `bytes`, `rawBytes`, `sha256` | stored size, uncompressed size, checksum of the stored file |
| `records` | CSV data rows, API records, bus services in arrivals, or station-intervals in `pcd-forecast` |
| `month`, `triedMonths` | passenger-volume month (YYYYMM) and any newer choices that were unavailable |
| `members` | per-file size and row count inside a zip |
| `sourceName`, `sourceMeta` | original file name and metadata from LTA (never the download link) |
| `pages`, `stalePages` | number of 500-record pages; count of pages taken from another version (offsets in the file's `_stalePages`) |
| `redacted`, `note` | `road-works` and `road-openings` have contact phone numbers replaced; other caveats |
| `area`, `stops`, `coverage` | the world-xz box a query covered, and the sampled bus stops |

## Formats
- `zip`: the archive exactly as downloaded, holding CSV text.
- `json.gz`: LTA's own response envelope, `{"odata.metadata": ..., "value": [...]}`, with all pages concatenated in order. `traffic-flow` keeps LTA's original bytes and spells the list `Value`.
- `bundle.json.gz`: `{"responses": [{"params", "capturedAt", "body"}]}`, one element per query, each `body` unmodified.

Most datasets cover all of Singapore. `bicycle-parking` covers the requested area plus margin, and `bus-arrival` covers a spread of busy stops inside it.

## Reading
```python
from geopipe.lta_api import Cache   # tools/geo/geopipe/lta_api
c = Cache(cache_dir)
stops = c.records("bus-stops")                 # list of dicts
for row in c.rows("gtfs-train", "stops.txt"):  # CSV dicts
    ...
for e in c.ok("traffic-speed-bands"):          # every round
    links = c.records(e["id"])
```
Without that module, the same files open with plain `gzip`/`zipfile` and `json`/`csv`.

## Caveats
Seen in the December 2026 capture; the [guide](https://datamall.lta.gov.sg/content/dam/datamall/datasets/LTA_DataMall_API_User_Guide.pdf) differs in places.
- Passenger volumes (`pv-*`) are totals for the whole month per day type and hour. Divide by the month's weekday or weekend/holiday count. Interchanges are joined with `/` (`EW14/NS26`). Keep bus stop codes as 5-character strings.
- `gtfs-train` has one route per stopping pattern and per-line service calendars with validity dates, so pick one concrete date. Stop times can pass `24:00:00`. Entrances are `location_type` 2. There are no shapes.
- `traffic-flow` holds one row per link, day and hour (07 and 08 only) for a month. Dates are `d/m/yyyy`, every value is a string, missing geometry is `#N/A`, and `RoadCat` uses letters `CATA`–`CATE`. Coverage is sparse in the centre.
- `traffic-speed-bands` coordinates are strings. `LinkID` mostly matches `traffic-flow`. Band 0 means no reading. `lastUpdatedTime` is SGT without an offset.
- `road-works` and `road-openings` give road names only, and one `EventID` can span several rows.
- `planned-bus-routes` records must not be released before their `EffectiveDate`.
- `bus-arrival` leaves out services that are not running. Blank `EstimatedArrival` means no further bus; position `0.0` means unknown.
- Crowd data (`CrowdLevel` `l`/`m`/`h`): the `CEL` feed stopped in July 2026 when Bayfront and Marina Bay became CC34 and CC33 under `CCL`. Ignore TE10, TE21 and TE22A: these stations were not open and read `h` all day.
- Samples reflect only the time they were taken.

## Running the downloader
```
cd tools/geo
LTA_ACCOUNT_KEY=... uv run python -m geopipe.lta_api --area core --cache DIR
uv run python -m geopipe.lta_api --cache DIR --refresh --stages samples   # resample
uv run python -m geopipe.lta_api --cache DIR --check                      # scan for leaked secrets
uv run python -m unittest geopipe.lta_api.test_lta_api
```
A rerun keeps good entries and retries skipped ones. `--refresh` downloads again and replaces them. Options: `--rounds`, `--span` (seconds between first and last round), `--stops`, `--month YYYYMM`, `--interval`, `--no-align` (start at once instead of waiting for LTA's servers to agree on a speed-band version). Without the key it fetches nothing and leaves an existing cache usable.
