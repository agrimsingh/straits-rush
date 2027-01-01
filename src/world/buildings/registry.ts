import type { Registry } from './core/build';
import type { OverrideFile } from './core/types';
import glass from './kits/glass';
import concrete from './kits/concrete';
import colonial from './kits/colonial';
import shophouse from './kits/shophouse';
import condo from './kits/condo';
import hdb from './kits/hdb';
import mall from './kits/mall';
import utility from './kits/utility';
import rooftops from './kits/rooftops';
import storefronts from './kits/storefronts';
import type { Kits } from './core/resolve';

export const KITS: Kits = { glass, concrete, colonial, shophouse, condo, hdb, mall, utility };
export { rooftops as ROOFTOPS, storefronts as STOREFRONTS };

export const REGISTRY: Registry = { kits: KITS, roofs: rooftops, fronts: storefronts };
const mods = import.meta.glob<{ default: OverrideFile }>('./overrides/*.json', { eager: true });
export const OVERRIDES: OverrideFile[] = Object.keys(mods).sort().map((k) => mods[k].default);
