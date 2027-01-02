# Process memory check

`npm run qa:memory` measures how much memory the first race takes in Chrome and fails when the peak is over budget. It needs a machine with a GPU, macOS or Linux, Chrome and Node 22 or newer. `npm test` and `npm run check` only run its unit tests.

```
npm run build
npm run qa:memory                                        check dist/ on the plain URL
npm run qa:memory -- --quality medium --runs 3           pin a tier and take the median of 3 runs
npm run qa:memory -- --dist dist-new --compare dist-old  compare against a baseline
npm run qa:memory -- --compare-query 'release=0'         compare one build with and without a flag
npm run qa:memory -- --help                              every option
```

## What a run does

1. Serves the build from a local static server (or opens `--url`).
2. Starts Chrome with an empty profile and `navigator.webdriver` hidden, so the game behaves as it does for players.
3. Opens the plain URL and goes through title, home, driver, kart, track and the steering-assist prompt with real key presses and clicks.
4. Waits for the race to load, holds the throttle through the countdown and for 20 s of racing.
5. Reads memory from outside the page every 0.5 s, from page load to the end of the drive. Nothing in the page's WebGL calls is wrapped.

Each run takes about two minutes. The first run of each build is a warm-up and is discarded: with a cold shader cache loading is slower and peaks lower, which would flatter whichever build ran first. `--no-warmup` skips it on a machine that has just run the same build.

## What is measured

**Peak** is the highest combined memory, at one moment, of the game's renderer process (the largest renderer) and the GPU process. The browser and utility processes are left out. All figures are MiB.

| Platform | Source |
|---|---|
| macOS | `footprint` run on both processes together. The total is its `Summary Footprint`, which counts memory the two share once. It includes GPU memory on Apple silicon. |
| Linux | Sum of PSS from `/proc/<pid>/smaps_rollup`, or of RSS from `/proc/<pid>/status` when PSS is unavailable |

The renderer and GPU columns show each process on its own. On macOS they add up to a few hundred MiB more than the total, because both include the buffers used to upload data to the GPU. Figures taken by adding the two processes are higher by that amount.

On Linux, memory on a discrete GPU is mostly outside these figures, so compare Linux numbers only with other Linux numbers from similar hardware.

Beside the peak, each run reports the **race average**, which moves less between runs, and with `--gc` the total after a forced garbage collection. That collection happens after the measured window and never affects the peak.

## Keeping runs steady

The peak often falls in a spike of a few seconds during loading, and its height depends on when garbage is collected. Identical runs can differ by more than 1 GiB. To limit that:

- The first run is a discarded warm-up.
- Every run waits on the track screen until `menuSeconds` (12 s) have passed since the menu opened.
- Before each measured run the check waits up to 30 s for the CPU to go quiet, and warns if the machine stays busy or other browsers hold a lot of memory.
- Comparisons take three runs per build by default and say when the difference is within the spread.

## Budget

`scripts/qa/memory-budget.json` holds a budget per quality tier in `budgetMiB`. `default` covers tiers not listed. The run is judged against the tier it actually used. `--budget <MiB>` overrides it for one invocation and `--budget off` skips it. While `"provisional": true` is set, the output says so.

The checked-in budgets come from measurements on a 10 GB Apple silicon Mac with Chrome: about 4,900 MiB on low, 5,700 on medium and 8,800 on high, plus headroom. The ultra budget is an estimate.

With several runs the median peak is judged. Set `"judge": "max"` or pass `--judge max` to judge the highest. Leave headroom for the spread between runs, or use three runs.

The same file sets the default quality, number of runs, warm-up, race length, window size, sampling interval (at most 1000 ms) and timeouts.

## Quality and URL params

By default the URL has no query and the game picks its own tier. `--quality <tier>` pins one. Set `"quality"` in the config to pin it for every check.

`--query 'a=1&b=2'` adds params. Whenever there is a query, `menu=1` and `loadGuard=1` are added so the game still opens the menu and loads as in live play. Params that bypass play, such as `manual` or `autoplay`, are refused.

## Comparing builds

`--compare <dir|url>` names the **baseline**. The build under test (`--dist`, `--url` or `dist`) is the **candidate**. Runs alternate baseline, candidate, baseline, candidate, three each by default. The report lists every run, then the median and range per build and the difference, candidate minus baseline. A negative difference means the candidate uses less memory.

Only the candidate is held to the budget. A failed run on either side fails the comparison. Pin `--quality` so both sides run the same tier. `--labels base,new` renames the sides, `--gc` adds the post-collection reading, and `--quiet` prints one line per run.

## Failures and exit codes

- `0`: within budget.
- `1`: over budget, or a run failed. A run fails when the tab or GPU process crashes, the WebGL context is lost, the game shows a load error, the page reloads, the race is not reached, ends early or draws no frames, the pinned tier is not used, or too few readings were taken.
- `2`: the check could not start: bad options, no build, no Chrome, or software rendering (`--allow-software` overrides that).

A failed run still records its tier and how far it got. After a crash or a lost WebGL context the report keeps the context's status message and any GPU errors the browser logged.

Page errors, missing files and unexpected screens are reported as warnings.

The full report, with every reading, goes to `out/memory/report.json` or the file given by `--json`. Home folders are stripped from all output.

## With the QA gate

- `npm run qa -- --memory` adds a `memory` stage after the browser stage. `npm run qa -- --only=build,memory` runs just that. Set `"inGate": true` in the config to include it in every full gate; it is then skipped where it cannot measure.
- `npm run qa:ready -- --memory` adds the peak for each tier to `readiness.json`. It always measures the default first race, whatever `--track` says.

## When menus change

Screen names, selectors and page probes live in `scripts/qa/lib/memory/page.mjs`. Unknown screens are passed with Enter. A notice drawn outside the menu screens is found when it is a `<dialog open>`, has `role="dialog"`, `role="alertdialog"`, `aria-modal="true"` or a `data-notice` attribute, or when it covers most of the page and has buttons. If Enter does not dismiss it, the check clicks its main button.

## Memory savings in the game

The code that keeps memory down lives in `src/perf/mem/`, one folder per area. `?memsave=0` turns all of it off and `?memsave=-workers,-loaders` turns off single areas, which helps when tracing a regression. `npm run qa:memory -- --compare-query 'memsave=0'` measures what the savings are worth in one build. Unit tests run with the savings off unless `MEMSAVE=1` is set.

Several areas drop the CPU copy of data once it is on the GPU. Before reading or re-uploading such data later, check `src/core/releaseCopy.ts` and the area's folder.
