import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { packAtlas } from '../../trial/perf/blocks';
import { Indices } from './indices';
import { lasts, Pace } from './pace';
import { ByRow, Rows } from './rows';
import { packVertex, readVertex } from './vertex';

describe('trim2', () => {
  it('stores opaque atlases in half the bytes with the same colours', () => {
    const data = new Uint8Array(16 * 16 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 37) % 256));
    const img = { w: 16, h: 16, data };
    for (const [full, half] of [['albedo', 'opaque'], ['data', 'grey']] as const) {
      const A = packAtlas(img, full), B = packAtlas(img, half);
      expect(B.length).toBe(A.length);
      A.forEach((m, l) => {
        const b = B[l]!.data;
        expect(b.length * 2).toBe(m.data.length);
        for (let k = 0; k < b.length / 8; k++) expect(Array.from(b.subarray(k * 8, k * 8 + 8))).toEqual(Array.from(m.data.subarray(k * 16 + 8, k * 16 + 16)));
      });
    }
  });

  it('packs a vertex into 16 bytes', () => {
    const W = new Uint32Array(4), p = new Float32Array(3), n = new Float32Array(5);
    for (const v of [[0.6, 0, 0.8], [-0.48, 0.6, -0.64], [0, -1, 0]]) {
      packVertex(W, 0, -0.31, 1.72, 0.123, v[0]!, v[1]!, v[2]!, 100, (12345 | (54321 << 16)) >>> 0, 30, 7, 200, 0);
      readVertex(W, 0, p, 0, n, 0);
      expect(p[0]).toBeCloseTo(-0.31, 3); expect(p[1]).toBeCloseTo(1.72, 3); expect(p[2]).toBeCloseTo(0.123, 3);
      expect(n[0]! * v[0]! + n[1]! * v[1]! + n[2]! * v[2]!).toBeGreaterThan(0.999);
      expect(n[3]).toBeCloseTo(12345 / 65535, 5); expect(n[4]).toBeCloseTo(54321 / 65535, 5);
      const w = W[3]!;
      expect([w & 31, (w >>> 5) & 31, (w >>> 10) & 255, (w >>> 18) & 255, (w >>> 26) & 15]).toEqual([30, 7, 200, 100, 0]);
    }
  });

  it('grows the index buffer up to its limit', () => {
    const g = new THREE.BufferGeometry(), I = new Indices(g, 100, 10);
    expect(I.room(30).length).toBeGreaterThanOrEqual(30);
    expect(I.room(100).length).toBe(100);
    expect(g.index!.array).toBe(I.data);
  });

  it('keeps rows and leaves the list alone when the order changes', () => {
    const R = new Rows(3), L = new ByRow<{ index: Uint32Array }>(3), a = {}, b = {}, c = {}, d = {};
    const P = { index: Uint32Array.from([0, 1, 2]) }, Q = { index: Uint32Array.from([3, 4, 5]) };
    const frame = (list: [object, typeof P][]) => { R.begin(); L.begin(); for (const [w, p] of list) L.add(p, R.take(w)); return L.changed(); };
    expect(frame([[a, P], [b, Q]])).toBe(true);
    expect(frame([[b, Q], [a, P]])).toBe(false);
    const D = new Uint32Array(9);
    expect(L.write(D)).toBe(6);
    expect(Array.from(D.subarray(0, 6))).toEqual([0, 1, 2, (1 << 18) + 3, (1 << 18) + 4, (1 << 18) + 5]);
    expect(frame([[a, P]])).toBe(true);
    expect(frame([[a, P], [c, Q], [d, Q]])).toBe(true);
    expect(new Set(R.taken).size).toBe(3);
  });

  it('reuses a pose only briefly and for the same motion', () => {
    expect(lasts(5, false)).toBe(0); expect(lasts(15, true)).toBe(0);
    const k = new Pace(); k.stamp(1, 10, 3, null);
    expect(k.holds(1.01, 11, 0.05, 3, null, 1)).toBe(true);
    expect(k.holds(1.1, 11, 0.05, 3, null, 1)).toBe(false);
    expect(k.holds(1.01, 11, 0.05, 4, null, 1)).toBe(false);
    expect(k.holds(1.01, 13, 0.05, 3, null, 1)).toBe(false);
  });
});
