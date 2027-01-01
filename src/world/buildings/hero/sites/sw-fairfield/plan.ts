// Plan and levels of Fairfield Methodist Church, a rounded triangle between Maxwell Road, Tanjong Pagar Road and Murray Street.
// Each side has its own coordinates: `u` along the side and `v` inward from the outer line.
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';

const A: Vec2 = [-980.35, 301.12], B: Vec2 = [-939.18, 359.97], C: Vec2 = [-995.25, 356.7];
const len = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const dir = (a: Vec2, b: Vec2): Vec2 => { const l = len(a, b); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const MID: Vec2 = [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3];

function side(a: Vec2, b: Vec2) {
  const t = dir(a, b); let n: Vec2 = [-t[1], t[0]];
  if (n[0] * (MID[0] - a[0]) + n[1] * (MID[1] - a[1]) < 0) n = [t[1], -t[0]];
  return (u: number, v = 0): Vec2 => [a[0] + t[0] * u + n[0] * v, a[1] + t[1] * u + n[1] * v];
}
/** Maxwell Road, from the north apex toward the south-east. */
export const E = side(A, B);
/** Tanjong Pagar Road, from the north apex toward the south. */
export const W = side(A, C);
/** Murray Street, from west to east. */
export const S = side(C, B);

interface Corner { c: Vec2; r: number; tl: number }
function corner(v: Vec2, p: Vec2, q: Vec2, r: number): Corner {
  const a = dir(v, p), b = dir(v, q), half = Math.acos(a[0] * b[0] + a[1] * b[1]) / 2, l = Math.hypot(a[0] + b[0], a[1] + b[1]), k = r / Math.sin(half) / l;
  return { c: [v[0] + (a[0] + b[0]) * k, v[1] + (a[1] + b[1]) * k], r, tl: r / Math.tan(half) };
}
export const KA = corner(A, B, C, 8.9), KB = corner(B, A, C, 7.8), KC = corner(C, A, B, 8);

/** Points on a corner arc from p to q, pushed `o` outward. */
export function arc(k: Corner, p: Vec2, q: Vec2, n: number, o = 0): Vec2[] {
  const a0 = Math.atan2(p[1] - k.c[1], p[0] - k.c[0]);
  let d = Math.atan2(q[1] - k.c[1], q[0] - k.c[0]) - a0;
  while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  return Array.from({ length: n + 1 }, (_, i) => [k.c[0] + Math.cos(a0 + (d * i) / n) * (k.r + o), k.c[1] + Math.sin(a0 + (d * i) / n) * (k.r + o)] as Vec2);
}
export const LE = len(A, B), LW = len(A, C), LS = len(C, B);
/** The three rounded corners, running left to right seen from outside. */
export const arcA = (n: number, o = 0) => arc(KA, E(KA.tl), W(KA.tl), n, o);
export const arcC = (n: number, o = 0) => arc(KC, W(LW - KC.tl), S(KC.tl), n, o);
export const arcB = (n: number, o = 0) => arc(KB, S(LS - KB.tl), E(LE - KB.tl), n, o);

// Maxwell Road stations.
export const SLAB0 = KA.tl + 2.9, SLAB1 = SLAB0 + 13.4, HALL1 = 54.4, INSET = 2.4, HALLD = 12.0;
/** The hall's end wall turns 20 degrees off square. */
const SKEW = (20 * Math.PI) / 180;
/** Where the deeper fascia over the walkway ends. */
export const DEEP = 47.6;
// Tanjong Pagar Road stations.
export const PYLON = KA.tl + 4.9, BAND0 = PYLON + 0.45, BAND1 = 45.3;
// Murray Street: where the west wing ends and the hall begins.
export const WING = 13.5;

export const FL = 0.12, SOFFIT = 4.05, FASCIA = 5.35, PITCH = 3.5, GLASS = 3.05;
export const floorAt = (i: number) => FASCIA + i * PITCH;
export const LEDGE = 16.75, TOP = 20.0, CANOPY = 8.1, RAIL = 5.3, HTOP = 19.0, SCREEN = 17.3;
/** Setback of the drum glazing behind the ledge line. */
export const SET = 0.85;
/** Setback of the ground floor. */
export const REC = 2.6;

/** Facade frame on Maxwell Road from u1 (left) to u0 (right). */
export const fe = (u1: number, u0: number, v = 0): HeroFrame => frameOn(E(u1, v), E(u0, v));
export const fw = (u0: number, u1: number, v = 0): HeroFrame => frameOn(W(u0, v), W(u1, v));
export const fs = (u0: number, u1: number, v = 0): HeroFrame => frameOn(S(u0, v), S(u1, v));

/** Outline of the hall above the gallery. */
export const HALL: Vec2[] = [E(SLAB1, INSET), S(WING, INSET), E(HALL1 + HALLD * Math.sin(SKEW), INSET + HALLD * Math.cos(SKEW)), E(HALL1, INSET)];
/** Floor of the gallery. */
export const DECK = RAIL - 0.5;
