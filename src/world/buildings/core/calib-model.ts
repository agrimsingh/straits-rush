// Hand-fitted buildings whose form the kits cannot draw. A model replaces the kit's geometry only while
// the calibrated override that names it (`x.calibModel`) is in force.
import { towerKit, towerPlan } from '../sky/registry';
import { buildExchange } from './calib-exchange';
import type { BuildCtx, Kit } from './kit';
import type { Building, GroundPlan, Part } from './types';

interface Model {
  name: string;
  /** whether the resolved parts still have the shape the model was fitted to */
  fits(b: Building, parts: Part[]): boolean;
  build(ctx: BuildCtx): void;
  plan?(b: Building, part: Part): GroundPlan;
}

const MODELS: Record<string, Model> = {
  w171999350: {
    name: 'exchange',
    fits: (b, parts) => b.parts.length === 1 && parts.length === 1 && parts[0] === b.parts[0] && parts[0].edges.length === 4 && Math.abs(parts[0].top - 60) < 1,
    build: buildExchange,
    plan: () => ({ height: 6.4, recess: 0, edges: 'none', walkable: false }),
  },
};

const modelOf = (b: Building) => { const m = MODELS[b.id]; return m && b.override?.x?.calibModel === m.name ? m : undefined; };

/** The kit to draw `parts` with: a stand-in that draws the fitted model, or `kit` itself. */
export function calibKit(b: Building, parts: Part[], kit: Kit): Kit {
  const m = modelOf(b);
  return m && m.fits(b, parts) ? { ...kit, build: m.build, customFar: true, deriveFar: false, autoRelief: false } : towerKit(b, kit);
}

export function calibPlan(b: Building, part: Part): GroundPlan | undefined {
  const m = modelOf(b);
  return m?.plan && m.fits(b, b.parts) ? m.plan(b, part) : towerPlan(b, part);
}
