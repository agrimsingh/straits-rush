/** Where the replanted trees stand, after the corridor survey of Raffles Avenue. Pure. */
import type { Form } from './grow';
import type { Lamp } from './light';
import type { ParkForm } from './park';
import { Rng, norm, sub, type V } from './mesh';

export type Palm = 'royal-palm' | 'alexandra-palm';

export interface Plant {
  kind: Form | Palm | ParkForm; p: V; s: number; side: number;
  h: number; w: number; clear: number; seed: number;
  front?: number; back?: number; fill?: number; more?: number;
  /** Turn of a palm about its trunk. */
  yaw?: number;
  /** Metres outside the track edge, for park trees. */
  e?: number;
  /** A model of the floodlit bough kit that stands here in place of a grown tree. */
  model?: string;
}

export interface Site {
  /** World point `e` metres outside the track edge. */
  out(s: number, side: number, e: number, h?: number): V;
  /** World point at lateral offset `d`. */
  at(s: number, d: number, h?: number): V;
  ground(x: number, z: number, y: number): { y: number; kind: string } | null;
  building(x: number, z: number, r: number): boolean;
}

export interface Plan {
  plants: Plant[]; lamps: Lamp[];
  /** Whether a stock tree at route position s, `e` metres out, gives way. */
  replaces(s: number, e: number, custom: boolean, side?: number): boolean;
  density: number; spill: number;
}

const ROAD = new Set(['road', 'junction', 'water', 'footbridge', 'parking']);

/** Ground height for a trunk, or null where none can stand. */
function footing(S: Site, p: V, r = 0.8): number | null {
  const g = S.ground(p[0], p[2], p[1]);
  if (!g || ROAD.has(g.kind) || Math.abs(g.y - p[1]) > 2.5 || S.building(p[0], p[2], r)) return null;
  return g.y;
}
/** Metres of open ground from `e` outward. */
function room(S: Site, s: number, side: number, e: number, max = 8) {
  for (let k = 1; k <= max; k++) { const p = S.out(s, side, e + k); if (S.building(p[0], p[2], 0.3)) return k - 1; }
  return max;
}

// ---- Raffles Avenue beside the Flyer.
export interface Verge { lamps: { p: V; dir?: V; k: number }[]; free(s: number, side: number): number; footY(s: number, side: number): number; headroom(a: number, b: number, pad?: number): number }

export function flyer(S: Site, span: [number, number], V0: Verge | null): Plan {
  const R = new Rng(4050), plants: Plant[] = [];
  const lamps: Lamp[] = [];
  if (V0) {
    const mean = V0.lamps.reduce((a, l) => a + l.k, 0) / Math.max(1, V0.lamps.length);
    for (const l of V0.lamps) if (l.dir) lamps.push({ p: l.p, dir: l.dir, k: Math.min(1.5, Math.max(0.6, l.k / mean)) });
  } else for (let s = span[0] - 30; s < span[1] + 30; s += 12) {
    const side = Math.round(s / 12) % 2 ? 1 : -1, p = S.out(s, side, 2, 10);
    lamps.push({ p, dir: norm(sub(S.at(s, -side * 3), p)), k: 1 });
  }
  const put = (kind: Form | Palm, s: number, side: number, e: number, h: number, w: number, clear: number, more: Partial<Plant> = {}) => {
    if (V0 && V0.headroom(s, s, 7) < h) return false;
    // Step along the verge until the ground takes a trunk.
    for (const ds of [0, 3, -3, 6, -6]) {
      const u = s + ds, p = S.out(u, side, e), y = V0 && e < 12 && V0.free(u, side) < e + 0.3 ? null : footing(S, p, 1);
      if (y === null) continue;
      if (plants.some((q) => Math.hypot(q.p[0] - p[0], q.p[2] - p[2]) < 4.5)) continue;
      p[1] = V0 && e < 12 ? Math.max(y, V0.footY(u, side) - 0.12) : y;
      plants.push({ kind, p, s: u, side, h, w, clear, seed: Math.round(u * 11 + e * 17 + side), front: e - 2, back: room(S, u, side, e) + 1.5, ...more });
      return true;
    }
    return false;
  };
  // Regrowth thickens down the avenue, where the trees are seen from further off.
  const mahogany = (s: number, side: number, e: number) => put('mahogany', s, side, e, R.r(15, 18), R.r(10, 12), R.r(5.2, 6.4), { more: s < 4090 ? 0 : s < 4120 ? 1.2 : 2.4 });
  const palm = (s: number, side: number, e: number, kind: Palm = 'royal-palm') => put(kind, s, side, e, kind === 'royal-palm' ? R.r(11.5, 14.5) : R.r(9.5, 12), 6, 6, { yaw: R.r(0, 6.28) });

  // Left: pruned mahogany about 18 m apart, palms between and behind them.
  const left = [4012, 4033, 4056, 4074, 4096, 4114, 4132, 4148, 4174, 4192, 4210, 4226, 4240, 4254];
  left.forEach((s, i) => {
    // Crowns fill out down the avenue, where they are seen from afar.
    const far = s > 4170;
    if (far) {
      const e = R.r(6.8, 8), h = R.r(15, 18), w = R.r(10.5, 12.5), clear = R.r(5.2, 6.4);
      // The tree that would stand across the tower beyond the bend steps back and stays lower.
      if (s === 4192) put('mahogany', s, 1, e + 5, 13.5, 9, clear, { fill: 1.9 });
      else put('mahogany', s, 1, e, h, w, clear, { fill: 1.9 });
    }
    else mahogany(s, 1, R.r(6.8, 8));
    const n = left[i + 1];
    if (n === undefined) return;
    const m = (s + n) / 2;
    if (s === 4114) put('royal-palm', m, 1, 11, 13, 6, 6, { yaw: 0.4 });
    else if (s < 4240) { palm(m + R.r(-1.5, 1.5), 1, R.r(9, 12)); if (R.p(0.7)) palm(m + R.r(3, 5), 1, R.r(14, 18), R.p(0.5) ? 'royal-palm' : 'alexandra-palm'); }
  });
  // Right: tall mahogany at the start, then young keruing 13 m apart before the car park.
  mahogany(4006, -1, 9); mahogany(4024, -1, 10); mahogany(4040, -1, 9);
  for (const s of [4060, 4073, 4087, 4100, 4114, 4126, 4138, 4147]) {
    const e = Math.min(6.5 + R.r(0, 0.6), Math.max(6.2, (V0?.free(s, -1) ?? 12) - 0.6));
    put('keruing', s, -1, e, R.r(9.5, 12), R.r(6, 7), R.r(3, 3.7));
  }
  // Past the footbridge the verge opens up again.
  for (const [s, e] of [[4174, 7], [4188, 7.5], [4202, 7], [4216, 7.5], [4230, 7], [4243, 8]]) {
    if (s === 4202 || s === 4230) put('mahogany', s, -1, e + 1, R.r(14, 16), R.r(10, 11), 5, { fill: 1.9 });
    else put('keruing', s, -1, e, R.r(11, 13.5), R.r(7, 8.5), R.r(3.2, 4), { fill: 1.2 });
  }
  put('keruing', 4195, -1, 15, 12, 8, 3.5); put('keruing', 4209, -1, 14, 13, 8, 3.5);
  const replaces = (s: number, e: number, custom: boolean) => !custom && s > span[0] && s < span[1] && e > -1 && e < 24;
  return { plants, lamps, replaces, density: 1.3, spill: 0.25 };
}

// ---- Raffles Avenue beside War Memorial Park.
export interface Grounds {
  /** Whether kit props or furniture take the ground. */
  taken(x: number, z: number, r: number): boolean;
  /** Grandstands beside the route: route span, side and the near and far edges in metres out. */
  stands: { s0: number; s1: number; side: number; e0: number; e1: number }[];
}

export function raffles(S: Site, span: [number, number], G: Grounds): Plan {
  const R = new Rng(350), plants: Plant[] = [];
  const stand = (s: number, pad = 0) => G.stands.find((g) => g.side < 0 && s > g.s0 - pad && s < g.s1 + pad);
  const put = (kind: ParkForm, s: number, e: number, h: number, w: number, clear: number, more: Partial<Plant> = {}, gap = 6) => {
    for (const [ds, de] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 1.5], [0, -1.2], [5, 0], [-5, 0]]) {
      const u = s + ds, v = e + de, p = S.out(u, -1, v), g = stand(u, 4);
      if (g && v > g.e0 - 5 && v < g.e1 + 4) continue;
      const y = footing(S, p, 1);
      if (y === null || G.taken(p[0], p[2], 1)) continue;
      if (plants.some((q) => Math.hypot(q.p[0] - p[0], q.p[2] - p[2]) < gap)) continue;
      p[1] = y;
      plants.push({ kind, p, s: u, side: -1, e: v, h, w, clear, seed: Math.round(u * 13 + v * 7), front: g ? v - g.e1 + 1 : v, back: room(S, u, -1, v) + 1.5, ...more });
      return true;
    }
    return false;
  };
  const mahogany = (s: number, e: number, fill: number) => put('pruned', s, e, R.r(15.5, 18.5), R.r(12, 14), R.r(4.8, 5.8), { fill });
  const flame = (s: number, e: number, g = 1, model?: string) => put('flame', s, e, R.r(12.5, 15) * g, R.r(11, 14) * g, R.r(3.8, 4.6), model ? { model } : {}, 7);

  // Right: pruned mahogany about 15 m apart at the edge of the lawn.
  for (const s of [290, 305, 321, 335, 351, 367, 383]) mahogany(s + R.r(-1, 1), R.r(5.5, 7), s > 345 ? 0.7875 : 0.9);
  // A second, lower row of yellow flame behind them, and larger trees deeper in the park.
  for (const s of [297, 313, 328, 343, 359, 375, 388]) flame(s + R.r(-1.5, 1.5), s > 340 ? R.r(16, 19) : R.r(14, 17), s > 340 ? 0.9 : 1);
  for (const s of [300, 320, 338, 352, 368, 382]) flame(s + R.r(-2, 2), R.r(25, 29), 1.2, 'angsana');
  // Behind the grandstand the row carries on to the junction.
  for (const s of [400, 416, 431]) mahogany(s, 19.5, 0.9);
  mahogany(445, 11, 0.9);
  flame(408, 25, 0.85); flame(424, 23, 0.8);

  const replaces = (s: number, e: number, custom: boolean, side = -1) => !custom && side < 0 && s > span[0] && s < span[1] && e > -1 && e < 60;
  return { plants, lamps: [], replaces, density: 1, spill: 0 };
}
