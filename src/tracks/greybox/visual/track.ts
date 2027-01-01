import { forwardOf, headingOf, leftOf, wrapAngle, type Vec3 } from '../../../sim/kart/types';
import type { GreyboxLayout, RoadRibbon, RoadSample } from '../layout/types';
import { add, v3 } from './geom';

/** Additive layout fields read defensively so older layout types still compile. */
export const isRampSeg = (s: RoadSample): boolean => !!(s as RoadSample & { ramp?: boolean }).ramp;
export const wallHeightOf = (l: GreyboxLayout): number => Math.max(0.5, (l as GreyboxLayout & { wallHeight?: number }).wallHeight ?? 1.1);

export function at(s: RoadSample, off: number): Vec3 {
  return add(s.pos, s.left, off);
}
export function outer(s: RoadSample, side: number): number {
  return s.halfWidth + Math.max(0, side > 0 ? s.shoulderL : s.shoulderR);
}
export function walled(s: RoadSample, side: number): boolean {
  return side > 0 ? s.wallL : s.wallR;
}
export function headingAt(s: RoadSample): number {
  return headingOf(s.tangent.x, s.tangent.z);
}
export function hLeft(s: RoadSample): Vec3 {
  const l = Math.hypot(s.left.x, s.left.z) || 1;
  return v3(s.left.x / l, 0, s.left.z / l);
}

export interface Corner {
  i0: number;
  i1: number;
  apex: number;
  /** +1 left turn. */
  dir: number;
  radius: number;
  turn: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpv = (a: Vec3, b: Vec3, t: number): Vec3 => v3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return v3(a.x / l, a.y / l, a.z / l);
};

export class Track {
  readonly sm: RoadSample[];
  readonly n: number;
  readonly L: number;
  readonly segCount: number;
  /** Smoothed curvature 1/m, + = left. */
  readonly curv: number[];
  readonly corners: Corner[] = [];

  constructor(readonly ribbon: RoadRibbon, readonly index: number) {
    this.sm = ribbon.samples;
    const c = ribbon.closed;
    if (c && this.sm.length > 2) {
      const a = this.sm[0].pos;
      const b = this.sm[this.sm.length - 1].pos;
      if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.05) this.sm = this.sm.slice(0, -1);
    }
    this.n = this.sm.length;
    this.L = ribbon.length;
    this.segCount = c ? this.n : Math.max(0, this.n - 1);
    this.curv = this.computeCurv();
    this.findCorners();
  }
  wrap(i: number): number {
    return this.ribbon.closed ? ((i % this.n) + this.n) % this.n : Math.min(this.n - 1, Math.max(0, i));
  }
  sWrap(s: number): number {
    return this.ribbon.closed ? ((s % this.L) + this.L) % this.L : Math.min(this.L, Math.max(0, s));
  }
  solid(i: number): boolean {
    if (i < 0 || i >= this.segCount) return false;
    const a = this.sm[i];
    return a.solid && !this.isStep(i);
  }
  /** Vertical face between two deck levels. */
  isStep(i: number): boolean {
    if (i < 0 || i >= this.segCount) return false;
    const a = this.sm[i].pos, b = this.sm[(i + 1) % this.n].pos;
    return Math.hypot(b.x - a.x, b.z - a.z) < 0.5 && Math.abs(b.y - a.y) > 0.3;
  }
  isSolid(i: number): boolean {
    if (!this.ribbon.closed) return this.solid(i);
    return this.solid(this.wrap(i));
  }
  wall(i: number, side: number): boolean {
    return walled(this.sm[i], side);
  }
  segEndS(i: number): number {
    return i + 1 < this.n ? this.sm[i + 1].s : this.L;
  }
  find(s: number): [number, number] {
    let lo = 0;
    let hi = this.n - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.sm[m].s <= s) lo = m;
      else hi = m - 1;
    }
    lo = Math.min(lo, Math.max(0, this.segCount - 1));
    const d = this.segEndS(lo) - this.sm[lo].s;
    return [lo, d > 0 ? Math.min(1, Math.max(0, (s - this.sm[lo].s) / d)) : 0];
  }
  sample(sIn: number): RoadSample {
    const s = this.sWrap(sIn);
    const [i, t] = this.find(s);
    const a = this.sm[i];
    const b = this.sm[(i + 1) % this.n];
    return {
      ...a,
      s,
      pos: lerpv(a.pos, b.pos, t),
      tangent: norm(lerpv(a.tangent, b.tangent, t)),
      left: lerpv(a.left, b.left, t),
      normal: norm(lerpv(a.normal, b.normal, t)),
      halfWidth: lerp(a.halfWidth, b.halfWidth, t),
      shoulderL: lerp(a.shoulderL, b.shoulderL, t),
      shoulderR: lerp(a.shoulderR, b.shoulderR, t),
    };
  }
  /** Nearest (s, offset). */
  project(p: Vec3): { s: number; off: number; d: number } {
    let best = { s: 0, off: 0, d: Infinity };
    for (let i = 0; i < this.segCount; i++) {
      const a = this.sm[i];
      const b = this.sm[(i + 1) % this.n];
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.min(1, Math.max(0, ((p.x - a.pos.x) * dx + (p.z - a.pos.z) * dz) / l2));
      const c = lerpv(a.pos, b.pos, t);
      const d = Math.hypot(p.x - c.x, (p.y - c.y) * 2, p.z - c.z);
      if (d < best.d) {
        const l = lerpv(a.left, b.left, t);
        best = { s: a.s + (this.segEndS(i) - a.s) * t, off: (p.x - c.x) * l.x + (p.y - c.y) * l.y + (p.z - c.z) * l.z, d };
      }
    }
    return best;
  }
  private computeCurv(): number[] {
    const h = this.sm.map(headingAt);
    const w = 10;
    const raw = this.sm.map((sm, i) => {
      if (this.n < 3) return 0;
      let a = i;
      let b = i;
      for (let g = 0; g < this.n / 4; g++) {
        const na = this.wrap(a - 1);
        const back = (sm.s - this.sm[na].s + this.L) % this.L;
        if (na === a) break;
        a = na;
        if (back >= w) break;
      }
      let fwd = 0;
      for (let g = 0; g < this.n / 4; g++) {
        const nb = this.wrap(b + 1);
        if (nb === b) break;
        b = nb;
        fwd = (this.sm[b].s - sm.s + this.L) % this.L;
        if (fwd >= w) break;
      }
      const back = a === i ? 0 : (sm.s - this.sm[a].s + this.L) % this.L;
      const span = back + fwd;
      return span > 0.1 ? wrapAngle(h[b] - h[a]) / span : 0;
    });
    return raw;
  }
  private findCorners(): void {
    const th = 1 / 110;
    const dirOf = (i: number) => (Math.abs(this.curv[i]) > th ? Math.sign(this.curv[i]) : 0);
    let start = 0;
    if (this.ribbon.closed) {
      start = -1;
      for (let i = 0; i < this.n; i++) if (dirOf(i) === 0) { start = i; break; }
      if (start < 0) start = 0;
    }
    let i = 0;
    while (i < this.n) {
      const d = dirOf(this.wrap(start + i));
      if (!d) { i++; continue; }
      let j = i;
      let peak = 0;
      let apex = this.wrap(start + i);
      let turn = 0;
      let len = 0;
      while (j < this.n && dirOf(this.wrap(start + j)) === d) {
        const k = this.wrap(start + j);
        const ds = k < this.segCount ? this.segEndS(k) - this.sm[k].s : 0;
        const c = Math.abs(this.curv[k]);
        turn += c * ds;
        len += ds;
        if (c > peak) { peak = c; apex = k; }
        j++;
      }
      if (turn > 0.4 && len > 12) this.corners.push({ i0: this.wrap(start + i), i1: this.wrap(start + j - 1), apex, dir: d, radius: 1 / peak, turn });
      i = j;
    }
  }
  /** Signed shortest distance b - a along the ribbon. */
  delta(a: number, b: number): number {
    let d = b - a;
    if (this.ribbon.closed) {
      d = ((d % this.L) + this.L) % this.L;
      if (d > this.L / 2) d -= this.L;
    }
    return d;
  }
}

interface Cell {
  rib: number;
  seg: number;
  q: number[]; // 4 x,z pairs
  y0: number;
  y1: number;
  /** plane through centre */
  c: Vec3;
  nrm: Vec3;
}

/** Spatial hash of the footprint of every drivable area, including gaps that are flown over. */
export class Occupancy {
  private grid = new Map<number, Cell[]>();
  private readonly cs = 16;
  private key(x: number, z: number): number {
    return (x + 4096) * 8192 + (z + 4096);
  }
  add(rib: number, seg: number, pts: Vec3[], c: Vec3, nrm: Vec3, extraUp = 0): void {
    const ys = pts.map((p) => p.y);
    const cell: Cell = { rib, seg, q: pts.flatMap((p) => [p.x, p.z]), y0: Math.min(...ys), y1: Math.max(...ys) + extraUp, c, nrm };
    const xs = pts.map((p) => p.x);
    const zs = pts.map((p) => p.z);
    for (let i = Math.floor(Math.min(...xs) / this.cs); i <= Math.floor(Math.max(...xs) / this.cs); i++)
      for (let j = Math.floor(Math.min(...zs) / this.cs); j <= Math.floor(Math.max(...zs) / this.cs); j++) {
        const k = this.key(i, j);
        let l = this.grid.get(k);
        if (!l) this.grid.set(k, (l = []));
        l.push(cell);
      }
  }
  private dist(q: number[], x: number, z: number): number {
    let pos = false;
    let neg = false;
    let best = Infinity;
    for (let i = 0; i < 4; i++) {
      const ax = q[i * 2], az = q[i * 2 + 1];
      const bx = q[((i + 1) % 4) * 2], bz = q[((i + 1) % 4) * 2 + 1];
      const ex = bx - ax, ez = bz - az;
      const cr = ex * (z - az) - ez * (x - ax);
      if (cr > 0) pos = true;
      else if (cr < 0) neg = true;
      const l2 = ex * ex + ez * ez;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
      best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
    }
    return pos && neg ? best : 0;
  }
  private each(x: number, z: number, r: number, fn: (c: Cell) => boolean): boolean {
    const seen = new Set<Cell>();
    for (let i = Math.floor((x - r) / this.cs); i <= Math.floor((x + r) / this.cs); i++)
      for (let j = Math.floor((z - r) / this.cs); j <= Math.floor((z + r) / this.cs); j++) {
        const l = this.grid.get(this.key(i, j));
        if (!l) continue;
        for (const c of l) {
          if (seen.has(c)) continue;
          seen.add(c);
          if (fn(c)) return true;
        }
      }
    return false;
  }
  /**
   * True when a vertical cylinder (radius r, y0..y1) comes into the clearance envelope above
   * any drivable footprint.
   */
  blocked(x: number, z: number, r: number, y0: number, y1: number, clear = 9, skip?: (rib: number, seg: number) => boolean): boolean {
    return this.each(x, z, r, (c) => c.y1 + clear > y0 && c.y0 - 2.5 < y1 && !(skip && skip(c.rib, c.seg)) && this.dist(c.q, x, z) < r);
  }
  /** Height of drivable surface under the point near y, or null. */
  heightAt(x: number, z: number, y: number, tol: number): number | null {
    let out: number | null = null;
    let best = tol;
    this.each(x, z, 0, (c) => {
      if (c.seg < 0 || c.rib < 0 || this.dist(c.q, x, z) > 0) return false;
      const h = c.c.y - (c.nrm.x * (x - c.c.x) + c.nrm.z * (z - c.c.z)) / Math.max(0.3, c.nrm.y);
      const d = Math.abs(h - y);
      if (d < best) { best = d; out = h; }
      return false;
    });
    return out;
  }
  /** Highest drivable surface below y. */
  below(x: number, z: number, r: number, y: number, skip: (rib: number, seg: number) => boolean): number | null {
    let out: number | null = null;
    this.each(x, z, r, (c) => {
      if (c.y1 < y && !skip(c.rib, c.seg) && this.dist(c.q, x, z) < r) out = Math.max(out ?? -Infinity, c.y1 + (c.seg < 0 ? 10 : 0));
      return false;
    });
    return out;
  }
}

export function buildOccupancy(layout: GreyboxLayout, tracks: Track[]): Occupancy {
  const o = new Occupancy();
  for (const t of tracks) {
    for (let i = 0; i < t.segCount; i++) {
      const a = t.sm[i];
      const b = t.sm[(i + 1) % t.n];
      const pts = [at(a, outer(a, 1)), at(a, -outer(a, -1)), at(b, -outer(b, -1)), at(b, outer(b, 1))];
      const c = lerpv(a.pos, b.pos, 0.5);
      if (t.solid(i)) o.add(t.index, i, pts, c, a.normal);
      else if (!t.isStep(i)) o.add(t.index, -1, pts, c, a.normal, 12);
    }
  }
  const rect = (x: number, y: number, z: number, h: number, w: number, l0: number, l1: number, hgt: number) => {
    const f = forwardOf(h);
    const l = leftOf(h);
    const c = v3(x, y, z);
    const P = (a: number, b: number) => add(add(c, f, a), l, b);
    o.add(-1, -1, [P(l0, w / 2), P(l0, -w / 2), P(l1, -w / 2), P(l1, w / 2)], c, v3(0, 1, 0), hgt);
  };
  for (const r of layout.ramps) rect(r.x, r.y, r.z, r.heading, r.width, 0, r.length, r.height + 4);
  for (const p of layout.pads) {
    const l0 = -p.length / 2;
    rect(p.x, p.y, p.z, p.heading, p.width, l0, l0 + p.length, 0);
  }
  for (const r of layout.rails) {
    for (let i = 0; i + 1 < r.points.length + (r.closed ? 1 : 0); i++) {
      const a = r.points[i];
      const b = r.points[(i + 1) % r.points.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      rect(a.x, Math.min(a.y, b.y), a.z, headingOf(b.x - a.x, b.z - a.z), 4, 0, len, Math.abs(a.y - b.y));
    }
  }
  return o;
}
