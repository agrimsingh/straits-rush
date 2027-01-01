# Baked geo tiles

Format version **1**. Consumed by `src/world/data/`.

```
cd tools/geo
uv run python -m geopipe.bake --base LAYERS --out OUT [--staging staging/approved] [--overlay DIR] [--report sizes.json]
uv run python -m geopipe.bake.verify --baked OUT --base LAYERS
uv run python -m geopipe.bake.render OUT map.jpg [--wire] [--overview] [--bounds=x0,z0,x1,z1]
uv run python -m geopipe.bake.fixture ../../src/world/data/fixture   # regenerate the test fixture
```
`--mode LAYER=clip|own|points|global` overrides placement. Overlays replace layers of the same name; `buildings_v1` replaces `buildings`, or patches it when its records have no geometry.

## Files
- `manifest.json`: version, coverage, `waterY`, `groundY`, `hasTerrain`, `layers`, `packs`, and `tiles: {id: [pack, chunk]}`.
- `terrain-<hash>.bin`: the whole height grid (1 cm), loaded when a client opens. `manifest.groundY` stays 4.
- `global-<hash>.bin`: one chunk per global layer (graphs, landmarks, water levels, terrain bed, transit, overview).
- `pack_<i>_<j>-<hash>.bin`: chunks for a square block of 256 m tiles.
- `global_<layer>-<hash>.bin`: optional global layers fetched on demand (transit, places directory, terrain bed, reference canopy bands).
Rebaking removes earlier packs from the output folder.

Pack (little endian): `"SRGB"`, u16 version, u16 0, u32 chunks, u32 0; per chunk u32 offset, u32 length, u32 raw length, u8 codec (0 raw, 1 gzip), 3 pad.
Chunk: u32 header length, JSON header, pad to 8, then arrays referenced as `[dtype, offset, count]`.

## Placement
- `clip`: land, water, green, ground, coast, rail. Cut on the integer grid so shared edges are identical.
- `own`: buildings, bridges, piers, street features and most others, stored whole with the source vertex order. Other touched tiles hold `refs`.
- `points`: trees and bulk point layers as typed columns.
- `grid`: terrain and its bed as single city-wide grids. `water-levels` also updates baked water `surfaceY`.
- `raster`: other rasters such as canopy, cut per tile.
- `global`: layers without geometry, landmarks and transit. `roads`/`walks` are graphs; `road-heights`/`road-extras` attach to edges.
Unknown layers follow their geometry. Encoding details: `codec.py` and `src/world/data/decode.ts`.

Coordinates use a 1 cm grid (0.5 m in the overview).

## v1 layer rules
- Buildings with `hidden: true` are moved out of tiles and the overview into the global `hidden-buildings` layer.
- `places` with a frontage (all storefronts) stay in the tile holding the frontage; the rest go to `places-directory`.
- `hotspots` and transit layers are global.
- Top-level extras of tiled layers become `<layer>.meta`.
- Canopy bands `height`, `cover`, `groundVeg` are cut per tile byte for byte; `ecosystem`, `ndvi`, `ethHeight` go to `canopy-reference`.
