// Fits a dressed wall ride with a coved transition of separate modules, a coping girder and a railed walkway above.
import type { WallRide } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, UP, add, clamp, cross, lerp, mul, norm, rng, shade, smooth, sub, type Mat, type V3 } from '../../geo';
import { shadeStrip } from '../stunts/kit';
import type { Variant } from './flag';
import { Build, cuts, type At } from './kit';
import type { Out } from './ramp';

/** Bays of the wall face this dresses, as relative widths from its entry. */
const BAYS = [0.9, 1.5, 0.8, 0.9, 0.9, 0.9, 1.5, 0.9, 0.8, 0.9, 0.8, 1.3, 0.8];

export function buildWall(ctx: Ctx, pi: PathInfo, w: WallRide, s0: number, s1: number, v: Variant, o: Out) {
  const H = w.height, L = s1 - s0, side = w.side, event = v === 'event';
  const N = Math.ceil(L), fr = Array.from({ length: N + 1 }, (_, i) => ctx.frameAt(pi, s0 + (L * i) / N));
  const Q = (a: number, y: number, e = 0): V3 => {
    const f = (clamp(a, 0, L) / L) * N, i = Math.min(N - 1, Math.floor(f)), t = f - i;
    const A = fr[i]!, B = fr[i + 1]!, p = Ctx.pt(A, side * (Ctx.edge(A, side) + e), y), q = Ctx.pt(B, side * (Ctx.edge(B, side) + e), y);
    return [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
  };
  const fwdAt = (a: number) => norm(sub(Q(a + 0.5, 0), Q(a - 0.5, 0)));
  const outAt = (a: number) => norm(sub(Q(a, 0, 1), Q(a, 0, 0)));
  const facing = (a: number, y = 0, e = 0) => { const z = mul(outAt(a), -1); return new Frame(Q(a, y, e), cross(UP, z), UP, z); };
  const total = BAYS.reduce((t, k) => t + k, 0), posts = [0];
  for (const k of BAYS) posts.push(posts[posts.length - 1]! + (k / total) * L);

  // The cove stays under the lowest boards on the face.
  const ch = 1.6, cove = 0.9, front = -0.06;
  const E = (a: number, y: number) => { const t = Math.max(0, 1 - y / ch); return front - cove * t * t * smooth(0, 6, a) * smooth(L, L - 5, a); };
  const F: At = (a, y, h) => Q(a, y + 0.02, E(a, y) - h);

  for (const fine of [true, false]) {
    const b = new Build(fine ? o.near : o.far, false, fine), R = rng(3910);
    const dark = b.m({ k: 'void', c: 0x141516 }), galv = b.m({ k: 'metal', c: 0x8c9094, m: 0.4, r: 0.5 }), iron = b.m({ k: 'metal', c: 0x3a3d42, m: 0.2 });
    const conc = b.m({ k: 'concrete', c: 0x8e8a82 }), lamp = b.m({ k: 'lamp', c: 0xa890e8, p: 0.9 });
    const face = event ? b.m({ k: 'wood', c: 0x8a7058, paint: 'wallEvent', size: [L, ch] }) : b.m({ k: 'concrete', c: 0x8e8a82, paint: 'wallCivic', size: [L, ch] });
    const run = (a: number, c: number, prof: [number, number][], m: Mat, ao?: number[], caps = true) => {
      const n = Math.max(1, Math.ceil((c - a) / 3)), as = Array.from({ length: n + 1 }, (_, i) => lerp(a, c, i / n));
      b.sweep(as.map((x) => Q(x, 0)), prof, m, { side: (i) => outAt(as[i]!), ao, caps, v0: a });
    };
    const block = (a: number, c: number, ya: number, yb: number, e0: number, e1: number, m: Mat) => {
      const f = fwdAt(a), n = mul(outAt(a), -1);
      b.mod(a, ya, c - a, yb - ya);
      b.quad(Q(a, ya, e0), Q(c, ya, e0), Q(c, yb, e0), Q(a, yb, e0), n, m, [a, ya, c, ya, c, yb, a, yb], 0.85, 1);
      b.mod();
      b.quad(Q(a, ya, e0), Q(a, ya, e1), Q(a, yb, e1), Q(a, yb, e0), mul(f, -1), m, undefined, 0.7, 0.9);
      b.quad(Q(c, ya, e0), Q(c, ya, e1), Q(c, yb, e1), Q(c, yb, e0), f, m, undefined, 0.7, 0.9);
      b.quad(Q(a, yb, e0), Q(c, yb, e0), Q(c, yb, e1), Q(a, yb, e1), UP, m);
      b.quad(Q(a, ya, e0), Q(c, ya, e0), Q(c, ya, e1), Q(a, ya, e1), mul(UP, -1), m, undefined, 0.5);
    };

    // Coved transition.
    for (const [a0, a1] of cuts(0, L, fine ? 2.4 : 3)) {
      const n = add(mul(outAt(a0), -1), UP, 0.5);
      if (fine) {
        b.patch(F, a0, a1, 0, ch, -0.04, dark, n, 1, 3);
        b.slab(F, a0, a1, 0, ch, shade(face, 0.94 + R() * 0.1), n, { gap: event ? 0.02 : 0.04, ch: event ? 0.012 : 0.03, depth: 0.08, ny: 6 });
      } else b.patch(F, a0, a1, 0, ch, 0, face, n, 1, 3);
    }
    run(0, L, [[front - 0.03, ch - 0.02], [front - 0.03, ch + 0.08], [0.2, ch + 0.1]], iron, [0.8, 1, 1]);
    for (const [a, sg] of [[0, -1], [L, 1]] as const) b.quad(Q(a, -0.1, front), Q(a, -0.1, 0.3), Q(a, ch + 0.1, 0.3), Q(a, ch + 0.1, front), mul(fwdAt(a), sg), iron);

    // Stanchions over the joints between bays.
    const top = H - 0.55;
    posts.forEach((p, i) => {
      const a = clamp(p, 0.2, L - 0.2);
      if (event) {
        block(a - 0.16, a + 0.16, ch + 0.1, top, -0.1, 0.15, iron);
        if (fine) {
          block(a - 0.04, a + 0.04, ch + 0.1, top, -0.2, -0.1, iron);
          for (const y of [ch + 0.2, 4.0, top - 0.5]) { block(a - 0.2, a + 0.2, y, y + 0.3, -0.23, -0.1, shade(galv, 0.6)); for (const dx of [-0.12, 0.12]) b.bolt(Q(a + dx, y + 0.15, -0.23), mul(outAt(a), -1), 0.03, iron); }
        }
      } else {
        block(a - 0.22, a + 0.22, ch + 0.1, top, -0.16, 0.15, shade(conc, 0.9 + R() * 0.15));
        if (i % 2 === 0) block(a - 0.05, a + 0.05, 2.4, 5.4, -0.18, -0.15, lamp);
      }
    });

    // Coping girder.
    const cap = event ? iron : conc;
    run(0, L, [[0.2, top], [-0.28, top], [-0.28, top + 0.14], [-0.2, top + 0.16], [-0.2, top + 0.5], [-0.3, top + 0.52], [-0.3, H + 0.2], [2.6, H + 0.2], [2.6, H - 0.2]], cap, [0.5, 0.6, 0.9, 0.75, 0.85, 0.6, 1, 1, 0.7]);
    if (event) run(0, L, [[-0.21, top + 0.3], [-0.21, top + 0.36]], b.m({ k: 'lamp', c: 0xb4acc8, p: 0.6 }), undefined, false);
    else for (let a = 1; a < L - 2; a += 3.2) run(a, a + 1.6, [[-0.21, top + 0.28], [-0.21, top + 0.38]], lamp, undefined, false);
    if (event && fine) for (let a = 0.6; a < L; a += 1.6) block(a - 0.03, a + 0.03, top + 0.16, top + 0.5, -0.26, -0.2, iron);

    // Railed walkway on the wall head.
    const y0 = H + 0.2, rail = event ? galv : iron;
    const deck: At = (a, e, h) => Q(a, y0 + h, e);
    if (event) b.patch(deck, 0, L, -0.2, 2.5, 0.02, b.m({ k: 'wood', c: 0x7a6450 }), UP, 16, 1);
    const line = (y: number, e: number) => Array.from({ length: Math.ceil(L / 3) + 1 }, (_, i) => Q(Math.min(L, i * 3), y, e));
    const n = Math.round(L / 2.4);
    for (let i = 0; i <= n; i++) {
      const a = clamp((i * L) / n, 0.1, L - 0.1);
      b.rod(Q(a, y0, 0.0), Q(a, y0 + 1.1, 0.0), 0.04, rail, 5);
      if (fine && i % 2 === 0) b.rod(Q(a, y0, 2.5), Q(a, y0 + 1.1, 2.5), 0.04, rail, 4);
      if (i % 3 === 1) {
        b.bar(Q(a, -0.5, 2.4), Q(a, H - 0.2, 2.4), 0.18, 0.18, iron, fwdAt(a));
        if (fine) b.bar(Q(a, H - 2.2, 2.4), Q(a, H - 0.2, 0.7), 0.1, 0.1, iron, fwdAt(a));
      }
    }
    b.tube(line(y0 + 1.1, 0), 0.05, rail);
    if (fine) { b.tube(line(y0 + 0.55, 0), 0.03, rail, 4); b.tube(line(y0 + 1.1, 2.5), 0.04, rail, 4); }
    run(0, L, [[-0.02, y0], [-0.02, y0 + 0.15], [0.04, y0 + 0.15]], iron, undefined, false);
    for (let i = 0; i < BAYS.length; i++) {
      const a = (posts[i]! + posts[i + 1]!) / 2, wdt = posts[i + 1]! - posts[i]! - 0.6;
      if (i % 3 === 0) b.board(facing(a, 0, -0.06), 0, y0 + 0.62, 0, Math.min(wdt, event ? 2.8 : 3.6), event ? 0.7 : 0.8, event ? b.m({ k: 'arrows', c: 0xb8b4bc, p: 0.15 }) : b.m({ k: 'arrows', c: 0xa898d8, p: 0.3 }), side < 0, true);
    }

    // Entry pier.
    // Stays within 0.2 m ahead of the wall, where the planted beds end.
    const nrm = mul(fwdAt(0), -1), D = 1.0;
    const f = new Frame(add(Q(0, 0, D / 2 - 0.1), nrm, -0.12), cross(UP, nrm), UP, nrm);
    b.box(f, 0, H / 2, 0, D, H + 0.4, 0.5, event ? iron : conc, 0.05);
    if (event) {
      // Hazard boards stacked up the pier.
      const haz = b.m({ k: 'hazard', c: 0xb89428, p: 0.6 });
      for (const [ya, yb] of cuts(0.3, H - 0.3, 1.6)) b.board(f, 0, (ya + yb) / 2, 0.27, D - 0.3, yb - ya - 0.04, haz);
    } else {
      b.box(f, 0, 1.0, 0.26, D - 0.3, 1.6, 0.04, b.m({ k: 'hazard', c: 0xc8a020, p: 0.6 }));
      for (let y = 2.4; y < H - 0.8; y += 1.1) b.box(f, 0, y, 0.26, 0.3, 0.7, 0.04, lamp);
    }
  }
  const A: V3[] = [], C: V3[] = [];
  for (let a = 0; a <= L + 0.01; a += L / 16) { A.push(Q(a, ctx.lift, E(a, 0))); C.push(Q(a, ctx.lift, E(a, 0) - 1.6)); }
  shadeStrip(o.shade, A, C, 1.2);
}
