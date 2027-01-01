# Hero materials and interiors

Offline tools that build the KTX2 arrays read by `../textures.ts`.

```sh
src/world/buildings/hero/mats/build.sh [outDir] [materials|rooms|all]
```

Needs `basisu`, Blender 4.2+ and Python 3 (`uv` optional). Downloads and renders are cached in `$HERO_MATS_CACHE` (default `/tmp/hero-mats-cache`). Delete `work/raw/<kind>_<n>.hdr` there to re-render a room. Cycles runs on the CPU unless `HERO_GPU=OPTIX` (or `CUDA`, `METAL`) is set.

| File | Role |
|---|---|
| `materials.py` | One recipe per `HERO_MATS` entry: source scan, size, colour, roughness, metalness |
| `shared.py`, `shared.json` | Layers reused from the shared scan library (`$HERO_SHARED_PBR`, default `public/__cursor/assets/render/pbr`) |
| `roomdefs.py` | Room sizes and which variants are photographed |
| `scenes.py`, `heritage.py`, `furniture.py`, `kit.py` | Blender layouts and modelling helpers |
| `compat.test.ts` | Checks that older libraries still load, using the stand-ins in `../textures.ts` |
| `rooms.py` | White balance, exposure and tone mapping |
| `encode.py` | KTX2 encoding and `mats.json` |
| `ATTRIBUTION.md`, `sources.json` | Licences |

To add a material, append its name to `HERO_MATS`, add a recipe to `MATS` and run `build.sh <out> materials`. If the shared library already has the surface, map it in `SHARED`, list it in `shared.json` and run `python3 shared.py src/render/materials/pbr/table.ts`.

## High-tier library

`HERO_MATS_TIER=high build.sh` builds `buildings/hero/mats-high/` in `$HERO_MATS_CACHE/work-high`. It has the same entries, order and mean colours as `mats/`, with 2048 px albedo and normals and 1024 px ORM and rooms. `libraryDirs` in `../textures.ts` selects it on `high` and `ultra` and falls back to `mats/`.

| File | Role |
|---|---|
| `high.py`, `reference.json` | Per-material recipes: roughness breakup, unit-to-unit variation and light wear, calibrated to the standard layers |
| `local.py`, `local2.py`, `local3.py` | All 48 interiors, each laid out after a photographed Singapore room |
| `pieces.py`, `dress.py` | Fittings, finer furniture, everyday clutter and lighting for those layouts |
| `finish.py` | Duller, broken-up reflectance and low scuffing on interior surfaces; polished floors stay smooth |
| `prints.py` | Menu boards from CC0 photographs, screens, packaging, carpets and floor patterns |
| `measure.py`, `photostats.json` | Contrast and colour measured on photographs of Singapore interiors; `rooms.py` grades each render toward them |
| `swatch.py` | Renders a layer on a curved panel for comparison with photographs |

`python3 high.py brick tile` rebuilds single layers. Some glossy layers are rougher than in `mats/`, and layers that repeat their pattern twice per tile have twice the `size`.

## Kit room library

`build-kitrooms.sh` builds `buildings/rooms/`, the 92 named interiors that the shared kits pin behind glazing (see `../../rooms/`). Run it after the high-tier rooms, whose renders become the first 48 layers. `rooms.ktx2` holds 376 px layers for `medium`, about the memory of the 48 layers at 512 px it replaces; `rooms-high.ktx2` holds 768 px layers.

| File | Role |
|---|---|
| `trades.py` | 44 trade interiors and hotel and condominium lobbies |
| `tradeprints.py` | Procedural packaging, covers, paintings and signboards for them |
| `kitrooms.py`, `tradestats.json` | Grading toward photographs of each trade, KTX2 encoding and `rooms.json` |
