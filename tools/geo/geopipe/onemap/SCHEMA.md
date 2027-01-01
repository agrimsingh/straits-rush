# OneMap layers (v1)

Follows the conventions of `tools/geo/SCHEMA.md`. Each output file adds a top-level `policy` `{verdict, ship, licence, file, attribution}` and every item has `source` (`onemap` or `onemap:theme:<query>`) and `licence` (`sg-odl-1.0`). Keep both fields on any value merged elsewhere.

## address-fill.json
One item per building that received something. Only gaps are filled; v0 values are never overwritten.
| field | meaning |
|---|---|
| `id` | v0 building id |
| `address` | complete v0-shaped address `{houseNumber, street, postcode, houseName, text}` when at least one of the first three was filled, else null. Existing v0 components are preserved. |
| `name` | filled building name, title-cased from OneMap, or null |
| `filled` | which fields came from OneMap: `address.houseNumber`, `address.street`, `address.postcode`, `name` |
| `match.distance` | metres from the OneMap point to the footprint (0 = inside) |
| `match.method` | `inside`, `inside-multi` (several address locations inside), `near` (≤12 m outside and in no other building), `address-key` (agrees with a known v0 component), `street+…` (agrees with a street-only v0 address) |
| `match.confidence` | 0–1 heuristic score. Geometric matches need 0.55 to be accepted; those on footprints under 300 m² are then reduced by 0.15 because shophouse matches are less reliable |
| `point` | the OneMap point used |
| `altPostcodes` | optional, other postcodes at the same location or in the same footprint |

`conflicts[]` lists clear OSM address errors: `{id (v0 building), kind: "mismatch", severity: "error", fields, osm: {name, address}, onemap: {name, address}, match, point, osmStreetDistance?, source, licence}`. An entry qualifies when no OneMap point on the building agrees with the v0 address and either the street is systematically misplaced (5+ buildings over 150 m from the OSM road of that name, given as `osmStreetDistance`; `match.method: "nearest-fallback"` means the street error is clear but the suggested address is only the nearest point), the v0 postcode is malformed, or a single unambiguous OneMap location well inside the footprint has a different street and no other v0 building claims it. `possibleConflicts[]` has the same shape with `severity` `warn` (mismatch with weaker evidence, including off-by-a-few house numbers on the same street) or `info` (`kind: "partial"`, some components agree).
`stats` holds coverage counts. `evaluation.address` is the agreement rate when known v0 addresses are hidden from the matcher; `streetRate` only requires the street to agree.

## geocoded.json
Forward lookups for address-only records teammates left unmatched: HDB Property Information rows without an HDB footprint, plus any request files. `items[]`: `{id, query, x, z, postcode, confidence, method, address, name, buildingId, refs: [{dataset, datasetId?, key, attrs?}]}`. `lookup` maps the normalized `query` to `{id, x, z, postcode, confidence}`. The key is the six-digit postcode when the input has one, otherwise `<BLOCK> <STREET>` in upper case with abbreviations expanded (`geopipe.onemap.addr.normalize`). `stats.unresolved` lists queries OneMap could not match exactly.

## themes.json
`{id, form: "point", theme, kind, name, description, x, z, upcoming, buildingId, address?, areaM2?}`. `kind`: `delivery-bay-bicycle`, `delivery-bay-motorcycle`, `public-space` (URA privately owned public spaces). Top-level `themes[]` gives owner and update date.

## policy.json
Verdict and allowed uses from `TERMS.md`.

## Usage
```
uv run python -m geopipe.onemap --area core --base DIR --out DIR --cache DIR [--raw RAW_DIR] [--max-calls 1500]
```
Credentials come from `ONEMAP_API_EMAIL` and `ONEMAP_API_PASSWORD`; without them the run exits 0 and writes nothing. Responses are cached in `CACHE/onemap-responses.jsonl.gz`. `--offline` rebuilds from the cache. Put extra lookups in `RAW/<topic>/geocode-requests.csv` or `.json` (`query`, optional `id`, `dataset`), or pass `--geocode FILE`.
By default, buildings that only lack a name get their own lookup from 150 m² (`--name-min-area`); smaller ones are filled when nearby lookups cover them.
