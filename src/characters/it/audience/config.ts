/** Switch and strength of the seated Event Plaza audience. Node-safe. */
/** How full the terraces are at each level. */
export const LEVELS: Record<number, number> = { 1: 0.85, 2: 1 };
export const DEFAULT_LEVEL = 1;

export function audienceLevel(q: URLSearchParams | undefined): number {
  const v = q?.get('audience');
  if (v === null || v === undefined) return DEFAULT_LEVEL;
  return Math.max(0, Math.min(2, Math.floor(Number(v)) || 0));
}
