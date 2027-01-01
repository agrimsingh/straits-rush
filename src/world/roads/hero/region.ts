// The Fullerton Road hero stretch and the generic furniture it replaces.
import type { Rect } from '../kit/types';

export const HERO = { enabled: true, rect: { minX: -130, maxX: 180, minZ: -480, maxZ: -160 } as Rect };

export const inHero = (x: number, z: number) => {
  const r = HERO.rect;
  return HERO.enabled && x >= r.minX && x < r.maxX && z >= r.minZ && z < r.maxZ;
};

/** Generic furniture kinds this layer stands in for. */
export const REPLACED = new Set(['shelter', 'chevron', 'totem', 'lantern', 'heritage', 'planter', 'planterRound', 'pots', 'bench', 'benchBay', 'roadwork']);

export const heroReplaces = (it: { k: string; x: number; z: number }) => REPLACED.has(it.k) && inHero(it.x, it.z);
