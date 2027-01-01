/**
 * Lays a hand-fitted plan of trees beside one stretch of a route. Existing models are resized, turned and set
 * where street photos show trees; standing trees inside the plan's areas give way and spectators stay put.
 */
import type { WorldContext } from '../../../core/world-types';
import type { Track } from '../../../sim/track';
import { makeFrame } from '../../../sim/track/surface';
import { host } from '../../trackside/it/duskverges/hook';
import { crowdStamp } from '../cecil-a/crowd';
import { registry, type ResolvedPlant } from '../core/api';
import { SPECIES, type SpeciesId } from '../core/catalog';
import type { VegDriver } from '../runtime/driver';
import { IS_TALL, type VegField } from '../runtime/field';
import { freeSpot, reserved } from '../runtime/reserved';
import type { Plan, Side, Tree } from './types';

type Box = [number, number, number, number];
interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number } | null }
type Spot = { pos: { x: number; y: number; z: number } };
interface Fans { sets?: Map<string, { n: number; x: ArrayLike<number>; y: ArrayLike<number>; z: ArrayLike<number> }>; build?(): void; defs?(): Iterable<{ id: string; spots?: Spot[] }> }
interface Crowds { sim?: { fans?: Fans; groups?: ({ def?: { inRaces?: boolean; spots?: Spot[] } } | null)[] } }

/** Model bounds run this far past the leafy mass that surveys measure. */
const BOUND = 1.12;
const NEAR = 1.2;
/** How far above or below the road a tree may stand and still belong to the stretch. */
const BAND = 4;

/** Angle of each grown model's crown centre from its trunk, in model space. */
const LEAN: Partial<Record<SpeciesId, number[]>> = {
  'yellow-flame': [0.65, -3.03], angsana: [2.71, 0.31, 2.33], 'sea-almond': [-1.5, -2.31], mahogany: [-2.07, 0.79],
  tembusu: [0.24, -0.43], 'rain-tree': [1.66, -3.1, 1.79], hopea: [-1.82, -1.41], 'young-street-tree': [-0.81, 1.3],
  sterculia: [0.09, -0.02], gelam: [2.43, -1.69], 'trumpet-tree': [-0.57, 1.22], pulai: [-1.76, 2.56],
  'hero-spreading-tree': [-1.96, -2.73, -1.61],
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const near = (l: [number, number][] | undefined, x: number, z: number) => !!l?.some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < NEAR * NEAR);

export function fitSize(id: SpeciesId, m: { height: number; crown: number }, h: number, c: number): [number, number] {
  const k = clamp(h / m.height, 0.5, 1.6), bound = SPECIES[id].kind === 'palm' ? 1 : BOUND;
  return [k, clamp((c * bound) / (m.crown * k), 0.68, 1.35)];
}

/** Ground the crowd keeps clear around a trunk. */
export function berth(id: SpeciesId, scale: number, spread: number) {
  const i = SPECIES[id], crown = (i.crown / 2) * scale * spread;
  return (i.height * scale < 8.5 ? Math.max(0.8, crown * 0.8) : Math.max(0.5, (i.trunk / 2) * scale * 2.2) + (crown > 8 ? 0.5 : 0.2)) + 0.2;
}

export const inArea = (p: Plan, s: number, side: Side, e: number) => p.clear.some((a) => a[2] === side && s >= a[0] && s <= a[1] && e >= a[3] && e <= a[4]);

export interface Stats { trees: number; dropped: number; moved: number[]; skipped: number[]; fans: number; ms: number }

/** Steps tried around a spot, as [along, outward] in units of half a metre. */
const NUDGE: [number, number][] = [[0, 0]];
for (let k = 1; k <= 8; k++) NUDGE.push([k, 0], [-k, 0], [0, k], [k, 1], [-k, 1]);

export class StreetFit {
  stats: Stats = { trees: 0, dropped: 0, moved: [], skipped: [], fans: 0, ms: 0 };
  private f: VegField;
  private box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  private hint: [number, number, number][] = [];
  private fr = makeFrame();
  private roads: Roads | undefined;
  private list: ResolvedPlant[] | null = null;
  private mine = new Set<number>();
  private freed: (() => void)[] = [];
  private off: (() => void) | null = null;
  private sig: string | null = null;
  private stamp = '';
  private seen = -1;
  private gone = new Set<number>();

  constructor(private ctx: WorldContext, private d: VegDriver, private t: Track, private plan: Plan) {
    this.f = d.field;
    this.roads = ctx.world.services.get('roads') as Roads | undefined;
    const t0 = performance.now(), [s0, s1] = plan.span;
    for (let s = s0 - 20; s <= s1 + 20; s += 10) { const p = t.pointAt(0, s, 0); this.hint.push([s, p.x, p.z]); this.grow(p.x, p.z, 40); }
    for (const q of plan.trees) if (q.xz) this.grow(q.xz[0], q.xz[1], 10);
    for (const q of plan.drop ?? []) this.grow(q[0], q[1], 10);
    this.f.sync();
    if (plan.clear.length || plan.drop?.length) this.off = this.f.hide({ bounds: this.box, plant: (i) => this.yields(i) });
    this.refresh();
    this.stats.ms = Math.round(performance.now() - t0);
  }

  private grow(x: number, z: number, m: number) {
    const b = this.box;
    b[0] = Math.min(b[0], x - m); b[1] = Math.min(b[1], z - m); b[2] = Math.max(b[2], x + m); b[3] = Math.max(b[3], z + m);
  }

  private at(s: number, side: number, e: number) {
    const f = this.t.frameAt(0, s, this.fr), o = side > 0 ? f.L + e : -(f.R + e);
    return { x: f.x + f.fz * o, y: f.y, z: f.z - f.fx * o, fx: f.fx, fz: f.fz, ix: -f.fz * side, iz: f.fx * side };
  }

  private locate(x: number, y: number, z: number) {
    let best = this.hint[0], bd = Infinity;
    for (const q of this.hint) { const k = (q[1] - x) ** 2 + (q[2] - z) ** 2; if (k < bd) { bd = k; best = q; } }
    if (bd > 50 * 50) return null;
    const l = this.t.locateOn(0, x, y, z, best[0]);
    if (Math.abs(y - l.y) > BAND) return null;
    const f = this.t.frameAt(0, l.s, this.fr), side: Side = l.offset > 0 ? 1 : -1;
    return { s: l.s, side, e: Math.abs(l.offset) - (side > 0 ? f.L : f.R) };
  }

  private yields(i: number) {
    const d = this.f.d, p = this.plan;
    if (!IS_TALL[d.sp[i]] || this.mine.has(i)) return false;
    const x = d.x[i], z = d.z[i];
    let hit = near(p.drop, x, z);
    if (!hit && p.clear.length && (!d.custom[i] || p.owned) && !near(p.keep, x, z)) {
      const l = this.locate(x, d.y[i], z);
      hit = !!l && inArea(p, l.s, l.side, l.e);
    }
    if (hit && this.f.present(i)) this.gone.add(i);
    return hit;
  }

  /** Everyone standing beside the stretch, as flat [x, y, z]. */
  private people() {
    const b = this.box, out: number[] = [];
    const add = (x: number, y: number, z: number) => { if (x > b[0] && z > b[1] && x < b[2] && z < b[3]) out.push(x, y, z); };
    const sim = (globalThis as { __crowds?: Crowds }).__crowds?.sim, F = sim?.fans;
    if (F?.sets) {
      F.build?.();
      for (const s of F.sets.values()) for (let i = 0; i < s.n; i++) add(s.x[i], s.y[i], s.z[i]);
      for (const g of F.defs?.() ?? []) if (!F.sets.has(g.id)) for (const q of g.spots ?? []) add(q.pos.x, q.pos.y, q.pos.z);
      for (const g of sim?.groups ?? []) if (g?.def?.inRaces) for (const q of g.def.spots ?? []) add(q.pos.x, q.pos.y, q.pos.z);
    }
    if (this.plan.fans) {
      const live = host.crowd?.home;
      if (live) for (const q of live) add(q[0], q[1], q[2]);
      else for (const [s, side, e] of this.plan.fans) { const p = this.at(s, side, e); add(p.x, p.y, p.z); }
    }
    return out;
  }

  /** Lay the plan again when spectators change. */
  refresh() {
    const f = this.f;
    f.sync();
    const stamp = `${crowdStamp()}|${this.plan.fans ? host.crowd?.home.length ?? 0 : 0}`;
    if (stamp === this.stamp && f.version === this.seen) return;
    this.stamp = stamp;
    const people = this.people(), out: ResolvedPlant[] = [], moved: number[] = [], skipped: number[] = [];
    this.unfree();
    let sig = '';
    this.plan.trees.forEach((q, n) => {
      const got = this.tree(q, people);
      if (!got) { skipped.push(n); return; }
      if (got.k) moved.push(n);
      sig += `${n}:${got.k},`;
      out.push(got.p);
    });
    Object.assign(this.stats, { trees: out.length, dropped: this.gone.size, moved, skipped, fans: people.length / 3 });
    if (sig !== this.sig) { this.sig = sig; this.swap(out.length ? out : null); }
    this.seen = f.version;
  }

  private ground(x: number, z: number, y: number) {
    const g = this.roads?.surfaceAt?.(x, z, y)?.y ?? this.ctx.world.groundHeight(x, z);
    return Number.isFinite(g) && Math.abs(g - y) < 2.5 ? g : y + 0.12;
  }

  private tree(q: Tree, people: number[]) {
    const view = this.d.view!, p0 = this.at(q.s, q.side, q.e);
    if (q.xz) { p0.x = q.xz[0]; p0.z = q.xz[1]; }
    const probe = q.grown ? freeSpot(p0.x, p0.z) : null;
    const m = view.sizeAt(q.sp, q.v, p0.x, p0.z), grown = !reserved(p0.x, p0.z);
    probe?.();
    if (!m) return null;
    const [scale, spread] = fitSize(q.sp, m, q.h, q.c), r = berth(q.sp, scale, spread), give = (q.give ?? 2) * 2;
    for (let k = 0; k < NUDGE.length; k++) {
      const [a, o] = NUDGE[k];
      if (Math.abs(a) > give || o > give) continue;
      let p = p0;
      if (k) {
        if (q.xz) p = { ...p0, x: p0.x + (p0.fx * a - p0.ix * o) / 2, z: p0.z + (p0.fz * a - p0.iz * o) / 2 };
        else p = this.at(q.s + a / 2, q.side, q.e + o / 2);
      }
      const y = q.up !== undefined ? p.y + q.up : this.ground(p.x, p.z, p.y);
      let hit = false;
      for (let i = 0; i < people.length && !hit; i += 3) hit = (people[i] - p.x) ** 2 + (people[i + 2] - p.z) ** 2 < r * r && Math.abs(people[i + 1] - y) < 3;
      if (hit) continue;
      const lean = grown || q.sp.startsWith('hero-') ? LEAN[q.sp] : undefined, ang = ((q.lean ?? 70) * Math.PI) / 180;
      const dx = p.fx * Math.cos(ang) + p.ix * Math.sin(ang), dz = p.fz * Math.cos(ang) + p.iz * Math.sin(ang);
      const heading = (lean ? lean[q.v % lean.length] : 0) - Math.atan2(dz, dx);
      if (q.grown) this.freed.push(freeSpot(p.x, p.z));
      const plant: ResolvedPlant = { species: q.sp, x: p.x, y: y - 0.05, z: p.z, heading, scale, spread, variant: q.v };
      if (q.glow) plant.indoor = q.glow;
      return { k, p: plant };
    }
    return null;
  }

  private unfree() { for (const u of this.freed.splice(0)) u(); }

  private swap(next: ResolvedPlant[] | null) {
    if (this.list) registry.plants.delete(this.list);
    this.list = next; this.mine.clear();
    if (next) registry.plants.add(next);
    registry.version++;
    this.f.sync();
    const ids = next && this.f.idsOf(next);
    if (ids) { for (const i of ids) this.mine.add(i); this.f.unhide(ids); }
    this.d.view?.snap();
  }

  dispose() {
    if (this.list) this.swap(null);
    this.unfree();
    this.off?.(); this.off = null;
    this.d.view?.snap();
  }
}
