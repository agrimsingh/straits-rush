/** Stock types that have a baked cabin. Layout, colours and tuning travel with each type's model. */
import type { IndoorLook } from '../../../../render/lighting/indoor';
import type { G } from '../../kit/atlas';
import type { DisplayState } from '../ride';
import type { Draw } from './art';
import { R151_ART, R151_DISPLAYS } from './r151';

/** Displays drawn for one type in place of the train's shared ones. */
export interface Displays {
  door: [number, number]; ceiling: [number, number];
  /** Slots: 0 over the +x doors, 1 over the -x doors, 2 facing +z, 3 facing -z. */
  paint(g: G, slot: number, w: number, h: number, d: DisplayState, side: number): void;
}

export interface CabinStock { look?: Partial<IndoorLook>; art?: Record<string, Draw>; displays?: Displays }

export const CABIN_STOCKS: Record<string, CabinStock> = {
  c951: {},
  r151: {
    art: R151_ART, displays: R151_DISPLAYS,
    look: { key: 0.17, white: [-0.6, 1.7], spread: [1.05, 1.1], shadows: [0.75, 0.95], highlights: [1.0, 1.2], lift: 0.4, clarity: 0.12, saturation: 1.15, tame: 0.05 },
  },
};

export const hasCabin = (id: string) => Object.hasOwn(CABIN_STOCKS, id);
