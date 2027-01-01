/**
 * Hand-fitted fixes for single stretches of the daytime routes, where trees hid buildings or closed into a wall.
 * Each fix is a plan in its own folder. It takes out listed trees and stands existing models in their place.
 */
import type { Camera, Object3D } from 'three';
import { Crowd, crowdStamp, type Box } from '../cecil-a/crowd';
import { registry, type ResolvedPlant } from '../core/api';
import { isSpecies, SPECIES, type SpeciesId } from '../core/catalog';
import { IS_TALL, type VegField } from '../runtime/field';

export const STRIDE = 10;
/** Model bounds run this far past the leafy mass judged from photos. */
const BOUND = 1.12;
/** How far a recorded standing tree may lie from where it was surveyed. */
const NEAR = 0.7;

export interface FixPlan {
  track: string;
  /** Flat [x, z, ...] of tall plants taken out, including those other layers added. */
  drop: number[];
  /** Flat [x, z, ...] of tall plants taken out of those lookdev stretches draw themselves. */
  kit?: number[];
  species: string[];
  /**
   * Flat [species, variant, x, y, z, height, width, heading, from, give, ...]. `from` indexes the dropped tree this
   * one replaces, or is -1 for an added tree. `give` is how far it may step aside for spectators.
   */
  trees: number[];
}
export interface Size { height: number; crown: number; variants: number }
export type SizeAt = (id: SpeciesId, v: number, x: number, z: number) => Size | null;
export interface Placed { p: ResolvedPlant; from: number; give: number; berth: number }
export interface Stats { trees: number; dropped: number; kit: number; skipped: number }

interface Group { model: { tall: boolean }; items: { x: number; y: number; z: number }[]; mats: Float32Array }
interface Scatter { groups: Group[]; update(cam: Camera, force?: boolean): void }
export interface Scene { root: () => Object3D | null | undefined; cam: () => Camera }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function decode(plan: FixPlan, sizeAt: SizeAt): Placed[] {
  const out: Placed[] = [], t = plan.trees;
  for (let i = 0; i + STRIDE <= t.length; i += STRIDE) {
    const id = plan.species[t[i]];
    if (!id || !isSpecies(id)) continue;
    const variant = t[i + 1], x = t[i + 2], y = t[i + 3], z = t[i + 4];
    const m = sizeAt(id, variant, x, z);
    if (!m) continue;
    const info = SPECIES[id];
    const scale = clamp(t[i + 5] / m.height, 0.45, 1.7);
    const spread = info.length > 0 ? clamp(t[i + 6] / (info.length * scale), 0.6, 1.7) : clamp((t[i + 6] * BOUND) / (m.crown * scale), 0.65, 1.4);
    out.push({ p: { species: id, x, y, z, heading: t[i + 7], scale, spread, variant }, from: t[i + 8], give: t[i + 9], berth: Math.max(1, info.trunk * scale * 1.1 + 0.4) });
  }
  return out;
}

function indexOf(pts: readonly number[], x: number, z: number) {
  for (let k = 0; k + 1 < pts.length; k += 2) if ((pts[k] - x) ** 2 + (pts[k + 1] - z) ** 2 < NEAR * NEAR) return k >> 1;
  return -1;
}

/** Plants placed by any fix, which no fix takes out. */
const own = new WeakMap<VegField, Set<number>>();

export class Fix {
  stats: Stats = { trees: 0, dropped: 0, kit: 0, skipped: 0 };
  private placed: Placed[];
  private box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  private list: ResolvedPlant[] | null = null;
  private mine = new Set<number>();
  private all: Set<number>;
  private off: (() => void) | null = null;
  private peek = false;
  private sig: string | null = null;
  private seen = '';
  private scanned = new Set<Object3D>();
  private kids = -1;
  private undo: { o: Object3D; s: Scatter; g: Group; k: number; m: Float32Array }[] = [];

  constructor(private f: VegField, private plan: FixPlan, sizeAt: SizeAt, private changed: () => void = () => {}, private scene?: Scene) {
    this.placed = decode(plan, sizeAt);
    this.all = own.get(f) ?? new Set();
    own.set(f, this.all);
    const b = this.box, grow = (x: number, z: number, m: number) => { b[0] = Math.min(b[0], x - m); b[1] = Math.min(b[1], z - m); b[2] = Math.max(b[2], x + m); b[3] = Math.max(b[3], z + m); };
    for (const q of this.placed) grow(q.p.x, q.p.z, 8);
    for (let i = 0; i + 1 < plan.drop.length; i += 2) grow(plan.drop[i], plan.drop[i + 1], 2);
    f.sync();
    if (plan.drop.length) this.off = f.hide({ bounds: b, plant: (i) => !this.peek && this.takes(i) >= 0 });
    this.refresh();
    changed();
  }

  private takes(i: number) {
    const d = this.f.d;
    if (d.indoor[i] || !IS_TALL[d.sp[i]] || (d.custom[i] && this.all.has(i))) return -1;
    return indexOf(this.plan.drop, d.x[i], d.z[i]);
  }

  /** Follow trees that other layers add or hide, and spectators as they arrive. */
  refresh() {
    this.scan();
    const f = this.f, d = f.d, b = this.box;
    f.sync();
    const seen = `${f.version}|${f.maskVersion}|${f.clearVersion}|${crowdStamp()}`;
    if (seen === this.seen) return;
    const live = new Set<number>();
    if (this.off) f.forCells(b[0], b[1], b[2], b[3], (c) => {
      const one = (i: number) => {
        if (!d.hidden[i] || !f.present(i)) return;
        const k = this.takes(i);
        if (k < 0) return;
        this.peek = true;
        if (!f.hiddenBy(i)) live.add(k);
        this.peek = false;
      };
      for (let i = c.start; i < c.end; i++) one(i);
      if (c.extra) c.extra.forEach(one);
    });
    const crowd = new Crowd(b), out: ResolvedPlant[] = [];
    let sig = '', skipped = 0;
    this.placed.forEach((q, n) => {
      // A replacement stands only while the tree it replaces would.
      if (q.from >= 0 && !live.has(q.from)) return;
      const p = settle(q, crowd);
      if (!p) { skipped++; return; }
      sig += `${n}:${p.x.toFixed(1)}:${p.z.toFixed(1)},`;
      out.push(p);
    });
    Object.assign(this.stats, { trees: out.length, dropped: live.size, skipped });
    if (sig !== this.sig) { this.sig = sig; this.swap(out.length ? out : null); }
    this.seen = `${f.version}|${f.maskVersion}|${f.clearVersion}|${crowdStamp()}`;
  }

  private scan() {
    const kit = this.plan.kit, root = kit?.length ? this.scene?.root() : null;
    if (!kit || !root || !this.scene) return;
    // Stretches hang off the race root, so look again only when its children change.
    const n = root.children.length;
    if (n === this.kids && this.scanned.size && [...this.scanned].every((o) => o.parent)) return;
    this.kids = n;
    const cam = this.scene.cam();
    for (const o of this.scanned) if (!o.parent) { this.scanned.delete(o); this.undo = this.undo.filter((u) => u.o !== o); }
    root.traverse((o) => {
      const s = (o as Object3D & { scatter?: Scatter }).scatter;
      if (o.name !== 'nature-plants' || !s || this.scanned.has(o)) return;
      this.scanned.add(o);
      let hit = false;
      for (const g of s.groups) {
        if (!g.model.tall) continue;
        g.items.forEach((it, i) => {
          const k = i * 16;
          // Leave instances another mask collapsed.
          if (g.mats[k + 15] === 0 || indexOf(kit, it.x, it.z) < 0) return;
          this.undo.push({ o, s, g, k, m: g.mats.slice(k, k + 16) });
          g.mats.fill(0, k, k + 16);
          hit = true;
        });
      }
      if (hit) s.update(cam, true);
    });
    this.stats.kit = this.undo.length;
  }

  private swap(next: ResolvedPlant[] | null) {
    if (!next && !this.list) return;
    if (this.list) registry.plants.delete(this.list);
    for (const i of this.mine) this.all.delete(i);
    this.mine.clear();
    this.list = next;
    if (next) registry.plants.add(next);
    registry.version++;
    this.f.sync();
    const ids = next && this.f.idsOf(next);
    if (ids) {
      for (const i of ids) { this.mine.add(i); this.all.add(i); }
      this.f.unhide(ids);
    }
    this.changed();
  }

  dispose() {
    this.swap(null);
    this.off?.(); this.off = null;
    const touched = new Set<Scatter>();
    for (const u of this.undo) { u.g.mats.set(u.m, u.k); if (u.o.parent) touched.add(u.s); }
    if (this.scene) for (const s of touched) s.update(this.scene.cam(), true);
    this.undo = []; this.scanned.clear();
    this.changed();
  }
}

function settle(q: Placed, crowd: Crowd): ResolvedPlant | null {
  const { p, give, berth } = q;
  if (!give || !crowd.near(p.x, p.y, p.z, berth)) return p;
  for (let r = 0.5; r <= give + 1e-6; r += 0.5) for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    if (!crowd.near(x, p.y, z, berth)) return { ...p, x, z };
  }
  return null;
}
