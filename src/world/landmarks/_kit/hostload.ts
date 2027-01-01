// Uniforms filled by a loader, such as an atlas and the switch that says it arrived.
// They live on the main thread. A build worker only records that a build asked for them, and the
// main thread runs the loader before it adopts that build.
import type { IUniform } from 'three';

interface Host { uniforms: Record<string, IUniform>; load: () => Promise<void> }
const hosts = new Map<string, Host>();
const names = new Map<unknown, string>();
const asked = new Set<string>();
let remote = false;

/** Called in a build worker before any landmark module loads. */
export function deferHostLoads() { remote = true; }

/**
 * Register module-level uniforms and the loader that fills them. Call at module scope with a unique name.
 * Returns the function to await in build(). Geometry must not depend on what the loader sets.
 */
export function hostLoad(name: string, uniforms: Record<string, IUniform>, load: () => Promise<void>): () => Promise<void> {
  hosts.set(name, { uniforms, load });
  for (const [k, u] of Object.entries(uniforms)) names.set(u, `${name}/${k}`);
  return () => { if (!remote) return load(); asked.add(name); return Promise.resolve(); };
}

export const hostName = (u: unknown) => names.get(u);
export function hostUniform(ref: string): IUniform | undefined {
  const i = ref.lastIndexOf('/');
  return hosts.get(ref.slice(0, i))?.uniforms[ref.slice(i + 1)];
}
/** The loader behind a uniform reference, when a build in this worker asked for it. */
export const askedLoad = (ref: string) => { const n = ref.slice(0, ref.lastIndexOf('/')); return asked.has(n) ? n : undefined; };
/** Run the named loaders here. False when one is unknown on this thread. */
export async function runHostLoads(list: string[]): Promise<boolean> {
  const found = list.map((n) => hosts.get(n));
  if (found.some((h) => !h)) return false;
  await Promise.all(found.map((h) => h!.load()));
  return true;
}
