/** Tells the stale-build guard that a load may have failed. Free of imports so any module can call it. */
export const staleWatch: { suspect: ((err?: unknown) => void) | null } = { suspect: null };

export const suspectStale = (err?: unknown): void => { staleWatch.suspect?.(err); };

const CHUNK = /dynamically imported module|importing a module script failed|unable to preload|module script|failed to fetch|load failed|networkerror|network error|worker|\/assets\//i;

/** Whether an error could come from a missing build file. Safari's message names no URL. */
export const looksLikeChunkError = (err: unknown): boolean => CHUNK.test(String((err as Error)?.message ?? err));

/** Calls `fn` on every sign that a build file went missing. Errors still reach their callers. */
export function watchChunkErrors(win: Window & typeof globalThis, fn: () => void): () => void {
  const on = (type: string, h: (e: Event) => void, capture = false) => { win.addEventListener(type, h, capture); return () => win.removeEventListener(type, h, capture); };
  const offs = [
    on('vite:preloadError', () => fn()),
    on('unhandledrejection', (e) => { if (looksLikeChunkError((e as PromiseRejectionEvent).reason)) fn(); }),
    on('error', (e) => {
      const t = e.target as HTMLElement | null;
      if (t?.tagName === 'SCRIPT' || t?.tagName === 'LINK' || looksLikeChunkError((e as ErrorEvent).message ?? '')) fn();
    }, true),
  ];
  // Worker errors never reach the window, and many workers are made.
  const Base = win.Worker;
  if (typeof Base === 'function') {
    win.Worker = class extends Base {
      constructor(url: string | URL, opts?: WorkerOptions) { super(url, opts); this.addEventListener('error', () => fn()); }
    };
    offs.push(() => { win.Worker = Base; });
  }
  return () => { for (const off of offs) off(); };
}
