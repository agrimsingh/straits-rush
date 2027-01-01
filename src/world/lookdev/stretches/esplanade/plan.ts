// The Esplanade esses and Esplanade Drive on marina-night. Light enough for the track view to import.
import { assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { DressingLayer, DressingMeta } from '../../../trackside/types';

export const SYSTEM = 'lookdev-stretch-esplanade';
export const ASSETS = 'lookdev/esplanade/';

/** Metres along the main route. */
export const SPAN = {
  track: 'marina-night',
  s0: 480, s1: 780,
  /** Where the route leaves Raffles Avenue for the granite forecourt. */
  court: 501,
  /** The piano-key crossing painted on the forecourt. */
  piano: 556,
  /** Where the forecourt meets Esplanade Drive. */
  drive: 600,
  /** Lanes run straight from here. */
  lanes: 626,
  /** The dashed bus-lane line turns continuous. */
  solid: 700,
  /** The bridge parapets begin. */
  bridge: 742,
};

export function enabled(ctx: WorldContext) {
  return typeof document !== 'undefined' && budgetTier(ctx.quality) !== 'low' && !ctx.params.without.has(SYSTEM) && !ctx.params.only && !!ctx.services.get('render');
}

export const ready = async (ctx: WorldContext) => enabled(ctx) && ctx.inCity && (await assetIO.has(ASSETS + 'scans-512.jpg').catch(() => false));

const REPLACED: DressingLayer[] = ['markings', 'kerbs', 'shoulders', 'barriers', 'fence', 'signs', 'lights', 'markers', 'stands', 'crowd', 'flags', 'gantries', 'props', 'features'];

/** The kit's dressing with this stretch left to us. Its surface is still generated, so the ground cut holds. */
export async function reserve(ctx: WorldContext, meta: DressingMeta): Promise<DressingMeta> {
  if (!(await ready(ctx))) return meta;
  return { ...meta, spans: [...(meta.spans ?? []), { from: SPAN.s0, to: SPAN.s1, lights: 'none', hidePaint: true, suppress: REPLACED }] };
}
