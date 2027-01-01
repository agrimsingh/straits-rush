import type { VenueDef } from './types';

/** Every venues/<id>/def.ts default-exports a VenueDef. Defs load eagerly, so keep them light. */
const mods = import.meta.glob<{ default?: VenueDef }>('./venues/*/def.ts', { eager: true });
export const VENUES: VenueDef[] = Object.keys(mods).sort().flatMap((k) => mods[k].default ?? []);
