import type { City } from './city';

/** What the furniture layer has placed. Registered by its init; absent when that layer is off. */
export interface Occupancy {
  /** True when a placed item or barrier lies within r of (x, z). */
  hits(x: number, z: number, r: number): boolean;
  /** Low lit posts along the waterfront, which carry no light of their own. */
  posts: readonly { x: number; y: number; z: number }[];
}
const taken = new WeakMap<City, Occupancy>();
export const setOccupied = (city: City, o: Occupancy) => { taken.set(city, o); };
export const occupancy = (city: City) => taken.get(city);
export const occupied = (city: City, x: number, z: number, r: number) => taken.get(city)?.hits(x, z, r) ?? false;
