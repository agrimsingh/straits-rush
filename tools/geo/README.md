# tools/geo

Offline geospatial pipeline. Requires `uv` and `osmium-tool`. Cache and output go to `$GEO_WORK` or `.cache/geo`.

## Full pipeline
```
uv run geo all --area wide [--caches DIR] [--only transit,places] [--fresh]
```
`--area` is `slice`, `core`, `wide` or `minx,minz,maxx,maxz` in world metres (coverage adds a 200 m margin, snapped to 256 m tiles).
It fetches OpenStreetMap, builds the base layers, runs each stage, assembles a release and bakes runtime tiles
under `$GEO_WORK/v1/<area>/{release,baked}`. Finished stages are reused unless `--fresh` or `--only` is given.
`--caches` seeds `$GEO_WORK/caches/<topic>/` from previously collected downloads (`lta-api/` among them).

Curated landmark records cover the central area only. Landmark sites elsewhere need entries in `geopipe/landmarks/catalogue.json`.

## Pieces
```
uv run geo fetch --area core
uv run geo build --area core --out BASE
uv run python -m geopipe.<stage> --area core --base BASE --out OUT --cache CACHE
uv run python -m geopipe.assemble --base BASE --topics DIR --out RELEASE
uv run python -m geopipe.bake --base RELEASE --out BAKED
uv run geo render RELEASE map.jpg
```
Stages: `buildings_v1`, `streets`, `terrain`, `places`, `greenery`, `transit`, `landmarks`, `onemap`.

Optional credentials come from the environment: `LTA_ACCOUNT_KEY` (`python -m geopipe.lta_api`),
`ONEMAP_API_EMAIL` and `ONEMAP_API_PASSWORD` (`geopipe.onemap`). Without them the stages use cached or fallback data.

Output format: `SCHEMA.md` and each stage's `SCHEMA.md`; baked format in `geopipe/bake/SCHEMA.md`.
