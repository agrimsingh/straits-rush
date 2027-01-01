import { heroReplaces } from '../hero/region';
import type { CollideDef } from '../kit/layer';
import type { Collider } from '../kit/types';
import { offAsphalt, segmentOnRoad } from './asphalt';
import { planOf } from './plan';
import { columnZ, LINE_SIZE, toWorld } from './specs';

/**
 * Free roam probes 1 m around spots that can lie at the very edge of the carriageway, so walls keep
 * that much room beyond it. Kerbside railings inside this band stay visual only.
 */
export const WALL_GAP = 1.1;

/** Only substantial obstacles: shelter columns, seating and ad ends, long barriers and hoardings. */
const collide: CollideDef = (city) => {
  const out: Collider[] = [];
  const plan = planOf(city), sp = plan.space;
  const clear = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number) => {
    const g = r + WALL_GAP, L = Math.hypot(bx - ax, bz - az) || 1, ux = ((bx - ax) / L) * g, uz = ((bz - az) / L) * g;
    return !segmentOnRoad(sp, ax - ux, ay, az - uz, bx + ux, by, bz + uz, g / 2, true) && !segmentOnRoad(sp, ax, ay, az, bx, by, bz, g, true);
  };
  const wall = (a: [number, number], b: [number, number], y: number, h: number, r: number) => {
    if (clear(a[0], y, a[1], b[0], y, b[1], r)) out.push({ pts: [...a, ...b], y0: y - 1, y1: y + h, r, layer: 'furniture' });
  };
  for (const src of plan.items) {
    if (src.k !== 'shelter' || heroReplaces(src)) continue;
    const it = offAsphalt(plan, src);
    if (!it) continue;
    const half = it.len! / 2 - 0.6, z = columnZ(it.style!, it.depth!) - 0.2;
    wall(toWorld(it.x, it.z, it.h, -half, z), toWorld(it.x, it.z, it.h, half, z), it.y, 2.5, 0.35);
    wall(toWorld(it.x, it.z, it.h, half - 0.3, -0.5), toWorld(it.x, it.z, it.h, half - 0.3, 0.6), it.y, 2.5, 0.15);
  }
  for (const l of plan.lines) {
    const { h, r } = LINE_SIZE[l.k], p = l.pts;
    let len = 0;
    for (let i = 3; i < p.length; i += 3) len += Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]);
    if (len < 10) continue;
    // split where the run nears the road, and on slopes so the wall follows the ground
    let pts: number[] = [], lo = Infinity, hi = -Infinity;
    const flush = () => { if (pts.length >= 4 && (pts.length > 4 || Math.hypot(pts[2] - pts[0], pts[3] - pts[1]) > 3)) out.push({ pts, y0: lo - 1, y1: hi + h, r, layer: 'furniture' }); pts = []; lo = Infinity; hi = -Infinity; };
    for (let i = 0; i + 5 < p.length; i += 3) {
      const n = Math.max(1, Math.ceil(Math.hypot(p[i + 3] - p[i], p[i + 5] - p[i + 2]) / 4));
      for (let k = 0; k < n; k++) {
        const at = (t: number, j: number) => p[i + j] + (p[i + 3 + j] - p[i + j]) * t;
        const t0 = k / n, t1 = (k + 1) / n, ax = at(t0, 0), ay = at(t0, 1), az = at(t0, 2), bx = at(t1, 0), by = at(t1, 1), bz = at(t1, 2);
        if (!clear(ax, ay, az, bx, by, bz, r)) { flush(); continue; }
        if (pts.length && Math.max(hi, by) - Math.min(lo, by) > 1.5) flush();
        if (!pts.length) { pts.push(ax, az); lo = hi = ay; }
        pts.push(bx, bz); lo = Math.min(lo, by); hi = Math.max(hi, by);
      }
    }
    flush();
  }
  return out;
};
export default collide;
