# Race batches

```
npm run headless -- src/sim/race/batch/cli.ts --course test_loop --races 100 --class standard --items on --out out/loop
npm run headless -- src/sim/race/batch/cli.ts --course greybox --races 20 --items off --trace 5
npm run headless -- src/sim/race/batch/cli.ts --courses all --scenario default --items both --races 16
npm run headless -- src/sim/race/batch/plot.ts out/loop --out out/loop/plots
```

`npx tsx src/sim/race/batch/cli.ts ...` forwards to the same runner. Parallel children are started with `node scripts/headless.mjs`. Run from the repository root.

| Flag | Meaning |
|---|---|
| `--course` | Fixture id or discovered track id |
| `--races`, `--seed`, `--class`, `--items on\|off\|both`, `--pacing on\|off\|both`, `--laps`, `--karts`, `--limit` | Race setup |
| `--workers` | Child processes, default all cores. Results do not depend on it |
| `--trace N` | Keep traces for the first N races (default 3) |
| `--spread on\|off` | Fixed skill spread, equal stats, rotating grid (default on) |
| `--engine` | `gameplay` (default), `fallback` (fallback controller), `sim` (via registry), `bare` (engine fallback hooks only) |
| `--options JSON` | Extra config: `RaceConfig` fields for fixtures, `options` for discovered tracks |
| `--factory file.ts` | Module whose default export is a `RaceFactory` |
| `--courses a,b\|all` | Sweep several courses into subfolders with a combined `summary.md` |
| `--scenario` | `default` (AI picks skills), `spread`, `equal`, `proxy`, `delay`. Paired runs use `both` |
| `--proxy mid\|novice\|ace\|N` | Skill of the proxy human, who starts last |
| `--delay`, `--delay-at` | Seconds held (6) and start time (40) in the delay scenario |
| `--plots off` | Skip JPG output |

Each run writes `summary.md` against `targets.json`. Items are grouped by family; `defended` credits the item that stopped an attack. `lossPerHit` and `gainPerUse` are observational estimates against the field's median pace over 4 s; precise values need twin runs. `npm run headless -- src/sim/race/batch/profile.ts greybox,marina-night` breaks down tick cost.

Outputs `metrics.json` (only `cpu` varies between runs), `scene.json`, `traces/*.json`, `traces.jpg`, `positions-N.jpg`, `gaps-N.jpg`.

In code, pass any `RaceFactory` to `runJobs` and `aggregate`. `raceFactory`, `simFactory`, `wrapRace` and `anySimRace` cover the common cases.
