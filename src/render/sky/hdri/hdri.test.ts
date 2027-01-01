import { describe, expect, it } from 'vitest';
import { evaluateSky, lum } from '../model';
import { LOOK, applyHdri, blendAt, coverage } from './model';

const fair = { dayOfYear: 363, cloudCover: 0.1, overcast: 0, rain: 0, haze: 0.9 };

describe('photographic sky', () => {
  it('fills every env value across the day', () => {
    let prev = 0;
    for (let h = 0; h <= 24; h += 0.05) {
      const inp = { ...fair, hours: h };
      const s = evaluateSky(inp);
      const f = applyHdri(s, inp);
      expect(f.weight).toBe(1);
      for (const v of [...s.sky, ...s.horizon, ...s.sunGlow, ...s.lightColor, ...f.lighting.ground, ...f.lighting.urban, s.exposure, s.lightIntensity]) {
        expect(Number.isFinite(v) && v >= 0).toBe(true);
      }
      expect(lum(s.lightColor)).toBeCloseTo(1, 3);
      expect(s.exposure).toBeGreaterThan(0.8);
      expect(s.exposure).toBeLessThan(8);
      const l = lum(s.sky);
      if (prev) expect(Math.abs(Math.log(l / prev))).toBeLessThan(0.5);
      prev = l;
    }
  });

  it('blends continuously over elevation', () => {
    const share = (e: number) => { const { a, b, t } = blendAt(e); return { [a.id]: 1 - t, ...(a === b ? {} : { [b.id]: t }) } as Record<string, number>; };
    for (let e = -20; e < 80; e += 0.1) {
      const p = share(e), q = share(e + 0.1);
      for (const k of new Set([...Object.keys(p), ...Object.keys(q)])) expect(Math.abs((p[k] ?? 0) - (q[k] ?? 0))).toBeLessThan(0.05);
    }
  });

  it('keeps the true sun and aligns the dome to it', () => {
    const inp = { ...fair, hours: 17.8 };
    const s = evaluateSky(inp);
    const dir = [...s.lightDir];
    const f = applyHdri(s, inp);
    expect(s.lightDir).toEqual(dir);
    const u = Math.atan2(s.sun.x, -s.sun.z) / (2 * Math.PI) + 0.5 - f.turn;
    expect(((u % 1) + 1) % 1).toBeCloseTo(0.5, 5);
  });

  it('holds the fill steady when the visible sky is lifted', () => {
    const inp = { ...fair, hours: 19.4 };
    const lit = () => { const s = evaluateSky(inp); const f = applyHdri(s, inp); return { sky: lum(s.sky), fill: lum(s.sky) * lum(f.lighting.gain) }; };
    const before = lit(), level = LOOK.level;
    LOOK.level = level.map(([e, v]) => [e, v * 2]);
    const after = lit();
    LOOK.level = level;
    expect(after.sky / before.sky).toBeCloseTo(2, 2);
    expect(after.fill / before.fill).toBeCloseTo(1, 2);
  });

  it('passes through sunset between afternoon and dusk', () => {
    expect(blendAt(0).a.id).toBe('sunset');
    expect(blendAt(0).t).toBe(0);
    const inp = { ...fair, hours: 18.5 };
    expect(lum(applyHdri(evaluateSky(inp), inp).tint)).toBeCloseTo(1, 3);
  });

  it('hands heavy weather back to the procedural sky', () => {
    const inp = { ...fair, hours: 14, cloudCover: 1, overcast: 0.88, rain: 0.7, haze: 1.9 };
    expect(coverage(inp)).toBe(0);
    const s = evaluateSky(inp), before = [...s.sky];
    applyHdri(s, inp);
    expect(s.sky).toEqual(before);
  });
});
