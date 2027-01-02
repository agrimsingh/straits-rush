// BC4, BC5 and BC7 (mode 6) block encoders for maps whose channels are not plain colour. Node-safe.
import type { Mip } from '../../../world/landmarks/_kit/texpack/bc';

export type Codec = 'bc4' | 'bc5' | 'bc7';
export const blockBytes = (c: Codec) => (c === 'bc4' ? 8 : 16);

const AIDX = [0, 2, 3, 4, 5, 6, 7, 1];
const W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
const blk = new Float32Array(64);

function gather(px: Uint8Array, w: number, h: number, bx: number, by: number) {
  for (let i = 0; i < 16; i++) {
    const s = (Math.min(h - 1, by * 4 + (i >> 2)) * w + Math.min(w - 1, bx * 4 + (i & 3))) * 4;
    blk[i * 4] = px[s]; blk[i * 4 + 1] = px[s + 1]; blk[i * 4 + 2] = px[s + 2]; blk[i * 4 + 3] = px[s + 3];
  }
}

/** One channel in eight bytes. Returns the squared error. */
function bc4(out: Uint8Array, o: number, c: number) {
  let lo = 255, hi = 0;
  for (let i = c; i < 64; i += 4) { const v = blk[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  out[o] = hi; out[o + 1] = lo;
  if (hi === lo) return 0;
  const k = 7 / (hi - lo);
  let se = 0;
  for (let half = 0; half < 2; half++) {
    let v = 0;
    for (let j = 0; j < 8; j++) {
      const x = blk[(half * 8 + j) * 4 + c], q = Math.round((hi - x) * k), d = x - (hi - q / k);
      se += d * d; v |= AIDX[q] << (j * 3);
    }
    const p = o + 2 + half * 3;
    out[p] = v & 255; out[p + 1] = (v >> 8) & 255; out[p + 2] = v >> 16;
  }
  return se;
}

const mean = new Float64Array(4), ax = new Float64Array(4), cov = new Float64Array(16), nx = new Float64Array(4);
const e0 = new Float64Array(4), e1 = new Float64Array(4), q0 = new Int32Array(4), q1 = new Int32Array(4), b0 = new Int32Array(4), b1 = new Int32Array(4);
const idx = new Uint8Array(16), best = new Uint8Array(16), pal = new Int32Array(64);

/** Quantise an endpoint to 7 bits plus a shared low bit. */
function quant(e: Float64Array, q: Int32Array, n: number) {
  let pick = 0, err = Infinity;
  for (let p = 0; p < 2; p++) {
    let s = 0;
    for (let c = 0; c < n; c++) { const v = Math.min(127, Math.max(0, Math.round((e[c] - p) / 2))) * 2 + p; s += (v - e[c]) ** 2; }
    if (s < err) { err = s; pick = p; }
  }
  for (let c = 0; c < 4; c++) q[c] = c < n ? Math.min(127, Math.max(0, Math.round((e[c] - pick) / 2))) * 2 + pick : 254 + pick;
}

function fit(n: number) {
  quant(e0, q0, n); quant(e1, q1, n);
  for (let i = 0; i < 16; i++) for (let c = 0; c < n; c++) pal[i * 4 + c] = ((64 - W4[i]) * q0[c] + W4[i] * q1[c] + 32) >> 6;
  let dd = 0;
  for (let c = 0; c < n; c++) dd += (q1[c] - q0[c]) ** 2;
  const k = dd ? 15 / dd : 0;
  let se = 0;
  for (let i = 0; i < 64; i += 4) {
    let t = 0;
    for (let c = 0; c < n; c++) t += (blk[i + c] - q0[c]) * (q1[c] - q0[c]);
    let j = Math.round(t * k); j = j < 0 ? 0 : j > 15 ? 15 : j;
    idx[i >> 2] = j;
    for (let c = 0; c < n; c++) se += (blk[i + c] - pal[j * 4 + c]) ** 2;
  }
  return se;
}

const sum0 = new Float64Array(4), sum1 = new Float64Array(4);

/** BC7 mode 6: one RGBA line with 16 steps. `n` is 3 when alpha is ignored. */
function bc7(out: Uint8Array, o: number, n: number) {
  mean.fill(0); cov.fill(0);
  for (let i = 0; i < 64; i += 4) for (let c = 0; c < n; c++) mean[c] += blk[i + c] / 16;
  for (let i = 0; i < 64; i += 4) for (let a = 0; a < n; a++) { const d = blk[i + a] - mean[a]; for (let b = a; b < n; b++) cov[a * 4 + b] += d * (blk[i + b] - mean[b]); }
  let top = 0;
  for (let a = 0; a < n; a++) { for (let b = 0; b < a; b++) cov[a * 4 + b] = cov[b * 4 + a]; if (cov[a * 5] > cov[top * 5]) top = a; }
  ax.fill(0);
  for (let c = 0; c < n; c++) ax[c] = cov[top * 4 + c];
  for (let it = 0; it < 4; it++) {
    let l = 0;
    for (let a = 0; a < n; a++) { let s = 0; for (let b = 0; b < n; b++) s += cov[a * 4 + b] * ax[b]; nx[a] = s; l = Math.max(l, Math.abs(s)); }
    if (!l) break;
    for (let a = 0; a < n; a++) ax[a] = nx[a] / l;
  }
  let len = 0; for (let c = 0; c < n; c++) len += ax[c] * ax[c];
  const inv = len ? 1 / len : 0;
  let t0 = 0, t1 = 0;
  for (let i = 0; i < 64; i += 4) {
    let t = 0; for (let c = 0; c < n; c++) t += (blk[i + c] - mean[c]) * ax[c];
    t *= inv; if (t < t0) t0 = t; if (t > t1) t1 = t;
  }
  for (let c = 0; c < n; c++) { e0[c] = mean[c] + ax[c] * t0; e1[c] = mean[c] + ax[c] * t1; }
  let err = fit(n);
  b0.set(q0); b1.set(q1); best.set(idx);
  if (err > 16) {
    let aa = 0, ab = 0, bb = 0; sum0.fill(0); sum1.fill(0);
    for (let i = 0; i < 16; i++) {
      const w = W4[best[i]] / 64, v = 1 - w;
      aa += v * v; ab += v * w; bb += w * w;
      for (let c = 0; c < n; c++) { sum0[c] += v * blk[i * 4 + c]; sum1[c] += w * blk[i * 4 + c]; }
    }
    const det = aa * bb - ab * ab;
    if (det > 1e-3) {
      for (let c = 0; c < n; c++) { e0[c] = (sum0[c] * bb - sum1[c] * ab) / det; e1[c] = (sum1[c] * aa - sum0[c] * ab) / det; }
      const e = fit(n);
      if (e < err) { err = e; b0.set(q0); b1.set(q1); best.set(idx); }
    }
  }
  let A = b0, B = b1, flip = 0;
  if (best[0] > 7) { A = b1; B = b0; flip = 15; }
  // 7 mode bits, eight 7-bit endpoints, two low bits, then 63 index bits.
  let lo = 0x40, mid = 0, bit = 7;
  const put = (v: number, k: number) => {
    if (bit < 32) { lo |= v << bit; if (bit + k > 32) mid |= v >>> (32 - bit); } else mid |= v << (bit - 32);
    bit += k;
  };
  for (let c = 0; c < 4; c++) { put(A[c] >> 1, 7); put(B[c] >> 1, 7); }
  put(A[0] & 1, 1);
  let w2 = B[0] & 1, w3 = 0;
  // index bits start at bit 65
  w2 |= (best[0] ^ flip) << 1;
  for (let i = 1; i < 8; i++) { const v = best[i] ^ flip, at = i * 4; w2 |= v << at; }
  for (let i = 8; i < 16; i++) w3 |= (best[i] ^ flip) << ((i - 8) * 4);
  for (let k = 0; k < 4; k++) { out[o + k] = lo >>> (k * 8); out[o + 4 + k] = mid >>> (k * 8); out[o + 8 + k] = w2 >>> (k * 8); out[o + 12 + k] = w3 >>> (k * 8); }
  return err;
}

/** Encode one level. `err[0]` gathers squared error and `err[1]` the number of samples. */
export function encodeBlocks(c: Codec, px: Uint8Array, w: number, h: number, opaque: boolean, err?: Float64Array): Uint8Array {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), size = blockBytes(c), out = new Uint8Array(bw * bh * size);
  const n = c === 'bc4' ? 1 : c === 'bc5' ? 2 : opaque ? 3 : 4;
  let o = 0, se = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, o += size) {
    gather(px, w, h, bx, by);
    if (c === 'bc7') se += bc7(out, o, n);
    else for (let k = 0; k < n; k++) se += bc4(out, o + k * 8, k);
  }
  if (err) { err[0] += se; err[1] += bw * bh * 16 * n; }
  return out;
}

export interface CodecJob { px: Uint8Array; w: number; h: number; layers: number; srgb: boolean; minDb: number; opaque?: boolean; chain?: Uint8Array[] }

/** Whole chain in `codec`, or no mips when the top level scores under `minDb`. */
export function encodeWith(codec: Codec, j: CodecJob, halve: (px: Uint8Array, w: number, h: number, srgb: boolean) => { px: Uint8Array; w: number; h: number }) {
  const { px, w, h, layers } = j, len = w * h * 4;
  let opaque = !!j.opaque;
  if (!opaque) { opaque = true; for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) { opaque = false; break; } }
  const err = new Float64Array(2), mips: Mip[] = [];
  let cur = Array.from({ length: layers }, (_, l) => px.subarray(l * len, (l + 1) * len)), W = w, H = h, db = 99;
  for (let level = 0; ; level++) {
    const per = Math.ceil(W / 4) * Math.ceil(H / 4) * blockBytes(codec), data = new Uint8Array(per * layers);
    cur.forEach((p, l) => data.set(encodeBlocks(codec, p, W, H, opaque, level ? undefined : err), l * per));
    if (!level) {
      db = err[0] ? 10 * Math.log10(65025 / (err[0] / err[1])) : 99;
      if (db < j.minDb) return { alpha: true, mips: [] as Mip[], db, codec };
    }
    mips.push({ data, width: W, height: H });
    if (W === 1 && H === 1) break;
    if (j.chain) {
      const next = j.chain[level]; if (!next) break;
      W = Math.max(1, W >> 1); H = Math.max(1, H >> 1);
      const L = W * H * 4; cur = cur.map((_, l) => next.subarray(l * L, (l + 1) * L));
    } else {
      const next = cur.map((p) => halve(p, W, H, j.srgb));
      W = next[0].w; H = next[0].h; cur = next.map((m) => m.px);
    }
  }
  return { alpha: true, mips, db, codec };
}
