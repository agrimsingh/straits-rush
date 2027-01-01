// Facade parts: windows, shutters, arches, awnings, signs and small fittings.
import { Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { ART } from './art';
import type { Hole, Kit } from './kit';
import type { P2 } from './lot';
import { boards, cladding, cloth, dusty, lamp, M, paint, S, vary, weathered } from './look';

export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
const plan = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
/** Frame perpendicular to f at s, starting at depth d and running outward; faces +s when dir > 0. */
export function across(f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame {
  return dir > 0 ? frameOn(plan(f, s, d + len), plan(f, s, d)) : frameOn(plan(f, s, d), plan(f, s, d + len));
}
/** Frame turned by `a` radians about (s, d), with s = 0 at the pivot. */
export function turned(f: HeroFrame, s: number, d: number, a: number): HeroFrame {
  const o = plan(f, s, d), c = Math.cos(a), n = Math.sin(a), t: Vec2 = [f.t[0] * c - f.n[0] * n, f.t[1] * c - f.n[1] * n];
  return frameOn(o, [o[0] + t[0], o[1] + t[1]]);
}

let seedN = 1;
export const reseed = () => { seedN = 1; };
const rngAt = (s: number, h: number) => new Rng(Math.round(s * 131 + h * 977) * 7919 + seedN);

/** Seed that shows variant `v` (0..3) of a room set, following the baker's hash. */
export function variant(v: number, salt = 0): number {
  for (let i = 1 + salt * 17; ; i++) {
    const seed = i * 0.37, sd = Math.abs(Math.floor(seed * 7919) % 9973) + 1, x = Math.sin(sd * 127.1 + 311.7) * 43758.5453, r = x - Math.floor(x);
    if (Math.floor(r * 4) === v) return seed;
  }
}

/** An upper-floor room, usually dark. */
export function room(lit = 0, o: Partial<HeroWindow> = {}): HeroWindow {
  const r = new Rng(seedN++ * 977 + 60), room: HeroRoom = o.room ?? 'home';
  return { room, lit, kelvin: r.pick([2700, 3000, 3200, 3500, 4000]), blind: +r.range(0.05, 0.6).toFixed(2), seed: r.int(1, 9000), reflect: +r.range(0.3, 0.45).toFixed(2), depth: 5, ...o };
}

export interface Win {
  d?: number; depth?: number; frame?: HeroSurface; cols?: number; rows?: number; transom?: number;
  /** Fine glazing bars drawn by the shader, which filters them at distance. */
  fine?: [number, number];
  sill?: HeroSurface | null; head?: HeroSurface; hood?: HeroSurface; win: HeroWindow; wall?: HeroSurface;
  /** Closed louvred shutters fill the opening. */
  shut?: HeroSurface;
  /** Height of a solid panelled lower part of the opening. */
  panel?: number;
  /** Vertical security bars in front of the glass. */
  grille?: HeroSurface;
  /** Lowest height run-off staining may reach. */
  foot?: number;
}

/** Soft run-off marks hanging from a ledge, cut into the wall behind. */
export function streaks(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, len: number, d = 0, amt = 1, pitch = 0.16) { k.stain(f, s0, s1, h, len, d, amt, pitch); }

/** Louvred leaf lying in the facade plane, with a solid lower panel. */
export function leaf(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, m: HeroSurface, pitch = 0.12, lower = 0.28) {
  k.use(m);
  if (!k.near) { k.rect(f, s0, h0, s1, h1, d + 0.02); return; }
  const st = 0.07, y = h0 + (h1 - h0) * lower;
  k.use({ ...m, ao: 0.6 }); k.rect(f, s0, h0, s1, h1, d);
  k.use(m);
  k.box(f, s0, h0, d, s0 + st, h1, d + 0.05, 13); k.box(f, s1 - st, h0, d, s1, h1, d + 0.05, 13);
  for (const h of [h0, y, (y + h1) / 2, h1 - st]) k.box(f, s0 + st, h, d, s1 - st, h + st, d + 0.05, 49);
  k.box(f, s0 + st, h0 + st, d, s1 - st, y, d + 0.025, 1);
  if (y - h0 > 0.35) k.soft(f, s0 + st + 0.06, h0 + st + 0.06, d + 0.025, s1 - st - 0.06, y - 0.06, d + 0.045, 0.02, 1);
  for (let h = y + st; h < h1 - st - pitch * 0.5; h += pitch) {
    if (Math.abs(h + pitch / 2 - ((y + h1) / 2 + st / 2)) < st) continue;
    k.quad(k.p(f, s0 + st, h, d + 0.045), k.p(f, s1 - st, h, d + 0.045), k.p(f, s1 - st, h + pitch, d + 0.008), k.p(f, s0 + st, h + pitch, d + 0.008));
  }
}

/** Ledge with a chamfered nose and dust on top. */
export function ledge(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d0: number, d1: number, m: HeroSurface) {
  k.use(m);
  if (!k.near) { if (!k.far) k.box(f, s0, h0, d0, s1, h1, d1, 49); return; }
  k.soft(f, s0, h0, d0, s1, h1, d1, 0.025, 45);
  k.use(dusty(m)); k.floor(f, s0, d0, s1, d1 - 0.025, h1);
}

/** Window in an opening already cut from the wall. */
export function win(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, o: Win) {
  const d = o.d ?? 0, dep = o.depth ?? 0.24, g = d - dep, w = s1 - s0;
  const cols = o.cols ?? 2, rows = o.rows ?? 1, fr = o.frame ?? M.dark, fc = fr.tint ?? '#34322f';
  const y0 = h0 + (o.panel ?? 0), hh = h1 - y0;
  if (!k.near) {
    if (o.shut) { k.use(o.shut); k.rect(f, s0, h0, s1, h1, d + 0.04); } else if (isDim(o.win)) { k.use(RECESS); k.rect(f, s0, y0, s1, h1, d + 0.04); } else k.pane(f, s0, y0, s1, h1, d + 0.04, { ...o.win, bars: o.fine ?? [cols, Math.max(rows, o.transom ? 2 : 1)], frameColor: fc });
    if (o.panel && !k.far) { k.use(fr); k.rect(f, s0, h0, s1, y0, d + 0.04); }
    if (o.hood && !k.far) ledge(k, f, s0 - 0.15, s1 + 0.15, h1 + 0.12, h1 + 0.24, d, d + 0.4, o.hood);
    return;
  }
  k.use(o.wall ?? M.white); k.reveal(f, s0, h0, s1, h1, g, d);
  if (o.shut) {
    const n = Math.max(1, cols);
    for (let i = 0; i < n; i++) leaf(k, f, s0 + (w * i) / n, h0, s0 + (w * (i + 1)) / n, h1, g + 0.04, o.shut);
  } else {
    if (isDim(o.win)) { k.use(RECESS); k.rect(f, s0, y0, s1, h1, g); } else k.pane(f, s0, y0, s1, h1, g, o.fine ? { ...o.win, bars: o.fine, frameColor: fc } : o.win);
    if (o.panel) {
      k.use(boards(fr)); k.rect(f, s0, h0, s1, y0, g + 0.02); k.use(fr);
      for (let i = 0; i < cols; i++) { const a = s0 + (w * i) / cols; k.soft(f, a + 0.12, h0 + 0.14, g + 0.02, a + w / cols - 0.12, y0 - 0.12, g + 0.05, 0.025, 1); }
    }
    k.use(fr);
    // Members stay at least 8 cm wide so they hold together in the chase view.
    const t = 0.08, e = g + 0.07;
    k.box(f, s0, h0, g, s0 + t, h1, e, 9); k.box(f, s1 - t, h0, g, s1, h1, e, 5);
    k.box(f, s0 + t, y0, g, s1 - t, y0 + t, e, 17); k.box(f, s0 + t, h1 - t, g, s1 - t, h1, e, 33);
    for (let i = 1; i < cols; i++) k.bar(f, s0 + (w * i) / cols, h0 + t, s0 + (w * i) / cols, h1 - t, 0.08, g, e);
    for (let i = 1; i < rows; i++) k.bar(f, s0 + t, y0 + (hh * i) / rows, s1 - t, y0 + (hh * i) / rows, 0.08, g, e - 0.01);
    if (o.transom) k.bar(f, s0 + t, h1 - o.transom, s1 - t, h1 - o.transom, 0.09, g, e - 0.01);
    if (o.grille) { k.use(o.grille); const n = Math.round(w / 0.25); for (let i = 1; i < n; i++) k.bar(f, s0 + (w * i) / n, y0, s0 + (w * i) / n, h1, 0.05, e, e + 0.04); k.bar(f, s0, y0 + hh * 0.6, s1, y0 + hh * 0.6, 0.05, e, e + 0.05); }
  }
  if (o.sill !== null) {
    if (o.foot !== undefined) streaks(k, f, s0, s1, h0, Math.min(1.1, h0 - o.foot), d, 0.9);
    ledge(k, f, s0 - 0.06, s1 + 0.06, h0 - 0.07, h0, d - 0.02, d + 0.08, o.sill ?? M.trim);
  }
  if (o.head) ledge(k, f, s0 - 0.08, s1 + 0.08, h1, h1 + 0.09, d, d + 0.06, o.head);
  if (o.hood) ledge(k, f, s0 - 0.12, s1 + 0.12, h1 + 0.12, h1 + 0.2, d, d + 0.38, o.hood);
}

/** Wall with a set of windows. */
export function facade(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, wall: HeroSurface, wins: [Hole, Win][], d = 0, extra: Hole[] = []) {
  const holes = k.near ? [...wins.map((w) => w[0]), ...extra] : [];
  k.use(wall);
  k.face(f, s0, h0, s1, h1, d, holes);
  for (const [o, w] of wins) {
    const below = Math.max(h0, ...wins.filter(([q]) => q[3] <= o[1] && q[0] < o[2] && q[2] > o[0]).map(([q]) => q[3] + 0.3));
    win(k, f, o, { d, wall, foot: below, ...w });
  }
}

/** Turned plaster balusters between a plinth and a coping. */
export function balusters(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, ht: number, d: number, m: HeroSurface, rail: HeroSurface) {
  if (k.far) { k.use(m); k.rect(f, s0, h, s1, h + ht, d); return; }
  k.use(rail);
  k.box(f, s0, h, d - 0.16, s1, h + 0.12, d, 51); k.soft(f, s0, h + ht - 0.09, d - 0.18, s1, h + ht, d + 0.02, 0.02, 63);
  k.use(m);
  if (!k.near) { k.rect(f, s0, h + 0.12, s1, h + ht - 0.09, d - 0.08); return; }
  const n = Math.round((s1 - s0) / 0.2), a = h + 0.12, l = ht - 0.21;
  for (let i = 0; i < n; i++) {
    const s = s0 + ((i + 0.5) * (s1 - s0)) / n;
    k.lathe2(f, s, d - 0.08, [[0.045, a], [0.045, a + l * 0.08], [0.058, a + l * 0.32], [0.026, a + l * 0.78], [0.042, a + l]], 6);
  }
}

/** Cornice with a few broad steps, which stay clean at distance. */
export function cornice(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, m: HeroSurface = M.trim, p = 0.22, d = 0) {
  if (k.far) return;
  k.use(m);
  h += 0.08; p *= 0.85;
  if (!k.near) { k.box(f, s0, h, d, s1, h + 0.2, d + p, 49); return; }
  k.mould(f, s0, s1, [[d, h], [d + p * 0.3, h + 0.01], [d + p * 0.3, h + 0.05], [d + p * 0.7, h + 0.1], [d + p, h + 0.13], [d + p, h + 0.2]]);
  k.use(dusty(m)); k.quad(k.p(f, s0, h + 0.2, d + p), k.p(f, s1, h + 0.2, d + p), k.p(f, s1, h + 0.24, d), k.p(f, s0, h + 0.24, d));
}

/** Shallow recessed panel outlined by a raised frame. */
export function panel(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, m: HeroSurface, fill?: HeroSurface, d = 0, t = 0.06) {
  if (k.far) return;
  if (fill) { k.use(fill); k.rect(f, s0 + t, h0 + t, s1 - t, h1 - t, d + (k.near ? 0.015 : 0.04)); }
  if (!k.near) return;
  k.use(m);
  k.box(f, s0, h0, d, s1, h0 + t, d + 0.05, 61); k.box(f, s0, h1 - t, d, s1, h1, d + 0.05, 61);
  k.box(f, s0, h0 + t, d, s0 + t, h1 - t, d + 0.05, 13); k.box(f, s1 - t, h0 + t, d, s1, h1 - t, d + 0.05, 13);
}

export const arc = (c: number, y: number, r: number, n: number, a0 = 0, a1 = Math.PI): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [c + Math.cos(a) * r, y + Math.sin(a) * r]; });
export const disc = (c: number, y: number, r: number, n = 16): P2[] => arc(c, y, r, n, 0, Math.PI * 2).slice(0, n);

/** Ring band between two radii. */
export function band(k: Kit, f: HeroFrame, c: number, y: number, r0: number, r1: number, d0: number, d1: number, n = 12, a0 = 0, a1 = Math.PI) {
  const A = arc(c, y, r0, n, a0, a1), B = arc(c, y, r1, n, a0, a1);
  for (let i = 0; i < n; i++) {
    k.quad(k.p(f, ...A[i], d1), k.p(f, ...B[i], d1), k.p(f, ...B[i + 1], d1), k.p(f, ...A[i + 1], d1));
    if (d1 - d0 < 1e-3) continue;
    const ms = (B[i][0] + B[i + 1][0]) / 2 - c, mh = (B[i][1] + B[i + 1][1]) / 2 - y;
    k.quadT(k.p(f, ...B[i], d0), k.p(f, ...B[i + 1], d0), k.p(f, ...B[i + 1], d1), k.p(f, ...B[i], d1), [f.t[0] * ms, mh, f.t[1] * ms]);
    k.quadT(k.p(f, ...A[i], d0), k.p(f, ...A[i + 1], d0), k.p(f, ...A[i + 1], d1), k.p(f, ...A[i], d1), [-f.t[0] * ms, -mh, -f.t[1] * ms]);
  }
}

/** Fill the spandrels of a round-headed opening and line its soffit. */
export function archHead(k: Kit, f: HeroFrame, s0: number, s1: number, h1: number, g: number, d: number) {
  const r = (s1 - s0) / 2, c = s0 + r, y = h1 - r, n = 12;
  k.fill(f, [[s0, y], ...arc(c, y, r, n, Math.PI, 0).slice(1, -1), [s1, y], [s1, h1], [s0, h1]], d);
  const A = arc(c, y, r, n);
  for (let i = 0; i < n; i++) {
    const ms = c - (A[i][0] + A[i + 1][0]) / 2, mh = y - (A[i][1] + A[i + 1][1]) / 2;
    k.quadT(k.p(f, ...A[i], g), k.p(f, ...A[i + 1], g), k.p(f, ...A[i + 1], d), k.p(f, ...A[i], d), [f.t[0] * ms, mh, f.t[1] * ms]);
  }
}

/** Round-headed window. The wall hole is [s0, h0, s1, h1] with h1 at the crown. */
export function arched(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, o: Win & { trim?: HeroSurface; plain?: boolean }) {
  const r = (s1 - s0) / 2, c = s0 + r, y = h1 - r, d = o.d ?? 0, g = d - (o.depth ?? 0.26), tr = o.trim ?? M.trim, fr = o.frame ?? M.dark;
  win(k, f, [s0, h0, s1, y], { ...o, depth: d - g });
  if (!k.near) { k.use(M.void); k.shape(f, arc(c, y, r, 6), d + 0.04); return; }
  k.use(o.wall ?? M.white); archHead(k, f, s0, s1, h1, g, d);
  k.use(o.win.lit > 0 ? lamp('#ffc890', o.win.lit * 0.7, '#3a3c3c') : isDim(o.win) ? RECESS : S('spandrel', '#30363a', { rough: 0.2 }));
  k.shape(f, arc(c, y, r, 12), g);
  k.use(fr);
  k.box(f, s0, y - 0.05, g, s1, y + 0.05, g + 0.08, 49);
  band(k, f, c, y, r - 0.08, r, g, g + 0.07);
  k.bar(f, c, y, c, h1 - 0.05, 0.07, g, g + 0.06);
  k.use(tr);
  const tw = o.plain ? 0.07 : 0.1;
  band(k, f, c, y, r, r + tw, d, d + 0.05);
  for (const s of [s0 - tw, s1]) k.box(f, s, h0, d, s + tw, y, d + 0.05, 13);
  if (!o.plain) k.slab(f, [[c - 0.08, h1 - 0.04], [c + 0.08, h1 - 0.04], [c + 0.12, h1 + 0.24], [c - 0.12, h1 + 0.24]], d, d + 0.13);
}

/** Pilaster with plinth and capital. */
export function pilaster(k: Kit, f: HeroFrame, c: number, w: number, h0: number, h1: number, m: HeroSurface = M.trim, p = 0.12) {
  if (k.far) return;
  k.use(m);
  k.soft(f, c - w / 2, h0, 0, c + w / 2, h1, p, 0.03, 13);
  if (!k.near) return;
  k.use(weathered(m, 0.3)); k.soft(f, c - w / 2 - 0.03, h0, 0, c + w / 2 + 0.03, h0 + 0.22, p + 0.035, 0.02);
  k.use(m);
  k.soft(f, c - w / 2 - 0.02, h1 - 0.24, 0, c + w / 2 + 0.02, h1 - 0.1, p + 0.03, 0.02);
  k.soft(f, c - w / 2 - 0.05, h1 - 0.1, 0, c + w / 2 + 0.05, h1, p + 0.06, 0.02);
}

/** Sloped canvas awning from (d0, h0) out to (d0 + proj, h1), sagging between its ribs. */
export function awning(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, proj: number, col: Hex, o: { d0?: number; val?: number; scallop?: boolean; art?: string } = {}) {
  const d0 = o.d0 ?? 0, d1 = d0 + proj, val = o.val ?? 0.2, up: Vec3 = [f.n[0], 2, f.n[1]];
  if (o.art && !k.far) k.pic(o.art, f, s0, h1 - val, s1, h1, d1 + 0.02, 0.25, { mat: 'fabric', rough: 0.9 });
  k.use(cloth(col));
  if (!k.near) {
    k.sheet(f, [s0, h1, d1], [s1, h1, d1], [s1, h0, d0], [s0, h0, d0], up);
    if (val > 0) k.sheet(f, [s0, h1 - val, d1], [s1, h1 - val, d1], [s1, h1, d1], [s0, h1, d1], out(f));
    return;
  }
  const W = s1 - s0, bays = Math.max(2, Math.round(W / 1.6)), r = rngAt(s0, h0);
  for (let i = 0; i < bays; i++) {
    const a = s0 + (W * i) / bays, b = s0 + (W * (i + 1)) / bays, sag = r.range(0.05, 0.08), ph = r.range(0, 6);
    const c = shadeHex(col, r.range(0.97, 1.03));
    k.use(cloth(c, r.range(0.6, 1)));
    // Canvas bellies between the ribs and creases toward the corners.
    k.grid(f, 6, 4, (u, v) => { const e = Math.sin(u * Math.PI) * Math.sin(v * Math.PI); return [a + (b - a) * u, h1 + (h0 - h1) * v - sag * e + 0.012 * e * Math.sin(u * 13 + v * 7 + ph), d1 - proj * v]; }, up, true);
    if (val > 0) {
      const sc = Math.max(2, Math.round((b - a) / 0.4));
      const V = (u: number, v: number): Vec3 => {
        const drop = val + (o.scallop ? 0.05 * Math.sin(((u * sc) % 1) * Math.PI) : 0.02 * Math.sin(u * Math.PI));
        return [a + (b - a) * u, h1 - drop * (1 - v), d1 + (o.art ? 0 : (1 - v) * 0.025 * Math.sin(u * Math.PI * 4 + ph))];
      };
      if (o.art) k.grid(f, 1, 1, V, out(f, -1));
      else {
        k.grid(f, o.scallop ? sc * 4 : 8, 1, (u, v) => V(u, 0.18 + v * 0.82), out(f), true);
        k.use(cloth(shadeHex(c, 0.85), 0.9)); k.grid(f, o.scallop ? sc * 4 : 8, 1, (u, v) => V(u, v * 0.18), out(f), true);
      }
    }
  }
  k.use(M.steel);
  k.stick(f, [s0, h1 - 0.04, d1 - 0.04], [s1, h1 - 0.04, d1 - 0.04], 0.025, 5);
  k.stick(f, [s0, h0 - 0.05, d0 + 0.06], [s1, h0 - 0.05, d0 + 0.06], 0.05, 6);
  for (let i = 1; i < bays; i++) { const s = s0 + (W * i) / bays; k.stick(f, [s, h0 - 0.04, d0], [s, h1 - 0.04, d1 - 0.04], 0.018, 4); }
  // Stitched seams over the ribs.
  k.use(cloth(shadeHex(col, 0.86), 1));
  for (let i = 1; i < bays; i++) { const s = s0 + (W * i) / bays; k.quadT(k.p(f, s - 0.03, h1 + 0.008, d1), k.p(f, s + 0.03, h1 + 0.008, d1), k.p(f, s + 0.03, h0 + 0.008, d0), k.p(f, s - 0.03, h0 + 0.008, d0), up); }
  k.use(M.steel);
  for (const s of [s0 + 0.12, s1 - 0.12]) k.stick(f, [s, h1 - 0.45, d0], [s, h1 - 0.03, d1 - 0.05], 0.022, 4);
}

export interface SignO { glow?: number; t?: number }

/** Dark glazing of an unlit upper room. */
export const dim = (lit = 0, o: Partial<HeroWindow> = {}): HeroWindow => room(lit, { room: lit ? 'home' : 'dark', blind: 0, reflect: 0.12, ...o });
const isDim = (w: HeroWindow) => w.room === 'dark' && !w.lit;
/** Deep, unlit recesses read near black from the river. */
const RECESS = paint('#34363a', { rough: 0.45, ao: 0.6 });

/** Signboard carrying an atlas tile. The board keeps the tile's aspect inside the given box. */
export function board(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, art: string, bg: Hex, o: SignO = {}) {
  const t = o.t ?? 0.08, A = ART[art][4], H = Math.min(h1 - h0, (s1 - s0) / A), W = H * A, c = (s0 + s1) / 2, m = (h0 + h1) / 2;
  const r: Hole = [c - W / 2, m - H / 2, c + W / 2, m + H / 2];
  k.use(cladding(bg));
  if (k.far) { k.rect(f, ...r, d + t); return; }
  k.box(f, r[0] - 0.02, r[1] - 0.02, d, r[2] + 0.02, r[3] + 0.02, d + t, 63);
  k.pic(art, f, ...r, d + t + 0.008, o.glow ?? 0.8);
}

/** Projecting blade sign, readable from both sides. */
export function blade(k: Kit, f: HeroFrame, s: number, h0: number, len: number, art: string, o: SignO & { d?: number; hang?: boolean } = {}) {
  if (k.far) return;
  const d = o.d ?? 0.3, h1 = h0 + len / ART[art][4];
  k.use(M.iron);
  k.box(f, s - 0.06, h0 - 0.02, d - 0.02, s + 0.06, h1 + 0.02, d + len + 0.02, 63);
  if (k.near) {
    if (o.hang) { k.box(f, s - 0.02, h1 + 0.08, 0, s + 0.02, h1 + 0.12, d + len, 62); for (const q of [d + 0.15, d + len - 0.18]) k.box(f, s - 0.012, h1, q, s + 0.012, h1 + 0.08, q + 0.025, 15); }
    else for (const h of [h0 + 0.15, h1 - 0.2]) k.box(f, s - 0.02, h, 0, s + 0.02, h + 0.04, d, 60);
  }
  for (const dir of [1, -1]) k.pic(art, across(f, s + dir * 0.06, d, len, dir), 0, h0, len, h1, 0.008, o.glow ?? 0.9);
}

/** Round projecting lightbox. */
export function roundel(k: Kit, f: HeroFrame, s: number, h: number, r: number, art: string, o: SignO & { d?: number } = {}) {
  if (k.far) return;
  const d = o.d ?? 0.3, g = across(f, s, d, r * 2, 1), n = k.near ? 24 : 10;
  k.use(M.iron); k.slab(g, disc(r, h, r, n), -0.06, 0.06); k.shape(across(f, s, d, r * 2, -1), disc(r, h, r, n), 0.06);
  if (k.near) k.box(f, s - 0.02, h - 0.02, 0, s + 0.02, h + 0.02, d + 0.02, 60);
  for (const dir of [1, -1]) k.coin(art, across(f, s + dir * 0.06, d, r * 2, dir), r, h, r * 0.92, 0.01, o.glow ?? 0.9, n);
}

/** Air-con condenser on braced wall brackets, with insulated refrigerant lines. */
export function ac(k: Kit, f: HeroFrame, s: number, h: number, o: { d?: number; fine?: boolean } = {}) {
  if (k.far) return;
  const d = o.d ?? 0.12, r = rngAt(s, h), w = 0.42, ht = 0.6, e = d + 0.32, v = r.int(0, 2);
  const body = paint((['#cfcdc6', '#c6c1b7', '#d3d1cb'] as Hex[])[v], { wear: 0.6, rough: 0.6 });
  k.use(body);
  if (!k.near) { k.box(f, s - w, h, d, s + w, h + ht, e, 29); return; }
  if (o.fine) k.soft(f, s - w, h, d, s + w, h + ht, e, 0.02, 63); else k.box(f, s - w, h, d, s + w, h + ht, e, 62);
  const i = o.fine ? 0.02 : 0; k.pic(`ac${v}`, f, s - w + i, h + i, s + w - i, h + ht - i, e + 0.006);
  k.use(o.fine ? M.galv : M.iron);
  for (const q of [-0.28, 0.28]) {
    k.box(f, s + q - 0.02, h - 0.04, 0, s + q + 0.02, h, e + 0.04, 44);
    k.stick(f, [s + q, h - 0.32, 0.02], [s + q, h - 0.03, e - 0.06], 0.016, 3);
    if (o.fine) k.box(f, s + q - 0.025, h - 0.38, 0, s + q + 0.025, h + 0.05, 0.03, 13);
  }
  // Refrigerant pair in foam lagging, looping out of the side and back into the wall.
  const x = s + w, y = h + 0.14, up = r.range(0.1, 0.35);
  k.use(paint(r.chance(0.6) ? '#2e2d2c' : '#bdbab2', { wear: 0.6, rough: 0.9 }));
  k.tube(f, [[x - 0.02, y, d + 0.14], [x + 0.1, y - 0.02, d + 0.12], [x + 0.16, y + 0.08, d + 0.04], [x + 0.17, y + up, 0.05], [x + 0.17, y + up + 0.08, 0]], o.fine ? 0.035 : 0.03, o.fine ? 6 : 3);
  if (o.fine) {
    k.pic('acside', across(f, x, d, 0.32, 1), 0.04, h + 0.25, 0.28, h + 0.55, 0.006);
    k.use(M.pvc); k.tube(f, [[x - 0.1, h, d + 0.1], [x - 0.05, h - 0.12, d + 0.05], [x + 0.05, h - 0.2, 0.04], [x + 0.08, h - 0.6, 0.04]], 0.012, 4);
  }
}

export function pipe(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, m: HeroSurface = M.gutter, d = 0.1, r = 0.055) {
  if (!k.near) return;
  k.use(m); k.post(f, s, d, r, h0, h1, 8, r, false);
  k.use(vary(m, 0.85)); for (let h = h0 + 1; h < h1 - 0.3; h += 2.2) k.box(f, s - r - 0.03, h, 0, s + r + 0.03, h + 0.05, d + r + 0.01, 29);
}
/** Run of pipe through points in frame coordinates. */
export function run(k: Kit, f: HeroFrame, pts: Vec3[], m: HeroSurface, r = 0.03) {
  if (!k.near) return;
  k.use(m); for (let i = 0; i + 1 < pts.length; i++) k.stick(f, pts[i], pts[i + 1], r, 5);
}
/** Slack cable between two points. */
export function cable(k: Kit, f: HeroFrame, a: Vec3, b: Vec3, sag = 0.15) {
  if (!k.near) return;
  const pts: Vec3[] = Array.from({ length: 7 }, (_, i) => { const t = i / 6; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; });
  k.use(paint('#2c2b2a')); k.tube(f, pts, 0.015, 3);
}
/** Bundle of slack cables clipped along a wall. */
export function bundle(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d = 0.1, n = 4) {
  if (!k.near) return;
  const r = rngAt(s0, h), spans = Math.max(1, Math.round((s1 - s0) / 2.2));
  for (let i = 0; i < n; i++) {
    const sag = r.range(0.04, 0.2), y = h - i * 0.025, q = d + (i % 2) * 0.03, pts: Vec3[] = [];
    for (let j = 0; j <= spans * 4; j++) { const t = j / (spans * 4), u = (t * spans) % 1; pts.push([s0 + (s1 - s0) * t, y - sag * 4 * u * (1 - u), q]); }
    k.use(paint(i === 2 ? '#8a8882' : '#262524', { rough: 0.7 })); k.tube(f, pts, i ? 0.012 : 0.02, 3);
  }
}
export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  k.use(paint('#d8d6d0')); k.box(f, s - 0.02, h - 0.02, d, s + 0.02, h + 0.02, d + 0.15, 60);
  const g = turned(f, s, d + 0.2, 0.5); k.soft(g, -0.05, h - 0.05, -0.12, 0.05, h + 0.05, 0.12, 0.02, 63);
  k.use(M.void); k.rect(g, -0.03, h - 0.03, 0.03, h + 0.03, 0.125);
}
/** Small louvred vent. */
export function vent(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, m: HeroSurface = M.pvc, d = 0) {
  if (k.far) return;
  k.use(M.void); k.rect(f, s0, h0, s1, h1, d + (k.near ? 0.01 : 0.04));
  if (!k.near) return;
  k.use(m);
  for (let h = h0 + 0.02; h < h1 - 0.06; h += 0.09) k.quad(k.p(f, s0, h, d + 0.05), k.p(f, s1, h, d + 0.05), k.p(f, s1, h + 0.07, d + 0.015), k.p(f, s0, h + 0.07, d + 0.015));
  k.box(f, s0 - 0.05, h1, d, s1 + 0.05, h1 + 0.05, d + 0.06, 61); k.box(f, s0 - 0.05, h0 - 0.05, d, s1 + 0.05, h0, d + 0.06, 61);
}

/** Potted plant built from many small curved leaves on stems. */
export function potted(k: Kit, f: HeroFrame, s: number, h: number, d: number, size = 1, o: { pot?: Hex; indoor?: boolean; tall?: number } = {}) {
  if (!k.near) return;
  const r = rngAt(s + d, h), I = (m: HeroSurface): HeroSurface => (o.indoor ? { ...m, indoor: 1, glow: 0.08, glowColor: '#ffcf98' } : m);
  const ph = 0.42 * size, pr = 0.24 * size;
  k.use(I(paint(o.pot ?? '#4a4642', { rough: 0.75 })));
  k.lathe2(f, s, d, [[pr * 0.7, h], [pr * 0.95, h + ph * 0.8], [pr * 1.05, h + ph * 0.85], [pr * 1.05, h + ph], [pr * 0.9, h + ph], [pr * 0.9, h + ph * 0.9]], 14);
  k.use(I({ mat: 'soil' })); k.post(f, s, d, pr * 0.9, h + ph * 0.88, h + ph * 0.9, 10);
  const [cx, cy, cz] = k.p(f, s, h + ph * 0.9, d), H = (o.tall ?? 0.9) * size;
  const tones: Hex[] = ['#3d5229', '#4a5f30', '#344726'];
  for (let t = 0; t < 3; t++) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = 0; i < 34; i++) {
      const a = r.range(0, 6.283), ca = Math.cos(a), sa = Math.sin(a), u = r.next();
      const rad = (0.08 + 0.3 * Math.sin(0.4 + u * 2.4) * r.range(0.5, 1)) * size, y = cy + H * (0.15 + 0.85 * u);
      const L = r.range(0.15, 0.23) * size, W = L * 0.32, lift = r.range(-0.1, 0.7), roll = r.range(-0.5, 0.5);
      const bx = cx + ca * rad * 0.7, bz = cz + sa * rad * 0.7, b = pos.length;
      const P = (q: number, w: number): Vec3 => [bx + ca * L * q - sa * w, y + L * (lift * q - 0.35 * q * q) + w * roll, bz + sa * L * q + ca * w];
      pos.push(P(0, 0), P(0.45, W), P(1, 0), P(0.45, -W), P(0.5, 0));
      pos[b + 4][1] += L * 0.08;
      const n: Vec3 = [ca * 0.55, 0.83, sa * 0.55];
      for (let j = 0; j < 5; j++) { nn.push(n); uv.push([i * 0.37 + j * 0.05, t + j * 0.04]); }
      idx.push(b, b + 1, b + 4, b + 1, b + 2, b + 4, b + 2, b + 3, b + 4, b + 3, b, b + 4, b, b + 4, b + 1, b + 1, b + 4, b + 2, b + 2, b + 4, b + 3, b + 3, b + 4, b);
    }
    k.use(I({ mat: 'foliage', tint: tones[t], rough: 0.7, detail: 0.4 })); k.m.raw(pos, nn, uv, idx);
  }
  k.use(I(paint('#4d4436')));
  for (let i = 0; i < 4; i++) { const a = i * 1.6; k.rod([cx, cy, cz], [cx + Math.cos(a) * 0.15 * size, cy + H * 0.75, cz + Math.sin(a) * 0.15 * size], 0.012, 3); }
}
