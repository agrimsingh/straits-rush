/** Whole table groups around the fitted diners: shared dishes, serving staff and interaction. `?dinegroup=0` turns it off; off on low quality. */
import type { WorldContext } from '../../../core/world-types';
import type { AnimBank } from '../../../world/crowds/people/clips';
import { bakeMoves, type DineBank } from './bake';
import { createDirector } from './director';
import type { DineFactory } from './hook';

const DEFAULT: string | null = 'a';
const baked = new WeakMap<AnimBank, DineBank>();

export function dineGroups(ctx: WorldContext, bank: AnimBank, capacity: number): DineFactory | undefined {
  const q = ctx.params?.raw?.get('dinegroup');
  if (ctx.params?.sandbox || typeof document === 'undefined' || q === '0' || ctx.params?.raw?.get('dinefit') === '0' || (!q && ctx.quality?.level === 0)) return undefined;
  const first = q ?? DEFAULT;
  try {
    let D = baked.get(bank);
    if (!D) baked.set(bank, (D = bakeMoves(bank)));
    const bank2 = D;
    return (root, U) => createDirector(ctx, bank, bank2, root, U, capacity, first);
  } catch (err) { console.warn('[dinegroup] unavailable', err); return undefined; }
}
