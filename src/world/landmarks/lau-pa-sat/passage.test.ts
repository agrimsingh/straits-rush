import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { toWorld } from '../_kit/meta';
import { buildLod } from '../_kit/runtime';
import build from './build';
import meta from './meta';
import { BAYS, CEIL, COLUMNS, FLOOR, ROUTE, edgeDist, octDist } from './plan';
import { TRACK } from './route';
import { BEARINGS } from './support';

const samples = TRACK.slice(0, -1).flatMap((a, i) => [0, 0.5].map((t) => a.map((v, j) => v + (TRACK[i + 1][j] - v) * t)));

describe('lau-pa-sat', () => {
  const col = meta.collisions[0];
  const W = (x: number, z: number) => { const [wx, y, wz] = toWorld(meta, [x, FLOOR, z]); return { x: wx, y, z: wz }; };

  it('keeps the passage free of colliders and supported by the floor', () => {
    expect(ROUTE[0][1]).toBeGreaterThan(ROUTE[ROUTE.length - 1][1]);
    for (const [x, z, hw] of samples) {
      expect(col.wallAt!(W(x, z), hw), `at ${x},${z}`).toBeNull();
      if (octDist(x, z) < 34) expect(col.groundAt!({ ...W(x, z), y: W(x, z).y + 0.1 }, 0.5)!.y).toBeCloseTo(W(x, z).y);
    }
    expect(meta.colliders.length).toBeLessThanOrEqual(80);
  });

  it('carries every truss left without a column', () => {
    const orphans = COLUMNS.filter((c) => c.hung && (c.tall || BAYS.slice(0, 3).includes(c.d)));
    expect(BEARINGS.map((b) => b.col)).toHaveLength(orphans.length);
  });

  it.each([[0, 'medium'], [0, 'ultra'], [1, 'medium']] as const)('keeps LOD%i %s geometry out of the passage', async (lod, tier) => {
    const { root } = await buildLod({ ...meta, ...build }, lod, 'high', tier);
    const hits = new Set<string>();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const lo = FLOOR + 0.05;
    root.traverse((o) => {
      const g = (o as THREE.Mesh).geometry; if (!g) return;
      const P = g.attributes.position, I = g.index!;
      for (let i = 0; i < I.count; i += 3) {
        a.fromBufferAttribute(P, I.getX(i)); b.fromBufferAttribute(P, I.getX(i + 1)); c.fromBufferAttribute(P, I.getX(i + 2));
        if (Math.min(a.y, b.y, c.y) >= CEIL + 0.02 || Math.max(a.y, b.y, c.y) <= lo) continue;
        const L = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
        if (edgeDist(a.x, a.z) > L + 0.2) continue;
        const n = Math.min(40, Math.max(1, Math.ceil(L / 0.4)));
        for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
          const s = u / n, t = v / n, x = a.x + (b.x - a.x) * s + (c.x - a.x) * t, y = a.y + (b.y - a.y) * s + (c.y - a.y) * t, z = a.z + (b.z - a.z) * s + (c.z - a.z) * t;
          if (y > lo && y < CEIL + 0.02 && hits.size < 20 && edgeDist(x, z) < 0.2) hits.add(`${x.toFixed(0)},${y.toFixed(1)},${z.toFixed(0)}`);
        }
      }
    });
    expect([...hits]).toEqual([]);
  }, 60000);
});
