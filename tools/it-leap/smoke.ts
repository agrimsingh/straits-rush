// Builds every variant headlessly and reports its size.
import { trackOf } from '../../src/sim/track';
import def from '../../src/tracks/skyline-glide/track';
import { buildTrackside } from '../../src/world/trackside/build';
import type { Ctx } from '../../src/world/trackside/ctx';
import { paintArt } from '../../src/world/trackside/it/leap/art';
import { buildDeck } from '../../src/world/trackside/it/leap/deck';
import { VARIANTS } from '../../src/world/trackside/it/leap/flag';
import { Yard } from '../../src/world/trackside/it/leap/kit';
import { buildLaunch } from '../../src/world/trackside/it/leap/launch';
import { buildMeadow } from '../../src/world/trackside/it/leap/meadow';
import { Site } from '../../src/world/trackside/it/leap/site';

export default async function () {
  const t = trackOf(def)!;
  let K!: Ctx;
  buildTrackside(t, { quality: 'medium', dress: (c) => { K = c; }, groundHeight: () => 4 });
  const art = paintArt(K.atlas);
  for (const v of VARIANTS) {
    const S = new Site(t, K, { ground: () => 4, blocked: () => false, onRoad: () => false, trunks: [], bayfront: true });
    console.log(S.runs(1312, 1626).map((r) => `${r.path}:${r.side}:${r.kind}:${r.s0 | 0}-${r.s1 | 0}`).join(' '));
    const y = new Yard(v, art, false);
    let n0 = 0;
    for (const [name, fn] of [['meadow', buildMeadow], ['launch', buildLaunch], ['deck', buildDeck]] as const) {
      const t0 = performance.now(); fn(y, S);
      let n = 0, f = 0, bad = 0;
      for (const p of y.parts.values()) { n += p.near.triangles; f += p.far.triangles; for (const g of [p.near, p.far, p.sign]) for (let i = 0; i < g.count * 3; i++) if (!Number.isFinite(g.pos.a[i]!) || !Number.isFinite(g.nrm.a[i]!)) bad++; }
      console.log(v, name, n - n0, 'far total', f, 'bad', bad, Math.round(performance.now() - t0), 'ms'); n0 = n;
    }
  }
}
