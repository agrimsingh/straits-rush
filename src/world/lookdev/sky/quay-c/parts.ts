import { Rng, mixHex, shadeHex } from '../../../buildings/core/geom';
import type { Tune } from './fit';
import { frames, lin } from './shell';
import type { Frame, Glass, Run, Shell, Surf, Vec2, Vec3, Wash } from './shell';

export interface Ctx { m: Shell; T: Tune; lod: 0 | 1 | 2 }

export const ROOF: Surf = { mat: 'roof', tint: '#7c7a76', wear: 0.4 };
export const PLANT: Surf = { mat: 'louvre', tint: '#6e7173', metal: 0.2 };
export const DARK: Surf = { mat: 'steel-dark', tint: '#2e3033', metal: 0.3 };

/** Night value between the photo fit (`now`) and the denser look before (`was`). */
export const nf = (c: Ctx, was: number, now: number) => now + (was - now) * c.T.back;
export const nfHex = (c: Ctx, was: string, now: string) => (c.T.back ? mixHex(now, was, c.T.back) : now);
export const litOf = (c: Ctx, b: { lit: number[]; half: number[] }) => (c.T.back ? b.half : b.lit);
export const mean = (p: number[]) => p.reduce((a, b) => a + b, 0) / p.length;

export const tone = (c: Ctx, hex: string) => (c.T.stone === 1 ? hex : shadeHex(hex, c.T.stone));
export const glazing = (c: Ctx, g: Glass): Glass => ({ ...g, gain: g.gain * c.T.gain, reflect: g.reflect * c.T.reflect });

/** Sky reaching a wall at height y above ground in a dense block. */
export const skyAt = (y: number, k = 1) => Math.min(1, (0.45 + 0.55 * Math.min(1, Math.max(0, y) / 110)) * k);

export interface Occ { k?: number; run?: number; blind?: number; alt?: string; altShare?: number; scatter?: boolean; fill?: number;
  /** Light levels floors are drawn from. */
  levels?: number[];
  /** Longest run along a floor; runs are then spread across the width. */
  max?: number;
  /** Shift the profile by this many floors. */
  shift?: number }

/**
 * Occupancy along a facade. Each floor takes its measured share and fills it in runs of `run` cells,
 * the way tenants switch whole zones. Unlit cells keep a faint fill so the grid stays readable.
 */
export function occupancy(profile: number[], nx: number, ny: number, seed: number, o: Occ = {}) {
  const r = new Rng(seed), run = o.run ?? 3, k = o.k ?? 1, grid: Run[][] = [];
  const off: Run = { lit: o.fill ?? 0.01, blind: 0 };
  let light: string | undefined, lvl = 1, start = 0;
  for (let j = 0; j < ny; j++) {
    const share = Math.min(1, profile[(j + (o.shift ?? 0)) % profile.length] * k), row: Run[] = [];
    // Tenants often hold two floors with the same light.
    if (j % 2 === 0 || r.chance(0.3)) {
      light = o.alt && r.chance(o.altShare ?? 0.3) ? o.alt : undefined;
      lvl = r.pick(o.levels ?? [0.6, 0.8, 1, 1.15]);
      start = r.int(0, nx - 1);
    } else start = (start + r.int(0, 2) + nx - 1) % nx;
    const bl = o.blind ?? 0;
    for (let i = 0; i < nx; i++) row.push(off);
    if (o.scatter || nx <= 2) {
      for (let i = 0; i < nx; i++) if (r.chance(share)) row[i] = { lit: r.pick([0.55, 0.8, 1]), blind: bl > 0 && r.chance(0.4) ? bl : 0, light };
    } else {
      // Fill the floor's share in runs that start from the tenant's zone, with the odd dark cell inside.
      let left = Math.round(share * nx + (r.next() - 0.5) * 0.8), i = start;
      const all = left, gap = o.max && all ? Math.max(0, (nx - all) / Math.ceil(all / ((run + o.max) / 2))) : 0;
      while (left > 0) {
        const n = Math.min(left, o.max ? r.int(Math.max(1, run - 1), o.max) : r.int(Math.max(2, run - 1), run + 3));
        const st: Run = { lit: Math.round(lvl * r.pick(o.levels ? [0.9, 1, 1] : [0.7, 0.85, 1, 1]) * 20) / 20, blind: bl > 0 && r.chance(0.25) ? bl : 0, light };
        for (let q = 0; q < n; q++) { row[(i + q) % nx] = st; }
        left -= n; i += n + (o.max ? Math.max(1, Math.round(gap * (0.5 + r.next()))) : r.int(1, 3));
      }
    }
    grid.push(row);
  }
  return (i: number, j: number) => grid[j][i];
}
export const occOf = (c: Ctx, o: Occ = {}): Occ => ({ ...o, k: (o.k ?? 1) * c.T.lit, fill: o.fill ?? c.T.fill });

/** Glazed field that falls back to one shader-varied quad at the far LOD. */
export function windows(c: Ctx, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, cell: number, ny: number, g: Glass, profile: number[], seed: number, o: Occ = {}, state?: (i: number, j: number) => Run) {
  const nx = Math.max(1, Math.round((s1 - s0) / cell)), oo = occOf(c, o);
  if (c.lod === 2) {
    let a = 0; for (let j = 0; j < ny; j++) a += profile[j % profile.length];
    c.m.glaze(f, s0, h0, s1, h1, d, c.m.glass(g, s1 - s0, h1 - h0, nx, ny, { lit: 0.8, blind: o.blind ?? 0 }, seed, Math.min(1, (a / ny) * oo.k! + c.T.fill)));
    return;
  }
  c.m.field(f, s0, h0, s1, h1, d, nx, ny, g, state ?? occupancy(profile, nx, ny, seed, oo), seed);
}

/**
 * Glazed field whose spandrels are real strips in front of the glass, so light baked on the facade
 * keeps every storey readable at night.
 */
export function banded(c: Ctx, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, cell: number, ny: number, g: Glass, profile: number[], seed: number, o: Occ, strip: Surf, out = 0.08, state?: (i: number, j: number) => Run) {
  const sp = g.frame?.[1] ?? 0.3, w = c.m.wash;
  c.m.wash = null;
  windows(c, f, s0, h0, s1, h1, d, cell, ny, g, profile, seed, o, state);
  c.m.wash = w;
  if (c.lod === 2) return;
  const ch = (h1 - h0) / ny;
  c.m.use(strip);
  for (let j = 0; j < ny; j++) {
    const h = h0 + j * ch;
    if (c.lod === 0) c.m.box(f, s0, h, d, s1, h + sp * ch, d + out, 49);
    else c.m.rect(f, s0, h, s1, h + sp * ch, d + out);
  }
}

/** Real wall over the opaque frame of a glazed field, so floodlight reaches the wall between windows. */
export function framed(c: Ctx, f: Frame, s0: number, h0: number, s1: number, h1: number, cell: number, ny: number, g: Glass, wall: Surf, out = 0.06) {
  const [fx, fy] = g.frame ?? [0, 0], nx = Math.max(1, Math.round((s1 - s0) / cell)), cw = (s1 - s0) / nx, ch = (h1 - h0) / ny;
  c.m.use(wall);
  for (let j = 0; j < ny; j++) c.m.rect(f, s0, h0 + j * ch, s1, h0 + (j + fy) * ch, out);
  for (let i = 0; i <= nx; i++) c.m.rect(f, Math.max(s0, s0 + (i - fx / 2) * cw), h0, Math.min(s1, s0 + (i + fx / 2) * cw), h1, out);
}

/** Soft light over a facade, strongest at `y0` and fading over `fall` metres. */
export function wash(c: Ctx, hex: string, k: number, y0: number, fall: number, floor = 0): Wash {
  const [r, g, b] = lin(hex), K = k * c.T.wash;
  return (p, n) => { const e = K * (floor + Math.exp(-Math.max(0, p[1] - y0) / fall)) * (n[1] > 0.7 ? 0.3 : 1); return [r * e, g * e, b * e]; };
}
export function both(a: Wash, b: Wash): Wash { return (p, n) => { const x = a(p, n), y = b(p, n); return [x[0] + y[0], x[1] + y[1], x[2] + y[2]]; }; }
export function flat(c: Ctx, hex: string, k: number): Wash { const [r, g, b] = lin(hex), K = k * c.T.wash; const v: Vec3 = [r * K, g * K, b * K]; return () => v; }

/** Wall with a row of recessed openings. */
export function punched(c: Ctx, f: Frame, h0: number, h1: number, n: number, w: number, sill: number, head: number, depth: number, wall: Surf, g: Glass, lit: number, seed: number, margin = 0, share = 1) {
  const m = c.m, L = f.len - 2 * margin, step = L / n, r = new Rng(seed);
  m.use(wall);
  if (c.lod === 2) {
    const gg: Glass = { ...g, frame: [Math.max(0, 1 - w / step), Math.min(0.9, sill / (h1 - h0))], frameColor: wall.tint };
    m.glaze(f, 0, h0, f.len, h1, 0, m.glass(gg, f.len, h1 - h0, n, 1, { lit, blind: 0 }, seed, 0.8 * share));
    return;
  }
  m.rect(f, 0, h0, f.len, h0 + sill); m.rect(f, 0, h0 + head, f.len, h1);
  let x = 0;
  for (let i = 0; i < n; i++) {
    const a = margin + step * (i + 0.5) - w / 2, b = a + w;
    m.use(wall); m.rect(f, x, h0 + sill, a, h0 + head); x = b;
    m.reveal(f, a, h0 + sill, b, h0 + head, -depth, 0);
    m.ao = 0.7;
    m.glaze(f, a, h0 + sill, b, h0 + head, -depth, m.glass(g, w, head - sill, Math.max(1, Math.round(w / 3)), 1, { lit: lit * r.pick([0.7, 1]) * (share < 1 && !r.chance(share) ? c.T.fill : 1), blind: 0 }, seed + i));
    m.ao = 1;
  }
  m.use(wall); m.rect(f, x, h0 + sill, f.len, h0 + head);
}

/** The frame of a ring whose outward normal best matches (nx, nz). */
export function facing(ring: Vec2[], nx: number, nz: number, min = 4): Frame {
  let best: Frame | null = null, bs = -9;
  for (const f of frames(ring)) { if (f.len < min) continue; const s = f.n[0] * nx + f.n[1] * nz; if (s > bs) { bs = s; best = f; } }
  return best!;
}
