// Mesh helpers shared by the frangipani and palm builders.
import { GeoBuilder, anyPerp, clamp01, cross, dot, len, madd, mix, mul, norm, sub, type Rng, type Surf, type V3 } from '../../../../core/build';
import type { AtlasCell, AtlasManifest, PlantLod } from '../../../../core/model';

export type Man = AtlasManifest & { cellStats?: Record<string, { cover: number }> };
export const UP: V3 = [0, 1, 0], GOLD = 2.39996;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const horiz = (a: number): V3 => [Math.cos(a), 0, Math.sin(a)];
export const perp = (d: V3, a: number): V3 => { const s = anyPerp(d); return madd(mul(s, Math.cos(a)), cross(d, s), Math.sin(a)); };
export const vary = (r: Rng, c: V3, v = 0.07): V3 => { const k = 1 + r.gauss() * v, h = r.gauss() * v; return [c[0] * k * (1 + h), c[1] * k, c[2] * k * (1 - h)]; };
export const along = (P: V3[], t: number): V3 => { const x = clamp01(t) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(x)); return mix(P[i], P[i + 1], x - i); };

export interface Wind { phase: number; osc: number; flutter: number }
export interface TubeO { sides: number; tint: V3 | ((f: number) => V3); ao?: number | ((f: number) => number); wind?: (f: number) => Partial<Wind>; cap?: boolean; off?: number; stretch?: number; shape?: (a: number, f: number) => number }

export class Kit {
  wood = new GeoBuilder(); leaf = new GeoBuilder();
  H = 10; C: V3 = [0, 8, 0]; up = 0.4; gain = 1; area = 0;
  constructor(public lod: number, public leaves: Man, public bark: Man) {}
  pick<T>(...a: T[]): T { return a[this.lod]; }
  cell(n: string): AtlasCell { const c = this.leaves.cells[n]; if (!c) throw new Error(`no cell ${n}`); return c; }
  radial(p: V3): V3 { return norm([p[0] - this.C[0], p[1] - this.C[1] + 1e-3, p[2] - this.C[2]]); }
  /** Crown-bent normal that keeps some of the leaf's own facing. */
  shade(p: V3, f: V3, k = 0.55): V3 {
    const r = this.radial(p);
    if (dot(f, [r[0], r[1] + 0.8, r[2]]) < 0) f = mul(f, -1);
    return norm([lerp(f[0], r[0], k), lerp(f[1], r[1], k) + this.up, lerp(f[2], r[2], k)]);
  }
  surf(p: V3, tint: V3, ao: number, w: Wind): Surf { return { tint: mul(tint, this.gain), ao, bend: clamp01(p[1] / this.H) * 0.8 + w.osc * 0.2, ...w }; }

  tube(strip: string, P: V3[], R: number[], o: TubeO) {
    const c = this.bark.cells[strip], [u0, , u1] = c.rect, vm = c.sizeM[1] * (o.stretch ?? 1), g = this.wood, n = P.length;
    let nr = anyPerp(norm(sub(P[1], P[0]))), d = 0;
    const start = g.count;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), t = norm(sub(P[b], P[a]));
      nr = norm(madd(nr, t, -dot(nr, t)));
      const bn = cross(t, nr), f = i / (n - 1), slope = Math.max(-1.5, Math.min(1.5, (R[b] - R[a]) / Math.max(1e-4, len(sub(P[b], P[a])))));
      if (i) d += len(sub(P[i], P[i - 1]));
      const w = { phase: 0, osc: 0, flutter: 0, ...o.wind?.(f) };
      const s: Surf = { tint: typeof o.tint === 'function' ? o.tint(f) : o.tint, ao: typeof o.ao === 'function' ? o.ao(f) : o.ao ?? 0.9, bend: clamp01(P[i][1] / this.H) * 0.8 + w.osc * 0.2, ...w };
      for (let k = 0; k <= o.sides; k++) {
        const an = (k / o.sides) * 2 * Math.PI, q = madd(mul(nr, Math.cos(an)), bn, Math.sin(an));
        g.vert(madd(P[i], q, R[i] * (o.shape?.(an, f) ?? 1)), madd(q, t, -slope), lerp(u0, u1, k / o.sides), d / vm + (o.off ?? 0), s);
      }
      if (i) for (let k = 0; k < o.sides; k++) { const v = start + (i - 1) * (o.sides + 1) + k; g.quad(v, v + 1, v + o.sides + 2, v + o.sides + 1); }
    }
    if (o.cap) {
      const r0 = g.count - o.sides - 1, t = norm(sub(P[n - 1], P[n - 2]));
      const w = { phase: 0, osc: 0, flutter: 0, ...o.wind?.(1) };
      const c0 = g.vert(madd(P[n - 1], t, R[n - 1] * 0.6), t, (u0 + u1) / 2, d / vm + (o.off ?? 0) + 0.01, { tint: typeof o.tint === 'function' ? o.tint(1) : o.tint, ao: typeof o.ao === 'function' ? o.ao(1) : o.ao ?? 0.9, bend: clamp01(P[n - 1][1] / this.H) * 0.8 + w.osc * 0.2, ...w });
      for (let k = 0; k < o.sides; k++) g.tri(r0 + k, r0 + k + 1, c0);
    }
  }

  private account(name: string, from: number) {
    const { pos: P, idx: I } = this.leaf; let s = 0;
    for (let i = from; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], u = P[c] - P[a], v = P[c + 1] - P[a + 1], w = P[c + 2] - P[a + 2];
      s += Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u);
    }
    this.area += 0.5 * s * (this.leaves.cellStats?.[name]?.cover ?? 0.5);
  }

  /** Grid over a cell: `at(i, j)` gives position, uv in cell space, normal and surface. */
  grid(name: string, cols: number, rows: number, at: (i: number, j: number) => [V3, number, number, V3, Surf]) {
    const [u0, v0, u1, v1] = this.cell(name).rect, g = this.leaf, base = g.count, from = g.idx.length;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const [p, s, t, n, sf] = at(i, j);
      g.vert(p, n, lerp(u0, u1, s), lerp(v0, v1, t), sf);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = base + j * (cols + 1) + i; g.quad(a, a + 1, a + cols + 2, a + cols + 1); }
    this.account(name, from);
  }

  /** Card over a cell, optionally domed around its centre. */
  card(name: string, at: V3, right: V3, up: V3, scale: number, dome: number, sf: (p: V3, e: number) => Surf, k = 0.6, seg = 0) {
    const c = this.cell(name), [u0, v0, u1, v1] = c.rect, [ps, pt] = c.pivot, w = c.sizeM[0] * scale, h = c.sizeM[1] * scale, n = norm(cross(right, up));
    const g = this.leaf, base = g.count, from = g.idx.length;
    const put = (s: number, t: number, e: number) => {
      const x = (s - ps) * w, y = (t - pt) * h, p = madd(madd(madd(at, right, x), up, y), n, dome * w * (0.5 - e));
      g.vert(p, this.shade(p, norm(madd(madd(n, right, (x / w) * dome * 2), up, (y / h) * dome * 2)), k), lerp(u0, u1, s), lerp(v0, v1, t), sf(p, e));
    };
    if (!seg) { [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([s, t]) => put(s, t, 0.6)); g.quad(base, base + 1, base + 2, base + 3); }
    else {
      put(0.5, 0.5, 0);
      for (let i = 0; i < seg; i++) { const a = ((i + 0.5) / seg) * 6.2832, q = 0.5 / Math.cos(Math.PI / seg) * 0.96; put(clamp01(0.5 + Math.cos(a) * q), clamp01(0.5 + Math.sin(a) * q), 1); }
      for (let i = 0; i < seg; i++) g.tri(base, base + 1 + i, base + 1 + ((i + 1) % seg));
    }
    this.account(name, from);
  }

  clearLeaf() { this.leaf = new GeoBuilder(); this.area = 0; }
  finish(): PlantLod { return { parts: [{ atlas: this.bark.id, geometry: this.wood.finish() }, { atlas: this.leaves.id, geometry: this.leaf.finish() }] }; }
}
