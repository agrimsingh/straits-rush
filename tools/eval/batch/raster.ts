/** Small software rasterizer over the RGBA image of lib/png. */
import type { Image } from '../lib/png';
import { BOLD, GLYPH_H, GLYPH_W, REGULAR } from './font';

export type RGB = readonly [number, number, number];
export const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as unknown as RGB;
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function ramp(stops: readonly RGB[]): (t: number) => RGB {
  return (t) => {
    const v = Math.max(0, Math.min(1, t || 0)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(v));
    return mix(stops[i], stops[i + 1], v - i);
  };
}

const SUBS: Record<string, string> = { '–': '-', '—': '-', '’': "'", '×': 'x', '→': '>', '−': '-', '±': '+/-', '≤': '<=', '≥': '>=', '·': '-' };
export const ascii = (s: string) => s.replace(/[–—’×→−±≤≥·]/g, (c) => SUBS[c]).normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

/** Alpha masks, upscaled 2x with edge rounding. */
const masks = new Map<number, { w: number; h: number; a: Float32Array }>();
function glyph(c: number, scale: number, bold: boolean) {
  const key = (c * 8 + scale) * 2 + (bold ? 1 : 0);
  let m = masks.get(key);
  if (m) return m;
  const src = bold ? BOLD : REGULAR, o = (c - 32) * GLYPH_H;
  const px = (x: number, y: number) => (x >= 0 && x < GLYPH_W && y >= 0 && y < GLYPH_H ? (src[o + y] >> x) & 1 : 0);
  const w = GLYPH_W * scale, h = GLYPH_H * scale, a = new Float32Array(w * h);
  for (let y = 0; y < GLYPH_H; y++) for (let x = 0; x < GLYPH_W; x++) {
    const p = px(x, y);
    if (scale === 2) {
      const A = px(x, y - 1), B = px(x + 1, y), C = px(x - 1, y), D = px(x, y + 1);
      const q = [C === A && C !== D && A !== B ? A : p, A === B && A !== C && B !== D ? B : p, D === C && D !== B && C !== A ? C : p, B === D && B !== A && D !== C ? D : p];
      for (let i = 0; i < 4; i++) a[(2 * y + (i >> 1)) * w + 2 * x + (i & 1)] = q[i] === p ? p : (q[i] + p) / 2;
    } else for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) a[(y * scale + j) * w + x * scale + i] = p;
  }
  masks.set(key, (m = { w, h, a }));
  return m;
}

export const textWidth = (s: string, scale = 1) => ascii(s).length * GLYPH_W * scale;

export class Canvas {
  readonly img: Image;
  private clip: [number, number, number, number];
  constructor(readonly w: number, readonly h: number, bg: RGB) {
    const data = new Uint8Array(w * h * 4);
    new Uint32Array(data.buffer).fill(((255 << 24) | (bg[2] << 16) | (bg[1] << 8) | bg[0]) >>> 0);
    this.img = { width: w, height: h, data };
    this.clip = [0, 0, w, h];
  }
  setClip(x = 0, y = 0, w = this.w, h = this.h) { this.clip = [Math.max(0, x | 0), Math.max(0, y | 0), Math.min(this.w, (x + w) | 0), Math.min(this.h, (y + h) | 0)]; }

  blend(x: number, y: number, c: RGB, a = 1) {
    const k = this.clip;
    if (x < k[0] || y < k[1] || x >= k[2] || y >= k[3] || a <= 0) return;
    const d = this.img.data, i = (y * this.w + x) * 4;
    if (a >= 1) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; return; }
    d[i] += (c[0] - d[i]) * a; d[i + 1] += (c[1] - d[i + 1]) * a; d[i + 2] += (c[2] - d[i + 2]) * a;
  }
  rect(x: number, y: number, w: number, h: number, c: RGB, a = 1) {
    const k = this.clip, d = this.img.data;
    const x0 = Math.max(k[0], Math.round(x)), y0 = Math.max(k[1], Math.round(y)), x1 = Math.min(k[2], Math.round(x + w)), y1 = Math.min(k[3], Math.round(y + h));
    for (let j = y0; j < y1; j++) for (let i = x0, p = (j * this.w + x0) * 4; i < x1; i++, p += 4) {
      if (a >= 1) { d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; }
      else { d[p] += (c[0] - d[p]) * a; d[p + 1] += (c[1] - d[p + 1]) * a; d[p + 2] += (c[2] - d[p + 2]) * a; }
    }
  }
  frame(x: number, y: number, w: number, h: number, c: RGB, t = 1) {
    this.rect(x, y, w, t, c); this.rect(x, y + h - t, w, t, c); this.rect(x, y, t, h, c); this.rect(x + w - t, y, t, h, c);
  }
  /** Antialiased segment with round caps. */
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, width = 1, a = 1) {
    const r = width / 2, dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1e-9;
    const steep = Math.abs(dy) > Math.abs(dx);
    const lo = steep ? Math.min(y0, y1) : Math.min(x0, x1), hi = steep ? Math.max(y0, y1) : Math.max(x0, x1);
    for (let m = Math.floor(lo - r - 1); m <= Math.ceil(hi + r + 1); m++) {
      const span = steep ? dy : dx;
      const f = span ? Math.max(0, Math.min(1, (m - (steep ? y0 : x0)) / span)) : 0;
      const ctr = steep ? x0 + dx * f : y0 + dy * f, ext = (r + 1.5) * 1.5;
      for (let n = Math.floor(ctr - ext); n <= Math.ceil(ctr + ext); n++) {
        const x = steep ? n : m, y = steep ? m : n;
        const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2));
        const cov = r + 0.5 - Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
        if (cov > 0) this.blend(x, y, c, Math.min(1, cov) * a);
      }
    }
  }
  /** Translucent paths are drawn one pixel wide without overdrawing joints. */
  path(p: number[][], c: RGB, width = 1, a = 1) {
    if (a >= 1) { for (let i = 1; i < p.length; i++) this.line(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1], c, width); return; }
    for (let i = 1; i < p.length; i++) {
      const [x0, y0] = p[i - 1], dx = p[i][0] - x0, dy = p[i][1] - y0, n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      for (let j = 0; j < n; j++) {
        const x = x0 + (dx * j) / n, y = y0 + (dy * j) / n;
        if (Math.abs(dx) > Math.abs(dy)) { const f = y - Math.floor(y); this.blend(x | 0, Math.floor(y), c, a * (1 - f)); this.blend(x | 0, Math.floor(y) + 1, c, a * f); }
        else { const f = x - Math.floor(x); this.blend(Math.floor(x), y | 0, c, a * (1 - f)); this.blend(Math.floor(x) + 1, y | 0, c, a * f); }
      }
    }
  }
  disc(cx: number, cy: number, r: number, c: RGB, a = 1) {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const cov = r + 0.5 - Math.hypot(x - cx, y - cy);
      if (cov > 0) this.blend(x, y, c, Math.min(1, cov) * a);
    }
  }
  ring(cx: number, cy: number, r: number, c: RGB, width = 2, a = 1) {
    const e = r + width;
    for (let y = Math.floor(cy - e); y <= cy + e; y++) for (let x = Math.floor(cx - e); x <= cx + e; x++) {
      const cov = width / 2 + 0.5 - Math.abs(Math.hypot(x - cx, y - cy) - r);
      if (cov > 0) this.blend(x, y, c, Math.min(1, cov) * a);
    }
  }
  poly(p: number[][], c: RGB, a = 1) {
    let y0 = Infinity, y1 = -Infinity;
    for (const q of p) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    for (let y = Math.max(0, Math.ceil(y0)); y <= Math.min(this.h - 1, y1); y++) {
      const xs: number[] = [];
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [ax, ay] = p[j], [bx, by] = p[i];
        if ((ay > y) !== (by > y)) xs.push(ax + ((bx - ax) * (y - ay)) / (by - ay));
      }
      xs.sort((u, v) => u - v);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.ceil(xs[i]); x <= xs[i + 1]; x++) this.blend(x, y, c, a);
    }
  }
  text(x: number, y: number, s: string, c: RGB, o: { scale?: number; bold?: boolean; align?: 'l' | 'c' | 'r'; halo?: RGB } = {}) {
    const sc = o.scale ?? 1, str = ascii(s), w = str.length * GLYPH_W * sc;
    let cx = Math.round(o.align === 'c' ? x - w / 2 : o.align === 'r' ? x - w : x);
    const cy = Math.round(y);
    if (o.halo) this.rect(cx - 3, cy - 1, w + 5, GLYPH_H * sc + 2, o.halo, 0.8);
    for (let i = 0; i < str.length; i++, cx += GLYPH_W * sc) {
      let code = str.charCodeAt(i);
      if (code < 32 || code > 126) code = 63;
      if (code === 32) continue;
      const g = glyph(code, sc, !!o.bold);
      for (let j = 0; j < g.h; j++) for (let k = 0; k < g.w; k++) { const v = g.a[j * g.w + k]; if (v) this.blend(cx + k, cy + j, c, v); }
    }
    return w;
  }
}
