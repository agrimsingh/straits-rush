import { describe, expect, it } from 'vitest';
import { compileTrack, makeSurfaceHit, rampHeight, rampProfile, type TrackSpec } from './index';
import { findSeamLeaks } from './seams';

const straight = (more: Partial<TrackSpec>): TrackSpec => ({ id: 'r', name: 'r', closed: false, start: 60, defaults: { width: 20 }, main: [[0, 0], [0, -600]], ...more });

describe('ramp sides', () => {
  it('eases open sides down to the road', () => {
    const t = compileTrack(straight({ ramps: [{ at: 300, width: 6, height: 1, length: 9 }] }), { geometryOnly: true });
    const r = t.data.ramps[0], g = makeSurfaceHit();
    expect(r.bevelL).toBeCloseTo(2.5);
    expect(rampHeight(r, 1, 0)).toBe(rampProfile(1, 1));
    expect(rampHeight(r, 1, 5.5)).toBe(0);
    let prev = 1;
    for (let x = 3; x <= 6; x += 0.05) {
      const p = t.pointAt(0, 299.99, x);
      const h = t.ground(p.x, p.y + 2, p.z, 1, g)!.y - p.y;
      expect(Math.abs(h - prev)).toBeLessThan(0.04);
      prev = h;
    }
  });
  it('leaves full-width ramps and walled sides square', () => {
    const t = compileTrack(straight({ defaults: { width: 20, shoulder: 0 }, ramps: [{ at: 200 }, { at: 400, width: 5, offset: 99 }] }), { geometryOnly: true });
    expect([t.data.ramps[0].bevelL, t.data.ramps[0].bevelR]).toEqual([0, 0]);
    expect(t.data.ramps[1].bevelL).toBe(0);
    expect(t.data.ramps[1].bevelR).toBeGreaterThan(0);
  });
});

describe('wall seams at junctions', () => {
  it('keeps karts in around splits and merges', () => {
    for (const [funnel, o, from, to, m] of [[2.5, -8, 200, 400, 50], [4, -8, 150, 450, 80], [4, -8, 120, 480, 100]]) {
      const t = compileTrack({ id: 's', name: 's', defaults: { width: 16, walls: true }, main: [[0, 0], [0, -300], [300, -300], [300, 0]],
        branches: [{ id: 'b', kind: 'skill', from, to, points: [[m, m - 300]], funnel, fromOffset: o, toOffset: o, defaults: { width: 8 } }] }, { geometryOnly: true });
      expect(findSeamLeaks(t, 0.95, 40)).toEqual([]);
    }
  });
});
