import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { LOOKS } from '../../../../render/post/look';
import { Grade } from '../../trials/fixtures/grade';
import { Grade as Neighbour } from '../../trials/fixtures2/grade';
import { Circuit } from './circuit';
import { LANES, LANE_S0, LANE_STEP } from './lanes';
import { GANTRIES, S0, S1, gradeAt } from './plan';
import { Run } from './run';

describe('flyer stretch', () => {
  const t = trackOf(def)!;
  const R = new Run(t, S0, S1, { surface: () => ({ y: 4, kind: 'paved' }), building: () => false });
  it('blends in and out at both ends', () => {
    expect(gradeAt(S0 - 200, 0)).toBe(0);
    expect(gradeAt(S0 - 45, 0)).toBeGreaterThan(0.2);
    expect(gradeAt(4100, 0)).toBe(1);
    expect(gradeAt(S1 + 200, 0)).toBe(0);
  });
  it('keeps the real lane counts inside the corridor', () => {
    const at = (s: number) => LANES[Math.round((s - LANE_S0) / LANE_STEP)];
    expect(at(4100)[2]).toBe(2);
    expect(at(4100).slice(4, 6)).toEqual([0, 2]);
    expect(at(4280)[2]).toBe(3);
    LANES.forEach(([l, w, n], i) => { const hw = R.hw(LANE_S0 + i * LANE_STEP); expect(Math.max(l, w * n - l)).toBeLessThan(hw); });
  });
  it('dresses the run clear of decks and pads', () => {
    for (const g of GANTRIES) expect(R.headroom(g, g, 10)).toBe(Infinity);
    const r: [number, number, number, number] = [0, 0, 1, 1];
    const c = new Circuit(R, { board: [r], brake: [r], marshal: [r], signal: [r] }, false, []);
    expect(c.fans.length).toBeGreaterThan(800);
    expect(c.lights.length).toBeGreaterThan(20);
    expect(R.pads.length).toBe(2);
  });
  it('holds the same exposure after a jump from a neighbouring stretch', () => {
    const o = { autoExposure: true, exposureBias: 0, contrast: 1, bloomIntensity: 1 }, post = { getOptions: () => ({ ...o }), setOptions: (n: object) => Object.assign(o, n) };
    const mine = new Grade(post), other = new Neighbour(post), to = { ev: -0.9, contrast: 1.08, bloom: 0.8 };
    const frame = (a: number, b: number) => { mine.yield(); other.yield(); mine.apply(a, to); other.apply(b, -0.9, 1.1); return [LOOKS.night.lo, LOOKS.night.hi, o.exposureBias]; };
    const fresh = frame(1, 0);
    frame(0, 1);
    expect(frame(1, 0)).toEqual(fresh);
    expect(fresh).toEqual([-0.9, -0.9, 0]);
    mine.release(); other.release();
  });
});
