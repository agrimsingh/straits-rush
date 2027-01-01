// Builds both riverfix2 looks headless and reports their size and clearance.
import def from '../../src/tracks/river-run/track';
import { trackOf } from '../../src/sim/track';
import { buildTrackside } from '../../src/world/trackside/build';
import { attachStunts } from '../../src/world/trackside/it/stunts';
import { stuntShader } from '../../src/world/trackside/it/stunts/shader';
import { LOOKS, lookSwitches } from '../../src/world/trackside/it/riverfix2/flag';
import { buildQuay } from '../../src/world/trackside/it/riverfix2/quay';
import { riverShader } from '../../src/world/trackside/it/riverfix2/shader';
export default async function () {
  const g = globalThis as any;
  g.location = { search: '?it.riverfix2=dev' }; g.window = g;
  const src = stuntShader('void main() { vec4 mac2f = vec4(0.5); if (emode > 0) { } vec3 Vv = normalize(vViewPosition); }');
  if (riverShader(src) === src) throw new Error('shader splice failed');
  const t = trackOf(def)!, kit = buildTrackside(t, { quality: 'medium', theme: 'river' });
  attachStunts(kit);
  for (const v of [null, ...LOOKS]) {
    const r = lookSwitches.get('stunts')!(v);
    let bad = 0;
    kit.group.getObjectByName('trackside-stunts')!.traverse((o: any) => { if (!o.geometry) return; for (const k of ['position', 'normal']) for (const x of o.geometry.attributes[k].array) if (!Number.isFinite(x)) bad++; });
    console.log(v, JSON.stringify(r), 'bad', bad);
    if (!v) continue;
    const Q = buildQuay(v), P = Q.near.pos.a;
    let min = 99, nan = 0;
    for (let i = 0; i < Q.near.count; i += 5) { const d = t.locate(P[i * 3]!, 1, P[i * 3 + 2]!).outside; if (!Number.isFinite(d)) nan++; min = Math.min(min, d); }
    const boats = Q.boats.map((b) => Math.min(...[-7, 0, 7].flatMap((a) => [-2, 2].map((c) => t.locate(b.x + Math.sin(b.heading) * a + Math.cos(b.heading) * c, 1, b.z + Math.cos(b.heading) * a - Math.sin(b.heading) * c).outside))).toFixed(1));
    console.log(' quay', Q.near.triangles, Q.far.triangles, 'people', Q.people.length, 'clear', min.toFixed(1), 'boats', boats.join(' '), 'nan', nan);
  }
}
