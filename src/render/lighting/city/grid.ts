import type { LocalLightDesc } from '../shared';
import { BIN_ROW, BINS, BIN_CAP, CELL_CAP, DATA_W, GRID_N, GRID_ROW, MAX_LIGHTS, STATIC_BASE, beam, falloff, reachOf } from './layout';
import { PROFILE } from './presets';
import type { ResolvedLight } from './presets';

const CELLS = GRID_N * GRID_N;
export const GRID_OFFSET = GRID_ROW * DATA_W * 4;
export const BIN_OFFSET = BIN_ROW * DATA_W * 4;

export interface Entry {
  light: ResolvedLight;
  /** 0..1 stream-in fade. */
  fade: number;
  key: number;
  /** Slot in the current grid, or 0. */
  slot: number;
  /** Share of the range evaluated analytically (0 = fully baked), fixed until density changes. */
  scale: number;
  /** Smoothed weight in the reflection-streak set. */
  streak: number;
  planned: boolean;
  dead?: boolean;
  /** The shared bake supplies this light's diffuse contribution. */
  covered?: boolean;
  desc?: LocalLightDesc;
}

const BUCKET = 64;
const PLAN_CELL = 8;
const id2 = (x: number, z: number) => (x + 8192) * 16384 + (z + 8192);

/**
 * Horizontal extent a light affects: centre and radius.
 * Road luminaires throw little light at grazing angles, so their footprint is tighter than r.
 */
export function footprint(l: ResolvedLight, range: number, out: Float64Array): void {
  out[0] = l.x; out[1] = l.z; out[2] = range;
  if ((l.profile === PROFILE.spot || l.profile === PROFILE.beam) && l.cosOuter > 0.6) {
    const c = range * 0.5;
    const flat = Math.hypot(l.dx, l.dz);
    out[0] = l.x + l.dx * c; out[1] = l.z + l.dz * c;
    const sinH = Math.sqrt(1 - l.cosOuter * l.cosOuter) * (l.profile === PROFILE.beam ? 1.25 : 1);
    out[2] = Math.min(range, Math.hypot(c, range * Math.min(1, sinH)) + (flat < 0.7 ? range * 0.3 : 0));
  }
}

const fp = new Float64Array(3);

/** Static lights bucketed on the ground plane, plus a density plan that keeps cells bounded. */
export class LightStore {
  private readonly buckets = new Map<number, Entry[]>();
  private readonly plan = new Map<number, number>();
  private pending: Entry[] = [];
  cap = 8;
  size = 0;
  coveredCount = 0;
  version = 0;

  add(e: Entry): void {
    const id = id2(Math.floor(e.light.x / BUCKET), Math.floor(e.light.z / BUCKET));
    let b = this.buckets.get(id);
    if (!b) this.buckets.set(id, (b = []));
    b.push(e);
    this.pending.push(e);
    if (e.covered) this.coveredCount++;
    this.size++;
    this.version++;
  }

  remove(e: Entry): void {
    const id = id2(Math.floor(e.light.x / BUCKET), Math.floor(e.light.z / BUCKET));
    const b = this.buckets.get(id);
    if (!b) return;
    const i = b.indexOf(e);
    if (i < 0) return;
    b[i] = b[b.length - 1]!;
    b.pop();
    if (b.length === 0) this.buckets.delete(id);
    if (e.planned) { this.occupy(e, e.scale, -1); e.planned = false; } else e.dead = true;
    if (e.covered) this.coveredCount--;
    this.size--;
    this.version++;
  }

  *all(): Iterable<Entry> {
    for (const b of this.buckets.values()) yield* b;
  }

  query(x0: number, z0: number, x1: number, z1: number, out: Entry[]): Entry[] {
    out.length = 0;
    const ax = Math.floor(x0 / BUCKET), bx = Math.floor(x1 / BUCKET);
    const az = Math.floor(z0 / BUCKET), bz = Math.floor(z1 / BUCKET);
    if ((bx - ax + 1) * (bz - az + 1) > this.buckets.size) {
      for (const e of this.all()) out.push(e);
      return out;
    }
    for (let i = ax; i <= bx; i++) for (let j = az; j <= bz; j++) {
      const b = this.buckets.get(id2(i, j));
      if (b) for (const e of b) out.push(e);
    }
    return out;
  }

  /** Visit plan cells under a light. mode 0 tests (returns false when full), ±1 updates. */
  private occupy(e: Entry, scale: number, mode: number): boolean {
    if (scale <= 0) return true;
    footprint(e.light, e.light.range * scale, fp);
    const cx = fp[0]! / PLAN_CELL, cz = fp[1]! / PLAN_CELL, r = fp[2]! / PLAN_CELL;
    const i0 = Math.floor(cx - r), i1 = Math.floor(cx + r), j0 = Math.floor(cz - r), j1 = Math.floor(cz + r);
    for (let j = j0; j <= j1; j++) {
      const dz = Math.max(j - cz, 0, cz - j - 1);
      for (let i = i0; i <= i1; i++) {
        const dx = Math.max(i - cx, 0, cx - i - 1);
        if (dx * dx + dz * dz >= r * r) continue;
        const k = id2(i, j);
        const n = this.plan.get(k) ?? 0;
        if (mode === 0) { if (n >= this.cap) return false; }
        else if (n + mode <= 0) this.plan.delete(k);
        else this.plan.set(k, n + mode);
      }
    }
    return true;
  }

  /** Re-read which outdoor lights the shared bake covers. Returns true when any changed. */
  refreshCover(covers: ((d: LocalLightDesc, e: Entry) => boolean) | null): boolean {
    let changed = false;
    for (const e of this.all()) {
      const c = !!covers && !!e.desc && e.light.outdoor && covers(e.desc, e);
      if (c !== !!e.covered) { e.covered = c; changed = true; }
    }
    this.coveredCount = 0;
    if (covers) for (const e of this.all()) if (e.covered) this.coveredCount++;
    if (changed) { this.reset(); this.version++; }
    return changed;
  }

  private reset(): void {
    this.plan.clear();
    this.pending = [...this.all()];
    for (const e of this.pending) e.planned = false;
  }

  /**
   * Decide for each light how much of its range stays analytic. The decision lives in fixed
   * world cells, strongest light first, so it does not change as the camera moves. Crowded
   * lights shrink smoothly (their lost tail goes to the baked layer) before giving up entirely.
   */
  replan(cap: number): boolean {
    if (cap !== this.cap) {
      this.cap = cap;
      this.reset();
    }
    if (!this.pending.length) return false;
    const list = this.pending.filter((e) => !e.dead);
    this.pending = [];
    list.sort((a, b) => b.light.power - a.light.power || a.key - b.key);
    for (const e of list) {
      e.scale = 0;
      if (e.covered) { e.planned = true; continue; }
      // Lights that need their full throw to reach the ground shrink less.
      const minS = Math.min(1, Math.max(0.5, (e.light.reach * 1.7) / e.light.range));
      for (const s of SCALES) {
        const sc = Math.max(minS, s);
        if (this.occupy(e, sc, 0)) { e.scale = sc; break; }
        if (sc === minS) break;
      }
      this.occupy(e, e.scale, 1);
      e.planned = true;
    }
    return true;
  }
}
const SCALES = [1, 0.75, 0.55];

function packList(buf: Float32Array, o: number, list: Uint16Array, base: number, n: number, words: number): void {
  for (let k = 0; k < words; k++) {
    const a = k * 2 < n ? list[base + k * 2]! : 0;
    const b = k * 2 + 1 < n ? list[base + k * 2 + 1]! : 0;
    buf[o + k] = a + b * 4096;
  }
}

/**
 * Whether a light can put more than CUTOFF anywhere in the vertical column over the square
 * centred (cx, cz) with half size `h`.
 */
export function touches(l: ResolvedLight, reach: number, cx: number, cz: number, h: number): boolean {
  const dx = Math.max(Math.abs(cx - l.x) - h, 0), dz = Math.max(Math.abs(cz - l.z) - h, 0);
  const near2 = dx * dx + dz * dz;
  if (near2 >= reach * reach) return false;
  if (l.profile !== PROFILE.spot || l.cosOuter <= 0) return true;
  // Bound the column by a chain of spheres and test each against the cone.
  const rad = h * 1.415, sin = Math.sqrt(1 - l.cosOuter * l.cosOuter);
  const ox = cx - l.x, oz = cz - l.z;
  const top = Math.sqrt(reach * reach - near2), step = Math.max(rad * 1.4, top / 6);
  const bound = Math.hypot(rad, step / 2);
  for (let y = -top + step / 2; y < top + step / 2; y += step) {
    const along = ox * l.dx + y * l.dy + oz * l.dz;
    const d2 = ox * ox + y * y + oz * oz;
    const perp = Math.sqrt(Math.max(0, d2 - along * along));
    if (l.cosOuter * perp - along * sin > bound || along < -bound) continue;
    const d = Math.max(0, Math.sqrt(d2) - bound);
    if (d < reach) return true;
  }
  return false;
}

/** Camera-centred XZ grid of light index lists. */
export class LightGrid {
  x0 = 0;
  z0 = 0;
  cell = PLAN_CELL;
  cap = 8;
  total = CELL_CAP;
  readonly lists = new Uint16Array(CELLS * CELL_CAP);
  private readonly weight = new Float32Array(CELLS * CELL_CAP);
  readonly counts = new Uint8Array(CELLS);
  private readonly dyn = new Uint8Array(CELLS);
  private readonly touched: number[] = [];
  readonly active: Entry[] = [];
  readonly overflow: Entry[] = [];
  maxOccupancy = 0;
  private readonly scratch: Entry[] = [];
  private readonly cells: number[] = [];

  private visit(l: ResolvedLight, range: number): number[] {
    const out = this.cells;
    out.length = 0;
    const reach = reachOf(l, range);
    if (reach <= 0) return out;
    // Stay inside the footprint the density plan reserved.
    footprint(l, range, fp);
    const inv = 1 / this.cell, c = this.cell;
    const cx = (fp[0]! - this.x0) * inv, cz = (fp[1]! - this.z0) * inv, r = fp[2]! * inv;
    const i0 = Math.max(0, Math.floor(cx - r)), i1 = Math.min(GRID_N - 1, Math.floor(cx + r));
    const j0 = Math.max(0, Math.floor(cz - r)), j1 = Math.min(GRID_N - 1, Math.floor(cz + r));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = Math.max(i - cx, 0, cx - i - 1), dz = Math.max(j - cz, 0, cz - j - 1);
      if (dx * dx + dz * dz >= r * r) continue;
      if (touches(l, reach, this.x0 + (i + 0.5) * c, this.z0 + (j + 0.5) * c, c / 2)) out.push(j * GRID_N + i);
    }
    return out;
  }

  build(store: LightStore, cx: number, cz: number, fx: number, fz: number, radius: number, keepNight: boolean): void {
    for (const e of this.active) e.slot = 0;
    this.active.length = 0;
    this.overflow.length = 0;
    this.counts.fill(0);
    this.touched.length = 0;
    this.maxOccupancy = 0;
    const span = this.cell * GRID_N;
    // Origin on plan-cell boundaries keeps occupancy identical to the plan.
    this.x0 = cx - span / 2;
    this.z0 = cz - span / 2;
    const lim = radius + 96;
    const found = store.query(fx - lim, fz - lim, fx + lim, fz + lim, this.scratch);
    const counts = this.counts, lists = this.lists, cap = this.cap;
    for (const e of found) {
      const l = e.light;
      if (!keepNight && !l.always) continue;
      if (e.covered) continue;
      const dx = l.x - fx, dz = l.z - fz, rr = radius + l.range;
      if (dx * dx + dz * dz >= rr * rr) continue;
      if (e.scale < 1) this.overflow.push(e);
      if (e.scale <= 0) continue;
      const slot = STATIC_BASE + this.active.length;
      const cells = this.visit(l, l.range * e.scale);
      let fits = slot < MAX_LIGHTS;
      for (const c of cells) if (counts[c]! >= cap) { fits = false; break; }
      if (!fits) {
        if (e.scale >= 1) this.overflow.push(e);
        continue;
      }
      const range = l.range * e.scale;
      for (const c of cells) {
        const m = counts[c]!, o = c * CELL_CAP;
        // Strongest first, so readers that stop early keep what matters.
        const dx = l.x - (this.x0 + ((c % GRID_N) + 0.5) * this.cell), dz = l.z - (this.z0 + (Math.floor(c / GRID_N) + 0.5) * this.cell);
        const dy = l.profile === PROFILE.spot ? -l.dy * l.reach : l.reach;
        const d2 = Math.max(1, dx * dx + dy * dy + dz * dz), d = Math.sqrt(d2);
        const w = l.power * falloff(l.profile, range, d2) * beam(l, dx / d, dy / d, dz / d);
        let k = m;
        for (; k > 0 && this.weight[o + k - 1]! < w; k--) { lists[o + k] = lists[o + k - 1]!; this.weight[o + k] = this.weight[o + k - 1]!; }
        lists[o + k] = slot;
        this.weight[o + k] = w;
        counts[c] = m + 1;
        if (m + 1 > this.maxOccupancy) this.maxOccupancy = m + 1;
      }
      e.slot = slot;
      this.active.push(e);
    }
  }

  packAll(buf: Float32Array): void {
    this.dyn.set(this.counts);
    for (let c = 0; c < CELLS; c++) packList(buf, GRID_OFFSET + c * 8, this.lists, c * CELL_CAP, this.counts[c]!, 8);
  }

  clearMoving(buf: Float32Array): boolean {
    const any = this.touched.length > 0;
    for (const c of this.touched) {
      if (this.dyn[c] !== this.counts[c]) {
        this.dyn[c] = this.counts[c]!;
        packList(buf, GRID_OFFSET + c * 8, this.lists, c * CELL_CAP, this.counts[c]!, 8);
      }
    }
    this.touched.length = 0;
    return any;
  }

  /** All or nothing, so a moving light never ends on a cell edge. */
  addMoving(buf: Float32Array, slot: number, l: ResolvedLight): boolean {
    const cells = this.visit(l, l.range);
    for (const c of cells) if (this.dyn[c]! >= this.total) return false;
    for (const c of cells) {
      const m = this.dyn[c]!;
      this.lists[c * CELL_CAP + m] = slot;
      this.dyn[c] = m + 1;
      this.touched.push(c);
      packList(buf, GRID_OFFSET + c * 8, this.lists, c * CELL_CAP, m + 1, 8);
    }
    return true;
  }
}

/** Azimuth bins around the main camera for long glossy streaks. */
export class StreakBins {
  readonly lists = new Uint16Array(BINS * BIN_CAP);
  readonly counts = new Uint8Array(BINS);

  clear(): void { this.counts.fill(0); }

  /** Returns [first bin, count] for a light at offset (dx, dz). */
  static span(dx: number, dz: number, halfAngle: number): [number, number] {
    const a = (Math.atan2(dz, dx) / (2 * Math.PI) + 0.5) * BINS;
    const w = Math.min(BINS / 2 - 1, (halfAngle / (2 * Math.PI)) * BINS);
    const i0 = Math.floor(a - w), i1 = Math.floor(a + w);
    return [i0, i1 - i0 + 1];
  }

  add(slot: number, first: number, n: number, cap: number): boolean {
    for (let i = 0; i < n; i++) if (this.counts[(first + i + BINS) % BINS]! >= cap) return false;
    for (let i = 0; i < n; i++) {
      const b = (first + i + BINS) % BINS;
      this.lists[b * BIN_CAP + this.counts[b]!] = slot;
      this.counts[b]!++;
    }
    return true;
  }

  pack(buf: Float32Array): void {
    for (let b = 0; b < BINS; b++) packList(buf, BIN_OFFSET + b * 4, this.lists, b * BIN_CAP, this.counts[b]!, 4);
  }
}
