import type { CrowdGroup, VenueInstance } from '../../types';
import type { Field } from './field';
import { heading, world } from './frame';
import { CENTRE, PATHS } from './layout';
import type { Spot } from './scene';

/** Visitors through the day; the conservatory opens 9:00 to 21:00, with a few late stragglers. */
export function occupancy(h: number) {
  const t = [[0, 0.05], [8.5, 0.05], [10, 0.6], [13, 1], [17, 0.9], [20.5, 0.6], [22, 0.15], [24, 0.05]];
  for (let i = 1; i < t.length; i++) if (h <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (h - t[i - 1][0])) / (t[i][0] - t[i - 1][0]);
  return 0.05;
}

export function crowds(f: Field, base: number, spots: Spot[]): NonNullable<VenueInstance['crowds']> {
  const path = (id: string, loop = false) => {
    const p = PATHS.find((q) => q.id === id)!;
    const pts = p.pts.filter((_, i) => i % 2 === 0 || i === p.pts.length - 1);
    return { points: (loop ? pts.slice(0, -1) : pts).map(([x, z]) => world(x, f.y(x, z), z, base)), width: Math.max(1, p.w - 1.6), both: true, loop, kind: 'walk' as const };
  };
  const ring = { points: Array.from({ length: 16 }, (_, i) => world(CENTRE[0] + Math.cos((i / 16) * 6.283) * 6.5, f.y(CENTRE[0] + 6.5, CENTRE[1]), CENTRE[1] + Math.sin((i / 16) * 6.283) * 6.5, base)), width: 1, both: true, loop: true, kind: 'walk' as const };
  const region = (s: Spot) => (s.y < 0.5 ? 0 : s.x > -60 && s.z < -15 ? 1 : 2);
  // Crowd light is fixed per group, so each area has a day group and a lamp-lit evening group.
  const DAY: [number, number, number][] = [[0.42, 0.41, 0.39], [0.38, 0.37, 0.35], [0.36, 0.36, 0.34]];
  const NIGHT: [number, number, number][] = [[0.4, 0.3, 0.36], [0.34, 0.27, 0.2], [0.24, 0.27, 0.32]];
  const dusk = (h: number) => Math.min(1, Math.max(0, h < 12 ? 7.5 - h : h - 18.5));
  const group = (n: number, id: string, count: number, paths: CrowdGroup['paths']) => {
    const spotsN = spots.filter((s) => region(s) === n && (s.pose.startsWith('sit') || (f.d(s.x, s.z) < -0.4 && f.obstacles.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > 1)))).map((s) => ({ pos: world(s.x, f.y(s.x, s.z), s.z, base), heading: heading(s.dx, s.dz), pose: s.pose, ...(s.pose.startsWith('sit') ? { seatHeight: 0.46 } : {}) }));
    return [0, 1].map((e) => ({
      occupancy: (h: number) => occupancy(h) * (e ? dusk(h) : 1 - dusk(h)),
      group: { id: `interiors:flower-dome-${id}${e ? '-night' : ''}`, owner: 'interiors', count, style: 'tourist', indoor: true, radius: 140, seed: 30 + n + e * 10,
        lighting: { indoor: e ? 0.6 : 0.15 + n * 0.05, skyVis: 0.85 - n * 0.08, irradiance: (e ? NIGHT : DAY)[n] }, paths, spots: spotsN },
    }));
  };
  return [
    ...group(0, 'field', 200, [path('entry'), path('promenade'), path('field-east'), path('field-west'), path('field-mid'), path('field-mid2'), path('field-x1'), path('field-x2'), path('field-x3'), path('field-x4'), ring]),
    ...group(1, 'baobabs', 70, [path('baobab-up'), path('baobab-loop', true), path('baobab-down')]),
    ...group(2, 'gardens', 100, [path('south-up'), path('south'), path('australia'), path('america'), path('med', true), path('west-down'), path('california')]),
  ];
}
