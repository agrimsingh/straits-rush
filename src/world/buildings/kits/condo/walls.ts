// Treatment for walls that would otherwise be plain: jointed panels, louvred bands and facades on thin parts.
import { wallMaterial } from '../../core/facade';
import { downpipe, louvres, trimBox } from '../../core/detail';
import { clamp, mixHex, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, frameBetween } from '../../core/sink';
import type { Frame, Surf } from '../../core/sink';
import type { Hex, Params, Part, Vec2 } from '../../core/types';
import { WARM, hash } from './common';

const TV = F_FRONT | F_LEFT | F_RIGHT, TH = F_FRONT | F_TOP | F_BOTTOM;

export interface PanelOpts {
  /** projection of edges and caps; 0 keeps everything nearly flush */
  out?: number;
  /** add a downpipe, vents and wall lights */
  fixtures?: boolean;
  /** triangles this wall may spend */
  budget?: number;
  trim?: Hex;
}

/** Solid wall broken into jointed panels of varied tone, with raised edges, a cap and optional fixtures. */
export function panelWall(ctx: BuildCtx, f: Frame, s0: number, h0: number, s1: number, h1: number, S: Surf, d = 0, o: PanelOpts = {}) {
  const g = ctx.g, W = s1 - s0, H = h1 - h0, col = S.color ?? '#a09c94';
  if (W < 0.05 || H < 0.05) return;
  if (W < 1.2 || H < 1.1) { g.surf(S); g.rect(f, s0, h0, s1, h1, d, undefined, 0.8, 0.95); return; }
  const out = o.out ?? 0.12, budget = o.budget ?? 400, trim = o.trim ?? mixHex(col, '#d8d4cc', 0.35);
  const key = Math.round(f.x * 2 + f.z * 5 + s0);
  let cols = Math.max(1, Math.round(W / 2.4)), rows = Math.max(1, Math.round(H / 1.6));
  const room = Math.max(2, Math.floor(budget / 2) - 12);
  while (cols * rows > room && cols * rows > 1) { if (cols >= rows) cols = Math.ceil(cols / 2); else rows = Math.ceil(rows / 2); }
  const w = W / cols, h = H / rows, j = 0.035;
  g.surf('concrete', shadeHex(col, 0.5), 0.7); g.rect(f, s0, h0, s1, h1, d);
  const tones = [0.9, 0.96, 1, 1.05].map((k) => shadeHex(col, k));
  for (let t = 0; t < 4; t++) {
    g.surf({ ...S, color: tones[t] });
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (Math.floor(hash(key, c, r) * 4) !== t) continue;
      const a = s0 + c * w, y = h0 + r * h;
      g.rect(f, a + j, y + j, a + w - j, y + h - j, d + 0.02, undefined, r ? 0.95 : 0.75, r === rows - 1 ? 0.8 : 1);
    }
  }
  if (out <= 0.03) return;
  g.surf({ mat: S.mat, color: trim });
  const e = Math.min(0.25, W * 0.12);
  trimBox(g, f, s0, h0, d, s0 + e, h1, d + out, TV, 0.7);
  trimBox(g, f, s1 - e, h0, d, s1, h1, d + out, TV, 0.7);
  trimBox(g, f, s0, h1 - 0.25, d, s1, h1, d + out * 1.6, TH, 0.6);
  if (!o.fixtures || W < 3 || H < 2.4) return;
  downpipe(g, f, s0 + e + 0.3, h0, h1 - 0.25, d + 0.02, shadeHex(col, 0.7), 4);
  const n = clamp(Math.floor(W / 6), 1, 4);
  for (let i = 0; i < n; i++) {
    const c = s0 + (W * (i + 0.5)) / n, y = h0 + Math.min(H - 1.2, 2.6);
    if (hash(key, i, 9) < 0.6) {
      // framed vent
      const v = { s0: c - 0.6, s1: c + 0.6, h0: y - 0.4, h1: y + 0.4 };
      g.surf('concrete', '#2c2d2e', 0.6); g.rect(f, v.s0, v.h0, v.s1, v.h1, d + 0.03);
      g.surf('metal', '#7c7e7e'); louvres(g, f, v, d + 0.12, 0.16, 0.08, false, true);
      trimBox(g, f, v.s0 - 0.06, v.h1, d, v.s1 + 0.06, v.h1 + 0.06, d + 0.14, TH);
      trimBox(g, f, v.s0 - 0.06, v.h0 - 0.06, d, v.s1 + 0.06, v.h0, d + 0.14, TH);
    } else {
      g.surf('metal', '#3b3d40'); trimBox(g, f, c - 0.1, y - 0.25, d, c + 0.1, y + 0.25, d + 0.14, TV | F_TOP | F_BOTTOM);
      g.light(WARM, 2); g.rect(f, c - 0.06, y - 0.18, c + 0.06, y + 0.18, d + 0.15);
    }
  }
}

/** Row of dark service openings in the wall colour, for bands between storeys and for plant enclosures. */
export function ventSlot(ctx: BuildCtx, p: Params, wall: Hex = p.wall, floor = 3.2) {
  return ctx.spec(p, { pattern: 'grid', mat: p.mat === 'glass' ? 'concrete' : wallMaterial(p.mat), wall, trim: shadeHex(wall, 0.9), frame: mixHex(p.frame, '#8a8c8c', 0.5), glass: '#4c4e4c', floor, bay: 4, win: [0.8, 0.5], sill: 0.25, recess: 0.4, group: 1, split: [6, 3], frameW: 2.5, interior: 'carpark', lit: 0.2, warm: 0.4, blinds: 0, reflect: 0.3, glowMode: 'none', autoRelief: false });
}

/** Service openings filling a rectangle. */
export function ventRect(ctx: BuildCtx, p: Params, f: Frame, s0: number, h0: number, s1: number, h1: number, wall: Hex, d = 0, a0 = 0.85, a1 = 1) {
  const H = h1 - h0, rows = Math.max(1, Math.round(H / 3.2)), fl = Math.round(clamp(H / rows, 1.2, 6) * 4) / 4;
  const k = (Math.max(1, Math.round((s1 - s0) / 4)) * 4) / (s1 - s0);
  ctx.g.facade(ventSlot(ctx, p, wall, fl));
  ctx.g.rect(f, s0, h0, s1, h1, d, [-s0 * k, -h0, k], a0, a1);
}

/** Band left between storeys: louvred bays between piers when tall enough, otherwise a shaded fascia. */
export function bandRect(ctx: BuildCtx, p: Params, f: Frame, s0: number, h0: number, s1: number, h1: number, S: Surf, deep: boolean) {
  const g = ctx.g, H = h1 - h0, W = s1 - s0, col = S.color ?? p.wall;
  if (H < 0.02 || W < 0.02) return;
  if (H < 1.1 || W < 2) { g.surf(S); g.rect(f, s0, h0, s1, h1, 0, undefined, 0.8, 0.95); return; }
  if (!deep) return ventRect(ctx, p, f, s0, h0, s1, h1, col);
  const n = clamp(Math.round(W / 4), 1, 14), w = W / n, lo = h0 + H * 0.2, hi = h1 - H * 0.2;
  g.surf(S); g.rect(f, s0, h0, s1, lo, 0, undefined, 0.8, 0.95); g.rect(f, s0, hi, s1, h1, 0, undefined, 0.95, 0.85);
  g.surf('louvre', mixHex(p.frame, '#6e7070', 0.5), 0.8); g.rect(f, s0, lo, s1, hi);
  g.surf({ mat: S.mat, color: mixHex(col, p.trim, 0.5) });
  trimBox(g, f, s0, hi, 0, s1, hi + 0.15, 0.25, TH, 0.6);
  trimBox(g, f, s0, lo - 0.12, 0, s1, lo, 0.15, TH, 0.6);
  for (let i = 0; i <= n; i++) { const s = clamp(s0 + w * i, s0 + 0.25, s1 - 0.25); trimBox(g, f, s - 0.25, lo, 0, s + 0.25, hi, 0.2, TV, 0.6); }
}

export function bandRing(ctx: BuildCtx, p: Params, ring: Vec2[], y0: number, y1: number, S: Surf, deep: boolean) {
  if (y1 - y0 < 1.1) { ctx.g.surf(S); ctx.g.walls(ring, y0, y1); return; }
  ring.forEach((a, i) => { const f = frameBetween(a, ring[(i + 1) % ring.length], y0); bandRect(ctx, p, f, 0, 0, f.len, y1 - y0, S, deep && ring.length <= 16); });
}

/** Solid enclosure around a ring. */
export function panelRing(ctx: BuildCtx, p: Params, ring: Vec2[], y0: number, y1: number, S: Surf, o: PanelOpts = {}) {
  if (ctx.lod > 0 || (ctx.g.quality ?? 0.8) < 0.8) return bandRing(ctx, p, ring, y0, y1, S, false);
  ring.forEach((a, i) => { const f = frameBetween(a, ring[(i + 1) % ring.length], y0); panelWall(ctx, f, 0, 0, f.len, y1 - y0, S, 0, { budget: 160, ...o }); });
}

/** Thin slabs and small towers mapped as their own parts. Long faces get windows; small ones get panels or louvres. */
export function sliver(ctx: BuildCtx, part: Part, S: Surf, deep: boolean) {
  const g = ctx.g, p = part.p, y0 = part.onGround ? ctx.skirtY : part.y0, H = part.top - part.base;
  const long = part.edges.some((e) => e.len >= 5) && H >= 5;
  const slot = long ? ctx.spec(p, { floor: clamp(p.floor, 2.7, 5), bay: clamp(p.bay, 2, 8), glowMode: 'none' }) : -1;
  for (const e of part.edges) {
    const f = frameBetween(e.a, e.b, y0), top = part.y1 - y0, base = part.y0 - y0;
    if (f.len < 0.05) continue;
    if (long && e.len >= 3) {
      const k = (Math.max(1, Math.round(f.len / clamp(p.bay, 2, 8))) * clamp(p.bay, 2, 8)) / f.len;
      g.facade(slot); g.rect(f, 0, 0, f.len, top, 0, [e.i * 9, -base, k], 0.9, 1);
    } else if (deep && e.len >= 1.5 && H >= 2) {
      if (base > 0) { g.surf(S); g.rect(f, 0, 0, f.len, base); }
      panelWall(ctx, f, 0, base, f.len, top, S, 0, { fixtures: true, budget: 200, trim: p.trim });
    } else if (e.len >= 2 && H >= 1.1) ventRect(ctx, p, f, 0, 0, f.len, top, S.color ?? p.wall);
    else { g.surf(S); g.rect(f, 0, 0, f.len, top); }
  }
  g.surf(S); for (const h of part.holes) g.walls(h, y0, part.y1);
  g.cap(part.poly, part.y1, part.holes);
}
