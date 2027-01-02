/** One shared colour atlas, stored top-down. */
import { ATLAS_SIZE, TILE, WHITE, tile } from '../../../src/phone/karts/format';

export const SIZE = ATLAS_SIZE;
export interface Cell { x: number; y: number; w: number; h: number }

export const toSrgb = (x: number) => { x = Math.min(1, Math.max(0, x)); return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)); };

const G = 64, GN = SIZE / G;

export class Atlas {
  readonly px = new Uint8ClampedArray(SIZE * SIZE * 4);
  private used = new Uint8Array(GN * GN);
  readonly white: number[];
  /** Micro-chart allocator state. */
  private blocks: { c: Cell; n: number; i: number }[] = [];
  constructor() {
    for (let i = 0; i < this.px.length; i += 4) { this.px[i] = this.px[i + 1] = this.px[i + 2] = 128; this.px[i + 3] = 255; }
    const [x, y] = tile(0);
    this.mark({ x, y, w: TILE * 4, h: TILE * 3 });
    const w = { x: WHITE[0] - 32, y: WHITE[1] - 32, w: 64, h: 64 };
    this.fill(w, [1, 1, 1]); this.mark(w);
    this.white = [WHITE[0] / SIZE, WHITE[1] / SIZE];
  }
  private mark(c: Cell) { for (let y = c.y / G; y < (c.y + c.h) / G; y++) for (let x = c.x / G; x < (c.x + c.w) / G; x++) this.used[y * GN + x] = 1; }
  cell(w = 512, h = w): Cell {
    const cw = Math.ceil(w / G), ch = Math.ceil(h / G);
    for (let y = 0; y + ch <= GN; y++) for (let x = 0; x + cw <= GN; x++) {
      let ok = true;
      for (let j = 0; j < ch && ok; j++) for (let i = 0; i < cw; i++) if (this.used[(y + j) * GN + x + i]) { ok = false; break; }
      if (ok) { const c = { x: x * G, y: y * G, w, h }; this.mark({ x: c.x, y: c.y, w: cw * G, h: ch * G }); return c; }
    }
    throw new Error('atlas full');
  }
  get free() { let n = 0; for (const u of this.used) n += u ? 0 : 1; return n * G * G; }
  /** A square patch for one triangle's own texels. */
  patch(n: number): Cell {
    let b = this.blocks.find((k) => k.n === n && k.i < (G / n) ** 2);
    if (!b) this.blocks.push((b = { c: this.cell(G), n, i: 0 }));
    const per = G / n, i = b.i++;
    return { x: b.c.x + (i % per) * n, y: b.c.y + Math.floor(i / per) * n, w: n, h: n };
  }
  fill(c: Cell, rgb: number[]) {
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) this.set(c.x + x, c.y + y, rgb[0], rgb[1], rgb[2]);
  }
  set(x: number, y: number, r: number, g: number, b: number) {
    const o = (y * SIZE + x) * 4;
    this.px[o] = toSrgb(r); this.px[o + 1] = toSrgb(g); this.px[o + 2] = toSrgb(b);
  }
  /** Map source uv (0..1) into a cell, inset by a gutter. */
  map(c: Cell, u: number, v: number, g = 4): number[] {
    return [(c.x + g + u * (c.w - 2 * g)) / SIZE, (c.y + g + v * (c.h - 2 * g)) / SIZE];
  }
  /** Downsample a float image (alpha = coverage) into a cell and bleed into the gaps. */
  put(c: Cell, img: Float32Array, n: number, g = 4) {
    const w = c.w - 2 * g, h = c.h - 2 * g, out = new Float32Array(c.w * c.h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x / w) * n), x1 = Math.max(x0 + 1, Math.floor(((x + 1) / w) * n)), y0 = Math.floor((y / h) * n), y1 = Math.max(y0 + 1, Math.floor(((y + 1) / h) * n));
      let r = 0, gg = 0, b = 0, k = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const o = (j * n + i) * 4; if (img[o + 3] > 0) { r += img[o]; gg += img[o + 1]; b += img[o + 2]; k++; } }
      if (k) out.set([r / k, gg / k, b / k, 1], ((y + g) * c.w + x + g) * 4);
    }
    bleed(out, c.w, c.h);
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) { const o = (y * c.w + x) * 4; this.set(c.x + x, c.y + y, out[o], out[o + 1], out[o + 2]); }
  }
  url() {
    const cv = document.createElement('canvas'); cv.width = cv.height = SIZE;
    cv.getContext('2d')!.putImageData(new ImageData(this.px, SIZE, SIZE), 0, 0);
    return cv.toDataURL('image/png');
  }
}

/** Fill uncovered texels from their neighbours, coarse to fine. */
export function bleed(a: Float32Array, w: number, h: number) {
  const levels: { a: Float32Array; w: number; h: number }[] = [{ a, w, h }];
  while (levels.at(-1)!.w > 1 || levels.at(-1)!.h > 1) {
    const L = levels.at(-1)!, W = Math.max(1, L.w >> 1), H = Math.max(1, L.h >> 1), o = new Float32Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, k = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const s = (Math.min(L.h - 1, y * 2 + j) * L.w + Math.min(L.w - 1, x * 2 + i)) * 4; if (L.a[s + 3] > 0) { r += L.a[s]; g += L.a[s + 1]; b += L.a[s + 2]; k++; } }
      if (k) o.set([r / k, g / k, b / k, 1], (y * W + x) * 4);
    }
    levels.push({ a: o, w: W, h: H });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const L = levels[l], U = levels[l + 1];
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      const o = (y * L.w + x) * 4;
      if (L.a[o + 3] > 0) continue;
      const s = (Math.min(U.h - 1, y >> 1) * U.w + Math.min(U.w - 1, x >> 1)) * 4;
      L.a[o] = U.a[s]; L.a[o + 1] = U.a[s + 1]; L.a[o + 2] = U.a[s + 2]; L.a[o + 3] = 1;
    }
  }
}
