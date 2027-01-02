/**
 * Whether this page runs the lean phone version of the game. Decided once per page load.
 * Imports nothing heavy, so any module may ask, including code shared with workers and Node.
 */
import { isMobileDevice, type NavLike } from '../core/browser';

export interface PhoneEnv { search?: string; pathname?: string; nav?: NavLike; capture?: boolean }

const ON = ['1', 'true', 'on', 'yes', 'phone'];
const OFF = ['0', 'false', 'off', 'no', 'play', 'desktop'];
/** Routes that inspect the desktop world. `?mobile=1` still forces the phone version on them. */
const TOOL_KEYS = ['manual', 'capture', 'cam', 'view', 'sandbox', 'scene', 'perf', 'standalone', 'alpha', 'cinematic', 'only'];

/** `?mobile=1` forces the phone version on, `?mobile=0` forces it off. Otherwise phones and tablets get it. */
export function wantsPhone(env: PhoneEnv = {}): boolean {
  const q = new URLSearchParams(env.search ?? ''), f = q.get('mobile')?.toLowerCase();
  if (f !== undefined && ON.includes(f)) return true;
  if (f !== undefined && OFF.includes(f)) return false;
  if (!isMobileDevice(env.nav ?? {})) return false;
  const mode = q.get('mode');
  if (env.capture || TOOL_KEYS.some((k) => q.has(k)) || (q.has('lat') && q.has('lon'))) return false;
  return !(/\/sandbox\/[^/]+/.test(env.pathname ?? '') || mode === 'spectate' || mode === 'sandbox' || q.get('quality') === 'cinematic');
}

function detect(): boolean {
  if (typeof document === 'undefined' || typeof location === 'undefined' || typeof navigator === 'undefined') return false;
  if (import.meta.env?.MODE === 'test') return false;
  return wantsPhone({ search: location.search, pathname: location.pathname, nav: navigator as NavLike, capture: !!(globalThis as { __capture?: unknown }).__capture });
}

let on: boolean | undefined;
/** True when the phone version is running. Always false in workers and Node unless set with `setPhone`. */
export const isPhone = (): boolean => (on ??= detect());
/** For tests and for workers told by the page. */
export function setPhone(v: boolean) { on = v; }

/** `*.world.ts` ids the phone version leaves out. */
export const phoneSkippedWorld = new Set<string>();
export const phoneSkipsWorld = (id: string): boolean => phoneSkippedWorld.size > 0 && phoneSkippedWorld.has(id);
