import { describe, expect, it } from 'vitest';
import { CYCLE, pairedCost, stallCleared } from './ablation';

describe('paired ablation', () => {
  it('finds the cost through a periodic pattern and a lone outlier', async () => {
    let frame = 0, on = true, calls = 0;
    const host = { sample: async (n: number) => {
      let t = 0;
      for (let i = 0; i < n; i++) t += 10 + (frame++ % CYCLE) + (on ? 1.5 : 0);
      return t / n + (++calls === 4 ? 20 : 0);
    } };
    const off = () => { on = false; return () => { on = true; }; };
    const carry = { last: null as number | null };
    expect(await pairedCost(host, off, carry)).toBeCloseTo(1.5);
    expect(await pairedCost(host, off, carry)).toBeCloseTo(1.5);
    expect(on).toBe(true);
  });
  it('restores state when sampling fails', async () => {
    let on = true;
    const host = { sample: async () => { if (!on) throw new Error('x'); return 5; } };
    await expect(pairedCost(host, () => { on = false; return () => { on = true; }; }, { last: null })).rejects.toThrow();
    expect(on).toBe(true);
    expect(await pairedCost({ sample: async () => null }, () => () => {}, { last: null })).toBe(0);
  });
});

describe('stallCleared', () => {
  it('rejects sets where unrelated layers each save half the frame', () => {
    expect(stallCleared([10.2, 0, 0.48, 9.5, 3.5, 10.4, 10.3, 9.8, 9.6, 5.5, 0.25], 20)).toBe(true);
    expect(stallCleared([1, 1.2, 2, 3], 20)).toBe(true);
  });
  it('keeps plausible sets', () => {
    expect(stallCleared([3.1, 1, 0.15, 0.04, 0.84, 1.37, 1.07, 0.03, 0.2, 0.08], 13)).toBe(false);
    expect(stallCleared([3, 3, 3], 4)).toBe(false);
  });
});
