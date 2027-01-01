/** Surface regions and optional parts of the shared figure mesh. */
export const R = {
  head: 0, torso: 1, arm: 2, leg: 3, hand: 4, foot: 5, hair: 6, scarf: 7, skirt: 8, collar: 9, bag: 10, strap: 11, hat: 12, glasses: 13,
  phone: 14, cup: 15, canopy: 16, shaft: 17, pack: 18, tote: 19, hair2: 20,
} as const;

/** Optional part bits. 0 = always on. */
export const P = {
  hair: 1, hair2: 2, scarf: 3, skirt: 4, collar: 5, pack: 6, bag: 7, tote: 8, brim: 9, crown: 10, visor: 11, glasses: 12, phone: 13, cup: 14, umbrella: 15,
} as const;

/** Floats per interleaved vertex. pos3 nrm3 | boneA boneB wB region | along around ao part | morph girth fem belly garment. */
export const STRIDE = 18;

/** Geometry groups drawn separately so optional shapes cost only their wearers. */
export const G = { core: 0, skirt: 1, acc: 2, umb: 3 } as const;
const bit = (...b: number[]) => b.reduce((m, x) => m | (1 << x), 0);
export const GROUP_MASK = [0, bit(P.skirt), bit(P.scarf, P.pack, P.bag, P.tote, P.brim, P.crown, P.visor), bit(P.umbrella)];
export const groupOf = (part: number) => { for (let g = 1; g < 4; g++) if (part && GROUP_MASK[g]! & (1 << part)) return g; return 0; };
