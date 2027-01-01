// The Robinson Road wall ride as the plain frontage in the street photos: a painted kerb, grey hoarding,
// an open band with columns and props, and unmarked profiled cladding. The starter ramp is laid in asphalt.
import { rampHeight, rampProfile } from '../../../../sim/track';
import type { Ramp, WallRide } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { E as EM, Frame, UP, add, cross, lerp, mat, mul, norm, sub, type Mat, type V3 } from '../../geo';
import { LAND, M, Pen, shadeStrip } from '../stunts/kit';
import type { Out } from '../stunts/ramp';
import { W } from '../wallfix/shader';
import type { Calm } from './flag';
import { CALM_CODE, KIND } from './shader';

const mk = (c: number, pat: number, rough: number, metal: number, par: number) => mat(c, { pat, rough, metal, glow: par, mode: EM.none });
const kerb = (p: number) => mk(0xc4c2bc, W.kerb, 0.75, 0, p);
const HOARD = 0xa6a5a0, CLAD = 0xa3a6a8, ROAD = 0x58575a;

export function calmWall(ctx: Ctx, pi: PathInfo, w: WallRide, s0: number, s1: number, o: Out, lamps: { p: V3; r: number; k: number }[]) {
  const H = w.height, L = s1 - s0, side = w.side;
  const N = Math.ceil(L), fr = Array.from({ length: N + 1 }, (_, i) => ctx.frameAt(pi, s0 + (L * i) / N));
  /** Point `a` along the wall, `y` up and `e` behind the riding face. */
  const Q = (a: number, y: number, e = 0): V3 => {
    const f = (Math.max(0, Math.min(L, a)) / L) * N, i = Math.min(N - 1, Math.floor(f)), t = f - i;
    const A = fr[i]!, B = fr[i + 1]!, p = Ctx.pt(A, side * (Ctx.edge(A, side) + e), y), q = Ctx.pt(B, side * (Ctx.edge(B, side) + e), y);
    return [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
  };
  const fwdAt = (a: number) => norm(sub(Q(a + 0.5, 0), Q(a - 0.5, 0)));
  const outAt = (a: number) => norm(sub(Q(a, 0, 1), Q(a, 0, 0)));
  let depth = 3;
  const site = ctx.opts.site;
  if (site?.inBuilding) for (let a = 2; a < L; a += 6) for (let e = 0.8; e < depth; e += 0.4) { const p = Q(a, 0, e); if (site.inBuilding(p[0], p[2], 0.2)) { depth = Math.max(1, e - 0.3); break; } }

  const bays = Math.max(4, Math.round(L / 2.4)), B = L / bays;
  const yK = 0.2, yH = 2.3, yC = 3.6, deep = Math.min(1.6, depth - 0.3), back = deep + 0.1;
  const pitch = B / 5;
  const galv = M.steel(0x9a9ea2, 0.4, 0.5), trim = M.coat(0x9c9e9e, 0.6), recess = M.coat(0x3c3e40, 0.9), conc = M.concrete(0x9a9892, 3);
  const hoard = mk(HOARD, CALM_CODE, 0.65, 0.05, KIND.hoardCued), hoardPlain = mk(HOARD, CALM_CODE, 0.65, 0.05, KIND.hoard);
  const clad = mk(CLAD, CALM_CODE, 0.7, 0.05, KIND.clad);
  // The gate fills one chevron spacing, so no chevron is cut off.
  const gate = 2 * Math.round(bays * 0.22), g0 = gate * B, g1 = g0 + 2 * B;

  for (const fine of [true, false]) {
    const p = new Pen(fine ? o.near : o.far, LAND, 3, fine);
    const run = (a: number, b: number, prof: [number, number][], m: Mat, ao?: number[], caps = true) => {
      const n = Math.max(1, Math.ceil((b - a) / 3)), as = Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
      p.sweep(as.map((x) => Q(x, 0)), prof, m, { side: (i) => outAt(as[i]!), ao, caps, v0: a });
    };
    const sheet = (a: number, b: number, ya: number, yb: number, e: number, m: Mat, ao0 = 0.9, ao1 = 1) => {
      const n = Math.max(1, Math.ceil((b - a) / 4.8));
      p.grid(n, fine ? 3 : 1, (u, t) => Q(lerp(a, b, u), lerp(ya, yb, t), e), m, mul(outAt((a + b) / 2), -1), (u, t) => [lerp(a, b, u), t * (yb - ya)], (_u, t) => lerp(ao0, ao1, t));
    };

    // Backing behind the open band.
    run(0, L, [[deep, -0.5], [deep, H - 0.1], [back, H - 0.1], [back, -0.5]], recess, [0.8, 0.8, 0.8, 0.8], false);

    // Kerb and hoarding, broken by one site gate.
    run(0, L, [[-0.12, -0.3], [-0.12, yK], [0.06, yK]], kerb(B / 2), [0.85, 1, 1]);
    p.use(B / 2, yH - yK);
    sheet(0, g0, yK, yH, 0.04, hoard, 0.9, 1);
    sheet(g1, L, yK, yH, 0.04, hoard, 0.9, 1);
    p.use(B, yH - yK);
    sheet(g0, g1, yK, yH, 0.07, hoardPlain, 0.9, 1);
    p.use();
    run(0, L, [[0.06, yH - 0.03], [0.02, yH], [0.02, yH + 0.04], [0.14, yH + 0.05]], trim, [0.7, 1, 1, 0.9]);
    run(0, L, [[0.14, yH - 0.3], [deep, yH - 0.3]], recess, [0.6, 0.5], false);
    if (fine) {
      for (const a of [g0, g0 + B, g1]) p.bar(Q(a, yK, 0.04), Q(a, yH + 0.04, 0.04), 0.07, 0.07, galv, fwdAt(a));
      for (const y of [yK + 0.08, (yK + yH) / 2]) p.bar(Q(g0, y, 0.05), Q(g1, y, 0.05), 0.05, 0.05, galv, outAt(g0));
    }

    // The open band: concrete columns and slim props in front of a dim interior.
    run(0, L, [[deep, yC - 0.1], [0.04, yC - 0.1], [0.04, yC], [0.1, yC + 0.02]], trim, [0.45, 0.7, 1, 1]);
    for (let i = 0; i <= bays; i++) {
      const a = Math.min(L - 0.3, Math.max(0.3, i * B));
      if (i % 2 === 0) p.bar(Q(a, yH - 0.3, 0.45), Q(a, yC, 0.45), 0.55, 0.55, conc, fwdAt(a));
      else if (fine) for (const d of [-0.5, 0.5]) p.rod(Q(a + d, yH - 0.3, 0.7), Q(a + d + 0.25, yC - 0.1, 0.7), 0.03, galv, 5);
      if (fine && i < bays && i % 4 === 1) p.quad(Q(a - 0.6, yH + 0.45, deep - 0.03), Q(a + 0.6, yH + 0.45, deep - 0.03), Q(a + 0.6, yH + 0.55, deep - 0.03), Q(a - 0.6, yH + 0.55, deep - 0.03), mul(outAt(a), -1), M.lamp(0xffe2b8, 0.7));
    }

    // Unmarked cladding up to a slim flashing.
    p.use(pitch, H - yC);
    sheet(0, L, yC, H, 0.1, clad, 0.92, 1);
    p.use();
    run(0, L, [[0.1, H - 0.06], [0.07, H - 0.04], [0.07, H + 0.03], [back, H + 0.03]], trim, [0.8, 1, 1, 1]);

    // Returns at both ends.
    for (const [a, sg] of [[0, -1], [L, 1]] as const) {
      const n = mul(fwdAt(a), sg), D = Math.max(1.2, Math.min(depth, 2.6));
      const f = new Frame(add(Q(a, 0, D / 2), n, 0.02), cross(UP, n), UP, n);
      const face = (ya: number, yb: number, m: Mat, v0 = 0) => p.quad(f.p(-D / 2, ya, 0), f.p(D / 2, ya, 0), f.p(D / 2, yb, 0), f.p(-D / 2, yb, 0), n, m, [0, v0, D, v0, D, v0 + yb - ya, 0, v0 + yb - ya], 0.85, 1);
      face(-0.4, yK, kerb(0.6), -0.4);
      p.use(D / 2, yH - yK); face(yK, yH, hoardPlain);
      p.use(); face(yH, yC, recess);
      p.use(pitch, H - yC); face(yC, H, clad);
      p.use();
      p.bar(Q(a, 0, 0.1), Q(a, H + 0.03, 0.1), 0.12, 0.14, trim, fwdAt(a));
      if (sg < 0) p.panel(f, 0, 1.3, 0.02, 0.3, 0.9, M.hazard(0xb08a34, 0.36));
    }
  }
  // Even light along the frontage, as from the street lamps opposite.
  for (let a = B * 2; a < L; a += B * 4) lamps.push({ p: Q(a, H - 3, -3.5), r: 14, k: 1.15 });
  const A: V3[] = [], C: V3[] = [];
  for (let a = 0; a <= L + 0.01; a += L / 16) { A.push(Q(a, ctx.lift, -0.1)); C.push(Q(a, ctx.lift, -1.4)); }
  shadeStrip(o.shade, A, C, 1.0);
}

export function calmRamp(ctx: Ctx, pi: PathInfo, r: Ramp, v: Calm, o: Out) {
  const hw = r.width / 2, d = r.offset, bl = r.bevelL ?? 0, br = r.bevelR ?? 0;
  const L = r.length, H = r.height, s0 = r.s - L, s1 = r.s - 0.02;
  const road = mk(ROAD, CALM_CODE, 0.88, 0, v === 'calm' ? KIND.road : KIND.roadChev);
  const body = M.concrete(0x6e6d6a, 2.5), edge = M.coat(0x5a5b5c, 0.7);
  const NR = 32, rows = Array.from({ length: NR + 1 }, (_, i) => ctx.frameAt(pi, lerp(s0, s1, i / NR)));
  const G = (u: number, x: number, h = 0): V3 => {
    const f = Math.max(0, Math.min(1, u)) * NR, i = Math.min(NR - 1, Math.floor(f)), t = f - i, a = Ctx.pt(rows[i]!, d + x, h), b = Ctx.pt(rows[i + 1]!, d + x, h);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  };
  const x0 = -hw - br, x1 = hw + bl;
  const T = (u: number, x: number) => G(u, x, ctx.lift + 0.02 + rampHeight(r, u, x));
  const open = br > bl ? -1 : 1;
  const fwd = norm(sub(G(1, 0), G(0, 0))), left = norm(sub(G(0.5, 1), G(0.5, 0)));

  for (const fine of [true, false]) {
    const p = new Pen(fine ? o.near : o.far, LAND, 4, fine), n = fine ? 14 : 6, m = fine ? 20 : 10;
    p.use(hw, L);
    p.grid(m, n, (a, b) => T(b, lerp(x0, x1, a)), road, UP, (a, b) => [open * lerp(x0, x1, a), b * L]);
    p.use();
    p.rod(add(T(1, -hw), UP, -0.02), add(T(1, hw), UP, -0.02), 0.035, edge, 6);
    for (let k = 0; k < m; k++) {
      const a = lerp(x0, x1, k / m), b = lerp(x0, x1, (k + 1) / m);
      p.quad(G(1, a, -0.3), G(1, b, -0.3), T(1, b), T(1, a), fwd, body, [a, 0, b, 0, b, H, a, H], 0.6, 0.9);
    }
    for (const [sg, b] of [[1, bl], [-1, br]] as const) if (b <= 0) for (let i = 0; i < 6; i++) {
      const u0 = i / 6, u1 = (i + 1) / 6, X = sg * hw, h0 = rampProfile(H, u0), h1 = rampProfile(H, u1);
      p.quad(G(u0, X, -0.1), G(u1, X, -0.1), T(u1, X), T(u0, X), mul(left, sg), body, [u0 * L, 0, u1 * L, 0, u1 * L, h1, u0 * L, h0], 0.6, 0.95);
    }
  }
  const beyond = (x: number) => ctx.pt(pi, s1 + 1.5, d + x, ctx.lift);
  shadeStrip(o.shade, [G(1, x0, ctx.lift), G(1, x1, ctx.lift)], [beyond(x0), beyond(x1)], 1.1);
}
