// Internal structure-of-arrays form of a path, used for fast surface queries.
import type { EdgeType, TrackKind, TrackSurface } from './def';
import { clamp, Grid, hermite, hermiteD, loopDelta, mod } from './math';

export class Strip {
  readonly n: number;
  segs: number;
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  /** Horizontal unit forward. */
  fx: Float64Array;
  fz: Float64Array;
  /** Cross slope: dy per metre left. */
  g: Float64Array;
  hw: Float64Array;
  shL: Float64Array;
  shR: Float64Array;
  /** Hermite tangents (per segment). */
  my: Float64Array;
  mg: Float64Array;
  kappa: Float64Array;
  solid: Uint8Array;
  /** 1 where the centre lies on a connected parent. */
  overlap: Uint8Array;
  mainS: Float64Array;
  kind: TrackKind[];
  surf: TrackSurface[];
  shSurf: TrackSurface[];
  edgeL: EdgeType[];
  edgeR: EdgeType[];
  style: string[];
  headroom: Float64Array;
  /** Air safety volume per segment (0 half width = none). */
  airHalf: Float64Array;
  airFloor: Float64Array;
  /** Depth of the optional carrier surface below the centre line. */
  sag: Float64Array;
  ride: Uint8Array;
  parents: number[] = [];
  anchors: Record<string, number> = {};
  base = 0;

  constructor(
    readonly index: number,
    readonly id: string,
    readonly closed: boolean,
    readonly length: number,
    readonly sp: number,
    x: Float64Array,
    z: Float64Array,
  ) {
    const n = (this.n = x.length);
    this.segs = closed ? n : n - 1;
    this.x = x;
    this.z = z;
    const F = () => new Float64Array(n);
    this.y = F(); this.fx = F(); this.fz = F(); this.g = F(); this.hw = F(); this.shL = F(); this.shR = F();
    this.my = F(); this.mg = F(); this.kappa = F(); this.mainS = F(); this.headroom = F();
    this.airHalf = F(); this.airFloor = F(); this.sag = F();
    this.solid = new Uint8Array(n).fill(1);
    this.overlap = new Uint8Array(n);
    this.ride = new Uint8Array(n);
    this.kind = new Array(n).fill('road');
    this.surf = new Array(n).fill('road');
    this.shSurf = new Array(n).fill('grass');
    this.edgeL = new Array(n).fill('wall');
    this.edgeR = new Array(n).fill('wall');
    this.style = new Array(n).fill('');
  }

  wrap(s: number): number {
    return this.closed ? mod(s, this.length) : clamp(s, 0, this.length);
  }
  delta(a: number, b: number): number {
    return this.closed ? loopDelta(a, b, this.length) : b - a;
  }
  ix(i: number): number {
    return this.closed ? mod(i, this.n) : clamp(i, 0, this.n - 1);
  }
  /** Segment containing s. */
  seg(s: number): number {
    const i = Math.floor(this.wrap(s) / this.sp + 1e-9);
    return this.closed ? i % this.n : Math.min(i, this.segs - 1);
  }
  near(s: number): number {
    return this.ix(Math.round(this.wrap(s) / this.sp));
  }
  snap(s: number): number {
    return clamp(Math.round(s / this.sp), 0, this.segs) * this.sp;
  }
  lin(a: Float64Array, s: number): number {
    const w = this.wrap(s);
    const i = Math.min(Math.floor(w / this.sp), this.segs - 1);
    const t = w / this.sp - i;
    return a[i] + (a[(i + 1) % this.n] - a[i]) * t;
  }
  height(i: number, t: number): number {
    const j = this.closed ? (i + 1) % this.n : i + 1;
    return hermite(this.y[i], this.y[j], this.my[i], this.my[j], t);
  }
  slope(i: number, t: number): number {
    const j = this.closed ? (i + 1) % this.n : i + 1;
    return hermiteD(this.y[i], this.y[j], this.my[i], this.my[j], t);
  }
  cross(i: number, t: number): number {
    const j = this.closed ? (i + 1) % this.n : i + 1;
    return hermite(this.g[i], this.g[j], this.mg[i], this.mg[j], t);
  }
  crossD(i: number, t: number): number {
    const j = this.closed ? (i + 1) % this.n : i + 1;
    return hermiteD(this.g[i], this.g[j], this.mg[i], this.mg[j], t);
  }
  /** Evaluate the frame at s. */
  frame(s: number, out: Frame): Frame {
    const w = this.wrap(s);
    const i = Math.min(Math.floor(w / this.sp), this.segs - 1);
    return this.frameAt(i, clamp(w / this.sp - i, 0, 1), out);
  }
  frameAt(i: number, t: number, out: Frame): Frame {
    const j = this.closed ? (i + 1) % this.n : i + 1;
    out.i = i;
    out.t = t;
    out.s = (i + t) * this.sp;
    out.x = this.x[i] + (this.x[j] - this.x[i]) * t;
    out.z = this.z[i] + (this.z[j] - this.z[i]) * t;
    let fx = this.fx[i] + (this.fx[j] - this.fx[i]) * t;
    let fz = this.fz[i] + (this.fz[j] - this.fz[i]) * t;
    const l = Math.sqrt(fx * fx + fz * fz) || 1;
    fx /= l;
    fz /= l;
    out.fx = fx;
    out.fz = fz;
    out.y = this.height(i, t);
    out.g = this.cross(i, t);
    out.hw = this.hw[i] + (this.hw[j] - this.hw[i]) * t;
    out.L = out.hw + this.shL[i] + (this.shL[j] - this.shL[i]) * t;
    out.R = out.hw + this.shR[i] + (this.shR[j] - this.shR[i]) * t;
    return out;
  }
  mainAt(s: number): number {
    if (this.index === 0) return this.wrap(s);
    return this.lin(this.mainS, s);
  }
}

export interface Frame {
  i: number; t: number; s: number;
  x: number; y: number; z: number;
  fx: number; fz: number; g: number;
  hw: number; L: number; R: number;
}
export const makeFrame = (): Frame => ({ i: 0, t: 0, s: 0, x: 0, y: 0, z: 0, fx: 0, fz: -1, g: 0, hw: 0, L: 0, R: 0 });
// Left = (fz, -fx).
export const frameX = (f: Frame, d: number) => f.x + f.fz * d;
export const frameZ = (f: Frame, d: number) => f.z - f.fx * d;

/**
 * Parameter t of point (px,pz) inside segment i, or -1 when outside.
 * Cross-section boundaries are shared between neighbouring segments, so t is gap-free.
 */
export function segT(st: Strip, i: number, px: number, pz: number, eps = 1e-7): number {
  const j = st.closed ? (i + 1) % st.n : i + 1;
  const a = (px - st.x[i]) * st.fx[i] + (pz - st.z[i]) * st.fz[i];
  if (a < -eps) return -1;
  const b = (px - st.x[j]) * st.fx[j] + (pz - st.z[j]) * st.fz[j];
  if (b > eps) return -1;
  const den = a - b;
  if (den <= 1e-9) return -1;
  return clamp(a / den, 0, 1);
}

export function frames(st: Strip): void {
  const n = st.n;
  for (let i = 0; i < n; i++) {
    const a = st.ix(i - 1), b = st.ix(i + 1);
    let dx = st.x[b] - st.x[a], dz = st.z[b] - st.z[a];
    const l = Math.hypot(dx, dz) || 1;
    st.fx[i] = dx / l;
    st.fz[i] = dz / l;
  }
  for (let i = 0; i < n; i++) {
    const a = st.ix(i - 2), b = st.ix(i + 2);
    const steps = st.closed ? 4 : b - a;
    // + = left: f=(fx,fz), left=(fz,-fx)
    const c = st.fx[a] * st.fz[b] - st.fz[a] * st.fx[b];
    const d = st.fx[a] * st.fx[b] + st.fz[a] * st.fz[b];
    st.kappa[i] = -Math.atan2(c, d) / (Math.max(1, steps) * st.sp);
  }
}

/** Hermite tangents. Tangents never reach across a solid/air boundary, so cliffs stay clean. */
export function tangents(st: Strip): void {
  const fill = (v: Float64Array, m: Float64Array) => {
    for (let i = 0; i < st.n; i++) {
      const hasA = st.closed || i > 0;
      const hasB = st.closed || i < st.n - 1;
      const a = st.ix(i - 1), b = st.ix(i + 1);
      const da = hasA ? v[i] - v[a] : 0;
      const db = hasB ? v[b] - v[i] : 0;
      const sa = hasA && st.solid[a] === 1;
      const sb = hasB && st.solid[i] === 1;
      let t: number;
      if (hasA && hasB && (sa === sb)) t = (da + db) / 2;
      else if (sb || (hasB && !hasA)) t = db;
      else t = da;
      if (hasA && hasB && sa === sb) {
        // Fritsch-Carlson style limiting avoids overshoot.
        if (da * db <= 0) t = 0;
        else {
          const lim = 3 * Math.min(Math.abs(da), Math.abs(db));
          t = clamp(t, -lim, lim);
        }
      }
      m[i] = t;
    }
  };
  fill(st.y, st.my);
  fill(st.g, st.mg);
}

/** Grid over all segments. id = strip.base + i. */
export class StripIndex {
  grid: Grid;
  owner: Int32Array;
  total: number;
  constructor(readonly strips: Strip[], margin: number, size = 16, extra?: (st: Strip, i: number) => number) {
    this.grid = new Grid(size);
    let total = 0;
    for (const st of strips) {
      st.base = total;
      total += st.segs;
    }
    this.total = total;
    this.owner = new Int32Array(total);
    for (const st of strips) {
      for (let i = 0; i < st.segs; i++) {
        const id = st.base + i;
        this.owner[id] = st.index;
        const j = st.closed ? (i + 1) % st.n : i + 1;
        let L = Math.max(st.hw[i] + st.shL[i], st.hw[j] + st.shL[j]) + margin;
        let R = Math.max(st.hw[i] + st.shR[i], st.hw[j] + st.shR[j]) + margin;
        if (extra) {
          const e = extra(st, i);
          if (e > 0) {
            L = Math.max(L, e + margin);
            R = Math.max(R, e + margin);
          }
        }
        const x0 = st.x[i] + st.fz[i] * L, z0 = st.z[i] - st.fx[i] * L;
        const x1 = st.x[j] + st.fz[j] * L, z1 = st.z[j] - st.fx[j] * L;
        const x2 = st.x[i] - st.fz[i] * R, z2 = st.z[i] + st.fx[i] * R;
        const x3 = st.x[j] - st.fz[j] * R, z3 = st.z[j] + st.fx[j] * R;
        const pad = extra ? margin : 0.5;
        this.grid.insert(id, Math.min(x0, x1, x2, x3) - pad, Math.min(z0, z1, z2, z3) - pad, Math.max(x0, x1, x2, x3) + pad, Math.max(z0, z1, z2, z3) + pad);
      }
    }
  }
}

export interface Hit {
  st: Strip;
  i: number;
  t: number;
  s: number;
  d: number;
  y: number;
  out: number;
  h2?: number;
  along?: number;
}

/** Project onto segment i regardless of containment (clamped). */
export function projClamped(st: Strip, i: number, px: number, pz: number, h: Hit): Hit {
  const j = st.closed ? (i + 1) % st.n : i + 1;
  const a = (px - st.x[i]) * st.fx[i] + (pz - st.z[i]) * st.fz[i];
  const b = (px - st.x[j]) * st.fx[j] + (pz - st.z[j]) * st.fz[j];
  const den = a - b;
  const t = den > 1e-9 ? clamp(a / den, 0, 1) : 0.5;
  return fillHit(st, i, t, px, pz, h, a < 0 ? -a : b > 0 ? b : 0);
}

export function fillHit(st: Strip, i: number, t: number, px: number, pz: number, h: Hit, along = 0): Hit {
  const j = st.closed ? (i + 1) % st.n : i + 1;
  const cx = st.x[i] + (st.x[j] - st.x[i]) * t;
  const cz = st.z[i] + (st.z[j] - st.z[i]) * t;
  let fx = st.fx[i] + (st.fx[j] - st.fx[i]) * t;
  let fz = st.fz[i] + (st.fz[j] - st.fz[i]) * t;
  const l = Math.sqrt(fx * fx + fz * fz) || 1;
  fx /= l;
  fz /= l;
  const d = (px - cx) * fz - (pz - cz) * fx;
  const hw = st.hw[i] + (st.hw[j] - st.hw[i]) * t;
  const sh = d >= 0 ? st.shL : st.shR;
  const ext = hw + sh[i] + (sh[j] - sh[i]) * t;
  h.st = st;
  h.i = i;
  h.t = t;
  h.s = (i + t) * st.sp;
  h.d = d;
  const dc = clamp(d, -ext, ext);
  h.y = st.height(i, t) + st.cross(i, t) * dc;
  const lat = Math.max(0, Math.abs(d) - ext);
  h.along = along;
  h.out = along > 0 && lat > 0 ? Math.sqrt(lat * lat + along * along) : lat + along;
  return h;
}
