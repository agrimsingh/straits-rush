/** What a refit changed in a field, for layers that redraw trees with models of their own. */
export interface Placed { height: number; crown: number; /** Floodlight at night, where 1 is a fully lit crown. */ light?: number }
export interface Refitted {
  /** Planned size of each refitted tree now standing. */
  sizes: ReadonlyMap<number, Placed>;
  /** Whether the refit alone hides this tree. */
  took(i: number): boolean;
}

const placed = new Map<object, Refitted>();

export const refittedIn = (field: object): Refitted | undefined => placed.get(field);
export function setRefitted(field: object, r: Refitted | null) {
  if (r) placed.set(field, r); else placed.delete(field);
}
