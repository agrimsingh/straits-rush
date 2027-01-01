// Engineered launch infrastructure on skyline-glide. `?it.leap=0` turns it off, `?it.leap=<variant>` picks a build
// and `?it.leap=dev` keeps every build switchable for captures.
import type { Ctx } from '../../ctx';
import { holdForLeap2 } from '../leap2/flag';

export const SYSTEM = 'tracks-it-leap';
export const TRACK = 'skyline-glide';
export const VARIANTS = ['rig', 'clad'] as const;
export type Variant = (typeof VARIANTS)[number];

export function leapMode(raw: URLSearchParams | null): Variant | 'dev' | null {
  const v = raw?.get('it.leap');
  if (v === '0' || v === 'off') return null;
  if (v === 'dev') return 'dev';
  return (VARIANTS as readonly string[]).includes(v ?? '') ? (v as Variant) : VARIANTS[0];
}

/** The kit context of the route being built, kept so this layer can share its atlas and materials. */
export const held: { ctx: Ctx | null } = { ctx: null };
export function holdForLeap(ctx: Ctx) {
  holdForLeap2(ctx);
  if (ctx.track.id === TRACK && ctx.opts.inCity && ctx.tier > 0 && typeof location !== 'undefined' && leapMode(new URLSearchParams(location.search))) held.ctx = ctx;
}
