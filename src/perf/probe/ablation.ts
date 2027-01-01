/** Sampling helpers for layer ablation on the rich tiers. */

/** Frames per sample: one full cycle of the SSGI noise pattern and of the staggered shadow cascades. */
export const CYCLE = 8;

export interface AblationHost {
  /** GPU ms per frame over `n` frames, or null when no reading came back. */
  sample(n: number): Promise<number | null>;
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;

/**
 * Cost of what `off` removes: median over rounds of the difference between a sample without it and
 * the full samples on either side. `carry` hands the closing full sample on to the next case.
 */
export async function pairedCost(h: AblationHost, off: () => () => void, carry: { last: number | null }, rounds = 3): Promise<number> {
  const d: number[] = [];
  let before = carry.last ?? await h.sample(CYCLE);
  for (let i = 0; i < rounds; i++) {
    const restore = off();
    let without: number | null;
    try { without = await h.sample(CYCLE); } finally { restore(); }
    const after = await h.sample(CYCLE);
    if (before != null && without != null && after != null) d.push((before + after) / 2 - without);
    before = after;
  }
  carry.last = before;
  return Math.max(0, median(d));
}

/**
 * True when hiding almost any layer cleared the same stall in the full frame: either most layers
 * share a cost, or several each claim a large part of the frame and together far exceed it.
 */
export function stallCleared(costs: number[], frameMs: number): boolean {
  if (costs.length < 4) return false;
  const s = [...costs].sort((a, b) => a - b);
  if (s[Math.floor(s.length * 0.2)] > 0.5) return true;
  if (!(frameMs > 0)) return false;
  const big = s.filter((v) => v > 0.25 * frameMs).length;
  return big >= 3 && s.reduce((a, b) => a + b, 0) > 1.5 * frameMs;
}
