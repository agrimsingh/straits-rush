// Keeps waypoints, destinations and activities inside the playable rectangle.
import type { Rect2 } from '../../../core/geo';
import { EDGE } from './tuning';

type XZ = { x: number; z: number };

export const inBounds = (b: Rect2 | null | undefined, p: XZ, inset = 0): boolean =>
  !b || (p.x >= b.minX + inset && p.x <= b.maxX - inset && p.z >= b.minZ + inset && p.z <= b.maxZ - inset);

/** The same point when it is safely inside, else a copy moved inside. A moved point loses its height. */
export function clampInside<T extends XZ & { y?: number }>(b: Rect2 | null | undefined, p: T, inset = EDGE.inset): T {
  if (!b) return p;
  const ix = Math.min(inset, (b.maxX - b.minX) / 2), iz = Math.min(inset, (b.maxZ - b.minZ) / 2);
  const x = Math.min(b.maxX - ix, Math.max(b.minX + ix, p.x)), z = Math.min(b.maxZ - iz, Math.max(b.minZ + iz, p.z));
  if (x === p.x && z === p.z) return p;
  const q = { ...p, x, z };
  if ('y' in q) delete q.y;
  return q;
}

/** Every point of a nested description, such as an errand with its start, targets and routes. */
export function allInside(b: Rect2 | null | undefined, v: unknown, inset = 0, depth = 0): boolean {
  if (!b || !v || typeof v !== 'object' || depth > 8) return true;
  if (Array.isArray(v)) return v.every((e) => allInside(b, e, inset, depth + 1));
  const o = v as Record<string, unknown>;
  if (typeof o.x === 'number' && typeof o.z === 'number' && !inBounds(b, o as unknown as XZ, inset)) return false;
  for (const k in o) if (o[k] && typeof o[k] === 'object' && !allInside(b, o[k], inset, depth + 1)) return false;
  return true;
}

export interface SnapRoad { pts: ArrayLike<number>; width?: number; kind?: string; grade?: string; link?: boolean; restricted?: boolean; inBuilding?: boolean }
export interface SnapRoads { edgesIn?(r: Rect2): readonly SnapRoad[] }

/** Nearest point on an ordinary street that lies at least `inset` inside. */
export function roadInside(b: Rect2, roads: SnapRoads | null | undefined, x: number, z: number, inset = EDGE.inset): { x: number; y: number; z: number } | null {
  if (typeof roads?.edgesIn !== 'function') return null;
  for (const R of EDGE.snap) {
    let best: { x: number; y: number; z: number } | null = null, bd = R;
    const box = { minX: Math.max(b.minX + inset, x - R), minZ: Math.max(b.minZ + inset, z - R), maxX: Math.min(b.maxX - inset, x + R), maxZ: Math.min(b.maxZ - inset, z + R) };
    for (const e of roads.edgesIn(box)) {
      if ((e.grade && e.grade !== 'ground') || e.kind === 'service' || e.kind === 'motorway' || e.link || e.restricted || e.inBuilding || (e.width ?? 6) < 5) continue;
      const P = e.pts;
      for (let i = 0; i + 2 < P.length; i += 3) {
        const d = Math.hypot(P[i] - x, P[i + 2] - z);
        if (d >= bd) continue;
        const q = { x: P[i], y: P[i + 1], z: P[i + 2] };
        if (inBounds(b, q, inset)) { bd = d; best = q; }
      }
    }
    if (best) return best;
  }
  return null;
}

/** Move a waypoint clear of the edge, onto a street when one is near. Points already clear are unchanged. */
export function waypointInside<T extends XZ & { y?: number }>(b: Rect2 | null | undefined, p: T, roads?: SnapRoads | null): T {
  const q = clampInside(b, p);
  if (q === p || !b) return p;
  const r = roadInside(b, roads, q.x, q.z);
  return r ? { ...q, x: r.x, z: r.z, ...('y' in p ? { y: r.y } : {}) } : q;
}
