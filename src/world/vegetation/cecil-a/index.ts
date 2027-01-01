/**
 * Hand-fitted roadside trees on chinatown-sprint, at the end of Cecil Street and on Robinson Road.
 * Existing models are resized, moved, swapped and added to match street photos and the corridor survey.
 */
import type { Track } from '../../../sim/track';
import { registry, type ResolvedPlant } from '../core/api';
import { SPECIES, type SpeciesId } from '../core/catalog';
import type { VegDriver } from '../runtime/driver';
import { IS_TALL, type VegField } from '../runtime/field';
import { Crowd, crowdStamp, type Box } from './crowd';
import type { Plan, Spot, Tree } from './types';

/** Model bounds run this far past the leafy mass that surveys measure. */
const BOUND = 1.12;
/** How far a recorded standing tree may lie from where it was surveyed. */
const NEAR = 1.2;
/** Height of the footway above the road. */
const KERB = 0.12;

/** Angle of each grown model's crown centre from its trunk, in model space. */
const LEAN: Partial<Record<SpeciesId, number[]>> = {
  'yellow-flame': [0.65, -3.03], angsana: [2.71, 0.31, 2.33], 'sea-almond': [-1.5, -2.31], mahogany: [-2.07, 0.79],
  tembusu: [0.24, -0.43], 'rain-tree': [1.66, -3.1, 1.79], hopea: [-1.82, -1.41], 'young-street-tree': [-0.81, 1.3],
  sterculia: [0.09, -0.02], gelam: [2.43, -1.69], 'trumpet-tree': [-0.57, 1.22], pulai: [-1.76, 2.56],
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

export interface Size { height: number; crown: number; variants: number }

/** Scale and spread that draw a model at the wanted size without distorting it. */
export function fitSize(id: SpeciesId, m: Size, h: number, c: number): [number, number] {
  const k = clamp(h / m.height, 0.5, 1.6), bound = SPECIES[id].kind === 'palm' ? 1 : BOUND;
  return [k, clamp((c * bound) / (m.crown * k), 0.7, 1.35)];
}

/** Ground the crowd keeps clear around a trunk. */
export function berth(id: SpeciesId, scale: number, spread: number) {
  const i = SPECIES[id], crown = (i.crown / 2) * scale * spread;
  return (i.height * scale < 8.5 ? Math.max(0.8, crown * 0.8) : Math.max(0.5, (i.trunk / 2) * scale * 2.2) + (crown > 8 ? 0.5 : 0.2)) + 0.15;
}

export interface Stats { trees: number; dropped: number; moved: number; skipped: number; fans: number; ms: number }

export class CecilFit {
  stats: Stats = { trees: 0, dropped: 0, moved: 0, skipped: 0, fans: 0, ms: 0 };
  private f: VegField;
  private box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  private drops: { x: number; z: number; own: boolean }[];
  private list: ResolvedPlant[] | null = null;
  private mine = new Set<number>();
  private off: (() => void) | null = null;
  private sig = '';
  private stamp = '';
  private seen = -1;

  constructor(private d: VegDriver, private t: Track, private plan: Plan) {
    this.f = d.field;
    const t0 = performance.now();
    this.drops = plan.drop.map((q) => { const p = this.spot(q); this.grow(p.x, p.z); return { x: p.x, z: p.z, own: !!q.own }; });
    for (const q of plan.trees) { const p = this.spot(q); this.grow(p.x, p.z); }
    this.f.sync();
    if (this.drops.length) this.off = this.f.hide({ bounds: this.box, plant: (i) => this.dropAt(i) >= 0 });
    this.refresh();
    this.stats.ms = Math.round(performance.now() - t0);
  }

  private grow(x: number, z: number) {
    const b = this.box, m = 12;
    b[0] = Math.min(b[0], x - m); b[1] = Math.min(b[1], z - m); b[2] = Math.max(b[2], x + m); b[3] = Math.max(b[3], z + m);
  }

  /** World point and the unit vectors ahead and toward the road. */
  private at(s: number, side: number, e: number) {
    const f = this.t.frameAt(0, s), o = side > 0 ? f.L + e : -(f.R + e);
    return { x: f.x + f.fz * o, y: f.y, z: f.z - f.fx * o, fx: f.fx, fz: f.fz, ix: -f.fz * side, iz: f.fx * side };
  }

  private spot(q: Spot, step = 0) {
    const p = this.at(q.s + (q.xz ? 0 : step), q.side, q.e);
    if (q.xz) { p.x = q.xz[0] + p.fx * step; p.z = q.xz[1] + p.fz * step; }
    return p;
  }

  private dropAt(i: number) {
    const d = this.f.d;
    if (!IS_TALL[d.sp[i]] || this.mine.has(i)) return -1;
    for (let k = 0; k < this.drops.length; k++) {
      const q = this.drops[k];
      if (q.own === !!d.custom[i] && (q.x - d.x[i]) ** 2 + (q.z - d.z[i]) ** 2 < NEAR * NEAR) return k;
    }
    return -1;
  }

  /** Lay the plan again when spectators or standing trees change. */
  refresh() {
    const f = this.f;
    f.sync();
    const stamp = crowdStamp();
    if (stamp === this.stamp && f.version === this.seen) return;
    this.stamp = stamp;
    const d = f.d, b = this.box, live = new Map<number, number>();
    if (this.drops.length) f.forCells(b[0], b[1], b[2], b[3], (c) => {
      const one = (i: number) => { if (d.hidden[i] && f.present(i)) { const k = this.dropAt(i); if (k >= 0) live.set(k, d.y[i]); } };
      for (let i = c.start; i < c.end; i++) one(i);
      if (c.extra) c.extra.forEach(one);
    });
    const crowd = new Crowd(b), out: ResolvedPlant[] = [];
    let moved = 0, skipped = 0, sig = '';
    this.plan.trees.forEach((q, n) => {
      if (q.from !== undefined && !live.has(q.from)) return;
      const got = this.tree(q, crowd, q.from !== undefined ? live.get(q.from) : undefined);
      if (!got) { skipped++; return; }
      if (got.step) moved++;
      sig += `${n}:${got.step},`;
      out.push(got.p);
    });
    Object.assign(this.stats, { trees: out.length, dropped: live.size, moved, skipped, fans: crowd.count });
    if (sig !== this.sig) { this.sig = sig; this.swap(out.length ? out : null); }
    this.seen = f.version;
  }

  private tree(q: Tree, crowd: Crowd, y0?: number) {
    const view = this.d.view!, p0 = this.spot(q), m = view.sizeAt(q.sp, q.v, p0.x, p0.z);
    if (!m) return null;
    const [scale, spread] = fitSize(q.sp, m, q.h, q.c), r = berth(q.sp, scale, spread);
    // A tree put back on the trunk it replaces takes no new ground from the crowd.
    const was = q.from !== undefined ? this.drops[q.from] : null;
    const stays = !!was && Math.hypot(was.x - p0.x, was.z - p0.z) < 0.8;
    const give = stays ? 0 : q.give ?? 2;
    for (let k = 0; k <= give * 4; k++) {
      const step = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5, p = step ? this.spot(q, step) : p0;
      const y = q.up !== undefined ? p.y + q.up : stays && y0 !== undefined ? y0 : p.y + KERB;
      if (!stays && crowd.near(p.x, y, p.z, r)) continue;
      const lean = LEAN[q.sp], a = ((q.lean ?? 60) * Math.PI) / 180;
      const dx = p.fx * Math.cos(a) + p.ix * Math.sin(a), dz = p.fz * Math.cos(a) + p.iz * Math.sin(a);
      const heading = lean ? lean[q.v % lean.length] - Math.atan2(dz, dx) : q.lean !== undefined ? -Math.atan2(dz, dx) : hash(q.s, q.e) * 6.283;
      return { step, p: { species: q.sp, x: p.x, y, z: p.z, heading, scale, spread, variant: q.v } as ResolvedPlant };
    }
    return null;
  }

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
    this.off?.(); this.off = null;
    this.d.view?.snap();
  }
}
