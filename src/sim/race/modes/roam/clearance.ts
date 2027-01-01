// Zones kept free of traffic while an errand runs.
import type { ErrandDef, Spot } from './types';

export interface ClearZone { ring: [number, number][]; minY?: number; maxY?: number }

const HALF = 14;
const level = (a: Spot, b: Spot) => (a.y !== undefined && b.y !== undefined ? { minY: Math.min(a.y, b.y) - 4, maxY: Math.max(a.y, b.y) + 8 } : {});
const box = (p: Spot, r: number): ClearZone => ({ ring: [[p.x - r, p.z - r], [p.x + r, p.z - r], [p.x + r, p.z + r], [p.x - r, p.z + r]], ...level(p, p) });

function strip(pts: Spot[]): ClearZone[] {
  const out: ClearZone[] = [];
  let a = pts[0];
  for (let i = 1; i < pts.length; i++) {
    const b = pts[i], d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < 1 || (d < 60 && i < pts.length - 1)) continue;
    const ux = (b.x - a.x) / d, uz = (b.z - a.z) / d, nx = -uz * HALF, nz = ux * HALF, ex = ux * 8, ez = uz * 8;
    out.push({ ring: [[a.x - ex + nx, a.z - ez + nz], [b.x + ex + nx, b.z + ez + nz], [b.x + ex - nx, b.z + ez - nz], [a.x - ex - nx, a.z - ez - nz]], ...level(a, b) });
    a = b;
  }
  return out;
}

export function clearZones(e: ErrandDef): ClearZone[] {
  const o = e.objective;
  switch (o.type) {
    case 'reach': return strip([e.start, ...(e.route ?? [o.goal])]);
    case 'gates': return strip([e.start, ...(e.route ?? o.gates)]);
    case 'collect': return strip([e.start, ...(e.route ?? o.points)]);
    case 'chase': case 'shadow': return strip(o.path);
    case 'claim': {
      const all = [e.start, ...o.zones], xs = all.map((p) => p.x), zs = all.map((p) => p.z);
      const x0 = Math.min(...xs) - 30, x1 = Math.max(...xs) + 30, z0 = Math.min(...zs) - 30, z1 = Math.max(...zs) + 30;
      return [{ ring: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] }];
    }
    case 'stunts': return o.line ? strip([e.start, ...o.line]) : o.area ? [box(o.area, o.area.radius ?? 100)] : [];
    default: { const x: never = o; return x; }
  }
}
