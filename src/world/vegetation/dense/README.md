# Dense foliage host

Loads `vegetation/dense/layout/<track>.json` when a race starts on a track listed in `DENSE_TRACKS` (`gate.ts`, currently only `supertree-loop`), builds the kit parts and hides the stock plants they replace. `?vegdense=0` turns it off; `?vegdenseparts=trees` loads one part. The low tier keeps stock planting. A tier change rebuilds the kit behind the one on screen.

Captures and `?perf=bench` wait for the kit. Live play starts fetching it once boot is over, because the kit is larger than the 2 MB allowed before play; `?vegdense=wait` loads it up front. Textures are decoded and palm and bed geometry built in workers (`work.ts`). In live play with fixed night lighting, shadow shaders are left uncompiled.

## Writing a part
Export `build` from `dense/trees/index.ts`, `dense/hedges/index.ts` or `dense/palms/index.ts`. Types are in `dense/types.ts`.

```ts
import { assetIO } from '../../../../core/assets-io';
import type { DenseBuild } from '../types';

export const forms = ['oval-crown', 'spreading-crown']; // optional
export const build: DenseBuild = async (p) => ({ object, update(camera, dt) {}, stats: () => ({ tris, draws, texMB }), dispose() {} });
```

- `p.tier` is `'medium' | 'high' | 'ultra' | 'cinematic'`; `p.level` is 1–4. `p.budget` is `{ tris, draws }` for one view. `p.ground(x, z)` gives ground height.
- `p.dir` is `'vegetation/dense/<part>/'` for `assetIO`. The trees part gets no beds and the hedges part no trees. `tall-palm`, `small-palm`, `fan-palm`, `cluster-palm` and `bamboo` entries go to the palms part in `p.trees`, with 100k triangles and 4 draws at medium.
- `heading` is radians, the same as `rotation.y`.
- `update` runs every frame and may run again with `dt = 0` when the camera moves before drawing. Culling and LOD inside the whole layout are up to the part; the host reserves the triangles `stats()` reports from the stock budget.
- The host precompiles shaders, including hidden children, before showing the object.
- `p.focus` is where the viewer starts and `p.signal` aborts when the instance is no longer wanted. `p.stream` offers `later(at, job)` (nearest first), `breathe()`, `warm(object)`, `reshadow()`, `omni()` and `scale()`.
- An instance may return `declined` (ids it left out, whose stock plants stay) and `settle()` (awaited by captures).
- If `build`, `update` or `stats` throws, `build` takes over 30 s, a shader fails to link, or the part draws over three times its budget for several seconds in live play, that part falls back to stock plants. `trees` clearing applies only while the trees part is live, `understory` and `grass` clearing only while the hedges part is live.
- With `forms`, other forms are withheld and stock plants near them stay. Without it, the `grass` form is withheld. Palms and bamboo stay stock while there is no palms part.

## Bundling for shipping
Keep working with loose files in `vegetation/dense/<folder>/`. To ship, pack each folder into one file:

```sh
node src/world/vegetation/dense/tools/dense.mjs bundle                 # -> out/dense-bundle/vegetation/dense/{layout,trees,hedges}.pack.bin
node src/world/vegetation/dense/tools/dense.mjs bundle --from DIR --out SHIP --parts trees
node src/world/vegetation/dense/tools/dense.mjs capture --bundled      # try the bundles
```

Ship only the `.pack.bin` files in `vegetation/dense/`. Before a part builds, the host mounts its bundle at `p.dir`, so parts keep reading `p.dir + name` through `assetIO` on the main thread. Direct `fetch` calls and workers do not see mounted bundles; read on the main thread and pass the bytes. Layouts are read one track at a time from `layout.pack.bin`.

When a folder has loose files, those win over its bundle. `?vegdensebundle=1` reverses that.

## Clearing
Track layouts replace broadleaf trees and ground planting near the kit's own height. Palms, wall and potted plants and planting on roofs or decks stay. A `clear` entry may add `y: [min, max]` or `all: true`.

Inside a `trees` area the nearest layout plant decides whether the trees or palms part replaces a stock plant. `what: ["palms"]` removes only palms, while the palms part is live.

On track layouts the host drops trunks and bed pieces on the racing surface and lifts overhanging crowns to 5 m above it. `?vegdenseroute=0` skips this.

## Zones
Trees, beds and `clear` entries may carry `"zone": "grove"`. Zoned entries are off unless switched on:
```ts
import { setDenseZone } from '../vegetation/dense/zones';
setDenseZone('grove', true);          // or false, ['palms'], or null for the default
```
A layout can set defaults with a top-level `"zones": { "grove": true }`. `?vegdensezones=all`, `none` or `grove,-heritage` overrides both. Tag the `clear` entries of a zone too. `placeDense` draws every entry it is given.

## Hooks for other layers
`denseHook.prepare` in `host.ts` sees each part's object before its shaders compile. `denseShown()` lists the parts on screen with the trees and beds they kept. `liveDriver` and `runnerOf` in `gate.ts` reach the running vegetation, and `runnerOf.get(d)?.loaded()` waits for the track's kit.

## Placing the kit from another layer
```ts
import { placeDense } from '../vegetation/dense';
const p = await placeDense(ctx, {
  trees: [{ pos: [x, y, z], form: 'spreading-crown', height: 15, crown: 12 }],
  beds: [{ form: 'clipped-hedge', height: 0.9, inner: [[x, y, z], ...], outer: [[x, y, z], ...] }],
});
if (!p.ok) { /* draw your own */ }
p.dispose();
```
Only positions are required. Without `clear`, stock plants under the placement are hidden. An explicit `clear` removes every plant inside it. Pass `clear: []` or `keepStock: true` to keep them. Each call is a separate kit instance, so batch a stretch into one call.

## Capture and cost
```sh
T=src/world/vegetation/dense/tools/dense.mjs
node $T list
node $T capture --views 1,2          # default: first five; --all for every view
node $T cost --views 1-5
```
Captures run at medium with each track's default hour and weather.

Output goes to `out/dense/`. Shared assets are pulled first, with trees and hedges from the photographic kit; `--no-pull` uses the local ones. `--help` lists the rest.

## Authored palm stands
`stands/` replaces the palms of the Heritage Gardens (s 1140–1330) and the Silver Garden (s 1440–1610) on supertree-loop with authored groups drawn in one call. It reads `vegetation/dense/stands.pack.bin`, built by `stands/tools/build.sh`. The kit trees it replaces stay listed in `denseShown()`, so lamps placed from that list keep their places. Palms are lowered or moved where they would hide the Singapore Flyer or distant Supertrees from the chase camera. `?vegstands=0` turns it off.

The same method covers the east path (s 300–518), the grove approach (s 518–760) and the south carousel (s 852–1012) with king palms, date palms, cane palms, traveller's palms and low planting. Their layout sits under `more` in `stands/tools/layout.json` and comes from `stands/tools/layout2.py`, which reads a site survey made by `stands/tools/survey.ts`. `?vegstands2=0` turns off only these stands.

`palmstands/` applies the method on marina-night, which otherwise keeps stock planting: rows of coconut palms over clipped hedges along Bayfront Link and royal palms on Olympic Walk. Its layout is `palmstands/layout.json`, written by `palmstands/tools/layout.py` from a survey made by `palmstands/tools/survey.ts`. It reuses the atlas in `vegetation/dense/stands.pack.bin` and lights each plant from the circuit floodlights and street lamps registered nearby. `?palmstands=0` turns it off.

The remaining stretches (s 100–300, 760–852, 1012–1170, 1320–1450 and 1600–1655) add authored broadleaf trees beside oil palms, betel nut palms, coconuts, ferns and reeds. They read their own pack, `vegetation/dense/stands-gaps.pack.bin`, rebuilt by `stands/tools/build3.sh` from `stands/tools/gaps.json`, which `stands/tools/layout3.py` writes. `stands/trees.ts` draws the trees in one more call from grown models with baked uplight. `?vegstands3=0` turns off only these stands.

`hideStands(test)` in `stands/state.ts` stops drawing the stand plants `test` picks while another layer draws its own there, and returns the undo. The hero garden trees in `lookdev/trials/gtrees-c` use it to keep their crowns clear.

At night `stands/tree-night.ts` runs the trees' lighting once per vertex, and `grow.ts` gives feather palms and ferns lighter levels of detail. `?vegstands4=0` draws both the earlier way.

`stands/silver.ts` closes the Silver Garden into a denser grove. `stands/silver.json` gives most of its palms the fuller `grove` and `groveyoung` crowns at fixed proportions and fills the gaps between them, about 5 m apart. Palms under the sightline to the Singapore Flyer keep their earlier size, crowns clear the chevron boards, and the right side past s 1562 stays open toward the Flower Dome. Palms more than 14 m from the track drop to coarser detail sooner. `?mm.silver-palms=0` restores the looser stand, and `?mm.silver-palms=dev` exposes `__silverPalms.set(on)`.

Hand-fitted changes to the stands live in their own folders as `vegetation/<group>/<id>/stands.patch.ts` (see `stands/patch.ts`). Their plants and trees share the stands' draw calls. `sm-grove/lady-palms/` encloses the Heritage Gardens path with shade trees, lady palms and bamboo; `?sm.lady-palms=0` turns it off.
