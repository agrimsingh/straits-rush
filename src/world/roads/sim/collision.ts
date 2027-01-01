// Free-roam collision provider.
import type { Vec3 } from '../../../core/math';
import type { CollisionProvider, GroundHit, Pose, WallHit, WaterHit } from '../../../sim/trackTypes';
import type { SurfaceType } from '../../../sim/types';
import { bbox, frameAt } from '../kit/geom';
import type { FootwayLayer } from './footways';
import type { Collider, RoadData, RoadEdge } from '../kit/types';
import type { LaneGraph } from './lanes';
import { FlatGrid } from './spatial';
import type { SurfaceField, SurfaceKind } from './surface';

export interface CollisionOptions {
  /** Block seawall and quay edges. Default true. Turn off together with waterDriving to enter the water. */
  seawalls?: boolean;
  /** Water is a drivable surface. Default true (a kart that ends up there floats; otherwise there is no ground). */
  waterDriving?: boolean;
  /** Keep parapets on bridges and flyovers. Default true. */
  parapets?: boolean;
  /** Extra static obstacles, e.g. from runtime/colliders.ts. A function is called on the first wall query. */
  colliders?: Collider[] | (() => Collider[]);
  /** Return false to drop an obstacle (clearance masks). */
  allow?: (x: number, z: number, y: number, kind: string) => boolean;
}

export const SURFACE: Record<SurfaceKind, SurfaceType> = {
  road: 'asphalt', junction: 'asphalt', sidewalk: 'pavement', median: 'pavement', walk: 'pavement', footbridge: 'concrete',
  grass: 'grass', plaza: 'pavement', parking: 'asphalt', sand: 'sand', dirt: 'dirt', paved: 'concrete', water: 'water',
};
const EDGE_SURFACE = { asphalt: 'asphalt', concrete: 'concrete', paving: 'pavement', cobble: 'pavement' } as const;
const W = 9; // ax az bx bz y0a y0b y1a y1b r
/** Cap on wall segments taken from extra colliders. */
export const MAX_EXTRA_WALLS = 60000;

export class RoadCollision implements CollisionProvider {
  readonly id = 'roads';
  inRaces = false;
  base = true;
  /** generated footways used for ground level; null keeps the approximate verges */
  footways: FootwayLayer | null = null;
  /** wall segments contributed by extra colliders */
  extraWalls = 0;
  private pending: (() => Collider[]) | null = null;
  seawalls: boolean;
  waterDriving: boolean;
  private walls: Float64Array = new Float64Array(0);
  private kinds: string[] = [];
  private grid!: FlatGrid;
  private hits: WallHit[] = [];
  wallCount = 0;

  constructor(private data: RoadData, private field: SurfaceField, private graph: () => LaneGraph, private opts: CollisionOptions = {}) {
    this.seawalls = opts.seawalls ?? true;
    this.waterDriving = opts.waterDriving ?? true;
    if (typeof opts.colliders === 'function') this.pending = opts.colliders;
    this.build();
  }

  /** Evaluate deferred extra colliders now. */
  loadColliders() {
    if (!this.pending) return;
    const make = this.pending;
    this.pending = null;
    this.setColliders(make());
  }

  /** Switch in one call between walled shores and open, drivable water. */
  setWaterAccess(open: boolean) { this.seawalls = !open; if (open) this.waterDriving = true; }
  setColliders(list: Collider[]) { this.pending = null; this.opts = { ...this.opts, colliders: list }; this.build(); }

  private build() {
    const buf: number[] = []; this.kinds = [];
    const f = this.field, d = this.data, allow = this.opts.allow;
    const add = (ax: number, az: number, bx: number, bz: number, a0: number, b0: number, a1: number, b1: number, r: number, kind: string) => {
      if (allow && !allow((ax + bx) / 2, (az + bz) / 2, Math.max(a0, b0) + 1, kind)) return;
      buf.push(ax, az, bx, bz, a0, b0, a1, b1, r); this.kinds.push(kind);
    };
    const decks: number[] = [];
    /**
     * Add a wall guarding a surface at height `own`, trimming its span so that it never enters the
     * driving space of another carriageway.
     */
    const guard = (ax: number, az: number, bx: number, bz: number, a0: number, b0: number, a1: number, b1: number, r: number, kind: string, ownA: number, ownB: number, skip: number) => {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 4));
      const span = (t: number, k: number) => {
        const y0 = a0 + (b0 - a0) * t, y1 = a1 + (b1 - a1) * t, own = ownA + (ownB - ownA) * t;
        let lo = -Infinity, hi = Infinity;
        for (let u = 0; u <= 3; u++) {
          const v = (k + u / 3) / n, m = f.decksAt(ax + (bx - ax) * v, az + (bz - az) * v, 0.5, skip, decks);
          for (let i = 0; i < m; i++) {
            const y = decks[i];
            if (y + 1.3 < y0 - 0.2 || y + 0.3 > y1 + 0.2) continue;
            if (Math.abs(y - own) < 2.2 || (y > own ? y + 0.2 < own + 0.9 : y + 1.5 > own + 1)) return null;
            if (y > own) hi = Math.min(hi, y + 0.2); else lo = Math.max(lo, y + 1.5);
          }
        }
        return [lo, hi];
      };
      let start = 0, cur: number[] | null | undefined;
      const emit = (t0: number, t1: number, c: number[]) => {
        const at = (p: number, q: number, t: number) => p + (q - p) * t;
        const l0 = Math.max(at(a0, b0, t0), c[0]), l1 = Math.max(at(a0, b0, t1), c[0]), h0 = Math.min(at(a1, b1, t0), c[1]), h1 = Math.min(at(a1, b1, t1), c[1]);
        if (h0 - l0 > 0.5 || h1 - l1 > 0.5) add(at(ax, bx, t0), at(az, bz, t0), at(ax, bx, t1), at(az, bz, t1), l0, l1, h0, h1, r, kind);
      };
      for (let k = 0; k < n; k++) {
        const c = span((k + 0.5) / n, k);
        if (cur !== undefined && (cur === null) === (c === null) && (!cur || !c || (cur[0] === c[0] && cur[1] === c[1]))) continue;
        if (cur) emit(start / n, k / n, cur);
        start = k; cur = c;
      }
      if (cur) emit(start / n, 1, cur);
    };
    const inner = new Set(d.junctions.flatMap((j) => j.inner));
    // Is there drivable surface at about y here that doesn't belong to e?
    const open = (x: number, z: number, y: number, e: RoadEdge, outward: boolean) => {
      if (!f.query(x, z, y + 1.3, false, false)) return false;
      const o = f.out;
      if (Math.abs(o.y - y) > 1.3) return false;
      if (o.kind === 'junction') return outward || o.edge !== e.id;
      return o.edge !== e.id && o.edge >= 0 && (o.kind === 'road' || o.kind === 'median' || o.kind === 'sidewalk');
    };
    for (const e of d.edges) {
      if (e.grade === 'ground' || inner.has(e.id)) continue;
      const high = e.grade === 'elevated' || e.grade === 'ramp';
      for (const side of [1, -1] as const) {
        // small outset keeps the wall forgiving and clear of the kerb
        const off = (f.reach(e, side) + 0.4) * side;
        const s0 = 0, s1 = e.length, n = Math.max(1, Math.ceil(s1 / 4));
        const pts = Array.from({ length: n + 1 }, (_, i) => { const fr = frameAt(e.pts, e.cum, s0 + ((s1 - s0) * i) / n); return { x: fr.x + fr.dz * off, z: fr.z - fr.dx * off, y: fr.y, lx: fr.dz * side, lz: -fr.dx * side }; });
        let run: typeof pts = [];
        const flush = () => {
          for (let i = 1; i < run.length;) {
            let k = i;
            while (k < run.length - 1 && k - i < 6) {
              const a = run[i - 1], b = run[k + 1], m = run[k], ex = b.x - a.x, ez = b.z - a.z, l = Math.hypot(ex, ez) || 1;
              const dev = Math.abs((m.x - a.x) * ez - (m.z - a.z) * ex) / l, mid2 = run[(i - 1 + ((k - i + 2) >> 1))];
              if (dev > 0.15 || Math.abs((mid2.x - a.x) * ez - (mid2.z - a.z) * ex) / l > 0.15) break;
              k++;
            }
            const a = run[i - 1], b = run[k];
            const ta = f.terrain(a.x, a.z), tb = f.terrain(b.x, b.z);
            if (e.grade === 'elevated') { if (this.opts.parapets !== false) guard(a.x, a.z, b.x, b.z, a.y - 1, b.y - 1, a.y + 1.4, b.y + 1.4, 0.1, 'parapet', a.y, b.y, e.id); }
            else if (high) guard(a.x, a.z, b.x, b.z, Math.min(ta, a.y) - 1, Math.min(tb, b.y) - 1, a.y + 1.4, b.y + 1.4, 0.1, 'parapet', a.y, b.y, e.id);
            else if (e.grade === 'trench') guard(a.x, a.z, b.x, b.z, a.y - 1, b.y - 1, Math.max(ta, a.y) + 1.4, Math.max(tb, b.y) + 1.4, 0.1, 'trench', a.y, b.y, e.id);
            else guard(a.x, a.z, b.x, b.z, a.y - 1, b.y - 1, ta - a.y < 6.5 ? ta + 1.4 : a.y + 5.5, tb - b.y < 6.5 ? tb + 1.4 : b.y + 5.5, 0.1, 'tunnel', a.y, b.y, e.id);
            i = k + 1;
          }
          run = [];
        };
        for (let i = 0; i < n; i++) {
          const a = pts[i], b = pts[i + 1], mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (a.y + b.y) / 2;
          const gap = my - f.terrain(mx, mz);
          let need = high ? gap > 1 || (e.grade === 'elevated' && !f.isLand(mx, mz)) : gap < -1;
          if (!need && !high && e.grade === 'tunnel' && gap <= 1) need = !f.isLand(mx, mz);
          if (need && high && e.grade === 'ramp' && gap <= 1.2) need = false;
          if (need) {
            const sm = (((i + 0.5) / n) * e.length);
            const inTrim = sm < e.trimA || sm > e.length - e.trimB;
            if (open(mx, mz, my, e, false) || open(mx + a.lx * 1.8, mz + a.lz * 1.8, my, e, true)) need = false;
            // never run a wall down another carriageway at a similar height
            if (need && f.carriagewayNear(mx, mz, my, -0.6, 2.6, e.id) >= 0) need = false;
            // Inside a merge gore the opposing wall would snag.
            if (need && inTrim && f.hullAt(mx - a.lx, mz - a.lz, my) >= 0 && open(mx + a.lx * 4, mz + a.lz * 4, my, e, true)) need = false;
          }
          if (need) { if (!run.length) run.push(a); run.push(b); } else flush();
        }
        flush();
      }
    }
    // close off the open sides of raised or sunken junction plates
    for (const h of f.hullList) {
      if (!h.high && !h.low) continue;
      const r = h.ring, J = d.junctions[h.id];
      for (let i = 0; i < r.length; i += 2) {
        const k = (i + 2) % r.length, ax = r[i], az = r[i + 1], bx = r[k], bz = r[k + 1], L = Math.hypot(bx - ax, bz - az);
        if (L < 0.5) continue;
        let nx = (bz - az) / L, nz = -(bx - ax) / L;
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        if (nx * (mx - J.x) + nz * (mz - J.z) < 0) { nx = -nx; nz = -nz; }
        const y = h.y, ter = f.terrain(mx, mz);
        if (Math.abs(y - ter) < 1.2 && f.isLand(mx, mz)) continue;
        const steps = Math.ceil(L / 3);
        for (let s = 0; s < steps; s++) {
          const t0 = s / steps, t1 = (s + 1) / steps, cx = ax + (bx - ax) * (t0 + t1) / 2, cz = az + (bz - az) * (t0 + t1) / 2;
          if (f.nearEdge(cx + nx * 1.5, cz + nz * 1.5, y, 1) >= 0 || f.nearEdge(cx, cz, y + 1.5, 1) >= 0 || f.carriagewayNear(cx, cz, y, -0.6, 2.6) >= 0) continue;
          const lo = y - 1, hi = h.low ? (ter - y > 6.5 ? y + 5.5 : ter + 1.4) : y + 1.4;
          if (!h.low && this.opts.parapets === false) continue;
          guard(ax + (bx - ax) * t0 + nx * 0.3, az + (bz - az) * t0 + nz * 0.3, ax + (bx - ax) * t1 + nx * 0.3, az + (bz - az) * t1 + nz * 0.3, lo, lo, hi, hi, 0.1, h.low ? 'trench' : 'parapet', y, y, -1);
        }
      }
    }
    // footbridge railings
    for (const w of d.walks) {
      if (w.grade !== 'elevated' || w.kind === 'steps' || this.opts.parapets === false) continue;
      const p = w.pts;
      for (let i = 0; i + 5 < p.length; i += 3) {
        const ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2], l = Math.hypot(ex, ez);
        // near-vertical links (lifts) get no railings
        if (l < 0.2 || Math.abs(p[i + 4] - p[i + 1]) > l) continue;
        const drop = p[i + 1] - f.terrain(p[i], p[i + 2]);
        if (drop < 1.2 && f.isLand(p[i], p[i + 2])) continue;
        for (const sg of [1, -1]) {
          const o = (Math.max(0.8, w.width / 2) + 0.1) * sg, lx = (ez / l) * o, lz = (-ex / l) * o;
          const mx = p[i] + ex / 2 + lx * 1.6, mz = p[i + 2] + ez / 2 + lz * 1.6, my = (p[i + 1] + p[i + 4]) / 2;
          const id = f.nearEdge(mx, mz, my, 3);
          if (id >= 0) continue;
          if (f.query(p[i] + ex / 2 + lx * 1.8, p[i + 2] + ez / 2 + lz * 1.8, my + 1) && Math.abs(f.out.y - my) < 1 && f.out.walk !== w.id) continue;
          guard(p[i] + lx, p[i + 2] + lz, p[i + 3] + lx, p[i + 5] + lz, p[i + 1] - 0.8, p[i + 4] - 0.8, p[i + 1] + 1.2, p[i + 4] + 1.2, 0.1, 'railing', p[i + 1], p[i + 4], -1);
        }
      }
    }
    // shoreline
    for (const s of d.shores) {
      const p = s.pts;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), n = Math.max(1, Math.ceil(L / 12));
        for (let k = 0; k < n; k++) {
          const ax = p[i] + ((p[i + 2] - p[i]) * k) / n, az = p[i + 1] + ((p[i + 3] - p[i + 1]) * k) / n, bx = p[i] + ((p[i + 2] - p[i]) * (k + 1)) / n, bz = p[i + 1] + ((p[i + 3] - p[i + 1]) * (k + 1)) / n;
          const mx = (ax + bx) / 2, mz = (az + bz) / 2, ya = f.terrain(ax, az), yb = f.terrain(bx, bz), ym = (ya + yb) / 2;
          if (f.query(mx, mz, ym + 2, false, true) && (f.out.kind === 'road' || f.out.kind === 'junction' || f.out.kind === 'sidewalk' || f.out.kind === 'footbridge')) continue;
          // also open where a deck starts just offshore
          const dx = (bx - ax) / (L / n || 1), dz = (bz - az) / (L / n || 1);
          if (f.query(mx - dz * 2, mz + dx * 2, ym + 2.5) && f.out.y > ym - 1) continue;
          guard(ax, az, bx, bz, d.waterY - 1, d.waterY - 1, ya + 1.2, yb + 1.2, 0.15, 'seawall', ya, yb, -1);
        }
      }
    }
    // coverage boundary
    const c = d.coverage, m = 1;
    const ring = [[c.minX + m, c.minZ + m], [c.maxX - m, c.minZ + m], [c.maxX - m, c.maxZ - m], [c.minX + m, c.maxZ - m]];
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 128);
      for (let k = 0; k < n; k++) { buf.push(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n, -500, -500, 500, 500, 0.2); this.kinds.push('boundary'); }
    }
    const before = this.kinds.length;
    const extra = Array.isArray(this.opts.colliders) ? this.opts.colliders : [];
    for (const col of extra) {
      if (this.kinds.length - before >= MAX_EXTRA_WALLS) break;
      const p = col?.pts;
      if (!p || p.length < 2 || !(col.y1 > col.y0) || !p.every(Number.isFinite)) continue;
      const kind = col.layer ?? 'obstacle';
      const b = bbox(p), size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
      if (size < 12 && (p.length === 2 || (p.length >= 8 && p[0] === p[p.length - 2] && p[1] === p[p.length - 1]))) {
        // a small free-standing post inside a carriageway would wall off a lane
        const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        if (f.carriagewayNear(cx, cz, (col.y0 + col.y1) / 2, -1.5, (col.y1 - col.y0) / 2) >= 0) continue;
      }
      if (p.length === 2) { add(p[0], p[1], p[0], p[1], col.y0, col.y0, col.y1, col.y1, col.r ?? 0.5, kind); continue; }
      for (let i = 0; i + 3 < p.length && this.kinds.length - before < MAX_EXTRA_WALLS; i += 2) {
        const ex = p[i + 2] - p[i], ez = p[i + 3] - p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(ex, ez) / 16));
        for (let k = 0; k < n; k++) add(p[i] + (ex * k) / n, p[i + 1] + (ez * k) / n, p[i] + (ex * (k + 1)) / n, p[i + 1] + (ez * (k + 1)) / n, col.y0, col.y0, col.y1, col.y1, col.r ?? 0.1, kind);
      }
    }
    this.extraWalls = this.kinds.length - before;
    this.walls = Float64Array.from(buf);
    this.wallCount = this.kinds.length;
    this.grid = FlatGrid.forRect(c, 16, 128);
    const A = this.walls, pad = 2;
    for (let i = 0; i < this.wallCount; i++) {
      const o = i * W, r = A[o + 8] + pad;
      this.grid.add(Math.min(A[o], A[o + 2]) - r, Math.min(A[o + 1], A[o + 3]) - r, Math.max(A[o], A[o + 2]) + r, Math.max(A[o + 1], A[o + 3]) + r, i);
    }
    this.grid.finish();
  }

  groundAt(pos: Vec3, maxStep = 1.5): GroundHit | null {
    const f = this.field, { x, y, z } = pos;
    if (!f.inBounds(x, z)) return null;
    const lim = y + maxStep;
    if (this.footways ? this.footways.query(x, z, lim) : f.query(x, z, lim)) {
      const o = f.out;
      const gy = Math.min(o.y, lim);
      const surface = (o.kind === 'road' || o.kind === 'junction') && o.edge >= 0 ? EDGE_SURFACE[this.data.edges[o.edge].surface] ?? 'asphalt' : o.kind === 'median' && o.offroad > 0 ? 'grass' : SURFACE[o.kind];
      return { y: gy, normal: { x: o.nx, y: o.ny, z: o.nz }, surface, offroad: o.offroad, route: 'main' };
    }
    if (this.waterDriving && !f.isLand(x, z)) {
      const wy = f.waterY(x, z);
      if (wy <= lim) return { y: wy, normal: { x: 0, y: 1, z: 0 }, surface: 'water', offroad: 0, route: 'main' };
    }
    return null;
  }

  /** Water body under pos, or null over land. */
  waterAt(pos: Vec3): WaterHit | null {
    if (!this.field.inBounds(pos.x, pos.z) || this.field.isLand(pos.x, pos.z)) return null;
    const y = this.field.waterY(pos.x, pos.z);
    return { y, flow: { x: 0, y: 0, z: 0 }, drivable: this.waterDriving };
  }

  /** True inside a tunnel or open cutting below the terrain, where other providers' terrain must not apply. */
  exclusiveAt(pos: Vec3): boolean {
    const f = this.field;
    if (pos.y > f.terrain(pos.x, pos.z) - 1.5) return false;
    return f.query(pos.x, pos.z, pos.y + 1.2, false, false) && (f.out.grade === 'trench' || f.out.grade === 'tunnel');
  }

  wallAt(pos: Vec3, radius: number): WallHit | null { return this.scan(pos, radius, false); }
  wallsAt(pos: Vec3, radius: number): WallHit[] { this.hits = []; this.scan(pos, radius, true); return this.hits; }

  private scan(pos: Vec3, radius: number, all: boolean): WallHit | null {
    if (this.pending) this.loadColliders();
    const g = this.grid, c = g.cell(pos.x, pos.z);
    if (c < 0) return null;
    const A = this.walls, foot = pos.y + 0.45, head = pos.y + 1.2;
    let best = 0, bi = -1, bx = 0, bz = 0, bnx = 0, bnz = 0;
    for (let q = g.offsets[c], end = g.offsets[c + 1]; q < end; q++) {
      const i = g.ids[q], o = i * W;
      const ex = A[o + 2] - A[o], ez = A[o + 3] - A[o + 1], l2 = ex * ex + ez * ez;
      let t = l2 > 1e-9 ? ((pos.x - A[o]) * ex + (pos.z - A[o + 1]) * ez) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = A[o] + ex * t, qz = A[o + 1] + ez * t, dx = pos.x - qx, dz = pos.z - qz, R = radius + A[o + 8], d2 = dx * dx + dz * dz;
      if (d2 >= R * R) continue;
      const y0 = A[o + 4] + (A[o + 5] - A[o + 4]) * t, y1 = A[o + 6] + (A[o + 7] - A[o + 6]) * t;
      if (head < y0 || foot > y1) continue;
      if (!this.seawalls && this.kinds[i] === 'seawall') continue;
      const dist = Math.sqrt(d2), depth = R - dist;
      let nx: number, nz: number;
      if (dist > 1e-5) { nx = dx / dist; nz = dz / dist; } else if (l2 > 1e-9) { const l = Math.sqrt(l2); nx = ez / l; nz = -ex / l; } else { nx = 1; nz = 0; }
      if (all) this.hits.push({ point: { x: qx + nx * A[o + 8], y: pos.y, z: qz + nz * A[o + 8] }, normal: { x: nx, y: 0, z: nz }, depth, kind: this.kinds[i] });
      if (depth > best) { best = depth; bi = i; bx = qx; bz = qz; bnx = nx; bnz = nz; }
    }
    if (bi < 0 || all) return null;
    const r = A[bi * W + 8];
    return { point: { x: bx + bnx * r, y: pos.y, z: bz + bnz * r }, normal: { x: bnx, y: 0, z: bnz }, depth: best, kind: this.kinds[bi] };
  }

  respawnNear(pos: Vec3): Pose | null {
    const g = this.graph();
    const ok = (l: { roadKind: string; length: number; restricted: boolean; next: number[] }) => l.roadKind !== 'service' && l.length > 8 && !l.restricted && l.next.length > 0;
    const h = g.nearest(pos.x, pos.z, { maxDist: 120, y: pos.y, filter: ok }) ?? g.nearest(pos.x, pos.z, { maxDist: 600, y: pos.y, filter: ok }) ?? g.nearest(pos.x, pos.z, { maxDist: 1500 });
    if (!h) return null;
    const l = g.lane(h.lane), m = Math.min(4, l.length / 2);
    const p = g.sample(h.lane, Math.max(m, Math.min(l.length - m, h.s)));
    return { pos: { x: p.x, y: p.y, z: p.z }, heading: p.heading, pitch: p.pitch };
  }
}
