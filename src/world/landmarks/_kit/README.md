# Landmark kit

Shared code for hero landmarks. Author in a local frame; the kit publishes to the engine (`LandmarkModule`, masks, collision). Type comments in each file are the reference.

## Files per landmark
```ts
// src/world/landmarks/my-tower/meta.ts  — pure data, no three.js
import { defineMeta, ringRect } from '../_kit/meta';
export default defineMeta({
  id: 'my-tower', name: 'My Tower', district: 'cbd', tier: 'standard',
  origin: [100, 4, -50],           // world; y = ground level (4 until terrain exists)
  rotationY: 0.4,                  // local frame rotation, CCW from above
  bounds: { center: [0, 60, 0], radius: 80 }, height: 120,
  replaces: ['w123456'],
  exclusion: [{ ring: ringRect(0, 0, 44, 44) }],
  colliders: [{ shape: 'box', x: 0, z: 0, w: 40, d: 40, y0: -2, y1: 120 }],
  surfaces: [{ id: 'roof', ring: ringRect(0, 0, 36, 36), y: 120, material: 'concrete' }],
  paths: [{ id: 'roof-run', kind: 'launch', points: [[0, 120, 15], [0, 120, -20]], width: 10, clearance: 8 }],
  anchors: [{ id: 'door', kind: 'entrance', pos: [0, 0, 20], heading: Math.PI }],
  views: { main: { pos: [-100, 40, 150], target: [100, 60, -50] } }, // WORLD coords
  sources: [{ title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL' }],
});

// index.ts
import { landmark } from '../_kit/register';
import meta from './meta';
export default landmark(meta);

// build.ts  — loaded lazily
import { defineBuild, surface, PRESETS } from '../_kit/kit';
const glass = surface({ color: 0x70889a, color2: 0x9aa0a6, pattern: 'curtain', cell: [1.5, 4], glow: { mode: 'windows', lit: 0.35 } });
export default defineBuild({
  build(b, lod) {
    b.shade({ ao: (_x, y) => Math.min(1, 0.55 + y / 30) }, () => b.block(glass, 0, -2, 0, 40, 118, 40, { rows: 4, top: false }));
    b.block(PRESETS.roofDeck, 0, 116, 0, 40, 4, 40, { bevel: 0.5 });
    if (lod === 0) for (let i = 0; i < 4; i++) b.block(PRESETS.darkMetal, i * 5 - 8, 120, 0, 3, 0.2, 6);
  },
});
```
`build` is called once per LOD, lazily. Keep it deterministic (`b.rand()`). Do not use discovery suffixes (`*.system.ts`, `*.world.ts`, `*.layer.ts`, `*.builder.ts`, `*.module.ts`, `*.scene.ts`) for helper files.

## Data (`pure.ts`)
- Frames: `toWorld`, `toLocal`, `toWorld2`, `toLocal2`, `ringToLocal(frame, worldRing)`.
- Rings: `ringRect`, `ringArea`, `ringCCW`, `ringCentroid`, `offsetRing`, `orientedBox`, `pointInRing`, `ribbonRing`, `pathDecks`.
- Colliders: `prism | box | cylinder`. Hollow interiors are several prisms or boxes. Tops act as ground unless `roof: false`.
- Anchor headings face outward/forward (0 = -Z).

## Geometry (`builder.ts`)
`MeshBuilder` merges everything that uses kit surfaces into one mesh.
| Call | Notes |
|---|---|
| `box(s, min, max)` / `block(s, x, y0, z, w, h, d, {rotY, bevel})` | bottom cap off by default |
| `extrude(s, ring, y0, y1, {holes, top, bottom, smooth, rows})`, `wall(s, pts, y0, y1)`, `cap(s, ring, y)` | `top` may be another surface |
| `loft(s, rings3d, {capStart, capEnd, smooth})` | equal vertex counts, bottom → top; `lift`, `resampleRing` |
| `grid(s, nu, nv, (u,v)=>[x,y,z], {closeU, flip, mask, flat})` | parametric skins |
| `lathe(s, profile[r,y], x, y, z, seg)`, `cylinder`, `ellipsoid` | |
| `tube(s, path, r | r(t))`, `sweep(s, path, profile)`, `beam`, `strut`, `spline` | |
| `quad`, `poly`, `geometry(s, BufferGeometry, matrix?)` | |
| `at(x,y,z,rotY,fn)`, `save/restore/translate/rotate*/scale/transform` | transform stack |
| `ringEdges(ring)` | `b.at(e.mid[0],0,e.mid[1],e.rotY,fn)`: x along the facade, +z outward |
| `shade({ao, glow, phase, tint}, fn)` | numbers or `(x,y,z)=>n`. Bake occlusion into `ao`. |
| `instances(matrices, fn)` | GPU instancing for heavy repetition |
| `group(name, pivot, fn)` | movable sub-object; animate in `update(root, lod, env)` as a pure function of `env.t` |
| `add(obj)` | custom Object3D |
| `b.pick(near, mid, far)`, `b.near`, `b.lod` | LOD selection |
UVs are metres. On walls u runs along the wall and v equals y in the current frame.

## Surfaces (`material.ts`)
`surface(spec)`; specs may also be passed inline. `PRESETS` has starting points.
Patterns: `plain concrete stone panels tiles windows curtain fins louvres foliage roof planks water trigrid brushed`.
- `windows`: `color` = wall, `color2` = glass. `curtain`, `trigrid`: `color` = glass, `color2` = frame. `fill` = glazed fraction, `reflect` 0..1.
- `fins`, `louvres`: `color` = fin, `color2` = gap, `fill[0]` = coverage.
- `glow`: `emit | windows | flood | show | chase`. Intensity ≈ 1 lit window, 2–4 LED, 0.3–0.8 flood. `day` keeps some glow in daylight (interiors).
- `opacity < 1` → shared transparent pass. `doubleSided` → shared double-sided pass. Each is one more draw call.
- `wet: 0` for sheltered surfaces.
- Custom GLSL inside the shared shader: `surface({ ...spec, uber: extendUber({ id, code, pars?, uniforms? }) })`.
- Uniforms filled by a loader (an atlas and its on switch): `export const load = hostLoad('unique-name', uniforms, fill)` at module scope, then `await load()` in `build()`. The loader runs on the main thread and worker builds share its uniforms.
- Wholly custom material: `{ material }`; prefer patched `MeshStandardMaterial` and keep `#include` tags.
- Local reflection probes (render, `high` and `ultra`): kit glass and polished surfaces reflect them automatically. In `extendUber`, fade invented reflections with `1.0 - lmProbe` (0..1; 0 without probes). Probes never alter authored roughness or pane variation. `probes: false` drops the small boost to clear-glass reflections.
- Exposure: `lmExposure(strength, ref)` returns `pow(ref / exposure, strength)`, clamped to 0.05–4. `lmDisplay()` scales display-referred light (1.25 / exposure). `extendUber({ exposure: 0.8, exposureRef: 4 })` applies it to emission; `BakeSpec.exposure` applies it to baked light, including `lmBakeLight`. Both default to off.
- Night emission and baked light are scaled by 0.75 and the brightest emission is eased, in game and in the preview. `--query lmcalm=0` disables this; `lmcalm=0.8,1.5` sets gain and soft limit.
- Light that bypasses `totalEmissiveRadiance` should take the same gain. In `extendUber` multiply night light written to `srLocalIrradiance` by `lmCalmGain()`. For a wholly custom material put `CALM_HELPER.glsl` in the fragment shader (`CALM_HELPER.declared` after an existing `uLmNight`), merge `CALM_HELPER.uniforms` and multiply by `lmCalmGain()`.
- `SignAtlas` for lettering and `waterFlowMaterial`, `canvasTexture` in `extras.ts`. Handle `null` when there is no DOM.

## Shared finish (`finish.ts`)
Every opaque kit material gets three shared touches. `--query lmreal=0` turns them off; `lmreal=1,1,0.5` sets wear, calibration and bounce, optionally followed by saturation and warmth.
- **Wear** (high and ultra only). Render's roughness breakup and wear layer (`src/render/materials/wear`). Grime gathers in occluded corners and at the foot of walls on the street datum (y = 4), and floors get light foot wear. The class follows `scan` and `pattern`; Foliage, water, lamps and the glass pass are skipped. `surface({ wearClass: 'stone', wearStrength: 0.6 })` overrides it and `wearClass: false` skips it. On `extendUber` materials the class follows the surface they produce; set `extendUber({ wear: 0.6 })` or `wear: false`. `?wear=0` and `?wearoff=landmarks` also apply. Place extra wear with `addWearZone`.
- **Colour calibration.** Strongly saturated albedo keeps 80% of its saturation and extreme albedo is eased. Muted colours, metals and white balance are unchanged.
- **Daylight bounce.** In game, a neutral fill lifts open surfaces below about 90 m by day. It arrives from a fixed angle beside the sun, so shaded faces keep their form, and eases off slightly on sunlit faces. It follows `lmAO`, `srAO` and `srSkyVis`: occluded recesses get none and their sky light deepens slightly. Interiors and authored local light are left alone.
- `surface({ realism: 0 })` scales wear and calibration per surface. `extendUber({ realism: false })` drops all three. `bounce: 0.3` on either scales only the bounce; lower it where a material adds its own fill.

## Assets
`async build(b, lod, ctx) { const g = await ctx.loadGlb('statue.glb'); if (g) ... }` loads `/__cursor/assets/landmarks/<id>/<file>` (meshopt supported). `g` is null in Node tests. Materials get wetness and night gating automatically. Geometries from meshopt files may be quantized; dequantize before merging with `b.geometry`.

## Budgets
See `BUDGETS` in `pure.ts`. LOD switch distances in `LOD_DISTANCES`, overridable per landmark.
In game (`budget.ts`) nearby landmarks share a LOD0 triangle allowance (400k on medium), with heroes favoured; the rest stay at LOD1. LOD0 above 30k static triangles casts distant-cascade shadows from its LOD1 geometry (`?lmproxy=0` disables this).

## Preview
```sh
K=src/world/landmarks/_kit/preview/shoot.mjs
node $K stats --id my-tower
node $K auto  --id my-tower --out out/my-tower --from 220      # from = compass dir of the camera
node $K views --id my-tower --views views.json --out out/r --stats
node $K video --id my-tower --file out/orbit.mp4 --tod night
node $K serve --id my-tower
```
Set `--geo <dir> --refs <dir>` or write `{"geo": "...", "refs": "..."}` to `.cache/lm-preview.json`. `--assets <dir>` overrides the glb folder.
`views.json`: `[{ "name": "quay", "refId": "..." }, { "name": "x", "tod": "night", "lod": 0, "mode": "ground|context|none|mask|debug", "sunAz": 200, "camera": { "position": [x,y,z], "bearingDeg": 90, "pitchDeg": 5, "fovDeg": 60, "width": 1600, "height": 1000 } }]`. fovDeg is horizontal. A `camera` given alongside `refId` overrides fields of the reference pose.
In the game: `?sandbox=my-tower&lod=0`, `?view=my-tower`.

## For other teams
`src/world/landmarks/_kit/api.ts` exports `landmarkIndex` (Node-safe, world coordinates): `list, get, near, paths(kind), anchors(kind), replaced, at, views`. Also `world.services.get('landmarks')`. Masks and free-roam colliders register automatically. At runtime `ctx.services.get('landmarks')` offers `mover(id, name, t, i)` and `stats()`.
- `interiors: [{ id, ring, floorY, topY, entrances }]` publishes volumes for explorable interiors; colliders with `gate: '<id>'` open via `setInteriorOpen`.
- `b.group('contents:<interior id>', ...)` geometry is hidden by the runtime when another team calls `setHidden(id, 'contents:<interior id>', true)`. `env.hidden` is passed to `update`.
- Light anchors, `shelters` and `show` fixtures are passed to the renderer.
- `stripDeck(id, points, width, material)` makes one curved sloped deck.
- Surface extras: `panes` (cells per lit room), `glow.floor`, `glow.wallsOnly`, `indoor` + `ambient` for interiors, `extendUber({ vertex })`. Signs accept `glowColor` and `edge`.
- Trees, palms and hedges on a site can be drawn by the vegetation system at no draw-call cost: add `<id>/planting.ts` exporting `{ frame: { origin, rotationY }, plants: [{ species: 'royal-palm', position: [x, y, z] }] }`.
- `coated: true` on curtain/windows surfaces gives calmer, more realistic glass.
- More for `extendUber`: `surface({ params: [...] })` passes up to eight free numbers as `lmU0`/`lmU1`; `lit` runs after lighting on `reflectedLight.*`; `vertexStatic: true` keeps the shadow proxy when `vertex` only writes varyings.
- Shared programs: in game, neighbouring extensions compile together in the fixed groups of `share/groups.json`. An extension edited since that file was generated compiles on its own. The same holds when the light the kit adds after the bay light was edited or a uniform array no longer has its declared length. Regenerate with `npm run headless -- src/world/landmarks/_kit/share/generate.ts`. Add `--refresh` to keep the existing groups and only place new or displaced extensions. Members may bring up to two `sampler2D` uniforms, and the bay light in `baybaked.ts` is chosen per member. `stats().staleShares` lists extensions that fell back. `?lmshare=0` turns sharing off. All glass shares one larger program, plain kit glass included, and `sides.ts` gives every side of it the same program; `?lmglass=0` turns both off. Prefer reusing an existing extension to adding one.

## Scanned surfaces and baked light (`bake/`)
```ts
const stone = surface({ color: 0xb3a693, roughness: 0.8, scan: 'shanghai-plaster' }); // scanScale, scanStrength, scanMacro
```
Scans: `shanghai-plaster`, `cast-stone`, `render`, `concrete`, `clay-tile`, `granite`, `paving`, `membrane`, `metal-brushed`, `metal-painted`, `timber`, `fabric`. The authored colour and roughness remain the mean; UVs must be in metres. `clay-tile` and `paving` include joints, so use them on plain surfaces. `scanSources([...])` gives attribution for `meta.sources`. In `extendUber` code call `lmScan(LM_SCAN_RENDER, vLmUv / 4.0, 1.0)` and read `lmBakeLight`, `lmBakeSky`, `lmBakeOn` or set `lmScanMask`. `lmS0`, `lmS1`, `uLmScanOn` and `uLmBakeK` are available too and compile with `lmbake=0`.

```ts
// <id>/<part>/bake.ts
export default defineBake({
  surfaces: surfaces(M, { wall: 'render', trim: { scan: 'cast-stone', bake: { keep: 0.2 } } }),
  lights: [
    { type: 'uplight', pos: [0, 8, 1], dir: [0, 1, -0.3], color: 0xffa040, intensity: 2, reach: 5, range: 16, cone: 35 },
    { type: 'strip', points: [[-5, 20, 1], [5, 20, 1]], dir: [0, 1, -1], intensity: 1.5, reach: 1.5 },
  ],
  size: [2048, 1024, 0],
});
// in the part's build
build: (b, lod, ctx) => b.bakePart('body', bake, () => body(b)),
```
`node src/world/landmarks/_kit/bake/tool/bake.mjs <id>/<part> --out <assets> [--lod 0 --draft --png dir]` writes `<assets>/<id>/<part>/bake-lod<N>.bin`. A whole landmark uses `defineBuild({ bake })` or `<id>/bake.ts` and `bake.mjs <id>`.

- Light types `point`, `spot`, `uplight`, `strip`, `area`. `intensity` is irradiance at `reach` metres. Also `soften`, `wrap`, `radius`, `feather`, `only`, and `share` to register the fixture with render as owner-baked. See `bake/spec.ts` for per-surface and global options.
- The bake stores fine self-occlusion (`srAO`) and the part's own night light (`srLocalIrradiance`, `srOwnFixtures`). Render supplies large-scale visibility and outside light.
- A changed part is detected by hash and renders unbaked. Instanced kit geometry receives scans but no lightmap.
- Small members can borrow light from the nearest baked surface within 8 m and take no atlas space: `bake: { inherit: true }` on a surface, `inheritUnbaked: true` on the spec for everything left unbaked, `inheritInstances: true` for instanced meshes (one sample each). Existing bakes work for surfaces that had `density: 0`.
- New bakes (format 2) fit their range below `maxLight` and store intensity apart from hue, so dim light no longer bands. Format 1 bakes still load, with steadier hue in dim areas. `low` and `medium` load `_scans/scans-512.ktx2`.
- Capture with `--assets <dir>`; `--query lmbake=0|ao|light|scan|noscan`, `lmgain=1.5`. `fullerton/proto` with `lmproto=1` is a demo bay.

## glb lighting
`ctx.loadGlb('body/a.glb', { lightmap: 'body/a-light.ktx2', lightGain: 4, aoStrength: 1, instance: true })` reads night irradiance from TEXCOORD_1. `lightmap` may be a record by material name; `fullLightmap` marks complete lighting; `castShadow: false` opts out. Mark moving instances with `b.instances(m, fn, name, { animated: true })` or `userData.lmAnimated` so they cast their own shadows. Material custom properties: `lm_light` (use the emissive map as irradiance with this gain), `lm_ao`, `lm_day`, `lm_always`, `lm_full`. `instanceGlb(g, matrices)` repeats a module. Baked and fidelity landmarks cast shadows from one capped proxy built from LOD1.

## Quality tiers
`b.tier` / `ctx.tier` is `low | medium | high | ultra`; `b.atLeast('high')` compares. `b.detail('high' | 'ultra', (d) => {...}, { light, shadow })` adds LOD0 geometry outside the bake fingerprint, lit from the nearest baked surface. `'medium'` is accepted too, and `b.overlay(tier, skins, lift, fn)` copies chosen surfaces drawn by `fn` into such a layer. `#if LM_TIER >= 2` gates `extendUber` code. `BakeSpec.tiers` with `tierSurfaces()` swaps surface settings. LOD0 budgets scale 1.5× and 2× (`budgetFor(meta, tier)`). `buildLod(def, lod, quality, tier)` defaults to `medium`. `--query lmtier=medium` overrides the tier in game. `tiers.high.size` with `bake.mjs <id> --tier high` adds a separate LOD0 bake, `bake-lod0-high.bin`.

## Shader check
`node src/world/landmarks/_kit/preview/shaders.mjs [--id a,b] [--quality medium]` compiles every landmark material at every LOD in the game, both grouped and alone, and exits 1 on a failure. Run it before landing shader changes.
