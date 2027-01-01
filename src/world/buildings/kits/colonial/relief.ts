// Modelled relief shared by the generic and the fitted buildings: pierced walls, solid mouldings,
// turned columns and balusters, and a collector that batches fine detail into close-tier pieces.
import { closeOnly, louvres, recessAO, trimBox, windowFrame } from '../../core/detail';
import { facadeLayout } from '../../core/facade';
import { clamp } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { FM_GLASS_BARS, FM_WALL } from '../../core/scans';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at } from '../../core/sink';
import type { CloseShadow, Frame, Sink, Surf } from '../../core/sink';
import type { Vec2 } from '../../core/types';
import { archPt, ring } from './kit';
import type { Arch } from './kit';

export const VERT = F_FRONT | F_LEFT | F_RIGHT, HORZ = F_FRONT | F_TOP | F_BOTTOM, ALL5 = VERT | F_TOP | F_BOTTOM;
/** Block standing out from a wall; `faces` picks the sides drawn. */
export const blk = (g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, faces = ALL5, ao = 0.65) => trimBox(g, f, s0, h0, d0, s1, h1, d1, faces, ao);

export interface Hole { s0: number; h0: number; s1: number; h1: number }

/** Fill [s0,s1]x[h0,h1] around rectangular holes, merging equal spans of neighbouring rows. */
export function pierce(s0: number, h0: number, s1: number, h1: number, holes: Hole[], emit: (a: number, b: number, c: number, e: number) => void) {
  const hs = holes.filter((o) => o.s1 > s0 && o.s0 < s1 && o.h1 > h0 && o.h0 < h1);
  if (!hs.length) { emit(s0, h0, s1, h1); return; }
  const ys = [h0, h1];
  for (const o of hs) { if (o.h0 > h0) ys.push(o.h0); if (o.h1 < h1) ys.push(o.h1); }
  ys.sort((a, b) => a - b);
  hs.sort((a, b) => a.s0 - b.s0);
  let open = new Map<string, [number, number, number]>();
  const key = (a: number, b: number) => `${Math.round(a * 500)}:${Math.round(b * 500)}`;
  for (let j = 0; j < ys.length - 1; j++) {
    const y0 = ys[j], y1 = ys[j + 1];
    if (y1 - y0 < 1e-3) continue;
    const mid = (y0 + y1) / 2, next = new Map<string, [number, number, number]>();
    const span = (a: number, b: number) => {
      if (b - a < 1e-3) return;
      const k = key(a, b), prev = open.get(k);
      if (prev) { open.delete(k); next.set(k, prev); } else next.set(k, [a, b, y0]);
    };
    let x = s0;
    for (const o of hs) { if (o.h0 > mid || o.h1 < mid) continue; span(x, Math.max(s0, o.s0)); x = Math.max(x, Math.min(s1, o.s1)); }
    span(x, s1);
    for (const [a, b, y] of open.values()) emit(a, y, b, y0);
    open = next;
  }
  for (const [a, b, y] of open.values()) emit(a, y, b, h1);
}

/** Vertex in a frame with a frame-space normal. */
function fv(g: Sink, f: Frame, s: number, h: number, d: number, ns: number, nh: number, nd: number, ao: number, u = s + d, v = h) {
  return g.vtx(f.x + f.tx * s + f.nx * d, f.y + h, f.z + f.tz * s + f.nz * d, f.tx * ns + f.nx * nd, nh, f.tz * ns + f.nz * nd, u, v, ao);
}
const qi = (g: Sink, i: number) => { g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3); };

/** Strip following an arch between depths d0 (back) and d1 (front); `out` faces away from the opening. */
export function archStrip(g: Sink, f: Frame, a: Arch, s0: number, s1: number, hs: number, top: number, n: number, d0: number, d1: number, out = false, ao = 0.5) {
  const P: Vec2 = [0, 0], m = (s0 + s1) / 2; let i = -1;
  for (let k = 0; k <= n; k++) {
    archPt(a, s0, s1, hs, top, k, n, P);
    let hx = m - P[0], hy = hs - P[1]; const l = (Math.hypot(hx, hy) || 1) * (out ? -1 : 1); hx /= l; hy /= l;
    const q = fv(g, f, P[0], P[1], d1, hx, hy, 0, out ? 1 : 0.85, k * 0.5, d1);
    fv(g, f, P[0], P[1], d0, hx, hy, 0, ao, k * 0.5, d0);
    if (i >= 0) { if (out) { g.tri(i, q + 1, i + 1); g.tri(i, q, q + 1); } else { g.tri(i, i + 1, q + 1); g.tri(i, q + 1, q); } }
    i = q;
  }
}
/** Solid archivolt standing `t` proud of the wall at d. */
export function archivolt(g: Sink, f: Frame, a: Arch, s0: number, s1: number, hs: number, top: number, w: number, n: number, d: number, t: number, inner = true) {
  ring(g, f, a, s0, s1, hs, top, w, n, d + t);
  archStrip(g, f, a, s0 - w, s1 + w, hs, top + w, n, d, d + t, true, 0.6);
  if (inner) archStrip(g, f, a, s0, s1, hs, top, n, d, d + t, false, 0.7);
}
/** Circular moulding of width w around radius r, standing t proud. */
export function annulus(g: Sink, f: Frame, s: number, h: number, r: number, w: number, n: number, d: number, t: number) {
  const i0 = g.vertexCount;
  for (let k = 0; k <= n; k++) {
    const th = (k / n) * Math.PI * 2, c = Math.cos(th), q = Math.sin(th), R = r + w;
    fv(g, f, s + c * r, h + q * r, d + t, 0, 0, 1, 1); fv(g, f, s + c * R, h + q * R, d + t, 0, 0, 1, 1);
    fv(g, f, s + c * R, h + q * R, d + t, c, q, 0, 1); fv(g, f, s + c * R, h + q * R, d, c, q, 0, 0.6);
    fv(g, f, s + c * r, h + q * r, d + t, -c, -q, 0, 0.85); fv(g, f, s + c * r, h + q * r, d, -c, -q, 0, 0.5);
    if (!k) continue;
    const a = i0 + (k - 1) * 6, b = a + 6;
    g.tri(a, a + 1, b + 1); g.tri(a, b + 1, b);
    g.tri(a + 2, a + 3, b + 3); g.tri(a + 2, b + 3, b + 2);
    g.tri(a + 4, b + 5, a + 5); g.tri(a + 4, b + 4, b + 5);
  }
}

/** Run a profile of [out, up] pairs along a wall, with optional end caps. */
export function mould(g: Sink, f: Frame, s0: number, s1: number, h: number, d: number, prof: Vec2[], caps = true) {
  if (s1 - s0 < 0.02) return;
  for (let k = 0; k < prof.length - 1; k++) {
    const [o0, y0] = prof[k], [o1, y1] = prof[k + 1], l = Math.hypot(o1 - o0, y1 - y0); if (l < 1e-4) continue;
    const nh = -(o1 - o0) / l, nd = (y1 - y0) / l, a0 = nh < -0.3 ? 0.5 : 0.95, a1 = nh < -0.3 ? 0.8 : 1;
    const i = fv(g, f, s0, h + y0, d + o0, 0, nh, nd, a0, s0, h + y0 + o0); fv(g, f, s1, h + y0, d + o0, 0, nh, nd, a0, s1, h + y0 + o0);
    fv(g, f, s1, h + y1, d + o1, 0, nh, nd, a1, s1, h + y1 + o1); fv(g, f, s0, h + y1, d + o1, 0, nh, nd, a1, s0, h + y1 + o1); qi(g, i);
  }
  if (!caps) return;
  for (const [s, dir] of [[s0, -1], [s1, 1]]) {
    const i = g.vertexCount;
    for (const [o, y] of prof) fv(g, f, s, h + y, d + o, dir, 0, 0, 0.85);
    for (let k = 1; k < prof.length - 1; k++) { if (dir < 0) g.tri(i, i + k, i + k + 1); else g.tri(i, i + k + 1, i + k); }
  }
}
/** Cheaper cornice profile: bed mould, corona and drip. */
export const corniceP = (p: number, h: number): Vec2[] => [[0, 0], [p * 0.3, 0.02], [p * 0.38, h * 0.35], [p, h * 0.5], [p, h * 0.88], [0, h]];
export const courseP = (p: number, h: number): Vec2[] => [[0, 0], [p * 0.55, h * 0.25], [p, h * 0.4], [p, h * 0.85], [0, h]];

/** Row of dentils or modillions under a cornice. */
export function dentils(g: Sink, f: Frame, s0: number, s1: number, h: number, d: number, pitch: number, w: number, t: number, out: number) {
  const n = Math.max(1, Math.floor((s1 - s0) / pitch)), st = (s1 - s0) / n;
  for (let i = 0; i < n; i++) { const s = s0 + (i + 0.5) * st; blk(g, f, s - w / 2, h - t, s + w / 2, h, d, d + out, VERT | F_BOTTOM, 0.5); }
}
/** Courses of raised rustication blocks over a pier. */
export function courses(g: Sink, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number, out = 0.08, pitch = 0.55) {
  const n = Math.max(1, Math.round((h1 - h0) / pitch)), st = (h1 - h0) / n;
  for (let i = 0; i < n; i++) blk(g, f, s0, h0 + i * st + 0.04, s1, h0 + (i + 1) * st - 0.04, d, d + out, ALL5, 0.45);
}

/** Turned solid from [radius, height] pairs. */
export function lathe(g: Sink, x: number, y: number, z: number, prof: Vec2[], seg: number, rot = 0, arc = Math.PI * 2) {
  for (let k = 0; k < prof.length - 1; k++) {
    const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], l = Math.hypot(r1 - r0, y1 - y0); if (l < 1e-5) continue;
    const nr = (y1 - y0) / l, ny = -(r1 - r0) / l, i0 = g.vertexCount;
    for (let i = 0; i <= seg; i++) {
      const t = rot + (i / seg) * arc, c = Math.cos(t), s = -Math.sin(t);
      g.vtx(x + c * r0, y + y0, z + s * r0, c * nr, ny, s * nr, t * r0, y0, ny < -0.2 ? 0.65 : 0.9);
      g.vtx(x + c * r1, y + y1, z + s * r1, c * nr, ny, s * nr, t * r0, y1, ny < -0.2 ? 0.8 : 1);
      if (i) { const q = i0 + i * 2; g.tri(q - 2, q, q + 1); g.tri(q - 2, q + 1, q - 1); }
    }
  }
}
/** Moulded base and capital rings around an existing shaft. */
export function columnRings(g: Sink, x: number, y0: number, y1: number, z: number, r: number, seg = 10) {
  lathe(g, x, y0, z, [[r * 1.22, 0], [r * 1.26, r * 0.18], [r * 1.08, r * 0.34], [r * 1.14, r * 0.46], [r, r * 0.6]], seg);
  lathe(g, x, y1, z, [[r * 0.9, 0], [r * 1.02, r * 0.08], [r * 0.92, r * 0.18]], seg);
}
/** Row of turned balusters between h0 and h1. */
export function balusters(g: Sink, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number, pitch = 0.3, seg = 4) {
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), st = (s1 - s0) / n, H = h1 - h0, r = Math.min(st * 0.36, 0.11);
  const prof: Vec2[] = [[r * 0.7, 0], [r, H * 0.3], [r * 0.45, H * 0.78], [r * 0.7, H]];
  const rot = Math.atan2(-f.nz, f.nx) + Math.PI / seg;
  for (let i = 0; i < n; i++) { const [x, y, z] = at(f, s0 + (i + 0.5) * st, h0, d); lathe(g, x, y, z, prof, seg, rot); }
}
/** Frame, meeting stiles and louvre blades in front of a shuttered opening. */
export function shutterLeaves(g: Sink, f: Frame, o: Hole, d: number, leaves = o.s1 - o.s0 > 0.8 ? 2 : 1, pitch = 0.16) {
  windowFrame(g, f, o.s0, o.h0, o.s1, o.h1, d, 0.06, 0.07, leaves, o.h1 - o.h0 > 2.2 ? 2 : 1);
  louvres(g, f, { s0: o.s0 + 0.06, h0: o.h0 + 0.06, s1: o.s1 - 0.06, h1: o.h1 - 0.06 }, d + 0.05, pitch, 0.045, false, true);
}
/** Modelled glazing bars standing proud of glass at d. */
export function joinery(g: Sink, f: Frame, o: Hole, d: number, cols: number, rows: number, w = 0.05, p = 0.07, sides = 15) {
  windowFrame(g, f, o.s0, o.h0, o.s1, o.h1, d, w, p, cols, rows, sides);
}
/** Thin bar between two points of a frame plane. */
export function bar(g: Sink, f: Frame, a: Vec2, b: Vec2, d: number, r: number, seg = 3) { g.beam(at(f, a[0], a[1], d), at(f, b[0], b[1], d), r, seg); }

/** Collects fine detail and emits it as a few close-tier pieces per neighbourhood. */
export class Near {
  private groups = new Map<string, { shadow: CloseShadow; reach: number; fns: (() => void)[] }>();
  readonly on: boolean; readonly fine: boolean; private start: number; private cap: number;
  constructor(private ctx: BuildCtx, cap = 9000) {
    this.on = !!ctx.close && ctx.lod === 0; this.fine = (ctx.g.quality ?? 0.8) >= 1; this.start = ctx.g.closeTris;
    this.cap = cap * (this.fine ? 1.8 : 1) * clamp(ctx.detail, 0.6, 1.1);
  }
  get left() { return this.on ? this.cap - (this.ctx.g.closeTris - this.start) : 0; }
  add(f: Frame, s: number, fn: () => void, shadow: CloseShadow = 'none', reach = 1) {
    if (!this.on) return;
    const x = f.x + f.tx * s, z = f.z + f.tz * s, k = `${Math.floor(x / 28)},${Math.floor(z / 28)},${shadow},${reach}`;
    let q = this.groups.get(k); if (!q) { q = { shadow, reach, fns: [] }; this.groups.set(k, q); }
    q.fns.push(fn);
  }
  flush() {
    for (const q of this.groups.values()) {
      if (this.left <= 0) break;
      closeOnly(this.ctx, () => { for (const fn of q.fns) { if (this.left <= 0) break; fn(); } }, { shadow: q.shadow, reach: q.reach });
    }
    this.groups.clear();
  }
}

/** Facade quad with explicit uv, in one of the modelled modes. */
export function fquad(g: Sink, f: Frame, slot: number, mode: number, s0: number, h0: number, s1: number, h1: number, d: number, uv: (s: number, h: number) => Vec2, lo = 1, hi = 1) {
  if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
  g.facade(slot).mode(mode);
  const V = (s: number, h: number, ao: number) => { const [u, v] = uv(s, h); return fv(g, f, s, h, d, 0, 0, 1, ao, u, v); };
  const i = V(s0, h0, lo); V(s1, h0, lo); V(s1, h1, hi); V(s0, h1, hi); qi(g, i);
}

export interface CutOpts { depth: number; reveal: Surf; trim: Surf; frame: Surf; sills: boolean; heads: boolean; budget: number; ao: number }
/**
 * Model a stretched shader facade: openings cut back into the wall, keeping the shader's own wall and
 * glass so lighting matches. `u(s)` and `v(h)` map frame coordinates to facade metres.
 */
export function cutFacade(g: Sink, f: Frame, slot: number, s0: number, h0: number, s1: number, h1: number, d: number, U: (s: number) => number, V: (h: number) => number, o: CutOpts) {
  const L = facadeLayout(g.raw().fac, slot), ku = (U(s1) - U(s0)) / (s1 - s0), kv = (V(h1) - V(h0)) / (h1 - h0);
  const S = (u: number) => s0 + (u - U(s0)) / ku, H = (v: number) => h0 + (v - V(h0)) / kv, uv = (s: number, h: number): Vec2 => [U(s), V(h)];
  const grp = Math.max(1, L.group), sub = (L.x1 - L.x0) / grp, arch = L.pat === 7, t0 = g.closeTris;
  let y = h0;
  for (let j = Math.floor(V(h0) / L.floor + 1e-3); H(j * L.floor) < h1 - 0.01; j++) {
    const ya = H((j + L.y0) * L.floor), yb = H((j + L.y1) * L.floor);
    if (ya < h0 - 0.01 || yb > h1 + 0.01 || g.closeTris - t0 > o.budget) break;
    fquad(g, f, slot, FM_WALL, s0, y, s1, ya, d, uv, o.ao, o.ao);
    let x = s0;
    for (let i = Math.floor(U(s0) / L.bay + 1e-3); S(i * L.bay) < s1 - 0.01; i++) for (let q = 0; q < grp; q++) {
      let a0 = L.x0 + q * sub, a1 = a0 + sub; if (grp > 1) { a0 += sub * 0.14; a1 = a0 + sub * 0.72; }
      const a = S((i + a0) * L.bay), b = S((i + a1) * L.bay);
      if (a < s0 - 0.01 || b > s1 + 0.01 || b - a < 0.3) continue;
      fquad(g, f, slot, FM_WALL, x, ya, a, yb, d, uv, o.ao, o.ao); x = b;
      const A = recessAO(b - a, yb - ya, o.depth), back = d - o.depth, hs = arch ? Math.max(ya, yb - (b - a) / 2) : yb;
      fquad(g, f, slot, FM_GLASS_BARS, a, ya, b, yb, back, uv, Math.min(1, A + 0.2), A);
      g.surf(o.reveal);
      reveal4(g, f, a, ya, b, hs, d, back, A, !arch);
      if (arch) {
        archStrip(g, f, 'round', a, b, hs, yb, 8, back, d, false, A);
        g.facade(slot).mode(FM_WALL);
        const P: Vec2 = [0, 0], W = (s: number, h: number) => fv(g, f, s, h, d, 0, 0, 1, o.ao, U(s), V(h));
        for (let half = 0; half < 2; half++) {
          const c = W(half ? b : a, yb);
          for (let k = 0; k <= 4; k++) { archPt('round', a, b, hs, yb, half * 4 + k, 8, P); W(P[0], P[1]); }
          for (let k = 0; k < 4; k++) g.tri(c, c + 1 + k, c + 2 + k);
        }
      }
      g.surf(o.frame); windowFrame(g, f, a, ya, b, hs, back, 0.05, 0.08, b - a > 1 ? 2 : 1, 1, arch ? 13 : 15);
      g.surf(o.trim);
      if (o.sills && ya - h0 > 0.15) blk(g, f, a - 0.1, ya - 0.14, b + 0.1, ya, d, d + 0.2);
      if (o.heads) {
        if (arch) archivolt(g, f, 'round', a, b, hs, yb, 0.16, 6, d, 0.1);
        else if (h1 - yb > 0.3) blk(g, f, a - 0.14, yb, b + 0.14, yb + 0.22, d, d + 0.18);
      }
    }
    fquad(g, f, slot, FM_WALL, x, ya, s1, yb, d, uv, o.ao, o.ao);
    y = yb;
  }
  fquad(g, f, slot, 0, s0, y, s1, h1, d, uv, o.ao, o.ao);
}
export const canCut = (g: Sink, slot: number) => { const L = facadeLayout(g.raw().fac, slot); return (L.pat === 3 || L.pat === 7 || L.pat === 13) && L.x1 - L.x0 > 0.1 && L.x1 - L.x0 < 0.95 && !L.openBay && !L.decorated; };

/** Four inward sides of a rectangular recess. */
export function reveal4(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, b: number, A = 0.5, head = true, sill = true) {
  let i = fv(g, f, s0, h0, d, 1, 0, 0, 0.92, d); fv(g, f, s0, h0, b, 1, 0, 0, A, b); fv(g, f, s0, h1, b, 1, 0, 0, A * 0.85, b); fv(g, f, s0, h1, d, 1, 0, 0, 0.85, d); qi(g, i);
  i = fv(g, f, s1, h0, b, -1, 0, 0, A, b); fv(g, f, s1, h0, d, -1, 0, 0, 0.92, d); fv(g, f, s1, h1, d, -1, 0, 0, 0.85, d); fv(g, f, s1, h1, b, -1, 0, 0, A * 0.85, b); qi(g, i);
  if (head) { i = fv(g, f, s0, h1, b, 0, -1, 0, A * 0.8, s0, b); fv(g, f, s1, h1, b, 0, -1, 0, A * 0.8, s1, b); fv(g, f, s1, h1, d, 0, -1, 0, 0.7, s1, d); fv(g, f, s0, h1, d, 0, -1, 0, 0.7, s0, d); qi(g, i); }
  if (sill) { const c = Math.min(1, A + 0.25); i = fv(g, f, s0, h0, d, 0, 1, 0, 1, s0, d); fv(g, f, s1, h0, d, 0, 1, 0, 1, s1, d); fv(g, f, s1, h0, b, 0, 1, 0, c, s1, b); fv(g, f, s0, h0, b, 0, 1, 0, c, s0, b); qi(g, i); }
}
