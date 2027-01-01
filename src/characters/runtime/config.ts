import type { LodName } from '../shared/format';
import type { SeamFigure } from '../shared/seam';
import type { AnimBank } from '../../world/crowds/people/clips';
import type { CharLayer } from './layer';
import type { Tints } from './match';

/** Set used in game by default. null keeps the instanced crowd everywhere. `?charset=<name>` overrides; `?charset=0` disables. */
export const DEFAULT_SET: string | null = 'live';

/** Controls the preview sandbox sets before it creates a crowd renderer. */
export interface StageHook { set: string; lod?: LodName; pin: Map<number, string>; tints?: Tints; off: boolean; layer?: CharLayer;
  bind?: boolean; still?: boolean; adjust?: (g: SeamFigure, bank: AnimBank) => void }
export const stage: { hook: StageHook | null } = { hook: null };
