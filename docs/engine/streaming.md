# Streaming a city-sized world

How the engine scales to the expanded city (up to `MAX_AREA`, x ±6144, z -4096..5120) and how systems that manage their own content can share one budget.

## Shared budget for self-managed systems

`ctx.services.get('streamBudget')` is an advisory service for buildings, vegetation, landmarks and any other system that streams its own content. Nothing joins automatically, and the service never touches a system's objects. It tells participants how much memory and frame time they have.

```ts
// init
const lease = ctx.services.get('streamBudget')?.join('vegetation', {
  reclaim: (bytes) => { dropIdleChunks(bytes); lease?.report(usedBytes, texBytes); },
  onPressure: (level) => console.debug('vegetation pressure', level),
});

// update, every frame
const reach = baseReach * (lease?.detailScale ?? 1);
while (queue.length) {
  const job = queue[0];
  if (lease && (!lease.canLoad(job.bytes) || !lease.take(job.ms, job.bytes))) break;
  queue.shift();
  build(job);
  lease?.add(job.bytes, job.texBytes);
}

// dispose
lease?.leave();
```

Guard against a missing service as above, so sandboxes and tests without the engine keep working. Import the types from `src/world/engine/stream`.

### Memory

- The pool is the tier's `gpuMB` from `src/perf/budgets.json` minus the `render` row (1180 MB on medium).
- Each participant's `share` is its subsystem's `gpuMB`. Pass `subsystem` when the id differs, or `memoryMB` (a medium-tier figure, scaled for other tiers). Unknown ids get 40 MB. If shares add up to more than the pool, all are scaled down.
- `limit` adds borrowed memory, up to 1.5x the share, while other participants leave room.
- `report(bytes, textureBytes?)` sets usage and `add()` adjusts it. `objectBytes` and `objectTextureBytes` in `src/world/engine/meshData.ts` estimate sizes.
- `canLoad(bytes)` is always true inside the share. Beyond it, the load must fit the limit and the pool.
- `level` is `ok`, `tight` (80%), `high` (95%) or `critical` (110%), checked about four times a second with hysteresis. Texture usage counts toward the pool level. A participant inside its share sees at most `tight` from the pool.
- At `high` or above, `reclaim(bytes, level)` asks for memory back. Report the new usage from inside it.
- `detailScale` eases from 1 to 0.8 at `high` and 0.6 at `critical`. Multiply detail distances by it.

Always load content the player needs immediately, even when `canLoad` is false, and report it.

### Frame time

- The pool is the tier's `streamBudgetMs` (3 ms on medium) and 8 MB of uploads per frame.
- `take(ms, uploadBytes?)` claims time. `false` means try again next frame. `run(fn, estimateMs?)` does the same and charges the measured cost.
- Every participant gets its first claim of each frame, so a single oversized job still runs.
- Participants that were active recently each keep a reserved portion, scaled by `weight`. Unused time is open to all.
- Limits are lifted while the streamer settles.

### Engine participants (opt-in)

| Participant | How to join |
| --- | --- |
| Tile streamer | `ctx.streamer.configure({ shareBudget: true })` or `?poolShare=1` |
| Engine landmark manager | `app.landmarks.shareBudget()` |
| Asset cache | `assetManager(ctx.assets)?.shareBudget(pool)` |

### Debugging

`?poolMem=400&poolMs=1` shrinks the pool to provoke pressure. While anyone has joined, `__game.perf().stream.pool` shows usage per participant.

## Streaming area

Layers without their own `bounds` cover `ctx.world.bounds`, clamped to `MAX_AREA`. That starts at `PLAY_AREA` and grows when a world data provider declares `bounds` or calls `world.extendBounds(rect)`. `ctx.streamer.extendBounds(rect)` widens only the streamer. Layers that declare `bounds`, such as roads, are unaffected.

## Memory in tiled layers

- Set `memoryBytes` on a `TileHandle` when you know the size. Otherwise the streamer estimates geometry and the textures of materials the tile owns. A texture used by several tiles is charged to the first.
- Mark textures and materials reused across tiles with `userData.shared = true`.
- The default `disposeObject` frees geometry and materials only. Dispose textures the tile owns in your own `dispose()`.
- When live tiles exceed the budget, the streamer pulls finer LODs inward.
- `stream.prewarm` spreads geometry and texture uploads over frames. `stream.releaseCpu` drops CPU copies of worker-built geometry. `stream.coarseFirst` fills holes quickly.
- With more than 600 tracked tiles the streamer keeps up to 24 loads in flight, up from 8. The per-frame time budget still applies.
- The retired-tile cache holds at most 512 tiles, the remembered empty tiles at most 20000 per layer, and crossfade material variants at most 16 per material.

## Assets

`gltf()`, `texture()` and the other legacy loaders pin assets for the session. For content that comes and goes, use `acquire()` and release the reference, or group references:

```ts
const scope = assetManager(ctx.assets)!.scope();
const tree = await scope.acquire('trees/rain.glb', { kind: 'model' });
// later, when the district unloads
scope.dispose();
```

Idle assets are evicted least recently used first. The cache also evicts idle entries past 4096 and remembers at most 512 missing files.

## Landmarks

Outside `settle()`, at most four landmarks with a `loadDistance` build at once, nearest first. Landmarks without one load as before.

When a loaded landmark adds a new direct child and swaps to it, for example a finer LOD, the previous child stays visible for up to 1.5 s while the new child's shaders compile. `settle()` applies swaps at once and `?lmGate=0` turns this off. Other systems can use the same `SwapGate` from `src/world/engine/stream`, or `await ctx.streamer.prewarm(root)` before showing new content, which compiles shaders and uploads geometry and textures in slices.

In live play, `CompileBatch` (`src/world/engine/stream/compileBatch.ts`) starts every new program of a render pass together before that pass draws, so the driver compiles them in parallel. It needs `KHR_parallel_shader_compile`. `?compileBatch=0` turns it off, and `ctx.services.get('compileBatch')` reports how many programs it started.

At the end of loading in live play, `FirstDraws` (`src/world/engine/stream/firstDraws.ts`) draws a few preliminary frames that each admit a limited number of new programs in the main view and the water reflection (four at first, then 2–16 depending on cost) and waits on a GPU fence between them. The driver builds a pipeline on each program's first draw, and about twenty of those in one pass had kept the GPU busy for 3–6 s, sometimes long enough to lose the WebGL context. These frames draw only the scene pass, so exposure and temporal history are unaffected. Probe captures wait until it is done. The wait is capped at 8 s, or twice that while many draws are still waiting. A race started from the menu also draws paced frames while it loads and gets 6 s (at most 12 s) more for the final ones. When an opening camera sweep is due, the chase view and one view partway along the sweep are paced first through `CameraRig.lookAhead`, with their own 8 s budget on top. Frames drawn while booting or during an overlong race start are paced the same way, as is the first frame of a race start that will settle. The precompiler's warm draws then go out four at a time behind one shared fence. `?ramp=0` turns it off.

Manual and capture mode keep every draw and frame as they are. There `ManualPace` (`src/world/engine/stream/manualPace.ts`) blocks after every few new lit programs (four at first, then 2–8 depending on cost) until the GPU has caught up, by reading one pixel back from a private framebuffer. A known program drawn for the first time into a target with another sample count counts as new, because the driver builds a separate pipeline for it; the multisampled water reflection of the ultra tier otherwise queued about 10 s of such work at once. It restores the GL state it touches and adds no frames, so captured images stay the same. `?ramp=0` turns it off, and `ctx.services.get('manualPace').stats` reports the waits.

When the game boots into the menu, the shared precompiler still links shaders but holds its warm draws until a race starts loading. Each of those draws can keep the GPU process busy for hundreds of milliseconds, which stalled menu frames.

While the front end's opaque backdrop covers the canvas, `MenuWarm` (`src/world/engine/stream/menuWarm.ts`) prepares the race the menu would launch. It stops drawing the hidden view and links shaders for that race. Buildings and transit supply sample meshes through `registerMenuSample` (`menuSamples.ts`) and stay unloaded. The rest is built one step at a time: a few vehicles on low-detail kart geometry, traffic, a handful of road tiles, the skyline, and the nearest landmarks. Landmark scans and bakes wait for the loading screen, and a few landmarks that are costly to prepare are skipped. A short CPU probe turns it off on slow machines. Compiling pauses while vegetation reads back its impostors. It follows changes to the selection, waits after input, backs off after a slow frame, slows down with each hitch and stops building after several. The live time of day stays as it is, because menu previews read it; only the buildings' day or night shader is chosen for the race. Starting a race takes over the streamed content. It needs `KHR_parallel_shader_compile`, stays off in capture mode and on weak devices (low tier, under 4 cores or 4 GB), and is off by default; `?menuWarm=1` turns it on. `ctx.services.get('menuWarm').stats()` reports progress.

## Exclusions

`Exclusions` and `isExcluded` in `src/core/masks.ts` keep the same API and results, including result order. They use a 128 m grid once there are more than a few masks, and corridors longer than 24 points get a per-segment index. Treat masks as immutable after adding them; call `removeOwner` and add again to change one.

## Measuring

```sh
npm run build
node src/world/engine/bench/flight.mjs --dist=dist --out=out/flight.json
npm run headless -- src/world/engine/bench/synthetic.ts out/synthetic.json
```

The first flies a loop over the city on medium and records frame times, hitches, memory and missing near tiles. The second runs a synthetic load over the full expanded area in Node.

To attribute hitches and memory growth to systems, build unminified and run the profiler. `--laps=2` shows whether growth is a cache or a leak.

```sh
npx vite build --outDir out/prof --minify false
node src/world/engine/bench/profile.mjs --dist=out/prof --out=out/prof.json --laps=2 --cpu --heap
node src/world/engine/bench/profile.mjs --dist=out/prof --out=out/wo.json --light --query=without=landmarks
```

## Boot

`node src/world/engine/bench/boot.mjs [--runs=3] [--cpu] [--extra=manual=1] [--compare=old.json]` breaks down a cold boot into a race by phase and system. The raw timeline is `__game.app.bootTrace`.

- Live frames are held while a race starts, so `onRaceStart` and track view builds must not wait for `update`. After 20 s frames resume as a fallback.
- Outside capture mode, as soon as the systems named after a tile layer have run `onRaceStart`, workers begin building tiles. Results are integrated after all systems have started, and rebuilt if the layer's worker params changed. `?bootPrefetch=0` turns this off.
- In live play each awaited start step gets 30 s (45 s lost in total, `?startLimit=<seconds>` overrides). The race then starts and the step finishes in the background; stand-in karts cover late vehicles. `ctx.game.startProgress` drives the loading bar. Asset downloads that receive nothing for 20 s are retried.
- With `?playSettle=1`, races launched from the menu wait only for the scene near the player (`settle(ms, true)`, `src/world/engine/stream/playSettle.ts`). Distant landmarks stream in afterwards.
- During the first settle, live frames run at a reduced rate.

## Lost graphics context

In live play, losing the WebGL context of the main canvas stops the game and shows the reload screen (`src/app/contextLoss.ts`). It stays up after the browser restores the context, because content whose CPU copies were freed comes back broken. The handler follows the `loadGuard` rules below and is also off in automated browsers unless `?loadGuard=1` is set.

Other systems can read `contextLoss` from `src/core/contextLoss.ts`. `canRelease` says whether dropping the only CPU copy of GPU data is allowed. It is true in all live play, including automated runs and `perf=bench`, and false in manual mode, captures, fixed cameras and sandboxes; `?release=0|1` overrides it. `guarded` is true when the reload screen is active. `lost` turns true at the first loss, when `ctx.events` also emits `gl:lost`.

## Failed loads

In live play, `src/core/loadGuard.ts` retries the loads a player needs and, for roads, then shows an error with a Reload button (`src/app/loadError.ts`).

- When tile workers cannot start or load their builder, for example because a tab from an older build asks for a chunk the server no longer has, the pool holds its jobs and retries for about 13 s. Crashes of running workers are also spaced out, and a pool that gave up tries again after 10 s. A single failed tile is retried three times, and a failed road data read is not cached.
- A road tile lost within 150 m of the player during play shows the error. Lost tiles keep being retried, and the error closes by itself once the nearby ones load.
- Road data and the roads layer module are retried and then show the error. A web page served in place of a file counts as missing.
- Kart and driver models are retried briefly. One that still fails, including a driver's fallback code, is replaced by a stand-in so every kart stays visible.
- Captures, fixed cameras, sandboxes, `perf`, `hud=0`, `only`/`without` and checkouts without baked assets keep the old fallbacks. `?loadGuard=0` turns this off and `?loadGuard=1` forces it on.
