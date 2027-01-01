/**
 * The base under each shell: a deep, smooth eave ring on tapered Y columns and stone pedestals, over a foyer of
 * glazing, stacked balconies and washed walls.
 */
import type { Surface, SurfaceSpec } from '../_kit/kit';
import { ROLE } from './esp-geo-front';
import { type FoyerPlan, RECESS_B, RECESS_T, SILL, columnsOf, foyerPlan } from './foyer';
import { type P2, type V3, TERRACE, add, at, cross, dot, hash, len, mix, mul, norm, sub } from './layout';
import { Mesh, normals2, off } from './mesh';
import type { Shape } from './shape';
import { clearGlass, skinSurface } from './skin';

const UP: V3 = [0, 1, 0], DN: V3 = [0, -1, 0];
const EMIT = { mode: 'emit' as const, day: -1 };

/** Exterior surface lit after dark by esp-geo-front.ts. */
export const outside = (role: number, spec: SurfaceSpec, intensity = 0.3): Surface =>
  skinSurface({ ...spec, params: [0.4, 0, 0, 0, role], shift: 20, glow: { ...EMIT, color: 0xffd8b0, intensity } });
/** Interior surface; by day it takes the kit's indoor light. */
export const within = (role: number, color: number, o: { kind?: number; day?: number; seed?: number; scan?: SurfaceSpec['scan'] } = {}): Surface =>
  skinSurface({ color, roughness: 0.65, variation: 0.1, grime: 0, wet: 0, shift: 25, ...(o.scan ? { scan: o.scan, scanMacro: 0 } : {}),
    params: [o.kind ?? 0, o.day ?? 0.8, 4, 1, role, o.seed ?? 0], glow: { ...EMIT, color: 0xffd0a0, intensity: 1 } });
const traced = (frame: number, seed: number) => skinSurface({ color: 0x3a4c4a, roughness: 0.2, grime: 0, variation: 0, wet: 0, shift: 40, params: [frame, seed] });

const S = {
  eave: outside(ROLE.eave, { color: 0xd2cdc4, roughness: 0.6, variation: 0.12, grime: 0.2, scan: 'render', scanStrength: 0.5, scanMacro: 0.4 }),
  column: outside(ROLE.column, { color: 0xd2cdc4, roughness: 0.6, variation: 0.12, grime: 0.2, scan: 'render', scanStrength: 0.5, scanMacro: 0.4 }),
  pedestal: outside(ROLE.pedestal, { color: 0x8c7c74, roughness: 0.9, variation: 0.25, grime: 0.3, scan: 'granite' }),
  sill: outside(ROLE.sill, { color: 0x8c7c74, roughness: 0.72, variation: 0.25, grime: 0.3, scan: 'granite' }),
  apron: outside(ROLE.apron, { color: 0x8e8a84, roughness: 0.75, scan: 'paving', grime: 0.2 }),
  mullion: outside(ROLE.mullion, { color: 0x5c6261, roughness: 0.5, metalness: 0.4, grime: 0.1 }, 0.1),
  dark: outside(ROLE.mullion, { color: 0x3e4040, roughness: 0.6, grime: 0.1 }, 0),
  glass: clearGlass(0x8ab0a4, 0.08, 0.15, [1.5, 2.4]),
  wall: [within(ROLE.wall, 0xc8bca8, { seed: 1 }), within(ROLE.wall, 0xc8bca8, { seed: 7 })],
  timber: within(ROLE.timber, 0xa07a5a, { scan: 'timber' }),
  ceil: within(ROLE.ceil, 0xc8c0b0, { kind: 3, day: 0.9 }),
  floor: within(ROLE.floor, 0xb0a696, { kind: 2, day: 1 }),
  front: within(ROLE.front, 0x8a6a50, { scan: 'timber' }),
  stuff: within(ROLE.stuff, 0x84644c),
  seat: within(ROLE.stuff, 0x6e4a40),
  seat2: within(ROLE.stuff, 0x4c5a5e),
  pillar: within(ROLE.pillar, 0xc8c0b0),
  stair: within(ROLE.stair, 0xc0b8aa),
  sign: within(ROLE.sign, 0xb8ae9e),
  cove: within(ROLE.cove, 0xe0d8c8),
  rail: within(ROLE.rail, 0x8d9294),
};

/** Section of the eave: outward, up, and position from the inner soffit (0) over the face (0.45–0.87) to the lip (1). */
const EAVE: [number, number, number][][] = [
  [[-4.6, -1.3, 0], [-1.5, -1.75, 0.25], [0.5, -2.0, 0.4], [1.1, -1.85, 0.47], [1.45, -1.45, 0.56], [1.55, -0.9, 0.7], [1.5, -0.4, 0.84], [1.3, -0.15, 0.9], [-0.4, 0.12, 1]],
  [[-4.2, -1.3, 0], [0.5, -2.0, 0.4], [1.45, -1.45, 0.56], [1.5, -0.35, 0.85], [-0.3, 0.15, 1]],
  [[-4, -1.3, 0], [1.0, -1.8, 0.47], [1.4, -0.2, 0.86], [-0.3, 0.15, 1]],
];
const UNDER = 1.6;

/** Tapered member with chamfered corners. Light falls from a fitting `d0` metres before `a`. */
function member(m: Mesh, a: V3, b: V3, side: V3, w0: number, w1: number, h0: number, h1: number, d0: number, d1: number, k: number, key: V3, chamfer: boolean) {
  const f = norm(sub(b, a)), o = norm(sub(side, mul(f, dot(side, f)))), s = cross(f, o);
  const c = 0.7;
  const sec: P2[] = chamfer ? [[1, -c], [1, c], [c, 1], [-c, 1], [-1, c], [-1, -c], [-c, -1], [c, -1]] : [[1, -1], [1, 1], [-1, 1], [-1, -1]];
  const P = (ctr: V3, q: P2, w: number, h: number) => add(add(ctr, o, q[0] * w * 0.5), s, q[1] * h * 0.5);
  for (let i = 0; i < sec.length; i++) {
    const p = sec[i], q = sec[(i + 1) % sec.length];
    const n = norm(add(mul(o, p[0] + q[0]), s, p[1] + q[1]));
    const g = k * (0.08 + 0.92 * Math.pow(Math.max(0, dot(n, key)), 1.3));
    m.phase(Math.max(0, 0.2 - dot(n, o)));
    const e = chamfer && i % 2 ? 0.3 : 1;
    m.quadUV([P(a, p, w0, h0), P(a, q, w0, h0), P(b, q, w1, h1), P(b, p, w1, h1)], [[-e, d0], [e, d0], [e, d1], [-e, d1]], n, 0.95, 0.9, g, g);
  }
  m.phase(0);
}

export function buildGeoBase(m: Mesh, sh: Shape, hidden: (x: number, z: number) => boolean) {
  const lod = m.lod, cols = columnsOf(sh), near = lod === 0;
  const n = [cols * 8, cols * 4, 32][lod];
  const rim = sh.rim(n).map((p) => sh.world(p));
  const plan: P2[] = rim.map((p) => [p[0], p[2]]);
  const N = normals2(plan, true, [sh.s.cx, sh.s.cz]);
  const U = [0];
  for (let i = 0; i < n; i++) U.push(U[i] + Math.hypot(plan[(i + 1) % n][0] - plan[i][0], plan[(i + 1) % n][1] - plan[i][1]));
  const uk = (Math.round(U[n] / 12) * 12) / U[n];
  const bay = (i: number) => (i / n) * cols;
  const seed = sh.s.name === 'concert' ? 1 : 2;

  // Eave ring with smoothed normals around the ring and across its rounded face.
  const prof = EAVE[lod];
  const P = (i: number, k: number): V3 => [rim[i][0] + N[i][0] * prof[k][0], rim[i][1] + prof[k][1], rim[i][2] + N[i][1] * prof[k][0]];
  const segN = prof.slice(0, -1).map((p, k): P2 => { const dx = prof[k + 1][0] - p[0], dy = prof[k + 1][1] - p[1], l = Math.hypot(dx, dy); return [dy / l, -dx / l]; });
  const nAt = (i: number, k: number, seg: number): V3 => {
    let [x, y] = segN[seg];
    const other = segN[k === seg ? seg - 1 : seg + 1];
    if (near && other && x * other[0] + y * other[1] > 0.5) { x += other[0]; y += other[1]; }
    return norm([N[i][0] * x, y, N[i][1] * x]);
  };
  const aoAt = (v: number) => 0.6 + 0.4 * Math.min(1, v * 2);
  m.use(S.eave);
  for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, v0 = prof[k][2], v1 = prof[k + 1][2];
    m.quadUV([P(i, k), P(j, k), P(j, k + 1), P(i, k + 1)], [[bay(i), v0], [bay(i + 1), v0], [bay(i + 1), v1], [bay(i), v1]],
      [N[i][0] * segN[k][0], segN[k][1], N[i][1] * segN[k][0]], aoAt(v0), aoAt(v1), 1, 1, [nAt(i, k, k), nAt(j, k, k), nAt(j, k + 1, k), nAt(i, k + 1, k)]);
  }
  if (lod < 2) { m.use(S.dark, 0.5, 0); m.sweep(rim, N, [[0.2, 0.05], [-0.6, 0.5]], true); }

  const built = new Set<number>();
  if (near) {
    const F = foyerPlan(sh, hidden);
    for (const run of F.runs) { foyer(m, F, run, 0); for (const i of run.slice(0, -1)) built.add(i % n); }
  }
  const far = traced(1, seed * 5);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, mid = mix(rim[i], rim[j], 0.5);
    const inside = hidden(mid[0], mid[2]);
    const y0 = inside ? TERRACE : SILL, t0 = rim[i][1] - 1.2, t1 = rim[j][1] - 1.2;
    if (t0 - y0 < 0.5 && t1 - y0 < 0.5) continue;
    const p0 = off(plan[i], N[i], -RECESS_T), p1 = off(plan[j], N[j], -RECESS_T);
    const b0 = off(plan[i], N[i], -RECESS_B), b1 = off(plan[j], N[j], -RECESS_B);
    const n0 = norm([N[i][0], -0.1, N[i][1]]), n1 = norm([N[j][0], -0.1, N[j][1]]);
    const u0 = U[i] * uk, u1 = U[i + 1] * uk, g = inside ? 0.7 : 1;
    if (!built.has(i)) {
      m.use(far);
      m.quadUV([at(b0, y0), at(b1, y0), at(p1, t1), at(p0, t0)], [[u0, y0], [u1, y0], [u1, t1], [u0, t0]], n0, 0.85, 0.55, g, g, [n0, n1, n1, n0]);
    }
    if (inside) continue;
    const o0 = off(plan[i], N[i], -1.0), o1 = off(plan[j], N[j], -1.0), c0 = (bay(i) + 0.5) * 12, c1 = (bay(i + 1) + 0.5) * 12;
    m.use(S.sill);
    m.quadUV([at(o0, -3), at(o1, -3), at(o1, SILL), at(o0, SILL)], [[c0, -3], [c1, -3], [c1, SILL], [c0, SILL]], [N[i][0], 0, N[i][1]], 0.5, 0.95);
    m.use(S.apron);
    m.quadUV([at(o0, SILL), at(o1, SILL), at(b1, SILL), at(b0, SILL)], [[u0, 3], [u1, 3], [u1, 0], [u0, 0]], UP, 0.9, 0.7, 0.3, 1.1);
  }

  if (lod === 2) return;
  const R = sh.rim(cols * 2).map((p) => sh.world(p));
  const RN = normals2(R.map((p) => [p[0], p[2]] as P2), true, [sh.s.cx, sh.s.cz]);
  const top = (i: number): V3 => { const k = i % R.length; return [R[k][0] + RN[k][0] * 0.2, R[k][1] - UNDER, R[k][2] + RN[k][1] * 0.2]; };
  for (let c = 0; c < cols; c++) {
    const i = c * 2 + 1, p = R[i], nn = RN[i];
    if (hidden(p[0], p[2])) continue;
    const k = 0.8 + 0.35 * hash(c, cols);
    const foot: V3 = [p[0] - nn[0] * 1.3, 0, p[2] - nn[1] * 1.3];
    const split = p[1] - 1 - Math.min(7.5, (p[1] - 1) * 0.55);
    const fork: V3 = [foot[0] + nn[0] * 0.3, split, foot[2] + nn[1] * 0.3];
    const ped = Math.min(split - 0.6, 3.4 + (p[1] - 11) * 0.45);
    const side: V3 = [nn[0], 0, nn[1]], along: V3 = [-nn[1], 0, nn[0]];
    const key = norm(add(add(side, along, 0.5), [0, -0.25, 0]));

    m.use(S.column);
    for (const e of [i - 1, i + 1]) {
      const T = top(e), l = len(sub(T, fork));
      member(m, fork, T, side, 1.05, 0.9, 1.2, 0.8, 0.6, 0.6 + l, k, key, near);
    }
    const base: V3 = [foot[0], ped - 0.1, foot[2]], neck = add(fork, [0, 0.3, 0]);
    member(m, base, neck, side, 1.1, 1.1, 1.05, 1.3, 0, len(sub(neck, base)), k, key, near);

    const Q = (a: number, d: number, y: number) => add(add([foot[0], y, foot[2]], along, a), side, d);
    const sh0 = ped - 0.8, hw = 1.1, hd = 1.0, ch = 0.25;
    const ringAt = (w: number, d: number, y: number) => near
      ? [Q(-w + ch, -d, y), Q(w - ch, -d, y), Q(w, -d + ch, y), Q(w, d - ch, y), Q(w - ch, d, y), Q(-w + ch, d, y), Q(-w, d - ch, y), Q(-w, -d + ch, y)]
      : [Q(-w, -d, y), Q(w, -d, y), Q(w, d, y), Q(-w, d, y)];
    const rings = [ringAt(hw, hd, -3), ringAt(hw, hd, sh0), ringAt(0.6, hd * 0.8, ped)], ys = [-3, sh0, ped];
    const bracket = sh0 - 1.0;
    m.use(S.pedestal).phase(bracket);
    for (let r = 0; r < 2; r++) for (let j = 0; j < rings[0].length; j++) {
      const A = rings[r], B = rings[r + 1], jj = (j + 1) % A.length;
      const o = norm(sub(mix(A[j], A[jj], 0.5), [foot[0], ys[r], foot[2]]));
      const g = k * (0.1 + 0.9 * Math.min(1, Math.max(0, dot(o, key) * 1.2)));
      // One fitting lights the whole pedestal, so the offset across runs over its faces.
      const across = (p: V3) => dot(sub(p, foot), along) - 0.3 * (hd - dot(sub(p, foot), side));
      m.quadUV([A[j], A[jj], B[jj], B[j]], [[across(A[j]), ys[r]], [across(A[jj]), ys[r]], [across(B[jj]), ys[r + 1]], [across(B[j]), ys[r + 1]]], r ? add(o, [0, 0.8, 0]) : o, r ? 1 : 0.6, 1, g, g);
    }
    const cap = rings[2];
    for (let j = 1; j < cap.length - 1; j++) m.tri(cap[0], cap[j], cap[j + 1], UP);
    if (near) {
      m.use(S.dark, 1, 0);
      m.beam(Q(-0.45, hd + 0.14, bracket), Q(0.45, hd + 0.14, bracket), 0.28, 0.2);
      m.beam(Q(0, hd + 0.5, 0), Q(0, hd + 0.5, 0.25), 0.4, 0.3);
      m.use(S.cove, 1, 1.5);
      m.quad(Q(-0.35, hd + 0.05, bracket + 0.11), Q(0.35, hd + 0.05, bracket + 0.11), Q(0.35, hd + 0.26, bracket + 0.11), Q(-0.35, hd + 0.26, bracket + 0.11), UP);
      m.quad(Q(-0.15, hd + 0.4, 0.26), Q(0.15, hd + 0.4, 0.26), Q(0.15, hd + 0.6, 0.26), Q(-0.15, hd + 0.6, 0.26), UP);
    }
  }
}

const H = 4.8, PANE = 2.4, TH = 0.6, BACK = RECESS_B + 9;

/** One open stretch of foyer. level 0 builds it; 1 and 2 add detail for the higher tiers. */
function foyer(m: Mesh, F: FoyerPlan, run: number[], level: number) {
  const last = run.length - 1;
  const w = (k: number) => run[k] % F.n;
  const top = (k: number) => F.rim[w(k)][1] - 1.2;
  const P = (k: number, d: number, y: number): V3 => at(off(F.plan[w(k)], F.N[w(k)], -d), y);
  const G = (k: number, y: number, d = 0): V3 => P(k, RECESS_B + ((RECESS_T - RECESS_B) * (y - SILL)) / (top(k) - SILL) + d, y);
  const out = (k: number): V3 => [F.N[w(k)][0], 0, F.N[w(k)][1]];
  const U = [0];
  for (let k = 1; k <= last; k++) U.push(U[k - 1] + (F.U[w(k - 1) + 1] - F.U[w(k - 1)]));
  const step = U[last] / last;
  const Q = (k: number, d: number, y: number): V3 => { const i = Math.min(last - 1, Math.max(0, Math.floor(k))); return mix(P(i, d, y), P(i + 1, d, y), k - i); };
  const seed = F.sh.s.name === 'concert' ? 1 : 2;
  const low = (k: number) => Math.min(top(k), top(k + 1));
  const deckY = (l: number) => SILL + H * (l + 1);
  const has = (k: number, l: number) => k >= 0 && k < last && low(k) > deckY(l) + 1.6;
  // Balconies step back as they rise and swell gently along the concourse.
  const deckD = (k: number, l: number) => RECESS_B + 2.4 + l * 1.1 + 0.7 * Math.sin(U[k] / 9 + seed + l * 1.7);
  const light = (k: number) => 0.9 + 0.2 * Math.sin(U[Math.min(last, Math.round(k))] / 13 + seed * 2);
  const back = traced(0, seed * 5 + 2);

  const span = Math.round(9 / step), stairs: number[] = [];
  for (let k = 8; k + span < last - 6; k += Math.round(44 / step)) if (has(k, 0) && has(k + span, 0)) stairs.push(k);

  const piece = (s: Surface, k: number, d: number, y: number, wd: number, h: number, dep: number, L: number) => {
    const o = out(Math.min(last, Math.floor(k))), t = norm(cross(UP, o)), c = Q(k, d, y);
    m.use(s, 1, L);
    m.cuboid(add(add(c, t, -wd / 2), o, dep / 2), mul(t, wd), [0, h, 0], mul(o, -dep), 4, 0.7, 1);
  };

  for (let k = 0; k < last; k++) {
    const o = out(k), gn = norm([o[0], -0.1, o[2]]), t0 = top(k), t1 = top(k + 1), s0 = U[k], s1 = U[k + 1], L = light(k);
    const ys: number[] = [];
    for (let y = SILL + PANE; y < low(k) - 0.8; y += PANE) ys.push(y);

    if (level === 1) {
      m.use(S.rail, 1, L);
      m.bar(G(k, SILL, 0.3), G(k, t0, 0.3), gn, 0.06, 0.3);
      for (let l = 0; has(k, l); l++) {
        const y = deckY(l), d0 = deckD(k, l) + 0.15, d1 = deckD(k + 1, l) + 0.15;
        m.beam(P(k, d0, y + 0.8), P(k + 1, d1, y + 0.8), 0.04);
        const mid = mix(P(k, d0, y + 0.5), P(k + 1, d1, y + 0.5), 0.5);
        m.beam(mid, add(mid, UP, 0.6), 0.04);
      }
      continue;
    }
    if (level === 2) {
      m.use(S.mullion, 1, 0.5);
      for (const y of ys) { const c = G(k, y); m.beam(c, add(c, gn, 0.16), 0.16, 0.16, { sides: 6, cap: true }); }
      for (let l = 0; has(k, l); l++) {
        const y = deckY(l), d0 = deckD(k, l), d1 = deckD(k + 1, l);
        m.use(S.stuff, 1, L * 0.6);
        for (let j = 0; j < 4; j++) { const c = mix(P(k, d0, y - TH), P(k + 1, d1, y - TH), j / 4); m.rib(c, add(c, UP, TH + 0.5), o, 0.1, 0.03); }
      }
      continue;
    }

    m.use(S.glass);
    m.quadUV([G(k, SILL), G(k + 1, SILL), G(k + 1, t1), G(k, t0)], [[s0, SILL], [s1, SILL], [s1, t1], [s0, t0]], gn);
    m.use(S.mullion, 0.9, 0.3);
    m.rib(G(k, SILL), G(k, t0), gn, k % 2 ? 0.05 : 0.1, 0.05);
    m.rib(G(k, SILL + 0.06), G(k + 1, SILL + 0.06), gn, 0.12, 0.1);
    ys.forEach((y, j) => m.rib(G(k, y), G(k + 1, y), gn, j % 2 ? 0.1 : 0.05, 0.05));

    m.use(S.floor, 1, L);
    m.quad(P(k, RECESS_B - 0.1, SILL), P(k + 1, RECESS_B - 0.1, SILL), P(k + 1, BACK, SILL), P(k, BACK, SILL), UP, 1, 0.7);

    // Storeys up the back wall, each closed by the balcony above it.
    let l = 0;
    for (; has(k, l); l++) {
      const fl = SILL + H * l, y = deckY(l), d0 = deckD(k, l), d1 = deckD(k + 1, l), ceil = y - TH;
      wall(fl, ceil);
      m.use(S.ceil, 1, L).phase(BACK - d0);
      m.quadUV([P(k, d0, ceil), P(k + 1, d1, ceil), P(k + 1, BACK, ceil), P(k, BACK, ceil)], [[s0, 0], [s1, 0], [s1, BACK - d1], [s0, BACK - d0]], DN, 1, 0.85);
      m.use(S.front, 1, L);
      m.quadUV([P(k, d0, ceil), P(k + 1, d1, ceil), P(k + 1, d1, y + 0.5), P(k, d0, y + 0.5)], [[s0, 0], [s1, 0], [s1, 1], [s0, 1]], o);
      m.use(S.floor, 1, L);
      m.quad(P(k, d0, y), P(k + 1, d1, y), P(k + 1, BACK, y), P(k, BACK, y), UP, 1, 0.7);
      m.use(S.rail, 1, L);
      m.rib(P(k, d0 + 0.15, y + 1.1), P(k + 1, d1 + 0.15, y + 1.1), o, 0.08, 0.06);
      if (k % 2 === 0) m.beam(P(k, d0 + 0.15, y + 0.5), P(k, d0 + 0.15, y + 1.1), 0.05);
      if (l === 0 && w(k) % 6 === 3) {
        m.use(S.pillar, 1, L);
        const c = P(k, d0 + 0.7, SILL);
        m.column(c, [c[0], ceil, c[2]], 0.32, 0.32, 8, 1, () => 0.9, () => L);
      }
      for (const [e, kk, sg] of [[k - 1, k, -1], [k + 1, k + 1, 1]] as const) if (!has(e, l)) {
        const dir = mul(norm(sub(P(k + 1, 5, 0), P(k, 5, 0))), sg), d = deckD(kk, l);
        m.use(S.front, 1, L);
        m.quadUV([P(kk, d, ceil), P(kk, BACK, ceil), P(kk, BACK, y + 0.5), P(kk, d, y + 0.5)], [[0, 0], [6, 0], [6, 1], [0, 1]], dir);
      }
    }
    // Top storey: a wall under a shallow canopy, then the deeper volume of the shell.
    const fl = SILL + H * l, cap = Math.min(fl + H - TH, Math.max(t0, t1) + 0.3);
    wall(fl, cap);
    if (Math.max(t0, t1) + 0.3 > cap) {
      const d = BACK - 3.5;
      m.use(S.ceil, 1, L).phase(3.5);
      m.quadUV([P(k, d, cap), P(k + 1, d, cap), P(k + 1, BACK, cap), P(k, BACK, cap)], [[s0, 0], [s1, 0], [s1, 3.5], [s0, 3.5]], DN);
      m.use(S.front, 1, L);
      m.quadUV([P(k, d, cap), P(k + 1, d, cap), P(k + 1, d, cap + 0.7), P(k, d, cap + 0.7)], [[s0, 0], [s1, 0], [s1, 1], [s0, 1]], o);
      m.use(back, 1, L * 0.9);
      m.quadUV([P(k, BACK, cap), P(k + 1, BACK, cap), P(k + 1, BACK, Math.max(cap, t1 + 0.4)), P(k, BACK, Math.max(cap, t0 + 0.4))],
        [[s0, cap], [s1, cap], [s1, Math.max(cap, t1 + 0.4)], [s0, Math.max(cap, t0 + 0.4)]], o);
    }
    m.use(S.ceil, 0.8, L * 0.9).phase(BACK - RECESS_T);
    m.quadUV([G(k, t0 + 0.2), G(k + 1, t1 + 0.2), P(k + 1, BACK, t1 + 0.4), P(k, BACK, t0 + 0.4)], [[s0, 0], [s1, 0], [s1, 10], [s0, 10]], DN);

    function wall(a: number, b: number) {
      const kind = hash(Math.floor(s0 / 12), l + 3, seed);
      m.use(kind < 0.3 ? S.timber : S.wall[seed - 1], 1, L).phase(b - a);
      m.quadUV([P(k, BACK, a), P(k + 1, BACK, a), P(k + 1, BACK, b), P(k, BACK, b)], [[s0, 0], [s1, 0], [s1, b - a], [s0, b - a]], o, 0.7, 1);
    }
  }

  if (level === 0) {
    for (const [k, kk] of [[0, 1], [last, last - 1]]) {
      m.use(S.stuff, 0.8, 0.8);
      m.quad(G(k, SILL), P(k, BACK, SILL), P(k, BACK, top(k) + 0.4), G(k, top(k) + 0.2), sub(P(kk, 5, 0), P(k, 5, 0)));
    }
    // Escalators climbing to the first balcony.
    for (const a of stairs) {
      const b = a + span, d0 = RECESS_B + 0.9, d1 = RECESS_B + 2.4, y0 = SILL, y1 = deckY(0), o = out(a), L = light(a);
      m.use(S.stair, 1, L);
      m.quad(Q(a, d0, y0), Q(b, d0, y1 - 0.9), Q(b, d0, y1 + 0.1), Q(a, d0, y0 + 0.5), o);
      m.quad(Q(a, d0, y0), Q(b, d0, y1 - 0.9), Q(b, d1, y1 - 0.9), Q(a, d1, y0), DN);
      m.use(S.stuff, 1, L);
      m.quad(Q(a, d0, y0 + 0.2), Q(b, d0, y1), Q(b, d1, y1), Q(a, d1, y0 + 0.2), UP);
      m.use(S.cove, 1, L * 0.8);
      m.quad(Q(a, d0 - 0.02, y0 + 0.3), Q(b, d0 - 0.02, y1 - 0.15), Q(b, d0 - 0.02, y1 - 0.05), Q(a, d0 - 0.02, y0 + 0.4), o);
      m.use(S.rail, 1, L);
      for (const d of [d0 + 0.05, d1 - 0.05]) m.beam(Q(a, d, y0 + 1.1), Q(b, d, y1 + 1.1), 0.08);
      const e = Math.min(last, b + 2.5 / step);
      m.use(S.stair, 1, L);
      m.quad(Q(b, d0, y1 - 0.9), Q(e, d0, y1 - 0.9), Q(e, d0, y1 + 0.1), Q(b, d0, y1 + 0.1), o);
      m.quad(Q(b, d0, y1 - 0.9), Q(e, d0, y1 - 0.9), Q(e, d1 + 2, y1 - 0.9), Q(b, d1 + 2, y1 - 0.9), DN);
      m.quad(Q(b, d0, y1), Q(e, d0, y1), Q(e, d1 + 2, y1), Q(b, d1 + 2, y1), UP);
    }
  }

  // Counters, seating and lit signs.
  const every = [8, 5, 4][level] / step;
  for (let k = 3 + level * 1.3, i = 0; k < last - 3; k += every * (0.7 + 0.6 * hash(i, seed, level + 3)), i++) {
    if (stairs.some((a) => k > a - 2 && k < a + span + 3)) continue;
    const r = hash(i, seed, level + 11), L = light(k), d = RECESS_B + 1.8 + hash(i, 3, level) * 1.5;
    const cloth = hash(i, 22) < 0.5 ? S.seat : S.seat2;
    if (level > 0) {
      piece(cloth, k, d + 1.5, SILL, 1.2, 0.45, 0.7, L);
      if (has(Math.floor(k), 0)) piece(S.stuff, k, BACK - 1.2, deckY(0), 1.8, 0.9, 0.6, L);
      continue;
    }
    if (r < 0.35) { piece(S.stuff, k, BACK - 1.8, SILL, 4, 1.05, 0.8, L); piece(S.stair, k, BACK - 1.8, SILL + 1.05, 4.2, 0.08, 1, L); }
    else if (r < 0.65) { piece(cloth, k, d, SILL, 2.4, 0.45, 0.8, L); piece(cloth, k, d + 0.35, SILL + 0.45, 2.4, 0.4, 0.2, L); }
    else {
      const hw = 0.6 / step;
      m.use(S.sign, 1, L).phase(hash(i, 5, seed));
      m.quadUV([Q(k - hw, d, SILL + 0.3), Q(k + hw, d, SILL + 0.3), Q(k + hw, d, SILL + 2.3), Q(k - hw, d, SILL + 2.3)], [[0, 0], [1, 0], [1, 1], [0, 1]], out(Math.floor(k)));
      piece(S.stuff, k, d + 0.1, SILL, 1.3, 0.3, 0.3, L * 0.5);
    }
  }
}

export function geoBaseDetail(m: Mesh, sh: Shape, hidden: (x: number, z: number) => boolean, level: number) {
  const F = foyerPlan(sh, hidden);
  for (const run of F.runs) foyer(m, F, run, level);
}
