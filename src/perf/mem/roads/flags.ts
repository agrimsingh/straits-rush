import { memSave } from '../flags';

/** Whether one part of the road memory savings is on. `?memsave.roads=-a,-b` turns single parts off. */
export function roadsPart(part: 'sources' | 'textures'): boolean {
  if (!memSave('roads')) return false;
  const v = new URLSearchParams((globalThis as { location?: { search?: string } }).location?.search ?? '').get('memsave.roads') ?? '';
  return !v.split(',').includes('-' + part);
}

/** Bytes the road savings handled, for inspection. */
export const roadsMem = { sharedBytes: 0, freedBytes: 0 };
if (typeof window !== 'undefined') (window as unknown as { __roadsMem?: unknown }).__roadsMem = roadsMem;
