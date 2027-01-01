// Low floating marks for the river course, drawn with the stunt layer's surfaces.
import { Frame, UP, add, cross, mul, norm, shade, type Mat, type V3 } from '../../geo';
import { hash } from '../../water/parts';
import { M, type Pen } from '../stunts/kit';

/** Weathered marine colours: port red, ochre, off-white. */
export const C = { red: 0xb04a38, ochre: 0xc8922a, white: 0xd8d4c8, dark: 0x2e3134, rope: 0x4a463e, steel: 0x9a9ea2, ride: 0x8478b4 };

export type Station = [r: number, y: number, m?: Mat];

/** Smooth turned solid around frame y. Each station's material covers the band above it. */
export function turned(p: Pen, f: Frame, st: Station[], seg: number, foot = 0.7) {
  const g = p.g, n = p.fine ? seg : Math.max(5, seg >> 1);
  const nrm = st.map((_, j) => {
    const a = st[Math.max(0, j - 1)]!, b = st[Math.min(st.length - 1, j + 1)]!, dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l] as const;
  });
  let base = -1;
  for (let j = 0; j < st.length - 1; j++) {
    const m = st[j]![2]!;
    // A crease where the profile turns sharply.
    const a = st[j]!, b = st[j + 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, own = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] as const;
    const smooth = (k: number) => nrm[k]![0] * own[0] + nrm[k]![1] * own[1] > 0.6;
    const row = (k: number) => {
      const at = g.count, q = st[k]!, [nr, ny] = smooth(k) ? nrm[k]! : own, ao = foot + (1 - foot) * Math.min(1, Math.max(0, q[1] / 0.35));
      for (let i = 0; i <= n; i++) { const an = (i / n) * Math.PI * 2, c = Math.cos(an), s = -Math.sin(an); g.vert(f.p(c * q[0], q[1], s * q[0]), f.d(c * nr, ny, s * nr), (i / n) * 3, q[1] * 2, m, ao); }
      return at;
    };
    const lo = base >= 0 && st[j - 1]![2] === m && smooth(j) ? base : row(j);
    const hi = row(j + 1);
    for (let i = 0; i < n; i++) g.idx.push(lo + i, lo + i + 1, hi + i + 1, lo + i, hi + i + 1, hi + i);
    base = smooth(j + 1) ? hi : -1;
  }
}

/** Rounded float lying along `dir`, half under water. `bands` splits its length into coloured spans. */
export function float(p: Pen, c: V3, dir: V3, hl: number, r: number, m: Mat, mid?: Mat) {
  const g = p.g, t = norm([dir[0], 0, dir[2]]), x = cross(t, UP), o = add(c, UP, r * 0.05);
  const n = p.fine ? 6 : 3, e = Math.min(0.45, (r * 0.7) / hl);
  const st: [number, number, number, Mat][] = p.fine
    ? [[-1, 0.2, -1, m], [-1 + e * 0.35, 0.78, -0.6, m], [-1 + e, 1, -0.1, m], ...(mid ? [[-0.3, 1, 0, mid], [0.3, 1, 0, m]] as [number, number, number, Mat][] : []), [1 - e, 1, 0.1, m], [1 - e * 0.35, 0.78, 0.6, m], [1, 0.2, 1, m]]
    : [[-1, 0.5, -0.7, m], [0, 1.1, 0, m], [1, 0.5, 0.7, m]];
  const ring = (j: number, mm: Mat) => {
    const [a, k, sl] = st[j]!, q = add(o, t, a * hl);
    for (let i = 0; i <= n; i++) {
      const an = -0.35 + (i / n) * (Math.PI + 0.7), d = add(mul(x, Math.cos(an)), UP, Math.sin(an));
      g.vert(add(q, d, r * k), norm(add(d, t, sl)), a * hl, (i / n) * r * 3.5, mm, i === 0 || i === n ? 0.65 : 1);
    }
  };
  const w = n + 1;
  let base = g.count; ring(0, m);
  for (let j = 0; j < st.length - 1; j++) {
    const mm = st[j]![3];
    if (j && st[j - 1]![3] !== mm) { base = g.count; ring(j, mm); }
    ring(j + 1, mm);
    for (let i = 0; i < n; i++) { const k = base + i; g.idx.push(k, k + w + 1, k + 1, k, k + w, k + w + 1); }
    base += w;
  }
}

const seat = (c: V3, s: number) => { const r = hash(c[0], c[2]); return { r, f: Frame.at(c, r * 6.28, s).pitch((r - 0.5) * 0.08) }; };

/** Squat moulded buoy with a pale band and a lifting bar. About 0.8 m tall at scale 1. */
export function squat(p: Pen, c: V3, col: number, s = 1): number {
  const { r, f } = seat(c, s), body = shade(M.poly(col, 0.6), 0.9 + r * 0.16), pale = M.poly(C.white, 0.6), dark = M.rubber(C.dark);
  p.use(0, 0, r * 9);
  turned(p, f, [[0.44, -0.25, body], [0.48, 0.1, body], [0.48, 0.3, pale], [0.47, 0.44, body], [0.44, 0.56, body], [0.34, 0.66, body], [0.12, 0.7, dark], [0.001, 0.78]], 12);
  if (p.fine) p.bar(f.p(-0.1, 0.8, 0), f.p(0.1, 0.8, 0), 0.04 * s, 0.05 * s, M.steel(0x8a8e92), f.z);
  return 0.8 * s;
}

/** Low can buoy with a pale band and a short lantern, for bends. About 1.25 m tall at scale 1. */
export function can(p: Pen, c: V3, col: number, s = 1): number {
  const { r, f } = seat(c, s), body = shade(M.poly(col, 0.6), 0.92 + r * 0.12), pale = M.poly(C.white, 0.6), dark = M.rubber(C.dark), steel = M.coat(0x3a3d40);
  p.use(0, 0, r * 9);
  turned(p, f, [[0.5, -0.25, body], [0.54, 0.12, dark], [0.56, 0.22, body], [0.5, 0.28, body], [0.46, 0.62, pale], [0.445, 0.78, body], [0.43, 0.92, body], [0.36, 1.0, steel], [0.14, 1.03, steel], [0.12, 1.07, M.lamp(0xe8d8b0, 0.5)], [0.11, 1.2, steel], [0.14, 1.22, steel], [0.001, 1.28]], 14);
  if (p.fine) for (let i = 0; i < 3; i++) { const k = f.child(0, 0, 0, i * 2.094); p.rod(k.p(0.22, 1.0, 0), k.p(0.15, 1.23, 0), 0.016 * s, steel, 4); }
  return 1.14 * s;
}

/** Rope lying on the water. */
export function rope(p: Pen, pts: V3[], r = 0.03) {
  if (pts.length < 2) return;
  const m = M.rubber(C.rope), line = pts.map((q) => add(q, UP, 0.05));
  if (p.fine) p.g.sweepTube(line, r, m, 3);
  else p.sweep(line, [[-r * 1.6, 0], [r * 1.6, 0]], m);
}
