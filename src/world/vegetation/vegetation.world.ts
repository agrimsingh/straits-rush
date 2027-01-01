import type { WorldData } from '../../sim/world';
import { applyDecl, service, vegWorld } from './runtime/world';

const planting = import.meta.glob<Record<string, any>>(['../../**/landmarks/[!_]*/planting.ts', '../../**/*.planting.ts'], { eager: true });
// The engine only records landmark meta that carries masks or collisions; pick up planting-only meta too.
const metas = import.meta.glob<Record<string, any>>('../landmarks/[!_]*/meta.ts', { eager: true });

const data: WorldData = {
  id: 'vegetation',
  // After geo (-100) and roads (-10), which set world.terrain.
  order: 1000,
  async load(w) {
    w.services.set('vegetation', service);
    for (const k of Object.keys(planting).sort()) applyDecl(planting[k].default ?? planting[k].vegetation);
    for (const m of Object.values(metas)) applyDecl(m.default?.vegetation ?? m.vegetation);
    await vegWorld(w);
  },
};
export default data;
