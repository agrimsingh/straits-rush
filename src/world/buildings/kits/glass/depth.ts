// Modelled facade relief for towers whose skin is drawn by hand. The main members (fins, slab edges,
// recessed openings) sit in the near mesh so they cast shadows at chase distance; finer mullions,
// transoms, sills and contact shade fill the close tier over the lower floors.
import { closeOnly } from '../../core/detail';
import { clamp, shadeHex } from '../../core/geom';
import { K_FACADE, K_WEAR, K_WEAR_F } from '../../core/sink';
import type { Frame, Sink, Surf } from '../../core/sink';
import type { Hex } from '../../core/types';
import { lowAO } from './common';
import type { T } from './common';
import { hash2 } from './finish';
import { boxPr, layoutOf, post, postEnd, rail, railEnds } from './relief';
import type { Hole, Layout, RFace } from './relief';
import { nearestRoute } from './tier';

type Run = [number, number];

/** One face with the grid the shader draws on it. Heights are in the face's frame. */
export interface Grid {
  fc: RFace; f: Frame; L: Layout; slot: number; len: number; lo: number; hi: number;
  /** region of the face that takes relief */
  s0: number; s1: number;
  u0: number; k: number;
  /** frame position of facade coordinate u */
  S: (u: number) => number;
  /** frame height of floor i */
  Y: (i: number) => number;
  c0: number; c1: number; i0: number; i1: number;
  sill: number; head: number; ax: number;
  /** extension of rails past each end, closing convex corners */
  ext: [number, number];
  /** lower is seen sooner */
  order: number;
}

export function gridOf(t: T, fc: RFace, y1: number, slot = fc.slot, clip?: { s0?: number; s1?: number; lo?: number; hi?: number; holes?: Hole[] }): Grid {
  const L = layoutOf(t.g, slot), f = fc.f, e = fc.e, len = e.len;
  const nb = Math.max(1, Math.round(len / fc.bay)), k = fc.fits ? (nb * fc.bay) / len : 1, u0 = fc.fits ? Math.ceil(fc.off / fc.bay) * fc.bay : fc.off;
  const lo = Math.max(fc.lo - f.y, clip?.lo ?? -1e9), hi = Math.min(y1 - f.y, clip?.hi ?? 1e9), s0 = clip?.s0 ?? 0, s1 = clip?.s1 ?? len;
  const all = t.part.edges, n = all.length;
  const wrap = (q: number) => {
    const o = all[(e.i + q + n) % n]; if (!o || all[e.i]?.a !== e.a) return 0;
    const [a, b] = q < 0 ? [o, e] : [e, o], turn = a.t[0] * b.n[0] + a.t[1] * b.n[1], dot = a.t[0] * b.t[0] + a.t[1] * b.t[1];
    return turn > 0.02 ? Math.min(1, turn / (1 + dot)) : 0;
  };
  const x = (e.a[0] + e.b[0]) / 2, z = (e.a[1] + e.b[1]) / 2, r = nearestRoute(x, z, 400);
  const facing = ((r.x - x) * e.n[0] + (r.z - z) * e.n[1]) / (r.d || 1) > -0.1;
  return {
    fc: clip?.holes ? { ...fc, ns: [...fc.ns, ...clip.holes] } : fc, f, L, slot, len, lo, hi, s0, s1, u0, k,
    S: (u) => (u - u0) / k, Y: (i) => t.v0 + i * L.floor - f.y,
    c0: Math.floor((u0 + s0 * k) / L.bay + 1e-3), c1: Math.ceil((u0 + s1 * k) / L.bay - 1e-3),
    i0: Math.floor((f.y + lo - t.v0) / L.floor + 1e-3), i1: Math.ceil((f.y + hi - t.v0) / L.floor - 1e-3),
    sill: L.sill * L.floor, head: (L.sill + L.wy) * L.floor, ax: (0.5 - L.wx / 2) * L.bay,
    ext: [s0 > 0.01 ? 0 : wrap(-1), s1 < len - 0.01 ? 0 : wrap(1)],
    order: r.d + (facing ? 0 : 150) + (e.front ? -30 : 0) - e.rank * 30 - len * 0.5,
  };
}

const cut = (r: Run[], a: number, b: number, min = 0.3): Run[] => r.flatMap(([u, v]) => (b <= u || a >= v ? [[u, v]] : [[u, a], [b, v]].filter(([i, j]) => j - i > min)) as Run[]);
/** Free vertical runs at s. */
export function rises(G: Grid, s: number, a = G.lo, b = G.hi): Run[] {
  let r: Run[] = b - a > 0.3 ? [[a, b]] : [];
  for (const m of G.fc.ns) if (s > m.s0 - 0.2 && s < m.s1 + 0.2) r = cut(r, m.h0 - G.f.y, m.h1 - G.f.y);
  return r;
}
/** Free horizontal runs between heights a and b. */
export function spans(G: Grid, a: number, b: number, s0 = G.s0, s1 = G.s1): Run[] {
  let r: Run[] = s1 - s0 > 0.3 ? [[s0, s1]] : [];
  for (const m of G.fc.ns) if (m.h1 - G.f.y > a && m.h0 - G.f.y < b) r = cut(r, m.s0, m.s1);
  return r;
}
const open = (G: Grid, s0: number, s1: number, a: number, b: number) => !G.fc.ns.some((m) => m.s0 < s1 && m.s1 > s0 && m.h0 - G.f.y < b && m.h1 - G.f.y > a);

/** Positions of the upright bars of the glazing, with their index across the face. */
export function bars(G: Grid, s0 = G.s0, s1 = G.s1): { s: number; n: number }[] {
  const { L } = G, out: { s: number; n: number }[] = [], pane = (L.wx * L.bay) / L.sx;
  for (let c = G.c0; c <= G.c1; c++) for (let j = 0; j < L.sx; j++) {
    const s = G.S(c * L.bay + (j ? G.ax + j * pane : 0));
    if (s >= s0 && s < s1 && s > G.s0 + 0.12 && s < G.s1 - 0.12) out.push({ s, n: c * L.sx + j });
  }
  return out;
}

// ---------- members ----------

/** Finish of a member. Flanks take a darker tone so the section reads in shade. */
export interface Finish { col: Hex; surf?: Surf; flank?: number; rough?: number }
const paint = (g: Sink, F: Finish, k = 1) => g.surf({ mat: 'paint', rough: F.rough ?? 0.1, ...F.surf, color: k === 1 ? F.col : shadeHex(F.col, k) });

/** Upright member of rectangular section. */
export function upright(g: Sink, f: Frame, s: number, a: number, b: number, w: number, d: number, F: Finish, bevel = 0, caps = false) {
  if (b - a < 0.1) return;
  const c = Math.min(bevel, w * 0.6, d * 0.4), l = s - w, r = s + w;
  paint(g, F, F.flank ?? 0.86);
  post(g, f, a, b, [[l, 0], [l, d - c]], 0.5); post(g, f, a, b, [[r, d - c], [r, 0]], 0.5);
  paint(g, F);
  post(g, f, a, b, c ? [[l, d - c], [l + c, d], [r - c, d], [r, d - c]] : [[l, d], [r, d]], 1);
  if (caps) postEnd(g, f, l, r, a, d, false);
}

/** Level member of rectangular section. */
export function level(g: Sink, f: Frame, s0: number, s1: number, a: number, b: number, d: number, F: Finish, bevel = 0, ends = false) {
  if (s1 - s0 < 0.1 || b - a < 0.02) return;
  const c = Math.min(bevel, (b - a) * 0.3, d * 0.4);
  paint(g, F, F.flank ?? 0.86);
  rail(g, f, s0, s1, [[a, 0], [a, d - c]], 0.5); rail(g, f, s0, s1, [[b, d - c], [b, 0]], 0.6);
  if (ends) railEnds(g, f, s0, s1, a, b, d - c);
  paint(g, F);
  rail(g, f, s0, s1, c ? [[a, d - c], [a + c, d], [b - c, d], [b, d - c]] : [[a, d], [b, d]], 1);
}

/** Level member across every free span of a grid, wrapped round convex corners. */
export function across(g: Sink, G: Grid, a: number, b: number, d: number, F: Finish, bevel = 0, s0 = G.s0, s1 = G.s1) {
  for (const [u, v] of spans(G, a, b, s0, s1)) {
    const p = u <= G.s0 + 0.01 ? G.ext[0] * d : 0, q = v >= G.s1 - 0.01 ? G.ext[1] * d : 0;
    level(g, G.f, u - p, v + q, a, b, d, F, bevel, d > 0.25 && (u > 0.01 || v < G.len - 0.01));
  }
}

/**
 * Soft contact shade on the wall behind a member. `k` gives the strength at the four corners
 * (bottom left, bottom right, top right, top left); `stain` adds run-off on plain walls.
 */
export function shade(t: T, G: Grid, s0: number, a: number, s1: number, b: number, k: [number, number, number, number], d = 0, stain = 0) {
  if (s1 - s0 < 0.05 || b - a < 0.05) return;
  const g = t.g, f = G.f, vo = d === 0 ? t.v0 : g.groundY, ao = lowAO(t, f.y + (a + b) / 2);
  if (d === 0) g.facade(G.slot);
  const P: Run[] = [[s0, a], [s1, a], [s1, b], [s0, b]];
  const i = g.vertexCount;
  for (let q = 0; q < 4; q++) {
    const [s, h] = P[q], m = 1 - 0.5 * clamp(k[q], 0, 1);
    g.vtx(f.x + f.tx * s + f.nx * d, f.y + h, f.z + f.tz * s + f.nz * d, f.nx * m, stain * k[q], f.nz * m, d === 0 ? G.u0 + s * G.k : s, f.y + h - vo, d === 0 ? ao : 1);
  }
  const K = g.raw().kind;
  for (let q = 0; q < 4; q++) K[(i + q) * 4] = K[(i + q) * 4] === K_FACADE ? K_WEAR_F : K_WEAR;
  g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
}
const under = (t: T, G: Grid, s0: number, s1: number, h: number, d: number) => {
  const k = clamp(0.4 + d * 1.2, 0.5, 1), len = clamp(d * 2.2, 0.4, 1.6);
  for (const [u, v] of spans(G, h - len, h, s0, s1)) shade(t, G, u, Math.max(G.lo, h - len), v, h, [0, 0, k, k]);
};
const beside = (t: T, G: Grid, s: number, a: number, b: number, w: number, d: number) => {
  const k = clamp(0.3 + d, 0.4, 0.9), len = clamp(d * 1.3, 0.25, 0.8);
  shade(t, G, Math.max(G.s0, s - w - len), a, s - w, b, [0, k, k, 0]); shade(t, G, s + w, a, Math.min(G.s1, s + w + len), b, [k, 0, 0, k]);
};

// ---------- close tier ----------

const spentClose = new WeakMap<object, number>();
/** Close triangles left for relief on this building. */
function closeLeft(t: T) {
  if (!t.ctx.close || t.lod) return 0;
  return (t.high ? (t.tier > 2 ? 60000 : 40000) : 16000) - (spentClose.get(t.ctx) ?? 0);
}
/** Highest frame height the close tier dresses. */
const closeTop = (t: T, G: Grid) => Math.min(G.hi, t.ctx.b.groundY + (t.high ? 120 : 95) - G.f.y);

/** Run `fn` over pieces of the lower floors, lowest first across all faces, as close chunks. */
export function near(t: T, grids: Grid[], fn: (G: Grid, s0: number, s1: number, i0: number, i1: number) => void) {
  if (closeLeft(t) <= 0) return;
  const g = t.g, c0 = g.closeTris, cap = closeLeft(t);
  const use = grids.filter((G) => G.s1 - G.s0 > 3 && closeTop(t, G) - G.lo > 2).sort((a, b) => a.order - b.order);
  const rows = 4;
  for (let band = 0; band < 12; band++) for (const G of use) {
    const top = closeTop(t, G), fl = G.L.floor, a = G.i0 + band * rows;
    let b = a; while (b < a + rows && G.Y(b) < top - fl * 0.3) b++;
    if (b === a) continue;
    const n = Math.ceil((G.s1 - G.s0) / 24), w = (G.s1 - G.s0) / n;
    for (let q = 0; q < n; q++) {
      if (g.closeTris - c0 > cap) { spentClose.set(t.ctx, (spentClose.get(t.ctx) ?? 0) + g.closeTris - c0); return; }
      closeOnly(t.ctx, () => fn(G, G.s0 + q * w, G.s0 + (q + 1) * w, a, b));
    }
  }
  spentClose.set(t.ctx, (spentClose.get(t.ctx) ?? 0) + g.closeTris - c0);
}

// ---------- curtain walls ----------

export interface Up extends Finish {
  /** projection and half width */
  d: number; w: number;
  /** one on every nth bar of the glazing */
  every?: number;
  bevel?: number;
}
export interface Across extends Finish {
  d: number;
  /** half thickness, and height above the floor line in metres */
  th: number; at?: number;
  every?: number; bevel?: number;
}
export interface Curtain {
  /** members in the near mesh */
  up?: Up[]; across?: Across[];
  /** finer members in the close tier */
  fineUp?: Up[]; fineAcross?: Across[];
  /** triangles the near mesh may spend */
  allow?: number;
}

/** Fins, mullions and slab edges on the bars and floor lines of a curtain wall. */
export function curtain(t: T, grids: Grid[], C: Curtain) {
  if (t.lod) return;
  const g = t.g, use = grids.filter((G) => G.s1 - G.s0 > 1.2 && G.hi - G.lo > 1.5).sort((a, b) => a.order - b.order);
  const ups = C.up ?? [], rows = C.across ?? [], allow = C.allow ?? 8000;
  let cost = 0;
  for (const G of use) {
    const nb = ((G.s1 - G.s0) / G.L.bay) * G.L.sx, nf = G.i1 - G.i0;
    for (const m of ups) cost += (nb / (m.every ?? 1)) * (m.bevel ? 10 : 6);
    for (const m of rows) cost += (nf / (m.every ?? 1)) * (m.bevel ? 10 : 6);
  }
  const thin = cost > allow * 1.3 ? 2 : 1, taken = new Set<number>();
  const has = (m: { every?: number }, n: number, x = 1) => n % ((m.every ?? 1) * x) === 0;
  const rowAt = (G: Grid, m: Across, i: number) => { const h = G.Y(i) + (m.at ?? 0); return h - m.th > G.lo + 0.05 && h + m.th < G.hi - 0.05 ? h : NaN; };
  const start = g.triCount;
  for (const G of use) {
    if (g.triCount - start > allow * 1.25) break;
    taken.clear();
    const B = bars(G);
    for (const m of ups) for (const q of B) {
      if (!has(m, q.n, thin) || taken.has(q.n)) continue; taken.add(q.n);
      for (const [a, b] of rises(G, q.s)) upright(g, G.f, q.s, a, b, m.w, m.d, m, thin > 1 ? 0 : m.bevel ?? 0, a > G.lo + 0.1);
    }
    for (const m of rows) for (let i = G.i0; i <= G.i1; i++) {
      const h = rowAt(G, m, i); if (Number.isNaN(h) || !has(m, i, thin)) continue;
      across(g, G, h - m.th, h + m.th, m.d, m, thin > 1 ? 0 : m.bevel ?? 0);
    }
  }
  near(t, use, (G, s0, s1, i0, i1) => {
    const a0 = Math.max(G.lo, G.Y(i0)), b0 = Math.min(G.hi, G.Y(i1)), B = bars(G, s0, s1);
    taken.clear();
    for (const m of ups) for (const q of B) {
      if (!has(m, q.n, thin) || taken.has(q.n)) continue; taken.add(q.n);
      if (m.d >= 0.3) for (const [a, b] of rises(G, q.s, a0, b0)) beside(t, G, q.s, a, b, m.w, m.d);
    }
    for (const m of C.fineUp ?? []) for (const q of B) {
      if (!has(m, q.n) || taken.has(q.n)) continue; taken.add(q.n);
      for (const [a, b] of rises(G, q.s, a0, b0)) upright(g, G.f, q.s, a, b, m.w, m.d, m, m.bevel ?? 0);
    }
    for (let i = i0; i < i1; i++) {
      for (const m of rows) {
        const h = rowAt(G, m, i); if (Number.isNaN(h)) continue;
        if (!has(m, i, thin)) across(g, G, h - m.th, h + m.th, m.d, m, 0, s0, s1);
        if (m.d >= 0.25) under(t, G, s0, s1, h - m.th, m.d);
      }
      for (const m of C.fineAcross ?? []) {
        const h = rowAt(G, m, i); if (Number.isNaN(h) || !has(m, i)) continue;
        across(g, G, h - m.th, h + m.th, m.d, m, m.bevel ?? 0, s0, s1);
      }
    }
  });
}

// ---------- punched walls ----------

export interface Punched {
  /** depth of the reveal */
  d: number;
  wall: Finish;
  /** finish of the spandrels between floors; defaults to the wall */
  spandrel?: Finish;
  /** projecting sill under each opening */
  sill?: Finish & { d: number; th: number };
  frame: Finish;
}

/** Stone piers and spandrels standing proud of the glazing, so every window sits in a recess. */
export function punched(t: T, grids: Grid[], P: Punched) {
  if (t.lod) return;
  const g = t.g, d = P.d, use = grids.filter((G) => G.s1 - G.s0 > 2 && G.hi - G.lo > 2 && G.L.wx < 0.95);
  for (const G of use) {
    const { L, f } = G, pw = G.ax / G.k;
    // piers
    for (let c = G.c0; c <= G.c1; c++) {
      const s = G.S(c * L.bay), a = Math.max(G.s0, s - pw), b = Math.min(G.s1, s + pw); if (b - a < 0.1) continue;
      for (const [u, v] of rises(G, (a + b) / 2)) {
        const e0 = a <= 0.01 ? G.ext[0] * d : 0, e1 = b >= G.len - 0.01 ? G.ext[1] * d : 0;
        upright(g, f, (a - e0 + b + e1) / 2, u, v, (b + e1 - a + e0) / 2, d, P.wall);
      }
    }
    // spandrels sit a touch behind the piers
    const sd = d - 0.04, back = L.floor - G.head, SP = P.spandrel ?? { ...P.wall, col: shadeHex(P.wall.col, 0.97) };
    for (let i = G.i0; i <= G.i1; i++) {
      const a = Math.max(G.lo, G.Y(i) - back), b = Math.min(G.hi, G.Y(i) + G.sill);
      if (b - a > 0.1) across(g, G, a, b, sd, { ...SP, col: shadeHex(SP.col, 0.98 + 0.04 * hash2(i, G.fc.e.i, t.seed + 3)) });
    }
  }
  near(t, use, (G, s0, s1, i0, i1) => {
    const { L, f } = G, pane = (L.wx * L.bay) / L.sx, sd = d - 0.04, SP = P.spandrel ?? { ...P.wall, col: shadeHex(P.wall.col, 0.97) };
    for (let i = i0; i < i1; i++) {
      const h0 = G.Y(i) + G.sill, h1 = G.Y(i) + G.head; if (h0 < G.lo || h1 > G.hi) continue;
      for (let c = G.c0; c < G.c1; c++) {
        const a = G.S(c * L.bay + G.ax), b = G.S((c + 1) * L.bay - G.ax), m = (a + b) / 2;
        if (m < s0 || m >= s1 || a < G.s0 || b > G.s1 || !open(G, a, b, h0, h1)) continue;
        // sash frame and glazing bars inside the reveal
        paint(g, P.frame);
        rail(g, f, a, b, [[h1 - 0.1, 0], [h1 - 0.1, 0.14], [h1, 0.14]]); rail(g, f, a, b, [[h0, 0.14], [h0 + 0.1, 0.14], [h0 + 0.1, 0]]);
        post(g, f, h0, h1, [[a, 0.14], [a + 0.1, 0.14], [a + 0.1, 0]]); post(g, f, h0, h1, [[b - 0.1, 0], [b - 0.1, 0.14], [b, 0.14]]);
        for (let j = 1; j < L.sx; j++) { const x = G.S(c * L.bay + G.ax + j * pane); post(g, f, h0, h1, boxPr(x - 0.04, x + 0.04, 0.12)); }
        if (P.sill) {
          const S = P.sill, o = sd + S.d;
          paint(g, S);
          rail(g, f, a - 0.1, b + 0.1, [[h0 - S.th, sd - 0.01], [h0 - S.th, o], [h0, o], [h0 + 0.03, 0.1]], 0.6);
        }
        shade(t, G, a, h1 - Math.min(1.1, (h1 - h0) * 0.6), b, h1, [0, 0, 1, 1]);
        shade(t, G, a, h0, a + 0.45, h1, [0.8, 0, 0, 0.8]); shade(t, G, b - 0.45, h0, b, h1, [0, 0.8, 0.8, 0]);
        // a joint across the pier at each floor line
        const jy = G.Y(i), pw = G.ax / G.k;
        if (jy > G.lo + 0.2) { g.surf('paint', shadeHex(P.wall.col, 0.62)); g.rect(f, Math.max(G.s0, a - pw), jy - 0.015, a - 0.02, jy + 0.015, d + 0.008); g.rect(f, b + 0.02, jy - 0.015, Math.min(G.s1, b + pw), jy + 0.015, d + 0.008); }
        // run-off below some sills
        const r = hash2(c, i, t.seed + G.fc.e.i), drop = Math.min(1.3, (1 - L.wy) * L.floor - 0.3);
        if (r < 0.35 && drop > 0.4 && h0 - drop > G.lo) {
          paint(g, SP);
          const y0 = h0 - drop * (0.6 + r), y1 = h0 - (P.sill?.th ?? 0), k = 0.35 + r * 0.6, e = 0.5;
          shade(t, G, a, y0, a + e, y1, [0, 0, k, 0], sd, 0.6); shade(t, G, a + e, y0, b - e, y1, [0, 0, k, k], sd, 0.6); shade(t, G, b - e, y0, b, y1, [0, 0, 0, k], sd, 0.6);
        }
      }
    }
  });
}

/** A tapered blade standing off the wall, widest at its foot. */
export function blade(g: Sink, f: Frame, s: number, a: number, b: number, w0: number, w1: number, d0: number, d1: number, F: Finish) {
  const P = (x: number, h: number, d: number): [number, number, number] => [f.x + f.tx * x + f.nx * d, f.y + h, f.z + f.tz * x + f.nz * d];
  paint(g, F);
  g.quad(P(s - w0, a, d0), P(s + w0, a, d0), P(s + w1, b, d1), P(s - w1, b, d1));
  paint(g, F, F.flank ?? 0.8);
  g.quad(P(s - w0, a, 0), P(s - w0, a, d0), P(s - w1, b, d1), P(s - w1, b, 0), [0.5, 1, 1, 0.5]);
  g.quad(P(s + w0, a, d0), P(s + w0, a, 0), P(s + w1, b, 0), P(s + w1, b, d1), [1, 0.5, 0.5, 1]);
  g.quad(P(s - w0, a, 0), P(s + w0, a, 0), P(s + w0, a, d0), P(s - w0, a, d0), [0.5, 0.5, 0.8, 0.8]);
}

/** Grids of every usable face. */
export const gridsOf = (t: T, fr: RFace[], y1: number, slot?: number, min = 2) => fr.filter((q) => q.e.len >= min).map((q) => gridOf(t, q, y1, slot ?? q.slot));
