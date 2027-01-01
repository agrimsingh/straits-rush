/** Small tiling noise for road film, plastic grain and the foliage seen in reflections. */
export const GRAIN = 128;

const rnd = (x: number, y: number, s: number) => {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(s + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function value(u: number, v: number, n: number, s: number) {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y);
  let fx = x - i, fy = y - j;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const i1 = (i + 1) % n, j1 = (j + 1) % n;
  const a = rnd(i, j, s), b = rnd(i1, j, s), c = rnd(i, j1, s), d = rnd(i1, j1, s);
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}

/** R broad clouds, G medium mottling, B fine grain, A a second broad field. */
export function grainTexels() {
  const out = new Uint8Array(GRAIN * GRAIN * 4), ch = new Float32Array(GRAIN * GRAIN);
  const fields: [number[], number][] = [[[4, 8, 16, 32], 1], [[8, 16, 32, 64], 11], [[32, 64], 21], [[3, 6, 12, 24], 31]];
  fields.forEach(([oct, s], c) => {
    let lo = 1e9, hi = -1e9;
    for (let y = 0; y < GRAIN; y++) for (let x = 0; x < GRAIN; x++) {
      let v = 0, w = 1;
      oct.forEach((n, k) => { v += value(x / GRAIN, y / GRAIN, n, s + k) * w; w *= 0.55; });
      ch[y * GRAIN + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    for (let i = 0; i < ch.length; i++) out[i * 4 + c] = Math.round(((ch[i] - lo) / (hi - lo)) * 255);
  });
  return out;
}
