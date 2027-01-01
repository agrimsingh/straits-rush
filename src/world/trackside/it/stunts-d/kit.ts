// Materials and modelling helpers for built pads, rails and ramps.
import type { TrackSample } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { E, Frame, Geo, UP, add, cross, dot, len, lerp, mat, mul, norm, sub, type Mat, type V3 } from '../../geo';
import { Pen } from '../stunts/kit';
import { D } from './shader';

const mk = (c: number, pat: number, rough: number, metal = 0, glow = 0) => mat(c, { pat, rough, metal, glow, mode: E.none });

export const M = {
  steel: (c = 0x9a9ea2, metal = 0.5, rough = 0.5, wear = 0) => mk(c, D.steel, rough, metal, wear),
  coat: (c: number, rough = 0.55, wear = 0.2) => mk(c, D.steel, rough, 0.1, wear),
  tread: (c = 0x8d9194) => mk(c, D.tread, 0.55, 0.4),
  rubber: (c = 0x2c2c2d, grip = 0) => mk(c, D.rubber, 0.85, 0, grip),
  concrete: (c = 0xa8a49c, unit = 3) => mk(c, D.concrete, 0.88, 0, unit),
  wood: (c: number, bw = 0.16) => mk(c, D.wood, 0.78, 0, bw),
  beam: (c: number) => mk(c, D.wood, 0.78, 0, 0),
  paint: (c: number, glow = 0) => mk(c, D.paint, 0.65, 0, glow),
  led: (c: number, k = 0.8) => mk(c, D.led, 0.35, 0, k),
  bed: (c: number, cue: number) => mk(c, D.bed, 0.7, 0, cue),
  deck: (c: number, wood: boolean) => mk(c, D.deck, 0.8, 0, wood ? 1 : 0),
  hazard: (c = 0xc89a28, pitch = 0.6) => mk(c, D.hazard, 0.65, 0, pitch),
  rail: (c = 0xa4a8ac) => mk(c, D.rail, 0.42, 0.6),
  sheet: (c: number, wood = false) => mk(c, D.sheet, 0.8, 0, wood ? 1 : 0),
  board: (c: number, glow = 0.4) => mk(c, D.board, 0.55, 0, glow),
  hole: mat(0x101112, { rough: 1, ao: 0.3 }),
};

/** Muted cue colours carried by paint and lenses. */
export const C = { boost: 0x2fc8ae, ride: 0x8c6ae8, glide: 0xe8b030, amber: 0xc8922a, iron: 0x34373c, dark: 0x26282b };

export interface Out { near: Geo; far: Geo; shade: Geo; fx: Geo }
export const out = (): Out => ({ near: new Geo(), far: new Geo(), shade: new Geo(), fx: new Geo() });

export class Brush extends Pen {
  constructor(g: Geo, seed = 0, fine = true) { super(g, 0, seed, fine); }
  set(x = 0, y = 0, z = 0, seed = this.seed) { this.g.ext = [x, y, z, seed]; return this; }
  override use(w = 0, h = 0, seed = this.seed) { this.g.ext = [w, h, 0, seed]; return this; }

  /** Light bar from a to b, `w` wide across `side`, facing `n`. */
  led(a: V3, b: V3, side: V3, w: number, n: V3, m: Mat, phase = -1) {
    const L = len(sub(b, a)), h = w / 2, was = this.g.ext;
    this.g.ext = [0, 0, phase, was[3]];
    this.quad(add(a, side, -h), add(b, side, -h), add(b, side, h), add(a, side, h), n, m, [0, -1, L, -1, L, 1, 0, 1]);
    this.g.ext = was;
  }

  /** Round bar along a path with its crown at v = 0.5. */
  pipe(path: V3[], r: number, m: Mat, seg = 10, v0 = 0, pitch = 6, caps = false) {
    const g = this.g, was = g.ext, base = g.count, row = seg + 1;
    g.ext = [0, 0, pitch, was[3]];
    let acc = v0;
    path.forEach((p, i) => {
      if (i) acc += len(sub(p, path[i - 1]!));
      const t = norm(sub(path[Math.min(i + 1, path.length - 1)]!, path[Math.max(i - 1, 0)]!)), s = norm(cross(t, UP)), u = cross(s, t);
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2 - Math.PI / 2, n = add(mul(s, Math.cos(a)), u, Math.sin(a));
        g.vert(add(p, n, r), n, acc, k / seg, m, 0.7 + 0.3 * Math.max(0, Math.sin(a) + 0.3));
      }
    });
    const P = (i: number): V3 => [g.pos.a[i * 3]!, g.pos.a[i * 3 + 1]!, g.pos.a[i * 3 + 2]!];
    const k0 = base + (seg >> 2), flip = dot(cross(sub(P(k0 + 1), P(k0)), sub(P(k0 + row), P(k0))), [g.nrm.a[k0 * 3]!, g.nrm.a[k0 * 3 + 1]!, g.nrm.a[k0 * 3 + 2]!]) < 0;
    for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < seg; k++) {
      const q = base + i * row + k;
      if (flip) g.idx.push(q, q + row + 1, q + 1, q, q + row, q + row + 1); else g.idx.push(q, q + 1, q + row + 1, q, q + row + 1, q + row);
    }
    g.ext = was;
    if (caps) for (const [i, j] of [[0, 1], [path.length - 1, path.length - 2]] as const) {
      const n = norm(sub(path[i]!, path[j]!));
      for (let k = 0; k < seg; k++) this.tri(path[i]!, P(base + i * row + k), P(base + i * row + k + 1), n, M.coat(C.iron));
    }
  }

  /** Small domed road stud. */
  stud(p: V3, f: Frame, m: Mat, lens: Mat, phase = -1) {
    const c = new Frame(p, f.x, f.y, f.z);
    this.quad(c.p(-0.07, 0, 0.1), c.p(0.07, 0, 0.1), c.p(0.05, 0.035, 0.04), c.p(-0.05, 0.035, 0.04), add(c.y, c.z), m);
    this.quad(c.p(-0.05, 0.035, 0.04), c.p(0.05, 0.035, 0.04), c.p(0.05, 0.035, -0.04), c.p(-0.05, 0.035, -0.04), c.y, m);
    this.quad(c.p(-0.07, 0, -0.1), c.p(0.07, 0, -0.1), c.p(0.05, 0.035, -0.04), c.p(-0.05, 0.035, -0.04), add(c.y, c.z, -1), m);
    for (const s of [-1, 1]) this.quad(c.p(s * 0.07, 0, 0.1), c.p(s * 0.07, 0, -0.1), c.p(s * 0.05, 0.035, -0.04), c.p(s * 0.05, 0.035, 0.04), mul(c.x, s), m);
    this.led(c.p(-0.04, 0.022, 0.068), c.p(0.04, 0.022, 0.068), norm(add(mul(c.y, 0.5), c.z, -0.86)), 0.03, add(c.y, c.z), lens, phase);
  }
}

/** Cached cross-sections over [s0, s1] of a path. */
export class Patch {
  private rows: TrackSample[];
  readonly n: number;
  constructor(readonly ctx: Ctx, readonly pi: PathInfo, readonly s0: number, readonly s1: number, readonly d = 0, step = 0.5) {
    this.n = Math.max(2, Math.ceil((s1 - s0) / step));
    this.rows = Array.from({ length: this.n + 1 }, (_, i) => ctx.frameAt(pi, lerp(s0, s1, i / this.n)));
  }
  get L() { return this.s1 - this.s0; }
  /** Point `y` metres along, `x` to the left of the centre and `h` up. */
  at(x: number, y: number, h = 0): V3 {
    const f = Math.min(this.n, Math.max(0, (y / this.L) * this.n)), i = Math.min(this.n - 1, Math.floor(f)), t = f - i;
    const a = Ctx.pt(this.rows[i]!, this.d + x, h), b = Ctx.pt(this.rows[i + 1]!, this.d + x, h);
    const o = y - (f / this.n) * this.L;
    const p: V3 = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    if (Math.abs(o) > 1e-6) { const q = this.rows[o < 0 ? 0 : this.n]!; p[0] -= Math.sin(q.heading) * o; p[2] -= Math.cos(q.heading) * o; }
    return p;
  }
  row(y: number) { return this.rows[Math.min(this.n, Math.max(0, Math.round((y / this.L) * this.n)))]!; }
  frame(x: number, y: number, h = 0) { return Frame.at(this.at(x, y, h), this.row(y).heading); }
  fwd(y: number): V3 { const q = this.row(y); return [-Math.sin(q.heading), 0, -Math.cos(q.heading)]; }
  left(y: number): V3 { const q = this.row(y); return [-Math.cos(q.heading), 0, Math.sin(q.heading)]; }
}

type Surf = (x: number, y: number, h: number) => V3;

/**
 * Raised slab over a quadrilateral in patch space, given counter-clockwise or not as [x, y] corners.
 * `h0` and `h1` are its foot and top; `inset` bevels the top edge.
 */
export function slab(p: Brush, S: Surf, c: [number, number][], h0: number, h1: number, top: Mat, side: Mat = top, inset = 0, uv?: (x: number, y: number) => [number, number], segs = 1) {
  const cx = c.reduce((a, q) => a + q[0], 0) / c.length, cy = c.reduce((a, q) => a + q[1], 0) / c.length;
  const inner = c.map(([x, y]): [number, number] => { const l = Math.hypot(cx - x, cy - y) || 1, k = Math.min(0.5, (inset * 1.4) / l); return [x + (cx - x) * k, y + (cy - y) * k]; });
  const T = uv ?? ((x: number, y: number): [number, number] => [x, y]);
  const mid = S(cx, cy, h0);
  const lerp2 = (a: [number, number], b: [number, number], t: number): [number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const q = [lerp2(inner[0]!, inner[3]!, t0), lerp2(inner[1]!, inner[2]!, t0), lerp2(inner[1]!, inner[2]!, t1), lerp2(inner[0]!, inner[3]!, t1)];
    p.quad(S(q[0]![0], q[0]![1], h1), S(q[1]![0], q[1]![1], h1), S(q[2]![0], q[2]![1], h1), S(q[3]![0], q[3]![1], h1), UP, top, q.flatMap((v) => T(v[0], v[1])));
  }
  if (h1 - h0 < 1e-4) return;
  for (let k = 0; k < 4; k++) {
    const a = c[k]!, b = c[(k + 1) % 4]!, A = inner[k]!, B = inner[(k + 1) % 4]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = k % 2 ? segs : 1;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, a0 = lerp2(a, b, t0), b0 = lerp2(a, b, t1), A0 = lerp2(A, B, t0), B0 = lerp2(A, B, t1);
      const o = S(a0[0], a0[1], h0), e = S(b0[0], b0[1], h0), dir = sub(add(o, e), mul(mid, 2));
      p.quad(o, e, S(B0[0], B0[1], h1), S(A0[0], A0[1], h1), [dir[0], inset * 20, dir[2]], side, [t0 * L, 0, t1 * L, 0, t1 * L, h1 - h0, t0 * L, h1 - h0], 0.65, 1);
    }
  }
}

export const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Soft contact shade from the dark edge `a` out to `b`. */
export function shadeStrip(g: Geo, a: V3[], b: V3[], k = 1) {
  if (a.length < 2) return;
  const base = g.count, m = [5, 1, 1, k], z = [0, 0, 0, 0], c: V3 = [0, 0, 0];
  const up = cross(sub(b[0]!, a[0]!), sub(b[1]!, a[0]!))[1] > 0;
  a.forEach((p, i) => {
    g.raw(add(p, UP, 0.03), UP, 0, i, c, m, z); g.raw(add(b[i]!, UP, 0.03), UP, 1, i, c, m, z);
    if (i) { const q = base + (i - 1) * 2; if (up) g.idx.push(q, q + 1, q + 3, q, q + 3, q + 2); else g.idx.push(q, q + 3, q + 1, q, q + 2, q + 3); }
  });
}
