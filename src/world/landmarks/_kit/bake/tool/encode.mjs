// BC3 encoder for lightmaps in the split layout: A = intensity, G = occlusion, R and B = chromaticity.
// Intensity in the 8-bit alpha block keeps dim gradients smooth and free of hue shifts.

const X5 = Array.from({ length: 32 }, (_, i) => (i << 3) | (i >> 2));
const X6 = Array.from({ length: 64 }, (_, i) => (i << 2) | (i >> 4));
// For each 8-bit value, the endpoint pair whose 2/3 mix lands closest.
function single(X) {
  const t = new Uint8Array(512);
  for (let v = 0; v < 256; v++) {
    let best = Infinity;
    const c = Math.round((v / 255) * (X.length - 1));
    for (let a = Math.max(0, c - 3); a <= Math.min(X.length - 1, c + 3); a++) for (let b = Math.max(0, c - 3); b <= Math.min(X.length - 1, c + 3); b++) {
      const e = Math.abs((2 * X[a] + X[b]) / 3 - v) + Math.abs(a - b) * 0.05;
      if (e < best) { best = e; t[v * 2] = a; t[v * 2 + 1] = b; }
    }
  }
  return t;
}
const S5 = single(X5), S6 = single(X6);
const W = [0.6, 1.6, 0.6]; // occlusion carries the detail in the colour block
const pal = new Float32Array(12), idx = new Uint8Array(8), pick = new Uint8Array(16);

function palette(c0, c1) {
  pal[0] = X5[c0 >> 11]; pal[1] = X6[(c0 >> 5) & 63]; pal[2] = X5[c0 & 31];
  pal[3] = X5[c1 >> 11]; pal[4] = X6[(c1 >> 5) & 63]; pal[5] = X5[c1 & 31];
  for (let k = 0; k < 3; k++) { pal[6 + k] = (2 * pal[k] + pal[3 + k]) / 3; pal[9 + k] = (pal[k] + 2 * pal[3 + k]) / 3; }
}
function assign(blk) {
  let err = 0;
  for (let i = 0; i < 16; i++) {
    let best = 0, bd = Infinity;
    for (let p = 0; p < 4; p++) {
      const r = pal[p * 3] - blk[i * 4], g = pal[p * 3 + 1] - blk[i * 4 + 1], b = pal[p * 3 + 2] - blk[i * 4 + 2];
      const d = r * r * W[0] + g * g * W[1] + b * b * W[2];
      if (d < bd) { bd = d; best = p; }
    }
    pick[i] = best; err += bd;
  }
  return err;
}
const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const q = (r, g, b) => (Math.round((cl(r) * 31) / 255) << 11) | (Math.round((cl(g) * 63) / 255) << 5) | Math.round((cl(b) * 31) / 255);
const MIX = [1, 0, 2 / 3, 1 / 3];

function colorBlock(blk, out, o) {
  const m = [0, 0, 0], lo = [255, 255, 255], hi = [0, 0, 0];
  for (let i = 0; i < 64; i += 4) for (let k = 0; k < 3; k++) { const v = blk[i + k]; m[k] += v / 16; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  let c0, c1;
  if (hi[0] - lo[0] < 8 && hi[1] - lo[1] < 6 && hi[2] - lo[2] < 8) {
    const r = Math.round(m[0]) * 2, g = Math.round(m[1]) * 2, b = Math.round(m[2]) * 2;
    c0 = (S5[r] << 11) | (S6[g] << 5) | S5[b]; c1 = (S5[r + 1] << 11) | (S6[g + 1] << 5) | S5[b + 1];
    pick.fill(2);
  } else {
    let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
    for (let i = 0; i < 64; i += 4) { const r = (blk[i] - m[0]) * W[0], g = (blk[i + 1] - m[1]) * W[1], b = (blk[i + 2] - m[2]) * W[2]; rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b; }
    let a = [rr + 1e-3, gg + 1e-3, bb + 1e-3];
    for (let k = 0; k < 6; k++) {
      const x = rr * a[0] + rg * a[1] + rb * a[2], y = rg * a[0] + gg * a[1] + gb * a[2], z = rb * a[0] + gb * a[1] + bb * a[2], l = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) || 1;
      a = [x / l, y / l, z / l];
    }
    a = a.map((v, k) => v / W[k]);
    const len2 = a[0] ** 2 + a[1] ** 2 + a[2] ** 2 || 1;
    let t0 = Infinity, t1 = -Infinity;
    for (let i = 0; i < 64; i += 4) { const t = ((blk[i] - m[0]) * a[0] + (blk[i + 1] - m[1]) * a[1] + (blk[i + 2] - m[2]) * a[2]) / len2; if (t < t0) t0 = t; if (t > t1) t1 = t; }
    const ins = (t1 - t0) / 16; t0 += ins; t1 -= ins;
    c0 = q(m[0] + a[0] * t1, m[1] + a[1] * t1, m[2] + a[2] * t1); c1 = q(m[0] + a[0] * t0, m[1] + a[1] * t0, m[2] + a[2] * t0);
    palette(c0, c1);
    let err = assign(blk);
    for (let it = 0; it < 2; it++) {
      let aa = 0, ab = 0, bb2 = 0; const A = [0, 0, 0], B = [0, 0, 0];
      for (let i = 0; i < 16; i++) {
        const s = MIX[pick[i]], t = 1 - s; aa += s * s; ab += s * t; bb2 += t * t;
        for (let k = 0; k < 3; k++) { A[k] += s * blk[i * 4 + k]; B[k] += t * blk[i * 4 + k]; }
      }
      const det = aa * bb2 - ab * ab;
      if (Math.abs(det) < 1e-4) break;
      const e0 = A.map((v, k) => (v * bb2 - B[k] * ab) / det), e1 = B.map((v, k) => (v * aa - A[k] * ab) / det);
      const n0 = q(...e0), n1 = q(...e1);
      palette(n0, n1);
      const e = assign(blk);
      if (e >= err) { palette(c0, c1); assign(blk); break; }
      err = e; c0 = n0; c1 = n1;
    }
  }
  out[o] = c0 & 255; out[o + 1] = c0 >> 8; out[o + 2] = c1 & 255; out[o + 3] = c1 >> 8;
  for (let y = 0; y < 4; y++) out[o + 4 + y] = pick[y * 4] | (pick[y * 4 + 1] << 2) | (pick[y * 4 + 2] << 4) | (pick[y * 4 + 3] << 6);
}

function alphaBlock(blk, out, o) {
  let lo = 255, hi = 0;
  for (let i = 3; i < 64; i += 4) { const v = Math.round(blk[i]); if (v < lo) lo = v; if (v > hi) hi = v; }
  if (hi - lo <= 2 && hi > lo) { let s = 0; for (let i = 3; i < 64; i += 4) s += blk[i]; lo = hi = Math.round(s / 16); }
  out.fill(0, o, o + 8); out[o] = hi; out[o + 1] = lo;
  if (hi === lo) return;
  idx[0] = 0; idx[7] = 1; for (let i = 1; i < 7; i++) idx[i] = i + 1;
  for (let i = 0; i < 16; i++) {
    const t = Math.round(((hi - blk[i * 4 + 3]) * 7) / (hi - lo)), bit = i * 3, p = o + 2 + (bit >> 3), v = idx[t] << (bit & 7);
    out[p] |= v & 255; if (v > 255) out[p + 1] |= v >> 8;
  }
}

/** `data` holds 0..255 values, four per texel. */
export function encodeLightmap(data, w, h) {
  const out = new Uint8Array((w / 4) * (h / 4) * 16), blk = new Float32Array(64);
  let o = 0;
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4) {
    for (let i = 0; i < 16; i++) { const s = ((by + (i >> 2)) * w + bx + (i & 3)) * 4; blk[i * 4] = data[s]; blk[i * 4 + 1] = data[s + 1]; blk[i * 4 + 2] = data[s + 2]; blk[i * 4 + 3] = data[s + 3]; }
    alphaBlock(blk, out, o); colorBlock(blk, out, o + 8); o += 16;
  }
  return out;
}
