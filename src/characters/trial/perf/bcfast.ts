/**
 * BC1/BC3 block encoder for the spectator atlases, written for speed at load time.
 * Same fit as the landmarks encoder, with empty blocks skipped, one pass for data and refinement only where it pays.
 */

/** opaque: BC1. cutout: BC1 with one-bit coverage. weighted: BC3, colour fitted to coverage. data: BC3, alpha independent. */
export type BlockMode = 'opaque' | 'cutout' | 'weighted' | 'data';

const X5 = new Float64Array(32).map((_, v) => (v << 3) | (v >> 2));
const X6 = new Float64Array(64).map((_, v) => (v << 2) | (v >> 4));
const Q5 = new Int32Array(256).map((_, v) => Math.round((v * 31) / 255));
const Q6 = new Int32Array(256).map((_, v) => Math.round((v * 63) / 255) << 5);
const AIDX = Int32Array.from([0, 2, 3, 4, 5, 6, 7, 1]);
const CIDX = Int32Array.from([0, 2, 3, 1]);
const MIX = Float64Array.from([1, 2 / 3, 1 / 3, 0]);

function singles(X: Float64Array) {
  const t = new Int32Array(512);
  for (let v = 0; v < 256; v++) {
    let best = Infinity;
    const c = Math.round((v / 255) * (X.length - 1));
    for (let a = Math.max(0, c - 3); a <= Math.min(X.length - 1, c + 3); a++) for (let b = Math.max(0, c - 3); b <= Math.min(X.length - 1, c + 3); b++) {
      const e = Math.abs((2 * X[a]! + X[b]!) / 3 - v) + Math.abs(a - b) * 0.05;
      if (e < best) { best = e; t[v * 2] = a; t[v * 2 + 1] = b; }
    }
  }
  return t;
}
const S5 = singles(X5), S6 = singles(X6);

const R = new Float64Array(16), G = new Float64Array(16), B = new Float64Array(16), A = new Int32Array(16), W = new Float64Array(16);
const pick = new Int32Array(16), best = new Int32Array(16);

const q8 = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0);
const q565 = (r: number, g: number, b: number) => (Q5[q8(r)]! << 11) | Q6[q8(g)]! | Q5[q8(b)]!;

function ends(out: Uint8Array, o: number, c0: number, c1: number) {
  out[o] = c0 & 255; out[o + 1] = c0 >> 8; out[o + 2] = c1 & 255; out[o + 3] = c1 >> 8;
}

function solid(out: Uint8Array, o: number, r: number, g: number, b: number) {
  const i = q8(r) * 2, j = q8(g) * 2, k = q8(b) * 2;
  let c0 = (S5[i]! << 11) | (S6[j]! << 5) | S5[k]!, c1 = (S5[i + 1]! << 11) | (S6[j + 1]! << 5) | S5[k + 1]!, v = 0xaa;
  if (c0 < c1) { const t = c0; c0 = c1; c1 = t; v = 0xff; } else if (c0 === c1) v = 0;
  ends(out, o, c0, c1);
  out[o + 4] = out[o + 5] = out[o + 6] = out[o + 7] = v;
}

/** Assigns each texel to the nearest of four colours between c0 and c1 and returns the squared error. */
function assign(c0: number, c1: number, weighted: boolean): number {
  const r0 = X5[c0 >> 11]!, g0 = X6[(c0 >> 5) & 63]!, b0 = X5[c0 & 31]!;
  const dr = X5[c1 >> 11]! - r0, dg = X6[(c1 >> 5) & 63]! - g0, db = X5[c1 & 31]! - b0;
  const k = 3 / (dr * dr + dg * dg + db * db), sr = dr / 3, sg = dg / 3, sb = db / 3;
  const kr = dr * k, kg = dg * k, kb = db * k;
  let err = 0;
  for (let i = 0; i < 16; i++) {
    const r = R[i]! - r0, g = G[i]! - g0, b = B[i]! - b0;
    let t = (r * kr + g * kg + b * kb + 0.5) | 0;
    if (t > 3) t = 3;
    pick[i] = t;
    const er = r - sr * t, eg = g - sg * t, eb = b - sb * t, e = er * er + eg * eg + eb * eb;
    err += weighted ? e * W[i]! : e;
  }
  return err;
}

/** Below this squared error over a block, refinement gains little. */
const GOOD = 16 * 3 * 30;

/** Fits the 16 colours in R, G, B. With `weighted`, W holds each texel's say. */
function colorBlock(out: Uint8Array, o: number, weighted: boolean) {
  let mr = 0, mg = 0, mb = 0, ws = 16;
  if (weighted) {
    ws = 0;
    for (let i = 0; i < 16; i++) { const w = W[i]!; mr += R[i]! * w; mg += G[i]! * w; mb += B[i]! * w; ws += w; }
  } else for (let i = 0; i < 16; i++) { mr += R[i]!; mg += G[i]!; mb += B[i]!; }
  const inv = 1 / ws;
  mr *= inv; mg *= inv; mb *= inv;
  let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
  for (let i = 0; i < 16; i++) {
    const r = R[i]! - mr, g = G[i]! - mg, b = B[i]! - mb;
    if (weighted) { const w = W[i]!, wr = r * w, wg = g * w; rr += r * wr; rg += g * wr; rb += b * wr; gg += g * wg; gb += b * wg; bb += b * b * w; }
    else { rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b; }
  }
  if (rr + gg + bb < 12 * ws) { solid(out, o, mr, mg, mb); return; }
  let ax = rr, ay = rg, az = rb;
  if (gg > rr && gg >= bb) { ax = rg; ay = gg; az = gb; } else if (bb > rr && bb > gg) { ax = rb; ay = gb; az = bb; }
  for (let k = 0; k < 3; k++) {
    const x = rr * ax + rg * ay + rb * az, y = rg * ax + gg * ay + gb * az, z = rb * ax + gb * ay + bb * az;
    const l = 1 / (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) || 1);
    ax = x * l; ay = y * l; az = z * l;
  }
  const n = 1 / (ax * ax + ay * ay + az * az || 1), nx = ax * n, ny = ay * n, nz = az * n;
  let t0 = 0, t1 = 0;
  for (let i = 0; i < 16; i++) {
    if (weighted && W[i]! < 0.11) continue;
    const t = (R[i]! - mr) * nx + (G[i]! - mg) * ny + (B[i]! - mb) * nz;
    if (t < t0) t0 = t; else if (t > t1) t1 = t;
  }
  const ins = (t1 - t0) / 16; t0 += ins; t1 -= ins;
  let c0 = q565(mr + ax * t1, mg + ay * t1, mb + az * t1), c1 = q565(mr + ax * t0, mg + ay * t0, mb + az * t0);
  if (c0 === c1) { solid(out, o, mr, mg, mb); return; }
  if (c0 < c1) { const t = c0; c0 = c1; c1 = t; }
  const err = assign(c0, c1, weighted);
  let sel = pick;
  if (err > GOOD * (ws / 16)) {
    for (let i = 0; i < 16; i++) best[i] = pick[i]!;
    sel = best;
    let aa = 0, ab = 0, b2 = 0, ar = 0, ag = 0, abl = 0, br = 0, bg = 0, bbl = 0;
    for (let i = 0; i < 16; i++) {
      const m = MIX[best[i]!]!, w = weighted ? W[i]! : 1, a = m * w, b = w - a, r = R[i]!, g = G[i]!, bl = B[i]!;
      aa += a * m; ab += a * (1 - m); b2 += b * (1 - m);
      ar += a * r; ag += a * g; abl += a * bl; br += b * r; bg += b * g; bbl += b * bl;
    }
    const det = aa * b2 - ab * ab;
    if (Math.abs(det) >= 1e-3) {
      const f = 1 / det;
      let d0 = q565((ar * b2 - br * ab) * f, (ag * b2 - bg * ab) * f, (abl * b2 - bbl * ab) * f);
      let d1 = q565((br * aa - ar * ab) * f, (bg * aa - ag * ab) * f, (bbl * aa - abl * ab) * f);
      if (d0 < d1) { const t = d0; d0 = d1; d1 = t; }
      if (d0 !== d1 && (d0 !== c0 || d1 !== c1) && assign(d0, d1, weighted) < err) { c0 = d0; c1 = d1; sel = pick; }
    }
  }
  ends(out, o, c0, c1);
  for (let y = 0, i = 0; y < 4; y++, i += 4) out[o + 4 + y] = CIDX[sel[i]!]! | (CIDX[sel[i + 1]!]! << 2) | (CIDX[sel[i + 2]!]! << 4) | (CIDX[sel[i + 3]!]! << 6);
}

function alphaBlock(out: Uint8Array, o: number, lo: number, hi: number) {
  out[o] = hi; out[o + 1] = lo;
  if (hi === lo) return;
  const k = 7 / (hi - lo);
  for (let half = 0, i = 0, p = o + 2; half < 2; half++, p += 3) {
    let v = 0;
    for (let j = 0; j < 24; j += 3, i++) v |= AIDX[((hi - A[i]!) * k + 0.5) | 0]! << j;
    out[p] = v & 255; out[p + 1] = (v >> 8) & 255; out[p + 2] = v >> 16;
  }
}

/** A block with some texels cut away: three colours and transparency. */
function edgeBlock(out: Uint8Array, o: number, cut: number) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < 16; i++) if (A[i]! >= cut) { r += R[i]!; g += G[i]!; b += B[i]!; n++; }
  r /= n; g /= n; b /= n;
  // Hidden texels take the mean of the visible ones, so they don't pull the endpoints.
  for (let i = 0; i < 16; i++) if (A[i]! < cut) { R[i] = r; G[i] = g; B[i] = b; }
  colorBlock(out, o, false);
  let c0 = out[o]! | (out[o + 1]! << 8), c1 = out[o + 2]! | (out[o + 3]! << 8);
  if (c0 > c1) { const t = c0; c0 = c1; c1 = t; ends(out, o, c0, c1); }
  const r0 = X5[c0 >> 11]!, g0 = X6[(c0 >> 5) & 63]!, b0 = X5[c0 & 31]!;
  const dr = X5[c1 >> 11]! - r0, dg = X6[(c1 >> 5) & 63]! - g0, db = X5[c1 & 31]! - b0, q = 2 / (dr * dr + dg * dg + db * db || 1);
  for (let y = 0, i = 0; y < 4; y++) {
    let v = 0;
    for (let x = 0; x < 8; x += 2, i++) {
      let idx = 3;
      if (A[i]! >= cut) { const t = ((R[i]! - r0) * dr + (G[i]! - g0) * dg + (B[i]! - b0) * db) * q; idx = t < 0.5 ? 0 : t < 1.5 ? 2 : 1; }
      v |= idx << x;
    }
    out[o + 4 + y] = v;
  }
}

/** Encodes an RGBA image. */
export function encodeBlocks(px: Uint8Array, w: number, h: number, mode: BlockMode, cut = 128): Uint8Array {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), size = mode === 'opaque' || mode === 'cutout' ? 8 : 16, out = new Uint8Array(bw * bh * size);
  const cutout = mode === 'cutout', weighted = mode === 'weighted';
  let o = 0;
  for (let by = 0; by < bh; by++) {
    const y0 = by * 4, inside = y0 + 3 < h;
    for (let bx = 0; bx < bw; bx++, o += size) {
      const x0 = bx * 4;
      let lo = 255, hi = 0;
      if (inside && x0 + 3 < w) {
        for (let y = 0, i = 0, s = (y0 * w + x0) * 4; y < 4; y++, s += w * 4 - 16) for (let x = 0; x < 4; x++, i++, s += 4) {
          R[i] = px[s]!; G[i] = px[s + 1]!; B[i] = px[s + 2]!;
          const a = (A[i] = px[s + 3]!);
          if (a < lo) lo = a; if (a > hi) hi = a;
        }
      } else {
        for (let i = 0; i < 16; i++) {
          const s = (Math.min(h - 1, y0 + (i >> 2)) * w + Math.min(w - 1, x0 + (i & 3))) * 4;
          R[i] = px[s]!; G[i] = px[s + 1]!; B[i] = px[s + 2]!;
          const a = (A[i] = px[s + 3]!);
          if (a < lo) lo = a; if (a > hi) hi = a;
        }
      }
      if (cutout) {
        if (hi < cut) { out[o + 4] = out[o + 5] = out[o + 6] = out[o + 7] = 255; continue; }
        if (lo < cut) { edgeBlock(out, o, cut); continue; }
        colorBlock(out, o, false);
        continue;
      }
      if (size === 8) { colorBlock(out, o, false); continue; }
      alphaBlock(out, o, lo, hi);
      if (weighted && lo !== hi) {
        for (let i = 0; i < 16; i++) W[i] = A[i]! / 255 + 0.05;
        colorBlock(out, o + 8, true);
      } else colorBlock(out, o + 8, false);
    }
  }
  return out;
}
