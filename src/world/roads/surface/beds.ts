// Outlines of the planted beds on the Fullerton stretch, traced from the generated surface.
import type { City } from '../kit/city';
import { acrossFullerton, alongFullerton, fullertonFit, fullertonX, fullertonZ } from '../kit/fullerton';
import { stretchSide } from '../kit/fullerton-sections';
import { model } from './footway';
import { F_ISLAND, F_MEDIAN, F_SOFT, type Piece } from './pieces';
import { MATS } from './verge';

export interface Bed {
  id: string;
  kind: 'verge' | 'median' | 'island';
  side: 'east' | 'west' | 'centre';
  surface: string;
  /** outline at soil level, [x, y, z] per point, closed implicitly */
  ring: number[][];
  /** centreline south to north */
  line: number[][];
  /** mean width across the corridor */
  width: number;
}

const U0 = -60, U1 = 262, V0 = -40, V1 = 40, DU = 1, DV = 0.1;
const r2 = (v: number) => Math.round(v * 100) / 100;
const cache = new WeakMap<City, Bed[]>();

interface Run { kind: Bed['kind']; surface: string; rows: [number, number, number, number][] }

const kindOf = (p: Piece | null): Bed['kind'] | null => (!p || p.road || !(p.f & F_SOFT) ? null : p.f & F_ISLAND ? 'island' : p.f & F_MEDIAN ? 'median' : 'verge');

/** Every kerbside bed, median and planted island along the stretch, scanned across the corridor. */
export function fullertonBeds(city: City): Bed[] {
  let out = cache.get(city);
  if (out) return out;
  cache.set(city, (out = []));
  if (!fullertonFit(city.data)) return out;
  const mod = model(city), runs: Run[] = [];
  let open: Run[] = [];
  const probe = (u: number, v: number) => { const x = fullertonX(u, v), z = fullertonZ(u, v); return city.buildingAt(x, z) ? null : mod.at(x, z); };
  for (let u = U0; u <= U1; u += DU) {
    const next: Run[] = [];
    let start = NaN, kind: Bed['kind'] | null = null, first: Piece | null = null;
    for (let i = 0; V0 + i * DV <= V1 + 1e-6; i++) {
      const v = V0 + i * DV, p = probe(u, v), k = kindOf(p);
      if (k === kind) continue;
      if (kind && v - start >= 0.6) {
        const mid = (start + v) / 2, x = fullertonX(u, mid), z = fullertonZ(u, mid), y = mod.pieceY(probe(u, mid) ?? first!, x, z);
        let r = open.find((q) => q.kind === kind && !next.includes(q) && Math.min(q.rows[q.rows.length - 1][2], v) - Math.max(q.rows[q.rows.length - 1][1], start) > 0.3);
        if (!r) runs.push((r = { kind, surface: MATS[first!.mat], rows: [] }));
        r.rows.push([u, start, v, y]);
        next.push(r);
      }
      kind = k; start = v; first = p;
    }
    open = next;
  }
  const count: Record<string, number> = {};
  for (const r of runs) {
    if (r.rows.length < 4) continue;
    const rows = r.rows.filter((_, i) => i % 3 === 0 || i === r.rows.length - 1 || Math.abs(r.rows[i][2] - r.rows[i][1] - (r.rows[i - 1][2] - r.rows[i - 1][1])) > 0.6);
    const mid = r.rows[r.rows.length >> 1], x = fullertonX(mid[0], mid[1]), z = fullertonZ(mid[0], mid[1]), p = probe(mid[0], (mid[1] + mid[2]) / 2);
    const e = p && p.edge >= 0 ? city.data.edges[p.edge] : null, s = e ? stretchSide(e) : null;
    const side: Bed['side'] = r.kind === 'median' ? (s === 'slip' || acrossFullerton(x, z) < -8 ? 'west' : 'centre') : s === 'west' || s === 'slip' || acrossFullerton(x, z) < 2 ? 'west' : 'east';
    const key = `${side}-${r.kind}`, n = (count[key] = (count[key] ?? 0) + 1);
    const W = (u: number, v: number, y: number) => [r2(fullertonX(u, v)), r2(y), r2(fullertonZ(u, v))];
    out.push({
      id: `${key}-${n}`, kind: r.kind, side, surface: r.surface,
      ring: [...rows.map(([u, a, , y]) => W(u, a, y)), ...rows.slice().reverse().map(([u, , b, y]) => W(u, b, y))],
      line: rows.map(([u, a, b, y]) => W(u, (a + b) / 2, y)),
      width: r2(r.rows.reduce((t, q) => t + q[2] - q[1], 0) / r.rows.length),
    });
  }
  return out.sort((a, b) => alongFullerton(a.line[0][0], a.line[0][2]) - alongFullerton(b.line[0][0], b.line[0][2]));
}
