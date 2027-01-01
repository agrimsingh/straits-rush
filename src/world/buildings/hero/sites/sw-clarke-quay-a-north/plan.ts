// Plan of the northern part of Clarke Quay Block A, fitted to w172597223.
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';

export const on = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
const lerp2 = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const unit = (a: Vec2, b: Vec2): Vec2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const add = (a: Vec2, v: Vec2, k: number): Vec2 => [a[0] + v[0] * k, a[1] + v[1] * k];

// Mapped corners of w172597223.
const P0: Vec2 = [-915.3, -827], M1: Vec2 = [-912.1, -791.3], P2: Vec2 = [-909.4, -775.3], P4: Vec2 = [-862.4, -792.4];
const P7: Vec2 = [-867.1, -816.5], P8: Vec2 = [-908.8, -834];
// Photos put the godown's south wall about 2.5 m north of the mapped corner, leaving room for the River House.
const P1 = add(M1, unit(M1, P0), 2.6);

/** North-west corner and north-east corner of the 1925 block next door, and the rear wall of the block beyond it. */
const B1: Vec2 = [-904, -753.3];
export const B0 = lerp2([-909.1, -770.3], B1, -2.5 / 17.75), B5: Vec2 = [-890.5, -778.6];
export const REAR0: Vec2 = [-878.1, -782.8], REAR1: Vec2 = [-861.9, -790];

// The River House runs square to the long south edge. AXIS has s pointing south and d pointing west from B0.
const east = unit(P2, P4);
export const AXIS: HeroFrame = { o: B0, t: [-east[1], east[0]], n: [-east[0], -east[1]], len: 1 };

/** Storey levels of the godown. */
export const F2 = 4.5, CEIL = 3.9, BEAM = 3.45, EAVE = 9.0, WALK = 2.4, OVER = 0.8;

// Rounded north-west corner, tangent to the west and lane edges.
const u = unit(P0, P1), v = unit(P8, P7);
const cross2 = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0];
const apex = add(P0, u, cross2([P8[0] - P0[0], P8[1] - P0[1]], v) / cross2(u, v));
const half = Math.acos(u[0] * v[0] + u[1] * v[1]) / 2, bis = unit([0, 0], [u[0] + v[0], u[1] + v[1]]);
export const NOSE_R = 3.4;
const NOSE = add(apex, bis, NOSE_R / Math.sin(half));
const a0 = Math.atan2(-bis[1], -bis[0]), SWEEP = Math.PI - 2 * half;
/** Point on the rounded corner `a` radians right of its tip (seen from outside), `r` from its centre. */
export const nose = (a: number, r = NOSE_R): Vec2 => [NOSE[0] + Math.cos(a0 - a) * r, NOSE[1] + Math.sin(a0 - a) * r];
export const HALF = SWEEP / 2;
/** Tangent frame on the corner at angle `a`, with s = 0 at the touching point. */
export const noseFrame = (a: number, r = NOSE_R): HeroFrame => { const o = nose(a, r), n: Vec2 = [Math.cos(a0 - a), Math.sin(a0 - a)]; return { o, t: [n[1], -n[0]], n, len: 1 }; };
export const nosePts = (n: number, r = NOSE_R, from = -HALF, to = HALF): Vec2[] => Array.from({ length: n + 1 }, (_, i) => nose(from + ((to - from) * i) / n, r));

/** Where the godown's south wall runs, measured along AXIS. */
export const GS = (P1[0] - B0[0]) * AXIS.t[0] + (P1[1] - B0[1]) * AXIS.t[1];
export const GD = (P1[0] - B0[0]) * AXIS.n[0] + (P1[1] - B0[1]) * AXIS.n[1];
const BACK = on(AXIS, GS, -51);
export const WEST = frameOn(nose(HALF), P1), SIDE = frameOn(P1, BACK), EAST = frameOn(BACK, P7), LANE = frameOn(P7, nose(-HALF));
export const GODOWN: Vec2[] = [...nosePts(10), P1, BACK, P7];

// River House, set about 8 m back from the street. HW and HLEN are in the house's own units, which are scaled by HK.
export const HK = 1.15, HW = 13.4, HS = GS + 0.4, HD = -11, HLEN = 33;
export const HOUSE = frameOn(on(AXIS, HS, HD), on(AXIS, HS + HW * HK, HD));
/** Face of the wall that closes the gap to the 1925 block. */
export const JS = -2.45, JD = -0.75;
