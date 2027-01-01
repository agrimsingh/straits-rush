// Pure layout of the terminal: facade bays, rooms, columns, terraces and forecourt.
// Geometry, planting and baked lights all read it, so every LOD agrees.
import type { Vec2, Vec3 } from '../_kit/meta';
import { DECK_OUT, FORECOURT, FORECOURT_BED, LEVELS, PALM_BED, radial, SIGN_BED, SLAB, STAYS, stayAnchor } from './layout';
import { COURTYARD, TIERS } from './plan';

export type P2 = [number, number];
export type R2 = P2[];

export const dist = (a: Vec2, c: Vec2) => Math.hypot(a[0] - c[0], a[1] - c[1]);
export const mix = (a: Vec2, c: Vec2, f: number): P2 => [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f];
export const yawAlong = (a: Vec2, c: Vec2) => -Math.atan2(c[1] - a[1], c[0] - a[0]);
export const hash = (i: number, k = 0) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Move each vertex of `a` toward the matching vertex of `c` by d metres, limited to a share of the gap. */
export const toward = (a: readonly Vec2[], c: readonly Vec2[], d: number, max = 0.45): R2 => a.map((p, i) => { const l = dist(p, c[i]) || 1, k = Math.min(d, l * max) / l; return [p[0] + (c[i][0] - p[0]) * k, p[1] + (c[i][1] - p[1]) * k]; });
/** Local offset in a frame placed by b.at(x, y, z, yaw). */
export const inFrame = (o: Vec2, yaw: number, x: number, z: number): P2 => { const c = Math.cos(yaw), s = Math.sin(yaw); return [o[0] + c * x + s * z, o[1] - s * x + c * z]; };

export const N = 144;
export const deg = (i: number) => (i / N) * 360;
export const idxAt = (a: number) => ((Math.round((a / 360) * N) % N) + N) % N;
export const wrapI = (i: number) => ((i % N) + N) % N;

export const O: R2[] = TIERS.map((t) => radial(t, N, 5));
export const H: R2 = radial(COURTYARD, N, 5);
export const INSET = [4.4, 2.8, 2.8];
/** Facade line of each storey. */
export const G: R2[] = O.map((o, t) => toward(o, H, INSET[t], 0.4));
/** Inner edge of each terrace. */
export const NEXT: R2[] = [G[1], G[2], H];
export const floorY = (t: number) => (t ? LEVELS[t - 1] : 0);
export const soffitY = (t: number) => LEVELS[t] - SLAB;

/** Run of consecutive indices where pick holds the same value. */
export function runs<T>(n: number, pick: (i: number) => T, emit: (kind: T, idx: number[]) => void) {
  let start = 0;
  while (start < n && pick(start) === pick((start + n - 1) % n)) start++;
  if (start === n) start = 0;
  let cur = [start], k = pick(start);
  for (let j = 1; j <= n; j++) {
    cur.push((start + j) % n);
    const nk = pick((start + j) % n);
    if (nk !== k || j === n) { emit(k, cur); cur = [(start + j) % n]; k = nk; }
  }
}

/** Arc length per index, scaled so a whole number of 18 m sections fits the ring. */
export function arcs(r: readonly Vec2[]) {
  const U = [0], n = r.length;
  for (let i = 1; i <= n; i++) U.push(U[i - 1] + dist(r[i - 1], r[i % n]));
  const total = U[n], k = (Math.round(total / 18) * 18) / total;
  return { of: (idx: readonly number[]) => idx.map((i, j) => (U[i] + (j && i < idx[0] ? total : 0)) * k), at: (i: number) => U[i] * k, total: total * k };
}
export const ARC = O.map(arcs);

export type Kind = 'glass' | 'wall' | 'louvre' | 'hall' | 'wrap';
export const HALL = [165, 187.5];
export const inHall = (a: number) => a >= HALL[0] - 0.01 && a < HALL[1] - 0.01;
export const inSlot = (p: Vec2) => Math.abs(p[1]) < DECK_OUT + 1;

// Facade bays per storey as [end angle, kind]. The race passes the 60–140° side; the entrance is at 165–188°.
const BAYS: [number, Kind][][] = [
  [[20, 'louvre'], [45, 'glass'], [60, 'wall'], [85, 'glass'], [100, 'wrap'], [115, 'wall'], [132.5, 'wrap'], [155, 'glass'], [165, 'louvre'], [187.5, 'hall'], [195, 'louvre'], [232.5, 'glass'], [245, 'wall'], [285, 'glass'], [300, 'louvre'], [330, 'glass'], [345, 'wrap'], [360, 'wall']],
  [[30, 'wall'], [55, 'glass'], [75, 'wall'], [100, 'glass'], [140, 'wrap'], [160, 'glass'], [175, 'wall'], [205, 'glass'], [240, 'wrap'], [270, 'glass'], [310, 'wall'], [345, 'glass'], [360, 'wall']],
  [[40, 'wall'], [65, 'glass'], [90, 'wall'], [110, 'glass'], [125, 'wall'], [150, 'glass'], [170, 'wall'], [215, 'glass'], [255, 'wall'], [300, 'glass'], [330, 'louvre'], [360, 'wall']],
];
export const bay = (t: number, a: number): Kind => BAYS[t].find(([e]) => ((a % 360) + 360) % 360 < e - 0.01)![1];
export const kindAt = (t: number, i: number) => bay(t, deg(i + 0.5));

/** A polyline with outward normals and arc-length sampling. */
export class Path {
  readonly n: P2[];
  readonly s: number[];
  readonly len: number;
  constructor(readonly p: readonly Vec2[]) {
    const m = p.length;
    this.n = p.map((_, i) => { const a = p[Math.max(0, i - 1)], c = p[Math.min(m - 1, i + 1)], l = dist(a, c) || 1; return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l]; });
    this.s = [0];
    for (let i = 1; i < m; i++) this.s.push(this.s[i - 1] + dist(p[i - 1], p[i]));
    this.len = this.s[m - 1];
  }
  /** Point at arc length s, pushed `off` metres outward. */
  at(s: number, off = 0): P2 {
    const q = this.sample(s);
    return [q.p[0] + q.n[0] * off, q.p[1] + q.n[1] * off];
  }
  sample(s: number): { p: P2; n: P2 } {
    let i = 0;
    s = Math.max(0, Math.min(this.len, s));
    while (i < this.p.length - 2 && this.s[i + 1] < s) i++;
    const f = (s - this.s[i]) / (this.s[i + 1] - this.s[i] || 1);
    const n = mix(this.n[i], this.n[i + 1], f), l = Math.hypot(n[0], n[1]) || 1;
    return { p: mix(this.p[i], this.p[i + 1], f), n: [n[0] / l, n[1] / l] };
  }
  /** Sub-path between two arc lengths, offset outward. */
  slice(s0: number, s1: number, off = 0): R2 {
    const out: R2 = [this.at(s0, off)];
    for (let i = 1; i < this.p.length - 1; i++) if (this.s[i] > s0 + 0.05 && this.s[i] < s1 - 0.05) out.push(this.at(this.s[i], off));
    out.push(this.at(s1, off));
    return out;
  }
  /** Yaw for b.at() so that local +Z faces outward. */
  yaw(s: number) { const n = this.sample(s).n; return Math.atan2(n[0], n[1]); }
}

export interface Run { t: number; kind: Kind; idx: number[]; path: Path; u: number[]; id: number }
export const RUNS: Run[] = [];
for (let t = 0; t < 3; t++) runs(N, (i) => kindAt(t, i), (kind, idx) => RUNS.push({ t, kind, idx, path: new Path(idx.map((i) => G[t][i])), u: ARC[t].of(idx), id: RUNS.length }));

export type Use = 'cafe' | 'shop' | 'lounge' | 'office';
export interface Room { run: Run; t: number; s0: number; s1: number; depth: number; height: number; use: Use; light: number; color: number; id: number; door: boolean }

const TONES = [0xffc890, 0xffd6aa, 0xffe4c8, 0xffbe80, 0xe8ecff];
/** Rooms behind the glazing. */
export const ROOMS: Room[] = [];
for (const r of RUNS) {
  if (r.kind !== 'glass') continue;
  const count = Math.max(1, Math.round(r.path.len / 10));
  const gap = Math.min(...r.idx.map((i) => dist(G[r.t][i], H[i])));
  for (let k = 0; k < count; k++) {
    const id = ROOMS.length, h = hash(id, 41), mid = deg(r.idx[Math.floor(r.idx.length / 2)]);
    const prime = r.t === 0 && mid > 55 && mid < 240;
    const uses: Use[] = r.t === 0 ? ['cafe', 'shop', 'lounge', 'cafe'] : r.t === 1 ? ['lounge', 'cafe', 'office'] : ['office', 'lounge', 'office'];
    const on = (prime && h < 0.85) || h < (r.t === 0 ? 0.65 : 0.5);
    ROOMS.push({
      run: r, t: r.t, s0: (r.path.len * k) / count, s1: (r.path.len * (k + 1)) / count, id,
      depth: Math.max(3, Math.min(r.t ? 5.5 : 7.5, gap * 0.6)), height: r.t ? 3.5 : 5.4,
      use: uses[Math.floor(hash(id, 7) * uses.length)], light: on ? 0.55 + 0.6 * hash(id, 3) : 0.06,
      color: TONES[Math.floor(hash(id, 5) * (r.t === 2 ? 5 : 4))], door: r.t === 0 && (k === 0 || count > 2 && k === count - 1),
    });
  }
}

/** Colonnade under the overhangs. */
export interface Column { t: number; p: P2; r: number; lit: number }
export const COLUMNS: Column[] = [];
for (let t = 0; t < 3; t++) {
  const C = toward(O[t], G[t], t ? 1.4 : 1.7, 0.6);
  const path = new Path([...C, C[0]]);
  const count = Math.round(path.len / (t ? 11 : 8.5));
  for (let k = 0; k < count; k++) COLUMNS.push({ t, p: path.at(((k + 0.5) / count) * path.len), r: t ? 0.32 : 0.48, lit: 0.6 + 0.6 * hash(k, t) });
}

/** Downlights in the soffits, every 4.5 m of facade arc, grouped into lit and dim sections. */
export interface Downlight { t: number; p: P2; wall: P2; k: number }
export const sectionLight = (u: number, t: number) => { const h = hash(Math.floor(u / 18 + t * 0.37), t + 3); return h < 0.22 ? 0.25 : 0.6 + 0.6 * h; };
export const DOWNLIGHTS: Downlight[] = [];
for (let t = 0; t < 3; t++) {
  const A = ARC[t];
  for (let u = 0; u < A.total - 1; u += 4.5) {
    let i = 0;
    while (i < N - 1 && A.at(i + 1) <= u) i++;
    const f = (u - A.at(i)) / (A.at(i + 1) - A.at(i)), j = wrapI(i + 1);
    const o = mix(O[t][i], O[t][j], f), g = mix(G[t][i], G[t][j], f);
    if (t === 0 && inHall(deg(i + f))) continue;
    DOWNLIGHTS.push({ t, p: mix(o, g, Math.min(0.5, 1.2 / dist(o, g))), wall: g, k: sectionLight(u, t) });
  }
}

// Entrance hall.
export const HALL_Y = 6, HALL_DEPTH = 15, HEAD = 5.4, FRONT = 3.2;
export const HALL_RUN = RUNS.find((r) => r.kind === 'hall')!;
export const HALLP = (() => {
  const F = HALL_RUN.idx.map((i) => O[0][i]);
  const a = F[0], c = F[F.length - 1], l = dist(a, c), tx = (c[0] - a[0]) / l, tz = (c[1] - a[1]) / l;
  const back = (p: Vec2, d: number, k = 0): P2 => [p[0] + tz * d + tx * k, p[1] - tx * d + tz * k];
  const front = F.map((p) => back(p, FRONT));
  const rear = (f: number) => back(mix(a, c, 0.12 + 0.76 * f), HALL_DEPTH);
  const mid = mix(a, c, 0.5), yaw = yawAlong(a, c);
  /** Point in the hall frame; -z runs inward. */
  const at = (x: number, z: number) => inFrame(mid, yaw, x, z);
  return { F, a, c, l, tx, tz, back, front, rear, mid, yaw, at };
})();

// Terraces.
const ANCHORS = STAYS.map(([x, z]) => stayAnchor(x, z));
export const clearOfStays = (p: Vec2, r: number) => ANCHORS.every((a) => Math.hypot(a[0] - p[0], a[2] - p[1]) > r + 3);
/** Where the stairs from the boarding deck land on the roof. */
const nearStair = (p: Vec2, r: number) => (Math.abs(p[0] - 15) < 2.5 + r && p[1] > 20 && p[1] < 42) || (Math.abs(p[0] - 21.5) < 2.5 + r && p[1] < -18 && p[1] > -30);

export interface RoofItem { kind: 'pavilion' | 'pergola' | 'plant' | 'stair'; p: P2; yaw: number; w: number; d: number; h: number }
export const ROOF: RoofItem[] = [];
{
  const put = (kind: RoofItem['kind'], a: number, w: number, d: number, h: number, f = 0.55) => {
    const i = idxAt(a), p = mix(O[2][i], H[i], f), gap = dist(O[2][i], H[i]);
    if (gap < d + 3 || !clearOfStays(p, w / 2) || nearStair(p, w / 2)) return;
    ROOF.push({ kind, p, yaw: yawAlong(O[2][i], O[2][wrapI(i + 1)]), w, d, h });
  };
  put('pavilion', 300, 7.6, 7.6, 3, 0.55);
  put('pergola', 245, 10, 4, 3);
  put('plant', 215, 5, 3.4, 2.4);
  put('stair', 330, 5, 3.5, 3);
  put('pergola', 118, 8, 3.6, 3);
  put('plant', 100, 4, 3, 2);
  put('stair', 35, 5, 3, 3);
  put('plant', 262, 3, 3, 2);
  put('pergola', 190, 6, 3, 3);
}
const taken = (p: Vec2, r: number) => ROOF.some((it) => dist(it.p, p) < Math.max(it.w, it.d) / 2 + r + 1);

/** Raised planting beds on the terraces, as runs of ring indices between two depths. */
export interface Bed { t: number; idx: number[]; outer: R2; inner: R2; mid: R2; h: number; kind: number }
export const BEDS: Bed[] = [];
for (let t = 0; t < 3; t++) {
  const width = (i: number) => dist(O[t][i], NEXT[t][i]);
  const ok = (i: number) => {
    const j = wrapI(i + 1);
    return [i, j].every((q) => {
      const w = width(q), p = mix(O[t][q], NEXT[t][q], 0.5);
      return w > 4.6 && clearOfStays(p, 1.5) && !(t === 2 && (taken(p, 0.5) || nearStair(p, 1.5))) && !(t === 0 && dist(p, [20, 60.5]) < 6) && !(t === 2 && inSlot(O[t][q]) && w < 8);
    }) && hash(Math.floor((i + t * 2) / 5), t + 20) > 0.3;
  };
  runs(N, ok, (on, idx) => {
    if (!on || idx.length < 3) return;
    const kind = Math.floor(hash(idx[0], t + 60) * 4);
    const o = idx.map((i) => O[t][i]), n = idx.map((i) => NEXT[t][i]);
    const d0 = 1.7, d1 = t === 2 ? 4.2 + kind * 0.8 : 3.2 + (kind % 2) * 0.8;
    const outer = toward(o, n, d0), inner = toward(o, n, d1, 0.6);
    BEDS.push({ t, idx, outer, inner, mid: outer.map((p, k) => mix(p, inner[k], 0.5)), h: 0.4, kind });
  });
}

/** Bollards along the terrace walks. */
export const BOLLARDS: { t: number; p: P2 }[] = [];
for (let t = 0; t < 3; t++) for (let i = t * 2; i < N; i += 6) {
  const w = dist(O[t][i], NEXT[t][i]);
  if (w < 6) continue;
  const p = mix(O[t][i], NEXT[t][i], t === 2 ? 0.72 : 1 - 1.6 / w);
  if (!clearOfStays(p, 0.5) || (t === 2 && (taken(p, 0) || nearStair(p, 0.5)))) continue;
  BOLLARDS.push({ t, p });
}

// Forecourt dressing.
export const signAt = (x: number, z: number) => inFrame([SIGN_BED.x, SIGN_BED.z], SIGN_BED.yaw, x, z);
export const SIGN_HALF = SIGN_BED.len / 2;
/** Curved bench-edged beds flanking the approach. */
export const FORE_BEDS: { ring: R2; c: P2; r: number }[] = [
  { c: [FORECOURT_BED[0], FORECOURT_BED[1]] as P2, r: FORECOURT_BED[2] },
  { c: [PALM_BED[0], PALM_BED[1]] as P2, r: 2.2 },
].map((b) => ({ ...b, ring: Array.from({ length: 20 }, (_, i): P2 => [b.c[0] + Math.cos((i / 20) * Math.PI * 2) * b.r, b.c[1] - Math.sin((i / 20) * Math.PI * 2) * b.r]) }));
/** Lamp posts on the forecourt edge. */
export const LAMPS: P2[] = [[-71.5, -9], [-72.8, 12], [-66.5, 23.5]];
/** Low bollards guarding the approach. */
export const FORE_BOLLARDS: P2[] = [5, 6, 7, 8, 9, 10, 11, 12].map((i) => mix(FORECOURT[i], [-60, 3], 0.07));

export const v3 = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];
