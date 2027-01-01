import { inMask, makeMask } from '../../core/masks';
import type { Exclusion } from '../../core/masks';
import type { Ring } from '../../core/geo';

export const NO_SHELTER = -10000;

interface Shelter { area: Exclusion; top: number }

const CELL = 32;
const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);

/** Spatial hash of sheltered areas. */
export class ShelterIndex {
  private grid = new Map<number, Shelter[]>();
  private big: Shelter[] = [];
  count = 0;
  version = 0;

  add(ring: Ring, top: number): () => void { return this.insert(makeMask('rain', { ring }), top); }
  insert(area: Exclusion, top: number): () => void {
    const b = area.bounds;
    if (!Number.isFinite(top) || !(b.maxX >= b.minX) || !(b.maxZ >= b.minZ)) return () => {};
    const s: Shelter = { area, top };
    const i0 = Math.floor(b.minX / CELL), i1 = Math.floor(b.maxX / CELL), j0 = Math.floor(b.minZ / CELL), j1 = Math.floor(b.maxZ / CELL);
    const lists: Shelter[][] = [];
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 2000) lists.push(this.big);
    else for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = key(i, j);
      let l = this.grid.get(k);
      if (!l) this.grid.set(k, (l = []));
      lists.push(l);
    }
    for (const l of lists) l.push(s);
    this.count++; this.version++;
    let live = true;
    return () => {
      if (!live) return;
      live = false;
      for (const l of lists) { const i = l.indexOf(s); if (i >= 0) l.splice(i, 1); }
      this.count--; this.version++;
    };
  }

  near(x0: number, z0: number, x1: number, z1: number): Shelter[] {
    const out = new Set<Shelter>();
    const hit = (s: Shelter) => { const b = s.area.bounds; return b.minX <= x1 && b.maxX >= x0 && b.minZ <= z1 && b.maxZ >= z0; };
    for (const s of this.big) if (hit(s)) out.add(s);
    if (this.grid.size) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++)
        for (const s of this.grid.get(key(i, j)) ?? []) if (hit(s)) out.add(s);
    return [...out];
  }

  /** Highest shelter top over (x, z), or NO_SHELTER. With `y`, ignores shelters below that height. */
  topAt(x: number, z: number, y = -Infinity): number {
    if (!this.count) return NO_SHELTER;
    let top = NO_SHELTER;
    const test = (s: Shelter) => { if (s.top > top && s.top > y && inMask(s.area, x, z)) top = s.top; };
    this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))?.forEach(test);
    this.big.forEach(test);
    return top;
  }
}

export const MAP_N = 256;
export const MAP_CELL = 0.5;
export const MAP_SIZE = MAP_N * MAP_CELL;

export type GroundSampler = (x: number, z: number, y: number) => number | null;

/**
 * Camera-following top-down map, addressed toroidally so scrolling only rewrites new cells.
 * Channels: r shelter top, g shelter coverage, b ground height, a ground present.
 */
export class WeatherMap {
  readonly data = new Float32Array(MAP_N * MAP_N * 4);
  private cov = new Float32Array(MAP_N * MAP_N);
  private top = new Float32Array(MAP_N * MAP_N);
  private tmp = new Float32Array(MAP_N * MAP_N);
  private acc = new Float32Array(MAP_N);
  /** World cell of the window's min corner. */
  i0 = 0; j0 = 0;
  private gi = NaN; private gj = NaN; private gy = 0;
  private sv = -1;
  private full = true;
  hasShelter = false;

  constructor() {
    for (let k = 0; k < MAP_N * MAP_N; k++) { this.data[k * 4] = NO_SHELTER; this.data[k * 4 + 2] = 4; this.data[k * 4 + 3] = 1; }
  }

  invalidate(): void { this.full = true; this.sv = -1; }

  get centerX(): number { return (this.i0 + MAP_N / 2) * MAP_CELL; }
  get centerZ(): number { return (this.j0 + MAP_N / 2) * MAP_CELL; }

  /** Returns true when the texture contents changed. */
  update(idx: ShelterIndex, cx: number, cy: number, cz: number, ground: GroundSampler | null): boolean {
    const STEP = 16; // move in 8 m steps
    const gi = Math.floor((cx / MAP_CELL - MAP_N / 2) / STEP + 0.5) * STEP;
    const gj = Math.floor((cz / MAP_CELL - MAP_N / 2) / STEP + 0.5) * STEP;
    const moved = gi !== this.gi || gj !== this.gj;
    const level = Math.abs(cy - this.gy) > 3;
    if (!moved && this.sv === idx.version && !(ground && (level || this.full))) return false;
    const pi = this.gi, pj = this.gj;
    this.i0 = this.gi = gi; this.j0 = this.gj = gj;

    if (ground && (moved || level || this.full)) {
      if (level || this.full) this.gy = cy;
      const B = 4, REACH = 56; // one query per 2 m, within 28 m of the centre
      const inOld = (i: number, j: number) => Math.abs(i - pi - MAP_N / 2 + B / 2) < REACH && Math.abs(j - pj - MAP_N / 2 + B / 2) < REACH;
      const all = level || this.full || !Number.isFinite(pi);
      const lo = MAP_N / 2 - REACH, hi = MAP_N / 2 + REACH;
      const oi = all ? -1e9 : pi, oj = all ? -1e9 : pj;
      const s0 = all ? 0 : Math.floor(lo / B) * B, s1 = all ? MAP_N : MAP_N - s0;
      for (let j = gj + s0; j < gj + s1; j += B) for (let i = gi + s0; i < gi + s1; i += B) {
        const di = i - gi + B / 2, dj = j - gj + B / 2;
        const inWindow = i >= oi && i < oi + MAP_N && j >= oj && j < oj + MAP_N;
        const wanted = di > lo && di < hi && dj > lo && dj < hi;
        if (inWindow && (!wanted || inOld(i, j))) continue;
        const h = wanted ? ground((i + B / 2) * MAP_CELL, (j + B / 2) * MAP_CELL, cy) : null;
        const ok = h !== null && Number.isFinite(h), hv = ok ? h : 0, av = ok ? 1 : 0;
        const d = this.data;
        for (let y = 0; y < B; y++) {
          let o = (((j + y) & (MAP_N - 1)) * MAP_N + (i & (MAP_N - 1))) * 4 + 2;
          for (let x = 0; x < B; x++, o += 4) { d[o] = hv; d[o + 1] = av; }
        }
      }
      this.full = false;
    }

    if (moved || this.sv !== idx.version) {
      this.sv = idx.version;
      this.rasterize(idx);
    }
    return true;
  }

  private rasterize(idx: ShelterIndex): void {
    const x0 = this.i0 * MAP_CELL, z0 = this.j0 * MAP_CELL;
    const list = idx.near(x0 - 4, z0 - 4, x0 + MAP_SIZE + 4, z0 + MAP_SIZE + 4);
    const had = this.hasShelter;
    this.hasShelter = list.length > 0;
    if (!had && !this.hasShelter) return;

    // Work in window space, then copy back toroidally.
    const { cov, top, tmp } = this;
    cov.fill(0); top.fill(NO_SHELTER);
    for (const s of list) {
      const b = s.area.bounds;
      const a0 = Math.max(0, Math.floor((b.minX - x0) / MAP_CELL)), a1 = Math.min(MAP_N - 1, Math.floor((b.maxX - x0) / MAP_CELL));
      const c0 = Math.max(0, Math.floor((b.minZ - z0) / MAP_CELL)), c1 = Math.min(MAP_N - 1, Math.floor((b.maxZ - z0) / MAP_CELL));
      if (s.area.corridor) {
        for (let c = c0; c <= c1; c++) for (let a = a0; a <= a1; a++) {
          if (inMask(s.area, x0 + (a + 0.5) * MAP_CELL, z0 + (c + 0.5) * MAP_CELL)) this.mark(c * MAP_N + a, s.top);
        }
        continue;
      }
      const r = s.area.ring, xs: number[] = [];
      for (let c = c0; c <= c1; c++) {
        const z = z0 + (c + 0.5) * MAP_CELL;
        xs.length = 0;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          const xi = r[i][0], zi = r[i][1], xj = r[j][0], zj = r[j][1];
          if (zi > z !== zj > z) xs.push(((xj - xi) * (z - zi)) / (zj - zi) + xi);
        }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const s0 = Math.max(0, Math.ceil((xs[k] - x0) / MAP_CELL - 0.5));
          const s1 = Math.min(MAP_N - 1, Math.floor((xs[k + 1] - x0) / MAP_CELL - 0.5));
          for (let a = s0; a <= s1; a++) this.mark(c * MAP_N + a, s.top);
        }
      }
    }
    // Spread heights past the outline so filtering never blends them with empty cells,
    // and soften coverage into a wind-blown margin.
    this.dilate();
    const R = 2, inv = 1 / (2 * R + 1);
    for (let c = 0; c < MAP_N; c++) {
      const row = c * MAP_N;
      let s = cov[row] * (R + 1) + cov[row + 1];
      for (let a = 0; a < MAP_N; a++) {
        s += cov[row + Math.min(MAP_N - 1, a + R)];
        tmp[row + a] = s * inv;
        s -= cov[row + Math.max(0, a - R)];
      }
    }
    const acc = this.acc;
    for (let a = 0; a < MAP_N; a++) acc[a] = tmp[a] * (R + 1) + tmp[MAP_N + a];
    for (let c = 0; c < MAP_N; c++) {
      const add = Math.min(MAP_N - 1, c + R) * MAP_N, sub = Math.max(0, c - R) * MAP_N, row = ((this.j0 + c) & (MAP_N - 1)) * MAP_N;
      for (let a = 0; a < MAP_N; a++) {
        acc[a] += tmp[add + a];
        const o = (row + ((this.i0 + a) & (MAP_N - 1))) * 4;
        this.data[o] = top[c * MAP_N + a];
        this.data[o + 1] = Math.min(1, Math.max(0, Math.round(acc[a] * 25 * inv) / 25));
        acc[a] -= tmp[sub + a];
      }
    }
  }

  private mark(k: number, t: number): void {
    this.cov[k] = 1;
    if (t > this.top[k]) this.top[k] = t;
  }

  private dilate(): void {
    const t = this.top;
    for (let c = 0; c < MAP_N; c++) for (let a = 1; a < MAP_N; a++) { const k = c * MAP_N + a; if (t[k] === NO_SHELTER) t[k] = t[k - 1]; }
    for (let c = 0; c < MAP_N; c++) for (let a = MAP_N - 2; a >= 0; a--) { const k = c * MAP_N + a; if (t[k] === NO_SHELTER) t[k] = t[k + 1]; }
    for (let k = MAP_N; k < t.length; k++) if (t[k] === NO_SHELTER) t[k] = t[k - MAP_N];
    for (let k = t.length - MAP_N - 1; k >= 0; k--) if (t[k] === NO_SHELTER) t[k] = t[k + MAP_N];
  }
}
