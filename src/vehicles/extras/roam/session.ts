import type { SimEntity } from '../../../sim/types';

/** Markers registered by roam.entity.ts for roam.system.ts to draw. */
export const roamEnts = new Set<SimEntity>();
/** Chase and shadow karts, registered by ../karts.entity.ts. */
export const roamTargets = new Set<SimEntity>();
