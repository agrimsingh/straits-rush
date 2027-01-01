# batch: headless race batches

Runs many full AI races in parallel child processes and reports how tracks, AI and items behave. Results depend only on the seeds, so the number of workers never changes them.

## Examples

```sh
node tools/eval/cli.mjs batch --track all --races 300
node tools/eval/cli.mjs batch --track greybox --races 50 --class expert --no-items --out out/eval/no-items
node tools/eval/cli.mjs batch --races 100 --min-finish-rate 0.98 --max-stuck 0.2 --max-crashes 0 --no-images
node tools/eval/cli.mjs batch compare out/eval/before out/eval/after --strict --out out/eval/diff.md
node tools/eval/cli.mjs batch --track greybox --races 10 --seed sunny --config '{"laps":1,"options":{}}'
node tools/eval/cli.mjs batch --track @fixture --races 100   # synthetic demo with shortcuts, items and falls
```

`node tools/eval/cli.mjs batch list` prints the available tracks.

## Flags

| Flag | Meaning |
| --- | --- |
| `--track a,b` / `all` | Default is the game's default track. `all` skips open layouts and placeholder tracks once real ones exist. |
| `--races n` | Races per track (default 20). |
| `--seed s` | Race i runs with seed `s+i`, or `s-i` for text seeds. |
| `--karts`, `--class`, `--laps`, `--no-items` | Race setup. All karts are AI. |
| `--config json\|file` | Merged into `RaceConfig`. Explicit flags win. |
| `--max-seconds s` | Sim-time limit per race. Default: race distance at 10 m/s plus 60 s. |
| `--cutoff s` | Time allowed after the winner. Default: the larger of 30 s and half the winning time. |
| `--workers n` | Default one per core, limited by memory. `0` runs in-process. |
| `--wall-timeout s` | Real seconds before a hung race is killed (default 600). |
| `--out dir`, `--no-images`, `--quiet` | Output control. |
| `--item-window s` | Observation window after an item use (default 5). |
| `--overtakes auto\|events\|derived`, `--overtake-margin m` | Overtake source and the lead required by the derived detector (default 3 m). |
| `--stuck-seconds s`, `--sections n` | Tuning for derived stalls and section splits. |

### Gates

`--fail-under` (alias of `--min-finish-rate`), `--max-dnf-rate`, `--max-crashes`, and the per-race limits `--max-stuck`, `--max-falls`, `--max-respawns`, `--max-wall-hits`, `--max-backslides`, `--min-overtakes`. `--gate 'spread<=15,falls<1'` accepts any key of `metrics` in `summary.json`. Every track must pass, otherwise the exit code is 1. The command also fails when every race crashes.

### Compare

`batch compare A B` treats A as the baseline. A change counts when it exceeds `--tolerance` (default 10%), a small absolute floor, and twice the standard error of the difference. Lap times, shortcut and item changes are informational. `--strict` exits 1 on regressions.

## Outputs

- `summary.json`: distributions, hotspots, sections, shortcuts, items, spread, gates and throughput.
- `races.jsonl`: one race per line. Incident entries are `[x, z, s, kart, t, value?]`, overtakes `[t, x, z, s, kart, place]`.
- `report.md`: findings and tables with the images embedded.
- `<track>-{stuck,falls,crashes,overtakes,speed,lines}.png`: north-up maps. Numbered badges match the hotspot tables.
- `<track>-{lap-times,spread,profile,items}.png`: charts.

## How metrics are derived

- Finish and DNF rates cover every starter; starters in crashed races count as DNF.
- Overtakes and stuck counts come from sim events when a track produced any, otherwise from rank swaps that persist and from karts that stop advancing.
- Falls are placed at the last grounded position. Respawns are placed where the kart was just before. Repeated contacts by one kart within half a second count once; raw totals are in `events`.
- Lost progress is any retreat of more than 6 m. Slow spots run below 75% of the track's median pace.
- A shortcut pass is timed between `sStart` and `sEnd`. It counts as taken when at least 30% of the middle half of that span was on the shortcut; the mouths, where routes overlap, are ignored. Payoff is the median main-route time minus the median shortcut time.
- Item hits match by id or family (for example `orb_x3` and `orb_shot`).
- Sections come from authored `sections` (on the runtime, its compiled track data, the definition or `def.params`), then from `sectors` when there are at least four, then equal slices.
- Besides the contract events, the recorder understands common aliases and the detailed `item:event` and `race:event` streams of the gameplay adapter.

## Known limits

- Shortcut payoff is observational: faster drivers or item users choosing a route bias it.
- Race hooks that close a race early and estimate times for the rest leave those karts as DNF here.
- Colliders contributed only by visual track views are absent in headless runs.
- Memory grows with the number of races, roughly tens of kilobytes per race in `races.jsonl`.
- The finish gap and late points of the gap series include only karts that reached them.
