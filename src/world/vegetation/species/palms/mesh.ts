import { GeoBuilder, add, anyPerp, bakeOcclusion, boundsOf, clamp01, cross, dot, len, madd, mix, mul, norm, sub, type Rng, type Surf, type V3 } from '../../core/build';
import type { AtlasCell, AtlasLookup, AtlasManifest, PlantLod } from '../../core/model';
import { COVER, BARK, FALLBACK, LEAVES } from './cells';

export const UP: V3 = [0, 1, 0];
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const horiz = (az: number): V3 => [Math.cos(az), 0, Math.sin(az)];
export const elev = (az: number, e: number): V3 => [Math.cos(az) * Math.cos(e), Math.sin(e), Math.sin(az) * Math.cos(e)];
export const GOLD = 2.39996;

export interface TubeO {
  sides: number; tint?: V3 | ((f: number, p: V3) => V3); ao?: (f: number) => number;
  sx?: number; sz?: number; ref?: V3; vOff?: number; cap?: boolean; capEnd?: number;
  wind?: (f: number, p: V3) => Partial<Surf>; wob?: number;
  /** Cross-section scale per angle. */
  shape?: (ang: number, f: number) => number;
  stretchV?: number;
}

export class Kit {
  wood = new GeoBuilder();
  leaf = new GeoBuilder();
  H = 10;
  /** Crown volume used for transfer normals. */
  C: V3 = [0, 8, 0];
  cScale: V3 = [1, 1, 1];
  upBias = 0.35;
  bendTop = 0.8;
  private cells: Record<string, AtlasCell>;
  private strips: Record<string, AtlasCell>;
  private stats: Record<string, { cover: number }>;
  private names = new Map<AtlasCell, string>();
  /** Coverage-weighted leaf area emitted so far, in square metres. */
  area = 0;
  constructor(public lod: number, atlas: AtlasLookup) {
    const get = (id: string): AtlasManifest => { try { return atlas(id) ?? FALLBACK[id]; } catch { return FALLBACK[id]; } };
    this.cells = { ...FALLBACK[LEAVES].cells, ...get(LEAVES).cells };
    this.stats = (get(LEAVES) as AtlasManifest & { cellStats?: Record<string, { cover: number }> }).cellStats ?? {};
    for (const n in this.cells) this.names.set(this.cells[n], n);
    this.strips = { ...FALLBACK[BARK].cells, ...get(BARK).cells };
  }
  cell(n: string) { return this.cells[n]; }
  private cover(c: AtlasCell) { const n = this.names.get(c)!; return this.stats[n]?.cover ?? COVER[n] ?? 0.45; }
  private account(c: AtlasCell, from: number) {
    const P = this.leaf.pos, I = this.leaf.idx; let s = 0;
    for (let i = from; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, d = I[i + 2] * 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], u = P[d] - P[a], v = P[d + 1] - P[a + 1], w = P[d + 2] - P[a + 2];
      s += Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u);
    }
    this.area += 0.5 * s * this.cover(c);
  }
  pick<T>(a: T, b: T, c: T): T { return this.lod === 0 ? a : this.lod === 1 ? b : c; }
  bend(p: V3) { return clamp01(p[1] / this.H) * this.bendTop; }
  radial(p: V3): V3 { const d = sub(p, this.C); return norm([d[0] * this.cScale[0], d[1] * this.cScale[1] + 1e-3, d[2] * this.cScale[2]]); }
  /** Transfer normal: crown volume blended with the face normal. */
  shadeN(p: V3, fn: V3, k = 0.6): V3 {
    const r = this.radial(p);
    let f = fn;
    if (dot(f, [r[0] * 0.6, r[1] * 0.6 + 0.6, r[2] * 0.6]) < 0) f = mul(f, -1);
    return norm([lerp(f[0], r[0], k), lerp(f[1], r[1], k) + this.upBias, lerp(f[2], r[2], k)]);
  }
  surf(p: V3, tint: V3, ao: number, phase: number, flutter: number, osc: number, extra = 0): Surf {
    return { tint, ao, bend: this.bend(p) + extra * (1 - this.bendTop), phase, flutter, osc };
  }

  /** Tube mapped to one bark strip. Wrapped in v so UVs stay near [0, 1] for half-float precision. */
  tube(strip: string, pts: V3[], rad: number[], o: TubeO) {
    const c = this.strips[strip], [u0, , u1] = c.rect, vm = c.sizeM[1] * (o.stretchV ?? 1);
    const g = this.wood, sides = o.sides;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + len(sub(pts[i], pts[i - 1])));
    const total = cum[cum.length - 1] || 1;
    // Resplit so that v never leaves a small range.
    const P: V3[] = [pts[0]], R: number[] = [rad[0]], D: number[] = [0], cut: boolean[] = [false];
    const off = o.vOff ?? 0;
    const split = this.lod < 2;
    for (let i = 1; i < pts.length; i++) {
      if (split) {
        let k = Math.floor(cum[i - 1] / vm + off) + 1;
        for (; (k - off) * vm < cum[i] - 0.02; k++) {
          const d = (k - off) * vm; if (d < cum[i - 1] + 0.02) continue;
          const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1]);
          P.push(mix(pts[i - 1], pts[i], f)); R.push(lerp(rad[i - 1], rad[i], f)); D.push(d); cut.push(true);
        }
      }
      P.push(pts[i]); R.push(rad[i]); D.push(cum[i]); cut.push(false);
    }
    let n = o.ref ?? anyPerp(norm(sub(P[1], P[0])));
    let prev = -1, base = Math.floor(off);
    const count = P.length;
    for (let i = 0; i < count; i++) {
      const t = norm(sub(P[Math.min(i + 1, count - 1)], P[Math.max(i - 1, 0)]));
      n = norm(madd(n, t, -dot(n, t)));
      const b = cross(t, n), f = D[i] / total;
      const i0 = Math.max(0, i - 1), i1 = Math.min(count - 1, i + 1);
      const slope = (R[i1] - R[i0]) / Math.max(1e-4, D[i1] - D[i0]);
      const tint = typeof o.tint === 'function' ? o.tint(f, P[i]) : o.tint ?? [1, 1, 1];
      const s: Surf = { tint: tint as V3, ao: o.ao ? o.ao(f) : 1, bend: this.bend(P[i]), phase: 0, flutter: 0, osc: 0, ...(o.wind ? o.wind(f, P[i]) : {}) };
      const ring = (v: number) => {
        const st = g.count;
        for (let k = 0; k <= sides; k++) {
          const a = (k / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
          let rr = R[i] * (o.shape ? o.shape(a, f) : 1);
          if (o.wob) rr *= 1 + o.wob * (Math.sin(a * 3 + D[i] * 1.3) * 0.6 + Math.sin(a * 5 - D[i] * 2.1) * 0.4);
          const ex = (o.sx ?? 1), ez = (o.sz ?? 1);
          const dx = (n[0] * ca * ex + b[0] * sa * ez), dy = (n[1] * ca * ex + b[1] * sa * ez), dz = (n[2] * ca * ex + b[2] * sa * ez);
          const d = norm(add(mul(n, ca / ex), mul(b, sa / ez)));
          g.vert([P[i][0] + dx * rr, P[i][1] + dy * rr, P[i][2] + dz * rr], madd(d, t, -Math.max(-1.5, Math.min(1.5, slope))), lerp(u0, u1, k / sides), v, s);
        }
        return st;
      };
      const cur = ring(D[i] / vm + off - base);
      if (prev >= 0) for (let k = 0; k < sides; k++) g.quad(prev + k, prev + k + 1, cur + k + 1, cur + k);
      prev = cur;
      if (cut[i]) { base += 1; prev = ring(D[i] / vm + off - base); }
      if (i === count - 1 && o.cap) {
        const e = o.capEnd ?? R[i] * 0.7;
        const tip = g.vert(madd(P[i], t, e), t, (u0 + u1) / 2, D[i] / vm + off - base, s);
        for (let k = 0; k < sides; k++) g.tri(cur + k, cur + k + 1, tip);
      }
    }
  }

  /** Freeform foliage grid over a sub-rectangle of a cell. */
  patch(c: AtlasCell, cols: number, rows: number, at: (a: number, b: number) => V3, uv: (a: number, b: number) => [number, number],
    shade: (p: V3, fn: V3, a: number, b: number) => V3, surf: (p: V3, a: number, b: number) => Surf) {
    const g = this.leaf, [u0, v0, u1, v1] = c.rect, W = cols + 1;
    const P: V3[] = new Array(W * (rows + 1));
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) P[j * W + i] = at(i / cols, j / rows);
    const st = g.count;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const p = P[j * W + i];
      const dx = sub(P[j * W + Math.min(cols, i + 1)], P[j * W + Math.max(0, i - 1)]);
      const dy = sub(P[Math.min(rows, j + 1) * W + i], P[Math.max(0, j - 1) * W + i]);
      const fn = norm(cross(dx, dy)), [s, t] = uv(i / cols, j / rows);
      g.vert(p, shade(p, fn, i / cols, j / rows), u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, surf(p, i / cols, j / rows));
    }
    const from = g.idx.length;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = st + j * W + i; g.quad(a, a + 1, a + W + 1, a + W); }
    this.account(c, from);
  }

  /**
   * Domed or bent card: the tight outline is fanned around a centre so it reads as a volume.
   * `bow(x, y)` offsets along the face normal, in metres.
   */
  card(name: string, at: V3, right: V3, up: V3, scale: number, bow: (x: number, y: number) => number, sf: (p: V3, reach: number) => Surf, k = 0.6, flat = false, mirror = false) {
    const c = this.cells[name], g = this.leaf, [u0, v0, u1, v1] = c.rect, [ps, pt] = c.pivot;
    const w = c.sizeM[0] * scale, h = c.sizeM[1] * scale, m = mirror ? -1 : 1;
    const nrm = norm(cross(right, up)), O = c.outline ?? [[0, 0], [1, 0], [1, 1], [0, 1]];
    const far = Math.hypot(Math.max(ps, 1 - ps) * w, Math.max(pt, 1 - pt) * h);
    const emit = (s: number, t: number) => {
      const x = (s - ps) * w * m, y = (t - pt) * h;
      const p = madd(madd(madd(at, right, x), up, y), nrm, bow(x, y));
      const e = 0.1, gx = (bow(x + e, y) - bow(x - e, y)) / (2 * e), gy = (bow(x, y + e) - bow(x, y - e)) / (2 * e);
      return g.vert(p, this.shadeN(p, norm(madd(madd(nrm, right, -gx), up, -gy)), k), u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, sf(p, Math.min(1, Math.hypot(x, y) / far)));
    };
    const st = g.count, from = g.idx.length;
    if (flat) {
      for (const [s, t] of O) emit(s, t);
      for (let i = 1; i < O.length - 1; i++) g.tri(st, st + i, st + i + 1);
      this.account(c, from);
      return;
    }
    let cx = 0, cy = 0; for (const [s, t] of O) { cx += s / O.length; cy += t / O.length; }
    emit(cx, cy);
    for (const [s, t] of O) emit(s, t);
    for (let i = 0; i < O.length; i++) g.tri(st, st + 1 + i, st + 1 + ((i + 1) % O.length));
    this.account(c, from);
  }

  finish(density = 0.5, floor = 0.35, res = 14): PlantLod {
    const lod: PlantLod = { parts: [{ atlas: BARK, geometry: this.wood.finish() }, { atlas: LEAVES, geometry: this.leaf.finish() }].filter((p) => p.geometry.index.length) };
    if (density > 0) {
      occlude(lod, density, floor, res);
    }
    return lod;
  }
}

/** bakeOcclusion over the crown region only, so the voxel grid has useful resolution. */
function occlude(lod: PlantLod, density: number, floor: number, res: number) {
  const f = lod.parts.find((p) => p.atlas === LEAVES); if (!f) return;
  const { min, max } = boundsOf({ parts: [f] });
  const lo = min[1] - (max[1] - min[1]) * 0.1;
  const shadow: PlantLod = { parts: lod.parts.map((p) => {
    if (p === f) return p;
    const pos = p.geometry.position.slice();
    for (let i = 0; i < pos.length; i += 3) for (let a = 0; a < 3; a++) pos[i + a] = Math.max(a === 1 ? lo : min[a], Math.min(max[a], pos[i + a]));
    return { atlas: p.atlas, geometry: { ...p.geometry, position: pos } };
  }) };
  const before = lod.parts.map((p) => (p === f ? null : p.geometry.tint.slice()));
  bakeOcclusion(shadow, (a) => a === LEAVES, density, floor, res);
  lod.parts.forEach((p, q) => {
    const b = before[q]; if (!b) return;
    const { position, tint } = p.geometry, fade = Math.max(1, (max[1] - min[1]) * 0.8);
    for (let i = 0; i < p.geometry.vertexCount; i++) {
      const w = 1 - sstep(0, fade, lo - position[i * 3 + 1]) * 0.85;
      tint[i * 4 + 3] = Math.round(lerp(b[i * 4 + 3], Math.max(tint[i * 4 + 3], b[i * 4 + 3] * 0.5), w));
    }
  });
}

export const tintVar = (r: Rng, c: V3, v = 0.07): V3 => { const k = 1 + r.gauss() * v, h = r.gauss() * v; return [c[0] * k * (1 + h), c[1] * k, c[2] * k * (1 - h)]; };

/** Apply per-axis scaling so the model lands on its nominal size; the same transform goes to every LOD. */
export function fitTransform(lod: PlantLod, H: number, C: number, single = false, tol = 0.08) {
  const { min, max } = boundsOf(lod);
  const cr = single ? max[0] - min[0] : (max[0] - min[0] + max[2] - min[2]) / 2;
  const cl = (v: number) => Math.max(0.8, Math.min(1.25, v));
  const fix = (have: number, want: number) => { const r = have / want; if (Math.abs(r - 1) <= tol) return 1; return cl((1 + Math.sign(r - 1) * tol) / r); };
  return [fix(cr, C), fix(max[1], H)] as [number, number];
}
export function applyFit(lod: PlantLod, sx: number, sy: number, sz = sx) {
  if (sx === 1 && sy === 1 && sz === 1) return;
  for (const { geometry: { position: p, normal: n } } of lod.parts) for (let i = 0; i < p.length; i += 3) {
    p[i] *= sx; p[i + 1] *= sy; p[i + 2] *= sz;
    const x = n[i] / sx, y = n[i + 1] / sy, z = n[i + 2] / sz, l = Math.hypot(x, y, z) || 1;
    n[i] = x / l; n[i + 1] = y / l; n[i + 2] = z / l;
  }
}
