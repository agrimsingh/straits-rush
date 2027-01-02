// Asset loads that landmark modules start while they evaluate, such as an atlas for a uniform.
// Landmark code must not use top-level await: WebKit can run an importer before a chunk that awaits has finished.
// The loaders of build.ts wait here instead, so every load has settled before a landmark builds.

const pending = new Set<Promise<void>>();

/**
 * Register a load started at module scope. Code that runs at import time must not read what it sets;
 * pass the uniform object on and let the load fill in its value.
 */
export function moduleLoad(load: Promise<unknown>): void {
  const p: Promise<void> = load.then(() => undefined, (e) => { console.warn('[landmark] module load failed', e); }).then(() => { pending.delete(p); });
  pending.add(p);
}

/** Resolves once the loads registered so far have settled. */
export async function moduleLoadsReady(): Promise<void> {
  if (pending.size) await Promise.all(pending);
}

/** Modules whose load result their importers read at import time. They load and settle before build.ts is imported. */
export const earlyModules: Record<string, () => Promise<unknown>> = {
  'the-sail': () => import('../the-sail/sail-mat'),
};

/** Import a landmark's code and wait for the loads it started. */
export async function importLandmark<T>(id: string, load: () => Promise<T>): Promise<T> {
  const early = earlyModules[id];
  if (early) { await early(); await moduleLoadsReady(); }
  const m = await load();
  await moduleLoadsReady();
  return m;
}
