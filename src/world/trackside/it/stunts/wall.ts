// Wall rides as built structures: a curved transition, a riding face between ribs, a coping and a framed superstructure.
import type { WallRide } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, UP, add, cross, lerp, mul, norm, shade, smooth, sub, type Mat, type V3 } from '../../geo';
import type { Variant } from './flag';
import { LAND, M, Pen, shadeStrip } from './kit';
import { PAL } from './props';
import type { Out } from './ramp';

export function buildWall(ctx: Ctx, pi: PathInfo, w: WallRide, s0: number, s1: number, v: Variant, o: Out, lamps: { p: V3; r: number; k: number }[]) {
  const H = w.height, L = s1 - s0, side = w.side, timber = v === 'timber';
  const N = Math.ceil(L), fr = Array.from({ length: N + 1 }, (_, i) => ctx.frameAt(pi, s0 + (L * i) / N));
  /** Point `a` along the wall, `y` up and `e` behind the riding face. */
  const Q = (a: number, y: number, e = 0): V3 => {
    const f = (Math.max(0, Math.min(L, a)) / L) * N, i = Math.min(N - 1, Math.floor(f)), t = f - i;
    const A = fr[i]!, B = fr[i + 1]!, p = Ctx.pt(A, side * (Ctx.edge(A, side) + e), y), q = Ctx.pt(B, side * (Ctx.edge(B, side) + e), y);
    return [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
  };
  const fwdAt = (a: number) => norm(sub(Q(a + 0.5, 0), Q(a - 0.5, 0)));
  const outAt = (a: number) => norm(sub(Q(a, 0, 1), Q(a, 0, 0)));
  /** Frame on the face with +z toward the road and +x along the viewer's right. */
  const facing = (a: number, y = 0, e = 0) => { const z = mul(outAt(a), -1); return new Frame(Q(a, y, e), cross(UP, z), UP, z); };
  const flip = side < 0;
  let depth = 3;
  const site = ctx.opts.site;
  if (site?.inBuilding) for (let a = 2; a < L; a += 6) for (let e = 0.8; e < depth; e += 0.4) { const p = Q(a, 0, e); if (site.inBuilding(p[0], p[2], 0.2)) { depth = Math.max(1, e - 0.3); break; } }

  const bays = Math.max(2, Math.round(L / 4.8)), B = L / bays;
  // The shader spaces chevrons 4.8 m apart; stretch uv so one sits in each bay.
  const k = 4.8 / B, LU = L * k;
  const conc = M.concrete(0xa29e96, 2.4), galv = M.steel(0xa4a8ac, 0.5, 0.45), iron = M.coat(0x33363b);
  const frame = timber ? M.beam(PAL.timber.dark) : M.coat(0x3c4046);
  const face: Mat = M.wall(timber, timber ? 0xb0906c : 0x3a4250);
  const lamp = M.lamp(0xa890e8, 0.9), accent = timber ? PAL.timber.accent : PAL.marine.red;
  const top = H - 0.4, back = 0.6, cove = 0.7, ch = 1.3;
  /** Depth of the riding face: a cove at the foot that grows in after the entry. */
  const E = (a: number, y: number) => { const t = Math.max(0, 1 - y / ch); return 0.05 - cove * t * t * smooth(0, 5, a) * smooth(L, L - 4, a); };

  for (const fine of [true, false]) {
    const p = new Pen(fine ? o.near : o.far, LAND, 2, fine);
    const run = (a: number, b: number, prof: [number, number][], m: Mat, ao?: number[], caps = true) => {
      const n = Math.max(1, Math.ceil((b - a) / 3)), as = Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
      p.sweep(as.map((x) => Q(x, 0)), prof, m, { side: (i) => outAt(as[i]!), ao, caps, v0: a });
    };
    const block = (a: number, b: number, ya: number, yb: number, e0: number, e1: number, m: Mat) => {
      const f = fwdAt(a), n = mul(outAt(a), -1);
      p.quad(Q(a, ya, e0), Q(b, ya, e0), Q(b, yb, e0), Q(a, yb, e0), n, m, [ya, 0, ya, b - a, yb, b - a, yb, 0], 0.9, 1);
      p.quad(Q(a, ya, e0), Q(a, ya, e1), Q(a, yb, e1), Q(a, yb, e0), mul(f, -1), m, undefined, 0.7, 0.9);
      p.quad(Q(b, ya, e0), Q(b, ya, e1), Q(b, yb, e1), Q(b, yb, e0), f, m, undefined, 0.7, 0.9);
      p.quad(Q(a, yb, e0), Q(b, yb, e0), Q(b, yb, e1), Q(a, yb, e1), UP, m);
      p.quad(Q(a, ya, e0), Q(b, ya, e0), Q(b, ya, e1), Q(a, ya, e1), mul(UP, -1), m, undefined, 0.5);
    };

    run(0, L, [[0.15, -0.5], [0.15, top], [back, top], [back, -0.5]], M.hole, undefined, false);
    // Riding face.
    const ys = fine ? [0, 0.2, 0.45, 0.7, 1.0, ch, 2.6, 4, 5.3, top] : [0, 0.6, ch, top];
    const yAt = (t: number) => { const f = t * (ys.length - 1), i = Math.min(ys.length - 2, Math.floor(f)); return lerp(ys[i]!, ys[i + 1]!, f - i); };
    p.use(LU, H);
    for (let i = 0; i < bays; i++) {
      const a0 = i * B, A = (u: number) => a0 + u * B;
      p.grid(fine ? 4 : 2, ys.length - 1, (u, t) => Q(A(u), yAt(t) + 0.02, E(A(u), yAt(t))), face, mul(outAt(a0), -1), (u, t) => [A(u) * k, yAt(t)], (_u, t) => 0.8 + 0.2 * smooth(0, 1.2, yAt(t)));
    }
    p.use();
    // Ribs between bays.
    for (let i = 0; i <= bays; i++) {
      const a = Math.min(L - 0.15, Math.max(0.15, i * B));
      block(a - 0.12, a + 0.12, ch, top, -0.1, 0.15, frame);
      if (fine) for (const y of [ch, top - 0.2]) block(a - 0.2, a + 0.2, y, y + 0.2, -0.16, 0.1, timber ? iron : galv);
      // Columns and raking struts behind.
      p.bar(Q(a, -0.3, back + 0.12), Q(a, H, back + 0.12), 0.24, 0.24, frame, fwdAt(a));
      if (depth > 1.6) {
        p.bar(Q(a, H * 0.75, back + 0.2), Q(a, 0.3, depth - 0.3), 0.16, 0.16, timber ? frame : galv, fwdAt(a));
        p.bar(Q(a, 0.3, back + 0.2), Q(a, 0.3, depth - 0.2), 0.16, 0.16, frame, fwdAt(a));
        p.box(facing(a, 0, depth - 0.3), 0, 0.15, 0, 0.8, 0.6, 0.8, conc, 0.04);
      }
    }
    // Coping with a recessed light line.
    run(0, L, [[-0.2, top], [-0.2, top + 0.1], [-0.08, top + 0.12], [-0.08, top + 0.26], [-0.25, top + 0.28], [-0.25, H + 0.05], [-0.18, H + 0.12], [back + 0.6, H + 0.12], [back + 0.6, top]], frame, [0.6, 0.9, 0.7, 0.7, 0.6, 1, 1, 1, 0.7]);
    run(0, L, [[-0.1, top + 0.14], [-0.1, top + 0.24]], lamp, undefined, false);

    // Superstructure: a walkway with banners and flood heads.
    const y0 = H + 0.12, y1 = y0 + 1.5;
    for (let i = 0; i <= bays * 2; i++) {
      const a = Math.min(L - 0.1, Math.max(0.1, (i * B) / 2));
      p.bar(Q(a, y0, 0.1), Q(a, y1 + 0.1, 0.1), 0.1, 0.1, timber ? frame : galv, fwdAt(a));
      if (fine) p.bar(Q(a, y0, 1.1), Q(a, y0 + 1.1, 1.1), 0.07, 0.07, timber ? frame : galv, fwdAt(a));
    }
    run(0, L, [[0.05, y1], [0.05, y1 + 0.1], [0.15, y1 + 0.1], [0.15, y1]], timber ? frame : galv);
    if (fine) run(0, L, [[1.07, y0 + 1.05], [1.07, y0 + 1.12], [1.13, y0 + 1.12], [1.13, y0 + 1.05]], galv);
    for (let i = 0; i < bays * 2; i++) {
      const a = (i + 0.5) * (B / 2);
      p.panel(facing(a, 0, 0.03), 0, y0 + 0.78, 0, B / 2 - 0.2, 1.25, M.banner(i % 2 ? accent : 0x55585e, i % 2 ? 0 : 2), flip, true);
    }
    for (let i = 1; i < bays; i += 2) {
      const a = i * B, head = Q(a, y1 + 1.0, -1.6);
      p.bar(Q(a, y0, 0.5), Q(a, y1 + 1.2, 0.5), 0.16, 0.16, iron, fwdAt(a));
      p.bar(Q(a, y1 + 1.2, 0.5), add(head, UP, 0.15), 0.12, 0.12, iron);
      if (fine) p.bar(Q(a, y1 + 0.3, 0.5), Q(a, y1 + 1.15, -0.6), 0.07, 0.07, iron);
      const f = new Frame(head, facing(a).x, UP, facing(a).z);
      p.box(f, 0, 0.05, 0, 1.4, 0.2, 0.5, iron, 0.03);
      p.box(f, 0, -0.07, 0, 1.25, 0.05, 0.4, M.lamp(0xfff0dc, 2.5), 0, true);
      if (fine) lamps.push({ p: Q(a, H - 1.5, -3), r: 13, k: 1.4 });
    }

    // Ends. The entry carries a framed pier with an arrow board.
    for (const [a, sg] of [[0, -1], [L, 1]] as const) {
      const n = mul(fwdAt(a), sg), D = Math.max(1.2, Math.min(depth, 2.6));
      const f = new Frame(add(Q(a, 0, D / 2), n, 0.05), cross(UP, n), UP, n);
      p.box(f, 0, H / 2 - 0.2, -0.1, D, H + 0.6, 0.2, timber ? shade(M.wood(PAL.timber.wood), 0.9) : M.concrete(0x9a968e, 1.3));
      for (let y = 1.2; y < H; y += 1.8) p.box(f, 0, y, 0.04, D, 0.16, 0.12, frame);
      for (const x of [-D / 2, D / 2]) p.box(f, x, (H + 1.6) / 2, 0.05, 0.3, H + 1.8, 0.4, frame, 0.03);
      if (sg < 0) {
        p.panel(f, 0, 3.9, 0.12, D - 0.4, 1.2, M.arrows(0xa88cf0, 0.6), side > 0);
        p.box(facing(0, 0, -0.1), 0, H / 2, 0.2, 0.5, H, 0.2, iron);
        p.box(facing(0, 0, -0.1), 0, H / 2, 0.32, 0.16, H - 0.8, 0.06, lamp);
      }
    }
  }
  const A: V3[] = [], C: V3[] = [];
  for (let a = 0; a <= L + 0.01; a += L / 16) { A.push(Q(a, ctx.lift, E(a, 0))); C.push(Q(a, ctx.lift, E(a, 0) - 1.8)); }
  shadeStrip(o.shade, A, C, 1.2);
}
