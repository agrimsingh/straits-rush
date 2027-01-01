import type { Rng } from '../../core/geom';
import type { Hex, Material, Params } from '../../core/types';
import type { Deck, R } from './deck';
import type { Ground, Pen } from './pen';

export const STYLES = ['service', 'screened', 'estate', 'skypark', 'resort', 'utility'] as const;
export type Style = (typeof STYLES)[number];

/** Quality 0 is the LOD1 silhouette, 1 reduced, 2 full. */
export type Draw = (p: Pen, r: R, q: number) => void;
export interface Item { r: R; draw: Draw; cost: number; far: number; h0: number; gr: Ground }

export interface Pal {
  core: Hex; coreTop: Hex; coreMat: Material; plant: Hex; plant2: Hex; duct: Hex; screen: Hex; tank: Hex;
  steel: Hex; pv: Hex; leaf: Hex[]; turf: Hex; timber: Hex; paving: Hex; planter: Hex; pool: Hex; cloth: Hex; lamp: Hex;
}

export interface Kit {
  d: Deck; rng: Rng; pal: Pal; p: Params; style: Style;
  area: number; height: number; density: number; green: number;
  budget: number; spent: number;
  items: Item[];
  ground: Ground;
}

/** `cost` estimates triangles at quality 1, `far` at quality 0. A negative gap reserves no space. */
export function add(k: Kit, r: R, draw: Draw, cost: number, far = 10, gap = 0.7, h0 = 0) {
  k.items.push({ r, draw, cost, far, h0, gr: k.ground }); k.spent += cost;
  if (gap >= 0) k.d.take(r, gap);
  return r;
}
export const left = (k: Kit) => k.budget - k.spent;
