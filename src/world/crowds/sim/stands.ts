/** Refills grandstands that trackside thinned before handing them over. */
import type { Vec3 } from '../../../core/math';
import type { CrowdGroup, CrowdSpot } from '../api';
import { hash01 } from './geom';

interface Row { points: readonly Vec3[]; heading: number; count: number; pose: string; seatHeight?: number }
export interface StandArea { id: string; kind: string; rows: readonly Row[] }

/** Fuller copy of a handed-over stand, or null when nothing is missing. */
export function refillStand(def: CrowdGroup, a: StandArea, max = 1100): CrowdGroup | null {
  if (a.kind !== 'stand') return null;
  const total = a.rows.reduce((n, r) => n + r.count, 0);
  const k = Math.min(0.8, max / Math.max(1, total));
  if (total * k <= (def.spots?.length ?? 0) * 1.15) return null;
  const spots: CrowdSpot[] = [];
  let n = 0;
  for (const r of a.rows) {
    const p = r.points[0], q = r.points[r.points.length - 1];
    if (!p || !q) continue;
    for (let i = 0; i < r.count; i++, n++) {
      if (hash01(n * 2654435761 + total) >= k) continue;
      const t = (i + 0.5) / r.count, up = r.pose !== 'sit' || hash01(n * 40503 + 7) < 0.12;
      spots.push({ pos: { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t }, heading: r.heading, pose: up ? 'cheer' : 'sit', seatHeight: up ? undefined : r.seatHeight ?? 0.42 });
    }
  }
  return { ...def, spots, count: spots.length };
}
