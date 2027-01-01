import { describe, expect, it } from 'vitest';
import { FIRST as BASE } from '../sitetrees/models';
import { SETS, setsFor, siteRanges } from '../sitetrees/sets';
import { DIR, FIRST, FORMS, hokienWanted, TRACK } from './models';
import { PLAN } from './plan';

describe('Upper Hokien Street trees', () => {
  it('stand inside their stretch on known models', () => {
    for (const side of PLAN) for (const [i, [s, v, h, w]] of side.trees.entries()) {
      expect(s > 298 && s < 486).toBe(true);
      expect(FORMS[v]).toBeDefined();
      expect(h > 7 && h < 15 && w > 4 && w < 11).toBe(true);
      if (i) expect(s).toBeGreaterThan(side.trees[i - 1][0]);
    }
  });
  it('keep their variants, pack and impostors apart from other site trees', () => {
    const mine = SETS.find((s) => s.dir === DIR)!;
    expect(mine.base).toBe(FIRST - BASE);
    expect(FIRST + FORMS.length).toBeLessThanOrEqual(256);
    for (const o of SETS) if (o !== mine) {
      expect(mine.base >= o.base + o.forms.length || o.base >= mine.base + FORMS.length).toBe(true);
      expect(FORMS.some((f) => o.forms.includes(f))).toBe(false);
    }
    const r = [21, 38.5, 77, 187], k = siteRanges(mine.base, r);
    expect(k[0]).toBeGreaterThan(r[0]);
    expect(k.every((d, i) => !i || d > k[i - 1])).toBe(true);
  });
  it('can be switched off', () => {
    expect(hokienWanted(new URLSearchParams(''))).toBe(true);
    expect(hokienWanted(new URLSearchParams('hokientrees=0'))).toBe(false);
    const dirs = (q: string, t: string | null = TRACK) => setsFor(t, new URLSearchParams(q)).map((s) => s.dir);
    expect(dirs('')).toContain(DIR);
    expect(dirs('', null)).toContain(DIR);
    expect(dirs('hokientrees=0')).not.toContain(DIR);
    expect(dirs('', 'skyline-glide')).not.toContain(DIR);
  });
});
