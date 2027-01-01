/**
 * Trees and hedges fitted by hand to photos of the banks seen from the slipway into the Singapore River.
 * The plan is laid out offline by tools/layout.py and reuses the city's models.
 */
import { Crowd, crowdStamp, type Box } from '../cecil-a/crowd';
import { registry, type ResolvedPlant } from '../core/api';
import { isSpecies, SPECIES, type SpeciesId } from '../core/catalog';
import { IS_TALL, type VegField } from '../runtime/field';

export const STRIDE = 9;
/** Model bounds run this far past the leafy mass judged from photos. */
const BOUND = 1.12;
/** How far a recorded standing tree may lie from where it was surveyed. */
const NEAR = 0.8;

export interface SlipPlan {
  species: string[];
  /**
   * Flat [species, variant, x, y, z, height, width, heading, give, ...]. For hedge segments `width` is the length
   * of the piece. `give` is how far a plant may step aside for spectators.
   */
  plants: number[];
  /** Flat [x, z, ...] of standing trees taken out. */
  drop: number[];
}
export interface Size { height: number; crown: number; variants: number }
export type SizeAt = (id: SpeciesId, v: number, x: number, z: number) => Size | null;
export interface Placed { p: ResolvedPlant; give: number; berth: number; half: number }
export interface Stats { plants: number; dropped: number; moved: number; skipped: number; fans: number; ms: number }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function decode(plan: SlipPlan, sizeAt: SizeAt): Placed[] {
  const out: Placed[] = [], t = plan.plants;
  for (let i = 0; i + STRIDE <= t.length; i += STRIDE) {
    const id = plan.species[t[i]];
    if (!id || !isSpecies(id)) continue;
    const variant = t[i + 1], x = t[i + 2], y = t[i + 3], z = t[i + 4], h = t[i + 5], w = t[i + 6], heading = t[i + 7], give = t[i + 8];
    const m = sizeAt(id, variant, x, z);
    if (!m) continue;
    const info = SPECIES[id];
    let scale: number, spread: number, berth: number, half = 0;
    if (info.length > 0) {
      scale = clamp(h / m.height, 0.5, 1.8);
      spread = clamp(w / (info.length * scale), 0.6, 1.7);
      berth = 0.9; half = (info.length * scale * spread) / 2;
    } else {
      scale = clamp(h / m.height, 0.45, 1.7);
      spread = clamp((w * BOUND) / (m.crown * scale), 0.65, 1.4);
      berth = Math.max(1, info.trunk * scale * 1.1 + 0.4);
    }
    out.push({ p: { species: id, x, y, z, heading, scale, spread, variant }, give, berth, half });
  }
  return out;
}

/** Where a plant can stand clear of spectators, or null. */
export function settle(q: Placed, crowd: Pick<Crowd, 'near'>): ResolvedPlant | null {
  const { p, give, berth, half } = q;
  const free = (x: number, z: number) => {
    if (crowd.near(x, p.y, z, berth)) return false;
    if (!half) return true;
    const dx = Math.cos(p.heading) * half * 0.8, dz = -Math.sin(p.heading) * half * 0.8;
    return !crowd.near(x + dx, p.y, z + dz, berth) && !crowd.near(x - dx, p.y, z - dz, berth);
  };
  if (free(p.x, p.z)) return p;
  for (let r = 0.5; r <= give + 1e-6; r += 0.5) for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    if (free(x, z)) return { ...p, x, z };
  }
  return null;
}

export class Slipway {
  stats: Stats = { plants: 0, dropped: 0, moved: 0, skipped: 0, fans: 0, ms: 0 };
  private placed: Placed[];
  private box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  private list: ResolvedPlant[] | null = null;
  private off: (() => void) | null = null;
  private sig = '';
  private stamp: string | null = null;

  constructor(private f: VegField, private plan: SlipPlan, sizeAt: SizeAt, private changed: () => void = () => {}) {
    const t0 = performance.now(), b = this.box;
    this.placed = decode(plan, sizeAt);
    const grow = (x: number, z: number, m: number) => { b[0] = Math.min(b[0], x - m); b[1] = Math.min(b[1], z - m); b[2] = Math.max(b[2], x + m); b[3] = Math.max(b[3], z + m); };
    for (const q of this.placed) grow(q.p.x, q.p.z, 8);
    for (let i = 0; i < plan.drop.length; i += 2) grow(plan.drop[i], plan.drop[i + 1], 2);
    f.sync();
    if (plan.drop.length) {
      f.forCells(b[0], b[1], b[2], b[3], (c) => {
        for (let i = c.start; i < c.end; i++) if (f.d.on[i] && this.takes(i)) this.stats.dropped++;
      });
      this.off = f.hide({ bounds: b, plant: (i) => this.takes(i) });
      changed();
    }
    this.refresh();
    this.stats.ms = Math.round(performance.now() - t0);
  }

  /** Only city trees go; plants added by other authored layers stay. */
  private takes(i: number) {
    const d = this.f.d, a = this.plan.drop;
    if (d.custom[i] || d.indoor[i] || !IS_TALL[d.sp[i]]) return false;
    for (let k = 0; k < a.length; k += 2) if ((a[k] - d.x[i]) ** 2 + (a[k + 1] - d.z[i]) ** 2 < NEAR * NEAR) return true;
    return false;
  }

  /** Lay the plan again when spectators arrive or move. */
  refresh() {
    const stamp = crowdStamp();
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    const crowd = new Crowd(this.box), out: ResolvedPlant[] = [];
    let moved = 0, skipped = 0, sig = '';
    this.placed.forEach((q, n) => {
      const p = settle(q, crowd);
      if (!p) { skipped++; sig += `${n}x,`; return; }
      if (p !== q.p) { moved++; sig += `${n}:${p.x.toFixed(1)}:${p.z.toFixed(1)},`; }
      out.push(p);
    });
    sig += out.length;
    Object.assign(this.stats, { plants: out.length, moved, skipped, fans: crowd.count });
    if (sig !== this.sig) { this.sig = sig; this.swap(out.length ? out : null); }
  }

  private swap(next: ResolvedPlant[] | null) {
    if (this.list) registry.plants.delete(this.list);
    this.list = next;
    if (next) registry.plants.add(next);
    registry.version++;
    this.f.sync();
    const ids = next && this.f.idsOf(next);
    if (ids) this.f.unhide(ids);
    this.changed();
  }

  dispose() {
    if (this.list) this.swap(null);
    this.off?.(); this.off = null;
    this.changed();
  }
}
