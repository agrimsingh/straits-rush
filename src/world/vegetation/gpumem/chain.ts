/** Mip chains and packing of data atlases. Pure, so it runs in a worker. */
import type { Img } from '../runtime/mips';
import { encodePair } from './bc4';

export interface Level { data: Uint8Array; width: number; height: number }

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const SRGB = Uint8Array.from({ length: 16384 }, (_, i) => { const c = i / 16383; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); });

/** The next mip level, averaged the way the GPU does. */
export function halve({ w, h, data: s }: Img, srgb = false): Img {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), d = new Uint8Array(W * H * 4);
  const dx = w > 1 ? 4 : 0, dy = h > 1 ? w * 4 : 0;
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const a = (y * 2 * w + x * 2) * 4, b = a + dx, c = a + dy, e = c + dx;
    // Halves round up and down in turn, so the chain does not brighten level by level.
    const r = 1 + ((x ^ y) & 1);
    if (srgb) for (let k = 0; k < 3; k++) d[o + k] = SRGB[Math.round((LIN[s[a + k]] + LIN[s[b + k]] + LIN[s[c + k]] + LIN[s[e + k]]) * 4095.75)];
    else for (let k = 0; k < 3; k++) d[o + k] = (s[a + k] + s[b + k] + s[c + k] + s[e + k] + r) >> 2;
    d[o + 3] = (s[a + 3] + s[b + 3] + s[c + 3] + s[e + 3] + r) >> 2;
  }
  return { w: W, h: H, data: d };
}

export function plainChain(img: Img, srgb = false): Img[] {
  const out = [img];
  while (img.w > 1 || img.h > 1) out.push((img = halve(img, srgb)));
  return out;
}

/** Two channels of every level as BC5. */
export const packPair = (chain: Img[], c0: number, c1: number): Level[] => chain.map(({ w, h, data }) => ({ data: encodePair(data, w, h, c0, c1), width: w, height: h }));
