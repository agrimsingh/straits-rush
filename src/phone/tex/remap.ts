/** Redirects heavy desktop assets to lighter phone copies. */
import { assetKey } from '../../core/assets-io';

export interface RemapTarget {
  /** Replacement path under /__cursor/assets/. */
  to: string;
  /** Longest edge for this asset. */
  maxSize?: number;
  /**
   * For a .ktx2 standing in for a desktop image. Desktop code expects images flipped (the three.js default)
   * and often samples them in custom shaders, so by default the replacement must be encoded with `--flip`.
   * 'uv' flips through the texture transform instead, which only built-in materials honour.
   */
  flip?: 'baked' | 'uv';
}
export type RemapValue = string | RemapTarget;
/** Keys ending in '/' match a whole folder: `{ 'a/': 'phone/x/a/' }` sends 'a/b.bin' to 'phone/x/a/b.bin'. */
export type RemapTable = Record<string, RemapValue>;
export type RemapFn = (path: string) => RemapValue | null | undefined;

const exact = new Map<string, RemapTarget>();
const prefixes: [string, RemapTarget][] = [];
const fns: RemapFn[] = [];
const fallback = new Map<string, RemapTarget>();
const norm = (v: RemapValue): RemapTarget => (typeof v === 'string' ? { to: assetKey(v) } : { ...v, to: assetKey(v.to) });

export let remapHits = 0;
/** Lowest-priority replacements, used when no registered one matches. */
export function setDefaultRemap(from: string, v: RemapValue) { fallback.set(assetKey(from), norm(v)); }

export const hasRemaps = () => fallback.size > 0 || exact.size > 0 || prefixes.length > 0 || fns.length > 0;

/** Register replacements. Call before the assets load, e.g. in a part's `before()`. Returns a function that removes them. */
export function registerPhoneRemap(r: RemapTable | RemapFn): () => void {
  if (typeof r === 'function') {
    fns.push(r);
    return () => { const i = fns.indexOf(r); if (i >= 0) fns.splice(i, 1); };
  }
  const undo: (() => void)[] = [];
  for (const [from, v] of Object.entries(r)) {
    const k = assetKey(from), t = norm(v);
    if (k.endsWith('/')) {
      const e: [string, RemapTarget] = [k, t];
      prefixes.push(e); prefixes.sort((a, b) => b[0].length - a[0].length);
      undo.push(() => { const i = prefixes.indexOf(e); if (i >= 0) prefixes.splice(i, 1); });
    } else {
      exact.set(k, t);
      undo.push(() => { if (exact.get(k) === t) exact.delete(k); });
    }
  }
  return () => undo.forEach((u) => u());
}

export function findRemap(path: string): RemapTarget | null {
  if (!hasRemaps()) return null;
  const k = assetKey(path);
  let hit = exact.get(k) ?? null;
  if (!hit) for (const f of fns) { const v = f(k); if (v) { hit = norm(v); break; } }
  if (!hit) for (const [p, t] of prefixes) if (k.startsWith(p)) { hit = { ...t, to: t.to + k.slice(p.length) }; break; }
  hit ??= fallback.get(k) ?? null;
  if (hit) remapHits++;
  return hit;
}
