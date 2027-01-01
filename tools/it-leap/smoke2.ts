// Builds the night variants headlessly and reports their size.
import { trackOf } from '../../src/sim/track';
import marina from '../../src/tracks/marina-night/track';
import supertree from '../../src/tracks/supertree-loop/track';
import { buildTrackside } from '../../src/world/trackside/build';
import type { Ctx } from '../../src/world/trackside/ctx';
import { paintNight } from '../../src/world/trackside/it/leap2/art';
import { bayPlan } from '../../src/world/trackside/it/leap2/bay';
import { VARIANTS } from '../../src/world/trackside/it/leap2/flag';
import { Works } from '../../src/world/trackside/it/leap2/kit';
import { skywayPlan } from '../../src/world/trackside/it/leap2/skyway';

export default async function () {
  for (const [def, garden] of [[marina, false], [supertree, true]] as const) {
    const t = trackOf(def)!;
    let K!: Ctx;
    buildTrackside(t, { quality: 'medium', dress: (c) => { K = c; }, groundHeight: () => 4 });
    const plan = (garden ? skywayPlan : bayPlan)(t, K, { ground: () => 4, water: () => (garden ? null : 1), blocked: () => false, causeway: true })!;
    const art = paintNight(K.atlas, garden);
    console.log(t.data.id, 'launch', art.launch !== K.atlas.title, 'alt', art.alt !== K.atlas.brand && art.alt !== K.atlas.title, 'up', art.up !== K.atlas.marshal, 'totem', art.totem !== K.atlas.brand, 'count', art.count[3] !== K.atlas.dist[25]);
    for (const v of VARIANTS) {
      const w = new Works(v, art, false, plan.look(v)), t0 = performance.now();
      plan.build(w);
      let n = 0, f = 0, bad = 0;
      for (const p of w.parts.values()) { n += p.near.triangles; f += p.far.triangles; for (const g of [p.near, p.far, p.sign]) for (let i = 0; i < g.count * 3; i++) if (!Number.isFinite(g.pos.a[i]!) || !Number.isFinite(g.nrm.a[i]!)) bad++; }
      console.log(v, n, 'far', f, 'bad', bad, 'lamps', w.lamps.length, Math.round(performance.now() - t0), 'ms');
    }
  }
}
