// Curved sweeps, windows and fittings of Fairfield Methodist Church.
import { Rng } from '../../../core/geom';
import { estimateAspect, WIDE } from '../../../text/measure';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn, LOCAL } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { Hole, Kit } from './kit';
import { C, lamp, M, paint, S, sunk } from './look';

export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const xz = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
/** Frame perpendicular to f at s, covering d..d+len; faces +s when dir > 0. */
export const across = (f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame =>
  dir > 0 ? frameOn(xz(f, s, d + len), xz(f, s, d)) : frameOn(xz(f, s, d), xz(f, s, d + len));
export const back = (f: HeroFrame, d = 0): HeroFrame => frameOn(xz(f, f.len, d), xz(f, 0, d));

/** A polyline running left to right seen from outside. */
export class Path {
  p: Vec2[]; n: Vec2[]; at: number[]; len: number;
  constructor(p: Vec2[]) {
    this.p = p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 1e-3);
    const seg = this.p.slice(1).map((q, i) => frameOn(this.p[i], q));
    this.at = [0]; for (const f of seg) this.at.push(this.at[this.at.length - 1] + f.len);
    this.len = this.at[this.at.length - 1];
    this.n = this.p.map((_, i) => {
      const a = seg[Math.max(i - 1, 0)].n, b = seg[Math.min(i, seg.length - 1)].n, x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z);
      return [x / l, z / l] as Vec2;
    });
  }
  /** Outline pushed `o` outward. */
  off(o: number): Vec2[] { return this.p.map((q, i) => [q[0] + this.n[i][0] * o, q[1] + this.n[i][1] * o]); }
  /** Point and outward normal at distance s. */
  on(s: number, o = 0): { p: Vec2; n: Vec2 } {
    let i = 0; while (i < this.p.length - 2 && this.at[i + 1] < s) i++;
    const t = (s - this.at[i]) / (this.at[i + 1] - this.at[i]), a = this.p[i], b = this.p[i + 1], m = this.n[i], q = this.n[i + 1];
    let x = m[0] + (q[0] - m[0]) * t, z = m[1] + (q[1] - m[1]) * t; const l = Math.hypot(x, z); x /= l; z /= l;
    return { p: [a[0] + (b[0] - a[0]) * t + x * o, a[1] + (b[1] - a[1]) * t + z * o], n: [x, z] };
  }
  /** Chord frame between two stations. */
  chord(s0: number, s1: number, o = 0): HeroFrame { return frameOn(this.on(s0, o).p, this.on(s1, o).p); }
  /** Tangent frame centred on station s, `w` wide. */
  tan(s: number, o = 0, w = 1): HeroFrame {
    const { p, n } = this.on(s, o), t: Vec2 = [n[1], -n[0]];
    return { o: [p[0] - (t[0] * w) / 2, p[1] - (t[1] * w) / 2], t, n, len: w };
  }
  /** The stretch between two stations. */
  cut(s0: number, s1: number): Path { return new Path([this.on(s0).p, ...this.p.filter((_, i) => this.at[i] > s0 + 0.05 && this.at[i] < s1 - 0.05), this.on(s1).p]); }
  /** Resample into `n` equal steps. */
  even(n: number): Path { return new Path(Array.from({ length: n + 1 }, (_, i) => this.on((this.len * i) / n).p)); }
}

/** Sweep a [d, h] profile, bottom to top, along a path with smooth shading. */
export function sweep(k: Kit, P: Path, prof: [number, number][], caps = true, rows = 0) {
  for (let j = 0; j + 1 < prof.length; j++) {
    const [da, ha] = prof[j], [db, hb] = prof[j + 1], l = Math.hypot(db - da, hb - ha);
    if (l < 1e-4) continue;
    const nd = (hb - ha) / l, nh = -(db - da) / l, R = rows && k.near ? Math.max(1, Math.round(l / rows)) : 1;
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], N = P.p.length;
    for (let r = 0; r <= R; r++) for (let i = 0; i < N; i++) {
      const d = da + ((db - da) * r) / R, h = ha + ((hb - ha) * r) / R, [x, z] = P.p[i], [nx, nz] = P.n[i];
      pos.push([x + nx * d, k.g + h, z + nz * d]); nn.push([nx * nd, nh, nz * nd]); uv.push(k.map ? k.map(P.at[i], h) : [P.at[i], k.g + h + d]);
      if (r < R && i < N - 1) { const a = r * N + i; idx.push(a, a + 1, a + N + 1, a, a + N + 1, a + N); }
    }
    k.m.raw(pos, nn, uv, idx);
  }
  if (caps && !k.far && prof.length > 2) for (const [i, sg] of [[0, -1], [P.p.length - 1, 1]]) {
    const [x, z] = P.p[i], [nx, nz] = P.n[i];
    k.polyT(prof.map(([d, h]) => [x + nx * d, k.g + h, z + nz * d] as Vec3), [nz * sg, 0, -nx * sg]);
  }
}
export const skin = (k: Kit, P: Path, h0: number, h1: number, d = 0, rows = 0) => sweep(k, P, [[d, h0], [d, h1]], false, rows);
/** Flat strip between two offsets. */
export const strip = (k: Kit, P: Path, d0: number, d1: number, h: number, down = false) => sweep(k, P, down ? [[d0, h], [d1, h]] : [[d1, h], [d0, h]], false);

let seedN = 1;
export const reseed = () => { seedN = 1; };
export const rnd = () => new Rng(seedN++ * 977 + 58);
/** Blue coated glazing of the drum. Nearly every room is dark at night. */
export function blue(o: Partial<HeroWindow> = {}): HeroWindow {
  const r = rnd();
  return { room: 'office', tint: C.glass, lit: 0, kelvin: 4200, blind: 0, seed: r.int(1, 9000), reflect: 0.9, depth: 6, ...o };
}
export const dimw = (o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'meeting', tint: '#5c6468', lit: 0, kelvin: 4000, blind: 0.3, seed: rnd().int(1, 9000), reflect: 0.4, depth: 5, ...o });

export interface Win { d?: number; depth?: number; cols?: number; rows?: number; win: HeroWindow; wall?: HeroSurface; frame?: HeroSurface; t?: number; curtain?: boolean; cheap?: boolean }

/** Framed window in an opening already cut from the wall. LOD1 keeps the recess for the shadow proxy. */
export function win(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, o: Win) {
  const d = o.d ?? 0, g = d - (o.depth ?? 0.25), w = s1 - s0, cols = o.cols ?? 2, rows = o.rows ?? 2, t = o.t ?? 0.07, fr = o.frame ?? M.frame;
  if (k.far) { if (o.curtain) { k.use(M.curtain); k.rect(f, s0, h0, s1, h1, d + 0.04); } else k.pane(f, s0, h0, s1, h1, d + 0.04, o.win); return; }
  k.use(sunk(o.wall ?? M.cream, 0.75)); k.reveal(f, s0, h0, s1, h1, g, d);
  if (!k.near) {
    if (o.curtain) { k.use(sunk(M.curtain, 0.8)); k.rect(f, s0, h0, s1, h1, g); } else k.pane(f, s0, h0, s1, h1, g, { ...o.win, bars: [cols, rows], frameColor: '#8a8884' });
    return;
  }
  if (o.curtain) {
    // Drawn curtains in soft folds behind clear glass.
    const n = Math.max(4, Math.round(w / 0.16)), G: Vec3[][] = [];
    for (const y of [h0, h1]) G.push(Array.from({ length: n + 1 }, (_, i) => k.p(f, s0 + (w * i) / n, y, g - 0.12 + (i % 2 ? 0.05 : 0))));
    k.use(M.curtain); k.grid(G, out(f), false);
    k.use(M.glass); k.rect(f, s0, h0, s1, h1, g);
  } else k.pane(f, s0, h0, s1, h1, g, o.win);
  k.use(fr);
  const e = g + 0.07;
  if (!o.cheap) {
    k.box(f, s0, h0, g, s0 + t, h1, e, 9); k.box(f, s1 - t, h0, g, s1, h1, e, 5);
    k.box(f, s0 + t, h0, g, s1 - t, h0 + t, e, 17); k.box(f, s0 + t, h1 - t, g, s1 - t, h1, e, 33);
  }
  for (let i = 1; i < cols; i++) k.bar(f, s0 + (w * i) / cols, h0, s0 + (w * i) / cols, h1, t, g, e - 0.005);
  for (let i = 1; i < rows; i++) { const y = h0 + ((h1 - h0) * i) / rows; k.box(f, s0, y - t / 2, g, s1, y + t / 2, e - 0.01, o.cheap ? 33 : 49); }
}

export function facade(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, wall: HeroSurface, wins: [Hole, Win][], d = 0, extra: Hole[] = [], step = 0) {
  k.use(wall); k.wall(f, s0, h0, s1, h1, d, k.far ? [] : [...wins.map((w) => w[0]), ...extra], step);
  for (const [o, w] of wins) win(k, f, o, { d, wall, ...w });
}

/** Breeze-block vent in running bond over a dark void. */
export function breeze(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, d = 0, cheap = false) {
  if (k.far) { k.use(paint('#8a847c')); k.rect(f, s0, h0, s1, h1, d + 0.04); return; }
  const g = d - 0.3, fr = d - 0.06;
  k.use(sunk(M.peach, 0.7)); k.reveal(f, s0, h0, s1, h1, g, d);
  if (!k.near || cheap) {
    k.use({ ...M.block, tint: '#8f8a82', joints: [0.24, 0.2, 0.08, 1] }); k.rect(f, s0, h0, s1, h1, fr);
    if (k.near) { k.use(M.block); for (let s = s0 + 0.3; s < s1 - 0.1; s += 0.3) k.box(f, s - 0.04, h0, fr, s + 0.04, h1, fr + 0.04, 13); }
    return;
  }
  k.use(paint('#4a4540', { ao: 0.7, rough: 0.95 })); k.rect(f, s0, h0, s1, h1, g);
  const nx = Math.round((s1 - s0) / 0.22), ny = Math.round((h1 - h0) / 0.2), cw = (s1 - s0) / nx, ch = (h1 - h0) / ny, v = 0.05, w = 0.03, bk = fr - 0.12;
  k.use(M.block);
  for (let j = 0; j <= ny; j++) { const y = h0 + j * ch; k.box(f, s0, Math.max(h0, y - w), bk, s1, Math.min(h1, y + w), fr, 49); }
  for (let j = 0; j < ny; j++) {
    const y0 = h0 + j * ch + w, y1 = y0 + ch - 2 * w, o = j % 2 ? 0.5 : 0;
    for (let i = 0; i <= nx; i++) {
      const s = s0 + (i + o) * cw;
      if (s > s1 + 0.01) break;
      k.box(f, Math.max(s0, s - v), y0, bk, Math.min(s1, s + v), y1, fr, 13);
    }
    if (o) { k.rect(f, s0, y0, s0 + v, y1, fr); k.rect(f, s1 - v, y0, s1, y1, fr); }
  }
}

/** Prism whose section [d, h] runs along s. */
export function extrude(k: Kit, f: HeroFrame, s0: number, s1: number, prof: [number, number][], caps = true) {
  let cd = 0, ch = 0; for (const [d, h] of prof) { cd += d / prof.length; ch += h / prof.length; }
  for (let i = 0; i < prof.length; i++) {
    const a = prof[i], b = prof[(i + 1) % prof.length], md = (a[0] + b[0]) / 2 - cd, mh = (a[1] + b[1]) / 2 - ch;
    k.quadT(k.p(f, s0, a[1], a[0]), k.p(f, s1, a[1], a[0]), k.p(f, s1, b[1], b[0]), k.p(f, s0, b[1], b[0]), [f.n[0] * md, mh, f.n[1] * md]);
  }
  if (caps && !k.far) for (const [s, sg] of [[s0, -1], [s1, 1]]) k.polyT(prof.map(([d, h]) => k.p(f, s, h, d)), [f.t[0] * sg, 0, f.t[1] * sg]);
}

/** Air-con condenser standing on feet, with a fan grille and lagged pipe. */
export function ac(k: Kit, f: HeroFrame, s: number, h: number, d = 0, wall = false) {
  if (!k.near) return;
  const m = k.mod(wall ? 'acw' : 'ac', (q) => {
    const L = LOCAL, g: Hole = [-0.36, 0.14, 0.12, 0.62];
    q.use(M.ac); q.box(L, -0.42, 0.08, 0.06, 0.42, 0.68, 0.38, 62);
    q.wall(L, -0.42, 0.08, 0.42, 0.68, 0.38, [g]); q.reveal(L, ...g, 0.33, 0.38);
    for (let i = 0; i < 6; i++) q.rect(L, -0.36, 0.18 + i * 0.075, 0.12, 0.2 + i * 0.075, 0.375);
    q.rect(L, -0.13, 0.14, -0.11, 0.62, 0.377);
    q.use(M.void); q.rect(L, ...g, 0.335);
    q.use(M.iron);
    for (const x of [-0.3, 0.3]) {
      q.box(L, x - 0.025, 0, 0.02, x + 0.025, 0.08, 0.42, 61);
      if (wall) q.rod([x, -0.4, 0.01], [x, 0.02, 0.38], 0.018, 3);
    }
    q.use(paint('#d8d6d0', { wear: 0.3 })); q.rod([0.42, 0.25, 0.2], [0.58, 0.25, 0.04], 0.03, 4); q.rod([0.58, 0.25, 0.04], [0.58, 1.2, 0.04], 0.03, 4);
  });
  k.put(m, f, s, h, d);
}

export function contact(k: Kit, f: HeroFrame, s: number, d: number, r: number, h: number) {
  if (!k.near) return;
  k.use({ mat: 'glass-clear', contact: [0.5, 0.4], indoor: 0 }); k.floor(f, s - r, d - r, s + r, d + r, h + 0.012);
}

/** Slim square column with softened edges. */
export function column(k: Kit, f: HeroFrame, s: number, d: number, h0: number, h1: number, w = 0.3) {
  if (k.far) return;
  k.use(M.trim);
  if (!k.near) { k.box(f, s - w / 2, h0, d - w / 2, s + w / 2, h1, d + w / 2, 13); return; }
  k.bevel(f, s - w / 2, h0, d - w / 2, s + w / 2, h1, d + w / 2, 0.03, 13);
  k.box(f, s - w / 2, h0, d - w / 2, s + w / 2, h1, d, 2);
  contact(k, f, s, d, 0.55, h0);
}

/** Fluorescent batten under a soffit. */
export function batten(k: Kit, f: HeroFrame, s: number, h: number, d: number, power = 1.1) {
  if (!k.near) return;
  const m = k.mod('batten', (q) => {
    q.use(M.steel); q.box(LOCAL, -0.65, -0.06, -0.12, 0.65, 0, 0.12, 47);
    q.use(lamp('#f4f6ff', 1.6)); q.floor(LOCAL, -0.6, -0.09, 0.6, 0.09, -0.065, true);
  });
  k.put(m, f, s, h, d);
  if (power) k.light(k.p(f, s, h - 0.25, d), '#eef2ff', power, 7, [0, -1, 0], 1.2);
}

/** Plain service door. */
export function door(k: Kit, f: HeroFrame, o: Hole, wall: HeroSurface = M.peach, m: HeroSurface = { ...M.frame, bounce: 0.6 }) {
  const [s0, h0, s1, h1] = o;
  if (k.far) return;
  k.use(sunk(wall, 0.7)); k.reveal(f, ...o, -0.12, 0);
  k.use(m); k.rect(f, ...o, -0.12);
  if (k.near) { k.use(M.iron); k.box(f, s1 - 0.2, h0 + 1.0, -0.12, s1 - 0.08, h0 + 1.05, -0.06); k.use(M.alu); k.rect(f, s0 + 0.05, h0, s1 - 0.05, h0 + 0.2, -0.115); }
}

/** Square-section strut between two points. */
export function strut(k: Kit, a: Vec3, b: Vec3, r = 0.07) { k.rod(a, b, r, k.near ? 6 : 3); }

export const louvre = (c: Hex = '#8c8a86'): HeroSurface => S('louvre', c, { rough: 0.6, wear: 0.3 });

const face = (font: 'sans' | 'serif' | 'condensed') => (font === 'sans' ? 'bold' : font);
/** One line of lettering centred on s. Returns its width. */
export function text(k: Kit, f: HeroFrame, s: number, h: number, cap: number, d: number, t: string, c: Hex, glow = 0.1, font: 'sans' | 'serif' | 'condensed' = 'sans', wide = false, st = 1) {
  const q = (wide ? WIDE : '') + t, w = cap * 1.05 * estimateAspect(q, undefined, face(font)) * st;
  k.sign(f, s - w / 2, h, s + w / 2, h + cap * 1.08, d, q, c, glow, font, st);
  return w;
}
