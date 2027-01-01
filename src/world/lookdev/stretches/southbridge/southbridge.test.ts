import { describe, expect, it } from 'vitest';
import { across, along, at, kerbL, kerbR, mid } from './frame';
import { FRONTS } from './fronts';

describe('southbridge stretch', () => {
  it('round-trips the street frame', () => {
    const p = at(120, 7);
    expect(along(p[0], p[2])).toBeCloseTo(120); expect(across(p[0], p[2])).toBeCloseTo(7);
  });
  it('keeps every front behind the kerb with a unique address', () => {
    expect(new Set(FRONTS.map((f) => f.a)).size).toBe(FRONTS.length);
    for (const f of FRONTS) {
      const a = (f.a0 + f.a1) / 2;
      expect(f.a1).toBeGreaterThan(f.a0);
      if (f.d < mid(a)) expect(f.d).toBeLessThan(kerbL(a)); else expect(f.d).toBeGreaterThan(kerbR(a));
    }
  });
});
