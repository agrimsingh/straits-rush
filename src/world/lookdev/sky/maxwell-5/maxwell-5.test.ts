import { describe, expect, it } from 'vitest';
import { STRIDE } from '../../stretch/dress/geo';
import { model } from './build';

describe('maxwell-5 Chinatown Complex', () => {
  const lods = [0, 1, 2].map((l) => model({}, false, l));
  const tris = lods.map((m) => m.body.tris + m.print.tris);
  it('keeps three levels of detail inside the cluster budget', () => {
    expect(tris[0]).toBeGreaterThan(tris[1]);
    expect(tris[1]).toBeGreaterThan(tris[2]);
    expect(tris[0]).toBeLessThanOrEqual(60000);
    expect(tris[1]).toBeLessThanOrEqual(15000);
    expect(tris[2]).toBeLessThanOrEqual(3000);
    expect(lods[1].print.tris + lods[2].print.tris).toBe(0);
  });
  it('emits finite geometry', () => {
    for (const m of lods) for (const b of [m.body, m.print]) expect(b.a.subarray(0, b.n * STRIDE).every(Number.isFinite)).toBe(true);
  });
});
