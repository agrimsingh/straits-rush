// Shrinks decoded textures and block-compresses them. Runs in a worker; node-safe.
import { encodeLevel } from '../../landmarks/_kit/texpack/bc';

export type TexKind = 'color' | 'data' | 'normal';
export type Codec = 'bc1' | 'bc5' | 'raw';
export interface Mip { data: Uint8Array; width: number; height: number }
export interface PackJob {
  kind: TexKind; codec: Codec;
  /** Longest side kept. */
  max: number;
  /** Encoded image, or RGBA pixels in upload order. */
  file?: ArrayBuffer; type?: string; px?: Uint8Array; w?: number; h?: number;
  /** Square layers stacked in `px`. */
  layers?: number;
}

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const SRGB = Uint8Array.from({ length: 4096 }, (_, i) => { const c = i / 4095; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); });

/** Halve opaque RGBA pixels; colour is averaged in linear light. */
export function halve(px: Uint8Array, w: number, h: number, srgb: boolean) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const y0 = Math.min(h - 1, y * 2) * w, y1 = Math.min(h - 1, y * 2 + 1) * w;
    for (let x = 0; x < W; x++) {
      const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1), a = (y0 + x0) * 4, b = (y0 + x1) * 4, c = (y1 + x0) * 4, d = (y1 + x1) * 4, o = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) out[o + k] = srgb ? SRGB[Math.round((LIN[px[a + k]] + LIN[px[b + k]] + LIN[px[c + k]] + LIN[px[d + k]]) * 1023.75)] : (px[a + k] + px[b + k] + px[c + k] + px[d + k] + 2) >> 2;
      out[o + 3] = 255;
    }
  }
  return { px: out, w: W, h: H };
}

const IDX = [0, 2, 3, 4, 5, 6, 7, 1], blk = new Uint8Array(16);

/** BC5: red and green, each in its own BC4 block. */
export function encodeBC5(px: Uint8Array, w: number, h: number): Uint8Array {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), out = new Uint8Array(bw * bh * 16);
  let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) for (let c = 0; c < 2; c++, o += 8) {
    let lo = 255, hi = 0;
    for (let i = 0; i < 16; i++) {
      const v = (blk[i] = px[(Math.min(h - 1, by * 4 + (i >> 2)) * w + Math.min(w - 1, bx * 4 + (i & 3))) * 4 + c]);
      if (v < lo) lo = v; if (v > hi) hi = v;
    }
    out[o] = hi; out[o + 1] = lo;
    if (hi === lo) continue;
    const k = 7 / (hi - lo);
    for (let half = 0; half < 2; half++) {
      let v = 0;
      for (let j = 0; j < 8; j++) v |= IDX[Math.round((hi - blk[half * 8 + j]) * k)] << (j * 3);
      const p = o + 2 + half * 3;
      out[p] = v & 255; out[p + 1] = (v >> 8) & 255; out[p + 2] = v >> 16;
    }
  }
  return out;
}

function chain(px: Uint8Array, w: number, h: number, j: PackJob): Mip[] {
  const srgb = j.kind === 'color';
  while (Math.max(w, h) > j.max && w > 1 && h > 1) ({ px, w, h } = halve(px, w, h, srgb));
  if (j.codec === 'raw') return [{ data: px, width: w, height: h }];
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  const mips: Mip[] = [];
  for (;;) {
    mips.push({ data: j.codec === 'bc5' ? encodeBC5(px, w, h) : encodeLevel(px, w, h, false), width: w, height: h });
    if (w === 1 && h === 1) return mips;
    ({ px, w, h } = halve(px, w, h, srgb));
  }
}

export function pack(px: Uint8Array, w: number, h: number, j: PackJob): Mip[] {
  const n = j.layers ?? 1;
  if (n === 1) return chain(px, w, h, j);
  const size = w * h * 4, out: Mip[] = [];
  for (let l = 0; l < n; l++) chain(px.subarray(l * size, (l + 1) * size), w, h, j).forEach((m, i) => {
    const len = m.data.length;
    (out[i] ??= { data: new Uint8Array(len * n), width: m.width, height: m.height }).data.set(m.data, l * len);
  });
  return out;
}
