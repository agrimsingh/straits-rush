import * as THREE from 'three';
import { mulberry } from '../lib/textures';

const S = 64;

/** Tileable 3D value noise on a lattice of `n` cells, added into `out`. */
function value(out: Float32Array, n: number, amp: number, rnd: () => number) {
  const g = Float32Array.from({ length: n * n * n }, rnd);
  const at = (x: number, y: number, z: number) => g[(x % n) + (y % n) * n + (z % n) * n * n];
  const idx = new Int32Array(S), w = new Float32Array(S);
  for (let i = 0; i < S; i++) { const f = (i / S) * n, k = Math.floor(f), t = f - k; idx[i] = k; w[i] = t * t * (3 - 2 * t); }
  let o = 0;
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = idx[x], Y = idx[y], Z = idx[z], u = w[x], v = w[y], s = w[z];
    const a = at(X, Y, Z) + (at(X + 1, Y, Z) - at(X, Y, Z)) * u, b = at(X, Y + 1, Z) + (at(X + 1, Y + 1, Z) - at(X, Y + 1, Z)) * u;
    const c = at(X, Y, Z + 1) + (at(X + 1, Y, Z + 1) - at(X, Y, Z + 1)) * u, d = at(X, Y + 1, Z + 1) + (at(X + 1, Y + 1, Z + 1) - at(X, Y + 1, Z + 1)) * u;
    const lo = a + (b - a) * v, hi = c + (d - c) * v;
    out[o++] += (lo + (hi - lo) * s) * amp;
  }
}

/** Tileable inverted cellular noise: rounded billows. */
function cells(out: Float32Array, n: number, amp: number, rnd: () => number) {
  const g = Float32Array.from({ length: n * n * n * 3 }, rnd);
  let o = 0;
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const fx = (x / S) * n, fy = (y / S) * n, fz = (z / S) * n, cx = Math.floor(fx), cy = Math.floor(fy), cz = Math.floor(fz);
    let best = 9;
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const X = cx + i, Y = cy + j, Z = cz + k, q = (((X + n) % n) + ((Y + n) % n) * n + ((Z + n) % n) * n * n) * 3;
      const dx = X + g[q] - fx, dy = Y + g[q + 1] - fy, dz = Z + g[q + 2] - fz, d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    out[o++] += Math.max(0, 1 - Math.sqrt(best)) * amp;
  }
}

let cached: THREE.Data3DTexture | null = null;

/** Tileable volume noise. R billowy fbm, G and B independent fbm, A fine cellular detail. */
export function noise3d(): THREE.Data3DTexture {
  if (cached) return cached;
  const rnd = mulberry(4242), N = S * S * S;
  const ch = [0, 1, 2, 3].map(() => new Float32Array(N));
  value(ch[0], 4, 0.55, rnd); value(ch[0], 8, 0.28, rnd); value(ch[0], 16, 0.14, rnd); cells(ch[0], 5, 0.7, rnd);
  for (const c of [ch[1], ch[2]]) { value(c, 4, 0.6, rnd); value(c, 8, 0.3, rnd); value(c, 16, 0.15, rnd); }
  cells(ch[3], 8, 0.6, rnd); value(ch[3], 16, 0.3, rnd); value(ch[3], 32, 0.15, rnd);
  const px = new Uint8Array(N * 4);
  ch.forEach((c, k) => {
    let lo = 9, hi = -9;
    for (let i = 0; i < N; i++) { if (c[i] < lo) lo = c[i]; if (c[i] > hi) hi = c[i]; }
    for (let i = 0; i < N; i++) px[i * 4 + k] = Math.round(((c[i] - lo) / (hi - lo)) * 255);
  });
  const t = (cached = new THREE.Data3DTexture(px, S, S, S));
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
