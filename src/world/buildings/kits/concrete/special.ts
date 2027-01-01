// Hand-drawn treatments for surveyed buildings whose form the shared generator cannot express.
import { orient, pointInPoly, simplify } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { groundStorey, reveal } from '../../core/shapes';
import { frameOf } from '../../core/sink';
import type { Frame, Surf } from '../../core/sink';
import type { Edge, Vec2 } from '../../core/types';
import { glazing, surveyed } from './character';
import { member } from './prims';

const off = (e: Edge, b: number) => Math.abs(((e.bearing - b + 540) % 360) - 180);

export function buildSpecial(ctx: BuildCtx): boolean {
  const kind = surveyed(ctx.b)?.special;
  if (ctx.parts.some((q) => q !== ctx.b.parts[q.index])) return false;
  if (kind === 'bangkok' && ctx.b.parts.some((q) => q.id === 'w326926561')) { bangkok(ctx); return true; }
  if (kind === 'canopy') { canopy(ctx); return true; }
  return false;
}

/** Bangkok Bank: a serrated white tower whose south-facing teeth carry full-height dark glazing. */
function bangkok(ctx: BuildCtx) {
  const { g, b } = ctx, p = b.p, near = ctx.lod === 0, gy = b.groundY;
  const white: Surf = { mat: 'paint', color: p.wall, rough: 0.2 };
  const F = 3.6, y0 = 7.2, top = b.h, nf = Math.floor((top - y0 - 1.5) / F), y1 = y0 + nf * F;
  const strip = ctx.spec(p, { pattern: 'vertical', mat: 'plaster', floor: F, bay: 2, win: [0.9, 0.94], sill: 0.03, split: [1, 2], group: 1, wall: '#2a2e34', trim: '#3a3e44', frame: '#2e3238',
    ...glazing(p.glass, 0.08, false), recess: 0.1, relief: 0.6, blinds: 0.1, structure: 0, interior: 'office', lit: 0.6, warm: 0.4, emit: 1.1, grime: 0.3, wear: 0.1, continuous: true });
  const grid = ctx.spec(p, { pattern: 'grid', mat: 'metal', floor: F, bay: 1.6, win: [0.86, 0.9], sill: 0.05, split: [1, 2], group: 1, wall: p.wall, trim: p.wall, frame: '#c8ccd0', frameW: 1.6,
    ...glazing('#4a525c', 0.25, true), recess: 0.1, blinds: 0.2, structure: 0, interior: 'office', lit: 0.4, warm: 0.4, grime: 0.3, wear: 0.1 });
  const plain = ctx.spec(p, { pattern: 'blank', mat: 'plaster', grime: 0.35, wear: 0.1, glowMode: 'none' });
  g.baseSlot = plain;
  const joint = () => g.surf({ mat: 'paint', color: '#b4b8bc' });
  const joints = (f: Frame, a: number, c: number, h0: number, h1: number) => {
    if (!near) return; joint();
    for (let h = h0 + 1.2; h < h1 - 0.2; h += 1.2) g.rect(f, a, h, c, h + 0.04, 0.01);
  };
  const tower = b.parts.find((q) => q.id === 'w326926561')!.poly;
  for (const q of ctx.parts) {
    if (q.id === 'w326926561') {
      for (const e of q.edges) {
        const f = frameOf(e, gy), L = e.len;
        g.surf(white); g.rect(f, 0, 0, L, y0); g.rect(f, 0, y1, L, top + 0.6);
        const tooth = L > 1.7 && L < 3 && off(e, 165) < 20;
        if (tooth) {
          const a = 0.35, c = L - 0.35, d = near ? 0.35 : 0;
          g.rect(f, 0, y0, a, y1); g.rect(f, c, y0, L, y1);
          if (d) reveal(ctx, f, { s0: a, h0: y0, s1: c, h1: y1 }, d);
          const k = 2 / (c - a);
          g.facade(strip); g.rect(f, a, y0, c, y1, -d, [-a * k + e.i * 6, -y0, k]);
          joints(f, 0, a, y0, y1); joints(f, c, L, y0, y1);
        } else if (L > 7 && off(e, 300) < 60) {
          g.rect(f, 0, y0, 1, y1); g.rect(f, L - 1, y0, L, y1);
          g.facadeRect(f, grid, 1.6, 1, y0, L - 1, y1);
        } else {
          g.rect(f, 0, y0, L, y1); joints(f, 0, L, y0, y1);
          // grey panel bands on the service core
          if (L > 7) {
            g.surf({ mat: 'paint', color: p.accent });
            for (let k = 0; k < nf; k += near ? 1 : 2) g.rect(f, 0, y0 + k * F + 1.2, L, y0 + k * F + 2.4, 0.03);
          }
        }
      }
      g.surf('membrane', '#8a8c8c'); g.cap(q.poly, gy + top + 0.6);
      g.surf(white); g.prism(orient([[-596, 420], [-590, 410], [-584, 414], [-590, 424]] as Vec2[]), gy + top + 0.6, gy + top + 4);
      continue;
    }
    // Podium: white fascia over a recessed glazed banking hall.
    const H = ctx.plan.height;
    const hall = ctx.spec(p, { pattern: 'grid', mat: 'plaster', floor: H, bay: 6, win: [0.8, 0.72], sill: 0.05, split: [4, 1], group: 1, wall: p.wall, trim: p.wall, frame: '#6a7076',
      glass: '#4a6468', interior: 'lobby', lit: 0.8, warm: 0.3, emit: 0.4, blinds: 0, recess: 0.2, reflect: 2, glowMode: 'none' });
    const yb = groundStorey(ctx, q, { slot: hall, surf: white, columns: false, soffit: { mat: 'paint', color: '#d0d2d4', glow: 0.1 } });
    const fascia = Math.max(q.y1, gy + y0);
    for (const e of q.edges) {
      // skip the stretches where the podium outline runs along the tower
      if (pointInPoly((e.a[0] + e.b[0]) / 2 - e.n[0] * 1.5, (e.a[1] + e.b[1]) / 2 - e.n[1] * 1.5, tower) || pointInPoly((e.a[0] + e.b[0]) / 2 + e.n[0] * 1.5, (e.a[1] + e.b[1]) / 2 + e.n[1] * 1.5, tower)) continue;
      const f = frameOf(e, yb - 0.6), h = fascia - (yb - 0.6);
      g.surf(white); member(g, f, 0, 0, e.len, h, 0.4, near ? 13 : 1, 0.8);
      if (near) { joint(); g.rect(f, 0, h / 2, e.len, h / 2 + 0.03, 0.41); for (let s = 2.4; s < e.len; s += 2.4) g.rect(f, s, 0, s + 0.03, h, 0.41); }
      if (e.len > 20 && off(e, 121) < 20) {
        const len = 10, c = e.len - 9;
        g.sign(f, c - len / 2, h * 0.3, c + len / 2, h * 0.3 + 1.1, 0.45, { text: 'Bangkok Bank Building', fg: '#2a4a8a', cutout: true, glow: 1.4, face: 'bold' });
      }
    }
    g.surf('membrane', '#9a9c9c'); g.cap(q.poly, fascia);
  }
}

/** Clarke Quay's street canopy: a translucent membrane on slender masts. */
function canopy(ctx: BuildCtx) {
  const { g, b } = ctx;
  for (const q of ctx.parts) {
    const poly = simplify(q.poly, 2), y = q.y1 - 1.5;
    const skin: Surf = { mat: 'fabric', color: '#d8d6d0', glow: 0.12, ao: 0.95 };
    g.surf(skin); g.cap(poly, y, q.holes); g.cap(poly, y, q.holes, true);
    g.surf({ mat: 'metal', color: '#c8cacc' }); g.sweep(poly, y, [[0, -0.3], [0, 0.2]]);
    if (ctx.lod === 2) continue;
    const o = q.obb, step = ctx.lod ? 24 : 14;
    for (let u = -o.hu; u <= o.hu; u += step) for (let v = -o.hv; v <= o.hv; v += step) {
      const x = o.c[0] + o.u[0] * u + o.v[0] * v, z = o.c[1] + o.u[1] * u + o.v[1] * v;
      if (!pointInPoly(x, z, q.poly, q.holes)) continue;
      g.cyl(x, b.groundY - 0.5, z, 0.25, y - b.groundY + 0.5, ctx.lod ? 4 : 8, 0.18, false);
      if (!ctx.lod) for (const [du, dv] of [[3, 3], [-3, 3], [3, -3], [-3, -3]]) g.beam([x, y - 4, z], [x + du, y - 0.05, z + dv], 0.08, 4);
    }
  }
}
