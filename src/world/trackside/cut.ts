// Removes kit triangles where another system draws its own content.
import * as THREE from 'three';
import type { TracksideCut } from './types';

/** Collapse matching triangles in place. Returns their original indices and an undo. */
export function cutTriangles(g: THREE.BufferGeometry, c: TracksideCut): { gone: number[]; undo(): void } | null {
  const P = g.attributes.position, I = g.index;
  if (!P || !I) return null;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = c.box;
  if (!g.boundingBox!.intersectsBox(b)) return null;
  const A = I.array as Uint16Array | Uint32Array, gone: number[] = [], at: number[] = [];
  for (let i = 0; i < A.length; i += 3) {
    const p = A[i]!, q = A[i + 1]!, r = A[i + 2]!;
    if (p === q) continue;
    const x = (P.getX(p) + P.getX(q) + P.getX(r)) / 3, z = (P.getZ(p) + P.getZ(q) + P.getZ(r)) / 3;
    if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) continue;
    if (!c.hit(x, (P.getY(p) + P.getY(q) + P.getY(r)) / 3, z, p, g)) continue;
    at.push(i); gone.push(p, q, r); A[i + 1] = A[i + 2] = p;
  }
  if (!at.length) return null;
  I.needsUpdate = true;
  return { gone, undo() { at.forEach((i, k) => { A[i + 1] = gone[k * 3 + 1]!; A[i + 2] = gone[k * 3 + 2]!; }); I.needsUpdate = true; } };
}
