// Per-edge carriageway profiles: tapered widths, shared joint mitres and the blended height field.
import type { City } from '../kit/city';
import { clamp, frameAt, lerp, smooth } from '../kit/geom';
import type { Rect, RoadEdge, RoadKind } from '../kit/types';
import { Buckets } from './clip';
import { isSideStreet } from '../kit/streets';

export const RANK: Record<RoadKind, number> = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, minor: 1, service: 0 };
/** Rank with named, street-sized service roads treated as minor streets. */
export const rankOf = (e: RoadEdge) => (isSideStreet(e) ? 1 : RANK[e.kind] ?? 1);
/** Height difference below which overlapping surfaces are merged. */
export const LEVEL = 1.8;
const REACH = 3;

export interface Strip {
  id: number;
  e: RoadEdge;
  rank: number;
  prio: number;
  n: number;
  s: Float64Array; x: Float64Array; y: Float64Array; z: Float64Array;
  /** mitred left vector */
  lx: Float64Array; lz: Float64Array;
  /** half width */
  h: Float64Array;
  box: Rect;
  /** true when the end continues smoothly into the next edge */
  joinA: boolean; joinB: boolean;
  sloped: boolean;
  deck: boolean;
  /** connected to something at each end */
  linkA: boolean; linkB: boolean;
}

export interface At { x: number; y: number; z: number; lx: number; lz: number; h: number; dx: number; dz: number }
export const newAt = (): At => ({ x: 0, y: 0, z: 0, lx: 0, lz: 0, h: 0, dx: 0, dz: 0 });

export function segIndex(st: Strip, s: number): number {
  let lo = 0, hi = st.n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (st.s[m] <= s) lo = m; else hi = m; }
  return lo;
}

export function stripAt(st: Strip, s: number, o: At = newAt()): At {
  const i = segIndex(st, s), j = i + 1, L = st.s[j] - st.s[i] || 1e-6, t = clamp((s - st.s[i]) / L, 0, 1);
  o.x = lerp(st.x[i], st.x[j], t); o.y = lerp(st.y[i], st.y[j], t); o.z = lerp(st.z[i], st.z[j], t);
  o.lx = lerp(st.lx[i], st.lx[j], t); o.lz = lerp(st.lz[i], st.lz[j], t); o.h = lerp(st.h[i], st.h[j], t);
  const dx = st.x[j] - st.x[i], dz = st.z[j] - st.z[i], l = Math.hypot(dx, dz) || 1;
  o.dx = dx / l; o.dz = dz / l;
  return o;
}

interface Taper { to: number; len: number; /** metres held at `to` before easing */ hold?: number }

export class Net {
  readonly strips: (Strip | undefined)[] = [];
  /** raw segments: flat [edge, k] indexed by bucket */
  private segE: Int32Array; private segK: Int32Array;
  private segIx = new Buckets<number>(20);
  /** coarse cells where heights need blending */
  private vary = new Set<number>();
  private stamp: Int32Array; private bestD: Float64Array; private bestY: Float64Array; private touched: number[] = []; private tick = 0;
  /** outgoing edges per node sorted by increasing atan2(dz, dx). entry = edge*2 + (atB ? 1 : 0) */
  readonly out: number[][] = [];
  readonly ang: Float64Array;
  readonly taper: (Taper | null)[];

  constructor(readonly city: City) {
    const { edges, nodes } = city.data;
    let total = 0;
    for (const e of edges) total += Math.max(0, e.cum.length - 1);
    this.segE = new Int32Array(total); this.segK = new Int32Array(total);
    this.prio = new Float64Array(edges.length); this.stamp = new Int32Array(edges.length); this.bestD = new Float64Array(edges.length); this.bestY = new Float64Array(edges.length);
    this.ang = new Float64Array(edges.length * 2);
    this.taper = new Array(edges.length * 2).fill(null);
    this.out = nodes.map(() => []);
    let q = 0;
    const lo = new Map<number, number>(), hi = new Map<number, number>();
    for (const e of edges) {
      const p = e.pts, m = e.cum.length;
      const d = Math.min(e.length, 8);
      const f = frameAt(p, e.cum, d), g = frameAt(p, e.cum, e.length - d), k = (m - 1) * 3;
      this.ang[e.id * 2] = Math.atan2(f.z - p[2], f.x - p[0]);
      this.ang[e.id * 2 + 1] = Math.atan2(g.z - p[k + 2], g.x - p[k]);
      this.out[e.a].push(e.id * 2); this.out[e.b].push(e.id * 2 + 1);
      const box = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };
      for (let i = 0; i < m - 1; i++, q++) {
        const a = i * 3;
        this.segE[q] = e.id; this.segK[q] = i;
        box.minX = Math.min(p[a], p[a + 3]); box.maxX = Math.max(p[a], p[a + 3]);
        box.minZ = Math.min(p[a + 2], p[a + 5]); box.maxZ = Math.max(p[a + 2], p[a + 5]);
        this.segIx.add(box, q, e.width / 2 + REACH + 2);
        this.prio[e.id] = rankOf(e) * 100 + Math.min(e.width, 40) + e.id * 1e-6;
        const y0 = Math.min(p[a + 1], p[a + 4]), y1 = Math.max(p[a + 1], p[a + 4]), pad = e.width / 2 + 12;
        for (let cx = Math.floor((box.minX - pad) / 32); cx <= Math.floor((box.maxX + pad) / 32); cx++)
          for (let cz = Math.floor((box.minZ - pad) / 32); cz <= Math.floor((box.maxZ + pad) / 32); cz++) {
            const key = this.segIx.key(cx, cz), l = lo.get(key);
            if (l === undefined) { lo.set(key, y0); hi.set(key, y1); }
            else { lo.set(key, Math.min(l, y0)); hi.set(key, Math.max(hi.get(key)!, y1)); }
          }
      }
    }
    for (const [k, l] of lo) if (hi.get(k)! - l > 0.004) this.vary.add(k);
    for (const n of nodes) {
      const o = this.out[n.id];
      o.sort((a, b) => this.ang[a] - this.ang[b]);
      if (o.length === 2) this.joinWidths(o[0], o[1]);
      else if (o.length === 3 && o.filter((h) => rankOf(this.endEdge(h)) === 0).length === 1) {
        for (const h of o) { const q = this.throughAt(h); if (q > h) this.joinWidths(h, q); }
      }
    }
  }

  endEdge(h: number) { return this.city.data.edges[h >> 1]; }

  private joinWidths(p: number, q: number) {
    const A = this.endEdge(p), B = this.endEdge(q);
    const dw = Math.abs(A.width - B.width);
    if (dw < 0.05 || A === B || !this.smoothJoint(p, q)) return;
    // Larger half of the transition sits on the narrower side, keeping lane paint on the wider road mostly on asphalt.
    const [W, N] = A.width > B.width ? [p, q] : [q, p];
    const ew = this.endEdge(W), en = this.endEdge(N);
    const total = clamp(dw * 9, 8, 45);
    const capW = ew.length * 0.5, capN = en.length * 0.5;
    // a turn lane opening downstream is at full width by the joint, so its first arrow has room
    const pocket = W % 2 === 0 && ew.oneway && en.oneway && ew.fwd.length > en.fwd.length && [ew.fwd[0], ew.fwd[ew.fwd.length - 1]].some((l) => !l.inferred && !l.turns.includes('through'));
    if (pocket && capN >= 12) { const len = Math.min(en.length * 0.8, total + 12); this.taper[N] = { to: ew.width / 2, len, hold: Math.min(12, len * 0.35) }; return; }
    let ln = Math.min(capN, total * 0.75), lw = Math.min(capW, total - ln);
    ln = Math.min(capN, total - lw);
    const mid = en.width + (dw * ln) / (ln + lw || 1);
    if (lw < 0.5) lw = 0;
    if (ln < 0.5) ln = 0;
    if (!lw) { if (ln) this.taper[N] = { to: ew.width / 2, len: ln }; return; }
    if (!ln) { this.taper[W] = { to: en.width / 2, len: lw }; return; }
    this.taper[N] = { to: mid / 2, len: ln };
    this.taper[W] = { to: mid / 2, len: lw };
  }

  private smoothJoint(p: number, q: number) {
    const d = Math.cos(this.ang[p] - this.ang[q]);
    return d < -0.6;
  }

  /** Mutual straightest continuation through a junction, or -1. */
  private throughAt(h: number): number {
    const e = this.endEdge(h), o = this.out[h & 1 ? e.b : e.a];
    const pick = (p: number) => {
      let best = -1, bd = -0.9;
      const r = rankOf(this.endEdge(p));
      for (const q of o) { if (q === p || (rankOf(this.endEdge(q)) === 0) !== (r === 0)) continue; const d = Math.cos(this.ang[p] - this.ang[q]); if (d < bd) { bd = d; best = q; } }
      return best;
    };
    const q = pick(h);
    return q >= 0 && pick(q) === h ? q : -1;
  }

  halfWidth(e: RoadEdge, s: number) {
    let h = e.width / 2;
    const a = this.taper[e.id * 2], b = this.taper[e.id * 2 + 1];
    if (a && s < a.len) h += (a.to - e.width / 2) * lin(Math.min(1, (a.len - s) / (a.len - (a.hold ?? 0))));
    if (b && e.length - s < b.len) h += (b.to - e.width / 2) * lin(Math.min(1, (b.len - (e.length - s)) / (b.len - (b.hold ?? 0))));
    return h;
  }

  varies(x: number, z: number) { return this.vary.has(this.segIx.key(Math.floor(x / 32), Math.floor(z / 32))); }
  variesIn(b: Rect) {
    if (!this.vary.size) return false;
    for (let i = Math.floor(b.minX / 32); i <= Math.floor(b.maxX / 32); i++)
      for (let j = Math.floor(b.minZ / 32); j <= Math.floor(b.maxZ / 32); j++) if (this.vary.has(this.segIx.key(i, j))) return true;
    return false;
  }

  /** Visit raw segments near a point. */
  near(x: number, z: number, f: (e: RoadEdge, k: number) => void) {
    const c = this.segIx.at(x, z);
    if (c) for (const q of c) f(this.city.data.edges[this.segE[q]], this.segK[q]);
  }
  segsIn(b: Rect, f: (e: RoadEdge, k: number) => void) {
    const s = this.segIx.size, seen = new Set<number>();
    for (let i = Math.floor(b.minX / s); i <= Math.floor(b.maxX / s); i++)
      for (let j = Math.floor(b.minZ / s); j <= Math.floor(b.maxZ / s); j++)
        for (const q of this.segIx.cells.get(this.segIx.key(i, j)) ?? []) if (!seen.has(q)) { seen.add(q); f(this.city.data.edges[this.segE[q]], this.segK[q]); }
  }

  /**
   * Shared carriageway height where roads overlap. Away from other roads this is exactly y0.
   * Every surface at the same place and level gets the same value, so clipped seams stay closed.
   */
  height(x: number, z: number, y0: number): number {
    if (!this.varies(x, z)) return y0;
    const c = this.segIx.at(x, z);
    if (!c) return y0;
    const T = this.touched; T.length = 0;
    const tick = ++this.tick, edges = this.city.data.edges;
    for (let n = 0; n < c.length; n++) {
      const q = c[n], id = this.segE[q], e = edges[id], p = e.pts, i = this.segK[q] * 3;
      const ax = p[i], az = p[i + 2], ex = p[i + 3] - ax, ez = p[i + 5] - az;
      const l2 = ex * ex + ez * ez;
      let t = l2 > 0 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = x - ax - ex * t, qz = z - az - ez * t, d = Math.sqrt(qx * qx + qz * qz);
      if (this.stamp[id] !== tick) { this.stamp[id] = tick; T.push(id); this.bestD[id] = d; this.bestY[id] = p[i + 1] + (p[i + 4] - p[i + 1]) * t; }
      else if (d < this.bestD[id]) { this.bestD[id] = d; this.bestY[id] = p[i + 1] + (p[i + 4] - p[i + 1]) * t; }
    }
    // anchor on the dominant road so every owner at this spot sees the same level
    let anchor = y0, best = Infinity, near = Infinity, nearY = y0;
    for (let n = 0; n < T.length; n++) {
      const id = T[n], x0 = this.bestD[id] - edges[id].width / 2, y = this.bestY[id], dy = Math.abs(y - y0);
      if (dy > LEVEL * 1.5) continue;
      if (x0 + dy * 0.5 < best) { best = x0 + dy * 0.5; anchor = y; }
      if (this.bestD[id] < near) { near = this.bestD[id]; nearY = y; }
    }
    if (best === Infinity) return y0;
    // Composite from the lowest to the highest priority road: inside the top road the height is
    // exactly its own, and it eases out over REACH beyond the kerb.
    const C = this.cand; C.length = 0;
    for (let n = 0; n < T.length; n++) {
      const id = T[n];
      if (Math.abs(this.bestY[id] - anchor) < LEVEL && this.bestD[id] - edges[id].width / 2 < REACH) C.push(id);
    }
    if (!C.length) return nearY;
    if (C.length === 1) return this.bestY[C[0]];
    for (let i = 1; i < C.length; i++) { const v = C[i]; let j = i - 1; while (j >= 0 && this.prio[C[j]] > this.prio[v]) { C[j + 1] = C[j]; j--; } C[j + 1] = v; }
    let y = 0, sw = 0;
    for (const id of C) { const g = 1 - Math.max(0, this.bestD[id] - edges[id].width / 2) / REACH, w = g * g + 1e-9; y += this.bestY[id] * w; sw += w; }
    y /= sw;
    for (let i = 0; i < C.length; i++) {
      const id = C[i], over = this.bestD[id] - edges[id].width / 2;
      const a = (1 - smooth(0, REACH, over)) * (1 - smooth(LEVEL * 0.7, LEVEL, Math.abs(this.bestY[id] - anchor)));
      y += (this.bestY[id] - y) * a;
    }
    return y;
  }
  private cand: number[] = [];
  readonly prio: Float64Array;

  strip(id: number): Strip {
    return this.strips[id] ?? (this.strips[id] = this.makeStrip(this.city.data.edges[id]));
  }

  private jointDir(h: number): [number, number] | null {
    // outward direction from the node along half-edge h using the first few metres
    const e = this.endEdge(h), d = Math.min(e.length, 3);
    const atB = (h & 1) === 1, f = frameAt(e.pts, e.cum, atB ? e.length - d : d), g = frameAt(e.pts, e.cum, atB ? e.length : 0);
    const dx = f.x - g.x, dz = f.z - g.z, l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  }

  private makeStrip(e: RoadEdge): Strip {
    const p = e.pts, cum = e.cum, m = cum.length, L = cum[m - 1];
    const box = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
    for (let i = 0; i < m; i++) {
      box.minX = Math.min(box.minX, p[i * 3]); box.maxX = Math.max(box.maxX, p[i * 3]);
      box.minZ = Math.min(box.minZ, p[i * 3 + 2]); box.maxZ = Math.max(box.maxZ, p[i * 3 + 2]);
    }
    const sloped = this.variesIn(box);
    const line = (e.grade === 'ground' || e.grade === 'ramp') && rankOf(e) >= 1 && L > 12 ? soften(p, cum) : null;
    const sp = line?.p ?? p, sc = line?.c ?? cum;
    // simplify collinear runs
    const kept = simplify(sp, sc, line ? 0.025 : 0.06, 0.02);
    const ta = this.taper[e.id * 2], tb = this.taper[e.id * 2 + 1];
    const fine = (s: number) => (ta && s < ta.len + 1) || (tb && L - s < tb.len + 1);
    let ss: number[] = [];
    const maxStep = sloped ? 4 : 14;
    for (let i = 0; i + 1 < kept.length; i++) {
      let a = sc[kept[i]];
      const b = sc[kept[i + 1]];
      const cuts = [a];
      if (ta && ta.len > a + 0.5 && ta.len < b - 0.5) cuts.push(ta.len);
      if (tb && L - tb.len > a + 0.5 && L - tb.len < b - 0.5) cuts.push(L - tb.len);
      if (tb?.hold && L - tb.hold > a + 0.5 && L - tb.hold < b - 0.5) cuts.push(L - tb.hold);
      cuts.push(b); cuts.sort((u, v) => u - v);
      for (let c = 0; c + 1 < cuts.length; c++) {
        a = cuts[c]; const d = cuts[c + 1] - a;
        const k = Math.max(1, Math.ceil(d / (fine(a + d / 2) ? Math.min(5, maxStep) : maxStep)));
        for (let j = 0; j < k; j++) ss.push(a + (d * j) / k);
      }
    }
    ss.push(L);
    // drop cramped stations
    const minGap = Math.min(1.2, L / 3);
    ss = ss.filter((s, i, all) => i === 0 || i === all.length - 1 || (s - all[i - 1] >= minGap * 0.5 && L - s >= minGap));
    const clean = [ss[0]];
    for (let i = 1; i < ss.length - 1; i++) if (ss[i] - clean[clean.length - 1] >= minGap) clean.push(ss[i]);
    clean.push(L);

    const n = clean.length, F = () => new Float64Array(n);
    const rank = rankOf(e);
    const st: Strip = {
      id: e.id, e, rank, prio: this.prio[e.id],
      n, s: Float64Array.from(clean), x: F(), y: F(), z: F(), lx: F(), lz: F(), h: F(), box,
      joinA: false, joinB: false, sloped, deck: e.grade !== 'ground', linkA: this.out[e.a].length > 1, linkB: this.out[e.b].length > 1,
    };
    for (let i = 0; i < n; i++) {
      const f = frameAt(sp, sc, clean[i]);
      st.x[i] = f.x; st.y[i] = f.y; st.z[i] = f.z; st.h[i] = this.halfWidth(e, clean[i]);
    }
    const dir = (i: number) => { const dx = st.x[i + 1] - st.x[i], dz = st.z[i + 1] - st.z[i], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
    const setM = (i: number, ax: number, az: number, bx: number, bz: number) => {
      let mx = ax + bx, mz = az + bz; const l = Math.hypot(mx, mz);
      if (l < 1e-3) { mx = ax; mz = az; } else { mx /= l; mz /= l; }
      const k = 1 / Math.max(0.7, mx * ax + mz * az);
      st.lx[i] = mz * k; st.lz[i] = -mx * k;
    };
    for (let i = 1; i < n - 1; i++) { const a = dir(i - 1), b = dir(i); setM(i, a[0], a[1], b[0], b[1]); }
    for (const end of [0, 1]) {
      const hnd = e.id * 2 + end, o = this.out[end ? e.b : e.a], i = end ? n - 1 : 0;
      const d = dir(end ? n - 2 : 0);
      setM(i, d[0], d[1], d[0], d[1]);
      if (o.length < 2) continue;
      const other = o.length === 2 ? (o[0] === hnd ? o[1] : o[0]) : this.throughAt(hnd);
      if (other < 0 || other >> 1 === e.id || !this.smoothJoint(hnd, other)) continue;
      const own = this.jointDir(hnd)!, oth = this.jointDir(other)!;
      // mitre in a shared sense: direction travelling from the other edge into this one
      const myTravel = end ? [-own[0], -own[1]] : own, inTravel = end ? oth : [-oth[0], -oth[1]];
      setM(i, myTravel[0], myTravel[1], inTravel[0], inTravel[1]);
      if (o.length === 2) { if (end) st.joinB = true; else st.joinA = true; }
    }
    let mh = 0; for (let i = 0; i < n; i++) mh = Math.max(mh, st.h[i]);
    st.box = { minX: box.minX - mh, minZ: box.minZ - mh, maxX: box.maxX + mh, maxZ: box.maxZ + mh };
    return st;
  }
}

/**
 * Rounds the angular polyline of mapped roads. End points stay fixed and no point moves more than
 * 0.25 m, so traffic lanes remain on the carriageway. Stations keep their original s.
 */
function soften(p: ArrayLike<number>, cum: ArrayLike<number>): { p: number[]; c: number[] } | null {
  const m = cum.length, L = cum[m - 1];
  if (m < 3) return null;
  const n = Math.ceil(L / 2.5), ds = L / n, R = Math.max(2, Math.min(4, n >> 1));
  const x0 = new Float64Array(n + 1), z0 = new Float64Array(n + 1), y0 = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) { const f = frameAt(p, cum, i * ds); x0[i] = f.x; y0[i] = f.y; z0[i] = f.z; }
  let x = Float64Array.from(x0), z = Float64Array.from(z0), bent = false;
  for (let pass = 0; pass < 3; pass++) {
    const nx = Float64Array.from(x), nz = Float64Array.from(z);
    for (let i = 1; i < n; i++) {
      const r = Math.min(R, i, n - i);
      let sx = 0, sz = 0;
      for (let j = i - r; j <= i + r; j++) { sx += x[j]; sz += z[j]; }
      let dx = sx / (2 * r + 1) - x0[i], dz = sz / (2 * r + 1) - z0[i];
      const d = Math.hypot(dx, dz);
      if (d > 0.03) bent = true;
      if (d > 0.25) { dx *= 0.25 / d; dz *= 0.25 / d; }
      nx[i] = x0[i] + dx; nz[i] = z0[i] + dz;
    }
    if (!bent) return null;
    x = nx; z = nz;
  }
  const o: number[] = [], c: number[] = [];
  for (let i = 0; i <= n; i++) { o.push(x[i], y0[i], z[i]); c.push(i === n ? L : i * ds); }
  return { p: o, c };
}

/** Taper profile: eased ends, mostly straight. */
function lin(t: number) {
  const u = clamp(t, 0, 1);
  return lerp(u, u * u * (3 - 2 * u), 0.6);
}

/** Indices of polyline points to keep. */
export function simplify(p: ArrayLike<number>, cum: ArrayLike<number>, tol: number, ytol: number): number[] {
  const m = cum.length, keep = new Uint8Array(m);
  keep[0] = keep[m - 1] = 1;
  const stack = [0, m - 1];
  while (stack.length) {
    const b = stack.pop()!, a = stack.pop()!;
    if (b - a < 2) continue;
    const ax = p[a * 3], az = p[a * 3 + 2], ex = p[b * 3] - ax, ez = p[b * 3 + 2] - az, l2 = ex * ex + ez * ez || 1e-9;
    let worst = 1, wi = -1;
    for (let i = a + 1; i < b; i++) {
      const px = p[i * 3] - ax, pz = p[i * 3 + 2] - az, t = clamp((px * ex + pz * ez) / l2, 0, 1);
      const d = Math.hypot(px - ex * t, pz - ez * t) / tol;
      const ty = (cum[i] - cum[a]) / (cum[b] - cum[a] || 1);
      const dy = Math.abs(p[i * 3 + 1] - lerp(p[a * 3 + 1], p[b * 3 + 1], ty)) / ytol;
      if (Math.max(d, dy) > worst) { worst = Math.max(d, dy); wi = i; }
    }
    if (wi >= 0) { keep[wi] = 1; stack.push(a, wi, wi, b); }
  }
  const o: number[] = [];
  for (let i = 0; i < m; i++) if (keep[i]) o.push(i);
  return o;
}
