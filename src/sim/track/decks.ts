// Duck-typed readers for road deck heights published by other teams.
import type { DeckHeightFn } from './terrain';

type Any = any;
const num = (v: Any): number | null => {
  const y = typeof v === 'number' ? v : v?.y ?? v?.height;
  return typeof y === 'number' && Number.isFinite(y) ? y : null;
};

/** Accepts `deckHeight(x, z, yHint)` / `deckAt` / `roadHeightAt`, or a roads City with nearEdges() and at(). */
export function deckReader(svc: Any): DeckHeightFn | undefined {
  if (!svc) return undefined;
  for (const name of ['deckHeight', 'deckHeightAt', 'deckAt', 'roadHeightAt', 'roadHeight'])
    if (typeof svc[name] === 'function') return (x, z, y) => num(svc[name](x, z, y));
  const city = typeof svc.nearEdges === 'function' ? svc : svc.city;
  if (city && typeof city.nearEdges === 'function' && typeof city.at === 'function') {
    return (x, z, y, dx, dz) => {
      let best: number | null = null, cost = Infinity;
      for (const h of city.nearEdges(x, z, 16)) {
        const e = h.edge;
        if (e.grade === 'tunnel' || e.grade === 'trench') continue;
        if (h.dist > e.width / 2 + 3) continue;
        const f = city.at(e.id, h.s);
        const align = Math.abs(f.dx * dx + f.dz * dz);
        if (align < 0.8) continue;
        // Prefer the deck nearest the expected height.
        const c = Math.abs(h.y - y) * 2 + h.dist * 0.3;
        if (c < cost) { cost = c; best = num(h.y); }
      }
      return best;
    };
  }
  return undefined;
}
