// npm run headless -- src/world/vegetation/species/understory/tools/metrics.ts [out.json]
import { writeFileSync } from 'node:fs';
import { boundsOf, triCount } from '../../../core/build';
import { SPECIES, TRI_BUDGET } from '../../../core/catalog';
import { species } from '../index';
import { FALLBACK } from '../kit';

export default function main(args: string[]) {
  const out: Record<string, unknown> = {};
  for (const d of species) {
    const info = SPECIES[d.id], rows = [];
    for (let v = 0; v < d.variantCount; v++) {
      const t = performance.now(), m = d.build(v, () => FALLBACK), ms = performance.now() - t;
      const tris = m.lods.map(triCount);
      const b2 = boundsOf(m.lods[2]);
      const over = tris.some((n, i) => n > TRI_BUDGET[info.kind][i]);
      rows.push({ variant: v, tris, buildMs: +ms.toFixed(1), height: +m.height.toFixed(2), crown: +m.crown.toFixed(2) });
      console.log(`${d.id}-${v}`.padEnd(24), tris.join('/').padEnd(14), over ? 'OVER' : '    ', ms.toFixed(0).padStart(4) + 'ms', `h ${m.height.toFixed(2)}/${info.height} c ${m.crown.toFixed(2)}/${info.crown}`, `x ${(m.max[0] - m.min[0]).toFixed(2)} lod2x ${(b2.max[0] - b2.min[0]).toFixed(2)}`);
    }
    out[d.id] = rows;
  }
  if (args[0]) writeFileSync(args[0], JSON.stringify(out, null, 1));
}
