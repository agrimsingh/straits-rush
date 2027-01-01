/** Corrections to the sunshade zones on the flanks the race camera sees. */
import { type V3, smooth } from './layout';
import type { Shape } from './shape';
import { type Zone, zoneAt } from './zones';

export function geoZone(sh: Shape, p: V3, n: V3): Zone {
  const z = zoneAt(sh, p, n);
  if (sh.s.name !== 'theatre') return z;
  const u = p[0] / sh.s.A, h = Math.max(0, p[1] - sh.base(p[0]));
  // East flank, seen from Raffles Avenue: the open lobe reaches further north low down and higher up the shoulder,
  // and its shades close gradually into the flat plating (kartaview-1881614793-f264).
  if (p[2] > 0 && u > -0.76 && u < 0.4) {
    const edge = 0.2 - 0.012 * h;
    if (u < edge && n[1] < 0.9) return { open: 0.5 + 0.35 * smooth(0, 0.25, edge - u) * smooth(0.9, 0.7, n[1]), dir: 0, led: false, yaw: 40 };
  }
  return z;
}
