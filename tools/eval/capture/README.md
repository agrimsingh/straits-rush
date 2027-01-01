# capture

Records the game in a GPU browser on a fixed clock (`manual=1`): stills, batches and sweeps, H.264 video, contact sheets and labelled side-by-side comparisons. The same seed and settings give the same frames. Output paths go to stdout and progress to stderr. The default output folder is `out/eval/capture/`.

```sh
cap() { node tools/eval/cli.mjs capture "$@"; }
cap still --at 8 --follow 2 --time golden --meta --out out/chase.jpg
cap still --matrix 'time=dawn,noon,dusk,night;weather=clear,rain' --teleport 200 --outdir out/sweep
cap video --start 5 --seconds 6 --fps 60 --max-mb 9 --out out/chase.mp4
cap video --path track:12 --seconds 10 --out out/fly.mp4
cap video --countdown 0 --karts 1 --seconds 3 --out out/drift.mp4 \
  --input '[{"hold":1.5,"throttle":1},{"hold":1,"throttle":1,"steer":0.6,"drift":true},{"hold":1,"throttle":1}]'
cap sheet --path track --samples 12 --title 'Track overview' --out out/sheet.jpg
cap compare out/a.mp4 out/b.mp4 --labels before,after --height 540 --out out/cmp.mp4
```

## Shared options
All common browser flags work: `--query 'k=v'`, `--track --mode --time --weather --quality --seed --cam --fov --view --scene --karts --countdown`, `--size`, `--url`, `--root`, `--prod`, `--timeout`.

| Flag | Meaning |
| --- | --- |
| `--warmup N` | Extra renders at a frozen clock before the first grab (default 10). |
| `--at SEC` / `--start SEC` | Advance the sim before capturing (`--start` is the video name). |
| `--teleport S` or `x,z` or `x,y,z[,heading]` | Move the followed kart first. |
| `--follow KART` | Kart the chase camera follows. |
| `--input F.json` | Scripted driving (see below). Inline JSON also works. |
| `--hud`, `--no-hud`, `--autoplay` | Autoplay is on whenever the sim advances on the chase camera without scripted input. Turn it off with `--autoplay=0`. |
| `--before 'JS'` | Await a JS snippet in the page before capturing. |
| `--meta` | Write a `.json` sidecar: git commit, query, camera, renderer, environment, perf, errors and kart state. |
| `--focus-camera` | Centre streaming and shadows on a pinned camera during a race. Default on for paths. |
| `--allow-errors` | Game errors are always listed on stderr. By default the command exits 1 after writing its files. |

## still
Default 1600x900 JPEG with no options. `--format png` or `--out x.png` selects PNG. `--jpeg 92` sets JPEG quality.

**Batch.** `--shots shots.json` takes an array, or `{"defaults": {...}, "shots": [...]}`:
```json
[
  { "name": "quay", "cam": [0, 20, 100, 0, 5, 0, 55], "time": "dusk" },
  { "name": "tower", "view": "some-landmark:front", "env": { "fog": 0.3 } },
  { "name": "corner", "track": "some-track", "teleport": 400, "at": 1.5, "follow": 0 }
]
```
`cam` accepts anything `__game.setCamera` accepts. `cam`, `fov`, `view`, `time`, `weather`, `env`, `hud`, `at`, `teleport`, `follow`, `warmup`, `before` and `label` apply inside one page. Any other key, including `track`, `quality` and `seed`, is a URL param. Consecutive shots share a page until those params change. Each shot starts again from the page's initial camera, environment and HUD.

The timeline only runs forward. The page reloads when `at` goes backwards, and `--fresh` reloads for every shot. A batch with any `at > 0` turns on autoplay for its chase-camera shots.

**Sweeps.** `--matrix 'time=dawn,dusk;weather=clear,rain'` takes the cross product. Separate values with `|` when they contain commas, and write ranges as `at=0:60:15`. Repeating a flag such as `--time dawn --time dusk` also sweeps.

## video
Each frame advances `__game.step` by `1/fps`, in whole 120 Hz ticks, and is then captured. The clip has exactly `round(seconds*fps)` frames. Output is H.264 High, yuv420p, BT.709 with `+faststart`, encoded in a temp folder and then copied. Defaults: 1280x720, 30 fps, `--crf 20`.

- `--seconds` defaults to the path length, then the input script length, then 6.
- `--path` takes a camera path file, `track[:height[:from[:to]]]` or `orbit:x,y,z,radius,height[,turns]` (see `tools/eval/lib/campath.ts`). The camera moves in the same step as the frame. Paths turn the HUD off. File and orbit paths load `mode=spectate` unless you give a track or mode.
- `--settle-every N` waits for streaming every N frames. On paths it defaults to once a second, and 0 turns it off.
- `--max-mb N` runs a two-pass re-encode only when the file is too large.
- `--frames DIR` also saves every frame as `frame_00000.png`. `--hash` prints a SHA-256 of all frames.
- `--readback auto` posts raw WebGL pixels to a local sink when the HUD is off and uses page screenshots when it is on. Force either with `raw` or `screenshot`. `--lossless` uses PNG screenshots.
- `--step 'JS'` runs an expression in the page before each frame, with `t`, `i` and `dt` in scope.

### Scripted input
Times count from the moment capture starts advancing the sim, so `--start` skips into the same script. Input is applied per 120 Hz tick. Steer +1 is left.

- `[{"t":0,"throttle":1},{"t":2,"steer":1,"drift":true},{"t":4,"release":true}]` holds each value until it changes. `release` returns the kart to the game.
- `[{"hold":2,"throttle":1},{"ticks":60,"throttle":1,"drift":true}]` plays segments in order. Each segment is complete.
- Use `{"kart":3,"steps":[...]}` for another kart or `{"karts":[[...],[...]]}` for several. `useItem` and `recover` are accepted as `item` and `respawn`, so the inputs of handling replay files work. Their spawn and start-speed fields are ignored.

Add `--countdown 0` to skip the countdown.

## sheet
Give `--shots`, `--matrix`, image files or folders, or `--path P --samples N`. Without any of those, `--samples N --seconds T` samples the chase camera over time (default 12 over 30 s). Use `--cols`, `--cell` (tile width), `--title`, `--no-labels` and `--keep DIR`.

## compare and diff
`compare A B` joins two stills or two clips. Use `--stack v` to stack them vertically. Set labels with `--labels a,b` or `--label-a` and `--label-b`, and size with `--height` (`--width` when stacked). Labels default to the file names. The shorter clip holds its last frame unless `--shortest` is set. `diff A.png B.png --out d.png` prints pixel difference statistics.

## Using it from other tools
```ts
import { withHarness } from '../lib/browser';
import { captureShots, captureStill, recordVideo, contactSheet, compare } from '../capture/record';

await withHarness({ width: 1280, height: 720, unthrottled: true }, async (h) => {
  const stills = await captureShots(h, [{ teleport: 100 }, { teleport: 300 }]);
  await contactSheet(stills, { out: 'out/sheet.jpg', harness: h });
  const s = await h.open({ query: { autoplay: 1 } });
  await captureStill(s, { at: 5, out: 'out/s.jpg' });
  await recordVideo(s, {
    out: 'out/v.mp4', seconds: 4, fps: 60,
    camera: (t, i) => ({ pos: { x: t * 10, y: 50, z: 0 }, target: { x: 0, y: 0, z: 0 } }),
    beforeFrame: async (i, t) => { /* optional node-side work */ },
  });
});
```

If the game canvas loses its WebGL context, later captures on that session throw `WebGL context lost`, even after the context is restored. `captureShots` reloads the page and retries the shot once. `captureStill` does the same on a session from `openRecovering(h, opts)`.
Also exported: `setupCapture`, `captureState`, `gameErrors`, `sessionPath`, `startEncoder`, `probe`, `countFrames`, `diffImages` and the parsers from `spec.ts`. The library returns errors in its results and leaves the decision to the caller. Pass `input` on the first capture call for that session.

## Known limits
- Skipping ahead with `--at` or `--start` updates systems without drawing until the last 0.1 s, in steps of up to 0.1 s. Effects that depend on earlier drawn frames can look slightly different at the start.
- Within a batch, temporal effects can carry over a little from earlier shots. Use `--fresh` for strictly independent shots.
- Content that streams asynchronously between settles, or that uses wall-clock time or unseeded randomness, can make runs differ.
- Clips have no audio. The `--debug stats` overlay stays empty on the fixed clock.
- Standalone modules (`?standalone=`) expose no `window.__game` and cannot be captured.
