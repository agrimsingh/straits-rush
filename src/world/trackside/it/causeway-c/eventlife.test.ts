import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { STRIDE } from '../../../lookdev/stretch/dress/geo';
import { ATLAS_USED } from './atlas';
import { corridors } from './corridor';
import { VARIANTS, layout } from './layout';
import type { Yard } from './pen';

const t = trackOf(def)!;

function check(Y: Yard, s0: number, s1: number, step: number, anyPath = false) {
  Y.bake();
  const a = Y.g.b.a; let bad = 0, inside = 0;
  for (let i = 0; i < Y.g.b.n * STRIDE; i += STRIDE * step) {
    if (!Number.isFinite(a[i]! + a[i + 1]! + a[i + 2]! + a[i + 16]!)) { bad++; continue; }
    const l = anyPath ? t.locate(a[i]!, a[i + 1]!, a[i + 2]!) : t.locateOn(0, a[i]!, a[i + 1]!, a[i + 2]!, (s0 + s1) / 2), h = a[i + 1]! - l.y;
    if (Math.abs(l.offset) < l.halfWidth - 0.4 && h > -0.5 && h < 6.5) inside++;
  }
  expect(bad).toBe(0);
  expect(inside).toBe(0);
}

describe('causeway event compounds', () => {
  it('fits its printed matter in one atlas', () => expect(ATLAS_USED).toBeLessThanOrEqual(2048));
  it.each(VARIANTS.filter((v) => v !== 'gallery' && v !== 'lounge'))('%s keeps the driving corridor clear', (v) => {
    const groups = layout(t, v, false), wide = v === 'club' || v === 'paddock';
    if (wide) expect(groups.length).toBeGreaterThan(6); else expect(groups.length).toBe(3);
    for (const { Y, s0, s1, clear } of groups) {
      check(Y, s0, s1, groups.length > 3 ? 23 : 5, !!clear);
      expect(Y.keepOut.length > 0).toBe(wide);
    }
  });
  it.each(['gallery', 'lounge'] as const)('%s lines the corridors without entering the road', (v) => {
    const list = corridors(t, v, false);
    expect(list.length).toBe(3);
    for (const c of list) {
      check(c.Y, c.s0, c.s1, 17);
      expect(c.zones.length).toBeGreaterThan(0);
      for (const b of c.Y.seating) expect(b.s1).toBeGreaterThan(b.s0);
    }
  });
  it('builds nothing where the verge is taken', () => expect(corridors(t, 'gallery', false, { solid: () => true, level: (_x, _z, y) => y })).toEqual([]));
});
