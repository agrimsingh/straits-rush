import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompressedArrayTexture, WebGLRenderer } from 'three';
import { contactFor } from './contact';
import { cachedGround } from './groundCache';
import { uploadPaced } from './library';
import type { PreparedModel } from './merge';
import { QUAD, quadCorners } from './store';
import { variesAlongRun, weatherField } from './weathering';

const model = { min: [-1.5, 0, -0.4], max: [1.5, 0.8, 0.4], height: 12 } as unknown as PreparedModel;

describe('realism', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('varies drapes along their run', () => {
    expect(variesAlongRun('drape')).toBe(true);
    expect(variesAlongRun('segment')).toBe(false);
  });

  it('grounds rooted plants only', () => {
    expect(contactFor(model, 'drape')).toBeNull();
    expect(contactFor(model, 'climber')).toBeNull();
    const seg = contactFor(model, 'segment')!;
    expect(seg.hx).toBeGreaterThan(1.5);
    expect(seg.hx).toBeLessThan(1.8);
    expect(seg.hz).toBeGreaterThan(0.4);
    expect(contactFor(model, 'tree')!.cx).toBe(0);
  });

  it('regroups triangles into quads without changing winding', () => {
    const norm = (a: number, b: number, c: number) => { const t = [a, b, c], i = t.indexOf(Math.min(a, b, c)); return [t[i], t[(i + 1) % 3], t[(i + 2) % 3]].join(); };
    const I = [0, 1, 2, 0, 2, 3, 10, 11, 12, 4, 5, 6, 6, 5, 7];
    const C = quadCorners(I), got: string[] = [];
    expect(C.length).toBe(12);
    for (let q = 0; q < C.length; q += 4) for (let k = 0; k < 6; k += 3) {
      const [a, b, c] = QUAD.slice(k, k + 3).map((j) => C[q + j]);
      if (a !== b && b !== c && a !== c) got.push(norm(a, b, c));
    }
    const want: string[] = [];
    for (let k = 0; k < I.length; k += 3) want.push(norm(I[k], I[k + 1], I[k + 2]));
    expect(got.sort()).toEqual(want.sort());
  });

  it('reuses ground samples until the ground changes', () => {
    let v = 0, calls = 0;
    const g = cachedGround({ cover: (x) => { calls++; return x * 4 + v; }, height: (x, z) => x + z, version: () => v, surface: (_x, _z, y) => (y > 5 ? 'road' : 'grass') });
    g.version();
    expect(g.cover(10.25, -3.75)).toBe(41); expect(g.cover(10.25, -3.75)).toBe(41); expect(calls).toBe(1);
    expect(g.cover(10.3, 0)).toBeCloseTo(41.2);
    expect(g.height(4, 8)).toBe(12);
    expect(g.surface!(1.25, 1.25, 2)).toBe('grass'); expect(g.surface!(1.25, 1.25, 9)).toBe('road');
    expect(g.surface!(1.4, 1.3, 2)).toBe('grass');
    v = 1; g.version();
    expect(g.cover(10.25, -3.75)).toBe(42);
  });

  it('fills every weathering channel', () => {
    const f = weatherField();
    for (let c = 0; c < 4; c++) {
      const ch = f.filter((_, i) => i % 4 === c);
      expect(Math.min(...ch)).toBe(0);
      expect(Math.max(...ch)).toBe(255);
    }
  });

  it('uploads compressed layers a slice at a time', async () => {
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0));
    const log: number[][] = [];
    const r = {
      initTexture: (t: CompressedArrayTexture) => { log.push(t.source.dataReady ? [...t.layerUpdates] : [-1]); t.clearLayerUpdates(); },
      getContext: () => ({ flush() {} }),
    } as unknown as WebGLRenderer;
    const chain = () => [{ w: 4, h: 4, data: new Uint8Array(16) }];
    const t = await uploadPaced(r, [chain(), chain(), chain()], true, 1, 37496, 32);
    expect(log).toEqual([[-1], [0, 1], [2], []]);
    expect((t.mipmaps[0] as { data: unknown }).data).toBeNull();
  });
});
