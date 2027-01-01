/**
 * Hand-fitted changes to the authored stands. Each lives in its own folder as
 * `src/world/vegetation/<group>/<id>/stands.patch.ts` with a default export of type `StandPatch`.
 * Its plants and trees draw in the same calls as the rest of the stands.
 */
import type { WorldContext } from '../../../../core/world-types';
import type { VegDriver } from '../../runtime/driver';
import type { DenseHost } from '../host';

/** Rows as in `tools/gaps.json`. A tree row may end with a scale on its distance, above 1 to drop detail sooner. */
export interface PatchPlan {
  kinds: string[]; plants: number[][];
  models: string[]; trees: number[][];
  /** [x, z] of stand plants and trees that give way. */
  hide: number[][];
  /** Kit trees that give way. */
  drop: string[];
}

export interface PatchHost {
  ctx: WorldContext; veg: VegDriver; track: string;
  adopt(h: DenseHost): void; release(h: DenseHost): void;
  /** Show or hide this patch's change. */
  set(on: boolean): void;
  stats(): unknown;
}

export interface StandPatch {
  /** The plan to build, or null to leave the stands as they are. */
  plan(ctx: WorldContext): PatchPlan | null;
  /** Called once the stands stand. Returns the undo. */
  attach?(host: PatchHost, plan: PatchPlan): (() => void) | Promise<() => void>;
}

const found = import.meta.glob<StandPatch>('../../*/*/stands.patch.ts', { import: 'default' });

export async function standPatches(ctx: WorldContext): Promise<{ patch: StandPatch; plan: PatchPlan }[]> {
  const all = await Promise.all(Object.values(found).map((load) => load().catch((e) => { console.warn('[vegdense] stand patch', e); return null; })));
  return all.flatMap((patch) => { const plan = patch?.plan(ctx); return patch && plan ? [{ patch, plan }] : []; });
}
