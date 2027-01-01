# Lookdev hero shots

Fixed set of photo-matched and chase-camera views of `marina-night`, defined in `shots.json`.

```sh
node tools/eval/lib/node.mjs tools/lookdev/run.ts
node tools/eval/lib/node.mjs tools/lookdev/run.ts --pick 04-artscience-skyline --out out/ld --time 12:00
```

- Photo shots render in `mode=spectate` from the reference pose, corrected by the shot's optional `fix` (the `PoseOverrides` of `tools/eval/match/pose.ts`). `--race-photos` renders them with the race track loaded.
- Chase shots place a solo kart on the live route nearest `near` and let the game drive for `drive` seconds.
- `"time": "default"` uses the track's own hour.
- Flags: `--out`, `--pick` (shot ids; `--only` is an alias, so use `--query only=<system>` to filter game systems), `--shots`, `--title`, `--px`, `--warmup`, plus the common `tools/eval` browser flags. Quality defaults to `medium`.
- Output in `out/lookdev/`: `sheet.jpg`, `pairs/`, `renders/`, `refs/`, `run.json`. Reference photos come from the shared library and must stay out of git.
- `fidelity.json` holds the shared cameras of the Fullerton Road stretch: `--shots tools/lookdev/fidelity.json`. Its `view` shots are fixed cameras (`eye`, `at`, `hfov`); a set-level `without` drops systems from photo and view shots.
- `city.json` holds views across the other districts and routes. A chase shot may name its own `track`; while `src/tracks/<track>/track.ts` is absent it renders as a fixed view from `eye` and `at`. `area` is a grouping label.
- `--quality ultra` captures the top preset; `run.json` records the tier.
- `indoor.json` holds station and venue views. An `indoor` shot opens `?mode=freeroam&walk=<place>` and pins the camera to a named `stationView` or to `eye`/`at` with vertical `fov`. When both are given the station loads and `eye`/`at` wins. The run fails if a frame comes out blank.
- Every capture records exposure and colour statistics in `run.json` (`tone`, `refTone`, `toneMiss`). Check any image with `node tools/eval/lib/node.mjs tools/lookdev/targets.ts --scene day-street <image|folder>`; `--list` names the scenes and `--ref <id|image>` compares with one photo.
- `laps.json` holds 33 chase views spread over all five tracks, scored apart from the other sets.
- `weather` on a shot matches the sky of its reference photo (`clear`, `cloudy`, `overcast`, `haze`, `rain`); it defaults to `clear` and is recorded in `run.json`. With `--race-photos`, a fixed view's own `track` is honoured.
- Every view in these sets names a `ref`. On chase and fixed views the photo shows the same place, often from another angle.
- `anchor.ts pack` builds a blind pack of a round against a fixed anchor round, flipping sides per pair. `anchor.ts reveal` scores each view as the frozen anchor score plus the difference seen in its pair.
- Chase shots record `crowd` in `run.json`: people inside the frame up to 100 m (`inFrame`) and within 40 m (`near`), ignoring occlusion.
- `EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs tools/lookdev/preflight.ts --before out/main --after out/new` checks a round before review. It flags thin or shrinking crowds and tone outside the targets, suggests a `localGrade` correction (`src/world/lookdev/stretch/realism.ts`) and writes `before-after.jpg` from the view that shows the added crowd best.
- `src/world/lookdev/stretch/dress/relief.ts` has helpers for raised cladding, recessed openings and ledges.
