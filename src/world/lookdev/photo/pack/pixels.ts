// Mip chains and block compression for photo textures. Runs in a worker or in Node.
import { encodeLevel, type Mip } from '../../../landmarks/_kit/texpack/bc';
import type { Codec, TexKind } from './format';

export type { Mip };
export interface Img { w: number; h: number; data: Uint8Array }

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const SRGB = Uint8Array.from({ length: 4096 }, (_, i) => { const c = i / 4095; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); });

export function hasAlpha(d: Uint8Array) { for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) return true; return false; }

/** Halve an image. Colour averages in linear light and follows coverage, so cut-out edges keep their colour. */
export function halve({ w, h, data: s }: Img, kind: TexKind, alpha: boolean): Img {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * 4), dx = w > 1 ? 4 : 0;
  for (let y = 0, o = 0; y < H; y++) {
    const r0 = Math.min(h - 1, y * 2) * w * 4, r1 = Math.min(h - 1, y * 2 + 1) * w * 4;
    for (let x = 0; x < W; x++, o += 4) {
      const a = r0 + x * 8, b = a + dx, c = r1 + x * 8, d = c + dx;
      const A = s[a + 3]!, B = s[b + 3]!, C = s[c + 3]!, D = s[d + 3]!, sum = A + B + C + D;
      out[o + 3] = (sum + 2) >> 2;
      if (kind === 'color') {
        if (alpha && sum > 0 && sum < 1020) {
          const k = 4095 / sum;
          for (let j = 0; j < 3; j++) out[o + j] = SRGB[Math.min(4095, ((LIN[s[a + j]!]! * A + LIN[s[b + j]!]! * B + LIN[s[c + j]!]! * C + LIN[s[d + j]!]! * D) * k + 0.5) | 0)]!;
        } else for (let j = 0; j < 3; j++) out[o + j] = SRGB[((LIN[s[a + j]!]! + LIN[s[b + j]!]! + LIN[s[c + j]!]! + LIN[s[d + j]!]!) * 1023.75 + 0.5) | 0]!;
      } else {
        for (let j = 0; j < 3; j++) out[o + j] = (s[a + j]! + s[b + j]! + s[c + j]! + s[d + j]! + 2) >> 2;
        if (kind === 'normal') {
          const nx = out[o]! / 127.5 - 1, ny = out[o + 1]! / 127.5 - 1, nz = out[o + 2]! / 127.5 - 1, l = 127.5 / (Math.hypot(nx, ny, nz) || 1);
          out[o] = Math.round(nx * l + 127.5); out[o + 1] = Math.round(ny * l + 127.5); out[o + 2] = Math.round(nz * l + 127.5);
        }
      }
    }
  }
  return { w: W, h: H, data: out };
}

/** Bilinear resample to any size. */
export function resample(src: Img, w: number, h: number, kind: TexKind = 'color'): Img {
  if (src.w === w && src.h === h) return src;
  const alpha = hasAlpha(src.data);
  while (src.w >= w * 2 && src.h >= h * 2) src = halve(src, kind, alpha);
  if (src.w === w && src.h === h) return src;
  const out = new Uint8Array(w * h * 4), s = src.data;
  for (let y = 0, o = 0; y < h; y++) {
    const fy = Math.min(src.h - 1, Math.max(0, ((y + 0.5) * src.h) / h - 0.5)), y0 = fy | 0, ty = fy - y0, y1 = Math.min(src.h - 1, y0 + 1);
    for (let x = 0; x < w; x++) {
      const fx = Math.min(src.w - 1, Math.max(0, ((x + 0.5) * src.w) / w - 0.5)), x0 = fx | 0, tx = fx - x0, x1 = Math.min(src.w - 1, x0 + 1);
      const a = (y0 * src.w + x0) * 4, b = (y0 * src.w + x1) * 4, c = (y1 * src.w + x0) * 4, d = (y1 * src.w + x1) * 4;
      for (let k = 0; k < 4; k++) out[o++] = ((s[a + k]! * (1 - tx) + s[b + k]! * tx) * (1 - ty) + (s[c + k]! * (1 - tx) + s[d + k]! * tx) * ty + 0.5) | 0;
    }
  }
  return { w, h, data: out };
}

/** Nearest size whose sides stay multiples of four down to `levels - 1`. */
export function blockSize(w: number, h: number, levels = 3, max = 4096): [number, number] {
  const k = Math.min(1, max / Math.max(w, h)), g = 4 << (levels - 1);
  const fit = (v: number) => Math.min(Math.floor(max / g) * g, Math.max(g, Math.round((v * k) / g) * g));
  return [fit(w), fit(h)];
}

export interface EncodeJob { kind: TexKind; codec: Codec; /** Halvings to drop first. */ skip?: number }

/** A mip chain in `codec`. RGBA returns only the top level; the GPU makes the rest. */
export function encode(img: Img, j: EncodeJob): Mip[] {
  const alpha = j.codec === 'bc3' || (j.codec === 'rgba' && hasAlpha(img.data));
  for (let i = 0; i < (j.skip ?? 0) && img.w > 1 && img.h > 1; i++) img = halve(img, j.kind, alpha);
  if (j.codec === 'rgba') return [{ data: img.data, width: img.w, height: img.h }];
  if (img.w % 4 || img.h % 4) img = resample(img, ...blockSize(img.w, img.h, 1, 8192), j.kind);
  const mips: Mip[] = [];
  for (;;) {
    mips.push({ data: encodeLevel(img.data, img.w, img.h, alpha), width: img.w, height: img.h });
    if (img.w === 1 && img.h === 1) return mips;
    img = halve(img, j.kind, alpha);
  }
}
