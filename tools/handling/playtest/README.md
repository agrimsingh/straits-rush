# Handling playtests

Scripted driver studies for speed classes, steering assist and stat balance.

```
npm run headless -- tools/handling/playtest/study.ts expert --seeds 120 --out expert.json
npm run headless -- tools/handling/playtest/study.ts assist --seeds 100 --out assist.json
npm run headless -- tools/handling/playtest/study.ts stats --seeds 4 --out stats.json
python3 tools/handling/playtest/chart.py expert.json assist.json chart.jpg   # needs matplotlib
```

Without the root scaffold, run `tools/handling/dev/setup.sh` and replace `npm run headless --` with `npx tsx`.
Flags: `--only <course>`, `--greybox <path to a module exporting buildGreybox>` (tsx only; defaults to the greybox in this checkout).

- `worlds.ts`: single corners, S-bend, sweeper, jumps (`:drop` gives open edges) and full courses.
- `driver.ts`: seeded driver models with reaction delay, noise and lapses.
- `run.ts`: one run and its metrics. `balance.ts`: stat-balance conditions.
- `study.ts`: parallel runner that prints Markdown tables.
