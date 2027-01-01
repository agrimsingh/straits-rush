// Modelled relief for the near tier: balconies with slabs and balustrades, recessed glazing, fins and ledges.
// Structure goes into the base mesh so it casts shadows at every near distance; joinery and small faces go into the close tier.
import { closeGroup, closeOnly, revealBox, trimBox } from '../../core/detail';
import { facadeLayout } from '../../core/facade';
import type { FacadeLayout } from '../../core/facade';
import { clamp, mixHex, shadeHex } from '../../core/geom';
import { FM_GLASS_BARS, FM_WALL } from '../../core/scans';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at } from '../../core/sink';
import type { Frame, Sink, Surf } from '../../core/sink';
import type { Hex } from '../../core/types';
import { FOLIAGE, hash, strip } from './common';
import type { Look } from './common';
import type { Kind, Mod, Run } from './facade';
import { panelWall } from './walls';

const TV = F_FRONT | F_LEFT | F_RIGHT, TH = F_FRONT | F_TOP | F_BOTTOM;
const SLOT: Record<Kind, 'balc' | 'win' | 'acc' | 'bay' | 'ac' | 'core'> = { bal: 'balc', win: 'win', acc: 'acc', bay: 'bay', ac: 'ac', core: 'core' };

/** Depths in metres. */
export const RELIEF = { slab: 0.3, upstand: 0.14, rail: 1.1, cheek: 0.24, hood: 0.45, sill: 0.14, ledge: 0.4, fin: 0.55 };

export interface Finish {
  wall: Surf; trim: Surf; coping: Surf; accent: Surf; cheek: Surf; soffit: Surf; deck: Surf; frame: Surf; metal: Surf; glass: Surf; fin: Surf; screen: Surf;
  /** recess of windows, projection of floor ledges and of fins */
  recess: number; ledge: number; finD: number;
  /** hoods over windows, or raised surrounds */
  hood: 'hood' | 'surround' | 'none';
  cheeks: boolean; blades: boolean;
}

export function finishOf(L: Look): Finish {
  const { p, st } = L, h = hash(L.seed, 71), h2 = hash(L.seed, 72);
  const modern = st === 'modern' || st === 'luxury', old = st === 'classic';
  const wall: Surf = { mat: L.wallM, color: p.wall };
  const trim: Surf = st === 'luxury' ? { mat: 'metal', color: p.trim, scan: 'aluminium', rough: -0.1 } : st === 'modern' ? { mat: 'concrete', color: p.trim } : { mat: 'plaster', color: p.trim };
  const accent: Surf = st === 'modern' ? (h < 0.5 ? { mat: 'timber', color: mixHex(p.accent, '#8a6446', 0.6), scan: 'timber' } : { mat: 'metal', color: p.accent, scan: 'panel' })
    : st === 'luxury' ? { mat: 'metal', color: p.accent, scan: 'bronze' }
    : old ? { mat: 'stone', color: p.accent, scan: 'limestone' }
    : st === 'lowrise' ? (h < 0.5 ? { mat: 'timber', color: mixHex(p.accent, '#7a5a42', 0.5) } : { mat: 'brick', color: mixHex(p.accent, '#8a5a48', 0.6) })
    : h < 0.5 ? { mat: 'tile', color: p.accent } : { mat: 'stone', color: mixHex(p.accent, '#8c867c', 0.3) };
  const cheek: Surf = old ? wall : st === 'slab' ? trim : st === 'luxury' ? trim : st === 'modern' ? { mat: 'concrete', color: mixHex(p.accent, p.wall, 0.35), scan: 'concrete-board' } : { mat: L.wallM, color: mixHex(p.accent, p.wall, 0.4) };
  const soffit: Surf = modern && h2 < 0.7 ? { mat: 'timber', color: '#9a7656', scan: 'timber' } : { mat: 'plaster', color: mixHex(p.trim, '#b8b4ac', 0.4) };
  const deck: Surf = old ? { mat: 'paving', color: '#a08068', scan: 'terracotta-floor' } : modern ? { mat: 'timber', color: '#7c6652' } : { mat: 'tile', color: '#8f8a82' };
  const metalC: Hex = st === 'luxury' ? mixHex(p.frame, '#8a7a66', 0.4) : old ? '#5a5650' : mixHex(p.frame, '#6a6e70', 0.5);
  const metal: Surf = { mat: 'metal', color: metalC, rough: -0.2 };
  const fin: Surf = st === 'modern' ? (h < 0.5 ? { mat: 'metal', color: '#4a4d50', scan: 'steel-dark' } : { mat: 'timber', color: '#8a6446', scan: 'timber' })
    : st === 'luxury' ? { mat: 'metal', color: p.frame, scan: 'aluminium' } : old ? trim : { mat: 'concrete', color: mixHex(p.trim, p.accent, 0.3) };
  const fixed = !!L.ctx.b.override;
  const ownFin = p.fins[1] > 0 ? p.fins[1] : 0;
  return {
    wall, trim, coping: { mat: 'stone', color: shadeHex(trim.color!, 0.85) }, accent, cheek, soffit, deck, metal, fin,
    frame: { mat: 'metal', color: p.frame },
    glass: { mat: 'glass', color: mixHex(p.glass, '#8a9090', 0.5), rough: -0.3 },
    screen: modern ? { mat: 'metal', color: h < 0.5 ? '#8a6c52' : '#6c7074', scan: 'aluminium' } : { mat: 'metal', color: mixHex(p.frame, '#a0a2a0', 0.5) },
    recess: clamp(Math.max(p.recess, modern ? 0.45 : old ? 0.3 : 0.35), 0.25, 0.6),
    ledge: p.ledge > 0 ? Math.max(p.ledge, RELIEF.ledge) : old ? 0.22 : st === 'lowrise' ? 0.3 : RELIEF.ledge,
    finD: ownFin || (fixed && !modern ? 0 : st === 'luxury' ? 0.5 : st === 'modern' ? 0.6 : st === 'serviced' ? 0.5 : st === 'slab' && h2 < 0.6 ? 0.45 : 0),
    hood: old ? 'surround' : st === 'slab' || st === 'lowrise' || st === 'serviced' ? 'hood' : 'none',
    cheeks: st !== 'lowrise' && (old || st === 'luxury' || st === 'serviced' || hash(L.seed, 11) < 0.7),
    blades: modern && h2 > 0.35,
  };
}

// ---------------------------------------------------------------- primitives in frame space

export function sideQ(g: Sink, f: Frame, s: number, h0: number, h1: number, d0: number, d1: number, dir: number, ao = 0.7, out = 1) {
  if (dir < 0) g.quad(at(f, s, h0, d0), at(f, s, h0, d1), at(f, s, h1, d1), at(f, s, h1, d0), [ao, out, out, ao]);
  else g.quad(at(f, s, h0, d1), at(f, s, h0, d0), at(f, s, h1, d0), at(f, s, h1, d1), [out, ao, ao, out]);
}
export function flatQ(g: Sink, f: Frame, s0: number, s1: number, h: number, d0: number, d1: number, up: boolean, ao = 0.6, out = 0.95) {
  if (up) g.quad(at(f, s0, h, d1), at(f, s1, h, d1), at(f, s1, h, d0), at(f, s0, h, d0), [out, out, ao, ao]);
  else g.quad(at(f, s0, h, d0), at(f, s1, h, d0), at(f, s1, h, d1), at(f, s0, h, d1), [ao, ao, out * 0.9, out * 0.9]);
}

/** Leafy clump in a pot or trough. */
export function shrub(g: Sink, f: Frame, s: number, h: number, d: number, r: number, i: number) {
  const q = at(f, s, h, d);
  g.surf('foliage', FOLIAGE[i & 3]); g.blob(q[0], q[1] + r * 0.3, q[2], r, r * 1.1, r * 0.85, 8, 0.3, i, true);
}

// ---------------------------------------------------------------- balustrades

/** Balustrade standing on a slab whose top is at h. `lite` keeps only the members that read from afar. */
export function balustrade(g: Sink, f: Frame, F: Finish, kind: string, s0: number, s1: number, h: number, d: number, lite = false) {
  const top = h + RELIEF.rail, w = s1 - s0; if (w < 0.3) return;
  if (kind === 'solid') {
    if (lite) { g.surf(F.trim); g.rect(f, s0, h, s1, top, d, undefined, 0.9, 1); return; }
    g.surf(F.trim); trimBox(g, f, s0, h, d - 0.16, s1, top - 0.08, d, F_FRONT | F_TOP);
    g.surf(F.coping); trimBox(g, f, s0, top - 0.08, d - 0.2, s1, top, d + 0.04, TH);
    return;
  }
  g.surf(F.metal);
  if (lite) g.rect(f, s0, top - 0.08, s1, top, d);
  else trimBox(g, f, s0, top - 0.07, d - 0.08, s1, top, d, F_FRONT | F_TOP, 0.9);
  if (kind === 'glass') {
    // The shared material is opaque, so the glass shows as its frosted lower band.
    g.surf(F.glass); g.rect(f, s0, h, s1, h + 0.55, d - 0.04, undefined, 0.8, 1);
    if (lite) return;
    g.surf(F.metal); g.rect(f, s0, h + 0.55, s1, h + 0.58, d - 0.035);
    const n = Math.max(1, Math.round(w / 2.2));
    for (let i = 1; i < n; i++) { const s = s0 + (w * i) / n; g.rect(f, s - 0.025, h + 0.55, s + 0.025, top - 0.07, d - 0.03); }
  } else {
    for (const y of lite ? [0.45, 0.75] : [0.3, 0.55, 0.8]) g.rect(f, s0, h + y, s1, h + y + (lite ? 0.07 : 0.05), d - 0.04);
    if (lite) return;
    const n = Math.max(1, Math.round(w / 2));
    for (let i = 1; i < n; i++) { const s = s0 + (w * i) / n; g.rect(f, s - 0.03, h, s + 0.03, top - 0.07, d - 0.03); }
  }
}

/** Return of a balustrade along the open end of a balcony. */
function endRail(g: Sink, f: Frame, F: Finish, kind: string, s: number, h: number, d0: number, d1: number, dir: number, lite: boolean) {
  const top = h + RELIEF.rail, i = s - dir * 0.08;
  if (kind === 'solid') { g.surf(F.trim); sideQ(g, f, s, h, top, d0, d1, dir, 0.85); if (!lite) flatQ(g, f, Math.min(s, s - dir * 0.16), Math.max(s, s - dir * 0.16), top, d0, d1, true); return; }
  g.surf(F.metal); sideQ(g, f, s, top - 0.07, top, d0, d1, dir, 1);
  if (!lite) g.rect(f, Math.min(s, i), h, Math.max(s, i), top, d1 + 0.005);
  if (kind === 'glass') { g.surf(F.glass); sideQ(g, f, s, h, h + 0.55, d0, d1, dir, 0.8); }
  else for (const y of lite ? [0.6] : [0.3, 0.55, 0.8]) sideQ(g, f, s, h + y, h + y + 0.05, d0, d1, dir, 1);
}

// ---------------------------------------------------------------- recessed glazing

interface Grid { L: FacadeLayout; uv: [number, number, number]; ok: boolean }
const uvOf = (L: Look, s0: number, s1: number, off: number, n: number): [number, number, number] => { const k = (n * L.bay) / (s1 - s0); return [off * L.bay - s0 * k, 0, k]; };
const layouts = new WeakMap<Look, Map<number, FacadeLayout>>();
function layoutOf(L: Look, slot: number) {
  let c = layouts.get(L); if (!c) layouts.set(L, (c = new Map()));
  let G = c.get(slot); if (!G) c.set(slot, (G = facadeLayout(L.ctx.g.raw().fac, slot)));
  return G;
}
const canRecess = (L: Look, G: FacadeLayout) => (G.pat <= 3 || G.pat === 6) && G.group <= 1 && !G.decorated && !G.openBay && G.x1 - G.x0 > 0.1 && Math.abs(G.floor - L.fh) < 0.01 && Math.abs(G.bay - L.bay) < 0.01;
/** A painted balcony on a wall module becomes a modelled loggia. */
const isLoggia = (L: Look, m: Mod) => (m.k === 'win' || m.k === 'acc') && layoutOf(L, L.S[SLOT[m.k]]).pat === 11;

function gridOf(L: Look, slot: number, s0: number, s1: number, off: number, n: number): Grid {
  const G = layoutOf(L, slot);
  return { L: G, uv: uvOf(L, s0, s1, off, n), ok: canRecess(L, G) };
}

/** Openings of one row: [s0, s1] pairs. */
function holesOf(G: Grid, s0: number, s1: number, n: number): [number, number][] {
  const w = (s1 - s0) / n, X = G.L;
  if (X.pat === 1 || X.pat === 6 || X.x1 - X.x0 > 0.9) return [[s0 + 0.15, s1 - 0.15]];
  return Array.from({ length: n }, (_, i) => [s0 + (i + X.x0) * w, s0 + (i + X.x1) * w] as [number, number]);
}

/** Rows of windows set `depth` behind the wall at d. */
function recessed(g: Sink, f: Frame, G: Grid, slot: number, s0: number, s1: number, h0: number, rows: number, d: number, depth: number, n: number, rev: Surf, each?: (a: number, y0: number, b: number, y1: number, r: number) => void) {
  const fh = G.L.floor, holes = holesOf(G, s0, s1, n), back = d - depth, ho = h0 + rows * fh;
  const ya0 = G.L.y0 * fh, yb0 = Math.min(fh, G.L.y1 * fh);
  // full-height piers, then the spandrels between them
  g.facade(slot).mode(FM_WALL);
  let x = s0;
  for (const [a, b] of holes) { g.rect(f, x, h0, a, ho, d, G.uv); x = b; }
  g.rect(f, x, h0, s1, ho, d, G.uv);
  for (const [a, b] of holes) for (let r = 0; r <= rows; r++) {
    const base = h0 + r * fh;
    g.rect(f, a, r ? base - fh + yb0 : h0, b, r < rows ? base + ya0 : ho, d, G.uv, 0.92, 0.95);
  }
  g.surf(rev);
  for (let r = 0; r < rows; r++) for (const [a, b] of holes) revealBox(g, f, { s0: a, h0: h0 + r * fh + ya0, s1: b, h1: h0 + r * fh + yb0 }, depth, { d, ao: 0.6 });
  g.facade(slot).mode(FM_GLASS_BARS);
  for (let r = 0; r < rows; r++) for (const [a, b] of holes) g.rect(f, a, h0 + r * fh + ya0, b, h0 + r * fh + yb0, back, G.uv, 0.95, 0.7);
  if (each) for (let r = 0; r < rows; r++) for (const [a, b] of holes) each(a, h0 + r * fh + ya0, b, h0 + r * fh + yb0, r);
  g.mode(0);
}

// ---------------------------------------------------------------- budget

const isBal = (m: Mod) => m.k === 'bal' && m.d > 0.3;
const isAc = (m: Mod) => m.k === 'ac' && m.d > 0.3;

/** Triangles one floor of a module costs in the base mesh. */
function reliefCost(L: Look, F: Finish, m: Mod, lite: boolean) {
  const rail = L.rail === 'solid' ? (lite ? 2 : 10) : lite ? 5 : 8 + (m.s1 - m.s0) * 1.2 + (L.rail === 'metal' ? 4 : 0);
  if (isBal(m)) return (lite ? 8 : 10) + rail + (F.cheeks ? 0 : (lite ? 12 : 20)) + (F.blades ? 3 : 0);
  if (isAc(m)) return lite ? 6 : 24;
  if (isLoggia(L, m)) return lite ? 6 : 10 + rail;
  if (m.k === 'core') return lite ? 0 : 16;
  const G = layoutOf(L, L.S[SLOT[m.k]]);
  const ledge = m.k === 'bay' ? 0 : L.st === 'classic' ? 2 : 6;
  if (lite) return ledge + (F.hood === 'hood' || m.k === 'bay' ? 4 : 0);
  if (!canRecess(L, G)) return ledge;
  const holes = G.pat === 1 || G.pat === 6 || G.x1 - G.x0 > 0.9 ? 1 : m.n;
  return ledge + holes * (13 + (F.hood !== 'none' || m.k === 'bay' ? 9 : 0));
}

const floorsOf = (L: Look, r: Run) => Math.max(0, Math.floor((r.hi - Math.ceil((r.lo - 0.01) / L.fh) * L.fh) / L.fh + 0.05));

/** Modelled floors of one run: `full` detailed floors, continued by `lite` simpler ones. */
export interface Share { full: number; lite: number }

/**
 * Share `budget` over the runs. The lower floors of the main faces get full relief first; simpler relief
 * then carries the same structure up the building and onto the other faces.
 */
export function allocateRelief(L: Look, F: Finish, rs: Run[], budget: number): Map<Run, Share> {
  const out = new Map<Run, Share>();
  const items = rs.map((r) => {
    const s: Share = { full: 0, lite: 0 }; out.set(r, s);
    const sum = (lite: boolean) => r.mods.reduce((t, m) => t + reliefCost(L, F, m, lite), 0) + r.mods.length * 1.5;
    // upper tiers of a tower matter less from the street
    const imp = r.imp * (r.f.y + r.lo - L.ctx.b.groundY > 45 ? 0.5 : 1);
    return { r, s, imp, fl: floorsOf(L, r), full: sum(false), lite: sum(true) };
  }).filter((q) => q.fl && q.r.mods.length).sort((a, b) => b.imp - a.imp);
  let left = Math.max(0, budget) * 0.95;
  type It = (typeof items)[number];
  const spread = (pool: number, cost: (q: It) => number, have: (q: It) => number, room: (q: It) => number, add: (q: It, n: number) => void, cap: number) => {
    const wsum = items.reduce((t, q) => t + cost(q) * q.imp, 0) || 1;
    let used = 0;
    const give = (q: It, n: number) => {
      const c = Math.min(n, room(q), Math.floor((pool - used) / cost(q)));
      if (c <= 0 || (c < 2 && c < room(q) && !have(q))) return;
      add(q, c); used += c * cost(q);
    };
    for (const q of items) give(q, Math.min(cap, Math.round((pool * q.imp) / wsum)));
    for (const q of items) give(q, cap - have(q));
    left -= used;
  };
  const addFull = (q: It, n: number) => { q.s.full += n; }, addLite = (q: It, n: number) => { q.s.lite += n; };
  const room = (q: It) => q.fl - q.s.full - q.s.lite;
  // the leading face always gets a few full floors
  const lead = items[0];
  if (lead) { lead.s.full = Math.min(lead.fl, 4, Math.floor((left * 0.5) / lead.full)); left -= lead.s.full * lead.full; }
  spread(left * 0.6, (q) => q.full, (q) => q.s.full, room, addFull, 6);
  spread(left, (q) => q.lite, (q) => q.s.lite, room, addLite, 1e9);
  // whatever remains upgrades simpler floors
  spread(left, (q) => Math.max(1, q.full - q.lite), (q) => q.s.full, (q) => q.s.lite, (q, n) => { q.s.full += n; q.s.lite -= n; }, 1e9);
  return out;
}

// ---------------------------------------------------------------- one run

export interface CloseBudget { left: number }

/** Collects close-tier work per stretch of wall. */
class Fine {
  private groups = new Map<number, (() => void)[]>();
  constructor(private L: Look, private f: Frame) {}
  add(s: number, h: number, fn: () => void) {
    if (!this.L.ctx.close || this.L.ctx.g.inClose || this.f.y + h - this.L.ctx.b.groundY > 60) return;
    const k = Math.floor(s / 24) * 100 + Math.floor(h / 18);
    const l = this.groups.get(k); if (l) l.push(fn); else this.groups.set(k, [fn]);
  }
  flush(B: CloseBudget) {
    const g = this.L.ctx.g;
    for (const k of [...this.groups.keys()].sort((a, b) => (a % 100) - (b % 100))) {
      if (B.left <= 0) return;
      const t = g.closeTris;
      closeOnly(this.L.ctx, () => { for (const fn of this.groups.get(k)!) fn(); }, { reach: 0.8 });
      B.left -= g.closeTris - t;
    }
  }
}

/** Mullions and a transom in front of glazing. */
function joinery(g: Sink, f: Frame, F: Finish, a: number, y0: number, b: number, y1: number, d: number, cols: number, rows: number) {
  g.surf(F.frame);
  for (let i = 1; i < cols; i++) { const s = a + ((b - a) * i) / cols; trimBox(g, f, s - 0.035, y0, d, s + 0.035, y1, d + 0.08, TV); }
  for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; trimBox(g, f, a, y - 0.03, d, b, y + 0.03, d + 0.07, TH); }
}

/** Close-tier thickness for the flat members of a balustrade. */
function thicken(g: Sink, f: Frame, F: Finish, kind: string, s0: number, s1: number, h: number, d: number) {
  const top = h + RELIEF.rail, w = s1 - s0; if (w < 0.3) return;
  if (kind === 'solid') { g.surf(F.coping); trimBox(g, f, s0, top - 0.08, d - 0.2, s1, top, d + 0.04, F_LEFT | F_RIGHT); return; }
  g.surf(F.metal); trimBox(g, f, s0, top - 0.07, d - 0.08, s1, top, d, F_BOTTOM | F_LEFT | F_RIGHT, 0.9);
  if (kind === 'glass') {
    trimBox(g, f, s0, h + RELIEF.upstand, d - 0.12, s1, h + RELIEF.upstand + 0.08, d - 0.02, F_FRONT | F_TOP);
    const n = Math.max(1, Math.round(w / 2.2));
    for (let i = 1; i < n; i++) { const s = s0 + (w * i) / n; trimBox(g, f, s - 0.025, h + 0.55, d - 0.08, s + 0.025, top - 0.07, d - 0.03, F_LEFT | F_RIGHT); }
  } else {
    for (const y of [0.3, 0.55, 0.8]) trimBox(g, f, s0, h + y, d - 0.08, s1, h + y + 0.05, d - 0.04, F_TOP | F_BOTTOM);
    const n = Math.round(w / 0.4);
    for (let i = 1; i < n; i++) { const s = s0 + (w * i) / n; trimBox(g, f, s - 0.015, h + RELIEF.upstand, d - 0.07, s + 0.015, top - 0.07, d - 0.04, F_FRONT | F_LEFT | F_RIGHT); }
  }
}

/** One stretch of floors of one module. */
interface Seg { L: Look; F: Finish; r: Run; m: Mod; hs: number; rows: number; dl: number; dr: number; fine: Fine; off: number; room: number; lite: boolean }

function balcony({ L, F, r, m, hs, rows, dl, dr, fine, off, lite }: Seg) {
  const g = L.ctx.g, f = r.f, fh = L.fh, d = m.d;
  const slot = L.S.door, G = gridOf(L, slot, m.s0, m.s1, off, m.n);
  const cl = F.cheeks || dl >= d - 0.2, cr = F.cheeks || dr >= d - 0.2;
  const t = F.cheeks ? RELIEF.cheek : 0;
  const a = m.s0 + t, b = m.s1 - t, w = (m.s1 - m.s0) / m.n;
  const key = r.e.i * 977 + Math.round(m.s0 * 3) + Math.round(hs);
  const T = RELIEF.slab, up = L.rail === 'solid' ? 0 : RELIEF.upstand;
  for (let k = 0; k < rows; k++) {
    const h = hs + k * fh;
    // glazing at the back, shaded toward the ceiling
    g.facade(slot); g.rect(f, m.s0, h, m.s1, h + fh, 0, G.uv, 0.85, 0.5);
    g.surf(F.soffit); flatQ(g, f, m.s0, m.s1, h - T + 0.02, 0, d, false, 0.45, 0.9);
    g.surf(F.deck); flatQ(g, f, m.s0, m.s1, h + 0.02, 0, d, true, 0.5, 0.95);
    g.surf(F.trim);
    if (lite && L.rail === 'solid') g.rect(f, m.s0, h - T + 0.02, m.s1, h + 0.02 + RELIEF.rail, d, undefined, 0.9, 1);
    else { g.rect(f, m.s0, h - T + 0.02, m.s1, h + 0.02 + up, d, undefined, 0.9, 1); balustrade(g, f, F, L.rail, a, b, h + 0.02, d - (up ? 0.03 : 0), lite); }
    if (!cl) { g.surf(F.trim); sideQ(g, f, m.s0, h - T + 0.02, h + 0.02 + up, dl, d, -1); endRail(g, f, F, L.rail, m.s0, h + 0.02, dl, d, -1, lite); }
    if (!cr) { g.surf(F.trim); sideQ(g, f, m.s1, h - T + 0.02, h + 0.02 + up, dr, d, 1); endRail(g, f, F, L.rail, m.s1, h + 0.02, dr, d, 1, lite); }
    if (lite) continue;
    // privacy screens between paired balconies
    if (m.n > 1 && L.share < 0.7 && !F.cheeks) for (let j = 1; j < m.n; j++) { const s = m.s0 + j * w; g.surf(F.screen); trimBox(g, f, s - 0.04, h, 0.1, s + 0.04, h + 2.1, d - 0.15, TV, 0.6); }
    fine.add(m.s0, h, () => {
      if (G.ok) for (const [p, q] of holesOf(G, m.s0, m.s1, m.n)) joinery(g, f, F, p, h + G.L.y0 * fh, q, h + G.L.y1 * fh, 0, Math.min(6, G.L.split[0] * (q - p > w ? m.n : 1)), 1);
      thicken(g, f, F, L.rail, a, b, h + 0.02, d - (up ? 0.03 : 0));
      if (up) { g.surf(F.trim); flatQ(g, f, m.s0, m.s1, h + 0.02 + up, d - 0.14, d, true, 0.9, 1); }
      // one potted shrub on some balconies
      const q = hash(L.seed, key, k);
      if (d > 1.2 && q < 0.15 + L.green * 0.4) {
        const s = a + 0.6 + (b - a - 1.2) * hash(L.seed, key, k + 50);
        g.surf('concrete', '#6e6a64'); trimBox(g, f, s - 0.22, h, d * 0.5 - 0.22, s + 0.22, h + 0.45, d * 0.5 + 0.22, TV | F_TOP);
        shrub(g, f, s, h + 0.4, d * 0.5, 0.42, key + k);
      }
    });
  }
}

/** Members shared by every floor of a balcony stack. */
function balconyStack(L: Look, F: Finish, r: Run, m: Mod, hs: number, ho: number, dl: number, dr: number) {
  const g = L.ctx.g, f = r.f, d = m.d, T = RELIEF.slab;
  const cl = F.cheeks || dl >= d - 0.2, cr = F.cheeks || dr >= d - 0.2;
  const t = F.cheeks ? RELIEF.cheek : 0, w = (m.s1 - m.s0) / m.n, key = r.e.i * 977 + Math.round(m.s0 * 3);
  g.surf(F.trim); g.rect(f, m.s0, ho - T, m.s1, ho, d + 0.01);
  g.surf(F.soffit); flatQ(g, f, m.s0, m.s1, ho - T, 0, d, false, 0.45, 0.9);
  g.surf(F.cheek);
  for (const [on, s, dir, nb] of [[cl, m.s0, 1, dl], [cr, m.s1, -1, dr]] as [boolean, number, number, number][]) {
    if (!on) { sideQ(g, f, s, ho - T, ho, nb, d, -dir); continue; }
    sideQ(g, f, s + dir * t, hs, ho, 0, d, dir, 0.5, 0.95);
    if (t) g.rect(f, Math.min(s, s + dir * t), hs - T, Math.max(s, s + dir * t), ho, d + 0.02);
    if (nb < d) sideQ(g, f, s, hs - T, ho, nb, d, -dir);
  }
  if (m.n > 1 && F.cheeks && L.share < 0.7) for (let j = 1; j < m.n; j++) { const s = m.s0 + j * w; trimBox(g, f, s - 0.1, hs, 0, s + 0.1, ho, d - 0.05, TV, 0.5); }
  // sliding timber or metal screens on some modern stacks
  if (F.blades && hash(L.seed, key, 9) < 0.4 && d > 1.2) {
    const sw = Math.min(1.4, w * 0.3), s = hash(L.seed, key, 10) < 0.5 ? m.s0 + t : m.s1 - t - sw;
    g.surf(F.screen);
    for (let x = s + 0.05; x < s + sw - 0.05; x += 0.28) trimBox(g, f, x, hs, d + 0.04, x + 0.1, ho, d + 0.16, TV, 0.7);
  }
}

function acLedge({ L, F, r, m, hs, rows, fine, off, lite }: Seg) {
  const g = L.ctx.g, f = r.f, fh = L.fh, d = m.d, a = m.s0 + 0.15, b = m.s1 - 0.15;
  const top = Math.min(fh - 0.5, 2.2);
  for (let k = 0; k < rows; k++) {
    const h = hs + k * fh;
    g.surf(F.trim); trimBox(g, f, a, h - 0.2, 0, b, h + 0.05, d, lite ? F_FRONT | F_BOTTOM : TH, 0.5);
    if (lite) { strip(L, f, L.S.ac, L.bay, a, h + 0.15, b, h + top, d - 0.08, off, 1, 1, 1); continue; }
    g.surf(F.screen);
    for (let y = h + 0.1; y < h + top; y += 0.25) g.quad(at(f, a, y, d - 0.04), at(f, b, y, d - 0.04), at(f, b, y + 0.22, d - 0.16), at(f, a, y + 0.22, d - 0.16), [1, 1, 0.7, 0.7]);
    g.rect(f, (a + b) / 2 - 0.04, h, (a + b) / 2 + 0.04, h + top + 0.1, d - 0.02);
    fine.add(m.s0, h, () => { g.surf(F.screen); trimBox(g, f, a, h + top + 0.05, d - 0.16, b, h + top + 0.13, d - 0.02, TH); });
  }
}
function acStack(L: Look, F: Finish, r: Run, m: Mod, hs: number, ho: number, dl: number, dr: number) {
  const g = L.ctx.g, f = r.f, d = m.d, a = m.s0 + 0.15, b = m.s1 - 0.15;
  g.surf('concrete', '#55565a', 0.55); g.rect(f, m.s0, hs, m.s1, ho);
  g.surf(F.cheek);
  trimBox(g, f, m.s0, hs - 0.2, 0, a, ho, d, F_FRONT | F_RIGHT | (dl < d ? F_LEFT : 0), 0.5);
  trimBox(g, f, b, hs - 0.2, 0, m.s1, ho, d, F_FRONT | F_LEFT | (dr < d ? F_RIGHT : 0), 0.5);
  g.surf(F.trim); trimBox(g, f, a, ho - 0.2, 0, b, ho, d, TH, 0.5);
}

/** Loggias let into the wall. */
function loggia({ L, F, r, m, hs, rows, off, lite }: Seg) {
  const g = L.ctx.g, f = r.f, fh = L.fh, d = m.d, ho = hs + rows * fh, a = m.s0 + 0.25, b = m.s1 - 0.25, D = 1.2;
  const body = m.k === 'acc' ? F.accent : F.wall;
  if (lite) {
    strip(L, f, L.S[SLOT[m.k]], L.bay, m.s0, hs, m.s1, ho, d, off, 1, 1, m.n);
    g.surf(F.trim); for (let k = 0; k < rows; k++) trimBox(g, f, m.s0, hs + k * fh - 0.2, d, m.s1, hs + k * fh + 0.1, d + 0.35, TH, 0.6);
    return;
  }
  g.surf(body); g.rect(f, m.s0, hs, a, ho, d); g.rect(f, b, hs, m.s1, ho, d);
  sideQ(g, f, a, hs, ho, d - D, d, 1, 0.5); sideQ(g, f, b, hs, ho, d - D, d, -1, 0.5);
  const uv = uvOf(L, m.s0, m.s1, off, m.n);
  for (let k = 0; k < rows; k++) {
    const h = hs + k * fh;
    g.facade(L.S.door); g.rect(f, a, h, b, h + fh, d - D, uv, 0.85, 0.5);
    g.surf(F.soffit); flatQ(g, f, a, b, h + fh - 0.3, d - D, d, false, 0.45, 0.9);
    g.surf(F.deck); flatQ(g, f, a, b, h + 0.02, d - D, d, true, 0.5, 0.95);
    g.surf(F.trim); g.rect(f, a, h + fh - 0.3, b, h + fh + 0.02, d);
    balustrade(g, f, F, L.rail, a, b, h + 0.02, d - 0.05);
  }
}

function windows({ L, F, r, m, hs, rows, dl, dr, fine, off, room, lite }: Seg) {
  const g = L.ctx.g, f = r.f, fh = L.fh, d = m.d, ho = hs + rows * fh, p = L.p;
  const slot = L.S[SLOT[m.k]], G = gridOf(L, slot, m.s0, m.s1, off, m.n);
  const body = m.k === 'acc' || (m.k === 'bay' && L.st !== 'classic') ? F.accent : F.wall;
  const core = m.k === 'core', bay = m.k === 'bay';
  const depth = bay ? Math.min(0.25, Math.max(d, 0.2)) : core ? 0.3 : F.recess;
  const ledge = core ? 0 : Math.min(room, F.ledge);
  const w = (m.s1 - m.s0) / m.n;
  const surround = F.hood === 'surround' && G.L.y1 * fh + 0.2 < fh;
  const headOut = Math.min(RELIEF.hood, room);
  if (G.ok && !lite) {
    const rev: Surf = m.k === 'acc' ? F.accent : { mat: body.mat, color: mixHex(body.color!, p.trim, 0.4) };
    // horizontal trim; its ends and any face left out are closed near the camera
    const bar = (x0: number, lo: number, x1: number, hi: number, out: number, faces: number) => {
      g.surf(F.trim); trimBox(g, f, x0, lo, d, x1, hi, d + out, faces, 0.6);
      const rest = (TH | F_LEFT | F_RIGHT) & ~faces;
      fine.add(x0, lo, () => { g.surf(F.trim); trimBox(g, f, x0, lo, d, x1, hi, d + out, rest, 0.6); });
    };
    recessed(g, f, G, slot, m.s0, m.s1, hs, rows, d, depth, m.n, rev, (a, y0, b, y1) => {
      if (core) { bar(a - 0.08, y0 - 0.1, b + 0.08, y0, 0.1, F_FRONT | F_TOP); return; }
      if (bay) {
        bar(a - 0.1, y1, b + 0.1, y1 + 0.18, 0.35, TH);
        bar(a - 0.1, y0 - 0.18, b + 0.1, y0, 0.25, F_FRONT | F_TOP);
      } else if (surround) {
        bar(a - 0.14, y0 - 0.14, b + 0.14, y0, RELIEF.sill + 0.04, F_FRONT | F_TOP);
        bar(a - 0.14, y1, b + 0.14, y1 + 0.16, 0.2, TH);
        fine.add(a, y0, () => { g.surf(F.trim); trimBox(g, f, a - 0.12, y0, d, a, y1, d + 0.08, TV); trimBox(g, f, b, y0, d, b + 0.12, y1, d + 0.08, TV); });
      } else if (F.hood === 'hood') {
        bar(a - 0.15, y1 + 0.02, b + 0.15, y1 + 0.14, headOut, TH);
        fine.add(a, y0, () => { g.surf(F.trim); trimBox(g, f, a - 0.06, y0 - 0.1, d, b + 0.06, y0, d + RELIEF.sill, TH | F_LEFT | F_RIGHT); });
      }
      fine.add(a, y0, () => joinery(g, f, F, a, y0, b, y1, d - depth, Math.min(6, G.L.split[0] * (b - a > w ? m.n : 1)), Math.min(2, G.L.split[1])));
    });
  } else {
    strip(L, f, slot, L.bay, m.s0, hs, m.s1, ho, d, off, 1, 1, m.n);
    // one sunshade per floor stands in for the hoods
    if (lite && G.ok && !core && (bay || F.hood === 'hood')) {
      g.surf(F.trim);
      for (let k = 0; k < rows; k++) { const y = hs + (k + G.L.y1) * fh; trimBox(g, f, m.s0 + 0.2, y + 0.02, d, m.s1 - 0.2, y + 0.14, d + Math.min(0.35, room), F_FRONT | F_TOP, 0.6); }
    }
  }
  // floor ledges
  if (ledge > 0.05 && !bay) {
    const every = L.st === 'classic' ? 3 : 1, t = L.st === 'modern' || L.st === 'luxury' ? 0.32 : 0.22;
    for (let k = 0; k < rows; k++) {
      const h = hs + k * fh; if (Math.round(h / fh) % every) continue;
      g.surf(F.trim); trimBox(g, f, m.s0, h - t * 0.7, d, m.s1, h + t * 0.3, d + ledge, TH | (lite ? 0 : (dl <= d ? F_LEFT : 0) | (dr <= d ? F_RIGHT : 0)), 0.6);
    }
  }
}

/** Sides and fins shared by every floor of a window module. */
function windowStack(L: Look, F: Finish, r: Run, m: Mod, hs: number, ho: number, dl: number, dr: number, room: number) {
  const g = L.ctx.g, f = r.f, d = m.d, p = L.p;
  g.surf(m.k === 'acc' || (m.k === 'bay' && L.st !== 'classic') ? F.accent : F.wall);
  if (d > dl) sideQ(g, f, m.s0, hs, ho, dl, d, -1);
  if (d > dr) sideQ(g, f, m.s1, hs, ho, dr, d, 1);
  if (d > 0) flatQ(g, f, m.s0, m.s1, hs, 0, d, false);
  const fin = Math.min(F.finD, room);
  if (fin <= 0.1 || m.k === 'core' || m.k === 'bay' || isLoggia(L, m)) return;
  g.surf(F.fin);
  const len = m.s1 - m.s0, w = len / m.n, sp = p.fins[0] > 0 ? p.fins[0] : 0, key = r.e.i * 613 + Math.round(m.s0 * 3);
  const n = sp > 0 ? Math.max(1, Math.min(12, Math.round(len / sp))) : m.n, hw = sp > 0 && sp < 3 ? 0.06 : L.st === 'luxury' ? 0.1 : 0.14;
  for (let j = 0; j <= n; j++) {
    const s = clamp(m.s0 + (j * len) / n, m.s0 + hw, m.s1 - hw);
    trimBox(g, f, s - hw, hs, d, s + hw, ho, d + fin, TV | F_BOTTOM, 0.6);
  }
  // a cluster of slim blades beside some openings
  if (F.blades && !sp && hash(L.seed, key, 4) < 0.5) for (let j = 0; j < m.n; j++) for (let q = 1; q <= 3; q++) {
    const s = m.s0 + j * w + q * 0.3; trimBox(g, f, s - 0.04, hs, d, s + 0.04, ho, d + fin * 0.7, TV, 0.6);
  }
}

function segment(S: Seg) {
  if (S.rows <= 0) return;
  if (isBal(S.m)) balcony(S);
  else if (isAc(S.m)) acLedge(S);
  else if (isLoggia(S.L, S.m)) loggia(S);
  else windows(S);
}

/** Draw one run with its share of modelled floors. Returns false when there is nothing to model. */
export function emitRelief(L: Look, F: Finish, r: Run, share: Share | undefined, B: CloseBudget): boolean {
  const { g } = L.ctx, { f, e, mods, lo, hi } = r, fh = L.fh;
  if (!share || !(share.full + share.lite) || !mods.length) return false;
  const hs = Math.ceil((lo - 0.01) / fh) * fh, hm = hs + share.full * fh, ho = hm + share.lite * fh, fine = new Fine(L, f);
  const room = e.ctx.abut > 3 ? 0.15 : 0.6;
  // simpler floors near the ground are swapped for full ones close to the camera
  const swap = Math.max(0, Math.min(share.lite, 6 - share.full, Math.floor((L.ctx.b.groundY + 50 - f.y - hm) / fh)));
  const groups = new Map<number, { grp: ReturnType<typeof closeGroup>; segs: Seg[] }>();
  mods.forEach((m, i) => {
    const dl = mods[i - 1]?.d ?? 0, dr = mods[i + 1]?.d ?? 0, d = m.d, o = e.i * 5 + r.tier * 3 + i, slot = L.S[SLOT[m.k]];
    const S: Seg = { L, F, r, m, hs, rows: share.full, dl, dr, fine, off: o, room, lite: false };
    if (hs > lo + 1.2 && !isBal(m) && !isAc(m)) strip(L, f, slot, L.bay, m.s0, lo, m.s1, hs, d, o, 1, 1, m.n);
    else if (hs > lo + 1.2) panelWall(L.ctx, f, m.s0, lo, m.s1, hs, F.wall, 0, { budget: 40, trim: L.p.trim });
    else if (hs > lo + 0.02) { g.surf(F.wall); g.rect(f, m.s0, lo, m.s1, hs, d); }
    if (isBal(m)) balconyStack(L, F, r, m, hs, ho, dl, dr);
    else if (isAc(m)) acStack(L, F, r, m, hs, ho, dl, dr);
    else windowStack(L, F, r, m, hs, ho, dl, dr, room);
    segment(S);
    if (swap > 0) {
      const near: Seg = { ...S, hs: hm, rows: swap, lite: true }, k = Math.floor(m.s0 / 24);
      let q = groups.get(k); if (!q) groups.set(k, (q = { grp: closeGroup(L.ctx), segs: [] }));
      q.grp.add(() => segment(near)); q.segs.push({ ...near, lite: false });
    }
    segment({ ...S, hs: hm + swap * fh, rows: share.lite - swap, lite: true });
    if (ho < hi - 0.05) {
      strip(L, f, slot, L.bay, m.s0, ho, m.s1, hi, d, o, 1, 1, m.n);
      if (d > 0) { g.surf(isBal(m) || isAc(m) ? F.cheek : F.wall); if (d > dl) sideQ(g, f, m.s0, ho, hi, dl, d, -1); if (d > dr) sideQ(g, f, m.s1, ho, hi, dr, d, 1); }
    }
    if (d > 0) { g.surf(F.trim); flatQ(g, f, m.s0, m.s1, hi, 0, d, true, 0.9, 1); }
  });
  for (const q of groups.values()) {
    if (B.left <= 0) break;
    const t = g.closeTris;
    q.grp.swap(() => { for (const S of q.segs) segment(S); }, { shadow: 'swap' });
    B.left -= g.closeTris - t;
  }
  // cornice closing the modelled floors
  if (ho >= hi - 0.05 && L.st !== 'luxury' && room > 0.5) {
    g.surf(F.trim); trimBox(g, f, 0, hi - 0.3, 0, e.len, hi + 0.05, L.st === 'classic' ? 0.5 : 0.35, TH, 0.6);
  }
  fine.flush(B);
  return true;
}
