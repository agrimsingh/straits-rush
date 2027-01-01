import { describe, expect, it } from 'vitest';
import { createImage } from '../eval/lib/png';
import targets from './targets.json';
import indoor from './indoor.json';
import type { ShotSet } from './lib';
import { KEYS, bands, check, measure, sceneAt, type Target } from './tone';

const T = targets as unknown as Record<string, Target>;

describe('lookdev tone', () => {
  it('measures grey and colour', () => {
    const g = measure(createImage(32, 18, [128, 128, 128, 255]));
    expect(g.p50).toBeCloseTo(128, 0);
    expect(g.chroma).toBeLessThan(0.5);
    expect(g.contrast).toBeLessThan(0.5);
    expect(measure(createImage(32, 18, [200, 120, 40, 255])).warmth).toBeGreaterThan(20);
  });
  it('flags values outside the band', () => {
    const t = measure(createImage(8, 8, [100, 100, 100, 255]));
    const target = { n: 3, label: 'x', bands: bands([90, 100, 110].map((v) => ({ ...t, p50: v }))) };
    expect(check(t, target)).toEqual([]);
    expect(check({ ...t, p50: 200 }, target)[0]).toMatchObject({ metric: 'p50', side: 'high' });
  });
  it('has targets for every scene in use', () => {
    for (const t of Object.values(T)) for (const k of KEYS) expect(t.bands[k][0]).toBeLessThanOrEqual(t.bands[k][2]);
    for (let h = 0; h < 24; h += 0.5) expect(T[sceneAt(h)]).toBeTruthy();
    for (const s of (indoor as unknown as ShotSet).shots) expect(s.place && s.ref && T[s.scene!] && (s.stationView || (s.eye && s.at))).toBeTruthy();
  });
});
