// Rooftop-only budget report: npm run headless -- src/world/buildings/kits/rooftops/stats.ts [count=60]
import { loadBuildingIndex } from '../../api';
import { emitBuilding } from '../../core/build';
import { distToRing, pointInPoly } from '../../core/geom';
import type { BuildCtx, RoofRegion } from '../../core/kit';
import { Sink } from '../../core/sink';
import type { Lod } from '../../core/types';
import { REGISTRY } from '../../registry';
import roofs, { trace } from './index';

export default async function main([count = '60', check = '--check']: string[]) {
  const idx = await loadBuildingIndex();
  const withRoof: string[] = [];
  for (const id of idx.allIds()) {
    const b = idx.resolved(id)!; let n = 0;
    emitBuilding(new Sink(), b, idx.layout(id)!, 1, { ...REGISTRY, roofs: { build() { n++; } } });
    if (n) withRoof.push(id);
  }
  const n = Math.min(withRoof.length, Number(count));
  const ids = Array.from({ length: n }, (_, i) => withRoof[Math.floor((i * withRoof.length) / n)]);
  const mix: Record<string, number> = {};
  trace.on = (_r, kind, style) => { const key = `${kind}/${style}`; mix[key] = (mix[key] ?? 0) + 1; };
  console.log(`${withRoof.length} buildings with roof decks, sampling ${n}`);
  for (const lod of [0, 1] as Lod[]) {
    let decks = 0, tris = 0, max = 0, ms = 0, mms = 0, maxId = '', slow = '', bad = 0, errs = 0, bmax = 0, bms = 0, bmms = 0;
    for (const id of ids) {
      const b = idx.resolved(id)!; let bt = 0, bm = 0;
      const wrap = { build(ctx: BuildCtx, r: RoofRegion) {
        const g = new Sink(b.src.c[0], b.src.c[1]); g.groundY = b.groundY;
        const c = { ...ctx, g, spec: () => 0 }, t0 = performance.now();
        try { roofs.build(c, r); } catch (e) { errs++; if (errs < 4) console.log(id, e); return; }
        const dt = performance.now() - t0; bt += g.triCount; bm += dt;
        if (!g.triCount) return;
        decks++; tris += g.triCount; ms += dt;
        if (g.triCount > max) { max = g.triCount; maxId = id; } if (dt > mms) { mms = dt; slow = id; }
        if (check !== '--check') return;
        const m = g.build();
        for (let i = 0; i < m.pos.length; i += 3) {
          const x = m.pos[i] + m.ox, y = m.pos[i + 1], z = m.pos[i + 2] + m.oz;
          const out = !Number.isFinite(x + y + z) || y < r.y - 0.05 || (!pointInPoly(x, z, r.poly, r.holes) && [r.poly, ...r.holes].every((q) => distToRing(x, z, q) > 0.01)) || r.blocked.some((q) => pointInPoly(x, z, q) && distToRing(x, z, q) > 0.01);
          if (out) { bad++; if (bad < 8) console.log('stray vertex', id, x.toFixed(1), (y - r.y).toFixed(2), z.toFixed(1)); break; }
        }
      } };
      emitBuilding(new Sink(), b, idx.layout(id)!, lod, { ...REGISTRY, roofs: wrap });
      bmax = Math.max(bmax, bt); bms += bm; bmms = Math.max(bmms, bm);
    }
    console.log(`LOD${lod}: ${decks} decks | per deck avg ${Math.round(tris / decks)} tris, max ${max} (${maxId}), avg ${(ms / decks).toFixed(2)} ms, max ${mms.toFixed(1)} ms (${slow}) | per building avg ${Math.round(tris / n)} tris, max ${bmax}, avg ${(bms / n).toFixed(2)} ms, max ${bmms.toFixed(1)} | stray ${bad}, errors ${errs}`);
  }
  console.log(Object.entries(mix).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v / 2}`).join(', '));
}
