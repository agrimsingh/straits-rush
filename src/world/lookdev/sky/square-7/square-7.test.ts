import { describe, expect, it } from 'vitest';
import { buildSite, onEastWing } from './mall';

describe('square-7', () => {
  it('keeps three LODs inside the skyline budget', () => {
    const lods = [0, 1, 2].map((l) => buildSite(l));
    for (const m of lods) expect([...m.pos, ...m.nrm, ...m.uv, ...m.kind, ...m.col, ...m.lit].every(Number.isFinite)).toBe(true);
    expect(lods[0].tris).toBeLessThan(40000);
    expect(lods[1].tris).toBeLessThan(10000);
    expect(lods[2].tris).toBeLessThan(2000);
    expect(lods[2].tris).toBeLessThan(lods[1].tris);
  });
  it('replaces only the east wing of the landed roofs', () => {
    expect(onEastWing(650, -800)).toBe(true);
    expect(onEastWing(480, -830)).toBe(false);
  });
});
