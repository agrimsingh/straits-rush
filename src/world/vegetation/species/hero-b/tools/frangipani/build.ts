// Builds the rebuilt frangipani. Usage: npm run headless -- <this file> <assetdir> [metrics.json]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { boundsOf, makeModel, triCount } from '../../../../core/build';
import { SPECIES, type SpeciesId } from '../../../../core/catalog';
import { modelPath, type PlantLod, type PlantModel } from '../../../../core/model';
import { packHero } from '../../../../runtime/heroEncode';
import { FRANGI_BARK, FRANGI_LEAVES } from '../../index';
import { frangiLod, growFrangipani } from './frangipani';
import type { Man } from './kit';

/** Bring every level onto the catalog size with one transform. */
function fit(lods: PlantLod[], H: number, C: number) {
  const { min, max } = boundsOf(lods[0]), s = C / ((max[0] - min[0] + max[2] - min[2]) / 2), sy = H / max[1];
  for (const l of lods) for (const { geometry: { position: p } } of l.parts) for (let i = 0; i < p.length; i += 3) { p[i] *= s; p[i + 1] *= sy; p[i + 2] *= s; }
  return [s, sy];
}

export default async function main(args: string[]) {
  const dir = args[0] ?? 'public/__cursor/assets/vegetation';
  const load = (id: string) => JSON.parse(readFileSync(`${dir}/atlas/${id}.json`, 'utf8')) as Man;
  const leaves = load(FRANGI_LEAVES), bark = load(FRANGI_BARK), out: Record<string, unknown[]> = {};
  for (const id of ['frangipani'] as SpeciesId[]) {
    const list: unknown[] = (out[id] = []);
    mkdirSync(`${dir}/models`, { recursive: true });
    for (let v = 0; v < SPECIES[id].variants; v++) {
      const t0 = performance.now(), G = growFrangipani(v);
      const make = (l: number, a: number) => frangiLod(G, l, leaves, bark, a);
      const first = make(0, 0), all = [first, ...[1, 2, 3].map((l) => make(l, first.area))], lods = all.map((a) => a.lod);
      const [s, sy] = fit(lods, SPECIES[id].height * [1, 1.03, 0.97][v], SPECIES[id].crown * [1.08, 1.05, 1.09][v]);
      const model = makeModel(id, v, lods as unknown as PlantModel['lods'], { sway: 0.08, branchSway: 0.06, clearHeight: +(2 * sy).toFixed(2) });
      const bin = await packHero(model);
      writeFileSync(`${dir}/${modelPath(id, v)}`, bin);
      const foot = Math.PI * (model.crown / 2) ** 2;
      const stats = { variant: v, tris: model.lods.map(triCount), lods: all.map((a) => ({ leafArea: Math.round(a.area * s * s), lai: +((a.area * s * s) / foot).toFixed(2) })),
        height: +model.height.toFixed(2), crown: +model.crown.toFixed(2), fit: [+s.toFixed(2), +sy.toFixed(2)], bytes: bin.length, offlineBuildMs: Math.round(performance.now() - t0) };
      console.log(id, JSON.stringify(stats)); list.push(stats);
    }
  }
  if (args[1]) writeFileSync(args[1], JSON.stringify(out, null, 1));
}
