// Which stretches of which routes carry authored content. Light enough for track views to import.
import { assetIO } from '../../../core/assets-io';
import type { WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';

export const SYSTEM = 'lookdev-stretch';
export const DRESS_ASSETS = 'lookdev/dress/';
export const NATURE_ASSETS = 'lookdev/nature/';

/** Smith Street to Banda Street, in metres along the main route. */
export const CHINATOWN = { track: 'chinatown-sprint', s0: 690, s1: 975, road: 975 };
export const GARDEN_TRACK = 'supertree-loop';
/** Whether each stretch is shown in the game. */
export const CHINATOWN_LIVE: boolean = true;
export const GARDEN_LIVE: boolean = true;
/** The Heritage Gardens, in metres along the main route. */
export const gardenSpan = (A: Record<string, number>): [number, number] => [(A.w2 ?? 1072) + 24, (A.w4 ?? 1351) - 9];
/** Where the rule-driven circuit kit and regrown trees run together. */
export const CIRCUIT: Record<string, [number, number]> = {};

export const covers = (id: string) => (CHINATOWN_LIVE && id === CHINATOWN.track) || (GARDEN_LIVE && id === GARDEN_TRACK) || id in CIRCUIT;

export function enabled(ctx: WorldContext) {
  return typeof document !== 'undefined' && budgetTier(ctx.quality) !== 'low' && !ctx.params.without.has(SYSTEM) && !ctx.params.only && !!ctx.services.get('render');
}

const ready = async (ctx: WorldContext, file: string) => enabled(ctx) && ctx.inCity && (await assetIO.has(file).catch(() => false));
/** True when an authored stretch will replace the track's own set pieces there. */
export const dressesChinatown = (ctx: WorldContext) => (CHINATOWN_LIVE ? ready(ctx, DRESS_ASSETS + 'atlas.json') : Promise.resolve(false));
export const plantsGarden = (ctx: WorldContext) => (GARDEN_LIVE ? ready(ctx, NATURE_ASSETS + 'ground-albedo.jpg') : Promise.resolve(false));
