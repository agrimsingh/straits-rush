// Quieter dressing on skyline-glide's bay, so the waterfront stays in view. `?it.bayfix=0` restores the earlier
// dressing, `?it.bayfix=<variant>` picks another build and `?it.bayfix=dev` keeps every build switchable for captures.

/** `quay` sets scaffold stands apart beside a narrow walkway; `cruise` seats most spectators on low bay boats beside a float line;
 * `harbour` keeps a run of low terraces and `clear` lowers them beside a float boom. */
export const FIXES = ['cruise', 'quay', 'harbour', 'clear'] as const;
export type Fix = (typeof FIXES)[number];
export const TRACK = 'skyline-glide';
/** Main-route metres of the bay course this fix redresses. */
export const FROM = 2980, TO = 3800;

/** The build in use on a track, 'dev', or null when off. */
export function bayMode(track: string, q?: URLSearchParams): Fix | 'dev' | null {
  if (track !== TRACK) return null;
  const raw = q ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search));
  if (!raw) return null;
  const v = raw.get('it.bayfix') ?? FIXES[0];
  if (v === '0' || v === 'off') return null;
  return v === 'dev' ? 'dev' : (FIXES as readonly string[]).includes(v) ? (v as Fix) : FIXES[0];
}
export const firstBay = (m: Fix | 'dev' | null): Fix | null => (m === 'dev' ? FIXES[0] : m);
export const inBay = (s: number) => s >= FROM && s <= TO;

/** In dev mode each layer that this fix changes registers how to switch builds. */
export const baySwitches = new Map<string, (f: Fix | null) => Record<string, unknown>>();
export function exposeBay() {
  (window as unknown as Record<string, unknown>).__bayfix = {
    show(v: string) {
      const f = (FIXES as readonly string[]).includes(v) ? (v as Fix) : null, out: Record<string, unknown> = { v: f ?? '0' };
      for (const [k, fn] of baySwitches) out[k] = fn(f);
      return out;
    },
  };
}

/** Build the stunt layer is assembling now. */
export const bayNow = { fix: null as Fix | null };
