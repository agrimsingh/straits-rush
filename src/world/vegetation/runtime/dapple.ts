/** Tileable field of sun flecks for shadow casters: clusters of openings from a few centimetres to about 70 cm. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three';

/** Metres covered by one tile. */
export const DAPPLE_M = 16;
const N = 512;

/**
 * Each texel holds how readily light passes there. A caster opens wherever the value exceeds a
 * threshold, so lowering the threshold grows existing flecks and adds smaller ones around them.
 */
export function dappleField(n = N): Uint8Array {
  let s = 0x9e3779b9;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 1.15;
  const F = new Float32Array(n * n), px = n / DAPPLE_M;
  const blob = (cx: number, cy: number, r: number, peak: number) => {
    const ax = r * (0.7 + rnd() * 0.6), ay = r * (0.7 + rnd() * 0.6), rot = rnd() * Math.PI, c = Math.cos(rot), sn = Math.sin(rot);
    // Lobes break up the outline of the larger gaps.
    const lobes = r > 5 ? 0.22 : 0, p1 = rot * 3, p2 = rot * 7 + cx;
    const R = Math.ceil(Math.max(ax, ay) * (1 + lobes));
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const u = (i * c + j * sn) / ax, v = (j * c - i * sn) / ay;
      let q = u * u + v * v;
      if (lobes && q < 1.6) { const a = Math.atan2(v, u), e = 1 + lobes * (0.6 * Math.sin(3 * a + p1) + 0.4 * Math.sin(7 * a + p2)); q /= e * e; }
      const d = 1 - q;
      if (d <= 0) continue;
      const k = (((Math.round(cy) + j) % n + n) % n) * n + (((Math.round(cx) + i) % n + n) % n);
      F[k] = Math.max(F[k], peak * Math.sqrt(d));
    }
  };
  /** Flecks of 5–15 cm around a larger opening. */
  const small = (x: number, y: number, spread: number, count: number) => {
    for (let b = 0; b < count; b++) blob(x + gauss() * spread * px, y + gauss() * spread * px, (0.04 + rnd() * 0.06) * px, 0.6 + rnd() * 0.4);
  };
  // A few large, irregular gaps.
  for (let g = 0; g < 10; g++) {
    const x = rnd() * n, y = rnd() * n;
    for (let b = 0; b < 5; b++) blob(x + gauss() * 0.3 * px, y + gauss() * 0.3 * px, (0.2 + rnd() * 0.18) * px, 0.95);
    small(x, y, 0.8, 14);
  }
  // Clusters of mid-sized and small flecks.
  for (let g = 0; g < 44; g++) {
    const x = rnd() * n, y = rnd() * n, spread = (0.4 + rnd() * 0.8) * px, count = 6 + Math.floor(rnd() * 12), peak = 0.55 + rnd() * 0.4;
    for (let b = 0; b < count; b++) {
      const ox = gauss(), oy = gauss(), edge = Math.min(1, Math.hypot(ox, oy) / 1.5);
      blob(x + ox * spread, y + oy * spread, (0.07 + rnd() * rnd() * 0.3) * (1.2 - edge * 0.6) * px, peak * (1 - edge * 0.35));
    }
    small(x, y, spread / px, 10);
  }
  // Sparse strays.
  for (let g = 0; g < 160; g++) blob(rnd() * n, rnd() * n, (0.06 + rnd() * 0.1) * px, 0.4 + rnd() * 0.4);
  return Uint8Array.from(F, (v) => Math.round(v * 255));
}

let tex: DataTexture | null = null;
export function dappleTexture() {
  if (tex) return tex;
  tex = new DataTexture(dappleField(), N, N, RedFormat);
  tex.wrapS = tex.wrapT = RepeatWrapping; tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}
