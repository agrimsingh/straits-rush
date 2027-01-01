// Finds plain walls left in the emitted geometry and dresses the ones seen from the race routes.
import { closeOnly, louvres } from '../../core/detail';
import { FACADE_FLOATS, facadeLayout, matId, rgbOf } from '../../core/facade';
import { clamp, mixHex, pointInPoly, rgbToHex, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { SCANS, scanCode } from '../../core/scans';
import type { Scan } from '../../core/scans';
import { F_BOTTOM, K_FACADE, K_PLAIN, K_TEXT, K_WEAR } from '../../core/sink';
import type { Frame, Sink, Surf } from '../../core/sink';
import { MATERIALS } from '../../core/types';
import type { Hex, Material, Part } from '../../core/types';
import { ALL5, SHELL, SLAB } from './common';
import { level, upright } from './depth';
import type { Finish } from './depth';
import { hash2 } from './finish';
import { rail } from './relief';
import { nearestRoute, routeAhead, tierOf } from './tier';

/** How far from a race route plain walls are dressed. */
export const BLANK_REACH = 260;
const MIN_W = 2.4, MIN_H = 2.2, MIN_AREA = 8;
/** Geometry this far in front of a wall counts as occupying it. */
const FRONT = 1.3;

/** A clear rectangle of plain wall. */
export interface Blank {
  /** origin at its bottom-left corner */
  f: Frame; w: number; h: number;
  mat: number; scan: number; rgb: [number, number, number]; glow: number; ao: number;
  /** distance to the nearest stretch of route in front */
  seen: number;
}

const SOLID = new Set((['concrete', 'plaster', 'stone', 'granite', 'tile', 'metal', 'paint', 'glass', 'membrane'] as Material[]).map(matId));
const PATTERNED = new Set((['louvre', 'perforated', 'corrugated', 'brick', 'timber', 'emissive', 'foliage'] as const).map(scanCode));

interface Piece { s0: number; s1: number; y0: number; y1: number; v: number }
interface Plane { nx: number; nz: number; d: number; pieces: Piece[]; s0: number; s1: number; y0: number; y1: number }

/** Triangles bucketed on the ground plane, in sink coordinates. */
class Grid {
  private cells = new Map<number, number[]>();
  private bb: Float32Array; private seen: Int32Array; private stamp = 0;
  readonly T: Uint32Array;
  constructor(P: Float32Array, T: Uint32Array) {
    this.T = T; const n = T.length / 3, bb = (this.bb = new Float32Array(n * 6)); this.seen = new Int32Array(n);
    for (let t = 0; t < n; t++) {
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, o = t * 6;
      for (let k = 0; k < 3; k++) { bb[o + k] = Math.min(P[a + k], P[b + k], P[c + k]); bb[o + 3 + k] = Math.max(P[a + k], P[b + k], P[c + k]); }
      for (let i = Math.floor(bb[o] / 6); i <= Math.floor(bb[o + 3] / 6); i++) for (let j = Math.floor(bb[o + 2] / 6); j <= Math.floor(bb[o + 5] / 6); j++) {
        const key = i * 65536 + j, l = this.cells.get(key); if (l) l.push(t); else this.cells.set(key, [t]);
      }
    }
  }
  near(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number[] {
    const out: number[] = [], st = ++this.stamp, bb = this.bb;
    for (let i = Math.floor(x0 / 6); i <= Math.floor(x1 / 6); i++) for (let j = Math.floor(z0 / 6); j <= Math.floor(z1 / 6); j++) {
      const l = this.cells.get(i * 65536 + j); if (!l) continue;
      for (const t of l) {
        if (this.seen[t] === st) continue; this.seen[t] = st;
        const o = t * 6;
        if (bb[o] <= x1 && bb[o + 3] >= x0 && bb[o + 1] <= y1 && bb[o + 4] >= y0 && bb[o + 2] <= z1 && bb[o + 5] >= z0) out.push(t);
      }
    }
    return out;
  }
}

/** Clear rectangles of an occupancy grid, in cells [i0, j0, i1, j1]. */
function clearRects(occ: Uint8Array, nx: number, ny: number, mw: number, mh: number, ma: number): number[][] {
  // columns with the same clear runs merge, so a field beside an opening keeps its full height
  const out: number[][] = [];
  let open = new Map<number, number[]>();
  const close = (R: number[]) => { const w = R[2] - R[0], h = R[3] - R[1]; if (w >= mw && w * h >= ma) out.push(R); };
  for (let i = 0; i < nx; i++) {
    const next = new Map<number, number[]>();
    for (let j = 0; j < ny; j++) {
      if (occ[j * nx + i]) continue;
      let e = j; while (e < ny && !occ[e * nx + i]) e++;
      if (e - j >= mh) { const k = j * 65536 + e, R = open.get(k); if (R) { R[2] = i + 1; next.set(k, R); open.delete(k); } else next.set(k, [i, j, i + 1, e]); }
      j = e;
    }
    for (const R of open.values()) close(R);
    open = next;
  }
  for (const R of open.values()) close(R);
  return out;
}

const hidden = (parts: Part[], x: number, y: number, z: number) => parts.some((q) => y > q.y0 + 0.2 && y < q.y1 - 0.2 && pointInPoly(x, z, q.poly, q.holes));

/** Plain wall rectangles emitted between two marks of the sink that a race route can see. */
export function findBlanks(ctx: BuildCtx, from: number[], reach = BLANK_REACH): Blank[] {
  const g = ctx.g, b = ctx.b, gy = b.groundY, ox = g.ox, oz = g.oz;
  if (nearestRoute(b.src.c[0], b.src.c[1], reach + 150).d >= reach + 150) return [];
  const { pos: P, nrm: N, tint: C, kind: K, idx: I, cut, slot: S, fac: F, infill } = g.raw();
  const i0 = from[1], i1 = g.indexCount;
  const inside = new Uint8Array(g.vertexCount - from[0]);
  for (let q = from[5]; q < infill.length; q++) inside.fill(1, infill[q].start - from[0], infill[q].start - from[0] + infill[q].count);

  const planes = new Map<string, Plane[]>();
  for (let i = i0; i + 5 < i1; i += 3) {
    const a = I[i], c = I[i + 1], e = I[i + 2], h = I[i + 5];
    if (I[i + 3] !== a || I[i + 4] !== e) continue;
    const k = a * 4, kind = K[k];
    let key: string;
    if (kind === K_PLAIN) {
      if (K[k + 3] === 0 || K[k + 2] > 40 || !SOLID.has(K[k + 1]) || PATTERNED.has(N[k + 3]) || inside[a - from[0]]) continue;
      key = `${K[k + 1]}/${N[k + 3]}/${C[k] >> 3}/${C[k + 1] >> 3}/${C[k + 2] >> 3}`;
    } else if (kind === K_FACADE) {
      const o = S[a] * FACADE_FLOATS;
      if (Math.round(F[o + 11]) !== 10) continue;
      key = `f${S[a]}`;
    } else continue;
    // upright rectangle: bottom-left, bottom-right, top-right, top-left
    const A = a * 3, B = c * 3, E = e * 3, Hh = h * 3;
    if (Math.abs(P[A + 1] - P[B + 1]) > 0.02 || Math.abs(P[E + 1] - P[Hh + 1]) > 0.02) continue;
    if (Math.abs(P[A] - P[Hh]) + Math.abs(P[A + 2] - P[Hh + 2]) + Math.abs(P[B] - P[E]) + Math.abs(P[B + 2] - P[E + 2]) > 0.03) continue;
    const y0 = Math.max(P[A + 1], gy), y1 = P[E + 1];
    if (y1 - y0 < 0.6) continue;
    const dx = P[B] - P[A], dz = P[B + 2] - P[A + 2], w = Math.hypot(dx, dz);
    if (w < 0.6) continue;
    i += 3;
    const tx = dx / w, tz = dz / w, nx = -tz, nz = tx, d = P[A] * nx + P[A + 2] * nz;
    const ang = Math.round(Math.atan2(nz, nx) * 100), gk = `${key}@${ang}`;
    let list = planes.get(gk); if (!list) planes.set(gk, (list = []));
    let pl = list.find((q) => Math.abs(q.d - d) < 0.03);
    if (!pl) list.push((pl = { nx, nz, d, pieces: [], s0: 1e9, s1: -1e9, y0: 1e9, y1: -1e9 }));
    const s0 = P[A] * pl.nz - P[A + 2] * pl.nx;
    pl.pieces.push({ s0, s1: s0 + w, y0, y1, v: a });
    pl.s0 = Math.min(pl.s0, s0); pl.s1 = Math.max(pl.s1, s0 + w); pl.y0 = Math.min(pl.y0, y0); pl.y1 = Math.max(pl.y1, y1);
  }
  const cands: Plane[] = [];
  for (const l of planes.values()) for (const q of l) if (q.s1 - q.s0 >= MIN_W && q.y1 - q.y0 >= MIN_H && q.pieces.reduce((s, p) => s + (p.s1 - p.s0) * (p.y1 - p.y0), 0) >= MIN_AREA) cands.push(q);
  if (!cands.length) return [];

  const T = new Uint32Array(i1 - i0 + cut.length - from[2]);
  T.set(I.subarray(i0, i1)); T.set(cut.slice(from[2]), i1 - i0);
  const grid = new Grid(P, T), out: Blank[] = [];
  const shops = ctx.frontages.filter((q) => q.kind !== 'lobby');

  for (const q of cands) {
    const { nx, nz, d } = q, tx = nz, tz = -nx;
    const X = (s: number, o = 0) => tx * s + nx * (d + o), Z = (s: number, o = 0) => tz * s + nz * (d + o);
    const mid = (q.s0 + q.s1) / 2, seen = routeAhead(X(mid) + ox, Z(mid) + oz, nx, nz, reach);
    if (seen >= reach) continue;
    const W = q.s1 - q.s0, H = q.y1 - q.y0, cell = Math.max(0.4, Math.sqrt((W * H) / 6000));
    const cx = Math.max(1, Math.round(W / cell)), cy = Math.max(1, Math.round(H / cell)), cw = W / cx, ch = H / cy;
    const occ = new Uint8Array(cx * cy).fill(1), own = new Int32Array(cx * cy).fill(-1);
    q.pieces.forEach((p, n) => {
      const a = Math.round((p.s0 - q.s0) / cw), e = Math.round((p.s1 - q.s0) / cw), u = Math.round((p.y0 - q.y0) / ch), v = Math.round((p.y1 - q.y0) / ch);
      for (let j = u; j < v; j++) { occ.fill(0, j * cx + a, j * cx + e); own.fill(n, j * cx + a, j * cx + e); }
    });
    const mark = (sa: number, sb: number, ya: number, yb: number) => {
      // thin members still take the cell they cross
      let a = Math.floor((sa - q.s0) / cw + 0.25), e = Math.ceil((sb - q.s0) / cw - 0.25), u = Math.floor((ya - q.y0) / ch + 0.25), v = Math.ceil((yb - q.y0) / ch - 0.25);
      if (e <= a) { a = Math.floor(((sa + sb) / 2 - q.s0) / cw); e = a + 1; }
      if (v <= u) { u = Math.floor(((ya + yb) / 2 - q.y0) / ch); v = u + 1; }
      a = Math.max(0, a); e = Math.min(cx, e); u = Math.max(0, u); v = Math.min(cy, v);
      if (e > a) for (let j = u; j < v; j++) occ.fill(1, j * cx + a, j * cx + e);
    };
    const xs = [X(q.s0), X(q.s1), X(q.s0, FRONT), X(q.s1, FRONT)], zs = [Z(q.s0), Z(q.s1), Z(q.s0, FRONT), Z(q.s1, FRONT)];
    const v0 = q.pieces[0].v * 4;
    for (const t of grid.near(Math.min(...xs), q.y0, Math.min(...zs), Math.max(...xs), q.y1, Math.max(...zs))) {
      const va = T[t * 3], ka = va * 4; if (K[ka] >= K_WEAR) continue;
      let sa = 1e9, sb = -1e9, ya = 1e9, yb = -1e9, da = 1e9, db = -1e9;
      for (let m = 0; m < 3; m++) {
        const o = T[t * 3 + m] * 3, x = P[o], y = P[o + 1], z = P[o + 2], s = x * tx + z * tz, dd = x * nx + z * nz - d;
        if (s < sa) sa = s; if (s > sb) sb = s; if (y < ya) ya = y; if (y > yb) yb = y; if (dd < da) da = dd; if (dd > db) db = dd;
      }
      if (db < 0.004 || da > FRONT) continue;
      if (sb < q.s0 + 0.05 || sa > q.s1 - 0.05 || yb < q.y0 + 0.05 || ya > q.y1 - 0.05) continue;
      // faint hairline joints of the same wall don't break it up
      if (db < 0.03 && K[ka] === K_PLAIN && K[v0] === K_PLAIN && Math.min(sb - sa, yb - ya) < 0.06) continue;
      const pad = K[ka] === K_TEXT ? 0.3 : 0;
      mark(sa - pad, sb + pad, ya - pad, yb + pad);
    }
    for (const s of shops) {
      if (s.normal[0] * nx + s.normal[1] * nz < 0.9) continue;
      const fx = s.a[0] - ox, fz = s.a[2] - oz, dd = fx * nx + fz * nz - d - s.recess;
      if (Math.abs(dd) > 1.5) continue;
      const fs = fx * tx + fz * tz;
      mark(fs - 0.2, fs + s.width + 0.2, s.floorY - 1, s.floorY + Math.max(s.opening.top, s.sign.top) + 0.2);
    }
    // walls buried in a sibling mass
    if (b.parts.length > 1) {
      const st = Math.max(1, Math.round(2 / cell));
      for (let j = 0; j < cy; j += st) for (let i = 0; i < cx; i += st) {
        const s = q.s0 + (i + st / 2) * cw, y = q.y0 + (j + st / 2) * ch;
        if (hidden(b.parts, X(s, 0.6) + ox, y, Z(s, 0.6) + oz)) for (let jj = j; jj < Math.min(cy, j + st); jj++) occ.fill(1, jj * cx + i, jj * cx + Math.min(cx, i + st));
      }
    }
    for (const [a, u, e, v] of clearRects(occ, cx, cy, Math.ceil(MIN_W / cw - 0.3), Math.ceil(MIN_H / ch - 0.3), MIN_AREA / (cw * ch))) {
      const p = q.pieces[Math.max(0, own[u * cx + a])], k = p.v * 4, s = q.s0 + a * cw;
      const f: Frame = { x: X(s) + ox, y: q.y0 + u * ch, z: Z(s) + oz, tx, tz, nx, nz, len: (e - a) * cw };
      let mat = K[k + 1], scan = N[k + 3], rgb: [number, number, number] = [C[k], C[k + 1], C[k + 2]], glow = K[k + 2] / 60;
      if (K[k] === K_FACADE) { const L = facadeLayout(F, S[p.v]); mat = L.mat; scan = L.scan; const c = rgbOf(L.wall); rgb = [c[0], c[1], c[2]]; glow = 0; }
      out.push({ f, w: (e - a) * cw, h: (v - u) * ch, mat, scan, rgb, glow, ao: clamp(C[k + 3] / 255, 0.6, 1), seen });
    }
  }
  return out;
}

// ---------- dressing ----------

const M_GLASS = matId('glass'), M_METAL = matId('metal');

/** Grid lines of a fixed pitch inside [0, len], anchored to the plane so neighbouring pieces line up. */
function lines(o: number, len: number, pitch: number): { at: number[]; n: number } {
  const first = Math.floor(o / pitch + 0.35), at = [0];
  for (let k = first + 1; k * pitch - o < len - pitch * 0.35; k++) at.push(k * pitch - o);
  at.push(len);
  return { at, n: first };
}

interface Look { col: Hex; surf: Surf; trim: Finish; dark: Hex; pw: number; ph: number; vary: number; seed: number; quiet: boolean }

function lookOf(q: Blank, seed: number, quiet: boolean): Look {
  const col = rgbToHex(...q.rgb), mat = MATERIALS[q.mat] ?? 'paint', scan: Scan | undefined = SCANS[q.scan - 1];
  const metal = q.mat === M_METAL || q.mat === M_GLASS, stone = mat === 'granite' || mat === 'stone' || mat === 'tile';
  const surf: Surf = { mat: mat === 'membrane' ? 'concrete' : mat, scan: scan ?? (stone ? (mat === 'granite' ? 'granite' : mat === 'tile' ? 'tile' : 'limestone') : metal ? 'aluminium' : mat === 'concrete' ? 'concrete-board' : undefined), glow: q.glow, ao: q.ao };
  const lum = (q.rgb[0] + q.rgb[1] + q.rgb[2]) / 3;
  return {
    col, surf, seed, quiet,
    trim: { col: lum > 200 ? shadeHex(col, 0.93) : lum < 70 ? mixHex(col, '#8a8c8e', 0.35) : shadeHex(col, 1.1), surf: { ...surf, rough: 0.2 }, flank: 0.95 },
    dark: lum < 70 ? mixHex(col, '#6a6c6e', 0.3) : mixHex(shadeHex(col, 0.55), '#3e4042', 0.4),
    pw: stone ? 1.8 : metal ? 1.5 : quiet ? 3 : 2.4, ph: stone ? 1.2 : metal ? 2.0 : quiet ? 2 : 1.4,
    vary: quiet ? 0.025 : 0.035,
  };
}

/** Jointed panels over a rectangle, each with its own tone. */
function panelField(g: Sink, f: Frame, s0: number, a: number, s1: number, b: number, L: Look, k: number, o: number) {
  if (s1 - s0 < 0.3 || b - a < 0.3) return;
  const X = lines(o + s0, s1 - s0, Math.min(L.pw * k, 3.2)), Y = lines(f.y + a - g.groundY, b - a, Math.min(L.ph * k, 2.1)), uv: [number, number] = [o, f.y - g.groundY];
  const [r, gg, bb] = rgbOf(L.col);
  g.surf({ ...L.surf, color: L.col });
  for (let j = 0; j + 1 < Y.at.length; j++) for (let i = 0; i + 1 < X.at.length; i++) {
    const t = 1 + (hash2(X.n + i, Y.n + j, L.seed) - 0.5) * 2 * L.vary;
    g.bytes(clamp(r * t, 0, 255), clamp(gg * t, 0, 255), clamp(bb * t, 0, 255));
    g.rect(f, s0 + X.at[i], a + Y.at[j], s0 + X.at[i + 1], a + Y.at[j + 1], 0.03, uv, j === 0 ? 0.9 : 1, j === Y.at.length - 2 ? 0.9 : 1);
  }
  // joints stand clear of the panels so they hold at a grazing angle
  const w = 0.035 * Math.min(k, 1.6);
  g.surf({ mat: 'paint', color: shadeHex(L.col, L.quiet ? 0.78 : 0.7), ao: L.surf.ao, glow: L.surf.glow });
  for (let i = 1; i + 1 < X.at.length; i++) g.rect(f, s0 + X.at[i] - w, a, s0 + X.at[i] + w, b, 0.06);
  for (let j = 1; j + 1 < Y.at.length; j++) g.rect(f, s0, a + Y.at[j] - w, s1, a + Y.at[j] + w, 0.065);
}

/** A louvred vent in a raised frame. */
function vent(ctx: BuildCtx, f: Frame, s0: number, a: number, s1: number, b: number, L: Look) {
  const g = ctx.g;
  g.surf({ mat: 'louvre', color: '#55585a', ao: 0.85 }); g.rect(f, s0, a, s1, b, 0.09);
  const F: Finish = { col: L.dark, surf: { mat: 'paint', rough: 0.1 } };
  level(g, f, s0 - 0.08, s1 + 0.08, b, b + 0.1, 0.2, F, 0, true); level(g, f, s0 - 0.08, s1 + 0.08, a - 0.1, a, 0.2, F, 0, true);
  upright(g, f, s0 - 0.04, a, b, 0.04, 0.18, F); upright(g, f, s1 + 0.04, a, b, 0.04, 0.18, F);
  closeOnly(ctx, () => { g.surf({ mat: 'paint', color: '#6e7274' }); louvres(g, f, { s0, h0: a, s1, h1: b }, 0.1, 0.16, 0.07); }, { reach: 0.6 });
}

/** A pair of service doors. */
function door(g: Sink, f: Frame, m: number, L: Look) {
  const F: Finish = { col: L.dark, surf: { mat: 'paint', rough: 0.1 } };
  g.surf({ mat: 'paint', color: '#5c6062', ao: 0.9 }); g.rect(f, m - 0.9, 0, m + 0.9, 2.3, 0.09);
  g.surf('paint', '#2a2c2e'); g.rect(f, m - 0.015, 0, m + 0.015, 2.3, 0.1);
  g.surf({ scan: 'steel-brushed', color: '#a8acae' }); for (const o of [-0.12, 0.12]) g.box(f, m + o - 0.02, 0.9, 0.09, m + o + 0.02, 1.3, 0.15, SHELL);
  level(g, f, m - 1, m + 1, 2.3, 2.42, 0.2, F, 0, true);
  for (const o of [-0.95, 0.95]) upright(g, f, m + o, 0, 2.3, 0.05, 0.18, F);
}

/** A small wall lamp. */
function lamp(g: Sink, f: Frame, s: number, h: number, d: number) {
  g.surf({ mat: 'paint', color: '#3a3c3e' }); g.box(f, s - 0.1, h, d, s + 0.1, h + 0.3, d + 0.18, ALL5, 0.8);
  g.light('#ffe2b8', 2.2); g.box(f, s - 0.07, h - 0.01, d + 0.04, s + 0.07, h, d + 0.16, F_BOTTOM, 1);
  g.rect(f, s - 0.07, h + 0.02, s + 0.07, h + 0.08, d + 0.185);
}

function dress(ctx: BuildCtx, q: Blank, L: Look, k: number, floor: number) {
  const g = ctx.g, { f, w, h } = q, y = f.y - ctx.b.groundY, o = (f.x - g.ox) * f.tx + (f.z - g.oz) * f.tz;
  const ground = y < 0.6, far = ctx.lod > 0;
  if (far) {
    g.surf({ ...L.surf, color: L.trim.col });
    if (h > floor * 1.5) for (let a = floor; a < h - 1; a += floor * Math.max(1, Math.round(k))) g.rect(f, 0, a, w, a + 0.35, 0.12);
    else g.rect(f, 0, h - 0.35, w, h, 0.12);
    return;
  }
  // plain glass cores take mullions
  if (q.mat === M_GLASS) {
    const F: Finish = { col: '#5a5e62', surf: { mat: 'paint' } }, n = Math.max(1, Math.round(w / (1.5 * k)));
    for (let i = 1; i < n; i++) upright(g, f, (i * w) / n, 0, h, 0.05, 0.2, F);
    for (let a = floor; a < h - 1; a += floor) level(g, f, 0, w, a - 0.3, a + 0.3, 0.15, F);
    return;
  }
  // slender strips keep a joint at every floor
  if (w < 3.2 && h > 12) {
    g.surf({ ...L.surf, color: L.dark });
    for (let a = floor; a < h - 0.5; a += floor) rail(g, f, 0, w, [[a - 0.06, 0], [a - 0.06, 0.06], [a + 0.06, 0.06], [a + 0.06, 0]]);
    return;
  }
  const cap = h > 3 ? 0.3 : 0.2, foot = ground ? 0.6 : 0, top = h - cap;
  // coping along the head and a plinth at the foot
  level(g, f, 0, w, top, h, L.quiet ? 0.15 : 0.25, L.trim, 0, true);
  if (foot) level(g, f, 0, w, 0, foot, 0.1, { col: L.dark, surf: { mat: 'granite', scan: 'granite', ao: q.ao } }, 0, true);
  panelField(g, f, 0, foot, w, top, L, k, o);
  if (w < 4 || h < 3) return;
  // a string course at each storey and piers between bays
  const storeys = Math.max(1, Math.round((top - foot) / (L.quiet ? 8 : Math.max(floor, 4.2)))), sh = (top - foot) / storeys;
  for (let j = 1; j < storeys; j++) level(g, f, 0, w, foot + j * sh - 0.12, foot + j * sh + 0.12, L.quiet ? 0.12 : 0.18, L.trim);
  const bays = Math.max(1, Math.round(w / (6 * Math.max(1, k * 0.8)))), bw = w / bays;
  const pier = { ...L.trim, col: L.col }, piers = h >= 4 && !L.quiet;
  if (piers) for (let i = 0; i <= bays; i++) upright(g, f, clamp(i * bw, 0.25, w - 0.25), foot, top, 0.25, 0.3, pier);
  if (y > 30) return;
  for (let i = 0; i < bays; i++) {
    const m = (i + 0.5) * bw, r = hash2(Math.round(o + m), Math.round(y), L.seed);
    if (ground) {
      if (!L.quiet && sh > 3 && r < 0.3) door(g, f, m, L);
      else if (sh > 3.4 && r < (L.quiet ? 0.25 : 0.6)) vent(ctx, f, m - bw * 0.3, Math.max(1.2, foot + sh - 2), m + bw * 0.3, foot + sh - 0.6, L);
      if (i < bays - 1 && h >= 4) lamp(g, f, (i + 1) * bw, 2.8, piers ? 0.3 : 0.045);
      else if (bays === 1) lamp(g, f, 0.8, Math.min(2.8, top - 0.5), 0.045);
    } else if (!L.quiet && sh > 3 && r < 0.25) vent(ctx, f, m - bw * 0.3, foot + sh * 0.3, m + bw * 0.3, foot + sh * 0.75, L);
  }
}

/** Dress every plain wall emitted since `from` that a race route sees, the most visible first. */
export function dressBlanks(ctx: BuildCtx, from: number[], quiet: boolean) {
  const g = ctx.g, tier = tierOf(g), far = ctx.lod > 0;
  if (tier === 0 && far) return;
  const list = findBlanks(ctx, from, far ? 160 : BLANK_REACH);
  if (!list.length) return;
  const gy = ctx.b.groundY, weight = (q: Blank) => (q.w * Math.min(q.h, 40)) / (q.seen + 20 + (q.f.y - gy) * 1.5);
  list.sort((a, b) => weight(b) - weight(a));
  const area = list.reduce((s, q) => s + q.w * q.h, 0);
  const share = clamp(ctx.parts.reduce((s, q) => s + q.area, 0) / Math.max(1, ctx.b.parts.reduce((s, q) => s + q.area, 0)), 0.3, 1);
  const budget = (far ? 120 : tier > 1 ? 6000 : tier ? 3000 : 800) * share;
  // panels grow with the area to cover, so no wall is left out
  const k = far ? clamp(area / 1500, 1, 6) : clamp(Math.sqrt(area / (budget * 0.6)), tier > 1 ? 0.8 : 1, 3);
  const st = g.save(), t0 = g.triCount, floor = clamp(ctx.b.p.floor || 4, 3.2, 4.6);
  for (const q of list) {
    if (far && g.triCount - t0 > budget) break;
    const over = g.triCount - t0 > budget * 1.5;
    dress(ctx, q, lookOf(q, ctx.b.seed, quiet), over ? k * 2.5 : q.f.y - gy > 60 ? k * 1.8 : k, floor);
  }
  g.restore(st);
}
