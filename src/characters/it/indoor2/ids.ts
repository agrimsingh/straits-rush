/** Names shared by the loader and the layer. Node-safe. */
export const PACK2 = 'characters/indoor2.pack.bin';
export type Hall = 'maxwell' | 'complex' | 'lps';

const HALLS: [string, Hall][] = [['interiors:maxwell-', 'maxwell'], ['interiors:chinatown-complex-', 'complex'], ['landmarks:lau-pa-sat:', 'lps']];
/** Whether a hall is dressed. Maxwell and Lau Pa Sat, where the table groups already fill the floor, only with `all`. */
export const dresses = (h: Hall | null, all = false): Hall | null => (h === 'complex' || all ? h : null);
/** The hawker hall a placed crowd group belongs to. */
export function hallOf(group: string, all = false): Hall | null {
  for (const [id, h] of HALLS) if (group.startsWith(id)) return dresses(h, all);
  return null;
}
/** The hall a dining venue of the table groups is. */
export const hallNamed = (id: string, all = false): Hall | null => dresses(id === 'maxwell' ? 'maxwell' : id === 'lau-pa-sat' ? 'lps' : id === 'chinatown-complex' ? 'complex' : null, all);

/** Whether the second set of bodies and the evening are wanted. `?indoor2=0` leaves the first layer as it was; `?indoor2=all` dresses every hall, by day too. */
export const wanted = (q: URLSearchParams | undefined | null) => { const f = q?.get('indoor2'); return f !== '0' && f !== 'off'; };

/** Share of an evening chanting service in the temple hall, after visiting hours. */
export function service(h: number) {
  if (h < 17.5 || h > 21.5) return 0;
  return Math.min(1, (h - 17.5) / 1.25, (21.5 - h) / 1);
}
