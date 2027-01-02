import { isWebKit } from '../../core/browser';

/**
 * Whether WebGL queries may be issued. WebKit can deadlock in `endQuery`, so there they stay off
 * unless `?readback=1` forces them on.
 */
export function queriesSafe(search: string | null, webkit = isWebKit()): boolean {
  return !webkit || (search !== null && new URLSearchParams(search).get('readback') === '1');
}

export const glQueries = { on: queriesSafe(typeof location === 'undefined' ? null : location.search) };

/** Whether recurring GPU readbacks avoid blocking in live play. `?readback=0` restores plain pixel reads. */
export function avoidsBlocking(search: string | null, webkit = isWebKit()): boolean {
  if (search === null) return false;
  const q = new URLSearchParams(search);
  if (q.get('readback') === '0' || !queriesSafe(search, webkit)) return false;
  // Captures and test scenes keep the direct path.
  return !['manual', 'capture', 'cam', 'view', 'sandbox', 'scene', 'gibake'].some((k) => q.has(k));
}

const search = typeof location === 'undefined' ? null : location.search;
/** `cpu` keeps following a fixed exposure on the CPU, which needs no queries, where only WebKit rules them out. */
export const readback = { on: avoidsBlocking(search), cpu: !glQueries.on && avoidsBlocking(search, false) };
