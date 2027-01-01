import { describe, expect, it } from 'vitest';
import { TEXELS, type Layout, type Row, type Run } from '../layout';
import { STREET_BODY } from '../shader';
import { FH, FW, composeFields } from './atlas';
import { EXTRA, SLOTS, STORE, dOf, packDetail, type Item } from './items';
import { injectDetail } from './shader';

const run = { i0: 0, i1: 299, name: 'Bayfront Avenue', deck: true, groups: [{ n: 2, dir: 1, bus: 0, drop: 0 }, { n: 2, dir: -1, bus: 0, drop: 0 }], median: 2, laneW: 3 } as Run;
const rows = Array.from({ length: 300 }, () => ({ run, left: 7, laneW: 3, w: 1 }) as Row);
const l: Layout = { rows, runs: [run], length: 299, covered: 300 };

describe('street detail', () => {
  it('maps lane coordinates onto the fitted lanes', () => {
    expect(dOf(l, run, 0, 1, 10)).toBe(4);
    expect(dOf(l, run, 1, 0, 10)).toBe(-7);
  });

  it('keeps the street columns and stores glyphs beside them', () => {
    const base = new Float32Array(rows.length * TEXELS * 4).fill(5), [f] = composeFields(['BUS']);
    const it0: Item = { kind: 'glyph', run, g: 0, s0: 10, s1: 13, u0: 0.2, u1: 0.8, ink: 1, p: 0 };
    const p = packDetail(base, TEXELS, l, Array.from({ length: SLOTS + 1 }, () => it0), [f!]);
    expect(p.width).toBe(TEXELS + EXTRA);
    expect(p.data[11 * p.width * 4]).toBe(5);
    expect(p.data[(11 * p.width + TEXELS + 2) * 4]).toBe(SLOTS);
    expect(p.dropped).toBeGreaterThan(0);
    const t = 20 * (FW / 4) + 3, o = (Math.floor(t / STORE) * p.width + p.width - STORE + (t % STORE)) * 4;
    expect(p.data[o]).toBe(f![t * 4]);
    expect(f!.length).toBe(FW * FH);
    expect(Math.max(...f!)).toBeGreaterThan(1);
  });

  it('joins the street shader before its paint is composited', () => {
    const src = injectDetail(`// One or two paving seams\n${STREET_BODY}`);
    expect(src.indexOf('vec4 sd = sdPaint')).toBeGreaterThan(0);
  });

});
