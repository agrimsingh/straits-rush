/** JSON storage over localStorage with an in-memory fallback. */
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
const mem = new Map<string, string>();
const memory: KV = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };
export const PREFIX = 'straits-rush.';

export function memoryStore(): KV { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }; }

let backing: KV | null = null;
function store(): KV {
  if (backing) return backing;
  try { const s = globalThis.localStorage; s.setItem(PREFIX + 't', '1'); s.removeItem(PREFIX + 't'); backing = s; } catch { backing = memory; }
  return backing;
}
export function useStore(s: KV | null) { backing = s; }

export function load<T>(key: string, fallback: T, s: KV = store()): T {
  try { const v = s.getItem(PREFIX + key); return v === null ? fallback : (JSON.parse(v) as T); } catch { return fallback; }
}
export function save(key: string, v: unknown, s: KV = store()) { try { s.setItem(PREFIX + key, JSON.stringify(v)); } catch { /* quota */ } }
export function drop(key: string, s: KV = store()) { try { s.removeItem(PREFIX + key); } catch { /* ignore */ } }
