// Engineered launch and climb structures on marina-night and supertree-loop. `?it.leap2=0` turns them off,
// `?it.leap2=<variant>` picks a build and `?it.leap2=dev` keeps every build switchable for captures.
import type { Ctx } from '../../ctx';

export const SYSTEM = 'tracks-it-leap2';
export const TRACKS = ['marina-night', 'supertree-loop'];
export const VARIANTS = ['rig', 'frame'] as const;
export type Variant = (typeof VARIANTS)[number];

export function leap2Mode(raw: URLSearchParams | null): Variant | 'dev' | null {
  const v = raw?.get('it.leap2');
  if (v === '0' || v === 'off') return null;
  if (v === 'dev') return 'dev';
  return (VARIANTS as readonly string[]).includes(v ?? '') ? (v as Variant) : VARIANTS[0];
}

export const held2: { ctx: Ctx | null } = { ctx: null };
export function holdForLeap2(ctx: Ctx) {
  if (TRACKS.includes(ctx.track.id) && ctx.opts.inCity && ctx.tier > 0 && typeof location !== 'undefined' && leap2Mode(new URLSearchParams(location.search))) held2.ctx = ctx;
}
