// node tools/eval/lib/node.mjs src/world/vegetation/species/hero-grown/tools/pack.ts WORK [OUT]
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { makeModel } from '../../../core/build';
import { modelPath, type PlantLod } from '../../../core/model';
import { packHero } from '../../../runtime/heroEncode';
import { DIR } from '../index';

interface Part { atlas: string; n: number; ni: number; p: number; nrm: number; uv: number; tint: number; wind: number; i: number }

export default async function ([dir, out = 'public/__cursor/assets/vegetation']: string[]) {
  mkdirSync(`${out}/models/${DIR}`, { recursive: true });
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const h = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
    const raw = readFileSync(`${dir}/${f.replace('.json', '.bin')}`);
    const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
    const lods: PlantLod[] = h.lods.map((l: Part[]) => ({ parts: l.map((q) => ({ atlas: q.atlas, geometry: {
      vertexCount: q.n, position: new Float32Array(buf, q.p, q.n * 3), normal: new Float32Array(buf, q.nrm, q.n * 3), uv: new Float32Array(buf, q.uv, q.n * 2),
      tint: new Uint8Array(buf, q.tint, q.n * 4), wind: new Uint8Array(buf, q.wind, q.n * 4), index: new Uint32Array(buf, q.i, q.ni) } })) }));
    const model = makeModel(h.species, h.variant, lods as unknown as [PlantLod, PlantLod, PlantLod], { sway: 0.22, branchSway: 0.08, clearHeight: +h.clear.toFixed(2) });
    writeFileSync(`${out}/${modelPath(h.species, h.variant, DIR)}`, await packHero(model));
  }
}
