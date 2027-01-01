// Clearance between circuit grandstands and the buildings behind them.
import type { Ctx } from '../ctx';
import { chaseOn } from './flag';

/** Entrance canopies of malls and hotels reach about 11 m beyond the mapped footprint. */
export const PORTE = 12;

type Fit = { s: number; length: number; rows: number; setback: number };

const wideStandGap = (ctx: Ctx) => ctx.theme.id === 'night-circuit' && chaseOn();

/** Prefer a fit that clears deep entrance canopies, unless that would cost more than a third of the seats. */
export function fitClear<T extends Fit>(ctx: Ctx, fit: (gap?: number) => T | null): T | null {
  const near = fit();
  if (!near || !wideStandGap(ctx)) return near;
  const wide = fit(PORTE);
  return wide && wide.length * wide.rows >= (near.length * near.rows) * 0.67 ? wide : near;
}
