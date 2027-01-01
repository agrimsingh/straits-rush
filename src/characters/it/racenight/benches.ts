/** Seating that trackside builders publish for the packed grandstand crowd. Node-safe. */

type V = [number, number, number];

/** One straight run of seats. `a` and `b` lie on the floor under the seats; `h` is the heading the sitters face. */
export interface Bench { a: V; b: V; h: number; seat: number }
/** One straight block of raked seating. */
export interface Tier { covered: boolean; benches: Bench[] }
/** The seating of one builder's group, whose own seated spectators sit in the crowd set `set`. */
export interface Benches { set: string; s0: number; s1: number; tiers: Tier[] }

export const benches = new Set<Benches>();

/** Publishes seating until the returned function is called. */
export function publishBenches(b: Benches) {
  benches.add(b);
  return () => { benches.delete(b); };
}
