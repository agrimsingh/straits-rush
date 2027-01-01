/** Keeps companions from wearing the same clothes. */
import { hash32, makeLook, type Look } from '../people/looks';
import { P } from '../people/parts';

const dist = (a: number, b: number) => Math.hypot(((a >> 16) & 255) - ((b >> 16) & 255), ((a >> 8) & 255) - ((b >> 8) & 255), (a & 255) - (b & 255)) / 255;
const PACK = 1 << P.pack;

/** How alike two people look; 0 is clearly different. */
export function likeness(a: Look, b: Look) {
  const top = dist(a.top, b.top), same = a.female === b.female;
  return Math.max(0, 0.45 - top) * 4 + (same && a.outfit === b.outfit ? 1 : 0) + (same && a.group === b.group ? 0.5 : 0)
    + ((a.mask & PACK) && (b.mask & PACK) ? 0.6 : 0) + (dist(a.bottom, b.bottom) < 0.15 ? 0.2 : 0);
}

/** The given seed, or a nearby one whose wearer stands apart from `others`. */
export function distinctSeed(seed: number, style: number, body: number, others: readonly Look[]): number {
  if (!others.length) return seed;
  let best = seed, low = Infinity;
  for (let t = 0; t < 20; t++) {
    const s = t ? hash32(seed + t * 7919) : seed, L = makeLook(s, style, body);
    let v = 0;
    for (const o of others) v = Math.max(v, likeness(L, o));
    if (v < 0.5) return s;
    if (v < low) { low = v; best = s; }
  }
  return best;
}
export const lookOf = (seed: number, style: number, body: number) => makeLook(seed, style, body);
export type { Look };
