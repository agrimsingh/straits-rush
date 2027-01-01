// Builds every wall ride variant on chinatown-sprint without a browser.
import { trackOf } from '../../src/sim/track';
import c from '../../src/tracks/chinatown-sprint/track';
import { buildTrackside } from '../../src/world/trackside/build';
import { attachStunts } from '../../src/world/trackside/it/stunts';
import { stuntShader } from '../../src/world/trackside/it/stunts/shader';
import { fixShader } from '../../src/world/trackside/it/wallfix/shader';
export default async function () {
  const g = globalThis as any;
  g.location = { search: '?it.wallfix=dev' }; g.window = g;
  const src = stuntShader('void main() { vec4 mac2f = vec4(0.5); if (emode > 0) { } vec3 Vv = normalize(vViewPosition); }');
  if (fixShader(src) === src) throw new Error('shader splice failed');
  const kit = buildTrackside(trackOf(c)!, { quality: 'medium' });
  attachStunts(kit);
  for (const v of ['0', 'hoard', 'precast', 'earlier']) {
    const r = g.__stunts.show(v);
    let bad = 0;
    kit.group.getObjectByName('trackside-stunts')!.traverse((o: any) => { if (!o.geometry) return; for (const k of ['position', 'normal']) for (const x of o.geometry.attributes[k].array) if (!Number.isFinite(x)) bad++; });
    console.log(JSON.stringify(r), 'bad', bad);
  }
}
