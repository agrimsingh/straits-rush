// Tiny antialiased software canvas with a stroke font.
import { encodeJpeg } from './jpeg';

export type RGB = [number, number, number];
export const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;

// Glyphs on a 4x6 grid: pairs of digits "xy", strokes split by spaces.
const G: Record<string, string> = {
  A: '0602204246 0333', B: '06003041423303 3344453606', C: '4130100105163645', D: '06002041452006', E: '40000646 0333', F: '400006 0333',
  G: '41301001051636454323', H: '0006 4046 0343', I: '1030 2026 1636', J: '4045361605', K: '0006 4003 1346', L: '000646', M: '0600234046',
  N: '06004640', O: '103041453616050110', P: '06003041423303', Q: '103041453616050110 2446', R: '06003041423303 2346', S: '413010010213334445361605',
  T: '0040 2026', U: '000516364540', V: '002640', W: '0016233640', X: '0046 4006', Y: '002340 2326', Z: '00400646',
  '0': '103041453616050110', '1': '112026 1636', '2': '01103041420646', '3': '01103041423313 334445361605', '4': '36300343', '5': '400002324344361605',
  '6': '30100205163645443303', '7': '004016', '8': '1302011030414233130405163645443313', '9': '16364441301001021343',
  '.': '2526', ',': '2516', ':': '2222 2525', '-': '1333', '+': '0343 2125', '=': '0242 0444', '_': '0646', '/': '0640', '%': '0640 0001 4546',
  '(': '30111636', ')': '10313616', '#': '1016 3036 0242 0444', '?': '01103041422324 2626', "'": '2021',
};

export const PALETTE: RGB[] = ['#4c9be8', '#f28e2b', '#59c36a', '#e15759', '#b07aa1', '#76c7c0', '#edc948', '#ff9da7', '#9c755f', '#a0cbe8', '#8cd17d', '#c9c9c9'].map(hex);

export class Canvas {
  readonly px: Uint8Array;
  constructor(readonly w: number, readonly h: number, bg: RGB) {
    this.px = new Uint8Array(w * h * 3);
    for (let i = 0; i < this.px.length; i += 3) { this.px[i] = bg[0]; this.px[i + 1] = bg[1]; this.px[i + 2] = bg[2]; }
  }
  blend(x: number, y: number, c: RGB, a: number) {
    if (a <= 0 || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3, p = this.px;
    p[i] += (c[0] - p[i]) * a; p[i + 1] += (c[1] - p[i + 1]) * a; p[i + 2] += (c[2] - p[i + 2]) * a;
  }
  /** Walk pixels near a segment with coverage. */
  private span(x0: number, y0: number, x1: number, y1: number, wd: number, f: (x: number, y: number, a: number) => void) {
    const r = wd / 2, dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1e-9;
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - r - 1)), maxY = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1) + r + 1));
    for (let y = minY; y <= maxY; y++)
      for (let x = Math.max(0, Math.floor(Math.min(x0, x1) - r - 1)), X = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1) + r + 1)); x <= X; x++) {
        const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2));
        const a = Math.min(1, r + 0.5 - Math.hypot(x - x0 - dx * t, y - y0 - dy * t));
        if (a > 0) f(x, y, a);
      }
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, wd = 1.5, a = 1) { this.span(x0, y0, x1, y1, wd, (x, y, k) => this.blend(x, y, c, k * a)); }
  dot(x: number, y: number, r: number, c: RGB, a = 1) { this.line(x, y, x, y, c, r * 2, a); }
  rect(x: number, y: number, w: number, h: number, c: RGB, a = 1) {
    for (let j = Math.round(y); j < Math.round(y + h); j++) for (let i = Math.round(x); i < Math.round(x + w); i++) this.blend(i, j, c, a);
  }
  path(p: [number, number][], c: RGB, wd = 1.5, a = 1) {
    if (a >= 1) { for (let i = 1; i < p.length; i++) this.line(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1], c, wd); return; }
    // Translucent paths go through a mask so joints do not double up.
    const m = new Map<number, number>();
    for (let i = 1; i < p.length; i++) this.span(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1], wd, (x, y, k) => { const o = y * this.w + x; if (k > (m.get(o) ?? 0)) m.set(o, k); });
    for (const [o, k] of m) this.blend(o % this.w, (o / this.w) | 0, c, k * a);
  }
  glow(cx: number, cy: number, r: number, c: RGB, a: number) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d < 1) this.blend(x, y, c, a * (1 - d) * (1 - d));
    }
  }
  textWidth(s: string, size: number) { return (s.length * 6 - 2) * (size / 6); }
  text(s: string, x: number, y: number, size: number, c: RGB, align: 'l' | 'c' | 'r' = 'l') {
    const k = size / 6, wd = this.textWidth(s, size);
    let cx = align === 'l' ? x : align === 'c' ? x - wd / 2 : x - wd;
    for (const ch of s.toUpperCase()) {
      if (ch !== ' ') for (const st of (G[ch] ?? G['?']).split(' ')) {
        for (let i = 0; i + 3 < st.length; i += 2) this.line(cx + +st[i] * k, y + +st[i + 1] * k, cx + +st[i + 2] * k, y + +st[i + 3] * k, c, Math.max(1.1, k * 0.7));
      }
      cx += 6 * k;
    }
  }
  jpeg() { return encodeJpeg(this.w, this.h, this.px); }
}
