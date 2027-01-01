// Key-value storage for records, echoes and roam progress.

/** Synchronous string store. Backends with async I/O keep a cache and report through `ready`. */
export interface ModeStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  keys(prefix?: string): string[];
  /** Resolves once persisted data is readable. */
  ready?: Promise<void>;
}

export function memoryStore(seed: Record<string, string> = {}): ModeStore {
  const m = new Map(Object.entries(seed));
  return {
    get: (k) => m.get(k) ?? null,
    set: (k, v) => void m.set(k, v),
    remove: (k) => void m.delete(k),
    keys: (p = '') => [...m.keys()].filter((k) => k.startsWith(p)).sort(),
  };
}

type LS = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
const PREFIX = 'straitsrush.modes.';

/** localStorage-backed store. Falls back to memory when storage is missing or full. */
export function localStore(ls?: LS | null, prefix = PREFIX): ModeStore {
  let s = ls ?? null;
  if (ls === undefined) try { s = (globalThis as { localStorage?: LS }).localStorage ?? null; } catch { s = null; }
  const mem = memoryStore();
  if (!s) return mem;
  const st = s;
  return {
    get: (k) => { const v = mem.get(k); if (v !== null) return v; try { return st.getItem(prefix + k); } catch { return null; } },
    set: (k, v) => { try { st.setItem(prefix + k, v); mem.remove(k); } catch { mem.set(k, v); } },
    remove: (k) => { mem.remove(k); try { st.removeItem(prefix + k); } catch { /* unavailable */ } },
    keys: (p = '') => {
      const out = new Set(mem.keys(p));
      try {
        for (let i = 0; i < st.length; i++) { const k = st.key(i); if (k?.startsWith(prefix + p)) out.add(k.slice(prefix.length)); }
      } catch { /* unavailable */ }
      return [...out].sort();
    },
  };
}

const OS = 'kv';
/** IndexedDB-backed store with a write-through cache. Writes made before `ready` win. */
export function indexedStore(factory?: IDBFactory | null, name = 'straitsrush-modes'): ModeStore {
  const idb = factory === undefined ? (globalThis as { indexedDB?: IDBFactory }).indexedDB : factory;
  if (!idb) return localStore();
  const mem = memoryStore();
  const dirty = new Set<string>();
  let db: IDBDatabase | null = null;
  let fallback: ModeStore | null = null;
  const put = (k: string) => {
    const v = mem.get(k);
    if (fallback) { if (v === null) fallback.remove(k); else fallback.set(k, v); return; }
    if (!db) { dirty.add(k); return; }
    try {
      const os = db.transaction(OS, 'readwrite').objectStore(OS);
      if (v === null) os.delete(k); else os.put(v, k);
    } catch { /* keep the cached copy */ }
  };
  const fail = () => {
    fallback = localStore();
    for (const k of fallback.keys()) if (!dirty.has(k)) mem.set(k, fallback.get(k)!);
    for (const k of dirty) put(k);
    dirty.clear();
  };
  const ready = new Promise<void>((done) => {
    try {
      const req = idb.open(name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(OS);
      req.onerror = req.onblocked = () => { if (!db && !fallback) fail(); done(); };
      req.onsuccess = () => {
        if (fallback) { req.result.close(); return done(); }
        const d = req.result;
        const os = d.transaction(OS, 'readonly').objectStore(OS);
        const cur = os.openCursor();
        cur.onerror = () => { fail(); done(); };
        cur.onsuccess = () => {
          const c = cur.result;
          if (c) { const k = String(c.key); if (!dirty.has(k)) mem.set(k, String(c.value)); c.continue(); return; }
          db = d;
          for (const k of dirty) put(k);
          dirty.clear();
          done();
        };
      };
    } catch { fail(); done(); }
  });
  return {
    ready,
    get: mem.get,
    keys: mem.keys,
    set: (k, v) => { mem.set(k, v); put(k); },
    remove: (k) => { mem.remove(k); put(k); },
  };
}

// The process-wide store is app configuration; sims only touch it when a human is playing.
let shared: ModeStore | null = null;
let clock: () => number = () => 0;
export const getModeStore = (): ModeStore => (shared ??= memoryStore());
export const setModeStore = (s: ModeStore | null): void => void (shared = s);
/** Wall clock for dating records, supplied by the app so the sim stays clock-free. */
export const setModeClock = (f: () => number): void => void (clock = f);
export const modeNow = (): number => clock();

export function loadJson<T>(s: ModeStore, key: string): T | null {
  const raw = s.get(key);
  if (!raw) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}
export const saveJson = (s: ModeStore, key: string, v: unknown): void => s.set(key, JSON.stringify(v));
export const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isTime = (v: unknown): v is number => isNum(v) && v > 0;
