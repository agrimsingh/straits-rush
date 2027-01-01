// Block compression of a texture array one layer at a time. The output matches `encode` in perf/gpumem/encode.ts
// for linear (non-sRGB) arrays, without ever holding every raw layer at once. Pure, node-safe.
import { encodeLevel, type Mip } from '../../../world/landmarks/_kit/texpack/bc';
import type { Encoded } from '../../gpumem/encode';

export interface LayerRule { minDb: number; mask?: boolean; opaque?: boolean }

function halve(px: Uint8Array, w: number, h: number) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const y0 = Math.min(h - 1, y * 2) * w, y1 = Math.min(h - 1, y * 2 + 1) * w;
    for (let x = 0; x < W; x++) {
      const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1), a = (y0 + x0) * 4, b = (y0 + x1) * 4, c = (y1 + x0) * 4, d = (y1 + x1) * 4, o = (y * W + x) * 4;
      for (let k = 0; k < 4; k++) out[o + k] = (px[a + k]! + px[b + k]! + px[c + k]! + px[d + k]! + 2) >> 2;
    }
  }
  return { px: out, w: W, h: H };
}

const pal = new Float32Array(12);
function blockError(px: Uint8Array, enc: Uint8Array, w: number, h: number, alpha: boolean, mask: boolean) {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), size = alpha ? 16 : 8;
  let se = 0, n = 0;
  for (let b = 0; b < bw * bh; b += 7) {
    const o = b * size + (alpha ? 8 : 0), c0 = enc[o]! | (enc[o + 1]! << 8), c1 = enc[o + 2]! | (enc[o + 3]! << 8);
    for (let e = 0; e < 2; e++) {
      const i = e * 3, c = e ? c1 : c0, r = c >> 11, g = (c >> 5) & 63, bl = c & 31;
      pal[i] = (r << 3) | (r >> 2); pal[i + 1] = (g << 2) | (g >> 4); pal[i + 2] = (bl << 3) | (bl >> 2);
    }
    for (let k = 0; k < 3; k++) {
      if (c0 > c1 || alpha) { pal[6 + k] = (2 * pal[k]! + pal[3 + k]!) / 3; pal[9 + k] = (pal[k]! + 2 * pal[3 + k]!) / 3; }
      else { pal[6 + k] = (pal[k]! + pal[3 + k]!) / 2; pal[9 + k] = 0; }
    }
    const bx = (b % bw) * 4, by = Math.floor(b / bw) * 4;
    for (let i = 0; i < 16; i++) {
      const s = (Math.min(h - 1, by + (i >> 2)) * w + Math.min(w - 1, bx + (i & 3))) * 4;
      if (alpha && !mask && px[s + 3]! < 32) continue;
      const p = ((enc[o + 4 + (i >> 2)]! >> ((i & 3) * 2)) & 3) * 3;
      for (let k = 0; k < 3; k++) { const d = px[s + k]! - pal[p + k]!; se += d * d; }
      n += 3;
    }
  }
  return { se, n };
}

/** Collects layers in order. Arrays that may carry alpha are encoded as BC3 and refused if none did. */
export class LayerEncoder {
  private mips: Mip[] = [];
  private alpha: boolean; private mask: boolean;
  private seenAlpha = false;
  private se = 0; private n = 0; private count = 0;
  private solid: Uint8Array | null = null;

  constructor(private w: number, private h: number, private layers: number, private rule: LayerRule) {
    this.alpha = !rule.opaque; this.mask = this.alpha && !!rule.mask;
    const size = this.alpha ? 16 : 8;
    for (let W = w, H = h; ; W = Math.max(1, W >> 1), H = Math.max(1, H >> 1)) {
      this.mips.push({ data: new Uint8Array(Math.ceil(W / 4) * Math.ceil(H / 4) * size * layers), width: W, height: H });
      if (W === 1 && H === 1) break;
    }
  }

  private level(px: Uint8Array, w: number, h: number) {
    const out = encodeLevel(px, w, h, this.alpha);
    if (!this.mask) return out;
    if (!this.solid || this.solid.length < px.length) this.solid = new Uint8Array(px.length);
    const solid = this.solid.subarray(0, px.length);
    solid.set(px);
    for (let i = 3; i < solid.length; i += 4) solid[i] = 255;
    const c = encodeLevel(solid, w, h, false);
    for (let b = 0; b < c.length / 8; b++) out.set(c.subarray(b * 8, b * 8 + 8), b * 16 + 8);
    return out;
  }

  add(px: Uint8Array) {
    if (px.length !== this.w * this.h * 4 || this.count >= this.layers) throw new Error('layer mismatch');
    if (this.alpha && !this.seenAlpha) for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) { this.seenAlpha = true; break; }
    let cur = { px, w: this.w, h: this.h };
    this.mips.forEach((m, i) => {
      if (i) cur = halve(cur.px, cur.w, cur.h);
      const e = this.level(cur.px, cur.w, cur.h);
      if (!i) { const q = blockError(cur.px, e, cur.w, cur.h, this.alpha, this.mask); this.se += q.se; this.n += q.n; }
      m.data.set(e, this.count * e.length);
    });
    this.count++;
  }

  /** No mips when the result is below the rule's quality or the alpha guess was wrong. */
  finish(): Encoded {
    const db = this.se && this.n ? 10 * Math.log10(65025 / (this.se / this.n)) : 99;
    const ok = this.count === this.layers && db >= this.rule.minDb && (!this.alpha || this.seenAlpha);
    return { alpha: this.alpha, mips: ok ? this.mips : [], db };
  }
}
