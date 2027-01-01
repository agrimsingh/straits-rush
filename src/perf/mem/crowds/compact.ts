/**
 * Compact, exact copies of decoded vertices that a simplifier reads now and then.
 * Decoded values are whole numbers over a fixed scale, so storing those numbers gives back the same floats.
 */

export type Reader = (id: number, pos: Float32Array, p: number, attr: Float32Array, a: number) => void;

interface Codes { q: Uint16Array; lo: number[] }

/** Channels as 16-bit codes above each channel's lowest, or null when some value cannot be rebuilt exactly. */
function codes(src: Float32Array, stride: number, chans: number[], back: ((q: number) => number)[], scale: number[]): Codes | null {
  const n = Math.floor(src.length / stride), C = chans.length, q = new Uint16Array(n * C), lo: number[] = [];
  for (let c = 0; c < C; c++) {
    const ch = chans[c]!, f = back[c]!, k = scale[c]!;
    let min = Infinity;
    for (let i = 0; i < n; i++) min = Math.min(min, Math.round(src[i * stride + ch]! * k));
    lo.push(min);
    for (let i = 0; i < n; i++) {
      const v = src[i * stride + ch]!, e = Math.round(v * k);
      if (!(e - min <= 65535) || Math.fround(f(e)) !== v) return null;
      q[i * C + c] = e - min;
    }
  }
  return { q, lo };
}

/** Reader for fitted diners (16 floats a vertex) in 13 bytes a vertex. Null when the data is not on the expected grid. */
export function dinerReader(verts: Float32Array, size: [number, number]): Reader | null {
  const [W, H] = size, n = verts.length / 16;
  const K = codes(verts, 16, [0, 1, 2, 3, 12], [(q) => q / 1000, (q) => q / 1000, (q) => q / 1000, (q) => q / 8 / W, (q) => q / 8 / H], [1000, 1000, 1000, W * 8, H * 8]);
  if (!K) return null;
  const Q = K.q, [x0, y0, z0, u0, v0] = K.lo as [number, number, number, number, number];
  const N = new Uint8Array(n * 3), lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) lut[i] = (i - 128) / 127;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
    const v = verts[i * 16 + 4 + c]!, q = Math.round(v * 127) + 128;
    if (lut[q] !== v) return null;
    N[i * 3 + c] = q;
  }
  return (id, pos, p, attr, a) => {
    const q = id * 5, m = id * 3;
    pos[p] = (Q[q]! + x0) / 1000; pos[p + 1] = (Q[q + 1]! + y0) / 1000; pos[p + 2] = (Q[q + 2]! + z0) / 1000;
    attr[a] = lut[N[m]!]!; attr[a + 1] = lut[N[m + 1]!]!; attr[a + 2] = lut[N[m + 2]!]!;
    attr[a + 3] = Math.fround((Q[q + 3]! + u0) / 8 / W) * 4; attr[a + 4] = Math.fround((Q[q + 4]! + v0) / 8 / H) * 4;
  };
}

/** Solid spectators' vertices (11 floats each) in 16 bytes each. */
export class PackedVolume {
  private Q: Uint16Array; private N: Int8Array; private lo: number[];
  private constructor(K: Codes, N: Int8Array, private W: number, private H: number) { this.Q = K.q; this.lo = K.lo; this.N = N; }

  static of(src: Float32Array, size: [number, number]): PackedVolume | null {
    const [W, H] = size, n = src.length / 11;
    // The decoder stores the whole number as a float first, then divides.
    const a = (q: number) => Math.fround(q) / 500, b = (q: number) => Math.fround(q) / 100;
    const K = codes(src, 11, [0, 1, 2, 3, 8, 9], [a, a, a, b, (q) => Math.fround(q) / (W * 4), (q) => Math.fround(q) / (H * 4)], [500, 500, 500, 100, W * 4, H * 4]);
    if (!K) return null;
    const N = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) {
      const v = src[i * 11 + 4 + c]!, q = Math.round(v * 31);
      if (q < -128 || q > 127 || Math.fround(q / 31) !== v) return null;
      N[i * 4 + c] = q;
    }
    return new PackedVolume(K, N, W * 4, H * 4);
  }

  /** Writes vertices [v0, v0 + n) to `out` at `o`. */
  copy(out: Float32Array, o: number, v0: number, n: number) {
    const { Q, N, lo, W, H } = this, l0 = lo[0]!, l1 = lo[1]!, l2 = lo[2]!, l3 = lo[3]!, l4 = lo[4]!, l5 = lo[5]!;
    for (let i = v0, d = o, end = v0 + n; i < end; i++, d += 11) {
      const q = i * 6, m = i * 4;
      out[d] = (Q[q]! + l0) / 500; out[d + 1] = (Q[q + 1]! + l1) / 500; out[d + 2] = (Q[q + 2]! + l2) / 500; out[d + 3] = (Q[q + 3]! + l3) / 100;
      out[d + 4] = N[m]! / 31; out[d + 5] = N[m + 1]! / 31; out[d + 6] = N[m + 2]! / 31; out[d + 7] = N[m + 3]! / 31;
      out[d + 8] = (Q[q + 4]! + l4) / W; out[d + 9] = (Q[q + 5]! + l5) / H; out[d + 10] = 0;
    }
  }
}
