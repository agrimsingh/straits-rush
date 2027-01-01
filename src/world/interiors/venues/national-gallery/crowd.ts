import type { CrowdGroup, CrowdSpot, VenueInstance } from '../../types';
import type { Spot } from './ctx';
import { heading, world } from './frame';
import * as L from './layout';

/** Museum footfall through the day; some evening visitors remain. */
export function occupancy(h: number) {
  const t = [[0, 0.1], [9, 0.15], [11, 0.7], [15, 1], [18, 0.8], [21, 0.5], [23, 0.15], [24, 0.1]];
  for (let i = 1; i < t.length; i++) if (h <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (h - t[i - 1][0])) / (t[i][0] - t[i - 1][0]);
  return 0.1;
}

export function crowds(base: number, spots: Spot[]): NonNullable<VenueInstance['crowds']> {
  const W = (x: number, y: number, z: number) => world(x, y, z, base);
  const { F0, F1, F2, FB, RX } = L;
  const conv = (s: Spot): CrowdSpot => ({ pos: W(s.x, s.y, s.z), heading: heading(s.dx, s.dz), pose: s.pose, ...(s.seat ? { seatHeight: s.seat } : {}), ...(s.pin ? { pinned: true } : {}) });
  const line = (y: number, pts: [number, number][], width = 1.4) => ({ points: pts.map(([x, z]) => W(x, y, z)), width, both: true, kind: 'walk' as const });
  const P_ = (f: { ax?: boolean }, a: number, y: number, s: number) => { const [x, z] = L.fpt(f, a, s); return W(x, y, z); };
  const stair = (f: L.Flight, x: number, width: number) => ({ points: L.flightRuns(f).flatMap((r) => [P_(f, x, r.y0, L.flightZ(f, r.s0)), P_(f, x, r.y1, L.flightZ(f, r.s1))]), width, both: true, kind: 'stairs' as const });
  const group = (id: string, count: number, seed: number, g: Partial<CrowdGroup>, irr: [number, number, number] = [1.4, 1.3, 1.15]) =>
    ({ occupancy, group: { id: `interiors:national-gallery-${id}`, owner: 'interiors', count, style: 'visitor', indoor: true, radius: 120, seed, lighting: { indoor: 1, skyVis: 0, irradiance: irr }, ...g } });
  const pub = spots.filter((s) => !s.staff), zone = (s: Spot) => L.zoneAt(s.x, s.y, s.z);
  const pick = (...z: string[]) => pub.filter((s) => z.includes(zone(s) ?? '')).map(conv);
  const [d0, d1] = L.DOORS, bz = L.D_U3.z, uz = L.D_U4.z;
  const staff = spots.filter((s) => s.staff).map(conv);
  return [
    group('atrium', 60, 21, { spots: pick('atrium'), paths: [
      line(F0, [[d0.x, d0.z - 1], [-22, 18.5], [-23.2, 6], [-23.2, -19], [-22, -27.5], [d1.x, d1.z + 1]], 0.8),
      stair(L.REAR, -18, 1.6), stair(L.REAR, -14.5, 1.4), stair(L.FRONT, -18.6, 1.2), stair(L.FRONT, -17.2, 1.0),
      line(FB, [[-14.5, -13.4], [-15, -6], [-10.5, -5]], 1.2), line(FB, [[-14.5, 4.8], [-15, -3], [-10.5, -4]], 1.2),
      line(F1, [[-9.5, bz], [-28, bz]], 1.0), line(F2, [[-27, uz], [-9.3, uz]], 1.0),
    ] }),
    group('escalator', 10, 22, { paths: L.ESCS.map((E) => ({ points: [0, L.ESC_FLAT, L.escLen(E) - L.ESC_FLAT, L.escLen(E)].map((s) => P_(E, E.x, L.escY(E, s), E.za + Math.sign(E.zb - E.za) * s)), width: 0.5, both: false, speed: L.ESC_SPEED, kind: 'escalator' as const })) }),
    group('court', 26, 23, { spots: pick('corr', 'lib', 'lobby'), paths: [
      line(F1, [[-29.5, -5.6], [RX, -5.6]], 1.0), line(F1, [[-52, -5], [-52, 12.6], [-58, 12.6], [-58, 16], [-70, 16]], 0.8),
    ] }, [1.3, 1.22, 1.1]),
    group('cityhall', 40, 24, { spots: pick('spine', 'court', 'g1', 'g2', 'upper'), paths: [
      line(FB, [[-9.5, -4], [8.8, -4.5]], 1.4), stair(L.CST, -4.6, 1.2),
      line(F0, [[23, -4.5], [29.14, -4.5], [29.14, 10], [26.5, 11], [26.5, 17]], 0.8), line(F0, [[24.57, -6], [24.57, -19], [21, -19.5]], 0.8),
      line(F0, [[28, 1.5], [6, 1.5]], 0.8), line(F1, [[-7.5, bz], [5.5, bz], [5.5, -10]], 0.8),
    ] }, [1.3, 1.2, 1.08]),
    { group: { ...group('staff', staff.length, 25, { spots: staff, style: 'staff' }).group } },
  ];
}
