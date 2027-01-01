/** Walk network shared by street crowds and placed groups. */
import { clamp, type R2 } from './geom';

export const K_WALK = 0, K_STAIRS = 1, K_ESC = 2, K_RUN = 3;

export interface Vec { x: number; y: number; z: number }

export interface Crossing {
  id: string; a: Vec; b: Vec; half: number;
  s0: number; s1: number;
  signal: boolean; phase: number;
  /** Opaque reference for a shared signal provider. */
  ref: unknown;
  committed: number; open: boolean; checked: number; shared: boolean;
  release: (() => void) | null;
}

/** A stretch of a way divided by handrails at lateral offsets `at`; `half` is the usable half width there. */
export interface Rail { s0: number; s1: number; at: number[]; half: number }

/** Resampled centreline. Station i holds position and usable half widths left/right of travel a->b. */
export class Edge {
  len = 0;
  n: number;
  x: Float32Array; y: Float32Array; z: Float32Array; s: Float32Array;
  /** Tangent of the segment leaving station i. */
  tx: Float32Array; tz: Float32Array;
  wl: Float32Array; wr: Float32Array;
  kind = K_WALK;
  a = -1; b = -1;
  loop = false; both = true; recycle = false;
  speed = 0; weight = 1;
  deck = false; covered = false; authored = false;
  /** Expected walkers per metre at full activity. */
  density = 0;
  profile = 0;
  /** Direction to water/view yaw, NaN when none. */
  view = NaN;
  cross: Crossing | null = null;
  live = true;
  group = -1; src = -1;
  climb = 0;
  curve?: Float32Array;
  /** Handrails running along the flights of a stair. */
  rails?: Rail[];

  constructor(pts: ArrayLike<number>, half: number, loop = false, maxSeg = 5) {
    const src: number[] = [];
    for (let i = 0; i + 2 < pts.length; i += 3) {
      const m = src.length;
      if (m && Math.hypot(pts[i] - src[m - 3], pts[i + 2] - src[m - 1]) < 0.05 && Math.abs(pts[i + 1] - src[m - 2]) < 0.05) continue;
      src.push(pts[i], pts[i + 1], pts[i + 2]);
    }
    if (src.length < 6) { const x = src[0] ?? 0, y = src[1] ?? 0, z = src[2] ?? 0; src.length = 0; src.push(x, y, z, x, y, z - 0.5); }
    const m = src.length;
    if (loop && m >= 9 && Math.hypot(src[0] - src[m - 3], src[2] - src[m - 1]) > 0.05) src.push(src[0], src[1], src[2]);
    const out: number[] = [src[0], src[1], src[2]];
    for (let i = 3; i < src.length; i += 3) {
      const dx = src[i] - src[i - 3], dy = src[i + 1] - src[i - 2], dz = src[i + 2] - src[i - 1];
      const k = Math.max(1, Math.ceil(Math.hypot(dx, dz) / maxSeg));
      for (let q = 1; q <= k; q++) out.push(src[i - 3] + (dx * q) / k, src[i - 2] + (dy * q) / k, src[i - 1] + (dz * q) / k);
    }
    const n = (this.n = out.length / 3), f = () => new Float32Array(n);
    this.x = f(); this.y = f(); this.z = f(); this.s = f(); this.tx = f(); this.tz = f(); this.wl = f().fill(half); this.wr = f().fill(half);
    this.loop = loop && m >= 9;
    for (let i = 0; i < n; i++) { this.x[i] = out[i * 3]; this.y[i] = out[i * 3 + 1]; this.z[i] = out[i * 3 + 2]; }
    let len = 0, ptx = 0, ptz = -1;
    for (let i = 0; i < n - 1; i++) {
      const dx = this.x[i + 1] - this.x[i], dz = this.z[i + 1] - this.z[i], l = Math.hypot(dx, dz);
      if (l > 1e-4) { ptx = dx / l; ptz = dz / l; }
      this.tx[i] = ptx; this.tz[i] = ptz; this.s[i] = len; len += l;
    }
    this.tx[n - 1] = ptx; this.tz[n - 1] = ptz; this.s[n - 1] = len; this.len = Math.max(len, 1e-3);
    this.climb = this.y[n - 1] - this.y[0];
  }

  seg(s: number, hint = 0): number {
    let i = hint < 0 ? 0 : hint > this.n - 2 ? this.n - 2 : hint;
    while (i < this.n - 2 && this.s[i + 1] < s) i++;
    while (i > 0 && this.s[i] > s) i--;
    return i;
  }
  /** Sample into the shared `AT` record. */
  at(s: number, lat = 0, hint = 0): Frame {
    if (this.loop) s = ((s % this.len) + this.len) % this.len; else s = clamp(s, 0, this.len);
    const i = this.seg(s, hint), j = i + 1, l = this.s[j] - this.s[i], t = l > 0 ? (s - this.s[i]) / l : 0;
    const tx = this.tx[i], tz = this.tz[i];
    AT.i = i; AT.tx = tx; AT.tz = tz;
    AT.x = this.x[i] + (this.x[j] - this.x[i]) * t + tz * lat;
    AT.z = this.z[i] + (this.z[j] - this.z[i]) * t - tx * lat;
    AT.y = this.y[i] + (this.y[j] - this.y[i]) * t;
    AT.slope = l > 0 ? (this.y[j] - this.y[i]) / l : 0;
    AT.wl = this.wl[i] + (this.wl[j] - this.wl[i]) * t; AT.wr = this.wr[i] + (this.wr[j] - this.wr[i]) * t;
    return AT;
  }
  /** Project near a hint onto the line; writes AT.s and AT.lat. */
  project(x: number, z: number, hint: number, span = 2): Frame {
    let best = Infinity, bi = hint, bt = 0;
    const i0 = Math.max(0, hint - span), i1 = Math.min(this.n - 2, hint + span);
    for (let i = i0; i <= i1; i++) {
      const ax = this.x[i], az = this.z[i], dx = this.x[i + 1] - ax, dz = this.z[i + 1] - az, l = dx * dx + dz * dz || 1e-6;
      const t = ((x - ax) * dx + (z - az) * dz) / l;
      const tc = t < 0 ? 0 : t > 1 ? 1 : t, ex = x - ax - dx * tc, ez = z - az - dz * tc, d = ex * ex + ez * ez;
      if (d < best) { best = d; bi = i; bt = t; }
    }
    const l = this.s[bi + 1] - this.s[bi];
    const tc = clamp(bt, bi === 0 && !this.loop ? -1e3 : 0, bi === this.n - 2 && !this.loop ? 1e3 : 1);
    AT.s = this.s[bi] + l * (this.loop ? bt : tc);
    AT.i = bi;
    AT.lat = (x - this.x[bi]) * this.tz[bi] - (z - this.z[bi]) * this.tx[bi];
    AT.d = Math.sqrt(best);
    return AT;
  }
}
export interface Frame { x: number; y: number; z: number; tx: number; tz: number; slope: number; wl: number; wr: number; i: number; s: number; lat: number; d: number }
export const AT: Frame = { x: 0, y: 0, z: 0, tx: 0, tz: 0, slope: 0, wl: 0, wr: 0, i: 0, s: 0, lat: 0, d: 0 };

// ---------------------------------------------------------------- sources

export interface SrcEdge {
  id: string; geo: string;
  /** Flat x,y,z. y is NaN where terrain applies. */
  pts: number[];
  width: number; measured: boolean;
  kind: number; footClass: string;
  deck: boolean; covered: boolean; passage: boolean; street: boolean;
  crossing: boolean; signal: boolean; name: string | null;
  landmark?: string; ref?: unknown; oneway?: boolean; dead?: boolean;
  /** Kerb points published by the roads lane graph. */
  kerbs?: { a: Vec; b: Vec; half: number };
  a: number; b: number;
}
export interface SrcRoad { pts: R2; half: number; minor: boolean; deck: boolean }

export interface Adapter {
  edges: SrcEdge[];
  nodes: { x: number; z: number; sig: boolean; adj: number[] }[];
  byTile: Map<number, number[]>;
}
export interface HotPlace { x: number; z: number; r: number; n: number; curve: Float32Array; kind: string }
export const tileKey = (tx: number, tz: number) => (tx + 2048) * 4096 + (tz + 2048);

/** Weld source edges into a graph. */
export class GraphBuilder implements Adapter {
  edges: SrcEdge[] = [];
  nodes: Adapter['nodes'] = [];
  byTile = new Map<number, number[]>();
  private weld = new Map<string, number>();
  private node(x: number, z: number, key?: string) {
    const k = key ?? `${Math.round(x * 2)},${Math.round(z * 2)}`;
    let i = this.weld.get(k);
    if (i === undefined) { i = this.nodes.length; this.nodes.push({ x, z, sig: false, adj: [] }); this.weld.set(k, i); }
    return i;
  }
  add(e: Omit<SrcEdge, 'a' | 'b'>, ka?: string, kb?: string) {
    const p = e.pts, m = p.length;
    if (m < 6) return;
    const a = this.node(p[0], p[2], ka), b = this.node(p[m - 3], p[m - 1], kb);
    const id = this.edges.length;
    this.edges.push({ ...e, a, b });
    this.nodes[a].adj.push(id); if (b !== a) this.nodes[b].adj.push(id);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < m; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]); }
    for (let tx = Math.floor(x0 / 256); tx <= Math.floor(x1 / 256); tx++) for (let tz = Math.floor(z0 / 256); tz <= Math.floor(z1 / 256); tz++) {
      const k = tileKey(tx, tz); let l = this.byTile.get(k); if (!l) this.byTile.set(k, (l = [])); l.push(id);
    }
  }
  /** Attach a loosely placed endpoint to the nearest existing node within r. */
  snap(x: number, z: number, r: number, e: number, end: 0 | 1) {
    const ed = this.edges[e], own = end ? ed.b : ed.a;
    if (this.nodes[own].adj.length > 1) return;
    let best = r * r, bi = -1;
    for (let i = 0; i < this.nodes.length; i++) {
      if (i === own) continue;
      const n = this.nodes[i], d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < best) { best = d; bi = i; }
    }
    if (bi < 0) return;
    this.nodes[own].adj = [];
    this.nodes[bi].adj.push(e);
    if (end) ed.b = bi; else ed.a = bi;
  }
}
