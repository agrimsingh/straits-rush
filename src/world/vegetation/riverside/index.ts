/** Authored planting along both banks of the Singapore River beside river-run's water course. The plan is laid out offline. */
import { registry, type ResolvedPlant } from '../core/api';
import { isSpecies } from '../core/catalog';
import type { VegDriver } from '../runtime/driver';
import { IS_TALL } from '../runtime/field';

export const STRIDE = 8;
export interface BankPlan {
  species: string[];
  /** Flat [species, variant, x, y, z, heading, scale, spread, ...]. */
  plants: number[];
  /** Flat [x, z, ...] of standing trees and palms taken out. */
  drop: number[];
  /** Flat [x, z, r, ...] of circles cleared of city understory. */
  clear: number[];
}
export interface Riverside { stats: { plants: number; dropped: number; ms: number }; dispose(): void }

export function decode(p: BankPlan): ResolvedPlant[] {
  const out: ResolvedPlant[] = [], a = p.plants;
  for (let i = 0; i + STRIDE <= a.length; i += STRIDE) {
    const species = p.species[a[i]];
    if (species && isSpecies(species)) out.push({ species, variant: a[i + 1], x: a[i + 2], y: a[i + 3], z: a[i + 4], heading: a[i + 5], scale: a[i + 6], spread: a[i + 7] });
  }
  return out;
}

const G = 8, key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
class Grid {
  private m = new Map<number, number[]>();
  constructor(private a: number[], private n: number, r: (i: number) => number) {
    for (let i = 0; i + n <= a.length; i += n) {
      const R = r(i), x = a[i], z = a[i + 1];
      for (let u = Math.floor((x - R) / G); u <= Math.floor((x + R) / G); u++) for (let v = Math.floor((z - R) / G); v <= Math.floor((z + R) / G); v++) {
        const l = this.m.get(key(u, v));
        if (l) l.push(i); else this.m.set(key(u, v), [i]);
      }
    }
  }
  hit(x: number, z: number, r: (i: number) => number) {
    const l = this.m.get(key(Math.floor(x / G), Math.floor(z / G)));
    return !!l && l.some((i) => (this.a[i] - x) ** 2 + (this.a[i + 1] - z) ** 2 < r(i) ** 2);
  }
}

export function startRiverside(d: VegDriver, plan: BankPlan): Riverside {
  const t0 = performance.now(), f = d.field, undo: (() => void)[] = [];
  f.sync();
  const list = decode(plan);
  registry.plants.add(list); registry.version++;
  f.sync();
  const ids = f.idsOf(list);
  if (ids) f.unhide(ids);
  undo.push(() => { if (registry.plants.delete(list)) { registry.version++; f.sync(); } });
  let dropped = 0;
  if (plan.drop.length || plan.clear.length) {
    const near = () => 0.6, rad = (i: number) => plan.clear[i + 2];
    const drop = new Grid(plan.drop, 2, near), clear = new Grid(plan.clear, 3, rad);
    const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    const grow = (x: number, z: number, r: number) => { b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], z - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], z + r); };
    for (let i = 0; i < plan.drop.length; i += 2) grow(plan.drop[i], plan.drop[i + 1], 1);
    for (let i = 0; i < plan.clear.length; i += 3) grow(plan.clear[i], plan.clear[i + 1], plan.clear[i + 2]);
    const D = f.d;
    // Plants added by other authored layers stay.
    const hit = (i: number) => {
      const D = f.d;
      if (D.custom[i]) return false;
      return IS_TALL[D.sp[i]] ? drop.hit(D.x[i], D.z[i], near) : clear.hit(D.x[i], D.z[i], rad);
    };
    f.forCells(b[0], b[1], b[2], b[3], (c) => {
      for (let i = c.start; i < c.end; i++) if (D.on[i] && IS_TALL[D.sp[i]] && hit(i)) dropped++;
    });
    undo.push(f.hide({ bounds: b, plant: hit }));
  }
  d.view?.snap();
  return { stats: { plants: list.length, dropped, ms: Math.round(performance.now() - t0) }, dispose() { for (const u of undo.splice(0).reverse()) u(); d.view?.snap(); } };
}
