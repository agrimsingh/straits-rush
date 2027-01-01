/** A table built with the world, in world space: centre of its top, radius, and what is eaten there. */
export interface ServedTable { x: number; y: number; z: number; r: number; menu: 'street' | 'cafe'; id: number }

/** Whether another layer serves the meals in front of seated diners. */
export const served = {
  /** Read while the world builds: leave its per-seat meals out. */
  elsewhere: false,
  /** Live switch for meals a landmark can hide: 1 hides them. */
  hidden: { value: 0 },
  /** Tables that builders have offered, by position. */
  tables: new Map<number, ServedTable>(),
  /** Offer a table whose top is centred at (x, y, z). Returns whether another layer will lay it. */
  table(x: number, y: number, z: number, r: number, menu: ServedTable['menu'] = 'street') {
    const id = ((Math.round(x * 4) & 0x3fff) * 16384 + (Math.round(z * 4) & 0x3fff)) * 16 + (Math.round(y / 3) & 15);
    if (!served.tables.has(id)) served.tables.set(id, { x, y, z, r, menu, id: served.tables.size });
    return served.elsewhere;
  },
};
