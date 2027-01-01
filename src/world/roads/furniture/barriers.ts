import { fixture, litFixtures } from '../kit/fixture';
import { hash, type Frame } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import type { Line } from './plan';
import { LINE_SIZE } from './specs';

// Geometry for railings, barriers and hoardings. Each span belongs to the tile holding its midpoint.

const HOARD = [[0xe6e6e2, 0x3f6f9a], [0x4f7f6a, 0xe8e8e0], [0x8a9aa8, 0xe8e8e0], [0xe8e4da, 0x7a5a48], [0x5a6066, 0xd8b040]];

interface Span { ax: number; ay: number; az: number; bx: number; by: number; bz: number; dx: number; dz: number; L: number; s: number }

const P = (q: Span, t: number, o: number, y: number) => [q.ax + (q.bx - q.ax) * t + q.dz * o, q.ay + (q.by - q.ay) * t + y, q.az + (q.bz - q.az) * t - q.dx * o];
/** Vertical strip at offset o: the right-hand face, or both. */
function wall(m: MeshBuilder, q: Span, o: number, y0: number, y1: number, t0 = 0, t1 = 1, both = true, ao0 = 1) {
  const A = P(q, t0, o, y0), B = P(q, t1, o, y0), C = P(q, t1, o, y1), D = P(q, t0, o, y1), u0 = q.s + t0 * q.L, u1 = q.s + t1 * q.L;
  const uv = [u0, y0, u1, y0, u1, y1, u0, y1];
  // a->b: this winding faces right (-o)
  face(m, A, B, C, D, -q.dz, q.dx, uv, ao0);
  if (both) face(m, B, A, D, C, q.dz, -q.dx, [u1, y0, u0, y0, u0, y1, u1, y1], ao0);
}
function face(m: MeshBuilder, A: number[], B: number[], C: number[], D: number[], nx: number, nz: number, uv: number[], ao0: number) {
  const ao = m.ao; m.ao = ao * ao0;
  const i = m.v(A[0], A[1], A[2], nx, 0, nz, uv[0], uv[1]); m.v(B[0], B[1], B[2], nx, 0, nz, uv[2], uv[3]);
  m.ao = ao;
  m.v(C[0], C[1], C[2], nx, 0, nz, uv[4], uv[5]); m.v(D[0], D[1], D[2], nx, 0, nz, uv[6], uv[7]);
  m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3);
}
/** left-facing only */
function wallL(m: MeshBuilder, q: Span, o: number, y0: number, y1: number) {
  const A = P(q, 1, o, y0), B = P(q, 0, o, y0), C = P(q, 0, o, y1), D = P(q, 1, o, y1);
  face(m, A, B, C, D, q.dz, -q.dx, [q.s + q.L, y0, q.s, y0, q.s, y1, q.s + q.L, y1], 0.7);
}
function lid(m: MeshBuilder, q: Span, o0: number, o1: number, y: number) { m.quad(P(q, 0, o0, y), P(q, 1, o0, y), P(q, 1, o1, y), P(q, 0, o1, y)); }
/** Four-sided post aligned to the span; with `cheap` only two crossed cards. */
function post(m: MeshBuilder, q: Span, t: number, o: number, w: number, y0: number, y1: number, cheap: boolean, d = w) {
  const c = P(q, t, o, 0), h = w / 2, k = d / 2;
  const V = (a: number, b: number, y: number) => [c[0] + q.dx * a + q.dz * b, c[1] + y, c[2] + q.dz * a - q.dx * b];
  if (cheap) {
    m.quad(V(-h, 0, y0), V(h, 0, y0), V(h, 0, y1), V(-h, 0, y1)); m.quad(V(h, 0, y0), V(-h, 0, y0), V(-h, 0, y1), V(h, 0, y1));
    return;
  }
  const S = [[-h, -k], [h, -k], [h, k], [-h, k]];
  for (let i = 0; i < 4; i++) { const [a, b] = S[i], [e, f] = S[(i + 1) % 4]; m.quad(V(a, b, y0), V(e, f, y0), V(e, f, y1), V(a, b, y1)); }
}
function each(q: Span, step: number, last: boolean, f: (t: number, i: number) => void) {
  const n = Math.max(1, Math.round(q.L / step));
  for (let i = 0; i < n; i++) f(i / n, i);
  if (last) f(1, n);
  return n;
}
const frames = (q: Span): Frame[] => [{ x: q.ax, y: q.ay, z: q.az, dx: q.dx, dz: q.dz, s: q.s }, { x: q.bx, y: q.by, z: q.bz, dx: q.dx, dz: q.dz, s: q.s + q.L }];

/** `lean` thins out balusters on crowded tiles. */
export function buildLine(ctx: TileCtx, l: Line, y: (i: number) => number, lean: number, placed = false, skip?: (i: number) => boolean) {
  const p = l.pts, { h } = LINE_SIZE[l.k], lod = ctx.lod, site = l.k === 'hoarding' || l.k === 'hoardingTall';
  if (lod > 0 && !site && (lod > 1 || (l.k !== 'concrete' && l.k !== 'beam'))) return;
  const m = ctx.mesh(site || l.k === 'concrete' ? 'solid' : 'solid:near');
  const det = site && lod === 0 ? ctx.mesh('solid:near') : m;
  // Shelters and lamp banners drawn earlier in the tile leave their transform set; lines are in world space.
  m.reset(); det.reset();
  const cut = !ctx.clear.empty && !placed;
  let s = 0;
  const col = HOARD[Math.floor(hash(l.seed, 2) * HOARD.length)];
  for (let i = 0; i + 5 < p.length; i += 3) {
    const ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2], L = Math.hypot(ex, ez);
    if (L < 0.01) continue;
    const s0 = s; s += L;
    const mx = p[i] + ex / 2, mz = p[i + 2] + ez / 2;
    if (!ctx.owns(mx, mz)) continue;
    if (cut && ctx.clear.blocked('furniture', mx, mz, Math.min(L / 2, 3), p[i + 1], p[i + 1] + h)) continue;
    if (skip?.(i)) continue;
    ctx.note?.({ target: 'furniture', kind: l.k, x: p[i], y: y(i), z: p[i + 2], heading: Math.atan2(-ez, ex), height: h, to: [p[i + 3], p[i + 5]] });
    const q: Span = { ax: p[i], ay: y(i), az: p[i + 2], bx: p[i + 3], by: y(i + 3), bz: p[i + 5], dx: ex / L, dz: ez / L, L, s: s0 };
    const end = i + 6 >= p.length;
    switch (l.k) {
      case 'rail': case 'railDark': {
        m.use('paint', l.k === 'rail' ? 0xa6acae : 0x55595c);
        wall(m, q, 0, h - 0.07, h, 0, 1, true); m.quad(P(q, 0, -0.03, h), P(q, 1, -0.03, h), P(q, 1, 0.03, h), P(q, 0, 0.03, h));
        wall(m, q, 0, 0.2, 0.25);
        if (l.k === 'railDark') wall(m, q, 0, h - 0.24, h - 0.2);
        each(q, 2.5, end, (t) => {
          if ((t === 0 && i === 0) || t === 1) post(m, q, t, 0, 0.11, -0.2, h + 0.08, false);
          else post(m, q, t, 0, 0.07, -0.2, h, lean > 1);
        });
        m.use('paint', l.k === 'rail' ? 0x9aa0a2 : 0x5d6164);
        if (lean > 2) wall(m, q, 0, 0.6, 0.7);
        else each(q, 0.3 * lean, false, (t) => { if (t > 0) post(m, q, t, 0, 0.03 * Math.min(lean, 1.5), 0.25, h - 0.07, true); });
        break;
      }
      case 'beam': {
        m.use('paint', 0xaeb2b2);
        wall(m, q, 0.1, 0.45, 0.78, 0, 1, true, 0.8);
        if (lod) break;
        lid(m, q, 0.06, 0.1, 0.78);
        m.use('paintWorn', 0x8a8e8e); each(q, 3 * Math.min(lean, 2), end, (t) => post(m, q, t, 0, 0.12, -0.2, 0.75, lean > 1));
        m.use('nightGlow', 0xffc070, 1, 1.2);
        each(q, 6, false, (t) => post(m, q, t + 0.05, 0, 0.1, 0.8, 0.9, true));
        break;
      }
      case 'concrete': {
        m.use('concrete', 0xc8c4bc);
        m.sweep(frames(q), lod ? [[-0.25, -0.2], [0, h], [0.25, -0.2]] : [[-0.3, -0.25], [-0.3, 0.08], [-0.14, 0.35], [-0.09, h], [0.09, h], [0.14, 0.35], [0.3, 0.08], [0.3, -0.25]]);
        m.use('concrete');
        if (i === 0) m.quad(P(q, 0, 0.28, -0.2), P(q, 0, -0.28, -0.2), P(q, 0, -0.09, h), P(q, 0, 0.09, h));
        if (end) m.quad(P(q, 1, -0.28, -0.2), P(q, 1, 0.28, -0.2), P(q, 1, 0.09, h), P(q, 1, -0.09, h));
        break;
      }
      case 'fence': {
        m.use('paint', 0x6f7f72);
        wall(m, q, 0, h - 0.06, h); wall(m, q, 0, 1, 1.05); wall(m, q, 0, 0.1, 0.15);
        each(q, 3, end, (t) => post(m, q, t, 0, 0.08, -0.2, h, true));
        each(q, 0.6 * lean, false, (t) => { if (t > 0) post(m, q, t, 0, 0.03, 0.1, h, true); });
        break;
      }
      default: {
        // outside faces -o
        m.use('hoarding', col[0]); wall(m, q, -0.05, -0.4, h, 0, 1, lod > 0, lod ? 1 : 0.6);
        if (lod) break;
        m.use('paint', 0x8c8c88); wallL(m, q, 0.05, -0.4, h);
        m.use('paint', col[1]);
        lid(m, q, -0.08, 0.08, h); wall(m, q, -0.08, h - 0.12, h, 0, 1, false);
        wall(m, q, -0.06, 1.9, 2.05, 0, 1, false);
        each(q, 2.4, false, (t, n) => {
          const w = 1 / Math.max(1, Math.round(L / 2.4)), v = hash(Math.round(q.ax * 3 + q.az * 5), n);
          // printed hoarding graphics
          if (v < 0.3) { det.use('paint', col[1], 0.9); wall(det, q, -0.058, 0.6, 1.9, t, t + w, false); det.use('paint', col[0], 0.9); wall(det, q, -0.064, 1.3, 1.42, t + 0.15 * w, t + 0.8 * w, false); wall(det, q, -0.064, 1.08, 1.16, t + 0.15 * w, t + 0.6 * w, false); }
          if (h > 3 && (Math.floor((s0 + t * L) / 9.6) % 2) === 0) { det.use('paint', col[1], 0.85); wall(det, q, -0.058, 2.05, 3.6, t, t + w, false); }
          det.use('paintWorn', 0x8a8c8a); post(det, q, t, 0.1, 0.08, -0.3, h, lean > 1);
          // panel joints and a grimy kick strip
          det.use('paint', col[0], 0.55); wall(det, q, -0.07, 0, h - 0.12, t, t + 0.03 / L, false);
          det.use('paintWorn', col[0], 0.5); wall(det, q, -0.056, -0.3, 0.25 + v * 0.2, t, t + w, false, 0.7);
          if (Math.floor((s0 + t * L) / 2.4) % 6 === 2 && lean < 2.5) {
            det.use('steelDark'); brace(det, P(q, t, -0.05, h - 0.1), P(q, t, -0.6, h + 0.2), q);
            // every other floodlight on the hoarding lights the path in front
            if (lod === 0 && litFixtures(ctx) && Math.floor((s0 + t * L) / 14.4) % 2 === 0) { const c = P(q, t, -1.2, h); fixture(ctx, c[0], c[1], c[2], 0xfff0d8, 10, 0.8); }
            det.use('nightGlow', 0xfff0d8, 1, 5); wall(det, q, -0.6, h + 0.12, h + 0.22, t - 0.15 / L, t + 0.15 / L); det.quad(P(q, t - 0.15 / L, -0.7, h + 0.12), P(q, t - 0.15 / L, -0.5, h + 0.12), P(q, t + 0.15 / L, -0.5, h + 0.12), P(q, t + 0.15 / L, -0.7, h + 0.12));
          }
          if ((n + (i / 3)) % (lean > 1 ? 3 : 2) === 0) {
            brace(det, P(q, t, 0.12, h * 0.8), P(q, t, 1.5, -0.1), q);
            det.use('concreteWeathered'); post(det, q, t, 1.5, 0.5, -0.3, 0.4, false);
          }
        });
      }
    }
  }
}

/** Sloping strut across the line direction. */
function brace(m: MeshBuilder, a: number[], b: number[], q: Span) {
  const o = (p: number[], k: number, y = 0) => [p[0] + q.dx * k, p[1] + y, p[2] + q.dz * k], w = 0.03;
  m.quad(o(a, w), o(b, w), o(b, -w), o(a, -w)); m.quad(o(a, -w, -0.02), o(b, -w, -0.02), o(b, w, -0.02), o(a, w, -0.02));
  m.quad(o(a, 0, -w), o(b, 0, -w), o(b, 0, w), o(a, 0, w)); m.quad(o(b, 0, -w), o(a, 0, -w), o(a, 0, w), o(b, 0, w));
}
