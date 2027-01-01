/**
 * Signed-distance atlas of body markings. Each channel stores the distance to the edge of one
 * kind of marking, so edges stay sharp up close.
 */
import { type V2 } from './kit';
import { SEAM_REACH, seamFields, type Stroke } from './seams';

export const CH = { glass: 0, dark: 1, paintB: 2, seam: 3, metal: 4, paintC: 5, glow: 6, blink: 7 } as const;
export type Chan = keyof typeof CH;
/** Texels either side of an edge. Lamps keep more interior depth for their bezels and guides. */
export const SPREAD = 3;
export const GLOW_SPREAD = 6, MARGIN = 8;
export const SEAM_MIN = 1.3;
const spreadOf = (c: number) => (c === 6 ? GLOW_SPREAD : SPREAD);

export class Atlas {
  a: Uint8Array; b: Uint8Array;
  /** Skyline of packed views. */
  private sky: number[];
  used = 0;
  constructor(public w = 2048, public h = 2048) { this.a = new Uint8Array(w * h * 4); this.b = new Uint8Array(w * h * 4); this.sky = new Array(w / 8).fill(0); }
  private alloc(w: number, h: number): [number, number] {
    const pad = 8, n = Math.ceil((w + pad) / 8), N = this.sky.length;
    if (n > N) throw new Error('fleet atlas view too wide');
    let best = 0, top = Infinity;
    for (let i = 0; i + n <= N; i++) {
      let y = 0;
      for (let k = i; k < i + n; k++) if (this.sky[k] > y) y = this.sky[k];
      if (y + (h + pad) < top) { top = y + h + pad; best = i; }
    }
    if (top > this.h) throw new Error('fleet atlas full');
    for (let k = best; k < best + n; k++) this.sky[k] = top;
    this.used = Math.max(this.used, top);
    return [best * 8 + pad / 2, top - h - pad / 2];
  }
  view(u0: number, v0: number, u1: number, v1: number, ppm: number) {
    const w = Math.ceil((u1 - u0) * ppm) + 2 * MARGIN, h = Math.ceil((v1 - v0) * ppm) + 2 * MARGIN;
    const [x, y] = this.alloc(w, h);
    return new View(this, x, y, w, h, u0, v0, ppm);
  }
}

type Op = 'add' | 'sub';
type Field2 = (u: number, v: number) => number;

export class View {
  cur: Chan = 'glass'; op: Op = 'add';
  /** u in the atlas = sign * u + shift */
  sign = 1; shift = 0;
  /** Limits of the writable u range in atlas units. */
  clip: [number, number] = [-1e9, 1e9];
  also: View | null = null;
  /** Filled with the first round metal badge drawn on the centreline: [y, rx, ry]. */
  badge: number[] | null = null;
  /** Shut lines kept for the signed fields, in texels of this view. */
  strokes: Stroke[] | null = null;
  constructor(readonly at: Atlas, readonly x: number, readonly y: number, readonly w: number, readonly h: number,
    readonly u0: number, readonly v0: number, readonly ppm: number) {}
  /** Alias drawing with u' = sign * u + shift, optionally into a second view as well. */
  alias(sign: number, shift: number, clip: [number, number], also: View | null = null) {
    const v = new View(this.at, this.x, this.y, this.w, this.h, this.u0, this.v0, this.ppm);
    v.sign = sign; v.shift = shift; v.clip = clip; v.also = also; v.strokes = this.strokes;
    return v;
  }
  /** Stores the recorded shut lines as signed fields in the two unused paint channels. */
  writeSeams() {
    if (!this.strokes) return;
    const [p, q] = seamFields(this.strokes, this.w, this.h), W = this.at.w;
    const enc = (v: number) => Math.round(127.5 + (v / SEAM_REACH) * 127.5);
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const k = ((this.y + j) * W + this.x + i) * 4, o = j * this.w + i;
      this.at.a[k + 2] = enc(p[o]); this.at.b[k + 1] = enc(q[o]);
    }
  }
  on(c: Chan, op: Op = 'add') { this.cur = c; this.op = op; return this; }

  sdf(b0u: number, b0v: number, b1u: number, b1v: number, f: Field2, op: Op = this.op, ch: Chan = this.cur): View {
    this.also?.sdf(b0u, b0v, b1u, b1v, f, op, ch);
    const c = CH[ch], sp = spreadOf(c), ppm = this.ppm, pad = sp + 1, sg = this.sign, sh = this.shift;
    const ua = sg * b0u + sh, ub = sg * b1u + sh;
    const lo = Math.min(ua, ub), hi = Math.max(ua, ub), U = this.u0 - MARGIN / ppm, V = this.v0 - MARGIN / ppm;
    const i0 = Math.max(0, Math.floor((Math.max(lo, this.clip[0]) - U) * ppm) - pad, Math.floor((this.clip[0] - U) * ppm));
    const i1 = Math.min(this.w - 1, Math.ceil((Math.min(hi, this.clip[1]) - U) * ppm) + pad, Math.ceil((this.clip[1] - U) * ppm));
    const j0 = Math.max(0, Math.floor((b0v - V) * ppm) - pad), j1 = Math.min(this.h - 1, Math.ceil((b1v - V) * ppm) + pad);
    const buf = c < 4 ? this.at.a : this.at.b, off = c & 3, W = this.at.w, k2 = 255 / (2 * sp), add = op === 'add';
    for (let j = j0; j <= j1; j++) {
      const v = V + (j + 0.5) / ppm;
      let k = ((this.y + j) * W + this.x + i0) * 4 + off;
      for (let i = i0; i <= i1; i++, k += 4) {
        if (add ? buf[k] === 255 : buf[k] === 0) continue;
        const d = f((U + (i + 0.5) / ppm - sh) * sg, v) * ppm;
        let q = 127.5 - d * k2;
        if (!add) q = 255 - q;
        const val = q <= 0 ? 0 : q >= 255 ? 255 : q | 0;
        if (add ? val > buf[k] : val < buf[k]) buf[k] = val;
      }
    }
    return this;
  }
  rect(u0: number, v0: number, u1: number, v1: number, r = 0, grow = 0) {
    const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, hu = Math.abs(u1 - u0) / 2, hv = Math.abs(v1 - v0) / 2;
    r = Math.min(r, hu, hv);
    const g = grow > 0 ? grow : 0;
    return this.sdf(cu - hu - g, cv - hv - g, cu + hu + g, cv + hv + g, (u, v) => {
      const dx = Math.abs(u - cu) - hu + r, dy = Math.abs(v - cv) - hv + r;
      const mx = dx > 0 ? dx : 0, my = dy > 0 ? dy : 0;
      return Math.sqrt(mx * mx + my * my) + Math.min(Math.max(dx, dy), 0) - r - grow;
    });
  }
  ring(u0: number, v0: number, u1: number, v1: number, r = 0, w = 0.008) {
    return this.outline([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], r, w);
  }
  circle(cu: number, cv: number, r: number, ry = r) {
    const m = Math.min(r, ry);
    if (this.badge && !this.badge.length && cu === 0 && this.cur === 'metal' && this.op === 'add') this.badge.push(cv, r, ry);
    return this.sdf(cu - r, cv - ry, cu + r, cv + ry, (u, v) => (Math.hypot((u - cu) / r, (v - cv) / ry) - 1) * m);
  }
  /** Filled polygon with softened corners. */
  poly(pts: V2[], round = 0, grow = 0) {
    const p = round > 0 ? fillet(pts, round) : pts, b = bbox(p), g = Math.max(0, grow);
    return this.sdf(b[0] - g, b[1] - g, b[2] + g, b[3] + g, (u, v) => polyD(p, u, v) - grow);
  }
  line(pts: V2[], w = 0.008) {
    if (this.strokes && this.cur === 'seam' && this.op === 'add') {
      const k = this.ppm, U = this.u0 - MARGIN / k, V = this.v0 - MARGIN / k;
      this.strokes.push({ pts: pts.map(([u, v]): V2 => [(this.sign * u + this.shift - U) * k, (v - V) * k]), clip: [(this.clip[0] - U) * k, (this.clip[1] - U) * k] });
    }
    // seams are stored wider than drawn so filtering never breaks them; the shader thins them again
    const hw = Math.max(w / 2, (this.cur === 'seam' && this.op === 'add' ? SEAM_MIN : 0.4) / this.ppm);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      // split long segments to bound the work
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25));
      if (this.op === 'sub') { this.segSub(a, b, hw); continue; }
      for (let k = 0; k < n; k++) {
        const p: V2 = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], q: V2 = [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n];
        this.sdf(Math.min(p[0], q[0]) - hw, Math.min(p[1], q[1]) - hw, Math.max(p[0], q[0]) + hw, Math.max(p[1], q[1]) + hw, (u, v) => segD(u, v, p, q) - hw);
      }
    }
    return this;
  }
  private segSub(a: V2, b: V2, hw: number) {
    this.sdf(Math.min(a[0], b[0]) - hw, Math.min(a[1], b[1]) - hw, Math.max(a[0], b[0]) + hw, Math.max(a[1], b[1]) + hw, (u, v) => segD(u, v, a, b) - hw);
  }
  outline(pts: V2[], round = 0, w = 0.008, grow = 0) {
    const p = round > 0 ? fillet(pts, round) : pts;
    if (!grow) return this.line([...p, p[0]], w);
    const hw = Math.max(w / 2, 0.4 / this.ppm), b = bbox(p), f: Field2 = (u, v) => Math.abs(polyD(p, u, v) - grow) - hw;
    // restrict to boxes around edges, widened by the offset
    const e = Math.abs(grow) + hw;
    const seen = new Set<number>(), C = 0.2;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], c = p[(i + 1) % p.length];
      for (let x = Math.floor((Math.min(a[0], c[0]) - e - b[0]) / C); x <= Math.floor((Math.max(a[0], c[0]) + e - b[0]) / C); x++)
        for (let y = Math.floor((Math.min(a[1], c[1]) - e - b[1]) / C); y <= Math.floor((Math.max(a[1], c[1]) + e - b[1]) / C); y++) {
          const key = x * 4096 + y;
          if (seen.has(key)) continue;
          seen.add(key);
          this.sdf(b[0] + x * C, b[1] + y * C, b[0] + (x + 1) * C, b[1] + (y + 1) * C, f);
        }
    }
    return this;
  }
}

function bbox(p: V2[]) {
  let u0 = 1e9, v0 = 1e9, u1 = -1e9, v1 = -1e9;
  for (const [u, v] of p) { if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
  return [u0, v0, u1, v1];
}

export function segD(u: number, v: number, a: V2, b: V2) {
  const ex = b[0] - a[0], ey = b[1] - a[1], wx = u - a[0], wy = v - a[1];
  let t = (wx * ex + wy * ey) / (ex * ex + ey * ey || 1);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = wx - ex * t, dy = wy - ey * t;
  return Math.sqrt(dx * dx + dy * dy);
}

export function polyD(pts: V2[], u: number, v: number): number {
  const n = pts.length;
  let d = 1e18, inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = pts[i][0], ay = pts[i][1], bx = pts[j][0], by = pts[j][1];
    const ex = bx - ax, ey = by - ay, wx = u - ax, wy = v - ay;
    let t = (wx * ex + wy * ey) / (ex * ex + ey * ey || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = wx - ex * t, dy = wy - ey * t, q = dx * dx + dy * dy;
    if (q < d) d = q;
    if ((ay > v) !== (by > v) && u < ax + (ex * wy) / ey) inside = !inside;
  }
  return inside ? -Math.sqrt(d) : Math.sqrt(d);
}

/** Replace polygon corners with quadratic arcs. */
export function fillet(pts: V2[], r: number, seg = 4): V2[] {
  const out: V2[] = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], p = pts[i], b = pts[(i + 1) % n];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const t = Math.min(r, la * 0.45, lb * 0.45);
    const s: V2 = [p[0] + ((a[0] - p[0]) / la) * t, p[1] + ((a[1] - p[1]) / la) * t], e: V2 = [p[0] + ((b[0] - p[0]) / lb) * t, p[1] + ((b[1] - p[1]) / lb) * t];
    for (let k = 0; k <= seg; k++) {
      const q = k / seg, w0 = (1 - q) ** 2, w1 = 2 * q * (1 - q), w2 = q * q;
      out.push([w0 * s[0] + w1 * p[0] + w2 * e[0], w0 * s[1] + w1 * p[1] + w2 * e[1]]);
    }
  }
  return out;
}

export function chaikin(pts: V2[], it = 2, closed = false): V2[] {
  let p = pts;
  for (let k = 0; k < it; k++) {
    const q: V2[] = closed ? [] : [p[0]];
    const n = closed ? p.length : p.length - 1;
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    if (!closed) q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}
