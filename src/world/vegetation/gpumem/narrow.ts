/** Narrower vertex and index data. Pure. */

export interface Narrow { data: Uint16Array; lo: number[]; span: number[] }

/** Store `n` components per vertex as 16-bit steps across their own range, `stride` components apart. */
export function narrow(src: ArrayLike<number>, n: number, stride = n): Narrow {
  const count = Math.floor(src.length / n), lo = new Array<number>(n).fill(Infinity), hi = new Array<number>(n).fill(-Infinity);
  for (let i = 0; i < count * n; i++) {
    const k = i % n, v = src[i];
    if (v < lo[k]) lo[k] = v;
    if (v > hi[k]) hi[k] = v;
  }
  if (!count) { lo.fill(0); hi.fill(0); }
  const span = lo.map((l, k) => Math.max(hi[k] - l, 1e-6)), data = new Uint16Array(count * stride);
  for (let i = 0; i < count; i++) for (let k = 0; k < n; k++) data[i * stride + k] = Math.round(((src[i * n + k] - lo[k]) / span[k]) * 65535);
  return { data, lo, span };
}

/** An index buffer for `vertices` vertices, 16-bit where that is enough. WebGL reserves 65535. */
export const indexArray = (vertices: number, length: number): Uint16Array | Uint32Array => (vertices < 65536 ? new Uint16Array(length) : new Uint32Array(length));
