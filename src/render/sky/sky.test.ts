import { describe, expect, it } from 'vitest';
import { moonPosition, solarNoon, sunPosition } from './index';
import { evaluateSky, lum } from './model';

const DEG = 180 / Math.PI;

function crossing(day: number, from: number, to: number): number {
  let a = from, b = to;
  const up = sunPosition(a, day).elevation < sunPosition(b, day).elevation;
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    const above = sunPosition(m, day).elevation * DEG > -0.27;
    if (above === up) b = m; else a = m;
  }
  return a;
}

describe('Singapore sun path', () => {
  it('matches local solar noon, sunrise and sunset all year', () => {
    for (let d = 1; d <= 365; d += 15) {
      expect(solarNoon(d)).toBeGreaterThan(12.75);
      expect(solarNoon(d)).toBeLessThan(13.35);
      expect(Math.abs(crossing(d, 5, 9) - 7.05)).toBeLessThan(0.3);
      expect(Math.abs(crossing(d, 17, 21) - 19.1)).toBeLessThan(0.3);
      expect(sunPosition(solarNoon(d), d).elevation * DEG).toBeGreaterThan(64);
    }
  });

  it('uses +X east and -Z north', () => {
    expect(sunPosition(8, 80).x).toBeGreaterThan(0.9);
    expect(sunPosition(18, 80).x).toBeLessThan(-0.9);
    expect(sunPosition(13, 172).z).toBeLessThan(-0.3); // June: sun to the north
    expect(sunPosition(13, 355).z).toBeGreaterThan(0.3); // December: sun to the south
    for (const p of [sunPosition(10, 100), moonPosition(22, 100)]) expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(1, 6);
  });
});

describe('sky lighting model', () => {
  const at = (hours: number, o = {}) => evaluateSky({ hours, dayOfYear: 266, cloudCover: 0.1, overcast: 0, rain: 0, haze: 1, ...o });

  it('follows the scene lighting conventions', () => {
    const noon = at(13), dusk = at(19), night = at(23);
    expect(noon.lightIntensity).toBeGreaterThan(3.7);
    expect(noon.lightIntensity).toBeLessThan(4.3);
    expect(noon.exposure).toBeCloseTo(1, 1);
    expect(noon.night).toBe(0);
    expect(dusk.exposure).toBeGreaterThan(1.5);
    expect(dusk.exposure).toBeLessThan(2.6);
    expect(night.night).toBe(1);
    expect(night.exposure).toBeGreaterThanOrEqual(4);
    expect(night.exposure).toBeLessThanOrEqual(8);
    expect(lum(night.sky)).toBeGreaterThan(0.005);
    expect(lum(night.sky)).toBeLessThan(0.03);
    expect(lum(noon.horizon)).toBeGreaterThan(lum(noon.sky));
    expect(dusk.lightColor[2]).toBeLessThan(noon.lightColor[2]);
  });

  it('dims the sun and thickens fog in bad weather', () => {
    const fair = at(13, { cloudCover: 0 }), storm = at(13, { cloudCover: 1, overcast: 1, rain: 1 });
    expect(storm.lightIntensity).toBeLessThan(fair.lightIntensity * 0.1);
    expect(storm.fogDensity).toBeGreaterThan(fair.fogDensity * 4);
  });

  it('leaves a warm afterglow in the west at late blue hour', () => {
    const s = evaluateSky({ hours: 19.4, dayOfYear: 363, cloudCover: 0.1, overcast: 0, rain: 0, haze: 0.9 });
    expect(s.glowDir[0]).toBeLessThan(-0.8);
    expect(s.sunGlow[0]).toBeGreaterThan(s.sunGlow[2] * 2);
    expect(s.sky[2]).toBeGreaterThan(s.sky[0] * 3);
    expect(lum(s.sky)).toBeLessThan(0.035);
    expect(s.duskHaze).toBeGreaterThan(0.9);
    expect(at(13).duskHaze).toBe(0);
  });

  it('changes smoothly through dusk', () => {
    let prev = at(18);
    for (let h = 18.01; h < 20.5; h += 0.01) {
      const s = at(h);
      for (const v of [s.lightIntensity, s.exposure, ...s.sky, ...s.horizon, ...s.sunGlow, ...s.cloudSun]) expect(Number.isFinite(v)).toBe(true);
      expect(Math.abs(s.lightIntensity - prev.lightIntensity)).toBeLessThan(0.15);
      // Up to about 10% per 36 s on the steep fall into a deep blue hour.
      expect(Math.abs(Math.log(lum(s.sky) / lum(prev.sky)))).toBeLessThan(0.11);
      expect(Math.abs(s.exposure / prev.exposure - 1)).toBeLessThan(0.04);
      prev = s;
    }
  });
});
