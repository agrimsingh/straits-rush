import { memSave } from '../flags';

/** Whether the dressing and trackside memory savings are on. */
export const dressingSave = () => memSave('dressing');

export const dressingStats = {
  /** Bytes of builder and scratch storage let go, summed over the session. */
  freed: {} as Record<string, number>,
  /** Times a parked builder array was asked for again. */
  restored: 0,
  restoredBytes: 0,
  /** Where parked arrays were asked for again, when `?memsave.trace=1`. */
  trace: [] as string[],
  /** Atlases compressed while loading. */
  packed: [] as string[],
};

const g = globalThis as { __memDressing?: typeof dressingStats; location?: { search?: string } };
g.__memDressing = dressingStats;
export const tracing = new URLSearchParams(g.location?.search ?? '').has('memsave.trace');

export function noteFreed(what: string, bytes: number) {
  if (bytes > 0) dressingStats.freed[what] = (dressingStats.freed[what] ?? 0) + bytes;
}
