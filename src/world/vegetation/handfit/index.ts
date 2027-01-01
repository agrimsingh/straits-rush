/**
 * Planting fitted by hand to street photos along one stretch of a race route. Every tree, hedge and bed inside
 * the stretch's outline gives way to the plants placed here. Ground that race-side structures have built on is
 * left to them and to the planting they bring.
 */
import { clearanceBounds, inPolygon, registry, type ResolvedPlant, type XZ } from '../core/api';
import { isSpecies, SPECIES, type SpeciesId } from '../core/catalog';
import { INFO, type VegField } from '../runtime/field';

export const STRIDE = 8;
/** Model bounds run this far past the leafy mass judged from photos. */
const BOUND = 1.12;

export interface HandPlan {
  species: string[];
  /** Outline of the stretch. Planting rooted below `top` inside it is hidden. */
  zone: XZ[];
  top: number;
  /**
   * Flat [species, variant, x, y, z, height, width, heading, ...]. For trees and shrubs `width` is the crown;
   * for hedge and bed segments it is the length of the piece.
   */
  plants: number[];
  /** Outlines of the beds, which ambient passers-by keep out of. */
  clear?: XZ[][];
}
export interface Size { height: number; crown: number; variants: number }
export type SizeAt = (id: SpeciesId, v: number, x: number, z: number) => Size | null;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function decode(p: HandPlan, sizeAt: SizeAt): ResolvedPlant[] {
  const out: ResolvedPlant[] = [], t = p.plants;
  for (let i = 0; i + STRIDE <= t.length; i += STRIDE) {
    const id = p.species[t[i]];
    if (!id || !isSpecies(id)) continue;
    const variant = t[i + 1], x = t[i + 2], y = t[i + 3], z = t[i + 4], h = t[i + 5], w = t[i + 6], heading = t[i + 7];
    const m = sizeAt(id, variant, x, z);
    if (!m) continue;
    const info = SPECIES[id];
    let scale: number, spread: number;
    if (info.length > 0) {
      // Segments must keep their length so that runs join.
      scale = clamp(h / m.height, 0.5, 1.8);
      spread = clamp(w / (info.length * scale), 0.6, 1.7);
    } else if (info.kind === 'tree' || info.kind === 'palm') {
      scale = clamp(h / m.height, 0.45, 1.7);
      spread = clamp((w * BOUND) / (m.crown * scale), 0.65, 1.4);
    } else {
      scale = clamp(h / m.height, 0.4, 1.8);
      spread = clamp(w / (m.crown * scale), 0.7, 1.5);
    }
    out.push({ species: id, x, y, z, heading, scale, spread, variant });
  }
  return out;
}

/** Distance from (x, z) to a strip built along `path`, which ends square at both ends. Negative inside. */
function stripGap(path: readonly (readonly number[])[], half: number, x: number, z: number): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], ax = a[0], az = a[a.length - 1];
    const dx = b[0] - ax, dz = b[b.length - 1] - az, len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const u = ((x - ax) * dx + (z - az) * dz) / len, v = Math.abs((x - ax) * dz - (z - az) * dx) / len - half;
    const out = i === 1 && u < 0 ? -u : i === path.length - 1 && u > len ? u - len : 0;
    const d = out > 0 ? Math.hypot(out, Math.max(0, v)) : u >= 0 && u <= len ? v : Math.hypot(u < 0 ? u : u - len, Math.max(0, v));
    if (d < best) best = d;
  }
  return best;
}

/** Strips of ground that built roadside structures (planters, terraces, linkways) claim inside `b`. */
export function builtGround(b: readonly number[]): (x: number, z: number, r?: number) => boolean {
  const strips: { path: readonly (readonly number[])[]; half: number; b: number[] }[] = [];
  for (const c of registry.clearances) {
    if (!c.corridor || c.affects !== 'understory' || !c.clearGrass || c.margin !== 0) continue;
    const q = clearanceBounds(c);
    if (q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1]) strips.push({ path: c.corridor, half: c.halfWidth ?? 0, b: q });
  }
  return (x, z, r = 0) => strips.some(({ path, half, b: q }) => x > q[0] - r && z > q[1] - r && x < q[2] + r && z < q[3] + r && stripGap(path, half, x, z) <= r);
}

/** Whether a plant of the plan would stand on built ground. Segments are tested along their length. */
export function blocked(p: ResolvedPlant, built: (x: number, z: number, r?: number) => boolean): boolean {
  const info = SPECIES[p.species];
  if (info.length <= 0) return built(p.x, p.z, 0.3);
  const half = (info.length * p.scale * p.spread) * 0.4, dx = Math.cos(p.heading) * half, dz = -Math.sin(p.heading) * half;
  return built(p.x, p.z, 0.3) || built(p.x + dx, p.z + dz) || built(p.x - dx, p.z - dz);
}

export class HandFit {
  private list: ResolvedPlant[] | null = null;
  private undo: (() => void)[] = [];
  readonly shown: number;

  constructor(private field: VegField, plan: HandPlan, sizeAt: SizeAt, private changed: () => void = () => {}, clear?: (id: string, ring: XZ[], y: number) => () => void) {
    const xs = plan.zone.map((q) => q[0]), zs = plan.zone.map((q) => q[1]);
    const bounds: [number, number, number, number] = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    const built = builtGround(bounds);
    const list = decode(plan, sizeAt).filter((p) => !blocked(p, built));
    this.shown = list.length;
    field.sync();
    if (list.length) { this.list = list; registry.plants.add(list); registry.version++; field.sync(); }
    const mine = new Set((this.list && field.idsOf(this.list)) || []);
    if (plan.zone.length > 2) {
      this.undo.push(field.hide({
        bounds,
        plant: (i) => {
          const d = field.d, kind = INFO[d.sp[i]].kind;
          if ((d.custom[i] && mine.has(i)) || d.indoor[i] || d.y[i] > plan.top || kind === 'drape' || kind === 'climber') return false;
          if (!inPolygon(d.x[i], d.z[i], plan.zone)) return false;
          // Planting that the structures bring stays in and around their beds.
          return !(d.custom[i] && kind !== 'tree' && kind !== 'palm' && built(d.x[i], d.z[i], 1.5));
        },
      }));
    }
    const y = list.length ? list[0].y : 0;
    if (clear) plan.clear?.forEach((ring, i) => this.undo.push(clear(`vegetation:handfit:${i}`, ring, y)));
    changed();
  }

  dispose() {
    for (const u of this.undo.splice(0).reverse()) u();
    if (this.list && registry.plants.delete(this.list)) { registry.version++; this.field.sync(); }
    this.list = null;
    this.changed();
  }
}
