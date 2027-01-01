/** Removes trees that a lookdev stretch draws itself, so a plan can thin or replace them. */
import type { Camera, Object3D } from 'three';
import { DropIndex, STRIDE, type FitPlan } from './index';

interface Group { model: { tall: boolean }; items: { x: number; y: number; z: number }[]; mats: Float32Array }
interface Scatter { groups: Group[]; update(cam: Camera, force?: boolean): void }

export const kitWanted = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('vegfit7') ?? '');

/** One plan holding both `a` and `b`. */
export function joinPlans(a: FitPlan | null, b: FitPlan | null): FitPlan | null {
  if (!a || !b) return a ?? b;
  const species = [...a.species], at = b.species.map((s) => { let i = species.indexOf(s); if (i < 0) i = species.push(s) - 1; return i; });
  const shift = a.drop.length / 2, trees = [...a.trees];
  for (let i = 0; i + STRIDE <= b.trees.length; i += STRIDE) {
    const t = b.trees.slice(i, i + STRIDE);
    t[0] = at[t[0]] ?? -1;
    if (t[7] >= 0) t[7] += shift;
    trees.push(...t);
  }
  const out: FitPlan = { ...a, species, drop: [...a.drop, ...b.drop], trees, kit: b.kit, owner: b.owner };
  if (b.verge) out.verge = true;
  if (a.light || b.light) out.light = [...(a.light ?? new Array(a.trees.length / STRIDE).fill(-1)), ...(b.light ?? new Array(b.trees.length / STRIDE).fill(-1))];
  return out;
}

export class KitFit {
  private index: DropIndex;
  private root: Object3D | null = null;
  private scatter: Scatter | null = null;
  private undo: [Group, number, Float32Array][] = [];

  /** `owner` names the stretch's root among the children of `host`. */
  constructor(kit: readonly number[], private owner: string, private host: () => Object3D | null | undefined, private cam: () => Camera) {
    this.index = new DropIndex(kit);
  }

  /** Whether the stretch stands in the scene. */
  get live() { return !!this.root; }
  get taken() { return this.undo.length; }

  /** Stretches build after the race loads and may be rebuilt. Returns whether `live` changed. */
  scan() {
    if (this.root?.parent) return false;
    const gone = !!this.root;
    this.restore();
    const host = this.host()?.children.find((c) => c.name === this.owner);
    const o = host?.getObjectByName('nature-plants') as (Object3D & { scatter?: Scatter }) | undefined;
    if (!host || !o?.scatter) return gone;
    this.root = host; this.scatter = o.scatter;
    for (const g of o.scatter.groups) {
      if (!g.model.tall) continue;
      g.items.forEach((it, i) => {
        const k = i * 16, m = g.mats;
        // Leave instances another mask collapsed.
        if (m[k + 15] === 0 || this.index.at(it.x, it.z) < 0) return;
        this.undo.push([g, k, m.slice(k, k + 16)]);
        // A zero matrix collapses the instance.
        m.fill(0, k, k + 16);
      });
    }
    if (this.undo.length) o.scatter.update(this.cam(), true);
    return true;
  }

  private restore() {
    for (const [g, k, m] of this.undo) g.mats.set(m, k);
    if (this.undo.length && this.root?.parent) this.scatter?.update(this.cam(), true);
    this.undo = []; this.root = null; this.scatter = null;
  }

  dispose() { this.restore(); }
}
