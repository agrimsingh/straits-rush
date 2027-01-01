// Plan and heights of Fook Hai Building. u runs along Upper Hokien Street away from South Bridge Road, v points out to Upper Hokien Street.
import { inset, offsetEdges } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';

const O: Vec2 = [-698.5, -225.7];
const L0 = Math.hypot(-743.5 - O[0], -250.3 - O[1]);
const U: Vec2 = [(-743.5 - O[0]) / L0, (-250.3 - O[1]) / L0], V: Vec2 = [-U[1], U[0]];
export const P = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
export const fr = (u0: number, v0: number, u1: number, v1: number) => frameOn(P(u0, v0), P(u1, v1));
export const ring = (pts: Vec2[]) => pts.map((p) => P(p[0], p[1]));
export const on = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const sub = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: on(f, s, d), t: f.t, n: f.n, len });
export const edges = (r: Vec2[]) => r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));
export const grow = (r: Vec2[], d: number) => inset(r, -d);

/** Frame on the Upper Hokien front: s = u, d = v. */
export const G = fr(0, 0, 51.3, 0);

// ---------- podium ----------
export const POD = ring([[0, 0], [51.3, 0], [55.1, -3.6], [56.1, -38.5], [54.2, -41.5], [-0.4, -44.6], [-6.8, -38.1], [-6.7, -6.0]]);
export const E = { uh: 0, ne: 1, lane: 2, se: 3, rear: 4, sw: 5, sb: 6, nw: 7 } as const;
/** Shopfront line under the cantilever. */
export const SHOPS = offsetEdges(POD, [3.9, 3.6, 3.0, 2.4, 2.2, 2.8, 3.0, 3.3]);
/** Edge of the raised walkway, held back from the spectators beside the track. */
export const WALK = offsetEdges(POD, [1.0, 1.0, 0.6, 0.6, 0.6, 0.6, 0.6, 0.8]);

export const FL = 0.62, SOF = 5.1, B0 = 5.6, B1 = 11.4;
/** Ribbon storeys above the tall band. */
export const ST = 4.0, GLZ = 1.5, NS = 4;
export const TOP = B1 + ST * NS, DECK = TOP - 1.1;
/** Where the glazed front of the podium gives way to the stair core and the car park. */
export const CORE0 = 15.5, CORE1 = 19.5;

// ---------- tower ----------
const U0 = 0.5, U1 = 30.5, V0 = -32, V1 = -3.2, C = 2.2, UM = 15.5, VM = -17.6;
export const TOWER = ring([
  [U0 + C, V1], [UM - 1.8, V1], [UM - 1.8, V1 - 4], [UM + 1.8, V1 - 4], [UM + 1.8, V1], [U1 - C, V1],
  [U1, V1 - C], [U1, VM + 3], [U1 - 7, VM + 3], [U1 - 7, VM - 3], [U1, VM - 3], [U1, V0 + C],
  [U1 - C, V0], [UM + 1.8, V0], [UM + 1.8, V0 + 4], [UM - 1.8, V0 + 4], [UM - 1.8, V0], [U0 + C, V0],
  [U0, V0 + C], [U0, VM - 3], [U0 + 7, VM - 3], [U0 + 7, VM + 3], [U0, VM + 3], [U0, V1 - C],
]);
export const TOWER_BOX = ring([[U0 + C, V1], [U1 - C, V1], [U1, V1 - C], [U1, V0 + C], [U1 - C, V0], [U0 + C, V0], [U0, V0 + C], [U0, V1 - C]]);
export const TC: Vec2 = [UM, VM];
export const T0 = DECK + 3.6, TS = 3.75, NT = 14, NRIB = 5;
export const TTOP = T0 + TS * NT;
