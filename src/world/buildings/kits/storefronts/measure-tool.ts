// Per-frontage budgets: npm run headless -- src/world/buildings/kits/storefronts/measure-tool.ts [count|all|ids.json] [out.json] [quality 0.5|0.8|1|1.2]
import { readFileSync, writeFileSync } from 'node:fs';
import { loadBuildingIndex } from '../../api';
import { buildErrors, emitBuilding } from '../../core/build';
import type { StorefrontLayer } from '../../core/kit';
import { Sink } from '../../core/sink';
import type { Lod } from '../../core/types';
import { REGISTRY } from '../../registry';
import layer, { describeFront } from './index';

export default async function main([count = '200', out, quality = '0.8']: string[]) {
  const idx = await loadBuildingIndex();
  const ids = [...idx.allIds()].filter((id) => idx.layout(id)!.frontages.length > 0);
  // half named, half any, spread over the city
  const named = ids.filter((id) => idx.layout(id)!.frontages.some((f) => f.name && f.kind !== 'lobby'));
  const n = count === 'all' ? ids.length : Number(count);
  const listed: string[] | null = count.endsWith('.json') ? JSON.parse(readFileSync(count, 'utf8')).map((v: { id: string } | string) => (typeof v === 'string' ? v : v.id)).filter((id: string) => idx.resolved(id) && idx.layout(id)!.frontages.length) : null;
  const take = (a: string[], k: number) => Array.from({ length: Math.min(k, a.length) }, (_, i) => a[Math.floor((i * a.length) / Math.min(k, a.length))]);
  const pick = listed ?? (count === 'all' ? ids : [...new Set([...take(named, n / 2), ...take(ids, n / 2)])]);

  let tally: Record<string, { n: number; t: number; max: number }>;
  const bump = (k: string, v = 1) => (totals[k] = (totals[k] ?? 0) + v);
  const totals: Record<string, number> = {};
  let stats: number[], ms: number;
  const probe: StorefrontLayer = {
    keepMid: layer.keepMid,
    begin: (c) => { const s = performance.now(); layer.begin!(c); ms += performance.now() - s; },
    build(c, f, fr, part) {
      const t0 = c.g.triCount, s = performance.now();
      layer.build(c, f, fr, part);
      ms += performance.now() - s;
      const t = c.g.triCount - t0; stats.push(t);
      const L = describeFront(c, f, part), e = (tally[L.type] ??= { n: 0, t: 0, max: 0 });
      e.n++; e.t += t; e.max = Math.max(e.max, t);
      if (c.lod === 0) {
        bump('fronts');
        if (f.name && f.kind !== 'lobby') { bump('named'); bump('src:' + f.nameSource); }
        if (L.copy?.lang) bump(`${L.copy.generic ? (f.name ? 'generic' : 'unnamed') : 'recorded'}:${L.copy.lang}`);
        bump('scheme:' + L.scheme);
        if (L.copy) bump('signed');
        if (L.on) bump('lit');
        if (L.urban) bump('urban');
        if (L.bare && L.copy) bump('bareLetters');
        if (L.type === 'office' && f.kind === 'shop') bump('addedLobbies');
      }
    },
  };
  const reg = { ...REGISTRY, fronts: probe };
  const report: Record<string, unknown> = { buildings: pick.length, quality: Number(quality) };
  for (const lod of [0, 1] as Lod[]) {
    stats = []; ms = 0; tally = {};
    let nan = 0, maxB = 0, maxMs = 0, signs = 0;
    for (const id of pick) {
      const b = idx.resolved(id)!, g = new Sink(b.src.c[0], b.src.c[1]), k = stats.length, m0 = ms;
      g.quality = Number(quality);
      emitBuilding(g, b, idx.layout(id)!, lod, reg, Number(quality));
      const d = g.build(); signs += d.texts.length;
      if (d.pos.some((v) => !Number.isFinite(v)) || d.facades.some((v) => !Number.isFinite(v))) nan++;
      maxMs = Math.max(maxMs, ms - m0); maxB = Math.max(maxB, stats.slice(k).reduce((a, v) => a + v, 0));
    }
    const sum = stats.reduce((a, v) => a + v, 0), sorted = stats.slice().sort((a, b) => a - b);
    report['lod' + lod] = {
      fronts: stats.length, avgTris: +(sum / Math.max(1, stats.length)).toFixed(1), p95Tris: sorted[Math.floor(sorted.length * 0.95)], maxTris: sorted[sorted.length - 1],
      avgTrisPerBuilding: Math.round(sum / pick.length), maxTrisPerBuilding: maxB, avgMs: +(ms / Math.max(1, stats.length)).toFixed(4), msPerBuilding: +(ms / pick.length).toFixed(3), maxMsPerBuilding: +maxMs.toFixed(2), signs, nan,
      byType: Object.fromEntries(Object.entries(tally).map(([k, e]) => [k, { n: e.n, avg: Math.round(e.t / e.n), max: e.max }])),
    };
  }
  report.totals = totals; report.errors = buildErrors.slice(0, 5);
  console.log(JSON.stringify(report, null, 1));
  if (out) writeFileSync(out, JSON.stringify(report, null, 1));
}
