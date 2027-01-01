import type { City } from '../kit/city';
import { bbox, Grid } from '../kit/geom';
import type { Flat3, RoadEdge } from '../kit/types';
import { paintable, RANK } from './plan';
import { DIVIDED_FORK } from './sites';

interface Seg { e: RoadEdge; k: number; pad: number }
const priority = (e: RoadEdge) => RANK[e.kind] * 100 + e.width - (e.link ? 50 : 0);

/** Finds carriageways that overdraw another road's paint on the same level. */
export class Overlaps {
  private grid = new Grid<Seg>(24);
  constructor(readonly city: City) {
    for (const e of city.data.edges) {
      if (!paintable(e)) continue;
      for (let k = 0; k + 1 < e.cum.length; k++) {
        const p = e.pts, i = k * 3, h = e.width / 2;
        this.grid.insert({ minX: Math.min(p[i], p[i + 3]) - h, maxX: Math.max(p[i], p[i + 3]) + h, minZ: Math.min(p[i + 2], p[i + 5]) - h, maxZ: Math.max(p[i + 2], p[i + 5]) + h }, { e, k, pad: h });
      }
    }
  }
  /** Marks whether `e` has any possible competitor, to skip per-point tests. */
  any(e: RoadEdge): boolean {
    const r = bbox(e.pts, 3), h = e.width / 2;
    for (const s of this.grid.query({ minX: r.minX - h, maxX: r.maxX + h, minZ: r.minZ - h, maxZ: r.maxZ + h })) if (this.beats(s.e, e)) return true;
    return false;
  }
  private beats(o: RoadEdge, e: RoadEdge) {
    if (o.id === e.id) return false;
    // the through lanes keep their paint where a divided slip leaves them
    if (o.geo[0] === DIVIDED_FORK.slip && e.geo[0] === DIVIDED_FORK.main) return false;
    if (e.geo[0] === DIVIDED_FORK.slip && o.geo[0] === DIVIDED_FORK.main) return true;
    const a = priority(o), b = priority(e);
    return a > b || (a === b && o.id < e.id);
  }
  hit(e: RoadEdge, x: number, y: number, z: number, inset = 0.15): boolean {
    for (const s of this.grid.cell(x, z)) {
      const o = s.e;
      if (o.id === e.id) continue;
      const p: Flat3 = o.pts, i = s.k * 3, ax = p[i], az = p[i + 2], ex = p[i + 3] - ax, ez = p[i + 5] - az, l2 = ex * ex + ez * ez || 1e-9;
      const t = ((x - ax) * ex + (z - az) * ez) / l2;
      if (t < 0 || t > 1) continue;
      if (!this.beats(o, e)) continue;
      // neighbours over a plain joint meet end to end
      if ((s.k === 0 || s.k === o.cum.length - 2) && this.joined(o, e)) continue;
      const oy = p[i + 1] + (p[i + 4] - p[i + 1]) * t;
      if (Math.abs(oy - y) > 1.8) continue;
      const qx = x - ax - ex * t, qz = z - az - ez * t, h = s.pad - inset;
      if (qx * qx + qz * qz < h * h) return true;
    }
    return false;
  }
  private joined(o: RoadEdge, e: RoadEdge) {
    for (const n of [o.a, o.b]) if ((n === e.a || n === e.b) && this.city.data.nodes[n].edges.length === 2) return true;
    return false;
  }
}
