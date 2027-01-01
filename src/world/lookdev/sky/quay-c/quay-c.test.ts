import { describe, expect, it } from 'vitest';
import { GROUPS, IDS, model } from './model';

describe('quay-c cluster', () => {
  const { m, tris, spans } = model();
  it('replaces only its own buildings', () => {
    expect(new Set(IDS).size).toBe(7);
    expect(spans.length).toBe(GROUPS.length);
  });
  it('keeps three levels of detail inside the cluster budget', () => {
    expect(tris[0]).toBeGreaterThan(tris[1]);
    expect(tris[1]).toBeGreaterThan(tris[2]);
    expect(tris[1]).toBeLessThanOrEqual(30000);
    expect(tris[2]).toBeLessThanOrEqual(6000);
  });
  it('emits finite geometry', () => {
    expect(m.pos.every(Number.isFinite)).toBe(true);
    expect(m.t.data.every(Number.isFinite)).toBe(true);
    expect(m.uv.every(Number.isFinite)).toBe(true);
  });
});
