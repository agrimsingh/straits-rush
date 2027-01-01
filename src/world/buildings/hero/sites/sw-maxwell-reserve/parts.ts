// Facade parts of Murray Terrace: casements, pierced balustrades, arches and fittings.
import { mixHex, Rng } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import { frameOn, LOCAL } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { Hole, Kit } from './kit';
import { art, C, lamp, M, NIGHT, paint, sunk, weathered } from './look';

export type P2 = [number, number];
export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const xz = (f: HeroFrame, s: number, d: number): P2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
/** Frame perpendicular to f at s, covering d..d+len; faces +s when dir > 0. */
export const across = (f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame =>
  dir > 0 ? frameOn(xz(f, s, d + len), xz(f, s, d)) : frameOn(xz(f, s, d), xz(f, s, d + len));

let seedN = 1;
export const reseed = () => { seedN = 1; };
/** A guest room. About one in four is lit. */
export function room(lit?: number, o: Partial<HeroWindow> = {}): HeroWindow {
  const r = new Rng(seedN++ * 977 + 13);
  const l = lit ?? (r.chance(0.26) ? +r.range(0.35, 0.85).toFixed(2) : 0);
  return { room: 'hotel', lit: l, kelvin: r.pick([2700, 2800, 3000, 3200]), blind: +r.range(0.15, 0.75).toFixed(2), seed: r.int(1, 9000), reflect: 0.5, depth: 5, ...o };
}
export const dim = (w: HeroWindow): HeroWindow => ({ ...w, lit: +(w.lit * NIGHT.lit).toFixed(3) });

export interface Win { d?: number; depth?: number; cols?: number; rows?: number; transom?: number; win: HeroWindow; wall?: HeroSurface; cheap?: boolean; open?: number; sill?: boolean }

/** White timber casement in an opening already cut from the wall. LOD1 keeps the recess for the shadow proxy. */
export function win(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, o: Win) {
  const d = o.d ?? 0, g = d - (o.depth ?? 0.3), w = s1 - s0, cols = o.cols ?? 2, rows = o.rows ?? 3;
  if (k.far) { k.pane(f, s0, h0, s1, h1, d + 0.04, o.win); return; }
  const wall = o.wall ?? M.trim;
  k.use(sunk(wall, 0.75)); k.reveal(f, s0, h0, s1, h1, g, d);
  if (!k.near) { k.pane(f, s0, h0, s1, h1, g, { ...o.win, bars: [cols, rows], frameColor: '#8e8a84' }); return; }
  const tr = o.transom ?? 0, hh = h1 - h0 - tr;
  if (o.cheap) {
    k.pane(f, s0, h0, s1, h1, g, { ...o.win, bars: [cols, rows + (tr ? 1 : 0)], frameColor: '#a8a49c' });
    k.use(M.frame);
    for (let i = 1; i < cols; i++) k.bar(f, s0 + (w * i) / cols, h0, s0 + (w * i) / cols, h1, 0.08, g, g + 0.07);
    if (o.sill) { k.use(weathered(M.trim, 0.3)); k.box(f, s0 - 0.08, h0 - 0.1, d, s1 + 0.08, h0, d + 0.12, 45); }
    return;
  }
  k.pane(f, s0, h0, s1, h1, g, o.win);
  k.use(M.frame);
  const t = 0.08, e = g + 0.09;
  k.box(f, s0, h0, g, s0 + t, h1, e, 9); k.box(f, s1 - t, h0, g, s1, h1, e, 5);
  k.box(f, s0 + t, h0, g, s1 - t, h0 + t, e, 17); k.box(f, s0 + t, h1 - t, g, s1 - t, h1, e, 33);
  for (let i = 1; i < cols; i++) k.bar(f, s0 + (w * i) / cols, h0 + t, s0 + (w * i) / cols, h1 - t, 0.09, g, e);
  for (let i = 1; i < rows; i++) k.box(f, s0 + t, h0 + (hh * i) / rows - 0.022, g, s1 - t, h0 + (hh * i) / rows + 0.022, g + 0.045, 33);
  if (tr) k.bar(f, s0 + t, h1 - tr, s1 - t, h1 - tr, 0.09, g, e - 0.005);
  if (o.open) {
    // One or both leaves swung outward.
    const lw = w / cols, n = o.open > 1 ? 2 : 1, a = 1.15 + (o.open % 1) * 0.6;
    for (let i = 0; i < n; i++) {
      const dir = i ? -1 : 1, hs = i ? s1 - 0.03 : s0 + 0.03;
      const A = xz(f, hs, g + 0.12), B = xz(f, hs + dir * Math.cos(a) * lw, g + 0.12 + Math.sin(a) * lw);
      const q = dir > 0 ? frameOn(A, B) : frameOn(B, A), y0 = h0 + 0.04, y1 = h0 + hh - 0.04;
      k.use(M.frame);
      k.box(q, 0, y0, -0.025, 0.06, y1, 0.025, 15); k.box(q, lw - 0.06, y0, -0.025, lw, y1, 0.025, 15);
      k.box(q, 0.06, y0, -0.025, lw - 0.06, y0 + 0.06, 0.025, 51); k.box(q, 0.06, y1 - 0.06, -0.025, lw - 0.06, y1, 0.025, 51);
      for (let j = 1; j < rows; j++) k.box(q, 0.06, y0 + ((y1 - y0) * j) / rows - 0.02, -0.015, lw - 0.06, y0 + ((y1 - y0) * j) / rows + 0.02, 0.015, 3);
      k.use(M.glass); k.box(q, 0.06, y0 + 0.06, -0.005, lw - 0.06, y1 - 0.06, 0.005, 3);
    }
  }
  if (o.sill) { k.use(weathered(M.trim, 0.35)); k.box(f, s0 - 0.1, h0 - 0.12, d, s1 + 0.1, h0, d + 0.14, 61); k.box(f, s0 - 0.02, h0 - 0.2, d, s1 + 0.02, h0 - 0.12, d + 0.07, 45); }
}

/** Pierced vent block: a masonry lattice over a dark void. */
export function lattice(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, d: number, nx: number, ny: number, m: HeroSurface = M.trim) {
  const r = 0.06, t = 0.045, b = d - 0.08;
  k.use(sunk(m, 0.75)); k.reveal(f, s0, h0, s1, h1, b, d);
  k.use(M.void); k.rect(f, s0, h0, s1, h1, b);
  k.use(m);
  const cw = (s1 - s0 - 2 * r) / nx, ch = (h1 - h0 - 2 * r) / ny;
  k.box(f, s0, h0, b, s1, h0 + r, d, 17); k.box(f, s0, h1 - r, b, s1, h1, d, 33);
  k.box(f, s0, h0 + r, b, s0 + r, h1 - r, d, 9); k.box(f, s1 - r, h0 + r, b, s1, h1 - r, d, 5);
  for (let i = 1; i < nx; i++) { const s = s0 + r + cw * i; k.box(f, s - t / 2, h0 + r, b, s + t / 2, h1 - r, d - 0.01, 13); }
  for (let j = 1; j < ny; j++) { const h = h0 + r + ch * j; k.box(f, s0 + r, h - t / 2, b, s1 - r, h + t / 2, d - 0.015, 49); }
}

/** Raised frame around a sunk field. */
export function sunkPanel(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, d: number, p = 0.06, t = 0.08, m: HeroSurface = M.trim) {
  k.use(sunk(m, 0.7)); k.rect(f, s0 + t / 2, h0 + t / 2, s1 - t / 2, h1 - t / 2, d + 0.01);
  k.use(m);
  k.box(f, s0, h0, d, s1, h0 + t, d + p, 61); k.box(f, s0, h1 - t, d, s1, h1, d + p, 61);
  k.box(f, s0, h0 + t, d, s0 + t, h1 - t, d + p, 13); k.box(f, s1 - t, h0 + t, d, s1, h1 - t, d + p, 13);
}

/** Wall with a set of windows. */
export function facade(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, wall: HeroSurface, wins: [Hole, Win][], d = 0, extra: Hole[] = [], step = 0) {
  k.use(wall); k.wall(f, s0, h0, s1, h1, d, k.far ? [] : [...wins.map((w) => w[0]), ...extra], step);
  for (const [o, w] of wins) win(k, f, o, { d, wall, ...w });
}

/** Pierced masonry balustrade. `panels` are [centre, number of X cells]. */
export function pierce(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, ht: number, d: number, panels: [number, number][], cheap = false) {
  const c = 0.46, y0 = h + (ht - c) * 0.5, t = 0.14;
  const holes: Hole[] = panels.map(([m, n]) => [m - (n * c) / 2 - 0.03 * n, y0, m + (n * c) / 2 + 0.03 * n, y0 + c]);
  k.use(M.white);
  if (!k.near) {
    k.box(f, s0, h, d - t, s1, h + ht, d, k.far ? 1 : 17);
    if (!k.far) { k.use(paint('#77736c')); for (const o of holes) k.rect(f, ...o, d + 0.03); }
    return;
  }
  k.wall(f, s0, h, s1, h + ht - 0.08, d, holes);
  if (!cheap) {
    const back: HeroFrame = { ...frameOn(xz(f, s1, d - t), xz(f, s0, d - t)) };
    k.wall(back, 0, h, s1 - s0, h + ht - 0.08, 0, holes.map(([a, b, cc, e]): Hole => [s1 - cc, b, s1 - a, e]));
  }
  k.use(weathered(M.trim, 0.2));
  if (cheap) k.box(f, s0, h + ht - 0.1, d - t, s1, h + ht, d + 0.05, 49);
  else k.mould(f, s0, s1, [[d, h + ht - 0.12], [d + 0.06, h + ht - 0.09], [d + 0.06, h + ht - 0.02], [d + 0.04, h + ht], [d - t - 0.02, h + ht], [d - t - 0.02, h + ht - 0.08], [d - t, h + ht - 0.08]]);
  const X = k.mod('xcell', (q) => {
    q.use(M.trim); const r = 0.22;
    q.bar(LOCAL, -r, -r, r, r, 0.075, -0.05, 0.04); q.bar(LOCAL, -r, r, r, -r, 0.075, -0.05, 0.035);
    q.quadT(q.p(LOCAL, -r - 0.025, -r + 0.025, -0.05), q.p(LOCAL, -r + 0.025, -r - 0.025, -0.05), q.p(LOCAL, r + 0.025, r - 0.025, -0.05), q.p(LOCAL, r - 0.025, r + 0.025, -0.05), [0, 0, -1]);
    q.quadT(q.p(LOCAL, r - 0.025, -r - 0.025, -0.05), q.p(LOCAL, r + 0.025, -r + 0.025, -0.05), q.p(LOCAL, -r + 0.025, r + 0.025, -0.05), q.p(LOCAL, -r - 0.025, r - 0.025, -0.05), [0, 0, -1]);
  });
  panels.forEach(([m, n], i) => {
    const o = holes[i], cw = (o[2] - o[0]) / n;
    k.use(sunk(M.white, 0.7)); k.reveal(f, ...o, d - t, d);
    if (cheap) { k.use(paint('#4a4642', { ao: 0.6 })); k.rect(f, ...o, d - t); }
    k.use(M.white);
    for (let j = 0; j < n; j++) {
      k.put(X, f, o[0] + cw * (j + 0.5), y0 + c / 2, d - 0.07);
      if (j) k.box(f, o[0] + cw * j - 0.03, o[1], d - t + 0.02, o[0] + cw * j + 0.03, o[3], d - 0.02, 15);
    }
  });
}

export const arc = (c: number, y: number, r: number, n: number, a0 = 0, a1 = Math.PI): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [c + Math.cos(a) * r, y + Math.sin(a) * r]; });
export const disc = (c: number, y: number, r: number, n = 12): P2[] => arc(c, y, r, n, 0, Math.PI * 2).slice(0, n);

export function band(k: Kit, f: HeroFrame, c: number, y: number, r0: number, r1: number, d0: number, d1: number, n = 10) {
  const A = arc(c, y, r0, n), B = arc(c, y, r1, n);
  for (let i = 0; i < n; i++) {
    k.quad(k.p(f, ...A[i], d1), k.p(f, ...B[i], d1), k.p(f, ...B[i + 1], d1), k.p(f, ...A[i + 1], d1));
    if (d1 - d0 < 1e-3) continue;
    const ms = (B[i][0] + B[i + 1][0]) / 2 - c, mh = (B[i][1] + B[i + 1][1]) / 2 - y;
    k.quadT(k.p(f, ...B[i], d0), k.p(f, ...B[i + 1], d0), k.p(f, ...B[i + 1], d1), k.p(f, ...B[i], d1), [f.t[0] * ms, mh, f.t[1] * ms]);
    k.quadT(k.p(f, ...A[i], d0), k.p(f, ...A[i + 1], d0), k.p(f, ...A[i + 1], d1), k.p(f, ...A[i], d1), [-f.t[0] * ms, -mh, -f.t[1] * ms]);
  }
}

/** Round-headed French window. h1 is the crown. */
export function arched(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, o: Win) {
  const r = (s1 - s0) / 2, c = s0 + r, y = h1 - r, d = o.d ?? 0, g = d - (o.depth ?? 0.32);
  win(k, f, [s0, h0, s1, y], { cols: 3, rows: 3, ...o, depth: d - g });
  if (k.far) return;
  if (!k.near) { k.use(M.white); k.reveal(f, s0, y, s1, h1, g, d); k.pane(f, s0, y, s1, h1, g, o.win); return; }
  k.use(o.wall ?? M.white);
  k.fill(f, [[s0, y], ...arc(c, y, r, 10, Math.PI, 0).slice(1, -1), [s1, y], [s1, h1], [s0, h1]], d);
  k.use(sunk(o.wall ?? M.white, 0.75));
  const A = arc(c, y, r, 10);
  for (let i = 0; i < 10; i++) {
    const ms = c - (A[i][0] + A[i + 1][0]) / 2, mh = y - (A[i][1] + A[i + 1][1]) / 2;
    k.quadT(k.p(f, ...A[i], g), k.p(f, ...A[i + 1], g), k.p(f, ...A[i + 1], d), k.p(f, ...A[i], d), [f.t[0] * ms, mh, f.t[1] * ms]);
  }
  k.pane(f, s0, y, s1, h1, g, { ...o.win, blind: 0 });
  k.use(M.frame);
  for (const q of [-1, 1]) k.bar(f, c + (q * r) / 3, y, c + (q * r) / 3, y + r * 0.93, 0.07, g, g + 0.055);
  band(k, f, c, y, r - 0.07, r, g, g + 0.06);
  k.use(M.trim);
  band(k, f, c, y, r, r + 0.2, d, d + 0.09, 12);
  band(k, f, c, y, r + 0.12, r + 0.24, d + 0.09, d + 0.16, 12);
  for (const s of [s0 - 0.2, s1]) { k.box(f, s, h0, d, s + 0.2, y, d + 0.1, 13); k.box(f, s - 0.04, y - 0.14, d, s + 0.24, y, d + 0.18, 61); }
  k.slab(f, [[c - 0.1, h1 - 0.05], [c + 0.1, h1 - 0.05], [c + 0.14, h1 + 0.4], [c - 0.14, h1 + 0.4]], d, d + 0.22);
}

/** Flat pilaster with a stepped capital. */
export function pilaster(k: Kit, f: HeroFrame, c: number, w: number, h0: number, h1: number, p = 0.12, cheap = false) {
  if (k.far) return;
  k.use(M.trim);
  if (!k.near || cheap) { k.box(f, c - w / 2, h0, 0, c + w / 2, h1, p, 13); if (k.near) k.box(f, c - w / 2 - 0.07, h1 - 0.2, 0, c + w / 2 + 0.07, h1, p + 0.07, 61); return; }
  k.bevel(f, c - w / 2, h0, 0, c + w / 2, h1 - 0.3, p, 0.03, 13);
  k.box(f, c - w / 2 - 0.03, h1 - 0.3, 0, c + w / 2 + 0.03, h1 - 0.2, p + 0.03, 45);
  k.box(f, c - w / 2 - 0.06, h1 - 0.2, 0, c + w / 2 + 0.06, h1 - 0.1, p + 0.06, 45);
  k.box(f, c - w / 2 - 0.1, h1 - 0.1, 0, c + w / 2 + 0.1, h1, p + 0.1, 61);
}

/** Prism whose section [d, h] is swept along s. */
export function sweep(k: Kit, f: HeroFrame, s0: number, s1: number, prof: P2[], caps = true) {
  let cd = 0, ch = 0; for (const [d, h] of prof) { cd += d / prof.length; ch += h / prof.length; }
  for (let i = 0; i < prof.length; i++) {
    const a = prof[i], b = prof[(i + 1) % prof.length], md = (a[0] + b[0]) / 2 - cd, mh = (a[1] + b[1]) / 2 - ch;
    k.quadT(k.p(f, s0, a[1], a[0]), k.p(f, s1, a[1], a[0]), k.p(f, s1, b[1], b[0]), k.p(f, s0, b[1], b[0]), [f.n[0] * md, mh, f.n[1] * md]);
  }
  if (caps && !k.far) for (const [s, sg] of [[s0, -1], [s1, 1]]) k.polyT(prof.map(([d, h]) => k.p(f, s, h, d)), [f.t[0] * sg, 0, f.t[1] * sg]);
}

/** Up-and-down wall light on the brick piers. */
export function updown(k: Kit, f: HeroFrame, s: number, h: number, power = 1.3) {
  if (!k.near) return;
  const m = k.mod('updown', (q) => {
    q.use(M.iron); q.box(LOCAL, -0.05, -0.13, 0, 0.05, 0.13, 0.12, 13);
    q.use(lamp(C.warm, 1.4)); q.floor(LOCAL, -0.045, 0.02, 0.045, 0.11, 0.13); q.floor(LOCAL, -0.045, 0.02, 0.045, 0.11, -0.13, true);
  });
  k.put(m, f, s, h, 0);
  for (const sg of [1, -1]) k.light(k.p(f, s, h + sg * 0.1, 0.6), '#ffb880', power, 4.0, [-f.n[0] * 0.4, sg, -f.n[1] * 0.4], 0.5);
}

/** Round plaque carrying a square atlas region. */
export function plaque(k: Kit, f: HeroFrame, c: number, y: number, r: number, d: number, name: string, glow = 0, ry = r) {
  const n = k.near ? 20 : 8, P = disc(0, 0, 1, n), idx: number[] = [];
  for (let i = 1; i + 1 < n; i++) idx.push(0, i, i + 1);
  k.use(art(name, glow, { rough: 0.45 }));
  k.m.raw(P.map(([s, h]) => k.p(f, c + s * r, y + h * ry, d)), P.map(() => out(f)), P.map(([s, h]): P2 => [0.5 + s / 2, 0.5 + h / 2]), idx);
}

export function pipe(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, m: HeroSurface = M.gutter, d = 0.16) {
  if (!k.near) return;
  k.use(m); k.post(f, s, d, 0.07, h0, h1, 8, 0.07, false);
  for (let h = h0 + 1.2; h < h1 - 0.4; h += 2.4) k.box(f, s - 0.09, h, 0, s + 0.09, h + 0.07, d + 0.08, 61);
  // Hopper head.
  sweep(k, f, s - 0.2, s + 0.2, [[0, h1 - 0.35], [d + 0.08, h1 - 0.35], [d + 0.26, h1 - 0.1], [d + 0.26, h1 + 0.08], [0, h1 + 0.08]]);
}

export const tinted = (m: HeroSurface, c: Hex, t: number): HeroSurface => ({ ...m, tint: mixHex(m.tint!, c, t) });
