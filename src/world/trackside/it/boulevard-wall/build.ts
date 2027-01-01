// The wall ride as street architecture: a granite foot, clear glazing in a slim pale steel grid like the
// pavilion on this corner, and a plain paved starter ramp.
import { rampHeight } from '../../../../sim/track';
import type { Ramp, WallRide } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Geo, UP, add, clamp, cross, dot, lerp, lin, mul, norm, rng, shade, smooth, sub, type Mat, type V3 } from '../../geo';
import { shadeStrip } from '../stunts/kit';
import { Build, cuts, type At } from '../stunts2/kit';
import type { Out } from '../stunts2/ramp';
import { BANK, CONCRETE, bankAt, cueFrame, cuePanes, reachAt } from './cues';
import { FOOT, HEDGE, type Look } from './flag';

export type Built = Out & { glass?: Geo };

const Z = [0, 0, 0, 0];
const CUE = 0xb4acc8, MID = 3.9;

/** One pane facing `n`. Kind 1 is clear glass; kind 2 with `uv` held between its bars is an even veil of opacity `a`. */
function pane(g: Geo, P: V3[], n: V3, col: V3, kind: number, a = 0, uv: number[] = [0, 0, 0, 0, 0, 0, 0, 0]) {
  const m = [kind, a, 0, 0], i = g.count;
  P.forEach((p, k) => g.raw(p, n, uv[k * 2]!, uv[k * 2 + 1]!, col, m, Z));
  if (dot(cross(sub(P[1]!, P[0]!), sub(P[3]!, P[0]!)), n) >= 0) g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  else g.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
}
const veil = (g: Geo, P: V3[], n: V3, col: V3, a: number) => pane(g, P, n, col, 2, a);

export function streetWall(ctx: Ctx, pi: PathInfo, w: WallRide, s0: number, s1: number, look: Look, o: Built) {
  const H = w.height, L = s1 - s0, side = w.side, foot = FOOT;
  const N = Math.ceil(L), fr = Array.from({ length: N + 1 }, (_, i) => ctx.frameAt(pi, s0 + (L * i) / N));
  /** Point `a` along the wall, `y` up and `e` behind the riding face. */
  const Q = (a: number, y: number, e = 0): V3 => {
    const f = (clamp(a, 0, L) / L) * N, i = Math.min(N - 1, Math.floor(f)), t = f - i;
    const A = fr[i]!, B = fr[i + 1]!, p = Ctx.pt(A, side * (Ctx.edge(A, side) + e), y), q = Ctx.pt(B, side * (Ctx.edge(B, side) + e), y);
    return [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
  };
  const fwdAt = (a: number) => norm(sub(Q(a + 0.5, 0), Q(a - 0.5, 0)));
  const outAt = (a: number) => norm(sub(Q(a, 0, 1), Q(a, 0, 0)));
  const inAt = (a: number) => mul(outAt(a), -1);
  const bays = Math.max(4, Math.round(L / 3)), B = L / bays;
  const bare = look === 'clear', cued = look === 'low', bed = HEDGE, back = bed.e1 + 0.25;

  // A shallow cove leads onto the face.
  const ch = foot - 0.08, cove = 0.25;
  const E = (a: number, y: number) => { if (cued) return bankAt(L, a, y); const t = Math.max(0, 1 - y / ch); return -cove * t * t * smooth(0, 5, a) * smooth(L, L - 4, a); };
  const F: At = (a, y, h) => Q(a, y + 0.02, E(a, y) - h);
  const glass = (o.glass = new Geo());

  for (const fine of [true, false]) {
    const b = new Build(fine ? o.near : o.far, false, fine), R = rng(3910);
    const stone = b.m({ k: 'stone', c: 0xa3a098 }), dark = b.m({ k: 'stone', c: 0x4c4e52 }), conc = b.m({ k: 'concrete', c: 0x9c9a94 });
    const steel = b.m({ k: 'metal', c: 0xb4b8bb, m: 0.2, r: 0.45 }), trim = b.m({ k: 'metal', c: 0x8e9296, m: 0.4, r: 0.5 });
    const white = b.m({ k: 'hdpe', c: 0xc4c2bc, r: 0.7 }), black = b.m({ k: 'hdpe', c: 0x2c2d30, r: 0.7 });
    const cue = b.m({ k: 'hdpe', c: CUE, r: 0.6 }), soil = b.m({ k: 'turf', c: 0x4a5a34 });
    const run = (a: number, c: number, prof: [number, number][], m: Mat, ao?: number[], caps = true) => {
      const n = Math.max(1, Math.ceil((c - a) / 3)), as = Array.from({ length: n + 1 }, (_, i) => lerp(a, c, i / n));
      b.sweep(as.map((x) => Q(x, 0)), prof, m, { side: (i) => outAt(as[i]!), ao, caps, v0: a });
    };
    const block = (a: number, c: number, ya: number, yb: number, e0: number, e1: number, m: Mat, rear = true) => {
      const f = fwdAt(a);
      b.quad(Q(a, ya, e0), Q(c, ya, e0), Q(c, yb, e0), Q(a, yb, e0), inAt(a), m, [a, ya, c, ya, c, yb, a, yb], 0.9, 1);
      b.quad(Q(a, ya, e0), Q(a, ya, e1), Q(a, yb, e1), Q(a, yb, e0), mul(f, -1), m, undefined, 0.8, 0.95);
      b.quad(Q(c, ya, e0), Q(c, ya, e1), Q(c, yb, e1), Q(c, yb, e0), f, m, undefined, 0.8, 0.95);
      b.quad(Q(a, yb, e0), Q(c, yb, e0), Q(c, yb, e1), Q(a, yb, e1), UP, m);
      b.quad(Q(a, ya, e0), Q(c, ya, e0), Q(c, ya, e1), Q(a, ya, e1), mul(UP, -1), m, undefined, 0.6);
      if (rear) b.quad(Q(a, ya, e1), Q(c, ya, e1), Q(c, yb, e1), Q(a, yb, e1), outAt(a), m, undefined, 0.8, 0.9);
    };

    if (!cued) {
      // Foot: a painted kerb line under dressed granite.
      const kerb = 0.2;
      for (const [i, [a0, a1]] of cuts(0, L, fine ? 1 : 3).entries()) b.patch(F, a0, a1, -0.1, kerb, 0, fine ? (i % 2 ? white : black) : conc, add(inAt(a0), UP, 0.4), 1, 1);
      for (const [a0, a1] of cuts(0, L, fine ? 1.5 : 3)) {
        const n = add(inAt(a0), UP, 0.4);
        b.slab(F, a0, a1, kerb, ch, shade(bare ? dark : stone, 0.95 + R() * 0.1), n, { gap: 0.02, ch: 0.015, depth: 0.04, ny: 4 });
      }
    }
    // Coping, bed and rear wall.
    const top = foot, lip = 0.08;
    run(0, L, [[0.05, top - lip], [-0.03, top - lip], [-0.03, top - 0.03], [0, top], [bed.e0, top], [bed.e0, bed.y - 0.05]], bare ? dark : stone, [0.6, 0.8, 1, 1, 1, 0.6]);
    run(0, L, [[bed.e0, bed.y], [bed.e1, bed.y]], soil, undefined, false);
    run(0, L, [[bed.e1, bed.y - 0.05], [bed.e1, bed.y + 0.12], [back, bed.y + 0.12], [back, -0.4]], stone, [0.6, 1, 1, 0.6]);
    for (const [a, sg] of [[0, -1], [L, 1]] as const) {
      const n = mul(fwdAt(a), sg);
      b.quad(Q(a, -0.4, 0), Q(a, -0.4, back), Q(a, top, back), Q(a, top, 0), n, stone, undefined, 0.7, 1);
    }
    // Hazard marker on the entry end.
    const en = mul(fwdAt(0), -1), E0 = (y: number, e: number) => add(Q(0, y, e), en, 0.015), hy = top - 0.12;
    b.quad(E0(0.25, 0.05), E0(0.25, 0.6), E0(hy, 0.6), E0(hy, 0.05), en, b.m({ k: 'hazard', c: 0xb89a40, p: 0.5 }));

    if (cued) { cueFrame({ b, L, H, B, bays, Q, fwdAt, inAt, run, block }); continue; }
    const g0 = 0.02, g1 = 0.16;
    run(0, L, [[g1, foot], [g0, foot], [g0, foot + 0.12], [g1, foot + 0.12]], trim);
    if (bare) {
      // Frameless glazing: glass fins behind the joints and steel clamps, with one slim rail at the head.
      for (let i = 0; i <= bays; i++) {
        const a = clamp(i * B, 0.06, L - 0.06);
        if (fine) for (const y of [foot + 0.5, 3.8, H - 0.4]) block(a - 0.09, a + 0.09, y - 0.07, y + 0.07, 0.03, 0.16, trim);
        if (i % 4 === 0 || i === bays) block(a - 0.05, a + 0.05, foot, H, g0, 0.3, trim);
      }
      run(0, L, [[g1, H - 0.1], [g0, H - 0.1], [g0, H], [g1, H], [g1, H - 0.1]], trim);
      continue;
    }
    // Glazing grid like the pavilion's.
    for (let i = 0; i <= bays; i++) {
      const a = clamp(i * B, 0.07, L - 0.07), major = i % 3 === 0 || i === bays, hw = major ? 0.075 : 0.04;
      block(a - hw, a + hw, foot, H, g0, major ? 0.32 : g1, steel);
    }
    run(0, L, [[g1, MID - 0.05], [g0, MID - 0.05], [g0, MID + 0.05], [g1, MID + 0.05], [g1, MID - 0.05]], steel);
    run(0, L, [[0.32, H - 0.18], [g0, H - 0.18], [g0, H], [0.32, H], [0.32, H - 0.18]], steel);
    // A thin cue line under the head rail.
    run(0, L, [[g0 - 0.01, H - 0.13], [g0 - 0.01, H - 0.06]], cue, undefined, false);
  }

  if (cued) cuePanes(glass, pane, { L, H, B, bays, Q, inAt });
  else {
    const tint = lin(0x7d949c), frost = lin(0xe4e8ea), mark = lin(0xd8d2f0);
    const rows = bare ? [foot, H] : [foot, MID, H];
    const quad = (a0: number, a1: number, y0: number, y1: number, e: number) => [Q(a0, y0, e), Q(a1, y0, e), Q(a1, y1, e), Q(a0, y1, e)];
    for (let i = 0; i < bays; i++) {
      const a0 = i * B, a1 = a0 + B, n = inAt(a0 + B / 2), e = 0.1, v = e - 0.02;
      for (let j = 0; j + 1 < rows.length; j++) {
        const y0 = rows[j]!, y1 = rows[j + 1]!;
        pane(glass, quad(a0, a1, y0, y1, e), n, tint, 1, 0, [0.05, 2, 1.95, 2, 1.95, 5, 0.05, 5]);
      }
      if (bare) {
        // Glass fin and the green edge of each pane.
        veil(glass, [Q(a0, foot, e), Q(a0, foot, e + 0.4), Q(a0, H, e + 0.4), Q(a0, H, e)], fwdAt(a0), lin(0x8fb0a8), 0.3);
        veil(glass, quad(a0 - 0.015, a0 + 0.015, foot, H, v), n, lin(0x6f948a), 0.6);
      }
      // Frosted band at riding height, with chevrons in every fourth bay.
      const y = 2.4;
      if (i % 4 === 0) for (let k = 0; k < 3; k++) {
        const a = a0 + 0.4 + k * 0.72, h = 0.42, d = 0.42, t = 0.22;
        veil(glass, [Q(a, y + h, v), Q(a + t, y + h, v), Q(a + t + d, y, v), Q(a + d, y, v)], n, mark, 0.75);
        veil(glass, [Q(a + d, y, v), Q(a + t + d, y, v), Q(a + t, y - h, v), Q(a, y - h, v)], n, mark, 0.75);
      } else veil(glass, quad(a0, a1, y - 0.06, y + 0.06, v), n, frost, 0.5);
    }
  }

  const A: V3[] = [], C: V3[] = [];
  for (let a = 0; a <= L + 0.01; a += L / 16) { A.push(Q(a, ctx.lift + 0.03, E(a, 0))); C.push(Q(a, ctx.lift + 0.03, E(a, 0) - 1.2)); }
  shadeStrip(o.shade, A, C, 1.0);
}

/** The concrete bank rising beside the ramp to meet the wall's own at the lip. */
function leadIn(b: Build, G: (y: number, x: number, h?: number) => V3, wall: number, edge: number, L: number, inward: V3, outward: V3, n: number) {
  const conc = b.m({ k: 'concrete', c: CONCRETE }), end = L + 0.04, k = n > 6 ? 8 : 4;
  const top = (y: number) => lerp(0.15, BANK + 0.02, smooth(0, L, y));
  const at = (y: number, v: number) => { const h = v * top(y); return G(y, wall * (edge - reachAt(h) * smooth(0, L * 0.6, y)), h); };
  for (const [y0, y1] of cuts(0, end, 2.4)) {
    b.mod(y0, 0, y1 - y0, BANK);
    b.grid(3, k, (u, v) => at(lerp(y0, y1, u), v), conc, add(inward, UP, 0.5), (u, v) => [lerp(y0, y1, u), v * top(lerp(y0, y1, u))]);
    b.mod();
  }
  b.grid(n, 1, (u, v) => { const y = u * end; return G(y, wall * (edge + 0.24 * v), top(y)); }, conc, UP, (u, v) => [u * end, v * 0.24]);
  b.grid(n, 1, (u, v) => { const y = u * end; return G(y, wall * (edge + 0.24), lerp(-0.1, top(y), v)); }, conc, outward, (u, v) => [u * end, v * BANK]);
  b.quad(G(0, wall * edge, -0.1), G(0, wall * (edge + 0.24), -0.1), G(0, wall * (edge + 0.24), top(0)), G(0, wall * edge, top(0)), norm(sub(G(0, 0), G(1, 0))), conc);
}

/** The starter ramp as a plain paved rise with painted chevrons. */
export function streetRamp(ctx: Ctx, pi: PathInfo, r: Ramp, o: Built, look: Look = 'glass') {
  const cued = look === 'low', wall = r.offset < 0 ? -1 : 1;
  const q = ctx.frameAt(pi, r.s - 0.5), hw = r.width / 2, d = r.offset;
  const room = (b: number, sg: number) => { const w = Math.min(b, Math.max(0, Ctx.edge(q, sg) - (sg * d + hw) - 0.1)); return w < 0.4 ? 0 : w; };
  const bl = room(r.bevelL ?? 0, 1), br = room(r.bevelR ?? 0, -1), L = r.length, s0 = r.s - L, s1 = r.s - 0.02, lift = Math.max(ctx.lift, 0.05) + 0.03;
  const G = (y: number, x: number, h = 0): V3 => ctx.pt(pi, lerp(s0, s1, y / L), d + x, h);
  const shape = { ...r, width: hw * 2, bevelL: bl, bevelR: br };
  const hgt = (x: number, y: number) => rampHeight(shape, clamp(y / L, 0, 1), x);
  // The edges sink to the road so the rise has no step.
  const T: At = (x, y, h) => G(y, x, lift * (0.4 + 0.6 * smooth(0, 0.25, hgt(x, y))) + hgt(x, y) + h);
  const fwd = norm(sub(G(L, 0), G(0, 0))), left = norm(sub(G(L / 2, 1), G(L / 2, 0)));
  for (const fine of [true, false]) {
    const b = new Build(fine ? o.near : o.far, false, fine), n = fine ? 10 : 4;
    const deck = b.m({ k: 'rubber', c: 0x38393b }), side = b.m({ k: 'concrete', c: 0x4a4b4e }), paint = b.m({ k: 'rubber', c: cued ? 0xa8a6a0 : 0x8a8884 }), cue = b.m({ k: 'rubber', c: cued ? 0xc4c2bc : 0x8c86a0 });
    const xs = [-hw - br, -hw - br / 2, -hw, hw, hw + bl / 2, hw + bl];
    for (let j = 0; j + 1 < xs.length; j++) {
      const x0 = xs[j]!, x1 = xs[j + 1]!;
      if (x1 - x0 < 0.01) continue;
      b.patch(T, x0, x1, 0, L, 0, deck, UP, j === 2 ? 1 : 3, n);
      b.quad(G(L, x0, -0.05), G(L, x1, -0.05), T(x1, L, 0), T(x0, L, 0), fwd, side, undefined, 0.6, 0.9);
    }
    for (const [sg, bev] of [[1, bl], [-1, br]] as const) if (!bev) {
      const x = sg * hw;
      for (let i = 0; i < n; i++) { const y0 = (L * i) / n, y1 = (L * (i + 1)) / n; b.quad(G(y0, x, -0.05), G(y1, x, -0.05), T(x, y1, 0), T(x, y0, 0), mul(left, sg), side, undefined, 0.6, 0.9); }
    }
    if (cued) leadIn(b, G, wall, Ctx.edge(q, wall) - wall * d, L, mul(left, -wall), mul(left, wall), fine ? 10 : 5);
    for (const sg of [-1, 1]) if (!cued || sg !== wall) b.patch(T, sg * (hw - 0.3) - 0.07, sg * (hw - 0.3) + 0.07, 0.3, L - 0.2, 0.012, paint, UP, 1, n);
    for (const y of [1.2, 3.0, 4.8]) for (const sg of [-1, 1]) {
      const w = cued ? 1.4 : 1.6, rise = 1.0, th = 0.55, k = fine ? 4 : 2, cx = cued ? -wall * 0.35 : 0;
      b.grid(k, 1, (u, v) => T(cx + sg * w * (1 - u), y + rise * u + th * v, 0.012), cue, UP, (u, v) => [u * w, v * th]);
    }
  }
  shadeStrip(o.shade, [G(L, -hw - br, lift - 0.05), G(L, hw + bl, lift - 0.05)], [G(L + 1.4, -hw - br, lift - 0.05), G(L + 1.4, hw + bl, lift - 0.05)], 1.2);
}
