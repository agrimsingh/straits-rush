// Small meshing kit for potted plants. Leaf shapes are cut from cells of the shared hero-c atlases.
import { GeoBuilder, Rng, add, clamp01, cross, dot, len, madd, mix, mul, norm, rotate, sub, type Surf, type V3 } from '../../core/build';
import type { AtlasCell, AtlasLookup, PlantLod } from '../../core/model';
import spans from './spans.json';

export const CITY = 'hero-c/city', SHRUBS = 'hero-c/shrubs';
export const UP: V3 = [0, 1, 0], TAU = Math.PI * 2, GOLD = 2.39996;
export const az = (a: number, e = 0): V3 => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
export const perp = (d: V3, n: V3): V3 => { const q = madd(n, d, -dot(n, d)); return len(q) < 1e-3 ? norm(cross(d, [0.3, 0.1, 0.9])) : norm(q); };
export const vary = (r: Rng, b: V3, k = 1): V3 => { const v = 1 + r.gauss() * 0.07 * k, h = r.gauss() * 0.05 * k; return [b[0] * v * (1 + h), b[1] * v, b[2] * v * (1 - h)]; };
export const times = (a: V3, b: V3): V3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export function curve(a: V3, b: V3, bow: V3, n = 3): V3[] {
  const c = add(mix(a, b, 0.5), bow);
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return mix(mix(a, c, t), mix(c, b, t), t); });
}

interface Src { atlas: string; c: AtlasCell }

/** Stem colours as multipliers of the neutral bark cell. */
export const WOOD: V3 = [0.52, 0.41, 0.33], CANE: V3 = [0.6, 0.47, 0.35], STALK: V3 = [0.2, 0.3, 0.13];

export class Kit {
  private parts = new Map<string, GeoBuilder>();
  private src = new Map<string, Src>();
  g!: GeoBuilder;
  /** Share of each normal taken from the outward direction of the whole plant. */
  round = 0.35;
  centre: V3 = [0, 0.4, 0];
  constructor(look: AtlasLookup, atlases: string[], readonly H: number, readonly lod: number) {
    for (const atlas of atlases) for (const [k, c] of Object.entries(look(atlas).cells)) if (!this.src.has(k)) this.src.set(k, { atlas, c });
  }
  use(name: string): AtlasCell {
    const s = this.src.get(name);
    if (!s) throw new Error(`missing atlas cell ${name}`);
    let g = this.parts.get(s.atlas);
    if (!g) this.parts.set(s.atlas, (g = new GeoBuilder()));
    this.g = g;
    return s.c;
  }
  vert(c: AtlasCell, p: V3, n: V3, s: number, t: number, tint: V3, ao: number, flutter = 0, phase = 0) {
    const [u0, v0, u1, v1] = c.rect;
    const out = norm(add(sub(p, this.centre), [0, 0.25, 0]));
    const sf: Surf = { tint, ao, bend: clamp01(p[1] / this.H), phase, flutter, osc: flutter * 0.6 };
    return this.g.vert(p, norm(mix(n, out, this.round)), u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, sf);
  }
  finish(): PlantLod { return { parts: [...this.parts].map(([atlas, geometry]) => ({ atlas, geometry: geometry.finish() })) }; }

  /** Tapered tube. */
  stem(pts: V3[], r0: number, r1: number, col: V3, sides = 5, ao = 0.7) {
    const c = this.use('bark3'), base = this.g.count;
    if (this.lod > 0) { pts = this.lod > 1 || pts.length < 3 ? [pts[0], pts[pts.length - 1]] : [pts[0], pts[pts.length >> 1], pts[pts.length - 1]]; sides = 3; }
    const W = sides + 1;
    const a0 = perp(norm(sub(pts[pts.length - 1], pts[0])), [0.31, 0.2, 0.93]);
    pts.forEach((p, i) => {
      const f = i / (pts.length - 1), t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      const a = perp(t, a0), b = cross(t, a), r = r0 + (r1 - r0) * f;
      for (let k = 0; k <= sides; k++) {
        const d = add(mul(a, Math.cos((k / sides) * TAU)), mul(b, Math.sin((k / sides) * TAU)));
        this.g.vert(madd(p, d, r), d, c.rect[0] + (c.rect[2] - c.rect[0]) * (k / sides), c.rect[1] + (c.rect[3] - c.rect[1]) * f,
          { tint: col, ao, bend: clamp01(p[1] / this.H), phase: 0, flutter: 0, osc: 0 });
      }
      if (i) for (let k = 0; k < sides; k++) { const q = base + (i - 1) * W + k; this.g.quad(q, q + 1, q + W + 1, q + W); }
    });
  }

  /** Flat card. `size` is the height of its opaque extent in metres. */
  card(name: string, at: V3, up: V3, face: V3, size: number, tint: V3, ao: (p: V3) => number, o: { mirror?: boolean; phase?: number; centred?: boolean; n?: V3 } = {}) {
    const c = this.use(name), O = c.outline ?? [[0, 0], [1, 0], [1, 1], [0, 1]];
    const xs = O.map((q) => q[0]), ys = O.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = size / ((y1 - y0) * c.sizeM[1]), w = c.sizeM[0] * k, h = c.sizeM[1] * k;
    const [ps, pt] = o.centred ? [(x0 + x1) / 2, (y0 + y1) / 2] : c.pivot;
    const right = norm(cross(up, face)), fn = cross(right, up), sx = o.mirror ? -1 : 1;
    const poly: number[][] = this.lod === 0 ? O : [[x0 + (x1 - x0) * 0.12, y0], [x1 - (x1 - x0) * 0.12, y0], [x1, y1 - (y1 - y0) * 0.08], [x0, y1 - (y1 - y0) * 0.08]];
    const base = this.g.count;
    for (const [s, t] of poly) {
      const p = madd(madd(at, right, (s - ps) * w * sx), up, (t - pt) * h);
      this.vert(c, p, o.n ?? norm(add(fn, [0, 0.5, 0])), s, t, tint, ao(p), clamp01((t - y0) / (y1 - y0)) * 0.7, o.phase);
    }
    for (let i = 1; i < poly.length - 1; i++) o.mirror ? this.g.tri(base, base + i + 1, base + i) : this.g.tri(base, base + i, base + i + 1);
  }
}

/** Opaque span of a borrowed cell at height t. */
function span(name: string, t: number): [number, number, number] {
  const R = (spans as Record<string, number[][]>)[name];
  let i = 0;
  while (i < R.length - 2 && R[i + 1][0] < t) i++;
  const a = R[i], b = R[i + 1], f = clamp01((t - a[0]) / (b[0] - a[0]));
  return [a[1] + (b[1] - a[1]) * f, a[2], a[3] + (b[3] - a[3]) * f];
}
/** Cell-space uv for a point (x -1..1 across, t 0..1 along) inside the opaque part of a cell. */
export function inside(name: string, x: number, t: number, t0: number, t1: number): [number, number] {
  const v = t0 + (t1 - t0) * clamp01(t), [l, c, r] = span(name, v);
  return [x < 0 ? c + (c - l) * x : c + (r - c) * x, v];
}

export interface Spine { at: V3; a: number; L: number; rise: number; fall: number; roll?: number; twist?: number }
/** Frame on a curved midrib: position, side and upper normal. */
export function spine(b: Spine, t: number): [V3, V3, V3] {
  const N = 8, e = (u: number) => b.rise - b.fall * Math.pow(Math.max(0, u), 1.3);
  let p = b.at;
  for (let i = 0; i < N; i++) p = madd(p, az(b.a, e(((i + 0.5) / N) * t)), (b.L * t) / N);
  const d = az(b.a, e(t)), side = rotate(norm(cross(d, UP)), d, (b.roll ?? 0) + (b.twist ?? 0) * t);
  return [p, side, cross(side, d)];
}

export interface Strap extends Spine {
  src: string; W: number; shape: (t: number) => number; fold: number; cols: number[]; rows: number;
  /** Colour at (x across, t along, band). A repeated column makes a hard edge between bands. */
  tint: (x: number, t: number, band: number) => V3; ao: (t: number) => number; phase: number; range?: [number, number];
  /** How far across the borrowed cell the surface reaches. */
  reach?: number;
  /** Another cell for some bands. */
  alt?: { src: string; bands: number[]; range: [number, number] };
}
/** A leaf whose outline is geometry; its surface is stretched over the inside of a borrowed cell. */
export function strap(K: Kit, b: Strap) {
  const k = b.reach ?? 0.95, frames = Array.from({ length: b.rows + 1 }, (_, j) => spine(b, j / b.rows));
  let band = 0;
  for (let i0 = 0, i1 = 0; i0 < b.cols.length; i0 = ++i1, band++) {
    while (i1 + 1 < b.cols.length && b.cols[i1 + 1] !== b.cols[i1]) i1++;
    const alt = b.alt?.bands.includes(band) ? b.alt : undefined, src = alt?.src ?? b.src, [t0, t1] = alt?.range ?? b.range ?? [0.14, 0.82];
    const c = K.use(src), base = K.g.count, n = i1 - i0 + 1;
    frames.forEach(([p, s, up], j) => {
      const t = j / b.rows, hw = (b.W / 2) * b.shape(t);
      for (let i = i0; i <= i1; i++) {
        const x = b.cols[i], o = x * hw, [u, v] = inside(src, x * k, t, t0, t1);
        K.vert(c, madd(madd(p, s, o), up, Math.abs(o) * b.fold), norm(add(madd(up, s, -x * b.fold * 1.2), [0, 0.45, 0])), u, v, b.tint(x, t, band), b.ao(t), t, b.phase);
      }
      if (j) for (let i = 0; i < n - 1; i++) { const q = base + (j - 1) * n + i; K.g.quad(q, q + 1, q + n + 1, q + n); }
    });
  }
}

/** Half outline of a monstera blade, from the basal lobe round to the tip: [across, along]. */
const HEART: [number, number][] = [[0.3, -0.17], [0.55, -0.19], [0.82, -0.08], [0.98, 0.14], [1, 0.38], [0.87, 0.6], [0.62, 0.79], [0.3, 0.93], [0, 1]];
function heart(u: number): [number, number] {
  const f = clamp01(u) * (HEART.length - 1), i = Math.min(HEART.length - 2, Math.floor(f)), w = f - i;
  return [HEART[i][0] + (HEART[i + 1][0] - HEART[i][0]) * w, HEART[i][1] + (HEART[i + 1][1] - HEART[i][1]) * w];
}

export interface Blade extends Spine { W: number; tint: V3; phase: number; ao: number; lobes: number; holes: number; seed: number; whole?: boolean }
/**
 * Monstera leaf. Lobes fan out from the midrib to a heart-shaped outline; gaps between them are the
 * splits, and an opening near the midrib on some lobes forms the holes.
 */
export function monstera(K: Kit, b: Blade) {
  const r = new Rng(b.seed), src = 'alo0', c = K.use(src);
  const frames = Array.from({ length: 13 }, (_, i) => spine(b, i / 12));
  const back = cross(frames[0][2], frames[0][1]);
  const put = (x: number, t: number, lift = 0) => {
    const f = clamp01(t) * 12, i = Math.min(11, Math.floor(f)), u = f - i;
    let p = mix(frames[i][0], frames[i + 1][0], u);
    const s = norm(mix(frames[i][1], frames[i + 1][1], u)), n = norm(mix(frames[i][2], frames[i + 1][2], u));
    if (t < 0) p = madd(p, back, t * b.L);
    const ax = Math.abs(x), o = (x * b.W) / 2, droop = -0.22 * ax * Math.abs(o) + lift;
    // Keep the veins of the borrowed cell near their own proportions.
    const [su, sv] = inside(src, x * 0.95, (t + 0.2) / 1.2, 0.41, 0.84);
    return K.vert(c, madd(madd(p, s, o), n, droop), norm(add(madd(n, s, x * 0.45), [0, 0.4, 0])), su, sv, b.tint, Math.min(1, b.ao + 0.12 * ax), clamp01(0.3 + t * 0.4 + ax * 0.3), b.phase);
  };
  // Far away each half is one closed fan.
  const far = K.lod === 2, whole = b.whole || far;
  const N = b.lobes, end = far ? 1 : 0.86, rib = (u: number) => u * 0.84;
  for (const sd of [-1, 1]) {
    const quad = (p: number, q: number, s: number, w: number) => (sd > 0 ? K.g.quad(p, q, s, w) : K.g.quad(p, w, s, q));
    const off = sd > 0 && !whole ? 0.3 : 0, edge = (i: number) => (i <= 0 ? 0 : i >= N ? end : ((i - off) / N) * end);
    const depth = Array.from({ length: N + 1 }, () => r.range(0.32, 0.45));
    for (let i = 0; i < N; i++) {
      const ua = edge(i), ub = edge(i + 1), du = ub - ua;
      const gap = whole ? 0 : r.range(0.12, 0.18), split = depth[i], lenK = whole ? 1 : r.range(0.96, 1.03);
      const hole = !whole && b.holes > 0 && i > 0 && i < N - 1 && r.chance(b.holes);
      // f runs from the midrib to the outline, g across the lobe. Splits keep a near-constant width.
      const at = (f: number, g: number, shift = 0, from = split) => {
        const cut = whole ? 0 : clamp01((f - from) / (1 - from)), open = Math.min(1, cut * 4) * Math.min(2, 0.8 / Math.max(f, 0.4));
        const inset = (g < 0.5 ? (i ? gap : 0) : -gap) * open * Math.abs(g - 0.5) * 2;
        const [hx, ht] = heart(ua + du * (g + shift + inset)), t0 = rib(ua + du * (g + shift)), k = f * (1 + (lenK - 1) * cut);
        // Lobes curve gently toward the tip.
        const bow = 0.06 * Math.sin(f * Math.PI) * (1 - (ua + du * (g + shift)) / end);
        return put(sd * hx * k, t0 + (ht - t0) * k - bow, whole ? 0 : 0.006 * Math.sin(g * Math.PI) * f);
      };
      if (far) { const [p, q, w] = [at(0, 0.5), at(1, 0), at(1, 1)]; sd > 0 ? K.g.tri(p, q, w) : K.g.tri(p, w, q); continue; }
      if (K.lod > 0) { quad(at(0, 0), at(1, 0.05), at(1, 0.95), at(0, 1)); continue; }
      // Neighbouring lobes share the depth of the split between them.
      const s1 = depth[i + 1], A0 = at(0, 0), A1 = at(0, 1), B0 = at(split, 0), B1 = at(s1, 1, 0, s1);
      if (hole) {
        const h0 = at(0.1, 0.5), h1 = at(split * 0.95, 0.5), lo = at(split * 0.6, 0.5, -0.16), hi = at(split * 0.6, 0.5, 0.16);
        quad(A0, B0, lo, h0); quad(B0, B1, h1, lo); quad(B1, A1, hi, h1); quad(A1, A0, h0, hi);
      } else quad(A0, B0, B1, A1);
      if (whole) { const C0 = at(0.7, 0), C1 = at(0.7, 1); quad(B0, C0, C1, B1); quad(C0, at(1, 0), at(1, 1), C1); continue; }
      const C0 = at(split + (1 - split) * 0.3, 0), C1 = at(s1 + (1 - s1) * 0.3, 1, 0, s1), D0 = at(0.92, 0.08), D1 = at(0.92, 0.92, 0, s1);
      quad(B0, C0, C1, B1); quad(C0, D0, D1, C1);
      // Tapered end.
      const E = at(1, 0.6); sd > 0 ? K.g.tri(D0, E, D1) : K.g.tri(D0, D1, E);
    }
  }
  if (far) return;
  const [hx, ht] = heart(end), [mx, mt] = heart((end + 1) / 2);
  const t0 = put(0, rib(end)), l0 = put(-hx, ht), r0 = put(hx, ht), l1 = put(-mx, mt), r1 = put(mx, mt), tip = put(0, 1);
  K.g.tri(l0, t0, l1); K.g.tri(t0, r0, r1); K.g.tri(l1, t0, r1); K.g.tri(l1, r1, tip);
}
