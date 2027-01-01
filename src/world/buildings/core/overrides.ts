import { yieldToHand } from './calib';
import type { Override, OverrideFile, SrcBuilding } from './types';

export function collectOverrides(files: OverrideFile[], list: SrcBuilding[]): Map<string, Override> {
  files = yieldToHand(files, list);
  const out = new Map<string, Override>();
  const ids = new Set(list.map((b) => b.id));
  const sites = new Map<string, Override>();
  for (const f of [...files].sort((a, b) => a.group.localeCompare(b.group))) for (const k in f.sites ?? {}) sites.set(k, f.sites![k]);
  if (sites.size) for (const b of list) { const s = b.site && sites.get(b.site); if (s) out.set(b.id, s); }
  const orphans: Override[] = [];
  const sorted = [...files].sort((a, b) => a.group.localeCompare(b.group));
  const put = (id: string, o: Override) => { const prev = out.get(id); out.set(id, prev ? { ...prev, ...o } : o); };
  for (const f of sorted) for (const id in f.buildings) { const o = f.buildings[id]; if (ids.has(id)) put(id, o); else if (o.at) orphans.push(o); }
  for (const o of orphans) {
    let best: SrcBuilding | null = null, bd = 6;
    for (const b of list) { const d = Math.hypot(b.c[0] - o.at![0], b.c[1] - o.at![1]); if (d < bd && !out.has(b.id)) { bd = d; best = b; } }
    if (best) put(best.id, o);
  }
  return out;
}
