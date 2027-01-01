// Holds the build in use for the corner layer, grows its planting and switches between builds in dev mode.
import { plant, type PlantSpec } from '../../../vegetation/core/api';
import type { Built } from '../corners/build';
import type { Corner } from '../corners/layout';
import { LOOKS, lookOf, type Look } from './flag';
import { lowCommerce } from './low';

const state: { look: Look | null; dev: boolean; inner: boolean; plants: PlantSpec[] } = { look: null, dev: false, inner: false, plants: [] };

/** Called as the corner layer starts to build. */
export function begin(q: URLSearchParams) {
  state.plants = [];
  if (state.inner) return;
  const l = lookOf(q);
  state.dev = l === 'dev'; state.look = l === 'dev' ? LOOKS[0] : l;
}

/** Lays out the corner in place of its grandstands. False leaves them standing. */
export function layCommerce(C: Corner) {
  if (!state.look) return false;
  state.plants.push(...lowCommerce(C, state.look));
  return true;
}

/** A crowd id of its own for each build. */
export const crowdId = (id: string) => (state.look ? `${id}:commerce-${state.look}` : id);

export function finish(b: Built, undo: (() => void)[], again: () => Promise<Built | null>): Built {
  if (state.plants.length) { const h = plant(state.plants); undo.push(() => h.remove()); state.plants = []; }
  if (!state.dev || state.inner) return b;
  let cur: Built | null = b;
  const show = async (v: string | null) => {
    const l = LOOKS.find((x) => x === v) ?? null;
    if (l !== state.look) {
      cur?.dispose(); cur = null; state.look = l; state.inner = true;
      try { cur = await again(); } finally { state.inner = false; }
    }
    return { look: l, ...cur?.stats };
  };
  const win = window as unknown as Record<string, unknown>;
  win.__commerceCorner = { show, set: (on: boolean) => show(on ? LOOKS[0] : null) };
  return { stats: b.stats, update: (c) => cur?.update(c), dispose() { cur?.dispose(); cur = null; state.look = null; delete win.__commerceCorner; } };
}
