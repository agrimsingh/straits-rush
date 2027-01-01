/** Shorter adult stand-ins for the child slots of race crowds. Node-safe. */
import type { FigureInfo } from '../trial/r2/hooks';

/** `?trialKids=0` leaves child slots to the stock renderer. */
export const kidsOn = (asked: string | null | undefined) => asked !== '0';

/** Standing height of a figure from the crown height of its calm front view. */
export const stature = (f: FigureInfo, crown: number) => (f.kind === 'sit' ? crown / 0.77 : crown);

/**
 * Casting preference when filling a child slot. Naturally shorter adults need less shrinking, and a
 * shortened figure can't reach a rail. The weight stays below the cost of repeating a neighbour.
 */
export function kidBias(f: FigureInfo, height: number): number {
  if (f.senior) return -20;
  return Math.max(-1.5, Math.min(1.5, (1.62 - height) * 15)) - (f.calm.startsWith('lean') ? 20 : 0);
}

/** Scale that brings a figure toward 1.45–1.55 m, the short end of adult stature, without making a miniature. */
export function kidScale(u: number, height: number): number {
  return Math.min(0.97, Math.max(0.88, (1.45 + 0.1 * u) / Math.max(1.2, height)));
}
