import { describe, expect, it } from 'vitest';
import { build } from './model';

describe('crossst-2', () => {
  it('keeps the cluster inside the shared triangle budget', () => {
    const tris = ([0, 1, 2] as const).map((l) => { const k = build(l); expect(k.m.pos.every(Number.isFinite)).toBe(true); return k.m.tris; });
    expect(tris[0]).toBeLessThanOrEqual(20000);
    expect(tris[1]).toBeLessThanOrEqual(8000);
    expect(tris[2]).toBeLessThanOrEqual(1500);
    expect(tris[0]).toBeGreaterThan(tris[1]);
    expect(tris[1]).toBeGreaterThan(tris[2]);
  });
});
