// Signs and the low structures that stand beside a branch.
import type { SpeciesId } from '../../../vegetation/core/api';
import { Frame, UP, add, lerp, lerp3, mul, sub, type Mat, type V3 } from '../../geo';
import type { Cell } from '../../textures';
import { M, WARM, board, type B, type Works } from './kit';

/** Wayfinding plate on a slim dark totem, after the signs of the downtown walks. */
export function totem(w: Works, b: B, f: Frame, cell: Cell, o: { h?: number; body?: Mat; drop?: number; foot?: Mat } = {}) {
  const H = o.h ?? 2.1, body = o.body ?? M.paint(0x2e3134, 0.5), drop = o.drop ?? 0.3, W = 1.5, h = W / cell.aspect;
  b.box(f, 0, (0.12 - drop) / 2, 0, W + 0.3, 0.12 + drop, 0.5, o.foot ?? M.stone(0x8e8a82, 0), 0.02);
  for (const s of [-1, 1]) b.box(f, s * (W / 2 - 0.1), (H - h) / 2, 0, 0.1, H - h, 0.12, body);
  board(b, f, 0, H - h / 2, 0, W, cell, { frame: body, rim: 0.05, depth: 0.14, glow: w.night ? 0.6 : 0.1 });
  b.shadow(f.p(0, 0, 0), 0.9, 0.7);
  if (b.fine) w.lamp(f.p(0, H, 1.5), 4, 0.4);
}

/** Backless stone bench. */
export function bench(b: B, f: Frame, len = 2.2, o: { top?: Mat; foot?: Mat } = {}) {
  const top = o.top ?? M.stone(0xa8a49a, 0), foot = o.foot ?? M.stone(0x7e7a72, 0);
  b.box(f, 0, 0.4, 0, len, 0.1, 0.55, top, 0.02, true);
  for (const s of [-0.35, 0.35]) b.box(f, s * len, 0.1, 0, 0.3, 0.5, 0.45, foot);
  b.shadow(f.o, len * 0.6, 0.7);
}

/** Free-standing rectangular planter. */
export function trough(w: Works, b: B, f: Frame, len: number, o: { d?: number; h?: number; m?: Mat; plant?: SpeciesId; ph?: number } = {}) {
  const d = o.d ?? 0.9, h = o.h ?? 0.55, m = o.m ?? M.stone(0x4a4a4a, 0);
  b.box(f, 0, h / 2 - 0.1, 0, len, h + 0.2, d, m, 0.02);
  b.box(f, 0, h + 0.005, 0, len - 0.16, 0.02, d - 0.16, M.soil());
  b.shadow(f.o, len * 0.6, 0.7);
  if (!b.fine) return;
  const n = Math.max(1, Math.round(len / 0.8));
  for (let i = 0; i < n; i++) w.plant(o.plant ?? 'hero-shrub', f.p(lerp(-len / 2, len / 2, (i + 0.5) / n), h - 0.05, 0), o.ph ?? 0.6, Math.min(1.1, d + 0.1));
}

/** Slim lamp column with a flat head. */
export function lampPost(w: Works, b: B, f: Frame, o: { h?: number; m?: Mat; drop?: number; col?: number } = {}) {
  const H = o.h ?? 3.6, m = o.m ?? M.paint(0x34373a, 0.5), col = o.col ?? WARM;
  b.g.tube(f.p(0, -(o.drop ?? 0.3), 0), f.p(0, H, 0), 0.07, 0.05, m, b.fine ? 8 : 5);
  b.box(f, 0, H, 0.3, 0.16, 0.08, 0.75, m, 0, true);
  b.box(f, 0, H - 0.05, 0.4, 0.11, 0.03, 0.45, M.lamp(col, 2), 0, true);
  if (b.fine) { w.lamp(f.p(0, H - 0.4, 1.2), 9, 0.7); w.halo(f.p(0, H - 0.1, 0.4), col, 1.0, 0.35); }
}

/** Covered linkway: a thin flat roof on a single row of slim columns. */
export function linkway(w: Works, b: B, feet: V3[], out: V3[], o: { h?: number; half?: number; post?: Mat; roof?: Mat; under?: Mat; drop?: number; lit?: boolean } = {}) {
  const H = o.h ?? 3.0, half = o.half ?? 1.3, post = o.post ?? M.paint(0x6e7276, 0.5), top = o.roof ?? M.paint(0x8a8e92, 0.6), under = o.under ?? M.paint(0xb8b8b4, 0.7);
  feet.forEach((p, i) => {
    const u = out[i]!, c = add(p, UP, H);
    b.bar(add(p, UP, -(o.drop ?? 0.3)), c, 0.14, 0.14, post, u);
    b.bar(add(c, u, -half), add(c, u, half), 0.1, 0.16, post, undefined, true);
    if (b.fine) b.box(Frame.at(p, 0), 0, 0.1, 0, 0.3, 0.3, 0.3, M.concrete(0x8e8a82, 1), 0.02);
    if (!i) return;
    const q = add(feet[i - 1]!, UP, H), v = out[i - 1]!;
    const A = add(add(q, v, -half), UP, 0.1), C = add(add(c, u, -half), UP, 0.1), D = add(add(c, u, half), UP, 0.22), E = add(add(q, v, half), UP, 0.22);
    b.quad(A, C, D, E, UP, top);
    const dn = (x: V3) => add(x, UP, -0.12);
    b.quad(dn(A), dn(C), dn(D), dn(E), mul(UP, -1), under, undefined, 0.8);
    b.quad(dn(A), dn(C), C, A, mul(u, -1), post); b.quad(dn(E), dn(D), D, E, u, post);
    if (i === 1) b.quad(dn(A), dn(E), E, A, sub(q, c), post);
    if (i === feet.length - 1) b.quad(dn(C), dn(D), D, C, sub(c, q), post);
    if (o.lit) {
      const m = add(lerp3(q, c, 0.5), UP, -0.02);
      b.box(Frame.at(m, Math.atan2(u[0], u[2])), 0, 0, 0, 1.2, 0.04, 0.14, M.lamp(WARM, 1.8), 0, true);
      if (b.fine) { w.lamp(add(m, UP, -0.4), 7, 0.7); w.halo(m, WARM, 1.1, 0.3); }
    }
    b.strip([feet[i - 1]!, p], [add(feet[i - 1]!, v, -half), add(p, u, -half)], 0.5);
  });
}
