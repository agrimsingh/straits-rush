import { afterEach, describe, expect, it } from 'vitest';
import type { BuildCtx } from '../core/kit';
import { Sink } from '../core/sink';
import type { Frame } from '../core/sink';
import { RECIPES } from '../kits/concrete/modular-sites';
import { mergePlacements } from './merge';
import type { Library } from './merge';
import { MODULES, STRIDE, dropPlacements, fitRun, modulesOn, placeModule, placementCount, setModulesEnabled, takePlacements } from './place';

const F: Frame = { x: 10, y: 4, z: 20, tx: 1, tz: 0, nx: 0, nz: 1, len: 30 };
const ctxOf = (lod = 0) => ({ lod, g: new Sink(0, 0), b: { id: 'w1' } }) as unknown as BuildCtx;
afterEach(() => setModulesEnabled(false));

// one triangle in module space
const lib: Library = {
  pos: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]), nrm: Int8Array.from([0, 0, 127, 0, 0, 0, 127, 0, 0, 0, 127, 0]),
  uv: new Uint16Array(6), aux: Uint8Array.from([0, 128, 0, 0, 0, 128, 0, 0, 0, 128, 0, 80]), idx: Uint32Array.from([0, 1, 2]),
  modules: { 'lobby-glass': { lo: [0, 0, 0], hi: [1, 1, 0], lods: [[0, 3], [0, 3]] } },
};

describe('modules', () => {
  it('only runs near the camera once loaded', () => {
    expect(modulesOn(ctxOf())).toBe(false);
    setModulesEnabled(true);
    expect(modulesOn(ctxOf())).toBe(true);
    expect(modulesOn(ctxOf(1))).toBe(false);
  });

  it('maps openings through scale and mirroring', () => {
    const ctx = ctxOf(), m = MODULES['lobby-glass'], r = m.panes[0];
    const p = placeModule(ctx, 'lobby-glass', F, 2, 1, -3, { w: m.w * 2, flip: true }).panes[0];
    expect(p[0]).toBeCloseTo(2 + m.w * 2 - r[2] * 2);
    expect(p[1]).toBeCloseTo(1 + r[1]);
    expect(p[4]).toBeCloseTo(-3 + r[4]);
    expect(fitRun('lobby-glass', 19, 6).n).toBe(3);
  });

  it('drops placements of a failed kit', () => {
    const ctx = ctxOf();
    placeModule(ctx, 'lobby-glass', F, 0, 0);
    const n = placementCount(ctx.g);
    placeModule(ctx, 'lobby-glass', F, 6, 0);
    dropPlacements(ctx.g, n);
    const P = takePlacements(ctx.g)!;
    expect(P.data.length).toBe(STRIDE);
    expect(P.owners.w1[1]).toBe(1);
  });

  it('merges placements and keeps mirrored faces outward', () => {
    const ctx = ctxOf();
    placeModule(ctx, 'lobby-glass', F, 0, 0, 0, { flip: true, shelter: 1 });
    const M = mergePlacements(lib, takePlacements(ctx.g)!);
    expect(M.spans[0]).toMatchObject({ id: 'w1', near: 3, far: 3 });
    const [a, b, c] = Array.from(M.idx.slice(0, 3), (i) => Array.from(M.pos.slice(i * 3, i * 3 + 3)));
    expect(a[0]).toBeCloseTo(10 + MODULES['lobby-glass'].w);
    expect((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])).toBeGreaterThan(0);
    expect(Array.from({ length: 3 }, (_, i) => M.aux[i * 4 + 3]).sort((x, y) => x - y)).toEqual([127, 127, 255]);
  });

  it('models relief in every ground and upper wall near the camera', () => {
    for (const [id, m] of Object.entries(MODULES)) {
      if (m.kind !== 'ground' && m.kind !== 'upper') continue;
      expect(m.back + m.out, id).toBeGreaterThanOrEqual(0.02);
      expect(m.tris[1], id).toBeLessThanOrEqual(m.tris[0]);
    }
  });

  it('recipes name modules that exist', () => {
    const walk = (v: unknown, key = '') => {
      if (typeof v === 'string' && ['m', 'col', 'soffit', 'pave', 'fill', 'bays', 'entry'].includes(key)) expect(MODULES, v).toHaveProperty(v);
      else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
    };
    walk(RECIPES);
  });
});
