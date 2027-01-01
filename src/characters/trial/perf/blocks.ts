/** Block compression of the relief spectator atlas. Runs in a worker or in Node. */
import type { Mip } from '../../../world/landmarks/_kit/texpack/bc';
import { resize, type Img } from '../../runtime/image';
import { encodeBlocks } from './bcfast';

/** `cutout` is albedo in BC1 with one-bit coverage. `opaque` is albedo and `grey` a linear mask, both in BC1. `data` is a linear image whose alpha is an independent channel, such as a shirt mask. */
export type AtlasKind = 'albedo' | 'cutout' | 'data' | 'opaque' | 'grey';

/** Bytes of a mip chain, one byte a texel for BC3 and half for BC1. */
export const chainBytes = (w: number, h: number, per = 1) => (w * h * per * 4) / 3;

/** Scale that fits `texels` of BC3 into `budget` bytes. */
export const fitScale = (texels: number, budget: number) => Math.min(1, Math.sqrt(budget / chainBytes(texels, 1)));

/** Size on a 4-texel grid. */
export function fitSize(w: number, h: number, k: number): [number, number] {
  if (k >= 1 && w % 4 === 0 && h % 4 === 0) return [w, h];
  const grid = (v: number) => Math.max(4, Math.floor((v * k) / 4) * 4);
  return [grid(w), grid(h)];
}

const LIN = new Float32Array(256), SRGB = new Uint8Array(4096);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
for (let i = 0; i < 4096; i++) { const c = i / 4095; SRGB[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); }

function halve({ w, h, data: s }: Img, srgb: boolean, cover = false): Img {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * 4);
  const step = w > 1 ? 4 : 0, q = 4095 / 4;
  let o = 0;
  for (let y = 0; y < H; y++) {
    const r0 = Math.min(h - 1, y * 2) * w * 4, r1 = Math.min(h - 1, y * 2 + 1) * w * 4;
    for (let x = 0; x < W; x++, o += 4) {
      const a = r0 + x * 8, b = a + step, c = r1 + x * 8, d = c + step;
      const aa = s[a + 3]!, ab = s[b + 3]!, ac = s[c + 3]!, ad = s[d + 3]!, sum = aa + ab + ac + ad;
      out[o + 3] = (sum + 2) >> 2;
      if (!srgb || (cover && sum === 0)) {
        // Texels with no coverage are never shown in a cut-out.
        out[o] = (s[a]! + s[b]! + s[c]! + s[d]! + 2) >> 2;
        out[o + 1] = (s[a + 1]! + s[b + 1]! + s[c + 1]! + s[d + 1]! + 2) >> 2;
        out[o + 2] = (s[a + 2]! + s[b + 2]! + s[c + 2]! + s[d + 2]! + 2) >> 2;
      } else if (cover && (aa !== ab || aa !== ac || aa !== ad)) {
        // Colour follows coverage, so edges keep the figure's own colour.
        const k = 4095 / (sum + 4), wa = (aa + 1) * k, wb = (ab + 1) * k, wc = (ac + 1) * k, wd = (ad + 1) * k;
        for (let j = 0; j < 3; j++) out[o + j] = SRGB[Math.min(4095, (LIN[s[a + j]!]! * wa + LIN[s[b + j]!]! * wb + LIN[s[c + j]!]! * wc + LIN[s[d + j]!]! * wd + 0.5) | 0)]!;
      } else {
        for (let j = 0; j < 3; j++) out[o + j] = SRGB[Math.min(4095, ((LIN[s[a + j]!]! + LIN[s[b + j]!]! + LIN[s[c + j]!]! + LIN[s[d + j]!]!) * q + 0.5) | 0)]!;
      }
    }
  }
  return { w: W, h: H, data: out };
}

/**
 * BC1 with one-bit coverage. Texels under `cut` are transparent and decode to black,
 * so the filtered result is premultiplied. Opaque blocks keep the four-colour encoding.
 */
export const encodeCutout = (px: Uint8Array, w: number, h: number, cut = 128) => encodeBlocks(px, w, h, 'cutout', cut);

/** Full mip chain: BC1 for `cutout`, `opaque` and `grey`, BC3 otherwise. */
export function packAtlas(img: Img, kind: AtlasKind, scale = 1): Mip[] {
  const [w, h] = fitSize(img.w, img.h, scale);
  let L = resize(img, w, h), level = 0;
  const mips: Mip[] = [];
  for (;;) {
    // Lower thresholds in the smaller mips keep thin limbs, as the shader's own threshold does.
    // Relief colour is fitted independently of its mask.
    const data = kind === 'opaque' || kind === 'grey' ? encodeBlocks(L.data, L.w, L.h, 'opaque') : kind === 'data' ? encodeBlocks(L.data, L.w, L.h, 'data') : kind === 'cutout' ? encodeCutout(L.data, L.w, L.h, Math.round(255 * (0.5 - 0.06 * Math.min(4, level)))) : encodeBlocks(L.data, L.w, L.h, 'weighted');
    mips.push({ data, width: L.w, height: L.h });
    if (L.w === 1 && L.h === 1) break;
    L = halve(L, kind !== 'data' && kind !== 'grey', kind === 'cutout'); level++;
  }
  return mips;
}

/**
 * Both atlases within `budget`. Albedo moves from BC3 to BC1 with one-bit coverage before any
 * resolution is given up; relief, which is smoother, shrinks first.
 */
export function planAtlases(albedo: number, relief: number, budget: number, bc: boolean): { cutout: boolean; a: number; r: number } {
  if (!bc) { const k = fitScale((albedo + relief) * 4, budget); return { cutout: false, a: k, r: k }; }
  if (chainBytes(albedo + relief, 1) <= budget) return { cutout: false, a: 1, r: 1 };
  const cut = chainBytes(albedo, 1, 0.5), rel = chainBytes(relief, 1);
  // Relief keeps at least half its texels while albedo is scaled with it.
  const rShare = Math.min(1, Math.max(0.5, (budget - cut) / rel));
  const aShare = Math.min(1, (budget - rel * rShare) / cut);
  if (aShare < 1) { const k = Math.sqrt(budget / (cut + rel * 0.5)); return { cutout: true, a: Math.min(1, k), r: Math.min(1, k * Math.SQRT1_2) }; }
  return { cutout: true, a: 1, r: Math.sqrt(rShare) };
}
