// One switch for the dressed Singapore River on river-run: rebuilt quays (riverbank), the stepped quay and paved
// jetty (riverfix2) and the moored bumboats (riverbank-b). `?it.rivercombo=0` turns all three off and
// `?it.rivercombo=dev` keeps them switchable for captures.

/** The value a member layer reads: its own `key` when given, otherwise what the shared switch asks for. */
export function comboFlag(key: string, q?: URLSearchParams | null): string | null {
  const params = q ?? (typeof location === 'undefined' ? null : new URLSearchParams(location.search));
  if (!params) return null;
  const own = params.get(key);
  if (own !== null) return own;
  const v = params.get('it.rivercombo');
  return v === '0' || v === 'off' ? '0' : v === 'dev' ? 'dev' : null;
}

/** Switches of the member layers in dev mode. Each takes whether the layer shows. */
export const comboSwitches = new Map<string, (on: boolean) => unknown>();
