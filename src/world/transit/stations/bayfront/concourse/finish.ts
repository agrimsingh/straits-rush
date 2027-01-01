/** Pattern ids and finishes of the concourse additions. Ids start at 120 to stay clear of the platform hall's. */
import type { Surf } from '../../../kit/mesh';
import { Q } from '../common';

export const C = { gfx: 120, mural: 121, ring: 122, floor: 123, studs: 124, plaster: 125, timber: 126, frost: 127, disc: 128, marble: 129 } as const;

/** Printed graphic from the concourse sheet; `e` above 0 backlights it. */
export const gfx = (e = 0): Surf => ({ c: e > 0 ? 0xffffff : 0xd8d6d2, p: C.gfx, r: 0.45, e });
/** Painted plaster with a faint mottle. */
export const plaster = (c: number, e = 0): Surf => ({ c, p: C.plaster, r: 0.75, e });
export const timber = (c: number, e = 0): Surf => ({ c, p: C.timber, r: 0.5, e });

export const F = {
  mural: { c: 0xffffff, p: C.mural, r: 0.2 },
  floor: { c: 0xc8c2b6, p: C.floor, r: 0.2 },
  studs: { c: 0xa8a8a6, p: C.studs, r: 0.4, m: 0.6 },
  ring: { c: 0xffffff, p: C.ring, r: 0.6, e: 2 },
  disc: { c: 0xa8aaac, p: C.disc, r: 0.55, m: 0.2 },
  frost: { c: 0xc8bca8, p: C.frost, r: 0.4, e: 0.3 },
  mallFloor: { c: 0xc4b49c, p: C.marble, r: 0.24 },
  coolFloor: { c: 0xb4b0aa, p: Q.tiles, r: 0.26 },
  bronze: { c: 0x6a5440, r: 0.38, m: 0.7 },
  white: plaster(0xd6d4ce),
  cream: plaster(0xd0c4b0),
  ceil: plaster(0xc8c6c0),
} satisfies Record<string, Surf>;
