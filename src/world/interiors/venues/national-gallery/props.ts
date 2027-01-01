import type { Rng } from '../../../../core/rng';
import type { Batch, Surf, V3 } from '../../kit/batch';
import { card, type Ctx, L_, lit, M, text } from './ctx';
import { blob, curve, grid, limb, loft, P, rbox, S, soft, stack, turn } from './geo';

/** Framed work on a wall in local XY, centred at (x, y). */
export function painting(c: Ctx, b: Batch, i: number, x: number, y: number, size: number, o: { z?: number; gilt?: boolean; glow?: number; spot?: boolean; bare?: boolean } = {}) {
  const w0 = c.art.work(i), z = o.z ?? 0, w = w0.aspect > 1 ? size : size * w0.aspect, h = w / w0.aspect;
  const gilt = o.gilt && !w0.paper, mat = w0.paper ? 0.1 * Math.min(1.2, size) : 0, t = gilt ? 0.05 + size * 0.03 : 0.035;
  const W = w / 2 + mat, H = h / 2 + mat;
  b.use(gilt ? S(0x8a6c3c, 0.4, P.metal, 0.8) : S(0x2a2420, 0.5, P.wood));
  const d = gilt ? 0.08 : 0.05;
  b.box(x - W - t, y - H - t, z, x + W + t, y - H, z + d, 'z'); b.box(x - W - t, y + H, z, x + W + t, y + H + t, z + d, 'z');
  b.box(x - W - t, y - H, z, x - W, y + H, z + d, 'zyY'); b.box(x + W, y - H, z, x + W + t, y + H, z + d, 'zyY');
  if (gilt) {
    b.use(S(0xa8884a, 0.35, P.metal, 0.8)); const k = t * 0.35;
    b.box(x - W - k, y - H - k, z, x + W + k, y - H, z + d + 0.015, 'z'); b.box(x - W - k, y + H, z, x + W + k, y + H + k, z + d + 0.015, 'z');
    b.box(x - W - k, y - H, z, x - W, y + H, z + d + 0.015, 'zyY'); b.box(x + W, y - H, z, x + W + k, y + H, z + d + 0.015, 'zyY');
  }
  // spotlight centred on the work
  const e = b.M.elements, px = e[0] * x + e[8] * (z + 0.2) + e[12], pz = e[2] * x + e[10] * (z + 0.2) + e[14];
  if (o.spot !== false) c.pool(px, e[13], pz, Math.max(0.7, W * 1.25), o.glow ?? 0.6, 1);
  const g = lit(1, (o.glow ?? 0.7) * (o.spot === false ? 1 : 0.25), 1);
  if (mat) L_(b, g, () => { b.use(S(0xd8d4c8, 0.8)); b.quad([x - W, y - H, z + 0.02], [x + W, y - H, z + 0.02], [x + W, y + H, z + 0.02], [x - W, y + H, z + 0.02]); });
  L_(c.sign, g, () => { card(c.sign, w0, x, y - h / 2, z + 0.025, w, h, 0, true); if (!o.bare) card(c.sign, c.art.caption(), x + W + t + 0.2, Math.min(y, 1.35), z + 0.01, 0.16, 0.11); });
}

/** Gallery bench along local X. */
export function bench(b: Batch, len = 2, s: Surf = M.wood) {
  b.use(s); for (let i = 0; i < 4; i++) rbox(b, -len / 2, 0.39, -0.25 + i * 0.127, len / 2, 0.45, -0.25 + i * 0.127 + 0.118, 0.012, true);
  b.use(M.dark); for (const x of [-len / 2 + 0.25, len / 2 - 0.25]) { b.box(x - 0.025, 0.34, -0.22, x + 0.025, 0.39, 0.22); for (const z of [-0.19, 0.19]) b.box(x - 0.025, 0, z - 0.025, x + 0.025, 0.34, z + 0.025, 'yY'); }
}

/** Bentwood library chair facing +Z. */
export function chair(b: Batch, s: Surf = M.teak, seat: Surf = S(0xb8a888, 0.85, P.fabric)) {
  b.use(s);
  for (const [x, z] of [[-0.17, -0.16], [0.17, -0.16], [-0.17, 0.16], [0.17, 0.16]]) limb(b, [[x * 1.25, 0, z * 1.25, 0.014], [x * 1.1, 0.25, z * 1.1, 0.017], [x, 0.43, z, 0.02]], 6);
  turn(b, 0, 0, [[0.2, 0.2], [0.215, 0.21], [0.2, 0.22], [0.2, 0.2]], 0, 6.283, 14);
  b.lathe(0, 0.41, 0, [[0.01, 0], [0.21, 0], [0.23, 0.02], [0.22, 0.04]], 16, true);
  const arc = (r: number, y: number, a: number): V3 => [Math.sin(a) * r, y, -Math.cos(a) * r];
  limb(b, Array.from({ length: 13 }, (_, i) => { const a = -1.9 + (i / 12) * 3.8; return [...arc(0.25, 0.86 - 0.2 * Math.pow(Math.abs(a) / 1.9, 2), a), 0.02]; }), 6);
  for (const a of [-1.85, -0.9, 0, 0.9, 1.85]) { const y = 0.86 - 0.2 * Math.pow(Math.abs(a) / 1.9, 2); limb(b, [[...arc(0.2, 0.43, a), 0.013], [...arc(0.23, (0.43 + y) / 2, a), 0.012], [...arc(0.25, y, a), 0.013]], 5); }
  limb(b, Array.from({ length: 9 }, (_, i) => [...arc(0.24, 0.74, -1 + i / 4), 0.012]), 5);
  b.use(seat); blob(b, 0, 0.455, 0, 0.21, 0.035, 0.21, 14, 4);
}

/** Restored armchair, half painted white. Faces +Z. */
export function armchair(b: Batch) {
  for (const s of [-1, 1]) {
    b.use(s < 0 ? S(0xd8d6d0, 0.55, P.grain) : M.teak);
    const X = (a: number, e: number): [number, number] => (s < 0 ? [-e, -a] : [a, e]);
    const bx = (a: number, e: number, y0: number, y1: number, z0: number, z1: number) => { const [p, q] = X(a, e); rbox(b, p, y0, z0, q, y1, z1, 0.008, true); };
    const leg = (z: number, h: number) => b.lathe(s * 0.24, 0, z, [[0.016, 0], [0.024, 0.04], [0.018, 0.08], [0.026, 0.3], [0.02, 0.34], [0.026, 0.38], [0.026, h]], 10);
    leg(0.22, 0.64); leg(-0.24, 0.45);
    bx(0, 0.27, 0.38, 0.45, -0.26, 0.26);
    soft(b, s * 0.125, 0.45, 0.01, 0.25, 0.05, 0.46, 0.3);
    bx(0.215, 0.265, 0.45, 1.08, -0.27, -0.22);
    bx(0, 0.215, 0.56, 1.1, -0.255, -0.235); bx(0.03, 0.18, 0.62, 1.02, -0.235, -0.222);
    bx(0, 0.27, 1.08, 1.13, -0.275, -0.215);
    limb(b, curve([[s * 0.24, 0.7, -0.24, 0.024], [s * 0.25, 0.7, 0.05, 0.026], [s * 0.25, 0.68, 0.24, 0.028], [s * 0.24, 0.62, 0.24, 0.022]], 8), 8, 0.7);
    b.tube([s * 0.24, 0.15, -0.24], [s * 0.24, 0.15, 0.22], 0.012, 6);
  }
}

/** Bookcase against a wall, facing +Z. */
export function bookcase(b: Batch, w: number, h: number, d = 0.4, glow = 0.5, glazed = false) {
  b.use(M.teak);
  b.box(-w / 2, 0, 0, -w / 2 + 0.06, h, d, 'zy'); b.box(w / 2 - 0.06, 0, 0, w / 2, h, d, 'zy');
  rbox(b, -w / 2 - 0.04, h, 0, w / 2 + 0.04, h + 0.1, d + 0.04, 0.02, true);
  b.box(-w / 2, 0, 0, w / 2, 0.5, d, 'zy');
  const n = Math.floor((h - 0.5) / 0.38);
  for (let i = 0; i < n; i++) {
    const y = 0.5 + i * ((h - 0.5) / n);
    b.use(M.teak); b.box(-w / 2 + 0.06, y, 0, w / 2 - 0.06, y + 0.03, d - 0.02, 'zxX');
    L_(b, lit(0.9, glow), () => { b.use(S(0xffffff, 0.6, P.books)); b.quad([-w / 2 + 0.06, y + 0.03, d - 0.1], [w / 2 - 0.06, y + 0.03, d - 0.1], [w / 2 - 0.06, y + (h - 0.5) / n, d - 0.1], [-w / 2 + 0.06, y + (h - 0.5) / n, d - 0.1], [0, i * 2, w, i * 2 + (h - 0.5) / n]); });
  }
  if (glazed) { b.use(M.teak); const m = Math.max(1, Math.round(w / 0.7)); for (let i = 1; i < m; i++) { const x = -w / 2 + (w * i) / m; b.box(x - 0.025, 0.5, d - 0.05, x + 0.025, h, d, 'zyY'); } }

}

/** Original sculpture on a plinth. */
export function sculpture(b: Batch, kind: number, s = 1) {
  const ph = 1.0 * s, bronze = S(0x5e4630, 0.42, P.metal, 1);
  b.use(M.white); rbox(b, -0.35 * s, 0.06, -0.35 * s, 0.35 * s, ph, 0.35 * s, 0.01);
  b.use(M.dark); b.box(-0.32 * s, 0, -0.32 * s, 0.32 * s, 0.06, 0.32 * s, 'yY');
  b.push(0, ph, 0, kind, 0, 0, s);
  const k = kind % 4;
  if (k === 0) { // standing bronze figure
    b.use(bronze); rbox(b, -0.2, 0, -0.15, 0.2, 0.06, 0.15, 0.01);
    for (const d of [-1, 1]) limb(b, curve([[d * 0.07, 0.05, d * 0.04, 0.035], [d * 0.08, 0.3, d * 0.03, 0.05], [d * 0.07, 0.55, 0, 0.07]], 8), 10);
    loft(b, stack([[0.5, 0.13, 0.08], [0.62, 0.14, 0.09], [0.75, 0.11, 0.075], [0.9, 0.16, 0.09], [0.98, 0.17, 0.07], [1.03, 0.06, 0.05], [1.08, 0.045, 0.045]]), 16, 0.8);
    blob(b, 0, 1.17, 0.01, 0.075, 0.1, 0.09, 14, 8);
    limb(b, curve([[0.16, 0.95, 0, 0.045], [0.22, 0.75, 0.03, 0.038], [0.12, 0.68, 0.14, 0.03]], 8), 8);
    limb(b, curve([[-0.16, 0.95, 0, 0.045], [-0.21, 0.72, 0, 0.038], [-0.19, 0.52, 0.05, 0.028]], 8), 8);
  } else if (k === 1) { // bust
    b.use(S(0xcfc8ba, 0.45, P.marble));
    b.lathe(0, 0, 0, [[0.12, 0], [0.12, 0.04], [0.07, 0.08], [0.08, 0.14]], 20, true);
    loft(b, stack([[0.13, 0.08, 0.07], [0.2, 0.22, 0.11], [0.3, 0.25, 0.12], [0.36, 0.2, 0.1], [0.4, 0.08, 0.08], [0.48, 0.07, 0.075]]), 20, 0.8, (i, j) => 1 + 0.04 * Math.sin(i * 1.7 + j));
    blob(b, 0, 0.58, 0.02, 0.1, 0.135, 0.12, 18, 10); blob(b, 0, 0.57, 0.135, 0.018, 0.035, 0.025, 8, 4); blob(b, 0, 0.64, -0.01, 0.108, 0.1, 0.12, 16, 8);
  } else if (k === 2) { // glazed jar
    b.use(S(0x2f5a5a, 0.25, P.grain));
    b.lathe(0, 0, 0, curve([[0.12, 0], [0.26, 0.18], [0.3, 0.4], [0.16, 0.62], [0.1, 0.75], [0.14, 0.85]], 20) as [number, number][], 28, true);
  } else { // folded bronze
    b.use(bronze);
    loft(b, Array.from({ length: 33 }, (_, i) => { const t = i / 32, a = t * 4, r = 0.24 * Math.sin(Math.PI * (0.1 + t * 0.85)); return { c: [Math.sin(t * 3) * 0.08, t * 1.1, 0] as V3, a: [Math.cos(a) * r, 0, Math.sin(a) * r] as V3, b: [-Math.sin(a) * 0.05, 0, Math.cos(a) * 0.05] as V3 }; }), 16, 0.7, undefined, 3);
  }
  b.pop();
}

/** Low barrier around a plinth. */
export function barrier(b: Batch, r = 0.9) {
  b.use(M.black);
  const c: V3[] = [[-r, 0.3, -r], [r, 0.3, -r], [r, 0.3, r], [-r, 0.3, r]];
  c.forEach((p, i) => { b.tube([p[0], 0, p[2]], p, 0.012, 5); b.cyl(p[0], 0, p[2], 0.07, 0.015, 8); b.tube(p, c[(i + 1) % 4], 0.008, 4); });
}
/** Green exit sign on a wall. */
export function exitSign(c: Ctx, b: Batch, x: number, y: number, z = 0) {
  b.use(S(0x1f9a50, 0.5, 0, 0, 1.2)); b.box(x - 0.2, y, z, x + 0.2, y + 0.16, z + 0.05, 'z');
  text(c, c.sign, 'EXIT', x, y + 0.02, z + 0.055, 0.12, 0xffffff, { e: 1.5 });
}
export function vent(b: Batch, x: number, y: number, w: number, h: number, z = 0) {
  b.use(S(0x8a8680, 0.6, P.vent)); b.quad([x - w / 2, y, z + 0.01], [x + w / 2, y, z + 0.01], [x + w / 2, y + h, z + 0.01], [x - w / 2, y + h, z + 0.01], [0, 0, w, h]);
}
export function bin(b: Batch) { b.use(M.steel); b.lathe(0, 0, 0, [[0.17, 0], [0.18, 0.7], [0.16, 0.72]], 16); b.use(M.black); b.cyl(0, 0.7, 0, 0.15, 0.025, 12); }
/** Lift doors in a wall. */
export function liftDoors(c: Ctx, b: Batch, x: number) {
  b.use(M.steel); b.box(x - 0.75, 0, 0, x + 0.75, 2.4, 0.06, 'zy');
  b.use(S(0x9a9690, 0.3, P.metal, 1)); for (const s of [-1, 1]) b.box(x + (s < 0 ? -0.6 : 0.005), 0, 0.06, x + (s < 0 ? -0.005 : 0.6), 2.25, 0.07, 'zy');
  b.use(M.lampS); b.box(x + 0.95, 1.05, 0, x + 1.0, 1.15, 0.03, 'z'); b.box(x - 0.15, 2.5, 0, x + 0.15, 2.58, 0.02, 'z');
  text(c, c.sign, 'LIFT', x, 2.7, 0.02, 0.22, 0x2c2a28, { e: 0.4 });
}
/** Small stack of books. */
export function books(b: Batch, r: Rng, n = 3) {
  let y = 0;
  for (let i = 0; i < n; i++) { const t = r.range(0.025, 0.05); b.at(0, y, 0, r.range(-0.3, 0.3), () => { b.use(S(r.pick([0x8a2a20, 0x2a4a6a, 0xc8b890, 0x3a5a40, 0xb08030]), 0.6, P.grain)); b.box(-0.11, 0, -0.15, 0.11, t, 0.15, 'y'); }); y += t; }
}

/** Potted broad-leaf plant. */
export function plant(b: Batch, r: Rng, h = 1.8) {
  b.use(S(0x3a3836, 0.6, P.grain)); b.lathe(0, 0, 0, [[0.22, 0], [0.3, 0.5], [0.27, 0.5], [0.26, 0.45]], 14);
  b.use(S(0x2a2018, 1)); b.lathe(0, 0, 0, [[0.27, 0.45], [0, 0.45]], 14);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, ca = Math.cos(a), sa = Math.sin(a), top = r.range(0.6, 1) * h, out = r.range(0.15, 0.4), len = r.range(0.4, 0.6);
    const p: V3 = [ca * out, top, sa * out];
    b.use(S(0x4a5a2a, 0.7)); b.tube([ca * 0.05, 0.45, sa * 0.05], p, 0.01, 3);
    b.use(S(r.pick([0x2f4a22, 0x3a5a28, 0x28401e]), 0.45, P.grain));
    const f = (u: number, v: number): V3 => { const w = (u - 0.5) * 0.32 * Math.sin(Math.PI * Math.min(0.98, v + 0.02)), o = out + v * len; return [ca * o - sa * w, top + 0.15 * Math.sin(v * 2.5) - v * 0.2 - Math.abs(w) * 0.3, sa * o + ca * w]; };
    grid(b, 2, 4, f, [0, 1, 0]); grid(b, 2, 4, f, [0, -1, 0]);
  }
}

export function stanchions(b: Batch, pts: [number, number][]) {
  pts.forEach(([x, z], i) => {
    b.use(M.steel); b.cyl(x, 0, z, 0.16, 0.03, 10); b.cyl(x, 0, z, 0.03, 0.95, 6);
    if (i) { const [a, c] = pts[i - 1]; b.use(S(0x1e2430, 0.8)); b.beam([a, 0.88, c], [x, 0.88, z], 0.01, 0.05); }
  });
}

export function pendant(b: Batch, x: number, y: number, z: number, drop: number) {
  b.use(M.brass); b.tube([x, y, z], [x, y - drop, z], 0.012, 4);
  b.use(S(0xffe2b8, 0.5, 0, 0, 4)); blob(b, x, y - drop - 0.18, z, 0.2, 0.2, 0.2, 12, 6);
}
