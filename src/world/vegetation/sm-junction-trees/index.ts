/**
 * Opens the junction of Straits View and Central Boulevard on skyline-glide. Street photos show the louvred vent
 * block and the inside corner clear of tall trees, so the generated and hand-added trees listed here are left out.
 */
import { IS_TALL, type VegField } from '../runtime/field';

/** World x, z of the trees left out. */
export const DROP: readonly (readonly [number, number])[] = [
  // Across the junction, before the vent block and down Straits View.
  [44.4, 421],
  [14, 443.3],
  [4, 424],
  [-5.71, 434.25],
  [-12, 414],
  [-24.52, 420.52],
  // On the inside corner.
  [3.77, 392.64],
  [-1.8, 389.46],
  [-1.49, 375.57],
  [-8.4, 387.4],
  [-13.55, 382.9],
];
/** How far a standing tree may lie from where it was surveyed. */
const NEAR = 1;

export function takes(x: number, z: number, drop = DROP) {
  return drop.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < NEAR * NEAR);
}

export class JunctionFit {
  readonly stats = { dropped: 0 };
  private off: () => void;

  constructor(f: VegField, private changed: () => void = () => {}, drop = DROP) {
    const xs = drop.map((p) => p[0]), zs = drop.map((p) => p[1]);
    const bounds: [number, number, number, number] = [Math.min(...xs) - 2, Math.min(...zs) - 2, Math.max(...xs) + 2, Math.max(...zs) + 2];
    const plant = (i: number) => { const d = f.d; return !d.indoor[i] && IS_TALL[d.sp[i]] && takes(d.x[i], d.z[i], drop); };
    f.sync();
    this.off = f.hide({ bounds, plant });
    f.forCells(...bounds, (c) => {
      const one = (i: number) => { if (f.present(i) && plant(i)) this.stats.dropped++; };
      for (let i = c.start; i < c.end; i++) one(i);
      c.extra?.forEach(one);
    });
    changed();
  }

  dispose() { this.off(); this.changed(); }
}
