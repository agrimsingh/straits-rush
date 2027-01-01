// Switch of the quieter race dressing at the end of Upper Hokien Street. Light enough for other systems to import.
export const FLAG = 'mm.furama-corner';

/** `?mm.furama-corner=0` restores the earlier dressing and `=dev` adds a live switch. */
export function cornerMode(raw: { get(k: string): string | null }): 'on' | 'dev' | null {
  const v = raw.get(FLAG) ?? '';
  if (v === '0' || v === 'off' || v === 'false') return null;
  return v === 'dev' ? 'dev' : 'on';
}
