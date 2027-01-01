/**
 * Refits the trees beside a race route to the corridor survey and street photos, so oversized crowns
 * stop hiding facades. Plans are built offline by tools/vegetation-fit. `?vegfit=0` turns it off.
 */
import { registry, type ResolvedPlant } from '../core/api';
import { isSpecies, type SpeciesId } from '../core/catalog';
import { INFO, type VegField } from '../runtime/field';
import { isSited } from '../sitetrees/sets';
import { setRefitted, type Placed } from './placed';

export const STRIDE = 8;
/** Model bounds run this far past the leafy mass that surveys measure. */
const BOUND = 1.12;

export interface FitPlan {
  species: string[];
  /** Flat [x, z, ...] of the trees taken out. */
  drop: number[];
  /** Flat [species, variant, x, z, height, crown, heading, from, ...]. `from` indexes the dropped tree it replaces, -1 for an added tree, or -2 for one that stands on the ground `owner` clears. */
  trees: number[];
  /** Flat [x, z, ...] of trees taken out of those a lookdev stretch draws itself. */
  kit?: number[];
  /** Name of that stretch's root in the scene. */
  owner?: string;
  /** Trees added with `from` -1 may stand in the band a track clears of generated canopies. Other clearances still apply. */
  verge?: boolean;
  /** Floodlight each tree gets at night, one per tree, where 1 is a fully lit crown; -1 leaves it to the lamps. */
  light?: number[];
}
export interface Size { height: number; crown: number; variants: number }
export type SizeAt = (id: SpeciesId, v: number, x: number, z: number) => Size | null;

export const fitWanted = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('vegfit') ?? '');

const G = 2, NEAR = 0.6;
const key = (x: number, z: number) => (Math.floor(x / G) + 8192) * 16384 + Math.floor(z / G) + 8192;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class DropIndex {
  private grid = new Map<number, number[]>();
  readonly bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  constructor(readonly pts: readonly number[]) {
    const b = this.bounds;
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const x = pts[i], z = pts[i + 1];
      b[0] = Math.min(b[0], x - NEAR); b[1] = Math.min(b[1], z - NEAR); b[2] = Math.max(b[2], x + NEAR); b[3] = Math.max(b[3], z + NEAR);
      for (const k of new Set([key(x - NEAR, z - NEAR), key(x + NEAR, z - NEAR), key(x - NEAR, z + NEAR), key(x + NEAR, z + NEAR)])) {
        const l = this.grid.get(k);
        if (l) l.push(i >> 1); else this.grid.set(k, [i >> 1]);
      }
    }
  }
  /** Index of the dropped tree at (x, z), or -1. */
  at(x: number, z: number) {
    const l = this.grid.get(key(x, z));
    if (l) for (const i of l) if ((this.pts[i * 2] - x) ** 2 + (this.pts[i * 2 + 1] - z) ** 2 < NEAR * NEAR) return i;
    return -1;
  }
}

export interface Fitted { species: SpeciesId; variant: number; x: number; z: number; height: number; crown: number; heading: number; from: number; light?: number }

export function decode(p: FitPlan): Fitted[] {
  const out: Fitted[] = [], t = p.trees;
  for (let i = 0; i + STRIDE <= t.length; i += STRIDE) {
    const species = p.species[t[i]];
    if (!species || !isSpecies(species)) continue;
    out.push({ species, variant: t[i + 1], x: t[i + 2], z: t[i + 3], height: t[i + 4], crown: t[i + 5], heading: t[i + 6], from: t[i + 7], ...((p.light?.[i / STRIDE] ?? -1) >= 0 ? { light: p.light![i / STRIDE] } : {}) });
  }
  return out;
}

/** Scale and spread that draw a model at the wanted size without distorting it. */
export function fitSize(m: Size, height: number, crown: number): [number, number] {
  const k = clamp(height / m.height, 0.5, 1.6);
  return [k, clamp((crown * BOUND) / (m.crown * k), 0.7, 1.35)];
}

const isTree = (f: VegField, i: number) => { const s = INFO[f.d.sp[i]]; return s.kind === 'tree' && s.family !== 'hero'; };

export class Refit {
  private drop: DropIndex;
  private trees: (Fitted & { scale: number; spread: number })[] = [];
  private mine = new Set<number>();
  private list: ResolvedPlant[] | null = null;
  private sig = '';
  private off: (() => void) | null = null;
  private seen = -1;
  private seenClear = -1;
  private peek = false;
  private verge: boolean;
  shown = 0;
  /** Whether the stretch named by the plan stands in the scene. */
  private owned = false;

  constructor(private field: VegField, plan: FitPlan, sizeAt: SizeAt, private changed: () => void = () => {}) {
    this.drop = new DropIndex(plan.drop);
    this.verge = !!plan.verge;
    for (const t of decode(plan)) {
      const m = sizeAt(t.species, t.variant, t.x, t.z);
      if (!m) continue;
      const [scale, spread] = fitSize(m, t.height, t.crown);
      this.trees.push({ ...t, scale, spread });
    }
    field.sync();
    if (plan.drop.length) this.off = field.hide({ bounds: this.drop.bounds, plant: (i) => !this.peek && this.replaces(i) >= 0 });
    this.publish([]);
    this.refresh();
  }

  private publish(sizes: Placed[], ids: ArrayLike<number> = []) {
    setRefitted(this.field, {
      sizes: new Map(Array.from(ids, (i, k) => [i, sizes[k]])),
      took: (i) => {
        if (this.replaces(i) < 0) return false;
        this.peek = true;
        const other = this.field.hiddenBy(i);
        this.peek = false;
        return !other;
      },
    });
  }

  private replaces(i: number) {
    const d = this.field.d;
    if (!isTree(this.field, i) || (d.custom[i] && (this.mine.has(i) || isSited(d.sp[i], d.variant[i], 1)))) return -1;
    return this.drop.at(d.x[i], d.z[i]);
  }

  /** Follow clearances and planting that other systems add or remove during the race. */
  refresh() {
    const f = this.field;
    f.sync();
    if (f.version === this.seen && (!this.verge || f.clearVersion === this.seenClear)) return;
    const d = f.d, live = new Map<number, number>(), b = this.drop.bounds;
    if (this.drop.pts.length) f.forCells(b[0], b[1], b[2], b[3], (c) => {
      const one = (i: number) => { if (d.hidden[i] && f.present(i)) { const k = this.replaces(i); if (k >= 0) live.set(k, d.y[i]); } };
      for (let i = c.start; i < c.end; i++) one(i);
      if (c.extra) c.extra.forEach(one);
    });
    const keep: ResolvedPlant[] = [], sizes: Placed[] = [];
    let sig = '';
    this.trees.forEach((t, n) => {
      // A refitted tree stands only while the one it replaces would.
      if (t.from <= -2 && !this.owned) return;
      let y = t.from >= 0 ? live.get(t.from) : f.groundAt(t.x, t.z);
      if (y === undefined || !Number.isFinite(y)) return;
      if (t.from >= 0) {
        const moved = Math.hypot(t.x - this.drop.pts[t.from * 2], t.z - this.drop.pts[t.from * 2 + 1]) > NEAR;
        if (moved) { const g = f.groundAt(t.x, t.z); if (Number.isFinite(g)) y = g; }
      } else if (t.from === -1 && f.blocks(t.species, t.x, y, t.z, t.scale, this.verge)) return;
      sig += n + ',';
      sizes.push({ height: t.height, crown: t.crown, ...(t.light !== undefined ? { light: t.light } : {}) });
      keep.push({ species: t.species, x: t.x, y, z: t.z, heading: t.heading, scale: t.scale, spread: t.spread, variant: t.variant });
    });
    if (sig !== this.sig) {
      this.sig = sig;
      this.swap(keep.length ? keep : null, sizes);
      this.shown = keep.length;
      this.changed();
    }
    this.seen = f.version; this.seenClear = f.clearVersion;
  }

  /** Follow the stretch that owns the ground of trees with `from` -2. */
  own(on: boolean) {
    if (on === this.owned) return;
    this.owned = on; this.seen = -1; this.refresh();
  }

  private swap(next: ResolvedPlant[] | null, sizes: Placed[] = []) {
    if (this.list) registry.plants.delete(this.list);
    this.list = next; this.mine.clear();
    if (next) registry.plants.add(next);
    registry.version++;
    this.field.sync();
    const ids = next && this.field.idsOf(next);
    if (ids) {
      for (const i of ids) this.mine.add(i);
      this.publish(sizes, ids);
      this.field.unhide(ids);
    } else this.publish([]);
  }

  dispose() {
    if (this.list) this.swap(null);
    setRefitted(this.field, null);
    this.off?.(); this.off = null;
    this.changed();
  }
}
