import type { LightEmitter, Quality } from '../kit/layer';
import type { Item } from './plan';
import { Grid } from '../kit/geom';
import { rectOf, Zones } from './space';
import { isKitLamp, isLamp, LAMPS, toWorld } from './specs';

// Every street and footway lamp registers a light. Lamps that crowd together share their output.
// Only the low posts along the water merge into one light per run.

/** Spacing in metres between the lights that stand for runs of low posts. */
export const LIGHT_GAP = { low: 45 };

/** Lamps closer than this share output. `full` is the distance at which a neighbour counts in full. */
export const CROWD = { street: { from: 28, full: 14 }, foot: { from: 16, full: 8 } };
/** Output of a lamp standing alone, relative to the renderer's preset. */
export const LAMP_OUTPUT = { street: 2.0, foot: 1.2 };

type LampClass = 'street' | 'foot';
const classOf = (k: string) => (isKitLamp(k) ? 'street' : k === 'kFoot' ? 'foot' : k === 'glowPost' || k === 'kGlow' ? 'low'
  : isLamp(k) ? (LAMPS[k].h < 5 || k === 'promenade' ? 'foot' : 'street') : null);
export const lampClass = (k: string): LampClass | null => { const c = classOf(k); return c === 'low' ? null : c; };

const cache = new WeakMap<Item[], Set<Item>>();

/** Fixtures among `items` that register a light. */
export function litSet(items: Item[]): Set<Item> {
  let lit = cache.get(items);
  if (lit) return lit;
  lit = new Set();
  const low = new Zones();
  for (const it of items) {
    const k = classOf(it.k);
    if (!k) continue;
    if (k === 'low') {
      if (low.hits(it.x, it.z, LIGHT_GAP.low, it.y)) continue;
      low.add(it.x, it.z, 0.1, it.y);
    }
    lit.add(it);
  }
  cache.set(items, lit);
  return lit;
}

/** The lamps standing in one scene, for sharing output between neighbours. */
export class LampCrowd {
  private g = { street: new Grid<Item>(32), foot: new Grid<Item>(32) };
  private memo = new Map<Item, number>();
  constructor(items: Iterable<Item>) {
    for (const it of items) { const k = lampClass(it.k); if (k) this.g[k].insert(rectOf(it.x, it.z), it); }
  }
  private aims = new Map<Item, unknown>();
  /** Other street lamps within `r` metres on the same level. */
  around(it: Item, r: number): Item[] {
    return this.g.street.query(rectOf(it.x, it.z, r)).filter((o) => o !== it && Math.abs(o.y - it.y) <= 5 && Math.hypot(o.x - it.x, o.z - it.z) <= r);
  }
  once<T>(it: Item, make: () => T): T {
    if (!this.aims.has(it)) this.aims.set(it, make());
    return this.aims.get(it) as T;
  }
  /** Share of one lamp's output that `it` carries: 1 alone, less among neighbours. */
  share(it: Item): number {
    let s = this.memo.get(it);
    if (s !== undefined) return s;
    const k = lampClass(it.k);
    if (!k) return 1;
    const { from, full } = CROWD[k];
    let n = 1;
    for (const o of this.g[k].query(rectOf(it.x, it.z, from))) {
      if (o === it || Math.abs(o.y - it.y) > 5) continue;
      n += Math.min(1, Math.max(0, (from - Math.hypot(o.x - it.x, o.z - it.z)) / (from - full)));
    }
    // gentler than an even split: throws overlap only in part, and dense streets read brighter in photos
    this.memo.set(it, (s = Math.max(0.3, n ** -0.5)));
    return s;
  }
}
const crowds = new WeakMap<object, LampCrowd>();
export function crowdOf(key: object, items: () => Iterable<Item>) {
  let c = crowds.get(key);
  if (!c) crowds.set(key, (c = new LampCrowd(items())));
  return c;
}

/** Emitter of one lamp. Crowded lamps give less light and, on the cheaper tiers, throw it less far. */
export function lampLight(k: LampClass, share: number, quality: Quality, x: number, y: number, z: number, color: number, radius: number): LightEmitter {
  const cheap = quality === 'low' || quality === 'medium';
  const trim = cheap ? 0.72 + 0.28 * share : 0.85 + 0.15 * share;
  return { x, y, z, color, intensity: k === 'street' ? 2 : 1, radius, kind: k === 'street' ? 'street' : 'arcade', lamp: { gain: LAMP_OUTPUT[k] * share, trim } };
}

export interface Pool { x: number; z: number; radius: number }
const pools = new WeakMap<Item[], Map<Item, Pool>>();

/** One wider light for each run of low posts, centred on the posts it stands for. */
export function glowPools(items: Item[]): Map<Item, Pool> {
  let out = pools.get(items);
  if (out) return out;
  out = new Map();
  const lit = litSet(items), low = items.filter((i) => classOf(i.k) === 'low');
  const heads = low.filter((i) => lit.has(i)).map((it) => ({ it, pts: [] as [number, number][] }));
  const g = new Grid<(typeof heads)[number]>(64), R = LIGHT_GAP.low;
  for (const h of heads) g.insert(rectOf(h.it.x, h.it.z), h);
  for (const i of low) {
    let best: (typeof heads)[number] | null = null, bd = R;
    for (const h of g.query(rectOf(i.x, i.z, R))) { const d = Math.hypot(h.it.x - i.x, h.it.z - i.z); if (d < bd && Math.abs(h.it.y - i.y) < 3.5) { bd = d; best = h; } }
    best?.pts.push(toWorld(i.x, i.z, i.h, 0, -0.8));
  }
  for (const { it, pts } of heads) {
    if (!pts.length) continue;
    const x = pts.reduce((s, p) => s + p[0], 0) / pts.length, z = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const spread = Math.max(...pts.map((p) => Math.hypot(p[0] - x, p[1] - z)));
    out.set(it, { x, z, radius: Math.min(14, 6 + spread) });
  }
  pools.set(items, out);
  return out;
}
