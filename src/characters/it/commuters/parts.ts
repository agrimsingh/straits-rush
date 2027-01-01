/** The commuters placed this frame, shared between the planner and the fitted pedestrians that draw them. */
import type { Scene, Spot, Venue } from './cast';

export interface Placed extends Omit<Spot, 'pair'>, Scene {
  uid: number;
  /** Where the simulation has this person, before they were moved. */
  ox: number; oz: number;
  /** Added by this layer. */
  added: boolean;
  venue: Venue;
  /** Shared by companions. */
  clock: number;
  /** Changes whenever the part is handed out afresh. */
  gen: number;
}

export interface Parts {
  by: Map<number, Placed>;
  /** Walkers in stations, who carry commuters' things. */
  walkers: Set<number>;
  /** How often commuters are dressed for work. */
  dress: number;
}
export const parts = new WeakMap<object, Parts>();
