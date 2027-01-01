import { closeSwap } from '../../core/detail';
import type { Rng } from '../../core/geom';
import { clamp } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import type { FacadeSpec } from '../../core/facade';
import { at } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, Material, Params, Part, Vec2, Vec3 } from '../../core/types';
import { HORZ, balusters, blk, columnRings } from './relief';
import type { Near } from './relief';
import type { Style } from './styles';

export type Arch = 'round' | 'pointed' | 'flat';

/** Per-part build state shared by the feature modules. */
export interface C {
  ctx: BuildCtx; g: Sink; part: Part; p: Params; st: Style; r: Rng; lod: number;
  orn: number; arch: Arch; shut: number; rain: number; porch: string;
  /** absolute heights */
  y0: number; gy: number; top: number; rh: number;
  /** storeys above y0 */
  n: number; fl: number;
  wm: Material; tm: Material; wall: Hex; trim: Hex; frame: Hex; accent: Hex;
  slot: number; start: number; budget: number;
  spec(o: Partial<FacadeSpec>, bal?: boolean): number;
  glow: number;
  near: Near;
}

export function S(c: C, m: Material, col: Hex, ao = 1, glow = 0) { c.g.surf({ mat: m, color: col, ao, glow }); }

/** Vertex in a frame. */
function V(g: Sink, f: Frame, s: number, h: number, d: number, nx: number, ny: number, nz: number, ao: number) {
  return g.vtx(f.x + f.tx * s + f.nx * d, f.y + h, f.z + f.tz * s + f.nz * d, nx, ny, nz, Math.abs(ny) > 0.7 ? s : s + d, Math.abs(ny) > 0.7 ? d : h, ao);
}
const quadIdx = (g: Sink, i: number) => { g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3); };

/** Horizontal face in a frame (up = true faces up). */
export function hz(g: Sink, f: Frame, s0: number, s1: number, h: number, d0: number, d1: number, up = true, aoIn = 0.8, aoOut = 1) {
  const ny = up ? 1 : -1;
  const i = up ? V(g, f, s0, h, d1, 0, ny, 0, aoOut) : V(g, f, s0, h, d0, 0, ny, 0, aoIn);
  if (up) { V(g, f, s1, h, d1, 0, ny, 0, aoOut); V(g, f, s1, h, d0, 0, ny, 0, aoIn); V(g, f, s0, h, d0, 0, ny, 0, aoIn); }
  else { V(g, f, s1, h, d0, 0, ny, 0, aoIn); V(g, f, s1, h, d1, 0, ny, 0, aoOut); V(g, f, s0, h, d1, 0, ny, 0, aoOut); }
  quadIdx(g, i);
}
/** Side face at s spanning d0..d1; dir +1 faces +s. */
export function side(g: Sink, f: Frame, s: number, h0: number, h1: number, d0: number, d1: number, dir: number, ao0 = 0.75, ao1 = 1) {
  const nx = f.tx * dir, nz = f.tz * dir;
  let i: number;
  if (dir < 0) { i = V(g, f, s, h0, d0, nx, 0, nz, ao0); V(g, f, s, h0, d1, nx, 0, nz, ao1); V(g, f, s, h1, d1, nx, 0, nz, ao1); V(g, f, s, h1, d0, nx, 0, nz, ao0); }
  else { i = V(g, f, s, h0, d1, nx, 0, nz, ao1); V(g, f, s, h0, d0, nx, 0, nz, ao0); V(g, f, s, h1, d0, nx, 0, nz, ao0); V(g, f, s, h1, d1, nx, 0, nz, ao1); }
  quadIdx(g, i);
}
export const TOPCAP = 1, UNDER = 2, BACK = 4;
/** Cheap box: front and sides, optional top/underside/back. */
export function bx(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, fl = 0, aoIn = 0.75) {
  g.rect(f, s0, h0, s1, h1, d1);
  side(g, f, s0, h0, h1, d0, d1, -1, aoIn); side(g, f, s1, h0, h1, d0, d1, 1, aoIn);
  if (fl & TOPCAP) hz(g, f, s0, s1, h1, d0, d1, true, aoIn);
  if (fl & UNDER) hz(g, f, s0, s1, h0, d0, d1, false, aoIn * 0.8, 0.85);
  if (fl & BACK) g.quad(at(f, s1, h0, d0), at(f, s0, h0, d0), at(f, s0, h1, d0), at(f, s1, h1, d0), [aoIn, aoIn, aoIn, aoIn]);
}
/** Horizontal moulding along a wall. */
export function band(g: Sink, f: Frame, s0: number, s1: number, h: number, t: number, d: number, d0 = 0, caps = true) {
  g.rect(f, s0, h - t, s1, h, d);
  hz(g, f, s0, s1, h - t, d0, d, false, 0.55, 0.85);
  if (caps) hz(g, f, s0, s1, h, d0, d, true, 0.85, 1);
}

/** Point k of n along an arch from left (+0) to right. */
export function archPt(a: Arch, s0: number, s1: number, hs: number, hTop: number, k: number, n: number, out: Vec2 = [0, 0]): Vec2 {
  const r = (s1 - s0) / 2, m = s0 + r, up = hTop - hs, t = k / n;
  if (a === 'pointed') {
    // two-centred pointed arch
    const u = t <= 0.5 ? t * 2 : (1 - t) * 2, th = u * (Math.PI / 3);
    const x = 2 - 2 * Math.cos(th), y = Math.sin(th) / 0.8660254;
    out[0] = t <= 0.5 ? s0 + x * r : s1 - x * r; out[1] = hs + y * up;
  } else { const th = t * Math.PI; out[0] = m - r * Math.cos(th); out[1] = hs + up * Math.sin(th); }
  return out;
}

/** Wall filling the corners between an arch and its bounding rectangle, plus the intrados when depth > 0. */
export function spandrel(g: Sink, f: Frame, a: Arch, s0: number, s1: number, hs: number, top: number, n: number, d = 0, depth = 0)  {
  const P: Vec2 = [0, 0], m = (s0 + s1) / 2;
  for (let half = 0; half < 2; half++) {
    const base = V(g, f, half ? s1 : s0, top, d, f.nx, 0, f.nz, 1);
    const k0 = half ? n / 2 : 0;
    for (let k = 0; k <= n / 2; k++) { archPt(a, s0, s1, hs, top, k0 + k, n, P); V(g, f, P[0], P[1], d, f.nx, 0, f.nz, 1); }
    for (let k = 0; k < n / 2; k++) g.tri(base, base + 1 + k, base + 2 + k);
  }
  if (depth > 0) {
    let i = -1;
    for (let k = 0; k <= n; k++) {
      archPt(a, s0, s1, hs, top, k, n, P);
      let hx = m - P[0], hy = hs - P[1]; const l = Math.hypot(hx, hy) || 1; hx /= l; hy /= l;
      const q = V(g, f, P[0], P[1], d, hx * f.tx, hy, hx * f.tz, 0.8);
      V(g, f, P[0], P[1], d - depth, hx * f.tx, hy, hx * f.tz, 0.5);
      if (i >= 0) { g.tri(i, i + 1, q + 1); g.tri(i, q + 1, q); }
      i = q;
    }
  }
}
/** Filled arch head on a wall. */
export function fan(g: Sink, f: Frame, a: Arch, s0: number, s1: number, hs: number, top: number, n: number, d: number) {
  const P: Vec2 = [0, 0], c = V(g, f, (s0 + s1) / 2, hs, d, f.nx, 0, f.nz, 1);
  for (let k = 0; k <= n; k++) { archPt(a, s0, s1, hs, top, k, n, P); V(g, f, P[0], P[1], d, f.nx, 0, f.nz, 1); }
  for (let k = 0; k < n; k++) g.tri(c, c + 2 + k, c + 1 + k);
}
/** Arch moulding (archivolt). */
export function ring(g: Sink, f: Frame, a: Arch, s0: number, s1: number, hs: number, top: number, w: number, n: number, d: number) {
  const P: Vec2 = [0, 0]; let i = -1;
  for (let k = 0; k <= n; k++) {
    archPt(a, s0, s1, hs, top, k, n, P);
    const q = V(g, f, P[0], P[1], d, f.nx, 0, f.nz, 1);
    archPt(a, s0 - w, s1 + w, hs, top + w, k, n, P); V(g, f, P[0], P[1], d, f.nx, 0, f.nz, 1);
    if (i >= 0) { g.tri(i, q, q + 1); g.tri(i, q + 1, i + 1); }
    i = q;
  }
}
export function disc(g: Sink, f: Frame, s: number, h: number, r: number, n: number, d: number) {
  const c = V(g, f, s, h, d, f.nx, 0, f.nz, 1);
  for (let k = 0; k < n; k++) { const t = (k / n) * Math.PI * 2; V(g, f, s + Math.cos(t) * r, h + Math.sin(t) * r, d, f.nx, 0, f.nz, 1); }
  for (let k = 0; k < n; k++) g.tri(c, c + 1 + k, c + 1 + ((k + 1) % n));
}
/** Triangle in a frame, counter-clockwise. */
export function t3(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, s2: number, h2: number, d: number) {
  const i = V(g, f, s0, h0, d, f.nx, 0, f.nz, 1); V(g, f, s1, h1, d, f.nx, 0, f.nz, 1); V(g, f, s2, h2, d, f.nx, 0, f.nz, 1); g.tri(i, i + 1, i + 2);
}

/** Classic column standing in a frame. */
export function column(c: C, f: Frame, s: number, d: number, h0: number, h1: number, r: number, rich: boolean) {
  const g = c.g, x = f.x + f.tx * s + f.nx * d, z = f.z + f.tz * s + f.nz * d, H = h1 - h0;
  if (c.lod > 0) { bx(g, f, s - r, h0, s + r, h1, d - r, d + r); return; }
  const seg = rich ? 12 : 8, bh = clamp(r * 0.9, 0.2, 0.45), cap = f.y + h1 - bh * 0.6 - r * 0.9;
  g.cyl(x, f.y + h0 + bh, z, r, H - 2 * bh, seg, r * 0.86, false);
  bx(g, f, s - r * 1.3, h0, s + r * 1.3, h0 + bh, d - r * 1.3, d + r * 1.3, TOPCAP | BACK, 0.8);
  bx(g, f, s - r * 1.35, h1 - bh * 0.6, s + r * 1.35, h1, d - r * 1.35, d + r * 1.35, UNDER | BACK, 0.6);
  g.cyl(x, cap, z, r * 0.88, r * 0.9, seg, r * 1.3, false);
  if (c.near.on) { const st = g.save(); c.near.add(f, s, () => { g.restore(st); columnRings(g, x, f.y + h0 + bh, cap - r * 0.18, z, r); }); }
}

/** Facade quad mapping one or more window cells of a spec with bay*floor cells. */
export function cells(g: Sink, f: Frame, slot: number, bay: number, fl: number, s0: number, h0: number, s1: number, h1: number, nb = 1, nf = 1, d = 0, phase = 0, aoLo = 1, aoHi = 1) {
  g.facade(slot);
  const ky = (nf * fl) / (h1 - h0), u0 = phase * bay, u1 = u0 + nb * bay;
  const X0 = f.x + f.tx * s0 + f.nx * d, Z0 = f.z + f.tz * s0 + f.nz * d, X1 = f.x + f.tx * s1 + f.nx * d, Z1 = f.z + f.tz * s1 + f.nz * d;
  const i = g.vtx(X0, f.y + h0, Z0, f.nx, 0, f.nz, u0, 0, aoLo);
  g.vtx(X1, f.y + h0, Z1, f.nx, 0, f.nz, u1, 0, aoLo);
  g.vtx(X1, f.y + h1, Z1, f.nx, 0, f.nz, u1, (h1 - h0) * ky, aoHi);
  g.vtx(X0, f.y + h1, Z0, f.nx, 0, f.nz, u0, (h1 - h0) * ky, aoHi);
  quadIdx(g, i);
}

/** Balustrade between s0 and s1. Turned balusters replace the shader infill near the camera. */
export function balustrade(c: C, f: Frame, s0: number, s1: number, h: number, d: number, H = 0.95, both = false) {
  const g = c.g, L = s1 - s0; if (L < 0.4) return;
  const slot = c.spec({}, true), n = Math.max(1, Math.round(L / 0.3));
  const flat = () => {
    cells(g, f, slot, 0.3, 1, s0, h + 0.12, s1, h + H - 0.12, n, 1, d - 0.08);
    if (both) cells(g, flip(f), slot, 0.3, 1, -s1, h + 0.12, -s0, h + H - 0.12, n, 1, -(d - 0.16));
  };
  if (c.near.left > n * 24) closeSwap(c.ctx, flat, () => { S(c, c.tm, c.trim, 1, c.glow * 0.3); balusters(g, f, s0, s1, h + 0.14, h + H - 0.14, d - 0.12, 0.32); }, { shadow: 'swap' });
  else flat();
  S(c, c.tm, c.trim);
  if (c.lod) { g.rect(f, s0, h + H - 0.14, s1, h + H, d); g.rect(f, s0, h, s1, h + 0.14, d); hz(g, f, s0, s1, h + H, d - 0.25, d, true, 1, 1); }
  else { blk(g, f, s0, h + H - 0.15, s1, h + H, d - 0.28, d + 0.04, HORZ); blk(g, f, s0, h, s1, h + 0.14, d - 0.25, d, HORZ); }
  if (both) g.rect(flip(f), -s1, h + H - 0.14, -s0, h + H, -(d - 0.28));
}
export const flip = (f: Frame): Frame => ({ ...f, tx: -f.tx, tz: -f.tz, nx: -f.nx, nz: -f.nz });

/** Vertex on a wall frame with its own night glow, so light can fall off smoothly across a face. */
export function gv(g: Sink, f: Frame, s: number, h: number, d: number, glow: number, ao = 1) {
  g.glow(glow);
  return V(g, f, s, h, d, f.nx, 0, f.nz, ao);
}
/** Wall patch whose glow varies per corner: bottom-left, bottom-right, top-right, top-left. */
export function lit(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, a: number, b = a, c = b, e = a, ao = 1) {
  if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
  const i = gv(g, f, s0, h0, d, a, ao); gv(g, f, s1, h0, d, b, ao); gv(g, f, s1, h1, d, c, ao); gv(g, f, s0, h1, d, e, ao);
  quadIdx(g, i);
}
/** Free quad with per-corner glow. */
export function litQuad(g: Sink, q: Vec3[], n: Vec3, k: number[], ao = 1) {
  const i = g.vertexCount;
  q.forEach((p, j) => { g.glow(k[j]); g.vtx(p[0], p[1], p[2], n[0], n[1], n[2], p[0] + p[2] * 0.37, Math.abs(n[1]) > 0.7 ? p[2] : p[1], ao); });
  quadIdx(g, i);
}
