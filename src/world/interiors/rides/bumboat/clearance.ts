/** Decides when ambient boats must be cleared from the ridden path. Pure. */
import { leftX, leftZ } from '../../../../core/math';
import { newPose, type BoatPath } from './path';

export interface Other { pos: { x: number; z: number }; heading: number; speed: number; length?: number; width?: number }

const tmp = newPose();

/** Path offset (relative to `s`) of the first ambient boat that would foul the stretch [s+from, s+to], or null. */
export function conflict(path: BoatPath, s: number, from: number, to: number, others: readonly Other[], margin = 0.8): number | null {
  if (!others.length) return null;
  for (let d = from; d <= to; d += 4) {
    const p = path.pose(s + d, tmp);
    for (const o of others) {
      const dx = o.pos.x - p.x, dz = o.pos.z - p.z;
      if (dx * dx + dz * dz > 400) continue;
      const fx = -Math.sin(o.heading), fz = -Math.cos(o.heading);
      const along = dx * fx + dz * fz, across = dx * fz - dz * fx;
      // The ridden hull reaches about 7 m along and 2.1 m across from its centre.
      if (Math.abs(along) < (o.length ?? 14) / 2 + 6 && Math.abs(across) < (o.width ?? 4.2) / 2 + 2.1 + margin) return d;
    }
  }
  return null;
}

/** Outline of a corridor along the path. */
export function corridor(path: BoatPath, s0: number, s1: number, half: number): [number, number][] {
  const L: [number, number][] = [], R: [number, number][] = [], n = Math.max(1, Math.ceil((s1 - s0) / 12));
  for (let i = 0; i <= n; i++) {
    const p = path.pose(s0 + ((s1 - s0) * i) / n, tmp), lx = leftX(p.heading) * half, lz = leftZ(p.heading) * half;
    L.push([p.x + lx, p.z + lz]); R.push([p.x - lx, p.z - lz]);
  }
  return [...L, ...R.reverse()];
}
