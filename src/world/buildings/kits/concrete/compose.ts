// Composed facades for generic mid-rise blocks. Each scheme lays out a whole wall: solid margins,
// window fields set back behind the face, and the members that give the wall its rhythm.
import { bevelBox, closeOnly, closeSwap, emitModelled, surround } from '../../core/detail';
import type { FacadeSpec } from '../../core/facade';
import { clamp, mixHex, shadeHex } from '../../core/geom';
import type { Rng } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { reveal } from '../../core/shapes';
import type { Opening } from '../../core/shapes';
import { at, F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP } from '../../core/sink';
import type { Frame, Sink, Surf } from '../../core/sink';
import type { Edge, Hex, Params, Vec2 } from '../../core/types';
import { charRng } from './character';
import type { Full, Scheme } from './character';
import { condenser, grad, member, stain } from './prims';

/** Shared look and allowances of one part. */
export interface Look {
  ctx: BuildCtx; g: Sink; p: Params; scheme: Scheme; near: boolean; rich: boolean;
  F: number; nf: number; bay: number; c: [number, number, number, number]; dep: number;
  slot: number; alt: number; spec: (o?: Partial<FacadeSpec>) => number;
  wall: Surf; trim: Surf; accent: Surf; metal: Surf; inner: Hex;
  /** per-building variation */
  v: number; flip: boolean;
  /** triangle limits (absolute counts) for base and close geometry */
  lim: { base: number; close: number };
  /** highest frame-independent height above ground that gets close detail */
  reach: number;
  ac: number;
  d: Full; curtain: boolean;
  /** surveyed special treatment */
  special?: string;
}
export interface Face {
  e: Edge; f: Frame; lo: number;
  /** deepest recess the footprint allows here */
  maxBack: number;
  /** share of the remaining base budget for this face */
  allow: number;
  flank: boolean;
}

const VERT = F_FRONT | F_LEFT | F_RIGHT, HORZ = F_FRONT | F_TOP | F_BOTTOM;
const toBox = (m: number) => (m & 1 ? F_FRONT : 0) | (m & 2 ? F_LEFT | F_RIGHT : 0) | (m & 4 ? F_TOP : 0) | (m & 8 ? F_BOTTOM : 0);

interface Piece { s0: number; s1: number; h0: number; h1: number; d: number; slot: number; uv: [number, number, number]; ao: number; depth: number; sills: boolean; bay: number }
interface Mem { s0: number; h0: number; s1: number; h1: number; d0: number; d1: number; m: number; surf: Surf }

class Comp {
  g: Sink; f: Frame; F: number; k0: number; h0: number; h1: number; len: number; end: number; r: Rng;
  pieces: Piece[] = []; mems: Mem[] = []; extra: ((g: Sink) => void)[] = [];
  constructor(public L: Look, public w: Face) {
    this.g = L.g; this.f = w.f; this.F = L.F; this.len = w.e.len;
    this.k0 = Math.max(0, Math.ceil(w.lo / L.F - 0.03)); this.h0 = this.k0 * L.F; this.h1 = L.nf * L.F;
    this.end = this.g.triCount + w.allow;
    this.r = charRng(L.ctx.b.seed + w.e.i * 57, 5);
  }
  get room() { return this.end - this.g.triCount; }
  get rows() { return this.L.nf - this.k0; }
  solid(s0: number, s1: number, h0 = this.w.lo, h1 = this.h1, surf = this.L.wall) {
    if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
    this.g.surf(surf); this.g.rect(this.f, s0, h0, s1, h1, 0, [this.w.e.s0, this.f.y - this.g.groundY]);
  }
  /** Window field of whole bays between s0 and s1, `back` metres behind the face. Returns the bay count. */
  field(s0: number, s1: number, back: number, o: { slot?: number; bay?: number; k0?: number; k1?: number; ao?: number; depth?: number; sills?: boolean; ret?: Surf } = {}) {
    const L = this.L, bay = o.bay ?? L.bay, n = Math.max(1, Math.round((s1 - s0) / bay)), k = (n * bay) / (s1 - s0);
    const h0 = (o.k0 ?? this.k0) * this.F, h1 = (o.k1 ?? L.nf) * this.F;
    back = clamp(back, 0, this.w.maxBack);
    if (h1 - h0 < 0.1 || s1 - s0 < 0.1) return n;
    const uv: [number, number, number] = [-s0 * k, 0, k], slot = o.slot ?? L.slot, ao = o.ao ?? (back > 0.3 ? 0.86 : 0.95);
    if (back > 0.02) { this.g.surf(o.ret ?? L.wall); reveal(L.ctx, this.f, { s0, h0, s1, h1 }, back); }
    this.pieces.push({ s0, s1, h0, h1, d: -back, slot, uv, ao, depth: o.depth ?? 0.22, sills: o.sills ?? false, bay });
    return n;
  }
  mem(s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, m: number, surf: Surf) {
    if (s1 - s0 < 0.02 || h1 - h0 < 0.02 || d1 - d0 < 0.01) return;
    // Precast pieces never match exactly: vary tone, roughness and projection a little.
    const j = this.r.next(), tone = 0.97 + j * 0.04;
    surf = { ...surf, color: shadeHex(surf.color ?? '#808080', tone), rough: (surf.rough ?? 0) + (this.r.next() - 0.5) * 0.3 };
    if (d1 - d0 > 0.2) d1 += (this.r.next() - 0.5) * 0.03;
    this.mems.push({ s0, h0, s1, h1, d0, d1, m, surf }); this.end -= ((m & 1) + ((m >> 1) & 1) * 2 + ((m >> 2) & 1) + ((m >> 3) & 1)) * 2;
  }
  /** Solid margins around one centred field. */
  margins(a: number, b: number, surf = this.L.wall) {
    this.solid(0, a, this.w.lo, this.h1, surf); this.solid(this.len - b, this.len, this.w.lo, this.h1, surf);
    this.solid(a, this.len - b, this.w.lo, this.h0, surf);
  }
  /** Emit collected fields and members, swapping in modelled versions near the camera. */
  flush() {
    const L = this.L, g = this.g, f = this.f, ctx = L.ctx;
    const top = L.reach - (f.y - g.groundY);
    const close = !!ctx.close && this.h0 < top - 1 && g.closeTris < L.lim.close;
    for (const q of this.pieces) {
      const flat = (a: number, b: number, c: number, e: number) => { g.facade(q.slot); g.rect(f, a, b, c, e, q.d, q.uv, q.ao, q.ao * 0.94); };
      if (!close || q.h0 >= top - 1) { flat(q.s0, q.h0, q.s1, q.h1); continue; }
      const lim = Math.min(q.h1, Math.max(q.h0 + this.F, Math.floor(top / this.F) * this.F));
      if (lim < q.h1) flat(q.s0, lim, q.s1, q.h1);
      const bw = q.bay / q.uv[2], nb = Math.max(1, Math.round((q.s1 - q.s0) / bw)), chunks = Math.max(1, Math.ceil((q.s1 - q.s0) / 32));
      for (let i = 0; i < chunks; i++) {
        const a = q.s0 + Math.round((i * nb) / chunks) * bw, b = i === chunks - 1 ? q.s1 : q.s0 + Math.round(((i + 1) * nb) / chunks) * bw;
        if (b - a < 0.01) continue;
        if (g.closeTris > L.lim.close) { flat(a, q.h0, b, lim); continue; }
        const budget = Math.max(400, (L.lim.close - g.closeTris) * 0.6);
        closeSwap(ctx, () => flat(a, q.h0, b, lim), () => {
          if (!emitModelled(g, f, q.slot, a, q.h0, b, lim, q.d, q.uv, L.curtain ? { budget, fine: L.rich } : { depth: q.depth, bevel: L.rich ? 0.03 : 0, fine: L.rich, bars: L.rich && q.h0 < 24 ? 0.05 : 0, sills: q.sills, reveal: L.wall, trim: L.trim, budget }, q.ao)) flat(a, q.h0, b, lim);
        });
      }
    }
    // Members: bevelled up close, higher up the wall on the high tiers.
    const plain = (m: Mem) => { g.surf(m.surf); member(g, f, m.s0, m.h0, m.s1, m.h1, m.d1, m.m, 0.55, m.d0); };
    const btop = L.rich ? top : Math.min(top, this.h0 + this.F * 3);
    if (close && this.mems.length && g.closeTris < L.lim.close) {
      const chunks = Math.max(1, Math.ceil(this.len / 32)), cw = this.len / chunks;
      const groups: Mem[][] = Array.from({ length: chunks }, () => []);
      for (const m of this.mems) { if (m.h0 > btop - 0.5) plain(m); else groups[clamp(Math.floor((m.s0 + m.s1) / 2 / cw), 0, chunks - 1)].push(m); }
      for (const grp of groups) {
        if (!grp.length) continue;
        if (g.closeTris > L.lim.close + 3000) { grp.forEach(plain); continue; }
        closeSwap(ctx, () => grp.forEach(plain), () => {
          for (const m of grp) {
            g.surf(m.surf);
            const cut = m.h1 > btop + this.F * (L.rich ? 2 : 0.5) ? Math.max(m.h0 + 0.5, Math.floor(btop / this.F) * this.F) : m.h1;
            bevelBox(g, f, m.s0, m.h0, m.d0, m.s1, cut, m.d1, { bevel: 0.04, faces: toBox(cut < m.h1 ? m.m & ~4 : m.m), aoIn: 0.55 });
            if (cut < m.h1) member(g, f, m.s0, cut, m.s1, m.h1, m.d1, m.m & ~8, 0.55, m.d0);
          }
        });
      }
    } else this.mems.forEach(plain);
    if (close && this.extra.length && g.closeTris < L.lim.close + 1500) closeOnly(ctx, () => { for (const x of this.extra) x(g); });
  }
  /** Upper frame height for extra close detail. */
  get closeTop() { return Math.min(this.h1, this.L.reach - (this.f.y - this.g.groundY)); }
}

const with_ = (s: Surf, color: Hex): Surf => ({ ...s, color });

/** Draw one composed wall. */
export function compose(L: Look, w: Face) {
  const c = new Comp(L, w);
  if (c.rows <= 0) { c.solid(0, c.len); return; }
  if (L.special === 'honglim') { honglim(c); c.flush(); return; }
  if (!w.flank && (L.scheme === 'curtain' || L.scheme === 'lattice' || L.scheme === 'strips')) { framed(c); if (L.near) clutter(c); c.flush(); return; }
  if (!L.near) { coarse(c); return; }
  if (w.flank) side(c);
  else ({ bands, bays, eggcrate, blades, gallery, oriel, portal, screen, checker, punched, panels, shutters, arches, curtain: framed, lattice: framed, strips: framed })[L.scheme](c);
  clutter(c);
  c.flush();
}

const edgeM = (c: Comp, k = 1) => c.L.d.margin !== undefined ? Math.min(c.L.d.margin, c.len * 0.15) : clamp(c.len * 0.06 * k, Math.min(0.5, c.len * 0.1), 1.6 * k);

/** Deep spandrel bands with glazing set well back. */
function bands(c: Comp) {
  const L = c.L, F = c.F, m = edgeM(c, L.v < 0.5 ? 0.8 : 1.6), a = m, b = c.len - m;
  const back = Math.min(c.w.maxBack, L.dep * 0.55), out = L.dep - back;
  c.margins(m, m);
  const n = c.field(a, b, back, { depth: 0.15 }), bw = (b - a) / n;
  const hs = L.c[2] * F, ht = L.c[3] * F, d0 = -back;
  const band = L.trim, lip = L.v > 0.8;
  for (let k = c.k0; k < L.nf; k++) {
    const y = k * F;
    if (k === c.k0) c.mem(a, y, b, y + hs, d0, out, 5, band);
    const top = k === L.nf - 1 ? c.h1 : y + F + hs;
    const seg = c.room > 1500 ? Math.max(1, Math.round(6 / bw)) : n;
    for (let i = 0; i < n; i += seg) c.mem(a + i * bw, y + ht, a + Math.min(n, i + seg) * bw, top, d0, out, k === L.nf - 1 ? 9 : 13, band);
    if (lip && k < L.nf - 1 && c.room > 200) c.mem(a, y + ht, b, y + ht + 0.16, out, out + 0.45, 13, L.wall);
  }
  const em = Math.min(0.4, m);
  c.mem(a - em, c.h0, a, c.h1, 0, out, 15, band); c.mem(b, c.h0, b + em, c.h1, 0, out, 15, band);
  // occasional blades
  const every = L.v < 0.2 ? Math.max(2, Math.round(9 / bw)) : 0;
  if (every) for (let i = every; i < n; i += every) c.mem(a + i * bw - 0.2, c.h0, a + i * bw + 0.2, c.h1, d0, out + 0.1, 3, L.wall);
  if (L.rich) c.extra.push((g) => {
    g.surf(L.metal);
    for (let k = c.k0; k * F < c.closeTop; k++) g.rect(c.f, a, k * F + hs - 0.08, b, k * F + hs - 0.03, out + 0.01);
  });
}

/** Groups of windows between heavy piers; alternate groups stand forward. */
function bays(c: Comp) {
  const L = c.L, F = c.F, m = edgeM(c), span = c.len - 2 * m;
  const G = Math.max(1, Math.round(span / (L.v < 0.5 ? 8 : 11))), pier = G > 1 ? clamp(span / G * 0.16, 0.9, 1.8) : 0;
  const gw = (span - pier * (G - 1)) / G, back = Math.min(c.w.maxBack, L.dep * 0.6), out = L.dep - back;
  c.margins(m, m);
  const ps = L.trim;
  for (let i = 0; i < G; i++) {
    const a = m + i * (gw + pier), b = a + gw, fwd = L.v > 0.75 && G > 2 && i % 2 === 1;
    const bk = fwd ? back * 0.3 : back;
    const n = c.field(a, b, bk, { slot: fwd ? L.alt : L.slot, sills: true }), bw = gw / n;
    if (i < G - 1) { c.solid(b, b + pier); c.mem(b, c.h0, b + pier, c.h1, 0, out, 7, ps); }
    const step = c.room > 600 ? 1 : 2;
    for (let k = c.k0 + 1; k < L.nf; k += step) c.mem(a, k * F - 0.25, b, k * F + 0.2, -bk, -bk + 0.2, 13, L.wall);
    if (n > 1 && c.room > 300) for (let q = 1; q < n; q++) c.mem(a + q * bw - 0.1, c.h0, a + q * bw + 0.1, c.h1, -bk, -bk + 0.25, 3, L.wall);
  }
  c.mem(m - 0.6, c.h0, m, c.h1, 0, out, 7, ps); c.mem(c.len - m, c.h0, c.len - m + 0.6, c.h1, 0, out, 7, ps);
  c.mem(m - 0.6, c.h1 - 0.5, c.len - m + 0.6, c.h1, -back, out + 0.05, 9, ps);
  c.mem(m - 0.6, c.h0 - 0.1, c.len - m + 0.6, c.h0 + 0.3, -back, out + 0.05, 13, ps);
}

/** Egg-crate screen, single or double storey. */
function eggcrate(c: Comp) {
  const L = c.L, F = c.F, m = edgeM(c, 1.2), a = m, b = c.len - m, back = Math.min(c.w.maxBack, L.dep * 0.7), out = L.dep - back;
  c.margins(m, m);
  const n = c.field(a, b, back, { ao: 0.82, depth: 0.15 }), bw = (b - a) / n;
  const pw = Math.max(0.14, L.c[0] * bw), hs = L.c[2] * F, ht = L.c[3] * F;
  const dbl = L.v > 0.6 ? 2 : 1, st = c.room > (n + c.rows) * 6 + 100 ? 1 : 2;
  const vs = L.wall;
  for (let i = 1; i < n; i += st) c.mem(a + i * bw - pw, c.h0, a + i * bw + pw, c.h1, -back, out, 3, vs);
  for (let k = c.k0; k < L.nf - 1; k++) {
    const major = (k - c.k0) % dbl === dbl - 1;
    c.mem(a, k * F + ht, b, (k + 1) * F + hs, -back, major ? out - 0.05 : -back + 0.3, 13, major ? L.trim : L.metal);
  }
  c.mem(a, c.h0, b, c.h0 + hs, -back, out, 5, L.trim); c.mem(a, c.h1 - F + ht, b, c.h1, -back, out, 9, L.trim);
  if (out > 0.05) { c.mem(a - pw * 2, c.h0, a, c.h1, 0, out, 15, vs); c.mem(b, c.h0, b + pw * 2, c.h1, 0, out, 15, vs); }
}

/** Vertical fins in clusters between heavier piers. */
function blades(c: Comp) {
  const L = c.L, F = c.F, m = edgeM(c), a = m, b = c.len - m, back = Math.min(c.w.maxBack, 0.4), out = L.dep - back;
  c.margins(m, m);
  const n = c.field(a, b, back, { depth: 0.12 }), bw = (b - a) / n;
  const grp = 3 + Math.floor(L.v * 3), st = Math.max(1, Math.ceil((n * 6) / Math.max(60, c.room * 0.8)));
  const fs = L.v > 0.8 ? L.metal : L.trim;
  for (let i = 1; i < n; i += st) {
    const s = a + i * bw, major = i % grp === 0, hw = major ? 0.35 : Math.max(0.1, L.c[0] * bw);
    c.mem(s - hw, c.h0, s + hw, c.h1, -back, major ? out + 0.25 : out, 3, major ? L.wall : fs);
  }
  c.mem(a - 0.5, c.h0, a, c.h1, 0, out + 0.25, 15, L.wall); c.mem(b, c.h0, b + 0.5, c.h1, 0, out + 0.25, 15, L.wall);
  c.mem(a, c.h0 - 0.2, b, c.h0 + 0.25, -back, out, 13, L.wall); c.mem(a, c.h1 - 0.5, b, c.h1, -back, out, 9, L.wall);
  const every = L.v < 0.5 ? 5 : 0;
  if (every && c.rows > 8) for (let k = c.k0 + every; k < L.nf - 1; k += every) c.mem(a, k * F - 0.4, b, k * F + 0.4, -back, out + 0.1, 13, L.wall);
}

/** Open galleries with parapets, party walls and a shaded back wall. */
function gallery(c: Comp) {
  const L = c.L, F = c.F, m = edgeM(c, 1.3), a = m, b = c.len - m, back = Math.min(c.w.maxBack, L.dep * 0.75), out = L.dep - back;
  c.margins(m, m);
  const n = c.field(a, b, back, { ao: 0.72, depth: 0.12, ret: with_(L.wall, L.inner) }), bw = (b - a) / n;
  const rail = L.v > 0.65, par = rail ? 0.35 : 1.0, ps = L.trim;
  for (let k = c.k0; k < L.nf; k++) {
    const y = k * F;
    c.mem(a, y - (k === c.k0 ? 0.1 : 0.3), b, y + 0.05, -back, out, 13, ps);
    c.mem(a, y + 0.05, b, y + par, out - 0.2, out, 5, ps);
    c.g.surf(ps); c.g.box(c.f, a, y + 0.05, out - 0.2, b, y + par, out, F_BACK, 0.7);
    if (rail) { c.mem(a, y + 1.0, b, y + 1.08, out - 0.15, out - 0.07, 13, L.metal); c.mem(a, y + 0.68, b, y + 0.73, out - 0.13, out - 0.09, 1, L.metal); }
  }
  c.mem(a, c.h1 - 0.35, b, c.h1, -back, out, 9, ps);
  const st = L.v > 0.45 ? 1 : 2;
  for (let i = st; i < n; i += st) c.mem(a + i * bw - 0.14, c.h0, a + i * bw + 0.14, c.h1, -back, out - 0.06, 3, L.wall);
  c.mem(a - 0.35, c.h0 - 0.1, a, c.h1, 0, out, 15, L.wall); c.mem(b, c.h0 - 0.1, b + 0.35, c.h1, 0, out, 15, L.wall);
  if (rail) c.extra.push((g) => {
    g.surf(L.metal);
    for (let k = c.k0; k * F < c.closeTop; k++) for (let s = a + 1.5; s < b - 0.5; s += 1.5) g.box(c.f, s - 0.025, k * F + par, out - 0.14, s + 0.025, k * F + 1.0, out - 0.08, VERT);
  });
  else if (L.rich) c.extra.push((g) => {
    g.surf(L.metal);
    for (let k = c.k0; k * F < c.closeTop; k++) g.box(c.f, a, k * F + par + 0.1, out - 0.12, b, k * F + par + 0.15, out - 0.07, HORZ);
  });
}

/** Projecting glazed boxes alternating with flat strips. */
function oriel(c: Comp) {
  const L = c.L, F = c.F, m = edgeM(c), a = m, b = c.len - m;
  c.margins(m, m);
  const n = c.field(a, b, 0, { sills: true }), bw = (b - a) / n, d = L.dep;
  const k0 = c.k0 + (c.rows > 4 && c.k0 === 0 ? 1 : 0), k1 = L.nf - (c.rows > 6 && L.v > 0.5 ? 1 : 0);
  const every = L.v < 0.4 ? 2 : 3, wide = L.v < 0.4 || n < 3 ? 1 : 2;
  for (let i = 0; i + wide <= n; i += every) {
    const s0 = a + i * bw + 0.1, s1 = a + (i + wide) * bw - 0.1, h0 = k0 * F, h1 = k1 * F;
    const kk = (wide * L.bay) / (s1 - s0);
    c.pieces.push({ s0, s1, h0, h1, d, slot: L.alt, uv: [-s0 * kk, 0, kk], ao: 1, depth: 0.15, sills: false, bay: L.bay });
    c.mem(s0 - 0.2, h0, s0, h1, 0, d + 0.12, 3, L.trim); c.mem(s1, h0, s1 + 0.2, h1, 0, d + 0.12, 3, L.trim);
    c.mem(s0 - 0.25, h0 - 0.35, s1 + 0.25, h0 + 0.1, 0, d + 0.17, 15, L.trim);
    c.mem(s0 - 0.25, h1 - 0.1, s1 + 0.25, h1 + 0.3, 0, d + 0.17, 15, L.trim);
    for (let k = k0 + 1; k < k1; k++) c.mem(s0, k * F - 0.2, s1, k * F + 0.15, d, d + 0.08, 9, L.v > 0.7 ? L.accent : L.trim);
  }
}

/** A bold frame around a recessed, darker window field. */
function portal(c: Comp) {
  const L = c.L, F = c.F, t = clamp(c.len * 0.08, 0.8, 2.2), a = t, b = c.len - t, back = Math.min(c.w.maxBack, L.dep * 0.6), out = L.dep - back;
  c.margins(t, t);
  const split = c.rows >= 9 && L.v > 0.4 ? c.k0 + Math.round(c.rows * 0.5) : -1;
  const cols = c.len > 34 ? 2 : 1, gw = (b - a - (cols - 1) * t) / cols;
  const fs = L.trim;
  for (let i = 0; i < cols; i++) {
    const s0 = a + i * (gw + t), s1 = s0 + gw;
    if (i < cols - 1) { c.solid(s1, s1 + t); c.mem(s1, c.h0, s1 + t, c.h1, 0, out, 3, fs); }
    const n = c.field(s0, s1, back, { slot: L.alt, ret: fs, depth: 0.15 }), bw = gw / n;
    for (let k = c.k0 + 1; k < L.nf; k++) {
      if (k === split) c.mem(s0, k * F - 0.6, s1, k * F + 0.6, -back, out, 13, fs);
      else c.mem(s0, k * F - 0.15, s1, k * F + 0.15, -back, -back + 0.3, 13, L.metal);
    }
    const st = L.v < 0.5 ? 2 : 1;
    for (let q = st; q < n; q += st) c.mem(s0 + q * bw - 0.08, c.h0, s0 + q * bw + 0.08, c.h1, -back, -back + 0.45, 3, L.metal);
  }
  c.mem(0, c.h0 - 0.2, a, c.h1 + 0.6, 0, out, 15, fs); c.mem(b, c.h0 - 0.2, c.len, c.h1 + 0.6, 0, out, 15, fs);
  c.mem(a, c.h1 - 0.7, b, c.h1 + 0.6, -back, out, 13, fs); c.mem(a, c.h0 - 0.2, b, c.h0 + 0.5, -back, out, 13, fs);
}

/** Brise-soleil screens standing off the glazing over parts of the wall. */
function screen(c: Comp) {
  const L = c.L, F = c.F, m = edgeM(c, 0.8), a = m, b = c.len - m, d = L.dep;
  c.margins(m, m);
  const n = c.field(a, b, 0, { depth: 0.12 }), bw = (b - a) / n;
  const vert = L.v > 0.5, ss: Surf = L.v < 0.15 ? { scan: 'timber', color: mixHex(L.p.accent, '#8a6444', 0.6) } : { scan: 'aluminium', color: mixHex(L.p.accent, L.p.trim, 0.6) };
  const zones: [number, number][] = [];
  const run = Math.max(1, Math.round(n / 4));
  for (let i = 0; i < n; i += run * 2) zones.push([a + i * bw, a + Math.min(n, i + run) * bw]);
  const per = vert ? Math.max(0.45, (zones.reduce((s, z) => s + z[1] - z[0], 0) * 6) / Math.max(120, c.room * 0.8)) : Math.max(0.5, (c.rows * F * zones.length * 6) / Math.max(120, c.room * 0.8));
  for (const [s0, s1] of zones) {
    if (vert) for (let s = s0 + per / 2; s < s1; s += per) c.mem(s - 0.05, c.h0 + 0.2, s + 0.05, c.h1 - 0.2, d - 0.35, d, 3, ss);
    else for (let h = c.h0 + per / 2; h < c.h1 - 0.2; h += per) c.mem(s0, h, s1, h + 0.1, d - 0.4, d, 13, ss);
    for (const s of [s0, s1]) c.mem(s - 0.08, c.h0, s + 0.08, c.h1, 0, d + 0.03, 3, L.metal);
  }
  for (let k = c.k0 + 1; k < L.nf; k++) c.mem(a, k * F - 0.12, b, k * F + 0.12, 0, 0.3, 9, L.metal);
  c.mem(a - 0.3, c.h1 - 0.3, b + 0.3, c.h1 + 0.2, 0, d + 0.1, 15, L.trim);
  c.mem(a - 0.3, c.h0 - 0.2, b + 0.3, c.h0 + 0.2, 0, d + 0.1, 15, L.trim);
}

/** Staggered projecting window boxes. */
function checker(c: Comp) {
  const L = c.L, F = c.F, m = edgeM(c), a = m, b = c.len - m, d = L.dep;
  c.margins(m, m);
  const n = c.field(a, b, 0, { sills: true }), bw = (b - a) / n;
  const [x0, x1, y0, y1] = L.c, t = 0.22;
  const rows = Math.min(c.rows, Math.max(2, Math.floor((c.room * 0.9) / Math.max(1, (n / 2) * 26))));
  const mode = Math.floor(L.v * 3);
  for (let k = c.k0; k < c.k0 + rows; k++) for (let i = 0; i < n; i++) {
    const on = mode === 0 ? (i + k) % 2 === 0 : mode === 1 ? (i + k) % 3 === 0 : (Math.floor(i / 2) + Math.floor(k / 2)) % 2 === 0;
    if (!on) continue;
    const s0 = a + (i + x0) * bw, s1 = a + (i + x1) * bw, h0 = (k + y0) * F, h1 = (k + y1) * F, sf = (i * 7 + k * 3) % 5 === 0 ? L.accent : L.trim;
    c.mem(s0 - t, h0 - t, s0, h1 + t, 0, d, 3, sf); c.mem(s1, h0 - t, s1 + t, h1 + t, 0, d, 3, sf);
    c.mem(s0 - t, h1, s1 + t, h1 + t, 0, d + 0.01, 13, sf); c.mem(s0 - t, h0 - t, s1 + t, h0, 0, d + 0.01, 13, sf);
  }
  c.mem(a - 0.3, c.h1 - 0.3, b + 0.3, c.h1 + 0.2, 0, 0.4, 15, L.trim);
}

/** Punched windows in a plain wall, with sills or hoods and a few string courses. */
function punched(c: Comp) {
  const L = c.L, F = c.F, m = edgeM(c), a = m, b = c.len - m, d = L.dep;
  c.margins(m, m);
  const n = c.field(a, b, 0, { depth: 0.18, sills: true }), bw = (b - a) / n;
  const [x0, x1, y0, y1] = L.c;
  const dressed = L.v > 0.5;
  if (dressed) {
    for (let i = 0; i <= n; i += 3) c.mem(a + i * bw - 0.2, c.h0, a + i * bw + 0.2, c.h1, 0, d * 0.5, 3, L.trim);
    for (let k = c.k0; k < L.nf; k += 2) c.mem(0, k * F - 0.1, c.len, k * F + 0.12, 0, d * 0.4, 13, L.trim);
  }
  const rows = Math.min(c.rows, Math.floor((c.room * 0.6) / (n * 8)));
  const hood = L.v > 0.75;
  for (let k = c.k0; k < c.k0 + rows; k++) for (let i = 0; i < n; i++) {
    const s0 = a + (i + x0) * bw, s1 = a + (i + x1) * bw;
    if (hood) c.mem(s0 - 0.15, (k + y1) * F + 0.05, s1 + 0.15, (k + y1) * F + 0.18, 0, d, 11, L.trim);
    else c.mem(s0 - 0.08, (k + y0) * F - 0.1, s1 + 0.08, (k + y0) * F, 0, 0.12, 5, L.trim);
  }
  if (L.rich && dressed) c.extra.push((g) => {
    g.surf(L.trim);
    for (let k = c.k0; k * F < c.closeTop; k++) for (let i = 0; i < n; i++) surround(g, c.f, { s0: a + (i + x0) * bw, h0: (k + y0) * F, s1: a + (i + x1) * bw, h1: (k + y1) * F }, 0.08, 0.04);
  });
}

/**
 * Curtain walls, window lattices and vertical strips: fields of glazing between optional solid
 * margins, piers and bands. The same layout is drawn at both levels of detail.
 */
function framed(c: Comp) {
  const L = c.L, D = L.d, F = c.F, S = L.scheme, near = L.near;
  const m = Math.min(D.margin ?? (S === 'curtain' ? 0 : 0.6), c.len * 0.15);
  const head = Math.min((D.head ?? 0) * F, (c.h1 - c.h0) * 0.3), foot = c.k0 === 0 ? Math.min((D.foot ?? 0) * F, (c.h1 - c.h0) * 0.3) : 0;
  const h0 = c.h0 + foot, h1 = c.h1 - head;
  c.margins(m, m);
  if (foot) c.solid(m, c.len - m, c.h0, h0);
  if (head) c.solid(m, c.len - m, h1, c.h1);
  const span = c.len - 2 * m, G = D.every ? Math.max(1, Math.round(span / D.every)) : 1, pier = G > 1 ? Math.min(D.pier ?? 1.2, span / G * 0.3) : 0;
  const gw = (span - pier * (G - 1)) / G;
  const back = near && (m > 0.3 || G > 1) ? Math.min(c.w.maxBack, L.dep * 0.6) : 0, out = Math.max(0.05, L.dep - back);
  const bar = (s0: number, y0: number, s1: number, y1: number, d0: number, d1: number, f: number, sf: Surf) => {
    if (near) c.mem(s0, y0, s1, y1, d0, d1, f, sf);
    else if (c.room > 8 && c.w.allow >= 16) { c.g.surf(sf); member(c.g, c.f, s0, y0, s1, y1, d1, f & 11, 0.7); }
  };
  for (let i = 0; i < G; i++) {
    const a = m + i * (gw + pier), b = a + gw;
    if (i < G - 1) c.solid(b, b + pier, h0, h1);
    const n = Math.max(1, Math.round(gw / L.bay)), k = (n * L.bay) / gw, bw = gw / n;
    if (back > 0.02) { c.g.surf(L.wall); reveal(L.ctx, c.f, { s0: a, h0, s1: b, h1 }, back); }
    const ao = L.curtain ? 1 : back > 0.2 ? 0.92 : 0.97;
    c.pieces.push({ s0: a, s1: b, h0, h1, d: -back, slot: L.slot, uv: [-a * k + i * 3 * L.bay, 0, k], ao, depth: 0.15, sills: false, bay: L.bay });
    if (!near) continue;
    const cost = (n + c.rows) * 6;
    if (S !== 'curtain' && L.dep > 0.1 && c.room > cost * 0.5) {
      const pw = Math.max(0.06, L.c[0] * bw), st = c.room > cost + 100 ? 1 : 2;
      for (let q = st; q < n; q += st) c.mem(a + q * bw - pw, h0, a + q * bw + pw, h1, -back, -back + Math.min(L.dep, 0.4), 3, L.trim);
      if (S === 'lattice' && c.room > c.rows * 6 + 80) for (let q = c.k0 + 1; q < L.nf; q++) {
        const y0 = (q - 1 + L.c[3]) * F, y1 = (q + L.c[2]) * F;
        if (y0 > h0 && y1 < h1) c.mem(a, y0, b, y1, -back, -back + Math.min(L.dep, 0.4) * 0.7, 13, L.trim);
      }
    }
    if (D.infill) {
      // opaque infill panels scattered over the glazing in short vertical runs
      const rows = Math.round((h1 - h0) / (F / 2)), rh = (h1 - h0) / rows, grp = c.room > n * rows * 2 * D.infill + 100 ? 1 : 2;
      c.g.surf(L.wall);
      for (let q = 0; q < n; q += grp) for (let r = 0; r < rows;) {
        const run = Math.min(rows - r, 1 + Math.floor(c.r.next() * 4));
        if (c.r.next() < D.infill) { c.g.color(shadeHex(D.wall, 0.9 + c.r.next() * 0.14)); c.g.rect(c.f, a + q * bw + 0.05, h0 + r * rh + 0.05, a + Math.min(n, q + grp) * bw - 0.05, h0 + (r + run) * rh - 0.05, 0.03 - back); }
        r += run;
      }
    }
    if (D.bandEvery) for (let q = c.k0 + D.bandEvery; q < L.nf; q += D.bandEvery) c.mem(a, q * F - (D.bandH ?? 1) / 2, b, q * F + (D.bandH ?? 1) / 2, -back, out, 13, L.trim);
  }
  if (near && S === 'curtain' && !m && c.room > 40) {
    // slim coping and a flashing over the ground floor
    c.mem(0, c.h1 - 0.25, c.len, c.h1, 0, 0.08, 9, L.wall);
    if (c.k0 === 0) c.mem(0, c.h0 - 0.1, c.len, c.h0 + 0.2, 0, 0.1, 13, L.wall);
  } else if (near && m > 0.3 && S !== 'curtain') bar(0, c.h1 - 0.3, c.len, c.h1, 0, 0.12, 9, L.trim);
}

/** Tall, staggered cladding panels with fine joints and a few narrow slots. */
function panels(c: Comp) {
  const L = c.L, F = c.F, g = c.g, f = c.f, foot = c.k0 === 0 ? (L.d.foot ?? 0) * F : 0, h0 = c.h0 + foot;
  if (foot) c.field(0, c.len, 0, { slot: L.alt, k1: c.k0 + Math.round(foot / F) });
  c.solid(0, c.len, c.w.lo, c.h0);
  const n = Math.max(1, Math.round(c.len / 1.3)), w = c.len / n, ph = F * 1.5;
  if (c.room < (n * (c.h1 - h0) / ph) * 4 + 100) { c.solid(0, c.len, h0, c.h1); return; }
  for (let i = 0; i < n; i++) {
    const s0 = i * w, s1 = s0 + w, shift = ((i * 7) % 5) / 5 * ph;
    for (let y = h0 - shift, k = 0; y < c.h1 - 0.05; y += ph, k++) {
      const y0 = Math.max(h0, y), y1 = Math.min(c.h1, y + ph);
      g.surf(L.wall); g.color(shadeHex(L.p.wall, 0.96 + c.r.next() * 0.07)); g.rect(f, s0, y0, s1, y1);
      if (y0 > h0) { g.surf(L.accent); g.rect(f, s0, y0 - 0.02, s1, y0 + 0.02, 0.01); }
      if (i % 6 === 3 && k % 3 === 1 && y1 - y0 > 3) g.pane(f, L.alt, s0 + w * 0.3, y0 + 0.8, s1 - w * 0.3, y0 + 3, 0.02, { seed: i * 31 + k * 7 });
    }
    if (i) { g.surf(L.accent); g.rect(f, s0 - 0.02, h0, s0 + 0.02, c.h1, 0.01); }
  }
  c.mem(0, h0 - 0.15, c.len, h0 + 0.1, 0, 0.15, 13, L.trim);
}

/** One shutter leaf hinged at `s`, swung `ang` radians off the wall toward `dir`. */
function leaf(g: Sink, f: Frame, s: number, dir: number, w: number, h0: number, h1: number, ang: number, col: Hex, full: boolean) {
  const cs = Math.cos(ang) * dir, sn = Math.sin(ang);
  // outward normal of the face seen from the street
  const ns = -sn * dir, nd = Math.cos(ang);
  const Q = (u0: number, u1: number, v0: number, v1: number, o: number) => {
    const P = (u: number, v: number) => at(f, s + cs * u + ns * o, v, 0.05 + sn * u + nd * o);
    if (dir > 0) { g.quad(P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)); } else g.quad(P(u1, v0), P(u0, v0), P(u0, v1), P(u1, v1));
    if (o === 0) { if (dir > 0) g.quad(P(u1, v0), P(u0, v0), P(u0, v1), P(u1, v1)); else g.quad(P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)); }
  };
  g.surf({ mat: 'paint', color: col, rough: 0.4 }); Q(0, w, h0, h1, 0);
  if (!full) return;
  g.surf({ mat: 'louvre', color: shadeHex(col, 0.8), rough: 0.4 });
  const mid = (h0 + h1) / 2;
  Q(0.08, w - 0.08, h0 + 0.1, mid - 0.05, 0.012); Q(0.08, w - 0.08, mid + 0.05, h1 - 0.1, 0.012);
}

/** Tall windows flanked by open louvred shutters, with a string course on each floor. */
function shutters(c: Comp) {
  const L = c.L, F = c.F, m = edgeM(c), a = m, b = c.len - m, g = c.g, f = c.f;
  c.margins(m, m);
  const n = c.field(a, b, 0, { depth: 0.15, sills: true }), bw = (b - a) / n, [x0, x1, y0, y1] = L.c;
  for (let k = c.k0; k <= L.nf; k++) c.mem(0, k * F - 0.14, c.len, k * F + 0.12, 0, 0.16, 13, L.trim);
  const w = Math.min(((x1 - x0) * bw) / 2, x0 * bw - 0.05), full = c.room > n * c.rows * 22, rows = Math.min(c.rows, Math.floor(c.room / (n * 12)));
  const swing = 0.35 + L.v * 0.8;
  for (let k = c.k0; k < c.k0 + rows; k++) for (let i = 0; i < n; i++) {
    const s0 = a + (i + x0) * bw, s1 = a + (i + x1) * bw, h0 = (k + y0) * F, h1 = (k + y1) * F;
    const col = shadeHex(L.p.accent, 0.94 + c.r.next() * 0.1);
    leaf(g, f, s0 - 0.03, -1, w, h0, h1, swing + c.r.range(-0.15, 0.15), col, full);
    leaf(g, f, s1 + 0.03, 1, w, h0, h1, swing + c.r.range(-0.15, 0.15), col, full);
    g.surf(L.trim); member(g, f, s0 - 0.12, h0 - 0.12, s1 + 0.12, h0, 0.14, 5);
  }
}

/** Spandrel filling the corners above a segmental arch that springs at `hs` and rises `rise`. */
export function archHead(g: Sink, f: Frame, s0: number, s1: number, hs: number, rise: number, top: number, d0: number, d1: number, seg = 8) {
  const P = (i: number): Vec2 => { const t = Math.PI * (1 - i / seg); return [(s0 + s1) / 2 + (Math.cos(t) * (s1 - s0)) / 2, hs + Math.sin(t) * rise]; };
  for (let i = 0; i < seg; i++) {
    const [a, ya] = P(i), [b, yb] = P(i + 1);
    g.quad(at(f, a, ya, d1), at(f, b, yb, d1), at(f, b, top, d1), at(f, a, top, d1));
    g.quad(at(f, a, ya, d0), at(f, b, yb, d0), at(f, b, yb, d1), at(f, a, ya, d1), [0.6, 0.6, 0.8, 0.8]);
  }
}

/** Arched windows with pilasters. */
function arches(c: Comp) {
  const L = c.L, F = c.F, m = edgeM(c), a = m, b = c.len - m;
  c.margins(m, m);
  const n = c.field(a, b, 0), bw = (b - a) / n;
  for (let i = 0; i <= n; i++) c.mem(a + i * bw - 0.2, c.h0, a + i * bw + 0.2, c.h1, 0, 0.15, 3, L.trim);
  for (let k = c.k0; k <= L.nf; k++) c.mem(0, k * F - 0.15, c.len, k * F + 0.12, 0, 0.2, 13, L.trim);
}

/** Hong Lim Complex: a white colonnade storey under a row of wide segmental arches. */
function honglim(c: Comp) {
  const L = c.L, F = c.F, g = c.g, f = c.f;
  c.solid(0, c.len, c.w.lo, c.h0);
  const n = Math.max(1, Math.round(c.len / 6)), bw = c.len / n, pw = 0.6;
  const d = L.near ? 0.8 : 0.5, seg = L.near ? (c.room > n * 60 ? 10 : 5) : 3;
  if (!L.near && (c.len < 12 || c.room < 40)) { g.facade(L.slot); g.rect(f, 0, c.h0, c.len, c.h1); return; }
  for (let k = c.k0; k < L.nf; k++) {
    const y = k * F, top = k === L.nf - 1, sill = y + 1.1, ceil = y + F - 0.6;
    g.facade(L.slot); g.rect(f, 0, sill, c.len, ceil, 0, [0, 0, (n * L.bay) / c.len], 0.95, 0.9);
    g.surf(L.wall);
    member(g, f, -d, y, c.len + d, sill, d, L.near ? 15 : 1, 0.7);
    if (top) {
      const rise = Math.min(1.5, (ceil - sill) * 0.55), hs = ceil - rise;
      for (let i = 0; i < n; i++) {
        if (!L.near) {
          // two sloped haunches stand in for the arch
          const l = i * bw + pw, r = (i + 1) * bw - pw, mid = (l + r) / 2, P = (s: number, h: number) => at(f, s, h, d);
          g.quad(P(l, hs), P(mid, ceil), P(mid, y + F), P(l, y + F)); g.quad(P(mid, ceil), P(r, hs), P(r, y + F), P(mid, y + F));
          g.rect(f, i * bw - pw, sill, l, y + F, d); if (i === n - 1) g.rect(f, r, sill, c.len + d, y + F, d);
          continue;
        }
        archHead(g, f, i * bw + pw, (i + 1) * bw - pw, hs, rise, y + F, 0, d, seg);
        member(g, f, i ? i * bw : -d, sill, i * bw + pw, y + F, d, 3); member(g, f, (i + 1) * bw - pw, sill, i < n - 1 ? (i + 1) * bw : c.len + d, y + F, d, 3);
      }
    } else {
      member(g, f, -d, ceil, c.len + d, y + F, d, L.near ? 11 : 1, 0.6);
      const cols = L.near ? n * 2 : n;
      for (let i = 0; i <= cols; i++) { const s = clamp((i * c.len) / cols, 0.2, c.len - 0.2); member(g, f, s - 0.3, sill, s + 0.3, ceil, d - 0.05, L.near ? 3 : 1); }
    }
  }
}

/** Mostly solid end wall of a slab with one window strip. */
function side(c: Comp) {
  const L = c.L, keep = clamp(c.len * 0.28, 1.8, 5), mid = c.len * (L.v < 0.5 ? 0.5 : L.flip ? 0.35 : 0.65);
  const a = clamp(mid - keep / 2, 0.8, c.len - keep - 0.8), b = a + keep, back = Math.min(c.w.maxBack, 0.5);
  c.margins(a, c.len - b);
  c.field(a, b, back);
  c.mem(a - 0.2, c.h0 - 0.2, b + 0.2, c.h0, 0, 0.2, 13, L.trim);
}

const AC_TONES = ['#c4c1b8', '#b6b3aa', '#cbcac4', '#a8a69e'];
const CLOTH = ['#cfcac0', '#8e98a2', '#a88a80', '#7c8078', '#b8ae98'];

/** Everyday clutter: condensers, downpipes and belongings on galleries. */
function clutter(c: Comp) {
  const L = c.L, g = c.g, f = c.f, F = c.F, r = c.r; if (c.room < 60) return;
  const q = c.pieces[0]; if (!q) return;
  if (L.curtain) return;
  const hs = L.c[2] * F, bw = q.bay / q.uv[2], n = Math.round((q.s1 - q.s0) / bw);
  const rows = Math.min(c.rows, 8);
  let used = 0;
  const cap = Math.min(16, Math.floor(c.room / 20));
  const flatWall = q.d > -0.05 && (L.scheme === 'punched' || L.scheme === 'shutters' || L.scheme === 'arches');
  if (L.scheme === 'gallery' && !c.w.flank) {
    const out = L.dep + q.d, homes = L.p.interior === 'home';
    for (let k = c.k0; k < c.k0 + rows && used < cap; k++) for (let i = 0; i < n && used < cap; i++) {
      if (!r.chance(0.2)) continue;
      const s = q.s0 + (i + r.range(0.25, 0.75)) * bw, y = k * F, kind = homes ? r.int(0, 2) : r.int(1, 2); used++;
      if (kind === 0) {
        // laundry on a pole under the slab
        const w = Math.min(1.6, bw * 0.5), s0 = clamp(s - w / 2, q.s0 + 0.3, q.s1 - w - 0.3);
        for (let t = 0; t < 3; t++) { g.surf('fabric', r.pick(CLOTH), 0.8); g.rect(f, s0 + (t * w) / 3, y + F - 1.3 - r.range(0, 0.3), s0 + ((t + 0.85) * w) / 3, y + F - 0.6, out - 0.35); }
      } else if (kind === 1) {
        g.surf({ mat: 'foliage', color: '#5e6e48' }); member(g, f, s - 0.5, y + 0.3, s + 0.5, y + r.range(1.2, 1.5), out - 0.25, 5, 0.6, out - 0.7);
      } else condenser(g, { ...f, x: f.x + f.nx * q.d, z: f.z + f.nz * q.d }, s, y + 0.1, r.pick(AC_TONES), true);
    }
  } else if (L.ac > 0.02 && hs >= 0.6 && (flatWall || L.scheme === 'bands' || L.scheme === 'bays' || L.scheme === 'lattice')) {
    const dens = L.ac * (flatWall ? 1 : 0.6);
    for (let k = c.k0; k < c.k0 + rows && used < cap; k++) for (let i = 0; i < n && used < cap; i++) {
      if (!r.chance(dens)) continue;
      const s = q.s0 + (i + r.range(0.35, 0.65)) * bw;
      // on recessed fields the unit sits on the ledge in front of the glass
      const fr = flatWall ? f : { ...f, x: f.x + f.nx * q.d, z: f.z + f.nz * q.d };
      condenser(g, fr, s, k * F + (flatWall ? Math.max(0.08, hs - 0.78) : hs), r.pick(AC_TONES), true); used++;
    }
  }
  if (flatWall && hs > 0.5) {
    // faint run-off under some sills, and the odd vent grille
    const clear = L.p.wall, dark = mixHex(clear, '#6a6c6c', 0.2), half = ((L.c[1] - L.c[0]) * bw) / 2;
    let left = Math.min(14, Math.floor(c.room / 12));
    for (let k = c.k0; k < c.k0 + rows && left > 0; k++) for (let i = 0; i < n && left > 0; i++) {
      const s = q.s0 + (i + 0.5) * bw, y = k * F + hs - 0.12, u = r.next();
      if (u < 0.4) { g.surf(L.wall); stain(g, f, s + r.range(-0.3, 0.3) * half, y, half * 0.6, Math.min(hs - 0.15, r.range(0.4, 0.8)), 0.015, dark, clear, 0); left--; }
      else if (u > 0.93 && L.c[0] * bw > 0.6 && L.scheme !== 'shutters') { g.surf({ mat: 'louvre', color: '#8a8c8c' }); member(g, f, q.s0 + i * bw + 0.1, k * F + F * 0.6, q.s0 + i * bw + 0.5, k * F + F * 0.6 + 0.3, 0.05, 11); left--; }
    }
  }
  // downpipe in the solid margin
  const mw = q.s0;
  if (mw > 0.7 && c.room > 30 && L.d.mat !== 'metal') {
    const s = L.flip ? mw * 0.35 : c.len - mw * 0.35;
    if (L.scheme !== 'portal' && (L.flip || c.len - q.s1 > 0.7)) {
      g.surf({ mat: 'paint', color: shadeHex(L.p.wall, 0.88), rough: 0.3 }); member(g, f, s - 0.06, c.h0, s + 0.06, c.h1, 0.16, 3, 0.6, 0.04);
    }
  }
}

/** Mid-distance version: the same layout with a handful of members. */
function coarse(c: Comp) {
  const L = c.L, g = c.g, f = c.f, F = c.F, S = L.scheme;
  const m = c.w.flank ? c.len * 0.36 : S === 'portal' ? clamp(c.len * 0.08, 0.8, 2.2) : edgeM(c);
  const a = m, b = c.len - m, d = L.dep * 0.8;
  c.margins(m, m);
  const n = Math.max(1, Math.round((b - a) / L.bay)), k = (n * L.bay) / (b - a), bw = (b - a) / n;
  if (S === 'panels' && !c.w.flank) { c.solid(a, b, c.h0, c.h1); return; }
  g.facade(S === 'portal' ? L.alt : L.slot);
  g.rect(f, a, c.h0, b, c.h1, 0, [-a * k, 0, k], 0.94, 0.94);
  if (c.w.flank || c.room < 12 || c.w.allow < 16) return;
  const col = (s: Surf) => g.surf(s);
  if (S === 'shutters') {
    g.surf({ mat: 'paint', color: L.p.accent });
    let left = Math.min(c.room, 40);
    for (let q = c.k0; q < L.nf && left >= 2; q++) for (let i = 0; i < n && left >= 4; i++) {
      const s0 = a + (i + L.c[0]) * bw, s1 = a + (i + L.c[1]) * bw, w = (s1 - s0) / 2;
      g.rect(f, s0 - w, (q + L.c[2]) * F, s0, (q + L.c[3]) * F, 0.08); g.rect(f, s1, (q + L.c[2]) * F, s1 + w, (q + L.c[3]) * F, 0.08); left -= 4;
    }
    return;
  }
  if (S === 'punched' || S === 'arches') return;
  col(L.trim);
  member(g, f, a - 0.3, c.h1 - 0.5, b + 0.3, c.h1, d, 9, 0.7);
  if (c.room < 12) return;
  if (S !== 'bands') { member(g, f, a - 0.4, c.h0, a + 0.2, c.h1 - 0.5, d, 3); member(g, f, b - 0.2, c.h0, b + 0.4, c.h1 - 0.5, d, 3); }
  let left = Math.min(c.room, 32);
  if (S === 'bands' || S === 'gallery' || S === 'eggcrate') {
    col(L.trim);
    const step = Math.max(1, Math.ceil((c.rows * 4) / Math.max(4, left)));
    for (let q = c.k0 + step; q < L.nf && left >= 4; q += step) { member(g, f, a, q * F - 0.5, b, q * F + 0.6, d, 9, 0.5); left -= 4; }
  } else if (S === 'bays' || S === 'blades' || S === 'oriel' || S === 'screen') {
    col(S === 'screen' ? L.metal : L.trim);
    const cnt = Math.max(1, Math.min(Math.floor(left / 6), Math.round((b - a) / (S === 'oriel' ? 7 : 8))));
    const hw = S === 'screen' ? (b - a) / cnt / 4 : S === 'oriel' ? 1.4 : 0.5;
    for (let i = 0; i < cnt && left >= 6; i++) { const s = a + ((i + 0.5) * (b - a)) / cnt; member(g, f, s - hw, c.h0, s + hw, c.h1 - 0.6, d, 3, 0.5); left -= 6; }
  } else if (S === 'portal' && c.rows >= 9 && L.v > 0.4) {
    const q = c.k0 + Math.round(c.rows * 0.5); member(g, f, a, q * F - 0.6, b, q * F + 0.6, d, 9);
  } else if (S === 'checker') {
    col(L.trim);
    for (let q = c.k0; q < L.nf && left >= 2; q += 2) for (let i = Math.floor(q / 2) % 2; i < n && left >= 2; i += 2) { g.rect(f, a + i * bw, q * F, a + (i + 1) * bw, q * F + 1, 0.1); left -= 2; }
  }
}

/** Clean painted flank wall: smooth render, a plinth line and at most one restrained feature. */
export function flank(L: Look, f: Frame, s0: number, s1: number, lo: number, hi: number, seed: number, feature: boolean) {
  const g = L.g, w = s1 - s0; if (w < 0.01 || hi - lo < 0.01) return;
  const keep = g.baseSlot;
  if (L.near) g.baseSlot = L.spec({ grime: 0.8, wear: 0.2 });
  flankBody(L, f, s0, s1, lo, hi, seed, feature);
  g.baseSlot = keep;
}
function flankBody(L: Look, f: Frame, s0: number, s1: number, lo: number, hi: number, seed: number, feature: boolean) {
  const g = L.g, w = s1 - s0;
  g.surf({ mat: 'paint', color: L.p.wall, rough: 0.3 });
  if (!L.near || !feature || w < 6 || hi - lo < 5 || g.triCount > L.lim.base) { g.rect(f, s0, lo, s1, hi); return; }
  // faint weathering under the coping and where the wall meets the roof below
  const soft = mixHex(L.p.wall, '#6a6c6e', 0.1);
  grad(g, f, s0, lo, s1, lo + 1.5, 0, soft, L.p.wall, 0, 0.85, 1);
  g.rect(f, s0, lo + 1.5, s1, hi - 2);
  grad(g, f, s0, hi - 2, s1, hi, 0, L.p.wall, soft);
  const r = charRng(seed, 9), kind = r.int(0, 3), h0 = Math.max(lo, 0), mid = (s0 + s1) / 2;
  g.surf({ mat: 'paint', color: L.p.trim });
  member(g, f, s0, hi - 0.35, s1, hi, 0.12, 9);
  if (kind === 0) {
    // a stack of condensers on brackets
    const s = s0 + w * 0.3;
    for (let k = Math.ceil(h0 / L.F); (k + 1) * L.F <= hi && k < 8; k += 1 + (k % 2)) condenser(g, f, s, k * L.F + 0.4, AC_TONES[k % 4], false);
  } else if (kind === 1 && w > 8) {
    // stair slot windows
    const s = s0 + w * (L.flip ? 0.3 : 0.7);
    for (let k = Math.ceil(h0 / L.F); (k + 1) * L.F <= hi + 0.1 && k < 14; k++) {
      const o: Opening = { s0: s - 0.4, h0: k * L.F + 0.8, s1: s + 0.4, h1: k * L.F + Math.min(2.6, L.F - 0.5) };
      g.pane(f, L.slot, o.s0, o.h0, o.s1, o.h1, 0.03);
      g.surf({ mat: 'paint', color: L.p.trim }); member(g, f, o.s0 - 0.1, o.h0 - 0.12, o.s1 + 0.1, o.h0, 0.15, 5);
    }
  } else if (kind === 2) {
    // shallow raised frame
    const i = Math.min(1.5, w * 0.12);
    member(g, f, s0 + i, h0 + 0.8, s0 + i + 0.4, hi - 1, 0.1, 3); member(g, f, s1 - i - 0.4, h0 + 0.8, s1 - i, hi - 1, 0.1, 3);
    member(g, f, s0 + i, h0 + 0.8, s1 - i, h0 + 1.2, 0.11, 5); member(g, f, s0 + i, hi - 1.4, s1 - i, hi - 1, 0.11, 9);
  } else if (w > 10) {
    g.surf({ mat: 'paint', color: shadeHex(L.p.wall, 0.95) }); g.rect(f, mid - w * 0.3, h0 + 1, mid + w * 0.3, hi - 1.2, 0.03);
  }
  // rainwater pipe and a small vent
  const ps = L.flip ? s1 - 0.6 : s0 + 0.6;
  g.surf({ mat: 'paint', color: shadeHex(L.p.wall, 0.85) }); member(g, f, ps - 0.07, lo, ps + 0.07, hi - 0.35, 0.18, 3, 0.6, 0.04);
  g.surf({ mat: 'louvre', color: '#77787a' }); member(g, f, mid + w * 0.1, hi - 2.6, mid + w * 0.1 + 0.7, hi - 2.1, 0.08, 11);
}
