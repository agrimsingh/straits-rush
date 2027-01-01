import { clamp, obbCorners, obbPoint, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { frameBetween } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { OBB, Part, Vec2 } from '../../core/types';
import { disc } from './kit';

/** Stone memorial: a stepped terrace and a tapered pylon with wreath, inscriptions and an open colonnade. */
export function monument(ctx: BuildCtx, part: Part) {
  const { g, b, lod } = ctx, p = part.p, gy = b.groundY, o = part.obb, H = part.top - part.base;
  const keep = g.baseSlot, on = p.glowMode !== 'none' ? 1 : 0;
  g.baseSlot = ctx.spec(p, { mat: 'stone', pattern: 'blank', height: Math.round(H + 2), wear: 0.08, glowMode: 'none' });
  const stone = (col = p.wall, ao = 1, glow = 0.1) => g.surf({ mat: p.mat === 'granite' ? 'granite' : 'stone', color: col, ao, glow: on * glow, rough: 0.5 });
  const box = (u: number, v: number, ou = 0, ov = 0) => obbCorners({ ...o, c: obbPoint(o, ou, ov), hu: u, hv: v } as OBB);
  const slab = (u: number, v: number, y0: number, y1: number, ou = 0, ov = 0, under = false) => g.prism(box(u, v, ou, ov), gy + y0, gy + y1, [], under);
  const faces = (r: Vec2[]): Frame[] => r.map((a, i) => frameBetween(a, r[(i + 1) % 4], gy));
  const y = part.onGround ? ctx.skirtY - gy : part.base, y0 = part.base, y1 = part.top;
  stone();
  if (H < 3) {
    // stepped terrace
    const n = lod ? 1 : 4, inset = Math.min(0.45, o.hv / 10);
    for (let i = 0; i < n; i++) { stone(i % 2 ? p.trim : p.wall, 1, 0.05); g.prism(obbCorners(o, -inset * i - (n > 1 ? 0 : 0.3)), gy + (i ? y0 + (H * i) / n : y), gy + y0 + (H * ((i + 1) / n))); }
    if (!lod && on) for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) { g.light('#ffd8a8', 1.6); slab(0.25, 0.08, y1, y1 + 0.12, i * o.hu * 0.35, s * (o.hv - inset * 4 - 0.6)); }
  } else {
    const u = Math.max(0.5, Math.min(o.hu, H * 0.15)), v = Math.max(0.4, Math.min(o.hv, H * 0.1));
    const hall = clamp(H * 0.14, 1, 3), cap = y1 - hall - Math.min(1.6, H * 0.11), deck = cap + hall;
    const plinth = y0 + H * 0.22, k = 0.85;
    stone(p.wall, 1, 0.08);
    if (lod < 2) slab(u * 1.5, v * 2.2, y, y0 + H * 0.08);
    slab(u * 1.25, v * 1.5, y, plinth);
    stone(p.trim, 1, 0.15); slab(u * 1.32, v * 1.6, plinth, plinth + 0.35, 0, 0, true);
    // side wings with bronze panels
    if (o.hu > u * 1.5 && lod < 2) {
      const w = (o.hu - u * 1.25) / 2;
      for (const s of [-1, 1]) {
        const c = s * (u * 1.25 + w);
        stone(p.wall, 1, 0.1); slab(w, v, y, plinth - 0.3, c);
        stone(p.trim, 1, 0.12); slab(w + 0.05, v + 0.12, plinth - 0.3, plinth, c);
        for (const f of faces(box(w, v, c))) if (f.len > v * 2 + 0.1) {
          g.surf({ mat: 'paint', color: '#555c58', glow: on * 0.1 }); g.rect(f, 0.6, plinth - 1.2, f.len - 0.6, plinth - 0.65, 0.04);
        }
      }
    }
    // tapered shaft, washed from below
    const lo = box(u, v), hi = box(u * k, v * k), a0 = plinth + 0.35;
    stone(p.wall, 1, 0.12); g.loft(lo, gy + a0, hi, gy + cap);
    const taper = (h: number) => 1 - ((1 - k) * (h - a0)) / (cap - a0);
    if (lod < 2) {
      // a flat facing panel on each broad side carries the wreath and lettering
      for (const f of faces(box(u * k, v * k))) {
        if (f.len < v * 2 * k + 0.1) continue;
        const m = f.len / 2, hw = f.len * 0.42;
        const r = clamp(u * 0.36, 0.3, 0.8), wy = cap - r * 2.2, dw = v * (taper(wy) - k) + 0.05;
        g.surf({ mat: 'paint', color: '#4f7a70', glow: on * 0.5 });
        disc(g, f, m, wy, r, lod ? 8 : 16, dw);
        g.surf({ mat: 'paint', color: '#2f4a44', glow: on * 0.2 }); disc(g, f, m, wy, r * 0.62, lod ? 6 : 12, dw + 0.02);
        if (!lod) { g.surf({ mat: 'paint', color: '#6a9084', glow: on * 0.5 }); g.shape(f, [[m - r * 0.4, wy - r * 0.25], [m + r * 0.4, wy - r * 0.25], [m + r * 0.45, wy + r * 0.3], [m + r * 0.2, wy + r * 0.05], [m, wy + r * 0.4], [m - r * 0.2, wy + r * 0.05], [m - r * 0.45, wy + r * 0.3]], dw + 0.04); }
        const iy = a0 + (cap - a0) * 0.18, ih = Math.min(1.2, (cap - a0) * 0.2);
        const words = p.label ? p.label.split(' ') : ['', '', ''];
        words.forEach((w, i) => {
          const lh = ih / words.length, h0 = iy + ih - (i + 1) * lh, d = v * (taper(h0) - k) + 0.04;
          if (w && !lod) g.sign(f, m - hw * 0.6, h0, m + hw * 0.6, h0 + lh, d, { text: w, face: 'serif', fg: '#6a6864', glow: 0.3, cutout: true, pad: 0.08 });
          else { g.surf('paint', shadeHex(p.wall, 0.5)); g.rect(f, m - hw * 0.6, h0 + lh * 0.3, m + hw * 0.6, h0 + lh * 0.7, d); }
        });
      }
      for (const f of faces(box(u * 1.25, v * 1.5))) if (f.len > v * 3 + 0.1) {
        g.surf({ mat: 'paint', color: '#4a4a48', glow: on * 0.1 }); g.rect(f, f.len * 0.22, plinth - 1.1, f.len * 0.78, plinth - 0.75, 0.04);
      }
    }
    const cu = u * k, cv = v * k;
    if (lod < 2) { stone(p.trim, 1, 0.15); slab(cu * 1.15, cv * 1.2, cap - 0.35, cap, 0, 0, true); slab(cu * 1.2, cv * 1.25, deck, deck + (y1 - deck) * 0.5, 0, 0, true); }
    stone(); slab(cu * 0.9, cv * 0.85, deck + (y1 - deck) * 0.5, y1);
    if (lod === 2) slab(cu * 1.1, cv * 1.1, deck, deck + (y1 - deck) * 0.5), slab(cu * 0.3, cv * 0.5, cap, deck);
    else {
      stone(p.trim, 1, 0.2);
      const n = clamp(Math.round(cu * 1.6), 1, 3), t = clamp(cv * 0.2, 0.12, 0.3);
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) slab(t, t, cap, deck, (i / n - 0.5) * 2 * (cu - t), s * (cv - t));
      if (on) { g.light(p.glow, 0.9); slab(cu * 0.7, cv * 0.5, deck - 0.05, deck - 0.02, 0, 0, true); }
    }
  }
  g.baseSlot = keep;
}
