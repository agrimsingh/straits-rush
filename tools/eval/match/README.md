# match: compare renders with reference photos

`node tools/eval/cli.mjs match` renders the city from the camera position of a reference photo and composes comparison sheets: side by side, 50% blend, split wipe and photo edges over the render. Each sheet carries the ref id, pose confidence and photo credit.

## Examples
```sh
node tools/eval/cli.mjs match list --subject marina-bay-sands --posed
node tools/eval/cli.mjs match render commons-122401501 commons-157871412
node tools/eval/cli.mjs match render --district marina-bay --confidence exact,approx --tod day --limit 8 --spread
node tools/eval/cli.mjs match render commons-122401501 --dbearing -1.5 --dy 2 --time 17:30 --name nudged --merge
node tools/eval/cli.mjs match compose --ref photo.jpg --render mine.jpg --credit "Author, CC BY 4.0"
node tools/eval/cli.mjs match sheet out/eval/match --cell edges --sort hint --sheet out/worst-first.jpg
```

## Commands
| Command | Purpose |
| --- | --- |
| `list` | Filter the index. `--json` for full records, `--sheet out.jpg` for a contact sheet of the photos. |
| `show <id...>` | Print the record and the derived camera without opening a browser. |
| `render <id...>` or `render <filters>` | Render and compose. Filter runs take posed refs only, 12 by default (`--limit`, `--all`). `--dry-run` prints the plan. |
| `compose --ref A --render B` | Compose existing images. `A` may be a file, a ref id or a directory; `B` a file or directory (paired by file stem). `compose --renders DIR` pairs `DIR/<ref id>.*` with the library. |
| `sheet <dir...>` | Rebuild a contact sheet from one or more `match.json` reports. |

## Library and filters
The root is `--refs DIR`, then `$EVAL_REFS`, then the shared studio library. A path containing `holdout` is accepted only through `--refs` together with `--unblind-holdout` (output then defaults to `out/eval/match-holdout/`), and records pointing outside their root are refused.

`--subject` (also matches `also-<subject>` tags), `--district`, `--kind`, `--confidence`, `--tod`, `--source`, `--group`, `--batch`, `--id`, `--tag` take comma lists and `*` wildcards; `none` matches empty values. Also `--posed`/`--no-posed`, `--text`, `--near x,z`, `--radius` (300 m), `--looking-at x,z`. `--spread` rotates across subjects. Records tagged `internal-only` are hidden from renders unless `--internal` is given.

## Camera conventions
| Ref field | Meaning | Override | Nudge |
| --- | --- | --- | --- |
| `x`, `z` (or `lat`, `lon`) | world metres | `--x --z --lat --lon` | `--dx --dz`, `--forward`, `--right` |
| `eyeHeightM` | absolute world Y | `--y` | `--dy` |
| `bearingDeg` | compass degrees | `--bearing` | `--dbearing` |
| `pitchDeg` | degrees above horizon | `--pitch` | `--dpitch` |
| `rollDeg` | positive rolls the camera clockwise (right side drops) | `--roll` | `--droll`, `--flip-roll` |
| `fovDeg` | horizontal field of view | `--hfov`, `--vfov` | `--dfov` (horizontal) |
| `timeOfDay` | day 14:00, dawn 6:48, dusk 19:12, night 21:30; falls back to `kind: night`, then day | `--time` | |
| `tags` | `overcast`, `cloudy`, `haze`, `rain`, `storm`, `fog` set weather; otherwise clear | `--weather` | |

This tool also reads optional `weather`, `lensShiftX` and `lensShiftY` fields (shift in frame fractions, overridden by `--shift-x`/`--shift-y`). Other camera-like fields produce a warning. The bare `--fov` flag is refused here because the two conventions would be easy to mix up.

## Rendering
Runs with `mode=spectate&hud=0` unless `--track`, `--autoplay`, `--mode` or `--scene` is given. The output keeps the photo's aspect ratio: `--px N` sets the long side (default up to 1280), `--size WxH` fits inside a box. Chrome limits window width, so renders are at least 500 CSS px wide. `--warmup N` frames (20), `--settle SEC` (30), `--env '{"wetness":1}'`. `--root DIR` renders another checkout. `--panels none` writes plain renders, handy as input for `ab pack`. Every render checks three probe points against the live three.js camera (`projErrorPx`).

## Sheets
`--panels side,blend,split,edges`, `--panel 800` (tile size), `--mix 0.5`, `--cut 0.5`, `--separate` for one file per panel, `--format png`, `--labels Photo,Render`, `--caption`, `--credit`.
Contact sheets: `--cell side|blend|split|edges`, `--cols`, `--width 1600`, `--per-page 12`, `--sort hint` (weakest first), `--no-index`.

Hints (`--no-hints` to skip) are rough guides computed at 320 px: `edgeAlignment` is an F-score of edges within 1.5% of the width; `edgeGain` subtracts the score of deliberately misaligned copies; `bestShift` is where the render would fit best; `layoutColourDiff` compares an 8x6 colour grid. Do not treat them as scores.

## Output (`out/eval/match/` or `--out`)
`renders/<id>.jpg`, `sheets/<id>.jpg`, `panels/` (with `--separate`), `index.jpg`, `match.json` (pose, camera, hints, warnings), `CREDITS.md`, and `refs/` with `--copy-refs`. A run replaces `match.json`; `--merge` keeps earlier entries.

## Limits
- Pinhole cameras only. Panoramas (fov ≥ 150°) are skipped and lens distortion is ignored.
- One game hour per time-of-day class, so sun direction rarely matches the photo. Use `--time` to tune.
- References often lack a defined roll sign. `--flip-roll` inverts it for records that used the opposite one.
- Composition needs Chrome. Hints say little about near-empty scenes.
- Keep outputs that contain reference photos out of git.
