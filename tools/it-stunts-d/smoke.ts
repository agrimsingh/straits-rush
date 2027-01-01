// Builds every variant headless and checks that the stock objects are found and hidden.
import { trackOf } from '../../src/sim/track';
import a from '../../src/tracks/river-run/track';
import b from '../../src/tracks/skyline-glide/track';
import c from '../../src/tracks/chinatown-sprint/track';
import d from '../../src/tracks/marina-night/track';
import e from '../../src/tracks/supertree-loop/track';
import { buildTrackside } from '../../src/world/trackside/build';
import { attachBuilt } from '../../src/world/trackside/it/stunts-d';

export default async function () {
  const g = globalThis as any;
  g.location = { search: '?it.stunts-d=dev' }; g.window = g;
  const gone = (kit: any) => { let n = 0; kit.group.traverse((o: any) => { const I = o.geometry?.index?.array; if (I && o.name.startsWith('trackside')) for (let i = 0; i < I.length; i += 3) if (I[i] === I[i + 1]) n++; }); return n; };
  for (const def of [d, a, b, c, e]) {
    const kit = buildTrackside(trackOf(def)!, { quality: 'medium', scanned: true, streamNow: true });
    attachBuilt(kit);
    const t = trackOf(def)!, r = t.data.rails.find((x) => x.path === 0 && x.s0 < 1000) ?? t.data.rails[0]!, p = r.points[5]!;
    kit.update(0.016, p, 0);
    const before = gone(kit);
    for (const v of ['steel', 'works', '0']) {
      const t0 = performance.now(), res = g.__stuntsD.show(v);
      let bad = 0;
      g.__stuntsD.root.traverse((o: any) => { if (!o.geometry) return; for (const k of ['position', 'normal', 'aUv']) for (const x of o.geometry.attributes[k].array) if (!Number.isFinite(x)) bad++; });
      console.log(def.id, JSON.stringify(res), Math.round(performance.now() - t0), 'ms bad', bad, 'hidden', gone(kit) - before);
    }
    kit.dispose();
  }
}
