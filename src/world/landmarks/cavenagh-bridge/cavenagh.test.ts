import { describe, expect, it } from 'vitest';
import { driveProblems, geometryProblems } from '../_river-bridges/check';
import { toWorld } from '../_kit/meta';
import build from './build';
import meta from './meta';

describe('cavenagh-bridge', () => {
  it('is drivable bank to bank and lands at ground level', () => {
    const p = meta.world.paths[0].points;
    expect(p[0][1]).toBe(4); expect(p[p.length - 1][1]).toBe(4);
    expect(driveProblems(meta)).toEqual([]);
  });
  it('contains karts on the deck and owns the span', () => {
    const W = (x: number, y: number, z: number) => { const [a, b, c] = toWorld(meta, [x, y, z]); return { x: a, y: b, z: c }; };
    const c = meta.collisions[0];
    expect(c.wallAt!(W(3.0, 0.8, 0), 0.5)).not.toBeNull();
    expect(c.exclusiveAt!(W(0, 0.8, 0))).toBe(true);
    expect(c.exclusiveAt!(W(0, 0, 36))).toBe(false);
  });
  it('builds every LOD within budget', async () => { expect(await geometryProblems(meta, build)).toEqual([]); });
});
