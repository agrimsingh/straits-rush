/** When pedestrians pass from their day bodies to their night bodies, and the state every layer shares. Node-safe. */

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function hash(a: number, b: number) {
  let h = Math.imul(a ^ 0x51ed270b, 0x85ebca6b) ^ Math.imul(b + 0x2545f491, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/**
 * Span of `night` over which parties change over to the night layers, about 19:06 to 19:17 and 06:56 to 07:07.
 * It covers the stretch between 0.45 and 0.6 where neither crowd used to draw, and ends before 19:18.
 */
export const FROM = 0.38, TO = 0.76;
/** Everyone else keeps their day body until the earlier switch turned them all off. */
export const LATE = 0.6;

/** Share of parties that have passed to their night bodies. */
export const passed = (night: number, from = FROM) => clamp01((night - from) / (TO - from));

const query = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;

export const duskgap = {
  /** `?duskgap=0` keeps the earlier switch between day and night crowds. */
  on: query?.get('duskgap') !== '0',
  /** Bumped on a reset, so every layer starts afresh. */
  version: 0,
  /** True while the day bodies are loaded and take part. */
  day: false,
  stats: {} as Record<string, () => unknown>,
};

/** Whether the handover decides at this hour and in this weather. Rain keeps the earlier switch. */
export const hands = (rain: number | undefined, race: boolean | undefined) => duskgap.on && !race && !((rain ?? 0) > 0.1);

/** Whether the day bodies are wanted at `night`. */
export const wanted = (night: number) => duskgap.on && night < TO;

/** A fixed threshold for layers that change over whole. */
export const before = (night: number, was: boolean) => (duskgap.on ? night < TO : was);

export const api = {
  set(on: boolean | object | null) { duskgap.on = !!on; duskgap.version++; },
  reset() { duskgap.version++; },
  stats: () => ({ on: duskgap.on, day: duskgap.day, ...Object.fromEntries(Object.entries(duskgap.stats).map(([k, f]) => [k, f()])) }),
};
if (typeof window !== 'undefined') (window as { __duskgap?: unknown }).__duskgap = api;
