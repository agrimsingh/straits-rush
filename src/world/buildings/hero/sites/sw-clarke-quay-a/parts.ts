// Facade parts: shuttered windows, arcades, pilasters, pediments, signs and fittings.
import { Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { ART } from './art';
import type { Hole, Kit, P2 } from './kit';
import { dusty, joinery, lamp, M, paint, relief, under, vary, weathered } from './look';

export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const plan = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
/** Frame perpendicular to f at s, covering depths d..d+len; faces +s when dir > 0. */
export function across(f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame {
  return dir > 0 ? frameOn(plan(f, s, d + len), plan(f, s, d)) : frameOn(plan(f, s, d), plan(f, s, d + len));
}
/** Frame turned by `a` radians about (s, d), with s = 0 at the pivot. */
export function turned(f: HeroFrame, s: number, d: number, a: number): HeroFrame {
  const o = plan(f, s, d), c = Math.cos(a), n = Math.sin(a), t: Vec2 = [f.t[0] * c - f.n[0] * n, f.t[1] * c - f.n[1] * n];
  return frameOn(o, [o[0] + t[0], o[1] + t[1]]);
}
/** The same frame moved `d` outward. */
export const moved = (f: HeroFrame, d: number): HeroFrame => ({ ...f, o: plan(f, 0, d) });

export const rngAt = (f: HeroFrame, s: number, h: number) => new Rng(Math.round(Math.abs(s * 131 + h * 977 + f.o[0] * 17 + f.o[1] * 29)) * 7919 + 7);

/** Seed that shows variant `v` (0..3) of a room set, following the baker's hash. */
export function variant(v: number, salt = 0): number {
  for (let i = 1 + salt * 17; ; i++) {
    const seed = i * 0.37, sd = Math.abs(Math.floor(seed * 7919) % 9973) + 1, x = Math.sin(sd * 127.1 + 311.7) * 43758.5453, r = x - Math.floor(x);
    if (Math.floor(r * 4) === v) return seed;
  }
}

/** Glazing over an interior-mapped room, graded dark by day. */
export function glass(r: Rng, lit = 0, o: Partial<HeroWindow> & { room?: HeroRoom } = {}): HeroWindow {
  return {
    room: 'restaurant', lit, kelvin: r.pick([2700, 3000, 3200]), blind: r.chance(0.3) ? +r.range(0.1, 0.5).toFixed(2) : 0,
    seed: r.int(1, 9000), reflect: +r.range(0.2, 0.35).toFixed(2), depth: 5, tint: '#5c6872',
    grade: { gain: +r.range(0.25, 0.4).toFixed(2), chroma: 0.25, steady: 0.5, recess: [0.2, 0.25] }, ...o,
  };
}

export const arc = (c: number, y: number, rx: number, n: number, a0 = 0, a1 = Math.PI, ry = rx): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [c + Math.cos(a) * rx, y + Math.sin(a) * ry]; });
export const disc = (c: number, y: number, r: number, n = 16): P2[] => arc(c, y, r, n, 0, Math.PI * 2).slice(0, n);

/** Ring band between two radii. */
export function band(k: Kit, f: HeroFrame, c: number, y: number, r0: number, r1: number, d0: number, d1: number, n = 12, a0 = 0, a1 = Math.PI, sq = 1) {
  const A = arc(c, y, r0, n, a0, a1, r0 * sq), B = arc(c, y, r1, n, a0, a1, r1 * sq);
  for (let i = 0; i < n; i++) {
    k.quad(k.p(f, ...A[i], d1), k.p(f, ...B[i], d1), k.p(f, ...B[i + 1], d1), k.p(f, ...A[i + 1], d1));
    if (d1 - d0 < 1e-3 || !k.near) continue;
    const ms = (B[i][0] + B[i + 1][0]) / 2 - c, mh = (B[i][1] + B[i + 1][1]) / 2 - y;
    k.quadT(k.p(f, ...B[i], d0), k.p(f, ...B[i + 1], d0), k.p(f, ...B[i + 1], d1), k.p(f, ...B[i], d1), [f.t[0] * ms, mh, f.t[1] * ms]);
    k.quadT(k.p(f, ...A[i], d0), k.p(f, ...A[i + 1], d0), k.p(f, ...A[i + 1], d1), k.p(f, ...A[i], d1), [-f.t[0] * ms, -mh, -f.t[1] * ms]);
  }
}

/** Spandrels and smooth soffit of an elliptical arch head springing at h1 - rise. */
export function archHead(k: Kit, f: HeroFrame, s0: number, s1: number, h1: number, rise: number, g: number, d: number, n = 14, back = false) {
  const r = (s1 - s0) / 2, c = s0 + r, y = h1 - rise, pts: P2[] = [[s0, y], ...arc(c, y, r, n, Math.PI, 0, rise).slice(1, -1), [s1, y], [s1, h1], [s0, h1]];
  k.fill(f, pts, d);
  if (back) k.fill(f, pts, g, [], true);
  const A = arc(c, y, r, n, 0, Math.PI, rise), pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  A.forEach(([s, h], i) => {
    const a = (i / n) * Math.PI, ns = -Math.cos(a) * rise, nh = -Math.sin(a) * r, l = Math.hypot(ns, nh);
    const N: Vec3 = [(f.t[0] * ns) / l, nh / l, (f.t[1] * ns) / l];
    pos.push(k.p(f, s, h, g), k.p(f, s, h, d)); nn.push(N, N); uv.push([a * r, g], [a * r, d]);
    if (i < n) { const q = i * 2; idx.push(q, q + 3, q + 2, q, q + 1, q + 3); }
  });
  k.m.raw(pos, nn, uv, idx);
}

/** A louvred leaf lying in the facade plane. */
export function leaf(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, m: HeroSurface, t = 0.05, back = false) {
  const tile = h1 - h0 > 2.2 ? 'tall' : 'short';
  if (k.far) { k.use(m); k.rect(f, s0, h0, s1, h1, d + 0.03); return; }
  k.use(relief(m, tile)); k.rect(f, s0, h0, s1, h1, d + t);
  if (!k.near) return;
  k.use(m); k.box(f, s0, h0, d, s1, h1, d + t, 60);
  if (back) { k.use(relief(m, tile)); k.quad(k.p(f, s1, h0, d), k.p(f, s0, h0, d), k.p(f, s0, h1, d), k.p(f, s1, h1, d)); }
}

/** Slim turned balusters between rails. `cheap` swaps them for a baked run. */
export function balusters(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, ht: number, d: number, m: HeroSurface, rail: HeroSurface = m, cheap = false) {
  if (k.far) return;
  k.use(rail);
  k.box(f, s0, h, d - 0.12, s1, h + 0.08, d, 17); k.box(f, s0, h + ht - 0.08, d - 0.14, s1, h + ht, d + 0.02, 51);
  const a = h + 0.08, l = ht - 0.16, W = s1 - s0;
  if (!k.near || cheap) {
    const n = Math.max(1, Math.round(W / 0.8)); k.use(relief(m, 'balus'));
    for (let i = 0; i < n; i++) k.rect(f, s0 + (W * i) / n, a, s0 + (W * (i + 1)) / n, a + l, d - 0.05);
    return;
  }
  k.use(m);
  const n = Math.round(W / 0.19);
  for (let i = 0; i < n; i++) k.lathe2(f, s0 + ((i + 0.5) * W) / n, d - 0.06, [[0.035, a], [0.048, a + l * 0.3], [0.022, a + l * 0.78], [0.036, a + l]], 5);
}

export interface WinO {
  wall: HeroSurface; shut: HeroSurface; win: HeroWindow;
  /** Leaves folded back against the wall. */
  open?: boolean; rail?: boolean; cheap?: boolean; frame?: Hex;
  /** Colour of club lighting seen through the opening at night. */
  neon?: Hex; foot?: number;
}

/** Shuttered opening of the three-storey block. */
export function shuttered(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, o: WinO) {
  const W = s1 - s0, c = (s0 + s1) / 2, g = -0.22, fc = o.frame ?? '#d8d6d0', r = rngAt(f, s0, h0);
  const neon: HeroSurface | null = o.neon ? { mat: 'paint', tint: '#2c2e34', rough: 0.4, glow: +r.range(0.9, 1.5).toFixed(2), glowColor: o.neon } : null;
  if (!k.near) {
    if (!o.open) leaf(k, f, s0, h0, s1, h1, 0.02, o.shut);
    else {
      if (neon) { k.use(neon); k.rect(f, s0, h0, s1, h1, 0.04); } else k.pane(f, s0, h0, s1, h1, 0.04, { ...o.win, bars: [2, 1], frameColor: '#8a8a88' });
      if (!k.far) { leaf(k, f, s0 - W / 2, h0, s0, h1, 0.02, o.shut); leaf(k, f, s1, h0, s1 + W / 2, h1, 0.02, o.shut); }
      if (o.rail && !k.far) balusters(k, f, s0, s1, h0, 0.95, 0.1, o.shut);
    }
    return;
  }
  k.use(o.wall); k.reveal(f, s0, h0, s1, h1, g, 0);
  if (!o.open) {
    const t = h1 - h0 > 2.2 ? 'tall' : 'short';
    k.use(relief(o.shut, t, { recess: [0.15, 0.2] })); k.rect(f, s0, h0, c, h1, g + 0.08); k.rect(f, c, h0, s1, h1, g + 0.08);
  } else {
    if (neon) { k.use(neon); k.rect(f, s0, h0, s1, h1, g); } else k.pane(f, s0, h0, s1, h1, g, o.win);
    k.use(joinery(fc));
    const e = g + 0.07, t = 0.08;
    k.box(f, s0, h0, g, s0 + t, h1, e, 9); k.box(f, s1 - t, h0, g, s1, h1, e, 5); k.box(f, s0 + t, h1 - t, g, s1 - t, h1, e, 33);
    k.bar(f, c, h0, c, h1 - t, 0.08, g, e);
    if (o.rail) balusters(k, f, s0, s1, h0, 0.95, -0.03, o.shut, o.shut, o.cheap);
    // Leaves stand off the wall at slightly different angles.
    for (const dir of [-1, 1]) {
      const a = o.cheap ? 0 : r.range(0.08, 0.4), L = W / 2 - 0.02, hinge = dir < 0 ? s0 : s1;
      if (o.cheap) { leaf(k, f, dir < 0 ? s0 - L : s1, h0, dir < 0 ? s0 : s1 + L, h1, 0.02, o.shut); continue; }
      const q = turned(f, hinge, 0.06, dir * a);
      if (dir > 0) leaf(k, q, 0, h0, L, h1, 0, o.shut, 0.05, true); else leaf(k, q, -L, h0, 0, h1, 0, o.shut, 0.05, true);
    }
  }
  if (o.foot !== undefined) {
    k.use(vary(o.wall, 1.03)); k.box(f, s0 - 0.05, h0 - 0.07, 0, s1 + 0.05, h0, 0.06, 61);
    if (!o.cheap) k.stain(f, s0, s1, h0 - 0.07, Math.min(1.0, h0 - 0.07 - o.foot), 0, 0.7);
  }
}

/** Round-headed opening filled with louvred shutters, inside a moulded architrave. */
export function archWin(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, wall: HeroSurface, shut: HeroSurface, tr: HeroSurface) {
  const r = (s1 - s0) / 2, c = s0 + r, y = h1 - r, n = k.near ? 12 : 6;
  const outline: P2[] = [[s0, h0], [s1, h0], ...arc(c, y, r, n)];
  if (!k.near) { k.use(shut); k.shape(f, outline, 0.04); return; }
  const g = -0.2;
  k.use(wall); k.side(f, s0, g, 0, h0, y, 1); k.side(f, s1, g, 0, h0, y, -1); k.floor(f, s0, g, s1, 0, h0);
  archHead(k, f, s0, s1, h1, r, g, 0, n);
  k.use(relief(shut, 'archshut')); k.cutout(f, outline, g, [s0, h0, s1, h1]);
  k.use(tr); band(k, f, c, y, r, r + 0.1, 0, 0.05, n);
  for (const s of [s0 - 0.1, s1]) k.box(f, s, h0, 0, s + 0.1, y, 0.05, 13);
}

/** Pilaster with base and capital. */
export function pilaster(k: Kit, f: HeroFrame, c: number, w: number, h0: number, h1: number, m: HeroSurface, p = 0.1, cheap = false) {
  if (k.far) return;
  k.use(m);
  if (cheap || !k.near) { k.box(f, c - w / 2, h0, 0, c + w / 2, h1, p, 13); if (k.near) k.box(f, c - w / 2 - 0.05, h1 - 0.14, 0, c + w / 2 + 0.05, h1, p + 0.05, 61); return; }
  k.soft(f, c - w / 2, h0, 0, c + w / 2, h1, p, 0.025, 13);
  k.use(weathered(m, 0.2)); k.soft(f, c - w / 2 - 0.03, h0, 0, c + w / 2 + 0.03, h0 + 0.2, p + 0.03, 0.02);
  k.use(m);
  k.soft(f, c - w / 2 - 0.02, h1 - 0.26, 0, c + w / 2 + 0.02, h1 - 0.12, p + 0.03, 0.02);
  k.soft(f, c - w / 2 - 0.06, h1 - 0.12, 0, c + w / 2 + 0.06, h1, p + 0.07, 0.02);
}

/** String course or cornice with a few broad steps. */
export function course(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, ht: number, p: number, m: HeroSurface) {
  if (k.far) { if (ht > 0.25) { k.use(m); k.rect(f, s0, h, s1, h + ht, 0.05); } return; }
  k.use(m);
  if (!k.near) { k.box(f, s0, h, 0, s1, h + ht, p, 49); return; }
  k.mould(f, s0, s1, [[0, h], [p * 0.6, h + 0.01], [p * 0.6, h + ht * 0.6], [p, h + ht * 0.72], [p, h + ht]]);
  k.use(dusty(m)); k.quad(k.p(f, s0, h + ht, p), k.p(f, s1, h + ht, p), k.p(f, s1, h + ht + 0.03, 0), k.p(f, s0, h + ht + 0.03, 0));
}

/** Applied triangular pediment over an entablature. */
export function pediment(k: Kit, f: HeroFrame, c: number, w: number, h: number, rise: number, ent: number, m: HeroSurface, field: HeroSurface) {
  const a = c - w / 2, b = c + w / 2, y = h + ent, t = 0.2;
  k.use(m);
  if (k.far) { k.rect(f, a, h, b, y, 0.06); k.shape(f, [[a, y], [b, y], [c, y + rise]], 0.06); return; }
  k.soft(f, a, h, 0, b, y, 0.16, 0.03, 61);
  k.use(field); k.shape(f, [[a + 0.1, y], [b - 0.1, y], [c, y + rise]], 0.03);
  k.use(m);
  k.bar(f, a - 0.05, y - 0.02, c, y + rise, t, 0, 0.2); k.bar(f, c, y + rise, b + 0.05, y - 0.02, t, 0, 0.2);
  if (k.near) {
    k.bar(f, a + 0.3, y + 0.02, c, y + rise - 0.2, 0.07, 0, 0.1); k.bar(f, c, y + rise - 0.2, b - 0.3, y + 0.02, 0.07, 0, 0.1);
    k.box(f, a - 0.08, y - 0.08, 0, b + 0.08, y + 0.04, 0.24, 61);
  }
}

export interface Arch { c: number; w: number; top: number; rise: number }

/** Arcade wall `t` thick from the ground to `top`, with plinths on the piers. */
export function arcade(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, arches: Arch[], m: HeroSurface, t = 0.55, cheap = false) {
  const holes: Hole[] = arches.map((a) => [a.c - a.w / 2, -0.3, a.c + a.w / 2, a.top]);
  k.use(m);
  if (k.far) {
    k.rect(f, s0, 0, s1, top);
    for (const a of arches) k.pane(f, a.c - a.w / 2, 0, a.c + a.w / 2, a.top, 0.04, { room: 'restaurant', lit: 0.6, kelvin: 2800, seed: Math.round(a.c * 13) + 3 });
    return;
  }
  k.wall(f, s0, -0.3, s1, top, 0, holes);
  const n = cheap ? 10 : 16;
  for (const a of arches) {
    const x0 = a.c - a.w / 2, x1 = a.c + a.w / 2, y = a.top - a.rise;
    k.use(m);
    if (!k.near) { k.fill(f, [[x0, y], ...arc(a.c, y, a.w / 2, 6, Math.PI, 0, a.rise).slice(1, -1), [x1, y], [x1, a.top], [x0, a.top]], 0); continue; }
    archHead(k, f, x0, x1, a.top, a.rise, -t, 0, n, true);
    k.use(under(m, 0.1)); k.side(f, x0, -t, 0, -0.3, y, 1); k.side(f, x1, -t, 0, -0.3, y, -1);
  }
  if (!k.near) return;
  // Back of the arcade, seen from the walkway.
  const B = turned(f, s1, -t, Math.PI);
  k.use(under(m, 0.15)); k.wall(B, 0, -0.3, s1 - s0, top, 0, holes.map(([x0, y0, x1, y1]): Hole => [s1 - x1, y0, s1 - x0, y1]));
  k.use(weathered(m, 0.3));
  let x = s0;
  for (const [x0, , x1] of [...holes, [s1, 0, s1, 0] as Hole]) {
    if (x - x0 < -0.1) k.soft(f, x - (x > s0 ? 0.03 : 0), -0.3, -t - 0.03, x0 + (x0 < s1 ? 0.03 : 0), 0.55, 0.03, 0.02, 31);
    x = x1;
  }
}

/** The interlocking C and Q of the Clarke Quay mark. */
export function cqLogo(k: Kit, f: HeroFrame, c: number, h: number, r: number, d = 0.03) {
  if (k.far) return;
  const n = k.near ? 20 : 10, w = r * 0.36, o = r * 0.62;
  k.use({ mat: 'paint', tint: '#e4e4e0', glow: 0.9, glowColor: '#f4f6ff', rough: 0.5 });
  band(k, f, c - o, h, r - w, r, d, d + 0.06, n, Math.PI * 0.2, Math.PI * 1.8);
  k.use({ mat: 'paint', tint: '#dcdcd8', glow: 0.9, glowColor: '#f4f6ff', rough: 0.5 });
  band(k, f, c + o, h, r - w, r, d + 0.01, d + 0.07, n, 0, Math.PI * 2);
  k.bar(f, c + o + r * 0.3, h - r * 0.5, c + o + r * 0.95, h - r * 1.15, w * 0.9, d + 0.01, d + 0.08);
}

/** Signboard carrying a colour tile at its own aspect inside the given box. */
export function board(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, art: string, bg: Hex, glow = 0.8, t = 0.08) {
  const A = ART[art], H = Math.min(h1 - h0, (s1 - s0) / A), W = H * A, c = (s0 + s1) / 2, m = (h0 + h1) / 2;
  const r: Hole = [c - W / 2, m - H / 2, c + W / 2, m + H / 2];
  k.use(paint(bg));
  if (k.far) { k.rect(f, ...r, d + t); return; }
  k.box(f, r[0] - 0.02, r[1] - 0.02, d, r[2] + 0.02, r[3] + 0.02, d + t, 63);
  k.pic(art, f, ...r, d + t + 0.008, glow);
}

/** Projecting blade sign, readable from both sides. */
export function blade(k: Kit, f: HeroFrame, s: number, h0: number, len: number, art: string, glow = 0.9) {
  if (k.far) return;
  const d = 0.35, h1 = h0 + len / ART[art];
  k.use(M.iron);
  k.box(f, s - 0.07, h0 - 0.02, d - 0.02, s + 0.07, h1 + 0.02, d + len + 0.02, 63);
  if (k.near) for (const h of [h0 + 0.2, h1 - 0.25]) k.box(f, s - 0.025, h, 0, s + 0.025, h + 0.05, d, 60);
  for (const dir of [1, -1]) k.pic(art, across(f, s + dir * 0.07, d, len, dir), 0, h0, len, h1, 0.008, glow);
}

/** Downpipe with a swan neck out to the gutter. */
export function pipe(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, col: Hex, reach = 0, cheap = false) {
  if (!k.near) return;
  const m = paint(col, { wear: 0.4, rough: 0.6 }), d = 0.16, r = 0.06;
  k.use(m);
  if (reach > 0) k.tube(f, [[s, h0, d], [s, h1 - 0.9, d], [s, h1 - 0.6, d + 0.1], [s, h1 - 0.15, reach], [s, h1, reach]], r, cheap ? 5 : 8);
  else k.post(f, s, d, r, h0, h1, cheap ? 5 : 8, r, false);
  if (cheap) return;
  k.use(vary(m, 0.88)); for (let h = h0 + 1.2; h < h1 - 1; h += 2.4) k.box(f, s - 0.09, h, 0, s + 0.09, h + 0.05, d + r + 0.01, 29);
}

export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  k.use(paint('#d8d6d0')); k.box(f, s - 0.02, h - 0.02, d, s + 0.02, h + 0.02, d + 0.15, 60);
  const g = turned(f, s, d + 0.2, 0.5); k.soft(g, -0.05, h - 0.05, -0.12, 0.05, h + 0.05, 0.12, 0.02, 63);
  k.use(M.void); k.rect(g, -0.03, h - 0.03, 0.03, h + 0.03, 0.125);
}

/** Black wall-mounted floodlight with the pool it throws on the facade. */
export function flood(k: Kit, f: HeroFrame, s: number, h: number, col: Hex = '#ffb878', power = 1.0, range = 6, up = 1, d = 0) {
  if (!k.near) return;
  k.use(M.iron); k.box(f, s - 0.02, h - 0.02, d, s + 0.02, h + 0.02, d + 0.16, 60);
  k.soft(f, s - 0.11, h - 0.1, d + 0.14, s + 0.11, h + 0.1, d + 0.26, 0.02, 63);
  k.use(lamp(col, 1.6, '#b8b4ac')); k.floor(f, s - 0.08, d + 0.16, s + 0.08, d + 0.24, h + (up > 0 ? 0.105 : -0.105), up < 0);
  if (power > 0) k.light(k.p(f, s, h + up * 0.4, d + 2.0), col, power * 1.8, range * 1.4, [-f.n[0] * 0.6, up, -f.n[1] * 0.6], 1.05);
}

/** Boxed purlin end under the eave, with a diagonal brace on alternate bays. */
export function purlin(k: Kit, f: HeroFrame, s: number, h: number, reach: number, col: Hex, brace: number) {
  if (k.far) return;
  const m = joinery(shadeHex(col, 0.95));
  k.use(m); k.box(f, s - 0.16, h - 0.45, 0, s + 0.16, h, reach - 0.1, 45);
  if (brace && k.near) k.stick(f, [s, h - 1.7, 0.05], [s + brace * 1.5, h - 0.05, reach * 0.75], 0.045, 4);
}
