/** Trees and palms composed together on Maxwell Road. Spectators stay where they stand. */
import type { BufferAttribute, BufferGeometry, Mesh, Object3D } from 'three';
import type { RaceSession, WorldContext } from '../../../core/world-types';
import { trackOf } from '../../../sim/track';
import { makeFrame } from '../../../sim/track/surface';
import { tileIndex } from '../../roads/iterate/maxwell-photo/atlas';
import { registry } from '../core/api';
import type { VegDriver } from '../runtime/driver';
import { INFO, IS_TALL } from '../runtime/field';
import { build, inArea, yields, type Ground, type Person } from './build';
import { FIXED, SURVEYED } from './crowd';
import { PLAN, S0, S1, type Area, type Plan, type Side } from './plan';

export interface Planted { stats: Record<string, unknown>; dispose(): void }
interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number } | null }
type Spot = { pos: { x: number; y: number; z: number } };
interface Fans { sets: Map<string, { n: number; x: ArrayLike<number>; y: ArrayLike<number>; z: ArrayLike<number> }>; build?(): void; defs?(): Iterable<{ id: string; spots?: Spot[] }> }
interface Crowds { sim?: { fans?: Fans; groups?: ({ def?: { inRaces?: boolean; spots?: Spot[] } } | null)[] } }
type Locate = (x: number, y: number, z: number) => Person | null;

const STREETSCAPE = 'roads-it:maxwell-photo';

/** Everyone standing beside the stretch. */
function spectators(locate: Locate): { people: Person[]; live: boolean } {
  const people: Person[] = [];
  const add = (x: number, y: number, z: number) => { const l = locate(x, y, z); if (l && l.e < 12) people.push(l); };
  const unpack = (t: Record<Side, number[]>) => { for (const side of [1, -1] as Side[]) for (let i = 0; i < t[side].length; i += 2) people.push({ s: t[side][i], side, e: t[side][i + 1] }); };
  const sim = (globalThis as { __crowds?: Crowds }).__crowds?.sim, fans = sim?.fans;
  if (fans?.sets) {
    // Lay out groups still waiting, so they are read as they will stand and before these plants exist.
    fans.build?.();
    for (const set of fans.sets.values()) for (let i = 0; i < set.n; i++) add(set.x[i], set.y[i], set.z[i]);
    for (const d of fans.defs?.() ?? []) if (!fans.sets.has(d.id)) for (const q of d.spots ?? []) add(q.pos.x, q.pos.y, q.pos.z);
    for (const g of sim?.groups ?? []) if (g?.def?.inRaces) for (const q of g.def.spots ?? []) add(q.pos.x, q.pos.y, q.pos.z);
  }
  const live = people.length > 0;
  if (!live) unpack(SURVEYED);
  unpack(FIXED);
  return { people, live };
}

/** Take the stakes of the streetscape's replaced young trees out. Its beds, edging and railings stay. */
function strip(root: Object3D | undefined, box: number[], locate: Locate, stakes: Area[]): () => void {
  const undo: (() => void)[] = [];
  const memo = new Map<number, Person | null>();
  const where = (x: number, y: number, z: number) => {
    const k = Math.floor(x * 2 + 8192) * 16384 + Math.floor(z * 2 + 8192);
    let l = memo.get(k);
    if (l === undefined) memo.set(k, (l = locate(x, y, z)));
    return l;
  };
  for (const o of root?.children ?? []) {
    const g = (o as Mesh).geometry as BufferGeometry | undefined, I = g?.index, P = g?.attributes.position, U = g?.attributes.cpUv, b = g?.boundingBox;
    if (!g || !I || !P || !U || !b || b.max.x < box[0] || b.min.x > box[2] || b.max.z < box[1] || b.min.z > box[3]) continue;
    const keep: number[] = [];
    for (let i = 0; i < I.count; i += 3) {
      const a = I.getX(i), tile = U.getZ(a);
      // Stakes carry a dark tie at chest height.
      if (tile === tileIndex.wood || tile === tileIndex.dark) {
        const l = where(P.getX(a), P.getY(a), P.getZ(a));
        if (l && l.s > 1094 && inArea(stakes, l.s, l.side, l.e) && (tile === tileIndex.wood || (l.e > 2.2 && l.e < 3.6 && l.s > 1095 && l.s < 1150))) continue;
      }
      keep.push(a, I.getX(i + 1), I.getX(i + 2));
    }
    if (keep.length === I.count) continue;
    g.setIndex(keep);
    undo.push(() => g.setIndex(I as BufferAttribute));
  }
  return () => undo.forEach((f) => f());
}

export function replant(ctx: WorldContext, race: RaceSession, d: VegDriver, plan: Plan = PLAN): Planted | null {
  const t = trackOf(race.track);
  if (!t) return null;
  const t0 = performance.now(), F = d.field, view = d.view, undo: (() => void)[] = [];
  const roads = ctx.world.services.get('roads') as Roads | undefined, fr = makeFrame();
  const G: Ground = {
    at(s, side, e) {
      const f = t.frameAt(0, s, fr), l = side > 0 ? f.L + e : -(f.R + e);
      return { x: f.x + f.fz * l, y: f.y, z: f.z - f.fx * l };
    },
    ground: (x, z, y) => roads?.surfaceAt?.(x, z, y)?.y ?? null,
    size: (id, v, x, z) => view?.sizeAt(id, v, x, z) ?? null,
  };

  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity], hint: [number, number, number][] = [];
  for (let s = S0 - 20; s <= S1 + 30; s += 10) {
    const p = t.pointAt(0, s, 0);
    hint.push([s, p.x, p.z]);
    box[0] = Math.min(box[0], p.x - 30); box[1] = Math.min(box[1], p.z - 30); box[2] = Math.max(box[2], p.x + 30); box[3] = Math.max(box[3], p.z + 30);
  }
  const locate: Locate = (x, y, z) => {
    if (x < box[0] || z < box[1] || x > box[2] || z > box[3]) return null;
    let best = hint[0], bd = Infinity;
    for (const q of hint) { const k = (q[1] - x) ** 2 + (q[2] - z) ** 2; if (k < bd) { bd = k; best = q; } }
    if (bd > 32 * 32) return null;
    const l = t.locateOn(0, x, y, z, best[0]);
    if (l.s < S0 - 10 || l.s > S1 + 20 || Math.abs(y - l.y) > 4) return null;
    const f = t.frameAt(0, l.s, fr), side: Side = l.offset > 0 ? 1 : -1;
    return { s: l.s, side, e: Math.abs(l.offset) - (side > 0 ? f.L : f.R) };
  };

  F.sync();
  const { people, live } = spectators(locate);
  const got = build(G, plan, people);

  registry.plants.add(got.plants); registry.version++;
  F.sync();
  const ids = F.idsOf(got.plants), mine = new Set(ids ?? []);
  undo.push(() => { if (registry.plants.delete(got.plants)) { registry.version++; F.sync(); } });
  // By place, so planting that other layers add later gives way too.
  let gone = 0;
  const stakes: Area[] = [];
  undo.push(F.hide({ bounds: box, plant: (i) => {
    if (mine.has(i)) return false;
    const D = F.d;
    if (!IS_TALL[D.sp[i]]) return false;
    const l = locate(D.x[i], D.y[i], D.z[i]);
    if (!l || !yields(plan, got.trunks, INFO[D.sp[i]].id, l)) return false;
    if (F.present(i)) gone++;
    if (INFO[D.sp[i]].id === 'young-street-tree') stakes.push([l.s - 1, l.s + 1, l.side, l.e - 1, l.e + 1]);
    return true;
  } }));
  if (ids) F.unhide(ids);
  undo.push(strip(race.root.getObjectByName(STREETSCAPE), box, locate, stakes));
  view?.snap();
  return {
    stats: { trees: got.plants.length, replaced: gone, moved: got.moved, spectators: people.length, live, ms: Math.round(performance.now() - t0) },
    dispose() { for (const u of undo.splice(0).reverse()) u(); view?.snap(); },
  };
}
