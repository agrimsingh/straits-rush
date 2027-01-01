import type { CrowdGroup, CrowdSpot, VenueInstance } from '../../types';
import { fallbackFront, type Front } from './front';
import * as L from './layout';
import { heading, VENUE_ID, world } from './site';

/** Share of the peak crowd by hour. */
export const occupancy = (h: number): number => (h < 6.5 || h > 22 ? 0.05 : h > 11.5 && h < 14 ? 1 : h > 18 && h < 20.5 ? 0.85 : 0.6);
export const trading = (h: number) => h >= 6.5 && h <= 22;
export const serving = (s: L.Stall, h: number) => s.open && trading(h) && h >= s.from && h < s.until;
/** Stalls keeping the same short hours share shutters and staff. */
export const partTime = (s: L.Stall) => s.from > 0 || s.until < 24;
export const shift = (s: L.Stall) => `${s.from}-${s.until}`;

export function crowds(base: number, F: Front = fallbackFront()): NonNullable<VenueInstance['crowds']> {
  const r = new L.Rng(77), W = (x: number, y: number, z: number) => world(x, y, z, base), U = (x: number, z: number) => W(x, L.L2, z);
  const diners: CrowdSpot[] = [], elders: CrowdSpot[] = [], staff: CrowdSpot[] = [], queue: CrowdSpot[] = [];
  const shifts = new Map<string, { s: L.Stall; spots: CrowdSpot[] }>();
  for (const t of L.tables) for (const k of t.diners) {
    const [x, z] = t.seats[k], q = r.next();
    const hd = t.round ? heading(t.x - x, t.z - z) : t.along === 'x' ? heading(0, t.z - z) : heading(t.x - x, 0);
    (x < -4 && q > 0.5 ? elders : diners).push({ pos: U(x, z), heading: hd, pose: q % 0.5 < 0.38 ? 'eat' : q % 0.5 < 0.45 ? 'drink' : 'sitphone', seatHeight: 0.46 });
  }
  for (const s of L.stalls) {
    if (!s.open) continue;
    const out = heading(s.fx, s.fz), dir = L.stalls[s.i + 1]?.row !== s.row ? -1 : L.stalls[s.i - 1]?.row !== s.row ? 1 : s.i % 2 ? 1 : -1;
    const at = (a: number, o: number) => U(s.x + a * Math.abs(s.fz) + o * s.fx, s.z + a * s.fx + o * s.fz), am = partTime(s);
    if (am && !shifts.has(shift(s))) shifts.set(shift(s), { s, spots: [] });
    const own = shifts.get(shift(s))?.spots ?? [];
    (am ? own : staff).push({ pos: at(r.range(-0.3, 0.3), -1.25), heading: out, pose: 'work' });
    const n = s.row === 4 || s.row === 3 ? Math.min(1, s.busy) : s.i === 5 ? 1 : s.busy;
    for (let i = 0; i < n; i++) {
      // Customers line the counter; the overflow waits just behind.
      (am ? own : queue).push({ pos: at(dir * (n > 2 ? -1.0 + i * 0.68 : 0.2 + i * 0.7), 0.85 + (i % 2) * 0.3 + r.range(-0.05, 0.05)), heading: out + Math.PI + r.range(-0.35, 0.35), pose: 'queue', pinned: s.busy > 2 });
    }
  }
  // People pausing between the rows of tables.
  for (const [x, z, dx, dz, pose] of [[-4.6, 24.5, 0, 1, 'wait'], [-5.0, 25.3, 0.4, -1, 'talk'], [-8.3, 16.5, 1, 0, 'phone'], [0.2, 19.0, 1, 0.3, 'look'], [2.6, 26.2, -1, 0, 'stand'], [-8.5, 10.5, 0, 1, 'wait']] as const) queue.push({ pos: U(x, z), heading: heading(dx, dz), pose });
  const light = (k: number) => ({ indoor: 1, skyVis: 0, irradiance: [0.98 * k, 0.98 * k, 1.0 * k] as [number, number, number] });
  const group = (id: string, count: number, g: Partial<CrowdGroup>, occ = occupancy) => ({
    occupancy: occ, group: { id: `interiors:${VENUE_ID}-${id}`, owner: 'interiors', count, style: 'hawker', indoor: true, radius: 60, lighting: light(1.25), ...g },
  });
  const path = (pts: L.P2[], width = 0.7) => ({ points: pts.map(([x, z]) => U(x, z)), width, both: true, speed: 1.0 });
  const e0 = L.ESC.z0, e1 = e0 + L.ESC.flat, e2 = e1 + L.ESC.run;
  const sx = (L.STAIR.x0 + L.STAIR.x1) / 2 + 0.7;
  return [
    group('diners', diners.length, { spots: diners, seed: 3 }),
    group('elders', elders.length, { spots: elders, seed: 4, style: 'seniors' }),
    group('staff', staff.length, { spots: staff, seed: 5, lighting: light(1.7) }, (h) => (trading(h) ? 1 : 0)),
    group('queue', queue.length, { spots: queue, seed: 6, lighting: light(1.4) }, (h) => (trading(h) ? occupancy(h) : 0)),
    ...[...shifts].map(([k, { s, spots }], i) => group(`shift-${k}`, spots.length, { spots, seed: 10 + i, lighting: light(1.6) }, (h) => (serving(s, h) ? 1 : 0))),
    group('walk', 15, {
      seed: 7, style: 'mixed',
      paths: [
        path([[5.2, 5.35], [23.4, 5.35]]), path([[5.2, 9.05], [11.5, 9.05]]), path([[11, 21.45], [23.4, 21.45]]), path([[-11.65, 4], [-11.65, 24]]), path([[17, 30.3], [23.4, 30.3]]),
        path([[23.4, 6], [23.4, 30]]), path([[-4.4, 3], [-4.4, 16]]), path([[-8.4, 3], [-8.4, 28]]),
      ],
    }),
    group('ride', 2, {
      seed: 8, style: 'mixed',
      paths: [
        ...L.LANES.filter((l) => !l.up).map((l) => { const p = [W(l.x, 0, e0 + 0.2), W(l.x, 0, e1), W(l.x, L.L2, e2), W(l.x, L.L2, e0 + L.ELEN - 0.2)]; return { points: l.up ? p : p.reverse(), kind: 'escalator' as const, speed: L.ESC.speed, width: 0.6 }; }),
        { points: [W(F.cx, 0, Math.max(2, F.z + 1.2)), W(Math.min(Math.max(sx, F.v0 + 0.6), F.v1 - 0.6), 0, Math.max(4.2, F.link + 0.8)), W(sx, 0, L.STAIR.z0), W(sx, L.L2 / 2, L.STAIR_MID), W(sx, L.L2 / 2, L.STAIR_MID + L.STAIR.land), W(sx, L.L2, L.STAIR_END), W(sx, L.L2, 18)], kind: 'stairs' as const, width: 0.6, both: true },
      ],
    }),
    group('market', 5, {
      seed: 9, style: 'shopper',
      spots: [
        { pos: W(6.0, 0, 15.6), heading: heading(1, 0), pose: 'browse' }, { pos: W(7.5, 0, 6.4), heading: heading(1, 0), pose: 'browse' },
        { pos: W(5.5, 0, 18.2), heading: heading(-1, 0), pose: 'browse' }, { pos: W(6.2, 0, 20.4), heading: heading(0, 1), pose: 'look' },
        { pos: W(5.2, 0, 12.6), heading: heading(0, -1), pose: 'phone' },
      ],
    }),
  ];
}
