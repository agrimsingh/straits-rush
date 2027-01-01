import { Rng, distToRing, obbPoint, pointInPoly } from '../../core/geom';
import { frameBetween } from '../../core/sink';
import type { Sink } from '../../core/sink';
import type { Hex, Params, Part, Vec2 } from '../../core/types';

export const num = (p: Params, k: string, d: number) => { const v = Number(p.x[k]); return Number.isFinite(v) ? v : d; };
export const rngAt = (seed: number, k: number) => new Rng(Math.imul(seed ^ (k + 101), 0x2c1b3c6d));

/** Column positions under a canopy: along the long axis for narrow linkways, on a grid otherwise. */
export function masts(part: Part, step: number, max: number, h: number): Vec2[] {
  const o = part.obb, out: Vec2[] = [];
  const sp = Math.max(step, Math.sqrt(part.area / max), h * 0.8), m = Math.min(1.2, o.hv * 0.4) + (h > 7 ? 2 : 0);
  const nu = Math.max(1, Math.round((2 * (o.hu - m)) / sp)), nv = o.hv * 2 < sp * 1.3 ? 0 : Math.max(1, Math.round((2 * (o.hv - m)) / sp));
  const ok = (q: Vec2) => pointInPoly(q[0], q[1], part.poly, part.holes) && distToRing(q[0], q[1], part.poly) > m * 0.6;
  for (let i = 0; i <= nu && i < 200; i++) for (let j = 0; j <= nv && j < 200; j++) {
    const q = obbPoint(o, -o.hu + m + ((2 * (o.hu - m)) * i) / nu, nv ? -o.hv + m + ((2 * (o.hv - m)) * j) / nv : 0);
    if (ok(q)) out.push(q);
    if (out.length >= max) return out;
  }
  if (out.length < Math.min(10, (part.area / (sp * sp)) * 0.6)) {
    // irregular plan: follow the outline
    out.length = 0; let acc = 0;
    for (const e of part.edges) {
      for (let s = acc; s < e.len; s += sp) {
        const q: Vec2 = [e.a[0] + e.t[0] * s - e.n[0] * m, e.a[1] + e.t[1] * s - e.n[1] * m];
        if (ok(q) && !out.some((c) => Math.hypot(c[0] - q[0], c[1] - q[1]) < sp * 0.6)) out.push(q);
        if (out.length >= max) return out;
      }
      acc = 0.5;
    }
  }
  return out;
}

export function uprights(g: Sink, ring: Vec2[], y0: number, y1: number, w: number, col: Hex, step: number) {
  g.surf('metal', col); let n = 0;
  for (let i = 0; i < ring.length && n < 40; i++) {
    const f = frameBetween(ring[i], ring[(i + 1) % ring.length], y0); if (f.len < 3) continue;
    const k = Math.max(1, Math.round(f.len / step));
    for (let j = 0; j <= k; j++, n++) { const s = 0.15 + ((f.len - 0.3) * j) / k; g.box(f, s - w / 2, 0, 0, s + w / 2, y1 - y0, 0.2, 1 | 4 | 8); }
  }
}

/** Flat roof slab over a part. */
export function cap2(g: Sink, part: Part, y0: number, y1: number, edge: Hex, top: Hex, slot?: number) {
  g.surf('paint', edge); g.walls(part.poly, y0, y1);
  g.surf('metal', top); g.cap(part.poly, y1, part.holes);
  const keep = g.baseSlot; if (slot !== undefined) g.baseSlot = slot;
  g.surf({ mat: 'paint', color: edge, ao: 0.75 }); g.cap(part.poly, y0, part.holes, true);
  g.baseSlot = keep;
}
