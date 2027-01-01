import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildLod } from '../_kit/runtime';
import build from './build';
import meta from './meta';
import { HALL, REAR_HALL, Y } from './plan';

describe('buddha-tooth-relic-temple', () => {
  it.each([[0, 'medium'], [0, 'ultra'], [1, 'medium']] as const)('keeps exterior geometry out of both hall volumes (LOD%i, %s)', async (lod, tier) => {
    const { root } = await buildLod({ ...meta, ...build }, lod, 'high', tier);
    const vol = (x: number, z0: number, z1: number, top: number) => new THREE.Box3(new THREE.Vector3(-x + 0.05, Y.floor + 0.05, z0 + 0.05), new THREE.Vector3(x - 0.05, top - 0.05, z1 - 0.05));
    const boxes = [vol(HALL.x, HALL.z0, HALL.z1, HALL.top), vol(REAR_HALL.x, REAR_HALL.z0, HALL.z0, REAR_HALL.top)];
    const tri = new THREE.Triangle(), hits = new Set<string>();
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (!g) return;
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.name.startsWith('contents:')) return;
      const P = g.attributes.position, I = g.index!;
      for (let i = 0; i < I.count && hits.size < 12; i += 3) {
        tri.a.fromBufferAttribute(P, I.getX(i)); tri.b.fromBufferAttribute(P, I.getX(i + 1)); tri.c.fromBufferAttribute(P, I.getX(i + 2));
        if (boxes.some((b) => b.intersectsTriangle(tri))) hits.add(`${tri.a.x.toFixed(1)},${tri.a.y.toFixed(1)},${tri.a.z.toFixed(1)}`);
      }
    });
    expect([...hits]).toEqual([]);
  }, 60000);
});
