// Cordyline modelled leaf by leaf for the beds before Chinatown Point (kartaview-1877555369-f299, -1877555449-f299).
import { S, norm, scaleHex, type V } from '../../../lookdev/stretch/dress/geo';
import { val, type Fit, type Num, type Side } from './site';

const ARCH: [number, number][] = [[0.3, 1], [0.65, 0.8]], KITE: [number, number][] = [[0.25, 0.9], [0.6, 0.85]];

/** One arching leaf from `a`, folded along its midrib and seen from both sides. */
function leaf(f: Fit, a: V, az: number, len: number, rise: number, droop: number, w: number, kind: number, ao: number) {
  const g = f.pen, r = f.img('leaf', kind), c = Math.cos(az), s = Math.sin(az), n = norm([c * 0.85, 1.0, s * 0.85]);
  g.img(r, 0, S.leaf, scaleHex(0xffffff, f.rng.r(0.7, 1)));
  const at = (t: number): V => { const o = len * t * (1 - rise * 0.5); return [a[0] + c * o, a[1] + len * (rise * t - droop * t * t), a[2] + s * o]; };
  const U = (u: number) => r[0] + (r[2] - r[0]) * u, T = (t: number) => r[1] + (r[3] - r[1]) * t;
  const both = (i: number, j: number, k: number) => { g.b.tri(i, j, k); g.b.tri(i, k, j); };
  const i0 = g.vw(a, n, U(0.5), T(0), ao * 0.6);
  const rows = f.hi ? ARCH : KITE;
  let prev = -1;
  for (const [t, k] of rows) {
    const p = at(t), q = w * k, y = p[1] + w * 0.25, o = ao * (0.7 + 0.3 * t);
    const i = g.vw([p[0] - s * q, y, p[2] + c * q], n, U(0), T(t), o);
    g.vw([p[0] + s * q, y, p[2] - c * q], n, U(1), T(t), o);
    if (prev < 0) both(i0, i, i + 1);
    else { both(prev, i, i + 1); both(prev, i + 1, prev + 1); }
    prev = i;
  }
  const tip = g.vw(at(1), n, U(0.5), T(1), ao);
  both(prev, tip, prev + 1);
}

/** A clump of cordyline: a few canes crowned with strap leaves, its top `h` above `p`. */
export function cordyline(f: Fit, p: V, h: number) {
  const g = f.in(), r = f.rng, k = h / 1.5, canes = f.hi ? 4 : 3, n = f.hi ? 16 : 14;
  for (let c = 0; c < canes; c++) {
    const a = (c / canes) * 6.28 + r.r(0, 1), o = r.r(0.08, 0.28) * k, top = h * r.r(0.72, 1) - 0.25 * k;
    const x = p[0] + Math.cos(a) * o, z = p[2] + Math.sin(a) * o;
    g.flat(0x4a3c32, 0.9).tubeW([[p[0] + (x - p[0]) * 0.5, p[1] - 0.2, p[2] + (z - p[2]) * 0.5], [x, p[1] + top, z]], 0.022, 3);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      leaf(f, [x, p[1] + top - (0.7 - t * 0.72) * k, z], i * 2.4 + c, r.r(0.42, 0.6) * k, 0.55 + t * 0.6 + r.r(-0.1, 0.15), 0.65 - t * 0.5, 0.065 * k * (f.hi ? 1 : 1.1),
        t > 0.7 ? 2 : t > 0.35 ? 1 : 0, 0.65 + 0.35 * t);
    }
  }
  f.tally('cordylines');
}

/** A drift of cordyline along a bed. */
export function cordylines(f: Fit, s0: number, s1: number, side: Side, e: Num, y: number, h: number, gap = 0.8) {
  for (let s = s0; s <= s1; s += gap * f.rng.r(0.8, 1.2)) cordyline(f, f.P(s, side, val(e, s) + f.rng.r(-0.15, 0.15), y), h * f.rng.r(0.85, 1.12));
}
