// Open water and the things already standing in it.
import type * as THREE from 'three';
import type { Track } from '../../../../sim/track';
import type { Trackside } from '../../types';
import { built } from '../rivercombo/ground';
import type { World } from './layout';

/** `others` are meshes of later layers moored beside the course, such as the stunt set pieces. */
export function worldOf(t: Track, kit: Trackside, ground: (x: number, z: number) => number, others: THREE.Mesh[] = []): World & { cells: Set<number> } {
  const water = t.data.water[0]?.y ?? 1, site = kit.site;
  const river = (x: number, z: number) => {
    const w = site?.waterAt?.(x, z) ?? null;
    return w !== null && Math.abs(w - water) < 0.6 && !site?.inBuilding?.(x, z, 0);
  };
  // Rebuilt quays and steps stand out from the city's shore.
  const { quay, steps, afloat } = built;
  const wet = (x: number, z: number) => !quay?.has(x, z) && !steps?.has(x, z) && river(x, z);
  // Kit geometry standing in the water, on a 1 m grid.
  const cells = new Set<number>(), key = (x: number, z: number) => (Math.floor(x) + 4096) * 8192 + Math.floor(z) + 4096;
  for (const l of ['feature', 'solid', 'detail', 'sign', 'fence']) for (const o of kit.layers[l] ?? []) {
    const p = (o as THREE.Mesh).geometry?.attributes.position; if (!p) continue;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i); if (y < water - 0.5 || y > water + 6) continue;
      const x = p.getX(i), z = p.getZ(i), k = key(x, z);
      if (!cells.has(k) && river(x, z)) cells.add(k);
    }
  }
  // Their decks are a few large triangles, so fill each one's footprint.
  const moored = new Set<number>();
  for (const o of others) {
    const p = o.geometry.attributes.position, I = (o.userData.fullIndex ?? o.geometry.index?.array) as ArrayLike<number> | undefined;
    if (!p || !I) continue;
    const A = p.array as ArrayLike<number>;
    for (let i = 0; i + 2 < I.length; i += 3) {
      const a = I[i]! * 3, b = I[i + 1]! * 3, c = I[i + 2]! * 3;
      const lo = Math.min(A[a + 1]!, A[b + 1]!, A[c + 1]!);
      if (lo > water + 3.5 || lo < water - 2) continue;
      const ax = A[a]!, az = A[a + 2]!, ux = A[b]! - ax, uz = A[b + 2]! - az, vx = A[c]! - ax, vz = A[c + 2]! - az;
      const n = Math.min(40, Math.ceil(Math.max(Math.hypot(ux, uz), Math.hypot(vx, vz), Math.hypot(ux - vx, uz - vz)) / 0.8));
      if (!n) { moored.add(key(ax, az)); continue; }
      for (let j = 0; j <= n; j++) for (let k = 0; k <= n - j; k++) moored.add(key(ax + (ux * j + vx * k) / n, az + (uz * j + vz * k) / n));
    }
  }
  const marks = (kit.footprints ?? []).filter((f) => river(f.x, f.z));
  return {
    water, wet, ground, cells: moored, rebuilt: !!quay,
    deck: (x, z) => quay?.height(x, z) ?? steps?.height(x, z) ?? null,
    open: (x, z) => !!quay?.reserved(x, z),
    blocked: (x, z) => moored.has(key(x, z)),
    taken(x, z, r) {
      if (afloat && (afloat.has(x, z) || afloat.has(x + r, z) || afloat.has(x - r, z) || afloat.has(x, z + r) || afloat.has(x, z - r))) return true;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const k = key(x + i * r, z + j * r);
        if (cells.has(k) || moored.has(k)) return true;
      }
      return marks.some((f) => (f.x - x) ** 2 + (f.z - z) ** 2 < (f.r + r) ** 2);
    },
  };
}
