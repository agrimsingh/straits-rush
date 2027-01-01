# handling

Independent check of kart handling. It drives the engine's kart controller through scripted scenarios on a
purpose-built test ground, compares each measurement with the targets in `targets.json`, and draws charts.

The controller is only touched through the engine contract: `createArena`/`createRace`, `sim.forced`,
`controller.applyBoost`/`applyHit`, `sim.addCoins`, `KartState` and sim events. It complements the handling
team's own checks in `tools/handling/`, which reach into controller internals.

```sh
node tools/eval/cli.mjs handling
node tools/eval/cli.mjs handling --strict
node tools/eval/cli.mjs handling --out out/eval/before --label before
node tools/eval/cli.mjs handling --compare out/eval/before --label after
node tools/eval/cli.mjs handling --only drift,charge --class expert --racer dev --kart breezeblock
node tools/eval/cli.mjs handling --targets my-targets.json --format none --quiet
```

## Scenarios

`accel` (top speed, acceleration), `brake` (braking, coasting, reverse), `turn` (grip yaw and radius against
stick and speed), `hop` (hop, drift entry limits), `charge` (charge tiers and boost per tier), `drift` (drift
yaw and radius against stick), `boost` (item and pad boosts), `coins`, `offroad`, `water`, `jump` (gravity, air
control, ramp arcs, tricks), `launch` (start boost), `slipstream`, `hit` (spin-out and fall recovery), `wall`.

Every run starts from rest and uses inputs only, so results don't depend on reaching private state.

## Flags

| Flag | Meaning |
| --- | --- |
| `--out DIR` | Output folder, default `out/eval/handling`. |
| `--compare PATH` | `results.json`, or the folder holding it, from an earlier run. Overlaid dashed; the report gains previous and change columns. May point at `--out`. |
| `--strict` | Exit 1 if any metric misses, any scenario errors, or an unsupported scenario is core (`accel`, `turn`, `drift`) or was measured in the `--compare` run. |
| `--strict-all` | Like `--strict`, and also fail on unsupported items. |
| `--targets FILE` | Targets merged over the defaults. |
| `--tol-scale K` | Multiply every tolerance. |
| `--only a,b`, `--list` | Select or list scenarios. |
| `--class`, `--racer`, `--kart`, `--assist` | Passed to `RaceConfig`. Targets rescale per class. |
| `--stats k=v,...` | `KartStats` multipliers, such as `topSpeed=1.05,handling=0.9`. |
| `--label TEXT` | Name shown in reports and legends. |
| `--controller placeholder\|FILE` | Use the engine fallback, or another module whose default export is a `(RaceConfig) => KartController`. |
| `--hooks handling\|none\|all` | Extra sim hooks. The default keeps only hooks whose slot or id starts with `handling` or `kart`. |
| `--format svg,png\|none`, `--scale K` | Image output and PNG resolution. |
| `--seed N`, `--quiet` | Simulation seed; totals only. |

## Targets

```json
{
  "params": { "speed.top": 30, "hop.airtime": { "value": 0.3, "tol": 0.05 }, "air.yawRate": { "min": 5, "max": null }, "water.speed": null },
  "classes": { "expert": { "speed": 1.3, "boostGain": 0.7, "overrides": { "drift.entryMinSpeed": { "value": 0.45 } } } } }
```

Use either a bare map of keys or `params` with optional `classes`. `null` as a value turns a metric into an
informational one; `null` as `min` or `max` opens that side. Radius targets follow from yaw rate and top speed
unless given. Research-format files (`{ meta, params }`) load directly and contribute numbers only.

## Output

- `report.md`: misses, then every metric with measured value, target, accepted range and notes.
- `results.json`: metrics, scenario status and chart data.
- `plots/`: `overview`, `driving`, `drift`, `boosts` and `air` as SVG and PNG. Green marks the accepted range.

Both image formats come from one built-in renderer, so no browser or converter is needed. PNG text uses an
installed TrueType font; `EVAL_FONT=/path/font.ttf` picks one, and `EVAL_FONT=builtin` forces the embedded
stroke lettering used when no font is found.

## Statuses and limits

- **unsupported**: the mechanic shows no response through the contract. A mechanic that exists but falls short,
  such as two charge tiers out of three, is a **miss**. Exceptions are **error**.
- `applyBoost` requires a duration, so the item boost length only confirms that the request was honoured. The
  pad length is the controller's own default.
- The start boost uses a scripted countdown and retries through the discovered race hook if that shows nothing.
- With no explicit hit duration, recovery reflects the controller's default spin-out.
- Gliding, rails, wall riding and charged jumps are not covered.
- Targets describe a mid-stat kart. Other racer and kart combinations are expected to miss some of them.
