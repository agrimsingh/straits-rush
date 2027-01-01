import { describe, expect, it } from 'vitest';
import type { Building } from '../../../buildings/core/types';
import { packBundle, unpackBundle } from './bundle';
import { Kit } from './kit';
import { LOOK } from './look';
import { MODELS } from './models';

describe('rafflescity-a', () => {
  it('keeps the cluster inside the shared triangle budget', () => {
    const b = [{ parts: [{ onGround: true, top: 30 }] }] as unknown as Building[];
    const tris = ([0, 1, 2] as const).map((l) => { const k = new Kit(l, 0); MODELS[0].build(k, LOOK, b); expect(k.g.pos.every(Number.isFinite)).toBe(true); return k.tris; });
    expect(tris[0]).toBeLessThanOrEqual(40000);
    expect(tris[1]).toBeLessThanOrEqual(30000);
    expect(tris[2]).toBeLessThanOrEqual(6000);
    expect(tris[0]).toBeGreaterThan(tris[1]);
    expect(tris[1]).toBeGreaterThan(tris[2]);
  });
  it('lights the distant Swissôtel on one shared grid', () => {
    const b = [{ parts: [{ onGround: true, top: 30 }] }] as unknown as Building[];
    const k = new Kit(2, 0); MODELS[0].build(k, LOOK, b);
    const T = k.table.data, rows = new Set<number>(), levels = new Set<number>();
    // Slots are 24 floats; a 195 m grid is the Swissôtel shaft.
    for (let i = 0; i < T.length; i += 24) if (T[i + 3] >= 200 && Math.abs(T[i + 13] - 195) < 0.1) { rows.add(T[i + 15]); levels.add(T[i + 4]); }
    expect([...rows]).toEqual([Math.round(65 / LOOK.farPitch)]);
    expect(levels.size).toBe(4);
  });
  it('round-trips LOD blobs through the bundle', () => {
    const buf = packBundle([], [['a', new Uint8Array([1, 2])], ['b', new Uint8Array([3])]]);
    const B = unpackBundle(buf.buffer as ArrayBuffer);
    expect([...new Uint8Array(B.blob('a')!)]).toEqual([1, 2]);
    expect([...new Uint8Array(B.blob('b')!)]).toEqual([3]);
    expect(B.blob('c')).toBeNull();
  });
});
