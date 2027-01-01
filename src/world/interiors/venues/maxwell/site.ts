import type { Vec3 } from '../../../../core/math';
import { Frame } from '../../../../explore/blocks';
import { SITE, type Box } from './layout';

/** Raised floor: the hall and the entrance porch. */
export const SLABS: Box[] = [{ x0: -20.8, x1: 20.8, z0: -37.2, z1: 43.2 }, { x0: -6.8, x1: 4.8, z0: -43.4, z1: -37.2 }];
export const APRON = 1.0;
export const outline = (m = 0): [number, number][] => {
  const [a, b] = SLABS;
  return [[a.x0 - m, a.z0 - m], [b.x0 - m, a.z0 - m], [b.x0 - m, b.z0 - m], [b.x1 + m, b.z0 - m], [b.x1 + m, a.z0 - m], [a.x1 + m, a.z0 - m], [a.x1 + m, a.z1 + m], [a.x0 - m, a.z1 + m]];
};
/** Horizontal distance outside the raised floor. */
export function outside(x: number, z: number) {
  let d = Infinity;
  for (const s of SLABS) d = Math.min(d, Math.hypot(Math.max(s.x0 - x, x - s.x1, 0), Math.max(s.z0 - z, z - s.z1, 0)));
  return d;
}

type Ground = (x: number, z: number) => number;

/** Local frame whose floor follows the gentle fall of the ground across the site. */
export class SiteFrame extends Frame {
  gx = 0; gz = 0;
  constructor(ground: Ground) {
    super('maxwell', { x: SITE.x, y: 0, z: SITE.z }, SITE.heading);
    const pts: [number, number, number][] = [];
    for (let x = -20; x <= 20; x += 5) for (let z = -36; z <= 42; z += 6) pts.push([x, z, this.groundLocal(ground, x, z)]);
    const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, mz = pts.reduce((s, p) => s + p[1], 0) / n, my = pts.reduce((s, p) => s + p[2], 0) / n;
    let xx = 0, zz = 0, xy = 0, zy = 0;
    for (const [x, z, y] of pts) { xx += (x - mx) ** 2; zz += (z - mz) ** 2; xy += (x - mx) * (y - my); zy += (z - mz) * (y - my); }
    const lim = (v: number) => Math.max(-0.03, Math.min(0.03, v));
    this.gx = lim(xy / xx); this.gz = lim(zy / zz);
    let top = -Infinity;
    for (const [x, z, y] of pts) top = Math.max(top, y - this.rise(x, z));
    this.y = top + 0.12;
  }
  rise(x: number, z: number) { return this.gx * x + this.gz * z; }
  private groundLocal(g: Ground, x: number, z: number) { const p = super.toWorld({ x, y: 0, z }, { x: 0, y: 0, z: 0 }); return g(p.x, p.z); }
  /** Ground height in local coordinates. */
  below(g: Ground, x: number, z: number) { return this.groundLocal(g, x, z) - this.y - this.rise(x, z); }
  override toWorld(l: Vec3, o: Vec3) { const r = this.rise(l.x, l.z); super.toWorld(l, o); o.y += r; return o; }
  override toLocal(w: Vec3, o: Vec3) { super.toLocal(w, o); o.y -= this.rise(o.x, o.z); return o; }
}
