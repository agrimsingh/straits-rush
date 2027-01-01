// Builds every variant headless and checks that the stock objects are found and hidden.
import { trackOf } from '../../src/sim/track';
import a from '../../src/tracks/river-run/track';
import b from '../../src/tracks/skyline-glide/track';
import c from '../../src/tracks/chinatown-sprint/track';
import d from '../../src/tracks/marina-night/track';
import { buildTrackside } from '../../src/world/trackside/build';
import { attachMore } from '../../src/world/trackside/it/stunts-d2';
import { VARIANTS } from '../../src/world/trackside/it/stunts-d2/flag';

export default async function () {
  const g = globalThis as any;
  g.location = { search: '?it.stunts-d2=dev' }; g.window = g;
  const gone = (kit: any) => { let n = 0; kit.group.traverse((o: any) => { const I = o.geometry?.index?.array; if (I && o.name.startsWith('trackside')) for (let i = 0; i < I.length; i += 3) if (I[i] === I[i + 1]) n++; }); return n; };
  for (const [def, theme] of [[d, 'night-circuit'], [a, 'river'], [b, 'skyline'], [c, 'heritage']] as const) {
    const t = trackOf(def)!;
    const kit = buildTrackside(t, { quality: 'medium', scanned: true, streamNow: true, theme });
    attachMore(kit);
    kit.update(0.016, t.data.paths[0]!.samples[0]!.pos, 0);
    const before = gone(kit);
    for (const v of [...VARIANTS, '0']) {
      const t0 = performance.now(), res = g.__stuntsD2.show(v);
      let bad = 0;
      g.__stuntsD2.root.traverse((o: any) => { if (!o.geometry) return; for (const k of ['position', 'normal', 'aUv']) for (const x of o.geometry.attributes[k].array) if (!Number.isFinite(x)) bad++; });
      console.log(def.id, JSON.stringify(res), Math.round(performance.now() - t0), 'ms bad', bad, 'hidden', gone(kit) - before);
    }
    console.log(' ', g.__stuntsD2.items().join(' '));
    kit.dispose();
  }
}
