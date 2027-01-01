import data from './tuning.json';

export type Tuning = typeof data;

export function defaultTuning(): Tuning {
  return JSON.parse(JSON.stringify(data)) as Tuning;
}

/**
 * The live tuning used by every subsystem. The in-browser tuner mutates this object in place,
 * so read values each tick instead of caching them at startup.
 */
export const tuning: Tuning = defaultTuning();

type Tree = { [k: string]: unknown };

/** Deep-merge known keys from `src` into `dst` in place. Unknown keys are ignored. */
export function applyTuning(src: unknown, dst: unknown = tuning): void {
  if (!src || typeof src !== 'object' || !dst || typeof dst !== 'object') return;
  const d = dst as Tree;
  const s = src as Tree;
  for (const k of Object.keys(d)) {
    const v = s[k];
    if (v === undefined) continue;
    if (Array.isArray(d[k])) {
      if (Array.isArray(v)) d[k] = v.slice();
    } else if (typeof d[k] === 'object') applyTuning(v, d[k]);
    else if (typeof v === typeof d[k]) d[k] = v;
  }
}

export function resetTuning(): void {
  applyTuning(defaultTuning(), tuning);
}
