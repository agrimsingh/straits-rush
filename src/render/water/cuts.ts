import type { Vector4 } from 'three';
import type { Exclusion } from '../../core/masks';
import type { FieldSurface } from './field';

export const MAX_CUTS = 8;
/** How far past an opening water is also removed under dry land, for shafts that slope on beneath the street. */
const HALO = 40;
const RANGE = 600;

/** Oriented box in xz. */
export interface Cut { x: number; z: number; ux: number; uz: number; hu: number; hv: number }

const GROUND = ['ground', 'cutGround', 'water', 'all'];

/**
 * Ground openings that should also open the water: masks targeting 'cut' or 'cutWater', and
 * ground masks flagged 'cut'. Track corridors only count where they run below the surface.
 */
export function cutsWater(m: Exclusion, level: number): boolean {
  const to = m.appliesTo ?? [], flags = m.flags ?? [];
  if (to.includes('cutWater')) return (m.minY ?? -Infinity) <= level && (m.maxY ?? Infinity) >= level;
  const open = to.includes('cut') || (flags.includes('cut') && to.some((t) => GROUND.includes(t)));
  if (!open) return false;
  // Resurfacing masks clear the ground under the race surface; they are not openings.
  if (m.owner.startsWith('track:') && m.owner.endsWith(':surface')) return false;
  if (m.owner.startsWith('track:')) return m.minY !== undefined && m.minY < level - 1 && (m.maxY ?? Infinity) > level;
  return (m.minY ?? -Infinity) <= level + 0.5 && (m.maxY ?? Infinity) >= level;
}

/** Smallest box aligned with one of the ring's edges. */
export function boxAround(ring: readonly (readonly number[])[]): Cut | null {
  let best: Cut | null = null, area = Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!, b = ring[(i + 1) % n]!;
    const l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
    if (l < 1e-3) continue;
    const ux = (b[0]! - a[0]!) / l, uz = (b[1]! - a[1]!) / l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of ring) {
      const u = p[0]! * ux + p[1]! * uz, v = p[1]! * ux - p[0]! * uz;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const s = (u1 - u0) * (v1 - v0);
    if (s < area) {
      area = s;
      const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
      best = { x: u * ux - v * uz, z: u * uz + v * ux, ux, uz, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2 };
    }
  }
  return area > 0.01 ? best : null;
}

export function inTris(surfaces: readonly FieldSurface[], x: number, z: number): boolean {
  for (const s of surfaces) {
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
    const t = s.tris;
    for (let i = 0; i < t.length; i += 6) {
      const ax = t[i]!, az = t[i + 1]!, bx = t[i + 2]!, bz = t[i + 3]!, cx = t[i + 4]!, cz = t[i + 5]!;
      const d0 = (bx - ax) * (z - az) - (bz - az) * (x - ax);
      const d1 = (cx - bx) * (z - bz) - (cz - bz) * (x - bx);
      const d2 = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
      if ((d0 >= 0 && d1 >= 0 && d2 >= 0) || (d0 <= 0 && d1 <= 0 && d2 <= 0)) return true;
    }
  }
  return false;
}

/** Grow a box outward while it stays over dry land. */
export function growOverLand(c: Cut, wet: (x: number, z: number) => boolean, halo = HALO): Cut {
  const e = [c.hu, c.hu, c.hv, c.hv]; // +u -u +v -v
  const lim = e.map((v) => v + halo);
  const at = (u: number, v: number) => wet(c.x + u * c.ux - v * c.uz, c.z + u * c.uz + v * c.ux);
  const open = [true, true, true, true];
  const STEP = 4;
  for (let k = 0; k < halo / STEP; k++) for (let s = 0; s < 4; s++) {
    if (!open[s]) continue;
    const along = s < 2, sg = s % 2 ? -1 : 1;
    const lo = -e[along ? 3 : 1]!, hi = e[along ? 2 : 0]!;
    const d = sg * (e[s]! + STEP * 2); // look one step further to keep clear of the shore
    const cnt = Math.ceil((hi - lo) / STEP);
    for (let i = 0; i <= cnt; i++) {
      const t = lo + ((hi - lo) * i) / cnt;
      if (along ? at(d, t) : at(t, d)) { open[s] = false; break; }
    }
    if (open[s]) e[s] = Math.min(lim[s]!, e[s]! + STEP);
  }
  const u = (e[0]! - e[1]!) / 2, v = (e[2]! - e[3]!) / 2;
  return { x: c.x + u * c.ux - v * c.uz, z: c.z + u * c.uz + v * c.ux, ux: c.ux, uz: c.uz, hu: (e[0]! + e[1]!) / 2, hv: (e[2]! + e[3]!) / 2 };
}

export function cutsFromMasks(masks: readonly Exclusion[], level: number, water?: readonly FieldSurface[]): Cut[] {
  const out: Cut[] = [];
  for (const m of masks) {
    if (!cutsWater(m, level)) continue;
    if (m.corridor) {
      const { path, halfWidth } = m.corridor;
      for (let i = 0; i + 1 < path.length; i++) {
        const a = path[i]!, b = path[i + 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l > 1e-3) out.push({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l, hu: l / 2 + halfWidth * 0.5, hv: halfWidth });
      }
      continue;
    }
    const c = m.ring.length >= 3 ? boxAround(m.ring) : null;
    if (!c) continue;
    const r = Math.hypot(c.hu, c.hv) + HALO * 1.5;
    const near = water?.filter((s) => s.maxX > c.x - r && s.minX < c.x + r && s.maxZ > c.z - r && s.minZ < c.z + r);
    const grow = near && !m.appliesTo.includes('cutWater') && !inTris(near, c.x, c.z);
    out.push(grow ? growOverLand(c, (x, z) => inTris(near, x, z)) : c);
  }
  return out;
}

/** Upload the cuts nearest a point. */
export function packCuts(cuts: readonly Cut[], x: number, z: number, a: Vector4[], b: Vector4[]): number {
  const d = (c: Cut) => Math.hypot(c.x - x, c.z - z) - Math.max(c.hu, c.hv);
  const list = cuts.filter((c) => d(c) < RANGE).sort((p, q) => d(p) - d(q)).slice(0, MAX_CUTS);
  list.forEach((c, i) => { a[i]!.set(c.x, c.z, c.ux, c.uz); b[i]!.set(c.hu, c.hv, 0, 0); });
  return list.length;
}
