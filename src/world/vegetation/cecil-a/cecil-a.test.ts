import { afterEach, describe, expect, it } from 'vitest';
import { isSpecies, SPECIES } from '../core/catalog';
import { Crowd, crowdStamp } from './crowd';
import { berth, fitSize } from './index';
import { PLAN } from './plan';

const g = globalThis as { __crowds?: unknown };

describe('cecil-a plan', () => {
  afterEach(() => { delete g.__crowds; });

  it('plants well-formed trees inside the reviewed stretches', () => {
    const used = new Set<number>();
    for (const t of PLAN.trees) {
      expect(isSpecies(t.sp) && ['tree', 'palm'].includes(SPECIES[t.sp].kind)).toBe(true);
      expect(t.s).toBeGreaterThanOrEqual(1700);
      expect(t.s).toBeLessThanOrEqual(2015);
      expect(t.h).toBeGreaterThan(9);
      if (!t.xz) expect(t.e).toBeGreaterThan(1);
      if (t.from !== undefined) {
        expect(PLAN.drop[t.from]).toBeDefined();
        expect(used.has(t.from)).toBe(false);
        used.add(t.from);
      }
    }
  });

  it('keeps sizes within range and tall enough for a narrow berth', () => {
    for (const t of PLAN.trees) {
      const i = SPECIES[t.sp], [k, w] = fitSize(t.sp, i, t.h, t.c);
      expect(k >= 0.5 && k <= 1.6 && w >= 0.7 && w <= 1.35).toBe(true);
      expect(berth(t.sp, k, w)).toBeLessThan(2);
    }
  });

  it('finds spectators near a trunk', () => {
    expect(crowdStamp()).toBe('');
    g.__crowds = { sim: { fans: { sets: new Map([['a', { n: 2, x: [0, 50], y: [4, 4], z: [0, 0] }]]) } } };
    const c = new Crowd([-10, -10, 10, 10]);
    expect(crowdStamp()).toBe('1:2');
    expect(c.count).toBe(1);
    expect(c.near(0.5, 4, 0.5, 1)).toBe(true);
    expect(c.near(2, 4, 0, 1)).toBe(false);
  });
});
