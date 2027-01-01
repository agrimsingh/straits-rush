// Budget and robustness check: npm run headless -- src/world/buildings/tools/bench.ts [kit|all] [count=60] [--list]
import { loadBuildingIndex } from '../api';
import { buildErrors, buildTile } from '../core/build';
import type { Lod } from '../core/types';
import { KITS, REGISTRY } from '../registry';

export default async function main([kit = 'all', count = '60', flag]: string[]) {
  const idx = await loadBuildingIndex();
  if (kit === 'kits') { for (const k of Object.values(KITS)) console.log(k.id, JSON.stringify({ styles: k.styles, knobs: k.knobs ?? {} }));
  if (REGISTRY.roofs.knobs) console.log('rooftops', JSON.stringify({ knobs: REGISTRY.roofs.knobs }));
  if (REGISTRY.fronts.knobs) console.log('storefronts', JSON.stringify({ knobs: REGISTRY.fronts.knobs }));
  return; }
  const hist: Record<string, number> = {}; const ids: string[] = [];
  for (const id of idx.allIds()) { const b = idx.resolved(id)!; hist[b.p.kit] = (hist[b.p.kit] ?? 0) + 1; if (kit === 'all' || b.p.kit === kit || b.parts.some((p) => p.p.kit === kit)) ids.push(id); }
  console.log(hist);
  const n = Math.min(ids.length, Number(count));
  const pick = Array.from({ length: n }, (_, i) => ids[Math.floor((i * ids.length) / n)]);
  if (flag === '--list') for (const id of pick) { const i = idx.getBuilding(id)!; console.log(id, i.style, i.district, i.height.toFixed(0), i.centroid.map(Math.round).join(','), i.name ?? ''); }
  for (const lod of [0, 1, 2] as Lod[]) {
    let tot = 0, max = 0, maxId = '', ms = 0, mms = 0, nan = 0, fac = 0;
    for (const id of pick) {
      const b = idx.resolved(id)!, layout = idx.layout(id)!, t0 = performance.now();
      const d = buildTile([{ b, layout }], lod, b.src.c[0], b.src.c[1], REGISTRY);
      const dt = performance.now() - t0; ms += dt; mms = Math.max(mms, dt); tot += d.tris; fac = Math.max(fac, d.facades.length / 48);
      if (d.tris > max) { max = d.tris; maxId = id; }
      if (d.pos.some((v) => !Number.isFinite(v))) { nan++; console.log('NaN in', id); }
    }
    console.log(`LOD${lod}: avg ${Math.round(tot / n)} tris, max ${max} (${maxId}), avg ${(ms / n).toFixed(2)} ms, max ${mms.toFixed(1)} ms, max facades ${fac}, nan ${nan}`);
  }
  for (const e of buildErrors.slice(0, 5)) console.log('ERROR', e.id, e.kit, e.error);
  if (buildErrors.length) throw new Error(`${buildErrors.length} build errors`);
}
