// Switches and spans of the temporary street-race kit. Light enough for other systems to import.
import type { CrowdSpot } from '../../../crowds/api';
import type { Item, Kit } from './kit';

export const SYSTEM = 'it-street-b';
export const ASSETS = 'tracks/it-street-b/';
export type Variant = 'event' | 'club';
export const VARIANTS: Variant[] = ['event', 'club'];
export const DEFAULT: Variant = 'event';

/** `?it.street-b=0` turns the kit off; a variant name picks a treatment. */
export function variantOf(raw: URLSearchParams): Variant | null {
  const v = raw.get('it.street-b');
  if (v === '0' || v === 'off') return null;
  return VARIANTS.includes(v as Variant) ? (v as Variant) : DEFAULT;
}

export type Owner = 'kit' | 'merchant' | 'meadows';
export interface Span {
  id: string; s0: number; s1: number; owner: Owner; gantries?: number[];
  /** Onlookers may gather anywhere along here, so nothing deep stands behind the barrier line. */
  lined?: boolean;
}

/** Street stretches of each route, in metres along the main path. */
export const SPANS: Record<string, { banner: string; spans: Span[] }> = {
  'river-run': {
    banner: 'g0',
    spans: [
      { id: 'quay', s0: 1884, s1: 2085.8, owner: 'kit', gantries: [2012] },
      { id: 'start', s0: 8, s1: 182, owner: 'kit' },
      { id: 'merchant', s0: 560, s1: 860, owner: 'merchant' },
    ],
  },
  'skyline-glide': {
    banner: 'g1',
    spans: [
      { id: 'shenton', s0: 70, s1: 970, owner: 'kit', lined: true },
      { id: 'meadows', s0: 970, s1: 1310, owner: 'meadows' },
      { id: 'central', s0: 4226, s1: 4422, owner: 'kit', lined: true },
    ],
  },
};

/**
 * Handover from authored stretches. While `on`, those stretches leave out their own barriers and signs
 * and report where their spectators and fixtures stand.
 */
export const handover = {
  on: false,
  kit: null as Kit | null,
  fans: [] as CrowdSpot[],
  /** Bleachers: s0, s1, side, metres outside the edge. */
  stands: [] as [number, number, number, number][],
  /** Fixtures that stay: x, z, radius. */
  taken: [] as [number, number, number][],
  /** Modules the kit placed, for layers built behind its barriers. */
  placed: [] as (Item & { at: number })[],
  /** Takes modules away for a layer that builds in their place; returns the undo. */
  hide: null as ((drop: (it: Item & { at: number }) => boolean) => () => void) | null,
  reset(on = false) { this.on = on; this.hide = null; this.placed = []; this.fans = []; this.stands = []; this.taken = []; },
};
