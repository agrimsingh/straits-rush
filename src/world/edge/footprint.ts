// The ground each closure occupies, for keeping other things out of it.
import type { Spot } from './layout';
import { EDGE_VIS } from './tuning';

/** Local coordinates of a point: `d` toward the playable side, `s` along the closure. */
const along = (c: Spot, x: number, z: number) => (x - c.x) * c.fz - (z - c.z) * c.fx;
const ahead = (c: Spot, x: number, z: number) => (x - c.x) * c.fx + (z - c.z) * c.fz;

export class Footprints {
  private list: Spot[];
  private cells = new Map<number, Spot[]>();
  constructor(spots: readonly Spot[]) {
    this.list = spots.filter((s) => s.kind === 'closure' || s.kind === 'gap');
    for (const c of this.list) {
      const R = c.width / 2 + 40;
      for (let i = Math.floor((c.x - R) / 64); i <= Math.floor((c.x + R) / 64); i++) for (let j = Math.floor((c.z - R) / 64); j <= Math.floor((c.z + R) / 64); j++) {
        const k = i * 4096 + j, l = this.cells.get(k);
        if (l) l.push(c); else this.cells.set(k, [c]);
      }
    }
  }
  private near(x: number, z: number) { return this.cells.get(Math.floor(x / 64) * 4096 + Math.floor(z / 64)); }

  /** True on the ground a race closure and the strip in front of it occupy. */
  has(x: number, y: number, z: number, pad = 1.5): boolean {
    const l = this.near(x, z);
    if (l) for (const c of l) {
      if (Math.abs(y - c.y) > 3) continue;
      const d = ahead(c, x, z);
      if (d < 4 + pad && d > -6.5 - pad && Math.abs(along(c, x, z)) < c.width / 2 + pad) return true;
    }
    return false;
  }

  /** Opacity of a vehicle `length` long: hidden over a closure, fading in over a short distance around it. */
  vehicle(x: number, y: number, z: number, length: number): number {
    const l = this.near(x, z), T = EDGE_VIS.traffic;
    let a = 1;
    if (l) for (const c of l) {
      if (Math.abs(y - c.y) > T.level) continue;
      const d = ahead(c, x, z), skew = c.skew ?? 0, half = length / 2;
      const out = Math.max(d - T.front, -T.back - d, Math.abs(along(c, x, z) - d * skew) - c.width / 2 - 1) - half;
      if (out < T.fade) a = Math.min(a, Math.max(0, out / T.fade));
    }
    return a;
  }
}
