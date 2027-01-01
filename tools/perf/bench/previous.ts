import fs from 'node:fs';

export interface Previous { commit?: string; routes: { id: string; error?: string; est: { p50: number; p95: number } }[] }

/** Reads an earlier result.json for --compare. A file that can't be used gives a warning and no comparison. */
export function readPrevious(file: string | undefined, warn: (m: string) => void): Previous | null {
  if (!file) return null;
  try {
    const prev = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(prev?.routes)) throw new Error('no routes list');
    for (const r of prev.routes) if (!r || (!r.error && !r.est)) throw new Error(`route ${r?.id ?? '?'} has no timings`);
    return prev;
  } catch (e) {
    const why = (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'file not found' : String((e as Error).message).slice(0, 120);
    warn(`warning, can't read --compare ${file} (${why}); continuing without a comparison`);
    return null;
  }
}
