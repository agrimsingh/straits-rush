import { wallMaterial } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { convexHull, orient, safeInset } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { frameBetween } from '../../core/sink';
import type { Sink } from '../../core/sink';
import type { Part, Vec2 } from '../../core/types';

export const isStreamline = (part: Part) => part.p.x.hall === 'streamline' && part.onGround && part.area > 100;

/** Round off a faceted outline with corner cutting. */
function smooth(poly: Vec2[], passes: number): Vec2[] {
  let r = orient(convexHull(poly));
  for (let k = 0; k < passes; k++) r = r.flatMap((a, i) => {
    const b = r[(i + 1) % r.length];
    return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]] as Vec2[];
  });
  return r;
}
/** Outward vertex normals. */
function normals(r: Vec2[]): Vec2[] {
  return r.map((_, i) => {
    const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l];
  });
}
const grow = (r: Vec2[], n: Vec2[], d: number): Vec2[] => r.map((q, i) => [q[0] + n[i][0] * d, q[1] + n[i][1] * d]);

/** Smooth-shaded band around a ring; `keep` selects segments. */
function band(g: Sink, r: Vec2[], n: Vec2[], y0: number, y1: number, v0: number, keep: (i: number) => boolean = () => true, g0 = -1, g1 = g0, ao = 1) {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const j = (i + 1) % r.length, A = r[i], B = r[j], len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (keep(i)) {
      if (g0 >= 0) g.glow(g0);
      const q = g.vtx(A[0], y0, A[1], n[i][0], 0, n[i][1], s, y0 - v0, ao);
      g.vtx(B[0], y0, B[1], n[j][0], 0, n[j][1], s + len, y0 - v0, ao);
      if (g0 >= 0) g.glow(g1);
      g.vtx(B[0], y1, B[1], n[j][0], 0, n[j][1], s + len, y1 - v0, ao);
      g.vtx(A[0], y1, A[1], n[i][0], 0, n[i][1], s, y1 - v0, ao);
      g.tri(q, q + 1, q + 2); g.tri(q, q + 2, q + 3);
    }
    s += len;
  }
}
function ledge(g: Sink, a: Vec2[], b: Vec2[], y: number, up: boolean, keep: (i: number) => boolean) {
  for (let i = 0; i < a.length; i++) {
    if (!keep(i)) continue;
    const j = (i + 1) % a.length;
    if (up) g.quad([b[i][0], y, b[i][1]], [b[j][0], y, b[j][1]], [a[j][0], y, a[j][1]], [a[i][0], y, a[i][1]]);
    else g.quad([a[i][0], y, a[i][1]], [a[j][0], y, a[j][1]], [b[j][0], y, b[j][1]], [b[i][0], y, b[i][1]]);
  }
}

/** Curved deco house with ribbon windows and a glazed extension on the side facing `front`. */
export function streamline(ctx: BuildCtx, part: Part, front: number) {
  const { g, lod, b } = ctx, p = part.p, gy = b.groundY, H = part.top, F = H / Math.max(1, p.floors), nf = Math.max(1, p.floors);
  const on = p.glowMode === 'none' ? 0 : 1, wm = wallMaterial(p.mat);
  const spec = (s: Partial<FacadeSpec>) => ctx.spec(p, { glowMode: 'none', continuous: true, height: H, ...s });
  g.baseSlot = spec({ pattern: 'blank', wear: 0.2 });
  const ribbon = spec({ pattern: 'ribbon', bay: 3, floor: F, win: [0.97, 0.42], sill: 0.32, split: [3, 1], group: 1, interior: 'food', lit: p.lit, emit: 0.7, blinds: 0.2 });
  const glass = spec({ pattern: 'mullion', mat: 'metal', wall: '#3a4a50', bay: 3, floor: F, win: [0.98, 0.9], sill: 0.05, split: [2, 1], group: 1, frame: '#8a9294', interior: 'food', lit: 0.9, emit: 0.6, blinds: 0, reflect: 1.3, depth: 8 });
  const r = smooth(part.poly, lod ? 1 : 2), n = normals(r);
  const fb = (front * Math.PI) / 180, fx = Math.sin(fb), fz = -Math.cos(fb);
  const glazed = (i: number) => { const j = (i + 1) % r.length; return (n[i][0] + n[j][0]) * fx + (n[i][1] + n[j][1]) * fz > 0.5; };
  const solid = (i: number) => !glazed(i);
  const top = gy + H, gTop = gy + F * Math.max(1, nf - 1);

  g.surf(wm, p.wall); band(g, r, n, ctx.skirtY, gy, gy);
  g.facade(ribbon); band(g, r, n, gy, top, gy, solid); band(g, r, n, gTop, top, gy, glazed);
  g.facade(glass); band(g, r, n, gy, gTop, gy, glazed);
  g.surf('membrane', '#8a8882'); g.cap(r, top);
  if (lod === 2) return;

  // parapet and wraparound ledges
  const out = grow(r, n, 0.7), lip = grow(r, n, 0.12);
  g.surf({ mat: wm, color: p.trim, glow: on * 0.12 });
  band(g, lip, n, top - 0.2, top + 1, gy);
  g.sweep(r, top + 1, [[0.12, 0], [-0.25, 0], [-0.25, -1]]);
  for (let k = 1; k < nf; k++) {
    const y = gy + k * F;
    g.surf({ mat: wm, color: p.trim, glow: on * 0.15 });
    band(g, out, n, y - 0.25, y + 0.9, gy, solid); ledge(g, r, out, y + 0.9, true, solid);
    g.surf({ mat: 'paint', color: '#c8b090', glow: on * 0.6 }); ledge(g, r, out, y - 0.25, false, solid);
  }
  g.surf({ mat: 'metal', color: '#9aa0a2' }); band(g, lip, n, gTop - 0.15, gTop + 0.15, gy, glazed); band(g, lip, n, gy, gy + 0.4, gy, glazed);
  if (!lod) for (let i = 0; i < r.length; i += 2) if (glazed(i)) g.block(lip[i][0], gy, lip[i][1], 0.1, gTop - gy, 0.1);

  // the building's own name on the upper band
  if (p.label) {
    let best = 0;
    for (let i = 0; i < r.length; i++) if (n[i][0] * fx + n[i][1] * fz > n[best][0] * fx + n[best][1] * fz) best = i;
    // one word per stretch of the curve
        const words = p.label.split(' '), cw = 0.36, total = p.label.length * cw, N = r.length;
    const len = (i: number) => { const j = (i + 1) % N; return Math.hypot(lip[j][0] - lip[i][0], lip[j][1] - lip[i][1]); };
    let i = best, s = 0;
    while (s < total / 2) { i = (i + N - 1) % N; s += len(i); }
    s -= total / 2;
    for (const w of words) {
      const wl = w.length * cw;
      while (s > len(i)) { s -= len(i); i = (i + 1) % N; }
      const f = frameBetween(lip[i], lip[(i + 1) % N], gy), y = H;
      g.sign(f, s, y + 0.1, s + wl, y + 0.8, 0.2, { text: w, face: 'serif', fg: '#34383a', glow: 0.6, cutout: true, pad: 0.05 });
      s += wl + cw;
    }
  }
  if (p.top !== 'none') ctx.addRoof({ poly: safeInset(r, 0.5), holes: [], y: top, parapet: 1, part, blocked: [] });
}
