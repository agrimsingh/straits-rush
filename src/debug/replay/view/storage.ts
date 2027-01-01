import { fromBase64, sniff } from '../core/codec';
import { deserializeGhost, ghostFromReplay, type Ghost } from '../core/ghost';
import { decodeReplay, type Replay } from '../core/replay';

/** Text with or without the 'g1.' prefix, raw bytes, or a decoded object. */
export type ReplaySource = string | Uint8Array | ArrayBuffer | Replay | Ghost;
export type Kind = 'replay' | 'ghost';
const NS: Record<Kind, string> = { replay: 'straits.replay.', ghost: 'straits.ghost.' };

declare global {
  interface Window {
    /** Tools preload data here (name -> base64) before the page starts. */
    __replayData?: Record<string, string>;
  }
}

function stores(): Storage[] {
  const out: Storage[] = [];
  try { out.push(localStorage); } catch { /* blocked */ }
  try { out.push(sessionStorage); } catch { /* blocked */ }
  return out;
}
function lookup(kind: Kind, key: string): string | null {
  const pre = window.__replayData;
  if (pre && Object.prototype.hasOwnProperty.call(pre, key)) return pre[key];
  for (const s of stores()) for (const k of [NS[kind] + key, NS[kind === 'replay' ? 'ghost' : 'replay'] + key, key]) {
    const v = s.getItem(k); if (v) return v;
  }
  return null;
}
export function save(kind: Kind, key: string, text: string) {
  try { localStorage.setItem(NS[kind] + key, text); } catch (e) { throw new Error(`could not save '${key}' to localStorage: ${(e as Error).message}`); }
}
export function saved(kind: Kind): string[] {
  const s = stores()[0], out: string[] = [];
  if (s) for (let i = 0; i < s.length; i++) { const k = s.key(i)!; if (k.startsWith(NS[kind])) out.push(k.slice(NS[kind].length)); }
  return out.sort();
}

function bytesOf(text: string): Uint8Array { return fromBase64(text.trim().replace(/^g1\./, '')); }
function classify(b: Uint8Array): Replay | Ghost {
  if (sniff(b) === 'ghost') return deserializeGhost(b);
  if (sniff(b) === 'replay') return decodeReplay(b);
  // A file saved as text.
  const t = new TextDecoder().decode(b);
  const inner = bytesOf(t);
  return sniff(inner) === 'ghost' ? deserializeGhost(inner) : decodeReplay(inner);
}

/** Resolve a storage key, a URL, inline data or bytes. */
export async function load(kind: Kind, ref: ReplaySource): Promise<Replay | Ghost> {
  if (ref instanceof Uint8Array) return classify(ref);
  if (ref instanceof ArrayBuffer) return classify(new Uint8Array(ref));
  if (typeof ref !== 'string') return ref;
  const hit = lookup(kind, ref);
  if (hit) return classify(bytesOf(hit));
  if (ref.startsWith('g1.')) return deserializeGhost(ref);
  if (/^U1JS[\w-]{60,}$/.test(ref)) return classify(bytesOf(ref));
  if (/^(https?:|data:|blob:|\/|\.\.?\/)/.test(ref) || /\.\w{2,8}(\?|$)/.test(ref) || ref.includes('/')) {
    const res = await fetch(ref);
    if (!res.ok) throw new Error(`could not fetch ${kind} '${ref}': HTTP ${res.status}`);
    return classify(new Uint8Array(await res.arrayBuffer()));
  }
  throw new Error(`no ${kind} stored as '${ref}' (saved: ${saved(kind).join(', ') || 'none'})`);
}

export const isReplay = (v: Replay | Ghost): v is Replay => 'karts' in v;
/** A ghost reference may also name a replay, which yields one kart's run. */
export function asGhost(v: Replay | Ghost, kart?: number): Ghost {
  if (!isReplay(v)) return v;
  return ghostFromReplay(v, kart ?? defaultKart(v));
}
export const asReplay = (v: Replay | Ghost): Replay => { if (!isReplay(v)) throw new Error('expected a replay, got a ghost'); return v; };
export const defaultKart = (r: Replay) => Math.max(0, r.karts.findIndex((k) => k.kind === 'player' || k.autoplay));
