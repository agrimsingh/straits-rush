// Frames, glazing and fittings.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { Kit, P2 } from './kit';
import { GLASS, M, WARM } from './look';
import { on } from './plan';

/** Frame perpendicular to f at s, covering depths d..d+len; faces +s when dir > 0. */
export function across(f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame {
  return dir > 0 ? frameOn(on(f, s, d + len), on(f, s, d)) : frameOn(on(f, s, d), on(f, s, d + len));
}
/** Frame turned by `a` radians about (s, d), with s = 0 at the pivot. */
export function turned(f: HeroFrame, s: number, d: number, a: number): HeroFrame {
  const o = on(f, s, d), c = Math.cos(a), n = Math.sin(a), t: Vec2 = [f.t[0] * c - f.n[0] * n, f.t[1] * c - f.n[1] * n];
  return frameOn(o, [o[0] + t[0], o[1] + t[1]]);
}
export const sub = (g: HeroFrame, a: number, b: number, d = 0): HeroFrame => ({ ...g, o: on(g, a, d), len: b - a });
export const out = (f: HeroFrame, k = 1, up = 0): Vec3 => [f.n[0] * k, up, f.n[1] * k];

export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 10) | 0, 374761393) ^ Math.imul(Math.round(b * 10) | 0, 668265263) ^ Math.imul(Math.round(c * 10) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const octagon = (c: number, h: number, r: number): P2[] => {
  const e = r * 0.4142;
  return [[c - e, h - r], [c + e, h - r], [c + r, h - e], [c + r, h + e], [c + e, h + r], [c - e, h + r], [c - r, h + e], [c - r, h - e]];
};
export const circle = (c: number, h: number, r: number, n: number): P2[] => Array.from({ length: n }, (_, i): P2 => [c + Math.cos((i / n) * 6.2832) * r, h + Math.sin((i / n) * 6.2832) * r]);

/** Reveals around a counter-clockwise outline cut from d1 back to d0. */
export function revealRing(k: Kit, f: HeroFrame, r: P2[], d0: number, d1: number, skip?: (i: number) => boolean) {
  r.forEach((a, i) => {
    if (skip?.(i)) return;
    const b = r[(i + 1) % r.length], ns = -(b[1] - a[1]), nh = b[0] - a[0];
    k.quadT(k.p(f, a[0], a[1], d0), k.p(f, b[0], b[1], d0), k.p(f, b[0], b[1], d1), k.p(f, a[0], a[1], d1), [f.t[0] * ns, nh, f.t[1] * ns]);
  });
}

/** Round downlight in a soffit. */
export function downlight(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, r = 0.16, col: Hex = WARM, glow = 1.6) {
  if (!k.near) return;
  k.inst(`dl${r}${col}${glow}`, f, s, ceil, d, (q, L) => {
    q.use({ mat: 'steel-dark', tint: '#3a3836', rough: 0.5 }); q.lathe2(L, 0, 0, [[r * 1.15, -0.04], [r * 1.3, 0]], 10);
    q.use({ mat: 'emissive', tint: '#d8d4cc', glow, glowColor: col }); q.lathe2(L, 0, 0, [[0.001, -0.05], [r * 1.15, -0.04]], 10);
  });
}

export const mapped = (room: HeroWindow['room'], seed: number, lit: number, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room, seed, lit, kelvin: 3000, depth: 8, reflect: 0.3, tint: '#4a5050', mullion: false, grade: { gain: 0.8, chroma: 0.2, steady: 0.4 }, ...o });
export const dark = (seed = 1): HeroWindow => ({ room: 'dark', lit: 0, seed, tint: GLASS, reflect: 0.35, mullion: false, grade: { gain: 0.6, steady: 0.5 } });

/** Run of glazing with modelled mullions. */
export function glaze(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow, o: { bay?: number; rows?: number[]; frame?: HeroSurface; per?: number; cheap?: boolean; t?: number } = {}) {
  const W = s1 - s0; if (W < 0.1) return;
  const n = Math.max(1, Math.round(W / (o.bay ?? 1.5))), bw = W / n, ys = [h0, ...(o.rows ?? []), h1], t = (o.t ?? 0.07) / 2;
  if (!k.near || o.cheap) {
    k.pane(f, s0, h0, s1, h1, d, { ...w, bars: [n, ys.length - 1], frameColor: o.frame?.tint ?? '#c8c8c4', grade: { ...w.grade, bar: 0.08 } });
    return;
  }
  const per = o.per ?? 4;
  for (let i = 0; i < n; i += per) {
    const c = Math.min(per, n - i), seed = (w.seed ?? 1) * 17 + i;
    k.pane(f, s0 + i * bw, h0, s0 + (i + c) * bw, h1, d, { ...w, seed });
  }
  k.use(o.frame ?? M.white);
  for (let i = 0; i <= n; i++) { const c = Math.min(s1 - t, Math.max(s0 + t, s0 + i * bw)); k.box(f, c - t, h0, d, c + t, h1, d + 0.07, 13); }
  for (const y of ys) k.box(f, s0, Math.max(h0, y - t), d, s1, Math.min(h1, y + t), d + 0.06, 49);
}

/** Glazed double door. */
export function door(k: Kit, f: HeroFrame, c: number, h0: number, d: number, m: HeroSurface = M.steel, w = 2.2, h = 2.8) {
  if (!k.near) return;
  k.use(m);
  for (const o of [-w / 2, 0, w / 2]) k.box(f, c + o - 0.04, h0, d, c + o + 0.04, h0 + h, d + 0.1, 13);
  k.box(f, c - w / 2 - 0.05, h0 + h, d, c + w / 2 + 0.05, h0 + h + 0.12, d + 0.12, 61);
  for (const o of [-0.15, 0.15]) k.box(f, c + o - 0.018, h0 + 0.8, d + 0.1, c + o + 0.018, h0 + 1.8, d + 0.15, 61);
}

/** Recessed louvre. */
export function louvre(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, rec = 0.15, edge: HeroSurface = M.blockE) {
  if (!k.near) { k.use(M.louvre); k.rect(f, s0, h0, s1, h1, d + 0.05); return; }
  k.use({ ...edge, ao: 0.75 }); k.reveal(f, s0, h0, s1, h1, d - rec, d);
  k.use(M.louvre); k.rect(f, s0, h0, s1, h1, d - rec);
}
