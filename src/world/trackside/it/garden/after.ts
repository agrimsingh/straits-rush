// Layers that build over the garden edges once they stand.
import type { Built } from './build';

type After = (b: Built) => Promise<(() => void) | void>;
const waiting = new Set<After>();
/** Run `f` after the edges are built. Returns the unsubscribe. */
export function afterEdges(f: After) { waiting.add(f); return () => { waiting.delete(f); }; }
export async function edgesBuilt(b: Built): Promise<() => void> {
  const undo: (() => void)[] = [];
  for (const f of waiting) { const u = await f(b); if (u) undo.push(u); }
  return () => undo.splice(0).forEach((u) => u());
}
