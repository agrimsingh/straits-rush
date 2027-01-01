import data from './tuning.json';
import oddsData from './odds.json';
import type { HitTier, ItemId } from '../types';

export type ItemTuning = typeof data;
export type TierTuning = ItemTuning['hits']['tiers'][HitTier];

export interface RollLimit {
  /** Seconds after GO before it can roll. */
  from?: number;
  /** Held, rolling and active instances allowed at once; 0 or missing = unlimited. */
  maxLive?: number;
  /** Replaces maxLive when extras are off. */
  coreMaxLive?: number;
  /** Global seconds after use or loss. */
  cooldown?: number;
  perRace?: number;
  /** Actual place on the 1..12 scale. */
  placeFrom?: number;
  placeTo?: number;
}

export interface OddsData {
  core: Partial<Record<ItemId, number[]>>;
  full: Partial<Record<ItemId, number[]>>;
  movement: Partial<Record<ItemId, number>>;
  limits: Partial<Record<ItemId, RollLimit>>;
  doubles: ItemId[];
  attackTrios: ItemId[];
  weak: ItemId[];
  defensive: ItemId[];
}

export const ODDS = oddsData as OddsData;

export const defaultItemTuning = (): ItemTuning => JSON.parse(JSON.stringify(data)) as ItemTuning;

type Tree = { [k: string]: unknown };
/** Merge a partial override into a fresh tuning copy. */
export function makeItemTuning(over?: unknown): ItemTuning {
  const merge = (d: Tree, s: Tree) => {
    for (const k of Object.keys(d)) {
      const v = s[k];
      if (v === undefined) continue;
      if (Array.isArray(d[k])) { if (Array.isArray(v)) d[k] = v; }
      else if (typeof d[k] === 'object') merge(d[k] as Tree, v as Tree);
      else if (typeof v === typeof d[k]) d[k] = v;
    }
  };
  const t = defaultItemTuning();
  if (over && typeof over === 'object') merge(t as unknown as Tree, over as Tree);
  return t;
}

export const TIERS: readonly HitTier[] = ['nudge', 'spin', 'crash', 'slam'];
