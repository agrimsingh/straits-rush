import type { City } from '../kit/city';
import { drivableAt, nearLane } from '../kit/drivable';
import { asphaltAt, footwayAt } from '../kit/footway';
import type { Item, Line, Plan } from './plan';
import type { Space } from './space';
import { isKit, isKitLamp, isLamp, LAMPS, LINE_SIZE, sizeOf, toWorld, type LampKind } from './specs';

// Keeps furniture off the carriageway the surface layer actually generates, which is wider than the
// nominal road at kerb returns, bus bays and merges. Resolved lazily, per tile.

/** True when generated carriageway covers (x, z) on the level near y. */
export const onAsphalt = (c: City, x: number, z: number, y: number) => asphaltAt(c, x, z, y) !== null;

/** Clearance kept from lane centres. */
export const LANE_GAP = 1;

export const lampRadius = (k: LampKind) => (LAMPS[k].arms > 0 && k !== 'promenade' ? 0.6 : 0.3);

/** Clearance radius the composer tests for an item. */
export function clearRadius(it: Item) {
  if (isLamp(it.k)) return lampRadius(it.k);
  if (isKit(it.k)) return isKitLamp(it.k) ? 0.6 : Math.min(sizeOf(it.k)[0], 0.6);
  const [r, half] = sizeOf(it.k);
  return r + half;
}

/** Whether any part of an item's footprint stands on carriageway. */
export function footOnAsphalt(c: City, it: Item, x = it.x, z = it.z, h = it.h) {
  const on = (u: number, v: number) => { const [px, pz] = toWorld(x, z, h, u, v); return onAsphalt(c, px, pz, it.y); };
  if (onAsphalt(c, x, z, it.y)) return true;
  if (it.k === 'shelter') {
    const L = it.len! / 2, D = it.depth! / 2;
    for (let u = -L; u <= L + 0.01; u += 3) if (on(u, -D) || on(u, D)) return true;
    return false;
  }
  const [r, half] = sizeOf(it.k), q = Math.min(r, 0.5) * 0.8;
  if (half) return on(-half - q, 0) || on(half + q, 0) || on(-half, -q) || on(half, -q) || on(-half, q) || on(half, q);
  return on(0, -q) || on(0, q) || on(q, 0) || on(-q, 0);
}

const fixedUp = new WeakMap<Item, Item | null>();
const SEATS = [0.5, 1, 1.5, 2, 2.5, 3, -0.5, -1];
const SEATED = new Set<string>(['bin', 'recycle', 'postBox', 'totem', 'planterRound']);
const paved = (c: City, x: number, z: number) => { const k: string | undefined = footwayAt(c, x, z)?.kind; return k === 'footway' || k === 'path'; };

/** Step dressing that landed in a grass verge back onto the paving behind it. */
function seat(sp: Space, it: Item): Item | null {
  const c = sp.c, here: string | undefined = footwayAt(c, it.x, it.z)?.kind;
  if (here === 'median' || here === 'island') return null;
  const bench = it.k === 'bench' || it.k === 'benchBay';
  if (!bench && !SEATED.has(it.k)) return it;
  if (here !== 'verge' && !(bench && !here)) return it;
  const half = sizeOf(it.k)[1];
  for (const d of SEATS) {
    const [x, z] = toWorld(it.x, it.z, it.h, 0, d + 0.3);
    if (!paved(c, x, z) || !paved(c, ...toWorld(x, z, it.h, 0, -0.3)) || sp.inBuilding(x, z, 0.4)) continue;
    if (half && !(paved(c, ...toWorld(x, z, it.h, half, 0)) && paved(c, ...toWorld(x, z, it.h, -half, 0)))) continue;
    if (sp.trees.hits(x, z, 0.6)) continue;
    return { ...it, x, z };
  }
  return bench ? null : it;
}
const STEPS = [0.4, 0.8, 1.2, 1.7, 2.3, 3];

/** The item itself, a copy stepped back off the carriageway, or null when there is nowhere to stand. */
export function offAsphalt(plan: Plan, it: Item): Item | null {
  const hit = fixedUp.get(it);
  if (hit !== undefined) return hit;
  const sp = plan.space, c = sp.c;
  let out: Item | null = it;
  if (footOnAsphalt(c, it)) {
    out = null;
    // a deck lamp has nowhere else to stand
    if (it.fixed) { fixedUp.set(it, null); return null; }
    const half = sizeOf(it.k)[1];
    // back away from the road first, then sideways
    const dirs = it.k === 'shelter' || half ? [[0, 1], [0.6, 1], [-0.6, 1]] : [[0, 1], [0.7, 0.7], [-0.7, 0.7], [1, 0], [-1, 0], [0, -1]];
    search: for (const d of STEPS) for (const [u, v] of dirs) {
      const [x, z] = toWorld(it.x, it.z, it.h, u * d, v * d);
      if (footOnAsphalt(c, it, x, z) || sp.inBuilding(x, z, 0.3) || !sp.dry(x, z)) continue;
      if (it.k === 'shelter') {
        const L = it.len! / 2, D = it.depth! / 2;
        if ([-L, 0, L].some((a) => { const [px, pz] = toWorld(x, z, it.h, a, D); return sp.inBuilding(px, pz, 0.3) || !sp.dry(px, pz); })) continue;
      }
      out = { ...it, x, z };
      break search;
    }
  }
  if (out && it.dressed) out = seat(sp, out);
  fixedUp.set(it, out);
  return out;
}

/**
 * Whether a barrier segment of half width r overlaps carriageway, generated or drivable, or comes
 * within LANE_GAP of a lane centre. `exact` also asks the full simulation surface and lane graph.
 */
export function segmentOnRoad(sp: Space, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, exact = false) {
  const c = sp.c, ex = bx - ax, ez = bz - az, L = Math.hypot(ex, ez) || 1e-6;
  const n = Math.max(1, Math.ceil(L / 1)), ox = (ez / L) * r, oz = (-ex / L) * r;
  const on = (x: number, y: number, z: number) => onAsphalt(c, x, z, y) || drivableAt(c, x, z, y, exact);
  for (let k = 0; k <= n; k++) {
    const t = k / n, x = ax + ex * t, y = ay + (by - ay) * t, z = az + ez * t;
    if (on(x, y, z) || on(x + ox, y, z + oz) || on(x - ox, y, z - oz)) return true;
    if (sp.nearLane(x, z, y, LANE_GAP + r) || (exact && nearLane(c, x, z, y, LANE_GAP + r))) return true;
  }
  return false;
}

const checked = new WeakMap<Line, Map<number, boolean>>();
/** Test for spans of a line that cross the carriageway. Only the spans asked about are sampled. */
export function spansOnAsphalt(plan: Plan, l: Line) {
  let seen = checked.get(l);
  if (!seen) checked.set(l, (seen = new Map()));
  const memo = seen, p = l.pts, r = LINE_SIZE[l.k].r + 0.05;
  return (i: number) => {
    let b = memo.get(i);
    if (b === undefined) memo.set(i, (b = segmentOnRoad(plan.space, p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5], r)));
    return b;
  };
}
