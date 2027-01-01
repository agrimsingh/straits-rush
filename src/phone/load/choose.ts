/** Picks the engine build. Production builds call this from src/app/entry.ts. */
import { isPhone } from '../mode';
import { FULL_BUILD_KEY } from './deferred';

/** Tool routes that inspect the desktop world keep the full build even with `?mobile=1`. */
const TOOLS = ['manual', 'capture', 'cam', 'view', 'sandbox', 'scene', 'perf', 'standalone', 'only'];

export function wantsPhoneBuild(search: string, pathname: string, store?: Pick<Storage, 'getItem'> | null): boolean {
  const q = new URLSearchParams(search);
  if (TOOLS.some((k) => q.has(k)) || q.get('mode') === 'sandbox' || /\/sandbox\//.test(pathname)) return false;
  try { return !store?.getItem(FULL_BUILD_KEY); } catch { return true; }
}

export function chooseBuild<T>(full: () => Promise<T>, url: string, css: string[] = []): Promise<T | unknown> {
  if (!isPhone()) return full();
  let store: Storage | null = null;
  try { store = sessionStorage; } catch { /* storage blocked */ }
  if (!wantsPhoneBuild(location.search, location.pathname, store)) return full();
  for (const href of css) document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
  return import(/* @vite-ignore */ url);
}
