# Handling evaluation

Headless measurements of `src/sim/kart` on purpose-built worlds, scored against `targets.json`.

```
npm run headless -- tools/handling/run.ts [options]
  --out <dir>            default out/handling
  --tuning <file>        partial tuning, e.g. {"drift": {"yawTightDeg": 75}}
  --compare <path>       series.json (or its folder) of an earlier run to overlay
  --suite drift,boost    limit the suites; --stage A|B limits the stage
  --replay <file|dir>    play scripted replays and write traces
  --strict               non-zero exit on any failure
```

Outputs: `metrics.json`, `metrics.md`, `series.json`, `dashboard.svg` and `dashboard.png/.jpg`
(needs rsvg-convert, resvg, ffmpeg with librsvg, Chrome or ImageMagick).

## Layout
- `lib/fixtures.ts` worlds, `lib/rig.ts` scripted driving and replay playback, `lib/fuzz.ts` seeded fuzz.
- `suites/` one `Suite` per group of mechanics. `suites/stage-b.ts` shows how to add Stage B suites;
  their keys then join the reports and the tolerance tests automatically. `suites/classes.ts` covers speed
  classes and stats, and records each class's jump carry difference under extra readings. Stage B targets that cannot be
  measured in the kart sim are listed with their reason in `UNMEASURED` (`lib/suite.ts`).
- `lib/known-issues.ts` tolerated deviations and behaviour probes. Failing listed items are skipped in
  `src/sim/kart/*.test.ts` and enforced again as soon as they pass.
- `replays/*.json` `Replay` files; `world` names a fixture in `lib/fixtures.ts`.

Tolerance tests use the stated tolerance for high and medium confidence and 2.5x for low confidence.

## Updating targets
`npm run headless -- tools/handling/import-targets.ts <file> [--merge] [--dry-run]` copies only `value`, `unit`, `tol`
and `confidence` and lists what changed.

`overrides.json` records deliberate departures from the research values. They are applied at run time,
survive re-imports, and are marked in `metrics.md` and with `*` on the dashboard.

`collision.bumpImpulse` and `collision.bumpPush` are read from a contact with no closing speed, so they describe a graze.
`suites/shove.ts` scores the shove of a typical and a hard contact and the ratio of hard to light displacement.

## Traversal
`suites/traversal.ts` measures gliding, charge jumps, rails and wall riding on the worlds in
`lib/traversal-fixtures.ts`. It reads only kart state and events, so each suite stays off (`pending`)
where the traversal moves are missing or `traversal.enabled` is 0. Extra readings such as per-tier
boosts go to `info`; a few are also scored when the target file adds keys for them
(see the `optional(...)` calls).

## Free roam
`npm run headless -- tools/handling/freeroam.ts [--routes=8] [--speed=18] [--fallback]` drives the composed
city world (roads and landmarks) along generated lane routes and weaves from each district.
Needs `node scripts/sync-assets.mjs` first.

## Track check
`npm run headless -- tools/handling/check-track.ts <track> [outdir] [--races=2] [--jobs=N] [--only=races|sweeps] [--reuse]`
checks a compiled course in all four speed classes and prints a short PASS / WARN / FLAG summary.
Jobs run in parallel child processes. `outdir` (default `$TMPDIR/check-<track>`) receives `summary.txt`,
`report.json` (every case and record), `outline.json` for plotting, and the per-job files; `--reuse` keeps those.

- **Races.** `--races` one-lap races per class with items on, alternating an all-AI field and a field where
  half the karts are noisy skilled, average and novice drivers. Records are grouped in 50 m stretches:
  falls, wedges, wall hits (separately within 2.5 s of an item hit), awkward landings (20 m/s impact or more,
  over 30° crooked, off the road, a wall or 8 m/s lost soon after), unexplained air and jolts (sudden
  position, heading or speed changes). It also counts ride entries and use of branches and glides.
- **Sweeps** (`lib/sweeps.ts`), solo with only the track hooks and moving hazards off:
  - `glide`: neutral, dive, climb, full left, full right and a mid-air hit. `approach` follows the centre
    on grip from 160 m out and warns on a wall touch.
  - `rings`: flies each ring route of a glide (rings tagged with a route, or chains named like `low-1`, `low-2`).
  - `transfer`: three lanes and a slow entry through each transfer.
  - `water`: three lanes through the whole section, a slow exit and a swerve, with rebound counts.
    Warns when a lane drops below half top speed. Sections that run on into more water skip the exit checks.
  - `gap`: three lanes and a 60% speed run. `ramp`: a straight run over each manual ramp.
  - `branch`: driven end to end and timed against the main path, boosted and plain where a boost is needed.
    The boost is fired at the best of a few points over the slow ground. Warns when the intended way through pays under half the authored gain.
  - `rail` / `wall`: six entries across offsets and speeds. `payoff`: the `ride-gain` numbers below.

Sweep drivers steer on grip only, so a wall touch in a tight corner on expert can be the follower's limit.
Check such a spot against the race records.

## Course traces
`npm run headless -- tools/handling/trace-course.ts <track> <class> <seed> <ai|mix|skilled|average|novice> <out.json> [laps]`
runs one engine race with AI and items and records falls, wedges, wall hits, awkward landings, missed
move entries and jolts with their track position. A driver model takes over six of the twelve karts; `mix` rotates all three.

## Rail and wall payoff
`npm run headless -- tools/handling/ride-gain.ts [track] [class] ['{...tuning}'] [nostrips]`
times a clean ride on each rail and wall of a course against the same stretch driven on the road,
from 70 m before it to 160 m after, alongside one mid-rail hop, nonstop hopping and an early wall exit. Rails cruise at 1.1x and walls at 1.14x, with a larger premium in faster
classes. Both hold momentum from a boost and pay 1.18x. `nostrips` shows the gain without boost strips.
Both runs share one lane until 45 m before a wall. Windows may cross the start line, and rides on branches are reached through the parent path (`lib/route.ts`).

A hop along a rail gives up part of the premium and its reward only makes that up, so one hop is
about neutral and mashing loses. Leaving a wall early forfeits held speed. Wall charge follows
distance covered.

In guided glides a dive is a short burst worth about 0.1 s. Climbing costs 3% speed and refills
that burst with interest, up to about 0.4 s per flight; after that climbing is free.

## Wall-ride envelope
Rides follow the wall in 0.15 m steps, so the limits hold at any speed:
- A single outward kink of up to about 20° is held at 0.8x to 2.3x speed. Leave about 5 m between two such kinks.
- A continuous outward bend holds down to about 15 m radius (4°/m).
- Inward kinks are held up to 35°; keep them under 25°.
- Sharper outward corners and free ends finish the ride.

## Skill gap
`npm run headless -- tools/handling/skill-gap.ts <class> <models> <runs> <out.json> [full|nostrips|clean]`
times solo flying laps of marina-night without items and splits them into corners, strips, rides, ramps and
straights. Models: `ideal`, `nodrift`, `ideal-road`, `nodrift-road`, `skilled`, `average`, `novice`.
Both course tools pass the track's racing line to the playtest driver.
