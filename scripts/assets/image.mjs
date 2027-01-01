// Dependency-free image helpers: PNG codec, resampling, mips, BC1/BC3 and KTX2 writing.
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import * as ktx from 'three/examples/jsm/libs/ktx-parse.module.js';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export const isPng = (b) => b.length > 8 && b.subarray(0, 8).equals(SIG);

/** Decode a non-interlaced PNG to RGBA8. Returns null for interlaced files. */
export function decodePng(b) {
  let w, h, depth, ct, il, pal, trns; const idat = [];
  for (let o = 8; o + 8 <= b.length;) {
    const len = b.readUInt32BE(o), type = b.toString('latin1', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ct = d[9]; il = d[12]; }
    else if (type === 'PLTE') pal = d; else if (type === 'tRNS') trns = d; else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break;
    o += 12 + len;
  }
  if (!w || il) return null;
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct], bpp = Math.max(1, (ch * depth) >> 3), row = Math.ceil((w * ch * depth) / 8);
  const raw = inflateSync(Buffer.concat(idat)), px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], s = y * (row + 1) + 1, d = y * row;
    for (let i = 0; i < row; i++) {
      const a = i >= bpp ? px[d + i - bpp] : 0, u = y ? px[d + i - row] : 0, c = y && i >= bpp ? px[d + i - row - bpp] : 0;
      let v = raw[s + i];
      if (f === 1) v += a; else if (f === 2) v += u; else if (f === 3) v += (a + u) >> 1;
      else if (f === 4) { const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      px[d + i] = v & 255;
    }
  }
  const out = new Uint8Array(w * h * 4), maxv = (1 << depth) - 1;
  const sample = (d, i) => depth === 8 ? px[d + i] : depth === 16 ? px.readUInt16BE(d + i * 2) : (px[d + ((i * depth) >> 3)] >> (8 - depth - ((i * depth) & 7))) & maxv;
  const to8 = (v) => (depth === 8 ? v : Math.round((v * 255) / maxv));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = y * row, o = (y * w + x) * 4, i = x * ch, s0 = sample(d, i);
    out[o + 3] = 255;
    if (ct === 3) { out[o] = pal[s0 * 3]; out[o + 1] = pal[s0 * 3 + 1]; out[o + 2] = pal[s0 * 3 + 2]; if (trns && s0 < trns.length) out[o + 3] = trns[s0]; }
    else if (ct === 0 || ct === 4) { out[o] = out[o + 1] = out[o + 2] = to8(s0); if (ct === 4) out[o + 3] = to8(sample(d, i + 1)); else if (trns && trns.readUInt16BE(0) === s0) out[o + 3] = 0; }
    else {
      const s1 = sample(d, i + 1), s2 = sample(d, i + 2);
      out[o] = to8(s0); out[o + 1] = to8(s1); out[o + 2] = to8(s2);
      if (ct === 6) out[o + 3] = to8(sample(d, i + 3)); else if (trns && trns.readUInt16BE(0) === s0 && trns.readUInt16BE(2) === s1 && trns.readUInt16BE(4) === s2) out[o + 3] = 0;
    }
  }
  return { width: w, height: h, data: out };
}

export function hasAlpha(img) { for (let i = 3; i < img.data.length; i += 4) if (img.data[i] !== 255) return true; return false; }

export function encodePng({ width: w, height: h, data }) {
  const alpha = hasAlpha({ data }), ch = alpha ? 4 : 3, row = w * ch, raw = Buffer.alloc((row + 1) * h), prev = Buffer.alloc(row), cur = Buffer.alloc(row);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) cur[x * ch + c] = data[(y * w + x) * 4 + c];
    const d = y * (row + 1);
    let best = 0, bestSum = Infinity;
    for (let f = 0; f < 5; f++) {
      let sum = 0;
      for (let i = 0; i < row; i++) { const v = (cur[i] - pred(f, i)) & 255; sum += v < 128 ? v : 256 - v; }
      if (sum < bestSum) { bestSum = sum; best = f; }
    }
    raw[d] = best;
    for (let i = 0; i < row; i++) raw[d + 1 + i] = (cur[i] - pred(best, i)) & 255;
    cur.copy(prev);
  }
  function pred(f, i) {
    if (!f) return 0;
    const a = i >= ch ? cur[i - ch] : 0, u = prev[i];
    if (f === 1) return a; if (f === 2) return u; if (f === 3) return (a + u) >> 1;
    const c = i >= ch ? prev[i - ch] : 0, p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? u : c;
  }
  const chunk = (t, d) => { const c = Buffer.alloc(12 + d.length); c.writeUInt32BE(d.length); c.write(t, 4, 'latin1'); d.copy(c, 8); c.writeUInt32BE(crc32(c.subarray(4, 8 + d.length)), 8 + d.length); return c; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const TO_LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const TO_SRGB = Uint8Array.from({ length: 4096 }, (_, i) => { const c = i / 4095; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); });

/** Area-average resample. kind: 'color' (sRGB) | 'linear' | 'normal'. */
export function resize(img, w, h, kind = 'color') {
  const { width: sw, height: sh, data } = img, srgb = kind === 'color';
  if (w === sw && h === sh) return img;
  const out = new Uint8Array(w * h * 4), sx = sw / w, sy = sh / h;
  for (let y = 0; y < h; y++) {
    const y0 = y * sy, y1 = y0 + sy;
    for (let x = 0; x < w; x++) {
      const x0 = x * sx, x1 = x0 + sx;
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let j = Math.floor(y0); j < Math.min(sh, Math.ceil(y1)); j++) {
        const wy = Math.min(y1, j + 1) - Math.max(y0, j);
        for (let i = Math.floor(x0); i < Math.min(sw, Math.ceil(x1)); i++) {
          const k = wy * (Math.min(x1, i + 1) - Math.max(x0, i)), o = (j * sw + i) * 4;
          if (srgb) { r += TO_LIN[data[o]] * k; g += TO_LIN[data[o + 1]] * k; b += TO_LIN[data[o + 2]] * k; }
          else { r += data[o] * k; g += data[o + 1] * k; b += data[o + 2] * k; }
          a += data[o + 3] * k; n += k;
        }
      }
      const o = (y * w + x) * 4;
      r /= n; g /= n; b /= n;
      if (srgb) { r = TO_SRGB[Math.min(4095, Math.round(r * 4095))]; g = TO_SRGB[Math.min(4095, Math.round(g * 4095))]; b = TO_SRGB[Math.min(4095, Math.round(b * 4095))]; }
      else if (kind === 'normal') {
        const nx = r / 127.5 - 1, ny = g / 127.5 - 1, nz = b / 127.5 - 1, l = Math.hypot(nx, ny, nz) || 1;
        r = (nx / l + 1) * 127.5; g = (ny / l + 1) * 127.5; b = (nz / l + 1) * 127.5;
      }
      out[o] = Math.round(r); out[o + 1] = Math.round(g); out[o + 2] = Math.round(b); out[o + 3] = Math.round(a / n);
    }
  }
  return { width: w, height: h, data: out };
}

export function flipY(img) {
  const row = img.width * 4, out = new Uint8Array(img.data.length);
  for (let y = 0; y < img.height; y++) out.set(img.data.subarray((img.height - 1 - y) * row, (img.height - y) * row), y * row);
  return { ...img, data: out };
}

// ---------- BC1 / BC3 ----------
const q565 = (r, g, b) => (Math.round((r * 31) / 255) << 11) | (Math.round((g * 63) / 255) << 5) | Math.round((b * 31) / 255);
const u565 = (c, o) => { const r = c >> 11, g = (c >> 5) & 63, b = c & 31; o[0] = (r << 3) | (r >> 2); o[1] = (g << 2) | (g >> 4); o[2] = (b << 3) | (b >> 2); };

function colorBlock(blk, out, o) {
  let mr = 0, mg = 0, mb = 0;
  for (let i = 0; i < 64; i += 4) { mr += blk[i]; mg += blk[i + 1]; mb += blk[i + 2]; }
  mr /= 16; mg /= 16; mb /= 16;
  let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
  for (let i = 0; i < 64; i += 4) { const r = blk[i] - mr, g = blk[i + 1] - mg, b = blk[i + 2] - mb; rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b; }
  let ar = 1, ag = 1.1, ab = 0.9; // principal axis by power iteration
  if (rr + gg + bb > 0) {
    ar = rr + Math.abs(rg) + Math.abs(rb) + 1; ag = gg + 1; ab = bb + 1;
    for (let k = 0; k < 6; k++) { const x = rr * ar + rg * ag + rb * ab, y = rg * ar + gg * ag + gb * ab, z = rb * ar + gb * ag + bb * ab, l = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) || 1; ar = x / l; ag = y / l; ab = z / l; }
  }
  let lo = Infinity, hi = -Infinity;
  const len2 = ar * ar + ag * ag + ab * ab || 1;
  for (let i = 0; i < 64; i += 4) { const t = ((blk[i] - mr) * ar + (blk[i + 1] - mg) * ag + (blk[i + 2] - mb) * ab) / len2; if (t < lo) lo = t; if (t > hi) hi = t; }
  const inset = (hi - lo) / 16; lo += inset; hi -= inset;
  const cl = (v) => Math.max(0, Math.min(255, v));
  let c0 = q565(cl(mr + ar * hi), cl(mg + ag * hi), cl(mb + ab * hi)), c1 = q565(cl(mr + ar * lo), cl(mg + ag * lo), cl(mb + ab * lo));
  if (c0 < c1) [c0, c1] = [c1, c0];
  const pal = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
  u565(c0, pal[0]); u565(c1, pal[1]);
  for (let k = 0; k < 3; k++) { pal[2][k] = (2 * pal[0][k] + pal[1][k]) / 3; pal[3][k] = (pal[0][k] + 2 * pal[1][k]) / 3; }
  out[o] = c0 & 255; out[o + 1] = c0 >> 8; out[o + 2] = c1 & 255; out[o + 3] = c1 >> 8;
  for (let y = 0; y < 4; y++) {
    let bits = 0;
    if (c0 !== c1) for (let x = 0; x < 4; x++) {
      const i = (y * 4 + x) * 4; let best = 0, bd = Infinity;
      for (let p = 0; p < 4; p++) { const q = pal[p], d = (q[0] - blk[i]) ** 2 + (q[1] - blk[i + 1]) ** 2 + (q[2] - blk[i + 2]) ** 2; if (d < bd) { bd = d; best = p; } }
      bits |= best << (x * 2);
    }
    out[o + 4 + y] = bits;
  }
}

function alphaBlock(blk, out, o) {
  let lo = 255, hi = 0;
  for (let i = 3; i < 64; i += 4) { lo = Math.min(lo, blk[i]); hi = Math.max(hi, blk[i]); }
  out.fill(0, o, o + 8); out[o] = hi; out[o + 1] = lo;
  if (hi === lo) return;
  for (let i = 0; i < 16; i++) {
    const t = Math.round(((hi - blk[i * 4 + 3]) * 7) / (hi - lo)), idx = t === 0 ? 0 : t === 7 ? 1 : t + 1, bit = i * 3, p = o + 2 + (bit >> 3);
    const v = idx << (bit & 7);
    out[p] |= v & 255; if (v > 255) out[p + 1] |= v >> 8;
  }
}

export function encodeBC(img, alpha) {
  const { width: w, height: h, data } = img, out = new Uint8Array(Math.ceil(w / 4) * Math.ceil(h / 4) * (alpha ? 16 : 8)), blk = new Uint8Array(64);
  let o = 0;
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4) {
    for (let i = 0; i < 16; i++) { const s = (Math.min(h - 1, by + (i >> 2)) * w + Math.min(w - 1, bx + (i & 3))) * 4; blk.set(data.subarray(s, s + 4), i * 4); }
    if (alpha) { alphaBlock(blk, out, o); o += 8; }
    colorBlock(blk, out, o); o += 8;
  }
  return out;
}

/** Mipmapped KTX2 without external tools. format 'bc' (BC1/BC3, decoded on the CPU where S3TC is missing) or 'rgba'. */
export function encodeKtx2(img, { kind = 'color', format = 'bc', mips = true } = {}) {
  const srgb = kind === 'color', bc = format === 'bc', alpha = hasAlpha(img), levels = [];
  let cur = img;
  for (;;) {
    levels.push(cur);
    if (!mips || (cur.width === 1 && cur.height === 1)) break;
    cur = resize(cur, Math.max(1, cur.width >> 1), Math.max(1, cur.height >> 1), kind);
  }
  const c = ktx.createDefaultContainer();
  c.vkFormat = bc ? (alpha ? (srgb ? 138 : 137) : srgb ? 132 : 131) : srgb ? 43 : 37;
  c.pixelWidth = img.width; c.pixelHeight = img.height; c.levelCount = levels.length;
  c.levels = levels.map((l) => { const d = bc ? encodeBC(l, alpha) : l.data; return { levelData: d, uncompressedByteLength: d.length }; });
  const d = c.dataFormatDescriptor[0];
  d.transferFunction = srgb ? 2 : 1;
  const smp = (bitOffset, bits, channelType) => ({ bitOffset, bitLength: bits - 1, channelType: channelType === 15 && srgb ? 0x1f : channelType, samplePosition: [0, 0, 0, 0], sampleLower: 0, sampleUpper: bits === 64 ? 0xffffffff : 255 });
  if (bc) {
    d.colorModel = alpha ? 130 : 128; d.texelBlockDimension = [3, 3, 0, 0]; d.bytesPlane[0] = alpha ? 16 : 8;
    d.samples = alpha ? [smp(0, 64, 15), smp(64, 64, 0)] : [smp(0, 64, 0)];
  } else {
    d.colorModel = 1; d.bytesPlane[0] = 4;
    d.samples = [smp(0, 8, 0), smp(8, 8, 1), smp(16, 8, 2), smp(24, 8, 15)];
  }
  c.keyValue.KTXwriter = 'straits-rush assets';
  return Buffer.from(ktx.write(c));
}
