// Dressing of shortcuts and side branches. `?it.branches=0` turns it off, `?it.branches=<variant>` picks a build
// and `?it.branches=dev` keeps every build switchable for captures.
import type { Ctx } from '../../ctx';

export const SYSTEM = 'tracks-it-branches';
/** `built` fits each branch with low masonry and planting of its place; `open` keeps to kerbs, bollards and slim rails. */
export const VARIANTS = ['open', 'built'] as const;
export type Variant = (typeof VARIANTS)[number];

/** Branches dressed on each track. The others belong to other layers or are authored set pieces. */
export const SCOPE: Record<string, string[]> = {
  'skyline-glide': ['lawn-cut'],
  'river-run': ['barge-cut'],
  'chinatown-sprint': ['park-cut'],
};

export function branchesMode(track: string, raw: URLSearchParams | null): Variant | 'dev' | null {
  if (!SCOPE[track]) return null;
  const v = raw?.get('it.branches');
  if (v === '0' || v === 'off') return null;
  if (v === 'dev') return 'dev';
  return (VARIANTS as readonly string[]).includes(v ?? '') ? (v as Variant) : VARIANTS[0];
}

/** The kit context of the route being built, kept so this layer can share its atlas and materials. */
export const held: { ctx: Ctx | null } = { ctx: null };
export function holdForBranches(ctx: Ctx) {
  if (ctx.opts.inCity && ctx.tier > 0 && typeof location !== 'undefined' && branchesMode(ctx.track.id, new URLSearchParams(location.search))) held.ctx = ctx;
}
