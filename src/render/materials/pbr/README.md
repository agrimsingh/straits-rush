# Shared scanned PBR

## Setup
Assets live in `public/__cursor/assets/render/pbr/` and are rebuilt with `python3 src/render/materials/tools/pbr_pack.py --out public/__cursor/assets/render/pbr` (numpy, pillow, basisu; append new layers to `LATER` so existing indices stay put). The materials system loads the 512 px set at start and streams 1024 px albedo about 2 s into play. In capture mode everything is loaded when `__game.settle()` resolves. The scans apply across the whole city. Without assets every call is neutral, so Node tests keep working.

Import from `src/render/materials` (or `src/render/materials/pbr`), or use `ctx.services.get('pbr')`.

## 1. Inside your own uber shader
```ts
import { pbrGlsl, pbrUniforms, scanIndex } from '../render/materials';
// Add pbrGlsl to your fragment declarations and assign pbrUniforms to the shader uniforms.
// Landmark kit: extendUber({ id, pars: pbrGlsl, uniforms: pbrUniforms, code })
```
```glsl
vec2 dx = dFdx(vUv), dy = dFdy(vUv);              // take derivatives outside branches
PbrSample s = pbrSample(PBR_LIMESTONE, vUv, dx, dy); // vUv in metres
pbrApply(s, 1.0, 1.0, alb, rough, metal);          // strength, keep
alb *= pbrBroad(vUv, dx, dy);                      // optional far-range variation
normal = pbrPerturb(normal, dFdx(pos), dFdy(pos), dx, dy, s.normal);
```
- `keep = 1.0` preserves your mean colour, roughness and metalness. `keep = 0.0` uses the scan's calibrated values. To tint, set `alb` to the tint and use `keep = 1.0`.
- `PbrSample` fields: `albedo`, `rel` (albedo / mean), `normal` (xy tilt), `rough`, `dRough`, `metal`, `ao`, `height`.
- `pbrSampleCell(id, local01, cellMetres, cellId, dx, dy)` fills one cell of your own joint layout with the inside of a scanned unit.
- `pbrSampleLod(id, m, dx, dy, detail)` takes an explicit 0..1 detail. `pbrSample` fades out between 0.08 and 0.25 m per pixel.
- `pbrFrame(world, n, T, B)` gives metre coordinates for meshes without uvs. `pbrWear(m, dx, dy, metresAboveFoot)` returns 0..1 grime. `pbrMacro(uv, dx, dy)` returns four tileable masks.
- `pbrCalm(mean, lo, metresPerPixel, k, rough, tilt)` steadies dry ground after dark: it narrows roughness swings, enforces a floor and damps fine relief. Pass `srNight` as `k` and call it before wetness.
- `pbrCover(world)` is 1 wherever automatic application is on (the whole city by default) once the scans are loaded. Direct calls ignore the region.
- Continuous variants for geometry with modelled joints: `granite-grain`, `granite-honed`, `marble-grain`, `timber-grain`, `shanghai-plaster`, `cast-stone`. `granite`, `granite-polished`, `marble` and `timber` include joints.
- Pass `scanIndex(name)` through a vertex attribute or table for per-surface choice. It returns -1 for unknown names and accepts the aliases in `SCAN_ALIASES`. `LANDMARK_SCANS` maps the landmark kit's scan ids.
- Cost: 2 samplers; usually 2 taps, 4 on blend seams, 0 far away. Put `#define PBR_ONE_SAMPLER` before the chunk to bind only `pbrData`; detail is then grey, derived from relief, and decals are off.

## 2. On an existing material
```ts
attachPbr(material, { scan: 'granite', strength: 1, keep: true, scale: 1, wear: 0.3 });
// Per-surface choice in one draw:
attachPbr(material, { key: 'my-facade', uv: 'vMyUv', select: 'pbrId = int(vMyScan + 0.5);' });
```
All materials attached without `select`/`uv` share one program. In `select` you can also set `pbrK`, `pbrKeep`, `pbrWearK` and `pbrAbove`.

## 3. Decals
```ts
const b = createDecalBatch([{ kind: 'manhole', pos: [x, y, z] }, { kind: 'leak', pos, normal, size: [2, 2.5], opacity: 0.6 }]);
b.strip('base-grime', [a, c, d], { chance: 0.8 }); // along a wall foot
ctx.cityRoot.add(b.mesh);                          // one draw call per batch
```
Options: `up`, `angle`, `tint`, `flip`, and `heightAt` with `segments` for uneven ground. In a shader, use `pbrApplyDecal(pbrDecal(PBRD_MOSS, uv, dx, dy), 1.0, alb, rough)` and `pbrScatter(...)` to place them.

Kinds: `tyre-rubber`, `racing-line`, `oil`, `repair-patch`, `crack`, `stain`, `leak`, `leak-b`, `base-grime`, `moss`, `scuff`, `edge-wear`, `gutter-grime`, `manhole`, `drain-grate`, `spall`.

## 4. Existing ids
`getMaterial('granite')` and 29 other ids sample these scans and keep their previous mean colour.

## Opting out
The automatic decorators skip any shader that already includes `pbrGlsl` and any material with `userData.pbr = 'own'` set before it is extended. `?pbr=0` disables the automatic setup, `?pbr=stretch` confines it to Fullerton Road, and `?pbroff=roads,landmarks` disables single hosts (`trackside`, `roads`, `buildings`, `landmarks`, `library`, `decals`). `PBR_REGION` and `PBR_HOSTS` in `src/render/materials/pbr/config.ts` hold the defaults.

## Automatic coverage
`hosts.ts` patches these kits through `lookTuning.decorators`. Each patch checks its anchors and leaves an unfamiliar shader untouched.
- **Trackside** (`trackside:solid`, `trackside:surface`): concrete, metal, foam, paint, masonry and timber, plus paved, timber, grass and dirt track surfaces inside the kit's own layout. The standard barrier profile gets precast joints, lifting sockets, contact shading and scuffs.
- **Roads** (`roads-uber`, `roads-ground`): concrete, kerbs, paving, granite, grass, soil, gravel, painted and bare metal. Surfaces with the roads team's own hero look (`bool hero`) are left alone.
- **Buildings** (`buildings-uber`): wall, roof and paving detail on the kit's own joint layout. The kit's weathering and distant variant stay as they are. `hero-uber` is untouched.
- **Landmarks**: `landmark-opaque`, `landmark-double` and `landmark-fullerton-r2` map by pattern. Other opaque kit extensions get a light world-projected layer on matte surfaces after their own code.
- **Asphalt** keeps its albedo everywhere. Only its roughness and relief are steadied at night.
- Decals are placed procedurally in these shaders on footways, walls and barriers. None are hand-placed.

## Scans
GLSL names are `PBR_` plus the upper-case name, e.g. `PBR_CONCRETE_WHITE`. `listScans()` returns this table at runtime.

| Name | Metres per tile | Layout | Roughness | Metal |
|---|---|---|---|---|
| `asphalt-race` | 2.0 | continuous | 0.84 | 0 |
| `asphalt-city` | 2.5 | continuous | 0.86 | 0 |
| `asphalt-worn` | 2.0 | continuous | 0.88 | 0 |
| `concrete-barrier` | 2.4 | continuous, directional | 0.86 | 0 |
| `concrete-floor` | 2.4 | continuous | 0.84 | 0 |
| `concrete` | 2.7 | continuous, directional | 0.86 | 0 |
| `concrete-white` | 2.5 | continuous | 0.78 | 0 |
| `concrete-board` | 1.8 | 1.80 x 0.15 m units | 0.86 | 0 |
| `precast` | 4.8 | 2.40 x 2.40 m units | 0.85 | 0 |
| `grc-panel` | 4.8 | 1.20 x 2.40 m units | 0.71 | 0 |
| `kerb` | 1.6 | continuous | 0.78 | 0 |
| `granite-grain` | 1.0 | continuous | 0.62 | 0 |
| `granite` | 2.4 | 0.60 x 0.30 m units | 0.64 | 0 |
| `granite-polished` | 2.4 | 1.20 x 0.60 m units | 0.14 | 0 |
| `stone` | 2.4 | 0.80 x 0.40 m units | 0.81 | 0 |
| `limestone` | 2.4 | 1.20 x 0.60 m units | 0.69 | 0 |
| `marble` | 2.4 | 1.20 x 0.60 m units | 0.17 | 0 |
| `tile` | 1.2 | 0.10 x 0.20 m units | 0.27 | 0 |
| `paving` | 1.6 | 0.20 x 0.10 m units | 0.85 | 0 |
| `plaster` | 2.0 | continuous | 0.88 | 0 |
| `plaster-weathered` | 4.0 | continuous, directional | 0.90 | 0 |
| `painted-metal` | 1.5 | continuous, directional | 0.45 | 0 |
| `brushed-metal` | 1.0 | continuous, directional | 0.34 | 1 |
| `aluminium` | 1.5 | continuous | 0.40 | 1 |
| `grass` | 1.8 | continuous | 0.88 | 0 |
| `soil` | 2.0 | continuous | 0.93 | 0 |
| `brick` | 1.8 | 0.23 x 0.07 m units | 0.87 | 0 |
| `timber` | 1.6 | 1.60 x 0.13 m units | 0.72 | 0 |
| `terracotta` | 1.76 | 0.22 x 0.22 m units | 0.70 | 0 |
| `bark` | 1.0 | continuous, directional | 0.93 | 0 |
| `roof` | 4.0 | continuous, directional | 0.78 | 0 |
| `fabric` | 0.5 | continuous, directional | 0.95 | 0 |
| `louvre` | 1.2 | 1.20 x 0.10 m units | 0.50 | 0.5 |
| `perforated` | 0.6 | tiled | 0.55 | 0.5 |
| `steel-brushed` | 1.0 | continuous, directional | 0.34 | 1 |
| `steel-dark` | 1.0 | continuous, directional | 0.42 | 0.8 |
| `bronze` | 1.0 | continuous, directional | 0.36 | 1 |
| `paint` | 1.5 | continuous, directional | 0.50 | 0 |
| `foliage` | 3.0 | continuous | 0.78 | 0 |
| `spandrel` | 3.0 | continuous | 0.15 | 0.3 |
| `emissive` | 2.0 | continuous | 0.40 | 0 |
| `glass-clear` | 3.0 | continuous | 0.06 | 0 |
| `shanghai-plaster` | 1.2 | continuous | 0.80 | 0 |
| `clay-tile` | 2.5 | tiled | 0.72 | 0 |
| `timber-grain` | 1.5 | continuous, directional | 0.60 | 0 |
| `cast-stone` | 2.5 | continuous | 0.80 | 0 |
| `marble-grain` | 1.6 | continuous | 0.16 | 0 |
| `gravel` | 2.0 | continuous | 0.92 | 0 |
| `granite-honed` | 1.2 | continuous | 0.14 | 0 |
