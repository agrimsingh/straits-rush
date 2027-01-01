// npm run headless -- tools/vehicles/karts/inspect.ts <kart id>
// Prints per-LOD triangle counts, build time, a breakdown by part tag and fit intrusions.
import * as kit from '../../../src/vehicles/karts/kit';

const id = process.argv.slice(1).find((a, i, all) => i > 0 && all[i - 1].endsWith('inspect.ts')) ?? 'quayside';
const specs = import.meta.glob<Record<string, any>>('../../../src/vehicles/karts/*/*.ts');

let spec: any = null;
for (const [k, load] of Object.entries(specs)) {
  if (!k.includes(`/karts/${id}/`) || k.endsWith('.model.ts')) continue;
  for (const v of Object.values(await load())) if (v && v.id === id && typeof v.body === 'function') spec = v;
}
if (!spec) throw new Error(`no exported KartSpec '${id}' in src/vehicles/karts/${id}/`);
for (const lod of [0, 1, 2] as const) {
  const t0 = performance.now();
  const b = kit.generateParts(spec, lod);
  const t1 = performance.now();
  kit.packParts(b, spec);
  const tags: Record<string, number> = {};
  for (const r of b.recs) tags[r.o.tag ?? '?'] = (tags[r.o.tag ?? '?'] ?? 0) + r.geo.triangles;
  console.log(`LOD${lod}: ${b.triangles}/${kit.KART_BUDGET.triangles[lod]} tris, build ${Math.round(t1 - t0)} ms, ao+pack ${Math.round(performance.now() - t1)} ms`, tags);
  if (lod === 0) console.log('fit intrusions:', kit.checkFit(b));
}
// Finer LOD 0 used by the focused kart on high and ultra.
for (const h of [2, 3]) {
  const t0 = performance.now(), b = kit.generateParts(spec, 0, undefined, undefined, h), p = kit.packParts(b, spec, h);
  console.log(`hero L${h}: ${(p.opaque.index.length + (p.glass?.index.length ?? 0)) / 3}/${kit.HERO_DETAIL.triangles[h]} tris, ${Math.round(performance.now() - t0)} ms`);
}
export default () => 0;
