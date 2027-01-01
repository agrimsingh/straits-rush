import { describe, expect, it } from 'vitest';
import type { EnvState } from '../shared';
import { calmSun, DAYFILL, mixedFill, mixedSun, nightFill, dayWeight, fillGain, fillShape, roughGain, sunScale } from './dayfill';

const at = (y: number, overcast = 0) => ({ sunDir: { x: 0, y, z: 0 }, overcast, rain: 0 }) as unknown as EnvState;

describe('dayfill', () => {
  it('lifts and neutralises fill in clear daylight', () => {
    const e = at(0.8), w = dayWeight(e);
    expect(w).toBe(1);
    expect(fillGain(0.5, w)).toBeCloseTo(DAYFILL.fill);
    expect(roughGain(0.675, w)).toBeCloseTo(DAYFILL.rough);
    expect(sunScale(w)).toBeLessThan(1);
    expect(fillShape(e)[0]).toBeCloseTo(DAYFILL.neutral);
  });

  it('trims the photographic sky fill and calms its low sun', () => {
    expect(mixedFill(1, 1, 1)).toBeCloseTo(DAYFILL.photoFill);
    expect(mixedSun(1, 1)).toBe(1);
    const c = { r: 1.5, g: 0.9, b: 0.5 };
    calmSun(c, at(0.2), 1);
    expect(c.r).toBeLessThan(1.5);
    expect(nightFill(at(-0.12))).toBeGreaterThan(1);
    expect(nightFill(at(-0.5))).toBe(1);
  });

  it('drops the daylight terms at sunset, at night and under heavy cloud', () => {
    for (const e of [at(0.02), at(-0.3), at(0.8, 1)]) {
      expect(dayWeight(e)).toBe(0);
      expect(fillGain(0.9, 0)).toBe(0.9);
      expect(roughGain(0.9, 0)).toBe(0.9);
      expect(sunScale(0)).toBe(1);
      expect(fillShape(e)).toEqual([0, 0, 0, 0]);
    }
  });
});
