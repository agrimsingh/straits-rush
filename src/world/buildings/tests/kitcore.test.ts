import { describe, expect, it } from 'vitest';
import { autoRelief } from '../core/autorelief';
import { PROFILES, bayGrid, bevelBlock, bevelBox, closeOnly, closeSwap, defineModule, louvres, modelledFacade, moulding, railing, revealBox, stamp, surround } from '../core/detail';
import { facadeLayout } from '../core/facade';
import type { FacadeSpec } from '../core/facade';
import type { BuildCtx } from '../core/kit';
import { bakeOcclusion } from '../core/occlusion';
import { FM_GLASS, SCANS } from '../core/scans';
import { K_FACADE, Sink } from '../core/sink';
import type { Frame, MeshData } from '../core/sink';
import type { Pattern } from '../core/types';

const F: Frame = { x: 0, y: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: 1, len: 12 };
const spec = (pattern: Pattern, o: Partial<FacadeSpec> = {}): FacadeSpec => ({
  pattern, mat: 'concrete', bay: 3, floor: 3.5, win: [0.6, 0.55], sill: 0.25, recess: 0.2, split: [2, 1], group: 1,
  wall: '#a0a0a0', trim: '#c0c0c0', frame: '#404040', glass: '#405060', wear: 0.3, lit: 0.4, warm: 0.5, glow: '#ffffff', glowMode: 'none',
  interior: 'office', groundY: 0, height: 20, seed: 3, ...o,
});
const ctxOf = (g: Sink, close: boolean) => { g.closeOn = close; return { g, close, lod: 0 } as unknown as BuildCtx; };

/** Area of facade triangles facing +z, and whether every triangle's winding agrees with its normal. */
function check(d: MeshData, idx: Uint32Array, c = [0, 0, 0]) {
  let area = 0, agree = 0, outward = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, e] = [idx[i], idx[i + 1], idx[i + 2]].map((v) => [d.pos[v * 3], d.pos[v * 3 + 1], d.pos[v * 3 + 2]]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const v = idx[i] * 4;
    if (n[0] * d.nrm[v] + n[1] * d.nrm[v + 1] + n[2] * d.nrm[v + 2] >= -1e-6) agree++;
    if (n[0] * (a[0] - c[0]) + n[1] * (a[1] - c[1]) + n[2] * (a[2] - c[2]) > 0) outward++;
    if (d.kind[v] === K_FACADE) area += n[2] / 2;
  }
  return { area, agree: agree / (idx.length / 3), outward: outward / (idx.length / 3) };
}

describe('kit core', () => {
  it('packs scan and room choices', () => {
    const g = new Sink(), s = g.addFacade(spec('grid', { scan: 'marble', rooms: 'lobby', autoRelief: false }));
    const L = facadeLayout(g.raw().fac, s);
    expect(SCANS[L.scan - 1]).toBe('marble'); expect(L.auto).toBe(false); expect(L.decorated).toBe(false);
    g.surf({ scan: 'bronze', color: '#806040' }); g.rect(F, 0, 0, 1, 1);
    expect(SCANS[g.build().nrm[3] - 1]).toBe('bronze');
  });

  it('keeps the base mesh and swaps in modelled facades that cover the same area', () => {
    for (const p of ['grid', 'ribbon', 'vertical', 'punched', 'mullion', 'fins', 'bands', 'balcony'] as Pattern[]) for (const group of [1, 2]) {
      const g = new Sink(), s = g.addFacade(spec(p, { group: p === 'grid' || p === 'punched' ? group : 1 }));
      expect(modelledFacade(ctxOf(g, true), F, s, 3, 0, 0, 12, 14)).toBe(true);
      const d = g.build(), c = d.close!.chunks[0];
      expect(d.tris).toBe(2); expect(c.hide).toEqual([0, 6]);
      const r = check(d, d.close!.idx);
      expect(r.agree, p).toBe(1);
      expect(r.area, p).toBeGreaterThan(12 * 14 * 0.93); expect(r.area, p).toBeLessThan(12 * 14 * 1.001);
      expect(d.pos.every(Number.isFinite)).toBe(true);
    }
  });

  it('falls back to the base when the close tier is off', () => {
    const g = new Sink(), ctx = ctxOf(g, false);
    expect(closeOnly(ctx, () => { throw new Error('no'); })).toBe(false);
    closeSwap(ctx, (q) => q.rect(F, 0, 0, 1, 1), () => { throw new Error('no'); });
    const d = g.build(); expect(d.tris).toBe(2); expect(d.close).toBeUndefined();
  });

  it('emits outward-facing helpers', () => {
    const g = new Sink(); bevelBox(g, F, 0, 0, 0, 2, 1, 0.5, { bevel: 0.05, faces: 63 });
    let d = g.build(); expect(check(d, d.idx, [1, 0.5, 0.25])).toMatchObject({ agree: 1, outward: 1 });
    const h = new Sink(); bevelBlock(h, 0, 0, 0, 2, 2, 1, 0.6, 0.8, 0.1);
    d = h.build(); expect(check(d, d.idx, [0, 1, 0])).toMatchObject({ agree: 1, outward: 1 });
    const r = new Sink(); revealBox(r, F, { s0: 0, h0: 0, s1: 2, h1: 2 }, 0.5, { bevel: 0.05 });
    d = r.build(); expect(check(d, d.idx, [1, 1, 0.5])).toMatchObject({ agree: 1, outward: 0 });
    const m = new Sink(); moulding(m, F, 0, 4, 0, PROFILES.band(0.2, 0.4));
    d = m.build(); expect(check(d, d.idx, [2, 0.2, 0.05])).toMatchObject({ agree: 1, outward: 1 });
    const o = new Sink(); louvres(o, F, { s0: 0, h0: 0, s1: 2, h1: 1 }); railing(o, F, 0, 3, 0); surround(o, F, { s0: 0, h0: 0, s1: 1, h1: 2 });
    d = o.build(); expect(check(d, d.idx).agree).toBe(1);
  });

  it('stamps modules across a bay grid', () => {
    const mod = defineModule((g, f) => bevelBox(g, f, 0, 0, 0, 1, 1, 1), { mat: 'stone', color: '#998877' });
    const g = new Sink(), grid = bayGrid(0, 0, 9, 6, 3, 3);
    expect([grid.cols, grid.rows]).toEqual([3, 2]);
    grid.each((c, i) => stamp(g, mod, F, c.s0 + 1.5, c.h0, 0, [i % 2 ? -1 : 1, 1, 1]));
    const d = g.build(); expect(d.tris).toBe(mod.tris * 6); expect(check(d, d.idx).agree).toBe(1);
  });

  it('models flat facades automatically and leaves blocked cells alone', () => {
    const g = new Sink(), s = g.addFacade(spec('punched'));
    g.facadeRect(F, s, 3, 0, 0, 12, 7);
    g.surf('paint', '#ff0000'); g.rect(F, 0, 0.5, 3, 3, 0.02);
    autoRelief(g, 0, g.indexCount, 5000);
    const d = g.build(); expect(d.close?.chunks.length).toBe(1);
    let glass = 0;
    for (const v of d.close!.idx) if (d.nrm[v * 4 + 3] === FM_GLASS) { glass++; expect(d.pos[v * 3] < 3 && d.pos[v * 3 + 1] < 3.5).toBe(false); }
    expect(glass).toBeGreaterThan(0);
  });

  it('occludes inside corners and leaves open walls clear', () => {
    const g = new Sink();
    g.rect(F, 0, 0, 10, 10);
    const inner: Frame = { x: 0, y: 0, z: 10, tx: 0, tz: -1, nx: 1, nz: 0, len: 10 };
    g.rect(inner, 0, 0, 10, 10);
    const v = g.vertexCount; g.rect(F, 0.1, 4, 1, 5, 0.01);
    const w = g.vertexCount; g.rect(F, 7, 4, 8, 5, 0.01);
    bakeOcclusion(g, 0, 0);
    const d = g.build();
    expect(d.tint[v * 4 + 3]).toBeLessThan(230); expect(d.tint[(w + 1) * 4 + 3]).toBe(255);
  });
});
