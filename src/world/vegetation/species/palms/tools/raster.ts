import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { V3 } from '../../../core/build';

/** Offline z-buffered orthographic rasteriser for baking leaf geometry into G-buffers. */

export interface Vert { p: V3; n: V3; a: number; b: number }
export interface Frag { r: number; g: number; b: number; tr: number; dnA: number; dnB: number; ao: number; keep: boolean }
export type Shader = (a: number, b: number, back: boolean, o: Frag) => void;

const F: Frag = { r: 0, g: 0, b: 0, tr: 0, dnA: 0, dnB: 0, ao: 1, keep: true };

export class Target {
  W: number; H: number; bleedLeft = false;
  col: Float32Array; nrm: Float32Array; z: Float32Array; tr: Float32Array; ao: Float32Array; m: Uint8Array;
  /** s,t in 0..1 map to metres via sx, sy. */
  constructor(public w: number, public h: number, public x0: number, public y0: number, public x1: number, public y1: number, public ss = 2) {
    this.W = w * ss; this.H = h * ss;
    const n = this.W * this.H;
    this.col = new Float32Array(n * 3); this.nrm = new Float32Array(n * 2);
    this.z = new Float32Array(n).fill(-1e9); this.tr = new Float32Array(n); this.ao = new Float32Array(n);
    this.m = new Uint8Array(n);
  }
  px(x: number) { return ((x - this.x0) / (this.x1 - this.x0)) * this.W; }
  py(y: number) { return ((y - this.y0) / (this.y1 - this.y0)) * this.H; } // bottom-up

  tri(A: Vert, B: Vert, C: Vert, sh: Shader) {
    const ax = this.px(A.p[0]), ay = this.py(A.p[1]), bx = this.px(B.p[0]), by = this.py(B.p[1]), cx = this.px(C.p[0]), cy = this.py(C.p[1]);
    const area = (bx - ax) * (cy - ay) + (by - ay) * (ax - cx);
    if (Math.abs(area) < 1e-6) return;
    const inv = 1 / area;
    const m = 1;
    const minx = Math.max(this.bleedLeft ? 0 : m, Math.floor(Math.min(ax, bx, cx))), maxx = Math.min(this.W - 1 - m, Math.ceil(Math.max(ax, bx, cx)));
    const miny = Math.max(m, Math.floor(Math.min(ay, by, cy))), maxy = Math.min(this.H - 1 - m, Math.ceil(Math.max(ay, by, cy)));
    if (minx > maxx || miny > maxy) return;
    // screen-space directions of +a and +b for detail normals
    const da1 = B.a - A.a, da2 = C.a - A.a, db1 = B.b - A.b, db2 = C.b - A.b;
    const det = da1 * db2 - da2 * db1 || 1e-9;
    let tax = ((bx - ax) * db2 - (cx - ax) * db1) / det, tay = ((by - ay) * db2 - (cy - ay) * db1) / det;
    let tbx = ((cx - ax) * da1 - (bx - ax) * da2) / det, tby = ((cy - ay) * da1 - (by - ay) * da2) / det;
    let l = Math.hypot(tax, tay) || 1; tax /= l; tay /= l; l = Math.hypot(tbx, tby) || 1; tbx /= l; tby /= l;
    for (let y = miny; y <= maxy; y++) {
      const fy = y + 0.5 - ay;
      for (let x = minx; x <= maxx; x++) {
        const fx = x + 0.5 - ax;
        const w1 = (fx * (cy - ay) - fy * (cx - ax)) * inv;
        if (w1 < 0) continue;
        const w2 = ((bx - ax) * fy - (by - ay) * fx) * inv;
        if (w2 < 0 || w1 + w2 > 1) continue;
        const w0 = 1 - w1 - w2;
        const i = y * this.W + x;
        const z = A.p[2] * w0 + B.p[2] * w1 + C.p[2] * w2;
        if (z <= this.z[i]) continue;
        let nx = A.n[0] * w0 + B.n[0] * w1 + C.n[0] * w2, ny = A.n[1] * w0 + B.n[1] * w1 + C.n[1] * w2, nz = A.n[2] * w0 + B.n[2] * w1 + C.n[2] * w2;
        const back = nz < 0;
        if (back) { nx = -nx; ny = -ny; nz = -nz; }
        F.keep = true; F.dnA = 0; F.dnB = 0; F.ao = 1;
        sh(A.a * w0 + B.a * w1 + C.a * w2, A.b * w0 + B.b * w1 + C.b * w2, back, F);
        if (!F.keep) continue;
        nx += tax * F.dnA + tbx * F.dnB; ny += tay * F.dnA + tby * F.dnB;
        l = Math.hypot(nx, ny, Math.max(nz, 0.25));
        this.z[i] = z; this.m[i] = 1;
        this.col[i * 3] = F.r; this.col[i * 3 + 1] = F.g; this.col[i * 3 + 2] = F.b;
        this.nrm[i * 2] = nx / l; this.nrm[i * 2 + 1] = ny / l;
        this.tr[i] = F.tr; this.ao[i] = F.ao;
      }
    }
  }

  /** Emit a parametric patch nu x nv. fn(u in 0..1, v in -1..1) -> position. */
  patch(nu: number, nv: number, fn: (u: number, v: number) => V3, sh: Shader, flip = false) {
    const P: V3[] = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) P.push(fn(i / nu, (j / nv) * 2 - 1));
    const at = (i: number, j: number) => P[Math.max(0, Math.min(nu, i)) * (nv + 1) + Math.max(0, Math.min(nv, j))];
    const V: Vert[] = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const a0 = at(i - 1, j), a1 = at(i + 1, j), b0 = at(i, j - 1), b1 = at(i, j + 1);
      const ux = a1[0] - a0[0], uy = a1[1] - a0[1], uz = a1[2] - a0[2], vx = b1[0] - b0[0], vy = b1[1] - b0[1], vz = b1[2] - b0[2];
      let n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(n[0], n[1], n[2]);
      n = l < 1e-12 ? [0, 0, 1] : [n[0] / l, n[1] / l, n[2] / l];
      if (flip) n = [-n[0], -n[1], -n[2]];
      V.push({ p: at(i, j), n, a: i / nu, b: (j / nv) * 2 - 1 });
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const k = i * (nv + 1) + j, q = k + nv + 1;
      this.tri(V[k], V[q], V[q + 1], sh); this.tri(V[k], V[q + 1], V[k + 1], sh);
    }
  }
}

export interface Img { w: number; h: number; col: Float32Array; nrm: Float32Array; ao: Float32Array; tr: Float32Array; a: Float32Array }
export const makeImg = (w: number, h: number): Img => ({ w, h, col: new Float32Array(w * h * 3), nrm: new Float32Array(w * h * 2), ao: new Float32Array(w * h).fill(1), tr: new Float32Array(w * h).fill(0.5), a: new Float32Array(w * h) });

export function blur(src: Float32Array, w: number, h: number, r: number, wrapY = false, wrapX = false): Float32Array {
  r = Math.max(1, Math.round(r));
  let a = src.slice(), b = new Float32Array(src.length);
  const cl = (i: number, n: number, wr: boolean) => (wr ? ((i % n) + n) % n : i < 0 ? 0 : i >= n ? n - 1 : i);
  const k = 1 / (2 * r + 1);
  for (let it = 0; it < 2; it++) {
    for (let y = 0; y < h; y++) {
      let s = 0; for (let x = -r; x <= r; x++) s += a[y * w + cl(x, w, wrapX)];
      for (let x = 0; x < w; x++) { b[y * w + x] = s * k; s += a[y * w + cl(x + r + 1, w, wrapX)] - a[y * w + cl(x - r, w, wrapX)]; }
    }
    for (let x = 0; x < w; x++) {
      let s = 0; for (let y = -r; y <= r; y++) s += b[cl(y, h, wrapY) * w + x];
      for (let y = 0; y < h; y++) { a[y * w + x] = s * k; s += b[cl(y + r + 1, h, wrapY) * w + x] - b[cl(y - r, h, wrapY) * w + x]; }
    }
  }
  return a;
}

/** Downsample, compute AO from depth, dilate. `aoR` in output pixels, `aoDepth` in metres. */
export function resolve(t: Target, aoR = 8, aoDepth = 0.05, aoK = 0.6, nK = 1): Img {
  const { w, h, ss, W } = t;
  const im = makeImg(w, h);
  const depth = new Float32Array(w * h), wt = new Float32Array(w * h);
  let zmin = 1e9, zmax = -1e9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * w + x; let c = 0, zs = 0, ao = 0, tr = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const k = (y * ss + j) * W + x * ss + i;
      if (!t.m[k]) continue;
      c++; im.col[o * 3] += t.col[k * 3]; im.col[o * 3 + 1] += t.col[k * 3 + 1]; im.col[o * 3 + 2] += t.col[k * 3 + 2];
      im.nrm[o * 2] += t.nrm[k * 2]; im.nrm[o * 2 + 1] += t.nrm[k * 2 + 1];
      zs += t.z[k]; ao += t.ao[k]; tr += t.tr[k];
    }
    if (!c) continue;
    for (let q = 0; q < 3; q++) im.col[o * 3 + q] /= c;
    im.nrm[o * 2] = (im.nrm[o * 2] / c) * nK; im.nrm[o * 2 + 1] = (im.nrm[o * 2 + 1] / c) * nK;
    depth[o] = zs / c; im.ao[o] = ao / c; im.tr[o] = tr / c; im.a[o] = c / (ss * ss); wt[o] = 1;
    zmin = Math.min(zmin, depth[o]); zmax = Math.max(zmax, depth[o]);
  }
  if (zmax > zmin || zmax > -1e9) {
    const rel = depth.map((d, i) => (wt[i] ? d - zmin : 0));
    const b1 = blur(rel, w, h, aoR), c1 = blur(wt, w, h, aoR), b2 = blur(rel, w, h, aoR * 4), c2 = blur(wt, w, h, aoR * 4);
    for (let i = 0; i < w * h; i++) if (wt[i]) {
      const d1 = Math.max(0, b1[i] / Math.max(c1[i], 1e-3) - rel[i]) / aoDepth, d2 = Math.max(0, b2[i] / Math.max(c2[i], 1e-3) - rel[i]) / (aoDepth * 2.5);
      const occ = Math.min(1, d1 * 0.7 + d2 * 0.6) * (0.4 + 0.6 * Math.min(1, c2[i] * 1.5));
      im.ao[i] = Math.max(0.2, im.ao[i] * (1 - aoK * occ));
      im.tr[i] *= 1 - 0.5 * occ;
    }
  }
  dilate(im, wt);
  return im;
}

/** Push-pull fill of empty texels. */
export function dilate(im: Img, wt: Float32Array) {
  const { w, h } = im, C = 7;
  const top = new Float32Array(w * h * (C + 1));
  for (let i = 0; i < w * h; i++) if (wt[i]) {
    const o = i * (C + 1);
    top[o] = im.col[i * 3]; top[o + 1] = im.col[i * 3 + 1]; top[o + 2] = im.col[i * 3 + 2];
    top[o + 3] = im.nrm[i * 2]; top[o + 4] = im.nrm[i * 2 + 1]; top[o + 5] = im.ao[i]; top[o + 6] = im.tr[i]; top[o + 7] = 1;
  }
  const S = C + 1;
  const levels = [{ d: top, w, h }];
  for (;;) {
    const L = levels[levels.length - 1];
    if (L.w === 1 && L.h === 1) break;
    const nw = (L.w + 1) >> 1, nh = (L.h + 1) >> 1, d = new Float32Array(nw * nh * S);
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      const i = (y * L.w + x) * S, o = ((y >> 1) * nw + (x >> 1)) * S, k = L.d[i + C];
      if (!k) continue;
      for (let c = 0; c < C; c++) d[o + c] += L.d[i + c] * k;
      d[o + C] += k;
    }
    for (let o = 0; o < d.length; o += S) if (d[o + C]) { for (let c = 0; c < C; c++) d[o + c] /= d[o + C]; d[o + C] = 1; }
    levels.push({ d, w: nw, h: nh });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const L = levels[l], U = levels[l + 1];
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      const i = (y * L.w + x) * S;
      if (L.d[i + C]) continue;
      const fx = Math.max(0, Math.min(U.w - 1, (x + 0.5) / 2 - 0.5)), fy = Math.max(0, Math.min(U.h - 1, (y + 0.5) / 2 - 0.5));
      const ix = Math.floor(fx), iy = Math.floor(fy), jx = Math.min(U.w - 1, ix + 1), jy = Math.min(U.h - 1, iy + 1), tx = fx - ix, ty = fy - iy;
      for (let c = 0; c < C; c++) L.d[i + c] = (U.d[(iy * U.w + ix) * S + c] * (1 - tx) + U.d[(iy * U.w + jx) * S + c] * tx) * (1 - ty) + (U.d[(jy * U.w + ix) * S + c] * (1 - tx) + U.d[(jy * U.w + jx) * S + c] * tx) * ty;
      if (l > 0) L.d[i + C] = 1;
    }
  }
  for (let i = 0; i < w * h; i++) {
    if (wt[i]) continue;
    const o = i * S;
    im.col[i * 3] = top[o]; im.col[i * 3 + 1] = top[o + 1]; im.col[i * 3 + 2] = top[o + 2];
    im.ao[i] = top[o + 5]; im.tr[i] = top[o + 6];
  }
}

// ---- value noise ----
const perm = new Float32Array(65536);
{ let s = 12345; for (let i = 0; i < 65536; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; perm[i] = s / 4294967296; } }
const hsh = (x: number, y: number) => perm[((Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 8) & 65535];
/** Value noise, periodic when px/py > 0. */
export function noise(x: number, y: number, px = 0, py = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  let x0 = ix, x1 = ix + 1, y0 = iy, y1 = iy + 1;
  if (px) { x0 = ((x0 % px) + px) % px; x1 = (x0 + 1) % px; }
  if (py) { y0 = ((y0 % py) + py) % py; y1 = (y0 + 1) % py; }
  const a = hsh(x0, y0), b = hsh(x1, y0), c = hsh(x0, y1), d = hsh(x1, y1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export function fbm(x: number, y: number, px = 0, py = 0, oct = 4): number {
  let s = 0, amp = 0.5, f = 1, tot = 0;
  for (let i = 0; i < oct; i++) { s += amp * noise(x * f + (px ? 0 : i * 17.3), y * f + (py ? 0 : i * 9.1), px * f, py * f); tot += amp; amp *= 0.5; f *= 2; }
  return s / tot;
}

// ---- output ----
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function chunk(type: string, data: Buffer) {
  const b = Buffer.alloc(data.length + 12);
  b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8);
  let c = 0xffffffff; for (let i = 4; i < b.length - 4; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8);
  b.writeUInt32BE((c ^ 0xffffffff) >>> 0, b.length - 4);
  return b;
}
/** rowsTopDown RGBA8. */
export function encodeWebp(rgba: Uint8Array, w: number, h: number, path: string, q: number | 'lossless') {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 6;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
  const dir = mkdtempSync(join(tmpdir(), 'palm-'));
  const f = join(dir, 'a.png'); writeFileSync(f, png);
  execFileSync('cwebp', ['-quiet', '-exact', '-metadata', 'none', ...(q === 'lossless' ? ['-lossless', '-z', '4'] : ['-q', String(q), '-alpha_q', '100', '-sharp_yuv', '-m', '4']), f, '-o', path]);
  rmSync(dir, { recursive: true });
}
export const toSrgb = (v: number) => { v = Math.max(0, Math.min(1, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); };
const q8 = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v)));

export function writeAtlas(im: Img, base: string, opaque = false): V3 {
  const { w, h } = im, A = new Uint8Array(w * h * 4), sw = w >> 1, sh = h >> 1, S = new Uint8Array(sw * sh * 4);
  const mean: V3 = [0, 0, 0]; let tot = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = ((h - 1 - y) * w + x) * 4, a = opaque ? 1 : im.a[i];
    A[o] = toSrgb(im.col[i * 3]); A[o + 1] = toSrgb(im.col[i * 3 + 1]); A[o + 2] = toSrgb(im.col[i * 3 + 2]); A[o + 3] = q8(a);
    if (a >= 0.5) { mean[0] += im.col[i * 3]; mean[1] += im.col[i * 3 + 1]; mean[2] += im.col[i * 3 + 2]; tot++; }
  }
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const o = ((sh - 1 - y) * sw + x) * 4; let nx = 0, ny = 0, ao = 0, tr = 0, ws = 0;
    for (let k = 0; k < 4; k++) {
      const i = (y * 2 + (k >> 1)) * w + x * 2 + (k & 1), wt = opaque ? 1 : im.a[i] + 0.02;
      nx += im.nrm[i * 2] * wt; ny += im.nrm[i * 2 + 1] * wt; ao += im.ao[i] * wt; tr += im.tr[i] * wt; ws += wt;
    }
    S[o] = q8((nx / ws) * 0.5 + 0.5); S[o + 1] = q8((ny / ws) * 0.5 + 0.5); S[o + 2] = q8(ao / ws); S[o + 3] = Math.max(10, q8(tr / ws));
  }
  encodeWebp(A, w, h, `${base}.albedo.webp`, 88);
  encodeWebp(S, sw, sh, `${base}.surface.webp`, 85);
  return mean.map((v) => +(v / tot).toFixed(4)) as V3;
}
