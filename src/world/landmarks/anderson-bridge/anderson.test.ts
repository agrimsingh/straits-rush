import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { driveProblems, geometryProblems, lods } from '../_river-bridges/check';
import { toWorld } from '../_kit/meta';
import build from './build';
import { ABUT, ARCH_C, BRACES, deckY, GX, LANE, LANE_HALF, nodeZ, PZ, topY, WATER } from './layout';
import meta from './meta';

describe('anderson-bridge', () => {
  it('is drivable in both carriageways and lands at ground level', () => {
    expect(meta.world.paths).toHaveLength(2);
    for (const { points: p } of meta.world.paths) { expect(p[0][1]).toBe(4); expect(p[p.length - 1][1]).toBe(4); }
    expect(driveProblems(meta, 0.7)).toEqual([]);
  });
  it('keeps karts between the girders and owns the span', () => {
    const W = (x: number, y: number, z: number) => { const [a, b, c] = toWorld(meta, [x, y, z]); return { x: a, y: b, z: c }; };
    const c = meta.collisions[0];
    expect(c.wallAt!(W(0.8, 1.2, 0), 0.5)).not.toBeNull();
    expect(c.exclusiveAt!(W(4, 1.2, 0))).toBe(true);
    expect(c.exclusiveAt!(W(4, 0, 34))).toBe(false);
  });
  it('keeps crowd anchors on the deck', () => {
    const crowd = (meta.anchors ?? []).filter((a) => a.kind === 'crowd');
    expect(crowd.length).toBeGreaterThan(0);
    for (const a of crowd) expect(Math.abs(Math.abs(a.pos[0]) - LANE) + a.radius!).toBeLessThan(LANE_HALF);
  });
  it('shows outward faces and leaves headroom over the corridors', async () => {
    for (const [l, { root }] of (await lods(meta, build)).entries()) {
      root.updateMatrixWorld(true);
      const hit = (o: number[], d: number[]) => new THREE.Raycaster(new THREE.Vector3(...o), new THREE.Vector3(...d)).intersectObject(root, true)[0]?.point;
      expect(hit([LANE, 3, 3], [0, -1, 0])?.y, `deck LOD${l}`).toBeCloseTo(deckY(3), 1);
      expect(hit([GX, 12, 3], [0, -1, 0])?.y, `chord top LOD${l}`).toBeCloseTo(topY(3), 0);
      for (const s of [-1, 1]) {
        expect(hit([s * 20, topY(3) - 0.4, 3], [-s, 0, 0])?.x, `chord side LOD${l}`).toBeCloseTo(s * (GX + 0.4), 0);
        expect(hit([0, 3.5, s * 45], [0, 0, -s])?.z, `pier LOD${l}`).toBeCloseTo(s * (PZ + 0.9), 0);
        expect(hit([s * (ARCH_C + 2), 3, s * 45], [0, 0, -s])?.z, `arch LOD${l}`).toBeCloseTo(s * (PZ + 0.95), 0);
        expect(hit([3, -2.5, 0], [0, 0, s])?.z, `abutment LOD${l}`).toBeCloseTo(s * ABUT, 0);
      }
      expect(hit([3.3, -3, 4.4], [0, 1, 0]), `soffit LOD${l}`).toBeDefined();
      for (const z of [-12.5, -9.33, -6.22, 0, 6.22, 9.33, 12.5]) for (const x of [-GX, -8.2, -4.6, 0, 3.45, GX]) {
        expect(hit([x, WATER, z], [0, 1, 0])!.y - WATER, `boat clearance LOD${l}`).toBeGreaterThan(3.1);
      }
      if (l === 0) for (const z of BRACES.map(nodeZ)) for (const o of [-3.2, -1.6, 0, 1.6, 3.2]) {
        const y = hit([LANE + o, deckY(z) + 0.5, z], [0, 1, 0])?.y;
        expect(y! - deckY(z)).toBeGreaterThan(5.2);
      }
    }
  }, 60000);
  it('builds every LOD within budget', async () => { expect(await geometryProblems(meta, build)).toEqual([]); });
});
