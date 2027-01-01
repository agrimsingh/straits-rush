import type { Clearance } from '../kit/clearance';
import { drivableAt } from '../kit/drivable';
import type { LampThrow, TileCtx } from '../kit/layer';
import { raceArea } from '../kit/race';
import type { RoadEdge } from '../kit/types';
import { lampClass, lampLight, type LampCrowd } from './lights';
import type { Item } from './plan';
import { RANK, type Space } from './space';
import { isKit, LAMPS, lensOf, toWorld, type LampKind, type LampSpec } from './specs';

// Fits each street lamp's pool to the carriageway in front of it: across its full width, and along
// the road until it meets the next lamp's pool.

/** Output of a shaped lamp relative to the round pool it replaces. */
export const THROW_GAIN = 1.0;
/** Longest reach of a shaped lamp. */
export const THROW_MAX = 36;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Carriageway crossed by a ray from (x, z): distance to its near and far kerb, or null. */
function crossing(on: (x: number, z: number) => boolean, x: number, z: number, fx: number, fz: number): [number, number] | null {
  let a = -1, b = -1;
  for (let s = -2; s <= 34; s += 1) {
    if (on(x + fx * s, z + fz * s)) { if (a < 0) a = s; b = s; }
    else if (a < 0 ? s > 14 : s - b > 3) break;
  }
  return a < 0 || b - a < 3 ? null : [a, b + 0.5];
}

export interface Aim { throw: LampThrow; range: number; gain: number; edge: RoadEdge | null }

/** Pool for a head at (x, z), `h` metres over ground at y. `twin` lamps throw both ways. */
export function aimLamp(sp: Space, clear: Clearance, crowd: LampCrowd, it: Item, x: number, y: number, z: number, h: number, radius: number, twin: boolean): Aim {
  const fx = -Math.sin(it.h), fz = -Math.cos(it.h);
  const race = clear.empty ? null : raceArea(clear);
  const on = (px: number, pz: number) => drivableAt(sp.c, px, pz, y) || (!!race && race.heightAt(px, pz, y, 3) !== null);
  let road = crossing(on, x, z, fx, fz);
  const at = road ? Math.max(0, road[0]) + 3 : 4;
  const q = sp.near(x + fx * at, z + fz * at, y, (e) => e.kind !== 'service');
  const edge = (q ?? sp.near(x, z, y))?.e ?? null;
  // across a junction the ray runs on down the side street
  if (road && q && road[1] - road[0] > q.e.width + 8 && Math.abs(q.dx * fx + q.dz * fz) < 0.5) {
    const far = at - q.lat * (q.dz * fx - q.dx * fz) + q.e.width / 2;
    if (far - road[0] > 4) road = [road[0], Math.min(road[1], far + (race ? 3 : 0))];
  }

  // Neighbours ahead and behind along the road, and across it.
  let next = 60, prev = 60, facing = 0;
  const width = road ? road[1] : h;
  for (const o of crowd.around(it, 60)) {
    const ox = o.x - x, oz = o.z - z, u = ox * fx + oz * fz, v = oz * fx - ox * fz;
    const turn = -Math.sin(o.h) * fx - Math.cos(o.h) * fz, both = o.k.endsWith('Twin');
    if (u > width * 0.55 && u < width + 10) { if (turn < -0.3 || both) facing = Math.max(facing, 1 - clamp((Math.abs(v) - 6) / 30, 0, 1)); }
    else if (Math.abs(u) < 9 && Math.abs(v) > 6 && (turn > 0.3 || both)) { if (v > 0) next = Math.min(next, v); else prev = Math.min(prev, -v); }
  }
  // the pool is symmetric along the road, so lean toward the longer gap
  const gap = Math.max(next, prev) * 0.75 + Math.min(next, prev) * 0.25;
  const along = clamp(gap * 0.6, Math.max(h * 1.5, 14), Math.max(h * 2.2, 21));

  let shift: number, front: number, back: number;
  if (twin) {
    const other = crossing(on, x, z, -fx, -fz);
    shift = 0;
    front = back = clamp(Math.max(road?.[1] ?? h, other?.[1] ?? h), h * 0.8, h * 1.6);
  } else if (road) {
    const near = Math.max(0, road[0]), far = Math.min(road[1], near + 24);
    // the plateau spans the carriageway and eases out over the footways
    shift = clamp((near + far) / 2, 0, h * 1.4);
    front = clamp(far - shift + 1.5, h * 0.6, h * 1.5);
    back = clamp(shift - near + 3, 5, h * 1.6);
  } else {
    shift = h * 0.3; front = h * 0.9; back = h * 0.7;
  }
  const reach = Math.max(along, shift + front, back - shift);
  const range = clamp(Math.hypot(reach * 1.15, h), radius, Math.max(radius, Math.min(THROW_MAX, Math.max(28, h * 3.3))));
  // lamps facing each other across the road share its light
  const gain = THROW_GAIN * (1 - 0.15 * facing);
  return { throw: { x: fx, z: fz, height: h, shift, front, back, along }, range, gain, edge };
}

/** Cooler white for the main roads of the business district. */
export const CBD_WHITE = 0xffeddc;
const DOWNTOWN = new Set(['cbd', 'tanjong-pagar']);
export const cbdRoad = (e: RoadEdge | null) => !!e && RANK[e.kind] >= 2 && DOWNTOWN.has(e.district);

/**
 * Light of one lamp, seated in the lens of the model drawn at this distance. From medium up a street
 * lamp's pool follows its road. A twin lamp keeps one light between its heads, without a halo there.
 */
export function emitLamp(ctx: TileCtx, sp: Space, crowd: LampCrowd, src: Item, it: Item, model: string, y: number) {
  const k = lampClass(it.k);
  if (!k) return;
  const share = crowd.share(src), kit = isKit(it.k), L: LampSpec | null = kit ? null : LAMPS[it.k as LampKind];
  const [h, reach] = lensOf(model, ctx.lod > 0), twin = it.k === 'kLampTwin' || L?.arms === 2;
  const [x, z] = toWorld(it.x, it.z, it.h, 0, twin ? 0 : -reach);
  const color = L ? L.color : k === 'street' ? 0xfff0dc : it.shore ? 0xffc888 : 0xffd7a6;
  const radius = L ? (it.shore ? 12 : Math.min(L.radius, k === 'foot' ? 12 : 28)) : k === 'street' ? 29 : it.shore ? 12 : 15;
  // a dim wash under shore columns; the pools along the water come from the low fixtures
  const e = lampLight(it.shore ? 'foot' : k, share, ctx.quality, x, y + h, z, color, radius), lamp = e.lamp!;
  if (twin) lamp.halo = 0;
  if (k === 'street' && !it.shore && ctx.quality !== 'low') {
    const a = crowd.once(src, () => aimLamp(sp, ctx.clear, crowd, src, x, y, z, h, radius, twin));
    lamp.throw = a.throw; lamp.range = a.range;
    // shaped pools overlap more than round ones, so crowded lamps give up a little more
    lamp.gain *= a.gain * share ** 0.25;
    lamp.trim = ctx.quality === 'medium' ? 0.85 + 0.15 * share : 1;
    // the cooler white is brighter per unit, so hold luminance level
    if (it.k !== 'heritage' && cbdRoad(a.edge)) { lamp.tint = CBD_WHITE; lamp.gain *= 0.96; }
  }
  ctx.light(e);
}
