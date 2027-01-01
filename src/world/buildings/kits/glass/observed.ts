// Features of individual towers taken from published photographs, where the shared vocabulary falls short.
import { Rng, clamp, pointInPoly, rayRing, shadeHex } from '../../core/geom';
import { F_ALL, F_BACK, F_BOTTOM, F_FRONT, F_TOP, at, frameBetween, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Vec2, Vec3 } from '../../core/types';
import { SHELL, SLAB, fwalls, innerPoint, scaleRing } from './common';
import type { T } from './common';
import { boxPr, post, rail } from './relief';
import type { RFace } from './relief';
import { featureOf, trackSkin } from './trackside';
import type { Trackside } from './trackside';

export type Feature = 'veil' | 'terracotta' | Trackside;

const VEIL = '#c8ccce';
const off = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
const ring = (poly: Vec2[], y: number) => poly.map((q, i) => frameBetween(q, poly[(i + 1) % poly.length], y)).filter((f) => f.len > 0.5);

export function featureSkin(t: T, fr: RFace[], y0: number, y1: number) {
  const k = featureOf(t);
  if (!k) return;
  if (k !== 'veil' && k !== 'terracotta') return trackSkin(t, fr, y0, y1);
  if (!t.hero || y1 - y0 < 20) return;
  if (k === 'veil') veil(t, fr, y0, y1); else terracotta(t, fr, y0, y1);
}

/** Keppel South Central: a silver grid of shading blades standing off the curtain wall, flaring at its foot. */
function veil(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, fl = t.floor, H = y1 - y0, D = 1.1, hw = 0.05;
  g.surf({ mat: 'paint', color: VEIL, glow: 0.06 });
  for (const fc of fr) {
    const L = fc.e.len, f = fc.f, lo = fc.lo - y0; if (L < 6) continue;
    const n = Math.max(1, Math.round(L / (lod ? 6 : 1.5))), w = L / n, flare = lo < 1 && L > 12;
    const a = flare ? lo + fl * 2 : lo;
    const holes = fc.ns.map((m) => [m.h0 - y0, m.h1 - y0]);
    for (let i = 0; i <= n; i++) {
      const s = clamp(i * w, 0.15, L - 0.15), major = i % 2 === 0;
      if (lod) { g.rect(f, s - 0.18, a, s + 0.18, H, D); continue; }
      // the intermediate blades are two-sided fins
      post(g, f, a, H, major ? [[s - hw, D - 0.4], [s - hw, D], [s + hw, D], [s + hw, D - 0.4]] : [[s - hw, D - 0.35], [s, D], [s + hw, D - 0.35]], 0.9);
      if (flare) {
        // blades sweep outward over the lowest floors
        const P = (u: number, o: number) => at(f, s + o, a - (a - lo) * u, D + 2.2 * u * u), m = t.high ? 6 : 4;
        for (let j = 0; j < m; j++) {
          g.quad(P((j + 1) / m, -hw), P((j + 1) / m, hw), P(j / m, hw), P(j / m, -hw));
          const q0 = P(j / m, hw), q1 = P((j + 1) / m, hw), back = (q: Vec3): Vec3 => [q[0] - f.nx * 0.4, q[1], q[2] - f.nz * 0.4];
          g.quad(q1, back(q1), back(q0), q0); const r0 = P(j / m, -hw), r1 = P((j + 1) / m, -hw); g.quad(back(r1), r1, r0, back(r0));
        }
      }
    }
    const i0 = Math.ceil((y0 + a - t.v0) / fl), i1 = Math.floor((y1 - t.v0) / fl);
    for (let i = i0; i <= i1; i++) {
      const h = Math.min(H - 0.2, t.v0 + i * fl - y0 + 0.3);
      if (lod) { g.rect(f, 0, h - 0.22, L, h + 0.22, D); continue; }
      rail(g, f, 0, L, [[h - 0.06, D - 0.7], [h - 0.06, D + 0.08], [h + 0.06, D + 0.08], [h + 0.06, D - 0.7]], 0.9);
      if (!holes.some(([u, v]) => h > u - 2.5 && h < v + 1) && h + fl * 0.5 < H) {
        rail(g, f, 0, L, [[h + 0.7, 0.2], [h + 0.64, 0.7], [h + 0.74, 0.2]], 0.9);
        const m = h + fl * 0.5; rail(g, f, 0, L, [[m - 0.04, D - 0.4], [m, D], [m + 0.04, D - 0.4]], 0.9);
      }
    }
    if (flare && !lod) for (const u of [0.25, 0.5, 0.75, 1]) { const h = a - (a - lo) * u, d = D + 2.2 * u * u; rail(g, f, 0, L, [[h - 0.07, d - 0.5], [h - 0.07, d + 0.08], [h + 0.07, d + 0.08], [h + 0.07, d - 0.5]], 0.9); }
  }
}

/** Open raked frame over a lit rooftop restaurant. */
export function veilCrown(t: T, poly: Vec2[], y: number, rh: number) {
  const { g, lod, part } = t, o = part.obb, c = innerPoint(part, poly);
  const u = (q: Vec2) => clamp(((q[0] - o.c[0]) * o.u[0] + (q[1] - o.c[1]) * o.u[1]) / (2 * o.hu) + 0.5, 0, 1), top = (q: Vec2) => y + rh * (0.55 + 0.45 * u(q));
  g.surf('membrane', t.p.roof); g.cap(poly, y);
  const inner = scaleRing(poly, c, 0.78), ih = Math.min(rh * 0.45, 7);
  fwalls(t, lod > 1 ? t.main : t.spec({ pattern: 'mullion', mat: 'metal', win: [0.98, 0.9], bay: 3, split: [2, 1], group: 1, lit: 1, warm: 0.7, emit: 1, frit: 0, strips: 0, structure: 0, glowMode: 'none', blinds: 0, rooms: 'restaurant' }), inner, y, y + ih, 3);
  g.surf('paint', '#8a8e90'); g.cap(inner, y + ih);
  g.surf({ mat: 'paint', color: VEIL, glow: 0.35 });
  for (let i = 0; i < poly.length; i++) {
    const A = poly[i], B = poly[(i + 1) % poly.length], f = frameBetween(A, B, y); if (f.len < 0.5) continue;
    const ha = top(A) - y, hb = top(B) - y, th = lod > 1 ? 1.4 : 0.6;
    const band = (h0: number, h1: number) => {
      const q = [at(f, 0, h0 - th, 0.6), at(f, f.len, h1 - th, 0.6), at(f, f.len, h1, 0.6), at(f, 0, h0, 0.6)];
      g.quad(q[0], q[1], q[2], q[3]); if (lod < 2) g.quad(q[1], q[0], q[3], q[2]);
    };
    band(ha, hb);
    if (lod < 2) for (let h = t.floor; h < Math.min(ha, hb) - 1.5; h += t.floor) band(h, h);
    const n = Math.max(1, Math.round(f.len / (lod > 1 ? 14 : lod ? 6 : 3))), w = lod > 1 ? 0.8 : lod ? 0.35 : 0.15;
    for (let k = 0; k < n; k++) { const s = (k / n) * f.len, h = ha + ((hb - ha) * k) / n; g.box(f, s, 0, 0.1, s + w * 2, h, 0.6, lod ? F_FRONT : SHELL | F_BACK, 1); }
  }
}

/** A mapped thin slab built as an open steel trellis on branching columns. */
export function trellis(t: T) {
  const { g, lod, part } = t, o = part.obb, y = part.y1, gy = t.ctx.b.groundY, poly = part.poly;
  const P = (a: number, b: number): Vec2 => [o.c[0] + o.u[0] * a + o.v[0] * b, o.c[1] + o.u[1] * a + o.v[1] * b];
  g.surf({ mat: 'paint', color: '#a8acae', glow: 0.1 });
  for (const f of ring(poly, y)) g.box(f, 0, -0.6, -0.35, f.len, 0.1, 0, F_ALL, 1);
  g.surf({ mat: 'paint', color: '#9a9ea2', ao: 0.85, glow: 0.12 });
  // members clipped to the outline
  const run = (dir: Vec2, from: Vec2, half: number) => {
    for (let s = -half; s < half; s += 1) {
      const x = from[0] + dir[0] * s, z = from[1] + dir[1] * s; if (!pointInPoly(x, z, poly)) continue;
      const l = rayRing(x, z, dir[0], dir[1], poly); if (!(l > 1 && l < 500)) return;
      const f = frameBetween([x, z], [x + dir[0] * l, z + dir[1] * l], y);
      g.box(f, 0, -0.5, -0.08, f.len, 0, 0.08, lod ? F_BOTTOM | F_TOP : F_ALL, 1); return;
    }
  };
  const step = lod ? 6 : 2;
  for (let b = -o.hv + step; b < o.hv; b += step) run(o.u, P(0, b), o.hu + 1);
  for (let a = -o.hu + step; a < o.hu; a += step) run(o.v, P(a, 0), o.hv + 1);
  const fork = gy + (y - gy) * 0.55;
  g.surf({ mat: 'paint', color: '#a4a8aa', glow: 0.08 });
  for (let a = -o.hu + 8; a < o.hu - 4; a += 16) for (const b of [-o.hv * 0.45, o.hv * 0.45]) {
    const q = P(a, b); if (!pointInPoly(q[0], q[1], poly) || t.ctx.b.parts.some((m) => m !== part && m.base < 5 && pointInPoly(q[0], q[1], m.poly))) continue;
    g.block(q[0], gy - 0.5, q[1], 0.8, fork - gy + 0.5, 0.8, o.u[0], o.u[1]);
    for (const [da, db] of [[5, 0], [-5, 0], [0, 4], [0, -4]]) { const e = P(a + da, b + db); if (pointInPoly(e[0], e[1], poly)) g.beam([q[0], fork - 0.3, q[1]], [e[0], y - 0.4, e[1]], 0.25, 4); }
  }
  // small spotlights hung under the grid
  const gap = lod ? 12 : 6; g.light('#fff0dc', 5);
  for (let a = -o.hu + step * 2, i = 0; a < o.hu; a += gap, i++) for (let b = -o.hv + step * (1 + (i % 2)); b < o.hv; b += gap) { const q = P(a, b); if (pointInPoly(q[0], q[1], poly)) g.block(q[0], y - 0.7, q[1], lod ? 0.6 : 0.22, lod ? 0.1 : 0.16, lod ? 0.6 : 0.22, o.u[0], o.u[1], lod ? F_BOTTOM : F_ALL & ~F_TOP); }
}

/** Mercure ICON: a band of staggered terracotta fins at one corner and dark paired fins elsewhere. */
function terracotta(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, fl = t.floor, H = y1 - y0, r = new Rng(t.seed + 71);
  const host = fr.filter((q) => q.e.len > 20).sort((a, b) => off(a.e.bearing, 30) - off(b.e.bearing, 30))[0];
  for (const fc of fr) {
    const L = fc.e.len, f: Frame = fc.f, lo = fc.lo - y0; if (L < 10) continue;
    let end = L;
    if (fc === host) {
      const s0 = L - Math.min(13, L * 0.3); end = s0;
      g.surf('paint', '#5a3024'); g.box(f, s0, lo, 0, L, H, 0.15, SHELL, 0.8);
      const st = lod ? 2.2 : 0.9;
      for (let s = s0 + 0.2; s < L - 0.3; s += st) for (let h = lo + r.range(0, 1); h < H - 1;) {
        const h1 = Math.min(H, h + fl * (lod ? r.int(4, 8) : r.int(1, 4)));
        g.surf('paint', shadeHex('#c4643c', r.range(0.8, 1.15)));
        if (lod) g.rect(f, s, h, s + 1.4, h1 - 0.3, 0.5); else post(g, f, h, h1 - 0.15, boxPr(s, s + 0.55, r.range(0.5, 0.9)));
        h = h1;
      }
    }
    g.surf('paint', '#34383c');
    const n = Math.max(1, Math.round(end / 8)), top = H - (fc === host || L > 30 ? 8 : 3);
    for (let i = 1; i < n; i++) for (const o of lod ? [0] : [-0.7, 0.7]) {
      const s = (i * end) / n + o;
      if (lod) g.rect(f, s - 0.8, lo + 2, s + 0.8, top, 0.4); else post(g, f, lo + 2, top, boxPr(s - 0.35, s + 0.35, 0.6));
    }
    if (!lod) { // grey shelves between each pair of fins
      g.surf('paint', '#8a8e90');
      for (let i = 1; i < n; i++) for (let h = lo + 2 + fl * 0.5; h < top; h += fl) { const s = (i * end) / n; g.box(f, s - 0.35, h, 0, s + 0.35, h + 0.12, 0.6, SLAB); }
    }
    if (!lod) { g.surf('paint', '#565c58'); for (let h = Math.ceil((fc.lo - t.v0) / fl) * fl + t.v0 - y0; h < H - 0.5; h += fl) if (h > lo + 0.3) g.box(f, 0, h - 0.15, 0, end, h + 0.15, 0.15, SLAB); }
  }
}
