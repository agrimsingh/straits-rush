# Evaluation tools

```sh
npm install
node tools/eval/cli.mjs                  # list commands
node tools/eval/cli.mjs capture --help
```

Output goes to `out/eval/<command>/` unless you pass `--out`. Paths are relative to the repo root.

Browser commands (`capture`, `match`, `replay`, `visual`) start their own Vite server and a headless Chrome, and need nothing else running. They accept `--query 'a=1&b=2'`, direct flags for common game params (`--track --mode --time --weather --quality --seed --cam --view`), `--size WxH`, `--url http://127.0.0.1:5173` to reuse a server, `--root DIR` to render another checkout (install its dependencies first), and `--prod` for a production build. Video encoding uses ffmpeg; when it is missing a static build is fetched into `.cache/ffmpeg`. `CHROME_PATH` and `FFMPEG_PATH` override the binaries and `EVAL_DEBUG=1` prints stack traces.

## Commands

| Command | Purpose |
| --- | --- |
| [`capture`](./capture/README.md) | Stills, deterministic video, contact sheets, side-by-side comparisons |
| [`match`](./match/README.md) | Render from a reference photo's camera and compose comparison sheets |
| [`ab`](./ab/README.md) | Blind A/B review packages with a separate key |
| [`batch`](./batch/README.md) | Hundreds of parallel headless AI races: metrics, heatmaps, regression gates |
| [`handling`](./handling/README.md) | Handling measurements and plots against targets |
| [`replay`](./replay/README.md) | Record, verify and film replays and ghosts |
| [`visual`](./visual/README.md) | Visual flythrough scan and image regression |

### capture

```sh
node tools/eval/cli.mjs capture still --at 8 --out out/a.jpg
node tools/eval/cli.mjs capture video --seconds 8 --fps 60 --max-mb 9 --out out/a.mp4
node tools/eval/cli.mjs capture video --path track:12 --seconds 10 --out out/fly.mp4
node tools/eval/cli.mjs capture video --karts 1 --countdown 0 --input '[{"hold":2,"throttle":1},{"hold":1.5,"throttle":1,"steer":0.8,"drift":true}]' --out out/drift.mp4
node tools/eval/cli.mjs capture sheet --path track --samples 12 --out out/sheet.jpg
node tools/eval/cli.mjs capture compare out/a.mp4 out/fly.mp4 --labels chase,flyover --out out/cmp.mp4
```

### match

```sh
node tools/eval/cli.mjs match list --subject marina-bay-sands --posed
node tools/eval/cli.mjs match render --subject marina-bay-sands --limit 6
node tools/eval/cli.mjs match compose --ref photo.jpg --render mine.jpg --credit "Author, CC BY 4.0"
```

### ab

```sh
node tools/eval/cli.mjs ab pack --one out/old --two out/new --out out/review --key out/keys/k1.json --names main,wip --sheet
node tools/eval/cli.mjs ab reveal --key out/keys/k1.json --verdict verdict.md
```

### batch

```sh
node tools/eval/cli.mjs batch --track all --races 200
node tools/eval/cli.mjs batch --races 50 --min-finish-rate 0.98 --max-stuck 0.5 --no-images --out out/eval/before
node tools/eval/cli.mjs batch compare out/eval/before out/eval/after --strict
```

### handling

```sh
node tools/eval/cli.mjs handling --out out/eval/handling-before --label before
node tools/eval/cli.mjs handling --compare out/eval/handling-before --label after
node tools/eval/cli.mjs handling --only drift,charge --class expert
```

### replay

```sh
node tools/eval/cli.mjs replay record --seed 7 --seconds 60 --out out/race.replay
node tools/eval/cli.mjs replay verify out/race.replay
node tools/eval/cli.mjs replay film out/race.replay --from 20 --to 30 --kart 3 --camera orbit --out out/clip.mp4
```

### visual

```sh
node tools/eval/cli.mjs visual --samples 16 --out out/eval/visual-base
node tools/eval/cli.mjs visual --baseline out/eval/visual-base --out out/eval/visual-new
node tools/eval/cli.mjs visual --views landmarks --time golden
node tools/eval/cli.mjs visual selftest
```

## Camera paths

`--path` accepts `track[:height[:from[:to]]]`, `orbit:x,y,z,radius,height[,turns]` or a JSON file:

```json
{ "duration": 8, "fov": 55, "ease": "in-out",
  "keys": [ { "t": 0, "pos": [600, 80, -700], "target": [760, 60, -100] },
            { "t": 8, "pos": [300, 120, -400], "target": [760, 60, -100] } ] }
```
`fov` is vertical degrees. Optional: `"interp": "linear"` (default Catmull-Rom) and a `fov` per key.

Performance measurement is covered by the benchmark in `tools/perf/`.

## Extending

Add `tools/eval/<name>/command.ts` with a default export of type `EvalCommand` (`lib/args.ts`); `cli.mjs` discovers it. Commands run in Node through Vite's loader, so they can import game code directly.

- `lib/browser.ts`: `withHarness`, `harness.open({ query })`, `session.eval / shot / save / image`
- `lib/context.ts`: a lost WebGL context on the game canvas, even a restored one, fails later captures of that page with `WebGL context lost`. `match render`, `capture` batches, `visual` and `tools/lookdev/run.ts` reload the page and retry the shot once. In your own series, open with `openRecovering(h, { query })` so `captureStill` does the same, or wrap a step in `session.recover(fn)`. `EVAL_FORCE_CONTEXT_LOSS=N` forces a loss before the Nth capture to test this.
- `lib/campath.ts`: camera path sampling
- `lib/png.ts`, `lib/ffmpeg.ts`: image and video helpers
- `capture/record.ts`: programmatic stills, video and sheets
- `node tools/eval/lib/node.mjs file.ts args`: run a module's default export in a child process

Tests for these tools live in `*.evaltest.ts` files and run with `node tools/eval/cli.mjs selftest`. They are kept out of `npm run check` so that differences in ffmpeg, fonts, cores or load never block other work.
