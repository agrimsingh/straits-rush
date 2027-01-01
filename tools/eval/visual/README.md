# visual

Scans rendered views for visual faults and compares them against a baseline. It flies along a track or camera path, or visits fixed views, on a fixed seed and clock. Streaming settles before every sample.

```sh
vis() { node tools/eval/cli.mjs visual "$@"; }

vis --track marina-night --samples 16                      # flythrough along the centreline
vis --views landmarks --time golden                         # first view of every landmark
vis --path track:10:0:600 --track marina-night --fail-on high
vis --views shots.json --out out/base                       # record a baseline
vis --baseline out/base --out out/new --max-changed 0.03    # same views and query; exit 4 on regression
vis selftest                                                # injected faults vs a clean scene
```

## Views
- `--track ID` samples the track `--samples N` times (default 12). With no view options the default track is flown.
- `--path` takes any [camera path](../lib/campath.ts), or `preset` for a path the scene publishes.
- `--views landmarks` (first view each), `landmarks:all`, `id,id:view` or `presets`.
- `--cam x,y,z,tx,ty,tz[,fov]` or `--view landmark[:view]` checks one camera.
- `--views file.json` accepts a list, `{"views":[...]}`, a `capture` shot list or an earlier `report.json`:
  `[{"name":"quay","pos":[0,20,100],"target":[0,5,0],"fov":55,"time":"dusk"}, {"view":"some-landmark"}, {"cam":"0,9,9,0,0,0"}]`.

Fixed views and non-track paths load `mode=spectate` unless a track or mode is given. Common browser flags apply (`--time --weather --quality --seed --query --size --url --root --prod`). Default size is 1280x720.

## Checks
Pick with `--checks a,b` / `--checks none` / `--skip a`. `--sensitivity` above 1 reports smaller faults.

| Kind | How it is found |
| --- | --- |
| `black`, `blank`, `blown` | Luma statistics. Darkness is relaxed at night; clipped regions must cover 8% of the frame. |
| `hole` | Void below the horizon in a direct geometry pass, and drivable collision points with no visible surface. Outside the city only enclosed voids count unless `--expect-ground 1`. |
| `backface` | Coherent patches where the culled side of single-sided geometry is nearest. |
| `zfight` | Two overlapping surfaces of different appearance within a few depth-buffer steps. Competing surfaces are shifted against each other in extra passes, and a near-plane jitter pass records actual flicker. `polygonOffset` is respected. |
| `pop` | The path is swept every `--sweep-step` metres (6) at a frozen clock. The old and new scene are rendered from the same camera, so motion cannot contribute. Likely hits are replayed and kept only if the final image changes. Fixed views need `--approach M`. |

## Regression
`--baseline DIR` reuses that run's views, query and size. A plain folder of `<view>.png` also works. Each view gets mean channel error (0..255), the fraction of pixels differing by more than `--pixel-threshold` (24), an SSIM score and a diff image. Limits: `--max-error 4`, `--max-changed 0.02`, `--min-ssim 0.95`.

Exit codes: 0 pass, 1 error, 3 issues at or above `--fail-on low|medium|high` (default `never`), 4 regression.

## Output
In `out/eval/visual/` or `--out`: `report.md`, `report.json`, `views/*.png`, `issues/*.png` (crops), `sheet.jpg`, `issues.jpg`, `diff/*.png` and `regression.jpg`. `--probes` adds debug images (magenta void, red back faces, green coplanar, blue water, yellow glass or cutout). Other flags: `--at SEC`, `--warmup N`, `--probe W`, `--max-issues N`, `--cols N`, `--no-sheet`, `--link-base URL`.

## Content hooks
Set `userData.vprobe = 'ignore' | 'solid' | 'soft' | 'water'` on an object or material to override classification. A scene may provide a `vprobeViews` service (`ProbePresets` in `src/debug/replay/visual/types.ts`). The fixture is `?sandbox=vprobe-faults&faults=all|none|hole,zfight,...`.

## Known limits
- Z-fighting inside one mesh, or between two uses of the same material, is not reported. Landmarks and building tiles merged into single meshes are therefore mostly unchecked.
- The city-wide water plane hides missing terrain; there only the road-gap check on a track notices.
- Single-sided cards and open shells meant to be seen from one side are reported as back faces.
- Geometry displaced in shaders, custom cutouts and cross-fades are ignored or approximated.
- Ordinary LOD switches on large buildings are reported as low-severity pop-in. Changes that need an advancing clock are not seen.
- Floating objects are not detected. Standalone pages (`?standalone=`) are not supported.
- Opening a track `?cam=` link by hand streams around the kart, so far views may show less detail.
