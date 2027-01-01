import { describe, expect, it } from 'vitest';
import type { TrackRuntime } from '../../trackTypes';
import { buildCourse } from '../course';
import { courseFromTrack, trackFromCourse } from './track';

describe('courseFromTrack', () => {
  for (const closed of [false, true]) it(`keeps course distance equal to track distance over hills (${closed ? 'loop' : 'sprint'})`, () => {
    const main = closed ? [{ x: 0, z: 0 }, { x: 0, z: -300 }, { x: 300, z: -300 }, { x: 300, z: 0 }] : [{ x: 0, z: 0 }, { x: 0, z: -800 }];
    const src = buildCourse({ id: 'hill', name: 'Hill', closed, main, pickups: [], branches: closed ? [] : [{ id: 'side', kind: 'alternate', points: [{ x: 0, z: -500 }, { x: 30, z: -600 }, { x: 0, z: -700 }] }] });
    const base = trackFromCourse(src);
    // A runtime that measures distance along the ground while the road climbs steeply.
    const lift = (s: number) => (s < 100 ? 0 : s < 300 ? (s - 100) * 0.6 : 120);
    const t: TrackRuntime = { ...base, sampleAt(s, route) { const m = base.sampleAt(s, route); return { ...m, center: { ...m.center, y: lift(m.s) } }; } };
    const c = courseFromTrack(t);
    for (const q of c.routes[0].samples) {
      const p = base.sampleAt(q.s).center;
      expect(Math.hypot(p.x - q.pos.x, p.z - q.pos.z)).toBeLessThan(0.5);
    }
    for (const r of c.routes.slice(1)) {
      const a = r.samples[0].pos;
      expect(Math.abs(c.locateOn(0, a.x, a.y, a.z, r.p0).p - r.p0)).toBeLessThan(0.5);
    }
  });
});
