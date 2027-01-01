// Finds where the track's own dressing hangs over the racing line, so added gantries and masts keep clear of it.
import type * as THREE from 'three';

interface P { x: number; y: number; z: number }
const C = 6;
const key = (x: number, z: number) => (Math.floor(x / C) + 4096) * 8192 + Math.floor(z / C) + 4096;

/** Flat [x, y, z, ...] points on the route that have trackside structure 4.5 to 14 m above them. */
export function overheadDressing(layers: Record<string, THREE.Object3D[]> | undefined, lines: { center: P[] }[]): number[] {
  if (!layers) return [];
  const cells = new Map<number, P>();
  for (const l of lines) for (const p of l.center) cells.set(key(p.x, p.z), p);
  const hit = new Set<P>();
  const test = (x: number, y: number, z: number) => {
    const p = cells.get(key(x, z));
    if (p && y > p.y + 4.5 && y < p.y + 14 && Math.abs(x - p.x) + Math.abs(z - p.z) < 4) hit.add(p);
  };
  for (const name of ['solid', 'sign', 'feature']) for (const o of layers[name] ?? []) {
    const g = (o as THREE.Mesh).geometry, a = g?.getAttribute('position')?.array, ix = g?.index?.array;
    if (!a || !ix || o.position.lengthSq() > 0) continue;
    for (let i = 0; i < ix.length; i += 3) {
      const A = ix[i] * 3, B = ix[i + 1] * 3, D = ix[i + 2] * 3;
      test((a[A] + a[B] + a[D]) / 3, (a[A + 1] + a[B + 1] + a[D + 1]) / 3, (a[A + 2] + a[B + 2] + a[D + 2]) / 3);
    }
  }
  return [...hit].flatMap((p) => [Math.round(p.x), Math.round(p.y), Math.round(p.z)]);
}

export interface PostSource { layers?: Record<string, THREE.Object3D[]>; footprints?: readonly { x: number; z: number; kind?: string }[] }

/** Flat [x, z, ...] feet of trackside posts beside the route that can stand in front of a sign. */
export function trackPosts(kit: PostSource | undefined, lines: { center: P[] }[]): number[] {
  const out: number[] = [], seen = new Set<number>();
  const cell = (x: number, z: number) => (Math.floor(x) + 8192) * 16384 + Math.floor(z) + 8192;
  const add = (x: number, z: number) => {
    const k = cell(x, z);
    for (const o of [0, 1, -1, 16384, -16384]) if (seen.has(k + o)) return;
    seen.add(k); out.push(Math.round(x * 10) / 10, Math.round(z * 10) / 10);
  };
  for (const f of kit?.footprints ?? []) if (f.kind === 'lamp' || f.kind === 'sign' || f.kind === 'flag') add(f.x, f.z);
  // Set pieces record no footprints, so also pick up slender upright members that cross sign height.
  const G = 24, near = new Map<number, number>(), gk = (i: number, j: number) => (i + 1024) * 2048 + j + 1024;
  for (const l of lines) for (const p of l.center) {
    const i = Math.floor(p.x / G), j = Math.floor(p.z / G);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) near.set(gk(i + a, j + b), p.y);
  }
  for (const o of kit?.layers?.solid ?? []) {
    const g = (o as THREE.Mesh).geometry, a = g?.getAttribute('position')?.array, ix = g?.index?.array;
    if (!a || !ix || o.position.lengthSq() > 0) continue;
    for (let i = 0; i < ix.length; i += 3) {
      const A = ix[i] * 3, B = ix[i + 1] * 3, D = ix[i + 2] * 3;
      const lo = Math.min(a[A + 1], a[B + 1], a[D + 1]), hi = Math.max(a[A + 1], a[B + 1], a[D + 1]);
      if (hi - lo < 3) continue;
      const x = (a[A] + a[B] + a[D]) / 3, z = (a[A + 2] + a[B + 2] + a[D + 2]) / 3;
      if (Math.max(a[A], a[B], a[D]) - Math.min(a[A], a[B], a[D]) > 0.8 || Math.max(a[A + 2], a[B + 2], a[D + 2]) - Math.min(a[A + 2], a[B + 2], a[D + 2]) > 0.8) continue;
      const y = near.get(gk(Math.floor(x / G), Math.floor(z / G)));
      if (y !== undefined && lo < y + 2.5 && hi > y + 3.5) add(x, z);
    }
  }
  return out;
}
