import type { FacadeSpec } from '../../core/facade';
import { clamp, mixHex, obbCorners, obbPoint, pointInPoly, safeInset, shadeHex } from '../../core/geom';
import { makeEdges } from '../../core/resolve';
import type { BuildCtx } from '../../core/kit';
import { at, frameBetween } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Edge, Hex, OBB, Params, Part, Vec2, Vec3 } from '../../core/types';
import { FOLIAGE, dot, hash, num, str } from './common';
import type { Style } from './styles';
import { bandRing } from './walls';

/** Shared tower skins, so the outline and rhythm of a tower match at every LOD. */
export interface Tower { ctx: BuildCtx; part: Part; p: Params; st: Style; skin: string; fh: number; bay: number; seed: number; lod: number; share: number }
export interface Face { f: Frame; lo: number; hi: number; i: number; s0: number; broad: boolean; tier: number; d: number }

const V = (q: Vec2, y: number): Vec3 => [q[0], y, q[1]];
const dirOf = (deg: number): Vec2 => [Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)];

export function skinOf(p: Params, st: Style, part: Part): string {
  const k = str(p, 'skin', 'auto');
  if (part.top - part.base < 40 || part.top < 50) return 'stack';
  if (k !== 'auto') return k;
  return (st === 'luxury' || p.mat === 'glass') && num(p, 'balcShare', 0.4) < 0.15 ? 'curtain' : 'stack';
}
export const nightOn = (p: Params) => p.glowMode !== 'none';

/** Lighter, thicker members read from the track. */
const member = (lod: number) => (lod === 0 ? 1 : lod === 1 ? 1.4 : 2.2);

/** Narrowest bay the shader still lights as one room. */
const RB = 3.1;

function spec(T: Tower, o: Partial<FacadeSpec>) {
  const { p } = T;
  const glow = p.glowMode === 'edges' || p.glowMode === 'bands' ? p.glowMode : 'none';
  return T.ctx.spec(p, { floor: T.fh, bay: T.bay, glowMode: glow, height: T.part.top, group: 1, panelVar: 0.45, reflect: 1.5, wobble: 0.45, blinds: 0.4, emit: 0.8, ...o });
}

/** Same part on another outline (simplified or set back). */
export function reshape(part: Part, poly: Vec2[], keepHoles = false): Part {
  const old = part.edges, fe = old.find((e) => e.front);
  const edges = makeEdges(poly, null, false, part.onGround);
  let best: Edge = edges[0], bs = -1;
  for (const e of edges) {
    const m: Vec2 = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
    let near = old[0], nd = 1e18;
    for (const o of old) {
      const dx = (o.a[0] + o.b[0]) / 2 - m[0], dz = (o.a[1] + o.b[1]) / 2 - m[1], d = dx * dx + dz * dz + (1 - dot(o.n, e.n)) * 400;
      if (d < nd) { nd = d; near = o; }
    }
    Object.assign(e, { ctx: near.ctx, rank: Math.max(near.rank, part.onGround ? 0 : 0.4) });
    const sc = e.len * (fe ? 0.2 + Math.max(0, dot(e.n, fe.n)) : 1);
    if (sc > bs) { bs = sc; best = e; }
  }
  best.front = true;
  return { ...part, poly, edges, holes: keepHoles ? part.holes : [], holeEdges: keepHoles ? part.holeEdges : [] };
}

/** Storey ranges between two-floor sky breaks, snapped to sky bridges where a neighbour provides them. */
export function tiersOf(ctx: BuildCtx, part: Part, start: number, fh: number, floors: number, sky: number): [number, number][] {
  const k = Math.min(sky, Math.floor(floors / 12) - 1);
  if (k < 1 || floors < 24) return [[0, floors]];
  const cuts: number[] = [], per = (floors - k * 2) / (k + 1);
  for (let i = 0; i < k; i++) cuts.push(Math.round(per * (i + 1) + i * 2));
  const bridges = ctx.b.parts.filter((o) => o.index !== part.index && !o.onGround && o.top - o.base < 8 && o.y0 > start + 20 && o.y1 < start + floors * fh - 20);
  if (bridges.length) for (const o of bridges) {
    const c = Math.round((o.y0 - start) / fh - 0.3);
    let j = 0; cuts.forEach((v, i) => { if (Math.abs(v - c) < Math.abs(cuts[j] - c)) j = i; });
    if (c - (cuts[j - 1] ?? 0) > 6 && (cuts[j + 1] ?? floors) - c > 6) cuts[j] = c;
  }
  const out: [number, number][] = []; let c = 0;
  for (const v of cuts) { out.push([c, v]); c = v + 2; }
  out.push([c, floors]);
  return out;
}

function wall(T: Tower, F: Face, slot: number, bay: number, s0 = 0, s1 = F.f.len, lo = F.lo, hi = F.hi, d = F.d, ao = 1) {
  const w = s1 - s0; if (w < 0.05 || hi - lo < 0.05) return;
  const k = w > bay * 0.6 ? (Math.max(1, Math.round(w / bay)) * bay) / w : 1;
  const u = w > bay * 0.6 ? (Math.round(F.s0 / bay) + F.i * 3) * bay - s0 * k : F.s0 - s0;
  // darker toward the street
  const A = (h: number) => clamp(0.62 + (F.f.y + h - T.ctx.b.groundY) / 260, 0.62, 1);
  T.ctx.g.facade(slot, ao); T.ctx.g.rect(F.f, s0, lo, s1, hi, d, [u, 0, k], A(lo), A(hi));
}

export function isBroad(part: Part, n: Vec2, len: number) {
  const o = part.obb;
  return len > 14 && (o.hu < o.hv * 1.25 || Math.abs(dot(n, o.v)) > 0.6);
}

/** Spend `budget` triangles of decoration on top of the base wall of one face. */
export function skinFace(T: Tower, F: Face, budget: number) {
  const { p, lod, fh, ctx } = T, g = ctx.g, f = F.f, L = f.len, H = F.hi - F.lo, m = member(lod);
  const off = F.d + (lod === 2 ? 0.25 : 0.12);
  if (H < 0.05) return;
  const key = T.seed + F.i * 131 + F.tier * 17;
  const curtain = (o: Partial<FacadeSpec> = {}) => spec(T, { mat: 'metal', ...o });
  const hs = Math.ceil((F.lo - 0.01) / fh) * fh, floors = Math.max(0, Math.floor((F.hi - hs) / fh + 0.05));
  let n = Math.floor(budget / 2);
  switch (T.skin) {
    case 'curtain': case 'banded': {
      const banded = T.skin === 'banded' && F.broad && L > 14;
      const glass = curtain({ bay: RB, split: [2, 1], pattern: p.pattern, win: [p.win[0], Math.min(p.win[1], 0.8)], glassSpandrel: true, wall: mixHex(p.wall, p.glass, 0.5), frameW: 2.2, panelVar: 0.15 });
      if (!banded) { wall(T, F, glass, RB); return; }
      const e = clamp(L * 0.07, 1.8, 3), topB = F.hi - Math.min(2, Math.floor(floors / 8)) * fh;
      wall(T, F, glass, RB, 0, e); wall(T, F, glass, RB, L - e, L);
      const slab = mixHex(p.trim, '#b4bec6', 0.5);
      const band2 = curtain({ pattern: 'ribbon', bay: RB, wall: slab, trim: slab, win: [0.98, 0.62], sill: 0.19, recess: 1, split: [2, 1], mat: 'concrete', reflect: 1.2, panelVar: 0.15, frame: mixHex(p.glass, '#202830', 0.5), frameW: 2 });
      const mid = e + (L - 2 * e) * 0.68;
      wall(T, F, band2, RB, e, mid, F.lo, topB); wall(T, F, band2, RB, mid + 1.6, L - e, F.lo, topB);
      g.surf('concrete', shadeHex(p.wall, 0.7)); g.rect(f, mid, F.lo, mid + 1.6, topB, F.d);
      wall(T, F, glass, RB, e, L - e, topB, F.hi);
      return;
    }
    case 'sail': {
      // calm blue-grey grid, a thin dark reveal and one pale strip dividing the two halves
      const grid = curtain({ pattern: 'grid', bay: RB, win: [0.84, 0.76], sill: 0.12, wall: p.wall, trim: p.trim, split: [2, 1], frameW: 2, panelVar: 0.2, recess: 0.2, mat: 'concrete' });
      const gap = Math.round(floors * 0.45) * fh + hs, thin = floors > 30 && L > 8;
      if (thin) {
        wall(T, F, grid, RB, 0, L, F.lo, gap); wall(T, F, grid, RB, 0, L, gap + fh * 0.7, F.hi);
        g.surf('louvre', '#3a4046'); g.rect(f, 0, gap, L, gap + fh * 0.7, F.d);
      } else wall(T, F, grid, RB);
      if (F.broad) {
        const s = L * 0.5, w = 1.1 * m;
        g.surf({ mat: 'paint', color: '#b4bac0', glow: nightOn(p) ? 0.15 : 0 }); g.rect(f, s - w, F.lo, s + w, F.hi, off + 0.2);
      }
      return;
    }
    case 'stagger': {
      const light = mixHex(p.trim, '#e6e8e6', 0.5), cool = mixHex(p.glass, '#b0c4d8', 0.55);
      wall(T, F, curtain({ bay: RB, frit: lod === 2 ? 0.5 : 0.35, panelVar: 0.5, win: [0.96, 0.68], freeSpandrel: true, wall: mixHex(p.wall, p.glass, 0.15), trim: cool, split: [2, 1], frameW: 2 }), RB);
      if (L < 5 || n < 3 || floors < 2) return;
      // one thin strip on every floor before adding more per floor
      const per = clamp(Math.floor(n / Math.max(1, floors) / 1.25), 1, Math.max(1, Math.round(L / 14)));
      const step = Math.max(1, Math.ceil((floors * per * 1.25) / n));
      const t = fh * (lod === 2 ? 0.6 : 0.4);
      for (let tone = 0; tone < 2; tone++) {
        g.surf({ mat: 'paint', color: tone ? cool : light, rough: -0.3 });
        for (let i = 0; i < floors; i += step) for (let j = 0; j < per; j++) {
          if ((hash(key, i, j + 7) < 0.4 ? 1 : 0) !== tone) continue;
          const seg = L / per, w = Math.min(seg, 7 + 11 * hash(key, i, j)), s = j * seg + (seg - w) * hash(key, i + 99, j);
          const h = Math.min(hs + (i + Math.floor(hash(key, i, j + 3) * step)) * fh, F.hi - t);
          if (lod < 2 && (i + j) % 4 === 0 && w > 6) {
            // angled fold between two levels
            const k = s + w * 0.55, r = Math.min(t * 1.2, F.hi - h - t), q = Math.min(2.5, w * 0.25);
            g.rect(f, s, h, k - q, h + t, off);
            g.quad(at(f, k - q, h, off), at(f, k + w * 0.45, h + r, off), at(f, k + w * 0.45, h + r + t, off), at(f, k - q, h + t, off));
          } else g.rect(f, s, h, s + w, h + t, off);
        }
      }
      return;
    }
    case 'checker': {
      const cw = 7, ch = fh * 3, rows = Math.max(1, Math.round(H / ch)), rh = H / rows;
      const a = curtain({ bay: RB, pattern: 'grid', win: [0.86, 0.74], sill: 0.13, wall: mixHex(p.wall, p.trim, 0.5), frameW: 2.5, split: [2, 1] }), b = curtain({ pattern: 'balcony', wall: mixHex(p.accent, p.wall, 0.4), trim: p.wall, win: [0.92, 0.84], sill: 0.1, balustrade: 'glass', bay: RB, split: [2, 1] });
      wall(T, F, a, RB);
      const cols = Math.max(1, Math.round(L / cw)), w = L / cols;
      if (L < 8) return;
      const want = Math.ceil((rows * cols) / 2), skip = Math.max(1, Math.ceil(want / Math.max(1, n)));
      let c = 0;
      for (let i = 0; i < rows; i++) for (let j = i % 2; j < cols; j += 2) {
        if (c++ % skip || n-- <= 0) continue;
        wall(T, F, b, RB, j * w + 0.5, (j + 1) * w - 0.5, F.lo + i * rh + 0.5, F.lo + (i + 1) * rh - 0.5, off);
      }
      return;
    }
    case 'boxes': {
      // concrete frames around staggered three-storey balcony boxes
      const cw = lod === 2 ? 12 : 8, cols = Math.max(1, Math.round(L / cw)), w = L / cols, rows = Math.max(1, Math.round(H / (fh * 3))), rh = H / rows;
      wall(T, F, ctx.spec(p, { pattern: 'grid', floor: fh, bay: RB, split: [2, 1], frameW: 2, wall: mixHex(p.accent, p.wall, 0.5), trim: p.wall, win: [0.84, 0.74], sill: 0.14, recess: 1.5, glowMode: 'none' }), RB);
      if (L < 6 || n < 2) return;
      const cells = Math.ceil((rows * cols) / 2), deep = lod < 2 && n >= cells * 4, d = off + (deep ? 1.2 : 0.1), t = deep ? 0.9 : 1.4;
      const skip = Math.max(1, Math.ceil((cells * (deep ? 4 : 2)) / n));
      let c = 0;
      g.surf({ mat: 'concrete', color: p.trim, glow: 0.06 });
      for (let i = 0; i < rows; i++) for (let j = i % 2; j < cols; j += 2) {
        if (c++ % skip) continue;
        const a = j * w, b = a + w, h0 = F.lo + i * rh, h1 = Math.min(F.hi, h0 + rh);
        if (deep) { g.rect(f, b - t, h0 + t, b, h1, off); g.box(f, a, h0, 0, a + t, h1, d, 1 | 8); g.rect(f, a + t, h0, b, h0 + t, d); }
        else { g.rect(f, a, h0, a + t, h1, d); g.rect(f, a + t, h0, b, h0 + t, d); }
      }
      return;
    }
    case 'ribs': {
      wall(T, F, curtain({ bay: RB, pattern: 'vertical', win: [0.8, 0.95], wall: mixHex(p.frame, p.wall, 0.2), frameW: 3, split: [2, 2] }), RB);
      if (L < 8 || n < 1) return;
      const k = clamp(Math.min(n, Math.round(L / (lod === 2 ? 12 : 7))), 1, 8), w = 0.7 * m + (p.fins[1] > 0 ? 0.3 : 0), d = off + Math.max(0.3, p.fins[1]);
      g.surf('metal', mixHex(p.frame, p.trim, 0.4));
      for (let i = 0; i < k; i++) { const s = k === 1 ? L / 2 : w / 2 + (i * (L - w)) / (k - 1); g.rect(f, s - w / 2, F.lo, s + w / 2, F.hi, d); }
      if (lod < 2 && p.ledge > 0 && n - k >= 2) {
        const rows = Math.min(Math.floor((n - k) / 2), Math.floor(floors / 4));
        for (let i = 1; i <= rows; i++) { const h = hs + Math.round((i * floors) / (rows + 1)) * fh; g.box(f, 0, h - 0.5, 0, L, h + 0.4, d, 1 | 32); }
      }
      return;
    }
    case 'wave': {
      const pale = mixHex(p.trim, '#e4e4e0', 0.3);
      // deep recessed balconies behind pale slab edges
      wall(T, F, spec(T, { pattern: 'balcony', bay: RB, mat: 'concrete', wall: shadeHex(pale, 0.8), trim: pale, win: [0.97, 0.8], sill: 0.18, recess: 2.4, balustrade: 'glass', reflect: 1.1, split: [2, 1], panelVar: 0.2 }), RB);
      if (L < 8 || (lod === 2 && n < 4) || floors < 4 || (lod === 2 && F.i % 2 && n < 8)) return;
      // scallops every few floors, folding left and right
      // a floor on the count keeps every face ribbed even when the allowance runs out
      const k = lod === 2 ? 2 : clamp(Math.round(L / 8) + 1, 3, 4), rows = Math.max(2, Math.min(Math.round(H / (fh * (lod === 2 ? 7 : 3.5))), Math.floor(n / k)));
      if (lod === 2 && n < 4) return;
      const bh = H / rows, d = off + 0.8, amp = clamp(L * 0.03, 0.7, 1.1) * (lod === 2 ? 1.6 : 1), w = lod === 2 ? 0.9 : 0.6;
      g.surf('paint', pale);
      for (let j = 0; j < k; j++) {
        const c = j === 0 ? amp * 0.6 : j === k - 1 ? L - amp * 0.6 : (j * L) / (k - 1);
        for (let r = 0; r < rows; r++) {
          const sg = (r + j + F.tier) % 2 ? 1 : -1, wide = (r + j) % 2 ? w * 1.6 : w * 0.7, a = c - sg * amp, b = c + sg * amp, h0 = F.lo + r * bh;
          g.quad(at(f, a - w, h0, d), at(f, a + w, h0, d), at(f, b + wide, h0 + bh, d), at(f, b - w, h0 + bh, d));
        }
      }
      return;
    }
    case 'screen': {
      const bw = lod === 2 ? 6 : RB;
      wall(T, F, curtain({ bay: bw, pattern: 'grid', win: [0.94, 0.8], sill: 0.12, recess: 0.1, split: [2, 1], frameW: 2, panelVar: 0.9, frit: 0.18, trim: '#b8c0c8', wall: mixHex(p.glass, '#202830', 0.5), frame: mixHex(p.frame, p.glass, 0.6), reflect: 1.6 }), bw);
      if (L < 8 || n < 3 || floors < 4) return;
      // staggered recessed loggias
      const dark = curtain({ pattern: 'balcony', bay: 4, wall: '#2e3236', trim: '#5a6066', win: [0.95, 0.88], sill: 0.08, recess: 2.2, balustrade: 'glass', lit: p.lit * 0.6 });
      const cols = Math.max(2, Math.round((L - 4) / 4.5)), w = (L - 4) / cols, rows = Math.floor(floors / 2);
      const want = Math.min(n, Math.floor(rows * cols * (0.25 + T.share)));
      for (let i = 0; i < want; i++) {
        const r = Math.floor((i * rows) / want), c = Math.floor(hash(key, i, 4) * cols), h = hs + r * 2 * fh;
        wall(T, F, dark, w, 2 + c * w, 2 + (c + 1) * w, h, h + fh * (lod === 2 ? 2 : 1), off);
      }
      return;
    }
    case 'slot': {
      wall(T, F, ctx.spec(p, { floor: fh, bay: T.bay, glowMode: 'none' }), T.bay);
      if (L < 20) return;
      const c = L * 0.6, w = Math.min(2.2, L * 0.15);
      g.surf('glass', '#2e363a'); g.rect(f, c - w, F.lo, c + w, F.hi, off);
      return;
    }
    default:
      wall(T, F, ctx.spec(p, { floor: fh, glowMode: 'none' }), T.bay);
  }
}

/** Whether an edge looks at nothing taller or carries no other part. */
export function exposed(ctx: BuildCtx, part: Part, a: Vec2, b: Vec2) {
  const f = frameBetween(a, b, 0), x = (a[0] + b[0]) / 2 + f.nx * 6, z = (a[1] + b[1]) / 2 + f.nz * 6;
  return !ctx.b.parts.some((o) => o.index !== part.index && o.top > part.top * 0.6 && pointInPoly(x, z, o.poly));
}

function ribbon(ctx: BuildCtx, a: Vec3, b: Vec3, w: number, ax: Vec3, both = true) {
  const h = w / 2, A = (q: Vec3, s: number): Vec3 => [q[0] + ax[0] * h * s, q[1] + ax[1] * h * s, q[2] + ax[2] * h * s];
  ctx.g.quad(A(a, -1), A(a, 1), A(b, 1), A(b, -1));
  if (both) ctx.g.quad(A(a, 1), A(a, -1), A(b, -1), A(b, 1));
}

/** Outer shading lattice on one side: it leaves the crown, swells away down the tower and folds over the roof. */
export function outerScreen(T: Tower, poly: Vec2[], y0: number, y1: number, rh: number, budget: number, pierTop?: number) {
  const { ctx, p, lod } = T, g = ctx.g;
  const faces = poly.map((a, i) => ({ f: frameBetween(a, poly[(i + 1) % poly.length], 0), a, b: poly[(i + 1) % poly.length] }))
    .filter((q) => q.f.len > 12 && exposed(ctx, T.part, q.a, q.b));
  if (!faces.length) return;
  const dir = num(p, 'roofDir', -1) >= 0 ? dirOf(num(p, 'roofDir', 0)) : dirOf(299);
  const face = faces.reduce((m, q) => (q.f.nx * dir[0] + q.f.nz * dir[1] > m.f.nx * dir[0] + m.f.nz * dir[1] ? q : m));
  if (budget > 20) {
    // twin white piers on the lower half of the neighbouring outer face
    const side2 = faces.find((q) => Math.abs(q.f.nx * face.f.nx + q.f.nz * face.f.nz) < 0.3);
    if (side2) { g.surf('concrete', '#a4a8aa'); for (const k of [0.36, 0.5]) g.box(side2.f, side2.f.len * k, y0, 0, side2.f.len * k + 1.4 * Math.min(1.5, member(lod)), pierTop ?? y0 + (y1 - y0) * 0.45, 1.4, lod === 2 ? 1 : 29, 0.9); }
  }
  const f = face.f, L = f.len, m = member(lod), col = mixHex(p.frame, '#6c7276', 0.55);
  const flare = clamp((y1 - y0) * 0.045, 3, 9), top = y1 + rh;
  const pts = lod === 2 ? [0, 0.4, 1] : [0, 0.4, 1];
  const D = (t: number) => 2 + flare * Math.pow(1 - t, 1.6);
  const Y = (t: number) => y0 + (y1 - y0) * t;
  const across: Vec3 = [f.tx, 0, f.tz], outv: Vec3 = [f.nx, 0, f.nz];
  const posts = lod === 2 ? 3 : Math.max(3, Math.round(L / 8) + 1);
  g.surf('concrete', col);
  const segC = pts.length * (lod === 2 ? 4 : 8), use = Math.max(2, Math.min(posts, Math.floor((budget * 0.3) / segC)));
  for (let i = 0; i < use; i++) {
    const s = i === 0 ? -0.6 : i === use - 1 ? L + 0.6 : (i * L) / (use - 1);
    const line: Vec3[] = [...pts.map((t) => at(f, s, Y(t), D(t))), at(f, s, top, 1.4)];
    for (let j = 0; j < line.length - 1; j++) {
      if (lod < 2) ribbon(ctx, line[j], line[j + 1], 0.7 * m, across);
      if (lod < 2 || i === 0 || i === use - 1) ribbon(ctx, line[j], line[j + 1], 0.9 * m, outv);
    }
  }
  // louvred bands between the posts
  const rows = clamp(Math.floor((budget * 0.25) / 4), 4, lod === 2 ? 6 : lod ? 12 : 36);
  for (let i = 0; i < rows; i++) {
    const t = (i + 0.5) / rows, y = Y(t), d = D(t);
    ribbon(ctx, at(f, -0.6, y, d), at(f, L + 0.6, y, d), lod === 2 ? 3 : lod ? 1.8 : 1.4, [0, 1, 0]);
    if (lod < 2 && i % 2 === 0) ribbon(ctx, at(f, -0.6, y, d / 2), at(f, L + 0.6, y, d / 2), d, outv, false);
    if (lod < 2 && i % 5 === 0) for (const s of [0, L]) ribbon(ctx, at(f, s, y, 0), at(f, s, y, d), 0.6, [0, 1, 0]);
  }
  if (rh > 2) {
    // canopy folding back over the deck and falling away
    const depth = Math.min(T.part.obb.hv * 2.1, 34), back = y1 + rh * 0.45;
    const P = (s: number, t: number) => at(f, s, top + (back - top) * t, 1.4 - depth * t);
    const c1 = lod === 2 ? use : 7, r2 = lod === 2 ? 1 : 8;
    for (let i = 0; i < c1; i++) { const s = (i * L) / (c1 - 1); ribbon(ctx, P(s, 0), P(s, 1), 0.5 * m, [0, 1, 0], i === 0 || i === c1 - 1 || lod === 0); if (i === 0 || i === c1 - 1) ribbon(ctx, at(f, s, y1, 1.4 - depth), P(s, 1), 0.7 * m, outv); }
    for (let i = 0; i <= r2; i++) ribbon(ctx, P(0, i / r2), P(L, i / r2), lod === 2 ? 2 : 0.8, [0, 1, 0], i === 0 || i === r2 || lod === 0);
    if (lod < 2) for (let i = 1; i < 6; i++) { const s = (i * L) / 6; ribbon(ctx, at(f, s, y1, 2), at(f, s, top, 1.4), 0.6, across); }
    if (lod < 2) for (const k of [0.33, 0.66]) ribbon(ctx, at(f, 0, y1 + rh * k, 2 - 0.6 * k), at(f, L, y1 + rh * k, 2 - 0.6 * k), 0.7, [0, 1, 0]);
    // masts rising past the high edge
    for (const s of [0, L]) { ribbon(ctx, at(f, s, top - 2, 1.4), at(f, s, top + 7, 1.4), 0.6 * m, across); ribbon(ctx, at(f, s, top - 2, 1.4), at(f, s, top + 7, 1.4), 0.6 * m, outv); }
    if (nightOn(p)) { g.light(p.glow, 0.5); ribbon(ctx, at(f, 0, y1 + 0.8, 1), at(f, L, y1 + 0.8, 1), 0.3, [0, 1, 0]); }
    inner2(T, y1, rh * 0.4, 0.45);
  }
}

function boxIn(T: Tower, k: number, shift = 0): OBB {
  const o = T.part.obb, fill = T.part.area / (4 * o.hu * o.hv), q = k * Math.min(1, 0.35 + 0.65 * fill);
  return { c: obbPoint(o, shift * o.hu, 0), u: o.u, v: o.v, hu: o.hu * q, hv: o.hv * q };
}
function roofS(T: Tower) { T.ctx.g.surf('membrane', shadeHex(T.p.roof, 0.85)); }
/** Plant room or penthouse inside a crown, glowing at its head. */
function inner2(T: Tower, y: number, h: number, k: number) {
  const g = T.ctx.g, c = obbCorners(boxIn(T, k));
  g.surf({ mat: 'louvre', color: mixHex(T.p.frame, '#8a8c8c', 0.5), glow: nightOn(T.p) ? 0.12 : 0 }); g.walls(c, y, y + h);
  roofS(T); g.cap(c, y + h);
}
function glowRing(T: Tower, ring: Vec2[], y: number, t = 0.35, I = 1.8, out = 0.15) {
  I *= 0.4; t *= 0.7;
  if (T.p.glowMode !== 'crown' && T.p.glowMode !== 'soffit') return;
  T.ctx.g.light(T.p.glow, I); T.ctx.g.sweep(ring, y, [[out, 0], [out, t * member(T.lod)]]);
}
function band(T: Tower, ring: Vec2[], y0: number, y1: number, both: boolean) {
  T.ctx.g.walls(ring, y0, y1);
  if (both) T.ctx.g.walls(ring.slice().reverse(), y0, y1);
}
function post(T: Tower, q: Vec2, y: number, h: number, w: number) {
  const o = T.part.obb;
  T.ctx.g.block(q[0], y, q[1], w, h, w, o.u[0], o.u[1], T.lod === 2 ? 1 | 4 : 15);
}

/** Sky break between two tiers. */
export function skyBreak(T: Tower, outer: Vec2[], inner: Vec2[], y0: number, y1: number, green: number, cols: boolean) {
  const g = T.ctx.g, p = T.p, lv = num(p, 'litSky', 1);
  const slot = T.ctx.spec(p, { pattern: 'mullion', floor: Math.max(3, y1 - y0), bay: 4, split: [2, 1], interior: 'lobby', lit: 0.4 * lv, warm: 0.9, glowMode: 'none', blinds: 0, emit: T.lod === 2 ? 0.9 : 0.6 });
  g.facade(slot); g.walls(inner, y0, y1, 4, 0.6, 0.4);
  if (T.lod < 2) { g.surf('concrete', p.trim); g.cap(outer, y0); }
  g.surf({ mat: 'timber', color: mixHex(p.trim, '#a08060', 0.6), ao: 0.6, glow: 0.1 * lv }); g.cap(outer, y1, [], true);
  if (T.skin === 'boxes' && lv > 0) {
    g.surf({ mat: 'concrete', color: '#c8b8a0', glow: 0.35 * lv });
    for (let i = 0; i < outer.length; i++) { const f = frameBetween(outer[i], outer[(i + 1) % outer.length], y0); if (f.len > 8) for (let s = 3; s < f.len - 2; s += 6) g.rect(f, s, 0.5, s + 0.6 * member(T.lod), y1 - y0 - 0.5, -0.5); }
    return;
  }
  if (!cols) return;
  for (let i = 0; i < outer.length; i++) {
    const f = frameBetween(outer[i], outer[(i + 1) % outer.length], y0);
    if (f.len < 5) continue;
    const k = T.lod === 2 ? 2 : Math.max(1, Math.round(f.len / (T.lod ? 12 : 8))), w = 0.45 * member(T.lod);
    g.surf({ mat: 'paint', color: p.trim, glow: 0.05 * lv });
    for (let j = 0; j < k; j++) { const s = ((j + 0.5) * f.len) / k; g.box(f, s - w, 0, -1.2, s + w, y1 - y0, -0.4, T.lod ? 1 : 13, 0.7); }
    if (green > 0.1 && T.lod < 2) { g.surf('foliage', FOLIAGE[i % 4]); g.rect(f, 0.8, 0, f.len - 0.8, 1.4, -0.2); }
  }
}

export const TOWER_CROWNS = ['stepped', 'lantern', 'blade', 'lattice', 'slanted'];

function slopeUp(T: Tower): Vec2 {
  const kd = num(T.p, 'roofDir', -1), d = kd >= 0 ? kd : T.part.src.roofDir ?? -1;
  if (d >= 0) return dirOf(d + 180);
  const fe = T.part.edges.find((e) => e.front) ?? T.part.edges[0];
  return [-fe.n[0], -fe.n[1]];
}

/** Crowns drawn the same way at every LOD. Returns false for kinds handled elsewhere. */
export function towerCrown(T: Tower, kind: string, poly: Vec2[], y: number, rh: number, budget: number) {
  const g = T.ctx.g, { p, lod } = T, m = member(lod), lux = T.st === 'luxury';
  const col: Hex = mixHex(p.trim, '#d0d0cc', 0.25), metal = () => g.surf({ mat: lux ? 'metal' : 'paint', color: col, glow: p.glowMode === 'crown' ? 0.05 : 0 });
  const n = poly.length;
  if (kind === 'slanted') {
    const up = slopeUp(T), ds = poly.map((q) => dot(q, up)), lo = Math.min(...ds), span = Math.max(...ds) - lo || 1;
    const glass = p.mat === 'glass', base = glass ? rh * 0.3 : 0;
    const H = (q: Vec2) => y + base + ((rh - base) * (dot(q, up) - lo)) / span;
    const slot = glass ? spec(T, { pattern: 'mullion', mat: 'metal', bay: 6, floor: 40, win: [0.96, 0.92], glassSpandrel: true, wall: mixHex(p.glass, p.frame, 0.2), frame: mixHex(p.glass, p.frame, 0.4), frameW: 1.5, panelVar: 0.1, reflect: 1.7, lit: p.glowMode === 'crown' ? 1 : 0, interior: p.glowMode === 'crown' ? 'lobby' : 'dark', warm: 0, emit: 0.4, blinds: 0, split: [4, 12], glowMode: 'none' }) : spec(T, { lit: 0 });
    g.facade(slot);
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      g.quad(V(a, y), V(b, y), V(b, H(b)), V(a, H(a)), undefined, [0, 0.5, l, 0.5, l, 0.5 + H(b) - y, 0, 0.5 + H(a) - y]);
    }
    if (nightOn(p)) {
      g.light(p.glow, 0.6);
      const r = safeInset(poly, -0.15), t = 0.2 * m;
      for (let i = 0; i < n; i++) { const a = r[i], b = r[(i + 1) % n], ha = Math.max(y + t, H(a)), hb = Math.max(y + t, H(b)); g.quad(V(a, ha - t), V(b, hb - t), V(b, hb), V(a, ha)); }
    }
    roofS(T);
    const c = poly.reduce((s, q) => [s[0] + q[0] / n, s[1] + q[1] / n] as Vec2, [0, 0] as Vec2);
    for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; g.face3(V(a, H(a)), V(b, H(b)), V(c, H(c))); }
    return;
  }
  roofS(T); g.cap(poly, y, T.part.poly === poly ? T.part.holes : []);
  const o = T.part.obb;
  switch (kind) {
    case 'stepped': {
      const k = 0.78, a = obbCorners(boxIn(T, k, 0.05)), b = obbCorners(boxIn(T, 0.5, 0.15));
      const slot = spec(T, { interior: 'lobby', lit: 0.55, pattern: 'vertical', win: [0.6, 1], wall: p.frame, floor: rh * 0.5, emit: 1 });
      g.facade(slot); g.walls(a, y, y + rh * 0.5, 3, 0.8, 1); roofS(T); g.cap(a, y + rh * 0.5);
      g.surf({ mat: 'louvre', color: p.frame, glow: nightOn(p) ? 0.06 : 0 }); g.prism(b, y + rh * 0.5, y + rh * 0.85);
      metal(); post(T, obbPoint(o, o.hu * 0.3, 0), y + rh * 0.85, rh * 0.3, 1.2 * Math.min(m, 1.6));
      glowRing(T, a, y + rh * 0.5 - 0.5 * m); glowRing(T, b, y + rh * 0.85 - 0.45 * m, 0.35);
      g.surf('metal', col); g.walls(poly, y, y + 1.2);
      return;
    }
    case 'lantern': {
      const r = safeInset(poly, 1.8);
      if (T.st === 'classic') {
        bandRing(T.ctx, p, safeInset(poly, -0.8), y - 1, y + rh * 0.35, { mat: 'plaster', color: p.trim }, false); g.surf('plaster', p.trim); g.cap(safeInset(poly, -0.8), y + rh * 0.35);
        const c = obbCorners(boxIn(T, 0.55)); g.facade(spec(T, { pattern: 'vertical', bay: 2.4, floor: Math.max(3, rh * 0.7), win: [0.5, 1], wall: p.wall, mat: 'plaster', split: [1, 1], interior: 'lobby', lit: nightOn(p) ? 0.6 : 0, emit: 0.6, blinds: 0 })); g.walls(c, y + rh * 0.3, y + rh, 2.4); g.surf('plaster', p.wall); g.cap(c, y + rh);
        glowRing(T, safeInset(poly, -0.8), y + rh * 0.2, 0.35, 1.8); return;
      }
      g.surf('metal', col); g.walls(poly, y, y + 1.3);
      g.facade(spec(T, { pattern: 'vertical', bay: 2.4, floor: Math.max(3, rh * 0.7), win: [0.62, 1], wall: '#c8c4bc', split: [1, 1], interior: 'lobby', lit: nightOn(p) ? 0.7 : 0, emit: 0.6, blinds: 0, glow: p.glow, glowMode: p.glowMode === 'crown' ? 'crown' : 'none', height: y + rh - T.ctx.b.groundY }));
      g.walls(r, y, y + rh * 0.72, 2.4, 1, 1);
      metal(); g.prism(safeInset(r, -1), y + rh * 0.72, y + Math.min(rh, rh * 0.72 + 1.6));
      glowRing(T, safeInset(r, -1), y + rh * 0.72, 0.4);
      if (rh > 8) { const c = obbCorners(boxIn(T, 0.35)); g.surf('louvre', '#8a8c8c'); g.prism(c, y + rh * 0.72 + 1.6, y + rh); }
      return;
    }
    case 'blade': {
      const s = hash(T.seed, 3) < 0.5 ? 1 : -1, A = (u: number, v: number, h: number) => V(obbPoint(o, u * s * o.hu, v * o.hv), y + h);
      inner2(T, y, rh * 0.55, 0.55);
      metal();
      const both = (q: Vec3[], ao?: [number, number, number, number]) => { g.quad(q[0], q[1], q[2], q[3], ao); g.quad(q[1], q[0], q[3], q[2], ao && [ao[1], ao[0], ao[3], ao[2]]); };
      const Hb = (u: number) => rh * (0.35 + (0.65 * (u + 0.85)) / 1.7);
      for (const v of [-0.8, 0.8]) {
        if (lod < 2) {
          // clad panels with a dark joint between them
          const k = clamp(Math.round((o.hu * 1.7) / 3), 3, lod ? 5 : 12), du = 1.7 / k, j = du * 0.08;
          for (let i = 0; i < k; i++) {
            const u0 = -0.85 + i * du, u1 = u0 + du - j, u2 = u0 + du;
            g.surf({ mat: lux ? 'metal' : 'paint', color: shadeHex(col, 0.9 + 0.12 * hash(T.seed, i, v > 0 ? 1 : 2)), glow: p.glowMode === 'crown' ? 0.05 : 0 });
            both([A(u0, v, 0), A(u1, v, 0), A(u1, v, Hb(u1)), A(u0, v, Hb(u0))], [0.7, 0.7, 1, 1]);
            g.surf('metal', '#4a4c4e'); both([A(u1, v, 0), A(u2, v, 0), A(u2, v, Hb(u2)), A(u1, v, Hb(u1))]);
          }
          metal();
        } else both([A(-0.85, v, 0), A(0.85, v, 0), A(0.85, v, rh), A(-0.85, v, rh * 0.35)]);
        if (nightOn(p)) { g.light(p.glow, 0.7); ribbon(T.ctx, A(-0.85, v * 1.03, rh * 0.35), A(0.85, v * 1.03, rh), 0.3 * m, [0, 1, 0]); metal(); }
      }
      const q = [A(0.85, -0.8, rh), A(0.85, 0.8, rh), A(0.85, 0.8, rh * 0.75), A(0.85, -0.8, rh * 0.75)];
      g.quad(q[0], q[1], q[2], q[3]); g.quad(q[1], q[0], q[3], q[2]);
      g.walls(poly, y, y + 1.2);
      return;
    }
    default: { // frame and lattice
      const lat = kind === 'lattice', r = n > 8 ? obbCorners(boxIn(T, 0.9)) : poly, bh = clamp(rh * 0.12, 0.8, 1.8) * (lod === 2 ? 1.3 : 1);
      if (T.skin === 'wave') {
        // dark louvred plant enclosure filling most of the crown
        const c = safeInset(r, 2.5); g.surf('louvre', '#3c3f42'); g.walls(c, y, y + rh * 0.8); roofS(T); g.cap(c, y + rh * 0.8);
      } else if (lod < 2 || budget > 40) inner2(T, y, rh * 0.5, 0.45);
      metal();
      band(T, r, y + rh - bh, y + rh, lod < 2 || budget > 40);
      if ((lat && lod < 2) || (rh > 10 && lod < 2)) band(T, r, y + rh * 0.5, y + rh * 0.5 + bh * 0.6, lod < 2);
      let per = 0; const fs = r.map((a, i) => frameBetween(a, r[(i + 1) % r.length], y)); fs.forEach((f) => (per += f.len));
      const w = 0.5 * m, gap = Math.max(lod === 2 ? 14 : lat ? 5 : 7, (per * 4) / Math.max(16, budget * 0.5));
      for (const f of fs) {
        const k = Math.max(1, Math.round(f.len / gap)), sw = f.len / k;
        for (let i = 0; i < k; i++) {
          if (lat && lod < 2) {
            ribbon(T.ctx, at(f, i * sw, 0, -0.4), at(f, (i + 1) * sw, rh - bh, -0.4), w * 1.4, [f.tx, 0, f.tz]);
            if (T.skin === 'checker') ribbon(T.ctx, at(f, (i + 1) * sw, 0, -0.4), at(f, i * sw, rh - bh, -0.4), w * 1.4, [f.tx, 0, f.tz]);
          } else g.box(f, i * sw, 0, -1.2, i * sw + w * 1.8, rh - bh, 0, lod === 2 ? 1 | 4 : lod ? 1 | 2 | 4 : 15, 1);
        }
      }
      if (p.glowMode === 'crown' || p.glowMode === 'soffit' || (lux && nightOn(p))) glowRing(T, r, y + rh - bh - 0.4 * m, 0.4, 1.8);
    }
  }
}
