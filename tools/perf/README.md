# Performance tools

```sh
node tools/perf/bench.mjs                     # full suite, medium tier, 1920x1080
node tools/perf/bench.mjs --quick             # shorter suite
node tools/perf/bench.mjs --routes bay-night,marina --query 'without=vegetation'
node tools/perf/bench.mjs --compare out/perf/old/result.json --out out/perf/new
node tools/perf/calibrate.mjs                 # raw GPU/CPU throughput of this machine
```

`bench.mjs` syncs assets, makes a production build into `out/perf/dist` with extra instrumentation (only in that build), drives scripted routes in headless Chrome and writes `result.json`, `report.md` and `chart.jpg` to `out/perf/latest`.

Routes: autoplay races on the discovered tracks (`marina-night` first) and free-roam camera paths along `bench/routes.json` at day, night, in rain and from the air. Each route samples `--segments` stretches of `--seconds` in total at a fixed 1/60 s step.

| Flag | Meaning |
| --- | --- |
| `--tier low\|medium\|high\|ultra\|cinematic` | Quality tier (default medium). Times are converted to that tier's device class |
| `--quick` | Fewer, shorter routes and no real-time pass |
| `--routes a,b` | Only routes whose id contains one of these |
| `--races n`, `--all` | Number of race routes (all); add extra roam routes |
| `--seconds s`, `--segments n` | Length per route |
| `--stretch`, `--views file.json` | Only the Fullerton Road stretch: a race through it, drives at night and by day, and any fixed views from the file (`{ "shots": [{ "id", "eye": [x,y,z], "at": [x,y,z], "hfov", "time" }] }`) |
| `--query 'k=v'` | Extra URL parameters |
| `--no-ablate`, `--no-query`, `--no-hooks` | Skip layer ablation, GPU timer queries, module hooks |
| `--no-sync`, `--no-build` | Reuse local assets or the previous build |
| `--gpu-factor x`, `--cpu-factor x` | Override conversion to the reference laptop |
| `--no-retry`, `--ref-ms x`, `--capture` | Don't repeat failed or noisy routes; expected quiet GPU reference time; keep capture-mode behaviour |
| `--no-recover` | Don't reopen pages that failed to start or fell back to sync timing |
| `--compare file`, `--ref name`, `--tz zone`, `--selftest`, `--allow-software` | Comparison (read at startup; an unreadable file only warns), labels, synthetic load |

## How it measures
- Frame cost: frames run in batches of four closed by a GPU sync, so short GPU-only spikes are averaged over the batch. GPU time uses timer queries when available. Laptop estimate = max(GPU × 2.0, CPU × 1.4), set in `src/perf/budgets.json`.
- While loading, and while settling before each stretch, the benchmark waits for the GPU after every few new lit programs, as capture mode does. It is switched off before every measurement, and `pacedInMeasure` in `result.json` should be 0. `?ramp=0` turns this off. Load time now includes that GPU work, which used to stay queued past the ready point.
- A page that fails to start, loses its WebGL context while loading or falls back to sync timing is reopened in a fresh browser, up to twice. This also applies with `--no-retry`. If queries still fail, the run continues with sync timing. `recovered` in `result.json` lists the reasons.
- After each teleport between race segments the benchmark settles again and draws extra warm-up frames with the race held, yielding to async loading, until streaming and compiling go quiet. Measured stretches start at the same positions.
- Before each stretch the benchmark finishes the one-off reflection probe captures of nearby hero buildings. Captures that start while driving stay in the measurement; `probeFaces` in `result.json` counts their faces.
- On Apple's paravirtual GPU a frame stalls once it draws more than **95 distinct pipeline states**, counted across all passes and even across alternate frames. A state is one shader program with one blend mode, colour mask, target format and vertex layout, so a program drawn with two blend modes counts twice. Shader size, textures and draw count don't matter, and draws that cover no pixels still count. The stall costs several ms of wall time per frame and timer queries miss most of it, so compare wall time when it may be involved, and hide small unrelated programs to stay under the limit while measuring. Hidden landmarks are culled there (`?occlusion=0` turns this off), and the order of opaque draws flips every frame to ease the stall (`?draworder=0` turns this off). Open `program-cliff.html` in a browser to test another GPU for the same stall.
- Layers: objects are attributed to the module whose callbacks created them. Tag content created later with `object.userData.perfLayer = '<subsystem id>'`.
- Layer GPU cost: difference between frames with and without the layer. Differences under ~0.3 ms are noise.
- GPU memory is counted from WebGL allocations. Per-layer memory is estimated from scene data.
- Load time uses a local server, so it excludes network latency. Download sizes are uncompressed.
- Budgets and the conversion live in `src/perf/budgets.json`. In game code use `subsystemBudget(id, tier)` from `src/perf/budgets.ts`.
