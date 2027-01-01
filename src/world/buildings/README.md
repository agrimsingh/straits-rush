# Procedural buildings

```
core/types.ts     data model, Params, enums
core/kit.ts       Kit, RooftopLayer, StorefrontLayer, BuildCtx
core/sink.ts      geometry sink (world coords)
core/shapes.ts    reusable massing helpers
core/facade.ts    FacadeSpec for the facade shader
core/geom.ts      rng, polygons, colour helpers
core/defaults.ts, core/baseline.ts   placeholder generators
core/far.ts, core/lod.ts, core/skyline-look.ts   distant towers and LOD policy
kits/<id>/index.ts  default export of each kit
text/             shared text atlas (main thread)
render/           shader, streaming worker
api.ts, runtime.ts  public API
overrides/*.json  fitted per-building overrides
```

Setup: `npm install && npm run sync-assets`.

## Tools
```
node src/world/buildings/tools/shoot.mjs views.json out/shots [nameFilter]
npm run headless -- src/world/buildings/tools/bench.ts glass 60 --list   # stats; 'kits' lists styles and knobs
npx vitest run src/world/buildings
```
View fields are documented in `preview/main.ts`:
```json
[{ "name": "a", "ids": ["w172915346"], "preset": "oblique", "tod": "day" },
 { "name": "b", "ids": ["w123"], "context": 80, "preset": "street", "tod": "night", "overrides": { "w123": { "style": "x" } } },
 { "name": "c", "camera": { "position": [x, y, z], "bearingDeg": 240, "pitchDeg": 10, "fovDeg": 65 }, "width": 1200, "height": 800 }]
```
Presets: `front oblique left right back street close aerial top`. `fovDeg` is horizontal, `y` absolute. Preview ground is y = 4. `out/shots/shots.json` records the resolved camera.

## Writing a kit
Generators run in Web Workers: no DOM, no three.js, no `Math.random`. Use `ctx.rng`. Never name files `*.builder.ts`, `*.system.ts`, `*.world.ts`, `*.module.ts`, `*.layer.ts`, `*.scene.ts`.

```ts
import { defineKit } from '../../core/kit';
import { baselineParams } from '../../core/defaults';
import { facadeWalls, flatRoof, groundStorey, roofCap, roofHeight, underside } from '../../core/shapes';
export default defineKit({
  id: 'concrete', styles: ['ribbon', 'eggcrate'],
  knobs: { coffer: { min: 0, max: 1, default: 0.4 } },
  defaults(src, h, rng, hint) { const style = hint.style ?? rng.pick(['ribbon', 'eggcrate']); return { ...baselineParams('concrete', src, h, rng), style }; },
  plan(b, part) { return { height: part.p.gf, recess: part.p.arcade, unit: 6, kind: 'shop', edges: 'street' }; },
  build(ctx) { for (const part of ctx.parts) { /* ... */ } },
});
```
- `defaults` may read `hint` (the override); core applies the override on top. Declare knobs in `knobs`; read `part.p.x.key`. Keep `knobs` short and documented (`doc`) because fitters use them.
- `partKit` can hand individual massing parts to another kit. Delegated parts inherit `top` and any `x` knobs the parent kit doesn't declare.
- `adjust(part, src, override)` may rewrite `part.p.floors/gf/floor/roofH` or `part.top` after core fits storeys.
- `GroundPlan.edgeUnit`, `unitKind` and `posts` (collision for columns outside the footprint); `maxRecess` replaces core's recess limit. On `walkable` plans `posts` replace the default centre core, and `solid` replaces the whole footprint collider.
- Extra source data: `SrcBuilding.conservation`, `era`; `Part.src.roofDir`, `roofAlong`, `frontEdges`.
- `plan` must be pure and cheap; core derives frontages and colliders from it. `walkable: true` removes ground collision except a small core. Edges active in the plan are set back by `recess`.
- A group passed to `build` has at most one on-ground part with its own `ctx.plan`.
- LOD2 of towers (40 m and up) is reduced by core from your LOD1 output (`core/far.ts`), including glass, condo and concrete. Lower buildings use a plain mass, or your own with `customFar: true`. Set `deriveFar: false` to always draw your own.
- `core/skyline-look.ts` varies the tone of unfitted towers and keeps crown, edge and band glow only where an override sets `glowMode` or `glow`. Return true from `curated(b)` to exempt hand-authored buildings. `core/lod.ts` holds the size-scaled LOD distances.
- Errors are caught per building and replaced by a plain mass; `bench.ts` and the tests fail on them.

## Geometry
- `Frame`: wall-local coordinates. `s` rightward (seen from outside), `h` up, `d` outward. `frameOf(edge, y)`, `frameBetween(a, b, y)`, `subFrame`, `at`.
- Set state, then emit: `g.surf('concrete', '#8a8884')`, `g.surf({mat, color, ao, glow, rough})`, `g.light(hex, intensity)`, `g.facade(slot)`.
- `g.rect box quad face3 block cap walls prism loft cyl beam blob shape extrude sweep`.
- `ctx.spec(params, overrides)` → facade slot (deduplicated per building). `g.facadeRect(frame, slot, params.bay, s0, h0, s1, h1, d, vBase)` fits whole bays. Keep `FacadeSpec` slots ≤ ~10 per building. `FacadeSpec` extras: `frameW blinds reflect depth wobble`.
- `g.pane(frame, slot, s0, h0, s1, h1, d, {bars, seed})` is one explicit window with interior mapping (max 32 m).
- `g.sign(frame, s0, h0, s1, h1, d, {text, sub, face, vertical, bg, fg, glow, boardGlow, cutout})`.
- Materials: see `MATERIALS` in `core/types.ts`. Patterns include `shutter` (timber louvred shutters in `frame` colour). `group > 1` splits the window span into that many separate windows.
- In `recess` the shader fakes inset reveals up to ~0.5 m well; `balcony` and `corridor` use ≥ 1.2 m.

## Contracts between layers
- Leave a hole for every `ctx.frontages[i].opening` at LOD0 on the recessed plane (`groundStorey` or `openingsOn` + `wallWithHoles` do this). At LOD1 the storefront layer draws onto a solid wall.
- `ctx.addRoof({poly, holes, y, parapet, part, blocked})` hands a deck to the rooftop layer (`flatRoof`/`roofCap` call it). Leave it out to skip.
- Register identical roof regions at LOD0 and LOD1. Leave `kind` unset unless the use is fixed. `RooftopLayer.build` receives all decks of the ctx as its third argument. Shared layers expose `knobs` for tooling.
- Storefronts: wrap infill in `g.beginInfill(f.id, 'door'|'glass') … g.endInfill()` (`infillGlazing` does this). Text can't be infill. `fr` origin is the left end of the recessed plane at floorY. With `f.recess > 0` the outer line is at `d = f.recess`.
- Extend ground walls down to `ctx.skirtY`. Scale optional detail by `ctx.detail`.
- Respect `e.ctx.abut` (neighbour height) so hidden walls cost nothing.

## Params
See `core/types.ts`. `roofline` height `roofH` is inside the total height. `o.shops`, `mass`, `parts`, `h`, `addH`, `y0` (parts only), `front`, `hide` exist only on overrides.

## Facade controls
Optional `FacadeSpec` fields: `emit`, `balustrade`, `open`, `zone`, `floorRun`, `panelVar`, `frit`, `continuous`, `freeSpandrel`, `glassSpandrel`.
