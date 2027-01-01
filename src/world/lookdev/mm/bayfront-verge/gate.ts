export const ID = 'lookdev-mm-bayfront-verge';
export const FLAG = 'mm.bayfront-verge';
/** `?mm.bayfront-verge=0` keeps the earlier verge; `=dev` exposes a live switch. */
export const vergeOn = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get(FLAG) ?? '');
