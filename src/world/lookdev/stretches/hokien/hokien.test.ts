import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/river-run/track';
import { AT, AXIS_S, HOKIEN, S0, S1, along, leftOf } from './plan';

describe('hokien stretch', () => {
  const t = trackOf(def)!;
  it('keeps its markings aligned with the route', () => {
    for (const s of [320, 400, 470]) {
      const p = t.pointAt(0, s, 2);
      expect(Math.abs(along(HOKIEN, p.x, p.z) + AXIS_S - s)).toBeLessThan(1);
      expect(Math.abs(leftOf(HOKIEN, p.x, p.z) - 2)).toBeLessThan(0.5);
    }
  });
  it('covers the Hokien anchors', () => {
    const A = t.data.paths[0].anchors;
    expect(A.t2).toBeGreaterThan(S0); expect(A.t3).toBeLessThan(S1);
    expect(AT.zebra).toBeGreaterThan(A.hok2);
  });
});
