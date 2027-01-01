import { describe, expect, it } from 'vitest';
import { stalls } from '../../../interiors/venues/maxwell/layout';
import { S, STRIDE } from '../../stretch/dress/geo';
import { cell, headOf, HEADS, kitchenOf, SHEET_H, SHEET_USED } from './cells';
import { model, openAt, roadside } from './model';

describe('Maxwell Food Centre in races', () => {
  const levels = [0, 1, 2].map((l) => model(l, 19.3, () => -0.3));

  it('fits its texture sheet and gives every stall a sign and a kitchen', () => {
    expect(SHEET_USED).toBeLessThanOrEqual(SHEET_H);
    for (const s of stalls) {
      expect(headOf(s)).toBeLessThan(HEADS);
      expect(cell(kitchenOf(s))).toHaveLength(4);
    }
  });

  it('gets lighter with distance and stays in budget', () => {
    const [a, b, c] = levels.map((m) => m.g.b.tris);
    expect(a).toBeLessThan(30000);
    expect(b).toBeLessThan(Math.min(a, 8000));
    expect(c).toBeLessThan(Math.min(b, 1500));
  });

  it('writes finite vertices with atlas coordinates inside the sheet', () => {
    for (const { g } of levels) {
      const A = g.b.a;
      let bad = 0;
      for (let i = 0; i < g.b.n * STRIDE; i += STRIDE) {
        for (let k = 0; k < STRIDE; k++) if (!Number.isFinite(A[i + k])) bad++;
        const id = A[i + 12];
        if ((id === S.atlas || id === S.cut || id === S.screen) && (A[i + 6] < 0 || A[i + 6] > 1 || A[i + 7] < 0 || A[i + 7] > 1)) bad++;
      }
      expect(bad).toBe(0);
    }
  });

  it('keeps the evening mix of open and shut stalls', () => {
    const n = stalls.filter((s) => openAt(s, 19.3)).length;
    expect(levels[0].open).toBe(n);
    expect(n).toBeGreaterThan(30);
    expect(n).toBeLessThan(stalls.length);
    expect(levels[0].people.length).toBeGreaterThan(50);
  });

  it('seats a smaller crowd along the side facing the road', () => {
    const few = roadside(levels[0].people, 30), zs = few.map((p) => p.z);
    expect(new Set(few).size).toBe(30);
    expect(few.every((p) => p.x < -8)).toBe(true);
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(50);
  });
});
