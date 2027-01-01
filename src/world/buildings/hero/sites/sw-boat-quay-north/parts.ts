// Facade parts: windows, shutters, arches, awnings, signs and small fittings.
import { Rng } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import type { Hole, Kit } from './kit';
import type { P2 } from './lot';
import { boards, cladding, cloth, lamp, M, paint, S, weathered } from './look';

export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
/** Frame perpendicular to f at s, starting at depth d and running outward; faces +s when dir > 0. */
export function across(f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame {
  const P = (q: number): [number, number] => [f.o[0] + f.t[0] * s + f.n[0] * q, f.o[1] + f.t[1] * s + f.n[1] * q];
  return dir > 0 ? frameOn(P(d + len), P(d)) : frameOn(P(d), P(d + len));
}

let seedN = 1;
export const reseed = () => { seedN = 1; };
/** An upper-floor room, usually dark. */
export function room(lit = 0, o: Partial<HeroWindow> = {}): HeroWindow {
  const r = new Rng(seedN++ * 977), room: HeroRoom = o.room ?? 'home';
  return { room, lit, kelvin: r.pick([2700, 3000, 3200, 3500, 4000]), blind: +r.range(0.1, 0.7).toFixed(2), seed: r.int(1, 9000), reflect: +r.range(0.35, 0.5).toFixed(2), depth: 5, ...o };
}

export interface Win {
  d?: number; depth?: number; frame?: HeroSurface; cols?: number; rows?: number; transom?: number;
  sill?: HeroSurface | null; head?: HeroSurface; win: HeroWindow; wall?: HeroSurface;
  /** Closed louvred shutters fill the opening. */
  shut?: HeroSurface;
  /** Open shutter leaves folded against the wall. */
  open?: HeroSurface;
  /** Swing open leaves out from the wall by this many radians. */
  swing?: number;
  /** Height of a solid panelled lower part of the opening. */
  panel?: number;
  rail?: HeroSurface;
  /** Lowest height run-off staining may reach. */
  foot?: number;
}

/** Louvred leaf lying in the facade plane. */
export function leaf(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, m: HeroSurface, pitch = 0.11) {
  k.use(m);
  if (!k.near) { k.rect(f, s0, h0, s1, h1, d + 0.02); return; }
  const st = 0.06;
  k.use({ ...m, ao: 0.55 }); k.rect(f, s0, h0, s1, h1, d);
  k.use(m);
  k.box(f, s0, h0, d, s0 + st, h1, d + 0.05, 13); k.box(f, s1 - st, h0, d, s1, h1, d + 0.05, 13);
  for (const h of [h0, (h0 + h1) / 2 - st / 2, h1 - st]) k.box(f, s0 + st, h, d, s1 - st, h + st, d + 0.05, 49);
  for (let h = h0 + st; h < h1 - st - pitch * 0.5; h += pitch) {
    if (Math.abs(h + pitch / 2 - (h0 + h1) / 2) < st) continue;
    k.quad(k.p(f, s0 + st, h, d + 0.045), k.p(f, s1 - st, h, d + 0.045), k.p(f, s1 - st, h + pitch, d + 0.005), k.p(f, s0 + st, h + pitch, d + 0.005));
  }
}

/** Window in an opening already cut from the wall. */
export function win(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, o: Win) {
  const d = o.d ?? 0, dep = o.depth ?? 0.22, g = d - dep, w = s1 - s0;
  const cols = o.cols ?? 2, rows = o.rows ?? 1, fr = o.frame ?? M.dark;
  if (!k.near) {
    const y0 = h0 + (o.panel ?? 0);
    if (o.shut) { k.use(o.shut); k.rect(f, s0, h0, s1, h1, d + 0.04); } else k.pane(f, s0, y0, s1, h1, d + 0.04, { ...o.win, bars: [cols, Math.max(rows, o.transom ? 2 : 1)] });
    if (o.panel && !k.far) { k.use(fr); k.rect(f, s0, h0, s1, y0, d + 0.04); }
    if (o.open && !k.far) { k.use(o.open); k.rect(f, s0 - w / 2, y0, s0, h1, d + 0.04); k.rect(f, s1, y0, s1 + w / 2, h1, d + 0.04); }
    return;
  }
  k.use(o.wall ?? M.white); k.reveal(f, s0, h0, s1, h1, g, d);
  if (o.shut) {
    const n = Math.max(1, cols);
    for (let i = 0; i < n; i++) leaf(k, f, s0 + (w * i) / n, h0, s0 + (w * (i + 1)) / n, h1, g + 0.04, o.shut);
  } else {
    const y0 = h0 + (o.panel ?? 0), hh = h1 - y0;
    k.pane(f, s0, y0, s1, h1, g, o.win);
    k.use(fr);
    if (o.panel) {
      k.use(boards(fr)); k.rect(f, s0, h0, s1, y0, g + 0.02); k.use(fr);
      for (let i = 0; i < cols; i++) { const a = s0 + (w * i) / cols; k.box(f, a + 0.1, h0 + 0.12, g + 0.02, a + w / cols - 0.1, y0 - 0.12, g + 0.05, 61); }
    }
    const t = 0.06, e = g + 0.07;
    k.box(f, s0, h0, g, s0 + t, h1, e, 9); k.box(f, s1 - t, h0, g, s1, h1, e, 5);
    k.box(f, s0 + t, y0, g, s1 - t, y0 + t, e, 17); k.box(f, s0 + t, h1 - t, g, s1 - t, h1, e, 33);
    for (let i = 1; i < cols; i++) k.bar(f, s0 + (w * i) / cols, h0 + t, s0 + (w * i) / cols, h1 - t, 0.055, g, e);
    for (let i = 1; i < rows; i++) k.bar(f, s0 + t, y0 + (hh * i) / rows, s1 - t, y0 + (hh * i) / rows, 0.05, g, e - 0.005);
    if (o.transom) k.bar(f, s0 + t, h1 - o.transom, s1 - t, h1 - o.transom, 0.06, g, e - 0.005);
  }
  if (o.open) {
    const y0 = h0 + (o.panel ?? 0), lw = w / 2;
    if (o.swing) for (const dir of [-1, 1]) {
      const hs = dir < 0 ? s0 : s1, es = hs + dir * Math.cos(o.swing) * lw, ed = d + 0.03 + Math.sin(o.swing) * lw;
      const P = (s: number, q: number): [number, number] => [f.o[0] + f.t[0] * s + f.n[0] * q, f.o[1] + f.t[1] * s + f.n[1] * q];
      const A = P(hs, d + 0.03), B = P(es, ed), g1 = dir < 0 ? frameOn(B, A) : frameOn(A, B);
      leaf(k, g1, 0, y0, lw, h1, 0, o.open, 0.13);
      k.use(o.open); k.box(g1, 0, y0, -0.03, lw, h1, 0, 30);
    } else { leaf(k, f, s0 - lw - 0.02, y0, s0 - 0.02, h1, d + 0.01, o.open); leaf(k, f, s1 + 0.02, y0, s1 + lw + 0.02, h1, d + 0.01, o.open); }
  }
  if (o.sill !== null) {
    // Run-off staining below the sill.
    if (o.wall && o.foot !== undefined && h0 - o.foot > 0.4) { k.use(weathered(o.wall, 0.45)); k.rect(f, s0 + 0.02, Math.max(o.foot + 0.02, h0 - 0.8), s1 - 0.02, h0 - 0.09, d + 0.006); }
    k.use(o.sill ?? M.trim); k.box(f, s0 - 0.08, h0 - 0.09, d - 0.02, s1 + 0.08, h0, d + 0.09, 61); }
  if (o.head) { k.use(o.head); k.box(f, s0 - 0.1, h1, d, s1 + 0.1, h1 + 0.1, d + 0.06, 61); k.box(f, s0 - 0.14, h1 + 0.1, d, s1 + 0.14, h1 + 0.16, d + 0.1, 61); }
  if (o.rail) balustrade(k, f, s0, s1, h0, 0.85, d - 0.06, o.rail);
}

/** Wall with a set of windows. */
export function facade(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, wall: HeroSurface, wins: [Hole, Win][], d = 0, extra: Hole[] = []) {
  const holes = k.near ? [...wins.map((w) => w[0]), ...extra] : [];
  const foot = k.near && h0 < 0 && h1 > 3 ? 1.1 : h0;
  if (foot > h0) { k.use(weathered(wall)); k.wall(f, s0, h0, s1, foot, d, holes); }
  k.use(wall);
  k.wall(f, s0, foot, s1, h1, d, holes);
  for (const [o, w] of wins) {
    const below = Math.max(foot, ...wins.filter(([q]) => q[3] <= o[1] && q[0] < o[2] && q[2] > o[0]).map(([q]) => q[3] + 0.2));
    win(k, f, o, { d, wall, foot: below, ...w });
  }
}

export function balustrade(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, ht: number, d: number, m: HeroSurface, gap = 0.16) {
  k.use(m);
  if (!k.near) { if (!k.far) k.rect(f, s0, h + ht - 0.08, s1, h + ht, d); return; }
  k.box(f, s0, h + ht - 0.06, d - 0.03, s1, h + ht, d + 0.03, 51);
  k.box(f, s0, h + 0.06, d - 0.02, s1, h + 0.1, d + 0.02, 17);
  const n = Math.max(2, Math.round((s1 - s0) / gap));
  for (let i = 0; i <= n; i++) { const s = s0 + 0.02 + ((s1 - s0 - 0.04) * i) / n; k.box(f, s - 0.018, h + 0.1, d - 0.018, s + 0.018, h + ht - 0.06, d + 0.018, 13); }
}

export function cornice(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, m: HeroSurface = M.trim, p = 0.22, d = 0) {
  k.use(m);
  if (k.far) return;
  if (!k.near) { k.box(f, s0, h, d, s1, h + 0.25, d + p, 49); return; }
  k.mould(f, s0, s1, [[d, h], [d + p * 0.35, h], [d + p * 0.35, h + 0.08], [d + p * 0.7, h + 0.16], [d + p, h + 0.18], [d + p, h + 0.28], [d, h + 0.32]]);
}

const arc = (c: number, y: number, r: number, n: number, a0 = 0, a1 = Math.PI): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [c + Math.cos(a) * r, y + Math.sin(a) * r]; });

/** Ring band between two radii. */
export function band(k: Kit, f: HeroFrame, c: number, y: number, r0: number, r1: number, d0: number, d1: number, n = 10, a0 = 0, a1 = Math.PI) {
  const A = arc(c, y, r0, n, a0, a1), B = arc(c, y, r1, n, a0, a1);
  for (let i = 0; i < n; i++) {
    k.quad(k.p(f, ...A[i], d1), k.p(f, ...B[i], d1), k.p(f, ...B[i + 1], d1), k.p(f, ...A[i + 1], d1));
    if (d1 - d0 < 1e-3) continue;
    const ms = (B[i][0] + B[i + 1][0]) / 2 - c, mh = (B[i][1] + B[i + 1][1]) / 2 - y;
    k.quadT(k.p(f, ...B[i], d0), k.p(f, ...B[i + 1], d0), k.p(f, ...B[i + 1], d1), k.p(f, ...B[i], d1), [f.t[0] * ms, mh, f.t[1] * ms]);
    k.quadT(k.p(f, ...A[i], d0), k.p(f, ...A[i + 1], d0), k.p(f, ...A[i + 1], d1), k.p(f, ...A[i], d1), [-f.t[0] * ms, -mh, -f.t[1] * ms]);
  }
}

/** Round-headed window with a fanlight. The wall hole is [s0, h0, s1, h1] with h1 at the crown. */
export function arched(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, o: Win & { trim?: HeroSurface }) {
  const r = (s1 - s0) / 2, c = s0 + r, y = h1 - r, d = o.d ?? 0, g = d - (o.depth ?? 0.25), tr = o.trim ?? M.trim;
  win(k, f, [s0, h0, s1, y], { ...o, depth: d - g });
  if (!k.near) { k.use(M.void); k.shape(f, arc(c, y, r, 6), d + 0.04); return; }
  k.use(o.wall ?? M.white);
  k.fill(f, [[s0, y], ...arc(c, y, r, 10, Math.PI, 0).slice(1, -1), [s1, y], [s1, h1], [s0, h1]], d);
  const A = arc(c, y, r, 10);
  for (let i = 0; i < 10; i++) {
    const ms = c - (A[i][0] + A[i + 1][0]) / 2, mh = y - (A[i][1] + A[i + 1][1]) / 2;
    k.quadT(k.p(f, ...A[i], g), k.p(f, ...A[i + 1], g), k.p(f, ...A[i + 1], d), k.p(f, ...A[i], d), [f.t[0] * ms, mh, f.t[1] * ms]);
  }
  k.use(o.win.lit > 0 ? lamp('#ffc890', o.win.lit * 0.8, '#2a2c2e') : S('spandrel', '#23272a', { rough: 0.12 }));
  k.shape(f, A, g);
  k.use(tr);
  k.box(f, s0, y - 0.04, g, s1, y + 0.05, g + 0.08, 49);
  band(k, f, c, y, r - 0.07, r, g, g + 0.07);
  k.shape(f, arc(c, y, 0.12, 6), g + 0.07);
  for (let i = 1; i < 6; i++) { const a = (Math.PI * i) / 6; k.bar(f, c + Math.cos(a) * 0.1, y + Math.sin(a) * 0.1, c + Math.cos(a) * (r - 0.05), y + Math.sin(a) * (r - 0.05), 0.04, g, g + 0.06); }
  band(k, f, c, y, r, r + 0.1, d, d + 0.06);
  band(k, f, c, y, r + 0.1, r + 0.17, d, d + 0.1);
  for (const s of [s0 - 0.17, s1]) k.box(f, s, h0, d, s + 0.17, y, d + 0.06, 13);
}

/** Pilaster with plinth and capital. */
export function pilaster(k: Kit, f: HeroFrame, c: number, w: number, h0: number, h1: number, m: HeroSurface = M.trim, p = 0.12, fancy = false) {
  if (k.far) return;
  k.use(m);
  k.box(f, c - w / 2, h0, 0, c + w / 2, h1, p, 13);
  if (!k.near) return;
  k.box(f, c - w / 2 - 0.04, h0, 0, c + w / 2 + 0.04, h0 + 0.3, p + 0.04);
  k.box(f, c - w / 2 - 0.05, h1 - 0.14, 0, c + w / 2 + 0.05, h1, p + 0.06, 61);
  if (fancy) {
    k.box(f, c - w / 2 - 0.02, h1 - 0.55, 0, c + w / 2 + 0.02, h1 - 0.14, p + 0.03, 45);
    for (let i = 0; i < 5; i++) k.blob(k.p(f, c + ((i % 3) - 1) * w * 0.3, h1 - 0.25 - Math.floor(i / 3) * 0.16 - (i > 2 ? 0 : 0), p + 0.05), 0.07, 0.09, 0.07, 5, 0.3);
    for (let i = -1; i <= 1; i++) k.box(f, c + i * w * 0.28 - 0.02, h0 + 0.45, p, c + i * w * 0.28 + 0.02, h1 - 0.7, p + 0.025, 13);
  }
}

/** Sloped canvas awning from (d0, h0) out to (d0 + proj, h1). */
export function awning(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, proj: number, col: Hex, o: { d0?: number; val?: number; stripe?: Hex; cheeks?: boolean; arms?: boolean } = {}) {
  const d0 = o.d0 ?? 0, d1 = d0 + proj, val = o.val ?? 0.25;
  const n = o.stripe && !k.far ? Math.max(3, Math.round((s1 - s0) / 0.4)) : 1;
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    k.use(cloth(i % 2 ? o.stripe! : col));
    k.sheet(f, [a, h1, d1], [b, h1, d1], [b, h0, d0], [a, h0, d0], [f.n[0], 2, f.n[1]]);
    if (val > 0) k.sheet(f, [a, h1 - val, d1], [b, h1 - val, d1], [b, h1, d1], [a, h1, d1], out(f));
  }
  if (k.far) return;
  k.use(cloth(col));
  if (o.cheeks) for (const [s, dir] of [[s0, -1], [s1, 1]]) {
    const t: P3[] = [k.p(f, s, h0, d0), k.p(f, s, h1, d1), k.p(f, s, h1 - val, d1), k.p(f, s, h1 - val, d0)];
    k.polyT(t, [f.t[0] * dir, 0, f.t[1] * dir]); k.polyT(t, [-f.t[0] * dir, 0, -f.t[1] * dir]);
  }
  if (k.near) {
    k.use(M.steel);
    k.stick(f, [s0, h1 - 0.06, d1 - 0.06], [s1, h1 - 0.06, d1 - 0.06], 0.025, 4);
    if (o.arms !== false) for (const s of [s0 + 0.15, s1 - 0.15]) k.stick(f, [s, h1 - 0.5, d0], [s, h1 - 0.02, d1 - 0.05], 0.025, 4);
  }
}
type P3 = Vec3;

/** Signboard with lettering. */
export function board(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, bg: Hex, fg: Hex, o: { glow?: number; font?: 'sans' | 'serif' | 'condensed'; lit?: number; t?: number } = {}) {
  const t = o.t ?? 0.1;
  k.use(o.lit ? { ...cladding(bg), glow: o.lit, glowColor: bg } : cladding(bg));
  if (k.far) k.rect(f, s0, h0, s1, h1, d + t); else k.box(f, s0, h0, d, s1, h1, d + t, 61);
  if (!k.far) { const m = (h1 - h0) * 0.16; k.sign(f, s0 + m, h0 + m, s1 - m, h1 - m, d + t + 0.02, text, fg, o.glow ?? 1.2, o.font ?? 'sans'); }
}

/** Projecting blade sign, readable from both sides. */
export function blade(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, len: number, text: string, bg: Hex, fg: Hex, o: { lit?: number; glow?: number; d?: number; font?: 'sans' | 'serif' | 'condensed' } = {}) {
  if (k.far) return;
  const d = o.d ?? 0.2;
  k.use(o.lit ? { ...cladding(bg), glow: o.lit, glowColor: bg } : cladding(bg));
  k.box(f, s - 0.08, h0, d, s + 0.08, h1, d + len, 63);
  if (k.near) { k.use(M.iron); for (const h of [h0 + 0.2, h1 - 0.2]) k.box(f, s - 0.03, h, 0, s + 0.03, h + 0.05, d, 60); }
  for (const dir of [1, -1]) k.sign(across(f, s + dir * 0.08, d, len, dir), 0.1, h0 + 0.1, len - 0.1, h1 - 0.1, 0.02, text, fg, o.glow ?? 1.3, o.font ?? 'sans', true);
}

/** The Heritage Collection monogram. */
export function monogram(k: Kit, f: HeroFrame, c: number, h: number, size: number, glow = 1.6) {
  if (k.far) return;
  const u = size / 10, X = (x: number) => c + (x - 5) * u, Y = (y: number) => h + y * u;
  const line = (pts: P2[], m: HeroSurface, w = 0.45) => { k.use(m); for (let i = 0; i + 1 < pts.length; i++) k.bar(f, X(pts[i][0]), Y(pts[i][1]), X(pts[i + 1][0]), Y(pts[i + 1][1]), w * u, 0, 0.12); };
  const W = lamp('#fff1d8', glow, '#d8d2c4'), G = lamp('#ffc040', glow, '#c9a040');
  k.use(M.dark); if (k.near) { k.box(f, X(1.6), Y(0), 0, X(3.6), Y(10), 0.06); k.box(f, X(6.4), Y(0), 0, X(8.4), Y(10), 0.06); }
  line([[1.8, 0], [1.8, 10], [3.4, 10], [3.4, 7.4], [8.2, 4.4], [8.2, 0], [6.6, 0], [6.6, 3.4], [3.4, 5.4], [3.4, 0], [1.8, 0]], W);
  line([[4.4, 6.8], [6.6, 8.2], [6.6, 10], [8.2, 10], [8.2, 4.4]], W);
  line([[3.4, 4.4], [4.6, 4.6], [5.6, 4.0]], G, 0.4);
  line([[4.2, 0], [4.2, 3.6], [5, 4.3]], G, 0.4); line([[5.8, 0], [5.8, 3.4], [5, 4.3]], G, 0.4);
}

export function ac(k: Kit, f: HeroFrame, s: number, h: number, d = 0.1) {
  if (k.far) return;
  k.use(paint('#cfcdc6', { wear: 0.3 }));
  if (!k.near) { k.box(f, s - 0.42, h, d, s + 0.42, h + 0.6, d + 0.32, 17); return; }
  k.box(f, s - 0.42, h, d, s + 0.42, h + 0.6, d + 0.32, 61);
  k.use(M.void); k.shape(f, arc(s - 0.1, h + 0.3, 0.22, 8, 0, Math.PI * 2).slice(0, 8), d + 0.33);
  k.use(M.iron); for (const o of [-0.3, 0.3]) k.box(f, s + o - 0.02, h - 0.05, 0, s + o + 0.02, h, d + 0.34, 45);
}
export const disc = (c: number, y: number, r: number, n = 12): P2[] => arc(c, y, r, n, 0, Math.PI * 2).slice(0, n);

export function pipe(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, m: HeroSurface = M.gutter, d = 0.1) {
  if (!k.near) return;
  k.use(m); k.post(f, s, d, 0.055, h0, h1, 6, 0.055, false);
}

export function shrub(k: Kit, f: HeroFrame, s: number, h: number, d: number, r = 0.35) {
  if (k.far) return;
  if (!k.near) { k.use(M.leaf2); k.blob(k.p(f, s, h + r * 0.6, d), r, r * 0.85, r, 5, 0.45); return; }
  k.use(M.leaf2); k.blob(k.p(f, s, h + r * 0.55, d), r * 0.75, r * 0.65, r * 0.75, 6, 0.5);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + s, q = r * k.rng.range(0.4, 0.6);
    k.use(i % 2 ? M.leaf : M.leaf2);
    k.blob(k.p(f, s + Math.cos(a) * r * 0.5, h + r * (0.6 + 0.25 * (i % 3)), d + Math.sin(a) * r * 0.5), q, q * 0.9, q, 5, 0.6, a);
  }
}
export function potted(k: Kit, f: HeroFrame, s: number, h: number, d: number, size = 1, pot: Hex = '#3a3836') {
  if (!k.near) return;
  k.use(paint(pot)); k.post(f, s, d, 0.2 * size, h, h + 0.45 * size, 8, 0.27 * size);
  // Arching fronds around a leafy core.
  shrub(k, f, s, h + 0.35 * size, d, 0.3 * size);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, ca = Math.cos(a), sa = Math.sin(a), len = (0.45 + (i % 3) * 0.12) * size, up = (0.5 + ((i * 7) % 5) * 0.12) * size, y = h + 0.42 * size;
    const P = (t: number, o: number, dy: number): P3 => [s + ca * len * t - sa * o, y + dy, d + sa * len * t + ca * o];
    k.use(i % 2 ? M.leaf : M.leaf2);
    const wd = 0.09 * size;
    k.sheet(f, P(0, -wd * 0.4, 0), P(0, wd * 0.4, 0), P(0.55, wd, up), P(0.55, -wd, up));
    k.sheet(f, P(0.55, -wd, up), P(0.55, wd, up), P(1.1, 0.01, up * 0.75), P(1.1, -0.01, up * 0.75));
  }
}

/** Curved gable finial on a party wall. Frame runs along the wall; c is the apex position. */
export function finial(k: Kit, f: HeroFrame, c: number, h: number, m: HeroSurface, t = 0.25) {
  if (k.far) return;
  const half: P2[] = [[1.1, -0.7], [0.75, -0.35], [0.5, 0.05], [0.42, 0.45], [0.25, 0.72], [0, 0.8]];
  const pts: P2[] = [...half.map(([x, y]): P2 => [c + x, h + y]), ...half.slice(0, -1).reverse().map(([x, y]): P2 => [c - x, h + y])];
  k.use(m);
  k.fill(f, pts, 0.02); k.fill(f, pts, -t, [], true);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], ms = (a[0] + b[0]) / 2 - c;
    k.quadT(k.p(f, ...a, -t), k.p(f, ...b, -t), k.p(f, ...b, 0.02), k.p(f, ...a, 0.02), [f.t[0] * ms, 0.6, f.t[1] * ms]);
  }
  if (k.near) { k.use(M.trim); for (let i = 0; i + 1 < pts.length; i++) k.bar(f, pts[i][0], pts[i][1] - 0.08, pts[i + 1][0], pts[i + 1][1] - 0.08, 0.1, 0.02, 0.08); }
}
