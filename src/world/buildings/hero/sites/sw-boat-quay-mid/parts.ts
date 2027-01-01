// Facade parts: windows, shutters, arches, awnings, signs and small fittings.
import { mixHex, Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn, LOCAL } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import type { Hole, Kit } from './kit';
import type { P2 } from './lot';
import { art, boards, cladding, cloth, lamp, M, paint, S, weathered } from './look';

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
  return { room, lit, kelvin: r.pick([2700, 3000, 3200, 3500, 4000]), blind: +r.range(0.1, 0.7).toFixed(2), seed: r.int(1, 9000), reflect: +r.range(0.4, 0.6).toFixed(2), depth: 5, ...o };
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
  /** Fine glazing divisions drawn by the shader, which filters them with distance. */
  bars?: [number, number];
}

/** Run-off marks hanging from h. Nested faint layers keep the edges soft. */
export function drip(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, len: number, d: number, wall: HeroSurface, n = 3, amt = 1) {
  if (!k.near || !wall.tint || len < 0.25) return;
  const r = new Rng(Math.round(s0 * 97 + h * 31 + f.o[0] * 7 + f.o[1] * 3) >>> 0);
  const nrmv: Vec3 = [f.n[0], 0, f.n[1]];
  const layers: [number, number, number][] = [[1, 1, 0.975], [0.62, 0.7, 0.955], [0.32, 0.42, 0.935]];
  const marks = Array.from({ length: n }, (_, i) => {
    const c = i === 0 ? s0 + 0.1 : i === 1 ? s1 - 0.1 : r.range(s0 + 0.15, s1 - 0.15);
    return [c, r.range(0.1, 0.22), len * r.range(0.45, 1)];
  });
  layers.forEach(([kw, kl, sh], li) => {
    k.use({ ...wall, tint: mixHex(shadeHex(wall.tint!, 1 - (1 - sh) * amt), '#6a6258', 0.02 * (li + 1) * amt), wear: Math.min(1, (wall.wear ?? 0.2) + 0.3) });
    const pos: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], z = d + 0.004 + li * 0.003;
    for (const [c, w, l] of marks) {
      const a = w * kw, L = l * kl, o = pos.length;
      for (const [x, y] of [[c - a * 0.15, h - L], [c + a * 0.15, h - L], [c + a * 0.7, h - L * 0.45], [c + a, h], [c - a, h], [c - a * 0.7, h - L * 0.45]]) { pos.push(k.p(f, x, y, z)); uv.push([x, y + k.g]); }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 3, o + 4, o, o + 4, o + 5);
    }
    k.m.raw(pos, pos.map(() => nrmv), uv, idx);
  });
}

/** Louvred leaf lying in the facade plane, with a solid lower panel. */
export function leaf(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, m: HeroSurface) {
  k.use(m);
  if (!k.near) { k.rect(f, s0, h0, s1, h1, d + 0.02); return; }
  const st = 0.08, mid = h0 + (h1 - h0) * 0.3;
  k.use({ ...m, mat: 'louvre', scale: 0.6, ao: 0.9 }); k.rect(f, s0 + st, mid, s1 - st, h1 - st, d + 0.015);
  k.use(boards(m)); k.rect(f, s0 + st, h0 + st, s1 - st, mid, d + 0.02);
  k.use(m);
  k.box(f, s0, h0, d, s0 + st, h1, d + 0.05, 13); k.box(f, s1 - st, h0, d, s1, h1, d + 0.05, 13);
  for (const h of [h0, mid - st / 2, h1 - st]) k.box(f, s0 + st, h, d, s1 - st, h + st, d + 0.05, 49);
}

/** Window in an opening already cut from the wall. */
export function win(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, o: Win) {
  const d = o.d ?? 0, dep = o.depth ?? 0.22, g = d - dep, w = s1 - s0;
  const cols = o.cols ?? 2, rows = o.rows ?? 1, fr = o.frame ?? M.dark;
  if (!k.near) {
    const y0 = h0 + (o.panel ?? 0);
    if (o.shut) { k.use(o.shut); k.rect(f, s0, h0, s1, h1, d + 0.04); } else k.pane(f, s0, y0, s1, h1, d + 0.04, { ...o.win, bars: o.bars ?? [cols, Math.max(rows, o.transom ? 2 : 1)], frameColor: fr.tint && mixHex(fr.tint, '#3a3a3a', 0.55) });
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
    k.pane(f, s0, y0, s1, h1, g, o.bars ? { ...o.win, bars: o.bars, frameColor: fr.tint && mixHex(fr.tint, '#4a4846', 0.35) } : o.win);
    k.use(fr);
    if (o.panel) {
      k.use(boards(fr)); k.rect(f, s0, h0, s1, y0, g + 0.02); k.use(fr);
      for (let i = 0; i < cols; i++) { const a = s0 + (w * i) / cols; k.box(f, a + 0.1, h0 + 0.12, g + 0.02, a + w / cols - 0.1, y0 - 0.12, g + 0.05, 61); }
    }
    const t = 0.065, e = g + 0.06;
    k.box(f, s0, h0, g, s0 + t, h1, e, 9); k.box(f, s1 - t, h0, g, s1, h1, e, 5);
    k.box(f, s0 + t, y0, g, s1 - t, y0 + t, e, 17); k.box(f, s0 + t, h1 - t, g, s1 - t, h1, e, 33);
    for (let i = 1; i < cols; i++) k.bar(f, s0 + (w * i) / cols, h0 + t, s0 + (w * i) / cols, h1 - t, 0.065, g, e);
    for (let i = 1; i < rows; i++) k.bar(f, s0 + t, y0 + (hh * i) / rows, s1 - t, y0 + (hh * i) / rows, 0.07, g, e - 0.005);
    if (o.transom) k.bar(f, s0 + t, h1 - o.transom, s1 - t, h1 - o.transom, 0.075, g, e - 0.005);
  }
  if (o.open) {
    const y0 = h0 + (o.panel ?? 0), lw = w / 2;
    if (o.swing) for (const dir of [-1, 1]) {
      const hs = dir < 0 ? s0 : s1, es = hs + dir * Math.cos(o.swing) * lw, ed = d + 0.03 + Math.sin(o.swing) * lw;
      const P = (s: number, q: number): [number, number] => [f.o[0] + f.t[0] * s + f.n[0] * q, f.o[1] + f.t[1] * s + f.n[1] * q];
      const A = P(hs, d + 0.03), B = P(es, ed), g1 = dir < 0 ? frameOn(B, A) : frameOn(A, B);
      leaf(k, g1, 0, y0, lw, h1, 0, o.open);
      k.use(o.open); k.box(g1, 0, y0, -0.03, lw, h1, 0, 30);
    } else { leaf(k, f, s0 - lw - 0.02, y0, s0 - 0.02, h1, d + 0.01, o.open); leaf(k, f, s1 + 0.02, y0, s1 + lw + 0.02, h1, d + 0.01, o.open); }
  }
  if (o.sill !== null) {
    // Run-off staining below the sill.
    if (o.wall && o.foot !== undefined && h0 - o.foot > 0.4) drip(k, f, s0, s1, h0 - 0.1, Math.min(1.1, h0 - o.foot - 0.12), d, o.wall, w > 2 ? 5 : 3);
    const sm = o.sill ?? M.trim;
    k.use(sm); k.mould(f, s0 - 0.1, s1 + 0.1, [[d, h0 - 0.14], [d + 0.1, h0 - 0.12], [d + 0.13, h0 - 0.09], [d + 0.13, h0 - 0.03], [d + 0.1, h0]]);
    k.use(weathered(sm, 0.5)); k.floor(f, s0 - 0.1, d, s1 + 0.1, d + 0.1, h0);
  }
  if (o.head) { k.use(o.head); k.mould(f, s0 - 0.12, s1 + 0.12, [[d, h1], [d + 0.07, h1], [d + 0.07, h1 + 0.1], [d + 0.14, h1 + 0.15], [d + 0.14, h1 + 0.23], [d, h1 + 0.27]]); }
  if (o.rail) balustrade(k, f, s0, s1, h0, 0.85, d - 0.06, o.rail);
}

/** Wall with a set of windows. */
export function facade(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, wall: HeroSurface, wins: [Hole, Win][], d = 0, extra: Hole[] = [], step = 0) {
  const holes = k.near ? [...wins.map((w) => w[0]), ...extra] : [];
  const foot = h0;
  k.use(wall);
  k.wall(f, s0, foot, s1, h1, d, holes, step);
  for (const [o, w] of wins) {
    const below = Math.max(foot, ...wins.filter(([q]) => q[3] <= o[1] && q[0] < o[2] && q[2] > o[0]).map(([q]) => q[3] + 0.2));
    win(k, f, o, { d, wall, foot: below, ...w });
  }
}

/** Masonry balustrade with turned balusters. */
export function balustrade(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, ht: number, d: number, m: HeroSurface, gap = 0.26) {
  k.use(m);
  if (!k.near) { if (!k.far) k.box(f, s0, h, d - 0.1, s1, h + ht, d + 0.08, 17); return; }
  k.box(f, s0, h, d - 0.1, s1, h + 0.18, d + 0.07, 19);
  k.mould(f, s0, s1, [[d - 0.1, h + ht - 0.16], [d + 0.08, h + ht - 0.16], [d + 0.1, h + ht - 0.13], [d + 0.1, h + ht - 0.04], [d + 0.07, h + ht], [d - 0.12, h + ht], [d - 0.12, h + ht - 0.16], [d - 0.1, h + ht - 0.16]]);
  const n = Math.max(2, Math.round((s1 - s0) / gap)), L = ht - 0.34;
  const bal = k.mod(`bal${m.tint}${L.toFixed(2)}`, (q) => { q.use(m); q.turn(0, 0, [[0.06, 0], [0.075, L * 0.3], [0.035, L * 0.75], [0.055, L]], 6); });
  for (let i = 0; i < n; i++) k.place(bal, f, s0 + ((s1 - s0) * (i + 0.5)) / n, h + 0.18, d - 0.01);
}

export function cornice(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, m: HeroSurface = M.trim, p = 0.26, d = 0) {
  k.use(m);
  if (k.far) return;
  if (!k.near) { k.box(f, s0, h, d, s1, h + 0.3, d + p, 49); return; }
  k.mould(f, s0, s1, [[d, h], [d + p * 0.3, h + 0.02], [d + p * 0.4, h + 0.1], [d + p * 0.85, h + 0.2], [d + p, h + 0.24], [d + p, h + 0.36], [d + p * 0.9, h + 0.4]]);
  k.use(weathered(m, 0.5)); k.quad(k.p(f, s0, h + 0.4, d + p * 0.9), k.p(f, s1, h + 0.4, d + p * 0.9), k.p(f, s1, h + 0.44, d), k.p(f, s0, h + 0.44, d));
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
  // The glazing continues up behind the spandrel so the fanlight shares the room.
  k.pane(f, s0, y, s1, h1, g, { ...o.win, blind: 0 });
  k.use(o.frame ?? tr);
  k.box(f, s0, y - 0.04, g, s1, y + 0.04, g + 0.07, 49);
  band(k, f, c, y, r - 0.065, r, g, g + 0.06);
  for (let i = 1; i < 4; i++) { const a = (Math.PI * i) / 4; k.bar(f, c, y + 0.03, c + Math.cos(a) * (r - 0.04), y + Math.sin(a) * (r - 0.04), 0.05, g, g + 0.05); }
  k.use(tr);
  band(k, f, c, y, r, r + 0.12, d, d + 0.06, 12);
  band(k, f, c, y, r + 0.08, r + 0.14, d + 0.06, d + 0.1, 12);
  k.slab(f, [[c - 0.06, h1 - 0.02], [c + 0.06, h1 - 0.02], [c + 0.08, h1 + 0.2], [c - 0.08, h1 + 0.2]], d, d + 0.13);
  for (const s of [s0 - 0.07, s1 + 0.07]) {
    k.post(f, s, d + 0.03, 0.055, h0 + 0.14, y - 0.1, 8, 0.05, false);
    k.box(f, s - 0.09, y - 0.1, d, s + 0.09, y + 0.01, d + 0.12, 61);
    k.box(f, s - 0.08, h0, d, s + 0.08, h0 + 0.14, d + 0.11);
  }
}

/** Pilaster with plinth and capital. */
export function pilaster(k: Kit, f: HeroFrame, c: number, w: number, h0: number, h1: number, m: HeroSurface = M.trim, p = 0.14, fancy = false) {
  if (k.far) return;
  k.use(m);
  w *= 0.72; p *= 0.7;
  k.bevel(f, c - w / 2, h0, 0, c + w / 2, h1, p, 0.03, 13);
  if (!k.near) return;
  k.use(weathered(m, 0.3)); k.bevel(f, c - w / 2 - 0.03, h0, 0, c + w / 2 + 0.03, h0 + 0.26, p + 0.04, 0.02);
  k.use(m);
  k.box(f, c - w / 2 - 0.05, h1 - 0.12, 0, c + w / 2 + 0.05, h1, p + 0.06, 61);
  k.box(f, c - w / 2 - 0.02, h1 - 0.22, 0, c + w / 2 + 0.02, h1 - 0.12, p + 0.03, 45);
  if (fancy) {
    k.box(f, c - w / 2 - 0.01, h1 - 0.5, 0, c + w / 2 + 0.01, h1 - 0.22, p + 0.015, 45);
    for (const o of [-1, 1]) k.blob(k.p(f, c + o * w * 0.42, h1 - 0.29, p + 0.02), 0.06, 0.06, 0.06, 8);
    k.blob(k.p(f, c, h1 - 0.37, p + 0.02), 0.06, 0.09, 0.06, 8);
  }
}

/** Sloped canvas awning from (d0, h0) out to (d0 + proj, h1), sagging between its seams. */
export function awning(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, proj: number, col: Hex, o: { d0?: number; val?: number; cheeks?: boolean; arms?: boolean; scallop?: boolean } = {}) {
  const d0 = o.d0 ?? 0, d1 = d0 + proj, val = o.val ?? 0.22, up: Vec3 = [f.n[0], 2, f.n[1]];
  k.use(cloth(col));
  if (!k.near) {
    k.sheet(f, [s0, h1, d1], [s1, h1, d1], [s1, h0, d0], [s0, h0, d0], up);
    if (val > 0) k.sheet(f, [s0, h1 - val, d1], [s1, h1 - val, d1], [s1, h1, d1], [s0, h1, d1], out(f));
  } else {
    const n = Math.max(2, Math.round((s1 - s0) / 1.1)), r = new Rng(Math.round(h0 * 100 + s1 * 10));
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, sag = r.range(0.04, 0.08);
      k.use(cloth(shadeHex(col, [1, 0.97, 1.03][i % 3]), [0.35, 0.5, 0.42][i % 3]));
      const G: Vec3[][] = [];
      for (let y = 0; y <= 4; y++) {
        const t = y / 4, row: Vec3[] = [];
        for (let x = 0; x <= 4; x++) { const u = x / 4; row.push(k.p(f, a + (b - a) * u, h1 + (h0 - h1) * t - sag * Math.sin(u * Math.PI) * Math.sin(t * Math.PI) - 0.03 * Math.sin(t * Math.PI), d1 + (d0 - d1) * t)); }
        G.push(row);
      }
      k.grid(G, up);
      if (val > 0) {
        const V: Vec3[][] = [[], []];
        for (let x = 0; x <= 6; x++) {
          const u = x / 6, s = a + (b - a) * u, w = 0.015 * Math.sin(u * Math.PI * 2 + i);
          V[0].push(k.p(f, s, h1 - val * (o.scallop ? 0.6 + 0.4 * Math.sin(u * Math.PI) : 1), d1 + w)); V[1].push(k.p(f, s, h1, d1));
        }
        k.grid(V, out(f));
      }
    }
  }
  if (k.far) return;
  k.use(cloth(col));
  if (o.cheeks) for (const [s, dir] of [[s0, -1], [s1, 1]]) {
    const t: Vec3[] = [k.p(f, s, h0, d0), k.p(f, s, h1, d1), k.p(f, s, h1 - val, d1), k.p(f, s, h1 - val, d0)];
    k.polyT(t, [f.t[0] * dir, 0, f.t[1] * dir]); k.polyT(t, [-f.t[0] * dir, 0, -f.t[1] * dir]);
  }
  if (k.near) {
    k.use(M.galv);
    k.stick(f, [s0, h0 - 0.04, d0 + 0.05], [s1, h0 - 0.04, d0 + 0.05], 0.045, 6);
    k.stick(f, [s0, h1 - 0.02, d1 - 0.02], [s1, h1 - 0.02, d1 - 0.02], 0.025, 4);
    if (o.arms !== false) for (const s of [s0 + 0.12, s1 - 0.12]) k.stick(f, [s, h1 - 0.55, d0], [s, h1 - 0.05, d1 - 0.05], 0.025, 4);
  }
}

const GLOW: Record<string, Hex> = { s73: '#ffc040', b73: '#ffc040', s70: '#ffc070', b70: '#ffc890', s69: '#ffc880', s71: '#ffd8b0', hand: '#ffe0d8', b75: '#ffe8e0' };

/** Signboard carrying artwork from the atlas. */
export function signboard(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, name: string, bg: Hex, glow = 1.1, t = 0.1) {
  if (!k.far) { k.use(cladding(bg)); k.box(f, s0, h0, d, s1, h1, d + t, 60); }
  // Emission is partly desaturated, so coloured lettering is warmed back up.
  k.use(art(name, glow, { glowColor: GLOW[name] ?? '#fff0dc' })); k.rect(f, s0, h0, s1, h1, d + t);
}

/** Double-sided blade sign standing out from the wall. */
export function blade(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, len: number, name: string, glow = 1.0, d = 0.25) {
  if (k.far) return;
  k.use(paint('#2a2928')); k.box(f, s - 0.07, h0 - 0.04, d - 0.04, s + 0.07, h1 + 0.04, d + len + 0.04, 63);
  if (k.near) { k.use(M.iron); for (const h of [h0 + 0.15, h1 - 0.2]) k.box(f, s - 0.025, h, 0, s + 0.025, h + 0.05, d, 60); }
  k.use(art(name, glow, { glowColor: GLOW[name] ?? '#fff0dc' }));
  for (const dir of [1, -1]) k.rect(across(f, s + dir * 0.07, d, len, dir), 0, h0, len, h1, 0.01);
}

/** Small warm spotlight on a short arm, throwing a pool up or down the wall. */
export function spot(k: Kit, f: HeroFrame, s: number, h: number, up = true, power = 1.6) {
  if (!k.near) return;
  const sg = up ? 1 : -1;
  const m = k.mod(`spot${sg}`, (q) => {
    q.use(M.iron); q.box(LOCAL, -0.02, -0.02, 0, 0.02, 0.02, 0.22, 60);
    q.rod([0, -0.07 * sg, 0.26], [0, 0.05 * sg, 0.2], 0.05, 6);
    q.use(lamp('#ffd29a', 1.6)); q.cyl(0, 0.2, 0.04, 0.05 * sg - 0.012, 0.05 * sg + 0.012, 6);
  });
  k.place(m, f, s, h, 0);
  k.light(k.p(f, s, h + sg * 0.1, 0.6), '#ffcc90', power, 3.0, [-f.n[0] * 0.7, sg, -f.n[1] * 0.7], 0.6);
}

/** Split-system condenser on angle brackets, with its insulated refrigerant lines. `v` picks one of three casings. */
export function ac(k: Kit, f: HeroFrame, s: number, h: number, wall?: HeroSurface, v = Math.abs(Math.round(s * 3 + h * 5)) % 3, d = 0.12) {
  if (k.far) return;
  const col = (['#cfc8b8', '#c4c2bc', '#d8d4ca'] as Hex[])[v], W = v === 2 ? 0.46 : 0.42, H = v === 2 ? 0.82 : 0.62, D = 0.32;
  if (!k.near) { k.use(paint(col)); k.box(f, s - W, h, d, s + W, h + H, d + D, 17); return; }
  if (wall) drip(k, f, s - 0.35, s + 0.35, h, 1.2, 0, wall, 3, 1.4);
  const m = k.mod(`ac${v}`, (q) => {
    const L = LOCAL, z = d + D, cx = -0.1, cy = H / 2, R = Math.min(0.25, H * 0.4);
    q.use(paint(col, { wear: 0.4 + v * 0.1, rough: 0.6 }));
    q.bevel(L, -W, 0, d, W, H, z, 0.03, 61); q.box(L, -W, 0, d, W, H, z, 2);
    q.use(art(`ac${v}`, 0, { rough: 0.6 })); q.rect(L, -W + 0.03, 0.01, W - 0.03, H - 0.01, z + 0.006);
    // Coil fins on the left flank.
    q.use({ ...S('louvre', '#4e4c48', { scale: 0.4, wear: 0.5 }) }); q.side(L, -W - 0.005, d + 0.04, z - 0.05, 0.05, H - 0.05, -1);
    // Raised shroud around the fan.
    q.use(paint(shadeHex(col, 0.92), { wear: 0.5 }));
    band(q, L, cx, cy, R, R + 0.03, z + 0.02, z + 0.02, 12, 0, Math.PI * 2);
    q.use(paint('#b8b4aa')); q.box(L, W, 0.08, d + 0.04, W + 0.07, 0.3, d + 0.2, 57);
    // Angle-iron brackets with diagonal stays.
    q.use(paint('#6e6a64', { metal: 0.3, wear: 0.6 }));
    for (const o of [-0.3, 0.3]) {
      q.box(L, o - 0.02, -0.04, 0, o + 0.02, 0, z + 0.04, 60);
      q.box(L, o - 0.02, -0.4, 0, o + 0.02, 0.05, 0.03, 13);
      q.stick(L, [o, -0.36, 0.02], [o, -0.03, z - 0.04], 0.018, 4);
    }
    // Insulated lines and a drain hose.
    q.use(paint(v === 1 ? '#b8b4ac' : '#2e2e2e', { rough: 0.85 }));
    for (const [y, o] of [[0.14, 0], [0.24, 0.07]]) {
      q.stick(L, [W + 0.05, y, d + 0.12], [W + 0.2 + o, y, d + 0.06], 0.028, 5);
      q.stick(L, [W + 0.2 + o, y, d + 0.06], [W + 0.26 + o, y - 0.3, 0.04], 0.028, 5);
    }
    q.use(paint('#d0ccc4')); q.stick(L, [-W + 0.1, 0, d + 0.1], [-W + 0.12, -0.5, 0.03], 0.014, 4);
  });
  k.place(m, f, s, h, 0);
}

/** Round plaque carrying a square atlas region. */
export function plaque(k: Kit, f: HeroFrame, c: number, y: number, r: number, d: number, name: string, glow: number) {
  const n = k.near ? 24 : 10, P = disc(c, y, r, n), idx: number[] = [];
  for (let i = 1; i + 1 < n; i++) idx.push(0, i, i + 1);
  k.use(art(name, glow));
  k.m.raw(P.map(([s, h]) => k.p(f, s, h, d)), P.map(() => out(f)), P.map(([s, h]): Vec2 => [0.5 + (s - c) / (2 * r), 0.5 + (h - y) / (2 * r)]), idx);
}

/** Wall lantern. */
export function sconce(k: Kit, f: HeroFrame, s: number, h: number) {
  if (!k.near) return;
  const m = k.mod('sconce', (q) => {
    q.use(M.iron); q.box(LOCAL, -0.05, -0.12, 0, 0.05, 0.12, 0.03, 61); q.box(LOCAL, -0.015, 0, 0.03, 0.015, 0.03, 0.16, 60);
    q.turn(0, 0.2, [[0.1, 0.1], [0.001, 0.2]], 6); q.cyl(0, 0.2, 0.05, -0.16, -0.12, 6);
    q.use(lamp('#ffd29a', 1.2, '#d8d0c0')); q.cyl(0, 0.2, 0.05, -0.12, 0.1, 6, 0.08, false);
  });
  k.place(m, f, s, h, 0);
  k.light(k.p(f, s, h, 0.5), '#ffcc90', 0.7, 1.8);
}

export const disc = (c: number, y: number, r: number, n = 12): P2[] => arc(c, y, r, n, 0, Math.PI * 2).slice(0, n);

export function pipe(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, m: HeroSurface = M.gutter, d = 0.1, r = 0.06) {
  if (!k.near) return;
  k.use(m); k.post(f, s, d, r, h0, h1, 8, r, false);
  for (let h = h0 + 1; h < h1 - 0.3; h += 2.2) k.box(f, s - r - 0.015, h, 0, s + r + 0.015, h + 0.06, d + r + 0.012, 61);
}

/** Pipe run through [s, h, d] points. */
export function run(k: Kit, f: HeroFrame, pts: [number, number, number][], r: number, m: HeroSurface, seg = 6) {
  if (!k.near) return;
  k.use(m);
  for (let i = 0; i + 1 < pts.length; i++) {
    k.stick(f, pts[i], pts[i + 1], r, seg);
    if (i) k.blob(k.p(f, ...pts[i]), r * 1.15, r * 1.15, r * 1.15, 6);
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
  if (k.near) { k.use(M.trim); for (let i = 0; i + 1 < pts.length; i++) k.bar(f, pts[i][0], pts[i][1] - 0.08, pts[i + 1][0], pts[i + 1][1] - 0.08, 0.14, 0.02, 0.08); }
}
