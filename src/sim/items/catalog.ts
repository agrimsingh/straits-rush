import data from './catalog.json';
import stats from './tuning/catalog-stats.json';
import type { ItemDef, ItemId } from './types';

// range, duration and value are measured by tools/measure.ts.
const S = stats as Record<string, { aim: number; guards: boolean; range: number; duration: number; value: number }>;
export const ITEMS: ItemDef[] = data.map((d) => ({ ...d, ...S[d.id] }) as ItemDef);
export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((d) => [d.id, d])) as Record<ItemId, ItemDef>;
export const itemDef = (id: ItemId): ItemDef => ITEM_BY_ID[id];
