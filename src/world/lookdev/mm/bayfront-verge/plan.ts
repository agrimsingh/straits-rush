// Layout of the verges beside Bayfront Avenue from s 2815 to 3050, fitted to street photos. Pure data.
import type { HandShade } from '../../../vegetation/nightbough/gate';
import data from './plan.json';

/** [model, x, z, height, clear trunk, crown width, floodlight, bearing the lit side faces, mirrored]. */
export type TreeRow = [string, number, number, number, number, number, number, number, number];
/** [kind, x, z, height, size, uplight]. Kinds: 0 royal palm, 1 silver fan palm, 2 areca, 3 fan palm clump. */
export type PalmRow = [number, number, number, number, number, number?];
export interface Bed {
  style: 'mix' | 'deep';
  /** [x, z, width] triples. */ pts: number[];
  raise?: number; tall?: number; phase?: number;
  /** Colour of the light a frontage throws on the bed. */ glow?: [number, number, number];
}
export interface Plan {
  trees: TreeRow[]; palms: PalmRow[]; beds: Bed[];
  /** Flat [x, z, ...] of the trees replaced. */ drop: number[];
  shade: HandShade | null;
  size: number; wide: number; light: number; turn: number;
  tall: number; fill: number; recv: number; glow: number; uplight: number;
}

export const PLAN = data as unknown as Plan;
