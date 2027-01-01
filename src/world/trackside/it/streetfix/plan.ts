// Switch and stretches of the open race edges that replace the solid barriers of the street-race kit.
export const SYSTEM = 'it-streetfix';
export const FLAG = 'it.streetfix';

/** `?it.streetfix=0` brings back the solid barriers. */
export function fixOn(raw: { get(k: string): string | null }) {
  const v = raw.get(FLAG);
  return v !== '0' && v !== 'off';
}

/** Set before the kit builds and read by the kit and the layers behind it. */
export const streetfix = { on: false };

/**
 * Where the open edges start on each stretch of the kit. The opening kilometre of skyline-glide
 * (s 0–1020) keeps the kit's own layout, which the fitted railings built over it read and cover.
 */
const FROM: Record<string, number> = { start: 0, merchant: 0, quay: 0, meadows: 1020, central: 0 };

/** Station from which a kit stretch takes open edges, or null when it keeps its barriers. */
export function openFrom(sp: { id: string; s0: number }) {
  const f = streetfix.on ? FROM[sp.id] : undefined;
  return f === undefined ? null : Math.max(f, sp.s0);
}

/** Continuous edge modules; layers behind the edge treat them as the barrier line. */
export const EDGE_MODULES = ['sfrail', 'sfguard', 'sfwall', 'sffaced', 'sfwallad'];
