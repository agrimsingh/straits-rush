/** BC5 block compression: each channel is fitted on its own, so unrelated data keeps its detail. Pure. */

const I8 = [0, 2, 3, 4, 5, 6, 7, 1], I6 = [0, 2, 3, 4, 5, 1];
const W8 = [0, 1, 1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7], W6 = [0, 1, 0.2, 0.4, 0.6, 0.8, 0, 0];
const v = new Float32Array(16), pal = new Float32Array(8), pick = new Uint8Array(16), best = new Uint8Array(16);
let e0 = 0, e1 = 0, err = 0;

function fit(a: number, b: number) {
  pal[0] = a; pal[1] = b;
  let sum = 0;
  if (a > b) {
    for (let i = 1; i < 7; i++) pal[i + 1] = ((7 - i) * a + i * b) / 7;
    const k = 7 / (a - b);
    for (let i = 0; i < 16; i++) {
      let t = Math.round((a - v[i]) * k); t = t < 0 ? 0 : t > 7 ? 7 : t;
      const q = (pick[i] = I8[t]), d = v[i] - pal[q]; sum += d * d;
    }
  } else {
    for (let i = 1; i < 5; i++) pal[i + 1] = ((5 - i) * a + i * b) / 5;
    pal[6] = 0; pal[7] = 255;
    const k = b > a ? 5 / (b - a) : 0;
    for (let i = 0; i < 16; i++) {
      let t = Math.round((v[i] - a) * k); t = t < 0 ? 0 : t > 5 ? 5 : t;
      let q = I6[t], d = v[i] - pal[q];
      if (v[i] < Math.abs(d)) { q = 6; d = v[i]; } else if (255 - v[i] < Math.abs(d)) { q = 7; d = v[i] - 255; }
      pick[i] = q; sum += d * d;
    }
  }
  if (sum < err) { err = sum; e0 = a; e1 = b; best.set(pick); return true; }
  return false;
}

const c8 = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : Math.round(x));

/** Least-squares endpoints for the current choice. */
function refine(rounds: number) {
  for (let r = 0; r < rounds && err > 0; r++) {
    const wide = e0 > e1, W = wide ? W8 : W6;
    let aa = 0, ab = 0, bb = 0, ax = 0, bx = 0;
    for (let i = 0; i < 16; i++) {
      const q = best[i];
      if (!wide && q > 5) continue;
      const b = W[q], a = 1 - b;
      aa += a * a; ab += a * b; bb += b * b; ax += a * v[i]; bx += b * v[i];
    }
    const det = aa * bb - ab * ab;
    if (det < 1e-4) return;
    const x = c8((ax * bb - bx * ab) / det), y = c8((bx * aa - ax * ab) / det);
    if ((x === e0 && y === e1) || (wide ? x <= y : x >= y)) return;
    if (!fit(x, y)) return;
  }
}

/** Encode the 16 values in `v` into 8 bytes. */
function block(out: Uint8Array, o: number, rounds: number) {
  let lo = 255, hi = 0, lo2 = 255, hi2 = 0;
  for (let i = 0; i < 16; i++) {
    const x = v[i];
    if (x < lo) lo = x; if (x > hi) hi = x;
    if (x > 0 && x < 255) { if (x < lo2) lo2 = x; if (x > hi2) hi2 = x; }
  }
  if (lo === hi) { out[o] = out[o + 1] = lo; return; }
  err = Infinity;
  fit(hi, lo);
  refine(rounds);
  if (err > 0 && (lo === 0 || hi === 255)) {
    if (lo2 > hi2) fit(0, 0);
    else if (lo2 < hi2 && fit(lo2, hi2)) refine(rounds);
    else if (lo2 === hi2) fit(lo2, lo2);
  }
  out[o] = e0; out[o + 1] = e1;
  for (let h = 0; h < 2; h++) {
    let bits = 0;
    for (let j = 0; j < 8; j++) bits |= best[h * 8 + j] << (j * 3);
    const p = o + 2 + h * 3;
    out[p] = bits & 255; out[p + 1] = (bits >> 8) & 255; out[p + 2] = bits >> 16;
  }
}

export interface Channel { px: Uint8Array; stride: number; at: number }

/** Compress two channels of RGBA pixels to BC5. */
export function encodePair(px: Uint8Array, w: number, h: number, c0: number, c1: number, rounds = 2): Uint8Array {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), out = new Uint8Array(bw * bh * 16), idx = new Int32Array(16);
  let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    for (let i = 0; i < 16; i++) {
      const x = bx * 4 + (i & 3), y = by * 4 + (i >> 2);
      idx[i] = ((y < h ? y : h - 1) * w + (x < w ? x : w - 1)) * 4;
    }
    for (let i = 0; i < 16; i++) v[i] = px[idx[i] + c0];
    block(out, o, rounds);
    for (let i = 0; i < 16; i++) v[i] = px[idx[i] + c1];
    block(out, o + 8, rounds);
    o += 16;
  }
  return out;
}

/** Decode one channel, for checks. */
export function decodeChannel(enc: Uint8Array, w: number, h: number, n = 1, c = 0): Uint8Array {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), out = new Uint8Array(w * h), p = new Float32Array(8);
  for (let b = 0; b < bw * bh; b++) {
    const o = (b * n + c) * 8, a = enc[o], d = enc[o + 1];
    p[0] = a; p[1] = d;
    if (a > d) for (let i = 1; i < 7; i++) p[i + 1] = ((7 - i) * a + i * d) / 7;
    else { for (let i = 1; i < 5; i++) p[i + 1] = ((5 - i) * a + i * d) / 5; p[6] = 0; p[7] = 255; }
    for (let i = 0; i < 16; i++) {
      const x = (b % bw) * 4 + (i & 3), y = Math.floor(b / bw) * 4 + (i >> 2);
      if (x >= w || y >= h) continue;
      const bit = i * 3, k = o + 2 + (bit >> 3), q = ((enc[k] | ((enc[k + 1] ?? 0) << 8)) >> (bit & 7)) & 7;
      out[y * w + x] = Math.round(p[q]);
    }
  }
  return out;
}
