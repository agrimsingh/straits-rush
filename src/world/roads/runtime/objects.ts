import type { PropKind } from '../kit/clearance';
import { ringDist } from '../kit/geom';
import type { RoadObject } from '../kit/layer';

export interface ObjectFilter {
  /** Only these kinds; all when omitted. */
  targets?: readonly PropKind[];
  /** Only objects whose foot is within `dy` (default 4) metres of this height. */
  y?: number;
  dy?: number;
}

export type FoundObject = RoadObject & { /** metres from the query point or centreline */ dist: number };

const passes = (o: RoadObject, f: ObjectFilter) => (!f.targets || f.targets.includes(o.target)) && (f.y === undefined || Math.abs(o.y - f.y) <= (f.dy ?? 4));
const copy = (o: RoadObject, dist: number): FoundObject => ({ ...o, ...(o.to ? { to: [o.to[0], o.to[1]] as [number, number] } : {}), dist });

/** Objects within `radius` of (x, z), nearest first. */
export function objectsNear(lists: Iterable<readonly RoadObject[]>, x: number, z: number, radius: number, f: ObjectFilter = {}): FoundObject[] {
  const out: FoundObject[] = [];
  for (const l of lists) for (const o of l) {
    if (!passes(o, f)) continue;
    const d = o.to ? ringDist([o.x, o.z, o.to[0], o.to[1]], x, z, false) : Math.hypot(o.x - x, o.z - z);
    if (d <= radius) out.push(copy(o, d));
  }
  return out.sort((a, b) => a.dist - b.dist);
}

/** Objects within `halfWidth` of a centreline of [x, z] points. */
export function objectsAlong(lists: Iterable<readonly RoadObject[]>, path: readonly (readonly [number, number])[], halfWidth: number, f: ObjectFilter = {}): FoundObject[] {
  if (path.length < 2) return path.length ? objectsNear(lists, path[0][0], path[0][1], halfWidth, f) : [];
  const flat = path.flatMap((p) => [p[0], p[1]]), out: FoundObject[] = [];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of path) { x0 = Math.min(x0, x - halfWidth); x1 = Math.max(x1, x + halfWidth); z0 = Math.min(z0, z - halfWidth); z1 = Math.max(z1, z + halfWidth); }
  for (const l of lists) for (const o of l) {
    const [bx, bz] = o.to ?? [o.x, o.z];
    if (Math.max(o.x, bx) < x0 || Math.min(o.x, bx) > x1 || Math.max(o.z, bz) < z0 || Math.min(o.z, bz) > z1 || !passes(o, f)) continue;
    let d = ringDist(flat, o.x, o.z, false);
    if (o.to) {
      const n = Math.max(1, Math.ceil(Math.hypot(bx - o.x, bz - o.z)));
      for (let i = 1; i <= n; i++) d = Math.min(d, ringDist(flat, o.x + ((bx - o.x) * i) / n, o.z + ((bz - o.z) * i) / n, false));
    }
    if (d <= halfWidth) out.push(copy(o, d));
  }
  return out.sort((a, b) => a.dist - b.dist);
}
