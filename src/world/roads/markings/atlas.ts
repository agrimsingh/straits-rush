import { ATLAS, CHARS, cellOf, SYMBOL_L, SYMBOL_W, SYMBOLS, type Glyph } from './styles';

// Pure software rasteriser for the marking atlas: LTA-style elongated arrows and blocky road lettering.

type Ring = number[]; // x right, y forward

class Raster {
  constructor(readonly buf: Uint8Array) {}
  /** Scanline fill of a polygon in pixel space with 4x vertical supersampling. */
  fill(r: Ring) {
    const n = r.length / 2;
    let y0 = Infinity, y1 = -Infinity;
    for (let i = 1; i < r.length; i += 2) { y0 = Math.min(y0, r[i]); y1 = Math.max(y1, r[i]); }
    const xs: number[] = [], row = new Float32Array(ATLAS);
    const SS = 4;
    for (let py = Math.max(0, Math.floor(y0)); py < Math.min(ATLAS, Math.ceil(y1)); py++) {
      for (let s = 0; s < SS; s++) {
        const y = py + (s + 0.5) / SS; xs.length = 0;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n, ay = r[i * 2 + 1], by = r[j * 2 + 1];
          if (ay > y !== by > y) xs.push(r[i * 2] + ((r[j * 2] - r[i * 2]) * (y - ay)) / (by - ay));
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const a = Math.max(0, xs[k]), b = Math.min(ATLAS, xs[k + 1]);
          for (let px = Math.floor(a); px < b; px++) row[px] += (Math.min(b, px + 1) - Math.max(a, px)) / SS;
        }
      }
      for (let px = 0; px < ATLAS; px++) if (row[px] > 0) { const o = py * ATLAS + px; this.buf[o] = Math.min(255, this.buf[o] + Math.round(row[px] * 255)); row[px] = 0; }
    }
  }
}

const rect = (x0: number, y0: number, x1: number, y1: number): Ring => [x0, y0, x1, y0, x1, y1, x0, y1];
const mirror = (r: Ring): Ring => r.map((v, i) => (i % 2 ? v : -v));
const shift = (r: Ring, d: number): Ring => r.map((v, i) => (i % 2 ? v : v + d));

/** Ribbon along a polyline with given width. */
function ribbon(p: number[], w: number | ((t: number) => number)): Ring {
  const L: number[] = [], R: number[] = [], n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let dx = p[b * 2] - p[a * 2], dy = p[b * 2 + 1] - p[a * 2 + 1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const h = (typeof w === 'number' ? w : w(i / (n - 1))) / 2;
    L.push(p[i * 2] - dy * h, p[i * 2 + 1] + dx * h);
    R.unshift(p[i * 2] + dy * h, p[i * 2 + 1] - dx * h);
  }
  return [...L, ...R];
}
function bez(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, n = 10): number[] {
  const o: number[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push(u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2); }
  return o;
}
/** Tapered shaft with a long head, LTA type D. */
const straight = (len = 5.85, head = 2.3): Ring => [-0.15, 0.05, 0.15, 0.05, 0.06, 0.05 + len - head, 0.24, 0.05 + len - head, 0, 0.05 + len, -0.24, 0.05 + len - head, -0.06, 0.05 + len - head];

/** Right-turn branch leaving the shaft at y0. */
function branch(y0: number): Ring[] {
  return [
    [...bez(0.0, y0 - 0.3, 0.12, y0 + 0.45, 0.42, y0 + 0.8, 8), ...bez(0.42, y0 + 1.25, 0.1, y0 + 1.1, 0.0, y0 + 0.75, 8)],
    [0.36, y0 + 0.3, 0.78, y0 + 1.25, 0.36, y0 + 1.8],
  ];
}
/** Standalone right turn, LTA type A. */
function turn(): Ring[] {
  return [
    [-0.32, 0.5, -0.02, 0.5, -0.08, 3.0, ...bez(-0.08, 3.0, -0.05, 3.7, 0.15, 3.95, 6), ...bez(0.15, 4.5, -0.24, 4.2, -0.26, 3.0, 6)],
    [0.08, 3.25, 0.55, 4.5, 0.08, 5.4],
  ];
}

/** Right merge arrow, LTA type H. */
function merge(): Ring[] {
  return [
    ribbon(bez(-0.32, 0.6, -0.3, 3.0, 0.12, 4.2, 12), (t) => 0.18 - 0.06 * t),
    [0.42, 5.6, 0.42, 3.5, -0.3, 4.3],
  ];
}
function uturn(): Ring[] {
  const arc: number[] = [-0.35, 0.6];
  for (let i = 0; i <= 10; i++) { const a = Math.PI - (i / 10) * Math.PI; arc.push(Math.cos(a) * 0.35, 3.6 + Math.sin(a) * 1.1); }
  arc.push(0.35, 3.0);
  return [ribbon(arc, 0.18), [0.08, 3.2, 0.62, 3.2, 0.35, 1.6]];
}

/** Shapes in metres, x centred, y from 0 (tail) to SYMBOL_L (tip). */
function symbol(g: Glyph): Ring[] {
  switch (g) {
    case 'through': return [straight()];
    case 'right': return turn();
    case 'left': return turn().map(mirror);
    case 'through+right': return [straight(), ...branch(1.7)].map((r) => shift(r, -0.22));
    case 'left+through': return [straight(), ...branch(1.7)].map((r) => mirror(shift(r, -0.22)));
    case 'left+right': return [[-0.15, 0.6, 0.15, 0.6, 0.1, 3.4, -0.1, 3.4], ...branch(2.8), ...branch(2.8).map(mirror)];
    case 'left+through+right': return [straight(), ...branch(1.7), ...branch(1.7).map(mirror)];
    case 'mergeRight': return merge();
    case 'mergeLeft': return merge().map(mirror);
    case 'uturn': return uturn();
    case 'slightRight': return [ribbon([-0.2, 0.4, -0.2, 2.6, 0.12, 3.9], 0.18), [-0.2, 4.1, 0.42, 3.5, 0.6, 5.7]];
    case 'slightLeft': return symbol('slightRight').map(mirror);
    case 'giveWay': {
      // hollow triangle, apex toward the driver; content spans the full cell
      const X = 0.9, Y = 6;
      return [
        [-X, Y, X, Y, X * 0.62, Y * 0.8, -X * 0.62, Y * 0.8],
        [-X, Y, -0.06, 0, 0.06, 0, -X * 0.6, Y * 0.84],
        [X, Y, X * 0.6, Y * 0.84, -0.06, 0, 0.06, 0],
      ];
    }
    case 'tooth': return [[-0.9, 0, 0.9, 0, 0, 6]];
    case 'solid': return [rect(-0.9, 0, 0.9, SYMBOL_L)];
    default: { const never: never = g; return never; }
  }
}

// Blocky road font on a unit box. Strokes: [x0,y0,x1,y1,...] centrelines in 0..1 (y up).
const F: Record<string, number[][]> = {
  A: [[0, 0, 0.5, 1, 1, 0], [0.2, 0.35, 0.8, 0.35]],
  B: [[0, 0, 0, 1, 1, 1, 1, 0.5, 0, 0.5, 1, 0.5, 1, 0, 0, 0]],
  C: [[1, 0.8, 1, 1, 0, 1, 0, 0, 1, 0, 1, 0.2]],
  D: [[0, 0, 0, 1, 0.7, 1, 1, 0.85, 1, 0.15, 0.7, 0, 0, 0]],
  E: [[1, 1, 0, 1, 0, 0, 1, 0], [0, 0.5, 0.85, 0.5]],
  F: [[1, 1, 0, 1, 0, 0], [0, 0.5, 0.85, 0.5]],
  G: [[1, 0.82, 1, 1, 0, 1, 0, 0, 1, 0, 1, 0.45, 0.5, 0.45]],
  H: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 0.5, 1, 0.5]],
  I: [[0.5, 0, 0.5, 1], [0.1, 1, 0.9, 1], [0.1, 0, 0.9, 0]],
  J: [[1, 1, 1, 0, 0, 0, 0, 0.25]],
  K: [[0, 0, 0, 1], [1, 1, 0.1, 0.5, 1, 0]],
  L: [[0, 1, 0, 0, 1, 0]],
  M: [[0, 0, 0, 1, 0.5, 0.55, 1, 1, 1, 0]],
  N: [[0, 0, 0, 1, 1, 0, 1, 1]],
  O: [[0, 0, 0, 1, 1, 1, 1, 0, 0, 0]],
  P: [[0, 0, 0, 1, 1, 1, 1, 0.45, 0, 0.45]],
  Q: [[0, 0, 0, 1, 1, 1, 1, 0, 0, 0], [0.5, 0.25, 1, 0]],
  R: [[0, 0, 0, 1, 1, 1, 1, 0.5, 0, 0.5], [0.3, 0.5, 1, 0]],
  S: [[1, 0.82, 1, 1, 0, 1, 0, 0.5, 1, 0.5, 1, 0, 0, 0, 0, 0.18]],
  T: [[0, 1, 1, 1], [0.5, 1, 0.5, 0]],
  U: [[0, 1, 0, 0, 1, 0, 1, 1]],
  V: [[0, 1, 0.5, 0, 1, 1]],
  W: [[0, 1, 0.22, 0, 0.5, 0.6, 0.78, 0, 1, 1]],
  X: [[0, 0, 1, 1], [0, 1, 1, 0]],
  Y: [[0, 1, 0.5, 0.5, 1, 1], [0.5, 0.5, 0.5, 0]],
  Z: [[0, 1, 1, 1, 0, 0, 1, 0]],
  '0': [[0, 0, 0, 1, 1, 1, 1, 0, 0, 0]],
  '1': [[0.6, 0, 0.6, 1, 0.15, 0.85]],
  '2': [[0, 0.85, 0, 1, 1, 1, 1, 0.5, 0, 0.5, 0, 0, 1, 0]],
  '3': [[0, 1, 1, 1, 1, 0, 0, 0], [0.2, 0.5, 1, 0.5]],
  '4': [[0.75, 0, 0.75, 1, 0, 0.3, 1, 0.3]],
  '5': [[1, 1, 0, 1, 0, 0.55, 1, 0.55, 1, 0, 0, 0]],
  '6': [[1, 1, 0, 1, 0, 0, 1, 0, 1, 0.5, 0, 0.5]],
  '7': [[0, 1, 1, 1, 0.3, 0]],
  '8': [[0, 0, 0, 1, 1, 1, 1, 0, 0, 0], [0, 0.5, 1, 0.5]],
  '9': [[1, 0.5, 0, 0.5, 0, 1, 1, 1, 1, 0, 0, 0]],
  ':': [[0.5, 0.3, 0.5, 0.38], [0.5, 0.62, 0.5, 0.7]],
  '-': [[0, 0.5, 1, 0.5]],
};

/** Glyph strokes in pixel space. Vertical strokes ~20% of width, horizontal ~11% of height. */
function glyph(ch: string, w: number, h: number): Ring[] {
  const sx = w * (ch === 'M' || ch === 'W' ? 0.17 : ch === ':' ? 0.6 : 0.22), sy = h * 0.11;
  const X = (v: number) => sx / 2 + v * (w - sx), Y = (v: number) => sy / 2 + (1 - v) * (h - sy);
  const out: Ring[] = [];
  for (const s of F[ch]) for (let i = 0; i + 3 < s.length; i += 2) {
    const ax = X(s[i]), ay = Y(s[i + 1]), bx = X(s[i + 2]), by = Y(s[i + 3]);
    if (Math.abs(ax - bx) < 1e-3 || Math.abs(ay - by) < 1e-3) out.push(rect(Math.min(ax, bx) - sx / 2, Math.min(ay, by) - sy / 2, Math.max(ax, bx) + sx / 2, Math.max(ay, by) + sy / 2));
    else {
      // diagonal as a skewed bar of horizontal thickness sx
      const k = sx * 0.55;
      const cl = (v: number) => Math.max(0, Math.min(w, v));
      const ya = s[i + 1] === 0 || s[i + 1] === 1 ? (1 - s[i + 1]) * h : ay - Math.sign(by - ay) * sy * 0.5;
      const yb = s[i + 3] === 0 || s[i + 3] === 1 ? (1 - s[i + 3]) * h : by + Math.sign(by - ay) * sy * 0.5;
      out.push([cl(ax - k), ya, cl(ax + k), ya, cl(bx + k), yb, cl(bx - k), yb]);
    }
  }
  return out;
}

export function buildAtlas(): Uint8Array {
  const buf = new Uint8Array(ATLAS * ATLAS), R = new Raster(buf);
  for (const g of SYMBOLS) {
    const q = cellOf(g)!, w = q.w - 2 * q.pad, h = q.h - 2 * q.pad;
    for (const r of symbol(g)) R.fill(r.map((v, i) => (i % 2 ? q.y + q.pad + (1 - v / SYMBOL_L) * h : q.x + q.pad + (v / SYMBOL_W + 0.5) * w)));
  }
  for (const ch of CHARS) {
    const q = cellOf(ch)!;
    for (const r of glyph(ch, q.w - 2 * q.pad, q.h - 2 * q.pad)) R.fill(r.map((v, i) => (i % 2 ? q.y + q.pad + v : q.x + q.pad + v)));
  }
  return buf;
}
