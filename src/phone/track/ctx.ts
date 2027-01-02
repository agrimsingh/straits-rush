/** Shared state while one track's geometry is generated. */
import type { Loc } from '../../sim/track/def';
import { clamp, Grid, pointInPoly } from '../../sim/track/math';
import { fillHit, makeFrame, segT, StripIndex, type Frame, type Hit, type Strip } from '../../sim/track/surface';
import type { Track } from '../../sim/track/track';
import type { Corner, TrackData, TrackSample, Vec3 } from '../../sim/track/types';
import type { StyleHints } from '../../world/trackside/types';
import { DECAL, Fr, M, Mesh, rng, type V } from './mesh';
import { kitFor, styleFor, type Kit, type Style } from './style';
import { FIT, type Surround } from './surround';

export interface Site {
  ground(x: number, z: number): number;
  water: number;
  wet?(x: number, z: number): boolean;
  /** True inside a building or landmark that stays. */
  blocked?(x: number, z: number, y: number): boolean;
  /** Landmark ids drawn around this track. */
  landmarks?: readonly string[];
  /** Whether something else draws the open water. */
  hostWater?: boolean;
  /** Baked fit to the city and landmarks drawn around the track. */
  fit?: Surround | null;
}

export interface PathInfo {
  i: number; st: Strip; S: TrackSample[];
  style: Style[];
  /** Height of the centre line above ground or water. */
  lift: Float32Array;
  lanes: Uint8Array;
  kerbL: Uint8Array; kerbR: Uint8Array; hitL: Uint8Array; hitR: Uint8Array;
  /** Visible lateral range of each cross-section after clipping against earlier paths. */
  lo: Float32Array; hi: Float32Array; cut: Uint8Array;
  corners: Corner[];
  line: number[] | null;
}

export const v3 = (p: Vec3): V => [p.x, p.y, p.z];
export const px = (f: Frame, d: number, h = 0): V => [f.x + f.fz * d, f.y + f.g * d + h, f.z - f.fx * d];
/** Point beyond the drivable edge keeps the edge height. */
export const pe = (f: Frame, d: number, h = 0): V => [f.x + f.fz * d, f.y + f.g * clamp(d, -f.R, f.L) + h, f.z - f.fx * d];
export const edge = (f: Frame, side: number) => (side > 0 ? f.L : f.R);
export const outDir = (f: Frame, side: number): V => [f.fz * side, 0, -f.fx * side];
export const walled = (m: TrackSample, side: number) => (side > 0 ? m.wallL : m.wallR);

export class Ctx {
  readonly d: TrackData;
  readonly kit: Kit;
  readonly paths: PathInfo[] = [];
  readonly chunks: Mesh[] = [];
  readonly sprites = new Mesh();
  readonly chunkLen: number;
  readonly R: () => number;
  readonly counts: Record<string, number> = {};
  readonly night: boolean;
  private index: StripIndex;
  private hit: Hit;
  private lamps: number[] = [];
  private lampGrid = new Grid(24);
  private taken: [number, number, number][] = [];
  private claims: { p: number; side: number; a: number; b: number }[] = [];

  constructor(readonly t: Track, readonly site: Site) {
    this.d = t.data;
    this.kit = kitFor(this.d);
    this.R = rng(this.kit.dressing.seed ?? 7);
    const h = this.d.timeOfDay;
    this.night = h > 18.6 || h < 7;
    const n = clamp(Math.round(this.d.length / 300), 6, 14);
    this.chunkLen = this.d.length / n;
    for (let i = 0; i < n; i++) { const m = new Mesh(); m.lightAt = (x, y, z) => this.lightAt(x, y, z); m.cut = new Mesh(); m.cut.lightAt = m.lightAt; m.glowCut = this.sprites; this.chunks.push(m); }
    this.index = new StripIndex(t.strips.map((s) => Object.create(s) as Strip), 14, 16);
    this.hit = { st: t.strips[0], i: 0, t: 0, s: 0, d: 0, y: 0, out: 0 };
    for (const e of this.kit.dressing.exclude ?? []) this.taken.push([e[0], e[1], e[2]]);
    for (const st of t.strips) this.paths.push(this.analyse(st));
  }

  count(k: string, n = 1) { this.counts[k] = (this.counts[k] ?? 0) + n; }

  // ------------------------------------------------------------ analysis
  loc(p: number, l: Loc | undefined): number {
    const st = this.t.strips[p];
    if (l === undefined) return 0;
    if (typeof l === 'number') return l;
    if (typeof l === 'string') return st.anchors[l] ?? this.d.paths[p].anchors[l] ?? 0;
    if (Array.isArray(l)) return this.t.locateOn(p, l[0], st.y[0], l[1]).s;
    return (l.frac !== undefined ? l.frac * st.length : this.loc(p, l.at)) + (l.plus ?? 0);
  }

  private analyse(st: Strip): PathInfo {
    const P = this.d.paths[st.index], S = P.samples, n = st.n;
    const spans = (this.kit.dressing.spans ?? []).filter((q) => this.t.pathIndex(q.path) === st.index).map((q) => ({ q, a: this.loc(st.index, q.from), b: this.loc(st.index, q.to) }));
    const cache = new Map<string, Style>();
    const style: Style[] = [];
    const lift = new Float32Array(n), lanes = new Uint8Array(n);
    const kerbL = new Uint8Array(n), kerbR = new Uint8Array(n), hitL = new Uint8Array(n), hitR = new Uint8Array(n);
    const lo = new Float32Array(n), hi = new Float32Array(n), cut = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const m = S[i], s = i * st.sp;
      let key = `${m.style}|${m.kind}|${m.surface}|${m.shoulderSurface}`, extra: StyleHints | undefined;
      spans.forEach(({ q, a, b }, j) => {
        if (!(a <= b ? s >= a && s < b : s >= a || s < b)) return;
        const x: StyleHints = {};
        if (q.barrier) { if (q.side === 'left') x.barrierLeft = q.barrier; else if (q.side === 'right') x.barrierRight = q.barrier; else x.barrier = q.barrier; }
        if (q.impact) x.impact = q.impact;
        if (q.hidePaint) x.hidePaint = true;
        if (q.kerbs) x.kerbs = q.kerbs;
        if (q.structure && q.structure !== 'none') x.structure = q.structure;
        if (q.surface && q.surface !== 'none' && q.surface !== 'markings') x.surface = q.surface;
        if (Object.keys(x).length) { extra = { ...extra, ...x }; key += `|${j}`; }
      });
      let y = cache.get(key);
      if (!y) {
        y = styleFor(this.kit, this.d.id, m.style, m.kind, m.surface, m.shoulderSurface, st.index > 0, extra);
        if (extra?.barrierLeft) y.wallL = styleFor(this.kit, '', '', m.kind, m.surface, m.shoulderSurface, false, { barrier: extra.barrierLeft }).wallL;
        if (extra?.barrierRight) y.wallR = styleFor(this.kit, '', '', m.kind, m.surface, m.shoulderSurface, false, { barrier: extra.barrierRight }).wallR;
        cache.set(key, y);
      }
      style.push(y);
      lift[i] = st.y[i] - this.floor(st.x[i], st.z[i]);
      lo[i] = -(st.hw[i] + st.shR[i]); hi[i] = st.hw[i] + st.shL[i];
    }
    // One lane count per run of a style, so lane lines never jump.
    for (let i = 0; i < n;) {
      let j = i, sum = 0;
      while (j < n && style[j] === style[i]) sum += st.hw[j++];
      const c = clamp(Math.round((sum / (j - i)) * 2 / 3.6), 1, 8);
      lanes.fill(c, i, j); i = j;
    }
    const corners = this.d.corners.filter((c) => c.path === st.index);
    const mark = (arr: Uint8Array, a: number, b: number) => { for (let s = a; s <= b; s += st.sp) if (st.closed || (s >= 0 && s <= st.length)) arr[st.near(s)] = 1; };
    for (const c of corners) {
      if (c.turnDeg < 25) continue;
      const inner = c.dir > 0 ? kerbL : kerbR, outer = c.dir > 0 ? kerbR : kerbL, L = c.s1 - c.s0;
      mark(inner, c.apex - L * 0.4, c.apex + L * 0.4);
      mark(outer, c.apex, c.s1 + 15);
      if (c.turnDeg > 50) mark(c.dir > 0 ? hitR : hitL, c.s0 - 10, c.s1 + 10);
    }
    const info: PathInfo = { i: st.index, st, S, style, lift, lanes, kerbL, kerbR, hitL, hitR, lo, hi, cut, corners, line: this.t.line(st.index)?.offsets ?? null };
    if (st.index > 0) this.clip(info);
    return info;
  }

  /** Trim a branch where an earlier path's surface rules. */
  private clip(P: PathInfo) {
    const st = P.st;
    for (let i = 0; i < st.n; i++) {
      const j = Math.min(i, st.segs - 1);
      if (!st.solid[j] && !(i > 0 && st.solid[i - 1])) continue;
      // Where the open mouth of a floating deck overlaps a water lane, the water stays open.
      const u = P.style[j].under, open = (k: number) => !(P.S[k].wallL && P.S[k].wallR);
      const whole = st.kind[j] !== 'water' && !((u === 'float' || u === 'hull') && (open(j) || open(Math.max(0, i - 1))));
      const inside = (d: number) => {
        const h = this.under(st.x[i] + st.fz[i] * d, st.y[i] + st.g[i] * d, st.z[i] - st.fx[i] * d, 1.5, (o) => o < st.index);
        return !!h && (!whole || this.t.strips[h.path].kind[h.i] !== 'water');
      };
      const a = P.lo[i], b = P.hi[i], N = 16, at = (k: number) => a + ((b - a) * k) / N;
      const ins: boolean[] = [];
      for (let k = 0; k <= N; k++) ins.push(inside(at(k) + (k === 0 ? 0.05 : k === N ? -0.05 : 0)));
      if (!ins.includes(true)) continue;
      const f = ins.indexOf(false), l = ins.lastIndexOf(false);
      P.cut[i] = 1;
      if (f < 0) { P.cut[i] = 2; P.lo[i] = P.hi[i] = 0; continue; }
      const edgeOf = (o: number, n: number) => { for (let k = 0; k < 8; k++) { const m = (o + n) / 2; if (inside(m)) n = m; else o = m; } return n; };
      if (f > 0) P.lo[i] = edgeOf(at(f), at(f - 1));
      if (l < N) P.hi[i] = edgeOf(at(l), at(l + 1));
    }
    // Close the taper where the branch leaves cover.
    for (let i = 0; i < st.n; i++) if (P.cut[i] === 2) {
      const o = i > 0 && P.cut[i - 1] !== 2 ? i - 1 : i + 1 < st.n && P.cut[i + 1] !== 2 ? i + 1 : -1;
      if (o >= 0) P.lo[i] = P.hi[i] = (P.lo[o] + P.hi[o]) / 2;
    }
  }

  // ------------------------------------------------------------ queries
  get city() { return !!this.site.fit; }
  floor(x: number, z: number) {
    const F = this.site.fit;
    if (F?.known(x, z)) { const g = F.ground(x, z); return g === g ? Math.max(g, this.site.water) : this.site.water; }
    const g = this.site.ground(x, z);
    return this.site.wet?.(x, z) ? this.site.water : Math.max(Number.isFinite(g) ? g : this.site.water, this.site.water);
  }
  isWet(x: number, z: number) {
    const F = this.site.fit;
    if (F?.known(x, z)) return !(F.flags(x, z) & FIT.land);
    return this.site.wet ? this.site.wet(x, z) : this.site.ground(x, z) < this.site.water; }

  /** Solid surface of some path under (x, z) within `tol` of y. */
  under(x: number, y: number, z: number, tol = 3, ok?: (path: number, i: number) => boolean, margin = 0): { path: number; i: number; d: number; y: number; out: number } | null {
    const cell = this.index.grid.at(x, z);
    if (!cell) return null;
    let best: { path: number; i: number; d: number; y: number; out: number } | null = null;
    for (const id of cell) {
      const st = this.index.strips[this.index.owner[id]], i = id - st.base;
      if (!st.solid[i] || (ok && !ok(st.index, i))) continue;
      const t = segT(st, i, x, z, 1e-4);
      if (t < 0) continue;
      const h = fillHit(st, i, t, x, z, this.hit);
      if (h.out > margin || Math.abs(h.y - y) > tol) continue;
      if (!best || h.out < best.out) best = { path: st.index, i, d: h.d, y: h.y, out: h.out };
    }
    return best;
  }
  /** Whether any drivable surface or low air corridor passes within r of the point. */
  busy(x: number, y: number, z: number, r = 0.5, below = 6, above = 8) {
    const cell = this.index.grid.at(x, z);
    if (!cell) return false;
    for (const id of cell) {
      const st = this.index.strips[this.index.owner[id]], i = id - st.base;
      const t = segT(st, i, x, z, 0.5);
      if (t < 0) continue;
      const h = fillHit(st, i, t, x, z, this.hit);
      if (h.out > r) continue;
      if (!st.solid[i] && st.kind[i] !== 'gap' && st.kind[i] !== 'rail' && h.y - y > 12) continue;
      if (h.y > y - below && h.y < y + above) return true;
    }
    return false;
  }
  /** Room for a prop of radius r standing at p. */
  free(p: V, r = 1, trees = true) {
    if (this.busy(p[0], p[1], p[2], Math.min(r, 12))) return false;
    if (r > 12) for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; if (this.busy(p[0] + Math.cos(a) * (r - 8), p[1], p[2] + Math.sin(a) * (r - 8), 8)) return false; }
    for (const [x, z, q] of this.taken) if ((x - p[0]) ** 2 + (z - p[2]) ** 2 < (q + r) ** 2) return false;
    const F = this.site.fit;
    if (F) return !F.any(p[0], p[2], Math.max(0, r - 0.5), trees ? FIT.solid | FIT.tree : FIT.solid);
    return !this.site.blocked?.(p[0], p[2], p[1] + 1);
  }
  /** Whether a building or landmark stands at p. */
  walledIn(p: V) { return this.site.fit ? !!(this.site.fit.flags(p[0], p[2]) & FIT.solid) : !!this.site.blocked?.(p[0], p[2], p[1] + 1); }
  /** Whether a city tree shades p. */
  shaded(p: V, r = 0) { return !!this.site.fit?.any(p[0], p[2], r, FIT.crown | FIT.tree); }
  /** Free metres outward from the road edge before something solid. */
  room(p: number, s: number, side: number, max = 30) {
    const f = this.f(p, s);
    for (let o = 0.5; o < max; o += 1) { const q = pe(f, side * (edge(f, side) + o)); if (this.walledIn(q) || (o > 2 && this.busy(q[0], q[1], q[2], 0.2))) return o - 0.5; }
    return max;
  }
  take(p: V, r: number) { this.taken.push([p[0], p[2], r]); }
  claim(p: number, side: number, a: number, b: number) { this.claims.push({ p, side, a, b }); }
  claimed(p: number, side: number, s: number) {
    const st = this.t.strips[p];
    return this.claims.some((c) => c.p === p && (c.side === side || c.side === 0) && st.delta(c.a, s) >= 0 && st.delta(c.a, s) <= c.b - c.a);
  }

  // ------------------------------------------------------------ frames
  f(p: number, s: number): Frame { return this.t.strips[p].frame(s, makeFrame()); }
  at(p: number, s: number, d = 0, h = 0): V { return px(this.f(p, s), d, h); }
  /** Point `out` metres beyond the drivable edge. */
  beside(p: number, s: number, side: number, out: number, h = 0): V { const f = this.f(p, s); return pe(f, side * (edge(f, side) + out), h); }
  sample(p: number, s: number) { const st = this.t.strips[p]; return this.d.paths[p].samples[st.seg(s)]; }
  style(p: number, s: number) { return this.paths[p].style[this.t.strips[p].seg(s)]; }
  solid(p: number, s: number) { const st = this.t.strips[p]; return (st.closed || (s >= 0 && s < st.length)) && !!st.solid[st.seg(s)]; }
  dry(p: number, s: number) { const st = this.t.strips[p]; return this.solid(p, s) && st.kind[st.seg(s)] !== 'water'; }
  /** Frame on the centre line, +z along travel, +x to the left. */
  frame(p: number, s: number, d = 0, h = 0) { const f = this.f(p, s); return Fr.at(px(f, d, h), f.fx, f.fz); }
  /** Frame beside the road with +z facing it, seated on the ground. */
  facing(p: number, s: number, side: number, out: number, seat = true) {
    const f = this.f(p, s), o = pe(f, side * (edge(f, side) + out));
    if (seat) { const g = this.floor(o[0], o[2]); if (o[1] - g < 4) o[1] = Math.min(o[1], Math.max(g, o[1] - 0.3)); }
    return Fr.at(o, -f.fz * side, f.fx * side);
  }
  /** Drop a point to the ground when the road is near it. */
  seat(p: V): V { const g = this.floor(p[0], p[2]); return [p[0], Math.abs(p[1] - g) < 5 ? g : p[1], p[2]]; }

  mesh(mainS: number): Mesh {
    const n = this.chunks.length, k = Math.floor(mainS / this.chunkLen);
    return this.chunks[this.d.closed ? ((k % n) + n) % n : clamp(k, 0, n - 1)];
  }
  g(p: number, s: number): Mesh { return this.mesh(this.t.toMain(p, s)); }
  chunkOf(mainS: number) { return Math.floor(mainS / this.chunkLen); }

  // ------------------------------------------------------------ baked lamp light
  lamp(p: V, r = 22, k = 1) {
    const i = this.lamps.length / 5;
    this.lamps.push(p[0], p[1], p[2], r, k);
    this.lampGrid.insert(i, p[0] - r, p[2] - r, p[0] + r, p[2] + r);
  }
  ambient = 0.3;
  lightAt(x: number, y: number, z: number) {
    let v = this.ambient;
    const c = this.lampGrid.at(x, z);
    if (c) for (const i of c) {
      const L = this.lamps, o = i * 5, dx = L[o] - x, dy = (L[o + 1] - y) * 0.7, dz = L[o + 2] - z, r = L[o + 3];
      const q = 1 - (dx * dx + dy * dy + dz * dz) / (r * r);
      if (q > 0) v += q * q * L[o + 4];
    }
    return v > 0.8 ? 0.8 + (1 - Math.exp((0.8 - v) * 3)) * 0.2 : v;
  }

  // ------------------------------------------------------------ draped geometry
  /** Strip draped over the surface between lateral bounds. uv: u across (metres or 0..1), v along. */
  drape(g: Mesh, p: number, s0: number, s1: number, a: number | ((f: Frame, u: number) => number), b: number | ((f: Frame, u: number) => number), o: { h?: number | ((u: number, d: number) => number); step?: number; cols?: number; uv?: 'm' | 'unit' | 'mid'; ext?: (f: Frame) => void } = {}) {
    const rows = Math.max(1, Math.ceil((s1 - s0) / (o.step ?? 2.5))), cols = o.cols ?? 1, base = g.n, f = makeFrame(), st = this.t.strips[p];
    for (let r = 0; r <= rows; r++) {
      const u = r / rows, s = s0 + (s1 - s0) * u;
      st.frame(s, f);
      const A = typeof a === 'number' ? a : a(f, u), B = typeof b === 'number' ? b : b(f, u);
      const n = normalAt(st, f);
      o.ext?.(f);
      for (let c = 0; c <= cols; c++) {
        const w = c / cols, d = A + (B - A) * w, h = typeof o.h === 'function' ? o.h(u, d) : o.h ?? 0.01;
        const q = px(f, d, h);
        const U = o.uv === 'unit' ? w : o.uv === 'mid' ? w * 2 - 1 : d - (A + B) / 2;
        g.v(q[0], q[1], q[2], n[0], n[1], n[2], U, o.uv ? s - s0 : s);
      }
    }
    g.grid(base, rows + 1, cols + 1);
  }
  /** Painted rectangle on the road. */
  rect(g: Mesh, p: number, s0: number, s1: number, a: number, b: number, col: number, glow = 0) {
    g.mat(M.paint + DECAL, col, 0, glow);
    this.drape(g, p, s0, s1, a, b, { step: 3 });
  }
  /** Painted chevron pointing along travel. */
  arrow(g: Mesh, p: number, s: number, d: number, w: number, col: number, glow = 0.3, th = 0.5, h = 0.015) {
    g.mat(M.paint + DECAL, col, 0, glow);
    const st = this.t.strips[p], n = normalAt(st, this.f(p, s));
    for (const sg of [-1, 1]) {
      const base = g.n;
      for (let i = 0; i <= 3; i++) {
        const x = (sg * w * i) / 3, q = s - Math.abs(x) * 0.8;
        g.vert(this.at(p, q - th / 2, d + x, h), n, x, q); g.vert(this.at(p, q + th / 2, d + x, h), n, x, q);
      }
      g.grid(base, 4, 2);
    }
  }
}

export function normalAt(st: Strip, f: Frame): V {
  const r = st.slope(f.i, f.t) / st.sp, gx = r * f.fx + f.g * f.fz, gz = r * f.fz - f.g * f.fx, l = 1 / Math.hypot(gx, 1, gz);
  return [-gx * l, l, -gz * l];
}

export const inRings = (x: number, z: number, rings: readonly (readonly (readonly number[])[])[]) => rings.some((r) => pointInPoly(x, z, r as unknown as [number, number][]));
