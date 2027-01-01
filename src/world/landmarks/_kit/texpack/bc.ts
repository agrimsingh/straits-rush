// BC1/BC3 block compression with a full mip chain, for static colour textures.

export interface Mip { data: Uint8Array; width: number; height: number }
export interface Packed { alpha: boolean; mips: Mip[] }

const AIDX = [0, 2, 3, 4, 5, 6, 7, 1];
const CIDX = [0, 2, 3, 1];
const X5 = new Uint8Array(32).map((_, v) => (v << 3) | (v >> 2));
const X6 = new Uint8Array(64).map((_, v) => (v << 2) | (v >> 4));

/** For each 8-bit value, the endpoint pair whose 2/3 mix lands closest. */
function singles(X: Uint8Array) {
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
const S5 = singles(X5), S6 = singles(X6);

const cl = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
const q565 = (r: number, g: number, b: number) => (Math.round((cl(r) * 31) / 255) << 11) | (Math.round((cl(g) * 63) / 255) << 5) | Math.round((cl(b) * 31) / 255);
const blk = new Float32Array(64), wt = new Float32Array(16), pick = new Uint8Array(16), best = new Uint8Array(16), pal = new Float32Array(12);

function solid(out: Uint8Array, o: number, r: number, g: number, b: number) {
  r = Math.round(r) * 2; g = Math.round(g) * 2; b = Math.round(b) * 2;
  let c0 = (S5[r] << 11) | (S6[g] << 5) | S5[b], c1 = (S5[r + 1] << 11) | (S6[g + 1] << 5) | S5[b + 1], v = 0xaa;
  if (c0 < c1) { const t = c0; c0 = c1; c1 = t; v = 0xff; } else if (c0 === c1) v = 0;
  out[o] = c0 & 255; out[o + 1] = c0 >> 8; out[o + 2] = c1 & 255; out[o + 3] = c1 >> 8;
  out[o + 4] = out[o + 5] = out[o + 6] = out[o + 7] = v;
}

function assign(c0: number, c1: number) {
  pal[0] = X5[c0 >> 11]; pal[1] = X6[(c0 >> 5) & 63]; pal[2] = X5[c0 & 31];
  pal[3] = X5[c1 >> 11]; pal[4] = X6[(c1 >> 5) & 63]; pal[5] = X5[c1 & 31];
  for (let k = 0; k < 3; k++) { pal[6 + k] = (2 * pal[k] + pal[3 + k]) / 3; pal[9 + k] = (pal[k] + 2 * pal[3 + k]) / 3; }
  const dr = pal[3] - pal[0], dg = pal[4] - pal[1], db = pal[5] - pal[2], k = 3 / (dr * dr + dg * dg + db * db);
  let err = 0;
  for (let i = 0; i < 16; i++) {
    const r = blk[i * 4] - pal[0], g = blk[i * 4 + 1] - pal[1], b = blk[i * 4 + 2] - pal[2];
    let t = Math.round((r * dr + g * dg + b * db) * k);
    t = t < 0 ? 0 : t > 3 ? 3 : t;
    const p = (pick[i] = CIDX[t] as number) * 3;
    const er = blk[i * 4] - pal[p], eg = blk[i * 4 + 1] - pal[p + 1], eb = blk[i * 4 + 2] - pal[p + 2];
    err += (er * er + eg * eg + eb * eb) * wt[i];
  }
  return err;
}
const MIX = [1, 0, 2 / 3, 1 / 3];

function colorBlock(out: Uint8Array, o: number, weighted: boolean) {
  let mr = 0, mg = 0, mb = 0, ws = 0;
  for (let i = 0; i < 16; i++) {
    // Hidden texels keep a little say, so filtering at edges stays close.
    const w = (wt[i] = weighted ? blk[i * 4 + 3] / 255 + 0.05 : 1);
    mr += blk[i * 4] * w; mg += blk[i * 4 + 1] * w; mb += blk[i * 4 + 2] * w; ws += w;
  }
  mr /= ws; mg /= ws; mb /= ws;
  let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
  for (let i = 0; i < 16; i++) {
    const w = wt[i], r = blk[i * 4] - mr, g = blk[i * 4 + 1] - mg, b = blk[i * 4 + 2] - mb;
    rr += r * r * w; rg += r * g * w; rb += r * b * w; gg += g * g * w; gb += g * b * w; bb += b * b * w;
  }
  if (rr + gg + bb < 12 * ws) { solid(out, o, mr, mg, mb); return; }
  let ax = rr, ay = rg, az = rb;
  if (gg > rr && gg >= bb) { ax = rg; ay = gg; az = gb; } else if (bb > rr && bb > gg) { ax = rb; ay = gb; az = bb; }
  for (let k = 0; k < 4; k++) {
    const x = rr * ax + rg * ay + rb * az, y = rg * ax + gg * ay + gb * az, z = rb * ax + gb * ay + bb * az;
    const l = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) || 1;
    ax = x / l; ay = y / l; az = z / l;
  }
  const n = 1 / (ax * ax + ay * ay + az * az || 1);
  let t0 = 0, t1 = 0;
  for (let i = 0; i < 64; i += 4) {
    if (weighted && blk[i + 3] < 16) continue;
    const t = ((blk[i] - mr) * ax + (blk[i + 1] - mg) * ay + (blk[i + 2] - mb) * az) * n;
    if (t < t0) t0 = t; if (t > t1) t1 = t;
  }
  const ins = (t1 - t0) / 16; t0 += ins; t1 -= ins;
  let c0 = q565(mr + ax * t1, mg + ay * t1, mb + az * t1), c1 = q565(mr + ax * t0, mg + ay * t0, mb + az * t0);
  if (c0 === c1) { solid(out, o, mr, mg, mb); return; }
  if (c0 < c1) { const t = c0; c0 = c1; c1 = t; }
  let err = assign(c0, c1);
  best.set(pick);
  for (let it = 0; it < 2 && err > 0; it++) {
    let aa = 0, ab = 0, b2 = 0, ar = 0, ag = 0, abl = 0, br = 0, bg = 0, bbl = 0;
    for (let i = 0; i < 16; i++) {
      const w = wt[i], a = MIX[best[i]] * w, b = w - MIX[best[i]] * w, r = blk[i * 4], g = blk[i * 4 + 1], bl = blk[i * 4 + 2];
      aa += a * MIX[best[i]]; ab += a * (1 - MIX[best[i]]); b2 += b * (1 - MIX[best[i]]);
      ar += a * r; ag += a * g; abl += a * bl; br += b * r; bg += b * g; bbl += b * bl;
    }
    const det = aa * b2 - ab * ab;
    if (Math.abs(det) < 1e-3) break;
    const f = 1 / det;
    let d0 = q565((ar * b2 - br * ab) * f, (ag * b2 - bg * ab) * f, (abl * b2 - bbl * ab) * f);
    let d1 = q565((br * aa - ar * ab) * f, (bg * aa - ag * ab) * f, (bbl * aa - abl * ab) * f);
    if (d0 < d1) { const t = d0; d0 = d1; d1 = t; }
    if (d0 === d1 || (d0 === c0 && d1 === c1)) break;
    const e = assign(d0, d1);
    if (e >= err) break;
    err = e; c0 = d0; c1 = d1; best.set(pick);
  }
  out[o] = c0 & 255; out[o + 1] = c0 >> 8; out[o + 2] = c1 & 255; out[o + 3] = c1 >> 8;
  for (let y = 0; y < 4; y++) out[o + 4 + y] = best[y * 4] | (best[y * 4 + 1] << 2) | (best[y * 4 + 2] << 4) | (best[y * 4 + 3] << 6);
}

function alphaBlock(out: Uint8Array, o: number) {
  let lo = 255, hi = 0;
  for (let i = 3; i < 64; i += 4) { const v = blk[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  out[o] = hi; out[o + 1] = lo;
  if (hi === lo) return;
  const k = 7 / (hi - lo);
  for (let half = 0; half < 2; half++) {
    let v = 0;
    for (let j = 0; j < 8; j++) v |= AIDX[Math.round((hi - blk[(half * 8 + j) * 4 + 3]) * k)] << (j * 3);
    const p = o + 2 + half * 3;
    out[p] = v & 255; out[p + 1] = (v >> 8) & 255; out[p + 2] = v >> 16;
  }
}

export function encodeLevel(px: Uint8Array | Uint8ClampedArray, w: number, h: number, alpha: boolean): Uint8Array {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), size = alpha ? 16 : 8, out = new Uint8Array(bw * bh * size);
  let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, o += size) {
    let same = bx > 0, flat = true, mixed = false;
    const s0 = (by * 4 * w + bx * 4) * 4;
    for (let y = 0; y < 4; y++) {
      const row = Math.min(h - 1, by * 4 + y) * w;
      for (let x = 0; x < 4; x++) {
        const s = (row + Math.min(w - 1, bx * 4 + x)) * 4, d = (y * 4 + x) * 4;
        const r = px[s], g = px[s + 1], b = px[s + 2], a = px[s + 3];
        if (same && (blk[d] !== r || blk[d + 1] !== g || blk[d + 2] !== b || blk[d + 3] !== a)) same = false;
        if (flat && (r !== px[s0] || g !== px[s0 + 1] || b !== px[s0 + 2])) flat = false;
        if (a !== px[s0 + 3]) mixed = true;
        blk[d] = r; blk[d + 1] = g; blk[d + 2] = b; blk[d + 3] = a;
      }
    }
    if (same) { out.copyWithin(o, o - size, o); continue; }
    if (alpha) alphaBlock(out, o);
    const c = alpha ? o + 8 : o;
    if (flat) solid(out, c, blk[0], blk[1], blk[2]);
    else colorBlock(out, c, alpha && mixed);
  }
  return out;
}

const LIN = new Float32Array(256), SRGB = new Uint8Array(4096);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
for (let i = 0; i < 4096; i++) { const c = i / 4095; SRGB[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); }

function halve(px: Uint8Array | Uint8ClampedArray, w: number, h: number, srgb: boolean) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1), y0 = Math.min(h - 1, y * 2) * w, y1 = Math.min(h - 1, y * 2 + 1) * w;
    const a = (y0 + x0) * 4, b = (y0 + x1) * 4, c = (y1 + x0) * 4, d = (y1 + x1) * 4, o = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) out[o + k] = srgb ? SRGB[Math.round(((LIN[px[a + k]] + LIN[px[b + k]] + LIN[px[c + k]] + LIN[px[d + k]]) / 4) * 4095)] : (px[a + k] + px[b + k] + px[c + k] + px[d + k] + 2) >> 2;
    out[o + 3] = (px[a + 3] + px[b + 3] + px[c + 3] + px[d + 3] + 2) >> 2;
  }
  return { px: out, w: W, h: H };
}

/** Compress RGBA pixels, in upload order, into BC1 when opaque and BC3 otherwise. */
export function compress(px: Uint8Array | Uint8ClampedArray, w: number, h: number, srgb: boolean): Packed {
  let alpha = false;
  for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) { alpha = true; break; }
  const mips: Mip[] = [];
  for (;;) {
    mips.push({ data: encodeLevel(px, w, h, alpha), width: w, height: h });
    if (w === 1 && h === 1) break;
    ({ px, w, h } = halve(px, w, h, srgb));
  }
  return { alpha, mips };
}
