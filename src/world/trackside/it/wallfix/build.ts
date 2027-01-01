// A wall ride built as site hoarding on a concrete foot, and the ramp that feeds it.
import { rampHeight, rampProfile } from '../../../../sim/track';
import type { Ramp, WallRide } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { E as EM, Frame, UP, add, cross, lerp, mat, mul, norm, shade, smooth, sub, type Mat, type V3 } from '../../geo';
import { LAND, M, Pen, shadeStrip } from '../stunts/kit';
import type { Out } from '../stunts/ramp';
import type { Fix } from './flag';
import { calmRamp, calmWall } from '../robinson-hoarding/build';
import { isCalm } from '../robinson-hoarding/flag';
import { W } from './shader';

const mk = (c: number, pat: number, rough: number, metal = 0, par = 0) => mat(c, { pat, rough, metal, glow: par, mode: EM.none });
const F = {
  hoard: (c: number, w = 1.2) => mk(c, W.hoard, 0.6, 0.1, w),
  clad: (c: number, p = 0.25) => mk(c, W.clad, 0.6, 0.15, p),
  cast: (c: number, w = 2.4) => mk(c, W.cast, 0.88, 0, w),
  deck: (c: number, steel: boolean) => mk(c, W.deck, 0.85, 0, steel ? 1 : 0),
  kerb: (c = 0xc8c6c0, p = 1.2) => mk(c, W.kerb, 0.75, 0, p),
};
const OCHRE = 0xb8902c;

export function fixWall(ctx: Ctx, pi: PathInfo, w: WallRide, s0: number, s1: number, v: Fix, o: Out, lamps: { p: V3; r: number; k: number }[]) {
  if (isCalm(v)) return calmWall(ctx, pi, w, s0, s1, o, lamps);
  const H = w.height, L = s1 - s0, side = w.side, precast = v === 'precast';
  const N = Math.ceil(L), fr = Array.from({ length: N + 1 }, (_, i) => ctx.frameAt(pi, s0 + (L * i) / N));
  /** Point `a` along the wall, `y` up and `e` behind the riding face. */
  const Q = (a: number, y: number, e = 0): V3 => {
    const f = (Math.max(0, Math.min(L, a)) / L) * N, i = Math.min(N - 1, Math.floor(f)), t = f - i;
    const A = fr[i]!, B = fr[i + 1]!, p = Ctx.pt(A, side * (Ctx.edge(A, side) + e), y), q = Ctx.pt(B, side * (Ctx.edge(B, side) + e), y);
    return [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
  };
  const fwdAt = (a: number) => norm(sub(Q(a + 0.5, 0), Q(a - 0.5, 0)));
  const outAt = (a: number) => norm(sub(Q(a, 0, 1), Q(a, 0, 0)));
  const facing = (a: number, y = 0, e = 0) => { const z = mul(outAt(a), -1); return new Frame(Q(a, y, e), cross(UP, z), UP, z); };
  let depth = 3;
  const site = ctx.opts.site;
  if (site?.inBuilding) for (let a = 2; a < L; a += 6) for (let e = 0.8; e < depth; e += 0.4) { const p = Q(a, 0, e); if (site.inBuilding(p[0], p[2], 0.2)) { depth = Math.max(1, e - 0.3); break; } }

  const bays = Math.max(2, Math.round(L / 2.4)), B = L / bays;
  const galv = M.steel(0x9a9ea2, 0.4, 0.5), trim = M.coat(0x8a8e92, 0.6), dark = M.coat(0x55595d, 0.6), recess = M.coat(0x34373b, 0.85);
  const conc = F.cast(0xa8a6a0, B), concPlain = M.concrete(0xa4a29c, B);
  const hoard = F.hoard(0xb4b6b6, B / 2), clad = F.clad(precast ? 0xa8acb0 : 0xbcc0c6, B / 5);
  // Heights: kerb, concrete foot, flat hoarding or cast wall, the open band above it, cladding.
  const yK = 0.2, yC = precast ? 1.2 : 0.6, yH = precast ? 3.6 : 2.4, gap = precast ? 0.14 : 1.1, yT = H - 0.15, back = 0.8, deep = precast ? 0.3 : 0.65, cove = precast ? 0.35 : 0.18;
  const E = (a: number, y: number) => { const t = Math.max(0, 1 - y / yC); return 0.02 - cove * t * t * smooth(0, 5, a) * smooth(L, L - 4, a); };

  for (const fine of [true, false]) {
    const p = new Pen(fine ? o.near : o.far, LAND, 3, fine);
    const run = (a: number, b: number, prof: [number, number][], m: Mat, ao?: number[], caps = true) => {
      const n = Math.max(1, Math.ceil((b - a) / 3)), as = Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
      p.sweep(as.map((x) => Q(x, 0)), prof, m, { side: (i) => outAt(as[i]!), ao, caps, v0: a });
    };
    const sheet = (a: number, b: number, ya: number, yb: number, e: number, m: Mat, v0 = ya, ao0 = 0.85, ao1 = 1) => {
      const n = Math.max(1, Math.ceil((b - a) / 4.8));
      p.grid(n, fine ? 3 : 1, (u, t) => Q(lerp(a, b, u), lerp(ya, yb, t), e), m, mul(outAt((a + b) / 2), -1), (u, t) => [lerp(a, b, u), v0 + t * (yb - ya)], (_u, t) => lerp(ao0, ao1, t));
    };
    run(0, L, [[deep, -0.5], [deep, yT], [back, yT], [back, -0.5]], recess, undefined, false);

    // Concrete foot with a shallow cove and a painted kerb line.
    const ys = fine ? [0, yK, lerp(yK, yC, 0.35), lerp(yK, yC, 0.7), yC] : [0, yK, yC];
    const band = (list: number[], m: Mat, ao: number) => {
      const Y = (t: number) => { const f = t * (list.length - 1), i = Math.min(list.length - 2, Math.floor(f)); return lerp(list[i]!, list[i + 1]!, f - i); };
      for (let i = 0; i < bays; i++) {
        const A = (u: number) => (i + u) * B;
        p.grid(fine ? 2 : 1, list.length - 1, (u, t) => Q(A(u), Y(t) + 0.02, E(A(u), Y(t))), m, mul(outAt(A(0.5)), -1), (u, t) => [A(u), Y(t)], (_u, t) => lerp(ao, 1, t));
      }
    };
    band(ys.slice(0, 2), F.kerb(0xc8c6c0, B / 2), 0.9);
    band(ys.slice(1), conc, 0.85);
    run(0, L, [[-0.04, yC], [-0.04, yC + 0.08], [0.1, yC + 0.12]], precast ? concPlain : trim, [0.8, 1, 1]);

    // Riding face.
    if (precast) sheet(0, L, yC + 0.1, yH, 0.04, F.cast(0xb0aea8, B), 1.2, 0.85, 1);
    else sheet(0, L, yC + 0.1, yH, 0.04, hoard, 0, 0.85, 1);
    run(0, L, [[0.06, yH - 0.04], [0.0, yH], [0.0, yH + 0.08], [deep, yH + 0.1]], trim, [0.6, 1, 1, 0.7]);
    if (!precast) {
      // The open band between hoarding and cladding on the real frontage, with its columns and props.
      run(0, L, [[deep, yH + gap - 0.12], [0.0, yH + gap - 0.12], [0.0, yH + gap], [0.08, yH + gap + 0.02]], trim, [0.5, 1, 1, 1]);
      for (let i = 0; i <= bays; i++) {
        const a = Math.min(L - 0.25, Math.max(0.25, i * B));
        if (i % 2 === 0) p.bar(Q(a, yH, 0.3), Q(a, yH + gap, 0.3), 0.45, 0.45, concPlain, fwdAt(a));
        else if (fine) p.bar(Q(a - 0.3, yH, 0.4), Q(a + 0.3, yH + gap, 0.4), 0.08, 0.08, galv, fwdAt(a));
      }
    }
    if (!precast) p.use(B * 2, 1.2);
    sheet(0, L, yH + gap, yT, 0.08, clad, 0, 0.9, 1);
    p.use();
    run(0, L, [[0.08, yT - 0.05], [-0.02, yT], [-0.02, H + 0.06], [back + 0.1, H + 0.06], [back + 0.1, yT - 0.05]], trim, [0.6, 1, 1, 1, 0.7]);

    // Slim posts every second bay.
    for (let i = 0; i <= bays; i += 2) {
      const a = Math.min(L - 0.1, Math.max(0.1, i * B));
      if (precast) p.bar(Q(a, yC + 0.1, 0.0), Q(a, yT, 0.0), 0.14, 0.14, concPlain, fwdAt(a));
      else if (fine) p.bar(Q(a, yC + 0.1, 0.03), Q(a, yH, 0.03), 0.06, 0.05, trim, fwdAt(a));
      if (fine && depth > 1.6) {
        p.bar(Q(a, H * 0.75, back + 0.1), Q(a, 0.3, depth - 0.3), 0.12, 0.12, galv, fwdAt(a));
        p.bar(Q(a, 0.3, back + 0.1), Q(a, 0.3, depth - 0.2), 0.12, 0.12, galv, fwdAt(a));
        p.box(facing(a, 0, depth - 0.3), 0, 0.15, 0, 0.8, 0.6, 0.8, concPlain, 0.04);
      }
    }

    // Small painted chevrons on the riding line. The hoarding build paints its own in the cladding.
    const cy = (yC + yH) / 2 + 0.05, paint = M.mark(0xd8d8d2, 0.06), ch = 0.45;
    if (precast) for (let i = 0; i < bays; i += 2) {
      const m = (i + 1) * B, n = mul(outAt(m), -1), e = 0.025;
      for (const k of [1, -1]) p.quad(Q(m - 0.75, cy + k * ch, e), Q(m - 0.35, cy + k * ch, e), Q(m + 0.75, cy, e), Q(m + 0.35, cy, e), n, paint);
    }

    // A few plain flood heads under the coping.
    for (let i = 2; i < bays; i += 4) {
      const a = i * B, f = facing(a, yT - 0.45, 0.08);
      p.box(f, 0, 0, 0.15, 0.08, 0.08, 0.3, dark, 0, true);
      p.box(f, 0, 0, 0.35, 0.6, 0.14, 0.22, dark, 0, true);
      p.box(f, 0, -0.08, 0.35, 0.5, 0.03, 0.16, M.lamp(0xfff0dc, 1.6), 0, true);
      if (fine) lamps.push({ p: Q(a, H - 3, -3.5), r: 14, k: 1.3 });
    }

    // Returns at both ends, closed back to the building line.
    for (const [a, sg] of [[0, -1], [L, 1]] as const) {
      const n = mul(fwdAt(a), sg), D = Math.max(1.2, Math.min(depth, 2.6));
      const f = new Frame(add(Q(a, 0, D / 2), n, 0.02), cross(UP, n), UP, n);
      const face = (ya: number, yb: number, m: Mat, v0: number, z = 0) => p.quad(f.p(-D / 2, ya, z), f.p(D / 2, ya, z), f.p(D / 2, yb, z), f.p(-D / 2, yb, z), n, m, [0, v0, D, v0, D, v0 + yb - ya, 0, v0 + yb - ya], 0.8, 1);
      face(-0.4, yK, F.kerb(0xc4c2bc, 0.6), 0);
      face(yK, yC, conc, yK);
      face(yC, yH, precast ? F.cast(0xb0aea8, 1.2) : hoard, precast ? 1.2 : 0);
      if (!precast) face(yH, yH + gap, recess, 0);
      face(yH + (precast ? 0 : gap), H, clad, 0);
      p.box(f, 0, yH + 0.06, 0.03, D, 0.14, 0.1, trim, 0, true);
      p.box(f, 0, H - 0.04, 0.03, D, 0.2, 0.1, trim, 0, true);
      const c = facing(a, 0, 0.1);
      p.box(c, 0, H / 2 - 0.2, 0, 0.24, H + 0.5, 0.3, precast ? dark : trim);
      if (sg < 0) {
        p.box(f, 0, 1.5, 0.03, 0.5, 1.3, 0.05, dark);
        p.panel(f, 0, 1.5, 0.06, 0.42, 1.22, M.hazard(OCHRE, 0.4));
      }
    }
  }
  const A: V3[] = [], C: V3[] = [];
  for (let a = 0; a <= L + 0.01; a += L / 16) { A.push(Q(a, ctx.lift, E(a, 0))); C.push(Q(a, ctx.lift, E(a, 0) - 1.6)); }
  shadeStrip(o.shade, A, C, 1.1);
}

export function fixRamp(ctx: Ctx, pi: PathInfo, r: Ramp, v: Fix, o: Out) {
  if (isCalm(v)) return calmRamp(ctx, pi, r, v, o);
  const steel = v === 'precast';
  const hw = r.width / 2, d = r.offset, bl = r.bevelL ?? 0, br = r.bevelR ?? 0;
  const L = r.length, H = r.height, s0 = r.s - L, s1 = r.s - 0.02;
  const deck = steel ? F.deck(0x5e6266, true) : F.deck(0x5a5a5a, false);
  const flank = steel ? M.tread(0x666a6e) : deck;
  const edge = steel ? M.steel(0x8a8e92, 0.4, 0.5) : M.coat(0x6a6c6e, 0.6);
  const body = steel ? F.hoard(0x8a8e92, 1.25) : M.concrete(0x8a8884, 2.5);
  const lift = ctx.lift + (steel ? 0.03 : 0.02);
  const NR = 32, rows = Array.from({ length: NR + 1 }, (_, i) => ctx.frameAt(pi, lerp(s0, s1, i / NR)));
  const G = (u: number, x: number, h = 0): V3 => {
    if (u < 0 || u > 1) return ctx.pt(pi, lerp(s0, s1, u), d + x, h);
    const f = u * NR, i = Math.min(NR - 1, Math.floor(f)), t = f - i, a = Ctx.pt(rows[i]!, d + x, h), b = Ctx.pt(rows[i + 1]!, d + x, h);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  };
  const hgt = (u: number, x: number) => rampHeight(r, Math.max(0, Math.min(1, u)), x);
  const T = (u: number, x: number, h = 0) => G(u, x, lift + hgt(u, x) + h);
  const fwd = norm(sub(G(1, 0), G(0, 0))), left = norm(sub(G(0.5, 1), G(0.5, 0)));

  for (const fine of [true, false]) {
    const p = new Pen(fine ? o.near : o.far, LAND, 4, fine), n = fine ? 10 : 5;
    p.use(hw, L);
    p.grid(fine ? 4 : 1, n, (a, b) => T(b, lerp(-hw, hw, a)), deck, UP, (a, b) => [lerp(-hw, hw, a), b * L]);
    p.use();
    // Steel nosing along the lip, and along both edges of the steel deck.
    if (steel) for (const sg of [-1, 1]) for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, x0 = sg * (hw - 0.12), x1 = sg * hw;
      p.quad(T(a, x0, 0.015), T(a, x1, 0.015), T(b, x1, 0.015), T(b, x0, 0.015), UP, edge, [a * L, 0, a * L, 0.12, b * L, 0.12, b * L, 0]);
    }
    if (steel) p.quad(G(-0.5 / L, -hw, ctx.lift + 0.005), G(-0.5 / L, hw, ctx.lift + 0.005), T(0.3 / L, hw, 0.012), T(0.3 / L, -hw, 0.012), UP, M.tread(0x5e6062), [0, 0, hw * 2, 0, hw * 2, 0.8, 0, 0.8]);
    if (fine && steel) for (let x = -hw + 0.4; x < hw; x += 1) p.bolt(T(0.15 / L, x, 0.015), UP, 0.025);
    p.rod(T(1, -hw, -0.02), T(1, hw, -0.02), 0.06, edge, 8);

    for (const sg of [-1, 1]) {
      const b = sg > 0 ? bl : br, out = mul(left, sg);
      if (b > 0) {
        const X = (f: number) => sg * (hw + b * f);
        const K = (u: number, f: number, h = 0) => G(u, X(f), lift * (1 - f) + hgt(u, X(f)) + h);
        if (steel) p.grid(5, n, (a, c) => K(c, a, 0.005), flank, UP, (a, c) => [c * L, 1 + a * b], (a) => 1 - 0.15 * a);
        else { p.use(hw, L); p.grid(5, n, (a, c) => K(c, a, 0.005), flank, UP, (a, c) => [X(a), c * L], (a) => 1 - 0.3 * a); p.use(); }
        if (fine && steel) for (let i = 1; i < 3; i++) for (let k = 0; k < 5; k++) {
          const u = i / 3, e = 0.05 / L, f0 = k / 5, f1 = (k + 1) / 5;
          p.quad(K(u - e, f0, 0.015), K(u - e, f1, 0.015), K(u + e, f1, 0.015), K(u + e, f0, 0.015), UP, edge);
        }
        for (let k = 0; k < 5; k++) p.quad(G(1, X(k / 5), -0.3), G(1, X((k + 1) / 5), -0.3), K(1, (k + 1) / 5), K(1, k / 5), fwd, body, [k * 0.4, 0, k * 0.4 + 0.4, 0, k * 0.4 + 0.4, H, k * 0.4, H], 0.6, 0.9);
        if (fine) shadeStrip(o.shade, [G(0.2, X(0.98), ctx.lift), G(1, X(0.98), ctx.lift)], [G(0.2, X(1) + sg * 0.4, ctx.lift), G(1, X(1) + sg * 1.2, ctx.lift)], 1.1);
      } else {
        const X = sg * hw;
        for (let i = 0; i < 6; i++) {
          const u0 = i / 6, u1 = (i + 1) / 6, h0 = lift + rampProfile(H, u0), h1 = lift + rampProfile(H, u1);
          p.quad(G(u0, X, -0.1), G(u1, X, -0.1), G(u1, X, h1), G(u0, X, h0), out, body, [u0 * L, 0, u1 * L, 0, u1 * L, h1, u0 * L, h0], 0.6, 0.95);
        }
        if (fine) shadeStrip(o.shade, [G(0, X, ctx.lift), G(1, X, ctx.lift)], [G(0, X + sg * 0.6, ctx.lift), G(1, X + sg * 1.4, ctx.lift)], 1.2);
      }
    }
    const top = lift + H;
    p.quad(G(1, -hw, -0.3), G(1, hw, -0.3), G(1, hw, top), G(1, -hw, top), fwd, shade(body, 0.95), [0, -0.3, hw * 2, -0.3, hw * 2, top, 0, top], 0.6, 0.95);
    if (fine) shadeStrip(o.shade, [G(1, -hw - br, ctx.lift), G(1, hw + bl, ctx.lift)], [G(1 + 1.8 / L, -hw - br, ctx.lift), G(1 + 1.8 / L, hw + bl, ctx.lift)], 1.3);
  }
}
