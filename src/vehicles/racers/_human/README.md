# Shared human racer body

Add `src/vehicles/racers/<id>/racer.model.ts`:

```ts
import { defineHuman } from '../_human';

export default defineHuman({
  id: 'shufen',
  label: 'SHU FEN',
  sponsor: 'INVENTED',
  build: { girth: 1, shoulders: 1.04, muscle: 0.8, bust: 0.4 },
  suit: { base: '#c8961c', panel: '#33363b', trim: '#d8d4c8', pattern: 'chevron', fabric: 'perforated', collar: 'roll' },
  helmet: { shape: 'low', pattern: 'chevron', visor: '#2a2c30', mirror: 0.2 },
}, { style: { energy: 1.1, gestures: { cheer: 'fistRaise' } } });
```

Every field except `id` is optional; colours, number, name and girth default from the catalog. See `spec.ts` for all options and `../nadia/racer.model.ts` for a full example.

- Preview live while tuning: `?standalone=garage&racer=<id>&scenario=idle&view=portrait&live=1`.
- Sample of the range: `?standalone=garage&show=humanvariants`.
- Bake before delivery: `npm run headless -- tools/vehicles/human/bake.ts <id|all>` writes `public/__cursor/assets/vehicles/racers/<id>/model.bin` (about 1 MB). Needs ffmpeg. Without a current bake the game generates the model at startup, which takes around a second.
- Bump `VERSION` in `pack.ts` when you change the generator so stale bakes are rejected.
- Pose checks: `node tools/vehicles/rig/lab.mjs --racer=<id> --shots='select@1,win@1.5,lose@1.5'`.

`label` and `sponsor` support A-Z, 0-9, space, `-` and `&`.

Output is one skinned draw and one 1024 atlas: under 24k / 5k / 1.2k triangles per LOD. Limbs are mirrored in the atlas.

`suit.jacket` adds a separate cropped shell with a popped collar and a swinging hem. `lite: true` halves the mesh and uses a 512 atlas for background racers; `reserve.ts` holds the shared reserve kit. Compare everyone with `?standalone=garage&show=humanlineup`.
