# Integration gate

```
npm run qa                          full gate
npm run qa:quick                    reduced matrix, under ~2 minutes
npm run qa -- --ref=origin/main     test another ref in a temporary worktree
npm run qa:quick -- --only=sim,contract
```

Output: `out/qa/report.json`, `report.md`, `contact-sheet.jpg`, `shots/`, `logs/`. Exit code 1 on any failure (`--strict`: on warnings too). `--help` lists all options.

## Stages
- **typecheck, test, build** run in parallel with the sim batch. The build links `public/__cursor/assets` into `dist/` instead of copying it (`node scripts/qa/lib/build.mjs`); `npm run build` still copies.
- **size**: gzipped size of tracked and unignored files, leaving out the game assets. Warn above 30 MB, fail above 40 MB.
- **hygiene**: binaries warn at 0.5 MB and fail at 2 MB; archives, authoring files, raw captures and raw geodata fail. DOM access and `Math.random` in pure modules warn.
- **contract**: static discovery checks (missing default exports, duplicate ids and exclusive slots, stubs left running, missing builders, code the game cannot reach). `tests/qa` prints the same findings during `npm run check` without failing.
- **sim**: AI races on every track; NaN, determinism and progress.
- **browser**: production build in Chrome. Races, free roam, day/night/rain, restart leaks, every quality tier, keyboard driving, landmark views, sandboxes, standalone pages and, once a real UI exists, the menu. Full mode visits every race track and landmark view and boots each tier fresh. Checks for blank frames, console errors and long frames. Frame timing starts once live frames are flowing and records at least five intervals, giving up after 30 s, so one slow frame after loading or a tier switch doesn't count as a stopped game.
- **eval**: runs checks contributed by `tools/eval`.
- **memory** (opt-in with `--memory` or `--only=memory`): peak Chrome renderer + GPU process memory of the first race against `memory-budget.json`. Also runs alone as `npm run qa:memory`. See [MEMORY.md](MEMORY.md).

## Reusing tools/eval
Eval commands named `gate`, `smoke`, `regress` or `regression` (`tools/eval/<name>/command.ts`) run automatically, and `--eval=<command>` adds others. An npm script named `eval:gate` (or `eval:smoke`, `eval:check`, `eval:quick`) is run as part of the gate. For more control add `tools/eval/gate.json`:

```json
{ "stages": [{ "name": "batch", "cmd": ["npm", "run", "headless", "--", "tools/eval/batch.ts"], "quick": false, "replaces": "sim", "timeout": 300, "severity": "fail" }] }
```
`quick: false` skips the stage in quick mode, or give a shorter command. `replaces` turns off the built-in `sim` or `browser` stage. `QA_OUT` and `QA_MODE` are set in the environment.

`npm run build && npm run qa:ready` records slice readiness, draw calls by group and grandstand crowd counts along a track.

Production play skips shader diagnostics; automated browsers keep them, and `?shadercheck=1` forces them on. `npm run smoke` fails on shader compile errors and missing, blank or mostly black daytime frames (`--allow-dark` to permit the last). `tests/qa/glsl.test.ts` lints shared GLSL during `npm run check`.
