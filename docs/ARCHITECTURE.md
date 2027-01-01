# Architecture

Vite + TypeScript + three.js 0.188 (WebGL2). The simulation (`src/sim`) is plain TypeScript at a fixed 120 Hz; presentation modules read it and never mutate it except through `ctx.game`.

```
npm install
npm run dev          # http://127.0.0.1:5173
npm run check        # typecheck + vitest
npm run build
npm run sim -- [track|all] [races] [seconds]   # headless races
npm run headless -- path/to/tool.ts [args]     # run TS in Node with import.meta.glob support
npm run smoke -- --query='autoplay=1' --out=out/a.jpg
npm run livecheck -- --runs=3                  # real-time race on a GPU; fails on context loss
```

Controls are listed in `docs/RUNNING.md` and defined in `src/input/bindings.ts` and `src/explore/controls.ts`.

## Contracts

| What | File |
| --- | --- |
| Coordinates, tiles, rings | `src/core/geo.ts` |
| InputFrame, KartState, SimEntity | `src/sim/types.ts` |
| Sim events | `src/sim/events.ts` |
| TrackDef, TrackRuntime | `src/sim/trackTypes.ts` |
| RaceSim, KartController, StepHooks | `src/sim/sim.ts` |
| `createRace()` | `src/sim/registry.ts` |
| WorldContext, GameSystem, layers, landmarks, views | `src/core/world-types.ts` |
| App event bus, quality, env, exclusions | `src/core/{events,quality,env,masks}.ts` |
| Pure city data for Node and browser | `src/sim/world.ts`, `src/core/assets-io.ts` |
| URL params / debug API | `src/core/params.ts`, `src/app/debugApi.ts` |
| Streaming, assets | `src/world/engine/` |
| Wiring | `src/app/app.ts` |

**Signs:** positive is **left** everywhere: `heading` (0 faces -Z), `steer`, drift `dir`, `yawRate`, `curvature` and `lateral`. Units: metres, seconds, radians.

Extend contracts from your own folder with declaration merging (`SimEventMap`, `AppEvents`, `ServiceMap`) and keep private state in `kart.ext.<team>`, `sim.data.<hook>`, `def.params`.

## Discovery

Every entry file below uses `export default`. There is no shared list to edit.

| Entry file | Exports |
| --- | --- |
| `src/sim/kart/controller.ts` | `(config) => KartController` |
| `src/sim/track/runtime.ts` | `(def, extraColliders) => TrackRuntime` |
| `src/sim/**/*.hook.ts`, `src/world/**/*.hook.ts`, `src/tracks/<id>/*.hook.ts` | `StepHooks` |
| `src/tracks/<id>/track.ts` | `TrackDef` (pure data) |
| `src/tracks/<id>/view.ts` | `TrackView` |
| `src/**/*.world.ts` | `WorldData` (pure city data, masks, colliders) |
| `src/**/*.system.ts` or `src/**/*.module.ts` | `GameSystem` or `() => GameSystem` |
| `src/**/*.layer.ts` | `WorldLayer` |
| `src/**/*.builder.ts` | `TileBuilder` (runs in a worker) |
| `src/world/landmarks/<id>/index.ts` (or `landmark.ts`) | `LandmarkModule`. Folders starting with `_` are skipped |
| `src/world/landmarks/<id>/meta.ts` | `LandmarkMeta` (pure data) |
| `src/**/*.entity.ts` | `EntityVisual` |
| `src/**/*.sandbox.ts` or `src/**/*.scene.ts` | `SandboxModule` |
| `src/**/*.standalone.ts` | `StandaloneModule`, a page takeover (`?standalone=<id>`) |

Suffix-based discovery works in any folder under `src/`, including new ones such as `src/world/interiors/`, `src/world/trackside/`, `src/input/` and `src/debug/`.

**Replacing a stub:** every placeholder also exists inside the engine, so folders without a stub file still work. Add a file with the right `slot` (no `stub` flag), or overwrite the stub file where one exists. One system can retire several placeholders with `replaces: ['sky', 'lighting', 'water', 'ground']`. A system slot runs exactly one system, so leave `slot` off extra systems. Hooks in the same slot all run. For sub-registries (items, racers, cups) use your own `import.meta.glob` inside your folder.

Files under `src/sim` and `track.ts` must not touch the DOM. three.js math classes are tolerated there, scenes are not.

## Simulation

Tick: `track.update` → reset `kart.mods` → `input` → `preStep` → `controller.step` → refresh `s`/`lateral` → `postStepAll` → `postStep` → expire effects → `lateStep`.

- **race** hook owns `sim.status` and `kart.progress`. Hold karts in countdown with `k.mods.canDrive = false`.
- **ai** hook drives every kart with `kind === 'ai'` (autoplay sets the player's kart to `'ai'` with `ext.autoplay`), and should drive finished players too.
- **items** hook changes handling through `k.mods`, `k.effects`, `sim.controller.applyBoost/applyHit`.
- Hooks are singletons shared across sims: keep state in `sim.data[id]` and cross-hook APIs in `sim.services`. Use `sim.rngFor(id)`.

```ts
// src/sim/items/items.hook.ts
import type { StepHooks } from '../sim';
declare module '../events' { interface SimEventMap { kopiSip: { kart: number } } }

const items: StepHooks = {
  id: 'items', slot: 'items', order: 20,
  enabled: (cfg) => cfg.items,
  init(sim) {
    sim.data.items = { used: 0 };
    for (const p of sim.track.def.pickups ?? []) sim.spawnEntity({ type: p.kind, pos: p.pos, radius: 2 });
  },
  preStep(sim) { for (const k of sim.karts) if (k.ext.items?.chilli) k.mods.topSpeed *= 1.1; },
  postStep(sim, dt) { /* pickups, use, projectiles */ },
};
export default items;
```

```ts
// src/sim/kart/controller.ts
import type { KartController, RaceConfig } from '../sim';
export default (config: RaceConfig): KartController => ({
  step(k, input, dt, sim) { const g = sim.track.groundAt(k.pos); /* ... */ },
  applyBoost(k, o, sim) {}, applyHit(k, o, sim) { return true; },
  respawn(k, sim) {}, teleport(k, pose, sim) {},
});
```

Headless test: `createRace({ track: 'greybox', config: { seed: 3, skipCountdown: true, recordEvents: true } })`. Pass `controller`, `hooks` or `track` (a `TrackRuntime`) to isolate your piece; the frozen placeholders in `src/sim/fallback/` are available for that. `createArena()` gives one kart on endless flat ground. `sim.forced.set(i, input)` overrides all hooks for kart `i`. `trackOutline(sim.track)` returns centreline and edges.

**Node:** `vite`-based runners (`vitest`, `npm run headless`) are required for `registry.ts` and `world.ts`. All other sim files are glob-free and `new RaceSim(track, controller, hooks, config)` works under tsx. Teams with their own race runtime should write one hook whose `postStep` (or controller `step`) mirrors state into `sim.karts`, `sim.entities`, `sim.status` and `sim.emit`.

Ids for racers, karts, items and classes are free strings. Defaults: `mode: 'race'`, `speedClass: 'standard'`.

## Tracks

```ts
// src/tracks/bay-loop/track.ts
import type { TrackDef } from '../../sim/trackTypes';
export default {
  id: 'bay-loop', name: 'Bay Loop', layout: 'circuit', laps: 3, inCity: true,
  env: { timeOfDay: 21, weather: 'clear' },
  main: { id: 'main', points: [{ x: 0, y: 4, z: 0, width: 16 }, /* ... */] },
  shortcuts: [{ id: 'arcade', sStart: 300, sEnd: 520, requires: 'boost', points: [/* ... */] }],
  boostPads: [{ id: 'p1', shape: { sStart: 100, sEnd: 108, lateralMin: -2, lateralMax: 2 } }],
  rails: [{ id: 'r1', points: [/* ... */] }],
  glideZones: [], wallRides: [], water: [], hazards: [], pickups: [],
} satisfies TrackDef;
```
```ts
// src/tracks/bay-loop/view.ts
import type { TrackView } from '../../core/world-types';
export default { drawsRoad: true, async build(race, ctx) { /* return Object3D or ModuleInstance */ } } satisfies TrackView;
```
`inCity: true` streams the city and includes world colliders. Free roam uses the first track with `layout: 'open'`. Large track data can be generated at import time from a few control points to keep the bundle small.

## Systems

```ts
// src/render/fx/fx.system.ts
import type { GameSystem } from '../../core/world-types';
export default (): GameSystem => ({
  id: 'fx', slot: 'fx',
  init(ctx) { ctx.services.provide('sparks', { burst() {} }); },
  onRaceStart(race, ctx) { race.onType('boost', (e) => { /* race.root.add(...) */ }); },
  update(f, ctx) { const r = ctx.race; if (r) { const pose = r.pose(r.focus); /* interpolated */ } },
  onRaceEnd(race) { /* race.root is disposed by the engine */ },
});
```
Order: materials, weather, sky, lighting, water, (generic 0), vehicles, entities, fx, camera, audio, post, ui. `lateUpdate` runs after the camera. A system that throws is logged and disabled.

Slot duties:
- `materials`: `ctx.services.provide('materials', service)` in init. Implement `extend()` for custom patched materials.
- Self-managed city layers: use a `GameSystem` and put content under `ctx.cityRoot`; `onCity(active)` reports visibility.
- Input: provide an `InputSource` as `'input'`.
- Animate from `f.time`, never wall-clock time, so captures are repeatable.
- `post`: provide a `RenderPipeline` as `'pipeline'`. It owns sizing and draws every entry of `views`. The engine leaves `renderer.toneMapping = ACESFilmicToneMapping`.
- `weather` drives `env.cloud/rain/wetness/fog/wind`; `sky` or `lighting` may refine `env.sunDir` and `env.night`.
- `camera` moves `ctx.camera` and may provide `'cameraRig'`. It is skipped while a debug camera or traversal is active.
- `ui` sets `ownsMenu: true` to control startup (call `ctx.game.start`) and `ownsPause: true` to handle pausing.
- Wrap background loading in `ctx.track(promise)` so captures wait for it.
- Other movement modes in free roam: `ctx.game.setTraversal({ id, focus, update, near })`. Changing `camera.near`/`far` inside a traversal is fine; the engine restores both on exit. Lower `near` only as far as needed, or keep AO/SSR in mind.
- Fully enclosed underground: `ctx.setSurfaceVisible(false)`. Content owners either tag surface groups `userData.surface = true` (direct children of `cityRoot`) or listen for `'surface:visibility'`.
- Open worlds: providers offering city-wide ground set `base: true`; the runtime then adds no floor. `groundAt` honours `maxStep` strictly.
- `CollisionProvider.exclusiveAt(pos)` lets stairs and underpasses override terrain.

## Tiled world layers

```ts
// src/world/buildings/kit.builder.ts   (worker: no DOM)
import type { TileBuilder } from '../../core/world-types';
import { isExcluded } from '../../core/exclusions';
export default {
  async init(assetBase) { /* fetch(assetBase + 'geo/buildings.bin') once */ },
  build({ tile, lod, level, exclusions, params }) {
    // Positions relative to (tile.bounds.minX, 0, tile.bounds.minZ). Fresh arrays per call: they are transferred.
    return { meshes: [{ material: 'concrete', positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) }], data: {} };
  },
} satisfies TileBuilder;
```
```ts
// src/world/buildings/buildings.layer.ts
import type { WorldLayer } from '../../core/world-types';
import { meshesFromData } from '../engine/meshData';
export default {
  id: 'buildings', slot: 'buildings', excludedBy: 'buildings', lodDistances: [250, 600, 1200],
  worker: { builder: 'world/buildings/kit.builder.ts', params: (ctx, tile, lod) => ({}) },
  // Optional. Without it the engine turns `meshes` into objects.
  build(ctx, tile, lod, out, signal) { return { object: meshesFromData(out!.meshes, ctx.materials), space: 'tile' }; },
} satisfies WorldLayer;
```
Add `far` content as another layer with `tileSize: 1024` and long distances. Use slot `ground` for terrain. Layers are created after systems and only run in the city.

### Streaming options

The streamer (`ctx.streamer`, also `ctx.services.get('streaming')`) picks tiles by distance, loads tiles ahead of the moving focus first, and keeps the old LOD shown until the new one is ready. Worker-only layers also prewarm shaders through the `perfPrewarm` service before the swap. Integration stays within `quality.streamBudgetMs`. The memory budget equals `quality.memoryBudgetMB` and covers streamed geometry only. `stream.keepCache` or `configure({ cache: true })` keeps retired tiles in an LRU cache sized by hit rate. If live tiles alone exceed the budget, finer LODs are pulled inward. `settle()` works without rAF or timers and ignores movement history.

```ts
// All fields are optional.
stream: {
  hysteresis: 0.1,              // fraction past a boundary before coarsening
  crossfade: 0.4,               // dithered LOD crossfade in seconds; off by default
  fadeEdges: true,              // also fade tiles entering or leaving range
  coarseFirst: true,            // show the coarsest LOD of a missing tile first
  merge: true,                  // merge same-material meshes in the worker
  releaseCpu: true,             // drop CPU vertex copies after upload
  prewarm: true,                // upload geometry in slices before the swap
  keepCache: true,              // reuse recently retired tiles
  cull: { minPixels: 1, maxDistance: 900, occlusion: false }, // optional shadowDistance in metres
},
```
- Layers with their own `build()` keep the original lifecycle: after `build()` resolves, the previous tile is disposed immediately and the new one attached, and retired tiles are never revived. A `build()` that has started is not cancelled by a LOD change. Opt in with `keepCache`, `softRefresh`, `prewarm` or `crossfade` only if the layer tolerates that.
- Per mesh: `MeshData.maxDistance`, or `mesh.userData.maxDistance` / `userData.noCull`. Culling runs per render pass and leaves shadow and reflection passes intact. Beyond three's frustum culling, culling applies only when you set `stream.cull` or tag a mesh. `shadowDistance` uses horizontal distance and reaches further for large casters.
- Occluders come from `TileBuildOutput.occluders` as solid prisms `[cx, cz, halfX, halfZ, minY, maxY, rotationY]`. Use a deep `minY` (e.g. -2000) for prisms standing on the ground.
- `TileHandle.setFade(amount, entering)` supplies your own crossfade. `material.userData.noFade = true` opts a material out.
- `ctx.streamer.refresh?.('layer')` rebuilds worker-only layers without holes (used on quality changes; `build()` layers are dropped as before); `invalidate()` drops immediately. `configure({ budgetMs, memoryMB, lookaheadSec })` overrides defaults; `lookaheadSec` (default 0) prefetches inner LODs along travel.
- Workers: long async builds can poll `input.cancelled?.()`.

**Self-managed content.** Nothing under `ctx.cityRoot` is changed unless you ask. Helpers live in `src/world/engine/stream/index.ts`.
```ts
await ctx.streamer.schedule?.(function* () { for (const part of parts) { attach(part); yield; } }()); // shared frame budget
await ctx.streamer.prewarm?.(group);   // compile shaders and upload before showing
const ff = ctx.services.get('farField')!;
const h = ff.attach(tower, { distance: 1500, fadeBand: 100, views: 8, rows: 2, resolution: 160 }); // or mode: 'mesh', ratio: 0.1
await h.ready; h.dispose();            // disposing restores the source
```
Impostors bake albedo, normals, roughness, metalness and emissive, then relight them through a `MeshStandardMaterial` so render hooks apply. Set `nightEmissive: true` to bake night lighting once and follow the day-night cycle, tune it with `h.proxy?.setEmissive?.(k)`, call `h.rebake()` after the source changes, and use `onSwitch` to keep control of the source. `shading: 'capture'` bakes the lit image instead. Landmarks can opt in with `farProxy: { distance: 1500 }`. A custom pipeline may set `prewarmTarget` on its `RenderPipeline`.

Debug params: `streamBudget=<ms>`, `streamMem=<MB>`, `streamFade=<s>`, `streamCull=0`, `streamOcclusion=1`, `streamPrewarm=0`. Load test: `node src/world/engine/stream/stress/bench.mjs --seconds=30` (or `?streamstress=1&mode=spectate`); `?scene=stream-impostor&show=proxy`.

## Landmarks

```ts
// src/world/landmarks/merlion/index.ts  (imported eagerly: keep heavy code in ./build)
import type { LandmarkModule } from '../../../core/world-types';
export default {
  id: 'merlion', name: 'Merlion', origin: { x: 170, y: 3, z: -420 }, heading: 0, radius: 10, height: 9,
  footprint: [[[160, -430], [180, -430], [180, -410], [160, -410]]], // world x,z; excludes buildings, vegetation, props by default
  views: { front: { pos: { x: 220, y: 6, z: -400 }, target: { x: 170, y: 7, z: -420 }, fov: 50 } },
  lodDistances: [200, 800],
  async build(ctx) { return (await import('./build')).build(ctx); },
} satisfies LandmarkModule;
```
A whole landmarks runtime can instead be one `GameSystem`. `ctx.exclusions.has(x, z, 'buildings')` and `.isReplaced(geoId)` answer queries. Mask targets are open strings.

### Pure city data
```ts
// src/world/roads/sim/roads.world.ts   (Node-safe)
import type { WorldData } from '../../../sim/world';
import { assetIO } from '../../../core/assets-io';
export default {
  id: 'roads', order: -10,
  async load(w) {                       // awaited before systems start
    // const bytes = await assetIO.read('roads/graph.bin');
    w.terrain = (x, z) => 4;
    w.services.set('laneGraph', {});
    w.colliders.add({ id: 'roads', groundAt: () => null });
    w.masks.addMask('roads', { corridor: { path: [[0, 0], [50, 0]], halfWidth: 4 }, appliesTo: ['vegetation'], maxY: 12 });
  },
} satisfies WorldData;
```
In Node call `await loadWorld()` from `src/sim/world.ts`. `worldClock()` is the shared clock for signals.

## Entities, sandboxes, assets

```ts
// src/render/fx/items.entity.ts
export default { types: ['kopi'], create: (e, ctx) => mesh, update: (o, e, f, ctx) => { o.visible = e.active; } } satisfies EntityVisual;

// src/vehicles/karts.sandbox.ts   -> ?sandbox=kart&racer=3
export default { id: 'kart', kind: 'vehicle', radius: 2, build: (ctx, args) => makeKart(args.get('racer')) } satisfies SandboxModule;
```
Assets in `public/__cursor/assets/<team>/x.glb` load with `ctx.assets.model('<team>/x.glb')` (meshopt and KTX2 supported), `.texture`, `.json`, `.binary`. Use `.tryLoad` for optional ones. Materials from `ctx.materials.get(name, opts)` are shared. City data: `ctx.city` (`src/generated/cityData.ts`) reads `geo/manifest.json`.

Use `disposeObject` from `src/core/materials.ts` for cleanup. The `postprocessing` npm package is not used; build on `three/examples/jsm`.

### Asset pipeline
The methods above pin what they load until `release(path)`. For streamed content use ref counting:
```ts
import { assetManager } from '../../engine/assets';   // full API: src/world/engine/assets/types.ts
import { Priority } from '../../engine/assets/queue';
const assets = assetManager(ctx.assets)!;
const ref = await assets.acquire('trees/rain.glb', { kind: 'model', priority: Priority.high, signal }); // also on ctx.assets.acquire
ref.release();                       // idle assets stay cached and are evicted LRU beyond the memory budget
const group = await assets.instanced('trees/rain.glb', [{ x, y, z, heading, scale, color }], { cellSize: 256 });
group.dispose();                     // mergeByMaterial, batchModels in src/world/engine/assets/instancing.ts
assets.prefetch(paths); assets.onProgress((p) => bar(p.ratio)); await assets.upload(myMesh); assets.stats();
```
Loads are queued (8 at once, higher `priority` first), retried on network and 5xx errors (until retries keep failing), and uploaded to the GPU in per-frame slices. glTF supports meshopt, Draco, KTX2 and WebP; textures support PNG, JPEG, WebP, AVIF, KTX2, HDR and EXR. Textures load untouched; opt in to downscaling with `{ maxSize: 1024 }`. KTX2 files keep their stored row order, so encode standalone ones with `--flip` to match PNG.

**Index.** `/__cursor/assets/asset-index.json` records file sizes, packs and total usage. The dev server generates it live and `npm run build` writes it into `dist/__cursor/assets/` (`scripts/assets/vite-plugin.mjs`). It is advisory: a path it omits is still requested. Load assets through `assetIO` or `ctx.assets`; for code built around `fetch` or `<img>`, use `fetchAssetUrl()` and `setImageSrc()` from `src/core/assets-io.ts`.

**Packs.** `npm run assets:pack -- create tiles/ public/__cursor/assets/team/t.pack.bin` bundles a folder, split into shards of about 16 MB (`.000.pack.bin`, …). Address an entry as `team/t.pack.bin/<file>` in `assetIO` or `ctx.assets`; this works in every runner without an index. Plain URLs and other loaders cannot read packed entries. Small packs load whole and large ones by range, falling back to one whole download when the host refuses Range. `assetIO` also has `has`, `list`, `readRange`, `tryRead`, `tryJson`, `pack`. Use `assets.objectUrl()` for `<img>` or audio from a pack.

**Tools.** `npm run assets:compress -- in.glb out.glb [--simplify=0.5] [--tex=webp|ktx2] [--lossless]`, `npm run assets:texture -- in.png out.ktx2 --max=1024` (Basis output needs `basisu` or `toktx`, otherwise BC1/BC3), `npm run assets:report` (warns at 35 MB of gzipped source), `npm run assets:verify`.

**City data.** `ctx.city` (or `await loadCityData()` in Node and `*.world.ts`) offers `layers()`, `layer(name)`, `tile(id, layer?)`, `query(layer, rect)` and `geo()` for the full `src/world/data` client. Other manifests with `layers`, `tiles` or `tilePattern` also work.

## URL parameters

| Param | Meaning |
| --- | --- |
| `track=<id>`, `mode=race\|gp\|timetrial\|freeroam\|versus\|battle\|knockout\|spectate` | What to start. `spectate` loads the city with no race. |
| `autoplay=1`, `karts=n`, `seed=x`, `class=standard`, `countdown=0` | Race setup |
| `time=18.5\|18:30\|dawn\|noon\|golden\|dusk\|night` | Hour |
| `weather=clear\|cloudy\|overcast\|haze\|rain\|storm` | Weather |
| `quality=low\|medium\|high\|ultra` | Default medium |
| `cam=x,y,z,tx,ty,tz[,fov]` | Fixed camera |
| `cam=geo:lat,lon,alt,bearing[,pitch]`, `cam=lat,lon,bearing[,alt[,pitch]]`, `lat=&lon=&alt=&bearing=&pitch=` | Geographic camera (alt is absolute y) |
| `cam=look:x,y,z,bearing[,pitch]`, `fov=` | |
| `view=<landmark>[:<viewName>]` | Landmark view (spectates unless `track` or `autoplay` given) |
| `sandbox=<id>` or `scene=<id>`, `&with=fx&lod=1&orbit=1&ground=0` | Isolated preview of a sandbox module or landmark |
| `only=a,b`, `without=a,b,landmarks` | Filter systems and layers by id or slot |
| `manual=1` (or `capture=1`), `hud=0`, `menu=0\|1`, `debug=stats,collision` | |

Any other parameter is available to modules on `ctx.params.raw`.

## window.__game

```js
await __game.ready;                 // systems up, nearby tiles and landmarks loaded
__game.getState();                  // JSON: camera, env, perf, errors, race { status, karts, entities }
await __game.setCamera([x, y, z, tx, ty, tz]); // or any cam string, {lat, lon, alt, bearingDeg, pitchDeg, fov}, null
await __game.setView('merlion');
__game.setManual(true); __game.step(1 / 60, { throttle: 1 }); // seconds; or stepTicks(120)
await __game.teleport({ s: 400 });  // or { x, y?, z, heading }
await __game.setEnv({ time: 21, weather: 'rain' });
// __game.setRawInput({ keys: ['KeyW'], interact: true }) for traversals
// also: clearCamera, outline, setInput, setQuality, start, follow, pause, setTimeScale, settle, render, screenshot, perf, setDebug, setHud, save, load, list, sim, ctx, app
```

World frame: metres, +X east, +Y up, -Z north. Use `src/core/geo.ts` only. `PLAY_AREA` is fixed; read `world.bounds` instead.

See `docs/engine/` for later additions.
