// node tools/eval/lib/node.mjs src/world/vegetation/species/hero-d-corridor/tools/pack.ts [workdir]
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { makeModel, triCount } from '../../../core/build';
import { modelPath, type PlantLod } from '../../../core/model';
import { packHero } from '../../../runtime/heroEncode';
import { TIERS } from '../index';

interface Part { atlas: string; n: number; ni: number; p: number; nrm: number; uv: number; tint: number; wind: number; i: number }

export default async function ([dir = '.cache/hero-d-corridor']: string[]) {
  const A = 'public/__cursor/assets/vegetation';
  for (const f of readdirSync(`${dir}/out`).filter((f) => f.endsWith('.json') && !f.startsWith('stats'))) {
    const h = JSON.parse(readFileSync(`${dir}/out/${f}`, 'utf8'));
    const raw = readFileSync(`${dir}/out/${f.replace('.json', '.bin')}`);
    const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
    const lods: PlantLod[] = h.lods.map((l: Part[]) => ({ parts: l.map((q) => ({ atlas: q.atlas, geometry: {
      vertexCount: q.n, position: new Float32Array(buf, q.p, q.n * 3), normal: new Float32Array(buf, q.nrm, q.n * 3), uv: new Float32Array(buf, q.uv, q.n * 2),
      tint: new Uint8Array(buf, q.tint, q.n * 4), wind: new Uint8Array(buf, q.wind, q.n * 4), index: new Uint32Array(buf, q.i, q.ni) } })) }));
    const tier = TIERS.find((t) => t.name === h.tier)!;
    const model = makeModel(h.species, h.variant, lods as unknown as [PlantLod, PlantLod, PlantLod], { sway: 0.25, branchSway: 0.1, clearHeight: h.clear });
    const bin = await packHero(model);
    mkdirSync(`${A}/models/${tier.dir}`, { recursive: true });
    writeFileSync(`${A}/${modelPath(h.species, h.variant, tier.dir)}`, bin);
    const s = { species: h.species, tier: h.tier, clear: h.clear, variant: h.variant, height: +model.height.toFixed(2), crown: +model.crown.toFixed(2), tris: model.lods.map(triCount), lods: h.stats, source: h.source, bytes: bin.length };
    writeFileSync(`${dir}/out/stats-${f}`, JSON.stringify(s));
    console.log(JSON.stringify({ ...s, lods: undefined }));
  }
}
