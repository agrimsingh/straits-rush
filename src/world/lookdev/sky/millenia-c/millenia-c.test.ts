import { describe, expect, it } from 'vitest';
import { CELLS_W, cellTable, MILLENIA, OCCUPANCY } from './fit';
import { FRAG_PARS } from './glsl';
import { buildTowers } from './towers';

describe('millenia-c', () => {
  it('keeps three LODs inside the skyline budget', () => {
    const lods = [0, 1, 2].map((l) => buildTowers(l));
    for (const m of lods) expect([...m.pos, ...m.nrm, ...m.uv].every(Number.isFinite)).toBe(true);
    expect(lods[0].tris).toBeLessThan(80000);
    expect(lods[1].tris).toBeLessThan(15000);
    expect(lods[2].tris).toBeLessThan(3000);
  });
  it('lights about the measured share of windows', () => {
    const t = cellTable(); let lit = 0, n = 0;
    for (let y = 0; y < MILLENIA.lower + MILLENIA.upper; y++) for (let x = 0; x < 64; x++) { n++; if (t[(y * CELLS_W + x) * 4] > 0) lit++; }
    expect(Math.abs(lit / n - OCCUPANCY.millenia.share)).toBeLessThan(0.08);
  });
  it('finds the city glass helpers', () => { expect(FRAG_PARS).toContain('bTowers'); });
});
