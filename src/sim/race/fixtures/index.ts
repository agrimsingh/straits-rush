// Synthetic courses for tests and headless batches.
import { buildCourse, type Course, type CourseFeature, type CoursePoint } from '../course';
import type { CoinSpot } from '../kart';

const P = (x: number, z: number, o: Partial<CoursePoint> = {}): CoursePoint => ({ x, z, ...o });

function withCoins(c: Course): Course {
  const coins: CoinSpot[] = [];
  let k = 0;
  for (let s = c.startP + 120; s < c.finishP - 40; s += 200, k++)
    for (let i = 0; i < 5; i++) {
      const q = c.poseAt(0, s + i * 4, ((k % 3) - 1) * 4);
      coins.push({ id: coins.length, x: q.x, y: q.y + 0.7, z: q.z });
    }
  c.world.coins = coins;
  return c;
}

function densify(pts: CoursePoint[], closed: boolean): CoursePoint[] {
  const out: CoursePoint[] = [];
  pts.forEach((a, i) => {
    out.push(a);
    if (!closed && i === pts.length - 1) return;
    const b = pts[(i + 1) % pts.length];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 16);
    for (let k = 1; k < n; k++) out.push({ ...a, x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  });
  return out;
}

function pads(desc: Parameters<typeof buildCourse>[0], at: [number, number][], dense = false): Course {
  if (dense) desc.main = densify(desc.main, desc.closed);
  const probe = buildCourse(desc);
  desc.features = [
    ...(desc.features ?? []),
    ...at.map(([f, o]): CourseFeature => ({ kind: 'boostPad', route: 0, s0: probe.startP + f * probe.lapLength, s1: probe.startP + f * probe.lapLength + 5, offset: o, halfWidth: 2.5 })),
  ];
  return withCoins(buildCourse(desc));
}

/** Mixed loop, about 1.6 km, with a grass boost shortcut and an alternate branch. */
function loop(): Course {
  const d: Parameters<typeof buildCourse>[0] = 
    {
      id: 'test_loop',
      name: 'Test Loop',
      closed: true,
      laps: 2,
      main: [
        P(0, 0), P(0, -120), P(0, -220, { edgeR: 'wall', runoffR: 0 }), P(-20, -280, { edge: 'wall', runoff: 0 }), P(-80, -300), P(-150, -290),
        P(-200, -250), P(-210, -190), P(-240, -150), P(-310, -150), P(-370, -200), P(-430, -200), P(-470, -150),
        P(-470, -40), P(-460, 60), P(-420, 120), P(-340, 130), P(-270, 100), P(-210, 120, { y: 3 }), P(-150, 170, { y: 5 }), P(-80, 180, { y: 3 }), P(-20, 140), P(0, 80),
      ],
      branches: [
        { id: 'cut', kind: 'shortcut', boosts: 1, gain: 1.5, risk: 0.2, capacity: 3, boostAt: 8, points: [P(-148, -291), P(-185, -240, { halfWidth: 4, surface: 'grass', runoff: 3 }), P(-235, -195, { halfWidth: 4, surface: 'grass', runoff: 3 }), P(-265, -160, { halfWidth: 5 }), P(-300, -149)] },
        { id: 'split', kind: 'alternate', gain: 0.2, risk: 0.05, points: [P(-470, -120), P(-495, -70, { halfWidth: 6, edge: 'wall', runoff: 0 }), P(-495, 0, { halfWidth: 6, edge: 'wall', runoff: 0 }), P(-462, 55)] },
      ],
    };
  for (const q of [...d.main, ...d.branches!.flatMap((b) => b.points)]) { q.x *= 0.85; q.z *= 0.85; }
  d.laps = 3;
  return pads(d, [[0.08, 3], [0.55, -3]]);
}

/** Point-to-point run, about 2.4 km, partly on water. */
function sprint(): Course {
  const pts: CoursePoint[] = [];
  for (let i = 0; i <= 18; i++) {
    const z = -i * 90;
    const x = i < 2 ? 0 : Math.sin(i * 0.8) * 70 + Math.sin(i * 0.27) * 60;
    const water = i >= 7 && i < 11;
    pts.push(P(x, z, { surface: water ? 'water' : 'road', edge: water ? 'drop' : i >= 12 && i < 15 ? 'wall' : 'verge', runoff: water ? 4 : i >= 12 && i < 15 ? 3 : 6, halfWidth: water ? 12 : 9 }));
  }
  pts.push(P(pts[pts.length - 1].x, pts[pts.length - 1].z - 120));
  return pads({ id: 'test_sprint', name: 'Test Sprint', closed: false, main: pts, startP: 60 }, [[0.15, 0], [0.7, 3]]);
}

/** Walled city-style loop of 90 degree corners with drop edges along one side. */
function streets(): Course {
  const w: Partial<CoursePoint> = { edge: 'wall', runoff: 1.5, halfWidth: 8.5 };
  const d: Partial<CoursePoint> = { edgeL: 'wall', runoffL: 1, edgeR: 'drop', runoffR: 0, halfWidth: 9 };
  const corner = (cx: number, cz: number, a0: number, sweep: number, o = w, R = 40) =>
    [0, 0.25, 0.5, 0.75, 1].map((u) => {
      const a = a0 + sweep * u;
      return P(cx + R * Math.cos(a), cz - R * Math.sin(a), o);
    });
  const H = Math.PI / 2;
  return pads(
    {
      id: 'test_streets',
      name: 'Test Streets',
      closed: true,
      laps: 2,
      main: [
        P(300, 200, d), P(300, 120, d), ...corner(260, 40, 0, H, { ...d, edgeR: 'wall' }),
        P(200, 0, w), ...corner(160, -40, -H, -H), ...corner(80, -120, 0, H), P(20, -160, w),
        ...corner(-60, -120, H, H), P(-100, -40, w), ...corner(-140, 0, 0, -H), ...corner(-220, 80, H, H),
        P(-260, 160, w), ...corner(-220, 260, 2 * H, H), P(-100, 300, w), P(0, 300, w), P(100, 300, d), P(180, 300, d), ...corner(260, 260, -H, H, d),
      ],
    },
    [[0.3, 0], [0.82, -3]],
    true,
  );
}

const builders: Record<string, () => Course> = { test_loop: loop, test_sprint: sprint, test_streets: streets };
const cache = new Map<string, Course>();
export const FIXTURE_IDS = Object.keys(builders);

export function fixtureCourse(id: string): Course {
  let c = cache.get(id);
  if (!c) {
    const b = builders[id];
    if (!b) throw new Error(`Unknown fixture course ${id}`);
    c = b();
    cache.set(id, c);
  }
  return c;
}
