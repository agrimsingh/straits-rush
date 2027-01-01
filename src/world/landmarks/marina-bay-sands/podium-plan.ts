// Podium layout: pure data and profiles shared by the builder, the planting and podium-meta.ts.
import type { Vec2, Vec3 } from '../_kit/pure';
import { JOINT, LINK_GLASS } from './forecourt';
import { sOf } from './layout';
import * as S from './site';

export type P2 = [number, number];
export type P3 = [number, number, number];
export const ORIGIN: Vec3 = [700, 4, -80];
export const W = (x: number, z: number): P2 => [x - 700, z + 80];
const mix2 = (a: Vec2, c: Vec2, t: number): P2 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];
const dist2 = (a: Vec2, c: Vec2) => Math.hypot(a[0] - c[0], a[1] - c[1]);
const up3 = (p: Vec2, y: number): P3 => [p[0], y, p[1]];
const dir3 = (a: Vec2, c: Vec2): P3 => { const l = dist2(a, c) || 1; return [(c[0] - a[0]) / l, 0, (c[1] - a[1]) / l]; };
const off2 = (p: Vec2, d: Vec3, k: number): P2 => [p[0] + d[0] * k, p[1] + d[2] * k];
const unit = (x: number, z: number): P2 => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };

/** Polyline sampled by distance; the outward normal is to the right of travel. */
export class Path2 {
  readonly len: number;
  private readonly acc: number[] = [0];
  private readonly nrm: P2[] = [];
  constructor(readonly pts: readonly Vec2[]) {
    for (let i = 1; i < pts.length; i++) this.acc.push(this.acc[i - 1] + dist2(pts[i - 1], pts[i]));
    this.len = this.acc[pts.length - 1];
    const seg = (i: number): P2 => { const d = dir3(pts[i], pts[i + 1]); return [-d[2], d[0]]; };
    pts.forEach((_, i) => {
      const a = seg(Math.max(0, i - 1)), c = seg(Math.min(pts.length - 2, i));
      const x = a[0] + c[0], z = a[1] + c[1], l = Math.hypot(x, z) || 1;
      this.nrm.push([x / l, z / l]);
    });
  }
  private find(t: number): [number, number] {
    const q = Math.min(this.len, Math.max(0, t));
    let i = 0;
    while (i < this.pts.length - 2 && this.acc[i + 1] < q) i++;
    return [i, (q - this.acc[i]) / (this.acc[i + 1] - this.acc[i] || 1)];
  }
  n(t: number): P3 { const [i, f] = this.find(t), m = mix2(this.nrm[i], this.nrm[i + 1], f), l = Math.hypot(m[0], m[1]) || 1; return [m[0] / l, 0, m[1] / l]; }
  at(t: number, off = 0): P2 { const [i, f] = this.find(t); return off2(mix2(this.pts[i], this.pts[i + 1], f), this.n(t), off); }
  p(t: number, off: number, y: number): P3 { return up3(this.at(t, off), y); }
  /** rotationY with +x along the path and +z outward. */
  rot(t: number) { const n = this.n(t); return Math.atan2(n[0], n[2]); }
  /** Samples including the corners between t0 and t1. */
  samples(t0 = 0, t1 = this.len) { return [t0, ...this.acc.filter((a) => a > t0 + 0.2 && a < t1 - 0.2), t1]; }
}

export const BASE = 17;

export interface Hall { ring: Vec2[]; body: Vec2[]; front: Path2; ribs: Vec2[][]; apron: Vec2[]; h: number[]; top: number }
const hall = (ring: Vec2[], body: Vec2[], front: Vec2[], ribs: Vec2[][], apron: Vec2[], h: number[], lift: number, taper: number[], top: number): Hall =>
  ({ ring, body, front: new Path2(front), ribs, apron, top, h: h.map((v, i) => v + lift - (taper[Math.min(i, h.length - 1 - i)] ?? 0)) });
// Heights include ~3 m so the visual crown reaches the peaks seen in photographs; the outer waves taper off.
export const HALLS: Hall[] = [
  hall(S.MICE, S.MICE_BODY, S.MICE_FRONT, S.MICE_RIBS_EXT, S.MICE_APRON, S.MICE_H, 3, [1.5, 0.5], 21),
  hall(S.CASINO, S.CASINO_BODY, S.CASINO_FRONT, S.CASINO_RIBS_EXT, S.CASINO_APRON, S.CASINO_H, 3, [3, 1.2], 22),
  hall(S.THEATRE, S.THEATRE_BODY, S.THEATRE_FRONT, S.THEATRE_RIBS_EXT, S.THEATRE_APRON, S.THEATRE_H, 2, [3, 1.2], 21),
];
/** Roof height across a wave, t = 0 at the western spine. */
export function waveY(hh: number, t: number) {
  const w = hh - 5, e = Math.max(BASE + 3.5, hh - 9);
  return w + (e - w) * t + 7 * Math.sin(Math.PI * Math.pow(t, 0.85));
}
export const stationH = (H: Hall, i: number) => (H.h[Math.max(0, i - 1)] + H.h[Math.min(H.h.length - 1, i)]) / 2;
/** Top of the concave apron under the clerestory. */
export const crownY = (H: Hall, i: number) => Math.max(BASE + 4, waveY(stationH(H, i), 0) - 6);
export const APRON_Y = BASE + 3.2;
export function apronAt(H: Hall, i: number, t: number): P3 {
  const k = Math.min(H.apron.length - 2, Math.floor(i)), f = i - k;
  const c = crownY(H, k) + (crownY(H, k + 1) - crownY(H, k)) * f;
  return up3(mix2(mix2(H.apron[k], H.apron[k + 1], f), mix2(H.ribs[k][0], H.ribs[k + 1][0], f), t), APRON_Y + (c - APRON_Y) * Math.pow(t, 1.8));
}

// ---------- The Shoppes ----------
export const CAN_LAST = S.CAN_IN.length - 1;
export const RUNS: [number, number][] = [[0, S.CAN_CUTS[0][0]], [S.CAN_CUTS[0][1], S.CAN_CUTS[1][0]], [S.CAN_CUTS[1][1], CAN_LAST]];
const DEPTH = S.CAN_IN.map((p, i) => dist2(p, S.CAN_OUT[i]));
const seg = (i: number) => { const k = Math.max(0, Math.min(CAN_LAST - 1, Math.floor(i))); return [k, i - k] as const; };
export const can = (i: number, t: number): P2 => { const [k, f] = seg(i); return mix2(mix2(S.CAN_IN[k], S.CAN_OUT[k], t), mix2(S.CAN_IN[k + 1], S.CAN_OUT[k + 1], t), f); };
export const canDepth = (i: number) => { const [k, f] = seg(i); return DEPTH[k] + (DEPTH[k + 1] - DEPTH[k]) * f; };
/** Point `e` metres inland of the outer canopy line. */
export const canE = (i: number, e: number): P2 => can(i, 1 - e / canDepth(i));

export const SHOP_E = 2.2, SHOP_TOP = 5.0, EAVE_Y = 5.9, EAVE_E = -0.2;
export const SHELL_E = 2.6, SHELL_RUN = 7, LIP_E = -3, SLAT_E = 7;
/** Canopy roof height `e` metres inland of the outer line. */
export const roofY = (e: number) => 15.2 + 6.2 * (1 - Math.pow(1 - Math.min(1, Math.max(0, (e - LIP_E) / 36)), 1.5));
/** Curved upper glazing: v = 0 at the eave, 1 where it meets the roof. */
export function shellAt(v: number): [number, number] {
  const a = (v * Math.PI) / 2, top = roofY(SHELL_E + SHELL_RUN) - 0.3;
  return [SHELL_E + SHELL_RUN * (0.25 * v + 0.75 * (1 - Math.cos(a))), EAVE_Y + (top - EAVE_Y) * (0.25 * v + 0.75 * Math.sin(a))];
}

// Quads of the two view corridors: south-west, south-east, north-east, north-west.
export const MOUTHS: P2[][] = [
  [W(642, -53), W(704, 41), W(722, 1), W(661, -97)],
  [W(713, -205), W(806, -131), W(813, -147), W(719, -225)],
];

/** Frame of the walk-in galleria that interiors fits into the southern corridor. */
const GC = Math.cos(0.5648), GS = Math.sin(0.5648);
export const gal = (x: number, z: number): P2 => [-64.6 + x * GC + z * GS, -21 - x * GS + z * GC];
const galBack = (x: number) => 127.5 + ((120.78 - 128.25) / 32.32) * (x + 16.39);
const galGlass = (x: number) => 29.04 + ((2.78 - 29.04) / 43.46) * (x + 30.95);
/** Ceiling over the galleria. */
export const GAL_TOP = 13.4;
/** Lower level under the galleria, level with the Bayfront station concourse and clear of it. */
export const LOWER_Y = -8;
export const LOWER: P2[] = [gal(-15, 36), gal(14.5, 36), gal(14.5, 116), gal(-15, 116)];

/** Entrance on a glazed front: centre `p` on the glass line, `u` along it, `out` outward. */
export interface Door {
  id: string; p: P2; u: P2; out: P2; rot: number;
  /** Half width of the doorway. */
  hw: number;
  /** Extent of the whole front in door x. */
  x0: number; x1: number;
  /** Half width of the tall glazed portal. */
  pw: number;
  /** Opens onto the walk-in galleria. */
  live: boolean;
}
export const DOOR_DEPTH = 9, DOOR_H = 4.6;
function door(id: string, a: Vec2, c: Vec2, o: { at?: Vec2; hw?: number; pw?: number; live?: boolean } = {}): Door {
  const u = unit(c[0] - a[0], c[1] - a[1]), out: P2 = [-u[1], u[0]], L = dist2(a, c);
  const t = o.at ? (o.at[0] - a[0]) * u[0] + (o.at[1] - a[1]) * u[1] : L / 2;
  return { id, p: [a[0] + u[0] * t, a[1] + u[1] * t], u, out, rot: Math.atan2(out[0], out[1]), hw: o.hw ?? 4.5, x0: -t, x1: L - t, pw: o.pw ?? L / 2, live: !!o.live };
}
/** Point in a door frame: x along the front, z outward. */
export const doorAt = (d: Door, x: number, z: number): P2 => [d.p[0] + d.u[0] * x + d.out[0] * z, d.p[1] + d.u[1] * x + d.out[1] * z];
export const FRONT_T = [0.5, 0.52];
/** Front ends of the two promenade entrances, ordered so that `out` faces the bay. */
export const FRONTS: [P2, P2][] = S.CAN_CUTS.map(([c0, c1], i) => [can(c1, FRONT_T[i]), can(c0, FRONT_T[i])]);
export const ARCH = S.ARCH;
// The Bayfront front stands a metre outside the galleria's rear wall, between the two halls.
const BAY_FRONT: [P2, P2] = [gal(-18.6, galBack(-18.6) + 1), gal(18.5, galBack(18.5) + 1)];
export const ENTRANCES: Door[] = [
  door('shoppes-main', ...FRONTS[0], { at: gal(-3.79, galGlass(-3.79)), hw: 5.1, pw: 12.5, live: true }),
  door('shoppes-north', ...FRONTS[1], { pw: 9 }),
  door('shoppes-bayfront', ...BAY_FRONT, { at: gal(2.5, galBack(2.5) + 1), hw: 3.4, live: true }),
];
/** Collider plugs that close each live doorway until the interior opens. */
export const DOOR_PLUGS: P2[][] = ENTRANCES.filter((d) => d.live).map((d) => [doorAt(d, -d.hw - 0.2, 0.3), doorAt(d, d.hw + 0.2, 0.3), doorAt(d, d.hw + 0.2, -1), doorAt(d, -d.hw - 0.2, -1)]);
export const WATERFRONT = S.WATERFRONT;

/** Shoppes collider outline following the ground-floor glass, notched at each live doorway. */
export function shopShell(): Vec2[] {
  const notch = (d: Door): P2[] => (d.live ? [doorAt(d, -d.hw, 0), doorAt(d, -d.hw, -DOOR_DEPTH), doorAt(d, d.hw, -DOOR_DEPTH), doorAt(d, d.hw, 0)] : []);
  const run = (r: number): P2[] => {
    const [a, c] = RUNS[r], n = Math.ceil((c - a) / 4);
    return Array.from({ length: n + 1 }, (_, k) => canE(c - ((c - a) * k) / n, SHOP_E));
  };
  const [d0, d1, d2] = ENTRANCES;
  // Inner edge and corridors come from the mapped outline; walk the outline clockwise from the Bayfront door.
  const inner = S.SHOPPES.slice(0, 21);
  return [doorAt(d2, d2.x0 + 2, 0), ...notch(d2), doorAt(d2, d2.x1 - 2, 0), ...inner.slice(8), ...run(2), FRONTS[1][0], ...notch(d1), FRONTS[1][1],
    ...run(1), FRONTS[0][0], ...notch(d0), FRONTS[0][1], ...run(0), ...inner.slice(0, 6)];
}

// ---------- plant house north of tower 3 ----------
/** Street face of the plant house, running south so its normal faces Bayfront Avenue. */
export const PLANT_FRONT = new Path2([[202.0, -236.0], [202.4, -197.8], [198.8, -159.2], [194.0, -139.0]]);
export const PLANT_BACK: P2[] = [[213.0, -134.0], [216.7, -151.7], [220.6, -186.6], [221.4, -211.0], [220.6, -237.0]];
export const PLANT_H = 20;
export const PLANT_BODY: Vec2[] = [...PLANT_FRONT.pts, ...PLANT_BACK];
/** Open truss canopy over the drop-off between tower 3 and the plant house. */
/** Arc-frame extent [s0, s1, d0, d1] and eave height. */
export const DROP = { s0: sOf(15.1) + 42, s1: sOf(15.1) + 66, d0: -14, d1: 14, y: 9 };
export const DROP_COLS: [number, number][] = [[DROP.s0 + 3, DROP.d0 + 3], [DROP.s0 + 3, DROP.d1 - 2], [DROP.s0 + 14, DROP.d0 + 8], [DROP.s1 - 3, DROP.d1 - 2]];
export const DOME_C = W(509, -37), DOME_R = 14.5;
export const LINK_Y = 12;
export const LINK_A = W(746, -30), LINK_B = W(818, 1);
export const LINK_HW = 3.6;
export const LINK_LEN = dist2(LINK_A, LINK_B);
/** The modelled span runs into the casino and stops at the glazing of the hotel link. */
export const LINK_T0 = -5, LINK_T1 = JOINT.tAt(0, LINK_GLASS);
/** End of the span at offset `o`, cut along the glazing plane. */
export const linkEnd = (o: number) => JOINT.tAt(o, LINK_GLASS);
export const LINK_ROOF = LINK_Y + 6;
const LU = unit(LINK_B[0] - LINK_A[0], LINK_B[1] - LINK_A[1]);
export const linkAt = (t: number, o: number): P2 => [LINK_A[0] + LU[0] * t - LU[1] * o, LINK_A[1] + LU[1] * t + LU[0] * o];
export const linkStrip = (t0: number, t1: number, o0: number, o1: number): P2[] => [linkAt(t0, o0), linkAt(t1, o0), linkAt(t1, o1), linkAt(t0, o1)];
/** Twin columns stand clear of both the planned and the built carriageway. */
export const LINK_COLS: P2[] = [40, 62].flatMap((t) => [linkAt(t, -2.6), linkAt(t, 2.6)]);

// Event Plaza terraces: concentric steps rising from the water toward the promenade.
export const TERR = { c: [-150, -85] as P2, a: (35.5 * Math.PI) / 180, r0: 52, dr: 3.4, n: 8, rise: 0.3 };
export const terrSpan = (k: number) => ((20 + Math.min(k, 7) * 1.3) * Math.PI) / 180;
export const terrPt = (r: number, a: number): P2 => [TERR.c[0] + Math.cos(TERR.a + a) * r, TERR.c[1] + Math.sin(TERR.a + a) * r];
export function terrRing(k0: number, k1: number, n = 8, widen = 1): P2[] {
  const r0 = TERR.r0 + k0 * TERR.dr, r1 = TERR.r0 + k1 * TERR.dr;
  const s0 = terrSpan(k0) * widen, s1 = terrSpan(k1 - 1) * widen;
  const A: P2[] = [], B: P2[] = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) * 2 - 1; A.push(terrPt(r0, t * s0)); B.unshift(terrPt(r1, t * s1)); }
  return [...A, ...B];
}
