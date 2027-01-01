/** Foot traffic of a hawker hall: queues at the counters, people carrying trays down the aisles and small knots chatting. Node-safe. */
import type { ActName } from '../pedfit/acts';
import { CLIP, styleIndex } from '../../../world/crowds/shared/contract';
import { hash32 } from '../../../world/crowds/people/looks';
import { frontOf } from '../../../world/landmarks/lau-pa-sat/fronts';
import { FIXTURES } from '../../../world/landmarks/lau-pa-sat/hallmap';
import { beside, COLUMNS, CORES, edgeDist, inRect, KIOSK, KIOSK_X, octDist, ORIGIN, ROT, RUNS, STALLS, toPlan, TROUGHS, type Rect } from '../../../world/landmarks/lau-pa-sat/plan';
import { INSIDE } from '../../../world/landmarks/lau-pa-sat/route';
import { ALL_TABLES, hallPeople, isRound, seatsOf, tablePose } from '../../../world/landmarks/lau-pa-sat/seating';
import { FRAME_POSTS } from '../../../world/landmarks/lau-pa-sat/support';
import * as MX from '../../../world/interiors/venues/maxwell/layout';
import { trading } from '../../../world/interiors/venues/maxwell/menus';
import { RACKS } from '../../../world/interiors/venues/maxwell/plan';

type P2 = [number, number];
/** Someone standing about. `move` names an authored motion; otherwise `clip` plays. */
export interface Guest { x: number; z: number; h: number; uid: number; seed: number; clip: number; move: string; /** What a fitted pedestrian does instead. */ act?: ActName; senior: boolean; style: number }
/** A knot of guests that comes and goes together. `rank` 0..1: lower ranks fill first. */
export interface Knot { x: number; z: number; rank: number; kind: 'queue' | 'chat' | 'lone'; guests: Guest[]; open?: (hour: number) => boolean }
/** A one-way walking route, sampled every STEP metres. */
export interface Lane { pts: Float32Array; len: number; x: number; z: number; r: number; /** Metres between walkers. */ every: number; pace: number; seed: number; /** Share carrying a tray. */ carry: number; /** Pairs walk abreast. */ wide: boolean }
export interface Walker { lane: Lane; rank: number; off: number; side: number; uid: number; seed: number; carry: boolean; senior: boolean; style: number }
export interface Floor { knots: Knot[]; lanes: Lane[]; walkers: Walker[]; /** Metres to the nearest obstacle. */ room(x: number, z: number): number; /** Scales how much of it shows. */ dense: number }

export const STEP = 0.5;
const rnd = (k: number, s: number) => hash32(Math.imul(k, 0x9e3779b1) ^ Math.imul(s + 7, 0x85ebca6b)) / 4294967296;
const head = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const rot = (a: number, x: number, z: number): P2 => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
const pick = <T,>(a: readonly T[], u: number) => a[Math.floor(u * a.length) % a.length]!;

/** Clearance over a grid in a venue's own frame. */
class Grid {
  readonly n: number; readonly m: number; readonly d: Float32Array;
  /** Extra cost of crossing a cell. */ toll: Float32Array | null = null;
  constructor(readonly x0: number, readonly z0: number, x1: number, z1: number, readonly c = 0.25) {
    this.n = Math.ceil((x1 - x0) / c); this.m = Math.ceil((z1 - z0) / c);
    this.d = new Float32Array(this.n * this.m).fill(4);
  }
  each(x: number, z: number, r: number, f: (px: number, pz: number) => number) {
    const R = r + 3, c = this.c;
    const i0 = Math.max(0, Math.floor((x - R - this.x0) / c)), i1 = Math.min(this.n - 1, Math.ceil((x + R - this.x0) / c));
    const j0 = Math.max(0, Math.floor((z - R - this.z0) / c)), j1 = Math.min(this.m - 1, Math.ceil((z + R - this.z0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const v = f(this.x0 + (i + 0.5) * c, this.z0 + (j + 0.5) * c), o = j * this.n + i;
      if (v < this.d[o]!) this.d[o] = v;
    }
  }
  disc(x: number, z: number, r: number) { this.each(x, z, r, (px, pz) => Math.hypot(px - x, pz - z) - r); }
  box(r: Rect, pad = 0) {
    const cs = Math.cos(r.rot), sn = Math.sin(r.rot);
    this.each(r.x, r.z, Math.hypot(r.w, r.d) / 2, (x, z) => {
      const dx = x - r.x, dz = z - r.z;
      return Math.hypot(Math.max(0, Math.abs(dx * cs - dz * sn) - r.w / 2), Math.max(0, Math.abs(dx * sn + dz * cs) - r.d / 2)) - pad;
    });
  }
  all(f: (x: number, z: number) => number) {
    for (let j = 0; j < this.m; j++) for (let i = 0; i < this.n; i++) { const o = j * this.n + i; this.d[o] = Math.min(this.d[o]!, f(this.x0 + (i + 0.5) * this.c, this.z0 + (j + 0.5) * this.c)); }
  }
  cell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.c), j = Math.floor((z - this.z0) / this.c);
    return i < 0 || j < 0 || i >= this.n || j >= this.m ? -1 : j * this.n + i;
  }
  at(x: number, z: number) { const o = this.cell(x, z); return o < 0 ? -1 : this.d[o]!; }
  mid(o: number): P2 { return [this.x0 + ((o % this.n) + 0.5) * this.c, this.z0 + (Math.floor(o / this.n) + 0.5) * this.c]; }
  /** Nearest cell with at least `need` clearance. */
  snap(x: number, z: number, need: number): P2 | null {
    for (let r = 0; r < 4; r += 0.25) for (let k = 0; k < (r ? 16 : 1); k++) {
      const a = (k / 16) * 6.283, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (this.at(px, pz) >= need) return [px, pz];
    }
    return null;
  }
  /** Makes later routes keep off this one. */
  wear(P: P2[]) {
    const T = (this.toll ??= new Float32Array(this.d.length)), r = Math.ceil(0.8 / this.c);
    for (const [x, z] of P) {
      const i0 = Math.floor((x - this.x0) / this.c), j0 = Math.floor((z - this.z0) / this.c);
      for (let j = Math.max(0, j0 - r); j <= Math.min(this.m - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(this.n - 1, i0 + r); i++) T[j * this.n + i] = 3;
    }
  }
  /** A route between two points that keeps to the middle of the gaps. */
  route(a: P2, b: P2, need = 0.35): P2[] | null {
    const A = this.snap(a[0], a[1], need + 0.1), B = this.snap(b[0], b[1], need + 0.1);
    if (!A || !B) return null;
    const n = this.n, N = n * this.m, s = this.cell(...A), t = this.cell(...B);
    const cost = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), heap: number[] = [], key: number[] = [];
    const ti = t % n, tj = Math.floor(t / n);
    const push = (o: number, k: number) => {
      let i = heap.length; heap.push(o); key.push(k);
      while (i > 0) { const p = (i - 1) >> 1; if (key[p]! <= k) break; heap[i] = heap[p]!; key[i] = key[p]!; i = p; }
      heap[i] = o; key[i] = k;
    };
    const pop = () => {
      const top = heap[0]!, o = heap.pop()!, k = key.pop()!;
      if (heap.length) {
        let i = 0;
        for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && key[c + 1]! < key[c]!) c++; if (key[c]! >= k) break; heap[i] = heap[c]!; key[i] = key[c]!; i = c; }
        heap[i] = o; key[i] = k;
      }
      return top;
    };
    cost[s] = 0; push(s, 0);
    const done = new Uint8Array(N);
    while (heap.length) {
      const o = pop();
      if (o === t) break;
      if (done[o]) continue;
      done[o] = 1;
      const i = o % n, j = (o - i) / n;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= n || jj >= this.m) continue;
        const q = jj * n + ii, d = this.d[q]!;
        if (d < need) continue;
        const c = cost[o]! + (di && dj ? 1.414 : 1) * (1 + 2.5 * Math.max(0, 1.1 - d) + (this.toll ? this.toll[q]! : 0));
        if (c < cost[q]!) { cost[q] = c; from[q] = o; push(q, c + Math.hypot(ii - ti, jj - tj)); }
      }
    }
    if (from[t]! < 0) return null;
    let P: P2[] = [];
    for (let o = t; o >= 0; o = from[o]!) P.push(this.mid(o));
    P.reverse();
    P = P.filter((_, i) => i % 3 === 0 || i === P.length - 1);
    for (let it = 0; it < 12; it++) P = P.map((p, i) => {
      if (i === 0 || i === P.length - 1) return p;
      const q: P2 = [(P[i - 1]![0] + 2 * p[0] + P[i + 1]![0]) / 4, (P[i - 1]![1] + 2 * p[1] + P[i + 1]![1]) / 4];
      return this.at(q[0], q[1]) >= need * 0.8 ? q : p;
    });
    return P;
  }
}

interface Frame { W(x: number, z: number): P2; L(x: number, z: number): P2; turn: number }
const frameOf = (ox: number, oz: number, turn: number): Frame => ({
  turn, W: (x, z) => { const [a, b] = rot(turn, x, z); return [ox + a, oz + b]; }, L: (x, z) => rot(-turn, x - ox, z - oz),
});

const QUEUE = [CLIP.queue, CLIP.queue, CLIP.phone, CLIP.stand, CLIP.queue, CLIP.browse, CLIP.wait, CLIP.phone];
const ORDER: ActName[] = ['chat', 'point', 'chat2', 'listen2', 'phone', 'chat'];
const WAIT: ActName[] = ['gazeFold', 'phone', 'listen', 'gaze', 'takeawayPhone', 'listen2', 'call', 'phone', 'gazeFold', 'takeaway'];
const LEAD: ActName[] = ['chat', 'takeawayChat', 'chat2', 'coffeeChat'];
const HEAR: ActName[] = ['listen', 'listen2', 'coffee', 'takeaway', 'laugh', 'snack'];
const LONE: ActName[] = ['phone', 'takeaway', 'takeawayPhone', 'call', 'coffee', 'gazeFold', 'snack'];

class Builder {
  knots: Knot[] = []; lanes: Lane[] = []; walkers: Walker[] = []; taken: P2[] = []; n = 0;
  constructor(readonly G: Grid, readonly F: Frame, readonly styles: number[], readonly salt: number) {}
  free(x: number, z: number, need = 0.3, gap = 0.62) { return this.G.at(x, z) >= need && !this.taken.some((p) => Math.abs(p[0] - x) < gap && Math.hypot(p[0] - x, p[1] - z) < gap); }
  guest(x: number, z: number, dx: number, dz: number, clip: number, move = '', acts?: ActName[]): Guest {
    const id = this.salt * 4096 + this.n++, seed = hash32(id * 31 + 17), [wx, wz] = this.F.W(x, z);
    const act = !move && acts ? pick(acts, rnd(seed, 9)) : undefined;
    if (!move && (clip === CLIP.queue || clip === CLIP.wait || clip === CLIP.stand)) { const q = rnd(seed, 8); move = q < 0.14 ? 'bag' : q < 0.24 && clip === CLIP.queue ? 'point' : ''; }
    this.taken.push([x, z]);
    return { x: wx, z: wz, h: head(dx, dz) + this.F.turn, uid: 0x72000000 + id, seed, clip, move, act, senior: rnd(seed, 1) < 0.14, style: pick(this.styles, rnd(seed, 2)) };
  }
  knot(kind: Knot['kind'], guests: Guest[], rank: number, open?: Knot['open']) {
    if (!guests.length) return;
    this.knots.push({ kind, guests, rank, open, x: guests.reduce((s, g) => s + g.x, 0) / guests.length, z: guests.reduce((s, g) => s + g.z, 0) / guests.length });
  }
  lane(P: P2[] | null, every: number, carry: number, wide = false) {
    if (!P || P.length < 2) return;
    const out: number[] = [];
    let acc = 0, next = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, az] = P[i]!, [bx, bz] = P[i + 1]!, l = Math.hypot(bx - ax, bz - az);
      for (; next <= acc + l; next += STEP) { const t = l ? (next - acc) / l : 0; out.push(...this.F.W(ax + (bx - ax) * t, az + (bz - az) * t)); }
      acc += l;
    }
    const cnt = out.length / 2;
    if (cnt < 12) return;
    let x = 0, z = 0, r = 0;
    for (let i = 0; i < cnt; i++) { x += out[i * 2]! / cnt; z += out[i * 2 + 1]! / cnt; }
    for (let i = 0; i < cnt; i++) r = Math.max(r, Math.hypot(out[i * 2]! - x, out[i * 2 + 1]! - z));
    const seed = hash32(this.salt * 977 + this.lanes.length), lane: Lane = { pts: new Float32Array(out), len: (cnt - 1) * STEP, x, z, r, every, pace: 0.85 + 0.25 * rnd(seed, 1), seed, carry, wide };
    this.lanes.push(lane);
    const m = Math.max(2, Math.round((lane.len / every) * 1.5));
    for (let k = 0; k < m; k++) {
      const s = hash32(seed + k * 13), off = ((k + 0.4 * rnd(s, 1)) / m) * lane.len, pair = wide && rnd(s, 2) < 0.35;
      for (let j = 0; j < (pair ? 2 : 1); j++) {
        const id = this.salt * 4096 + this.n++, q = hash32(id * 31 + 17), senior = rnd(q, 1) < 0.1;
        // Ranks spread along the route, so a thinner flow has no long gaps.
        this.walkers.push({ lane, rank: (k * 0.618 + rnd(seed, 9)) % 1, off: off + j * 0.35, side: pair ? (j ? 0.32 : -0.32) : wide ? (rnd(q, 5) - 0.5) * 0.5 : 0, uid: 0x72000000 + id, seed: q, carry: rnd(q, 3) < carry * (pair ? 0.7 : 1), senior, style: pick(this.styles, rnd(q, 2)) });
      }
    }
  }
  /** Two or three people talking, or one looking for a seat. */
  gather(x: number, z: number, key: number, rank: number, toward?: P2) {
    const u = (s: number) => rnd(key, s), a0 = u(1) * 6.283, r = u(2);
    const n = r < 0.25 ? 1 : r < 0.85 ? 2 : 3;
    if (n > 1) {
      const R = n === 2 ? 0.45 : 0.55, pts: P2[] = [];
      for (let j = 0; j < n; j++) { const a = a0 + (j / n) * 6.283 + (u(10 + j) - 0.5) * 0.5; pts.push([x + Math.cos(a) * R, z + Math.sin(a) * R]); }
      if (pts.every((p) => this.free(p[0], p[1], 0.3, 0.7))) {
        const tray = u(3) < 0.4;
        this.knot('chat', pts.map((p, j) => this.guest(p[0], p[1], x - p[0], z - p[1], j === 1 && u(4) < 0.3 ? CLIP.drinkStand : CLIP.talk, tray && j === 0 ? 'carry2' : '', j === 0 || (tray && j === 1) ? LEAD : HEAR)), rank);
        return true;
      }
    }
    if (!this.free(x, z, 0.3, 0.8)) return false;
    const dx = toward ? toward[0] - x : Math.cos(a0), dz = toward ? toward[1] - z : Math.sin(a0), q = u(5);
    this.knot('lone', [q < 0.4 ? this.guest(x, z, dx, dz, CLIP.stand, q < 0.3 ? 'carry' : 'used') : this.guest(x, z, dx, dz, pick([CLIP.phone, CLIP.wait, CLIP.stand, CLIP.drinkStand, CLIP.photo], u(6)), '', LONE)], rank);
    return true;
  }
  done(): Floor {
    const { G, F } = this;
    return { knots: this.knots, lanes: this.lanes, walkers: this.walkers, dense: this.salt === 1 ? 1.5 : 1, room: (x, z) => G.at(...F.L(x, z)) };
  }
}

const TROLLEYS: P2[] = [[-2.7, 1.7], [-17.9, -32.8], [13.4, -32.8], [-14.5, 1.7], [-2.7, 4.3], [12.55, 1.6], [-2.8, 39.8], [0.8, 1.8], [-17.8, 4.2]];

function maxwell(): Floor {
  const G = new Grid(-21, -36, 21, 43), F = frameOf(MX.SITE.x, MX.SITE.z, MX.SITE.heading);
  G.all((x, z) => {
    let d = Math.min(x - MX.X0, MX.X1 - x, z + 34, 40.5 - z);
    for (const a of MX.AISLES) if (x > a.x0 - 3 && x < a.x1 + 3) d = Math.min(d, z > MX.GAP0 && z < MX.GAP1 ? 4 : Math.min(x - a.x0, a.x1 - x));
    return d;
  });
  for (const s of MX.stalls) G.box({ x: s.x - (s.face * s.d) / 2, z: s.z, w: s.d, d: s.w, rot: 0 }, s.open ? 0.62 : 0.1);
  for (const b of [MX.TOILET, MX.SHRINE]) G.box({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, w: b.x1 - b.x0, d: b.z1 - b.z0, rot: 0 });
  for (const t of MX.tables) { G.disc(t.x, t.z, t.r); for (const [x, z] of t.seats) G.disc(x, z, 0.28); }
  for (const [x, z] of TROLLEYS) G.disc(x, z, 0.6);
  for (const [x, z] of RACKS) G.box({ x, z, w: 2.1, d: 0.6, rot: 0 });
  for (const [x, z] of MX.columns) G.disc(x, z, 0.3);
  const B = new Builder(G, F, ['commuter', 'mixed', 'office', 'mixed', 'commuter', 'shopper', 'tourist', 'mixed'].map(styleIndex), 1);

  // Queues run along the counters.
  for (const s of MX.stalls) {
    if (!s.open) continue;
    const u = (k: number) => rnd(s.n * 7 + 3, k), n = 1 + Math.floor(u(1) * 3.6), dir = u(2) < 0.5 ? 1 : -1, g: Guest[] = [];
    let z = s.z + (u(3) - 0.5) * 1.2;
    for (let j = 0; j < n; j++, z += dir * (0.68 + 0.15 * u(10 + j))) {
      const x = s.x + s.face * (0.98 + (j ? 0.12 * u(20 + j) : 0));
      if (!B.free(x, z, 0.28) || !MX.stalls.some((o) => o.row === s.row && Math.abs(o.z - z) < o.w / 2)) break;
      const wob = (u(30 + j) - 0.5) * 0.6;
      g.push(j === 0 ? B.guest(x, z, -s.face, wob, pick([CLIP.browse, CLIP.queue, CLIP.talk], u(4)), '', ORDER) : B.guest(x, z, -s.face * (0.5 + wob), -dir, pick(QUEUE, u(40 + j)), '', WAIT));
    }
    B.knot('queue', g, u(5) * 0.6, (h) => trading(s, h));
  }
  // Walkers keep beside the hall's own lines down the middle of each aisle.
  const follow = (w: number, z0: number, z1: number) => {
    let P: P2[] = [];
    const dir = Math.sign(z1 - z0);
    for (let z = z0; (z1 - z) * dir > 0; z += dir * 0.5) {
      let bx = w, best = -1e9;
      for (let o = -0.6; o <= 0.6; o += 0.05) { const v = Math.min(G.at(w + o, z), 0.5) - Math.abs(o) * 0.25; if (v > best) { best = v; bx = w + o; } }
      P.push([bx, z]);
    }
    for (let it = 0; it < 10; it++) P = P.map((p, i) => (i === 0 || i === P.length - 1 ? p : [(P[i - 1]![0] + 2 * p[0] + P[i + 1]![0]) / 4, p[1]]));
    return P;
  };
  B.lane(follow(-0.45, -33, 40), 4.5, 0.7);
  B.lane(follow(-1.55, 40, -33), 5, 0.7);
  B.lane(follow(2.7, -33, 40), 8, 0.6);
  B.lane(follow(-4.7, 40, -33), 8, 0.6);
  B.lane(follow(-15.8, -33, 40), 5.5, 0.7);
  B.lane(follow(-16.4, 40, -33), 6.5, 0.65);
  B.lane([[-18, 3.1], [16, 3.1]], 7, 0.5);
  // People waiting between the tables.
  MX.AISLES.forEach((a, ai) => {
    for (let z = -30, i = 0; z < 38; z += 1.1, i++) for (const w of a.walk) for (const o of [-0.85, 0.85, -0.7, 0.7]) {
      const key = ai * 1000 + i * 7 + Math.round(w * 3), x = w + o;
      if (rnd(key, 50) > 0.8 || !B.free(x, z, 0.25, 2.4)) continue;
      const t = MX.tables.reduce((p, q) => (Math.hypot(q.x - x, q.z - z) < Math.hypot(p.x - x, p.z - z) ? q : p));
      const q = rnd(key, 51), dz = rnd(key, 52) < 0.5 ? 1 : -1;
      if (q < 0.4 && B.free(x, z + 0.85 * dz, 0.3, 1.2)) B.knot('chat', [B.guest(x, z, 0, dz, CLIP.talk, rnd(key, 53) < 0.5 ? 'carry2' : '', HEAR), B.guest(x, z + 0.85 * dz, 0, -dz, CLIP.talk, '', LEAD)], rnd(key, 54));
      else B.knot('lone', [q < 0.8 ? B.guest(x, z, t.x - x, t.z - z, CLIP.stand, 'carry') : B.guest(x, z, (t.x - x) * 0.5, dz, pick([CLIP.phone, CLIP.wait, CLIP.stand], rnd(key, 55)), '', LONE)], 0.3 + 0.7 * rnd(key, 54));
      break;
    }
  });
  return B.done();
}

function polyDist(p: readonly P2[], x: number, z: number) {
  let best = 1e9, inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, az] = p[j]!, [bx, bz] = p[i]!, ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
    if ((az > z) !== (bz > z) && x < ax + ((z - az) / ez) * ex) inside = !inside;
  }
  return inside ? 0 : best;
}

function lauPaSat(): Floor {
  const G = new Grid(-33, -33, 33, 33), F = frameOf(ORIGIN[0], ORIGIN[2], ROT);
  G.all((x, z) => Math.min(31.5 - octDist(x, z), octDist(x - KIOSK_X, z) - KIOSK - 0.6));
  for (const r of RUNS) G.box(r, 0.15);
  for (const c of CORES) G.each(c[0]![0], c[0]![1], 14, (x, z) => polyDist(c, x, z));
  for (const r of [...TROUGHS, ...FIXTURES]) G.box(r);
  for (const c of COLUMNS) if (!c.hung) G.disc(c.x, c.z, c.tall ? 0.4 : 0.3);
  for (const [x, z] of FRAME_POSTS) G.disc(x, z, 0.4);
  ALL_TABLES.forEach((t, i) => {
    const [px, pz, a] = tablePose(t);
    if (t.long) G.box({ x: px, z: pz, w: 1.6, d: 0.8, rot: a }); else G.disc(px, pz, isRound(t) ? 0.52 : 0.45);
    for (const s of seatsOf(t, i)) { const [ox, oz] = rot(a, s.x, s.z); G.disc(px + ox, pz + oz, 0.28); }
  });
  const B = new Builder(G, F, ['office', 'commuter', 'office', 'mixed', 'tourist', 'visitor', 'office', 'commuter'].map(styleIndex), 2);
  const own = hallPeople().queue.map((s) => F.L(s.pos.x, s.pos.z));
  B.taken.push(...own);
  // Routes steer round the hall's own queues.
  const R = new Grid(-33, -33, 33, 33); R.d.set(G.d);
  for (const [x, z] of own) R.disc(x, z, 0.3);

  // Along the broad way through the hall.
  const along = (off: number, back: boolean) => { const P: P2[] = []; for (let i = INSIDE[0] + 1.5; i <= INSIDE[1] - 1.5; i += 0.5) P.push(beside(i, 1, off)); return back ? P.reverse() : P; };
  B.lane(along(-1.6, false), 9, 0.5, true);
  B.lane(along(-4.2, true), 11, 0.45, true);
  B.lane(along(-8.2, false), 12, 0.5, true);
  B.lane(along(-10.6, true), 10, 0.55, true);
  const ways: [P2, P2, number][] = [
    [[-7, -20], [7, -3], 7], [[7, 3], [-8, 20], 7], [[-9, 20], [-8, -20], 8], [[-6.5, -16], [-7, 16], 9],
    [[-20, -20], [-11, -6], 8], [[-11, 6], [-20, 20], 8], [[-14, -12], [-14, 12], 9], [[-27, -2.9], [-14, -3], 8], [[-14, 2.9], [-27, 2.9], 8],
    [[14, -1], [29, 0.5], 8], [[-14, -26], [-7, -12], 9], [[-7, 12], [-16, 25], 9], [[-27, -14], [-27, 14], 12],
    [[-13, -9], [8, -17], 8], [[8, 17], [-13, 9], 8], [[24, -14], [25, 14], 10],
    [[-8, -24], [2, -22], 8], [[3, 23], [-9, 24], 8], [[-26, -18], [-22, -8], 9], [[-22, 9], [-25, 19], 9],
  ];
  const length = (P: P2[]) => { let len = 0; for (let i = 1; i < P.length; i++) len += Math.hypot(P[i]![0] - P[i - 1]![0], P[i]![1] - P[i - 1]![1]); return len; };
  const way = (a: P2, b: P2) => { const P = R.route(a, b, 0.3); return P && length(P) < Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.5 + 3 ? P : null; };
  const left: { P: P2[]; e: number }[] = [];
  for (const [a, b, e] of ways) { const P = way(a, b); if (P) { left.push({ P, e }); R.wear(P); } }
  // Walkers appear and vanish at the ends of a route, so join routes into long ones.
  const dirOf = (P: P2[], end: boolean): P2 => { const n = P.length, k = Math.min(3, n - 1), [p, q] = end ? [P[n - 1 - k]!, P[n - 1]!] : [P[0]!, P[k]!], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
  while (left.length) {
    const cur = left.shift()!;
    for (let hops = 0; hops < 3 && length(cur.P) < 55; hops++) {
      const end = cur.P[cur.P.length - 1]!, d0 = dirOf(cur.P, true);
      let best = -1, flip = false, top = 12, link: P2[] | null = null;
      left.forEach((o, i) => {
        for (const f of [false, true]) {
          const Q = f ? [...o.P].reverse() : o.P, gap = Math.hypot(Q[0]![0] - end[0], Q[0]![1] - end[1]), d1 = dirOf(Q, false);
          if (gap >= top || d0[0] * d1[0] + d0[1] * d1[1] < -0.5) continue;
          const L = gap < 0.6 ? [end, Q[0]!] : way(end, Q[0]!);
          if (!L) continue;
          const d2 = dirOf(L, false);
          if (gap > 2 && d0[0] * d2[0] + d0[1] * d2[1] < -0.3) continue;
          best = i; flip = f; top = gap; link = L;
        }
      });
      if (best < 0) break;
      const o = left.splice(best, 1)[0]!;
      cur.P = [...cur.P, ...link!.slice(1), ...(flip ? [...o.P].reverse() : o.P).slice(1)];
      cur.e = Math.min(cur.e, o.e);
    }
    // Ease the corners where routes meet.
    let P = cur.P;
    for (let it = 0; it < 6; it++) P = P.map((p, i) => {
      if (i === 0 || i === P.length - 1) return p;
      const q: P2 = [(P[i - 1]![0] + 2 * p[0] + P[i + 1]![0]) / 4, (P[i - 1]![1] + 2 * p[1] + P[i + 1]![1]) / 4];
      return G.at(q[0], q[1]) >= 0.24 ? q : p;
    });
    if (length(P) > 14) B.lane(P, cur.e, 0.6);
  }
  // Keep standing people off the routes.
  const S = new Grid(-33, -33, 33, 33);
  for (const l of B.lanes) for (let i = 0; i < l.pts.length; i += 4) { const [x, z] = F.L(l.pts[i]!, l.pts[i + 1]!); S.disc(x, z, l.wide ? 0.6 : 0.35); }

  const line = (key: number, at: (a: number, b: number) => P2, w: number, b0: number, n: number) => {
    const u = (k: number) => rnd(key, k), g: Guest[] = [], a = (u(1) - 0.5) * w * 0.6, drift = (u(2) - 0.5) * 0.5;
    for (let j = 0; j < n; j++) {
      const aa = a + drift * j + (u(10 + j) - 0.5) * 0.3, bb = b0 + j * 0.72, [x, z] = at(aa, bb), [tx, tz] = at(aa * 0.8, bb - 1);
      if (!B.free(x, z, 0.25, 0.6) || (j > 1 && S.at(x, z) < 0.2)) { if (j > 0) break; continue; }
      g.push(B.guest(x, z, tx - x, tz - z, j === 0 ? pick([CLIP.browse, CLIP.queue, CLIP.talk], u(3)) : pick(QUEUE, u(20 + j)), '', j === 0 ? ORDER : WAIT));
    }
    B.knot('queue', g, u(4) * 0.7);
  };
  for (const s of STALLS) {
    if (s.out) continue;
    const f = frontOf(s.id, s.out);
    for (let k = 0; k < 2; k++) line(s.id * 5 + k, (a, b) => inRect(s, a + (k ? 0.22 : -0.22) * s.w, b), s.w * 0.5, s.d / 2 + Math.max(f.pushA, f.pushB) + 0.5, 2 + Math.floor(rnd(s.id, k + 9) * 3));
  }
  for (let k = 0; k < 8; k++) for (const o of [-1, 1]) line(500 + k * 2 + (o > 0 ? 1 : 0), (a, b) => { const [x, z] = toPlan(k, a + o * 0.9, b); return [x + KIOSK_X, z]; }, 0.6, KIOSK + 1.05, 1 + Math.floor(rnd(k, o + 3) * 3));

  // Knots in the open floor, mostly near tables and counters.
  for (let i = 0, key = 0; i < 2600; i++, key++) {
    const x = (rnd(key, 70) - 0.5) * 60, z = (rnd(key, 71) - 0.5) * 60, d = G.at(x, z);
    // Nobody loiters in the middle of open floor.
    if (d < 0.45 || d > 1.6 || S.at(x, z) < 0.5 || !B.free(x, z, 0.45, 3)) continue;
    const lane = edgeDist(x, z);
    if (lane < -2.5 && rnd(key, 72) < 0.7) continue;
    let t = ALL_TABLES[0]!, best = 1e9;
    for (const q of ALL_TABLES) { const e = (q.x - x) ** 2 + (q.z - z) ** 2; if (e < best) { best = e; t = q; } }
    if (best < 12) B.gather(x, z, 1000 + key, 0.1 + 0.9 * rnd(key, 73), [t.x, t.z]);
  }
  return B.done();
}

const made = new Map<string, Floor | null>();
export function floorOf(venue: string): Floor | null {
  let f = made.get(venue);
  if (f === undefined) made.set(venue, (f = venue === 'maxwell' ? maxwell() : venue === 'lau-pa-sat' ? lauPaSat() : null));
  return f;
}

/** Where a walker is at `time`. Returns how visible they are, fading at both ends of the route. */
export function walkAt(w: Walker, time: number, shift: number, o: { x: number; z: number; h: number; travel: number }) {
  const L = w.lane, run = time * L.pace + w.off + shift, lap = Math.floor(run / L.len), s = run - lap * L.len;
  const f = s / STEP, n = L.pts.length / 2, i = Math.min(n - 2, Math.floor(f)), t = f - i, P = L.pts;
  const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 3);
  let dx = P[b * 2]! - P[a * 2]!, dz = P[b * 2 + 1]! - P[a * 2 + 1]!;
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  o.x = P[i * 2]! + (P[i * 2 + 2]! - P[i * 2]!) * t - dz * w.side;
  o.z = P[i * 2 + 1]! + (P[i * 2 + 3]! - P[i * 2 + 1]!) * t + dx * w.side;
  o.h = head(dx, dz); o.travel = run;
  return Math.max(0, Math.min(1, s / 1.2, (L.len - s) / 1.2));
}

/** Which lap of their route a walker is on, and how many metres remain of it. */
export const lapOf = (w: Walker, time: number, shift: number) => Math.floor((time * w.lane.pace + w.off + shift) / w.lane.len);
export const leftOf = (w: Walker, time: number, shift: number) => (lapOf(w, time, shift) + 1) * w.lane.len - (time * w.lane.pace + w.off + shift);
