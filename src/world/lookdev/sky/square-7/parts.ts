// Shared pieces of the two buildings.
import { B, F, L, R, T, at, scale, type Frame, type Mesh, type V3 } from './mesh';
import { C, G, K, SIGN, TENANTS } from './plan';

export const WARM: V3 = [1.2, 0.88, 0.58], NEUTRAL: V3 = [1.02, 0.98, 0.92], COOL: V3 = [0.88, 0.96, 1.1];
export const GLASS: V3 = [0.8, 0.92, 1.0], GLASS_BLUE: V3 = [0.55, 0.75, 1.05];
export const glow = (c: V3, k: number) => scale(c, k);

/** `state` 1 holds the lights off and 2 holds them on. */
export function glass(m: Mesh, f: Frame, style: number, s0: number, h0: number, s1: number, h1: number, d = 0, seed = 0, state: 0 | 1 | 2 = 0) {
  m.panel(f, K.glass, style === G.ribbon || style === G.curtain ? GLASS_BLUE : GLASS, s0, h0, s1, h1, d, style + 10 * (Math.abs(Math.round(seed)) % 97) + 1000 * state);
}

export function sign(m: Mesh, f: Frame, row: number, style: number, cx: number, y: number, w: number, h: number, d: number, back = C.dark) {
  m.panel(f, K.sign, back, cx - w / 2, y, cx + w / 2, y + h, d, row + 16 * style);
}

/** Canopy with a lit soffit. */
export function canopy(m: Mesh, f: Frame, s0: number, s1: number, y: number, th: number, d0: number, d1: number, col: string, kind: number = K.metal, lit = 1) {
  m.use(kind, col).light(glow(WARM, 0.12 * lit)).box(f, s0, y, d0, s1, y + th, d1, F | L | R | T);
  m.use(K.soffit, C.soffit, 3, lit).light(glow(WARM, 0.15 * lit)).box(f, s0, y, d0, s1, y + th, d1, B);
  m.light(0);
}

export function hedge(m: Mesh, f: Frame, s0: number, s1: number, y: number, d0: number, d1: number, h = 0.8) {
  if (s1 - s0 < 1 || m.lod === 2) return;
  m.use(K.leaf, C.leaf).light(glow(WARM, 0.1));
  if (m.near) {
    m.box(f, s0, y, d0, s1, y + h * 0.6, d1, F | T | 2);
    const n = Math.floor((s1 - s0) / 2.6), r = Math.min(1.3, (d1 - d0) * 0.6 + 0.3);
    for (let i = 0; i < n; i++) {
      const p = at(f, s0 + ((i + 0.5) / n) * (s1 - s0), y + h * 0.6, (d0 + d1) / 2);
      m.use(K.leaf, i % 3 ? C.leaf : C.leaf2).blob(p[0], p[1], p[2], r, h * 0.6, i + s0, 5);
    }
  } else m.box(f, s0, y, d0, s1, y + h, d1, F | T);
  m.light(0);
}

/** Recessed shopfronts under the body, with a sign fascia. */
export function shops(m: Mesh, f: Frame, s0: number, s1: number, H: number, depth: number, col: string, seed: number, style: number = G.shop) {
  const len = s1 - s0; if (len < 3) return;
  const d = m.lod === 2 ? 0 : -depth, top = H - 1.1;
  glass(m, f, style, s0, 0, s1, top, d, seed);
  m.use(K.metal, C.dark).light(0).rect(f, s0, top, s1, H, d);
  m.use(K.render, C.floor).rect(f, s0, -1.5, s1, 0, d);
  if (d < 0) {
    m.use(K.soffit, C.soffit, 2.5, 1).light(glow(WARM, 0.2)).reveal(f, s0, 0, s1, H, d, 0, B);
    m.use(K.floor, C.floor).light((p) => { const o = -((p[0] - f.o[0]) * f.n[0] + (p[2] - f.o[1]) * f.n[1]) / depth; return glow(WARM, 0.15 + 0.5 * o); }).reveal(f, s0, 0.03, s1, H, d, 0, T);
    m.use(K.render, col).light(glow(WARM, 0.3)).reveal(f, s0, 0, s1, H, d, 0, L | R);
    m.light(0);
  }
  if (m.lod < 2 && style === G.shop) {
    const n = Math.max(1, Math.round(len / 9)), w = len / n;
    for (let i = 0; i < n; i++) {
      if ((i + seed) % 3 === 2) continue;
      const sw = Math.min(w * 0.7, 7);
      sign(m, f, SIGN.tenants + ((i * 3 + seed) % TENANTS.length), 3, s0 + (i + 0.5) * w, top + 0.15, sw, 0.8, d + 0.04);
    }
    if (m.near && d < 0) for (let i = 0; i <= n; i++) {
      const s = Math.min(Math.max(s0 + i * w, s0 + 0.3), s1 - 0.3);
      m.use(K.render, col).light(glow(WARM, 0.2)).box(f, s - 0.3, 0, -0.7, s + 0.3, H, -0.1, 15);
    }
    m.light(0);
  }
}
