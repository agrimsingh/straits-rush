import { Rng } from '../../../../core/rng';
import { served } from '../../../crowds/shared/served';
import type { CrowdGroup, CrowdSpot, VenueInstance } from '../../types';
import type { Seat } from './dress';
import { heading, world } from './frame';
import * as L from './layout';

/** Mall footfall through the day. */
export function occupancy(h: number) {
  const t = [[0, 0.05], [9, 0.08], [11, 0.6], [14, 0.9], [19, 1], [21.5, 0.7], [23, 0.15], [24, 0.05]];
  for (let i = 1; i < t.length; i++) if (h <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (h - t[i - 1][0])) / (t[i][0] - t[i - 1][0]);
  return 0.05;
}

export function crowds(base: number, seats: Seat[]): NonNullable<VenueInstance['crowds']> {
  const r = new Rng('shoppes-crowd');
  const W = (x: number, y: number, z: number) => world(x, y, z, base);
  const spot = (s: Seat): CrowdSpot => ({ pos: W(s.x, s.y, s.z), heading: heading(s.dx, s.dz), pose: s.pose, ...(s.pose.startsWith('sit') || s.pose === 'eat' || s.pose === 'drink' ? { seatHeight: 0.45 } : {}) });
  const all = [...seats];
  // Diners face the middle of their café table.
  for (const s of seats) if (s.pose === 'eat' || s.pose === 'drink') { const c = W(s.x + s.dx, s.y + 0.745, s.z + s.dz); served.table(c.x, c.y, c.z, 0.36, 'cafe'); }
  for (const s of L.SLOTS) {
    if (s.open) continue;
    const m = (s.z0 + s.z1) / 2 + r.pick([-1, 1]) * r.range(2, 2.8);
    const sx = s.x - s.side * r.range(0.9, 1.4);
    if (s.level && s.side < 0 && [45, 64, 97, 104, 106, 108].some((q) => Math.abs(q - m) < 1.5)) continue;
    all.push({ x: sx, y: s.y, z: m, dx: s.side, dz: r.range(-0.3, 0.3), pose: r.pick(['look', 'browse', 'browse', 'phone']) });
  }
  // people at the upper balustrade
  for (const d of L.VOIDS) for (let z = d.z0 + 10; z < d.z1 - 6; z += r.range(3.5, 6)) {
    const right = r.chance(0.5), x = right ? L.voidV(d, z) + 0.6 : L.voidC(d, z) - 0.6;
    if (Math.abs(z - 52) < 2 || Math.abs(z - 66) < 2 || Math.abs(z - 88) < 2 || Math.abs(z - 86) < 2) continue;
    all.push({ x, y: L.F1, z, dx: right ? -1 : 1, dz: 0, pose: r.pick(['look', 'photo', 'stand']) });
  }
  for (const [x, y, z] of [[-5, L.F0, 30], [-1, L.F0, 58], [4, L.F0, 77], [-4.2, L.F0, 86], [-1, L.F1, 33], [-4, L.F1, 76.8], [-3.5, L.F1, 115], [0, L.F0, 40], [-2.5, L.F0, 71.5], [0.5, L.F0, 80.5], [1, L.F1, 29], [3.2, L.F0, 115]]) {
    all.push({ x: x - 0.5, y, z, dx: 1, dz: 0, pose: 'talk' }, { x: x + 0.5, y, z, dx: -1, dz: 0, pose: 'talk' });
  }
  const line = (pts: [number, number][], y: number, width = 2) => ({ points: pts.map(([x, z]) => W(x, y, z)), width, both: true, kind: 'walk' as const });
  const [d0, , d1] = L.DOORS;
  const din = (d: L.Door, o: number): [number, number] => [d.x + d.out[0] * o, d.z + d.out[1] * o];
  const upper = (side: number) => {
    const pts: [number, number][] = [[side * 4, 36]];
    for (let z = 38; z <= 112; z += 6) pts.push([side * 8.3, z]);
    pts.push([side * 3, 118.5]); return pts;
  };
  const light = (k: number, skyVis = 0) => ({ indoor: 1 - skyVis * 0.5, skyVis, irradiance: [1.0 * k, 0.9 * k, 0.78 * k] as [number, number, number] });
  const inShop = (s: Seat) => Math.abs(s.x) > L.FV && !(s.y > 2 && s.z < L.GALLERY_END);
  const group = (id: string, count: number, g: Partial<CrowdGroup>) => ({ occupancy, group: { id: `interiors:the-shoppes-${id}`, owner: 'interiors', count, style: 'shopper', indoor: true, radius: 130, lighting: light(0.95, 0.2), ...g } });
  return [
    group('lower', 100, { seed: 11, spots: all.filter((s) => s.y < 2 && !inShop(s)).map(spot), paths: [
      line([din(d0, -0.5), [-6, 30], [-7.5, 45], [-7.5, 108], [-3, 118], din(d1, -0.5)], L.F0, 2.2),
      line([din(d0, -1), [6, 24], [7.5, 40], [7.8, 106], [5, 118], din(d1, -0.5)], L.F0, 2.2),
      line([[-8, 78], [0, 77], [5.5, 76.5], [5.5, 60], [1, 54]], L.F0, 1.5),
      line([[-5, 80], [-5.2, 96], [0, 97.5], [5.6, 96], [5.6, 80]], L.F0, 1.5),
    ] }),
    group('shops', 14, { seed: 14, lighting: light(1.7), spots: all.filter(inShop).map(spot) }),
    group('upper', 70, { seed: 12, lighting: light(0.85, 0.4), spots: all.filter((s) => s.y >= 2 && !inShop(s)).map(spot), paths: [
      line(upper(-1), L.F1, 2), line(upper(1), L.F1, 2), line([[-9, 77], [9, 77.5]], L.F1, 1.5), line([[10.6, 35], [10.6, 63]], L.F1, 1.0),
    ] }),
    group('escalators', 12, { seed: 13, paths: L.ESCALATORS.map((e) => {
      const ss = [0, L.FLAT, L.ELEN / 2, L.ELEN - L.FLAT, L.ELEN];
      if (!e.up) ss.reverse();
      return { points: ss.map((s) => W(e.x, L.escY(s), L.escBase(e) + e.dir * s)), width: 0.6, both: false, speed: L.ESC_SPEED, kind: 'escalator' as const };
    }) }),
  ];
}
