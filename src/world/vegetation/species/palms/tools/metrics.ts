// npm run headless -- src/world/vegetation/species/palms/tools/metrics.ts [out.json]
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { triCount } from '../../../core/build';
import { SPECIES, TRI_BUDGET } from '../../../core/catalog';
import type { AtlasManifest, PlantLod } from '../../../core/model';
import { species } from '../index';
import { LEAVES } from '../cells';

type Man = AtlasManifest & { cellStats?: Record<string, { cover: number; mean: number[] }> };
const dir = 'public/__cursor/assets/vegetation/atlas/palms/';

/** Coverage-weighted foliage area and mean colour of a LOD. */
function foliage(l: PlantLod, m: Man) {
  const g = l.parts.find((p) => p.atlas === LEAVES)!.geometry;
  const cells = Object.entries(m.cells);
  const find = (u: number, v: number) => cells.find(([, c]) => u >= c.rect[0] - 1e-4 && u <= c.rect[2] + 1e-4 && v >= c.rect[1] - 1e-4 && v <= c.rect[3] + 1e-4)?.[0];
  let area = 0, raw = 0; const col = [0, 0, 0];
  for (let i = 0; i < g.index.length; i += 3) {
    const [a, b, c] = [g.index[i], g.index[i + 1], g.index[i + 2]], P = g.position;
    const e = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]], f = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    const ar = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2;
    const n = find((g.uv[a * 2] + g.uv[b * 2] + g.uv[c * 2]) / 3, (g.uv[a * 2 + 1] + g.uv[b * 2 + 1] + g.uv[c * 2 + 1]) / 3);
    const st = n ? m.cellStats![n] : { cover: 0.5, mean: [0, 0, 0] };
    raw += ar; area += ar * st.cover;
    for (let k = 0; k < 3; k++) col[k] += ar * st.cover * st.mean[k] * ((g.tint[a * 4 + k] + g.tint[b * 4 + k] + g.tint[c * 4 + k]) / 3 / 127.5);
  }
  return { leafArea: +area.toFixed(1), cardArea: +raw.toFixed(1), mean: col.map((x) => +(x / area).toFixed(4)) };
}

export default function main(args: string[]) {
  const M: Record<string, Man> = {};
  for (const n of ['bark', 'leaves']) M[`palms/${n}`] = JSON.parse(readFileSync(`${dir}${n}.json`, 'utf8'));
  const out: Record<string, unknown[]> = {};
  for (const s of species) {
    const info = SPECIES[s.id], B = TRI_BUDGET[info.kind];
    out[s.id] = [];
    for (let v = 0; v < s.variantCount; v++) {
      s.build(v, (a) => M[a]);
      const t0 = performance.now(), m = s.build(v, (a) => M[a]), ms = performance.now() - t0;
      const tris = m.lods.map(triCount), wood = m.lods.map((l) => l.parts[0].geometry.index.length / 3), fol = m.lods.map((l) => foliage(l, M[LEAVES]));
      out[s.id].push({ variant: v, tris, budget: B, buildMs: +ms.toFixed(1), height: +m.height.toFixed(2), crown: +m.crown.toFixed(2), foliage: fol });
      console.log(`${s.id}#${v} tris ${tris.join('/')} ${tris.some((t, i) => t > B[i]) ? 'OVER' : ''} wood ${wood.join('/')} ${ms.toFixed(0)}ms H ${m.height.toFixed(1)}/${info.height} C ${m.crown.toFixed(1)}/${info.crown} x ${(m.max[0] - m.min[0]).toFixed(1)} area ${fol.map((f) => f.leafArea).join('/')} raw ${fol[0].cardArea} g ${fol.map((f) => f.mean[1]).join('/')} r ${fol.map((f) => f.mean[0]).join('/')}`);
    }
  }
  const mb = readdirSync(dir).reduce((a, f) => a + statSync(dir + f).size, 0) / 1e6;
  console.log('assetMB', mb.toFixed(2));
  if (args[0]) writeFileSync(args[0], JSON.stringify({ assetMB: +mb.toFixed(2), modelsMB: 0, geometry: 'runtime generated', species: out }, null, 1));
}
