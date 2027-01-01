# Edge visuals

Barriers, road closures, hoarding, fencing and floating booms along the playable edge.

- `source.ts` reads `sim.services.edge.shape`.
- `layout.ts` turns `EdgeShape.spans` into placed props. `guard.ts` keeps them off courses, racing lines and glide corridors.
- `site.ts` finds the surface under each prop. Closures on viaducts and stacked decks stay inside their own deck. Units break at steps and stop short of tunnel mouths and cuttings.
- `models.ts`, `atlas.ts`, `material.ts`, `view.ts` build and draw them. Tunables are in `tuning.ts`.
- `edge.system.ts` attaches the result to city races and free roam and rebuilds when the shape changes. `?edgevis=0` disables it.

## Preview and capture

`?sandbox=edge&shot=closure&time=21`

```
node src/world/edge/dev/capture.mjs http://127.0.0.1:5173 out/edge sandbox,freeroam,skyline-glide --before
```

Cameras are in `dev/cameras.json`; regenerate them with `node scripts/headless.mjs src/world/edge/dev/cameras.ts`.
Add `--software` on a machine without a GPU, `--quality high` to pick a tier, `--only a,b` to filter shots, `--fixed` to hold race cameras when a closure has moved.

Captures park the kart behind the camera so city detail streams in, and turn traffic off.
`node scripts/headless.mjs src/world/edge/dev/cameras.ts report.json` also writes layout costs and an audit of each course's walls.

## Neighbours

`footprint.ts` describes the ground each closure occupies. In free roam, road vehicles fade out as they near a closure, and a hidden vehicle cannot be hit. In races, onlookers keep out of closures, and closures keep clear of kit signs, lamps, street furniture and tree trunks. Streets beside chevron boards or spectators are left to them, and a closure behind a course barrier carries fewer signs.
