/** Small software rasteriser for the baked ground maps. */
import { deflateSync, crc32 } from 'node:zlib';
import type { Vec2 } from '../../../src/world/buildings/core/types';

export type Rect = [number, number, number, number]; // minX minZ sizeX sizeZ

export class Canvas {
  readonly c: Float32Array;
  constructor(readonly w: number, readonly h: number, readonly rect: Rect, readonly ch = 3) { this.c = new Float32Array(w * h * ch); }
  px(x: number) { return ((x - this.rect[0]) / this.rect[2]) * this.w; }
  py(z: number) { return ((z - this.rect[1]) / this.rect[3]) * this.h; }
  get mpp() { return this.rect[2] / this.w; }
  fill(v: number[]) { for (let i = 0; i < this.w * this.h; i++) for (let k = 0; k < this.ch; k++) this.c[i * this.ch + k] = v[k]; }
  put(i: number, v: number[], a: number) { const o = i * this.ch; for (let k = 0; k < this.ch; k++) this.c[o + k] += (v[k] - this.c[o + k]) * a; }

  /** Even-odd scanline fill. */
  poly(rings: readonly (readonly Vec2[])[], v: number[] | ((i: number) => void), a = 1) {
    let y0 = Infinity, y1 = -Infinity;
    const E: number[] = [];
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const ax = this.px(r[j][0]), ay = this.py(r[j][1]), bx = this.px(r[i][0]), by = this.py(r[i][1]);
      if (ay === by) continue;
      E.push(ax, ay, bx, by); y0 = Math.min(y0, ay, by); y1 = Math.max(y1, ay, by);
    }
    const xs: number[] = [];
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.h - 1, Math.ceil(y1)); y++) {
      const sy = y + 0.5; xs.length = 0;
      for (let e = 0; e < E.length; e += 4) { const ay = E[e + 1], by = E[e + 3]; if ((ay > sy) !== (by > sy)) xs.push(E[e] + ((sy - ay) / (by - ay)) * (E[e + 2] - E[e])); }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.round(xs[k])); x < Math.min(this.w, Math.round(xs[k + 1])); x++) typeof v === 'function' ? v(y * this.w + x) : this.put(y * this.w + x, v, a);
    }
  }
  /** Antialiased capsule. */
  seg(ax: number, az: number, bx: number, bz: number, hw: number, v: number[] | ((i: number, cov: number, d: number) => void), a = 1, soft = 0) {
    const m = this.mpp, X0 = this.px(ax), Y0 = this.py(az), X1 = this.px(bx), Y1 = this.py(bz), R = hw / m, S = Math.max(0.7, soft / m);
    const x0 = Math.max(0, Math.floor(Math.min(X0, X1) - R - S)), x1 = Math.min(this.w - 1, Math.ceil(Math.max(X0, X1) + R + S));
    const y0 = Math.max(0, Math.floor(Math.min(Y0, Y1) - R - S)), y1 = Math.min(this.h - 1, Math.ceil(Math.max(Y0, Y1) + R + S));
    const dx = X1 - X0, dy = Y1 - Y0, l2 = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5 - X0, qy = y + 0.5 - Y0, t = Math.max(0, Math.min(1, (qx * dx + qy * dy) / l2));
      const d = Math.hypot(qx - dx * t, qy - dy * t);
      const cov = Math.max(0, Math.min(1, (R - d) / S + 0.5));
      if (cov <= 0) continue;
      if (typeof v === 'function') v(y * this.w + x, cov, d * m); else this.put(y * this.w + x, v, cov * a);
    }
  }
  line(pts: readonly Vec2[], hw: number, v: number[] | ((i: number, cov: number, d: number) => void), a = 1, soft = 0) {
    for (let i = 0; i + 1 < pts.length; i++) this.seg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], hw, v, a, soft);
  }
  disc(x: number, z: number, r: number, v: number[] | ((i: number, cov: number, d: number) => void), a = 1, soft = 0) { this.seg(x, z, x, z, r, v, a, soft); }
}

export function blur(src: Float32Array, w: number, h: number, r: number, passes = 2): Float32Array {
  let a = Float32Array.from(src), b = new Float32Array(src.length);
  r = Math.max(1, Math.round(r));
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      let s = 0; const o = y * w;
      for (let x = -r; x <= r; x++) s += a[o + Math.max(0, Math.min(w - 1, x))];
      for (let x = 0; x < w; x++) { b[o + x] = s / (2 * r + 1); s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += b[Math.max(0, Math.min(h - 1, y)) * w + x];
      for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; }
    }
  }
  return a;
}

const hash = (x: number, y: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function vnoise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function png(w: number, h: number, rgb: Uint8Array): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 1; for (let x = 0; x < w * 3; x++) raw[y * (w * 3 + 1) + 1 + x] = (rgb[y * w * 3 + x] - (x >= 3 ? rgb[y * w * 3 + x - 3] : 0)) & 255; }
  const chunk = (t: string, d: Buffer) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4); d.copy(o, 8); o.writeUInt32BE(crc32(o.subarray(4, 8 + d.length)), 8 + d.length); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
