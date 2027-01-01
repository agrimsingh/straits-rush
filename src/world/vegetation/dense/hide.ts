/** Hides the stock and lookdev plants that dense foliage replaces. */
import type { Camera, Object3D } from 'three';
import { FLAG_ABSOLUTE_Y } from '../core/placement';
import { INFO, IS_TALL, type VegField } from '../runtime/field';
import { Anchors, type Area } from './layout';

export interface Replaced {
  trees?: Area; understory?: Area; grass?: Area;
  /** Where the kit's plants stand. With these, plants the kit does not stand in for are kept. */
  anchors?: Anchors;
  /** Areas where this part removes palms. */
  palms?: Area;
  /** Every tall plant of the layout, tagged with its owner, when trees and palms share areas. */
  share?: { all: Anchors; mine: number; palms: boolean };
}

/** Anchor tags. */
export const PALM = 1;

const ROCK = /scholar|rock|stone|boulder/i;
const KEPT_MODEL = /palm|bamboo|^coco/i;
/** 0 replaced, 1 palm, 2 kept: plants on walls and in pots. */
const KIND = INFO.map((i) => (i.kind === 'palm' ? 1 : i.kind === 'drape' || i.kind === 'climber' || i.family === 'potted' ? 2 : 0));
/** How far above or below the nearest kit plant a stock plant may stand. */
const RISE = { trees: 4, under: 3.5 };

export function replacer(field: VegField, r: Replaced) {
  const some = (a?: Area) => (a && a.size ? a : undefined);
  const trees = some(r.trees), under = some(r.understory), palms = some(r.palms), sh = r.share;
  const test = (x: number, y: number, z: number, tall: boolean, kind: number, fixed: boolean) => {
    if (tall && kind === 1 && palms?.at(x, z, y)) {
      const n = r.anchors?.near(x, y, z);
      if (!n || Math.abs(n.p[1] - y) <= RISE.trees) return true;
    }
    const a = tall ? trees : under;
    if (!a) return false;
    const s = a.at(x, z, y);
    if (!s) return false;
    if (sh) {
      // The nearest layout plant decides which part replaces this one.
      const o = sh.all.near(x, y, z);
      const close = sh.palms && kind === 1 && sh.all.within(x, y, z, 4, sh.mine);
      if (o ? o.tag !== sh.mine && !close : sh.palms !== (kind === 1)) return false;
      if (kind === 1 && sh.palms && !s.all) return !o || Math.abs(o.p[1] - y) <= RISE.trees || close;
    }
    if (s.all || !r.anchors) return true;
    if (kind === 2) return false;
    const n = r.anchors.near(x, y, z);
    if (kind === 1 && !(n && n.tag === PALM && Math.hypot(n.p[0] - x, n.p[2] - z) < 4)) return false;
    if (s.y) return true;
    // Plants on roofs, decks and bridges above or below the kit stay.
    const rise = tall ? RISE.trees : RISE.under;
    if (n) return Math.abs(n.p[1] - y) <= rise;
    return !fixed || !(y - field.groundAt(x, z) > rise);
  };
  const high = !!(trees || palms);
  return {
    any: !!(trees || under || palms),
    plant: (i: number) => {
      const d = field.d, sp = d.sp[i], tall = IS_TALL[sp];
      if (tall ? !high : !under) return false;
      return test(d.x[i], d.y[i], d.z[i], tall, KIND[sp], (d.flags[i] & FLAG_ABSOLUTE_Y) !== 0);
    },
    model: (x: number, y: number, z: number, tall: boolean, name: string) => test(x, y, z, tall, tall && KEPT_MODEL.test(name) ? 1 : 0, false),
  };
}

// Plants that lookdev stretches draw themselves hang off each `nature-plants` group.
interface Group { model: { name: string; tall: boolean }; items: { x: number; y: number; z: number }[]; mats: Float32Array }
interface Scatter { groups: Group[]; update(cam: Camera, force?: boolean): void }
type ModelTest = (x: number, y: number, z: number, tall: boolean, name: string) => boolean;

const tests = new Set<ModelTest>();
const known = new Set<Object3D>();
const saved = new Map<Group, Map<number, Float32Array>>();
let scene: Object3D | null = null, camera: () => Camera;

function apply(o: Object3D) {
  const s = (o as Object3D & { scatter?: Scatter }).scatter;
  if (!s) return false;
  let changed = false;
  for (const g of s.groups) {
    if (ROCK.test(g.model.name)) continue;
    let keep = saved.get(g);
    for (let i = 0; i < g.items.length; i++) {
      const it = g.items[i], k = i * 16, mine = keep?.get(i);
      let hide = false;
      for (const t of tests) if (t(it.x, it.y, it.z, g.model.tall, g.model.name)) { hide = true; break; }
      if (hide === !!mine) continue;
      if (hide) {
        // Leave instances another mask already collapsed to that mask.
        if (g.mats[k + 15] === 0) continue;
        if (!keep) saved.set(g, (keep = new Map()));
        keep.set(i, g.mats.slice(k, k + 16));
        // A zero matrix collapses the instance.
        g.mats.fill(0, k, k + 16);
      } else { g.mats.set(mine!, k); keep!.delete(i); }
      changed = true;
    }
    if (keep && !keep.size) saved.delete(g);
  }
  if (changed) s.update(camera(), true);
  return changed;
}

/** Catch lookdev stretches built since the last scan. Returns whether anything was hidden. */
export function rescanGardens() {
  if (!scene || !tests.size) return false;
  let any = false;
  scene.traverse((o) => {
    if (o.name !== 'nature-plants' || known.has(o) || !(o as any).scatter) return;
    known.add(o);
    if (apply(o)) any = true;
  });
  return any;
}

const boundsOf = (r: Replaced): [number, number, number, number] | null => {
  const all = [r.trees, r.understory, r.grass, r.palms].filter((a): a is Area => !!a && a.size > 0);
  return all.length ? [Math.min(...all.map((a) => a.bounds[0])), Math.min(...all.map((a) => a.bounds[1])), Math.max(...all.map((a) => a.bounds[2])), Math.max(...all.map((a) => a.bounds[3]))] : null;
};

/** Answers worked out ahead of `hideReplaced`. Each holds while the plant stands where it stood. */
interface Ahead { plant: ((i: number) => boolean) | null }
const ahead = new WeakMap<Replaced, Ahead>();

/** Work out over several frames which stock plants `r` replaces, so hiding them is quick. */
export async function planReplaced(field: VegField, r: Replaced, rest: () => Promise<void>) {
  const b = boundsOf(r), t = replacer(field, r);
  if (!b || !t.any) return;
  field.sync();
  const spans: [number, number][] = [];
  let n = 0;
  field.forCells(b[0], b[1], b[2], b[3], (c) => { if (c.end > c.start) { spans.push([c.start, c.end]); n = Math.max(n, c.end); } });
  const known = new Uint8Array(n), y = new Float32Array(n), layout = field.layout;
  let done = 0;
  for (const [s, e] of spans) {
    if (field.layout !== layout) return;
    for (let i = s; i < e; i++) { known[i] = t.plant(i) ? 2 : 1; y[i] = field.d.y[i]; }
    done += e - s;
    if (done > 1500) { done = 0; await rest(); }
  }
  ahead.set(r, { plant: (i) => (known[i] && field.layout === layout && y[i] === field.d.y[i] ? known[i] === 2 : t.plant(i)) });
}

/** Forget the answers `planReplaced` kept. */
export function dropPlan(r: Replaced) { const a = ahead.get(r); if (a) { a.plant = null; ahead.delete(r); } }

/** Stop drawing plants and grass inside the areas. Returns the undo. */
export function hideReplaced(field: VegField, r: Replaced, cam: () => Camera, root?: Object3D): () => void {
  const bounds = boundsOf(r);
  if (!bounds) return () => {};
  const t = replacer(field, r);
  const plan = ahead.get(r);
  const undo = field.hide({
    bounds,
    plant: t.any ? (plan ? (i) => (plan.plant ?? t.plant)(i) : t.plant) : undefined,
    grass: r.grass?.size ? r.grass.has : undefined,
  });
  const gardens = t.any && !!root;
  if (gardens) {
    scene = root!; camera = cam; tests.add(t.model);
    known.forEach(apply); rescanGardens();
  }
  let done = false;
  return () => {
    if (done) return;
    done = true; undo();
    if (!gardens) return;
    tests.delete(t.model);
    known.forEach(apply);
    if (!tests.size) { known.clear(); saved.clear(); scene = null; }
  };
}
