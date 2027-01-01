import { trackOf } from '../../src/sim/track';
import a from '../../src/tracks/river-run/track';
import b from '../../src/tracks/skyline-glide/track';
import c from '../../src/tracks/chinatown-sprint/track';
import { buildTrackside } from '../../src/world/trackside/build';
import { attachStunts } from '../../src/world/trackside/it/stunts';
export default async function () {
  const g = globalThis as any;
  g.location = { search: '?it.stunts=dev' }; g.window = g;
  for (const def of [a, b, c]) {
    const kit = buildTrackside(trackOf(def)!, { quality: 'medium' });
    attachStunts(kit);
    console.log(def.id, JSON.stringify(kit.stats.placed), Object.keys(kit.layers));
    for (const v of ['0', 'timber', 'marine']) {
      const t = performance.now(); const r = g.__stunts.show(v);
      let bad = 0, max = 0;
      kit.group.getObjectByName('trackside-stunts')!.traverse((o: any) => { if (!o.geometry) return; const A = o.geometry.attributes.position.array; for (const x of A) if (!Number.isFinite(x)) bad++; for (const x of o.geometry.attributes.normal.array) if (!Number.isFinite(x)) bad++; max = Math.max(max, o.geometry.index.count / 3); });
      console.log(JSON.stringify(r), Math.round(performance.now() - t), 'ms bad', bad, 'max', max);
    }
  }
}
