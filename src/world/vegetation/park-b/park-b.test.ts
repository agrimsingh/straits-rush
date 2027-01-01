import { describe, expect, it } from 'vitest';
import { SPECIES } from '../core/catalog';
import { FORMS as SITE_FORMS, HOST } from '../sitetrees/models';
import { SETS, setsFor, siteRanges } from '../sitetrees/sets';
import { DETAIL, DIR, FIRST, FORMS, LEAVES, parkbWanted, SLOT, TRACK } from './models';
import { PLAN } from './plan';

describe('Straits View trees', () => {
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
    expect(SITE_FORMS.length).toBeLessThanOrEqual(SLOT);
    expect(FIRST + FORMS.length).toBeLessThanOrEqual(256);
  });
  it('load as their own set and keep near foliage to it', () => {
    const set = SETS.find((s) => s.dir === DIR)!;
    expect([set.base, set.forms.length, set.sprays]).toEqual([LEAVES.base, LEAVES.count, true]);
    for (const o of SETS) if (o !== set) expect(o.base + o.forms.length <= SLOT || o.base >= SLOT + FORMS.length).toBe(true);
    const r = siteRanges(SLOT, [22, 40, 80, 187]);
    expect(r[0]).toBeCloseTo(22 * DETAIL[0]);
    expect(r.every((d, i) => !i || d > r[i - 1])).toBe(true);
    expect(setsFor(TRACK, new URLSearchParams('parkb=0')).map((s) => s.dir)).not.toContain(DIR);
  });
  it('can be switched off', () => {
    expect(parkbWanted(new URLSearchParams(''))).toBe(true);
    expect(parkbWanted(new URLSearchParams('parkb=0'))).toBe(false);
  });
});
