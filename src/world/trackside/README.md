# Trackside kit

```ts
// src/tracks/<id>/view.ts
import { tracksideView } from '../../world/trackside';
export default tracksideView({ theme: 'night-circuit' });
```

Themes: `night-circuit garden river heritage skyline` (inferred from the track id when omitted).
Per-range looks: `style: "flyover"` or `"glass timber nosigns"` (presets in `themes.ts`).
Overrides: `meta.dressing` on the TrackSpec; see `DressingMeta` in `types.ts`.
Direct use: `buildTrackside(track, opts)` returns `{ group, update(dt, camera, time), dispose }`.
Preview: `?sandbox=trackside&theme=garden&s=200&time=21&drive=1`.
All geometry and textures are procedural.
`night-circuit` resurfaces city roads, fences only beside crowds and hazards, and registers aimed flood lights.
Below high the scanned road compiles leaner shaders that draw the same image (`lean.ts`, `leanlight.ts`). `lean: false` or `?tslean=0` turns this off.

Decals and fences share one shader program (`share.ts`). In `tracksideView` the procedural road and solid materials stay hidden while scans load and appear only if the scans are missing or play starts first. `?tsshare=0` turns both off.
`water/` dresses water sections with seated buoys, lane floats, crossing boats, wakes and marshal pontoons (`auto.pontoons: false` drops the pontoons). `?tsWater=0` restores the earlier look.
