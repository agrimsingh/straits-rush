// Clearance zones as convex clip parts.
import type { Clearance, ClearZone } from '../kit/clearance';
import type { Rect } from '../kit/types';
import { decompose, hit, ringBox, widen, type Ring } from './clip';

export interface ZonePart { r: Ring; b: Rect; minY: number; maxY: number; track: boolean }
export interface Zones { cut: ZonePart[]; flat: ZonePart[]; nowalk: ZonePart[] }

const cache = new WeakMap<ClearZone, { r: Ring; b: Rect }[]>();

function parts(z: ClearZone) {
  let p = cache.get(z);
  if (p) return p;
  let rings: number[][] = [];
  if (z.ring && z.ring.length >= 6) rings = decompose(z.ring);
  else if (z.path && (z.halfWidth ?? 0) > 0) {
    const q = z.path, h = z.halfWidth!, disc = (x: number, y: number) => { const o: number[] = []; for (let k = 0; k < 12; k++) o.push(x + Math.cos((k / 12) * Math.PI * 2) * h, y + Math.sin((k / 12) * Math.PI * 2) * h); return rings.push(o); };
    for (let i = 0; i < q.length; i += 2) {
      disc(q[i], q[i + 1]);
      if (i + 3 >= q.length) break;
      const dx = q[i + 2] - q[i], dz = q[i + 3] - q[i + 1], l = Math.hypot(dx, dz);
      if (l < 1e-6) continue;
      const nx = (-dz / l) * h, nz = (dx / l) * h;
      rings = rings.concat(decompose([q[i] + nx, q[i + 1] + nz, q[i + 2] + nx, q[i + 3] + nz, q[i + 2] - nx, q[i + 3] - nz, q[i] - nx, q[i + 1] - nz]));
    }
  }
  p = rings.map((r) => ({ r: widen(r), b: ringBox(r, 2) }));
  cache.set(z, p);
  return p;
}

export function zonesFor(clear: Clearance, r: Rect): Zones {
  const out: Zones = { cut: [], flat: [], nowalk: [] };
  if (!clear.zones.length) return out;
  for (const z of clear.zonesIn(r)) {
    const k = z.kinds, list = k.includes('cut') ? out.cut : k.includes('edges') ? out.flat : k.includes('walks') ? out.nowalk : null;
    if (!list) continue;
    for (const p of parts(z)) if (hit(p.b, r)) list.push({ r: p.r, b: p.b, minY: z.minY ?? -Infinity, maxY: z.maxY ?? Infinity, track: z.source === 'track' });
  }
  return out;
}

export const inBand = (z: ZonePart, y: number) => y < z.maxY && y + 0.2 > z.minY;
