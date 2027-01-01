import { describe, expect, it } from 'vitest';
import { FIRST as BASE, FORMS as EARLIER, HOST_INDEX } from '../sitetrees/models';
import { isSited, SETS, setsFor, siteRanges } from '../sitetrees/sets';
import { DIR, FIRST, FORMS, sitetrees2Wanted, TRACK } from './models';
import { PLAN } from './plan';

describe('Shenton Way site trees', () => {
  it('stand inside their stretch, apart and on known models', () => {
    for (const side of PLAN) for (const [i, [s, e, v, h, w]] of side.trees.entries()) {
      expect(s > side.s0 && s < side.s1 && e > 2 && e < side.reach).toBe(true);
      expect(FORMS[v]).toBeDefined();
      expect(h > 5 && h < 20 && w > 1.8 && w < 12).toBe(true);
      for (const o of side.trees.slice(i + 1)) expect(Math.hypot(o[0] - s, o[1] - e)).toBeGreaterThan(2);
    }
  });
  it('keep their variants, pack and impostors apart from other site trees', () => {
    expect(FIRST).toBeGreaterThanOrEqual(BASE + EARLIER.length);
    expect(FIRST + FORMS.length).toBeLessThanOrEqual(256);
    expect(new Set(SETS.map((s) => s.dir)).size).toBe(SETS.length);
    expect(FORMS.some((f) => (EARLIER as readonly string[]).includes(f))).toBe(false);
    expect(isSited(HOST_INDEX, FIRST, 1)).toBe(true);
    expect(isSited(HOST_INDEX, FIRST, 0)).toBe(false);
    const r = [21, 38.5, 77, 187], k = siteRanges(FIRST - BASE, r);
    expect(siteRanges(0, r)).toEqual(r);
    expect(k[0]).toBeGreaterThan(r[0]);
    expect(k.every((d, i) => !i || d > k[i - 1])).toBe(true);
  });
  it('can be switched off on their own', () => {
    expect(sitetrees2Wanted(new URLSearchParams(''))).toBe(true);
    expect(sitetrees2Wanted(new URLSearchParams('sitetrees2=0'))).toBe(false);
    const dirs = (q: string, t: string | null = TRACK) => setsFor(t, new URLSearchParams(q)).map((s) => s.dir);
    expect(dirs('')).toContain(DIR);
    expect(dirs('', null)).toContain(DIR);
    expect(dirs('sitetrees=0')).toContain(DIR);
    expect(dirs('sitetrees=0')).not.toContain(SETS[0].dir);
    expect(dirs('sitetrees2=0')).not.toContain(DIR);
    expect(dirs('', 'marina-night')).toEqual([]);
  });
});
