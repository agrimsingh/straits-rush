import { describe, expect, it } from 'vitest';
import { toWorld } from '../_kit/meta';
import { PHOTO_SOURCES } from './credits';
import { LIGHT_STEPS, lightStep, peopleLight } from './people';
import { hallPeople } from './seating';
import { A, ORIGIN, ROT } from './plan';
import { THRESHOLD, pastThreshold } from './route';
import { raceCrowd } from './sight';

describe('lau-pa-sat hall', () => {
  it('thins only distant or hidden people during races', () => {
    const all = Object.values(hallPeople()).flat(), kept = raceCrowd(all);
    expect(kept.length).toBeLessThan(all.length);
    expect(kept.length).toBeGreaterThan(all.length * 0.7);
  });

  it('moves crowd light from day to night without flicker', () => {
    expect(lightStep(0)).toBe(0);
    expect(lightStep(0.78)).toBe(LIGHT_STEPS);
    expect(lightStep(0.4, 2)).toBe(2);
    expect(peopleLight('diners', 0).skyVis).toBeGreaterThan(peopleLight('diners', LIGHT_STEPS).skyVis!);
  });

  it('puts the threshold on the hall floor at both race gates', () => {
    expect([THRESHOLD.x, THRESHOLD.z, THRESHOLD.rot]).toEqual([ORIGIN[0], ORIGIN[2], ROT]);
    expect(THRESHOLD.d).toBeLessThan(A + 0.4);
    for (const s of [-1, 1]) {
      const [x, , z] = toWorld({ origin: ORIGIN, rotationY: ROT }, [3, 0, s * (THRESHOLD.d + 2)]);
      expect(pastThreshold(x, z)).toBeCloseTo(2);
    }
  });

  it('ships no share-alike imagery', () => {
    for (const s of PHOTO_SOURCES) expect(s.license).toMatch(/^(CC0|CC BY [0-9.]+|Generated)$/);
  });
});
