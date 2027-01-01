/** Whether recurring GPU readbacks avoid blocking in live play. `?readback=0` restores plain pixel reads. */
export function avoidsBlocking(search: string | null): boolean {
  if (search === null) return false;
  const q = new URLSearchParams(search);
  if (q.get('readback') === '0') return false;
  // Captures and test scenes keep the direct path.
  return !['manual', 'capture', 'cam', 'view', 'sandbox', 'scene', 'gibake'].some((k) => q.has(k));
}

export const readback = { on: avoidsBlocking(typeof location === 'undefined' ? null : location.search) };
