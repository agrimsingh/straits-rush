// Downloads landmark bakes while their geometry is still being built.
import { loadedIndex } from '../../../../core/assets-io';

type Got = Promise<ArrayBuffer | null>;
const held = new Map<string, Got>();
const HOLD_MS = 45000;

/** Bake files of `id` at `lod` among the listed paths. A folder with a newer revision nested inside it is skipped. */
export function guessBakes(files: Iterable<string>, id: string, lod: number): string[] {
  const pre = `landmarks/${id}/`, name = `/bake-lod${lod}.bin`, dirs: string[] = [];
  for (const f of files) if (f.startsWith(pre) && f.endsWith(name)) dirs.push(f.slice(0, -name.length));
  return dirs.filter((d) => !dirs.some((o) => o.startsWith(d + '/'))).map((d) => d.slice('landmarks/'.length) + name);
}

export const listedBakes = (id: string, lod: number) => { const i = loadedIndex(); return i ? guessBakes(Object.keys(i.files), id, lod) : []; };

/** Start a download for a later takePrefetched(). */
export function prefetch(p: string, read: (p: string) => Got) {
  if (held.has(p)) return;
  const g = read(p).catch(() => null);
  held.set(p, g);
  setTimeout(() => { if (held.get(p) === g) held.delete(p); }, HOLD_MS);
}

/** Hand over a prefetched file once. */
export function takePrefetched(p: string): Got | undefined {
  const g = held.get(p);
  if (g) held.delete(p);
  return g;
}
