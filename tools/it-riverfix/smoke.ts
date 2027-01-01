// Builds both riverfix variants headless and reports their size.
import def from '../../src/tracks/river-run/track';
import { trackOf } from '../../src/sim/track';
import { buildTrackside } from '../../src/world/trackside/build';
import { attachStunts } from '../../src/world/trackside/it/stunts';
import { VARIANTS, switches } from '../../src/world/trackside/it/riverfix/flag';
export default async function () {
  const g = globalThis as any;
  g.location = { search: '?it.riverfix=dev' }; g.window = g;
  const kit = buildTrackside(trackOf(def)!, { quality: 'medium', theme: 'river' });
  attachStunts(kit);
  for (const v of [null, ...VARIANTS]) {
    const r = switches.get('stunts')!(v);
    let bad = 0;
    kit.group.getObjectByName('trackside-stunts')!.traverse((o: any) => { if (!o.geometry) return; for (const k of ['position', 'normal']) for (const x of o.geometry.attributes[k].array) if (!Number.isFinite(x)) bad++; });
    console.log(v, JSON.stringify(r), 'bad', bad);
  }
}
