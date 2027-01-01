# Landmark streaming in game

## Prewarm and residency
- A newly built level goes through `ctx.streamer.prewarm()` while hidden. The old level stays up meanwhile. Settling and capture mode swap at once.
- Built levels stay resident and are reported to `streamBudget` as `landmarks` (`residency.ts`). Over budget, the least recently used hidden levels are freed, LOD1 and LOD2 included. A hidden level finer than the one shown is also freed once the camera is well outside its range, or after 20 s idle (60 s for landmarks built on the main thread). `?lmtrim=0` disables that. `?lmmem=<MB>` sets a fixed budget for testing and turns trimming off.
- Sign atlases pack their lettering tightly and give back GPU memory when no built level uses them.
- Faint plain glass and a checked list of extended glass draw in one pass (`glasspass.ts`). Set `material.userData.singlePass` to true or false to choose. `?lmglass1=0` disables it.

## Texture compression (`texpack/`)
At low and medium, large mipmapped RGBA textures in extension uniforms and in `map`/`emissiveMap` are replaced by BC1 or BC3 copies encoded in a worker. Live play starts encoding once boot is over and swaps them in when ready; capture mode waits. Textures without mipmaps, data textures and glb maps are untouched. Set `texture.userData.keepRaw = true` to opt out. `?lmpack=0|1` overrides.

While textures wait, the residency budget counts them at their expected compressed size, so loading doesn't cut detail that returns once they are done. A texture that fails counts in full. Three failures in a row, a dead worker or 20 s without progress withdraw the allowance, and it never exceeds 640 MB. `?lmcredit=0` disables it.

## Early loading (`boot.system.ts`)
When a race in the city begins loading in live play, the shared scans start loading and workers begin generating the levels expected from the spawn point. Results are held until the first frame asks for them. Bakes download while geometry builds. `?lmprefetch=0` disables this; `?lmahead=0` disables only the early worker builds.

## Worker builds (`offload/`)
In live play `def.build` runs in a worker and its typed arrays are transferred back. Signs are recorded there and painted on the main thread; other canvases use `OffscreenCanvas`.

A landmark builds on the main thread when it has `update`, `movers` or `worker: false`, loads a glb, or produces something that cannot cross threads: custom `onBeforeCompile`, render callbacks, or functions in `userData`. `extendUber` extensions and their uniforms carry over. To switch index ranges by distance, use `setRangeSwitch()` (`rangeswitch.ts`) in place of an `onBeforeRender` hook.

Keep `def.build` free of side effects that later main-thread code reads. `?lmworker=0` disables workers and `?lmworker=1` enables them in capture mode, where they are otherwise off. `services.get('landmarks').stats().worker` lists fallbacks and why.

## Water reflections (`mirror.ts`)
While the water's planar reflection renders, a landmark at LOD0 is drawn with its resident LOD1. Animated landmarks keep LOD0. `?lmmirror=0` disables this.

## CPU arrays (`cpurelease.ts`)
In live play, once a level's bakes have loaded, its shadow proxy exists and its buffers are on the GPU, the CPU copies of kit vertex arrays are freed. Bounds and counts remain; raycasts miss these meshes. LOD1 keeps positions and indices for later shadow proxies. Landmarks with `update` or `movers` keep everything, as does any mesh with `userData.keepCpu`. `?lmfree=0` disables this and `?lmfree=1` enables it in capture mode.
