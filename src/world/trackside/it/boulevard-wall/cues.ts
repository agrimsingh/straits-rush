// Cues that mark the glazed wall as a riding surface: a cast concrete bank under a steel coping, a frosted
// chevron panels at riding height and a steel entry pier carrying a chevron sign.
import { UP, add, clamp, lin, mul, rng, shade, smooth, type Geo, type Mat, type V3 } from '../../geo';
import { cuts, type At, type Build } from '../stunts2/kit';

/** Height and reach of the bank, and the lower and upper edge of the chevron panels. */
export const BANK = 1.0, REACH = 0.9, CONCRETE = 0x9a968e;
const LO = 2.7, HI = 3.5, BEAM = 0.28, ACCENT = 0x8c86a0;

interface Line { L: number; H: number; B: number; bays: number; Q(a: number, y: number, e?: number): V3; inAt(a: number): V3 }
interface WallFrame extends Line {
  b: Build;
  fwdAt(a: number): V3;
  run(a: number, c: number, prof: [number, number][], m: Mat, ao?: number[], caps?: boolean): void;
  block(a: number, c: number, ya: number, yb: number, e0: number, e1: number, m: Mat, rear?: boolean): void;
}
type Pane = (g: Geo, P: V3[], n: V3, col: V3, kind: number, a?: number, uv?: number[]) => void;

const box = (e0: number, e1: number, y0: number, y1: number): [number, number][] => [[e1, y0], [e0, y0], [e0, y1], [e1, y1], [e1, y0]];
const AO = [0.6, 0.85, 1, 1, 0.7];

/** How far the bank reaches out from the riding face at height `y`. */
export const reachAt = (y: number) => { const t = Math.max(0, 1 - y / BANK); return REACH * t * t; };
/** Depth of the banked face at `a` along the wall and `y` up. It eases out at the far end. */
export const bankAt = (L: number, a: number, y: number) => -reachAt(y) * smooth(L, L - 8, a);

/** The two arms of each chevron between a0 and a1, as [along, up] corners. */
function chevrons(a0: number, a1: number, h: number) {
  const n = Math.max(1, Math.round((a1 - a0) / (h * 1.5))), p = (a1 - a0) / n, d = h * 0.42, t = h * 0.28, m = h / 2, k = h * 0.42;
  const out: [number, number][][] = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + i * p + (p - d - t) / 2;
    for (const s of [-1, 1]) out.push([[a, m + s * k], [a + t, m + s * k], [a + t + d, m], [a + d, m]]);
  }
  return out;
}

/** Bank, coping, frame and entry pier. */
export function cueFrame(F: WallFrame) {
  const { b, L, H, B, bays, Q, run, block } = F, fine = b.fine, y = H - BEAM, R = rng(3911);
  const steel = b.m({ k: 'metal', c: 0xb4b8bb, m: 0.2, r: 0.45 }), trim = b.m({ k: 'metal', c: 0x8e9296, m: 0.4, r: 0.5 }), dark = b.m({ k: 'metal', c: 0x3a3d42, m: 0.2, r: 0.5 });
  const conc = b.m({ k: 'concrete', c: CONCRETE, paint: 'wallEvent', size: [L, BANK] }), plain = b.m({ k: 'concrete', c: CONCRETE });
  const accent = b.m({ k: 'hdpe', c: ACCENT, r: 0.6 }), white = b.m({ k: 'hdpe', c: 0xd0cec8, r: 0.7 });

  // Bank in precast modules.
  const T: At = (a, v, d) => Q(a, v + 0.02, bankAt(L, a, v) - d);
  for (const [a0, a1] of cuts(0, L, fine ? 2.4 : 3)) {
    const n = add(F.inAt(a0), UP, 0.5);
    if (fine) {
      b.patch(T, a0, a1, 0, BANK, -0.04, dark, n, 1, 4);
      b.slab(T, a0, a1, 0, BANK, shade(conc, 0.94 + R() * 0.1), n, { gap: 0.04, ch: 0.03, depth: 0.08, ny: 8 });
    } else b.patch(T, a0, a1, 0, BANK, 0, conc, n, 1, 4);
  }
  run(0, L, box(-0.06, 0.26, BANK - 0.03, BANK + 0.12), trim, AO);
  run(0.5, L - 0.1, [[-0.07, BANK + 0.01], [-0.07, BANK + 0.08]], accent, undefined, false);
  run(0, L, [[0.24, BANK], [0.24, 0.5]], plain, undefined, false);
  for (const [a, sg] of [[0, -1], [L, 1]] as const) {
    const n = mul(F.fwdAt(a), sg);
    b.quad(Q(a, 0.5, 0), Q(a, 0.5, 0.24), Q(a, BANK, 0.24), Q(a, BANK, 0), n, plain);
    for (let i = 0; i < 6; i++) { const y0 = (BANK * i) / 6, y1 = (BANK * (i + 1)) / 6; b.quad(T(a, y0, 0), Q(a, y0, 0.05), Q(a, y1, 0.05), T(a, y1, 0), n, plain, undefined, 0.8); }
  }

  for (let i = 1; i <= bays; i++) {
    const a = clamp(i * B, 0.1, L - 0.1), major = i % 3 === 0 || i === bays, hw = major ? 0.1 : 0.05;
    block(a - hw, a + hw, BANK, y, 0.03, major ? 0.34 : 0.18, steel);
  }
  run(0, L, box(-0.02, 0.36, y, H), steel, AO);
  run(0.1, L - 0.1, [[-0.03, y + 0.09], [-0.03, y + 0.19]], accent, undefined, false);

  // Entry pier with a chevron sign over a hazard marker.
  const e0 = 0.02, e1 = 0.85, n = mul(F.fwdAt(0), -1);
  block(0, 0.5, 0.6, H + 0.15, e0, e1, steel);
  const s = (e: number, v: number, k = 0.03) => add(Q(0, v, e), n, k);
  b.quad(s(e0 + 0.14, 2.2), s(e1 - 0.14, 2.2), s(e1 - 0.14, 5.0), s(e0 + 0.14, 5.0), n, dark);
  const c = (e0 + e1) / 2, w = (e1 - e0) / 2 - 0.22;
  for (let v = 2.5; v < 4.6; v += 0.95) for (const k of [-1, 1]) b.quad(s(c, v + 0.26, 0.04), s(c + k * w, v, 0.04), s(c + k * w, v + 0.2, 0.04), s(c, v + 0.46, 0.04), n, white);
  b.quad(s(e0 + 0.14, 0.9), s(e1 - 0.14, 0.9), s(e1 - 0.14, 2.0), s(e0 + 0.14, 2.0), n, b.m({ k: 'hazard', c: 0xb89a40, p: 0.5 }));
}

/** Clear panes with a frosted chevron panel in every other bay, joined by a thin line. */
export function cuePanes(g: Geo, pane: Pane, F: Line) {
  const { H, B, bays, Q } = F, tint = lin(0x7d949c), frost = lin(0xe4e8ea), haze = lin(0x4a4e5c), ink = lin(0xf0f0f0);
  const quad = (a0: number, a1: number, y0: number, y1: number, e: number) => [Q(a0, y0, e), Q(a1, y0, e), Q(a1, y1, e), Q(a0, y1, e)];
  const e = 0.12, v = e - 0.02, mid = (LO + HI) / 2, glass = [0.05, 2, 1.95, 2, 1.95, 5, 0.05, 5], flat = [0.07, 0, 0.07, 0, 0.07, 0, 0.07, 0];
  for (let i = 0; i < bays; i++) {
    const a0 = i * B, a1 = a0 + B, n = F.inAt(a0 + B / 2);
    pane(g, quad(a0, a1, BANK, H, e), n, tint, 1, 0, glass);
    if (i % 2 === 0) {
      pane(g, quad(a0, a1, LO, HI, v + 0.01), n, haze, 2, 0.2, flat);
      pane(g, quad(a0, a1, HI, HI + 0.06, v), n, frost, 2, 0.7, flat);
      pane(g, quad(a0, a1, LO - 0.06, LO, v), n, frost, 2, 0.7, flat);
      for (const q of chevrons(a0 + 0.1, a1 - 0.1, HI - LO)) pane(g, q.map(([u, y]) => Q(u, LO + y, v)), n, ink, 2, 0.85, flat);
    } else pane(g, quad(a0, a1, mid - 0.05, mid + 0.05, v), n, frost, 2, 0.6, flat);
    pane(g, quad(a0, a1, HI + 1.6, HI + 1.6 + 0.08, v), n, frost, 2, 0.5);
  }
}
