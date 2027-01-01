// Plan of 71 Robinson Road. The origin is the north corner of the mapped footprint; u runs south-west along
// Robinson Road (left to right seen from the road) and v runs south-east along McCallum Street.
import { orient } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';

const O: Vec2 = [-465.4, 473.1], A: Vec2 = [-500.9, 531.5];
export const LEN = Math.hypot(A[0] - O[0], A[1] - O[1]), DEP = 35.6;
const U: Vec2 = [(A[0] - O[0]) / LEN, (A[1] - O[1]) / LEN], V: Vec2 = [U[1], -U[0]];
export const P = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
/** Facade frame from (u0, v0) on the left to (u1, v1) on the right, seen from outside. */
export const F = (u0: number, v0: number, u1: number, v1: number): HeroFrame => frameOn(P(u0, v0), P(u1, v1));

/** Radius of the rounded corner at McCallum Street. */
export const RAD = 6.5;

export interface Station { u: number; v: number; nu: number; nv: number; s: number }

/**
 * The two street faces as one run, left to right seen from outside: up McCallum Street, round the corner and
 * down Robinson Road. `inset` moves the run inward.
 */
export function run(inset: number, arc: number, back = DEP, end = LEN, step = 0): Station[] {
  const r = RAD - inset, out: Station[] = [];
  const add = (u: number, v: number, nu: number, nv: number) => {
    const l = out[out.length - 1];
    out.push({ u, v, nu, nv, s: l ? l.s + Math.hypot(u - l.u, v - l.v) : 0 });
  };
  const line = (u0: number, v0: number, u1: number, v1: number, nu: number, nv: number, from: number) => {
    const n = step ? Math.max(1, Math.round(Math.hypot(u1 - u0, v1 - v0) / step)) : 1;
    for (let i = from; i <= n; i++) add(u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n, nu, nv);
  };
  line(inset, back, inset, RAD, -1, 0, 0);
  for (let i = 1; i <= arc; i++) {
    const a = (i / arc) * Math.PI / 2, nu = -Math.cos(a), nv = -Math.sin(a);
    add(RAD + nu * r, RAD + nv * r, nu, nv);
  }
  line(RAD, inset, end, inset, 0, -1, 1);
  return out;
}
export const seg = (a: Station, b: Station): HeroFrame => F(a.u, a.v, b.u, b.v);
/** Closed outline of the run and the two far corners. */
export const outline = (inset: number, arc: number, back = DEP, end = LEN): Vec2[] => orient([...run(inset, arc, back, end).map((q) => P(q.u, q.v)), P(end, back)]);

/** Robinson Road face and McCallum Street face, on the mapped lines. */
export const ROB = F(0, 0, LEN, 0), MCC = F(0, DEP, 0, 0);

// Levels, measured from the street photos.
export const SOFFIT = 4.8, SKIRT = 11.6, BASE = 15.6, FH = 4.15, FLOORS = 12;
export const ROOF = BASE + FH * FLOORS, CROWN = ROOF + 3.6;
/** Glass lines, inset from the mapped footprint. */
export const GLASS_IN = 1.3, SKIRT_IN = 1.0, LOBBY_IN = 5.5;
