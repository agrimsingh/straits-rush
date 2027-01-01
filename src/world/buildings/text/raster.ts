import type { Face } from './glyphs';

/** Signed-area accumulation rasteriser. Output coverage 0..1. */
export class Raster {
  private acc: Float32Array;
  private stride: number;
  constructor(readonly w: number, readonly h: number) { this.stride = w + 3; this.acc = new Float32Array(this.stride * h + 4); }

  private line(x0: number, y0: number, x1: number, y1: number) {
    if (y0 === y1) return;
    let dir = 1;
    if (y0 > y1) { dir = -1; let t = x0; x0 = x1; x1 = t; t = y0; y0 = y1; y1 = t; }
    if (y1 <= 0 || y0 >= this.h) return;
    const dxdy = (x1 - x0) / (y1 - y0), W = this.w, a = this.acc;
    let x = x0;
    if (y0 < 0) { x -= y0 * dxdy; y0 = 0; }
    const yEnd = Math.min(this.h, y1);
    for (let y = Math.floor(y0); y < yEnd; y++) {
      const row = y * this.stride + 1;
      const dy = Math.min(y + 1, yEnd) - Math.max(y, y0);
      const xn = x + dxdy * dy, d = dy * dir;
      const xa = Math.min(W, Math.max(0, Math.min(x, xn))), xb = Math.min(W, Math.max(0, Math.max(x, xn)));
      const fa = Math.floor(xa), ia = fa, ib = Math.ceil(xb);
      if (ib <= ia + 1) {
        const xm = 0.5 * (xa + xb) - fa;
        a[row + ia] += d - d * xm; a[row + ia + 1] += d * xm;
      } else {
        const s = 1 / (xb - xa), xaf = xa - fa, a0 = 0.5 * s * (1 - xaf) * (1 - xaf);
        const xbf = xb - ib + 1, am = 0.5 * s * xbf * xbf;
        a[row + ia] += d * a0;
        if (ib === ia + 2) a[row + ia + 1] += d * (1 - a0 - am);
        else {
          const a1 = s * (1.5 - xaf);
          a[row + ia + 1] += d * (a1 - a0);
          for (let i = ia + 2; i < ib - 1; i++) a[row + i] += d * s;
          a[row + ib - 1] += d * (1 - (a1 + (ib - ia - 3) * s) - am);
        }
        a[row + ib] += d * am;
      }
      x = xn;
    }
  }

  private quad(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number) {
    const dev = Math.abs(x0 - 2 * cx + x1) + Math.abs(y0 - 2 * cy + y1);
    if (dev < 0.3) { this.line(x0, y0, x1, y1); return; }
    const n = Math.min(16, 1 + Math.floor(Math.sqrt(Math.sqrt(3 * dev * dev)) * 1.2));
    let px = x0, py = y0;
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const qx = u * u * x0 + 2 * u * t * cx + t * t * x1, qy = u * u * y0 + 2 * u * t * cy + t * t * y1;
      this.line(px, py, qx, qy); px = qx; py = qy;
    }
  }

  /** Draw a glyph with its origin at (ox, oy) pixels and `k` pixels per font unit. */
  glyph(face: Face, g: number, ox: number, oy: number, kx: number, ky = kx) {
    for (const c of face.outline(g)) {
      const n = c.length / 3;
      const X = (i: number) => ox + c[i * 3] * kx, Y = (i: number) => oy - c[i * 3 + 1] * ky, on = (i: number) => c[i * 3 + 2] === 1;
      let s = 0;
      while (s < n && !on(s)) s++;
      let sx: number, sy: number, first: number, count: number;
      if (s === n) { sx = (X(0) + X(n - 1)) / 2; sy = (Y(0) + Y(n - 1)) / 2; first = 0; count = n; }
      else { sx = X(s); sy = Y(s); first = s + 1; count = n - 1; }
      let px = sx, py = sy, cx = 0, cy = 0, ctl = false;
      for (let j = 0; j < count; j++) {
        const i = (first + j) % n, x = X(i), y = Y(i);
        if (on(i)) { if (ctl) this.quad(px, py, cx, cy, x, y); else this.line(px, py, x, y); px = x; py = y; ctl = false; }
        else { if (ctl) { const mx = (cx + x) / 2, my = (cy + y) / 2; this.quad(px, py, cx, cy, mx, my); px = mx; py = my; } cx = x; cy = y; ctl = true; }
      }
      if (ctl) this.quad(px, py, cx, cy, sx, sy); else this.line(px, py, sx, sy);
    }
  }

  coverage(): Float32Array {
    const out = new Float32Array(this.w * this.h);
    for (let y = 0; y < this.h; y++) {
      const r = y * this.stride;
      let v = this.acc[r];
      for (let x = 0; x < this.w; x++) { v += this.acc[r + x + 1]; out[y * this.w + x] = Math.min(1, Math.abs(v)); }
    }
    return out;
  }
}

const INF = 1e20;
/** Felzenszwalb 1D squared distance transform with subpixel seeding. */
function edt1(f: Float32Array, d: Float32Array, v: Int32Array, z: Float32Array, n: number) {
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    const fq = f[q], q2 = q * q;
    let s: number, r: number;
    do { r = v[k]; s = (fq - f[r] + q2 - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = v[k]; d[q] = (q - r) * (q - r) + f[r]; }
}

function edt(grid: Float32Array, w: number, h: number) {
  const n = Math.max(w, h), f = new Float32Array(n), d = new Float32Array(n), v = new Int32Array(n + 1), z = new Float32Array(n + 2);
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = grid[y * w + x]; edt1(f, d, v, z, h); for (let y = 0; y < h; y++) grid[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) f[x] = grid[o + x]; edt1(f, d, v, z, w); for (let x = 0; x < w; x++) grid[o + x] = d[x]; }
}

/** Coverage -> 8-bit signed distance field. 128 is the edge, `spread` pixels map to the full half range. */
export function toSDF(cov: Float32Array, w: number, h: number, spread: number, bias = 0): Uint8Array {
  const n = w * h, outer = new Float32Array(n), inner = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = cov[i];
    if (a >= 0.999) { outer[i] = 0; inner[i] = 1e10; }
    else if (a <= 0.001) { outer[i] = 1e10; inner[i] = 0; }
    else { const e = 0.5 - a; outer[i] = e > 0 ? e * e : 0; inner[i] = e < 0 ? e * e : 0; }
  }
  edt(outer, w, h); edt(inner, w, h);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const dist = Math.sqrt(inner[i]) - Math.sqrt(outer[i]) + bias;
    out[i] = Math.max(0, Math.min(255, Math.round(128 + (dist / spread) * 127)));
  }
  return out;
}
