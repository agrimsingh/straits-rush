import { describe, expect, it } from 'vitest';
import { SPECIES } from '../core/catalog';
import { FIRST, FORMS, HOST, sitetreesWanted } from './models';
import { PLAN } from './plan';

describe('site trees', () => {
  it('stand inside their stretch, apart and on known models', () => {
    for (const side of PLAN) for (const [i, [s, e, v, h, w]] of side.trees.entries()) {
      expect(s > side.s0 && s < side.s1 && e > 2 && e < side.reach).toBe(true);
      expect(FORMS[v]).toBeDefined();
      expect(h > 5 && h < 20 && w > 2 && w < 16).toBe(true);
      for (const o of side.trees.slice(i + 1)) expect(Math.hypot(o[0] - s, o[1] - e)).toBeGreaterThan(4);
    }
  });
  it('keep their variants clear of the host species', () => {
    expect(SPECIES[HOST].variants).toBeLessThan(FIRST);
    expect(FIRST + FORMS.length).toBeLessThanOrEqual(256);
  });
  it('can be switched off', () => {
    expect(sitetreesWanted(new URLSearchParams(''))).toBe(true);
    expect(sitetreesWanted(new URLSearchParams('sitetrees=0'))).toBe(false);
  });
});
