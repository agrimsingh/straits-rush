import { forkRng } from '../../race/rng';
// Extra synthetic courses exercising features the shared fixtures lack.
import { buildCourse, createCourseWorld, type Course, type CoursePoint } from '../../race/course';
import type { KartWorld } from '../../race/kart';

const P = (x: number, z: number, o: Partial<CoursePoint> = {}): CoursePoint => ({ x, z, ...o });
const arc = (cx: number, cz: number, R: number, a0: number, sweep: number, o: Partial<CoursePoint> = {}) =>
  Array.from({ length: 9 }, (_, i) => { const a = a0 + (sweep * i) / 8; return P(cx + R * Math.cos(a), cz - R * Math.sin(a), o); });
const straight = (x0: number, z0: number, x1: number, z1: number, n: number, o: Partial<CoursePoint> = {}) =>
  Array.from({ length: n }, (_, i) => P(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, o));

/** Short walled loop with a tight hairpin and a ramp on the main straight. */
export function technicalCourse(): Course {
  const w: Partial<CoursePoint> = { edge: 'wall', runoff: 1, halfWidth: 7 };
  const main = [
    ...straight(0, 0, 0, -240, 12, w),
    ...arc(14, -240, 14, Math.PI, -Math.PI, w),
    ...straight(28, -228, 28, -60, 8, w),
    ...arc(68, -60, 40, Math.PI, Math.PI / 2, w),
    ...straight(80, -20, 120, -20, 3, w),
    ...arc(120, 5, 25, Math.PI / 2, -Math.PI, w),
    ...straight(110, 30, 30, 30, 5, w),
    ...arc(30, 0, 30, -Math.PI / 2, -Math.PI / 2, w).slice(0, 8),
  ];
  const r0 = 95, r1 = 115;
  return buildCourse({ id: 'ai_technical', name: 'Technical', closed: true, laps: 1, main, pickups: [], features: [{ kind: 'ramp', route: 0, s0: r0, s1: r1, offset: 0, halfWidth: 7 }] }, (c) => {
    const base = createCourseWorld(c);
    const world: KartWorld = Object.create(base);
    world.ground = (x, y, z, up, out) => {
      const g = base.ground(x, y, z, up, out);
      if (g && Math.abs(x) < 12 && -z > r0 && -z < r1) { g.y += ((-z - r0) / (r1 - r0)) * 1.5; g.ramp = true; g.launch = 8; }
      return g;
    };
    return world;
  });
}

/** Gentle generated loop of long sweeping bends. */
export function flowingCourse(seed = 5): Course {
  const rng = forkRng(seed, 'ai-flowing'), dir = rng.chance(0.5) ? 1 : -1;
  const amp = rng.range(0.05, 0.18), f = 2 + Math.floor(rng.next() * 3), ph = rng.range(0, 6);
  const main = Array.from({ length: 120 }, (_, i) => {
    const a = (dir * i * Math.PI * 2) / 120, r = 230 * (1 + amp * Math.sin(a * f + ph) + 0.08 * Math.sin(a * 5 + ph * 2));
    return P(r * Math.cos(a) * 1.2, r * Math.sin(a) * 0.9, { edge: 'wall', runoff: 2, halfWidth: 8.5 });
  });
  return buildCourse({ id: `ai_flowing_${seed}`, name: 'Flowing', closed: true, laps: 1, main, pickups: [] });
}

/** Straight sprint with a side branch whose nominal split and merge lie `shift` metres off its real ends. */
export function shiftedBranchCourse(shift: number): Course {
  const w: Partial<CoursePoint> = { edge: 'verge', runoff: 2, halfWidth: 8 };
  const main = straight(0, 0, 0, -620, 31, w);
  const points = Array.from({ length: 11 }, (_, i) => P(-3 - 18 * Math.sin((i / 10) * Math.PI), -200 - i * 20, w));
  return buildCourse({ id: `ai_shifted_${shift}`, name: 'Shifted', closed: false, main, pickups: [], branches: [{ id: 'side', kind: 'alternate', points, p0: 200 + shift, p1: 400 + shift }] });
}
