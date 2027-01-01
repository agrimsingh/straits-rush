/**
 * Baked light patterns for lamps seen at night. Values are stored as square roots.
 * R: scatter of a bright lamp in a lens, a hot core inside a long-tailed halo.
 * G: faint uneven rays around that core.
 * B: broken, stretched glints of a reflection on rough asphalt (tiles in both directions).
 * A: broader unevenness of the same surface.
 */
export const GLARE = 128;

const rnd = (x: number, y: number, s: number) => {
  let h = Math.imul(x + 7, 374761393) ^ Math.imul(y + 3, 668265263) ^ Math.imul(s + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function tile(u: number, v: number, nx: number, ny: number, s: number) {
  const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y);
  let fx = x - i, fy = y - j;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const i0 = i % nx, i1 = (i + 1) % nx, j0 = j % ny, j1 = (j + 1) % ny;
  const a = rnd(i0, j0, s), b = rnd(i1, j0, s), c = rnd(i0, j1, s), d = rnd(i1, j1, s);
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}
const sat = (x: number) => Math.min(1, Math.max(0, x));

export function glareTexels() {
  const N = GLARE, out = new Uint8Array(N * N * 4);
  const rays = Array.from({ length: 14 }, (_, i) => ({ a: (i + rnd(i, 1, 5) * 0.8) * (Math.PI * 2) / 14, len: 0.35 + 0.6 * rnd(i, 2, 5), k: 0.3 + 0.7 * rnd(i, 3, 5) }));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = (y + 0.5) / N, px = u * 2 - 1, py = v * 2 - 1, r = Math.hypot(px, py), o = (y * N + x) * 4;
    const edge = sat(1 - r * r) ** 2;
    // inverse-square-like falloff, as scatter in a camera lens
    const halo = (0.8 * Math.exp(-(r * r) / 0.012) + 0.18 / (1 + (r * r) / 0.02) ** 2 + 0.02 * Math.exp(-r * 4)) * edge;
    let ray = 0;
    if (r < 1) for (const q of rays) {
      const c = Math.cos(q.a), s = Math.sin(q.a), al = px * c + py * s, ac = -px * s + py * c;
      if (al > 0) ray += q.k * Math.exp(-(ac * ac) / 0.0004) * sat(1 - al / q.len) ** 2;
    }
    const g = 0.5 * tile(u, v, 8, 32, 1) + 0.3 * tile(u, v, 16, 64, 2) + 0.2 * tile(u, v, 32, 64, 3);
    const glint = sat((g - 0.3) * 2.4) ** 1.5;
    const broad = 0.6 * tile(u, v, 4, 8, 4) + 0.4 * tile(u, v, 8, 16, 6);
    out[o] = Math.round(Math.sqrt(sat(halo)) * 255);
    out[o + 1] = Math.round(Math.sqrt(sat(ray) * edge) * 255);
    out[o + 2] = Math.round(glint * 255);
    out[o + 3] = Math.round(sat((broad - 0.2) / 0.6) * 255);
  }
  return out;
}
