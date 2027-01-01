// Placement plan read from the route and the city around it. Nothing here names a position by hand
// except the two route anchors that bound the stretch.
import type { Track } from '../../../../sim/track';
import type { Anchor, Collider, WorldLandmarkMeta } from '../../../landmarks/_kit/api';
import { pointInRing, ringRect } from '../../../landmarks/_kit/pure';
import type { V } from '../../stretch/dress/geo';

export type Side = 1 | -1;
export interface Trunk { x: number; y: number; z: number; radius: number; height: number }

/** What the plan asks of the surrounding city. */
export interface City {
  ground(x: number, z: number, ref: number): { y: number; kind: string };
  landmarks: readonly WorldLandmarkMeta[];
  trunks: readonly Trunk[];
  /** Places along the route where the crowd system gathers people. */
  gathers?: readonly { s: number; half: number; side: number }[];
}

export interface Body { ring: readonly (readonly [number, number])[]; y0: number; y1: number; tag: string; box: [number, number, number, number] }
export interface Station { s: number; p: V; l: V; f: V; hw: number; k: number; deck: boolean; wall: [boolean, boolean] }
export interface Post { s: number; side: Side; e: number; base: V; top: V; hung: boolean }
export interface Span { a: Post; b: Post; side: Side }
export interface Bank { s: number; side: Side; p: V; along: V; kind: 'truss' | 'mast' | 'gantry' | 'bracket'; mast?: Post }
export interface Front { s: number; side: Side; p: V; n: [number, number]; dist: number }

const STEP = 2;
export const TRUSS_H = 9.8, TRUSS_E = 2.6, BANK_GAP = 14;

function body(c: Collider): Body {
  const ring = c.shape === 'prism' ? c.ring : c.shape === 'box' ? ringRect(c.x, c.z, c.w, c.d, c.rotY)
    : Array.from({ length: 10 }, (_, i) => [c.x + Math.cos(i * 0.6283) * c.r, c.z + Math.sin(i * 0.6283) * c.r] as [number, number]);
  const xs = ring.map((q) => q[0]), zs = ring.map((q) => q[1]);
  return { ring, y0: c.y0, y1: c.y1, tag: c.tag ?? '', box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
}
const inBox = (b: Body, x: number, z: number, r = 0) => x > b.box[0] - r && x < b.box[2] + r && z > b.box[1] - r && z < b.box[3] + r;

/** Bounds of the stretch: from the ramp that drops onto the avenue to the end of the section that follows. */
export function bounds(t: Track): [number, number] | null {
  const A = t.data.paths[0].anchors, a = A['drop'], b = A['baybridge-south'];
  if (a === undefined || b === undefined) return null;
  const r = t.data.ramps.find((q) => q.path === 0 && Math.abs(q.s - a) < 10);
  const sec = t.data.sections.find((q) => q.path === 0 && Math.abs(q.s1 - b) < 10);
  return [Math.floor(r ? r.s - r.length - 6 : a - 12), Math.floor(sec?.s1 ?? b)];
}

export class Plan {
  readonly st: Station[] = [];
  readonly bodies: Body[] = [];
  private towers: [number, number][] = [];
  readonly anchors: Anchor[] = [];
  readonly corners: Track['data']['corners'][number][];
  readonly ramps: Track['data']['ramps'][number][];
  readonly pads: Track['data']['pads'][number][];
  readonly rows: Track['data']['itemRows'][number][];
  /** Stretches where the route asks for spectators. */
  readonly hot: { s0: number; s1: number; side: Side }[] = [];
  readonly spans: Span[] = [];
  readonly posts: Post[] = [];
  readonly banks: Bank[] = [];
  readonly gantries: number[] = [];
  readonly fronts: Front[] = [];
  readonly trees: { t: Trunk; s: number; side: Side; e: number }[] = [];
  /** Free metres outside the barrier, per station and side. */
  readonly room: [Float32Array, Float32Array];
  private grid = new Map<number, number[]>();
  private trunkGrid = new Map<number, Trunk[]>();
  private taken: { x: number; z: number; r: number }[] = [];
  readonly box: [number, number, number, number];

  constructor(readonly t: Track, readonly s0: number, readonly s1: number, readonly city: City) {
    const d = t.data, n = Math.ceil((s1 - s0) / STEP);
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n, q = t.sampleAt(0, s), p = this.p(s, 0), a = this.p(s - 1, 0), b = this.p(s + 1, 0);
      const L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, fx = (b[0] - a[0]) / L, fz = (b[2] - a[2]) / L;
      const hw = t.locateOn(0, p[0], p[1], p[2], s).halfWidth;
      this.st.push({ s, p, f: [fx, 0, fz], l: [fz, 0, -fx], hw, k: q.curvature, deck: q.kind !== 'road', wall: [q.wallL, q.wallR] });
    }
    const xs = this.st.map((q) => q.p[0]), zs = this.st.map((q) => q.p[2]);
    this.box = [Math.min(...xs) - 60, Math.min(...zs) - 60, Math.max(...xs) + 60, Math.max(...zs) + 60];
    // Coarse index from world cells to nearby stations.
    this.st.forEach((q, i) => {
      for (let x = Math.floor((q.p[0] - 44) / 8); x <= Math.floor((q.p[0] + 44) / 8); x++) for (let z = Math.floor((q.p[2] - 44) / 8); z <= Math.floor((q.p[2] + 44) / 8); z++) {
        const k = x * 4096 + z; let c = this.grid.get(k); if (!c) this.grid.set(k, (c = [])); c.push(i);
      }
    });
    const within = (s: number, m = 0) => s > s0 - m && s < s1 + m;
    this.corners = d.corners.filter((c) => c.path === 0 && within(c.apex));
    this.ramps = d.ramps.filter((r) => r.path === 0 && r.height > 0 && within(r.s - r.length) && within(r.s)).sort((a, b) => a.s - b.s);
    this.pads = d.pads.filter((r) => r.path === 0 && within(r.s));
    this.rows = d.itemRows.filter((r) => r.path === 0 && within(r.s));
    for (const c of d.spectators) {
      if (c.path !== 0 || c.points.length < 2) continue;
      const A = this.loc(c.points[0].x, c.points[0].z), B = this.loc(c.points[c.points.length - 1].x, c.points[c.points.length - 1].z);
      if (A && B) this.hot.push({ s0: Math.min(A.s, B.s), s1: Math.max(A.s, B.s), side: A.d > 0 ? 1 : -1 });
    }
    for (const l of city.landmarks) {
      for (const c of l.colliders) {
        if ((c.kind ?? 'solid') === 'camera') continue;
        if (c.y1 > 80 && c.y0 < 100 && c.y1 >= 100) { const b = body(c); this.towers.push([(b.box[0] + b.box[2]) / 2, (b.box[1] + b.box[3]) / 2]); }
        const b = body(c);
        if (b.y0 < 30 && b.box[2] > this.box[0] && b.box[0] < this.box[2] && b.box[3] > this.box[1] && b.box[1] < this.box[3]) this.bodies.push(b);
      }
      for (const a of l.anchors) if (a.pos[1] < 30 && (a.kind === 'light' || a.kind === 'entrance')) this.anchors.push(a);
    }
    for (const k of city.trunks) {
      const key = Math.floor(k.x / 8) * 4096 + Math.floor(k.z / 8); let c = this.trunkGrid.get(key); if (!c) this.trunkGrid.set(key, (c = [])); c.push(k);
      const l = this.loc(k.x, k.z);
      if (l && l.out > 0.8 && l.out < 16 && k.height > 5) this.trees.push({ t: k, s: l.s, side: l.d > 0 ? 1 : -1, e: l.out });
    }
    this.trees.sort((a, b) => a.s - b.s);

    this.room = [new Float32Array(n + 1), new Float32Array(n + 1)];
    this.st.forEach((q, i) => {
      for (const side of [1, -1] as Side[]) {
        let e = 0.5;
        for (; e < 36; e += 0.5) { const o = q.hw + e; if (this.solid(q.p[0] + q.l[0] * side * o, q.p[2] + q.l[2] * side * o, q.p[1] + 1, q.p[1] + 4)) break; }
        this.room[side > 0 ? 0 : 1][i] = e;
      }
    });
    this.placeGantries(); this.placeTruss(); this.placeMasts(); this.placeFronts();
  }

  p(s: number, d: number, h = 0): V { const q = this.t.pointAt(0, s, d, h); return [q.x, q.y, q.z]; }
  idx(s: number) { return Math.max(0, Math.min(this.st.length - 1, Math.round(((s - this.s0) / (this.s1 - this.s0)) * (this.st.length - 1)))); }
  at(s: number) { return this.st[this.idx(s)]; }
  hw(s: number) { const u = Math.max(0, Math.min(this.st.length - 1.001, ((s - this.s0) / (this.s1 - this.s0)) * (this.st.length - 1))), i = Math.floor(u); return this.st[i].hw + (this.st[i + 1].hw - this.st[i].hw) * (u - i); }
  out(s: number, side: number, e: number, h = 0) { return this.p(s, side * (this.hw(s) + e), h); }
  free(s: number, side: number) { return this.room[side > 0 ? 0 : 1][this.idx(s)]; }

  /** Route coordinates of a world point near the stretch. */
  loc(x: number, z: number): { s: number; d: number; out: number; y: number; i: number } | null {
    const c = this.grid.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8));
    if (!c) return null;
    let best = c[0], bd = Infinity;
    for (const i of c) { const q = this.st[i].p, e = (q[0] - x) ** 2 + (q[2] - z) ** 2; if (e < bd) { bd = e; best = i; } }
    const q = this.st[best], dx = x - q.p[0], dz = z - q.p[2], d = dx * q.l[0] + dz * q.l[2];
    return { s: q.s + dx * q.f[0] + dz * q.f[2], d, out: Math.abs(d) - q.hw, y: q.p[1], i: best };
  }

  solid(x: number, z: number, y0: number, y1: number): Body | null {
    for (const b of this.bodies) if (b.y1 > y0 && b.y0 < y1 && inBox(b, x, z) && pointInRing(x, z, b.ring as [number, number][])) return b;
    return null;
  }
  trunk(x: number, z: number, r: number) {
    for (let i = Math.floor((x - r - 1) / 8); i <= Math.floor((x + r + 1) / 8); i++) for (let j = Math.floor((z - r - 1) / 8); j <= Math.floor((z + r + 1) / 8); j++)
      for (const k of this.trunkGrid.get(i * 4096 + j) ?? []) if (Math.hypot(k.x - x, k.z - z) < r + k.radius) return true;
    return false;
  }
  take(p: V, r: number) { this.taken.push({ x: p[0], z: p[2], r }); }
  busy(x: number, z: number, r: number) { return this.taken.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r); }
  /** Height of the ground beside the route. */
  floor(p: V) { return this.city.ground(p[0], p[2], p[1]).y; }

  /** True near a gathering the crowd system already fills. */
  gathered(s: number) { return (this.city.gathers ?? []).some((g) => Math.abs(s - g.s) < g.half + 25); }
  /** How strongly the route draws spectators here, 0.35..1. */
  draw(s: number, side: number) {
    let k = 0.35;
    for (const h of this.hot) if (h.side === side) k = Math.max(k, 0.8 - Math.max(0, h.s0 - s, s - h.s1) / 45);
    for (const c of this.corners) k = Math.max(k, (side === -c.dir ? 0.75 : 0.6) - Math.max(0, c.s0 - s, s - c.s1) / 60);
    for (const r of this.ramps) k = Math.max(k, 0.75 - Math.abs(s - r.s - 10) / 60);
    return Math.max(0.35, k);
  }

  private post(s: number, side: Side, e: number, H: number): Post | null {
    if (s < this.s0 + 1 || s > this.s1 - 1) return null;
    const q = this.at(s);
    if (!q.wall[side > 0 ? 0 : 1]) return null;
    const p = this.out(s, side, e);
    if (this.free(s, side) < e + 1.2 || this.solid(p[0], p[2], p[1], p[1] + H + 1) || this.trunk(p[0], p[2], 1.1) || this.busy(p[0], p[2], 1)) return null;
    const g = this.floor(p), hung = q.deck && p[1] - g > 0.6;
    if (!q.deck && Math.abs(p[1] - g) > 1.2) return null;
    return { s, side, e, base: [p[0], hung ? p[1] - 0.4 : Math.min(g, p[1] + 0.3), p[2]], top: [p[0], p[1] + H, p[2]], hung };
  }
  private seek(s: number, side: Side, e: number, H: number, reach: number) {
    for (const ds of [0, 2, -2, 4, -4, 6, -6]) {
      if (Math.abs(ds) > reach) continue;
      for (const de of [0, -0.8, 0.8]) { const p = this.post(s + ds, side, e + de, H); if (p) return p; }
    }
    return null;
  }
  /** Lowest structure crossing above the road at s. */
  overhead(s: number) {
    const q = this.at(s); let y = Infinity;
    for (const d of [-1, 0, 1]) { const p = this.p(s, d * q.hw); const b = this.solid(p[0], p[2], q.p[1] + 3, q.p[1] + 16); if (b) y = Math.min(y, b.y0 - q.p[1]); }
    return y;
  }
  private clearAbove(a: number, b: number, m = 6, h = 14) { for (let s = a - m; s <= b + m; s += 2) if (this.overhead(s) < h) return false; return true; }

  /** One gantry on each long straight, on the approach to whatever ends it. */
  private placeGantries() {
    const marks = [this.s0, ...this.corners.flatMap((c) => [c.s0, c.s1]), this.s1];
    for (let i = 0; i + 1 < marks.length; i += 2) {
      const a = marks[i], b = marks[i + 1];
      if (b - a < 70) continue;
      const want = i + 2 < marks.length ? b - 45 : a + (b - a) * 0.55;
      let best = NaN, score = Infinity;
      for (let s = a + 25; s <= b - 20; s += 2) {
        if (this.ramps.some((r) => s > r.s - r.length - 12 && s < r.s + 30) || this.pads.some((r) => Math.abs(r.s - s) < 10) || this.rows.some((r) => Math.abs(r.s - s) < 8)) continue;
        if (Math.abs(this.at(s).k) > 0.006 || !this.clearAbove(s, s, 14)) continue;
        if (!this.post(s, 1, 1.4, 8) || !this.post(s, -1, 1.4, 8)) continue;
        if (Math.abs(s - want) < score) { score = Math.abs(s - want); best = s; }
      }
      if (best === best) { this.gantries.push(best); for (const sd of [1, -1]) this.take(this.out(best, sd, 1.4), 1.2); }
    }
  }

  /** The truss stands opposite the towers so they stay in view, otherwise on the roomier side or inside a bend. */
  private sideFor(a: number, b: number): Side {
    let v = 0;
    const m = this.at((a + b) / 2);
    for (const [x, z] of this.towers) { const dx = x - m.p[0], dz = z - m.p[2]; if (Math.hypot(dx, dz) < 160) v -= Math.sign(dx * m.l[0] + dz * m.l[2]) * 150; }
    for (let s = a; s <= b; s += 4) {
      const q = this.at(s);
      v += Math.min(this.free(s, 1), 12) - Math.min(this.free(s, -1), 12) + q.k * 400;
    }
    for (const tr of this.trees) if (tr.s > a && tr.s < b && tr.e < 6) v -= tr.side * 6;
    return v >= 0 ? 1 : -1;
  }

  private placeTruss() {
    // Runs break at bends' midpoints, gantries and overhead structures.
    const cuts = [this.s0 - 2];
    for (let s = this.s0 + 2; s < this.s1; s += 2) {
      const stop = this.gantries.some((g) => Math.abs(g - s) < 1) || (this.overhead(s) < 14 && this.overhead(s - 2) >= 14) || (this.overhead(s) >= 14 && this.overhead(s - 2) < 14) || this.corners.some((c) => Math.abs(c.apex - s) < 1);
      if (stop && s - cuts[cuts.length - 1] > 20) cuts.push(s);
    }
    cuts.push(this.s1 + 2);
    let last: Side | 0 = 0;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i] + 3, b = cuts[i + 1] - 3;
      if (b - a < 10) continue;
      let side = this.sideFor(a, b);
      // Stay on one side unless the other is clearly better.
      if (last && side !== last && !this.towers.length && this.free((a + b) / 2, last) > 8) side = last;
      const got = this.run(a, b, side);
      if (got < (b - a) * 0.5) { if (this.run(a, b, -side as Side) > got) side = -side as Side; }
      last = side;
    }
  }
  private run(a: number, b: number, side: Side) {
    const posts: Post[] = [];
    // Duck under anything that crosses high enough.
    let H = TRUSS_H;
    for (let s = a; s <= b; s += 2) H = Math.min(H, this.overhead(s) - 1.2);
    if (H < 7) return 0;
    for (let s = a; s <= b + 0.1;) {
      const p = this.seek(s, side, TRUSS_E, H, 6);
      if (p && (!posts.length || p.s > posts[posts.length - 1].s + 6)) posts.push(p);
      if (s >= b) break;
      // Shorter spans through bends keep the chord near the wall.
      const k = Math.max(Math.abs(this.at(s).k), Math.abs(this.at(s + 12).k));
      const L = Math.max(10, Math.min(24, k > 1e-3 ? Math.sqrt(8 * 2.2 / k) : 24));
      s = b - s - L < 8 ? b : s + L;
    }
    let len = 0;
    for (let i = 0; i + 1 < posts.length; i++) {
      const A = posts[i], B = posts[i + 1], L = B.s - A.s;
      if (L > 34 || !this.clearAbove(A.s, B.s, 0, H + 0.8)) continue;
      const m = this.loc((A.top[0] + B.top[0]) / 2, (A.top[2] + B.top[2]) / 2);
      if (!m || m.out < -4.5 || this.solid((A.top[0] + B.top[0]) / 2, (A.top[2] + B.top[2]) / 2, A.top[1] - 1, A.top[1] + 1)) continue;
      this.spans.push({ a: A, b: B, side }); len += L;
      for (const P of [A, B]) if (!this.posts.includes(P)) { this.posts.push(P); this.take(P.base, 0.9); }
      const n = Math.max(1, Math.round(L / BANK_GAP)), dx = B.top[0] - A.top[0], dz = B.top[2] - A.top[2], dl = Math.hypot(dx, dz) || 1;
      for (let j = 0; j < n; j++) {
        const u = (j + 0.5) / n;
        this.banks.push({ s: A.s + L * u, side, kind: 'truss', along: [dx / dl, 0, dz / dl], p: [A.top[0] + dx * u, A.top[1] + (B.top[1] - A.top[1]) * u, A.top[2] + dz * u] });
      }
    }
    return len;
  }

  /** Masts opposite the truss, and wherever the truss leaves a gap. */
  private placeMasts() {
    this.banks.sort((a, b) => a.s - b.s);
    const truss = this.banks.slice();
    for (let s0 = this.s0 + 12; s0 < this.s1 - 4; s0 += 28) {
      const near = truss.find((b) => b.s > s0 - 8 && b.s < s0 + 12);
      // Staggered between the truss banks.
      const s = near ? near.s + BANK_GAP / 2 : s0;
      if (this.gantries.some((g) => Math.abs(g - s) < 10)) continue;
      const side = (near ? -near.side : this.sideFor(s - 10, s + 10)) as Side;
      const p = this.seek(s, side, 3.4, 10.8, 4) ?? this.seek(s, side, 1.6, 10.8, 4);
      if (!p || this.overhead(p.s) < 12.5) continue;
      this.take(p.base, 0.9); this.posts.push(p);
      this.banks.push({ s: p.s, side, kind: 'mast', p: p.top, along: this.at(p.s).f, mast: p });
    }
    // Fill remaining gaps with lamps on brackets off the barrier line, or under whatever crosses overhead.
    for (let s = this.s0 + 6; s < this.s1 - 4; s += 4) {
      if (this.banks.some((b) => Math.abs(b.s - s) < 13) || this.gantries.some((g) => Math.abs(g - s) < 13)) continue;
      const q = this.at(s), side: Side = this.free(s, 1) >= this.free(s, -1) ? 1 : -1, over = this.overhead(s);
      if (over < 13) { this.banks.push({ s, side, kind: 'bracket', p: this.p(s, side * q.hw * 0.4, over - 0.5), along: q.f }); continue; }
      const p = this.post(s, side, 1.3, 8.5) ?? this.post(s, -side as Side, 1.3, 8.5);
      if (!p) continue;
      this.take(p.base, 0.7); this.posts.push(p);
      this.banks.push({ s, side: p.side, kind: 'mast', p: p.top, along: q.f, mast: p });
    }
    this.banks.sort((a, b) => a.s - b.s);
  }

  /** Points along the real frontages that face the route. */
  private placeFronts() {
    for (const side of [1, -1] as Side[]) for (let s = this.s0 + 6; s < this.s1 - 4; s += 12) {
      const e = this.free(s, side);
      if (e > 32) continue;
      const q = this.at(s), p = this.out(s, side, e + 1), b = this.solid(p[0], p[2], q.p[1] + 1, q.p[1] + 4);
      if (!b || b.box[2] - b.box[0] < 8) continue;
      // Nearest edge of that body.
      let best = Infinity, cx = 0, cz = 0, nx = 0, nz = 0;
      for (let i = 0; i < b.ring.length; i++) {
        const A = b.ring[i], B = b.ring[(i + 1) % b.ring.length], ex = B[0] - A[0], ez = B[1] - A[1], L2 = ex * ex + ez * ez || 1;
        const u = Math.max(0, Math.min(1, ((p[0] - A[0]) * ex + (p[2] - A[1]) * ez) / L2)), x = A[0] + ex * u, z = A[1] + ez * u, dd = Math.hypot(x - p[0], z - p[2]);
        if (dd < best) { best = dd; cx = x; cz = z; const L = Math.sqrt(L2); nx = -ez / L; nz = ex / L; }
      }
      if (nx * (q.p[0] - cx) + nz * (q.p[2] - cz) < 0) { nx = -nx; nz = -nz; }
      this.fronts.push({ s, side, p: [cx, this.city.ground(cx + nx * 2, cz + nz * 2, q.p[1]).y, cz], n: [nx, nz], dist: e });
    }
  }
}
