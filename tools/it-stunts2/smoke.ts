import { trackOf } from '../../src/sim/track';
import a from '../../src/tracks/supertree-loop/track';
import b from '../../src/tracks/marina-night/track';
import c from '../../src/tracks/skyline-glide/track';
import { buildTrackside } from '../../src/world/trackside/build';
import { attachModules } from '../../src/world/trackside/it/stunts2';
export default async function () {
  const g = globalThis as any;
  g.location = { search: '?it.stunts2=dev' }; g.window = g;
  for (const def of [a, b, c]) {
    const kit = buildTrackside(trackOf(def)!, { quality: 'medium' });
    attachModules(kit);
    for (const v of ['0', 'event', 'civic']) {
      const t = performance.now(); const r = g.__stunts2.show(v);
      let bad = 0;
      kit.group.getObjectByName('trackside-stunts2')!.traverse((o: any) => { if (!o.geometry) return; for (const k of ['position', 'normal', 'aUv', 'aLit']) for (const x of o.geometry.attributes[k].array) if (!Number.isFinite(x)) bad++; });
      console.log(def.id, JSON.stringify(r), Math.round(performance.now() - t), 'ms bad', bad);
    }
  }
}
