// Block compression of textures, with a quality check. Runs in a worker; node-safe.
import { encodeLevel } from '../../world/landmarks/_kit/texpack/bc';
import type { Mip } from '../../world/landmarks/_kit/texpack/bc';
import { encodeWith } from '../mem/gputex/codecs';
import type { Codec } from '../mem/gputex/codecs';

export interface EncodeJob {
  px: Uint8Array; w: number; h: number; layers: number; srgb: boolean; minDb: number;
  /** Alpha is a separate mask, so colour under zero alpha counts in full. */
  mask?: boolean;
  /** The shader ignores alpha. */
  opaque?: boolean;
  /** Smaller levels supplied by the owner, kept as they are. */
  chain?: Uint8Array[];
  codec?: Codec;
  /** Try BC7 when BC1 falls short. */ orBc7?: boolean;
}
/** A job as sent to the worker: raw pixels or a bitmap still to be read. */
export interface Source extends Omit<EncodeJob, 'px'> { px?: Uint8Array; image?: ImageBitmap; exact?: boolean; flip?: boolean }
export interface Encoded { alpha: boolean; mips: Mip[]; db: number; codec?: Codec }

const LIN = new Float32Array(256), SRGB = new Uint8Array(4096);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
for (let i = 0; i < 4096; i++) { const c = i / 4095; SRGB[i] = Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255); }

function halve(px: Uint8Array, w: number, h: number, srgb: boolean) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const y0 = Math.min(h - 1, y * 2) * w, y1 = Math.min(h - 1, y * 2 + 1) * w;
    for (let x = 0; x < W; x++) {
      const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1), a = (y0 + x0) * 4, b = (y0 + x1) * 4, c = (y1 + x0) * 4, d = (y1 + x1) * 4, o = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) out[o + k] = srgb ? SRGB[Math.round((LIN[px[a + k]] + LIN[px[b + k]] + LIN[px[c + k]] + LIN[px[d + k]]) * 1023.75)] : (px[a + k] + px[b + k] + px[c + k] + px[d + k] + 2) >> 2;
      out[o + 3] = (px[a + 3] + px[b + 3] + px[c + 3] + px[d + 3] + 2) >> 2;
    }
  }
  return { px: out, w: W, h: H };
}

const pal = new Float32Array(12);
/** Squared colour error over a sample of blocks. */
function blockError(px: Uint8Array, enc: Uint8Array, w: number, h: number, alpha: boolean, step = 7, mask = false) {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), size = alpha ? 16 : 8;
  let se = 0, n = 0;
  for (let b = 0; b < bw * bh; b += step) {
    const o = b * size + (alpha ? 8 : 0), c0 = enc[o] | (enc[o + 1] << 8), c1 = enc[o + 2] | (enc[o + 3] << 8);
    for (const [i, c] of [[0, c0], [3, c1]]) { const r = c >> 11, g = (c >> 5) & 63, bl = c & 31; pal[i] = (r << 3) | (r >> 2); pal[i + 1] = (g << 2) | (g >> 4); pal[i + 2] = (bl << 3) | (bl >> 2); }
    for (let k = 0; k < 3; k++) {
      if (c0 > c1 || alpha) { pal[6 + k] = (2 * pal[k] + pal[3 + k]) / 3; pal[9 + k] = (pal[k] + 2 * pal[3 + k]) / 3; }
      else { pal[6 + k] = (pal[k] + pal[3 + k]) / 2; pal[9 + k] = 0; }
    }
    const bx = (b % bw) * 4, by = Math.floor(b / bw) * 4;
    for (let i = 0; i < 16; i++) {
      const s = (Math.min(h - 1, by + (i >> 2)) * w + Math.min(w - 1, bx + (i & 3))) * 4;
      if (alpha && !mask && px[s + 3] < 32) continue;
      const p = ((enc[o + 4 + (i >> 2)] >> ((i & 3) * 2)) & 3) * 3;
      for (let k = 0; k < 3; k++) { const d = px[s + k] - pal[p + k]; se += d * d; }
      n += 3;
    }
  }
  return { se, n };
}

/** BC3 with colour fitted regardless of alpha. */
function maskedLevel(px: Uint8Array, w: number, h: number) {
  const out = encodeLevel(px, w, h, true), solid = px.slice();
  for (let i = 3; i < solid.length; i += 4) solid[i] = 255;
  const c = encodeLevel(solid, w, h, false);
  // The encoder only writes four-colour blocks, which read the same in BC3.
  for (let b = 0; b < c.length / 8; b++) out.set(c.subarray(b * 8, b * 8 + 8), b * 16 + 8);
  return out;
}

/** Returns no mips when the result falls below `minDb`. */
export function encode(j: EncodeJob): Encoded {
  if (j.codec) return encodeWith(j.codec, j, halve);
  const { px, w, h, layers, srgb } = j, len = w * h * 4;
  let alpha = false;
  if (!j.opaque) for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) { alpha = true; break; }
  const mask = alpha && !!j.mask, level = (p: Uint8Array, W: number, H: number) => (mask ? maskedLevel(p, W, H) : encodeLevel(p, W, H, alpha));
  const top: Uint8Array[] = []; let se = 0, n = 0;
  for (let l = 0; l < layers; l++) {
    const src = px.subarray(l * len, (l + 1) * len), e = level(src, w, h), q = blockError(src, e, w, h, alpha, 7, mask);
    top.push(e); se += q.se; n += q.n;
  }
  const db = se && n ? 10 * Math.log10(65025 / (se / n)) : 99;
  if (db < j.minDb) {
    if (j.orBc7 && !alpha) { const b = encodeWith('bc7', { ...j, opaque: true, minDb: Math.max(j.minDb, 38) }, halve); if (b.mips.length) return b; }
    return { alpha, mips: [], db };
  }
  const mips: Mip[] = [];
  const join = (parts: Uint8Array[], W: number, H: number) => {
    if (parts.length === 1) { mips.push({ data: parts[0], width: W, height: H }); return; }
    const out = new Uint8Array(parts[0].length * parts.length); parts.forEach((p, i) => out.set(p, i * p.length));
    mips.push({ data: out, width: W, height: H });
  };
  join(top, w, h);
  let cur = Array.from({ length: layers }, (_, l) => px.subarray(l * len, (l + 1) * len)), W = w, H = h;
  if (j.chain) {
    for (const c of j.chain) {
      W = Math.max(1, W >> 1); H = Math.max(1, H >> 1);
      const L = W * H * 4;
      join(Array.from({ length: layers }, (_, l) => level(layers > 1 ? c.subarray(l * L, (l + 1) * L) : c, W, H)), W, H);
    }
    return { alpha, mips, db };
  }
  while (W > 1 || H > 1) {
    const next = cur.map((c) => halve(c, W, H, srgb));
    W = next[0].w; H = next[0].h; cur = next.map((m) => m.px);
    join(cur.map((c) => level(c, W, H)), W, H);
  }
  return { alpha, mips, db };
}
