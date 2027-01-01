# Baked transit halls

Offline pipeline for halls lit by a Cycles bake. Bayfront's B2 platform hall with the void above it (`HALL=b2`) and its B3 platform hall (`HALL=b3`) are built this way. The concourse stays procedural.

```sh
HALL=b3 src/world/transit/tools/blender/build.sh [workDir] [outDir]
```

Needs Blender 4.2 or later (built with 5.3), Python 3 with numpy and Pillow, and `basisu`. Cycles runs on the CPU. `SIZE` and `SAMPLES` set the lightmap resolution and sample count. Output goes to `public/__cursor/assets/transit/bayfront/` and `bayfront-b3/`.

1. `export-layout.ts` runs the station builder and writes the layout of one hall, plus the procedural geometry around it.
2. A model module (`hall.py`, `hall_b3.py`) builds the hall with `banks.py`, `parts.py` and the kernel in `geom.py`.
3. `bake.py` builds the Blender scene and bakes direct and bounced diffuse light from the fittings into a lightmap, with broad upward fill standing in for interreflection and a short-range occlusion pass for contact shading. Small fittings take per-vertex light from a baked irradiance volume, darkened by local occlusion. `--preview` renders views listed in `<workDir>/views.json`.
4. `pack.py` scales the bake to the brightness of the procedural station and writes the glb, KTX2 textures and `hall.json`. Finishes in `parts.py` and the runtime settings can be retuned and repacked without rebaking.

## Adding a hall
1. In the station builder, create a `Marks` (`kit/baked/marks.ts`) with an id and a manifest path, wrap the geometry to replace in `mark()`, fill `layout` with the name of its `model` module and call `finishMarks(B)`. Several halls may share a chunk.
2. Write the model module. `hall_b3.py` is the shorter example. Its `runtime(L)` returns the probe sites, reflection volumes, foot traffic, trims and grading that go into the manifest (`kit/baked/manifest.ts`).
3. Teach `export-layout.ts` and `build.sh` about the station.

## Runtime
`kit/baked/` holds loading, probes and the material. `Station` attaches every marked hall by itself. `?bakedhall=0` shows the procedural station and `?bakedhall=-b3` leaves out one hall. Materials use the `BakedSurface` hook in `kit/material.ts` and are compiled before any procedural geometry is hidden. If the geometry a hall replaces changes or moves, its manifest no longer matches and the game falls back to the procedural hall until the assets are rebuilt. The memory of installed halls is counted in the transit streaming lease.
